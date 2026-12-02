#!/usr/bin/env node
// m11-sheet-hardalpha.mjs — Lane m11-assets-gegner-sheet-hardalpha.
//
// Wurzel der weichen Gegner-Raender: der Renderer-Sampler ist hart (Nearest,
// keine Mipmaps), aber der SHEET-QUELLSTAND ist es nicht — die Atlanten der 8
// SHEET_CLASSES-Typen tragen 3,4-4,0 % halbtransparente Texel (RGB dabei nur
// ~92 % der Vollfarbe => dunkle Saeume). Dieses Werkzeug misst den Ist-Stand
// (K1) und rechnet ihn auf Binaer-Alpha + max. 8 Toene je Zelle um (K2).
//
//   node scripts/m11-sheet-hardalpha.mjs --measure --tag vorher
//   node scripts/m11-sheet-hardalpha.mjs --apply            (Dry-Run, kein Schreibzugriff)
//   node scripts/m11-sheet-hardalpha.mjs --apply --write    (schreibt public/v2/enemies/<typ>/atlas.png)
//   node scripts/m11-sheet-hardalpha.mjs --measure --tag nachher
//   node scripts/m11-sheet-hardalpha.mjs --ingame           (Renderer-Probe, K3)
//
// Akzeptanzgrenzen (docs/lanes/m11-assets-gegner-sheet-hardalpha.md, VOR der
// Messung festgeschrieben):
//   * 0 Texel mit 0 < a < 255 in allen 8 Zellrastern
//   * <= 8 distinkte Toene je Zelle (unter den opaken Texeln)
//   * Zellraster (cellPx/cols/rows aus sheet.json) und Bildmasse bitgleich
//   * deterministisch: 2. Lauf bitgleich (sha256)
//
// KEIN flock: reine Pixel-Arbeit, keine FPS-/Echtzeitmessung.
//
// Exitcode: 0 = Soll erfuellt, 2 = Soll verletzt (Zahlen im JSON).
import {
  cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { execSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { deflateSync, inflateSync } from "node:zlib";

export const LANE = "m11-assets-gegner-sheet-hardalpha";
export const CELL = 96;
export const ALPHA_CUT = 128; // a >= 128 -> 255, sonst 0 (Shader: a > 127)
export const MAX_TONES = 8;
export const TYPES = [
  "banshee", "skeleton", "scarecrow", "bogzombie",
  "cultist", "harpy", "imp", "golem",
];

const REPO = resolve(new URL("..", import.meta.url).pathname);
const SHEETS = "public/v2/enemies";
const EVIDENCE = resolve(homedir(), "games/.evidence", LANE);
const EVIDENCE_KONTUR = resolve(homedir(), "games/.evidence", "m11-assets-gegner-kontur-speckle");
const TMP = resolve(homedir(), "tmp", LANE);


// ---------------------------------------------------------------------------
// PNG (8-bit RGB/RGBA, non-interlaced) — selbst enthalten, damit der
// Umrechner nicht von Fremd-Werkzeugen abhaengt (Test importiert diese Datei).
// ---------------------------------------------------------------------------
export function decodePng(buf) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!buf.subarray(0, 8).equals(sig)) throw new Error("Kein PNG");
  let off = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    off += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`PNG nicht unterstuetzt: depth=${bitDepth} color=${colorType} interlace=${interlace}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(width * height * 4);
  const prev = Buffer.alloc(stride);
  const cur = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    raw.copy(cur, 0, y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = cur[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 0xff;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const s = x * bpp;
      out[o] = cur[s];
      out[o + 1] = cur[s + 1];
      out[o + 2] = cur[s + 2];
      out[o + 3] = bpp === 4 ? cur[s + 3] : 255;
    }
    cur.copy(prev);
  }
  return { width, height, rgba: out };
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export function encodePngRgba(w, h, rgba) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Sheets / Messung
// ---------------------------------------------------------------------------
export function sheetPath(type, tag = "") {
  const p = join(REPO, SHEETS, type, "atlas.png");
  return tag ? p : p;
}

export function readSheet(type) {
  const dir = join(REPO, SHEETS, type);
  const meta = JSON.parse(readFileSync(join(dir, "sheet.json"), "utf8"));
  return {
    dir,
    meta,
    cell: meta.cellPx ?? CELL,
    cols: meta.cols ?? 4,
    rows: meta.rows ?? 4,
    worldHeightM: meta.worldHeightM ?? 1,
  };
}

export function loadSheet(type) {
  const s = readSheet(type);
  const buf = readFileSync(join(s.dir, "atlas.png"));
  const img = decodePng(buf);
  return { ...s, buf, img, sha256: createHash("sha256").update(buf).digest("hex") };
}

export function luma(r, g, b) { return 0.299 * r + 0.587 * g + 0.114 * b; }

/** Distinkte Farben einer Zelle unter den opaken Texeln (a >= 128). */
export function cellColors(rgba, width, ox, oy, cell) {
  const set = new Set();
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      const o = ((oy + y) * width + ox + x) * 4;
      if (rgba[o + 3] < ALPHA_CUT) continue;
      set.add((rgba[o] << 16) | (rgba[o + 1] << 8) | rgba[o + 2]);
    }
  }
  return set;
}

/**
 * Alpha-BBox einer Zelle mit Schwelle (byte > th) — gleiche Definition wie
 * measureCellContent() in src/render3d/billboards.ts (dort th=127).
 */
export function cellBox(rgba, width, ox, oy, cell, th = 127) {
  let top = -1, bottom = -1, left = cell, right = -1, count = 0;
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      if (rgba[((oy + y) * width + ox + x) * 4 + 3] > th) {
        count++;
        if (top < 0) top = y;
        bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }
  return {
    count,
    top, bottom, left, right,
    fill: top < 0 ? 0 : (bottom - top + 1) / cell,
    bottomPadFrac: top < 0 ? 0 : (cell - 1 - bottom) / cell,
  };
}

/**
 * Ent-Premultiply-Gegenprobe je Zelle: fuer jeden Teil-Alpha-Texel wird die
 * ent-premultiplizierte Farbe (rgb*255/a) mit dem naechsten VOLL opaken
 * Nachbarn (Radius <= 4) verglichen. Verhaeltnis 1.0 = RGB ist bereits die
 * Vollfarbe (Straight-Alpha, keine Verdunkelung); ~0.92 = 8 % dunkler, also
 * ein Saeum, den die Binarisierung sonst mitquantisieren wuerde.
 */
function premultiplyProbe(rgba, width, ox, oy, cell) {
  const ratios = [];
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      const o = ((oy + y) * width + ox + x) * 4;
      const a = rgba[o + 3];
      if (a === 0 || a === 255) continue;
      let ref = null;
      for (let r = 1; r <= 4 && !ref; r++) {
        for (let dy = -r; dy <= r && !ref; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= cell || ny >= cell) continue;
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const no = ((oy + ny) * width + ox + nx) * 4;
            if (rgba[no + 3] === 255) { ref = [rgba[no], rgba[no + 1], rgba[no + 2]]; break; }
          }
        }
      }
      if (!ref) continue;
      const f = 255 / a;
      const mine = luma(rgba[o] * f, rgba[o + 1] * f, rgba[o + 2] * f);
      const theirs = luma(ref[0], ref[1], ref[2]);
      if (theirs > 8) ratios.push(mine / theirs);
    }
  }
  return ratios;
}

/**
 * Vollstaendige Messung eines Atlanten. Definitionen (stehen so im JSON):
 *  partial      = Texel mit 0 < a < 255 (weiche Kante, im Renderer sichtbarer Saeum)
 *  midFrom128   = Texel mit 128 <= a < 255 ("fast deckend", auffaellig fuer Bilinear)
 *  lowAlpha     = Texel mit 0 < a < 128 (wird bei a>=128 -> 255 verworfen)
 *  luma200      = Texel mit 0.299r+0.587g+0.114b >= 200 (unter allen Texeln mit a > 0)
 *  premultRatio = mean((r+g+b) / (3*a)) fuer 0<a<255; 1.0 = Vollfarbe,
 *                 ~0.92 = wie belegt (RGB ist NICHT premultipliziert, nur 8 % dunkler)
 *  colors/cell  = distinkte RGB unter a >= 128
 *  fill127      = Alpha-BBox-Hoehe / Zelle bei Schwelle >127 (Renderer-Schwelle)
 *  contourKeep  = opake Texel / (opake + verlorene 1-px-Fransen) — wie viel der
 *                 Silhouette die Binarisierung behaelt
 */
export function measureAtlas(rgba, width, height, cell, cols, rows) {
  let texels = 0, partial = 0, midFrom128 = 0, lowAlpha = 0, opaque = 0;
  let luma200 = 0, luma200Opaque = 0;
  const premRatios = [];
  const cells = [];
  const histogram = new Map();
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const ox = cx * cell, oy = cy * cell;
      const colors = cellColors(rgba, width, ox, oy, cell);
      const box127 = cellBox(rgba, width, ox, oy, cell, 127);
      const box8 = cellBox(rgba, width, ox, oy, cell, 8);
      premRatios.push(...premultiplyProbe(rgba, width, ox, oy, cell));
      let cellOpaque = 0, cellPartial = 0, cellLow = 0;
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const o = ((oy + y) * width + ox + x) * 4;
          const r = rgba[o], g = rgba[o + 1], b = rgba[o + 2], a = rgba[o + 3];
          texels++;
          if (a === 0) continue;
          if (luma(r, g, b) >= 200) luma200++;
          if (a === 255) {
            opaque++; cellOpaque++;
            const k = (r << 16) | (g << 8) | b;
            histogram.set(k, (histogram.get(k) ?? 0) + 1);
          } else {
            partial++; cellPartial++;
            if (a >= ALPHA_CUT) midFrom128++; else { lowAlpha++; cellLow++; }
          }
          if (a >= ALPHA_CUT && luma(r, g, b) >= 200) luma200Opaque++;
        }
      }
      // 1-px-Fransen: Teil-Alpha (<128) mit 8-Nachbar, der opak wird.
      let fringe = 0;
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const o = ((oy + y) * width + ox + x) * 4;
          const a = rgba[o + 3];
          if (a === 0 || a >= ALPHA_CUT) continue;
          let touch = false;
          for (let dy = -1; dy <= 1 && !touch; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx, ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= cell || ny >= cell) continue;
              if (rgba[((oy + ny) * width + ox + nx) * 4 + 3] >= ALPHA_CUT) { touch = true; break; }
            }
          }
          if (touch) fringe++;
        }
      }
      cells.push({
        cx, cy,
        opaquePx: cellOpaque,
        partialPx: cellPartial,
        lowAlphaPx: cellLow,
        colors: colors.size,
        fill127: round(box127.fill),
        fill8: round(box8.fill),
        contourKeep: box127.count + fringe === 0 ? 1 : round(box127.count / (box127.count + fringe)),
        fringePx: fringe,
      });
    }
  }
  const cellFills = cells.map((c) => c.fill127);
  const typeFill = Math.max(0, ...cellFills);
  const weighted = cells.reduce((s, c) => s + c.fill127, 0) / Math.max(1, cells.length);
  return {
    width, height, cell, cols, rows,
    texels,
    partial: { count: partial, share: round(partial / texels), shareOfVisible: round(partial / Math.max(1, partial + opaque)) },
    midFrom128: { count: midFrom128, share: round(midFrom128 / texels) },
    lowAlpha: { count: lowAlpha, share: round(lowAlpha / texels) },
    opaque: { count: opaque, share: round(opaque / texels) },
    luma200: { count: luma200, share: round(luma200 / Math.max(1, partial + opaque)) },
    luma200Opaque: { count: luma200Opaque },
    premultiply: {
      meanRatioToNearestOpaque: premRatios.length ? round(premRatios.reduce((s, v) => s + v, 0) / premRatios.length) : null,
      p10: premRatios.length ? round(quantile(premRatios, 0.1)) : null,
      p90: premRatios.length ? round(quantile(premRatios, 0.9)) : null,
      shareDarkerThan85pct: premRatios.length ? round(premRatios.filter((v) => v < 0.85).length / premRatios.length) : null,
      samples: premRatios.length,
    },
    colorsPerCell: {
      max: Math.max(0, ...cells.map((c) => c.colors)),
      mean: round(cells.reduce((s, c) => s + c.colors, 0) / Math.max(1, cells.length)),
      min: Math.min(...cells.map((c) => c.colors)),
      total: histogram.size,
    },
    contour: {
      cellMinKeep: Math.min(...cells.map((c) => c.contourKeep)),
      fringePx: cells.reduce((s, c) => s + c.fringePx, 0),
    },
    fill: { type: round(typeFill), meanCell: round(weighted) },
    cells,
  };
}

function round(v, d = 4) { const f = 10 ** d; return Math.round(v * f) / f; }
function quantile(arr, q) {
  const a = arr.slice().sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.max(0, Math.floor(q * (a.length - 1))))];
}

// ---------------------------------------------------------------------------
// Umrechnung: Ent-Premultiply -> Binaer-Alpha -> max. 8 Toene je Zelle
// ---------------------------------------------------------------------------
/**
 * Palette je TYP (nicht je Zelle) — max. 8 Toene fuer alle 16 Zellen eines Sheets.
 *
 * Warum (AD-R1 3/5, Belege in docs/lanes/m11-assets-gegner-sheet-hardalpha.md):
 * eine Palette NACH PIXELZAHL je Zelle verliert kleine, identitaetsgebende
 * Flaechen (Golem-Moos und Gruh-Augen 386-717 -> 0 Texel) und zieht die
 * dunkelsten Toene hoch (Bogzombie Luma-Spanne p5-p95 134 -> 109). Zusaetzlich
 * sprang die Palette zwischen Zellen (Farbwechsel im Lauf).
 *
 * Verfahren (deterministisch, keine Handwerte):
 *  - Kandidaten = alle VOLL opaken Farben (a = 255) des ganzen Sheets.
 *  - Gewicht = sqrt(Texelzahl): grosse Haut-/Stoffflaechen dominieren die
 *    Zentrensuche nicht mehr, Akzentfarben ueberleben.
 *  - Init = gewichteter Mittelwert, dann Farthest-Point (max dist^2 * Gewicht),
 *    danach 8 Lloyd-Iterationen. Gleichstand -> kleinster Kandidatenindex.
 *  - Zwei ANKER: dunkelster Ton = reale Farbe am gewichteten Luma-Quantil p3,
 *    hellster = p97; sie ersetzen das jeweils naechstliegende Zentrum. Das
 *    stellt die Spanne wieder her, ohne eine Farbe zu erfinden.
 */
export function buildTypePalette(hist, maxTones = MAX_TONES) {
  const raw = [...hist.entries()]
    .map(([k, n]) => ({ r: (k >> 16) & 255, g: (k >> 8) & 255, b: k & 255, n }))
    .sort((a, b) => (a.r - b.r) || (a.g - b.g) || (a.b - b.b));
  if (raw.length === 0) return [];
  // Stabilitaetsregel fuer die Idempotenz: hat das Sheet schon <= maxTones
  // Farben (z. B. nach dem ersten Lauf), ist es seine eigene Palette — sonst
  // wuerden Anker/Zentren das Ergebnis beim zweiten Lauf verschieben.
  if (raw.length <= maxTones) return raw.map((it) => [it.r, it.g, it.b]);
  // Bin-Aggregation (5 bit je Kanal) gegen Farb-Fragmentierung: durch das
  // Resampling sind 2000 fast gleiche Farben mit je ~20 Texeln vorhanden, eine
  // grosse Flaeche hat aber ~4000 Texel in EINEM Hue. Ohne Bins gewinnt immer
  // die Extremfarbe statt der Flaeche (AD-R1: Golem-Moos 9,9 % der Figur, aber
  // 0 Texel in der Ausgabe).
  const bins = new Map();
  for (const it of raw) {
    const key = ((it.r >> 3) << 10) | ((it.g >> 3) << 5) | (it.b >> 3);
    const e = bins.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
    e.r += it.r * it.n; e.g += it.g * it.n; e.b += it.b * it.n; e.n += it.n;
    bins.set(key, e);
  }
  const items = [...bins.values()]
    .map((e) => ({ r: Math.round(e.r / e.n), g: Math.round(e.g / e.n), b: Math.round(e.b / e.n), n: e.n, w: Math.sqrt(e.n) }))
    .sort((a, b) => (a.r - b.r) || (a.g - b.g) || (a.b - b.b));
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const wsum = items.reduce((s, it) => s + it.w, 0);
  let centers = [[
    Math.round(items.reduce((s, it) => s + it.r * it.w, 0) / wsum),
    Math.round(items.reduce((s, it) => s + it.g * it.w, 0) / wsum),
    Math.round(items.reduce((s, it) => s + it.b * it.w, 0) / wsum),
  ]];
  while (centers.length < maxTones) {
    let best = -1, bestScore = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      let near = Infinity;
      for (const c of centers) { const d = d2([it.r, it.g, it.b], c); if (d < near) near = d; }
      const score = near * it.w;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    if (best < 0 || bestScore <= 0) break;
    centers.push([items[best].r, items[best].g, items[best].b]);
  }
  for (let iter = 0; iter < 8; iter++) {
    const acc = centers.map(() => ({ r: 0, g: 0, b: 0, w: 0 }));
    for (const it of items) {
      let bi = 0, bd = Infinity;
      for (let c = 0; c < centers.length; c++) {
        const d = d2([it.r, it.g, it.b], centers[c]);
        if (d < bd) { bd = d; bi = c; }
      }
      acc[bi].r += it.r * it.w; acc[bi].g += it.g * it.w; acc[bi].b += it.b * it.w; acc[bi].w += it.w;
    }
    centers = centers.map((c, i) => (acc[i].w > 0
      ? [Math.round(acc[i].r / acc[i].w), Math.round(acc[i].g / acc[i].w), Math.round(acc[i].b / acc[i].w)]
      : c));
  }
  // Anker p3 / p97 (gewichtete Luma-Quantile, reale Farben).
  const byLuma = items.slice().sort((a, b) => (luma(a.r, a.g, a.b) - luma(b.r, b.g, b.b)) || (a.r - b.r));
  const wtot = byLuma.reduce((s, it) => s + it.n, 0);
  const atQuantile = (q) => {
    let accW = 0;
    for (const it of byLuma) { accW += it.n; if (accW >= wtot * q) return [it.r, it.g, it.b]; }
    return [byLuma[byLuma.length - 1].r, byLuma[byLuma.length - 1].g, byLuma[byLuma.length - 1].b];
  };
  const anchors = [atQuantile(0.03), atQuantile(0.97)];
  for (const a of anchors) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < centers.length; i++) { const d = d2(centers[i], a); if (d < bd) { bd = d; bi = i; } }
    centers[bi] = a;
  }
  // Dedupe (deterministisch, Reihenfolge erhalten).
  const seen = new Set();
  const palette = [];
  for (const c of centers) {
    const k = (c[0] << 16) | (c[1] << 8) | c[2];
    if (seen.has(k)) continue;
    seen.add(k);
    palette.push(c);
  }
  return palette;
}

/** HSV-Farbe eines RGB-Tons: [hue 0..360, sat 0..1, val 0..1]. */
function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) {
    if (mx === r) h = 60 * (((g - b) / d) % 6);
    else if (mx === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return [h, mx === 0 ? 0 : d / mx, mx / 255];
}

/**
 * Chroma-Abdeckung (AD-R1 Punkt 1: "1-2 Slots fuer Minderheits-Farbtoene
 * reservieren"). Nach der k-Means-Palette wird je signifikanter Farbton-Gruppe
 * (>= 5 % der opaken Texel mit Saettigung >= 0,22; Parameter minShare) geprueft,
 * ob die Palette einen Ton in diesem Farbton-Bereich hat. Fehlt er, ersetzt der
 * Ton aus dieser Gruppe den am wenigsten benutzten Palettenton (Anker
 * dunkel/hell bleiben).
 * Damit ueberlebt Golem-Moos (9,9 % der Figur) ohne Handwert.
 */
export function ensureChromaCoverage(palette, hist, opaqueTotal, minShare = 0.05) {
  if (palette.length < 3) return palette;
  const groups = new Map(); // Sektor (30°) -> {n, r,g,b (gewichtet)}
  let total = 0;
  for (const [k, n] of hist) {
    const r = (k >> 16) & 255, g = (k >> 8) & 255, b = k & 255;
    const [h, sat] = hsv(r, g, b);
    if (sat < 0.22) continue; // fast neutral (Grau/Weiss/Schwarz) bildet keine Gruppe
    total += n;
    const sec = Math.floor(h / 30) % 12;
    const e = groups.get(sec) ?? { r: 0, g: 0, b: 0, n: 0, sr: 0, sg: 0, sb: 0, sat: 0 };
    e.r += r * n; e.g += g * n; e.b += b * n; e.n += n;
    // Repraesentant der Gruppe = gesaettigtster Ton (nicht der Mittelwert:
    // der Mittelwert einer Moos-Gruppe ist ausgewaschenes Olive).
    if (sat > e.sat) { e.sat = sat; e.sr = r; e.sg = g; e.sb = b; }
    groups.set(sec, e);
  }
  if (total === 0) return palette;
  const use = new Array(palette.length).fill(0);
  for (const [k, n] of hist) use[nearestTone(palette, (k >> 16) & 255, (k >> 8) & 255, k & 255)] += n;
  const byLuma = palette.map((c, i) => ({ i, l: luma(c[0], c[1], c[2]) })).sort((a, b) => a.l - b.l);
  const protect = new Set([byLuma[0].i, byLuma[byLuma.length - 1].i]);
  // Deckung: Farbton im selben Sektor (±25°) und mindestens 80 % der
  // Saettigung der Gruppe (hoechstens 0,35). Ein ausgewaschenes Olive
  // (#abab78, Hue 60, sat 0,30) deckt eine Moos-Gruppe (Hue 90) damit NICHT
  // ab — genau daran ist Golem-Moos in AD-R1 gestorben.
  const covered = (sec, groupSat) => palette.some((c) => {
    const [h, sat] = hsv(c[0], c[1], c[2]);
    if (sat < Math.min(0.35, groupSat * 0.8)) return false;
    const d = Math.abs(h - (sec * 30 + 15));
    return Math.min(d, 360 - d) <= 25;
  });
  const basis = opaqueTotal > 0 ? opaqueTotal : total;
  const sectors = [...groups.entries()]
    .filter(([, e]) => e.n / basis >= minShare)
    .sort((a, b) => b[1].n - a[1].n);
  for (const [sec, e] of sectors) {
    const gr = e.sat >= 0.30 ? e.sr : Math.round(e.r / e.n);
    const gg = e.sat >= 0.30 ? e.sg : Math.round(e.g / e.n);
    const gb = e.sat >= 0.30 ? e.sb : Math.round(e.b / e.n);
    if (covered(sec, hsv(gr, gg, gb)[1])) continue;
    let slot = -1, worst = Infinity;
    for (let i = 0; i < palette.length; i++) {
      if (protect.has(i)) continue;
      if (use[i] < worst) { worst = use[i]; slot = i; }
    }
    if (slot < 0) return palette;
    palette = palette.slice();
    palette[slot] = [Math.round(gr), Math.round(gg), Math.round(gb)];
    use[slot] = e.n;
  }
  return palette;
}

function nearestTone(palette, r, g, b) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const p = palette[i];
    const d = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** Luma des naechsten voll opaken Texels (Radius <= 4) oder null. */
function nearestOpaqueLuma(rgba, width, ox, oy, cell, x, y) {
  for (let r = 1; r <= 4; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= cell || ny >= cell) continue;
        const no = ((oy + ny) * width + ox + nx) * 4;
        if (rgba[no + 3] === 255) return luma(rgba[no], rgba[no + 1], rgba[no + 2]);
      }
    }
  }
  return null;
}

/** Chroma eines Tons wie in der Probe: (max-min)/255. */
export function toneChroma(c) {
  return (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])) / 255;
}
export const NEUTRAL_CHROMA_MAX = 0.25;

/**
 * Lichtkanten-Ton: hellster Palettenton mit Chroma < 0.25 (neutral).
 * Vorlane nahm den global hellsten Ton — beim Golem das Moosgruen #b2d481
 * (Chroma 0,325) -> gruener 1-px-Halo. Kein neutraler Ton vorhanden:
 * Fallback auf den hellsten Ton (dann greift die Test-Grenze und meldet es).
 */
export function neutralLightTone(palette) {
  let best = null, bl = -1;
  for (const c of palette) {
    if (toneChroma(c) >= NEUTRAL_CHROMA_MAX) continue;
    const l = luma(c[0], c[1], c[2]);
    if (l > bl + 1e-9) { best = c; bl = l; }
  }
  if (!best) {
    for (const c of palette) {
      const l = luma(c[0], c[1], c[2]);
      if (l > bl) { best = c; bl = l; }
    }
  }
  return best;
}

/**
 * 1-px-Kontur-Pass (AD-R1: dunkle Randtexte Cultist 53 % -> 9 %, Bogzombie
 * 63 % -> 23 %). Rein geometrisch und deterministisch, aus GAME.md ("Dunkle
 * Gegner: 1-px-Lichtkante oben-links").
 *
 * AD-R2-Folge (Lane m11-assets-gegner-kontur-speckle):
 *  - Lichtkante = hellster NEUTRALER Ton (neutralLightTone), nicht global hellster.
 *  - Richtung/Aussenkante: die Lichtkante sitzt nur dort, wo im 5x5-Fenster
 *    der obere-linke Quadrant mehr leere Nachbarn hat als der untere-rechte
 *    (Flaechennormale zeigt nach oben-links). Damit fallen Innenkanten
 *    (Banshee-Armunterseite: leer unten-links, Arm oben-rechts) weg, und
 *    Treppenstufen haengen zusammen (isolierte Lichtkanten 6-8 % -> <1 %).
 *  - Dunkle Kante spiegelbildlich (DR-Quadrant ueberlegen).
 * Treffer auf beiden Seiten (Ecke): Licht gewinnt — zieht die Stufe durch.
 * Kein Zusatzton, keine Doppelpixel, Silhouette unveraendert (Alpha bleibt).
 */
function contourPass(px, cell, palette) {
  if (palette.length < 2) return;
  let di = 0;
  for (let i = 1; i < palette.length; i++) {
    if (luma(...palette[i]) < luma(...palette[di])) di = i;
  }
  const dark = palette[di], light = neutralLightTone(palette);
  // Hellster Ton ueberhaupt; ist er NICHT neutral (Golem-Moos), darf er auf
  // der Silhouette nicht stehen bleiben -> Halo-Rest (AD: "Halo-Inseln 0").
  let bi = 0;
  for (let i = 1; i < palette.length; i++) {
    if (luma(...palette[i]) > luma(...palette[bi])) bi = i;
  }
  const bright = palette[bi];
  const brightNonNeutral = toneChroma(bright) >= NEUTRAL_CHROMA_MAX;
  const R = 2;
  const src = Buffer.from(px);
  const empty = (x, y) => x < 0 || y < 0 || x >= cell || y >= cell || src[(y * cell + x) * 4 + 3] === 0;
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      const p = (y * cell + x) * 4;
      if (src[p + 3] !== 255) continue;
      const l = empty(x - 1, y), u = empty(x, y - 1);
      const r = empty(x + 1, y), d = empty(x, y + 1);
      if (!l && !u && !r && !d) continue; // kein Randtexel
      let ul = 0, dr = 0;
      for (let dy = -R; dy <= 0; dy++) {
        for (let dx = -R; dx <= 0; dx++) {
          if (!dx && !dy) continue;
          if (empty(x + dx, y + dy)) ul++;
        }
      }
      for (let dy = 0; dy <= R; dy++) {
        for (let dx = 0; dx <= R; dx++) {
          if (!dx && !dy) continue;
          if (empty(x + dx, y + dy)) dr++;
        }
      }
      const lit = (l || u) && ul > dr;
      const shadow = (r || d) && dr > ul;
      if (!lit && !shadow) {
        // Halo-Rest: Randtexel traegt noch den hellen NICHT-neutralen Ton
        // (Golem-Moos) -> neutralen Konturton setzen, Richtung per Quadrant.
        if (brightNonNeutral && src[p] === bright[0] && src[p + 1] === bright[1] && src[p + 2] === bright[2]) {
          const t = ul >= dr ? light : dark;
          px[p] = t[0]; px[p + 1] = t[1]; px[p + 2] = t[2];
        }
        continue;
      }
      const t = lit ? light : dark;
      px[p] = t[0]; px[p + 1] = t[1]; px[p + 2] = t[2];
    }
  }
}

/**
 * Speckle-Cleanup (K2, AD-R2 Punkt c): 2x2-Mehrheitsfilter NUR im
 * Flaecheninneren und NUR fuer echte Speckle-Texel.
 *
 * Erste Fassung (unbeschraenkter 2x2-Mehrheitsfilter) hat die Mikro-
 * Schattierung weggeglaettet: Skeleton-Albedo-Median 216 -> 255 (gemessen,
 * verworfen). Deshalb greift der Filter nur bei einem Texel, dessen 8
 * Nachbarn ALLE > 90 Manhattan-Farbabstand haben (= die AD-Metrik "isolierte
 * Farbinsel") UND das in einem voll-opaken Innen-2x2-Block mit 3:1-Mehrheit
 * liegt. Dann bekommt es den Mehrheitston. Alpha wird nie veraendert, kein
 * neuer Ton; Passes bis zum Fixpunkt (max. 256) -> deterministisch/idempotent.
 */
function specklePass(px, cell) {
  const opaque = (x, y) => x >= 0 && y >= 0 && x < cell && y < cell && px[(y * cell + x) * 4 + 3] === 255;
  const interior = (x, y) => opaque(x, y) && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1);
  const inner = new Uint8Array(cell * cell);
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) inner[y * cell + x] = interior(x, y) ? 1 : 0;
  }
  const BLOCKS = [[0, 0], [-1, 0], [0, -1], [-1, -1]];
  for (let pass = 0; pass < 256; pass++) {
    const src = Buffer.from(px);
    const key = (p) => (src[p] << 16) | (src[p + 1] << 8) | src[p + 2];
    let changed = 0;
    for (let y = 1; y < cell - 1; y++) {
      for (let x = 1; x < cell - 1; x++) {
        if (!inner[y * cell + x]) continue;
        const p = (y * cell + x) * 4;
        const own = key(p);
        const r0 = src[p], g0 = src[p + 1], b0 = src[p + 2];
        let island = true;
        for (let dy = -1; dy <= 1 && island; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const q = ((y + dy) * cell + x + dx) * 4;
            const d = Math.abs(r0 - src[q]) + Math.abs(g0 - src[q + 1]) + Math.abs(b0 - src[q + 2]);
            if (d <= 90) { island = false; break; }
          }
        }
        if (!island) continue;
        // 2x2-Mehrheit (3:1) in einem voll-opaken Innenblock um (x,y).
        let maj = -1;
        for (const [bx, by] of BLOCKS) {
          const ox = x + bx, oy = y + by;
          if (ox < 0 || oy < 0 || ox >= cell - 1 || oy >= cell - 1) continue;
          if (!inner[oy * cell + ox] || !inner[oy * cell + ox + 1]
            || !inner[(oy + 1) * cell + ox] || !inner[(oy + 1) * cell + ox + 1]) continue;
          const ks = [
            key((oy * cell + ox) * 4), key((oy * cell + ox + 1) * 4),
            key(((oy + 1) * cell + ox) * 4), key(((oy + 1) * cell + ox + 1) * 4),
          ];
          const counts = new Map();
          for (const k of ks) counts.set(k, (counts.get(k) ?? 0) + 1);
          for (const [k, n] of counts) if (n >= 3 && k !== own) { maj = k; break; }
          if (maj >= 0) break;
        }
        if (maj < 0) {
          // Fallback fuer Inseln ohne 3:1-2x2: Mehrheit unter den 8 Nachbarn
          // (>= 3 gleiche). Nur echte Inseln (alle 8 > 90) erreichen diesen
          // Zweig, Schattierung/Textur bleibt unberuehrt.
          const counts = new Map();
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (!dx && !dy) continue;
              const q = ((y + dy) * cell + x + dx) * 4;
              if (src[q + 3] !== 255) continue; // nur opake Nachbarn zaehlen
              const k = key(q);
              counts.set(k, (counts.get(k) ?? 0) + 1);
            }
          }
          let mc = 0;
          for (const [k, n] of counts) if (n > mc && k !== own) { maj = k; mc = n; }
          if (mc < 3) maj = -1;
        }
        if (maj < 0) continue;
        px[p] = (maj >> 16) & 255; px[p + 1] = (maj >> 8) & 255; px[p + 2] = maj & 255;
        changed++;
      }
    }
    if (changed === 0) return pass;
  }
  return 256;
}

/**
 * Eine Zelle umrechnen (mit der Palette des TYPS).
 *  1. Farbe: bei a = 255 roh. Bei Teil-Alpha normalerweise Ent-Premultiply
 *     (rgb * 255/a, geklemmt) — ABER nur, wenn die rohe Farbe nicht deutlich
 *     dunkler als der naechste opake Nachbar ist (< 0,85x Luma): sonst ist sie
 *     eine ECHTE dunkle Kante (K1-Messung) und wird nicht aufgehellt.
 *  2. a >= 128 -> naechster Palettenton + 255; alles darunter -> 0,0,0,0.
 *  3. 1-px-Kontur-Pass (siehe contourPass).
 */
export function hardenCell(rgba, width, ox, oy, cell, palette) {
  const out = Buffer.alloc(cell * cell * 4);
  if (!palette || palette.length === 0) return { pixels: out, palette: [], opaquePx: 0 };
  let opaqueCount = 0;
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      const o = ((oy + y) * width + ox + x) * 4;
      const a = rgba[o + 3];
      const p = (y * cell + x) * 4;
      if (a < ALPHA_CUT) continue;
      opaqueCount++;
      const r = rgba[o], g = rgba[o + 1], b = rgba[o + 2];
      let c;
      if (a === 255) {
        c = [r, g, b];
      } else {
        const ref = nearestOpaqueLuma(rgba, width, ox, oy, cell, x, y);
        const rawLuma = luma(r, g, b);
        c = ref !== null && rawLuma > 0 && rawLuma < 0.85 * ref
          ? [r, g, b]
          : [Math.min(255, Math.round(r * 255 / a)), Math.min(255, Math.round(g * 255 / a)), Math.min(255, Math.round(b * 255 / a))];
      }
      const t = palette[nearestTone(palette, c[0], c[1], c[2])];
      out[p] = t[0]; out[p + 1] = t[1]; out[p + 2] = t[2]; out[p + 3] = 255;
    }
  }
  contourPass(out, cell, palette);
  specklePass(out, cell);
  return { pixels: out, palette, opaquePx: opaqueCount };
}

/** Ganzes Sheet umrechnen (Zellraster, Reihenfolge, Masse bleiben identisch). */
export function hardenSheet(rgba, width, height, cell, cols, rows, maxTones = MAX_TONES) {
  // Palette des TYPS aus dem ganzen Sheet. Basis sind die VOLL opaken Texel;
  // hat ein Sheet kaum welche (Testzelle, extreme Kantenweichheit), fallen die
  // ent-premultiplizierten Teil-Alpha-Farben ein — sonst waere die Palette leer.
  const histFull = new Map();
  const histAll = new Map();
  let opaqueN = 0, fullN = 0;
  for (let y = 0; y < rows * cell; y++) {
    for (let x = 0; x < cols * cell; x++) {
      const o = (y * width + x) * 4;
      const a = rgba[o + 3];
      if (a < ALPHA_CUT) continue;
      opaqueN++;
      const k = (rgba[o] << 16) | (rgba[o + 1] << 8) | rgba[o + 2];
      if (a === 255) {
        fullN++;
        histFull.set(k, (histFull.get(k) ?? 0) + 1);
      } else {
        const f = 255 / a;
        const kr = (Math.min(255, Math.round(rgba[o] * f)) << 16)
          | (Math.min(255, Math.round(rgba[o + 1] * f)) << 8)
          | Math.min(255, Math.round(rgba[o + 2] * f));
        histAll.set(kr, (histAll.get(kr) ?? 0) + 1);
      }
    }
  }
  const useFull = fullN >= opaqueN * 0.25 && histFull.size >= 2;
  const hist = useFull ? histFull : histAll;
  // Idempotenz: sind es schon <= maxTones Farben (Ergebnis eines Laufs), wird
  // die Palette unveraendert uebernommen — kein Chroma-Eingriff mehr.
  const palette = hist.size <= maxTones
    ? [...hist.keys()].sort((a, b) => ((a >> 16) & 255) - ((b >> 16) & 255)
      || ((a >> 8) & 255) - ((b >> 8) & 255) || (a & 255) - (b & 255))
      .map((k) => [(k >> 16) & 255, (k >> 8) & 255, k & 255])
    : ensureChromaCoverage(buildTypePalette(hist, maxTones), hist, opaqueN);
  const out = Buffer.alloc(width * height * 4);
  const cells = [];
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const ox = cx * cell, oy = cy * cell;
      const res = hardenCell(rgba, width, ox, oy, cell, palette);
      for (let y = 0; y < cell; y++) {
        res.pixels.copy(out, ((oy + y) * width + ox) * 4, y * cell * 4, (y + 1) * cell * 4);
      }
      cells.push({ cx, cy, palette: res.palette, opaquePx: res.opaquePx });
    }
  }
  // Spiegel-Vertrag des Shaders/Sheets: Zeile 3 ist das horizontale Spiegel-
  // bild von Zeile 1 (tests/render3d-zellframing-import.test.ts und
  // -rest-a/-rest-b pinnen das zeilenweise). Der Kontur-Pass ist NICHT
  // spiegel-symmetrisch (Licht oben-links), deshalb wird Zeile 3 nach dem
  // Haerten explizit als Spiegel von Zeile 1 geschrieben — deterministisch,
  // und die Kontur bleibt auf beiden Seiten konsistent.
  //
  // Vorbedingung (Reviewer 01.12.): nur erlaubt, wenn der INPUT das schon
  // erfuellt. Sonst wuerde der Pass fremden Zellinhalt still verwerfen.
  if (rows >= 4 && cols >= 1) {
    for (let cx = 0; cx < cols; cx++) {
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const src = ((1 * cell + y) * width + cx * cell + (cell - 1 - x)) * 4;
          const dst = ((3 * cell + y) * width + cx * cell + x) * 4;
          for (let k = 0; k < 4; k++) {
            if (rgba[src + k] !== rgba[dst + k]) {
              throw new Error(`Spiegel-Vertrag verletzt: Zelle (3,${cx}) weicht von Spiegel(1,${cx}) ab `
                + `(Texel ${x},${y}) — Sheet nicht umgerechnet.`);
            }
          }
        }
      }
    }
    for (let cx = 0; cx < cols; cx++) {
      const yFrom = 1 * cell, yTo = 3 * cell;
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const src = ((yFrom + y) * width + cx * cell + (cell - 1 - x)) * 4;
          const dst = ((yTo + y) * width + cx * cell + x) * 4;
          out[dst] = out[src]; out[dst + 1] = out[src + 1];
          out[dst + 2] = out[src + 2]; out[dst + 3] = out[src + 3];
        }
      }
    }
  }
  return { rgba: out, cells, palette };
}

// ---------------------------------------------------------------------------
// Kontaktbogen (Nearest-Vergroesserung, dunkler Grund)
// ---------------------------------------------------------------------------
const FONT = {
  A: [0b111, 0b101, 0b111, 0b101, 0b101], B: [0b110, 0b101, 0b110, 0b101, 0b110],
  C: [0b111, 0b100, 0b100, 0b100, 0b111], D: [0b110, 0b101, 0b101, 0b101, 0b110],
  E: [0b111, 0b100, 0b110, 0b100, 0b111], F: [0b111, 0b100, 0b110, 0b100, 0b100],
  G: [0b111, 0b100, 0b101, 0b101, 0b111], H: [0b101, 0b101, 0b111, 0b101, 0b101],
  I: [0b111, 0b010, 0b010, 0b010, 0b111], J: [0b001, 0b001, 0b001, 0b101, 0b111],
  K: [0b101, 0b101, 0b110, 0b101, 0b101], L: [0b100, 0b100, 0b100, 0b100, 0b111],
  M: [0b101, 0b111, 0b111, 0b101, 0b101], N: [0b110, 0b101, 0b101, 0b101, 0b101],
  O: [0b111, 0b101, 0b101, 0b101, 0b111], P: [0b111, 0b101, 0b111, 0b100, 0b100],
  Q: [0b111, 0b101, 0b101, 0b111, 0b001], R: [0b111, 0b101, 0b110, 0b101, 0b101],
  S: [0b111, 0b100, 0b111, 0b001, 0b111], T: [0b111, 0b010, 0b010, 0b010, 0b010],
  U: [0b101, 0b101, 0b101, 0b101, 0b111], V: [0b101, 0b101, 0b101, 0b101, 0b010],
  W: [0b101, 0b101, 0b111, 0b111, 0b101], X: [0b101, 0b101, 0b010, 0b101, 0b101],
  Y: [0b101, 0b101, 0b010, 0b010, 0b010], Z: [0b111, 0b001, 0b010, 0b100, 0b111],
  0: [0b111, 0b101, 0b101, 0b101, 0b111], 1: [0b010, 0b110, 0b010, 0b010, 0b111],
  2: [0b111, 0b001, 0b111, 0b100, 0b111], 3: [0b111, 0b001, 0b111, 0b001, 0b111],
  4: [0b101, 0b101, 0b111, 0b001, 0b001], 5: [0b111, 0b100, 0b111, 0b001, 0b111],
  6: [0b111, 0b100, 0b111, 0b101, 0b111], 7: [0b111, 0b001, 0b001, 0b001, 0b001],
  8: [0b111, 0b101, 0b111, 0b101, 0b111], 9: [0b111, 0b101, 0b111, 0b001, 0b111],
  "-": [0b000, 0b000, 0b111, 0b000, 0b000], " ": [0, 0, 0, 0, 0],
  ".": [0, 0, 0, 0, 0b010], ">": [0b100, 0b010, 0b001, 0b010, 0b100],
};

function drawText(buf, width, x0, y0, text, scale, color) {
  let x = x0;
  for (const ch of text.toUpperCase()) {
    const g = FONT[ch] ?? FONT[" "];
    for (let gy = 0; gy < 5; gy++) {
      for (let gx = 0; gx < 3; gx++) {
        if (!(g[gy] & (1 << (2 - gx)))) continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const px = x + gx * scale + sx, py = y0 + gy * scale + sy;
            if (px < 0 || py < 0 || px >= width) continue;
            const o = (py * width + px) * 4;
            buf[o] = color[0]; buf[o + 1] = color[1]; buf[o + 2] = color[2]; buf[o + 3] = 255;
          }
        }
      }
    }
    x += 4 * scale;
  }
}

/**
 * Grid-Kontaktbogen: jedes Tile wird nearest um `scale` vergroessert und
 * transparent auf `bg` gesetzt (kein Bilinear, keine Kantenglaettung).
 */
export function composeContact({ tiles, cols, scale, bg = [13, 13, 20], gap = 8, pad = 8, labelScale = 2 }) {
  const tileW = Math.max(...tiles.map((t) => t.w)) * scale;
  const tileH = Math.max(...tiles.map((t) => t.h)) * scale;
  const labelH = 7 * labelScale + 4;
  const rows = Math.ceil(tiles.length / cols);
  const width = pad * 2 + cols * tileW + (cols - 1) * gap;
  const height = pad * 2 + rows * (tileH + labelH) + (rows - 1) * gap;
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    out[i * 4] = bg[0]; out[i * 4 + 1] = bg[1]; out[i * 4 + 2] = bg[2]; out[i * 4 + 3] = 255;
  }
  tiles.forEach((t, i) => {
    const cx = i % cols, cy = Math.floor(i / cols);
    const x0 = pad + cx * (tileW + gap);
    const y0 = pad + cy * (tileH + labelH + gap);
    drawText(out, width, x0, y0, t.label ?? "", labelScale, [230, 230, 240]);
    const oy0 = y0 + labelH;
    for (let y = 0; y < t.h * scale; y++) {
      for (let x = 0; x < t.w * scale; x++) {
        const sx = Math.floor(x / scale), sy = Math.floor(y / scale);
        const so = (sy * t.w + sx) * 4;
        const a = t.rgba[so + 3];
        if (a === 0) continue;
        const d = ((oy0 + y) * width + x0 + x) * 4;
        if (a === 255) {
          out[d] = t.rgba[so]; out[d + 1] = t.rgba[so + 1]; out[d + 2] = t.rgba[so + 2]; out[d + 3] = 255;
        } else {
          const al = a / 255;
          out[d] = Math.round(t.rgba[so] * al + out[d] * (1 - al));
          out[d + 1] = Math.round(t.rgba[so + 1] * al + out[d + 1] * (1 - al));
          out[d + 2] = Math.round(t.rgba[so + 2] * al + out[d + 2] * (1 - al));
          out[d + 3] = 255;
        }
      }
    }
  });
  return { width, height, rgba: out };
}

/** Ausschnitt (Einzelzelle oder Region) als eigenes Bild. */
export function cropRgba(rgba, width, ox, oy, w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    rgba.copy(out, y * w * 4, ((oy + y) * width + ox) * 4, ((oy + y) * width + ox + w) * 4);
  }
  return { w, h, rgba: out };
}

// ---------------------------------------------------------------------------
// Ablauf
// ---------------------------------------------------------------------------
function args() {
  const a = process.argv.slice(2);
  const has = (f) => a.includes(`--${f}`);
  const val = (f, d) => { const i = a.indexOf(`--${f}`); return i >= 0 ? a[i + 1] : d; };
  return { measure: has("measure"), apply: has("apply"), refine: has("refine"), write: has("write"), ingame: has("ingame"), astc: has("astc"), contacts: has("contacts"),
    base: val("base", "abeb0088"), tag: val("tag", "vorher"), types: val("types", "") };
}

function ensureEvidence() { if (!existsSync(EVIDENCE)) mkdirSync(EVIDENCE, { recursive: true }); }

/** partial-Alpha-Texel je Typ: 0 = Resultat eines --apply, > 0 = Rohstand. */
function partialByType() {
  const out = {};
  for (const t of TYPES) {
    const s = loadSheet(t);
    out[t] = measureAtlas(s.img.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows).partial.count;
  }
  return out;
}

function runMeasure(tag) {
  ensureEvidence();
  // Schutz gegen ueberschriebene Belege (Reviewer-Befund): ein Lauf auf dem
  // falschen Stand wuerde die Evidenz still ersetzen — in beide Richtungen.
  const partial = partialByType();
  if (tag === "vorher") {
    const dirty = TYPES.filter((t) => partial[t] === 0);
    if (dirty.length > 0) {
      console.error(`ABBRUCH: ${dirty.length}/8 Atlanten sind schon gehaertet (${dirty.join(", ")}).`);
      console.error("Ein --measure --tag vorher darauf wuerde den VORHER-Beleg ueberschreiben.");
      console.error("Originale zurueckholen: git checkout abeb0088 -- public/v2/enemies/<typ>/atlas.png");
      return 1;
    }
  } else {
    const soft = TYPES.filter((t) => partial[t] > 0);
    if (soft.length > 0) {
      console.error(`ABBRUCH: ${soft.length}/8 Atlanten sind noch NICHT gehaertet (${soft.join(", ")}).`);
      console.error(`Ein --measure --tag ${tag} darauf wuerde einen NACHHER-Beleg mit Teil-Alpha schreiben.`);
      console.error("Erst: node scripts/m11-sheet-hardalpha.mjs --apply --write");
      return 1;
    }
  }
  const report = {
    lane: LANE, mode: "measure", tag, at: new Date().toISOString(),
    acceptance: {
      partialTexelPercentMax: 0,
      maxTonesPerCell: MAX_TONES,
      cellPx: CELL,
      note: "Grenzen VOR der Messung in docs/lanes/m11-assets-gegner-sheet-hardalpha.md festgeschrieben",
    },
    types: {},
    verdict: {},
  };
  const tiles2x = [];
  for (const type of TYPES) {
    const s = loadSheet(type);
    const m = measureAtlas(s.img.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
    const expect = { w: s.cols * s.cell, h: s.rows * s.cell };
    const rasterOk = s.img.width === expect.w && s.img.height === expect.h;
    report.types[type] = {
      sheet: { chars: s.sha256.slice(0, 12), bytes: s.buf.length, width: s.img.width, height: s.img.height },
      raster: { cellPx: s.cell, cols: s.cols, rows: s.rows, expectedW: expect.w, expectedH: expect.h, ok: rasterOk, worldHeightM: s.worldHeightM },
      ...m,
    };
    report.verdict[type] = {
      partialZero: m.partial.count === 0,
      tonesMax8: m.colorsPerCell.max <= MAX_TONES,
      rasterOk,
    };
    const p = join(EVIDENCE, `${tag}-${type}-2x.png`);
    const c = composeContact({ tiles: [{ rgba: s.img.rgba, w: s.img.width, h: s.img.height, label: `${tag} ${type}` }], cols: 1, scale: 2, gap: 0, pad: 4 });
    writeFileSync(p, encodePngRgba(c.width, c.height, c.rgba));
    tiles2x.push({ type, path: p });
    const row = report.types[type];
    console.log(
      `${type.padEnd(10)} ${row.sheet.width}x${row.sheet.height} partial=${row.partial.count} (${(row.partial.share * 100).toFixed(2)} %) ` +
      `mid>=128=${row.midFrom128.count} low<128=${row.lowAlpha.count} premult=${row.premultiply.meanRatioToNearestOpaque} ` +
      `toene/Zelle max=${row.colorsPerCell.max} mean=${row.colorsPerCell.mean} fill=${row.fill.type} bytes=${row.sheet.bytes}`,
    );
  }
  // Kombinierter Bogen: 2 Spalten, 4 Zeilen.
  const tiles = [];
  for (const type of TYPES) {
    const s = loadSheet(type);
    tiles.push({ rgba: s.img.rgba, w: s.img.width, h: s.img.height, label: type });
  }
  const sheet = composeContact({ tiles, cols: 2, scale: 2 });
  const outSheet = join(EVIDENCE, `kontakt-${tag}-2x.png`);
  writeFileSync(outSheet, encodePngRgba(sheet.width, sheet.height, sheet.rgba));
  report.contactSheet2x = outSheet;

  const ok = TYPES.every((t) => {
    const v = report.verdict[t];
    return tag === "vorher" ? v.rasterOk : (v.partialZero && v.tonesMax8 && v.rasterOk);
  });
  report.verdictAll = { ok, tag };
  const outJson = join(EVIDENCE, `${tag}-messung.json`);
  writeFileSync(outJson, JSON.stringify(report, null, 2));
  console.log(`\n${outJson}`);
  console.log(`Soll (${tag}): ${ok ? "PASS" : "FAIL"} — Kriterium ${tag === "vorher" ? "nur Raster" : "partial=0 + <=8 Toene + Raster"}`);
  return report.verdictAll.ok ? 0 : 2;
}

function runApply(write) {
  ensureEvidence();
  // Schutz der Vorher-Evidenz (Reviewer-Befund, symmetrisch zum measure-Guard):
  // auf schon gehaerteten Sheets waere before.partial == 0 und der Beleg wertlos.
  if (write) {
    const partial = partialByType();
    const done = TYPES.filter((t) => partial[t] === 0);
    if (done.length > 0) {
      console.error(`ABBRUCH: ${done.length}/8 Atlanten sind schon gehaertet (${done.join(", ")}).`);
      console.error("Ein --apply --write darauf wuerde apply-write.json mit before.partial = 0 ueberschreiben.");
      console.error("Originale zurueckholen: git checkout abeb0088 -- public/v2/enemies/<typ>/atlas.png");
      return 1;
    }
  }
  const report = { lane: LANE, mode: "apply", at: new Date().toISOString(), alphaCut: ALPHA_CUT, maxTones: MAX_TONES, write, types: {} };
  const pairTiles = [];
  for (const type of TYPES) {
    const s = loadSheet(type);
    const before = measureAtlas(s.img.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
    const t0 = Date.now();
    const hard = hardenSheet(s.img.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
    const ms = Date.now() - t0;
    // Deterministisch: zweiter Durchlauf auf demselben Input -> bitgleich.
    const again = hardenSheet(s.img.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
    const deterministic = Buffer.compare(hard.rgba, again.rgba) === 0;
    const png = encodePngRgba(s.img.width, s.img.height, hard.rgba);
    const pngAgain = encodePngRgba(s.img.width, s.img.height, again.rgba);
    const pngStable = Buffer.compare(png, pngAgain) === 0;
    const after = measureAtlas(hard.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
    // Idempotenz: konvertiere das Ergebnis nochmal -> muss bitgleich bleiben.
    const twice = hardenSheet(hard.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
    const idempotent = Buffer.compare(twice.rgba, hard.rgba) === 0;
    const sha = createHash("sha256").update(png).digest("hex");
    report.types[type] = {
      inSha: s.sha256.slice(0, 12),
      outSha12: sha.slice(0, 12),
      bytesIn: s.buf.length,
      bytesOut: png.length,
      ms,
      deterministic, pngStable, idempotent,
      alphaCutSaddle: "a === 127 -> 0 (Schwelle a >= 128; Renderer zeichnet a > 127)",
      before: {
        partial: before.partial.count, midFrom128: before.midFrom128.count, lowAlpha: before.lowAlpha.count,
        tonesMax: before.colorsPerCell.max, tonesMean: before.colorsPerCell.mean, fill: before.fill.type,
      },
      after: {
        partial: after.partial.count, tonesMax: after.colorsPerCell.max, tonesMean: after.colorsPerCell.mean,
        fill: after.fill.type, palettes: hard.cells.map((c) => c.palette.map((p) => `#${p.map((v) => v.toString(16).padStart(2, "0")).join("")}`)),
      },
      fillDeltaPct: round(((after.fill.type - before.fill.type) / Math.max(1e-9, before.fill.type)) * 100, 3),
    };
    const v = report.types[type];
    const ok = v.deterministic && v.pngStable && v.idempotent && after.partial.count === 0 && after.colorsPerCell.max <= MAX_TONES;
    v.ok = ok;
    // Belege: 2x-Bogen je Typ (nachher) und 4x-Paar (vorher | nachher, dir0/frame0).
    const prev = composeContact({ tiles: [{ rgba: hard.rgba, w: s.img.width, h: s.img.height, label: `after ${type}` }], cols: 1, scale: 2, gap: 0, pad: 4 });
    writeFileSync(join(EVIDENCE, `nachher-${type}-2x.png`), encodePngRgba(prev.width, prev.height, prev.rgba));
    const cellBefore = cropRgba(s.img.rgba, s.img.width, 0, 0, s.cell, s.cell);
    const cellAfter = cropRgba(hard.rgba, s.img.width, 0, 0, s.cell, s.cell);
    pairTiles.push({ rgba: cellBefore.rgba, w: s.cell, h: s.cell, label: `${type} before` });
    pairTiles.push({ rgba: cellAfter.rgba, w: s.cell, h: s.cell, label: `${type} after` });
    if (write) {
      writeFileSync(join(s.dir, "atlas.png"), png);
      // sheet.json bleibt unveraendert (nicht geschrieben) — Zellraster/Groesse kommen von dort.
    }
    console.log(
      `${type.padEnd(10)} partial ${before.partial.count} -> ${after.partial.count} | Toene ${before.colorsPerCell.max} -> ${after.colorsPerCell.max} ` +
      `| fill ${before.fill.type} -> ${after.fill.type} (${v.fillDeltaPct} %) | det=${deterministic} idem=${idempotent} ` +
      `| ${(v.bytesIn / 1024).toFixed(0)}K -> ${(v.bytesOut / 1024).toFixed(0)}K | ${ok ? "ok" : "FAIL"}`,
    );
  }
  // 4x-Paar-Bogen (vorher | nachher) auf dunklem Grund: Pixelstufen + Kontur.
  const pair = composeContact({ tiles: pairTiles, cols: 4, scale: 4, bg: [11, 11, 16], gap: 10, pad: 10 });
  const pairPath = join(EVIDENCE, "kontakt-paar-4x.png");
  writeFileSync(pairPath, encodePngRgba(pair.width, pair.height, pair.rgba));
  report.contact4x = pairPath;
  const ok = TYPES.every((t) => report.types[t].ok);
  report.verdictAll = { ok, write };
  const name = write ? "apply-write.json" : "apply-dryrun.json";
  writeFileSync(join(EVIDENCE, name), JSON.stringify(report, null, 2));
  console.log(`\n${join(EVIDENCE, name)}`);
  console.log(`Soll: ${ok ? "PASS" : "FAIL"}${write ? "" : " (Dry-Run: nichts geschrieben)"}`);
  return ok ? 0 : 2;
}

/**
 * Kontur-Refine auf bereits gehaerteten Sheets (Lane m11-assets-gegner-kontur-speckle).
 * Anders als `--apply` setzt es KEINEN Rohstand voraus: Palette ist schon <= 8
 * Toene (Idempotenz-Pfad von hardenSheet), Alpha ist binaer -> der Lauf
 * berechnet nur die Kontur neu (neutraler Lichtton + Aussenkante, K1) und
 * optional den Speckle-Filter (K2). Raster/Masse/Alpha/sheet.json unveraendert.
 *
 *   node scripts/m11-sheet-hardalpha.mjs --refine                 (Dry-Run)
 *   node scripts/m11-sheet-hardalpha.mjs --refine --write         (schreibt atlas.png)
 *   node scripts/m11-sheet-hardalpha.mjs --refine --write --types skeleton,banshee
 */
function runRefine(write) {
  const dir = EVIDENCE_KONTUR;
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const types = (args().types || "").split(",").filter(Boolean);
  const use = types.length ? types : TYPES;
  const report = {
    lane: "m11-assets-gegner-kontur-speckle", mode: "refine", at: new Date().toISOString(),
    write, neutralChromaMax: NEUTRAL_CHROMA_MAX, types: {},
  };
  for (const type of use) {
    const s = loadSheet(type);
    const before = measureAtlas(s.img.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
    const hard = hardenSheet(s.img.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
    const again = hardenSheet(s.img.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
    const twice = hardenSheet(hard.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
    const after = measureAtlas(hard.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
    const png = encodePngRgba(s.img.width, s.img.height, hard.rgba);
    let alphaIn = 0, alphaOut = 0;
    for (let i = 3; i < s.img.rgba.length; i += 4) if (s.img.rgba[i] === 255) alphaIn++;
    for (let i = 3; i < hard.rgba.length; i += 4) if (hard.rgba[i] === 255) alphaOut++;
    const tones = hard.cells.map((c) => {
      const t = neutralLightTone(c.palette);
      return t ? { hex: `#${t.map((v) => v.toString(16).padStart(2, "0")).join("")}`, chroma: Math.round(toneChroma(t) * 1000) / 1000 } : null;
    });
    const maxChroma = Math.max(...tones.filter(Boolean).map((t) => t.chroma));
    report.types[type] = {
      inSha: s.sha256.slice(0, 12),
      outSha12: createHash("sha256").update(png).digest("hex").slice(0, 12),
      bytesIn: s.buf.length, bytesOut: png.length,
      deterministic: Buffer.compare(hard.rgba, again.rgba) === 0,
      pngStable: Buffer.compare(png, encodePngRgba(s.img.width, s.img.height, again.rgba)) === 0,
      idempotent: Buffer.compare(twice.rgba, hard.rgba) === 0,
      alphaIn, alphaOut, alphaEqual: alphaIn === alphaOut,
      alphaCut: ALPHA_CUT,
      tonesBefore: before.colorsPerCell.max, tonesAfter: after.colorsPerCell.max,
      fillBefore: before.fill.type, fillAfter: after.fill.type,
      lightTonePerCell: tones,
      lightToneChromaMax: Math.round(maxChroma * 1000) / 1000,
    };
    const v = report.types[type];
    v.ok = v.deterministic && v.pngStable && v.idempotent && v.alphaEqual && v.tonesAfter <= MAX_TONES && v.lightToneChromaMax < NEUTRAL_CHROMA_MAX;
    if (write) writeFileSync(join(s.dir, "atlas.png"), png);
    console.log(`${type.padEnd(9)} alpha ${alphaIn}->${alphaOut} ${v.alphaEqual ? "=" : "DIFF"} | Toene ${v.tonesBefore}->${v.tonesAfter}`
      + ` | Lichtton-Chroma max ${v.lightToneChromaMax} | det=${v.deterministic} png=${v.pngStable} idem=${v.idempotent} | ${v.ok ? "ok" : "FAIL"}`);
  }
  const allOk = use.every((t) => report.types[t].ok);
  report.verdictAll = { ok: allOk, write };
  const out = join(dir, write ? "refine-write.json" : "refine-dryrun.json");
  writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`\n${out}`);
  console.log(`Soll: ${allOk ? "PASS" : "FAIL"}${write ? "" : " (Dry-Run: nichts geschrieben)"}`);
  return allOk ? 0 : 2;
}

/**
 * Abnahme-Kontaktboegen (K5): "vorher" aus einem git-Stand (Default: der
 * Merge-Basis-Commit vor dieser Lane), "nachher" aus dem Worktree. Schreibt
 * 2x-Vorher/Nachher (je 8 Typen) und das 4x-Paar (Zelle dir0/frame0) nach
 * shots/abnahme/ (git) + Evidence. Kein Ad-hoc-Skript, ein Aufruf.
 */
function runContacts(base = "abeb0088") {
  ensureEvidence();
  const shots = join(REPO, "shots/abnahme");
  if (!existsSync(shots)) mkdirSync(shots, { recursive: true });
  const before = [], after = [], pair = [];
  for (const t of TYPES) {
    const buf = execSync(`git show ${base}:${SHEETS}/${t}/atlas.png`, { cwd: REPO, maxBuffer: 1e8 });
    const b = decodePng(buf);
    const a = decodePng(readFileSync(join(REPO, SHEETS, t, "atlas.png")));
    before.push({ rgba: b.rgba, w: b.width, h: b.height, label: `${t} vorher` });
    after.push({ rgba: a.rgba, w: a.width, h: a.height, label: `${t} nachher` });
    const cell = readSheet(t).cell;
    const cb = cropRgba(b.rgba, b.width, 0, 0, cell, cell);
    const ca = cropRgba(a.rgba, a.width, 0, 0, cell, cell);
    pair.push({ rgba: cb.rgba, w: cell, h: cell, label: `${t} vorher` });
    pair.push({ rgba: ca.rgba, w: cell, h: cell, label: `${t} nachher` });
  }
  const jobs = [
    ["kontakt-vorher-2x.png", "m11-sheet-hardalpha-vorher-2x.png", composeContact({ tiles: before, cols: 2, scale: 2 })],
    ["kontakt-nachher-2x.png", "m11-sheet-hardalpha-nachher-2x.png", composeContact({ tiles: after, cols: 2, scale: 2 })],
    ["kontakt-paar-4x.png", "m11-sheet-hardalpha-paar-4x.png", composeContact({ tiles: pair, cols: 4, scale: 4, bg: [11, 11, 16], gap: 10, pad: 10 })],
  ];
  for (const [evName, shotName, sheet] of jobs) {
    const png = encodePngRgba(sheet.width, sheet.height, sheet.rgba);
    writeFileSync(join(EVIDENCE, evName), png);
    writeFileSync(join(shots, shotName), png);
    console.log(`${shotName}  ${sheet.width}x${sheet.height}  ${(png.length / 1024).toFixed(0)} KB`);
  }
  console.log(`vorher-Basis: ${base}`);
  return 0;
}

// ---------------------------------------------------------------------------
// Renderer-Probe (K3): laden die 8 Typen ueber den SHEET_CLASSES-Pfad, wie hoch
// stehen sie danach (Renderer-Funktion), wie sieht die Textur aus, die der
// Shader sampelt (Partial-Alpha im kombinierten Atlas)?
// NUR LESEN — kein Fix in src/render3d/** (fremder Claim).
// ---------------------------------------------------------------------------
async function runIngame(astcMode = false) {
  ensureEvidence();
  if (!existsSync(TMP)) mkdirSync(TMP, { recursive: true });
  const PROBE_ENTRY = String.raw`import * as THREE from "three";
import { BillboardLayer, TYPE_CLASS_IDS } from __BILLBOARDS__;
import { PostPipeline } from __POST__;
import { TerrainRing } from __TERRAIN__;
import { LightsRig } from __LIGHTS__;
import { heightNearest } from __WORLDFIELD__;
import { biomeWeights } from __BIOME__;
import { ENEMY_LIST } from __ENEMIES__;

const W = 1280, H = 720;
const TYPES = __TYPES__;
const out = { ready: false, error: null, heights: {}, atlas: null, renderer: null };

try {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.setPixelRatio(1);
  const gl = renderer.getContext();
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  out.renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  // Default-Pfad der App: bei ASTC-Support ersetzt sprites.ts die RGBA-Textur
  // durch das VORGEBACKENE atlas-combined.ktx2 (fremder Claim, nicht von uns
  // gebacken). Die Probe laeuft mit ?noastc=1, damit die neuen Sheets wirklich
  // im Bild sind; dieser Flag dokumentiert nur, ob der Default-Pfad abweicht.
  out.astcSupported = !!gl.getExtension("WEBGL_compressed_texture_astc");

  // PostPipeline ist Pflicht: der Billboard-Shader gibt LINEARE Farbe aus und
  // erwartet post.ts fuer 1/2.2 + Tonemapping — ohne Post sind die Figuren
  // fast schwarz (erster Probe-Versuch zeigte nur Boden).
  const post = new PostPipeline(renderer, W, H);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0b12);
  const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 300);

  const terrain = new TerrainRing();
  scene.add(terrain.group);
  terrain.update(0, 0);
  const lights = new LightsRig(scene);
  lights.setBiome(biomeWeights(0, 0, 1234, new Float32Array(3)));
  lights.update(0, 0, 5.0);
  // Probe-Licht: Laterne knapp ueber der Figurenreihe, sonst stehen 8 Typen bei
  // 3.4 m im Nachtlicht und der Screenshot zeigt nur Boden (Beleg soll die
  // geladenen Sheets ZEIGEN). Nur Uniform-Eingabe der Probe, kein Renderer-Fix.
  const lantern = new THREE.Vector3(0, 2.1, 2.6);

  const defs = TYPES.map((id, i) => ({
    classId: id,
    type: ENEMY_LIST.findIndex((e) => e.id === id),
    x: (i - (TYPES.length - 1) / 2) * 0.8,
    z: 3.4,
  }));
  const CAP = defs.length;
  const view = {
    playerX: 0, playerZ: 0, playerDirX: 0, playerDirZ: 1,
    count: CAP,
    x: new Float32Array(CAP), z: new Float32Array(CAP),
    vx: new Float32Array(CAP), vz: new Float32Array(CAP),
    type: new Uint8Array(CAP), frame: new Uint8Array(CAP), facing: new Uint8Array(CAP),
    time: 5.0,
  };
  defs.forEach((f, i) => { view.x[i] = f.x; view.z[i] = f.z; view.type[i] = f.type; });

  const billboards = new BillboardLayer(view, scene);

  function frame() {
    billboards.update(view, lantern, view.time);
    post.render(scene, camera);
  }
  // Kamera auf der -z-Seite: die Billboard-Quads sind mit yRot=PI gedreht und
  // das Material ist FrontSide — von +z gesehen waeren sie back-face-culled.
  const gy = heightNearest(0, 3.4);
  camera.position.set(0, gy + 1.35, -1.4);
  camera.lookAt(0, gy + 0.75, 3.4);
  camera.updateProjectionMatrix();
  frame();

  window.__probe = {
    out,
    defs,
    frame,
    shot: () => { frame(); return renderer.domElement.toDataURL("image/png"); },
    debug: () => {
      const bb = window.__lf3dBillboards;
      const mesh = bb ? bb.mesh : null;
      const mat = mesh ? mesh.material : null;
      const v = new THREE.Vector3();
      const proj = defs.map((d) => {
        v.set(d.x, heightNearest(d.x, d.z) + 0.7, d.z).project(camera);
        return [Math.round((v.x * 0.5 + 0.5) * W), Math.round((1 - (v.y * 0.5 + 0.5)) * H), Math.round(v.z * 100) / 100];
      });
      const gl2 = renderer.getContext();
      const px = new Uint8Array(W * H * 4);
      gl2.readPixels(0, 0, W, H, gl2.RGBA, gl2.UNSIGNED_BYTE, px);
      let maxL = 0, lit = 0;
      for (let i = 0; i < W * H; i++) {
        const l = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
        if (l > maxL) maxL = l;
        if (l > 60) lit++;
      }
      return {
        meshCount: mesh ? mesh.count : null,
        visible: mesh ? mesh.visible : null,
        inFrustum: mesh ? mesh.frustumCulled : null,
        uBlocks: mat && mat.uniforms ? mat.uniforms.uBlocks.value : null,
        uAtlasSize: mat && mat.uniforms && mat.uniforms.uAtlas.value ? [mat.uniforms.uAtlas.value.image.width, mat.uniforms.uAtlas.value.image.height] : null,
        proj,
        maxLuma: Math.round(maxL),
        litPx: lit,
        cam: [camera.position.x, camera.position.y, camera.position.z],
      };
    },
    // Textur, die der Shader sampelt (kombinierter Atlas nach dem Sheet-Bind).
    atlasPng: () => {
      const a = window.__lf3dBillboardAtlas;
      const img = a && a.texture ? a.texture.image : null;
      if (!img) return null;
      // DataTexture: image = { data, width, height } (kein Canvas) -> Canvas bauen.
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      const id = ctx.createImageData(img.width, img.height);
      id.data.set(img.data);
      ctx.putImageData(id, 0, 0);
      return cv.toDataURL("image/png");
    },
    status: () => {
      const a = window.__lf3dBillboardAtlas || {};
      return {
        sheetsReady: a.sheetsReady === true,
        blocks: a.blocks,
        real: a.real || [],
        fallback: a.fallback || [],
        blocksPerType: a.blocksPerType || [],
        textureSize: a.texture && a.texture.image ? [a.texture.image.width, a.texture.image.height] : null,
        magFilter: a.texture ? a.texture.magFilter : null,
        minFilter: a.texture ? a.texture.minFilter : null,
        generateMipmaps: a.texture ? a.texture.generateMipmaps : null,
      };
    },
    heights: () => {
      const bb = window.__lf3dBillboards;
      const h = {};
      for (const d of defs) {
        h[d.classId] = {
          type: d.type,
          contentFill: bb ? bb.contentFillForType(d.type) : null,
          billboardHeightM: bb ? bb.billboardHeightForType(d.type) : null,
          bottomPad: bb ? bb.bottomPadForType(d.type) : null,
        };
      }
      return h;
    },
    ready: () => {
      const a = window.__lf3dBillboardAtlas;
      return !!(a && a.sheetsReady);
    },
  };
  out.ready = true;
} catch (e) {
  out.error = String(e && e.stack ? e.stack : e);
}
window.__probeOut = out;
`;

  // Zeilenweise zuordnen, damit die Entry-Datei lesbar bleibt.
  function fill(tpl, map) {
    return tpl.replace(/__([A-Z_]+)__/g, (m, k) => (k in map ? map[k] : m));
  }

  const D = (p) => JSON.stringify(join(REPO, p));
  const entry = fill(PROBE_ENTRY, {
    BILLBOARDS: D("src/render3d/billboards.ts"),
    TERRAIN: D("src/render3d/terrain.ts"),
    POST: D("src/render3d/post.ts"),
    LIGHTS: D("src/render3d/lights.ts"),
    WORLDFIELD: D("src/render3d/worldfield.ts"),
    BIOME: D("src/worldgen/biome.ts"),
    ENEMIES: D("src/data/enemies.ts"),
    TYPES: JSON.stringify(TYPES),
  });

  const PROBE = join(TMP, "probe");
  rmSync(PROBE, { recursive: true, force: true });
  mkdirSync(PROBE, { recursive: true });
  symlinkSync(join(REPO, "node_modules"), join(PROBE, "node_modules"));
  writeFileSync(join(PROBE, "probe-entry.html"),
    `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#0b0b12}</style></head><body><script type="module" src="./probe-entry.js"></script></body></html>\n`);
  writeFileSync(join(PROBE, "probe-entry.js"), entry);

  const { build } = await import("vite");
  await build({
    root: PROBE, configFile: false, logLevel: "error", base: "./",
    build: { outDir: join(PROBE, "dist"), emptyOutDir: true, rollupOptions: { input: join(PROBE, "probe-entry.html") } },
  });
  cpSync(join(REPO, "public/v2"), join(PROBE, "dist/v2"), { recursive: true });

  let pw;
  try { pw = createRequire(import.meta.url)("playwright"); } catch { pw = createRequire(import.meta.url)("/usr/lib/node_modules/playwright"); }

  const port = 5980 + Math.floor(Math.random() * 60);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", join(PROBE, "dist")], { stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  const report = {
    lane: LANE, mode: "ingame", at: new Date().toISOString(),
    url: `${base}/probe-entry.html${astcMode ? "" : "?noastc=1"}`,
    astcMode,
    rendererString: null, rendererValid: false,
    binding: { sheetsReady: false, realSheetTypes: [], missing: [], requests: {}, notFound: [] },
    heights: {}, atlasTexture: {}, errors: [], pass: false,
  };
  let browser = null;
  try {
    for (let i = 0; i < 100; i++) {
      try { const r = await fetch(`${base}/probe-entry.html`); if (r.ok) break; } catch { /* noch nicht bereit */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    page.on("pageerror", (e) => report.errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") report.errors.push(`console: ${m.text()}`); });
    page.on("response", (r) => {
      const u = r.url();
      const m = u.match(/\/v2\/enemies\/([a-z_]+)\/atlas\.png/);
      if (m) report.binding.requests[m[1]] = r.status();
      if (r.status() >= 400) report.binding.notFound.push(`${r.status()} ${u}`);
    });
    page.on("response", (r) => {
      const u = r.url();
      if (/atlas-combined\.(json|ktx2)/.test(u)) report.binding.astcFetch = (report.binding.astcFetch || []).concat(`${r.status()} ${u.split("/").pop()}`);
    });
    await page.goto(`${base}/probe-entry.html${astcMode ? "" : "?noastc=1"}`, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__probe, null, { timeout: 30000 });
    await page.waitForFunction(() => window.__probe && window.__probe.ready(), null, { timeout: 30000 });
    const dbg = await page.evaluate(() => window.__probe.debug());
    report.debug = dbg;
    console.log("DEBUG", JSON.stringify(dbg));
    const st = await page.evaluate(() => window.__probe.status());
    report.binding.sheetsReady = st.sheetsReady;
    report.binding.blocks = st.blocks;
    report.binding.realSheetTypes = TYPES.filter((t) => st.real.includes(t));
    report.binding.missing = TYPES.filter((t) => !st.real.includes(t));
    report.binding.fallback = st.fallback;
    report.binding.texture = st.textureSize;
    report.atlasTexture = {
      magFilter: st.magFilter, minFilter: st.minFilter, generateMipmaps: st.generateMipmaps,
      note: "Three-Konstanten: 1000 = NearestFilter, 1008 = LinearMipmapLinearFilter",
    };
    report.rendererString = await page.evaluate(() => window.__probe.out.renderer);
    report.astcSupported = await page.evaluate(() => window.__probe.out.astcSupported);
    report.path = astcMode
      ? "Probe im Default-Pfad (ohne ?noastc=1): sprites.ts prüft die Manifest-Checksumme; stimmt sie nicht mehr (Sheets geaendert), bleibt der RGBA8-Runtime-Bake aktiv."
      : "Probe mit ?noastc=1 (RGBA-Runtime-Bake erzwungen).";
    report.rendererValid = !!report.rendererString && !/SwiftShader/i.test(report.rendererString);
    report.heights = await page.evaluate(() => window.__probe.heights());

    // Sichtbar-Hoehe je Typ gegen die K1-Baseline (Band +-2,2 %).
    for (const t of TYPES) {
      const before = loadMeasuredFill(t); // committete FILL_BASELINE (K1)
      const h = report.heights[t];
      const after = h ? h.contentFill : null;
      const deltaPct = before && after ? round(((after - before) / before) * 100, 3) : null;
      if (h) {
        h.fillBefore = before;
        h.deltaPct = deltaPct;
        h.inBand = deltaPct === null ? false : Math.abs(deltaPct) <= 2.2;
      }
    }

    // Shots: Szene (8 Typen) + Atlas-Textur (das, was der Shader sampelt).
    const shot = await page.evaluate(() => window.__probe.shot());
    const shotPath = join(EVIDENCE, "ingame-szene.png");
    writeFileSync(shotPath, Buffer.from(String(shot).replace(/^data:image\/png;base64,/, ""), "base64"));
    report.shots = { scene: shotPath };
    const atlasShot = await page.evaluate(() => window.__probe.atlasPng());
    if (atlasShot) {
      const p = join(EVIDENCE, "ingame-atlas.png");
      writeFileSync(p, Buffer.from(String(atlasShot).replace(/^data:image\/png;base64,/, ""), "base64"));
      report.shots.atlas = p;
      // Partial-Alpha + Toene/Zelle in den 8 Typ-Blöcken der LAUFZEIT-Textur.
      const img = decodePng(readFileSync(p));
      const blocks = st.blocks;
      const blockPx = CELL * 4; // 384 (ATLAS_COLS * CELL)
      const perType = {};
      for (const t of TYPES) {
        const bi = st.blocksPerType[report.heights[t]?.type ?? -1];
        if (bi === null || bi === undefined) { perType[t] = { block: null }; continue; }
        const bx = bi % blocks, by = Math.floor(bi / blocks);
        let partial = 0, opaque = 0, tonesMax = 0;
        for (let y = 0; y < blockPx; y++) {
          for (let x = 0; x < blockPx; x++) {
            const o = ((by * blockPx + y) * img.width + bx * blockPx + x) * 4;
            const a = img.rgba[o + 3];
            if (a === 0) continue;
            if (a === 255) opaque++; else partial++;
          }
        }
        for (let cy = 0; cy < 4; cy++) {
          for (let cx = 0; cx < 4; cx++) {
            const set = new Set();
            for (let y = 0; y < CELL; y++) {
              for (let x = 0; x < CELL; x++) {
                const o = ((by * blockPx + cy * CELL + y) * img.width + bx * blockPx + cx * CELL + x) * 4;
                if (img.rgba[o + 3] !== 255) continue;
                set.add((img.rgba[o] << 16) | (img.rgba[o + 1] << 8) | img.rgba[o + 2]);
              }
            }
            if (set.size > tonesMax) tonesMax = set.size;
          }
        }
        perType[t] = { block: bi, partial, opaque, tonesMax, partialShare: round(partial / Math.max(1, partial + opaque)) };
      }
      report.atlasTexture.perType = perType;
      report.atlasTexture.partialTotal = Object.values(perType).reduce((s, v) => s + (v.partial || 0), 0);
      report.atlasTexture.tonesMaxTotal = Math.max(...Object.values(perType).map((v) => v.tonesMax || 0));
    }

    const okBinding = report.binding.sheetsReady && report.binding.missing.length === 0
      && report.binding.notFound.length === 0 && report.errors.length === 0;
    const okHeights = TYPES.every((t) => report.heights[t]?.inBand === true);
    report.pass = okBinding && okHeights && report.rendererValid;
    report.criteria = { okBinding, okHeights, rendererValid: report.rendererValid };
  } catch (e) {
    report.errors.push(`probe: ${e instanceof Error ? e.stack : String(e)}`);
  } finally {
    await browser?.close();
    server.kill("SIGTERM");
  }
  const outPath = join(EVIDENCE, astcMode ? "ingame-default-astc.json" : "ingame.json");
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(`Renderer: ${report.rendererString} (valid=${report.rendererValid})`);
  console.log(`Bindung: sheetsReady=${report.binding.sheetsReady} real=${report.binding.realSheetTypes.length}/8 404=${report.binding.notFound.length} JS-Fehler=${report.errors.length}`);
  for (const t of TYPES) {
    const h = report.heights[t] || {};
    console.log(`${t.padEnd(10)} fill ${h.fillBefore} -> ${h.contentFill} (${h.deltaPct} %) billboard=${round3(h.billboardHeightM)} ${h.inBand ? "inBand" : "AUSSER BAND"}`);
  }
  if (report.atlasTexture.perType) console.log(`Atlas-Textur: partial=${report.atlasTexture.partialTotal} Toene/Zelle max=${report.atlasTexture.tonesMaxTotal} mag=${report.atlasTexture.magFilter} min=${report.atlasTexture.minFilter} mips=${report.atlasTexture.generateMipmaps}`);
  console.log(`\n${outPath}`);
  console.log(`Soll: ${report.pass ? "PASS" : "FAIL"}`);
  return report.pass ? 0 : 2;
}

function round3(v) { return typeof v === "number" ? Math.round(v * 1000) / 1000 : v; }

/**
 * K1-Fuellwerte (Schwelle >127) — committete Baseline wie im Vertragstest
 * (tests/render3d-sheet-hardalpha.test.ts). Bewusst NICHT aus der
 * Evidence-Datei: die kann fehlen (frischer Checkout) oder ueberschrieben sein
 * (Reviewer-Befund 01.12.).
 */
const FILL_BASELINE = {
  banshee: 0.875, skeleton: 0.84375, scarecrow: 0.8645833333333334,
  bogzombie: 0.8645833333333334, cultist: 0.8541666666666666,
  harpy: 0.875, imp: 0.875, golem: 0.8645833333333334,
};

function loadMeasuredFill(type) {
  return FILL_BASELINE[type] ?? null;
}

// Nur als CLI ausfuehren — der Test importiert dieses Modul (decodePng,
// hardenSheet, TYPES ...); ein Import darf weder messen noch schreiben.
const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isCli) {
  const modes = args();
  let rc = 1;
  try {
    if (modes.contacts) rc = runContacts(modes.base);
    else if (modes.ingame) rc = await runIngame(modes.astc);
    else if (modes.refine) rc = runRefine(modes.write);
    else if (modes.apply) rc = runApply(modes.write);
    else rc = runMeasure(modes.tag);
  } catch (e) {
    console.error(`FEHLER: ${e instanceof Error ? e.stack : String(e)}`);
    rc = 1;
  }
  process.exitCode = rc;
}
