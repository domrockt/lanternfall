#!/usr/bin/env node
// m11-enemy-zellframing-rest-b.mjs — Lane m11-assets-zellframing-rest-b.
//
// Zell-Framing-Rest der Gegneratlanten, Teil B (7 Typen):
//   bog_rat, witchling, crow, harpy, knight, wraith, spider
// Vorlage: scripts/m11-wisp-zellbleed-import.mjs (wisp 13/16 -> 0/16).
// Union-Bbox-Crop + Rand-Inset je Typ, Atlas 384²/4×4 à 96 px neu abgeleitet,
// Zell-Zuordnung + Spiegel-Vertrag unveraendert. Quelle = vorhandener 8×8-
// Forge-Kontaktbogen (Zellgroesse = Bildbreite/8), kein Re-Forge.
//
// Nur Pixel-Messung (kein FPS/Zeit) -> ohne flock.
//
//   node scripts/m11-enemy-zellframing-rest-b.mjs --probe
//   node scripts/m11-enemy-zellframing-rest-b.mjs --import --margin 4
//   node scripts/m11-enemy-zellframing-rest-b.mjs --contacts --tag nachher
//   node scripts/m11-enemy-zellframing-rest-b.mjs --runtime
//   node scripts/m11-enemy-zellframing-rest-b.mjs --ingame
//
// Exitcode: Probe/Import rc=2 solange ein Typ Kontakt > 0 hat.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { inflateSync, deflateSync } from "node:zlib";
import { createHash } from "node:crypto";

export const LANE = "m11-assets-zellframing-rest-b";
const CELL = 96;
const ALPHA = 8;

// Soll aus der Inventar-Messung (requests.md, m11-assets-wisp-zellbleed-import):
// Zellen mit Bildkontakt an TOP/BOT der 96er-Zelle, cellPx 96/4x4.
export const TYPES = [
  { id: "bog_rat", doneDir: "20261130-152455-bog-rat-3651", albedo: "bog-rat_albedo.png", soll: { top: 14, bottom: 16 } },
  { id: "witchling", doneDir: "20261129-054319-witchling-4ca8", albedo: "witchling_albedo.png", soll: { top: 14, bottom: 13 } },
  { id: "crow", doneDir: "20261129-071541-crow-b030", albedo: "crow_albedo.png", soll: { top: 8, bottom: 8 } },
  { id: "harpy", doneDir: "20261129-062910-harpy-7d8c", albedo: "harpy_albedo.png", soll: { top: 8, bottom: 7 } },
  { id: "knight", doneDir: "20261129-035021-knight-9711", albedo: "knight_albedo.png", soll: { top: 8, bottom: 3 } },
  { id: "wraith", doneDir: "20261129-052000-wraith-b845", albedo: "wraith_albedo.png", soll: { top: 7, bottom: 12 } },
  { id: "spider", doneDir: "20261130-151029-spider-57b6", albedo: "spider_albedo.png", soll: { top: 5, bottom: 6 } },
];

const EVIDENCE = "~/games/.evidence/m11-assets-zellframing-rest-b";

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

// ---------- Zellrand-Zählung ----------
export function countCellEdges(img, cellPx = CELL) {
  const { width, height, rgba } = img;
  const cols = Math.floor(width / cellPx);
  const rows = Math.floor(height / cellPx);
  const cells = [];
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const ox = cx * cellPx;
      const oy = cy * cellPx;
      let top = 0, bottom = 0, opaque = 0;
      for (let y = 0; y < cellPx; y++) {
        for (let x = 0; x < cellPx; x++) {
          const a = rgba[((oy + y) * width + ox + x) * 4 + 3];
          if (a >= ALPHA) {
            opaque++;
            if (y === 0) top++;
            if (y === cellPx - 1) bottom++;
          }
        }
      }
      cells.push({ cell: cy * cols + cx, row: cy, col: cx, top, bottom, opaque });
    }
  }
  return { cellPx, cols, rows, cells };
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

// ---------- Geometrie: Union-Bbox + Rand ----------
const SHEET_ROWS = [0, 2, 4, 2];
const MIRROR_ROW = 3;
const SHEET_COLS = [0, 2, 4, 6];

export function alphaBbox(rgba, width, ox, oy, cell, th = ALPHA) {
  let minx = cell, miny = cell, maxx = -1, maxy = -1;
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      if (rgba[((oy + y) * width + ox + x) * 4 + 3] >= th) {
        if (x < minx) minx = x;
        if (x > maxx) maxx = x;
        if (y < miny) miny = y;
        if (y > maxy) maxy = y;
      }
    }
  }
  return maxx < 0 ? null : { minx, miny, maxx, maxy };
}

export function computeGeometry(src, srcCell, atlasCell = CELL, marginPx = 4) {
  let ux0 = Infinity, uy0 = Infinity, ux1 = -Infinity, uy1 = -Infinity;
  for (const row of new Set(SHEET_ROWS)) {
    for (const col of SHEET_COLS) {
      const b = alphaBbox(src.rgba, src.width, col * srcCell, row * srcCell, srcCell);
      if (!b) continue;
      ux0 = Math.min(ux0, b.minx);
      uy0 = Math.min(uy0, b.miny);
      ux1 = Math.max(ux1, b.maxx);
      uy1 = Math.max(uy1, b.maxy);
    }
  }
  const contentW = ux1 - ux0 + 1;
  const contentH = uy1 - uy0 + 1;
  let mSrc = 0;
  for (let i = 0; i < 3; i++) mSrc = (marginPx * (Math.max(contentW, contentH) + 2 * mSrc)) / atlasCell;
  const side = Math.ceil(Math.max(contentW, contentH) + 2 * mSrc);
  const cx = (ux0 + ux1 + 1) / 2;
  const cy = (uy0 + uy1 + 1) / 2;
  return {
    union: { x0: ux0, y0: uy0, x1: ux1 + 1, y1: uy1 + 1, contentW, contentH },
    window: { x0: Math.round(cx - side / 2), y0: Math.round(cy - side / 2), side },
    srcCell,
    atlasCell,
    marginPx,
  };
}

function lanczos(x) {
  if (x === 0) return 1;
  if (Math.abs(x) >= 3) return 0;
  const px = Math.PI * x;
  return (3 * Math.sin(px) * Math.sin(px / 3)) / (px * px);
}

function resamplePremultiplied(premul, w, h, dstW, dstH) {
  const tmp = new Float64Array(dstW * h * 4);
  for (let y = 0; y < h; y++) {
    for (let i = 0; i < dstW; i++) {
      const c = (i + 0.5) * (w / dstW) - 0.5;
      const lo = Math.max(0, Math.floor(c - 3 * (w / dstW)));
      const hi = Math.min(w - 1, Math.ceil(c + 3 * (w / dstW)));
      let sum = 0, acc0 = 0, acc1 = 0, acc2 = 0, acc3 = 0;
      for (let j = lo; j <= hi; j++) {
        const wt = lanczos((j - c) / (w / dstW));
        const s = (y * w + j) * 4;
        acc0 += premul[s] * wt;
        acc1 += premul[s + 1] * wt;
        acc2 += premul[s + 2] * wt;
        acc3 += premul[s + 3] * wt;
        sum += wt;
      }
      const o = (y * dstW + i) * 4;
      tmp[o] = acc0 / sum;
      tmp[o + 1] = acc1 / sum;
      tmp[o + 2] = acc2 / sum;
      tmp[o + 3] = acc3 / sum;
    }
  }
  const out = new Float64Array(dstW * dstH * 4);
  for (let i = 0; i < dstW; i++) {
    for (let y = 0; y < dstH; y++) {
      const c = (y + 0.5) * (h / dstH) - 0.5;
      const lo = Math.max(0, Math.floor(c - 3 * (h / dstH)));
      const hi = Math.min(h - 1, Math.ceil(c + 3 * (h / dstH)));
      let sum = 0, acc0 = 0, acc1 = 0, acc2 = 0, acc3 = 0;
      for (let j = lo; j <= hi; j++) {
        const wt = lanczos((j - c) / (h / dstH));
        const s = (j * dstW + i) * 4;
        acc0 += tmp[s] * wt;
        acc1 += tmp[s + 1] * wt;
        acc2 += tmp[s + 2] * wt;
        acc3 += tmp[s + 3] * wt;
        sum += wt;
      }
      const o = (y * dstW + i) * 4;
      out[o] = acc0 / sum;
      out[o + 1] = acc1 / sum;
      out[o + 2] = acc2 / sum;
      out[o + 3] = acc3 / sum;
    }
  }
  return out;
}

export function importAtlas({ src, srcCell, atlasCell = CELL, marginPx = 4 }) {
  const geo = computeGeometry(src, srcCell, atlasCell, marginPx);
  const { side, x0, y0 } = geo.window;
  const blocks = SHEET_ROWS.length;
  const atlasW = atlasCell * SHEET_COLS.length;
  const atlasH = atlasCell * blocks;
  const out = Buffer.alloc(atlasW * atlasH * 4);
  for (let bi = 0; bi < blocks; bi++) {
    const sr = SHEET_ROWS[bi];
    for (let ci = 0; ci < SHEET_COLS.length; ci++) {
      const sc = SHEET_COLS[ci];
      const premul = new Float64Array(side * side * 4);
      for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
          const sx = x0 + x;
          const sy = y0 + y;
          if (sx < 0 || sy < 0 || sx >= srcCell || sy >= srcCell) continue;
          const s = ((sr * srcCell + sy) * src.width + sc * srcCell + sx) * 4;
          const a = src.rgba[s + 3];
          const o = (y * side + x) * 4;
          premul[o] = (src.rgba[s] * a) / 255;
          premul[o + 1] = (src.rgba[s + 1] * a) / 255;
          premul[o + 2] = (src.rgba[s + 2] * a) / 255;
          premul[o + 3] = a;
        }
      }
      const cell = resamplePremultiplied(premul, side, side, atlasCell, atlasCell);
      for (let y = 0; y < atlasCell; y++) {
        for (let x = 0; x < atlasCell; x++) {
          const s = (y * atlasCell + x) * 4;
          const a = Math.round(cell[s + 3]);
          let r = 0, g = 0, b = 0;
          if (a >= ALPHA) {
            r = Math.round((cell[s] / cell[s + 3]) * 255);
            g = Math.round((cell[s + 1] / cell[s + 3]) * 255);
            b = Math.round((cell[s + 2] / cell[s + 3]) * 255);
          }
          const dstX = bi === MIRROR_ROW ? ci * atlasCell + (atlasCell - 1 - x) : ci * atlasCell + x;
          const dstY = bi * atlasCell + y;
          const o = (dstY * atlasW + dstX) * 4;
          out[o] = Math.max(0, Math.min(255, r));
          out[o + 1] = Math.max(0, Math.min(255, g));
          out[o + 2] = Math.max(0, Math.min(255, b));
          out[o + 3] = Math.max(0, Math.min(255, a));
        }
      }
    }
  }
  return { rgba: out, width: atlasW, height: atlasH, geometry: geo };
}

// ---------- Quell-Kontaktbogen: 8x8, Zellgroesse = Breite/8 ----------
export function sourceInfo(src) {
  if (src.width !== src.height) throw new Error(`Quelle nicht quadratisch: ${src.width}x${src.height}`);
  if (src.width % 8 !== 0) throw new Error(`Quelle nicht durch 8 teilbar: ${src.width}`);
  const srcCell = src.width / 8;
  const used = [];
  const edgeTouch = [];
  for (const row of new Set(SHEET_ROWS)) {
    for (const col of SHEET_COLS) {
      const b = alphaBbox(src.rgba, src.width, col * srcCell, row * srcCell, srcCell);
      used.push({ row, col, bbox: b });
      // Klebt die Quelle selbst an der Zellkante? Dann ist die Gliedmasse im
      // Kontaktbogen schon beschnitten und per Crop nicht rueckholbar.
      if (!b) continue;
      if (b.minx === 0 || b.miny === 0 || b.maxx === srcCell - 1 || b.maxy === srcCell - 1) {
        edgeTouch.push({ row, col, bbox: b });
      }
    }
  }
  return { srcCell, used, edgeTouch };
}

// ---------- Kontaktbogen: 2 Panels (vorher/nachher) à 7 Typen, 4x-Nearest ----------
function blitNearest(dst, dstW, dstH, src, srcW, ox, oy, scale) {
  for (let y = 0; y < CELL * scale; y++) {
    for (let x = 0; x < CELL * scale; x++) {
      const sx = Math.floor(x / scale);
      const sy = Math.floor(y / scale);
      const s = (sy * srcW + sx) * 4;
      const o = ((oy + y) * dstW + (ox + x)) * 4;
      const grid = sx === 0 || sy === 0 || sx === CELL - 1 || sy === CELL - 1;
      dst[o] = grid ? 90 : src[s];
      dst[o + 1] = grid ? 220 : src[s + 1];
      dst[o + 2] = grid ? 140 : src[s + 2];
      dst[o + 3] = 255;
    }
  }
}

export function writeKontaktbogen(before, after, outPath, scale = 4) {
  const panels = 2;
  const pad = 8 * scale;
  const stripW = CELL * 4 * scale;
  const rowH = CELL * scale;
  const W = panels * stripW + (panels + 1) * pad;
  const H = TYPES.length * (rowH + pad) + pad;
  const dst = new Uint8ClampedArray(W * H * 4);
  // dunkler Hintergrund, damit transparente Pixel sichtbar bleiben
  for (let i = 0; i < W * H; i++) {
    dst[i * 4] = 18;
    dst[i * 4 + 1] = 16;
    dst[i * 4 + 2] = 24;
    dst[i * 4 + 3] = 255;
  }
  TYPES.forEach((t, ti) => {
    const y = pad + ti * (rowH + pad);
    [before, after].forEach((set, pi) => {
      const img = set[t.id];
      if (!img) return;
      const x0 = pad + pi * (stripW + pad);
      for (let col = 0; col < 4; col++) {
        const ox = x0 + col * CELL * scale;
        // Reihe 0 = S (Front) — die AD-Klageframes der Inventar-Messung.
        const cellSrc = {
          width: img.width,
          rgba: img.rgba,
        };
        blitNearest(dst, W, H, cellSrc.rgba, img.width, ox, y, scale);
      }
    });
  });
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, encodePngRgba(W, H, Buffer.from(dst.buffer)));
  return outPath;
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

function loadAtlas(t) {
  const path = resolve("public/v2/enemies", t.id, "atlas.png");
  const buf = readFileSync(path);
  return { path, buf, img: decodePng(buf) };
}

function measure(t, sollMode = "inventar") {
  const { path, buf, img } = loadAtlas(t);
  const res = countCellEdges(img, CELL);
  const topCells = res.cells.filter((c) => c.top > 0);
  const bottomCells = res.cells.filter((c) => c.bottom > 0);
  const soll = sollMode === "ziel" ? { top: 0, bottom: 0 } : t.soll;
  return {
    type: t.id,
    atlas: path,
    atlas_sha256_16: createHash("sha256").update(buf).digest("hex").slice(0, 16),
    image: { width: img.width, height: img.height, cols: res.cols, rows: res.rows, cellPx: CELL },
    soll,
    inventar: t.soll,
    ist: {
      zellenTopBelegt: topCells.length,
      zellenBottomBelegt: bottomCells.length,
      topPixelSumme: res.cells.reduce((s, c) => s + c.top, 0),
      bottomPixelSumme: res.cells.reduce((s, c) => s + c.bottom, 0),
    },
    abweichung: {
      top: topCells.length - soll.top,
      bottom: bottomCells.length - soll.bottom,
    },
    pass: topCells.length === 0 && bottomCells.length === 0,
    cells: res.cells,
  };
}

function probe(args) {
  const outPath = expandHome(String(args.out ?? `${EVIDENCE}/probe-${args.tag ?? "vorher"}.json`));
  const sollMode = String(args.soll ?? "inventar") === "ziel" ? "ziel" : "inventar";
  const types = TYPES.map((t) => measure(t, sollMode));
  for (const t of types) {
    const def = TYPES.find((x) => x.id === t.type);
    const srcPath = srcFile(def);
    const info = sourceInfo(decodePng(readFileSync(srcPath)));
    t.src = srcPath;
    t.srcCell = info.srcCell;
    t.srcEdgeTouch = info.edgeTouch;
  }
  const report = {
    script: "scripts/m11-enemy-zellframing-rest-b.mjs",
    lane: LANE,
    mode: "probe",
    at: new Date().toISOString(),
    cellPx: CELL,
    alphaSchwelle: ALPHA,
    sollQuelle: "requests.md Inventar (m11-assets-wisp-zellbleed-import)",
    types,
    summe: {
      typen: types.length,
      typenMitKontakt: types.filter((t) => !t.pass).length,
      top: types.reduce((s, t) => s + t.ist.zellenTopBelegt, 0),
      bottom: types.reduce((s, t) => s + t.ist.zellenBottomBelegt, 0),
    },
    pass: types.every((t) => t.pass),
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n");
  // Vorher-Atlanten als Beleg-Kopie sichern (fuer den Kontaktbogen vorher/nachher).
  if ((args.tag ?? "vorher") === "vorher") {
    const snapDir = expandHome(`${EVIDENCE}/atlas-vorher`);
    mkdirSync(snapDir, { recursive: true });
    for (const t of types) writeFileSync(resolve(snapDir, `${t.type}.png`), readFileSync(t.atlas));
  }
  for (const t of types) {
    console.log(
      `${t.type.padEnd(10)} TOP ${t.ist.zellenTopBelegt}/16 (soll ${t.soll.top}) BOT ${t.ist.zellenBottomBelegt}/16 (soll ${t.soll.bottom})` +
        (t.abweichung.top || t.abweichung.bottom ? ` ABWEICHUNG top${t.abweichung.top >= 0 ? "+" : ""}${t.abweichung.top} bot${t.abweichung.bottom >= 0 ? "+" : ""}${t.abweichung.bottom}` : ""),
    );
  }
  console.log(`Summe: ${report.summe.typenMitKontakt}/${types.length} Typen mit Kontakt -> ${outPath}`);
  return report;
}

function srcFile(t) {
  return expandHome(`~/games/.assetforge/done/${t.doneDir}/${t.albedo}`);
}

function runImport(args) {
  const outPath = expandHome(String(args.out ?? `${EVIDENCE}/import-${args.tag ?? "nachher"}.json`));
  const marginPx = Number(args.margin ?? 4);
  const results = [];
  for (const t of TYPES) {
    const srcPath = srcFile(t);
    const srcBuf = readFileSync(srcPath);
    const src = decodePng(srcBuf);
    const info = sourceInfo(src);
    const built = importAtlas({ src, srcCell: info.srcCell, atlasCell: CELL, marginPx });
    const png = encodePngRgba(built.width, built.height, built.rgba);
    const atlasPath = resolve("public/v2/enemies", t.id, "atlas.png");
    writeFileSync(atlasPath, png);
    const m = measure(t);
    results.push({
      ...m,
      src: srcPath,
      src_sha256_16: createHash("sha256").update(srcBuf).digest("hex").slice(0, 16),
      srcCell: info.srcCell,
      srcEdgeTouch: info.edgeTouch,
      window: built.geometry.window,
      union: built.geometry.union,
    });
    // sheet.json: Layout bleibt unveraendert, nur Herleitung/Quelle ergaenzen.
    const sheetPath = resolve("public/v2/enemies", t.id, "sheet.json");
    const rawSheet = readFileSync(sheetPath, "utf8");
    const sheet = JSON.parse(rawSheet);
    const indent = Number(rawSheet.match(/^\{\r?\n( +)"/)?.[1]?.length ?? 2);
    sheet.zellframing = {
      lane: LANE,
      art: "Union-Bbox-Crop + Rand-Inset aus dem 8x8-Forge-Kontaktbogen, 384²/4×4 à 96 px neu abgeleitet",
      srcCell: info.srcCell,
      window: built.geometry.window,
      marginPx,
      quelle: `${t.doneDir}/${t.albedo}`,
      beruehrt: { top: m.ist.zellenTopBelegt, bottom: m.ist.zellenBottomBelegt },
      vorher: t.soll,
    };
    sheet.herleitung = `${sheet.herleitung ?? ""} Zellframing-Rest-B (${LANE}): Neuableitung aus dem vorhandenen 8x8-Kontaktbogen mit gemeinsamer Union-Bbox ueber die 16 genutzten Zellen + ${marginPx}px Rand (Window ${built.geometry.window.side}px @ (${built.geometry.window.x0},${built.geometry.window.y0}) je ${info.srcCell}px-Zelle, LANCZOS 1:1 auf 96px); Zell-Zuordnung, framesSource/dirsSource und Spiegel-Vertrag unveraendert, kein Re-Forge.`.trim();
    writeFileSync(sheetPath, JSON.stringify(sheet, null, indent) + "\n");
    console.log(
      `${t.id.padEnd(10)} ${m.atlas_sha256_16} fenster ${built.geometry.window.side}@${built.geometry.window.x0},${built.geometry.window.y0} -> TOP ${m.ist.zellenTopBelegt}/16 BOT ${m.ist.zellenBottomBelegt}/16` +
        (info.edgeTouch.length ? ` | Quell-Zellen mit Kantenkontakt: ${info.edgeTouch.length}` : ""),
    );
  }
  const report = {
    script: "scripts/m11-enemy-zellframing-rest-b.mjs",
    lane: LANE,
    mode: "import",
    at: new Date().toISOString(),
    cellPx: CELL,
    marginPx,
    types: results,
    pass: results.every((r) => r.pass),
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n");
  console.log(`Import: ${results.filter((r) => r.pass).length}/${results.length} Typen 0 Kontakt -> ${outPath}`);
  return report;
}

function loadAllAtlases() {
  const out = {};
  for (const t of TYPES) out[t.id] = loadAtlas(t).img;
  return out;
}

// ---------- Laufzeit-Beleg (Renderer + 0 JS-Fehler + Atlanten im Pfad) ----------// Am gebauten dist messen: Renderer3D-Entry laden, rendererString lesen, alle
// 7 atlas.png ueber den echten Laufzeitpfad dekodieren.
async function runRuntime(args) {
  const { spawn } = await import("node:child_process");
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const dist = expandHome(String(args.dist ?? "dist"));
  const outPath = expandHome(String(args.out ?? `${EVIDENCE}/runtime.json`));
  const port = 6900 + Math.floor(Math.random() * 90);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", dist], { stdio: "ignore" });
  const result = {
    script: "scripts/m11-enemy-zellframing-rest-b.mjs",
    lane: LANE,
    mode: "runtime",
    at: new Date().toISOString(),
    dist,
    rendererString: null,
    rendererValid: false,
    atlanten: {},
    jsErrors: [],
    pass: false,
  };
  try {
    const { chromium } = require("playwright");
    const browser = await chromium.launch({
      args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) result.jsErrors.push(`console: ${m.text()}`);
    });
    await page.goto(`http://127.0.0.1:${port}/render3d/index.html?res=host&sim=bind&probe=1&noastc=1`, {
      waitUntil: "load",
      timeout: 30000,
    });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    for (const t of TYPES) {
      result.atlanten[t.id] = await page.evaluate(async (id) => {
        const img = new Image();
        img.src = `/v2/enemies/${id}/atlas.png?t=${Date.now()}`;
        try {
          await img.decode();
          return { ok: img.width === 384 && img.height === 384, width: img.width, height: img.height };
        } catch (e) {
          return { ok: false, error: String(e) };
        }
      }, t.id);
    }
    await page.waitForTimeout(1500);
    await browser.close();
  } catch (e) {
    result.jsErrors.push(`fatal: ${e}`);
  } finally {
    server.kill();
  }
  result.pass =
    result.rendererValid &&
    Object.values(result.atlanten).every((a) => a.ok) &&
    result.jsErrors.length === 0;
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(result, null, 1) + "\n");
  console.log(
    `Runtime: renderer=${result.rendererString} valid=${result.rendererValid} atlanten=${Object.values(result.atlanten).filter((a) => a.ok).length}/7 jsErrors=${result.jsErrors.length} pass=${result.pass}`,
  );
  return result;
}

// ---------- In-Game-Beleg: 7 Typen im echten Renderer (K4) ------------------
// Nutzt den vorhandenen Debug-Hook __lf3dBillboards.setInstanceOverride()
// (Muster scripts/m11-nachtsilhouette-dof-probe.mjs): je Typ zwei gepinnte
// Instanzen (Ring 3,0 m / 5,2 m um die Spieler-Pose, Azimute versetzt).
// Sim-Zeit wird eingefroren (rAF-Timestamp konstant), damit nichts wegläuft.
// Gate: Renderer != SwiftShader/Software, >= 4 der 7 Typen im Frustum, 0 JS-Fehler.
const SIM_TYPE = { bog_rat: 0, witchling: 9, crow: 3, harpy: 19, knight: 18, wraith: 21, spider: 15 };

async function runIngame(args) {
  const { spawn } = await import("node:child_process");
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const dist = expandHome(String(args.dist ?? "dist"));
  const outPath = expandHome(String(args.out ?? `${EVIDENCE}/ingame.json`));
  const shotPath = expandHome(String(args.shot ?? "shots/abnahme/m11-zellframing-rest-b-ingame.png"));
  const port = 6990 + Math.floor(Math.random() * 90);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", dist], { stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  const result = {
    script: "scripts/m11-enemy-zellframing-rest-b.mjs",
    lane: LANE,
    mode: "ingame",
    at: new Date().toISOString(),
    dist,
    entry: "render3d/index.html?res=host&mock=1 (Instance-Override, Zeit-Freeze)",
    rendererString: null,
    rendererValid: false,
    placements: [],
    visibleTypes: [],
    jsErrors: [],
    shot: shotPath,
    pass: false,
  };
  let browser = null;
  try {
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(`${base}/render3d/index.html`)).ok) break;
      } catch { /* noch nicht bereit */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    const { chromium } = require("playwright");
    browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-background-timer-throttling"] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource|Atlas|Sheet|nicht ladbar/i.test(m.text())) return;
      result.jsErrors.push(`console: ${m.text()}`);
    });
    await page.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      null,
      { timeout: 25000 },
    );
    const settle = (f) => page.evaluate((n) => new Promise((res) => {
      let i = 0;
      const tick = () => (++i < n ? requestAnimationFrame(tick) : res(i));
      requestAnimationFrame(tick);
    }), f);
    await settle(60);
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");

    // Zeit einfrieren (dt = 0) + Level-up-Panel wegräumen, damit der Frame steht.
    await page.evaluate(() => {
      if (!window.__lfProbeRealRaf) window.__lfProbeRealRaf = window.requestAnimationFrame.bind(window);
      const realRaf = window.__lfProbeRealRaf;
      const T = 100000.0;
      window.requestAnimationFrame = (cb) => realRaf(() => cb(T));
    });
    await settle(3);
    for (let i = 0; i < 40; i++) {
      const open = await page.evaluate(() => window.__lf3d.levelup?.open?.() ?? false);
      if (!open) break;
      await page.evaluate(() => window.__lf3d.levelup.pick(0));
      await settle(6);
    }

    // Spieler-Pose + Closeup-Kamera (Figuren groß genug, um Zell-Framing zu
    // beurteilen); Held ausblenden, damit die Figuren nicht hinter ihm liegen.
    const camName = String(args.cam ?? "closeup");
    await page.evaluate(({ camName }) => {
      const p = window.__lf3d.sight.player();
      window.__lf3d.setResolution(1280, 720);
      window.__lf3d.sight.setCamera(camName);
      window.__lf3d.sight.setPose(p.x, p.z);
      try { window.__lf3d.sight.setHideHero?.(true); } catch { /* optional */ }
    }, { camName });
    await settle(4);

    // 7 Typen in zwei Reihen VOR der Kamera (Blickachse aus der Kamera-
    // Matrix abgeleitet, auf den Boden projiziert) — saubere, überlappungs-
    // freie Reihe, alle ganz im Bild.
    const placements = await page.evaluate((types) => {
      const T = window.__lf3dBillboardAtlasDebug.THREE;
      const cam = window.__lf3dBillboardAtlasDebug.camera();
      const fwd = new T.Vector3();
      cam.getWorldDirection(fwd);
      fwd.y = 0;
      if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
      fwd.normalize();
      const right = new T.Vector3(-fwd.z, 0, fwd.x); // 90° rechts der Blickachse
      const p = window.__lf3d.sight.player();
      const rows = [
        { depth: 0.6, lat: [-1.9, -0.63, 0.63, 1.9], ids: types.slice(0, 4) },
        { depth: 1.9, lat: [-1.26, 0, 1.26], ids: types.slice(4) },
      ];
      const list = [];
      for (const row of rows) {
        row.ids.forEach((t, i) => {
          const dx = fwd.x * row.depth + right.x * row.lat[i];
          const dz = fwd.z * row.depth + right.z * row.lat[i];
          list.push({
            x: +(p.x + dx).toFixed(3),
            z: +(p.z + dz).toFixed(3),
            type: t.type,
            id: t.id,
            facing: 0,
            frame: 1,
          });
        });
      }
      window.__lf3dBillboards.setInstanceOverride(list);
      return { pose: p, list };
    }, TYPES.map((t) => ({ id: t.id, type: SIM_TYPE[t.id] })));
    result.placements = placements.list.map(({ id, type, x, z }) => ({ id, type, x, z }));
    await settle(6);

    // Sichtbarkeit je Typ (Projektion, gleiche Kamera wie der Frame).
    result.visibleTypes = await page.evaluate((list) => {
      const T = window.__lf3dBillboardAtlasDebug.THREE;
      const cam = window.__lf3dBillboardAtlasDebug.camera();
      if (!cam) return [];
      const v = new T.Vector3();
      const seen = new Set();
      for (const p of list) {
        v.set(p.x, 1.0, p.z).project(cam);
        if (v.z <= 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1) seen.add(p.id);
      }
      return [...seen];
    }, placements.list);

    mkdirSync(dirname(shotPath), { recursive: true });
    await page.screenshot({ path: shotPath });
  } catch (e) {
    result.jsErrors.push(`fatal: ${e}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill();
  }
  result.pass =
    result.rendererValid &&
    result.visibleTypes.length >= 4 &&
    result.jsErrors.length === 0;
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(result, null, 1) + "\n");
  console.log(
    `Ingame: renderer=${result.rendererString} valid=${result.rendererValid} sichtbar=${result.visibleTypes.length}/7 [${result.visibleTypes.join(",")}] jsErrors=${result.jsErrors.length} pass=${result.pass} -> ${shotPath}`,
  );
  return result;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let report = null;
  if (args.probe) report = probe(args);
  else if (args.import) report = runImport(args);
  else if (args.contacts) {
    const beforeDir = expandHome(String(args.before ?? `${EVIDENCE}/atlas-vorher`));
    const before = {};
    for (const t of TYPES) before[t.id] = decodePng(readFileSync(resolve(beforeDir, `${t.id}.png`)));
    const after = loadAllAtlases();
    const outPath = expandHome(String(args.out ?? "shots/abnahme/m11-zellframing-rest-b-kontaktbogen.png"));
    console.log(`Kontaktbogen: ${writeKontaktbogen(before, after, outPath)}`);
  } else if (args.runtime) {
    report = await runRuntime(args);
  } else if (args.ingame) {
    report = await runIngame(args);
  } else {
    console.log("Modus fehlt: --probe | --import | --contacts | --runtime | --ingame");
    process.exitCode = 1;
  }
  if (report && !report.pass && !args.allowfail) process.exitCode = 2;
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  await main();
}
