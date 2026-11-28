/**
 * Detail-Streuungs-Rezept (K1 Boden, Leitfaden §7.2: kleine Deko ohne Schatten).
 *
 * Grasbüschel, Kiesel und Laub als instanzierte Sprites — bewusst KEIN
 * PropSet (keine Dreiecksbudget-/Schattenregeln, Sprites statt Meshes).
 * Deterministische Platzierung im gleichen Jitter-Gitter-Stil wie props.ts:
 * gleicher Seed + gleiche Maske → identische Liste.
 */

import { CHUNK_SIZE, type ChunkTerrain, CELL_WALKABLE } from "../../src/worldgen/terrain";

// Sprite-Indizes (Atlas: src/worldgen/preview/textures.ts).
export const DETAIL_TUFT = 0;
export const DETAIL_PEBBLE = 1;
export const DETAIL_LEAF = 2;
export const DETAIL_REED = 3;

export interface DetailRecipe {
  id: string;
  /** Sprite-Index im Atlas. */
  sprite: number;
  /** Breite × Höhe in Metern bei scale = 1. */
  sizeM: [number, number];
  /** Ø Instanzen pro 32×32-m-Chunk. */
  densityPerChunk: number;
  scaleJitter: [number, number];
  /** Aufrecht (Kamera-Billboard) oder flach auf dem Boden. */
  upright: boolean;
}

export interface DetailSet {
  id: string;
  label: string;
  details: DetailRecipe[];
}

/** Moor-Deko: dichte Grasbüschel, Kieselstreue, verwehtes Laub. */
export const MOOR_DETAILS: DetailSet = {
  id: "moor-details",
  label: "Moor-Detail-Streuung (Büschel, Kiesel, Laub)",
  details: [
    {
      id: "detail_tuft",
      sprite: DETAIL_TUFT,
      sizeM: [0.55, 0.4],
      densityPerChunk: 420,
      scaleJitter: [0.7, 1.5],
      upright: true,
    },
    {
      id: "detail_pebble",
      sprite: DETAIL_PEBBLE,
      sizeM: [0.22, 0.13],
      densityPerChunk: 260,
      scaleJitter: [0.6, 1.4],
      upright: false,
    },
    {
      id: "detail_leaf",
      sprite: DETAIL_LEAF,
      sizeM: [0.16, 0.16],
      densityPerChunk: 150,
      scaleJitter: [0.7, 1.3],
      upright: false,
    },
  ],
};

/** 32-Bit-Hash aus drei Werten → [0, 1). */
function hash3(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface DetailInstance {
  recipeId: string;
  sprite: number;
  upright: boolean;
  /** Weltposition in Metern. */
  x: number;
  y: number;
  scale: number;
  /** Drehung in Grad (flache Sprites: Rotation auf dem Boden). */
  rotDeg: number;
}

function walkableAt(chunk: ChunkTerrain, wx: number, wy: number): boolean {
  const lx = Math.floor(wx) - chunk.cx * CHUNK_SIZE;
  const ly = Math.floor(wy) - chunk.cy * CHUNK_SIZE;
  if (lx < 0 || ly < 0 || lx >= CHUNK_SIZE || ly >= CHUNK_SIZE) return false;
  return chunk.mask[ly * CHUNK_SIZE + lx] === CELL_WALKABLE;
}

/** Deterministische Detail-Platzierung für einen Chunk (jittertes Gitter je Typ). */
export function placeDetailsForChunk(chunk: ChunkTerrain, seed: number, set: DetailSet): DetailInstance[] {
  const out: DetailInstance[] = [];
  const ox = chunk.cx * CHUNK_SIZE;
  const oy = chunk.cy * CHUNK_SIZE;
  for (const recipe of set.details) {
    const cellSize = Math.sqrt((CHUNK_SIZE * CHUNK_SIZE) / Math.max(1, recipe.densityPerChunk));
    const gridN = Math.ceil(CHUNK_SIZE / cellSize);
    const p = Math.min(1, recipe.densityPerChunk / (gridN * gridN));
    const seedT = (seed ^ Math.imul(hashStr(recipe.id), 0x85ebca6b)) | 0;
    for (let j = 0; j < gridN; j++) {
      for (let i = 0; i < gridN; i++) {
        if (hash3(i, j, seedT) >= p) continue;
        const jx = (0.05 + 0.9 * hash3(i * 2 + 1, j, seedT)) * cellSize;
        const jy = (0.05 + 0.9 * hash3(i, j * 2 + 1, seedT)) * cellSize;
        const wx = ox + i * cellSize + jx;
        const wy = oy + j * cellSize + jy;
        if (!walkableAt(chunk, wx, wy)) continue;
        const scale =
          recipe.scaleJitter[0] + (recipe.scaleJitter[1] - recipe.scaleJitter[0]) * hash3(i + 7, j + 11, seedT);
        const rotDeg = 360 * hash3(i + 13, j + 17, seedT);
        out.push({ recipeId: recipe.id, sprite: recipe.sprite, upright: recipe.upright, x: wx, y: wy, scale, rotDeg });
      }
    }
  }
  return out;
}

/** Platzierung über ein Chunk-Feld (Row-major, wie generateChunks). */
export function placeDetails(field: ChunkTerrain[], seed: number, set: DetailSet): DetailInstance[] {
  const out: DetailInstance[] = [];
  for (const chunk of field) out.push(...placeDetailsForChunk(chunk, seed, set));
  return out;
}
