import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path/zlib bereit.
import { readFileSync, existsSync } from "node:fs";
// @ts-ignore
import { join } from "node:path";
// @ts-ignore
import { inflateSync } from "node:zlib";

/**
 * m11-assets-zellframing-rest-a (#29561): Zell-Framing der 8 Gegneratlanten
 * abom/lich/voidcaller/bat/reaper_bat/ghoul/imp/gargoyle.
 *
 * Ursache war Framing, nicht Bildqualitaet: der 96er-Zell-Import croppte jede
 * Quellzelle mit festem Inset, die Figur war groesser als der Zell-Bleed und
 * wurde an der Zellkante angeschnitten (im Spiel abgeschnittene Fuesse/Koepfe).
 * Fix: gemeinsames quadratisches Crop-Fenster aus der Union-Bbox aller 16 Zellen
 * + 4 px Rand (scripts/m11-enemy-zellframing-rest-a.mjs), Neuableitung aus der
 * vorhandenen Bestandsquelle je Typ.
 *
 * Pins (je Typ):
 *  1. Atlas 384² RGBA, 4x4 Zellen a 96 px, jede Zelle hat Inhalt.
 *  2. 0 opake Pixel (alpha >= 8) an y=0 und y=95 in ALLEN 16 Zellen.
 *  3. Mindestens 2 px transparenter Rand oben und unten je Zelle.
 *  4. sheet.json konsumkompatibel + eingefroren: cellPx 96, cols/rows 4,
 *     framesSource/dirsSource, worldHeightM (Anker-/Groessenvertrag), 16 Zellen,
 *     4 Frames je Richtung; Herleitung nennt den Zellframing-Eingriff.
 *  5. Spiegel-Vertrag: Zeile 3 = horizontales Spiegelbild von Zeile 1.
 *
 * Bewusst nur diese 8 Typen: keine Erwartung an Atlanten anderer Typen (die
 * Schwester-Lane m11-assets-zellframing-top6 besitzt ihre 6 Typen selbst).
 */
const ROOT = new URL("..", import.meta.url).pathname;
const CELL = 96;
const ALPHA = 8;

const TYPEN = [
  { id: "abom", worldHeightM: 1.5 },
  { id: "lich", worldHeightM: 1.4 },
  { id: "voidcaller", worldHeightM: 1.35 },
  { id: "bat", worldHeightM: 1.0 },
  { id: "reaper_bat", worldHeightM: 1.15 },
  { id: "ghoul", worldHeightM: 1.1 },
  { id: "imp", worldHeightM: 0.85 },
  { id: "gargoyle", worldHeightM: 1.3 },
] as const;

/** Minimaler PNG-Decoder fuer RGBA 8-bit non-interlaced (Format der Atlanten). */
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

function atlasPath(id: string): string {
  return join(ROOT, "public/v2/enemies", id, "atlas.png");
}

function sheetPath(id: string): string {
  return join(ROOT, "public/v2/enemies", id, "sheet.json");
}

describe("m11-assets-zellframing-rest-a: Atlas-/Zellformat (8 Typen)", () => {
  it.each(TYPEN.map((t) => [t.id]))("%s: atlas.png 384² RGBA, 4x4 Zellen a 96 px, alle 16 mit Inhalt", (id) => {
    const p = atlasPath(id as string);
    expect(existsSync(p), `${id} atlas.png`).toBe(true);
    const px = decodePng(p);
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
      expect(n, `${id} Zelle ${i} hat Inhalt`).toBeGreaterThan(100);
    }
  });
});

describe("m11-assets-zellframing-rest-a: 0 opake Pixel an den Zellkanten", () => {
  it.each(TYPEN.map((t) => [t.id]))("%s: alle 16 Zellen y=0/y=95 frei (alpha >= 8)", (id) => {
    const px = decodePng(atlasPath(id as string));
    const bad: Array<{ cell: number; edge: "top" | "bottom"; pixels: number }> = [];
    for (let i = 0; i < 16; i++) {
      const r = Math.floor(i / 4);
      const c = i % 4;
      let top = 0;
      let bottom = 0;
      for (let x = 0; x < CELL; x++) {
        if (px.rgba[(r * CELL * px.w + (c * CELL + x)) * 4 + 3] >= ALPHA) top++;
        if (px.rgba[((r * CELL + CELL - 1) * px.w + (c * CELL + x)) * 4 + 3] >= ALPHA) bottom++;
      }
      if (top > 0) bad.push({ cell: i, edge: "top", pixels: top });
      if (bottom > 0) bad.push({ cell: i, edge: "bottom", pixels: bottom });
    }
    expect(bad, `${id}: Soll 0/16 TOP und 0/16 BOT`).toEqual([]);
  });

  it.each(TYPEN.map((t) => [t.id]))("%s: mindestens 2 px transparenter Rand oben und unten je Zelle", (id) => {
    const px = decodePng(atlasPath(id as string));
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
    expect(tight, `${id}: Zellen mit < 2 px Rand`).toEqual([]);
  });
});

describe("m11-assets-zellframing-rest-a: Sheet-Konsum unveraendert (Anker-/Groessenvertrag)", () => {
  it.each(TYPEN.map((t) => [t.id, t.worldHeightM]))("%s: cellPx 96, 4x4, Frames/Richtungen, worldHeightM %s", (id, worldHeightM) => {
    const sheet = JSON.parse(readFileSync(sheetPath(id as string), "utf8"));
    expect(sheet.id).toBe(id);
    expect(sheet.cellPx).toBe(96);
    expect(sheet.cols).toBe(4);
    expect(sheet.rows).toBe(4);
    expect(sheet.framesSource).toEqual([0, 2, 4, 6]);
    expect(sheet.dirsSource).toEqual([0, 2, 4, "mirror(2)"]);
    // Anker-Offset: Figur steht auf der Zell-Unterkante; die Weltgroesse kommt aus
    // worldHeightM und darf sich durch den Zellframing-Eingriff nicht verschieben.
    expect(sheet.worldHeightM).toBe(worldHeightM);
    expect(sheet.cols * sheet.rows).toBe(16);
    expect(sheet.framesSource.length).toBe(4);
    expect(String(sheet.herleitung)).toContain("ZELLFRAMING (m11-assets-zellframing-rest-a)");
  });

  it("kein Typ dieser Lane hat Zell-Layout oder Quell-Vertrag gewechselt", () => {
    for (const t of TYPEN) {
      const sheet = JSON.parse(readFileSync(sheetPath(t.id), "utf8"));
      expect(sheet.cellPx, `${t.id} cellPx`).toBe(96);
      expect(sheet.cols, `${t.id} cols`).toBe(4);
      expect(sheet.rows, `${t.id} rows`).toBe(4);
      // Richtungsvertrag des Billboard-Atlasses: 4 Reihen, Reihe 3 gespiegeltes W.
      expect(sheet.dirsSource, `${t.id} dirsSource`).toEqual([0, 2, 4, "mirror(2)"]);
    }
  });
});

describe("m11-assets-zellframing-rest-a: Spiegel-Vertrag", () => {
  it.each(TYPEN.map((t) => [t.id]))("%s: Zeile 3 ist das horizontale Spiegelbild von Zeile 1", (id) => {
    const px = decodePng(atlasPath(id as string));
    const at = (row: number, col: number, x: number, y: number, k: number): number =>
      px.rgba[((row * CELL + y) * px.w + (col * CELL + x)) * 4 + k];
    let broken: string | null = null;
    for (let col = 0; col < 4 && !broken; col++) {
      for (let y = 0; y < CELL && !broken; y++) {
        for (let x = 0; x < CELL && !broken; x++) {
          for (let k = 0; k < 4; k++) {
            if (at(3, col, x, y, k) !== at(1, col, CELL - 1 - x, y, k)) {
              broken = `Zelle (3,${col}) x=${x} y=${y} k=${k}`;
              break;
            }
          }
        }
      }
    }
    expect(broken, `${id}: Spiegel-Vertrag`).toBeNull();
  });
});
