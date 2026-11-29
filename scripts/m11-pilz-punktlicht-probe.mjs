/**
 * scripts/m11-pilz-punktlicht-probe.mjs — Lane m11-render3d-pilz-punktlicht.
 *
 * Belege für die Leuchtpilz-Punktlichter (Grafik-Todo 1.4/1.11 Folge-Karte):
 *   1. türkis-Anteil der Bildfläche UND türkis-Boden-Anteil (untere Bildhälfte)
 *      im Nah-Still am dichtesten Leuchtpilz-Cluster. Definitionen GEPINNT wie
 *      m11-tuerkis-dichte-probe.mjs:
 *        türkis-Pixel = HSV-Hue 165–200°, Sättigung ≥ 0.25, Value ≥ 50
 *      Abnahme-Kriterium: Boden-Anteil nachher ≥ +1.0 pp gegenüber "before".
 *   2. Pilz-Punktlichter: Anzahl aktiv + Positionen (lights.pilzLightInfo —
 *      vor der Implementierung null, Probe toleriert das = before-Fall).
 *   3. Performance-Sentinel: p95 JS-Frame-Zeit (update+render), Draw-Calls,
 *      JS-Heap + WebGL-Renderer-String (Pflicht: iGPU Mesa Intel RPL-S;
 *      SwiftShader ungültig, Dom 19:20Z).
 *
 * Methode wie scripts/m11-glow-punktlicht-probe.mjs (vite-Middleware + Mini-
 * Szene aus den ECHTEN Renderer-Modulen LightsRig + WorldField + DetailLayer,
 * Kamera-Mathematik 1:1 aus main.ts). Pilz-Instanzen: Fallback-Pfad des echten
 * Prop-Layers — Positionen 1:1 aus placeProps(FIELD, PROP_WORLDGEN_SEED,
 * MOOR_SET) (gleiche Quelle wie propsGltf.ts Schritt 1), Geometrie/Material =
 * fallbackPropFor("moor_mushroom") + Emissive 0x3fd0c9 (SSOT props.ts
 * PROP_PILZ_EMISSIVE) — exakt das Material, an dem lights.ts die Cluster
 * erkennt. Determinismus: 2× frameAt(t) bitgleich je Kamera.
 *
 * Framezeit = JS-Messung (performance.now um update+render) — ECHTZEIT-Nähe →
 * IMMER unter flock starten:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-pilz-punktlicht-probe.mjs \
 *     [--label before|after] [--out ~/games/.evidence/m11-render3d-pilz-punktlicht]
 *
 * KEINE reine FPS-Wiederholung: ein Lauf, ein JSON (Argus: Mess-Skript EINMAL
 * bauen, max. 2 Edit-Iterationen, dann verbindlich auswerten).
 *
 * Ergebnis: <out>/pilz-punktlicht-<label>.json + pilz-punktlicht-<label>-{nah,boden}.png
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
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-pilz-punktlicht")));
const VW = 640; // Stufe A: 640×360 @ 32 Texel/m (Bufferpixel, Viewport 1:1)
const VH = 360;
const FRAME_WARMUP = 30;
const FRAME_MEASURE = 240; // 240 Frames @ 60-Hz-Sim-Takt → p95
/** GEPINNT vor der Messung (wie tuerkis-dichte): türkis-Familie.
 *  art-director-Abnahme FAIL (2026-11-29): türkis allein sieht den Washout
 *  nicht → erweiterte Pins: warme Laterne (Hue 15–50) muss dominant bleiben
 *  (warm ≥ 3 % im Nah-Still) und Luma-Mittel ≤ 80 (Nacht-Moor, kein Flutlicht). */
const TURKIS = { hueDeg: [165, 200], satMin: 0.25, valMin: 50 };
const WARM = { hueDeg: [15, 50], satMin: 0.3, valMin: 60 };
const WARM_MIN_PCT = 3.0;
const LUMA_MAX_MEAN = 80;
/** Abnahme-Korridor: Boden-Anteil (untere Bildhälfte) nachher ≥ before + 1.0 pp. */
const GROUND_MIN_DELTA_PP = 1.0;

const result = {
  script: "scripts/m11-pilz-punktlicht-probe.mjs",
  lane: "m11-render3d-pilz-punktlicht",
  label: LABEL,
  at: new Date().toISOString(),
  stage: "A (Buffer 640x360 @ 32 Texel/m, Viewport 1:1)",
  errors: [],
  rendererString: null,
  rendererValid: false,
  turkis: null,
  pilzLights: null,
  clusters: null,
  shots: {},
  frame: null,
  drawCalls: null,
  heapMB: null,
  determinism: null,
  thresholds: { turkis: TURKIS, groundMinDeltaPp: GROUND_MIN_DELTA_PP },
  pass: false,
};

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style></head><body>
<script type="module">
import * as THREE from "three";
import { LightsRig } from "/src/render3d/lights";
import { WorldField, findWalkableAnchor, heightNearest } from "/src/render3d/worldfield";
import { DetailLayer } from "/src/render3d/details";
import { FIELD } from "/src/render3d/worldfield";
import { placeProps } from "/src/worldgen/props";
import { PROP_WORLDGEN_SEED } from "/src/render3d/propsGltf";
import { MOOR_SET } from "/assets/world/moor-set";
import { RUINS_SET } from "/assets/world/ruins-set";
import { fallbackPropFor } from "/src/render3d/props";
import { PROP_PILZ_EMISSIVE } from "/src/render3d/props";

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

// --- Leuchtpilze: ECHTE Worldgen-Positionen (Fallback-Pfad des Prop-Layers) ---
const fb = fallbackPropFor("moor_mushroom");
const instances = [
  ...placeProps(FIELD, PROP_WORLDGEN_SEED, MOOR_SET),
  ...placeProps(FIELD, PROP_WORLDGEN_SEED, RUINS_SET),
].filter((p) => p.typeId === "moor_mushroom");
const mat = new THREE.MeshToonMaterial({
  color: fb.color, emissive: PROP_PILZ_EMISSIVE, emissiveIntensity: 0.5,
});
const mushMesh = new THREE.InstancedMesh(fb.geo, mat, instances.length);
mushMesh.frustumCulled = false;
{
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  instances.forEach((p, i) => {
    e.set(0, p.rot, 0); q.setFromEuler(e);
    s.set(p.scale, p.scale, p.scale);
    m.compose(new THREE.Vector3(p.x, heightNearest(p.x, p.y), p.y), q, s);
    mushMesh.setMatrixAt(i, m);
  });
  mushMesh.instanceMatrix.needsUpdate = true;
}
scene.add(mushMesh);

// Cluster-Bestimmung (gleiche Zell-Logik wie lights.ts, hier nur für das Ziel):
// Zellgröße 2.5 m, dichtestes Cluster = Zentrum des Nah-Stills.
const CELL = 2.5;
const cells = new Map();
for (const p of instances) {
  const k = Math.round(p.x / CELL) + ":" + Math.round(p.y / CELL);
  const c = cells.get(k) ?? { n: 0, sx: 0, sz: 0 };
  c.n++; c.sx += p.x; c.sz += p.y;
  cells.set(k, c);
}
let bestCluster = null;
for (const c of cells.values()) {
  if (!bestCluster || c.n > bestCluster.n) bestCluster = c;
}
const clusterCenter = bestCluster
  ? { x: bestCluster.sx / bestCluster.n, z: bestCluster.sz / bestCluster.n, n: bestCluster.n }
  : null;
const anchor = findWalkableAnchor();
const focus = clusterCenter ?? { x: anchor.x, z: anchor.z };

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
function shootNah() { playerCam(focus.x, focus.z, 11, 48, 25, 0.5); }
function shootBoden() { playerCam(focus.x, focus.z, 7, 62, 30, 0.1); }

const camRight = new THREE.Vector3();
function frameAt(t) {
  lights.update(focus.x, focus.z, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  world.update(camera.position, lights.lantern.position, t);
  details.update(camera.position, camRight, t);
  renderer.render(scene, camera);
}

// Türkis-Pixel: HSV-Hue 165–200°, sat ≥ 0.25, val ≥ 50 (gepinnt).
function turkisStats() {
  const url = glCanvas.toDataURL("image/png");
  const img = new Image();
  const load = new Promise((res) => { img.onload = res; img.src = url; });
  return load.then(() => {
    const meas = document.createElement("canvas");
    meas.width = ${VW}; meas.height = ${VH};
    const ctx = meas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, ${VW}, ${VH}).data;
    let total = 0, ground = 0, groundTotal = 0, nearWhite = 0, hit = 0, warm = 0, lumaSum = 0;
    for (let y = 0; y < ${VH}; y++) {
      const isGround = y >= ${VH} / 2;
      for (let x = 0; x < ${VW}; x++) {
        const i = (y * ${VW} + x) * 4;
        const r = d[i], g = d[i + 1], b = d[i + 2];
        total++;
        if (isGround) groundTotal++;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        if (mn >= 200) nearWhite++;
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        lumaSum += luma;
        if (mx === 0) continue;
        const v = mx;
        const s = (mx - mn) / mx;
        let h;
        if (mx === r) h = 60 * (((g - b) / (mx - mn)) % 6);
        else if (mx === g) h = 60 * ((b - r) / (mx - mn) + 2);
        else h = 60 * ((r - g) / (mx - mn) + 4);
        if (h < 0) h += 360;
        if (h >= ${TURKIS.hueDeg[0]} && h <= ${TURKIS.hueDeg[1]} && s >= ${TURKIS.satMin} && v >= ${TURKIS.valMin}) {
          hit++;
          ground += isGround ? 1 : 0;
        }
        if (h >= ${WARM.hueDeg[0]} && h <= ${WARM.hueDeg[1]} && s >= ${WARM.satMin} && v >= ${WARM.valMin}) {
          warm++;
        }
      }
    }
    return {
      sharePct: +((hit / total) * 100).toFixed(3),
      groundSharePct: +((ground / groundTotal) * 100).toFixed(3),
      nearWhitePct: +((nearWhite / total) * 100).toFixed(3),
      warmPct: +((warm / total) * 100).toFixed(3),
      lumaMean: +(lumaSum / total).toFixed(1),
    };
  });
}

window.__probeRun = async () => {
  // --- Standbilder (Festzeit 7.25 s wie die Vorgänger-Probes) ---
  shootNah();
  frameAt(7.25);
  const nahUrl = glCanvas.toDataURL("image/png");
  const nahTurkis = await turkisStats();
  shootBoden();
  frameAt(7.25);
  const bodenUrl = glCanvas.toDataURL("image/png");
  const bodenTurkis = await turkisStats();

  // Pilz-Licht-Snapshot (nach frameAt — die Lichter folgen dem Fokus).
  const pilzLights = lights.pilzLightInfo ? lights.pilzLightInfo.map((l) => ({ ...l })) : null;
  const pilzActive = lights.pilzActiveCount ?? null;
  const pilzClusterCount = lights.pilzClusterCount ?? null;

  // --- Determinismus: gleiche Zeit ⇒ bitgleich (je Kamera) ---
  shootNah();
  frameAt(7.25);
  const detNahA = glCanvas.toDataURL("image/png");
  frameAt(7.25);
  const detNahB = glCanvas.toDataURL("image/png");
  shootBoden();
  frameAt(7.25);
  const detBodenA = glCanvas.toDataURL("image/png");
  frameAt(7.25);
  const detBodenB = glCanvas.toDataURL("image/png");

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
    shots: { nah: nahUrl, boden: bodenUrl },
    turkis: { nah: nahTurkis, boden: bodenTurkis },
    pilzLights, pilzActive, pilzClusterCount,
    instances: instances.length,
    clusterCenter,
    anchor,
    frame: { n: times.length, p50: q(0.5), p95: q(0.95), mean: +mean.toFixed(3), max: +times[times.length - 1].toFixed(3) },
    drawCalls: { calls: lastCalls, triangles: lastTris },
    heapMB,
    determinism: { nah: detNahA === detNahB, boden: detBodenA === detBodenB, method: "2× frameAt(7.25) je Kamera, PNG-DataURL-Vergleich" },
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
  result.turkis = probe.turkis;
  result.pilzLights = probe.pilzLights;
  result.pilzActive = probe.pilzActive;
  result.pilzClusterCount = probe.pilzClusterCount;
  result.instances = probe.instances;
  result.clusterCenter = probe.clusterCenter;
  result.anchor = probe.anchor;
  result.frame = probe.frame;
  result.drawCalls = probe.drawCalls;
  result.heapMB = probe.heapMB;
  result.determinism = probe.determinism;
  result.rendererString = probe.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${probe.rendererString}`);

  for (const cam of ["nah", "boden"]) {
    const p = resolve(OUT, `pilz-punktlicht-${LABEL}-${cam}.png`);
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
  && result.turkis !== null
  && result.shots.nah && result.shots.boden
  && result.frame !== null
  && result.determinism?.nah === true && result.determinism?.boden === true;

writeFileSync(resolve(OUT, `pilz-punktlicht-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  label: result.label,
  rendererString: result.rendererString,
  turkis: result.turkis,
  pilzActive: result.pilzActive,
  pilzClusterCount: result.pilzClusterCount,
  frame: result.frame,
  drawCalls: result.drawCalls,
  heapMB: result.heapMB,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
