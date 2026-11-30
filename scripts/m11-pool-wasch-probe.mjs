/**
 * m11-pool-wasch-probe.mjs — Lane m11-render3d-pool-wasch.
 *
 * WAS: Struktur-Metrik im Laternen-Pool (Moor-Nahband komprimiert bei moorW = 1
 * die Albedo-Luminanz voll auf TORF_TINT.tone ⇒ keine Textur-Struktur in
 * Pool-Nähe; Quelle: Belege m11-worldgen-groundtex-kontrast-pool, Hebel
 * worldfield.ts TERRAIN_FRAG). Pool-Zoom-Cam (game-Stil, dist 6 → Bild liegt
 * ganz im Laternen-Lichtkreis, Bodendistanz 5–8 m < 16 m) + Hochpass-Kontrast
 * der Luminanz (Muster boden-detail/kontrast-Probe: Luma-Std nach Box-Tiefpass
 * in der lit-Maske) — trennt TEXTUR-Struktur vom radialen Falloff.
 *
 * Kameras (alle am Helden-Anker, Seed fix — findWalkableAnchor + Decals 1234):
 *   pool  dist  6 → Bodendistanz 5,2–7,6 m   (GATE: Struktur < 16 m)
 *   nah   dist 12 → Bodendistanz 10–15 m     (informativ, im Band)
 *   game  dist 14 → Bodendistanz 12–17,6 m   (Game-Kontext, fast außerhalb)
 *   fern  dist 22 → Bodendistanz 18,5–28 m   (ERHALT: außerhalb Pool-Band)
 *
 * KEINE flock-Sperre: Standbild-Messung ohne Sim-Last (Muster
 * m11-groundtex-kontrast-probe.mjs, gleiche Begründung).
 *
 * Aufruf: node scripts/m11-pool-wasch-probe.mjs --label vor|nach [--out DIR]
 * Belege: ~/games/.evidence/m11-render3d-pool-wasch/
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const LABEL = arg("label", "vor");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-pool-wasch")));
const PORT = 6890 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

/** Vier Kameras am Helden-Anker (wird im Browser via findWalkableAnchor()
 *  gesetzt — gleiche Kamera-Stil-Konstanten wie die kontrast-Probe). */
const CAMS = [
  { name: "pool", dist: 6 },
  { name: "nah", dist: 12 },
  { name: "game", dist: 14 },
  { name: "fern", dist: 22 },
];

const result = {
  script: "scripts/m11-pool-wasch-probe.mjs",
  at: new Date().toISOString(),
  label: LABEL,
  entry: `${BASE}/src/render3d/index.html?pool-wasch=1`,
  rendererString: null,
  rendererValid: false,
  anchor: null,
  shots: {},
  camStats: {},
  errors: [],
  pass: false,
};

/* 1) Probe-Body (Route-Interception statt main.ts — KEIN Edit an main.ts) --- */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { WorldField, heightNearest, findWalkableAnchor } from "${BASE}/src/render3d/worldfield";
import { LightsRig } from "${BASE}/src/render3d/lights";
import { PostPipeline } from "${BASE}/src/render3d/post";
import { DetailLayer } from "${BASE}/src/render3d/details";
import { ZIELSZENE_CAM_GAME, ZIELSZENE_RES_W, ZIELSZENE_RES_H } from "${BASE}/src/render3d/zielszene";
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

/** Luma-Wert-Array des Frames (0-255, Abtast alle 2 px) + 2D-Index-Grid. */
function lumaGrid() {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.drawImage(canvas, 0, 0);
  const d = g.getImageData(0, 0, W, H).data;
  const sw = W / 2, sh = H / 2;
  const vals = new Float32Array(sw * sh);
  let k = 0;
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      vals[k++] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    }
  }
  return { vals, sw, sh };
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

window.__pw = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  anchor,
  async shot(i) {
    const groundY = setCam(i);
    await frames(3);
    post.render(scene, camera);
    const { vals, sw, sh } = lumaGrid();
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
    // Highpass-Struktur (Muster kontrast-Probe: Luma-Std nach Box-Tiefpass,
    // Box 8 px = 4 Samples im 2-px-Raster) in der lit-Maske.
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

/* 2) Vite-Dev-Server + Playwright (Muster m11-groundtex-kontrast-probe.mjs) -- */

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

  await page.goto(`${BASE}/src/render3d/index.html?pool-wasch=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__pw), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__pw.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  result.anchor = await page.evaluate(() => window.__pw.anchor);

  for (let i = 0; i < CAMS.length; i++) {
    const shot = await page.evaluate((ci) => window.__pw.shot(ci), i);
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
    result.camStats[CAMS[i].name] = shot.stats;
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
  Object.keys(result.shots).length === CAMS.length;

writeFileSync(join(OUT, `pool-wasch-probe-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  renderer: result.rendererString,
  anchor: result.anchor,
  camStats: result.camStats,
  errors: result.errors,
  pass: result.pass,
}, null, 2));
process.exit(result.pass ? 0 : 1);
