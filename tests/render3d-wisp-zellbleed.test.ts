import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path/zlib bereit.
import { readFileSync, existsSync } from "node:fs";
// @ts-ignore
import { join } from "node:path";
// @ts-ignore
import { inflateSync } from "node:zlib";

/**
 * m11-assets-wisp-zellbleed-import (#26900): Zell-Framing des 96er-Zell-Imports.
 *
 * AD-Befund der Flammen-OP-Re-Sichtung (#26585): 13/16 Zellen berührten mit der
 * Flammenhaube die Zell-Oberkante (Frame 1–3: opake Pixel bei y=0), 10/16 die
 * Unterkante — der Import nutzte ein 16-px-Inset je Zelle, die Figur war größer
 * als der Zell-Bleed. Fix: gemeinsames Crop-Fenster aus der Union-Bbox + 4 px
 * Rand (scripts/m11-wisp-zellbleed-import.mjs), Neuimport aus der Flammen-OP-Albedo.
 *
 * Pins:
 *  1. Atlas 384² RGBA, 4×4 Zellen à 96 px, jede Zelle hat Inhalt.
 *  2. 0 opake Pixel (alpha ≥ 8) an y=0 und y=95 in ALLEN 16 Zellen (das Kriterium).
 *  3. Mindestens 2 px transparenter Rand oben und unten je Zelle (Anti-Alias-/
 *     Filter-Sicherheit; gemessen 3/4 px).
 *  4. sheet.json konsumkompatibel: cellPx 96, cols/rows 4, framesSource/dirsSource
 *     unverändert, Flammen-Quelle fixiert.
 *  5. Spiegel-Vertrag: Zeile 3 = horizontales Spiegelbild von Zeile 1 (Zelle für Zelle).
 */
const ROOT = new URL("..", import.meta.url).pathname;
const WISP_DIR = join(ROOT, "public/v2/enemies/wisp");
const CELL = 96;
const ALPHA = 8;

/** Minimaler PNG-Decoder für RGBA 8-bit non-interlaced (Format der Lane-PNGs). */
function decodePng(path: string): { w: number; h: number; rgba: Uint8Array } {
  const d = readFileSync(path);
  expect(d.readUInt32BE(0), "PNG-Signatur").toBe(0x89504e47);
  const w = d.readUInt32BE(16);
  const h = d.readUInt32BE(20);
  const bitDepth = d[24];
  const colorType = d[25];
  const interlace = d[28];
  expect(bitDepth, "8-bit").toBe(8);
  expect(colorType, "RGBA").toBe(6);
  expect(interlace, "non-interlaced").toBe(0);
  const idat: Uint8Array[] = [];
  let idatLen = 0;
  let off = 8;
  while (off < d.length) {
    const len = d.readUInt32BE(off);
    const type = d.toString("ascii", off + 4, off + 8);
    if (type === "IDAT") {
      idat.push(d.subarray(off + 8, off + 8 + len));
      idatLen += len;
    }
    off += 12 + len;
  }
  const packed = new Uint8Array(idatLen);
  let po = 0;
  for (const ch of idat) {
    packed.set(ch, po);
    po += ch.length;
  }
  const raw = inflateSync(packed) as unknown as Uint8Array;
  const stride = w * 4;
  const out = new Uint8Array(w * h * 4);
  const paeth = (a: number, b: number, c: number): number => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[pos++];
    const line = raw.subarray(pos, pos + stride);
    pos += stride;
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? cur[x - 4] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= 4 ? prev[x - 4] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) v += paeth(a, b, c);
      cur[x] = v & 0xff;
    }
  }
  return { w, h, rgba: out };
}

const ATLAS = join(WISP_DIR, "atlas.png");

describe("m11-assets-wisp-zellbleed-import: Atlas-/Zellformat", () => {
  it("atlas.png existiert, ist 384² RGBA und 4×4 Zellen à 96 px mit Inhalt", () => {
    expect(existsSync(ATLAS)).toBe(true);
    const px = decodePng(ATLAS);
    expect(px.w).toBe(384);
    expect(px.h).toBe(384);
    for (let i = 0; i < 16; i++) {
      const r = Math.floor(i / 4);
      const c = i % 4;
      let n = 0;
      for (let y = 0; y < CELL; y++) {
        for (let x = 0; x < CELL; x++) {
          if (px.rgba[((r * CELL + y) * px.w + (c * CELL + x)) * 4 + 3] >= ALPHA) n++;
        }
      }
      expect(n, `Zelle ${i} hat Inhalt`).toBeGreaterThan(100);
    }
  });
});

describe("m11-assets-wisp-zellbleed-import: 0 opake Pixel an den Zellkanten", () => {
  it("alle 16 Zellen: y=0 und y=95 enthalten kein opakes Pixel (alpha ≥ 8)", () => {
    const px = decodePng(ATLAS);
    const bad: Array<{ cell: number; edge: "top" | "bottom"; pixels: number }> = [];
    for (let i = 0; i < 16; i++) {
      const r = Math.floor(i / 4);
      const c = i % 4;
      let top = 0;
      let bottom = 0;
      for (let x = 0; x < CELL; x++) {
        if (px.rgba[((r * CELL) * px.w + (c * CELL + x)) * 4 + 3] >= ALPHA) top++;
        if (px.rgba[((r * CELL + CELL - 1) * px.w + (c * CELL + x)) * 4 + 3] >= ALPHA) bottom++;
      }
      if (top > 0) bad.push({ cell: i, edge: "top", pixels: top });
      if (bottom > 0) bad.push({ cell: i, edge: "bottom", pixels: bottom });
    }
    expect(bad, "Vorher 13/16 TOP und 10/16 BOT — Soll 0/16").toEqual([]);
  });

  it("mindestens 2 px transparenter Rand oben und unten in jeder Zelle", () => {
    const px = decodePng(ATLAS);
    const tight: Array<{ cell: number; top: number; bottom: number }> = [];
    for (let i = 0; i < 16; i++) {
      const r = Math.floor(i / 4);
      const c = i % 4;
      const rowOpaque = (y: number): boolean => {
        for (let x = 0; x < CELL; x++) {
          if (px.rgba[((r * CELL + y) * px.w + (c * CELL + x)) * 4 + 3] >= ALPHA) return true;
        }
        return false;
      };
      let top = 0;
      while (top < CELL && !rowOpaque(top)) top++;
      let bottom = 0;
      while (bottom < CELL && !rowOpaque(CELL - 1 - bottom)) bottom++;
      if (top < 2 || bottom < 2) tight.push({ cell: i, top, bottom });
    }
    expect(tight, "Zellen mit < 2 px Rand").toEqual([]);
  });
});

describe("m11-assets-wisp-zellbleed-import: Sheet-Konsum unverändert", () => {
  it("sheet.json: cellPx 96, 4×4, framesSource/dirsSource + Flammen-Quelle", () => {
    const sheet = JSON.parse(readFileSync(join(WISP_DIR, "sheet.json"), "utf8"));
    expect(sheet.cellPx).toBe(96);
    expect(sheet.cols).toBe(4);
    expect(sheet.rows).toBe(4);
    expect(sheet.framesSource).toEqual([0, 2, 4, 6]);
    expect(sheet.dirsSource).toEqual([0, 2, 4, "mirror(2)"]);
    expect(sheet.quelle?.albedo, "Neuimport aus der Flammen-OP-Albedo").toBe("wisp_albedo_flame.png");
    expect(sheet.quelle?.sha256_16).toBe("5473a86dd6c65049");
  });

  it("Spiegel-Vertrag: Zeile 3 ist das horizontale Spiegelbild von Zeile 1", () => {
    const px = decodePng(ATLAS);
    const cell = (row: number, col: number, x: number, y: number, k: number): number =>
      px.rgba[((row * CELL + y) * px.w + (col * CELL + x)) * 4 + k];
    for (let col = 0; col < 4; col++) {
      for (let y = 0; y < CELL; y++) {
        for (let x = 0; x < CELL; x++) {
          for (let k = 0; k < 4; k++) {
            if (cell(3, col, x, y, k) !== cell(1, col, CELL - 1 - x, y, k)) {
              throw new Error(`Spiegel-Vertrag verletzt: Zelle (3,${col}) x=${x} y=${y} k=${k}`);
            }
          }
        }
      }
    }
    expect(true).toBe(true);
  });
});
