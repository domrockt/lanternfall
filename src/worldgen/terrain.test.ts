import { describe, expect, it } from "vitest";
import {
  CELL_CLIFF,
  CELL_ROCK,
  CELL_WATER,
  CELL_WALKABLE,
  CHUNK_SIZE,
  CLIFF_CELL_DROP_M,
  GRID,
  ROCK_LIFT_M,
  ROCK_NOISE_START,
  WAVE_AMPLITUDE_M,
  WATER_LAKE_LEVEL,
  WATER_LEVEL_M,
  cellIsBlocked,
  chunkOriginX,
  chunkOriginY,
  generateChunk,
  generateChunks,
  groundWave,
  terrainHeight,
} from "./terrain";
import { fbm } from "./noise";

function cellAt(t: { mask: Uint8Array }, x: number, y: number): number {
  return t.mask[y * CHUNK_SIZE + x];
}

describe("worldgen Determinismus (Seed → identische Ausgaben)", () => {
  it("gleicher Seed + gleiche Chunks → bitidentische Höhen und Maske", () => {
    const a = generateChunk(3, -2, 12345);
    const b = generateChunk(3, -2, 12345);
    expect(a.heights.length).toBe(GRID * GRID);
    expect(a.mask.length).toBe(CHUNK_SIZE * CHUNK_SIZE);
    expect(Array.from(a.heights)).toEqual(Array.from(b.heights));
    expect(Array.from(a.mask)).toEqual(Array.from(b.mask));
  });

  it("3×3-Feld: gleicher Seed → identisch, andere Seeds → anderes Höhenfeld", () => {
    const a = generateChunks(-1, -1, 3, 3, 777);
    const b = generateChunks(-1, -1, 3, 3, 777);
    const c = generateChunks(-1, -1, 3, 3, 778);
    let sameAB = true;
    let diffAC = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i].heights.join() !== b[i].heights.join()) sameAB = false;
      if (a[i].heights.join() === c[i].heights.join()) diffAC++;
    }
    expect(sameAB).toBe(true);
    expect(diffAC).toBeLessThan(a.length); // anderer Seed → fast überall andere Höhen
  });

  it("Chunkgrenzen sind nahtlos (Randhöhen benachbarter Chunks identisch)", () => {
    const west = generateChunk(5, 9, 42);
    const east = generateChunk(6, 9, 42);
    for (let gy = 0; gy < GRID; gy++) {
      const westEdge = west.heights[gy * GRID + CHUNK_SIZE];
      const eastEdge = east.heights[gy * GRID + 0];
      expect(westEdge).toBe(eastEdge);
    }
    const north = generateChunk(5, 10, 42);
    for (let gx = 0; gx < GRID; gx++) {
      expect(south9(gx, 42)).toBe(north.heights[0 * GRID + gx]);
    }
  });

  function south9(gx: number, seed: number): number {
    const c = generateChunk(5, 9, seed);
    return c.heights[CHUNK_SIZE * GRID + gx];
  }

  it("terrainHeight ist eine reine Funktion der Weltposition (kein Chunk-Bezug)", () => {
    const x = chunkOriginX(4) + 17;
    const y = chunkOriginY(-3) + 5;
    expect(terrainHeight(x, y, 99)).toBe(terrainHeight(x, y, 99));
  });
});

describe("worldgen Maske konsistent zur Höhe", () => {
  const samples = [1, 42, 12345, 987654321];
  const chunks = samples.map((seed) => generateChunks(-2, -2, 4, 4, seed));

  it("Wasser = blockiert und unter der Wasserlinie", () => {
    for (const field of chunks) {
      for (const t of field) {
        for (let y = 0; y < CHUNK_SIZE; y++) {
          for (let x = 0; x < CHUNK_SIZE; x++) {
            const cls = cellAt(t, x, y);
            if (cls !== CELL_WATER) continue;
            expect(cellIsBlocked(cls)).toBe(true);
            const ox = chunkOriginX(t.cx);
            const oy = chunkOriginY(t.cy);
            const corners = [
              t.heights[y * GRID + x],
              t.heights[y * GRID + x + 1],
              t.heights[(y + 1) * GRID + x],
              t.heights[(y + 1) * GRID + x + 1],
            ];
            const avg = corners.reduce((s, h) => s + h, 0) / 4;
            expect(avg).toBeLessThan(WATER_LEVEL_M); // Wasservolumen unter der Wasserlinie
          }
        }
      }
    }
  });

  it("Klippe = blockiert und steil (Höhensprung > Schwelle in der Zelle)", () => {
    for (const field of chunks) {
      for (const t of field) {
        for (let y = 0; y < CHUNK_SIZE; y++) {
          for (let x = 0; x < CHUNK_SIZE; x++) {
            const cls = cellAt(t, x, y);
            if (cls !== CELL_CLIFF) continue;
            expect(cellIsBlocked(cls)).toBe(true);
            const corners = [
              t.heights[y * GRID + x],
              t.heights[y * GRID + x + 1],
              t.heights[(y + 1) * GRID + x],
              t.heights[(y + 1) * GRID + x + 1],
            ];
            const spread = Math.max(...corners) - Math.min(...corners);
            expect(spread).toBeGreaterThan(CLIFF_CELL_DROP_M);
          }
        }
      }
    }
  });

  it("begehbar = über der Wasserlinie, ohne Klippen-Sprung, ohne Fels-Lift", () => {
    for (let si = 0; si < samples.length; si++) {
      const seed = samples[si];
      const field = chunks[si];
      for (const t of field) {
        const ox = chunkOriginX(t.cx);
        const oy = chunkOriginY(t.cy);
        for (let y = 0; y < CHUNK_SIZE; y++) {
          for (let x = 0; x < CHUNK_SIZE; x++) {
            const cls = cellAt(t, x, y);
            if (cls !== CELL_WALKABLE) {
              expect(cellIsBlocked(cls)).toBe(true);
              continue;
            }
            expect(cls).toBe(CELL_WALKABLE);
            const corners = [
              t.heights[y * GRID + x],
              t.heights[y * GRID + x + 1],
              t.heights[(y + 1) * GRID + x],
              t.heights[(y + 1) * GRID + x + 1],
            ];
            const avg = corners.reduce((s, h) => s + h, 0) / 4;
            expect(avg).toBeGreaterThanOrEqual(WATER_LEVEL_M);
            expect(Math.max(...corners) - Math.min(...corners)).toBeLessThanOrEqual(CLIFF_CELL_DROP_M);
            // Lift über der Grundwelle bleibt unter der Fels-Schwelle.
            for (let cy = 0; cy < 2; cy++) {
              for (let cx = 0; cx < 2; cx++) {
                const wx = chunkOriginX(t.cx) + x + cx;
                const wy = chunkOriginY(t.cy) + y + cy;
                const h = t.heights[(y + cy) * GRID + x + cx];
                expect(h - groundWaveOf(wx, wy, seed)).toBeLessThanOrEqual(ROCK_LIFT_M);
              }
            }
          }
        }
      }
    }
  });

  // Grundwelle aus terrain.ts (exportiert) — Lift-Vergleich gegen die echte Formel.
  function groundWaveOf(x: number, y: number, seed: number): number {
    return groundWave(x, y, seed);
  }
  it("Wellen-Amplitude des ungeschnittenen Bodens bleibt ≤ 0,5 m (Peak-to-Peak)", () => {
    for (const seed of samples) {
      let min = Infinity;
      let max = -Infinity;
      for (let y = 0; y <= 96; y++) {
        for (let x = 0; x <= 96; x++) {
          // nur Punkte außerhalb beider Carves zählen (reine Wellenfläche)
          if (isCarved(x, y, seed)) continue;
          const h = terrainHeight(x, y, seed);
          min = Math.min(min, h);
          max = Math.max(max, h);
        }
      }
      expect(max - min).toBeLessThanOrEqual(WAVE_AMPLITUDE_M + 1e-9);
    }
  });

  function isCarved(x: number, y: number, seed: number): boolean {
    // Wasser- oder Fels-Carve aktiv, wenn die Rohwerte die Schwellen berühren.
    const l = fbm(x / 96, y / 96, seed ^ 0x11d2b4, 2);
    const c = fbm(x / 48, y / 48, seed ^ 0x7c4e19, 2);
    return l <= WATER_LAKE_LEVEL || c >= ROCK_NOISE_START;
  }
});

describe("worldgen Verteilung (Welt ist überwiegend begehbar, Hindernisse existieren)", () => {
  it("über 8×8 Chunks: mehrheitlich begehbar, Wasser + Klippe + Fels als Rand/Hindernis", () => {
    const seeds = [1, 42, 12345];
    for (const seed of seeds) {
      const field = generateChunks(-4, -4, 8, 8, seed);
      let walk = 0;
      let water = 0;
      let cliff = 0;
      let rock = 0;
      for (const t of field) {
        for (const cls of t.mask) {
          if (cls === CELL_WALKABLE) walk++;
          else if (cls === CELL_WATER) water++;
          else if (cls === CELL_CLIFF) cliff++;
          else if (cls === CELL_ROCK) rock++;
        }
      }
      const total = field.length * CHUNK_SIZE * CHUNK_SIZE;
      expect(walk / total).toBeGreaterThan(0.5); // überwiegend begehbar
      expect(water / total).toBeGreaterThan(0.01); // Wasser existiert
      expect((cliff + rock) / total).toBeGreaterThan(0.01); // Klippen/Fels existieren
      expect(water / total).toBeLessThan(0.4); // Wasser ist Rand/Hindernis, kein Ozean
      expect((cliff + rock) / total).toBeLessThan(0.4);
    }
  });
});
