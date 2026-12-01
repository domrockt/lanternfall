#!/usr/bin/env node
// m11-gegner-8typen-import.mjs — Lane m11-assets-gegner-8typen-import-w2.
//
// Die 8 Rezept-Typen ohne Typ-Dir (bomber, centipede, horror, mudling, slime,
// toad, treant, wolf) sollen als echte Forge-Figuren (Typ-Dir mit atlas.png +
// sheet.json, 384²/4×4 à 96 px) vorliegen. Werkzeug-Kette:
//   1. --inventory  Bestandsaufnahme: Rezept, Forge-Done-Dir, Albedo (Maße),
//                   Fehl-Jobs, Evidence, Stand von public/v2/enemies/<typ>/.
//   2. --probe      Quell-Kontaktbogen vermessen (Zellkante im 8×8-Bogen).
//   3. --import     Atlas aus dem vorhandenen Bake ableiten (Union-Bbox-Crop +
//                   Rand-Inset, Muster scripts/m11-enemy-zellframing-rest-b.mjs).
//                   DEFAULT = Dry-Run (nur Evidence-PNG/JSON, kein Repo-Schreib-
//                   zug); --write veroeffentlicht nach public/v2/enemies/<typ>/.
//   4. --contacts   Zellrand-Kontakt importierter Dirs messen (0/16 Soll).
//
// KEIN Forge-Bake in diesem Skript (Forge laeuft auf Doms PC, siehe
// ~/games/.assetforge/requests.md). Nur Pixel-Messung -> ohne flock.
//
//   node scripts/m11-gegner-8typen-import.mjs --inventory
//   node scripts/m11-gegner-8typen-import.mjs --probe
//   node scripts/m11-gegner-8typen-import.mjs --import --types slime --margin 4
//   node scripts/m11-gegner-8typen-import.mjs --import --types slime --write
//   node scripts/m11-gegner-8typen-import.mjs --contacts
//
// Exitcode: 0 = Beleg/Import ok, 2 = Soll verletzt (Kontakt > 0 / Bake fehlt).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";
import { createHash } from "node:crypto";

export const LANE = "m11-assets-gegner-8typen-import-w2";
export const CELL = 96;
export const ATLAS_COLS = 4; // Frames (SSOT-Pin: tests/render3d-gegner-8typen-import.test.ts)
export const ATLAS_ROWS = 4; // Richtungen S/W/N/gespiegeltes W
export const ALPHA_PX = 8;
const ALPHA = ALPHA_PX;
const EVIDENCE = "~/games/.evidence/m11-assets-gegner-8typen-import-w2";
const FORGE = "~/games/.assetforge";

/**
 * Bestand je Typ (Stand 2026-12-01, fs-Abgleich):
 *  forge  = abgeschlossener Figuren-Job (done-Dir + Albedo) ODER null
 *  failed = Fehl-Jobs (Grund steht im Job-JSON)
 *  urteil = art-director-Urteil aus docs/lanes/m11-assets-enemies-forge-rest.md
 */
export const TYPES = [
  { id: "bomber", rezept: "bomber-prop.json", forge: null, failed: [], urteil: null,
    hinweis: "nie geforjt (nur Proc-Rezept-Bake)" },
  { id: "centipede", rezept: "centipede-prop.json",
    forge: { doneDir: "20261201-131754-centipede-2fc8", albedo: "centipede_albedo.png" },
    failed: [], urteil: "2/5 FAIL (20261201-131754-centipede-2fc8)",
    hinweis: "A1 2/5 FAIL: Weiss-/Grau-Drift, 0 Amber-Augen, Kopf zu gross; A2 20261201-134129-centipede-f66e laeuft" },
  { id: "horror", rezept: "horror-prop.json",
    forge: { doneDir: "20261201-131830-horror-8d16", albedo: "horror_albedo.png" },
    failed: [], urteil: "3/5 FAIL (20261201-131830-horror-8d16)",
    hinweis: "A1 3/5, A2 (image) 3/5 FAIL: Bein-Tentakel, Profil-Auge Sichel, Koerper zu hell" },
  { id: "mudling", rezept: "mudling-prop.json",
    forge: { doneDir: "20261201-131830-mudling-e13b", albedo: "mudling_albedo.png" },
    failed: ["20261130-085525-mudling-caf7", "20261130-091541-mudling-4d47"],
    urteil: "3/5 FAIL (20261201-131830-mudling-e13b)", konzept: "20261130-084422-mudling-konzept-392b",
    hinweis: "A1 2/5 (Creme-Koerper), A2 (image) 3/5 FAIL: Koerper graubraun statt mossNight/marsh" },
  { id: "slime", rezept: "slime-prop.json",
    forge: { doneDir: "20261201-131830-slime-6559", albedo: "slime_albedo.png" },
    alt: { doneDir: "20261129-071006-slime-4459", albedo: "slime_albedo.png" },
    failed: ["20261130-085548-slime-ed76"], urteil: "2/5 FAIL (20261201-131830-slime-6559)",
    hinweis: "A1 2/5 (Weiss-Drift), A2 (image, pin 41,47 %) 2/5 FAIL: weiter Weiss/Silber, Kuppel-Navy, 2-px-Augen; alt 4459 3/5, ed76 2/5" },
  { id: "toad", rezept: "toad-prop.json",
    forge: { doneDir: "20261201-131830-toad-de5c", albedo: "toad_albedo.png" },
    failed: [], urteil: "offen (AD ausstehend)",
    hinweis: "Anlauf 1 (reforge-w3): aufrechter Chibi-walk, Konzept v3, rigged 56,6 s, pin 89,32 %" },
  { id: "treant", rezept: "treant-prop.json",
    forge: { doneDir: "20261201-131830-treant-b3c5", albedo: "treant_albedo.png" },
    failed: ["20261201-131405-treant-0c99"], urteil: "offen (AD ausstehend)",
    hinweis: "A1 technisch gescheitert (animated), A2 (image) Bake liegt vor" },
  { id: "wolf", rezept: "wolf-prop.json",
    forge: { doneDir: "20261201-125812-wolf-7f77", albedo: "wolf_albedo.png" },
    failed: ["20261129-070641-wolf-9323"], urteil: "offen (AD ausstehend)",
    hinweis: "Anlauf 1 (reforge-w3): aufrechter Chibi-walk, Konzept v3, rigged 99,9 s, pin 61,60 %" },
];

// Rezept-Hoehen (assets/recipes/enemies/<typ>-prop.json, Stand 2026-12-01).
export const HEIGHT_M = {
  bomber: 0.72, centipede: 0.34, horror: 1.35, mudling: 0.94,
  slime: 0.74, toad: 0.74, treant: 2.1, wolf: 0.72,
};

// 4×4-Zell-Layout wie alle Bestands-Dirs (Shader-Vertrag).
const SHEET_ROWS = [0, 2, 4, 2];
const MIRROR_ROW = 3;
const SHEET_COLS = [0, 2, 4, 6];

function expandHome(p) {
  return p.startsWith("~") ? resolve(homedir(), p.slice(2)) : resolve(p);
}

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

// ---------- Zellrand-Zählung ----------
export function countCellEdges(img, cellPx = CELL) {
  const { width, rgba } = img;
  const cols = Math.floor(width / cellPx);
  const rows = Math.floor(img.height / cellPx);
  const cells = [];
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const ox = cx * cellPx;
      const oy = cy * cellPx;
      let top = 0, bottom = 0, left = 0, right = 0, opaque = 0;
      for (let y = 0; y < cellPx; y++) {
        for (let x = 0; x < cellPx; x++) {
          const a = rgba[((oy + y) * width + ox + x) * 4 + 3];
          if (a >= ALPHA) {
            opaque++;
            if (y === 0) top++;
            if (y === cellPx - 1) bottom++;
            if (x === 0) left++;
            if (x === cellPx - 1) right++;
          }
        }
      }
      cells.push({ cell: cy * cols + cx, row: cy, col: cx, top, bottom, left, right, opaque });
    }
  }
  return { cellPx, cols, rows, cells };
}

// ---------- Geometrie: Union-Bbox + Rand ----------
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
  if (!Number.isFinite(ux0)) throw new Error("Quelle leer (kein Alpha > Schwelle)");
  const contentW = ux1 - ux0 + 1;
  const contentH = uy1 - uy0 + 1;
  // Rand in Zielpixeln -> Quellpixel (iterativ, da side von mSrc abhaengt).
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

/** 8×8-Kontaktbogen: Zellgroesse = Breite/8, Kantenkontakt der Quelle pruefen. */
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
      if (!b) continue;
      if (b.minx === 0 || b.miny === 0 || b.maxx === srcCell - 1 || b.maxy === srcCell - 1) {
        edgeTouch.push({ row, col, bbox: b });
      }
    }
  }
  return { srcCell, used, edgeTouch };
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

function selected(args) {
  const list = args.types ? String(args.types).split(",").map((s) => s.trim()).filter(Boolean) : null;
  if (!list) return TYPES;
  const unbekannt = list.filter((id) => !TYPES.some((t) => t.id === id));
  if (unbekannt.length > 0) {
    throw new Error(`Unbekannte --types: ${unbekannt.join(", ")} (bekannt: ${TYPES.map((t) => t.id).join(", ")})`);
  }
  return TYPES.filter((t) => list.includes(t.id));
}

function albedoPath(t, alt = false) {
  const f = alt ? t.alt : t.forge;
  return expandHome(`${FORGE}/done/${f.doneDir}/${f.albedo}`);
}

function publicDir(t) {
  return resolve("public/v2/enemies", t.id);
}

function inventory(args) {
  const outPath = expandHome(String(args.out ?? `${EVIDENCE}/inventory.json`));
  const rows = TYPES.map((t) => {
    const rezeptPath = resolve("assets/recipes/enemies", t.rezept);
    let albedo = null;
    if (t.forge) {
      const p = albedoPath(t);
      if (existsSync(p)) {
        const img = decodePng(readFileSync(p));
        albedo = { pfad: p.replace(homedir(), "~"), px: [img.width, img.height], srcCell: img.width / 8 };
      }
    }
    const dir = publicDir(t);
    const hatDir = existsSync(resolve(dir, "sheet.json"));
    return {
      typ: t.id,
      rezept: existsSync(rezeptPath) ? t.rezept : null,
      heightM: HEIGHT_M[t.id],
      forgeDoneDir: t.forge?.doneDir ?? null,
      albedo,
      altBake: t.alt?.doneDir ?? null,
      failedJobs: t.failed,
      konzeptJob: t.konzept ?? null,
      adUrteil: t.urteil,
      typDir: hatDir ? "vorhanden" : "fehlt",
      hinweis: t.hinweis,
    };
  });
  const report = {
    script: "scripts/m11-gegner-8typen-import.mjs",
    lane: LANE,
    mode: "inventory",
    at: new Date().toISOString(),
    typen: rows,
    summe: {
      typen: rows.length,
      rezeptVorhanden: rows.filter((r) => r.rezept).length,
      bakeVorhanden: rows.filter((r) => r.forgeDoneDir).length,
      bakeAdPass: rows.filter((r) => r.forgeDoneDir && /PASS/.test(r.adUrteil ?? "")).length,
      typDirVorhanden: rows.filter((r) => r.typDir === "vorhanden").length,
    },
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n");
  for (const r of rows) {
    console.log(
      `${r.typ.padEnd(10)} rezept ${r.rezept ? "ja" : "--"} bake ${(r.forgeDoneDir ?? "--").padEnd(30)} ` +
        `albedo ${r.albedo ? r.albedo.px.join("x") : "--"} dir ${r.typDir} urteil ${r.adUrteil ?? "--"}`,
    );
  }
  console.log(`Summe: ${report.summe.bakeVorhanden}/${rows.length} Bakes, ${report.summe.bakeAdPass} AD-PASS -> ${outPath}`);
  return report;
}

function probe(args) {
  const outPath = expandHome(String(args.out ?? `${EVIDENCE}/probe-quelle.json`));
  const rows = [];
  for (const t of selected(args)) {
    if (!t.forge) {
      rows.push({ typ: t.id, quelle: null, status: "kein Bake" });
      continue;
    }
    const p = albedoPath(t);
    if (!existsSync(p)) {
      rows.push({ typ: t.id, quelle: p.replace(homedir(), "~"), status: "Albedo fehlt" });
      continue;
    }
    const src = decodePng(readFileSync(p));
    const info = sourceInfo(src);
    const geo = computeGeometry(src, info.srcCell, CELL, Number(args.margin ?? 4));
    rows.push({
      typ: t.id,
      quelle: p.replace(homedir(), "~"),
      status: "ok",
      srcPx: [src.width, src.height],
      srcCell: info.srcCell,
      quellZellenMitKantenkontakt: info.edgeTouch.length,
      union: geo.union,
      window: geo.window,
    });
  }
  const report = { script: "scripts/m11-gegner-8typen-import.mjs", lane: LANE, mode: "probe", at: new Date().toISOString(), rows };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n");
  for (const r of rows) {
    console.log(
      `${r.typ.padEnd(10)} ${r.status.padEnd(12)}` +
        (r.srcCell ? `srcCell ${r.srcCell} Quell-Kontakt ${r.quellZellenMitKantenkontakt}/16 window ${r.window.side}@${r.window.x0},${r.window.y0}` : ""),
    );
  }
  console.log(`Quelle -> ${outPath}`);
  const fehlend = rows.filter((r) => r.status !== "ok").length;
  return { report, rc: fehlend > 0 ? 2 : 0 };
}

/** Reines sheet.json-Objekt (Test-Pin: Schema wie die Bestands-Dirs). */
export function buildSheet(t, geo, marginPx, sha16) {
  return {
    id: t.id,
    familie: "Rezept-Klasse der Schmiede (Figures-Job)",
    cellPx: CELL,
    cols: 4,
    rows: 4,
    worldHeightM: HEIGHT_M[t.id],
    dirs: "Reihe 0=S(front), 1=W(Seite), 2=N(hinten), 3=gespiegeltes W — Shader-Flip liefert facings 4-7 (Vertrag Billboard-Atlas)",
    framesSource: [0, 2, 4, 6],
    dirsSource: [0, 2, 4, "mirror(2)"],
    worldHeightHinweis:
      "Hoehe aus assets/recipes/enemies/<typ>-prop.json (Proc-Bake-SSOT); art-director validiert Lesbarkeit/relative Groesse am Frame",
    herleitung:
      `8x8-Kontaktbogen des Forge-Figuren-Jobs ${t.forge.doneDir} (${t.forge.albedo}), ` +
      `gemeinsame Union-Bbox ueber die 16 genutzten Zellen (Zeilen [0,2,4], Spalten [0,2,4,6]) + ${marginPx}px Rand ` +
      `(Fenster ${geo.window.side}px @ (${geo.window.x0},${geo.window.y0}) je ${geo.srcCell}px-Quellzelle), LANCZOS auf 96px, ` +
      `Zeile 3 = Spiegel von Zeile 1; Layout 384²/4×4 identisch zu den Bestands-Dirs (${LANE}).`,
    quelle: {
      doneDir: t.forge.doneDir,
      albedo: t.forge.albedo,
      albedoPx: [geo.srcCell * 8, geo.srcCell * 8],
      sha256_16: sha16,
      rezept: `assets/recipes/enemies/${t.rezept}`,
    },
  };
}

export function writeSheet(t, geo, marginPx, sha16) {
  const dir = publicDir(t);
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, "sheet.json"), JSON.stringify(buildSheet(t, geo, marginPx, sha16), null, 2) + "\n");
}

function runImport(args) {
  const marginPx = Number(args.margin ?? 4);
  const write = String(args.write ?? "false") === "true";
  const force = String(args.force ?? "false") === "true";
  const outPath = expandHome(String(args.out ?? `${EVIDENCE}/import-${write ? "write" : "dry"}.json`));
  // Schreib-Gates: nur explizit gewaehlte Typen, nie still ueberschreiben und
  // nie ein art-director-FAIL-Asset veroeffentlichen (ohne --force).
  if (write) {
    if (!args.types) throw new Error("--write braucht --types <id[,id]> (kein Sammel-Schreibzug auf alle 8).");
    for (const t of selected(args)) {
      if (existsSync(resolve(publicDir(t), "sheet.json")) && !force) {
        throw new Error(`public/v2/enemies/${t.id}/sheet.json existiert — Abbruch (--force zum Ueberschreiben).`);
      }
      if (/FAIL/i.test(t.urteil ?? "") && !force) {
        throw new Error(`${t.id}: art-director-Urteil "${t.urteil}" -> nicht veroeffentlichen (--force nur mit AD-Freigabe).`);
      }
    }
  }
  const results = [];
  for (const t of selected(args)) {
    if (!t.forge) {
      results.push({ typ: t.id, status: "kein Bake — nicht importiert" });
      continue;
    }
    const srcPath = albedoPath(t);
    if (!existsSync(srcPath)) {
      results.push({ typ: t.id, status: "Albedo fehlt" });
      continue;
    }
    const srcBuf = readFileSync(srcPath);
    const src = decodePng(srcBuf);
    const info = sourceInfo(src);
    const built = importAtlas({ src, srcCell: info.srcCell, atlasCell: CELL, marginPx });
    const png = encodePngRgba(built.width, built.height, built.rgba);
    const sha16 = createHash("sha256").update(png).digest("hex").slice(0, 16);
    const measure = countCellEdges({ width: built.width, height: built.height, rgba: built.rgba }, CELL);
    const topCells = measure.cells.filter((c) => c.top > 0);
    const bottomCells = measure.cells.filter((c) => c.bottom > 0);
    const sideCells = measure.cells.filter((c) => c.left > 0 || c.right > 0);
    if (write) {
      writeFileSync(resolve(publicDir(t), "atlas.png"), png);
      writeSheet(t, built.geometry, marginPx, sha16);
    } else {
      const evPng = expandHome(`${EVIDENCE}/dryrun/${t.id}/atlas.png`);
      mkdirSync(dirname(evPng), { recursive: true });
      writeFileSync(evPng, png);
    }
    results.push({
      typ: t.id,
      status: write ? "importiert" : "dry-run (nicht veroeffentlicht)",
      quelle: srcPath.replace(homedir(), "~"),
      src_sha256_16: createHash("sha256").update(srcBuf).digest("hex").slice(0, 16),
      srcCell: info.srcCell,
      quellZellenMitKantenkontakt: info.edgeTouch.length,
      atlas: { px: [built.width, built.height], sha256_16: sha16 },
      window: built.geometry.window,
      union: built.geometry.union,
      zellrand: {
        top: topCells.length,
        bottom: bottomCells.length,
        seite: sideCells.length,
        topPx: measure.cells.reduce((s, c) => s + c.top, 0),
        bottomPx: measure.cells.reduce((s, c) => s + c.bottom, 0),
      },
      opak: measure.cells.reduce((s, c) => s + c.opaque, 0),
    });
  }
  const report = {
    script: "scripts/m11-gegner-8typen-import.mjs",
    lane: LANE,
    mode: "import",
    write,
    marginPx,
    at: new Date().toISOString(),
    rows: results,
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n");
  for (const r of results) {
    console.log(
      `${r.typ.padEnd(10)} ${r.status.padEnd(28)}` +
        (r.atlas ? ` ${r.atlas.px.join("x")} sha ${r.atlas.sha256_16} TOP ${r.zellrand.top}/16 BOT ${r.zellrand.bottom}/16 SEITE ${r.zellrand.seite}/16` : ""),
    );
  }
  console.log(`Import (write=${write}) -> ${outPath}`);
  const fehlend = results.filter((r) => !r.atlas).length;
  const kontakt = results.filter((r) => r.atlas && (r.zellrand.top > 0 || r.zellrand.bottom > 0)).length;
  return { report, rc: fehlend > 0 || kontakt > 0 ? 2 : 0 };
}

function contacts(args) {
  const outPath = expandHome(String(args.out ?? `${EVIDENCE}/contacts.json`));
  const rows = [];
  for (const t of selected(args)) {
    const p = resolve(publicDir(t), "atlas.png");
    if (!existsSync(p)) {
      rows.push({ typ: t.id, status: "kein Typ-Dir" });
      continue;
    }
    const img = decodePng(readFileSync(p));
    const m = countCellEdges(img, CELL);
    rows.push({
      typ: t.id,
      atlas: p,
      px: [img.width, img.height],
      sha256_16: createHash("sha256").update(readFileSync(p)).digest("hex").slice(0, 16),
      top: m.cells.filter((c) => c.top > 0).length,
      bottom: m.cells.filter((c) => c.bottom > 0).length,
      seite: m.cells.filter((c) => c.left > 0 || c.right > 0).length,
    });
  }
  const report = { script: "scripts/m11-gegner-8typen-import.mjs", lane: LANE, mode: "contacts", at: new Date().toISOString(), rows };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n");
  for (const r of rows) {
    console.log(`${r.typ.padEnd(10)} ${r.status ?? `${r.px.join("x")} TOP ${r.top}/16 BOT ${r.bottom}/16 SEITE ${r.seite}/16`}`);
  }
  const bad = rows.filter((r) => r.status !== "kein Typ-Dir" && (r.top > 0 || r.bottom > 0));
  console.log(`Kontakt: ${bad.length}/${rows.filter((r) => !r.status).length} Dirs mit Zellrand-Kontakt -> ${outPath}`);
  return { report, rc: bad.length > 0 ? 2 : 0 };
}

/** defIndex-Order (ENEMY_LIST) aus src/data/enemies.ts — SSOT statt Kopie. */
function enemyIdsFromSource() {
  const src = readFileSync(resolve("src/data/enemies.ts"), "utf8");
  const ids = [];
  for (const m of src.matchAll(/^\s*([a-z_]+):\s*\{\s*id:\s*"([a-z_]+)"/gm)) {
    if (m[1] === m[2]) ids.push(m[1]);
  }
  return ids;
}

/**
 * Sicht-Beleg im echten Frame (K4): Live-Atlas je Typ aus den GPU-Bytes
 * auslesen (Block-Statistik + magenta-Check + Block-PNG fuer die Montage),
 * Override-Shot je Briefing-Typ auf der Sim-Bind-Szene, Renderer-String +
 * JS-Fehler-Protokoll. Kein rAF/FPS-Zaehler -> ohne flock.
 */
async function runIngame(args) {
  const outDir = expandHome(String(args.out ?? `${EVIDENCE}/ingame`));
  mkdirSync(outDir, { recursive: true });
  const dist = resolve(String(args.dist ?? "dist"));
  const { spawn } = await import("node:child_process");
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  let chromium;
  try {
    ({ chromium } = require("playwright"));
  } catch {
    ({ chromium } = require("/usr/lib/node_modules/playwright"));
  }
  const port = 6300 + Math.floor(Math.random() * 200);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", dist], { stdio: "ignore" });
  const result = {
    script: "scripts/m11-gegner-8typen-import.mjs",
    lane: LANE,
    mode: "ingame",
    at: new Date().toISOString(),
    dist,
    rendererString: null,
    rendererValid: false,
    atlas: null,
    jsErrors: [],
    shots: [],
    typen: {},
    pass: false,
  };
  try {
    const browser = await chromium.launch({
      args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
    });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
      page.on("console", (m) => {
        if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`);
      });
      await page.goto(`http://127.0.0.1:${port}/render3d/index.html?sim=bind&res=host&noastc=1`, { waitUntil: "load", timeout: 30000 });
      await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
      result.rendererString = await page.evaluate("window.__lf3d.rendererString");
      result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
      await page.waitForFunction("window.__lf3d && window.__lf3d.simSource.count() > 100", null, { timeout: 30000 });
      await page.waitForFunction("window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true", null, { timeout: 20000 });
      await page.evaluate(() => { window.__lf3d.sight.setCamera("closeup"); });
      result.atlas = await page.evaluate(() => {
        const A = window.__lf3dBillboardAtlas;
        return { real: A.real.length, fallback: A.fallback, blocks: A.blocks, baked: A.baked, sheetsReady: A.sheetsReady, blocksPerType: A.blocksPerType };
      });
      // Ein Durchlauf ueber die Atlas-Bytes (RGBA8, noastc=1).
      const scan = await page.evaluate(`(() => {
        const A = window.__lf3dBillboardAtlas;
        const img = A.texture.image;
        if (!img || !img.data) return null;
        const W = img.width, d = img.data;
        const blockPx = ${ATLAS_COLS} * ${CELL}; // 4x4 Zellen à CELL (SSOT oben)
        if (W !== A.blocks * blockPx || img.height !== A.blocks * blockPx) {
          return { layoutFehler: [W, img.height, A.blocks * blockPx] };
        }
        const blockX = (b) => (b % A.blocks) * blockPx;
        const blockY = (b) => Math.floor(b / A.blocks) * blockPx;
        const out = { size: [img.width, img.height], perType: [], pngs: {} };
        A.blocksPerType.forEach((b, t) => {
          const x0 = blockX(b), y0 = blockY(b);
          let alpha = 0, magenta = 0, luma = 0;
          const colors = new Set();
          for (let y = y0; y < y0 + blockPx; y++) {
            let i = (y * W + x0) * 4;
            for (let x = x0; x < x0 + blockPx; x++, i += 4) {
              const r = d[i], g = d[i + 1], bl = d[i + 2], a = d[i + 3];
              if (a < ${ALPHA}) continue;
              alpha++;
              if (r > 250 && g < 10 && bl > 250) magenta++;
              luma += 0.2126 * r + 0.7152 * g + 0.0722 * bl;
              colors.add((r << 16) | (g << 8) | bl);
            }
          }
          out.perType.push({ block: b, alphaPx: alpha, distinct: colors.size, meanLuma: alpha ? +(luma / alpha).toFixed(1) : 0, magentaPx: magenta });
          // Block als PNG (Reihe 0 = S/Front, alle 4 Frames) fuer die Montage.
          const cv = document.createElement("canvas");
          cv.width = blockPx; cv.height = blockPx;
          const ctx = cv.getContext("2d");
          const id = ctx.createImageData(blockPx, blockPx);
          for (let y = 0; y < blockPx; y++) {
            const src = ((y0 + y) * W + x0) * 4;
            id.data.set(d.subarray(src, src + blockPx * 4), y * blockPx * 4);
          }
          ctx.putImageData(id, 0, 0);
          out.pngs[t] = cv.toDataURL("image/png");
        });
        return out;
      })()`);
      if (!scan) throw new Error("Atlas-Bytes nicht lesbar (texture.image fehlt)");
      if (scan.layoutFehler) {
        throw new Error(`Atlas-Layout unerwartet (W x H x blocks*blockPx): ${scan.layoutFehler.join(" / ")}`);
      }
      const ids = enemyIdsFromSource();
      if (ids.length !== scan.perType.length) {
        throw new Error(`Typ-Order passt nicht: ${ids.length} IDs vs ${scan.perType.length} Bloecke`);
      }
      for (let t = 0; t < scan.perType.length; t++) {
        const id = ids[t] ?? `type${t}`;
        const row = scan.perType[t];
        const pngPath = resolve(outDir, `block-${String(t).padStart(2, "0")}-${id}.png`);
        writeFileSync(pngPath, Buffer.from(String(scan.pngs[t]).split(",")[1], "base64"));
        result.typen[id] = { defIndex: t, ...row, png: pngPath };
      }
      // In-Game-Shots je Briefing-Typ: alle Instanzen zeigen den Block des Typs.
      for (const t of TYPES) {
        const b = result.typen[t.id]?.block;
        if (b === undefined) continue;
        await page.evaluate((bb) => {
          window.__lf3dBillboardAtlasDebug.setBlockOverride(bb);
          window.__lf3dBillboardAtlasDebug.setFacingOverride(0);
        }, b);
        await page.waitForTimeout(350);
        const shot = resolve(outDir, `ingame-${t.id}.png`);
        await page.screenshot({ path: shot });
        result.shots.push(shot);
        await page.evaluate(() => {
          window.__lf3dBillboardAtlasDebug.setBlockOverride(null);
          window.__lf3dBillboardAtlasDebug.setFacingOverride(null);
        });
        await page.waitForTimeout(120);
      }
      const overview = resolve(outDir, "ingame-uebersicht.png");
      await page.screenshot({ path: overview });
      result.shots.push(overview);
      // Urteil: jeder der 30 Typen liefert Pixel, keiner magenta, kein Fallback.
      const rows = Object.entries(result.typen);
      const leer = rows.filter(([, r]) => r.alphaPx === 0).map(([id]) => id);
      const magenta = rows.filter(([, r]) => r.magentaPx > 0).map(([id]) => id);
      result.urteil = {
        typen: rows.length,
        ohnePixel: leer,
        magenta,
        fallback: result.atlas.fallback,
        farbArme: rows.filter(([, r]) => r.distinct <= 2).map(([id]) => id),
      };
      result.pass =
        result.rendererValid &&
        result.jsErrors.length === 0 &&
        rows.length === 30 &&
        leer.length === 0 &&
        magenta.length === 0 &&
        result.atlas.fallback.length === 0 &&
        result.atlas.sheetsReady === true;
    } finally {
      await browser.close();
    }
  } finally {
    server.kill();
  }
  const outPath = expandHome(String(args.json ?? `${EVIDENCE}/ingame.json`));
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(result, null, 1) + "\n");
  for (const [id, r] of Object.entries(result.typen)) {
    console.log(`${id.padEnd(10)} block ${String(r.block).padStart(2)} alpha ${String(r.alphaPx).padStart(6)} farben ${String(r.distinct).padStart(3)} luma ${String(r.meanLuma).padStart(5)} magenta ${r.magentaPx}`);
  }
  console.log(`Renderer: ${result.rendererString} (valid=${result.rendererValid})`);
  console.log(`JS-Fehler: ${result.jsErrors.length} | pass=${result.pass} -> ${outPath}`);
  return result.pass ? 0 : 2;
}

// Nur als CLI ausfuehren (Test/Werkzeug-Import darf keinen Exit-Code setzen).
if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const args = parseArgs(process.argv.slice(2));
  let rc = 0;
  try {
    if (args.inventory) inventory(args);
    else if (args.probe) rc = probe(args).rc;
    else if (args.import) rc = runImport(args).rc;
    else if (args.contacts) rc = contacts(args).rc;
    else if (args.ingame) rc = await runIngame(args);
    else {
      console.log("Modus fehlt: --inventory | --probe | --import [--write] | --contacts | --ingame");
      rc = 1;
    }
  } catch (e) {
    console.error(`FEHLER: ${e instanceof Error ? e.message : String(e)}`);
    rc = 1;
  }
  process.exitCode = rc;
}
