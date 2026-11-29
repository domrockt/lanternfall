/**
 * Deterministische Requisiten-Platzierung (M11-world Vorbereitung, Leitfaden §7.2).
 *
 * Pro Chunk + Seed + Set → Instanzliste. Reine Funktionen, kein Zustand:
 * gleicher Seed + gleiche Maske → identische Platzierung (getestet).
 * Rezepte/Sets liegen in assets/world/ (prop-set.ts, moor-set.ts, ruins-set.ts).
 */

import type { PropSet } from "../../assets/world/prop-set";
import { CELL_WALKABLE, CHUNK_SIZE, type ChunkTerrain } from "./terrain";
import { MAX_PROP_TRIANGLES, MAX_TREE_TRIANGLES, SHADOW_HEIGHT_M, TEXEL_DENSITY } from "../../assets/world/prop-set";

/**
 * SSOT-Reexport der Rezept-Konstanten für die Platzierungs-/Render-Seite
 * (Quelle: assets/world/prop-set.ts, nur gelesen — kein Set wird hier verändert).
 */
export { MAX_PROP_TRIANGLES, MAX_TREE_TRIANGLES, SHADOW_HEIGHT_M, TEXEL_DENSITY };

export interface PropInstance {
  typeId: string;
  /** Weltposition in Metern. */
  x: number;
  y: number;
  /** Größen-Multiplikator (Jitter aus dem Rezept). */
  scale: number;
  /** Drehung in Grad. */
  rotDeg: number;
  /** Schatten nur, wenn Skalierte Höhe > SHADOW_HEIGHT_M (Leitfaden §7.2). */
  castsShadow?: boolean;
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
 * Dichte-Caps (K2): je Rezept werden pro Chunk höchstens PROP_DENSITY_CAP_FAKTOR ×
 * densityPerChunk Instanzen akzeptiert, gesamt höchstens MAX_PROPS_PER_CHUNK
 * (harte Obergrenzen, deterministisch — frühe Gitterzellen im Scan gewinnen).
 * Ausgabe ist stabil sortiert nach (x, y, typeId, scale, rotDeg) →
 * gleicher Seed ⇒ byte-identische Liste, unabhängig von Scan-/Rezept-Reihenfolge.
 */

/** Harte Obergrenze je Rezept/Chunk als Faktor auf densityPerChunk (K2). */
export const PROP_DENSITY_CAP_FAKTOR = 1.5;
/** Harte Gesamt-Obergrenze für Instanzen pro Chunk (Performance-Budget, K2). */
export const MAX_PROPS_PER_CHUNK = 128;

/**
 * Dreiecks-Budget je Chunk für Requisiten (K2): Instanz wird nur akzeptiert, wenn der
 * Chunk-Dreiecksload (Σ triangleBudget der akzeptierten Instanzen) das Budget nicht
 * überschreitet. Herleitung aus Leitfaden §11 (≤ 250 000 sichtbare Dreiecke) ÷ ~12
 * sichtbare Chunks ÷ Reserve 2 für den Schattenpass → 10 000. Modelle sind pro Rezept
 * auf MAX_PROP_TRIANGLES (1500; Bäume MAX_TREE_TRIANGLES, 3000) begrenzt — der Cap
 * begrenzt die Dichte, nicht das Modell. Echte Sets liegen bei ≤ ~7 520 (K1-Messung),
 * der Cap bindet nur bei pathologischen Rezepten. Deterministisch: Scan-Reihenfolge.
 */
export const PROP_TRIANGLE_BUDGET_PER_CHUNK = 10_000;

/** Totale Ordnung über PropInstance → stabile, run-unabhängige Reihenfolge. */
export function comparePropInstances(a: PropInstance, b: PropInstance): number {
  if (a.x !== b.x) return a.x < b.x ? -1 : 1;
  if (a.y !== b.y) return a.y < b.y ? -1 : 1;
  if (a.typeId !== b.typeId) return a.typeId < b.typeId ? -1 : 1;
  if (a.scale !== b.scale) return a.scale < b.scale ? -1 : 1;
  if (a.rotDeg !== b.rotDeg) return a.rotDeg < b.rotDeg ? -1 : 1;
  return 0;
}

export function placePropsForChunk(chunk: ChunkTerrain, seed: number, set: PropSet): PropInstance[] {
  const out: PropInstance[] = [];
  const ox = chunk.cx * CHUNK_SIZE;
  const oy = chunk.cy * CHUNK_SIZE;

  let triLoad = 0; // Dreiecksload des gesamten Chunks über alle Rezepte (K2: PROP_TRIANGLE_BUDGET_PER_CHUNK).

  for (const recipe of set.props) {
    const cellSize = Math.max(recipe.placement.minSpacingM, Math.sqrt((CHUNK_SIZE * CHUNK_SIZE) / Math.max(1, recipe.densityPerChunk)));
    const gridN = Math.ceil(CHUNK_SIZE / cellSize);
    // Erwartete Instanzen = densityPerChunk → Trefferwahrscheinlichkeit je Gitterzelle:
    const p = Math.min(1, recipe.densityPerChunk / (gridN * gridN));
    // Dichte-Cap je Rezept/Chunk (K2): hartes, deterministisches Limit.
    const cap = Math.max(1, Math.ceil(recipe.densityPerChunk * PROP_DENSITY_CAP_FAKTOR));
    let accepted = 0;
    const seedT = (seed ^ Math.imul(hashStr(recipe.id), 0x85ebca6b)) | 0;

    for (let j = 0; j < gridN && accepted < cap && out.length < MAX_PROPS_PER_CHUNK; j++) {
      for (let i = 0; i < gridN && accepted < cap && out.length < MAX_PROPS_PER_CHUNK; i++) {
        if (hash3(i, j, seedT) >= p) continue;
        const jx = (0.3 + 0.4 * hash3(i * 2 + 1, j, seedT)) * cellSize;
        const jy = (0.3 + 0.4 * hash3(i, j * 2 + 1, seedT)) * cellSize;
        const wx = ox + i * cellSize + jx;
        const wy = oy + j * cellSize + jy;
        if (!walkableAt(chunk, wx, wy)) continue;
        if (triLoad + recipe.triangleBudget > PROP_TRIANGLE_BUDGET_PER_CHUNK) continue;
        const scale = recipe.placement.scaleJitter[0] +
          (recipe.placement.scaleJitter[1] - recipe.placement.scaleJitter[0]) * hash3(i + 7, j + 11, seedT);
        const rotDeg = recipe.placement.rotJitterDeg * hash3(i + 13, j + 17, seedT);
        out.push({
          typeId: recipe.id,
          x: wx,
          y: wy,
          scale,
          rotDeg,
          // Schatten je Instanz: skalierte Höhe entscheidet (Leitfaden §7.2, SHADOW_HEIGHT_M).
          castsShadow: recipe.heightM * scale > SHADOW_HEIGHT_M,
        });
        accepted++;
        triLoad += recipe.triangleBudget;
      }
    }
  }
  out.sort(comparePropInstances);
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
  // Auch feldweit sortieren → Reihenfolge unabhängig von der Chunk-Feld-Reihenfolge.
  out.sort(comparePropInstances);
  return out;
}
