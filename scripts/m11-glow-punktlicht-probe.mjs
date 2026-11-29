/**
 * scripts/m11-glow-punktlicht-probe.mjs — Lane m11-render3d-glow-punktlicht.
 *
 * Belege für die Folge-Karten der Ambient-Life-Lane (art-director R2):
 *   1. Blink-Boden 0.3 → 0.45 / wärmere AUS-Tönung (details.ts):
 *      Ablesbarkeit der Glühwürmchen im Ufer-Still — je Tier wird die
 *      projizierte Bildposition (Weltformel 1:1 aus GLOW_VERT) gegen einen
 *      lokalen Umfeld-Ring gemessen (Kontrast ≥ Schwelle = lesbar). Tor: ≥ 3
 *      Tiere im Ufer-Still gleichzeitig lesbar.
 *   2. Echte Punktlichter (lights.ts, ≤ 4 aktiv): sichtbarer Lichtabfall auf
 *      Boden/Umgebung in Kontakt-Shots vor/nach.
 *   3. Perf-Baseline/Tor (K1/K4): p95 JS-Frame-Zeit (update+render), Draw-Calls,
 *      JS-Heap — Pflicht: WebGL-Renderer-String im Beleg (RPL-S iGPU;
 *      SwiftShader ungültig, Dom-Entscheidung 19:20Z).
 *
 * Methode wie scripts/m11-render3d-ambientlife-probe.mjs (vite-Middleware +
 * Mini-Szene aus den ECHTEN Renderer-Modulen LightsRig + WorldField +
 * DetailLayer, Kamera-Mathematik 1:1 aus main.ts). Festzeit-Frames frameAt(t);
 * Determinismus: 2× frameAt(t) bitgleich.
 *
 * Framezeit = JS-Messung (performance.now um update+render) — ECHTZEIT-Nähe →
 * IMMER unter flock starten:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-glow-punktlicht-probe.mjs \
 *     [--label before|after] [--out ~/games/.evidence/m11-render3d-glow-punktlicht]
 *
 * Ergebnis: <out>/glow-punktlicht-<label>.json + glow-punktlicht-<label>-{nah,ufer}.png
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
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-glow-punktlicht")));
const VW = 640; // Stufe A: 640×360 @ 32 Texel/m (Bufferpixel, Viewport 1:1)
const VH = 360;
const FRAME_WARMUP = 30;
const FRAME_MEASURE = 240; // 240 Frames @ 60-Hz-Sim-Takt → p95
/** Lesbarkeits-Schwelle (VOR der Messung festgelegt, 1 Wiederholung max):
 *  Kern-Luma − Umfeld-Luma ≥ 15 (0–255) UND Kern-Luma ≥ 40 → Tier zählt. */
const READ_CONTRAST = 15;
const READ_MIN_LUMA = 40;

const result = {
  script: "scripts/m11-glow-punktlicht-probe.mjs",
  lane: "m11-render3d-glow-punktlicht",
  label: LABEL,
  at: new Date().toISOString(),
  stage: "A (Buffer 640x360 @ 32 Texel/m, Viewport 1:1)",
  errors: [],
  rendererString: null,
  rendererValid: false,
  counts: null,
  shots: {},
  readable: null,
  frame: null,
  drawCalls: null,
  heapMB: null,
  determinism: null,
  thresholds: { readContrast: READ_CONTRAST, readMinLuma: READ_MIN_LUMA },
  pass: false,
};

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style></head><body>
<script type="module">
import * as THREE from "three";
import { LightsRig } from "/src/render3d/lights";
import { WorldField, findWalkableAnchor, findShore, heightNearest, hashR } from "/src/render3d/worldfield";
import { DetailLayer, makeReeds, makeFireflies, detailSwayPhase } from "/src/render3d/details";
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
const fireflies = makeFireflies();
const mushrooms = placeDetails(FIELD, 1234, MOOR_DETAILS).filter((d) => d.sprite === 6);

// Weltformeln 1:1 aus details.ts (buildGlowData + GLOW_VERT) — für die
// Projektion der erwarteten Bildposition je Tier.
function hoverOf(f) { return 0.35 + 0.75 * hashR(f.x | 0, f.y | 0, 616); }
function driftOf(t, ph) {
  return [
    Math.sin(t * 0.31 + ph) * 0.9 + Math.sin(t * 0.13 + ph * 2.1) * 0.5,
    Math.sin(t * 0.23 + ph * 1.3) * 0.25,
    Math.cos(t * 0.27 + ph * 0.7) * 0.9 + Math.cos(t * 0.17 + ph) * 0.5,
  ];
}
function fireflyWorldPos(f, t) {
  const ph = detailSwayPhase(f.x, f.y);
  const d = driftOf(t, ph);
  const baseY = Math.max(0.02, heightNearest(f.x, f.y)) + hoverOf(f);
  return { x: f.x + d[0], y: baseY + d[1], z: f.y + d[2] };
}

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
const mushPos = mushTarget ? { x: mushTarget.x, z: mushTarget.y } : null;
const shore = findShore(anchor.x, anchor.z);

// Kamera-Mathematik 1:1 aus main.ts (game/closeup-Zweig, texel-snap inklusive).
function playerCam(px, pz, dist, tiltDeg, fov, lift) {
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
}

function lumaAt(d, x, y) {
  const xi = Math.max(0, Math.min(${VW - 1}, x));
  const yi = Math.max(0, Math.min(${VH - 1}, y));
  const i = (yi * ${VW} + xi) * 4;
  return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
}

// Ablesbarkeit je Tier: Kern = max Luma in 9×9 um die projizierte Position,
// Umfeld = Mittel aus 8 Ring-Punkten (r = 11 px). Lesbar ab thresholds.
function fireflyReadability(t) {
  const url = glCanvas.toDataURL("image/png");
  const img = new Image();
  const load = new Promise((res) => { img.onload = res; img.src = url; });
  return load.then(() => {
    mctx.drawImage(img, 0, 0);
    const d = mctx.getImageData(0, 0, ${VW}, ${VH}).data;
    const per = [];
    for (const f of fireflies) {
      const w = fireflyWorldPos(f, t);
      const ndc = new THREE.Vector3(w.x, w.y, w.z).project(camera);
      if (ndc.z > 1 || ndc.x < -1 || ndc.x > 1 || ndc.y < -1 || ndc.y > 1) {
        per.push({ x: f.x, z: f.y, inView: false, readable: false });
        continue;
      }
      const sx = Math.round((ndc.x * 0.5 + 0.5) * ${VW});
      const sy = Math.round((-(ndc.y * 0.5) + 0.5) * ${VH});
      let core = 0;
      for (let oy = -4; oy <= 4; oy++) for (let ox = -4; ox <= 4; ox++) core = Math.max(core, lumaAt(d, sx + ox, sy + oy));
      let ring = 0, n = 0;
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        ring += lumaAt(d, Math.round(sx + Math.cos(ang) * 11), Math.round(sy + Math.sin(ang) * 11));
        n++;
      }
      ring /= n;
      const contrast = core - ring;
      per.push({
        x: +f.x.toFixed(2), z: +f.y.toFixed(2), inView: true,
        sx, sy, core: +core.toFixed(1), ring: +ring.toFixed(1), contrast: +contrast.toFixed(1),
        readable: contrast >= ${READ_CONTRAST} && core >= ${READ_MIN_LUMA},
      });
    }
    return per;
  });
}

window.__probeRun = async () => {
  // Nah-Still-Ziel: das dem Pilz nächste Glühwürmchen (Korrektur art-director
  // R1: der Pilz allein hat kein Tier in Licht-Reichweite → vor/nah identisch).
  // Fallback: erstes Tier / Anker. Deterministisch (d2, Index-Tiebreak).
  let nahTarget = mushPos ? { x: mushPos.x, z: mushPos.z } : { x: anchor.x, z: anchor.z };
  if (fireflies.length > 0) {
    const ref = mushPos ?? { x: anchor.x, z: anchor.z };
    let best = Infinity, bi = -1;
    fireflies.forEach((f, i) => {
      const d2 = (f.x - ref.x) ** 2 + (f.y - ref.z) ** 2;
      if (d2 < best || (d2 === best && i < bi)) { best = d2; bi = i; }
    });
    if (bi >= 0) nahTarget = { x: fireflies[bi].x, z: fireflies[bi].y };
  }
  function shootNah() {
    playerCam(nahTarget.x, nahTarget.z, 14, 50, 25, 0.6);
    focus.x = nahTarget.x;
    focus.z = nahTarget.z;
  }
  function shootUfer() {
    shoreCam();
    focus.x = shore.x;
    focus.z = shore.z;
  }

  // --- Standbilder (Festzeit 7.25 s wie ambient-life-Probe) ---
  shootNah();
  frameAt(7.25);
  const nahUrl = glCanvas.toDataURL("image/png");
  shootUfer();
  frameAt(7.25);
  const uferUrl = glCanvas.toDataURL("image/png");
  // Licht-Snapshot AM UFER-STILL (nach frameAt — die Lichter folgen dem Fokus)
  const uferLightInfo = lights.fireflyLightInfo
    ? lights.fireflyLightInfo.map((l) => ({ ...l }))
    : null;
  const uferLightActive = lights.fireflyActiveCount ?? null;
  const uferRead = await fireflyReadability(7.25);

  // --- Ablesbarkeit über 5 Festzeit-Punkte (Minimum zählt, „gleichzeitig“) ---
  const readSeries = [];
  shootUfer();
  for (const t of [6.0, 6.5, 7.0, 7.25, 7.5]) {
    frameAt(t);
    readSeries.push({ t, per: await fireflyReadability(t) });
  }

  // --- Determinismus: gleiche Zeit ⇒ bitgleich (je Kamera) ---
  shootNah();
  frameAt(7.25);
  const detNahA = glCanvas.toDataURL("image/png");
  frameAt(7.25);
  const detNahB = glCanvas.toDataURL("image/png");
  shootUfer();
  frameAt(7.25);
  const detUferA = glCanvas.toDataURL("image/png");
  frameAt(7.25);
  const detUferB = glCanvas.toDataURL("image/png");

  // --- Framezeit (update+render, JS) am Nah-Still (volles Bild) ---
  shootNah();
  for (let i = 0; i < ${FRAME_WARMUP}; i++) frameAt(i / 60); // Shader-Compile warm
  const times = [];
  let lastCalls = 0, lastTris = 0;
  for (let i = 0; i < ${FRAME_MEASURE}; i++) {
    const t0 = performance.now();
    frameAt(20 + i / 60);
    times.push(performance.now() - t0);
    if (i === ${FRAME_MEASURE} - 1) {
      lastCalls = renderer.info.render.calls;
      lastTris = renderer.info.render.triangles;
    }
  }
  times.sort((a, b) => a - b);
  const q = (p) => +times[Math.min(times.length - 1, Math.ceil(p * times.length) - 1)].toFixed(3);
  const mean = times.reduce((s, v) => s + v, 0) / times.length;

  // --- Heap (falls expose-gc) ---
  if (typeof window.gc === "function") window.gc();
  const heapMB = performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(2) : null;

  return {
    shots: { nah: nahUrl, ufer: uferUrl },
    fireflyLightInfo: uferLightInfo,
    fireflyActiveCount: uferLightActive,
    readable: { ufer725: uferRead, series: readSeries, minReadableUfer: Math.min(...readSeries.map((r) => r.per.filter((p) => p.readable).length)) },
    counts: details.countsByKind,
    total: details.count,
    anchor, mushPos, shore, nahTarget,
    frame: { n: times.length, p50: q(0.5), p95: q(0.95), mean: +mean.toFixed(3), max: +times[times.length - 1].toFixed(3) },
    drawCalls: { calls: lastCalls, triangles: lastTris },
    heapMB,
    determinism: { nah: detNahA === detNahB, ufer: detUferA === detUferB, method: "2× frameAt(7.25) je Kamera, PNG-DataURL-Vergleich" },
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

const port = 5800 + Math.floor(Math.random() * 200);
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
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--js-flags=--expose-gc"] });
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
  result.readable = probe.readable;
  result.frame = probe.frame;
  result.drawCalls = probe.drawCalls;
  result.heapMB = probe.heapMB;
  result.fireflyLightInfo = probe.fireflyLightInfo;
  result.fireflyActiveCount = probe.fireflyActiveCount;
  result.determinism = probe.determinism;
  result.anchor = probe.anchor;
  result.mushPos = probe.mushPos;
  result.shore = probe.shore;
  result.rendererString = probe.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${probe.rendererString}`);

  for (const cam of ["nah", "ufer"]) {
    const p = resolve(OUT, `glow-punktlicht-${LABEL}-${cam}.png`);
    writeFileSync(p, Buffer.from(probe.shots[cam].split(",")[1], "base64"));
    result.shots[cam] = p;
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
  && result.shots.nah && result.shots.ufer
  && result.frame !== null
  && result.determinism?.nah === true && result.determinism?.ufer === true;

writeFileSync(resolve(OUT, `glow-punktlicht-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  label: result.label,
  rendererString: result.rendererString,
  frame: result.frame,
  drawCalls: result.drawCalls,
  heapMB: result.heapMB,
  readableUfer725: result.readable?.ufer725?.filter((p) => p.readable).length,
  minReadableUfer: result.readable?.minReadableUfer,
  counts: result.counts,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
