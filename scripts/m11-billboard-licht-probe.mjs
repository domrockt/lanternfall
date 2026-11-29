/**
 * m11-billboard-licht-probe.mjs — Lane m11-render3d-billboard-licht-zielbild (K1/K3/K4).
 *
 * Baseline-/Abnahme-Probe: 2-3 Skelett-/Ghul-Gegner auf einer Mini-Zielszene
 * (TerrainRing + LightsRig + PostPipeline, Muster scripts/m11-render3d-eliterim-
 * probe.mjs — nur gelesen) auf festen Distanzen zur Laterne:
 *   nah        (~0.76 m, im hellen Pool-Kern des Laternenkreises)
 *   lichtrand  (~3.05 m, knapp AUSSERHALB des Boden-Lichtkreis-Radius 2.45 m)
 *   dunkel     (~8.73 m, nur Mondlicht)
 * Misst je Figur (VORHER-JSON, K1):
 *   - Rim-Praesenz am Silhouettenrand (Kanten-Luminanz vs. 4 px innen,
 *     Kuehle = (B−R) der Kante gegen innen),
 *   - Schatten-Bounding (dunkle Pixel unter den Fuessen) vs. projizierte
 *     Billboard-Hoehe (Koppelungs-Baseline fuer scale-fix),
 *   - WebGL-Renderer-String (Mesa Intel iGPU, kein SwiftShader).
 * Shots: game (alle Figuren) + nah/lichtrand/dunkel Close-ups + 4x-Crops.
 * --perf: JS-Frame-Zeiten (p50/p95) ueber 240 rAF-Frames (feste Substeps,
 *         in-page wie eliterim) → kein flock.
 *
 * Aufruf:
 *   node scripts/m11-billboard-licht-probe.mjs [--label before|after]
 *        [--perf] [--dist dist] [--out ~/games/.evidence/<lane>]
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(REPO, "src/render3d");
const TMP = join(homedir(), "tmp/m11-render3d-billboard-licht-zielbild");
const OUT = resolve(
  arg("out", join(homedir(), "games/.evidence/m11-render3d-billboard-licht-zielbild")),
);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const LABEL = arg("label", "before");
const PERF = hasFlag("perf");
const PERF_FRAMES = Number(arg("perf-frames", "240"));

const result = {
  script: "scripts/m11-billboard-licht-probe.mjs",
  label: LABEL,
  perf: PERF,
  at: new Date().toISOString(),
  scenario: "statische Mini-Sim: 2x skeleton + 1x ghoul bei 0.76/3.06/8.73 m zur Laterne (LANTERN_HEIGHT 1.7; nah im Pool-Kern, lichtrand ausserhalb R=2.45, dunkel im Mondlicht)",
  figures: null,
  shots: {},
  perfStats: null,
  rendererString: null,
  rendererValid: false,
  atlasStatus: null,
  errors: [],
  pass: false,
};

/* 1) Probe-Entry bauen (vite build — ?raw-Rezepte in billboards.ts) --------- */

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
mkdirSync(OUT, { recursive: true });
const nmLink = join(TMP, "node_modules");
if (!existsSync(nmLink)) symlinkSync(join(REPO, "node_modules"), nmLink);

writeFileSync(
  join(TMP, "probe-entry.html"),
  `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#0a0e16}</style></head><body><script type="module" src="./probe-entry.js"></script></body></html>\n`,
);

const entrySrc = `import * as THREE from "three";
import { BillboardLayer } from ${JSON.stringify(join(SRC, "billboards.ts"))};
import { PostPipeline } from ${JSON.stringify(join(SRC, "post.ts"))};
import { TerrainRing } from ${JSON.stringify(join(SRC, "terrain.ts"))};
import { LightsRig, LANTERN_HEIGHT } from ${JSON.stringify(join(SRC, "lights.ts"))};
import { heightNearest } from ${JSON.stringify(join(SRC, "worldfield.ts"))};
import { biomeWeights } from ${JSON.stringify(join(REPO, "src/worldgen/biome.ts"))};
import { ENEMY_LIST } from ${JSON.stringify(join(REPO, "src/data/enemies.ts"))};

const W = 1280, H = 720, FOV = 25;

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
const post = new PostPipeline(renderer, W, H);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.5, 300);

const terrain = new TerrainRing();
scene.add(terrain.group);
terrain.update(0, 0);
const lights = new LightsRig(scene);
lights.setBiome(biomeWeights(0, 0, 1234, new Float32Array(3)));
lights.update(0, 0, 5.0);
const lantern = lights.lantern.position;

// Statische Mini-Sim (SimView-Vertrag): 3 Figuren auf fixen Laterne-Distanzen.
const defSkeleton = ENEMY_LIST.findIndex((e) => e.id === "skeleton");
const defGhoul = ENEMY_LIST.findIndex((e) => e.id === "ghoul");
const FIGS = [
  { label: "nah", classId: "skeleton", type: defSkeleton, x: -0.7, z: -0.3 },
  { label: "lichtrand", classId: "ghoul", type: defGhoul, x: 1.6, z: 2.6 },
  { label: "dunkel", classId: "skeleton", type: defSkeleton, x: 3.5, z: 8.0 },
];
const CAP = 8;
const view = {
  playerX: 0, playerZ: 0, playerDirX: 0, playerDirZ: 1,
  count: FIGS.length,
  x: new Float32Array(CAP), z: new Float32Array(CAP),
  vx: new Float32Array(CAP), vz: new Float32Array(CAP),
  type: new Uint8Array(CAP), frame: new Uint8Array(CAP), facing: new Uint8Array(CAP),
  time: 5.0,
};
FIGS.forEach((f, i) => { view.x[i] = f.x; view.z[i] = f.z; view.type[i] = f.type; });

const billboards = new BillboardLayer(view, scene);

function setCam(cx, cz, dist, tiltDeg, fovDeg) {
  const gy = heightNearest(cx, cz);
  const tilt = (tiltDeg * Math.PI) / 180;
  camera.position.set(cx, gy + Math.sin(tilt) * dist, cz - Math.cos(tilt) * dist);
  camera.lookAt(cx, gy + 0.6, cz);
  if (typeof fovDeg === "number" && fovDeg > 0) {
    camera.fov = fovDeg;
    camera.updateProjectionMatrix();
  }
}

function renderFrame() {
  billboards.update(view, lantern, view.time);
  renderer.info.reset();
  post.render(scene, camera);
  return renderer.info.render.calls;
}

function readFrame() {
  const gl = renderer.getContext();
  const raw = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, raw);
  // readPixels liefert Zeilen bottom-up → in Bild-Koordinaten flippen
  // (Zeile 0 = oben), damit Shots/Projection-Mapping uebereinstimmen.
  const buf = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    buf.set(raw.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  }
  return buf;
}

const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function px(buf, x, y) {
  const xi = Math.min(W - 1, Math.max(0, x));
  const yi = Math.min(H - 1, Math.max(0, y));
  const p = (yi * W + xi) * 4;
  return [buf[p], buf[p + 1], buf[p + 2]];
}
function diff(a, b) { return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])); }

// Je Figur: projizierte Fuesse/Kopf, Rim-Kanten (links/rechts bei Koerper-
// mitte) und Schatten-Bounding unter den Fuessen.
function figScreen() {
  const v = new THREE.Vector3();
  return FIGS.map((f, i) => {
    const gy = heightNearest(f.x, f.z);
    v.set(f.x, gy, f.z).project(camera);
    const fx = Math.round((v.x * 0.5 + 0.5) * W);
    const fy = Math.round((1 - (v.y * 0.5 + 0.5)) * H);
    v.set(f.x, gy + 1.1, f.z).project(camera); // sheet classes: 1.1 m (SHEET_CLASSES)
    const hy = Math.round((1 - (v.y * 0.5 + 0.5)) * H);
    const dx = f.x - lantern.x, dz = f.z - lantern.z;
    const behind = v.z > 1 || fy < 0 || fy >= H;
    return { i, label: f.label, classId: f.classId,
      distToLanternM: Math.round(Math.sqrt(dx * dx + dz * dz) * 100) / 100,
      feet: [fx, fy], headY: hy, bodyH: behind ? 0 : fy - hy,
      gyM: Math.round(gy * 100) / 100 };
  });
}

// Robuste Messung ueber die Differenz Billboard AN/AUS (Skelett-Sprites haben
// Loecher — eine geometrische Kantensuche ist dort nicht auswertbar):
// Maske = |with - without| > 24 im Figurenfenster; Rim = aeusserer Rand der
// Maske (Nachbar ausserhalb), Innen = 2x erodierte Maske; Schatten = dunkle
// Differenz-Pixel unter den Fuessen.
function measure() {
  billboards.mesh.visible = false;
  billboards.shadows.visible = false;
  renderFrame();
  const bufWithout = readFrame().slice();
  billboards.mesh.visible = true;
  billboards.shadows.visible = true;
  renderFrame();
  const buf = readFrame();
  const figs = figScreen();
  return figs.map((f) => {
    const bh = f.bodyH;
    if (bh <= 0) return { ...f, rim: { found: false, note: "hinter der Kamera" }, shadow: { pixels: 0 } };
    const x0 = Math.max(1, f.feet[0] - Math.round(bh * 0.65));
    const x1 = Math.min(W - 2, f.feet[0] + Math.round(bh * 0.65));
    const y0 = Math.max(1, f.headY - 2);
    const y1 = Math.min(H - 2, f.feet[1]);
    const mask = new Uint8Array((x1 - x0 + 1) * (y1 - y0 + 1));
    const wM = x1 - x0 + 1;
    const at = (x, y) => (y - y0) * wM + (x - x0);
    let maskN = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const pw = (y * W + x) * 4, po = (y * W + x) * 4;
        const d = Math.max(Math.abs(buf[pw] - bufWithout[po]),
          Math.abs(buf[pw + 1] - bufWithout[po + 1]), Math.abs(buf[pw + 2] - bufWithout[po + 2]));
        if (d > 24) { mask[at(x, y)] = 1; maskN++; }
      }
    }
    // Rand (mind. 1 Nachbar ausserhalb der Maske/Fenster) + 2x Erosion fuer innen.
    const isMask = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && mask[at(x, y)] === 1;
    let eR = 0, eG = 0, eB = 0, eN = 0;
    let iR = 0, iG = 0, iB = 0, iN = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (!isMask(x, y)) continue;
        const boundary = !(isMask(x - 1, y) && isMask(x + 1, y) && isMask(x, y - 1) && isMask(x, y + 1));
        const p = (y * W + x) * 4;
        if (boundary) {
          eR += buf[p]; eG += buf[p + 1]; eB += buf[p + 2]; eN++;
        } else {
          const inner2 = isMask(x - 1, y - 1) && isMask(x + 1, y + 1) && isMask(x - 1, y + 1) && isMask(x + 1, y - 1)
            && isMask(x - 2, y) && isMask(x + 2, y) && isMask(x, y - 2) && isMask(x, y + 2);
          if (inner2) { iR += buf[p]; iG += buf[p + 1]; iB += buf[p + 2]; iN++; }
        }
      }
    }
    const r2 = (v) => Math.round(v * 10) / 10;
    const rim = eN > 0 && iN > 0
      ? { found: true, boundaryPx: eN, interiorPx: iN,
          edgeRGB: [Math.round(eR / eN), Math.round(eG / eN), Math.round(eB / eN)],
          innerRGB: [Math.round(iR / iN), Math.round(iG / iN), Math.round(iB / iN)],
          rimDeltaLuma: r2(luma(eR / eN, eG / eN, eB / eN) - luma(iR / iN, iG / iN, iB / iN)),
          edgeCoolBR: Math.round((eB - eR) / eN),
          innerCoolBR: Math.round((iB - iR) / iN) }
      : { found: false, boundaryPx: eN, interiorPx: iN, note: "Maske zu klein" };
    // Schatten: Differenz-Pixel unter den Fuessen, die dunkler werden.
    const sy0 = Math.min(H - 2, f.feet[1] + 2);
    const sy1 = Math.min(H - 2, f.feet[1] + Math.max(4, Math.round(bh * 0.5)));
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, n = 0;
    for (let y = sy0; y <= sy1; y++) {
      for (let x = x0; x <= x1; x++) {
        const pw = (y * W + x) * 4, po = (y * W + x) * 4;
        const lw = luma(buf[pw], buf[pw + 1], buf[pw + 2]);
        const lo = luma(bufWithout[po], bufWithout[po + 1], bufWithout[po + 2]);
        if (lw < lo - 14) {
          n++;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    const shadow = n > 6
      ? { pixels: n, widthPx: maxX - minX + 1, heightPx: maxY - minY + 1,
          bbox: [minX, minY, maxX, maxY],
          widthOverBodyH: Math.round(((maxX - minX + 1) / bh) * 1000) / 1000 }
      : { pixels: n, widthPx: 0, heightPx: 0, bbox: null, widthOverBodyH: 0 };
    return { ...f, rim, shadow, bodyHeightPx: bh };
  });
}

// 4x-nearest Crop um eine Figur (Muster eliterim cropAround, nur gelesen).
function crop(figIdx, S, scale) {
  const buf = readFrame();
  const f = figScreen()[figIdx];
  const cx = f.feet[0];
  const cy = Math.round((f.feet[1] + f.headY) / 2);
  const c2 = document.createElement("canvas");
  c2.width = S; c2.height = S;
  const ctx = c2.getContext("2d");
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const sxp = Math.min(W - 1, Math.max(0, cx - S / 2 + x));
    const syp = Math.min(H - 1, Math.max(0, cy - S / 2 + y));
    const sp = (syp * W + sxp) * 4, dp = (y * S + x) * 4;
    img.data[dp] = buf[sp]; img.data[dp + 1] = buf[sp + 1];
    img.data[dp + 2] = buf[sp + 2]; img.data[dp + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const up = document.createElement("canvas");
  up.width = S * scale; up.height = S * scale;
  const uctx = up.getContext("2d");
  uctx.imageSmoothingEnabled = false;
  uctx.drawImage(c2, 0, 0, S * scale, S * scale);
  return up.toDataURL("image/png");
}

// JS-Frame-Zeiten (feste Substeps, in-page — kein flock).
async function perf(frames) {
  const dts = [];
  for (let i = 0; i < 12; i++) renderFrame(); // Warmup (Shader/Atlas)
  for (let i = 0; i < frames; i++) {
    const t0 = performance.now();
    renderFrame();
    dts.push(performance.now() - t0);
    if (i % 30 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  dts.sort((a, b) => a - b);
  const q = (p) => Math.round(dts[Math.round(p * (dts.length - 1))] * 100) / 100;
  return { frames, p50Ms: q(0.5), p95Ms: q(0.95), meanMs: Math.round(dts.reduce((a, b) => a + b, 0) / dts.length * 100) / 100 };
}

function shotDataUrl() {
  renderFrame();
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(W, H);
  const buf = readFrame();
  for (let p = 0; p < W * H; p++) {
    img.data[p * 4] = buf[p * 4]; img.data[p * 4 + 1] = buf[p * 4 + 1];
    img.data[p * 4 + 2] = buf[p * 4 + 2]; img.data[p * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}

window.__bb = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  atlasStatus: () => window.__lf3dBillboardAtlas,
  lantern: () => ({ x: lantern.x, y: Math.round(lantern.y * 100) / 100, z: lantern.z }),
  cam: setCam,
  full: () => shotDataUrl(),
  closeup: (figIdx, dist, tilt) => { setCam(FIGS[figIdx].x, FIGS[figIdx].z, dist, tilt); return shotDataUrl(); },
  crop: (figIdx) => crop(figIdx, 200, 4),
  measure: () => measure(),
  perf: () => perf(${JSON.stringify(PERF_FRAMES)}),
  calls: () => renderFrame(),
};
`;
writeFileSync(join(TMP, "probe-entry.js"), entrySrc);

let built = false;
try {
  const { build } = await import("vite");
  await build({
    root: TMP,
    configFile: false,
    logLevel: "error",
    build: {
      outDir: join(TMP, "dist"),
      emptyOutDir: true,
      rollupOptions: { input: join(TMP, "probe-entry.html") },
    },
  });
  // Humanoid-Sheets (/v2/enemies/<id>/atlas.png) an die Probe-Route bringen.
  cpSync(join(REPO, "public/v2"), join(TMP, "dist/v2"), { recursive: true });
  built = true;
} catch (err) {
  result.errors.push(`vite build fehlgeschlagen: ${err}`);
}
if (!built) {
  writeFileSync(join(OUT, `billboard-licht-${LABEL}.json`), JSON.stringify(result, null, 2));
  process.exit(1);
}

/* 2) Headless rendern + messen ---------------------------------------------- */

const port = 5940 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", join(TMP, "dist")], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/probe-entry.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

async function saveDataUrl(page, fn, file) {
  const url = await page.evaluate(`(${fn})()`);
  writeFileSync(join(OUT, file), Buffer.from(url.replace(/^data:image\/png;base64,/, ""), "base64"));
  result.shots[file] = join(OUT, file);
}

let browser = null;
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/probe-entry.html`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__bb, null, { timeout: 15000 });
  // Humanoid-Sheets asynchron binden — sonst Mock-Fallback in den Belegen.
  await page.waitForFunction(
    () => !!window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true,
    null, { timeout: 20000 },
  );

  result.rendererString = await page.evaluate(() => window.__bb.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.lantern = await page.evaluate(() => window.__bb.lantern());

  const atlas = await page.evaluate(() => ({
    baked: window.__lf3dBillboardAtlas.baked,
    real: window.__lf3dBillboardAtlas.real,
    fallback: window.__lf3dBillboardAtlas.fallback,
    sheetsReady: window.__lf3dBillboardAtlas.sheetsReady,
  }));
  result.atlasStatus = atlas;

  // Shots: game (alle Figuren) + je ein Close-up (nah/lichtrand/dunkel) + Crops.
  await page.evaluate((a) => window.__bb.cam(a[0], a[1], a[2], a[3], a[4]), [0, -0.5, 9, 25, 40]);
  await saveDataUrl(page, "() => window.__bb.full()", `billboard-licht-${LABEL}-game.png`);
  const figLabels = ["nah", "lichtrand", "dunkel"];
  for (let i = 0; i < 3; i++) {
    await saveDataUrl(page, `() => window.__bb.closeup(${i}, 5, 30)`, `billboard-licht-${LABEL}-${figLabels[i]}.png`);
    await saveDataUrl(page, `() => window.__bb.crop(${i})`, `billboard-licht-${LABEL}-crop-${figLabels[i]}.png`);
  }

  // Messung IMMER mit der Game-Kamera (alle 3 Figuren im Bild) — nach den
  // Close-ups die Pose ruecksetzen.
  await page.evaluate((a) => window.__bb.cam(a[0], a[1], a[2], a[3], a[4]), [0, -0.5, 9, 25, 40]);
  result.figures = await page.evaluate(() => window.__bb.measure());

  if (PERF) result.perfStats = await page.evaluate(() => window.__bb.perf());

  // Plausibilitaets-Gate: alle 3 Figuren gemessen, Rim-Scan links/rechts fand
  // eine Silhouettenkante (Kontext da), Schattenpixel > 0.
  const figs = result.figures ?? [];
  if (figs.length !== 3) result.errors.push(`Figuren gemessen: ${figs.length} (erwartet 3)`);
  for (const f of figs) {
    if (!f.rim.found) result.errors.push(`Figur ${f.label}: keine Rim-/Silhouetten-Messung (${f.rim.note ?? "Maske zu klein"})`);
    if (f.shadow.pixels === 0) {
      // Baseline-Befund, kein Probe-Fehler: Kontaktschatten fehlt/unlesbar
      // (K1-Messung dokumentiert ihn; K2 koppelt Schatten an die Skalierung).
      result.shadowWarnings = result.shadowWarnings ?? [];
      result.shadowWarnings.push(`Figur ${f.label}: kein Kontaktschatten sichtbar (Diff < 14 Luma)`);
    }
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && Array.isArray(result.figures);
writeFileSync(join(OUT, `billboard-licht-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL, pass: result.pass,
  rendererString: result.rendererString,
  figures: result.figures?.map((f) => ({
    label: f.label, classId: f.classId, dist: f.distToLanternM, bodyH: f.bodyHeightPx,
    rim: f.rim.found ? { rimDeltaLuma: f.rim.rimDeltaLuma, edgeCoolBR: f.rim.edgeCoolBR,
      edgeRGB: f.rim.edgeRGB, innerRGB: f.rim.innerRGB } : null,
    shadow: { w: f.shadow.widthPx, h: f.shadow.heightPx, wOverBodyH: f.shadow.widthOverBodyH },
  })),
  perfStats: result.perfStats,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
