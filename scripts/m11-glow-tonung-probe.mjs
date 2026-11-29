/**
 * m11-glow-tonung-probe.mjs — Lane m11-render3d-glow-tonung (K1/K3).
 *
 * Misst, ob dim-additive Waffen-/Evo-Glows im Post-Pfad Richtung Neutralton
 * komprimiert werden (Kern-Messbefund der Lane m11-render3d-weapon-fx-zielbild,
 * K4-Nachtrag in ~/games/.dispatch/requests.md 2026-11-29: frost/
 * eternal_winter/soul_beacon Kern ≈ 0.33/0.33/0.33 statt Element-Farbe).
 *
 * Signatures: 3 schwache (frost, eternal_winter, soul_beacon) + 2 starke
 * Kontrollen (ember, phoenix — tragen die Plan-Farbe laut Befund korrekt).
 *
 * Methodik (strenger als die Vorgänger-Lanes):
 *  - Szene GEFRRIEREN während der Messung (source.advance(0), alle Zeit-Argumente
 *    0): Baseline und Effekt-Still unterscheiden sich AUSSER den FX-Quads in
 *    NICHTS — keine Lantern-Flacker-/Sim-Kontamination (fx-shapes K5-Lektion).
 *  - fx.update mit FIXEM dt = 1/60 → Effekt-Alter und flick-Phase zum
 *    Capture-Zeitpunkt deterministisch (Absolute Magnitude reproduzierbar).
 *  - post.render mit fixem tSec = 0 → Körnung identisch in beiden Captures und
 *    hebt sich im Diff exakt auf.
 *  - Re-Baseline je Effekt UND je Isolations-Konfiguration.
 *
 * ISOLATIONS-MATRIX (nur 3 schwache Signaturen): je Konfiguration wird der
 * Composite neu gemessen, um die komprimierende Stufe zu identifizieren:
 *  - full         — unveränderte Pipeline (Ist)
 *  - grade1       — uGrade = 1 (Nacht-Kontrast neutral)
 *  - split0       — uSplit = (0,0) (Split-Toning neutral)
 *  - allNeutral   — Grade/Exposure/Tint/Split/Bloom/DoF neutral
 *  - encodeLinear — pow(1/2.2)-Encode → Identität (Shader-Patch, Probe-seitig)
 *  - allLinear    — allNeutral + encodeLinear
 *
 * Metriken je Effekt (Region/Muster/Kern wie m11-fx-shapes-probe: KERN =
 * Mittel der hellsten 25 % Diff-Pixel):
 *  - core {r,g,b,px} normiert + coreChroma (max−min, normiert)
 *  - coreAbs255 {r,g,b} — absolute Diff-Größe am Kern (0..255)
 *  - planChromaNorm — max−min der normalisierten Plan-Farbe
 *  - chromaAbstandPlan — |coreChroma − planChromaNorm| (AKZEPTANZ ≤ 0.05)
 *  - dirDistPlan — Euklid(core_norm, plan_norm) (Richtung der geclaimten Farbe)
 *  - nearWhitePct (Korridor ≤ 4.16 %, Pin der Vorgänger-Lane)
 *
 * AKZEPTANZ-Operationalisierung (VOR der Nachher-Messung festgelegt, Lane-Doku):
 * die Kern-Farbe trägt die geclaimte Plan-Farbe, wenn (a) Richtung
 * dirDistPlan ≤ 0.05 UND (b) chromatische Stärke chromaAbstandPlan ≤ 0.05.
 *
 * Aufruf: node scripts/m11-glow-tonung-probe.mjs [--tag vorher|nachher]
 * Belege: ~/games/.evidence/m11-render3d-glow-tonung/
 *           glow-tonung-probe-<tag>.json, still-<id>.png, baseline-<id>.png,
 *           crop-<id>.png (Vollauflösungs-Crops 300×300)
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(homedir(), "games/.evidence/m11-render3d-glow-tonung");
const PORT = 9800 + Math.floor(Math.random() * 190); // hoher Bereich, Kollisionen vermeiden
const BASE = `http://127.0.0.1:${PORT}`;

const argTag = process.argv.includes("--tag")
  ? process.argv[process.argv.indexOf("--tag") + 1]
  : "ist";

/** Schwache Signaturen (Neutralton-Befund) + starke Kontrollen. */
const WEAK_IDS = ["frost", "eternal_winter", "soul_beacon"];
const STRONG_IDS = ["ember", "phoenix"];
const ALL_IDS = [...WEAK_IDS, ...STRONG_IDS];

/** Schwellen (vor der Nachher-Messung fixiert; Test pinnt sie). */
export const CHROMA_ABSTAND_GATE = 0.05;
export const DIR_DIST_GATE = 0.05;
export const NEAR_WHITE_GATE = 4.16;
export const FX_JS_P95_GATE = 0.2;

/** Fixer Simulations-Schritt für fx.update (deterministisches Effekt-Alter). */
const FIXED_DT = 1 / 60;

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null;
}

const result = {
  script: "scripts/m11-glow-tonung-probe.mjs",
  at: new Date().toISOString(),
  tag: argTag,
  scenario:
    "ZIELSZENE (Nacht-Moor-Diorama) + FxLayer: 3 schwache + 2 starke Signaturen einzeln, Kern-Farbe + Post-Stufen-Isolationsmatrix",
  zielszene: { seed: 90211, cam: "ZIELSZENE_CAM_GAME (main.ts CAM_SETUP.game)", res: "1280x720" },
  methodik: {
    simFrozen: "source.advance(0) + alle Zeit-Argumente 0 → Diff = reine FX-Beiträge",
    fixedFxDt: FIXED_DT,
    fixedPostTSec: 0,
    reBaseline: "je Effekt UND je Isolations-Konfiguration",
  },
  gates: { chromaAbstandPlan: CHROMA_ABSTAND_GATE, dirDistPlan: DIR_DIST_GATE, nearWhite: NEAR_WHITE_GATE, fxJsP95: FX_JS_P95_GATE },
  weakIds: WEAK_IDS,
  strongIds: STRONG_IDS,
  inventory: null,
  plans: null,
  effects: {},
  isolation: {},
  steady: null,
  rendererString: null,
  rendererValid: false,
  glbJobs: {},
  checks: {},
  pass: false,
  errors: [],
};

for (const f of ["src/render3d/post.ts", "src/render3d/fx.ts", "src/render3d/weaponsVfx.ts", "src/render3d/zielszene.ts"]) {
  if (!existsSync(join(REPO, f))) {
    console.error(`FEHLER: ${f} fehlt — im falschen Verzeichnis?`);
    process.exit(1);
  }
}

/* 1) Probe-Entry (wird per Route-Interception statt main.ts serviert) ------ */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { FxLayer, FX_CAP_DEFAULT, FX_LOD } from "${BASE}/src/render3d/fx.ts";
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
// Mess-Modus: sim GEFRRIEN (advance(0)), fx mit fixem dt, post mit fixem
// tSec — Baseline und Effekt-Still unterscheiden sich nur durch die FX-Quads.
const FX_DT = ${FIXED_DT.toFixed(4)};
/** Steady-Fenster-Zustand: { count, respawnEvery, tick, frames, res } | null */
let steadyState = null;
function frame() {
  const t0 = performance.now();
  renderer.info.reset();
  source.advance(0); // Szene eingefroren — Messung, kein Spiel
  lights.update(sim.playerX, sim.playerZ, 0);
  lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  billboards.update(sim, lights.lantern.position, 0);

  let tFx = 0;
  if (steadyState) {
    const s = steadyState;
    if (s.tick > 0 && s.tick % s.respawnEvery === 0) {
      fx.spawnWeaponFx(weaponVfxPlan("frost"), heroX + 3.0, heroZ + 1.8, 7);
    }
    const tf0 = performance.now();
    fx.update(FX_DT, camera);
    tFx = performance.now() - tf0;
  } else {
    fx.update(FX_DT, camera);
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
  post.render(scene, camera, 0); // fixes tSec → Körnung hebt sich im Diff auf

  if (steadyState) {
    const s = steadyState;
    s.frames.push({ fx: tFx, total: performance.now() - t0 });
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
 * KERN-Farbe (hellste 25 % Diff-Pixel) + Near-White + absolute Kern-Größe.
 * Muster m11-fx-shapes-probe/m11-weapon-fx-zielbild-probe; zusätzlich werden
 * die absoluten Diff-Werte (0..255) am Kern gemessen — die Normalisierung
 * allein würde eine Magnituden-Kompression unsichtbar machen.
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
  let wsum = 0, nw = 0, n = 0, effPx = 0;
  const diffs = [];
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const dr = d2[i] - d1[i], dg = d2[i + 1] - d1[i + 1], db = d2[i + 2] - d1[i + 2];
      const w = dr + dg + db;
      if (w > wsum) wsum = w;
      if (w > 12) effPx++;
      diffs.push(dr, dg, db, w);
      n++;
      if (d2[i] >= 235 && d2[i + 1] >= 150 && d2[i + 2] >= 150) nw++;
    }
  }
  const coreCut = wsum * 0.75;
  let crs = 0, cgs = 0, cbs = 0, cn = 0;
  for (let k = 0; k < diffs.length; k += 4) {
    if (diffs[k + 3] >= coreCut) { crs += diffs[k]; cgs += diffs[k + 1]; cbs += diffs[k + 2]; cn++; }
  }
  const csum = crs + cgs + cbs || 1;
  const kr = crs / csum, kg = cgs / csum, kb = cbs / csum;
  const kmax = Math.max(kr, kg, kb), kmin = Math.min(kr, kg, kb);
  return {
    center: { sx: Math.round(p.sx), sy: Math.round(p.sy) },
    region: { x0, y0, x1: xE, y1: yE },
    core: { r: +kr.toFixed(3), g: +kg.toFixed(3), b: +kb.toFixed(3), px: cn },
    coreChroma: +(kmax - kmin).toFixed(4),
    coreAbs255: { r: +(crs / cn).toFixed(1), g: +(cgs / cn).toFixed(1), b: +(cbs / cn).toFixed(1) },
    diffPeak255: +wsum.toFixed(0),
    effectPx: effPx,
    regionPx: n,
    nearWhitePct: +((nw / n) * 100).toFixed(3),
  };
}

// --- Isolations-Konfigurationen (Composite-Uniforms / Encode-Patch) -------
// Greift NUR probe-seitig auf die Composite-Material-Uniforms zu (TS-private
// Felder sind zur Laufzeit JS-sichtbar); post.ts wird nicht editiert.
const compositeMat = post.compositeQuad.mesh.material;
const u = compositeMat.uniforms;
const FULL_SAVE = {
  uGrade: u.uGrade.value, uExposure: u.uExposure.value,
  uTint: u.uTint.value.clone(), uSplit: u.uSplit.value.clone(),
  uBloom: u.uBloom.value, uDof: u.uDof.value,
};
const ENCODE_TOKEN = "1.0 / 2.2";
const fragOriginal = compositeMat.fragmentShader;
function applyConfig(name) {
  Object.assign(u.uGrade, { value: FULL_SAVE.uGrade });
  u.uExposure.value = FULL_SAVE.uExposure;
  u.uTint.value.copy(FULL_SAVE.uTint);
  u.uSplit.value.copy(FULL_SAVE.uSplit);
  u.uBloom.value = FULL_SAVE.uBloom;
  u.uDof.value = FULL_SAVE.uDof;
  if (compositeMat.fragmentShader !== fragOriginal) {
    compositeMat.fragmentShader = fragOriginal;
    compositeMat.needsUpdate = true;
  }
  if (name === "grade1") u.uGrade.value = 1.0;
  else if (name === "split0") u.uSplit.value.set(0, 0);
  else if (name === "allNeutral" || name === "allLinear") {
    u.uGrade.value = 1.0; u.uExposure.value = 1.0; u.uTint.value.set(1, 1, 1);
    u.uSplit.value.set(0, 0); u.uBloom.value = 0.0; u.uDof.value = 0.0;
  }
  if (name === "encodeLinear" || name === "allLinear") {
    compositeMat.fragmentShader = fragOriginal.split(ENCODE_TOKEN).join("1.0");
    compositeMat.needsUpdate = true;
  }
}

window.__glowton = {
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
    return [id, { core: p.core, r: +p.r.toFixed(3), g: +p.g.toFixed(3), b: +p.b.toFixed(3), size: +p.size.toFixed(2), ttl: p.ttl, intensity: p.intensity, height: p.height, evolution: p.evolution }];
  })),
  capture: () => canvas.toDataURL("image/png"),
  /** Ein Effekt allein: auf Verlöschen warten, Re-Baseline, spawnen, n Frames,
   * Capture. Sim bleibt gefroren → Baseline/Still unterscheiden sich nur im FX. */
  async stillFor(id, frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 600) await new Promise((r) => setTimeout(r, 16));
    const plan = weaponVfxPlan(id);
    const baseline = canvas.toDataURL("image/png");
    fx.spawnWeaponFx(plan, heroX + 3.0, heroZ + 1.8, 7);
    for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    return { url: canvas.toDataURL("image/png"), quads: fx.metrics.liveQuads, baseline };
  },
  /** Steady-JS-Fenster (fx.update CPU-Zeit im Frame-Loop, KEINE FPS-Messung). */
  steady(count, respawnEvery) {
    return new Promise((res) => { steadyState = { count, respawnEvery, tick: 0, frames: [], res }; });
  },
  metrics: () => ({ ...fx.metrics }),
  applyConfig,
  coreStats,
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

/** Plan-abgeleitete Metriken (Node-seitig, rein rechnerisch). */
function planMetrics(stats, plan) {
  const pn = plan.r + plan.g + plan.b || 1;
  const pnr = plan.r / pn, png = plan.g / pn, pnb = plan.b / pn;
  const planChromaNorm = +(Math.max(pnr, png, pnb) - Math.min(pnr, png, pnb)).toFixed(4);
  const dirDist = +Math.hypot(stats.core.r - pnr, stats.core.g - png, stats.core.b - pnb).toFixed(4);
  const chromaAbstand = +Math.abs(stats.coreChroma - planChromaNorm).toFixed(4);
  return { planNorm: { r: +pnr.toFixed(3), g: +png.toFixed(3), b: +pnb.toFixed(3) }, planChromaNorm, dirDistPlan: dirDist, chromaAbstandPlan: chromaAbstand };
}

/** Messzyklus: Re-Baseline + Effekt-Still + Kern-Statistik + Plan-Metriken. */
async function measureCycle(page, id, config, plan, hero, saveStills) {
  const frames = plan.evolution ? 6 : 1; // Shots: kurze TTL (Muster fx-shapes K5)
  const { url, quads, baseline } = await page.evaluate(
    ([i, f]) => window.__glowton.stillFor(i, f),
    [id, frames],
  );
  const stats = await page.evaluate(
    async ([b, w, x, z, s, h]) => window.__glowton.coreStats(b, w, x, z, s, h),
    [baseline, url, hero.x + 3.0, hero.z + 1.8, plan.size, plan.height],
  );
  const withPlan = { ...stats, ...planMetrics(stats, plan), quads, config };
  if (saveStills) {
    saveDataUrl(url, join(OUT, `still-${id}.png`));
    saveDataUrl(baseline, join(OUT, `baseline-${id}.png`));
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
  }
  return withPlan;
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
    if (!existsSync(p)) return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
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
  await page.waitForFunction(() => Boolean(window.__glowton), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__glowton.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.inventory = await page.evaluate(() => window.__glowton.inventory());
  result.plans = await page.evaluate(() => window.__glowton.plans());
  const hero = await page.evaluate(() => window.__glowton.hero());
  result.hero = hero;

  await page.evaluate(() => window.__glowton.propsReady);

  // Voll-Pipeline ("full") über alle 5 Signaturen — der Ist-/Nachher-Kern.
  for (const id of ALL_IDS) {
    const plan = result.plans[id];
    if (!plan) { result.errors.push(`Plan fehlt: ${id}`); continue; }
    result.effects[id] = await measureCycle(page, id, "full", plan, hero, true);
  }

  // Isolations-Matrix über die 3 schwachen Signaturen (ohne Still-Speicherung).
  for (const config of ["grade1", "split0", "allNeutral", "encodeLinear", "allLinear"]) {
    await page.evaluate((c) => window.__glowton.applyConfig(c), config);
    result.isolation[config] = {};
    for (const id of WEAK_IDS) {
      result.isolation[config][id] = await measureCycle(page, id, config, result.plans[id], hero, false);
    }
    await page.evaluate(() => window.__glowton.applyConfig("full"));
  }

  // Steady-JS-Fenster: 8 Warmup + 120 Mess-Frames, Respawn alle 6 Frames
  // (fx.update CPU-Seite; KEINE FPS/Echtzeit-Messung → ohne flock).
  await page.evaluate(() => window.__glowton.steady(8, 1000));
  const steadyFrames = await page.evaluate(() => window.__glowton.steady(120, 6));
  result.steady = {
    frames: steadyFrames.length,
    fxJsP95Ms: +p95(steadyFrames.map((f) => f.fx)).toFixed(4),
    frameJsAvgMs: +(steadyFrames.reduce((s, f) => s + f.total, 0) / steadyFrames.length).toFixed(4),
    metrics: await page.evaluate(() => window.__glowton.metrics()),
  };
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

/* 3) Tore (Schwellen fixiert vor der Nachher-Messung; Test pinnt sie) ------ */

if (result.effects && Object.keys(result.effects).length === ALL_IDS.length) {
  const weak = WEAK_IDS.map((id) => result.effects[id]).filter(Boolean);
  const nwMax = Math.max(...Object.values(result.effects).map((e) => e.nearWhitePct));
  result.checks = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    jsErrors: { pass: result.errors.length === 0, value: result.errors.length },
    chromaAbstandPlan: {
      pass: weak.every((e) => e.chromaAbstandPlan <= CHROMA_ABSTAND_GATE),
      value: Object.fromEntries(WEAK_IDS.map((id) => [id, result.effects[id]?.chromaAbstandPlan ?? null])),
      limit: CHROMA_ABSTAND_GATE,
      note: "AKZEPTANZ: |Kern-Chroma − Plan-Chroma(normalisiert)| ≤ 0.05 (frost/eternal_winter/soul_beacon)",
    },
    dirDistPlan: {
      pass: weak.every((e) => e.dirDistPlan <= DIR_DIST_GATE),
      value: Object.fromEntries(WEAK_IDS.map((id) => [id, result.effects[id]?.dirDistPlan ?? null])),
      limit: DIR_DIST_GATE,
      note: "Richtung der geclaimten Farbe: Euklid(core_norm, plan_norm) ≤ 0.05",
    },
    nearWhite: {
      pass: nwMax <= NEAR_WHITE_GATE,
      value: nwMax,
      limit: NEAR_WHITE_GATE,
      note: "Near-White (r>=235 & g>=150 & b>=150) aller 5 Signaturen ≤ 4.16 %",
    },
    fxJsP95: {
      pass: (result.steady?.fxJsP95Ms ?? 99) <= FX_JS_P95_GATE,
      value: result.steady?.fxJsP95Ms ?? null,
      limit: FX_JS_P95_GATE,
      note: "fx.update JS p95 (ms) — CPU-Regression, Muster fx-shapes",
    },
  };
  result.pass = Object.values(result.checks).every((c) => c.pass);
}

writeFileSync(join(OUT, `glow-tonung-probe-${argTag}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, renderer: result.rendererString, effects: result.effects, isolation: result.isolation, checks: result.checks, errors: result.errors }, null, 2));
process.exit(0); // Ist-Dokumentation; die Gates stehen im JSON, der Test pinnt sie
