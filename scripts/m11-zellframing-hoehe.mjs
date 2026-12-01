#!/usr/bin/env node
// m11-assets-zellframing-hoehe-top6
// Hebt die Zell-Framing-Nebenwirkung (Figuren seit dem Neu-Crop 10-13 % zu klein) fuer die 6
// bereits gemergten Typen auf: contentH je Atlas messen -> worldHeightM kompensieren.
// Nur `worldHeightM` in sheet.json wird geschrieben, alles andere bleibt byte-gleich.
//
//   node scripts/m11-zellframing-hoehe.mjs --probe    (Tabelle + JSON-Beleg, schreibt nichts)
//   node scripts/m11-zellframing-hoehe.mjs --apply    (setzt worldHeightM, schreibt die 6 sheet.json)
//
// Kein Shader-, kein Billboard-Code, keine Atlas-Pixel.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TYPEN = ["banshee", "skeleton", "scarecrow", "cultist", "bogzombie", "golem"];
const ALPHA_SCHWELLE = 8; // alpha >= 8 zaehlt als Inhalt
const ZELLE_VOLL = 92; // ab contentH >= 92 ist der Typ unveraendert zu lassen
const EVIDENZ_DIR = join(
  process.env.HOME ?? "/home/ai",
  "games/.evidence/m11-assets-zellframing-hoehe-top6",
);

// ---------------------------------------------------------------- PNG (RGBA8, non-interlaced)
function decodePngAlpha(pfad) {
  const buf = readFileSync(pfad);
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error(`${pfad}: kein PNG`);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    pos += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 4) || interlace !== 0) {
    throw new Error(`${pfad}: nur 8-bit RGBA/Grau ohne Interlace unterstuetzt`);
  }
  const bpp = colorType === 6 ? 4 : 2;
  const roh = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(width * height);
  let vor = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = roh[y * (stride + 1)];
    const zeile = Buffer.from(roh.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? zeile[x - bpp] : 0;
      const b = vor[x];
      const c = x >= bpp ? vor[x - bpp] : 0;
      let v = zeile[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      zeile[x] = v & 0xff;
    }
    for (let x = 0; x < width; x++) out[y * width + x] = zeile[x * bpp + bpp - 1];
    vor = zeile;
  }
  return { width, height, alpha: out };
}

// ---------------------------------------------------------------- Zellmessung
function bboxZelle(img, cx, cy, cellPx) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  let pixel = 0;
  for (let y = 0; y < cellPx; y++) {
    const gy = cy * cellPx + y;
    if (gy >= img.height) break;
    for (let x = 0; x < cellPx; x++) {
      const gx = cx * cellPx + x;
      if (gx >= img.width) break;
      if (img.alpha[gy * img.width + gx] >= ALPHA_SCHWELLE) {
        pixel++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxY < 0) return null;
  return { contentW: maxX - minX + 1, contentH: maxY - minY + 1, pixel };
}

function median(werte) {
  if (werte.length === 0) return null;
  const s = [...werte].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function messeTyp(typ) {
  const dir = join(ROOT, "public/v2/enemies", typ);
  const sheet = JSON.parse(readFileSync(join(dir, "sheet.json"), "utf8"));
  const img = decodePngAlpha(join(dir, "atlas.png"));
  const zellen = [];
  for (let cy = 0; cy < sheet.rows; cy++) {
    for (let cx = 0; cx < sheet.cols; cx++) {
      const b = bboxZelle(img, cx, cy, sheet.cellPx);
      if (b) zellen.push({ cx, cy, ...b });
    }
  }
  const contentH = median(zellen.map((z) => z.contentH));
  const contentW = median(zellen.map((z) => z.contentW));
  const alt = sheet.worldHeightM;
  const faktor = contentH === null ? null : sheet.cellPx / contentH;
  const neu = faktor === null || contentH >= ZELLE_VOLL ? alt : runde3(alt * faktor);
  return {
    typ,
    cellPx: sheet.cellPx,
    cols: sheet.cols,
    rows: sheet.rows,
    atlasPx: `${img.width}x${img.height}`,
    zellenMitInhalt: zellen.length,
    contentH,
    contentHSpanne: zellen.length
      ? [Math.min(...zellen.map((z) => z.contentH)), Math.max(...zellen.map((z) => z.contentH))]
      : null,
    contentW,
    faktor: faktor === null ? null : Math.round(faktor * 10000) / 10000,
    worldHeightMAlt: alt,
    worldHeightMNeu: neu,
    // sichtbare Figurhoehe = worldHeightM * contentH/cellPx (Billboard haengt an der vollen Zelle)
    figurHoeheIstM: runde3(alt * (contentH / sheet.cellPx)),
    figurHoeheSollM: runde3(alt),
    unveraendert: neu === alt,
  };
}

function runde3(v) {
  return Number(v.toFixed(3));
}

// ---------------------------------------------------------------- Apply
function applyTyp(erg) {
  const pfad = join(ROOT, "public/v2/enemies", erg.typ, "sheet.json");
  const altText = readFileSync(pfad, "utf8");
  const re = /("worldHeightM"\s*:\s*)(-?\d+(?:\.\d+)?)/;
  if (!re.test(altText)) throw new Error(`${pfad}: worldHeightM nicht gefunden`);
  const neuText = altText.replace(re, (_m, pre) => pre + String(erg.worldHeightMNeu));
  if (neuText === altText) return { typ: erg.typ, geschrieben: false };
  writeFileSync(pfad, neuText);
  return { typ: erg.typ, geschrieben: true };
}

// ---------------------------------------------------------------- CLI
// Als Modul importierbar (der Test nutzt messeTyp); die CLI laeuft nur bei direktem Aufruf.
export function cli(argv = process.argv.slice(2)) {
  const arg = argv[0] ?? "--probe";
  const ergebnisse = TYPEN.map(messeTyp);
  const beleg = {
    lane: "m11-assets-zellframing-hoehe-top6",
    modus: arg,
    erzeugtAm: new Date().toISOString(),
    alphaSchwelle: ALPHA_SCHWELLE,
    zelleVollSchwelle: ZELLE_VOLL,
    ergebnisse,
  };
  mkdirSync(EVIDENZ_DIR, { recursive: true });
  writeFileSync(
    join(EVIDENZ_DIR, `${arg === "--apply" ? "after" : "probe"}.json`),
    JSON.stringify(beleg, null, 2),
  );

  const kopf = ["Typ", "contentH", "Spanne", "Faktor", "alt m", "neu m", "Figur ist", "Figur soll"];
  const zeilen = ergebnisse.map((e) => [
    e.typ,
    String(e.contentH),
    e.contentHSpanne ? `${e.contentHSpanne[0]}-${e.contentHSpanne[1]}` : "-",
    String(e.faktor),
    String(e.worldHeightMAlt),
    String(e.worldHeightMNeu),
    String(e.figurHoeheIstM),
    String(e.figurHoeheSollM),
  ]);
  const breiten = kopf.map((h, i) => Math.max(h.length, ...zeilen.map((z) => z[i].length)));
  const fmt = (z) => z.map((v, i) => v.padEnd(breiten[i])).join("  ");
  console.log(fmt(kopf));
  console.log(breiten.map((b) => "-".repeat(b)).join("  "));
  for (const z of zeilen) console.log(fmt(z));

  if (arg === "--apply") {
    for (const e of ergebnisse) {
      const r = applyTyp(e);
      console.log(
        `${r.typ}: ${r.geschrieben ? "worldHeightM geschrieben" : "unveraendert (contentH zu gross)"}`,
      );
    }
  } else if (arg !== "--probe") {
    console.error(`unbekanntes Argument ${arg} (--probe | --apply)`);
    process.exitCode = 1;
  }
  return beleg;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) cli();
