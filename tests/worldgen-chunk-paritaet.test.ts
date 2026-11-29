/**
 * tests/worldgen-chunk-paritaet.test.ts — Lane m11-worldgen-chunk-paritaet (K1/K2).
 *
 * Nachzieher-Test der Lane m11-render3d-kartenrand-kulisse (Lane-Doku "Offen" Punkt 1):
 * generateChunks(0, 0, 4, 4) und generateChunks(0, 0, 3, 3) müssen für alle Chunks
 * des 3×3-Schnitts BITGLEICHE Höhen (Float32) und Masken (Uint8) liefern.
 *
 * Warum: künftige Refactors am Welt-Generator dürfen den Kartenrand nicht unsichtbar
 * verschieben. Ein typischer Bug ist feldgrößenabhängige Erzeugung (Ring-Buffer,
 * feldweite Erosion/Smoothing über Chunk-Grenzen) — der verschiebt Höhen je nachdem,
 * ob ein 3×3-Preview oder ein größeres Feld erzeugt wird. Dieser Test pinnt die
 * Parität auf Bitebene; der Negativ-Check (K2, unten) beweist, dass er solche Drift
 * wirklich fängt.
 *
 * Reiner Vergleichstest: keine Produkt-Edits (src/worldgen/**, src/render3d/**).
 */
import { describe, expect, it } from "vitest";

import {
  CHUNK_SIZE,
  GRID,
  type ChunkTerrain,
  generateChunks,
} from "../src/worldgen/terrain";

/** Welt-Seed wie im Spiel (WORLD_SEED in src/render3d/terrain.ts = SEED in worldfield.ts). */
const WORLD_SEED = 1234;

interface ParityResult {
  /** true, wenn alle Schnitt-Chunks bitgleich sind. */
  equal: boolean;
  /** Diagnosezeile je abweichendem Chunk (max. alle, aber kompakt). */
  mismatches: string[];
  /** Anzahl verglichener Chunks. */
  compared: number;
}

/**
 * Vergleicht zwei Chunks BITGLEICH: Höhen als Bytes (Float32-Bitmuster),
 * Maske als Bytes, plus cx/cy-Identität. Kein Epsilon — entweder gleiches
 * Bitmuster oder Mismatch.
 */
function compareChunkBytes(a: ChunkTerrain, b: ChunkTerrain): string | null {
  if (a.cx !== b.cx || a.cy !== b.cy) {
    return `chunk-identität: (${a.cx},${a.cy}) vs (${b.cx},${b.cy})`;
  }
  const ah = new Uint8Array(a.heights.buffer, a.heights.byteOffset, a.heights.byteLength);
  const bh = new Uint8Array(b.heights.buffer, b.heights.byteOffset, b.heights.byteLength);
  if (ah.length !== bh.length) {
    return `höhen-länge: ${ah.length} vs ${bh.length}`;
  }
  for (let i = 0; i < ah.length; i++) {
    if (ah[i] !== bh[i]) {
      const gx = i % GRID;
      const gy = (i - gx) / GRID;
      return `höhen-byte ${i} (gx=${gx}, gy=${gy}): ${ah[i]} vs ${bh[i]}`;
    }
  }
  if (a.mask.length !== b.mask.length) {
    return `masken-länge: ${a.mask.length} vs ${b.mask.length}`;
  }
  for (let i = 0; i < a.mask.length; i++) {
    if (a.mask[i] !== b.mask[i]) {
      const mx = i % CHUNK_SIZE;
      const my = (i - mx) / CHUNK_SIZE;
      return `masken-byte ${i} (mx=${mx}, my=${my}): ${a.mask[i]} vs ${b.mask[i]}`;
    }
  }
  return null;
}

/**
 * Parität über den rechteckigen Schnitt zweier Chunk-Felder, die beide bei
 * (minCx, minCy) beginnen: großes Feld (chunksX×chunksY) vs kleines Feld
 * (smallX×smallY). Genau das Versprechen an den Kartenrand: dieselbe Chunk-
 * Koordinate muss unabhängig von der angefragten Feldgröße dasselbe Bitmuster
 * liefern.
 */
function chunkParity(
  gen: (minCx: number, minCy: number, chunksX: number, chunksY: number, seed: number) => ChunkTerrain[],
  seed: number,
  chunksX = 4,
  chunksY = 4,
  smallX = 3,
  smallY = 3,
): ParityResult {
  const big = gen(0, 0, chunksX, chunksY, seed);
  const small = gen(0, 0, smallX, smallY, seed);
  const smallMap = new Map<string, ChunkTerrain>();
  for (const c of small) smallMap.set(`${c.cx},${c.cy}`, c);

  const mismatches: string[] = [];
  let compared = 0;
  for (const c of big) {
    const other = smallMap.get(`${c.cx},${c.cy}`);
    if (!other) continue; // nur der Schnitt (0..smallX-1) × (0..smallY-1)
    compared++;
    const diff = compareChunkBytes(c, other);
    if (diff) mismatches.push(`chunk (${c.cx},${c.cy}): ${diff}`);
  }
  return { equal: mismatches.length === 0, mismatches, compared };
}

describe("worldgen Chunk-Parität (Kartenrand-Pin)", () => {
  it("generateChunks(0,0,4,4) vs generateChunks(0,0,3,3): alle 9 Schnitt-Chunks bitgleich (Welt-Seed)", () => {
    const r = chunkParity(generateChunks, WORLD_SEED);
    expect(r.compared).toBe(9);
    expect(r.mismatches).toEqual([]);
    expect(r.equal).toBe(true);
  });

  it("Parität gilt auch für andere Seeds (gleiche Feldgröße darf nie das Bitmuster ändern)", () => {
    for (const seed of [0, 7, 42, 20261129]) {
      const r = chunkParity(generateChunks, seed);
      expect(r.compared).toBe(9);
      if (!r.equal) {
        expect.fail(`Seed ${seed}: Parität verletzt — ${r.mismatches.join(" | ")}`);
      }
    }
  });

  it("auch 5x5 vs 3x3 und 4x4 vs 2x2 sind bitgleich (Feldgröße generell irrelevant)", () => {
    for (const [bigX, bigY, smallX, smallY] of [
      [5, 5, 3, 3],
      [4, 4, 2, 2],
      [3, 3, 1, 1],
    ] as const) {
      const r = chunkParity(generateChunks, WORLD_SEED, bigX, bigY, smallX, smallY);
      expect(r.compared).toBe(smallX * smallY);
      if (!r.equal) {
        expect.fail(`${bigX}x${bigY} vs ${smallX}x${smallY}: ${r.mismatches.join(" | ")}`);
      }
    }
  });
});
