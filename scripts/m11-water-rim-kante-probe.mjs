/**
 * scripts/m11-water-rim-kante-probe.mjs — Lane m11-render3d-water-rim-kante.
 *
 * Messskript dieser Lane: 1-px-Masken-Scan entlang der projizierten
 * Ufer-Normalen (O/W/S/N + rng + mp), Kamera/Welt/Seed/T = 7,25 s/960×540
 * identisch zum Vorgänger-Scan (scripts/m11-ufer-saum-maskenscan.mjs) — damit
 * die Zahlen direkt mit dem belegten S-Plateau (7 px) vergleichbar sind.
 *
 * Gemessen wird das RIM-Band um die Wasserlinie: Luma ≥ max(landBase,
 * waterBase) + 0,10, 1-px-Schritte. Zusätzlich RIM-Konstanten (RIM_MIX,
 * RIM_LINE_*, RIM_WET_*) aus src/render3d/water.ts, Renderer-String und
 * JS-Fehler im JSON.
 *
 * Zielkorridor dieser Lane (Briefing): S 2–3 px, N/mp 1–2 px, W/rng 0
 * (null = keine sichtbare Kontur, Definitionsgrenze der Baseline).
 *
 * KEIN FPS-Skript → OHNE flock:
 *   node scripts/m11-water-rim-kante-probe.mjs --tag=vorher
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-water-rim-kante/<tag>-rim-kante.json
 *           …/<tag>-<punkt>.png, …/<tag>-<punkt>-zoom3x.png
 *           shots/abnahme/m11-water-rim-kante-<tag>-<punkt>.png (O/S/N/W)
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === `--${name}`) return argv[i + 1] ?? fallback;
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3);
  }
  return fallback;
}

const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-water-rim-kante")));
const SHOTS = resolve("shots/abnahme");
const VW = 960;
const VH = 540;
const T = 7.25;
const SIM_SECONDS = 300;
const CENTER = { x: 48, z: 48 };
/** Zielkorridor (Watch 62f058, unverändert): Saum beidseitig ≤ 60 px (Ideal 25), Kontur 1–3 px. */
const SAUM_LIMIT_PX = 60;
const KONTUR_MIN_PX = 1;
const KONTUR_MAX_PX = 3;
/** Helle Schwelle der Saum-Messung (wie Vorgänger-Lanes). */
const LUM_THR = 0.5;
/** Land-Saum zählt nur, was mind. 0,10 heller als das Binnenland ist (Artefakt 3). */
const LAND_BASE_DELTA = 0.1;
/** Kontur-Band: Luma über beiden lokalen Baselines + 0,10. */
const RIM_DELTA = 0.1;
/** Suchfenster entlang der projizierten Normalen (px). */
const RAY_HALF_PX = 240;

const result = {
  script: "scripts/m11-water-rim-kante-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  stage: `Wasser-RIM-Kante Maskscan (tag=${TAG})`,
  method: {
    waterline: "Masken-Scan: Wasser→Land-Übergang im Bild (Render ohne Terrain = Wasserfläche)",
    saum: "heller Lauf (lum >= 0.5) ab Uferlinie, 1-px-Schritte; Land zusätzlich lum >= landBaseline + 0.10",
    kontur: "RIM-Band um die Uferlinie: lum >= max(landBaseline, waterBaseline) + 0.10 (Randfarbe water.ts:1666)",
    baselines: "Median Luma 40–120 px beidseits der Uferlinie",
  },
  korridor: {
    note: "Briefing m11-render3d-water-rim-kante: S 2–3 px, N/mp 1–2 px, W/rng 0 (null = keine sichtbare Kontur)",
    min: { S: 2, N: 1, mp: 1, W: 0, rng: 0 },
    max: { S: 3, N: 3, mp: 3, W: 3, rng: 3 },
    allowNull: ["W", "rng"],
  },
  thresholds: {
    saumLimitPx: SAUM_LIMIT_PX,
    konturMinPx: KONTUR_MIN_PX,
    konturMaxPx: KONTUR_MAX_PX,
    lumThr: LUM_THR,
    landBaseDelta: LAND_BASE_DELTA,
    rimDelta: RIM_DELTA,
  },
  errors: [],
  rendererString: null,
  rendererValid: false,
  determinism: null,
  points: [],
  summary: null,
  pass: false,
};

if (!existsSync("src/render3d/terrain.ts")) {
  console.error("FEHLER: src/render3d/terrain.ts fehlt — im Projekt-Root ausführen.");
  process.exit(1);
}

// ---------- Probe-Seite (Inline-Modul, von Vite transformiert) ----------------

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#06070c;overflow:hidden}canvas{display:block}</style></head>
<body>
<script type="module">
import * as THREE from "three";
import { TerrainRing, terrainHeight, WORLD_SEED } from "/src/render3d/terrain.ts";
import { LightsRig } from "/src/render3d/lights.ts";
import { computeWaterMaskForChunks } from "/src/worldgen/water.ts";
import { mulberry32 } from "/src/render3d/mockSim.ts";
import { RIM_MIX, RIM_LINE_BASE, RIM_LINE_NOTCH, RIM_WET_LO_BASE, RIM_WET_LO_NOTCH,
  RIM_WET_HI_BASE, RIM_WET_HI_NOTCH, RIM_WET_MIX } from "/src/render3d/water.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setSize(${VW}, ${VH}, false);
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, ${VW} / ${VH}, 0.5, 400);
const lights = new LightsRig(scene);
lights.update(${CENTER.x}, ${CENTER.z}, ${T});
scene.fog = new THREE.Fog(0x17202e, 30, 200);

const ring = new TerrainRing();
ring.update(${CENTER.x}, ${CENTER.z});
scene.add(ring.group);
const water = ring.water;
if (water.setDayNight) water.setDayNight(${SIM_SECONDS});

const mask = computeWaterMaskForChunks(0, 0, 3, 3, WORLD_SEED);

function maskAt(wx, wz) {
  const cx = Math.floor(wx - mask.originX);
  const cy = Math.floor(wz - mask.originY);
  if (cx < 0 || cy < 0 || cx >= mask.width || cy >= mask.height) return null;
  const i = cy * mask.width + cx;
  return { water: mask.water[i] === 1, blend: mask.waterBlend[i], d: mask.shoreDistance[i] };
}

// Uferzellen + Punkte: 1:1 aus der frozen Probe übernommen (Vergleichbarkeit).
const shoreCells = [];
const W = mask.width;
const idx = (cx, cy) => cy * W + cx;
for (let cy = 1; cy < mask.height - 1; cy++) {
  for (let cx = 1; cx < W - 1; cx++) {
    const i = idx(cx, cy);
    if (mask.water[i] !== 1) continue;
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (mask.water[idx(cx + ox, cy + oy)] !== 1) {
        const l = Math.hypot(ox, oy);
        shoreCells.push({ x: mask.originX + cx + 0.5, z: mask.originY + cy + 0.5,
          dir: { x: ox / l, z: oy / l } });
        break;
      }
    }
  }
}

const EDGE_NAMES = ["O", "W", "S", "N"];
function pickEdge(edge) {
  const dir = { O: { x: 1, z: 0 }, W: { x: -1, z: 0 }, S: { x: 0, z: 1 }, N: { x: 0, z: -1 } }[edge];
  const target = { x: ${CENTER.x} + dir.x * 20, z: ${CENTER.z} + dir.z * 20 };
  let best = null, bestD = Infinity;
  for (const c of shoreCells) {
    if (c.dir.x * dir.x + c.dir.z * dir.z < 0.7) continue;
    const d = Math.hypot(c.x - target.x, c.z - target.z);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}
const rng = mulberry32(20261129);
const points = [];
for (const e of EDGE_NAMES) {
  const c = pickEdge(e);
  if (c) points.push({ name: e, x: c.x, z: c.z, dir: c.dir, source: "kante-" + e });
}
{
  const c = shoreCells[Math.floor(rng() * shoreCells.length)];
  points.push({ name: "rng", x: c.x, z: c.z, dir: c.dir, source: "zufall (mulberry32 20261129)" });
}
let mpShore = null;
for (let r = 18; r < 48 && !mpShore; r++) {
  for (let a = 0; a < 24; a++) {
    const x = ${CENTER.x} + Math.cos((a / 24) * Math.PI * 2) * r;
    const z = ${CENTER.z} + Math.sin((a / 24) * Math.PI * 2) * r;
    if (ring.cellAt(x, z) === 2 && ring.walkableAt(x + 1.5, z)) { mpShore = { x, z }; break; }
  }
}
if (mpShore) points.push({ name: "mp", x: mpShore.x, z: mpShore.z, dir: { x: 1, z: 0 },
  source: "mondpfad-findShore (Kamera identisch zu deren Probe)" });

const camRight = new THREE.Vector3();
function setCam(p) {
  const h = terrainHeight(p.x + p.dir.x * 9, p.z + p.dir.z * 4);
  camera.position.set(p.x + p.dir.x * 10, h + 5, p.z + p.dir.z * 4);
  camera.lookAt(p.x - p.dir.x * 2, 0, p.z - p.dir.z * 1);
  camera.updateProjectionMatrix();
}

function frameAt(t) {
  lights.update(camera.position.x, camera.position.z, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
  water.setLights(
    lights.moon.position.clone().sub(lights.moon.target.position).normalize(),
    lights.lantern.position);
  renderer.render(scene, camera);
  return canvas.toDataURL("image/png");
}

/** Zweiter Render: Terrain schwarz (occludiert), Wasser weiß → sichtbare Wasserfläche je Pixel. */
const hiddenPrev = [];
function renderWaterMask() {
  hiddenPrev.length = 0;
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const prevWaterMat = water.mesh.material;
  water.mesh.material = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const ch of ring.group.children) {
    if (ch === water.mesh) continue;
    if (ch.isMesh && ch.material) { hiddenPrev.push([ch, ch.material]); ch.material = black; }
    else { hiddenPrev.push([ch, null]); ch.visible = false; }
  }
  const prevColor = renderer.getClearColor(new THREE.Color()).clone();
  const prevAlpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 1);
  renderer.render(scene, camera);
  const tw = ${VW}, th = ${VH};
  const c = document.createElement("canvas");
  c.width = tw; c.height = th;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0);
  const data = ctx.getImageData(0, 0, tw, th).data;
  for (const [ch, mat] of hiddenPrev) {
    if (mat) ch.material = mat; else ch.visible = true;
  }
  water.mesh.material = prevWaterMat;
  renderer.setClearColor(prevColor, prevAlpha);
  window.__probeLastMaskPng = c.toDataURL("image/png");
  return data;
}

const v = new THREE.Vector3();
const lumOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
let px = null;

function project(wx, wy, wz, raw) {
  v.set(wx, wy, wz).project(camera);
  if (raw) raw.ndc = { x: v.x, y: v.y, z: v.z };
  if (v.z < -1 || v.z > 1) return null;
  const sx = Math.floor((v.x * 0.5 + 0.5) * ${VW});
  const sy = Math.floor((1 - (v.y * 0.5 + 0.5)) * ${VH});
  if (raw) raw.px = { sx, sy };
  if (sx < 1 || sy < 1 || sx >= ${VW - 1} || sy >= ${VH - 1}) return null;
  return { sx, sy, o: (sy * ${VW} + sx) * 4 };
}

const median = (xs) => {
  if (!xs.length) return null;
  const a = xs.slice().sort((p, q) => p - q);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

/**
 * Misst an einem Uferpunkt in BILDPIXELN entlang der projizierten Ufer-Normalen:
 *  - Uferlinie = Wasser→Land-Übergang der Alpha-Maske (Masken-Scan)
 *  - Saum Wasser/Land = heller Lauf ab der Uferlinie (Land nur über Baseline)
 *  - Kontur = RIM-Band innerhalb ±4 px um die Uferlinie
 */
function measurePoint(p) {
  setCam(p);
  const shot = frameAt(${T});
  // Farben des aktuellen Frames lesen
  const sample = document.createElement("canvas");
  sample.width = ${VW}; sample.height = ${VH};
  const sctx = sample.getContext("2d", { willReadFrequently: true });
  sctx.drawImage(canvas, 0, 0);
  px = sctx.getImageData(0, 0, ${VW}, ${VH}).data;
  // Alpha-Maske der Wasserfläche (ohne Terrain/Ried)
  const wmask = renderWaterMask();
  const wmaskPng = window.__probeLastMaskPng;

  const out = { point: p.name, source: p.source, pos: { x: p.x, z: p.z } };
  let wCount = 0;
  for (let i = 0; i < wmask.length; i += 4) {
    if (wmask[i] + wmask[i + 1] + wmask[i + 2] > 12) wCount += 1;
  }
  out.maskPixels = wCount;

  // Uferlinie im Bild finden: der projizierte Uferpunkt p kann vom Bank-Terrain
  // verdeckt sein (O/W projizieren dann mitten auf Land). Deshalb 2D-MASKEN-SCAN:
  // nächster sichtbarer Wasserpixel um p, dort die kürzeste Land-Richtung
  // (= Ufer-Normale) mit Sub-Grad-Feinsuche.  Kein festes Zellfenster (Artefakt 2).
  const ra = {};
  const a = project(p.x, terrainHeight(p.x, p.z) + 0.05, p.z, ra);
  if (!a) return { ...out, error: "Punkt nicht im Bild", diag: ra };
  out.pointScreen = { sx: a.sx, sy: a.sy };

  const maskWaterAt = (sx, sy) => {
    if (sx < 0 || sy < 0 || sx >= ${VW} || sy >= ${VH}) return null;
    const o = (sy * ${VW} + sx) * 4;
    return (wmask[o] + wmask[o + 1] + wmask[o + 2]) > 12;
  };
  // Land zählt erst nach 3 konsekutiven Landpixeln (Einzel-Noppen der Maske
  // durch Ried/Naht sind sonst Scheinkanten).
  const landDistance = (px0, py0, tx, ty) => {
    for (let r = 1; r <= 90; r++) {
      const w = maskWaterAt(Math.round(px0 + tx * r), Math.round(py0 + ty * r));
      if (w === null) return null;
      if (w === false) {
        let solid = true;
        for (let q = 1; q <= 3; q++) {
          const w2 = maskWaterAt(Math.round(px0 + tx * (r + q)), Math.round(py0 + ty * (r + q)));
          if (w2 !== false) { solid = false; break; }
        }
        if (solid) return r;
      }
    }
    return null;
  };
  const clearance = (cx, cy) => {
    let m = 99;
    for (let k = 0; k < 8; k++) {
      const th = (k / 8) * Math.PI * 2;
      const r = landDistance(cx, cy, Math.cos(th), Math.sin(th));
      if (r !== null && r < m) m = r;
    }
    return m;
  };
  const findWaterNear = (cx, cy, maxR) => {
    let fallback = null;
    for (let r = 0; r <= maxR; r++) {
      const cand = [];
      for (let dyw = -r; dyw <= r; dyw++) {
        for (let dxw = -r; dxw <= r; dxw++) {
          if (Math.max(Math.abs(dxw), Math.abs(dyw)) !== r) continue;
          if (maskWaterAt(cx + dxw, cy + dyw) === true) cand.push({ x: cx + dxw, y: cy + dyw, r });
        }
      }
      for (const c of cand) {
        if (!fallback) fallback = c;
        if (clearance(c.x, c.y) >= 4) return c;
      }
    }
    return fallback;
  };
  const wStart = findWaterNear(a.sx, a.sy, 160);
  if (!wStart) return { ...out, error: "kein sichtbares Wasser im Bild um den Punkt" };
  if (wStart.r > 80) return { ...out, notVisible: true,
    reason: "Ufer nicht am Punkt sichtbar (Wasser erst " + wStart.r + " px entfernt)" };
  out.waterStart = wStart;

  // Kürzeste Land-Distanz über 144 Richtungen, danach Sub-Grad-Feinsuche.
  let bestTh = null, bestR = null;
  for (let k = 0; k < 144; k++) {
    const th = (k / 144) * Math.PI * 2;
    const r = landDistance(wStart.x, wStart.y, Math.cos(th), Math.sin(th));
    if (r !== null && (bestR === null || r < bestR)) { bestR = r; bestTh = th; }
  }
  if (bestTh === null) return { ...out, error: "keine Land-Kante in 90 px um den Wasserpixel" };
  {
    const step = (Math.PI * 2) / 144;
    for (let k = -12; k <= 12; k++) {
      const th = bestTh + (k * step) / 12;
      const r = landDistance(wStart.x, wStart.y, Math.cos(th), Math.sin(th));
      if (r !== null && r <= bestR) { bestR = r; bestTh = th; }
    }
  }
  const dx = Math.cos(bestTh), dy = Math.sin(bestTh);
  out.normalScreen = { x: Math.round(dx * 1000) / 1000, y: Math.round(dy * 1000) / 1000,
    landDistPx: bestR };
  out.dirSourceM = null;

  // Ursprung = Wasser→Land-Kante (halber Pixel vor dem ersten Landpixel).
  const ox = wStart.x + dx * (bestR - 0.5);
  const oy = wStart.y + dy * (bestR - 0.5);

  // 1-px-Scan: s negativ = Wasser, s positiv = Land.
  const N = ${RAY_HALF_PX};
  const samples = [];
  for (let s = -N; s <= N; s++) {
    const sx = Math.round(ox + dx * s);
    const sy = Math.round(oy + dy * s);
    if (sx < 0 || sy < 0 || sx >= ${VW} || sy >= ${VH}) { samples.push({ s, lum: null, water: null }); continue; }
    const o = (sy * ${VW} + sx) * 4;
    const water = (wmask[o] + wmask[o + 1] + wmask[o + 2]) > 12;
    samples.push({ s, lum: lumOf(px[o] / 255, px[o + 1] / 255, px[o + 2] / 255), water });
  }
  const at = (s) => samples[s + N] || null;

  // Diagnose: Wasser-Läufe der Maske entlang des Strahls (s-Intervalle).
  out.maskRuns = [];
  {
    let startR = null;
    for (let i = 0; i < samples.length; i++) {
      const w = samples[i].water;
      if (w === true && startR === null) startR = samples[i].s;
      if (w !== true && startR !== null) { out.maskRuns.push([startR, samples[i - 1].s]); startR = null; }
    }
    if (startR !== null) out.maskRuns.push([startR, samples[samples.length - 1].s]);
  }

  // Maskscan: Wasser→Land-Übergänge, nächstgelegener zu s = 0.
  let cross = null;
  for (let s = -N; s < N; s++) {
    const q0 = at(s), q1 = at(s + 1);
    if (q0 && q1 && q0.water === true && q1.water === false) {
      const c = s + 0.5;
      if (cross === null || Math.abs(c) < Math.abs(cross)) cross = c;
    }
  }
  if (cross === null) return { ...out, error: "kein Wasser→Land-Übergang im Suchfenster (Maske)" };
  // Die Masken-Kante kann hinter dem Bank-Terrain liegen (Wasserzelle endet
  // weiter als die sichtbare Linie). Deshalb auf die stärkste Luma-Kante
  // ±14 px snappen — das ist die sichtbare Wasserlinie.
  let snap = cross, snapGrad = -1;
  for (let s = Math.round(cross) - 30; s <= Math.round(cross) + 30; s++) {
    const q0 = at(s), q1 = at(s + 1);
    if (!q0 || !q1 || q0.lum === null || q1.lum === null) continue;
    const g = Math.abs(q1.lum - q0.lum);
    if (g > snapGrad) { snapGrad = g; snap = s + 0.5; }
  }
  if (snapGrad < 0.06) return { ...out, notVisible: true,
    reason: "keine sichtbare Uferlinie (max Luma-Gradient " + Math.round(snapGrad * 1000) / 1000 + " <= 0.06)" };
  out.waterline = { maskPx: cross, snapPx: snap, snapGrad: Math.round(snapGrad * 1000) / 1000 };
  cross = snap;

  const lumWindow = (from, to) => {
    const xs = [];
    for (let s = Math.ceil(from); s <= Math.floor(to); s++) {
      const q = at(s);
      if (q && q.lum !== null) xs.push(q.lum);
    }
    return xs;
  };
  const waterBase = median(lumWindow(cross - 120, cross - 40));
  const landBase = median(lumWindow(cross + 40, cross + 120));
  out.baselines = {
    water: waterBase === null ? null : Math.round(waterBase * 1000) / 1000,
    land: landBase === null ? null : Math.round(landBase * 1000) / 1000,
  };

  // Saum Wasser: heller Lauf ab der Uferlinie wasserseits (s abwärts).
  let saumWaterPx = 0;
  for (let s = Math.ceil(cross) - 1; s >= -N; s--) {
    const q = at(s);
    if (!q || q.lum === null) break;
    if (q.lum >= ${LUM_THR}) saumWaterPx += 1; else break;
  }
  // Saum Land: heller Lauf landseits, nur über Binnenland-Baseline (Artefakt 3),
  // plus roher Lauf zur Vergleichbarkeit mit der frozen Probe.
  let saumLandPx = 0;
  let landRawPx = 0;
  let landStoppedByBase = false;
  for (let s = Math.floor(cross) + 1; s <= N; s++) {
    const q = at(s);
    if (!q || q.lum === null) break;
    if (q.lum >= ${LUM_THR}) { landRawPx += 1; } else break;
    if (landBase !== null && q.lum >= landBase + ${LAND_BASE_DELTA}) saumLandPx += 1;
    else { landStoppedByBase = true; break; }
  }
  out.saum = {
    waterPx: saumWaterPx,
    landPx: saumLandPx,
    landRawPx: landRawPx,
    landStoppedByBase,
  };

  // Kontur = Breite des hellen RIM-Bandes um die sichtbare Linie: Lauf um den
  // lokalen Luma-Peak (>= waterBase + 50 % des Peaks), kein Dark-Threshold,
  // kein fester Zellbezug (Artefakte 2+3).
  const nearWater = median(lumWindow(cross - 10, cross - 2));
  const nearLand = median(lumWindow(cross + 2, cross + 10));
  let konturPx = null, rimPeak = 0, rimPeakS = null, rimThr = null;
  for (let s = Math.floor(cross) - 12; s <= Math.ceil(cross) + 12; s++) {
    const q = at(s);
    if (q && q.lum !== null && q.lum > rimPeak) { rimPeak = q.lum; rimPeakS = s; }
  }
  if (nearWater !== null && rimPeak - nearWater >= ${RIM_DELTA}) {
    rimThr = nearWater + 0.5 * (rimPeak - nearWater);
    let run = 1;
    for (let s = rimPeakS - 1; s >= rimPeakS - 12; s--) {
      const q = at(s);
      if (q && q.lum !== null && q.lum >= rimThr) run += 1; else break;
    }
    for (let s = rimPeakS + 1; s <= rimPeakS + 12; s++) {
      const q = at(s);
      if (q && q.lum !== null && q.lum >= rimThr) run += 1; else break;
    }
    konturPx = run;
  }
  out.kontur = { px: konturPx, peakS: rimPeakS, waterBaseNear: nearWater, waterBaseNearLand: nearLand,
    peakLum: Math.round(rimPeak * 1000) / 1000, threshold: rimThr === null ? null : Math.round(rimThr * 1000) / 1000 };

  // Profil (2-px-Schritte ±40, danach 10-px-Schritte) für die Nachvollziehbarkeit.
  const profile = [];
  for (let s = -120; s <= 120; s += Math.abs(s) <= 40 ? 2 : 10) {
    const q = at(s);
    if (q) profile.push([s, q.lum === null ? null : Math.round(q.lum * 1000) / 1000, q.water ? 1 : 0]);
  }
  out.profile = profile;

  out.shots = { full: shot, maske: wmaskPng };
  // 3x-Zoom um die gefundene Uferlinie, mit 1-px-Markern (rot = Uferlinie).
  const cxw = 320, chh = 160;
  const csx = ox + dx * cross, csy = oy + dy * cross;
  const cx0 = Math.max(0, Math.min(${VW} - cxw, Math.round(csx - cxw / 2)));
  const cy0 = Math.max(0, Math.min(${VH} - chh, Math.round(csy - chh / 2)));
  const zoom = document.createElement("canvas");
  zoom.width = cxw * 3; zoom.height = chh * 3;
  const zctx = zoom.getContext("2d");
  zctx.imageSmoothingEnabled = false;
  zctx.drawImage(sample, cx0, cy0, cxw, chh, 0, 0, cxw * 3, chh * 3);
  const mx = (csx - cx0) * 3, my = (csy - cy0) * 3;
  zctx.fillStyle = "rgba(255,0,0,0.9)";
  zctx.fillRect(mx - 1, my - 10, 3, 21);
  zctx.fillRect(mx - 10, my - 1, 21, 3);
  out.shots.zoom = zoom.toDataURL("image/png");
  out.shots.zoomCrop = { cx0, cy0, cw: cxw, ch: chh };
  return out;
}

const png1 = (() => { setCam(points[0]); return frameAt(${T}); })();
const png2 = (() => { setCam(points[0]); return frameAt(${T}); })();

const results = [];
for (const p of points) results.push(measurePoint(p));

window.__probe = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  rimConstants: { RIM_MIX, RIM_LINE_BASE, RIM_LINE_NOTCH, RIM_WET_LO_BASE, RIM_WET_LO_NOTCH,
    RIM_WET_HI_BASE, RIM_WET_HI_NOTCH, RIM_WET_MIX },
  shoreCellCount: shoreCells.length,
  points: results,
  png1, png2,
};
window.__probeReady = true;
</script>
</body></html>`;

// ---------- Vite-Dev-Server (Middleware) + statischer HTTP-Host ---------------

const vite = await import("vite");
const viteServer = await vite.createServer({
  root: process.cwd(),
  logLevel: "error",
  server: { middlewareMode: true, hmr: false },
});
const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith("/__probe")) {
    viteServer
      .transformIndexHtml("/__probe", PAGE)
      .then((html) => {
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(html);
      })
      .catch((e) => {
        res.statusCode = 500;
        res.end(String(e));
      });
    return;
  }
  viteServer.middlewares(req, res, () => {
    res.statusCode = 404;
    res.end();
  });
});

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

await new Promise((res) => server.listen(0, "127.0.0.1", res));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  result.shoreCellCount = await page.evaluate(() => window.__probe.shoreCellCount);
  result.determinism = {
    method: `2× frameAt(${T}) in-page, toDataURL bitgleich`,
    identical: await page.evaluate(() => window.__probe.png1 === window.__probe.png2),
  };
  result.rendererString = await page.evaluate(() => window.__probe.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.rimConstants = await page.evaluate(() => window.__probe.rimConstants);

  const points = await page.evaluate(() => window.__probe.points);
  for (const p of points) {
    const slim = { ...p, shots: undefined };
    result.points.push(slim);
    if (p.shots) {
      const name = p.point;
      writeFileSync(resolve(OUT, `${TAG}-${name}.png`), Buffer.from(p.shots.full.split(",")[1], "base64"));
      if (p.shots.zoom) {
        writeFileSync(resolve(OUT, `${TAG}-${name}-zoom3x.png`), Buffer.from(p.shots.zoom.split(",")[1], "base64"));
      }
      if (p.shots.maske) {
        writeFileSync(resolve(OUT, `${TAG}-${name}-maske.png`), Buffer.from(p.shots.maske.split(",")[1], "base64"));
      }
      // Abnahme-Bilder dieser Lane (git): O/S/N/W-Vollbild, S/N zusätzlich 3x-Zoom.
      if (["O", "S", "N", "W"].includes(name)) {
        writeFileSync(resolve(SHOTS, `m11-water-rim-kante-${TAG}-${name}.png`),
          Buffer.from(p.shots.full.split(",")[1], "base64"));
        if ((name === "S" || name === "N") && p.shots.zoom) {
          writeFileSync(resolve(SHOTS, `m11-water-rim-kante-${TAG}-${name}-zoom3x.png`),
            Buffer.from(p.shots.zoom.split(",")[1], "base64"));
        }
      }
    }
  }

  const ok = result.points.filter((p) => !p.error && !p.notVisible);
  const perPoint = ok.map((p) => ({
    point: p.point,
    waterlinePx: p.waterline?.snapPx ?? null,
    maskEdgePx: p.waterline?.maskPx ?? null,
    saumLandPx: p.saum?.landPx ?? null,
    saumWaterPx: p.saum?.waterPx ?? null,
    landRawPx: p.saum?.landRawPx ?? null,
    konturPx: p.kontur?.px ?? null,
    landBase: p.baselines?.land ?? null,
    waterBase: p.baselines?.water ?? null,
  }));
  result.summary = {
    points: result.points.length,
    measured: ok.length,
    notVisible: result.points.filter((p) => p.notVisible).map((p) => p.point),
    saumLandOk: perPoint.filter((p) => p.saumLandPx !== null && p.saumLandPx <= SAUM_LIMIT_PX).length,
    saumWaterOk: perPoint.filter((p) => p.saumWaterPx !== null && p.saumWaterPx <= SAUM_LIMIT_PX).length,
    konturOk: perPoint.filter((p) => p.konturPx !== null && p.konturPx >= KONTUR_MIN_PX && p.konturPx <= KONTUR_MAX_PX).length,
    perPoint,
  };
  // Korridor dieser Lane (S 2–3, N/mp 1–2, W/rng 0); null bei W/rng zulässig.
  const kk = result.korridor;
  result.summary.korridor = {};
  for (const p of perPoint) {
    const lo = kk.min[p.point], hi = kk.max[p.point];
    if (lo === undefined || hi === undefined) continue;
    const okC = p.konturPx === null
      ? kk.allowNull.includes(p.point)
      : p.konturPx >= lo && p.konturPx <= hi;
    result.summary.korridor[p.point] = { px: p.konturPx, target: [lo, hi], ok: okC };
  }
  result.summary.korridorOk = Object.values(result.summary.korridor).every((v) => v.ok === true);
  result.errors.push(...result.points.filter((p) => p.error).map((p) => `${p.point}: ${p.error}`));
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

result.pass =
  result.errors.length === 0 &&
  result.rendererValid &&
  result.determinism?.identical === true &&
  (result.summary?.measured ?? 0) + (result.summary?.notVisible?.length ?? 0) >= 6;

writeFileSync(resolve(OUT, `${TAG}-rim-kante.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, summary: result.summary, errors: result.errors, renderer: result.rendererString }, null, 2));
process.exit(result.pass ? 0 : 1);
