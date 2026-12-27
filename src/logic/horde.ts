/**
 * K430/K523 HORDE LEBT: reine, deterministische Regeln fuer Angriffskreis,
 * Plaetze um die Heldin, Wesens-Streuung je Gegnernummer und atmende Wellen.
 *
 * K523: kein Zaun-Kreis mehr. Sechs Angriffsplaetze vorn (mit Streuung),
 * dahinter zwei lockere Reihen, die draengen/rempeln, und eine umkreisende
 * aeussere Bahn. Jeder Gegner hat aus seiner UID eine von drei Gangarten,
 * Neigung +-6 Grad, Tempo +-12 % und Groesse +-7 %. 60 % steigen aus dem
 * Boden (0,9-1,4 s), der Rest kommt aus dem Nebel gelaufen.
 *
 * Keine Phaser-/three-Abhaengigkeit, kein Zufallsstrom (nur Hash aus UID/Seed),
 * damit Laeufe bitgleich wiederholbar bleiben und der Wellen-RNG unberuehrt
 * bleibt. Einheiten: Meter (m) fuer Plaetze, Sekunden (s) fuer Zeiten.
 */

export const HORDE_MAX_ATTACKERS = 5;
export const HORDE_STAGGER_MIN_S = 0.15;
/** Obergrenze 0,283 s, damit die 60-Hz-Quantisierung (1/60 s) <= 0,3 s bleibt. */
export const HORDE_STAGGER_MAX_S = 0.283;
export const HORDE_RETRY_MIN_S = 1.0;
export const HORDE_RETRY_MAX_S = 2.0;

/** K523: vorn (Angriffsplaetze) 6, zwei lockere Reihen (10+12), Orbit (16). */
export const HORDE_FRONT_SLOTS = 6;
export const HORDE_ROW2_SLOTS = 10;
export const HORDE_ROW3_SLOTS = 12;
export const HORDE_ORBIT_SLOTS = 16;
/** Alte Namen bleiben als Bereichsgrenzen fuer Aufrufer/Tests erhalten. */
export const HORDE_INNER_SLOTS = HORDE_FRONT_SLOTS;
export const HORDE_OUTER_SLOTS = HORDE_ROW2_SLOTS + HORDE_ROW3_SLOTS;
export const HORDE_FLANK_RADIUS_M = 4.2;
export const HORDE_FLANK_MIN_DEG = 30;
export const HORDE_FLANK_MAX_DEG = 150;

/** K523: Tempo +-12 %, Groesse +-7 %, Neigung +-6 Grad, 3 Gangarten. */
export const HORDE_TEMPO_MIN = 0.88;
export const HORDE_TEMPO_MAX = 1.12;
export const HORDE_SIZE_MIN = 0.93;
export const HORDE_SIZE_MAX = 1.07;
export const HORDE_TILT_DEG = 6;
export const HORDE_GAIT_COUNT = 3;

/** Auftritt: 60 % aus dem Boden, Dauer 0,9-1,4 s, mindestens 3 m entfernt. */
export const HORDE_RISE_SHARE = 0.6;
export const HORDE_RISE_MIN_S = 0.9;
export const HORDE_RISE_MAX_S = 1.4;
export const HORDE_RISE_MIN_DIST_M = 3.0;
export const HORDE_RISE_MAX_DIST_M = 6.5;

/** Wellen-Atmung: Aufbau 2 s, Spitze 4 s (Soll 3-5 s), leicht 11 s (Soll 8-15 s). */
export const HORDE_BREATH_BUILD_S = 2.0;
export const HORDE_BREATH_PEAK_S = 4.0;
export const HORDE_BREATH_LIGHT_S = 11.0;
export const HORDE_BREATH_CYCLE_S =
  HORDE_BREATH_BUILD_S + HORDE_BREATH_PEAK_S + HORDE_BREATH_LIGHT_S;
export const HORDE_BREATH_PEAK_MUL = 1.168;
export const HORDE_BREATH_LIGHT_MUL = 0.930;

const TAU = Math.PI * 2;

/** 32-Bit-Mix (deterministisch, kein Math.random). */
function mix32(x: number): number {
  let h = x >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** 0..1 aus (uid, salt). */
export function hordeUnit(uid: number, salt: number): number {
  const u = Number.isFinite(uid) ? Math.floor(uid) : 0;
  return mix32((Math.imul(u + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0) / 4294967296;
}

/** 0..1 aus Platzindex und Salz (stabile Platzstreuung, kein RNG). */
function slotUnit(slot: number, salt: number): number {
  return mix32((Math.imul(slot + 17, 0x9e3779b1) ^ Math.imul(salt + 3, 0x85ebca6b)) >>> 0) / 4294967296;
}

export interface HordeTrait {
  /** Startphase 0..1 (Schrittphase, Weben, Haltungs-Saat). */
  phase: number;
  /** Tempo-Multiplikator 0.88..1.12. */
  tempo: number;
  /** Groessen-Multiplikator 0.93..1.07. */
  size: number;
  /** Koerperneigung in rad, +-6 Grad. */
  tilt: number;
  /** Gangart 0 = schlurft, 1 = humpelt, 2 = hastet. */
  gait: number;
}

/** Feste Eigenschaften je Gegnernummer (UID) — Lauf bleibt wiederholbar. */
export function hordeTrait(uid: number): HordeTrait {
  const phase = hordeUnit(uid, 1);
  const tempo = HORDE_TEMPO_MIN + hordeUnit(uid, 2) * (HORDE_TEMPO_MAX - HORDE_TEMPO_MIN);
  const size = HORDE_SIZE_MIN + hordeUnit(uid, 3) * (HORDE_SIZE_MAX - HORDE_SIZE_MIN);
  const tilt = (hordeUnit(uid, 4) * 2 - 1) * (HORDE_TILT_DEG * Math.PI) / 180;
  const gait = Math.min(HORDE_GAIT_COUNT - 1, Math.floor(hordeUnit(uid, 5) * HORDE_GAIT_COUNT));
  return { phase, tempo, size, tilt, gait };
}

/** K523: 60 % der neuen Gegner steigen aus dem Boden/Grab, Rest laeuft aus dem Nebel. */
export function hordeSpawnRise(uid: number): boolean {
  // Goldener Winkel: ueber jede Folge von UIDs exakt ~60 % (kein Drift).
  const u = Number.isFinite(uid) ? Math.floor(uid) : 0;
  const frac = (((u * 0.6180339887498949) % 1) + 1) % 1;
  return frac < HORDE_RISE_SHARE;
}

/** K523: Aufsteh-Dauer 0,9..1,4 s je Gegner. */
export function hordeRiseDuration(uid: number): number {
  return HORDE_RISE_MIN_S + hordeUnit(uid, 41) * (HORDE_RISE_MAX_S - HORDE_RISE_MIN_S);
}

/** Versatz bis zum naechsten Angriffsstart (0,15..0,283 s, deterministisch). */
export function hordeStagger(uid: number, seq: number): number {
  return HORDE_STAGGER_MIN_S + hordeUnit(uid, 100 + (seq & 0xffff)) * (HORDE_STAGGER_MAX_S - HORDE_STAGGER_MIN_S);
}

/** Wartezeit bis zur naechsten Angriffsfrage (1..2 s, deterministisch). */
export function hordeRetry(uid: number, seq: number): number {
  return HORDE_RETRY_MIN_S + hordeUnit(uid, 200 + (seq & 0xffff)) * (HORDE_RETRY_MAX_S - HORDE_RETRY_MIN_S);
}

/**
 * Wellen-Atmung: Aufbau (linear von leicht auf Spitze), Spitze 4 s, leicht
 * 11 s; Mittel ueber den 17-s-Zyklus ist auf 1,0 normiert, damit die
 * Gesamtzahl der Spawns und die Balance gleich bleiben. Phase aus dem Seed.
 */
export function hordeBreathMultiplier(t: number, seed: number): number {
  const offset = hordeUnit(seed >>> 0, 77) * HORDE_BREATH_CYCLE_S;
  let u = (t + offset) % HORDE_BREATH_CYCLE_S;
  if (u < 0) u += HORDE_BREATH_CYCLE_S;
  if (u < HORDE_BREATH_BUILD_S) {
    const k = u / HORDE_BREATH_BUILD_S;
    return HORDE_BREATH_LIGHT_MUL + (HORDE_BREATH_PEAK_MUL - HORDE_BREATH_LIGHT_MUL) * k;
  }
  u -= HORDE_BREATH_BUILD_S;
  if (u < HORDE_BREATH_PEAK_S) return HORDE_BREATH_PEAK_MUL;
  return HORDE_BREATH_LIGHT_MUL;
}

/** 60 % der neuen Gegner seitlich oder hinten (Low-Discrepancy ueber Index). */
export function hordeSpawnSideBack(spawnIndex: number): boolean {
  const frac = (spawnIndex * 0.6180339887498949) % 1;
  return frac < 0.6;
}

/**
 * Platzgeometrie um die Heldin (K523, kein Zaun-Kreis):
 *  - 0..5   Angriffsplaetze vorn: 6 Plaetze, Radius 1,10..1,42 m (gestreut),
 *           Winkel gestreut, leichte Wankbewegung (draengen).
 *  - 6..15  zweite Reihe (10): Radius 1,78..2,33 m, langsam drehend.
 *  - 16..27 dritte Reihe (12): Radius 2,50..3,20 m, gegenlaeufig.
 *  - 28..43 Orbit (16): umkreisen auf 3,2..4,0 m mit t*0.32.
 *  - ab 44  Flanken weiter aussen (3,2 m + Ringe).
 * Alle Radien sind je Platz gestreut, damit kein gleicher Abstand entsteht.
 */
export function hordeSlotPosition(
  slot: number,
  baseAngle: number,
  t: number,
  out: { x: number; y: number; radiusM: number },
): void {
  if (slot < HORDE_FRONT_SLOTS) {
    const j = slotUnit(slot, 1) * 2 - 1;
    const a = baseAngle + (slot / HORDE_FRONT_SLOTS) * TAU + j * 0.30
      + Math.sin(t * 0.35 + slot * 1.7) * 0.05;
    const radiusM = 1.26 + (slotUnit(slot, 2) * 2 - 1) * 0.16
      + Math.sin(t * 0.8 + slot * 2.3) * 0.04;
    out.x = Math.cos(a) * radiusM;
    out.y = Math.sin(a) * radiusM;
    out.radiusM = radiusM;
    return;
  }
  if (slot < HORDE_FRONT_SLOTS + HORDE_ROW2_SLOTS) {
    const k = slot - HORDE_FRONT_SLOTS;
    const j = slotUnit(slot, 3) * 2 - 1;
    const a = baseAngle + (k / HORDE_ROW2_SLOTS) * TAU + j * 0.28
      + Math.sin(t * 0.22 + slot * 1.3) * 0.06 + t * 0.05;
    const radiusM = 2.05 + (slotUnit(slot, 4) * 2 - 1) * 0.27
      + Math.sin(t * 0.6 + slot * 1.9) * 0.09;
    out.x = Math.cos(a) * radiusM;
    out.y = Math.sin(a) * radiusM;
    out.radiusM = radiusM;
    return;
  }
  if (slot < HORDE_FRONT_SLOTS + HORDE_ROW2_SLOTS + HORDE_ROW3_SLOTS) {
    const k = slot - HORDE_FRONT_SLOTS - HORDE_ROW2_SLOTS;
    const j = slotUnit(slot, 5) * 2 - 1;
    const a = baseAngle + (k / HORDE_ROW3_SLOTS) * TAU + j * 0.26
      + Math.sin(t * 0.18 + slot * 1.1) * 0.07 - t * 0.06;
    const radiusM = 2.85 + (slotUnit(slot, 6) * 2 - 1) * 0.35
      + Math.sin(t * 0.5 + slot * 1.7) * 0.11;
    out.x = Math.cos(a) * radiusM;
    out.y = Math.sin(a) * radiusM;
    out.radiusM = radiusM;
    return;
  }
  if (slot < HORDE_FRONT_SLOTS + HORDE_ROW2_SLOTS + HORDE_ROW3_SLOTS + HORDE_ORBIT_SLOTS) {
    const k = slot - HORDE_FRONT_SLOTS - HORDE_ROW2_SLOTS - HORDE_ROW3_SLOTS;
    const j = slotUnit(slot, 7) * 2 - 1;
    const a = baseAngle + (k / HORDE_ORBIT_SLOTS) * TAU + j * 0.18 + t * 0.32;
    const radiusM = 3.6 + (slotUnit(slot, 8) * 2 - 1) * 0.35
      + Math.sin(t * 0.45 + slot * 1.4) * 0.10;
    out.x = Math.cos(a) * radiusM;
    out.y = Math.sin(a) * radiusM;
    out.radiusM = radiusM;
    return;
  }
  const k = slot - HORDE_FRONT_SLOTS - HORDE_ROW2_SLOTS - HORDE_ROW3_SLOTS - HORDE_ORBIT_SLOTS;
  const side = k % 2 === 0 ? 1 : -1;
  const lane = Math.floor(k / 2);
  const deg = HORDE_FLANK_MIN_DEG
    + (lane % 4) * ((HORDE_FLANK_MAX_DEG - HORDE_FLANK_MIN_DEG) / 3);
  const ring = Math.floor(lane / 4);
  const radiusM = HORDE_FLANK_RADIUS_M + ring * 0.8
    + (slotUnit(slot, 9) * 2 - 1) * 0.25;
  const a = baseAngle + side * (deg * Math.PI) / 180;
  out.x = Math.cos(a) * radiusM;
  out.y = Math.sin(a) * radiusM;
  out.radiusM = radiusM;
}
