/**
 * scripts/m11-ufer-saum-terrain-probe.mjs — Lane m11-render3d-ufer-saum-terrain.
 *
 * Misst die sichtbare Ufer-Saumbreite BEIDSEITIG der Wasserlinie (Land + Wasser)
 * in Bildpixeln: 5 feste Uferpunkte (N/O/S/W + 1 deterministische Zufallsposition,
 * Seed fix) — je Punkt Wanderung entlang der Ufer-Normalen in 0,25-m-Schritten
 * (0–8 m je Seite), Projektion auf den Screen, helle Laufweite (lum > Schwelle)
 * ab der Wasserlinie. Zusätzlich Diagnose: gleiche Messung mit verstecktem
 * Wasser-Mesh → beweist, ob der helle Saum landseitig Terrain ist (Hebel dieser
 * Lane) oder im Wasser-Shader liegt (Lane m11-render3d-water-ufer-w2).
 *
 * KEIN FPS-Skript → OHNE flock:
 *   node scripts/m11-ufer-saum-terrain-probe.mjs --tag=vorher
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-ufer-saum-terrain/<tag>-probe.json
 *           …/<tag>-<punkt>.png, …/<tag>-<punkt>-zoom3x.png
 *           shots/abnahme/m11-ufer-saum-terrain-<tag>-kontaktbogen.png
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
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

const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-ufer-saum-terrain")));
const SHOTS = resolve("shots/abnahme");
const VW = 960;
const VH = 540;
/** Feste Probe-Zeit (Determinismus: 2× bitgleich) — wie water-ufer-mondpfad-Probe. */
const T = 7.25;
const SIM_SECONDS = 300; // Nacht-Phase
const CENTER = { x: 48, z: 48 };
/** Schwellen für die helle Laufweite (wie measureShoreBright der Vorgänger-Lane). */
const THR = [0.5, 0.35];
const STEP_M = 0.25;
const MAX_M = 8;

const result = {
  script: "scripts/m11-ufer-saum-terrain-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  stage: `Ufer-Saum beidseitig (tag=${TAG})`,
  errors: [],
  rendererString: null,
  rendererValid: false,
  determinism: null,
  points: [],
  summary: null,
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

// Uferzellen: Wasserzelle mit mind. einem Land-4-Nachbar. Land-Richtung = Vektor
// zum ersten Land-Nachbar (Maskenauflösung; für die Kameraseite reicht das).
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

// 5 feste Punkte: je Himmelsrichtung der Uferpunkt, der dem Zentrum + 20 m in
// Land-Richtung am nächsten liegt, plus 1 deterministische Zufallsposition.
const EDGE_NAMES = ["O", "W", "S", "N"]; // dir.x>0 Osten usw.
function pickEdge(edge) {
  const dir = { O: { x: 1, z: 0 }, W: { x: -1, z: 0 }, S: { x: 0, z: 1 }, N: { x: 0, z: -1 } }[edge];
  const target = { x: ${CENTER.x} + dir.x * 20, z: ${CENTER.z} + dir.z * 20 };
  let best = null, bestD = Infinity;
  for (const c of shoreCells) {
    // nur Zellen, deren Land-Richtung grob in die gewünschte Richtung zeigt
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

// ---------- Messung: helle Saum-Laufweite beidseitig der Wasserlinie ----------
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

function lumAtScreen(s) {
  return lumOf(px[s.o] / 255, px[s.o + 1] / 255, px[s.o + 2] / 255);
}

/**
 * Laufweite des hellen Saums ab der Wasserlinie in Richtung side (+1 = Land,
 * -1 = Wasser): 0.25-m-Schritte entlang der Ufer-Normalen, solange lum >= thr
 * (konsekutiv; 1 Dunkel-Sample bricht ab). Rückgabe: Breite in px (Screen-
 * Distanz Wasserlinie → letztes helles Sample) + Luma-Profil.
 */
function measureSide(p, side, thr, hideWater) {
  const w0 = maskAt(p.x, p.z);
  if (!w0 || !w0.water) return { error: "Punkt nicht im Wasser" };
  const samples = [];
  for (let s = 0; s <= ${MAX_M} + 1e-9; s += ${STEP_M}) {
    const wx = p.x + p.dir.x * side * s;
    const wz = p.z + p.dir.z * side * s;
    const m = maskAt(wx, wz);
    if (side > 0 && m && m.water) break;         // Land-Marsch endet an Wasserzelle
    if (side < 0 && (!m || !m.water)) break;     // Wasser-Marsch endet an Landzelle
    const sc = project(wx, terrainHeight(wx, wz) + 0.05, wz);
    if (!sc) { samples.push({ s, lum: null }); continue; }
    samples.push({ s, lum: lumAtScreen(sc), sx: sc.sx, sy: sc.sy });
  }
  // helle konsekutive Laufweite ab s=0
  let lastS = 0, lastScreen = null, gapOk = true;
  for (const sm of samples) {
    if (sm.lum === null) continue;
    if (sm.lum >= thr) { lastS = sm.s; lastScreen = sm; } else break;
  }
  const s0 = project(p.x, terrainHeight(p.x, p.z) + 0.05, p.z);
  let widthPx = null;
  if (lastScreen && s0) widthPx = Math.hypot(lastScreen.sx - s0.sx, lastScreen.sy - s0.sy);
  return { thr, widthPx, lastBrightM: lastS, profile: samples.map((sm) => [sm.s, sm.lum === null ? null : Math.round(sm.lum * 1000) / 1000]) };
}

function measurePoint(p, hideWater) {
  setCam(p);
  if (hideWater) {
    if (water.mesh) water.mesh.visible = false;
    if (water.reedMesh) water.reedMesh.visible = false;
  }
  const out = { point: p.name, source: p.source, pos: { x: p.x, z: p.z }, hideWater };
  const shot = frameAt(${T});
  const sample = document.createElement("canvas");
  sample.width = ${VW}; sample.height = ${VH};
  const sctx = sample.getContext("2d", { willReadFrequently: true });
  sctx.drawImage(canvas, 0, 0);
  px = sctx.getImageData(0, 0, ${VW}, ${VH}).data;
  out.land = {};
  out.water = {};
  for (const thr of ${JSON.stringify(THR)}) {
    out.land["thr" + thr] = measureSide(p, +1, thr, hideWater);
    out.water["thr" + thr] = measureSide(p, -1, thr, hideWater);
  }
  out.shots = { full: shot };
  if (hideWater) {
    if (water.mesh) water.mesh.visible = true;
    if (water.reedMesh) water.reedMesh.visible = true;
  }
  // 3x nearest Zoom um die Wasserlinie (Mitte des Land-Wasser-Übergangs)
  const s0 = project(p.x, terrainHeight(p.x, p.z) + 0.05, p.z);
  if (s0) {
    const cw = 320, ch = 160;
    const cx0 = Math.max(0, Math.min(${VW} - cw, s0.sx - cw / 2));
    const cy0 = Math.max(0, Math.min(${VH} - ch, s0.sy - ch / 2));
    const zoom = document.createElement("canvas");
    zoom.width = cw * 3; zoom.height = ch * 3;
    const zctx = zoom.getContext("2d");
    zctx.imageSmoothingEnabled = false;
    zctx.drawImage(canvas, cx0, cy0, cw, ch, 0, 0, cw * 3, ch * 3);
    out.shots.zoom = zoom.toDataURL("image/png");
    out.shots.zoomCrop = { cx0, cy0, cw, ch };
  }
  return out;
}

const png1 = (() => { setCam(points[0]); return frameAt(${T}); })();
const png2 = (() => { setCam(points[0]); return frameAt(${T}); })();

const results = [];
for (const p of points) {
  results.push(measurePoint(p, false));
}
// Diagnose an allen Punkten: Wasser versteckt → bleibt der helle Saum landseitig?
const noWater = [];
for (const p of points) {
  noWater.push(measurePoint(p, true));
}

window.__probe = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  shoreCellCount: shoreCells.length,
  points: results,
  noWater,
  png1, png2,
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
  mkdirSync(SHOTS, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  result.shoreCellCount = await page.evaluate(() => window.__probe.shoreCellCount);
  result.determinism = {
    method: `2× frameAt(${T}) in-page, toDataURL bitgleich`,
    identical: await page.evaluate(() => window.__probe.png1 === window.__probe.png2),
  };
  result.rendererString = await page.evaluate(() => window.__probe.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Punkte: JSON (ohne dataURLs) + Shots rausschreiben
  const points = await page.evaluate(() => window.__probe.points);
  const noWater = await page.evaluate(() => window.__probe.noWater);
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const nw = noWater[i];
    const slim = { ...p, shots: undefined };
    const slimNw = { ...nw, shots: undefined };
    result.points.push({ ...slim, noWaterDiag: slimNw });
    const name = p.point;
    writeFileSync(resolve(OUT, `${TAG}-${name}.png`), Buffer.from(p.shots.full.split(",")[1], "base64"));
    if (p.shots.zoom) writeFileSync(resolve(OUT, `${TAG}-${name}-zoom3x.png`), Buffer.from(p.shots.zoom.split(",")[1], "base64"));
    if (i === 0) {
      // ein Beleg-Shot des Diagnose-Laufs (Wasser versteckt)
      writeFileSync(resolve(OUT, `${TAG}-${name}-ohnewasser.png`), Buffer.from(nw.shots.full.split(",")[1], "base64"));
    }
  }

  // Summary: Mittel/σ der Saumbreiten je Seite (Schwelle 0.5 = Hauptmetrik)
  const collect = (arr, side, thr) =>
    arr.map((p) => p[side]?.["thr" + thr]?.widthPx).filter((x) => typeof x === "number");
  const stats = (xs) => {
    if (!xs.length) return { n: 0 };
    const mean = xs.reduce((u, w) => u + w, 0) / xs.length;
    const sigma = Math.sqrt(xs.reduce((u, w) => u + (w - mean) ** 2, 0) / xs.length);
    return { n: xs.length, meanPx: Math.round(mean * 10) / 10, sigmaPx: Math.round(sigma * 10) / 10, min: Math.min(...xs), max: Math.max(...xs) };
  };
  result.summary = {
    thr: 0.5,
    land: stats(collect(points, "land", 0.5)),
    water: stats(collect(points, "water", 0.5)),
    landThr035: stats(collect(points, "land", 0.35)),
    waterThr035: stats(collect(points, "water", 0.35)),
    landOhneWasser: stats(collect(noWater, "land", 0.5)),
    waterOhneWasser: stats(collect(noWater, "water", 0.5)),
    perPoint: points.map((p, i) => ({
      point: p.point,
      landPx: p.land?.["thr0.5"]?.widthPx ?? null,
      waterPx: p.water?.["thr0.5"]?.widthPx ?? null,
      landOhneWasserPx: noWater[i]?.land?.["thr0.5"]?.widthPx ?? null,
    })),
  };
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
  result.points.length >= 5 &&
  result.summary?.land?.n >= 4 &&
  result.summary?.water?.n >= 4;

writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, summary: result.summary, errors: result.errors, renderer: result.rendererString }, null, 2));
process.exit(result.pass ? 0 : 1);
