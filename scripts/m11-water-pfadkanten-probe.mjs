/**
 * scripts/m11-water-pfadkanten-probe.mjs — Lane m11-render3d-water-pfadkanten-organisch.
 *
 * Misst die zwei AD-Befunde dieser Lane am echten 3D-Pfad (TerrainRing +
 * WaterSurface, LightsRig nur konsumiert), bei 640x360 UND 1280x720:
 *
 *  (a) Kanten-Geradheit der Mondpfad-Kante. Pfad-Maske = moonPathWeightAt
 *      (JS-Spiegel des Shader-Terms, formelgleich) pro Pixel; je Zeile linke
 *      und rechte Kante (Schwelle 0.5), Kanten-x auf das Pixelraster gerundet.
 *      - straightFrac  : Anteil Randpixel mit Nachbarversatz <= 0 px (Briefing-
 *                        Wortlaut; richtungsabhaengig, nur Referenz)
 *      - regularFrac   : Anteil Randpixel, deren Nachbarversatz dem Modus
 *                        entspricht (== regelmaessige/gestanzte Kante)
 *      - devP95Px      : p95 |Kante - kubischer Fit| in px (Auslenkung aus der
 *                        glatten Perspektivkurve; Fit entfernt Perspektive/Taper)
 *      - widthMeanPx / centerMeanPx : Pfadbreite/-mitte (Regressions-Gate +-1 px)
 *
 *  (b) Schilf-Rim: Reeds-only-Maske (alle anderen Ring-Kinder unsichtbar) gegen
 *      leeren Frame; Saum-Pixel = Maskenpixel ohne Masken-Nachbarn in
 *      Mondrichtung (bzw. Gegenrichtung). A/B: uReedRim-Gain 0 vs. Default
 *      (fehlt das Uniform im Baseline-Stand, sind A=B und die Deltas 0).
 *      - rimMoonLuma / rimShadowLuma   : Absolut-Luma der Saeume (0..1)
 *      - abRimMoonLuma / abRimShadowLuma : A/B-Delta (reiner Rim-Effekt)
 *
 * KEIN FPS-/Echtzeit-Messskript → OHNE flock laufen lassen:
 *   node scripts/m11-water-pfadkanten-probe.mjs --tag=baseline
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-water-pfadkanten-organisch/<tag>-probe.json
 *           …/<tag>-shore-640.png, …/<tag>-shore-1280.png,
 *           …/<tag>-kante-640-4x.png, …/<tag>-kante-1280-4x.png
 */
import { createRequire } from "node:module";
import http from "node:http";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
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

const TAG = arg("tag", "baseline");
const OUT = resolve(
  arg("out", resolve(homedir(), "games/.evidence/m11-render3d-water-pfadkanten-organisch")),
);
/** Feste Probe-Zeit (Determinismus-Beweis: 2x identisch), wie mondpfad-Probe. */
const T = 7.25;
const SIM_SECONDS = 300; // Nacht

const result = {
  script: "scripts/m11-water-pfadkanten-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  stage: "Mondpfad-Kanten-Geradheit + Schilf-Rim (Lane m11-render3d-water-pfadkanten-organisch)",
  seed: "WORLD_SEED (src/render3d/terrain.ts), Kamera-Anker = findShore() am 3x3-Ring um (48,48)",
  time: T,
  simSeconds: SIM_SECONDS,
  errors: [],
  rendererString: null,
  rendererValid: false,
  sizes: {},
  determinism: null,
  pass: false,
};

if (!existsSync("src/render3d/water.ts")) {
  console.error("FEHLER: src/render3d/water.ts fehlt — im Projekt-Root ausführen.");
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
import { moonDirOf, moonPathWeightAt } from "/src/render3d/water.ts";
import { CELL_WATER, WATER_LEVEL_M } from "/src/worldgen/terrain.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(1);
renderer.setClearColor(0x000000, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 16 / 9, 0.5, 400);

const lights = new LightsRig(scene);
lights.update(48, 48, ${T});
scene.fog = new THREE.Fog(0x17202e, 30, 200);

const ring = new TerrainRing();
ring.update(48, 48);
scene.add(ring.group);
const water = ring.water;
const ringChildren = ring.group.children.slice();

const fogCol = scene.fog ? scene.fog.color : null;
if (fogCol) water.uniforms.uFog.value.set(fogCol.r, fogCol.g, fogCol.b);
if (water.setDayNight) water.setDayNight(${SIM_SECONDS});

function findShore() {
  for (let r = 18; r < 48; r++) {
    for (let a = 0; a < 24; a++) {
      const x = 48 + Math.cos((a / 24) * Math.PI * 2) * r;
      const z = 48 + Math.sin((a / 24) * Math.PI * 2) * r;
      if (ring.cellAt(x, z) === CELL_WATER && ring.walkableAt(x + 1.5, z)) {
        return { x, z };
      }
    }
  }
  return { x: 48, z: 48 };
}
const shore = findShore();
const camRight = new THREE.Vector3();

function setCam() {
  const h = terrainHeight(shore.x + 9, shore.z + 4);
  camera.position.set(shore.x + 10, h + 5, shore.z + 4);
  camera.lookAt(shore.x - 2, 0, shore.z - 1);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
}

let grabCanvas = null;
function grab() {
  if (!grabCanvas) grabCanvas = document.createElement("canvas");
  const w = canvas.width, h = canvas.height;
  if (grabCanvas.width !== w) grabCanvas.width = w;
  if (grabCanvas.height !== h) grabCanvas.height = h;
  const ctx = grabCanvas.getContext("2d", { willReadFrequently: true });
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(canvas, 0, 0);
  return { data: ctx.getImageData(0, 0, w, h).data, w, h };
}

function frameAt(t) {
  lights.update(shore.x + 16, shore.z + 10, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
  water.setLights(moonDirOf(lights), lights.lantern.position);
  renderer.render(scene, camera);
  return canvas.toDataURL("image/png");
}

const _v = new THREE.Vector3();
/** Pixel -> Weltpunkt auf der Wasser-Ebene (y = WATER_LEVEL_M). */
function pixelToWater(px, py, w, h) {
  _v.set(((px + 0.5) / w) * 2 - 1, -(((py + 0.5) / h) * 2 - 1), 0.5);
  _v.unproject(camera).sub(camera.position).normalize();
  const dy = Math.abs(_v.y) < 1e-6 ? -1e-6 : _v.y;
  const t = (WATER_LEVEL_M - camera.position.y) / dy;
  return { x: camera.position.x + _v.x * t, z: camera.position.z + _v.z * t };
}

function median(arr) {
  if (arr.length === 0) return NaN;
  const a = arr.slice().sort((p, q) => p - q);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function quantile(arr, q) {
  if (arr.length === 0) return NaN;
  const a = arr.slice().sort((p, q2) => p - q2);
  const i = Math.min(a.length - 1, Math.max(0, Math.round(q * (a.length - 1))));
  return a[i];
}

/** Polynom-Fit x(y) (Grad deg) — entfernt Perspektivkurve/Taper. */
function polyFit(points, deg) {
  const n = deg + 1;
  const y0 = points[0].y, y1 = points[points.length - 1].y;
  const span = Math.max(1, y1 - y0);
  const A = Array.from({ length: n }, () => new Array(n).fill(0));
  const b = new Array(n).fill(0);
  const pw = new Array(n);
  for (const p of points) {
    const t = ((p.y - y0) / span) * 2 - 1;
    pw[0] = 1;
    for (let i = 1; i < n; i++) pw[i] = pw[i - 1] * t;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) A[i][j] += pw[i] * pw[j];
      b[i] += pw[i] * p.x;
    }
  }
  // Gauss mit Spaltenpivot
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    [b[c], b[piv]] = [b[piv], b[c]];
    const d = A[c][c] || 1e-12;
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / d;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const co = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * co[k];
    co[r] = s / (A[r][r] || 1e-12);
  }
  return (y) => {
    const t = ((y - y0) / span) * 2 - 1;
    let v = 0, tp = 1;
    for (let i = 0; i < n; i++) { v += co[i] * tp; tp *= t; }
    return v;
  };
}

function pathMetrics(img, w, h) {
  const L = water.uLightDir.value;
  const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
  const weights = new Float32Array(w * h);
  const rowFrom = Math.floor(h * 0.1), rowTo = Math.floor(h * 0.92);
  for (let y = rowFrom; y < rowTo; y++) {
    for (let x = 0; x < w; x++) {
      const pw = pixelToWater(x, y, w, h);
      weights[y * w + x] = moonPathWeightAt(cx, cy, cz, pw.x, pw.z, L.x, L.y, L.z);
    }
  }
  const THR = 0.5;
  const left = [], right = [];
  const lumas = new Float32Array(w * h);
  for (let i = 0, o = 0; i < w * h; i++, o += 4) {
    lumas[i] = (0.299 * img[o] + 0.587 * img[o + 1] + 0.114 * img[o + 2]) / 255;
  }
  // Sichtbarer Pfad (Dash-Kette) fuer den 4x-Crop: Luma-Schwerpunkt im Korridor.
  let vx = 0, vy = 0, vw = 0;
  for (let y = rowFrom; y < rowTo; y++) {
    const base = y * w;
    let eL = NaN, eR = NaN;
    let prev = weights[base];
    for (let x = 1; x < w; x++) {
      const cur = weights[base + x];
      if (prev < THR && cur >= THR && Number.isNaN(eL)) {
        eL = x - 1 + (THR - prev) / (cur - prev);
      }
      if (prev >= THR && cur < THR) eR = x - 1 + (THR - prev) / (cur - prev);
      prev = cur;
    }
    // Randzeilen (Kante am/ausserhalb des Bildrands) verwerfen.
    if (Number.isFinite(eL) && eL >= 2 && eL <= w - 3) left.push({ y, x: eL });
    if (Number.isFinite(eR) && eR >= 2 && eR <= w - 3) right.push({ y, x: eR });
    for (let x = 0; x < w; x++) {
      const i = base + x;
      if (weights[i] < 0.25) continue;
      const lw = lumas[i] - 0.35;
      if (lw <= 0) continue;
      vx += lw * x; vy += lw * y; vw += lw;
    }
  }

  function edgeStats(points) {
    if (points.length < 16) return null;
    // 1) Grob-Fit (Grad 6) + Trim: Rand-Artefakte (Kante am Bildrand, bis ~85 px).
    let inl = points;
    let fit = polyFit(inl, 6);
    for (let pass = 0; pass < 2; pass++) {
      const res = inl.map((p) => Math.abs(p.x - fit(p.y)));
      const med = median(res);
      const mad = median(res.map((r) => Math.abs(r - med))) || 0.25;
      const lim = Math.max(1.5, med + 4 * mad * 1.4826);
      inl = inl.filter((p) => Math.abs(p.x - fit(p.y)) <= lim);
      fit = polyFit(inl, 6);
    }
    // 2) Baseline = gleitender Median (+-15 Zeilen): folgt Perspektiv-Knick,
    //    nicht der Wobble-Welle (Wellenlaenge ~10-15 Zeilen, Median = Mittel).
    const xs = inl.map((p) => p.x);
    function localMedian(i) {
      const a = [];
      for (let j = Math.max(0, i - 15); j <= Math.min(xs.length - 1, i + 15); j++) a.push(xs[j]);
      return median(a);
    }
    const devAll = xs.map((x, i) => Math.abs(x - localMedian(i)));
    const md = median(devAll);
    const keep = devAll.map((d) => d <= Math.max(3, md * 4));
    const dev = devAll.filter((_, i) => keep[i]);
    const q = inl.map((p) => Math.round(p.x));
    const steps = [];
    for (let i = 1; i < q.length; i++) {
      if (inl[i].y === inl[i - 1].y + 1) steps.push(q[i] - q[i - 1]);
    }
    const c = new Map();
    for (const s of steps) c.set(s, (c.get(s) ?? 0) + 1);
    let modeStep = 0, modeN = -1;
    for (const [k, n] of c) if (n > modeN) { modeN = n; modeStep = k; }
    return {
      points: points.length,
      inliers: dev.length,
      outlierFrac: +((points.length - dev.length) / points.length).toFixed(4),
      straightFrac: steps.length ? +(steps.filter((s) => s <= 0).length / steps.length).toFixed(4) : null,
      regularFrac: steps.length ? +(modeN / steps.length).toFixed(4) : null,
      modeStepPx: modeStep,
      stepAbsP95Px: +quantile(steps.map(Math.abs), 0.95).toFixed(3),
      devP95Px: +quantile(dev, 0.95).toFixed(3),
      devMaxPx: +Math.max(...dev).toFixed(3),
    };
  }

  const widths = [], centers = [];
  const rightByY = new Map(right.map((p) => [p.y, p.x]));
  for (const p of left) {
    const r = rightByY.get(p.y);
    if (r !== undefined) { widths.push(r - p.x); centers.push((r + p.x) / 2); }
  }
  return {
    method: "Pfad-Maske moonPathWeightAt >= 0.5, Kanten-x px-gerundet, Auslenkung gegen kubischen Fit",
    rows: Math.max(left.length, right.length),
    left: edgeStats(left),
    right: edgeStats(right),
    widthMeanPx: widths.length ? +median(widths).toFixed(3) : null,
    centerMeanPx: centers.length ? +median(centers).toFixed(3) : null,
    visiblePathCenter: vw > 0 ? { x: +(vx / vw).toFixed(1), y: +(vy / vw).toFixed(1), weight: +vw.toFixed(1) } : null,
  };
}

/** Schilf-Rim: Reeds-only-Maske gegen leeren Frame, Saum-Luma Mond/Gegenseite. */
function reedMetrics(img, w, h) {
  const vis = ringChildren.map((c) => c.visible);
  const empty = new Uint8ClampedArray(w * h * 4);
  for (const c of ringChildren) c.visible = false;
  renderer.render(scene, camera);
  empty.set(grab().data);
  for (const c of ringChildren) c.visible = c === water.reedMesh;
  renderer.render(scene, camera);
  const reedsOnly = grab().data;
  for (let i = 0; i < ringChildren.length; i++) ringChildren[i].visible = vis[i];

  const n = w * h;
  const mask = new Uint8Array(n);
  for (let i = 0, o = 0; i < n; i++, o += 4) {
    const d = Math.abs(reedsOnly[o] - empty[o]) + Math.abs(reedsOnly[o + 1] - empty[o + 1]) + Math.abs(reedsOnly[o + 2] - empty[o + 2]);
    mask[i] = d > 9 ? 1 : 0;
  }
  const luma = new Float32Array(n);
  for (let i = 0, o = 0; i < n; i++, o += 4) {
    luma[i] = (0.299 * img[o] + 0.587 * img[o + 1] + 0.114 * img[o + 2]) / 255;
  }
  const L = water.uLightDir.value;
  const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  let dx = L.dot(camRight), dy = L.dot(camUp);
  const dl = Math.hypot(dx, dy) || 1;
  dx /= dl; dy /= dl;
  const step = 2;
  const moon = [], shadow = [];
  for (let y = step; y < h - step; y++) {
    for (let x = step; x < w - step; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const mx = Math.round(x + dx * step), my = Math.round(y + dy * step);
      const sx = Math.round(x - dx * step), sy = Math.round(y - dy * step);
      if (!mask[my * w + mx]) moon.push(luma[i]);
      if (!mask[sy * w + sx]) shadow.push(luma[i]);
    }
  }
  const mean = (a) => (a.length ? +(a.reduce((p, q) => p + q, 0) / a.length).toFixed(4) : null);
  return {
    method: "Reeds-only minus leerer Frame (>9), Saum-Pixel ohne Nachbarn in Mond-/Gegenrichtung (2 px), Luma 0..1",
    screenLightDir: { x: +dx.toFixed(3), y: +dy.toFixed(3) },
    reedPixels: mask.reduce((p, q) => p + q, 0),
    moonSamples: moon.length,
    shadowSamples: shadow.length,
    rimMoonLuma: mean(moon),
    rimShadowLuma: mean(shadow),
    rimMoonMinusShadow:
      mean(moon) !== null && mean(shadow) !== null ? +(mean(moon) - mean(shadow)).toFixed(4) : null,
  };
}

function analyze(w, h) {
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  setCam();
  const png1 = frameAt(${T});
  const png2 = frameAt(${T});
  const det = png1 === png2;
  const img0 = grab();
  const imgDef = new Uint8ClampedArray(img0.data);

  // A/B: Rim-Gain 0 (Baseline-Stand hat kein uReedRim -> A = B).
  let rimUniform = null;
  if (water.uReedRim) rimUniform = water.uReedRim;
  else if (water.reedMesh && water.reedMesh.material.uniforms.uReedRim) {
    rimUniform = water.reedMesh.material.uniforms.uReedRim;
  }
  let abMoon = 0, abShadow = 0;
  if (rimUniform) {
    const keep = rimUniform.value;
    rimUniform.value = 0;
    frameAt(${T});
    const mOff = reedMetrics(grabCompat(), w, h);
    rimUniform.value = keep;
    frameAt(${T});
    const mOn = reedMetrics(imgDef, w, h);
    abMoon = mOn.rimMoonLuma !== null && mOff.rimMoonLuma !== null ? mOn.rimMoonLuma - mOff.rimMoonLuma : 0;
    abShadow = mOn.rimShadowLuma !== null && mOff.rimShadowLuma !== null ? mOn.rimShadowLuma - mOff.rimShadowLuma : 0;
  }
  const reed = reedMetrics(imgDef, w, h);
  const path = pathMetrics(imgDef, w, h);

  // 4x-Crop um die SICHTBARE Pfadkante (Luma-Schwerpunkt der Dash-Kette).
  frameAt(${T}); // reedMetrics() hat zuletzt die Reeds-only-Maske gerendert
  const cropW = w === 640 ? 160 : 240;
  const cropH = w === 640 ? 90 : 135;
  const focusX = path.visiblePathCenter ? path.visiblePathCenter.x : w / 2;
  const focusY = path.visiblePathCenter ? path.visiblePathCenter.y : h * 0.5;
  const cx0 = Math.max(0, Math.min(w - cropW, Math.round(focusX - cropW / 2)));
  const cy0 = Math.max(0, Math.min(h - cropH, Math.round(focusY - cropH / 2)));
  const c2 = document.createElement("canvas");
  c2.width = cropW * 4; c2.height = cropH * 4;
  const ctx2 = c2.getContext("2d");
  ctx2.imageSmoothingEnabled = false;
  ctx2.drawImage(canvas, cx0, cy0, cropW, cropH, 0, 0, cropW * 4, cropH * 4);
  const cropPng = c2.toDataURL("image/png");

  return {
    size: w + "x" + h,
    determinism2x: det,
    path,
    reed: { ...reed, abRimMoonLuma: +abMoon.toFixed(4), abRimShadowLuma: +abShadow.toFixed(4) },
    shots: { png: png1, crop: cropPng, cropRect: [cx0, cy0, cropW, cropH] },
  };
}

/** Grab-Hilfsform fuer den A/B-Pfad (Framepuffer direkt nach render). */
function grabCompat() {
  return grab().data;
}

window.__probe = {
  analyze,
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  shore,
  reedCount: water.reedCount,
  lightDir: moonDirOf(lights).toArray(),
  hasReedRim: Boolean(water.uReedRim || (water.reedMesh && water.reedMesh.material.uniforms.uReedRim)),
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
    if (m.type() !== "error") return;
    const t = m.text();
    // Vite-HMR-WebSocket ist Harness-Rauschen (Middleware-Modus, kein HMR) —
    // kein Seitenfehler des geprüften Codes.
    if (/WebSocket|\[vite\]|Failed to send error to Vite/i.test(t)) return;
    result.errors.push(`console: ${t}`);
  });
  await page.goto(`${base}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  result.rendererString = await page.evaluate(() => window.__probe.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.shore = await page.evaluate(() => window.__probe.shore);
  result.reedCount = await page.evaluate(() => window.__probe.reedCount);
  result.lightDir = await page.evaluate(() => window.__probe.lightDir);
  result.hasReedRim = await page.evaluate(() => window.__probe.hasReedRim);

  for (const [w, h] of [[640, 360], [1280, 720]]) {
    const a = await page.evaluate(([ww, hh]) => window.__probe.analyze(ww, hh), [w, h]);
    const key = `${w}x${h}`;
    const shot = resolve(OUT, `${TAG}-shore-${w}.png`);
    const crop = resolve(OUT, `${TAG}-kante-${w}-4x.png`);
    writeFileSync(shot, Buffer.from(a.shots.png.split(",")[1], "base64"));
    writeFileSync(crop, Buffer.from(a.shots.crop.split(",")[1], "base64"));
    result.sizes[key] = {
      determinism2x: a.determinism2x,
      path: a.path,
      reed: a.reed,
      shots: { shot, crop, cropRect: a.shots.cropRect },
    };
  }

  const dets = Object.values(result.sizes).map((s) => s.determinism2x);
  result.determinism = { method: `2x frameAt(${T}) je Groesse, toDataURL bitgleich`, identical: dets.every(Boolean) };
  if (!result.determinism.identical) result.errors.push("Determinismus: Frames nicht bitgleich");
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

const ok =
  result.errors.length === 0 &&
  result.rendererValid &&
  result.determinism?.identical === true &&
  Object.keys(result.sizes).length === 2;
result.pass = ok;
writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(ok ? 0 : 1);
