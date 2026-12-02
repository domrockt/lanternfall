/**
 * Komposition der Welt: Lichtungen, Pfadnetz, Relief, Rahmen (Lane
 * m11-look-lichtung-komposition, Hebel 1 der Landschafts-Leiter).
 *
 * Vorbild: `~/games/.lookdev/lookdev.js` (`clearing()` / `pathDist()` /
 * `heightAt()` / die Set-Dressing-Regel „Vegetation verdichtet sich zum Rand")
 * und `Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`.
 *
 * SSOT-Regel (Briefing): Die Placement-Regeln liegen im worldgen — NICHT
 * gleichmäßig streuen, sondern in Clustern groß-mittel-klein, mit Randrahmen.
 * Konsumenten:
 *   - `src/worldgen/props.ts`      → Platzierungsdichte + Randverdichtung
 *   - `src/render3d/worldfield.ts` → Relief (Mesh + heightNearest) + Matsch-Splat
 * Reines Modul: KEIN three-/Phaser-Import (Leitfaden §2 — worldgen importiert
 * nie Renderer). Alles deterministisch aus (Weltposition, Seed): gleicher Seed →
 * bitgleiche Lichtungen, Pfade und Gewichte.
 *
 * Form (aus dem Lookdev übernommen, auf das 128-m-Weltfeld skaliert):
 *   - Lichtung: Radius ~5 m, Rand rau (Noise ±1,2 m), Mitte 0,18 m tiefer.
 *   - Raster: ~34 m Abstand (±4 m Jitter → 26–42 m), Start-Lichtung = Anker.
 *   - Pfad: verbindet die Lichtungen (MST) + Fokus-Punkte (Ruine/Kapelle),
 *     1,1 m Kern, weiche Kante bis 2,1 m, 0,16 m tiefe Spur.
 *   - Rahmen: Band um den Lichtungsrand (0…5,5 m), das die Vegetationsdichte
 *     nach oben zieht (Konsum: `src/worldgen/placement.ts`).
 */

import { fbm, hash2 } from "./noise";

// --- Konstanten (VOR der Messung fixiert, Lane-Doku K1) ---------------------

/** Lichtungs-Radius (m) — „etwa 5 m", Lookdev clearing() ≈ 5,2 m. */
export const CLEARING_RADIUS_M = 5;
/** Radius-Jitter (m): Rand bleibt unregelmäßig, Mitte liest als Fläche. */
export const CLEARING_RADIUS_JITTER_M = 0.6;
/** Rasterweite der Lichtungen (m) — Briefing „alle ~25–40 m". */
export const CLEARING_SPACING_M = 34;
/** Positions-Jitter je Rasterpunkt (m): 26–42 m Abstand (≥ 25 m Korridor). */
export const CLEARING_JITTER_M = 4;
/** Kleinster erlaubter Abstand zweier Lichtungen (m) — Design-Korridor. */
export const CLEARING_MIN_GAP_M = 25;
/** Größter erlaubter Abstand für eine Pfad-Verbindung (m). */
export const CLEARING_MAX_LINK_M = 48;
/** Rand-Ausfransung der Lichtung (m, ±Noise). */
export const CLEARING_EDGE_NOISE_M = 1.2;
/** Senke der Lichtungsmitte (m) — Lookdev 0,18 m. */
export const CLEARING_RELIEF_M = 0.18;
/** Senke der Pfadspur (m) — Lookdev 0,16 m. */
export const PATH_RELIEF_M = 0.16;
/** Pfad-Kern (voller Matsch) bis zu diesem Abstand (m). */
export const PATH_CORE_M = 1.1;
/** Pfad-Gewicht 0 ab diesem Abstand (m) — weiche Kante. */
export const PATH_FADE_M = 2.1;
/** Quer-Wobble der Pfadkante (m, ±Noise). */
export const PATH_WOBBLE_M = 0.55;
/** Halbbreite des Randrahmens (m) um den Lichtungsrand. */
export const RIM_BAND_M = 5.5;

/** Punkt in Welt-Metern (XZ-Ebene). */
export interface Point2 {
  x: number;
  z: number;
}

/** Eine Lichtung: Zentrum + Radius. */
export interface Clearing extends Point2 {
  r: number;
}

/** Ein Pfad-Segment (Polyline-Stück) in Welt-Metern. */
export interface PathSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

/** Eingabe des Kompositions-Felds. */
export interface CompositionInput {
  seed: number;
  /** Kantenlänge des Weltfelds (m) — 128 im Spiel. */
  fieldM: number;
  /** Anker/Startposition des Spielers — liegt garantiert in einer Lichtung. */
  anchor: Point2;
  /** Fokus-Punkte (Ruine/Kapelle/Laternenpfahl), die ein Pfad erreicht. */
  focal?: Point2[];
  /** Begehbarkeits-Test (Zellmaske des worldgen). Fehlt er, bleibt alles. */
  isWalkable?: (x: number, z: number) => boolean;
}

/** Kompositions-Feld — reine Lese-Funktionen über die gebaute Geometrie. */
export interface CompositionField {
  readonly seed: number;
  readonly fieldM: number;
  readonly clearings: readonly Clearing[];
  readonly segments: readonly PathSegment[];
  /** 0..1 Matsch-Gewicht (Lichtung + Pfad) an Weltposition. */
  weight(x: number, z: number): number;
  /** 0..0,18 m Absenkung des Bodens (Lichtung/Pfad) an Weltposition. */
  relief(x: number, z: number): number;
  /** 0..1 Randrahmen (Vegetationsverdichtung) an Weltposition. */
  rim(x: number, z: number): number;
  /** Abstand zur nächsten Lichtungskante (m, negativ = innen). */
  clearingDistance(x: number, z: number): number;
  /** Abstand zur nächsten Pfadspur (m, < PATH_CORE_M = Kern). */
  pathDistance(x: number, z: number): number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function smoothstep(e0: number, e1: number, x: number): number {
  if (e0 === e1) return x < e0 ? 0 : 1;
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Quadratischer Abstand Punkt→Segment (kein sqrt im Hot-Path). */
function segmentDist2(px: number, pz: number, s: PathSegment): number {
  const vx = s.bx - s.ax;
  const vz = s.bz - s.az;
  const wx = px - s.ax;
  const wz = pz - s.az;
  const len2 = vx * vx + vz * vz;
  let t = len2 > 0 ? (wx * vx + wz * vz) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = wx - vx * t;
  const dz = wz - vz * t;
  return dx * dx + dz * dz;
}

// --- Bau ---------------------------------------------------------------------

/**
 * Baut das Kompositions-Feld. Determinismus: alle Zufallszahlen aus
 * `hash2(i, j, seed ^ Salz)`; kein Rng-Zustand. Die Lichtung am nächsten zum
 * Anker WIRD der Anker (Startposition liegt per Konstruktion in einer Lichtung).
 */
export function buildComposition(input: CompositionInput): CompositionField {
  const { seed, fieldM, anchor } = input;
  const isWalkable = input.isWalkable;

  // 1) Jittertes Raster über das Feld (symmetrisch, 4×4 bei 128 m).
  const n = Math.max(1, Math.floor(fieldM / CLEARING_SPACING_M));
  const start = (fieldM - n * CLEARING_SPACING_M) / 2;
  const cells: Array<{ x: number; z: number; r: number; i: number; j: number }> = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const jx = (hash2(i * 7 + 1, j * 5 + 3, seed ^ 0xa1c0de) - 0.5) * 2 * CLEARING_JITTER_M;
      const jz = (hash2(i * 3 + 5, j * 11 + 7, seed ^ 0x5eed77) - 0.5) * 2 * CLEARING_JITTER_M;
      const x = Math.min(fieldM - 2, Math.max(2, start + i * CLEARING_SPACING_M + jx));
      const z = Math.min(fieldM - 2, Math.max(2, start + j * CLEARING_SPACING_M + jz));
      const r = CLEARING_RADIUS_M + (hash2(i + 13, j + 17, seed ^ 0xb0b5) - 0.5) * 2 * CLEARING_RADIUS_JITTER_M;
      cells.push({ x, z, r, i, j });
    }
  }

  // 2) Anker-Lichtung: nächste Rasterzelle zum Anker wird der Anker selbst.
  let nearest = 0;
  let best = Infinity;
  for (let k = 0; k < cells.length; k++) {
    const d = (cells[k].x - anchor.x) ** 2 + (cells[k].z - anchor.z) ** 2;
    if (d < best) {
      best = d;
      nearest = k;
    }
  }
  if (cells.length > 0) {
    cells[nearest] = { ...cells[nearest], x: anchor.x, z: anchor.z };
  }

  // 3) Nicht begehbare Zentren verwerfen (Wasser/Klippe/Fels) — die
  //    Anker-Lichtung bleibt (der Anker ist per Definition begehbar).
  const kept = cells.filter((c, k) => {
    if (k === nearest) return true;
    return !isWalkable || isWalkable(c.x, c.z);
  });

  // 4) Mindestabstand erzwingen (Design-Korridor 25 m): deterministisch in
  //    Raster-Reihenfolge, Anker gewinnt immer (steht deshalb vorn).
  const anchorCell = cells[nearest];
  const ordered = cells.length > 0
    ? [anchorCell, ...kept.filter((c) => c !== anchorCell)]
    : kept;
  const clearings: Clearing[] = [];
  for (const c of ordered) {
    let clash = false;
    for (const other of clearings) {
      const d = Math.hypot(other.x - c.x, other.z - c.z);
      if (d < CLEARING_MIN_GAP_M) {
        clash = true;
        break;
      }
    }
    if (!clash) clearings.push({ x: c.x, z: c.z, r: c.r });
  }

  // 5) Pfadnetz: minimale Spannbaum-Verbindung (Kruskal) bis CLEARING_MAX_LINK_M,
  //    danach je Fokus-Punkt eine Verbindung zur nächsten Lichtung.
  const segments: PathSegment[] = [];
  const parent = clearings.map((_, k) => k);
  const find = (k: number): number => {
    let r = k;
    while (parent[r] !== r) r = parent[r];
    while (parent[k] !== r) {
      const next = parent[k];
      parent[k] = r;
      k = next;
    }
    return r;
  };
  const edges: Array<{ a: number; b: number; d: number }> = [];
  for (let a = 0; a < clearings.length; a++) {
    for (let b = a + 1; b < clearings.length; b++) {
      const d = Math.hypot(clearings[a].x - clearings[b].x, clearings[a].z - clearings[b].z);
      if (d <= CLEARING_MAX_LINK_M) edges.push({ a, b, d });
    }
  }
  edges.sort((p, q) => (p.d !== q.d ? p.d - q.d : p.a !== q.a ? p.a - q.a : p.b - q.b));
  let edgeNo = 0;
  for (const e of edges) {
    const ra = find(e.a);
    const rb = find(e.b);
    if (ra === rb) continue;
    parent[ra] = rb;
    pushWobbledPath(segments, clearings[e.a], clearings[e.b], seed, edgeNo++);
  }
  for (const f of input.focal ?? []) {
    let idx = -1;
    let bd = Infinity;
    for (let k = 0; k < clearings.length; k++) {
      const d = Math.hypot(clearings[k].x - f.x, clearings[k].z - f.z);
      if (d < bd) {
        bd = d;
        idx = k;
      }
    }
    if (idx >= 0 && bd <= CLEARING_MAX_LINK_M * 1.5) {
      pushWobbledPath(segments, clearings[idx], { x: f.x, z: f.z }, seed, edgeNo++);
    }
  }

  // --- Lese-Funktionen ------------------------------------------------------

  const radiusAt = (c: Clearing, x: number, z: number): number =>
    c.r + (fbm(x * 0.28, z * 0.28, seed ^ 0xc1ea, 2) - 0.5) * 2 * CLEARING_EDGE_NOISE_M;

  const clearingDistance = (x: number, z: number): number => {
    let d = Infinity;
    for (const c of clearings) {
      const dist = Math.hypot(x - c.x, z - c.z) - radiusAt(c, x, z);
      if (dist < d) d = dist;
    }
    return d;
  };

  const pathDistance = (x: number, z: number): number => {
    let d2 = Infinity;
    for (const s of segments) {
      const d = segmentDist2(x, z, s);
      if (d < d2) d2 = d;
    }
    const d = Math.sqrt(d2);
    return d - (fbm(x * 0.35, z * 0.35, seed ^ 0x9a7e, 2) - 0.5) * 2 * PATH_WOBBLE_M;
  };

  const weight = (x: number, z: number): number => {
    const cd = clearingDistance(x, z);
    const cw = 1 - smoothstep(-0.2, 1.2, cd);
    const pd = pathDistance(x, z);
    const pw = 1 - smoothstep(PATH_CORE_M, PATH_FADE_M, pd);
    return clamp01(Math.max(cw, pw));
  };

  const relief = (x: number, z: number): number => {
    const cd = clearingDistance(x, z);
    let h = 0;
    if (cd < 1.5) h = CLEARING_RELIEF_M * Math.min(1, (1.5 - cd) / 2.5);
    const pd = pathDistance(x, z);
    if (pd < PATH_CORE_M + 0.2) h = Math.max(h, PATH_RELIEF_M * (1 - Math.max(0, pd) / (PATH_CORE_M + 0.2)));
    return h;
  };

  const rim = (x: number, z: number): number => {
    // Band um den Lichtungsrand: Maximum bei cd ≈ RIM_BAND/2, 0 in der Mitte
    // (0,5 m Puffer) und am Band-Ende.
    const cd = clearingDistance(x, z);
    let band = 0;
    if (cd > 0.5 && cd < RIM_BAND_M) {
      const t = (cd - 0.5) / (RIM_BAND_M - 0.5);
      band = Math.sin(Math.PI * t);
    }
    // Pfadkante bekommt denselben Rahmen (Blickführung): 1,2–4,2 m neben der Spur.
    const pd = pathDistance(x, z);
    if (pd > PATH_CORE_M && pd < PATH_FADE_M + 2.5) {
      const t = (pd - PATH_CORE_M) / (PATH_FADE_M + 2.5 - PATH_CORE_M);
      band = Math.max(band, Math.sin(Math.PI * t) * 0.8);
    }
    // Rau machen (Cluster-Noise): kein glatter Ring.
    const ragged = 0.7 + 0.6 * fbm(x * 0.22 + 3.1, z * 0.22 - 7.7, seed ^ 0x71b0, 2);
    return clamp01(band * ragged);
  };

  return {
    seed,
    fieldM,
    clearings,
    segments,
    weight,
    relief,
    rim,
    clearingDistance,
    pathDistance,
  };
}

/**
 * Teilt eine Verbindung in 3 gewundene Segmente (Quer-Offset aus dem Seed).
 * Sichtbar: der Pfad läuft nicht schnurgerade wie ein Lineal.
 */
function pushWobbledPath(
  out: PathSegment[],
  a: Point2,
  b: Point2,
  seed: number,
  index: number,
): void {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  const px = -dz / len;
  const pz = dx / len;
  const pts: Point2[] = [a];
  for (let k = 1; k <= 2; k++) {
    const t = k / 3;
    const off = (hash2(index * 3 + k, 19, seed ^ 0x3a7b) - 0.5) * 2 * 2.2;
    pts.push({ x: a.x + dx * t + px * off, z: a.z + dz * t + pz * off });
  }
  pts.push(b);
  for (let k = 0; k < pts.length - 1; k++) {
    out.push({ ax: pts[k].x, az: pts[k].z, bx: pts[k + 1].x, bz: pts[k + 1].z });
  }
}

// --- Memo (ein Feld je Seed/Geometrie) ---------------------------------------

const memo = new Map<string, CompositionField>();

/**
 * Kompositions-Feld mit Cache. Der Begehbarkeits-Test geht NICHT in den
 * Cache-Schlüssel ein: beide Aufrufer (worldgen/props und render3d/worldfield)
 * lesen dieselbe Zellmaske (SSOT worldgen/terrain.ts) — gleiches Ergebnis.
 */
export function getComposition(input: CompositionInput): CompositionField {
  const key = [
    input.seed,
    input.fieldM,
    Math.round(input.anchor.x * 1000) / 1000,
    Math.round(input.anchor.z * 1000) / 1000,
    (input.focal ?? []).map((f) => `${Math.round(f.x)},${Math.round(f.z)}`).join(";"),
  ].join("|");
  const hit = memo.get(key);
  if (hit) return hit;
  const built = buildComposition(input);
  memo.set(key, built);
  return built;
}
