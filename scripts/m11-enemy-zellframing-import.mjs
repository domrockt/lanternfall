#!/usr/bin/env node
// m11-enemy-zellframing-import.mjs — Lane m11-assets-zellframing-top6.
//
// Systemweites Zell-Framing der 96er-Gegner-Atlanten: die Figuren schneiden an der
// Zellkante an (TOP/BOT-Kontakt). Eigenstaendige, parametrisierte Kopie des
// erprobten Werkzeugs scripts/m11-wisp-zellbleed-import.mjs (Lane
// m11-assets-wisp-zellbleed-import, 0/16 Zellen nach dem Fix). Das wisp-Original
// bleibt unveraendert.
//
// Kette fuer die Humanoid-16-Typen (banshee, skeleton, scarecrow, cultist,
// bogzombie, golem) — identisch zur abgenommenen Ableitung
// (m11-render3d-humanoid16-rebind, m11-atlas-cell96):
//   <typ>_albedo.png (8x8-Kontaktbogen, Zellen ~275-281 px)
//     -> je genutzter Zelle 16-px-Inset-Crop (gegen Zellueberlauf)
//     -> LANCZOS auf 128 px  = 512²-Zwischenableitung (freigegebener Stand)
//     -> NEU: gemeinsames quadratisches Crop-Fenster = Union-Bbox + Rand
//        (im 128er-Massstab) -> 96 px  = 384²-Atlas, 4x4 Zellen
//   Zeilen [0,2,4] + mirror(2), Spalten [0,2,4,6] — REBIND/m11-atlas-cell96
//   (cellPx 96, 4x4) UNVERAENDERT.
//
// Nur Pixel-Messung (kein FPS/Zeit) -> ohne flock.
//
// Modi:
//   --probe   --type <t> [--atlas <png>] [--out <json>] [--contacts <prefix>]
//   --import  --type <t> [--margin N] [--inset N] [--out <json>] [--contacts <prefix>]
//   --check   --type <t>   (512er-Kette gegen den Ist-Atlas: RMSE der unveraenderten
//                           Ableitung — belegt, dass die Kette reproduziert)
//   --all     --types a,b,c mit --probe: Sammel-Gate (JSON-Liste, Exit 2 wenn FAIL)
//
// PNG-Pfad: repo-eigen (zlib) — 8-bit RGB/RGBA, non-interlaced.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { inflateSync, deflateSync } from "node:zlib";
import { createHash } from "node:crypto";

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

const ALPHA = 8; // wie Forge-OP-Hygiene: RGB unter alpha<8 gilt als leer

// ---------- Zellrand-Zählung (Gate) ----------
export function countCellEdges(img, cellPx) {
  const { width, height, rgba } = img;
  const cols = Math.floor(width / cellPx);
  const rows = Math.floor(height / cellPx);
  const cells = [];
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const ox = cx * cellPx;
      const oy = cy * cellPx;
      let top = 0, bottom = 0, opaque = 0;
      let minx = cellPx, miny = cellPx, maxx = -1, maxy = -1;
      for (let y = 0; y < cellPx; y++) {
        for (let x = 0; x < cellPx; x++) {
          const a = rgba[((oy + y) * width + ox + x) * 4 + 3];
          if (a >= ALPHA) {
            opaque++;
            if (y === 0) top++;
            if (y === cellPx - 1) bottom++;
            if (x < minx) minx = x;
            if (x > maxx) maxx = x;
            if (y < miny) miny = y;
            if (y > maxy) maxy = y;
          }
        }
      }
      cells.push({
        cell: cy * cols + cx, row: cy, col: cx, top, bottom, opaque,
        bbox: maxx < 0 ? null : { minx, miny, maxx, maxy, w: maxx - minx + 1, h: maxy - miny + 1 },
        rand: maxx < 0 ? null : { top: miny, bottom: cellPx - 1 - maxy, left: minx, right: cellPx - 1 - maxx },
      });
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

// ---------- Resampling (premultipliziertes Alpha) ----------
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
      let sum = 0, a0 = 0, a1 = 0, a2 = 0, a3 = 0;
      for (let j = lo; j <= hi; j++) {
        const wt = lanczos((j - c) / (w / dstW));
        const s = (y * w + j) * 4;
        a0 += premul[s] * wt;
        a1 += premul[s + 1] * wt;
        a2 += premul[s + 2] * wt;
        a3 += premul[s + 3] * wt;
        sum += wt;
      }
      const o = (y * dstW + i) * 4;
      tmp[o] = a0 / sum;
      tmp[o + 1] = a1 / sum;
      tmp[o + 2] = a2 / sum;
      tmp[o + 3] = a3 / sum;
    }
  }
  const out = new Float64Array(dstW * dstH * 4);
  for (let i = 0; i < dstW; i++) {
    for (let y = 0; y < dstH; y++) {
      const c = (y + 0.5) * (h / dstH) - 0.5;
      const lo = Math.max(0, Math.floor(c - 3 * (h / dstH)));
      const hi = Math.min(h - 1, Math.ceil(c + 3 * (h / dstH)));
      let sum = 0, a0 = 0, a1 = 0, a2 = 0, a3 = 0;
      for (let j = lo; j <= hi; j++) {
        const wt = lanczos((j - c) / (h / dstH));
        const s = (j * dstW + i) * 4;
        a0 += tmp[s] * wt;
        a1 += tmp[s + 1] * wt;
        a2 += tmp[s + 2] * wt;
        a3 += tmp[s + 3] * wt;
        sum += wt;
      }
      const o = (y * dstW + i) * 4;
      out[o] = a0 / sum;
      out[o + 1] = a1 / sum;
      out[o + 2] = a2 / sum;
      out[o + 3] = a3 / sum;
    }
  }
  return out;
}

// ---------- 512er-Zwischenableitung (abgenommene Humanoid-16-Kette) ----------
export const SHEET_ROWS = [0, 2, 4];
export const SHEET_COLS = [0, 2, 4, 6];
export const MIRROR_ROW = 3;

/**
 * Baut die 512²-Zwischenableitung: je Quellzelle 16-px-Inset-Crop -> LANCZOS auf
 * `outCell` (Default 128). Reihe 3 = horizontales Spiegelbild von Reihe 1 (W).
 */
export function buildSheet512(albedo, { inset = 0, outCell = 128 } = {}) {
  const srcCell = Math.floor(albedo.width / 8);
  const blocks = 4;
  const W = outCell * 4;
  const out = Buffer.alloc(W * W * 4);
  const rows = [SHEET_ROWS[0], SHEET_ROWS[1], SHEET_ROWS[2], SHEET_ROWS[1]];
  for (let bi = 0; bi < blocks; bi++) {
    const sr = rows[bi];
    for (let ci = 0; ci < SHEET_COLS.length; ci++) {
      const sc = SHEET_COLS[ci];
      const side = srcCell - 2 * inset;
      const premul = new Float64Array(side * side * 4);
      for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
          const s = ((sr * srcCell + inset + y) * albedo.width + sc * srcCell + inset + x) * 4;
          const a = albedo.rgba[s + 3];
          const o = (y * side + x) * 4;
          premul[o] = (albedo.rgba[s] * a) / 255;
          premul[o + 1] = (albedo.rgba[s + 1] * a) / 255;
          premul[o + 2] = (albedo.rgba[s + 2] * a) / 255;
          premul[o + 3] = a;
        }
      }
      const cell = resamplePremultiplied(premul, side, side, outCell, outCell);
      for (let y = 0; y < outCell; y++) {
        for (let x = 0; x < outCell; x++) {
          const s = (y * outCell + x) * 4;
          const a = Math.round(cell[s + 3]);
          let r = 0, g = 0, b = 0;
          if (a >= ALPHA && cell[s + 3] > 0) {
            r = Math.round((cell[s] / cell[s + 3]) * 255);
            g = Math.round((cell[s + 1] / cell[s + 3]) * 255);
            b = Math.round((cell[s + 2] / cell[s + 3]) * 255);
          }
          const dstX = ci * outCell + x;
          const dstY = bi * outCell + y;
          const o = (dstY * W + dstX) * 4;
          out[o] = Math.max(0, Math.min(255, r));
          out[o + 1] = Math.max(0, Math.min(255, g));
          out[o + 2] = Math.max(0, Math.min(255, b));
          out[o + 3] = Math.max(0, Math.min(255, a));
        }
      }
    }
  }
  return { rgba: out, width: W, height: W, srcCell, inset, outCell };
}

// ---------- Union-Bbox + gemeinsames Fenster ----------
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

export function computeGeometry(src, srcCell, atlasCell, marginPx) {
  let ux0 = Infinity, uy0 = Infinity, ux1 = -Infinity, uy1 = -Infinity;
  const cols = Math.floor(src.width / srcCell);
  const rows = Math.floor(src.height / srcCell);
  for (let br = 0; br < rows; br++) {
    for (let bc = 0; bc < cols; bc++) {
      const b = alphaBbox(src.rgba, src.width, bc * srcCell, br * srcCell, srcCell);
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

export function importAtlas({ sheet, srcCell, atlasCell = 96, marginPx = 4, window = null }) {
  const geo = window ? { window, srcCell, atlasCell, marginPx } : computeGeometry(sheet, srcCell, atlasCell, marginPx);
  const { side, x0, y0 } = geo.window;
  const atlasW = atlasCell * SHEET_COLS.length;
  const atlasH = atlasCell * 4;
  const out = Buffer.alloc(atlasW * atlasH * 4);
  for (let bi = 0; bi < 4; bi++) {
    for (let ci = 0; ci < SHEET_COLS.length; ci++) {
      const premul = new Float64Array(side * side * 4);
      for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
          const sx = x0 + x;
          const sy = y0 + y;
          if (sx < 0 || sy < 0 || sx >= srcCell || sy >= srcCell) continue;
          const srcRow = bi === MIRROR_ROW ? 1 : bi;
          const s = ((srcRow * srcCell + sy) * sheet.width + ci * srcCell + sx) * 4;
          const a = sheet.rgba[s + 3];
          const o = (y * side + x) * 4;
          premul[o] = (sheet.rgba[s] * a) / 255;
          premul[o + 1] = (sheet.rgba[s + 1] * a) / 255;
          premul[o + 2] = (sheet.rgba[s + 2] * a) / 255;
          premul[o + 3] = a;
        }
      }
      const cell = resamplePremultiplied(premul, side, side, atlasCell, atlasCell);
      for (let y = 0; y < atlasCell; y++) {
        for (let x = 0; x < atlasCell; x++) {
          const s = (y * atlasCell + x) * 4;
          const a = Math.round(cell[s + 3]);
          let r = 0, g = 0, b = 0;
          if (a >= ALPHA && cell[s + 3] > 0) {
            r = Math.round((cell[s] / cell[s + 3]) * 255);
            g = Math.round((cell[s + 1] / cell[s + 3]) * 255);
            b = Math.round((cell[s + 2] / cell[s + 3]) * 255);
          }
          const dstX = bi === MIRROR_ROW ? ci * atlasCell + (atlasCell - 1 - x) : ci * atlasCell + x;
          const o = ((bi * atlasCell + y) * atlasW + dstX) * 4;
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

// ---------- Sicht-Belege ----------
function writeContacts(img, prefix) {
  const S = 4;
  const W = img.width * S;
  const sheet = new Uint8ClampedArray(W * W * 4);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const sx = Math.floor(x / S);
      const sy = Math.floor(y / S);
      const s = (sy * img.width + sx) * 4;
      const o = (y * W + x) * 4;
      const grid = sx % 96 === 0 || sy % 96 === 0;
      sheet[o] = grid ? 90 : img.rgba[s];
      sheet[o + 1] = grid ? 220 : img.rgba[s + 1];
      sheet[o + 2] = grid ? 140 : img.rgba[s + 2];
      sheet[o + 3] = 255;
    }
  }
  const sheetPath = `${prefix}-atlas-4x.png`;
  mkdirSync(dirname(sheetPath), { recursive: true });
  writeFileSync(sheetPath, encodePngRgba(W, W, Buffer.from(sheet.buffer)));

  const F = 6;
  const CW = 96 * 3 * F;
  const CH = 96 * F;
  const comp = new Uint8ClampedArray(CW * CH * 4);
  for (let y = 0; y < CH; y++) {
    for (let x = 0; x < CW; x++) {
      const col = 1 + Math.floor(x / (96 * F));
      const cx = Math.floor((x % (96 * F)) / F);
      const cy = Math.floor(y / F);
      const s = (cy * img.width + (col * 96 + cx)) * 4;
      const o = (y * CW + x) * 4;
      comp[o] = img.rgba[s];
      comp[o + 1] = img.rgba[s + 1];
      comp[o + 2] = img.rgba[s + 2];
      comp[o + 3] = 255;
    }
  }
  const compPath = `${prefix}-frames-1-3.png`;
  writeFileSync(compPath, encodePngRgba(CW, CH, Buffer.from(comp.buffer)));
  return [sheetPath, compPath];
}

// ---------- Typ-Metadaten ----------
export const TYPEN = {
  banshee: { doneDir: "20261129-053532-banshee-dad2", albedo: "banshee_albedo.png", menschlich: true },
  skeleton: { doneDir: "20261129-051105-skeleton-b60e", albedo: "skeleton_albedo.png", menschlich: true },
  scarecrow: { doneDir: "20261129-061235-scarecrow-29e7", albedo: "scarecrow_albedo.png", menschlich: false },
  cultist: { doneDir: "20261129-045757-cultist-f8f1", albedo: "cultist_albedo.png", menschlich: true },
  bogzombie: { doneDir: "20261129-033716-bogzombie-553f", albedo: "bogzombie_albedo.png", menschlich: false },
  golem: { doneDir: "20261129-061757-golem-32af", albedo: "golem_albedo.png", menschlich: false },
  // bog_rat: KEIN Forge-done-Dir (nur Probe-faehig, kein Import) — Briefing-Tabelle
  // nennt bog_rat 14/16, der Job-Record/die Claims nennen bogzombie 15/13.
  bog_rat: { doneDir: null, albedo: null, menschlich: false },
};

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

const EVID = "~/games/.evidence/m11-assets-zellframing-top6";

function typeInfo(type, args) {
  const meta = TYPEN[type];
  if (!meta && !args.src && !args.atlas) throw new Error(`Unbekannter Typ: ${type}`);  const src = args.src
    ? expandHome(String(args.src))
    : meta?.doneDir
      ? `/home/ai/games/.assetforge/done/${meta.doneDir}/${meta.albedo}`
      : null;
  return {
    meta,
    atlas: expandHome(String(args.atlas ?? `public/v2/enemies/${type}/atlas.png`)),
    src,
  };
}

function measure(report, img, cellPx) {
  const res = countCellEdges(img, cellPx);
  const top = res.cells.filter((c) => c.top > 0).length;
  const bot = res.cells.filter((c) => c.bottom > 0).length;
  report.image = { width: img.width, height: img.height, cols: res.cols, rows: res.rows, cellPx };
  report.soll = { topMax: 0, bottomMax: 0 };
  report.ist = {
    zellenTopBelegt: top,
    zellenBottomBelegt: bot,
    zellen: res.cells.length,
    topPixelSumme: res.cells.reduce((s, c) => s + c.top, 0),
    bottomPixelSumme: res.cells.reduce((s, c) => s + c.bottom, 0),
    minRandTop: Math.min(...res.cells.map((c) => c.rand?.top ?? 0)),
    minRandBottom: Math.min(...res.cells.map((c) => c.rand?.bottom ?? 0)),
    minRandLeft: Math.min(...res.cells.map((c) => c.rand?.left ?? 0)),
    minRandRight: Math.min(...res.cells.map((c) => c.rand?.right ?? 0)),
  };
  report.pass = top === 0 && bot === 0;
  report.cells = res.cells;
  return report;
}

function probe(args, types) {
  const cellPx = Number(args.cell ?? 96);
  const outPath = expandHome(String(args.out ?? `${EVID}/probe.json`));
  const reports = [];
  for (const type of types) {
    const { atlas } = typeInfo(type, args);
    const buf = readFileSync(atlas);
    const img = decodePng(buf);
    const report = {
      script: "scripts/m11-enemy-zellframing-import.mjs",
      mode: "probe",
      at: new Date().toISOString(),
      typ: type,
      atlas,
      sha256_16: createHash("sha256").update(buf).digest("hex").slice(0, 16),
    };
    measure(report, img, cellPx);
    if (args.contacts !== undefined) {
      const base = String(args.contacts);
      report.contacts = writeContacts(img, types.length === 1 ? base : `${base}-${type}`);
    }
    reports.push(report);
  }
  const payload = types.length === 1 ? reports[0] : {
    script: "scripts/m11-enemy-zellframing-import.mjs",
    mode: "probe-all",
    at: new Date().toISOString(),
    pass: reports.every((r) => r.pass),
    typen: reports,
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(payload, null, 1) + "\n");
  for (const r of reports) {
    console.log(`${r.typ}: TOP ${r.ist.zellenTopBelegt}/${r.ist.zellen} BOT ${r.ist.zellenBottomBelegt}/${r.ist.zellen}` +
      ` (px ${r.ist.topPixelSumme}/${r.ist.bottomPixelSumme}) -> ${outPath}`);
  }
  return payload;
}

function check(args) {
  // Reproduzierbarkeit: 512er-Kette + unveraenderte 0,75x-Downscale gegen Ist-Atlas.
  const type = String(args.type);
  const { atlas, src } = typeInfo(type, args);
  const srcBuf = readFileSync(src);
  const albedo = decodePng(srcBuf);
  const sheet = buildSheet512(albedo, { inset: Number(args.inset ?? 16), outCell: 128 });
  const plain = importAtlas({
    sheet, srcCell: 128, atlasCell: 96, marginPx: 0,
    window: { x0: 0, y0: 0, side: 128 },
  });
  const cur = decodePng(readFileSync(atlas));
  const n = Math.min(plain.rgba.length, cur.rgba.length);
  let se = 0, sa = 0;
  for (let i = 0; i < n; i += 4) {
    for (let k = 0; k < 3; k++) {
      const d = plain.rgba[i + k] - cur.rgba[i + k];
      se += d * d;
      sa += Math.abs(d);
    }
  }
  const px = n / 4;
  const report = {
    mode: "check", typ: type, src, srcCell: sheet.srcCell, inset: sheet.inset,
    rmse: Math.sqrt(se / (px * 3)), mae: sa / (px * 3), pass: Math.sqrt(se / (px * 3)) <= 8,
  };
  console.log(`${type}: RMSE ${report.rmse.toFixed(2)}/255 MAE ${report.mae.toFixed(2)} (Quelle ${report.srcCell}px, Inset ${sheet.inset})`);
  return report;
}

function runImport(args, types) {
  const atlasCell = Number(args.cell ?? 96);
  const marginPx = Number(args.margin ?? 4);
  const inset = Number(args.inset ?? 0);
  const outPath = expandHome(String(args.out ?? `${EVID}/import.json`));
  const reports = [];
  for (const type of types) {
    const { atlas, src } = typeInfo(type, args);
    const srcBuf = readFileSync(src);
    const albedo = decodePng(srcBuf);
    const sheet = buildSheet512(albedo, { inset, outCell: 128 });
    const built = importAtlas({ sheet, srcCell: 128, atlasCell, marginPx });
    const png = encodePngRgba(built.width, built.height, built.rgba);
    writeFileSync(atlas, png);

    const atlasBuf = readFileSync(atlas);
    const img = decodePng(atlasBuf);
    const report = {
      script: "scripts/m11-enemy-zellframing-import.mjs",
      mode: "import",
      at: new Date().toISOString(),
      typ: type,
      src,
      src_sha256_16: createHash("sha256").update(srcBuf).digest("hex").slice(0, 16),
      srcCell: sheet.srcCell,
      inset,
      atlas,
      atlas_sha256_16: createHash("sha256").update(atlasBuf).digest("hex").slice(0, 16),
      window: built.geometry.window,
      union: built.geometry.union,
      marginPx,
    };
    measure(report, img, atlasCell);
    if (args.contacts !== undefined) {
      const base = String(args.contacts);
      report.contacts = writeContacts(img, types.length === 1 ? base : `${base}-${type}`);
    }
    if (args.sheet !== undefined && args.sheet !== "false") {
      const sheetPath = expandHome(String(args.sheet === "true" ? `public/v2/enemies/${type}/sheet.json` : args.sheet));
      const meta = JSON.parse(readFileSync(sheetPath, "utf8"));
      meta.framing = {
        mode: "union-bbox+rand (m11-assets-zellframing-top6)",
        marginPx,
        window512: built.geometry.window,
        union512: built.geometry.union,
        insetAlbedoPx: inset,
        herkunft: "scripts/m11-enemy-zellframing-import.mjs --import",
      };
      writeFileSync(sheetPath, JSON.stringify(meta, null, 2) + "\n");
      report.sheet = sheetPath;
    }
    reports.push(report);
    console.log(`${type}: Fenster ${JSON.stringify(built.geometry.window)} ATL ${report.atlas_sha256_16} ` +
      `TOP ${report.ist.zellenTopBelegt}/${report.ist.zellen} BOT ${report.ist.zellenBottomBelegt}/${report.ist.zellen} pass=${report.pass}`);
  }
  const payload = types.length === 1 ? reports[0] : {
    script: "scripts/m11-enemy-zellframing-import.mjs",
    mode: "import-all",
    at: new Date().toISOString(),
    pass: reports.every((r) => r.pass),
    typen: reports,
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(payload, null, 1) + "\n");
  return payload;
}


// ---------- Laufzeit-Beleg (Renderer + 0 JS-Fehler + Atlanten im Spielpfad) ----------
// Der Abnahme-Punkt „0 JS-Fehler, iGPU-Renderer-Pflicht" wird am gebauten dist
// gemessen: render3d-Entry laden, rendererString lesen, alle Typ-Atlanten über den
// echten Laufzeitpfad /v2/enemies/<typ>/atlas.png dekodieren.
async function runRuntime(args, types) {
  const { spawn } = await import("node:child_process");
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const dist = expandHome(String(args.dist ?? "dist"));
  const outPath = expandHome(String(args.out ?? `${EVID}/runtime.json`));
  const port = 6700 + Math.floor(Math.random() * 200);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", dist], {
    stdio: "ignore",
  });
  const result = {
    script: "scripts/m11-enemy-zellframing-import.mjs",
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
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
        result.jsErrors.push(`console: ${m.text()}`);
      }
    });
    await page.goto(`http://127.0.0.1:${port}/render3d/index.html?res=host&sim=bind&probe=1&noastc=1`, {
      waitUntil: "load",
      timeout: 30000,
    });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    result.atlanten = await page.evaluate(async (typen) => {
      const out = {};
      for (const t of typen) {
        const img = new Image();
        img.src = `/v2/enemies/${t}/atlas.png?t=${Date.now()}`;
        try {
          await img.decode();
          out[t] = { ok: img.width === 384 && img.height === 384, w: img.width, h: img.height };
        } catch {
          out[t] = { ok: false, error: "decode failed" };
        }
      }
      return out;
    }, types);
    await page.waitForTimeout(1500);
    await browser.close();
  } catch (e) {
    result.jsErrors.push(`fatal: ${e}`);
  } finally {
    server.kill();
  }
  const alleOk = types.every((t) => result.atlanten[t]?.ok);
  result.pass = result.rendererValid && alleOk && result.jsErrors.length === 0;
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(result, null, 1) + "\n");
  console.log(`Runtime: renderer=${result.rendererString} valid=${result.rendererValid} ` +
    `atlanten=${JSON.stringify(Object.fromEntries(Object.entries(result.atlanten).map(([k, v]) => [k, v.ok])))} ` +
    `jsErrors=${result.jsErrors.length} pass=${result.pass}`);
  return result;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const types = String(args.types ?? args.type ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!types.length) throw new Error("--type <t> oder --types a,b,c fehlt");
  if (args.probe) return probe(args, types);
  if (args.runtime) return runRuntime(args, types);
  if (args.check) return check(args);
  return runImport(args, types);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const report = await main();
  if (process.argv.includes("--strict") && report && !report.pass) process.exitCode = 2;
}
