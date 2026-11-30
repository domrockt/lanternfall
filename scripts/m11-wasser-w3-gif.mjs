/**
 * scripts/m11-wasser-w3-gif.mjs — Lane m11-render3d-wasser-w3-nachbesser.
 *
 * Abnahme-Pflicht (Watch-Item der w2-Lane): 1–2 s Bewegungs-GIF des Mondpfads
 * bei Kamerabfahrt als Flacker-Beleg — Determinismus beweist nur Statik, die
 * harten weißen Dashes sind ein Flacker-Kandidat bei Kamerabewegung.
 *
 * Ablauf: gleiche Szene wie der w2-Probe (TerrainRing + Wasser + LightsRig,
 * shore-Kamera), Kamera fährt ~2 m auf die Wasserfläche zu, uTime läuft real
 * (Dash-Drift + Glint-Schimmer). Frames nach ~/tmp/m11-render3d-wasser-w3-nachbesser/,
 * GIF nach ~/games/.evidence/m11-render3d-wasser-w3-nachbesser/mondpfad-fahrt.gif.
 * KEIN FPS-Skript → OHNE flock.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
function arg(name, fallback) {
  for (let i = 0; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a === `--${name}`) return process.argv[i + 1] ?? fallback;
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3);
  }
  return fallback;
}
const FRAMES = Number(arg("frames", 24));
const FPS = Number(arg("fps", 12));
const TMP = resolve(homedir(), "tmp/m11-render3d-wasser-w3-nachbesser");
const OUT = resolve(homedir(), "games/.evidence/m11-render3d-wasser-w3-nachbesser");
const VW = 960, VH = 540;
const T0 = 7.25;
const DOLLY = 2.0; // m Kamerabfahrt über den Clip

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#06070c;overflow:hidden}canvas{display:block}</style></head>
<body>
<script type="module">
import * as THREE from "three";
import { TerrainRing, terrainHeight, WORLD_SEED } from "/src/render3d/terrain.ts";
import { LightsRig } from "/src/render3d/lights.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setSize(${VW}, ${VH}, false);
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, ${VW} / ${VH}, 0.5, 400);
const lights = new LightsRig(scene);
lights.update(48, 48, ${T0});
scene.fog = new THREE.Fog(0x17202e, 30, 200);
const ring = new TerrainRing();
ring.update(48, 48);
scene.add(ring.group);
const water = ring.water;
const fogCol = scene.fog.color;
water.uniforms.uFog.value.set(fogCol.r, fogCol.g, fogCol.b);
if (water.setDayNight) water.setDayNight(300);

// Ufer-Punkt mit Wasser im Westen (Kamera auf Land im Osten) — wie w2-Probe.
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
const h = terrainHeight(shore.x + 9, shore.z + 4);
const start = new THREE.Vector3(shore.x + 10, h + 5, shore.z + 4);
const target = new THREE.Vector3(shore.x - 2, 0, shore.z - 1);
const dir = target.clone().sub(start).normalize();
const DOLLY = 2.0; // m Kamerabfahrt über den Clip
camera.position.copy(start);
camera.lookAt(target);
camera.updateProjectionMatrix();

let t = ${T0};
function frame() {
  lights.update(shore.x + 16, shore.z + 10, t);
  camera.updateMatrixWorld();
  const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
  water.setLights(
    lights.moon.position.clone().sub(lights.moon.target.position).normalize(),
    lights.lantern.position);
  renderer.render(scene, camera);
}
window.__shot = (i, advance) => {
  camera.position.copy(start).addScaledVector(dir, (i / (${FRAMES} - 1)) * ${DOLLY});
  camera.lookAt(target);
  t = ${T0} + advance;
  frame();
  return canvas.toDataURL("image/png");
};
window.__probeReady = true;
</script></body></html>`;

const vite = await import("vite");
const viteServer = await vite.createServer({
  root: process.cwd(), logLevel: "error", server: { middlewareMode: true, hmr: false },
});
const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith("/__probe")) {
    viteServer.transformIndexHtml("/__probe", PAGE).then((html) => {
      res.setHeader("content-type", "text/html; charset=utf-8");
      res.end(html);
    }).catch((e) => { res.statusCode = 500; res.end(String(e)); });
    return;
  }
  viteServer.middlewares(req, res, () => { res.statusCode = 404; res.end(); });
});

await new Promise((res) => server.listen(0, "127.0.0.1", res));
const port = server.address().port;
const pw = await (function load() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
})();
mkdirSync(TMP, { recursive: true });
mkdirSync(OUT, { recursive: true });
const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
const page = await browser.newPage({ viewport: { width: VW, height: VH } });
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
await page.goto(`http://127.0.0.1:${port}/__probe`, { waitUntil: "load" });
await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

const dt = 1 / FPS;
for (let i = 0; i < FRAMES; i++) {
  const png = await page.evaluate(({ i, dt }) => window.__shot(i, i * dt), { i, dt });
  writeFileSync(resolve(TMP, `gif-${String(i).padStart(2, "0")}.png`), Buffer.from(png.split(",")[1], "base64"));
}
const gl = await page.evaluate(() => {
  const c = document.querySelector("canvas");
  const r = c.getContext("webgl2") || c.getContext("webgl");
  const e = r ? r.getExtension("WEBGL_debug_renderer_info") : null;
  return e ? String(r.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
});
await browser.close();
server.close();
viteServer.close().catch?.(() => {});
console.log(JSON.stringify({ frames: FRAMES, fps: FPS, rendererString: gl, valid: !/swiftshader|llvmpipe|software/i.test(gl), errors }));
process.exit(errors.length ? 1 : 0);
