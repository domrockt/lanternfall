/**
 * Rezept-Typen für v2-Requisiten-Sets (M11-world Vorbereitung, Leitfaden §6.1/§7.2).
 *
 * Das hier sind REZEPTE/SKIZZEN (Platzhalter-Mesh-Beschreibung + Schmiede-Entwurf),
 * keine fertigen Modelle — Modellbau ist eine spätere Karte (M11-assets).
 * Regeln des Briefings, hier als Konstanten und Tests verankert:
 *  - Dreiecksbudget pro Typ ≤ 1500 (Bäume ≤ 3000)
 *  - Schatten nur, wenn Höhe > 0,7 m
 *  - Pixel-Texturdichte 32 Texel/m (fix, Leitfaden §6.1)
 */

/** Maximale Dreiecke pro Requisiten-Typ. */
export const MAX_PROP_TRIANGLES = 1500;
/** Maximale Dreiecke für Bäume (Ausnahme nach Leitfaden §7.2). */
export const MAX_TREE_TRIANGLES = 3000;
/** Ab dieser Höhe (m) wirft ein Requisit einen Schatten. */
export const SHADOW_HEIGHT_M = 0.7;
/** Verbindliche Texeldichte für alles (Leitfaden §6.1). */
export const TEXEL_DENSITY = 32;

/** Ein Teil eines Platzhalter-Meshes (Primitive — Skizze für Schmiede/Modellbau). */
export interface PropPart {
  shape: "box" | "cylinder" | "cone" | "sphere" | "plane";
  /** Breite, Höhe, Tiefe in Metern. */
  sizeM: [number, number, number];
  /** Versatz vom Fußpunkt in Metern. */
  offsetM: [number, number, number];
  /** Farbrolle als Hinweis für die Albedo-Textur (Palette src/palette.ts). */
  colorRole: string;
}

/** Platzierungsregeln pro Typ. */
export interface PropPlacement {
  /** Nur auf begehbaren Maske-Zellen platzieren (Wasser/Klippe/Fels = blockiert). */
  maskOnly: "walkable";
  /** Mindestabstand zweier Instanzen dieses Typs in Metern. */
  minSpacingM: number;
  /** Zufälliger Größen-Jitter [min, max] (Multiplikator). */
  scaleJitter: [number, number];
  /** Zufällige Drehung in Grad (0 = Nord). */
  rotJitterDeg: number;
}

/** Rezept für EINEN Requisiten-Typ. */
export interface PropTypeRecipe {
  id: string;
  label: string;
  /** Dreiecksbudget des Modells; muss ≤ MAX_PROP_TRIANGLES sein (Bäume ≤ 3000). */
  triangleBudget: number;
  /** Gesamthöhe in Metern (entscheidet über Schatten). */
  heightM: number;
  /** = heightM > SHADOW_HEIGHT_M (wird in Tests erzwungen). */
  castsShadow: boolean;
  /** Immer 32 (Leitfaden §6.1). */
  texelDensity: number;
  /** Ø Instanzen pro 32×32-m-Chunk. */
  densityPerChunk: number;
  placement: PropPlacement;
  /** Entwurf für die Asset-Schmiede / Modellbau-Karte. */
  forgeDraft: { parts: PropPart[]; notes: string };
}

/** Ein Requisiten-Set (Biom). */
export interface PropSet {
  id: string;
  label: string;
  props: PropTypeRecipe[];
}
