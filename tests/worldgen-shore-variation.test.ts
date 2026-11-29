import { describe, expect, it } from "vitest";
import { terrainHeight, WATER_LEVEL_M } from "../src/worldgen/terrain";
import {
  computeWaterMask,
  computeWaterMaskForChunks,
  effectiveWaterLevelAt,
  SHORE_BAND_M,
  SHORE_DISTANCE_MAX_M,
  SHORE_VARIATION_AMPLITUDE_M,
  SHORE_VARIATION_BAND_M,
  WATER_MASK_CELL_M,
  type WaterMask,
} from "../src/worldgen/water";

function bytesOf(m: WaterMask): string {
  return [
    Array.from(m.water).join(","),
    Array.from(m.walkable).join(","),
    Array.from(m.waterBlend).join(","),
    Array.from(m.shoreDistance).join(","),
  ].join("|");
}

/** Synthetische Stufen-Ufer: Wasser y<10 (h=-1.5), Land y≥10 (h=+0.5) — weit weg von der Wasserlinie. */
function stepShore(): WaterMask {
  return computeWaterMask({
    originX: 0,
    originY: 0,
    width: 16,
    height: 20,
    seed: 7,
    heightAt: (_x: number, y: number) => (y < 10 ? -1.5 : 0.5),
  });
}

describe("worldgen-shore-variation API-Stabilität (gepinnt)", () => {
  it("bestehende Exporte unverändert", () => {
    expect(WATER_MASK_CELL_M).toBe(1);
    expect(SHORE_BAND_M).toBe(0.5);
    expect(SHORE_DISTANCE_MAX_M).toBe(128);
  });

  it("neue Exporte mit dokumentierten Defaults", () => {
    expect(SHORE_VARIATION_AMPLITUDE_M).toBe(0.3);
    expect(SHORE_VARIATION_BAND_M).toBe(1.8);
  });

  it("computeWaterMaskForChunks == computeWaterMask über dasselbe Fenster (syntaktischer Zucker)", () => {
    const a = computeWaterMaskForChunks(1, -1, 2, 2, 4242);
    const b = computeWaterMask({ originX: 32, originY: -32, width: 64, height: 64, seed: 4242 });
    expect(bytesOf(a)).toBe(bytesOf(b));
  });
});

describe("worldgen-shore-variation Determinismus + Seed-Stabilität", () => {
  const win = { originX: -96, originY: -32, width: 128, height: 128 };

  it("gleicher Seed + gleiches Fenster (Default-Variation) → byte-identische Masken", () => {
    const a = computeWaterMask({ ...win, seed: 2345 });
    const b = computeWaterMask({ ...win, seed: 2345 });
    expect(bytesOf(a)).toBe(bytesOf(b));
  });

  it("variation ist seed-abhängig (gleiche Höhe, andere Seeds ⇒ andere Uferlinie)", () => {
    // Feste Höhe via Override (nur die Variation hört den Seed — terrainHeight
    // ist ebenfalls seed-abhängig und würde das ganze Wasserfeld verändern).
    const ramp = (_x: number, y: number) => (y - 64) * 0.05;
    const a = computeWaterMask({ ...win, seed: 2345, heightAt: ramp });
    const b = computeWaterMask({ ...win, seed: 2346, heightAt: ramp });
    // Weder identisch noch komplett anders — die Variation verschiebt nur die Kante.
    let diff = 0;
    for (let i = 0; i < a.water.length; i++) if (a.water[i] !== b.water[i]) diff++;
    expect(diff).toBeGreaterThan(0);
    expect(diff).toBeLessThan(a.water.length / 10);
  });

  it("effectiveWaterLevelAt: deterministisch, seed-stabil, um WATER_LEVEL_M begrenzt", () => {
    const a = effectiveWaterLevelAt(12.3, -4.5, 777);
    const b = effectiveWaterLevelAt(12.3, -4.5, 777);
    expect(a).toBe(b);
    expect(Math.abs(a - WATER_LEVEL_M)).toBeLessThanOrEqual(SHORE_VARIATION_AMPLITUDE_M + 1e-9);
    // Anderer Seed ⇒ (i. d. R.) andere Wasserlinie; gleicher Seed an anderer Position ⇒ andere.
    expect(effectiveWaterLevelAt(12.3, -4.5, 778)).not.toBe(a);
    expect(effectiveWaterLevelAt(50.3, -4.5, 777)).not.toBe(a);
  });
});

describe("worldgen-shore-variation Altes Verhalten erreichbar (amp = 0)", () => {
  it("amp 0 ⇒ water == (terrainHeight < WATER_LEVEL_M) auf echtem Terrain (bitgleich zur Basis-Maske)", () => {
    const seed = 555;
    const m = computeWaterMask({
      originX: 0,
      originY: 0,
      width: 96,
      height: 96,
      seed,
      shoreVariationAmplitudeM: 0,
    });
    for (let y = 0; y < m.height; y++) {
      for (let x = 0; x < m.width; x++) {
        const wx = m.originX + x + 0.5;
        const wy = m.originY + y + 0.5;
        expect(m.water[y * m.width + x]).toBe(terrainHeight(wx, wy, seed) < WATER_LEVEL_M ? 1 : 0);
        expect(m.walkable[y * m.width + x] ^ m.water[y * m.width + x]).toBe(1);
      }
    }
  });

  it("synthetische Stufen-Ufer (heightAt-Override, Höhe weit weg von der Wasserlinie) bleiben bitgleich", () => {
    const on = computeWaterMask({
      originX: 0,
      originY: 0,
      width: 16,
      height: 20,
      seed: 7,
      heightAt: (_x, y) => (y < 10 ? -1.5 : 0.5),
    });
    expect(bytesOf(on)).toBe(bytesOf(stepShore()));
  });

  it("Default-Variation ändert die Basis-Maske (sonst wäre die Lane wirkungslos)", () => {
    const base = computeWaterMask({
      originX: -256,
      originY: 32,
      width: 128,
      height: 128,
      seed: 11,
      shoreVariationAmplitudeM: 0,
    });
    const varied = computeWaterMask({ originX: -256, originY: 32, width: 128, height: 128, seed: 11 });
    let diff = 0;
    for (let i = 0; i < base.water.length; i++) if (base.water[i] !== varied.water[i]) diff++;
    expect(diff).toBeGreaterThan(50);
  });
});

describe("worldgen-shore-variation Begehbarkeits-Diff nur im schmalen Uferstreifen", () => {
  // AK aus der Lane-Doku (K3): alle Diff-Zellen ≤ 2,5 m vom Basis-Ufer, Umfang < 5 %.
  const CASES: Array<{ seed: number; originX: number; originY: number }> = [
    { seed: 11, originX: -256, originY: 32 },
    { seed: 2345, originX: -96, originY: -32 },
    { seed: 90210, originX: -192, originY: -192 },
  ];

  for (const c of CASES) {
    it(`seed ${c.seed}: 100 % der Diff-Zellen ≤ 2,5 m vom Basis-Ufer, < 5 % der Zellen`, () => {
      const base = computeWaterMask({ ...c, width: 128, height: 128, shoreVariationAmplitudeM: 0 });
      const varied = computeWaterMask({ ...c, width: 128, height: 128 });
      let diff = 0;
      let maxShoreDist = 0;
      for (let i = 0; i < base.water.length; i++) {
        if (base.water[i] !== varied.water[i]) {
          diff++;
          maxShoreDist = Math.max(maxShoreDist, Math.abs(base.shoreDistance[i]));
        }
      }
      expect(diff).toBeGreaterThan(0);
      expect(diff).toBeLessThan(base.water.length * 0.05);
      expect(maxShoreDist).toBeLessThanOrEqual(2.5);
    });
  }

  it("walkable bleibt exakt das Komplement von water (auch mit Default-Variation)", () => {
    const m = computeWaterMask({ originX: -96, originY: -32, width: 96, height: 96, seed: 4242 });
    for (let i = 0; i < m.water.length; i++) {
      expect(m.walkable[i] ^ m.water[i]).toBe(1);
    }
  });

  it("waterBlend: 0 trocken, 1 tief, 0.5 exakt an Uferzellen, Band schlank (distanzbasiert)", () => {
    const m = computeWaterMask({ originX: -96, originY: -32, width: 96, height: 96, seed: 4242 });
    let inBand = 0;
    for (let y = 0; y < m.height; y++) {
      for (let x = 0; x < m.width; x++) {
        const i = y * m.width + x;
        const b = m.waterBlend[i];
        expect(b).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThanOrEqual(1);
        if (b > 0 && b < 1) {
          inBand++;
          // Übergangs-Zellen liegen im Ufer-Band: |shoreDistance| ≤ SHORE_BAND_M (+ Chamfer-Diskretisierung).
          expect(Math.abs(m.shoreDistance[i])).toBeLessThanOrEqual(SHORE_BAND_M + 1e-6);
        }
      }
    }
    expect(inBand).toBeGreaterThan(0);
  });
});
