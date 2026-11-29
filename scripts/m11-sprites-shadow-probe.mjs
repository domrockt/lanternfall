/**
 * m11-sprites-shadow-probe.mjs — Lane m11-render3d-sprites-shadow-fix (K1/K4).
 *
 * Kontakt-Schatten-Kontrast auf near-schwarzem Moorgrund: 5 dunkle Gegner-
 * Kandidaten (mudling, ghoul, wolf, spider, golem) in einer Reihe AUSSERHALB
 * des Laternen-Lichtkreises (R=2.45, alle >= 4.5 m) → nur Mondlicht auf Moor
 * (seed 1234, dominantBiome = moor an allen Positionen, vor der Messung
 * verifiziert). Misst je Figur (with/without-Differenz, Muster
 * m11-billboard-licht-probe.mjs — nur gelesen):
 *   - Koerper-Luminanz (Interior der Billboard-Maske) → dunkelster Typ,
 *   - Schattenband unter den Fuessen: Boden-Luminanz (Schatten aus) vs.
 *     Schatten-Luminanz (Schatten an) → rel. Kontrast (%) + absolute
 *     Luminanz-Delta + dunkelster Schatten-Pixel,
 *   - WebGL-Renderer-String (kein SwiftShader/llvmpipe).
 * Shots: game (alle Kandidaten) + nah-Close-up + 4x-Crop des dunkelsten Typs.
 * Kein FPS/Perf-Teil → kein flock.
 *
 * Aufruf:
 *   node scripts/m11-sprites-shadow-probe.mjs [--label before|after]
 *        [--out ~/games/.evidence/m11-render3d-sprites-shadow-fix]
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
const TMP = join(homedir(), "tmp/m11-render3d-sprites-shadow-fix");
const OUT = resolve(
  arg("out", join(homedir(), "games/.evidence/m11-render3d-sprites-shadow-fix")),
);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");

// Zielgrenze VOR der Messung festgelegt (Lane-Briefing K2):
// sichtbares Schattenband des dunkelsten Typs auf Moor, Mondlicht:
// rel. Kontrast >= 30 %.
const TARGET_REL_CONTRAST_PCT = 30;

const CANDIDATES = ["mudling", "ghoul", "wolf", "spider", "golem"];

const result = {
  script: "scripts/m11-sprites-shadow-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  scenario: "5 dunkle Gegner-Kandidaten (mudling/ghoul/wolf/spider/golem) in Reihe bei z=4.5, x=-4.4..+4.4, alle >= 4.5 m zur Laterne (ausserhalb R=2.45) auf Moor (seed 1234), nur Mondlicht",
  targetRelContrastPct: TARGET_REL_CONTRAST_PCT,
  figures: null,
  darkest: null,
  shots: {},
  rendererString: null,
  rendererValid: false,
  shaderWorkaround: false,
  biome: null,
  errors: [],
  pass: false,
};

/* 1) Probe-Entry bauen (vite build — Muster m11-billboard-licht-probe.mjs) --- */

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
import { biomeWeights, dominantBiome, BIOME_NAMES } from ${JSON.stringify(join(REPO, "src/worldgen/biome.ts"))};
import { ENEMY_LIST } from ${JSON.stringify(join(REPO, "src/data/enemies.ts"))};

const W = 1280, H = 720, FOV = 50;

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

// Statische Mini-Sim (SimView-Vertrag): 5 Kandidaten in einer Reihe,
// alle >= 4.5 m zur Laterne → ausserhalb des Boden-Lichtkreises.
const ROW_Z = 4.5;
const FIGS = ${JSON.stringify(CANDIDATES)}.map((id, i) => ({
  label: id, classId: id, type: ENEMY_LIST.findIndex((e) => e.id === id),
  x: -4.4 + i * 2.2, z: ROW_Z,
}));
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

// Workaround (dokumentiert, nur Probe): BILLBOARD_FRAG auf main enthaelt
// doppeltes "uniform float uBlocks;" (billboards.ts, 82ff74a2) → Shader
// kompiliert nicht, Billboards unsichtbar. Fix-Bedarf ist in
// ~/games/.dispatch/requests.md gemeldet; hier zur Laufzeit deduplizieren.
let shaderWorkaround = false;
{
  const mat = billboards.mesh.material;
  const lines = mat.fragmentShader.split("\\n");
  const dedup = [];
  let seenBlocks = false;
  for (const l of lines) {
    if (/^uniform float uBlocks;/.test(l)) {
      if (seenBlocks) { shaderWorkaround = true; continue; }
      seenBlocks = true;
    }
    dedup.push(l);
  }
  if (shaderWorkaround) {
    mat.fragmentShader = dedup.join("\\n");
    mat.needsUpdate = true;
  }
}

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
  // readPixels liefert Zeilen bottom-up → in Bild-Koordinaten flippen.
  const buf = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    buf.set(raw.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  }
  return buf;
}

const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const r2 = (v) => Math.round(v * 10) / 10;

// Je Figur: projizierte Fuesse/Kopf + Koerper-Luminanz (Interior der Maske
// gegen Frame OHNE Billboard) + Schatten-Kontrast (Frame mit Schatten vs.
// Frame Billboard-an/Schatten-aus — nur der Schatten aendert sich).
function measure() {
  renderFrame();
  const bufFull = readFrame().slice();      // Billboard + Schatten
  billboards.shadows.visible = false;
  renderFrame();
  const bufNoShadow = readFrame().slice();  // Billboard, Schatten aus
  billboards.shadows.visible = true;
  billboards.mesh.visible = false;
  renderFrame();
  const bufEmpty = readFrame().slice();     // weder Billboard noch Schatten
  billboards.mesh.visible = true;
  renderFrame();

  const v = new THREE.Vector3();
  const figs = FIGS.map((f, i) => {
    const gy = heightNearest(f.x, f.z);
    v.set(f.x, gy, f.z).project(camera);
    const fx = Math.round((v.x * 0.5 + 0.5) * W);
    const fy = Math.round((1 - (v.y * 0.5 + 0.5)) * H);
    v.set(f.x, gy + 1.1, f.z).project(camera); // sheet classes: 1.1 m
    const hy = Math.round((1 - (v.y * 0.5 + 0.5)) * H);
    const behind = v.z > 1 || fy < 0 || fy >= H;
    const bh = behind ? 0 : fy - hy;
    if (bh <= 0) return { i, label: f.label, classId: f.classId, feet: [fx, fy], headY: hy, bodyH: 0, note: "hinter der Kamera" };

    // Fenster um die Figur.
    const x0 = Math.max(1, fx - Math.round(bh * 0.7));
    const x1 = Math.min(W - 2, fx + Math.round(bh * 0.7));
    const y0 = Math.max(1, hy - 2);
    const y1 = Math.min(H - 2, fy);
    if (x1 <= x0 || y1 <= y0) {
      return { i, label: f.label, classId: f.classId, feet: [fx, fy], headY: hy, bodyH: bh,
        note: "Koerperfenster ausserhalb des Frames" };
    }

    // Koerper-Maske (|full - empty| > 24) + 2x erodiertes Interior.
    const wM = x1 - x0 + 1;
    const hM = y1 - y0 + 1;
    const mask = new Uint8Array(wM * hM);
    const at = (x, y) => (y - y0) * wM + (x - x0);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const pf = (y * W + x) * 4, pe = (y * W + x) * 4;
        const d = Math.max(Math.abs(bufFull[pf] - bufEmpty[pe]),
          Math.abs(bufFull[pf + 1] - bufEmpty[pe + 1]), Math.abs(bufFull[pf + 2] - bufEmpty[pe + 2]));
        if (d > 24) mask[at(x, y)] = 1;
      }
    }
    const isMask = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && mask[at(x, y)] === 1;
    let iL = 0, iN = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (!isMask(x, y)) continue;
        const inner2 = isMask(x - 1, y - 1) && isMask(x + 1, y + 1) && isMask(x - 1, y + 1) && isMask(x + 1, y - 1)
          && isMask(x - 2, y) && isMask(x + 2, y) && isMask(x, y - 2) && isMask(x, y + 2);
        if (inner2) {
          const p = (y * W + x) * 4;
          iL += luma(bufFull[p], bufFull[p + 1], bufFull[p + 2]); iN++;
        }
      }
    }
    const bodyLuma = iN > 0 ? r2(iL / iN) : null;

    // Schattenband unter den Fuessen (nur Boden, kein Koerper).
    const sx0 = x0, sx1 = x1;
    const sy0 = Math.min(H - 2, fy + 1);
    const sy1 = Math.min(H - 2, fy + Math.max(4, Math.round(bh * 0.45)));
    if (sy1 <= sy0 || x1 <= x0) {
      return { i, label: f.label, classId: f.classId, feet: [fx, fy], headY: hy, bodyH: bh, bodyLuma,
        shadow: { note: "Fenster kollabiert am Frame-Rand" } };
    }
    let n = 0, gSum = 0, sSum = 0, minS = 1e9;
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    let gRegionSum = 0, gRegionN = 0;
    for (let y = sy0; y <= sy1; y++) {
      for (let x = sx0; x <= sx1; x++) {
        const pf = (y * W + x) * 4, pn = (y * W + x) * 4;
        const lw = luma(bufFull[pf], bufFull[pf + 1], bufFull[pf + 2]);
        const lo = luma(bufNoShadow[pn], bufNoShadow[pn + 1], bufNoShadow[pn + 2]);
        gRegionSum += lo; gRegionN++;
        if (lw < lo - 6) {
          n++; gSum += lo; sSum += lw;
          if (lw < minS) minS = lw;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    const gRegionMean = gRegionN > 0 ? gRegionSum / gRegionN : 0;
    const shadow = n > 6
      ? { pixels: n,
          groundLuma: r2(gSum / n), shadowLuma: r2(sSum / n),
          absLumaDelta: r2((gSum - sSum) / n),
          relContrastPct: r2(((gSum - sSum) / n) / (gSum / n) * 100),
          minShadowLuma: r2(minS),
          regionGroundLuma: r2(gRegionMean),
          bbox: [minX, minY, maxX, maxY], widthPx: maxX - minX + 1 }
      : { pixels: n, note: "kein Schattenband gefunden", regionGroundLuma: r2(gRegionMean) };
    return { i, label: f.label, classId: f.classId, feet: [fx, fy], headY: hy, bodyH: bh, gyM: r2(gy), bodyLuma, shadow,
      profileYPlus3: (() => {
        const row = [];
        const py = Math.min(H - 2, fy + 3);
        for (let x = Math.max(1, fx - 48); x <= Math.min(W - 2, fx + 48); x += 8) {
          const pf = (py * W + x) * 4, pn = (py * W + x) * 4;
          row.push([x - fx,
            r2(luma(bufFull[pf], bufFull[pf + 1], bufFull[pf + 2])),
            r2(luma(bufNoShadow[pn], bufNoShadow[pn + 1], bufNoShadow[pn + 2]))]);
        }
        return row; // [dx, lumaMitSchatten, lumaOhneSchatten]
      })() };
  });
  return figs;
}

// 4x-nearest Crop um eine Figur (Muster billboard-licht, nur gelesen).
function crop(figIdx, S, scale) {
  const buf = readFrame();
  const f = FIGS[figIdx];
  const gy = heightNearest(f.x, f.z);
  const v = new THREE.Vector3();
  v.set(f.x, gy, f.z).project(camera);
  const fx = Math.round((v.x * 0.5 + 0.5) * W);
  v.set(f.x, gy + 0.55, f.z).project(camera);
  const cy = Math.round((1 - (v.y * 0.5 + 0.5)) * H);
  const c2 = document.createElement("canvas");
  c2.width = S; c2.height = S;
  const ctx = c2.getContext("2d");
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const sxp = Math.min(W - 1, Math.max(0, fx - S / 2 + x));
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
  biome: () => FIGS.map((f) => BIOME_NAMES[dominantBiome(f.x, f.z, 1234)]),
  shaderWorkaround: () => shaderWorkaround,
  cam: setCam,
  full: () => shotDataUrl(),
  gameShot: () => { setCam(0, 4.5, 8, 22, 50); return shotDataUrl(); },
  closeup: (figIdx, dist, tilt) => { setCam(FIGS[figIdx].x, FIGS[figIdx].z, dist, tilt, 50); return shotDataUrl(); },
  crop: (figIdx) => crop(figIdx, 220, 4),
  measure: () => measure(),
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
  writeFileSync(join(OUT, `sprites-shadow-${LABEL}.json`), JSON.stringify(result, null, 2));
  process.exit(1);
}

/* 2) Headless rendern + messen ---------------------------------------------- */

const port = 5960 + Math.floor(Math.random() * 200);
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
  result.shaderWorkaround = await page.evaluate(() => window.__bb.shaderWorkaround());
  if (!result.shaderWorkaround) result.errors.push("Workaround greift nicht (uBlocks-Duplikat nicht gefunden)");
  result.biome = await page.evaluate(() => window.__bb.biome());
  if (result.biome.some((b) => b !== "moor")) result.errors.push(`Szene nicht auf Moor: ${result.biome.join(",")}`);

  // Messung bei game-Distanz (Kamera wie Spiel: alle Figuren im Frame).
  await page.evaluate((a) => window.__bb.cam(a[0], a[1], a[2], a[3], a[4]), [0, 4.5, 8, 22, 50]);
  result.figures = await page.evaluate(() => window.__bb.measure());

  // dunkelster Typ nach Koerper-Luminanz.
  const ok = result.figures.filter((f) => typeof f.bodyLuma === "number");
  if (ok.length === 0) {
    result.errors.push("keine Figur messbar (bodyLuma fehlt)");
  } else {
    const darkest = ok.reduce((a, b) => (b.bodyLuma < a.bodyLuma ? b : a));
    result.darkest = {
      classId: darkest.classId, bodyLuma: darkest.bodyLuma,
      shadow: darkest.shadow,
      passesTarget: typeof darkest.shadow.relContrastPct === "number"
        && darkest.shadow.relContrastPct >= TARGET_REL_CONTRAST_PCT,
    };
    // Shots: game (alle Kandidaten) + Crop des dunkelsten bei Spieldistanz.
    await saveDataUrl(page, "() => window.__bb.gameShot()", `sprites-shadow-${LABEL}-game.png`);
    await saveDataUrl(page, `() => window.__bb.crop(${darkest.i})`, `sprites-shadow-${LABEL}-crop-4x.png`);
    // Nah-Close-up des dunkelsten Typs.
    await page.evaluate((a) => window.__bb.closeup(a[0], a[1], a[2]), [darkest.i, 3.2, 12]);
    await saveDataUrl(page, "() => window.__bb.full()", `sprites-shadow-${LABEL}-nah.png`);
    // Nah-Messung (gleiche Kamera) als Zusatzbeleg.
    result.nah = await page.evaluate(() => window.__bb.measure());
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close();
  server.kill();
}

// Vorher: messbar + fehlerfrei genügt. Nachher: Ziel-Kontrast muss erreicht sein.
result.pass = result.errors.length === 0 && !!result.darkest
  && (LABEL === "before" || result.darkest.passesTarget);

writeFileSync(join(OUT, `sprites-shadow-${LABEL}.json`), JSON.stringify(result, null, 2));
const dk = result.darkest;
console.log(JSON.stringify({
  label: LABEL,
  darkest: dk ? { classId: dk.classId, bodyLuma: dk.bodyLuma, shadow: dk.shadow } : null,
  passesTarget: dk ? dk.passesTarget : null,
  renderer: result.rendererString,
  biome: result.biome,
  errors: result.errors,
  out: OUT,
}, null, 2));
process.exit(result.pass ? 0 : LABEL === "after" ? 1 : 0);
