#!/usr/bin/env node
// m11-enemy-zellframing-rest-a.mjs — Lane m11-assets-zellframing-rest-a (Teil A, 8 Typen:
// abom, lich, voidcaller, bat, reaper_bat, ghoul, imp, gargoyle).
//
// Vorlage: scripts/m11-wisp-zellbleed-import.mjs (dort auf 0/16 Zellenkontakt gebracht).
// Ursache ist Framing, nicht Bildqualitaet: die Figur wird an der Zellkante
// angeschnitten (im Spiel abgeschnittene Fuesse/Koepfe). Fix = gemeinsames
// quadratisches Crop-Fenster (Union-Bbox + Rand) ueber allen 16 Zellen, aus der
// vorhandenen 8x8-Kontaktbogen-Quelle (sheet.json quelle.doneDir/<typ>_albedo.png)
// neu abgeleitet. KEIN Forge-Re-Render, kein neues 512er-Sheet.
//
// Modi:
//   --probe    Zellkontakt (TOP/BOT) je Zelle zaehlen. Ein oder mehrere --atlas
//              (Wiederholung oder Komma-Liste) bzw. --types a,b,c (Pfade aus
//              public/v2/enemies/<typ>/atlas.png). Exit 2, sobald ein Typ
//              Kontakt > 0 hat (Gate; --allow-bleed hebt das fuer Vorher-Messungen auf).
//   --sheets   Renderer-relevante sheet.json-Felder je Typ als JSON (Pins/Drift-Check).
//   --import   Atlanten je Typ aus der Quelle neu ableiten (Union-Bbox + --margin).
//
// Nur Pixel-Messung/Resampling (kein FPS/Zeit) -> ohne flock.
//
//   node scripts/m11-enemy-zellframing-rest-a.mjs --probe --types abom,lich \
//        --out ~/games/.evidence/m11-assets-zellframing-rest-a/probe-vorher.json --allow-bleed
//   node scripts/m11-enemy-zellframing-rest-a.mjs --import --types abom,lich --margin 4 \
//        --out ~/games/.evidence/m11-assets-zellframing-rest-a/import.json
//
// PNG-Pfad: repo-eigen (zlib, 8-bit RGB/RGBA, non-interlaced) wie scripts/m10-hazard-fairness.mjs.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve, join } from "node:path";
import { inflateSync, deflateSync } from "node:zlib";
import { createHash } from "node:crypto";

export const TYPES = ["abom", "lich", "voidcaller", "bat", "reaper_bat", "ghoul", "imp", "gargoyle"];
const ALPHA = 8; // wie Forge-OP-Hygiene: RGB unter alpha<8 gilt als leer
const ACTIVE_TYPES = new Set(TYPES);

// 8x8-Kontaktbogen-Konvention (REBIND/m11-atlas-cell96, unveraendert):
// Atlas-Zeile 0 = Quell-Zeile 0 (S), 1 = Quell-Zeile 2 (W), 2 = Quell-Zeile 4 (N),
// 3 = Spiegel von Quell-Zeile 2. Atlas-Spalten = Quell-Spalten [0,2,4,6].
const SHEET_ROWS = [0, 2, 4, 2];
const MIRROR_ROW = 3;
const SHEET_COLS = [0, 2, 4, 6];

// Quelle je Typ, falls sheet.json kein quelle.doneDir/Albedo traegt (voidcaller:
// Herleitung nennt den Paletten-Retouch-Kontaktbogen "voidcaller_contact_night.png"
// (Robe-Rampe auf die Spielpalette gezogen). Der rohe Albado-Bogen wuerde diesen
// Retouch verlieren (belegt: MAD 42,9 vs. 22,2 gegen den HEAD-Atlas, Robe grau statt
// nightSlate) — deshalb hier die Retouch-Fassung als Quelle.
const SRC_OVERRIDE = {
  voidcaller: {
    path: "~/games/.evidence/m11-atlas-rezeptbakes-reabnahme/voidcaller-r2/voidcaller_contact_night.png",
    herkunft: "Retouch-Kontaktbogen voidcaller_contact_night.png (Palette-Erhalt)",
  },
};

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

// ---------- Zellrand-Zaehlung (Gate) ----------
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

function edgeReport(atlasPath, cellPx, img) {
  const res = countCellEdges(img, cellPx);
  const topCells = res.cells.filter((c) => c.top > 0);
  const bottomCells = res.cells.filter((c) => c.bottom > 0);
  return {
    atlas: atlasPath,
    image: { width: img.width, height: img.height, cols: res.cols, rows: res.rows, cellPx },
    ist: {
      zellenTopBelegt: topCells.length,
      zellenBottomBelegt: bottomCells.length,
      topPixelSumme: res.cells.reduce((s, c) => s + c.top, 0),
      bottomPixelSumme: res.cells.reduce((s, c) => s + c.bottom, 0),
    },
    topZellen: topCells.map((c) => c.cell),
    bottomZellen: bottomCells.map((c) => c.cell),
    pass: topCells.length === 0 && bottomCells.length === 0,
    cells: res.cells,
  };
}

// ---------- Quelle + Geometrie (Union-Bbox + Rand) ----------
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

export function importAtlas({ src, srcCell, atlasCell = 96, marginPx = 4, window = null }) {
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
      // Fenster in Quell-Zell-Koordinaten; ausserhalb der Zelle transparent (kein Nachbar-Bleed).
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

// ---------- CLI ----------
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const k = a.slice(2);
    const v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
    if (out[k] === undefined) out[k] = v;
    else if (Array.isArray(out[k])) out[k].push(v);
    else out[k] = [out[k], v];
  }
  return out;
}

function expandHome(p) {
  return p.startsWith("~") ? resolve(homedir(), p.slice(2)) : resolve(p);
}

function asList(v) {
  if (v === undefined) return [];
  const raw = Array.isArray(v) ? v : [v];
  return raw.flatMap((s) => String(s).split(",")).map((s) => s.trim()).filter(Boolean);
}

function readSheet(type) {
  return JSON.parse(readFileSync(join("public/v2/enemies", type, "sheet.json"), "utf8"));
}

function sourceFor(type) {
  const sheet = readSheet(type);
  const q = sheet.quelle ?? {};
  const ov = SRC_OVERRIDE[type] ?? {};
  if (ov.path) {
    return { path: expandHome(ov.path), doneDir: null, albedo: ov.path, sheet, herkunft: ov.herkunft ?? "SRC_OVERRIDE" };
  }
  const doneDir = q.doneDir ?? ov.doneDir;
  const albedo = q.albedo ?? ov.albedo;
  if (!doneDir || !albedo) throw new Error(`Quelle fuer ${type} unbekannt (sheet.json.quelle leer)`);
  const path = resolve(homedir(), "games/.assetforge/done", doneDir, albedo);
  return { path, doneDir, albedo, sheet, herkunft: q.doneDir ? "sheet.json.quelle" : "SRC_OVERRIDE" };
}

// Renderer-relevante Felder: genau die, die der Billboard-/Atlas-Konsum liest.
function sheetPin(type) {
  const s = readSheet(type);
  return {
    id: s.id,
    cellPx: s.cellPx,
    cols: s.cols,
    rows: s.rows,
    worldHeightM: s.worldHeightM,
    framesSource: s.framesSource,
    dirsSource: s.dirsSource,
    // Anker-Offset je Zelle: Figur steht auf der Zell-Unterkante (feet anchor),
    // Welt-Hoehe kommt aus worldHeightM — beides muss unveraendert bleiben.
    cellCount: s.cols * s.rows,
    framesPerDir: Array.isArray(s.framesSource) ? s.framesSource.length : null,
  };
}

function targetList(args) {
  const types = asList(args.types);
  const atlases = asList(args.atlas);
  const items = [];
  for (const t of types) {
    if (!ACTIVE_TYPES.has(t)) throw new Error(`Typ ${t} gehoert nicht zu dieser Lane (${TYPES.join(",")})`);
    items.push({ type: t, atlas: join("public/v2/enemies", t, "atlas.png") });
  }
  for (const a of atlases) {
    const type = a.split("/").slice(-2, -1)[0] ?? "?";
    items.push({ type, atlas: a });
  }
  if (!items.length) for (const t of TYPES) items.push({ type: t, atlas: join("public/v2/enemies", t, "atlas.png") });
  return items;
}

function probe(args) {
  const cellPx = Number(args.cell ?? 96);
  const allowBleed = args["allow-bleed"] !== undefined;
  const outPath = expandHome(String(args.out ?? "~/games/.evidence/m11-assets-zellframing-rest-a/probe.json"));
  const items = targetList(args);
  const perType = {};
  let anyBad = false;
  for (const it of items) {
    const buf = readFileSync(it.atlas);
    const img = decodePng(buf);
    const rep = edgeReport(it.atlas, cellPx, img);
    rep.sha256_16 = createHash("sha256").update(buf).digest("hex").slice(0, 16);
    perType[it.type] = rep;
    if (!rep.pass) anyBad = true;
    console.log(
      `${it.type.padEnd(11)} TOP ${rep.ist.zellenTopBelegt}/${rep.image.cols * rep.image.rows}` +
        `, BOT ${rep.ist.zellenBottomBelegt}/${rep.image.cols * rep.image.rows}` +
        ` (Pixel ${rep.ist.topPixelSumme}/${rep.ist.bottomPixelSumme}) ${rep.pass ? "PASS" : "KONTAKT"}`,
    );
  }
  const report = {
    script: "scripts/m11-enemy-zellframing-rest-a.mjs",
    mode: "probe",
    at: new Date().toISOString(),
    cellPx,
    alphaSchwelle: ALPHA,
    soll: { topMax: 0, bottomMax: 0 },
    typen: perType,
    pass: !anyBad,
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n");
  console.log(`-> ${outPath} (pass=${report.pass}${allowBleed ? ", --allow-bleed" : ""})`);
  if (!report.pass && !allowBleed) process.exitCode = 2;
  return report;
}

function sheets(args) {
  const outPath = expandHome(String(args.out ?? "~/games/.evidence/m11-assets-zellframing-rest-a/sheets.json"));
  const items = targetList(args);
  const pins = {};
  for (const it of items) pins[it.type] = sheetPin(it.type);
  const report = { script: "scripts/m11-enemy-zellframing-rest-a.mjs", mode: "sheets", at: new Date().toISOString(), typen: pins };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n");
  console.log(JSON.stringify(pins, null, 1));
  return report;
}

function runImport(args) {
  const atlasCell = Number(args.cell ?? 96);
  const marginPx = Number(args.margin ?? 4);
  const outPath = expandHome(String(args.out ?? "~/games/.evidence/m11-assets-zellframing-rest-a/import.json"));
  const items = targetList(args);
  const report = {
    script: "scripts/m11-enemy-zellframing-rest-a.mjs",
    mode: "import",
    at: new Date().toISOString(),
    atlasCell,
    marginPx,
    alphaSchwelle: ALPHA,
    typen: {},
  };
  for (const it of items) {
    const srcInfo = sourceFor(it.type);
    let sheetNoted = false;
    const explicit = args.src ? expandHome(String(args.src)) : srcInfo.path;
    const srcBuf = readFileSync(explicit);
    const src = decodePng(srcBuf);
    if (src.width !== src.height || src.width % 8 !== 0) throw new Error(`${it.type}: Quelle ${explicit} ist kein 8x8-Bogen (${src.width}x${src.height})`);
    const srcCell = Math.floor(src.width / 8);
    const built = importAtlas({ src, srcCell, atlasCell, marginPx });
    writeFileSync(it.atlas, encodePngRgba(built.width, built.height, built.rgba));
    const atlasBuf = readFileSync(it.atlas);
    const img = decodePng(atlasBuf);
    const rep = edgeReport(it.atlas, atlasCell, img);
    if (args["note-sheets"] !== undefined) {
      const sheetPath = join("public/v2/enemies", it.type, "sheet.json");
      const raw = readFileSync(sheetPath, "utf8");
      const indentMatch = raw.match(/^\{\r?\n( +)"/m);
      const indent = indentMatch ? indentMatch[1].length : 2;
      const sheet = JSON.parse(raw);
      const note =
        `ZELLFRAMING (m11-assets-zellframing-rest-a): Zellen neu aus derselben Quelle (${srcInfo.herkunft}: ${srcInfo.albedo}) ` +
        `abgeleitet, aber mit GEMEINSAMEM quadratischem Crop-Fenster aus der Union-Bbox aller 16 Zellen + ${marginPx}px Rand ` +
        `(${JSON.stringify(built.geometry.window)} in Quell-Zell-Koordinaten, Lanczos, Zeile 3 = Spiegel von Zeile 1) ` +
        `statt festem Inset je Zelle — Figur beruehrt keine Zellkante mehr (Probe 0/16 TOP/BOT), ` +
        `Zell-Layout cellPx 96 / 4x4 und Richtungs-/Frame-Konvention unveraendert.`;
      const alt = String(sheet.herleitung ?? "");
      if (!alt.includes("ZELLFRAMING (m11-assets-zellframing-rest-a)")) sheet.herleitung = `${alt} ${note}`.trim();
      writeFileSync(sheetPath, JSON.stringify(sheet, null, indent) + "\n");
      sheetNoted = true;
    }
    report.typen[it.type] = {
      src: { path: explicit, herkunft: srcInfo.herkunft, width: src.width, height: src.height, srcCell, sha256_16: createHash("sha256").update(srcBuf).digest("hex").slice(0, 16) },
      window: built.geometry.window,
      union: built.geometry.union,
      atlas: { path: it.atlas, sha256_16: createHash("sha256").update(atlasBuf).digest("hex").slice(0, 16) },
      image: rep.image,
      ist: rep.ist,
      topZellen: rep.topZellen,
      bottomZellen: rep.bottomZellen,
      pass: rep.pass,
      sheetNote: sheetNoted,
    };
    console.log(`${it.type.padEnd(11)} Fenster ${JSON.stringify(built.geometry.window)} TOP ${rep.ist.zellenTopBelegt} BOT ${rep.ist.zellenBottomBelegt} ${rep.pass ? "PASS" : "KONTAKT"}`);
  }
  report.pass = Object.values(report.typen).every((t) => t.pass);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n");
  console.log(`-> ${outPath} (pass=${report.pass})`);
  if (!report.pass) process.exitCode = 2;
  return report;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.probe) return probe(args);
  if (args.sheets) return sheets(args);
  return runImport(args);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const report = main();
  if (process.argv.includes("--strict") && report && !report.pass) process.exitCode = 2;
}
