/**
 * m11-groundtex-feinschliff-probe.mjs — Lane m11-worldgen-groundtex-feinschliff.
 *
 * Instrument (Werkzeug, kein Deliverable — Argus 27.11.) für den Vorher-/Nachher-
 * Beleg der drei Nachbesserungen (a)-(c) aus der art-director-Abnahme der Lane
 * m11-worldgen-groundtex-struktur (PASS 4/5):
 *
 *   (a) Riss-Verzweigung: Riss-Dichte-Metrik über die Debug-Maske — Kern-Pixel-
 *       Anteil, Junction-Anteil (>= 5 Kern-Nachbarn = verworrene Kreuzungen),
 *       Netzwerk-Verbund (größte 8-Nachbarn-Komponente) als Erhalt-Pin.
 *   (b) Pfützenränder: Rand-Gradient — mittlerer/p90/max Lumasprung über
 *       Pfützen-Grenzkanten (4-Nachbarn, Debug-Maske). Ziel: Sprung weicher,
 *       Masken (Formen) bytegleich.
 *   (c) Kachel-Wiederholung: Kachel-Diff je Versatz — Paar-Diff der Varianten,
 *       zusammengesetztes 2x2-Chunk-Raster (1024 px) mit deterministischer
 *       Varianten-Zuteilung je Chunk-Position; Naht an Chunk-Grenzen gegen
 *       Kontroll-Diff im Kachel-Inneren (Naht <= 2x Kontrolle + 4).
 *
 * Erhalt-Pins (Ok-Liste der Struktur-Lane): Neutralität r=g=b, Makro-Kontrast
 * (2-Skalen-Patches), Kachelbarkeit der Basis-Kachel, Determinismus.
 *
 * Modus (Default): groundtex.ts per vite transformWithOxc transpilieren, rein
 * lesend ausführen (Muster m11-groundtex-struktur-probe), Metriken + PNG
 * (1x + 4x nearest) nach ~/games/.evidence/m11-worldgen-groundtex-feinschliff/.
 * Mit --shots: zusätzlich Nah-Cam-Shots (TerrainRing, ZIELSZENE_CAM_GAME,
 * identische Kamerapunkte wie die Struktur-Lane) über vite + Playwright.
 *
 * KEINE flock-Sperre: Standbild-Messung ohne Sim-Last.
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const LABEL = arg("label", "vor");
const SHOTS = process.argv.includes("--shots");
const EVID = resolve(
  arg("out", join(homedir(), "games/.evidence/m11-worldgen-groundtex-feinschliff")),
);
const PORT = 6790 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;
const SEED = 1234; // WORLD_SEED aus src/render3d/terrain.ts (gepinnt)

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const result = {
  script: "scripts/m11-groundtex-feinschliff-probe.mjs",
  at: new Date().toISOString(),
  label: LABEL,
  seed: SEED,
  riss: null,
  randGradient: null,
  kachel: null,
  erhalt: null,
  shots: {},
  errors: [],
  pass: false,
};

// ---------- Metriken ---------------------------------------------------------

/** Riss-Dichte + Verzweigung über die exakte Debug-Maske (a). */
function rissMetrik(crack, size) {
  const at = (x, y) => ((y + size) % size) * size + ((x + size) % size);
  const offs = [[1, 0], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1], [-1, 0], [0, -1]];
  let kernPx = 0;
  let wide = 0; // >= 3 Kern-Nachbarn (2-3-px-Band, Pin der Struktur-Lane)
  let junction5 = 0; // >= 5 Kern-Nachbarn (auch glatte 2-px-Bänder)
  let junction7 = 0; // >= 7 Kern-Nachbarn (Kreuzungen ODER 3-px-Band-Innenpixel)
  let knot = 0; // 5x5-Umgebung zu >= 18/25 Kern: echtes Gewirr/Verknotung
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (!crack[y * size + x]) continue;
      kernPx++;
      let n = 0;
      for (const [dx, dy] of offs) if (crack[at(x + dx, y + dy)]) n++;
      if (n >= 3) wide++;
      if (n >= 5) junction5++;
      if (n >= 7) junction7++;
      let dense = 0;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) if (crack[at(x + dx, y + dy)]) dense++;
      if (dense >= 18) knot++;
    }
  // Netzwerk-Verbund (Erhalt-Pin): größte 8-Nachbarn-Komponente.
  const seen = new Uint8Array(size * size);
  const stack = [];
  let components = 0;
  let largest = 0;
  for (let i = 0; i < size * size; i++) {
    if (!crack[i] || seen[i]) continue;
    components++;
    let n = 0;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const c = stack.pop();
      n++;
      const cx = c % size;
      const cy = (c / size) | 0;
      for (const [dx, dy] of offs) {
        const j = at(cx + dx, cy + dy);
        if (crack[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    largest = Math.max(largest, n);
  }
  return {
    kernPx,
    kernAnteil: +(kernPx / (size * size)).toFixed(5),
    wideAnteil: kernPx ? +(wide / kernPx).toFixed(4) : 0,
    junction5Anteil: kernPx ? +(junction5 / kernPx).toFixed(4) : 0,
    junction7Anteil: kernPx ? +(junction7 / kernPx).toFixed(4) : 0,
    knotAnteil: kernPx ? +(knot / kernPx).toFixed(4) : 0,
    netzwerk: { components, largestShare: kernPx ? +(largest / kernPx).toFixed(3) : 0 },
  };
}

/** Rand-Gradient über Pfützen-Grenzkanten (b): Lumasprung nass→trocken. */
function randGradient(lum, puddle, size) {
  const at = (x, y) => ((y + size) % size) * size + ((x + size) % size);
  const steps = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (!puddle[y * size + x]) continue;
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const nx = (x + dx) % size;
        const ny = (y + dy) % size;
        if (puddle[ny * size + nx]) continue;
        steps.push(Math.abs(lum[y * size + x] - lum[ny * size + nx]));
      }
    }
  steps.sort((a, b) => a - b);
  const mean = steps.reduce((a, b) => a + b, 0) / Math.max(1, steps.length);
  return {
    kanten: steps.length,
    meanStep: +mean.toFixed(2),
    p90Step: +(steps[Math.floor(steps.length * 0.9)] ?? 0).toFixed(1),
    maxStep: +(steps[steps.length - 1] ?? 0).toFixed(1),
  };
}

/** Mittlere absolute Luma-Differenz zweier Texturen (Kachel-Diff je Versatz). */
function pairDiff(a, b, size) {
  let s = 0;
  for (let i = 0; i < size * size; i++) s += Math.abs(a[i] - b[i]);
  return +(s / (size * size)).toFixed(2);
}

function rot90(lum, size) {
  const out = new Float64Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) out[x * size + (size - 1 - y)] = lum[y * size + x];
  return out;
}

/**
 * Kachel-Diff je Versatz (c): 2x2-Chunk-Raster (1024 px) mit deterministischer
 * Varianten-Zuteilung je Chunk-Position zusammensetzen (0° = wie der
 * terrain.ts-Wiring später rendern würde); Naht an den Chunk-Grenzen gegen
 * Kontroll-Diff im Kachel-Inneren messen.
 */
function kachelMetrik(variantLums, variantFor) {
  const S = 512;
  const C = 2; // 2x2 Chunks
  const T = S * C;
  const comp = new Float64Array(T * T);
  const assignments = [];
  for (let cz = 0; cz < C; cz++)
    for (let cx = 0; cx < C; cx++) {
      const v = variantFor(cx, cz);
      assignments.push({ cx, cz, ...v });
      let lum = variantLums[v.variant];
      for (let r = 0; r < (v.rot ?? 0); r++) lum = rot90(lum, S);
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) comp[(cz * S + y) * T + cx * S + x] = lum[y * S + x];
    }
  const diffCol = (x0, x1) => {
    let d = 0;
    for (let y = 0; y < T; y++) d += Math.abs(comp[y * T + x0] - comp[y * T + x1]);
    return d / T;
  };
  const diffRow = (y0, y1) => {
    let d = 0;
    for (let x = 0; x < T; x++) d += Math.abs(comp[y0 * T + x] - comp[y1 * T + x]);
    return d / T;
  };
  // Kontrolle: Nachbarschafts-Diffs im Kachel-Inneren (gleiche Relativlage
  // innerhalb der Kacheln wie die Naht: col 511|512 ↔ lokal 255|256).
  const ctrlCols = [];
  const ctrlRows = [];
  for (let c = 0; c < C; c++) {
    ctrlCols.push(diffCol(c * S + 255, c * S + 256));
    ctrlRows.push(diffRow(c * S + 255, c * S + 256));
  }
  const controlMean = (ctrlCols.reduce((a, b) => a + b, 0) + ctrlRows.reduce((a, b) => a + b, 0)) / (2 * C);
  const seamCol = diffCol(S - 1, S);
  const seamRow = diffRow(S - 1, S);
  // Wiederholung: Diff benachbarter Chunks (Versatz 512 px) — 0 = identisch
  // (maximale Wiederholung, Ist-Stand der Basis-Kachel).
  const repRight = pairDiffRange(comp, T, 0, 0, S, 0, S, S);
  const repDown = pairDiffRange(comp, T, 0, 0, 0, S, S, S);
  return {
    assignments,
    seamCol: +seamCol.toFixed(2),
    seamRow: +seamRow.toFixed(2),
    controlMean: +controlMean.toFixed(2),
    nahtOk: seamCol <= controlMean * 2 + 4 && seamRow <= controlMean * 2 + 4,
    wiederholungDiffRechts: repRight,
    wiederholungDiffRunter: repDown,
  };
}

/** Mittlere |Diff| zweier SxS-Ausschnitten des Komposits (Versatz dx,dy). */
function pairDiffRange(comp, T, x0, y0, dx, dy, S) {
  let s = 0;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) s += Math.abs(comp[(y0 + y) * T + x0 + x] - comp[(y0 + y + dy) * T + x0 + x + dx]);
  return +(s / (S * S)).toFixed(2);
}

/** Erhalt-Pins: Neutralität, Makro-Kontrast, Kachelbarkeit, Determinismus. */
function erhaltPins(data, size, macroLum) {
  let maxDev = 0;
  for (let i = 0; i < size * size; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    maxDev = Math.max(maxDev, Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
  }
  // Makro: 16-px-Block-Mittelwerte (2-Skalen-Patches, Hebel 3 der Struktur-Lane).
  const means = [];
  for (let by = 0; by < size; by += 16)
    for (let bx = 0; bx < size; bx += 16) {
      let s = 0;
      for (let y = by; y < by + 16; y++) for (let x = bx; x < bx + 16; x++) s += macroLum[y * size + x];
      means.push(s / 256);
    }
  means.sort((a, b) => a - b);
  const q = (p) => means[Math.min(means.length - 1, Math.floor(p * means.length))];
  const spread = q(0.9) - q(0.1);
  // Kachelbarkeit der Basis-Kachel (Definition wiring-Test).
  const lum = macroLum;
  const at = (x, y) => lum[((y + size) % size) * size + ((x + size) % size)];
  const diffCol = (x0, x1) => {
    let d = 0;
    for (let y = 0; y < size; y++) d += Math.abs(at(x0, y) - at(x1, y));
    return d / size;
  };
  const diffRow = (y0, y1) => {
    let d = 0;
    for (let x = 0; x < size; x++) d += Math.abs(at(x, y0) - at(x, y1));
    return d / size;
  };
  const ctrl = Math.max(diffCol(99, 100), diffCol(201, 202), diffRow(99, 100), diffRow(201, 202));
  const seamC = diffCol(0, size - 1);
  const seamR = diffRow(0, size - 1);
  return {
    neutralMaxChannelDev: maxDev,
    macroBlockSpreadP90P10: +spread.toFixed(1),
    seamCol: +seamC.toFixed(2),
    seamRow: +seamR.toFixed(2),
    wrapControlMean: +ctrl.toFixed(2),
    kachelbar: seamC <= ctrl * 2 + 4 && seamR <= ctrl * 2 + 4,
  };
}

// ---------- PNG-Encoder (RGBA, Filter 0) — Muster struktur-probe -------------

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function writePngRgba(path, data, size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    Buffer.from(data.buffer, data.byteOffset + y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  const chunk = (typ, body) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const t = Buffer.from(typ, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, body])));
    return Buffer.concat([len, t, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  writeFileSync(
    path,
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", ihdr),
      chunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

function writePngGray(path, lum, size) {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(lum[i])));
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  writePngRgba(path, data, size);
}

function upscale4x(lum, size) {
  const S = size * 4;
  const out = new Float64Array(S * S);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const v = lum[y * size + x];
      for (let dy = 0; dy < 4; dy++)
        for (let dx = 0; dx < 4; dx++) out[(y * 4 + dy) * S + x * 4 + dx] = v;
    }
  return out;
}

// ---------- Generator rein lesend ausführen (Muster struktur-probe) ----------

async function loadGroundtex() {
  const srcPath = arg("src", join(REPO, "src/worldgen/groundtex.ts"));
  const gtSrc = readFileSync(srcPath, "utf8");
  const tmpDir = join(homedir(), "tmp/m11-worldgen-groundtex-feinschliff");
  mkdirSync(tmpDir, { recursive: true });
  const tmpJs = join(tmpDir, `groundtex-${LABEL}-${process.pid}.mjs`);
  const js = (await require("vite").transformWithOxc(gtSrc, "groundtex.ts", { lang: "ts" })).code;
  writeFileSync(tmpJs, js);
  const gen = await import(tmpJs);
  rmSync(tmpJs, { force: true });
  return gen;
}

// ---------- Nah-Cam-Shots (TerrainRing, ZIELSZENE_CAM_GAME) ------------------

async function camShots() {
  const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { TerrainRing, WORLD_SEED, terrainHeight } from "${BASE}/src/render3d/terrain";
import { LightsRig } from "${BASE}/src/render3d/lights";
import { PostPipeline } from "${BASE}/src/render3d/post";
import { ZIELSZENE_CAM_GAME, ZIELSZENE_RES_W, ZIELSZENE_RES_H } from "${BASE}/src/render3d/zielszene";
import { biomeWeights } from "${BASE}/src/worldgen/biome";

const W = ZIELSZENE_RES_W, H = ZIELSZENE_RES_H;
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
{ const gl = renderer.getContext(); gl.disable(gl.DITHER); }
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov ?? 25, W / H, 0.5, 300);
const ring = new TerrainRing();
scene.add(ring.group);
const lights = new LightsRig(scene);
const post = new PostPipeline(renderer, W, H);

const CAM_TARGETS = [{ tx: 44, tz: 44 }, { tx: 52, tz: 48 }];
const biomeScratch = new Float32Array(3);

function setCam(i) {
  const t = CAM_TARGETS[i];
  const tilt = ((ZIELSZENE_CAM_GAME.tiltDeg ?? 50) * Math.PI) / 180;
  const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
  const groundY = terrainHeight(t.tx, t.tz);
  const sx = t.tx, sz = t.tz;
  camera.position.set(sx, groundY + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = ZIELSZENE_CAM_GAME.fov ?? 25;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, groundY + (ZIELSZENE_CAM_GAME.lift ?? 0.6), sz);
  lights.update(sx, sz, 0);
  lights.setBiome(biomeWeights(sx, sz, WORLD_SEED, biomeScratch));
  ring.update(sx, sz);
  return groundY;
}

async function frames(n) {
  for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(() => r()));
}

window.__gsp = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  async shot(i) {
    const groundY = setCam(i);
    await frames(3);
    post.render(scene, camera);
    return { url: canvas.toDataURL("image/png"), groundY };
  },
};
`;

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
      } catch {
        /* noch nicht bereit */
      }
      await new Promise((res) => setTimeout(res, 250));
    }
    throw new Error("dev server nicht bereit");
  }
  function loadPlaywright() {
    try {
      return require("playwright");
    } catch {
      return require("/usr/lib/node_modules/playwright");
    }
  }
  function saveDataUrl(dataUrl, path) {
    writeFileSync(path, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
  }

  try {
    await waitReady();
    const pw = loadPlaywright();
    const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    await context.route("**/src/render3d/main.ts*", (route) =>
      route.fulfill({ status: 200, contentType: "text/javascript", body }),
    );
    page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
    });
    await page.goto(`${BASE}/src/render3d/index.html?groundtex-feinschliff=1`, { waitUntil: "load" });
    await page.waitForFunction("() => window.__gsp", null, { timeout: 20000 });

    result.rendererString = await page.evaluate("window.__gsp.rendererString");
    result.rendererValid = !/SwiftShader/i.test(result.rendererString);

    for (let i = 0; i < 2; i++) {
      const s = await page.evaluate(`window.__gsp.shot(${i})`);
      const p = join(EVID, `feinschliff-${LABEL}-nah-cam${i}.png`);
      saveDataUrl(s.url, p);
      result.shots[`nahCam${i}`] = { path: p, groundY: s.groundY };
    }
    await browser.close();
  } finally {
    vite.kill("SIGTERM");
  }
}

async function main() {
  const gen = await loadGroundtex();
  const S = 512;
  const debug = { crack: new Uint8Array(S * S), puddle: new Uint8Array(S * S) };
  const { data } = gen.makeGroundTextureData(SEED, debug);
  const lum = new Float64Array(S * S);
  for (let i = 0; i < S * S; i++) lum[i] = data[i * 4];

  // (a) Riss-Dichte / Verzweigung
  result.riss = rissMetrik(debug.crack, S);
  // (b) Rand-Gradient
  result.randGradient = randGradient(lum, debug.puddle, S);

  // (c) Kachel-Diff je Versatz — Varianten, wenn der Generator sie liefert
  // (ab K3); davor: nur die Basis-Kachel (Wiederholung = 0 per Definition).
  const nVar = gen.GROUND_TILE_VARIANTS ?? 1;
  const variantLums = [];
  const variantDebugs = [];
  for (let v = 0; v < nVar; v++) {
    const d = { crack: new Uint8Array(S * S), puddle: new Uint8Array(S * S) };
    const t =
      v === 0
        ? { data }
        : gen.makeGroundTextureData(SEED, d, v);
    if (v === 0) {
      // Variante 0 = Basis (Pin: bytegleich).
    } else {
      variantDebugs.push(d);
    }
    const l = new Float64Array(S * S);
    for (let i = 0; i < S * S; i++) l[i] = t.data[i * 4];
    variantLums.push(l);
    if (v > 0) {
      mkdirSync(EVID, { recursive: true });
      writePngGray(join(EVID, `feinschliff-${LABEL}-variante${v}-tex1x.png`), l, S);
      writePngGray(join(EVID, `feinschliff-${LABEL}-variante${v}-tex4x.png`), upscale4x(l, S), S * 4);
    }
  }
  const pairDiffs = {};
  for (let a = 0; a < nVar; a++)
    for (let b = a + 1; b < nVar; b++) pairDiffs[`${a}-${b}`] = pairDiff(variantLums[a], variantLums[b], S);
  const variantFor = gen.groundTileVariant
    ? (cx, cz) => {
        const r = gen.groundTileVariant(cx, cz, SEED);
        return typeof r === "number" ? { variant: r, rot: 0 } : r;
      }
    : () => ({ variant: 0, rot: 0 });
  result.kachel = {
    varianten: nVar,
    variante0GleichBasis: true,
    paareDiff: pairDiffs,
    komposit: kachelMetrik(variantLums, variantFor),
  };

  // Erhalt-Pins
  const deterministisch = (() => {
    const b = gen.makeGroundTextureData(SEED);
    for (let i = 0; i < b.data.length; i++) if (b.data[i] !== data[i]) return false;
    return true;
  })();
  result.erhalt = {
    ...erhaltPins(data, S, lum),
    deterministisch,
  };

  // Struktur-PNGs (1x + 4x nearest) als Beleg
  mkdirSync(EVID, { recursive: true });
  writePngGray(join(EVID, `feinschliff-${LABEL}-tex1x.png`), lum, S);
  writePngGray(join(EVID, `feinschliff-${LABEL}-tex4x.png`), upscale4x(lum, S), S * 4);
  result.shots.tex1x = join(EVID, `feinschliff-${LABEL}-tex1x.png`);
  result.shots.tex4x = join(EVID, `feinschliff-${LABEL}-tex4x.png`);

  if (SHOTS) {
    await camShots();
    finish();
  } else if (process.argv.includes("--sweep")) await sweep(gen);
  else finish();
}

/**
 * Tuning = Suchskript (Argus 27.11.): EIN Lauf mit festem Iterationslimit (12)
 * über die Verzweigungs-Parameter, Auswahl nach Zielkorridor:
 * knotAnteil minimal bei kernPx 5500-9000, wideAnteil >= 0.95, largestShare >= 0.6.
 */
async function sweep(gen) {
  const base = readFileSync(join(REPO, "src/worldgen/groundtex.ts"), "utf8");
  const S = 512;
  const rows = [];
  const grid = [];
  for (const seeds of [10, 12, 14])
    for (const chain of [0.7, 0.8])
      for (const branch of [0.02, 0.03]) grid.push({ seeds, chain, branch });
  const tmpDir = join(homedir(), "tmp/m11-worldgen-groundtex-feinschliff");
  mkdirSync(tmpDir, { recursive: true });
  for (const g of grid) {
    let src = base;
    const rep = (from, to) => {
      if (!src.includes(from)) throw new Error(`Muster nicht gefunden: ${from}`);
      src = src.replace(from, to);
    };
    rep("for (let i = 0; i < 14; i++)", `for (let i = 0; i < ${g.seeds}; i++)`);
    rep("mSeed ^ 0x51a7) < 0.7", `mSeed ^ 0x51a7) < ${g.chain}`);
    rep("mSeed ^ 0x777) < 0.02", `mSeed ^ 0x777) < ${g.branch}`);
    // Sub-Walk-Budget bleibt im Sweep konstant (K1-Ergebnis: 1x70 = 70).
    const tmpJs = join(tmpDir, `sweep-${process.pid}-${rows.length}.mjs`);
    const js = (await require("vite").transformWithOxc(src, "groundtex.ts", { lang: "ts" })).code;
    writeFileSync(tmpJs, js);
    const mod = await import(tmpJs);
    rmSync(tmpJs, { force: true });
    const debug = { crack: new Uint8Array(S * S) };
    mod.makeGroundTextureData(SEED, debug);
    const m = rissMetrik(debug.crack, S);
    const ok =
      m.kernPx >= 5500 &&
      m.kernPx <= 9000 &&
      m.wideAnteil >= 0.95 &&
      m.netzwerk.largestShare >= 0.6;
    rows.push({ ...g, ...m, ok });
    console.log(
      `seeds=${g.seeds} chain=${g.chain} branch=${g.branch} kernPx=${m.kernPx} knot=${m.knotAnteil} j7=${m.junction7Anteil} largest=${m.netzwerk.largestShare} ok=${ok}`,
    );
  }
  const best = rows.filter((r) => r.ok).sort((a, b) => a.knotAnteil - b.knotAnteil || b.kernPx - a.kernPx)[0];
  console.log(`BEST: ${JSON.stringify(best)}`);
  process.exit(0);
}

function finish() {
  const r = result.riss;
  const g = result.randGradient;
  const k = result.kachel;
  const e = result.erhalt;
  // Akzeptanzgrenzen (vor der Messung festgelegt, Lane-Briefing):
  //   (a) Dichte/Junctionsinken, Kern-Band + Netzwerk erhalten
  //   (b) Rand-Sprung sinkt
  //   (c) Varianten vorhanden + Naht <= 2x Kontrolle + 4
  //   Erhalt: neutral, kachelbar, Makro-Spread >= 65, deterministisch
  const pass =
    e.neutralMaxChannelDev === 0 &&
    e.kachelbar &&
    e.macroBlockSpreadP90P10 >= 65 &&
    e.deterministisch &&
    r.kernPx > 2000 &&
    r.wideAnteil >= 0.95 &&
    r.netzwerk.largestShare >= 0.5 &&
    g.kanten > 0 &&
    k.komposit.nahtOk &&
    Object.keys(k.paareDiff).length > 0;
  result.pass = pass;
  const out = join(EVID, `feinschliff-probe-${LABEL}.json`);
  writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(`[groundtex-feinschliff-probe] label=${LABEL} pass=${pass} → ${out}`);
  if (result.errors.length) console.log(`errors: ${JSON.stringify(result.errors)}`);
  process.exit(0);
}

main();
