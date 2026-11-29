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
 *  - Schwellen + Glättung: harte Wasser-Schwelle an der Wasserlinie (WATER_LEVEL_M)
 *    plus geglätteter Wasser-Blend über ein Ufer-Band → W2 kann splaten statt zu schneiden.
 *  - Ufer-Distanz: vorzeichenbehaftete Distanz zur nächsten Uferzelle
 *    (> 0 an Land, < 0 im Wasser, Betrag in Metern, 3×3-Chamfer-Approximation) →
 *    W3 kann Nebel-/Wasserfarben uferabhängig wählen.
 */

import { terrainHeight, WATER_LEVEL_M } from "./terrain";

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

export interface WaterMaskOptions {
  /** Ursprung (Weltecke) in Metern. */
  originX: number;
  originY: number;
  /** Kante in Zellen (= Metern). */
  width: number;
  height: number;
  /** Welt-Seed; einzige Zufallsquelle (über terrainHeight). */
  seed: number;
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
  const n = width * height;

  // 1) Wasser-Schwelle: Zellmittelpunkt unter der Wasserlinie ⇒ Wasser.
  //    Sampling in Weltkoordinaten → chunkgrenzen-konsistent.
  const water = new Uint8Array(n);
  const waterBlend = new Float32Array(n);
  for (let y = 0; y < height; y++) {
    const wy = originY + y + 0.5;
    for (let x = 0; x < width; x++) {
      const wx = originX + x + 0.5;
      const h = heightAt(wx, wy);
      const i = y * width + x;
      if (h < WATER_LEVEL_M) water[i] = 1;
      // Glättung: 0 = trocken, 1 = tiefes Wasser, smoothstep über das Ufer-Band.
      const t = Math.min(1, Math.max(0, (WATER_LEVEL_M - h) / (2 * SHORE_BAND_M) + 0.5));
      waterBlend[i] = smooth01(t);
    }
  }

  // 2) Begehbar = Komplement des Wassers (Wasser blockiert; Fels/Klippen sind hier
  //    bewusst NICHT enthalten — das ist die reine Wasser-Maske für W2/W3).
  const walkable = new Uint8Array(n);
  for (let i = 0; i < n; i++) walkable[i] = water[i] ? 0 : 1;

  // 3) Ufer-Distanz: 3×3-Chamfer-Distanztransformation auf dem Ufer-Band
  //    (Zellen der Gegenklasse als Quelle), dann vorzeichenbehaftet.
  const shoreDistance = shoreDistanceField(water, width, height);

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
