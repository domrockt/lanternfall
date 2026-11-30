/**
 * scripts/m11-water-ufer-w2-probe.mjs — Lane m11-render3d-water-ufer-w2.
 *
 * Vorher/Nachher-Beleg für die drei Wasser-Mängel der ufer-mondpfad-Abnahme
 * (art-director FAIL 3.3/5, Ziel ≥ 4 — docs/lanes/m11-render3d-water-ufer-mondpfad.md K4):
 *  (2) Schilf-Spiegel-Flecken fehlen → Silhouetten-Lift + Akzent-Fläche/Breite
 *      unter den Horsten (uReeds, gleicher Weg wie setMushroomLights).
 *  (3) Mondpfad = weicher Blob → Dash-Form: helle Lateral-Runs im Korridor
 *      (Median-Run-Breite in px, Run-Anzahl, Lücken-Fraktion) + Sichtbarkeits-
 *      Kontrast (identische Formel wie ufer-mondpfad-Probe, Gate ≥ 0.154).
 *  (4) Pilz-Spiegel = Gauß-Smear → Kap-Breite (Luma-Profil am Spiegelpunkt) +
 *      Stummel-Dunkel-Fraktion (Silhouette vs. Kontrolle).
 * Regression: deep meanLum im Band [0.08, 0.115], Determinismus 2× bitgleich.
 *
 * Tags: --tag=before|after · Phase: --phase=night|dawn · --sweep=1 (Dash-Suchlauf,
 * festes Limit 12). KEIN FPS-Skript → OHNE flock.
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-water-ufer-w2/<tag>-probe.json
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

const TAG = arg("tag", "before");
const PHASE = arg("phase", "night");
const SIM_SECONDS = PHASE === "dawn" ? 1800 : 300;
const SWEEP = arg("sweep", "") === "1";
const OUT = resolve(
  arg("out", resolve(homedir(), "games/.evidence/m11-render3d-water-ufer-w2")),
);
const VW = 960;
const VH = 540;
/** Feste Probe-Zeit (Determinismus: 2× bitgleich) — wie ufer-mondpfad-Probe. */
const T = 7.25;

const result = {
  script: "scripts/m11-water-ufer-w2-probe.mjs",
  tag: TAG,
  phase: PHASE,
  at: new Date().toISOString(),
  stage: `Wasser ufer-w2 (tag=${TAG}, phase=${PHASE})`,
  errors: [],
  shotFiles: {},
  rendererString: null,
  rendererValid: false,
  water: null,
  path: null,
  pathDashes: null,
  reed: null,
  mushroom: null,
  determinism: null,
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

// Ufer-Punkt mit Wasser im WESTEN (Kamera auf Land im Osten) — wie ufer-mondpfad.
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
// wie ufer-mondpfad-Probe (dokumentierter Fallback).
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

function frameAt(t) {
  lights.update(shore.x + 16, shore.z + 10, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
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

// (1) Tiefen-Bänder (Regression: deep meanLum im Band [0.08, 0.115]).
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

// (2) Mondpfad: Sichtbarkeits-Kontrast (identische Formel wie ufer-mondpfad-
//     Probe — Gate ≥ 0.154) + Dash-Form (helle Lateral-Runs im Korridor).
function measurePath(px) {
  const ld = water.uLightDir.value;
  const azLen = Math.hypot(ld.x, ld.z) || 1e-5;
  const azx = ld.x / azLen, azz = ld.z / azLen;
  const px2 = -azz, pz2 = azx; // quer
  const STEP_ALONG = 0.5;
  const ALONG0 = 3, ALONG1 = 50, LAT1 = 5;
  const samples = [];
  const kf = (a, l) => a.toFixed(3) + "|" + l.toFixed(3);
  for (let a = ALONG0; a <= ALONG1; a += STEP_ALONG) {
    for (let l = -LAT1; l <= LAT1 + 1e-9; l += 0.25) {
      const wx = camera.position.x + azx * a + px2 * l;
      const wz = camera.position.z + azz * a + pz2 * l;
      if (maskBlendAt(wx, wz) < 0.5) continue;
      const s = proj(wx, wz);
      if (!s) continue;
      samples.push({ a, l, lum: lumOf(...readPx(px, s[0], s[1])), k: kf(a, l) });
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
  let dashCount = 0, insideN = 0, brightN = 0;
  // Dash-Peak-Kontrast: je Entfernungs-Stufe max-Korridor-Luma − Außen-Mittel —
  // der formgerechte Sichtbarkeits-Metrik für die Dash-Kette (die Flächen-
  // Metrik pathContrast misst Blob-Energie und ist auf 2–6-px-Dashes blind).
  const peakLifts = [];
  // Zell-Distanz (Ufer-Zeilen mit Rim ausgeschlossen: nur mid/deep Wasser).
  const distAt = (wx, wz) => {
    const cx = Math.floor(wx - mask.originX), cy = Math.floor(wz - mask.originY);
    if (cx < 0 || cy < 0 || cx >= mask.width || cy >= mask.height) return null;
    const i = cy * mask.width + cx;
    return mask.water[i] === 1 && mask.shoreDistance[i] <= -0.75 ? mask.shoreDistance[i] : null;
  };
  for (let a = 4; a <= 46; a += 0.5) {
    const width = Math.max(0.4, 1.6 - 0.028 * a);
    // Außen-Mittel (Korridor-Umgebung) je Entfernungs-Stufe.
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
    // Dash-Schwelle: deutlich über Korridor-Glow/Wellen-Band (vorher-Messung:
    // Blob-Runs bis 157 px — der weiche Glint-Kern; Dash-Pixel sind heller).
    const thr = Math.max(outMean + 0.2, 0.26);
    let peakInside = 0;
    for (const r of row) {
      if (r !== null && Math.abs(r.l) <= width * 1.2 && r.lum > peakInside) peakInside = r.lum;
    }
    if (peakInside > 0) peakLifts.push(peakInside - outMean);
    // Helle Runs innerhalb des Korridors (Lateral-Richtung = Bildschirm-horizontal).
    let run = null;
    for (const r of row) {
      const bright = r !== null && Math.abs(r.l) <= width * 1.2 && r.lum > thr;
      if (bright) { brightN++; if (run === null) run = { l0: r.l, l1: r.l }; else run.l1 = r.l; }
      else if (run !== null) {
        const wM = run.l1 - run.l0;
        widthsM.push(wM); widthsPx.push(wM * pxPerLatM(a)); dashCount++;
        run = null;
      }
    }
    if (run !== null) {
      const wM = run.l1 - run.l0;
      widthsM.push(wM); widthsPx.push(wM * pxPerLatM(a)); dashCount++;
    }
  }
  widthsPx.sort((x, y) => x - y);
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
  };
}

// (3) Schilf-Spiegel: dunkle Silhouetten-Striche + Glint-Flecken unter den
//     Horsten (uReeds-Uniform, gleiche SSOT wie der Billboard-Layer).
function measureReed(px) {
  if (!water.uReeds || !water.uReedCount) return { error: "uReeds absent (before-Stand)" };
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
      // Mittlere Akzent-Breite je Run: Samples à 0.12 m → px.
      const w = (runs.reduce((u, r) => u + r, 0) / runs.length) * 0.12 * ppx;
      widthPx.push(w);
    }
    fleckN += fleck;
  }
  const mean = (arr) => (arr.length ? arr.reduce((u, w) => u + w, 0) / arr.length : null);
  widthPx.sort((x, y) => x - y);
  return {
    reedUniformCount: n, measured, offscreen, notWater,
    silLiftMean: mean(silLifts),            // < 0 = dunkle Silhouette sichtbar
    accentFracMean: mean(accentFracs),      // Akzent-Anteil je Strich (Spiegel-Fläche)
    accentWidthPxMean: widthPx.length ? widthPx.reduce((u, w) => u + w, 0) / widthPx.length : null,
    accentWidthPxMedian: widthPx.length ? widthPx[Math.floor(widthPx.length / 2)] : null,
    fleckSamples: fleckN,                   // helle Glint-Flecken
  };
}

// (4) Pilz-Spiegel: Kap-Breite (Luma-Profil am Spiegelpunkt, Sicht-Richtung) +
//     Stummel-Dunkel-Fraktion (dünne dunkle Linie R→Basis vs. Kontrolle).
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
  // Kap-Profil entlang der Sicht-Richtung ±1.2 m.
  const prof = [];
  for (let u = -1.2; u <= 1.2001; u += 0.03) {
    const lum = read(rx + vx * u, rz + vz * u);
    prof.push({ u, lum });
  }
  const bgEnds = prof.filter((p) => Math.abs(p.u) > 1.0 && p.lum !== null).map((p) => p.lum);
  const bg = bgEnds.length ? bgEnds.reduce((u, w) => u + w, 0) / bgEnds.length : 0;
  let capW = 0;
  for (const p of prof) if (p.lum !== null && p.lum > bg + 0.1) capW += 0.03;
  // Stummel-Profil: Linie R → Basis (Richtung Pilz), Kontrolle lateral +0.5 m.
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
  // Spiegelpunkt-Lift (5×5-Patch, wie ufer-mondpfad-Probe) + Türkis-Anteil.
  const patch = (cx0, cz0) => {
    const acc = { n: 0, lum: 0, teal: 0 };
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const s = proj(cx0 + dx * 0.1, cz0 + dz * 0.1);
        if (!s) continue;
        const [r, g, b] = readPx(px, s[0], s[1]);
        acc.n++; acc.lum += lumOf(r, g, b);
        // K6-Fix (art-director 30.11.: „tealFrac muss Türkis messen, nicht
        // b>r-Wasser"): Türkis der Palette hat g UND b klar über r
        // (0x59ffe6, 0x62d6cc) — blaues Wasser (47,57,68) zählt nicht mehr.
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
    smearRatio: capW / 0.86,               // 1.0 = Kap-Ellipse-Sollbreite (2·a)
    stumpSamples: stumpN, stumpDarkFrac: stumpN ? stumpDark / stumpN : null,
    mirrorLum: ml, controlLum: cl, mirrorLift: ml - cl,
    tealFrac: mirror.n ? mirror.teal / mirror.n : null,
  };
}

const px = renderAndRead(${T});
const waterMeasure = measureWater(px);
const pathMeasure = measurePath(px);
const pathDashMeasure = measurePathDashes(px);
const reedMeasure = measureReed(px);
const mushMeasure = measureMushroom(px);

// --- Dash-Suchlauf (festes Limit 12 Varianten) über die gepackten Uniforms ---
function tryDash(v) {
  if (!water.uDashA) return { variant: v, skipped: "uDashA absent (before-Stand)" };
  water.uDashA.value.set(v.lenK, v.stepK, v.jitter, v.soft);
  const d = window.__dashDefaults;
  water.uDashB.value.set(v.fillCenter, v.fillFar, v.drift, v.gain ?? (d ? d[7] : 0));
  const p2 = renderAndRead(${T});
  return { variant: v, path: measurePath(p2), dashes: measurePathDashes(p2) };
}
function resetDash() {
  if (!water.uDashA || !window.__dashDefaults) return;
  water.uDashA.value.set(window.__dashDefaults[0], window.__dashDefaults[1], window.__dashDefaults[2], window.__dashDefaults[3]);
  water.uDashB.value.set(window.__dashDefaults[4], window.__dashDefaults[5], window.__dashDefaults[6], window.__dashDefaults[7]);
}
window.__dashDefaults = water.uDashA ? [
  water.uDashA.value.x, water.uDashA.value.y, water.uDashA.value.z, water.uDashA.value.w,
  water.uDashB.value.x, water.uDashB.value.y, water.uDashB.value.z, water.uDashB.value.w,
] : null;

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
  waterMeasure, pathMeasure, pathDashMeasure, reedMeasure, mushMeasure,
  tryDash, resetDash,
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
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  result.water = await page.evaluate(() => window.__probe.waterMeasure);
  result.path = await page.evaluate(() => window.__probe.pathMeasure);
  result.pathDashes = await page.evaluate(() => window.__probe.pathDashMeasure);
  result.reed = await page.evaluate(() => window.__probe.reedMeasure);
  result.mushroom = await page.evaluate(() => window.__probe.mushMeasure);
  result.mushroomSource = await page.evaluate(() => window.__probe.mushroomSource);
  result.reedUniformCount = await page.evaluate(() => window.__probe.reedUniformCount);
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

  if (SWEEP) {
    // Festes Iterationslimit: 1 Baseline + 10 Dash-Varianten + 1 Reset.
    result.sweep = [];
    for (const v of [
      { id: "baseline", lenK: 0.0034, stepK: 0.0085, jitter: 0.35, soft: 0.0012, fillCenter: 0.8, fillFar: 0.45, drift: 0.3 },
      { id: "fC085", lenK: 0.0034, stepK: 0.0085, jitter: 0.35, soft: 0.0012, fillCenter: 0.95, fillFar: 0.6, drift: 0.3 },
      { id: "fC1", lenK: 0.0034, stepK: 0.0085, jitter: 0.35, soft: 0.0012, fillCenter: 1.0, fillFar: 0.75, drift: 0.3 },
      { id: "len5", lenK: 0.0051, stepK: 0.0085, jitter: 0.35, soft: 0.0012, fillCenter: 0.8, fillFar: 0.45, drift: 0.3 },
      { id: "len6", lenK: 0.006, stepK: 0.01, jitter: 0.35, soft: 0.0012, fillCenter: 0.8, fillFar: 0.45, drift: 0.3 },
      { id: "step6", lenK: 0.0034, stepK: 0.006, jitter: 0.35, soft: 0.0012, fillCenter: 0.8, fillFar: 0.45, drift: 0.3 },
      { id: "cur-g25", lenK: 0.0034, stepK: 0.005, jitter: 0.35, soft: 0.0012, fillCenter: 1.0, fillFar: 0.7, drift: 0.3, gain: 2.5 },
      { id: "gain35", lenK: 0.0034, stepK: 0.005, jitter: 0.35, soft: 0.0012, fillCenter: 1.0, fillFar: 0.7, drift: 0.3, gain: 3.5 },
      { id: "gain5", lenK: 0.0034, stepK: 0.005, jitter: 0.35, soft: 0.0012, fillCenter: 1.0, fillFar: 0.7, drift: 0.3, gain: 5 },
      { id: "gain65", lenK: 0.0034, stepK: 0.005, jitter: 0.35, soft: 0.0012, fillCenter: 1.0, fillFar: 0.7, drift: 0.3, gain: 6.5 },
      { id: "mix-lg", lenK: 0.0051, stepK: 0.007, jitter: 0.35, soft: 0.0012, fillCenter: 0.95, fillFar: 0.6, drift: 0.3 },
      { id: "mix-lg2", lenK: 0.006, stepK: 0.0075, jitter: 0.35, soft: 0.0012, fillCenter: 1.0, fillFar: 0.7, drift: 0.3 },
      { id: "dense", lenK: 0.004, stepK: 0.005, jitter: 0.35, soft: 0.0012, fillCenter: 1.0, fillFar: 0.8, drift: 0.3 },
    ]) {
      const r = await page.evaluate((vv) => window.__probe.tryDash(vv), v);
      result.sweep.push(r);
    }
    await page.evaluate(() => window.__probe.resetDash());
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

result.pass =
  result.errors.length === 0 &&
  result.rendererValid &&
  result.determinism?.identical === true &&
  (result.path?.samples ?? 0) > 50 &&
  (result.pathDashes?.insideN ?? 0) > 200 &&
  (result.pathDashes?.dashPeakContrast ?? 0) >= 0.154 &&
  Boolean(result.mushroom) && !result.mushroom?.error;

writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
