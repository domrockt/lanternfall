/**
 * Reine Spielregeln fuer den 3D-Spielpfad (M2): Spieler-HP, Mindestabstand
 * beim Spawn und Boss-/Gegner-Schaden. Keine Phaser-/Three-Imports.
 */
import { CHARACTERS } from "../data/characters";
import { BOSSES } from "../data/bosses";
const BOSS_HP = BOSSES.map((b) => b.hp);
import type { CharacterDef } from "../data/types";
import type { AggregateStats } from "./stats";
import { enemyDamageScale } from "./scaling";

/** Max-HP-Formel wie im v1-Referenzpfad (Run.ts): Basis * (1+pct) + flat. */
export function computeMaxHp(
  character: Pick<CharacterDef, "hp">,
  agg: Pick<AggregateStats, "maxHpPct" | "maxHpFlat">,
): number {
  const pct = Number.isFinite(agg.maxHpPct) ? agg.maxHpPct : 0;
  const flat = Number.isFinite(agg.maxHpFlat) ? agg.maxHpFlat : 0;
  return Math.max(1, Math.round(character.hp * (1 + pct / 100)) + flat);
}

/** Start-Max-HP eines Charakters ohne Passives (Charakter-Mods zaehlen). */
export function startMaxHp(characterId: keyof typeof CHARACTERS): number {
  const c = CHARACTERS[characterId];
  const m = c.mods;
  return computeMaxHp(c, {
    maxHpPct: m.maxHpPct ?? 0,
    maxHpFlat: m.maxHpFlat ?? 0,
  });
}

/** Mindestabstand neuer Gegner zum Helden (Meter). */
export const MIN_SPAWN_DISTANCE_M = 5;

/**
 * Schiebt einen Spawn-Punkt radial nach aussen, wenn er naeher als `minDist`
 * am Helden liegt. Innerhalb des Rings bleibt die Position exakt unveraendert.
 */
export function enforceMinSpawnDistance(
  fromX: number,
  fromY: number,
  x: number,
  y: number,
  minDist: number,
): { x: number; y: number; adjusted: boolean } {
  if (!(minDist > 0) || !Number.isFinite(minDist)) return { x, y, adjusted: false };
  const dx = x - fromX;
  const dy = y - fromY;
  const d = Math.hypot(dx, dy);
  if (d >= minDist) return { x, y, adjusted: false };
  if (d < 0.0001) {
    // Exakt auf dem Helden: deterministisch nach +x schieben.
    return { x: fromX + minDist, y: fromY, adjusted: true };
  }
  const s = minDist / d;
  return { x: fromX + dx * s, y: fromY + dy * s, adjusted: true };
}

/** Kontaktschaden eines Gegners mit Zeit-Skalierung. */
export function enemyContactDamage(baseDamage: number, elapsedSeconds: number): number {
  const base = Number.isFinite(baseDamage) ? Math.max(0, baseDamage) : 0;
  return Math.max(1, Math.round(base * enemyDamageScale(elapsedSeconds)));
}

/** Boss-Angriffsschaden aus Touch-Schaden und Angriffs-Multiplikator. */
export function bossAttackDamage(touchDamage: number, damageMul: number): number {
  const base = Number.isFinite(touchDamage) ? Math.max(0, touchDamage) : 0;
  const mul = Number.isFinite(damageMul) ? Math.max(0, damageMul) : 0;
  return Math.max(4, Math.round(base * mul));
}

/**
 * M2-Tempo (HANDBUCH-SPIELDESIGN Abschnitt 2): Spawnraten-Multiplikator fuer
 * den 3D-Spielpfad (fullGame), relativ zur v1-Wellenrate. Rampe:
 * 0-30s ruhig, 0:30-3:00 spuerbar, 3-5min eng, danach weiter steigend.
 */
export function fullGameSpawnRateMultiplier(elapsedSeconds: number): number {
  const t = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0);
  // Handbuch Abschnitt 2: 0:00-0:30 ruhig (3-6 Gegner), 0:30-3:00 8-25 im
  // Bild, 3:00-5:00 30-60, danach 150-300. Die Kurve bleibt deshalb frueh
  // flach und steigt erst ab Minute 3 kraeftig (vorher 10x @3min = 50+
  // Skelette @1min, Mira starb vor dem ersten Boss).
  if (t < 30) return 1.4;
  if (t < 60) return 1.4 + ((t - 30) / 30) * 1.0;      // -> 2.4
  if (t < 180) return 2.4 + ((t - 60) / 120) * 2.0;    // -> 4.4
  if (t < 300) return 4.4 + ((t - 180) / 120) * 0.8;   // -> 5.2
  if (t < 900) return 5.2 + ((t - 300) / 600) * 1.6;   // -> 6.8
  if (t < 1500) return 6.8 + ((t - 900) / 600) * 2.4;  // -> 9.2
  return 9.2 + Math.min(1, (t - 1500) / 300) * 1.0;    // -> 10.2
}

/**
 * M2-Spielraum: Abstand des Spielers zum Kartenrand (Meter). Der Rand des
 * 128-m-Felds (Felsmauer/Klippe) ist visuell nicht fuer die Nahkamera gebaut
 * und wirkte im Test wie ein Renderfehler; im fullGame bleibt der Spieler
 * deshalb im inneren 80x80-m-Feld (24 m Rand, Kamera sieht die Kante nie).
 */
export const FULL_GAME_EDGE_MARGIN_M = 24;
/** Dasselbe in v1-Pixeln (32 px/m). */
export const FULL_GAME_EDGE_MARGIN_PX = FULL_GAME_EDGE_MARGIN_M * 32;

/**
 * M2-Gegnerdeckel fuer den 3D-Spielpfad: 0-30s max 30, danach steigend bis
 * 300 ab Minute 15 (Handbuch: 15-25 150-300, 25-30 300+; harte Grenze 500).
 */
export function fullGameEnemyCap(elapsedSeconds: number): number {
  const t = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0);
  if (t < 30) return 30;
  if (t < 180) return Math.round(30 + ((t - 30) / 150) * 50);    // -> 80
  if (t < 300) return Math.round(80 + ((t - 180) / 120) * 100);  // -> 180
  if (t < 900) return Math.round(180 + ((t - 300) / 600) * 70);  // -> 250
  if (t < 1500) return Math.round(250 + ((t - 900) / 600) * 50); // -> 300
  return 300;
}

/** M2-Startgruppe: 1 Fledermaus + 1 Skelett (erster Kill < 5 s). */
export const FULL_GAME_START_GROUP = ["bat", "skeleton"] as const;

/**
 * M2-XP-Kurve fuer den 3D-Spielpfad (Handbuch Abschnitt 2: Level-up alle
 * 20-30 s, Endlevel ~25-40 bei 30 min): etwas hoehere Startschwelle, danach
 * quadratisch steiler als v1 (10 + 5 n^2 statt 8 + 1,1 n^2).
 */
export function fullGameXpToNext(level: number): number {
  const n = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1)) - 1;
  return 10 + Math.round(5.0 * n * n);
}

/** M2-Boss-HP-Faktoren (Handbuch: Boss 1 40-70 s Kampf; andere ~40-70 s). */
export const FULL_GAME_BOSS_HP_MUL = [2.0, 1.5, 1.5, 1.0, 1.7, 1.0] as const;

export function fullGameBossHp(index: number): number {
  const i = Math.max(0, Math.min(FULL_GAME_BOSS_HP_MUL.length - 1, Math.floor(index)));
  return Math.round(BOSS_HP[index] * FULL_GAME_BOSS_HP_MUL[i]);
}

