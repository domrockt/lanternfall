/**
 * K341: Haltabstand und Koerperradien der Gegner fuer den echten Spiellauf.
 *
 * Koerperradius = halbe echte Modellbreite (public/v2/figures3d/<id>/model.glb,
 * gemessen in docs/v3/MODELL-METRIKEN.json, Feld ist.breite). Bewusst NICHT
 * der alte 2D-Trefferradius aus src/data/enemies.ts (radius in px).
 *
 * Haltabstand = Koerperradius Mira (0,35 m) + Koerperradius Gegner + 0,15 m.
 * Grosse Gegner und Bosse stehen dadurch entsprechend weiter entfernt.
 */

/** Koerperradius Mira (Vorgabe K341, Meter). */
export const MIRA_BODY_RADIUS_M = 0.35;
/** Luft zwischen den Koerpern am Haltabstand (Meter). */
export const HALT_GAP_M = 0.15;
/** Ab Haltabstand + diesem Weg wird gebremst (Meter). */
export const BRAKE_DIST_M = 0.4;
/** Verzoegerung, mit der Gegner einer weglaufenden Mira folgen (Sekunden). */
export const FOLLOW_DELAY_S = 0.15;
/** Hoechste Geschwindigkeit, mit der Gegner weich weggeschoben werden (m/s). */
export const PUSH_MAX_SPEED_MPS = 2.0;
/** Zweite Reihe: Abstand hinter dem Haltabstand (Meter). */
export const SECOND_ROW_GAP_M = 0.5;
/** Mindestabstand untereinander = Faktor * Summe der Koerperradien. */
export const ENEMY_MIN_SEP_FACTOR = 0.8;
/** Weiches Loesungsziel mit etwas Reserve gegen die 20-%-Grenze. */
export const ENEMY_SEP_TARGET_FACTOR = 1.05;
/** Zielpunkt (Ringplatz) hoechstens alle 0,3 s neu waehlen. */
export const RETARGET_INTERVAL_S = 0.3;
/** Toleranz fuer "steht am Haltabstand" (Meter). */
export const HALT_STAND_TOL_M = 0.15;
/** K341-FUND: gezeichneter Koerper nie naeher als dieser Anteil der Radius-Summe. */
export const MIN_DRAW_SEP_FACTOR = 0.8;
/** K341-FUND: Waechter meldet erst, wenn ein lebender Gegner laenger als
 *  diese Zeit naeher als WATCHDOG_SEP_FACTOR * Radius-Summe gezeichnet wird. */
export const WATCHDOG_SEP_FACTOR = 0.6;
export const WATCHDOG_HOLD_S = 0.3;

/** Halbe Modellbreite in Metern (docs/v3/MODELL-METRIKEN.json, public-Modelle). */
const BODY_RADIUS_M: Record<string, number> = {
  bog_rat: 0.155,
  wisp: 0.202,
  mudling: 0.3555,
  crow: 0.5175,
  bogzombie: 0.542,
  toad: 0.3755,
  skeleton: 0.573,
  bat: 0.5045,
  ghoul: 0.612,
  witchling: 0.6595,
  slime: 0.427,
  scarecrow: 0.9415,
  wolf: 0.329,
  banshee: 0.533,
  golem: 0.8175,
  spider: 0.3525,
  cultist: 0.713,
  bomber: 0.6105,
  knight: 0.6895,
  harpy: 1.4965,
  lich: 0.5885,
  wraith: 0.5005,
  treant: 0.8135,
  imp: 0.6925,
  horror: 0.554,
  centipede: 0.1555,
  gargoyle: 1.4605,
  reaper_bat: 1.042,
  abom: 0.746,
  voidcaller: 0.4985,
  moor_queen: 1.0675,
  bone_lord: 1.174,
  pale_shepherd: 1.0355,
  bell_golem: 1.153,
  coven: 2.4935,
  hollow_king: 1.201,
};

export function enemyBodyRadiusM(id: string): number {
  return BODY_RADIUS_M[id] ?? 0.4;
}

export function enemyBodyRadiusPx(id: string): number {
  return enemyBodyRadiusM(id) * 32;
}

export function enemyHaltDistanceM(id: string): number {
  return MIRA_BODY_RADIUS_M + enemyBodyRadiusM(id) + HALT_GAP_M;
}

export function enemyHaltDistancePx(id: string): number {
  return enemyHaltDistanceM(id) * 32;
}

/** Summe der Koerperradien Held + Gegner (Meter). */
export function enemyHeroSumRadiiM(id: string): number {
  return MIRA_BODY_RADIUS_M + enemyBodyRadiusM(id);
}

/** K341-FUND: Mindestabstand des gezeichneten Gegnerkoerpers zum Helden (Meter). */
export function enemyHeroMinDrawM(id: string): number {
  return enemyHeroSumRadiiM(id) * MIN_DRAW_SEP_FACTOR;
}

export function enemyMinSeparationPx(idA: string, idB: string): number {
  return (enemyBodyRadiusM(idA) + enemyBodyRadiusM(idB)) * 32 * ENEMY_MIN_SEP_FACTOR;
}

export function enemySepTargetPx(idA: string, idB: string): number {
  return (enemyBodyRadiusM(idA) + enemyBodyRadiusM(idB)) * 32 * ENEMY_SEP_TARGET_FACTOR;
}
