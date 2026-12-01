/**
 * Cluster-Placement mit Randverdichtung (Lane m11-look-lichtung-komposition, K2).
 *
 * Vorbild: die Set-Dressing-Regel aus `~/games/.lookdev/lookdev.js` (Zeilen
 * ~425–445): Vegetation wächst in Clustern groß → mittel → klein, NIE auf dem
 * Pfad, in der Lichtung nur spärlich, und verdichtet sich als Rahmen zum
 * Lichtungsrand. Vorher streute das worldgen gleichmäßig über das ganze Feld
 * (Befund K0: grüne Karten gleichverteilt, kein Randrahmen).
 *
 * SSOT: Das Dichtefeld ist eine reine Funktion von (Weltposition, Seed) und dem
 * Kompositions-Feld (`src/worldgen/clearing.ts`). Konsument ist
 * `src/worldgen/props.ts` (Streu-Pfad `placePropsForChunk`), das damit die
 * Trefferwahrscheinlichkeit je Gitterzelle moduliert.
 *
 * Determinismus: nur `fbm`/`hash` aus `src/worldgen/noise.ts` — gleicher Seed →
 * bitgleiches Dichtefeld (Test: tests/m11-look-lichtung.test.ts).
 */

import type { CompositionField } from "./clearing";
import { fbm } from "./noise";

/** Große Cluster (Baum-/Buschgruppen) — Wellenlänge in Metern. */
export const CLUSTER_BIG_M = 22;
/** Mittlere Cluster (Büsche, Steingruppen). */
export const CLUSTER_MED_M = 9;
/** Kleine Cluster (Grasbüschel, Kiesel). */
export const CLUSTER_SMALL_M = 3.5;

/** Grunddichte außerhalb von Clustern (spärliche Einzelstücke). */
export const DENSITY_BASE = 0.18;
/** Zusatzdichte in einem Cluster-Kern. */
export const DENSITY_CLUSTER = 1.35;
/** Randrahmen-Aufschlag am Lichtungs-/Pfadrand (Verdichtung). */
export const DENSITY_RIM = 1.8;
/** Dichte im Inneren einer Lichtung (Trampelzone, fast kahl). */
export const DENSITY_CLEARING = 0.08;
/** Dichte auf der Pfadspur (kein Bewuchs). */
export const DENSITY_PATH = 0.06;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function smoothstep(e0: number, e1: number, x: number): number {
  if (e0 === e1) return x < e0 ? 0 : 1;
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Cluster-Rauschen 0..1: groß + mittel + klein (Gewicht 0,55/0,30/0,15). */
export function clusterNoise(x: number, z: number, seed: number): number {
  return (
    0.55 * fbm(x / CLUSTER_BIG_M, z / CLUSTER_BIG_M, seed ^ 0xc1057e, 2) +
    0.3 * fbm(x / CLUSTER_MED_M, z / CLUSTER_MED_M, seed ^ 0xc10aed, 2) +
    0.15 * fbm(x / CLUSTER_SMALL_M, z / CLUSTER_SMALL_M, seed ^ 0xc15a11, 2)
  );
}

/** Größenklasse des Clusters an einer Stelle (groß/mittel/klein). */
export type ClusterSizeClass = "big" | "medium" | "small";

/**
 * Welche Oktave dominiert hier? Nur für Doku/Beleg (Rezept-Wahl) — die Dichte
 * selbst ist die Summe aller drei Oktaven, damit die Übergänge weich bleiben.
 */
export function clusterSizeAt(x: number, z: number, seed: number): ClusterSizeClass {
  const big = fbm(x / CLUSTER_BIG_M, z / CLUSTER_BIG_M, seed ^ 0xc1057e, 2);
  const med = fbm(x / CLUSTER_MED_M, z / CLUSTER_MED_M, seed ^ 0xc10aed, 2);
  const small = fbm(x / CLUSTER_SMALL_M, z / CLUSTER_SMALL_M, seed ^ 0xc15a11, 2);
  if (big >= med && big >= small) return "big";
  return med >= small ? "medium" : "small";
}

/**
 * Platzierungsdichte 0..2 an Weltposition.
 *   0,06 auf der Pfadspur · 0,08 im Lichtungskern · bis 1,53 im Cluster-Kern ·
 *   +1,8 im Randrahmen (Randverdichtung). `Math.random` gibt es hier nicht.
 */
export function placementSeedDensity(
  x: number,
  z: number,
  field: CompositionField,
  seed: number,
): number {
  const cd = field.clearingDistance(x, z);
  const pd = field.pathDistance(x, z);
  if (pd < 0.2) return DENSITY_PATH;
  if (cd < -0.5) return DENSITY_CLEARING;
  const mask = smoothstep(0.42, 0.72, clusterNoise(x, z, seed));
  let d = DENSITY_BASE + DENSITY_CLUSTER * mask;
  d += DENSITY_RIM * field.rim(x, z);
  if (cd < 0.5) d *= 0.3; // innerer Lichtungsrand dünnt aus
  if (pd < 1.2) d *= 0.35; // Pfadschulter bleibt lesbar
  return d > 2 ? 2 : d;
}

/** Wie `placementSeedDensity`, Seed aus dem Kompositions-Feld (SSOT). */
export function placementDensity(x: number, z: number, field: CompositionField): number {
  return placementSeedDensity(x, z, field, field.seed);
}
