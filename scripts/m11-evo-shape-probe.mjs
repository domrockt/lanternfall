/**
 * m11-evo-shape-probe.mjs — Lane m11-render3d-evo-shape-form (K1/K4).
 *
 * Misst die SIGNATURFORM der 6 Evo-Signaturen im Zielszene-Harness
 * (Nacht-Moor-Diorama, Verdrahtung 1:1 createZielszeneRenderer + fx.update —
 * Muster scripts/m11-weapon-fx-zielbild-probe.mjs, Vite-Dev-Server +
 * Route-Interception von main.ts, Schmiede-GLBs aus .assetforge/done).
 *
 * Problem (Übergabe aus m11-render3d-weapon-fx-zielbild, art-director R2
 * Note 2.5): alle 6 Evo-Signaturen nutzen denselben radialen Quad-Glow —
 * die 2D-SignaturFORM (EVOLUTION_SIGNATURES.shape) steuert nur die TTL-Rampe.
 *
 * SHAPE-KENNZZAHL (forminvariant gegen Größe/Intensität):
 *  - Diff (mit - ohne Effekt) im Effekt-Region-Rechteck, Gewicht = Luma-Diff,
 *  - Koordinaten um den projizierten Effekt-Zentrum normalisiert (Einheits-
 *    kreuz/Radius 1 = Region-Halbbreite),
 *  - Radialprofil: 6 Bins über d = 0..1 (normierte Distanz),
 *  - Azimutprofil: 12 Bins über den Vollwinkel (Fängt Anisotropie: Beam
 *    vertikal, Splitter-Speichen, Wisp-Aufstieg),
 *  - Kennzahl-Vektor = [radial, azimut] L2-normiert,
 *  - Paarweise Distanz = euklidisch; Tore vergleichen gegen FESTE Schwelle.
 *
 * Tore (Grenze VOR dem Lauf fixiert, siehe Lane-Doku):
 *  - rendererValid (kein SwiftShader), 0 JS-Fehler,
 *  - pairMinDist >= 0.20 (nachher) — vorher wird der Ist-Stand dokumentiert,
 *  - Form-Rezept-Abgleich (nachher): plan.form je Evo wie im Mapping.
 *
 * Aufruf: node scripts/m11-evo-shape-probe.mjs [--tag vorher|nachher] [--shots]
 *   --tag    Dateiname-Suffix des JSON (default: ist)
 *   --shots  schreibt je-Evo-Crops zusätzlich nach shots/abnahme/m11-evo-shape-<id>.png
 * Belege: ~/games/.evidence/m11-render3d-evo-shape-form/
 *           evo-shape-probe-<tag>.json, still-<id>.png, crop-<id>.png
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(homedir(), "games/.evidence/m11-render3d-evo-shape-form");
const PORT = 6460 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;

const argTag = process.argv.includes("--tag")
  ? process.argv[process.argv.indexOf("--tag") + 1]
  : "ist";
const wantShots = process.argv.includes("--shots");

/** Paarweise-Distanz-Schwelle (fixiert vor dem Vorher-Lauf, Lane-Doku K1). */
export const SHAPE_DIST_GATE = 0.2;

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null;
}

const result = {
  script: "scripts/m11-evo-shape-probe.mjs",
  at: new Date().toISOString(),
  tag: argTag,
  scenario: "ZIELSZENE (Nacht-Moor-Diorama) + FxLayer: 6 Evo-Signaturen einzeln, Shape-Kennzahl (radial/azimutal, normalisiert)",
  zielszene: { seed: 90211, cam: "ZIELSZENE_CAM_GAME (main.ts CAM_SETUP.game)", res: "1280x720" },
  gateDist: SHAPE_DIST_GATE,
  inventory: null,
  plans: null,
  evos: {},
  pairDist: null,
  pairMinDist: null,
  rendererString: null,
  rendererValid: false,
  glbJobs: {},
  gates: {},
  pass: false,
  errors: [],
};

for (const f of ["src/render3d/fx.ts", "src/render3d/weaponsVfx.ts", "src/render3d/zielszene.ts"]) {
  if (!existsSync(join(REPO, f))) {
    console.error(`FEHLER: ${f} fehlt — im falschen Verzeichnis?`);
    process.exit(1);
  }
}

/* 1) Probe-Entry (wird per Route-Interception statt main.ts serviert) ------ */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { FxLayer, FX_CAP_DEFAULT, FX_LOD } from "${BASE}/src/render3d/fx.ts";
import { WEAPON_VFX_IDS, weaponVfxPlan, WEAPON_VFX_CORE_MIX, WEAPON_VFX_INTENSITY } from "${BASE}/src/render3d/weaponsVfx.ts";
import { EVOLUTION_SIGNATURES } from "${BASE}/src/gfx/gen-fx.ts";
import { SimEventRing } from "${BASE}/src/sim/events.ts";
import {
  buildZielszeneLayout, createZielszeneSource, ZIELSZENE_CAM_GAME, ZIELSZENE_RES_W, ZIELSZENE_RES_H,
} from "${BASE}/src/render3d/zielszene.ts";
import { WorldField, heightNearest } from "${BASE}/src/render3d/worldfield";
import { LightsRig } from "${BASE}/src/render3d/lights";
import { PostPipeline } from "${BASE}/src/render3d/post";
import { BillboardLayer } from "${BASE}/src/render3d/billboards";
import { DetailLayer } from "${BASE}/src/render3d/details";
import { PropFieldGltf } from "${BASE}/src/render3d/propsGltf";
import { biomeWeights } from "${BASE}/src/worldgen/biome";
import { WORLD_SEED } from "${BASE}/src/render3d/terrain";

// --- Szene: 1:1 createZielszeneRenderer (zielszene.ts, nur konsumiert) ---
const W = ZIELSZENE_RES_W, H = ZIELSZENE_RES_H;
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
{
  const gl = renderer.getContext();
  gl.disable(gl.DITHER); // Probe-seitig (Muster weapon-fx-zielbild-probe)
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov, W / H, 0.5, 300);

const layout = buildZielszeneLayout();
const source = createZielszeneSource(layout);
const sim = source.view;
const lights = new LightsRig(scene);
const post = new PostPipeline(renderer, W, H);
const world = new WorldField(null);
scene.add(world.group);
const details = new DetailLayer();
scene.add(details.group);
const props = new PropFieldGltf(sim.playerX, sim.playerZ);
scene.add(props.group);
const billboards = new BillboardLayer(sim, scene);
const ring = new SimEventRing(64);
const fx = new FxLayer(scene, ring);

const biomeScratch = new Float32Array(3);
const heroX = sim.playerX, heroZ = sim.playerZ;
const evoIds = WEAPON_VFX_IDS.filter((id) => weaponVfxPlan(id).evolution);

// --- Frame-Loop (createZielszeneRenderer + fx.update — der Spiel-Pfad) ---
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  renderer.info.reset();
  source.advance(dt);
  lights.update(sim.playerX, sim.playerZ, 0);
  lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  billboards.update(sim, lights.lantern.position, 0);
  fx.update(dt, camera);

  const groundY = heightNearest(sim.playerX, sim.playerZ);
  const tilt = ((ZIELSZENE_CAM_GAME.tiltDeg ?? 50) * Math.PI) / 180;
  const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
  const texel = (2 * dist * Math.tan(((ZIELSZENE_CAM_GAME.fov ?? 25) * Math.PI) / 360)) / H;
  const sx = Math.round(sim.playerX / texel) * texel;
  const sz = Math.round(sim.playerZ / texel) * texel;
  camera.position.set(sx, groundY + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = ZIELSZENE_CAM_GAME.fov ?? 25;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, groundY + (ZIELSZENE_CAM_GAME.lift ?? 0.6), sz);
  world.update(camera.position, lights.lantern.position, 0);
  details.update(camera.position, new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), 0);
  post.render(scene, camera);
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);

// --- Messhelfer ---
function project(xM, yM, zM) {
  const v = new THREE.Vector3(xM, yM, zM).project(camera);
  const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
  const fov = ZIELSZENE_CAM_GAME.fov ?? 25;
  const ppm = (H / 2) / (dist * Math.tan((fov * Math.PI) / 360));
  return { sx: (v.x * 0.5 + 0.5) * W, sy: (-v.y * 0.5 + 0.5) * H, ppm };
}
function toCanvas(dataUrl) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = dataUrl; });
}

/**
 * SHAPE-KENNZZAHL: normalisiertes Radialprofil (6 Bins) + Azimutprofil (12
 * Bins) der Diff-Luma in der Effekt-Region. Forminvariant gegen Groesse und
 * Intensitaet (Vektor L2-normiert) — misst nur die GRUNDFORM.
 */
async function shapeStats(baselineUrl, withUrl, xM, zM, sizeM, heightM) {
  const base = await toCanvas(baselineUrl);
  const withI = await toCanvas(withUrl);
  const c1 = document.createElement("canvas"); c1.width = W; c1.height = H;
  const c2 = document.createElement("canvas"); c2.width = W; c2.height = H;
  const x1 = c1.getContext("2d"), x2 = c2.getContext("2d");
  x1.drawImage(base, 0, 0); x2.drawImage(withI, 0, 0);
  const d1 = x1.getImageData(0, 0, W, H).data;
  const d2 = x2.getImageData(0, 0, W, H).data;
  const p = project(xM, heightNearest(xM, zM) + heightM, zM);
  const half = Math.max(24, Math.round((sizeM / 2) * p.ppm * 1.15));
  const x0 = Math.max(0, Math.round(p.sx) - half), xE = Math.min(W, Math.round(p.sx) + half);
  const y0 = Math.max(0, Math.round(p.sy) - half), yE = Math.min(H, Math.round(p.sy) + half);
  const RAD_BINS = 6, AZI_BINS = 12;
  const radial = new Float64Array(RAD_BINS);
  const azim = new Float64Array(AZI_BINS);
  let total = 0, effPx = 0;
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const w = (d2[i] - d1[i]) + (d2[i + 1] - d1[i + 1]) + (d2[i + 2] - d1[i + 2]);
      if (w <= 0) continue;
      effPx++;
      // Normalisiert um das Effekt-Zentrum: 1 = Region-Halbbreite (x UND y —
      // die perspektivische Foreshortening ist je Evo identisch).
      const nx = (x - p.sx) / half, ny = (y - p.sy) / half;
      const d = Math.hypot(nx, ny);
      if (d > 1) continue;
      radial[Math.min(RAD_BINS - 1, (d * RAD_BINS) | 0)] += w;
      let a = Math.atan2(ny, nx); // -pi..pi
      a = (a + Math.PI * 2) % (Math.PI * 2);
      azim[Math.min(AZI_BINS - 1, (a / (Math.PI * 2) * AZI_BINS) | 0)] += w;
      total += w;
    }
  }
  const vec = [...radial, ...azim];
  const norm = Math.hypot(...vec) || 1;
  const normVec = vec.map((v) => +(v / norm).toFixed(5));
  const aziMean = total / AZI_BINS || 1;
  const anisotropy = +(Math.max(...azim) / aziMean).toFixed(3);
  return {
    center: { sx: Math.round(p.sx), sy: Math.round(p.sy) },
    region: { x0, y0, x1: xE, y1: yE },
    effectPx: effPx,
    radial: normVec.slice(0, RAD_BINS),
    azimuthal: normVec.slice(RAD_BINS),
    anisotropy,
    nearWhitePct: null,
  };
}

window.__evoshape = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  propsReady: props.ready,
  fxConstants: { FX_CAP_DEFAULT, FX_LOD, WEAPON_VFX_INTENSITY, WEAPON_VFX_CORE_MIX },
  hero: () => ({ x: heroX, z: heroZ }),
  inventory: () => ({
    enemies: layout.enemies.length, vignette: layout.vignette.members.length,
    mushrooms: layout.mushrooms.length, pond: layout.pond, seed: layout.seed,
  }),
  plans: () => Object.fromEntries(WEAPON_VFX_IDS.map((id) => {
    const p = weaponVfxPlan(id);
    return [id, { core: p.core, r: +p.r.toFixed(3), g: +p.g.toFixed(3), b: +p.b.toFixed(3), size: +p.size.toFixed(2), ttl: p.ttl, intensity: p.intensity, height: p.height, evolution: p.evolution, shape: p.shape, form: p.form ?? null, variant: p.variant ?? null }];
  })),
  capture: () => canvas.toDataURL("image/png"),
  /** Ein Evo allein: auf Verlöschen warten, spawnen, n Frames, Capture-URL. */
  async stillFor(id, frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 400) await new Promise((r) => setTimeout(r, 16));
    const plan = weaponVfxPlan(id);
    // 3.0 m seitlich des Helden (bewährte Position aus weapon-fx-zielbild):
    // außerhalb des warmen Laternen-Pools.
    fx.spawnWeaponFx(plan, heroX + 3.0, heroZ + 1.8, 7);
    for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    return canvas.toDataURL("image/png");
  },
  shapeStats,
  metrics: () => ({ ...fx.metrics }),
};
`;

/* 2) Vite-Dev-Server + Playwright ------------------------------------------ */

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
function saveDataUrl(dataUrl, path) {
  writeFileSync(path, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

  // Schmiede-GLBs per Route-Interception (wie m11-zielszene-probe).
  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = glbJobDir(name);
    result.glbJobs[name] = dir ?? "FEHLT";
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });

  // main.ts (fremder Claim, Auto-Boot) wird NICHT editiert: der Probe ersetzt
  // die Modellanfrage durch den Probe-Entry oben.
  await context.route("**/src/render3d/main.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body }),
  );

  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html?zielszene=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__evoshape), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__evoshape.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.inventory = await page.evaluate(() => window.__evoshape.inventory());
  result.plans = await page.evaluate(() => window.__evoshape.plans());
  const hero = await page.evaluate(() => window.__evoshape.hero());
  result.hero = hero;

  await page.evaluate(() => window.__evoshape.propsReady);

  // Baseline-Standbild (ohne Effekte) für die Diff-Messung.
  const baselineUrl = await page.evaluate(() => window.__evoshape.capture());

  // Je Evo ein Standbild + Shape-Kennzahl (feste Position, fixe Frames).
  const evoIds = Object.keys(result.plans).filter((k) => result.plans[k].evolution);
  const stills = {};
  for (const id of evoIds) {
    const plan = result.plans[id];
    const url = await page.evaluate((i) => window.__evoshape.stillFor(i, 6), id);
    stills[id] = url;
    saveDataUrl(url, join(OUT, `still-${id}.png`));
    const stats = await page.evaluate(
      async ([b, w, x, z, s, h]) => window.__evoshape.shapeStats(b, w, x, z, s, h),
      [baselineUrl, url, hero.x + 3.0, hero.z + 1.8, plan.size, plan.height],
    );
    result.evos[id] = stats;

    // Je-Evo-Crop (300x300 Volllösung um das Effekt-Zentrum) für Kontaktbogen.
    const CS = 300;
    const crop = await page.evaluate(async ([url2, st, cs]) => {
      const img = await (new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url2; }));
      const c = document.createElement("canvas");
      c.width = cs; c.height = cs;
      const ctx = c.getContext("2d");
      const sx = Math.max(0, Math.min(1280 - cs, st.center.sx - cs / 2));
      const sy = Math.max(0, Math.min(720 - cs, st.center.sy - cs / 2));
      ctx.drawImage(img, sx, sy, cs, cs, 0, 0, cs, cs);
      return c.toDataURL("image/png");
    }, [url, stats, CS]);
    saveDataUrl(crop, join(OUT, `crop-${id}.png`));
    if (wantShots) {
      const shotsDir = join(REPO, "shots/abnahme");
      mkdirSync(shotsDir, { recursive: true });
      saveDataUrl(crop, join(shotsDir, `m11-evo-shape-${id}.png`));
    }
  }

  // Paarweise-Distanzen (L2 über die normierten Kennzahl-Vektoren).
  const dist = {};
  let minDist = Infinity;
  for (let i = 0; i < evoIds.length; i++) {
    for (let j = i + 1; j < evoIds.length; j++) {
      const a = [...result.evos[evoIds[i]].radial, ...result.evos[evoIds[i]].azimuthal];
      const b = [...result.evos[evoIds[j]].radial, ...result.evos[evoIds[j]].azimuthal];
      const d = +Math.hypot(...a.map((v, k) => v - b[k])).toFixed(4);
      dist[`${evoIds[i]}~${evoIds[j]}`] = d;
      if (d < minDist) minDist = d;
    }
  }
  result.pairDist = dist;
  result.pairMinDist = Number.isFinite(minDist) ? minDist : null;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

/* 3) Tore ------------------------------------------------------------------ */

if (result.pairMinDist !== null) {
  result.gates = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    jsErrors: { pass: result.errors.length === 0, value: result.errors.length },
    pairMinDist: {
      value: result.pairMinDist,
      limit: SHAPE_DIST_GATE,
      pass: result.pairMinDist >= SHAPE_DIST_GATE,
      note: "6/6 Evo paarweise unterscheidbar in der Shape-Kennzahl (Schwelle fixiert vor dem Vorher-Lauf)",
    },
    formRecipe: {
      pass: null,
      note: "plan.form je Evo folgt dem Rezept (nur nachher bewertbar; vorher ohne form-Feld)",
    },
  };
  result.pass = Object.values(result.gates).filter((g) => g.pass !== null).every((g) => g.pass);
}

writeFileSync(join(OUT, `evo-shape-probe-${argTag}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
