/**
 * scripts/m11-ufer-saum-probe-v2.mjs — Lane m11-render3d-ufer-saum-probe-v2.
 *
 * NEUES Mess-Skript (das frozen Original scripts/m11-wasser-ufer-saum-probe.mjs
 * und scripts/m11-ufer-saum-terrain-probe.mjs bleiben UNANGETASTET). Es misst
 * dieselben 6 Ufer (O/W/S/N/rng/mp, Seed fix 20261129, T 7.25, gleiche Kamera)
 * mit drei korrigierten Metriken — je einer pro belegtem Messartefakt der
 * frozen Proben (docs/lanes/m11-render3d-wasser-saum-rest.md, Offene Punkte 1–3):
 *
 *  (1) ARTEFAKT tCross-Extrapolation: measureSide() extrapolierte die
 *      Wasserlinie mit einer fehlerhaften tCross-Formel → sCross = 1.0 statt
 *      ~0.6 → widthPx = 2× Bildschirm-Schrittweite EINES 0,25-m-Samples
 *      ("rng 78 px").  FIX: sCross aus FINE Masken-Scan entlang der Ufer-
 *      Normalen (0,02-m-Schritte, last-water→first-land, linear interp) —
 *      die Wasserlinie wird GEMESSEN, nicht extrapoliert.
 *  (2) ARTEFAKT festes Kontur-Fenster: das Kontur-Fenster suchte an der
 *      Zellgrenze s = +0.5 — bei mp (Wasserlinie s ≈ +1.4 durch die
 *      findShore-Punktwahl) misst das 0.  FIX: Kontur-Fenster an der
 *      GEMESSENEN Wasserlinie (Masken-Scan aus (1)).
 *  (3) ARTEFAKT Dark-Threshold-Kante: die Kantenschärfe lief landwärts bis
 *      zum ersten Sample lum ≤ 0.35 (KONTUR_DARK_LUM) — auf dem neueren
 *      main-Stand ist das Moorland hinter der Wasserlinie heller (S: 74 px).
 *      FIX: lokale Kanten-Breite = FWHM der hellen Kontur-Linie über dem
 *      HALTEPEDAST (Basis je Seite = Median 0,75–1,5 m lokal um die
 *      Wasserlinie) — unkritisch gegenüber hellem Land weit hinten.
 *
 * Saum-Breite selbst (helle Laufweite lum ≥ 0.5 beidseitig, in Bildpx ab der
 * projizierten sCross-Stelle, Sub-Pixel-Auflösung 0,02 m) bleibt methodisch
 * wie frozen — nur der Anker ist jetzt korrekt.
 *
 * Zielkorridor (Watch 62f058): Saum beidseitig ≤ 25–60 px (60 = Limit),
 * Kontur 1–3 px. KEIN FPS-Skript → OHNE flock:
 *   node scripts/m11-ufer-saum-probe-v2.mjs --tag=nachher
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-ufer-saum-probe-v2/<tag>-probe.json
 *           …/<tag>-<punkt>.png, …/<tag>-<punkt>-zoom3x.png
 *           shots/abnahme/m11-ufer-saum-probe-v2-<tag>-kontaktbogen.png
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import http from "node:http";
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

const TAG = arg("tag", "v2");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-ufer-saum-probe-v2")));
const SHOTS = resolve("shots/abnahme");
const VW = 960;
const VH = 540;
const T = 7.25; // feste Probe-Zeit (Determinismus: 2× bitgleich) — wie frozen
const SIM_SECONDS = 300; // Nacht-Phase
const CENTER = { x: 48, z: 48 };
const SAUM_LIMIT_PX = 60; // Zielband ≤ 25–60 px (25 = Ideal, 60 = Limit) — FEST
const SAUM_IDEAL_PX = 25;
const KONTUR_MIN_PX = 1; // FEST (Watch 62f058): Kontur 1–3 px
const KONTUR_MAX_PX = 3;
const SAUM_THR = 0.5; // helle Laufweite (wie frozen)
const MASK_STEP_M = 0.02; // Fein-Scan der Maske → Wasserlinie (Fix 1)
const MAX_M = 8;
/** FWHM-Fenster und lokale Basen (Fix 3): Haltepedest = Median je Seite. */
const PEAK_WIN_M = 0.75;
const BASE_WIN_M = [0.75, 1.5];
/** Mindest-Kontrast Peak vs. Pedest, damit eine Kontur absetzbar ist. */
const MIN_CONTRAST = 0.06;

const result = {
  script: "scripts/m11-ufer-saum-probe-v2.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  stage: `Ufer-Saum v2-Metriken (tag=${TAG}): Masken-Scan-Wasserlinie, Kontur am gemessenen mp, FWHM-Kante`,
  errors: [],
  rendererString: null,
  rendererValid: false,
  determinism: null,
  points: [],
  summary: null,
  zielkorridor: null,
  pass: false,
};

if (!existsSync("src/render3d/terrain.ts")) {
  console.error("FEHLER: src/render3d/terrain.ts fehlt — im Projekt-Root ausführen.");
  process.exit(1);
}

// ---------- Probe-Seite (Inline-Modul, von Vite transformiert) ----------------

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#06070c;overflow:hidden}canvas{display:block}</style></head>
<body>
<script type="module">
import * as THREE from "three";
import { TerrainRing, terrainHeight, WORLD_SEED } from "/src/render3d/terrain.ts";
import { LightsRig } from "/src/render3d/lights.ts";
import { computeWaterMaskForChunks } from "/src/worldgen/water.ts";
import { mulberry32 } from "/src/render3d/mockSim.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setSize(${VW}, ${VH}, false);
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, ${VW} / ${VH}, 0.5, 400);
const lights = new LightsRig(scene);
lights.update(${CENTER.x}, ${CENTER.z}, ${T});
scene.fog = new THREE.Fog(0x17202e, 30, 200);

const ring = new TerrainRing();
ring.update(${CENTER.x}, ${CENTER.z});
scene.add(ring.group);
const water = ring.water;
if (water.setDayNight) water.setDayNight(${SIM_SECONDS});

const mask = computeWaterMaskForChunks(0, 0, 3, 3, WORLD_SEED);

function maskAt(wx, wz) {
  const cx = Math.floor(wx - mask.originX);
  const cy = Math.floor(wz - mask.originY);
  if (cx < 0 || cy < 0 || cx >= mask.width || cy >= mask.height) return null;
  const i = cy * mask.width + cx;
  return { water: mask.water[i] === 1, blend: mask.waterBlend[i], d: mask.shoreDistance[i] };
}

// Punkt-Auswahl BITEGLEICH zur frozen Probe (6 Ufer O/W/S/N/rng/mp).
const shoreCells = [];
const W = mask.width;
const idx = (cx, cy) => cy * W + cx;
for (let cy = 1; cy < mask.height - 1; cy++) {
  for (let cx = 1; cx < W - 1; cx++) {
    const i = idx(cx, cy);
    if (mask.water[i] !== 1) continue;
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (mask.water[idx(cx + ox, cy + oy)] !== 1) {
        const l = Math.hypot(ox, oy);
        shoreCells.push({ x: mask.originX + cx + 0.5, z: mask.originY + cy + 0.5,
          dir: { x: ox / l, z: oy / l } });
        break;
      }
    }
  }
}
const EDGE_NAMES = ["O", "W", "S", "N"];
function pickEdge(edge) {
  const dir = { O: { x: 1, z: 0 }, W: { x: -1, z: 0 }, S: { x: 0, z: 1 }, N: { x: 0, z: -1 } }[edge];
  const target = { x: ${CENTER.x} + dir.x * 20, z: ${CENTER.z} + dir.z * 20 };
  let best = null, bestD = Infinity;
  for (const c of shoreCells) {
    if (c.dir.x * dir.x + c.dir.z * dir.z < 0.7) continue;
    const d = Math.hypot(c.x - target.x, c.z - target.z);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}
const rng = mulberry32(20261129);
const points = [];
for (const e of EDGE_NAMES) {
  const c = pickEdge(e);
  if (c) points.push({ name: e, x: c.x, z: c.z, dir: c.dir, source: "kante-" + e });
}
{
  const c = shoreCells[Math.floor(rng() * shoreCells.length)];
  points.push({ name: "rng", x: c.x, z: c.z, dir: c.dir, source: "zufall (mulberry32 20261129)" });
}
let mpShore = null;
for (let r = 18; r < 48 && !mpShore; r++) {
  for (let a = 0; a < 24; a++) {
    const x = ${CENTER.x} + Math.cos((a / 24) * Math.PI * 2) * r;
    const z = ${CENTER.z} + Math.sin((a / 24) * Math.PI * 2) * r;
    if (ring.cellAt(x, z) === 2 && ring.walkableAt(x + 1.5, z)) { mpShore = { x, z }; break; }
  }
}
if (mpShore) points.push({ name: "mp", x: mpShore.x, z: mpShore.z, dir: { x: 1, z: 0 },
  source: "mondpfad-findShore (Kamera identisch zu deren Probe)" });

const camRight = new THREE.Vector3();
function setCam(p) {
  const h = terrainHeight(p.x + p.dir.x * 9, p.z + p.dir.z * 4);
  camera.position.set(p.x + p.dir.x * 10, h + 5, p.z + p.dir.z * 4);
  camera.lookAt(p.x - p.dir.x * 2, 0, p.z - p.dir.z * 1);
  camera.updateProjectionMatrix();
}
function frameAt(t) {
  lights.update(camera.position.x, camera.position.z, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
  water.setLights(
    lights.moon.position.clone().sub(lights.moon.target.position).normalize(),
    lights.lantern.position);
  renderer.render(scene, camera);
  return canvas.toDataURL("image/png");
}

// ---------- v2-Messungen -------------------------------------------------------
const v = new THREE.Vector3();
const lumOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
let px = null;

function project(wx, wy, wz) {
  v.set(wx, wy, wz).project(camera);
  if (v.z < -1 || v.z > 1) return null;
  const sx = Math.floor((v.x * 0.5 + 0.5) * ${VW});
  const sy = Math.floor((1 - (v.y * 0.5 + 0.5)) * ${VH});
  if (sx < 1 || sy < 1 || sx >= ${VW - 1} || sy >= ${VH - 1}) return null;
  return { sx, sy, o: (sy * ${VW} + sx) * 4 };
}
const lumAt = (sc) => sc ? lumOf(px[sc.o] / 255, px[sc.o + 1] / 255, px[sc.o + 2] / 255) : null;
const median = (arr) => {
  const a = arr.slice().sort((x, y) => x - y);
  return a.length ? a[Math.floor(a.length / 2)] : null;
};
const pxDist = (a, b) => (a && b) ? Math.hypot(a.sx - b.sx, a.sy - b.sy) : null;

/** Screen-Punkt des Welt-Punkts bei Distanz s entlang der Ufer-Normalen. */
const ptAt = (p, s) => project(p.x + p.dir.x * s, terrainHeight(p.x + p.dir.x * s, p.z + p.dir.z * s) + 0.05, p.z + p.dir.z * s);

/**
 * FIX 1: Wasserlinie sCross per Masken-Scan (0,02 m): last water → first land,
 * linear interpoliert (Zellgrenze liegt zwischen den Zellzentren).
 */
function scanWaterline(p) {
  let a = null;
  for (let s = -${MAX_M}; s <= ${MAX_M} + 1e-9; s += ${MASK_STEP_M}) {
    const m = maskAt(p.x + p.dir.x * s, p.z + p.dir.z * s);
    const water = m ? m.water === true : null;
    if (water === true) { a = { s }; continue; }
    if (water === false && a) {
      const sCross = a.s + (s - a.s) * 0.5;
      const scan = [];
      for (let q = -2; q <= 2 + 1e-9; q += ${MASK_STEP_M}) {
        const mm = maskAt(p.x + p.dir.x * (sCross + q), p.z + p.dir.z * (sCross + q));
        scan.push([Math.round((sCross + q) * 100) / 100, mm ? mm.water === true : null]);
      }
      return { sCross, transition: { waterS: a.s, landS: s }, scanNearCross: scan };
    }
  }
  return { sCross: null, error: "kein Wasser→Land-Übergang auf der Normalen (±${MAX_M} m)" };
}

/** Konsekutive helle Laufweite (lum ≥ thr) ab Start-s in Richtung dir (+1 Land, −1 Wasser). */
function brightRun(p, s0, dir, thr) {
  let last = null;
  for (let s = s0; Math.abs(s - s0) <= ${MAX_M}; s += dir * ${MASK_STEP_M}) {
    const sc = ptAt(p, s);
    if (!sc) continue; // außerhalb des Screens (wie frozen: überspringen)
    const lum = lumAt(sc);
    if (lum !== null && lum >= thr) last = { s, sc, lum };
    else if (last) break;
  }
  return last;
}

/**
 * FIX 2 + 3: Kontur am gemessenen sCross. Kanten-Breite = FWHM des hellen
 * Peak (RIM-Linie) über dem lokalen Haltepedest: Basis je Seite = Median
 * lum in [${BASE_WIN_M[0]}, ${BASE_WIN_M[1]}] m — NICHT dark-threshold weit
 * landwärts (Fix 3: helles Moorland > 0.35 bricht die Metrik nicht mehr).
 */
function measureKontur(p, sCross) {
  const s0 = sCross - ${PEAK_WIN_M}, s1 = sCross + ${PEAK_WIN_M};
  let peak = null;
  for (let s = s0; s <= s1 + 1e-9; s += ${MASK_STEP_M}) {
    const sc = ptAt(p, s);
    const lum = lumAt(sc);
    if (lum !== null && (!peak || lum > peak.lum)) peak = { s, sc, lum };
  }
  if (!peak) return { error: "kein Peak im Fenster ±${PEAK_WIN_M} m um sCross" };
  const baseLand = [];
  for (let s = sCross + ${BASE_WIN_M[0]}; s <= sCross + ${BASE_WIN_M[1]} + 1e-9; s += ${MASK_STEP_M}) {
    const lum = lumAt(ptAt(p, s));
    if (lum !== null) baseLand.push(lum);
  }
  const baseWater = [];
  for (let s = sCross - ${BASE_WIN_M[0]}; s >= sCross - ${BASE_WIN_M[1]} - 1e-9; s -= ${MASK_STEP_M}) {
    const lum = lumAt(ptAt(p, s));
    if (lum !== null) baseWater.push(lum);
  }
  const mL = median(baseLand), mW = median(baseWater);
  const pedestal = Math.max(mL ?? 0, mW ?? 0);
  const contrast = peak.lum - pedestal;
  if (contrast < ${MIN_CONTRAST}) {
    return { peakLum: Math.round(peak.lum * 1000) / 1000, baseLand: mL === null ? null : Math.round(mL * 1000) / 1000,
      baseWater: mW === null ? null : Math.round(mW * 1000) / 1000, contrast: Math.round(contrast * 1000) / 1000,
      konturPx: null, reason: "Kontrast < ${MIN_CONTRAST} — Kontur hebt sich lokal nicht ab (kein separables RIM)" };
  }
  // Halblevel über dem Pedest → FWHM: landwärts/seewärts vom Peak bis lum ≤ Lh.
  const Lh = pedestal + 0.5 * contrast;
  let sLand = null;
  for (let s = peak.s; s <= sCross + ${PEAK_WIN_M} + 1e-9; s += ${MASK_STEP_M}) {
    const lum = lumAt(ptAt(p, s));
    if (lum === null) continue;
    if (lum <= Lh) { sLand = s; break; }
  }
  let sWater = null;
  for (let s = peak.s; s >= sCross - ${PEAK_WIN_M} - 1e-9; s -= ${MASK_STEP_M}) {
    const lum = lumAt(ptAt(p, s));
    if (lum === null) continue;
    if (lum <= Lh) { sWater = s; break; }
  }
  const aLand = sLand !== null ? ptAt(p, sLand) : null;
  const aWater = sWater !== null ? ptAt(p, sWater) : null;
  const miss = [];
  if (sLand === null) miss.push("landwärts");
  if (sWater === null) miss.push("seewärts");
  if (miss.length) {
    return {
      peakLum: Math.round(peak.lum * 1000) / 1000, baseLand: mL === null ? null : Math.round(mL * 1000) / 1000,
      baseWater: mW === null ? null : Math.round(mW * 1000) / 1000, contrast: Math.round(contrast * 1000) / 1000,
      halfLevel: Math.round(Lh * 1000) / 1000,
      konturPx: null,
      reason: "Halblevel-Kreuzung " + miss.join("/") + " nicht im ±" + ${PEAK_WIN_M} + "-m-Fenster — helle Fläche dort breiter als das Fenster (keine abgesetzte 1–3-px-Linie)",
    };
  }
  const fwhm = pxDist(aWater, aLand);
  return {
    peakLum: Math.round(peak.lum * 1000) / 1000, baseLand: mL === null ? null : Math.round(mL * 1000) / 1000,
    baseWater: mW === null ? null : Math.round(mW * 1000) / 1000, contrast: Math.round(contrast * 1000) / 1000,
    halfLevel: Math.round(Lh * 1000) / 1000,
    sPeak: Math.round(peak.s * 100) / 100, sHalfLand: sLand === null ? null : Math.round(sLand * 100) / 100,
    sHalfWater: sWater === null ? null : Math.round(sWater * 100) / 100,
    konturPx: fwhm === null ? null : Math.round(fwhm * 10) / 10,
  };
}

function measurePoint(p) {
  setCam(p);
  const shot = frameAt(${T});
  const sample = document.createElement("canvas");
  sample.width = ${VW}; sample.height = ${VH};
  const sctx = sample.getContext("2d", { willReadFrequently: true });
  sctx.drawImage(canvas, 0, 0);
  px = sctx.getImageData(0, 0, ${VW}, ${VH}).data;

  const out = { point: p.name, source: p.source, pos: { x: p.x, z: p.z }, full: shot };

  // (1) Wasserlinie per Masken-Scan
  const wl = scanWaterline(p);
  out.waterline = wl;
  if (wl.sCross === null) { out.error = wl.error; return out; }
  const crossPt = ptAt(p, wl.sCross);
  out.crossScreen = crossPt ? { sx: crossPt.sx, sy: crossPt.sy } : null;

  // Saum beidseitig: helle Laufweite (lum ≥ ${SAUM_THR}) ab GEMESSENER Wasserlinie
  const runLand = brightRun(p, wl.sCross, +1, ${SAUM_THR});
  const runWater = brightRun(p, wl.sCross, -1, ${SAUM_THR});
  out.saum = {
    thr: ${SAUM_THR},
    landPx: runLand && crossPt ? Math.round(pxDist(crossPt, runLand.sc) * 10) / 10 : 0,
    waterPx: runWater && crossPt ? Math.round(pxDist(crossPt, runWater.sc) * 10) / 10 : 0,
    landLastS: runLand ? Math.round(runLand.s * 100) / 100 : null,
    waterLastS: runWater ? Math.round(runWater.s * 100) / 100 : null,
  };

  // (2)+(3) Kontur-Fenster an der GEMESSENEN Wasserlinie, Kanten-Breite = FWHM
  out.kontur = measureKontur(p, wl.sCross);

  // Zoom 3x nearest um die GEMESSENE Wasserlinie (Beleg)
  if (crossPt) {
    const cw = 320, ch = 160;
    const cx0 = Math.max(0, Math.min(${VW} - cw, crossPt.sx - cw / 2));
    const cy0 = Math.max(0, Math.min(${VH} - ch, crossPt.sy - ch / 2));
    const zoom = document.createElement("canvas");
    zoom.width = cw * 3; zoom.height = ch * 3;
    const zctx = zoom.getContext("2d");
    zctx.imageSmoothingEnabled = false;
    zctx.drawImage(canvas, cx0, cy0, cw, ch, 0, 0, cw * 3, ch * 3);
    out.zoom = zoom.toDataURL("image/png");
  }
  return out;
}

const results = [];
for (const p of points) results.push(measurePoint(p));

// Determinismus: 2× frameAt(T) bitgleich
const det = frameAt(${T}) === frameAt(${T});

window.__v2 = {
  determinism: det,
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  points: results,
};
window.__v2Ready = true;
</script>
</body></html>`;

// ---------- Vite-Dev-Server (Middleware) + Playwright ------------------------

const vite = await import("vite");
const viteServer = await vite.createServer({
  root: process.cwd(),
  logLevel: "error",
  server: { middlewareMode: true, hmr: false },
});
const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith("/__v2")) {
    viteServer
      .transformIndexHtml("/__v2", PAGE)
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
  await page.goto(`${base}/__v2`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__v2Ready === true, { timeout: 30000 });

  result.determinism = { identical: await page.evaluate(() => window.__v2.determinism) };
  result.rendererString = await page.evaluate(() => window.__v2.rendererString);
  result.rendererValid = !/swiftshader/i.test(result.rendererString);
  if (!result.rendererValid) result.errors.push("ungültiger Renderer: " + result.rendererString);
  const pts = await page.evaluate(() => window.__v2.points);
  result.points = pts.map((p) => ({ ...p, zoom: undefined, full: undefined }));

  // Zooms + Vollsichten als PNG-Belege
  for (const p of pts) {
    if (p.zoom) writeFileSync(resolve(OUT, `${TAG}-${p.point}-zoom3x.png`), Buffer.from(p.zoom.split(",")[1], "base64"));
    if (p.full) writeFileSync(resolve(OUT, `${TAG}-${p.point}.png`), Buffer.from(p.full.split(",")[1], "base64"));
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

// ---------- Zusammenfassung + Zielkorridor (Zahlen, nicht Behauptung) --------

const ok = (x) => typeof x === "number";
const landPx = result.points.map((p) => p.saum?.landPx).filter(ok);
const waterPx = result.points.map((p) => p.saum?.waterPx).filter(ok);
const konturVals = result.points.map((p) => p.kontur?.konturPx).filter((x) => x !== null && x !== undefined);
result.summary = {
  perPoint: result.points.map((p) => ({
    point: p.point,
    sCross: p.waterline?.sCross ?? null,
    landPx: p.saum?.landPx ?? null,
    waterPx: p.saum?.waterPx ?? null,
    konturPx: p.kontur?.konturPx ?? null,
    konturReason: p.kontur?.reason ?? null,
    error: p.error ?? null,
  })),
  saumLandMaxPx: landPx.length ? Math.max(...landPx) : null,
  saumWasserMaxPx: waterPx.length ? Math.max(...waterPx) : null,
  konturMinPx: konturVals.length ? Math.min(...konturVals) : null,
  konturMaxPx: konturVals.length ? Math.max(...konturVals) : null,
};

result.zielkorridor = {
  saumLimitPx: SAUM_LIMIT_PX,
  saumIdealPx: SAUM_IDEAL_PX,
  konturPx: { min: KONTUR_MIN_PX, max: KONTUR_MAX_PX },
  saumLandImKorridor: result.summary.saumLandMaxPx !== null && result.summary.saumLandMaxPx <= SAUM_LIMIT_PX,
  saumWasserImKorridor: result.summary.saumWasserMaxPx !== null && result.summary.saumWasserMaxPx <= SAUM_LIMIT_PX,
  konturImBand: konturVals.length > 0 && konturVals.every((k) => k >= KONTUR_MIN_PX && k <= KONTUR_MAX_PX),
};

result.pass =
  result.errors.length === 0 &&
  result.rendererValid &&
  result.determinism?.identical === true &&
  result.points.length >= 6 &&
  result.zielkorridor.saumLandImKorridor &&
  result.zielkorridor.saumWasserImKorridor &&
  result.zielkorridor.konturImBand;

writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));

// ---------- Kontaktbogen (Abnahme-Bild, 6 Ufer) ------------------------------

const POINTS = ["O", "W", "S", "N", "rng", "mp"];
try {
  mkdirSync(SHOTS, { recursive: true });
  const args = ["-background", "black", "-fill", "white",
    ...POINTS.map((pt) => resolve(OUT, `${TAG}-${pt}.png`)),
    "-tile", "3x2", "-geometry", "480x270+4+4",
    resolve(SHOTS, `m11-ufer-saum-probe-v2-${TAG}-kontaktbogen.png`)];
  execFileSync("montage", args, { timeout: 120000 });
  console.log(`[kontaktbogen] shots/abnahme/m11-ufer-saum-probe-v2-${TAG}-kontaktbogen.png`);
} catch (e) {
  result.errors.push("kontaktbogen: " + String(e));
}

console.log(JSON.stringify({
  pass: result.pass,
  summary: result.summary,
  zielkorridor: result.zielkorridor,
  renderer: result.rendererString,
  determinism: result.determinism,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
