import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path/zlib bereit.
import { readFileSync, existsSync } from "node:fs";
// @ts-ignore
import { join } from "node:path";
// @ts-ignore
import { inflateSync } from "node:zlib";

/**
 * m11-assets-zellframing-rest-b (#29600–#29602): Zell-Framing-Rest der
 * Gegneratlanten Teil B — bog_rat, witchling, crow, harpy, knight, wraith, spider.
 *
 * Inventar-Befund (requests.md, m11-assets-wisp-zellbleed-import): alle 7 hatten
 * Bildkontakt an der Zell-Ober-/Unterkante (bog_rat 14/16, witchling 14/13,
 * crow 8/8, harpy 8/7, knight 8/3, wraith 7/12, spider 5/6 TOP/BOT). Ursache wie
 * beim wisp: 16-px-Inset-Crop je Zelle, Figur größer als der Zell-Bleed.
 * Fix: gemeinsame Union-Bbox + 4 px Rand je Typ (scripts/m11-enemy-zellframing-rest-b.mjs),
 * Neuableitung aus dem vorhandenen 8×8-Kontaktbogen, kein Re-Forge.
 *
 * Pins:
 *  1. Atlas 384² RGBA, 4×4 à 96 px, jede Zelle hat Inhalt.
 *  2. 0 opake Pixel (alpha ≥ 8) an y=0 und y=95 in ALLEN 16 Zellen (Kriterium).
 *  3. Mindestens 2 px transparenter Rand oben und unten je Zelle.
 *  4. sheet.json konsumkompatibel: cellPx 96, cols/rows 4, framesSource/dirsSource,
 *     worldHeightM (Frame-Anker/Größe) und Quelle unverändert.
 *  5. Spiegel-Vertrag: Zeile 3 = horizontales Spiegelbild von Zeile 1 (Zelle für Zelle).
 */
const ROOT = new URL("..", import.meta.url).pathname;
const ENEMIES = join(ROOT, "public/v2/enemies");
const CELL = 96;
const ALPHA = 8;

type Typ = { id: string; worldHeightM: number; doneDir: string; albedo: string };
const TYPEN: Typ[] = [
  { id: "bog_rat", worldHeightM: 0.72, doneDir: "20261130-152455-bog-rat-3651", albedo: "bog-rat_albedo.png" },
  { id: "witchling", worldHeightM: 0.9, doneDir: "20261129-054319-witchling-4ca8", albedo: "witchling_albedo.png" },
  { id: "crow", worldHeightM: 0.85, doneDir: "20261129-071541-crow-b030", albedo: "crow_albedo.png" },
  { id: "harpy", worldHeightM: 1.1, doneDir: "20261129-062910-harpy-7d8c", albedo: "harpy_albedo.png" },
  { id: "knight", worldHeightM: 1.25, doneDir: "20261129-035021-knight-9711", albedo: "knight_albedo.png" },
  { id: "wraith", worldHeightM: 1.2, doneDir: "20261129-052000-wraith-b845", albedo: "wraith_albedo.png" },
  { id: "spider", worldHeightM: 0.59, doneDir: "20261130-151029-spider-57b6", albedo: "spider_albedo.png" },
];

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

describe("m11-assets-zellframing-rest-b: Atlas-/Zellformat (7 Typen)", () => {
  for (const t of TYPEN) {
    it(`${t.id}: 384² RGBA, 4×4 à 96 px, alle 16 Zellen mit Inhalt`, () => {
      const path = join(ENEMIES, t.id, "atlas.png");
      expect(existsSync(path), `${t.id}/atlas.png existiert`).toBe(true);
      const px = decodePng(path);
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
        expect(n, `${t.id} Zelle ${i} hat Inhalt`).toBeGreaterThan(100);
      }
    });
  }
});

describe("m11-assets-zellframing-rest-b: 0 opake Pixel an den Zellkanten", () => {
  for (const t of TYPEN) {
    it(`${t.id}: y=0 und y=95 in allen 16 Zellen frei (alpha ≥ 8)`, () => {
      const px = decodePng(join(ENEMIES, t.id, "atlas.png"));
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
      expect(bad, `${t.id}: Vorher TOP/BOT laut Inventar belegt — Soll 0/16`).toEqual([]);
    });

    it(`${t.id}: mindestens 2 px transparenter Rand oben und unten je Zelle`, () => {
      const px = decodePng(join(ENEMIES, t.id, "atlas.png"));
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
      expect(tight, `${t.id}: Zellen mit < 2 px Rand`).toEqual([]);
    });
  }
});

describe("m11-assets-zellframing-rest-b: Sheet-Konsum + Anker unverändert", () => {
  for (const t of TYPEN) {
    it(`${t.id}: cellPx 96, 4×4, framesSource/dirsSource/worldHeightM + Quelle`, () => {
      const sheet = JSON.parse(readFileSync(join(ENEMIES, t.id, "sheet.json"), "utf8"));
      expect(sheet.id).toBe(t.id);
      expect(sheet.cellPx).toBe(96);
      expect(sheet.cols).toBe(4);
      expect(sheet.rows).toBe(4);
      expect(sheet.framesSource).toEqual([0, 2, 4, 6]);
      expect(sheet.dirsSource).toEqual([0, 2, 4, "mirror(2)"]);
      expect(sheet.worldHeightM).toBe(t.worldHeightM);
      expect(sheet.quelle?.doneDir).toBe(t.doneDir);
      expect(sheet.quelle?.albedo).toBe(t.albedo);
      expect(sheet.zellframing?.lane).toBe("m11-assets-zellframing-rest-b");
      expect(sheet.zellframing?.marginPx).toBe(4);
      expect(sheet.zellframing?.beruehrt).toEqual({ top: 0, bottom: 0 });
    });
  }
});

describe("m11-assets-zellframing-rest-b: Spiegel-Vertrag", () => {
  for (const t of TYPEN) {
    it(`${t.id}: Zeile 3 ist das horizontale Spiegelbild von Zeile 1`, () => {
      const px = decodePng(join(ENEMIES, t.id, "atlas.png"));
      const cell = (row: number, col: number, x: number, y: number, k: number): number =>
        px.rgba[((row * CELL + y) * px.w + (col * CELL + x)) * 4 + k];
      for (let col = 0; col < 4; col++) {
        for (let y = 0; y < CELL; y++) {
          for (let x = 0; x < CELL; x++) {
            for (let k = 0; k < 4; k++) {
              if (cell(3, col, x, y, k) !== cell(1, col, CELL - 1 - x, y, k)) {
                throw new Error(`${t.id}: Spiegel-Vertrag verletzt: Zelle (3,${col}) x=${x} y=${y} k=${k}`);
              }
            }
          }
        }
      }
      expect(true).toBe(true);
    });
  }
});
