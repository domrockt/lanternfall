import { describe, expect, it } from "vitest";
import { CHUNK_SIZE, terrainHeight } from "../src/worldgen/terrain";
import {
  computeWaterMask,
  computeWaterMaskForChunks,
  SHORE_BAND_M,
  WATER_MASK_CELL_M,
  type WaterMask,
} from "../src/worldgen/water";

function bytesOf(m: WaterMask): string {
  // Byte-Vergleich: alle Ausgaben als exakte Zahlenketten vergleichen.
  return [
    Array.from(m.water).join(","),
    Array.from(m.walkable).join(","),
    Array.from(m.waterBlend).join(","),
    Array.from(m.shoreDistance).join(","),
  ].join("|");
}

/** Synthetische Rampe: Wasser links von shorelineX (h = 0,25·(x−shore) → glatter Blend-Übergang). */
function heightAtRampShore(shorelineX: number) {
  return (x: number, _y: number): number => (x - shorelineX) * 0.25;
}

describe("worldgen-water Determinismus (Seed → identische Maske)", () => {
  it("gleicher Seed + gleiches Fenster → byte-identische Masken", () => {
    const a = computeWaterMask({ originX: -16, originY: -8, width: 96, height: 96, seed: 4242 });
    const b = computeWaterMask({ originX: -16, originY: -8, width: 96, height: 96, seed: 4242 });
    expect(bytesOf(a)).toBe(bytesOf(b));
  });

  it("andere Seeds → andere Wasser-Maske (Seed ist die einzige Zufallsquelle)", () => {
    const a = computeWaterMask({ originX: 0, originY: 0, width: 96, height: 96, seed: 1 });
    const b = computeWaterMask({ originX: 0, originY: 0, width: 96, height: 96, seed: 2 });
    expect(bytesOf(a)).not.toBe(bytesOf(b));
    // Beide deterministisch reproduzierbar:
    expect(bytesOf(a)).toBe(
      bytesOf(computeWaterMask({ originX: 0, originY: 0, width: 96, height: 96, seed: 1 })),
    );
  });

  it("ohne heightAt-Override fließt nur der Seed ein (kein weiterer Zufall)", () => {
    const a = computeWaterMask({ originX: 32, originY: -32, width: 64, height: 64, seed: 99 });
    const b = computeWaterMask({ originX: 32, originY: -32, width: 64, height: 64, seed: 99 });
    for (let i = 0; i < a.water.length; i++) {
      expect(b.water[i]).toBe(a.water[i]);
      expect(b.waterBlend[i]).toBe(a.waterBlend[i]);
      expect(b.shoreDistance[i]).toBe(a.shoreDistance[i]);
    }
  });
});

describe("worldgen-water Konsistenz an Chunk-Grenzen", () => {
  it("Chunk-Feld vs. verschobenes Fenster: gleiche Weltzelle ⇒ gleicher Wert", () => {
    const seed = 31337;
    const field = computeWaterMaskForChunks(0, 0, 3, 3, seed); // 96×96
    // Fenster, das um eine halbe Chunk-Kante verschoben ist → andere Zellindizes,
    // gleiche Weltzellen im Überlappungsbereich müssen identisch sein.
    const shifted = computeWaterMask({ originX: CHUNK_SIZE, originY: CHUNK_SIZE, width: 64, height: 64, seed });
    for (let y = 0; y < shifted.height; y++) {
      for (let x = 0; x < shifted.width; x++) {
        const fx = CHUNK_SIZE + x;
        const fy = CHUNK_SIZE + y;
        const fi = fy * field.width + fx;
        const si = y * shifted.width + x;
        expect(shifted.water[si]).toBe(field.water[fi]);
        expect(shifted.walkable[si]).toBe(field.walkable[fi]);
        expect(shifted.waterBlend[si]).toBe(field.waterBlend[fi]);
        // shoreDistance ist kontextabhängig (Ufer außerhalb des Fensters zählt nicht)
        // und wird separat unten am Ufer-in-beiden-Fenstern-Fall geprüft.
      }
    }
  });

  it("shoreDistance ist fensterkonsistent, wenn das Ufer in beiden Fenstern liegt", () => {
    // Variation aus (amp 0): gerades Rampen-Ufer, reine Chamfer-Geometrie.
    const m = computeWaterMask({
      originX: 0,
      originY: 0,
      width: 64,
      height: 8,
      seed: 1,
      heightAt: heightAtRampShore(32),
      shoreVariationAmplitudeM: 0,
    });
    // Kleines Fenster vollständig im großen Feld, Ufer (x = 32) liegt in beiden.
    const win = computeWaterMask({
      originX: 8,
      originY: 0,
      width: 32,
      height: 8,
      seed: 1,
      heightAt: heightAtRampShore(32),
      shoreVariationAmplitudeM: 0,
    });
    for (let y = 0; y < win.height; y++) {
      for (let x = 0; x < win.width; x++) {
        const fi = (win.originY + y) * m.width + (win.originX + x);
        expect(win.shoreDistance[y * win.width + x]).toBe(m.shoreDistance[fi]);
      }
    }
  });

  it("Zellauflösung = 1 m, Maske deckt genau das angefragte Weltfenster ab", () => {
    const m = computeWaterMaskForChunks(1, -2, 2, 1, 7);
    expect(WATER_MASK_CELL_M).toBe(1);
    expect(m.width).toBe(2 * CHUNK_SIZE);
    expect(m.height).toBe(CHUNK_SIZE);
    expect(m.water.length).toBe(m.width * m.height);
    expect(m.originX).toBe(CHUNK_SIZE);
    expect(m.originY).toBe(-2 * CHUNK_SIZE);
  });

  it("Wasser-Maske stimmt mit der Höhen-Schwelle überein (WATER_LEVEL_M)", () => {
    const seed = 555;
    // shoreVariationAmplitudeM: 0 → alter Schwellwert-Semantik (Basis-Maske).
    // Die Uferlinien-Variation (Default) ist in tests/worldgen-shore-variation.test.ts
    // abgedeckt (Diff nur im schmalen Uferstreifen).
    const m = computeWaterMask({
      originX: 0,
      originY: 0,
      width: 128,
      height: 128,
      seed,
      shoreVariationAmplitudeM: 0,
    });
    let waterCells = 0;
    for (let y = 0; y < m.height; y++) {
      for (let x = 0; x < m.width; x++) {
        const wx = m.originX + x + 0.5;
        const wy = m.originY + y + 0.5;
        const isWater = terrainHeight(wx, wy, seed) < 0 ? 1 : 0;
        expect(m.water[y * m.width + x]).toBe(isWater);
        if (m.water[y * m.width + x]) waterCells++;
      }
    }
    expect(waterCells).toBeGreaterThan(0); // Seed 555 hat sichtbares Wasser
  });

  it("walkable ist exakt das Komplement von water", () => {
    const m = computeWaterMaskForChunks(-1, -1, 3, 3, 8);
    for (let i = 0; i < m.water.length; i++) {
      expect(m.walkable[i] ^ m.water[i]).toBe(1);
    }
  });
});

describe("worldgen-water Ufer-Distanz", () => {
  it("monoton über ein gerades Ufer: |Distanz| wächst mit der Entfernung zur Wasserlinie", () => {
    const shoreline = 32;
    // Variation aus (amp 0): gerades Rampen-Ufer, reine Chamfer-Geometrie.
    const m = computeWaterMask({
      originX: 0,
      originY: 0,
      width: 64,
      height: 8,
      seed: 1,
      heightAt: heightAtRampShore(shoreline),
      shoreVariationAmplitudeM: 0,
    });
    const row = 4; // beliebige Zeile
    for (let x = 1; x < shoreline; x++) {
      const d = m.shoreDistance[row * m.width + x];
      const dPrev = m.shoreDistance[row * m.width + x - 1];
      expect(d).toBeGreaterThanOrEqual(dPrev); // im Wasser: Richtung Ufer (x↑) ⇒ Distanz ↑ (−31 … 0)
    }
    for (let x = shoreline + 1; x < m.width; x++) {
      const d = m.shoreDistance[row * m.width + x];
      const dPrev = m.shoreDistance[row * m.width + x - 1];
      expect(d).toBeGreaterThanOrEqual(dPrev); // an Land: weiter weg ⇒ Distanz größer
    }
    // Ufer selbst: Distanz 0, Vorzeichenwechsel genau an der Wasserlinie.
    expect(m.shoreDistance[row * m.width + shoreline - 1]).toBeLessThanOrEqual(0);
    expect(m.shoreDistance[row * m.width + shoreline]).toBeGreaterThanOrEqual(0);
  });

  it("Uferzellen (Gegenklasse in 4-Nachbarschaft) haben Distanz-Betrag < 1 + √2-Toleranz nicht nötig: genau 0", () => {
    const seed = 2718;
    const m = computeWaterMaskForChunks(0, 0, 2, 2, seed);
    for (let y = 0; y < m.height; y++) {
      for (let x = 0; x < m.width; x++) {
        const i = y * m.width + x;
        const w = m.water[i];
        const nb = [
          x > 0 ? m.water[i - 1] : w,
          x < m.width - 1 ? m.water[i + 1] : w,
          y > 0 ? m.water[i - m.width] : w,
          y < m.height - 1 ? m.water[i + m.width] : w,
        ];
        if (nb.some((v) => v !== w)) expect(m.shoreDistance[i]).toBe(0);
      }
    }
  });

  it("Vorzeichen: negativ im Wasser, positiv an Land; kein Zellenverlust", () => {
    const seed = 4242;
    const m = computeWaterMask({ originX: 0, originY: 0, width: 96, height: 96, seed });
    let land = 0;
    let sea = 0;
    for (let i = 0; i < m.water.length; i++) {
      if (m.water[i]) {
        expect(m.shoreDistance[i]).toBeLessThanOrEqual(0);
        sea++;
      } else {
        expect(m.shoreDistance[i]).toBeGreaterThanOrEqual(0);
        land++;
      }
    }
    expect(sea).toBeGreaterThan(0);
    expect(land).toBeGreaterThan(0);
    expect(sea + land).toBe(m.water.length);
  });

  it("waterBlend ist geglättet: 0/1 fern vom Ufer, Übergang im Ufer-Band", () => {
    const shoreline = 32;
    // Variation aus (amp 0): gerades Rampen-Ufer, reine Blend-Geometrie.
    const m = computeWaterMask({
      originX: 0,
      originY: 0,
      width: 64,
      height: 8,
      seed: 1,
      heightAt: heightAtRampShore(shoreline),
      shoreVariationAmplitudeM: 0,
    });
    const row = 4;
    // tief im Wasser: Blend 1, weit an Land: Blend 0 (Bandbreite 2·SHORE_BAND_M).
    expect(m.waterBlend[row * m.width + 4]).toBe(1);
    expect(m.waterBlend[row * m.width + m.width - 4]).toBe(0);
    // Übergangszellen liegen strikt zwischen 0 und 1.
    let inBand = 0;
    for (let x = 1; x < m.width - 1; x++) {
      const b = m.waterBlend[row * m.width + x];
      const bPrev = m.waterBlend[row * m.width + x - 1];
      if (b > 0 && b < 1) {
        inBand++;
        // Glättung ist monoton fallend über das Ufer (Wasser → Land).
        expect(b).toBeLessThanOrEqual(bPrev);
      }
    }
    expect(inBand).toBeGreaterThan(0);
    // Zellzentren sind um 0,5 m versetzt; Rampe 0,25 m/m, Band ±0,5 m Höhe
    // ⇒ ~4 Zellen Übergang, plus 1 Toleranz.
    expect(inBand).toBeLessThanOrEqual(Math.ceil((2 * SHORE_BAND_M) / 0.25) + 1);
  });
});
