/**
 * m11-weapon-fx-zielbild-probe.mjs — Lane m11-render3d-weapon-fx-zielbild (K1/K3).
 *
 * Sichtet UND misst die 6 Waffen-Schuss- + 6 Evo-Signaturen IM Nacht-Moor-
 * Diorama (ZIELSZENE, Konstanten aus src/render3d/zielszene.ts KONSUMIERT —
 * die Datei selbst wird nicht editiert, Claim m11-zielszene-minute25-ref).
 * Die Szene-Verdrahtung folgt 1:1 createZielszeneRenderer() (zielszene.ts),
 * ergänzt um den Frame-Loop-Aufruf fx.update(dt, camera) — genau der Pfad,
 * den main.ts nach dem weapon-vfx-bind-Merge fährt.
 *
 * Muster wie scripts/m11-zielszene-probe.mjs: Vite-Dev-Server im Repo, main.ts
 * wird per Route-Interception durch den Probe-Entry ersetzt (KEIN Edit an
 * main.ts — fremder Claim); Schmiede-GLBs per Route-Interception.
 *
 * Messungen je Effekt (Standbild, ohne Beschriftung):
 *  - Farb-Schwerpunkt: Diff gegen dasselbe Standbild OHNE Effekt (additiver
 *    Beitrag isoliert den Effektton vom Moor-Untergrund; Gewicht = Luma-Diff),
 *  - Near-White-Anteil der Effekt-Region (r≥235 ∧ g≥150 ∧ b≥150, v1-Hebel),
 *  - Region = Projektion des Effekt-Zentrums ± (size/2)·ppm·1.15.
 *
 * Plus: Gruppen-Standbilder (6 Waffen im Bogen / 6 Evo im Bogen) für den
 * Kontaktbogen gegen Wissen/zielbild/ZIELBILD.png + REF-effekt-winter.png,
 * Near-White des Gesamtframes, JS-Frame-Zeiten (fx/total, p95 über 120 Frames
 * mit Respawn — KEINE FPS-/Echtzeit-Messung, feste Substeps → ohne flock),
 * FX-Caps/LOD-Konstanten (unverändert-Beleg), WebGL-Renderer-String.
 *
 * Aufruf: node scripts/m11-weapon-fx-zielbild-probe.mjs
 * Belege: ~/games/.evidence/m11-render3d-weapon-fx-zielbild/
 *           weapon-fx-zielbild-probe.json, still-<id>.png, gruppe-*.png,
 *           sheet-*.png (Kontaktbogen 3x2, ohne Beschriftung)
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(homedir(), "games/.evidence/m11-render3d-weapon-fx-zielbild");
const PORT = 6460 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null;
}

const result = {
  script: "scripts/m11-weapon-fx-zielbild-probe.mjs",
  at: new Date().toISOString(),
  entry: `${BASE}/src/render3d/index.html?zielszene=1`,
  scenario: "ZIELSZENE (Nacht-Moor-Diorama) + FxLayer: 6 Waffen-Schüsse im Bogen, 6 Evo-Signaturen im Bogen, je Effekt ein Standbild",
  zielszene: { seed: 90211, cam: "ZIELSZENE_CAM_GAME (main.ts CAM_SETUP.game)", res: "1280x720" },
  inventory: null,
  plans: null,
  effects: {},
  groups: {},
  steady: null,
  fxConstants: null,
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
import { FxLayer, FX_CAP_DEFAULT, FX_LOD, FX_HIT_SIZE_GAIN } from "${BASE}/src/render3d/fx.ts";
import { WEAPON_VFX_IDS, weaponVfxPlan, WEAPON_VFX_CORE_MIX, WEAPON_VFX_INTENSITY } from "${BASE}/src/render3d/weaponsVfx.ts";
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
  gl.disable(gl.DITHER); // Probe-seitig (Muster weaponvfx-probe, K5-Hinweis)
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
const wvfxIds = WEAPON_VFX_IDS.filter((id) => !weaponVfxPlan(id).evolution);
const evoIds = WEAPON_VFX_IDS.filter((id) => weaponVfxPlan(id).evolution);

/** Rund-Positionen um den Helden (Bogen, deterministisch). */
function posOnArc(i, count, radiusM, startDeg, endDeg) {
  const a = ((startDeg + ((endDeg - startDeg) * i) / Math.max(1, count - 1)) * Math.PI) / 180;
  return { x: heroX + Math.cos(a) * radiusM, z: heroZ + Math.sin(a) * radiusM };
}
function spawnAllWeapons() {
  wvfxIds.forEach((id, i) => {
    const p = posOnArc(i, wvfxIds.length, 3.2, 150, 390);
    fx.spawnWeaponFx(weaponVfxPlan(id), p.x, p.z, 21 + i);
  });
}
function spawnAllEvos() {
  evoIds.forEach((id, i) => {
    const p = posOnArc(i, evoIds.length, 4.4, 160, 380);
    fx.spawnWeaponFx(weaponVfxPlan(id), p.x, p.z, 51 + i);
  });
}

// --- Frame-Loop (createZielszeneRenderer + fx.update — der Spiel-Pfad) ---
let last = performance.now();
/** Mess-Fenster-Zustand (steady): { count, respawnEvery, which, tick, frames, res } | null */
let steadyState = null;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  renderer.info.reset();
  source.advance(dt);
  lights.update(sim.playerX, sim.playerZ, 0);
  lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  billboards.update(sim, lights.lantern.position, 0);

  // Steady-Respawn VOR dem fx.update (Spawn frischt TTL auf).
  let tFx = 0;
  if (steadyState) {
    const s = steadyState;
    if (s.tick > 0 && s.tick % s.respawnEvery === 0) {
      if (s.which !== "evo") spawnAllWeapons();
      if (s.which !== "waffen") spawnAllEvos();
    }
    const t0 = performance.now();
    fx.update(1 / 60, camera);
    tFx = performance.now() - t0;
  } else {
    fx.update(dt, camera);
  }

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

  if (steadyState) {
    const s = steadyState;
    s.frames.push({ fx: tFx, total: performance.now() - last, live: fx.metrics.liveQuads, rendered: fx.metrics.renderedQuads });
    if (++s.tick >= s.count) { const r = s.res; steadyState = null; r(s.frames); }
  }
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
 * Farb-Schwerpunkt + Near-White in der Effekt-Region (Diff gegen Baseline).
 * Ein Pass: Luma-Diff-Gewicht je Pixel, gewichtete Kanalsummen, Near-White
 * zählt auf dem MIT-Effekt-Frame (r>=235 & g>=150 & b>=150), Peak-Kanal.
 */
async function effectStats(baselineUrl, withUrl, xM, zM, sizeM, heightM) {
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
  let rs = 0, gs = 0, bs = 0, wsum = 0, nw = 0, n = 0, effPx = 0, peak = 0, peakR = 0, peakG = 0, peakB = 0;
  // Pass 1: Max-Diff (Kern) finden + gewichtete Kanalsummen.
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const dr = d2[i] - d1[i], dg = d2[i + 1] - d1[i + 1], db = d2[i + 2] - d1[i + 2];
      const w = dr + dg + db;
      if (w > wsum) { wsum = w; peakR = dr; peakG = dg; peakB = db; }
      if (w > 12) { effPx++; rs += dr; gs += dg; bs += db; }
      n++;
      if (d2[i] >= 235 && d2[i + 1] >= 150 && d2[i + 2] >= 150) nw++;
      const mx = Math.max(d2[i], d2[i + 1], d2[i + 2]);
      if (mx > peak) peak = mx;
    }
  }
  // Pass 2: KERN-Farbe = Mittel der hellsten 25 % Diff-Pixel (art-director
  // Re-Abnahme: „claimed Farben müssen am Kern messbar ankommen" — der
  // flächige Centroid wird vom dunklen Falloff-Rand zu Neutralton verzerrt).
  const coreCut = wsum * 0.75;
  let crs = 0, cgs = 0, cbs = 0, cn = 0;
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const dr = d2[i] - d1[i], dg = d2[i + 1] - d1[i + 1], db = d2[i + 2] - d1[i + 2];
      if (dr + dg + db >= coreCut) { crs += dr; cgs += dg; cbs += db; cn++; }
    }
  }
  const sum = rs + gs + bs || 1;
  const csum = crs + cgs + cbs || 1;
  return {
    center: { sx: Math.round(p.sx), sy: Math.round(p.sy) },
    region: { x0, y0, x1: xE, y1: yE },
    centroid: { r: +(rs / sum).toFixed(3), g: +(gs / sum).toFixed(3), b: +(bs / sum).toFixed(3) },
    core: { r: +(crs / csum).toFixed(3), g: +(cgs / csum).toFixed(3), b: +(cbs / csum).toFixed(3), px: cn },
    effectPx: effPx,
    regionPx: n,
    nearWhitePct: +((nw / n) * 100).toFixed(3),
    peakChannel: peak,
    diffLumaShare: +(wsum / n).toFixed(2),
  };
}

window.__wvfxz = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  propsReady: props.ready,
  fxConstants: { FX_CAP_DEFAULT, FX_LOD, FX_HIT_SIZE_GAIN, WEAPON_VFX_INTENSITY, WEAPON_VFX_CORE_MIX },
  hero: () => ({ x: heroX, z: heroZ }),
  inventory: () => ({
    enemies: layout.enemies.length, vignette: layout.vignette.members.length,
    mushrooms: layout.mushrooms.length, pond: layout.pond, seed: layout.seed,
  }),
  plans: () => Object.fromEntries(WEAPON_VFX_IDS.map((id) => {
    const p = weaponVfxPlan(id);
    return [id, { core: p.core, r: +p.r.toFixed(3), g: +p.g.toFixed(3), b: +p.b.toFixed(3), size: +p.size.toFixed(2), ttl: p.ttl, intensity: p.intensity, height: p.height, evolution: p.evolution, mixCore: p.mixCore ?? null, mixT: p.mixT ?? null }];
  })),
  capture: () => canvas.toDataURL("image/png"),
  /** Ein Effekt allein: auf Verlöschen warten, spawnen, n Frames, Capture-URL. */
  async stillFor(id, frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 400) await new Promise((r) => setTimeout(r, 16));
    const plan = weaponVfxPlan(id);
    // 3.0 m seitlich des Helden (K2-Korrektur): außerhalb des warmen
    // Laternen-Pools — sonst färbt der Untergrund den Diff-Schwerpunkt.
    fx.spawnWeaponFx(plan, heroX + 3.0, heroZ + 1.8, 7);
    for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    return canvas.toDataURL("image/png");
  },
  /** Nur diese Gruppe spawnen (Bogen), n Frames, Capture-URL + Positionen. */
  async groupFor(which, frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 400) await new Promise((r) => setTimeout(r, 16));
    const ids = which === "evo" ? evoIds : wvfxIds;
    const pos = [];
    ids.forEach((id, i) => {
      const p = which === "evo" ? posOnArc(i, ids.length, 4.4, 160, 380) : posOnArc(i, ids.length, 3.2, 150, 390);
      pos.push(p);
      fx.spawnWeaponFx(weaponVfxPlan(id), p.x, p.z, which === "evo" ? 51 + i : 21 + i);
    });
    for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    return { url: canvas.toDataURL("image/png"), pos };
  },
  effectStats,
  /** Steady-Fenster (Messung im Frame-Loop): count Frames, Respawn alle n. */
  steady(count, respawnEvery, which) {
    return new Promise((res) => { steadyState = { count, respawnEvery, which, tick: 0, frames: [], res }; });
  },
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
function p95(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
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
  await page.waitForFunction(() => Boolean(window.__wvfxz), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__wvfxz.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.fxConstants = await page.evaluate(() => window.__wvfxz.fxConstants);
  result.inventory = await page.evaluate(() => window.__wvfxz.inventory());
  result.plans = await page.evaluate(() => window.__wvfxz.plans());
  const hero = await page.evaluate(() => window.__wvfxz.hero());
  result.hero = hero;

  await page.evaluate(() => window.__wvfxz.propsReady);

  // Baseline-Standbild (ohne Effekte) für die Diff-Messung.
  const baselineUrl = await page.evaluate(() => window.__wvfxz.capture());

  // Je Effekt ein Standbild + Diff-Statistik (Fixpunkt Helden-Umgebung).
  const stills = {};
  const allIds = [
    ...Object.keys(result.plans).filter((k) => !result.plans[k].evolution),
    ...Object.keys(result.plans).filter((k) => result.plans[k].evolution),
  ];
  for (const id of allIds) {
    const plan = result.plans[id];
    const url = await page.evaluate((i) => window.__wvfxz.stillFor(i, 1), id);
    stills[id] = url;
    saveDataUrl(url, join(OUT, `still-${id}.png`));
    const stats = await page.evaluate(
      ([b, w, x, z, s, h]) => window.__wvfxz.effectStats(b, w, x, z, s, h),
      [baselineUrl, url, hero.x + 3.0, hero.z + 1.8, plan.size, plan.height],
    );
    result.effects[id] = stats;
  }

  // Gruppen-Standbilder: 6 Waffen im Bogen, 6 Evo im Bogen.
  for (const which of ["waffen", "evo"]) {
    const g = await page.evaluate((w) => window.__wvfxz.groupFor(w, 2), which);
    saveDataUrl(g.url, join(OUT, `gruppe-${which}.png`));
    // Gesamt-Near-White des Gruppenframes (Region = ganzer Frame, Zentrum Held).
    const stats = await page.evaluate(
      ([b, w]) => window.__wvfxz.effectStats(b, w, window.__wvfxz.hero().x, window.__wvfxz.hero().z, 40, 1),
      [baselineUrl, g.url],
    );
    result.groups[which] = { image: `gruppe-${which}.png`, nearWhitePct: stats.nearWhitePct, peakChannel: stats.peakChannel };
  }

  // Steady-JS-Fenster: 8 Warmup + 120 Mess-Frames, Respawn alle 6 Frames.
  await page.evaluate(() => window.__wvfxz.steady(8, 1000, "alle"));
  const frames = await page.evaluate(() => window.__wvfxz.steady(120, 6, "alle"));
  result.steady = {
    frames: frames.length,
    fxJsAvgMs: +(frames.reduce((s, f) => s + f.fx, 0) / frames.length).toFixed(4),
    fxJsP95Ms: +p95(frames.map((f) => f.fx)).toFixed(4),
    frameJsAvgMs: +(frames.reduce((s, f) => s + f.total, 0) / frames.length).toFixed(4),
    frameJsP95Ms: +p95(frames.map((f) => f.total)).toFixed(4),
    liveQuadsMax: Math.max(...frames.map((f) => f.live)),
    renderedQuadsMax: Math.max(...frames.map((f) => f.rendered)),
    metrics: await page.evaluate(() => window.__wvfxz.metrics()),
  };

  // Kontaktbogen-Sheets: je 6 CROPS (Volllösung 300x300 um den Effekt) als
  // 3x2 — Identität muss ohne Label erkennbar sein; Zuordnung über die
  // Dateinamen der Stills. Plus ein zweites Sheet aus den vollen Stills.
  for (const which of ["waffen", "evo"]) {
    const ids = allIds.filter((k) => (which === "evo") === result.plans[k].evolution);
    const cw = 426, ch = 240;
    const sheet = await page.evaluate(async (cfg) => {
      const c = document.createElement("canvas");
      c.width = cfg.cw * 3; c.height = cfg.ch * 2;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, c.width, c.height);
      for (let i = 0; i < cfg.ids.length; i++) {
        const img = await (new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = cfg.stills[cfg.ids[i]]; }));
        ctx.drawImage(img, (i % 3) * cfg.cw, Math.floor(i / 3) * cfg.ch, cfg.cw, cfg.ch);
      }
      return c.toDataURL("image/png");
    }, { cw, ch, ids, stills });
    saveDataUrl(sheet, join(OUT, `sheet-${which}.png`));

    // Crop-Sheet: 300x300 um das je-Effect-Zentrum (K1-Messung), 3x2 Volllösung.
    const CS = 300;
    const cropSheet = await page.evaluate(async (cfg) => {
      const c = document.createElement("canvas");
      c.width = cfg.cs * 3; c.height = cfg.cs * 2;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, c.width, c.height);
      for (let i = 0; i < cfg.ids.length; i++) {
        const img = await (new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = cfg.stills[cfg.ids[i]]; }));
        const st = cfg.centers[cfg.ids[i]];
        const sx = Math.max(0, Math.min(1280 - cfg.cs, st.center.sx - cfg.cs / 2));
        const sy = Math.max(0, Math.min(720 - cfg.cs, st.center.sy - cfg.cs / 2));
        ctx.drawImage(img, sx, sy, cfg.cs, cfg.cs, (i % 3) * cfg.cs, Math.floor(i / 3) * cfg.cs, cfg.cs, cfg.cs);
      }
      return c.toDataURL("image/png");
    }, { cs: CS, ids, stills, centers: result.effects });
    saveDataUrl(cropSheet, join(OUT, `sheet-crop-${which}.png`));
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

/* 3) Tore ------------------------------------------------------------------ */

if (result.steady) {
  result.gates = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    jsErrors: { pass: result.errors.length === 0, value: result.errors.length },
    fxJsP95: { value: result.steady.fxJsP95Ms, limit: 0.5, pass: result.steady.fxJsP95Ms <= 0.5 },
    nearWhiteGroups: {
      waffen: result.groups.waffen?.nearWhitePct ?? null,
      evo: result.groups.evo?.nearWhitePct ?? null,
      limit: 4.16,
      pass: (result.groups.waffen?.nearWhitePct ?? 100) <= 4.16 && (result.groups.evo?.nearWhitePct ?? 100) <= 4.16,
      note: "v1-Hebel: r>=235 & g>=150 & b>=150",
    },
    capsUnchanged: {
      value: result.fxConstants?.FX_CAP_DEFAULT,
      pass: JSON.stringify(result.fxConstants?.FX_CAP_DEFAULT) === JSON.stringify({ quads: 64, rings: 12 }),
      note: "FX_CAP_DEFAULT/LOD unverändert (Pins tests/render3d-fx-cap.test.ts)",
    },
  };
  result.pass = Object.values(result.gates).every((g) => g.pass);
}

writeFileSync(join(OUT, "weapon-fx-zielbild-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
