/**
 * tests/decal-sprite-kontrast.test.ts — Lane m11-render3d-decal-sprite-kontrast (K1/K2).
 *
 * Vertrag für die sieben FLACHEN Boden-Decals (Sprite 8–14) im Atlas-Maler
 * (`src/worldgen/preview/textures.ts`). Doms Befund (2026-11-29 17:05Z Punkt 3)
 * und AD #22096: der Boden liest im Nahband als Stempel-Teppich, weil die
 * flachen Decals dunkel auf dunkel liegen. K0-Messung (Probe
 * `scripts/m11-decal-sprite-kontrast-probe.mjs`) hat den Ist-Stand belegt:
 * jede Art bestand aus 3 Tönen des dunklen Ember-Bandes (Mittelluma 17–36,
 * Max 42 bei 5/7 Arten) — Werttrennung im Sprite praktisch null.
 *
 * Dieser Test pinnt (kein Ist-Verhalten, sondern das SOLL):
 *   1. SSOT: `FLACH_DECAL_RAMP` ist die einzige Tonquelle je Art — jeder Ton
 *      ist ein PAL-Index, kein Ton über Luma 250, Kontur < Körper < Akzent mit
 *      je ≥ 8 Luma Abstand (dunkle Kontur + abgesetzter Körper + Wertakzent).
 *   2. Glanz-Streifen NUR bei Pfütze/Rinne (nasser Mondglanz), ≥ 40 Luma über
 *      dem Körper.
 *   3. Gegen den Moor-Grund (LAYER_MOSS-Füllton `marsh`): mindestens einer der
 *      Körper-Töne liegt ≥ 8 Luma daneben.
 *
 * Der Atlas-Teil (harte Alpha, ≥ 3 Töne je Art, Werte-Spreizung ≥ 40 Luma,
 * kein Neon) ist der K2-Vertrag und liegt in derselben Datei.
 */
import { describe, expect, it } from "vitest";
import { PAL, C } from "../src/palette";
import {
  FLACH_DECAL_RAMP,
  SPRITE_CELL,
  SPRITE_COUNT,
  SPRITE_CRACK,
  SPRITE_MOSS_FLECK,
  SPRITE_MOSS_ISLE,
  SPRITE_PUDDLE,
  SPRITE_RINNE,
  SPRITE_ROOT,
  SPRITE_TRITTE,
  makeSpriteAtlas,
  makeGroundTiles,
  GROUND_TILE_PX,
  LAYER_MOSS,
  type FlachDecalKind,
} from "../src/worldgen/preview/textures";

/** Luma einer PAL-Farbe (sRGB, BT.601-Gewichte wie im Render-/Probe-Pfad). */
function luma(hex: number): number {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const KINDS: ReadonlyArray<{ kind: FlachDecalKind; sprite: number }> = [
  { kind: "crack", sprite: SPRITE_CRACK },
  { kind: "puddle", sprite: SPRITE_PUDDLE },
  { kind: "tritte", sprite: SPRITE_TRITTE },
  { kind: "rinne", sprite: SPRITE_RINNE },
  { kind: "moss_isle", sprite: SPRITE_MOSS_ISLE },
  { kind: "moss_fleck", sprite: SPRITE_MOSS_FLECK },
  { kind: "root", sprite: SPRITE_ROOT },
];

describe("flache Decals: FLACH_DECAL_RAMP ist die Ton-SSOT (K1)", () => {
  it("sieben Arten, jeder Ton ein PAL-Index, keiner über Luma 250", () => {
    expect(Object.keys(FLACH_DECAL_RAMP).sort()).toEqual(KINDS.map((k) => k.kind).sort());
    for (const { kind } of KINDS) {
      const r = FLACH_DECAL_RAMP[kind];
      for (const [name, idx] of Object.entries(r)) {
        expect(Number.isInteger(idx), `${kind}.${name} = ${idx} ist PAL-Index`).toBe(true);
        expect(idx, `${kind}.${name} = ${idx} im PAL-Bereich`).toBeGreaterThanOrEqual(0);
        expect(idx, `${kind}.${name} = ${idx} im PAL-Bereich`).toBeLessThan(PAL.length);
        expect(luma(PAL[idx]), `${kind}.${name} Luma`).toBeLessThanOrEqual(250);
      }
    }
  });

  it("Werttrennung im Sprite: Kontur < Körper < Akzent, je ≥ 8 Luma Abstand", () => {
    for (const { kind } of KINDS) {
      const r = FLACH_DECAL_RAMP[kind];
      const lc = luma(PAL[r.contour]);
      const lb = luma(PAL[r.body]);
      const la = luma(PAL[r.accent]);
      expect(lb - lc, `${kind}: Körper über Kontur (${lb.toFixed(1)} vs ${lc.toFixed(1)})`).toBeGreaterThanOrEqual(8);
      expect(la - lb, `${kind}: Akzent über Körper (${la.toFixed(1)} vs ${lb.toFixed(1)})`).toBeGreaterThanOrEqual(8);
      // bodyAlt ist der Nebenton zwischen Kontur und Akzent (Flecken/Flanke).
      const lalt = luma(PAL[r.bodyAlt]);
      expect(Math.min(lalt, lb), `${kind}: Nebenton nicht unter der Kontur`).toBeGreaterThanOrEqual(lc);
      expect(Math.max(lalt, lb), `${kind}: Nebenton nicht über dem Akzent`).toBeLessThanOrEqual(la);
    }
  });

  it("Glanz-Streifen nur Pfütze/Rinne, ≥ 40 Luma über dem Körper", () => {
    for (const { kind } of KINDS) {
      const r = FLACH_DECAL_RAMP[kind];
      if (kind === "puddle" || kind === "rinne") {
        expect(r.gloss, `${kind} hat einen Glanz-Streifen`).toBeTypeOf("number");
        expect(luma(PAL[r.gloss as number]) - luma(PAL[r.body])).toBeGreaterThanOrEqual(40);
        expect(luma(PAL[r.gloss as number])).toBeLessThanOrEqual(250);
      } else {
        expect(r.gloss, `${kind} ohne Glanz-Streifen`).toBeUndefined();
      }
    }
  });

  it("Körper-Ton liegt ≥ 8 Luma neben dem Moor-Grund (kein dunkel-auf-dunkel)", () => {
    // Grundton der Moor-Kachel (LAYER_MOSS) = häufigste Farbe der Kachel; der
    // Moor-Boden ist der Grund, auf dem die flachen Decals liegen. Geprüft
    // wird der Abstand des Körper-Bandes, nicht der Kontur (die soll dunkel sein).
    const tiles = makeGroundTiles();
    const counts = new Map<number, number>();
    const base = LAYER_MOSS * GROUND_TILE_PX * GROUND_TILE_PX * 4;
    for (let p = 0; p < GROUND_TILE_PX * GROUND_TILE_PX; p++) {
      const o = base + p * 4;
      const hex = (tiles[o] << 16) | (tiles[o + 1] << 8) | tiles[o + 2];
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
    const groundHex = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const ground = luma(groundHex);
    expect(groundHex, "Moor-Grundton = PAL marsh").toBe(PAL[C.marsh]);
    for (const { kind } of KINDS) {
      const r = FLACH_DECAL_RAMP[kind];
      const best = Math.max(
        Math.abs(luma(PAL[r.body]) - ground),
        Math.abs(luma(PAL[r.bodyAlt]) - ground),
      );
      expect(best, `${kind}: Körper-Band gegen Moor-Grund (${ground.toFixed(1)})`).toBeGreaterThanOrEqual(8);
    }
  });
});

describe("Atlas-Decals: PAL-Treue, harte Alpha, kein Neon (K2)", () => {
  const atlas = makeSpriteAtlas();
  const PAL_RGB = new Set(PAL.map((h) => ((h >> 16) & 255) + "," + ((h >> 8) & 255) + "," + (h & 255)));

  for (const { kind, sprite } of KINDS) {
    it(`${kind} (Sprite ${sprite}): PAL, Alpha 0/255, ≥ 3 Töne, Spreizung ≥ 40, ≤ 8 % ≥ 200`, () => {
      expect(atlas.cell).toBe(SPRITE_CELL);
      expect(atlas.width).toBe(SPRITE_CELL * SPRITE_COUNT);
      const ox = sprite * SPRITE_CELL;
      const tones = new Set<string>();
      const alphas = new Set<number>();
      let covered = 0;
      let nonPalette = 0;
      let bright = 0;
      let minL = 255;
      let maxL = 0;
      for (let y = 0; y < SPRITE_CELL; y++) {
        for (let x = 0; x < SPRITE_CELL; x++) {
          const o = (y * atlas.width + ox + x) * 4;
          const a = atlas.data[o + 3];
          if (a === 0) continue;
          covered++;
          alphas.add(a);
          const key = `${atlas.data[o]},${atlas.data[o + 1]},${atlas.data[o + 2]}`;
          tones.add(key);
          if (!PAL_RGB.has(key)) nonPalette++;
          const l = luma((atlas.data[o] << 16) | (atlas.data[o + 1] << 8) | atlas.data[o + 2]);
          if (l >= 200) bright++;
          if (l < minL) minL = l;
          if (l > maxL) maxL = l;
        }
      }
      expect(covered, `${kind}: Fläche gedeckt`).toBeGreaterThan(40);
      expect(nonPalette, `${kind}: Nicht-PAL-Pixel`).toBe(0);
      expect([...alphas], `${kind}: harte Alpha-Stufen`).toEqual([255]);
      expect(tones.size, `${kind}: distinkte Töne`).toBeGreaterThanOrEqual(3);
      expect(maxL - minL, `${kind}: Werte-Spreizung (dunkle Kontur → Akzent)`).toBeGreaterThanOrEqual(40);
      expect((100 * bright) / covered, `${kind}: Anteil Luma ≥ 200 (%)`).toBeLessThanOrEqual(8);
    });
  }
});
