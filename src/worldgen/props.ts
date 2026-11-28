/**
 * Deterministische Requisiten-Platzierung (M11-world Vorbereitung, Leitfaden §7.2).
 *
 * Pro Chunk + Seed + Set → Instanzliste. Reine Funktionen, kein Zustand:
 * gleicher Seed + gleiche Maske → identische Platzierung (getestet).
 * Rezepte/Sets liegen in assets/world/ (prop-set.ts, moor-set.ts, ruins-set.ts).
 */

import type { PropSet } from "../../assets/world/prop-set";
import { CELL_WALKABLE, CHUNK_SIZE, type ChunkTerrain } from "./terrain";

export interface PropInstance {
  typeId: string;
  /** Weltposition in Metern. */
  x: number;
  y: number;
  /** Größen-Multiplikator (Jitter aus dem Rezept). */
  scale: number;
  /** Drehung in Grad. */
  rotDeg: number;
}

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

/** Maske-Zelle an Weltposition prüfen (begehbar?). */
function walkableAt(chunk: ChunkTerrain, wx: number, wy: number): boolean {
  const lx = Math.floor(wx) - chunk.cx * CHUNK_SIZE;
  const ly = Math.floor(wy) - chunk.cy * CHUNK_SIZE;
  if (lx < 0 || ly < 0 || lx >= CHUNK_SIZE || ly >= CHUNK_SIZE) return false;
  return chunk.mask[ly * CHUNK_SIZE + lx] === CELL_WALKABLE;
}

/**
 * Platziert die Instanzen eines Sets für einen Chunk.
 * Jittertes Gitter je Typ: Zellgröße = max(minSpacing, √(Fläche/Dichte)),
 * Jitter ∈ [0.3, 0.7]·Zellgröße → Mindestabstand konstruktiv gesichert.
 * Instanzen auf blockierten Zellen (Wasser/Klippe/Fels) entfallen.
 */
export function placePropsForChunk(chunk: ChunkTerrain, seed: number, set: PropSet): PropInstance[] {
  const out: PropInstance[] = [];
  const ox = chunk.cx * CHUNK_SIZE;
  const oy = chunk.cy * CHUNK_SIZE;

  for (const recipe of set.props) {
    const cellSize = Math.max(recipe.placement.minSpacingM, Math.sqrt((CHUNK_SIZE * CHUNK_SIZE) / Math.max(1, recipe.densityPerChunk)));
    const gridN = Math.ceil(CHUNK_SIZE / cellSize);
    // Erwartete Instanzen = densityPerChunk → Trefferwahrscheinlichkeit je Gitterzelle:
    const p = Math.min(1, recipe.densityPerChunk / (gridN * gridN));
    const seedT = (seed ^ Math.imul(hashStr(recipe.id), 0x85ebca6b)) | 0;

    for (let j = 0; j < gridN; j++) {
      for (let i = 0; i < gridN; i++) {
        if (hash3(i, j, seedT) >= p) continue;
        const jx = (0.3 + 0.4 * hash3(i * 2 + 1, j, seedT)) * cellSize;
        const jy = (0.3 + 0.4 * hash3(i, j * 2 + 1, seedT)) * cellSize;
        const wx = ox + i * cellSize + jx;
        const wy = oy + j * cellSize + jy;
        if (!walkableAt(chunk, wx, wy)) continue;
        const scale = recipe.placement.scaleJitter[0] +
          (recipe.placement.scaleJitter[1] - recipe.placement.scaleJitter[0]) * hash3(i + 7, j + 11, seedT);
        const rotDeg = recipe.placement.rotJitterDeg * hash3(i + 13, j + 17, seedT);
        out.push({ typeId: recipe.id, x: wx, y: wy, scale, rotDeg });
      }
    }
  }
  return out;
}

function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Platzierung über ein Chunk-Feld (Row-major, wie generateChunks). */
export function placeProps(field: ChunkTerrain[], seed: number, set: PropSet): PropInstance[] {
  const out: PropInstance[] = [];
  for (const chunk of field) out.push(...placePropsForChunk(chunk, seed, set));
  return out;
}
