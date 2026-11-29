/**
 * scripts/m11-render3d-ambientlife-probe.mjs — Lane m11-render3d-ambient-life.
 *
 * Welt-Lebendigkeit im HD-2D-Renderer (Dom-Qualitätslatte 21:50Z Punkt 5):
 * Ist-/Nachher-Belege für den DetailLayer (src/render3d/details.ts).
 *
 * Methode wie scripts/m11-render3d-wateranim-probe.mjs (vite-Middleware + eigene
 * Mini-Szene aus den ECHTEN Renderer-Modulen: LightsRig + WorldField + DetailLayer,
 * Kamera-Mathematik 1:1 aus main.ts CAM_SETUP) — dadurch Festzeit-Frames:
 *   - 2 Standbilder: Spieler-Nahaufnahme (Pilz/Schilf) + Ufer (Schilf/Wasser),
 *     Buffer 640x360 @ 32 Texel/m (Stufe A), Viewport 1:1.
 *   - Wind-Diff: 2 Festzeit-Frames dt>0 → Pixel-Diff je Bildband (Schilfregion).
 *   - Determinismus: 2× frameAt(7.25) → bitgleich (gleicher Tick = gleiches Bild).
 *   - Zähler: aktive Detail-Instanzen je Art (DetailLayer.countsByKind).
 *
 * KEIN FPS-/Echtzeit-Messskript (nur Festzeit-Frames + Standbilder) → läuft
 * OHNE flock (Regel: Mess-Sperre nur für FPS/Echtzeit).
 *
 * Aufruf:
 *   node scripts/m11-render3d-ambientlife-probe.mjs [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-ambient-life] [--gif 0|1]
 *
 * Ergebnis: <out>/ambientlife-<label>.json + ambientlife-<label>-{nah,ufer}.png
 * (--gif 1: zusätzlich 40 Festzeit-Frames t=0..9.75 s als PNG für das K5-GIF).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import http from "node:http";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-ambient-life")));
const GIF = arg("gif", "0") === "1";
const VW = 640; // Stufe A: 640×360 @ 32 Texel/m (Bufferpixel, Viewport 1:1)
const VH = 360;
const GIF_FRAMES = 40; // 10 s bei Δt 0.25 s
const GIF_DT = 0.25;

const result = {
  script: "scripts/m11-render3d-ambientlife-probe.mjs",
  lane: "m11-render3d-ambient-life",
  label: LABEL,
  at: new Date().toISOString(),
  stage: "A (Buffer 640x360 @ 32 Texel/m, Viewport 1:1)",
  errors: [],
  rendererString: null,
  rendererValid: false,
  counts: null,
  shots: {},
  wind: null,
  determinism: null,
  gifFrames: GIF ? [] : null,
  pass: false,
};

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style></head><body>
<script type="module">
import * as THREE from "three";
import { LightsRig } from "/src/render3d/lights";
import { WorldField, findWalkableAnchor, findShore, heightNearest } from "/src/render3d/worldfield";
import { DetailLayer, makeReeds } from "/src/render3d/details";
import { MOOR_DETAILS, placeDetails } from "/assets/world/detail-set";
import { FIELD } from "/src/render3d/worldfield";

const renderer = new THREE.WebGLRenderer({ antialias: false });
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
const reeds = makeReeds();
const mushrooms = placeDetails(FIELD, 1234, MOOR_DETAILS).filter((d) => d.sprite === 6);

// Kamera-Ziele: Pilz-Instanz mit dem kürzesten Weg zum nächsten Schilf-Halm
// (Nahaufnahme zeigt beides), Ufer = nächste Wasserzelle zum Anker.
// focus = Laterne (im Spiel folgt sie dem Spieler — hier dem Kamera-Ziel).
const focus = { x: anchor.x, z: anchor.z };
function dist2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }
let mushTarget = null;
if (mushrooms.length > 0 && reeds.length > 0) {
  let best = Infinity;
  for (const m of mushrooms) {
    let dMin = Infinity;
    for (const r of reeds) dMin = Math.min(dMin, dist2(m.x, m.y, r.x, r.y));
    if (dMin < best) { best = dMin; mushTarget = m; }
  }
} else if (mushrooms.length > 0) {
  mushTarget = mushrooms[0];
}
const mushPos = mushTarget ? { x: mushTarget.x, z: mushTarget.y, h: heightNearest(mushTarget.x, mushTarget.y) } : null;
const shore = findShore(anchor.x, anchor.z);

// Kamera-Mathematik 1:1 aus main.ts (game/closeup-Zweig, texel-snap inklusive).
function playerCam(px, pz, dist, tiltDeg, fov, lift) {
  const groundY = heightNearest(px, pz);
  const tilt = (tiltDeg * Math.PI) / 180;
  const texel = (2 * dist * Math.tan((fov * Math.PI) / 360)) / ${VH};
  const sx = Math.round(px / texel) * texel;
  const sz = Math.round(pz / texel) * texel;
  camera.position.set(sx, heightNearest(sx, sz) + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, heightNearest(sx, sz) + lift, sz);
}
function shoreCam() {
  const dx = anchor.x - shore.x, dz = anchor.z - shore.z;
  const len = Math.hypot(dx, dz) || 1;
  const nx = dx / len, nz = dz / len; // Richtung Land (Anker)
  const ex = shore.x + nx * 9, ez = shore.z + nz * 9;
  camera.position.set(ex, heightNearest(ex, ez) + 4.5, ez);
  camera.fov = 26;
  camera.updateProjectionMatrix();
  camera.lookAt(shore.x - nx * 7, 0.3, shore.z - nz * 7);
}

const camRight = new THREE.Vector3();
const meas = document.createElement("canvas");
meas.width = ${VW}; meas.height = ${VH};
const mctx = meas.getContext("2d", { willReadFrequently: true });

function frameAt(t) {
  lights.update(focus.x, focus.z, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  world.update(camera.position, lights.lantern.position, t);
  details.update(camera.position, camRight, t);
  renderer.render(scene, camera);
  return glCanvas.toDataURL("image/png");
}

// Pixel-Diff zwischen zwei Frames (als PNG-Data-URLs — der WebGL-Buffer wird
// nach dem Compositing geleert, daher NIE direkt vom Canvas lesen), je
// Bildband (Band 0 = oben/fern … 2 = unten/nah).
function bandsVs(refUrl, curUrl) {
  const load = (src) => new Promise((res) => {
    const img = new Image();
    img.src = src;
    img.decode().then(() => res(img));
  });
  return Promise.all([load(refUrl), load(curUrl)]).then(([ref, cur]) => {
    const rc = document.createElement("canvas");
    rc.width = ${VW}; rc.height = ${VH};
    const rx = rc.getContext("2d");
    rx.drawImage(ref, 0, 0);
    const rd = rx.getImageData(0, 0, ${VW}, ${VH}).data;
    const cc = document.createElement("canvas");
    cc.width = ${VW}; cc.height = ${VH};
    const cx2 = cc.getContext("2d");
    cx2.drawImage(cur, 0, 0);
    const d = cx2.getImageData(0, 0, ${VW}, ${VH}).data;
    const bandH = ${Math.ceil(VH / 3)};
    return [0, 1, 2].map((b) => {
      let sum = 0, n = 0, diffPx = 0;
      const y0 = b * bandH, y1 = Math.min(${VH}, y0 + bandH);
      for (let y = y0; y < y1; y++) {
        for (let x = 0; x < ${VW}; x++) {
          const i = (y * ${VW} + x) * 4;
          const m = Math.abs(d[i] - rd[i]) + Math.abs(d[i + 1] - rd[i + 1]) + Math.abs(d[i + 2] - rd[i + 2]);
          sum += m; n++;
          if (m > 12) diffPx++;
        }
      }
      return { band: b, diffMean: +(sum / n).toFixed(3), diffPixels: diffPx };
    });
  });
}

window.__probeRun = async () => {
  // Nahaufnahme: Pilz + Schilf im Bild (game-Kamera, dist 14 — Spieldistanz).
  const shots = {};
  function shootNah() {
    playerCam(mushPos ? mushPos.x : anchor.x, mushPos ? mushPos.z : anchor.z, 14, 50, 25, 0.6);
    focus.x = mushPos ? mushPos.x : anchor.x;
    focus.z = mushPos ? mushPos.z : anchor.z;
  }
  function shootUfer() {
    shoreCam();
    focus.x = shore.x;
    focus.z = shore.z;
  }

  shootNah();
  const nahRef = frameAt(7.25);
  const nahBands = await bandsVs(nahRef, nahRef); // Selbst-Vergleich = 0 (Soll)
  const nahDt = frameAt(7.65);
  const nahBandsDt = await bandsVs(nahRef, nahDt);
  shots.nah = { ref: nahRef, dt: nahDt, bandsRef: nahBands, bandsDt: nahBandsDt, cam: mushPos ? { x: mushPos.x, z: mushPos.z } : { x: anchor.x, z: anchor.z }, target: "mushlight+reed" };

  shootUfer();
  const uferRef = frameAt(7.25);
  const uferBands = await bandsVs(uferRef, uferRef);
  const uferDt = frameAt(7.65);
  const uferBandsDt = await bandsVs(uferRef, uferDt);
  shots.ufer = { ref: uferRef, dt: uferDt, bandsRef: uferBands, bandsDt: uferBandsDt, cam: { x: shore.x, z: shore.z }, target: "shore+reed" };

  // Determinismus: gleiche Zeit ⇒ bitgleich (je Kamera).
  const detNahA = (() => { shootNah(); return frameAt(7.25); })();
  const detNahB = (() => { shootNah(); return frameAt(7.25); })();
  const detUferA = (() => { shootUfer(); return frameAt(7.25); })();
  const detUferB = (() => { shootUfer(); return frameAt(7.25); })();

  // GIF-Frames (K5): Ufer-Kamera, 10 s Festzeit-Frames.
  const gif = [];
  if (${GIF}) {
    shootUfer();
    for (let k = 0; k < ${GIF_FRAMES}; k++) gif.push(frameAt(+(k * ${GIF_DT}).toFixed(3)));
  }

  return {
    shots,
    counts: details.countsByKind,
    total: details.count,
    anchor,
    mushPos,
    shore,
    determinism: {
      nah: detNahA === detNahB,
      ufer: detUferA === detUferB,
      method: "2× frameAt(7.25) je Kamera, PNG-DataURL-Vergleich",
    },
    gif,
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
  result.determinism = probe.determinism;
  result.anchor = probe.anchor;
  result.mushPos = probe.mushPos;
  result.shore = probe.shore;
  result.rendererString = probe.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${probe.rendererString}`);

  for (const cam of ["nah", "ufer"]) {
    const s = probe.shots[cam];
    const refPath = resolve(OUT, `ambientlife-${LABEL}-${cam}.png`);
    writeFileSync(refPath, Buffer.from(s.ref.split(",")[1], "base64"));
    result.shots[`${cam}-ref`] = refPath;
    const dtPath = resolve(OUT, `ambientlife-${LABEL}-${cam}-dt.png`);
    writeFileSync(dtPath, Buffer.from(s.dt.split(",")[1], "base64"));
    result.shots[`${cam}-dt`] = dtPath;
    result.wind = result.wind ?? {};
    result.wind[cam] = { dt: 0.4, refBands: s.bandsRef, dtBands: s.bandsDt };
  }
  if (probe.gif && probe.gif.length > 0) {
    for (let k = 0; k < probe.gif.length; k++) {
      const p = resolve(OUT, `ambientlife-${LABEL}-gif-${String(k).padStart(2, "0")}.png`);
      writeFileSync(p, Buffer.from(probe.gif[k].split(",")[1], "base64"));
      result.gifFrames.push(p);
    }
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
  && result.counts !== null
  && result.shots["nah-ref"] && result.shots["ufer-ref"]
  && result.determinism?.nah === true && result.determinism?.ufer === true;

writeFileSync(resolve(OUT, `ambientlife-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ...result, gifFrames: result.gifFrames ? `${result.gifFrames.length} Frames` : null }, null, 2));
process.exit(result.pass ? 0 : 1);
