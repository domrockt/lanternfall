#!/usr/bin/env node
// m11-gegner-harpy-imp-groesse.mjs — Lane m11-assets-gegner-harpy-imp-groesse.
//
// Begruendung: computeContentFill() (billboards.ts) kompensiert die Figur mit
// 1/Fuellung der HOECHSTEN Zelle. Bei harpy/imp sind die hoechsten Zellen mit
// 1–2 px breiten Fransen-Texeln (Kamm-/Schwanz-/Hornspitze) aufgeblaeht: diese
// Zeilen liegen unter dem 3-px-Silhouettenboden der Messprobe
// (scripts/m11-gegner-kante-groesse-probe.mjs: "eine Zeile zaehlt nur als
// Silhouette, wenn sie >= 3 Figurenpixel hat") und werden im gerenderten Frame
// (96 Texel -> ~50 Bild-px, Nearest) nicht als Figur gezaehlt. Die Zelle misst
// dadurch 87,5 % Fuellung, waehrend der gezeichnete Frame nur ~84 % / ~83 %
// zeigt -> Quad zu klein -> Figur 3–6 % unter dem Groessenband.
//
// Fix (NUR Zell-Zuschnitt dieser 2 Sheets, kein Renderer, kein Forge):
// Die Alpha-BBox jeder der 16 Zellen wird am Ober-/Unterrand auf Zeilen mit
// >= MIN_ROW_PX deckenden Texeln zurueckgeschnitten (Fransenzeilen werden
// transparent). Alpha bleibt binaer, Farben/Palette (<= 8 je Figur) und das
// 96er-Layout bleiben unveraendert. Die Zell-Zuordnung (Reihe 0=S, 1=W, 2=N,
// 3=Spiegel(W)) bleibt. Kein Re-Forge, kein neues Sheet.
//
// Quelle der Pixel ist die auf main abgenommene 384²-Ableitung
// (public/v2/enemies/<id>/atlas.png = 512²-Block-Inhalt der Schmiede-Ableitung,
// mit Binary-Alpha/1-px-Kontur aus m11-assets-gegner-sheet-hardalpha). Ein
// erneutes 512er-Resampling wuerde diese Abnahme (Palette/Kontur) verwerfen;
// der Zuschnitt ist deshalb ein reiner Rand-Crop der validierten Ableitung.
//
// Nur Pixel-Messung/Schreiben (kein FPS/Zeit) -> ohne flock.
//
//   node scripts/m11-gegner-harpy-imp-groesse.mjs --probe \
//        --out ~/games/.evidence/m11-assets-gegner-harpy-imp-groesse/probe-vorher.json
//   node scripts/m11-gegner-harpy-imp-groesse.mjs --apply --write \
//        --out ~/games/.evidence/m11-assets-gegner-harpy-imp-groesse/apply.json
//   node scripts/m11-gegner-harpy-imp-groesse.mjs --probe   # Kontrolle nach --apply
//
// Exitcode: 2, wenn nach --apply noch eine Zelle die Ober-/Unterkante beruehrt
// oder die Fuellung ausserhalb [0.70; 0.90] liegt (Gate fuer diese Lane).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { inflateSync, deflateSync } from "node:zlib";
import { createHash } from "node:crypto";
// Kontur-/Paletten-Pass der hardalpha-Lane: nach dem Zuschnitt werden die neu
// freigelegten Silhouetten-Kanten einmal gehaertet, damit das committete PNG
// unter `hardenSheet` idempotent bleibt (Test render3d-sheet-hardalpha).
import { hardenSheet } from "./m11-sheet-hardalpha.mjs";

const CELL = 96;
const COLS = 4;
const ROWS = 4;
const ALPHA = 128; // Shader-Alpha-Test (BILLBOARD_ALPHA_TEST_BYTE)
const MIN_ROW_PX = 4; // 3-px-Boden der Probe + 1 px Reserve gegen Subpixel-Flicker (K4: 3-texel-Spitzen kippen zwischen Laeufen)
const FILL_MIN = 0.7;
const FILL_MAX = 0.9;
const TYPES = ["harpy", "imp"];

// ---------- Minimaler PNG-Decoder (8-bit RGB/RGBA, non-interlaced) ----------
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
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") break;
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

// ---------- PNG schreiben (RGBA8, Filter 0) ----------
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

export function encodePngRgba(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------- Zell-Statistik ----------
function cellRowCounts(img, cx, cy) {
  const n = new Array(CELL).fill(0);
  for (let y = 0; y < CELL; y++) {
    let c = 0;
    for (let x = 0; x < CELL; x++) {
      if (img.rgba[((cy * CELL + y) * img.width + cx * CELL + x) * 4 + 3] >= ALPHA) c++;
    }
    n[y] = c;
  }
  return n;
}

function cellBounds(img, cx, cy) {
  const n = cellRowCounts(img, cx, cy);
  let top = 0;
  while (top < CELL && n[top] === 0) top++;
  if (top === CELL) return { top: -1, bottom: -1, h: 0, rows: n };
  let bottom = CELL - 1;
  while (bottom > top && n[bottom] === 0) bottom--;
  return { top, bottom, h: bottom - top + 1, rows: n };
}

/** Fuellung = hoechste Alpha-BBox ueber alle 16 Zellen / Zellhoehe. */
export function sheetFill(img) {
  let max = 0, cell = -1;
  for (let cy = 0; cy < ROWS; cy++) {
    for (let cx = 0; cx < COLS; cx++) {
      const b = cellBounds(img, cx, cy);
      if (b.h / CELL > max) { max = b.h / CELL; cell = cy * COLS + cx; }
    }
  }
  return { fill: max, cell };
}

/** Zell-Bleed: deckende Texel auf Ober-/Unterkante (Alpha-BBox beruehrt Zellrand). */
export function cellBleed(img) {
  let top = 0, bottom = 0;
  for (let cy = 0; cy < ROWS; cy++) {
    for (let cx = 0; cx < COLS; cx++) {
      const b = cellBounds(img, cx, cy);
      if (b.h > 0) {
        if (b.top === 0) top++;
        if (b.bottom === CELL - 1) bottom++;
      }
    }
  }
  return { top, bottom };
}

/** Palette-Groesse je Zelle (nur deckende Pixel, Alpha >= 128). */
export function maxPalettePerCell(img) {
  let max = 0, at = -1;
  for (let cy = 0; cy < ROWS; cy++) {
    for (let cx = 0; cx < COLS; cx++) {
      const set = new Set();
      for (let y = 0; y < CELL; y++) {
        for (let x = 0; x < CELL; x++) {
          const o = ((cy * CELL + y) * img.width + cx * CELL + x) * 4;
          if (img.rgba[o + 3] >= ALPHA) set.add((img.rgba[o] << 16) | (img.rgba[o + 1] << 8) | img.rgba[o + 2]);
        }
      }
      if (set.size > max) { max = set.size; at = cy * COLS + cx; }
    }
  }
  return { max, at };
}

/** Alpha binaer? (nur 0 oder 255) */
export function alphaIsBinary(img) {
  for (let i = 3; i < img.rgba.length; i += 4) {
    if (img.rgba[i] !== 0 && img.rgba[i] !== 255) return false;
  }
  return true;
}

// ---------- Fix: Fransenzeilen am BBox-Rand entfernen ----------
/**
 * Schneidet je Zelle die Alpha-BBox am Ober-/Unterrand auf Zeilen mit
 * >= minRowPx deckenden Texeln zurueck. Nur Randzeilen unterhalb des
 * Silhouettenbodens werden transparent (RGB=0); das Innere bleibt unberuehrt.
 * Idempotent. Gibt die Aenderungen zurueck.
 */
export function trimFringeRows(img, { minRowPx = MIN_ROW_PX } = {}) {
  const changes = [];
  for (let cy = 0; cy < ROWS; cy++) {
    for (let cx = 0; cx < COLS; cx++) {
      const b = cellBounds(img, cx, cy);
      if (b.h === 0) continue;
      let top = b.top, bottom = b.bottom;
      const rowCount = b.rows;
      while (top < bottom && rowCount[top] < minRowPx) top++;
      while (bottom > top && rowCount[bottom] < minRowPx) bottom--;
      if (top === b.top && bottom === b.bottom) continue;
      for (let y = b.top; y < top; y++) zeroRow(img, cx, cy, y);
      for (let y = bottom + 1; y <= b.bottom; y++) zeroRow(img, cx, cy, y);
      changes.push({
        cell: cy * COLS + cx, row: cy, col: cx,
        vorher: { top: b.top, bottom: b.bottom, h: b.h },
        nachher: { top, bottom, h: bottom - top + 1 },
        entfernteZeilen: [
          ...Array.from({ length: top - b.top }, (_, i) => b.top + i),
          ...Array.from({ length: b.bottom - bottom }, (_, i) => bottom + 1 + i),
        ],
      });
    }
  }
  return changes;
}

function zeroRow(img, cx, cy, y) {
  for (let x = 0; x < CELL; x++) {
    const o = ((cy * CELL + y) * img.width + cx * CELL + x) * 4;
    img.rgba[o] = 0;
    img.rgba[o + 1] = 0;
    img.rgba[o + 2] = 0;
    img.rgba[o + 3] = 0;
  }
}

// ---------- CLI ----------
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const k = a.slice(2);
    const v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
    out[k] = v;
  }
  return out;
}

function expandHome(p) {
  return p.startsWith("~") ? resolve(homedir(), p.slice(2)) : resolve(p);
}

const atlasPath = (t) => resolve("public/v2/enemies", t, "atlas.png");
const EVIDENCE = "~/games/.evidence/m11-assets-gegner-harpy-imp-groesse";

function statsOf(img) {
  const fill = sheetFill(img);
  return {
    fill: +fill.fill.toFixed(4),
    fillZelle: fill.cell,
    bleed: cellBleed(img),
    alphaBinaer: alphaIsBinary(img),
    paletteMax: maxPalettePerCell(img),
  };
}

function measureType(t) {
  const buf = readFileSync(atlasPath(t));
  const img = decodePng(buf);
  return {
    type: t,
    path: atlasPath(t),
    sha256: createHash("sha256").update(buf).digest("hex"),
    image: { width: img.width, height: img.height, cols: COLS, rows: ROWS, cellPx: CELL },
    ...statsOf(img),
    img,
  };
}

function reportOf(m) {
  const { img, ...rest } = m;
  return rest;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const doApply = !!args.apply;
  const doWrite = !!args.write;
  const outPath = expandHome(String(args.out ?? `${EVIDENCE}/${doApply ? "apply" : "probe"}.json`));
  const report = {
    script: "scripts/m11-gegner-harpy-imp-groesse.mjs",
    mode: doApply ? "apply" : "probe",
    at: new Date().toISOString(),
    zellLayout: { cellPx: CELL, cols: COLS, rows: ROWS, zellen: COLS * ROWS },
    regel: {
      alphaSchwelle: ALPHA,
      minZeilenPixel: MIN_ROW_PX,
      herkunft: "3-px-Silhouettenboden der frozen Probe (scripts/m11-gegner-kante-groesse-probe.mjs, DIFF_FN)",
    },
    typen: {},
  };

  for (const t of TYPES) {
    const m = measureType(t);
    const eintrag = { vorher: reportOf(m) };
    if (doApply) {
      const changes = trimFringeRows(m.img);
      eintrag.aenderungen = changes;
      // 1-px-Kontur auf die neu freigelegten Randzeilen (Alpha bleibt unberuehrt,
      // Fill unveraendert); macht das PNG unter hardenSheet idempotent.
      const hardened = hardenSheet(m.img.rgba, m.img.width, m.img.height, CELL, COLS, ROWS);
      m.img.rgba = hardened.rgba;
      eintrag.nachher = { ...reportOf({ ...m, ...statsOf(m.img) }), sha256NachherPng: null };
      if (doWrite) {
        const png = encodePngRgba(m.img.width, m.img.height, m.img.rgba);
        writeFileSync(m.path, png);
        eintrag.nachher.sha256NachherPng = createHash("sha256").update(png).digest("hex");
      }
    }
    report.typen[t] = eintrag;
  }

  // Gates (nur im apply-Modus sinnvoll): Bleed 0, Fill im Korridor, Alpha binaer.
  let pass = true;
  for (const [t, e] of Object.entries(report.typen)) {
    const ist = (doApply ? e.nachher : e.vorher);
    const fillOk = ist.fill >= FILL_MIN && ist.fill <= FILL_MAX;
    const bleedOk = ist.bleed.top === 0 && ist.bleed.bottom === 0;
    const alphaOk = ist.alphaBinaer;
    e.gates = { fillOk, bleedOk, alphaOk, fillKorridor: [FILL_MIN, FILL_MAX] };
    if (!(fillOk && bleedOk && alphaOk)) pass = false;
  }
  report.pass = pass;
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n");
  for (const [t, e] of Object.entries(report.typen)) {
    const v = e.vorher, n = e.nachher;
    const line = `${t}: fill ${v.fill}${n ? ` -> ${n.fill}` : ""} | Bleed ${JSON.stringify((n ?? v).bleed)} | Alpha binaer ${(n ?? v).alphaBinaer} | Palette max ${(n ?? v).paletteMax.max}`;
    console.log(line);
  }
  console.log(`pass=${pass} -> ${outPath}`);
  process.exitCode = pass || !doApply ? 0 : 2;
  if (!(pass || !doApply)) process.exit(2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
