/**
 * scripts/m11-boden-stempel-dichte-probe.mjs — Lane m11-render3d-boden-stempel-dichte.
 *
 * K0/K4: misst in EINEM Lauf, ob der flache Decal-Teppich als lesbare Struktur
 * wirkt (Dom 2026-11-29 17:05Z Punkt 3). Methode wie
 * scripts/m11-nahband-decals-probe.mjs (vite-Middleware + Mini-Szene aus den
 * ECHTEN Renderer-Modulen LightsRig + WorldField + DetailLayer, Kamera-Mathe
 * 1:1 aus main.ts, Festzeit-Frames):
 *   - Instanzen je Art weltweit (`detailInventory`) + im Nahband (r = 20 m).
 *   - compareAE: dieselbe Boden-Kamera einmal MIT und einmal OHNE die FLACHE
 *     Detail-Ebene (uFlat = 1) — Pixel + Prozent. (Die Vorlane hat versehentlich
 *     die AUFRECHTE Ebene ausgeblendet; hier wird die flache Decal-Ebene
 *     gemessen, wie im Briefing K4 gefordert.)
 *   - mittlere projizierte Kantenlänge je Art in Bild-px (Instanzen im
 *     Kamera-Frustum, dist < 25 m): max(projizierte Breite, projizierte Höhe).
 *   - Draw-Calls/Dreiecke, Frame-Zeit min/max/p95 über 120 Festzeit-Renders.
 *   - Standbilder 640x360 + 1280x720 (game-Kamera dist 14) + 4x-Nearest-Crop.
 *   - Determinismus: 2x derselbe Tick -> bitgleich; 0 JS-Fehler.
 *
 * FPS/Min-Frame-Zeit sind eine Echtzeit-Messung -> unter der Mess-Sperre:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-boden-stempel-dichte-probe.mjs --label before
 *
 * Aufruf:
 *   node scripts/m11-boden-stempel-dichte-probe.mjs [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-boden-stempel-dichte]
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import http from "node:http";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-boden-stempel-dichte")));
const VW = 640;
const VH = 360;
const VW_BIG = 1280;
const VH_BIG = 720;
const FRAMES = 120;

const result = {
  script: "scripts/m11-boden-stempel-dichte-probe.mjs",
  lane: "m11-render3d-boden-stempel-dichte",
  label: LABEL,
  at: new Date().toISOString(),
  errors: [],
  rendererString: null,
  rendererValid: false,
  counts: null,
  total: null,
  nearband: null,
  flatDecalAE: null,
  edgePx: null,
  budget: null,
  fps: null,
  determinism: null,
  shots: {},
  pass: false,
};

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style></head><body>
<script type="module">
import * as THREE from "three";
import { LightsRig } from "/src/render3d/lights";
import { WorldField, findWalkableAnchor, heightNearest } from "/src/render3d/worldfield";
import {
  DetailLayer, detailInventory, countDetailsByKindNear, detailDisplaySize, NEARBAND_R,
} from "/src/render3d/details";
import { MOOR_DETAILS } from "/assets/world/detail-set";

const VW = ${VW}, VH = ${VH}, VW_BIG = ${VW_BIG}, VH_BIG = ${VH_BIG};

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(VW, VH);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const glCanvas = renderer.domElement;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(25, VW / VH, 0.5, 300);
const lights = new LightsRig(scene);
const world = new WorldField(null);
scene.add(world.group);
const details = new DetailLayer();
scene.add(details.group);

const anchor = findWalkableAnchor();
const inventory = detailInventory();
const focus = { x: anchor.x, z: anchor.z };

function playerCam(px, pz, dist, tiltDeg, fov, lift, vh) {
  const tilt = (tiltDeg * Math.PI) / 180;
  const texel = (2 * dist * Math.tan((fov * Math.PI) / 360)) / vh;
  const sx = Math.round(px / texel) * texel;
  const sz = Math.round(pz / texel) * texel;
  camera.position.set(sx, heightNearest(sx, sz) + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, heightNearest(sx, sz) + lift, sz);
}
function camGame(vh) {
  playerCam(anchor.x, anchor.z, 14, 50, 25, 0.6, vh);
  focus.x = anchor.x; focus.z = anchor.z;
}
function camBoden(vh) {
  playerCam(anchor.x, anchor.z + 2.5, 9, 62, 30, 0.15, vh);
  focus.x = anchor.x; focus.z = anchor.z + 2.5;
}

const camRight = new THREE.Vector3();
function frameAt(t) {
  lights.update(focus.x, focus.z, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  world.update(camera.position, lights.lantern.position, t);
  details.update(camera.position, camRight, t);
  renderer.render(scene, camera);
  return glCanvas.toDataURL("image/png");
}

function crop4(dataUrl, x0, y0, w, h) {
  return new Promise((res) => {
    const img = new Image();
    img.src = dataUrl;
    img.decode().then(() => {
      const c = document.createElement("canvas");
      c.width = w * 4; c.height = h * 4;
      const ctx = c.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, x0, y0, w, h, 0, 0, w * 4, h * 4);
      res(c.toDataURL("image/png"));
    });
  });
}

/** Pixel-Diff zweier DataURLs im Browser (Canvas, kein ImageMagick nötig). */
function pixelDiff(a, b) {
  return new Promise((res) => {
    const ia = new Image(), ib = new Image();
    ia.src = a; ib.src = b;
    Promise.all([ia.decode(), ib.decode()]).then(() => {
      const c = document.createElement("canvas");
      c.width = ia.width; c.height = ia.height;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(ia, 0, 0);
      const da = ctx.getImageData(0, 0, c.width, c.height).data;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(ib, 0, 0);
      const db = ctx.getImageData(0, 0, c.width, c.height).data;
      let changed = 0;
      let sumDelta = 0;
      for (let i = 0; i < da.length; i += 4) {
        const d = Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]);
        if (d > 0) changed++;
        sumDelta += d;
      }
      const px = c.width * c.height;
      res({ changedPx: changed, totalPx: px, percent: +((100 * changed) / px).toFixed(3), meanDelta: +(sumDelta / px).toFixed(3) });
    });
  });
}

/** Flache Detail-Meshes (uFlat = 1) ein-/ausblenden. */
function flatMeshes() {
  return details.group.children.filter((m) => {
    const u = m.material && m.material.uniforms && m.material.uniforms.uFlat;
    return u && u.value === 1;
  });
}

/** Mittlere projizierte Kantenlänge je Art (Bild-px) in der aktuellen Kamera. */
function edgeLengthsByKind() {
  const recipes = new Map(MOOR_DETAILS.details.map((r) => [r.id, r]));
  const proj = new THREE.Vector3();
  const inView = (v) => {
    proj.copy(v).project(camera);
    return Math.abs(proj.x) <= 1 && Math.abs(proj.y) <= 1 && proj.z > -1 && proj.z < 1;
  };
  const toPx = (v) => {
    proj.copy(v).project(camera);
    return [((proj.x + 1) / 2) * renderer.domElement.width, ((1 - proj.y) / 2) * renderer.domElement.height];
  };
  const acc = {};
  for (const d of inventory) {
    if (d.sprite === 4 || d.recipeId === "detail_reed") continue; // additive/reed nicht Teil der flachen Decal-Masse
    const r = recipes.get(d.recipeId);
    if (!r) continue;
    const dx = d.x - camera.position.x, dz = d.y - camera.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 25) continue;
    const base = new THREE.Vector3(d.x, heightNearest(d.x, d.y), d.y);
    if (!inView(base)) continue;
    const [wM, hM] = detailDisplaySize(r.id, r.sizeM, d.scale);
    let wPx, hPx;
    if (r.upright) {
      const right = eliminate(camera);
      const p0 = toPx(base.clone().addScaledVector(right, -wM / 2));
      const p1 = toPx(base.clone().addScaledVector(right, wM / 2));
      const p2 = toPx(base.clone().add(new THREE.Vector3(0, hM, 0)));
      wPx = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      hPx = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]);
    } else {
      // FLACH: der Shader (details.ts Flat-Zweig) nutzt NUR iPos.w — der
      // Fußabdruck ist Breite x Breite (hM wird nicht gerendert).
      const rot = (d.rotDeg * Math.PI) / 180;
      const t = new THREE.Vector3(Math.cos(rot), 0, Math.sin(rot));
      const b = new THREE.Vector3(-Math.sin(rot), 0, Math.cos(rot));
      const c0 = base.clone().addScaledVector(t, -wM / 2).addScaledVector(b, -wM / 2);
      const c1 = base.clone().addScaledVector(t, wM / 2).addScaledVector(b, -wM / 2);
      const c2 = base.clone().addScaledVector(t, -wM / 2).addScaledVector(b, wM / 2);
      const q0 = toPx(c0), q1 = toPx(c1), q2 = toPx(c2);
      wPx = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]);
      hPx = Math.hypot(q2[0] - q0[0], q2[1] - q0[1]); // == wPx (Quadrat)
    }
    if (!Number.isFinite(wPx) || !Number.isFinite(hPx)) continue;
    const a = (acc[d.recipeId] ??= { n: 0, sumEdge: 0, sumMin: 0 });
    a.n++;
    a.sumEdge += Math.max(wPx, hPx);
    a.sumMin += Math.min(wPx, hPx);
  }
  const out = {};
  for (const [id, a] of Object.entries(acc)) {
    out[id] = { n: a.n, meanEdgePx: +(a.sumEdge / a.n).toFixed(2), meanShortPx: +(a.sumMin / a.n).toFixed(2) };
  }
  return out;
}
function eliminate(cam) {
  const v = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
  v.y = 0;
  return v.normalize();
}

window.__probeRun = async () => {
  const shots = {};
  function shot(camFn, vw, vh, tag) {
    renderer.setSize(vw, vh);
    camera.aspect = vw / vh;
    camFn(vh);
    const url = frameAt(7.25);
    shots[tag] = url;
    return url;
  }
  function budget(camFn, vw, vh) {
    renderer.setSize(vw, vh);
    camera.aspect = vw / vh;
    camFn(vh);
    frameAt(7.25);
    renderer.render(scene, camera);
    const info = renderer.info.render;
    const calls = info.calls;
    const triangles = info.triangles;
    const gl = renderer.getContext();
    const times = [];
    for (let i = 0; i < ${FRAMES}; i++) {
      const t0 = performance.now();
      lights.update(focus.x, focus.z, 7.25);
      camera.updateMatrixWorld();
      camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      world.update(camera.position, lights.lantern.position, 7.25);
      details.update(camera.position, camRight, 7.25);
      renderer.render(scene, camera);
      gl.finish();
      times.push(performance.now() - t0);
    }
    const sorted = [...times].sort((a, b) => a - b);
    const maxMs = sorted[sorted.length - 1];
    return {
      calls,
      triangles,
      frames: times.length,
      minMs: +sorted[0].toFixed(3),
      meanMs: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(3),
      p50Ms: +sorted[Math.floor(sorted.length / 2)].toFixed(3),
      p95Ms: +sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)].toFixed(3),
      maxMs: +maxMs.toFixed(3),
      fpsMin: +(1000 / maxMs).toFixed(1),
      fpsP95: +(1000 / sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)]).toFixed(1),
    };
  }

  // --- Standbilder + Kantenlängen an der Spiel-Kamera -----------------------
  const game640 = shot(camGame, VW, VH, "game640");
  const edges640 = edgeLengthsByKind();
  shot(camBoden, VW, VH, "boden640");
  const bodenCrop = await crop4(shots.boden640, 60, 120, 520, 220);

  // compareAE der FLACHEN Decal-Ebene (Boden-Kamera, 640x360).
  const flat = flatMeshes();
  if (flat.length === 0) throw new Error("compareAE: keine flache Detail-Ebene (uFlat=1) gefunden");
  const fullBoden = shots.boden640;
  for (const m of flat) m.visible = false;
  const ohneFlach640 = shot(camBoden, VW, VH, "bodenOhneFlach");
  for (const m of flat) m.visible = true;
  const ae640 = await pixelDiff(fullBoden, ohneFlach640);

  // Dasselbe bei 1280x720 (Boden- und Spiel-Kamera).
  const game1280 = shot(camGame, VW_BIG, VH_BIG, "game1280");
  const boden1280 = shot(camBoden, VW_BIG, VH_BIG, "boden1280");
  for (const m of flat) m.visible = false;
  const ohneFlach1280 = shot(camBoden, VW_BIG, VH_BIG, "bodenOhneFlach1280");
  for (const m of flat) m.visible = true;
  const ae1280 = await pixelDiff(boden1280, ohneFlach1280);

  // Echte Frame-Rate im rAF-Loop (500-ms-Buckets, 3 s): fpsMin ist das Tor
  // (>= 55). Kein gl.finish-Tight-Loop — der misst nur CPU-Submit-Zeit.
  async function realFps(camFn, vw, vh, seconds = 3) {
    renderer.setSize(vw, vh);
    camera.aspect = vw / vh;
    camFn(vh);
    const renderOnly = () => { // wie frameAt, aber ohne PNG-Encode (der kostet 20-40 ms/Frame)
      lights.update(focus.x, focus.z, 7.25);
      camera.updateMatrixWorld();
      camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      world.update(camera.position, lights.lantern.position, 7.25);
      details.update(camera.position, camRight, 7.25);
      renderer.render(scene, camera);
    };
    for (let i = 0; i < 10; i++) renderOnly(); // Warmup (Shader/Textur-Upload)
    const buckets = [];
    let frames = 0;
    const start = performance.now();
    let t0 = start;
    while (performance.now() - start < seconds * 1000) {
      await new Promise((res) => requestAnimationFrame(() => { renderOnly(); res(); }));
      frames++;
      const el = performance.now() - t0;
      if (el >= 500) { buckets.push((frames * 1000) / el); frames = 0; t0 = performance.now(); }
    }
    const min = Math.min(...buckets);
    return { buckets: buckets.map((b) => +b.toFixed(1)), fpsMin: +min.toFixed(1), fpsMean: +(buckets.reduce((a, b) => a + b, 0) / buckets.length).toFixed(1) };
  }
  const fps640 = await realFps(camGame, VW, VH);
  const fps1280 = await realFps(camGame, VW_BIG, VH_BIG);

  const budget640 = budget(camGame, VW, VH);
  const budget1280 = budget(camGame, VW_BIG, VH_BIG);

  camGame(VH);
  const near = countDetailsByKindNear(inventory, focus.x, focus.z, NEARBAND_R);

  const detA = (() => { renderer.setSize(VW, VH); camera.aspect = VW / VH; camGame(VH); return frameAt(7.25); })();
  const detB = (() => { renderer.setSize(VW, VH); camera.aspect = VW / VH; camGame(VH); return frameAt(7.25); })();

  return {
    shots: { ...shots, bodenCrop4x: bodenCrop, game1280, boden1280, ohneFlach1280 },
    counts: details.countsByKind,
    total: details.count,
    nearband: { radiusM: NEARBAND_R, center: { x: focus.x, z: focus.z }, counts: near },
    flatDecalAE: { "640x360": ae640, "1280x720": ae1280 },
    edgePx: { "640x360": edges640 },
    budget: { "640x360": budget640, "1280x720": budget1280 },
    fpsLoop: { "640x360": fps640, "1280x720": fps1280 },
    anchor,
    determinism: { same: detA === detB, method: "2x frameAt(7.25) game-Kamera, PNG-DataURL-Vergleich" },
    rendererString: (() => {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    })(),
  };
};
window.__probeReady = true;
</script>
</body></html>`;

const port = 5700 + Math.floor(Math.random() * 300);
let viteServer = null;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/__probe`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("vite-Server nicht bereit");
}

let browser = null;
try {
  const vite = await import("vite");
  viteServer = await vite.createServer({
    root: process.cwd(),
    logLevel: "error",
    server: { middlewareMode: true, hmr: false },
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
  await new Promise((res) => server.listen(port, "127.0.0.1", res));
  await waitReady();

  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => {
    if (/WebSocket/.test(String(e))) return; // HMR-Rauschen des Probe-Servers
    result.errors.push(`pageerror: ${e}`);
  });
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    if (/WebSocket|vite\] failed|Failed to send error to Vite/.test(m.text())) return; // HMR-Rauschen des Probe-Servers
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`http://127.0.0.1:${port}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  const probe = await page.evaluate(() => window.__probeRun());
  result.counts = probe.counts;
  result.total = probe.total;
  result.nearband = probe.nearband;
  result.flatDecalAE = probe.flatDecalAE;
  result.edgePx = probe.edgePx;
  result.budget = probe.budget;
  result.anchor = probe.anchor;
  result.determinism = probe.determinism;
  result.rendererString = probe.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${probe.rendererString}`);
  result.fps = { "640x360": probe.fpsLoop["640x360"].fpsMin, "1280x720": probe.fpsLoop["1280x720"].fpsMin };
  result.fpsLoop = probe.fpsLoop;

  const shots = {
    "game-640x360": probe.shots.game640,
    "boden-640x360": probe.shots.boden640,
    "boden-ohne-flach-640x360": probe.shots.bodenOhneFlach,
    "game-1280x720": probe.shots.game1280,
    "boden-1280x720": probe.shots.boden1280,
    "boden-ohne-flach-1280x720": probe.shots.ohneFlach1280,
    "boden-crop4x": probe.shots.bodenCrop4x,
  };
  for (const [name, url] of Object.entries(shots)) {
    const p = resolve(OUT, `stempel-dichte-${LABEL}-${name}.png`);
    writeFileSync(p, Buffer.from(url.split(",")[1], "base64"));
    result.shots[name] = p;
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  if (viteServer) await viteServer.close().catch(() => {});
}

function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const aeMin = result.flatDecalAE?.["640x360"]?.changedPx ?? 0;
const fpsMin = result.fps?.["640x360"] ?? 0;
result.gates = {
  errors0: result.errors.length === 0,
  rendererValid: result.rendererValid,
  counts: result.counts !== null,
  nearband: result.nearband !== null,
  determinism: result.determinism?.same === true,
  aePositive: aeMin > 0,
  fpsMin55: fpsMin >= 55,
  edges: !!result.edgePx?.["640x360"] && Object.keys(result.edgePx["640x360"]).length > 0,
};
result.pass = Object.values(result.gates).every(Boolean);

writeFileSync(resolve(OUT, `stempel-dichte-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
