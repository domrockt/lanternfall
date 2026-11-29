/**
 * Matschpfad durch die Lichtung (Grafik-Todo 1.2, Lane m11-worldgen-matschpfad).
 *
 * Reines Geometrie-Modul: KEIN three-/Phaser-Import (Leitfaden — worldgen
 * importiert nie Renderer). Die Render-Verdrahtung liegt in
 * src/render3d/worldfield.ts (Splat-Gewichte + aPath-Attribut).
 *
 * Determinismus: Alle Werte aus einem 32-Bit-Hash (hash01) mit Seed-Salz —
 * kein Rng ohne Seed-Bindung. Gleicher Seed → bitgleiche Polylines und
 * Pfad-Gewichte (Test-Pin in tests/worldgen-matschpfad.test.ts).
 *
 * Topologie: Der Spawnpunkt ist der Feld-Anker (≈ Feld-Zentrum,
 * findWalkableAnchor in render3d/worldfield). Feste "Boss-Areale" gibt es im
 * Worldgen nicht (Bosse spawnen im Sim-Ring um den Spieler) — der Pfad läuft
 * daher als gewundener Haupt-Streifen vom Zentrum zum Lichtungsrand plus zwei
 * Seitenarme (Anbindungs-Richtungen zum Feldrand, aus denen Wellen/Bosse
 * anlaufen). Der Streifen ist der sichtbar abweichende Schlamm-Pfad durch die
 * Lichtung ("Läuft-Strecke").
 */

/** Pfad-Salz (Sub-Key-Domäne, unabhängig von Boden-Pools/Vignetten). */
export const PATH_SEED_SALT = 0x0dad1234;

/** Voller Pfad-Gewicht (1) bis zu diesem Abstand von der Spur (m). */
export const PATH_CORE_M = 1.2;
/** 0 Pfad-Gewicht ab diesem Abstand von der Spur (m) — weiche Kante. */
export const PATH_FADE_M = 2.2;

/** Quer-Wobble des Haupt-Pfads (m, Amplitude), Frequenz + Phase je Seed. */
export const PATH_WOBBLE_MAIN_M = 7;
/** Quer-Wobble der Seitenarme (m). */
export const PATH_WOBBLE_BRANCH_M = 4;

/** Punkt in Welt-Metern (XZ-Ebene). */
export interface PathPt {
  x: number;
  z: number;
}

/** Eine Polyline des Pfad-Korridors (Hauptpfad oder Seitenarm). */
export type PathPolyline = PathPt[];

export interface PathCorridors {
  /** Hauptpfad: Spawnpunkt (Feld-Zentrum) → Lichtungsrand. */
  main: PathPolyline;
  /** Seitenarme: Zweige vom Hauptpfad zum Feldrand (Boss-/Wellen-Richtungen). */
  branches: PathPolyline[];
}

/** Spine-Sampling-Dichte (Punkte je Polyline; Abstand ≈ Länge/SAMPLES). */
export const PATH_SPINE_SAMPLES = 28;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Lokaler 32-Bit-Hash → [0, 1) (deterministisch, eigene Salz-Domäne). */
export function pathHash(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** 1D-Value-Noise (glatt interpoliert) auf Basis von pathHash. */
function vnoise1(t: number, s: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const a = pathHash(i, 0, s);
  const b = pathHash(i + 1, 0, s);
  const w = f * f * (3 - 2 * f);
  return a + (b - a) * w;
}

/** Radialer Value-Noise (2D→1D über Winkel), für Seed-gebundene Winkel. */
function noiseAngle(angle: number, s: number): number {
  const t = (angle / (Math.PI * 2)) * 1024;
  const i = Math.floor(t);
  const f = t - i;
  const a = pathHash(i, 1, s);
  const b = pathHash(i + 1, 1, s);
  const w = f * f * (3 - 2 * f);
  return a + (b - a) * w;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/**
 * Spur-Punkte einer gewundenen Linie vom Zentrum zum Rand:
 * gerade Achse Zentrum→Randpunkt, quer versetzt mit Seed-Noise
 * (Envelope sin(π·t) — Endpunkte bleiben angesetzt).
 */
function spine(
  cx: number,
  cz: number,
  angle: number,
  lengthM: number,
  wobbleM: number,
  seed: number,
  salt: number,
): PathPolyline {
  const dirX = Math.cos(angle);
  const dirZ = Math.sin(angle);
  const perpX = -dirZ;
  const perpZ = dirX;
  const freq = 1.6 + pathHash(salt, 2, seed) * 1.2; // 1.6–2.8 Wellen über die Länge
  const phase = pathHash(salt, 3, seed) * 16;
  const pts: PathPolyline = [];
  for (let i = 0; i <= PATH_SPINE_SAMPLES; i++) {
    const t = i / PATH_SPINE_SAMPLES;
    const env = Math.sin(Math.PI * t); // 0 an beiden Enden
    const wob = (vnoise1(t * freq + phase, seed ^ salt) - 0.5) * 2 * wobbleM * env;
    pts.push({
      x: cx + dirX * lengthM * t + perpX * wob,
      z: cz + dirZ * lengthM * t + perpZ * wob,
    });
  }
  return pts;
}

/** Cache je `${seed}:${fieldM}` — Polylines sind rein seed-abhängig. */
const corridorCache = new Map<string, PathCorridors>();

/**
 * Pfad-Korridore für einen Seed: Hauptpfad Zentrum→Rand plus zwei Seitenarme.
 * Deterministisch: gleicher Seed → bitgleiches Ergebnis (Deep-Equal-Test-Pin).
 */
export function pathCorridors(seed: number, fieldM: number): PathCorridors {
  const key = `${seed}:${fieldM}`;
  const hit = corridorCache.get(key);
  if (hit) return hit;

  const cx = fieldM / 2;
  const cz = fieldM / 2;
  const rim = fieldM / 2 - 5; // Rand-SAUM frei lassen (nicht bis an die Kante)
  const s = seed ^ PATH_SEED_SALT;

  // Haupt-Richtung: Seed-gebundener Winkel in der +z-Halbebene (30°–120° →
  // dirZ ≥ 0.5). Die Game-Kamera blickt +z (CAM_SETUP game: Kamera hinter dem
  // Spieler bei sz − cos(tilt)·dist) — K2-Befund: bei freiem Winkel (163,7° bei
  // Seed 1234) lief der Pfad SEITLICH vom Spawnpunkt weg und war im Nah-Shot
  // unsichtbar. So läuft die Läuft-Strecke VOR den Spieler.
  const mainAngle = 0.52 + pathHash(1, 5, s) * 1.57;
  const main = spine(cx, cz, mainAngle, rim, PATH_WOBBLE_MAIN_M, s, 0x1a1a);

  // Seitenarme: zweigen bei t=0.30/0.62 vom Hauptpfad ab (±55–75°, Seed-Wurf)
  // und laufen kürzer zum Rand (Boss-/Wellen-Anbindungs-Richtungen).
  const branches: PathPolyline[] = [];
  for (let b = 0; b < 2; b++) {
    const t0 = b === 0 ? 0.3 : 0.62;
    const idx = Math.round(t0 * PATH_SPINE_SAMPLES);
    const p = main[idx];
    const p2 = main[Math.min(PATH_SPINE_SAMPLES, idx + 2)];
    const base = Math.atan2(p2.z - p.z, p2.x - p.x);
    const side = b === 0 ? 1 : -1;
    const turn = (55 + pathHash(7 + b, 9, s) * 20) * (Math.PI / 180) * side;
    const len = (fieldM / 2) * (0.5 + pathHash(11 + b, 13, s) * 0.25);
    branches.push(spine(p.x, p.z, base + turn, len, PATH_WOBBLE_BRANCH_M, s, 0x2b2b + b));
  }

  const out = { main, branches };
  corridorCache.set(key, out);
  return out;
}

/** Abstand Punkt→Strecke (m). */
function segDist(px: number, pz: number, a: PathPt, b: PathPt): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - a.x) * dx + (pz - a.z) * dz) / l2 : 0;
  t = clamp01(t);
  const qx = a.x + dx * t - px;
  const qz = a.z + dz * t - pz;
  return Math.hypot(qx, qz);
}

/** Abstand Punkt→Polyline (m, min über Segmente). */
export function polylineDist(px: number, pz: number, line: PathPolyline): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const d = segDist(px, pz, line[i], line[i + 1]);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Pfad-Gewicht [0..1] an Weltposition: 1 im Kern (≤ PATH_CORE_M), weich → 0
 * am Rand (PATH_FADE_M), Maximum über alle Spuren. Rein geometrisch — die
 * Wasser-/Fels-Entscheidung trifft der Aufrufer (Splat-Klassen).
 */
export function pathWeight(wx: number, wz: number, seed: number, fieldM: number): number {
  const c = pathCorridors(seed, fieldM);
  let w = 0;
  for (let i = 0; i + 1 < c.main.length; i++) {
    const d = segDist(wx, wz, c.main[i], c.main[i + 1]);
    const v = 1 - smoothstep(PATH_CORE_M, PATH_FADE_M, d);
    if (v > w) w = v;
    if (w >= 1) return 1;
  }
  for (const br of c.branches) {
    for (let i = 0; i + 1 < br.length; i++) {
      const d = segDist(wx, wz, br[i], br[i + 1]);
      const v = 1 - smoothstep(PATH_CORE_M, PATH_FADE_M, d);
      if (v > w) w = v;
      if (w >= 1) return 1;
    }
  }
  return w;
}

/**
 * Längs-Position auf dem Hauptpfad für Kamera-Verlauf/Probe: Punkt bei t∈[0,1]
 * der Hauptspur (Seed-identisch mit pathWeight).
 */
export function pathMainPoint(t: number, seed: number, fieldM: number): PathPt {
  const c = pathCorridors(seed, fieldM);
  const tt = clamp01(t) * PATH_SPINE_SAMPLES;
  const i = Math.min(PATH_SPINE_SAMPLES - 1, Math.floor(tt));
  const f = tt - i;
  const a = c.main[i];
  const b = c.main[i + 1];
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
}
