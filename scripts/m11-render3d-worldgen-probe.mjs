/**
 * scripts/m11-render3d-worldgen-probe.mjs — Lane m11-render3d-worldgen-bind (K5).
 *
 * Beleg: Proto-Terrain == Spiel-Welt. Rendert den TerrainRing (src/render3d/terrain.ts,
 * nach K2/K3 an den echten v2-Worldgen-Generator gebunden) headless über die echte
 * 3D-Pipeline: 3×3 Chunks (96×96 m, Seed 1234 == worldfield.ts), MeshToon-Licht,
 * Wasserfläche aus computeWaterMaskForChunks.
 *
 * Transport: Vite-Dev-Server im Middleware-Modus liefert /src/render3d/terrain.ts
 * als ES-Modul; die Probe-Seite wird via transformIndexHtml ausgeliefert — KEIN
 * eigener Build-Entry, main.ts bleibt unangetastet (Area-Regel der Lane).
 *
 * KEIN FPS-/Echtzeit-Messskript → OHNE flock laufen lassen (feste Screenshots +
 * Statistik, lastunabhängig):
 *   node scripts/m11-render3d-worldgen-probe.mjs
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-worldgen-bind/probe.json
 *           …/probe-overview.png, …/probe-shore.png
 * Abnahme-Bild (git): shots/abnahme/m11-render3d-worldgen-bind-overview.png
 */
import { createRequire } from "node:module";
import http from "node:http";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const OUT = resolve(
  arg("out", resolve(homedir(), "games/.evidence/m11-render3d-worldgen-bind")),
);
const VW = 960;
const VH = 540;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const result = {
  script: "scripts/m11-render3d-worldgen-probe.mjs",
  at: new Date().toISOString(),
  stage: "TerrainRing 3×3 Chunks (96×96 m), Seed 1234 == worldfield.ts, Toon-Licht",
  errors: [],
  shotFiles: {},
  rendererString: null,
  rendererValid: false,
  bitEquality: null,
  water: null,
  shots: {},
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
import { TerrainRing, terrainHeight, WORLD_SEED, CHUNK_SIZE, HEIGHT_GRID } from "/src/render3d/terrain.ts";
import { terrainHeight as genHeight, CELL_WATER } from "/src/worldgen/terrain.ts";
import { computeWaterMaskForChunks } from "/src/worldgen/water.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setSize(${VW}, ${VH}, false);
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06070c);
const camera = new THREE.PerspectiveCamera(30, ${VW} / ${VH}, 0.5, 400);

// Mond-Szene wie main.ts: kaltes Richtungslicht + Ambient (Toon braucht Licht).
const moon = new THREE.DirectionalLight(0xdfe8ff, 2.2);
moon.position.set(-40, 80, -20);
scene.add(moon);
scene.add(new THREE.AmbientLight(0x8fa3c8, 0.9));

// Der gebundene Ring: 3×3 Chunks um (48, 48) → Welt [0, 96)², wie WorldField.
const ring = new TerrainRing();
ring.update(48, 48);
scene.add(ring.group);

// Ufer-Punkt: erste Wasserzelle mit begehbarem Land-Nachbarn (deterministisch).
function findShore() {
  for (let z = 2; z < 94; z++) {
    for (let x = 2; x < 94; x++) {
      if (ring.cellAt(x + 0.5, z + 0.5) === CELL_WATER && ring.walkableAt(x - 1.5, z + 0.5)) {
        return { x: x - 2, z: z + 0.5 };
      }
    }
  }
  return { x: 48, z: 48 };
}
const shore = findShore();

function setCam(name) {
  if (name === "overview") {
    camera.position.set(48, 72, 152);
    camera.lookAt(48, 0, 48);
  } else {
    const h = terrainHeight(shore.x, shore.z);
    camera.position.set(shore.x - 9, h + 5.5, shore.z - 9);
    camera.lookAt(shore.x, h, shore.z);
  }
  camera.updateProjectionMatrix();
}
setCam("overview");

// In-page Bitgleichheits-Stichprobe: exportierte 2-Arg-Funktion vs. Generator.
let mismatches = 0;
for (let i = 0; i < 2000; i++) {
  const x = (i * 7.3) % 96;
  const z = (i * 11.7) % 96;
  if (terrainHeight(x, z) !== genHeight(x, z, WORLD_SEED)) mismatches++;
}

// Wasser-/Ufer-Statistik aus derselben Maske, die der Ring nutzt.
const mask = computeWaterMaskForChunks(0, 0, 3, 3, WORLD_SEED);
let waterCells = 0, walkCells = 0, blendBand = 0, shoreZero = 0;
for (let i = 0; i < mask.water.length; i++) {
  waterCells += mask.water[i];
  walkCells += mask.walkable[i];
  if (mask.waterBlend[i] > 0 && mask.waterBlend[i] < 1) blendBand++;
}
for (let y = 0; y < mask.height; y++) {
  for (let x = 0; x < mask.width; x++) {
    if (mask.shoreDistance[y * mask.width + x] === 0) shoreZero++;
  }
}

// Höhen-Raster 5 m (Beleg:/proto-Höhen stammen aus dem Generator).
const heights = [];
for (let z = 0; z < 96; z += 5) {
  const row = [];
  for (let x = 0; x < 96; x += 5) row.push(Number(terrainHeight(x, z).toFixed(3)));
  heights.push(row);
}

window.__probe = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  cellAt: (x, z) => ring.cellAt(x, z),
  walkableAt: (x, z) => ring.walkableAt(x, z),
  shore,
  setCam,
  camPos: () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z }),
  // Synchroner Einzelframe + Pixel-Readback über toDataURL (Compositor-unabhängig,
  // deterministic — page.screenshot lieferte hier einen veralteten Frame).
  renderOnce: () => {
    renderer.render(scene, camera);
    return canvas.toDataURL("image/png");
  },
};
window.__probeStats = {
  mismatches,
  waterCells,
  walkCells,
  blendBand,
  shoreZero,
  heights,
  maskBytes: mask.water.length,
  chunkSize: CHUNK_SIZE,
  heightGrid: HEIGHT_GRID,
  seed: WORLD_SEED,
};

let frames = 0;
function tick() {
  renderer.render(scene, camera);
  if (++frames < 60) requestAnimationFrame(tick);
  else window.__probeReady = true;
}
requestAnimationFrame(tick);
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

  const stats = await page.evaluate(() => window.__probeStats);
  result.bitEquality = {
    mismatches: stats.mismatches,
    seed: stats.seed,
    chunkSize: stats.chunkSize,
    heightGrid: stats.heightGrid,
    note: "terrainHeight(x,z) vs. worldgen terrainHeight(x,z,1234), 2000 Stichproben in-page",
  };
  result.water = {
    cells96x96: stats.maskBytes,
    waterCells: stats.waterCells,
    walkableCells: stats.walkCells,
    shoreBlendBandCells: stats.blendBand,
    shoreDistanceZeroCells: stats.shoreZero,
    shoreSample: stats.shore,
    heights5m: stats.heights,
  };

  for (const cam of ["overview", "game"]) {
    await page.evaluate((name) => window.__probe.setCam(name), cam);
    const camInfo = await page.evaluate((name) => ({ pos: window.__probe.camPos(), shore: window.__probe.shore, png: window.__probe.renderOnce() }), cam);
    const p = resolve(OUT, `probe-${cam === "overview" ? "overview" : "shore"}.png`);
    writeFileSync(p, Buffer.from(camInfo.png.split(",")[1], "base64"));
    result.shots[cam] = { pos: camInfo.pos, shore: camInfo.shore };
    result.shotFiles[cam] = p;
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
  result.bitEquality?.mismatches === 0 &&
  (result.water?.waterCells ?? 0) > 0 &&
  (result.water?.shoreBlendBandCells ?? 0) > 0;

writeFileSync(resolve(OUT, "probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ...result, water: { ...result.water, heights5m: "<20×20 siehe probe.json>" } }, null, 2));
process.exit(result.pass ? 0 : 1);
