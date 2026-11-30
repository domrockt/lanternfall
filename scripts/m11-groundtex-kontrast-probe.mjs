/**
 * m11-groundtex-kontrast-probe.mjs — Lane m11-worldgen-groundtex-kontrast-pool.
 *
 * WAS: Pool-Zoom-Crop + Basis-Messwerte für die art-director-FAIL-Korrekturen
 * (m11-world-boden-detail #22096, Note 3,5):
 *   (a) Luma-Spread der Basistextur IM Laternen-Lichtkreis: Pool-Zoom-Cam
 *       (game-Stil, dist 6 — Bild liegt fast ganz im Lichtkreis R = 2,45 m)
 *       + lit-Maske (Luma >= 102/255 ≈ 40 %, Gate-Maß der boden-licht-Lane).
 *       Gemessen: mean/std/p05/p95/spread — Ziel nachher: Spread 20–30 Luma
 *       (Zielband "±10–15 Luma" um den Pool-Mittelwert).
 *   (b) Decal-Dichte < 3 m um den Helden-Anker (placeDetails deterministisch,
 *       gleiche Parameter wie die Live-Szene: FIELD, Seed 1234, MOOR_DETAILS).
 *   (c) Riss-Kontrast aus groundtex.ts (Kern-Luma vs. Nachbarschafts-Ring)
 *       + Textur-Makro-Amplitude (p05/p95 ohne Riss-Kerne/Schimmer) — Basis
 *       für die K2-Skalierungsableitung (kein manueller Tuning-Loop).
 *
 * KEINE flock-Sperre: Standbild-Messung ohne Sim-Last (Muster
 * m11-boden-detail-probe.mjs, gleiche Begründung).
 *
 * Aufruf: node scripts/m11-groundtex-kontrast-probe.mjs --label vor|nach [--out DIR]
 * Belege: ~/games/.evidence/m11-worldgen-groundtex-kontrast-pool/
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const LABEL = arg("label", "vor");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-worldgen-groundtex-kontrast-pool")));
const PORT = 6890 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

/** Zwei Kameras am Helden-Anker (wird im Browser via findWalkableAnchor()
 *  gesetzt — gleiche Kamera-Stil-Konstanten wie die boden-detail-Probe):
 *  cam0 = Pool-Zoom (dist 6 → Blick fast ganz im Lichtkreis),
 *  cam1 = game-Kontext (dist 14 = ZIELSZENE_CAM_GAME). */
const CAMS = [
  { name: "pool", dist: 6 },
  { name: "game", dist: 14 },
];

const result = {
  script: "scripts/m11-groundtex-kontrast-probe.mjs",
  at: new Date().toISOString(),
  label: LABEL,
  entry: `${BASE}/src/render3d/index.html?groundtex-kontrast=1`,
  rendererString: null,
  rendererValid: false,
  anchor: null,
  decalNear: null,
  texStats: null,
  crackContrast: null,
  shots: {},
  poolStats: {},
  errors: [],
  pass: false,
};

/* 1) Probe-Body (Route-Interception statt main.ts — KEIN Edit an main.ts) --- */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { WorldField, heightNearest, findWalkableAnchor, FIELD } from "${BASE}/src/render3d/worldfield";
import { LightsRig } from "${BASE}/src/render3d/lights";
import { PostPipeline } from "${BASE}/src/render3d/post";
import { DetailLayer } from "${BASE}/src/render3d/details";
import { ZIELSZENE_CAM_GAME, ZIELSZENE_RES_W, ZIELSZENE_RES_H } from "${BASE}/src/render3d/zielszene";
import { MOOR_DETAILS, placeDetails } from "${BASE}/assets/world/detail-set";
import { makeGroundTextureData, GROUND_TEX_PX } from "${BASE}/src/worldgen/groundtex";
import { biomeWeights } from "${BASE}/src/worldgen/biome";
import { WORLD_SEED } from "${BASE}/src/render3d/terrain";

const W = ZIELSZENE_RES_W, H = ZIELSZENE_RES_H;
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
{
  const gl = renderer.getContext();
  gl.disable(gl.DITHER);
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov ?? 25, W / H, 0.5, 300);

const anchor = findWalkableAnchor();
const world = new WorldField(null);
scene.add(world.group);
const lights = new LightsRig(scene);
const post = new PostPipeline(renderer, W, H);
const details = new DetailLayer();
scene.add(details.group);

const CAMS = ${JSON.stringify(CAMS)};
const biomeScratch = new Float32Array(3);

function setCam(i) {
  const c = CAMS[i];
  const tilt = ((ZIELSZENE_CAM_GAME.tiltDeg ?? 50) * Math.PI) / 180;
  const dist = c.dist;
  const groundY = heightNearest(anchor.x, anchor.z);
  const texel = (2 * dist * Math.tan(((ZIELSZENE_CAM_GAME.fov ?? 25) * Math.PI) / 360)) / H;
  const sx = Math.round(anchor.x / texel) * texel;
  const sz = Math.round(anchor.z / texel) * texel;
  camera.position.set(sx, groundY + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = ZIELSZENE_CAM_GAME.fov ?? 25;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, groundY + (ZIELSZENE_CAM_GAME.lift ?? 0.6), sz);
  lights.update(sx, sz, 0);
  lights.setBiome(biomeWeights(sx, sz, WORLD_SEED, biomeScratch));
  world.update(camera.position, lights.lantern.position, 0);
  details.update(camera.position, new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), 0);
  return groundY;
}

async function frames(n) {
  for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(() => r()));
}

/** Luma-Wert-Array des Frames (0-255, Abtast alle 2 px). */
function lumaValues() {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.drawImage(canvas, 0, 0);
  const d = g.getImageData(0, 0, W, H).data;
  const vals = new Float32Array((W / 2) * (H / 2));
  let k = 0;
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      vals[k++] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    }
  }
  return vals;
}

/** 2× nearest Zoom-Crop (Mitte, srcB halbe Bildbreite) als DataURL. */
function zoomCropDataURL(srcB) {
  const sx = Math.round(W / 2 - srcB / 2), sy = Math.round(H / 2 - (srcB * 3) / 8);
  const cw = srcB, chh = Math.round((srcB * 3) / 4);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(canvas, sx, sy, cw, chh, Math.round(W / 2 - cw), Math.round(H / 2 - chh), 2 * cw, 2 * chh);
  return c.toDataURL("image/png");
}

window.__gk = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  anchor,
  /** Decals < 3 m (bzw. < 2,45 m Pool-Radius) um den Anker — flache
   *  Boden-Decals (K3-Hebel), gleiche Platzierung wie die Live-Szene. */
  decalNear: () => {
    const FLAT = ["detail_crack", "detail_puddle", "detail_tritte", "detail_rinne", "detail_moss_isle", "detail_moss_fleck", "detail_root"];
    const all = placeDetails(FIELD, 1234, MOOR_DETAILS);
    const byKind3 = {}, byKindPool = {};
    let n3 = 0, nPool = 0;
    for (const d of all) {
      if (!FLAT.includes(d.recipeId)) continue;
      const dx = d.x - anchor.x, dz = d.y - anchor.z;
      const r2 = dx * dx + dz * dz;
      if (r2 <= 9) { byKind3[d.recipeId] = (byKind3[d.recipeId] ?? 0) + 1; n3++; }
      if (r2 <= 2.45 * 2.45) { byKindPool[d.recipeId] = (byKindPool[d.recipeId] ?? 0) + 1; nPool++; }
    }
    return { n3, byKind3, nPool, byKindPool, flatTotal: all.filter((d) => FLAT.includes(d.recipeId)).length };
  },
  /** Textur-Statistik + Riss-Kontrast aus groundtex.ts (Kern vs. Ring). */
  texStats: () => {
    const s = GROUND_TEX_PX;
    const tex = makeGroundTextureData(1234);
    const luma = (x, y) => tex.data[(((y % s) + s) % s) * s * 4 + (((x % s) + s) % s) * 4];
    // Debug-Masken: groundtex füllt nur VORBELEGTE Keys → Maschinen anlegen.
    const dbg = {
      crack: new Uint8Array(s * s),
      puddle: new Uint8Array(s * s),
      shimmer: new Uint8Array(s * s),
    };
    makeGroundTextureData(1234, dbg);
    const crack = dbg.crack;
    let coreSum = 0, coreN = 0;
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++)
        if (crack[y * s + x]) { coreSum += luma(x, y); coreN++; }
    // Ring: Nachbarn im Umkreis 4-6 px um Kerne (keine Kern-/Saum-Pixel).
    let ringSum = 0, ringN = 0;
    for (let y = 3; y < s - 3; y += 2)
      for (let x = 3; x < s - 3; x += 2) {
        if (crack[y * s + x]) continue;
        let near = false;
        for (let dy = -6; dy <= 6 && !near; dy += 1)
          for (let dx = -6; dx <= 6 && !near; dx += 1) {
            const r2 = dx * dx + dy * dy;
            if (r2 < 16 || r2 > 36) continue;
            if (crack[(y + dy) * s + (x + dx)]) near = true;
          }
        if (near) { ringSum += luma(x, y); ringN++; }
      }
    // Makro-Amplitude: Luma-Verteilung OHNE Riss-Kerne/Saum (Basis-Patches).
    const vals = [];
    for (let y = 0; y < s; y += 2)
      for (let x = 0; x < s; x += 2) {
        let nearCrack = false;
        for (let dy = -2; dy <= 2 && !nearCrack; dy++)
          for (let dx = -2; dx <= 2 && !nearCrack; dx++) if (crack[(y + dy) * s + (x + dx)]) nearCrack = true;
        if (!nearCrack) vals.push(luma(x, y));
      }
    vals.sort((a, b) => a - b);
    const q = (p) => vals[Math.floor(p * (vals.length - 1))];
    const shimmer = dbg.shimmer;
    let shimmerN = 0;
    for (let i = 0; i < s * s; i++) if (shimmer[i]) shimmerN++;
    let puddleN = 0;
    for (let i = 0; i < s * s; i++) if (dbg.puddle[i]) puddleN++;
    return {
      size: s,
      macroP05: q(0.05), macroP50: q(0.5), macroP95: q(0.95),
      macroSpread: +(q(0.95) - q(0.05)).toFixed(2),
      crackCoreMean: coreN ? +(coreSum / coreN).toFixed(2) : null,
      crackRingMean: ringN ? +(ringSum / ringN).toFixed(2) : null,
      crackN: coreN,
      crackRingN: ringN,
      crackContrastRatio: coreN && ringN ? +((ringSum / ringN) / (coreSum / coreN)).toFixed(3) : null,
      puddleSharePct: +((100 * puddleN) / (s * s)).toFixed(2),
      shimmerPx: shimmerN,
    };
  },
  async shot(i) {
    const groundY = setCam(i);
    await frames(3);
    post.render(scene, camera);
    const vals = lumaValues();
    const sorted = Float32Array.from(vals).sort();
    const q = (p) => sorted[Math.floor(p * (sorted.length - 1))];
    // lit-Maske: Luma >= 102 (40 %) — Gate-Maß der boden-licht-Lane.
    const lit = [];
    for (let k = 0; k < vals.length; k++) if (vals[k] >= 102) lit.push(vals[k]);
    lit.sort((a, b) => a - b);
    const lq = (arr, p) => arr[Math.floor(p * (arr.length - 1))];
    let litMean = 0;
    for (const v of lit) litMean += v;
    litMean = lit.length ? litMean / lit.length : 0;
    let litVar = 0;
    for (const v of lit) litVar += (v - litMean) * (v - litMean);
    // Highpass-Struktur im Lichtkreis (Muster boden-detail-Probe: Luma-Std
    // nach Box-Tiefpass) — trennt TEXTUR-Struktur vom radialen Falloff-
    // Gradienten. Box 8 px = 4 Samples im 2-px-Raster.
    const sw = W / 2, sh = H / 2;
    const blur = new Float32Array(vals.length);
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        let s2 = 0, n2 = 0;
        for (let dy = -4; dy <= 4; dy += 2) {
          const yy = y + dy;
          if (yy < 0 || yy >= sh) continue;
          for (let dx = -4; dx <= 4; dx += 2) {
            const xx = x + dx;
            if (xx < 0 || xx >= sw) continue;
            s2 += vals[yy * sw + xx]; n2++;
          }
        }
        blur[y * sw + x] = s2 / n2;
      }
    const hp = [];
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        if (vals[y * sw + x] < 102) continue;
        hp.push(vals[y * sw + x] - blur[y * sw + x]);
      }
    let hpMean = 0;
    for (const v of hp) hpMean += v;
    hpMean = hp.length ? hpMean / hp.length : 0;
    let hpVar = 0;
    for (const v of hp) hpVar += (v - hpMean) * (v - hpMean);
    const stats = {
      all: { p05: +q(0.05).toFixed(2), p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), spread: +(q(0.95) - q(0.05)).toFixed(2) },
      lit: lit.length > 100
        ? {
            n: lit.length, sharePct: +((100 * lit.length) / vals.length).toFixed(1),
            mean: +litMean.toFixed(2), std: +Math.sqrt(litVar / lit.length).toFixed(2),
            p05: +lq(lit, 0.05).toFixed(2), p95: +lq(lit, 0.95).toFixed(2),
            spread: +(lq(lit, 0.95) - lq(lit, 0.05)).toFixed(2),
          }
        : null,
      litHighpass: hp.length > 100 ? { n: hp.length, mean: +hpMean.toFixed(2), std: +Math.sqrt(hpVar / hp.length).toFixed(2) } : null,
    };
    return {
      full: canvas.toDataURL("image/png"),
      crop: zoomCropDataURL(480),
      groundY,
      cam: { ...CAMS[i] },
      info: { calls: renderer.info.render.calls, tris: renderer.info.render.triangles },
      stats,
    };
  },
};
`;

/* 2) Vite-Dev-Server + Playwright (Muster m11-boden-detail-probe.mjs) ------- */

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
  await context.route("**/src/render3d/main.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body }),
  );
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (/Failed to load resource/.test(m.text())) return;
    if (/\[vite\] (connecting|connected)/.test(m.text())) return;
    if (/Multiple instances of Three\.js/.test(m.text())) return;
    result.errors.push(`console.${m.type()}: ${m.text()}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html?groundtex-kontrast=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__gk), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__gk.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  result.anchor = await page.evaluate(() => window.__gk.anchor);
  result.decalNear = await page.evaluate(() => window.__gk.decalNear());
  result.texStats = await page.evaluate(() => window.__gk.texStats());

  for (let i = 0; i < CAMS.length; i++) {
    const shot = await page.evaluate((ci) => window.__gk.shot(ci), i);
    const pngPath = join(OUT, `shot-${LABEL}-${CAMS[i].name}.png`);
    const cropPath = join(OUT, `crop-${LABEL}-${CAMS[i].name}.png`);
    saveDataUrl(shot.full, pngPath);
    saveDataUrl(shot.crop, cropPath);
    result.shots[CAMS[i].name] = {
      image: `shot-${LABEL}-${CAMS[i].name}.png`,
      crop: `crop-${LABEL}-${CAMS[i].name}.png`,
      groundY: shot.groundY,
      cam: shot.cam,
      info: shot.info,
    };
    result.poolStats[CAMS[i].name] = shot.stats;
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

result.pass =
  result.rendererValid &&
  result.errors.length === 0 &&
  Object.keys(result.shots).length === CAMS.length &&
  result.texStats !== null;

writeFileSync(join(OUT, `groundtex-kontrast-probe-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  renderer: result.rendererString,
  anchor: result.anchor,
  decalNear: result.decalNear,
  texStats: result.texStats,
  poolStats: result.poolStats,
  errors: result.errors,
  pass: result.pass,
}, null, 2));
process.exit(result.pass ? 0 : 1);
