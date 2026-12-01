/**
 * Tests Lane m11-assets-enforced-sheets-import-ad (K1/K2).
 *
 * Vertrag: die 4 enforced Forge-Sheets der Runde 3 (horror, toad, wolf,
 * mudling) liegen als 384²-Billboard-Atlas (4×4 à 96 px) in
 * public/v2/enemies/<typ>/ und sind dort:
 *
 *  1. Raster = sheet.json (cellPx 96, cols/rows 4, framesSource [0,2,4,6],
 *     Zeile 3 = Spiegel von Zeile 1 — Shader-Vertrag).
 *  2. Voll belegt: 16/16 Zellen mit opaken Texeln, keine Zelle beruehrt die
 *     Ober-/Unterkante der Zelle (kein Zellbleed/Naht, harte Kante).
 *  3. Palette-treu: JEDER opake Texel ist exakt eine Farbe aus
 *     `palette_out` der gewaehlten Bake (Re-Snap NACH dem 96-px-Downscale);
 *     keine weiche Alpha (a ∈ {0,255}), verworfenes Alpha hat RGB 0.
 *  4. Gepinnt: `quelle.atlasSha256` im sheet.json == SHA-256 der Datei, und
 *     die Wahl-Bake-ID (`quelle.bakeId`) ist die im Briefing/AD entschiedene.
 *  5. Idempotenz: erneuter Re-Snap des committeten PNGs liefert byte-gleiches
 *     RGBA (Konvergenz des Werkzeugs, kein zweiter Drift).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { createHash } from "node:crypto";
// @ts-ignore
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
// @ts-ignore
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-ignore — Werkzeug ist plain ESM (.mjs), Vitest loest es auf.
import * as tool from "../scripts/m11-enforced-sheets-import.mjs";

const { CHOSEN, VARIANTS, decodePng, snapToPalette, atlasMetrics } = tool as any;

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

/** Gepinnte enforced Palette je Typ (result.json.palette_out der gewaehlten Bake). */
const PALETTE: Record<string, string[]> = {
  horror: ["#06070c", "#0a0e16", "#101724", "#17202e", "#1e2a3a", "#2a3547", "#3a4a5c", "#b8303f", "#e4574d", "#ff8a6b"],
  toad: ["#06070c", "#ef9130", "#ffb84d", "#ffd77a", "#16261e", "#22382a", "#3d5a38", "#6f9b58"],
  wolf: ["#06070c", "#101724", "#17202e", "#1e2a3a", "#2a3547", "#3a4a5c", "#4e5f6e", "#ef9130", "#ffb84d", "#ffd77a"],
  mudling: ["#06070c", "#0a0e16", "#ffeeb0", "#16261e", "#22382a", "#3d5a38", "#6f9b58"],
};

const TYPES = ["horror", "toad", "wolf", "mudling"];

function load(id: string) {
  const dir = resolve(ROOT, "public/v2/enemies", id);
  const sheet = JSON.parse(readFileSync(resolve(dir, "sheet.json"), "utf8"));
  const png = readFileSync(resolve(dir, "atlas.png"));
  return { dir, sheet, png, img: decodePng(png) };
}

describe("enforced Sheets: Raster + Metadaten", () => {
  for (const id of TYPES) {
    it(`${id}: 384²/4×4 à 96 px laut sheet.json und PNG`, () => {
      const { img, sheet } = load(id);
      expect(sheet.id).toBe(id);
      expect(sheet.cellPx).toBe(96);
      expect(sheet.cols).toBe(4);
      expect(sheet.rows).toBe(4);
      expect(sheet.framesSource).toEqual([0, 2, 4, 6]);
      expect(sheet.dirsSource).toEqual([0, 2, 4, "mirror(2)"]);
      expect(img.width).toBe(384);
      expect(img.height).toBe(384);
      expect(sheet.quelle.bakeId).toBe(`${id}-${CHOSEN[id]}`);
    });
  }
});

describe("enforced Sheets: Zellqualitaet", () => {
  for (const id of TYPES) {
    it(`${id}: 16/16 belegt, 0 Zellkanten-Bleed, harte Alpha`, () => {
      const { img } = load(id);
      const m = atlasMetrics(img);
      expect(m.cells).toBe(16);
      expect(m.filledCells).toBe(16);
      expect(m.topEdgeCells).toBe(0);
      expect(m.bottomEdgeCells).toBe(0);
      expect(m.softAlphaPx).toBe(0);
      expect(m.fillMin).toBeGreaterThan(200);
    });

    it(`${id}: jeder opake Texel ist exakt Palette`, () => {
      const { img } = load(id);
      const ok = new Set(PALETTE[id].map((h) => h.slice(1)));
      let off = 0;
      for (let i = 0; i < img.rgba.length; i += 4) {
        if (img.rgba[i + 3] === 0) {
          // verworfenes Alpha: kein Farb-Bleed
          if (img.rgba[i] || img.rgba[i + 1] || img.rgba[i + 2]) off++;
          continue;
        }
        const hex = [img.rgba[i], img.rgba[i + 1], img.rgba[i + 2]]
          .map((v) => v.toString(16).padStart(2, "0"))
          .join("");
        if (!ok.has(hex)) off++;
      }
      expect(off).toBe(0);
      expect(new Set(PALETTE[id]).size).toBeLessThanOrEqual(10);
    });

    it(`${id}: Zeile 3 ist der horizontale Spiegel von Zeile 1`, () => {
      const { img } = load(id);
      for (let c = 0; c < 4; c++) {
        for (let y = 0; y < 96; y++) {
          for (let x = 0; x < 96; x++) {
            const a = ((1 * 96 + y) * 384 + c * 96 + (95 - x)) * 4;
            const b = ((3 * 96 + y) * 384 + c * 96 + x) * 4;
            for (let k = 0; k < 4; k++) {
              if (img.rgba[a + k] !== img.rgba[b + k]) {
                throw new Error(`${id}: Spiegel-Vertrag verletzt bei Zelle ${c}/${y}/${x}/${k}`);
              }
            }
          }
        }
      }
    });
  }
});

describe("enforced Sheets: AD-R1-Nachpass (Kontur)", () => {
  for (const id of TYPES) {
    it(`${id}: jeder Randtexel traegt den dunkelsten Palettenton`, () => {
      const { img, sheet } = load(id);
      const darkRgb = hexToRgbLocal(PALETTE[id].reduce((a, b) =>
        lumaLocal(hexToRgbLocal(b)) < lumaLocal(hexToRgbLocal(a)) ? b : a));
      let boundary = 0, dark = 0;
      for (let y = 0; y < img.height; y++) {
        for (let x = 0; x < img.width; x++) {
          const o = (y * img.width + x) * 4;
          if (img.rgba[o + 3] === 0) continue;
          const cx = Math.floor(x / 96) * 96, cy = Math.floor(y / 96) * 96;
          let edge = false;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const xx = x + dx, yy = y + dy;
            if (xx < cx || xx >= cx + 96 || yy < cy || yy >= cy + 96) continue;
            const p = (yy * img.width + xx) * 4;
            if (img.rgba[p + 3] === 0) { edge = true; break; }
          }
          if (!edge) continue;
          boundary++;
          if (img.rgba[o] === darkRgb[0] && img.rgba[o + 1] === darkRgb[1] && img.rgba[o + 2] === darkRgb[2]) dark++;
        }
      }
      expect(boundary).toBeGreaterThan(1000);
      expect(dark).toBe(boundary);
      expect(sheet.quelle.nachpass.darkHex.toLowerCase()).toBe(sheet.quelle.paletteReSnap.colors.map((c: string) => c.toLowerCase()).sort((a: string, b: string) => lumaLocal(hexToRgbLocal(a)) - lumaLocal(hexToRgbLocal(b)))[0]);
    });
  }
});

function hexToRgbLocal(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function lumaLocal(rgb: [number, number, number]): number {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

describe("enforced Sheets: Hash + Idempotenz", () => {
  for (const id of TYPES) {
    it(`${id}: sheet.json-Hash passt zur Datei und Re-Snap konvergiert`, () => {
      const { img, png, sheet } = load(id);
      const sha256 = createHash("sha256").update(png).digest("hex");
      expect(sheet.quelle.atlasSha256).toBe(sha256);
      const again = snapToPalette(img, PALETTE[id]);
      expect(again.stats.snappedPx).toBe(0);
      expect(again.rgba.equals(img.rgba)).toBe(true);
    });
  }
});

describe("Werkzeug-Vertrag", () => {
  it("VARIANTS kennt jede Bake-ID genau einmal und CHOSEN ist eine davon", () => {
    const keys = VARIANTS.map((v: any) => `${v.id}-${v.tag}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const id of TYPES) {
      expect(keys).toContain(`${id}-${CHOSEN[id]}`);
    }
    // Genau die 6 Bakes der Runde 3 (keine neuen Forge-Bakes).
    expect(keys.sort()).toEqual(
      ["horror-5390", "horror-8d16", "toad-de5c", "wolf-7f77", "wolf-a3f4", "mudling-bd19"].sort(),
    );
  });
});
