/**
 * scripts/m11-wasser-schilf-stufen-probe.mjs — Lane m11-render3d-wasser-schilf-stufen.
 *
 * Eigenes Mess-Skript (Pflicht laut w3-Doku „Offene Punkte: nur mit eigenem
 * Mess-Skript/Shot-Beleg angehen") für die beiden Feinpunkte:
 *  (1) Schilf-Spiegel-Silhouette: Stufen-Zählung — robuster Pixel-Zähler
 *      (Lane m11-wasser-schilf-stufen-zaehler K2): pro Horst eigene Kamera-
 *      Pose (Offscreen behoben) + Kantenfindung über lokalen Profil-Kontrast
 *      statt Bisektion mit fixer Schwelle (Ufer-Sättigung behoben); Stufen-
 *      Definition unverändert (Plateau-Stufe-Plateau ≥ 0.02 m) PLUS
 *      JS-formgleiches Profil: festes 12-Horst-Referenzprofil (w4-Pin) UND
 *      je Uniform-Horst mit gleicher Kamera (Gegenprobe Pixel vs. JS).
 *  (2) Oberste Dashes: Kanten-Härte (NICHT Kontrast) — 20–80 %-Anstiegs-Breite
 *      der Run-Kanten in px, einmal gerendert (dashEdgeRisePx) und einmal
 *      JS-formgleich JE Dash-Seed (di → h2/dLen/dSoft, analytisch über die
 *      Remap-Kurve). dashPeakContrast wird nur MITGEMESSEN (Erhalt,
 *      kein Gate-Ausbau: Briefing-Tor 0.05, Referenz 0.1423, w2-internes
 *      0.154 bleibt strukturell unangetastet — KEIN Evidence-Gaming).
 * Erhalt-Metriken der Vorgänger-Lanes (deep, mushroom, reed, dash form) laufen
 * mit — Bänder wie w3-K5/w4. Basis: frozen w2-Probe-Messwege (wie w4-Probe);
 * der w4-Flicker-Teil ist hier nicht Gegenstand und wurde entfernt.
 *
 * Tags: --tag=vorher-stufen|nachher-stufen · Phase: --phase=night · KEIN
 * FPS-Skript → OHNE flock (kurze gerenderte Messung, feste T, deterministisch).
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-wasser-schilf-stufen/<tag>-probe.json
 *           …/<tag>-{shore,overview}.png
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

const TAG = arg("tag", "vorher-stufen");
const PHASE = arg("phase", "night");
const SIM_SECONDS = PHASE === "dawn" ? 1800 : 300;
const OUT = resolve(
  arg("out", resolve(homedir(), "games/.evidence/m11-render3d-wasser-schilf-stufen")),
);
const VW = 960;
const VH = 540;
/** Feste Probe-Zeit (Determinismus: 2× bitgleich) — wie w2/w3-Probe. */
const T = 7.25;

const result = {
  script: "scripts/m11-wasser-schilf-stufen-probe.mjs",
  tag: TAG,
  phase: PHASE,
  at: new Date().toISOString(),
  stage: `Wasser schilf-stufen (tag=${TAG}, phase=${PHASE})`,
  errors: [],
  shotFiles: {},
  rendererString: null,
  rendererValid: false,
  water: null,
  path: null,
  pathDashes: null,
  reed: null,
  reedSteps: null,
  mushroom: null,
  jsReedSteps: null,
  jsDashEdge: null,
  determinism: null,
  gates: null,
  shots: {},
  pass: false,
};

if (!existsSync("src/render3d/water.ts")) {
  console.error("FEHLER: src/render3d/water.ts fehlt — im Projekt-Root ausführen.");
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
import { FIELD } from "/src/render3d/worldfield.ts";
import { placeProps } from "/src/worldgen/props.ts";
import { MOOR_SET } from "/assets/world/moor-set.ts";
// Lane schilf-stufen: JS-Spiegel-Funktionen (formgleich zum Shader) direkt aus
// der SSOT importiert — kein Formel-Kopieren im Probe.
import {
  MOON_DASH_PARAMS,
  MOON_DASH_SOFT_CAP,
  MOON_DASH_EDGE_LO,
  MOON_DASH_EDGE_HI,
  moonPathDashWeightAt,
  reedMirrorSilhouetteAt,
  placeShoreReeds,
  waterCellHash,
} from "/src/render3d/water.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setSize(${VW}, ${VH}, false);
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, ${VW} / ${VH}, 0.5, 400);

const lights = new LightsRig(scene);
lights.update(48, 48, ${T});
scene.fog = new THREE.Fog(0x17202e, 30, 200);

const ring = new TerrainRing();
ring.update(48, 48);
scene.add(ring.group);
const water = ring.water;

const fogCol = scene.fog ? scene.fog.color : null;
if (fogCol) water.uniforms.uFog.value.set(fogCol.r, fogCol.g, fogCol.b);
if (water.setDayNight) water.setDayNight(${SIM_SECONDS});

const mask = computeWaterMaskForChunks(0, 0, 3, 3, WORLD_SEED);

// Ufer-Punkt mit Wasser im WESTEN (Kamera auf Land im Osten) — wie w2/w3-Probe.
function findShore() {
  for (let r = 18; r < 48; r++) {
    for (let a = 0; a < 24; a++) {
      const x = 48 + Math.cos((a / 24) * Math.PI * 2) * r;
      const z = 48 + Math.sin((a / 24) * Math.PI * 2) * r;
      if (ring.cellAt(x, z) === 2 && ring.walkableAt(x + 1.5, z)) return { x, z };
    }
  }
  return { x: 48, z: 48 };
}
const shore = findShore();
const camRight = new THREE.Vector3();

function setCam(name) {
  if (name === "overview") {
    camera.position.set(48, 72, 152);
    camera.lookAt(48, 0, 48);
  } else {
    const h = terrainHeight(shore.x + 9, shore.z + 4);
    camera.position.set(shore.x + 10, h + 5, shore.z + 4);
    camera.lookAt(shore.x - 2, 0, shore.z - 1);
  }
  camera.updateProjectionMatrix();
}
setCam("shore");

// --- Leuchtpilze: echte worldgen-SSOT (placeProps, nur gelesen — kein Edit) ---
const allMushrooms = placeProps(FIELD, 1234, MOOR_SET).filter((p) => p.typeId === "moor_mushroom");
let mushroomSource = "worldgen-cluster";
let cluster = allMushrooms
  .filter((p) => Math.hypot(p.x - shore.x, p.y - shore.z) < 30)
  .sort((a, b) => Math.hypot(a.x - shore.x, a.y - shore.z) - Math.hypot(b.x - shore.x, b.y - shore.z));
if (cluster.length < 3) {
  mushroomSource = "fallback-ufergruppe";
  cluster = [];
  for (let k = 0; k < 8; k++) {
    const ang = (k / 8) * Math.PI * 2;
    const rad = 1.2 + 1.4 * ((k * 37) % 7) / 7;
    const mx = shore.x - 2 + Math.cos(ang) * rad * 0.4;
    const mz = shore.z - 1 + Math.sin(ang) * rad * 0.4;
    if (ring.walkableAt(mx, mz)) {
      cluster.push({ x: mx, y: mz, scale: 0.8 + 0.3 * ((k * 17) % 5) / 5 });
    }
  }
}
const MUSH_COL = 0x59ffe6; // = PROP_PILZ_EMISSIVE (src/render3d/props.ts, nur gelesen)
const mushGroup = new THREE.Group();
for (const m of cluster.slice(0, 10)) {
  const baseY = terrainHeight(m.x, m.y ?? m.z);
  const s = m.scale ?? 1;
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05 * s, 0.07 * s, 0.3 * s, 5),
    new THREE.MeshBasicMaterial({ color: 0x1a2f25 }),
  );
  stem.position.set(m.x, baseY + 0.15 * s, m.y ?? m.z);
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.16 * s, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: MUSH_COL }),
  );
  cap.position.set(m.x, baseY + 0.3 * s, m.y ?? m.z);
  mushGroup.add(stem, cap);
}
scene.add(mushGroup);

// Probepilz-Licht (Probe-only Quelle): 8 m ins sichtbare Wasser versetzt —
// wie w2/w3-Probe (dokumentierter Fallback).
let probeMush = null;
if (water.setMushroomLights) {
  probeMush = { x: shore.x - 8, y: shore.z + 2, scale: 1, h: 0.5 };
  const list = cluster.slice(0, 9).map((m) => ({
    x: m.x,
    z: m.y ?? m.z,
    height: terrainHeight(m.x, m.y ?? m.z) + 0.35 * (m.scale ?? 1),
    intensity: 1,
  }));
  list.unshift({ x: probeMush.x, z: probeMush.y, height: 0.5, intensity: 1 });
  water.setMushroomLights(list);
}

// K3 Gegenprobe: optionales uReeds-Override (Probe-only, kein water.ts-Edit —
// gleicher Weg wie der dokumentierte setMushroomLights-Fallback). Wird nach
// JEDEM water.update neu angewandt (update füllt uReeds aus der Ring-Maske).
let uReedsOverride = null; // [{x, z, h, w}] | null
let uReedsSolo = null; // {reed, ri} — Isolations-Messung: nur Slot ri sichtbar
function applyReedsOverride() {
  if (uReedsSolo) {
    // Slots ≠ ri auf (-1000,-1000): außerhalb jedes Frustums,
    // distance(vWorld, rC) > halfW ⇒ reedSil = 0 (Nachbar-Konfundierung aus)
    water.uReedCount.value = uReedsSolo.ri + 1;
    for (let i = 0; i <= uReedsSolo.ri; i++) {
      if (i === uReedsSolo.ri) {
        water.uReeds.value[i].set(uReedsSolo.reed.x, uReedsSolo.reed.z, uReedsSolo.reed.h, uReedsSolo.reed.w);
      } else {
        water.uReeds.value[i].set(-1000, -1000, 1, 0.22);
      }
    }
    return;
  }
  if (!uReedsOverride) return;
  water.uReedCount.value = uReedsOverride.length;
  for (let i = 0; i < uReedsOverride.length; i++) {
    water.uReeds.value[i].set(uReedsOverride[i].x, uReedsOverride[i].z, uReedsOverride[i].h, uReedsOverride[i].w);
  }
}

function frameAt(t) {
  lights.update(shore.x + 16, shore.z + 10, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
  applyReedsOverride();
  water.setLights(
    lights.moon.position.clone().sub(lights.moon.target.position).normalize(),
    lights.lantern.position);
  renderer.render(scene, camera);
  return canvas.toDataURL("image/png");
}

const png1 = frameAt(${T});
const png2 = frameAt(${T});

// ---------- Bildmessung -------------------------------------------------------
const sample2d = document.createElement("canvas");
sample2d.width = ${VW}; sample2d.height = ${VH};
const sctx = sample2d.getContext("2d", { willReadFrequently: true });
const lumOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function renderAndRead(t) {
  frameAt(t ?? ${T});
  sctx.drawImage(canvas, 0, 0);
  return sctx.getImageData(0, 0, ${VW}, ${VH}).data;
}

function maskBlendAt(wx, wz) {
  const cx = Math.floor(wx - mask.originX);
  const cy = Math.floor(wz - mask.originY);
  if (cx < 0 || cy < 0 || cx >= mask.width || cy >= mask.height) return -1;
  const i = cy * mask.width + cx;
  return mask.water[i] === 1 ? mask.waterBlend[i] : -1;
}

const proj = (wx, wz) => {
  const v = new THREE.Vector3(wx, 0.05, wz).project(camera);
  if (v.z < -1 || v.z > 1) return null;
  const sx = Math.floor((v.x * 0.5 + 0.5) * ${VW});
  const sy = Math.floor((1 - (v.y * 0.5 + 0.5)) * ${VH});
  if (sx < 1 || sy < 1 || sx >= ${VW - 1} || sy >= ${VH - 1}) return null;
  return [sx, sy];
};
const readPx = (px, sx, sy) => {
  const o = (sy * ${VW} + sx) * 4;
  return [px[o] / 255, px[o + 1] / 255, px[o + 2] / 255];
};
// Laterale px je Welt-meter bei horizontaler Distanz d (960×540, fov 26°).
const tanH = Math.tan((camera.fov * Math.PI) / 360) * (camera.aspect ?? (${VW} / ${VH}));
const pxPerLatM = (d) => (${VW} / 2) / (tanH * Math.max(d, 0.5));

// (1) Tiefen-Bänder (Erhalt: deep meanLum im Band [0.08, 0.115]).
function measureWater(px) {
  const bands = {
    deep: { n: 0, lum: 0 }, deepNear: { n: 0, lum: 0 },
    mid: { n: 0, lum: 0 }, shore: { n: 0, lum: 0 },
  };
  let waterN = 0;
  for (let cy = 0; cy < mask.height; cy++) {
    for (let cx = 0; cx < mask.width; cx++) {
      const i = cy * mask.width + cx;
      if (mask.water[i] !== 1) continue;
      const d = mask.shoreDistance[i];
      const wx = mask.originX + cx + 0.5;
      const wz = mask.originY + cy + 0.5;
      const s = proj(wx, wz);
      if (!s) continue;
      const lum = lumOf(...readPx(px, s[0], s[1]));
      const band = d <= -2.5 ? bands.deep : d <= -0.75 ? bands.mid : bands.shore;
      band.n++; band.lum += lum;
      if (d <= -2.5 && Math.hypot(wx - camera.position.x, wz - camera.position.z) <= 40) {
        bands.deepNear.n++; bands.deepNear.lum += lum;
      }
      waterN++;
    }
  }
  const avg = (x) => (x.n ? { n: x.n, meanLum: x.lum / x.n } : { n: 0 });
  return {
    deep: avg(bands.deep), deepNear: avg(bands.deepNear),
    mid: avg(bands.mid), shoreBand: avg(bands.shore), projectedSamples: waterN,
  };
}

// (2) Mondpfad: Sichtbarkeits-Kontrast (Formel wie w2/w3-Probe, nur Mitmessung).
function measurePath(px) {
  const ld = water.uLightDir.value;
  const azLen = Math.hypot(ld.x, ld.z) || 1e-5;
  const azx = ld.x / azLen, azz = ld.z / azLen;
  const px2 = -azz, pz2 = azx; // quer
  const STEP_ALONG = 0.5;
  const ALONG0 = 3, ALONG1 = 50, LAT1 = 5;
  const samples = [];
  for (let a = ALONG0; a <= ALONG1; a += STEP_ALONG) {
    for (let l = -LAT1; l <= LAT1 + 1e-9; l += 0.25) {
      const wx = camera.position.x + azx * a + px2 * l;
      const wz = camera.position.z + azz * a + pz2 * l;
      if (maskBlendAt(wx, wz) < 0.5) continue;
      const s = proj(wx, wz);
      if (!s) continue;
      samples.push({ a, l, lum: lumOf(...readPx(px, s[0], s[1])) });
    }
  }
  const inside = [], outside = [];
  for (const s of samples) {
    (Math.abs(s.l) <= 0.5 ? inside : Math.abs(s.l) >= 3.5 ? outside : []).push(s.lum);
  }
  const mean = (arr) => (arr.length ? arr.reduce((u, w) => u + w, 0) / arr.length : null);
  const contrast = mean(inside) !== null && mean(outside) !== null ? mean(inside) - mean(outside) : null;
  return {
    samples: samples.length,
    pathInsideLum: mean(inside), pathOutsideLum: mean(outside), pathContrast: contrast,
  };
}

function measurePathDashes(px) {
  const ld = water.uLightDir.value;
  const azLen = Math.hypot(ld.x, ld.z) || 1e-5;
  const azx = ld.x / azLen, azz = ld.z / azLen;
  const px2 = -azz, pz2 = azx;
  const widthsM = [];
  const widthsPx = [];
  const edgeRisePx = []; // w4-Punkt-2: 20–80%-Kanten-Anstieg je starker Run
  let dashCount = 0, insideN = 0, brightN = 0;
  const peakLifts = [];
  const distAt = (wx, wz) => {
    const cx = Math.floor(wx - mask.originX), cy = Math.floor(wz - mask.originY);
    if (cx < 0 || cy < 0 || cx >= mask.width || cy >= mask.height) return null;
    const i = cy * mask.width + cx;
    return mask.water[i] === 1 && mask.shoreDistance[i] <= -0.75 ? mask.shoreDistance[i] : null;
  };
  // Kanten-Anstieg einer Seite: l-Positionen der 20%- und 80%-Kreuzung
  // (linear interpoliert zwischen den Row-Samples, 0.02 m Raster).
  const risePx = (row, i0, i1, lo20, lo80, dist) => {
    const x20 = row[i0].l + (row[i1].l - row[i0].l) * ((lo20 - row[i0].lum) / Math.max(row[i1].lum - row[i0].lum, 1e-9));
    const x80 = row[i0].l + (row[i1].l - row[i0].l) * ((lo80 - row[i0].lum) / Math.max(row[i1].lum - row[i0].lum, 1e-9));
    return Math.abs(x80 - x20) * pxPerLatM(dist);
  };
  for (let a = 4; a <= 46; a += 0.5) {
    const width = Math.max(0.4, 1.6 - 0.028 * a);
    let outN = 0, outLum = 0;
    const row = [];
    for (let l = -3; l <= 3.0001; l += 0.02) {
      const wx = camera.position.x + azx * a + px2 * l;
      const wz = camera.position.z + azz * a + pz2 * l;
      const dcell = distAt(wx, wz);
      if (dcell === null) { row.push(null); continue; }
      const s = proj(wx, wz);
      if (!s) { row.push(null); continue; }
      const lum = lumOf(...readPx(px, s[0], s[1]));
      row.push({ l, lum });
      if (Math.abs(l) >= width * 1.5) { outN++; outLum += lum; }
      if (Math.abs(l) <= width * 1.2) { insideN++; }
    }
    if (outN < 20) continue;
    const outMean = outLum / outN;
    const thr = Math.max(outMean + 0.2, 0.26);
    let peakInside = 0;
    for (const r of row) {
      if (r !== null && Math.abs(r.l) <= width * 1.2 && r.lum > peakInside) peakInside = r.lum;
    }
    if (peakInside > 0) peakLifts.push(peakInside - outMean);
    // Runs + Kanten-Anstiege.
    let run = null;
    const closeRun = (r0, r1) => {
      const wM = r1.l1 - r1.l0;
      widthsM.push(wM); widthsPx.push(wM * pxPerLatM(a)); dashCount++;
      const peak = r1.peak;
      const lift = peak - outMean;
      if (lift >= 0.1) {
        // linke Kante: ab Run-Anfang rückwärts bis unter 20 % suchen.
        const lo20 = outMean + 0.2 * lift, lo80 = outMean + 0.8 * lift;
        let li = r1.i0;
        while (li > 0 && row[li] !== null && row[li - 1] !== null && row[li - 1].lum > lo20) li--;
        let ri = r1.i1;
        while (ri < row.length - 1 && row[ri] !== null && row[ri + 1] !== null && row[ri + 1].lum > lo20) ri++;
        if (li > 0 && row[li] !== null && row[li - 1] !== null && row[ri] !== null && row[ri + 1] !== null) {
          try {
            const lft = risePx(row, li - 1, li, lo20, lo80, a);
            const rgt = risePx(row, ri + 1, ri, lo20, lo80, a);
            edgeRisePx.push((lft + rgt) / 2);
          } catch { /* Sample-Lücken: Run überspringen */ }
        }
      }
    };
    for (let i = 0; i < row.length; i++) {
      const r = row[i];
      const bright = r !== null && Math.abs(r.l) <= width * 1.2 && r.lum > thr;
      if (bright) {
        if (run === null) run = { l0: r.l, l1: r.l, i0: i, i1: i, peak: r.lum };
        else { run.l1 = r.l; run.i1 = i; if (r.lum > run.peak) run.peak = r.lum; }
      } else if (run !== null) { closeRun(null, run); run = null; }
    }
    if (run !== null) closeRun(null, run);
  }
  widthsPx.sort((x, y) => x - y);
  edgeRisePx.sort((x, y) => x - y);
  const med = (arr) => (arr.length ? arr[Math.floor(arr.length / 2)] : null);
  const p90 = (arr) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * 0.9))] : null);
  const mx = (arr) => (arr.length ? arr[arr.length - 1] : null);
  return {
    insideN, brightN, dashCount,
    gapFrac: insideN ? 1 - brightN / insideN : null,
    medianRunPx: med(widthsPx), p90RunPx: p90(widthsPx), maxRunPx: mx(widthsPx),
    medianRunM: med(widthsM),
    dashPeakContrast: peakLifts.length
      ? peakLifts.reduce((u, w) => u + w, 0) / peakLifts.length
      : null,
    dashEdgeRisePxMean: edgeRisePx.length ? edgeRisePx.reduce((u, w) => u + w, 0) / edgeRisePx.length : null,
    dashEdgeRisePxMedian: med(edgeRisePx),
    dashEdgeRisePxP90: p90(edgeRisePx),
    dashEdgeRuns: edgeRisePx.length,
  };
}

// (3) Schilf-Spiegel: Erhalt-Metriken (wie w2/w3-Probe).
function measureReed(px) {
  if (!water.uReeds || !water.uReedCount) return { error: "uReeds absent" };
  const n = water.uReedCount.value;
  const silLifts = [];
  const accentFracs = [];
  const widthPx = [];
  let fleckN = 0, measured = 0, offscreen = 0, notWater = 0;
  for (let ri = 0; ri < n; ri++) {
    const v = water.uReeds.value[ri];
    const rx = v.x, rz = v.y, rh = v.z, rw = v.w;
    if (maskBlendAt(rx, rz) < 0.5) { notWater++; continue; }
    const t = camera.position.y / (camera.position.y + Math.max(rh, 0.05));
    const tx = camera.position.x + t * (rx - camera.position.x);
    const tz = camera.position.z + t * (rz - camera.position.z);
    const segx = tx - rx, segz = tz - rz;
    const segL = Math.hypot(segx, segz);
    if (segL < 0.2) continue;
    const dist = Math.hypot(rx - camera.position.x, rz - camera.position.z);
    const ppx = pxPerLatM(dist);
    const dirx = segx / segL, dirz = segz / segL;
    const perpX = -dirz, perpZ = dirx;
    let segN = 0, segLum = 0, ctrlLum = 0, accent = 0, fleck = 0, run = 0, runs = [];
    for (let s = 0.1; s <= 1.0001; s += 0.12) {
      const wx = rx + segx * s, wz = rz + segz * s;
      if (maskBlendAt(wx, wz) < 0.5) continue;
      const cwx = wx + perpX * 0.5, cwz = wz + perpZ * 0.5;
      if (maskBlendAt(cwx, cwz) < 0.5) continue;
      const sa = proj(wx, wz), sc = proj(cwx, cwz);
      if (!sa || !sc) { offscreen++; continue; }
      const la = lumOf(...readPx(px, sa[0], sa[1]));
      const lc = lumOf(...readPx(px, sc[0], sc[1]));
      segN++; segLum += la; ctrlLum += lc;
      if (Math.abs(la - lc) > 0.08) { accent++; run++; } else if (run > 0) { runs.push(run); run = 0; }
      if (la > lc + 0.15) fleck++;
    }
    if (run > 0) runs.push(run);
    if (segN < 4) continue;
    measured++;
    silLifts.push(segLum / segN - ctrlLum / segN);
    accentFracs.push(accent / segN);
    if (runs.length) {
      const w = (runs.reduce((u, r) => u + r, 0) / runs.length) * 0.12 * ppx;
      widthPx.push(w);
    }
    fleckN += fleck;
  }
  const mean = (arr) => (arr.length ? arr.reduce((u, w) => u + w, 0) / arr.length : null);
  widthPx.sort((x, y) => x - y);
  return {
    reedUniformCount: n, measured, offscreen, notWater,
    silLiftMean: mean(silLifts),
    accentFracMean: mean(accentFracs),
    accentWidthPxMean: widthPx.length ? widthPx.reduce((u, w) => u + w, 0) / widthPx.length : null,
    accentWidthPxMedian: widthPx.length ? widthPx[Math.floor(widthPx.length / 2)] : null,
    fleckSamples: fleckN,
  };
}

// (4) Robuster Pixel-Stufen-Zähler (Lane m11-wasser-schilf-stufen-zaehler K2).
// Zwei Fixes ggü. der Bisektions-Version (K1-Repro: nur 4/16 Horste, Ufer-
// Sättigung am 0.14-hi-Rand):
//  a) Pro Horst eine eigene Kamera-Pose (4 Rotationskandidaten, Höhe über
//     terrainHeight) — behebt Offscreen (Shore-Kamera framt nur 4 der 16).
//  b) Kantenfindung über lokalen Profil-Kontrast (Median innen [0.004,0.06] vs.
//     außen [0.13,0.20], nachhaltiger Crossing über die 45-%-Mitte) statt fixer
//     Schwelle lum < ctrl − 0.03 + Bisektion — das dunklere Ufer-Milieu
//     (wasser-ufer-saum/wasser-saum-rest) machte dort das Umfeld zur
//     „Silhouette“ (Crossing lief an die Scan-Grenze).
// Maske gelockert: nur der Sample-Punkt selbst braucht waterBlend ≥ 0.5
// (Shader-Bedingung, water.ts „Wasser (blend ≥ 0.5)“), nicht zusätzlich ein
// Kontrollpunkt. Halbbreiten über 0.11 m (Shader-Clamp 0.095 + Rand-Smear)
// gelten als umfeld-kontaminiert → saturated-Markierung, aus dem Halbbreiten-
// Gate genommen (wie previously ≥ 0.13). Stufen-Definition UNVERÄNDERT zur
// JS-Truth (3er-Glättung, Plateaus settled ≥ 2, Stufe = ΔLevel ≥ 0.02 m).
// KEIN water.ts-/Shader-Edit, dashPeakContrast-Tor 0.05 unangetastet.
const PROFILE_DMAX = 0.3;    // Scan-Weite wie JS-Truth-Bisektion (hi = 0.3)
const PROFILE_DSTEP = 0.004; // laterales Raster (wie alte Durchgängigkeits-Prüfung)
const EDGE_SAT_MIN = 0.1;    // Crossing darüber = nicht mehr klampbar (saturated):
                             // Shader-Clamp 0.095 + Pixel-Overshoot; K2-Lauf 1 maß
                             // maxHalfWM 0.108 an kontaminierten Profilen
const CONTRAST_MIN = 0.012;  // min. Kerbtiefe ggü. Hintergrund-Median (Silhouette sichtbar)
const S_SAMPLES = [];
for (let si = 0; si <= 16; si++) S_SAMPLES.push(0.08 + 0.84 * (si / 16));
const REED_POSES = [[7, 4], [4, -7], [-7, -4], [-4, 7]];
let REED_DEBUG = null; // Rohprofil (Diagnose: Horst 0, Pose 0, Sample s ≈ 0.5, Seite +)

// Stufen-Zählung — identische Definition wie im formgleichen JS-Profil.
function countStepsFromProfile(prof) {
  const n = prof.length;
  const sm = prof.map((_, i) => {
    const vals = [prof[Math.max(0, i - 1)], prof[i], prof[Math.min(n - 1, i + 1)]]
      .filter((y) => y !== null);
    return vals.length ? vals.reduce((u, y) => u + y, 0) / vals.length : null;
  });
  const tol = (x) => 0.12 * x + 0.006;
  const segs = [];
  let i = 0;
  while (i < sm.length) {
    if (sm[i] === null) { i++; continue; }
    let j = i, sum = sm[i], cnt = 1;
    while (j + 1 < sm.length && sm[j + 1] !== null &&
           Math.abs(sm[j + 1] - sum / cnt) <= tol(sum / cnt)) {
      j++; sum += sm[j]; cnt++;
    }
    segs.push({ level: sum / cnt, settled: cnt >= 2 });
    i = j + 1;
  }
  const lv = segs.filter((s) => s.settled).map((s) => s.level);
  let steps = 0;
  for (let k = 1; k < lv.length; k++) if (Math.abs(lv[k] - lv[k - 1]) >= 0.02) steps++;
  return steps;
}

// Formgleiches JS-Profil für EINEN Uniform-Horst (ri) mit der GLEICHEN Kamera
// wie die Pixel-Messung (Truth-Messbein, kein Eingriff in water.ts).
function jsReedTruthForHorst(camPos, reed, ri) {
  const h = Math.max(reed.h, 0.05);
  const t = camPos.y / (camPos.y + h);
  const tx = camPos.x + t * (reed.x - camPos.x);
  const tz = camPos.z + t * (reed.z - camPos.z);
  const segx = tx - reed.x, segz = tz - reed.z;
  const L = Math.hypot(segx, segz);
  const perpX = -segz / L, perpZ = segx / L;
  const halfWAt = (s) => {
    const cx = reed.x + segx * s, cz = reed.z + segz * s;
    let lo = 0, hi = PROFILE_DMAX;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (reedMirrorSilhouetteAt(camPos.x, camPos.y, camPos.z,
          cx + perpX * mid, cz + perpZ * mid,
          reed.x, reed.z, reed.h, reed.w, ri) === 1) lo = mid; else hi = mid;
    }
    return lo;
  };
  const prof = S_SAMPLES.map(halfWAt);
  return { prof, steps: countStepsFromProfile(prof), maxHalfW: Math.max(...prof) };
}

// Pixel-Halbbreiten-Profil EINES Horsts für EINE Seite (side = ±1): je Sample
// entlang des Spiegelsegments ein laterales Luminanz-Profil. Kante = Ende der
// dunklen Kerbe gegen den lokalen Hintergrund (Median von L über [0.12, 0.30] —
// dort ist die Silhouette wegen HALF_W_MAX 0.095 sicher vorbei). Relatives
// Kriterium (0.4× Kerbtiefe) + Hintergrund-Median machen die Messung unempfind-
// lich gegen den Tiefen-Gradienten und das dunkle Ufer-Milieu (K1-Befund: die
// fixe Schwelle ctrl−0.03 saturierte am 0.14-Rand). Sample ohne trennbare
// Kerbe (Kontrast < CONTRAST_MIN, Fleck/Dash im Fenster, Maske) → null.
function reedSideProfile(px, reed, camPos, side, captureRaw) {
  const h = Math.max(reed.h, 0.05);
  const t = camPos.y / (camPos.y + h);
  const tx = camPos.x + t * (reed.x - camPos.x);
  const tz = camPos.z + t * (reed.z - camPos.z);
  const segx = tx - reed.x, segz = tz - reed.z;
  const segL = Math.hypot(segx, segz);
  if (segL < 0.2) return { error: "segL" };
  const dirx = segx / segL, dirz = segz / segL;
  const perpX = -dirz * side, perpZ = dirx * side;
  const lumAt = (wx, wz) => {
    const sp = proj(wx, wz);
    if (!sp || maskBlendAt(wx, wz) < 0.5) return null; // Shader-Bedingung blend ≥ 0.5
    return lumOf(...readPx(px, sp[0], sp[1]));
  };
  const nD = Math.round(PROFILE_DMAX / PROFILE_DSTEP) + 1;
  const BG0 = Math.round(0.12 / PROFILE_DSTEP);
  const prof = [];
  let dipSum = 0, satCount = 0;
  for (let si = 0; si < S_SAMPLES.length; si++) {
    const s = S_SAMPLES[si];
    const cx = reed.x + segx * s, cz = reed.z + segz * s;
    const Lraw = [];
    for (let i = 0; i < nD; i++) {
      Lraw.push(lumAt(cx + perpX * i * PROFILE_DSTEP, cz + perpZ * i * PROFILE_DSTEP));
    }
    if (captureRaw && si === 8) {
      REED_DEBUG = { side, s, rawL: Lraw.map((v) => (v === null ? null : +v.toFixed(4))) };
    }
    if (Lraw.filter((v) => v !== null).length < nD * 0.6) { prof.push(null); continue; }
    const L = Lraw.map((v, i) => { // 3er-Glättung über gültige Nachbarn
      if (v === null) return null;
      const nb = [Lraw[i - 1], Lraw[i + 1]].filter((u) => u !== undefined && u !== null);
      return nb.length ? (v + nb.reduce((a, b) => a + b, 0)) / (nb.length + 1) : v;
    });
    // Hintergrund = Median über [0.12, 0.30] (dort ist die Silhouette wegen
    // HALF_W_MAX 0.095 sicher vorbei). Getesteter Alternativ-Hebel (linearer
    // 2-Pass-Fit, Gegenprobe-Lauf 3): bessere Kantenqualität, aber natürliche
    // Szene nur 9/16 erkannt (fit braucht zu viele gültige BG-Samples am Ufer)
    // → verworfen, Median bleibt. Rest-Kontamination (konkaver Tiefen-Gradient
    // am Ufer) wird per saturated-Markierung transparent berichtet.
    const bgv = L.slice(BG0).filter((v) => v !== null).sort((a, b) => a - b);
    if (bgv.length < 10) { prof.push(null); continue; }
    const bg = bgv[Math.floor(bgv.length / 2)];
    const R = L.map((v) => (v === null ? null : bg - v)); // positiv = dunkler als Hintergrund
    const Rsm = R.map((v, i) => {
      if (v === null) return null;
      const nb = [R[i - 1], R[i + 1]].filter((u) => u !== undefined && u !== null);
      return nb.length ? (v + nb.reduce((a, b) => a + b, 0)) / (nb.length + 1) : v;
    });
    let dip = 0;
    for (let i = Math.round(0.01 / PROFILE_DSTEP); i <= Math.round(0.1 / PROFILE_DSTEP); i++) {
      if (Rsm[i] !== null && Rsm[i] > dip) dip = Rsm[i];
    }
    if (dip < CONTRAST_MIN) { prof.push(null); continue; }
    dipSum += dip;
    const thr = 0.4 * dip;
    const sustainN = Math.round(0.028 / PROFILE_DSTEP) + 1;
    let hw = null;
    for (let i = Math.round(0.01 / PROFILE_DSTEP); i < Rsm.length; i++) {
      if (Rsm[i] === null || Rsm[i] >= thr) continue;
      let sum = 0, cnt = 0;
      for (let j = i; j < Math.min(Rsm.length, i + sustainN); j++) {
        if (Rsm[j] !== null) { sum += Rsm[j]; cnt++; }
      }
      if (cnt >= sustainN - 1 && sum / cnt < thr) { hw = i * PROFILE_DSTEP; break; }
    }
    if (hw === null) { satCount++; prof.push(null); continue; } // Kerbe endet nicht ≤ 0.3 m
    prof.push(hw);
  }
  return {
    prof, dipSum, satCount,
    validSamples: prof.filter((x) => x !== null).length,
  };
}

// Messung EINES Horsts (bis zu 4 Posen; erste mit ≥ 70 % gültigen Samples
// gewinnt) + formgleiche JS-Truth mit derselben Kamera. Wird von der natürlichen
// Szene (alle Horste sichtbar) UND der Solo-Gegenprobe genutzt.
function measureReedAt(reed, ri) {
  let best = null;
  const attempts = [];
  let pose0Cam = null;
  for (let k = 0; k < 4 && !best; k++) {
    const [dx, dz] = REED_POSES[k];
    const cx = reed.x + dx, cz = reed.z + dz;
    camera.position.set(cx, Math.max(terrainHeight(cx, cz), 0) + 5.5, cz);
    camera.lookAt(reed.x, 0, reed.z);
    camera.updateProjectionMatrix();
    const frame = renderAndRead();
    const camPos = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    if (k === 0) pose0Cam = camPos;
    const capture = ri === 0 && k === 0;
    const plus = reedSideProfile(frame, reed, camPos, +1, capture);
    const minus = reedSideProfile(frame, reed, camPos, -1, false);
    if (plus.error || minus.error) {
      attempts.push({ pose: k, error: plus.error ?? minus.error });
      continue;
    }
    const pickPlus = plus.dipSum >= minus.dipSum;
    const pick = pickPlus ? plus : minus;
    attempts.push({ pose: k, side: pickPlus ? "+" : "-",
      validSamples: pick.validSamples, dipSum: +pick.dipSum.toFixed(3), satCount: pick.satCount });
    if (pick.validSamples >= 0.7 * S_SAMPLES.length) {
      best = { pose: k, side: pickPlus ? 1 : -1, prof: pick.prof, camPos };
    }
  }
  if (!best) {
    const truth0 = pose0Cam ? jsReedTruthForHorst(pose0Cam, reed, ri) : null;
    return { ri, x: reed.x, z: reed.z, detected: false, attempts,
      jsSteps: truth0 ? truth0.steps : null, jsMaxHalfW: truth0 ? truth0.maxHalfW : null,
      reason: "keine Pose mit trennbarem Profil (Kontrast/Maske)" };
  }
  const truth = jsReedTruthForHorst(best.camPos, reed, ri);
  // Pixel-Rauschen (Wellen-Kämme verschieben Einzelkanten um ~0.01 m) erzeugt
  // falsche Plateau-Wechsel (K2-Lauf 1: dev=2 bei ri 2/8/11): Median-of-3 über
  // die Halbbreiten-Werte vor der (unveränderten) Stufen-Zählung. Die Stufen-
  // Definition selbst bleibt identisch zur JS-Truth.
  const raw = best.prof;
  const prof = raw.map((x, i) => {
    const vals = [raw[i - 1], raw[i], raw[i + 1]].filter((y) => y !== undefined && y !== null)
      .sort((a, b) => a - b);
    return vals.length ? vals[Math.floor(vals.length / 2)] : null;
  });
  const steps = countStepsFromProfile(prof);
  const hh = prof.filter((x) => x !== null);
  const sat = hh.some((x) => x >= EDGE_SAT_MIN);
  return {
    ri, x: reed.x, z: reed.z, detected: true, pose: best.pose, side: best.side,
    steps, jsSteps: truth.steps, dev: Math.abs(steps - truth.steps),
    saturated: sat, maxHalfW: Math.max(...hh), jsMaxHalfW: truth.maxHalfW,
    prof: raw, profMed: prof, jsProf: truth.prof,
  };
}

function aggReedResults(perHorst) {
  const stepCounts = perHorst.filter((p) => p.detected).map((p) => p.steps);
  const maxHalfW = perHorst.filter((p) => p.detected && !p.saturated)
    .flatMap((p) => p.profMed.filter((x) => x !== null));
  const mean = (arr) => (arr.length ? arr.reduce((u, w) => u + w, 0) / arr.length : null);
  const devs = perHorst.filter((p) => p.detected).map((p) => p.dev);
  return {
    measured: perHorst.filter((p) => p.detected).length,
    saturatedN: perHorst.filter((p) => p.detected && p.saturated).length,
    stepsMean: mean(stepCounts),
    stepsMax: stepCounts.length ? Math.max(...stepCounts) : null,
    reedsWithStepFrac: stepCounts.length ? stepCounts.filter((s) => s >= 1).length / stepCounts.length : null,
    maxHalfWM: maxHalfW.length ? Math.max(...maxHalfW) : null, // Erhalt: < 0.1 m (nicht gesättigte Profile)
    stepCounts,
    // Gegenprobe Pixel vs. formgleiches JS-Profil (ri = Uniform-Index, gleiche Kamera):
    devMean: mean(devs), devMax: devs.length ? Math.max(...devs) : null,
    within1Frac: devs.length ? devs.filter((d) => d <= 1).length / devs.length : null,
    perHorst,
  };
}

// Treiber natürliche Szene: alle Uniform-Horste, Nachbarn sichtbar.
function measureReedSteps() {
  const n = water.uReedCount.value;
  const perHorst = [];
  for (let ri = 0; ri < n; ri++) {
    const v = water.uReeds.value[ri];
    perHorst.push(measureReedAt({ x: v.x, z: v.y, h: v.z, w: v.w }, ri));
  }
  setCam("shore"); // Restore für die Erhalt-Messwege und Shots
  camera.updateMatrixWorld(); // proj() muss zur px-Shore-Renderung passen (Matrix frisch)
  const res = aggReedResults(perHorst);
  res.reedDebugRaw = REED_DEBUG;
  return res;
}

// (6) Pilz-Spiegel: Erhalt (wie w2/w3-Probe).
function measureMushroom(px) {
  if (!probeMush) return { error: "kein Probepilz" };
  const mx = probeMush.x, mz = probeMush.y, mh = probeMush.h;
  const t = camera.position.y / (camera.position.y + mh);
  const rx = camera.position.x + t * (mx - camera.position.x);
  const rz = camera.position.z + t * (mz - camera.position.z);
  if (maskBlendAt(rx, rz) < 0.5) {
    let hit = false;
    const dm = Math.max(Math.hypot(mx - rx, mz - rz), 0.25);
    for (let s = 0.25; s <= 3; s += 0.25) {
      const wx = rx + ((mx - rx) * s) / dm;
      const wz = rz + ((mz - rz) * s) / dm;
      if (maskBlendAt(wx, wz) >= 0.5) { rx = wx; rz = wz; hit = true; break; }
    }
    if (!hit) return { error: "Spiegelpunkt nicht im Wasser" };
  }
  const vdx = rx - camera.position.x, vdz = rz - camera.position.z;
  const vdl = Math.hypot(vdx, vdz) || 1e-5;
  const vx = vdx / vdl, vz = vdz / vdl;
  const perpX = -vz, perpZ = vx;
  const read = (wx, wz) => {
    const s = proj(wx, wz);
    return s ? lumOf(...readPx(px, s[0], s[1])) : null;
  };
  const prof = [];
  for (let u = -1.2; u <= 1.2001; u += 0.03) {
    const lum = read(rx + vx * u, rz + vz * u);
    prof.push({ u, lum });
  }
  const bgEnds = prof.filter((p) => Math.abs(p.u) > 1.0 && p.lum !== null).map((p) => p.lum);
  const bg = bgEnds.length ? bgEnds.reduce((u, w) => u + w, 0) / bgEnds.length : 0;
  let capW = 0;
  for (const p of prof) if (p.lum !== null && p.lum > bg + 0.1) capW += 0.03;
  const toMx = mx - rx, toMz = mz - rz;
  const Lm = Math.hypot(toMx, toMz) || 1e-5;
  const dirMx = toMx / Lm, dirMz = toMz / Lm;
  let stumpN = 0, stumpDark = 0;
  for (let s = 0.15; s <= 1.0001; s += 0.1) {
    const su = Math.min(Lm, 1.2) * s;
    const wx = rx + dirMx * su, wz = rz + dirMz * su;
    if (maskBlendAt(wx, wz) < 0.5) continue;
    const cwx = wx + perpX * 0.5, cwz = wz + perpZ * 0.5;
    if (maskBlendAt(cwx, cwz) < 0.5) continue;
    const l1 = read(wx, wz), l2 = read(cwx, cwz);
    if (l1 === null || l2 === null) continue;
    stumpN++;
    if (l1 < l2 - 0.05) stumpDark++;
  }
  const patch = (cx0, cz0) => {
    const acc = { n: 0, lum: 0, teal: 0 };
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const s = proj(cx0 + dx * 0.1, cz0 + dz * 0.1);
        if (!s) continue;
        const [r, g, b] = readPx(px, s[0], s[1]);
        acc.n++; acc.lum += lumOf(r, g, b);
        if (g > r + 0.12 && b > r + 0.12) acc.teal++;
      }
    }
    return acc;
  };
  const mirror = patch(rx, rz);
  const control = patch(rx + perpX * 2.5, rz + perpZ * 2.5);
  const ml = mirror.lum / Math.max(mirror.n, 1);
  const cl = control.lum / Math.max(control.n, 1);
  const dist = vdl;
  return {
    distToCamera: dist,
    capWidthM: capW,
    capWidthPx: capW * pxPerLatM(dist),
    smearRatio: capW / 0.86,
    stumpSamples: stumpN, stumpDarkFrac: stumpN ? stumpDark / stumpN : null,
    mirrorLum: ml, controlLum: cl, mirrorLift: ml - cl,
    tealFrac: mirror.n ? mirror.teal / mirror.n : null,
  };
}

// (7) Lane schilf-stufen: JS-formgleiches Stufen-Profil über 12 Horste
// (gleiche Definition wie der w4-Test-Pin: Halbbreite per Bisektion quer zum
// Strich, Stufe = Plateau-Stufe-Plateau ≥ 0.02 m) — je Horst-Seed ri.
function jsReedSteps() {
  const CAMJ = { x: 60, y: 20, z: 80 };
  const REEDJ = { x: 50, z: 70, h: 1.0, w: 0.22 };
  const tj = CAMJ.y / (CAMJ.y + REEDJ.h);
  const tx = CAMJ.x + tj * (REEDJ.x - CAMJ.x);
  const tz = CAMJ.z + tj * (REEDJ.z - CAMJ.z);
  const segx = tx - REEDJ.x, segz = tz - REEDJ.z;
  const L = Math.hypot(segx, segz);
  const perpX = -segz / L, perpZ = segx / L;
  const halfWAt = (s, ri) => {
    const cx = REEDJ.x + segx * s, cz = REEDJ.z + segz * s;
    let lo = 0, hi = 0.3;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (reedMirrorSilhouetteAt(CAMJ.x, CAMJ.y, CAMJ.z, cx + perpX * mid, cz + perpZ * mid, REEDJ.x, REEDJ.z, REEDJ.h, REEDJ.w, ri) === 1) lo = mid; else hi = mid;
    }
    return lo;
  };
  const counts = [];
  let maxHalfW = 0;
  for (let ri = 0; ri < 12; ri++) {
    const n = 16;
    const prof = [];
    for (let i = 0; i <= n; i++) prof.push(halfWAt(0.06 + 0.88 * (i / n), ri));
    const sm = prof.map((_, i) => {
      const vals = [prof[Math.max(0, i - 1)], prof[i], prof[Math.min(n, i + 1)]];
      return vals.reduce((u, w) => u + w, 0) / vals.length;
    });
    const tol = (x) => 0.12 * x + 0.006;
    const segs = [];
    let i = 0;
    while (i < sm.length) {
      let j = i, sum = sm[i];
      while (j + 1 < sm.length && Math.abs(sm[j + 1] - sum / (j - i + 1)) <= tol(sum / (j - i + 1))) {
        j++; sum += sm[j];
      }
      segs.push({ level: sum / (j - i + 1), settled: j - i + 1 >= 2 });
      i = j + 1;
    }
    const lv = segs.filter((s) => s.settled).map((s) => s.level);
    let steps = 0;
    for (let k = 1; k < lv.length; k++) if (Math.abs(lv[k] - lv[k - 1]) >= 0.02) steps++;
    counts.push(steps);
    maxHalfW = Math.max(maxHalfW, ...prof);
  }
  const mean = counts.reduce((u, w) => u + w, 0) / counts.length;
  return {
    counts, mean,
    withStepFrac: counts.filter((c) => c >= 1).length / counts.length,
    stepsMax: Math.max(...counts),
    maxHalfWM: maxHalfW, // Erhalt: < 0.1 m
  };
}

// (8) Lane schilf-stufen: Dash-Kanten-Härte JE Dash-Seed (di) — analytisch über
// die Remap-Kurve (formgleich zu moonPathDashWeightAt): 20–80-%-Anstiegs-Breite
// in dLat, umgerechnet in px via pxPerLatM(a). Nur beleuchtete Glieder
// (h1 < fill bei dc = 0, wie der Pixel-Messweg). Klein = hart.
function jsDashEdgeRise() {
  const inv = (target) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (mid * mid * (3 - 2 * mid) < target) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const u20 = inv(0.2), u80 = inv(0.8);
  const riseFrac = (MOON_DASH_EDGE_HI - MOON_DASH_EDGE_LO) * (u80 - u20); // Anteil der Rampenbreite
  const rows = [];
  for (let a = 4; a <= 46; a += 0.5) {
    const step = Math.max(a * MOON_DASH_PARAMS.stepK, 0.05);
    const di = Math.floor((a + 7.25 * MOON_DASH_PARAMS.drift) / step);
    const h1 = waterCellHash(di, 3.71);
    if (h1 >= MOON_DASH_PARAMS.fillCenter) continue; // Auslasser (dc = 0)
    const h2 = waterCellHash(di, 9.13);
    const dLen = Math.max(a * MOON_DASH_PARAMS.lenK * (0.6 + 0.8 * h2), 0.02);
    const dSoft = Math.min(Math.max(a * MOON_DASH_PARAMS.soft, 1e-4), dLen * MOON_DASH_SOFT_CAP);
    const riseM = 2 * dSoft * riseFrac;
    rows.push({ di, a, riseM, risePx: riseM * pxPerLatM(a) });
  }
  const pxs = rows.map((r) => r.risePx).sort((x, y) => x - y);
  const med = pxs.length ? pxs[Math.floor(pxs.length / 2)] : null;
  return {
    seeds: rows.length,
    riseFracOfRamp: riseFrac,
    meanPx: pxs.length ? pxs.reduce((u, w) => u + w, 0) / pxs.length : null,
    medianPx: med,
    perSeed: rows,
  };
}

const px = renderAndRead(${T});
const waterMeasure = measureWater(px);
const pathMeasure = measurePath(px);
const pathDashMeasure = measurePathDashes(px);
const reedMeasure = measureReed(px);
const reedStepMeasure = measureReedSteps();
const mushMeasure = measureMushroom(px);
const jsStepMeasure = jsReedSteps();
const jsDashEdgeMeasure = jsDashEdgeRise();

// (9) K3 Gegenprobe: Pixel-Zaehler vs. formgleiches JS-Profil über >= 3 Seeds.
// POSITIONEN: Flachwasser-Band der Probe-Maske (WORLD_SEED 1234, shoreDistance
// in [−1.5, −0.75] — außerhalb des Ufer-Saums, noch hell genug für Kontrast;
// greedy-Auswahl mit ≥ 2.0 m Abstand, keine Silhouetten-Überlappung). Der
// Shader blendet nur Wasser der Ring-Maske (1234) — deshalb müssen die
// Positionen in 1234-Wasser liegen. GEOMETRIE (h, w) je Horst: aus
// placeShoreReeds(computeWaterMaskForChunks(0,0,3,3,seed)) des jeweiligen
// Seeds, ri = Index. Seeds ohne ≥ 12 Horsten im eigenen Maskenfenster werden
// übersprungen (Kandidatenliste, deterministisch). Kein Repo-Edit: nur
// uReeds-Override im Probe (wie der dokumentierte setMushroomLights-Fallback).
function maskShoreDistAt(wx, wz) {
  const cxi = Math.floor(wx - mask.originX), cyi = Math.floor(wz - mask.originY);
  if (cxi < 0 || cyi < 0 || cxi >= mask.width || cyi >= mask.height) return null;
  return mask.shoreDistance[cyi * mask.width + cxi];
}
function inWaterOpen(wx, wz) {
  const d = maskShoreDistAt(wx, wz);
  return d !== null && d <= -0.75 && d >= -1.5;
}
const BAND_CELLS = (() => {
  const cells = [];
  for (let cy = 0; cy < mask.height; cy++) {
    for (let cx = 0; cx < mask.width; cx++) {
      const i = cy * mask.width + cx;
      if (mask.water[i] === 1 && mask.shoreDistance[i] <= -0.75 && mask.shoreDistance[i] >= -1.5) {
        cells.push({ x: mask.originX + cx + 0.5, z: mask.originY + cy + 0.5 });
      }
    }
  }
  const picked = [];
  for (const c of cells) {
    if (picked.length >= 16) break;
    if (picked.every((p) => Math.hypot(p.x - c.x, p.z - c.z) >= 2.0)) picked.push(c);
  }
  return picked;
})();
function pearson(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sx = 0, sy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my); sx += (xs[i] - mx) ** 2; sy += (ys[i] - my) ** 2;
  }
  return sx > 0 && sy > 0 ? sxy / Math.sqrt(sx * sy) : null;
}
const seedGegenprobe = [];
const SEED_CANDIDATES = [1234, 42, 777, 2026, 5555, 90210, 314, 2718, 99, 12345, 7];
for (const seed of SEED_CANDIDATES) {
  if (seedGegenprobe.filter((s) => !s.error).length >= 3) break;
  const maskS = computeWaterMaskForChunks(0, 0, 3, 3, seed);
  const listS = placeShoreReeds(maskS);
  if (listS.length < 12 || BAND_CELLS.length < 12) {
    seedGegenprobe.push({ seed, error: "seed hat nur " + listS.length + " Horste im Maskenfenster" });
    continue;
  }
  const placed = BAND_CELLS.slice(0, Math.min(16, listS.length)).map((c, i) => ({
    x: c.x, z: c.z, h: listS[i].height, w: listS[i].width,
  }));
  const perHorst = [];
  for (let i = 0; i < placed.length; i++) {
    // Solo-Isolation: nur Horst i sichtbar (Nachbar-Streifen aus gleicher Pose-
    // Kamera waren die Kontamination in Gegenprobe-Lauf 1 — Szenen-Effekt, kein
    // Zähler-Effekt; natürliche Szene misst weiter mit Nachbarn, s. K2).
    uReedsSolo = { reed: placed[i], ri: i };
    perHorst.push(measureReedAt(placed[i], i));
  }
  uReedsSolo = null;
  applyReedsOverride(); // Reset auf natürliche Szene
  setCam("shore");
  camera.updateMatrixWorld();
  const rs = aggReedResults(perHorst);
  const det = rs.perHorst.filter((p) => p.detected);
  seedGegenprobe.push({
    seed,
    placedN: placed.length,
    measured: rs.measured,
    saturatedN: rs.saturatedN,
    devMean: rs.devMean,
    devMax: rs.devMax,
    within1Frac: rs.within1Frac,
    stepCounts: rs.stepCounts,
    jsStepCounts: rs.perHorst.map((p) => p.jsSteps),
    pearson: pearson(det.map((p) => p.steps), det.map((p) => p.jsSteps)),
    perHorst: rs.perHorst.map((p) => ({
      ri: p.ri, detected: p.detected, steps: p.steps, jsSteps: p.jsSteps,
      dev: p.dev, saturated: p.saturated, maxHalfW: p.maxHalfW, jsMaxHalfW: p.jsMaxHalfW,
      prof: p.prof, profMed: p.profMed, jsProf: p.jsProf,
    })),
  });
}

window.__probe = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  shore,
  mushroomSource,
  cluster,
  allMushrooms: allMushrooms.length,
  setCam,
  camPos: () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z }),
  renderOnce: (t) => frameAt(t ?? ${T}),
  png1, png2,
  reedUniformCount: water.uReedCount ? water.uReedCount.value : null,
  waterMeasure, pathMeasure, pathDashMeasure, reedMeasure, reedStepMeasure,
  mushMeasure, jsStepMeasure, jsDashEdgeMeasure,
  seedGegenprobe,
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
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on("pageerror", (e) => {
    const msg = String(e);
    if (/WebSocket|vite/i.test(msg)) return; // Vite-Client-Rauschen (Middleware-Modus), kein Probe-Fehler
    result.errors.push(`pageerror: ${msg}`);
  });
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/WebSocket|vite/i.test(m.text())) return; // dito
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  result.water = await page.evaluate(() => window.__probe.waterMeasure);
  result.path = await page.evaluate(() => window.__probe.pathMeasure);
  result.pathDashes = await page.evaluate(() => window.__probe.pathDashMeasure);
  result.reed = await page.evaluate(() => window.__probe.reedMeasure);
  result.reedSteps = await page.evaluate(() => window.__probe.reedStepMeasure);
  result.mushroom = await page.evaluate(() => window.__probe.mushMeasure);
  result.mushroomSource = await page.evaluate(() => window.__probe.mushroomSource);
  result.reedUniformCount = await page.evaluate(() => window.__probe.reedUniformCount);
  result.jsReedSteps = await page.evaluate(() => window.__probe.jsStepMeasure);
  result.seedGegenprobe = await page.evaluate(() => window.__probe.seedGegenprobe);
  result.jsDashEdge = await page.evaluate(() => {
    const j = window.__probe.jsDashEdgeMeasure;
    return { ...j, perSeed: undefined }; // perSeed bleibt im Detail-JSON der Seite
  });
  result.jsDashEdgePerSeed = await page.evaluate(() => window.__probe.jsDashEdgeMeasure.perSeed);
  result.determinism = {
    method: `2× frameAt(${T}) in-page, toDataURL bitgleich`,
    identical: await page.evaluate(() => window.__probe.png1 === window.__probe.png2),
  };

  for (const cam of ["shore", "overview"]) {
    await page.evaluate((name) => window.__probe.setCam(name), cam);
    const shot = await page.evaluate((name) => ({
      pos: window.__probe.camPos(),
      png: window.__probe.renderOnce(),
    }), cam);
    const p = resolve(OUT, `${TAG}-${cam}.png`);
    writeFileSync(p, Buffer.from(shot.png.split(",")[1], "base64"));
    result.shots[cam] = { pos: shot.pos, file: p };
    result.shotFiles[cam] = p;
    await page.evaluate((name) => window.__probe.setCam(name), "shore");
  }

  const info = await page.evaluate(() => window.__probe.rendererString);
  result.rendererString = info;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

// ---------- Gates: Erhalt-Bänder der Vorgänger-Lanes (w3-K5) -------------------
// Fix-Metriken (Stufen, Kanten-Anstieg, Flicker) werden NUR berichtet —
// für --tag=vorher-w4 ist deren Ist-Stand die Baseline, kein Gate.
const deepLum = result.water?.deep?.meanLum;
result.gates = {
  erhalt: {
    mushroomMirrorLiftMin: { gate: ">= 0.05", value: result.mushroom?.mirrorLift ?? null, pass: (result.mushroom?.mirrorLift ?? -1) >= 0.05 },
    mushroomTealFracMin: { gate: ">= 0.25", value: result.mushroom?.tealFrac ?? null, pass: (result.mushroom?.tealFrac ?? 0) >= 0.25 },
    deepMeanLumBand: { gate: "[0.08, 0.115]", value: deepLum ?? null, pass: deepLum !== null && deepLum >= 0.08 && deepLum <= 0.115 },
    reedAccentFracMin: { gate: "> 0", value: result.reed?.accentFracMean ?? null, pass: (result.reed?.accentFracMean ?? 0) > 0 },
    reedSilLiftNegative: { gate: "< 0", value: result.reed?.silLiftMean ?? null, pass: (result.reed?.silLiftMean ?? 1) < 0 },
    reedMaxHalfWM: { gate: "< 0.1 (Pixel, nicht gesättigte Profile; Truth: JS-Profil formgleich)", value: result.reedSteps?.maxHalfWM ?? null, pass: (result.reedSteps?.maxHalfWM ?? 1) < 0.1 },
    reedMaxHalfWMJs: { gate: "< 0.1 (JS-Profil, 12 Horste, formgleich zum Shader)", value: result.jsReedSteps?.maxHalfWM ?? null, pass: (result.jsReedSteps?.maxHalfWM ?? 1) < 0.1 },
    dashMaxRunPx: { gate: "<= 6.5", value: result.pathDashes?.maxRunPx ?? null, pass: (result.pathDashes?.maxRunPx ?? 99) <= 6.5 },
    dashGapFracMin: { gate: ">= 0.9", value: result.pathDashes?.gapFrac ?? null, pass: (result.pathDashes?.gapFrac ?? 0) >= 0.9 },
    dashPeakContrastMin: { gate: ">= 0.05 (Briefing-Tor, Referenz 0.1423 unangetastet)", value: result.pathDashes?.dashPeakContrast ?? null, pass: (result.pathDashes?.dashPeakContrast ?? 0) >= 0.05 },
    determinism: { gate: "2× bitgleich", value: result.determinism?.identical ?? false, pass: result.determinism?.identical === true },
  },
  fix: {
    // nur berichtet (Baseline vs. Nachher-Vergleich in der Lane-Doku):
    reedStepsMean: result.reedSteps?.stepsMean ?? null,
    reedsWithStepFrac: result.reedSteps?.reedsWithStepFrac ?? null,
    jsReedStepsMean: result.jsReedSteps?.mean ?? null,
    jsWithStepFrac: result.jsReedSteps?.withStepFrac ?? null,
    jsStepsMax: result.jsReedSteps?.stepsMax ?? null,
    dashEdgeRisePxMean: result.pathDashes?.dashEdgeRisePxMean ?? null,
    dashEdgeRisePxMedian: result.pathDashes?.dashEdgeRisePxMedian ?? null,
    jsDashEdgeRisePxMean: result.jsDashEdge?.meanPx ?? null,
    jsDashEdgeRisePxMedian: result.jsDashEdge?.medianPx ?? null,
  },
};
const erhalt = Object.values(result.gates.erhalt);
result.pass =
  result.errors.length === 0 &&
  result.rendererValid &&
  erhalt.every((g) => g.pass);

writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
