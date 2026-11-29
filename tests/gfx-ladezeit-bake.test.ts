/**
 * Lane m11-gfx-ladezeit-bake — Guard-Tests fuer die Kaltstart-Fixes.
 *
 * K2: atlas.ts ersetzt den Pixel-Hash (getImageData je Frame, ~2 s Kaltstart
 * auf dem Redmi Pad) durch einen Inventar-Hash (Quell-Identitaet + Cut-Rect).
 * Diese Tests pinnen die reine Duplikat-Auswahl `dedupeBySourceHash`:
 * Identische Inventar-Identitaet + gleiche Region -> Alias; verschiedene
 * Canvas-Instanzen mit (bekannt) identischen Pixeln werden NICHT mehr
 * dedupliziert (dokumentierte Einschraenkung, 9 FX-Folgeframe-Paare); ohne
 * lesbare Identitaet -> nie dedupliziert.
 */
import { describe, expect, it } from "vitest";
import { dedupeBySourceHash, packAtlas, type AtlasFrameRect } from "../src/gfx/atlas";

const size = (key: string, w = 8, h = 8) => ({ key, w, h });

describe("dedupeBySourceHash (K2: Inventar-Hash statt Pixel-Hash)", () => {
  it("gleiche Quell-Identitaet + gleiche Region -> Alias teilt das kanonische Rect", () => {
    const sizes = [size("a"), size("b"), size("c")];
    const hashes = new Map([
      ["a", "c1|0,0,8x8"],
      ["b", "c1|0,0,8x8"],
      ["c", "c2|0,0,8x8"],
    ]);
    const { packSizes, aliasOf } = dedupeBySourceHash(sizes, (k) => hashes.get(k) ?? null);
    expect(packSizes.map((s) => s.key)).toEqual(["a", "c"]);
    expect(aliasOf.get("b")).toBe("a");
    expect(aliasOf.has("c")).toBe(false);
  });

  it("verschiedene Canvas-Instanzen mit identischen Pixeln werden NICHT dedupliziert (dokumentierte K2-Einschraenkung)", () => {
    // Alter Pixel-Hash: fx_ash/fx_ash_2 teilten sich eine Zelle. Der Inventar-
    // Hash erkennt verschiedene Quell-Instanzen nicht mehr -> beide packen.
    const sizes = [size("fx_ash"), size("fx_ash_2")];
    const hashes = new Map([
      ["fx_ash", "c1|0,0,5x5"],
      ["fx_ash_2", "c2|0,0,5x5"],
    ]);
    const { packSizes, aliasOf } = dedupeBySourceHash(sizes, (k) => hashes.get(k) ?? null);
    expect(packSizes.map((s) => s.key)).toEqual(["fx_ash", "fx_ash_2"]);
    expect(aliasOf.size).toBe(0);
  });

  it("unterschiedliche Cut-Regionen derselben Quelle sind keine Duplikate", () => {
    const sizes = [size("sheet_a"), size("sheet_b")];
    const hashes = new Map([
      ["sheet_a", "c1|0,0,8x8"],
      ["sheet_b", "c1|8,0,8x8"],
    ]);
    const { packSizes, aliasOf } = dedupeBySourceHash(sizes, (k) => hashes.get(k) ?? null);
    expect(packSizes).toHaveLength(2);
    expect(aliasOf.size).toBe(0);
  });

  it("null-Hash (keine lesbare Quell-Identitaet) wird nie dedupliziert", () => {
    const sizes = [size("img_a"), size("img_b")];
    const { packSizes, aliasOf } = dedupeBySourceHash(sizes, () => null);
    expect(packSizes).toHaveLength(2);
    expect(aliasOf.size).toBe(0);
  });

  it("kanonischer Frame ist der ERSTE in der (sortierten) Eingabe — deterministisch", () => {
    const sizes = [size("z"), size("m"), size("a")];
    const { packSizes, aliasOf } = dedupeBySourceHash(sizes, () => "c1|0,0,8x8");
    expect(packSizes.map((s) => s.key)).toEqual(["z"]);
    expect([...aliasOf.entries()].sort()).toEqual([
      ["a", "z"],
      ["m", "z"],
    ]);
  });

  it("Aliase registrieren dasselbe Rect wie ihr kanonischer Frame (Pack-Semantik unveraendert)", () => {
    // 1 kanonischer Frame + 1 Alias -> genau EIN gepacktes Rect; der Alias
    // erhaelt im buildRuntimeAtlas exakt dieses Rect (siehe Zell-Alias-Pfad).
    const sizes = [size("kanon", 16, 16), size("alias", 16, 16)];
    const hashes = new Map([
      ["kanon", "c1|0,0,16x16"],
      ["alias", "c1|0,0,16x16"],
    ]);
    const { packSizes } = dedupeBySourceHash(sizes, (k) => hashes.get(k) ?? null);
    const packed = packAtlas(packSizes);
    const rects: AtlasFrameRect[] = packed.frames;
    expect(rects).toHaveLength(1);
    expect(rects[0].key).toBe("kanon");
  });
});
