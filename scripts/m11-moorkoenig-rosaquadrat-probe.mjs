#!/usr/bin/env node
/**
 * m11-moorkoenig-rosaquadrat-probe.mjs — Lane m11-assets-moorkoenig-rosaquadrat.
 *
 * K1/K3-Beleg: Nah-Shot (Closeup, Glow-an, gleiche Kamera-Pose wie die
 * procanim-Lane) + in-page Raycast durch die "rosa Quadrat"-ROI zwischen den
 * Beinen (faceIndex/UV/Textur-RGB des ersten Treffers) + screenRect der
 * Silhouette. Baut die Szene aus denselben exports wie bootMoorQueenPropProbe
 * (bosses.ts wird NICHT geändert — main.ts/Lane-Fremd-Claim respektiert).
 *
 * Aufruf: node scripts/m11-moorkoenig-rosaquadrat-probe.mjs [vorher|nachher]
 * Outputs:
 *   shots/abnahme/m11-moorkoenig-rosaquadrat-<tag>.png        (Abnahme-Shot)
 *   ~/games/.evidence/m11-assets-moorkoenig-rosaquadrat/probe-<tag>.json
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);
const TAG = process.argv[2] === "nachher" ? "nachher" : "vorher";

const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-assets-moorkoenig-rosaquadrat");
const SHOTS = resolve(REPO, "shots/abnahme");
const PORT = 5580 + Math.floor(Math.random() * 40);

/** ROI des rosa Quadrats (Closeup 1280x720, Vorher-Analyse K1). */
const ROI = process.env.RQ_ROI
  ? JSON.parse(process.env.RQ_ROI)
  : { x0: 622, x1: 650, y0: 382, y1: 430, step: 2 };

const log = (m) => console.log(`[m11-moorkoenig-rosaquadrat] ${m}`);

const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import * as THREE from "/node_modules/three/build/three.module.js";
import { loadMoorQueenProp, MoorQueenPropLayer, MOOR_QUEEN_PROP_HEIGHT_M, moorQueenPose, MOOR_QUEEN_PROP_URL }
  from "/src/render3d/bosses.ts";
import { WorldField, findWalkableAnchor, heightNearest } from "/src/render3d/worldfield.ts";
import { LightsRig } from "/src/render3d/lights.ts";
import { applyPropsNightAmbient } from "/src/render3d/props.ts";

const canvas = document.createElement("canvas");
canvas.style.width = "1280px"; canvas.style.height = "720px";
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(1280, 720, false);
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(25, 1280 / 720, 0.5, 300);
const anchor = findWalkableAnchor();
const lights = new LightsRig(scene);
const world = new WorldField(null);
scene.add(world.group);

let layer = null, mesh = null, source = "v1-sprite", poseTick = 0;
const ready = loadMoorQueenProp().then((asset) => {
  layer = new MoorQueenPropLayer(asset, scene);
  mesh = layer.body.children.find((c) => c.isMesh);
  source = "prop";
  return { source, fallback: false, heightM: MOOR_QUEEN_PROP_HEIGHT_M };
}).catch((e) => ({ source: "v1-sprite", fallback: true, error: String(e) }));

function tick(now) {
  lights.update(anchor.x, anchor.z, now / 1000);
  if (layer) layer.update(anchor.x, anchor.z, poseTick);
  const h = MOOR_QUEEN_PROP_HEIGHT_M;
  camera.position.set(anchor.x + h * 1.5, heightNearest(anchor.x, anchor.z) + h * 1.25, anchor.z + h * 2.05);
  camera.lookAt(anchor.x, heightNearest(anchor.x, anchor.z) + h * 0.58, anchor.z);
  renderer.render(scene, camera);
  window.requestAnimationFrame(tick);
}
window.requestAnimationFrame(tick);

// Textur-Pixel-Sampler (GLB-JPEG, flipY=false -> y_px = v*h)
let texCanvas = null;
function texRGB(u, v) {
  if (!mesh) return null;
  const map = mesh.material.map;
  if (!map) return null;
  if (!texCanvas) {
    texCanvas = document.createElement("canvas");
    texCanvas.width = map.image.width; texCanvas.height = map.image.height;
    texCanvas.getContext("2d").drawImage(map.image, 0, 0);
  }
  const x = Math.min(map.image.width - 1, Math.max(0, Math.round(u * map.image.width)));
  const y = Math.min(map.image.height - 1, Math.max(0, Math.round(v * map.image.height)));
  const d = texCanvas.getContext("2d").getImageData(x, y, 1, 1).data;
  return [d[0], d[1], d[2]];
}

const rc = new THREE.Raycaster();
function screenToWorld(px, py) {
  const ndc = new THREE.Vector2((px / 1280) * 2 - 1, -(py / 720) * 2 + 1);
  rc.setFromCamera(ndc, camera);
  return rc;
}
window.__rq = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  ready: () => ready,
  setPoseTick: (t) => { poseTick = t; },
  raycastROI: (x0, x1, y0, y1, step) => {
    const out = [];
    for (let py = y0; py <= y1; py += step) {
      for (let px = x0; px <= x1; px += step) {
        screenToWorld(px, py);
        if (!mesh) continue;
        const hits = rc.intersectObject(mesh, false);
        if (hits.length === 0) { out.push({ px, py, hit: false }); continue; }
        const h = hits[0];
        const uv = h.uv ? { u: h.uv.x, v: h.uv.y } : null;
        out.push({ px, py, hit: true, faceIndex: h.faceIndex, dist: h.distance,
                   point: [h.point.x, h.point.y, h.point.z],
                   uv, texRGB: uv ? texRGB(uv.u, uv.v) : null });
      }
    }
    return out;
  },
  screenRect: () => {
    if (!layer) return null;
    const box = new THREE.Box3().setFromObject(layer.pivot);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const c = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      c.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      c.project(camera);
      x0 = Math.min(x0, (c.x * 0.5 + 0.5) * 1280); x1 = Math.max(x1, (c.x * 0.5 + 0.5) * 1280);
      y0 = Math.min(y0, (-c.y * 0.5 + 0.5) * 720); y1 = Math.max(y1, (-c.y * 0.5 + 0.5) * 720);
    }
    return { x0, y0, x1, y1, heightPx: y1 - y0, heightFrac: (y1 - y0) / 720 };
  },
};
</script></body></html>`;

const result = {
  script: "scripts/m11-moorkoenig-rosaquadrat-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  shot: null,
  roi: null,
  screenRect: null,
  pass: false,
};

function waitForVite() {
  return new Promise((res, rej) => {
    let n = 0;
    const iv = setInterval(async () => {
      n++;
      if (n > 150) { clearInterval(iv); rej(new Error("vite devserver nicht bereit")); }
      try { const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/bosses.ts`); if (r.ok) { clearInterval(iv); res(); } } catch { /* wartet */ }
    }, 250);
  });
}

const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
  cwd: REPO, stdio: ["ignore", "ignore", "inherit"],
});
let browser = null;
try {
  await waitForVite();
  log(`vite auf :${PORT}`);
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const pw = await (async () => { try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); } })();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route("**/rq-probe.html", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") result.errors.push(`${m.type()}: ${m.text()}`); });
  await page.goto(`http://127.0.0.1:${PORT}/rq-probe.html`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__rq, null, { timeout: 60000 });
  const pr = await page.evaluate(() => window.__rq.ready());
  log(`Prop: ${JSON.stringify(pr)}`);
  if (pr.source !== "prop") throw new Error(`FALLBACK aktiv: ${JSON.stringify(pr)}`);
  result.rendererString = await page.evaluate(() => window.__rq.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString) && result.rendererString !== "unknown";
  log(`Renderer: ${result.rendererString}`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

  // Ruhelage (Tick 0) — gleiche Pose wie der procanim-phase-0-Shot
  await page.evaluate(() => window.__rq.setPoseTick(0));
  await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
  const shotPath = join(SHOTS, `m11-moorkoenig-rosaquadrat-${TAG}.png`);
  await page.screenshot({ path: shotPath });
  result.shot = shotPath;
  result.screenRect = await page.evaluate(() => window.__rq.screenRect());
  log(`Shot ${TAG} → ${shotPath} screenRect=${JSON.stringify(result.screenRect)}`);

  // Raycast durch die Quadrat-ROI
  const roi = await page.evaluate((r) => window.__rq.raycastROI(r.x0, r.x1, r.y0, r.y1, r.step), ROI);
  result.roi = { ...ROI, hits: roi.filter((h) => h.hit).length, total: roi.length };
  // Aggregation: faceIndex -> votes + representative uv/texRGB
  const byFace = new Map();
  for (const h of roi) {
    if (!h.hit) continue;
    const e = byFace.get(h.faceIndex) ?? { faceIndex: h.faceIndex, votes: 0, uv: h.uv, texRGB: h.texRGB, point: h.point };
    e.votes++;
    byFace.set(h.faceIndex, e);
  }
  result.roi.faces = [...byFace.values()].sort((a, b) => b.votes - a.votes).slice(0, 12);
  log(`ROI-Treffer: ${result.roi.hits}/${result.roi.total}, Top-Faces: ${result.roi.faces.slice(0, 5).map((f) => f.faceIndex).join(",")}`);

  result.pass = result.errors.length === 0 && result.rendererValid && result.roi.hits > 0;
  writeFileSync(join(EVIDENCE, `probe-${TAG}.json`), JSON.stringify(result, null, 2) + "\n");
  if (!result.pass) { log(`FAIL (errors: ${result.errors.join("; ") || "keine"})`); process.exitCode = 1; }
  else log("PASS");
} catch (e) {
  result.errors.push(String(e?.message ?? e));
  writeFileSync(join(EVIDENCE, `probe-${TAG}.json`), JSON.stringify(result, null, 2) + "\n");
  log(`FAIL: ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  vite.kill("SIGTERM");
}
