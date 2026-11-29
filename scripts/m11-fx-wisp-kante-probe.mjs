/**
 * m11-fx-wisp-kante-probe.mjs — Lane m11-render3d-fx-wisp-kante (K1/K2/K3).
 *
 * Verifikations-Probe zum art-director-Fund 6 (m11-render3d-post-dim-glow R1)
 * + Nebenfund der Lane m11-render3d-billboard-kanten: harte gerade
 * Schnittkanten im Gradienten an den Billboard-Quads des soul_beacon-Wisp.
 * Root-Cause: Form-5-Wisp-Maske (fx.ts QUAD_FRAG + TS-Spiegel quadGlowMask),
 * tail-Term max(0,-p.y)*0.55 am unteren Quad-Rand maximal.
 *
 * WICHTIG (Lane-Kontext): der Fix (edgeFade 1 - smoothstep(0.78, 0.98, |p.y|),
 * nur Form 5) wurde von der Lane m11-render3d-billboard-kanten gebaut und ist
 * in DIESEM Worktree bereits gemergt (Merge 5fe11a08, Fix 46cd8904). Diese
 * Probe misst daher den IST-Stand ("nachher") und stellt ihm die ALTE Formel
 * (git 46cd8904^, TS-Spiegel) analytisch auf einem Maskenraster gegenüber
 * ("vorher") — plus Probe-Identität: Formen 0..4 müssen auf dem Raster
 * bitgleich zur alten Formel sein, Form 5 innerhalb |v| <= 0.78 (Kern).
 *
 * Zielwert edgeAlphaBottomMax <= 0.16 (Begründung, Briefing-Kommentar): die
 * radiale Kontrolle ember liegt am Rand bei ~0.134–0.144 (AA-/Rauschboden,
 * Messungen beider Proben) — Gate = Kontrolle + Toleranz 0.016 ≈ 0.16.
 *
 * Methodik (deterministisch, Muster m11-billboard-kanten-probe):
 *  - ZIELSZENE Seed 90211, Sim GEFROREN, fx.update fixem dt 1/60, post tSec 0,
 *    Re-Baseline je Effekt → Diff = reine FX-Beiträge.
 *  - soul_beacon (Befund) + ember (radiale Kontrolle, muss unverändert sein).
 *
 * Aufruf: node scripts/m11-fx-wisp-kante-probe.mjs
 * Belege: ~/games/.evidence/m11-render3d-fx-wisp-kante/
 *   wisp-kante-probe.json, still-<id>.png, crop-<id>.png, zoom-kante-<id>.png,
 *   seq-soul_beacon-{0,1,2}.png (Bewegtbild-Basis K3)
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(homedir(), "games/.evidence/m11-render3d-fx-wisp-kante");
const PORT = 10400 + Math.floor(Math.random() * 190);
const BASE = `http://127.0.0.1:${PORT}`;

/** Befund-Effekt (Wisp) + radiale Kontrolle (am Quad-Rand bereits 0). */
const IDS = ["soul_beacon", "ember"];
const FIXED_DT = 1 / 60;

/** Akzeptanzgrenzen (VOR der Messung festgelegt, siehe Dateikopf). */
export const GATES = {
  edgeAlphaBottomMax: 0.16, // radiale Kontrolle ~0.144 + Toleranz
  edgeAlphaBottom: 0.16,
  edgeAlphaTopMax: 0.16,
  coreRgbDelta: 0.02, // Kern-Farbe unverändert (informative Toleranz)
  maskGridIdentity: 1e-12, // Formen 0..4 + Form-5-Kern bitgleich zur alten Formel
};

const result = {
  script: "scripts/m11-fx-wisp-kante-probe.mjs",
  at: new Date().toISOString(),
  lane: "m11-render3d-fx-wisp-kante",
  context: "Fix bereits gemergt (m11-render3d-billboard-kanten 46cd8904, Merge 5fe11a08) — diese Probe verifiziert den Ist-Stand gegen die alte Formel (git 46cd8904^)",
  scenario: "ZIELSZENE + FxLayer: soul_beacon (Wisp, Befund) + ember (radiale Kontrolle)",
  zielszene: { seed: 90211, cam: "ZIELSZENE_CAM_GAME", res: "1280x720" },
  methodik: { simFrozen: true, fixedFxDt: FIXED_DT, fixedPostTSec: 0, reBaseline: "je Effekt", maskGrid: "u,v in [-1,1] Schritt 0.02, Zeilen-MAX-Profil normalisiert" },
  gates: GATES,
  effects: {},
  maskGrid: null,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  pass: false,
};

for (const f of ["src/render3d/fx.ts", "src/render3d/weaponsVfx.ts", "src/render3d/zielszene.ts"]) {
  if (!existsSync(join(REPO, f))) {
    console.error(`FEHLER: ${f} fehlt — im falschen Verzeichnis?`);
    process.exit(1);
  }
}

/* 1) Probe-Entry (Route-Interception statt main.ts, Muster post-dim-glow) -- */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { FxLayer, FX_CAP_DEFAULT, FX_LOD, quadGlowMask } from "${BASE}/src/render3d/fx.ts";
import { WEAPON_VFX_IDS, WEAPON_VFX_FORM, weaponVfxPlan } from "${BASE}/src/render3d/weaponsVfx.ts";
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
  gl.disable(gl.DITHER);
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

function frame() {
  source.advance(0); // Szene eingefroren — Messung, kein Spiel
  lights.update(sim.playerX, sim.playerZ, 0);
  lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  billboards.update(sim, lights.lantern.position, 0);
  fx.update(FX_DT, camera);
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
  post.render(scene, camera, 0);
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

/* --- Maskenraster: IST (quadGlowMask) vs. ALT (git 46cd8904^) ------------ */

function sstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
/** ALTE Form-5-Maske (vor dem Fix, git 46cd8904^ TS-Spiegel). */
function oldWispMask(u, v, variant) {
  const d = Math.hypot(u, v);
  const wob = 0.08 * Math.sin(v * 5 + variant * 1.1);
  const core = (1 - sstep(0.06, 0.28, Math.abs(u + wob * v)))
    * (1 - sstep(0.3, 0.95, Math.abs(v - 0.15)));
  const tail = (1 - sstep(0.02, 0.24, Math.abs(u - wob))) * Math.max(0, -v) * 0.55;
  const glow = Math.max(0, 1 - d) ** 2;
  return core + tail + glow * 0.2;
}
/** Alte Masken der Formen 0..4 (unverändert — Probe-Identität, Muster Test). */
function oldOtherMask(u, v, form, variant) {
  const d = Math.hypot(u, v);
  const ang = Math.atan2(v, u);
  if (form < 0.5) { const a = Math.max(0, 1 - d); return a * a; }
  if (form < 1.5) {
    const rr = d + 0.07 * Math.sin(ang * 8 + variant * 0.4);
    const band = sstep(0.4, 0.56, rr) * (1 - sstep(0.62, 0.8, rr));
    const inner = Math.max(0, 1 - d) ** 2;
    return band * 1.15 + inner * 0.3;
  }
  if (form < 2.5) {
    const t = v * 1.6 + variant * 0.37;
    const tri = Math.abs((((t % 2) + 2) % 2) - 1) * 2 - 1;
    const xoff = Math.abs(u - 0.3 * tri);
    const yfade = 1 - sstep(0.55, 0.95, Math.abs(v));
    const core = (1 - sstep(0.03, 0.15, xoff)) * yfade;
    const glow = Math.max(0, 1 - d) ** 2;
    return core * 1.05 + glow * 0.25;
  }
  if (form < 3.5) {
    const shards = 4 + (variant % 3);
    const rot = variant * 0.37;
    const stepA = (Math.PI * 2) / shards;
    let am = (ang - rot) % (Math.PI * 2);
    if (am < 0) am += Math.PI * 2;
    am %= stepA;
    const sd = am - stepA * 0.5;
    const fam = variant / 6;
    const bend = 0.34 * (1 - fam);
    const daC = Math.abs(sd - bend * d);
    const e0 = 0.75 - 0.3 * fam;
    const e1 = 1.0 - 0.15 * fam;
    const len = 1 - sstep(e0, e1, d);
    const w = 0.62 + 0.73 * fam;
    const tip = sstep(0.55, 0.75, d) * (1 - sstep(0.78, 0.95, d)) * (1 - fam);
    const k = (2.6 + d * 5.5) / w - tip * 1.4;
    const spoke = Math.max(0, 1 - daC * k) * len * sstep(0.04, 0.16, d);
    const core = Math.max(0, 1 - d) ** 2;
    return spoke + core * 0.22;
  }
  const shard = (cx, cy, br, amp, rot) => {
    const qx0 = u - cx, qy0 = v - cy;
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const qx = ca * qx0 - sa * qy0;
    const qy = sa * qx0 + ca * qy0;
    const bd = Math.abs(qx) / (br * 1.4) + Math.abs(qy) / (br * 0.45);
    const solid = 1 - sstep(0.7, 1.0, bd);
    const coreB = 1 - sstep(0, 0.45, bd);
    const rim = sstep(0.62, 0.78, bd) * (1 - sstep(0.8, 0.95, bd));
    return Math.max(0, amp * (0.55 + 0.65 * coreB) * solid - rim * 0.45);
  };
  const m =
    shard(-0.38, -0.22, 0.46, 1.05, -0.5) +
    shard(0.32, -0.3, 0.42, 0.9, 0.9) +
    shard(0.44, 0.24, 0.46, 1.3, 0.2) +
    shard(-0.2, 0.38, 0.4, 0.85, -1.1) +
    shard(0.02, 0.02, 0.36, 0.95, 0.7);
  const glow = Math.max(0, 1 - d) ** 2;
  return Math.min(1.15, m * 0.55 + glow * 0.08);
}

/** Zeilen-MAX-Profil eines Maskenrasters (normalisiert) + Rand-Metriken. */
function rowMaxStats(mk) {
  const STEP = 0.02;
  const rows = [];
  let peak = 0;
  for (let v = 1; v >= -1 - 1e-9; v -= STEP) {
    let mx = 0;
    for (let u = -1; u <= 1 + 1e-9; u += STEP) mx = Math.max(mx, mk(u, v));
    rows.push(mx);
    if (mx > peak) peak = mx;
  }
  const n = rows.length;
  const bottomMax = rows.slice(n - 3).reduce((a, b) => a + b, 0) / 3 / (peak || 1);
  const topMax = rows.slice(0, 3).reduce((a, b) => a + b, 0) / 3 / (peak || 1);
  return { rows: n, peak: +peak.toFixed(4), edgeAlphaBottomMax: +bottomMax.toFixed(4), edgeAlphaTopMax: +topMax.toFixed(4) };
}

function maskGrid(variant) {
  const form = WEAPON_VFX_FORM.wisp;
  const ist = rowMaxStats((u, v) => quadGlowMask(u, v, form, variant));
  const alt = rowMaxStats((u, v) => oldWispMask(u, v, variant));
  // Probe-Identität: Formen 0..4 bitgleich zur alten Formel; Form 5 im Kern
  // (|v| <= 0.78) bitgleich, am Rand darunter (edgeFade wirkt).
  const IDENT = 1e-12;
  let maxDiffOther = 0, maxDiffCore = 0, coreChecked = 0;
  for (let form2 = 0; form2 <= 4; form2++) {
    for (let u = -0.9; u <= 0.9 + 1e-9; u += 0.3) {
      for (let v = -0.9; v <= 0.9 + 1e-9; v += 0.3) {
        for (const vr of [0, 2, 6, variant]) {
          maxDiffOther = Math.max(maxDiffOther, Math.abs(quadGlowMask(u, v, form2, vr) - oldOtherMask(u, v, form2, vr)));
        }
      }
    }
  }
  for (let u = -0.6; u <= 0.6 + 1e-9; u += 0.15) {
    for (let v = -0.78; v <= 0.78 + 1e-9; v += 0.13) {
      maxDiffCore = Math.max(maxDiffCore, Math.abs(quadGlowMask(u, v, form, variant) - oldWispMask(u, v, variant)));
      coreChecked++;
    }
  }
  return { ist, alt, identity: { forms0to4MaxDiff: maxDiffOther, form5CoreMaxDiff: maxDiffCore, form5CorePoints: coreChecked, forms0to4Equal: maxDiffOther <= IDENT, form5CoreEqual: maxDiffCore <= IDENT } };
}

/**
 * Kantenschärfe am Quad-Rand: Diff-BBox + Zeilenprofil + Rand-Alphas
 * (identisch zur Vorgänger-Probe m11-billboard-kanten, Spawn heroX+3.0,
 * heroZ+1.8, Höhe plan.height, Suchfenster ±150 px).
 */
async function edgeStats(baselineUrl, withUrl, xM, zM, heightM) {
  const base = await toCanvas(baselineUrl);
  const withI = await toCanvas(withUrl);
  const c1 = document.createElement("canvas"); c1.width = W; c1.height = H;
  const c2 = document.createElement("canvas"); c2.width = W; c2.height = H;
  const x1 = c1.getContext("2d"), x2 = c2.getContext("2d");
  x1.drawImage(base, 0, 0); x2.drawImage(withI, 0, 0);
  const d1 = x1.getImageData(0, 0, W, H).data;
  const d2 = x2.getImageData(0, 0, W, H).data;
  const p = project(xM, heightNearest(xM, zM) + heightM, zM);
  const HALF = 150;
  const x0 = Math.max(0, Math.round(p.sx) - HALF), xE = Math.min(W, Math.round(p.sx) + HALF);
  const y0 = Math.max(0, Math.round(p.sy) - HALF), yE = Math.min(H, Math.round(p.sy) + HALF);
  const gw = xE - x0, gh = yE - y0;
  const diff = new Float32Array(gw * gh);
  let wsum = 0;
  const coreDiffs = [];
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = ((y0 + y) * W + (x0 + x)) * 4;
      const dr = d2[i] - d1[i], dg = d2[i + 1] - d1[i + 1], db = d2[i + 2] - d1[i + 2];
      const w = dr + dg + db;
      diff[y * gw + x] = w;
      if (w > wsum) wsum = w;
      coreDiffs.push(dr, dg, db, w);
    }
  }
  const COL_TH = 20, ROW_TH = 20;
  let bx0 = -1, bx1 = -1, by0 = -1, by1 = -1;
  for (let x = 0; x < gw; x++) {
    for (let y = 0; y < gh; y++) if (diff[y * gw + x] > COL_TH) { if (bx0 < 0) bx0 = x; bx1 = x; break; }
  }
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) if (diff[y * gw + x] > ROW_TH) { if (by0 < 0) by0 = y; by1 = y; break; }
  }
  if (bx0 < 0 || by0 < 0) return { empty: true, center: { sx: Math.round(p.sx), sy: Math.round(p.sy) } };
  const colHas = [];
  for (let x = bx0; x <= bx1; x++) {
    let m = 0;
    for (let y = by0; y <= by1; y++) m = Math.max(m, diff[y * gw + x]);
    colHas.push(m > COL_TH);
  }
  const rowProfile = [];
  const rowMaxProfile = [];
  let peak = 0, peakMax = 0;
  for (let y = by0; y <= by1; y++) {
    let s = 0, n = 0, mx = 0;
    for (let x = bx0; x <= bx1; x++) {
      const v = diff[y * gw + x];
      if (colHas[x - bx0]) { s += v; n++; }
      if (v > mx) mx = v;
    }
    const v = n > 0 ? s / n : 0;
    rowProfile.push(+v.toFixed(2));
    rowMaxProfile.push(+mx.toFixed(2));
    if (v > peak) peak = v;
    if (mx > peakMax) peakMax = mx;
  }
  const rp = rowProfile.length;
  const edgeAlpha = (rows) => {
    let s = 0;
    for (let k = 0; k < rows; k++) s += rowProfile[k];
    return s / rows / (peak || 1);
  };
  const edgeAlphaMax = (rows, fromEnd) => {
    let s = 0;
    for (let k = 0; k < rows; k++) s += fromEnd ? rowMaxProfile[rp - 1 - k] : rowMaxProfile[k];
    return s / rows / (peakMax || 1);
  };
  const edgeAlphaTop = +edgeAlpha(3).toFixed(4);
  let eab = 0;
  for (let k = rp - 3; k < rp; k++) eab += rowProfile[k];
  const edgeAlphaBottom = +(eab / 3 / (peak || 1)).toFixed(4);
  const edgeAlphaTopMax = +edgeAlphaMax(3, false).toFixed(4);
  const edgeAlphaBottomMax = +edgeAlphaMax(3, true).toFixed(4);
  let step = 0;
  const fifth0 = Math.max(1, Math.floor(rp * 0.8));
  for (let k = fifth0; k < rp; k++) step = Math.max(step, rowProfile[k - 1] - rowProfile[k]);
  const edgeStepBottom = +(step / (peak || 1)).toFixed(4);
  const coreCut = wsum * 0.75;
  let crs = 0, cgs = 0, cbs = 0, cn = 0;
  for (let k = 0; k < coreDiffs.length; k += 4) {
    if (coreDiffs[k + 3] >= coreCut) { crs += coreDiffs[k]; cgs += coreDiffs[k + 1]; cbs += coreDiffs[k + 2]; cn++; }
  }
  const csum = crs + cgs + cbs || 1;
  return {
    empty: false,
    center: { sx: Math.round(p.sx), sy: Math.round(p.sy) },
    bbox: { x0: x0 + bx0, x1: x0 + bx1, y0: y0 + by0, y1: y0 + by1 },
    rows: rp,
    peak: +peak.toFixed(2),
    rowProfile,
    edgeAlphaTop,
    edgeAlphaBottom,
    edgeAlphaTopMax,
    edgeAlphaBottomMax,
    edgeStepBottom,
    core: { r: +(crs / csum).toFixed(3), g: +(cgs / csum).toFixed(3), b: +(cbs / csum).toFixed(3), px: cn },
  };
}

window.__wispkante = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  fxConstants: { FX_CAP_DEFAULT, FX_LOD },
  hero: () => ({ x: heroX, z: heroZ }),
  plans: () => Object.fromEntries(["soul_beacon", "ember"].map((id) => {
    const p = weaponVfxPlan(id);
    return [id, { form: p.form, size: +p.size.toFixed(2), ttl: p.ttl, intensity: p.intensity, height: p.height, evolution: p.evolution }];
  })),
  maskGrid,
  capture: () => canvas.toDataURL("image/png"),
  /** Ein Effekt allein: auf Verlöschen warten, Re-Baseline, spawnen, n Frames. */
  async stillFor(id, frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 600) await new Promise((r) => setTimeout(r, 16));
    const plan = weaponVfxPlan(id);
    const baseline = canvas.toDataURL("image/png");
    fx.spawnWeaponFx(plan, heroX + 3.0, heroZ + 1.8, 7);
    for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    return { url: canvas.toDataURL("image/png"), quads: fx.metrics.liveQuads, baseline };
  },
  /** Bewegtbild-Basis: Spawn + 3 Frames zu fixen fx-Alter-Schritten. */
  async seqFor(id, framesList) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 600) await new Promise((r) => setTimeout(r, 16));
    const plan = weaponVfxPlan(id);
    fx.spawnWeaponFx(plan, heroX + 3.0, heroZ + 1.8, 7);
    const shots = [];
    let last = 0;
    for (const f of framesList) {
      for (let i = 0; i < f - last; i++) await new Promise((r) => requestAnimationFrame(() => r()));
      last = f;
      shots.push(canvas.toDataURL("image/png"));
    }
    return shots;
  },
  metrics: () => ({ ...fx.metrics }),
  edgeStats,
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

  // main.ts (fremder Claim, Auto-Boot) wird NICHT editiert: Probe-Entry ersetzt
  // die Modellanfrage (Muster post-dim-glow-probe).
  await context.route("**/src/render3d/main.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body }),
  );

  const page = await context.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.jsErrors.push(`console: ${m.text()}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__wispkante && window.__wispkante.hero().x > 0, null, { timeout: 30000 });
  await page.waitForTimeout(700); // GLB/Atlas-Load abwarten

  result.rendererString = await page.evaluate(() => window.__wispkante.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString);
  result.plans = await page.evaluate(() => window.__wispkante.plans());

  // Maskenraster: IST vs. ALT (Form 5) + Probe-Identität (Formen 0..4, Kern).
  result.maskGrid = await page.evaluate((v) => window.__wispkante.maskGrid(v), 7);

  // Bewegtbild-Basis (K3): soul_beacon-Sequenz, 3 Frames zu fixen fx-Altern.
  const seq = await page.evaluate(async ([i, f]) => window.__wispkante.seqFor(i, f), ["soul_beacon", [2, 6, 12]]);
  seq.forEach((url, k) => saveDataUrl(url, join(OUT, `seq-soul_beacon-${k}.png`)));

  for (const id of IDS) {
    const plan = result.plans[id];
    const frames = plan.evolution ? 6 : 1;
    const { url, quads, baseline } = await page.evaluate(
      ([i, f]) => window.__wispkante.stillFor(i, f),
      [id, frames],
    );
    const hero = await page.evaluate(() => window.__wispkante.hero());
    const stats = await page.evaluate(
      async ([b, w, x, z, h]) => window.__wispkante.edgeStats(b, w, x, z, h),
      [baseline, url, hero.x + 3.0, hero.z + 1.8, plan.height],
    );
    stats.quads = quads;
    result.effects[id] = stats;

    saveDataUrl(url, join(OUT, `still-${id}.png`));
    // Crop (300²) um den Befund + 4x-nearest-Zoom der UNTEREN Quad-Kante.
    const CS = 300;
    const crop = await page.evaluate(async ([url2, st, cs]) => {
      const img = await (new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url2; }));
      const c = document.createElement("canvas");
      c.width = cs; c.height = cs;
      const ctx = c.getContext("2d");
      const sx = Math.max(0, Math.min(1280 - cs, st.bbox ? Math.round((st.bbox.x0 + st.bbox.x1) / 2) - cs / 2 : st.center.sx - cs / 2));
      const sy = Math.max(0, Math.min(720 - cs, st.bbox ? Math.round((st.bbox.y0 + st.bbox.y1) / 2) - cs / 2 : st.center.sy - cs / 2));
      ctx.drawImage(img, sx, sy, cs, cs, 0, 0, cs, cs);
      const band = 88;
      const zx = Math.max(0, Math.min(1280 - (st.bbox.x1 - st.bbox.x0 + 8), st.bbox.x0 - 4));
      const zw = st.bbox.x1 - st.bbox.x0 + 8;
      const zy = Math.max(0, Math.min(720 - band, st.bbox.y1 - band + 16));
      const z = document.createElement("canvas");
      z.width = zw * 4; z.height = band * 4;
      const zctx = z.getContext("2d");
      zctx.imageSmoothingEnabled = false;
      zctx.drawImage(img, zx, zy, zw, band, 0, 0, z.width, z.height);
      return { crop: c.toDataURL("image/png"), zoom: z.toDataURL("image/png") };
    }, [url, stats, CS]);
    saveDataUrl(crop.crop, join(OUT, `crop-${id}.png`));
    saveDataUrl(crop.zoom, join(OUT, `zoom-kante-${id}.png`));
  }

  /* 3) Gates ------------------------------------------------------------ */
  const sb = result.effects.soul_beacon;
  const em = result.effects.ember;
  result.gatesResult = {};
  if (sb && !sb.empty) {
    result.gatesResult.soulBeacon = {
      edgeAlphaBottomMax: { ist: sb.edgeAlphaBottomMax, gate: GATES.edgeAlphaBottomMax, pass: sb.edgeAlphaBottomMax <= GATES.edgeAlphaBottomMax },
      edgeAlphaBottom: { ist: sb.edgeAlphaBottom, gate: GATES.edgeAlphaBottom, pass: sb.edgeAlphaBottom <= GATES.edgeAlphaBottom },
      edgeAlphaTopMax: { ist: sb.edgeAlphaTopMax, gate: GATES.edgeAlphaTopMax, pass: sb.edgeAlphaTopMax <= GATES.edgeAlphaTopMax },
    };
  }
  if (result.maskGrid) {
    result.gatesResult.maskIdentity = {
      forms0to4Equal: result.maskGrid.identity.forms0to4Equal,
      form5CoreEqual: result.maskGrid.identity.form5CoreEqual,
      form5CoreMaxDiff: result.maskGrid.identity.form5CoreMaxDiff,
      pass: result.maskGrid.identity.forms0to4Equal && result.maskGrid.identity.form5CoreEqual,
    };
  }
  if (sb && em && !sb.empty && !em.empty) {
    result.gatesResult.controlEmber = {
      edgeAlphaBottomMax: em.edgeAlphaBottomMax, note: "radiale Kontrolle, informativ (muss am Rand bereits ~0 sein)",
    };
  }
  result.gatesResult.renderer = { ist: result.rendererString, pass: result.rendererValid };
  result.gatesResult.jsErrors = { ist: result.jsErrors.length, pass: result.jsErrors.length === 0 };

  result.pass =
    result.gatesResult.renderer.pass &&
    result.gatesResult.jsErrors.pass &&
    result.gatesResult.maskIdentity.pass &&
    (!result.gatesResult.soulBeacon ||
      Object.values(result.gatesResult.soulBeacon).every((g) => g.pass));

  writeFileSync(join(OUT, "wisp-kante-probe.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({
    pass: result.pass, renderer: result.rendererString,
    maskGrid: result.maskGrid && {
      ist: result.maskGrid.ist, alt: result.maskGrid.alt, identity: result.maskGrid.identity,
    },
    soul_beacon: sb && !sb.empty && { edgeAlphaTop: sb.edgeAlphaTop, edgeAlphaBottom: sb.edgeAlphaBottom, edgeAlphaTopMax: sb.edgeAlphaTopMax, edgeAlphaBottomMax: sb.edgeAlphaBottomMax, edgeStepBottom: sb.edgeStepBottom, core: sb.core },
    ember: em && !em.empty && { edgeAlphaBottomMax: em.edgeAlphaBottomMax, edgeAlphaBottom: em.edgeAlphaBottom },
    jsErrors: result.jsErrors.length,
  }, null, 2));
} catch (e) {
  result.jsErrors.push(`probe: ${e.message}`);
  writeFileSync(join(OUT, "wisp-kante-probe.json"), JSON.stringify(result, null, 2));
  console.error("PROBE FAIL:", e.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  vite.kill("SIGTERM");
}
