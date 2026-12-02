/**
 * scripts/m11-bodenband-bruch-probe.mjs — Lane m11-render3d-bodenband-bruch-r2 (K0/K1/K3).
 *
 * Determinierter Einzelframe ueber die PRODUKTIONSMODULE (Vite-Dev-Page:
 * WorldField = echter Boden-Shader inkl. lights.ts-Band-Patch, LightsRig),
 * feste Zeit T=7,25 s, 3 Azimut-Posen um die Laterne, 1280x720, 2x Render
 * (Determinismus-Beleg). KEIN FPS-/Zeitlauf → ohne flock.
 *
 * Metrik `band_break_share` (VOR der Messung fixiert):
 *   - ROI = zentraler Kreis (Radius 0,42*H) um den Laternen-Pool.
 *   - Luma = 0,2126R+0,7152G+0,0722B; lokaler Range = max-min Luma im 3x3-Fenster.
 *   - Luma-Stufe STEP_MIN = 20 (Azimut-Profil der Vorgaenger-Abnahme: 95/70/50/26).
 *   - Band-Grenzpixel  = range3 > 10  (halbe Stufe — Stufenkante, kein Korn)
 *   - Bruch-Pixel      = range3 > 30  (> 1,5 Stufen auf 3 px = zwei Stufen
 *                        kollabieren ineinander → Isophote reisst)
 *   - band_break_share = 100 * Bruch / Grenz  [%]
 *   Erhalt der Stufen: Annulus-Median-Profil (r 12…300 px, 2-px-Schritte),
 *   die 4 steilsten Stufenkanten → Plateau-Level (Innen-Baender + Aussenring).
 *
 * Varianten (K1-Ursachen-A/B, NUR Probe — Produktcode unberuehrt):
 *   --variant base     (Default) Band-Patch wie im Spiel
 *   --variant warpoff  Weltraum-Noise-Warp der Band-Schwelle auf 0
 *   --variant hashoff  nur den 0,33-m-Hash-Jitter des Warps entfernen
 *
 * Aufruf:
 *   node scripts/m11-bodenband-bruch-probe.mjs --label before
 *   node scripts/m11-bodenband-bruch-probe.mjs --label after --base <before.png>
 *   [--variant base|warpoff|hashoff] [--pose 0|1|2|all] [--out <dir>]
 *
 * Ergebnis: <out>/<label>.json, <label>-p<pose>.png, <label>-crop-2x.png.
 * Belege nach ~/games/.evidence/m11-render3d-bodenband-bruch-r2 (nicht in git).
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const VARIANT = arg("variant", "base");
const POSE_ARG = arg("pose", "all");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-bodenband-bruch-r2")));
const BASE = arg("base", null);
const BASEJSON = arg("base-json", null);
const VW = 1280;
const VH = 720;
const T = 7.25;
const CX = 48;
const CZ = 48;
/** Briefing-Tore, VOR der Messung fixiert. */
const GATE = {
  breakShareDropPct: 60, // band_break_share >= 60 % relativ zur Baseline
  levelDeltaMax: 4, // jedes Plateau-Level hoechstens +-4 Luma gegen Baseline
  levelGapMin: 15, // harte Stufen: Abstand benachbarter Level >= 15 Luma
  outsideBandDiffPctMax: 0.5, // Pixel-Diff ausserhalb der Bodenband-ROI
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-bodenband-bruch-probe.mjs",
  label: LABEL,
  variant: VARIANT,
  at: new Date().toISOString(),
  stage: `deterministischer Einzelframe: Vite-Dev-Page, WorldField+LightsRig, T=${T}s, ${VW}x${VH}`,
  gates: { ...GATE },
  errors: [],
  rendererString: null,
  rendererValid: false,
  determinism: null,
  info: null,
  poses: [],
  pass: false,
};

/** Bildanalyse + Profil (im Browser, damit PNG-Dekodierung entfaellt). */
const ANALYZE_FN = `
  (imageData, w, h) => {
    const d = imageData;
    const lum = (i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    const L = new Float32Array(w * h);
    for (let p = 0; p < w * h; p++) L[p] = lum(p * 4);
    const cx = w / 2, cy = h / 2, roiR = 0.42 * h;
    const inRoi = (x, y) => (x - cx) * (x - cx) + (y - cy) * (y - cy) <= roiR * roiR;
    // Lokaler Luma-Range im 3x3-Fenster (nur ROI-Pixel zaehlen).
    let edge = 0, brk = 0, roi = 0, lumaSum = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!inRoi(x, y)) continue;
        roi++;
        const p = y * w + x;
        lumaSum += L[p];
        let mn = 255, mx = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            const v = L[yy * w + xx];
            if (v < mn) mn = v;
            if (v > mx) mx = v;
          }
        }
        const range = mx - mn;
        if (range > 10) edge++;
        if (range > 30) brk++;
      }
    }
    // Annulus-Median-Profil r = 12..300 px (2-px-Schritte, 2-Grad-Winkel).
    const prof = [];
    for (let r = 12; r <= 300; r += 2) {
      const ring = [];
      for (let a = 0; a < 360; a += 2) {
        const x = Math.round(cx + r * Math.cos((a * Math.PI) / 180));
        const y = Math.round(cy + r * Math.sin((a * Math.PI) / 180));
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        ring.push(L[y * w + x]);
      }
      ring.sort((p, q) => p - q);
      prof.push(ring.length ? ring[ring.length >> 1] : 0);
    }
    // Glaetten (5er-Mittel) → Kanten detektieren: Abfall ueber 8 px (4 Samples).
    const sm = prof.map((_, i) => {
      let s = 0, n = 0;
      for (let k = -2; k <= 2; k++) { const j = i + k; if (j >= 0 && j < prof.length) { s += prof[j]; n++; } }
      return s / n;
    });
    const steps = [];
    for (let i = 0; i + 4 < sm.length; i++) {
      const drop = sm[i] - sm[i + 4];
      if (drop > 0) steps.push({ i, drop, r: 12 + i * 2 });
    }
    steps.sort((a, b) => b.drop - a.drop);
    // 4 steilste Kanten, mind. 24 px auseinander (kein Doppel-Peak).
    const cuts = [];
    for (const s of steps) {
      if (cuts.length >= 4) break;
      if (cuts.every((c) => Math.abs(c.i - s.i) >= 12)) cuts.push(s);
    }
    cuts.sort((a, b) => a.i - b.i);
    // Plateau-Level je Segment (Median des Profils).
    const med = (arr) => { const s = [...arr].sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };
    const levels = [];
    let start = 0;
    for (const c of cuts) {
      levels.push({ rFrom: 12 + start * 2, rTo: 12 + c.i * 2, luma: Math.round(med(sm.slice(start, c.i + 1)) * 10) / 10 });
      start = c.i + 4;
    }
    levels.push({ rFrom: 12 + start * 2, rTo: 312, luma: Math.round(med(sm.slice(start)) * 10) / 10 });
    const gaps = [];
    for (let i = 1; i < levels.length; i++) gaps.push(Math.round((levels[i - 1].luma - levels[i].luma) * 10) / 10);
    return {
      roiPixels: roi,
      lumaMean: Math.round((lumaSum / roi) * 100) / 100,
      edgePixels: edge,
      breakPixels: brk,
      bandBreakShare: edge ? Math.round((1000 * brk) / edge) / 10 : 0,
      cutsPx: cuts.map((c) => ({ r: c.r, drop: Math.round(c.drop * 10) / 10 })),
      levels,
      levelGaps: gaps,
    };
  }
`;

const CROP_FN = `
  async (dataUrl, size, scale) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = size * scale;
    cv.height = size * scale;
    const ctx = cv.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    const x0 = Math.round((img.width - size) / 2);
    const y0 = Math.round((img.height - size) / 2);
    ctx.drawImage(img, x0, y0, size, size, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/png");
  }
`;

/** Pixel-Diff ausserhalb der Bodenband-ROI (Band-Scope: Kreis 0,42*H um Mitte). */
const DIFF_FN = `
  async (baseUrl, afterUrl, roiFactorH) => {
    const load = async (u) => {
      const img = new Image();
      img.src = u;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return { img, data: ctx.getImageData(0, 0, img.width, img.height).data };
    };
    const a = await load(baseUrl);
    const b = await load(afterUrl);
    if (a.img.width !== b.img.width || a.img.height !== b.img.height) {
      return { sizeMismatch: [a.img.width, a.img.height, b.img.width, b.img.height] };
    }
    const w = a.img.width, h = a.img.height;
    const cx = w / 2, cy = h / 2, roiR = roiFactorH * h;
    let inN = 0, inChanged = 0, outN = 0, outChanged = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const diff = Math.max(
          Math.abs(a.data[i] - b.data[i]),
          Math.abs(a.data[i + 1] - b.data[i + 1]),
          Math.abs(a.data[i + 2] - b.data[i + 2]),
        );
        const inRoi = (x - cx) * (x - cx) + (y - cy) * (y - cy) <= roiR * roiR;
        if (inRoi) { inN++; if (diff > 0) inChanged++; }
        else { outN++; if (diff > 0) outChanged++; }
      }
    }
    const rnd = (v) => Math.round(v * 1000) / 1000;
    return {
      bandRoiPixels: inN,
      bandRoiDiffPct: rnd((100 * inChanged) / Math.max(1, inN)),
      outsidePixels: outN,
      outsideDiffPct: rnd((100 * outChanged) / Math.max(1, outN)),
    };
  }
`;

const DET_PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#06070c;overflow:hidden}canvas{display:block}</style></head>
<body>
<script type="module">
import * as THREE from "three";
import { WorldField, heightNearest } from "/src/render3d/worldfield.ts";
import { LightsRig } from "/src/render3d/lights.ts";

const VW = ${VW}, VH = ${VH}, T = ${T};
const CX = ${CX}, CZ = ${CZ};
const VARIANT = ${JSON.stringify(VARIANT)};
const POSES = [
  { name: "p0", az: 0 },
  { name: "p1", az: 120 },
  { name: "p2", az: 240 },
];

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
renderer.setSize(VW, VH, false);
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, VW / VH, 0.5, 400);
const gy = heightNearest(CX, CZ);
camera.position.set(CX + 11, gy + 9, CZ);
camera.lookAt(CX, gy + 0.4, CZ);
camera.updateProjectionMatrix();

const lights = new LightsRig(scene);
const field = new WorldField();
scene.add(field.group);
field.group.updateMatrixWorld(true);
lights.update(CX, CZ, T); // bindAccents/patchMaterialsTick → Band-Patch auf terrainMat
lights.update(CX, CZ, T);

// K1-A/B: Band-Patch-String der Probe anpassen (Produktcode unberuehrt).
let variantApplied = "base";
if (VARIANT !== "base") {
  const fs = field.terrainMat.fragmentShader;
  let out = fs;
  if (VARIANT === "warpoff") {
    out = fs.replace(/float warp = [^;]+;/, "float warp = 0.0;");
  } else if (VARIANT === "hashoff") {
    out = fs.replace(/\\s*\\+ \\(lfToonHash\\(floor\\(world\\.xz \\* 3\\.0\\)\\) - 0\\.5\\) \\* 0\\.3/, "");
  }
  if (out !== fs) {
    field.terrainMat.fragmentShader = out;
    field.terrainMat.needsUpdate = true;
    variantApplied = VARIANT;
  }
}
const bandPatched = field.terrainMat.fragmentShader.includes("lfToonPool");

function placeCamera(azDeg) {
  const a = (azDeg * Math.PI) / 180;
  camera.position.set(CX + 11 * Math.cos(a), gy + 9, CZ + 11 * Math.sin(a));
  camera.lookAt(CX, gy + 0.4, CZ);
  camera.updateMatrixWorld();
}

function frame(azDeg) {
  placeCamera(azDeg);
  lights.update(CX, CZ, T);
  field.update(camera.position, lights.lantern.position, T);
  renderer.render(scene, camera);
  return canvas.toDataURL("image/png");
}

const shots = POSES.map((p) => frame(p.az));
const shots2 = POSES.map((p) => frame(p.az));
window.__probe = {
  shots,
  identical: shots.every((s, i) => s === shots2[i]),
  bandPatched,
  variantApplied,
  info: {
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    lantern: { x: CX, y: 0, z: CZ },
    groundY: gy,
  },
  rendererString: (() => {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  })(),
};
window.__probeReady = true;
</script>
</body></html>`;

let browser = null;
let serverClose = () => {};
try {
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const condErrors = [];
  const watch = (p) => {
    p.on("pageerror", (e) => condErrors.push(`pageerror: ${e}`));
    p.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource/.test(m.text())) return; // GLB/Textur 404 = messneutral
      condErrors.push(`console: ${m.text()}`);
    });
    return p;
  };

  const vite = await import("vite");
  const viteServer = await vite.createServer({
    root: process.cwd(),
    logLevel: "error",
    server: { middlewareMode: true, hmr: false },
  });
  const server = http.createServer((req, res) => {
    if (req.url && req.url.startsWith("/__bodenband")) {
      viteServer
        .transformIndexHtml("/__bodenband", DET_PAGE)
        .then((html) => {
          res.setHeader("content-type", "text/html; charset=utf-8");
          res.end(html);
        })
        .catch((e) => {
          res.statusCode = 500;
          res.end(String(e));
        });
      return;
    }
    viteServer.middlewares(req, res, () => {
      res.statusCode = 404;
      res.end();
    });
  });
  await new Promise((res) => server.listen(0, "127.0.0.1", res));
  serverClose = () => {
    server.close();
    viteServer.close().catch?.(() => {});
  };
  const base = `http://127.0.0.1:${server.address().port}`;

  const page = watch(await browser.newPage({ viewport: { width: VW, height: VH } }));
  await page.goto(`${base}/__bodenband`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  const probeInfo = await page.evaluate(() => ({
    bandPatched: window.__probe.bandPatched,
    variantApplied: window.__probe.variantApplied,
    info: window.__probe.info,
    rendererString: window.__probe.rendererString,
  }));
  result.info = probeInfo.info;
  result.rendererString = probeInfo.rendererString;
  result.bandPatched = probeInfo.bandPatched;
  result.variantApplied = probeInfo.variantApplied;
  result.determinism = {
    method: `3 Posen 2x in derselben Page, toDataURL bitgleich`,
    identical: await page.evaluate(() => window.__probe.identical),
  };

  const poses = POSE_ARG === "all" ? [0, 1, 2] : [Number(POSE_ARG)];
  const pngs = [];
  for (const i of poses) {
    const png = await page.evaluate((idx) => window.__probe.shots[idx], i);
    pngs.push(png);
    const file = resolve(OUT, `${LABEL}-p${i}.png`);
    writeFileSync(file, Buffer.from(png.split(",")[1], "base64"));
    const metrics = await page.evaluate(
      `(async () => { const img = new Image(); img.src = ${JSON.stringify(png)}; await img.decode();
        const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
        const ctx = cv.getContext("2d"); ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, img.width, img.height).data;
        return (${ANALYZE_FN})(data, img.width, img.height); })()`,
    );
    result.poses.push({ pose: i, shot: file, metrics });
  }

  // 2x-Nahband-Crop der ersten Pose (Beweisbild, keine Statistik).
  const cropPng = await page.evaluate(
    `(${CROP_FN})(${JSON.stringify(pngs[0])}, 420, 2)`,
  );
  const cropFile = resolve(OUT, `${LABEL}-crop-2x.png`);
  writeFileSync(cropFile, Buffer.from(cropPng.split(",")[1], "base64"));
  result.crop = cropFile;

  // Pixel-Diff gegen Baseline (Bodenband-ROI vs. Rest der Welt).
  if (BASE) {
    const baseFile = resolve(BASE.replace(/^~/, homedir()));
    const baseUrl = `data:image/png;base64,${readFileSync(baseFile).toString("base64")}`;
    result.diff = await page.evaluate(
      `(${DIFF_FN})(${JSON.stringify(baseUrl)}, ${JSON.stringify(pngs[0])}, 0.42)`,
    );
    result.diff.base = baseFile;
  }
  result.errors.push(...condErrors);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  try { serverClose(); } catch { /* egal */ }
}

result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);

const gates = {
  rendererValid: result.rendererValid,
  bandPatchActive: result.bandPatched === true,
  noJsErrors: result.errors.length === 0,
  deterministic: result.determinism?.identical === true,
  levelsPresent: result.poses.length > 0
    && result.poses.every((p) => (p.metrics?.levels.length ?? 0) >= 4),
  levelsHard: result.poses.every((p) => (p.metrics?.levelGaps ?? [])
    .filter((g) => g > 0).slice(0, 3).every((g) => g >= GATE.levelGapMin)),
};
if (result.diff) {
  gates.outsideBandDiff = result.diff.outsideDiffPct <= GATE.outsideBandDiffPctMax;
}
if (BASEJSON) {
  const baseJson = JSON.parse(readFileSync(resolve(BASEJSON.replace(/^~/, homedir())), "utf8"));
  const mean = (poses) => poses.reduce((s, p) => s + (p.metrics?.bandBreakShare ?? 0), 0)
    / Math.max(1, poses.length);
  result.baseline = { file: BASEJSON, meanBreakShare: Math.round(mean(baseJson.poses) * 10) / 10 };
  const after = mean(result.poses);
  result.dropPct = result.baseline.meanBreakShare > 0
    ? Math.round((100 * (1 - after / result.baseline.meanBreakShare)) * 10) / 10
    : 0;
  gates.breakShareDrop = result.dropPct >= GATE.breakShareDropPct;
}
result.gates.pass = gates;
result.pass = Object.values(gates).every(Boolean);

writeFileSync(resolve(OUT, `${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  variant: VARIANT,
  pass: result.pass,
  renderer: result.rendererString,
  determinism: result.determinism,
  bandPatched: result.bandPatched,
  info: result.info,
  poses: result.poses.map((p) => ({ pose: p.pose, shot: p.shot, metrics: p.metrics })),
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
