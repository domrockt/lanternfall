/**
 * Asset-Manifest der v3-Tonfassung (Dateien unter public/sfx).
 * Kern-SFX: 22,05-kHz-WAV (Legacy-Keys + Fallback), alles Neue: OGG/Opus.
 */
import { SFX_KEYS } from "./mixing";

export const AUDIO_BASE = "/sfx/";

/** Kern-SFX (WAV-Fallback + Phaser-Legacy): id -> Datei ohne Endung. */
export const CORE_SFX: Record<string, string> = { ...SFX_KEYS };

export const MUSIC_FILES = {
  stage1: "music_stage1.ogg",
  stage2: "music_stage2.ogg",
  stage3: "music_stage3.ogg",
  stage4: "music_stage4.ogg",
  boss: "music_boss.ogg",
  victory: "music_victory.ogg",
  defeat: "music_defeat.ogg",
} as const;

export const AMBIENT_FILES = {
  wind: "v3/amb_wind_branches.ogg",
  drip: "v3/amb_water_drip.ogg",
  creak: "v3/amb_creak_far.ogg",
  frogs: "v3/amb_frogs_insects.ogg",
  pond: "v3/amb_pond_water.ogg",
  chapel: "v3/amb_chapel_hollow.ogg",
  bell: ["v3/amb_bell_far_1.ogg", "v3/amb_bell_far_2.ogg"],
} as const;

export const MIRA_FILES = {
  step: [1, 2, 3, 4, 5].map((i) => `v3/mira_step_mud_${i}.ogg`),
  cloak: [1, 2, 3, 4].map((i) => `v3/mira_cloak_${i}.ogg`),
  lantern: [1, 2, 3, 4].map((i) => `v3/mira_lantern_${i}.ogg`),
} as const;

/** 7 Gegner-Rig-Familien mit eigenen Klängen + Moorkönigin. */
export const CREATURE_FAMILIES = [
  "skeleton", "bogzombie", "rat", "toad", "crow", "bat", "wisp", "moorqueen",
] as const;
export type CreatureFamily = (typeof CREATURE_FAMILIES)[number];

export const CREATURE_VARIANTS: Record<string, { kind: string; count: number }[]> = {
  skeleton: [{ kind: "move", count: 4 }, { kind: "hurt", count: 3 }, { kind: "death", count: 3 }],
  bogzombie: [{ kind: "move", count: 4 }, { kind: "hurt", count: 3 }, { kind: "death", count: 3 }],
  rat: [{ kind: "move", count: 4 }, { kind: "hurt", count: 3 }, { kind: "death", count: 3 }],
  toad: [{ kind: "move", count: 4 }, { kind: "hurt", count: 3 }, { kind: "death", count: 3 }],
  crow: [{ kind: "move", count: 4 }, { kind: "hurt", count: 3 }, { kind: "death", count: 3 }],
  bat: [{ kind: "move", count: 4 }, { kind: "hurt", count: 3 }, { kind: "death", count: 3 }],
  wisp: [{ kind: "move", count: 4 }, { kind: "hurt", count: 3 }, { kind: "death", count: 3 }],
  moorqueen: [{ kind: "appear", count: 3 }, { kind: "call", count: 4 }, { kind: "death", count: 3 }],
};

export function creatureFiles(family: CreatureFamily): string[] {
  const out: string[] = [];
  for (const { kind, count } of CREATURE_VARIANTS[family] ?? []) {
    for (let v = 1; v <= count; v++) out.push(`v3/creature_${family}_${kind}_${v}.ogg`);
  }
  return out;
}

/** Alle 30 Gegner-Ids (Reihenfolge = ENEMY_LIST in src/data/enemies.ts) -> Familie. */
export const ENEMY_FAMILY_BY_INDEX: readonly CreatureFamily[] = [
  "rat",        // 0 bog_rat
  "wisp",       // 1 wisp
  "bogzombie",  // 2 mudling
  "crow",       // 3 crow
  "bogzombie",  // 4 bogzombie
  "toad",       // 5 toad
  "skeleton",   // 6 skeleton
  "bat",        // 7 bat
  "bogzombie",  // 8 ghoul
  "wisp",       // 9 witchling
  "bogzombie",  // 10 slime
  "skeleton",   // 11 scarecrow
  "rat",        // 12 wolf
  "wisp",       // 13 banshee
  "skeleton",   // 14 golem
  "rat",        // 15 spider
  "wisp",       // 16 cultist
  "toad",       // 17 bomber
  "skeleton",   // 18 knight
  "crow",       // 19 harpy
  "wisp",       // 20 lich
  "wisp",       // 21 wraith
  "skeleton",   // 22 treant
  "wisp",       // 23 imp
  "bogzombie",  // 24 horror
  "skeleton",   // 25 centipede
  "skeleton",   // 26 gargoyle
  "bat",        // 27 reaper_bat
  "bogzombie",  // 28 abom
  "wisp",       // 29 voidcaller
];

export function familyForEnemyType(typeIndex: number): CreatureFamily {
  const i = Number.isFinite(typeIndex) ? Math.max(0, Math.min(ENEMY_FAMILY_BY_INDEX.length - 1, Math.floor(typeIndex))) : 0;
  return ENEMY_FAMILY_BY_INDEX[i] ?? "skeleton";
}

/** Alle Klangdateien relativ zu public/sfx (für Laden, Budget-Test, Hoerprobe). */
export function allAudioFiles(): string[] {
  const out: string[] = [];
  for (const key of Object.values(CORE_SFX)) out.push(`${key}.wav`);
  out.push(MUSIC_FILES.stage1, MUSIC_FILES.stage2, MUSIC_FILES.stage3, MUSIC_FILES.stage4,
    MUSIC_FILES.boss, MUSIC_FILES.victory, MUSIC_FILES.defeat);
  out.push(AMBIENT_FILES.wind, AMBIENT_FILES.drip, AMBIENT_FILES.creak, AMBIENT_FILES.frogs,
    AMBIENT_FILES.pond, AMBIENT_FILES.chapel, ...AMBIENT_FILES.bell);
  out.push(...MIRA_FILES.step, ...MIRA_FILES.cloak, ...MIRA_FILES.lantern);
  for (const fam of CREATURE_FAMILIES) out.push(...creatureFiles(fam));
  return out;
}
