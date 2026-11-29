/**
 * m11-boden-detail-probe.mjs — Lane m11-world-boden-detail (K1/K3/K4).
 *
 * WAS: Nah-Shots des Spieler-Umkreises in NATIVER Auflösung (1280×720,
 * game-Kamera-Stil ZIELSZENE_CAM_GAME) + Basis-Messwerte:
 *   - Renderer-String (Mesa Intel iGPU, SwiftShader = ungültig — Regel 27.11.)
 *   - Median-Frame-Zeit über 90 gerenderte Frames (iGPU-Vergleich vor/nach)
 *   - Detail-Instanzzahlen (window.__lf3dDetails.countsByKind)
 *   - Luma-Struktur der Bodenregion (untere 45 %): mean/std/meanAbsGradient
 *     — NUR Begleitmetrik zur Vorher/Nachher-Dokumentation; die visuelle
 *     Abnahme ("keine einfarbigen Flächen", Latte 21:50Z P3) entscheidet der
 *     art-director per Sichtprüfung gegen ZIELBILD (Analyse-Regel 1).
 *
 * KEINE flock-Sperre: keine Echtzeit-/Balance-Messung, Frame-Zeiten sind
 * lastunabhängige Ist-Werte pro Lane-Lauf (gleiche Probe, gleiche Szene).
 *
 * Aufruf: node scripts/m11-boden-detail-probe.mjs --label vor|nach [--out DIR]
 * Belege: ~/games/.evidence/m11-world-boden-detail/ (boden-detail-probe-<label>.json, shot-<label>-*.png)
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
const OUT = resolve(arg("out", join(homedir(), `games/.evidence/m11-world-boden-detail`)));
const PORT = 6790 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

/** 4 Kameraziele im begehbaren Moor um den Helden-Anker (48,48) — bewusst
 *  verschiedene Makro-Zonen (Nähe Wasser, Feldmitte, Kuppe, Senke). */
const CAM_TARGETS = [
  { tx: 44, tz: 44 },
  { tx: 52, tz: 48 },
  { tx: 48, tz: 56 },
  { tx: 60, tz: 52 },
];

const result = {
  script: "scripts/m11-boden-detail-probe.mjs",
  at: new Date().toISOString(),
  label: LABEL,
  entry: `${BASE}/src/render3d/index.html?boden-detail=1`,
  cams: CAM_TARGETS,
  rendererString: null,
  rendererValid: false,
  frameTimeMsMedian: null,
  fpsMedian: null,
  detailCounts: null,
  shots: {},
  groundStats: {},
  errors: [],
  pass: false,
};

/* 1) Probe-Entry (Route-Interception statt main.ts — KEIN Edit an main.ts) -- */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { WorldField, heightNearest } from "${BASE}/src/render3d/worldfield";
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

const world = new WorldField(null);
scene.add(world.group);
const lights = new LightsRig(scene);
const post = new PostPipeline(renderer, W, H);
const details = new DetailLayer();
scene.add(details.group);

const CAMS = ${JSON.stringify(CAM_TARGETS)};
const biomeScratch = new Float32Array(3);

function setCam(i) {
  const t = CAMS[i];
  const tilt = ((ZIELSZENE_CAM_GAME.tiltDeg ?? 50) * Math.PI) / 180;
  const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
  const groundY = heightNearest(t.tx, t.tz);
  const texel = (2 * dist * Math.tan(((ZIELSZENE_CAM_GAME.fov ?? 25) * Math.PI) / 360)) / H;
  const sx = Math.round(t.tx / texel) * texel;
  const sz = Math.round(t.tz / texel) * texel;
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

window.__bd = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  counts: () => ({
    total: details.count,
    countsByKind: details.countsByKind ?? null,
  }),
  async shot(i) {
    const groundY = setCam(i);
    await frames(3);
    post.render(scene, camera); // explizit: kein Dauer-Loop nötig (Standbild)
    const url = canvas.toDataURL("image/png");
    return {
      url, groundY, cam: { ...CAMS[i] },
      info: { calls: renderer.info.render.calls, tris: renderer.info.render.triangles },
    };
  },
  /** Median-Frame-Zeit über n gerenderte Frames (performance.now je RAF). */
  async frameTimes(n) {
    const t = [];
    let last = performance.now();
    for (let i = 0; i < n; i++) {
      await new Promise((r) => requestAnimationFrame(() => r()));
      const now = performance.now();
      if (i > 10) t.push(now - last); // erste 10 Frames warmup
      last = now;
    }
    t.sort((a, b) => a - b);
    return t[Math.floor(t.length / 2)];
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

// ---------- PNG-Dekodierung (reines JS, Muster boden-naht-probe) ------------
function readPngBuf(d) {
  if (d.readUInt32BE(0) !== 0x89504e47) throw new Error("kein PNG");
  let pos = 8, w = 0, h = 0, ct = 0, idat = Buffer.alloc(0);
  while (pos < d.length) {
    const len = d.readUInt32BE(pos);
    const typ = d.toString("ascii", pos + 4, pos + 8);
    const body = d.subarray(pos + 8, pos + 8 + len);
    if (typ === "IHDR") { w = body.readUInt32BE(0); h = body.readUInt32BE(4); ct = body[9]; }
    else if (typ === "IDAT") idat = Buffer.concat([idat, body]);
    else if (typ === "IEND") break;
    pos += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  const raw = zlib.inflateSync(idat);
  const stride = w * ch;
  const px = Buffer.alloc(w * h * ch);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[p++];
    const line = Buffer.from(raw.subarray(p, p + stride));
    p += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? line[i - ch] : 0;
      const b = prev[i];
      const c = i >= ch ? prev[i - ch] : 0;
      if (f === 1) line[i] = (line[i] + a) & 255;
      else if (f === 2) line[i] = (line[i] + b) & 255;
      else if (f === 3) line[i] = (line[i] + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        line[i] = (line[i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    }
    line.copy(px, y * stride);
    prev = line;
  }
  return { w, h, ch, px };
}

/**
 * Luma-Struktur der Bodenregion (untere 45 % des Bildes): Mittel, Std-Abw,
 * mittlerer Luma-Gradient (|Δ| je Pixel, zentrale Differenzen). Eine rein
 * einfarbige Fläche hätte std ≈ 0 und gradient ≈ 0.
 */
function groundStats(img) {
  const y0 = Math.floor(img.h * 0.55);
  const luma = (x, y) => {
    const i = (y * img.w + x) * img.ch;
    return 0.2126 * img.px[i] + 0.7152 * img.px[i + 1] + 0.0722 * img.px[i + 2];
  };
  let sum = 0, n = 0, gsum = 0;
  const vals = [];
  for (let y = y0 + 1; y < img.h - 1; y += 2) {
    for (let x = 1; x < img.w - 1; x += 2) {
      const v = luma(x, y);
      vals.push(v);
      sum += v; n++;
      gsum += Math.abs(luma(x + 1, y) - luma(x - 1, y)) + Math.abs(luma(x, y + 1) - luma(x, y - 1));
    }
  }
  const mean = sum / n;
  let varsum = 0;
  for (const v of vals) varsum += (v - mean) * (v - mean);
  return {
    mean: +mean.toFixed(2),
    std: +Math.sqrt(varsum / n).toFixed(2),
    meanAbsGradient: +(gsum / (2 * n)).toFixed(3),
    n,
  };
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

  await page.goto(`${BASE}/src/render3d/index.html?boden-detail=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__bd), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__bd.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  result.detailCounts = await page.evaluate(() => window.__bd.counts());

  // Frame-Zeit bei Kamera 1 (Feldmitte, volle Szene).
  await page.evaluate((i) => window.__bd.shot(i), 1);
  result.frameTimeMsMedian = +(await page.evaluate((n) => window.__bd.frameTimes(n), 90)).toFixed(3);
  result.fpsMedian = +(1000 / result.frameTimeMsMedian).toFixed(1);

  for (let i = 0; i < CAM_TARGETS.length; i++) {
    const shot = await page.evaluate((ci) => window.__bd.shot(ci), i);
    const pngPath = join(OUT, `shot-${LABEL}-cam${i}.png`);
    saveDataUrl(shot.url, pngPath);
    const img = readPngBuf(readFileSync(pngPath));
    result.shots[`cam${i}`] = {
      image: `shot-${LABEL}-cam${i}.png`,
      groundY: shot.groundY,
      cam: shot.cam,
      info: shot.info,
    };
    result.groundStats[`cam${i}`] = groundStats(img);
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

result.pass = result.rendererValid && result.errors.length === 0 && Object.keys(result.shots).length === CAM_TARGETS.length;

writeFileSync(join(OUT, `boden-detail-probe-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  renderer: result.rendererString,
  frameTimeMsMedian: result.frameTimeMsMedian,
  fpsMedian: result.fpsMedian,
  detailCounts: result.detailCounts,
  groundStats: result.groundStats,
  errors: result.errors,
  pass: result.pass,
}, null, 2));
process.exit(result.pass ? 0 : 1);
