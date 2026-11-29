/**
 * scripts/m11-water-ufer-mondpfad-probe.mjs — Lane m11-render3d-water-ufer-mondpfad.
 *
 * Vorher/Nachher-Beleg für die drei Restlücken der water-zielbild-Abnahme
 * (bester Stand 3.5/5, docs/lanes/m11-render3d-water-zielbild.md):
 *  (a) Mondpfad liest sich als Platten/Keile statt weicher Streak
 *      → Luma-Profil entlang + quer zur Pfad-Achse (max. Stufe/Sprung,
 *      P95 der Sprünge) + Sichtbarkeits-Kontrast (nicht unsichtbar, R4-Lektion).
 *  (b) Uferband breit/flächig statt feiner heller Kante
 *      → spaltenweise helle Band-Breite (px) ab der Wasserlinie + σ.
 *  (c) Spiegelung der Leuchtpilze fehlt
 *      → Luma-Lift + Türkis-Anteil im Wasser unter dem echten
 *        moor_mushroom-Cluster (placeProps-SSOT, nur gelesen) vs. Kontrolle.
 * Regression: Tiefen-Bänder (deep meanLum ≈ 0,09-Zielband) wie water-zielbild.
 *
 * Tags: --tag=before|after · Phase: --phase=night|dawn.
 * KEIN FPS-Skript → OHNE flock: node scripts/m11-water-ufer-mondpfad-probe.mjs --tag=before
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-water-ufer-mondpfad/<tag>-probe.json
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
// Defaults = water.ts-SSOT (K3-Konstanten) — nur für resetVariant/Sweep.
const RIM_LINE_BASE_DEFAULT = Number(arg("lineBase", 0.54));
const RIM_LINE_NOTCH_DEFAULT = Number(arg("lineNotch", 0.04));
const RIM_WET_LO_DEFAULT = Number(arg("wetLo", 0.58));
const RIM_WET_HI_DEFAULT = Number(arg("wetHi", 0.68));
const RIM_WET_LO_NOTCH_DEFAULT = Number(arg("wetLoNotch", 0.02));
const RIM_WET_HI_NOTCH_DEFAULT = Number(arg("wetHiNotch", 0.04));
const MUSH_RADIUS2_DEFAULT = Number(arg("mushRadius", 1.2)) ** 2;
const OUT = resolve(
  arg("out", resolve(homedir(), "games/.evidence/m11-render3d-water-ufer-mondpfad")),
);
const VW = 960;
const VH = 540;
/** Feste Probe-Zeit (Determinismus: 2× bitgleich) — wie water-zielbild-Probe. */
const T = 7.25;

const result = {
  script: "scripts/m11-water-ufer-mondpfad-probe.mjs",
  tag: TAG,
  phase: PHASE,
  at: new Date().toISOString(),
  stage: `Wasser ufer/mondpfad (tag=${TAG}, phase=${PHASE})`,
  errors: [],
  shotFiles: {},
  rendererString: null,
  rendererValid: false,
  water: null,
  path: null,
  shoreWidth: null,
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

// Ufer-Punkt mit Wasser im WESTEN (Kamera auf Land im Osten) — wie water-zielbild.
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
// propsGltf.ts nutzt denselben Aufruf (FIELD, Seed 1234, MOOR_SET).
const allMushrooms = placeProps(FIELD, 1234, MOOR_SET).filter((p) => p.typeId === "moor_mushroom");
// Cluster = die Pilze nahe dem Probe-Ufer (Kamera-Blickfeld). Fallback (dokumentiert):
// deterministische Gruppe am Probe-Ufer, falls die Vignette (chance 0.5) weit weg liegt.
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
// Sichtbare Stellvertreter (kleine Emissive-Meshes) — nur im Probe, damit die
// Lichtquelle im Shot lesbar ist; das Spiel rendert die echten Props (propsGltf).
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

// Probepilz-Licht (Probe-only Quelle, kein Mesh): 8 m ins sichtbare Wasser
// versetzt — bei flacher Kamera liegt sein Spiegelpunkt ~6 m vor dem Nah-Ufer
// im Wasser, der Tupfer ist dort sichtbar und messbar (Dokumentation K3).
// const vor dem API-Block, damit measureMushroom ihn mitmessen kann.
let probeMush = null;
if (water.setMushroomLights) {
  // Echte Cluster + Probepilz über die bestehende API füttern (Worldgen-SSOT
  // nur gelesen — kein props.ts-Edit). Vor K3 ist setMushroomLights absent →
  // der Probe misst dann den echten Vorher-Stand (kein Tupfer).
  probeMush = { x: shore.x - 8, y: shore.z + 2, scale: 1, h: 0.5 };
  const list = cluster.slice(0, 9).map((m) => ({
    x: m.x,
    z: m.y ?? m.z,
    height: terrainHeight(m.x, m.y ?? m.z) + 0.35 * (m.scale ?? 1),
    intensity: 1,
  }));
  list.unshift({
    x: probeMush.x,
    z: probeMush.y,
    height: 0.5,
    intensity: 1,
  });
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

// (1) Tiefen-Bänder (Regression water-zielbild, deep ≈ 0,09-Zielband).
function measureWater(px) {
  const v = new THREE.Vector3();
  const bands = {
    deep: { n: 0, lum: 0 }, deepNear: { n: 0, lum: 0 },
    mid: { n: 0, lum: 0 }, shore: { n: 0, lum: 0 },
  };
  let waterN = 0, brightN = 0, visibleN = 0;
  const BRIGHT_THR = 0.55;
  for (let cy = 0; cy < mask.height; cy++) {
    for (let cx = 0; cx < mask.width; cx++) {
      const i = cy * mask.width + cx;
      if (mask.water[i] !== 1) continue;
      const d = mask.shoreDistance[i];
      const wx = mask.originX + cx + 0.5;
      const wz = mask.originY + cy + 0.5;
      v.set(wx, 0.05, wz).project(camera);
      if (v.z < -1 || v.z > 1) continue;
      const sx = Math.floor((v.x * 0.5 + 0.5) * ${VW});
      const sy = Math.floor((1 - (v.y * 0.5 + 0.5)) * ${VH});
      if (sx < 1 || sy < 1 || sx >= ${VW - 1} || sy >= ${VH - 1}) continue;
      visibleN++;
      const o = (sy * ${VW} + sx) * 4;
      const lum = lumOf(px[o] / 255, px[o + 1] / 255, px[o + 2] / 255);
      const band = d <= -2.5 ? bands.deep : d <= -0.75 ? bands.mid : bands.shore;
      band.n++; band.lum += lum;
      if (d <= -2.5 && Math.hypot(wx - camera.position.x, wz - camera.position.z) <= 40) {
        bands.deepNear.n++; bands.deepNear.lum += lum;
      }
      waterN++;
      if (lum > BRIGHT_THR) brightN++;
    }
  }
  const avg = (x) => (x.n ? { n: x.n, meanLum: x.lum / x.n } : { n: 0 });
  return {
    projectedSamples: visibleN,
    deep: avg(bands.deep), deepNear: avg(bands.deepNear),
    mid: avg(bands.mid), shoreBand: avg(bands.shore),
    brightThr: BRIGHT_THR, brightFrac: waterN ? brightN / waterN : null,
  };
}

// (2) Mondpfad-Luma-Profil: Raster entlang (pAlong) × quer (pLat) zur Pfad-Achse.
//     Max./P95 der benachbarten Luma-Sprünge = "Platten"-Nachweis (harte Kanten),
//     Kontrast innen↔außen = Sichtbarkeit (R4-Lektion: nicht unsichtbar).
function measurePath(px) {
  const ld = water.uLightDir.value;
  const azLen = Math.hypot(ld.x, ld.z) || 1e-5;
  const azx = ld.x / azLen, azz = ld.z / azLen;
  const px2 = -azz, pz2 = azx; // quer
  const v = new THREE.Vector3();
  const STEP_ALONG = 0.5, STEP_LAT = 0.25;
  const ALONG0 = 3, ALONG1 = 50, LAT1 = 5;
  const samples = []; // { a, l, lum, k: "a|l" }
  const kf = (a, l) => a.toFixed(3) + "|" + l.toFixed(3);
  for (let a = ALONG0; a <= ALONG1; a += STEP_ALONG) {
    for (let l = -LAT1; l <= LAT1 + 1e-9; l += STEP_LAT) {
      const wx = camera.position.x + azx * a + px2 * l;
      const wz = camera.position.z + azz * a + pz2 * l;
      if (maskBlendAt(wx, wz) < 0.5) continue;
      v.set(wx, 0.05, wz).project(camera);
      if (v.z < -1 || v.z > 1) continue;
      const sx = Math.floor((v.x * 0.5 + 0.5) * ${VW});
      const sy = Math.floor((1 - (v.y * 0.5 + 0.5)) * ${VH});
      if (sx < 1 || sy < 1 || sx >= ${VW - 1} || sy >= ${VH - 1}) continue;
      const o = (sy * ${VW} + sx) * 4;
      samples.push({ a, l, lum: lumOf(px[o] / 255, px[o + 1] / 255, px[o + 2] / 255), k: kf(a, l) });
    }
  }
  const steps = [];
  const stepsRaw = [];
  const inside = [], outside = [];
  let sparkleN = 0;
  for (const s of samples) {
    (Math.abs(s.l) <= 0.5 ? inside : Math.abs(s.l) >= 3.5 ? outside : []).push(s.lum);
  }
  const map = new Map(samples.map((s) => [s.k, s]));
  // 3×3-Median je Rasterpunkt: Punkt-Sparkles (1-Raster-Punkt) werden entfernt,
  // Platten-Kanten (über mehrere Rasterpunkte) bleiben — sonst dominiert das
  // Funkeln die Sprung-Statistik und verdeckt den Platten-Nachweis.
  const med = (s) => {
    const nb = [];
    for (let da = -STEP_ALONG; da <= STEP_ALONG; da += STEP_ALONG) {
      for (let dl = -STEP_LAT; dl <= STEP_LAT; dl += STEP_LAT) {
        const v = map.get(kf(s.a + da, s.l + dl));
        if (v !== undefined) nb.push(v.lum);
      }
    }
    nb.sort((x, y) => x - y);
    return nb[Math.floor(nb.length / 2)];
  };
  const medMap = new Map(samples.map((s) => [s.k, med(s)]));
  for (const s of samples) {
    if (s.lum - medMap.get(s.k) > 0.1) sparkleN++;
    for (const [da, dl] of [[STEP_ALONG, 0], [0, STEP_LAT]]) {
      const n = map.get(kf(s.a + da, s.l + dl));
      if (n) {
        stepsRaw.push(Math.abs(n.lum - s.lum));
        steps.push(Math.abs(medMap.get(kf(s.a + da, s.l + dl)) - medMap.get(s.k)));
      }
    }
  }
  steps.sort((x, y) => x - y);
  const mean = (arr) => (arr.length ? arr.reduce((u, w) => u + w, 0) / arr.length : null);
  return {
    samples: samples.length,
    stepCount: steps.length,
    pathMaxLumaStep: steps.length ? steps[steps.length - 1] : null,
    pathP95LumaStep: steps.length ? steps[Math.floor(steps.length * 0.95)] : null,
    pathMeanLumaStep: mean(steps),
    pathMaxLumaStepRaw: stepsRaw.length ? Math.max(...stepsRaw) : null,
    sparkleFrac: samples.length ? sparkleN / samples.length : null,
    pathInsideLum: mean(inside),
    pathOutsideLum: mean(outside),
    pathContrast: mean(inside) !== null && mean(outside) !== null ? mean(inside) - mean(outside) : null,
  };
}

// (3) Uferband-Breite in WELT-METERN (screen-unabhängig): je ufernaher
//     Wasserzelle (Land-Nachbar) entlang wachsender shoreDistance laufen, bis
//     waterBlend ≥ RIM_WET_HI (0.8) — das ist die sichtbare Band-Breite
//     (Highlight-Linie + feuchtes Vorband, bis das Wasser dunkel liest).
//     Mittel + σ über die Uferzellen = organische Variabilität (Notches).
function measureBandWorld() {
  const W = mask.width;
  const idx = (cx, cy) => cy * W + cx;
  // Band-Ende aus dem Shader-Zustand (K3 dieser Lane): BAND_BLEND_END_MEAN —
  // before-Stände (alter Shader, Konstante fehlt) fallen auf 0.8 zurück.
  const bandHi = (water.BAND_BLEND_END_MEAN !== undefined) ? water.BAND_BLEND_END_MEAN : 0.8;
  const widths = [];
  for (let cy = 1; cy < mask.height - 1; cy++) {
    for (let cx = 1; cx < W - 1; cx++) {
      const i = idx(cx, cy);
      if (mask.water[i] !== 1) continue;
      // Uferzelle: mind. ein Land-Nachbar (4-Nachbarn).
      if (mask.water[idx(cx - 1, cy)] && mask.water[idx(cx + 1, cy)] &&
          mask.water[idx(cx, cy - 1)] && mask.water[idx(cx, cy + 1)]) continue;
      // Wanderung Richtung Tiefe: Nachbar mit kleinstem shoreDistance (größter Distanz).
      let x = cx, y = cy, steps = 0, prevD = mask.shoreDistance[i];
      while (steps < 8) {
        let nx = -1, ny = -1, bestD = prevD;
        for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const j = idx(x + ox, y + oy);
          if (mask.water[j] !== 1) continue;
          if (mask.shoreDistance[j] < bestD) { bestD = mask.shoreDistance[j]; nx = x + ox; ny = y + oy; }
        }
        if (nx < 0) break;
        x = nx; y = ny; steps++; prevD = bestD;
        if (mask.waterBlend[idx(x, y)] >= bandHi) break;
      }
      widths.push(steps);
    }
  }
  const mean = widths.reduce((u, w) => u + w, 0) / widths.length;
  const sigma = Math.sqrt(widths.reduce((u, w) => u + (w - mean) ** 2, 0) / widths.length);
  return { unit: "m (1 Zelle = 1 m)", blendHi: bandHi, shoreCells: widths.length, meanWidthM: mean, sigmaWidthM: sigma };
}

// (4) Pilz-Spiegel: Spiegelpunkt der Pilz-Quelle an der Wasserebene (y=0) —
//     Strahl Kamera → gespiegelte Quelle. Luma-Lift + Türkis-Anteil gegen
//     laterale Kontrolle (gleiche Tiefe, 2.5 m seitlich).
function measureMushroom(px) {
  if (!cluster.length) return { error: "kein Cluster" };
  const v = new THREE.Vector3();
  const perp = { x: -(camera.position.z), z: camera.position.x };
  const pl = Math.hypot(perp.x, perp.z) || 1e-5;
  perp.x /= pl; perp.z /= pl;
  const mirror = [], control = [];
  const mushDebug = { mirrorWaterFail: 0, controlFail: 0, offscreen: 0, srcYFail: 0 };
  // Wasser-Distanz je Pilz (nur gelesen): nächster Wasserzellen-Check im Spiral-
  // raster — die Spiegelpunkte von ufernahen Pilzen liegen im renderbaren Wasser.
  const waterDist = (wx, wz) => {
    for (let r = 0.5; r <= 6; r += 0.5) {
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        if (maskBlendAt(wx + Math.cos(ang) * r, wz + Math.sin(ang) * r) >= 0) return r;
      }
    }
    return 99;
  };
  const sorted = [...cluster].sort((a, b) => waterDist(a.x, a.y ?? a.z) - waterDist(b.x, b.y ?? b.z));
  if (probeMush) sorted.unshift(probeMush);
  for (const m of sorted) {
    if (mirror.length >= 10) break;
    const mz = m.y ?? m.z;
    const srcY = m.h ?? (terrainHeight(m.x, mz) + 0.35 * (m.scale ?? 1));
    if (srcY <= 0) continue;
    const t = camera.position.y / (camera.position.y + srcY);
    let rx = camera.position.x + t * (m.x - camera.position.x);
    let rz = camera.position.z + t * (mz - camera.position.z);
    if (maskBlendAt(rx, rz) < 0.5) {
      // Flache Kamera: Spiegelpunkt kann landseitig liegen — für die Messung zum
      // nächsten Wasser-Pixel Richtung Pilz ziehen (der Tupfer rendert am
      // ufernahen Wasser-Fragment mit Gauß-Falloff um den Spiegelpunkt).
      let hit = false;
      const dm = Math.max(Math.hypot(m.x - rx, mz - rz), 0.25);
      for (let s = 0.25; s <= 3; s += 0.25) {
        const wx = rx + ((m.x - rx) * s) / dm;
        const wz = rz + ((mz - rz) * s) / dm;
        if (maskBlendAt(wx, wz) >= 0.5) { rx = wx; rz = wz; hit = true; break; }
      }
      if (!hit) { mushDebug.mirrorWaterFail++; continue; }
    }
    // Kontrolle: erste laterale Offset-Weite, die noch im Wasser liegt.
    let cx = null, cz = null;
    for (const off of [2.5, -2.5, 1.5, -1.5, 1.0, -1.0]) {
      const tx = rx + perp.x * off, tz = rz + perp.z * off;
      if (maskBlendAt(tx, tz) >= 0.5) { cx = tx; cz = tz; break; }
    }
    if (cx === null) { mushDebug.controlFail++; continue; }
    const read = (wx, wz) => {
      v.set(wx, 0.05, wz).project(camera);
      if (v.z < -1 || v.z > 1) return null;
      const sx = Math.floor((v.x * 0.5 + 0.5) * ${VW});
      const sy = Math.floor((1 - (v.y * 0.5 + 0.5)) * ${VH});
      if (sx < 1 || sy < 1 || sx >= ${VW - 1} || sy >= ${VH - 1}) return null;
      const o = (sy * ${VW} + sx) * 4;
      return [px[o] / 255, px[o + 1] / 255, px[o + 2] / 255];
    };
    const rm = read(rx, rz), rc = read(cx, cz);
    if (rm) mirror.push(rm); else mushDebug.offscreen++;
    if (rc) control.push(rc);
    mushDebug.samplesW = mushDebug.samplesW || [];
    const hDbg = Math.max(srcY, 0.05);
    const tDbg = camera.position.y / (camera.position.y + hDbg);
    const rxD = camera.position.x + tDbg * (m.x - camera.position.x);
    const rzD = camera.position.z + tDbg * (mz - camera.position.z);
    const d2Dbg = (rx - rxD) ** 2 + (rz - rzD) ** 2;
    mushDebug.samplesW.push({
      dWalk: Math.sqrt(d2Dbg),
      glowW: Math.exp(-d2Dbg / 1.44),
      rgb: rm,
      u0: water.uMush0 ? [water.uMush0.value.x, water.uMush0.value.y, water.uMush0.value.z, water.uMush0.value.w] : null,
    });
  }
  const meanLum = (arr) => arr.length ? arr.reduce((u, c) => u + lumOf(c[0], c[1], c[2]), 0) / arr.length : null;
  const mirrorLum = meanLum(mirror), controlLum = meanLum(control);
  let tealN = 0;
  for (const c of mirror) if (c[2] > c[0] + 0.05 && lumOf(...c) > controlLum + 0.03) tealN++;
  return {
    source: mushroomSource,
    clusterSize: cluster.length,
    debug: mushDebug,
    samples: mirror.length,
    mirrorLum, controlLum,
    mirrorLift: mirrorLum !== null && controlLum !== null ? mirrorLum - controlLum : null,
    tealFrac: mirror.length ? tealN / mirror.length : null,
  };
}

const px = renderAndRead(${T});
const waterMeasure = measureWater(px);
const pathMeasure = measurePath(px);
const shoreWidthMeasure = measureBandWorld();
const mushMeasure = measureMushroom(px);
const shoreBrightMeasure = measureShoreBright(px);

// --- Screen-Bright-Metrik (K3-Sweep): helle Ufer-Pixel je Bildspalte im
// --- Fenster um die Wasserlinie — die Weltmetrik (Zellen-Auflösung 1 m) kann
// --- die sub-Meter-Ver schmalerung des Bands nicht auflösen.
function measureShoreBright(buf) {
  const px = buf;
  const v = new THREE.Vector3();
  const cols = new Map();
  for (let cy = 0; cy < mask.height; cy++) {
    for (let cx = 0; cx < mask.width; cx++) {
      const i = cy * mask.width + cx;
      if (mask.water[i] !== 1) continue;
      const wx = mask.originX + cx + 0.5;
      const wz = mask.originY + cy + 0.5;
      v.set(wx, 0.05, wz).project(camera);
      if (v.z < -1 || v.z > 1) continue;
      const sx = Math.floor((v.x * 0.5 + 0.5) * ${VW});
      const sy = Math.floor((1 - (v.y * 0.5 + 0.5)) * ${VH});
      if (sx < 1 || sy < 1 || sx >= ${VW - 1} || sy >= ${VH - 1}) continue;
      if (!cols.has(sx)) cols.set(sx, -1);
      if (sy > cols.get(sx)) cols.set(sx, sy);
    }
  }
  const WIN_UP = 120, WIN_DOWN = 50;
  const counts5 = [], counts35 = [];
  for (const [sx, y0] of cols) {
    let n5 = 0, n35 = 0;
    for (let y = Math.max(1, y0 - WIN_UP); y <= Math.min(${VH - 2}, y0 + WIN_DOWN); y++) {
      const o = (y * ${VW} + sx) * 4;
      const lum = lumOf(px[o] / 255, px[o + 1] / 255, px[o + 2] / 255);
      if (lum > 0.5) n5++;
      if (lum > 0.35) n35++;
    }
    counts5.push(n5);
    counts35.push(n35);
  }
  const stats = (c) => {
    const mean = c.reduce((u, w) => u + w, 0) / c.length;
    const sigma = Math.sqrt(c.reduce((u, w) => u + (w - mean) ** 2, 0) / c.length);
    return { meanBrightPx: mean, sigmaBrightPx: sigma };
  };
  return { columns: counts5.length, thr05: stats(counts5), thr035: stats(counts35) };
}

// --- Sweep (K3, festes Limit 20 Varianten): Rim-Fenster + Pilz-Intensität
// --- live über Uniforms (gleiche Architektur wie m11-water-glint-search).
function tryVariant(v) {
  water.uRimA.value.set(v.lineBase, v.lineNotch, v.wetLoBase, v.wetHiBase);
  water.uRimB.value.set(v.wetLoNotch, v.wetHiNotch, 0, 0);
  if (v.mushIntensity !== undefined) water.uMush0.value.w = v.mushIntensity;
  if (v.mushRadius !== undefined) water.uMushA.value.x = v.mushRadius * v.mushRadius;
  const p2 = renderAndRead(${T});
  const band = measureShoreBright(p2);
  const bStat = v.bandThr035 ? band.thr035 : band.thr05;
  // Pilz-Tupfer: 5×5-Mittel am Spiegelpunkt des Probepilzes + Kontrolle.
  let mush = null;
  if (probeMush) {
    const h = probeMush.h;
    const t = camera.position.y / (camera.position.y + h);
    const rx = camera.position.x + t * (probeMush.x - camera.position.x);
    const rz = camera.position.z + t * (probeMush.y - camera.position.z);
    const patch = (cx0, cz0) => {
      const acc = { n: 0, lum: 0, teal: 0 };
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          const vv = new THREE.Vector3(cx0 + dx * 0.1, 0.05, cz0 + dz * 0.1).project(camera);
          if (vv.z < -1 || vv.z > 1) continue;
          const sx = Math.floor((vv.x * 0.5 + 0.5) * ${VW});
          const sy = Math.floor((1 - (vv.y * 0.5 + 0.5)) * ${VH});
          if (sx < 1 || sy < 1 || sx >= ${VW - 1} || sy >= ${VH - 1}) continue;
          const o = (sy * ${VW} + sx) * 4;
          const r = p2[o] / 255, g = p2[o + 1] / 255, b = p2[o + 2] / 255;
          acc.n++; acc.lum += lumOf(r, g, b);
          if (b > r + 0.05) acc.teal++;
        }
      }
      return acc;
    };
    const perp = { x: -camera.position.z, z: camera.position.x };
    const pl = Math.hypot(perp.x, perp.z) || 1e-5;
    const mirror = patch(rx, rz);
    const control = patch(rx + (perp.x / pl) * 2.5, rz + (perp.z / pl) * 2.5);
    mush = {
      mirrorLum: mirror.lum / Math.max(mirror.n, 1),
      controlLum: control.lum / Math.max(control.n, 1),
      lift: mirror.lum / Math.max(mirror.n, 1) - control.lum / Math.max(control.n, 1),
      tealFrac: mirror.teal / Math.max(mirror.n, 1),
    };
  }
  return { variant: v, band, bandStat: bStat, mush };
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
  reedCount: water.reedCount,
  pathIntensity: water.uPathIntensity ? water.uPathIntensity.value : null,
  waterMeasure, pathMeasure, shoreWidthMeasure, mushMeasure, shoreBrightMeasure,
  tryVariant,
  resetVariant: () => {
    water.uRimA.value.set(${RIM_LINE_BASE_DEFAULT}, ${RIM_LINE_NOTCH_DEFAULT}, ${RIM_WET_LO_DEFAULT}, ${RIM_WET_HI_DEFAULT});
    water.uRimB.value.set(${RIM_WET_LO_NOTCH_DEFAULT}, ${RIM_WET_HI_NOTCH_DEFAULT}, 0, 0);
    water.uMush0.value.w = 1;
    water.uMushA.value.x = ${MUSH_RADIUS2_DEFAULT};
  },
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
  result.shoreWidth = await page.evaluate(() => window.__probe.shoreWidthMeasure);
  result.shoreBright = await page.evaluate(() => window.__probe.shoreBrightMeasure);
  result.mushroom = await page.evaluate(() => window.__probe.mushMeasure);
  result.mushroomSource = await page.evaluate(() => window.__probe.mushroomSource);
  result.clusterSize = await page.evaluate(() => window.__probe.cluster.length);
  result.allMushrooms = await page.evaluate(() => window.__probe.allMushrooms);
  result.pathIntensity = await page.evaluate(() => window.__probe.pathIntensity);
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
  }

  const info = await page.evaluate(() => window.__probe.rendererString);
  result.rendererString = info;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info}`);

  if (SWEEP) {
    // Festes Iterationslimit: 1 Baseline + 12 Band-Varianten + 4 Pilz-Varianten + 1 Reset.
    const variants = [
      { id: "baseline", lineBase: RIM_LINE_BASE_DEFAULT, lineNotch: RIM_LINE_NOTCH_DEFAULT, wetLoBase: RIM_WET_LO_DEFAULT, wetHiBase: RIM_WET_HI_DEFAULT, wetLoNotch: RIM_WET_LO_NOTCH_DEFAULT, wetHiNotch: RIM_WET_HI_NOTCH_DEFAULT },
    ];
    for (const lb of [0.52, 0.54, 0.56]) {
      for (const wh of [0.64, 0.66, 0.68, 0.7]) {
        variants.push({ id: `b${lb}_w${wh}`, lineBase: lb, lineNotch: 0.04, wetLoBase: 0.58, wetHiBase: wh, wetLoNotch: 0.02, wetHiNotch: 0.04 });
      }
    }
    for (const [mi, mr] of [[1.5, 1.2], [2, 1.2], [1.5, 1.8], [2, 1.8]]) {
      variants.push({ id: `m${mi}_r${mr}`, lineBase: RIM_LINE_BASE_DEFAULT, lineNotch: RIM_LINE_NOTCH_DEFAULT, wetLoBase: RIM_WET_LO_DEFAULT, wetHiBase: RIM_WET_HI_DEFAULT, wetLoNotch: RIM_WET_LO_NOTCH_DEFAULT, wetHiNotch: RIM_WET_HI_NOTCH_DEFAULT, mushIntensity: mi, mushRadius: mr });
    }
    result.sweep = [];
    await page.evaluate((name) => window.__probe.setCam(name), "shore");
    for (const v of variants.slice(0, 20)) {
      const r = await page.evaluate((vv) => window.__probe.tryVariant(vv), v);
      result.sweep.push(r);
    }
    await page.evaluate(() => window.__probe.resetVariant());
  }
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
  (result.shoreWidth?.shoreCells ?? 0) > 10 &&
  Boolean(result.mushroom) && !result.mushroom?.error;

writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
