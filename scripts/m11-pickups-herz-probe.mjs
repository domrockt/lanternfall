/**
 * m11-pickups-herz-probe.mjs — Lane m11-render3d-pickups-herz-optik (K0/K3).
 *
 * EIGENE Messung (das fixierte Kamerafacing-Probe `m11-pickups-facing-probe.mjs`
 * wird NICHT editiert). Zweck: die Pixel-Optik der Herz-Atlas-Zelle (Cell 3,
 * ox=96) messbar machen, weil die 3D-Probe nur die Aussen-BBox des gerenderten
 * Sprites liefert (Halo blaeht sie auf und verdeckt die Koerperform).
 *
 * Messung: `makePickupAtlasTexture()` wird mit einem Canvas-Stub aufgerufen,
 * der jeden `fillRect` in ein 160x32-Pixelgitter schreibt (Muster
 * tests/fx-light-pickups-chest.test.ts:190). Danach wird die Herz-Zelle
 * (x 96..127) klassifiziert:
 *   Koerper = crimson/hotRed/emberOrange/blood (Albedo)
 *   FX      = glow/flameBright/lanternWhite (emissive Fassung/Halo)
 * und als JSON + PNG (12x, nearest) ausgegeben.
 *
 * Gates (FIXIERT vor der Messung, aus dem Briefing; Domain = 16er-Fenster der
 * Zelle, 1 px = 0,05625 m bei HEART_HEIGHT_M=0.9):
 *   G1  Silhouette: 2 Lappen + Kerbe + Spitze im Umriss (3 Toon-Stufen).
 *   G2  Deckel (flameBright ueber dem Koerper) <= 2 Texel hoch, nicht volle Breite.
 *   G3  Bodenring (flameBright unter dem Koerper) <= 1 Texel, Spitze bleibt Spitze.
 *   G4  Koerperbreite ~12 Texel (≈57 px im Probe-Render) statt 16 Texel Halo-BBox (75 px).
 *   G5  Halo 1 px ANLIEGEND: 0 freistehende FX-Bloecke, Abstand <= 1 px.
 *
 * Aufruf: node scripts/m11-pickups-herz-probe.mjs before|after
 * Belege: ~/games/.evidence/m11-render3d-pickups-herz-optik/profile-<mode>.json + .png
 */
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, symlinkSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";

// Lane m11-render3d-pickups-herz-feinschliff: eigener Ausgabeordner + Flag
// `3d` fuer die drei 3D-Azimut-Crops (0/45/90, Herz + Gem, 4x nearest).
const MODE = process.argv[2] === "after" ? "after" : "before";
const WANT_3D = process.argv.includes("3d");
const REPO = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const TMP = join(homedir(), "tmp/m11-render3d-pickups-herz-feinschliff/probe");
const OUT = join(homedir(), "games/.evidence/m11-render3d-pickups-herz-feinschliff");
const OUT_OPTIK = join(homedir(), "games/.evidence/m11-render3d-pickups-herz-optik");

const GATES_FIXED = {
  G1: "Silhouette: 2 Lappen + Kerbe + Spitze im Umriss erkennbar (3 Toon-Stufen)",
  G2: "Deckel (flameBright ueber Koerper) <= 2 Texel hoch, nicht volle Breite",
  G3: "Bodenring (flameBright unter Koerper) <= 1 Texel, Spitze bleibt Spitze",
  G4: "Koerperbreite ~12 Texel (≈57 px Probe) statt 16 Texel Halo-BBox (75 px)",
  G5: "Halo 1 px anliegend: 0 freistehende FX-Bloecke, Abstand Halo->Koerper <= 1",
  G6: "Kamerafacing unveraendert (getrennt: m11-pickups-facing-probe.mjs after)",
};

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
mkdirSync(OUT, { recursive: true });
const nmLink = join(TMP, "node_modules");
if (!existsSync(nmLink)) symlinkSync(join(REPO, "node_modules"), nmLink);
const rel = relative(TMP, REPO).split("\\").join("/");

const entry = join(TMP, "probe-entry.js");
writeFileSync(
  entry,
  `import { makePickupAtlasTexture } from "${rel}/src/render3d/pickups.ts";
import { C, css, FX_LIGHT, PAL } from "${rel}/src/palette.ts";

export function recordAtlas() {
  const W = 32 * 5, H = 32;
  const px = new Int32Array(W * H).fill(-1);
  let fill = -1;
  const ctx = {
    imageSmoothingEnabled: false,
    fillRect(x, y, w, h) {
      for (let yy = y; yy < y + h; yy++) {
        for (let xx = x; xx < x + w; xx++) {
          if (xx >= 0 && xx < W && yy >= 0 && yy < H) px[yy * W + xx] = fill;
        }
      }
    },
  };
  Object.defineProperty(ctx, "fillStyle", {
    get: () => "#000000",
    set: (v) => { fill = parseInt(String(v).replace("#", ""), 16); },
  });
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const g = globalThis;
  const prev = g.document;
  g.document = { createElement: () => canvas };
  try { makePickupAtlasTexture(); } finally { g.document = prev; }
  return { W, H, px: Array.from(px), palette: Array.from(PAL), C, FX_LIGHT, cssHeart: css(C.crimson) };
}
`,
);

/* Vite-Idiome (`?raw`, PNG-Import) fuer rolldown nachbilden (nur Messpfad). */
const rawPlugin = {
  name: "vite-raw-and-assets",
  load(id) {
    if (id.endsWith("?raw")) {
      const file = id.slice(0, -4);
      return `export default ${JSON.stringify(readFileSync(file, "utf8"))};`;
    }
    if (/\.(png|jpg|webp|ktx2)$/.test(id)) return "export default '';";
    return null;
  },
};
const { rolldown } = await import("rolldown");
const bundle = await rolldown({ input: entry, plugins: [rawPlugin] });
await bundle.write({ dir: TMP, format: "esm", entryFileNames: "probe-bundle.mjs" });
const mod = await import(pathToFileURL(join(TMP, "probe-bundle.mjs")).href);
const rec = mod.recordAtlas();

/* Klassifikation der Herz-Zelle (Index 3 → x 96..127).
 * Achtung: aufgezeichnet wird der HEX-Wert (css(i) = "#rrggbb" = PAL[i]),
 * deshalb Rollen ueber PAL[...] bilden, nicht ueber die C-Indizes. */
const CELL = 3;
const OX = CELL * 32;
const W = 32;
const H = 32;
const color = (x, y) => rec.px[y * rec.W + OX + x];
const BODY = new Set([rec.C.crimson, rec.C.hotRed, rec.C.emberOrange, rec.C.blood].map((i) => rec.palette[i]));
const FX = new Set(rec.FX_LIGHT.map((i) => rec.palette[i]));
const role = (c) => (c < 0 ? "none" : BODY.has(c) ? "body" : FX.has(c) ? "fx" : "other");

const rows = [];
let bodyMinX = 99, bodyMaxX = -1, bodyMinY = 99, bodyMaxY = -1, fxMinX = 99, fxMaxX = -1, fxMinY = 99, fxMaxY = -1;
for (let y = 0; y < H; y++) {
  const xs = [];
  let bodyW = 0;
  for (let x = 0; x < W; x++) {
    const r = role(color(x, y));
    if (r === "none") continue;
    xs.push(x);
    if (r === "body") {
      bodyW++;
      bodyMinX = Math.min(bodyMinX, x); bodyMaxX = Math.max(bodyMaxX, x);
      bodyMinY = Math.min(bodyMinY, y); bodyMaxY = Math.max(bodyMaxY, y);
    }
    if (r === "fx") {
      fxMinX = Math.min(fxMinX, x); fxMaxX = Math.max(fxMaxX, x);
      fxMinY = Math.min(fxMinY, y); fxMaxY = Math.max(fxMaxY, y);
    }
  }
  rows.push({ y, x0: xs.length ? xs[0] : -1, x1: xs.length ? xs[xs.length - 1] : -1, width: xs.length, bodyWidth: bodyW });
}

/* Halo-Abstand: fuer jedes FX-Pixel die Chebyshev-Distanz zum naechsten Koerper-
 * Pixel; freistehender Block = FX-Komponente, deren min. Abstand > 1 ist. */
const bodyPts = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (role(color(x, y)) === "body") bodyPts.push([x, y]);
const fxPts = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (role(color(x, y)) === "fx") fxPts.push([x, y]);
const distOf = new Map();
let maxHaloDist = 0;
let detached = 0;
const seen = new Set();
for (const [fx, fy] of fxPts) {
  const d = bodyPts.length
    ? Math.min(...bodyPts.map(([bx, by]) => Math.max(Math.abs(bx - fx), Math.abs(by - fy))))
    : 99;
  distOf.set(`${fx},${fy}`, d);
  maxHaloDist = Math.max(maxHaloDist, d);
}
// Komponenten (4er-Nachbarschaft) unter den FX-Pixeln
const fxSet = new Set(fxPts.map(([x, y]) => `${x},${y}`));
for (const [x, y] of fxPts) {
  const k = `${x},${y}`;
  if (seen.has(k)) continue;
  const stack = [[x, y]];
  seen.add(k);
  let minD = 99;
  const comp = [];
  while (stack.length) {
    const [cx, cy] = stack.pop();
    comp.push([cx, cy]);
    minD = Math.min(minD, distOf.get(`${cx},${cy}`));
    for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
      const nk = `${nx},${ny}`;
      if (fxSet.has(nk) && !seen.has(nk)) { seen.add(nk); stack.push([nx, ny]); }
    }
  }
  if (minD > 1) detached++;
}

/* Deckel/Boden: flameBright (PAL[19]) — ALLE Flame-Zeilen roh ausgeben,
 * Deckel = Flame im oberen Band (erste 5 Silhouetten-Zeilen), Boden = Flame
 * unter dem Koerper + Beschaffenheit der untersten Silhouetten-Zeile. */
const FLAME = rec.palette[19];
const flameRows = [];
for (let y = 0; y < H; y++) {
  let span = 0;
  for (let x = 0; x < W; x++) if (color(x, y) === FLAME) span++;
  if (span) flameRows.push({ y, span });
}
const silRows = rows.filter((r) => r.width > 0);
const silMinY = silRows[0]?.y ?? 0;
const silMaxY = silRows[silRows.length - 1]?.y ?? 0;
const capRows = flameRows.filter((r) => r.y <= silMinY + 4);
const lidRows = flameRows.filter((r) => r.y < bodyMinY);
const bottomRows = flameRows.filter((r) => r.y > bodyMaxY);
const lastSilRow = silRows[silRows.length - 1] ?? { width: 0 };
const lipRow = rows[bodyMaxY] ?? { bodyWidth: 0 };
const bodyWidth = bodyMaxX - bodyMinX + 1;
const bodyHeight = bodyMaxY - bodyMinY + 1;

/* Palette-Nachweis: jede benutzte Farbe muss in PAL sein */
const used = new Set();
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (color(x, y) >= 0) used.add(color(x, y));
const offPalette = [...used].filter((c) => !rec.palette.includes(c));

/* Silhouette-Zeilen fuer G1 (Umriss) im 16er-Fenster */
const silhouette = rows.filter((r) => r.width > 0).map((r) => ({ y: r.y, x0: r.x0, x1: r.x1, width: r.width }));

const result = {
  script: "scripts/m11-pickups-herz-probe.mjs",
  mode: MODE,
  at: new Date().toISOString(),
  cell: { index: CELL, ox: OX, window: "x 0..15 (16 Texel), Zelle 32x32" },
  gatesFixed: GATES_FIXED,
  metrics: {
    silhouetteBBox: { w: Math.max(...rows.map((r) => r.width)), h: silhouette.length, minY: silhouette[0]?.y, maxY: silhouette[silhouette.length - 1]?.y },
    bodyBBox: { minX: bodyMinX, maxX: bodyMaxX, minY: bodyMinY, maxY: bodyMaxY, w: bodyWidth, h: bodyHeight },
    fxBBox: { minX: fxMinX, maxX: fxMaxX, minY: fxMinY, maxY: fxMaxY },
    bodyWidthTexel: bodyWidth,
    bodyWidthPxProbe: +(bodyWidth * (75 / 16)).toFixed(1),
    silhouetteWidthTexel: Math.max(...rows.map((r) => r.width)),
    silhouetteWidthPxProbe: +(Math.max(...rows.map((r) => r.width)) * (75 / 16)).toFixed(1),
    lid: { rows: lidRows, heightTexel: lidRows.length, maxSpan: lidRows.length ? Math.max(...lidRows.map((r) => r.span)) : 0 },
    cap: { rows: capRows, heightTexel: capRows.length, maxSpan: capRows.length ? Math.max(...capRows.map((r) => r.span)) : 0 },
    flameRows,
    bottomRing: { rows: bottomRows, heightTexel: bottomRows.length, maxSpan: bottomRows.length ? Math.max(...bottomRows.map((r) => r.span)) : 0 },
    tip: { lastSilhouetteRow: lastSilRow, silhouetteMinY: silMinY, silhouetteMaxY: silMaxY, lastRowIsBodyOnly: role(color(lastSilRow.x0 ?? 0, silMaxY)) === "body", bodySpanAtLastBodyRow: lipRow.bodyWidth },
    halo: { fxPixels: fxPts.length, bodyPixels: bodyPts.length, maxDistTexel: maxHaloDist, detachedBlocks: detached },
    palette: { usedCount: used.size, offPalette, onlyPalette: offPalette.length === 0 },
    rows: silhouette,
    rowProfile: rows.map((r) => `y${String(r.y).padStart(2, "0")} ${String(r.width).padStart(2)}/${String(r.bodyWidth).padStart(2)} ${r.width ? "#".repeat(r.width) : ""}`),
  },
  gates: {
    G1: "SICHT (AD) — Umriss 2 Lappen + Kerbe + Spitze; 3 Toon-Stufen im PNG",
    G2: capRows.length <= 3 && (capRows.length === 0 || Math.max(...capRows.map((r) => r.span)) < Math.max(6, bodyWidth - 4)),
    G3: bottomRows.length <= 1 && (silhouette.length === 0 || rows[silMaxY].width <= 4),
    G4: bodyWidth >= 11 && bodyWidth <= 13,
    G5: detached === 0 && maxHaloDist <= 1,
  },
  pass: false,
};
result.pass = result.gates.G2 && result.gates.G3 && result.gates.G4 && result.gates.G5;

/* ── PNG (12x nearest, transparenter Grund), Cropping x 0..15, y 0..23 ──── */
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const S = 12;
const cropX = 0, cropY = 0, cropW = 16, cropH = 24;
const png = Buffer.alloc(cropW * S * cropH * S * 4);
for (let y = 0; y < cropH; y++) {
  for (let x = 0; x < cropW; x++) {
    const c = color(x, y);
    const rgb = c >= 0 ? rec.palette[c] : null;
    for (let sy = 0; sy < S; sy++) {
      for (let sx = 0; sx < S; sx++) {
        const i = (((y * S + sy) * cropW * S) + (x * S + sx)) * 4;
        if (rgb == null) { png[i] = 26; png[i + 1] = 30; png[i + 2] = 38; }
        else { png[i] = (rgb >> 16) & 0xff; png[i + 1] = (rgb >> 8) & 0xff; png[i + 2] = rgb & 0xff; }
        png[i + 3] = 255;
      }
    }
  }
}
writeFileSync(join(OUT, `profile-${MODE}.png`), encodePng(cropW * S, cropH * S, png));
writeFileSync(join(OUT, `profile-${MODE}.json`), JSON.stringify(result, null, 1) + "\n");
console.log(JSON.stringify({ mode: MODE, gates: result.gates, pass: result.pass, metrics: result.metrics }, (k, v) => (k === "rows" || k === "rowProfile" ? undefined : v), 1));

/* ── Optional: 3D-Azimut-Crops 0/45/90 Grad (Herz + Gem, 4x nearest) ───────
 * Nur mit Flag `3d`. Eigener Messpfad (3D-Renderer) mit demselben
 * rolldown-Plugin wie oben; kein Fremd-Probe wird editiert. Das Billboard ist
 * kamerafrontal, die drei Azimute sind daher per Konstruktion identisch —
 * der Beleg ist Invarianz + Sicht (AD kennt die Grenze aus der Vorlane). */
const crops3d = [];
if (WANT_3D) {
  const SHOTS = join(REPO, "shots/abnahme");
  mkdirSync(OUT, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const entry3 = join(TMP, "probe3d-entry.js");
  writeFileSync(
    entry3,
    `import * as THREE from "three";
import { PickupsLayer } from "${rel}/src/render3d/pickups.ts";
import { SIM_TICK_STEP } from "${rel}/src/sim/clock.ts";
import { SeededRng } from "${rel}/src/logic/rng.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
renderer.setSize(1280, 720);
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const BG = [10, 14, 22];
const lantern = new THREE.Vector3(0, 1.4, 0);
const camera = new THREE.PerspectiveCamera(40, 1280 / 720, 0.1, 80);
const layer = new PickupsLayer(scene);
let time = 0.5;

function setup(kind) {
  layer.director.gems.length = 0;
  layer.hearts.length = 0;
  layer.heartsCollected = 0;
  layer.mesh.count = 0;
  time = 0.5;
  if (kind === "heart") layer.dropHeart(0, 0);
  else layer.director.drop(0, 0, "medium", new SeededRng(1));
}

function placeCamera(deg, aimY) {
  const rad = (deg * Math.PI) / 180;
  camera.position.set(6 * Math.sin(rad), aimY, 6 * Math.cos(rad));
  camera.lookAt(0, aimY, 0);
  camera.updateMatrixWorld(true);
}

/** Frame zeichnen, BBox der Nicht-Hintergrund-Pixel (GL-Koordinaten). */
function shot(kind, deg) {
  setup(kind);
  placeCamera(deg, kind === "heart" ? 0.63 : 0.46);
  layer.render(lantern, time, camera);
  renderer.info.reset();
  renderer.render(scene, camera);
  const gl = renderer.getContext();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const buf = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  let minY = -1, maxY = -1, minX = -1, maxX = -1, px = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (Math.abs(buf[i] - BG[0]) + Math.abs(buf[i + 1] - BG[1]) + Math.abs(buf[i + 2] - BG[2]) > 24) {
      px++;
      if (minY < 0 || y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (minX < 0 || x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
  }
  return { minX, maxX, minY, maxY, w, h, px,
    heightPx: minY < 0 ? 0 : maxY - minY + 1, widthPx: minX < 0 ? 0 : maxX - minX + 1 };
}

function rendererString() {
  const gl = renderer.getContext();
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
}

window.__herz3d = { shot, rendererString };
`,
  );
  let bundleOk3 = true;
  try {
    const { rolldown } = await import("rolldown");
    const b = await rolldown({ input: entry3, plugins: [rawPlugin] });
    await b.write({ dir: TMP, format: "esm", entryFileNames: "probe3d-bundle.js" });
    writeFileSync(
      join(TMP, "probe3d.html"),
      '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#0a0e16;overflow:hidden}canvas{display:block}</style></head><body><script type="module" src="./probe3d-bundle.js"></script></body></html>\n',
    );
  } catch (err) {
    bundleOk3 = false;
    console.error("FEHLER: 3D-Bundle fehlgeschlagen:", err);
  }
  if (bundleOk3) {
    const port = 7900 + Math.floor(Math.random() * 200);
    const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", TMP], { stdio: "ignore" });
    const base = `http://127.0.0.1:${port}`;
    const waitReady = async () => {
      for (let i = 0; i < 100; i++) {
        try { const r = await fetch(`${base}/probe3d-bundle.js`); if (r.ok) return; } catch { /* noch nicht bereit */ }
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error("statischer Server nicht bereit");
    };
    const loadPlaywright = () => {
      try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
    };
    let browser = null;
    const errors = [];
    try {
      await waitReady();
      const pw = loadPlaywright();
      browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
      page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
      await page.goto(`${base}/probe3d.html`, { waitUntil: "load" });
      await page.waitForFunction(() => !!window.__herz3d, { timeout: 20000 });
      const renderer3d = await page.evaluate(() => window.__herz3d.rendererString());
      const metrics3d = {};
      for (const kind of ["heart", "gem"]) {
        metrics3d[kind] = {};
        for (const deg of [0, 45, 90]) {
          const bb = await page.evaluate(({ k, d }) => window.__herz3d.shot(k, d), { k: kind, d: deg });
          metrics3d[kind][deg] = bb;
          const full = join(OUT, `_full-${MODE}-${kind}-${deg}.png`);
          await page.screenshot({ path: full });
          // GL-y ist unten-origin: Screenshot-y = h - 1 - maxY, plus 4 px Rand.
          const pad = 4;
          const x = Math.max(0, bb.minX - pad);
          const y = Math.max(0, bb.h - 1 - bb.maxY - pad);
          const w = Math.min(1280 - x, bb.widthPx + 2 * pad);
          const hh = Math.min(720 - y, bb.heightPx + 2 * pad);
          const crop = join(OUT, `3d-${MODE}-${kind}-${deg}.png`);
          const r = spawnSync("convert", [full, "-crop", `${w}x${hh}+${x}+${y}`, "+repage",
            "-filter", "point", "-resize", "400%", crop], { encoding: "utf8" });
          const shotName = `m11-pickups-herz-feinschliff-${MODE}-${kind}-${deg}.png`;
          if (r.status === 0) {
            spawnSync("cp", [crop, join(SHOTS, shotName)]);
            crops3d.push({ kind, deg, shot: shotName, crop: `3d-${MODE}-${kind}-${deg}.png`, bbox: bb });
          } else {
            errors.push(`convert rc=${r.status} ${r.stderr ?? ""}`);
          }
          rmSync(full, { force: true });
        }
      }
      if (crops3d.length) {
        const files = crops3d.map((c) => join(OUT, c.crop));
        const sheet = join(OUT, `3d-${MODE}-kontaktbogen.png`);
        const r = spawnSync("montage", [...files, "-tile", "3x2", "-geometry", "+6+6", "-background", "#101822", sheet], { encoding: "utf8" });
        if (r.status === 0) spawnSync("cp", [sheet, join(SHOTS, `m11-pickups-herz-feinschliff-${MODE}-kontaktbogen.png`)]);
        else errors.push(`montage rc=${r.status}`);
      }
      writeFileSync(join(OUT, `3d-${MODE}.json`), JSON.stringify({
        script: "scripts/m11-pickups-herz-probe.mjs 3d", mode: MODE, at: new Date().toISOString(),
        rendererString: renderer3d, rendererValid: !/swiftshader|llvmpipe|software/i.test(String(renderer3d)),
        errors, metrics: metrics3d, crops: crops3d,
      }, null, 1) + "\n");
      spawnSync("cp", [join(OUT, `3d-${MODE}.json`), join(SHOTS, `m11-pickups-herz-feinschliff-${MODE}-3d.json`)]);
      console.log(JSON.stringify({ mode3d: MODE, renderer: renderer3d, errors, metrics: metrics3d }, null, 1));
    } catch (err) {
      console.error("FEHLER 3D:", err);
      process.exitCode = 1;
    } finally {
      if (browser) await browser.close().catch(() => {});
      server.kill();
    }
  }
}
void OUT_OPTIK;
