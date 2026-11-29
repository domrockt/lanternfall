/**
 * scripts/m11-post-zielbild-probe.mjs — Lane m11-render3d-post-zielbild (K1/K4).
 *
 * Beleg: Zielbild-Umsetzung F9/Schritt 9 POST-Teil (Dom-Anlass 2026-11-29T10:55Z):
 *   - Tilt-Shift oben/unten bleibt (DoF, unangetastet),
 *   - Vignette leicht,
 *   - Split-Toning: Schatten blau, Lichter warm,
 *   - NEGATIV: KEINE globale Aufhellung, KEINE Grün-Sättigungsanhebung
 *     (Korridor "flächiges Grün < 8 %" darf durch Post nicht verschlechtern).
 *
 * Ziel-Szene-Harness (m11-zielszene-harness) existiert in diesem Worktree noch
 * nicht → Fallback-Mini-Szene aus ECHTEN Bausteinen (wie Briefing: Muster
 * billboard-licht-Probe): TerrainRing + LightsRig (nur Konsum, fremde Dateien
 * unberührt) + Laternen-Platzhalter, gerendert durch die ECHTE PostPipeline
 * (src/render3d/post.ts) bei 960x540 UND 1280x720. Gleiche Metrik-Definitionen
 * je Tag (--tag=before|after) → Vorher/Nachher vergleichbar.
 *
 * Metriken (Definitionen fix, vor der Messung festgelegt):
 *   - lumaMean255        : Bild-Luma-Mean (0.2126/0.7152/0.0722, 0–255)
 *   - centerLuma / edgeLuma : radiale Regionen (rad <= 0.25 bzw. >= 0.60,
 *                          rad = Abstand zum Bildzentrum normiert auf Ecke = 1)
 *   - vignetteRatio      : edgeLuma / centerLuma (< 1 = Vignette wirkt)
 *   - shadowBlueBias     : mean(B − R) über dunkle Pixel (0.05 <= Luma < 0.40)
 *   - highlightWarmBias  : mean(R − B) über helle Pixel (Luma >= 0.50)
 *   - greenFrac          : Grün-dominante Pixel (G − max(R,B) >= 0.06,
 *                          0.08 <= Luma <= 0.85) — "flächiges Grün"
 *   - warmFrac / tealFrac: Warm (R − B >= 0.10, Luma >= 0.25) bzw. Türkis
 *                          (B − R >= 0.08, G − R >= 0.04, Luma >= 0.15)
 *   - frameTime          : p95/mean JS-Frame-Zeit über 120 rAF-Frames
 *
 * Frame-Zeit-Messung enthalten → MIT flock laufen lassen:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-post-zielbild-probe.mjs --tag=before
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-post-zielbild/<tag>-probe.json
 *           …/<tag>-960.png, …/<tag>-1280.png
 * Abnahme-Bilder (git, nur K4): shots/abnahme/m11-post-zielbild-*.png
 */
import { createRequire } from "node:module";
import http from "node:http";
import { existsSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === `--${name}`) return argv[i + 1] ?? fallback;
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3);
  }
  return fallback;
}

const TAG = arg("tag", "before");
const OUT = resolve(
  arg("out", resolve(homedir(), "games/.evidence/m11-render3d-post-zielbild")),
);
const ABNAHME = resolve("shots/abnahme");
/** Feste Probe-Zeit + fixes tSec an post.render (Determinismus: 2× bitgleich,
 *  animierte Körnung friert — tSec-Vertrag m11-render3d-post-tsec). */
const T = 7.25;
const SIZES = [
  { w: 960, h: 540 },
  { w: 1280, h: 720 },
];
const FRAMES_FRAME_TIME = 120;

const result = {
  script: "scripts/m11-post-zielbild-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  stage: `ZIELBILD POST (tag=${TAG}) — Mini-Szene Fallback, echte PostPipeline`,
  errors: [],
  rendererString: null,
  rendererValid: false,
  determinism: null,
  frameTime: null,
  sizes: {},
  shots: {},
  pass: false,
};

if (!existsSync("src/render3d/post.ts")) {
  console.error("FEHLER: src/render3d/post.ts fehlt — im Projekt-Root ausführen.");
  process.exit(1);
}

// ---------- Probe-Seite (Inline-Modul, von Vite transformiert) ----------------

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#06070c;overflow:hidden}canvas{display:block}</style></head>
<body>
<script type="module">
import * as THREE from "three";
import { TerrainRing, terrainHeight } from "/src/render3d/terrain.ts";
import { LightsRig } from "/src/render3d/lights.ts";
import { PostPipeline } from "/src/render3d/post.ts";
import { PAL } from "/src/palette.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(25, 1, 0.5, 400);

// Licht/Nebel aus dem ECHTEN LightsRig (nur Konsum — fremde Lane).
const lights = new LightsRig(scene);
scene.fog = new THREE.Fog(0x17202e, 30, 200);

// TerrainRing (echtes Gelände + Wasser-Surface) um (48, 48) → Welt [0, 96)².
const ring = new TerrainRing();
ring.update(48, 48);
scene.add(ring.group);
const water = ring.water;
if (water.setDayNight) water.setDayNight(300);

// Mini-Szene-Dekor (nur diese Probe, keine fremde Datei): ein paar Props aus
// Palettenfarben — dunkle Nadelhölzer + warme Felsen, damit Split-Toning und
// Korridor-Metriken Struktur haben (Ziel-Szene-Harness kommt später).
const hero = { x: 48, z: 48 };
const decor = new THREE.Group();
const coneMat = new THREE.MeshLambertMaterial({ color: PAL[8] });   // dunkelgrün
const rockMat = new THREE.MeshLambertMaterial({ color: PAL[26] });  // torfig warm
const coneGeo = new THREE.ConeGeometry(1.6, 5.2, 6);
const rockGeo = new THREE.DodecahedronGeometry(1.1);
const propSpots = [
  [40, 40], [58, 36], [36, 58], [60, 60], [52, 30], [30, 46],
];
// Props IM Laternenkreis (Radius 3–7 m um den Helden): Lichter-Band der
// Split-Toning-Messung braucht hell/warme Pixel — nur der Laternenkern (86 px)
// wäre zu dünn für einen belastbaren Vorher/Nachher-Vergleich.
const nearSpots = [
  [50.5, 50.5], [45.5, 51], [51, 45], [46.5, 46],
];
for (let i = 0; i < propSpots.length; i++) {
  const [x, z] = propSpots[i];
  const y = terrainHeight(x, z);
  const m = new THREE.Mesh(i % 3 === 2 ? rockGeo : coneGeo, i % 3 === 2 ? rockMat : coneMat);
  m.position.set(x, y + (i % 3 === 2 ? 0.8 : 2.6), z);
  decor.add(m);
}
for (let i = 0; i < nearSpots.length; i++) {
  const [x, z] = nearSpots[i];
  const y = terrainHeight(x, z);
  const m = new THREE.Mesh(rockGeo, rockMat);
  m.scale.setScalar(1.4);
  m.position.set(x, y + 0.9, z);
  decor.add(m);
}
scene.add(decor);

// Kamera wie im Spiel (kamera-zielbild: dist ~31 m, FOV 25°, Pitch ~50°).
function setCamera() {
  const dist = 31, pitch = (50 * Math.PI) / 180;
  camera.position.set(
    hero.x,
    terrainHeight(hero.x, hero.z) + 0.5 + dist * Math.sin(pitch),
    hero.z + dist * Math.cos(pitch),
  );
  camera.lookAt(hero.x, terrainHeight(hero.x, hero.z) + 0.5, hero.z);
  camera.updateProjectionMatrix();
}
setCamera();

let post = null;
function buildPost(w, h) {
  if (post) post.dispose();
  renderer.setSize(w, h, false);
  post = new PostPipeline(renderer, w, h);
}
buildPost(${SIZES[0].w}, ${SIZES[0].h});

function frameAt(t) {
  lights.update(hero.x, hero.z, t);
  camera.updateMatrixWorld();
  const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
  if (water.setLights) {
    water.setLights(
      lights.moon.position.clone().sub(lights.moon.target.position).normalize(),
      lights.lantern.position,
    );
  }
  post.render(scene, camera, t); // fixes tSec → Körnung deterministisch
  return canvas.toDataURL("image/png");
}

// ---------- Bildmessung (Definitionen siehe Dateikopf, fix) --------------------
const sample2d = document.createElement("canvas");
sample2d.width = 1280; sample2d.height = 720;
const sctx = sample2d.getContext("2d", { willReadFrequently: true });

function measureFrame(w, h) {
  sctx.drawImage(canvas, 0, 0, w, h, 0, 0, w, h);
  const px = sctx.getImageData(0, 0, w, h).data;
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const corner = Math.hypot(cx, cy);
  const bands = {
    center: { n: 0, lum: 0 },
    edge: { n: 0, lum: 0 },
  };
  let n = 0, lumSum = 0;
  let shadowN = 0, shadowBias = 0;
  let highN = 0, highBias = 0;
  let greenN = 0, warmN = 0, tealN = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const r = px[o] / 255, g = px[o + 1] / 255, b = px[o + 2] / 255;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      n++; lumSum += lum;
      const rad = Math.hypot(x - cx, y - cy) / corner;
      if (rad <= 0.25) { bands.center.n++; bands.center.lum += lum; }
      if (rad >= 0.60) { bands.edge.n++; bands.edge.lum += lum; }
      if (lum >= 0.05 && lum < 0.40) { shadowN++; shadowBias += b - r; }
      if (lum >= 0.50) { highN++; highBias += r - b; }
      if (g - Math.max(r, b) >= 0.06 && lum >= 0.08 && lum <= 0.85) greenN++;
      if (r - b >= 0.10 && lum >= 0.25) warmN++;
      if (b - r >= 0.08 && g - r >= 0.04 && lum >= 0.15) tealN++;
    }
  }
  const mean = (s, k) => (k ? s / k : null);
  const centerLuma = mean(bands.center.lum, bands.center.n);
  const edgeLuma = mean(bands.edge.lum, bands.edge.n);
  return {
    lumaMean255: (lumSum / n) * 255,
    centerLuma: centerLuma === null ? null : centerLuma * 255,
    edgeLuma: edgeLuma === null ? null : edgeLuma * 255,
    vignetteRatio: centerLuma && edgeLuma !== null ? edgeLuma / centerLuma : null,
    shadowBlueBias: mean(shadowBias, shadowN),
    highlightWarmBias: mean(highBias, highN),
    shadowPx: shadowN, highlightPx: highN,
    greenFrac: greenN / n,
    warmFrac: warmN / n,
    tealFrac: tealN / n,
  };
}

async function measureAt(size, tag) {
  buildPost(size.w, size.h);
  camera.aspect = size.w / size.h;
  camera.updateProjectionMatrix();
  const png1 = frameAt(${T});
  const png2 = frameAt(${T});
  const m = measureFrame(size.w, size.h);
  return { size: size.w + "x" + size.h, metrics: m, png: png1, identical: png1 === png2, tag };
}

async function frameTimeLoop() {
  // 120 rAF-Frames an fester Probe-Zeit (kein Sim, kein Spawn) → JS-Frame-Zeit.
  const times = [];
  let last = performance.now();
  await new Promise((res) => {
    let n = 0;
    function tick() {
      frameAt(${T});
      const now = performance.now();
      times.push(now - last);
      last = now;
      if (++n < ${FRAMES_FRAME_TIME}) requestAnimationFrame(tick); else res();
    }
    requestAnimationFrame(tick);
  });
  times.sort((a, b) => a - b);
  const sum = times.reduce((a, b) => a + b, 0);
  return {
    frames: ${FRAMES_FRAME_TIME},
    p95ms: times[Math.floor(times.length * 0.95)],
    meanMs: sum / times.length,
  };
}

const shots960 = await measureAt({ w: ${SIZES[0].w}, h: ${SIZES[0].h} }, "${TAG}");
const frameTime = await frameTimeLoop();
const shots1280 = await measureAt({ w: ${SIZES[1].w}, h: ${SIZES[1].h} }, "${TAG}");

window.__probe = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  shots960, shots1280, frameTime,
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 60000 });

  for (const key of ["shots960", "shots1280"]) {
    const s = await page.evaluate((k) => {
      const v = window.__probe[k];
      return { size: v.size, metrics: v.metrics, identical: v.identical, png: v.png };
    }, key);
    const p = resolve(OUT, `${TAG}-${s.size}.png`);
    writeFileSync(p, Buffer.from(s.png.split(",")[1], "base64"));
    result.shots[key] = { size: s.size, file: p, identical: s.identical };
    result.sizes[s.size] = s.metrics;
  }

  result.frameTime = await page.evaluate(() => window.__probe.frameTime);
  result.determinism = {
    method: `2× frameAt(${T}) in-page, toDataURL bitgleich (fixes tSec an post.render)`,
    identical: result.shots.shots960?.identical === true && result.shots.shots1280?.identical === true,
  };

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
  result.determinism?.identical === true &&
  Boolean(result.sizes["960x540"]) &&
  Boolean(result.frameTime);

writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
