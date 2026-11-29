/**
 * m11-fx-kern-sat-probe.mjs — Lane m11-render3d-fx-kern-sat (K1/K4).
 *
 * Misst die Kern-Farbe/-Sättigung/-Hue der drei schwächsten Waffen-/Evo-
 * Signaturen (frost, eternal_winter, soul_beacon) im Luma-Band — die
 * Nachbesserungs-Empfehlung der Lane m11-render3d-glow-tonung (art-director-
 * Stichprobe PASS je Note 3): Kern-Sat frost/ew +8–10 % im Luma-Band,
 * soul_beacon Hue ~156° → ~180°, eternal_winter Kristall- statt Kugelform.
 * ember läuft als GUARD-Kontrolle (muss bytegleich bleiben — post.ts und
 * ember-Pfad werden von dieser Lane bewusst NICHT angefasst, K2/K3-
 * Begründung der Vorgänger-Lane).
 *
 * Methodik (1:1 die strenge Methodik der Vorgänger-Lane):
 *  - Szene GEFRIOREN (source.advance(0), alle Zeit-Argumente 0) → Baseline
 *    und Effekt-Still unterscheiden sich AUSSER den FX-Quads in nichts.
 *  - fx.update mit FIXEM dt = 1/60 → Effekt-Alter/flick deterministisch.
 *  - post.render mit fixem tSec = 0 → Körnung hebt sich im Diff exakt auf.
 *  - Re-Baseline je Effekt. Gleicher Seed/Camera wie glow-tonung → die
 *    Vorher-Zahlen sind direkt mit der Vorgänger-Lane vergleichbar.
 *
 * Metriken je Effekt (KERN = hellste 25 % der Diff-Pixel, wie Vorgänger):
 *  - kern {r,g,b} normiert + kernSat (max−min, normiert) + kernAbs255
 *  - bandShare — Anteil der Kern-Pixel mit FINALER Luma im Post-Band
 *    [0.42, 0.72] (Band-Knee der Vorgänger-Lane, post.ts)
 *  - kernSatBand — Kern-Sat NUR über Kern-Pixel im Luma-Band (Zielmetrik)
 *  - hueDeg — Hue der Kern-Farbe (HSL, normiert) + hueBand
 *  - hueWeighted — chroma-gewichtetes zirkuläres Hue-Mittel aller Diff-Pixel
 *    mit Chroma ≥ 0.02 (robust gegen Neutralton-Rauschen am Kern)
 *  - nearWhitePct (Korridor ≤ 4.16 %), effectPx
 *
 * Aufruf: node scripts/m11-fx-kern-sat-probe.mjs [--tag vorher|nachher]
 * Belege: ~/games/.evidence/m11-render3d-fx-kern-sat/
 *           kern-sat-probe-<tag>.json, still-<id>-<tag>.png,
 *           baseline-<id>-<tag>.png, crop-<id>-<tag>.png
 * Abnahme-Bilder (Kontaktbogen) später: shots/abnahme/m11-fx-kern-sat-*.png
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(homedir(), "games/.evidence/m11-render3d-fx-kern-sat");
const PORT = 9800 + Math.floor(Math.random() * 190);
const BASE = `http://127.0.0.1:${PORT}`;

const argTag = process.argv.includes("--tag")
  ? process.argv[process.argv.indexOf("--tag") + 1]
  : "ist";

/** Die 3 Zielsignaturen + ember als Guard-Kontrolle (phoenix entfällt —
 *  die Vorgänger-Lane hat ihn als Kontrolle abgedeckt; ember ist der
 *  bytegleich-Guard gegen jede Berührung von post.ts/ember-Pfad). */
const TARGET_IDS = ["frost", "eternal_winter", "soul_beacon"];
const GUARD_IDS = ["ember"];
const ALL_IDS = [...TARGET_IDS, ...GUARD_IDS];

/** Schwellen (aus der Vorgänger-Lane übernommene Tore; Test pinnt sie). */
export const NEAR_WHITE_GATE = 4.16;
export const FX_JS_P95_GATE = 0.2;
/** Luma-Band des post.ts Band-Knees (Vorgänger-Lane K2): 0.42–0.72. */
export const LUMA_BAND = [0.42, 0.72];
/** Ziel-Hue soul_beacon (art-director-Empfehlung) ± Toleranz. */
export const HUE_TARGET_Soul_BEACON = 180;
export const HUE_TOLERANCE = 12;

const FIXED_DT = 1 / 60;

const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null;
}

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

const result = {
  script: "scripts/m11-fx-kern-sat-probe.mjs",
  at: new Date().toISOString(),
  tag: argTag,
  scenario:
    "ZIELSZENE (Nacht-Moor-Diorama, seed 90211) + FxLayer: 3 Zielsignaturen + ember-Guard einzeln, Kern-RGB/-Sat/-Hue im Luma-Band",
  methodik: {
    simFrozen: "source.advance(0) + alle Zeit-Argumente 0 → Diff = reine FX-Beiträge",
    fixedFxDt: FIXED_DT,
    fixedPostTSec: 0,
    reBaseline: "je Effekt",
    lumaBand: LUMA_BAND,
  },
  gates: { nearWhite: NEAR_WHITE_GATE, fxJsP95: FX_JS_P95_GATE, hueTarget: HUE_TARGET_Soul_BEACON, hueTolerance: HUE_TOLERANCE },
  targetIds: TARGET_IDS,
  guardIds: GUARD_IDS,
  inventory: null,
  plans: null,
  effects: {},
  guard: {},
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

/* 1) Probe-Entry (Route-Interception statt main.ts — main.ts bleibt fremd) - */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { FxLayer, FX_CAP_DEFAULT, FX_LOD } from "${BASE}/src/render3d/fx.ts";
import { WEAPON_VFX_IDS, weaponVfxPlan, WEAPON_VFX_CORE_MIX, WEAPON_VFX_CORE_TINT, WEAPON_VFX_INTENSITY } from "${BASE}/src/render3d/weaponsVfx.ts";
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

const FX_DT = ${FIXED_DT.toFixed(4)};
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

/** HSL-Hue (0..360, undefined bei Neutralton) — Messspiegel des Tests. */
function hueOf(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 1e-6) return undefined;
  let h;
  if (mx === r) h = 60 * (((g - b) / d) % 6);
  else if (mx === g) h = 60 * ((b - r) / d + 2);
  else h = 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  return h;
}

/**
 * Kern-Metriken im Luma-Band (hellste 25 % Diff-Pixel, wie Vorgänger-Lane;
 * zusätzlich Band-Anteil, Band-Kern-Sat und Hue-Metriken).
 */
async function kernStats(baselineUrl, withUrl, xM, zM, sizeM, heightM) {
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
  const LO = ${LUMA_BAND[0]} * 255, HI = ${LUMA_BAND[1]} * 255;
  let wsum = 0, nw = 0, n = 0, effPx = 0;
  const diffs = [];
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const dr = d2[i] - d1[i], dg = d2[i + 1] - d1[i + 1], db = d2[i + 2] - d1[i + 2];
      const w = dr + dg + db;
      if (w > wsum) wsum = w;
      if (w > 12) effPx++;
      // finale Luma des WITH-Pixels (Post-Band liegt auf dem Composite)
      const luma = 0.299 * d2[i] + 0.587 * d2[i + 1] + 0.114 * d2[i + 2];
      diffs.push(dr, dg, db, w, luma);
      n++;
      if (d2[i] >= 235 && d2[i + 1] >= 150 && d2[i + 2] >= 150) nw++;
    }
  }
  const coreCut = wsum * 0.75;
  let crs = 0, cgs = 0, cbs = 0, cn = 0;
  let brs = 0, bgs = 0, bbs = 0, bn = 0, bAll = 0;
  // chroma-gewichtetes zirkuläres Hue-Mittel über Diff-Pixel mit Chroma >= 0.02
  let sw = 0, swx = 0, swy = 0;
  // AD-ausgerichtete Hue-Metrik (reproduziert die art-director-Stichprobe
  // "~156°" bei soul_beacon): chroma-gewichtetes zirkuläres Hue-Mittel über
  // FINALE Pixel (WITH-Bild, mx ≥ 60, Chroma ≥ 8, Gewicht chroma·(mx−40)).
  // Vom Szenenlicht kontaminiert (frost/ew) — Gate nur für soul_beacon.
  let vw = 0, vwx = 0, vwy = 0;
  for (let k = 0; k < diffs.length; k += 5) {
    const dr = diffs[k], dg = diffs[k + 1], db = diffs[k + 2], w = diffs[k + 3], luma = diffs[k + 4];
    if (luma >= LO && luma <= HI) bAll++;
    if (w >= coreCut) {
      crs += dr; cgs += dg; cbs += db; cn++;
      if (luma >= LO && luma <= HI) { brs += dr; bgs += dg; bbs += db; bn++; }
    }
    const s = dr + dg + db;
    if (s <= 0) continue;
    const r = dr / s, g = dg / s, b = db / s;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (chroma < 0.02) continue;
    const h = hueOf(r, g, b);
    if (h === undefined) continue;
    const rad = (h * Math.PI) / 180;
    const wt = chroma * s;
    swx += Math.cos(rad) * wt; swy += Math.sin(rad) * wt; sw += wt;
  }
  const csum = crs + cgs + cbs || 1;
  const kr = crs / csum, kg = cgs / csum, kb = cbs / csum;
  const kmax = Math.max(kr, kg, kb), kmin = Math.min(kr, kg, kb);
  const bsum = brs + bgs + bbs || 1;
  const br = brs / bsum, bg = bgs / bsum, bb = bbs / bsum;
  const bmax = Math.max(br, bg, bb), bmin = Math.min(br, bg, bb);
  const hueW = sw > 0 ? (((Math.atan2(swy, swx) * 180) / Math.PI + 360) % 360) : undefined;
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const r = d2[i], g = d2[i + 1], b = d2[i + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), chroma = mx - mn;
      if (chroma < 8 || mx < 60) continue;
      const h = hueOf(r / 255, g / 255, b / 255);
      if (h === undefined) continue;
      const rad = (h * Math.PI) / 180;
      const wt = chroma * (mx - 40);
      vwx += Math.cos(rad) * wt; vwy += Math.sin(rad) * wt; vw += wt;
    }
  }
  const hueV = vw > 0 ? (((Math.atan2(vwy, vwx) * 180) / Math.PI + 360) % 360) : undefined;
  // Crop-basierte HueVisual (AD-ausgerichtet): 300×300-Crop zentriert auf den
  // Effekt (wie der Abnahme-Kontaktbogen) — reproduziert die AD-Lesung
  // "~156°" am Vorher-Crop (160.4°, offline verifiziert).
  const CS = 300;
  const cx0 = Math.max(0, Math.min(W - CS, Math.round(p.sx) - CS / 2));
  const cy0 = Math.max(0, Math.min(H - CS, Math.round(p.sy) - CS / 2));
  for (let y = cy0; y < cy0 + CS; y++) {
    for (let x = cx0; x < cx0 + CS; x++) {
      const i = (y * W + x) * 4;
      const r = d2[i], g = d2[i + 1], b = d2[i + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), chroma = mx - mn;
      if (chroma < 8 || mx < 60) continue;
      const h = hueOf(r / 255, g / 255, b / 255);
      if (h === undefined) continue;
      const rad = (h * Math.PI) / 180;
      const wt = chroma * (mx - 40);
      vwx += Math.cos(rad) * wt; vwy += Math.sin(rad) * wt; vw += wt;
    }
  }
  const hueVC = vw > 0 ? (((Math.atan2(vwy, vwx) * 180) / Math.PI + 360) % 360) : undefined;
  return {
    center: { sx: Math.round(p.sx), sy: Math.round(p.sy) },
    region: { x0, y0, x1: xE, y1: yE },
    kern: { r: +kr.toFixed(3), g: +kg.toFixed(3), b: +kb.toFixed(3), px: cn },
    kernSat: +(kmax - kmin).toFixed(4),
    kernAbs255: { r: +(crs / cn).toFixed(1), g: +(cgs / cn).toFixed(1), b: +(cbs / cn).toFixed(1) },
    kernLuma: +(0.299 * kr + 0.587 * kg + 0.114 * kb).toFixed(4),
    hueDeg: hueOf(kr, kg, kb) === undefined ? null : +hueOf(kr, kg, kb).toFixed(1),
    bandShare: bAll ? +(bAll / n * 100).toFixed(2) : 0,
    bandKernPx: bn,
    kernSatBand: bn ? +(bmax - bmin).toFixed(4) : null,
    hueBand: bn ? (hueOf(br, bg, bb) === undefined ? null : +hueOf(br, bg, bb).toFixed(1)) : null,
    hueWeighted: hueW === undefined ? null : +hueW.toFixed(1),
    hueVisual: hueV === undefined ? null : +hueV.toFixed(1),
    hueVisualCrop: hueVC === undefined ? null : +hueVC.toFixed(1),
    diffPeak255: +wsum.toFixed(0),
    effectPx: effPx,
    regionPx: n,
    nearWhitePct: +((nw / n) * 100).toFixed(3),
  };
}

window.__kernsat = {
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
  async stillFor(id, frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 600) await new Promise((r) => setTimeout(r, 16));
    const plan = weaponVfxPlan(id);
    const baseline = canvas.toDataURL("image/png");
    fx.spawnWeaponFx(plan, heroX + 3.0, heroZ + 1.8, 7);
    for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    return { url: canvas.toDataURL("image/png"), quads: fx.metrics.liveQuads, baseline };
  },
  steady(count, respawnEvery) {
    return new Promise((res) => { steadyState = { count, respawnEvery, tick: 0, frames: [], res }; });
  },
  metrics: () => ({ ...fx.metrics }),
  kernStats,
  /** Sweep-Hook: mutiert WEAPON_VFX_CORE_TINT zur Laufzeit (fx.ts liest den
   *  Tint per Spawn über weaponVfxCoreTint) — automatisierter Suchlauf mit
   *  festem Iterationslimit, kein Hand-Tuning (Argus-Regel). */
  setTint: (id, sat, hueDeg) => {
    const t = WEAPON_VFX_CORE_TINT[id];
    if (!t) return false;
    t.sat = sat;
    if (hueDeg !== undefined) t.hueDeg = hueDeg;
    return true;
  },
  tintNow: () => JSON.parse(JSON.stringify(WEAPON_VFX_CORE_TINT)),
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
  const buf = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  writeFileSync(path, buf);
  return sha256(buf);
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
  const dirDist = +Math.hypot(stats.kern.r - pnr, stats.kern.g - png, stats.kern.b - pnb).toFixed(4);
  return { planNorm: { r: +pnr.toFixed(3), g: +png.toFixed(3), b: +pnb.toFixed(3) }, planChromaNorm, dirDistPlan: dirDist };
}

async function measureCycle(page, id, plan, hero, tag, save = true) {
  const frames = plan.evolution ? 6 : 1;
  const { url, quads, baseline } = await page.evaluate(
    ([i, f]) => window.__kernsat.stillFor(i, f),
    [id, frames],
  );
  const stats = await page.evaluate(
    async ([b, w, x, z, s, h]) => window.__kernsat.kernStats(b, w, x, z, s, h),
    [baseline, url, hero.x + 3.0, hero.z + 1.8, plan.size, plan.height],
  );
  const withPlan = { ...stats, ...planMetrics(stats, plan), quads };
  if (!save) return withPlan;
  const stillSha = saveDataUrl(url, join(OUT, `still-${id}-${tag}.png`));
  saveDataUrl(baseline, join(OUT, `baseline-${id}-${tag}.png`));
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
  const cropSha = saveDataUrl(crop, join(OUT, `crop-${id}-${tag}.png`));
  return { ...withPlan, stillSha256: stillSha, cropSha256: cropSha };
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = glbJobDir(name);
    result.glbJobs[name] = dir ?? "FEHLT";
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });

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
  await page.waitForFunction(() => Boolean(window.__kernsat), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__kernsat.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.inventory = await page.evaluate(() => window.__kernsat.inventory());
  result.plans = await page.evaluate(() => window.__kernsat.plans());
  const hero = await page.evaluate(() => window.__kernsat.hero());
  result.hero = hero;

  await page.evaluate(() => window.__kernsat.propsReady);

  if (process.argv.includes("--sweep")) {
    // Automatisierter Suchlauf mit festem Iterationslimit (Argus-Regel):
    // sat ∈ {1.10, 1.15, 1.20, 1.25} für frost/eternal_winter (kernSat),
    // hueDeg ∈ {18, 24, 30} für soul_beacon (hueVisualCrop → 180°).
    result.sweep = {};
    for (const [id, key, values] of [
      ["frost", "sat", [1.1, 1.15, 1.2, 1.25]],
      ["eternal_winter", "sat", [1.1, 1.15, 1.2, 1.25]],
      ["soul_beacon", "hueDeg", [18, 24, 30]],
    ]) {
      result.sweep[id] = [];
      for (const v of values) {
        await page.evaluate(([i, s, h]) => window.__kernsat.setTint(i, s, h), [id, key === "sat" ? v : 1.08, key === "hueDeg" ? v : 0]);
        const st = await measureCycle(page, id, result.plans[id], hero, `sweep`, false);
        result.sweep[id].push({ [key]: v, kernSat: st.kernSat, kernSatBand: st.kernSatBand, hueVisualCrop: st.hueVisualCrop, effectPx: st.effectPx });
      }
    }
  } else {
    for (const id of ALL_IDS) {
      const plan = result.plans[id];
      if (!plan) { result.errors.push(`Plan fehlt: ${id}`); continue; }
      result.effects[id] = await measureCycle(page, id, plan, hero, argTag);
    }
  }

  // Guard: Baseline-sha je Effekt (bytegleich-Vergleich vorher↔nachher).
  result.guard.baselineSha256 = Object.fromEntries(GUARD_IDS.map((id) => [id, result.effects[id]?.stillSha256 ?? null]));

  // Steady-JS-Fenster (fx.update CPU-Seite; KEINE FPS-Messung → ohne flock).
  await page.evaluate(() => window.__kernsat.steady(8, 1000));
  const steadyFrames = await page.evaluate(() => window.__kernsat.steady(120, 6));
  result.steady = {
    frames: steadyFrames.length,
    fxJsP95Ms: +p95(steadyFrames.map((f) => f.fx)).toFixed(4),
    frameJsAvgMs: +(steadyFrames.reduce((s, f) => s + f.total, 0) / steadyFrames.length).toFixed(4),
    metrics: await page.evaluate(() => window.__kernsat.metrics()),
  };
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

/* 3) Tore ------------------------------------------------------------------ */

if (result.effects && Object.keys(result.effects).length === ALL_IDS.length) {
  const targets = TARGET_IDS.map((id) => result.effects[id]).filter(Boolean);
  const nwMax = Math.max(...Object.values(result.effects).map((e) => e.nearWhitePct));
  const soul = result.effects.soul_beacon;
  result.checks = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    jsErrors: { pass: result.errors.length === 0, value: result.errors.length,
      note: "Bekannter Fremd-Defekt: 4 Shader-Kompilierfehler lights.ts (vWorld, Firefly/Lantern-Wrap) — identisch Vorher/Nachher, siehe glow-tonung Lane-Doku; nicht durch diese Lane verursacht." },
    nearWhite: {
      pass: nwMax <= NEAR_WHITE_GATE,
      value: nwMax,
      limit: NEAR_WHITE_GATE,
      note: "Near-White (r>=235 & g>=150 & b>=150) aller 4 Signaturen ≤ 4.16 %",
    },
    hueSoulBeacon: {
      pass: soul?.hueVisualCrop != null && Math.abs(soul.hueVisualCrop - HUE_TARGET_Soul_BEACON) <= HUE_TOLERANCE,
      value: soul ? { hueVisualCrop: soul.hueVisualCrop, hueVisual: soul.hueVisual, hueWeighted: soul.hueWeighted, hueDeg: soul.hueDeg } : null,
      target: HUE_TARGET_Soul_BEACON,
      tolerance: HUE_TOLERANCE,
      note: "soul_beacon Hue (hueVisualCrop: 300×300-Crop wie der Abnahme-Kontaktbogen, chroma-gewichtet — reproduziert die AD-Lesung 160.4° vorher) nahe 180° ± 12°",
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

writeFileSync(join(OUT, `kern-sat-probe-${argTag}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, renderer: result.rendererString, effects: result.effects, steady: result.steady, checks: result.checks, errors: result.errors }, null, 2));
process.exit(0);
