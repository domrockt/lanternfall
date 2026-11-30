#!/usr/bin/env node
// m11-wisp-zellbleed-import.mjs — Lane m11-assets-wisp-zellbleed-import.
//
// K1 (Probe): zählt je 96er-Zelle des wisp-Atlasses die opaken Pixel an der
// Zell-Oberkante (y=0) und -Unterkante (y=cellPx-1) und schreibt ein
// Soll/Ist-JSON. Befund-Quelle: AD-Re-Sichtung m11-assets-wisp-flame-op
// (13/16 TOP, 10/16 BOT); dieses Skript reproduziert ihn an der auf main
// gelandeten Ausgabe public/v2/enemies/wisp/atlas.png.
//
// Nur Pixel-Messung (kein FPS/Zeit) -> ohne flock.
//
//   node scripts/m11-wisp-zellbleed-import.mjs --probe \
//        --atlas public/v2/enemies/wisp/atlas.png \
//        --out ~/games/.evidence/m11-assets-wisp-zellbleed-import/probe-vorher.json
//
// PNG-Pfad: repo-eigen (zlib.inflateSync) — 8-bit RGB/RGBA, non-interlaced,
// wie scripts/m10-hazard-fairness.mjs.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { inflateSync } from "node:zlib";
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

// ---------- K1: Zellrand-Zählung ----------
const ALPHA = 8; // wie Forge-OP-Hygiene: RGB unter alpha<8 gilt als leer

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

function main() {
  const args = parseArgs(process.argv.slice(2));
  const atlasPath = expandHome(String(args.atlas ?? "public/v2/enemies/wisp/atlas.png"));
  const outPath = expandHome(String(args.out ?? "~/games/.evidence/m11-assets-wisp-zellbleed-import/probe-vorher.json"));
  const cellPx = Number(args.cell ?? 96);

  const buf = readFileSync(atlasPath);
  const img = decodePng(buf);
  const res = countCellEdges(img, cellPx);
  const topCells = res.cells.filter((c) => c.top > 0);
  const bottomCells = res.cells.filter((c) => c.bottom > 0);
  const report = {
    script: "scripts/m11-wisp-zellbleed-import.mjs",
    mode: "probe",
    at: new Date().toISOString(),
    atlas: atlasPath,
    sha256_16: createHash("sha256").update(buf).digest("hex").slice(0, 16),
    image: { width: img.width, height: img.height, cols: res.cols, rows: res.rows, cellPx },
    alphaSchwelle: ALPHA,
    soll: { topMax: 0, bottomMax: 0 },
    ist: {
      zellenTopBelegt: topCells.length,
      zellenBottomBelegt: bottomCells.length,
      topPixelSumme: res.cells.reduce((s, c) => s + c.top, 0),
      bottomPixelSumme: res.cells.reduce((s, c) => s + c.bottom, 0),
    },
    pass: topCells.length === 0 && bottomCells.length === 0,
    cells: res.cells,
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n");
  const line = `Zellen MIT Randkontakt: TOP ${topCells.length}/${res.cells.length}, BOT ${bottomCells.length}/${res.cells.length}` +
    ` (Pixel TOP ${report.ist.topPixelSumme}, BOT ${report.ist.bottomPixelSumme}) -> ${outPath}`;
  console.log(line);
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const report = main();
  if (process.argv.includes("--strict") && !report.pass) process.exitCode = 2;
}
