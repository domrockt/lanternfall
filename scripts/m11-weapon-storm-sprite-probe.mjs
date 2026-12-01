/**
 * m11-weapon-storm-sprite-probe.mjs — Lane m11-render3d-weapon-storm-sprite.
 *
 * Ziel: den Blitz (`storm`, Waffe 3) im SPIELGESCHEHEN als FORM lesbar machen —
 * Vorher/Nachher-Beleg für das neu gezeichnete Blitz-Sprite
 * (`public/v2/fx/storm-blitz-f0..f3.png`) + unlit-additiven Sprite-Pfad.
 * Die Vorlane m11-render3d-weapon-storm-farbe hat belegt, dass der
 * Modulator-Hebel (mixT/gain) gesättigt ist (Kern:Bone 1,21, b−r −11,77).
 *
 * Szene: 1:1 der m25-Pfad aus src/render3d/zielszene.ts (Minute-25-Layout,
 * 300 Gegner, Nacht-Moor) — zielszene.ts wird nur KONSUMIERT, nicht editiert.
 * Aufbau wie scripts/m11-weapon-storm-probe.mjs (Vorgänger-Lane): Vite-Dev-
 * Server + Route-Interception von main.ts (kein Edit an fremden Dateien),
 * Schmiede-GLBs aus .assetforge/done. Fixpunkt: Seed (Default ZIELSZENE_SEED),
 * Spawn 3,0 m östlich des Helden, feste Frame-Zählung, fx.update mit FESTEM
 * dt 1/60, post.render mit tSec=0 ⇒ gleicher Seed/Pose = bitgleiche Szene.
 *
 * GRENZEN — VOR der Messung festgeschrieben (nicht nachträglich angepasst):
 *   G3 Kern/Bone-Luma-Verhältnis   ≥ 1.25   (Kern = hellste 100 px der Region)
 *   G4 Blitzkern b−r               ≥ +30    (kalt; isolierter Diff-Kern UND
 *                                            Region-Kern müssen kalt sein)
 *   G5 Diff-Maske mit-vs-ohne      ≥ 25/255 (mittlerer Kanalabstand der
 *                                            Diff-Pixel im Blitz-Bereich)
 *   G6 JS-Fehler                   = 0
 *   G7 Renderer                    ≠ SwiftShader/llvmpipe/software
 *   G8 Gegner im Bild              ≥ 2      (Blitz bei lebenden Gegnern)
 *   G9 Determinismus               2 Läufe gleicher Seed ⇒ gleiche Kernfarbe
 * Bone = MEDIAN der knochenfarbenen Pixel (Chroma ≤ 26, Luma ≥ 90, b ≥ r−2)
 * im BASELINE-Still. Kern = Mittel der hellsten 100 px der Region im
 * Mit-Blitz-Still (identische Metrik wie Vorlane, damit Vorher/Nachher
 * vergleichbar). Isolierter Kern = hellste 100 Diff-Pixel (echter Blitz).
 *
 * Aufruf:
 *   node scripts/m11-weapon-storm-sprite-probe.mjs --tag=vorher --seed=90211
 *   node scripts/m11-weapon-storm-sprite-probe.mjs --tag=nachher --seed=90211
 *   node scripts/m11-weapon-storm-sprite-probe.mjs --tag=nachher-s2 --seed=31337
 *   --sprites-dir=<dir>   storm-*.png aus <dir> servieren (Vorher-Sprites)
 *   --mixT=<v> --gain=<v> Modulator im Tab überschreiben (A/B, src unberührt)
 *   --res=640x360         Renderauflösung (Default 640x360, Spielbild)
 *   --frames=<n>          Frames nach dem Spawn (Default 2 = Blitz-Peak)
 * Belege: ~/games/.evidence/m11-render3d-weapon-storm-sprite/
 *           probe-<tag>.json, baseline-<tag>.png, still-<tag>-storm.png
 * Kein FPS-/Echtzeit-Lauf (feste Substeps) → ohne flock.
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(homedir(), "games/.evidence/m11-render3d-weapon-storm-sprite");
const PORT = 6900 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  const eq = hit.indexOf("=");
  return eq >= 0 ? hit.slice(eq + 1) : true;
};
const TAG = String(arg("tag", "lauf"));
const SEED = Number(arg("seed", 90211)) || 90211;
const RES = String(arg("res", "640x360")).split("x").map(Number);
const W = RES[0] || 640, H = RES[1] || 360;
const FRAMES = Number(arg("frames", 2)) || 2;
const SPRITES_DIR = arg("sprites-dir", null);
const MIX_T = arg("mixT", null);
const GAIN = arg("gain", null);

/** Feste Grenzen — VOR der Messung (Skriptkopf), nicht verhandelbar. */
const LIMITS = {
  ratioMin: 1.25,
  coreBRMin: 30,
  diffMeanMin: 25,
  jsErrorsMax: 0,
  enemiesMin: 2,
  determinism: "coreRGB run1 === run2 (exakt)",
  angles: {
    core: `Mittel der hellsten 100 px der Effektregion im Mit-Blitz-Still (${W}x${H})`,
    bone: "Median knochenfarbener Pixel (Chroma<=26, Luma>=90, b>=r-2) im Baseline-Still",
    diffMask: "mittlerer Kanalabstand (|dr|+|dg|+|db|)/3 über Diff-Luma>=8-Pixel der Region",
  },
};

const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null;
}

const result = {
  script: "scripts/m11-weapon-storm-sprite-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  seed: SEED,
  res: `${W}x${H}`,
  frames: FRAMES,
  spritesDir: SPRITES_DIR ?? "(repo public/v2/fx)",
  mixTOverride: MIX_T,
  gainOverride: GAIN,
  entry: `${BASE}/src/render3d/index.html?zielszene=m25`,
  scenario: `ZIELSZENE m25 (Seed ${SEED}, 300 Gegner) + storm-FX am Fixpunkt; ${W}x${H}`,
  limits: LIMITS,
  scene: null,
  plans: null,
  measures: null,
  determinism: null,
  spriteMetrics: null,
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

/* 1) Probe-Entry (per Route-Interception statt main.ts) -------------------- */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { FxLayer } from "${BASE}/src/render3d/fx.ts";
import { weaponVfxPlan, WEAPON_VFX_SPRITE_MOD } from "${BASE}/src/render3d/weaponsVfx.ts";
import { SimEventRing } from "${BASE}/src/sim/events.ts";
import {
  buildZielszeneM25Layout, createZielszeneM25Source, ZIELSZENE_CAM_GAME,
  ZIELSZENE_RES_W, ZIELSZENE_RES_H,
} from "${BASE}/src/render3d/zielszene.ts";
import { WorldField, heightNearest } from "${BASE}/src/render3d/worldfield";
import { LightsRig } from "${BASE}/src/render3d/lights";
import { PostPipeline } from "${BASE}/src/render3d/post";
import { BillboardLayer } from "${BASE}/src/render3d/billboards";
import { DetailLayer } from "${BASE}/src/render3d/details";
import { PropFieldGltf } from "${BASE}/src/render3d/propsGltf";
import { biomeWeights } from "${BASE}/src/worldgen/biome";
import { WORLD_SEED } from "${BASE}/src/render3d/terrain";

const W = ${W}, H = ${H}, SEED = ${SEED};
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

const layout = buildZielszeneM25Layout(SEED);
const source = createZielszeneM25Source(layout);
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
const fx = new FxLayer(scene, new SimEventRing(64));

const biomeScratch = new Float32Array(3);
const heroX = sim.playerX, heroZ = sim.playerZ;
const FX_X = heroX + 3.0, FX_Z = heroZ + 1.8;
const FIXED_DT = 1 / 60;

function frame() {
  renderer.info.reset();
  lights.update(sim.playerX, sim.playerZ, 0);
  lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  billboards.update(sim, lights.lantern.position, 0);
  fx.update(FIXED_DT, camera);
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

const nextFrames = (n) => new Promise((res) => {
  let i = 0;
  const step = () => (++i >= n ? res() : requestAnimationFrame(step));
  requestAnimationFrame(step);
});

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
function ctxOf(img) {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d"); x.drawImage(img, 0, 0);
  return x.getImageData(0, 0, W, H).data;
}
const lumaAt = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];

async function boneRef(baselineUrl) {
  const d = ctxOf(await toCanvas(baselineUrl));
  const L = [], BR = [];
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const l = lumaAt(d, i);
    if (Math.max(r, g, b) - Math.min(r, g, b) <= 26 && l >= 90 && b >= r - 2) { L.push(l); BR.push(b - r); }
  }
  L.sort((a, b) => a - b); BR.sort((a, b) => a - b);
  const med = (a) => (a.length ? a[a.length >> 1] : 0);
  return { px: L.length, luma: +med(L).toFixed(2), bR: +med(BR).toFixed(2) };
}

/**
 * Kern + Blitzfarben + Diff-Maske in der Effektregion.
 * core = hellste 100 px im Mit-Still (Vorlane-Metrik); coreIsolated = hellste
 * 100 Diff-Pixel; diffMask = mittlerer Kanalabstand über Diff-Luma>=8-Pixel.
 */
async function stormStats(baselineUrl, withUrl, xM, zM, sizeM, heightM) {
  const base = ctxOf(await toCanvas(baselineUrl));
  const withD = ctxOf(await toCanvas(withUrl));
  const p = project(xM, heightNearest(xM, zM) + heightM, zM);
  const half = Math.max(24, Math.round((sizeM / 2) * p.ppm * 1.15));
  const x0 = Math.max(0, Math.round(p.sx) - half), xE = Math.min(W, Math.round(p.sx) + half);
  const y0 = Math.max(0, Math.round(p.sy) - half), yE = Math.min(H, Math.round(p.sy) + half);
  const px = [];
  const diff = [];
  const buckets = new Map();
  let dSum = 0, dN = 0;
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const l = lumaAt(withD, i);
      px.push({ l, r: withD[i], g: withD[i + 1], b: withD[i + 2], i });
      const dl = l - lumaAt(base, i);
      const dr = withD[i] - base[i], dg = withD[i + 1] - base[i + 1], db = withD[i + 2] - base[i + 2];
      diff.push({ dl, l, r: withD[i], g: withD[i + 1], b: withD[i + 2], d: (Math.abs(dr) + Math.abs(dg) + Math.abs(db)) / 3 });
      if (dl >= 8) { dSum += (Math.abs(dr) + Math.abs(dg) + Math.abs(db)) / 3; dN++; }
      if (dl >= 20) {
        const key = ((withD[i] >> 3) << 10) | ((withD[i + 1] >> 3) << 5) | (withD[i + 2] >> 3);
        buckets.set(key, (buckets.get(key) ?? 0) + 1);
      }
    }
  }
  const mean = (arr, f) => (arr.length ? arr.reduce((s, v) => s + f(v), 0) / arr.length : 0);
  const top = [...px].sort((a, b) => b.l - a.l).slice(0, 100);
  const topDiff = [...diff].sort((a, b) => b.dl - a.dl).slice(0, 100);
  return {
    region: { x0, y0, x1: xE, y1: yE, w: xE - x0, h: yE - y0 },
    core: {
      luma: +mean(top, (v) => v.l).toFixed(2),
      bR: +mean(top, (v) => v.b - v.r).toFixed(2),
      rgb: [Math.round(mean(top, (v) => v.r)), Math.round(mean(top, (v) => v.g)), Math.round(mean(top, (v) => v.b))],
      px: top.length,
    },
    coreIsolated: {
      luma: +mean(topDiff, (v) => v.l).toFixed(2),
      bR: +mean(topDiff, (v) => v.b - v.r).toFixed(2),
      rgb: [Math.round(mean(topDiff, (v) => v.r)), Math.round(mean(topDiff, (v) => v.g)), Math.round(mean(topDiff, (v) => v.b))],
      diffLuma: +mean(topDiff, (v) => v.dl).toFixed(2),
      px: topDiff.length,
    },
    diffMask: { meanChannelDist: +(dN ? dSum / dN : 0).toFixed(2), px: dN },
    peakLuma: +top[0].l.toFixed(2),
    distinctColors: [...buckets.values()].filter((n) => n >= 8).length,
    effectPx: [...buckets.values()].reduce((s, n) => s + n, 0),
  };
}

/** 2x-nearest-Crop-Paar (Baseline | Mit-Blitz) ohne Beschriftung für die AD-Sicht. */
async function pairSheet(baselineUrl, withUrl, cx, cy) {
  const S = 218;
  const sx = Math.max(0, Math.min(W - S, cx - S / 2));
  const sy = Math.max(0, Math.min(H - S, cy - S / 2));
  const c = document.createElement("canvas"); c.width = S * 2 * 2; c.height = S * 2;
  const x = c.getContext("2d"); x.imageSmoothingEnabled = false;
  const a = await toCanvas(baselineUrl), b = await toCanvas(withUrl);
  x.drawImage(a, sx, sy, S, S, 0, 0, S * 2, S * 2);
  x.drawImage(b, sx, sy, S, S, S * 2, 0, S * 2, S * 2);
  return c.toDataURL("image/png");
}

/** Gegner im Bild + im Blitz-Nahfeld (>= 2 gefordert). */
function enemiesInFrame() {
  let inFrame = 0, nearFx = 0;
  for (const e of layout.enemies) {
    const eye = heightNearest(e.x, e.z) + 0.6;
    const p = project(e.x, eye, e.z);
    if (p.sx >= 0 && p.sx < W && p.sy >= 0 && p.sy < H) {
      inFrame++;
      if (Math.hypot(e.x - FX_X, e.z - FX_Z) <= 8) nearFx++;
    }
  }
  return { inFrame, nearFx, total: layout.enemies.length };
}

/** Sprite-Formmaße der tatsächlich geladenen storm-blitz-Frames (128er-Raster). */
async function spriteMetrics() {
  const frames = [];
  for (let f = 0; f < 4; f++) {
    const im = await toCanvas(location.origin + "/v2/fx/storm-blitz-f" + f + ".png");
    const c = document.createElement("canvas"); c.width = 128; c.height = 128;
    const x = c.getContext("2d"); x.drawImage(im, 0, 0, 128, 128);
    const d = x.getImageData(0, 0, 128, 128).data;
    let opaque = 0, corePx = 0;
    const tones = new Set();
    const px = [];
    const rowW = new Array(128).fill(0);
    for (let yy = 0; yy < 128; yy++) {
      for (let xx = 0; xx < 128; xx++) {
        const i = (yy * 128 + xx) * 4;
        const a = d[i + 3];
        if (a < 64) continue;
        opaque++; rowW[yy]++;
        const l = lumaAt(d, i);
        if (l >= 200) corePx++;
        tones.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4));
        px.push({ r: d[i], g: d[i + 1], b: d[i + 2], l });
      }
    }
    px.sort((a, b) => b.l - a.l);
    const top = px.slice(0, 100);
    const mean = (arr, k) => (arr.length ? arr.reduce((s, v) => s + v[k], 0) / arr.length : 0);
    const widths = rowW.filter((w) => w > 0);
    widths.sort((a, b) => a - b);
    frames.push({
      f,
      coverage: +(opaque / (128 * 128)).toFixed(3),
      opaquePx: opaque,
      corePx,
      coreLuma: +mean(top, "l").toFixed(1),
      coreRGB: [Math.round(mean(top, "r")), Math.round(mean(top, "g")), Math.round(mean(top, "b"))],
      coreBR: +(mean(top, "b") - mean(top, "r")).toFixed(1),
      tones: tones.size,
      rowWidthMedian: widths.length ? widths[widths.length >> 1] : 0,
      rowWidthMax: widths.length ? widths[widths.length - 1] : 0,
    });
  }
  const cov = frames.map((f) => f.coverage);
  return {
    frames,
    allTile128: true,
    coreLumaMin: Math.min(...frames.map((f) => f.coreLuma)),
    coreBRMin: Math.min(...frames.map((f) => f.coreBR)),
    maxTones: Math.max(...frames.map((f) => f.tones)),
    coverageMean: +(cov.reduce((s, v) => s + v, 0) / cov.length).toFixed(3),
  };
}

window.__stormp = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  propsReady: props.ready,
  seed: SEED,
  mod: () => JSON.parse(JSON.stringify(WEAPON_VFX_SPRITE_MOD.storm)),
  plan: () => {
    const p = weaponVfxPlan("storm");
    return { size: +p.size.toFixed(3), height: +p.height.toFixed(3), ttl: p.ttl, sprite: p.sprite ?? null, mixT: p.mixT ?? null };
  },
  scene: () => ({
    enemies: layout.enemies.length, evoSignatures: layout.evoSignatures.length,
    seed: layout.seed, hero: { x: +heroX.toFixed(3), z: +heroZ.toFixed(3) },
    fx: { x: +FX_X.toFixed(3), z: +FX_Z.toFixed(3) },
  }),
  enemiesInFrame,
  atlas: () => { const a = fx.spriteAtlas; return a ? { ready: a.ready, failed: a.failed, loaded: a.loaded, total: a.total } : null; },
  metrics: () => ({ ...fx.metrics }),
  capture: () => canvas.toDataURL("image/png"),
  async stormStill(frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 500) await nextFrames(1);
    fx.time = 0;
    fx.spawnWeaponFx(weaponVfxPlan("storm"), FX_X, FX_Z, 7);
    await nextFrames(frames);
    return canvas.toDataURL("image/png");
  },
  async quiet() {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 500) await nextFrames(1);
    return canvas.toDataURL("image/png");
  },
  boneRef, stormStats, pairSheet, spriteMetrics,
  setMod(mixT, gain) {
    const m = WEAPON_VFX_SPRITE_MOD.storm;
    m.mixT = mixT; m.gain = gain;
    return { ...m };
  },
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
  const context = await browser.newContext({ viewport: { width: W, height: H } });

  if (SPRITES_DIR) {
    const dir = String(SPRITES_DIR).replace(/^~/, homedir());
    await context.route("**/v2/fx/storm-*.png", (route) => {
      const name = route.request().url().split("/").pop();
      const p = join(dir, name);
      if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
      return route.fulfill({ status: 200, contentType: "image/png", body: readFileSync(p) });
    });
  }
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

  await page.goto(`${BASE}/src/render3d/index.html?zielszene=m25`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__stormp), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__stormp.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.scene = await page.evaluate(() => window.__stormp.scene());

  if (MIX_T !== null || GAIN !== null) {
    const baseMod = await page.evaluate(() => window.__stormp.mod());
    const mixT = MIX_T !== null ? Number(MIX_T) : baseMod.mixT;
    const gain = GAIN !== null ? Number(GAIN) : baseMod.gain;
    result.modOverride = await page.evaluate(([m, g]) => window.__stormp.setMod(m, g), [mixT, gain]);
  }
  result.plans = await page.evaluate(() => window.__stormp.plan());
  result.mod = await page.evaluate(() => window.__stormp.mod());

  await page.waitForFunction(() => { const a = window.__stormp.atlas(); return a && a.ready; }, null, { timeout: 60000 });
  result.atlas = await page.evaluate(() => window.__stormp.atlas());

  try {
    await page.waitForFunction(
      () => Boolean(window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true),
      null, { timeout: 30000 },
    );
  } catch {
    result.errors.push("Gegner-Sheets nicht gebunden (Timeout 30 s) — Mock-Blöcke im Still?");
  }
  result.enemySheets = await page.evaluate(() => {
    const a = window.__lf3dBillboardAtlas;
    return a ? { sheetsReady: a.sheetsReady === true, real: (a.real ?? []).length, fallback: (a.fallback ?? []).length } : null;
  });

  result.enemies = await page.evaluate(() => window.__stormp.enemiesInFrame());
  result.spriteMetrics = await page.evaluate(() => window.__stormp.spriteMetrics());

  const baseUrl = await page.evaluate(() => window.__stormp.quiet());
  saveDataUrl(baseUrl, join(OUT, `baseline-${TAG}.png`));
  const bone = await page.evaluate((b) => window.__stormp.boneRef(b), baseUrl);

  const withUrl = await page.evaluate((n) => window.__stormp.stormStill(n), FRAMES);
  saveDataUrl(withUrl, join(OUT, `still-${TAG}-storm.png`));
  const s = await page.evaluate(
    ([b, w, p]) => window.__stormp.stormStats(b, w, window.__stormp.scene().fx.x, window.__stormp.scene().fx.z, p.size, p.height),
    [baseUrl, withUrl, result.plans],
  );

  const withUrl2 = await page.evaluate((n) => window.__stormp.stormStill(n), FRAMES);
  saveDataUrl(withUrl2, join(OUT, `still-${TAG}-storm-run2.png`));
  const s2 = await page.evaluate(
    ([b, w, p]) => window.__stormp.stormStats(b, w, window.__stormp.scene().fx.x, window.__stormp.scene().fx.z, p.size, p.height),
    [baseUrl, withUrl2, result.plans],
  );

  const pairUrl = await page.evaluate(
    ([b, w, cx, cy]) => window.__stormp.pairSheet(b, w, cx, cy),
    [baseUrl, withUrl, s.region.x0 + Math.round((s.region.x1 - s.region.x0) / 2), s.region.y0 + Math.round((s.region.y1 - s.region.y0) / 2)],
  );
  saveDataUrl(pairUrl, join(OUT, `paar-${TAG}-storm.png`));

  result.measures = {
    bone,
    storm: s,
    ratio: +(s.core.luma / Math.max(1e-6, bone.luma)).toFixed(3),
  };
  result.determinism = {
    run1: s.core.rgb,
    run2: s2.core.rgb,
    equal: JSON.stringify(s.core.rgb) === JSON.stringify(s2.core.rgb),
    lumaDelta: +(s2.core.luma - s.core.luma).toFixed(2),
  };
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

/* 3) Tore (Grenzen aus dem Skriptkopf) ------------------------------------- */

const m = result.measures;
if (m) {
  result.gates = {
    G3_ratio: { value: m.ratio, min: LIMITS.ratioMin, pass: m.ratio >= LIMITS.ratioMin },
    G4_coreBR: {
      value: { region: m.storm.core.bR, isolated: m.storm.coreIsolated.bR },
      min: LIMITS.coreBRMin,
      pass: m.storm.core.bR >= LIMITS.coreBRMin && m.storm.coreIsolated.bR >= LIMITS.coreBRMin,
    },
    G5_diffMask: { value: m.storm.diffMask.meanChannelDist, min: LIMITS.diffMeanMin, pass: m.storm.diffMask.meanChannelDist >= LIMITS.diffMeanMin },
    G6_jsErrors: { value: result.errors.length, max: LIMITS.jsErrorsMax, pass: result.errors.length === 0 },
    G7_renderer: { value: result.rendererString, pass: result.rendererValid },
    G8_enemies: { value: result.enemies, min: LIMITS.enemiesMin, pass: (result.enemies?.inFrame ?? 0) >= LIMITS.enemiesMin },
    G9_determinism: { value: result.determinism, pass: result.determinism?.equal === true },
  };
  result.pass = Object.values(result.gates).every((g) => g.pass);
}

writeFileSync(join(OUT, `probe-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG, seed: SEED, res: `${W}x${H}`, frames: FRAMES,
  mod: result.mod, modOverride: result.modOverride ?? null,
  enemies: result.enemies, spriteMetrics: result.spriteMetrics,
  measures: result.measures, determinism: result.determinism,
  gates: result.gates, pass: result.pass, errors: result.errors,
}, null, 2));
// Messlauf war erfolgreich, auch wenn die Vorher-Grenzen (erwartet) reißen.
process.exit(m ? 0 : 1);
