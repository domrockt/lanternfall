/**
 * scripts/m11-ufer-wasserseite-r2-probe.mjs
 * Lane m11-render3d-ufer-wasserseite-r2 (K0/K2), Probe uebernommen aus
 * m11-render3d-ufer-plateau-kontur (git show fb089b095:scripts/m11-ufer-plateau-probe.mjs).
 *
 * ZIEL: das helle, treppige Band auf der WASSERSEITE der S-Ufer-Kante messen —
 * vorher (Ist-Stand) und nachher (Fix). Gemessen wird an denselben 8 festen
 * Weltpunkten der S-Ufer-Kante (Seed 1234, Wasserzelle mit Land-Nachbar +z,
 * nach x einsortiert, 8 Quantile um (52,5 | 26,5)), je Aufloesung 640x360 und
 * 1280x720 (Spielerblick). Kein 960er Zwischenwert mehr (der war nur die
 * Vorgaenger-Probe).
 *
 * Metriken (Definitionen VOR der Messung fixiert, siehe GATE):
 *  - stufenHoehePx  = Breite des hellen RIM-Bandes um den lokalen Luma-Peak
 *                     (lum >= Wasserbase + 50 % Peak-Hub) — Peak-Methode der
 *                     Vorgaenger-Lanes, damit die Zahl mit "7 px"/"3 px"
 *                     vergleichbar bleibt. Gate <= 2 px.
 *  - harteStufen8px = max. Anzahl harter Luma-Spruenge (|dLum| >= 0,04 zwischen
 *                     Nachbarpixeln) in einem 8-px-Fenster wasserseits
 *                     (cross-8 .. cross+2). Das ist der Treppen-Indikator
 *                     DIESER Lane; die alte Definition (flache Laeufe >= 2 px)
 *                     zaehlt Land-/Wasserflaechen mit und ist laut Vorlane kein
 *                     gueltiger Treppen-Indikator — steht als stufenAnzahl8px
 *                     nur informativ im JSON. Gate <= 1.
 *  - lumaExcess     = rimPeakLum - Wasserbase (Median cross-20..cross-6).
 *                     1 Helligkeitsstufe = 0,0806 Luma = Abstand fogBlue->fog
 *                     (Paletten-Wasserrampe, src/palette.ts) — kleinster
 *                     Nachbar-Schritt der Neutral-/Wasserfarben. Gate: Exzess
 *                     <= 1 Stufe (Vorher-Wert ~0,38 = ~4,7 Stufen).
 *  - Diagnose wasserAus (Wasser-Mesh versteckt): bleibt das Band? (A/B-Ursache)
 *  - Hoehenfeld/Maske: FNV-Hash ueber 64x64 terrainHeight-Samples (1,5-m-Raster
 *    ab 16|16) + ueber water/shoreDistance der Maske + WATER_LEVEL_M. Muss
 *    vorher/nachher bitgleich sein (Fix ist Render-only).
 *
 * Kein FPS-Skript → OHNE flock:
 *   node scripts/m11-ufer-wasserseite-r2-probe.mjs --tag=vorher --w=640 --h=360
 *   node scripts/m11-ufer-wasserseite-r2-probe.mjs --tag=vorher --w=1280 --h=720
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-ufer-wasserseite-r2/<tag>-<w>x<h>.json
 *           …/<tag>-<w>x<h>-S<n>.png / -zoom4x.png / -wasseraus.png / -toonflach.png
 *           shots/abnahme/m11-ufer-wasserseite-r2-<tag>-<w>x<h>-kontaktbogen.png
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
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-ufer-wasserseite-r2")));
const SHOTS = resolve("shots/abnahme");
const VW = parseInt(arg("w", "640"), 10);
const VH = parseInt(arg("h", "360"), 10);
const RES = `${VW}x${VH}`;
const T = 7.25;
const SIM_SECONDS = 300;
const CENTER = { x: 48, z: 48 };
const POINT_COUNT = 8;

/** 1 Helligkeitsstufe = fogBlue->fog (Palette, src/palette.ts). */
const LUMA_STEP = 0.0806;

/** Akzeptanzgrenze (VOR der Messung fixiert, Briefing K0/K2). */
const GATE = {
  stufenHoehePxMax: 2, // RIM-Band <= 2 px
  harteStufen8pxMax: 1, // hoechstens 1 harter Sprung je 8-px-Fenster
  lumaExcessMax: Math.round(LUMA_STEP * 1000) / 1000, // <= 1 Helligkeitsstufe
};

const result = {
  script: "scripts/m11-ufer-wasserseite-r2-probe.mjs",
  tag: TAG,
  resolution: RES,
  at: new Date().toISOString(),
  stage: `S-Ufer wasserseitiges Band (tag=${TAG}, ${RES})`,
  gate: GATE,
  lumaStep: LUMA_STEP,
  method: {
    points: `8 feste Punkte der S-Ufer-Kante: Wasserzelle mit Land-Nachbar +z, nach x sortiert, 8 Quantile (Seed ${1234}) um (52.5|26.5)`,
    uferlinie: "2D-Masken-Scan (Wasser-Render weiss/Terrain schwarz) + Snap auf staerkste Luma-Kante ±30 px",
    stufenHoehePx: "Breite des hellen RIM-Bandes um den lokalen Luma-Peak (lum >= Wasserbase + 50 % Peak-Hub), Peak-Methode der Vorgaenger-Lane",
    harteStufen8px: "max. Anzahl Nachbar-Pixel-Spruenge |dLum| >= 0,04 in einem 8-px-Fenster [cross-8, cross+2] (Treppen-Indikator dieser Lane)",
    stufenAnzahl8px: "informativ: alte Definition (flache Laeufe >= 2 px, |dLum| <= 0,012 nach 3-px-Median) — zaehlt Flaechen mit, kein Gate",
    lumaExcess: "rimPeakLum - Wasserbase; 1 Helligkeitsstufe = 0,0806 (fogBlue->fog, Paletten-Wasserrampe)",
    hashes: "FNV-1a ueber 64x64 terrainHeight (1,5-m-Raster ab 16|16) + water/shoreDistance der Maske + WATER_LEVEL_M",
    diagnose: "wasserAus (Wasser-Mesh aus), toonFlach (Terrain untexturiert, Toon-Licht)",
  },
  errors: [],
  rendererString: null,
  rendererValid: false,
  determinism: null,
  drawCalls: null,
  heightfieldHash: null,
  maskHash: null,
  waterLevel: null,
  points: [],
  summary: null,
  gateOk: false,
  pass: false,
};

if (!existsSync("src/render3d/terrain.ts")) {
  console.error("FEHLER: src/render3d/terrain.ts fehlt — im Projekt-Root ausfuehren.");
  process.exit(1);
}

// ---------- Probe-Seite (Inline-Modul, von Vite transformiert) ----------------

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#06070c;overflow:hidden}canvas{display:block}</style></head>
<body>
<script type="module">
import * as THREE from "three";
import { TerrainRing, terrainHeight, WORLD_SEED } from "/src/render3d/terrain.ts";
import { WATER_LEVEL_M } from "/src/worldgen/terrain.ts";
import { LightsRig } from "/src/render3d/lights.ts";
import { toonGradientMap } from "/src/render3d/materials.ts";
import { computeWaterMaskForChunks } from "/src/worldgen/water.ts";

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
if (water && water.setDayNight) water.setDayNight(${SIM_SECONDS});

const mask = computeWaterMaskForChunks(0, 0, 3, 3, WORLD_SEED);
const W = mask.width;

// ---- 8 feste Punkte der S-Ufer-Kante (deterministisch) ----------------------
const sCells = [];
for (let cy = 1; cy < mask.height - 1; cy++) {
  for (let cx = 1; cx < W - 1; cx++) {
    const i = cy * W + cx;
    if (mask.water[i] !== 1) continue;
    const south = (cy + 1) * W + cx;
    if (mask.water[south] === 0) {
      sCells.push({ x: mask.originX + cx + 0.5, z: mask.originY + cy + 0.5, dir: { x: 0, z: 1 } });
    }
  }
}
sCells.sort((a, b) => a.x - b.x || a.z - b.z);
// EIN Ufer (der S-Punkt der Vorgaenger-Lane, (52.5, 26.5)): 8 Punkte entlang
// dieser Sued-Ufer-Kante, damit alle denselben Ufercharakter messen.
const ANCHOR = { x: 52.5, z: 26.5 };
let cand = sCells.filter((c) => Math.abs(c.x - ANCHOR.x) <= 11 && Math.abs(c.z - ANCHOR.z) <= 8);
if (cand.length < ${POINT_COUNT}) {
  cand = sCells
    .slice()
    .sort((a, b) => Math.hypot(a.x - ANCHOR.x, a.z - ANCHOR.z) - Math.hypot(b.x - ANCHOR.x, b.z - ANCHOR.z));
}
cand.sort((a, b) => a.x - b.x || a.z - b.z);
const points = [];
for (let k = 0; k < ${POINT_COUNT}; k++) {
  const idx = Math.min(cand.length - 1, Math.round(((k + 0.5) / ${POINT_COUNT}) * (cand.length - 1)));
  const c = cand[idx];
  points.push({ name: "S" + (k + 1), x: c.x, z: c.z, dir: c.dir, source: "S-Ufer (" + ANCHOR.x + "," + ANCHOR.z + ") Quantil " + (k + 1) + "/" + ${POINT_COUNT} });
}

// ---- Hoehenfeld-/Masken-Hash (Fix muss Render-only sein) --------------------
function fnv1a(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
let hf = "";
for (let gz = 0; gz < 64; gz++) for (let gx = 0; gx < 64; gx++) hf += terrainHeight(16 + gx * 1.5, 16 + gz * 1.5).toFixed(4) + ",";
const heightfieldHash = fnv1a(hf);
let mh = "";
for (let i = 0; i < mask.shoreDistance.length; i++) mh += mask.water[i] + ":" + Math.round(mask.shoreDistance[i] * 1000) + ";";
const maskHash = fnv1a(mh);

/** Pixel-Skalierung gegenueber 640x360 — Suchfenster muessen weltgleich bleiben. */
const PXS = ${VW} / 640;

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
  if (water) {
    water.update(t, camera.position, camRight);
    water.setLights(
      lights.moon.position.clone().sub(lights.moon.target.position).normalize(),
      lights.lantern.position);
  }
  renderer.render(scene, camera);
  return canvas.toDataURL("image/png");
}

const hiddenPrev = [];
function renderWaterMask() {
  hiddenPrev.length = 0;
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const prevWaterMat = water ? water.mesh.material : null;
  if (water) water.mesh.material = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const ch of ring.group.children) {
    if (water && ch === water.mesh) continue;
    if (ch === water?.reedMesh) { hiddenPrev.push([ch, null]); ch.visible = false; continue; }
    if (ch.isMesh && ch.material) { hiddenPrev.push([ch, ch.material]); ch.material = black; }
    else { hiddenPrev.push([ch, null]); ch.visible = false; }
  }
  const prevColor = renderer.getClearColor(new THREE.Color()).clone();
  const prevAlpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 1);
  renderer.render(scene, camera);
  const c = document.createElement("canvas");
  c.width = ${VW}; c.height = ${VH};
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0);
  const data = ctx.getImageData(0, 0, ${VW}, ${VH}).data;
  for (const [ch, mat] of hiddenPrev) { if (mat) ch.material = mat; else ch.visible = true; }
  if (water) water.mesh.material = prevWaterMat;
  renderer.setClearColor(prevColor, prevAlpha);
  window.__probeLastMaskPng = c.toDataURL("image/png");
  return data;
}

/** Material-Varianten fuer die Ursachen-Diagnose (immer restauriert). */
const terrainMeshes = () => ring.group.children.filter((ch) => ch.isMesh && (!water || ch !== water.mesh) && ch !== water?.reedMesh);
function withMaterials(makeMat, fn) {
  const prev = [];
  for (const ch of terrainMeshes()) { prev.push([ch, ch.material]); ch.material = makeMat(); }
  try { fn(); } finally {
    for (const [ch, mat] of prev) { ch.material.dispose?.(); ch.material = mat; }
  }
}

const v = new THREE.Vector3();
const lumOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const median = (xs) => {
  if (!xs.length) return null;
  const a = xs.slice().sort((p, q) => p - q);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

let px = null;
function readPixels() {
  const c = document.createElement("canvas");
  c.width = ${VW}; c.height = ${VH};
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0);
  px = ctx.getImageData(0, 0, ${VW}, ${VH}).data;
}

function project(wx, wy, wz) {
  v.set(wx, wy, wz).project(camera);
  if (v.z < -1 || v.z > 1) return null;
  const sx = Math.floor((v.x * 0.5 + 0.5) * ${VW});
  const sy = Math.floor((1 - (v.y * 0.5 + 0.5)) * ${VH});
  if (sx < 1 || sy < 1 || sx >= ${VW - 1} || sy >= ${VH - 1}) return null;
  return { sx, sy };
}

/**
 * Bildmetrik: Uferlinie finden (Maske + Luma-Snap) und entlang der Bild-
 * Normalen das 1-px-Luma-Profil + RIM-Band/Trittstufen messen.
 * Liefert ausserdem die px->Weltmeter-Zuordnung entlang der Ufer-Normalen.
 */
function measureScreen(p, wmask, opts = {}) {
  const ra = project(p.x, terrainHeight(p.x, p.z) + 0.05, p.z);
  if (!ra) return { error: "Punkt nicht im Bild" };
  const maskWaterAt = (sx, sy) => {
    if (sx < 0 || sy < 0 || sx >= ${VW} || sy >= ${VH}) return null;
    const o = (sy * ${VW} + sx) * 4;
    return (wmask[o] + wmask[o + 1] + wmask[o + 2]) > 12;
  };
  const landDistance = (px0, py0, tx, ty) => {
    for (let r = 1; r <= 90 * PXS; r++) {
      const w0 = maskWaterAt(Math.round(px0 + tx * r), Math.round(py0 + ty * r));
      if (w0 === null) return null;
      if (w0 === false) {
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
        if (clearance(c.x, c.y) >= 4 * PXS) return c;
      }
    }
    return fallback;
  };
  const wStart = findWaterNear(ra.sx, ra.sy, 160 * PXS);
  if (!wStart) return { error: "kein sichtbares Wasser im Bild um den Punkt" };
  if (wStart.r > 80 * PXS) return { notVisible: true, reason: "Wasser erst " + wStart.r + " px entfernt" };

  let bestTh = null, bestR = null;
  for (let k = 0; k < 144; k++) {
    const th = (k / 144) * Math.PI * 2;
    const r = landDistance(wStart.x, wStart.y, Math.cos(th), Math.sin(th));
    if (r !== null && (bestR === null || r < bestR)) { bestR = r; bestTh = th; }
  }
  if (bestTh === null) return { error: "keine Land-Kante in 90*PXS px um den Wasserpixel" };
  {
    const step = (Math.PI * 2) / 144;
    for (let k = -12; k <= 12; k++) {
      const th = bestTh + (k * step) / 12;
      const r = landDistance(wStart.x, wStart.y, Math.cos(th), Math.sin(th));
      if (r !== null && r <= bestR) { bestR = r; bestTh = th; }
    }
  }
  const dx = Math.cos(bestTh), dy = Math.sin(bestTh);
  const ox = wStart.x + dx * (bestR - 0.5);
  const oy = wStart.y + dy * (bestR - 0.5);

  const N = 60;
  const samples = [];
  for (let s = -N; s <= N; s++) {
    const sx = Math.round(ox + dx * s);
    const sy = Math.round(oy + dy * s);
    if (sx < 0 || sy < 0 || sx >= ${VW} || sy >= ${VH}) { samples.push({ s, lum: null, water: null }); continue; }
    const o = (sy * ${VW} + sx) * 4;
    const waterPx = (wmask[o] + wmask[o + 1] + wmask[o + 2]) > 12;
    samples.push({ s, lum: lumOf(px[o] / 255, px[o + 1] / 255, px[o + 2] / 255), water: waterPx });
  }
  const at = (s) => samples[s + N] || null;

  let cross = null;
  for (let s = -N; s < N; s++) {
    const q0 = at(s), q1 = at(s + 1);
    if (q0 && q1 && q0.water === true && q1.water === false) {
      const c = s + 0.5;
      if (cross === null || Math.abs(c) < Math.abs(cross)) cross = c;
    }
  }
  if (cross === null) return { error: "kein Wasser→Land-Übergang im Suchfenster (Maske)" };
  let snap = cross, snapGrad = -1;
  for (let s = Math.round(cross) - 30 * PXS; s <= Math.round(cross) + 30 * PXS; s++) {
    const q0 = at(s), q1 = at(s + 1);
    if (!q0 || !q1 || q0.lum === null || q1.lum === null) continue;
    const g = Math.abs(q1.lum - q0.lum);
    if (g > snapGrad) { snapGrad = g; snap = s + 0.5; }
  }
  if (snapGrad < 0.04) return { notVisible: true, reason: "keine sichtbare Uferlinie (max Gradient " + Math.round(snapGrad * 1000) / 1000 + ")" };
  cross = snap;

  const lumWindow = (from, to) => {
    const xs = [];
    for (let s = Math.ceil(from); s <= Math.floor(to); s++) { const q = at(s); if (q && q.lum !== null) xs.push(q.lum); }
    return xs;
  };
  const waterBase = median(lumWindow(cross - 20 * PXS, cross - 6 * PXS));
  const landBase = median(lumWindow(cross + 14 * PXS, cross + 40 * PXS));

  // RIM-Band (Stufenhoehe): Peak + Lauf >= nearWater + 50 % Hub, ±16 px.
  const nearWater = median(lumWindow(cross - 8 * PXS, cross - 2 * PXS));
  let rimPeak = 0, rimPeakS = null;
  for (let s = Math.floor(cross) - 14 * PXS; s <= Math.ceil(cross) + 14 * PXS; s++) {
    const q = at(s);
    if (q && q.lum !== null && q.lum > rimPeak) { rimPeak = q.lum; rimPeakS = s; }
  }
  let stufenHoehePx = null, rimThr = null;
  // Nachweis-Schwelle 0,02 statt 0,08: das Gate dieser Lane erlaubt nur
  // <= 1 Helligkeitsstufe (0,0806) Peak-Exzess — mit der alten 0,08-Schwelle
  // waere der per Gate geforderte Fix per Definition nicht auffindbar.
  if (nearWater !== null && rimPeak - nearWater >= 0.02) {
    rimThr = nearWater + 0.5 * (rimPeak - nearWater);
    let run = 1;
    for (let s = rimPeakS - 1; s >= rimPeakS - 16 * PXS; s--) { const q = at(s); if (q && q.lum !== null && q.lum >= rimThr) run += 1; else break; }
    for (let s = rimPeakS + 1; s <= rimPeakS + 16 * PXS; s++) { const q = at(s); if (q && q.lum !== null && q.lum >= rimThr) run += 1; else break; }
    stufenHoehePx = run;
  }

  // Luma-Exzess des Bandes gegen die Wasserflaeche (Gate) + harte
  // Nachbar-Spruenge (|dLum| >= 0,04) je 8-px-Fenster wasserseits.
  const lumaExcess = waterBase === null ? null : Math.round((rimPeak - waterBase) * 1000) / 1000;
  let harteStufen8px = 0;
  for (let w0 = Math.ceil(cross) - 8; w0 <= Math.ceil(cross) - 6; w0++) {
    let n = 0;
    for (let s = w0; s < w0 + 8; s++) {
      const q0 = at(s), q1 = at(s + 1);
      if (q0 && q1 && q0.lum !== null && q1.lum !== null && Math.abs(q1.lum - q0.lum) >= 0.04) n += 1;
    }
    if (n > harteStufen8px) harteStufen8px = n;
  }

  // Trittstufen (alte Definition, informativ): 3-px-Median, dann Laeufe >= 2 px.
  const smooth = [];
  for (let s = -N; s <= N; s++) {
    const win = [];
    for (let q = s - 1; q <= s + 1; q++) { const z = at(q); if (z && z.lum !== null) win.push(z.lum); }
    smooth.push({ s, lum: win.length ? median(win) : null });
  }
  const smAt = (s) => smooth[s + N];
  const from = Math.ceil(cross) - 4;
  const to = Math.ceil(cross) + 12;
  const treads = [];
  for (let base = from; base <= to - 1; base++) {
    let end = base;
    while (end < to) {
      const a = smAt(end), b = smAt(end + 1);
      if (!a || !b || a.lum === null || b.lum === null) break;
      if (Math.abs(b.lum - a.lum) > 0.012) break;
      end += 1;
    }
    const len = end - base + 1;
    if (len >= 2) { treads.push([base, end]); base = end; }
  }
  let stufenAnzahl8px = 0;
  for (let w0 = from; w0 <= to - 7; w0++) {
    const n = treads.filter(([a, b]) => a <= w0 + 7 && b >= w0).length;
    if (n > stufenAnzahl8px) stufenAnzahl8px = n;
  }

  // px -> Weltmeter entlang der Ufer-Normalen (0,02-m-Samples, projiziert).
  const worldSamples = [];
  for (let sw = -1.5; sw <= 2.5; sw += 0.02) {
    const sx0 = p.x - p.dir.x * sw, sz0 = p.z - p.dir.z * sw; // wasserseits negativ
    const pr = project(sx0, terrainHeight(sx0, sz0) + 0.02, sz0);
    if (!pr) continue;
    const ss = Math.round((pr.sx - ox) * dx + (pr.sy - oy) * dy);
    worldSamples.push({ s: ss, w: sw });
  }
  const worldAt = (s) => {
    let best = null, bd = 1e9;
    for (const w of worldSamples) { const d = Math.abs(w.s - s); if (d < bd) { bd = d; best = w; } }
    return best && bd <= 3 ? best.w : null;
  };
  let rimWidthM = null;
  if (stufenHoehePx !== null) {
    const a = worldAt(Math.floor(cross + (rimPeakS - cross) - stufenHoehePx / 2));
    const b = worldAt(Math.floor(cross + (rimPeakS - cross) + stufenHoehePx / 2));
    if (a !== null && b !== null) rimWidthM = Math.round(Math.abs(b - a) * 100) / 100;
  }

  const profile = [];
  for (let s = -16 * PXS; s <= 24 * PXS; s++) {
    const q = at(s);
    if (q) profile.push([s, q.lum === null ? null : Math.round(q.lum * 1000) / 1000, q.water ? 1 : 0]);
  }

  return {
    waterlinePx: Math.round(cross * 10) / 10,
    snapGrad: Math.round(snapGrad * 1000) / 1000,
    baselines: {
      water: waterBase === null ? null : Math.round(waterBase * 1000) / 1000,
      land: landBase === null ? null : Math.round(landBase * 1000) / 1000,
    },
    stufenHoehePx,
    stufenAnzahl8px,
    harteStufen8px,
    lumaExcess,
    rimWidthM,
    rimPeakLum: Math.round(rimPeak * 1000) / 1000,
    profile,
    ray: { ox: Math.round(ox), oy: Math.round(oy), dx: Math.round(dx * 1000) / 1000, dy: Math.round(dy * 1000) / 1000 },
    ...opts,
  };
}

/** Generator-Profil: 0,05-m-Schritte + 1-m-Mesh-Stuetzung. */
function measureGenerator(p) {
  const cont = [];
  for (let s = -3; s <= 3.0001; s += 0.05) {
    const x = p.x + p.dir.x * s, z = p.z + p.dir.z * s;
    cont.push([Math.round(s * 100) / 100, terrainHeight(x, z)]);
  }
  const hAt = (s) => terrainHeight(p.x + p.dir.x * s, p.z + p.dir.z * s);
  // Null-Durchgang (Wasserlinie) suchen, linear zwischen 0,01-m-Samples.
  let crossS = null;
  for (let s = -3; s < 3; s += 0.01) {
    const a = hAt(s), b = hAt(s + 0.01);
    if (a < 0 && b >= 0) { crossS = s + 0.01 * (-a / (b - a)); break; }
  }
  const slopeAtCross = crossS === null ? null : (hAt(crossS + 0.05) - hAt(crossS - 0.05)) / 0.1;
  // Flaches Schelf: zusammenhaengender Bereich |h| < 0.10 m um den Null-Durchgang.
  let shelfW = null;
  if (crossS !== null) {
    let lo = crossS, hi = crossS;
    while (lo > -3 && Math.abs(hAt(lo - 0.05)) < 0.1) lo -= 0.05;
    while (hi < 3 && Math.abs(hAt(hi + 0.05)) < 0.1) hi += 0.05;
    shelfW = Math.round((hi - lo) * 100) / 100;
  }
  // Mesh-Stuetzung: 1-m-Rasterpunkte in +z-Richtung ab dem naechsten Gitterpunkt.
  const mesh = [];
  const z0 = Math.ceil(p.z);
  for (let k = -3; k <= 4; k++) {
    const z = z0 + k;
    mesh.push([z, terrainHeight(Math.round(p.x), z)]);
  }
  let meshStepMax = 0;
  for (let i = 1; i < mesh.length; i++) meshStepMax = Math.max(meshStepMax, Math.abs(mesh[i][1] - mesh[i - 1][1]));
  return {
    crossS: crossS === null ? null : Math.round(crossS * 100) / 100,
    slopeAtCross: slopeAtCross === null ? null : Math.round(slopeAtCross * 1000) / 1000,
    shelfWidthM: shelfW,
    meshStepMaxM: Math.round(meshStepMax * 1000) / 1000,
    contour: cont.map(([s, h]) => [s, Math.round(h * 1000) / 1000]),
    meshGrid: mesh.map(([z, h]) => [z, Math.round(h * 1000) / 1000]),
  };
}

function zoomCrop(sx, sy, w, h, scale, marks) {
  const c = document.createElement("canvas");
  c.width = w * scale; c.height = h * scale;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const cx0 = Math.max(0, Math.min(${VW} - w, Math.round(sx - w / 2)));
  const cy0 = Math.max(0, Math.min(${VH} - h, Math.round(sy - h / 2)));
  ctx.drawImage(canvas, cx0, cy0, w, h, 0, 0, w * scale, h * scale);
  ctx.fillStyle = "rgba(255,0,0,0.9)";
  for (const m of marks || []) {
    ctx.fillRect((m.x - cx0) * scale - 1, (m.y - cy0) * scale - 6, 3, 13);
  }
  return { png: c.toDataURL("image/png"), crop: { cx0, cy0, w, h, scale } };
}

const results = [];
for (const p of points) {
  const out = { point: p.name, source: p.source, pos: { x: p.x, z: p.z } };
  out.generator = measureGenerator(p);

  setCam(p);
  out.shots = {};
  out.shots.full = frameAt(${T});
  readPixels();
  const wmask = renderWaterMask();
  out.shots.maske = window.__probeLastMaskPng;
  const main = measureScreen(p, wmask);
  if (main.error) { out.error = main.error; results.push(out); continue; }
  if (main.notVisible) { out.notVisible = true; out.reason = main.reason; results.push(out); continue; }
  out.screen = main;
  const marks = [{ x: Math.round(main.ray.ox + main.ray.dx * main.waterlinePx), y: Math.round(main.ray.oy + main.ray.dy * main.waterlinePx) }];
  const zc = zoomCrop(marks[0].x, marks[0].y, 160 * PXS, 90 * PXS, 4, marks);
  out.shots.zoom = zc.png;
  out.shots.zoomCrop = zc.crop;

  // Diagnose 1: Wasser-Mesh aus (gleiche Kamera) → kommt das Band aus water.ts?
  if (water) {
    water.mesh.visible = false;
    if (water.reedMesh) water.reedMesh.visible = false;
    const noWater = frameAt(${T});
    readPixels();
    const dm = (() => {
      const vals = [];
      for (let s = -10; s <= 16; s++) {
        const sx = Math.round(main.ray.ox + main.ray.dx * (main.waterlinePx + s));
        const sy = Math.round(main.ray.oy + main.ray.dy * (main.waterlinePx + s));
        const oo = (sy * ${VW} + sx) * 4;
        vals.push([s, lumOf(px[oo] / 255, px[oo + 1] / 255, px[oo + 2] / 255)]);
      }
      const near = median(vals.filter(([s]) => s >= -10 && s <= -4).map(([, l]) => l));
      let peak = 0;
      for (const [, l] of vals) peak = Math.max(peak, l);
      return {
        nearWater: near === null ? null : Math.round(near * 1000) / 1000,
        peak: Math.round(peak * 1000) / 1000,
        profile: vals.map(([s, l]) => [s, Math.round(l * 1000) / 1000]),
      };
    })();
    out.diagWaterOff = dm;
    out.shots.wasseraus = noWater;
    water.mesh.visible = true;
    if (water.reedMesh) water.reedMesh.visible = true;
  }

  // Diagnose 2: Terrain untexturiert (Toon-Licht bleibt) → Textur oder Geometrie?
  withMaterials(() => new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonGradientMap() }), () => {
    out.shots.toonflach = frameAt(${T});
    readPixels();
    const vals = [];
    let peak = 0;
    for (let s = -10; s <= 16; s++) {
      const sx = Math.round(main.ray.ox + main.ray.dx * (main.waterlinePx + s));
      const sy = Math.round(main.ray.oy + main.ray.dy * (main.waterlinePx + s));
      const oo = (sy * ${VW} + sx) * 4;
      const l = lumOf(px[oo] / 255, px[oo + 1] / 255, px[oo + 2] / 255);
      vals.push([s, l]); peak = Math.max(peak, l);
    }
    const near = median(vals.filter(([s]) => s >= -10 && s <= -4).map(([, l]) => l));
    out.diagToonFlat = {
      nearWater: near === null ? null : Math.round(near * 1000) / 1000,
      peak: Math.round(peak * 1000) / 1000,
      profile: vals.map(([s, l]) => [s, Math.round(l * 1000) / 1000]),
    };
  });

  results.push(out);
}

window.__probe = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  drawCalls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  sCellCount: sCells.length,
  heightfieldHash,
  maskHash,
  waterLevel: WATER_LEVEL_M,
  points: results,
  png1: (() => { setCam(points[0]); return frameAt(${T}); })(),
  png2: (() => { setCam(points[0]); return frameAt(${T}); })(),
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

const medianNode = (xs) => {
  if (!xs.length) return null;
  const a = xs.slice().sort((p, q) => p - q);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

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
  // Vite-Client-WS-Rauschen ist Umgebungsrauschen (parallele Dev-Server belegen
  // Port 24678) und kein Messfehler — dokumentiert, getrennt gezaehlt.
  const isViteWsNoise = (s) => /WebSocket|@vite\/client|Failed to send error to Vite server/.test(s);
  result.warnings = [];
  page.on("pageerror", (e) => {
    const s = String(e);
    (isViteWsNoise(s) ? result.warnings : result.errors).push(`pageerror: ${s}`);
  });
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const s = m.text();
    (isViteWsNoise(s) ? result.warnings : result.errors).push(`console: ${s}`);
  });
  await page.goto(`${base}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  result.sCellCount = await page.evaluate(() => window.__probe.sCellCount);
  result.determinism = {
    method: `2x frameAt(${T}) in-page, toDataURL bitgleich (${RES})`,
    identical: await page.evaluate(() => window.__probe.png1 === window.__probe.png2),
  };
  result.rendererString = await page.evaluate(() => window.__probe.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);
  const counts = await page.evaluate(() => ({
    calls: window.__probe.drawCalls,
    triangles: window.__probe.triangles,
    heightfieldHash: window.__probe.heightfieldHash,
    maskHash: window.__probe.maskHash,
    waterLevel: window.__probe.waterLevel,
  }));
  result.drawCalls = counts.calls;
  result.triangles = counts.triangles;
  result.heightfieldHash = counts.heightfieldHash;
  result.maskHash = counts.maskHash;
  result.waterLevel = counts.waterLevel;

  const points = await page.evaluate(() => window.__probe.points);
  for (const p of points) {
    const slim = { ...p, shots: undefined };
    result.points.push(slim);
    if (p.shots) {
      const n = p.point;
      if (p.shots.full) writeFileSync(resolve(OUT, `${TAG}-${RES}-${n}.png`), Buffer.from(p.shots.full.split(",")[1], "base64"));
      if (p.shots.zoom) writeFileSync(resolve(OUT, `${TAG}-${RES}-${n}-zoom4x.png`), Buffer.from(p.shots.zoom.split(",")[1], "base64"));
      if (p.shots.maske) writeFileSync(resolve(OUT, `${TAG}-${RES}-${n}-maske.png`), Buffer.from(p.shots.maske.split(",")[1], "base64"));
      if (p.shots.wasseraus) writeFileSync(resolve(OUT, `${TAG}-${RES}-${n}-wasseraus.png`), Buffer.from(p.shots.wasseraus.split(",")[1], "base64"));
      if (p.shots.toonflach) writeFileSync(resolve(OUT, `${TAG}-${RES}-${n}-toonflach.png`), Buffer.from(p.shots.toonflach.split(",")[1], "base64"));
      if (p.shots.zoom) {
        const zoom = p.shots.zoom.split(",")[1];
        result._zoom = result._zoom || [];
        result._zoom.push({ point: n, zoom, crop: p.shots.zoomCrop });
      }
    }
  }

  const ok = result.points.filter((p) => p.screen && !p.error && !p.notVisible);
  const perPoint = ok.map((p) => ({
    point: p.point,
    stufenHoehePx: p.screen.stufenHoehePx,
    harteStufen8px: p.screen.harteStufen8px,
    stufenAnzahl8px: p.screen.stufenAnzahl8px,
    lumaExcess: p.screen.lumaExcess,
    rimPeakLum: p.screen.rimPeakLum,
    rimWidthM: p.screen.rimWidthM,
    wasserAusPeak: p.diagWaterOff?.peak ?? null,
    toonFlachPeak: p.diagToonFlat?.peak ?? null,
    crossS: p.generator.crossS,
    slopeAtCross: p.generator.slopeAtCross,
    shelfWidthM: p.generator.shelfWidthM,
    meshStepMaxM: p.generator.meshStepMaxM,
    waterBase: p.screen.baselines.water,
    landBase: p.screen.baselines.land,
  }));
  const passGate = perPoint.filter(
    (p) =>
      (p.stufenHoehePx === null || p.stufenHoehePx <= GATE.stufenHoehePxMax) &&
      p.harteStufen8px <= GATE.harteStufen8pxMax &&
      p.lumaExcess !== null &&
      p.lumaExcess <= GATE.lumaExcessMax,
  );
  result.summary = {
    resolution: RES,
    points: result.points.length,
    measured: ok.length,
    notVisible: result.points.filter((p) => p.notVisible).map((p) => p.point),
    gatePass: passGate.length,
    maxStufenHoehePx: Math.max(...perPoint.map((p) => p.stufenHoehePx ?? 0)),
    medianStufenHoehePx: medianNode(perPoint.map((p) => p.stufenHoehePx).filter((v) => v !== null)),
    maxHarteStufen8px: Math.max(...perPoint.map((p) => p.harteStufen8px)),
    maxLumaExcess: Math.max(...perPoint.map((p) => p.lumaExcess ?? 0)),
    medianLumaExcess: medianNode(perPoint.map((p) => p.lumaExcess).filter((v) => v !== null)),
    perPoint,
  };
  result.errors.push(...result.points.filter((p) => p.error).map((p) => `${p.point}: ${p.error}`));

  // Kontaktbogen der 4x-Zooms (Abnahme-Bild, nur nach vollstaendigem Lauf).
  if (result._zoom && result._zoom.length > 0) {
    const make = await page.evaluateHandle(async ({ zooms, cellW, cellH }) => {
      const c = document.createElement("canvas");
      c.width = cellW * 2; c.height = cellH * Math.ceil(zooms.length / 2);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#0b0d12"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.font = "14px monospace"; ctx.fillStyle = "#e8e8e8";
      for (let i = 0; i < zooms.length; i++) {
        const img = new Image();
        img.src = "data:image/png;base64," + zooms[i].zoom;
        await img.decode();
        const x = (i % 2) * cellW, y = Math.floor(i / 2) * cellH;
        ctx.drawImage(img, x, y + 18);
        ctx.fillText(zooms[i].point + "  (rot = Uferlinie, 4x)", x + 6, y + 14);
      }
      return c.toDataURL("image/png");
    }, { zooms: result._zoom, cellW: ((160 * VW) / 640) * 4, cellH: ((90 * VW) / 640) * 4 + 18 });
    const png = await make.jsonValue();
    writeFileSync(resolve(SHOTS, `m11-ufer-wasserseite-r2-${TAG}-${RES}-kontaktbogen.png`), Buffer.from(png.split(",")[1], "base64"));
    delete result._zoom;
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

result.gateOk = (result.summary?.measured ?? 0) > 0 && result.summary.gatePass === result.summary.measured;
result.pass =
  result.errors.length === 0 &&
  result.rendererValid &&
  result.determinism?.identical === true &&
  (result.summary?.measured ?? 0) >= 6;

writeFileSync(resolve(OUT, `${TAG}-${RES}.json`), JSON.stringify(result, null, 2));
console.log(
  JSON.stringify(
    { pass: result.pass, gateOk: result.gateOk, summary: result.summary, errors: result.errors, renderer: result.rendererString, drawCalls: result.drawCalls, heightfieldHash: result.heightfieldHash, maskHash: result.maskHash, waterLevel: result.waterLevel },
    null,
    2,
  ),
);
process.exit(result.pass ? 0 : 1);
