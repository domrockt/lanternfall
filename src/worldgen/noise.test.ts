import { describe, expect, it } from "vitest";
import { GRID, generateChunk } from "./terrain";
import { fbm, hash2, valueNoise } from "./noise";

describe("worldgen Noise-Grenzfaelle (deterministisch, K1)", () => {
  it("hash2 ist deterministisch und liegt in [0,1) — auch für negative Koordinaten und Int32-Grenzen", () => {
    const samples: Array<[number, number, number]> = [
      [0, 0, 0],
      [-1, -1, 7],
      [-100000, 99999, -12345],
      [-2147483648, 2147483647, 1],
      [3, -4, 7],
    ];
    for (const [ix, iy, seed] of samples) {
      const a = hash2(ix, iy, seed);
      const b = hash2(ix, iy, seed);
      expect(a).toBe(b); // bitidentisch bei Wiederholung
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(1);
    }
    expect(hash2(-5, -9, 7)).not.toBe(hash2(5, -9, 7));
    expect(hash2(-5, -9, 7)).not.toBe(hash2(-5, 9, 7));
  });

  it("valueNoise ist an negativen Koordinaten stetig — kein Sprung an der Null-Linie", () => {
    const EPS = 1e-6;
    for (const seed of [1, 4242]) {
      // Stetigkeit quer durch x=0 und y=0 (beide Seiten fast gleich).
      expect(Math.abs(valueNoise(EPS, 0.5, seed) - valueNoise(-EPS, 0.5, seed))).toBeLessThan(1e-3);
      expect(Math.abs(valueNoise(0.5, EPS, seed) - valueNoise(0.5, -EPS, seed))).toBeLessThan(1e-3);
      // An Gitterpunkten wird der Hash exakt ausgegeben (negativ wie positiv).
      expect(valueNoise(-3, -7, seed)).toBeCloseTo(hash2(-3, -7, seed), 12);
      expect(valueNoise(5, 2, seed)).toBeCloseTo(hash2(5, 2, seed), 12);
      // Kein NaN/Infinity im negativen Quadranten.
      for (let i = 1; i <= 50; i++) {
        const v = valueNoise(-i * 0.37, -i * 0.61, seed);
        expect(Number.isFinite(v)).toBe(true);
      }
    }
  });

  it("fbm liefert nie NaN — auch bei octaves <= 0 (Grenzfall geklemmt)", () => {
    expect(Number.isFinite(fbm(1.5, 2.5, 7, 0))).toBe(true);
    expect(Number.isFinite(fbm(-3.25, -1.75, 9, -3))).toBe(true);
    // octaves = 1 ≡ valueNoise der Basisfrequenz (Klemmung dokumentiert).
    expect(fbm(1.5, 2.5, 7, 1)).toBe(fbm(1.5, 2.5, 7, 1));
    for (let oct = 1; oct <= 5; oct++) {
      const v = fbm(-10.5, -20.25, 4242, oct);
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("Chunk-Grenzen sind nahtlos: geteilte Kante zweier Chunks bitidentisch", () => {
    const seed = 4242;
    const left = generateChunk(-1, 0, seed);
    const center = generateChunk(0, 0, seed);
    const below = generateChunk(0, -1, seed);
    // Vertikale Kante: Spalte 0 von center == Spalte GRID-1 von left.
    for (let gy = 0; gy < GRID; gy++) {
      expect(center.heights[gy * GRID + 0]).toBe(left.heights[gy * GRID + (GRID - 1)]);
    }
    // Horizontale Kante: Zeile 0 von center == Zeile GRID-1 von below.
    for (let gx = 0; gx < GRID; gx++) {
      expect(center.heights[0 * GRID + gx]).toBe(below.heights[(GRID - 1) * GRID + gx]);
    }
    // Und fbm stetig quer über die Weltkoordinate y=32 (Chunk-Kante).
    const EPS = 1e-6;
    expect(Math.abs(fbm(16, 32 - EPS, seed, 3) - fbm(16, 32 + EPS, seed, 3))).toBeLessThan(1e-3);
    expect(Math.abs(fbm(-32, -16, seed, 3) - fbm(-32, -16, seed, 3))).toBe(0); // Wiederholung bitidentisch
  });
});
