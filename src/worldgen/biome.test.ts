/**
 * Tests für die Biom-Zonen (Lane m11-world-biome, K1).
 * Muster wie src/worldgen/terrain.test.ts: Determinismus, Konsistenz, Verteilungs-Sanity.
 */
import { describe, expect, it } from "vitest";
import {
  BIOME_COUNT,
  MOISTURE_SCALE_M,
  biomeWeights,
  dominantBiome,
  liftAt,
  moistureAt,
} from "./biome";
import { CLIFF_TOP_M, generateChunk, WATER_LEVEL_M } from "./terrain";

const SEED = 1234;

describe("worldgen/biome", () => {
  it("gleicher Seed → bitidentische Gewichte (Determinismus)", () => {
    for (let y = -40; y <= 40; y += 7) {
      for (let x = -40; x <= 40; x += 5) {
        const a = biomeWeights(x, y, SEED);
        const b = biomeWeights(x, y, SEED);
        expect(biomeWeights(x, y, SEED, a)).toBe(a); // Wiederverwendung ändert nichts
        for (let i = 0; i < BIOME_COUNT; i++) expect(b[i]).toBe(a[i]);
      }
    }
  });

  it("Feuchte ist reine Seed-Funktion: anderer Seed → andere Werte", () => {
    let differs = 0;
    for (let y = 0; y < 96; y += 8) {
      for (let x = 0; x < 96; x += 8) {
        if (moistureAt(x, y, SEED) !== moistureAt(x, y, SEED + 1)) differs++;
      }
    }
    expect(differs).toBeGreaterThan(40);
  });

  it("Gewichte in [0,1] und Summe = 1", () => {
    for (let y = -64; y <= 64; y += 9) {
      for (let x = -64; x <= 64; x += 7) {
        const w = biomeWeights(x, y, SEED);
        for (let i = 0; i < BIOME_COUNT; i++) {
          expect(w[i]).toBeGreaterThanOrEqual(0);
          expect(w[i]).toBeLessThanOrEqual(1);
        }
        expect(w[0] + w[1] + w[2]).toBeCloseTo(1, 6);
      }
    }
  });

  it("Stein erscheint nur felsnah: kein Stein auf flachem begehbarem Boden", () => {
    for (let y = -64; y <= 64; y += 4) {
      for (let x = -64; x <= 64; x += 4) {
        const lift = liftAt(x, y, SEED);
        const w = biomeWeights(x, y, SEED);
        if (lift < 0.5) expect(w[2]).toBe(0);
        if (lift > CLIFF_TOP_M - 0.1) expect(w[2]).toBeGreaterThan(0.9);
      }
    }
  });

  it("alle drei Zonen kommen in einem 8×8-Chunk-Feld als Dominante vor", () => {
    const seen = new Set<number>();
    for (let cy = 0; cy < 8; cy++) {
      for (let cx = 0; cx < 8; cx++) {
        for (let s = 0; s < 8; s++) {
          seen.add(dominantBiome(cx * 32 + s * 4 + 1, cy * 32 + s * 4 + 1, SEED));
        }
      }
    }
    expect(seen.size).toBe(BIOME_COUNT);
  });

  it("Zonen hängen an der Maske: Wasser-Zellen sind niemals Stein", () => {
    const chunk = generateChunk(0, 0, SEED);
    for (let ly = 0; ly < 32; ly += 3) {
      for (let lx = 0; lx < 32; lx += 3) {
        const wx = lx + 0.5;
        const wy = ly + 0.5;
        const isWater = chunk.mask[ly * 32 + lx] === 2; // CELL_WATER
        const w = biomeWeights(wx, wy, SEED);
        if (isWater) expect(w[2]).toBe(0);
      }
    }
    expect(WATER_LEVEL_M).toBe(0); // Anker: Wasserlinie liegt bei 0 m
  });

  it("Übergänge sind weich: Nachbarproben 0,5 m auseinander springen nicht", () => {
    for (let y = -32; y <= 32; y += 3) {
      for (let x = -32; x <= 32; x += 3) {
        const a = biomeWeights(x, y, SEED);
        const b = biomeWeights(x + 0.5, y, SEED);
        const c = biomeWeights(x, y + 0.5, SEED);
        for (let i = 0; i < BIOME_COUNT; i++) {
          expect(Math.abs(b[i] - a[i])).toBeLessThan(0.25);
          expect(Math.abs(c[i] - a[i])).toBeLessThan(0.25);
        }
      }
    }
    expect(MOISTURE_SCALE_M).toBe(40); // Anker: Zonenskala fix
  });
});
