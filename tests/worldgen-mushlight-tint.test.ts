/**
 * tests/worldgen-mushlight-tint.test.ts — Lane m11-worldgen-mushlight-tint.
 *
 * Pinnt die Umstellung des detail_mushlight-Sprites (paintMushlight,
 * src/worldgen/preview/textures.ts) von der Legacy-Giftpilz-Farbe (crimson-Hut,
 * GELBES Glow-Halo lanternWhite/glow/lantern, Hue 42–47°) auf die türkis
 * wispTint-Familie (ZIELBILD: hell türkis selbstleuchtende Hüte):
 *
 *  - gepinntes Hue-Fenster 165–200° (gemergte tuerkis-korridor-Palette,
 *    Leuchtstufe = WISP_TINT_ON/PROP_PILZ_EMISSIVE, Hut = PROP_ZIEL_PILZ_HUT),
 *  - KEIN Gelb-Anteil im Halo (Hue 40–80°, sat ≥ 0.2 → 0 Pixel),
 *  - Semantik der Nachbar-Pins unverändert (SCHILF_RAMP-Töne, Sprite-Indizes,
 *    Determinismus — Spiegel von tests/schilf-preview-farbe.test.ts).
 *
 * Beleg-Kette: Vorher ~/games/.evidence/m11-mushlight-tint/mushlight-before.json
 * (Halo-Region 65.4 % gelb, türkis 0 %) ↔ nachher mushlight-after.json.
 */
import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import { SCHILF_RAMP } from "../assets/world/detail-set";
import {
  makeSpriteAtlas,
  MUSHLIGHT_HALO,
  MUSHLIGHT_HUT,
  MUSHLIGHT_HUT_DUNKEL,
  MUSHLIGHT_HUT_PUNKT,
  MUSHLIGHT_KERN,
  MUSHLIGHT_LEUCHT,
  SPRITE_CELL,
  SPRITE_MUSHLIGHT,
  SPRITE_TUFT,
} from "../src/worldgen/preview/textures";

/** HSV-Hue in Grad (gepinnte türkis-Definition braucht 165–200°). */
function hueDeg([r, g, b]: [number, number, number]): number {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const mx = Math.max(rn, gn, bn), mn = Math.min(rn, gn, bn);
  const d = mx - mn;
  if (d === 0) return 0;
  let h: number;
  if (mx === rn) h = 60 * (((gn - bn) / d) % 6);
  else if (mx === gn) h = 60 * ((bn - rn) / d + 2);
  else h = 60 * ((rn - gn) / d + 4);
  return h < 0 ? h + 360 : h;
}

const satOf = ([r, g, b]: [number, number, number]): number => {
  const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255;
  return mx === 0 ? 0 : (mx - mn) / mx;
};

/** Gelb (Legacy-Halo-Ton): Hue 40–80°, sat ≥ 0.2. */
function isGelb(px: [number, number, number]): boolean {
  const h = hueDeg(px);
  return h >= 40 && h <= 80 && satOf(px) >= 0.2;
}

const hexKey = (hex: number): string => `${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255}`;

/** Alle opaken Pixel einer Atlas-Zelle mit Zell-Koordinaten. */
function cellPixels(
  atlas: ReturnType<typeof makeSpriteAtlas>,
  sprite: number,
): { x: number; y: number; px: [number, number, number] }[] {
  const ox = sprite * SPRITE_CELL;
  const out: { x: number; y: number; px: [number, number, number] }[] = [];
  for (let y = 0; y < SPRITE_CELL; y++) {
    for (let x = 0; x < SPRITE_CELL; x++) {
      const o = (y * atlas.width + ox + x) * 4;
      if (atlas.data[o + 3] < 128) continue; // Alpha-Test-Sprite
      out.push({ x, y, px: [atlas.data[o], atlas.data[o + 1], atlas.data[o + 2]] });
    }
  }
  return out;
}

/** Erlaubte Töne des Sprites: 6 türkis MUSHLIGHT_*-Töne + Stiel bone/paleMist. */
const MUSHLIGHT_TONES = [
  MUSHLIGHT_KERN,
  MUSHLIGHT_LEUCHT,
  MUSHLIGHT_HALO,
  MUSHLIGHT_HUT,
  MUSHLIGHT_HUT_DUNKEL,
  MUSHLIGHT_HUT_PUNKT,
];
const STIEL_TONES = [PAL[10], PAL[9]]; // bone, paleMist
const ERLAUBT = new Set<string>([...MUSHLIGHT_TONES, ...STIEL_TONES].map(hexKey));

describe("m11-worldgen-mushlight-tint: Sprite auf türkis wispTint-Familie gepinnt", () => {
  it("makeSpriteAtlas ist deterministisch (2 Läufe byte-identisch in der Mushlight-Zelle)", () => {
    const a = makeSpriteAtlas();
    const b = makeSpriteAtlas();
    const ox = SPRITE_MUSHLIGHT * SPRITE_CELL;
    for (let y = 0; y < SPRITE_CELL; y++) {
      for (let x = 0; x < SPRITE_CELL; x++) {
        const o = (y * a.width + ox + x) * 4;
        expect([a.data[o], a.data[o + 1], a.data[o + 2], a.data[o + 3]]).toEqual([
          b.data[o], b.data[o + 1], b.data[o + 2], b.data[o + 3],
        ]);
      }
    }
  });

  it("alle Pixel stammen aus den 6 türkis MUSHLIGHT_*-Tönen (+ Stiel bone/paleMist)", () => {
    const atlas = makeSpriteAtlas();
    for (const { px } of cellPixels(atlas, SPRITE_MUSHLIGHT)) {
      expect(ERLAUBT).toContain(`${px[0]},${px[1]},${px[2]}`);
    }
  });

  it("kein Gelb-Pixel mehr im Sprite (Vorher: 39.9 % gelb, Hue 42–47°)", () => {
    const atlas = makeSpriteAtlas();
    const gelb = cellPixels(atlas, SPRITE_MUSHLIGHT).filter(({ px }) => isGelb(px));
    expect(gelb).toEqual([]);
  });

  it("Halo-Region (r ≤ 5 um die Hut-Spitze) liegt GANZ im Hue-Fenster 165–200° (kein Gelb-Anteil)", () => {
    const atlas = makeSpriteAtlas();
    // K3 (m11-world-boden-detail, Rebase-Integrationsfix): Atlas-Zelle ist jetzt
    // SPRITE_CELL (128) statt 32 px — Pin in Zell-Koordinaten skalieren
    // (32-px-Referenz × SPRITE_CELL/32), Region geometrisch identisch.
    const SCALE = SPRITE_CELL / 32;
    const tip = { x: Math.round(16 * SCALE), y: Math.round(19 * SCALE) }; // Hut-Spitze (paintMushlight)
    const halo = cellPixels(atlas, SPRITE_MUSHLIGHT).filter(
      ({ x, y }) => Math.hypot(x - tip.x, y - tip.y) <= Math.round(5 * SCALE),
    );
    expect(halo.length).toBeGreaterThan(50); // Halo ist da (r2: 3-Stufen-Halo liest als Lichtquelle)
    for (const { px } of halo) {
      expect(hueDeg(px)).toBeGreaterThanOrEqual(165);
      expect(hueDeg(px)).toBeLessThanOrEqual(200);
    }
  });

  it("Hut + Glüh-Kern sind türkis selbstleuchtend (Hut-Ton + Kern vorhanden, kein crimson mehr)", () => {
    const atlas = makeSpriteAtlas();
    const px = cellPixels(atlas, SPRITE_MUSHLIGHT).map(({ px }) => px);
    const hut = px.filter((p) => `${p[0]},${p[1]},${p[2]}` === hexKey(MUSHLIGHT_HUT));
    expect(hut.length).toBeGreaterThanOrEqual(30); // türkis Hut trägt den Sprite-Körper
    const kern = px.filter((p) => `${p[0]},${p[1]},${p[2]}` === hexKey(MUSHLIGHT_KERN));
    expect(kern.length).toBeGreaterThanOrEqual(4); // heißester Kern (selbstleuchtend)
    // Legacy-Identität weg: weder crimson (PAL[25]) noch blood (PAL[24])
    const alt = new Set([hexKey(PAL[25]), hexKey(PAL[24])]);
    for (const p of px) expect(alt).not.toContain(`${p[0]},${p[1]},${p[2]}`);
  });
});

describe("m11-worldgen-mushlight-tint: Semantik der Nachbar-Pins unverändert", () => {
  it("Sprite-Index SPRITE_MUSHLIGHT bleibt 6 (Rezept detail_mushlight → Atlas-Kopplung)", async () => {
    expect(SPRITE_MUSHLIGHT).toBe(6);
    const { DETAIL_MUSHLIGHT, MOOR_DETAILS } = await import("../assets/world/detail-set");
    expect(DETAIL_MUSHLIGHT).toBe(6);
    const recipe = MOOR_DETAILS.details.find((d) => d.id === "detail_mushlight");
    expect(recipe?.sprite).toBe(6);
  });

  it("SCHILF_RAMP unverändert (Büschel/Schilf-Töne von dieser Lane NICHT angefasst)", () => {
    expect(SCHILF_RAMP.map((e) => e.hex)).toEqual([0x3d5a38, 0x22382a, 0x7a331a, 0x16261e]);
    expect(SCHILF_RAMP.map((e) => e.weight)).toEqual([0.38, 0.22, 0.22, 0.18]);
  });

  it("Türkisanpassung bleibt auf die Mushlight-Zelle beschränkt (Tuft-Zelle ohne MUSHLIGHT_Töne)", () => {
    const atlas = makeSpriteAtlas();
    const toneSet = new Set(MUSHLIGHT_TONES.map(hexKey));
    for (const { px } of cellPixels(atlas, SPRITE_TUFT)) {
      expect(toneSet).not.toContain(`${px[0]},${px[1]},${px[2]}`);
    }
  });
});
