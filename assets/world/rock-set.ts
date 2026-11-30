/**
 * Fels-Set (m11-worldgen-fels-tex-generator K4) — Kachel-Datenbasis für das
 * spätere Fels-Material. Rein DATENBASIS: der Wiring-Job
 * m11-render3d-fels-wiring konsumiert diese Exporte (Kachel-Erzeugung, Wand-
 * Band-Auswahl, Tints, Krone-/Fuß-Parameter) — diese Datei rendert NICHTS und
 * fasst die Szene NICHT an.
 *
 * Disjunkt-Schnitt (Briefing): src/worldgen/worldfield.ts bleibt DRAUSSEN
 * (Claim-Kette kulisse-kante-sued → boden-flatgreen).
 *
 * Grenzen G1–G5 und Messbelege: docs/lanes/m11-worldgen-fels-tex-generator.md
 * (Probe-JSON: ~/games/.evidence/m11-worldgen-fels-tex-generator/).
 */

import { PAL } from "../../src/palette";
import {
  makeRockTextureData,
  ROCK_FUSS_M,
  ROCK_KRONE_M,
  ROCK_RAMP_BASIS,
  ROCK_RAMP_FUSS,
  ROCK_RAMP_MOSS,
  ROCK_TEX_PX,
  ROCK_TILE_KINDS,
  ROCK_TILE_M,
  type RockTileKind,
  type RockTextureData,
  type RockTextureDebug,
} from "../../src/worldgen/rocktex";

// Re-Exporte: der Wiring-Job braucht nichts anderes zu importieren.
export {
  makeRockTextureData,
  ROCK_FUSS_M,
  ROCK_KRONE_M,
  ROCK_RAMP_BASIS,
  ROCK_RAMP_FUSS,
  ROCK_RAMP_MOSS,
  ROCK_TEX_PX,
  ROCK_TILE_KINDS,
  ROCK_TILE_M,
};
export type { RockTileKind, RockTextureData, RockTextureDebug };

/** Die drei Kacheln der Datenbasis (Identität + Skalierung, G4). */
export interface RockTileSpec {
  kind: RockTileKind;
  label: string;
  /** Kachelkante in px (512). */
  px: number;
  /** Weltkante der Kachel in Metern (4 → 128 Texel/m). */
  tileM: number;
  /** Rampen-Hexwerte (nur Palettenfarben, G2). */
  rampHexes: readonly number[];
}

export const ROCK_TILES: Record<RockTileKind, RockTileSpec> = {
  fels_basis: {
    kind: "fels_basis",
    label: "Fels (geschichtet, Risse)",
    px: ROCK_TEX_PX,
    tileM: ROCK_TILE_M,
    rampHexes: ROCK_RAMP_BASIS,
  },
  fels_krone: {
    kind: "fels_krone",
    label: "Felskrone (Moos-/Graskante oben)",
    px: ROCK_TEX_PX,
    tileM: ROCK_TILE_M,
    rampHexes: ROCK_RAMP_MOSS,
  },
  fels_fuss: {
    kind: "fels_fuss",
    label: "Felsfuß (Geröll, dunkler Kontakt)",
    px: ROCK_TEX_PX,
    tileM: ROCK_TILE_M,
    rampHexes: ROCK_RAMP_FUSS,
  },
};

/** Rolle im Wand-Verbund (oben → unten): Krone, Körper, Fuß. */
export type RockWallRole = "crown" | "body" | "foot";

/**
 * Wand-Band: welches Kachel-Blatt für welchen Wandanteil, plus optionales
 * Tint-Band (Alpha-Überblendung einer Palettenfarbe — Palette-Ausnahme
 * „Licht/Vignette“, wie groundtex-Neutralität: Struktur trägt die Kachel,
 * der Tint nur die Licht-Stimmung).
 */
export interface RockWallBand {
  role: RockWallRole;
  kind: RockTileKind;
  /** Relatives Höhengewicht im Wand-Verbund (Krone:Fuß = 1, Körper dominiert). */
  weight: number;
  /** Tint-Farbe (Paletten-Hex) für das Band. */
  tintHex: number;
  /** Tint-Stärke 0..1 (0 = neutral). */
  tintAlpha: number;
}

/**
 * Wand-Zusammensetzung oben → unten (Empfehlung für den Wiring-Job):
 * Krone mit Mooskante, 3× Basis (Kachelbar wiederholt), Fuß mit Geröll.
 */
export const ROCK_WALL_BANDS: readonly RockWallBand[] = [
  { role: "crown", kind: "fels_krone", weight: 1, tintHex: PAL[29], tintAlpha: 0.08 }, // mossDark
  { role: "body", kind: "fels_basis", weight: 3, tintHex: PAL[3], tintAlpha: 0.0 }, // nightMid, neutral
  { role: "foot", kind: "fels_fuss", weight: 1, tintHex: PAL[1], tintAlpha: 0.10 }, // nightDeep
] as const;

/** Kachel-Pick je Rolle (Wiring-Job konsumiert statt zu wählen). */
export function rockTileFor(role: RockWallRole): RockTileKind {
  const band = ROCK_WALL_BANDS.find((b) => b.role === role);
  if (!band) throw new Error(`unbekannte Wandrolle: ${role}`);
  return band.kind;
}

/**
 * Krone-Parameter: Band-Dicke (px der Kachel), Grenz-Jitter (Anteil der Dicke,
 * 2 Skalen), Büschel-Wahrscheinlichkeit unterhalb der Grenze, Kontaktschatten.
 */
export const ROCK_KRONE = {
  bandPx: ROCK_KRONE_M,
  edgeJitter: [0.55, 0.22] as const, // Skalen-Anteile der Banddicke
  tuftChance: 0.14, // 4×4-Cluster unterhalb der Grenze
  tuftReachPx: 22,
  contactShadowPx: 3,
} as const;

/** Fuß-Parameter: Kontaktband, Geröll-Dichte, Steinform. */
export const ROCK_FUSS = {
  bandPx: ROCK_FUSS_M,
  edgeJitter: 0.4,
  stonesPerTile: 190,
  stoneRadiusPx: [2, 6] as const, // rx-Spanne; ry ≈ 0.8 × rx
  bottomBias: 0.6, // Potenz-Kurve: Steine ballen sich nach unten
} as const;

/**
 * Deterministischer Kachel-Seed je Welt-Seed und Kachel (gleicher Welt-Seed →
 * gleiche Fels-Kacheln; Krone/Fuß teilen die Basis-Struktur über den
 * gemeinsamen Basis-Seed, damit kein Stilbruch entsteht).
 */
export function rockTileSeed(worldSeed: number, kind: RockTileKind): number {
  const salt = kind === "fels_basis" ? 0x1a7 : kind === "fels_krone" ? 0x1b7 : 0x1c7;
  let h = Math.imul(worldSeed ^ salt, 2654435761);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h ^= h >>> 13;
  return h | 0;
}

/** BequemerKonsum: Kachel + Debug-Masken in einem Aufruf (Determinismus G5). */
export function makeRockTile(
  kind: RockTileKind,
  worldSeed: number,
  debug?: RockTextureDebug,
): RockTextureData {
  return makeRockTextureData(kind, rockTileSeed(worldSeed, kind), debug);
}

/** Gesamtes Set als ein Objekt (Stil wie MOOR_SET/Detail-Rezepte). */
export const ROCK_SET = {
  id: "rock",
  label: "Fels (geschichtet, Krone Mooskante, Fuß Geröll)",
  px: ROCK_TEX_PX,
  tileM: ROCK_TILE_M,
  texelPerM: ROCK_TEX_PX / ROCK_TILE_M,
  bands: ROCK_WALL_BANDS,
  krone: ROCK_KRONE,
  fuss: ROCK_FUSS,
} as const;
