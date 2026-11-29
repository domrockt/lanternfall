/**
 * scripts/m11-render3d-wateranim-probe.mjs — Lane m11-render3d-water-anim (K4/K5).
 *
 * Zeit-Animations-Probe für WaterSurface (src/render3d/water.ts):
 *  - 12 Festzeit-Frames (t = 0 … 2.75 s, Δt 0.25 s) bei FIXER Kamera →
 *    Pixel-Diff je Framepaar muss > 0 sein (Anim-Beweis, Abnahme-Kriterium).
 *  - Near-White-Korridor: Anteil Near-White-Pixel (r,g,b ≥ 240) je Frame —
 *    darf gegenüber der Vorher-Baseline nicht steigen.
 *  - Burst-FPS: 4-s-rAF-Loop mit laufender Zeit (Echtzeit-Animation) —
 *    Vergleich gegen Vorher-Baseline (Mess-Sperre: flock nur hierfür).
 *  - Determinismus: 2× frameAt(7.25) bitgleich.
 *
 * Belege nach ~/games/.evidence/m11-render3d-water-anim/ (nicht git). Läuft mit
 * cwd = Worktree-Wurzel (Vite-Root); für die Baseline-Messung mit cwd = Basis-
 * Worktree aufrufen. OUT überschreibbar: WATERANIM_PROBE_OUT.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const OUT = process.env.WATERANIM_PROBE_OUT
  ? resolve(process.env.WATERANIM_PROBE_OUT)
  : resolve(process.env.HOME, "games/.evidence/m11-render3d-water-anim");
const VW = 512;
const VH = 288;
const FRAMES = 12;
const DT = 0.25;
const BURST_MS = 4000;

const result = {
  lane: "m11-render3d-water-anim",
  cwd: process.cwd(),
  frames: FRAMES,
  dt: DT,
  errors: [],
  anim: [],
  nearWhite: [],
};

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style></head><body>
<script type="module">
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { LightsRig } from "/src/render3d/lights";
import { TerrainRing, terrainHeight, WORLD_SEED } from "/src/render3d/terrain.ts";
import { moonDirOf } from "/src/render3d/water";
import { CELL_WATER } from "/src/worldgen/terrain.ts";

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(1);
renderer.setSize(${VW}, ${VH});
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const glCanvas = renderer.domElement;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, ${VW} / ${VH}, 0.1, 400);
const lights = new LightsRig(scene);
scene.fog = new THREE.Fog(0x0a0e1a, 20, 200);

const ring = new TerrainRing();
ring.update(48, 48);
scene.add(ring.group);
const water = ring.water;
const fogCol = scene.fog ? scene.fog.color : null;
if (fogCol) water.uniforms.uFog.value.set(fogCol.r, fogCol.g, fogCol.b);

// Ufer-Kamera: Land im Osten, Blick über das Wasser Richtung Mond NW (wie water-probe).
function findShore() {
  for (let r = 18; r < 48; r++) {
    for (let a = 0; a < 24; a++) {
      const x = 48 + Math.cos((a / 24) * Math.PI * 2) * r;
      const z = 48 + Math.sin((a / 24) * Math.PI * 2) * r;
      if (ring.cellAt(x, z) === CELL_WATER && ring.walkableAt(x + 1.5, z)) return { x, z };
    }
  }
  return { x: 48, z: 48 };
}
const shore = findShore();
{
  const h = terrainHeight(shore.x + 9, shore.z + 4);
  camera.position.set(shore.x + 10, h + 5, shore.z + 4);
  camera.lookAt(shore.x - 2, 0, shore.z - 1);
  camera.updateProjectionMatrix();
}
const camRight = new THREE.Vector3();

// 2D-Kopie für Pixel-Messung (WebGL-Canvas ist nach toDataURL nicht lesbar genug).
const meas = document.createElement("canvas");
meas.width = ${VW}; meas.height = ${VH};
const mctx = meas.getContext("2d", { willReadFrequently: true });

function frameAt(t) {
  lights.update(shore.x + 2, shore.z, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
  water.setLights(moonDirOf(lights), lights.lantern.position);
  renderer.render(scene, camera);
  return glCanvas.toDataURL("image/png");
}

// Pixel-Diff gegen den VORHERIGEN Frame (Kamera fix ⇒ jede Differenz = Anim).
let prev = null;
function measure() {
  mctx.drawImage(glCanvas, 0, 0, ${VW}, ${VH});
  const d = mctx.getImageData(0, 0, ${VW}, ${VH}).data;
  let sum = 0, diffPx = 0, nearWhite = 0;
  const N = d.length / 4;
  for (let i = 0; i < N; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    if (r >= 240 && g >= 240 && b >= 240) nearWhite++;
    if (prev) {
      const dr = Math.abs(r - prev[i * 4]);
      const dg = Math.abs(g - prev[i * 4 + 1]);
      const db = Math.abs(b - prev[i * 4 + 2]);
      const m = dr + dg + db;
      sum += m;
      if (m > 12) diffPx++;
    }
  }
  prev = d.slice();
  return { diffMean: sum / N, diffPixels: diffPx, nearWhiteFrac: nearWhite / N };
}

// Festzeit-Frames: deterministisch, mit Diff je Schritt.
const framePngs = [];
let lastMeasure = null;
for (let k = 0; k < ${FRAMES}; k++) {
  frameAt(k * ${DT});
  const m = measure();
  lastMeasure = m;
  framePngs.push(glCanvas.toDataURL("image/png"));
  window.__anim = window.__anim || [];
  window.__anim.push(m);
}

// Determinismus: gleiche Zeit ⇒ bitgleich.
const pngA = frameAt(7.25);
const pngB = frameAt(7.25);

// Burst-FPS: Echtzeit-Loop mit wachsender Zeit (echte Animation, keine Festzeit).
const burst = await new Promise((res) => {
  const t0 = performance.now();
  let n = 0;
  function loop(now) {
    const t = (now - t0) / 1000;
    frameAt(t);
    n++;
    if (now - t0 < ${BURST_MS}) requestAnimationFrame(loop);
    else res({ fps: n / ((now - t0) / 1000), frames: n, seconds: (now - t0) / 1000 });
  }
  requestAnimationFrame(loop);
});

window.__probe = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  shore,
  anim: window.__anim,
  framePngs,
  determinismIdentical: pngA === pngB,
  burst,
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

  const probe = await page.evaluate(() => window.__probe);
  result.rendererString = probe.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${probe.rendererString}`);
  result.shore = probe.shore;
  result.anim = probe.anim;
  result.determinism = { method: "2× frameAt(7.25) in-page, bitgleich", identical: probe.determinismIdentical };
  result.burst = probe.burst;

  // Frames nach OUT (Beleg; GIF-Bau in K5 daraus).
  probe.framePngs.forEach((png, i) => {
    writeFileSync(resolve(OUT, `frame-${String(i).padStart(2, "0")}.png`), Buffer.from(png.split(",")[1], "base64"));
  });
  result.frameFiles = probe.framePngs.length;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

// Abnahme-Kriterien (K4/K5-Vertrag):
const anim = result.anim ?? [];
result.pass =
  result.errors.length === 0 &&
  result.rendererValid &&
  result.determinism.identical === true &&
  anim.length === FRAMES &&
  anim.slice(1).every((m) => m.diffPixels > 0) &&
  result.burst?.fps > 0;

writeFileSync(resolve(OUT, "probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
