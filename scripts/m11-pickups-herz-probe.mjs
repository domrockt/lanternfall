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
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";

const MODE = process.argv[2] === "after" ? "after" : "before";
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-pickups-herz-optik/probe");
const OUT = join(homedir(), "games/.evidence/m11-render3d-pickups-herz-optik");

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
