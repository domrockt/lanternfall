/**
 * m11-bodenhoehe-probe.mjs — Lane m11-render3d-bodenhoehe-heightnearest (K1/K4).
 *
 * Misst die Divergenz zwischen heightNearest (Boden-Höhen-Sampling, SSOT für
 * Props/Billboards/Kamera) und der GERENDERTEN Oberfläche am selben Punkt:
 * Tiefen-Raycast von oben gegen die echte WorldField-Geometrie (Terrain-Mesh +
 * Kartenrand-Barriere + opake Wasser-Plane y=0.02). Zusätzlich horizontale
 * Okkluder-Sonden auf Prop-Mittelhöhe (was steht VOR einem 0,35-m-Pilz aus
 * Kamerasicht — K6-Befund „Closeup leer").
 *
 * Stichproben:
 *   1) ALLE detail_mushlight-Anker + ALLE Details-Anker (placeDetails, Seed 1234)
 *   2) ALLE gerenderten moor_mushroom-Positionen (placeProps Seed 1234, MOOR_SET
 *      + RUINS_SET, Basis UND bindingOffsetPosition-gebunden)
 *   3) Stichpunkt-Raster 8 m (16×16 = 256 Punkte über 128 m Fläche)
 *   4) K6-Anker (7.222, 18.175) explizit
 *
 * Divergenz = visY (erster Raycast-Treffer von oben) − heightNearest.
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-bodenhoehe-heightnearest/ (kein Deliverable).
 * Renderer-String im JSON (Abnahme ungültig bei SwiftShader).
 *
 * Aufruf: node scripts/m11-bodenhoehe-probe.mjs [--tag vorher|nachher]
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TAG = process.argv.includes("--tag") ? process.argv[process.argv.indexOf("--tag") + 1] : "vorher";
const outArg = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : null;
const OUT = resolve(outArg ?? join(homedir(), "games/.evidence/m11-render3d-bodenhoehe-heightnearest"));
const PORT = 6710 + Math.floor(Math.random() * 80);
const BASE = `http://127.0.0.1:${PORT}`;

/** K6-Anker (diag10 der pilz-glow-quelle-Lane, erster gebundener Pilz). */
const K6_ANCHOR = { x: 7.222, z: 18.175 };
/** Raster-Step (16×16 über 128 m). */
const RASTER_STEP = 8;
/** Okkluder-Sonde: Höhe über Boden (Pilz-Mitte) + Reichweite. */
const SONDE_H = 0.3;
const SONDE_FAR = 15;

const result = {
  script: "scripts/m11-bodenhoehe-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  k6Anchor: K6_ANCHOR,
  divergenzDef: "visY (erster Raycast-Treffer von oben, Terrain+Barrier+Wasser) − heightNearest",
  rendererString: null,
  rendererValid: false,
  sets: {},
  okkluder: {},
  stats: {},
  errors: [],
};

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { WorldField, heightNearest, cellAt, FIELD } from "${BASE}/src/render3d/worldfield";
import { placeDetails } from "${BASE}/assets/world/detail-set";
import { MOOR_DETAILS } from "${BASE}/assets/world/detail-set";
import { placeProps } from "${BASE}/src/worldgen/props";
import { MOOR_SET } from "${BASE}/assets/world/moor-set";
import { RUINS_SET } from "${BASE}/assets/world/ruins-set";
import { PROP_WORLDGEN_SEED, bindingOffsetPosition } from "${BASE}/src/render3d/propsGltf";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setSize(320, 180, false);

const world = new WorldField(null);
const terrain = world.group.children[0];
const barrier = world.group.children[1];
const water = world.group.children[2];
if (!water || water.geometry.type !== "PlaneGeometry") throw new Error("Wasser-Plane nicht gefunden (children[2])");

const ray = new THREE.Raycaster();
ray.far = 200;
const DOWN = new THREE.Vector3(0, -1, 0);
const OBJECTS = [terrain, barrier, water];
const OBJ_TAG = new Map([[terrain, "terrain"], [barrier, "barrier"], [water, "water"]]);

/** Ein Punkt: heightNearest vs Raycast von oben. */
function measurePoint(x, z) {
  ray.set(new THREE.Vector3(x, 60, z), DOWN);
  const hits = ray.intersectObjects(OBJECTS, false);
  const terrainHit = hits.find((h) => h.object === terrain);
  const visHit = hits[0] ?? null;
  return {
    x: +x.toFixed(3), z: +z.toFixed(3),
    cell: cellAt(x, z),
    hNear: +heightNearest(x, z).toFixed(4),
    meshY: terrainHit ? +terrainHit.point.y.toFixed(4) : null,
    visY: visHit ? +visHit.point.y.toFixed(4) : null,
    visObj: visHit ? OBJ_TAG.get(visHit.object) ?? "?" : null,
  };
}

/** Horizontale Okkluder-Sonden: 8 Azimute auf Prop-Mittelhöhe. */
function probeOccluder(x, z, hNear) {
  const y = hNear + ${SONDE_H};
  const out = [];
  for (let a = 0; a < 8; a++) {
    const ang = (a * Math.PI) / 4;
    ray.set(new THREE.Vector3(x, y, z), new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang)));
    ray.far = ${SONDE_FAR};
    const hit = ray.intersectObjects(OBJECTS, false)[0] ?? null;
    out.push(hit ? { az: a, obj: OBJ_TAG.get(hit.object) ?? "?", dist: +hit.distance.toFixed(2), hitY: +hit.point.y.toFixed(2) } : null);
  }
  ray.far = 200;
  return out;
}

const details = placeDetails(FIELD, 1234, MOOR_DETAILS);
const mushAnchors = details.filter((d) => d.recipeId === "detail_mushlight");
const propBases = [
  ...placeProps(FIELD, PROP_WORLDGEN_SEED, MOOR_SET),
  ...placeProps(FIELD, PROP_WORLDGEN_SEED, RUINS_SET),
].filter((p) => p.typeId === "moor_mushroom");
const propBound = propBases.map((p) => ({ ...p, ...bindingOffsetPosition(p.typeId, p.x, p.y) }));

const raster = [];
for (let x = ${RASTER_STEP / 2}; x < 128; x += ${RASTER_STEP}) for (let z = ${RASTER_STEP / 2}; z < 128; z += ${RASTER_STEP}) raster.push({ x, z });

window.__bh = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  counts: {
    detailsAll: details.length,
    mushAnchors: mushAnchors.length,
    mushProps: propBases.length,
    raster: raster.length,
    meshTypes: world.group.children.map((c) => c.geometry?.type ?? "?"),
    detailRecipes: [...new Set(details.map((d) => d.recipeId))],
    mushAnchorSample: mushAnchors.slice(0, 3).map((m) => ({ x: +m.x.toFixed(3), y: +m.y.toFixed(3), recipeId: m.recipeId })),
  },
  /** Alle Stichproben messen. */
  measure() {
    const sets = {
      k6: [measurePoint(${K6_ANCHOR.x}, ${K6_ANCHOR.z})],
      mushAnchors: mushAnchors.map((m) => measurePoint(m.x, m.y)),
      details: details.map((d) => measurePoint(d.x, d.y)),
      mushPropsBase: propBases.map((p) => measurePoint(p.x, p.y)),
      mushPropsBound: propBound.map((p) => measurePoint(p.x, p.y)),
      raster: raster.map((p) => measurePoint(p.x, p.z)),
    };
    return sets;
  },
  /** Okkluder-Sonden (K6-Anker + alle gebundenen Pilze). */
  occluders() {
    const o = {};
    o.k6 = probeOccluder(${K6_ANCHOR.x}, ${K6_ANCHOR.z}, heightNearest(${K6_ANCHOR.x}, ${K6_ANCHOR.z}));
    o.mushPropsBound = propBound.map((p, i) => ({
      x: +p.x.toFixed(3), z: +p.z.toFixed(3),
      hNear: +heightNearest(p.x, p.z).toFixed(3),
      rays: probeOccluder(p.x, p.z, heightNearest(p.x, p.z)),
    }));
    return o;
  },
};
`;

/* Vite-Dev-Server + Playwright (Muster boden-naht-probe) ------------------- */

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("dev server nicht bereit");
}
async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

/* Statistik je Stichproben-Menge ------------------------------------------- */
function stats(points, label) {
  if (!points.length) {
    return { n: 0, label, note: "leere Menge — keine Aussage möglich" };
  }
  const div = points.map((p) => (p.visY ?? 0) - p.hNear).sort((a, b) => a - b);
  const q = (f) => +div[Math.min(div.length - 1, Math.floor(f * div.length))].toFixed(3);
  const abs = div.map(Math.abs).sort((a, b) => a - b);
  const qabs = (f) => +abs[Math.min(abs.length - 1, Math.floor(f * abs.length))].toFixed(3);
  const byObj = {};
  for (const p of points) if (p.visObj) byObj[p.visObj] = (byObj[p.visObj] ?? 0) + 1;
  const worst = [...points]
    .sort((a, b) => (b.visY ?? 0) - b.hNear - ((a.visY ?? 0) - a.hNear))
    .slice(0, 8)
    .map((p) => ({ x: p.x, z: p.z, cell: p.cell, hNear: p.hNear, meshY: p.meshY, visY: p.visY, visObj: p.visObj, div: +((p.visY ?? 0) - p.hNear).toFixed(3) }));
  const worstMeshNear = [...points]
    .sort((a, b) => b.meshY - b.hNear - (a.meshY - a.hNear))
    .slice(0, 5)
    .map((p) => ({ x: p.x, z: p.z, cell: p.cell, hNear: p.hNear, meshY: p.meshY, divMeshNear: +(p.meshY - p.hNear).toFixed(3) }));
  return {
    n: points.length,
    visObjVerteilung: byObj,
    divMin: +div[0].toFixed(3),
    divP50: q(0.5),
    divP90: q(0.9),
    divP99: q(0.99),
    divMax: +div[div.length - 1].toFixed(3),
    absDivP50: qabs(0.5),
    absDivP90: qabs(0.9),
    absDivMax: +abs[abs.length - 1].toFixed(3),
    anteilAbsOver: { m0_25: +(abs.filter((d) => d > 0.25).length / Math.max(1, abs.length)).toFixed(3), m0_5: +(abs.filter((d) => d > 0.5).length / Math.max(1, abs.length)).toFixed(3), m1: +(abs.filter((d) => d > 1).length / Math.max(1, abs.length)).toFixed(3), m2_5: +(abs.filter((d) => d > 2.5).length / Math.max(1, abs.length)).toFixed(3) },
    worstTop: worst,
    worstMeshVsNearest: worstMeshNear,
    label,
  };
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
  await context.route("**/src/render3d/main.ts*", (route) => route.fulfill({ status: 200, contentType: "text/javascript", body }));
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (/Failed to load resource/.test(m.text())) return;
    if (/rock-wall|Texture/.test(m.text())) return; // Wandtextur 404 im Dev-Server (bitgleich, dokumentiert)
    result.errors.push(`console.${m.type()}: ${m.text()}`);
  });
  await page.goto(`${BASE}/src/render3d/index.html?bodenhoehe=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__bh), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__bh.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.counts = await page.evaluate(() => window.__bh.counts);

  const sets = await page.evaluate(() => window.__bh.measure());
  for (const [k, v] of Object.entries(sets)) result.sets[k] = v;
  result.okkluder = await page.evaluate(() => window.__bh.occluders());
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

/* Auswertung (Regeln vor der Messung fixiert) ------------------------------- */

if (Object.keys(result.sets).length) {
  for (const [k, v] of Object.entries(result.sets)) result.stats[k] = stats(v, k);
  const k6 = result.sets.k6?.[0];
  result.k6Befund = k6
    ? { ...k6, div: +(k6.visY ?? 0) - k6.hNear, okkluder: result.okkluder.k6 }
    : null;
  // Entscheidungskriterium K1 (vor dem Lauf fixiert): systematische Divergenz
  // liegt vor, wenn ≥ 1 % der Raster-Punkte |div| > 0,5 m haben ODER der
  // K6-Anker selbst |div| > 0,5 m zeigt. Sonst: heightNearest ≙ gerenderte
  // Oberfläche — dann ist der K6-Befund NICHT Höhen-Sampling, und K2 wählt
  // den Hebel aus den Okkluder-Sonden (Kamera-Sicht).
  const r = result.stats.raster ?? {};
  const rasterOver = (r.anteilAbsOver?.m0_5 ?? 0) >= 0.01;
  const k6Over = Math.abs(result.k6Befund?.div ?? 0) > 0.5;
  result.verdict = {
    rasterAbsOver0_5: r.anteilAbsOver?.m0_5 ?? null,
    k6Div: result.k6Befund?.div ?? null,
    systematischeDivergenz: rasterOver || k6Over,
    regel: "≥ 1 % Raster-Punkte |div| > 0,5 m ODER |K6-div| > 0,5 m",
  };
  result.pass = result.rendererValid && result.errors.length === 0;
} else {
  result.pass = false;
}

writeFileSync(join(OUT, `bodenhoehe-probe-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(
  JSON.stringify(
    {
      renderer: result.rendererString,
      counts: result.counts,
      k6Befund: result.k6Befund,
      verdict: result.verdict,
      stats: Object.fromEntries(
        Object.entries(result.stats).map(([k, s]) => [
          k,
          { n: s.n, absDivP50: s.absDivP50, absDivP90: s.absDivP90, absDivMax: s.absDivMax, anteil: s.anteilAbsOver },
        ]),
      ),
      errors: result.errors,
      pass: result.pass,
    },
    null,
    2,
  ),
);
process.exit(result.pass ? 0 : 1);
