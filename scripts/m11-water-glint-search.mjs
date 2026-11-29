/**
 * scripts/m11-water-glint-search.mjs — Lane m11-render3d-water-glint.
 *
 * Suchlauf für die Glint-Parameter (GLINT_PARAMS in src/render3d/water.ts, im
 * Shader als uGlintA/B/C live setzbar): koordinatenweiser Abstieg vom Default,
 * HARDES ITERATIONSLIMIT 30 Evaluationen (Argus/Supervisor 29.11. — kein
 * Hand-Tuning-Loop mehr). Je Kandidat: Frame (T = 7.25, shore-Anker wie
 * m11-water-glint-probe.mjs) rendern und dieselben Messgrößen wie die Probe
 * erheben (Glint-Luma-Max, Patch-Breite, Kanten-Score, deep meanLum).
 *
 * Zielband (Briefing K2/K3):
 *  - Glint-Luma-Max 185–200 (ZIELBILD ~197)
 *  - Patch-Breite (Median) 44–57 px
 *  - deep meanLum 0.087–0.10
 *  - Kanten-Score minimal (Tie-Breaker)
 *
 * KEIN FPS-/Echtzeit-Messskript → OHNE flock laufen lassen:
 *   node scripts/m11-water-glint-search.mjs
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-water-glint/search.json
 */
import { createRequire } from "node:module";
import http from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const OUT = resolve(homedir(), "games/.evidence/m11-render3d-water-glint");
const VW = 960;
const VH = 540;
const T = 7.25;
/** Mess-Schwellen (identisch zu m11-water-glint-probe.mjs). */
const PATCH_THR = 0.7;
const EDGE_THR = 0.12;
/** Hartes Iterationslimit (Supervisor 29.11.). */
const MAX_EVALS = 30;

/** Zielband + Penalty-Gewichte. */
const BAND = { lumaLo: 185, lumaHi: 200, patchLo: 44, patchHi: 57, deepLo: 0.087, deepHi: 0.1 };

const result = {
  script: "scripts/m11-water-glint-search.mjs",
  at: new Date().toISOString(),
  maxEvals: MAX_EVALS,
  band: BAND,
  errors: [],
  evals: [],
  best: null,
  pass: false,
};

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#06070c;overflow:hidden}canvas{display:block}</style></head>
<body>
<script type="module">
import * as THREE from "three";
import { TerrainRing, terrainHeight, WORLD_SEED } from "/src/render3d/terrain.ts";
import { LightsRig } from "/src/render3d/lights.ts";
import { computeWaterMaskForChunks } from "/src/worldgen/water.ts";
import {
  MOON_PATH_WIDTH_NEAR_M, MOON_PATH_WIDTH_TAPER_M,
  MOON_PATH_RISE_M, MOON_PATH_RISE_LEN_M,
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
const h = terrainHeight(shore.x + 9, shore.z + 4);
camera.position.set(shore.x + 10, h + 5, shore.z + 4);
camera.lookAt(shore.x - 2, 0, shore.z - 1);
camera.updateProjectionMatrix();

function frameAt(t) {
  lights.update(shore.x + 16, shore.z + 10, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
  water.setLights(
    lights.moon.position.clone().sub(lights.moon.target.position).normalize(),
    lights.lantern.position);
  renderer.render(scene, camera);
}

// ---------- Messung (identisch zu scripts/m11-water-glint-probe.mjs) ---------
const sample2d = document.createElement("canvas");
sample2d.width = ${VW}; sample2d.height = ${VH};
const sctx = sample2d.getContext("2d", { willReadFrequently: true });
const PATCH_THR = 0.7;
const EDGE_THR = 0.12;
const unproj = new THREE.Vector3();
const v3 = new THREE.Vector3();

function measure() {
  sctx.drawImage(canvas, 0, 0);
  const px = sctx.getImageData(0, 0, ${VW}, ${VH}).data;
  const moonDir = lights.moon.position.clone().sub(lights.moon.target.position).normalize();
  const camPos = camera.position;
  const azLen = Math.hypot(moonDir.x, moonDir.z) || 1e-5;
  const azx = moonDir.x / azLen, azz = moonDir.z / azLen;
  const tC = (camPos.y / Math.max(moonDir.y, 0.05)) * azLen;
  const sig = Math.max(tC * 0.45, 2.0);

  const bands = {
    deep: { n: 0, lum: 0 },
    mid: { n: 0, lum: 0 },
    shore: { n: 0, lum: 0 },
  };
  let deepN = 0, deepLum = 0;
  const region = new Map();
  const core = new Map();
  for (let cy = 0; cy < mask.height; cy++) {
    for (let cx = 0; cx < mask.width; cx++) {
      const i = cy * mask.width + cx;
      if (mask.water[i] !== 1) continue;
      const d = mask.shoreDistance[i];
      const wx = mask.originX + cx + 0.5;
      const wz = mask.originY + cy + 0.5;
      v3.set(wx, 0.05, wz).project(camera);
      if (v3.z < -1 || v3.z > 1) continue;
      const sx = Math.floor((v3.x * 0.5 + 0.5) * ${VW});
      const sy = Math.floor((1 - (v3.y * 0.5 + 0.5)) * ${VH});
      if (sx < 1 || sy < 1 || sx >= ${VW - 1} || sy >= ${VH - 1}) continue;
      const o = (sy * ${VW} + sx) * 4;
      const lum = 0.2126 * px[o] / 255 + 0.7152 * px[o + 1] / 255 + 0.0722 * px[o + 2] / 255;
      const band = d <= -2.5 ? bands.deep : d <= -0.75 ? bands.mid : bands.shore;
      band.n++; band.lum += lum;
    }
  }
  // Dichte Korridor-Messung (Ray je Screen-Pixel auf y = 0).
  for (let sy = 0; sy < ${VH}; sy++) {
    for (let sx = 0; sx < ${VW}; sx++) {
      unproj.set(((sx + 0.5) / ${VW}) * 2 - 1, 1 - ((sy + 0.5) / ${VH}) * 2, 0.5).unproject(camera);
      const dir = unproj.sub(camPos).normalize();
      if (dir.y >= -1e-4) continue;
      const tHit = -camPos.y / dir.y;
      const wx = camPos.x + tHit * dir.x;
      const wz = camPos.z + tHit * dir.z;
      const cx = Math.floor(wx - mask.originX);
      const cy = Math.floor(wz - mask.originY);
      if (cx < 0 || cy < 0 || cx >= mask.width || cy >= mask.height) continue;
      if (mask.water[cy * mask.width + cx] !== 1) continue;
      const dx = wx - camPos.x, dz = wz - camPos.z;
      const pDist = Math.hypot(dx, dz) + 1e-4;
      const pAlong = dx * azx + dz * azz;
      const pLat = Math.abs(dx * azz - dz * azx);
      // Gepinnte Konstanten aus src/render3d/water.ts (WIDTH_NEAR 1.6, TAPER
      // -0.028, RISE 1.5, RISE_LEN 3) — Interpolation läuft im Node-Kontext.
      const width = Math.max(0.4, 1.6 + -0.028 * pDist);
      const latK = Math.exp(-(pLat * pLat) / (width * width));
      const dc = (pAlong - tC) / sig;
      const rise = Math.min(1, Math.max(0, (pAlong - 1.5) / 3.0));
      if (!(latK >= 0.05 && rise > 0.15 && pDist <= 70 && pAlong > 0)) continue;
      const o = (sy * ${VW} + sx) * 4;
      const lum = 0.2126 * px[o] / 255 + 0.7152 * px[o + 1] / 255 + 0.0722 * px[o + 2] / 255;
      const key = sy * ${VW} + sx;
      region.set(key, lum);
      if (dc >= -1.5 && dc <= 1.5) core.set(key, lum);
    }
  }
  let edgeN = 0;
  for (const [key, lum] of region) {
    const r = region.get(key + 1);
    if (r !== undefined && Math.abs(r - lum) > ${EDGE_THR}) edgeN++;
    const dwn = region.get(key + ${VW});
    if (dwn !== undefined && Math.abs(dwn - lum) > ${EDGE_THR}) edgeN++;
  }
  const bright = new Map();
  for (const [key, lum] of region) if (lum >= ${PATCH_THR}) bright.set(key, lum);
  const seen = new Set();
  const widths = [];
  for (const key of bright.keys()) {
    if (seen.has(key)) continue;
    const stack = [key];
    seen.add(key);
    let minX = ${VW}, maxX = -1;
    while (stack.length) {
      const k = stack.pop();
      const x = k % ${VW};
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      for (const nk of [k - 1, k + 1, k - ${VW}, k + ${VW}]) {
        if (bright.has(nk) && !seen.has(nk)) { seen.add(nk); stack.push(nk); }
      }
    }
    if (maxX - minX + 1 >= 4) widths.push(maxX - minX + 1);
  }
  widths.sort((a, b) => a - b);
  const maxLum = Math.max(...region.values());
  return {
    lumaMax255: Math.round(maxLum * 255),
    patchWidthMedian: widths.length ? widths[Math.floor(widths.length / 2)] : null,
    patchCount: widths.length,
    edgeScorePer1000: region.size ? (edgeN / region.size) * 1000 : null,
    deepMeanLum: bands.deep.n ? bands.deep.lum / bands.deep.n : null,
    corridorPixels: region.size,
  };
}

// ---------- Kandidaten-Evaluation --------------------------------------------
window.__search = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  shore,
  applyAndMeasure(params) {
    water.uGlintA.value.set(params.gain, params.mixMax, params.haloGain, params.haloMax);
    water.uGlintB.value.set(params.shimmerAmp, params.coreSuppress, params.patchContrast, params.coreExp);
    water.uGlintC.value.set(params.shimmerSpeed, params.alongPhase, params.patchF1, params.patchF2);
    frameAt(${T});
    return measure();
  },
};

window.__searchReady = true;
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
  if (req.url && req.url.startsWith("/__search")) {
    viteServer
      .transformIndexHtml("/__search", PAGE)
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

// ---------- Suchlauf: koordinatenweiser Abstieg, Limit 30 ---------------------

const DEFAULTS = {
  gain: 0.86, mixMax: 0.78, haloGain: 0.06, haloMax: 0.08,
  shimmerAmp: 0.15, shimmerSpeed: 0.9, alongPhase: 0.8,
  coreSuppress: 1, coreExp: 2, patchContrast: 0.55, patchF1: 0.83, patchF2: 0.47,
};

/** Stufen je Parameter (Supervisor: 3–5 gezielte Kandidaten pro Parameter).
 * R1 (26 Evals) abgeschlossen — siehe search-r1.json; R2 = nur COMBOS. */
const STAGES = [];

/** Gezielte Kombis, Runde 2 (R1, 26 Evals: Pareto zwischen coreExp/gain und
 * deep/patchW — siehe search-r1.json; die letzten 4 Kandidaten des Limits). */
const COMBOS = [
  { coreExp: 3.5, gain: 1.1 },
  { coreExp: 4, gain: 1.25 },
  { coreExp: 3.5, gain: 1.1, haloGain: 0.03, shimmerAmp: 0.08, coreSuppress: 1.3 },
  { coreExp: 3.2, gain: 1.05 },
];

function penalty(params, m) {
  let p = 0;
  if (m.lumaMax255 == null) return 1e9;
  if (m.lumaMax255 < BAND.lumaLo) p += (BAND.lumaLo - m.lumaMax255) / 10;
  if (m.lumaMax255 > BAND.lumaHi) p += (m.lumaMax255 - BAND.lumaHi) / 10;
  if (m.patchWidthMedian == null) p += 50;
  else {
    if (m.patchWidthMedian < BAND.patchLo) p += (BAND.patchLo - m.patchWidthMedian) / 2;
    if (m.patchWidthMedian > BAND.patchHi) p += (m.patchWidthMedian - BAND.patchHi) / 2;
  }
  if (m.deepMeanLum == null) p += 50;
  else {
    if (m.deepMeanLum < BAND.deepLo) p += (BAND.deepLo - m.deepMeanLum) * 500;
    if (m.deepMeanLum > BAND.deepHi) p += (m.deepMeanLum - BAND.deepHi) * 500;
  }
  if (m.edgeScorePer1000 != null) p += m.edgeScorePer1000 / 100;
  return p;
}

let browser = null;
await new Promise((res) => server.listen(0, "127.0.0.1", res));
const port = server.address().port;
try {
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`http://127.0.0.1:${port}/__search`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__searchReady === true, { timeout: 30000 });

  async function evaluate(params, note) {
    if (result.evals.length >= MAX_EVALS) return null;
    const m = await page.evaluate((prm) => window.__search.applyAndMeasure(prm), params);
    const p = penalty(params, m);
    const entry = { params, metrics: m, penalty: p, note: note ?? "" };
    result.evals.push(entry);
    console.log(`eval ${result.evals.length}: luma=${m.lumaMax255} patchW=${m.patchWidthMedian} n=${m.patchCount} deep=${m.deepMeanLum?.toFixed(4)} edge=${m.edgeScorePer1000?.toFixed(1)} penalty=${p.toFixed(3)} ${note ?? ""}`);
    return entry;
  }

  let best = await evaluate(DEFAULTS, "default");
  let bestParams = { ...DEFAULTS };

  for (const stage of STAGES) {
    if (result.evals.length >= MAX_EVALS) break;
    const [key, values] = Object.entries(stage)[0];
    for (const v of values) {
      if (result.evals.length >= MAX_EVALS) break;
      const params = { ...bestParams, [key]: v };
      if (params[key] === bestParams[key]) continue;
      const e = await evaluate(params, `${key}=${v}`);
      if (e && e.penalty < best.penalty) {
        best = e;
        bestParams = params;
      }
    }
  }

  for (const combo of COMBOS) {
    if (result.evals.length >= MAX_EVALS) break;
    const params = { ...DEFAULTS, ...combo };
    const e = await evaluate(params, `combo ${JSON.stringify(combo)}`);
    if (e && e.penalty < best.penalty) {
      best = e;
      bestParams = params;
    }
  }

  result.best = { params: bestParams, metrics: best.metrics, penalty: best.penalty };
  const inBand =
    best.metrics.lumaMax255 >= BAND.lumaLo && best.metrics.lumaMax255 <= BAND.lumaHi &&
    best.metrics.patchWidthMedian != null &&
    best.metrics.patchWidthMedian >= BAND.patchLo && best.metrics.patchWidthMedian <= BAND.patchHi &&
    best.metrics.deepMeanLum != null &&
    best.metrics.deepMeanLum >= BAND.deepLo && best.metrics.deepMeanLum <= BAND.deepHi;
  result.best.inBand = inBand;
  result.pass = result.errors.length === 0 && Boolean(result.best);
  console.log(`\nBEST penalty=${best.penalty.toFixed(3)} inBand=${inBand}\n${JSON.stringify(bestParams, null, 2)}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

writeFileSync(resolve(OUT, "search.json"), JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
