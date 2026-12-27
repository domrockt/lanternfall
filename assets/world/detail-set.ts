/**
 * Detail-Streuungs-Rezept (K1 Boden, Leitfaden §7.2: kleine Deko ohne Schatten).
 *
 * Grasbüschel, Kiesel und Laub als instanzierte Sprites — bewusst KEIN
 * PropSet (keine Dreiecksbudget-/Schattenregeln, Sprites statt Meshes).
 * Deterministische Platzierung im gleichen Jitter-Gitter-Stil wie props.ts:
 * gleicher Seed + gleiche Maske → identische Liste.
 */

import { CHUNK_SIZE, GRID, type ChunkTerrain, CELL_WALKABLE } from "../../src/worldgen/terrain";

// Sprite-Indizes (Atlas: src/worldgen/preview/textures.ts).
export const DETAIL_TUFT = 0;
export const DETAIL_PEBBLE = 1;
export const DETAIL_LEAF = 2;
export const DETAIL_REED = 3;
// 4 = SPRITE_GLOW (additiv reserviert). K2 (m11-render3d-ground-detail):
export const DETAIL_CLOD = 5; // Lehmklumpen
export const DETAIL_MUSHLIGHT = 6; // Pilzlicht
export const DETAIL_BONE = 7; // Knochen-Rest
// Boden-Decals (m11-world-boden-detail K2, alle flach):
export const DETAIL_CRACK = 8; // Torfriss
export const DETAIL_PUDDLE = 9; // nasse Pfütze mit Mondglanz
export const DETAIL_TRITTE = 10; // Fußspuren
export const DETAIL_RINNE = 11; // Wasser-Rinne
export const DETAIL_MOSS_ISLE = 12; // Moos-Insel mit Rand
export const DETAIL_MOSS_FLECK = 13; // kleiner Moos-Fleck
export const DETAIL_ROOT = 14; // freiliegende Wurzel

export interface DetailRecipe {
  id: string;
  /** Sprite-Index im Atlas. */
  sprite: number;
  /**
   * Breite × Höhe in Metern bei scale = 1. WICHTIG: flache Decals rendert der
   * Shader als QUADRAT Breite × Breite (`details.ts` Flat-Zweig nutzt nur
   * iPos.w); `sizeM[1]` wirkt nur bei aufrechten Billboards (tuft/mushlight).
   * Werte in 1/32-m-Schritten (Texel-Grid bei 32 Texel/m).
   */
  sizeM: [number, number];
  /** Ø Instanzen pro 32×32-m-Chunk. */
  densityPerChunk: number;
  scaleJitter: [number, number];
  /** Aufrecht (Kamera-Billboard) oder flach auf dem Boden. */
  upright: boolean;
  /**
   * Flatness-Gate (m11-world-boden-detail K2, nur flache Groß-Decals): max.
   * zulässige Höhendifferenz (m) über dem Decal-Fußabdruck (nearest 1-m-
   * Höhenraster). Große flache Quads stehen nur EINEN Höhenwert — auf Wellen/
   * Hängern clippen die Ränder in den Boden. Ohne Feld: kein Gate (altes
   * Verhalten, kleine Decals unangetastet).
   */
  maxSlopeM?: number;
  /**
   * Kantenlänge (m) der Cluster-Maske für DIESE Art (m11-render3d-boden-
   * stempel-dichte K1). Ohne Feld: bisheriges Verhalten (≈ 3× Jitter-Zelle,
   * auf 2…8 m begrenzt). Klein = feine Flecken, groß = breite Zonen.
   */
  clusterCellM?: number;
  /**
   * Anteil der Cluster-Maske an der Akzeptanz (K1): 0 = neutral/aus (jede
   * Gitterzelle gleich wahrscheinlich), 1 = volle Maske (kahle Stellen +
   * Dichte-Spitzen, heutiges Verhalten), dazwischen gedämpft.
   * Ohne Feld: 1 → bestehende Platzierung bleibt bitgleich.
   */
  clusterWeight?: number;
  /**
   * Eigenes Salz für das Cluster-Feld (K1): Arten mit eigenem Salz clustern in
   * getrennten Flecken (Moos-Inseln gruppieren sich, statt überall zu liegen).
   * Ohne Feld: gemeinsames Feld "moor-cluster-field" (echte kahle Flecken über
   * alle Arten, art-director R3).
   */
  clusterSalt?: string;
}

export interface DetailSet {
  id: string;
  label: string;
  details: DetailRecipe[];
}

/** Moor-Deko: dichte Grasbüschel, Kieselstreue, verwehtes Laub.
 *
 * K2 (m11-render3d-boden-stempel-dichte): Dichte-Tabelle neu — der flache
 * Decal-Teppich war ~1,2 Stempel/m² (11 077 flache Instanzen auf 128×128 m,
 * 22 % Kahle Cluster-Zellen blieben unsichtbar). Neu: Masse (tuft/pebble/leaf/
 * clod/bone/moss_fleck/tritte) deutlich runter, strukturgebende Makro-Arten
 * (crack/root/rinne/moss_isle/puddle) halten oder steigen leicht und bekommen
 * ein EIGENES Cluster-Feld (gruppierte Risse/Wurzeln/Inseln statt Fläche).
 * Zahlen: scripts/m11-boden-stempel-dichte-tune.mjs (Suchlauf, 14 Iterationen).
 */
export const MOOR_DETAILS: DetailSet = {
  id: "moor-details",
  label: "Moor-Detail-Streuung (Büschel, Kiesel, Laub)",
  details: [
    {
      // K2/K3: Dichte 420 → 183, Breite 0,55 → 0,4375 m (aufrechter Billboard:
      // auch sizeM[1] 0,4 → 0,34). Büschel war mit 3 927 Instanzen (0,43/m²)
      // die zweite Teppich-Quelle; 1 724 lesen als Grasflecken, nicht Raster.
      id: "detail_tuft",
      sprite: DETAIL_TUFT,
      sizeM: [0.4375, 0.34],
      densityPerChunk: 183,
      scaleJitter: [0.6, 1.3],
      upright: true,
    },
    {
      // K2: Dichte 260 → 77 (2 412 → 696 Instanzen). Kiesel bleiben Streuung.
      // K353: helle Sprenkel seltener, groesser und unregelmaessiger.
      // K359: 38 -> 60, weil der bestehende Nahband-Vertrag >=45 Kiesel im
      // 20-m-Radius sonst reisst (38 ergab 29); noch 22 % unter 77.
      id: "detail_pebble",
      sprite: DETAIL_PEBBLE,
      sizeM: [0.34, 0.20],
      densityPerChunk: 60,
      scaleJitter: [0.55, 1.5],
      upright: false,
    },
    {
      // K353: Laub/Samen seltener, groesser. K359: 23 -> 33 (Nahband-Vertrag
      // >=25 im 20-m-Radius; 23 ergab 18), noch 28 % unter 46.
      id: "detail_leaf",
      sprite: DETAIL_LEAF,
      sizeM: [0.24, 0.24],
      densityPerChunk: 46,
      scaleJitter: [0.6, 1.45],
      upright: false,
    },
    // --- K2 (m11-render3d-ground-detail): Boden-Struktur im Nahbereich -------
    {
      // Lehmklumpen: dunkle Erd-Brocken, Hebel gegen die flächige Moorfläche.
      // R3 (art-director): 0.55 m + Dichte 200 — flache Sprites verkürzen stark,
      // kleiner/ dunkler gehen sie im Tagesgrün unter (Fokus-Shot-Beweis).
      // K2/K3 (stempel-dichte): Dichte 200 → 45 (1 790 → 408), Breite 0,55 →
      // 0,6875 m; Klumpen bleiben einzelne Brocken statt Flächenfüller.
      id: "detail_clod",
      sprite: DETAIL_CLOD,
      sizeM: [0.6875, 0.34],
      densityPerChunk: 45,
      scaleJitter: [0.6, 1.5],
      upright: false,
    },
    {
      // K387: dunkle Pilzgruppe (3-7 Huete, Stiele sichtbar) statt tuerkiser
      // Leuchtscheibe; groesser lesbar bei 50 Grad / 17 m, Dichte unveraendert.
      id: "detail_mushlight",
      sprite: DETAIL_MUSHLIGHT,
      sizeM: [1.15, 0.78],
      densityPerChunk: 22,
      scaleJitter: [0.7, 1.3],
      upright: true,
    },
    {
      // Knochen-Reste: Moor-Gerüst-Funde, flach. R3 (art-director): Dichte
      // 48 → 110 — 198 auf 96×96 m sind zu dünn für ein 640×360-Frustum.
      // K2/K3: Dichte 110 → 40 (1 060 → 329), Breite 0,5 → 0,59375 m — Funde
      // bleiben Einzelstücke; nach R3 waren sie als Flächenfüller zu dicht.
      id: "detail_bone",
      sprite: DETAIL_BONE,
      sizeM: [0.59375, 0.16],
      densityPerChunk: 40,
      scaleJitter: [0.7, 1.3],
      upright: false,
    },
    // --- K2 (m11-world-boden-detail): Boden-Decals gegen die einfarbige Fläche
    {
      // Torfriss: verzweigte Dunkellinie, austrocknender Torf (ZIELBILD).
      // K2/K3: Dichte 170 → 281 (1 177 → 1 358), Breite 1,7 → 2,375 m + EIGENES
      // 6-m-Cluster-Feld: Risse laufen in Feldern statt als Raster.
      id: "detail_crack",
      sprite: DETAIL_CRACK,
      sizeM: [2.375, 0.6],
      densityPerChunk: 281,
      scaleJitter: [0.8, 1.25],
      upright: false,
      maxSlopeM: 0.035,
      clusterCellM: 6,
      clusterSalt: "stempel-crack",
    },
    {
      // Nasse Pfütze: schlammiger Nass-Fleck mit kühlem Mondglanz-Streich.
      // K2/K3: Dichte 60 → 62 (487 → 541), Breite 1,1 → 1,5 m + eigenes 6-m-Feld.
      id: "detail_puddle",
      sprite: DETAIL_PUDDLE,
      sizeM: [1.5, 0.8],
      densityPerChunk: 62,
      scaleJitter: [0.85, 1.25],
      upright: false,
      maxSlopeM: 0.04,
      clusterCellM: 6,
      clusterSalt: "stempel-puddle",
    },
    {
      // Fußspuren: 4 Tritt-Ovale in Folge (Pfad im Schlamm).
      // K2/K3: Dichte 130 → 74 (1 145 → 618), Breite 1,0 → 1,375 m — Weg-Marken.
      id: "detail_tritte",
      sprite: DETAIL_TRITTE,
      sizeM: [1.375, 0.4],
      densityPerChunk: 74,
      scaleJitter: [0.8, 1.2],
      upright: false,
    },
    {
      // Wasser-Rinne: geschwungene Lehmfahne (abfließendes Wasser).
      // K2/K3: Dichte 90 → 114 (617 → 717), Breite 1,8 → 2,625 m + eigenes
      // 8-m-Cluster-Feld: Rinnen bilden Abfluss-Züge statt Einzelfahnen.
      id: "detail_rinne",
      sprite: DETAIL_RINNE,
      sizeM: [2.625, 0.5],
      densityPerChunk: 114,
      scaleJitter: [0.8, 1.25],
      upright: false,
      maxSlopeM: 0.045,
      clusterCellM: 8,
      clusterSalt: "stempel-rinne",
    },
    {
      // Moos-Insel: Polster mit dunklem Rand — Makro-Layer (K3), gedecktes
      // Moosgrün aus der SCHILF_RAMP-Familie, kein Leuchtkern. Größe 1.6 m
      // (R1-Sichtprüfung: 2,2 m las als „grüner Teppich").
      // K2/K3: Dichte 50 → 42 (315 → 386), Breite 1,6 → 1,8125 m + eigenes
      // 5-m-Cluster-Feld: Inseln gruppieren sich (max 1,8125 × 1,15 ≈ 2,08 m).
      id: "detail_moss_isle",
      sprite: DETAIL_MOSS_ISLE,
      sizeM: [1.8125, 1.4],
      densityPerChunk: 42,
      scaleJitter: [0.85, 1.15],
      upright: false,
      maxSlopeM: 0.06,
      clusterCellM: 5,
      clusterSalt: "stempel-moss-isle",
    },
    {
      // Moos-Fleck: kleiner Kern-Layer, füllt die Ränder der Inseln aus.
      // K2/K3: Dichte 180 → 59 (1 662 → 502), Breite 0,8 → 0,84375 m — der Fleck
      // war die dritte Teppich-Quelle (0,18/m²); als Rand-Füllung reicht ein Drittel.
      id: "detail_moss_fleck",
      sprite: DETAIL_MOSS_FLECK,
      sizeM: [0.84375, 0.7],
      densityPerChunk: 59,
      scaleJitter: [0.75, 1.25],
      upright: false,
    },
    {
      // Freiliegende Wurzel: dunkle Schwunglinie mit Seitenwurzeln.
      // K2/K3: Dichte 100 → 131 (856 → 1 045), Breite 1,3 → 2,0 m + eigenes
      // 7-m-Cluster-Feld: Wurzeln laufen in Bündeln (Baum-Standorte).
      id: "detail_root",
      sprite: DETAIL_ROOT,
      sizeM: [2.0, 0.4],
      densityPerChunk: 131,
      scaleJitter: [0.8, 1.25],
      upright: false,
      maxSlopeM: 0.04,
      clusterCellM: 7,
      clusterSalt: "stempel-root",
    },
  ],
};

// --- Farb-Rampe Büschel/Schilf (Lane m11-worldgen-schilf-farbe, Grafik-Todo
// 1.3 "Büschel da, Farbe zu hellgrün") -----------------------------------------
// Vorher-Messung (#21311, (interner Beleg)): das
// Büschel-Sprite ist zu 55.2 % hellgrün (hue 80–160°, val ≥ 0.5), Mittelton
// hue 90.9° / val 0.49 — Ursache ist die Sprite-Farbe im Atlas (paintTuft,
// src/worldgen/preview/textures.ts Z. 251, ~25 % marshLight 0x6f9b58).
// Diese Rampe definiert den Zielton OLIV/BRAUN aus der Moor-Palette; sie wird
// je INSTANS aufgelöst (kleine Variation, kein Layer-Tint) und ersetzt im
// Verbraucher (Atlas-Maler bzw. Shader) die gleichförmige hellgrüne Halmfarbe.
export const SCHILF_RAMP: ReadonlyArray<{ hex: number; weight: number }> = [
  { hex: 0x3d5a38, weight: 0.38 }, // PAL[30] marsh — Hauptton (Moor-Oliv)
  { hex: 0x22382a, weight: 0.22 }, // PAL[29] mossDark — dunkles Moosgrün
  { hex: 0x7a331a, weight: 0.22 }, // PAL[16] emberBrown — brauner Trocken-Anteil
  { hex: 0x16261e, weight: 0.18 }, // PAL[28] mossNight — dunkle Basis/Schatten
];

/** Nur diese Rezepte werden getönt (KEINE Einfärbung des ganzen Details-Layers). */
export const SCHILF_TINT_RECIPES: ReadonlyArray<string> = ["detail_tuft", "detail_reed"];

/** Salz für die Instanz-Auswahl (feste Konstante → deterministisch je Seed). */
export const SCHILF_TINT_SALT = 0x51cf;

/** Kumulierte Gewichte → [0,1)-Schwellen (aufsummiert in Rampen-Reihenfolge). */
const SCHILF_RAMP_CDF: number[] = (() => {
  const cdf: number[] = [];
  let acc = 0;
  for (const e of SCHILF_RAMP) {
    acc += e.weight;
    cdf.push(acc);
  }
  return cdf;
})();

/** Mittelton der Rampe (gewichtet) — für Probe/Test-Pin (oliv/braun-Band). */
export function schilfRampMeanRgb(): [number, number, number] {
  let r = 0, g = 0, b = 0;
  for (const e of SCHILF_RAMP) {
    r += ((e.hex >> 16) & 255) * e.weight;
    g += ((e.hex >> 8) & 255) * e.weight;
    b += (e.hex & 255) * e.weight;
  }
  return [Math.round(r), Math.round(g), Math.round(b)];
}

/** Instanz-Quantisierung: 8 Zellen pro Meter (Instanz ≈ Büschelgröße 0.55 m). */
const SCHILF_TINT_CELLS_PER_M = 8;

/**
 * Tönung eines Detail-Instanz-Pixels aus der oliv/braun-Rampe — rein
 * berechenbar: gleicher (Rezept, Position, Seed) ⇒ gleicher Ton. Instanzen
 * derselben Stelle bekommen denselben Ton, Nachbarn variieren (kleine
 * Variation je Instanz, kein Layer-Tint). Rezepte außerhalb
 * SCHILF_TINT_RECIPES (Kiesel, Laub, Klumpen …) bleiben unbehandelt → 0.
 */
export function schilfTintFor(recipeId: string, x: number, y: number, seed: number): number {
  if (!SCHILF_TINT_RECIPES.includes(recipeId)) return 0;
  const u = hash3(
    Math.floor(x * SCHILF_TINT_CELLS_PER_M) | 0,
    Math.floor(y * SCHILF_TINT_CELLS_PER_M) | 0,
    (seed ^ SCHILF_TINT_SALT) | 0,
  );
  for (let i = 0; i < SCHILF_RAMP.length; i++) {
    if (u < SCHILF_RAMP_CDF[i]) return SCHILF_RAMP[i].hex;
  }
  return SCHILF_RAMP[SCHILF_RAMP.length - 1].hex;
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

/**
 * Größte Höhendifferenz (m) im Quadrat [wx±half, wy±half] über dem nearest
 * 1-m-Höhenraster des Chunks (außen geclamped — konservativ an Chunk-Kanten).
 * K2-Gate: flache Groß-Decals (Pfütze, Moos-Insel …) stehen nur EINEN Höhenwert;
 * überschreitet die lokale Slope das Rezept-maxSlopeM, clippen die Ränder.
 * Rein berechenbar aus dem Chunk → deterministisch.
 */
export function footprintSlopeM(chunk: ChunkTerrain, wx: number, wy: number, halfM: number): number {
  const gx = (x: number): number => Math.min(CHUNK_SIZE, Math.max(0, Math.round(x) - chunk.cx * CHUNK_SIZE));
  const gy = (y: number): number => Math.min(CHUNK_SIZE, Math.max(0, Math.round(y) - chunk.cy * CHUNK_SIZE));
  const x0 = gx(wx - halfM);
  const x1 = gx(wx + halfM);
  const y0 = gy(wy - halfM);
  const y1 = gy(wy + halfM);
  let lo = Infinity;
  let hi = -Infinity;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const h = chunk.heights[y * GRID + x];
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
  }
  return hi - lo;
}

/**
 * Cluster-Feldwert einer Zelle aus dem Hash u ∈ [0,1): 22 % kahl (0), sonst
 * 0,35…~3 (auf 1 gekappt). EINZIGE Quelle der Feldformel — auch die
 * vorgewärmte Tabelle in `placeDetailsForChunk` nutzt sie (keine Formel-Drift).
 */
export function clusterFieldValue(u: number): number {
  return Math.min(1, u < 0.22 ? 0 : 0.35 + 2.7 * ((u - 0.22) / 0.78));
}

/** Rezept-Gewicht auf [0,1] begrenzen; NaN/Infinity → 1 (Default-Verhalten). */
function clampClusterWeight(w: number | undefined): number {
  const v = w ?? 1;
  if (!Number.isFinite(v)) return 1;
  return Math.min(1, Math.max(0, v));
}

/** Cluster-Zellgröße validieren; 0/negativ/NaN → Default aus der Gitterzelle. */
function validClusterCell(m: number | undefined, fallback: number): number {
  if (m === undefined) return fallback;
  if (!Number.isFinite(m) || m < 1) return fallback;
  return Math.min(CHUNK_SIZE, m);
}

/**
 * Cluster-Gewicht einer Gitterzelle ([0…1]) — reine Funktion aus Seed, Zelle
 * und Rezept-Parametern (K1, m11-render3d-boden-stempel-dichte).
 *
 * Feld: 22 % kahle Zellen (0), sonst 0,35…~3 (auf 1 gekappt). `clusterWeight`
 * mischt das Feld gegen neutral: 0 → exakt 1 (keine Maske, jede Zelle gleich),
 * 1 → heutiges Verhalten. Werte außerhalb [0,1] und NaN werden geklemmt bzw.
 * als 1 behandelt (kein negatives `p`, kein NaN). Gleicher (Seed, Salz, Zelle,
 * Gewicht) ⇒ gleicher Wert — deterministisch, keine Zeit-/Frame-Abhängigkeit.
 */
export function detailClusterWeight(
  seed: number,
  ci: number,
  cj: number,
  clusterWeight = 1,
  clusterSalt = "moor-cluster-field",
): number {
  const cw = clampClusterWeight(clusterWeight);
  if (cw <= 0) return 1;
  const seedC = (seed ^ Math.imul(hashStr(clusterSalt), 0x9e3779b1)) | 0;
  const u = hash3(ci * 3 + 1, cj * 5 + 2, seedC);
  return 1 - cw + cw * clusterFieldValue(u);
}

/**
 * Deterministische Detail-Platzierung für einen Chunk (jittertes Gitter je Typ).
 *
 * K2 (m11-render3d-ground-detail): Cluster-/Dichte-Variation statt
 * Gleichverteilung — ein grobes Cluster-Zellraster (≈ 3× Gitterzelle, ≤ 8 m)
 * moduliert die Akzeptanz-Wahrscheinlichkeit je Gitterzelle: 22 % Kahle
 * Stellen (0), dichte Flecken bis ~2.7×, Mittel ≈ 1.0. Deterministisch
 * (hash3, seed + Rezept-ID), Gitterzellen bleiben disjunkt
 * → Mindestabstand unverändert.
 * K1 (m11-render3d-boden-stempel-dichte): die Maske ist pro Rezept einstellbar
 * (`clusterCellM`, `clusterWeight`, `clusterSalt`); ohne diese Felder bleibt
 * die Platzierung bitgleich zum bisherigen Verhalten (Hash-Test pinnt das).
 */
export function placeDetailsForChunk(chunk: ChunkTerrain, seed: number, set: DetailSet): DetailInstance[] {
  const out: DetailInstance[] = [];
  const ox = chunk.cx * CHUNK_SIZE;
  const oy = chunk.cy * CHUNK_SIZE;
  for (const recipe of set.details) {
    const cellSize = Math.sqrt((CHUNK_SIZE * CHUNK_SIZE) / Math.max(1, recipe.densityPerChunk));
    const gridN = Math.ceil(CHUNK_SIZE / cellSize);
    const p = Math.min(1, recipe.densityPerChunk / (gridN * gridN));
    const seedT = (seed ^ Math.imul(hashStr(recipe.id), 0x85ebca6b)) | 0;
    // Cluster-Dichtefeld: grobes Raster, Gewicht 0 (kahl) … ~2.7 (dicht).
    // art-director R2: Kontrast erhöht (kahl 15→22 %, Dichte-Spitze 1.95→2.7)
    // und Cluster-Zellen auf ≤ 8 m begrenzt, damit Kahle Stellen/Dichteflecken
    // im Kamera-Frustum gleichzeitig sichtbar werden.
    // art-director R3: Feld ÜBER ALLE REZEPCYTE geteilt (geteilter Seed statt
    // pro Rezept) — sonst hat jeder Typ sein eigenes Feld und eine „kahle“
    // Zelle des Büschels ist mit Kieseln/Klumpen voll → keine lesbare Kahle
    // Stelle. Geteilt = echte Mud-Flecken (gar nichts) und reiche Flecken.
    // K1: Rezept darf Zellgröße/Gewicht/Salz überschreiben (Default = oben).
    const clusterWeight = clampClusterWeight(recipe.clusterWeight);
    const clusterCell = validClusterCell(
      recipe.clusterCellM,
      Math.min(8, Math.max(2, Math.round(cellSize * 3))),
    );
    const clusterN = Math.max(1, Math.ceil(CHUNK_SIZE / clusterCell));
    const clusterSalt = recipe.clusterSalt ?? "moor-cluster-field";
    const seedC = (seed ^ Math.imul(hashStr(clusterSalt), 0x9e3779b1)) | 0;
    const weights = clusterWeight > 0 ? new Float64Array(clusterN * clusterN) : null;
    if (weights) {
      for (let cj = 0; cj < clusterN; cj++) {
        for (let ci = 0; ci < clusterN; ci++) {
          weights[cj * clusterN + ci] = clusterFieldValue(hash3(ci * 3 + 1, cj * 5 + 2, seedC));
        }
      }
    }
    for (let j = 0; j < gridN; j++) {
      for (let i = 0; i < gridN; i++) {
        const gx = Math.min(clusterN - 1, Math.floor(((i + 0.5) * cellSize) / clusterCell));
        const gy = Math.min(clusterN - 1, Math.floor(((j + 0.5) * cellSize) / clusterCell));
        const weight = weights ? 1 - clusterWeight + clusterWeight * weights[gy * clusterN + gx] : 1;
        if (hash3(i, j, seedT) >= p * weight) continue;
        const jx = (0.05 + 0.9 * hash3(i * 2 + 1, j, seedT)) * cellSize;
        const jy = (0.05 + 0.9 * hash3(i, j * 2 + 1, seedT)) * cellSize;
        const wx = ox + i * cellSize + jx;
        const wy = oy + j * cellSize + jy;
        if (!walkableAt(chunk, wx, wy)) continue;
        const scale =
          recipe.scaleJitter[0] + (recipe.scaleJitter[1] - recipe.scaleJitter[0]) * hash3(i + 7, j + 11, seedT);
        // K2-Flatness-Gate: Groß-Decals nur auf lokalem Planarbereich.
        if (recipe.maxSlopeM !== undefined && footprintSlopeM(chunk, wx, wy, (recipe.sizeM[0] * scale) / 2) > recipe.maxSlopeM) {
          continue;
        }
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
