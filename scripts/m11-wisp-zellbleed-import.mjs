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

// ---------- K2: Import mit Zell-Bleed ----------
// Quelle: 8x8-Forge-Kontaktbogen (z. B. 2232² = 8 × 279 px), Atlas 4x4 à 96 px.
// Zell-Zuordnung (REBIND/m11-atlas-cell96, unverändert):
//   Atlas-Zeile 0 = Quell-Zeile 0 (S), 1 = Quell-Zeile 2 (W),
//   2 = Quell-Zeile 4 (N), 3 = Spiegel von Quell-Zeile 2 (W gespiegelt)
//   Atlas-Spalten = Quell-Spalten [0,2,4,6].
// Neu: ein GEMEINSAMES quadratisches Crop-Fenster über allen 16 Zellen
// (Union-Bbox + Rand) statt 16-px-Inset je Zelle. Damit bleibt der
// Frame-zu-Frame-Versatz (Schwebe-Bob) erhalten, und die Figur bekommt
// überall denselben Rand. Fenster außerhalb der Quell-Zelle = transparent.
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

export function computeGeometry(src, srcCell, atlasCell, marginPx) {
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
  let side = Math.max(contentW, contentH);
  let mSrc = 0;
  for (let i = 0; i < 3; i++) {
    mSrc = (marginPx * (side + 2 * mSrc)) / atlasCell;
  }
  side = Math.ceil(Math.max(contentW, contentH) + 2 * mSrc);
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
  // horizontal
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
  // vertical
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

export function importAtlas({ src, srcCell, atlasCell = 96, marginPx = 3, window = null }) {
  const geo = window ? { window, srcCell, atlasCell, marginPx } : computeGeometry(src, srcCell, atlasCell, marginPx);
  const { side, x0, y0 } = geo.window;
  const blocks = SHEET_ROWS.length;
  const atlasW = atlasCell * SHEET_COLS.length;
  const atlasH = atlasCell * blocks;
  const out = Buffer.alloc(atlasW * atlasH * 4);
  for (let bi = 0; bi < blocks; bi++) {
    const sr = SHEET_ROWS[bi];
    for (let ci = 0; ci < SHEET_COLS.length; ci++) {
      const sc = SHEET_COLS[ci];
      // Fenster in Quell-Zell-Koordinaten; außerhalb der Zelle wird transparent gepolstert.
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

function probe(args) {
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

// K3: Sicht-Belege für die AD — 4×-Kontaktbogen mit Zellgitter und
// Composite der Frames 1–3 (Reihe 0 = S, die AD-Klageframes).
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
      sheet[o + 3] = img.rgba[s + 3];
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
      comp[o + 3] = img.rgba[s + 3];
    }
  }
  const compPath = `${prefix}-frames-1-3.png`;
  writeFileSync(compPath, encodePngRgba(CW, CH, Buffer.from(comp.buffer)));
  return [sheetPath, compPath];
}

// ---------- K3: Laufzeit-Beleg (Renderer + 0 JS-Fehler + Atlas im Pfad) ----------
// Der Abnahme-Punkt „0 JS-Fehler, iGPU-Renderer-Pflicht" wird am gebauten dist
// gemessen: Renderer3D-Entry laden, rendererString lesen, atlas.png über den
// echten Laufzeitpfad /v2/enemies/wisp/atlas.png dekodieren.
async function runRuntime(args) {
  const { spawn } = await import("node:child_process");
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const dist = expandHome(String(args.dist ?? "dist"));
  const outPath = expandHome(String(args.out ?? "~/games/.evidence/m11-assets-wisp-zellbleed-import/runtime.json"));
  const port = 6700 + Math.floor(Math.random() * 200);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", dist], {
    stdio: "ignore",
  });
  const result = {
    script: "scripts/m11-wisp-zellbleed-import.mjs",
    mode: "runtime",
    at: new Date().toISOString(),
    dist,
    rendererString: null,
    rendererValid: false,
    atlasServed: false,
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
    result.atlasServed = await page.evaluate(async () => {
      const img = new Image();
      img.src = `/v2/enemies/wisp/atlas.png?t=${Date.now()}`;
      await img.decode();
      return img.width === 384 && img.height === 384;
    });
    await page.waitForTimeout(1500);
    await browser.close();
  } catch (e) {
    result.jsErrors.push(`fatal: ${e}`);
  } finally {
    server.kill();
  }
  result.pass = result.rendererValid && result.atlasServed && result.jsErrors.length === 0;
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(result, null, 1) + "\n");
  console.log(`Runtime: renderer=${result.rendererString} valid=${result.rendererValid} atlas=${result.atlasServed} jsErrors=${result.jsErrors.length} pass=${result.pass}`);
  return result;
}

function runImport(args) {  const srcPath = expandHome(String(args.src ?? "/home/ai/games/.assetforge/done/20261130-151029-wisp-f83d/wisp_albedo_flame.png"));
  const atlasPath = expandHome(String(args.atlas ?? "public/v2/enemies/wisp/atlas.png"));
  const outPath = expandHome(String(args.out ?? "~/games/.evidence/m11-assets-wisp-zellbleed-import/probe-nachher.json"));
  const srcCell = Number(args.srccell ?? 279);
  const atlasCell = Number(args.cell ?? 96);
  const marginPx = Number(args.margin ?? 4);
  const window = args.win ? (() => {
    const [x0, y0, side] = String(args.win).split(",").map(Number);
    return { x0, y0, side };
  })() : null;

  const srcBuf = readFileSync(srcPath);
  const src = decodePng(srcBuf);
  const built = importAtlas({ src, srcCell, atlasCell, marginPx, window });
  const png = encodePngRgba(built.width, built.height, built.rgba);
  writeFileSync(atlasPath, png);

  // Nachher-Messung direkt am geschriebenen PNG (gleicher Weg wie die Probe)
  const atlasBuf = readFileSync(atlasPath);
  const img = decodePng(atlasBuf);
  const res = countCellEdges(img, atlasCell);
  const topCells = res.cells.filter((c) => c.top > 0);
  const bottomCells = res.cells.filter((c) => c.bottom > 0);
  const report = {
    script: "scripts/m11-wisp-zellbleed-import.mjs",
    mode: "import",
    at: new Date().toISOString(),
    src: srcPath,
    src_sha256_16: createHash("sha256").update(srcBuf).digest("hex").slice(0, 16),
    srcCell,
    atlas: atlasPath,
    atlas_sha256_16: createHash("sha256").update(atlasBuf).digest("hex").slice(0, 16),
    image: { width: img.width, height: img.height, cols: res.cols, rows: res.rows, cellPx: atlasCell },
    window: built.geometry.window,
    marginPx,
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
  if (args.contacts !== undefined) {
    const prefix = args.contacts === "true" ? "shots/abnahme/m11-wisp-zellbleed" : String(args.contacts);
    report.contacts = writeContacts(img, prefix);
  }
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n");
  console.log(`Import: ${report.atlas_sha256_16} Fenster ${JSON.stringify(built.geometry.window)}`);
  console.log(`Zellen MIT Randkontakt: TOP ${topCells.length}/16, BOT ${bottomCells.length}/16` +
    ` (Pixel TOP ${report.ist.topPixelSumme}, BOT ${report.ist.bottomPixelSumme}) -> ${outPath}`);
  return report;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.probe) return probe(args);
  if (args.runtime) return runRuntime(args).then((r) => { if (!r.pass) process.exitCode = 2; return r; });
  return runImport(args);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const report = await main();
  if (process.argv.includes("--strict") && report && !report.pass) process.exitCode = 2;
}
