/**
 * tests/worldgen-mushlight-tint.test.ts — K387 (ersetzt die alte
 * Türkis-Scheiben-Vorgabe der Lane m11-worldgen-mushlight-tint):
 * detail_mushlight ist eine dunkle Pilzgruppe (3-7 Huete, dunkelbraun bis
 * moosig, feucht, Stiele sichtbar) mit gedecktem blaugruenem Leuchten nur
 * unter dem Hut und schwachem Bodenschein; kein Halo-Ring, keine Scheibe,
 * kein heller Kern.
 */
import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import { SCHILF_RAMP } from "../assets/world/detail-set";
import {
  makeSpriteAtlas,
  MUSHLIGHT_BODEN_ERDE,
  MUSHLIGHT_BODEN_SCHEIN,
  MUSHLIGHT_HUT_BRAUN,
  MUSHLIGHT_HUT_DUNKEL,
  MUSHLIGHT_HUT_MOOS,
  MUSHLIGHT_HUT_NASS,
  MUSHLIGHT_LAMEELLE,
  MUSHLIGHT_LAMEELLE_HELL,
  MUSHLIGHT_STIEL,
  MUSHLIGHT_STIEL_DUNKEL,
  SPRITE_CELL,
  SPRITE_MUSHLIGHT,
  SPRITE_TUFT,
} from "../src/worldgen/preview/textures";

const hexKey = (hex: number): string => `${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255}`;
const MUSHLIGHT_TONES = [
  MUSHLIGHT_HUT_BRAUN, MUSHLIGHT_HUT_MOOS, MUSHLIGHT_HUT_DUNKEL, MUSHLIGHT_HUT_NASS,
  MUSHLIGHT_STIEL, MUSHLIGHT_STIEL_DUNKEL, MUSHLIGHT_LAMEELLE, MUSHLIGHT_LAMEELLE_HELL,
  MUSHLIGHT_BODEN_SCHEIN, MUSHLIGHT_BODEN_ERDE,
];
const ERLAUBT = new Set<string>(MUSHLIGHT_TONES.map(hexKey));

function cellPixels(atlas: ReturnType<typeof makeSpriteAtlas>, sprite: number): { x: number; y: number; px: [number, number, number] }[] {
  const ox = sprite * SPRITE_CELL;
  const out: { x: number; y: number; px: [number, number, number] }[] = [];
  for (let y = 0; y < SPRITE_CELL; y++) {
    for (let x = 0; x < SPRITE_CELL; x++) {
      const o = (y * atlas.width + ox + x) * 4;
      if (atlas.data[o + 3] < 128) continue;
      out.push({ x, y, px: [atlas.data[o], atlas.data[o + 1], atlas.data[o + 2]] });
    }
  }
  return out;
}

describe("K387: detail_mushlight ist eine dunkle Pilzgruppe", () => {
  it("makeSpriteAtlas ist deterministisch", () => {
    const a = makeSpriteAtlas();
    const b = makeSpriteAtlas();
    const ox = SPRITE_MUSHLIGHT * SPRITE_CELL;
    for (let y = 0; y < SPRITE_CELL; y++) for (let x = 0; x < SPRITE_CELL; x++) {
      const o = (y * a.width + ox + x) * 4;
      expect([a.data[o], a.data[o + 1], a.data[o + 2], a.data[o + 3]])
        .toEqual([b.data[o], b.data[o + 1], b.data[o + 2], b.data[o + 3]]);
    }
  });

  it("nur dunkle Braun-/Moos-/Blaugruen-Toene, kein heller Kern, kein Gelb", () => {
    const atlas = makeSpriteAtlas();
    const px = cellPixels(atlas, SPRITE_MUSHLIGHT);
    expect(px.length).toBeGreaterThan(300);
    for (const { px: p } of px) {
      expect(ERLAUBT).toContain(`${p[0]},${p[1]},${p[2]}`);
      expect(Math.max(...p)).toBeLessThan(205); // gedeckt, kein greller Kern
    }
  });

  it("Hut dunkelbraun/moosig und Stiel sichtbar, Lamellen-Leuchten gedeckt blaugruen", () => {
    const atlas = makeSpriteAtlas();
    const px = cellPixels(atlas, SPRITE_MUSHLIGHT).map(({ px: p }) => `${p[0]},${p[1]},${p[2]}`);
    const count = (hex: number) => px.filter((p) => p === hexKey(hex)).length;
    expect(count(MUSHLIGHT_HUT_BRAUN) + count(MUSHLIGHT_HUT_MOOS)).toBeGreaterThan(100);
    expect(count(MUSHLIGHT_STIEL)).toBeGreaterThan(10);
    expect(count(MUSHLIGHT_LAMEELLE) + count(MUSHLIGHT_LAMEELLE_HELL)).toBeGreaterThan(15);
    expect(count(MUSHLIGHT_LAMEELLE) + count(MUSHLIGHT_LAMEELLE_HELL)).toBeLessThan(px.length * 0.25);
    expect(px.some((p) => p === hexKey(PAL[25]) || p === hexKey(PAL[24]))).toBe(false);
  });

  it("Sprite-Index 6 und Rezept unveraendert, GROESSE als Gruppe lesbar", async () => {
    expect(SPRITE_MUSHLIGHT).toBe(6);
    const { DETAIL_MUSHLIGHT, MOOR_DETAILS } = await import("../assets/world/detail-set");
    expect(DETAIL_MUSHLIGHT).toBe(6);
    const recipe = MOOR_DETAILS.details.find((d) => d.id === "detail_mushlight");
    expect(recipe?.sprite).toBe(6);
    expect(recipe?.upright).toBe(true);
    expect(recipe!.sizeM[0]).toBeGreaterThanOrEqual(0.5);
  });

  it("SCHILF_RAMP unveraendert", () => {
    expect(SCHILF_RAMP.map((e) => e.hex)).toEqual([0x3d5a38, 0x22382a, 0x7a331a, 0x16261e]);
    expect(SCHILF_RAMP.map((e) => e.weight)).toEqual([0.38, 0.22, 0.22, 0.18]);
  });

  it("Mushlight-Toene bleiben auf die Mushlight-Zelle beschraenkt", () => {
    const atlas = makeSpriteAtlas();
    for (const { px } of cellPixels(atlas, SPRITE_TUFT)) {
      expect(ERLAUBT).not.toContain(`${px[0]},${px[1]},${px[2]}`);
    }
  });
});
