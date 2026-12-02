/**
 * Deterministische Requisiten-Platzierung (M11-world Vorbereitung, Leitfaden §7.2).
 *
 * Pro Chunk + Seed + Set → Instanzliste. Reine Funktionen, kein Zustand:
 * gleicher Seed + gleiche Maske → identische Platzierung (getestet).
 * Rezepte/Sets liegen in assets/world/ (prop-set.ts, moor-set.ts, ruins-set.ts).
 */

import type { PropSet } from "../../assets/world/prop-set";
import { CELL_WALKABLE, CELL_WATER, CHUNK_SIZE, type ChunkTerrain } from "./terrain";
// Lane m11-look-lichtung-komposition (K2): Cluster + Randverdichtung statt
// gleichmäßiger Streuung — Dichtefeld aus dem Kompositions-Feld (SSOT worldgen).
import { getComposition } from "./clearing";
import { placementDensity } from "./placement";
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
  /** ID der Vignette, aus der die Instanz stammt (Karte 7; Streu: undefined). */
  vignette?: string;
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
  const av = a.vignette ?? "";
  const bv = b.vignette ?? "";
  if (av !== bv) return av < bv ? -1 : 1;
  return 0;
}

export function placePropsForChunk(
  chunk: ChunkTerrain,
  seed: number,
  set: PropSet,
  opts?: InternalOptions,
): PropInstance[] {
  const out: PropInstance[] = [];
  const ox = chunk.cx * CHUNK_SIZE;
  const oy = chunk.cy * CHUNK_SIZE;

  // Vignetten-Optionen (Karte 7): ohne opts = Legacy-Pfad (keine freie Mitte,
  // kein Gradient, keine Vignetten) → bestehende Aufrufe verhalten sich exakt wie zuvor.
  const freeR = opts?.freeRadiusM ?? 0;
  const spawnX = opts?.spawnX ?? 0;
  const spawnY = opts?.spawnY ?? 0;
  const gradient = opts?.scatterGradient === true;

  // Abstands-Buchhaltung je Typ (Streuung + Vignetten-Member, nur dieser Chunk):
  // hartes Mindestabstands-Kriterium 0.55·minSpacing wie im gepinnten Test.
  const byType = new Map<string, Array<{ x: number; y: number }>>();

  let triLoad = 0; // Dreiecksload des gesamten Chunks (K2: PROP_TRIANGLE_BUDGET_PER_CHUNK).
  let vigCounts: Record<string, number> = {};

  // Vignetten-Member ZUERST (Karte 7): sie sind die visuellen Anker und bekommen
  // Priorität beim Dreiecks-Budget — die Streuung erhält das Rest-Budget und
  // Rezept-Caps netto der Vignetten-Member. Caps bleiben hart (unten verrechnet).
  if (opts?.vignettes) {
    const vig = placeVignettesForChunk(chunk, seed, set, opts, out, byType, 0);
    triLoad = vig.triLoad;
    vigCounts = vig.countByType;
  }

  for (const recipe of set.props) {
    const cellSize = Math.max(recipe.placement.minSpacingM, Math.sqrt((CHUNK_SIZE * CHUNK_SIZE) / Math.max(1, recipe.densityPerChunk)));
    const gridN = Math.ceil(CHUNK_SIZE / cellSize);
    // Erwartete Instanzen = densityPerChunk → Trefferwahrscheinlichkeit je Gitterzelle:
    const p = Math.min(1, recipe.densityPerChunk / (gridN * gridN));
    // Dichte-Cap je Rezept/Chunk (K2): hartes, deterministisches Limit —
    // Vignetten-Member desselben Typs in diesem Chunk zählen mit.
    const cap = Math.max(0, Math.ceil(recipe.densityPerChunk * PROP_DENSITY_CAP_FAKTOR) - (vigCounts[recipe.id] ?? 0));
    let accepted = 0;
    const seedT = (seed ^ Math.imul(hashStr(recipe.id), 0x85ebca6b)) | 0;

    for (let j = 0; j < gridN && accepted < cap && out.length < MAX_PROPS_PER_CHUNK; j++) {
      for (let i = 0; i < gridN && accepted < cap && out.length < MAX_PROPS_PER_CHUNK; i++) {
        // Effektive Trefferwahrscheinlichkeit: Dichte-Gradient nach außen (Karte 7).
        let pEff = p;
        const wx0 = ox + i * cellSize;
        const wy0 = oy + j * cellSize;
        if (gradient) {
          const dx = wx0 - spawnX;
          const dy = wy0 - spawnY;
          const d = Math.sqrt(dx * dx + dy * dy);
          const t = Math.min(1, Math.max(0, (d - VIGNETTE_BAND_INNER_M) / (VIGNETTE_BAND_OUTER_M - VIGNETTE_BAND_INNER_M)));
          pEff = p * (VIGNETTE_SCATTER_INNER + (VIGNETTE_SCATTER_EDGE - VIGNETTE_SCATTER_INNER) * t);
          // K2 (m11-look-lichtung-komposition): Cluster groß-mittel-klein mit
          // Randverdichtung — Lichtung/Pfad bleiben kahl. Multipliziert den
          // radialen Gradienten (der bleibt als Fern-Ausdünnung erhalten).
          // NICHT für die vier Ruinen-Landmarks (K4-Befund: die Dichte löschte
          // ruin_well/ruin_stairs/ruin_fallen_arch feldweit aus, die Präsenz-
          // Garantie setzte sie danach an anderer Stelle neu → 5 statt 4
          // Landmarks, Sight-Anker sprang 59 m weg). Landmarks sind Fokus-
          // punkte, keine Vegetation — Platzierung bleibt bitgleich.
          if (opts?.densityAt && !RUIN_LANDMARK_TYPE_IDS.includes(recipe.id)) pEff *= opts.densityAt(wx0, wy0);
        }
        if (hash3(i, j, seedT) >= pEff) continue;
        const jx = (0.3 + 0.4 * hash3(i * 2 + 1, j, seedT)) * cellSize;
        const jy = (0.3 + 0.4 * hash3(i, j * 2 + 1, seedT)) * cellSize;
        const wx = wx0 + jx;
        const wy = wy0 + jy;
        // Freie Kampffläche um den Spawn: finale Position zählt (Jitter kann
        // bis zu 0.7·Zelle in den Radius ragen → Zellprüfung allein reicht nicht).
        if (freeR > 0) {
          const dx = wx - spawnX;
          const dy = wy - spawnY;
          if (dx * dx + dy * dy < freeR * freeR) continue;
        }
        if (!walkableAt(chunk, wx, wy)) continue;
        // Mindestabstand auch gegen Vignetten-Member desselben Typs (byType).
        // Legacy: Gitter garantiert ≥ 0.6·cell ≥ 0.55·minSpacing → Check feuert nie,
        // Ausgabe bleibt byte-identisch.
        {
          const list = byType.get(recipe.id);
          const md = 0.55 * recipe.placement.minSpacingM;
          let close = false;
          if (list) {
            for (const q of list) {
              const ddx = q.x - wx;
              const ddy = q.y - wy;
              if (ddx * ddx + ddy * ddy < md * md) {
                close = true;
                break;
              }
            }
          }
          if (close) continue;
        }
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
        pushPos(byType, recipe.id, wx, wy);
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

// ======================= Vignetten (Karte 7, Zielbild F7) =======================

/**
 * Freie Kampffläche um den Spawn: kein Prop (Streuung ODER Vignette) innerhalb
 * dieses Radius. Lichtung der Zielbild-Komposition.
 */
export const VIGNETTE_FREE_M = 10;
/** Vignetten-Band: Rezept-Sites ab diesem Abstand vom Spawn. */
export const VIGNETTE_BAND_INNER_M = 12;
/** Vignetten-Außenkante (Feld 96 m → Rand ~48 m vom Zentrum). */
export const VIGNETTE_BAND_OUTER_M = 40;
/** Streu-Dichte-Faktor innen (vor dem Band) / am Außenrand (Gradient). */
export const VIGNETTE_SCATTER_INNER = 0.6;
export const VIGNETTE_SCATTER_EDGE = 1.6;
/** Site-Raster (m): Zellen teilen nie Chunk-Grenzen (32 % 8 = 0). */
export const VIGNETTE_SITE_GRID_M = 8;

/** Eine Rezept-Position einer Vignette (nutzt bestehende Set-TypeIds, SSOT). */
export interface VignetteMember {
  typeId: string;
  /** Instanz-Anzahl [min, max] je Site (deterministisch gewürfelt). */
  count: [number, number];
  /** Streu-Radius um die Site (m); effektiv auf 4 − 0.28·minSpacing begrenzt. */
  spreadM: number;
}

/** Rezept für EINE Vignette (Gruppe aus bestehenden Rezept-Typen). */
export interface VignetteRecipe {
  id: "ruinen_ecke" | "kapelle" | "totholz" | "teich_pilze";
  label: string;
  members: VignetteMember[];
  /** Wahrscheinlichkeit je Kandidat-Site (Kapelle zusätzlich max 1 pro Feld). */
  chance: number;
  /** Nur an Teichufern (begehbare Site mit Wasserzelle in 2 m Nachbarschaft). */
  shoreOnly?: boolean;
}

/**
 * Vignetten-Bibliothek je Set-ID (Zielbild F7): Ruinen-Ecke, Totholz-Gruppe,
 * Teich mit Pilzen, Kapelle als seltener Orientierungspunkt. Alle typeIds
 * existieren in assets/world/{moor,ruins}-set.ts → keine neue GLB-Bindung,
 * keine Änderung an der Render-Seite nötig.
 */
export const VIGNETTES_BY_SET: Record<string, VignetteRecipe[]> = {
  ruins: [
    // Kapelle ZUERST: sie besitzt feldweit genau eine Site — die darf die
    // Ruinen-Ecke nicht „fressen“ (eine Vignette pro Site, Scan-Reihenfolge).
    {
      id: "kapelle",
      label: "Kapelle (seltener Orientierungspunkt: Wand, Statue, Brunnen)",
      members: [
        { typeId: "ruin_chapel_wall", count: [1, 1], spreadM: 0.8 },
        { typeId: "ruin_statue", count: [1, 1], spreadM: 1.8 },
        { typeId: "ruin_well", count: [1, 1], spreadM: 2.6 },
      ],
      chance: 0.8, // trifft nur die eine globale Site (k0) → selten
    },
    {
      id: "ruinen_ecke",
      label: "Ruinen-Ecke (Mauerreste, Obelisk, Gräber)",
      members: [
        { typeId: "ruin_wall", count: [2, 3], spreadM: 2.4 },
        { typeId: "ruin_column", count: [1, 2], spreadM: 2.6 },
        { typeId: "ruin_grave", count: [2, 4], spreadM: 3.2 },
      ],
      chance: 0.3,
    },
  ],
  moor: [
    {
      id: "totholz",
      label: "Totholz-Gruppe (Mooskissen, Kiesel)",
      members: [
        { typeId: "moor_bush", count: [3, 5], spreadM: 2.2 },
        { typeId: "moor_stone", count: [1, 2], spreadM: 2.6 },
      ],
      chance: 0.35,
    },
    {
      id: "teich_pilze",
      label: "Teich mit Pilzen (Leuchtpilz-Gruppe am Ufer)",
      members: [{ typeId: "moor_mushroom", count: [6, 10], spreadM: 2.0 }],
      chance: 0.5,
      shoreOnly: true,
    },
  ],
};

/** Optionen der Platzierung (Karte 7). Ohne opts = Vignetten AN (Default). */
export interface PlacementOptions {
  /** Vignetten platzieren (Default: true; explizit false = Legacy-Pfad). */
  vignettes?: boolean;
  /** Freier Radius um den Spawn in Metern (Default VIGNETTE_FREE_M). */
  freeRadiusM?: number;
  /** Dichte-Gradient nach außen (Default: true). */
  scatterGradient?: boolean;
  /** Spawn-/Anker-Position (Default: Feldmitte). */
  spawnX?: number;
  spawnY?: number;
  /**
   * Dichtefeld 0..2 je Weltposition (Lane m11-look-lichtung-komposition, K2).
   * Default im Nicht-Legacy-Pfad: Cluster + Randverdichtung aus
   * `src/worldgen/placement.ts` (Lichtungen/Pfade bleiben kahl). Explizit
   * setzbar für A/B-Messungen.
   */
  densityAt?: (x: number, y: number) => number;
}

/**
 * Legacy-Optionen: exakt das Verhalten vor den Vignetten (Karte 7) —
 * Streu-Pfad ohne Vignetten, freie Mitte oder Dichte-Gradient (A/B + Tests).
 */
export const PLACE_PROPS_LEGACY_DEFAULTS: PlacementOptions = {
  vignettes: false,
  freeRadiusM: 0,
  scatterGradient: false,
};

// Interne Optionen (placeProps → placePropsForChunk): Feld-Kontext für
// Ufer-Filter + globale Kapellen-Site. Direkte placePropsForChunk-Aufrufe
// ohne Feld lassen Vignetten weg (placeProps setzt alles).
interface InternalOptions extends PlacementOptions {
  field?: ChunkTerrain[];
  /** Globale Kapellen-Site (Raster-Indizes, feldweit genau eine). */
  chapelI?: number;
  chapelJ?: number;
}

function pushPos(byType: Map<string, Array<{ x: number; y: number }>>, typeId: string, x: number, y: number): void {
  let list = byType.get(typeId);
  if (!list) {
    list = [];
    byType.set(typeId, list);
  }
  list.push({ x, y });
}

/** Zellklasse an Weltposition über das Feld (außerhalb: -1). */
function cellAtField(field: ChunkTerrain[], wx: number, wy: number): number {
  const cx = Math.floor(wx / CHUNK_SIZE);
  const cy = Math.floor(wy / CHUNK_SIZE);
  const chunk = field.find((c) => c.cx === cx && c.cy === cy);
  if (!chunk) return -1;
  const lx = Math.floor(wx) - cx * CHUNK_SIZE;
  const ly = Math.floor(wy) - cy * CHUNK_SIZE;
  if (lx < 0 || ly < 0 || lx >= CHUNK_SIZE || ly >= CHUNK_SIZE) return -1;
  return chunk.mask[ly * CHUNK_SIZE + lx];
}

/** Wasserzelle in 2 m-Nachbarschaft (Teichufer)? */
function waterNearField(field: ChunkTerrain[], wx: number, wy: number): boolean {
  const offs: Array<[number, number]> = [
    [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];
  for (const [dx, dy] of offs) {
    if (cellAtField(field, wx + dx, wy + dy) === CELL_WATER) return true;
  }
  return false;
}

/**
 * Platziert die Vignetten-Member, deren Site-Zelle in diesem Chunk liegt
 * (Site-Raster 8 m → Site-Zelle liegt immer in GENAU einem Chunk; alle Member
 * bleiben innerhalb der Site-Zelle → ein Vignette-Member wird genau einmal
 * platziert, die Feld-Summe bleibt konsistent). Härte der Caps unangetastet:
 * MAX_PROPS_PER_CHUNK je Chunk, Rezept-Cap ceil(density·FAKTOR) je Typ/Chunk,
 * PROP_TRIANGLE_BUDGET_PER_CHUNK, Mindestabstand 0.55·minSpacing.
 */
function placeVignettesForChunk(
  chunk: ChunkTerrain,
  seed: number,
  set: PropSet,
  opts: InternalOptions,
  out: PropInstance[],
  byType: Map<string, Array<{ x: number; y: number }>>,
  triStart: number,
): { triLoad: number; countByType: Record<string, number> } {
  const recipes = VIGNETTES_BY_SET[set.id];
  if (!recipes || recipes.length === 0) return { triLoad: triStart, countByType: {} };
  if (!opts.field) return { triLoad: triStart, countByType: {} }; // Vignetten brauchen den Feld-Kontext (placeProps setzt ihn)
  const recipeById = new Map(set.props.map((r) => [r.id, r]));
  const seedVig = (seed ^ Math.imul(hashStr("vig:" + set.id), 0x9e3779b1)) | 0;
  const freeR = opts.freeRadiusM ?? 0;
  const GRID = VIGNETTE_SITE_GRID_M;
  const PER_CHUNK = CHUNK_SIZE / GRID; // 4 Site-Zellen je Chunk-Achse

  let triLoad = triStart; // Dreiecksload inkl. Streuung dieses Chunks (Cap bleibt hart).
  const countByType: Record<string, number> = {};
  for (let sj = 0; sj < PER_CHUNK; sj++) {
    for (let si = 0; si < PER_CHUNK; si++) {
      const gi = chunk.cx * PER_CHUNK + si;
      const gj = chunk.cy * PER_CHUNK + sj;
      const sx = gi * GRID + GRID / 2;
      const sy = gj * GRID + GRID / 2;
      const dx = sx - (opts.spawnX ?? 0);
      const dy = sy - (opts.spawnY ?? 0);
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < VIGNETTE_BAND_INNER_M || d > VIGNETTE_BAND_OUTER_M) continue;
      if (cellAtField(opts.field, sx, sy) !== CELL_WALKABLE) continue;
      // Vignette-Chance folgt dem Dichte-Gradienten → außen dichter gerahmt.
      const tGrad = Math.min(1, Math.max(0, (d - VIGNETTE_BAND_INNER_M) / (VIGNETTE_BAND_OUTER_M - VIGNETTE_BAND_INNER_M)));
      const gradF = VIGNETTE_SCATTER_INNER + (VIGNETTE_SCATTER_EDGE - VIGNETTE_SCATTER_INNER) * tGrad;

      for (let rIdx = 0; rIdx < recipes.length; rIdx++) {
        const vig = recipes[rIdx];
        const seedR = (seedVig ^ Math.imul(hashStr(vig.id), 0x85ebca6b)) | 0;
        if (vig.shoreOnly && !waterNearField(opts.field, sx, sy)) continue;
        // Kapelle: feldweit genau eine Site (gi/gj aus dem Seed) → selten.
        if (vig.id === "kapelle" && (opts.chapelI === undefined || gi !== opts.chapelI || gj !== opts.chapelJ)) continue;
        if (hash3(gi, gj, seedR) >= vig.chance * gradF) continue;

        for (let mIdx = 0; mIdx < vig.members.length; mIdx++) {
          const member = vig.members[mIdx];
          const recipe = recipeById.get(member.typeId);
          if (!recipe) continue; // Typ existiert im Set nicht → Member entfällt (SSOT-Sicherheit)
          const seedM = (seedR ^ Math.imul(hashStr(member.typeId), 0x165667b1)) | 0;
          const count = member.count[0] +
            Math.floor(hash3(gi * 3 + mIdx, gj, seedM) * (member.count[1] - member.count[0] + 1));
          // Member bleiben in der Site-Zelle (± GRID/2 − Margin) und halten den
          // Cross-Site-Abstand ein: rad ≤ min(spread, GRID/2 − 0.28·minSpacing).
          const radMax = Math.max(0, Math.min(member.spreadM, GRID / 2 - 0.28 * recipe.placement.minSpacingM));
          const minDist = 0.55 * recipe.placement.minSpacingM;
          const capR = Math.max(0, Math.ceil(recipe.densityPerChunk * PROP_DENSITY_CAP_FAKTOR));
          let placedR = byType.get(member.typeId)?.length ?? 0;
          for (let k = 0; k < count; k++) {
            if (out.length >= MAX_PROPS_PER_CHUNK) break;
            if (placedR >= capR) break; // Rezept-Cap je Chunk bleibt hart (inkl. Vignetten)
            const angle = hash3(gi + k * 2 + 1, gj, seedM) * Math.PI * 2;
            const rad = radMax * Math.sqrt(hash3(gi, gj + k * 2 + 1, seedM));
            const wx = sx + Math.cos(angle) * rad;
            const wy = sy + Math.sin(angle) * rad;
            if (!walkableAt(chunk, wx, wy)) continue;
            // Freie Mitte gilt auch für Vignetten-Member (Site ≤ BAND_INNER,
            // Member-Radius kann bis ~3.6 m in den Sperrkreis ragen).
            if (freeR > 0) {
              const fdx = wx - (opts.spawnX ?? 0);
              const fdy = wy - (opts.spawnY ?? 0);
              if (fdx * fdx + fdy * fdy < freeR * freeR) continue;
            }
            if (triLoad + recipe.triangleBudget > PROP_TRIANGLE_BUDGET_PER_CHUNK) continue;
            const list = byType.get(member.typeId);
            let tooClose = false;
            if (list) {
              for (const q of list) {
                const ddx = q.x - wx;
                const ddy = q.y - wy;
                if (ddx * ddx + ddy * ddy < minDist * minDist) {
                  tooClose = true;
                  break;
                }
              }
            }
            if (tooClose) continue;
            const scale = recipe.placement.scaleJitter[0] +
              (recipe.placement.scaleJitter[1] - recipe.placement.scaleJitter[0]) * hash3(gi + 7, gj + 11, seedM + k);
            const rotDeg = recipe.placement.rotJitterDeg * hash3(gi + 13, gj + 17, seedM + k);
            out.push({
              typeId: member.typeId,
              x: wx,
              y: wy,
              scale,
              rotDeg,
              castsShadow: recipe.heightM * scale > SHADOW_HEIGHT_M,
              vignette: vig.id,
            });
            pushPos(byType, member.typeId, wx, wy);
            placedR++;
            countByType[member.typeId] = (countByType[member.typeId] ?? 0) + 1;
            triLoad += recipe.triangleBudget;
          }
        }
        break; // eine Vignette pro Site
      }
    }
  }
  return { triLoad, countByType };
}

/**
 * Präsenz-Garantie (Merge-Fix, „Requisiten verschwinden nie" — v1-Lektion,
 * Guard tests/render3d-ruinen-bind.test.ts): freie Mitte + Dichte-Gradient +
 * Vignetten-Priorität können seltene, teure Rezepte feldweit auslöschen
 * (Seed 1234: ruin_well/ruin_stairs/ruin_fallen_arch = 0, Chunk-Ø 9563/10000
 * Tris). Default-Pfad: jedes Rezept mit 0 Feld-Instanzen erhält GENAU 1
 * deterministische Position im Vignetten-Band (außerhalb der freien Mitte →
 * Komposition bleibt gerahmt). Passt das Rezept nicht mehr ins Chunk-Tri-
 * Budget (harter Cap 10000, unverändert), weicht die Garantie zuerst in den
 * leichtesten Chunk aus und räumt dort notfalls die TRI-REICHESTEN austausch-
 * baren Streu-Instanzen weg (nie Vignetten-Member, nie unter die halbe
 * Soll-Dichte → alle Dichte-Pins bleiben sicher erfüllt). Deterministisch.
 * Legacy-Pfad ruft das nie auf.
 */
/**
 * Suchreihenfolge des 1-m-Garantie-Rasters: Zellzentren aufsteigend nach
 * Abstand zur Chunk-Mitte (Tie-Break lx, ly) — deterministisch, einmal
 * berechnet. Siehe Kommentar im placePresenceGuarantee (Merge-Fix
 * m11-render3d-kartenrand-kulisse).
 */
const GUARANTEE_CELL_ORDER: Array<[number, number]> = (() => {
  const cells: Array<{ lx: number; ly: number; d: number }> = [];
  for (let ly = 0; ly < CHUNK_SIZE; ly++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const dx = lx + 0.5 - CHUNK_SIZE / 2;
      const dy = ly + 0.5 - CHUNK_SIZE / 2;
      cells.push({ lx, ly, d: dx * dx + dy * dy });
    }
  }
  cells.sort((a, b) => a.d - b.d || a.lx - b.lx || a.ly - b.ly);
  return cells.map((c) => [c.lx, c.ly] as [number, number]);
})();

function placePresenceGuarantee(
  field: ChunkTerrain[],
  seed: number,
  set: PropSet,
  out: PropInstance[],
  opts: InternalOptions,
): void {
  const recipeById = new Map(set.props.map((r) => [r.id, r]));
  // Feldrand-Marge (K2 #24906): Garantie-Instanzen ebenfalls nie ins 1,5-m-
  // Randband (klemmen in/über die Barrier-Wände) — Verwurf zentral in
  // rejectFeldrandMarge würde die Garantie sonst komplett aushebeln.
  const bandBounds = fieldBoundsM(field);
  const countByType = new Map<string, number>();
  const triByChunk = new Map<string, number>();
  const countByChunk = new Map<string, number>();
  const inChunk = new Map<string, PropInstance[]>();
  const byType = new Map<string, Array<{ x: number; y: number }>>();
  const chunkKey = (x: number, y: number): string => `${Math.floor(x / CHUNK_SIZE)},${Math.floor(y / CHUNK_SIZE)}`;
  for (const i of out) {
    const key = chunkKey(i.x, i.y);
    triByChunk.set(key, (triByChunk.get(key) ?? 0) + (recipeById.get(i.typeId)?.triangleBudget ?? 0));
    countByChunk.set(key, (countByChunk.get(key) ?? 0) + 1);
    countByType.set(i.typeId, (countByType.get(i.typeId) ?? 0) + 1);
    pushPos(byType, i.typeId, i.x, i.y);
    let list = inChunk.get(key);
    if (!list) { list = []; inChunk.set(key, list); }
    list.push(i);
  }
  // Austauschbare Instanzen je Chunk: Streu (kein Vignette-Member), tri-reichste
  // zuerst; Guard: Typ bleibt über halber Soll-Dichte (Feld: density · Chunks).
  const chunkOrder = [...field].sort((a, b) => {
    const ta = triByChunk.get(`${a.cx},${a.cy}`) ?? 0;
    const tb = triByChunk.get(`${b.cx},${b.cy}`) ?? 0;
    return ta - tb || a.cx - b.cx || a.cy - b.cy;
  });
  const seedP = (seed ^ Math.imul(hashStr("praesenz:" + set.id), 0x85ebca6b)) | 0;
  const freeR = opts.freeRadiusM ?? 0;
  const spawnX = opts.spawnX ?? 0;
  const spawnY = opts.spawnY ?? 0;
  const removeBudgetFloor = (r: { densityPerChunk: number }): number =>
    Math.ceil((r.densityPerChunk * field.length) / 2);
  // Garantie-Platzierungen untereinander auseinanderhalten (große Props sollen
  // nicht ineinander stehen; zwischen Typen gilt sonst kein Mindestabstand).
  const guaranteed: Array<{ x: number; y: number }> = [];
  let guaranteePlaced = 0; // Merge-Fix m11-render3d-kartenrand-kulisse: Rotation über die leichtesten Chunks
  for (const recipe of set.props) {
    if ((countByType.get(recipe.id) ?? 0) > 0) continue; // schon präsent
    if (recipe.densityPerChunk <= 0) continue; // bewusst abgeschaltet → keine Garantie
    // Rezept-eigener Scan-Seed → Garantie-Props stapeln sich nicht auf einem Punkt.
    const seedR = (seedP ^ Math.imul(hashStr(recipe.id), 0x85ebca6b)) | 0;
    let placed = false;
    // Merge-Fix m11-render3d-kartenrand-kulisse: mehrere Garantie-Rezepte
    // starten abwechselnd in den nächst-leichtesten Chunks (Rotation um
    // guaranteePlaced) statt sich alle im leichtesten Chunk zu stapeln. Bis
    // Feld 96 m ging das gut; seit 128 m (4×4 Chunks) landeten die drei
    // seltenen Ruinen-Rezepte im selben Chunk und verdrängten sich dort
    // gegenseitig aus dem Render-Budget (nur 2 von 3 GLB-Instanzen wurden
    // gewählt). Verteilt gewinnt jedes Rezept in seinem Start-Chunk die
    // distanzsensitive Budget-Runde. Reihenfolge bleibt deterministisch.
    const startIdx = guaranteePlaced % Math.max(1, chunkOrder.length);
    for (let k = 0; k < chunkOrder.length; k++) {
      const chunk = chunkOrder[(startIdx + k) % chunkOrder.length];
      if (placed) break;
      const ox = chunk.cx * CHUNK_SIZE;
      const oy = chunk.cy * CHUNK_SIZE;
      const key = `${chunk.cx},${chunk.cy}`;
      if ((countByChunk.get(key) ?? 0) >= MAX_PROPS_PER_CHUNK) continue;
      // Feines 1-m-Suchraster: die Garantie sichert Präsenz, nicht Dichte —
      // das grobe Streu-Gitter (cellSize bis 16 m bei Dichte 3) hat zu wenige
      // Kandidaten im Band, als dass walkable + Band zusammen treffen.
      // Merge-Fix m11-render3d-kartenrand-kulisse: Zellen werden NACH Abstand
      // zur Chunk-Mitte durchsucht (statt Zeile-für-Zeile vom Nordwestrand).
      // Grund: der Renderer wählt GLB-Instanzen je Chunk fair nach Distanz zur
      // Chunk-Mitte (selectInstancesWithinBudget, Round-robin). Ein Garantie-
      // Prop am Chunkrand verliert dort das Budget-Rennen, sobald sein Chunk
      // dicht ist — seit Feld 128 m (4×4 Chunks) passiert das real: die
      // einzigen Instanzen von ruin_well/ruin_fallen_arch wurden nicht mehr
      // gewählt (Rezept verschwand als GLB). Nahe Chunk-Mitte gewinnt die
      // Garantie-Instanz die ersten Runden zuverlässig; Band-/walkable-/
      // Abstands-Regeln bleiben unverändert.
      for (const [lx, ly] of GUARANTEE_CELL_ORDER) {
        if (placed) break;
          const jx = (hash3(lx, ly, seedR) - 0.5) * 1.0;
          const jy = (hash3(lx + 31, ly + 17, seedR) - 0.5) * 1.0;
          const wx = ox + lx + 0.5 + jx;
          const wy = oy + ly + 0.5 + jy;
          // Komposition bleibt gerahmt: finale Position im Band, freie Mitte frei.
          const dx = wx - spawnX;
          const dy = wy - spawnY;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < VIGNETTE_BAND_INNER_M || d > VIGNETTE_BAND_OUTER_M) continue;
          if (inFeldrandBand(wx, wy, bandBounds)) continue; // Feldrand-Marge (K2 #24906)
          if (!walkableAt(chunk, wx, wy)) continue;
          if (freeR > 0 && dx * dx + dy * dy < freeR * freeR) continue;
          const md = 0.55 * recipe.placement.minSpacingM;
          const list = byType.get(recipe.id);
          let close = false;
          if (list) {
            for (const q of list) {
              const ddx = q.x - wx;
              const ddy = q.y - wy;
              if (ddx * ddx + ddy * ddy < md * md) {
                close = true;
                break;
              }
            }
          }
          if (close) continue;
          let nearGuaranteed = false;
          for (const g of guaranteed) {
            const gdx = g.x - wx;
            const gdy = g.y - wy;
            if (gdx * gdx + gdy * gdy < 4) { // ≥ 2 m zu anderen Garantie-Props
              nearGuaranteed = true;
              break;
            }
          }
          if (nearGuaranteed) continue;
          // Harter Tri-Cap: notfalls tri-reichste austauschbare Instanzen dieses
          // Chunks wegräumen (Determinismus: Sortierung + Chunk-Reihenfolge fix).
          let need = (triByChunk.get(key) ?? 0) + recipe.triangleBudget - PROP_TRIANGLE_BUDGET_PER_CHUNK;
          if (need > 0) {
            const cand = (inChunk.get(key) ?? [])
              .filter((i) => i.vignette === undefined && (countByType.get(i.typeId) ?? 0) > removeBudgetFloor(recipeById.get(i.typeId)!))
              .sort((a, b) => {
                const ta = recipeById.get(a.typeId)?.triangleBudget ?? 0;
                const tb = recipeById.get(b.typeId)?.triangleBudget ?? 0;
                return tb - ta || comparePropInstances(a, b);
              });
            for (const victim of cand) {
              if (need <= 0) break;
              const vt = recipeById.get(victim.typeId)!;
              const at = out.indexOf(victim);
              if (at < 0) continue;
              out.splice(at, 1);
              countByType.set(victim.typeId, (countByType.get(victim.typeId) ?? 0) - 1);
              triByChunk.set(key, (triByChunk.get(key) ?? 0) - vt.triangleBudget);
              countByChunk.set(key, (countByChunk.get(key) ?? 0) - 1);
              need -= vt.triangleBudget;
            }
            if (need > 0) break; // dieser Chunk gibt nicht her → nächster
          }
          const scale = recipe.placement.scaleJitter[0] +
            (recipe.placement.scaleJitter[1] - recipe.placement.scaleJitter[0]) * hash3(lx + 7, ly + 11, seedR);
          const rotDeg = recipe.placement.rotJitterDeg * hash3(lx + 13, ly + 17, seedR);
          out.push({
            typeId: recipe.id,
            x: wx,
            y: wy,
            scale,
            rotDeg,
            castsShadow: recipe.heightM * scale > SHADOW_HEIGHT_M,
          });
          pushPos(byType, recipe.id, wx, wy);
          guaranteed.push({ x: wx, y: wy });
          countByType.set(recipe.id, (countByType.get(recipe.id) ?? 0) + 1);
          triByChunk.set(key, (triByChunk.get(key) ?? 0) + recipe.triangleBudget);
          countByChunk.set(key, (countByChunk.get(key) ?? 0) + 1);
          placed = true;
      }
      if (placed) guaranteePlaced++;
    }
  }
}

/**
 * Platziert die Instanzen eines Sets über ein Chunk-Feld (Row-major, wie
 * generateChunks). Karte 7 (Zielbild F7): Vignetten + freie Mitte + Dichte-
 * Gradient sind DEFAULT — gleicher 3-Argument-Aufruf wie bisher liefert die
 * gerahmte Komposition (Konsum in propsGltf.ts ohne Änderung). Für A/B und
 * Bestands-Verhalten: opts { vignettes:false, scatterGradient:false,
 * freeRadiusM:0 } = exakter Legacy-Pfad.
 */
export function placeProps(field: ChunkTerrain[], seed: number, set: PropSet, opts?: PlacementOptions): PropInstance[] {
  const out: PropInstance[] = [];

  if (opts?.vignettes === false) {
    // Legacy: keine Vignetten, keine freie Mitte, kein Gradient.
    for (const chunk of field) out.push(...placePropsForChunk(chunk, seed, set));
    out.sort(comparePropInstances);
    return out;
  }

  // Feldgrenzen → Spawn-Default „Feldmitte“ + globale Kapellen-Site.
  let minCX = Infinity, minCY = Infinity, maxCX = -Infinity, maxCY = -Infinity;
  for (const c of field) {
    if (c.cx < minCX) minCX = c.cx;
    if (c.cy < minCY) minCY = c.cy;
    if (c.cx > maxCX) maxCX = c.cx;
    if (c.cy > maxCY) maxCY = c.cy;
  }
  const nCX = maxCX - minCX + 1;
  const nCY = maxCY - minCY + 1;
  const o = opts ?? {};
  const spawnX = o.spawnX ?? (minCX + nCX / 2) * CHUNK_SIZE;
  const spawnY = o.spawnY ?? (minCY + nCY / 2) * CHUNK_SIZE;
  const GRID = VIGNETTE_SITE_GRID_M;
  const PER_CHUNK = CHUNK_SIZE / GRID;
  const seedVig = (seed ^ Math.imul(hashStr("vig:" + set.id), 0x9e3779b1)) | 0;
  const chapelI = minCX * PER_CHUNK + Math.floor(hash3(31, 17, seedVig) * (nCX * PER_CHUNK));
  const chapelJ = minCY * PER_CHUNK + Math.floor(hash3(73, 29, seedVig) * (nCY * PER_CHUNK));

  // K2 (m11-look-lichtung-komposition): Default-Dichtefeld. Das Kompositions-
  // Feld wird aus Seed + Feldkante + Anker gebaut (Memo, identisch für Moor- und
  // Ruinen-Set) — Cluster groß-mittel-klein, Randverdichtung, kahl auf
  // Lichtung/Pfad. `densityAt` explizit überschreibbar (A/B-Messung).
  const composition = getComposition({
    seed,
    fieldM: nCX * CHUNK_SIZE,
    anchor: { x: spawnX, z: spawnY },
  });

  const internal: InternalOptions = {
    vignettes: true,
    freeRadiusM: o.freeRadiusM ?? VIGNETTE_FREE_M,
    scatterGradient: o.scatterGradient !== false,
    spawnX,
    spawnY,
    field,
    chapelI,
    chapelJ,
    densityAt: o.densityAt ?? ((x, y) => placementDensity(x, y, composition)),
  };
  for (const chunk of field) out.push(...placePropsForChunk(chunk, seed, set, internal));
  // Präsenz-Garantie: kein Rezept verschwindet feldweit (Default-Pfad).
  placePresenceGuarantee(field, seed, set, out, internal);
  // Auch feldweit sortieren → Reihenfolge unabhängig von der Chunk-Feld-Reihenfolge.
  out.sort(comparePropInstances);
  // K4b (m11-look-lichtung-komposition-r2): Landmark je Typ genau 1× feldweit.
  // Befund: mit der dünneren Kompositions-Streuung bleibt je Chunk mehr Rest-
  // Tri-Budget übrig, wodurch `triLoad + triangleBudget` die Statue bis zu 3×
  // durchließ (Kontrakt der Sight-/Wisp-Pins: "je 1 Instanz"). Das ist die
  // minimale Entkopplung; die volle Entkopplung (Landmarks in eigenem Pass
  // außerhalb des Tri-Budgets) ist Folgekarte "Landmark-Platzierung vom Budget
  // entkoppeln". Deterministisch: `out` ist sortiert, es bleibt die erste.
  const seenLandmark = new Set<string>();
  return rejectFeldrandMarge(
    out.filter((p) => {
      if (!RUIN_LANDMARK_TYPE_IDS.includes(p.typeId)) return true;
      if (seenLandmark.has(p.typeId)) return false;
      seenLandmark.add(p.typeId);
      return true;
    }),
    field,
  );
}

/**
 * Feldrand-Marge (m) — Lane m11-worldgen-props-placeprops-marge (K2, #24906):
 * placeProps-Instanzen bleiben ≥ 1,5 m von allen 4 Feldkanten entfernt, analog
 * `PROP_FELDRAND_MARGE_M` in src/render3d/propsGltf.ts (placeInstances/Extras,
 * Lane m11-render3d-props-feldrand-abstand). Grund: die Barrier-Wände stehen auf
 * der Feldflucht — Instanzen im Randband klemmen in/über die Wand (Empirie:
 * ruin_chapel_wall, Worldgen-Basis 126.727/6.965, gerendert 128.61/9.03 —
 * Vorher-Beleg ~/games/.evidence/m11-worldgen-props-placeprops-marge/).
 *
 * Feldgrenzen: aus den Extremen des übergebenen Chunk-Felds abgeleitet — das
 * Feld IST die Welt (Real-Fall: generateChunks(0, 0, 4, 4) = 128 m, identisch
 * zu `FIELD_M` in src/render3d/worldfield.ts). KEIN Import aus render3d
 * (Leitfaden-Regel: src/worldgen importiert nie Renderer-Module) und keine
 * Kopie der 128 als Zahl. Bei einer künftigen Vereinheitlichung kann render3d
 * `PROP_FELDRAND_MARGE_M` von HIER importieren (Richtung worldgen → render3d
 * ist erlaubt); propsGltf.ts liegt außerhalb des Claims dieser Lane.
 */
export const PROP_FELDRAND_MARGE_M = 1.5;

/** Feldgrenzen (Meter) aus den Chunk-Extremen des übergebenen Felds. */
function fieldBoundsM(field: ChunkTerrain[]): { minX: number; minZ: number; maxX: number; maxZ: number } {
  let minCX = Infinity, minCY = Infinity, maxCX = -Infinity, maxCY = -Infinity;
  for (const c of field) {
    if (c.cx < minCX) minCX = c.cx;
    if (c.cy < minCY) minCY = c.cy;
    if (c.cx > maxCX) maxCX = c.cx;
    if (c.cy > maxCY) maxCY = c.cy;
  }
  return {
    minX: minCX * CHUNK_SIZE,
    minZ: minCY * CHUNK_SIZE,
    maxX: (maxCX + 1) * CHUNK_SIZE,
    maxZ: (maxCY + 1) * CHUNK_SIZE,
  };
}

/** Instanz im 1,5-m-Randband (klemmt in/über eine Barrier-Wand) → verwerfen. */
function inFeldrandBand(x: number, y: number, b: { minX: number; minZ: number; maxX: number; maxZ: number }): boolean {
  const m = PROP_FELDRAND_MARGE_M;
  return x < b.minX + m || y < b.minZ + m || x > b.maxX - m || y > b.maxZ - m;
}

/**
 * Verwirft alle Instanzen im 1,5-m-Randband (K2). Deterministisch: reiner
 * Filter in stabiler Reihenfolge — gleicher Seed ⇒ gleiche Liste; Kernband-
 * Instanzen bleiben bitgleich (Test-Pin tests/worldgen-props-randmarge.test.ts).
 * `placePropsForChunk` selbst filtert bewusst NICHT: ein Einzel-Chunk kennt die
 * Feldgrenzen nicht; die Marge greift zentral in placeProps (Default- UND
 * Legacy-Bein) sowie in der Präsenz-Garantie (Guard im Kandidaten-Loop).
 */
function rejectFeldrandMarge(list: PropInstance[], field: ChunkTerrain[]): PropInstance[] {
  const b = fieldBoundsM(field);
  return list.filter((p) => !inFeldrandBand(p.x, p.y, b));
}

/**
 * Lane m11-render3d-wisp-ruinen-anker K1 (#23723): Anker-Quelle „sichtbare
 * Ruinen“ — rein lesender Export für die WISP-Cluster-Bindung in
 * `src/render3d/details.ts` (dort lag vorher der Zugriffslücke: Ruinen-
 * Positionen liegen in der props-Ebene, details.ts hatte keinen Zugriff).
 *
 * Definition „sichtbare Ruine“: die Ruinen-LANDMARKS — die handgebauten
 * Struktur-Typen des Ruinen-Sets (Statue, Brunnen, Treppe, Torbogen). Mauern,
 * Zäune, Gräber und Säulen sind Streu-Requisiten (densityPerChunk ≥ 2, oft
 * > 100 Instanzen feldweit) und tragen keine Cluster — bei Seed 1234 sind die
 * vier Landmark-Typen je genau 1× platziert (Präsenz-Garantie) und dadurch
 * feldweit sichtbar. `ruin_chapel_wall` bleibt bewusst DRAUSSEN: 6 Streu-
 * Instanzen, die Kapellen-Vignette hat in Seed 1234 nicht gezündet (keine
 * Kapellen-Site im Feld) — siehe docs/lanes/m11-render3d-wisp-ruinen-anker.md.
 *
 * Kein Verhalten geändert: die Funktion filtert/platziert nichts neu, sie
 * liest nur die übergebenen Instanzen (Platzierung bleibt placeProps).
 */
export const RUIN_LANDMARK_TYPE_IDS: readonly string[] = [
  "ruin_statue",
  "ruin_well",
  "ruin_stairs",
  "ruin_fallen_arch",
];

/** Ein Ruinen-Anker: Position + TypeId einer sichtbaren Ruine (lesend). */
export interface RuinAnchor {
  typeId: string;
  x: number;
  y: number;
}

/** Filtert die sichtbaren Ruinen-Landmarks aus einer Platzierungsliste
 *  (rein lesend, Ausgabe total-geordnet über (x, y, typeId) — gleicher
 *  Stil wie comparePropInstances, deterministisch ohne Scan-Bias). */
export function ruinLandmarks(props: readonly PropInstance[]): RuinAnchor[] {
  return props
    .filter((p) => RUIN_LANDMARK_TYPE_IDS.includes(p.typeId))
    .map((p) => ({ typeId: p.typeId, x: p.x, y: p.y }))
    .sort((a, b) => (a.x !== b.x ? (a.x < b.x ? -1 : 1) : a.y !== b.y ? (a.y < b.y ? -1 : 1) : a.typeId < b.typeId ? -1 : 0));
}
