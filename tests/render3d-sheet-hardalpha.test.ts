/**
 * Tests Lane m11-assets-gegner-sheet-hardalpha (K4).
 *
 * Vertrag: die 8 SHEET_CLASSES-Atlanten (banshee, skeleton, scarecrow, bogzombie,
 * cultist, harpy, imp, golem) sind auf Binaer-Alpha + max. 8 Toene je Zelle
 * umgerechnet. Der Test prueft die COMMITTETEN PNGs direkt (PNG-Decode im Test,
 * kein Screenshot-Vergleich):
 *
 *  1. Zellraster: Masse == cols/rows/cellPx aus `sheet.json` (Reihenfolge und
 *     Posenzahl bleiben, was der Shader erwartet), `sheet.json` unangetastet.
 *  2. 0 Texel mit 0 < a < 255 (harte Kante; Shader testet a > 127).
 *  3. <= 8 distinkte RGB je Zelle unter den opaken Texeln; verworfenes Alpha
 *     hat auch RGB = 0 (kein Farb-Bleed).
 *  4. Determinismus/Idempotenz: Umrechnung des committeten PNGs liefert
 *     pixelgleiches RGBA (Byte-Vergleich, nicht deflate-Bytes).
 *  5. Hoehen-Vertrag: `measureCellContent` (src/render3d/billboards.ts, Schwelle
 *     BILLBOARD_ALPHA_TEST_BYTE) liefert je Typ die K1-Baseline => Sichtbar-
 *     Hoehe aendert sich durch die Binarisierung nicht (exakt, nicht nur im Band).
 *
 * Kein Selbstbezug: die Baseline-Zahlen sind die K1-Messung (Stand abeb0088,
 * nachgerechnet vom Reviewer) und stehen als committete Kopie hier; das Sheet
 * liefert nur den Ist-Wert. Ebenso gepinnt: der Spiegel-Vertrag Zeile 3 =
 * Spiegel(Zeile 1) und die Palette-Pfade (buildTypePalette /
 * ensureChromaCoverage), die auf den fertigen Sheets im Shortcut liegen.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
// @ts-ignore
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-ignore — Werkzeug ist plain ESM (.mjs), Vitest loest es auf.
import * as tool from "../scripts/m11-sheet-hardalpha.mjs";
const { ALPHA_CUT, MAX_TONES, TYPES, decodePng, hardenSheet } = tool as any;
import { BILLBOARD_ALPHA_TEST_BYTE, measureCellContent } from "../src/render3d/billboards";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

/**
 * K1-Baseline (Zellfuellung bei Schwelle >127, exakt — nicht gerundet).
 * Invariante: die Binarisierung aendert die Maske `a > 127` nicht, also ist der
 * Wert bitgleich zu vorher (K1/K3).
 */
const FILL_BASELINE: Record<string, number> = {
  banshee: 0.875,
  skeleton: 0.84375,
  scarecrow: 0.8645833333333334,
  bogzombie: 0.8645833333333334,
  cultist: 0.8541666666666666,
  // harpy/imp: Lane m11-assets-gegner-harpy-imp-groesse (Zell-Zuschnitt K2)
  // hat die Fransenzeilen der hoechsten Zellen entfernt -> neue Fuellung.
  harpy: 79 / 96,
  imp: 80 / 96,
  golem: 0.8645833333333334,
};

type Sheet = {
  type: string;
  meta: { cellPx: number; cols: number; rows: number; id: string };
  width: number;
  height: number;
  rgba: Uint8Array;
  buf: Uint8Array;
};

function load(type: string): Sheet {
  const dir = join(ROOT, "public/v2/enemies", type);
  const meta = JSON.parse(readFileSync(join(dir, "sheet.json"), "utf8"));
  const buf = readFileSync(join(dir, "atlas.png"));
  const img = decodePng(buf);
  return { type, meta, width: img.width, height: img.height, rgba: img.rgba, buf };
}

function colorsPerCell(s: Sheet): number[] {
  const cell = s.meta.cellPx;
  const out: number[] = [];
  for (let cy = 0; cy < s.meta.rows; cy++) {
    for (let cx = 0; cx < s.meta.cols; cx++) {
      const set = new Set<number>();
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const o = (((cy * cell + y) * s.width) + cx * cell + x) * 4;
          if (s.rgba[o + 3] < ALPHA_CUT) continue;
          set.add((s.rgba[o] << 16) | (s.rgba[o + 1] << 8) | s.rgba[o + 2]);
        }
      }
      out.push(set.size);
    }
  }
  return out;
}

const sheets = TYPES.map((t: string) => load(t));

describe("m11-sheet-hardalpha: Zellraster", () => {
  it("alle 8 Atlanten sind 4x4x96 px wie sheet.json", () => {
    expect(sheets).toHaveLength(8);
    for (const s of sheets) {
      expect(s.meta.cellPx, s.type).toBe(96);
      expect(s.meta.cols, s.type).toBe(4);
      expect(s.meta.rows, s.type).toBe(4);
      expect(s.meta.id, s.type).toBe(s.type);
      expect(s.width, s.type).toBe(s.meta.cols * s.meta.cellPx);
      expect(s.height, s.type).toBe(s.meta.rows * s.meta.cellPx);
    }
  });
});

describe("m11-sheet-hardalpha: Binaer-Alpha", () => {
  it("kein Texel mit 0 < a < 255", () => {
    for (const s of sheets) {
      let partial = 0;
      for (let i = 3; i < s.rgba.length; i += 4) {
        const a = s.rgba[i];
        if (a !== 0 && a !== 255) partial++;
      }
      expect(partial, `${s.type}: halbtransparente Texel`).toBe(0);
    }
  });

  it("verworfenes Alpha traegt kein RGB (kein Farb-Bleed)", () => {
    for (const s of sheets) {
      let dirty = 0;
      for (let o = 0; o < s.rgba.length; o += 4) {
        if (s.rgba[o + 3] === 0) dirty += s.rgba[o] + s.rgba[o + 1] + s.rgba[o + 2] > 0 ? 1 : 0;
      }
      expect(dirty, `${s.type}: farbige transparente Texel`).toBe(0);
    }
  });
});

describe("m11-sheet-hardalpha: Toene je Zelle", () => {
  it("hoechstens 8 distinkte RGB je Zelle", () => {
    // Vertragszahl pinnen: MAX_TONES kommt aus dem Werkzeug und darf sich
    // nicht unbemerkt erhoehen (sonst waere der Test selbstreferenziell).
    expect(MAX_TONES).toBe(8);
    for (const s of sheets) {
      const counts = colorsPerCell(s);
      expect(counts).toHaveLength(s.meta.cols * s.meta.rows);
      expect(Math.max(...counts), `${s.type}: Toene/Zelle`).toBeLessThanOrEqual(MAX_TONES);
      // Jede Zelle muss Inhalt haben (sonst waere die Pose verloren).
      expect(Math.min(...counts), `${s.type}: leere Zelle`).toBeGreaterThan(0);
    }
  });
});

describe("m11-sheet-hardalpha: Determinismus", () => {
  it("Umrechnung des committeten PNGs ist bitgleich (deterministisch + idempotent)", () => {
    for (const s of sheets) {
      const again = hardenSheet(s.rgba, s.width, s.height, s.meta.cellPx, s.meta.cols, s.meta.rows);
      // Pixel vergleichen, nicht deflate-Bytes (Node-/zlib-Version ist kein Vertrag).
      const a = Uint8Array.from(again.rgba as Uint8Array);
      const b = Uint8Array.from(s.rgba);
      expect(a.length).toBe(b.length);
      let diff = 0;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
      expect(diff, `${s.type}: abweichende Bytes`).toBe(0);
    }
  });

  it("hardenSheet ist rein (Input bleibt unveraendert)", () => {
    const s = sheets[0];
    const snapshot = Uint8Array.from(s.rgba);
    hardenSheet(s.rgba, s.width, s.height, s.meta.cellPx, s.meta.cols, s.meta.rows);
    expect(s.rgba.equals(snapshot)).toBe(true);
  });

  it("Binaerisierungs-Schwelle ist 128, auch bei a = 127 (Sattelfall)", () => {
    expect(ALPHA_CUT).toBe(128);
    expect(BILLBOARD_ALPHA_TEST_BYTE).toBe(127);
    // Synthetische Zelle: a = 127 und a = 128 muessen unterschiedlich fallen.
    const cell = 96;
    const w = cell * 4, h = cell * 4;
    const rgba = new Uint8Array(w * h * 4);
    const put = (x: number, y: number, a: number) => {
      const o = (y * w + x) * 4;
      rgba[o] = 200; rgba[o + 1] = 40; rgba[o + 2] = 40; rgba[o + 3] = a;
    };
    for (let y = 10; y < 40; y++) for (let x = 10; x < 40; x++) put(x, y, 127);
    for (let y = 50; y < 80; y++) for (let x = 10; x < 40; x++) put(x, y, 128);
    const out = hardenSheet(rgba, w, h, cell, 4, 4).rgba;
    const alphaAt = (x: number, y: number) => out[(y * w + x) * 4 + 3];
    expect(alphaAt(20, 20)).toBe(0);   // a = 127 -> 0
    expect(alphaAt(20, 60)).toBe(255); // a = 128 -> 255
  });
});

describe("m11-sheet-hardalpha: Palette-Bau (K2 ohne Shortcut)", () => {
  // Die Sheets selbst haben nach dem Umbau <= 8 Farben, laufen also im
  // Idempotenz-Shortcut von hardenSheet. Damit die eigentliche Palettierung
  // (buildTypePalette + ensureChromaCoverage, ~130 Zeilen) nicht ungetestet
  // bleibt, hier ein synthetischer Hist: brauner Koerper + 11,5 % Moos-Gruppe.
  const body: Array<[number, number, number, number]> = [
    [40, 36, 36, 2600], [70, 60, 52, 2100], [96, 84, 70, 1800],
    [130, 114, 96, 1500], [168, 150, 128, 1200], [205, 192, 170, 800],
  ];
  const moss: Array<[number, number, number, number]> = [
    [90, 150, 70, 520], [104, 160, 84, 420], [120, 176, 96, 360],
  ];
  const hist = new Map<number, number>();
  let total = 0;
  for (const [r, g, b, n] of [...body, ...moss]) {
    hist.set((r << 16) | (g << 8) | b, n);
    total += n;
  }
  const isGreen = (t: number[]) => t[1] > t[0] + 12 && t[1] > t[2] + 8;

  it("buildTypePalette liefert <= 8 Toene und ist deterministisch", () => {
    const a = tool.buildTypePalette(hist, 8);
    const b = tool.buildTypePalette(hist, 8);
    expect(a.length).toBeLessThanOrEqual(8);
    expect(a.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    for (const t of a) {
      expect(t).toHaveLength(3);
      for (const c of t) expect(Number.isInteger(c) && c >= 0 && c <= 255).toBe(true);
    }
  });

  it("ensureChromaCoverage opfert einen Slot fuer eine 11,5-%-Moos-Gruppe", () => {
    // Palette ohne Gruenton (nur Braungrau): die Moos-Gruppe muss sich einen
    // Slot holen, die beiden Luma-Anker duerfen nicht weichen.
    const plain = [
      [40, 36, 36], [70, 60, 52], [96, 84, 70],
      [130, 114, 96], [168, 150, 128], [205, 192, 170],
      [232, 224, 208], [255, 255, 255],
    ];
    const cov = tool.ensureChromaCoverage(plain.map((c) => c.slice()), hist, total);
    expect(cov.length).toBe(plain.length);
    expect(cov.some(isGreen), `kein Gruenton in ${JSON.stringify(cov)}`).toBe(true);
    // Anker (dunkelster und hellster Ton) bleiben erhalten.
    expect(cov).toContainEqual([40, 36, 36]);
    expect(cov).toContainEqual([255, 255, 255]);
    // Ohne signifikante Gruppe (Moos unter der 5-%-Schwelle) bleibt die Palette.
    const thin = new Map<number, number>();
    for (const [r, g, b, n] of body) thin.set((r << 16) | (g << 8) | b, n);
    thin.set((90 << 16) | (150 << 8) | 70, Math.round(total * 0.02));
    const same = tool.ensureChromaCoverage(plain.map((c) => c.slice()), thin, total * 1.02);
    expect(same.some(isGreen)).toBe(false);
  });
});

describe("m11-sheet-hardalpha: Spiegel-Vertrag der Zeilen", () => {
  it("Zeile 3 ist das horizontale Spiegelbild von Zeile 1 (je Zelle)", () => {
    for (const s of sheets) {
      const cell = s.meta.cellPx;
      let diff = 0;
      for (let cx = 0; cx < s.meta.cols; cx++) {
        for (let y = 0; y < cell; y++) {
          for (let x = 0; x < cell; x++) {
            const a = ((1 * cell + y) * s.width + cx * cell + (cell - 1 - x)) * 4;
            const b = ((3 * cell + y) * s.width + cx * cell + x) * 4;
            for (let k = 0; k < 4; k++) if (s.rgba[a + k] !== s.rgba[b + k]) diff++;
          }
        }
      }
      expect(diff, `${s.type}: abweichende Bytes gegen Spiegel`).toBe(0);
    }
  });
});

describe("m11-sheet-hardalpha: Sichtbar-Hoehe (Renderer-Funktion)", () => {
  it("Zellfuellung je Typ == K1-Baseline (+-2,2 %-Band, hier 0 %)", () => {
    for (const s of sheets) {
      const cell = s.meta.cellPx;
      let maxFill = 0;
      for (let dir = 0; dir < s.meta.rows; dir++) {
        for (let frame = 0; frame < s.meta.cols; frame++) {
          const m = measureCellContent(s.rgba, s.width, frame, dir, cell, BILLBOARD_ALPHA_TEST_BYTE);
          if (m.fill > maxFill) maxFill = m.fill;
        }
      }
      const base = FILL_BASELINE[s.type];
      // Exakt, nicht nur im +-2,2-%-Band: die Maske `a > 127` ist bitgleich.
      expect(maxFill, `${s.type}: fill exakt`).toBeCloseTo(base, 6);
    }
  });
});
