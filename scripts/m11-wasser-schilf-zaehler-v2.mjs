/**
 * scripts/m11-wasser-schilf-zaehler-v2.mjs — Lane m11-wasser-schilf-zaehler-v2.
 *
 * NEUES Messprinzip für den Pixel-Stufen-Zähler (offener Punkt 1 der Lane
 * m11-wasser-schilf-stufen-zaehler): Differenzbild gegen den Render OHNE den
 * jeweiligen Horst. Je Horst 2 Frames (alle Uniforms MIT Horst ri vs. OHNE
 * Horst ri) — die Bild-Differenz isoliert das Horst-Silhouetten-Signal:
 * Terrain-Gradient, dunkles Ufer-Milieu und Nachbar-Spiegelstreifen stehen in
 * BEIDEN Frames und heben sich in der Differenz auf. Auf der Differenz genügt
 * eine feste kleine Schwelle (Differenz-Hintergrund ≈ 0); die Sättigung am
 * 0.14-hi-Rand (K1-Befund der Vorgänger-Lane: fixe Schwelle ctrl−0.03 bzw.
 * Hintergrund-Median kollidierte mit dem dunkleren Ufer) entfällt.
 *
 * Bewusst EIGENER Dateiname — die frozen Vorgänger-Probe
 * scripts/m11-wasser-schilf-stufen-probe.mjs bleibt unangetastet.
 *
 * Messwege:
 *  (A) Gegenprobe (K2): dieselbe Anordnung wie die Vorgänger-Gegenprobe —
 *      Seeds 1234/5555/90210, Positionen = Flachwasser-Band der Maske 1234
 *      (shoreDistance ∈ [−1.5, −0.75], greedy ≥ 2.0 m), Geometrie (h, w) je
 *      Seed aus placeShoreReeds. JS-Truth = formgleiches Halbbreiten-Profil
 *      über reedMirrorSilhouetteAt (SSOT-Import, gleiche Kamera), Stufen-
 *      Definition identisch (3er-Glättung, Plateaus settled ≥ 2, Δ ≥ 0.02 m).
 *  (B) live-main-Stand (K3): natürliche uReeds aus der Ring-Maske (Seed 1234),
 *      je Horst MIT/OHNE-Differenz, Vergleich gegen dieselbe JS-Truth.
 *
 * Erhalt: KEIN water.ts-/Shader-Edit (nur uReeds-Override im Probe — der
 * dokumentierte setMushroomLights-Fallback-Weg), T = 7.25 fest, Determinismus
 * 2× frameAt(T) bitgleich, iGPU-Pflicht (rendererValid, kein SwiftShader),
 * dashPeakContrast-Tor 0.05 unangetastet (wird hier nicht angefasst).
 * KEIN FPS-Skript → OHNE flock.
 *
 * Ergebnis: ~/games/.evidence/m11-wasser-schilf-zaehler-v2/<tag>-probe.json
 * Abnahme-Shots: shots/abnahme/m11-schilf-zaehler-v2-{differenzbilder,validierung}.png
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

const TAG = arg("tag", "v2");
const OUT = resolve(
  arg("out", resolve(homedir(), "games/.evidence/m11-wasser-schilf-zaehler-v2")),
);
const SHOTS = resolve("shots/abnahme");
const VW = 960;
const VH = 540;
/** Feste Probe-Zeit (Determinismus: 2× bitgleich) — wie Vorgänger-Probe. */
const T = 7.25;

const result = {
  script: "scripts/m11-wasser-schilf-zaehler-v2.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  stage: `Wasser schilf-zaehler-v2 Differenzbild-Zaehler (tag=${TAG})`,
  errors: [],
  rendererString: null,
  rendererValid: false,
  reedUniformCount: null,
  gegenprobe: null,
  mainStand: null,
  determinism: null,
  diffShot: null,
  validierungShot: null,
  gates: null,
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
// JS-Spiegel-Funktion (formgleich zum Shader) direkt aus der SSOT importiert —
// kein Formel-Kopieren im Probe.
import {
  reedMirrorSilhouetteAt,
  placeShoreReeds,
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
if (water.setDayNight) water.setDayNight(300);

const mask = computeWaterMaskForChunks(0, 0, 3, 3, WORLD_SEED);

// --- Ufer-Punkt (für die Overview-Kamera) — wie Vorgänger-Probe ---------------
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

function setShoreCam() {
  const h = terrainHeight(shore.x + 9, shore.z + 4);
  camera.position.set(shore.x + 10, h + 5, shore.z + 4);
  camera.lookAt(shore.x - 2, 0, shore.z - 1);
}
function setOverviewCam() {
  camera.position.set(48, 72, 152);
  camera.lookAt(48, 0, 48);
}
setShoreCam();

// --- uReeds-Override (Probe-only, KEIN water.ts-Edit — wie der dokumentierte
// --- setMushroomLights-Fallback). Wird nach JEDEM water.update neu angewandt
// --- (update füllt uReeds aus der Ring-Maske). --------------------------------
// overrideList = [{x,z,h,w}] | null (null = natürliche Szene, Ring-Maske).
// hidden = Uniform-Index, der für den OHNE-Frame auf (-1000,-1000) gesetzt wird.
let overrideList = null;
let hiddenRi = -1;
function applyReedsOverride() {
  if (overrideList) {
    water.uReedCount.value = overrideList.length;
    for (let i = 0; i < water.uReeds.value.length; i++) {
      if (i < overrideList.length) {
        const r = overrideList[i];
        water.uReeds.value[i].set(r.x, r.z, r.h, r.w);
      } else {
        water.uReeds.value[i].set(-1000, -1000, 1, 0.22); // natürliche Rest-Slots aus
      }
    }
    if (hiddenRi >= 0 && hiddenRi < overrideList.length) {
      water.uReeds.value[hiddenRi].set(-1000, -1000, 1, 0.22);
    }
    return;
  }
  // natürliche Szene: nur den versteckten Slot ausblenden (update hat frisch
  // aus der Ring-Maske gefüllt).
  if (hiddenRi >= 0 && hiddenRi < water.uReedCount.value) {
    water.uReeds.value[hiddenRi].set(-1000, -1000, 1, 0.22);
  }
}

const camRight = new THREE.Vector3();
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

// Determinismus: 2× frameAt(T) in der NATÜRLICHEN Szene (kein Override).
overrideList = null; hiddenRi = -1;
const png1 = frameAt(${T});
const png2 = frameAt(${T});

// --- Luminanz-Frames ----------------------------------------------------------
const sample2d = document.createElement("canvas");
sample2d.width = ${VW}; sample2d.height = ${VH};
const sctx = sample2d.getContext("2d", { willReadFrequently: true });
const lumOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// Rendert MIT/OHNE-Frame und liefert Luminanz-Float-Array (VW*VH).
function renderLum(t, list, hidden) {
  overrideList = list; hiddenRi = hidden;
  frameAt(t);
  overrideList = null; hiddenRi = -1;
  sctx.drawImage(canvas, 0, 0);
  const d = sctx.getImageData(0, 0, ${VW}, ${VH}).data;
  const L = new Float32Array(${VW} * ${VH});
  for (let i = 0; i < L.length; i++) L[i] = lumOf(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  return L;
}

// --- Projektion / Maske (wie Vorgänger-Probe) ---------------------------------
function maskBlendAt(wx, wz) {
  const cx = Math.floor(wx - mask.originX);
  const cy = Math.floor(wz - mask.originY);
  if (cx < 0 || cy < 0 || cx >= mask.width || cy >= mask.height) return -1;
  const i = cy * mask.width + cx;
  return mask.water[i] === 1 ? mask.waterBlend[i] : -1;
}
const proj = (wx, wz) => {
  const v = new THREE.Vector3(wx, 0, wz).project(camera);
  if (v.x < -1 || v.x > 1 || v.y < -1 || v.y > 1) return null;
  const sx = Math.round(((v.x + 1) / 2) * ${VW});
  const sy = Math.round(((1 - v.y) / 2) * ${VH});
  if (sx < 0 || sy < 0 || sx >= ${VW} || sy >= ${VH}) return null;
  return [sx, sy];
};

// --- v2-Kern: Differenz-Halbbreiten-Profil EINES Horsts für EINE Seite --------
// Wie reedSideProfile der Vorgänger-Probe, aber die Kerbtiefe kommt aus der
// Differenz D = L_ohne − L_mit (positiv = Horst dunkelt die Spiegelpixel ab).
// Der Differenz-Hintergrund ist ≈ 0 (beide Frames teilen ALLES außer dem einen
// Horst) ⇒ feste kleine Schwelle CONTRAST_MIN statt Median-Hintergrund ⇒
// keine Ufer-Sättigung (K1-Befund der Vorgänger-Lane behoben). Stufen-
// Definition UNVERÄNDERT zur JS-Truth (3er-Glättung, Plateaus settled ≥ 2,
// Stufe = ΔLevel ≥ 0.02 m). Maske wie gehabt: Shader blendet nur blend ≥ 0.5.
const PROFILE_DMAX = 0.3;    // Scan-Weite wie JS-Truth-Bisektion
const PROFILE_DSTEP = 0.004; // laterales Raster
const CONTRAST_MIN = 0.012;  // min. Kerbtiefe in der Differenz (wie Vorgänger)
const EDGE_SAT_MIN = 0.1;    // Crossing darüber = saturated (Shader-Clamp 0.095)
const S_SAMPLES = [];
for (let si = 0; si <= 16; si++) S_SAMPLES.push(0.08 + 0.84 * (si / 16));
const REED_POSES = [[7, 4], [4, -7], [-7, -4], [-4, 7]];

function diffSideProfile(Lwith, Lwithout, reed, camPos, side) {
  const h = Math.max(reed.h, 0.05);
  const t = camPos.y / (camPos.y + h);
  const tx = camPos.x + t * (reed.x - camPos.x);
  const tz = camPos.z + t * (reed.z - camPos.z);
  const segx = tx - reed.x, segz = tz - reed.z;
  const segL = Math.hypot(segx, segz);
  if (segL < 0.2) return { error: "segL" };
  const dirx = segx / segL, dirz = segz / segL;
  const perpX = -dirz * side, perpZ = dirx * side;
  const nD = Math.round(PROFILE_DMAX / PROFILE_DSTEP) + 1;
  const prof = [];
  let dipSum = 0, satCount = 0;
  for (let si = 0; si < S_SAMPLES.length; si++) {
    const s = S_SAMPLES[si];
    const cx = reed.x + segx * s, cz = reed.z + segz * s;
    // Differenz-Spalte quer zum Spiegelsegment (positiv = dunkler MIT Horst).
    const D = [];
    for (let i = 0; i < nD; i++) {
      const wx = cx + perpX * i * PROFILE_DSTEP;
      const wz = cz + perpZ * i * PROFILE_DSTEP;
      const sp = proj(wx, wz);
      if (!sp || maskBlendAt(wx, wz) < 0.5) { D.push(null); continue; }
      const idx = sp[1] * ${VW} + sp[0];
      D.push(Lwithout[idx] - Lwith[idx]);
    }
    if (D.filter((v) => v !== null).length < nD * 0.6) { prof.push(null); continue; }
    // 3er-Glättung über gültige Nachbarn (wie Vorgänger-Probe)
    const Dsm = D.map((v, i) => {
      if (v === null) return null;
      const nb = [D[i - 1], D[i + 1]].filter((u) => u !== undefined && u !== null);
      return nb.length ? (v + nb.reduce((a, b) => a + b, 0)) / (nb.length + 1) : v;
    });
    // Kerbtiefe = max Differenz über [0.01, 0.10] (dort liegt die Silhouette,
    // HALF_W_MAX 0.095)
    let dip = 0;
    for (let i = Math.round(0.01 / PROFILE_DSTEP); i <= Math.round(0.1 / PROFILE_DSTEP); i++) {
      if (Dsm[i] !== null && Dsm[i] > dip) dip = Dsm[i];
    }
    if (dip < CONTRAST_MIN) { prof.push(null); continue; }
    dipSum += dip;
    // Kante = erstes nachhaltiges Unterschreiten von 0.4 × Kerbtiefe
    const thr = 0.4 * dip;
    const sustainN = Math.round(0.028 / PROFILE_DSTEP) + 1;
    let hw = null;
    for (let i = Math.round(0.01 / PROFILE_DSTEP); i < Dsm.length; i++) {
      if (Dsm[i] === null || Dsm[i] >= thr) continue;
      let sum = 0, cnt = 0;
      for (let j = i; j < Math.min(Dsm.length, i + sustainN); j++) {
        if (Dsm[j] !== null) { sum += Dsm[j]; cnt++; }
      }
      if (cnt >= sustainN - 1 && sum / cnt < thr) { hw = i * PROFILE_DSTEP; break; }
    }
    if (hw === null) { satCount++; prof.push(null); continue; } // Kerbe endet nicht ≤ 0.3 m
    prof.push(hw);
  }
  return { prof, dipSum, satCount, validSamples: prof.filter((x) => x !== null).length };
}

// --- Stufen-Zählung — identische Definition wie im formgleichen JS-Profil -----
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

// --- Formgleiches JS-Profil für EINEN Horst mit der GLEICHEN Kamera (Truth) ---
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

// --- v2-Messung EINES Horsts: MIT/OHNE-Differenz, bis zu 4 Posen ---------------
function measureHorstV2(reed, ri, list) {
  let best = null;
  const attempts = [];
  let pose0Cam = null;
  for (let k = 0; k < 4 && !best; k++) {
    const [dx, dz] = REED_POSES[k];
    const cx = reed.x + dx, cz = reed.z + dz;
    camera.position.set(cx, Math.max(terrainHeight(cx, cz), 0) + 5.5, cz);
    camera.lookAt(reed.x, 0, reed.z);
    camera.updateProjectionMatrix();
    const camPos = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    if (k === 0) pose0Cam = camPos;
    const Lwith = renderLum(${T}, list, ri);   // alle Horste, ri sichtbar
    const Lwithout = renderLum(${T}, list, -1); // alle Horste, AUCH ri
    const plus = diffSideProfile(Lwith, Lwithout, reed, camPos, +1);
    const minus = diffSideProfile(Lwith, Lwithout, reed, camPos, -1);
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
      steps: null, jsSteps: truth0 ? truth0.steps : null,
      jsMaxHalfW: truth0 ? truth0.maxHalfW : null,
      reason: "keine Pose mit trennbarem Differenz-Profil (Kontrast/Maske)" };
  }
  const truth = jsReedTruthForHorst(best.camPos, reed, ri);
  // Median-of-3 über die Halbbreiten-Werte vor der (unveränderten) Stufen-
  // Zählung — wie Vorgänger-Probe (Pixel-Rauschen verschiebt Einzelkanten).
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
    ri, x: +reed.x.toFixed(3), z: +reed.z.toFixed(3), detected: true,
    pose: best.pose, side: best.side,
    steps, jsSteps: truth.steps, dev: Math.abs(steps - truth.steps),
    saturated: sat, maxHalfW: hh.length ? +Math.max(...hh).toFixed(4) : null,
    jsMaxHalfW: +truth.maxHalfW.toFixed(4),
    prof: raw, profMed: prof, jsProf: truth.prof,
  };
}

function aggResults(perHorst) {
  const det = perHorst.filter((p) => p.detected);
  const devs = det.map((p) => p.dev);
  const mean = (arr) => (arr.length ? arr.reduce((u, w) => u + w, 0) / arr.length : null);
  return {
    placedN: perHorst.length,
    measured: det.length,
    saturatedN: det.filter((p) => p.saturated).length,
    stepCounts: det.map((p) => p.steps),
    jsStepCounts: perHorst.map((p) => p.jsSteps),
    devMean: mean(devs),
    devMax: devs.length ? Math.max(...devs) : null,
    within1Frac: devs.length ? devs.filter((d) => d <= 1).length / devs.length : null,
    maxHalfWM: det.length ? Math.max(...det.filter((p) => p.maxHalfW !== null).map((p) => p.maxHalfW)) : null,
    perHorst,
  };
}

// --- (A) Gegenprobe: dieselbe Anordnung wie die Vorgänger-Gegenprobe ----------
function maskShoreDistAt(wx, wz) {
  const cxi = Math.floor(wx - mask.originX), cyi = Math.floor(wz - mask.originY);
  if (cxi < 0 || cyi < 0 || cxi >= mask.width || cyi >= mask.height) return null;
  return mask.shoreDistance[cyi * mask.width + cxi];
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

const SEEDS = [1234, 5555, 90210]; // wie Vorgänger-Gegenprobe (42/777/2026: kein Wasser im Fenster)
const seedResults = [];
for (const seed of SEEDS) {
  const maskS = computeWaterMaskForChunks(0, 0, 3, 3, seed);
  const listS = placeShoreReeds(maskS);
  if (listS.length < 12 || BAND_CELLS.length < 12) {
    seedResults.push({ seed, error: "seed hat nur " + listS.length + " Horste im Maskenfenster" });
    continue;
  }
  const placed = BAND_CELLS.slice(0, Math.min(16, listS.length)).map((c, i) => ({
    x: c.x, z: c.z, h: listS[i].height, w: listS[i].width,
  }));
  const perHorst = [];
  for (let i = 0; i < placed.length; i++) {
    perHorst.push(measureHorstV2(placed[i], i, placed));
  }
  const agg = aggResults(perHorst);
  seedResults.push({
    seed,
    placedN: agg.placedN,
    measured: agg.measured,
    saturatedN: agg.saturatedN,
    devMean: agg.devMean,
    devMax: agg.devMax,
    within1Frac: agg.within1Frac,
    stepCounts: agg.stepCounts,
    jsStepCounts: agg.jsStepCounts,
    perHorst: agg.perHorst,
  });
}

// --- (B) live-main-Stand: natürliche uReeds (Ring-Maske, Seed 1234) -----------
// Erst einen natürlichen Frame rendern — water.update füllt uReeds/uReedCount
// aus der Ring-Maske (nach der Gegenprobe stehen dort noch die Override-Werte).
overrideList = null; hiddenRi = -1;
frameAt(${T});
const naturalCount = water.uReedCount.value;
const naturalReeds = [];
for (let ri = 0; ri < naturalCount; ri++) {
  const v = water.uReeds.value[ri];
  naturalReeds.push({ x: v.x, z: v.y, h: v.z, w: v.w });
}
const mainPerHorst = [];
for (let ri = 0; ri < naturalCount; ri++) {
  mainPerHorst.push(measureHorstV2(naturalReeds[ri], ri, null));
}
const mainAgg = aggResults(mainPerHorst);

// --- Diff-Shot: MIT/OHNE/amplified-Differenz für 2 Horste ---------------------
// Wahl (deterministisch): der Horst mit dem größten JS-maxHalfW unter den
// VORGÄNGER-saturiert-kontaminierten Klassen (hier: größtes jsMaxHalfW über
// alle Gegenprobe-Horste) und Horst 0 von Seed 1234 (sauberer Referenzfall).
function renderDiffPanel(reed, ri, list) {
  const [dx, dz] = REED_POSES[0];
  camera.position.set(reed.x + dx, Math.max(terrainHeight(reed.x + dx, reed.z + dz), 0) + 5.5, reed.z + dz);
  camera.lookAt(reed.x, 0, reed.z);
  camera.updateProjectionMatrix();
  const Lwith = renderLum(${T}, list, ri);
  const withPng = canvas.toDataURL("image/png");
  const Lwithout = renderLum(${T}, list, -1);
  const withoutPng = canvas.toDataURL("image/png");
  // amplified diff: |L_ohne − L_mit| × 8, grayscale
  const diffCanvas = document.createElement("canvas");
  diffCanvas.width = ${VW}; diffCanvas.height = ${VH};
  const dctx = diffCanvas.getContext("2d");
  const dimg = dctx.createImageData(${VW}, ${VH});
  let maxD = 0;
  for (let i = 0; i < Lwith.length; i++) {
    const d = Math.abs(Lwithout[i] - Lwith[i]);
    if (d > maxD) maxD = d;
  }
  const k = maxD > 0 ? 1 / maxD : 1;
  for (let i = 0; i < Lwith.length; i++) {
    const v = Math.min(255, Math.round(Math.abs(Lwithout[i] - Lwith[i]) * k * 255));
    dimg.data[i * 4] = v; dimg.data[i * 4 + 1] = v; dimg.data[i * 4 + 2] = v; dimg.data[i * 4 + 3] = 255;
  }
  dctx.putImageData(dimg, 0, 0);
  // Composite: 3 Panels übereinander (0.5×), Labels
  const W = Math.round(${VW} / 2), H = Math.round(${VH} / 2);
  const comp = document.createElement("canvas");
  comp.width = W; comp.height = H * 3 + 3 * 18;
  const cctx = comp.getContext("2d");
  cctx.fillStyle = "#06070c"; cctx.fillRect(0, 0, comp.width, comp.height);
  const img = new Image();
  const parts = [
    { src: withPng, label: "MIT Horst" },
    { src: withoutPng, label: "OHNE Horst" },
    { src: diffCanvas.toDataURL("image/png"), label: "Differenz (amplified, normiert)" },
  ];
  let y = 0;
  for (const p of parts) {
    cctx.fillStyle = "#cfd8e3"; cctx.font = "12px monospace";
    cctx.fillText(p.label, 4, y + 12);
    y += 18;
    // sync-dekodieren über drawImage vom Framebuffer-Kanvas nicht möglich für
    // dataURLs — wir zeichnen sample2d-Buffer für mit/ohne bereits beim Rendern;
    // hier: drawImage über bereits geladene Canvas-Quellen (diffCanvas) direkt,
    // dataURLs über Image await im Aufrufer.
  }
  return { comp, parts, W, H, maxD: +maxD.toFixed(4) };
}

window.__probe = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  shore,
  reedUniformCount: naturalCount,
  naturalReeds,
  png1, png2,
  seedResults,
  mainAgg,
  BAND_CELLS: BAND_CELLS.length,
  setShoreCam, setOverviewCam,
  camPos: () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z }),
  renderOnce: () => frameAt(${T}),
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
  page.on("pageerror", (e) => {
    const msg = String(e);
    if (/WebSocket|vite/i.test(msg)) return; // Vite-Client-Rauschen (Middleware-Modus)
    result.errors.push(`pageerror: ${msg}`);
  });
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/WebSocket|vite/i.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  result.rendererString = await page.evaluate(() => window.__probe.rendererString);
  result.reedUniformCount = await page.evaluate(() => window.__probe.reedUniformCount);
  result.gegenprobe = await page.evaluate(() => window.__probe.seedResults);
  result.mainStand = await page.evaluate(() => window.__probe.mainAgg);
  result.determinism = {
    method: `2× frameAt(${T}) in-page (natürliche Szene), toDataURL bitgleich`,
    identical: await page.evaluate(() => window.__probe.png1 === window.__probe.png2),
  };

  // Overview-Beleg (natürliche Szene, Ufer-Kamera) → Evidence
  await page.evaluate(() => window.__probe.setShoreCam());
  const shorePng = await page.evaluate(() => window.__probe.renderOnce());
  const shoreP = resolve(OUT, `${TAG}-shore.png`);
  writeFileSync(shoreP, Buffer.from(shorePng.split(",")[1], "base64"));
  result.shots.shore = shoreP;

  // Validierungstabelle als PNG (in-page gezeichnet): Gegenprobe + main-Stand
  const tablePng = await page.evaluate(() => {
    const seeds = window.__probe.seedResults.filter((s) => !s.error);
    const main = window.__probe.mainAgg;
    const rows = [];
    for (const s of seeds) {
      for (const p of s.perHorst) {
        rows.push(`seed ${s.seed} ri ${String(p.ri).padStart(2)} | v2 ${p.detected ? p.steps : "—"} | JS ${p.jsSteps ?? "—"} | dev ${p.detected ? p.dev : "—"} | sat ${p.detected ? (p.saturated ? "JA" : "-") : "nd"} | maxHW ${p.maxHalfW ?? "—"}`);
      }
    }
    for (const p of main.perHorst) {
      rows.push(`MAIN   ri ${String(p.ri).padStart(2)} | v2 ${p.detected ? p.steps : "—"} | JS ${p.jsSteps ?? "—"} | dev ${p.detected ? p.dev : "—"} | sat ${p.detected ? (p.saturated ? "JA" : "-") : "nd"} | maxHW ${p.maxHalfW ?? "—"}`);
    }
    const W = 760, rowH = 16, top = 92;
    const H = top + rows.length * rowH + 16;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    g.fillStyle = "#0b0f16"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#e8eef5"; g.font = "13px monospace";
    const gsum = seeds.reduce((a, s) => a + s.measured, 0);
    const gdevMax = Math.max(...seeds.flatMap((s) => s.perHorst.filter((p) => p.detected).map((p) => p.dev)));
    const gwithin = seeds.flatMap((s) => s.perHorst.filter((p) => p.detected).map((p) => p.dev));
    g.fillText(`m11-wasser-schilf-zaehler-v2 — Differenzbild-Zaehler vs. JS-Truth (reedMirrorSilhouetteAt)`, 8, 20);
    g.fillText(`Gegenprobe: ${gsum} Horste erkannt | devMax ${gdevMax} | within1 ${(gwithin.filter((d) => d <= 1).length / gwithin.length).toFixed(3)}`, 8, 38);
    g.fillText(`MAIN: ${main.measured}/${main.placedN} erkannt | devMax ${main.devMax} | within1 ${main.within1Frac?.toFixed(3)} | sat ${main.saturatedN}`, 8, 56);
    g.fillStyle = "#8fa3b8";
    g.fillText(`seed/ri | v2-Stufen | JS-Stufen | dev | saturated | maxHalfW [m]  (v2 = Differenzbild MIT/OHNE, T=7.25)`, 8, 76);
    g.fillStyle = "#e8eef5"; g.font = "12px monospace";
    rows.forEach((r, i) => g.fillText(r, 8, top + i * rowH));
    return c.toDataURL("image/png");
  });
  const tablePath = resolve(SHOTS, "m11-schilf-zaehler-v2-validierung.png");
  writeFileSync(tablePath, Buffer.from(tablePng.split(",")[1], "base64"));
  result.validierungShot = tablePath;

  // Diff-Shots: 1 saturated-kontaminierte Klasse (größtes jsMaxHalfW der
  // Gegenprobe) + 1 sauberer Referenz-Horst (Seed 1234, ri 0)
  const diffPanels = await page.evaluate(() => {
    const seeds = window.__probe.seedResults.filter((s) => !s.error);
    const all = [];
    for (const s of seeds) for (const p of s.perHorst) all.push({ seed: s.seed, p });
    const worst = all.reduce((a, b) => ((b.p.jsMaxHalfW ?? 0) > (a.p.jsMaxHalfW ?? 0) ? b : a), all[0]);
    const s0 = seeds[0];
    return { worst, clean: { seed: s0.seed, p: s0.perHorst[0] } };
  });
  result.diffShotSelection = {
    worst: { seed: diffPanels.worst.seed, ri: diffPanels.worst.p.ri, jsMaxHalfW: diffPanels.worst.p.jsMaxHalfW },
    clean: { seed: diffPanels.clean.seed, ri: diffPanels.clean.p.ri },
  };
  const diffPngs = await page.evaluate((sel) => {
    // Wiederaufbau der gewählten Horste (deterministisch wie oben)
    const maskS = computeWaterMaskForChunks(0, 0, 3, 3, sel.worst.seed);
    const listS = placeShoreReeds(maskS);
    const mask0 = computeWaterMaskForChunks(0, 0, 3, 3, 1234);
    const cells = [];
    for (let cy = 0; cy < mask0.height; cy++) {
      for (let cx = 0; cx < mask0.width; cx++) {
        const i = cy * mask0.width + cx;
        if (mask0.water[i] === 1 && mask0.shoreDistance[i] <= -0.75 && mask0.shoreDistance[i] >= -1.5) {
          cells.push({ x: mask0.originX + cx + 0.5, z: mask0.originY + cy + 0.5 });
        }
      }
    }
    const picked = [];
    for (const c of cells) {
      if (picked.length >= 16) break;
      if (picked.every((p) => Math.hypot(p.x - c.x, p.z - c.z) >= 2.0)) picked.push(c);
    }
    const mkPlaced = (seed) => {
      const mS = computeWaterMaskForChunks(0, 0, 3, 3, seed);
      const lS = placeShoreReeds(mS);
      return picked.slice(0, Math.min(16, lS.length)).map((c, i) => ({
        x: c.x, z: c.z, h: lS[i].height, w: lS[i].width,
      }));
    };
    function panelFor(reed, ri, list, title) {
      const REED_POSES = [[7, 4], [4, -7], [-7, -4], [-4, 7]];
      const [dx, dz] = REED_POSES[0];
      camera.position.set(reed.x + dx, Math.max(terrainHeight(reed.x + dx, reed.z + dz), 0) + 5.5, reed.z + dz);
      camera.lookAt(reed.x, 0, reed.z);
      camera.updateProjectionMatrix();
      // mit/ohne rendern und Panels direkt aus Canvas-Buffern zeichnen
      const withL = (hidden) => {
        overrideList = list; hiddenRi = hidden;
        frameAt(${T});
        overrideList = null; hiddenRi = -1;
        const cc = document.createElement("canvas");
        cc.width = ${VW}; cc.height = ${VH};
        const x2 = cc.getContext("2d");
        x2.drawImage(canvas, 0, 0);
        return { cc, L: x2.getImageData(0, 0, ${VW}, ${VH}).data };
      };
      const W1 = withL(ri);
      const W0 = withL(-1);
      const dc = document.createElement("canvas");
      dc.width = ${VW}; dc.height = ${VH};
      const dctx = dc.getContext("2d");
      const dimg = dctx.createImageData(${VW}, ${VH});
      let maxD = 0;
      for (let i = 0; i < W1.L.length / 4; i++) {
        const lw = 0.2126 * W1.L[i * 4] + 0.7152 * W1.L[i * 4 + 1] + 0.0722 * W1.L[i * 4 + 2];
        const lo = 0.2126 * W0.L[i * 4] + 0.7152 * W0.L[i * 4 + 1] + 0.0722 * W0.L[i * 4 + 2];
        const d = Math.abs(lo - lw);
        if (d > maxD) maxD = d;
      }
      const k = maxD > 0 ? 255 / maxD : 1;
      for (let i = 0; i < W1.L.length / 4; i++) {
        const lw = 0.2126 * W1.L[i * 4] + 0.7152 * W1.L[i * 4 + 1] + 0.0722 * W1.L[i * 4 + 2];
        const lo = 0.2126 * W0.L[i * 4] + 0.7152 * W0.L[i * 4 + 1] + 0.0722 * W0.L[i * 4 + 2];
        const v = Math.min(255, Math.round(Math.abs(lo - lw) * k));
        dimg.data[i * 4] = v; dimg.data[i * 4 + 1] = v; dimg.data[i * 4 + 2] = v; dimg.data[i * 4 + 3] = 255;
      }
      dctx.putImageData(dimg, 0, 0);
      const W = Math.round(${VW} / 2), H = Math.round(${VH} / 2);
      const comp = document.createElement("canvas");
      comp.width = W; comp.height = H * 3 + 3 * 18;
      const cctx = comp.getContext("2d");
      cctx.fillStyle = "#06070c"; cctx.fillRect(0, 0, comp.width, comp.height);
      cctx.fillStyle = "#e8eef5"; cctx.font = "13px monospace";
      cctx.fillText(title, 6, 14);
      let y = 18;
      for (const [src, label] of [[W1.cc, "MIT Horst (alle Uniforms)"], [W0.cc, "OHNE Horst (ri ausgeblendet)"], [dc, "Differenz amplified (normiert auf max)"]]) {
        cctx.fillStyle = "#cfd8e3"; cctx.font = "12px monospace";
        cctx.fillText(label, 6, y + 12);
        y += 18;
        cctx.drawImage(src, 0, 0, ${VW}, ${VH}, 0, y, W, H);
        y += H;
      }
      return { png: comp.toDataURL("image/png"), maxD: +maxD.toFixed(4) };
    }
    const wReed = mkPlaced(sel.worst.seed)[sel.worst.ri];
    const cReed = mkPlaced(sel.clean.seed)[sel.clean.ri];
    return [
      panelFor(wReed, sel.worst.ri, mkPlaced(sel.worst.seed), `Gegenprobe seed ${sel.worst.seed} ri ${sel.worst.ri} (jsMaxHalfW ${sel.worst.p.jsMaxHalfW}) — Differenzbild-Prinzip`),
      panelFor(cReed, sel.clean.ri, mkPlaced(sel.clean.seed), `Gegenprobe seed ${sel.clean.seed} ri ${sel.clean.ri} (Referenz) — Differenzbild-Prinzip`),
    ];
  }, diffPanels);
  const diffPath = resolve(SHOTS, "m11-schilf-zaehler-v2-differenzbilder.png");
  // beide Panels untereinander in ein PNG via node zeichnen? Nein — 2 Dateien.
  writeFileSync(resolve(SHOTS, "m11-schilf-zaehler-v2-differenz-worst.png"),
    Buffer.from(diffPngs[0].png.split(",")[1], "base64"));
  writeFileSync(resolve(SHOTS, "m11-schilf-zaehler-v2-differenz-referenz.png"),
    Buffer.from(diffPngs[1].png.split(",")[1], "base64"));
  result.diffShot = { worst: diffPngs[0].maxD, clean: diffPngs[1].maxD };

  const info = result.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

// ---------- Gates --------------------------------------------------------------
// Gegenprobe + main-Stand: 0 Abweichungen > 1 Stufe (inklusive saturated-Klasse
// — die v2-Messung kennt keine Sonderbehandlung mehr, saturated wird nur noch
// transparent markiert). Determinismus + iGPU wie gehabt.
function maxDevOf(section) {
  const seeds = (section ?? []).filter((s) => !s.error);
  const devs = seeds.flatMap((s) => s.perHorst.filter((p) => p.detected).map((p) => p.dev));
  return { max: devs.length ? Math.max(...devs) : null, n: devs.length };
}
const gpDev = maxDevOf(result.gegenprobe);
const msDev = {
  max: result.mainStand?.devMax ?? null,
  n: result.mainStand?.measured ?? 0,
};
result.gates = {
  gegenprobeDevMax1: { gate: "devMax <= 1 über alle Gegenprobe-Horste (inkl. saturated-Klasse)", value: gpDev.max, n: gpDev.n, pass: gpDev.max !== null && gpDev.max <= 1 },
  mainStandDevMax1: { gate: "devMax <= 1 am live-main-Stand", value: msDev.max, n: msDev.n, pass: msDev.max !== null && msDev.max <= 1 },
  determinism: { gate: "2× bitgleich", value: result.determinism?.identical ?? false, pass: result.determinism?.identical === true },
  rendererValid: { gate: "iGPU, kein SwiftShader", value: result.rendererString, pass: result.rendererValid },
};
result.pass =
  result.errors.length === 0 &&
  Object.values(result.gates).every((g) => g.pass);

writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  gates: result.gates,
  gegenprobe: (result.gegenprobe ?? []).filter((s) => !s.error).map((s) => ({
    seed: s.seed, placedN: s.placedN, measured: s.measured, saturatedN: s.saturatedN,
    devMean: s.devMean, devMax: s.devMax, within1Frac: s.within1Frac,
  })),
  mainStand: result.mainStand ? {
    measured: result.mainStand.measured, placedN: result.mainStand.placedN,
    saturatedN: result.mainStand.saturatedN, devMean: result.mainStand.devMean,
    devMax: result.mainStand.devMax, within1Frac: result.mainStand.within1Frac,
    stepCounts: result.mainStand.stepCounts, jsStepCounts: result.mainStand.jsStepCounts,
  } : null,
  renderer: result.rendererString,
  determinism: result.determinism,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
