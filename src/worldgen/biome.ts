/**
 * Biom-Zonen für die v2-Welt (M11-world, Lane m11-world-biome).
 *
 * Höhen-/Feuchtekennzahlen aus dem worldgen-Seed → 2–3 Biomfarben-Zonen:
 *  0 = Moor   (nass, Feuchte hoch)
 *  1 = Heide  (trockener, welliger Boden)
 *  2 = Stein  (felsnah, hoher Lift über der Grundwelle)
 *
 * Reine Funktionen von (x, y, seed) — kein Zustand, kein three/phaser (Leitfaden §2/§13).
 * Gleicher Seed → bitidentische Ausgabe. Farben selbst liefert der Renderer
 * (Palette-Snap dort); hier entstehen nur räumliche Gewichte.
 */

import { fbm } from "./noise";
import { CLIFF_TOP_M, groundWave, terrainHeight } from "./terrain";

// --- Konstanten (einmal festgelegt; Änderungen nur per Sweep, kein Hand-Tuning) ---

/** Anzahl der Biomzonen. */
export const BIOME_COUNT = 3;

/** Feuchte-Feld: fbm-Skala in Metern (Zonenlänge ~40 m). */
export const MOISTURE_SCALE_M = 40;
/** Grenze nass/trocken im Feute-Wert [0, 1) — Median der Verteilung (Sweep 22801 Proben: p50=0,491). */
export const MOISTURE_SPLIT = 0.49;
/** Übergangsbreite Moor↔Heide in Feute-Einheiten (weicher Splat, kein Farbschnitt; IQR-Spread 0,196). */
export const MOISTURE_BLEND = 0.2;

/** Lift über der Grundwelle, ab dem Steinboden beginnt (Meter). */
export const STONE_LIFT_M = 0.9;
/** Übergangsbreite → Steinboden (Meter; Sprung-Messung: max 0,27 m Lift je 0,5 m). */
export const STONE_BLEND_M = 2.0;

/** Skalierung der Stein-Gewichte (Stein dominiert die anderen Zonen). */
export const STONE_WEIGHT_MAX = 1;

// --- Kennzahlen -----------------------------------------------------------------

/** Feuchte an Weltposition [0, 1) — deterministisch aus dem Seed. */
export function moistureAt(x: number, y: number, seed: number): number {
  return fbm(x / MOISTURE_SCALE_M, y / MOISTURE_SCALE_M, seed ^ 0x2b7e5d, 3);
}

/** Lift über der Grundwelle in Metern (Höhen-Kennzahl; Wasser = negativ). */
export function liftAt(x: number, y: number, seed: number): number {
  return terrainHeight(x, y, seed) - groundWave(x, y, seed);
}

function smooth01(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

// --- Zonen-Gewichte --------------------------------------------------------------

/**
 * Biom-Gewichte [moor, heide, stein] an Weltposition, Summe = 1.
 * Weiche Übergänge per smoothstep — Splat im Vertex mischt daraus die Zonenfarben.
 */
export function biomeWeights(x: number, y: number, seed: number, out?: Float32Array): Float32Array {
  const w = out ?? new Float32Array(BIOME_COUNT);

  // Moor↔Heide über die Feuchte.
  const m = moistureAt(x, y, seed);
  const moorShare = smooth01((m - MOISTURE_SPLIT) / MOISTURE_BLEND);

  // Stein über den Höhen-Lift (Fels-Plateaus und -nähe).
  const stoneShare = smooth01((liftAt(x, y, seed) - STONE_LIFT_M) / STONE_BLEND_M) * STONE_WEIGHT_MAX;

  const free = 1 - stoneShare;
  w[0] = free * moorShare;
  w[1] = free * (1 - moorShare);
  w[2] = stoneShare;
  return w;
}

/** Dominante Zone (Index des größten Gewichts) — für Tests/Belege. */
export function dominantBiome(x: number, y: number, seed: number): number {
  const w = biomeWeights(x, y, seed);
  let best = 0;
  for (let i = 1; i < BIOME_COUNT; i++) if (w[i] > w[best]) best = i;
  return best;
}

/** Sprechende Namen der Zonen (Reihenfolge = Gewicht/Index-Reihenfolge). */
export const BIOME_NAMES = ["moor", "heide", "stein"] as const;
