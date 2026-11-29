/**
 * m11-fx-shapes-probe.mjs — Lane m11-render3d-fx-shapes (K1/K5).
 *
 * Nachfolge-Probe der Lanes m11-weapon-fx-zielbild (Kern-Farbe) und
 * m11-evo-shape-form (Formmetrik): misst ALLE 12 Waffen-/Evo-Signaturen
 * (6 Basis-Shots + 6 Evo-Signaturen) im Zielszene-Harness:
 *  - KERN-Farbe: Mittel der hellsten 25 % Diff-Pixel (Muster
 *    m11-weapon-fx-zielbild-probe) + Kern-Chroma = max−min Kanal (0..1) —
 *    Neutralton-Konvergenz-Tor (frost/eternal_winter/soul_beacon Vorher
 *    ≈ 0.00–0.05, Ziel > 0.05).
 *  - NEAR-WHITE: Anteil r>=235 & g>=150 & b>=150 in der Region (Korridor
 *    <= 4.16 %, Pin der Vorgänger-Lane).
 *  - FORMMETRIK: normalisiertes Radialprofil (6 Bins) + Azimutprofil (12 Bins)
 *    der Diff-Luma, Anisotropie, paarweise Distanz (forminvariant gegen
 *    Größe/Intensität — Muster m11-evo-shape-probe, Gate 0.20).
 *  - QUAD-ANZAHL: fx.metrics.liveQuads je Standbild (Mehr-Quad-Pfad-Kontrolle).
 *
 * Aufruf: node scripts/m11-fx-shapes-probe.mjs [--tag vorher|nachher] [--shots]
 *   --tag    Dateiname-Suffix des JSON (default: ist)
 *   --shots  schreibt je-Signatur-Crops zusätzlich nach
 *            shots/abnahme/m11-fx-shapes-<id>.png
 * Belege: ~/games/.evidence/m11-render3d-fx-shapes/
 *           fx-shapes-probe-<tag>.json, still-<id>.png, crop-<id>.png
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(homedir(), "games/.evidence/m11-render3d-fx-shapes");
const PORT = 9000 + Math.floor(Math.random() * 900); // hoher Bereich: Lanes nutzen 6460+200 kollidierend
const BASE = `http://127.0.0.1:${PORT}`;

const argTag = process.argv.includes("--tag")
  ? process.argv[process.argv.indexOf("--tag") + 1]
  : "ist";
const wantShots = process.argv.includes("--shots");

/** Paarweise-Distanz-Schwelle (Muster m11-evo-shape-form, Gate 0.20). */
export const SHAPE_DIST_GATE = 0.2;
/** Kern-Chroma-Schwelle gegen Neutralton-Konvergenz (Lane-Briefing). */
export const CORE_CHROMA_GATE = 0.05;
/** Near-White-Korridor (Pin der Vorgänger-Lane m11-weapon-fx-zielbild). */
export const NEAR_WHITE_GATE = 4.16;

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null;
}

const result = {
  script: "scripts/m11-fx-shapes-probe.mjs",
  at: new Date().toISOString(),
  tag: argTag,
  scenario: "ZIELSZENE (Nacht-Moor-Diorama) + FxLayer: alle 12 Waffen-/Evo-Signaturen einzeln, Kern-Farbe + Formmetrik + Quad-Anzahl",
  zielszene: { seed: 90211, cam: "ZIELSZENE_CAM_GAME (main.ts CAM_SETUP.game)", res: "1280x720" },
  gates: { shapeDist: SHAPE_DIST_GATE, coreChroma: CORE_CHROMA_GATE, nearWhite: NEAR_WHITE_GATE },
  inventory: null,
  plans: null,
  effects: {},
  pairDist: null,
  pairMinDist: null,
  coreChroma: null,
  rendererString: null,
  rendererValid: false,
  glbJobs: {},
  checks: {},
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
 * Kern-Farbe + Near-White in der Effekt-Region (Diff gegen Baseline; Muster
 * m11-weapon-fx-zielbild-probe): Luma-Diff-Gewicht, KERN = Mittel der hellsten
 * 25 % Diff-Pixel (der flächige Centroid wird vom dunklen Falloff-Rand zum
 * Neutralton verzerrt), Near-White auf dem MIT-Effekt-Frame.
 */
async function coreStats(baselineUrl, withUrl, xM, zM, sizeM, heightM) {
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
  let rs = 0, gs = 0, bs = 0, wsum = 0, nw = 0, n = 0, effPx = 0;
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const dr = d2[i] - d1[i], dg = d2[i + 1] - d1[i + 1], db = d2[i + 2] - d1[i + 2];
      const w = dr + dg + db;
      if (w > wsum) wsum = w;
      if (w > 12) { effPx++; rs += dr; gs += dg; bs += db; }
      n++;
      if (d2[i] >= 235 && d2[i + 1] >= 150 && d2[i + 2] >= 150) nw++;
    }
  }
  const coreCut = wsum * 0.75;
  let crs = 0, cgs = 0, cbs = 0, cn = 0;
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const dr = d2[i] - d1[i], dg = d2[i + 1] - d1[i + 1], db = d2[i + 2] - d1[i + 2];
      if (dr + dg + db >= coreCut) { crs += dr; cgs += dg; cbs += db; cn++; }
    }
  }
  const csum = crs + cgs + cbs || 1;
  const kr = crs / csum, kg = cgs / csum, kb = cbs / csum;
  const kmax = Math.max(kr, kg, kb), kmin = Math.min(kr, kg, kb);
  return {
    center: { sx: Math.round(p.sx), sy: Math.round(p.sy) },
    region: { x0, y0, x1: xE, y1: yE },
    core: { r: +kr.toFixed(3), g: +kg.toFixed(3), b: +kb.toFixed(3), px: cn },
    coreChroma: +(kmax - kmin).toFixed(4),
    effectPx: effPx,
    regionPx: n,
    nearWhitePct: +((nw / n) * 100).toFixed(3),
  };
}

/**
 * FORMMETRIK (Muster m11-evo-shape-probe, forminvariant): normalisiertes
 * Radialprofil (6 Bins) + Azimutprofil (12 Bins) der Diff-Luma, Anisotropie.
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
  let total = 0;
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const w = (d2[i] - d1[i]) + (d2[i + 1] - d1[i + 1]) + (d2[i + 2] - d1[i + 2]);
      if (w <= 0) continue;
      const nx = (x - p.sx) / half, ny = (y - p.sy) / half;
      const d = Math.hypot(nx, ny);
      if (d > 1) continue;
      radial[Math.min(RAD_BINS - 1, (d * RAD_BINS) | 0)] += w;
      let a = Math.atan2(ny, nx);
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
  return { radial: normVec.slice(0, RAD_BINS), azimuthal: normVec.slice(RAD_BINS), anisotropy };
}

window.__fxshapes = {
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
    return [id, { core: p.core, r: +p.r.toFixed(3), g: +p.g.toFixed(3), b: +p.b.toFixed(3), planChroma: +(Math.max(p.r, p.g, p.b) - Math.min(p.r, p.g, p.b)).toFixed(4), size: +p.size.toFixed(2), ttl: p.ttl, intensity: p.intensity, height: p.height, evolution: p.evolution, shape: p.shape, form: p.form ?? null, variant: p.variant ?? null }];
  })),
  capture: () => canvas.toDataURL("image/png"),
  /** Ein Effekt allein: auf Verlöschen warten, spawnen, n Frames, Capture-URL.
   * Re-Baseline-Konvention (K5, Probe-Edit 2): die Baseline wird VOR dem
   * Spawn frisch je Effekt aufgenommen — Szenen-Anim (Lantern-Flackern, Wasser)
   * zwischen Baseline und Effekt-Capture läuft nur noch über die kurze
   * Capture-Wartezeit statt über Warteschleifen (Vorher-Messung war dadurch
   * zum Neutralton kontaminiert). */
  async stillFor(id, frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 400) await new Promise((r) => setTimeout(r, 16));
    const plan = weaponVfxPlan(id);
    const baseline = canvas.toDataURL("image/png");
    // 3.0 m seitlich des Helden (bewährte Position der Vorgänger-Lanes):
    // außerhalb des warmen Laternen-Pools.
    fx.spawnWeaponFx(plan, heroX + 3.0, heroZ + 1.8, 7);
    for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    return { url: canvas.toDataURL("image/png"), quads: fx.metrics.liveQuads, baseline };
  },
  coreStats,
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
  await page.waitForFunction(() => Boolean(window.__fxshapes), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__fxshapes.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.inventory = await page.evaluate(() => window.__fxshapes.inventory());
  result.plans = await page.evaluate(() => window.__fxshapes.plans());
  const hero = await page.evaluate(() => window.__fxshapes.hero());
  result.hero = hero;

  await page.evaluate(() => window.__fxshapes.propsReady);

  // Baseline-Standbild (ohne Effekte) für die Diff-Messung.
  const baselineUrl = await page.evaluate(() => window.__fxshapes.capture());

  // Je Signatur ein Standbild + Kern-Farbe + Formmetrik (feste Position,
  // Capture-Frames je Art: Shots kurze TTL → 2 Frames, Evos 6 — wie die
  // Vorgänger-Lane; Re-Baseline je Effekt gegen Szenen-Anim-Kontamination).
  const ids = Object.keys(result.plans);
  const stills = {};
  for (const id of ids) {
    const plan = result.plans[id];
    const { url, quads, baseline } = await page.evaluate(
      ([i, frames]) => window.__fxshapes.stillFor(i, frames),
      [id, plan.evolution ? 6 : 1], // Shots: 1 Frame — TTL 0.14 s ist bei 2 Frames teils schon abgelaufen (thorn-Befund K5)
    );
    stills[id] = url;
    saveDataUrl(url, join(OUT, `still-${id}.png`));
    saveDataUrl(baseline, join(OUT, `baseline-${id}.png`));
    const core = await page.evaluate(
      async ([b, w, x, z, s, h]) => window.__fxshapes.coreStats(b, w, x, z, s, h),
      [baseline, url, hero.x + 3.0, hero.z + 1.8, plan.size, plan.height],
    );
    const shape = await page.evaluate(
      async ([b, w, x, z, s, h]) => window.__fxshapes.shapeStats(b, w, x, z, s, h),
      [baseline, url, hero.x + 3.0, hero.z + 1.8, plan.size, plan.height],
    );
    result.effects[id] = { ...core, ...shape, quadCount: quads, evolution: plan.evolution, form: plan.form, variant: plan.variant };

    // Je-Signatur-Crop (300x300 Volllösung um das Effekt-Zentrum).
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
    }, [url, core, CS]);
    saveDataUrl(crop, join(OUT, `crop-${id}.png`));
    if (wantShots) {
      const shotsDir = join(REPO, "shots/abnahme");
      mkdirSync(shotsDir, { recursive: true });
      saveDataUrl(crop, join(shotsDir, `m11-fx-shapes-${id}.png`));
    }
  }

  // Paarweise-Distanzen (L2 über die normierten Kennzahl-Vektoren, alle 12).
  const dist = {};
  let minDist = Infinity;
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = [...result.effects[ids[i]].radial, ...result.effects[ids[i]].azimuthal];
      const b = [...result.effects[ids[j]].radial, ...result.effects[ids[j]].azimuthal];
      const d = +Math.hypot(...a.map((v, k) => v - b[k])).toFixed(4);
      dist[`${ids[i]}~${ids[j]}`] = d;
      if (d < minDist) minDist = d;
    }
  }
  result.pairDist = dist;
  result.pairMinDist = Number.isFinite(minDist) ? minDist : null;

  // Kern-Chroma je Id (Neutralton-Konvergenz-Tor).
  result.coreChroma = Object.fromEntries(ids.map((id) => [id, result.effects[id].coreChroma]));
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

/* 3) Ist-Bewertung (Schwellen fixiert im Lane-Briefing; der Test pinnt sie) - */

if (result.effects && Object.keys(result.effects).length === 12) {
  const neutral = ["frost", "eternal_winter", "soul_beacon"];
  const chromaOk = neutral.map((id) => result.effects[id]?.coreChroma ?? 0);
  const nwMax = Math.max(...Object.values(result.effects).map((e) => e.nearWhitePct));
  result.checks = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    jsErrors: { pass: result.errors.length === 0, value: result.errors.length },
    coreChromaNeutral: {
      pass: chromaOk.every((c) => c > CORE_CHROMA_GATE),
      value: Object.fromEntries(neutral.map((id) => [id, result.effects[id]?.coreChroma ?? 0])),
      limit: CORE_CHROMA_GATE,
      note: "Kern-Chroma frost/eternal_winter/soul_beacon > 0.05 (Neutralton-Konvergenz)",
    },
    nearWhite: {
      pass: nwMax <= NEAR_WHITE_GATE,
      value: nwMax,
      limit: NEAR_WHITE_GATE,
      note: "Near-White aller 12 Signaturen <= 4.16 %",
    },
    pairMinDist: {
      pass: result.pairMinDist >= SHAPE_DIST_GATE,
      value: result.pairMinDist,
      limit: SHAPE_DIST_GATE,
      note: "12/12 Signaturen paarweise form-unterscheidbar (Gate 0.20, Muster evo-shape-form)",
    },
  };
  result.pass = Object.values(result.checks).every((c) => c.pass);
}

writeFileSync(join(OUT, `fx-shapes-probe-${argTag}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, renderer: result.rendererString, pairMinDist: result.pairMinDist, coreChroma: result.coreChroma, checks: result.checks, errors: result.errors }, null, 2));
process.exit(0); // Ist-Dokumentation: der Lane-Test pinned die Schwellen, Probe dokumentiert
