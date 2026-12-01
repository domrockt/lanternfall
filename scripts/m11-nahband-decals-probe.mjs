/**
 * scripts/m11-nahband-decals-probe.mjs — Lane m11-render3d-nahband-decals.
 *
 * K0 (Inventur) + K3 (Vorher/Nachher-Messung) der Detail-Instanz-Ebene im
 * Nahband. Doms Bodendetail-Wunsch 2026-11-29 17:05Z Punkt 3 (Risse, nasse
 * Pfützen, Fußrinnen, Moos-Inseln mit Rand, Wurzeln, Kiesel, Laub/Halme als
 * Decals) betrifft hier NUR den Anteil, der nicht in der Bodentextur liegt:
 * die Instanzen aus `src/render3d/details.ts` (DetailLayer).
 *
 * Methode wie scripts/m11-render3d-ambientlife-probe.mjs (vite-Middleware +
 * Mini-Szene aus den ECHTEN Renderer-Modulen LightsRig + WorldField +
 * DetailLayer, Kamera-Mathematik 1:1 aus main.ts CAM_SETUP, Festzeit-Frames):
 *   - Inventur je Art weltweit (`DetailLayer.countsByKind`) und im Nahband
 *     (`countDetailsByKindNear`, Radius 20 m um den Blickpunkt) — K0.
 *   - Standbilder 640x360 und 1280x720 (game = Spiel-Kamera dist 14,
 *     boden = flacherer Nahband-Blick dist 9) + 4x-Nearest-Crop des Nahbands.
 *   - Budget: Draw-Calls/Frame (`renderer.info.render.calls`), Dreiecke und
 *     JS-Frame-Zeit p95 über 60 Festzeit-Renders (uTime fix, gl.finish()).
 *   - Determinismus: 2x derselbe Tick -> bitgleich; 0 JS-Fehler.
 *
 * Das Skript rendert live mit fester Sim-Zeit (kein Realzeit-FPS-Lauf), wird
 * wegen der Frame-Zeit-Messung dennoch unter der Mess-Sperre gefahren:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-nahband-decals-probe.mjs --label before
 *
 * Aufruf:
 *   node scripts/m11-nahband-decals-probe.mjs [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-nahband-decals]
 *
 * Ergebnis: <out>/nahband-decals-<label>.json
 *           <out>/nahband-decals-<label>-{game,boden}-{640,1280}.png
 *           <out>/nahband-decals-<label>-boden-crop4x.png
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
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-nahband-decals")));
const VW = 640;
const VH = 360;
const VW_BIG = 1280;
const VH_BIG = 720;
const FRAMES = 60; // Festzeit-Renders für die p95-Messung

const result = {
  script: "scripts/m11-nahband-decals-probe.mjs",
  lane: "m11-render3d-nahband-decals",
  label: LABEL,
  at: new Date().toISOString(),
  stage: "A (Buffer 640x360 @ 32 Texel/m, Viewport 1:1) + 1280x720",
  errors: [],
  rendererString: null,
  rendererValid: false,
  counts: null,
  total: null,
  nearband: null,
  budget: null,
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
  DetailLayer, detailInventory, countDetailsByKindNear, NEARBAND_R,
} from "/src/render3d/details";

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(${VW}, ${VH});
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const glCanvas = renderer.domElement;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(25, ${VW} / ${VH}, 0.5, 300);
const lights = new LightsRig(scene);
const world = new WorldField(null);
scene.add(world.group);
const details = new DetailLayer();
scene.add(details.group);

const anchor = findWalkableAnchor();
const inventory = detailInventory();
const focus = { x: anchor.x, z: anchor.z };

// Kamera-Mathematik 1:1 aus main.ts (game/closeup-Zweig, texel-snap inklusive).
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

// 4x-Nearest-Crop (nie verzerren: gleiche Kantenlänge x4).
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

function p95(values) {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)];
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
    // Aufwärmen (Shader-/Textur-Upload, erster Frame teuer).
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
    return {
      calls,
      triangles,
      frames: times.length,
      meanMs: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(3),
      p50Ms: +sorted[Math.floor(sorted.length / 2)].toFixed(3),
      p95Ms: +sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)].toFixed(3),
      maxMs: +sorted[sorted.length - 1].toFixed(3),
    };
  }

  const game640 = shot(camGame, ${VW}, ${VH}, "game640");
  shot(camBoden, ${VW}, ${VH}, "boden640");
  const bodenCrop = await crop4(shots.boden640, 60, 120, 520, 220);
  // Attributions-Beleg: dieselbe Ansicht mit ausgeblendeten AUFRECHTEN Details
  // (Büschel/Schilf, uFlat = 0) — zeigt, was die flachen Decals allein tragen.
  const uprightMeshes = details.group.children.filter((m) => {
    const mat = m.material;
    return mat && mat.uniforms && mat.uniforms.uFlat && mat.uniforms.uFlat.value === 0;
  });
  for (const m of uprightMeshes) m.visible = false;
  shot(camBoden, ${VW}, ${VH}, "bodenOhneTuft");
  for (const m of uprightMeshes) m.visible = true;
  shot(camGame, ${VW_BIG}, ${VH_BIG}, "game1280");
  shot(camBoden, ${VW_BIG}, ${VH_BIG}, "boden1280");

  const budget640 = budget(camGame, ${VW}, ${VH});
  const budget1280 = budget(camGame, ${VW_BIG}, ${VH_BIG});

  // Nahband-Inventur um den Blickpunkt der game-Kamera (Radius 20 m).
  camGame(${VH});
  const near = countDetailsByKindNear(inventory, focus.x, focus.z, NEARBAND_R);

  // Determinismus: gleicher Tick => bitgleich.
  const detA = (() => { renderer.setSize(${VW}, ${VH}); camera.aspect = ${VW} / ${VH}; camGame(${VH}); return frameAt(7.25); })();
  const detB = (() => { renderer.setSize(${VW}, ${VH}); camera.aspect = ${VW} / ${VH}; camGame(${VH}); return frameAt(7.25); })();

  return {
    shots: { ...shots, bodenCrop4x: bodenCrop },
    counts: details.countsByKind,
    total: details.count,
    nearband: { radiusM: NEARBAND_R, center: { x: focus.x, z: focus.z }, counts: near },
    budget: { "640x360": budget640, "1280x720": budget1280 },
    anchor,
    determinism: { same: detA === detB, method: "2x frameAt(7.25) game-Kamera, PNG-DataURL-Vergleich" },
    rendererString: (() => {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    })(),
    _game640: game640.length, // DataURL-Länge (nur Plausibilität)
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
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return; // fehlende GLB-Props: messneutral
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`http://127.0.0.1:${port}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  const probe = await page.evaluate(() => window.__probeRun());
  result.counts = probe.counts;
  result.total = probe.total;
  result.nearband = probe.nearband;
  result.budget = probe.budget;
  result.anchor = probe.anchor;
  result.determinism = probe.determinism;
  result.rendererString = probe.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${probe.rendererString}`);

  const shots = {
    "game-640x360": probe.shots.game640,
    "boden-640x360": probe.shots.boden640,
    "boden-ohne-tuft-640x360": probe.shots.bodenOhneTuft,
    "game-1280x720": probe.shots.game1280,
    "boden-1280x720": probe.shots.boden1280,
    "boden-crop4x": probe.shots.bodenCrop4x,
  };
  for (const [name, url] of Object.entries(shots)) {
    const p = resolve(OUT, `nahband-decals-${LABEL}-${name}.png`);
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

result.pass = result.errors.length === 0 && result.rendererValid
  && result.counts !== null && result.nearband !== null && result.budget !== null
  && result.determinism?.same === true;

writeFileSync(resolve(OUT, `nahband-decals-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
