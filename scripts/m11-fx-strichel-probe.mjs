/**
 * m11-fx-strichel-probe.mjs — Lane m11-render3d-fx-strichel-lesbarkeit (K1/K3).
 *
 * Bedarf (gem-glint-Folge P6): im Chaos-Spielbild fallen „weiße/amber Strichel"
 * auf. Gem-glint hat belegt: nicht pickups.ts. Zugeschrieben: Waffen-/Treffer-
 * VFX (fx.ts/weaponsVfx.ts), Held-Flammen, Gegner-Augen, helle Prop-Facetten.
 * Diese Probe MESSEN, ob die VFX-Strichel im Chaos lesbar (als Effekt
 * zuordenbar) sind — Grenzen V1..V8 stehen VOR der Messung in der Lane-Doku
 * (docs/lanes/m11-render3d-fx-strichel-lesbarkeit.md, K1-Tabelle).
 *
 * TEIL A — per-Effekt-Geometrie (deterministisch, Zielszene + FxLayer):
 *   Für jede Waffen-/Evo-Signatur (WEAPON_VFX_IDS) und die Sim-Effekte
 *   HIT/DEATH/CHEST wird der Effekt an fester Position gespawnt, das
 *   Baseline-Bild vorher aufgenommen und der Peak-Frame vermessen:
 *   sichtbare Ausdehnung (Diff-BBox), Dicke (minDim der hellen Komponenten),
 *   Aspekt, Dünn-Anteil, Peak-Luma, Farbe. Gate V5/V6 (FX in eigener
 *   Größenklasse, Dauer = TTL) hängt daran.
 *
 * TEIL B — Chaos-Minute-25 (DIE Abnahme-Szene der Vorgänger-Lane:
 *   buildZielszeneM25Layout, 300 Gegner, 6 Evo-Signaturen dauerhaft gespawnt,
 *   Sim eingefroren, Kamera ZIELSZENE_CAM_GAME). 16 Canvas-Frames im Abstand
 *   von 5 rAF (≈ 83 ms ≈ 1.33 s). Helle, dünne Strichel werden per CCL +
 *   Positions-Tracking vermessen: Länge (maxDim), Dicke (minDim), Duty,
 *   Farbe (weiß/amber), Flächenanteil — plus Zuordnung zu Held/Gegner
 *   (gerenderte Billboard-Matrizen) und 4x-nearest-Zoom-Crops.
 *
 *   HINWEIS (K1-Befund): Der ECHTE Spiel-Entry (`?sim=bind`) spawnt KEINE
 *   Waffen-Shots (kein spawnWeaponFx-Aufruf in main.ts — nur die Zielszene
 *   verdrahtet Waffen-VFX); live/alive sind dort ~22 Gegner, die HUD-Zahl
 *   1024 ist die view-KAPAZITÄT, nicht die Dichte. Deshalb ist die
 *   kanonische Minute-25-Szene (Zielszene m25, wie in der AD-Abnahme der
 *   fx-zielbild-Lane) die richtige Messfläche für VFX-Strichel.
 *
 * Grenzen (fixiert vor der Messung, Lane-Doku K1):
 *   V1 Länge   ≥ 90 % dünner Tracks ≤ 12 px (1x)
 *   V2 Dicke   Median minDim ≤ 2 px
 *   V3 Duty    Median-Duty ≤ 0.35, kein dünner Track duty ≥ 0.9
 *   V4 Dichte  helle dünne Pixel ≤ 0.5 % Frame-Fläche
 *   V5 FX-Trennung  per-Effekt-Ausdehnung ≥ 24 px bei 14 m (Zielszene-Kamera)
 *   V6 FX-Dauer     kein Effekt > 1.5 s, Treffer ≤ 0.2 s (TTL-Vertrag)
 *   V7 Erhalt       kühle Kern-Chroma ≥ 0.05 je Signatur, Farb-SSOT unberührt
 *   V8 Beleg        iGPU (kein SwiftShader), 0 JS-Fehler, --tag vorher/nachher
 *
 * KEINE FPS-/Zeitmessung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-fx-strichel-lesbarkeit/ (kein Deliverable).
 * --shots <dir> kopiert NUR die Zoom-Crops (Abnahme).
 *
 * Aufruf: npm run build && npx tsx scripts/m11-fx-strichel-probe.mjs --tag=vorher
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const BASE = REPO.split("\\").join("/").replace(/\/+$/, "");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && i + 1 < process.argv.length && !process.argv[i + 1].startsWith("--")) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.split("=").slice(1).join("=") : fallback;
}
const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-fx-strichel-lesbarkeit")));
const SHOTS = arg("shots", null);
const PORT = 6200 + Math.floor(Math.random() * 200);
const VWP = 1280, VHP = 720;

/** Fixierte Grenzen (Lane-Doku K1) — identisch im JSON abgelegt. */
const PINNED = {
  stroke: { lumaMin: 150, satMax: 0.55, maxDimMin: 2, minDimMax: 3, aspectMin: 2.0, staticDutyMin: 0.875, trackR: 3.5 },
  seq: { frames: 16, stepRaf: 5 },
  gates: {
    v1LenShare: 0.9, v1LenMaxPx: 12,
    v2ThickMedianMax: 2,
    v3DutyMedianMax: 0.35, v3DutyStaticMin: 0.9,
    v4DensityShareMax: 0.005,
    v5FxExtentMinPx: 24,
    v6TtlMaxS: 1.5, v6HitTtlMaxS: 0.2,
    v7KuehlChromaMin: 0.05,
  },
  camZielszene: { dist: 14, tiltDeg: 50, fov: 25, lift: 0.6, note: "ZIELSZENE_CAM_GAME" },
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

const result = {
  script: "scripts/m11-fx-strichel-probe.mjs", tag: TAG, at: new Date().toISOString(),
  pinned: PINNED, partA: null, partB: null, gates: [], errors: [], pass: false,
};
mkdirSync(OUT, { recursive: true });

/* ============================== Probe-Entry ================================= */
const body = `import * as THREE from "/@fs/${BASE}/node_modules/three/build/three.module.js";
import { FxLayer, FX_TTL, FX_SIZE, FX_INTENSITY } from "/src/render3d/fx.ts";
import { WEAPON_VFX_IDS, weaponVfxPlan, WEAPON_VFX_KUEHL_CHROMA } from "/src/render3d/weaponsVfx.ts";
import { SimEventRing } from "/src/sim/events.ts";
import { mToPx } from "/src/sim/units.ts";
import {
  buildZielszeneLayout, buildZielszeneM25Layout, createZielszeneSource, createZielszeneM25Source,
  ZIELSZENE_CAM_GAME, ZIELSZENE_RES_W, ZIELSZENE_RES_H,
} from "/src/render3d/zielszene.ts";
import { WorldField, heightNearest } from "/src/render3d/worldfield";
import { LightsRig } from "/src/render3d/lights";
import { PostPipeline } from "/src/render3d/post";
import { BillboardLayer } from "/src/render3d/billboards";
import { DetailLayer } from "/src/render3d/details";
import { PropFieldGltf } from "/src/render3d/propsGltf";
import { biomeWeights } from "/src/worldgen/biome";
import { WORLD_SEED } from "/src/render3d/terrain";

const M25 = new URLSearchParams(location.search).get("m25") === "1";
const W = ZIELSZENE_RES_W, H = ZIELSZENE_RES_H;
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
{ const gl = renderer.getContext(); gl.disable(gl.DITHER); }
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov, W / H, 0.5, 300);

const layout = M25 ? buildZielszeneM25Layout() : buildZielszeneLayout();
const source = M25 ? createZielszeneM25Source(layout) : createZielszeneSource(layout);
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
const FX_DT = 1 / 60;
let fxFrames = 0;
// m25: 6 Evo-Signaturen dauerhaft (1:1 createZielszeneRenderer("m25"), Repo-Vertrag)
const evo = M25 ? layout.evoSignatures.map((e) => ({ ...e, plan: weaponVfxPlan(e.id) })) : [];
let evoLast = evo.map(() => -1e9), evoTtl = evo.map((e) => e.plan?.ttl ?? 0), fxTime = 0;
const evoLive = () => fx.metrics.liveQuads;

function frame() {
  source.advance(0);
  lights.update(sim.playerX, sim.playerZ, 0);
  lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  billboards.update(sim, lights.lantern.position, 0);
  if (M25) {
    fxTime += FX_DT;
    for (let i = 0; i < evo.length; i++) {
      if (!evo[i].plan) continue;
      if (fxTime - evoLast[i] < evoTtl[i]) continue;
      fx.spawnWeaponFx(evo[i].plan, evo[i].x, evo[i].z, i + 1);
      evoLast[i] = fxTime; evoTtl[i] = evo[i].plan.ttl;
    }
  }
  fx.update(FX_DT, camera);
  fxFrames++;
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
function canvasData(c) { return c.toDataURL("image/png"); }
function mkCanvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
const raf = () => new Promise((r) => requestAnimationFrame(() => r()));

/**
 * Diff-Geometrie eines Effekts gegen die Baseline (Region ±half um cx/cy):
 * - Sicht-BBox (diffsum >= 10): maxDim/minDim = FX-Ausdehnung (V5)
 * - Helle Komponenten (diffsum >= 60, luma >= 100): px, maxDim/minDim,
 *   Dünn-Anteil (aspect >= 2.0 und minDim <= 3), Peak-Luma, Farbe.
 */
async function analyze(baselineUrl, effectUrl, cx, cy, half) {
  const base = await toCanvas(baselineUrl);
  const eff = await toCanvas(effectUrl);
  const c1 = mkCanvas(W, H), c2 = mkCanvas(W, H);
  const x1 = c1.getContext("2d"), x2 = c2.getContext("2d");
  x1.drawImage(base, 0, 0); x2.drawImage(eff, 0, 0);
  const d1 = x1.getImageData(0, 0, W, H).data;
  const d2 = x2.getImageData(0, 0, W, H).data;
  const x0 = Math.max(0, Math.round(cx) - half), xE = Math.min(W, Math.round(cx) + half);
  const y0 = Math.max(0, Math.round(cy) - half), yE = Math.min(H, Math.round(cy) + half);
  const gw = xE - x0, gh = yE - y0;
  const diff = new Uint16Array(gw * gh), bright = new Uint8Array(gw * gh);
  const luma = new Float32Array(gw * gh);
  let peak = 0, visPx = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const i = ((y0 + y) * W + (x0 + x)) * 4;
    const dr = Math.max(0, d2[i] - d1[i]), dg = Math.max(0, d2[i + 1] - d1[i + 1]), db = Math.max(0, d2[i + 2] - d1[i + 2]);
    const w = dr + dg + db, p = y * gw + x;
    diff[p] = w;
    luma[p] = 0.2126 * d2[i] + 0.7152 * d2[i + 1] + 0.0722 * d2[i + 2];
    if (w >= 10) visPx++;
    if (w > peak) peak = w;
    bright[p] = (w >= 60 && luma[p] >= 100) ? 1 : 0;
  }
  let vx0 = -1, vx1 = -1, vy0 = -1, vy1 = -1;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (diff[y * gw + x] >= 10) {
    if (vx0 < 0 || x < vx0) vx0 = x; if (x > vx1) vx1 = x;
    if (vy0 < 0 || y < vy0) vy0 = y; if (y > vy1) vy1 = y;
  }
  const seen = new Uint8Array(gw * gh);
  const comps = [];
  let totalPx = 0, thinPx = 0;
  for (let p = 0; p < gw * gh; p++) {
    if (!bright[p] || seen[p]) continue;
    const stack = [p]; seen[p] = 1;
    let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1, n = 0, sumR = 0, sumG = 0, sumB = 0, lmax = 0;
    while (stack.length) {
      const q = stack.pop(); const qx = q % gw, qy = (q / gw) | 0;
      n++;
      if (qx < minX) minX = qx; if (qx > maxX) maxX = qx;
      if (qy < minY) minY = qy; if (qy > maxY) maxY = qy;
      const i = ((y0 + qy) * W + (x0 + qx)) * 4;
      sumR += d2[i]; sumG += d2[i + 1]; sumB += d2[i + 2];
      if (luma[q] > lmax) lmax = luma[q];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const np = ny * gw + nx;
        if (bright[np] && !seen[np]) { seen[np] = 1; stack.push(np); }
      }
    }
    const cw = maxX - minX + 1, chh = maxY - minY + 1;
    const maxDim = Math.max(cw, chh), minDim = Math.min(cw, chh);
    const aspect = maxDim / Math.max(1, minDim);
    const thin = aspect >= 2.0 && minDim <= 3 && n >= 2;
    comps.push({ px: n, w: cw, h: chh, maxDim, minDim, aspect: +aspect.toFixed(2), thin,
      cx: +(x0 + (minX + maxX) / 2).toFixed(1), cy: +(y0 + (minY + maxY) / 2).toFixed(1),
      luma: +lmax.toFixed(0), rgb: [Math.round(sumR / n), Math.round(sumG / n), Math.round(sumB / n)] });
    totalPx += n; if (thin) thinPx += n;
  }
  comps.sort((a, b) => b.px - a.px);
  return {
    empty: vx0 < 0,
    vis: vx0 < 0 ? null : { w: vx1 - vx0 + 1, h: vy1 - vy0 + 1, maxDim: Math.max(vx1 - vx0 + 1, vy1 - vy0 + 1), minDim: Math.min(vx1 - vx0 + 1, vy1 - vy0 + 1), visPx, peakDiff: peak },
    comps: comps.slice(0, 8), nComps: comps.length, brightPx: totalPx, thinPx,
    thinShare: totalPx ? +(thinPx / totalPx).toFixed(3) : 0,
    thinMaxDim: comps.filter((c) => c.thin).reduce((m, c) => Math.max(m, c.maxDim), 0),
  };
}

async function shotsFor(kind, id, ages) {
  let guard = 0;
  while (fx.metrics.liveQuads > 0 && guard++ < 900) await raf();
  const sxM = heroX + 3.0, szM = heroZ + 1.8;
  const baseline = canvasData(canvas);
  let plan = null, ttl = null, height = 0.9;
  if (kind === "weapon") {
    plan = weaponVfxPlan(id); ttl = plan.ttl; height = plan.height;
    fx.spawnWeaponFx(plan, sxM, szM, 7);
  } else if (kind === "hit") {
    ttl = FX_TTL.hit; height = 0.9;
    ring.pushHit(0, mToPx(sxM), mToPx(szM), 10);
  } else if (kind === "death") {
    ttl = FX_TTL.death; height = 0.55;
    ring.pushDeath(0, 0, mToPx(sxM), mToPx(szM), false);
  } else {
    ttl = FX_TTL.chest; height = 0.7;
    ring.pushChest(0, mToPx(sxM), mToPx(szM));
  }
  const shots = [];
  let last = 0;
  let spawnDiag = null;
  for (const a of ages) {
    for (let i = 0; i < a - last; i++) await raf();
    last = a;
    if (a === ages[0]) spawnDiag = { liveQuads: fx.metrics.liveQuads, kinds: fx.quads.filter((q) => q.active).map((q) => q.kind), consumed: fx.metrics.consumed, dropped: fx.metrics.droppedQuads };
    shots.push(canvasData(canvas));
  }
  const proj = project(sxM, heightNearest(sxM, szM) + height, szM);
  return { baseline, shots, ttl, height, proj, quads: fx.metrics.liveQuads, spawnDiag,
    plan: plan ? { id: plan.id, evolution: plan.evolution, ttl: plan.ttl, size: plan.size, intensity: plan.intensity, form: plan.form, sprite: plan.sprite ? plan.sprite.base : null } : null };
}

/** Gerenderte Gegner-/Held-BBoxen in Screen-px (Muster main.ts kamera.figures). */
function figuresPx() {
  const v = new THREE.Vector3(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  const proj = (x, y, z) => { const p = v.set(x, y, z).project(camera); return { sx: (p.x * 0.5 + 0.5) * W, sy: (-p.y * 0.5 + 0.5) * H }; };
  const out = [];
  const mesh = billboards.mesh, mat = new THREE.Matrix4();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, mat); mat.decompose(pos, q, s);
    const h = Math.abs(s.y);
    if (!(h > 0)) continue;
    const feet = proj(pos.x, pos.y, pos.z), head = proj(pos.x, pos.y + h, pos.z);
    out.push({ sx: feet.sx, feetY: feet.sy, hPx: Math.abs(head.sy - feet.sy) });
  }
  const gy = heightNearest(heroX, heroZ);
  const hf = proj(heroX, gy, heroZ), hh = proj(heroX, gy + 1.6, heroZ);
  return { enemies: out, hero: { sx: hf.sx, feetY: hf.sy, headY: hh.sy } };
}

/**
 * Chaos-Minute-25: N Frames (step rAF Abstand) als Canvas-Snapshots, dann
 * Strichel-Census + Tracking + Attribution (Held/Gegner/Boden).
 */
async function chaosRun(nFrames, step) {
  await new Promise((r) => setTimeout(r, 300)); // Atlas/GLB
  for (let i = 0; i < 60; i++) await raf(); // Warmup (Evo-Steady-State)
  const urls = [];
  for (let f = 0; f < nFrames; f++) {
    for (let s = 0; s < step; s++) await raf();
    urls.push(canvasData(canvas));
  }
  const figs = figuresPx();
  const imgs = [];
  for (const u of urls) { const im = await toCanvas(u); imgs.push(im); }
  const w = W, h = H, F = imgs.length;
  const d2s = imgs.map((im) => { const c = mkCanvas(w, h); const x = c.getContext("2d"); x.drawImage(im, 0, 0); return x.getImageData(0, 0, w, h).data; });
  const { lumaMin, satMax, maxDimMin, minDimMax, aspectMin, trackR } = window.__STRICHEL_PIN.stroke;
  const blobsPerFrame = [];
  const glowPerFrame = [];
  let strokePxSum = 0;
  for (let f = 0; f < F; f++) {
    const d = d2s[f];
    const mask = new Int16Array(w * h).fill(-1);
    const luma = new Float32Array(w * h);
    for (let p = 0; p < w * h; p++) {
      const i = p * 4, r = d[i], g = d[i + 1], b = d[i + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      luma[p] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const sat = mx === 0 ? 0 : (mx - mn) / mx;
      if (mx >= 150 && luma[p] >= lumaMin && sat <= satMax) mask[p] = -2;
    }
    let id = 0;
    const blobs = [], glows = [];
    for (let p = 0; p < w * h; p++) {
      if (mask[p] !== -2) continue;
      const bid = id++;
      const stack = [p]; mask[p] = bid;
      let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1, n = 0, sumR = 0, sumG = 0, sumB = 0, lmax = 0;
      while (stack.length) {
        const q = stack.pop(); const qx = q % w, qy = (q / w) | 0;
        n++;
        if (qx < minX) minX = qx; if (qx > maxX) maxX = qx;
        if (qy < minY) minY = qy; if (qy > maxY) maxY = qy;
        const i = q * 4;
        sumR += d[i]; sumG += d[i + 1]; sumB += d[i + 2];
        if (luma[q] > lmax) lmax = luma[q];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = qx + dx, ny = qy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const np = ny * w + nx;
          if (mask[np] === -2) { mask[np] = bid; stack.push(np); }
        }
      }
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      const maxDim = Math.max(bw, bh), minDim = Math.min(bw, bh);
      const aspect = maxDim / Math.max(1, minDim);
      const o = { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, px: n, maxDim, minDim, aspect: +aspect.toFixed(2),
        luma: +lmax.toFixed(0), rgb: [Math.round(sumR / n), Math.round(sumG / n), Math.round(sumB / n)] };
      const isStroke = n >= 2 && maxDim >= maxDimMin && minDim <= minDimMax && aspect >= aspectMin;
      if (isStroke) { blobs.push(o); strokePxSum += n; }
      if (maxDim >= 24) glows.push(o);
    }
    blobsPerFrame.push(blobs);
    glowPerFrame.push(glows.length);
  }
  const tracks = [];
  for (let f = 0; f < F; f++) {
    for (const b of blobsPerFrame[f]) {
      let best = null, bd = trackR;
      for (const t of tracks) {
        if (t.lastF !== f - 1) continue;
        const dd = Math.hypot(t.cx - b.cx, t.cy - b.cy);
        if (dd < bd) { bd = dd; best = t; }
      }
      if (best) {
        best.frames.push(f); best.lastF = f; best.cx = b.cx; best.cy = b.cy;
        best.maxDims.push(b.maxDim); best.minDims.push(b.minDim); best.lumas.push(b.luma); best.rgbs.push(b.rgb);
      } else {
        tracks.push({ cx: b.cx, cy: b.cy, lastF: f, frames: [f], maxDims: [b.maxDim], minDims: [b.minDim], lumas: [b.luma], rgbs: [b.rgb] });
      }
    }
  }
  const med = (arr) => { if (!arr.length) return null; const s = [...arr].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const tracksOut = tracks.map((t) => {
    const maxDim = med(t.maxDims), minDim = med(t.minDims), duty = t.frames.length / F;
    const rgb = [0, 1, 2].map((k) => Math.round(t.rgbs.reduce((s, r) => s + r[k], 0) / t.rgbs.length));
    const mx = Math.max(...rgb), mn = Math.min(...rgb);
    const fam = (mx - mn) <= 30 ? "white" : (rgb[0] >= rgb[1] && rgb[1] >= rgb[2] && rgb[0] - rgb[2] >= 30) ? "amber" : "other";
    return { cx: +t.cx.toFixed(1), cy: +t.cy.toFixed(1), frames: t.frames.length, duty: +duty.toFixed(3),
      maxDim, minDim, aspect: +(maxDim / Math.max(1, minDim)).toFixed(2), luma: med(t.lumas), rgb, fam };
  });
  // Attribution: Held-Box / Gegner-Box / sonst Boden-Prop
  const blinks = tracksOut.filter((t) => t.duty < window.__STRICHEL_PIN.stroke.staticDutyMin);
  const attr = { hero: 0, enemy: 0, ground: 0 };
  const hero = figs.hero, halfHero = Math.max(14, Math.abs(hero.feetY - hero.headY) * 0.45);
  for (const t of blinks) {
    let hit = null;
    if (Math.abs(t.cx - hero.sx) <= halfHero + 8 && t.cy >= hero.headY - 12 && t.cy <= hero.feetY + 12) hit = "hero";
    if (!hit) for (const e of figs.enemies) {
      const top = e.feetY - e.hPx, hw = Math.max(8, e.hPx * 0.5);
      if (t.cx >= e.sx - hw - 4 && t.cx <= e.sx + hw + 4 && t.cy >= top - 4 && t.cy <= e.feetY + 4) { hit = "enemy"; break; }
    }
    attr[hit ?? "ground"]++;
  }
  const cr = await crops(urls[0], tracksOut.filter((t) => t.duty < window.__STRICHEL_PIN.stroke.staticDutyMin), 4);
  return { fullUrl: urls[0], tracks: tracksOut, countPerFrame: blobsPerFrame.map((b) => b.length), glowPerFrame,
    densityShare: +(strokePxSum / (F * w * h)).toFixed(5), attribution: attr, figures: figs.enemies.length,
    fxQuads: fx.metrics.liveQuads, fxKinds: Array.from(new Set(fx.quads.filter((s) => s.active).map((s) => s.kind))),
    crops: cr };
}

/** Zoom-Crops (160x120 -> 4x nearest) der dichtesten Strichel-Cluster. */
async function crops(url, tracks, n) {
  const img = await toCanvas(url);
  const blinks = tracks;
  const scored = [];
  for (let gy = 60; gy < H - 120; gy += 60) for (let gx = 40; gx < W - 160; gx += 80) {
    const cnt = blinks.filter((t) => t.cx >= gx && t.cx < gx + 160 && t.cy >= gy && t.cy < gy + 120).length;
    scored.push({ gx, gy, n: cnt });
  }
  scored.sort((a, b) => b.n - a.n);
  const picked = [];
  for (const s of scored) {
    if (picked.length >= n) break;
    if (picked.some((p) => Math.abs(p.gx - s.gx) < 200 && Math.abs(p.gy - s.gy) < 140)) continue;
    picked.push(s);
  }
  const out = [];
  for (const p of picked) {
    const c = mkCanvas(160, 120);
    c.getContext("2d").drawImage(img, p.gx, p.gy, 160, 120, 0, 0, 160, 120);
    const z = mkCanvas(640, 480);
    const zc = z.getContext("2d");
    zc.imageSmoothingEnabled = false;
    zc.drawImage(c, 0, 0, 640, 480);
    out.push({ url: z.toDataURL("image/png"), gx: p.gx, gy: p.gy, n: p.n });
  }
  return out;
}

window.__STRICHEL_PIN = { stroke: { lumaMin: 150, satMax: 0.55, maxDimMin: 2, minDimMax: 3, aspectMin: 2.0, staticDutyMin: 0.875, trackR: 3.5 } };
window.__strichel = {
  m25: M25,
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  hero: () => ({ x: heroX, z: heroZ }),
  constants: () => ({ FX_TTL, FX_SIZE, FX_INTENSITY }),
  kuehl: () => Object.fromEntries(Object.entries(WEAPON_VFX_KUEHL_CHROMA).map(([id, v]) => [id, v.chroma])),
  plans: () => Object.fromEntries(WEAPON_VFX_IDS.map((id) => { const p = weaponVfxPlan(id); return [id, p ? { ttl: p.ttl, size: p.size, intensity: p.intensity, evolution: p.evolution, form: p.form } : null]; })),
  shotsFor, analyze, capture: () => canvasData(canvas), chaosRun, crops,
  fxState: () => ({ liveQuads: fx.metrics.liveQuads, liveRings: fx.metrics.liveRings, quadKinds: Array.from(new Set(fx.quads.filter((s) => s.active).map((s) => s.kind))) }),
};
`;

/* ============================ Vite + Playwright ============================= */
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] });
async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/index.html`); if (r.ok) return; } catch { /* wartet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("dev server nicht bereit");
}
function loadPlaywright() { try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); } }
function saveDataUrl(u, p) { writeFileSync(p, Buffer.from(u.slice(u.indexOf(",") + 1), "base64")); }

const AGES = [1, 2, 4, 8, 16];
let browser = null;
try {
  await waitReady();
  const pw = loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: VWP, height: VHP } });
  await context.route("**/src/render3d/main.ts*", (route) => route.fulfill({ status: 200, contentType: "text/javascript", body }));
  const jsErrors = [];
  const logs = [];
  const hook = (tag, pg) => {
    pg.on("pageerror", (e) => jsErrors.push(`${tag} pageerror: ${e.message}`));
    pg.on("console", (m) => {
      const txt = m.text();
      if (m.type() === "error" && !/Failed to load resource/.test(txt)) jsErrors.push(`${tag} console: ${txt}`);
      else if (m.type() !== "debug" && m.type() !== "log") logs.push(`${tag} ${m.type()}: ${txt.slice(0, 200)}`);
    });
    pg.on("requestfailed", (r) => logs.push(`${tag} reqfail: ${r.url().slice(0, 160)} ${r.failure()?.errorText ?? ""}`));
    pg.on("response", (r) => { if (r.status() >= 400) logs.push(`${tag} http${r.status()}: ${r.url().slice(0, 160)}`); });
  };

  /* ---------------- TEIL A: per-Effekt-Geometrie (Basisszene) --------------- */
  const pageA = await context.newPage();
  hook("A", pageA);
  await pageA.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html`, { waitUntil: "load" });
  const A = { rendererString: null, rendererValid: false, constants: null, kuehl: null, plans: null, effects: {} };
  try {
    await pageA.waitForFunction(() => !!window.__strichel && !window.__strichel.m25, null, { timeout: 40000 });
    await pageA.waitForTimeout(800);
    A.rendererString = await pageA.evaluate(() => window.__strichel.rendererString);
    A.rendererValid = !PINNED.rendererMustNotMatch.test(String(A.rendererString));
    A.constants = await pageA.evaluate(() => window.__strichel.constants());
    A.kuehl = await pageA.evaluate(() => window.__strichel.kuehl());
    A.plans = await pageA.evaluate(() => window.__strichel.plans());
    const jobs = [
      ...Object.keys(A.plans).filter((id) => A.plans[id]).map((id) => ["weapon", id]),
      ["hit", "hit"], ["death", "death"], ["chest", "chest"],
    ];
    for (const [kind, id] of jobs) {
      const s = await pageA.evaluate(([k, i, a]) => window.__strichel.shotsFor(k, i, a), [kind, id, AGES]);
      let best = null;
      for (let k = 0; k < s.shots.length; k++) {
        const an = await pageA.evaluate(([b, e, cx, cy, h]) => window.__strichel.analyze(b, e, cx, cy, h), [s.baseline, s.shots[k], s.proj.sx, s.proj.sy, 220]);
        if (!an.empty && (!best || an.vis.peakDiff > best.an.vis.peakDiff)) best = { k, an };
      }
      const key = kind === "weapon" ? id : `fx-${kind}`;
      A.effects[key] = { kind, ttl: s.ttl, plan: s.plan, heightM: s.height, ppm: +s.proj.ppm.toFixed(1), spawnDiag: s.spawnDiag,
        peakAgeFrames: best ? AGES[best.k] : null, ageS: best ? +(AGES[best.k] / 60).toFixed(3) : null, an: best ? best.an : null };
      if (best) saveDataUrl(s.shots[best.k], join(OUT, `effect-${TAG}-${key}.png`));
    }
  } catch (e) {
    A.error = e.message;
    result.errors.push(`TEIL A: ${e.message}`);
    result.errors.push(`TEIL A pageerrors: ${jsErrors.slice(0, 6).join(" | ") || "keine"}`);
    result.errors.push(`TEIL A logs: ${logs.slice(0, 14).join(" | ") || "keine"}`);
    result.errors.push(`TEIL A diag: ${JSON.stringify(await pageA.evaluate(() => ({ strichel: typeof window.__strichel, canvas: document.querySelectorAll("canvas").length, status: document.getElementById("lf3d-status")?.textContent ?? null })).catch(() => "eval-fehler"))}`);
  }
  A.jsErrors = jsErrors.length;
  result.partA = A;

  /* ---------------- TEIL B: Chaos-Minute-25 (Zielszene m25) ----------------- */
  const B = { rendererString: null, rendererValid: false, tracks: [], strokeTracks: 0, strokesPerFrame: null,
    densityShare: null, lenPx: null, thickPx: null, duty: null, color: null, attribution: null,
    glowClass: null, fxState: null, crops: [], fullShot: null, frames: 0 };
  const pageB = await context.newPage();
  hook("B", pageB);
  try {
    await pageB.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?m25=1`, { waitUntil: "load" });
    await pageB.waitForFunction(() => !!window.__strichel && window.__strichel.m25 === true, null, { timeout: 40000 });
    const run = await pageB.evaluate(([n, s]) => window.__strichel.chaosRun(n, s), [PINNED.seq.frames, PINNED.seq.stepRaf]);
    B.frames = run.countPerFrame.length;
    B.tracks = run.tracks;
    B.strokeTracks = run.tracks.length;
    B.strokesPerFrame = { mean: +(run.countPerFrame.reduce((a, b) => a + b, 0) / run.countPerFrame.length).toFixed(1), max: Math.max(...run.countPerFrame) };
    B.densityShare = run.densityShare;
    B.attribution = run.attribution;
    B.enemyFigures = run.figures;
    B.fxState = { liveQuads: run.fxQuads, quadKinds: run.fxKinds };
    B.glowClass = { countPerFrame: { mean: +(run.glowPerFrame.reduce((a, b) => a + b, 0) / run.glowPerFrame.length).toFixed(1), max: Math.max(...run.glowPerFrame) }, note: "Komponenten maxDim >= 24 px (FX-Glow-Klasse)" };
    B.rendererString = await pageB.evaluate(() => window.__strichel.rendererString);
    B.rendererValid = !PINNED.rendererMustNotMatch.test(String(B.rendererString));

    const blinks = run.tracks.filter((t) => t.duty < PINNED.stroke.staticDutyMin);
    const statics = run.tracks.filter((t) => t.duty >= PINNED.stroke.staticDutyMin);
    const med = (arr) => { if (!arr.length) return null; const s = [...arr].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    const pctl = (arr, q) => { if (!arr.length) return null; const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
    B.lenPx = { n: blinks.length, med: med(blinks.map((t) => t.maxDim)), p75: pctl(blinks.map((t) => t.maxDim), 0.75), p90: pctl(blinks.map((t) => t.maxDim), 0.9), max: Math.max(...blinks.map((t) => t.maxDim)), shareLe12: +(blinks.filter((t) => t.maxDim <= 12).length / Math.max(1, blinks.length)).toFixed(3) };
    B.thickPx = { med: med(blinks.map((t) => t.minDim)), max: Math.max(...blinks.map((t) => t.minDim)) };
    B.duty = { med: med(blinks.map((t) => t.duty)), max: Math.max(...blinks.map((t) => t.duty)), statics: statics.length };
    B.color = { white: run.tracks.filter((t) => t.fam === "white").length, amber: run.tracks.filter((t) => t.fam === "amber").length, other: run.tracks.filter((t) => t.fam === "other").length };
    B.tracks = run.tracks.slice(0, 400);

    const full = resolve(OUT, `chaos-${TAG}-full.png`);
    saveDataUrl(run.fullUrl, full);
    B.fullShot = full.replace(OUT + "/", "");
    run.crops.forEach((c, i) => {
      const p = resolve(OUT, `strichel-${TAG}-zoom-${"abcd"[i]}.png`);
      saveDataUrl(c.url, p);
      B.crops.push(`strichel-${TAG}-zoom-${"abcd"[i]}.png`);
      if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); writeFileSync(resolve(SHOTS, `m11-fx-strichel-${TAG}-zoom-${"abcd"[i]}.png`), Buffer.from(c.url.split(",")[1], "base64")); }
    });
    B.cropPicked = run.crops.map((c) => ({ gx: c.gx, gy: c.gy, n: c.n }));
  } catch (e) {
    result.errors.push(`TEIL B: ${e.message}`);
    result.errors.push(`TEIL B pageerrors: ${jsErrors.slice(0, 6).join(" | ") || "keine"}`);
    result.errors.push(`TEIL B logs: ${logs.slice(0, 14).join(" | ") || "keine"}`);
  }
  B.jsErrors = jsErrors.filter((s) => s.startsWith("B ")).length + jsErrors.filter((s) => s.startsWith("B pageerror")).length;
  result.partB = B;
  result.errors.push(...jsErrors);
} catch (e) {
  result.errors.push(`Probe: ${e.message}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

/* ================================ Gates ==================================== */
{
  const A = result.partA, Bp = result.partB;
  const G = PINNED.gates;
  const fxEffects = A ? Object.entries(A.effects) : [];
  const fxExtents = fxEffects.filter(([, e]) => e.an && !e.an.empty).map(([id, e]) => ({ id, extent: e.an.vis.maxDim, ttl: e.ttl, ageS: e.ageS }));
  const v5 = fxExtents.filter((e) => e.extent >= G.v5FxExtentMinPx);
  result.gates.push({ check: "V5-fx-trennung", pass: fxExtents.length > 0 && v5.length === fxExtents.length,
    detail: `FX-Ausdehnung (Peak, 14 m/116 px/m): ${fxExtents.map((e) => `${e.id} ${e.extent}px`).join(", ") || "keine Messung"} (Gate >= ${G.v5FxExtentMinPx}px)` });
  const ttlBad = fxEffects.filter(([, e]) => e.kind === "weapon" && e.ttl > G.v6TtlMaxS).map(([id]) => id);
  const hitEffect = A?.effects["fx-hit"];
  result.gates.push({ check: "V6-fx-dauer", pass: ttlBad.length === 0 && !!hitEffect && hitEffect.ttl <= G.v6HitTtlMaxS,
    detail: `Signatur-TTLs <= ${G.v6TtlMaxS}s (Verstoesse: ${ttlBad.join(",") || "keine"}), Treffer-TTL ${hitEffect?.ttl ?? "?"}s <= ${G.v6HitTtlMaxS}s` });
  const kuehlIds = A?.kuehl ? Object.keys(A.kuehl) : [];
  const kuehlVals = kuehlIds.map((id) => A.kuehl[id]);
  const kuehlMin = kuehlVals.length ? Math.min(...kuehlVals) : null;
  result.gates.push({ check: "V7-erhalt-chroma", pass: kuehlMin !== null && kuehlMin >= G.v7KuehlChromaMin,
    detail: `kuehle Kern-Chroma min ${kuehlMin} ueber ${kuehlIds.length} deklarierte Kuehl-Signaturen [${kuehlIds.join(", ")}] (Gate >= ${G.v7KuehlChromaMin}; Warm-Signaturen bitgleich via tests/render3d-palette-kuehl.test.ts); Farb-SSOT unberuehrt` });

  if (Bp && Bp.lenPx) {
    result.gates.push({ check: "V1-strichel-laenge", pass: (Bp.lenPx.shareLe12 ?? 0) >= G.v1LenShare,
      detail: `${((Bp.lenPx.shareLe12 ?? 0) * 100).toFixed(1)} % der Blink-Strichel <= ${G.v1LenMaxPx}px (Gate >= ${(G.v1LenShare * 100)} %; Med ${Bp.lenPx.med}, p90 ${Bp.lenPx.p90}, Max ${Bp.lenPx.max}px, n=${Bp.lenPx.n})` });
    result.gates.push({ check: "V2-strichel-dicke", pass: (Bp.thickPx?.med ?? 99) <= G.v2ThickMedianMax,
      detail: `Dicke Median ${Bp.thickPx?.med}px, Max ${Bp.thickPx?.max}px (Gate Median <= ${G.v2ThickMedianMax})` });
    result.gates.push({ check: "V3-duty", pass: (Bp.duty?.med ?? 1) <= G.v3DutyMedianMax && (Bp.duty?.max ?? 1) < G.v3DutyStaticMin,
      detail: `Duty Median ${Bp.duty?.med}, Max ${Bp.duty?.max} (Gate Median <= ${G.v3DutyMedianMax}, Max < ${G.v3DutyStaticMin}); ${Bp.duty?.statics} statische Tracks separat` });
    result.gates.push({ check: "V4-dichte", pass: (Bp.densityShare ?? 1) <= G.v4DensityShareMax,
      detail: `Strichel-Pixel-Anteil ${((Bp.densityShare ?? 0) * 100).toFixed(3)} % (Gate <= ${(G.v4DensityShareMax * 100).toFixed(1)} %); ${Bp.strokesPerFrame?.mean} Strichel/Frame (max ${Bp.strokesPerFrame?.max})` });
  } else {
    result.gates.push({ check: "V1-V4-strichel", pass: false, detail: "keine Chaos-Frame-Messung (Teil B fehlt)" });
  }
  const v8 = !!A?.rendererValid && !!Bp?.rendererValid && result.errors.length === 0;
  result.gates.push({ check: "V8-beleg", pass: v8,
    detail: `Renderer A/B: ${A?.rendererString ?? "?"} | ${Bp?.rendererString ?? "?"} (iGPU, kein SwiftShader); JS-Fehler/Probe-Fehler ${result.errors.length}` });
  result.pass = result.gates.every((g) => g.pass);
  result.decision = result.pass
    ? "K2b dokumentiertes Ok moeglich (V1-V4 PASS + V5 trennt FX von der Strichel-Klasse) — Fix nur bei V1-V4 FAIL UND V5-Bestaetigung noetig."
    : "Gate FAIL — Ursache je Gate in gates[] pruefen; Fix-Entscheidung nur auf belegter Abweichung (Lane-Doku K1-Regel).";
}

writeFileSync(resolve(OUT, `m11-fx-strichel-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG, pass: result.pass, decision: result.decision, gates: result.gates, errors: result.errors,
  partA: result.partA ? {
    renderer: result.partA.rendererString, error: result.partA.error ?? null,
    effects: Object.fromEntries(Object.entries(result.partA.effects).map(([k, e]) => [k, { ttl: e.ttl, peakAgeFrames: e.peakAgeFrames, ppm: e.ppm,
      extent: e.an?.vis ? `${e.an.vis.w}x${e.an.vis.h}` : null, thinShare: e.an?.thinShare, thinMaxDim: e.an?.thinMaxDim, nComps: e.an?.nComps,
      top: e.an?.comps?.slice(0, 2) }])),
    kuehl: result.partA.kuehl,
  } : null,
  partB: result.partB ? {
    renderer: result.partB.rendererString, enemies: result.partB.enemyFigures, frames: result.partB.frames,
    strokeTracks: result.partB.strokeTracks, strokesPerFrame: result.partB.strokesPerFrame,
    densityShare: result.partB.densityShare, lenPx: result.partB.lenPx, thickPx: result.partB.thickPx,
    duty: result.partB.duty, color: result.partB.color, attribution: result.partB.attribution,
    glowClass: result.partB.glowClass, fxState: result.partB.fxState, crops: result.partB.crops,
    topTracks: (result.partB.tracks ?? []).filter((t) => t.duty < 0.875).sort((a, b) => b.maxDim - a.maxDim).slice(0, 12),
  } : null,
}, null, 2));
