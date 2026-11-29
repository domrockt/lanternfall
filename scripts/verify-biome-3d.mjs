/**
 * verify-biome-3d.mjs — Budget- + Zonen-Belege für Lane m11-world-biome (K3),
 * nach dem Merge (f4a6c643) auf den Stand von main angepasst.
 *
 * main.ts rendert die Hauptszene über WorldField (Shader-Splat, m11-world-ground-mood)
 * — die Biom-FARBZONEN (Vertex-Colors) leben im TerrainRing (src/render3d/terrain.ts),
 * der Biom-TINT auf Nebel/Hintergrund/Hemisphere im LightsRig.setBiome() und wird
 * in main.ts pro Frame gespeist. Dieses Skript belegt deshalb — wie
 * m11-render3d-water-probe.mjs — den TerrainRing-Pfad headless über die echte
 * 3D-Pipeline (Vite-Middleware, Inline-Probe-Seite, main.ts unangetastet):
 *
 * - WebGL-Renderer-String (Pflicht; SwiftShader/llvmpipe = ungültig)
 * - Draw Calls ≤ 120, Dreiecke ≤ 250.000, JS pro Frame ≤ 5 ms
 * - Zonen-Shots an reinen Zonen-Kernen (Sweep über biomeWeights, Seed 1234 = main)
 *   + Horizont-Shot (Nebel-/Hintergrund-Tint über der Moor-Zone)
 * - 0 JS-Fehler
 *
 * Rohdaten: ~/games/.evidence/m11-world-biome/verify-biome-3d.json
 * Abnahme-Shots: shots/abnahme/biome-{moor,heide,stein,fog-horizon}.png
 *
 * KEIN FPS-/Echtzeit-Messskript → OHNE flock laufen lassen:
 *   node scripts/verify-biome-3d.mjs
 */
import { createRequire } from "node:module";
import http from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const REPO = process.cwd();
const OUT = resolve(homedir(), "games/.evidence/m11-world-biome");
const VW = 960;
const VH = 540;
/** Feste Probe-Zeit (Determinismus: gleiche Zeit ⇒ gleicher Frame). */
const T = 7.25;

const BUDGET = { drawCalls: 120, triangles: 250000, jsMs: 5 };
const ZONE_NAMES = ["moor", "heide", "stein"];

const result = {
  script: "scripts/verify-biome-3d.mjs",
  at: new Date().toISOString(),
  budget: BUDGET,
  seed: 1234,
  transport: "TerrainRing + LightsRig(setBiome) via Vite-Middleware-Probe (main.ts rendert WorldField)",
  errors: [],
  zones: [],
  shotFiles: {},
  rendererString: null,
  rendererValid: false,
  budgetIst: null,
  fps: null,
  pass: false,
};

const fails = [];

// ---------- Probe-Seite (Inline-Modul, von Vite transformiert) ----------------

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#06070c;overflow:hidden}canvas{display:block}</style></head>
<body>
<script type="module">
import * as THREE from "three";
import { TerrainRing, terrainHeight, WORLD_SEED } from "/src/render3d/terrain.ts";
import { LightsRig } from "/src/render3d/lights.ts";
import { biomeWeights } from "/src/worldgen/biome.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setSize(${VW}, ${VH}, false);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(25, ${VW} / ${VH}, 0.5, 300);

const lights = new LightsRig(scene);
const ring = new TerrainRing();
scene.add(ring.group);

/** Spiel-Kamera (wie main.ts CAM_SETUP.game): dist 14, tilt, fov 25, lift 0.6. */
function setGameCam(x, z, tiltDeg) {
  const tilt = (tiltDeg * Math.PI) / 180;
  const dist = 14;
  const groundY = terrainHeight(x, z);
  camera.position.set(x, groundY + Math.sin(tilt) * dist, z - Math.cos(tilt) * dist);
  camera.fov = 25;
  camera.updateProjectionMatrix();
  camera.lookAt(x, groundY + 0.6, z);
  camera.updateMatrixWorld();
}

/** Nur rendern (Budget-Messung, ohne PNG-Kodierung). */
function renderAt(x, z, tiltDeg) {
  ring.update(x, z);
  const w = biomeWeights(x, z, WORLD_SEED);
  lights.update(x, z, ${T});
  lights.setBiome(w);
  setGameCam(x, z, tiltDeg);
  renderer.render(scene, camera);
  return Array.from(w);
}

/** Spieler an (x,z) setzen + PNG direkt nach dem Rendern im selben Task cappen
 *  (preserveDrawingBuffer=0 → toDataURL nur synchron nach render() gültig). */
function placeAt(x, z, tiltDeg) {
  const w = renderAt(x, z, tiltDeg);
  window.__lastPng = canvas.toDataURL("image/png");
  return w;
}

/** Reine Zonen-Kerne: Sweep über biomeWeights (Seed 1234). */
function sweepZones() {
  const out = { moor: null, heide: null, stein: null };
  const w = new Float32Array(3);
  for (let x = -1024; x < 1024; x += 4) {
    for (let z = -1024; z < 1024; z += 4) {
      biomeWeights(x, z, WORLD_SEED, w);
      let dom = 0, di = 0, sum = 0;
      for (let i = 0; i < 3; i++) { sum += w[i]; if (w[i] > dom) { dom = w[i]; di = i; } }
      if (sum < 0.99) continue;
      const name = ["moor", "heide", "stein"][di];
      if (!out[name] || dom > out[name].w) out[name] = { x, z, w: dom };
    }
  }
  return out;
}

const ZONES = sweepZones();

window.__probe = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  zones: ZONES,
  placeAt,
  renderAt,
  png: () => window.__lastPng,
  info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
};

window.__probeReady = true;
</script>
</body></html>`;

// ---------- Vite-Dev-Server (Middleware) + statischer HTTP-Host ---------------

const vite = await import("vite");
const viteServer = await vite.createServer({
  root: REPO,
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
  mkdirSync(`${REPO}/shots/abnahme`, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });

  await page.goto(`${base}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  // --- 1) Renderer-String (Pflicht) ---
  result.rendererString = await page.evaluate(() => window.__probe.rendererString);
  result.rendererValid = !!result.rendererString && !/swiftshader|llvmpipe|software/i.test(result.rendererString);
  if (!result.rendererValid) fails.push(`ungültiger/fehlender Renderer: ${result.rendererString}`);

  // --- 2) Budget: 60 FramesJS-Messung + Draw Calls/Dreiecke ---
  const zones = await page.evaluate(() => window.__probe.zones);
  const budget = await page.evaluate(() => {
    const w = window.__probe.zones.moor ?? { x: 0, z: 0 };
    window.__probe.renderAt(w.x, w.z, 50);
    const times = [];
    for (let i = 0; i < 60; i++) {
      const t0 = performance.now();
      window.__probe.renderAt(w.x, w.z, 50);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const info = window.__probe.info();
    return { jsAvgMs: times[Math.floor(times.length / 2)], ...info };
  });
  result.budgetIst = budget;
  if (budget.calls > BUDGET.drawCalls) fails.push(`Draw Calls ${budget.calls} > ${BUDGET.drawCalls}`);
  if (budget.triangles > BUDGET.triangles) fails.push(`Dreiecke ${budget.triangles} > ${BUDGET.triangles}`);
  if (budget.jsAvgMs > BUDGET.jsMs) fails.push(`JS-Frame ${budget.jsAvgMs.toFixed(2)} ms > ${BUDGET.jsMs} ms`);

  // --- 3) Zonen-Shots (Spiel-Kamera tilt 50°) + Horizont-Shot (tilt 22°, Moor) ---
  for (const name of ZONE_NAMES) {
    const z = zones[name];
    if (!z) { fails.push(`keine reine ${name}-Zone im Sweep gefunden (Seed 1234)`); continue; }
    const w = await page.evaluate(([zx, zz]) => window.__probe.placeAt(zx, zz, 50), [z.x, z.z]);
    const dom = ZONE_NAMES[w.indexOf(Math.max(...w))];
    result.zones.push({ name, x: z.x, z: z.z, domWeight: +z.w.toFixed(3), dominant: dom });
    if (dom !== name) fails.push(`${name}-Kern dominiert als ${dom} (w=${z.w.toFixed(3)})`);
    const png = await page.evaluate(() => window.__probe.png());
    for (const dir of [`${REPO}/shots/abnahme`, OUT]) {
      const p = `${dir}/biome-${name}.png`;
      writeFileSync(p, Buffer.from(png.split(",")[1], "base64"));
      result.shotFiles[p] = true;
    }
  }
  // Horizont-Shot: Moor-Kern, flache Kamera (22°) — Nebel-/Hintergrund-Tint sichtbar.
  if (zones.moor) {
    await page.evaluate(([zx, zz]) => window.__probe.placeAt(zx, zz, 22), [zones.moor.x, zones.moor.z]);
    const png = await page.evaluate(() => window.__probe.png());
    for (const dir of [`${REPO}/shots/abnahme`, OUT]) {
      const p = `${dir}/biome-fog-horizon.png`;
      writeFileSync(p, Buffer.from(png.split(",")[1], "base64"));
      result.shotFiles[p] = true;
    }
  }

  await browser.close();
} catch (e) {
  fails.push(`Skriptfehler: ${e}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

if (result.errors.length > 0) fails.push(`${result.errors.length} JS-Fehler: ${result.errors[0]}`);
result.passed = fails.length === 0;
result.fails = fails;
writeFileSync(`${OUT}/verify-biome-3d.json`, JSON.stringify(result, null, 2));
process.stdout.write(JSON.stringify({ passed: result.passed, fails, renderer: result.rendererString, budgetIst: result.budgetIst, zones: result.zones }, null, 1));
process.exitCode = result.passed ? 0 : 1;
