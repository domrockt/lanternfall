/**
 * m11-poolwasch-gate-audit.mjs — Lane m11-tests-poolwasch-gate-audit.
 *
 * WAS: Unabhängige Gate-Integritätsprüfung der Lane m11-render3d-pool-wasch.
 * Kopie von scripts/m11-pool-wasch-probe.mjs (Messlogik shot()/lumaGrid()/
 * setCam()/zoomCropDataURL() bytegleich zum Lane-Stand 2ae3ef09, der selbst
 * zeilengleich zur K1-Fixierung 5f13f680 ist — git-Beleg in der Lane-Doku).
 *
 * KEIN Tuning, KEIN Sweep: EIN Lauf, dann ist das Werkzeug fertig. Die K1-Gates
 * (fixiert VOR dem K2-Hebel-Edit, Commit 5f13f680) sind hier HARTCODIERT —
 * gemessen wird gegen die K1-Baseline, ausgewertet gegen den ORIGINAL-Gate 3
 * (game Δ lit.mean ≤ 0,5 / Δ hp-std ≤ 1,0), NICHT gegen die spätere
 * „GATE-3-KORREKTUR" aus 185b83a9. Gate 4 (Suite-Pins) läuft separat via vitest.
 *
 * Aufruf: node scripts/m11-poolwasch-gate-audit.mjs [--out DIR]
 * Belege: ~/games/.evidence/m11-tests-poolwasch-gate-audit/
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const LABEL = arg("label", "audit");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-tests-poolwasch-gate-audit")));
const PORT = 6890 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

/** Vier Kameras am Helden-Anker — IDENTISCH zum Probe (5f13f680). */
const CAMS = [
  { name: "pool", dist: 6 },
  { name: "nah", dist: 12 },
  { name: "game", dist: 14 },
  { name: "fern", dist: 22 },
];

/* K1-GATES — fixiert vor dem K2-Edit (Lane-Doku m11-render3d-pool-wasch.md
 * Abschnitt K1; Commit-Message 5f13f680). NICHT ändern, nicht ergänzen. */
const GATES = {
  baseline: {
    pool: { litMean: 122.54, litStd: 15.57, hpStd: 7.78 },
    nah: { litMean: 111.72, litStd: 15.52, hpStd: 12.68 },
    game: { litMean: 112.23, litStd: 15.52, hpStd: 13.86 },
    fern: { litMean: 118.31, litStd: 15.69, hpStd: 17.56 },
  },
  g1a_poolHpStdMin: 12.0,
  g1b_poolLitMeanBase: 122.54,
  g1b_poolLitMeanTolPct: 5,
  g2_fernDeltaMax: 0.05,
  g3_original_gameLitMeanDeltaMax: 0.5,
  g3_original_gameHpStdDeltaMax: 1.0,
};

const result = {
  script: "scripts/m11-poolwasch-gate-audit.mjs",
  at: new Date().toISOString(),
  label: LABEL,
  auditedLane: "m11-render3d-pool-wasch",
  auditedMerge: "20676060",
  gates: GATES,
  entry: `${BASE}/src/render3d/index.html?pool-wasch=1`,
  rendererString: null,
  rendererValid: false,
  anchor: null,
  shots: {},
  camStats: {},
  gateResults: {},
  errors: [],
  pass: false,
};

/* 1) Probe-Body — Messlogik bytegleich zum Probe (nur WorldField(null) statt
 *    DBG-Interpolation, da das Audit nur den Normalpfad misst). ------------ */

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

/* 2) Vite-Dev-Server + Playwright (Muster m11-pool-wasch-probe.mjs) -------- */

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

/** Gate-Auswertung gegen die HARTCODIERTEN K1-Gates (Original-Gate 3). */
function evaluateGates(camStats) {
  const g = GATES;
  const b = g.baseline;
  const r = {};
  const pool = camStats.pool ?? {}, game = camStats.game ?? {}, fern = camStats.fern ?? {};
  const poolHp = pool.litHighpass?.std, poolLit = pool.lit?.mean;
  r.g1a_poolStruktur = {
    gate: `pool hp-std >= ${g.g1a_poolHpStdMin}`,
    value: poolHp,
    pass: poolHp != null && poolHp >= g.g1a_poolHpStdMin,
  };
  const tol = (g.g1b_poolLitMeanTolPct / 100) * g.g1b_poolLitMeanBase;
  r.g1b_poolLuminanz = {
    gate: `pool lit.mean in ${g.g1b_poolLitMeanBase} ± ${g.g1b_poolLitMeanTolPct}% (${(g.g1b_poolLitMeanBase - tol).toFixed(2)}–${(g.g1b_poolLitMeanBase + tol).toFixed(2)})`,
    value: poolLit,
    pass: poolLit != null && Math.abs(poolLit - g.g1b_poolLitMeanBase) <= tol,
  };
  const fernD = {
    litMean: fern.lit?.mean != null ? +(fern.lit.mean - b.fern.litMean).toFixed(2) : null,
    litStd: fern.lit?.std != null ? +(fern.lit.std - b.fern.litStd).toFixed(2) : null,
    hpStd: fern.litHighpass?.std != null ? +(fern.litHighpass.std - b.fern.hpStd).toFixed(2) : null,
  };
  r.g2_fernBitgleich = {
    gate: `fern Δ lit.mean/lit.std/hp-std <= ${g.g2_fernDeltaMax} (K1-Baseline ${b.fern.litMean}/${b.fern.litStd}/${b.fern.hpStd})`,
    value: fernD,
    pass: fernD.litMean != null && Math.abs(fernD.litMean) <= g.g2_fernDeltaMax
      && Math.abs(fernD.litStd) <= g.g2_fernDeltaMax && Math.abs(fernD.hpStd) <= g.g2_fernDeltaMax,
  };
  const gameD = {
    litMean: game.lit?.mean != null ? +(game.lit.mean - b.game.litMean).toFixed(2) : null,
    hpStd: game.litHighpass?.std != null ? +(game.litHighpass.std - b.game.hpStd).toFixed(2) : null,
  };
  r.g3_original_gameErhalt = {
    gate: `game Δ lit.mean <= ${g.g3_original_gameLitMeanDeltaMax} UND Δ hp-std <= ${g.g3_original_gameHpStdDeltaMax} (ORIGINAL K1-Gate, NICHT die GATE-3-Korrektur 185b83a9)`,
    value: gameD,
    pass: gameD.litMean != null && Math.abs(gameD.litMean) <= g.g3_original_gameLitMeanDeltaMax
      && Math.abs(gameD.hpStd) <= g.g3_original_gameHpStdDeltaMax,
  };
  return r;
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
  result.gateResults = evaluateGates(result.camStats);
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
  Object.values(result.gateResults).every((r) => r.pass);

writeFileSync(join(OUT, `poolwasch-gate-audit-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  renderer: result.rendererString,
  rendererValid: result.rendererValid,
  anchor: result.anchor,
  camStats: result.camStats,
  gateResults: result.gateResults,
  errors: result.errors,
  pass: result.pass,
}, null, 2));
process.exit(result.pass ? 0 : 1);
