/**
 * m11-split K3 (#14651): Sprite-Frame-Key-Daten als PHASER-FREIES Data-Modul.
 *
 * Vorher lagen die Frame-Key-Tabellen in src/gfx/enemySprites.ts und
 * src/gfx/textures.ts — beide Module importieren phaser (Textur-Erzeugung),
 * wodurch src/logic (enemy-frames.ts) transitiv phaser-zog. Das verletzte die
 * Plan-Regel „Simulation importiert nie phaser/three“ schon zur Bundle-Zeit.
 *
 * Diese Datei enthält NUR reine Frame-KEY-Daten (keine Canvas-/Textur-Erzeugung,
 * keine Phaser-Typen): Wer welche Lauf-Frames hat. Die Pixel/Texturen selbst
 * bleiben in src/gfx (enemySprites.ts/textures.ts) und importieren von hier —
 * Render darf Sim/Data lesen, umgekehrt nie.
 *
 * AUTO-GEN-Vertrag: enemyFrameKeys/bossFrameKeys lesen GEN_ENEMIES/GEN_BOSSES
 * (auto-generierte Grid-Daten, ebenfalls phaser-frei). Reihenfolge/Key-Schema
 * unveraendert zu enemySprites.ts (tests/atlas.test.ts deckt die Keys ab).
 */
import { ENEMY_LIST } from "../data/enemies";
import { BOSSES } from "../data/bosses";
import { GEN_ENEMIES } from "../gfx/gen-enemies";
import { GEN_BOSSES } from "../gfx/gen-bosses";
import type { EnemyId } from "../data/types";

/** Elite-Rim-Suffix ("<id>_rim"). */
export const ELITE_RIM_SUFFIX = "_rim";

/** Lauf-ID des Elite-Rim-Framesets ("<id>_rim"). */
export type EliteFrameId = `${EnemyId}_rim`;

type EnemyFrameKey = EnemyId | EliteFrameId;

/** Textur-Keys aller generierten Gegner-Frames (Basis + _2.._4). */
export function enemyFrameKeys(index: number): string[] {
  const def = ENEMY_LIST[index];
  const count = GEN_ENEMIES[def.spriteKey].frames.length;
  return Array.from({ length: count }, (_, i) => (i === 0 ? def.spriteKey : `${def.spriteKey}_${i + 1}`));
}

/** Textur-Keys aller Boss-Frames ("boss_<id>", "boss_<id>_2", …). */
export function bossFrameKeys(index: number): string[] {
  const count = GEN_BOSSES[`boss_${BOSSES[index].id}`].frames.length;
  return Array.from({ length: count }, (_, i) => (i === 0 ? `boss_${BOSSES[index].id}` : `boss_${BOSSES[index].id}_${i + 1}`));
}

export function eliteFrameId(id: EnemyId): EliteFrameId {
  return `${id}${ELITE_RIM_SUFFIX}` as EliteFrameId;
}

export function eliteRimFrameKey(index: number, pose: 0 | 1 = 0): string {
  return `${ENEMY_LIST[index].spriteKey}_rim${pose === 0 ? "" : "2"}`;
}

/** Rim-Frame-Keys je Elite-Lauf-ID ("<id>_rim" → ["enemy_<id>_rim"]). */
export const ELITE_RIM_FRAMES: Record<EliteFrameId, string[]> = Object.fromEntries(
  ENEMY_LIST.map((def, index) => [eliteFrameId(def.id), [eliteRimFrameKey(index), eliteRimFrameKey(index, 1)]]),
) as Record<EliteFrameId, string[]>;

/** Alle Gegner-Frame-Keys (Basis + Elite-Rim-Framesets). */
export const ALL_ENEMY_FRAMES: Record<EnemyFrameKey, string[]> = Object.fromEntries([
  ...ENEMY_LIST.map((def, index) => [def.id, enemyFrameKeys(index)]),
  ...ENEMY_LIST.map((def, index) => [eliteFrameId(def.id), [eliteRimFrameKey(index), eliteRimFrameKey(index, 1)]]),
]) as Record<EnemyFrameKey, string[]>;

/** Alle Boss-Frame-Keys. */
export const ALL_BOSS_FRAMES: Record<string, string[]> = Object.fromEntries(
  BOSSES.map((boss, index) => [boss.id, bossFrameKeys(index)]),
);

/**
 * SPRITE_FRAMES: Frame-Keys je Sprite (früher in gfx/textures.ts, dort nur
 * noch Re-Export für Bestands-Importeure).
 */
export const SPRITE_FRAMES: Record<string, string[]> = {
  enemy_bog_rat: ["enemy_bog_rat", "enemy_bog_rat2"],
  enemy_wisp: ["enemy_wisp", "enemy_wisp2"],
  enemy_bogzombie: ["enemy_bogzombie", "enemy_bogzombie2"],
  ...ALL_ENEMY_FRAMES,
  ...ALL_BOSS_FRAMES,
};
