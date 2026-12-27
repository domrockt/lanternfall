/**
 * K3 m11-render3d-sim-bind: ECHTE Sim-Kette als Renderer-Quelle.
 *
 * Bindet den Sim-Kern OHNE Phaser-Pfad an den HD-2D-Renderer (src/render3d):
 * - SoA-Kern `EnemySoA`/`PlayerSoA` (src/sim/state.ts) — nur importiert, nie
 *   verändert (Area: src/sim/** ist Vertragsquelle).
 * - Echter `SimView`-Vertrag (src/sim/view.ts): je Tick wird `beginFrame(tick,
 *   alpha, scrollX, scrollY, GAME_WIDTH, GAME_HEIGHT)` aufgerufen und die
 *   Render-Sicht NUR aus dem SimView/SoA gelesen.
 * - Fester 60-Hz-Takt (`SimClock`, src/sim/clock.ts): rAF-dt wird zu Ticks
 *   akkumuliert — stepfolge ist frame-raten-unabhängig (Determinismus).
 * - Wellen-Semantik wie die Sim allein (`advanceSpawnBudget`/`pickEnemy`/
 *   `waveForMinute`, Spezialwellen/Elite-Pakete am Minutengrenzpunkt wie
 *   `simulateEnemyCoverage`) — fester Seed → bitgleiche Gegnerzahlen pro Tick.
 * - Bewegung über `stepEnemyMovement`/`stepPlayerMovement`
 *   (src/sim/systems-movement.ts) mit SpatialHash-Separation, op-für-op wie
 *   der Run-Adapter.
 *
 * Render-Interimslösungen (dokumentiert, Lückenliste K1 Nr. 6/7): `frame` und
 * `facing` sind im S1-SoA-Kern bewusst NICHT befüllt (ENEMY_FRAME_NONE/0 —
 * „keine erfundenen Werte“). Diese Quelle leitet sie renderer-seitig aus dem
 * Tick bzw. der Bewegungsrichtung ab, bis die Frame-Logik migriert.
 *
 * Diese Datei importiert NIE three/phaser (Render-Sicht bleibt renderer-frei).
 */
import { GAME_HEIGHT, GAME_WIDTH, WORLD_SIZE } from "../config";
import { SimClock, SIM_TICK_STEP, SIM_TICK_HZ } from "../sim/clock";
import {
  ENEMY_FLAGS,
  ENEMY_SOA_CAPACITY,
  ENEMY_TYPE_NONE,
  EnemySoA,
  PlayerSoA,
  type EnemyMirrorSource,
} from "../sim/state";
import { SimView as RealSimView } from "../sim/view";
import { pxToM, mToPx } from "../sim/units";
import { CELL_WALKABLE, CHUNK_SIZE, generateChunk } from "../worldgen/terrain";
import {
  clampSpawnPoint,
  clampWorld,
  KNOCKBACK_DECAY_PER_SEC,
  stepEnemyMovement,
  stepPlayerMovement,
  type EnemyMoveParams,
} from "../sim/systems-movement";
import { clampKnockbackSpeed } from "../logic/feedback";
import { advanceSpawnBudget, elitePackCount, pickEnemy, ringSpawnOffsets, xpProgress } from "../sim/systems-waves";
import { dawnFinished, enemyHpScale, enemySpeedScale, maxActiveEnemies, pickRecycleIndex } from "../logic/scaling";
import { EVOLUTIONS } from "../data/evolutions";
import { EVOLUTION_WEAPONS } from "../data/evolution-weapons";
import { PASSIVES } from "../data/passives";
import { WEAPONS } from "../data/weapons";
import { CHARACTERS } from "../data/characters";
import {
  aggregateMods,
  effectiveCooldown,
  effectiveDamage,
  effectiveDuration,
  effectiveMoveSpeed,
  effectivePickupRadius,
  effectiveRadius,
  weaponLevel,
  type AggregateStats,
} from "../logic/stats";
import {
  bossAttackDamage,
  computeMaxHp,
  enforceMinSpawnDistance,
  enemyContactDamage,
  fullGameBossHp,
  fullGameEnemyCap,
  fullGameSpawnRateMultiplier,
  fullGameXpToNext,
  FULL_GAME_EDGE_MARGIN_PX,
  FULL_GAME_START_GROUP,
  MIN_SPAWN_DISTANCE_M,
} from "../logic/game-rules";
import { damageAfterArmor } from "../logic/combat";
import { PLAYER_INVULN } from "../config";
import { newAiState, stepEnemyAi, type AiAction, type AiState } from "../logic/enemy-ai";
import {
  HORDE_FLANK_RADIUS_M,
  HORDE_FRONT_SLOTS,
  HORDE_MAX_ATTACKERS,
  HORDE_ORBIT_SLOTS,
  HORDE_OUTER_SLOTS,
  HORDE_ROW2_SLOTS,
  HORDE_ROW3_SLOTS,
  HORDE_RISE_MAX_DIST_M,
  HORDE_RISE_MIN_DIST_M,
  hordeBreathMultiplier,
  hordeRetry,
  hordeRiseDuration,
  hordeSlotPosition,
  hordeSpawnRise,
  hordeSpawnSideBack,
  hordeStagger,
  hordeTrait,
} from "../logic/horde";
import { nextBossAttack, bossPhase, type BossAttackDef } from "../logic/bosses";
import {
  BOSS_INTRO_S,
  BOSS_RECOVER_S,
  BOSS_STRIKE_S,
  BOSS_TOD_S,
  bossAusholS,
  bossHatAuftritt,
} from "./bossAuftritt";
import type { Offer } from "../logic/levelup";
import {
  BOSS_FOCUS_RADIUS_PX,
  damageFor,
  projectileKnockback,
  projectileOverlapsEnemy,
  stepProjectileKinematics,
} from "../sim/systems-combat";
import {
  ChestDirectorSoA,
  GemDirectorSoA,
  gemSizesForDeath,
  spawnBossChest,
  type GemCollectEvent,
} from "../sim/systems-chest";
import { earlyGameMixForMinute, waveForMinute } from "../data/waves";
import { ENEMIES, ENEMY_LIST } from "../data/enemies";
import { BOSSES } from "../data/bosses";
import {
  accrueBossCatchup,
  BOSS_COUNT,
  bossSpeedFor,
  stepBossDirector,
} from "../sim/systems-boss";
import type { CharacterId, EnemyId, PassiveId, WeaponAnyId } from "../data/types";
import type { WeaponDef } from "../data/types";
import { SeededRng } from "../logic/rng";
import { SpatialHash } from "../systems/SpatialHash";
import { SIM_EVENT, SimEventRing, simWeaponIdOf, type SimEvent } from "../sim/events";
// Lane m11-render3d-hit-live-bind K2: HIT-Anschluss an die Render-Bruecke
// (nur Typen — kein Runtime-Import, kein Zyklus).
import type { SimHitProducer, SimHitSink } from "./simEventsBridge";
import { setLiveWeaponRadiusPx } from "./weaponRadiusLive";
import { deathKindForWeapon } from "./bewegungK535";
import {
  ENEMY_SHOT_KIND,
  enemyShotForBoss,
  enemyShotForEnemy,
  enemyShotOriginPx,
  type EnemyShotKind,
} from "./effekte/enemyShotSpec";
import { outsideViewSpawnOffset, SPAWN_RING_RADIUS_M } from "./viewField";
import { applyXp, type XpState } from "../sim/systems-waves";
import {
  addPowerupSlot,
  addWeaponSlot,
  applyChestRewardToBuild,
  applyOneLevelUp,
  chestRewards,
  type ProgressionBuild,
} from "../sim/systems-progression";
import type { SimSource } from "./mockSim";
import {
  BRAKE_DIST_M,
  ENEMY_SEP_TARGET_FACTOR,
  FOLLOW_DELAY_S,
  PUSH_MAX_SPEED_MPS,
  RETARGET_INTERVAL_S,
  SECOND_ROW_GAP_M,
  enemyBodyRadiusPx,
  enemyHaltDistancePx,
  enemySepTargetPx,
} from "./enemyAbstand";
import {
  ANGRIFF_ART,
  ANGRIFF_KEIN,
  angriffDauer,
  angriffMitteS,
  angriffStreuung,
  angriffFenster,
} from "./angriffTakt";
import type { CastGestureKind, WeaponCastPreview } from "./heroCastGesture";
// Spur KARTE: fester Ort (Friedhof) — Kollision, Flussfeld, Wasser, Quellen.
import type { OrtDef } from "./orte/types";
import { OrtRuntime, OrtSpawnDirector, type SpawnPick } from "./orte/ortSim";
import { localToWorld } from "./orte/ortGeometry";
import { OrteLogik, ORTE, ORT_TEICH_HEILUNG } from "../logic/orte";

/** Fixer Seed der Bind-Quelle (Determinismus-Tor, Test + Probe). */
export const SIM_BIND_SEED = 90210;

/** K341: Takt der Kontakttreffer (Balance: Schaden je Minute wie gruen-1800). */
const CONTACT_HIT_INTERVAL_S = 0.86;

/**
 * Welt-Seed des sichtbaren Feldes für die Begehbarkeits-Prüfung des
 * Debug-Spawns. `src/render3d/worldfield.ts` baut sein Feld mit `SEED = 1234`
 * (dort nicht exportiert); der Generator `src/worldgen/terrain.ts` ist
 * three-frei und liefert dieselbe Maske. Ändert sich der worldfield-Seed,
 * muss dieser Wert mitgezogen werden (Lane-Doku, K2).
 */
const DEBUG_SPAWN_WORLD_SEED = 1234;

/** Debug-Spawn-Ring (K2): 3–8 m um die Spielerpose (Meter). */
const DEBUG_SPAWN_RING_MIN_M = 3;
const DEBUG_SPAWN_RING_MAX_M = 8;
/** Verwerfungs-Versuche je Gegner (Wasser/Fels/Feldrand → nächster Kandidat). */
const DEBUG_SPAWN_ATTEMPTS = 64;

/**
 * Kapazität des Level-Up-Rings (K1 m11-render3d-simsource-levelup): Level-Ups
 * sind selten (einzelne Ereignisse, keine Treffer-Flut) — kleiner fester Ring;
 * Überlauf würde `ring.dropped` zählen (Messsignal, Muster events.ts).
 */
export const SIM_LEVELUP_EVENT_CAPACITY = 16;

// ── Kampf/Chest/Dawn-Verdrahtung (K2/K3 m11-render3d-simsource-runsource) ────

/**
 * Kampf-Modus der Bind-Quelle (K2a m11-render3d-entry-spielerkampf):
 * - `"bot"`    = Guard-Bot mit 6 Evolutionswaffen auf L8 + Passiv-Mods L5
 *                (bisheriges Verhalten, bitgleich für Guard/Tests/Probes).
 * - `"player"` = Spieler-Build (Startwaffe des sichtbaren Helden auf L1,
 *                Level-ups über die bestehende Grant-Kette, v1-HP-Skalierung).
 * `null` = Kampf AUS (Bestands-Pins ohne Combat, bitgleich).
 */
export type BindCombatMode = "bot" | "player";
export type BindBotMode = "none" | "weak" | "good";

/** Optionen der Bind-Quelle. `fullGame` aktiviert den vollstaendigen M2-Spielpfad
 *  (Spieler-HP/Tod, Archetyp-KI, frueher Spawn-Mix, Boss-Angriffe, Ergebnis). */
export interface SimBindOptions {
  combat?: boolean | BindCombatMode;
  hitStop?: boolean;
  fullGame?: boolean;
  character?: CharacterId;
  bot?: BindBotMode;
  god?: boolean;
  /** Fester Ort (z. B. FRIEDHOF); null = alte prozedurale 128-m-Welt. */
  ort?: OrtDef | null;
  /** Tablet-Profil: Gegnerdeckel 60 (K47/Gegnerbudget). */
  tablet?: boolean;
  /** K430: Horden-Verhalten (Angriffskreis/Plaetze/Atmung); false = Negativkontrolle alt. */
  horde?: boolean;
}

/** Vom Entry gesetzter Standard-Ort (Browser: Friedhof; Node-Tests: null). */
let defaultOrt: OrtDef | null = null;
/** Tablet-Profil als Modul-Default (vom Browser-Boot gesetzt; Node-Tests false). */
let defaultTablet = false;
export function setTabletDefault(on: boolean): void { defaultTablet = on === true; }
export function setDefaultOrt(ort: OrtDef | null): void {
  defaultOrt = ort;
}
export function getDefaultOrt(): OrtDef | null {
  return defaultOrt;
}

/**
 * Opt-in-Schalter des Waffen-Auto-Bots (K2): Standard AUS — alle Bestands-Pins
 * (tests/render3d-simsource-elite.test.ts perMinuteAlive/uid/Endpositionen,
 * sim-humanoid-spawn, clamp, levelup) konstruieren die Quelle ohne Combat und
 * bleiben bitgleich. Der Guard-/Probe-Pfad schaltet den Bot über den
 * Harness-Patch frei (Muster GUARD_PATCH in scripts/m11-v2-fullrun-guard.mjs:
 * Aufruf von `enableBindCombat()` im Modul-Scope von simSource.ts).
 *
 * OHNE Argument bleibt der Aufruf der BOT (Guard/Tests/Probes bitgleich); der
 * Entry übergibt den gewünschten Modus explizit (main.ts: "player" als Default,
 * `?combat=bot` → Bot, `?combat=0` → aus).
 */
let bindCombatMode: BindCombatMode | null = null;

/** Schaltet den Kampf für alle künftig gebauten Bind-Quellen frei. */
export function enableBindCombat(mode: BindCombatMode = "bot"): void {
  bindCombatMode = mode;
}

/**
 * Sichtbarer Held des 3D-Entries (SSOT src/render3d/hero.ts `HERO_IDS[0]` =
 * "kael", der erste registrierte Held wird aktiv). Bewusst als Konstante und
 * NICHT per hero.ts-Import: simSource bleibt three-frei (Kopfkommentar).
 */
export const BIND_PLAYER_CHARACTER = "kael";

/** EIGENER RNG-Salt des Level-up-Angebotsstroms (nie combatRng/Wellen-RNG). */
export const BIND_LEVELUP_RNG_SALT = 0x5f3a2c11;

/** K404: eigener Truhen-Strom des guten Bots (nie combatRng/Positionsrauschen). */
export const BIND_CHEST_RNG_SALT = 0x22222222;

/**
 * Start-Build des Spielermodus — Parität zum v1-Start
 * (src/systems/LevelUpSystem.ts:21-23 `addWeapon(startWeapon, 1)` für den
 * gewählten Charakter). Neue Kopie je Aufruf (addWeaponSlot klont).
 * K3 (m11-render3d-bind-parietaet-skalierung): `character` ist die Wahl der
 * Quelle (Default = bisheriger Startheld, damit Aufrufer ohne Argument
 * bitgleich bleiben).
 */
export function playerStartBuild(character: CharacterId = BIND_PLAYER_CHARACTER): ProgressionBuild {
  // Debug-Build fuer Mess-Belege (?simBuild=id:level,id:level, z. B.
  // `eternal_winter:8`): nur im Browser und nur wenn der Param gesetzt ist.
  // Ohne Param (und in Node/Tests) bitgleich der Charakter-Start — kein
  // Spielverhalten, Muster `?hitstop=0`/`?res=…` (Debug-Inszenierung).
  const debug = debugStartBuild();
  if (debug) return debug;
  return {
    weapons: addWeaponSlot([], CHARACTERS[character].startWeapon, 1),
    passives: [],
  };
}

/** `?simBuild=`-Debug-Build (siehe playerStartBuild); null = kein Override. */
function debugStartBuild(): ProgressionBuild | null {
  if (typeof location === "undefined") return null;
  const raw = new URLSearchParams(location.search).get("simBuild");
  if (!raw) return null;
  const weapons = [];
  for (const part of raw.split(",")) {
    const [id, levelRaw] = part.split(":");
    if (!id) continue;
    const level = Math.max(1, Math.min(8, Math.floor(Number(levelRaw)) || 1));
    weapons.push({ id, level, timer: 0 });
  }
  return weapons.length > 0 ? { weapons, passives: [] } : null;
}

/**
 * Kampf-Ausrüstung des Bots, wie der v1-Guard (scripts/m10-fullrun-guard.mjs
 * Z. 94–96: 6 Evolutions-Waffen + 6 Passives, dort via `addWeapon(id, 8)` /
 * `addPassive(id, 5)`). Die Bind-Quelle konsumiert NUR die Datenbasis
 * (src/data/**) — KEIN Balance-Touch, src/sim/** bleibt Vertragsquelle.
 */
const COMBAT_WEAPON_LEVEL_INDEX = 7; // L8 (letzte Stufe)
const COMBAT_PASSIVE_LEVEL_INDEX = 4; // L5 (letzte Stufe)

/**
 * K341 R2 (Team-Entscheid Balance): Reichweite der Flaechenwaffen +25 %
 * (Feuer/Phoenix-Projektil, Phoenix-Explosion/Brand, Dornen-Geschwindigkeit,
 * Blitzkette). Bild und Trefferflaeche nutzen dieselben Werte.
 */
export const AREA_RANGE_MUL = 1.25;
/** Projektil-Leben (s) — Bind-Interim: v1 ProjectilePool-Life, hier fest (+25 % Reichweite). */
const PROJECTILE_LIFE_S = 2 * AREA_RANGE_MUL;
/** K341 R2: Erfahrung je Gegner im vollen Spiel +15 % (Balance-Ausgleich weiterer Ring). */
export const FULL_GAME_XP_MUL = 1.15;
/** Projektil-Treffer-Radius (px) für Waffen ohne radius-Feld (Bind-Interim). */
const PROJECTILE_RADIUS_PX = 8;
/** Salven-Fächer je Projektil (rad) — Bind-Interim, kein RNG. */
const PROJECTILE_SPREAD_RAD = 0.18;
/** Obergrenze des Projektil-Pools (kein Hot-Path-Wachstum). */
const MAX_PROJECTILES = 512;
/**
 * Leben eines reinen SICHT-Schusses (s): lang genug für genau einen
 * Renderer-Scan (60-Hz-Frame = 0,0167 s) und höchstens drei Sim-Ticks
 * (SIM_TICK_STEP 1/60), kurz genug, dass er nie eine Trefferbahn wird.
 */
const SHOT_VISUAL_LIFE_S = 0.1;
/**
 * Obergrenze der Fire-Events zwischen zwei Renderer-Drains (K1): der Frame
 * drainiert je Frame, mehr als 64 Schüsse/Frame gibt es im Spiel nicht — der
 * Deckel verhindert unbegrenztes Wachstum in Headless-Läufen ohne Consumer.
 */
const FIRE_EVENT_CAP = 64;
/** Boss-Treffer-Radius (px) — Bind-Interim (v1: sprite-basierte Boss-Rects). */
const BOSS_HIT_RADIUS_PX = 16;
/** v1-Basis-Aufsammelradius (px), × Charm-Mod (siehe pickupRadiusPx). */
const PICKUP_RADIUS_BASE_PX = 20;
/** Feste Obergrenze angemeldeter HIT-Sinks (FxLayer + Reserve; kein Wachstum). */
const HIT_SINK_CAPACITY = 4;

/**
 * Waffen-Parität zum v1 (K1/K2 dieser Lane, Basis K2 m11-render3d-entry-sicht-
 * dichte): im Spielermodus feuert JEDE Waffe ihren v1-Pfad —
 *   "flail"   = Sektor-Schwung um den Spieler (Radius 56–94),
 *   "frost"   = Puls um den Spieler (Slow 1,4 s / Freeze aus der Stufe),
 *   "storm"   = Blitze auf Gegner in der v1-Zielbox + Kettenblitz ab Stufe 4,
 *   "lantern" = kreisende Lichter (Orbit 34–62 px, Standzeit aus der Stufe),
 *   "thorn"   = Fächer 0,85 rad in Blickrichtung (Pierce, Leben 1,2 s),
 *   "ember"   = Homing-Projektil (Zielwahl im Bild +10 %, K3).
 * flail/frost/storm/lantern haben in v1 kein `speed` und entstehen deshalb
 * nicht als Projektil; thorn/ember bleiben Projektil. Bot und `combat:false`
 * behalten den alten Projektil-Pfad (Bitgleich-Pflicht).
 */
const DIRECT_HIT_WEAPON_BEHAVIORS: ReadonlySet<string> = new Set([
  // storm/lantern/thorn werden im Dispatch VOR diesem Set geroutet — hier
  // bleiben nur die Sektor-/Puls-Waffen (fireDirectWeapon).
  "flail", "frost",
]);


/**
 * v1 `CombatSystem.fireFlail`: der Schwung trifft einen Sektor von ±`halfArc`
 * um die Blickachse (`Math.PI / 2.2` ≈ 81,8°), NICHT eine Halbebene. Ab L5
 * (`count >= 2`) schwingt die Waffe beidseitig (zweiter Bogen um +π).
 */
const FLAIL_HALF_ARC_RAD = Math.PI / 2.2;

/** v1 `CombatSystem.fireFrost`: Slow haelt 1,4 s (Freeze kommt aus der Stufe). */
export const FROST_SLOW_TIME_S = 1.4;

/**
 * v1 `CombatSystem.updateWinter` (Ewiger Winter, Dauer-Aura statt Cooldown-Schuss):
 * Aura-Tick alle 0,4 s, Tick-Schaden = max(1, round(damage × 0,28)), Slow-Faktor
 * der Stufe mit 1,0 s Timer, Freeze 0,18 s. Alle vier sind v1-Literale
 * (CombatSystem.ts:826-834) — hier als SSOT fuer den Bind-Pfad.
 */
export const WINTER_AURA_ID = "eternal_winter";
export const WINTER_AURA_TICK_S = 0.4;
export const WINTER_AURA_DAMAGE_MUL = 0.28;
export const WINTER_AURA_SLOW_TIME_S = 1.0;
export const WINTER_AURA_FREEZE_S = 0.18;

/** v1 `CombatSystem.fireThorn`: Fächer 0,85 rad, Leben 1,2 s, Trefferradius 4 px. */
const THORN_FAN_SPREAD_RAD = 0.85;
const THORN_PROJECTILE_LIFE_S = 1.2;
const THORN_PROJECTILE_RADIUS_PX = 4;
/**
 * ember-Zielwahl (K3): Homing bleibt, aber das Ziel muss im Sicht-Anker liegen —
 * mit 10 % Rand (Team-Entscheid 2026-12-01: "im Bild plus etwa 10 %"), damit
 * ein Gegner direkt hinter der Bildkante noch angenommen wird.
 */
const EMBER_VIEW_MARGIN = 1.1;

/** thorn-Projektil-Spezifikation aus der v1 (kein Homing, Leben 1,2 s, r 4 px). */
export const THORN_SPEC = Object.freeze({
  homing: false,
  life: THORN_PROJECTILE_LIFE_S,
  radius: THORN_PROJECTILE_RADIUS_PX,
});

/**
 * thorn_storm (Evo) aus v1 `CombatSystem.fireThornStorm`: Leben 1,5 s,
 * Pierce 999 (Dornenkranz durchschlaegt alles). Der Trefferradius steht NICHT
 * mehr hier, sondern in der Datentabelle `EVOLUTION_WEAPONS.thorn_storm`
 * (Radius 5 px je Stufe) und kommt ueber `w.radius` (schon `effectiveRadius`
 * mit areaPct) in `spawnProjectile` — eine Wahrheit, Lane
 * m11-render3d-thorn-storm-radius-ssot K2.
 */
export const THORN_STORM_SPEC = Object.freeze({
  homing: false,
  life: 1.5,
});

/** v1 fireThornStorm: Pierce 999 (Kranz). */
const THORN_STORM_PIERCE = 999;

// ── Lokaler Hitstop (Lane m11-render3d-hitstop-lokal) ────────────────────────
//
// Semantik wie v1 (`src/logic/feedback.ts`, mergeHitStop/MAX_HITSTOP_SECONDS):
// ein laufender Stop wird NICHT verlaengert, ein Request bleibt gekappt. Der
// Stop verhindert Sim-Schritte (main.ts ueberspringt `advance`), er skaliert
// kein dt und bündelt keine Substeps — die Tickfolge bleibt bitgleich.

let defaultHitStopEnabled = true;

/** Entry-Default fuer kuenftige Quellen (?hitstop=0 setzt ihn VOR dem Bau). */
export function setHitStopDefault(enabled: boolean): void {
  defaultHitStopEnabled = enabled;
}

/** Dauer eines Impact-Stops (Boss/Elite/Evo-Einschlag): 60 ms. */
export const HITSTOP_MS = 60;
/** Kappung wie v1 (MAX_HITSTOP_SECONDS = 0,12 s). */
export const HITSTOP_MAX_MS = 120;
/**
 * Cooldown zwischen zwei Stops (ab Ende des vorigen). 3,5 s begrenzt den
 * Freeze-Anteil hart auf ~1,9 % (60–67 ms je 3,56 s) — Abnahmegrenze <= 2 %,
 * damit Elite-/Evo-Trefferketten keinen Dauerfreeze erzeugen.
 */
export const HITSTOP_COOLDOWN_MS = 3500;

/** Beleg-Zaehler der Stop-Uhr (nur gelesen von Probe/Tests, kein Frame-Allokat). */
export interface HitStopStats {
  requests: number;
  granted: number;
  rejectedRunning: number;
  rejectedCooldown: number;
  lastStopMs: number;
}

/**
 * Gekapselte Stop-Uhr (eine Deadline + Cooldown-Zeitpunkt, KEINE Allokation im
 * Abfrage-Pfad). Zeitbasis ist die Wanduhr (`performance.now`): der Stop muss
 * auch dann ablaufen, wenn die Sim steht — Sim-Zeit waere hier zirkulaer.
 */
export class HitStopClock {
  private stopUntilMs = 0;
  private readyAtMs = 0;
  private readonly counters: HitStopStats = {
    requests: 0,
    granted: 0,
    rejectedRunning: 0,
    rejectedCooldown: 0,
    lastStopMs: 0,
  };

  /**
   * Fordert einen Stop an. `true` nur, wenn keiner laeuft und der Cooldown
   * abgelaufen ist. `requestMs` wird auf [0, HITSTOP_MAX_MS] gekappt.
   */
  request(nowMs: number, requestMs = HITSTOP_MS): boolean {
    const now = Number.isFinite(nowMs) ? nowMs : 0;
    const ms = Number.isFinite(requestMs)
      ? Math.max(0, Math.min(HITSTOP_MAX_MS, requestMs))
      : 0;
    this.counters.requests++;
    if (ms <= 0) return false;
    if (now < this.stopUntilMs) {
      // v1-Regel: laufender Stop wird nicht verlaengert/aufaddiert.
      this.counters.rejectedRunning++;
      return false;
    }
    if (now < this.readyAtMs) {
      this.counters.rejectedCooldown++;
      return false;
    }
    this.stopUntilMs = now + ms;
    this.readyAtMs = this.stopUntilMs + HITSTOP_COOLDOWN_MS;
    this.counters.granted++;
    this.counters.lastStopMs = ms;
    return true;
  }

  /** Restlaufzeit in ms (0 = kein Stop). Rein lesend. */
  activeMs(nowMs: number): number {
    const now = Number.isFinite(nowMs) ? nowMs : 0;
    return Math.max(0, this.stopUntilMs - now);
  }

  /** Kopie der Zaehler (nur Probe/Test; allokiert bewusst NICHT im Frame-Pfad). */
  get stats(): HitStopStats {
    return { ...this.counters };
  }

  reset(): void {
    this.stopUntilMs = 0;
    this.readyAtMs = 0;
    this.counters.requests = 0;
    this.counters.granted = 0;
    this.counters.rejectedRunning = 0;
    this.counters.rejectedCooldown = 0;
    this.counters.lastStopMs = 0;
  }
}

/** v1 `CombatSystem.fireStorm`: Zielbox 290/190 px um den Spieler. */
const STORM_VIEW_HALF_W_PX = 290;
const STORM_VIEW_HALF_H_PX = 190;
/**
 * GAME.md-Regelaenderung (K27, Vorgabe Wunsch): Ein Blitz trifft im Umkreis von
 * 2,0 m um den Einschlag (nicht nur das eine Ziel). Einzelschaden ist in
 * src/data/weapons.ts entsprechend gesenkt, damit die Gesamtstaerke im
 * Balance-Band bleibt.
 */
export const STORM_RADIUS_M = 2.2;
export const STORM_RADIUS_PX = STORM_RADIUS_M * 32;
/** v1 Kettenblitz: Sprungweite 110 px (+25 % K341 R2), 0,75× Schaden, max. 8 Spruenge. */
const STORM_CHAIN_RANGE_PX = 110 * AREA_RANGE_MUL;
const STORM_CHAIN_DAMAGE_MUL = 0.75;
const STORM_CHAIN_MAX_JUMPS = 8;
const STORM_EVENT_CAP = 64;

/** v1 `CombatSystem.fireLantern`/`updateOrbs`: Orbit 2,1 rad/s, Treffer 9 px, Cooldown 0,3 s. */
const LANTERN_ORBIT_SPEED_RAD_S = 2.1;
const LANTERN_ORB_HIT_RADIUS_PX = 9;
const LANTERN_HIT_COOLDOWN_S = 0.3;
/** v1 `fireLantern`: Seelenleuchtfeuer (Evo) kreist 2,6 rad/s auf +14 px (CombatSystem.ts:990/1041). */
const SOUL_BEACON_ORBIT_SPEED_RAD_S = 2.6;
const SOUL_BEACON_RADIUS_BONUS_PX = 14;

/** Treffer-Schluessel eines Bosses im Orbit-/Ketten-Set (Gegner-uids sind >= 0). */
const BOSS_STORM_HIT_KEY = (index: number): number => -index - 1;

/**
 * v1-Schwung-Test: liegt (dx,dy) im Sektor ±`FLAIL_HALF_ARC_RAD` um die
 * Blickachse? `bothSides` (v1 L5) erlaubt zusätzlich den gespiegelten Bogen.
 */
function flailHitsArc(dx: number, dy: number, lookAngle: number, bothSides: boolean): boolean {
  const a = Math.atan2(dy, dx);
  if (angleDiffRad(a, lookAngle) <= FLAIL_HALF_ARC_RAD) return true;
  return bothSides && angleDiffRad(a, lookAngle + Math.PI) <= FLAIL_HALF_ARC_RAD;
}

/** Winkel-Differenz (0..π) — Kopie der v1-Hilfe aus `CombatSystem.ts`. */
function angleDiffRad(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}


/** Passive-Mods des Bots (L5) — nur konsumiert (PICKUP/Masse wie v1-Formel). */
const COMBAT_MODS = {
  cooldownMul: 1 - (PASSIVES.tome.levels[COMBAT_PASSIVE_LEVEL_INDEX].mods.cooldownPct ?? 0) / 100,
  damageMul: 1 + (PASSIVES.whetstone.levels[COMBAT_PASSIVE_LEVEL_INDEX].mods.damagePct ?? 0) / 100,
  areaMul: 1 + (PASSIVES.hourglass.levels[COMBAT_PASSIVE_LEVEL_INDEX].mods.areaPct ?? 0) / 100,
  pickupRadiusMul:
    1 + (PASSIVES.charm.levels[COMBAT_PASSIVE_LEVEL_INDEX].mods.pickupRadiusPct ?? 0) / 100,
};

/** Eine Kampf-Waffe des Bots (L8-Evo auf Basis-Waffe, Passiv-Mods angewandt). */
interface BindWeapon {
  /** Evo-Id (z. B. "phoenix") — Status/Probe. */
  id: string;
  /** Basis-Waffen-Id (phoenix-Turn-Rate-Vertrag in stepProjectileKinematics). */
  weaponId: string;
  damage: number;
  cooldown: number;
  count: number;
  speed: number;
  radius: number;
  pierce: number;
  knockback: number;
  slow: number;
  freeze: number;
  /** v1 `chain` (Kettenblitz, storm ab Stufe 4; 0 = keine Kette). */
  chain: number;
  /** v1 `duration` (lantern: Standzeit der kreisenden Lichter). */
  duration: number;
  /** Feuertimer (s); 0 = feuerbereit (kein Ziel → Nächster-Tick-Retry). */
  timer: number;
  /** lantern (v1 fireLantern): Rest-Standzeit der Lichter in s (0 = aus). */
  orbTimeLeft: number;
  /** lantern: Schaden/Radius beim Zuenden eingefroren (v1 state.orbDamage/-Radius). */
  orbDamage: number;
  orbRadius: number;
  /** lantern: naechster Treffer je Gegner-uid (v1 state.orbHitAt, 0,3-s-Cooldown). */
  orbHits: Map<number, number>;
  /**
   * eternal_winter (v1 `WeaponState.auraTick`): Restzeit bis zum naechsten
   * Aura-Tick in s; 0 = feuert im naechsten Kampf-Tick (v1 startet mit 0).
   */
  auraTick: number;
}

/** Ein Kampf-Projektil der Bind-Welt (Pool-Slot, aktiv-Flag statt Allokat). */
interface BindProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  radius: number;
  damage: number;
  /** Verbleibende Zusatz-Treffer (v1 pierce: 0 stirbt beim ersten Treffer). */
  pierce: number;
  knockback: number;
  slow: number;
  freeze: number;
  weaponId: string;
  /** Build-Slot-Id (Basis ODER Evolution) fuer die Schadensstatistik. */
  weaponKey: string;
  /** Stammt das Projektil aus einer Evolutionswaffe? (Hitstop-Trigger K1) */
  evo: boolean;
  /** Homing-Anker (Objekt-Referenz; alive-Check je Schritt, kein uid-Scan). */
  target: BindEnemy | null;
  /** Verbrauchte Gegner-uids (hit-Set, Pooling-sicher wie v1). */
  hits: number[];
  /** Bereits getroffener Boss-Slot (-1 = keiner). */
  hitBoss: number;
  active: boolean;
  /**
   * Reiner SICHT-Schuss (diese Lane K7): kein Schaden, keine Kollision, kein
   * Ziel — existiert nur, damit der Live-Renderer (`main.ts`
   * `weaponShotTracker`) je Direkt-Schuss ein Schuss-Sprite spawnt. flail/
   * frost/storm/lantern feuern seit der v1-Parität ohne Projektil und hätten
   * sonst keinen Schuss-Effekt (AD-Befund 1/5).
   */
  visual: boolean;
}

/**
 * Ein Schuss-Event einer DIREKT-Waffe OHNE Treffer (K1, Lane
 * m11-render3d-waffen-schuss-live). flail/frost feuern timer-gebunden, treffen
 * aber nur im Radius; ohne Treffer legt `spawnShotVisual()` keinen Sicht-Schuss
 * an und der Live-Renderer (der nur Projektile liest) zeigt NICHTS. Dieses
 * tick-gestempelte Event schliesst genau die Luecke: `main.ts`
 * (`feedLiveWeaponVfx`) drainiert es und spawnt `weaponVfxPlan(weaponId)`.
 *
 * MIT Treffer bleibt der bestehende Sicht-Schuss-Pfad (Projektil-Pool) — es
 * entsteht also genau EIN Sprite je Schuss, nie zwei.
 */
export interface BindFireEvent {
  /** Sim-Tick des Schusses (deterministisch, Beleg/Pin). */
  tick: number;
  /** Basis-Waffen-Id (`weaponVfxPlan`-Schluessel). */
  weaponId: string;
  /** Blickrichtung als Einheitsvektor (v1-Pixel-Raster, x/y). */
  dirX: number;
  dirY: number;
}

/** Ein Blitz-Einschlag (K27): Wolkenblitz oder Ketten-Sprung, in v1-Pixeln. */
export interface BindStormEvent {
  tick: number;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  chain: boolean;
}

/** Beleg-Spiegel des Run-Ends (K3) — Quelle für `__lf3d.simSource.result()`. */
export interface BindRunResult {
  /** true, sobald der Run beendet ist (hier: nur Sieg über Dämmerung). */
  finished: boolean;
  /** true = Sieg (der Gottheit-Bot stirbt nie — v1-Guard `god(true)`). */
  victory: boolean;
  /** "dawn" nach dem Sieg, sonst null (Vertrag m10-fullrun-guard victory-dawn). */
  resultReason: string | null;
}

/** Ein Chest-Spawn-Event (Boss-Tod → Truhe) als Beleg (K2). */
export interface BindChestSpawnEvent {
  /** Boss-Index 0..5. */
  bossIndex: number;
  /** Run-Zeit in Sekunden (v1: registry "lf-elapsed", gerundet auf ms). */
  at: number;
  /** Faire Spawn-Position (fairChestSpawn, px). */
  x: number;
  y: number;
  /** fairChestSpawn-Grund (free/edge/fallback/cell). */
  reason: string;
}

/** Park-Position (Meter) für ungenutzte/tote Slots — weit außerhalb des Felds. */
export const PARK_M = -1000;

/**
 * Öffnungs-Reichweite des Bots in px — v1-Referenz `Run.update` Z. 851: der
 * Bot öffnet eine Truhe in Reichweite (`chests.near(posX, posY, 200)` →
 * `openChest`). Bind-Abweichung: stationärer Scan über die Chest-Director-
 * Records mit derselben Range.
 */
export const CHEST_OPEN_RANGE_PX = 200;

/**
 * Ein Chest-Öffnungs-/Annahme-Event (Beleg, K2/K3/K4 m11-sim-evo-chest-bind):
 * Tick-Stempel + Position (v1-Vertrag `SimEventRing.pushChest`) + die bei der
 * Öffnung SOFORT angewendeten Rewards (Bot-Referenzpfad „Annahme wendet alle
 * Rewards an", v1 Run.ts Z. 1874–1887).
 */
export interface BindChestOpenEvent {
  /** Tick des festen Sim-Schritts, in dem die Truhe geöffnet wurde. */
  tick: number;
  /** Öffnungsposition (Chest-Director-Record, v1 px). */
  x: number;
  y: number;
  /** Angewendete Rewards („kind:id" in chestRewards-Reihenfolge). */
  rewards: string[];
  /** Annahme einer Evolution (applyEvolution-Pfad) oder null. */
  evolutionAccepted: string | null;
}

/** Angenommene Evolution (Beleg: Annahme-Zeitpunkt = Tick-Stempel). */
export interface BindEvolutionAccepted {
  /** Evolution-Id (applyEvolution: ersetzt die Basiswaffe im Slot). */
  id: string;
  /** Tick der Annahme (reproduzierbar, K3-Test). */
  tick: number;
}

/**
 * Annahme-Ziel der Truhen-Kette (K2 m11-sim-evo-chest-bind): die Build-SSOT,
 * auf die die Truhen-Belohnungen angewendet werden (v1: `Run.levelSys`-Build).
 * Im Bind-Pfad liegt die SSOT im Spiel-Entry (`PowerupsLayer.build`, main.ts,
 * fremd geclaimt) — die Registrierung dort ist der Anschluss (Folgebedarf,
 * Lane-Doku K2). OHNE registriertes Ziel ist die Annahme ein dokumentierter
 * No-op (Öffnung + Ereignis laufen, nichts wird erfunden).
 */
export interface ChestRewardTarget {
  /** Aktueller Annahme-Build oder null (kein Ziel gesetzt). */
  getBuild(): ProgressionBuild | null;
  /** Ersetzt den Build (NUR mit der Rückgabe der Progressions-API). */
  setBuild(build: ProgressionBuild): void;
}

/**
 * Spawn-Ring um den Spieler (v3 Kamera): 13 m Radius (416 px) — knapp
 * ausserhalb der Trapez-Seiten des neuen Sichtfelds, in Waffenreichweite.
 * Die Form liegt in viewField.ts (outsideViewSpawnOffset): der Vorwaerts-
 * bereich des Trapezes reicht bis zum Horizont und bleibt frei, gespawnt
 * wird auf dem Seiten-/Rueckenbogen.
 */
const SPAWN_RING_RADIUS_MAX_PX = 380;

/** Spawn-Ring-Radius (px) der neuen Spielkamera (Test-Hook). */
export function spawnRingRadiusPx(): number {
  return mToPx(SPAWN_RING_RADIUS_M);
}

/** Spieler-Bot: Basistempo (px/s) und Richtungs-Drall (rad/Tick). */
const BOT_SPEED_PX = 64;
/**
 * Roam-Drall (K2 m11-sim-humanoid-spawn): Der Bot muss wie ein echter Spieler
 * Raum überstreichen, damit das Cap-Recycling (shouldRecycle: age > 45 s UND
 * dist > recycleDistance ≈ 408 px @640×360) Kandidaten findet. Beim alten
 * Kreis (0.004 → Radius ≈ 267 px) konvergiert jeder Verfolger in den Kreis —
 * die Baseline-Probe zeigt: entities saturieren bei ENEMY_SOA_CAPACITY
 * (≈ Minute 17,5), Tier-4-Typen materialisieren nie. 0.0008 → Roam-Radius
 * ≈ 1333 px; Kreis bleibt um den Weltmittel (4096 px) vollständig im Feld.
 */
const BOT_TURN = 0.0008;

// ── Spieler-Eingabe (K1 m11-render3d-entry-spielerinput) ─────────────────────

/**
 * Radiale Deadzone der Spieler-Eingabe (Achsen-Einheiten 0..1). Gleiche
 * Größenordnung wie der v1-Stick (`src/input/InputState.ts:112`
 * TOUCH_DEADZONE 0.12, Hysterese) — hier ohne Hysterese, weil der EINE Kanal
 * bereits geglättete Achsen bekommt (Tastatur ist digital, Drag ist stetig).
 */
export const PLAYER_INPUT_DEADZONE = 0.2;

/** Spieler-Achsen (Welt-Koordinaten: x = rechts, z = unten), Länge 0..1. */
export interface PlayerInputAxes {
  x: number;
  z: number;
}

/**
 * Reihenfolge-Vertrag des EINEN Eingabe-Kanals: roh → Deadzone → Normalisierung.
 *
 * - Nicht-endliche Werte zählen als 0 (kein NaN in die Sim).
 * - Innerhalb der Deadzone (Länge ≤ `deadzone`) exakt (0,0) = keine Eingabe.
 * - Richtung wird auf Einheitslänge normiert; die Magnitude wird über die
 *   Deadzone hinweg stetig neu abgebildet (`(len-dz)/(1-dz)`, geklemmt auf 1)
 *   wie beim v1-Stick — halber Drag = halbes Tempo, voller Drag = 100 %.
 * - Auch Eingaben > 1 (z. B. Tastatur-Diagonale) werden auf Länge 1 geklemmt.
 */
export function normalizePlayerInput(
  x: number,
  z: number,
  deadzone = PLAYER_INPUT_DEADZONE,
): PlayerInputAxes {
  const out = { x: 0, z: 0 };
  normalizePlayerInputInto(x, z, out, deadzone);
  return out;
}

/**
 * Allokationsfreie Form desselben Vertrags (Frame-Pfad, AGENTS.md: keine
 * Allokationen im Frame) — schreibt in `out` und gibt es zurück.
 */
export function normalizePlayerInputInto(
  x: number,
  z: number,
  out: PlayerInputAxes,
  deadzone = PLAYER_INPUT_DEADZONE,
): PlayerInputAxes {
  const ax = Number.isFinite(x) ? x : 0;
  const az = Number.isFinite(z) ? z : 0;
  const len = Math.hypot(ax, az);
  if (!(len > deadzone)) {
    out.x = 0;
    out.z = 0;
    return out;
  }
  const mag = Math.min(1, (len - deadzone) / (1 - deadzone));
  out.x = (ax / len) * mag;
  out.z = (az / len) * mag;
  return out;
}

/** Frame-Zyklus der Interimslösung: 4 Lauf-Frames über 32 Ticks. */
const FRAME_TICKS = 8;
/** v3-Figur: Todesanimation — Ring-Kapazität und Dauer in Sim-Sekunden. */
const FIGURE_DYING_CAPACITY = 64;
export const FIGURE_DYING_SECONDS = 3.0; // K205/K206: Fall (0,4-0,7 s) + Rueckprall + 1,2 s Liegen + 0,8 s Dissolve
const FIGURE_HIT_DECAY = 1 / 0.16; // Trefferblitz ~0,16 s

/** K523: lokaler 0..1-Hash fuer Spawn-Winkel/Radius (gleiche Mischung wie hordeUnit). */
function hordeUnitLocal(uid: number, salt: number): number {
  let h = (Math.imul((Math.floor(uid) + 1) >>> 0, 0x9e3779b1) ^ Math.imul((salt + 1) >>> 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Separierradius-Pad für die Hash-Abfrage (siehe systems-movement). */
const SEPARATION_QUERY_PAD_PX = 10;

/** Geister (phaser/wisp) und Flieger ignorieren Ort-Hindernisse (Bauplan). */
function enemyIgnoresOrt(def: { flying?: boolean; archetype?: string; id?: string }): boolean {
  return !!def.flying || def.archetype === "phaser" || def.id === "wisp";
}

/** K205/K206: grosse Flieger kreisen 5..7 m um die Heldin und stuerzen im Angriff. */
function istFlugOrbit(id: string): boolean {
  return id === "harpy" || id === "reaper_bat";
}

/** Ein gespielter Gegner der Bind-Welt (Live-Wahrheit wie im Run-Adapter). */
interface BindEnemy {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  radius: number;
  /** K341: halbe echte Modellbreite in px (nicht der alte Trefferradius). */
  bodyRadiusPx: number;
  /** K341: Haltabstand zu Mira in px (Mira-Radius + Koerperradius + 0,15 m). */
  haltPx: number;
  /** K341: Ringplatz-Winkel um Mira (rad) und Reihe (0 = Ring, 1 = dahinter). */
  ringAngle: number;
  ringRow: number;
  /** K341: zusaetzlicher Abstand hinter dem Haltabstand (0 = Ring, 0,5 m = 2. Reihe, ...). */
  ringPadPx: number;
  speed: number;
  alive: boolean;
  boss: boolean;
  elite: boolean;
  freezeTimer: number;
  slowTimer: number;
  slowFactor: number;
  telegraph: number;
  /** Def-Index (soa.type). */
  defIndex: number;
  /** Bewegungsrichtung des letzten Schritts (Interims-facing, renderer-seitig). */
  dirX: number;
  dirY: number;
  /** Spawn-UID (Separations-Tiebreak, wie v1). */
  uid: number;
  /** Alter in Sim-Sekunden (shouldRecycle-Vertrag, Cap-Recycling K2). */
  age: number;
  /** Kontaktschaden (nur fullGame; skaliert beim Spawn). */
  damage: number;
  /** Splitter-Generation (0 = normal, max 2). */
  splitDepth: number;
  /** Archetyp-KI-Zustand (nur fullGame). */
  ai: AiState | null;
  /** KI-Takt (fullGame): Denk-Pause in Ticks + gecachte Richtung/Tempo. */
  aiThinkIn: number;
  aiDirX: number;
  aiDirY: number;
  aiSpeedMul: number;
  /** v3-Figur: Trefferblitz-Timer 0..1 (Renderer-Anim, kein Sim-Verhalten). */
  hitTimer: number;
  /** K535: Toetende Waffenart (0 neutral, 1 Feuer, 2 Frost, 3 Blitz). */
  deathKind: number;
  /** K315: Angriffsbeginn in Spielzeit (s), -1 = keiner. */
  atkStart: number;
  /** K315: Angriffsart (ANGRIFF_ART). */
  atkArt: number;
  /** K315: Zielwinkel (Welt-Yaw, atan2(dx, dz)). */
  atkZiel: number;
  /** K315: naechster geplanter Kontaktschlag (Takt des Schadens), -1 = keiner. */
  atkNextStart: number;
  /** K315: Telegraph-Zustand des Vorticks (0/1). */
  wasTelegraph: number;
  /** K469: Angriffsprofil je Gegner einmal vorberechnet (bitgleich, spart Lookups je Tick). */
  atkDur: number;
  atkMitte: number;
  atkOff: number;
  /** Ort-Auftauchen: Restdauer (s), in der der Gegner noch nicht laeuft. */
  emergeTimer: number;
  /** Ort-Auftauchen: lokaler Yaw fuer die Figuren-Spur. */
  emergeYaw: number;
  /** K523: Gesamtdauer des Auftritts (0 = aus dem Nebel gelaufen). */
  emergeTotal: number;
  /** K523: Treffer war schwer (Taumelschritt + Fangschritt). */
  hitHeavy: number;
  /** K523: HP beim Spawn (Bezug fuer schwere Treffer). */
  spawnHp: number;
  /** Ort: Feststeck-Erkennung (Sekunden ohne Fortschritt trotz Bewegungswunsch). */
  stuckTimer: number;
  lastX: number;
  lastY: number;
  /** Ort: 3-s-Ringpuffer (0,1 s Takt) gegen langsames/zurueckschwingendes Stehen. */
  stuckRing: Float32Array;
  stuckRingIdx: number;
  stuckRingN: number;
  stuckRingTick: number;
  /** K430: Platz um die Heldin (0..7 innen, 8..19 aussen, ab 20 Flanke, -1 keiner). */
  hordeSlot: number;
  /** K430/K523: feste Streuung je UID (Phase, Tempo, Groesse, Neigung, Gang). */
  hordePhase: number;
  hordeTempo: number;
  hordeSize: number;
  hordeTilt: number;
  hordeGait: number;
  /** K430: Angriffs-Token (hoechstens HORDE_MAX_ATTACKERS zugleich). */
  hordeToken: boolean;
  /** K430: Zeitpunkt der naechsten Angriffsfrage (s). */
  hordeRetryAt: number;
  /** K430: Zaehler der Angriffsfragen (deterministischer Versatz). */
  hordeAsks: number;
  /** K430: Zeitpunkt der Token-Vergabe (s) fuer Zeitueberlauf. */
  hordeTokenAt: number;
  /** K469: Listenindex im kompakten entities-Array waehrend resolveRingSeparation. */
  ringIdx: number;
  /** K469: Hindernisse ignorieren (Flieger/Geist/Wisp), einmal je Gegner. */
  ignoreOrt: boolean;
  /** K371: 0,5-s-Fortschrittsfenster, seitliches Ausweichen und Trennung. */
  tickStartX: number;
  tickStartY: number;
  progTime: number;
  progWant: number;
  progGot: number;
  wantStep: number;
  sepX: number;
  sepY: number;
  slideTime: number;
  slideX: number;
  slideY: number;
  /** K205/K206: Flugkreis um die Heldin (Winkel rad, Radius px 5..7 m). */
  flugWinkel: number;
  flugRadius: number;
}

/** Gegner-Projektil (nur fullGame: ranged/summoner/Bosse). */
interface BindEnemyShot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  active: boolean;
  /** K314: sichtbare Art (Form/Farbe), Ursprungshoehe (Meter), Flugalter (s). */
  kind: EnemyShotKind;
  heightM: number;
  age: number;
  /** K314: visueller Ursprungsversatz (px) von Koerpermitte zu Mund/Hand/Knochen. */
  offX: number;
  offZ: number;
  /** STRUKTUR K337: Absender fuer den Beweiszaehler (>=0 Gegner-Index, <=-2 Boss-Index, -1 keiner). */
  owner: number;
}

/** K314: Einschlag eines Gegner-/Boss-Geschosses fuer die 3D-Effekt-Ebene. */
export interface BindEnemyShotImpact {
  /** Meter (wie die Render-Sichten). */
  x: number;
  y: number;
  kind: EnemyShotKind;
  hitPlayer: boolean;
  tick: number;
}

/** Telegraphen-/Flächenschaden (Boss-Angriffe, fullGame). */
interface BindHazard {
  x: number;
  y: number;
  radius: number;
  damage: number;
  /** Restzeit bis zum Einschlag (Telegraph). */
  timer: number;
  /** K448: urspruengliche Warnzeit (fuer dunklen Bodenriss-Fortschritt). */
  timer0: number;
  /** Nach dem Einschlag: Restdauer der Flaeche (Giftpfuetze). */
  linger: number;
  /** Schadenstakt fuer linger-Flaechen (s). */
  tickTimer: number;
  tickInterval: number;
  active: boolean;
  /** K315: Besitzer-Bossindex (fuer Angriffsereignis), -1 = keiner. */
  ownerBoss: number;
}

/**
 * Interner Boss-Zustand je Slot (K2): Spawn über den echten Boss-Director,
 * Bewegung renderer-seitig (Interim — siehe Lane-Doku K1/K2), Catch-up über
 * den Sim-Export `bossSpeedFor` (Agent-Form strukturell: nur `farSeconds`).
 */
interface BindBoss {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** Bewegungsrichtung des letzten Schritts (→ facing-Oktant). */
  dirX: number;
  dirY: number;
  /** Sekunden in Folge jenseits der Catch-up-Distanz (accrueBossCatchup). */
  farSeconds: number;
  /** Angriffs-Pause (BossAgentTiming-Form). */
  timer: number;
  /** Kampfzeit in s (damageFor-Boss-Enrage-Schwelle, K2). */
  age: number;
  /** Endboss-Phase 1..3 (fullGame). */
  phase: number;
  /** Rotierender Angriffszaehler (nextBossAttack). */
  attackCounter: number;
  /** Laufende Telegraph-Angriffe (Restzeit + Def). */
  pending: { timer: number; attack: BossAttackDef; x: number; y: number }[];
  /** Tod bereits verbucht (Truhe/Zähler/Dämmerung) — verhindert Doppelung. */
  defeated: boolean;
  /** K315: Angriffsbeginn in Spielzeit (s), -1 = keiner. */
  atkStart: number;
  /** K315: Angriffsart (ANGRIFF_ART). */
  atkArt: number;
  /** K315: Zielwinkel (Welt-Yaw). */
  atkZiel: number;
  /** Ort-Auftauchen: Restdauer (s), in der der Boss noch nicht handelt. */
  emergeTimer?: number;
  /** K448: Gesamtdauer des Auftritts (0 = kein neuer Auftritt). */
  emergeTotal?: number;
  /** K448: Ausholzeit / Schlagdauer / Erholung des laufenden Angriffs. */
  atkWindup?: number;
  atkStrike?: number;
  atkRecover?: number;
  /** K448: Zielpunkt (px) des laufenden Angriffs fuer Bodenrisse. */
  atkX?: number;
  atkY?: number;
  /** K448: Restzeit bis zur Belohnung nach dem Tod (2,0 s). */
  todTimer?: number;
}

/**
 * BossMirror-Slot (K2 m11-render3d-boss-sim-bind): tick-genauer Zustand EINES
 * der 6 Boss-Slots, gepflegt in `mirrorBosses()` (Meter, wie die Enemy-Mirrors).
 * Strukturell konsumiert von `BossBillboardLayer.syncMirror` (bosses.ts) —
 * kein Import der Render-Seite hier (diese Datei bleibt three/phaser-frei).
 */
export interface BossMirrorSlot {
  /** Slot-/Boss-Index 0..BOSS_COUNT-1 (≈ BOSSES[i], BOSS_IDS[i]). */
  readonly index: number;
  /** Boss-Id aus src/data/bosses.ts (z. B. "moor_queen"). */
  readonly bossId: string;
  /** Position in Metern; PARK_M, wenn der Slot inaktiv ist. */
  readonly x: number;
  readonly z: number;
  /** HP-Anteil 0..1 (0 für inaktive/tote Slots). */
  readonly hpRatio: number;
  /** 8-Richtungen-Oktant aus Bewegungsrichtung (0 = +z, wie die Gegner). */
  readonly facing: number;
  /** false = ungespawnt/gestorben → Slot geparkt, kein Render. */
  readonly alive: boolean;
  /** K315: Angriffsbeginn in Spielzeit (s, -1 = keiner). */
  readonly angriffStart?: number;
  /** K315: Angriffsart (ANGRIFF_ART). */
  readonly angriffArt?: number;
  /** K315: Zielwinkel (Welt-Yaw). */
  readonly zielWinkel?: number;
  /** K448: Auftritt Restzeit/Gesamt (s). */
  readonly emergeT?: number;
  readonly emergeTotal?: number;
  /** K448: Angriffsphasen (s). */
  readonly angriffWindup?: number;
  readonly angriffStrike?: number;
  readonly angriffRecover?: number;
}

/** 8-Richtungen-Octant aus einem Richtungsvektor (0 = +z, wie advanceMockSim). */
function facingOctant(dx: number, dz: number): number {
  if (dx === 0 && dz === 0) return 0;
  const a = Math.atan2(dx, dz);
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}

/**
 * Bind-Quelle: echte Sim-Kette als `SimSource` (Interface aus mockSim.ts, K2).
 */

/** K303: Waffenart -> Gestentyp (Wurf, Rufen, Kreis). */
export function gestureKindForCast(id: string, weaponId: string, behavior: string): CastGestureKind {
  const key = id || weaponId;
  if (key === "storm" || key === "thunder_seal" || behavior === "storm" || behavior === "thunder_seal") return "summon";
  if (
    key === "frost" || key === "eternal_winter" || key === "lantern" || key === "soul_beacon"
    || behavior === "frost" || behavior === "lantern" || behavior === "eternal_winter" || behavior === "soul_beacon"
  ) return "circle";
  return "throw";
}

export class SimBindSource implements SimSource {
  readonly kind = "sim" as const;
  label: string;

  /** Renderer-SoA-Sicht (mockSim-SimView-Form, Meter) — kapazitätsstabil. */
  readonly view = {
    playerX: 0,
    playerZ: 0,
    playerDirX: 0,
    playerDirZ: 1,
    count: 0,
    /** Belegte Slots 0..count-1 (M1-Fix): der Render-Pfad las bisher
     *  sim.count = Kapazitaet 1024 und zeichnete 1021 geparkte Instanzen.
     *  K442: aliveCount zaehlte nur lebende Slots; lueckenbehaftete Slots
     *  (z.B. 16/17/19/21/29) wurden dadurch nicht gezeichnet (Sichtbar-Waechter
     *  Tablet 0:30 13/14). Belegte Slots = RealSimView.enemyCount. */
    enemyCount: (): number => this.simView.enemyCount,
    x: new Float32Array(ENEMY_SOA_CAPACITY),
    z: new Float32Array(ENEMY_SOA_CAPACITY),
    vx: new Float32Array(ENEMY_SOA_CAPACITY),
    vz: new Float32Array(ENEMY_SOA_CAPACITY),
    type: new Uint8Array(ENEMY_SOA_CAPACITY),
    frame: new Uint8Array(ENEMY_SOA_CAPACITY),
    facing: new Uint8Array(ENEMY_SOA_CAPACITY),
    /** v3-Figur: Trefferblitz 0..1 je lebendem Slot. */
    hit: new Float32Array(ENEMY_SOA_CAPACITY),
    /** v3-Figur: Alter seit Spawn in s (Auftauchen, Trefferradius aus). */
    spawnAge: new Float32Array(ENEMY_SOA_CAPACITY),
    /** K315: Angriffszustand je Slot (Spielzeit, Art, Zielwinkel). */
    angriffStart: new Float32Array(ENEMY_SOA_CAPACITY).fill(ANGRIFF_KEIN),
    angriffArt: new Uint8Array(ENEMY_SOA_CAPACITY),
    zielWinkel: new Float32Array(ENEMY_SOA_CAPACITY),
    /** K430/K523: feste Startphase/Groesse/Neigung/Gangart je UID. */
    phase: new Float32Array(ENEMY_SOA_CAPACITY),
    size: new Float32Array(ENEMY_SOA_CAPACITY).fill(1),
    tilt: new Float32Array(ENEMY_SOA_CAPACITY),
    gait: new Uint8Array(ENEMY_SOA_CAPACITY),
    hitHeavy: new Float32Array(ENEMY_SOA_CAPACITY),
    /** K523: Auftritt-Gesamtdauer (0 = aus dem Nebel gelaufen). */
    emergeTotal: new Float32Array(ENEMY_SOA_CAPACITY),
    /** v3-Figur: kurze Todesanimation (Render-Ring, keine Sim-Regel). */
    dying: {
      count: 0,
      x: new Float32Array(FIGURE_DYING_CAPACITY),
      z: new Float32Array(FIGURE_DYING_CAPACITY),
      type: new Uint8Array(FIGURE_DYING_CAPACITY),
      facing: new Uint8Array(FIGURE_DYING_CAPACITY),
      frame: new Uint8Array(FIGURE_DYING_CAPACITY),
      age: new Float32Array(FIGURE_DYING_CAPACITY),
      /** K535: Waffenart des toetenden Treffers (0 neutral, 1 Feuer, 2 Frost, 3 Blitz). */
      kind: new Uint8Array(FIGURE_DYING_CAPACITY),
    },
    time: 0,
  };

  /**
   * BossMirror (K2 m11-render3d-boss-sim-bind): SoA-Sicht der 6 Boss-Slots,
   * tick-genau wie die Enemy-Mirrors gepflegt (`mirrorBosses()` in stepTick).
   * Inaktive/verstorbene Slots sind geparkt (x/z = PARK_M, hpRatio 0, alive 0)
   * — kein Geister-Render (gleiche Linie wie die geparkten Enemy-Slots).
   */
  readonly bossView = {
    /** Slot-Anzahl = BOSS_COUNT (konstant, Slot i ≙ BOSSES[i]). */
    count: BOSS_COUNT,
    /** Boss-Id je Slot (BOSSES[i].id, statisch). */
    bossIds: BOSSES.map((b) => b.id) as readonly string[],
    x: new Float32Array(BOSS_COUNT),
    z: new Float32Array(BOSS_COUNT),
    hpRatio: new Float32Array(BOSS_COUNT),
    facing: new Uint8Array(BOSS_COUNT),
    alive: new Uint8Array(BOSS_COUNT),
    /** K315: Angriffszustand je Boss-Slot. */
    angriffStart: new Float32Array(BOSS_COUNT).fill(ANGRIFF_KEIN),
    angriffArt: new Uint8Array(BOSS_COUNT),
    zielWinkel: new Float32Array(BOSS_COUNT),
    /** K448: Auftritt (Restzeit/Gesamt) und Angriffsphasen. */
    emergeT: new Float32Array(BOSS_COUNT),
    emergeTotal: new Float32Array(BOSS_COUNT),
    angriffWindup: new Float32Array(BOSS_COUNT),
    angriffStrike: new Float32Array(BOSS_COUNT),
    angriffRecover: new Float32Array(BOSS_COUNT),
    angriffX: new Float32Array(BOSS_COUNT),
    angriffZ: new Float32Array(BOSS_COUNT),
    /** K448: aktive Boss-Trefferflaechen (Telegraph) fuer dunkle Bodenrisse. */
    hazards: {
      count: 0,
      x: new Float32Array(24),
      z: new Float32Array(24),
      radius: new Float32Array(24),
      timer: new Float32Array(24),
      total: new Float32Array(24),
      linger: new Float32Array(24),
      owner: new Int8Array(24),
    },
  };

  /**
   * K314: lesende Spiegelung aller aktiven Gegner-/Boss-Geschosse (Meter) —
   * der 3D-Renderer zeichnet jedes aktive enemyShots-Objekt sichtbar.
   */
  readonly enemyShotView = {
    count: 0,
    x: new Float32Array(256),
    z: new Float32Array(256),
    vx: new Float32Array(256),
    vz: new Float32Array(256),
    radius: new Float32Array(256),
    kind: new Uint8Array(256),
    heightM: new Float32Array(256),
    age: new Float32Array(256),
    offX: new Float32Array(256),
    offZ: new Float32Array(256),
    owner: new Int16Array(256).fill(-1),
  };
  /** K314: Einschlag-Ereignisse (Flug/Wand/Spieler) seit dem letzten Drain. */
  readonly enemyShotImpacts: BindEnemyShotImpact[] = [];

  /** Echter SimView-Vertrag (src/sim/view.ts) über den SoA-Kern. */
  readonly simView: RealSimView;

  /** Fester Ort (Spur KARTE); null = alte prozedurale Welt (Bestands-Tests). */
  readonly ort: OrtDef | null;
  readonly ortRuntime: OrtRuntime | null;
  readonly ortSpawn: OrtSpawnDirector | null;
  private readonly ortSteer = { x: 0, y: 0 };
  // K47/K75: allokationsfreie Scratch-Objekte/Puffer im 60-Hz-Pfad (vorher
  // ~20k Objekte/s bei 60 Gegnern -> GC-Ausreisser von 50-77 ms).
  private readonly ortResolveScratch = { x: 0, y: 0, hit: false };
  private readonly ortStepScratch = { x: 0, y: 0, terrainFactor: 1, hit: false, moving: false };
  private readonly ortLocalScratch = { x: 0, z: 0 };
  private readonly botTX = new Float32Array(1024);
  private readonly botTY = new Float32Array(1024);
  private readonly botTR = new Float32Array(1024);
  private readonly botTW = new Float32Array(1024);
  /** Ort: wie oft der Spieler an der Feldgrenze abgegleitet ist (Beleg). */
  ortEdgeHits = 0;
  /** Ort: Recycling feststeckender Gegner an einer nahen Quelle (Beleg). */
  ortRelocations = 0;
  /** Ort: Recycling weit zurueckgefallener Gegner an einer nahen Quelle. */
  ortRecycles = 0;

  // ── K538: sechs entdeckbare Orte (fester Friedhof, Spielermodus) ──────────
  /** Deterministische Orts-Logik (drei aktive Orte je Startzahl). */
  orte: OrteLogik | null = null;
  /** Hinweis am unteren Rand (Serie monoton, Text/Klang aus vorhandenen Klaengen). */
  ortHinweisSerial = 0;
  ortHinweisText = "";
  ortHinweisKlang = "";
  private orteRng!: SeededRng;
  private glockeUids: number[] = [];
  private glockeWelleLaeuft = false;
  private waechterUid = -1;


  /**
   * Eigener Ereignisring der Bind-Quelle (K1 m11-render3d-simsource-levelup):
   * die Quelle emittiert LEVEL_UP tick-genau in einen fest vorallokierten Ring
   * (Vertrag src/sim/events.ts); Consumer (Powerup-Ebene) drainiert je Frame
   * mit `events.drain(handler)`. Bewusst GETRENNT vom Fx-Ring in main.ts:
   * dessen Brücke (simEventsBridge.ts) leitet SPAWN/DEATH als Delta-Detektor
   * aus der SoA-Sicht ab — Level-Ups sind Quellen-Zustand (XP/Level), kein
   * Delta, und ihr Ring-Vertrag verbietet Push während des Drains.
   */
  readonly events = new SimEventRing(SIM_LEVELUP_EVENT_CAPACITY);

  /** XP/Level-Stand der Bind-Welt — geändert NUR über die echte applyXp-SSOT. */
  private readonly xpState: XpState = { level: 1, xp: 0, pendingLevelUps: 0 };
  /** Telemetrie: emittierte LEVEL_UP-Ereignisse (seit Konstruktion). */
  levelUpsEmitted = 0;

  /** Aktuelles Level der Bind-Welt (XP-SSOT, Test/Probe). */
  get level(): number {
    return this.xpState.level;
  }

  /** Gesammelte XP im aktuellen Level (XP-SSOT, Test/Probe). */
  get xp(): number {
    return this.xpState.xp;
  }

  readonly clock = new SimClock();
  readonly tick = { value: 0 };

  private readonly soa = new EnemySoA();
  /**
   * Angemeldete HIT-Sinks (Lane m11-render3d-hit-live-bind K2): je Consumer
   * (FxLayer-Ring, ggf. weitere) EIN Eintrag. Vorab leer, Befüllung nur beim
   * Szenen-Aufbau — der Treffer-Pfad iteriert allokationsfrei darüber.
   */
  private readonly hitSinks: SimHitSink[] = [];
  private readonly playerSoa = new PlayerSoA();
  private readonly entities: BindEnemy[] = [];
  private readonly hash = new SpatialHash<BindEnemy>();
  private readonly scratch: BindEnemy[] = [];
  /** K341: eigener Hash fuer die weiche Gegner-Gegner-Trennung (Zellgroesse 64). */
  private readonly ringHash = new SpatialHash<BindEnemy>(64);
  private readonly ringScratch: BindEnemy[] = [];
  private readonly ringOrder: BindEnemy[] = [];
  /** K469: Paarliste als Indizes + vorberechnete Werte (bitgleiche Trennung, schneller). */
  private static readonly RING_MAX_PAIRS = 4000;
  private readonly ringX = new Float64Array(ENEMY_SOA_CAPACITY);
  private readonly ringY = new Float64Array(ENEMY_SOA_CAPACITY);
  private readonly ringPairA = new Int32Array(SimBindSource.RING_MAX_PAIRS);
  private readonly ringPairB = new Int32Array(SimBindSource.RING_MAX_PAIRS);
  private readonly ringPairMinD = new Float64Array(SimBindSource.RING_MAX_PAIRS);
  private readonly ringPairMinD2 = new Float64Array(SimBindSource.RING_MAX_PAIRS);
  private readonly ringPairShareE = new Float64Array(SimBindSource.RING_MAX_PAIRS);
  private readonly ringMoved = new Int32Array(ENEMY_SOA_CAPACITY);
  /** K341: Spieler-Positionshistorie fuer 0,15 s Folge-Verzoegerung. */
  private readonly playerHistX = new Float32Array(16);
  private readonly playerHistY = new Float32Array(16);
  private playerHistHead = 0;
  private playerHistCount = 0;
  private ringFormationTimer = 0;
  /** K341: nach der Trennung neu gespawnte Gegner (Boss-Ruf/Splitter) nachziehen. */
  private ringSpawnDirty = false;
  /** K341: Mindesttakt zwischen zwei Kontakttreffern (DPM-Balance, Sekunden). */
  private contactNextAt = 0;
  private readonly moveParams: EnemyMoveParams = {
    playerX: 0,
    playerY: 0,
    radius: 6,
    uid: 0,
    speed: 0,
    statusMul: 1,
    speedMul: 1,
    terrainFactor: 1,
    moveX: 0,
    moveY: 0,
    dt: SIM_TICK_STEP,
  };
  private rng: SeededRng;
  private seed: number;
  private readonly playerParams = {
    dx: 0,
    dy: 0,
    speed: BOT_SPEED_PX,
    terrainFactor: 1,
    dt: SIM_TICK_STEP,
  };

  private px = WORLD_SIZE / 2;
  private py = WORLD_SIZE / 2;
  /**
   * Spieler-Eingabe (K1): EIN Kanal, bereits normalisiert (Deadzone +
   * Längenklemme via `normalizePlayerInput`). (0,0) = keine Eingabe → der
   * bisherige Bot-Pfad läuft bitgleich weiter. Nur der SPIELERMODUS liest die
   * Achsen; Bot/aus ignorieren sie (Bestands-Pins bleiben unberührt).
   */
  private inputX = 0;
  private inputZ = 0;
  /**
   * Übernahme-Latch (K1/B-Kriterium K5b): solange NIE eine echte Eingabe kam,
   * fährt der Bot-Pfad (Demo/Proben bitgleich). Die erste Eingabe ≠ 0 schaltet
   * den Autopiloten für diesen Lauf DAUERHAFT ab — Loslassen heißt danach
   * „stehen bleiben", nicht „Bot übernimmt wieder" (sonst wandert der Spieler
   * nach dem Loslassen von selbst weiter, K5b „keine Bot-Kreisbahn").
   */
  private manualTakeover = false;
  /** Scratch der Eingabe-Normalisierung (kein Allokat im Frame-Pfad). */
  private readonly inputScratch: PlayerInputAxes = { x: 0, z: 0 };
  private spawnBudget = 0;
  private lastMinute = -1;
  private nextUid = 1;
  /** Anzahl LEBENDER Slots (Status/Probe — view.count ist die Kapazität). */
  private aliveCount = 0;

  /** Boss-Director-Flags (K2, Vertrag stepBossDirector): Slot i gespawnt. */
  private readonly bossFlags: boolean[] = new Array(BOSS_COUNT).fill(false);
  /** Boss-Director-Scratch (kein Hot-Path-Allokat, wie Run.bossDueScratch). */
  private readonly bossDue: number[] = [];
  /** Interner Boss-Zustand je Slot (null = nie gespawnt). */
  private readonly bossState: (BindBoss | null)[] = new Array(BOSS_COUNT).fill(null);

  // ── Kampf/Chest/Dawn (K2/K3 m11-render3d-simsource-runsource) ─────────────

  /** Blick-/Laufrichtung (normiert) — Halbkreis-Achse der Nahkampf-Waffen. */
  private lookX = 0;
  private lookY = 1;

  /** Kampf aktiv? (Mode !== null, siehe `combatMode`; opt-in via `enableBindCombat`) */
  private readonly combatActive: boolean;
  /**
   * Kampf-Modus (K2a): "bot" = Guard-Bot-Build, "player" = Spieler-Build,
   * null = Kampf aus. Öffentlich lesbar (Belege/Tests/Entry-Verdrahtung).
   */
  readonly combatMode: BindCombatMode | null;
  /** EIGENER RNG-Strom des Kampfs — der Wellen-Strom bleibt bitgleich. */
  private combatRng: SeededRng;
  /** EIGENER Level-up-Angebotsstrom (nur "player", nie combat-/Wellen-RNG). */
  private levelUpRng: SeededRng;
  /** K404: eigener Truhen-Strom des guten Bots (entkoppelt von combatRng). */
  private chestRng: SeededRng;
  /** 6 Evo-Waffen (L8-Basis + Passiv-Mods), Feuertimer je Waffe. */
  private readonly weapons: BindWeapon[] = [];
  /**
   * Sim-Tick des letzten Sicht-Schusses je Waffe (K1). Der Treffer-Pfad und das
   * Fehlschuss-Fire-Event teilen sich EIN Fenster je Cooldown, damit ein
   * Retry-Fenster (Fehlschuss -> Treffer im selben Cooldown) kein zweites
   * Sprite erzeugt (Doppel-Sprite-Verbot der Karte).
   */
  private readonly lastShotVisualTick = new Map<string, number>();
  /** Projektil-Pool (Kapazität MAX_PROJECTILES, Slots werden wiederverwendet). */
  private readonly projectiles: BindProjectile[] = [];
  /** Truhen-Director (Chest-Records, Vertrag systems-chest). */
  private readonly chestDirector = new ChestDirectorSoA();
  /** XP-Gem-Director (Drop/Merge/Sammel, Vertrag systems-chest). */
  private readonly gems = new GemDirectorSoA();
  /** Aufsammelradius in px (Bot: Basis × Charm; Spieler: effectivePickupRadius). */
  private pickupRadiusPx = PICKUP_RADIUS_BASE_PX;
  /**
   * Aktiver Charakter des Spielermodus (K2/K3 m11-render3d-bind-parietaet-
   * skalierung): vormals die Konstante BIND_PLAYER_CHARACTER. Startwert = der
   * erste sichtbare Held (hero.ts HERO_IDS[0] = "kael"); setPlayerCharacter()
   * tauscht ihn zur Laufzeit (Build + Mods neu, kein Level-Up, keine Welle).
   */
  private playerCharacter: CharacterId = BIND_PLAYER_CHARACTER;
  /** Spieler-Build (nur "player"): eigener Build, solange kein Ziel registriert.. */
  private playerBuild: ProgressionBuild | null = null;
  /** Zuletzt abgeleitete Build-Referenz (Builds sind immutable → Ref-Vergleich). */
  private lastPlayerBuildRef: ProgressionBuild | null = null;
  /**
   * Aggregat des Spieler-Builds (CHARAKTER.mods + Passiv-Mods), wie es
   * `rebuildPlayerWeapons` ableitet — Quelle fuer die DAUER-Mods
   * (`effectiveDuration`: Sanduhr/Hourglass). Bot/aus: null → Faktor 1,0
   * (bitgleich, dort gibt es keinen Spieler-Build).
   */
  private playerAgg: AggregateStats | null = null;
  /** Feuertimer je Slot-Id — ein Rebuild darf keinen Sofortschuss auslösen. */
  private readonly playerSlotTimers = new Map<string, number>();
  /** lantern-Orbit je Slot-Id (Standzeit/Schaden/Radius/Treffer-Cooldowns). */
  private readonly playerOrbState = new Map<
    string,
    { timer: number; damage: number; radius: number; hits: Map<number, number> }
  >();
  /** Hash-Query-Scratch (Combat-Trefferkandidaten, kein Allokat im Hot-Pfad). */
  private readonly combatScratch: BindEnemy[] = [];
  /** Gem-Sammel-Scratch (GemStepResult.collects, wiederverwendet). */
  private readonly gemCollects: GemCollectEvent[] = [];
  /** storm-Zielkandidaten (v1-Zielbox), wiederverwendet (kein Frame-Allokat). */
  private readonly stormScratch: BindEnemy[] = [];
  /** storm-Kettenblitz: bereits getroffene uids des aktuellen Blitzes. */
  private readonly stormHit: number[] = [];
  /** storm: lebende Bosse in der v1-Zielbox (Slot-Indizes), wiederverwendet. */
  private readonly stormBossScratch: number[] = [];

  /** Beleg: Bosse besiegt (seit Konstruktion) — Gate bosses-defeated. */
  bossesDefeatedCount = 0;
  /** Beleg: Gegner-Kills (seit Konstruktion) — Paritaets-Endzustand (K4). */
  kills = 0;
  /** Stop-Uhr (Lane m11-render3d-hitstop-lokal): eine Deadline + Cooldown. */
  private readonly hitStopClock = new HitStopClock();
  /** ?hitstop=0 schaltet den Hook vollstaendig ab (Default AN). */
  private hitStopEnabled: boolean;
  /** Beleg: Truhen gespawnt (Boss-Tode) — Gate chests-6. */
  chestsDroppedCount = 0;
  /** Boss-Spawn-Zeitpunkte (Sekunden, inkl. Endboss 1800) fuer die Abnahme. */
  readonly bossSpawnLog: { index: number; at: number }[] = [];
  /** Zaehler fuer den sichtbaren Hinweis an der Moornebel-Grenze (fullGame). */
  edgeHintSerial = 0;
  private edgeHintCooldown = 0;
  /** Boss-Tod-Zeitpunkte (Sekunden) fuer Kampfdauer-Belege. */
  readonly bossDefeatLog: { index: number; at: number }[] = [];
  /** K448: Angriffs-Ankuendigungen (Aushol-/Schlag-/Erholzeit) je Start. */
  readonly bossAttackLog: {
    index: number; kind: string; windupS: number; strikeS: number; recoverS: number; at: number;
  }[] = [];
  /** Beleg (K2 m11-winter-aura-paritaet): gefeuerte Aura-Ticks (0,4-s-Kadenz). */
  winterAuraTicks = 0;
  /** Beleg (K2): Kampf-Ticks mit >=1 lebenden Ziel im Aura-Radius. */
  winterAuraActiveTicks = 0;
  /** Beleg: Chest-Spawn-Events (Boss-Index, Run-Zeit, faire Position). */
  readonly chestSpawnEvents: BindChestSpawnEvent[] = [];
  /**
   * K27 (Effekte): Blitz-Einschlaege fuer den Renderer (tick-genau, Position
   * in v1-Pixeln). `chain=true` ist ein Ketten-Sprung von (fromX,fromY) nach
   * (x,y); sonst schlaegt der Blitz aus der Wolke auf (x,y) ein.
   */
  readonly stormEvents: BindStormEvent[] = [];

  // ── Truhen-Kette: Öffnung + Evolution-Annahme (K2 m11-sim-evo-chest-bind) ──

  /**
   * Annahme-Ziel der Truhen-Kette (siehe ChestRewardTarget). Default null:
   * die Bind-Quelle erfindet keine zweite Build-SSOT — das Entry (main.ts,
   * fremd geclaimt) registriert `PowerupsLayer.build` als Folgebedarf;
   * Probe/Tests registrieren ihr Ziel selbst (deterministisch).
   */
  chestRewardTarget: ChestRewardTarget | null = null;
  /** Beleg: Truhen geöffnet (seit Konstruktion). */
  chestsOpenedCount = 0;
  /** Beleg: Öffnungs-/Annahme-Momente (tick-stempelt, K3-Test + K4-Probe). */
  readonly chestOpenEvents: BindChestOpenEvent[] = [];
  /**
   * Schuss-Events der Direkt-Waffen OHNE Treffer (K1, FIFO, Deckel
   * FIRE_EVENT_CAP). Consumer `main.ts` drainiert je Frame; ohne Consumer
   * bleibt der Deckel die Speichergrenze (kein Wachstum).
   */
  readonly fireEvents: BindFireEvent[] = [];
  /**
   * K303 (ANIMATION): nur lesende Schusszaehler je Waffen-Slot und die
   * Vorschau-Sicht fuer Miras Zauber-Gesten. Aendert keinen Sim-Zustand/RNG.
   */
  private readonly weaponShotCounts = new Map<string, number>();
  private readonly castPreviewBuf: WeaponCastPreview[] = [];
  /** Beleg: angenommene Evolutionen (id + Annahme-Tick). */
  readonly evolutionsAccepted: BindEvolutionAccepted[] = [];
  /** Geöffnete Chest-Director-Slots (parallel zu chestDirector, kein Re-Open). */
  private readonly chestOpened: boolean[] = [];
  /** Dämmerung läuft (v1: Run.dawn — nach dem Endboss-Tod). */
  private dawn = false;
  /** Endboss getötet, Dämmerung wartet auf den Start (v1: dawnQueued). */
  private dawnQueued = false;
  /** Sekunden seit Dawn-Start (v1: dawnTimer, dawnFinished-Vertrag). */
  private dawnTimer = 0;
  /** Run beendet (Sieg über Dämmerung). */
  private runFinished = false;
  /** Sieg-/Todesgrund ("dawn" | "death") oder null während des Laufs. */
  private resultReason: string | null = null;

  // ── M2-Spielpfad (nur fullGame): Spieler-Vitalwerte, KI, Ergebnis ─────────
  /** Vollstaendiger Spielpfad (Browser-Spielstart); false = Bestands-Probe-Pfad. */
  readonly fullGame: boolean;
  private readonly tabletCap: boolean;
  /** K430: Horden-Regeln aktiv (fullGame-Spielpfad; Negativkontrolle abschaltbar). */
  private readonly horde: boolean;
  private hordeNextStart = -1e9;
  private hordeTokenCount = 0;
  private hordeSlotTick = 0;
  private hordeSpawnCount = 0;
  private hordeFrontCount = 0;
  private readonly hordeCandX = new Float64Array(48);
  private readonly hordeCandZ = new Float64Array(48);
  private readonly hordeOrder: number[] = [];
  private readonly hordeDist: number[] = [];
  private readonly hordeSlotOwner = new Int32Array(512);
  private readonly hordeSlotScratch = { x: 0, y: 0, radiusM: 0 };
  /** K430: Beleg-/Testzaehler (Token-Vergaben, Absagen, groesste gleichzeitige Angriffe). */
  readonly hordeStats = { grants: 0, denials: 0, maxActive: 0, slotRuns: 0 };
  /** Bot-Modus im fullGame (none = menschliche Eingabe/stehen). */
  private botMode: BindBotMode;
  /** Debug-God-Mode (window.__lf.god). */
  private godMode: boolean;
  private playerMaxHp = 90;
  private playerHp = 90;
  private playerInvuln = 0;
  private playerArmor = 0;
  private playerRegen = 0;
  private playerAlive = true;
  /** Serial/Zaehler fuer sichtbares Treffer-Feedback (HUD-Flash). */
  hurtSerial = 0;
  lastHurtAmount = 0;
  lastHurtSource = "";
  /** K316: Trefferrichtung vom Angreifer weg (Weltachsen x/z, normiert). */
  lastHurtDirX = 0;
  lastHurtDirZ = 0;
  /** K316: Tod haelt Spielzeit/Wertung fest und bremst Gegner in 0,4 s ab. */
  private deathHoldActive = false;
  private deathHoldAge = 0;
  private deathTimeFrozen = false;
  private deathTimeS = 0;
  /** Aufgenommener Schaden je Quelle (Balance-/Diagnose-Beleg). */
  readonly damageTakenBySource: Record<string, number> = {};
  /**
   * K315 Test-/Beleg-Hook: wird bei jedem Schaden-/Schuss-Ausloeser der
   * Simulation gerufen (nur gesetzt = aktiv, kein Hot-Path-Overhead).
   */
  debugOnAngriff?: (typ: string, art: number, zeit: number, quelle: string) => void;
  /** Schaden je Build-Slot-Id (Ergebnis-Screen, DPS-Nachweis). */
  readonly damageByWeapon: Record<string, number> = {};
  /** Getoetete Gegner/Bosse je Waffe (nur fullGame-Statistik). */
  private aiRng: SeededRng;
  private readonly enemyShots: BindEnemyShot[] = [];
  private readonly hazards: BindHazard[] = [];
  private readonly burnAreas: { x: number; y: number; radius: number; damage: number; timer: number; tickTimer: number }[] = [];
  /** Heil-Essen (fullGame): seltene Herz-Drops (Elite/Boss/jeder 220. Kill). */
  private readonly healPickups: { x: number; y: number; age: number }[] = [];
  /** Sichtbare Herz-Drops fuer die Pickups-Ebene (v1-Pixel, einmalig geleert). */
  readonly heartDropQueue: { x: number; y: number }[] = [];
  private killHealCounter = 0;
  healSerial = 0;
  lastHealAmount = 0;
  private botInputX = 0;
  private botInputZ = 0;
  private botThinkIn = 0;
  /** Letzte gespiegelte lebende Slot-Zahl (Parken nur des alten Ueberhangs). */
  private lastMirrorN = 0;

  constructor(seed = SIM_BIND_SEED, opts?: SimBindOptions) {
    this.seed = seed;
    this.rng = new SeededRng(seed);
    this.aiRng = new SeededRng((seed ^ 0x1f3d5b79) >>> 0);
    this.ort = opts && opts.ort !== undefined ? opts.ort : defaultOrt;
    if (this.ort) {
      this.ortRuntime = new OrtRuntime(this.ort);
      this.ortSpawn = new OrtSpawnDirector(this.ort, this.ortRuntime, seed);
      const st = this.ort.playerStart;
      const w = localToWorld(this.ort, st.x, st.z);
      this.px = w.x * 32;
      this.py = w.z * 32;
    } else {
      this.ortRuntime = null;
      this.ortSpawn = null;
    }
    this.fullGame = opts?.fullGame === true;
    this.tabletCap = opts?.tablet ?? defaultTablet;
    this.horde = opts?.horde === true;
    this.botMode = opts?.bot ?? "none";
    this.godMode = opts?.god === true;
    if (opts?.character) this.playerCharacter = opts.character;
    // K1 (m11-render3d-hitstop-lokal): Default AN; Entry setzt bei ?hitstop=0
    // den Modul-Default VOR dem Bau (setHitStopDefault), Tests/Proben koennen
    // die Option explizit uebergeben.
    this.hitStopEnabled = opts?.hitStop ?? defaultHitStopEnabled;
    // K2a: Modus-Auflösung. `true` == "bot", `false`/kein globaler Modus == aus;
    // ohne Opts gilt der globale Schalter (`enableBindCombat`, Default aus).
    const requested = opts?.combat;
    this.combatMode =
      requested === undefined
        ? bindCombatMode
        : requested === true
          ? "bot"
          : requested === false
            ? null
            : requested;
    this.combatActive = this.combatMode !== null;
    // EIGENER Combat-RNG-Strom (aus dem Seed abgeleitet): Crit-Rolls und
    // Gem-Würfe berühren den Wellen-Strom NICHT — Wellen-Spawns bleiben
    // bitgleich zum combat-freien Verlauf (ERHALT-Pflicht Bestands-Pins).
    this.combatRng = new SeededRng((seed ^ 0x6d2b79f5) >>> 0);
    // EIGENER Level-up-Strom (nur "player"): nie combatRng, nie Wellen-RNG.
    this.levelUpRng = new SeededRng((seed ^ BIND_LEVELUP_RNG_SALT) >>> 0);
    this.chestRng = new SeededRng((seed ^ BIND_CHEST_RNG_SALT) >>> 0);
    this.orteRng = new SeededRng((seed ^ 0x4f525445) >>> 0);
    this.orte = this.ort && this.fullGame && this.combatMode === "player" ? new OrteLogik(seed) : null;
    if (this.combatMode === "player") {
      this.playerBuild = playerStartBuild(this.playerCharacter);
      this.rebuildPlayerWeapons(this.playerBuild);
      this.recomputePlayerVitals(true);
      // v3 M1: kleiner Start-Rueckstand, damit bei 0:10 mindestens drei Gegner
      // im Bild stehen (Rate 0,38/s allein lieferte bis 10 s nur drei Spawns,
      // von denen der erste schon im Flail-Radius stirbt).
      this.spawnBudget = 0.7;
    } else {
      this.pickupRadiusPx = PICKUP_RADIUS_BASE_PX * COMBAT_MODS.pickupRadiusMul;
      if (this.combatActive) this.buildWeapons();
    }
    this.simView = new RealSimView(this.soa);
    // HIT-Anschluss (K2): die Render-Bruecke (simEventsBridge.ts) bekommt in
    // main.ts NUR `simView.enemies` — der Produzent haengt deshalb als eigene
    // Eigenschaft an dieser SoA-Sicht (Vertrag: HitProducerCarrier). Kein Edit
    // an main.ts/src/sim/**, kein zweiter Tick-Pfad.
    (this.soa as EnemySoA & { hitProducer?: SimHitProducer }).hitProducer = this;
    this.label = `REAL (bound, seed=${seed})`;
    this.syncPlayer(0, 0, 0, 1);
    // M2-Startgruppe (fullGame): 1 Fledermaus + 2 Skelette auf einem 6-m-Ring
    // (Mindestabstand 5 m), damit der erste Kill < 5 s und das erste Level-up
    // frueh (ca. 15-25 s) faellt.
    if (this.fullGame && this.combatMode === "player") {
      for (let i = 0; i < FULL_GAME_START_GROUP.length; i++) {
        // Knapp ausserhalb der Sicht-Trapezkante (Rueck-/Seitenbogen), nah
        // genug fuer den ersten Kill in unter 5 s.
        const a = Math.PI + i * (Math.PI / 2);
        const off = outsideViewSpawnOffset(a, SPAWN_RING_RADIUS_M);
        const sx = this.px + mToPx(off.x);
        const sy = this.py + mToPx(off.z);
        if (this.ortSpawn) {
          const pick: SpawnPick = {
            sourceId: "start",
            x: sx,
            y: sy,
            yaw: 0,
            style: i === 0 ? "fly_over" : "dig",
            durationS: i === 0 ? 0.5 : 0.7,
            sinkM: i === 0 ? 1.2 : 0.5,
          };
          this.spawnFromSource(FULL_GAME_START_GROUP[i], pick, false);
        } else {
          this.spawnAt(FULL_GAME_START_GROUP[i], sx, sy);
        }
      }
    }
    // Anfangszustand der Render-Sicht: alle Slots geparkt (weit ausserhalb).
    for (let i = 0; i < ENEMY_SOA_CAPACITY; i++) {
      this.view.x[i] = PARK_M;
      this.view.z[i] = PARK_M;
    }
    // Kapazitäts-Contract: BillboardLayer liest sim.count beim Bau — die
    // Render-Sicht muss also schon VOR dem ersten Tick die volle Kapazität
    // melden (alle Slots geparkt, aliveCount = 0).
    this.mirrorRenderView();
    this.mirrorBosses();

    // Probe-/Beleg-Hook (K2/K4, Muster __lf3dPowerups in powerups.ts): Truhen-
    // Kette der Bind-Quelle für Probes — Debug-Inszenierung, kein Spiel-
    // verhalten. In node (Tests) bleibt das Modul side-effect-frei.
    if (typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>).__lf3dSimBind = {
        source: this,
        debugOpenChest: () => this.debugOpenChest(),
        // K2 (Lane m11-render3d-simsource-debug-spawn): deterministischer
        // Nicht-Boss-Spawn für Belag-/Lesbarkeits-Shots (Typ, Anzahl, Seed).
        debugSpawnEnemyNearPlayer: (typ: string, n: number, seed: number) =>
          this.debugSpawnEnemyNearPlayer(typ as EnemyId, n, seed),
        chestOpenEvents: () => this.chestOpenEvents.map((e) => ({ ...e })),
        evolutionsAccepted: () => this.evolutionsAccepted.map((e) => ({ ...e })),
      };
    }
  }

  /**
   * STRUKTUR L6: Neustart ohne Seitenwechsel — setzt die Simulation in place
   * auf den Startzustand zurueck (gleiche Objekte, gleiche Sichten, kein
   * Neuladen). Fuer "Noch einmal" und "Zum Titel".
   */
  neuStarten(seed: number = this.seed): void {
    this.seed = seed;
    this.label = `REAL (bound, seed=${seed})`;
    this.rng = new SeededRng(seed);
    this.aiRng = new SeededRng((seed ^ 0x1f3d5b79) >>> 0);
    this.combatRng = new SeededRng((seed ^ 0x6d2b79f5) >>> 0);
    this.levelUpRng = new SeededRng((seed ^ BIND_LEVELUP_RNG_SALT) >>> 0);
    this.chestRng = new SeededRng((seed ^ BIND_CHEST_RNG_SALT) >>> 0);
    this.orteRng = new SeededRng((seed ^ 0x4f525445) >>> 0);
    if (this.orte) this.orte.reset(seed);
    this.glockeUids.length = 0;
    this.glockeWelleLaeuft = false;
    this.waechterUid = -1;
    this.ortHinweisText = "";
    this.ortHinweisKlang = "";
    this.tick.value = 0;
    this.clock.reset();
    this.entities.length = 0;
    this.soa.count = 0;
    this.aliveCount = 0;
    this.nextUid = 1;
    this.spawnBudget = 0;
    this.lastMinute = -1;
    this.bossFlags.fill(false);
    this.bossDue.length = 0;
    this.bossState.fill(null);
    this.bossSpawnLog.length = 0;
    this.bossDefeatLog.length = 0;
    this.bossAttackLog.length = 0;
    this.bossesDefeatedCount = 0;
    this.kills = 0;
    this.chestsDroppedCount = 0;
    this.chestsOpenedCount = 0;
    this.chestSpawnEvents.length = 0;
    this.chestOpenEvents.length = 0;
    this.chestOpened.fill(false);
    this.chestDirector.reset();
    this.gems.gems.length = 0;
    this.gems.pendingXp = 0;
    for (const k of Object.keys(this.gems.stats)) {
      (this.gems.stats as unknown as Record<string, number>)[k] = 0;
    }
    this.stormEvents.length = 0;
    this.fireEvents.length = 0;
    this.evolutionsAccepted.length = 0;
    for (const k of Object.keys(this.damageByWeapon)) delete this.damageByWeapon[k];
    for (const k of Object.keys(this.damageTakenBySource)) delete this.damageTakenBySource[k];
    this.hurtSerial = 0;
    this.lastHurtAmount = 0;
    this.lastHurtSource = "";
    this.healSerial = 0;
    this.lastHealAmount = 0;
    this.dawn = false;
    this.dawnQueued = false;
    this.dawnTimer = 0;
    this.runFinished = false;
    this.resultReason = null;
    this.playerAlive = true;
    this.playerInvuln = 0;
    this.lastHurtDirX = 0;
    this.lastHurtDirZ = 0;
    this.deathHoldActive = false;
    this.deathHoldAge = 0;
    this.deathTimeFrozen = false;
    this.deathTimeS = 0;
    this.manualTakeover = false;
    this.inputX = 0;
    this.inputZ = 0;
    this.botInputX = 0;
    this.botInputZ = 0;
    this.botThinkIn = 0;
    this.lookX = 0;
    this.lookY = 1;
    this.projectiles.length = 0;
    this.enemyShots.length = 0;
    this.hazards.length = 0;
    this.burnAreas.length = 0;
    this.healPickups.length = 0;
    this.heartDropQueue.length = 0;
    this.lastShotVisualTick.clear();
    this.playerSlotTimers.clear();
    this.playerOrbState.clear();
    this.weaponShotCounts.clear();
    this.castPreviewBuf.length = 0;
    this.edgeHintSerial = 0;
    this.edgeHintCooldown = 0;
    this.winterAuraTicks = 0;
    this.winterAuraActiveTicks = 0;
    this.killHealCounter = 0;
    this.levelUpsEmitted = 0;
    this.hitStopClock.reset();
    this.events.reset();
    this.xpState.level = 1;
    this.xpState.xp = 0;
    this.xpState.pendingLevelUps = 0;
    this.view.dying.count = 0;
    this.view.angriffStart.fill(ANGRIFF_KEIN);
    this.view.angriffArt.fill(0);
    this.view.zielWinkel.fill(0);
    this.view.phase.fill(0);
    this.view.size.fill(1);
    this.view.tilt.fill(0);
    this.view.gait.fill(0);
    this.view.hitHeavy.fill(0);
    this.view.emergeTotal.fill(0);
    this.hordeNextStart = -1e9;
    this.hordeTokenCount = 0;
    this.hordeSlotTick = 0;
    this.hordeSpawnCount = 0;
    this.hordeFrontCount = 0;
    this.hordeOrder.length = 0;
    this.hordeDist.length = 0;
    this.hordeStats.grants = 0;
    this.hordeStats.denials = 0;
    this.hordeStats.maxActive = 0;
    this.hordeStats.slotRuns = 0;
    if (this.ort) {
      const w = localToWorld(this.ort, this.ort.playerStart.x, this.ort.playerStart.z);
      this.px = w.x * 32;
      this.py = w.z * 32;
    } else {
      this.px = WORLD_SIZE / 2;
      this.py = WORLD_SIZE / 2;
    }
    this.weapons.length = 0;
    this.lastPlayerBuildRef = null;
    if (this.combatMode === "player") {
      this.playerBuild = playerStartBuild(this.playerCharacter);
      this.rebuildPlayerWeapons(this.playerBuild);
      this.recomputePlayerVitals(true);
      this.spawnBudget = 0.7;
    } else {
      this.pickupRadiusPx = PICKUP_RADIUS_BASE_PX * COMBAT_MODS.pickupRadiusMul;
      if (this.combatActive) this.buildWeapons();
    }
    if (this.ortSpawn) this.ortSpawn.events.length = 0;
    if (this.fullGame && this.combatMode === "player") {
      for (let i = 0; i < FULL_GAME_START_GROUP.length; i++) {
        const a = Math.PI + i * (Math.PI / 2);
        const off = outsideViewSpawnOffset(a, SPAWN_RING_RADIUS_M);
        const sx = this.px + mToPx(off.x);
        const sy = this.py + mToPx(off.z);
        if (this.ortSpawn) {
          const pick: SpawnPick = {
            sourceId: "start", x: sx, y: sy, yaw: 0,
            style: i === 0 ? "fly_over" : "dig",
            durationS: i === 0 ? 0.5 : 0.7,
            sinkM: i === 0 ? 1.2 : 0.5,
          };
          this.spawnFromSource(FULL_GAME_START_GROUP[i], pick, false);
        } else {
          this.spawnAt(FULL_GAME_START_GROUP[i], sx, sy);
        }
      }
    }
    for (let i = 0; i < ENEMY_SOA_CAPACITY; i++) {
      this.view.x[i] = PARK_M;
      this.view.z[i] = PARK_M;
    }
    this.lastMirrorN = 0;
    this.mirrorRenderView();
    this.mirrorBosses();
    this.syncPlayer(0, 0, 0, 1);
  }

  /** Öffentlicher Start-Build des Spielermodus (Kopie, siehe `playerStartBuild`). */
  playerStartBuild(): ProgressionBuild {
    return playerStartBuild(this.playerCharacter);
  }

  /**
   * K3 (m11-render3d-bind-parietaet-skalierung): Charakterwechsel zur Laufzeit.
   * Ersetzt die bisherige Konstante `BIND_PLAYER_CHARACTER` als Build-/Mod-Quelle
   * (v1: die Wahl aus der CharSelect-Szene). Baut den Start-Build des neuen
   * Charakters (Startwaffe L1) und leitet Waffen + Mods über
   * `rebuildPlayerWeapons` neu ab. Emittiert KEIN LEVEL_UP, resettet weder
   * XP/Level noch Wellen und verbraucht keinen RNG: derselbe Aufruf liefert
   * dieselbe Build-Signatur. Bot/aus: nur das Feld (dort gibt es keinen
   * Spieler-Build; der Bot behält seinen 6-Evo-Build, bitgleich).
   */
  setPlayerCharacter(id: CharacterId): void {
    this.playerCharacter = id;
    if (this.combatMode !== "player") return;
    const build = playerStartBuild(id);
    this.playerBuild = build;
    this.rebuildPlayerWeapons(build);
    this.recomputePlayerVitals(true);
  }

  /** Spieler-Vitalwerte aus Charakter + Passives neu ableiten (fullGame/M2). */
  private recomputePlayerVitals(fill: boolean): void {
    const c = CHARACTERS[this.playerCharacter];
    const agg = this.playerAgg;
    const oldMax = this.playerMaxHp;
    const newMax = computeMaxHp(c, {
      maxHpPct: agg?.maxHpPct ?? c.mods.maxHpPct ?? 0,
      maxHpFlat: agg?.maxHpFlat ?? c.mods.maxHpFlat ?? 0,
    });
    this.playerMaxHp = newMax;
    this.playerArmor = c.armor + (agg?.armorFlat ?? 0);
    this.playerRegen = agg?.regen ?? c.mods.regen ?? 0;
    if (fill) this.playerHp = newMax;
    else if (this.playerHp > 0 && this.playerAlive) {
      // v1: neue Max-HP durch Passives erhoehen die aktuellen HP mit.
      if (newMax > oldMax) this.playerHp += newMax - oldMax;
      this.playerHp = Math.min(this.playerHp, newMax);
    } else {
      this.playerHp = 0;
    }
    if (this.playerHp > 0 && !this.runFinished) this.playerAlive = true;
  }

  /** Oeffentliche Vital-/Ergebnis-Getter fuer HUD, Flow und Debug-API. */
  get hp(): number { return Math.round(this.playerHp); }
  get maxHp(): number { return this.playerMaxHp; }
  get alive(): boolean { return this.playerAlive; }
  get elapsedSeconds(): number {
    return this.deathTimeFrozen ? this.deathTimeS : this.tick.value * SIM_TICK_STEP;
  }
  get character(): CharacterId { return this.playerCharacter; }
  get bot(): BindBotMode { return this.botMode; }
  xpRatio(): number {
    if (!this.fullGame) return xpProgress(this.xpState);
    const need = fullGameXpToNext(this.xpState.level);
    return Math.max(0, Math.min(1, this.xpState.xp / Math.max(1, need)));
  }
  /** K518: Schonzeit nach dem Schliessen von Pause/Stufenaufstieg (kein Treffer). */
  setInvulnGrace(seconds: number): void {
    const s = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    if (s > this.playerInvuln) this.playerInvuln = s;
  }

  setGod(on: boolean): void {
    this.godMode = Boolean(on);
    if (this.godMode && this.playerHp <= 0) {
      this.playerHp = 1;
      this.playerAlive = true;
      if (this.resultReason === "death") {
        this.resultReason = null;
        this.runFinished = false;
        this.deathHoldActive = false;
        this.deathTimeFrozen = false;
      }
    }
  }
  get god(): boolean { return this.godMode; }

  /** Ergebnis-Snapshot fuer den Ergebnis-Screen (M2). */
  resultSummary(): {
    finished: boolean;
    victory: boolean;
    resultReason: string | null;
    time: number;
    kills: number;
    level: number;
    character: CharacterId;
    hp: number;
    maxHp: number;
    bossesDefeated: number;
    chestsOpened: number;
    damageByWeapon: Record<string, number>;
    damageTakenBySource: Record<string, number>;
    bossSpawns: { index: number; at: number }[];
    bossDefeats: { index: number; at: number }[];
  } {
    return {
      finished: this.runFinished,
      victory: this.runFinished && this.resultReason === "dawn",
      resultReason: this.resultReason,
      time: this.elapsedSeconds,
      kills: this.kills,
      level: this.level,
      character: this.playerCharacter,
      hp: this.hp,
      maxHp: this.playerMaxHp,
      bossesDefeated: this.bossesDefeatedCount,
      chestsOpened: this.chestsOpenedCount,
      damageByWeapon: { ...this.damageByWeapon },
      damageTakenBySource: { ...this.damageTakenBySource },
      bossSpawns: this.bossSpawnLog.map((b) => ({ ...b })),
      bossDefeats: this.bossDefeatLog.map((b) => ({ ...b })),
    };
  }

  /** Spieler heilen (Heil-Essen / Herz-Pickup). */
  healPlayer(amount: number): void {
    if (!this.fullGame || !this.playerAlive || this.playerHp <= 0) return;
    const add = Math.max(0, amount);
    if (add <= 0) return;
    const before = this.playerHp;
    this.playerHp = Math.min(this.playerMaxHp, this.playerHp + add);
    const healed = this.playerHp - before;
    if (healed > 0) {
      this.healSerial++;
      this.lastHealAmount = Math.round(healed);
    }
  }

  private spawnHealPickup(x: number, y: number): void {
    if (!this.fullGame) return;
    if (this.healPickups.length >= 10) this.healPickups.shift();
    this.healPickups.push({ x, y, age: 0 });
    if (this.heartDropQueue.length >= 32) this.heartDropQueue.shift();
    this.heartDropQueue.push({ x, y });
  }

  /** Schaden einer Waffe fuer die Ergebnis-/DPS-Tabelle gutschreiben. */
  private addDamage(weaponKey: string, amount: number): void {
    if (!(amount > 0) || !Number.isFinite(amount)) return;
    this.damageByWeapon[weaponKey] = (this.damageByWeapon[weaponKey] ?? 0) + amount;
  }

  /** Spieler-Schaden zentral (Kontakt, Projektile, Hazards, Explosionen). */
  hurtPlayer(damage: number, _x = this.px, _y = this.py, source = "contact"): void {
    if (!this.fullGame || this.godMode || this.runFinished || !this.playerAlive) return;
    if (this.playerInvuln > 0) return;
    const dmg = damageAfterArmor(damage, this.playerArmor);
    this.playerHp = Math.max(0, this.playerHp - dmg);
    this.playerInvuln = PLAYER_INVULN;
    this.hurtSerial++;
    this.lastHurtAmount = dmg;
    this.lastHurtSource = source;
    const hdx = this.px - _x, hdy = this.py - _y, hl = Math.hypot(hdx, hdy);
    this.lastHurtDirX = hl > 1e-3 ? hdx / hl : 0;
    this.lastHurtDirZ = hl > 1e-3 ? hdy / hl : 0;
    this.damageTakenBySource[source] = (this.damageTakenBySource[source] ?? 0) + dmg;
    if (this.playerHp <= 0) {
      this.playerHp = 0;
      this.playerAlive = false;
      this.endRun("death");
    }
  }

  /** Run beenden (Sieg "dawn" oder Tod "death"); idempotent. */
  endRun(reason: "dawn" | "death" | "giveup"): void {
    if (this.runFinished) return;
    this.runFinished = true;
    this.resultReason = reason;
    if (reason === "death") {
      this.playerHp = 0;
      this.playerAlive = false;
      this.deathTimeS = this.tick.value * SIM_TICK_STEP;
      this.deathTimeFrozen = true;
      this.deathHoldActive = true;
      this.deathHoldAge = 0;
    }
  }

  /** Debug: sofortiger Sieg/Tod (window.__lf.finishRun). */
  debugFinishRun(reason: "dawn" | "death" | "giveup"): void {
    if (reason === "dawn") this.dawn = true;
    this.endRun(reason);
  }

  /** Debug: AutoPlay-Modus setzen ("good"/"weak"/"none"). */
  setBotMode(mode: BindBotMode): void {
    this.botMode = mode;
  }

  /** Debug: Waffe zum Spieler-Build hinzufuegen (window.__lf.addWeapon). */
  debugAddWeapon(id: string, level: number): void {
    const base = this.effectiveBuild();
    const next: ProgressionBuild = {
      weapons: addWeaponSlot(base.weapons, id as WeaponAnyId, Math.max(1, Math.floor(level))),
      passives: base.passives.map((p) => ({ ...p })),
    };
    this.playerBuild = next;
    if (this.chestRewardTarget) this.chestRewardTarget.setBuild(next);
    else this.rebuildPlayerWeapons(next);
  }

  /** Debug: Powerup zum Spieler-Build hinzufuegen (window.__lf.addPassive). */
  debugAddPassive(id: string, level: number): void {
    const base = this.effectiveBuild();
    const next: ProgressionBuild = {
      weapons: base.weapons.map((w) => ({ ...w })),
      passives: addPowerupSlot(base.passives, id as PassiveId, Math.max(1, Math.floor(level))),
    };
    this.playerBuild = next;
    if (this.chestRewardTarget) this.chestRewardTarget.setBuild(next);
    else this.rebuildPlayerWeapons(next);
  }

  /**
   * K404: Truhen-Angebot des guten Bots — Evolutionspfad zuerst (Fokuswaffe
   * auf 8, passives Powerup), danach Schaden/Flaeche/Tempo (Wetzstein,
   * Sanduhr, Buch), dann Ueberleben; Magnetamulett zuletzt. Deterministisch.
   */
  private goodBotChestPick(
    offers: readonly Offer[],
    weapons: readonly { id: string; level: number }[],
    passives: readonly { id: string; level: number }[],
  ): number {
    const startW = CHARACTERS[this.playerCharacter].startWeapon;
    let focus: { id: string; level: number } | null = null;
    for (const w of weapons) {
      if (EVOLUTIONS.some((e) => e.id === w.id)) continue;
      if (w.id === startW) { focus = w; break; }
      if (!focus || w.level > focus.level) focus = w;
    }
    const evo = focus ? EVOLUTIONS.find((e) => e.baseWeapon === focus!.id) : undefined;
    let best = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < offers.length; i++) {
      const o = offers[i];
      const ownedW = weapons.find((w) => w.id === o.id);
      const ownedP = passives.find((p) => p.id === o.id);
      const pl = ownedP?.level ?? 0;
      let score = 0;
      if (o.kind === "weapon") {
        if (ownedW) score = (focus && o.id === focus.id) || o.id === startW ? 5000 + o.level * 10 : 400 + o.level * 20;
        else score = weapons.length < 4 ? 2000 - weapons.length * 200 : 50;
      } else {
        if (evo && evo.passive === o.id && !ownedP) score = 4200;
        else if (o.id === "whetstone") score = 1800 + pl * 80;
        else if (o.id === "hourglass") score = 1600 + pl * 70;
        else if (o.id === "tome") score = 1400 + pl * 70;
        else if (o.id === "heart") score = 1300 + pl * 60;
        else if (o.id === "boots") score = 1100 + pl * 60;
        else score = 300 + pl * 20;
      }
      if (score > bestScore) { bestScore = score; best = i; }
    }
    return best;
  }

  /** Debug: Level-Up-Angebot waehlen (guter Bot: ausgewogene Build-Prioritaet). */
  pickBestOfferIndex(offers: readonly Offer[]): number {
    if (this.botMode !== "good") return 0;
    const build = this.effectiveBuild();
    const startW = CHARACTERS[this.playerCharacter].startWeapon;
    const evoPassive = EVOLUTIONS.find((e) => e.baseWeapon === startW)?.passive;
    let best = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < offers.length; i++) {
      const o = offers[i];
      const evo = EVOLUTIONS.find((e) => e.id === o.id);
      const ownedW = build.weapons.find((w) => w.id === o.id);
      const ownedP = build.passives.find((p) => p.id === o.id);
      let score = 0;
      if (evo) {
        score = 10000;
      } else if (o.kind === "weapon") {
        if (ownedW) {
          score = o.id === startW ? 5000 + o.level * 30 : 1300 + o.level * 90;
        } else if (build.weapons.length < 4) {
          score = 2500 - build.weapons.length * 140;
        } else {
          score = 80;
        }
      } else {
        const isEvoPassive = evoPassive && o.id === evoPassive;
        if (isEvoPassive) score = build.weapons.some((w) => w.id === startW) ? 4200 : 900;
        else if (o.id === "heart") score = 1900 + (ownedP?.level ?? 0) * 90;
        else if (o.id === "boots") score = 1600 + (ownedP?.level ?? 0) * 70;
        else if (o.id === "whetstone") score = 1450 + (ownedP?.level ?? 0) * 70;
        else if (o.id === "tome") score = 1400 + (ownedP?.level ?? 0) * 70;
        else if (o.id === "hourglass") score = 1200 + (ownedP?.level ?? 0) * 60;
        else score = 1000 + (ownedP?.level ?? 0) * 50;
      }
      if (score > bestScore) { bestScore = score; best = i; }
    }
    return best;
  }

  /** Aktiver Charakter des Spielermodus (Beleg/Test, K3). */
  get activeCharacter(): CharacterId {
    return this.playerCharacter;
  }

  /**
   * Spieler-Eingabe setzen (K1 m11-render3d-entry-spielerinput): EIN Kanal für
   * Tastatur und Zeiger-Drag. Achsen -1..1 in Weltkoordinaten (x = rechts,
   * z = unten), Deadzone + Normalisierung passieren hier (`normalizePlayerInput`).
   *
   * Vertrag:
   * - Nur `combatMode === "player"` liest die Achsen; im Bot-/Mock-Modus ist
   *   `setPlayerInput` wirkungslos (Bot-Pfad bitgleich).
   * - Ohne je gesetzte Eingabe läuft der Bot-Pfad bitgleich weiter (K0-Pin).
   *   Die erste Eingabe ≠ 0 schaltet ihn für diesen Lauf dauerhaft ab
   *   (`manualTakeover`): `(0,0)` ist danach „stehen bleiben" — kein Nachlauf
   *   und keine wiederaufgenommene Bot-Kreisbahn (K5b).
   * - Tempo kommt aus `CHARACTERS[aktiver Charakter].speed` (SSOT), nie
   *   hartkodiert; Klemmung/Boden laufen unverändert über
   *   `stepPlayerMovement` (Welt-Clamp) mit `terrainFactor` 1.
   * - Reine Zustandssetzung, kein Tick, kein RNG-Zug (Eingabe ist keine
   *   RNG-Quelle — Wellen-/Combat-Ströme bleiben unberührt).
   */
  setPlayerInput(x: number, z: number): void {
    const n = normalizePlayerInputInto(x, z, this.inputScratch);
    this.inputX = n.x;
    this.inputZ = n.z;
    if (n.x !== 0 || n.z !== 0) this.manualTakeover = true;
  }

  /** Zuletzt gesetzte (normalisierte) Eingabe — Beleg/Test. */
  get playerInput(): PlayerInputAxes {
    return { x: this.inputX, z: this.inputZ };
  }

  /** Spieler-Build des Spielermodus (null in Bot/aus) — Beleg/Test (K3). */
  get build(): ProgressionBuild | null {
    return this.playerBuild;
  }

  // ── SimSource-Vertrag (K2) ────────────────────────────────────────────────

  /** Animationszeit tick-gebunden (Lücke 9): tick/HZ + alpha·tickStep. */
  animTime(): number {
    return this.tick.value / SIM_TICK_HZ + this.clock.alpha * SIM_TICK_STEP;
  }

  readonly tickNow = (): number => this.tick.value;

  // ── Lokaler Hitstop (K1, Lane m11-render3d-hitstop-lokal) ─────────────────

  /** ?hitstop=0: Hook vollstaendig aus (keine Requests, kein Freeze). */
  setHitStopEnabled(enabled: boolean): void {
    this.hitStopEnabled = enabled;
    if (!enabled) this.hitStopClock.reset();
  }

  get hitStopOn(): boolean {
    return this.hitStopEnabled;
  }

  /**
   * Fordert einen Impact-Stop an (Boss/Elite/Evo-Treffer rufen den EINEN Hook
   * `requestImpactHitStop`). `nowMs` ist fuer Tests injizierbar; im Spiel die
   * Wanduhr.
   */
  requestHitStop(nowMs: number = performance.now(), ms: number = HITSTOP_MS): boolean {
    if (!this.hitStopEnabled) return false;
    return this.hitStopClock.request(nowMs, ms);
  }

  /** Restlaufzeit des laufenden Stops in ms (0 = Sim darf schreiten). */
  consumeHitStop(nowMs: number = performance.now()): number {
    return this.hitStopClock.activeMs(nowMs);
  }

  /** Beleg-Hook (Probe/Test): aktive Restzeit ohne Verbrauch. */
  hitStopActiveMs(nowMs: number = performance.now()): number {
    return this.hitStopClock.activeMs(nowMs);
  }

  get hitStopStats(): HitStopStats {
    return this.hitStopClock.stats;
  }

  /** Evolutionswaffe? (id in der Evo-Tabelle, Basis-Ids nicht). */
  private isEvolutionWeapon(w: BindWeapon): boolean {
    return (EVOLUTION_WEAPONS as Record<string, WeaponDef | undefined>)[w.id] !== undefined;
  }

  /**
   * Orb-Waffe? (v1 `fireLantern`/`updateOrbs`: lantern und ihre Evo soul_beacon
   * tragen `WeaponState`-Orbzustand `playerOrbState`; alle anderen nicht).
   */
  private isOrbWeapon(weaponId: string): boolean {
    return (WEAPONS as Record<string, WeaponDef | undefined>)[weaponId]?.behavior === "lantern";
  }

  /**
   * DER Trigger-Hook am Trefferpfad: nur Wucht-Treffer (Boss, Elite,
   * Evolutions-Einschlag) fordern einen Stop an. Kleintreffer nicht — die
   * laufen ueber den Hit-Blitz-Pfad der Parallel-Lane. Mehrfach-Treffer im
   * selben Tick sind durch "laufender Stop wird nicht verlaengert" billig.
   */
  private requestImpactHitStop(isBoss: boolean, isElite: boolean, isEvolutionHit: boolean): void {
    if (!this.hitStopEnabled) return;
    if (!isBoss && !isElite && !isEvolutionHit) return;
    this.hitStopClock.request(performance.now(), HITSTOP_MS);
  }

  /** Echte (lebende) Gegnerzahl — view.count ist die KAPAZITÄT, siehe unten. */
  readonly enemyCount = (): number => this.aliveCount;

  /**
   * Nimmt Echtzeit-dt auf und spielt die fälligen festen Ticks (SimClock-
   * Akkumulator). Frame-raten-unabhängig: gleiche dt-Summe → gleiche Ticks.
   */
  advance(dtSeconds: number): void {
    // K2 (m11-render3d-hitstop-lokal): waehrend die Stop-Uhr laeuft, spielt die
    // Quelle KEINE Ticks und sammelt auch kein dt an — die Sim-Zeit ist danach
    // um die Freeze-Zeit versetzt, die Tickfolge bleibt identisch. Der
    // rAF-Loop ruft advance unveraendert weiter auf (kein sleep/Blockieren).
    if (this.hitStopEnabled && this.hitStopClock.activeMs(performance.now()) > 0) return;
    const ticks = this.clock.advance(dtSeconds);
    for (let t = 0; t < ticks; t++) {
      // Alpha-Vertrag (Review Befund 4): nur der LETZTE Tick des Frames hat
      // einen echten Interpolations-Rest (clock.alpha = Carry); abgeschlossene
      // Ticks des selben Frames sind voll konsumiert (alpha 0).
      const last = t === ticks - 1;
      this.stepTick(last ? undefined : 0);
    }
  }

  /** Genau EINEN festen Tick spielen (Test-/Probe-Zugriff, Determinismus). */
  stepTick(alphaOverride?: number): void {
    this.tick.value++;
    const t = this.tick.value;
    if (this.deathHoldActive) {
      this.stepDeathHold(alphaOverride);
      return;
    }

    // 1) Spieler: Eingabe (K1) oder — ohne Eingabe — der bisherige Bot-Pfad
    //    (deterministisch, kein Input) über den echten Sim-Kern
    //    (stepPlayerMovement, op-für-op v1-Arithmetik).
    const p = this.playerParams;
    const charSpeed = this.playerAgg
      ? effectiveMoveSpeed(CHARACTERS[this.playerCharacter].speed, this.playerAgg)
      : CHARACTERS[this.playerCharacter].speed;
    if (this.combatMode === "player" && this.manualTakeover) {
      // K1: Achsen sind bereits normalisiert (Deadzone/Klemme). Tempo aus der
      // Charakter-SSOT (mira 62, kael 59 px/s), nicht BOT_SPEED_PX.
      p.dx = this.inputX;
      p.dy = this.inputZ;
      p.speed = this.fullGame ? charSpeed : CHARACTERS[this.playerCharacter].speed;
    } else if (this.combatMode === "player" && this.fullGame) {
      if (this.botMode === "good") {
        this.updateGoodBot();
        p.dx = this.botInputX;
        p.dy = this.botInputZ;
        p.speed = charSpeed;
      } else if (this.botMode === "weak") {
        // Schwacher Bot (ziellos/ohne Ausweichen): bleibt stehen, feuert nur.
        p.dx = 0;
        p.dy = 0;
        p.speed = charSpeed;
      } else {
        // Menschlicher Spieler ohne Eingabe: stehen bleiben.
        p.dx = 0;
        p.dy = 0;
        p.speed = charSpeed;
      }
    } else {
      p.dx = Math.cos(t * BOT_TURN) * 0.6;
      p.dy = Math.sin(t * BOT_TURN) * 0.6;
      p.speed = BOT_SPEED_PX;
    }
    let res: ReturnType<typeof stepPlayerMovement>;
    let ortPlayerHit = false;
    if (this.ortRuntime) {
      const px0 = this.px;
      const py0 = this.py;
      const ortRes = this.ortStepScratch;
      this.ortRuntime.stepPlayerInto(px0, py0, p.dx, p.dy, p.speed, p.dt, 9, ortRes);
      this.px = ortRes.x;
      this.py = ortRes.y;
      ortPlayerHit = ortRes.hit;
      if (ortRes.hit) this.ortEdgeHits++;
      // res nur fuer Blickrichtung/moving/walkDir (Position kommt aus dem Ort).
      const tfSave = p.terrainFactor;
      p.terrainFactor = 1;
      res = stepPlayerMovement(px0, py0, p);
      p.terrainFactor = tfSave;
    } else {
      res = stepPlayerMovement(this.px, this.py, p);
      this.px = res.x;
      this.py = res.y;
    }
    if (this.combatMode === "player" && this.fullGame) {
      // M2-Spielraum: 24 m Abstand zum Kartenrand (der Rand selbst ist als
      // Nahaufnahme nicht lesbar und wirkte wie ein Renderfehler). Sichtbarer
      // Hinweis statt stiller Wand; der gute Bot meidet die Zone ohnehin.
      if (this.edgeHintCooldown > 0) this.edgeHintCooldown -= SIM_TICK_STEP;
      if (this.ortRuntime) {
        if (ortPlayerHit && this.edgeHintCooldown <= 0) {
          this.edgeHintSerial++;
          this.edgeHintCooldown = 6;
        }
      } else {
        const lo = FULL_GAME_EDGE_MARGIN_PX;
        const hi = WORLD_SIZE - FULL_GAME_EDGE_MARGIN_PX;
        let hitEdge = false;
        if (this.px < lo) { this.px = lo; hitEdge = true; }
        else if (this.px > hi) { this.px = hi; hitEdge = true; }
        if (this.py < lo) { this.py = lo; hitEdge = true; }
        else if (this.py > hi) { this.py = hi; hitEdge = true; }
        if (hitEdge && this.edgeHintCooldown <= 0) {
          this.edgeHintSerial++;
          this.edgeHintCooldown = 6;
        }
      }
    }
    // Im manuellen Stand (Eingabe 0) bleibt die letzte Blickrichtung stehen
    // (v1: early return in stepPlayerMovement lässt facing unberührt) — der Bot
    // bewegt sich immer, dort ist res.lookX/Y wie bisher gesetzt.
    let lookX = res.moving ? res.lookX : this.lookX;
    let lookY = res.moving ? res.lookY : this.lookY;
    if (this.combatMode === "player" && this.fullGame && this.botMode === "good") {
      // Guter Bot zielt mit Blickwaffen (Flegel/Dornen) auf das naechste Ziel,
      // waehrend er in eine andere Richtung ausweicht.
      let best = 320 * 320;
      let tx = 0;
      let ty = 0;
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        if (!e.alive) continue;
        const d2 = (e.x - this.px) ** 2 + (e.y - this.py) ** 2;
        if (d2 < best) { best = d2; tx = e.x; ty = e.y; }
      }
      for (let i = 0; i < BOSS_COUNT; i++) {
        const b = this.bossState[i];
        if (!b || !b.alive) continue;
        const d2 = (b.x - this.px) ** 2 + (b.y - this.py) ** 2;
        if (d2 < best) { best = d2; tx = b.x; ty = b.y; }
      }
      if (best < 320 * 320) {
        const l = Math.sqrt(best) || 1;
        lookX = (tx - this.px) / l;
        lookY = (ty - this.py) / l;
      }
    }
    this.syncPlayer(lookX, lookY, p.dx, p.dy);
    this.recordPlayerHistory();
    // Flussfeld fuer Laufgegner (1-m-Raster, hoechstens alle 0,2 s neu).
    if (this.ortRuntime) this.ortRuntime.updateFlow(this.px, this.py, this.tick.value);

    // 2) Wellen-Director: Budget + Spezialwellen/Elite-Pakete am Minutenrand
    //    (Semantik wie simulateEnemyCoverage/Spawner — Lückenliste Nr. „counts“).
    const elapsed = t * SIM_TICK_STEP;
    const minute = Math.min(29, Math.floor(elapsed / 60));
    const wave = waveForMinute(minute);
    if (minute !== this.lastMinute) {
      this.lastMinute = minute;
      if (wave.special === "ring" || wave.special === "stream") {
        const count = wave.special === "ring"
          ? 6 + Math.floor(wave.minute / 6)
          : 6 + Math.floor(wave.minute / 5);
        if (this.ortSpawn && this.fullGame) {
          // Ort: Spezialwelle kommt verteilt aus den Quellen rund um den Spieler.
          for (let i = 0; i < count; i++) {
            const id = pickEnemy(wave.mix, this.rng);
            if (id) this.spawnOnRing(id);
          }
        } else if (this.combatMode === "player") {
          for (let i = 0; i < count; i++) {
            const id = pickEnemy(wave.mix, this.rng);
            const off = outsideViewSpawnOffset((i / count) * Math.PI * 2, SPAWN_RING_RADIUS_M);
            if (id) this.spawnAt(id, this.px + mToPx(off.x), this.py + mToPx(off.z));
          }
        } else {
          const offsets = ringSpawnOffsets(count, this.ringRadiusPx());
          for (let i = 0; i < offsets.length; i++) {
            const id = pickEnemy(wave.mix, this.rng);
            if (id) this.spawnAt(id, this.px + offsets[i].x, this.py + offsets[i].y);
          }
        }
      }
      if (wave.elitePack) {
        const count = elitePackCount(wave.minute);
        for (let i = 0; i < count; i++) {
          const id = pickEnemy(wave.mix, this.rng);
          // Elite-Pflicht (Semantik wie der Run-Adapter, Spawner.spawnElitePack):
          // exakt die elitePack-Spawns sind Elite (SoA-Flag ENEMY_FLAGS.elite),
          // Normal-Budget-Spawns bleiben elite:false (kein eliteChance-RNG —
          // der RNG-Strom bleibt unverändert, Fix #17963).
          if (id) this.spawnOnRing(id, true);
        }
      }
    }
    // v3 M1: im Spielermodus nach den ersten 10 s die Dichte anheben
    // (Zielbild: >= 8 Gegner bei 1:00 im Bild). Die ersten 10 s bleiben
    // unveraendert (Determinismus-Pin K0: 3 Gegner @ 600 Ticks).
    // M1-Sichtdichte (x4 nach 10 s) gilt nur fuer den Probe-/Direktpfad; der
    // M2-Spielpfad (fullGame) nutzt die regulaere WAVES-Spawnrate.
    const density = this.combatMode === "player" && !this.fullGame
      ? 1 + Math.max(0, Math.min(1, (elapsed - 10.05) / 1.0)) * 3.0
      : 1;
    // K149: Tablet 45 statt 60/mehr Gegner -> dichter stellen, damit Druck und
    // Erfahrung pro Minute aehnlich bleiben (PC unveraendert).
    const tabletTempo = this.fullGame && this.tabletCap ? 1.5 : 1;
    // K430: Wellen atmen (Spitze 4 s, leicht 11 s, Mittel 1,0 -> Balance gleich).
    const hordeBreath = this.horde && this.fullGame && this.combatMode === "player"
      ? hordeBreathMultiplier(elapsed, this.seed)
      : 1;
    const tempoMul = (this.fullGame ? fullGameSpawnRateMultiplier(elapsed) : 1) * tabletTempo * hordeBreath;
    const scaled = advanceSpawnBudget(this.spawnBudget, wave.spawnRate * density * tempoMul, SIM_TICK_STEP);
    this.spawnBudget = scaled.budget;

    // 2a) Cap-Recycling wie der Spawner (maxActiveEnemies + pickRecycleIndex,
    //     K2 m11-sim-humanoid-spawn). Die Bind-Quelle führt KEINEN Kampf →
    //     das Recycling übernimmt die Umschlag-Rolle der Tode im echten Lauf:
    //     erst Überhang, dann Bedarf für die Ankünfte dieses Ticks. Ohne Raum
    //     kein pickEnemy-Abgriff (der RNG-Strom folgt der Materialisierung,
    //     wie room/toSpawn im Spawner — Baseline-Befund: ohne Recycling
    //     saturiert entities bei ENEMY_SOA_CAPACITY ≈ Minute 17,5 und
    //     Tier-4-Typen spawnen nie).
    //     Bind-Abweichung, belegt (DIAG-Histogramm Minute 22: 341/358 Slots
    //     ≤ 200 px vom Bot): der Roam-Bot lässt den Schwarm konvergieren, der
    //     Fairness-Distanzfilter (recycleDistance ≈ 408 px) findet daher
    //     praktisch nie Kandidaten und das Cap wäre unwirksam. Da es keine
    //     Spielerinteraktion gibt, übernimmt hier der ÄLTESTE Slot (Real-Score
    //     age + d/40, Grace 45 s, Elite/Boss geschont) die Tode-Rolle —
    //     minDistance 0.
    const baseCap = this.fullGame
      ? fullGameEnemyCap(elapsed)
      : maxActiveEnemies(elapsed, GAME_WIDTH, GAME_HEIGHT);
    let cap = baseCap;
    if (this.tabletCap) {
      // K149: Tablet-Profil hoechstens 45 Gegner gleichzeitig (Simulation);
      // lebende Bosse zaehlen mit, Elite/Boss werden nie recycelt. PC bleibt.
      let aliveBosses = 0;
      for (let i = 0; i < this.bossState.length; i++) if (this.bossState[i]?.alive) aliveBosses++;
      cap = Math.max(0, Math.min(45, baseCap) - aliveBosses);
    }
    let need = Math.max(0, this.entities.length + scaled.count - cap);
    while (need > 0) {
      const idx = pickRecycleIndex(this.entities, this.px, this.py, 0);
      if (idx < 0) break; // Grace 45 s noch nicht erreicht → Spawn-Raum bleibt aus
      this.removeAt(idx);
      need--;
    }

    // 2b) Budget-Spawns im verbleibenden Raum (Spawner: room/toSpawn).
    const room = Math.max(0, cap - this.entities.length);
    const toSpawn = Math.min(scaled.count, room);
    // v3 M1 (Review 6): im Spielermodus erste 2 Minuten skeleton-dominiert
    // (knochenhelle Skelette + einzelne Fledermaeuse); andere Modi behalten
    // die unveraenderte TIER_MIXES-Welle (Bestands-Pins bleiben gruen).
    const earlyMix = { skeleton: 12, bat: 1, bog_rat: 1, wisp: 1, bogzombie: 1, crow: 1, mudling: 1, toad: 1 };
    // M2-Spielpfad: erste 2 Minuten fast nur Skelette + einzelne Fledermaeuse;
    // Bestands-/Probe-Pfad behaelt die M1-Fruehwelle (Test-Pins).
    const spawnMix = this.fullGame
      ? earlyGameMixForMinute(minute)
      : this.combatMode === "player" && elapsed < 120 ? earlyMix : wave.mix;
    for (let i = 0; i < toSpawn; i++) {
      const id = pickEnemy(spawnMix, this.rng);
      if (id) this.spawnOnRing(id);
    }

    // 2b) Boss-Director (K2 m11-render3d-boss-sim-bind): fällige Bosse spawnen,
    //     op-für-op zu Run.trySpawnScheduledBosses. dawn wie v1 (Run Z. 895):
    //     false bis zur Dämmerung (Endboss-Tod), dann true — der Director
    //     spawnt den Endboss (Index 5) nur vor der Dämmerung (Vertrag
    //     stepBossDirector: `!dawn && elapsed >= FINAL_BOSS_AT`).
    const due = this.bossDue;
    const dueCount = stepBossDirector(this.bossFlags, elapsed, this.dawn, due);
    for (let i = 0; i < dueCount; i++) this.spawnBossAt(due[i]);

    // 2c) K538: entdeckbare Orte (1,5 s Danebenstehen, Effekte, Hinweise).
    //     Vor der Bewegung, damit neue Gegner/Bosse im selben Tick sauber in
    //     SoA und Cap-Recycling laufen.
    this.stepOrte(SIM_TICK_STEP, elapsed);

    // 3) Bewegung: Hash neu befüllen, je Slot spiegeln → Sim-Kern-Schritt →
    //    Rückschrieb in die Entity (Reihenfolge wie Run.updateEnemies).
    this.hash.rebuild(this.entities);
    const followX = this.followPlayerX();
    const followY = this.followPlayerY();
    if (this.fullGame) {
      this.ringFormationTimer -= SIM_TICK_STEP;
      if (this.ringFormationTimer <= 0) {
        this.updateRingFormation(followX, followY);
        this.ringFormationTimer = RETARGET_INTERVAL_S;
      }
    }
    const n = this.entities.length;
    this.soa.count = n;
    const hordeOn = this.horde && this.fullGame && this.combatMode === "player";
    const hordeBase = Math.atan2(this.lookY, this.lookX);
    if (hordeOn) this.assignHordeSlots(elapsed, hordeBase);
    for (let i = 0; i < n; i++) {
      const e = this.entities[i];
      e.age += SIM_TICK_STEP;
      if (e.hitTimer > 0) e.hitTimer = Math.max(0, e.hitTimer - FIGURE_HIT_DECAY * SIM_TICK_STEP);
      // Status-Zerfall + statusMul (K2): Frost-Slow/Freeze wirken über den
      // bestehenden MoveParams-Vertrag. Ohne Combat bleiben die Timer 0 →
      // statusMul 1 → bitgleich (ERHALT-Pflicht Bestands-Pins).
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - SIM_TICK_STEP);
      if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - SIM_TICK_STEP);
      if (e.emergeTimer > 0) {
        // Auftauch-Bewegung laeuft: noch kein Laufen/Angriff (Figuren-Spur
        // spielt die Animation aus dem Ereignis; Sim bleibt deterministisch).
        e.emergeTimer = Math.max(0, e.emergeTimer - SIM_TICK_STEP);
        e.dirX = 0;
        e.dirY = 0;
        this.soa.refreshFrom(i, e, e.defIndex);
        continue;
      }
      // K448: Gewoehnliche Gegner im Umkreis eines auftretenden Bosses laufen
      // nicht weiter, sondern weichen (Boss-Schritt unten) 2 m zurueck.
      if (!e.boss && !e.elite) {
        let weicht = false;
        for (let bi = 0; bi < BOSS_COUNT; bi++) {
          const eb = this.bossState[bi];
          if (!eb || !eb.alive || !bossHatAuftritt(bi) || !((eb.emergeTimer ?? 0) > 0)) continue;
          const ex = e.x - eb.x, ey = e.y - eb.y;
          if (ex * ex + ey * ey < (5 * 32) * (5 * 32)) { weicht = true; break; }
        }
        if (weicht) {
          e.dirX = 0;
          e.dirY = 0;
          this.soa.refreshFrom(i, e, e.defIndex);
          continue;
        }
      }
      const ddx = this.px - e.x;
      const ddy = this.py - e.y;
      const len = Math.hypot(ddx, ddy) || 1;
      e.dirX = ddx / len;
      e.dirY = ddy / len;
      let speedMul = 1;
      if (this.fullGame && this.combatMode === "player" && e.ai) {
        if (e.aiThinkIn > 0) {
          e.aiThinkIn--;
          speedMul = e.aiSpeedMul;
          if (e.aiDirX !== 0 || e.aiDirY !== 0) {
            e.dirX = e.aiDirX;
            e.dirY = e.aiDirY;
          }
        } else {
          const def = ENEMY_LIST[e.defIndex];
          // KI im 3-Tick-Takt (0,05 s) mit gecachter Richtung dazwischen:
          // halbiert die CPU-Last im 200er-Endgame, Timings laufen ueber dt*3.
          const ai = stepEnemyAi(
            e.ai,
            {
              archetype: def.archetype,
              tier: def.tier,
              x: e.x,
              y: e.y,
              playerX: this.px,
              playerY: this.py,
              speed: e.speed,
            },
            SIM_TICK_STEP * 3,
            this.aiRng,
            e.uid,
          );
          e.ai = ai.state;
          e.aiDirX = ai.moveX;
          e.aiDirY = ai.moveY;
          e.aiSpeedMul = ai.speedMul;
          e.aiThinkIn = 2;
          e.dirX = ai.moveX;
          e.dirY = ai.moveY;
          speedMul = ai.speedMul;
          e.telegraph = ai.state.mode === "windup" || ai.state.fuse > 0 ? 1 : 0;
          for (let a = 0; a < ai.actions.length; a++) this.applyEnemyAiAction(e, ai.actions[a]);
        }
      }
      const defOrt = ENEMY_LIST[e.defIndex];
      const ignoreOrt = e.ignoreOrt;
      if (hordeOn) {
        const arch = defOrt.archetype;
        if (e.hordeToken) {
          // Angriffs-Token: direkt an die Heldin heran (Kontaktreichweite).
          e.dirX = ddx / len;
          e.dirY = ddy / len;
        } else if (e.hordeSlot >= 0 && this.hordeSlotsFor(arch, e.ai, defOrt.id)) {
          const s = this.hordeSlotScratch;
          hordeSlotPosition(e.hordeSlot, hordeBase, elapsed, s);
          const sx = this.px + s.x * 32;
          const sy = this.py + s.y * 32;
          const sdx = sx - e.x;
          const sdy = sy - e.y;
          const sl = Math.hypot(sdx, sdy);
          // K371: Wand zwischen Gegner und Platz -> nicht in die Wand laufen,
          // sondern Direktlinie/Flussfeld zum Spieler (Abgleiten bleibt).
          const slotReach = !(this.ortRuntime && !ignoreOrt
            && (sl < 0.5 || this.ortRuntime.isDirectBlockedPx(e.x, e.y, sx, sy)));
          if (slotReach) {
            if (sl > 0.5) {
              e.dirX = sdx / sl;
              e.dirY = sdy / sl;
            }
            // Nahe am Platz sanft abbremsen (kein Zittern um den Slot).
            if (sl < 6) speedMul *= Math.max(0.25, sl / 6);
          } else {
            e.dirX = ddx / len;
            e.dirY = ddy / len;
          }
        }
      // K341-FUND: Haltabstand auch im Horden-Pfad bremsen (Token-Angreifer
      // liefen vorher bis (radius+6)/32+0,14 = 0,55 m in den Helden).
      if (len < e.haltPx + BRAKE_DIST_M * 32) {
        const toHx = ddx / len, toHy = ddy / len;
        const inward = e.dirX * toHx + e.dirY * toHy;
        if (len <= e.haltPx) {
          if (inward > 0) { e.dirX = 0; e.dirY = 0; }
          speedMul = 0;
        } else if (inward > 0) {
          speedMul *= Math.max(0, Math.min(1, (len - e.haltPx) / (BRAKE_DIST_M * 32)));
        }
      }
      const fo = this.flugOrbitDir(e, elapsed);
      if (fo) { e.dirX = fo.dx; e.dirY = fo.dy; speedMul = fo.mul; }
      if (this.ortRuntime && !ignoreOrt && this.ortRuntime.isDirectBlockedPx(e.x, e.y, this.px, this.py)) {
        // Hindernis auf der Direktlinie: dem Flussfeld folgen (Abgleiten).
        this.ortRuntime.steerDirPx(e.x, e.y, this.px, this.py, this.ortSteer);
        e.dirX = this.ortSteer.x;
        e.dirY = this.ortSteer.y;
      }
      const oldX_ = e.x, oldY_ = e.y;
      e.tickStartX = e.x;
      e.tickStartY = e.y;
      this.soa.refreshFrom(i, e, e.defIndex);
      const p = this.moveParams;
      p.playerX = this.px;
      p.playerY = this.py;
      // v3 M1: im Spielermodus groesserer Separation-Radius (0,7 m extra),
      // damit die Gegner im Ring um den Helden stehen statt zu ueberlappen.
      // v3 M1: Separation im Spielermodus +38 px (Bestands-/M1-Pins); im
      // fullGame reichen +16 px bei 300 Gegnern (weniger Nachbar-Checks).
      // K523: Abstand untereinander 0,7-1,6 m (Trennung an der echten
      // Koerperbreite statt am alten 2D-Trefferradius).
      p.radius = this.combatMode === "player"
        ? (this.horde ? Math.max(e.bodyRadiusPx * 0.85, e.radius + 5) : e.radius + (this.fullGame ? 16 : 38))
        : e.radius;
      p.uid = e.uid;
      p.speed = e.speed * speedMul;
      p.moveX = e.dirX;
      p.moveY = e.dirY;
      p.statusMul = e.freezeTimer > 0 ? 0 : e.slowTimer > 0 ? 1 - e.slowFactor : 1;
      p.terrainFactor = this.ortRuntime && !ignoreOrt
        ? this.ortRuntime.terrainFactorAtPx(e.x, e.y, "enemy")
        : 1;
      stepEnemyMovement(this.soa, i, this.hash, this.scratch, e, p);
      e.x = this.soa.x[i];
      e.y = this.soa.y[i];
      e.vx = this.soa.vx[i];
      e.vy = this.soa.vy[i];
      // K523/K341: niemand steht in der Spielfigur (Haltabstand halten).
      if (this.fullGame && this.combatMode === "player" && e.haltPx > 0) {
        const pdx = e.x - this.px, pdy = e.y - this.py;
        const pd = Math.hypot(pdx, pdy);
        if (pd < e.haltPx) {
          let ux: number, uy: number;
          if (pd > 1e-4) { ux = pdx / pd; uy = pdy / pd; }
          else { const a = e.uid * 2.399963; ux = Math.cos(a); uy = Math.sin(a); }
          e.x = clampWorld(this.px + ux * e.haltPx);
          e.y = clampWorld(this.py + uy * e.haltPx);
        }
      }
      e.wantStep = Math.hypot(e.x - oldX_, e.y - oldY_);
      } else {
      e.tickStartX = e.x;
      e.tickStartY = e.y;
      if (this.fullGame) {
        // K341: Haltabstand/Ring, 0,15 s Folge-Verzoegerung, weiches
        // Wegschieben (max. 2 m/s) und Trennung ueber den SpatialHash.
        this.stepFullGameEnemyMove(e, i, defOrt, speedMul, followX, followY, ignoreOrt);
      } else {
        // K341-FUND: auch im sim=bind-Pfad (fullGame=false) am Haltabstand
        // bremsen; vorher liefen Gegner bis in die Heldenmitte.
        if (this.combatMode === "player" && len < e.haltPx + BRAKE_DIST_M * 32) {
          const toHx = ddx / len, toHy = ddy / len;
          const inward = e.dirX * toHx + e.dirY * toHy;
          if (len <= e.haltPx) {
            if (inward > 0) { e.dirX = 0; e.dirY = 0; }
            speedMul = 0;
          } else if (inward > 0) {
            speedMul *= Math.max(0, Math.min(1, (len - e.haltPx) / (BRAKE_DIST_M * 32)));
          }
        }
        if (this.ortRuntime && !ignoreOrt && this.ortRuntime.isDirectBlockedPx(e.x, e.y, this.px, this.py)) {
          // Hindernis auf der Direktlinie: dem Flussfeld folgen (Abgleiten).
          this.ortRuntime.steerDirPx(e.x, e.y, this.px, this.py, this.ortSteer);
          e.dirX = this.ortSteer.x;
          e.dirY = this.ortSteer.y;
        }
        this.soa.refreshFrom(i, e, e.defIndex);
        const p = this.moveParams;
        p.playerX = this.px;
        p.playerY = this.py;
        // v3 M1: im Spielermodus groesserer Separation-Radius (0,7 m extra),
        // damit die Gegner im Ring um den Helden stehen statt zu ueberlappen.
        // v3 M1: Separation im Spielermodus +38 px (Bestands-/M1-Pins); im
        // fullGame reichen +16 px bei 300 Gegnern (weniger Nachbar-Checks).
        p.radius = this.combatMode === "player"
          ? e.radius + (this.fullGame ? 16 : 38)
          : e.radius;
        p.uid = e.uid;
        p.speed = e.speed * speedMul;
        p.moveX = e.dirX;
        p.moveY = e.dirY;
        p.statusMul = e.freezeTimer > 0 ? 0 : e.slowTimer > 0 ? 1 - e.slowFactor : 1;
        p.terrainFactor = this.ortRuntime && !ignoreOrt
          ? this.ortRuntime.terrainFactorAtPx(e.x, e.y, "enemy")
          : 1;
        stepEnemyMovement(this.soa, i, this.hash, this.scratch, e, p);
        e.x = this.soa.x[i];
        e.y = this.soa.y[i];
        e.vx = this.soa.vx[i];
        e.vy = this.soa.vy[i];
      }
      }
      if (this.ortRuntime) {
        const rr = this.ortResolveScratch;
        this.ortRuntime.resolveEnemyStepInto(e.x, e.y, e.radius, ignoreOrt, rr);
        e.x = rr.x;
        e.y = rr.y;
        if (this.fullGame && !ignoreOrt) this.updateEnemyProgress(e, SIM_TICK_STEP);
        if (this.fullGame && this.ortSpawn && e.emergeTimer <= 0) {
          // Feststeck-Erkennung: Bewegungswunsch, aber kein Fortschritt (Ecke,
          // Gedraenge im Engpass). Nach 3 s Recycling an einer nahen Quelle
          // (gleiche Regel wie weit zurueckgefallene Gegner, kein Kill/Drop).
          const moved = Math.hypot(e.x - e.lastX, e.y - e.lastY);
          const wantsMove = (e.dirX !== 0 || e.dirY !== 0) && e.freezeTimer <= 0;
          const statusMul = e.freezeTimer > 0 ? 0 : e.slowTimer > 0 ? 1 - e.slowFactor : 1;
          const minStep = Math.max(0.04, e.speed * statusMul * SIM_TICK_STEP * 0.12);
          // K371: Wer am Ring steht (im eigenen Haltabstand), ist nicht
          // festgefahren, sondern wartet auf seinen Schlagplatz; sonst
          // recyceln volle Ringe Gegner nach 3 s grundlos weit weg.
          const standPx = e.haltPx + (e.ringPadPx ?? 0);
          const beyondStand = Math.hypot(e.x - this.px, e.y - this.py) > standPx + 16;
          if (wantsMove && beyondStand && moved < minStep) e.stuckTimer += SIM_TICK_STEP;
          else e.stuckTimer = Math.max(0, e.stuckTimer - SIM_TICK_STEP * 2);
          if (e.stuckTimer > 3) {
            this.relocateOrtEnemy(e);
          }
          e.lastX = e.x;
          e.lastY = e.y;
          // 3-s-Fenster (0,1-s-Ringpuffer): Wer sich in 3 s netto um weniger
          // als 0,5 m bewegt hat (langsame oder zurueckschwingende KI in
          // Engstellen), taucht an einer nahen Quelle neu auf.
          if (e.stuckRingTick <= 0) {
            const o = e.stuckRingIdx * 2;
            e.stuckRing[o] = e.x;
            e.stuckRing[o + 1] = e.y;
            if (e.stuckRingN < 32) e.stuckRingN++;
            e.stuckRingIdx = (e.stuckRingIdx + 1) % 32;
            e.stuckRingTick = 6;
          }
          e.stuckRingTick--;
          if (e.stuckRingN >= 31) {
            const o = (e.stuckRingN < 32 ? 0 : e.stuckRingIdx) * 2;
            const d3 = Math.hypot(e.x - e.stuckRing[o], e.y - e.stuckRing[o + 1]);
            const wantsMoveWin = (e.dirX !== 0 || e.dirY !== 0) && e.freezeTimer <= 0 && e.slowTimer <= 0;
            // Nur an der Wand/Festkoerpern festgefahrene Gegner recyceln
            // (Wunschrichtung zeigt 0,5 m voraus in ein Hindernis). Im
            // Gedraenge um den Spieler ist geringer Nettofortschritt normal.
            if (d3 < 16 && wantsMoveWin && !ignoreOrt) {
              const la = this.ortLocalScratch;
              this.ortRuntime.worldPxToLocalInto(e.x + e.dirX * 16, e.y + e.dirY * 16, la);
              if (!this.ortRuntime.isFreeLocal(la.x, la.z, 0.05, false)) this.relocateOrtEnemy(e);
            }
          }
          // Weit zurueckgefallene Gegner (deutlich ausserhalb des Rings)
          // tauchen an einer nahen Quelle neu auf (Recycling wie bisher).
          if (!e.elite && e.age > 12 && e.stuckTimer <= 0) {
            const rdx = e.x - this.px;
            const rdy = e.y - this.py;
            const far = 24 * 32;
            if (rdx * rdx + rdy * rdy > far * far) {
              const dOrt = ENEMY_LIST[e.defIndex];
              const defId = dOrt.id as EnemyId;
              const pick = this.ortSpawn.pick(defId, this.px, this.py, false, e.radius / 32, enemyIgnoresOrt(dOrt));
              if (pick) {
                e.x = pick.x;
                e.y = pick.y;
                e.emergeTimer = 0;
                e.emergeYaw = pick.yaw;
                e.age = 0;
                e.stuckTimer = 0;
                e.lastX = e.x;
                e.lastY = e.y;
                e.stuckRingN = 0;
                e.stuckRingIdx = 0;
                e.stuckRingTick = 0;
                this.ortSpawn.emitEmerge(this.tick.value, defId, pick, false);
                this.ortRecycles++;
              }
            }
          }
        }
      }
    }

    // 3b) Boss-Bewegung (K2, Interim — siehe Lane-Doku): Annäherung an den
    //     Spieler-Bot mit BOSSES[i].speed px/s, Catch-up über den Sim-Export
    //     bossSpeedFor (accrueBossCatchup als Agent-Form, px-Raum wie v1).
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || !b.alive) continue;
      b.age += SIM_TICK_STEP;
      if ((b.emergeTimer ?? 0) > 0) {
        // K448: Beim Schrei (2,0-2,4 s) taumeln gewoehnliche Gegner im Umkreis
        // 3 m 2 m zurueck (gleichmaessig ueber 0,4 s, deterministisch).
        const total = b.emergeTotal ?? BOSS_INTRO_S;
        const elapsed = total - (b.emergeTimer ?? 0);
        if (elapsed >= 2.0) {
          const pushPx = ((2 * 32) / 0.4) * SIM_TICK_STEP;
          const r2 = 3 * 32;
          for (let ei = 0; ei < this.entities.length; ei++) {
            const e = this.entities[ei];
            if (!e.alive || e.boss || e.elite) continue;
            const ex = e.x - b.x, ey = e.y - b.y;
            const ed = Math.hypot(ex, ey);
            if (ed >= r2) continue;
            let ux: number, uy: number;
            if (ed > 1e-4) { ux = ex / ed; uy = ey / ed; }
            else { const a = e.uid * 2.399963; ux = Math.cos(a); uy = Math.sin(a); }
            e.x = clampWorld(e.x + ux * pushPx);
            e.y = clampWorld(e.y + uy * pushPx);
          }
        }
        b.emergeTimer = Math.max(0, (b.emergeTimer ?? 0) - SIM_TICK_STEP);
        continue;
      }
      const ddx = this.px - b.x;
      const ddy = this.py - b.y;
      const dist = Math.hypot(ddx, ddy);
      if (dist > 0.0001) {
        b.dirX = ddx / dist;
        b.dirY = ddy / dist;
      }
      b.farSeconds = accrueBossCatchup(b, SIM_TICK_STEP, dist);
      const def = BOSSES[i];
      const speed = bossSpeedFor(def.speed, b.farSeconds, dist, false);
      // K448: waehrend Ausholen/Schlag/Erholung steht der Boss (lesbarer
      // Telegraph und 0,5 s Erholung als Schadensfenster).
      if (this.bossAngriffLaeuft(b, this.tick.value * SIM_TICK_STEP)) continue;
      if (this.fullGame) {
        // K341: auch Bosse halten ihren Haltabstand (grosse Koerper mehr).
        const haltPx = enemyHaltDistancePx(def.id);
        const fdx = followX - b.x;
        const fdy = followY - b.y;
        const fdist = Math.hypot(fdx, fdy);
        if (fdist > haltPx + 1e-3) {
          const brake = Math.min(1, (fdist - haltPx) / (BRAKE_DIST_M * 32));
          const step = speed * brake * SIM_TICK_STEP;
          b.x += (fdx / fdist) * step;
          b.y += (fdy / fdist) * step;
        }
        const adx = b.x - this.px;
        const ady = b.y - this.py;
        const adist = Math.hypot(adx, ady);
        if (adist < haltPx) {
          let ux: number, uy: number;
          if (adist > 1e-4) { ux = adx / adist; uy = ady / adist; }
          else { ux = Math.cos(i * 2.399963); uy = Math.sin(i * 2.399963); }
          const push = Math.min(haltPx - adist, PUSH_MAX_SPEED_MPS * 32 * SIM_TICK_STEP);
          b.x += ux * push;
          b.y += uy * push;
        }
      } else {
        b.x += b.dirX * speed * SIM_TICK_STEP;
        b.y += b.dirY * speed * SIM_TICK_STEP;
      }
      // Sim-Grenze (K2): Boss-Bewegung wie v1 an der Weltkante klemmen
      // (v1-Referenz: BossSystem.ts Z. 372-373) — derselbe clampWorld wie
      // der Sim-Kern, kein zweiter Margin.
      if (this.ortRuntime) {
        if (this.ortRuntime.isDirectBlockedPx(b.x, b.y, this.px, this.py)) {
          this.ortRuntime.steerDirPx(b.x, b.y, this.px, this.py, this.ortSteer);
          b.dirX = this.ortSteer.x;
          b.dirY = this.ortSteer.y;
        }
        const rr = this.ortResolveScratch;
        this.ortRuntime.resolvePxInto(b.x, b.y, 20, false, false, rr);
        b.x = rr.x;
        b.y = rr.y;
      } else {
        b.x = clampWorld(b.x);
        b.y = clampWorld(b.y);
      }
    }

    // 3b-bis) M2-Spielpfad: Spieler-Regeneration, Gegner-Projektile, Hazards,
    //         Boss-Angriffe und Kontaktschaden (nur fullGame, Bestands-Pfade
    //         bleiben bitgleich).
    if (this.fullGame) this.updateEnemyAngriffe(elapsed);
    if (this.fullGame) this.stepFullGameSystems(SIM_TICK_STEP, elapsed);

    // 3c) Kampf (K2 m11-render3d-simsource-runsource): Waffen-Auto-Bot,
    //     opt-in (combatActive). Reihenfolge nach der Bewegung — der Hash ist
    //     frisch (Schritt 3), die Treffer-Queries lesen den Ist-Stand des
    //     Ticks. Ohne Combat: kein Schritt (Bestands-Pins bitgleich).
    if (this.combatActive) this.stepCombat(SIM_TICK_STEP, elapsed);
    if (this.combatMode === "player") this.resolveRingSeparation();

    // 3c-bis) Truhen-Öffnung (K2 m11-sim-evo-chest-bind): Annäherung wie v1
    //     (Run.update Z. 851: chests.near(px, py, 200) → openChest). Bind:
    //     stationärer Scan über die Chest-Director-Records, Range
    //     CHEST_OPEN_RANGE_PX. Ohne Combat gibt es keine Records (Truhen
    //     entstehen nur durch Boss-Tode) → Scan leer, Bestands-Pins bitgleich.
    //     Öffnung = SIM_EVENT.CHEST in den Quellen-Ring + sofortige Annahme
    //     (Consumer, siehe consumeChestEvent).
    {
      const dir = this.chestDirector;
      const openRange = this.fullGame ? 320 : CHEST_OPEN_RANGE_PX;
      const rangeSq = openRange * openRange;
      for (let i = 0; i < dir.count; i++) {
        if (this.chestOpened[i]) continue;
        const dx = dir.x[i] - this.px;
        const dy = dir.y[i] - this.py;
        if (dx * dx + dy * dy <= rangeSq) this.openChestAt(i);
      }
    }

    // 3d) Dämmerung/Sieg (K3): Endboss-Tod (Schritt 3c) startet die Dämmerung
    //     (v1: Run.startDawn), dawnFinished beendet den Run als Sieg ("dawn").
    if (this.dawnQueued && !this.dawn) {
      this.dawn = true;
      this.dawnTimer = 0;
    }
    if (this.dawn && !this.runFinished) {
      this.dawnTimer += SIM_TICK_STEP;
      if (dawnFinished(this.dawnTimer)) {
        this.runFinished = true;
        this.resultReason = "dawn";
      }
    }

    // 4) Echten SimView-Vertrag bedienen (Lücke 10): Anker = logischer Screen
    //    um den Spieler, Tick/Alpha aus dem 60-Hz-Takt (advance(): nur der
    //    letzte Frame-Tick trägt den Carry-Rest, siehe oben).
    this.simView.beginFrame(
      t,
      alphaOverride ?? this.clock.alpha,
      this.px - GAME_WIDTH / 2,
      this.py - GAME_HEIGHT / 2,
      GAME_WIDTH,
      GAME_HEIGHT,
    );

    // 5) Render-Sicht spiegeln (Meter, Float32) — NUR aus dem SoA/SimView.
    this.mirrorRenderView();
    this.mirrorBosses();
    this.mirrorEnemyShots();
  }

  // ── K538: entdeckbare Orte ─────────────────────────────────────────────────

  /** Laternenlicht-Faktor aus dem Mausoleum (1 = normal, 1,1 = +10 %). */
  get orteLichtFaktor(): number {
    return this.orte ? this.orte.laternenLichtFaktor : 1;
  }

  /** Spieler lokal (Meter) setzen — Test-/Probe-Helfer, kein Spielverhalten. */
  setzeSpielerLokal(lx: number, lz: number): void {
    if (!this.ort) return;
    const w = localToWorld(this.ort, lx, lz);
    this.px = w.x * 32;
    this.py = w.z * 32;
    this.syncPlayer(this.lookX, this.lookY, 0, 0);
  }

  /** Spawnt einen Gegner an einer Ort-Quelle mit kleiner deterministischer Streuung. */
  private spawnOrteGegner(enemyId: EnemyId, sourceId: string, elite: boolean): number {
    if (!this.ort) return -1;
    const src = this.ort.spawnSources.find((q) => q.id === sourceId) ?? this.ort.spawnSources[0];
    if (!src) return -1;
    const rx = src.rx ?? (src.w ? src.w * 0.5 : 0.8);
    const rz = src.rz ?? (src.d ? src.d * 0.5 : 0.8);
    const jx = (this.orteRng.next() * 2 - 1) * rx * 0.7;
    const jz = (this.orteRng.next() * 2 - 1) * rz * 0.7;
    const w = localToWorld(this.ort, src.x + jx, src.z + jz);
    const pick: SpawnPick = {
      sourceId: src.id,
      x: w.x * 32,
      y: w.z * 32,
      yaw: src.emerge.yaw ?? 0,
      style: src.emerge.style,
      durationS: src.emerge.durationS,
      sinkM: src.emerge.sinkM ?? 0,
    };
    const before = this.entities.length;
    this.spawnFromSource(enemyId, pick, elite);
    return this.entities.length > before ? this.entities[this.entities.length - 1].uid : -1;
  }

  /** K538: Orte-Logik ticken und ihre Ereignisse in die Simulation uebernehmen. */
  private stepOrte(dt: number, elapsed: number): void {
    const orte = this.orte;
    const ort = this.ort;
    if (!orte || !ort) return;
    const lx = ort.centerWorld.x - this.px / 32;
    const lz = ort.centerWorld.z - this.py / 32;
    orte.update(dt, elapsed, lx, lz);
    const evs = orte.ereignisse;
    for (let i = 0; i < evs.length; i++) {
      const ev = evs[i];
      if (ev.art === "hinweis") {
        this.ortHinweisSerial++;
        this.ortHinweisText = ev.text ?? "";
        this.ortHinweisKlang = ev.klang ?? "xp";
      } else if (ev.art === "ausgeloest") {
        if (ev.id === "gruft") {
          // Knochenwaechter (Skelett, immer im Startpaket geladen) als starker Waechter.
          const uid = this.spawnOrteGegner("skeleton", "quelle-gruft", true);
          if (uid >= 0) {
            const e = this.entities[this.entities.length - 1];
            e.hp = Math.round(e.hp * 2); // staerker Waechter (Elite x3, zusaetzlich x2)
            this.waechterUid = uid;
          }
        } else if (ev.id === "teich") {
          this.healPlayer(this.playerMaxHp * ORT_TEICH_HEILUNG);
        }
      } else if (ev.art === "glocke_welle") {
        const minute = Math.min(29, Math.floor(elapsed / 60));
        // Gleiche Mischung wie der regulaere Ladeplan -> nur geladene Arten.
        const mix = earlyGameMixForMinute(minute);
        const count = 6 + Math.min(6, Math.floor(elapsed / 120));
        this.glockeUids.length = 0;
        for (let k = 0; k < count; k++) {
          const id = pickEnemy(mix, this.orteRng) ?? "skeleton";
          const uid = this.spawnOrteGegner(id, "quelle-kapelle", false);
          if (uid >= 0) this.glockeUids.push(uid);
        }
        this.glockeWelleLaeuft = this.glockeUids.length > 0;
      } else if (ev.art === "teich_angriff") {
        // Frueh nur das Startpaket (Skelett/Fledermaus), ab 75 s sind die
        // Teicharten laut Ladeplan bereit (erster Auftritt Minute 2 - 45 s).
        const ids: EnemyId[] = elapsed >= 75
          ? ["toad", "mudling", "bogzombie"]
          : ["skeleton", "bat", "skeleton"];
        for (let k = 0; k < ids.length; k++) this.spawnOrteGegner(ids[k], "quelle-teich", false);
      } else if (ev.art === "tor_endkampf") {
        if (!this.bossFlags[5] && !this.dawn) this.spawnBossAt(5);
      }
    }
    evs.length = 0;

    // Glockenwelle geschlagen -> Truhe an der Kapelle.
    if (this.glockeWelleLaeuft) {
      let lebt = false;
      for (let i = 0; i < this.glockeUids.length && !lebt; i++) {
        const uid = this.glockeUids[i];
        for (let j = 0; j < this.entities.length; j++) {
          const e = this.entities[j];
          if (e.uid === uid && e.alive && e.hp > 0) { lebt = true; break; }
        }
      }
      if (!lebt) {
        this.glockeWelleLaeuft = false;
        this.glockeUids.length = 0;
        const w = localToWorld(ort, ORTE.kapelle.x, ORTE.kapelle.z + 0.4);
        const before = this.chestDirector.count;
        const fair = spawnBossChest(this.chestDirector, w.x * 32, w.z * 32, elapsed, {
          worldSize: WORLD_SIZE,
          isBlocked: () => false,
        });
        if (this.chestDirector.count > before) {
          this.chestsDroppedCount++;
          this.chestSpawnEvents.push({
            bossIndex: -1,
            at: Math.round(elapsed * 1000) / 1000,
            x: fair.x,
            y: fair.y,
            reason: fair.reason,
          });
        }
      }
    }
  }

  // ── M2-Spielpfad: KI-Aktionen, Gegnerschuesse, Hazards, Boss-Angriffe ──────

  /**
   * Guter AutoPlay-Bot: 16-Richtungs-Potenzial (Flucht vor Gegnern/Hazards/
   * Schuessen, Gems/Truhen/Boss als Anziehung). Bewusst stabil auch in der
   * Einkesselung: gewaehlt wird die Richtung mit der groessten freien Flaeche.
   */
  private updateGoodBot(): void {
    this.botThinkIn -= 1;
    if (this.botThinkIn > 0) return;
    this.botThinkIn = 6;
    const px = this.px;
    const py = this.py;
    // Melee-Verhalten haengt am Startcharakter (Kael/Flegel), nicht an einer
    // zufaellig mitgenommenen Nebenwaffe (Mira mit Flail bleibt Distanz-Bot).
    const melee = CHARACTERS[this.playerCharacter].startWeapon === "flail";
    const tX = this.botTX, tY = this.botTY, tR = this.botTR, tW = this.botTW;
    let tn = 0;
    let nearestX = px;
    let nearestY = py;
    let nearestD2 = Infinity;
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (!e.alive) continue;
      const dx = e.x - px;
      const dy = e.y - py;
      const d2 = dx * dx + dy * dy;
      if (d2 < nearestD2) { nearestD2 = d2; nearestX = e.x; nearestY = e.y; }
      if (d2 > 230 * 230) continue;
      const def = ENEMY_LIST[e.defIndex];
      const extra = def.archetype === "exploder" || def.archetype === "charger"
        ? 34
        : def.archetype === "ranged" ? 18 : 0;
      if (tn < tX.length) {
        tX[tn] = e.x; tY[tn] = e.y; tR[tn] = e.radius + extra;
        tW[tn] = def.archetype === "exploder" ? 2.2 : def.archetype === "charger" ? 1.7 : 1;
        tn++;
      }
    }
    for (let i = 0; i < this.enemyShots.length; i++) {
      const s = this.enemyShots[i];
      if (!s.active) continue;
      const dx = s.x - px;
      const dy = s.y - py;
      if (dx * dx + dy * dy > 200 * 200) continue;
      if (tn < tX.length) {
        tX[tn] = s.x + s.vx * 0.3; tY[tn] = s.y + s.vy * 0.3; tR[tn] = s.radius + 6; tW[tn] = 2.4; tn++;
      }
    }
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      if (!h.active) continue;
      const dx = h.x - px;
      const dy = h.y - py;
      if (dx * dx + dy * dy > 260 * 260) continue;
      if (tn < tX.length) { tX[tn] = h.x; tY[tn] = h.y; tR[tn] = h.radius + 8; tW[tn] = 3.2; tn++; }
    }
    // Anziehungspunkte (Skalare statt Objekte)
    let gemX = 0, gemY = 0, gemOn = false;
    let gemBest = 360 * 360;
    for (let i = 0; i < this.gems.gems.length; i++) {
      const g = this.gems.gems[i];
      if (!g.active) continue;
      const d = (g.x - px) ** 2 + (g.y - py) ** 2;
      if (d < gemBest) { gemBest = d; gemX = g.x; gemY = g.y; gemOn = true; }
    }
    let healX = 0, healY = 0, healOn = false;
    let healBest = 420 * 420;
    for (let i = 0; i < this.healPickups.length; i++) {
      const h = this.healPickups[i];
      const d = (h.x - px) ** 2 + (h.y - py) ** 2;
      if (d < healBest) { healBest = d; healX = h.x; healY = h.y; healOn = true; }
    }
    let chestX = 0, chestY = 0, chestOn = false;
    let chestBest = Infinity;
    for (let i = 0; i < this.chestDirector.count; i++) {
      if (this.chestOpened[i]) continue;
      const cx = this.chestDirector.x[i];
      const cy = this.chestDirector.y[i];
      const d = (cx - px) ** 2 + (cy - py) ** 2;
      if (d < chestBest) { chestBest = d; chestX = cx; chestY = cy; chestOn = true; }
    }
    let bossX = 0, bossY = 0, bossOn = false;
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (b && b.alive) { bossX = b.x; bossY = b.y; bossOn = true; break; }
    }
    if (bossOn && tn < tX.length) {
      tX[tn] = bossX; tY[tn] = bossY; tR[tn] = melee ? 28 : 55; tW[tn] = melee ? 2.0 : 2.2; tn++;
    }
    const step = melee ? 32 : 72;
    let bestScore = -Infinity;
    let bestX = 0;
    let bestY = 0;
    const DIRS = 16;
    const nearestD = Math.sqrt(nearestD2);
    const nOn = nearestD > 0.001;
    const nDx = nOn ? (nearestX - px) / nearestD : 0;
    const nDy = nOn ? (nearestY - py) / nearestD : 0;
    const healD = healOn ? Math.hypot(healX - px, healY - py) : 0;
    const healDirOn = healOn && healD > 0.001;
    const healDx = healDirOn ? (healX - px) / healD : 0;
    const healDy = healDirOn ? (healY - py) / healD : 0;
    const chestD = chestOn ? Math.hypot(chestX - px, chestY - py) : 0;
    const chestDirOn = chestOn && chestD > 0.001;
    const chestDx = chestDirOn ? (chestX - px) / chestD : 0;
    const chestDy = chestDirOn ? (chestY - py) / chestD : 0;
    const gemD = gemOn ? Math.hypot(gemX - px, gemY - py) : 0;
    const gemDirOn = gemOn && gemD > 0.001;
    const gemDx = gemDirOn ? (gemX - px) / gemD : 0;
    const gemDy = gemDirOn ? (gemY - py) / gemD : 0;
    const bossD = bossOn ? Math.hypot(bossX - px, bossY - py) : 0;
    const bossDirOn = bossOn && bossD > 0.001;
    const bossDx = bossDirOn ? (bossX - px) / bossD : 0;
    const bossDy = bossDirOn ? (bossY - py) / bossD : 0;
    const ortBounds = this.ortRuntime ? this.ortRuntime.worldBoundsPx() : null;
    for (let k = 0; k < DIRS; k++) {
      const a = (k / DIRS) * Math.PI * 2;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const tx = px + dx * step;
      const ty = py + dy * step;
      let score = 0;
      let minClear = 1e9;
      for (let i = 0; i < tn; i++) {
        const ddx = tx - tX[i];
        const ddy = ty - tY[i];
        const d = Math.hypot(ddx, ddy);
        const safe = tR[i] + (melee ? 8 : 44);
        const clear = d - safe;
        if (clear < minClear) minClear = clear;
        if (clear < 0) {
          const f = (-clear) / safe;
          score -= f * f * 12 * tW[i];
        }
        // Auch den Weg dahinter pruefen (Flucht aus dem Ring, nicht nur 1 Schritt).
        const fx = px + dx * (step + 70);
        const fy = py + dy * (step + 70);
        const d2 = Math.hypot(fx - tX[i], fy - tY[i]) - safe;
        if (d2 < 0) {
          const f2 = (-d2) / safe;
          score -= f2 * f2 * 5 * tW[i];
        }
      }
      // Nur negative Naehe bestrafen (maximin: bei Einkesselung gewinnt die
      // Richtung mit der groessten Restluecke); kein Flucht-Bonus im Freien.
      if (minClear < 0) score += Math.max(-80, minClear) * 0.5;
      if (nOn && nearestD > (melee ? 45 : 200)) {
        score += (dx * nDx + dy * nDy) * (melee ? 5 : 4);
      }
      if (ortBounds && this.ortRuntime) {
        // Fester Ort: Hindernisse (Kapelle/Gruft/Mausoleum/Eiche/Denkmal)
        // vorausschauend meiden, damit der Bot nicht in Ecken gedraengt wird
        // (sonst steht er 10+ Minuten an Mauern fest und die Balance kippt).
        const rt = this.ortRuntime;
        if (!rt.isFreeForBotWorldPx(tx, ty, 1.0)) score -= 42;
        else if (rt.isFreeForBotWorldPx(tx, ty, 2.2)) score += 7;
        const fxp = px + dx * (step + 70), fyp = py + dy * (step + 70);
        if (!rt.isFreeForBotWorldPx(fxp, fyp, 1.0)) score -= 30;
        else if (rt.isFreeForBotWorldPx(fxp, fyp, 2.0)) score += 4;
        const f3x = px + dx * step * 2.2, f3y = py + dy * step * 2.2;
        if (!rt.isFreeForBotWorldPx(f3x, f3y, 1.0)) score -= 18;
      }
      if (ortBounds) {
        // Fester Ort: Ringmauer meiden (3 m Randabstand).
        const m = 3.0 * 32;
        const loX = ortBounds.minX + m;
        const hiX = ortBounds.maxX - m;
        const loY = ortBounds.minY + m;
        const hiY = ortBounds.maxY - m;
        if (tx < loX) score -= ((loX - tx) / m) * 32;
        if (ty < loY) score -= ((loY - ty) / m) * 32;
        if (tx > hiX) score -= ((tx - hiX) / m) * 32;
        if (ty > hiY) score -= ((ty - hiY) / m) * 32;
        if (px < loX) score += dx * 40 * ((loX - px) / m);
        if (py < loY) score += dy * 40 * ((loY - py) / m);
        if (px > hiX) score -= dx * 40 * ((px - hiX) / m);
        if (py > hiY) score -= dy * 40 * ((py - hiY) / m);
      } else {
        // Weltkante meiden (grosszuegig, damit der Bot nicht in Ecken laeuft)
        const margin = this.fullGame ? FULL_GAME_EDGE_MARGIN_PX + 60 : 420;
        if (tx < margin) score -= ((margin - tx) / margin) * 22;
        if (ty < margin) score -= ((margin - ty) / margin) * 22;
        if (tx > WORLD_SIZE - margin) score -= ((tx - (WORLD_SIZE - margin)) / margin) * 22;
        if (ty > WORLD_SIZE - margin) score -= ((ty - (WORLD_SIZE - margin)) / margin) * 22;
        // Aktive Rueckfuehrung zur Mitte, sobald der Bot dem Rand nahe kommt.
        if (px < margin) score += dx * 30 * ((margin - px) / margin);
        if (py < margin) score += dy * 30 * ((margin - py) / margin);
        if (px > WORLD_SIZE - margin) score -= dx * 30 * ((px - (WORLD_SIZE - margin)) / margin);
        if (py > WORLD_SIZE - margin) score -= dy * 30 * ((py - (WORLD_SIZE - margin)) / margin);
      }
      if (healDirOn) {
        const hurt = this.playerHp < this.playerMaxHp * 0.85;
        score += (dx * healDx + dy * healDy) * (hurt ? 18 : 6);
      }
      if (chestDirOn) {
        score += (dx * chestDx + dy * chestDy) * 12;
      }
      if (gemDirOn) {
        score += (dx * gemDx + dy * gemDy) * 10;
      }
      if (bossDirOn) {
        const toward = dx * bossDx + dy * bossDy;
        if (melee) {
          if (bossD > 90) score += toward * 12;
        } else if (bossD > 260) {
          score += toward * 8;
        } else if (bossD < 170) {
          score -= toward * 4 * (1 - bossD / 170);
        }
      }
      // leichte Praeferenz fuer die bisherige Richtung (kein Zickzack)
      if (this.botInputX !== 0 || this.botInputZ !== 0) {
        score += 0.25 * (dx * this.botInputX + dy * this.botInputZ);
      }
      if (score > bestScore) { bestScore = score; bestX = dx; bestY = dy; }
    }
    this.botInputX = bestX;
    this.botInputZ = bestY;
  }

  /** K315: meldet ein Angriffsereignis an den optionalen Test-Hook. */
  private meldeAngriff(typ: string, art: number, zeit: number, quelle: string): void {
    const hook = this.debugOnAngriff;
    if (hook) hook(typ, art, zeit, quelle);
  }

  /** K315: setzt den Angriffszustand eines Gegners. */
  private setzeGegnerAngriff(e: BindEnemy, start: number, art: number, ziel: number): void {
    e.atkStart = start;
    e.atkArt = art;
    e.atkZiel = ziel;
  }

  /** K315: Schlagfenster eines Gegners zur Zeit t (fuer Neusync bei Treffer/Schuss). */
  private gegnerImFenster(e: BindEnemy, id: string, t: number): boolean {
    if (e.atkStart <= ANGRIFF_KEIN * 0.5) return false;
    const p = (t - e.atkStart) / Math.max(0.05, angriffDauer(id));
    const f = angriffFenster(id);
    return p >= f.von && p <= f.bis;
  }

  /**
   * K315: richtet den Angriffsclip so aus, dass sein Schlagpunkt auf der
   * Ereigniszeit liegt (Spielzeit t), falls er es nicht schon ist.
   */
  private ausrichtenGegner(e: BindEnemy, id: string, art: number, ziel: number, t: number): number {
    if (!this.gegnerImFenster(e, id, t)) {
      const mitte = angriffMitteS(id);
      const off = angriffStreuung(e.uid, id);
      this.setzeGegnerAngriff(e, t - mitte + off, art, ziel);
    } else {
      e.atkArt = art;
      e.atkZiel = ziel;
    }
    return e.atkStart;
  }

  /** K315: Boss-Angriffsclip auf die Ereigniszeit ausrichten. */
  private ausrichtenBoss(b: BindBoss, index: number, id: string, art: number, ziel: number, t: number): void {
    // K448: Schwere Angriffe der 3 Auftritts-Bosse laufen ueber die eigenen
    // Phasen (atkWindup/Strike/Recover); ihr atkStart darf nicht auf das alte
    // Clip-Fenster umgebogen werden. Kontakt (kein schwerer Angriff) nutzt
    // weiter den alten Clip-Pfad.
    if ((b.atkWindup ?? 0) > 0) {
      if (art === ANGRIFF_ART.BOSS) {
        b.atkArt = art;
        b.atkZiel = ziel;
        return;
      }
      if (art === ANGRIFF_ART.KONTAKT) {
        b.atkWindup = 0;
        b.atkStrike = 0;
        b.atkRecover = 0;
      }
    }
    const p = b.atkStart > ANGRIFF_KEIN * 0.5 ? (t - b.atkStart) / Math.max(0.05, angriffDauer(id)) : -1;
    const f = angriffFenster(id);
    if (!(p >= f.von && p <= f.bis)) {
      const mitte = angriffMitteS(id);
      const off = angriffStreuung(1000 + index, id);
      b.atkStart = t - mitte + off;
    }
    b.atkArt = art;
    b.atkZiel = ziel;
  }

  /** K430: welche Archetypen folgen ihren Ring-/Flankenplaetzen (kein Sonder-KI-Modus). */
  private hordeSlotsFor(arch: string, ai: AiState | null, id?: string): boolean {
    if (id && istFlugOrbit(id)) return false;
    if (arch === "chaser" || arch === "swarm" || arch === "tank" || arch === "splitter") return true;
    if ((arch === "charger" || arch === "exploder") && ai && ai.mode === "approach" && ai.fuse <= 0) return true;
    return false;
  }

  /**
   * K430: vergibt alle 12 Ticks (0,2 s) die Plaetze neu — naechste 8 auf den
   * inneren Ring (1,2 m), die naechsten 12 auf den aeusseren (2,4 m), der
   * Rest auf die Flanken (60..120 Grad, gestaffelte Radien). Nur lebende,
   * nahe Gegner; kein RNG, keine Allokation im Tick (Arrays wiederverwendet).
   */
  /** K430: ist ein Platz frei und vom Spieler aus ohne Wand erreichbar? */
  private hordeSlotFree(slot: number, baseAngle: number, elapsed: number): boolean {
    if (!this.ortRuntime) return true;
    const s = this.hordeSlotScratch;
    hordeSlotPosition(slot, baseAngle, elapsed, s);
    const sx = this.px + s.x * 32;
    const sy = this.py + s.y * 32;
    const cl = clampSpawnPoint(sx, sy);
    if (cl.x !== sx || cl.y !== sy) return false;
    if (!this.ortRuntime.isFreeWorldPx(sx, sy, 0.05)) return false;
    if (this.ortRuntime.isDirectBlockedPx(this.px, this.py, sx, sy)) return false;
    return true;
  }

  private assignHordeSlots(elapsed: number, baseAngle: number): void {
    if (this.tick.value - this.hordeSlotTick < 12) return;
    this.hordeSlotTick = this.tick.value;
    this.hordeStats.slotRuns++;
    const mainSlots = HORDE_FRONT_SLOTS + HORDE_OUTER_SLOTS + HORDE_ORBIT_SLOTS;
    const owner = this.hordeSlotOwner;
    owner.fill(-1);
    const order = this.hordeOrder;
    const dist = this.hordeDist;
    order.length = 0;
    dist.length = 0;
    const maxD2 = 10 * 32 * 10 * 32;
    // 1) Bestehende Plaetze stabil halten (kein Tausch zwischen Nachbarn —
    //    sonst laufen sie sich auf dem Weg durch die Mitte ueber den Haufen).
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (!e.alive || e.emergeTimer > 0) { e.hordeSlot = -1; continue; }
      const def = ENEMY_LIST[e.defIndex];
      if (!this.hordeSlotsFor(def.archetype, e.ai, def.id)) { e.hordeSlot = -1; continue; }
      const dx = e.x - this.px;
      const dy = e.y - this.py;
      const d2 = dx * dx + dy * dy;
      if (d2 > maxD2) { e.hordeSlot = -1; continue; }
      const s = e.hordeSlot;
      if (s >= 0 && s < owner.length && owner[s] < 0
        && (s >= HORDE_FRONT_SLOTS || e.radius <= 9)) {
        owner[s] = i;
        continue;
      }
      e.hordeSlot = -1;
      let j = order.length;
      order.push(i);
      dist.push(d2);
      while (j > 0 && dist[j - 1] > d2) {
        order[j] = order[j - 1];
        dist[j] = dist[j - 1];
        j--;
      }
      order[j] = i;
      dist[j] = d2;
    }
    // 2) Freie innere/aeussere Plaetze an naechste freie Gegner, Rest Flanken.
    let nextFlank = mainSlots;
    for (let k = 0; k < order.length; k++) {
      const ei = order[k];
      const e = this.entities[ei];
      let slot = -1;
      if (e.radius <= 9) {
        for (let s = 0; s < HORDE_FRONT_SLOTS; s++) {
          if (owner[s] < 0 && this.hordeSlotFree(s, baseAngle, elapsed)) { slot = s; break; }
        }
      }
      if (slot < 0) {
        for (let s = HORDE_FRONT_SLOTS; s < mainSlots; s++) {
          if (owner[s] < 0 && this.hordeSlotFree(s, baseAngle, elapsed)) { slot = s; break; }
        }
      }
      if (slot < 0 && !this.ortRuntime) {
        let tries = 0;
        while (nextFlank < owner.length && tries < 64) {
          if (owner[nextFlank] < 0 && this.hordeSlotFree(nextFlank, baseAngle, elapsed)) {
            slot = nextFlank++;
            break;
          }
          nextFlank++;
          tries++;
        }
      }
      if (slot >= 0) {
        e.hordeSlot = slot;
        owner[slot] = ei;
      } else {
        e.hordeSlot = -1;
      }
    }
    // 3) Stirbt ein Innerer/Aeusserer, ruecken die naechsten nach (nur dann).
    for (let s = 0; s < mainSlots; s++) {
      if (owner[s] >= 0) continue;
      if (!this.hordeSlotFree(s, baseAngle, elapsed)) continue;
      const innerTarget = s < HORDE_FRONT_SLOTS;
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        if (!e.alive) continue;
        if (innerTarget) {
          if (e.hordeSlot >= 0 && e.hordeSlot < HORDE_FRONT_SLOTS) continue;
        } else {
          if (e.hordeSlot >= 0 && e.hordeSlot < mainSlots) continue;
        }
        const dx = e.x - this.px;
        const dy = e.y - this.py;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD) { bestD = d2; best = i; }
      }
      if (best >= 0) {
        const e = this.entities[best];
        if (e.hordeSlot >= 0) owner[e.hordeSlot] = -1;
        e.hordeSlot = s;
        owner[s] = best;
      }
    }
  }

  // ── K341: Haltabstand, Ring, Folge-Verzoegerung, Trennung ──────────────

  private recordPlayerHistory(): void {
    this.playerHistHead = (this.playerHistHead + 1) & 15;
    this.playerHistX[this.playerHistHead] = this.px;
    this.playerHistY[this.playerHistHead] = this.py;
    if (this.playerHistCount < 16) this.playerHistCount++;
  }

  private followPlayerX(): number {
    const back = Math.round(FOLLOW_DELAY_S / SIM_TICK_STEP);
    if (this.playerHistCount > back) return this.playerHistX[(this.playerHistHead - back + 32) & 15];
    return this.px;
  }

  private followPlayerY(): number {
    const back = Math.round(FOLLOW_DELAY_S / SIM_TICK_STEP);
    if (this.playerHistCount > back) return this.playerHistY[(this.playerHistHead - back + 32) & 15];
    return this.py;
  }

  private isRingArchetype(def: { archetype: string }): boolean {
    return def.archetype !== "ranged" && def.archetype !== "summoner" && def.archetype !== "orbiter";
  }

  /** Prueft, ob ein Ringplatz frei von bereits platzierten Nachbarn ist. */
  private ringSlotFree(
    fx: number, fy: number, self: BindEnemy, angle: number, standPx: number,
    placedCount: number, onlyRow0: boolean, checkAll = false,
  ): boolean {
    const sx = fx + Math.cos(angle) * standPx;
    const sy = fy + Math.sin(angle) * standPx;
    const total = checkAll ? this.ringOrder.length : placedCount;
    for (let j = 0; j < total; j++) {
      const p = this.ringOrder[j];
      if (p === self) continue;
      if (onlyRow0 && p.ringRow !== 0) continue;
      const pStand = p.haltPx + p.ringPadPx;
      const px = fx + Math.cos(p.ringAngle) * pStand;
      const py = fy + Math.sin(p.ringAngle) * pStand;
      const dx = sx - px, dy = sy - py;
      const minD = (self.bodyRadiusPx + p.bodyRadiusPx) * ENEMY_SEP_TARGET_FACTOR;
      if (dx * dx + dy * dy < minD * minD) return false;
    }
    return true;
  }

  /** Naechster freier Winkel um own; null, wenn der ganze Ring belegt ist. */
  private findRingAngle(
    fx: number, fy: number, self: BindEnemy, standPx: number,
    placedCount: number, onlyRow0: boolean, checkAll = false,
  ): number | null {
    const own = self.ringAngle;
    if (this.ringSlotFree(fx, fy, self, own, standPx, placedCount, onlyRow0, checkAll)) return own;
    for (let k = 1; k <= 18; k++) {
      const d = k * 0.17;
      if (this.ringSlotFree(fx, fy, self, own + d, standPx, placedCount, onlyRow0, checkAll)) return own + d;
      if (this.ringSlotFree(fx, fy, self, own - d, standPx, placedCount, onlyRow0, checkAll)) return own - d;
    }
    return null;
  }

  /**
   * K341: verteilt die Nahkampf-Gegner hoechstens alle 0,3 s neu auf den
   * Ring (Reihe 0) und die zweite Reihe (0,5 m dahinter, sucht seitlich eine
   * Luecke). Bestehende Reihe-0-Plaetze bleiben stabil (kein Zittern).
   */
  private updateRingFormation(fx: number, fy: number): void {
    const order = this.ringOrder;
    order.length = 0;
    const near: BindEnemy[] = [];
    const far: BindEnemy[] = [];
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (!e.alive || e.emergeTimer > 0) continue;
      const def = ENEMY_LIST[e.defIndex];
      if (!this.isRingArchetype(def)) {
        e.ringRow = 0;
        e.ringPadPx = 0;
        continue;
      }
      if (!Number.isFinite(e.ringAngle)) e.ringAngle = e.uid * 2.399963;
      const d = Math.hypot(e.x - fx, e.y - fy);
      // Nur Gegner in Ringnaehe (bis 3 m davor) belegen Ringplaetze; weit
      // entfernte Ankoemmlinge reservieren keinen Platz vor den Nahen.
      if (d <= e.haltPx + 3 * 32) near.push(e);
      else far.push(e);
    }
    // Innen zuerst: wer nah am Ring steht, bekommt die inneren Plaetze;
    // weiter aussen laufende werden nicht durch den Ring gedrueckt.
    const distOf = (e: BindEnemy): number => Math.hypot(e.x - fx, e.y - fy) - e.haltPx;
    near.sort((a, b) => (distOf(a) - distOf(b)) || (a.uid - b.uid));
    far.sort((a, b) => (distOf(a) - distOf(b)) || (a.uid - b.uid));
    for (let i = 0; i < near.length; i++) order.push(near[i]);
    for (let i = 0; i < far.length; i++) order.push(far[i]);
    const nNear = near.length;
    for (let i = 0; i < nNear; i++) {
      const e = order[i];
      const de = Math.hypot(e.x - fx, e.y - fy);
      // Ringplatz nur fuer Gegner, die schon am Ring stehen/knapp davor;
      // weiter aussen wartende laufen nicht durch den Ring hindurch.
      const a0 = de <= e.haltPx + 0.6 * 32
        ? this.findRingAngle(fx, fy, e, e.haltPx, i, false, false)
        : null;
      if (a0 !== null) {
        e.ringAngle = a0;
        e.ringRow = 0;
        e.ringPadPx = 0;
        continue;
      }
      e.ringRow = 1;
      let placed = false;
      for (let layer = 1; layer <= 16; layer++) {
        const pad = layer * SECOND_ROW_GAP_M * 32;
        const a1 = this.findRingAngle(fx, fy, e, e.haltPx + pad, i, false, false);
        if (a1 !== null) {
          e.ringAngle = a1;
          e.ringPadPx = pad;
          placed = true;
          break;
        }
      }
      if (!placed) e.ringPadPx = Math.max(e.ringPadPx, SECOND_ROW_GAP_M * 32);
    }
    // Weit entfernte: erst auf 0,5 m hinter dem Ring zulaufen, beim
    // Naeherkommen uebernimmt die naechste Runde (hoechstens alle 0,3 s).
    for (let i = nNear; i < order.length; i++) {
      const e = order[i];
      e.ringRow = 1;
      if (!(e.ringPadPx >= SECOND_ROW_GAP_M * 32)) e.ringPadPx = SECOND_ROW_GAP_M * 32;
    }
  }

  /**
   * K371: 0,5-s-Fortschritt pruefen. Wer laufen will und weniger als 25 %
   * seines Weges schafft, laeuft bis zu 1,5 s seitlich am Hindernis entlang.
   */
  private updateEnemyProgress(e: BindEnemy, dt: number): void {
    if (e.slideTime > 0) {
      e.progTime = 0;
      e.progWant = 0;
      e.progGot = 0;
      return;
    }
    e.progTime += dt;
    e.progWant += e.wantStep;
    e.progGot += Math.hypot(e.x - e.tickStartX, e.y - e.tickStartY);
    if (e.progTime < 0.5) return;
    const want = e.progWant;
    const got = e.progGot;
    e.progTime = 0;
    e.progWant = 0;
    e.progGot = 0;
    if (want < 0.1 * 32) return; // steht am Ring / bremst absichtlich
    if (got >= 0.25 * want) return;
    if (!this.ortRuntime) return;
    if (!this.ortRuntime.isDirectBlockedPx(e.x, e.y, this.px, this.py)) return;
    this.chooseSlideDir(e);
    e.slideTime = 1.5;
  }

  /** K371: Seite mit dem kuerzeren Weg zu Mira; Gleichstand fest aus uid. */
  private chooseSlideDir(e: BindEnemy): void {
    const rt = this.ortRuntime!;
    const dx = this.px - e.x, dy = this.py - e.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const probe = Math.max(20, e.radius * 2 + 8);
    const side = (sx: number, sy: number): { free: boolean; flow: number; dist: number } => {
      for (let k = 0; k < 2; k++) {
        const p = probe * (k === 0 ? 1 : 0.5);
        const cx = e.x + sx * p, cy = e.y + sy * p;
        if (rt.isFreeWorldPx(cx, cy, e.radius / 32)) {
          return {
            free: true,
            flow: rt.flowDistanceAtPx(cx, cy),
            dist: Math.hypot(this.px - cx, this.py - cy),
          };
        }
      }
      return { free: false, flow: Infinity, dist: Infinity };
    };
    const l = side(-uy, ux);
    const r = side(uy, -ux);
    let left: boolean;
    if (l.free !== r.free) left = l.free;
    else if (l.flow !== r.flow) left = l.flow < r.flow;
    else if (Math.abs(l.dist - r.dist) > 1e-6) left = l.dist < r.dist;
    else left = (e.uid & 1) === 0;
    e.slideX = left ? -uy : uy;
    e.slideY = left ? ux : -ux;
  }

  /** K205/K206: Flugkreis 5..7 m um die Heldin, Sturzflug 0,6..1,0 s, Abdrehen. */
  private flugOrbitDir(e: BindEnemy, t: number): { dx: number; dy: number; mul: number } | null {
    const id = ENEMY_LIST[e.defIndex]?.id;
    if (!id || !istFlugOrbit(id)) return null;
    const dur = Math.max(0.05, angriffDauer(id));
    const active = e.atkStart > ANGRIFF_KEIN * 0.5 && t >= e.atkStart && t - e.atkStart < dur;
    const prog = active ? t - e.atkStart : -1;
    // 0..0,6 s Ausholen (Kreis halten), 0,6..1,0 s Sturzflug zur Heldin, danach Abdrehen.
    if (active && prog >= 0.6 && prog < 1.0) {
      const dx = this.px - e.x, dy = this.py - e.y;
      const l = Math.hypot(dx, dy) || 1;
      return { dx: dx / l, dy: dy / l, mul: 6.0 };
    }
    const R = e.flugRadius;
    e.flugWinkel += (e.speed / Math.max(32, R)) * SIM_TICK_STEP;
    const cx = this.px + Math.cos(e.flugWinkel) * R;
    const cy = this.py + Math.sin(e.flugWinkel) * R;
    let dx = cx - e.x, dy = cy - e.y;
    const l = Math.hypot(dx, dy);
    if (l > 1e-3) { dx /= l; dy /= l; } else { dx = 0; dy = 0; }
    const mul = active ? 3.0 : (l > 48 ? 2.0 : 1.0);
    return { dx, dy, mul };
  }

  /** K341: Bewegung eines Gegners im fullGame-Pfad (Ring/Halt, kein Ziel-Mittelpunkt). */
  private stepFullGameEnemyMove(
    e: BindEnemy, i: number,
    def: { id: string; archetype: string },
    speedMul: number,
    followX: number, followY: number,
    ignoreOrt: boolean,
  ): void {
    const dt = SIM_TICK_STEP;
    const oldX = e.x;
    const oldY = e.y;
    const ringArch = this.isRingArchetype(def) && !istFlugOrbit(def.id);
    const rowGap = ringArch ? e.ringPadPx : 0;
    const standPx = e.haltPx + rowGap;
    const flugT = this.tick.value * SIM_TICK_STEP;
    const fo = this.flugOrbitDir(e, flugT);
    if (fo) { speedMul = fo.mul; e.dirX = fo.dx; e.dirY = fo.dy; }

    // Richtung: Ringziel (Nahkampf) oder KI-Richtung (Fern/Orbiter).
    let dirX = e.dirX;
    let dirY = e.dirY;
    let targetDistPx = 999;
    if (ringArch) {
      const tx = followX + Math.cos(e.ringAngle) * standPx;
      const ty = followY + Math.sin(e.ringAngle) * standPx;
      const tdx = tx - e.x, tdy = ty - e.y;
      const td = Math.hypot(tdx, tdy);
      targetDistPx = td;
      if (td > 0.05) {
        dirX = tdx / td;
        dirY = tdy / td;
      } else {
        const pdx = this.px - e.x, pdy = this.py - e.y;
        const pl = Math.hypot(pdx, pdy) || 1;
        dirX = pdx / pl;
        dirY = pdy / pl;
      }
    }
    // Facing/Bewegungswunsch fuer Renderer und Steck-Erkennung: zur Heldin.
    const toPX = this.px - e.x, toPY = this.py - e.y;
    const toPL = Math.hypot(toPX, toPY) || 1;
    e.dirX = toPX / toPL;
    e.dirY = toPY / toPL;
    if (this.ortRuntime && !ignoreOrt && this.ortRuntime.isDirectBlockedPx(e.x, e.y, this.px, this.py)) {
      this.ortRuntime.steerDirPx(e.x, e.y, this.px, this.py, this.ortSteer);
      dirX = this.ortSteer.x;
      dirY = this.ortSteer.y;
    }
    // K371: seitlich am Hindernis entlang (max 1,5 s); endet, sobald die
    // Direktlinie zu Mira wieder frei ist.
    if (e.slideTime > 0) {
      e.slideTime -= dt;
      if (ignoreOrt || e.slideTime <= 0 || !this.ortRuntime
          || !this.ortRuntime.isDirectBlockedPx(e.x, e.y, this.px, this.py)) {
        e.slideTime = 0;
      } else {
        dirX = e.slideX;
        dirY = e.slideY;
      }
    }

    const statusMul = e.freezeTimer > 0 ? 0 : e.slowTimer > 0 ? 1 - e.slowFactor : 1;
    const terrainFactor = this.ortRuntime && !ignoreOrt
      ? this.ortRuntime.terrainFactorAtPx(e.x, e.y, "enemy")
      : 1;
    const speed = e.speed * speedMul * statusMul * terrainFactor;

    let stepX = 0;
    let stepY = 0;
    e.wantStep = 0;
    const rx = e.x - followX, ry = e.y - followY;
    const dist = Math.hypot(rx, ry);
    if (dist > 1e-4 && speed > 0) {
      const ux = rx / dist, uy = ry / dist;
      const tx = -uy, ty = ux;
      let rad = dirX * ux + dirY * uy;
      const tan = dirX * tx + dirY * ty;
      if (rad < 0) {
        // Ab Haltabstand + 0,4 m bremsen, am Haltabstand stehen.
        const excess = dist - standPx;
        if (excess <= 0) rad = 0;
        else rad *= Math.min(1, excess / (BRAKE_DIST_M * 32));
      }
      // Sanft am Zielpunkt abbremsen (kein Hin-und-her gegen die Trennung).
      const targetScale = ringArch ? Math.min(1, targetDistPx / (0.2 * 32)) : 1;
      stepX = (ux * rad + tx * tan) * speed * dt * targetScale;
      stepY = (uy * rad + ty * tan) * speed * dt * targetScale;
      e.wantStep = Math.hypot(stepX, stepY);
    }

    // Rueckstoss wie im Sim-Kern (Decay + Klemme).
    const decay = Math.max(0, 1 - KNOCKBACK_DECAY_PER_SEC * dt);
    let vx = e.vx * decay;
    let vy = e.vy * decay;
    const kb = clampKnockbackSpeed(vx, vy);
    vx = kb.vx;
    vy = kb.vy;
    e.vx = vx;
    e.vy = vy;

    let nx = clampWorld(e.x + stepX + vx * dt);
    let ny = clampWorld(e.y + stepY + vy * dt);

    // Laeuft Mira in den Gegner: weich wegschieben (hoechstens 2 m/s),
    // Mira bleibt ungebremst. Bezug ist Miras AKTUELLE Position (nicht die
    // 0,15-s-Folgeposition), damit kein Koerper in ihr stehen bleibt.
    const pdx = nx - this.px, pdy = ny - this.py;
    const pd = Math.hypot(pdx, pdy);
    if (pd < e.haltPx) {
      let ux: number, uy: number;
      if (pd > 1e-4) {
        ux = pdx / pd;
        uy = pdy / pd;
      } else {
        const a = e.uid * 2.399963;
        ux = Math.cos(a);
        uy = Math.sin(a);
      }
      const maxPush = PUSH_MAX_SPEED_MPS * 32 * dt;
      const push = Math.min(e.haltPx - pd, maxPush);
      nx = clampWorld(nx + ux * push);
      ny = clampWorld(ny + uy * push);
    }

    if (this.ortRuntime) {
      // K371: nur den Anteil in das Hindernis streichen, entlang der Kante gleiten.
      const rr = this.ortResolveScratch;
      this.ortRuntime.slideEnemyStepInto(oldX, oldY, nx, ny, e.radius, ignoreOrt, rr);
      nx = rr.x;
      ny = rr.y;
    }
    e.x = nx;
    e.y = ny;
    this.soa.x[i] = nx;
    this.soa.y[i] = ny;
    this.soa.vx[i] = vx;
    this.soa.vy[i] = vy;
  }

  /** K341: weiche Gegner-Gegner-Trennung ueber den vorhandenen SpatialHash. */
  private resolveRingSeparation(): void {
    // K523: auch in der Horde trennen (Abstand 0,7-1,6 m, kein Stapeln),
    // mit etwas engerem Ziel als K341, damit Token-Angreifer Kontakt halten.
    const hordeSep = this.horde && this.fullGame && this.combatMode === "player";
    const sepFactor = hordeSep ? 0.80 : ENEMY_SEP_TARGET_FACTOR;
    const list = this.entities;
    const hash = this.ringHash;
    const scratch = this.ringScratch;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.alive) { e.sepX = e.x; e.sepY = e.y; }
    }
    // K341/K430: im Horden-Modus tragen die Ring-/Flankenplaetze + stepEnemyMovement
    // die Gegner-Gegner-Trennung (8er-Innenring bei 1,2 m); der Haltabstand zum
    // Helden wird unten trotzdem in JEDEM Pfad durchgesetzt.
    let maxBody = 0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.alive && e.bodyRadiusPx > maxBody) maxBody = e.bodyRadiusPx;
    }
    // Nachbarpaare EINMAL je Tick ueber den SpatialHash sammeln; die weiche
    // Loesung laeuft danach mehrfach ueber die kleine Paarliste (schnell).
    // K469: nur lebende Koerper einhaengen (Tote wurden vorher bei jeder
    // Query mitgefiltert) und Query-Radius = Filterradius (minD + 8).
    hash.clear();
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.alive) hash.insert(e);
    }
    const pa = this.ringPairA, pb = this.ringPairB;
    const pMinD = this.ringPairMinD, pMinD2 = this.ringPairMinD2, pShareE = this.ringPairShareE;
    const rx = this.ringX, ry = this.ringY;
    let pc = 0;
    const MAX_PAIRS = SimBindSource.RING_MAX_PAIRS;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      e.ringIdx = i;
      rx[i] = e.x;
      ry[i] = e.y;
    }
    const hInv = hash.inv, hMinCell = hash.minCell, hDim = hash.dim, hGrid = hash.grid;
    for (let i = 0; i < list.length && pc < MAX_PAIRS; i++) {
      const e = list[i];
      if (!e.alive) continue;
      const ex = e.x, ey = e.y;
      const queryR = (e.bodyRadiusPx + maxBody) * ENEMY_SEP_TARGET_FACTOR + 8;
      // K469: Zellen direkt durchlaufen statt queryCircle -> scratch -> Schleife
      // (gleiche Zell- und Bucket-Reihenfolge, damit die Paarliste bitgleich ist).
      const ixMin = Math.floor((ex - queryR) * hInv) - hMinCell;
      const ixMax = Math.floor((ex + queryR) * hInv) - hMinCell;
      const iyMin = Math.floor((ey - queryR) * hInv) - hMinCell;
      const iyMax = Math.floor((ey + queryR) * hInv) - hMinCell;
      if (ixMin >= 0 && ixMax < hDim && iyMin >= 0 && iyMax < hDim) {
        for (let ix = ixMin; ix <= ixMax && pc < MAX_PAIRS; ix++) {
          const row = ix * hDim;
          for (let iy = iyMin; iy <= iyMax && pc < MAX_PAIRS; iy++) {
            const bucket = hGrid[row + iy];
            if (bucket === undefined) continue;
            for (let k = 0; k < bucket.length; k++) {
              const n = bucket[k];
              if (n === e) continue;
              if (n.uid < e.uid) continue;
              const minD = (e.bodyRadiusPx + n.bodyRadiusPx) * sepFactor;
              const dx = n.x - ex, dy = n.y - ey;
              if (dx * dx + dy * dy >= (minD + 8) * (minD + 8)) continue;
              pa[pc] = i;
              pb[pc] = n.ringIdx;
              pMinD[pc] = minD;
              pMinD2[pc] = minD * minD;
              const me = e.bodyRadiusPx * e.bodyRadiusPx + 1;
              const mn = n.bodyRadiusPx * n.bodyRadiusPx + 1;
              let shareE = mn / (me + mn);
              // K523: Angriffs-Token (vorn am Halt) weichen der Trennung nicht
              // aus, sonst rutschen sie aus dem Kontaktfenster (DPM-Balance).
              if (hordeSep) {
                if (e.hordeToken && !n.hordeToken) shareE = 0;
                else if (!e.hordeToken && n.hordeToken) shareE = 1;
              }
              pShareE[pc] = shareE;
              pc++;
              if (pc >= MAX_PAIRS) break;
            }
          }
        }
      } else {
        hash.queryCircle(ex, ey, queryR, scratch);
        for (let k = 0; k < scratch.length; k++) {
          const n = scratch[k];
          if (n === e) continue;
          if (n.uid < e.uid) continue;
          const minD = (e.bodyRadiusPx + n.bodyRadiusPx) * sepFactor;
          const dx = n.x - ex, dy = n.y - ey;
          if (dx * dx + dy * dy >= (minD + 8) * (minD + 8)) continue;
          pa[pc] = i;
          pb[pc] = n.ringIdx;
          pMinD[pc] = minD;
          pMinD2[pc] = minD * minD;
          const me = e.bodyRadiusPx * e.bodyRadiusPx + 1;
          const mn = n.bodyRadiusPx * n.bodyRadiusPx + 1;
          let shareE = mn / (me + mn);
          if (hordeSep) {
            if (e.hordeToken && !n.hordeToken) shareE = 0;
            else if (!e.hordeToken && n.hordeToken) shareE = 1;
          }
          pShareE[pc] = shareE;
          pc++;
          if (pc >= MAX_PAIRS) break;
        }
      }
    }
    const rm = this.ringMoved;
    for (let i = 0; i < list.length; i++) rm[i] = -1;
    const playerX = this.px, playerY = this.py;
    for (let iter = 0; iter < 16; iter++) {
      let anyMoved = false;
      for (let p = 0; p < pc; p++) {
        const ia = pa[p], ib = pb[p];
        // K469: Paar nur pruefen, wenn einer der beiden seit dem letzten
        // Pruef-Durchlauf bewegt wurde (bitgleich: sonst ist der Abstand
        // unveraendert und war bereits getrennt).
        if (iter > 0 && rm[ia] < iter - 1 && rm[ib] < iter - 1) continue;
        const dx = rx[ib] - rx[ia], dy = ry[ib] - ry[ia];
        const d2 = dx * dx + dy * dy;
        if (d2 >= pMinD2[p]) continue;
        anyMoved = true;
        rm[ia] = iter;
        rm[ib] = iter;
        const e = list[ia], n = list[ib];
        const minD = pMinD[p];
        let ux: number, uy: number, d: number;
        if (d2 > 1e-8) {
          d = Math.sqrt(d2);
          ux = dx / d;
          uy = dy / d;
        } else {
          const a = Math.min(e.uid, n.uid) * 2.399963;
          ux = Math.cos(a);
          uy = Math.sin(a);
          d = 0;
        }
        const deficit = minD - d;
        const corr = Math.min(deficit * 0.95, 8.0);
        const shareE = pShareE[p];
        const shareN = 1 - shareE;
        let ex = clampWorld(rx[ia] - ux * corr * shareE);
        let ey = clampWorld(ry[ia] - uy * corr * shareE);
        let nx = clampWorld(rx[ib] + ux * corr * shareN);
        let ny = clampWorld(ry[ib] + uy * corr * shareN);
        // Trennung darf keinen Koerper in Miras Haltabstand druecken.
        const eqx = ex - playerX, eqy = ey - playerY;
        const eq2 = eqx * eqx + eqy * eqy;
        if (eq2 < e.haltPx * e.haltPx * 1.000001) {
          const eqd = Math.hypot(eqx, eqy);
          if (eqd < e.haltPx) {
            let qx: number, qy: number;
            if (eqd > 1e-4) { qx = eqx / eqd; qy = eqy / eqd; }
            else { const a = e.uid * 2.399963; qx = Math.cos(a); qy = Math.sin(a); }
            ex = clampWorld(playerX + qx * e.haltPx);
            ey = clampWorld(playerY + qy * e.haltPx);
          }
        }
        const nqx = nx - playerX, nqy = ny - playerY;
        const nq2 = nqx * nqx + nqy * nqy;
        if (nq2 < n.haltPx * n.haltPx * 1.000001) {
          const nqd = Math.hypot(nqx, nqy);
          if (nqd < n.haltPx) {
            let qx: number, qy: number;
            if (nqd > 1e-4) { qx = nqx / nqd; qy = nqy / nqd; }
            else { const a = n.uid * 2.399963; qx = Math.cos(a); qy = Math.sin(a); }
            nx = clampWorld(playerX + qx * n.haltPx);
            ny = clampWorld(playerY + qy * n.haltPx);
          }
        }
        rx[ia] = ex; ry[ia] = ey;
        rx[ib] = nx; ry[ib] = ny;
      }
      if (!anyMoved) break;
    }
    // Positionen zurueck in die Entities (nur lebende).
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.alive) { e.x = rx[i]; e.y = ry[i]; }
    }
    // Nach der Trennung: kein Koerper im Haltabstand Miras (weich, max 2 m/s).
    const maxPush = PUSH_MAX_SPEED_MPS * 32 * SIM_TICK_STEP;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      const fromX = e.sepX, fromY = e.sepY;
      const pdx = e.x - this.px, pdy = e.y - this.py;
      const pd2 = pdx * pdx + pdy * pdy;
      if (pd2 < e.haltPx * e.haltPx * 1.000001) {
        const pd = Math.hypot(pdx, pdy);
        if (pd < e.haltPx) {
          let ux: number, uy: number;
          if (pd > 1e-4) { ux = pdx / pd; uy = pdy / pd; }
          else { const a = e.uid * 2.399963; ux = Math.cos(a); uy = Math.sin(a); }
          const push = Math.min(e.haltPx - pd, maxPush);
          e.x = clampWorld(e.x + ux * push);
          e.y = clampWorld(e.y + uy * push);
        }
      }
      // K340/K341: Trennung darf keinen Koerper in Friedhof-Hindernisse schieben.
      // K371: dabei nur den Anteil in das Hindernis streichen, entlang der
      // Kante gleiten statt zurueckspringen.
      if (this.ortRuntime) {
        const rr = this.ortResolveScratch;
        this.ortRuntime.slideEnemyStepInto(fromX, fromY, e.x, e.y, e.radius, e.ignoreOrt, rr);
        e.x = rr.x;
        e.y = rr.y;
      }
      this.soa.x[i] = e.x;
      this.soa.y[i] = e.y;
    }
    this.ringSpawnDirty = false;
  }

  /**
   * K315: laufende Angriffe aus dem Spielablauf speisen.
   * - Nahkampf: Angriff startet, sobald Gegner in Reichweite + Ausholzeit ist
   *   (Schlagpunkt trifft den Kontaktschaden); bleibt er dran, Takt = Schaden.
   * - Telegraph (e.telegraph): Ausholen beginnt mit der Ankuendigung.
   */
  private updateEnemyAngriffe(t: number): void {
    const px = this.px, py = this.py;
    const hordeOn = this.horde && this.fullGame && this.combatMode === "player";
    if (hordeOn) {
      // K469: Horden-Pfad mit eigenem schnellen Durchlauf. Vorher lief je
      // Gegner und Tick angriffMitteS/Streuung/hypot/atan2, obwohl Token-
      // Traeger und Wartende fast nichts davon brauchen. Verhalten bitgleich.
      let activeTokens = 0;
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        if (!e.hordeToken) continue;
        const started = e.atkStart > ANGRIFF_KEIN * 0.5;
        const finished = started && t >= e.atkStart + e.atkDur + 0.02;
        const timeout = t - e.hordeTokenAt > 4;
        if (!e.alive || finished || timeout) {
          e.hordeToken = false;
          e.hordeRetryAt = t + hordeRetry(e.uid, ++e.hordeAsks);
          continue;
        }
        activeTokens++;
      }
      this.hordeTokenCount = activeTokens;
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        if (!e.alive) continue;
        const tele = e.telegraph > 0 ? 1 : 0;
        if (tele && e.wasTelegraph === 0 && e.emergeTimer <= 0) {
          const arch = ENEMY_LIST[e.defIndex].archetype;
          if (arch === "charger" || arch === "exploder") {
            const dx = px - e.x, dy = py - e.y;
            const distPx = Math.hypot(dx, dy);
            const ziel = distPx > 1e-4 ? Math.atan2(dx, dy) : 0;
            if (arch === "charger") {
              this.setzeGegnerAngriff(e, t, ANGRIFF_ART.TELEGRAPH, ziel);
              e.atkNextStart = -1;
            } else {
              const fuse = e.ai ? e.ai.fuse : 0;
              this.setzeGegnerAngriff(e, t + Math.max(0, fuse) - e.atkMitte + e.atkOff, ANGRIFF_ART.EXPLODE, ziel);
              e.atkNextStart = -1;
            }
          }
        }
        e.wasTelegraph = tele;
        if (e.emergeTimer > 0) continue;
        const started = e.atkStart > ANGRIFF_KEIN * 0.5 && t >= e.atkStart;
        const aktiv = started && (t - e.atkStart) < e.atkDur;
        // K430: Nur Token-Inhaber duerfen zuschlagen; hoechstens 5 zugleich,
        // Starts 0,15..0,283 s versetzt. Andere fragen nach 1..2 s wieder.
        if (e.hordeToken) {
          // K430 R1: Starts (Clip-Beginn) selbst liegen >= 0,15 s auseinander,
          // auch wenn die Windups der Arten verschieden lang sind.
          // K430 R2: Clip beginnt jetzt (t), nicht rueckdatiert auf die
          // Schlagmitte (t-mitte): das Ausholen ist sichtbar (windup*dur
          // >= 0,148 s), Kontakt erst im Schlagfenster (K315 Vorlauf >= 0,12 s).
          if (!aktiv) {
            const dx = px - e.x, dy = py - e.y;
            const distPx = Math.hypot(dx, dy);
            if (distPx / 32 <= e.haltPx / 32 + 0.85) {
              const start = t;
              if (start >= this.hordeNextStart) {
                const ziel = distPx > 1e-4 ? Math.atan2(dx, dy) : 0;
                this.setzeGegnerAngriff(e, start, ANGRIFF_ART.KONTAKT, ziel);
                this.hordeNextStart = start + hordeStagger(e.uid, e.hordeAsks);
                this.hordeStats.grants++;
              }
            }
          }
          continue;
        }
        if (!aktiv && t >= e.hordeRetryAt) {
          const dx = px - e.x, dy = py - e.y;
          const dist = Math.hypot(dx, dy) / 32;
          const askRadius = e.hordeSlot >= 0 ? 1.8 : 2.8;
          if (dist <= askRadius) {
            if (this.hordeTokenCount < HORDE_MAX_ATTACKERS) {
              e.hordeToken = true;
              e.hordeTokenAt = t;
              e.atkStart = ANGRIFF_KEIN;
              e.atkArt = 0;
              e.atkNextStart = -1;
              this.hordeTokenCount++;
            } else {
              e.hordeRetryAt = t + hordeRetry(e.uid, ++e.hordeAsks);
              this.hordeStats.denials++;
            }
          }
        }
      }
      if (this.hordeTokenCount > this.hordeStats.maxActive) {
        this.hordeStats.maxActive = this.hordeTokenCount;
      }
      return;
    }
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (!e.alive) continue;
      const id = ENEMY_LIST[e.defIndex].id;
      const dur = e.atkDur;
      const mitte = e.atkMitte;
      const off = e.atkOff;
      const dx = px - e.x, dy = py - e.y;
      const distPx = Math.hypot(dx, dy);
      const ziel = distPx > 1e-4 ? Math.atan2(dx, dy) : 0;
      const haltM = e.haltPx / 32;
      const dist = distPx / 32;
      // K341: "steht am Haltabstand" (erste Reihe, Toleranz um den Haltabstand).
      const atHalt = e.ringRow === 0 && dist <= haltM + 0.35 && dist >= haltM - 0.25;
      // Telegraph-Ankuendigung: Ausholen beginnt mit dem Telegraph.
      const tele = e.telegraph > 0 ? 1 : 0;
      if (tele && e.wasTelegraph === 0 && e.emergeTimer <= 0) {
        const arch = ENEMY_LIST[e.defIndex].archetype;
        if (arch === "charger") {
          this.setzeGegnerAngriff(e, t, ANGRIFF_ART.TELEGRAPH, ziel);
          e.atkNextStart = -1;
        } else if (arch === "exploder") {
          const fuse = e.ai ? e.ai.fuse : 0;
          this.setzeGegnerAngriff(e, t + Math.max(0, fuse) - mitte + off, ANGRIFF_ART.EXPLODE, ziel);
          e.atkNextStart = -1;
        }
      }
      e.wasTelegraph = tele;
      if (e.emergeTimer > 0) continue;
      if (istFlugOrbit(id)) {
        // K205/K206: Flugangriff aus dem Kreis: Ausholen 0,6 s, Sturz 0,4 s,
        // Treffer im Schlagfenster (1,0..1,08 s), danach Abdrehen.
        const flugAktiv = e.atkStart > ANGRIFF_KEIN * 0.5 && t >= e.atkStart && (t - e.atkStart) < dur;
        if (!flugAktiv) {
          if (e.atkNextStart < 0) e.atkNextStart = t + 0.8 + ((e.uid * 0.618) % 1) * 0.8;
          if (t >= e.atkNextStart && this.playerAlive) {
            this.setzeGegnerAngriff(e, t, ANGRIFF_ART.KONTAKT, ziel);
            e.atkNextStart = t + dur + 1.25 + ((e.uid * 0.37) % 1) * 0.6;
          }
        }
        continue;
      }
      const aktiv = e.atkStart > ANGRIFF_KEIN * 0.5 && t >= e.atkStart && (t - e.atkStart) < dur;
      // Geplanter Folgeschlag im Takt des Kontaktschadens.
      if (e.atkNextStart > 0) {
        if (t >= e.atkNextStart) {
          if (atHalt) {
            this.setzeGegnerAngriff(e, e.atkNextStart, ANGRIFF_ART.KONTAKT, ziel);
          }
          e.atkNextStart = -1;
        } else if (dist > haltM + 0.7) {
          e.atkNextStart = -1;
        }
      }
      if (aktiv) continue;
      if (e.atkStart > t && e.atkArt !== ANGRIFF_ART.KONTAKT) continue;
      // Nahkampf-Vorlauf: steht am Haltabstand -> Clip mit Schlagpunkt jetzt.
      if (e.atkNextStart <= 0 && atHalt) {
        this.setzeGegnerAngriff(e, t - mitte + off, ANGRIFF_ART.KONTAKT, ziel);
        continue;
      }
      // Annahme: Clip startet so, dass der Schlagpunkt beim Erreichen des
      // Haltabstands liegt (K341: gleicher Abstand wie die Bewegung).
      if (e.atkNextStart <= 0) {
        let speed = Math.hypot(e.vx, e.vy) / 32;
        if (!(speed > 0.01)) {
          const statusMul = e.freezeTimer > 0 ? 0 : e.slowTimer > 0 ? 1 - e.slowFactor : 1;
          const defT = ENEMY_LIST[e.defIndex];
          const terrain = this.ortRuntime && !enemyIgnoresOrt(defT)
            ? this.ortRuntime.terrainFactorAtPx(e.x, e.y, "enemy")
            : 1;
          speed = (e.speed * (e.aiSpeedMul || 1) * statusMul * terrain) / 32;
        }
        if (speed > 0.01) {
          // Anlauf endet am Rand der Haltabstands-Toleranz (dort loest der
          // Schlag aus), damit der Clip-Vorlauf sichtbar vor dem Treffer liegt.
          const ttc = Math.max(0, (dist - (haltM + 0.35)) / speed);
          // 0,15 s frueher ansetzen: sichtbarer Vorlauf vor dem Schlag.
          const start = t + ttc - mitte + off - 0.30;
          if (start <= t) {
            this.setzeGegnerAngriff(e, start, ANGRIFF_ART.KONTAKT, ziel);
          }
        }
      }
    }
  }

  /** Fuehrt eine Archetyp-Aktion der reinen KI aus (fullGame). */
  private applyEnemyAiAction(e: BindEnemy, action: AiAction): void {
    const t = this.tick.value * SIM_TICK_STEP;
    const id = ENEMY_LIST[e.defIndex].id;
    const mitte = angriffMitteS(id);
    const off = angriffStreuung(e.uid, id);
    const ziel = Math.atan2(this.px - e.x, this.py - e.y);
    switch (action.type) {
      case "windup":
      case "charge":
        e.telegraph = Math.max(e.telegraph, 0.2);
        if (action.type === "windup") {
          // K315: Telegraph startet das Ausholen.
          this.setzeGegnerAngriff(e, t, ANGRIFF_ART.TELEGRAPH, ziel);
          e.atkNextStart = -1;
        }
        break;
      case "shoot": {
        // K314: sichtbarer Ursprung an Mund/Hand/Auge; die Sim-Kollision
        // bleibt unveraendert an e.x/e.y (Balance nicht anfassen).
        const origin = enemyShotForEnemy(ENEMY_LIST[e.defIndex]);
        const o = enemyShotOriginPx(origin, e.x, e.y, action.vx, action.vy);
        // K315: Schuss faellt auf das Loslass-Bild des Clips.
        this.setzeGegnerAngriff(e, t - mitte + off, ANGRIFF_ART.SCHUSS,
          action.vx * action.vx + action.vy * action.vy > 1e-8 ? Math.atan2(action.vx, action.vy) : ziel);
        e.atkNextStart = -1;
        this.meldeAngriff(id, ANGRIFF_ART.SCHUSS, t, "shot");
        this.spawnEnemyShot(e.x, e.y, action.vx, action.vy, 6, e.damage, 2.6,
          origin.kind, origin.heightM, o.x - e.x, o.y - e.y, e.defIndex);
        break;
      }
      case "summon": {
        // K315: Beschwoerung ist ebenfalls ein Angriff (Beschwoerungs-Clip).
        this.setzeGegnerAngriff(e, t - mitte + off, ANGRIFF_ART.SUMMON, ziel);
        e.atkNextStart = -1;
        this.meldeAngriff(id, ANGRIFF_ART.SUMMON, t, "summon");
        const cap = maxActiveEnemies(this.tick.value * SIM_TICK_STEP, GAME_WIDTH, GAME_HEIGHT);
        for (let i = 0; i < action.count; i++) {
          if (this.entities.length >= cap) break;
          const a = this.aiRng.next() * Math.PI * 2;
          const r = 30 + this.aiRng.next() * 40;
          this.spawnAt(action.minion, e.x + Math.cos(a) * r, e.y + Math.sin(a) * r);
        }
        break;
      }
      case "blink": {
        const ignore = this.ortRuntime ? enemyIgnoresOrt(ENEMY_LIST[e.defIndex]) : false;
        const r = this.ortRuntime
          ? this.ortRuntime.resolvePx(action.x, action.y, e.radius, ignore, false)
          : { x: clampWorld(action.x), y: clampWorld(action.y) };
        e.x = r.x;
        e.y = r.y;
        break;
      }
      case "explode": {
        this.setzeGegnerAngriff(e, t - mitte + off, ANGRIFF_ART.EXPLODE, ziel);
        e.atkNextStart = -1;
        const dx = this.px - e.x;
        const dy = this.py - e.y;
        if (dx * dx + dy * dy <= action.radius * action.radius) {
          const serial = this.hurtSerial;
          this.hurtPlayer(e.damage, e.x, e.y, "explode");
          if (this.hurtSerial > serial) {
            this.meldeAngriff(id, ANGRIFF_ART.EXPLODE, t, "explode");
          }
        }
        if (e.alive) {
          e.hp = 0;
          e.alive = false;
          e.deathKind = 1;
        }
        break;
      }
    }
  }

  private spawnEnemyShot(
    x: number, y: number, vx: number, vy: number, radius: number, damage: number, life: number,
    kind: EnemyShotKind = "spit", heightM = 0.7, offX = 0, offZ = 0, owner = -1,
  ): void {
    if (this.enemyShots.length >= 256) {
      const old = this.enemyShots.find((s) => !s.active);
      if (!old) return;
      old.x = x; old.y = y; old.vx = vx; old.vy = vy; old.radius = radius;
      old.damage = damage; old.life = life; old.active = true;
      old.kind = kind; old.heightM = heightM; old.age = 0; old.offX = offX; old.offZ = offZ;
      old.owner = owner;
      return;
    }
    this.enemyShots.push({
      x, y, vx, vy, radius, damage, life, active: true, kind, heightM, age: 0, offX, offZ, owner,
    });
  }

  private pushEnemyShotImpact(x: number, y: number, kind: EnemyShotKind, hitPlayer: boolean): void {
    if (this.enemyShotImpacts.length >= 128) this.enemyShotImpacts.shift();
    this.enemyShotImpacts.push({
      x: pxToM(x), y: pxToM(y), kind, hitPlayer, tick: this.tick.value,
    });
  }

  private spawnHazard(
    x: number, y: number, radius: number, damage: number,
    timer: number, linger = 0, tickInterval = 0.5, ownerBoss = -1,
  ): void {
    if (this.hazards.length >= 128) {
      const old = this.hazards.find((h) => !h.active);
      if (!old) return;
      old.x = x; old.y = y; old.radius = radius; old.damage = damage;
      old.timer = timer; old.timer0 = timer; old.linger = linger; old.tickTimer = 0;
      old.tickInterval = tickInterval; old.active = true; old.ownerBoss = ownerBoss;
      return;
    }
    this.hazards.push({
      x, y, radius, damage, timer, timer0: timer, linger, tickTimer: 0, tickInterval, active: true, ownerBoss,
    });
  }

  /** Phoenix-Explosion (fullGame): Flaechenschaden + Brandflaeche. */
  private phoenixExplode(x: number, y: number, damage: number): void {
    const radius = 34 * AREA_RANGE_MUL;
    for (const e of this.entities) {
      if (!e.alive || e.hp <= 0) continue;
      const rr = radius + Math.max(e.radius, e.bodyRadiusPx);
      if ((e.x - x) ** 2 + (e.y - y) ** 2 > rr * rr) continue;
      const d = damageFor(damage, false, 0, this.combatRng.next());
      e.hp -= d.finalDamage;
      this.addDamage("phoenix", d.finalDamage);
      if (e.hp <= 0) { e.alive = false; e.deathKind = 1; }
      else this.emitHit(e, d.finalDamage, "ember");
    }
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || !b.alive || b.hp <= 0) continue;
      if (this.bossUnverwundbar(i, b)) continue;
      const rr = radius + Math.max(BOSS_HIT_RADIUS_PX, enemyBodyRadiusPx(BOSSES[i].id));
      if ((b.x - x) ** 2 + (b.y - y) ** 2 > rr * rr) continue;
      const d = damageFor(damage, true, b.age, this.combatRng.next());
      b.hp -= d.finalDamage;
      this.addDamage("phoenix", d.finalDamage);
      if (b.hp <= 0) { b.hp = 0; b.alive = false; }
    }
    const burnDamage = Math.max(1, Math.round(damage * 0.35));
    // Brandflaechen stapeln sich nicht: gleiche Stelle frischt die bestehende
    // Flaeche auf (max. 12 Flaechen, sonst aelteste ersetzen).
    let refreshed = false;
    for (let i = 0; i < this.burnAreas.length; i++) {
      const b = this.burnAreas[i];
      if ((b.x - x) ** 2 + (b.y - y) ** 2 <= 28 * AREA_RANGE_MUL * 28 * AREA_RANGE_MUL) {
        b.timer = 3.2;
        b.damage = Math.max(b.damage, burnDamage);
        refreshed = true;
        break;
      }
    }
    if (!refreshed) {
      if (this.burnAreas.length >= 12) this.burnAreas.shift();
      this.burnAreas.push({ x, y, radius, damage: burnDamage, timer: 3.2, tickTimer: 0 });
    }
  }

  /** Sichtbare Boss-Telegramme/Hazards fuer den Renderer (Meter).
   *  K448: Die 3 Auftritts-Bosse zeigen ihre Trefferflaeche als dunklen
   *  Bodenriss (bossView.hazards/BossBodenZeichen), NICHT als hellen DOM-Kreis. */
  hazardView(): { x: number; z: number; radius: number; timer: number; linger: number }[] {
    const out: { x: number; z: number; radius: number; timer: number; linger: number }[] = [];
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      if (!h.active) continue;
      if (h.ownerBoss >= 0 && bossHatAuftritt(h.ownerBoss)) continue;
      out.push({
        x: pxToM(h.x), z: pxToM(h.y), radius: pxToM(h.radius),
        timer: h.timer, linger: h.linger,
      });
    }
    return out;
  }

  /** Vollstaendiger M2-Systemschritt nach Bewegung/Boss-Bewegung. */
  private stepFullGameSystems(dt: number, elapsed: number): void {
    if (this.playerInvuln > 0) this.playerInvuln = Math.max(0, this.playerInvuln - dt);
    // K485: Nach ueberlebtem Boss 2 (2 besiegte Bosse) laeuft der Regen nur
    // noch unter halber Max-HP; darueber traegt die Boss-3-Phase der Horden-
    // Druck statt Vollheilung. Keine Seed-/Build-Ausnahme.
    if (this.playerAlive && this.playerHp > 0 && this.playerHp < this.playerMaxHp && this.playerRegen > 0
      && (this.bossesDefeatedCount < 2 || this.playerHp < this.playerMaxHp * 0.5)) {
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + this.playerRegen * dt);
    }

    // Heil-Essen: Sog + Aufsammeln (heilt 22 % Max-HP). Der schwache Bot
    // ignoriert Heil-Essen (steht nur herum); guter Bot/Mensch sammeln es.
    if (this.healPickups.length > 0) {
      // Heil-Essen: guter Bot und ein Spieler MIT Bewegungseingabe saugen es
      // an (Laufen lernen, Beute einsammeln); ein stehender Spieler ohne
      // Eingabe bekommt keinen Sog (ziellos stirbt 2-5 min), schwacher Bot
      // ignoriert es ganz. Direktes Drauftreten (dist<18) heilt immer ausser
      // beim schwachen Bot.
      const movingInput = this.botMode === "good"
        || (this.manualTakeover && (this.inputX !== 0 || this.inputZ !== 0));
      const allowHealMagnet = this.botMode !== "weak" && movingInput;
      // Auch direktes Drauftreten heilt nur, wer sich bewegt (oder guter Bot);
      // ein AFK-Spieler ohne Eingabe sammelt kein Heil-Essen.
      const allowHeal = this.botMode !== "weak" && movingInput;
      const magnet = allowHealMagnet ? this.pickupRadiusPx * 2.4 : 0;
      const step = magnet > 0 ? (magnet / 0.35) * dt : 0;
      for (let i = this.healPickups.length - 1; i >= 0; i--) {
        const h = this.healPickups[i];
        h.age += dt;
        let dx = this.px - h.x;
        let dy = this.py - h.y;
        let dist = Math.hypot(dx, dy);
        if (allowHealMagnet && dist > 0 && dist <= magnet) {
          const move = Math.min(dist, step);
          h.x += (dx / dist) * move;
          h.y += (dy / dist) * move;
          dx = this.px - h.x;
          dy = this.py - h.y;
          dist = Math.hypot(dx, dy);
        }
        if (allowHeal && dist < 18) {
          this.healPlayer(this.playerMaxHp * 0.22);
          this.healPickups.splice(i, 1);
        } else if (h.age > 45) {
          this.healPickups.splice(i, 1);
        }
      }
    }

    // Gegner-Projektile
    for (let i = 0; i < this.enemyShots.length; i++) {
      const s = this.enemyShots[i];
      if (!s.active) continue;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0 || s.x < 10 || s.y < 10 || s.x > WORLD_SIZE - 10 || s.y > WORLD_SIZE - 10) {
        this.pushEnemyShotImpact(s.x, s.y, s.kind, false);
        s.active = false;
        continue;
      }
      if (this.ortRuntime && this.ortRuntime.blocksProjectileAtPx(s.x, s.y)) {
        this.pushEnemyShotImpact(s.x, s.y, s.kind, false);
        s.active = false;
        continue;
      }
      s.age += dt;
      if (this.playerAlive) {
        const dx = s.x - this.px;
        const dy = s.y - this.py;
        const rr = s.radius + 6;
        if (dx * dx + dy * dy <= rr * rr) {
          this.pushEnemyShotImpact(s.x, s.y, s.kind, true);
          this.hurtPlayer(s.damage, s.x, s.y, "enemy_shot");
          s.active = false;
        }
      }
    }

    // Boss-Angriffe (Telegraph -> Einschlag)
    if (this.combatActive && this.playerAlive) this.stepBossAttacks(dt);

    // Hazards (Telegraph + Giftpfuetzen-Linger)
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      if (!h.active) continue;
      if (h.timer > 0) {
        h.timer -= dt;
        if (h.timer > 0) continue;
        if (this.playerAlive) {
          const dx = h.x - this.px;
          const dy = h.y - this.py;
          const rr = h.radius + 6;
          if (dx * dx + dy * dy <= rr * rr) {
            const serial = this.hurtSerial;
            this.hurtPlayer(h.damage, h.x, h.y, "hazard");
            if (this.hurtSerial > serial && h.ownerBoss >= 0) {
              const b = this.bossState[h.ownerBoss];
              const id = BOSSES[h.ownerBoss].id;
              if (b) this.ausrichtenBoss(b, h.ownerBoss, id, ANGRIFF_ART.BOSS, Math.atan2(h.x - b.x, h.y - b.y), elapsed);
              this.meldeAngriff(id, ANGRIFF_ART.BOSS, elapsed, "boss_hazard");
            }
          }
        }
        if (h.linger <= 0) { h.active = false; continue; }
        h.tickTimer = 0;
      }
      if (h.linger > 0) {
        h.linger -= dt;
        h.tickTimer -= dt;
        if (h.tickTimer <= 0) {
          h.tickTimer = Math.max(0.1, h.tickInterval);
          if (this.playerAlive) {
            const dx = h.x - this.px;
            const dy = h.y - this.py;
            const rr = h.radius + 6;
            if (dx * dx + dy * dy <= rr * rr) this.hurtPlayer(h.damage, h.x, h.y, "hazard");
          }
        }
        if (h.linger <= 0) h.active = false;
      }
    }

    const hordeContact = this.horde && this.fullGame && this.combatMode === "player";
    if (hordeContact) {
      // K430: Kontaktschaden nur fuer Token-Inhaber im Schlagfenster des Clips.
      if (this.playerAlive && this.playerInvuln <= 0) {
        for (let i = 0; i < this.entities.length; i++) {
          const e = this.entities[i];
          if (!e.alive || e.emergeTimer > 0) continue;
          const hid = ENEMY_LIST[e.defIndex].id;
          const isFlug = istFlugOrbit(hid);
          if (!e.hordeToken && !isFlug) continue;
          const hdur = Math.max(0.05, angriffDauer(hid));
          const hwin = angriffFenster(hid);
          if (!(e.atkStart > ANGRIFF_KEIN * 0.5
            && elapsed >= e.atkStart + hwin.von * hdur
            && elapsed <= e.atkStart + hwin.bis * hdur)) continue;
          const dx = e.x - this.px;
          const dy = e.y - this.py;
          // K341+K460+K205/K206+K485: Kontakt am Haltabstand (K341: nicht zu nah,
          // K460: Vorhalt 0,40 m; Flieger-Sturz 0,55 m; nach Boss 2 0,85 m).
          const rr = e.haltPx + (this.bossesDefeatedCount >= 2 ? 0.85 : (isFlug ? 0.55 : 0.40)) * 32;
          const hdist = Math.hypot(dx, dy);
          if (hdist <= rr && hdist >= e.haltPx - 0.25 * 32) {
            const serial = this.hurtSerial;
            this.hurtPlayer(e.damage, e.x, e.y, "contact");
            if (this.hurtSerial > serial) {
              const id = ENEMY_LIST[e.defIndex].id;
              const ziel = Math.atan2(this.px - e.x, this.py - e.y);
              this.ausrichtenGegner(e, id, ANGRIFF_ART.KONTAKT, ziel, elapsed);
              e.atkNextStart = isFlug
                ? e.atkStart + hdur + 1.25 + ((e.uid * 0.37) % 1) * 0.6
                : -1;
              this.meldeAngriff(id, ANGRIFF_ART.KONTAKT, elapsed, "contact");
            }
            break;
          }
        }
      }
    } else if (this.playerAlive && this.playerInvuln <= 0 && elapsed >= this.contactNextAt) {
      // K341: Angriffstreffer nur am Haltabstand (erste Reihe) im Schlagfenster.
      const tolOut = 0.35 * 32;
      const tolIn = 0.25 * 32;
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        if (!e.alive || e.emergeTimer > 0) continue;
        const fid = ENEMY_LIST[e.defIndex].id;
        const isFlug = istFlugOrbit(fid);
        if (e.ringRow !== 0 && !isFlug) continue;
        const dx = e.x - this.px;
        const dy = e.y - this.py;
        const dist = Math.hypot(dx, dy);
        if (dist > e.haltPx + tolOut || (!isFlug && dist < e.haltPx - tolIn)) continue;
        const id = fid;
        const ziel = Math.atan2(this.px - e.x, this.py - e.y);
        if (!this.gegnerImFenster(e, id, elapsed)) {
          this.ausrichtenGegner(e, id, ANGRIFF_ART.KONTAKT, ziel, elapsed);
        }
        const serial = this.hurtSerial;
        this.hurtPlayer(e.damage, e.x, e.y, "contact");
        if (this.hurtSerial > serial) {
          const start = e.atkStart;
          const mitte = angriffMitteS(id);
          const off = angriffStreuung(e.uid, id);
          e.atkNextStart = isFlug
            ? start + Math.max(0.05, angriffDauer(id)) + 1.25 + ((e.uid * 0.37) % 1) * 0.6
            : Math.max(start + 0.05, elapsed + PLAYER_INVULN - mitte + off);
          this.contactNextAt = elapsed + CONTACT_HIT_INTERVAL_S;
          this.meldeAngriff(id, ANGRIFF_ART.KONTAKT, elapsed, "contact");
        }
        break;
      }
    }
    if (this.playerAlive && this.playerInvuln <= 0) {
      const tolOut = 0.35 * 32;
      const tolIn = 0.25 * 32;
      for (let i = 0; i < BOSS_COUNT; i++) {
        const b = this.bossState[i];
        if (!b || !b.alive || (b.emergeTimer ?? 0) > 0) continue;
        const dx = b.x - this.px;
        const dy = b.y - this.py;
        const dist = Math.hypot(dx, dy);
        const haltPx = enemyHaltDistancePx(BOSSES[i].id);
        if (dist > haltPx + tolOut || dist < haltPx - tolIn) continue;
        const serial = this.hurtSerial;
        this.hurtPlayer(Math.max(1, Math.round(BOSSES[i].touchDamage * 0.35)), b.x, b.y, "boss_contact");
        if (this.hurtSerial > serial) {
          const id = BOSSES[i].id;
          this.ausrichtenBoss(b, i, id, ANGRIFF_ART.KONTAKT, Math.atan2(this.px - b.x, this.py - b.y), elapsed);
          this.meldeAngriff(id, ANGRIFF_ART.KONTAKT, elapsed, "boss_contact");
        }
        break;
      }
    }
  }

  /**
   * K316: Todesschritt. Spielzeit/Wertung stehen fest (elapsedSeconds-
   * Snapshot), Gegner und Bosse laufen in 0,4 s aus und bleiben dann stehen;
   * Animationszeit (tick/animTime) laeuft weiter, damit Held-Clip und
   * Laternen-Erloeschen sichtbar abspielen.
   */
  private stepDeathHold(alphaOverride?: number): void {
    const dt = SIM_TICK_STEP;
    this.deathHoldAge += dt;
    const k = Math.max(0, 1 - this.deathHoldAge / 0.4);
    const ease = k * k;
    const soa = this.soa;
    soa.count = this.entities.length;
    // K341: Nach Miras Tod treten die Gegner einen Schritt (0,5 m) zurueck;
    // wer naeher als sein Haltabstand steht, wird bis dahin ganz herausgeschoben.
    const stepBackPx = 0.5 * 32;
    const frac = Math.min(1, dt / 0.4);
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (e.alive) {
        if (e.emergeTimer > 0) e.emergeTimer = Math.max(0, e.emergeTimer - dt);
        const dx = e.x - this.px, dy = e.y - this.py;
        const dist = Math.hypot(dx, dy);
        let ux: number, uy: number;
        if (dist > 1e-4) { ux = dx / dist; uy = dy / dist; }
        else { const a = e.uid * 2.399963; ux = Math.cos(a); uy = Math.sin(a); }
        const targetDist = Math.max(e.haltPx, dist + stepBackPx);
        const moveOut = (targetDist - dist) * frac;
        e.x = clampWorld(e.x + ux * moveOut);
        e.y = clampWorld(e.y + uy * moveOut);
        const fdx = this.px - e.x, fdy = this.py - e.y;
        const fl = Math.hypot(fdx, fdy) || 1;
        e.dirX = fdx / fl;
        e.dirY = fdy / fl;
        e.vx = 0;
        e.vy = 0;
        if (e.hitTimer > 0) e.hitTimer = Math.max(0, e.hitTimer - FIGURE_HIT_DECAY * dt);
      }
      soa.refreshFrom(i, e, e.defIndex);
    }
    this.resolveRingSeparation();
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || !b.alive || (b.emergeTimer ?? 0) > 0) continue;
      const dx = b.x - this.px, dy = b.y - this.py;
      const dist = Math.hypot(dx, dy);
      let ux: number, uy: number;
      if (dist > 1e-4) { ux = dx / dist; uy = dy / dist; }
      else { ux = Math.cos(i * 2.399963); uy = Math.sin(i * 2.399963); }
      const haltPx = enemyHaltDistancePx(BOSSES[i].id);
      const targetDist = Math.max(haltPx, dist + stepBackPx);
      const moveOut = (targetDist - dist) * frac;
      b.x = clampWorld(b.x + ux * moveOut);
      b.y = clampWorld(b.y + uy * moveOut);
    }
    this.view.playerDirX = 0;
    this.view.playerDirZ = 0;
    this.simView.beginFrame(
      this.tick.value,
      alphaOverride ?? this.clock.alpha,
      this.px - GAME_WIDTH / 2,
      this.py - GAME_HEIGHT / 2,
      GAME_WIDTH,
      GAME_HEIGHT,
    );
    this.mirrorRenderView();
    this.mirrorBosses();
  }

  private stepBossAttacks(dt: number): void {
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || !b.alive) continue;
      if ((b.emergeTimer ?? 0) > 0) continue;
      const def = BOSSES[i];
      if (i === 5) b.phase = bossPhase(b.hp / Math.max(1, b.maxHp));
      for (let p = b.pending.length - 1; p >= 0; p--) {
        const pend = b.pending[p];
        pend.timer -= dt;
        if (pend.timer <= 0) {
          b.pending.splice(p, 1);
          this.executeBossAttack(i, b, pend.attack, pend.x, pend.y);
        }
      }
      b.timer -= dt;
      if (b.timer <= 0) {
        const attack = nextBossAttack(i, b.phase, b.attackCounter++);
        b.timer = attack.interval;
        let tx = this.px;
        let ty = this.py;
        if (attack.kind === "stomp" || attack.kind === "scythe_sweep" || attack.kind === "thorn_ring") {
          tx = b.x; ty = b.y;
        }
        this.launchBossAttack(i, b, attack, tx, ty);
      }
    }
  }

  /**
   * Startet einen Boss-Angriff: Flaechenangriffe legen sofort sichtbare
   * Telegraph-Hazards (timer = telegraph) an; Beschwoerungen/Projektile/
   * Teleport laufen ueber pending und loesen nach der Vorwarnzeit aus.
   */
  private launchBossAttack(
    index: number, b: BindBoss, attack: BossAttackDef, tx: number, ty: number,
  ): void {
    const dmg = bossAttackDamage(BOSSES[index].touchDamage, attack.damageMul);
    const auftritt = bossHatAuftritt(index);
    const windup = auftritt ? bossAusholS(index, attack.telegraph) : Math.max(0.35, attack.telegraph);
    const strike = auftritt ? BOSS_STRIKE_S : 0;
    const recover = auftritt ? BOSS_RECOVER_S : 0;
    const tele = windup;
    const t = this.tick.value * SIM_TICK_STEP;
    const id = BOSSES[index].id;
    const mitte = angriffMitteS(id);
    const off = angriffStreuung(1000 + index, id);
    // K315: Telegraph startet das Ausholen; Loslass-Bild faellt auf den Einschlag.
    // K448: fuer die 3 Auftritts-Bosse laeuft der Angriff ueber die klaren
    // Phasen Ausholen (windup) -> Schlag (strike) -> Erholung (recover).
    b.atkStart = auftritt ? t : t + tele - mitte + off;
    b.atkArt = ANGRIFF_ART.BOSS;
    b.atkZiel = Math.atan2(tx - b.x, ty - b.y);
    b.atkWindup = auftritt ? windup : 0;
    b.atkStrike = strike;
    b.atkRecover = recover;
    b.atkX = tx;
    b.atkY = ty;
    if (auftritt) {
      this.bossAttackLog.push({
        index, kind: attack.kind, windupS: windup, strikeS: strike, recoverS: recover, at: t,
      });
    }
    switch (attack.kind) {
      case "summon_ring":
      case "summon_wolves":
      case "bone_boomerang":
      case "teleport":
        b.pending.push({ timer: tele, attack, x: tx, y: ty });
        break;
      case "poison_puddles": {
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + this.aiRng.next() * 0.5;
          const r = 26 + this.aiRng.next() * 34;
          this.spawnHazard(tx + Math.cos(a) * r, ty + Math.sin(a) * r, attack.radius, dmg, tele, 2.4, 0.5, index);
        }
        break;
      }
      case "stone_rain": {
        for (let k = 0; k < 4; k++) {
          const a = this.aiRng.next() * Math.PI * 2;
          const r = 20 + this.aiRng.next() * 90;
          this.spawnHazard(tx + Math.cos(a) * r, ty + Math.sin(a) * r, attack.radius, dmg, tele, 0, 0.5, index);
        }
        break;
      }
      case "fire_cross": {
        const pts = [[80, 0], [-80, 0], [0, 80], [0, -80]];
        for (let k = 0; k < pts.length; k++) {
          this.spawnHazard(tx + pts[k][0], ty + pts[k][1], attack.radius, dmg, tele, 0, 0.5, index);
        }
        break;
      }
      case "thorn_ring": {
        const ringR = 96;
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          this.spawnHazard(tx + Math.cos(a) * ringR, ty + Math.sin(a) * ringR, attack.radius, dmg, tele, 0, 0.5, index);
        }
        break;
      }
      case "thorn_burst": {
        for (let k = 0; k < 5; k++) {
          const a = this.aiRng.next() * Math.PI * 2;
          const r = 10 + this.aiRng.next() * 60;
          this.spawnHazard(tx + Math.cos(a) * r, ty + Math.sin(a) * r, attack.radius, dmg, tele, 0, 0.5, index);
        }
        break;
      }
      case "jump_slam":
      case "scythe_sweep":
      case "stomp":
      default:
        this.spawnHazard(tx, ty, attack.radius, dmg, tele, 0, 0.5, index);
        break;
    }
  }

  private executeBossAttack(
    index: number, b: BindBoss, attack: BossAttackDef, tx: number, ty: number,
  ): void {
    const dmg = bossAttackDamage(BOSSES[index].touchDamage, attack.damageMul);
    const t = this.tick.value * SIM_TICK_STEP;
    const id = BOSSES[index].id;
    this.ausrichtenBoss(b, index, id, ANGRIFF_ART.BOSS, Math.atan2(tx - b.x, ty - b.y), t);
    if (attack.kind === "bone_boomerang") {
      this.meldeAngriff(id, ANGRIFF_ART.BOSS, t, "boss_shot");
    } else if (attack.kind === "summon_ring" || attack.kind === "summon_wolves") {
      this.meldeAngriff(id, ANGRIFF_ART.BOSS, t, "boss_summon");
    }
    switch (attack.kind) {
      case "summon_ring": {
        const cap = maxActiveEnemies(this.tick.value * SIM_TICK_STEP, GAME_WIDTH, GAME_HEIGHT);
        for (let k = 0; k < 6; k++) {
          if (this.entities.length >= cap) break;
          const a = (k / 6) * Math.PI * 2;
          this.spawnAt("skeleton", tx + Math.cos(a) * 96, ty + Math.sin(a) * 96);
        }
        break;
      }
      case "summon_wolves": {
        const cap = maxActiveEnemies(this.tick.value * SIM_TICK_STEP, GAME_WIDTH, GAME_HEIGHT);
        for (let k = 0; k < 3; k++) {
          if (this.entities.length >= cap) break;
          const a = (k / 3) * Math.PI * 2 + 0.4;
          this.spawnAt("wolf", b.x + Math.cos(a) * 70, b.y + Math.sin(a) * 70);
        }
        break;
      }
      case "bone_boomerang": {
        const base = Math.atan2(this.py - b.y, this.px - b.x);
        const origin = enemyShotForBoss(BOSSES[index].id);
        for (let k = -1; k <= 1; k++) {
          const a = base + k * 0.22;
          const speed = 150;
          const vx = Math.cos(a) * speed;
          const vy = Math.sin(a) * speed;
          const o = enemyShotOriginPx(origin, b.x, b.y, vx, vy);
          this.spawnEnemyShot(b.x, b.y, vx, vy, 7, dmg, 3.0,
            origin.kind, origin.heightM, o.x - b.x, o.y - b.y, -(index + 2));
        }
        break;
      }
      case "teleport": {
        const a = this.aiRng.next() * Math.PI * 2;
        let tx = this.px + Math.cos(a) * 110;
        let ty = this.py + Math.sin(a) * 110;
        if (this.ortRuntime) {
          const r = this.ortRuntime.resolvePx(tx, ty, 20, false, false);
          tx = r.x;
          ty = r.y;
        } else {
          tx = clampWorld(tx);
          ty = clampWorld(ty);
        }
        b.x = tx;
        b.y = ty;
        break;
      }
      default:
        break;
    }
  }

  // ── Intern ────────────────────────────────────────────────────────────────

  /**
   * Spawn-Ring dieses Laufs (K3): Der SPIELERMODUS nutzt den sichtfeld-
   * gebundenen Ring (`spawnRingRadiusPx`, live aus GAME_WIDTH/GAME_HEIGHT),
   * Bot und `combat:false` behalten die Bestands-Konstante 380 px — deren
   * Spawn-Folge und Endpositionen sind gepinnt (ERHALT-Pflicht, u. a.
   * tests/render3d-simsource-elite.test.ts und der v1-Fullrun-Guard).
   */
  private ringRadiusPx(): number {
    return this.combatMode === "player" ? spawnRingRadiusPx() : SPAWN_RING_RADIUS_MAX_PX;
  }

  private syncPlayer(lookX: number, lookY: number, moveX: number, moveY: number): void {
    // Halbkreis-Achse (K2): Blickrichtung, Fallback Bewegungsrichtung —
    // im Stillstand bleibt die letzte Richtung stehen.
    const lx = lookX !== 0 || lookY !== 0 ? lookX : moveX;
    const ly = lookX !== 0 || lookY !== 0 ? lookY : moveY;
    const len = Math.hypot(lx, ly) || 1;
    this.lookX = lx / len;
    this.lookY = ly / len;
    this.playerSoa.set(this.px, this.py, 100, facingOctant(lookX, lookY), 0);
    this.view.playerX = pxToM(this.px);
    this.view.playerZ = pxToM(this.py);
    this.view.playerDirX = moveX;
    this.view.playerDirZ = moveY;
    this.view.time = this.animTime();
  }

  private playerSpawnCount = 0;

  /** Ort: Feststeckenden Gegner an einer nahen Quelle neu auftauchen lassen. */
  private relocateOrtEnemy(e: BindEnemy): void {
    e.atkStart = ANGRIFF_KEIN; e.atkArt = 0; e.atkZiel = 0; e.atkNextStart = -1; e.wasTelegraph = 0;
    if (this.ortSpawn) {
      const def = ENEMY_LIST[e.defIndex];
      const defId = def.id as EnemyId;
      const pick = this.ortSpawn.pick(defId, this.px, this.py, e.elite, e.radius / 32, enemyIgnoresOrt(def));
      if (pick) {
        const np = this.nudgeSpawnClear(def.id as EnemyId, pick.x, pick.y, e);
        e.x = np.x;
        e.y = np.y;
        e.emergeTimer = pick.durationS;
        e.emergeTotal = pick.durationS;
        e.emergeYaw = pick.yaw;
        this.ortSpawn.emitEmerge(this.tick.value, defId, pick, e.elite);
        this.ortRelocations++;
      }
    }
    e.stuckTimer = 0;
    e.lastX = e.x;
    e.lastY = e.y;
    e.stuckRingN = 0;
    e.stuckRingIdx = 0;
    e.stuckRingTick = 0;
  }

  private spawnOnRing(id: EnemyId, elite = false): void {
    const r1 = this.rng.next();
    const k = 0.9 + this.rng.next() * 0.2;
    const hordeOn = this.horde && this.fullGame && this.combatMode === "player";
    let hordeOrd = -1;
    if (hordeOn) {
      hordeOrd = this.hordeSpawnCount++;
      // K523: 60 % steigen in 0,9-1,4 s aus dem Boden (3,2-6,5 m entfernt,
      // nie naeher als 3 m), der Rest laeuft aus dem Nebel (Ringspawn) herein.
      if (hordeSpawnRise(this.nextUid)) {
        const uidGuess = this.nextUid;
        const dur = hordeRiseDuration(uidGuess);
        const facing = Math.atan2(this.lookY, this.lookX);
        const rel = (hordeUnitLocal(uidGuess, 51) * 2 - 1) * Math.PI;
        const ang = facing + rel;
        const radM = HORDE_RISE_MIN_DIST_M + 0.2
          + hordeUnitLocal(uidGuess, 52) * (HORDE_RISE_MAX_DIST_M - HORDE_RISE_MIN_DIST_M - 0.2);
        let sx = this.px + Math.cos(ang) * radM * 32;
        let sy = this.py + Math.sin(ang) * radM * 32;
        const cl = clampSpawnPoint(sx, sy);
        sx = cl.x; sy = cl.y;
        this.spawnAt(id, sx, sy, elite, dur, 0, false);
        return;
      }
    }
    if (this.ortSpawn && this.fullGame && !hordeOn) {
      // Fester Ort: Gegner kommen aus einer passenden Quelle (>= 6 m Abstand,
      // um den Spieler verteilt, mit Auftauch-Bewegung statt Aufploppen).
      const def = ENEMIES[id];
      // Ort-Quellen liegen bereits ausserhalb des Sicht-Trapezfelds (Seiten/
      // Ruecken); die 60-%-Flankenregel gilt fuer den freien Ring-Spawn unten.
      const pick = this.ortSpawn.pick(id, this.px, this.py, elite, def.radius / 32, enemyIgnoresOrt(def));
      if (pick) {
        this.spawnFromSource(id, pick, elite);
        return;
      }
    }
    if (this.combatMode === "player") {
      // v3 Kamera: Spawn-Ring knapp ausserhalb des neuen trapezfoermigen
      // Sichtfelds (Seiten-/Rueckenbogen, 13 m Radius); Goldener-Winkel-
      // Reihenfolge verteilt die ersten Gegner gleichmaessig. RNG unveraendert.
      const spawnIdx = this.playerSpawnCount++;
      let a = ((spawnIdx * 2.3999632297) + (r1 - 0.5) * 0.35) % (Math.PI * 2);
      let off = outsideViewSpawnOffset(a, SPAWN_RING_RADIUS_M * k);
      // K430: 60 % der neuen Gegner seitlich oder hinten (relativ zur Blickrichtung).
      if (this.horde && this.fullGame) {
        if (hordeSpawnSideBack(hordeOrd >= 0 ? hordeOrd : this.hordeSpawnCount++)) {
          const facing = Math.atan2(this.lookY, this.lookX);
          const side = r1 < 0.5 ? -1 : 1;
          const rel = side * ((60 + ((r1 * 2) % 1) * 120) * Math.PI) / 180;
          const want = facing + rel;
          let bestDiff = Infinity;
          let best = off;
          for (let c = 0; c < 24; c++) {
            const ca = (c / 24) * Math.PI * 2;
            const cand = outsideViewSpawnOffset(ca, SPAWN_RING_RADIUS_M * k);
            const bear = Math.atan2(cand.z, cand.x);
            let diff = Math.abs(((bear - want + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
            if (diff < bestDiff) { bestDiff = diff; best = cand; }
          }
          off = best;
        } else {
          // Uebrige 40 %: rotieren durch alle vier Quadranten (Spawn-Waechter
          // "alle Quadranten" bleibt erfuellt), innerhalb des Quadranten aus r1.
          const wantQ = this.hordeFrontCount++ % 4;
          let cn = 0;
          for (let c = 0; c < 48; c++) {
            const ca = (c / 48) * Math.PI * 2;
            const cand = outsideViewSpawnOffset(ca, SPAWN_RING_RADIUS_M * k);
            const cq = (cand.x >= 0 ? 0 : 2) + (cand.z >= 0 ? 0 : 1);
            if (cq === wantQ) {
              this.hordeCandX[cn] = cand.x;
              this.hordeCandZ[cn] = cand.z;
              cn++;
            }
          }
          if (cn > 0) {
            const ci = Math.min(cn - 1, Math.floor(r1 * cn));
            off = { x: this.hordeCandX[ci], z: this.hordeCandZ[ci] };
          } else {
            a = ((spawnIdx * 2.3999632297) + (r1 - 0.5) * 0.35) % (Math.PI * 2);
            off = outsideViewSpawnOffset(a, SPAWN_RING_RADIUS_M * k);
          }
        }
      }
      let sx = this.px + mToPx(off.x);
      let sy = this.py + mToPx(off.z);
      if (this.fullGame) {
        // Mindestabstand zum Helden (Ring um den Helden, kein Spawn auf/neben ihm).
        const minDist = MIN_SPAWN_DISTANCE_M * 32;
        const adj = enforceMinSpawnDistance(this.px, this.py, sx, sy, minDist);
        sx = adj.x;
        sy = adj.y;
      }
      this.spawnAt(id, sx, sy, elite);
      return;
    }
    const a = r1 * Math.PI * 2;
    const r = this.ringRadiusPx() * k;
    this.spawnAt(id, this.px + Math.cos(a) * r, this.py + Math.sin(a) * r, elite);
  }

  /** Spawnt an einer Ort-Quelle (Position schon validiert) + Ereignis. */
  private spawnFromSource(id: EnemyId, pick: SpawnPick, elite: boolean): void {
    const before = this.entities.length;
    // Die Auftauch-Bewegung ist Darstellung (Figuren-Spur spielt sie aus dem
    // Ereignis); die Sim laesst den Gegner sofort los, damit Wellen/Balance
    // wie bisher bleiben.
    this.spawnAt(id, pick.x, pick.y, elite, 0, pick.yaw, true);
    if (this.entities.length > before) {
      // Darstellung: Auftauch-Bewegung aus der Quelle (Sim laeuft sofort).
      this.entities[this.entities.length - 1].emergeTotal = pick.durationS;
      if (this.ortSpawn) this.ortSpawn.emitEmerge(this.tick.value, id, pick, elite);
    }
  }

  private tabletAliveBosses(): number {
    let n = 0;
    for (let i = 0; i < this.bossState.length; i++) if (this.bossState[i]?.alive) n++;
    return n;
  }

  private tabletEnemyCap(): number {
    const t = this.tick.value * SIM_TICK_STEP;
    const base = this.fullGame ? fullGameEnemyCap(t) : maxActiveEnemies(t, GAME_WIDTH, GAME_HEIGHT);
    return Math.max(0, Math.min(45, base) - this.tabletAliveBosses());
  }

  /** K341: neuen/versetzten Spawn nicht in bestehende Koerper setzen. */
  private nudgeSpawnClear(
    id: EnemyId, x: number, y: number, ignore: BindEnemy | null,
  ): { x: number; y: number } {
    const r = enemyBodyRadiusPx(id);
    let nx = x, ny = y;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        if (!e.alive || e === ignore) continue;
        const dx = nx - e.x, dy = ny - e.y;
        const minD = (r + e.bodyRadiusPx) * ENEMY_SEP_TARGET_FACTOR;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minD * minD) continue;
        let ux: number, uy: number;
        const d = Math.sqrt(d2);
        if (d > 1e-4) { ux = dx / d; uy = dy / d; }
        else { const a = (e.uid + 1) * 2.399963; ux = Math.cos(a); uy = Math.sin(a); }
        const push = minD - d;
        nx = clampWorld(nx + ux * push);
        ny = clampWorld(ny + uy * push);
      }
    }
    return { x: nx, y: ny };
  }

  private spawnAt(
    id: EnemyId,
    x: number,
    y: number,
    elite = false,
    emergeTimer = 0,
    emergeYaw = 0,
    fromSource = false,
  ): void {
    if (this.entities.length >= ENEMY_SOA_CAPACITY) return; // Pool-Deckel
    // K149: Tablet-Deckel 45 liegt in der Simulation (inkl. Bossen); auch
    // Teilungen/Beschwoerungen/Sonderwellen sprengen ihn nicht.
    if (this.tabletCap && this.entities.length >= this.tabletEnemyCap()) return;
    // Sim-Grenze (m11-render3d-simsource-clamp-spawns K2): kein Gegner spawnt
    // außerhalb des Felds — derselbe Clamp wie der Sim-Kern (SSOT-Exporte,
    // systems-movement.ts, keine zweite Wahrheitsquelle).
    let sp = clampSpawnPoint(x, y);
    const def = ENEMIES[id];
    if (this.ortRuntime && !fromSource) {
      const ignore = enemyIgnoresOrt(def);
      const r = this.ortRuntime.resolvePx(sp.x, sp.y, def.radius, ignore, false);
      sp = { x: r.x, y: r.y };
      if (!ignore) {
        const free = this.ortRuntime.nearestFreePx(sp.x, sp.y, def.radius, false);
        sp = free;
      }
    }
    if (this.fullGame) sp = this.nudgeSpawnClear(id, sp.x, sp.y, null);
    // K523: kein Auftritt naeher als 3 m vor der Spielfigur.
    if (this.fullGame && this.horde && this.combatMode === "player" && emergeTimer > 0) {
      const dx = sp.x - this.px, dy = sp.y - this.py;
      const d = Math.hypot(dx, dy);
      const minD = 3.05 * 32;
      if (d < minD) {
        const ux = d > 1e-4 ? dx / d : 1, uy = d > 1e-4 ? dy / d : 0;
        sp = clampSpawnPoint(this.px + ux * minD, this.py + uy * minD);
      }
    }
    // K341-FUND: Geburt neuer Gegner (Beschwoerung, Splitter, Sonderwelle)
    // nicht im Helden: mindestens Haltabstand.
    if (this.combatMode === "player") {
      const haltPx = enemyHaltDistancePx(id);
      const hdx = sp.x - this.px, hdy = sp.y - this.py;
      const hd = Math.hypot(hdx, hdy);
      if (hd < haltPx) {
        let ux: number, uy: number;
        if (hd > 1e-4) { ux = hdx / hd; uy = hdy / hd; }
        else { const a = (this.nextUid + 1) * 2.399963; ux = Math.cos(a); uy = Math.sin(a); }
        sp = { x: clampWorld(this.px + ux * haltPx), y: clampWorld(this.py + uy * haltPx) };
      }
    }
    // K2b: v1-HP-Skalierung NUR im Spielermodus (Parität Spawner.ts:169/481-484/
    // 512-514 + EnemyPool.ts:189, Elite-Paket ×3 wie Spawner.ts:350/505).
    // Combat aus und "bot" bleiben bitgleich (hp = def.hp, ERHALT-Pflicht).
    // K1 (m11-render3d-bind-parietaet-skalierung): dasselbe gilt fürs Tempo —
    // der Spielermodus nutzt die Spawner-SSOT `def.speed * enemySpeedScale(...)`
    // (src/systems/Spawner.ts:459, Formel importiert aus src/logic/scaling.ts,
    // KEINE Kopie/Magic Number). Bot/aus bleiben bei def.speed (bitgleich).
    const playerElapsed = this.combatMode === "player" ? this.tick.value * SIM_TICK_STEP : 0;
    let hp = def.hp;
    let speed = def.speed;
    if (this.combatMode === "player") {
      const tier = Math.min(
        4,
        Math.floor(waveForMinute(playerElapsed / 60).minute / 5),
      );
      hp = Math.round(def.hp * enemyHpScale(playerElapsed, tier) * (elite ? 3 : 1));
      speed = def.speed * enemySpeedScale(playerElapsed);
    }
    const elapsedForDmg = this.tick.value * SIM_TICK_STEP;
    const uid = this.nextUid++;
    const hordeOn = this.horde && this.fullGame && this.combatMode === "player";
    // K430 R1 Balance: Ringplaetze halten 12 Gegner ausserhalb der meisten
    // Waffenreichweiten -> Gegner-HP x0,97 (Kills/Level zurueck im 10-%-Band).
    if (hordeOn) hp = Math.round(hp * 0.97);
    const trait = hordeOn ? hordeTrait(uid) : null;
    if (trait) speed *= trait.tempo;
    const e: BindEnemy = {
      x: sp.x,
      y: sp.y,
      vx: 0,
      vy: 0,
      hp,
      radius: def.radius,
      bodyRadiusPx: enemyBodyRadiusPx(id),
      haltPx: enemyHaltDistancePx(id),
      ringAngle: Math.atan2(sp.y - this.py, sp.x - this.px),
      ringRow: 1,
      ringPadPx: SECOND_ROW_GAP_M * 32,
      speed,
      alive: true,
      boss: false,
      elite,
      freezeTimer: 0,
      slowTimer: 0,
      slowFactor: 0,
      telegraph: 0,
      defIndex: ENEMY_LIST.indexOf(def),
      dirX: 0,
      dirY: 0,
      uid,
      age: 0,
      // Fruehe erste Minute etwas sanfter (Handbuch: 0:00-0:30 "Ich verstehe
      // es"); danach 0.25. Mit Ruestung 1 ergibt das frueh 1 statt 2 Schaden.
      damage: this.fullGame
        ? Math.max(1, Math.round(
          enemyContactDamage(def.damage, elapsedForDmg)
          * (elapsedForDmg < 60 ? 0.20 : 0.25)
          * (this.horde && this.combatMode === "player" ? 1.30 : 1),
        ))
        : def.damage,
      splitDepth: 0,
      ai: this.fullGame && this.combatMode === "player" ? newAiState(this.aiRng) : null,
      aiThinkIn: 0,
      aiDirX: 0,
      aiDirY: 0,
      aiSpeedMul: 1,
      hitTimer: 0,
      deathKind: 0,
      atkStart: ANGRIFF_KEIN,
      atkArt: 0,
      atkZiel: 0,
      atkNextStart: -1,
      wasTelegraph: 0,
      atkDur: Math.max(0.05, angriffDauer(id)),
      atkMitte: angriffMitteS(id),
      atkOff: angriffStreuung(uid, id),
      emergeTimer,
      emergeYaw,
      emergeTotal: emergeTimer > 0 ? emergeTimer : 0,
      hitHeavy: 0,
      spawnHp: hp,
      stuckTimer: 0,
      lastX: sp.x,
      lastY: sp.y,
      stuckRing: new Float32Array(64),
      stuckRingIdx: 0,
      stuckRingN: 0,
      stuckRingTick: 0,
      hordeSlot: -1,
      hordePhase: trait ? trait.phase : 0,
      hordeTempo: trait ? trait.tempo : 1,
      hordeSize: trait ? trait.size : 1,
      hordeTilt: trait ? trait.tilt : 0,
      hordeGait: trait ? trait.gait : 0,
      hordeToken: false,
      hordeRetryAt: 0,
      hordeAsks: 0,
      hordeTokenAt: 0,
      ringIdx: -1,
      ignoreOrt: enemyIgnoresOrt(def),
      tickStartX: sp.x,
      tickStartY: sp.y,
      progTime: 0,
      progWant: 0,
      progGot: 0,
      wantStep: 0,
      sepX: sp.x,
      sepY: sp.y,
      slideTime: 0,
      slideX: 0,
      slideY: 0,
      flugWinkel: Math.atan2(sp.y - this.py, sp.x - this.px),
      flugRadius: (5.2 + (((uid * 0.6180339) % 1 + 1) % 1) * 1.6) * 32,
    };
    if (e.ai && trait) e.ai.phase = trait.phase * 3;
    this.entities.push(e);
    if (this.fullGame) this.ringSpawnDirty = true;
    this.soa.refreshFrom(this.entities.length - 1, e, e.defIndex);
  }

  /**
   * Entfernt Slot idx (Cap-Recycling, K2) und hält `entities` kompakt. Die
   * SoA-Slots werden im Bewegungsschritt (3) desselben Ticks ohnehin je
   * Position neu gespiegelt (`soa.count` wird dort auf die kompakte Länge
   * gesetzt, `mirrorRenderView` parkt alles dahinter) — kein Slot-Leak.
   */
  private removeAt(idx: number): void {
    this.entities.splice(idx, 1);
  }

  // ── Bosse (K2 m11-render3d-boss-sim-bind) ─────────────────────────────────

  /**
   * Spawnt Boss `index` am Gegner-Ring (deterministisch: fester Winkel je
   * Index — KEIN Verbrauch des Wellen-RNG, die Gegner-Spawns bleiben bitgleich
   * zum bisherigen Verlauf). Flags wie v1: `spawnBossAt` setzt den Director-
   * Flag (debugSpawnBoss/bossIntro flaggen ebenfalls, siehe systems-waves).
   */
  private spawnBossAt(index: number): void {
    if (this.bossFlags[index] || this.bossState[index]?.alive) return;
    const def = BOSSES[index];
    const a = (index / BOSS_COUNT) * Math.PI * 2;
    this.bossFlags[index] = true;
    let bsp: { x: number; y: number };
    let emergeTimer = 0;
    if (this.ort && this.ortSpawn && this.fullGame) {
      // Fester Ort: Auftritt aus Teich/Gruft/Tor/Kapelle (Bauplan).
      // Der M1-Probe-Pfad (ohne fullGame) behaelt den Ring um den Spieler.
      const ent = this.ort.bossEntrances.find((e) => e.bossIndex === index);
      if (ent) {
        const w = localToWorld(this.ort, ent.x, ent.z);
        bsp = { x: w.x * 32, y: w.z * 32 };
        emergeTimer = ent.emerge.durationS;
        const pick: SpawnPick = {
          sourceId: ent.sourceId,
          x: bsp.x,
          y: bsp.y,
          yaw: ent.emerge.yaw ?? 0,
          style: ent.emerge.style,
          durationS: ent.emerge.durationS,
          sinkM: ent.emerge.sinkM ?? 0,
        };
        this.ortSpawn.emitEmerge(this.tick.value, def.id, pick, false);
      } else {
        bsp = clampSpawnPoint(this.px + Math.cos(a) * this.ringRadiusPx(), this.py + Math.sin(a) * this.ringRadiusPx());
      }
    } else {
      // Sim-Grenze (K2): auch der Boss-Spawn klemmt an derselben SSOT-Grenze
      // (v1-Referenz: Spawner.spawnBossAt clampt den Ring ebenfalls).
      let bx = this.px + Math.cos(a) * this.ringRadiusPx();
      let by = this.py + Math.sin(a) * this.ringRadiusPx();
      if (this.combatMode === "player") {
        // Boss erscheint knapp ausserhalb der Sicht-Seitenkante (z ~ 0), damit
        // er im Spawn-Fenster schnell sichtbar wird und nicht aufpoppt.
        const off = outsideViewSpawnOffset(a, SPAWN_RING_RADIUS_M * 0.3, 0);
        bx = this.px + mToPx(off.x);
        by = this.py + mToPx(off.z);
      }
      bsp = clampSpawnPoint(bx, by);
    }
    this.bossSpawnLog.push({ index, at: Math.round(this.tick.value * SIM_TICK_STEP * 100) / 100 });
    // K448: Die drei Boss-Auftritte laufen 2,0-2,5 s (unabhaengig von der
    // kuerzeren Ort-Auftauchdauer); Ereignis/durationS des Orts bleibt.
    if (bossHatAuftritt(index)) emergeTimer = BOSS_INTRO_S;
    const bossHp = this.fullGame ? fullGameBossHp(index) : def.hp;
    this.bossState[index] = {
      x: bsp.x,
      y: bsp.y,
      hp: bossHp,
      maxHp: bossHp,
      alive: true,
      dirX: 0,
      dirY: 0,
      farSeconds: 0,
      timer: 1.2,
      age: 0,
      phase: 1,
      attackCounter: 0,
      pending: [],
      defeated: false,
      atkStart: ANGRIFF_KEIN,
      atkArt: 0,
      atkZiel: 0,
      emergeTimer,
      emergeTotal: emergeTimer,
      atkWindup: 0,
      atkStrike: 0,
      atkRecover: 0,
      atkX: bsp.x,
      atkY: bsp.y,
      todTimer: 0,
    };
    if (this.tabletCap) {
      // K149: Boss zaehlt zum Tablet-Deckel 45; nur normale Gegner weichen.
      while (this.entities.length > this.tabletEnemyCap()) {
        let oldest = -1;
        let bestAge = -Infinity;
        for (let i = 0; i < this.entities.length; i++) {
          const e = this.entities[i];
          if (e.elite || e.boss) continue;
          if (e.age > bestAge) { bestAge = e.age; oldest = i; }
        }
        if (oldest < 0) break;
        this.removeAt(oldest);
      }
    }
    this.mirrorBosses();
  }

  /**
   * Debug-/Test-Hook (v1: Run.debugSpawnBoss): spawnt Boss `index` sofort
   * unabhängig vom Schedule, deterministisch und ohne RNG-Verbrauch. Der
   * Spawntick bleibt der aktuelle (`this.tick.value`).
   */
  debugSpawnBoss(index: number): void {
    if (index < 0 || index >= BOSS_COUNT) throw new Error(`Boss-Index außerhalb: ${index}`);
    this.spawnBossAt(index);
  }

  /**
   * Debug-/Beleg-Hook (Lane m11-render3d-simsource-debug-spawn, Board #32282):
   * spawnt `n` Gegner vom Typ `typ` in einem Ring 3–8 m um die aktuelle
   * Spielerpose — für reproduzierbare Belag-/Lesbarkeits-Shots (≥ 10 Gegner
   * mit Boden/Schatten im Nahfeld). KEIN Spielverhalten:
   * - eigener `SeededRng(seed)`; `this.rng` (Wellen-Strom), `spawnBudget`,
   *   Minuten-Zähler und Boss-Director bleiben unberührt → ohne Aufruf
   *   bitgleiches Spielverhalten (Test-Pin K3).
   * - begehbare Zellen: Welt-Clamp wie `spawnAt` (`clampSpawnPoint`) PLUS
   *   Feld-Maske des sichtbaren Geländes (`CELL_WALKABLE`, Generator
   *   `src/worldgen/terrain.ts` mit dem worldfield-Seed 1234 — three-frei).
   *   Kandidaten auf Wasser/Fels/Klippe oder außerhalb des Feldes werden
   *   verworfen (max. 64 Versuche je Gegner).
   * - Rückgabe: tatsächlich platzierte Anzahl (≤ n; Deckel
   *   `ENEMY_SOA_CAPACITY`). Unbekannter Typ → klarer Fehler.
   * Positionen stehen sofort im SoA; der Renderer zieht sie im nächsten Tick
   * (die Probe wartet 1 s).
   */
  debugSpawnEnemyNearPlayer(typ: EnemyId, n: number, seed: number): number {
    if (!Object.prototype.hasOwnProperty.call(ENEMIES, typ)) {
      throw new Error(`Unbekannter Gegnertyp: ${String(typ)}`);
    }
    const wanted = Number.isFinite(n) ? Math.floor(n) : 0;
    if (wanted <= 0) return 0;
    const rng = new SeededRng(seed >>> 0);
    const chunks = new Map<string, ReturnType<typeof generateChunk>>();
    // Feld-Ausdehnung in Chunks: WORLD_SIZE (px) → Meter / CHUNK_SIZE = 4,
    // identisch zu worldfield.ts FIELD_CHUNKS (= SIM_SIZE_M / CHUNK_SIZE).
    const fieldChunks = Math.round(pxToM(WORLD_SIZE) / CHUNK_SIZE);
    const walkable = (xm: number, zm: number): boolean => {
      if (this.ortRuntime) {
        const l = this.ortRuntime.worldMToLocal(xm, zm);
        return this.ortRuntime.isFreeLocal(l.x, l.z, 0.35, false);
      }
      const cx = Math.floor(xm / CHUNK_SIZE);
      const cz = Math.floor(zm / CHUNK_SIZE);
      // Außerhalb des Feldes gibt es keine Maske (auch wenn der Welt-Clamp
      // heute deckungsgleich ist) — nicht in fremde Chunks generieren.
      if (cx < 0 || cz < 0 || cx >= fieldChunks || cz >= fieldChunks) return false;
      const key = `${cx},${cz}`;
      let chunk = chunks.get(key);
      if (!chunk) {
        chunk = generateChunk(cx, cz, DEBUG_SPAWN_WORLD_SEED);
        chunks.set(key, chunk);
      }
      const gx = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(xm) - cx * CHUNK_SIZE));
      const gz = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(zm) - cz * CHUNK_SIZE));
      return chunk.mask[gz * CHUNK_SIZE + gx] === CELL_WALKABLE;
    };
    let placed = 0;
    for (let i = 0; i < wanted; i++) {
      if (this.entities.length >= ENEMY_SOA_CAPACITY) break;
      for (let attempt = 0; attempt < DEBUG_SPAWN_ATTEMPTS; attempt++) {
        const a = rng.next() * Math.PI * 2;
        const rM =
          DEBUG_SPAWN_RING_MIN_M + rng.next() * (DEBUG_SPAWN_RING_MAX_M - DEBUG_SPAWN_RING_MIN_M);
        const x = this.px + Math.cos(a) * mToPx(rM);
        const y = this.py + Math.sin(a) * mToPx(rM);
        // Weltgrenze: derselbe Clamp wie der normale Spawn-Pfad; ein
        // geklemmter Kandidat verletzt den 3–8-m-Ring → verwerfen.
        const sp = clampSpawnPoint(x, y);
        if (sp.x !== x || sp.y !== y) continue;
        const distM = Math.hypot(pxToM(sp.x - this.px), pxToM(sp.y - this.py));
        if (distM < DEBUG_SPAWN_RING_MIN_M || distM > DEBUG_SPAWN_RING_MAX_M) continue;
        if (!walkable(pxToM(sp.x), pxToM(sp.y))) continue;
        const before = this.entities.length;
        this.spawnAt(typ, sp.x, sp.y);
        // placed zählt nur echte Platzierungen (spawnAt könnte am Deckel
        // früh zurückkehren — der Guard oben macht das heute unerreichbar,
        // die Zählung bleibt aber exakt).
        if (this.entities.length > before) {
          placed++;
          break;
        }
      }
    }
    return placed;
  }

  /**
   * Deterministischer Schadens-Hook (Test-/Probe-Pfad, siehe Lane-Doku K1):
   * die Bind-Quelle führt KEINE Kampfsimulation — Tod/Despawn wird über
   * `hp <= 0` exakt so gepflegt wie im Sim-Vertrag (alive=false, Slot geparkt).
   */
  hurtBoss(index: number, dmg: number): void {
    if (index < 0 || index >= BOSS_COUNT) throw new Error(`Boss-Index außerhalb: ${index}`);
    const b = this.bossState[index];
    if (!b || !b.alive || dmg <= 0) return;
    if (this.bossUnverwundbar(index, b)) return;
    b.hp -= dmg;
    if (b.hp <= 0) {
      b.hp = 0;
      b.alive = false;
    }
    this.mirrorBosses();
  }

  /** K448: waehrend des Auftritts unverwundbar (nur die 3 Auftritts-Bosse). */
  private bossUnverwundbar(index: number, b: BindBoss): boolean {
    return bossHatAuftritt(index) && (b.emergeTimer ?? 0) > 0;
  }

  /** K448: laeuft fuer den Boss gerade Ausholen/Schlag/Erholung? */
  private bossAngriffLaeuft(b: BindBoss, simT: number): boolean {
    const w = b.atkWindup ?? 0;
    if (!(w > 0) || b.atkStart <= ANGRIFF_KEIN * 0.5) return false;
    const elapsed = simT - b.atkStart;
    return elapsed >= 0 && elapsed < w + (b.atkStrike ?? 0) + (b.atkRecover ?? 0);
  }

  // ── Kampf (K2 m11-render3d-simsource-runsource, opt-in) ───────────────────

  /**
   * Baut die 6 Evo-Waffen des Bots: Basis-Waffe (EVOLUTIONS → WEAPONS) auf
   * L8, Passiv-Mods (Tome/Wetzstein/Sanduhr) nur konsumiert. Heart/Boots
   * wirken nicht (der Bot ist Gottheit wie der v1-Guard `god(true)`).
   */
  private buildWeapons(): void {
    for (const evo of EVOLUTIONS) {
      const def = WEAPONS[evo.baseWeapon];
      const l = def.levels[COMBAT_WEAPON_LEVEL_INDEX];
      this.weapons.push({
        id: evo.id,
        weaponId: def.id,
        damage: l.damage * COMBAT_MODS.damageMul,
        cooldown: l.cooldown * COMBAT_MODS.cooldownMul,
        count: l.count ?? 1,
        speed: l.speed ?? 220,
        radius: (l.radius ?? PROJECTILE_RADIUS_PX) * COMBAT_MODS.areaMul,
        pierce: l.pierce ?? 0,
        knockback: l.knockback ?? 0,
        slow: l.slow ?? 0,
        freeze: l.freeze ?? 0,
        chain: l.chain ?? 0,
        duration: l.duration ?? 0,
        timer: 0,
        orbTimeLeft: 0,
        orbDamage: 0,
        orbRadius: 0,
        orbHits: new Map(),
        auraTick: 0,
      });
    }
  }

  /**
   * Effektiver Spieler-Build (K2a): das registrierte Annahme-Ziel
   * (`chestRewardTarget`, im Entry `powerupsLayer.build`) sobald es mindestens
   * eine Waffe führt — sonst der eigene Build der Quelle. Beide Quellen sind
   * immutable, der Ref-Vergleich (`lastPlayerBuildRef`) ist der Rebuild-Trigger.
   */
  private effectiveBuild(): ProgressionBuild {
    const target = this.chestRewardTarget?.getBuild() ?? null;
    if (target && target.weapons.length > 0) return target;
    return this.playerBuild ?? playerStartBuild(this.playerCharacter);
  }

  /**
   * Leitet die Bind-Waffenliste im Modus "player" aus dem Build ab (K2a):
   * je Slot `weaponLevel(weaponDef(id), level)`, Schaden/Abklingzeit/Radius über
   * `aggregateMods([CHARAKTER.mods, ...Passiv-Mods])` + effective*-SSOT
   * (Parität src/scenes/Run.ts:1708-1712). `weaponId` des Projektils = eine
   * Evolution zeigt auf ihre Basiswaffe (Turn-Rate-Vertrag). COMBAT_MODS
   * (Bot-Passive L5) gelten hier NICHT. Feuertimer werden je Slot-Id
   * übernommen (kein Sofortschuss durch Rebuild).
   */
  private rebuildPlayerWeapons(build: ProgressionBuild): void {
    const charMods = CHARACTERS[this.playerCharacter].mods;
    const passiveMods = build.passives.map(
      (p) => PASSIVES[p.id as PassiveId]?.levels[p.level - 1]?.mods ?? {},
    );
    const agg = aggregateMods([charMods, ...passiveMods]);
    this.playerAgg = agg;
    for (const w of this.weapons) {
      this.playerSlotTimers.set(w.id, w.timer);
      // lantern: laufende Lichter ueber den Rebuild retten (v1 behaelt den
      // WeaponState je Waffen-Id; ein Rebuild darf sie nicht ausloeschen).
      if (!this.isOrbWeapon(w.weaponId)) continue;
      const prev = this.playerOrbState.get(w.id);
      if (prev) {
        prev.timer = w.orbTimeLeft;
        prev.damage = w.orbDamage;
        prev.radius = w.orbRadius;
      } else {
        this.playerOrbState.set(w.id, {
          timer: w.orbTimeLeft, damage: w.orbDamage, radius: w.orbRadius, hits: w.orbHits,
        });
      }
    }
    // K3: Orb-Zustand NUR fuer Orb-Waffen des NEUEN Builds halten (v1 fuehrt
    // `WeaponState` je Waffen-Id). Vorher legte der Rebuild fuer JEDE Waffe
    // einen Eintrag an und entfernte nie einen — die Map wuchs mit jedem
    // Charakterwechsel monoton (Befund der Vorlane, max. 6). Reine Zustands-
    // Hygiene: kein Spielverhalten beruehrt (gelesen wird sie nur von
    // stepLanternOrbits ueber die Waffe selbst).
    const orbSlots = new Set<string>();
    for (const slot of build.weapons) {
      const weaponId = EVOLUTIONS.find((e) => e.id === slot.id)?.baseWeapon ?? slot.id;
      if (this.isOrbWeapon(weaponId)) orbSlots.add(slot.id);
    }
    // Ein Zwischen-Rebuild (setPlayerCharacter baut den Start-Build, der
    // naechste Tick zieht wieder das Truhen-Ziel) darf laufende Lichter nicht
    // ausloeschen: Orb-Slots der ALTEN Waffenliste bleiben fuer diesen einen
    // Rebuild erhalten und fallen beim naechsten Rebuild ohne sie weg.
    for (const w of this.weapons) {
      if (this.isOrbWeapon(w.weaponId)) orbSlots.add(w.id);
    }
    for (const id of [...this.playerOrbState.keys()]) {
      if (!orbSlots.has(id)) this.playerOrbState.delete(id);
    }
    this.weapons.length = 0;
    for (const slot of build.weapons) {
      const evo = EVOLUTIONS.find((e) => e.id === slot.id);
      const weaponId = evo?.baseWeapon ?? slot.id;
      // v1-Evo-Tabelle (src/data/evolution-weapons.ts): eine Evolution fuehrt
      // EIGENE Stufenwerte (z. B. thorn_storm L8 damage 52/count 18), nicht die
      // Basiswaffe auf L8. `weaponId` bleibt bewusst die BASIS — daran haengen
      // Behavior-Dispatch (fireWeapon) und der Projektil-Turn-Rate-Vertrag.
      const def =
        (EVOLUTION_WEAPONS as Record<string, WeaponDef | undefined>)[slot.id]
        ?? (WEAPONS as Record<string, WeaponDef | undefined>)[weaponId];
      if (!def) continue; // unbekannte Id: kein erfundener Slot
      const l = weaponLevel(def, slot.level);
      this.weapons.push({
        id: slot.id,
        weaponId, // BASIS-Id (Behavior-Dispatch/Turn-Rate), nie die Evo-Id
        damage: effectiveDamage(l.damage, agg),
        cooldown: effectiveCooldown(l.cooldown, agg),
        count: l.count ?? 1,
        speed: l.speed ?? 220,
        radius: effectiveRadius(l.radius ?? PROJECTILE_RADIUS_PX, agg),
        pierce: l.pierce ?? 0,
        knockback: l.knockback ?? 0,
        slow: l.slow ?? 0,
        // Freeze ist eine DAUER (v1 fireFrost: effectiveDuration(stats.freeze, agg)),
        // kein Faktor — deshalb hier skaliert, nicht in hitEnemyDirect.
        freeze: effectiveDuration(l.freeze ?? 0, agg),
        chain: l.chain ?? 0,
        duration: l.duration ?? 0,
        timer: this.playerSlotTimers.get(slot.id) ?? 0,
        orbTimeLeft: 0,
        orbDamage: 0,
        orbRadius: 0,
        orbHits: new Map(),
        auraTick: 0,
      });
      const orb = orbSlots.has(slot.id) ? this.playerOrbState.get(slot.id) : undefined;
      const made = this.weapons[this.weapons.length - 1];
      if (orb) {
        made.orbTimeLeft = orb.timer;
        made.orbDamage = orb.damage;
        made.orbRadius = orb.radius;
        made.orbHits = orb.hits;
      } else if (orbSlots.has(slot.id)) {
        this.playerOrbState.set(slot.id, {
          timer: 0, damage: 0, radius: 0, hits: made.orbHits,
        });
      }
    }
    this.pickupRadiusPx = effectivePickupRadius(
      PICKUP_RADIUS_BASE_PX * (this.fullGame ? 2.4 : 1),
      agg,
    );
    this.lastPlayerBuildRef = build;
    if (this.combatMode === "player") this.recomputePlayerVitals(false);
  }

  // ── HIT-Anschluss (Lane m11-render3d-hit-live-bind K2) ───────────────────

  /**
   * Meldet einen HIT-Consumer an (Render-Bruecke → FxLayer-Ring). Rueckgabe
   * false, wenn derselbe Sink schon haengt oder die feste Kapazitaet voll ist
   * (kein Wachstum im Betrieb, Android-Regel).
   */
  addHitSink(sink: SimHitSink): boolean {
    if (this.hitSinks.includes(sink)) return false;
    if (this.hitSinks.length >= HIT_SINK_CAPACITY) return false;
    this.hitSinks.push(sink);
    return true;
  }

  /** Meldet einen HIT-Consumer wieder ab (Szenen-Reset/Tests). */
  removeHitSink(sink: SimHitSink): boolean {
    const i = this.hitSinks.indexOf(sink);
    if (i < 0) return false;
    this.hitSinks.splice(i, 1);
    return true;
  }

  /**
   * EIN ueberlebter SimKampf-Treffer → EIN HIT je angemeldetem Sink
   * (`pushHit(tick, uid, x, y, damage, simWeaponIdOf(weaponId))`). Tödliche
   * Treffer rufen das NICHT (v1-Semantik: kill = DEATH, kein HIT — der DEATH
   * entsteht wie bisher im Delta-Detektor der Bruecke). Allokationsfrei.
   */
  private emitHit(e: BindEnemy, damage: number, weaponId: string): void {
    e.hitTimer = 1; // v3-Figur: Trefferblitz im Renderer (auch ohne Fx-Sinks)
    // K523: schwere Treffer (>= 20 % der Spawn-HP oder >= 8 Schaden) taumeln.
    e.hitHeavy = damage >= Math.max(20, e.spawnHp * 0.40) ? 1 : 0;
    const sinks = this.hitSinks;
    if (sinks.length === 0) return;
    const wid = simWeaponIdOf(weaponId);
    const tick = this.tick.value;
    for (let i = 0; i < sinks.length; i++) sinks[i].onSimHit(tick, e.uid, e.x, e.y, damage, wid);
  }

  /** v3-Figur: Todesanimation in den Render-Ring legen (Position in Metern). */
  private pushDying(e: BindEnemy): void {
    const d = this.view.dying;
    const slot = d.count < FIGURE_DYING_CAPACITY ? d.count++ : 0;
    d.x[slot] = pxToM(e.x);
    d.z[slot] = pxToM(e.y);
    d.type[slot] = e.defIndex === ENEMY_TYPE_NONE ? 0 : e.defIndex;
    d.facing[slot] = facingOctant(e.dirX, e.dirY);
    d.frame[slot] = Math.floor(this.tick.value / FRAME_TICKS) % 4;
    d.age[slot] = 0;
    d.kind[slot] = e.deathKind;
  }

  /** v3-Figur: Todes-Ring altern lassen und abgelaufene Einträge entfernen. */
  private stepDying(): void {
    const d = this.view.dying;
    let w = 0;
    for (let i = 0; i < d.count; i++) {
      const age = d.age[i] + SIM_TICK_STEP;
      if (age >= FIGURE_DYING_SECONDS) continue;
      d.x[w] = d.x[i];
      d.z[w] = d.z[i];
      d.type[w] = d.type[i];
      d.facing[w] = d.facing[i];
      d.frame[w] = d.frame[i];
      d.age[w] = age;
      d.kind[w] = d.kind[i];
      w++;
    }
    d.count = w;
  }

  /** K448: Belohnung (Truhe/Heilung/Dämmerung) nach dem Boss-Tod. */
  private releaseBossReward(i: number, b: BindBoss, elapsed: number): void {
    if (this.fullGame) this.spawnHealPickup(b.x, b.y);
    // Fair-Spawn (systems-chest): Kanten-Margin + Spiral-Fallback. Die
    // Bind-Welt hat keine Wasser-Maske (Terrain ist Render-Sicht) —
    // isBlocked: () => false, dokumentiert als Bind-Abweichung.
    const fair = spawnBossChest(this.chestDirector, b.x, b.y, elapsed, {
      worldSize: WORLD_SIZE,
      isBlocked: () => false,
    });
    this.chestsDroppedCount++;
    this.chestSpawnEvents.push({
      bossIndex: i,
      at: Math.round(elapsed * 1000) / 1000,
      x: fair.x,
      y: fair.y,
      reason: fair.reason,
    });
    if (i === 5) this.dawnQueued = true;
  }

  /**
   * Ein Kampf-Schritt (nur mit combatActive), Reihenfolge:
   * 1. Waffen-Timer + Salven (Ziel: nächster lebender Gegner, Boss-Fokus wie
   *    v1 bossNearbyInRadius für das erste Projektil je Salve).
   * 2. Projektile: stepProjectileKinematics (Homing, phoenix-Turn-Rate),
   *    Treffer über SpatialHash-Query (Gegner) bzw. Boss-Slots, Schaden über
   *    damageFor (Crit-Roll = genau EIN combatRng-Konsum, Enrage für Bosse).
   * 3. Tode: Gegner → gemSizesForDeath → GemDirectorSoA.drop; kompakte Liste
   *    halten. Bosse → Truhe (spawnBossChest), bossesDefeatedCount, Endboss
   *    → Dämmerung (dawnQueued, v1: Run.collectKills e.bossIndex===5).
   * 4. Gems: GemDirectorSoA.step → Sammlungen über grantXp (echte applyXp-SSOT
   *    → LEVEL_UP-Ring unverändert).
   */
  private stepCombat(dt: number, elapsed: number): void {
    // 0) Spielermodus: Build-Ableitung NUR bei geänderter Build-Referenz
    //    (Builds sind immutable). Bot/aus überspringen den Schritt (bitgleich).
    if (this.combatMode === "player") {
      const build = this.effectiveBuild();
      if (build !== this.lastPlayerBuildRef) this.rebuildPlayerWeapons(build);
    }

    // 1) Waffen feuern (kein Ziel → Timer bleibt 0, Retry nächster Tick).
    for (const w of this.weapons) {
      w.timer -= dt;
      // Ewiger Winter (v1 updateWeapons `def.behavior === "eternal_winter"`):
      // Dauer-Aura statt Cooldown-Schuss — `owned.timer = 0`, kein Puls.
      if (this.combatMode === "player" && w.id === WINTER_AURA_ID) {
        this.stepWinterAura(w, dt);
        continue;
      }
      if (w.timer <= 0 && this.fireWeapon(w) > 0) {
        w.timer = w.cooldown;
        this.weaponShotCounts.set(w.id, (this.weaponShotCounts.get(w.id) ?? 0) + 1);
      }
    }

    // 1b) lantern: kreisende Lichter treffen laufend (v1 updateOrbs).
    if (this.combatMode === "player") this.stepLanternOrbits(dt);

    // 2) Projektile steppen.
    for (const p of this.projectiles) {
      if (!p.active) continue;
      const tgt = p.target && p.target.alive ? p.target : null;
      const r = stepProjectileKinematics(p.x, p.y, p.vx, p.vy, p.life, {
        dt,
        hasTarget: tgt !== null,
        targetX: tgt?.x ?? 0,
        targetY: tgt?.y ?? 0,
        weaponId: p.weaponId,
      });
      p.x = r.x;
      p.y = r.y;
      p.vx = r.vx;
      p.vy = r.vy;
      p.life = r.life;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      // SICHT-Schuss (K7): reine Render-Anzeige — keine Kollision, kein
      // Schaden, kein Treffer-Event. Er fliegt nur seine 0,1 s aus.
      if (p.visual) continue;
      // Fester Ort: Projektile bleiben an grossen Hindernissen haengen
      // (GAME.md nennt keine Ausnahme; Regel gilt fuer beide Seiten).
      if (this.ortRuntime && this.ortRuntime.blocksProjectileAtPx(p.x, p.y)) {
        p.active = false;
        continue;
      }
      // Gegner-Treffer (SpatialHash-Kandidaten, out-Array statt Allokat).
      const candidates = this.hash.queryCircle(p.x, p.y, p.radius, this.combatScratch);
      for (let c = 0; c < candidates.length && p.active; c++) {
        const e = candidates[c];
        // alive/hp-Check fängt auch Leichen im SELBEN Tick (der Hash hält den
        // Kandidaten bis zum nächsten rebuild — Reviewer sollte 2): ein
        // früheres Projektil kann e in diesem Schritt bereits getötet haben.
        if (!e.alive || e.hp <= 0 || p.hits.includes(e.uid)) continue;
        if (!projectileOverlapsEnemy(p.x, p.y, p.radius, e.x, e.y, Math.max(e.radius, e.bodyRadiusPx))) continue;
        const d = damageFor(p.damage, false, 0, this.combatRng.next());
        e.hp -= d.finalDamage;
        this.addDamage(p.weaponKey, d.finalDamage);
        if (this.fullGame && p.weaponKey === "phoenix") {
          this.phoenixExplode(p.x, p.y, p.damage);
          p.active = false;
        }
        // Tod SOFORT markieren (nicht erst in der Compaction) — sonst trifft
        // ein folgendes Projektil desselben Ticks die Leiche und verbraucht
        // Pierce/hit-Set (Reviewer sollte 2).
        if (e.hp <= 0) {
          e.alive = false;
          e.deathKind = deathKindForWeapon(p.weaponKey) || deathKindForWeapon(p.weaponId);
        }
        // K1 (hitstop-lokal): DER Impact-Hook — Boss kommt unten, hier Elite/Evo.
        this.requestImpactHitStop(false, e.elite, p.evo);
        // HIT-Anschluss (Lane m11-render3d-hit-live-bind K2): nur der
        // UEBERLEBTE Treffer wird gemeldet (v1: kill = DEATH, kein HIT).
        if (e.hp > 0) this.emitHit(e, d.finalDamage, p.weaponId);
        if (p.knockback > 0) {
          const kb = projectileKnockback(
            p.x, p.y, e.x, e.y, p.knockback,
            ENEMY_LIST[e.defIndex].hp,
          );
          e.vx += kb.vx;
          e.vy += kb.vy;
        }
        if (p.slow > 0) {
          e.slowFactor = Math.max(e.slowFactor, p.slow);
          e.slowTimer = Math.max(e.slowTimer, 1);
        }
        // K452: Mira Hauptwaffe (Glutfunke/Phoenix) laesst den getroffenen
        // Gegner 50 ms stehen (kleiner, spuerbarer Trefferhalt).
        if (p.weaponId === "ember" && e.hp > 0) {
          e.freezeTimer = Math.max(e.freezeTimer, 0.05);
        }
        if (p.freeze > 0) e.freezeTimer = Math.max(e.freezeTimer, p.freeze);
        p.hits.push(e.uid);
        if (p.pierce > 0) p.pierce--;
        else p.active = false;
      }
      // Boss-Treffer (6 Slots, Boss-Enrage über BindBoss.age).
      for (let i = 0; i < BOSS_COUNT && p.active; i++) {
        const b = this.bossState[i];
        if (!b || !b.alive || p.hitBoss === i) continue;
        if (this.bossUnverwundbar(i, b)) continue;
        if (!projectileOverlapsEnemy(p.x, p.y, p.radius, b.x, b.y, Math.max(BOSS_HIT_RADIUS_PX, enemyBodyRadiusPx(BOSSES[i].id)))) continue;
        const d = damageFor(p.damage, true, b.age, this.combatRng.next());
        b.hp -= d.finalDamage;
        this.addDamage(p.weaponKey, d.finalDamage);
        if (this.fullGame && p.weaponKey === "phoenix") {
          this.phoenixExplode(p.x, p.y, p.damage);
          p.active = false;
        }
        // K1 (hitstop-lokal): Boss-Treffer ist immer ein Wucht-Treffer.
        this.requestImpactHitStop(true, false, p.evo);
        p.hitBoss = i;
        if (p.pierce > 0) p.pierce--;
        else p.active = false;
      }
    }

    // 2b) Phoenix-Brandflaechen (nur fullGame): Schaden alle 0,5 s im Radius.
    if (this.fullGame && this.burnAreas.length > 0) {
      for (let i = this.burnAreas.length - 1; i >= 0; i--) {
        const b = this.burnAreas[i];
        b.timer -= dt;
        b.tickTimer -= dt;
        if (b.tickTimer <= 0) {
          b.tickTimer += 0.5;
          for (const e of this.entities) {
            if (!e.alive || e.hp <= 0) continue;
            const rr = b.radius + Math.max(e.radius, e.bodyRadiusPx);
            if ((e.x - b.x) ** 2 + (e.y - b.y) ** 2 > rr * rr) continue;
            const d = damageFor(b.damage, false, 0, this.combatRng.next());
            e.hp -= d.finalDamage;
            this.addDamage("phoenix", d.finalDamage);
            if (e.hp <= 0) { e.alive = false; e.deathKind = 1; }
            else this.emitHit(e, d.finalDamage, "ember");
          }
          for (let bi = 0; bi < BOSS_COUNT; bi++) {
            const bs = this.bossState[bi];
            if (!bs || !bs.alive || bs.hp <= 0) continue;
            if (this.bossUnverwundbar(bi, bs)) continue;
            const rr = b.radius + Math.max(BOSS_HIT_RADIUS_PX, enemyBodyRadiusPx(BOSSES[bi].id));
            if ((bs.x - b.x) ** 2 + (bs.y - b.y) ** 2 > rr * rr) continue;
            const d = damageFor(b.damage, true, bs.age, this.combatRng.next());
            bs.hp -= d.finalDamage;
            this.addDamage("phoenix", d.finalDamage);
            if (bs.hp <= 0) { bs.hp = 0; bs.alive = false; }
          }
        }
        if (b.timer <= 0) this.burnAreas.splice(i, 1);
      }
    }

    // 3a) Gegner-Tode → Gems (ein RNG-Wurf je Tod, Elite +2 large) + kompakt.
    const splitParents: BindEnemy[] = [];
    let w = 0;
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (e.alive && e.hp > 0) {
        this.entities[w++] = e;
        continue;
      }
      this.pushDying(e);
      this.kills++;
      if (e.uid === this.waechterUid) {
        // K538 Gruft: der starke Waechter laesst seine Gabe fallen.
        this.waechterUid = -1;
        this.spawnHealPickup(e.x, e.y);
        for (let g = 0; g < 3; g++) this.gems.drop(e.x, e.y, "large", this.combatRng);
      }
      if (this.fullGame) {
        if (e.elite) this.spawnHealPickup(e.x, e.y);
        else if (++this.killHealCounter >= 40) {
          this.killHealCounter = 0;
          this.spawnHealPickup(e.x, e.y);
        }
      }
      const sizes = gemSizesForDeath(this.combatRng, e.elite);
      for (const size of sizes) {
        // M2-Spielstart: erste 25 s nur kleine Kristalle (kein Gluecks-Large
        // mit Doppel-Level-up nach 1,5 s; erstes Level-up ~10-20 s).
        const dropSize = this.fullGame && elapsed < 25 && size !== "small" ? "small" : size;
        this.gems.drop(e.x, e.y, dropSize, this.combatRng);
      }
      if (this.fullGame && e.splitDepth < 2 && ENEMY_LIST[e.defIndex].archetype === "splitter") {
        splitParents.push(e);
      }
    }
    this.entities.length = w;
    this.soa.count = w;
    // Splitter teilen sich beim Tod in zwei kleinere Kinder (max. 2 Generationen).
    for (let s = 0; s < splitParents.length; s++) {
      const parent = splitParents[s];
      const def = ENEMY_LIST[parent.defIndex];
      for (let k = 0; k < 2; k++) {
        if (this.entities.length >= ENEMY_SOA_CAPACITY) break;
        const a = (k / 2) * Math.PI * 2 + parent.uid * 0.7;
        this.spawnAt(def.id as EnemyId, parent.x + Math.cos(a) * 10, parent.y + Math.sin(a) * 10, parent.elite);
        const child = this.entities[this.entities.length - 1];
        child.splitDepth = parent.splitDepth + 1;
        child.hp = Math.max(1, Math.round(child.hp * 0.5));
        child.radius = Math.max(4, child.radius * 0.8);
        child.damage = Math.max(1, Math.round(child.damage * 0.7));
      }
    }
    if (splitParents.length > 0) this.resolveRingSeparation();
    // Mirror-Konsistenz nach der Compaction (Reviewer sollte 1): die SoA-Slots
    // wurden im Bewegungs-Loop in VOR-Kompaktions-Reihenfolge befüllt — ohne
    // Auffrischung würde mirrorRenderView (derselbe Tick) die Leiche an ihrer
    // Todesposition rendern und den Nachfolger auf ihre Position springen
    // lassen (Geist-Render, das das PARK_M-Parking verhindern soll). Nach dem
    // Kompaktieren tragen die Slots 0..w-1 exakt die kompakten Entities.
    for (let i = 0; i < w; i++) {
      const e = this.entities[i];
      this.soa.refreshFrom(i, e, e.defIndex);
    }

    // 3b) Boss-Tode → Beleg-Zähler; Belohnung (Truhe/Dämmerung) fuer die
    // 3 Auftritts-Bosse erst nach dem 2,0-s-Tod in Stufen (K448).
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || b.defeated || b.hp > 0) continue;
      b.defeated = true;
      b.alive = false;
      this.kills++;
      this.bossesDefeatedCount++;
      this.bossDefeatLog.push({ index: i, at: Math.round(elapsed * 100) / 100 });
      if (bossHatAuftritt(i)) {
        b.todTimer = BOSS_TOD_S;
      } else {
        this.releaseBossReward(i, b, elapsed);
      }
      this.mirrorBosses();
    }
    // K448: faellige Belohnungen nach dem Tod in Stufen (2,0 s).
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || !b.defeated || !(b.todTimer && b.todTimer > 0)) continue;
      b.todTimer -= dt;
      if (b.todTimer <= 0) {
        b.todTimer = 0;
        this.releaseBossReward(i, b, elapsed);
        this.mirrorBosses();
      }
    }

    // 4) Gems steppen → Sammlung über den echten XP-Pfad (LEVEL_UP-Ring).
    //    BUCHHALTUNGS-FIX (m11-render3d-entry-spielerkampf K4): der Scratch
    //    wird von GemDirectorSoA.step nur bis `n` überschrieben, seine LÄNGE
    //    bleibt aber der historische Höchststand. Ohne Leeren wurde der letzte
    //    Sammelwert JEDEN Tick erneut gutgeschrieben (Messung: 5546 Grants /
    //    11 122 XP statt 5 Grants / 10 XP in 2 Minuten — der Spieler-Build
    //    sprang dadurch in 30 s auf L8/3 Waffen und one-shottete wieder alles).
    this.gemCollects.length = 0;
    // fullGame: XP-Kristalle nur mit Bewegungs-Eingabe (oder gutem Bot)
    // einsammeln (x1.33 Radius) — "Bewegen lernt man, weil Licht daneben
    // liegt": ein stehender Spieler ohne Eingabe saugt nichts an und stirbt
    // ziellos in 2-5 min; wer sich bewegt (auch ein Novize) bekommt das
    // 15-25-s-Level-up-Fenster. Heil-Essen bleibt beim engeren Radius.
    const movingInput = this.botMode === "good"
      || (this.manualTakeover && (this.inputX !== 0 || this.inputZ !== 0));
    const gemRadius = !this.fullGame
      ? this.pickupRadiusPx
      : movingInput ? this.pickupRadiusPx * (3.2 / 2.4) : 0;
    // fullGame: ohne Bewegungs-Eingabe auch keine Direkt-Aufnahme (<10 px);
    // der Bestands-/Test-Pfad (nicht fullGame) sammelt unveraendert.
    const collectDist = !this.fullGame || movingInput ? 10 : 0;
    const res = this.gems.step(dt, this.px, this.py, gemRadius, this.gemCollects, collectDist);
    // K341 R2: +15 % Erfahrung je Gegner im vollen Spiel fuer laufende Spieler
    // (guter Bot/Mensch); der stehende schwache Bot sammelt nicht und bleibt
    // beim alten XP-Stand (Balance-Todeszeit unveraendert).
    const xpMul = this.fullGame && movingInput ? FULL_GAME_XP_MUL : 1;
    let xp = res.grantedPendingXp * xpMul;
    for (let i = 0; i < res.collects.length; i++) xp += res.collects[i].value * xpMul;
    if (xp > 0) this.grantXp(xp);
  }

  /**
   * Direkt-Treffer einer v1-Waffe ohne Projektil (K2): alle lebenden Gegner im
   * Wirkradius um den SPIELER nehmen sofort Schaden.
   *  - "flail": Sektor ±`FLAIL_HALF_ARC_RAD` (π/2.2) um die Blickachse
   *    (`count>=2` = zweiter Bogen um +π, v1 L5 "beidseitig").
   *  - "frost": Puls im Kreis, Slow/Freeze aus der v1-Stufe.
   *  - "lantern": kreisende Lichter = Orbit-Radius der Stufe um den Spieler.
   *  - "storm": Blitzschlag auf die `count` NÄCHSTEN Gegner im Bild (Reichweite
   *    = halbe Bilddiagonale des Sichtfelds; Ketten-Sprünge der v1-Daten sind
   *    im Bind-Interim nicht portiert — Doku).
   * Bosse im Radius ebenfalls (außer storm). Rückgabe = Trefferzahl (0 → Timer
   * bleibt 0, Retry-Tick wie beim Projektil-Pfad). Kein RNG-Zug ohne Treffer.
   */
  private fireDirectWeapon(w: BindWeapon, behavior: string): number {
    const halfCircle = behavior === "flail";
    const r = w.radius;
    if (!(r > 0)) return 0;
    // Zornpendel (Evo, v1 fireFlail `evolved`): voller Bogen PI, immer ein Schwung.
    const wrath = w.id === "wrath_pendulum";
    const bothSides = wrath || (halfCircle && w.count >= 2);
    const lookAngle = Math.atan2(this.lookY, this.lookX);
    let hits = 0;

    for (const e of this.entities) {
      if (!e.alive || e.hp <= 0) continue;
      const dx = e.x - this.px;
      const dy = e.y - this.py;
      const d2 = dx * dx + dy * dy;
      const reach = r + Math.max(e.radius, e.bodyRadiusPx);
      if (d2 > reach * reach) continue;
      if (halfCircle && !wrath && !flailHitsArc(dx, dy, lookAngle, bothSides)) continue;
      if (halfCircle && wrath && angleDiffRad(Math.atan2(dy, dx), lookAngle) > Math.PI) continue;
      this.hitEnemyDirect(e, w);
      hits++;
    }

    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || !b.alive || b.hp <= 0) continue;
      const dx = b.x - this.px;
      const dy = b.y - this.py;
      const d2 = dx * dx + dy * dy;
      const reach = r + Math.max(BOSS_HIT_RADIUS_PX, enemyBodyRadiusPx(BOSSES[i].id));
      if (d2 > reach * reach) continue;
      if (halfCircle && !wrath && !flailHitsArc(dx, dy, lookAngle, bothSides)) continue;
      const d = damageFor(w.damage, true, b.age, this.combatRng.next());
      b.hp -= d.finalDamage;
      this.addDamage(w.id, d.finalDamage);
      // K1 (hitstop-lokal): Direkt-Waffen-Bosszweig trifft Bosse HIER (nicht
      // ueber hitBossDirect) — der Impact-Hook gehoert an jeden Boss-Treffer.
      this.requestImpactHitStop(true, false, this.isEvolutionWeapon(w));
      if (b.hp <= 0) {
        b.hp = 0;
        b.alive = false;
      }
      hits++;
    }
    if (hits > 0) this.mirrorBosses();
    return hits;
  }

  /**
   * v1 `CombatSystem.fireStorm` (K2): `count` Blitze auf zufällige Gegner in der
   * v1-Zielbox (|dx| < 290, |dy| < 190 um den Spieler), ab Stufe 4 Kettenblitz
   * (Sprung zum nächsten noch nicht getroffenen Gegner im 110-px-Radius,
   * 0,75× Schaden, max. 8 Sprünge).
   *
   * Abweichung (dokumentiert): v1 fällt ohne Gegner im Bild auf ALLE Gegner
   * zurück — im Bind-Pfad wuerde das Offscreen-Kills erzeugen (Gate: <= 30 %).
   * Ohne Ziel in der Box feuert der Blitz nicht (Timer bleibt 0, Retry).
   * Die Zielwahl zieht EINEN combatRng-Zug je Blitz (v1 `rng.pick`), damit der
   * Wellen-Strom bitgleich bleibt.
   */
  private fireStorm(w: BindWeapon): number {
    const pool = this.stormScratch;
    pool.length = 0;
    for (const e of this.entities) {
      if (!e.alive || e.hp <= 0) continue;
      if (Math.abs(e.x - this.px) >= STORM_VIEW_HALF_W_PX) continue;
      if (Math.abs(e.y - this.py) >= STORM_VIEW_HALF_H_PX) continue;
      pool.push(e);
    }
    // v1 fuehrt Bosse im SELBEN Gegner-Pool (BossSystem spawnt sie als
    // enemy.boss, Run.ts uebergibt `this.enemies.active`) — ein storm-Build
    // muss Bosse treffen koennen, sonst ist der Bosskampf ungewinnbar.
    const bossPool = this.stormBossScratch;
    bossPool.length = 0;
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || !b.alive || b.hp <= 0) continue;
      if (Math.abs(b.x - this.px) >= STORM_VIEW_HALF_W_PX) continue;
      if (Math.abs(b.y - this.py) >= STORM_VIEW_HALF_H_PX) continue;
      bossPool.push(i);
    }
    const total = pool.length + bossPool.length;
    if (total === 0) return 0;
    const count = Math.max(1, w.count);
    const chain = Math.max(0, Math.min(w.chain, STORM_CHAIN_MAX_JUMPS));
    const hitKeys = this.stormHit;
    let hits = 0;
    for (let i = 0; i < count; i++) {
      const pick = Math.floor(this.combatRng.next() * total);
      let cx = 0;
      let cy = 0;
      let hasCenter = false;
      if (pick < pool.length) {
        const target = pool[pick];
        if (target && target.alive && target.hp > 0) {
          cx = target.x;
          cy = target.y;
          hasCenter = true;
        }
      } else {
        const bi = bossPool[pick - pool.length];
        const b = this.bossState[bi];
        if (b && b.alive && b.hp > 0) {
          cx = b.x;
          cy = b.y;
          hasCenter = true;
        }
      }
      if (!hasCenter) continue;
      // K27: Flaechenwirkung 2,0 m um den Einschlag (alle Gegner/Bosse im Kreis).
      hitKeys.length = 0;
      const before = hits;
      for (const e of this.entities) {
        if (!e.alive || e.hp <= 0) continue;
        const rr = STORM_RADIUS_PX + Math.max(e.radius, e.bodyRadiusPx);
        if ((e.x - cx) ** 2 + (e.y - cy) ** 2 > rr * rr) continue;
        if (hitKeys.includes(e.uid)) continue;
        hitKeys.push(e.uid);
        this.hitEnemyDirect(e, w);
        hits++;
      }
      for (let bi = 0; bi < BOSS_COUNT; bi++) {
        const b = this.bossState[bi];
        if (!b || !b.alive || b.hp <= 0) continue;
        const rr = STORM_RADIUS_PX + Math.max(BOSS_HIT_RADIUS_PX, enemyBodyRadiusPx(BOSSES[bi].id));
        if ((b.x - cx) ** 2 + (b.y - cy) ** 2 > rr * rr) continue;
        const key = BOSS_STORM_HIT_KEY(bi);
        if (hitKeys.includes(key)) continue;
        hitKeys.push(key);
        this.hitBossDirect(b, w);
        hits++;
      }
      if (hits === before) continue;
      this.pushStormEvent(cx, cy, 0, 0, false);
      let lastX = cx;
      let lastY = cy;
      for (let jump = 0; jump < chain; jump++) {
        let nextEnemy: BindEnemy | null = null;
        let nextBoss = -1;
        let best = STORM_CHAIN_RANGE_PX * STORM_CHAIN_RANGE_PX;
        for (const e of this.entities) {
          if (!e.alive || e.hp <= 0 || hitKeys.includes(e.uid)) continue;
          const d2 = (e.x - lastX) ** 2 + (e.y - lastY) ** 2;
          if (d2 < best) {
            best = d2;
            nextEnemy = e;
            nextBoss = -1;
          }
        }
        for (let bi = 0; bi < BOSS_COUNT; bi++) {
          const b = this.bossState[bi];
          if (!b || !b.alive || b.hp <= 0) continue;
          const key = BOSS_STORM_HIT_KEY(bi);
          if (hitKeys.includes(key)) continue;
          const d2 = (b.x - lastX) ** 2 + (b.y - lastY) ** 2;
          if (d2 < best) {
            best = d2;
            nextEnemy = null;
            nextBoss = bi;
          }
        }
        if (nextBoss >= 0) {
          const b = this.bossState[nextBoss]!;
          this.hitBossDirect(b, w, STORM_CHAIN_DAMAGE_MUL);
          hitKeys.push(BOSS_STORM_HIT_KEY(nextBoss));
          this.pushStormEvent(b.x, b.y, lastX, lastY, true);
          lastX = b.x;
          lastY = b.y;
          hits++;
        } else if (nextEnemy) {
          this.hitEnemyDirect(nextEnemy, w, STORM_CHAIN_DAMAGE_MUL);
          hitKeys.push(nextEnemy.uid);
          this.pushStormEvent(nextEnemy.x, nextEnemy.y, lastX, lastY, true);
          lastX = nextEnemy.x;
          lastY = nextEnemy.y;
          hits++;
        } else {
          break;
        }
      }
    }
    return hits;
  }

  private pushStormEvent(x: number, y: number, fromX: number, fromY: number, chain: boolean): void {
    if (this.stormEvents.length >= STORM_EVENT_CAP) this.stormEvents.shift();
    this.stormEvents.push({ tick: this.tick.value, x, y, fromX, fromY, chain });
  }

  /**
   * v1 `CombatSystem.fireLantern` (K2): zuendet `count` kreisende Lichter
   * (Orbit-Radius aus der Stufe, Standzeit `duration`). Der Schaden kommt NICHT
   * beim Zuenden, sondern laufend in `stepLanternOrbits` (v1 updateOrbs).
   */
  private fireLanternOrbs(w: BindWeapon): number {
    if (!w.orbHits) w.orbHits = new Map();
    // v1 fireLantern: `state.orbTimeLeft = effectiveDuration(stats.duration, ctx.agg)`
    // — Standzeit traegt die Sanduhr. Ohne Aggregat (Bot/aus) Faktor 1,0 = Basis.
    w.orbTimeLeft = effectiveDuration(w.duration, this.playerAgg);
    w.orbDamage = w.damage;
    w.orbRadius = w.radius;
    return 1;
  }

  /**
   * v1 `CombatSystem.updateOrbs` (K2): die Lichter kreisen mit 2,1 rad/s
   * (Seelenleuchtfeuer 2,6) auf dem Orbit-Radius; ein Gegner ODER Boss im
   * 9-px-Umkreis eines Lichts nimmt Schaden, hoechstens alle 0,3 s (v1
   * orbHitAt je Ziel). Bosse liegen in v1 im selben Gegner-Pool, deshalb
   * treffen die Lichter sie mit (Boss-Trefferradius BOSS_HIT_RADIUS_PX).
   */
  private stepLanternOrbits(dt: number): void {
    const clock = this.tick.value * SIM_TICK_STEP;
    for (const w of this.weapons) {
      // NaN-sicher: Test-/Fremd-Weapons ohne Orbit-Zustand haben kein Licht.
      if (!(w.orbTimeLeft > 0) || !w.orbHits) continue;
      w.orbTimeLeft = Math.max(0, w.orbTimeLeft - dt);
      if (w.orbHits.size > 256) {
        for (const [uid, until] of w.orbHits) if (until < clock) w.orbHits.delete(uid);
      }
      const evolved = w.id === "soul_beacon";
      const speed = evolved ? SOUL_BEACON_ORBIT_SPEED_RAD_S : LANTERN_ORBIT_SPEED_RAD_S;
      const orbRadius = w.orbRadius + (evolved ? SOUL_BEACON_RADIUS_BONUS_PX : 0);
      const damage = w.orbDamage > 0 ? w.orbDamage : w.damage;
      const n = Math.max(1, w.count);
      for (let i = 0; i < n; i++) {
        const a = clock * speed + (i / n) * Math.PI * 2;
        const ox = this.px + Math.cos(a) * orbRadius;
        const oy = this.py + Math.sin(a) * orbRadius;
        for (const e of this.entities) {
          if (!e.alive || e.hp <= 0) continue;
          const rr = Math.max(e.radius, e.bodyRadiusPx) + LANTERN_ORB_HIT_RADIUS_PX;
          if ((e.x - ox) ** 2 + (e.y - oy) ** 2 > rr * rr) continue;
          const next = w.orbHits.get(e.uid) ?? 0;
          if (clock < next) continue;
          w.orbHits.set(e.uid, clock + LANTERN_HIT_COOLDOWN_S);
          // v1 trifft mit `state.orbDamage` UNGERUNDET.
          this.hitEnemyDirect(e, w, 1, damage, false);
        }
        for (let bi = 0; bi < BOSS_COUNT; bi++) {
          const b = this.bossState[bi];
          if (!b || !b.alive || b.hp <= 0) continue;
          const rr = Math.max(BOSS_HIT_RADIUS_PX, enemyBodyRadiusPx(BOSSES[bi].id)) + LANTERN_ORB_HIT_RADIUS_PX;
          if ((b.x - ox) ** 2 + (b.y - oy) ** 2 > rr * rr) continue;
          const key = BOSS_STORM_HIT_KEY(bi);
          const next = w.orbHits.get(key) ?? 0;
          if (clock < next) continue;
          w.orbHits.set(key, clock + LANTERN_HIT_COOLDOWN_S);
          this.hitBossDirect(b, w, 1, damage, false);
        }
      }
    }
  }

  /**
   * v1 `CombatSystem.updateWinter` (Ewiger Winter) im Bind-Pfad: Dauer-Aura um
   * den Spieler statt frost-Puls. Alle Werte v1-Literale (CombatSystem.ts:823-837):
   *  - Tick alle 0,4 s (`state.auraTick = 0.4`, Start 0 → erster Tick sofort),
   *  - Tick-Schaden = max(1, round(damage × 0,28)),
   *  - Slow-Faktor der Stufe mit 1,0 s Timer, Freeze 0,18 s,
   *  - Radius der Stufe (+ Gegner-Radius, `effRadius` steckt schon in `w.radius`).
   * Bosse liegen in v1 im selben Gegner-Pool und nehmen den Tick mit (Bind-Bosse
   * fuehren keine Slow/Frost-Zustände — dokumentiert). Kein Knockback.
   */
  private stepWinterAura(w: BindWeapon, dt: number): void {
    const r = w.radius;
    if (!(r > 0)) return;
    // Beleg-Zaehler: Aura "aktiv" = mindestens ein lebendes Ziel im Radius.
    let hasTarget = false;
    for (const e of this.entities) {
      if (!e.alive || e.hp <= 0) continue;
      const reach = r + Math.max(e.radius, e.bodyRadiusPx);
      if ((e.x - this.px) ** 2 + (e.y - this.py) ** 2 <= reach * reach) { hasTarget = true; break; }
    }
    if (!hasTarget) {
      for (let i = 0; i < BOSS_COUNT; i++) {
        const b = this.bossState[i];
        if (!b || !b.alive || b.hp <= 0) continue;
        const reach = r + Math.max(BOSS_HIT_RADIUS_PX, enemyBodyRadiusPx(BOSSES[i].id));
        if ((b.x - this.px) ** 2 + (b.y - this.py) ** 2 <= reach * reach) { hasTarget = true; break; }
      }
    }
    if (hasTarget) this.winterAuraActiveTicks++;

    w.auraTick -= dt;
    if (w.auraTick > 0) return;
    // v1 setzt `state.auraTick = 0.4` und laesst den Gleitkomma-Rest liegen — bei
    // fixen 1/60-Schritten feuert der Tick dadurch erst nach 25 Ticks (0,4167 s).
    // Der Bind traegt den Rest weiter (`+= 0.4`), damit die dokumentierte
    // 0,4-s-Kadenz (24 Ticks) driftfrei bleibt (v1-Nominalwert; v1 laeuft mit
    // variabler Frame-Zeit, dort gibt es diesen Artefakt-Schritt nicht).
    w.auraTick += WINTER_AURA_TICK_S;
    this.winterAuraTicks++;
    this.weaponShotCounts.set(w.id, (this.weaponShotCounts.get(w.id) ?? 0) + 1);
    // Sicht-Anschluss wie bei den Direkt-Waffen: EIN inerter SICHT-Schuss je
    // Aura-Tick, damit der 3D-VFX-Pfad (main.ts-Tracker → weaponsVfx "cloud")
    // die ewige Winter-Aura zeigt. `visual = true`: keine Kollision, kein
    // Schaden, kein RNG — reine Render-Anzeige (v1 spawnt je Tick ring_frost).
    this.spawnShotVisual(w);
    // w.damage ist bereits effektiv (Rebuild); v1 rundet den Tick aus dem
    // Stufenwert (round(damage*0,28)) — bei damagePct 0 bitgleich 15.
    const tickDamage = Math.max(1, Math.round(w.damage * WINTER_AURA_DAMAGE_MUL));
    let anyHit = false;
    for (const e of this.entities) {
      if (!e.alive || e.hp <= 0) continue;
      const reach = r + Math.max(e.radius, e.bodyRadiusPx);
      if ((e.x - this.px) ** 2 + (e.y - this.py) ** 2 > reach * reach) continue;
      e.slowFactor = Math.max(e.slowFactor, w.slow);
      e.slowTimer = Math.max(e.slowTimer, WINTER_AURA_SLOW_TIME_S);
      e.freezeTimer = Math.max(e.freezeTimer, WINTER_AURA_FREEZE_S);
      const d = damageFor(tickDamage, false, 0, this.combatRng.next());
      e.hp -= d.finalDamage;
      this.addDamage(w.id, d.finalDamage);
      if (e.hp <= 0) { e.alive = false; e.deathKind = 2; }
      if (e.hp > 0) this.emitHit(e, d.finalDamage, w.weaponId);
      anyHit = true;
    }
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || !b.alive || b.hp <= 0) continue;
      const reach = r + Math.max(BOSS_HIT_RADIUS_PX, enemyBodyRadiusPx(BOSSES[i].id));
      if ((b.x - this.px) ** 2 + (b.y - this.py) ** 2 > reach * reach) continue;
      const d = damageFor(tickDamage, true, b.age, this.combatRng.next());
      b.hp -= d.finalDamage;
      this.addDamage(w.id, d.finalDamage);
      if (b.hp <= 0) { b.hp = 0; b.alive = false; }
      anyHit = true;
    }
    if (anyHit) {
      // EIN Impact-Request je Aura-Tick (nicht je Ziel): Hitstop-Feedback wie
      // der Direkt-Pfad, ohne bei 10 Zielen 10 Requests zu stapeln.
      this.requestImpactHitStop(false, false, true);
      this.mirrorBosses();
    }
  }

  /**
   * v1 `CombatSystem.fireThorn` (K2): Fächer aus `count` Dornen in
   * Blickrichtung (Gesamtspanne 0,85 rad), kein Homing, Pierce/Leben/Radius aus
   * der v1-Definition. Vorher feuerte thorn im Bind-Pfad als Homing-Salve auf
   * den naechsten Gegner (K0: 80/80 Projektile mit Ziel-Anker, Ø 288,8 px).
   */
  private fireThornFan(w: BindWeapon): number {
    const count = Math.max(1, w.count);
    // thorn_storm (Evo) feuert den Kranz 360° (v1 fireThornStorm), die Basis
    // thorn den Fächer in Blickrichtung.
    const ring = w.id === "thorn_storm";
    const base = Math.atan2(this.lookY, this.lookX);
    // v1-Spanne 0,85 rad bei ungerader Anzahl; bei gerader Anzahl engerer
    // Schritt, damit die Mitte (Blickachse) nicht zwischen zwei Dornen faellt.
    const step = ring
      ? (Math.PI * 2) / count
      : THORN_FAN_SPREAD_RAD / Math.max(1, count % 2 === 1 ? count - 1 : count);
    let fired = 0;
    const spec = ring ? THORN_STORM_SPEC : THORN_SPEC;
    // v1 fireThornStorm setzt pierce 999 unabhaengig von der Stufe.
    const firedWeapon = ring ? { ...w, pierce: THORN_STORM_PIERCE } : w;
    for (let i = 0; i < count; i++) {
      const angle = ring
        ? base + i * step
        : base + (i - (count - 1) / 2) * step;
      if (this.spawnProjectile(firedWeapon, angle, null, spec)) fired++;
    }
    return fired;
  }

  /** Ein Gegner-Treffer des Direkt-Pfads (Schaden, Knockback, Slow/Freeze). */
  private hitEnemyDirect(
    e: BindEnemy,
    w: BindWeapon,
    damageMul = 1,
    damageOverride?: number,
    round = true,
  ): void {
    const raw = damageOverride !== undefined ? damageOverride : w.damage * damageMul;
    // v1 rundet NUR den Ketten-Sprungschaden (Math.round(damage * 0.75));
    // Basis- und Orbit-Schaden laufen ungerundet (state.orbDamage).
    const dmg = round && (damageOverride !== undefined || damageMul !== 1) ? Math.round(raw) : raw;
    const d = damageFor(dmg, false, 0, this.combatRng.next());
    e.hp -= d.finalDamage;
    this.addDamage(w.id, d.finalDamage);
    if (e.hp <= 0) {
      e.alive = false;
      e.deathKind = deathKindForWeapon(w.id) || deathKindForWeapon(w.weaponId);
    }
    // K1 (hitstop-lokal): Direkt-Treffer — Elite oder Evolutions-Einschlag.
    this.requestImpactHitStop(false, e.elite, this.isEvolutionWeapon(w));
    // HIT-Anschluss (K2): Direkt-Waffen (flail/frost/storm/lantern) melden wie
    // der Projektil-Pfad jeden ueberlebten Treffer mit ihrer Basis-Waffen-Id.
    if (e.hp > 0) this.emitHit(e, d.finalDamage, w.weaponId);
    if (w.knockback > 0) {
      const kb = projectileKnockback(
        this.px, this.py, e.x, e.y, w.knockback,
        ENEMY_LIST[e.defIndex].hp,
      );
      e.vx += kb.vx;
      e.vy += kb.vy;
    }
    if (w.slow > 0) {
      e.slowFactor = Math.max(e.slowFactor, w.slow);
      // v1 fireFrost haelt den Slow-Timer auf einem LITERAL 1,4 s
      // (src/systems/CombatSystem.ts:605) — die Sanduhr skaliert dort NUR den
      // Freeze (:599). Der Bind-Pfad skalierte beide; Paritaets-Luecke 1 der
      // Vorlane m11-render3d-waffen-dauer-mods ist damit geschlossen:
      // Slow-Dauer bleibt 1,4 s unabhaengig von durationPct und Evo-Slow-Wert.
      e.slowTimer = Math.max(e.slowTimer, FROST_SLOW_TIME_S);
    }
    if (w.freeze > 0) e.freezeTimer = Math.max(e.freezeTimer, w.freeze);
  }

  /**
   * Boss-Treffer des Direkt-Pfads (v1 fuehrt Bosse im Gegner-Pool, deshalb
   * treffen storm-Ketten und lantern-Orbits sie mit). Schaden ueber
   * `damageFor` mit Enrage-Alter wie im Projektil-Pfad.
   */
  private hitBossDirect(
    b: BindBoss,
    w: BindWeapon,
    damageMul = 1,
    damageOverride?: number,
    round = true,
  ): void {
    const raw = damageOverride !== undefined ? damageOverride : w.damage * damageMul;
    const dmg = round && damageMul !== 1 ? Math.round(raw) : raw;
    const d = damageFor(dmg, true, b.age, this.combatRng.next());
    b.hp -= d.finalDamage;
    this.addDamage(w.id, d.finalDamage);
    // K1 (hitstop-lokal): Boss-Treffer (Direkt-Pfad) — Wucht-Treffer.
    this.requestImpactHitStop(true, false, this.isEvolutionWeapon(w));
    if (b.hp <= 0) {
      b.hp = 0;
      b.alive = false;
    }
    this.mirrorBosses();
  }

  /**
   * Feuert eine Salve: Ziel = nächster lebender Gegner (linear, deterministisch);
   * Boss-Fokus wie v1 (bossNearbyInRadius, 320 px) für das ERSTE Projektil je
   * Salve. Kein Ziel → 0 (kein RNG-Verbrauch, Timer-Retry nächster Tick).
   * Liefert die Anzahl gespawnter Projektile.
   */
  /** Liegt der Gegner im Sichtfeld-Anker (logischer Screen um den Spieler)? */
  private enemyInView(e: BindEnemy, margin = 1): boolean {
    return (
      Math.abs(e.x - this.px) <= (GAME_WIDTH / 2) * margin
      && Math.abs(e.y - this.py) <= (GAME_HEIGHT / 2) * margin
    );
  }

  /**
   * K303: nur lesende Vorschau "Waffe X feuert in t s, Ziel Y" fuer die
   * Zauber-Gesten der Ansicht. Kein RNG-Zug, keine Zustandsaenderung.
   */
  readWeaponCastPreview(): readonly WeaponCastPreview[] {
    const out = this.castPreviewBuf;
    let n = 0;
    for (let i = 0; i < this.weapons.length; i++) {
      const w = this.weapons[i];
      const def = (WEAPONS as Record<string, WeaponDef | undefined>)[w.weaponId];
      const behavior = def?.behavior ?? "ember";
      const gesture: CastGestureKind = gestureKindForCast(w.id, w.weaponId, behavior);
      const info = this.previewTarget(w, behavior);
      let e = out[n];
      if (!e) {
        e = { id: w.id, weaponId: w.weaponId, gesture, timer: 0, hasTarget: false, targetX: 0, targetZ: 0, shotCount: 0 };
        out[n] = e;
      }
      e.id = w.id;
      e.weaponId = w.weaponId;
      e.gesture = gesture;
      const rawTimer = w.id === WINTER_AURA_ID ? w.auraTick : w.timer;
      e.timer = rawTimer > 0 ? rawTimer : 0;
      e.hasTarget = info.hasTarget;
      e.targetX = info.targetX;
      e.targetZ = info.targetZ;
      e.shotCount = this.weaponShotCounts.get(w.id) ?? 0;
      n++;
    }
    out.length = n;
    return out;
  }

  private previewTarget(w: BindWeapon, behavior: string): { hasTarget: boolean; targetX: number; targetZ: number } {
    const nearEnemy = (margin: number): BindEnemy | null => {
      let best = Number.POSITIVE_INFINITY;
      let hit: BindEnemy | null = null;
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        if (!e.alive) continue;
        if (!this.enemyInView(e, margin)) continue;
        const d = (e.x - this.px) ** 2 + (e.y - this.py) ** 2;
        if (d < best) { best = d; hit = e; }
      }
      return hit;
    };
    const bossFocus = (): BindBoss | null => {
      for (let i = 0; i < BOSS_COUNT; i++) {
        const b = this.bossState[i];
        if (!b || !b.alive) continue;
        if ((b.x - this.px) ** 2 + (b.y - this.py) ** 2 <= BOSS_FOCUS_RADIUS_PX * BOSS_FOCUS_RADIUS_PX) return b;
      }
      return null;
    };
    if (behavior === "storm" || w.id === "thunder_seal") {
      let best = Number.POSITIVE_INFINITY;
      let tx = 0, ty = 0, found = false;
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        if (!e.alive || e.hp <= 0) continue;
        if (Math.abs(e.x - this.px) >= STORM_VIEW_HALF_W_PX) continue;
        if (Math.abs(e.y - this.py) >= STORM_VIEW_HALF_H_PX) continue;
        const d = (e.x - this.px) ** 2 + (e.y - this.py) ** 2;
        if (d < best) { best = d; tx = e.x; ty = e.y; found = true; }
      }
      for (let i = 0; i < BOSS_COUNT; i++) {
        const b = this.bossState[i];
        if (!b || !b.alive || b.hp <= 0) continue;
        if (Math.abs(b.x - this.px) >= STORM_VIEW_HALF_W_PX) continue;
        if (Math.abs(b.y - this.py) >= STORM_VIEW_HALF_H_PX) continue;
        const d = (b.x - this.px) ** 2 + (b.y - this.py) ** 2;
        if (d < best) { best = d; tx = b.x; ty = b.y; found = true; }
      }
      return found ? { hasTarget: true, targetX: pxToM(tx), targetZ: pxToM(ty) } : { hasTarget: false, targetX: 0, targetZ: 0 };
    }
    if (behavior === "lantern" || w.id === "soul_beacon") {
      const e = nearEnemy(1);
      if (e) return { hasTarget: true, targetX: pxToM(e.x), targetZ: pxToM(e.y) };
      // Ringe/Aura feuern auch ohne Gegner: Blickrichtung als Ziel halten.
      const ll = Math.hypot(this.lookX, this.lookY) || 1;
      return {
        hasTarget: true,
        targetX: pxToM(this.px + (this.lookX / ll) * 100),
        targetZ: pxToM(this.py + (this.lookY / ll) * 100),
      };
    }
    if (behavior === "frost" || behavior === "flail" || w.id === WINTER_AURA_ID || w.id === "wrath_pendulum") {
      const r = w.radius > 0 ? w.radius : 0;
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        if (!e.alive || e.hp <= 0) continue;
        const reach = r + Math.max(e.radius, e.bodyRadiusPx);
        if ((e.x - this.px) ** 2 + (e.y - this.py) ** 2 > reach * reach) continue;
        return { hasTarget: true, targetX: pxToM(e.x), targetZ: pxToM(e.y) };
      }
      for (let i = 0; i < BOSS_COUNT; i++) {
        const b = this.bossState[i];
        if (!b || !b.alive || b.hp <= 0) continue;
        const reach = r + Math.max(BOSS_HIT_RADIUS_PX, enemyBodyRadiusPx(BOSSES[i].id));
        if ((b.x - this.px) ** 2 + (b.y - this.py) ** 2 > reach * reach) continue;
        return { hasTarget: true, targetX: pxToM(b.x), targetZ: pxToM(b.y) };
      }
      return { hasTarget: false, targetX: 0, targetZ: 0 };
    }
    const margin = behavior === "ember" ? EMBER_VIEW_MARGIN : 1;
    const b = bossFocus();
    if (b) return { hasTarget: true, targetX: pxToM(b.x), targetZ: pxToM(b.y) };
    const e = nearEnemy(margin);
    if (e) return { hasTarget: true, targetX: pxToM(e.x), targetZ: pxToM(e.y) };
    return { hasTarget: false, targetX: 0, targetZ: 0 };
  }

  private fireWeapon(w: BindWeapon): number {
    // K2 (m11-render3d-entry-sicht-dichte): v1-Nahkampf/Puls-Waffen treffen im
    // Spielermodus DIREKT um den Spieler — kein Projektil, damit kein Treffer
    // vor dem Spawnring / außerhalb des Bildes. Bot/aus unverändert.
    if (this.combatMode === "player") {
      const def = (WEAPONS as Record<string, WeaponDef | undefined>)[w.weaponId];
      const behavior = def?.behavior;
      // K7: Direkt-Waffen tragen ihren Schuss-Effekt über einen inerten
      // SICHT-Schuss in den Renderer (main.ts-Tracker liest nur Projektile).
      if (behavior === "storm") {
        const n = this.fireStorm(w);
        if (n > 0) this.spawnShotVisual(w);
        return n;
      }
      if (behavior === "lantern") {
        const n = this.fireLanternOrbs(w);
        if (n > 0) this.spawnShotVisual(w);
        return n;
      }
      if (behavior === "thorn") return this.fireThornFan(w);
      if (behavior && DIRECT_HIT_WEAPON_BEHAVIORS.has(behavior)) {
        const n = this.fireDirectWeapon(w, behavior);
        // K1 (Lane m11-render3d-waffen-schuss-live): der Schwung/Puls IST der
        // Schuss. Mit Treffer trägt der bestehende Sicht-Schuss (Projektil-Pool
        // -> main.ts-Tracker) den Sprite; OHNE Treffer gab es bisher gar keinen
        // (K0: flail/frost 0 Sprites in 10 s Default-Lauf). Dann feuert ein
        // tick-gestempeltes Fire-Event, das main.ts drainiert. EIN Sprite je
        // Cooldown-Fenster (kein Doppel), Gameplay unverändert.
        this.emitDirectShotVisual(w, n > 0);
        return n;
      }
    }
    // K3: im Spielermodus zielt ein Projektil NUR auf Gegner im Bild — keine
    // Waffe tötet offscreen (der Schuss startet am Spieler, das Ziel liegt im
    // Sichtfeld-Anker). Bot/aus unverändert (Bitgleich-Pflicht).
    const viewBound = this.combatMode === "player";
    // K3: ember darf knapp hinter der Bildkante anvisieren (+10 %), alle
    // anderen Projektile bleiben exakt im Sicht-Anker.
    const aimMargin = viewBound
      && (WEAPONS as Record<string, WeaponDef | undefined>)[w.weaponId]?.behavior === "ember"
      ? EMBER_VIEW_MARGIN
      : 1;
    let target: BindEnemy | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const e of this.entities) {
      if (!e.alive) continue;
      if (viewBound && !this.enemyInView(e, aimMargin)) continue;
      const d = (e.x - this.px) ** 2 + (e.y - this.py) ** 2;
      if (d < best) {
        best = d;
        target = e;
      }
    }
    // Boss-Fokus (v1 CombatSystem.bossNearbyInRadius-Vertrag, SSOT-Konstante
    // BOSS_FOCUS_RADIUS_PX = 320): erster aktiver Boss im Radius schlägt den
    // Gegner-Nächsten als Anker des ersten Projektils.
    let bossFocus: number | null = null;
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || !b.alive) continue;
      if ((b.x - this.px) ** 2 + (b.y - this.py) ** 2 <= BOSS_FOCUS_RADIUS_PX * BOSS_FOCUS_RADIUS_PX) {
        bossFocus = i;
        break;
      }
    }
    if (!target && bossFocus === null) return 0;
    const baseAngle = Math.atan2(
      bossFocus !== null ? this.bossState[bossFocus]!.y - this.py : target!.y - this.py,
      bossFocus !== null ? this.bossState[bossFocus]!.x - this.px : target!.x - this.px,
    );
    let fired = 0;
    for (let i = 0; i < w.count; i++) {
      const angle = baseAngle + (i - (w.count - 1) / 2) * PROJECTILE_SPREAD_RAD;
      if (this.spawnProjectile(w, angle, bossFocus !== null && i === 0 ? bossFocus : null, undefined, aimMargin)) fired++;
    }
    return fired;
  }

  /**
   * Belegt einen Pool-Slot (Wiederverwendung inaktiver Projektile, Kapazität
   * MAX_PROJECTILES). Homing-Anker: Boss-Fokus → direkter Anflug (target null),
   * sonst der nächste Gegner (Objekt-Referenz, alive-Check je Schritt).
   */
  private spawnProjectile(
    w: BindWeapon,
    angle: number,
    bossFocus: number | null,
    spec?: { homing: boolean; life: number; radius?: number },
    aimMargin = 1,
  ): boolean {
    const p = this.takeProjectileSlot();
    if (!p) return false;
    p.x = this.px;
    p.y = this.py;
    p.vx = Math.cos(angle) * w.speed;
    p.vy = Math.sin(angle) * w.speed;
    // thorn/thorn_storm: Leben ist eine DAUER (v1 life: effectiveDuration(1.2, agg));
    // ember hat keine Spec → fester Projektil-Lebenswert, unveraendert.
    p.life = spec ? effectiveDuration(spec.life, this.playerAgg) : PROJECTILE_LIFE_S;
    // Radius-SSOT (K2): thorn_storm traegt keinen Spec-Radius mehr — der Wert
    // kommt aus der Evo-Tabelle ueber `w.radius` (effectiveRadius inkl. areaPct).
    // thorn (Basis) fuehrt seinen v1-Radius 4 weiter im THORN_SPEC (src/data/
    // weapons.ts ist nicht Claim dieser Lane); ember hat keine Spec → w.radius.
    p.radius = spec?.radius ?? w.radius;
    p.damage = w.damage;
    p.pierce = w.pierce;
    p.knockback = w.knockback;
    p.slow = w.slow;
    p.freeze = w.freeze;
    p.weaponId = w.weaponId;
    p.weaponKey = w.id;
    p.evo = this.isEvolutionWeapon(w);
    p.visual = false;
    p.target = spec && !spec.homing
      ? null
      : bossFocus === null
        ? this.nearestEnemy(this.combatMode === "player", aimMargin)
        : null;
    p.hits.length = 0;
    p.hitBoss = bossFocus ?? -1;
    p.active = true;
    return true;
  }

  /** Freier Pool-Slot (Wiederverwendung) — wächst höchstens bis MAX_PROJECTILES. */
  private takeProjectileSlot(): BindProjectile | null {
    const reused = this.projectiles.find((q) => !q.active);
    if (reused) return reused;
    if (this.projectiles.length >= MAX_PROJECTILES) return null;
    const p: BindProjectile = {
      x: 0, y: 0, vx: 0, vy: 0, life: 0, radius: 0, damage: 0, pierce: 0,
      knockback: 0, slow: 0, freeze: 0, weaponId: "", weaponKey: "", evo: false, target: null,
      hits: [], hitBoss: -1, active: false, visual: false,
    };
    this.projectiles.push(p);
    return p;
  }

  /**
   * Reiner SICHT-Schuss (K7, AD-Hebel): legt einen inerten Pool-Eintrag an,
   * damit der Live-Renderer je Direkt-Schuss ein Schuss-Sprite spawnt.
   *
   * Warum so: der Schuss-VFX-Trigger liegt in `src/render3d/main.ts`
   * (`feedLiveWeaponVfx` → `weaponShotTracker.detect(projectiles)`), das in
   * dieser Lane fremd geclaimt ist (`.dispatch/requests.md`). Statt fremden
   * Code zu ändern, gibt der Sim-Pfad dem bestehenden Vertrag genau das, was
   * er liest: ein Projektil mit `weaponId` und Flugrichtung. Der Eintrag hat
   * `damage/radius/pierce/knockback = 0`, kein Ziel und `visual = true` — die
   * Projektil-Schleife überspringt ihn für jede Kollision, er bewegt sich nur
   * `SHOT_VISUAL_LIFE_S` weit. Kein Einfluss auf Treffer, Kills, RNG oder
   * Offscreen-Gates (Probe 11/11 unverändert).
   */
  private spawnShotVisual(w: BindWeapon): void {
    const p = this.takeProjectileSlot();
    if (!p) return;
    // K1 (Lane m11-render3d-vfx-bind-frost-flegel): Hitbox-Radius der aktuellen
    // Stufe für das Boden-Decal veröffentlichen (main.ts ist fremd geclaimt,
    // Weg über src/render3d/weaponRadiusLive.ts; w.radius = effektiver Radius
    // aus fireDirectWeapon-Trefferprüfung, inkl. Passiv-Fläche).
    setLiveWeaponRadiusPx(w.weaponId, w.radius);
    const angle = Math.atan2(this.lookY, this.lookX);
    p.x = this.px;
    p.y = this.py;
    p.vx = Math.cos(angle) * (w.speed > 0 ? w.speed : 240);
    p.vy = Math.sin(angle) * (w.speed > 0 ? w.speed : 240);
    p.life = SHOT_VISUAL_LIFE_S;
    p.radius = 0;
    p.damage = 0;
    p.pierce = 0;
    p.knockback = 0;
    p.slow = 0;
    p.freeze = 0;
    p.weaponId = w.weaponId;
    p.weaponKey = w.id;
    p.target = null;
    p.hits.length = 0;
    p.hitBoss = -1;
    p.active = true;
    p.visual = true;
  }

  /**
   * K1: EIN Sicht-Schuss je Cooldown-Fenster für flail/frost. Mit Treffer ->
   * bestehender Pool-Eintrag (`spawnShotVisual`); ohne Treffer -> Fire-Event
   * (`pushMissedShotEvent`). Ein Folgetreffer im Retry-Fenster (Timer bleibt 0,
   * weil `fireWeapon` ohne Treffer < 1 liefert) spawnt KEIN zweites Sprite —
   * nur der Radius wird aktualisiert (Boden-Decal).
   */
  private emitDirectShotVisual(w: BindWeapon, hasHit: boolean): void {
    const now = this.tick.value;
    const cooldownTicks = Math.max(1, Math.round(w.cooldown / SIM_TICK_STEP));
    const last = this.lastShotVisualTick.get(w.weaponId);
    if (last !== undefined && now - last < cooldownTicks) {
      setLiveWeaponRadiusPx(w.weaponId, w.radius);
      return;
    }
    this.lastShotVisualTick.set(w.weaponId, now);
    if (hasHit) this.spawnShotVisual(w);
    else this.pushMissedShotEvent(w);
  }

  /**
   * K1: Schuss-Event für einen Direkt-Schuss OHNE Treffer (flail/frost).
   * Setzt den Live-Radius für Boden-Decals (gleicher SSOT wie
   * `spawnShotVisual`) und legt das tick-gestempelte Event ab; `main.ts`
   * spawnt daraus `weaponVfxPlan(weaponId)`. Kein Schaden, kein RNG, kein
   * Pool-Eintrag — reine Anzeige.
   */
  private pushMissedShotEvent(w: BindWeapon): void {
    setLiveWeaponRadiusPx(w.weaponId, w.radius);
    const angle = Math.atan2(this.lookY, this.lookX);
    if (this.fireEvents.length >= FIRE_EVENT_CAP) this.fireEvents.shift();
    this.fireEvents.push({
      tick: this.tick.value,
      weaponId: w.weaponId,
      dirX: Math.cos(angle),
      dirY: Math.sin(angle),
    });
  }

  /**
   * Nächster lebender Gegner (deterministisch, linear — Salven-Takt ist rar).
   * `inViewOnly` (K3): Spielermodus-Anker für das Projektil-Homing — kein
   * Ziel außerhalb des Sichtfelds.
   */
  private nearestEnemy(inViewOnly = false, viewMargin = 1): BindEnemy | null {
    let target: BindEnemy | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const e of this.entities) {
      if (!e.alive) continue;
      if (inViewOnly && !this.enemyInView(e, viewMargin)) continue;
      const d = (e.x - this.px) ** 2 + (e.y - this.py) ** 2;
      if (d < best) {
        best = d;
        target = e;
      }
    }
    return target;
  }

  /**
   * Beleg-Spiegel des Run-Ends (K3): Quelle für `window.__lf3d.simSource`-
   * Verbrauch im Guard (Instanz-Capture im Harness-Patch — main.ts ist fremd
   * geclaimt, dort wird kein Mirror ergänzt). Sieg = Dämmerung abgelaufen
   * (dawnFinished), resultReason "dawn" wie der v1-Guard-Vertrag.
   */
  result(): BindRunResult {
    return {
      finished: this.runFinished,
      victory: this.runFinished,
      resultReason: this.resultReason,
    };
  }

  /**
   * Deterministischer XP-Hook (K1 m11-render3d-simsource-levelup): wendet
   * `amount` über die ECHTE `applyXp`-SSOT an (src/sim/systems-waves, op-für-op
   * zum Run-Pfad) und emittiert JE gewonnene Stufe GENAU EIN LEVEL_UP-Ereignis
   * in `events` — Tick-Stempel = aktueller Sim-Tick (tick-genau, keine Wanduhr),
   * aux = neues Level (Vertrag `SimEventRing.pushLevelUp`). Kein RNG-Verbrauch:
   * der Wellen-Strom bleibt bitgleich. Interim bis der Kampf an den Bind-Pfad
   * geht (offener Punkt m11-render3d-powerups-bind): dann füttert der Kampf-
   * Adapter diesen Emit-Pfad aus stepTick heraus (Gem-/Kill-Momente) — der
   * Vertrag (Ring, Tick-Stempel, ein Event je Stufe) bleibt derselbe.
   *
   * pendingLevelUps bleibt 0: die Bind-Quelle legt Level-Ups SOFORT als Events
   * ab (nichts wartet auf einen UI-Moment) — die Powerup-Ebene zieht ihre
   * Grants ereignis-getrieben, je Event genau ein Grant.
   */
  grantXp(amount: number): void {
    const before = this.xpState.level;
    // K2 (m11-render3d-bind-parietaet-skalierung): v1-/Run-SSOT gewichtet XP
    // mit dem Charakter-Mod — src/scenes/Run.ts:1646 rechnet
    // `Math.max(0, amount * (1 + xpPct / 100))`; Mod-Quelle ist dieselbe
    // Charakter-SSOT (src/data/characters.ts). Bot/aus haben keine
    // Charakter-Wahl in diesem Pfad und behalten den Rohbetrag (bitgleich).
    const xpPct =
      this.combatMode === "player" ? (CHARACTERS[this.playerCharacter].mods.xpPct ?? 0) : 0;
    const gain = Math.max(0, amount * (1 + xpPct / 100));
    let res: { level: number; xp: number; levelsGained: number };
    if (this.fullGame) {
      let level = this.xpState.level;
      let xp = this.xpState.xp + gain;
      let gained = 0;
      let guard = 0;
      while (xp >= fullGameXpToNext(level) && guard++ < 1000) {
        xp -= fullGameXpToNext(level);
        level++;
        gained++;
      }
      res = { level, xp, levelsGained: gained };
    } else {
      res = applyXp(this.xpState, gain);
    }
    this.xpState.level = res.level;
    this.xpState.xp = res.xp;
    this.xpState.pendingLevelUps = 0;
    for (let l = before + 1; l <= res.level; l++) {
      this.events.pushLevelUp(this.tick.value, l);
      this.levelUpsEmitted++;
    }
    // K2a (m11-render3d-entry-spielerkampf): OHNE registriertes Annahme-Ziel
    // wendet der Spielermodus je gewonnener Stufe `applyOneLevelUp` auf den
    // eigenen Build an (Muster logic/autoplay: erstes Angebot; RNG = eigener
    // levelUpRng). MIT Ziel granted bereits der Consumer (Entry:
    // powerupsLayer.consumeLevelUp) — kein Doppel-Grant. Bot/aus: kein Zug.
    const gained = res.level - before;
    if (this.combatMode === "player" && !this.chestRewardTarget && gained > 0) {
      let build = this.playerBuild ?? playerStartBuild(this.playerCharacter);
      for (let i = 0; i < gained; i++) build = applyOneLevelUp(build, 1, this.levelUpRng);
      this.playerBuild = build;
    }
  }

  // ── Truhen-Kette: Öffnung + Evolution-Annahme (K2 m11-sim-evo-chest-bind) ──

  /**
   * Consumer für SIM_EVENT.CHEST (K2 m11-sim-evo-chest-bind): die Annahme-
   * Seite der Truhen-Kette. Wendet die Truhen-Belohnungen über die ECHTE
   * Progressions-Kette an: `chestRewards` (echte Angebotslogik, Evolution hat
   * Vorrang) → `applyChestRewardToBuild` je Reward — kind "evolution" fließt
   * nach `applyEvolution` (SSOT src/sim/systems-progression: „Evolution
   * ersetzt die Basiswaffe im Slot", Stufe = maxLevel). SOFORT-Annahme wie der
   * v1-Pfad, der bei der Annahme ALLE Rewards anwendet (Run.ts Z. 1874–1887).
   *
   * Direkter Aufruf beim Öffnen statt Ring-Drain: der Quellen-Ring wird in
   * main.ts je Frame mit dem LEVEL_UP-Fanout drainiert — ein zweiter Drain
   * hier würde fremde LEVEL_UP-Ereignisse stehlen (Ring-Vertrag: Push während
   * des Drains verboten, EIN Drain je Frame). CHEST ist selten (≤ 7 Truhen je
   * Run) → der Event-Snapshot in openChestAt ist billig.
   *
   * elapsed = Tick-Stempel / SIM_TICK_HZ (tick-stempelt, reproduzierbar —
   * K3-Test; keine Wanduhr). RNG = eigener Kampf-Strom (`combatRng`, separat
   * vom Wellen-Strom — Determinismus-Tor: Wellen-/Bestands-Pins bitgleich).
   *
   * Ohne registriertes `chestRewardTarget` ist die Annahme ein dokumentierter
   * No-op (Öffnung + Ereignis + Telemetrie laufen; keine erfundene SSOT).
   * Rückgabe: true, wenn Rewards angewendet wurden.
   */
  consumeChestEvent(event: Readonly<SimEvent>): boolean {
    if (event.kind !== SIM_EVENT.CHEST) return false;
    const target = this.chestRewardTarget;
    const build = target ? target.getBuild() : null;
    const rewards: string[] = [];
    let evolutionAccepted: string | null = null;
    if (target && build) {
      const elapsed = event.tick / SIM_TICK_HZ;
      // K404: Der gute Bot nimmt deterministisch starke Truhen (eigener Strom,
      // 5 Angebote) — Truhen-RNG haengt nicht mehr an Crit-/Treffer-Rolls und
      // damit nicht an minimalen Positionsaenderungen (K371-Abgleiten).
      const result = this.botMode === "good"
        ? chestRewards(build.weapons, build.passives, elapsed, this.chestRng, 5,
            (offers, w, p) => this.goodBotChestPick(offers, w, p))
        : chestRewards(build.weapons, build.passives, elapsed, this.combatRng);
      let next = build;
      for (const reward of result.rewards) {
        next = applyChestRewardToBuild(next, reward);
        rewards.push(`${reward.kind}:${reward.id}`);
        if (reward.kind === "evolution") {
          evolutionAccepted = reward.id;
          this.evolutionsAccepted.push({ id: reward.id, tick: event.tick });
        }
      }
      if (next !== build) target.setBuild(next);
    }
    this.chestOpenEvents.push({
      tick: event.tick,
      x: event.x,
      y: event.y,
      rewards,
      evolutionAccepted,
    });
    return rewards.length > 0;
  }

  /**
   * Öffnet Chest-Director-Slot `slot` (K2): pusht SIM_EVENT.CHEST in den
   * Quellen-Ring (v1-Vertrag Run.openChest: `pushChest(simTick, x, y)`) und
   * ruft den Consumer SOFORT (Annahme-Seite, siehe consumeChestEvent).
   * Idempotent: ein Slot öffnet genau einmal (v1 `chests.open`).
   */
  private openChestAt(slot: number): boolean {
    if (slot < 0 || slot >= this.chestDirector.count || this.chestOpened[slot]) {
      return false;
    }
    this.chestOpened[slot] = true;
    this.chestsOpenedCount++;
    const x = this.chestDirector.x[slot];
    const y = this.chestDirector.y[slot];
    this.events.pushChest(this.tick.value, x, y);
    // Event-Snapshot (Allokat ok: Chest-Öffnungen sind selten, kein Hot Path).
    const ev: SimEvent = { kind: SIM_EVENT.CHEST, tick: this.tick.value, index: -1, x, y, aux: 0 };
    this.consumeChestEvent(ev);
    return true;
  }

  /**
   * Debug-/Probe-Inszenierung (Muster bosses.spawn/grantXp in main.ts, v1
   * `Run.debugOpenChest`): spawnt eine Truhe nahe beim Spieler (px + 26) über
   * die echte fairChestSpawn-Kette und zählt sie wie stepCombat 3b. Rückgabe:
   * Chest-Director-Slot oder -1.
   */
  debugSpawnChestNearPlayer(): number {
    const elapsed = this.tick.value * SIM_TICK_STEP;
    // spawnBossChest liefert die faire Position (FairChestSpawnResult), nicht
    // den Slot — der neue Record ist der letzte (recordSpawn schreibt count-1);
    // bei voller Kapazität wird kein Record angelegt (Zähler unverändert).
    const before = this.chestDirector.count;
    spawnBossChest(this.chestDirector, this.px + 26, this.py, elapsed, {
      worldSize: WORLD_SIZE,
      isBlocked: () => false, // Bind-Welt ohne Wasser-Maske (wie stepCombat 3b)
    });
    if (this.chestDirector.count <= before) return -1;
    const slot = this.chestDirector.count - 1;
    this.chestsDroppedCount++;
    return slot;
  }

  /**
   * Beleg-Hook (K0/K1 m11-render3d-bind-parietaet-skalierung): spawnt `id`
   * über EXAKT denselben Pfad wie der Wellen-Spawn (`spawnOnRing` → `spawnAt`)
   * und gibt die sim-seitig gesetzte Geschwindigkeit in px/s zurück (-1, wenn
   * der Pool voll ist). Debug-Inszenierung, kein Spielverhalten: der
   * Ring-Winkel zieht 2 Wellen-RNG-Werte — Probes nutzen dafür eine EIGENE
   * Quelle, nie den Lauf der Messung.
   */
  debugSpawnSpeed(id: EnemyId, elite = false): number {
    const before = this.entities.length;
    this.spawnOnRing(id, elite);
    if (this.entities.length <= before) return -1;
    return this.entities[this.entities.length - 1].speed;
  }

  /**
   * Debug: Truhe nahe beim Spieler spawnen UND über die reguläre Truhen-Kette
   * öffnen (openChestAt → SIM_EVENT.CHEST → Annahme). Rückgabe: true, wenn
   * eine Truhe gespawnt und geöffnet wurde.
   */
  debugOpenChest(): boolean {
    const slot = this.debugSpawnChestNearPlayer();
    return slot >= 0 && this.openChestAt(slot);
  }

  /** Anzahl lebender Bosse (Status/Probe, wie enemyCount für die Gegner). */
  readonly bossAliveCount = (): number => {
    let n = 0;
    for (let i = 0; i < BOSS_COUNT; i++) n += this.bossView.alive[i];
    return n;
  };

  /** Lesender Slot-Zugriff (Test/Probe; der Hot-Pfad liest die SoA-Arrays). */
  bossSlot(i: number): BossMirrorSlot {
    const v = this.bossView;
    return {
      index: i,
      bossId: v.bossIds[i],
      x: v.x[i],
      z: v.z[i],
      hpRatio: v.hpRatio[i],
      facing: v.facing[i],
      alive: v.alive[i] === 1,
      angriffStart: v.angriffStart[i],
      angriffArt: v.angriffArt[i],
      zielWinkel: v.zielWinkel[i],
      emergeT: v.emergeT[i],
      emergeTotal: v.emergeTotal[i],
      angriffWindup: v.angriffWindup[i],
      angriffStrike: v.angriffStrike[i],
      angriffRecover: v.angriffRecover[i],
    };
  }

  /** K314: Tick-genauer Spiegel aller aktiven Gegner-/Boss-Geschosse (Meter). */
  private mirrorEnemyShots(): void {
    const v = this.enemyShotView;
    let n = 0;
    for (let i = 0; i < this.enemyShots.length && n < 256; i++) {
      const s = this.enemyShots[i];
      if (!s.active) continue;
      v.x[n] = pxToM(s.x);
      v.z[n] = pxToM(s.y);
      v.vx[n] = pxToM(s.vx);
      v.vz[n] = pxToM(s.vy);
      v.radius[n] = pxToM(s.radius);
      v.kind[n] = ENEMY_SHOT_KIND[s.kind];
      v.heightM[n] = s.heightM;
      v.age[n] = s.age;
      v.offX[n] = pxToM(s.offX);
      v.offZ[n] = pxToM(s.offZ);
      v.owner[n] = s.owner;
      n++;
    }
    v.count = n;
  }

  /** Tick-genauer Mirror der 6 Boss-Slots (Meter, PARK_M für inaktive Slots). */
  private mirrorBosses(): void {
    const v = this.bossView;
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (b && b.alive) {
        v.x[i] = pxToM(b.x);
        v.z[i] = pxToM(b.y);
        v.hpRatio[i] = b.hp / Math.max(1, b.maxHp);
        v.facing[i] = facingOctant(b.dirX, b.dirY);
        v.alive[i] = 1;
        v.angriffStart[i] = b.atkStart;
        v.angriffArt[i] = b.atkArt;
        v.zielWinkel[i] = b.atkZiel;
        v.emergeT[i] = b.emergeTimer ?? 0;
        v.emergeTotal[i] = b.emergeTotal ?? 0;
        v.angriffWindup[i] = b.atkWindup ?? 0;
        v.angriffStrike[i] = b.atkStrike ?? 0;
        v.angriffRecover[i] = b.atkRecover ?? 0;
        v.angriffX[i] = pxToM(b.atkX ?? b.x);
        v.angriffZ[i] = pxToM(b.atkY ?? b.y);
      } else {
        // Inaktiver/verstorbener Slot: parken (kein Geister-Render, wie K1.3).
        v.x[i] = PARK_M;
        v.z[i] = PARK_M;
        v.hpRatio[i] = 0;
        v.facing[i] = 0;
        v.alive[i] = 0;
        v.angriffStart[i] = ANGRIFF_KEIN;
        v.angriffArt[i] = 0;
        v.zielWinkel[i] = 0;
        v.emergeT[i] = 0;
        v.emergeTotal[i] = 0;
        v.angriffWindup[i] = 0;
        v.angriffStrike[i] = 0;
        v.angriffRecover[i] = 0;
        v.angriffX[i] = 0;
        v.angriffZ[i] = 0;
      }
    }
    // K448: aktive Boss-Trefferflaechen fuer dunkle Bodenrisse (nur Telegraph).
    const hz = v.hazards;
    let hn = 0;
    for (let j = 0; j < this.hazards.length && hn < hz.x.length; j++) {
      const h = this.hazards[j];
      if (!h.active || h.ownerBoss < 0) continue;
      if (!(h.timer > 0) && !(h.linger > 0)) continue;
      hz.x[hn] = pxToM(h.x);
      hz.z[hn] = pxToM(h.y);
      hz.radius[hn] = pxToM(h.radius);
      hz.timer[hn] = h.timer;
      hz.total[hn] = h.timer0 > 0 ? h.timer0 : Math.max(0.01, h.timer);
      hz.linger[hn] = h.linger;
      hz.owner[hn] = h.ownerBoss;
      hn++;
    }
    hz.count = hn;
  }

  /**
   * Spiegelt den SoA-Kern in die Renderer-SoA-Sicht (Meter, Lücken 1/5/6/7/8).
   *
   * Kapazitäts-Contract (Review-FAIL K1): BillboardLayer friert die Instanz-
   * Kapazität zum KONSTRUKTIONSzeitpunkt auf `sim.count` ein — die Render-Sicht
   * führt daher IMMER alle ENEMY_SOA_CAPACITY Slots (`count` = Kapazität,
   * konstant). Ungenutzte/tote Slots sind geparkt (PARK_M weit außerhalb des
   * Weltfelds, unter dem Terrain-Horizont) — sie werden geclippt/verdeckt, nie
   * als Geister gerendert. Der echte Fix (Instanz-Puffer in Kapazität +
   * `mesh.count = enemyCount` im Update) gehört in den Claim der Lane
   * m11-render3d-billboard-atlas (requests.md).
   */
  private mirrorRenderView(): void {
    const v = this.view;
    const soa = this.soa;
    const n = this.simView.enemyCount;
    let alive = 0;
    const frame = Math.floor(this.tick.value / FRAME_TICKS) % 4;
    for (let i = 0; i < n; i++) {
      if ((soa.flags[i] & ENEMY_FLAGS.alive) !== 0) {
        alive++;
        v.x[i] = pxToM(soa.x[i]);
        v.z[i] = pxToM(soa.y[i]);
        v.vx[i] = pxToM(soa.vx[i]);
        v.vz[i] = pxToM(soa.vy[i]);
        // K2 (m11-sim-humanoid-spawn): defIndex-Passthrough. Vertrag
        // BillboardLayer.blockForType: Index = defIndex = ENEMY_LIST-Order
        // (TYPE_CLASS_IDS-SSOT). Damit werden die Atlas-Blöcke 14–29
        // (Humanoid-Sheets) im Bind-Lauf regulär angewählt; Mock-Fallback
        // nur für ungebundene Typen (blockForType-Vertrag, kein Crash).
        const defIndex = soa.type[i];
        v.type[i] = defIndex === ENEMY_TYPE_NONE ? 0 : defIndex;
        // Interims frame/facing (Lücken 6/7): Tick-Zyklus + Bewegungsrichtung.
        v.frame[i] = frame;
        const e = this.entities[i];
        v.facing[i] = facingOctant(e.dirX, e.dirY);
        v.hit[i] = e.hitTimer;
        v.spawnAge[i] = e.age;
        v.angriffStart[i] = e.atkStart;
        v.angriffArt[i] = e.atkArt;
        v.zielWinkel[i] = e.atkZiel;
        v.phase[i] = e.hordePhase;
        v.size[i] = e.hordeSize;
        v.tilt[i] = e.hordeTilt;
        v.gait[i] = e.hordeGait;
        v.hitHeavy[i] = e.hitHeavy;
        v.emergeTotal[i] = e.emergeTotal;
      } else {
        // Toter Slot: parken (kein Geister-Render, Review-FAIL K1.3)
        this.parkSlot(i);
      }
    }
    // Nur den alten Ueberhang parken (Slots dahinter sind bereits geparkt).
    const parkTo = Math.min(Math.max(n, this.lastMirrorN), ENEMY_SOA_CAPACITY);
    for (let i = n; i < parkTo; i++) this.parkSlot(i);
    this.lastMirrorN = n;
    this.stepDying();
    v.count = ENEMY_SOA_CAPACITY;
    v.time = this.animTime();
    this.aliveCount = alive;
  }

  /** Parkt Slot i weit außerhalb des Weltfelds (unsichtbar, deterministisch). */
  private parkSlot(i: number): void {
    const v = this.view;
    v.x[i] = PARK_M;
    v.z[i] = PARK_M;
    v.vx[i] = 0;
    v.vz[i] = 0;
    v.type[i] = 0;
    v.frame[i] = 0;
    v.facing[i] = 0;
    v.hit[i] = 0;
    v.spawnAge[i] = 999;
    v.angriffStart[i] = ANGRIFF_KEIN;
    v.angriffArt[i] = 0;
    v.zielWinkel[i] = 0;
    v.phase[i] = 0;
    v.size[i] = 1;
    v.tilt[i] = 0;
    v.gait[i] = 0;
    v.hitHeavy[i] = 0;
    v.emergeTotal[i] = 0;
  }
}

/** Fabrik für main.ts (K2-Injektion) und Tests (K2 runsource: { combat: true }). */
export function createSimBindSource(
  seed = SIM_BIND_SEED,
  opts?: SimBindOptions,
): SimBindSource {
  return new SimBindSource(seed, opts);
}

/** EnemyMirrorSource-Form ist erfüllt (strukturell, siehe BindEnemy). */
export type BindEnemyMirror = EnemyMirrorSource;
