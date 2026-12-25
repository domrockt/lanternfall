/**
 * M11-S1 (Karte m11-split-units K1): EINZIGE Umrechnungsstelle v1-Pixel ↔ Meter.
 *
 * Leitfaden §5.1/§6.1: Die v2-Welt rechnet in Metern (1 Einheit = 1 m);
 * v1-Pixel werden mit `m = px / 32` umgerechnet (32 Texel pro Meter).
 *
 * Regeln:
 * - Daten in `src/data` (und der gesamte v1-Codepfad) bleiben in v1-Pixeln.
 * - JEDE Stelle, die Pixel in Meter (oder zurück) übersetzt, geht durch
 *   `pxToM`/`mToPx` — keine herumliegende `/ 32`- bzw. `* 32`-Arithmetik
 *   (Guard: grep „px / 32“ trifft nur diese Datei).
 * - 32 ist eine Zweierpotenz: skalieren-dividieren/multiplizieren ändert nur
 *   den Exponenten, nie die Mantisse — der Roundtrip px→m→px ist BIT-EXAKT.
 *   Deshalb kann die S1-Migration (SoA-Kern) px-Werte verlustfrei spiegeln,
 *   ohne das Determinismus-Tor (gleicher Seed → bitgleiche Lauf-Statistik)
 *   zu gefährden.
 */

/** Texel (v1-Pixel) pro Meter — Leitfaden §6.1. */
export const PX_PER_METER = 32;

/** v1-Pixel → Meter (`m = px / 32`). */
export function pxToM(px: number): number {
  return px / 32;
}

/** Meter → v1-Pixel (`px = m · 32`). */
export function mToPx(m: number): number {
  return m * 32;
}

/** Eine Strecke in Pixeln als Meter-Wert (nur andere Schreibweise für Leser). */
export interface Meters {
  readonly m: number;
}

/** Benannte Strecke: v1-Pixel → `{ m }` (Lesbarkeit an Konsumstellen). */
export function pxAsMeters(px: number): Meters {
  return { m: pxToM(px) };
}
