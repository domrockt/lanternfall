import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path/zlib bereit.
import { readFileSync, existsSync } from "node:fs";
// @ts-ignore
import { join } from "node:path";
// @ts-ignore
import { inflateSync } from "node:zlib";
// @ts-ignore — reines Node-ESM-Werkzeug der Lane (keine Typdeklaration, kein Build-Artefakt)
import * as tooling from "../scripts/m11-enemy-zellframing-import.mjs";

/**
 * m11-assets-zellframing-top6 (#28880): Sammel-Pin für den Zell-Framing-Fix der
 * 6 schlimmsten Bestands-Gegneratlanten.
 *
 * Befund (Inventar der Lane m11-assets-wisp-zellbleed-import): alle 21 96er-Atlanten
 * schnitten die Figur an der Zellkante an. Diese Lane leitet 6 Typen mit einem
 * gemeinsamen Union-Bbox-Crop-Fenster (volle Quellzelle + 4 px Rand im 128er-Maßstab)
 * aus den vorhandenen Albedo-Kontaktbögen neu ab — kein Forge-Re-Render.
 *
 * Pins:
 *  1. Format: 384² RGBA, 4×4 Zellen à 96 px, jede Zelle hat Inhalt.
 *  2. 0 opake Pixel (alpha ≥ 8) an y=0 UND y=95 in allen 16 Zellen (das Kriterium).
 *  3. Mindestens 3 px transparenter Rand oben/unten, 4 px links/rechts je Zelle.
 *  4. Kein Bildanteil verloren: Figur je Zelle ≥ 70 px hoch und ≥ 30 px breit,
 *     BBox-Zentrum innerhalb 48 ± 8 px (zentriert, nicht in die Ecke geschoben).
 *  5. Layout-Konstanten unverändert: cellPx 96, cols/rows 4, framesSource [0,2,4,6],
 *     dirsSource [0,2,4,"mirror(2)"] für alle 6 sheet.json.
 *  6. Spiegel-Vertrag: Zeile 3 = horizontales Spiegelbild von Zeile 1.
 *  7. Bbox-Crop-Reinheit der Werkzeug-Logik (computeGeometry/importAtlas) am
 *     synthetischen Sheet: Fenster deckt die Union + Rand ab, keine Randpixel im
 *     Ergebnis, Figurgröße bleibt erhalten.
 */
const ROOT = new URL("..", import.meta.url).pathname;
const TYPEN = ["banshee", "skeleton", "scarecrow", "cultist", "bogzombie", "golem"] as const;
const CELL = 96;
const ALPHA = 8;
const VORHER: Record<string, { top: number; bot: number }> = {
  banshee: { top: 15, bot: 15 },
  skeleton: { top: 15, bot: 15 },
  scarecrow: { top: 16, bot: 15 },
  cultist: { top: 16, bot: 13 },
  bogzombie: { top: 15, bot: 13 },
  golem: { top: 15, bot: 16 },
};

/** Minimaler PNG-Decoder für RGBA 8-bit non-interlaced (Format der Lane-PNGs). */
function decodePng(path: string): { w: number; h: number; rgba: Uint8Array } {
  const d = readFileSync(path);
  expect(d.readUInt32BE(0), "PNG-Signatur").toBe(0x89504e47);
  const w = d.readUInt32BE(16);
  const h = d.readUInt32BE(20);
  expect(d[24], "8-bit").toBe(8);
  expect(d[25], "RGBA").toBe(6);
  expect(d[28], "non-interlaced").toBe(0);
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

type CellStat = {
  opaque: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  bbox: { minx: number; miny: number; maxx: number; maxy: number } | null;
};

function cellsOf(px: { w: number; h: number; rgba: Uint8Array }): CellStat[] {
  const cells: CellStat[] = [];
  for (let i = 0; i < 16; i++) {
    const r = Math.floor(i / 4);
    const c = i % 4;
    let opaque = 0;
    let top = 0;
    let bottom = 0;
    let left = 0;
    let right = 0;
    let minx = CELL;
    let miny = CELL;
    let maxx = -1;
    let maxy = -1;
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        const a = px.rgba[((r * CELL + y) * px.w + (c * CELL + x)) * 4 + 3];
        if (a < ALPHA) continue;
        opaque++;
        if (y === 0) top++;
        if (y === CELL - 1) bottom++;
        if (x === 0) left++;
        if (x === CELL - 1) right++;
        if (x < minx) minx = x;
        if (x > maxx) maxx = x;
        if (y < miny) miny = y;
        if (y > maxy) maxy = y;
      }
    }
    cells.push({
      opaque, top, bottom, left, right,
      bbox: maxx < 0 ? null : { minx, miny, maxx, maxy },
    });
  }
  return cells;
}

const atlasPath = (typ: string): string => join(ROOT, "public/v2/enemies", typ, "atlas.png");

describe("m11-assets-zellframing-top6: Format + Zellkanten (Sammel-Gate)", () => {
  for (const typ of TYPEN) {
    it(`${typ}: 384² RGBA, 4×4 à 96 px, Inhalt je Zelle`, () => {
      expect(existsSync(atlasPath(typ)), `fehlt: ${atlasPath(typ)}`).toBe(true);
      const px = decodePng(atlasPath(typ));
      expect(px.w).toBe(384);
      expect(px.h).toBe(384);
      for (const c of cellsOf(px)) expect(c.opaque, "Zelle hat Inhalt").toBeGreaterThan(100);
    });

    it(`${typ}: 0 opake Pixel an y=0/y=95 (vorher ${VORHER[typ].top}/${VORHER[typ].bot})`, () => {
      const cells = cellsOf(decodePng(atlasPath(typ)));
      const bad = cells
        .map((c, i) => ({ i, top: c.top, bottom: c.bottom }))
        .filter((c) => c.top > 0 || c.bottom > 0);
      expect(bad, `${typ}: Zellen mit Randkontakt`).toEqual([]);
    });

    it(`${typ}: Figur vollständig und zentriert (kein Bildanteil verloren)`, () => {
      const cells = cellsOf(decodePng(atlasPath(typ)));
      for (const [i, c] of cells.entries()) {
        expect(c.bbox, `Zelle ${i} BBox`).not.toBeNull();
        const b = c.bbox!;
        const w = b.maxx - b.minx + 1;
        const h = b.maxy - b.miny + 1;
        expect(h, `Zelle ${i} Höhe`).toBeGreaterThanOrEqual(70);
        expect(w, `Zelle ${i} Breite`).toBeGreaterThanOrEqual(30);
        expect(h, `Zelle ${i} Höhe passt in die Zelle`).toBeLessThanOrEqual(CELL - 4);
        expect(b.miny, `Zelle ${i} Rand oben`).toBeGreaterThanOrEqual(3);
        expect(CELL - 1 - b.maxy, `Zelle ${i} Rand unten`).toBeGreaterThanOrEqual(3);
        expect(b.minx, `Zelle ${i} Rand links`).toBeGreaterThanOrEqual(4);
        expect(CELL - 1 - b.maxx, `Zelle ${i} Rand rechts`).toBeGreaterThanOrEqual(4);
        expect(Math.abs((b.minx + b.maxx) / 2 - 47.5), `Zelle ${i} Zentrum x`).toBeLessThanOrEqual(8);
        expect(Math.abs((b.miny + b.maxy) / 2 - 47.5), `Zelle ${i} Zentrum y`).toBeLessThanOrEqual(10);
      }
    });

    it(`${typ}: Spiegel-Vertrag Zeile 3 = Spiegel von Zeile 1`, () => {
      const px = decodePng(atlasPath(typ));
      const cell = (row: number, col: number, x: number, y: number, k: number): number =>
        px.rgba[((row * CELL + y) * px.w + (col * CELL + x)) * 4 + k];
      for (let col = 0; col < 4; col++) {
        for (let y = 0; y < CELL; y++) {
          for (let x = 0; x < CELL; x++) {
            for (let k = 0; k < 4; k++) {
              if (cell(3, col, x, y, k) !== cell(1, col, CELL - 1 - x, y, k)) {
                throw new Error(`${typ}: Spiegel-Vertrag verletzt (3,${col}) x=${x} y=${y} k=${k}`);
              }
            }
          }
        }
      }
      expect(true).toBe(true);
    });
  }
});

describe("m11-assets-zellframing-top6: Layout-Konstanten bleiben unverändert", () => {
  for (const typ of TYPEN) {
    it(`${typ}/sheet.json: cellPx 96, 4×4, Frames/Richtungen + framing-Feld`, () => {
      const sheet = JSON.parse(readFileSync(join(ROOT, "public/v2/enemies", typ, "sheet.json"), "utf8"));
      expect(sheet.cellPx).toBe(96);
      expect(sheet.cols).toBe(4);
      expect(sheet.rows).toBe(4);
      expect(sheet.framesSource).toEqual([0, 2, 4, 6]);
      expect(sheet.dirsSource).toEqual([0, 2, 4, "mirror(2)"]);
      expect(sheet.framing?.mode).toContain("union-bbox");
      expect(sheet.framing?.marginPx).toBe(4);
      expect(sheet.framing?.insetAlbedoPx).toBe(0);
    });
  }
});

describe("m11-assets-zellframing-top6: Bbox-Crop-Reinheit der Werkzeug-Logik", () => {
  it("computeGeometry/importAtlas: Union + Rand im Fenster, keine Randpixel", () => {
    const S = 128;
    const W = S * 4;
    const sheet = { width: W, height: W, rgba: new Uint8Array(W * W * 4) };
    // 4×4 Zellen mit unterschiedlichen Rechtecken (Union = 20..112 x 10..117).
    const rects = [
      { x0: 20, y0: 10, x1: 60, y1: 100 },
      { x0: 30, y0: 20, x1: 70, y1: 117 },
      { x0: 40, y0: 15, x1: 112, y1: 90 },
      { x0: 25, y0: 30, x1: 55, y1: 110 },
    ];
    for (let br = 0; br < 4; br++) {
      for (let bc = 0; bc < 4; bc++) {
        const r = rects[(br + bc) % 4];
        for (let y = r.y0; y <= r.y1; y++) {
          for (let x = r.x0; x <= r.x1; x++) {
            const o = (((br * S + y) * W) + bc * S + x) * 4;
            sheet.rgba[o] = 200;
            sheet.rgba[o + 1] = 100;
            sheet.rgba[o + 2] = 50;
            sheet.rgba[o + 3] = 255;
          }
        }
      }
    }
    const built = tooling.importAtlas({ sheet, srcCell: S, atlasCell: 96, marginPx: 4 });
    expect(built.width).toBe(384);
    expect(built.height).toBe(384);
    expect(built.geometry.union).toMatchObject({ contentW: 93, contentH: 108 });
    // Fenster deckt die Union vollständig ab und ist quadratisch.
    const win = built.geometry.window;
    expect(win.side).toBeGreaterThanOrEqual(108);
    expect(win.x0).toBeLessThanOrEqual(20);
    expect(win.x0 + win.side).toBeGreaterThanOrEqual(112);
    expect(win.y0).toBeLessThanOrEqual(10);
    expect(win.y0 + win.side).toBeGreaterThanOrEqual(117);
    // Ergebnis: kein Randkontakt, Inhalt vollständig da.
    const cells = cellsOf({ w: built.width, h: built.height, rgba: built.rgba });
    for (const c of cells) {
      expect(c.top).toBe(0);
      expect(c.bottom).toBe(0);
      expect(c.left).toBe(0);
      expect(c.right).toBe(0);
      expect(c.opaque).toBeGreaterThan(1000);
      expect(c.bbox!.miny).toBeGreaterThanOrEqual(3);
      expect(CELL - 1 - c.bbox!.maxy).toBeGreaterThanOrEqual(3);
    }
    const geom = tooling.computeGeometry(sheet, S, 96, 4);
    expect(geom.window.side).toBe(win.side);
  });
});
