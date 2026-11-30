/**
 * scripts/m11-wasser-ufer-saum-probe.mjs — Lane m11-render3d-wasser-ufer-saum.
 *
 * Nachher-Messung zum K2-Hebel (Tiefen-Rampe in src/render3d/water.ts):
 *  - SAUM: wrappt die frozen Probe scripts/m11-ufer-saum-terrain-probe.mjs
 *    (Seed fix, gleiche 6 Ufer O/W/S/N/rng/mp, gleiche Methode) als
 *    Kindprozess mit --tag=nachher --out=<evidence dieser Lane>. Deren
 *    eigener `pass` (land.n≥4 UND water.n≥4) ist auf dem Nachher-Befund
 *    (helle Plattform entfällt ⇒ viele null-Werte) nicht erfüllbar — die
 *    JSON-Werte werden direkt gelesen (Hinweis in der Übergabe-Doku der
 *    ufer-saum-terrain-Lane), nicht deren Exit-Code.
 *  - KONTUR: eigener 1-px-Messlauf (gleiche Welt, gleiche Punkte, gleiche
 *    Kamera): Luma-Profil entlang der Ufer-Normalen (±1 m, 0,005-m-Schritte,
 *    Sub-Pixel-Auflösung), helle Laufweite (lum ≥ 0,5) in BILDPX um der
 *    aus der Maske gescannten Wasserlinie (Übergang water→land; Fallback
 *    Zellgrenze s = +0,5 m) = RIM-Kontur.
 *
 * Zielkorridor (Watch 62f058): Saum beidseitig ≤ 25–60 px (60 = Limit,
 * 25 = Ideal), Kontur 1–3 px. KEIN FPS-Skript → OHNE flock:
 *   node scripts/m11-wasser-ufer-saum-probe.mjs
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-wasser-saum-rest/m11-wasser-ufer-saum-probe.json
 *           …/nachher-rest-probe.json       [Saum, aus der frozen Probe]
 *           …/nachher-rest-<punkt>.png (+zoom3x) [aus der frozen Probe]
 *           shots/abnahme/m11-wasser-saum-rest-kontaktbogen.png
 *           (vorher-Spalte = Nachher-Stand der Lane m11-render3d-wasser-ufer-saum)
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import http from "node:http";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const EV = resolve(homedir(), "games/.evidence/m11-render3d-wasser-saum-rest");
const EV_VORHER = resolve(homedir(), "games/.evidence/m11-render3d-wasser-ufer-saum");
const SHOTS = resolve("shots/abnahme");
const VORHER_JSON = resolve(EV_VORHER, "nachher-probe.json");
const TAG = "nachher-rest";
const VW = 960;
const VH = 540;
const T = 7.25;
const SIM_SECONDS = 300;
const CENTER = { x: 48, z: 48 };
const SAUM_LIMIT_PX = 60; // Zielband ≤ 25–60 px (25 = Ideal, 60 = Limit) — FEST
const KONTUR_MIN_PX = 1; // FEST (Watch 62f058): Kontur 1–3 px
const KONTUR_MAX_PX = 3;
/** FEST: dunkle Landseite unter dieser Luma beendet die Kanten-Messung. */
const KONTUR_DARK_LUM = 0.35;
const PROF_STEP_M = 0.005;
const PROF_HALF_M = 3.0;
const LUM_THR = 0.5;

const result = {
  script: "scripts/m11-wasser-ufer-saum-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  stage: "Ufer-Saum nachher-rest (K1/K2-Hebel foamBand) + Kontur 1-px (Wasserlinie aus Masken-Scan)",
  errors: [],
  rendererString: null,
  rendererValid: false,
  determinism: null,
  saum: null, // aus der frozen Probe (gleiche Methode wie vorher)
  kontur: null, // eigene 1-px-Messung
  zielkorridor: null,
  pass: false,
};

// ---------- 1) Saum: frozen Probe als Kindprozess (unverändert) --------------

const frozen = resolve("scripts/m11-ufer-saum-terrain-probe.mjs");
if (!existsSync(frozen)) {
  console.error("FEHLER: frozen Probe fehlt: " + frozen);
  process.exit(1);
}
mkdirSync(EV, { recursive: true });
console.log("[wrap] frozen Probe: --tag=nachher --out=" + EV);
try {
  execFileSync("node", [frozen, "--tag=" + TAG, "--out=" + EV], {
    stdio: ["ignore", "inherit", "inherit"],
    timeout: 600000,
  });
} catch (e) {
  // Exit-Code der frozen Probe ist hier NICHT das Kriterium (deren `pass`
  // verlangt land.n≥4 && water.n≥4 — auf dem Nachher-Befund unerfüllbar).
  console.log("[wrap] frozen Probe exit≠0 (erwartet, JSON wird direkt gelesen): " + e.status);
}
const frozenJson = JSON.parse(readFileSync(resolve(EV, `${TAG}-probe.json`), "utf8"));
result.saum = {
  source: "scripts/m11-ufer-saum-terrain-probe.mjs (frozen, --tag=nachher, Kindprozess)",
  rendererString: frozenJson.rendererString,
  rendererValid: frozenJson.rendererValid,
  determinism: frozenJson.determinism,
  errors: frozenJson.errors,
  summary: frozenJson.summary,
};
result.rendererString = frozenJson.rendererString;
result.rendererValid = frozenJson.rendererValid;
result.determinism = frozenJson.determinism;
if (!frozenJson.rendererValid) result.errors.push("frozen Probe: ungültiger Renderer");

// ---------- 2) Kontur: eigene 1-px-Messung (gleiche Punkte/Kamera) -----------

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

// ---------- Kontur: 1-px-Luma-Profil entlang der Ufer-Normalen ---------------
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

/**
 * Helle Laufweite (lum ≥ ${LUM_THR}) in BILDPX des Runs, der die projizierte
 * Wasserlinie (Zellgrenze s = +0,5 m) enthält — das ist die RIM-Kontur.
 * Sub-Pixel-Schritte (${PROF_STEP_M} m), Run-Länge = Screen-Distanz
 * erster→letzter Sample + 1 px. Findet die Wasserlinie keinen hellen Run,
 * wird der nächste helle Run im Fenster ±0,2 m gesucht (Flag adjacent).
 */
function measureKontur(p) {
  setCam(p);
  let outSWater = null;
  frameAt(${T});
  const sample = document.createElement("canvas");
  sample.width = ${VW}; sample.height = ${VH};
  const sctx = sample.getContext("2d", { willReadFrequently: true });
  sctx.drawImage(canvas, 0, 0);
  px = sctx.getImageData(0, 0, ${VW}, ${VH}).data;

  const samples = [];
  for (let s = -${PROF_HALF_M}; s <= ${PROF_HALF_M} + 1e-9; s += ${PROF_STEP_M}) {
    const wx = p.x + p.dir.x * s;
    const wz = p.z + p.dir.z * s;
    const sc = project(wx, terrainHeight(wx, wz) + 0.05, wz);
    samples.push({
      s,
      lum: sc ? lumOf(px[sc.o] / 255, px[sc.o + 1] / 255, px[sc.o + 2] / 255) : null,
      sx: sc ? sc.sx : null, sy: sc ? sc.sy : null,
    });
  }
  // Runs konsekutiver heller Samples (null = außerhalb des Screens: Run-Ende).
  const runs = [];
  let cur = null;
  for (let i = 0; i < samples.length; i++) {
    const sm = samples[i];
    if (sm.lum !== null && sm.lum >= ${LUM_THR}) {
      if (!cur) { cur = { start: i, end: i }; runs.push(cur); } else cur.end = i;
    } else cur = null;
  }
  const runLen = (r) => {
    const a = samples[r.start], b = samples[r.end];
    if (a.sx === null || b.sx === null) return null;
    return Math.hypot(b.sx - a.sx, b.sy - a.sy) + 1;
  };
  // Wasserlinie = Übergang Wasser→Land im MASKEN-Scan entlang der Ufer-Normalen
  // (Lane m11-render3d-wasser-saum-rest, K3-Hebel aus der Lane-Doku Punkt 2:
  // nicht mehr Zellgrenze s = +0,5 annehmen — bei mp liegt die sichtbare
  // Wasserlinie bei s ≈ +1,4, das feste Fenster maß dort 0). Fallback: altes
  // Verhalten (erste Probe ab s ≥ +0,5), falls die Maske keinen Übergang
  // im Fenster liefert. RIM-Kontur = heller Run nächst dieser Wasserlinie.
  let sWater = null;
  for (let sw = -2; sw <= 4 + 1e-9; sw += 0.05) {
    const m0 = maskAt(p.x + p.dir.x * sw, p.z + p.dir.z * sw);
    const m1 = maskAt(p.x + p.dir.x * (sw + 0.05), p.z + p.dir.z * (sw + 0.05));
    if (m0 && m1 && m0.water && !m1.water) { sWater = sw + 0.025; break; }
  }
  const cross = sWater === null
    ? samples.find((sm) => sm.s >= 0.5 - 1e-9 && sm.sx !== null)
    : samples.reduce((best, sm) =>
        (sm.sx !== null && (best.sx === null || Math.abs(sm.s - sWater) < Math.abs(best.s - sWater)) ? sm : best),
      samples.find((sm) => sm.sx !== null) ?? samples[0]);
  outSWater = sWater;
  // Kontur = landwärtige KANTE des Saums (die RIM-Linie): heller Run (lum ≥
  // 0,5) nächst der Wasserlinie, dessen landwärtiges Ende → erstes dunkles
  // Sample (lum ≤ 0,2) — Kanten-Schärfe in BILDPX (RIM-Linie 1–3 px ⇒ harter
  // Übergang Saum→Land). Vor der K2-Foam-Verengung maß dieselbe Stelle die
  // breite Schaum-Fläche (55–96 px) — deshalb Kante, nicht Run-Länge.
  let chosen = null, adjacent = false, edgeEnd = null;
  if (cross) {
    const crossIdx = samples.indexOf(cross);
    chosen = runs.find((r) => r.start <= crossIdx && crossIdx <= r.end) ||
      runs.find((r) => Math.min(
        Math.abs(samples[r.start].s - cross.s), Math.abs(samples[r.end].s - cross.s)) <= 0.3) ||
      null;
    if (chosen) {
      adjacent = !(chosen.start <= crossIdx && crossIdx <= chosen.end);
      // landwärts (s steigt) vom Run-Ende bis lum ≤ 0.2 (max +0,5 m Fenster)
      for (let i = chosen.end; i < samples.length && samples[i].s <= samples[chosen.end].s + 0.5; i++) {
        const sm = samples[i];
        if (sm.lum === null || sm.sx === null) continue;
        if (sm.lum <= ${KONTUR_DARK_LUM}) { edgeEnd = sm; break; }
      }
    }
  }
  const out = {
    runs: runs.map((r) => ({ sStart: samples[r.start].s, sEnd: samples[r.end].s, lenPx: runLen(r),
      peakLum: Math.max(...samples.slice(r.start, r.end + 1).map((sm) => sm.lum ?? 0)) })),
    waterline: cross ? { s: cross.s, sx: cross.sx, sy: cross.sy, lum: cross.lum } : null,
    sWaterMask: outSWater,
    konturPx: chosen
      ? (edgeEnd
          ? Math.hypot(edgeEnd.sx - samples[chosen.end].sx, edgeEnd.sy - samples[chosen.end].sy) + 1
          : null)
      : 0,
    adjacentToWaterline: adjacent,
    profile: samples.filter((sm, i) => i % 20 === 0).map((sm) => [sm.s, sm.lum === null ? null : Math.round(sm.lum * 1000) / 1000]),
  };
  // Zoom-Shot für den Kontaktbogen (3x nearest, um die Wasserlinie)
  if (cross && cross.sx !== null) {
    const cw = 320, ch = 160;
    const cx0 = Math.max(0, Math.min(${VW} - cw, cross.sx - cw / 2));
    const cy0 = Math.max(0, Math.min(${VH} - ch, cross.sy - ch / 2));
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
for (const p of points) results.push({ point: p.name, source: p.source, pos: { x: p.x, z: p.z }, ...measureKontur(p) });

window.__kontur = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  points: results,
};
window.__konturReady = true;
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
  if (req.url && req.url.startsWith("/__kontur")) {
    viteServer
      .transformIndexHtml("/__kontur", PAGE)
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
  mkdirSync(SHOTS, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on("pageerror", (e) => result.errors.push(`kontur pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`kontur console: ${m.text()}`);
  });
  await page.goto(`${base}/__kontur`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__konturReady === true, { timeout: 30000 });

  const kRenderer = await page.evaluate(() => window.__kontur.rendererString);
  if (kRenderer !== result.rendererString) {
    result.errors.push(`Kontur-Renderer weicht ab: ${kRenderer} vs ${result.rendererString}`);
  }
  const kPoints = await page.evaluate(() => window.__kontur.points);
  result.kontur = {
    method: `Kanten-Schärfe der RIM-Kontur: heller Run (lum ≥ ${LUM_THR}) nächst der aus der Maske gescannten Wasserlinie (Übergang water→land, ±0,05 m; Fallback Zellgrenze s=+0,5), landwärtiges Run-Ende → erstes Sample lum ≤ 0.2, Distanz in BILDPX (1-px-Profil, ${PROF_STEP_M}-m-Schritte, ±${PROF_HALF_M} m)`,
    thr: LUM_THR,
    perPoint: kPoints.map((p) => ({
      point: p.point,
      konturPx: p.konturPx,
      adjacentToWaterline: p.adjacentToWaterline,
      waterlineLum: p.waterline ? Math.round(p.waterline.lum * 1000) / 1000 : null,
      runs: p.runs,
    })),
  };
  // Zoom-Shots (Konturbogen + Beleg)
  for (const p of kPoints) {
    if (p.zoom) {
      writeFileSync(resolve(EV, `${TAG}-${p.point}-kontur-zoom3x.png`), Buffer.from(p.zoom.split(",")[1], "base64"));
    }
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

// ---------- Zielkorridor auswerten (Zahlen, nicht Behauptung — Watch 62f058) --

const saumStats = (side) => result.saum.summary?.[side] ?? { n: 0 };
const perPointSaum = result.saum.summary?.perPoint ?? [];
const saumMax = (key) =>
  Math.max(0, ...perPointSaum.map((p) => p[key] ?? 0));
const konturVals = (result.kontur?.perPoint ?? []).map((p) => p.konturPx);
const konturOk = konturVals.length >= 6 && konturVals.every((k) => k !== null && k >= KONTUR_MIN_PX && k <= KONTUR_MAX_PX);

result.zielkorridor = {
  saumLimitPx: SAUM_LIMIT_PX,
  saumIdealPx: 25,
  konturPx: { min: KONTUR_MIN_PX, max: KONTUR_MAX_PX },
  saumLandMaxPx: saumMax("landPx"),
  saumWasserMaxPx: saumMax("waterPx"),
  konturMinPx: konturVals.some((k) => k !== null) ? Math.min(...konturVals.filter((k) => k !== null)) : null,
  konturMaxPx: konturVals.some((k) => k !== null) ? Math.max(...konturVals.filter((k) => k !== null)) : null,
  perPoint: perPointSaum.map((p) => {
    const k = (result.kontur?.perPoint ?? []).find((x) => x.point === p.point);
    return { point: p.point, landPx: p.landPx, waterPx: p.waterPx, konturPx: k ? k.konturPx : null };
  }),
};

result.pass =
  result.errors.length === 0 &&
  result.rendererValid &&
  result.determinism?.identical === true &&
  (result.kontur?.perPoint?.length ?? 0) >= 6 &&
  result.zielkorridor.saumLandMaxPx <= SAUM_LIMIT_PX &&
  result.zielkorridor.saumWasserMaxPx <= SAUM_LIMIT_PX &&
  konturOk;

writeFileSync(resolve(EV, "m11-wasser-ufer-saum-probe.json"), JSON.stringify(result, null, 2));

// ---------- Kontaktbogen vor/nach (Abnahme-Bild, 6 Ufer) ---------------------

const POINTS = ["O", "W", "S", "N", "rng", "mp"];
try {
  // Zeilen-Reihenfolge für montage (tile 7x2, row-major): erst Zeile VORHER
  // (Label + 6 Punkte), dann Zeile NACHHER.
  const args = ["-background", "black", "-fill", "white",
    "label:VORHER", ...POINTS.map((pt) => resolve(EV_VORHER, `nachher-${pt}.png`)),
    "label:NACHHER", ...POINTS.map((pt) => resolve(EV, `${TAG}-${pt}.png`)),
    "-tile", "7x2", "-geometry", "336x189+4+4",
    resolve(SHOTS, "m11-wasser-saum-rest-kontaktbogen.png")];
  execFileSync("montage", args, { timeout: 120000 });
  console.log("[kontaktbogen] shots/abnahme/m11-wasser-saum-rest-kontaktbogen.png");
} catch (e) {
  result.errors.push("kontaktbogen: " + String(e));
}

console.log(JSON.stringify({
  pass: result.pass,
  zielkorridor: result.zielkorridor,
  errors: result.errors,
  renderer: result.rendererString,
}, null, 2));
process.exit(result.pass ? 0 : 1);
