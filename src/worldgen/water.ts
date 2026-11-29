/**
 * Wasser-/begehbar-Maske + Ufer-Distanz aus dem Höhenfeld (M11-world Vorbereitung,
 * Plan v2 W3-Vorbereitung — Anbindungspunkt für W2 Wasser-Splat und W3 Nebel-Farben).
 *
 * EIGENE, deterministische Ausgabe der Weltgenerierung — KEIN Renderer-Code:
 * importiert NIE three/phaser/src/render3d (Leitfaden §2/§13, Claim m11-proto-sight).
 *
 * Eigenschaften:
 *  - Reine Funktionen von (Weltkoordinaten, Seed) — kein Zustand, kein Zufall
 *    außer über den Seed (Sampling via terrainHeight aus src/worldgen/terrain.ts, nur gelesen).
 *  - Sampling in WELTkoordinaten (Zellmittelpunkte) → identisches Ergebnis, egal ob
 *    die Maske für ein Chunk-Feld oder ein verschobenes Fenster berechnet wird
 *    (Konsistenz an Chunk-Grenzen per Konstruktion, wie in noise.ts/terrain.ts).
 *  - Schwellen + Glättung: effektive Wasserlinie (WATER_LEVEL_M plus
 *    niederfrequenter, Seed-stabiler Uferlinien-Offset — organische Kante statt
 *    achsen-paralleler Zell-Schnitt) plus geglätteter Wasser-Blend über ein
 *    Ufer-Band → W2 kann splaten statt zu schneiden. Mit
 *    shoreVariationAmplitudeM = 0 ist das Verhalten bitidentisch zum reinen
 *    Höhen-Schwellwert (altes Verhalten, gepinnt im Test).
 *  - Ufer-Distanz: vorzeichenbehaftete Distanz zur nächsten Uferzelle
 *    (> 0 an Land, < 0 im Wasser, Betrag in Metern, 3×3-Chamfer-Approximation) →
 *    W3 kann Nebel-/Wasserfarben uferabhängig wählen.
 */

import { terrainHeight, WATER_LEVEL_M } from "./terrain";
import { valueNoise } from "./noise";

/** Zellgröße der Maske in Metern (1 Zelle = 1 m, konsistent zum Höhenraster). */
export const WATER_MASK_CELL_M = 1;
/** Halbe Breite des geglätteten Ufer-Bands in Metern (Schwellen + Glättung). */
export const SHORE_BAND_M = 0.5;
/**
 * Fester Sättigungswert der Ufer-Distanz in Metern, wenn keine Zelle der Gegenklasse
 * im Fenster liegt. Konstant (nicht fensterabhängig), damit die Maske für dasselbe
 * Weltfenster unabhängig von der anfragenden Fenstergröße bitidentisch ist.
 */
export const SHORE_DISTANCE_MAX_M = 128;

// --- Organische Uferlinien-Variation (Lane m11-worldgen-shore-variation) ------
//
// Der harte Schwellwert am 1-m-Zellraster quantisiert die Uferlinie (achsen-
// orientierte Kanten, lange gerade Segmente, Rechteck-Notches — Befund K1).
// Gegenmittel: die WASSERLINIE selbst wird niederfrequent und deterministisch
// verschoben (Seed-stabiles Value-Noise auf Weltkoordinaten, gleiche Mechanik
// wie terrainHeight). Das verschiebt die Kante um Bruchteile einer Zelle lokal
// organisch, ohne die Begehbarkeit großflächig zu verschieben (Diff bleibt im
// schmalen Uferstreifen, siehe Probe ~/games/.evidence/…/after-probe.json).

/**
 * Amplitude des Meander-Terms in Metern (Höhen-Äquivalent): die effektive
 * Wasserlinie weicht niederfrequent (SHORE_VARIATION_WAVELENGTH_M) von der festen
 * Wasserlinie ab. 0 reproduziert das alte, reine Höhen-Schwellwert-Verhalten
 * bitgenau (gepinnt in tests/worldgen-shore-variation.test.ts).
 */
export const SHORE_VARIATION_AMPLITUDE_M = 0.3;
/** Wellenlänge des Meander-Terms in Metern (niederfrequent, organisch). */
export const SHORE_VARIATION_WAVELENGTH_M = 14;
/**
 * Streifen in Metern um das Basis-Ufer (ALT-Verhalten), in dem die Variation
 * überhaupt Zellen verändern darf. Bindet jede Verschiebung der Begehbarkeit an
 * den schmalen Uferstreifen (K2: „ohne Begehbarkeit großflächig zu verschieben“).
 */
export const SHORE_VARIATION_BAND_M = 1.8;
/**
 * Höhen-Fenster in Metern um die Wasserlinie, in dem Uferzellen überhaupt
 * variieren dürfen. Hält steile Ufer (Klipp-Fuß) und synthetische Stufen-Ufer
 * (heightAt-Override in Tests) unangetastet — dort liegt die Höhe fern der
 * Wasserlinie, es gibt kein schwebendes Wasser.
 */
export const SHORE_VARIATION_HEIGHT_WINDOW_M = 0.45;
/**
 * Kurze Höhen-Welle in Metern (λ/2): glatte organische Textur der Uferlinie im
 * HÖHEN-Domain (konturglätt — keine 1-Zell-Ring-Artefakte, die eine
 * Distanz-Schwelle erzeugen würde, Messung search-probe.json).
 */
export const SHORE_VARIATION_SHORT_M = 0.18;
/**
 * Relative Variation des Ufer-Streifen-Radius (0 = konstant): verhindert, dass
 * die Kante in flachen Mooren parallel zum Basis-Ufer „anleimt“ (lange gerade
 * Bänder) — der Streifen-Radius variiert selbst niederfrequent (λ/2).
 */
export const SHORE_VARIATION_BAND_VAR = 0.35;

/**
 * Effektive Wasserlinie an Weltposition (x, y) in Metern: WATER_LEVEL_M plus
 * niederfrequenter, Seed-stabiler Meander-Offset (valueNoise, C1-stetig,
 * chunkgrenzen-konsistent, da in Weltkoordinaten gesampelt). Reine Funktion.
 * (Die kurze Wobble-Welle und die Steigungs-Übersetzung sitzen in
 * computeWaterMask — sie brauchen die lokale Höhen-Steigung.)
 */
export function effectiveWaterLevelAt(
  x: number,
  y: number,
  seed: number,
  amplitudeM: number = SHORE_VARIATION_AMPLITUDE_M,
): number {
  if (!(amplitudeM > 0)) return WATER_LEVEL_M;
  const meander = valueNoise(
    x / SHORE_VARIATION_WAVELENGTH_M,
    y / SHORE_VARIATION_WAVELENGTH_M,
    seed ^ 0x0cea4de,
  );
  return WATER_LEVEL_M + amplitudeM * (2 * meander - 1);
}

export interface WaterMaskOptions {
  /** Ursprung (Weltecke) in Metern. */
  originX: number;
  originY: number;
  /** Kante in Zellen (= Metern). */
  width: number;
  height: number;
  /** Welt-Seed; einzige Zufallsquelle (über terrainHeight + Uferlinien-Offset). */
  seed: number;
  /**
   * Amplitude der niederfrequenten Uferlinien-Variation in Metern
   * (Default: SHORE_VARIATION_AMPLITUDE_M). 0 = altes Verhalten (reiner
   * Höhen-Schwellwert, bitidentisch zur Maske vor der Uferlinien-Variation).
   */
  shoreVariationAmplitudeM?: number;
  /** Such-Knobs (Default: die SHORE_VARIATION_*-Konstanten) für die Parametersuche. */
  shortHeightM?: number;
  bandVar?: number;
  /**
   * Optionaler Höhen-Override (z. B. synthetische Ufer in Tests). Default: terrainHeight.
   * Muss eine reine Funktion von (x, y) sein, damit der Determinismus erhalten bleibt.
   */
  heightAt?: (x: number, y: number) => number;
}

export interface WaterMask {
  readonly originX: number;
  readonly originY: number;
  readonly width: number;
  readonly height: number;
  readonly seed: number;
  /** width×height, row-major (y·width + x): 1 = Wasser, sonst 0. */
  readonly water: Uint8Array;
  /** width×height, row-major: 1 = begehbar (kein Wasser). Komplement zu water. */
  readonly walkable: Uint8Array;
  /** width×height, row-major: geglätteter Wasseranteil [0..1] über das Ufer-Band. */
  readonly waterBlend: Float32Array;
  /**
   * width×height, row-major: vorzeichenbehaftete Ufer-Distanz in Metern.
   * > 0 an Land, < 0 im Wasser, 0 auf der Uferzelle selbst. Betrag = Distanz zur
   * nächsten Zelle der Gegenklasse (3×3-Chamfer); ohne Gegenklasse im Fenster:
   * ±(width + height) als deterministischer Sättigungswert.
   */
  readonly shoreDistance: Float32Array;
}

function smooth01(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Leitet die Wasser-/begehbar-Maske + Ufer-Distanz für ein rechteckiges Weltfenster ab.
 * Deterministisch: gleicher Seed + gleiches Fenster ⇒ byte-/bitidentische Arrays.
 */
export function computeWaterMask(opts: WaterMaskOptions): WaterMask {
  const { originX, originY, width, height, seed } = opts;
  const heightAt = opts.heightAt ?? ((x: number, y: number) => terrainHeight(x, y, seed));
  const amplitudeM = opts.shoreVariationAmplitudeM ?? SHORE_VARIATION_AMPLITUDE_M;
  const shortHeightM = opts.shortHeightM ?? SHORE_VARIATION_SHORT_M;
  const bandVar = opts.bandVar ?? SHORE_VARIATION_BAND_VAR;
  const n = width * height;

  // 1) Basis-Schwelle (altes Verhalten): Zellmittelpunkt unter WATER_LEVEL_M ⇒
  //    Basis-Wasser. Sampling in Weltkoordinaten → chunkgrenzen-konsistent.
  const baseWater = new Uint8Array(n);
  const hField = new Float32Array(n);
  for (let y = 0; y < height; y++) {
    const wy = originY + y + 0.5;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const h = heightAt(originX + x + 0.5, wy);
      hField[i] = h;
      if (h < WATER_LEVEL_M) baseWater[i] = 1;
    }
  }

  // 2) Organische Uferlinien-Variation (Lane m11-worldgen-shore-variation):
  //    Entscheidung im HÖHEN-Domain (h < effektive Wasserlinie) — die Kontour
  //    bleibt damit glatt (keine 1-Zell-Ring-Artefakte einer Distanz-Schwelle,
  //    Messung siehe search-probe.json). Verschiebung = Meander (λ14) + kurze
  //    Höhen-Welle (λ/2); flips nur im Ufer-Streifen, dessen Radius selbst
  //    niederfrequent variiert (gegen paralleles „Anleimen“ in flachen Mooren)
  //    und nur im Höhen-Fenster um die Wasserlinie (steile Ufer/Klipp-Fuß und
  //    synthetische Stufen bleiben unangetastet). Begehbarkeit ändert sich NUR
  //    im schmalen Uferstreifen. amplitudeM = 0 ⇒ bitidentisch zum alten Verhalten.
  const water = new Uint8Array(n);
  if (amplitudeM > 0) {
    const baseShore = shoreDistanceField(baseWater, width, height);
    const noiseSeed = seed ^ 0x1dea507;
    for (let y = 0; y < height; y++) {
      const wy = originY + y + 0.5;
      for (let x = 0; x < width; x++) {
        const wx = originX + x + 0.5;
        const i = y * width + x;
        let w = baseWater[i];
        // Streifen-Radius variiert niederfrequent (λ/2, Seed-stabil).
        const bandNoise = valueNoise(
          wx / (SHORE_VARIATION_WAVELENGTH_M / 2),
          wy / (SHORE_VARIATION_WAVELENGTH_M / 2),
          Math.imul(noiseSeed, 0x9e3779b1) | 1,
        );
        const bandMax =
          SHORE_VARIATION_BAND_M * (1 - bandVar + 2 * bandVar * bandNoise);
        const h = hField[i];
        if (
          Math.abs(baseShore[i]) <= bandMax &&
          Math.abs(h - WATER_LEVEL_M) <= SHORE_VARIATION_HEIGHT_WINDOW_M
        ) {
          // Effektive Wasserlinie: Meander (λ14) + kurze Höhen-Welle (λ/DIV).
          let level = effectiveWaterLevelAt(wx, wy, seed, amplitudeM);
          if (shortHeightM !== 0) {
            const sh = valueNoise(
              wx / (SHORE_VARIATION_WAVELENGTH_M / 2),
              wy / (SHORE_VARIATION_WAVELENGTH_M / 2),
              Math.imul(noiseSeed, 0x85ebca6b) | 1,
            );
            level += shortHeightM * (2 * sh - 1);
          }
          const want = h < level ? 1 : 0;
          if (want !== w) w = want;
        }
        water[i] = w;
      }
    }
  } else {
    water.set(baseWater);
  }

  // 3) Begehbar = Komplement des Wassers (Wasser blockiert; Fels/Klippen sind hier
  //    bewusst NICHT enthalten — das ist die reine Wasser-Maske für W2/W3).
  const walkable = new Uint8Array(n);
  for (let i = 0; i < n; i++) walkable[i] = water[i] ? 0 : 1;

  // 4) Ufer-Distanz: 3×3-Chamfer-Distanztransformation auf der FINALEN Uferlinie
  //    (Zellen der Gegenklasse als Quelle), dann vorzeichenbehaftet.
  const shoreDistance = shoreDistanceField(water, width, height);

  // 5) Glättung über das Ufer-Band — distanzbasiert statt höhenbasiert: 0 = trocken,
  //    1 = tiefes Wasser, 0.5 exakt an der (variierenden) Uferlinie. Das Band ist
  //    damit in METERN konstant breit (2·SHORE_BAND_M um die finale Uferlinie) und
  //    folgt der organischen Kante — das Uferband liest sich im Nahbild schmal
  //    statt flächig (Restlücke 2 der water-zielbild-Lane).
  const waterBlend = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = 0.5 - shoreDistance[i] / (2 * SHORE_BAND_M);
    waterBlend[i] = smooth01(Math.min(1, Math.max(0, t)));
  }

  return { originX, originY, width, height, seed, water, walkable, waterBlend, shoreDistance };
}

/**
 * Vorzeichenbehaftete Chamfer-Distanz zur nächsten Zelle der Gegenklasse.
 * Zwei deterministische Durchläufe (vorwärts + rückwärts), Gewichte 1 / √2.
 */
function shoreDistanceField(water: Uint8Array, width: number, height: number): Float32Array {
  const INF = SHORE_DISTANCE_MAX_M;
  const d = new Float32Array(width * height);
  const diag = Math.SQRT2;

  // Initialisieren: 0 auf Uferzellen (Nachbar der Gegenklasse), sonst Sättigungswert.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!isShore(water, width, height, x, y)) d[i] = INF;
    }
  }

  // Vorwärtslauf (oben, links oben, links, rechts oben).
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (d[i] === 0) continue;
      let v = d[i];
      if (y > 0) v = Math.min(v, d[i - width] + 1);
      if (y > 0 && x > 0) v = Math.min(v, d[i - width - 1] + diag);
      if (x > 0) v = Math.min(v, d[i - 1] + 1);
      if (y > 0 && x < width - 1) v = Math.min(v, d[i - width + 1] + diag);
      d[i] = v;
    }
  }

  // Rückwärtslauf (unten, rechts unten, rechts, links unten).
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      if (d[i] === 0) continue;
      let v = d[i];
      if (y < height - 1) v = Math.min(v, d[i + width] + 1);
      if (y < height - 1 && x < width - 1) v = Math.min(v, d[i + width + 1] + diag);
      if (x < width - 1) v = Math.min(v, d[i + 1] + 1);
      if (y < height - 1 && x > 0) v = Math.min(v, d[i + width - 1] + diag);
      d[i] = v;
    }
  }

  // Vorzeichen: Wasser negativ, Land positiv (Betrag bleibt die Distanz).
  // 0 bleibt +0 (kein -0), damit Byte-Vergleiche und Object.is stabil sind.
  for (let i = 0; i < d.length; i++) if (water[i] && d[i] !== 0) d[i] = -d[i];
  return d;
}

/** Uferzelle = hat mind. einen 4-Nachbarn der Gegenklasse (Wasser ↔ Land). */
function isShore(water: Uint8Array, width: number, height: number, x: number, y: number): boolean {
  const w = water[y * width + x];
  if (x > 0 && water[y * width + x - 1] !== w) return true;
  if (x < width - 1 && water[y * width + x + 1] !== w) return true;
  if (y > 0 && water[(y - 1) * width + x] !== w) return true;
  if (y < height - 1 && water[(y + 1) * width + x] !== w) return true;
  return false;
}

/**
 * Bequeme Variante: Maske für ein Chunk-Feld (z. B. 3×3 Chunks à 32 m).
 * Identisches Ergebnis wie computeWaterMask über das gleiche Weltfenster —
 * die Chunk-Aufteilung ist nur syntaktischer Zucker.
 */
export function computeWaterMaskForChunks(
  minCx: number,
  minCy: number,
  chunksX: number,
  chunksY: number,
  seed: number,
): WaterMask {
  return computeWaterMask({
    originX: minCx * 32,
    originY: minCy * 32,
    width: chunksX * 32,
    height: chunksY * 32,
    seed,
  });
}
