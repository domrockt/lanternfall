/**
 * tests/schilf-preview-farbe.test.ts — Lane m11-worldgen-schilf-preview.
 *
 * Pinnt die Anbindung der Preview-Atlas-Maler an die gepinnte oliv/braun-Rampe
 * (Grafik-Todo 1.3, Folge-Lane zu m11-worldgen-schilf-farbe): paintTuft/
 * paintReed in src/worldgen/preview/textures.ts nutzen schilfTintFor aus
 * assets/world/detail-set.ts — deterministisch je Kachel/Seed, keine eigenen
 * hellgrünen Halmfarben mehr.
 *
 * Beleg-Kette: Vorher-Messung #21531
 * (~/games/.evidence/m11-worldgen-schilf-preview/schilf-preview-before.json —
 * Tuft-Sprite 55.17 % hellgrün, identisch zur Grundlage der Farbelane
 * schilf-farbe-before.json) ↔ Nachher schilf-preview-after.json
 * (Tuft/Reed je 0 % hellgrün).
 */
import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import { SCHILF_RAMP, schilfTintFor } from "../assets/world/detail-set";
import {
  makeSpriteAtlas,
  SCHILF_ATLAS_SEED,
  SPRITE_CELL,
  SPRITE_REED,
  SPRITE_TUFT,
} from "../src/worldgen/preview/textures";

/** Hellgrün (Ist-Mangel, Vorher 55.17 %): hue 80–160°, sat ≥ 0.25, val ≥ 0.5. */
function isHellgruen(r: number, g: number, b: number): boolean {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return h >= 80 && h < 160 && s >= 0.25 && max >= 0.5;
}

const hexKey = (hex: number): string => `${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255}`;

/** Alle opaken Pixel einer Atlas-Zelle. */
function cellPixels(atlas: ReturnType<typeof makeSpriteAtlas>, sprite: number): [number, number, number][] {  const ox = sprite * SPRITE_CELL;
  const px: [number, number, number][] = [];
  for (let y = 0; y < SPRITE_CELL; y++) {
    for (let x = 0; x < SPRITE_CELL; x++) {
      const o = (y * atlas.width + ox + x) * 4;
      if (atlas.data[o + 3] < 128) continue;
      px.push([atlas.data[o], atlas.data[o + 1], atlas.data[o + 2]]);
    }
  }
  return px;
}

describe("m11-worldgen-schilf-preview: Preview-Atlas an SCHILF_RAMP gebunden", () => {
  it("makeSpriteAtlas ist deterministisch (2 Läufe byte-identisch in Tuft/Reed)", () => {
    const a = makeSpriteAtlas();
    const b = makeSpriteAtlas();
    for (const sprite of [SPRITE_TUFT, SPRITE_REED]) {
      const ox = sprite * SPRITE_CELL;
      for (let y = 0; y < SPRITE_CELL; y++) {
        for (let x = 0; x < SPRITE_CELL; x++) {
          const o = (y * a.width + ox + x) * 4;
          expect([a.data[o], a.data[o + 1], a.data[o + 2], a.data[o + 3]]).toEqual([
            b.data[o], b.data[o + 1], b.data[o + 2], b.data[o + 3],
          ]);
        }
      }
    }
  });

  it("Tint-Farbe ist deterministisch je Kachel/Seed (gleicher Input → gleiche Farbe)", () => {
    for (const recipe of ["detail_tuft", "detail_reed"]) {
      for (let i = 0; i < 64; i++) {
        const x = (i % 8) / 16, y = (i / 8) / 16;
        expect(schilfTintFor(recipe, x, y, SCHILF_ATLAS_SEED))
          .toBe(schilfTintFor(recipe, x, y, SCHILF_ATLAS_SEED));
      }
    }
  });

  it("kein hellgrüner Pixel mehr in Tuft/Reed (Vorher: Tuft 55.17 %)", () => {
    const atlas = makeSpriteAtlas();
    for (const sprite of [SPRITE_TUFT, SPRITE_REED]) {
      const hell = cellPixels(atlas, sprite).filter(([r, g, b]) => isHellgruen(r, g, b));
      expect(hell.length).toBe(0);
    }
  });

  it("alle Halm-/Basis-Farben stammen aus der Rampe (+ Kolben-Spitze emberOrange)", () => {
    const atlas = makeSpriteAtlas();
    const erlaubt = new Set<string>([
      ...SCHILF_RAMP.map((e) => hexKey(e.hex)),
      hexKey(PAL[17]), // Kolben-Spitze emberOrange
    ]);
    for (const sprite of [SPRITE_TUFT, SPRITE_REED]) {
      for (const [r, g, b] of cellPixels(atlas, sprite)) {
        expect(erlaubt).toContain(`${r},${g},${b}`);
      }
    }
  });

  it("die alte hellgrüne Halmfarbe marshLight (PAL[31]) kommt nicht mehr vor", () => {
    const atlas = makeSpriteAtlas();
    const alt = hexKey(PAL[31]);
    for (const sprite of [SPRITE_TUFT, SPRITE_REED]) {
      for (const [r, g, b] of cellPixels(atlas, sprite)) {
        expect(`${r},${g},${b}`).not.toBe(alt);
      }
    }
  });
});
