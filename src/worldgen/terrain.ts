/**
 * v2-Gelände-Generator-Prototyp (M11-world Vorbereitung, Leitfaden §5.1/§7.1).
 *
 * EIN Generator, ZWEI Ausgaben:
 *  - Höhen-Buffer (33×33 pro 32×32-m-Chunk, Raster 1 m) → späteres Mesh
 *  - 2D-Maske (32×32 Zellklassen) → spätere Sim-Quelle (begehbar/blockiert/Wasser/Klippe)
 *
 * Regeln aus dem Briefing:
 *  - Begehbare Fläche bleibt nahezu eben: sanfte Wellen ≤ 0,5 m (Peak-to-Peak).
 *  - Klippen/Senken/Wasser sind nur Rand/Hindernis (Fels-Plateaus und Moor-Wasser).
 *  - Blockierte Zellen = genau die Klippen/Wasser/Felsen im Mesh (Maske aus Höhen abgeleitet).
 *  - Deterministisch: gleicher Seed → identische Höhen/Maske (reine Funktionen, kein Zustand).
 *
 * Importiert NIE three/phaser (Leitfaden §2/§13).
 */

import { fbm } from "./noise";

// --- Konstanten -------------------------------------------------------------

/** Chunk-Kante in Metern (Leitfaden §7.1). */
export const CHUNK_SIZE = 32;
/** Höhenraster in Metern (1 Höhenpunkt je Meter). */
export const HEIGHT_STEP_M = 1;
/** Höhenpunkte je Kante (32 m + 1 → geschlossenes Raster). */
export const GRID = CHUNK_SIZE + 1;

/** Wasserlinie in Metern; alles darunter ist Wasser. */
export const WATER_LEVEL_M = 0;
/** Maximale Wellen-Amplitude begehbarer Boden, Peak-to-Peak in Metern. */
export const WAVE_AMPLITUDE_M = 0.5;
/** Höhe des Fels-Plateaus über der Basis (Klippenblock). */
export const CLIFF_TOP_M = 2.6;
/** Ab diesem "Lift" über der Grundwelle gilt eine Zelle als Fels (blockiert). */
export const ROCK_LIFT_M = 1.2;
/** Max-min-Höhe innerhalb einer Zelle, ab der sie eine Klippe ist. */
export const CLIFF_CELL_DROP_M = 0.75;

// Carve-Schwellen (aus einer Verteilungsmessung gewählt, Ziel ~10 % Wasser,
// ~10 % Fels/Klippe — Sweep + Beleg in der Lane-Doku).
export const WATER_LAKE_LEVEL = 0.3;
export const WATER_SHORE_WIDTH = 0.12;
export const ROCK_NOISE_START = 0.64;
export const ROCK_NOISE_WIDTH = 0.04;

// Zellklassen der Maske (spätere Sim-Quelle).
export const CELL_WALKABLE = 0;
export const CELL_ROCK = 1;
export const CELL_WATER = 2;
export const CELL_CLIFF = 3;
export type CellClass = typeof CELL_WALKABLE | typeof CELL_ROCK | typeof CELL_WATER | typeof CELL_CLIFF;

/** Für die Bewegung blockiert: alles außer begehbar (Wasser/Klippe/Fels = blockiert). */
export function cellIsBlocked(cell: number): boolean {
  return cell !== CELL_WALKABLE;
}

export interface ChunkTerrain {
  readonly cx: number;
  readonly cy: number;
  /** 33×33 Höhen in Metern, row-major (y * GRID + x), Welthöhe. */
  readonly heights: Float32Array;
  /** 32×32 Zellklassen, row-major (y * CHUNK_SIZE + x). */
  readonly mask: Uint8Array;
}

// --- Höhenfeld --------------------------------------------------------------

/** Sanfte Grundwelle des begehbaren Bodens: fbm über ~24 m, [0, 0.5] m über Null. */
export function groundWave(x: number, y: number, seed: number): number {
  return fbm(x / 24, y / 24, seed ^ 0x5f3a7c, 3) * WAVE_AMPLITUDE_M;
}

/** Moor-Wasser: Depression 0..1 (0 = trocken, 1 = tiefes Wasser). */
function waterCarve(x: number, y: number, seed: number): number {
  const l = fbm(x / 96, y / 96, seed ^ 0x11d2b4, 2);
  const t = Math.min(1, Math.max(0, (WATER_LAKE_LEVEL - l) / WATER_SHORE_WIDTH));
  return smooth01(t);
}

/** Fels-Plateaus (Klippen): Anhebung 0..1, steile Kanten durch s². */
function rockCarve(x: number, y: number, seed: number): number {
  const c = fbm(x / 48, y / 48, seed ^ 0x7c4e19, 2);
  const t = Math.min(1, Math.max(0, (c - ROCK_NOISE_START) / ROCK_NOISE_WIDTH));
  const s = smooth01(t);
  return s * s;
}

function smooth01(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Welthöhe an einem Rasterpunkt (Weltmeter-Koordinaten).
 * Reine Funktion — Grundlage für Nahtlosigkeit über Chunkgrenzen.
 */
export function terrainHeight(x: number, y: number, seed: number): number {
  const wave = groundWave(x, y, seed);
  const w = waterCarve(x, y, seed);
  // Senke/Wasser: bis -1,6 m unter der Wasserlinie abgesenkt.
  const h0 = wave * (1 - w) + -1.6 * w;
  const r = rockCarve(x, y, seed);
  // Fels-Plateau gewinnt über Wasser (Klippenblock von der Basis auf +2,6 m).
  return h0 * (1 - r) + CLIFF_TOP_M * r;
}

// --- Chunk-Erzeugung ---------------------------------------------------------

/** Weltposition des Chunk-Ursprungs (Ecke) in Metern. */
export function chunkOriginX(cx: number): number {
  return cx * CHUNK_SIZE;
}
export function chunkOriginY(cy: number): number {
  return cy * CHUNK_SIZE;
}

/**
 * Erzeugt einen Chunk: Höhen-Buffer (33×33) + Maske (32×32) aus EINEM Generator.
 * Die Maske wird aus den Höhen abgeleitet → konsistent per Konstruktion
 * (Wasser = unter der Wasserlinie, Klippe = steiler Abfall, Fels = hoher Lift).
 */
export function generateChunk(cx: number, cy: number, seed: number): ChunkTerrain {
  const ox = chunkOriginX(cx);
  const oy = chunkOriginY(cy);

  const heights = new Float32Array(GRID * GRID);
  for (let gy = 0; gy < GRID; gy++) {
    const wy = oy + gy;
    for (let gx = 0; gx < GRID; gx++) {
      heights[gy * GRID + gx] = terrainHeight(ox + gx, wy, seed);
    }
  }

  const mask = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
  for (let cy2 = 0; cy2 < CHUNK_SIZE; cy2++) {
    for (let cx2 = 0; cx2 < CHUNK_SIZE; cx2++) {
      mask[cy2 * CHUNK_SIZE + cx2] = classifyCell(heights, cx2, cy2, ox, oy, seed);
    }
  }

  return { cx, cy, heights, mask };
}

/** Zellklasse aus den 4 Eckhöhen + Grundwelle an den Ecken. */
function classifyCell(
  heights: Float32Array,
  gx: number,
  gy: number,
  ox: number,
  oy: number,
  seed: number,
): number {
  const h00 = heights[gy * GRID + gx];
  const h10 = heights[gy * GRID + gx + 1];
  const h01 = heights[(gy + 1) * GRID + gx];
  const h11 = heights[(gy + 1) * GRID + gx + 1];
  const avg = (h00 + h10 + h01 + h11) * 0.25;
  const max = Math.max(h00, h10, h01, h11);
  const min = Math.min(h00, h10, h01, h11);

  if (avg < WATER_LEVEL_M) return CELL_WATER;

  const spread = max - min;
  if (spread > CLIFF_CELL_DROP_M) return CELL_CLIFF;

  // Lift über der Grundwelle an den Ecken → Fels-Plateau.
  const wx = ox + gx;
  const wy = oy + gy;
  if (
    h00 - groundWave(wx, wy, seed) > ROCK_LIFT_M ||
    h10 - groundWave(wx + 1, wy, seed) > ROCK_LIFT_M ||
    h01 - groundWave(wx, wy + 1, seed) > ROCK_LIFT_M ||
    h11 - groundWave(wx + 1, wy + 1, seed) > ROCK_LIFT_M
  ) {
    return CELL_ROCK;
  }

  return CELL_WALKABLE;
}

/** Erzeugt ein rechteckiges Chunk-Feld (z. B. 3×3 für die Preview). Row-major. */
export function generateChunks(
  minCx: number,
  minCy: number,
  chunksX: number,
  chunksY: number,
  seed: number,
): ChunkTerrain[] {
  const out: ChunkTerrain[] = [];
  for (let cy = minCy; cy < minCy + chunksY; cy++) {
    for (let cx = minCx; cx < minCx + chunksX; cx++) {
      out.push(generateChunk(cx, cy, seed));
    }
  }
  return out;
}
