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
  stepEnemyMovement,
  stepPlayerMovement,
  type EnemyMoveParams,
} from "../sim/systems-movement";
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
import { nextBossAttack, bossPhase, type BossAttackDef } from "../logic/bosses";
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
// Spur KARTE: fester Ort (Friedhof) — Kollision, Flussfeld, Wasser, Quellen.
import type { OrtDef } from "./orte/types";
import { OrtRuntime, OrtSpawnDirector, type SpawnPick } from "./orte/ortSim";
import { localToWorld } from "./orte/ortGeometry";

/** Fixer Seed der Bind-Quelle (Determinismus-Tor, Test + Probe). */
export const SIM_BIND_SEED = 90210;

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

/** Projektil-Leben (s) — Bind-Interim: v1 ProjectilePool-Life, hier fest. */
const PROJECTILE_LIFE_S = 2;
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
export const STORM_RADIUS_M = 2.0;
export const STORM_RADIUS_PX = STORM_RADIUS_M * 32;
/** v1 Kettenblitz: Sprungweite 110 px, 0,75× Schaden, max. 8 Spruenge. */
const STORM_CHAIN_RANGE_PX = 110;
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
export const FIGURE_DYING_SECONDS = 0.45;
const FIGURE_HIT_DECAY = 1 / 0.16; // Trefferblitz ~0,16 s

/** Separierradius-Pad für die Hash-Abfrage (siehe systems-movement). */
const SEPARATION_QUERY_PAD_PX = 10;

/** Geister (phaser/wisp) und Flieger ignorieren Ort-Hindernisse (Bauplan). */
function enemyIgnoresOrt(def: { flying?: boolean; archetype?: string; id?: string }): boolean {
  return !!def.flying || def.archetype === "phaser" || def.id === "wisp";
}

/** Ein gespielter Gegner der Bind-Welt (Live-Wahrheit wie im Run-Adapter). */
interface BindEnemy {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  radius: number;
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
  /** Ort-Auftauchen: Restdauer (s), in der der Gegner noch nicht laeuft. */
  emergeTimer: number;
  /** Ort-Auftauchen: lokaler Yaw fuer die Figuren-Spur. */
  emergeYaw: number;
  /** Ort: Feststeck-Erkennung (Sekunden ohne Fortschritt trotz Bewegungswunsch). */
  stuckTimer: number;
  lastX: number;
  lastY: number;
  /** Ort: 3-s-Ringpuffer (0,1 s Takt) gegen langsames/zurueckschwingendes Stehen. */
  stuckRing: Float32Array;
  stuckRingIdx: number;
  stuckRingN: number;
  stuckRingTick: number;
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
}

/** Telegraphen-/Flächenschaden (Boss-Angriffe, fullGame). */
interface BindHazard {
  x: number;
  y: number;
  radius: number;
  damage: number;
  /** Restzeit bis zum Einschlag (Telegraph). */
  timer: number;
  /** Nach dem Einschlag: Restdauer der Flaeche (Giftpfuetze). */
  linger: number;
  /** Schadenstakt fuer linger-Flaechen (s). */
  tickTimer: number;
  tickInterval: number;
  active: boolean;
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
  /** Ort-Auftauchen: Restdauer (s), in der der Boss noch nicht handelt. */
  emergeTimer?: number;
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
export class SimBindSource implements SimSource {
  readonly kind = "sim" as const;
  readonly label: string;

  /** Renderer-SoA-Sicht (mockSim-SimView-Form, Meter) — kapazitätsstabil. */
  readonly view = {
    playerX: 0,
    playerZ: 0,
    playerDirX: 0,
    playerDirZ: 1,
    count: 0,
    /** Echte lebende Gegner (M1-Fix): der Render-Pfad las bisher sim.count =
     *  Kapazitaet 1024 und zeichnete 1021 geparkte Instanzen. */
    enemyCount: (): number => this.aliveCount,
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
    /** v3-Figur: kurze Todesanimation (Render-Ring, keine Sim-Regel). */
    dying: {
      count: 0,
      x: new Float32Array(FIGURE_DYING_CAPACITY),
      z: new Float32Array(FIGURE_DYING_CAPACITY),
      type: new Uint8Array(FIGURE_DYING_CAPACITY),
      facing: new Uint8Array(FIGURE_DYING_CAPACITY),
      frame: new Uint8Array(FIGURE_DYING_CAPACITY),
      age: new Float32Array(FIGURE_DYING_CAPACITY),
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
  };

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
  private readonly rng: SeededRng;
  private readonly seed: number;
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
  private readonly combatRng: SeededRng;
  /** EIGENER Level-up-Angebotsstrom (nur "player", nie combat-/Wellen-RNG). */
  private readonly levelUpRng: SeededRng;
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
  /** Aufgenommener Schaden je Quelle (Balance-/Diagnose-Beleg). */
  readonly damageTakenBySource: Record<string, number> = {};
  /** Schaden je Build-Slot-Id (Ergebnis-Screen, DPS-Nachweis). */
  readonly damageByWeapon: Record<string, number> = {};
  /** Getoetete Gegner/Bosse je Waffe (nur fullGame-Statistik). */
  private readonly aiRng: SeededRng;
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
  get elapsedSeconds(): number { return this.tick.value * SIM_TICK_STEP; }
  get character(): CharacterId { return this.playerCharacter; }
  get bot(): BindBotMode { return this.botMode; }
  xpRatio(): number {
    if (!this.fullGame) return xpProgress(this.xpState);
    const need = fullGameXpToNext(this.xpState.level);
    return Math.max(0, Math.min(1, this.xpState.xp / Math.max(1, need)));
  }
  setGod(on: boolean): void {
    this.godMode = Boolean(on);
    if (this.godMode && this.playerHp <= 0) {
      this.playerHp = 1;
      this.playerAlive = true;
      if (this.resultReason === "death") {
        this.resultReason = null;
        this.runFinished = false;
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
    const tempoMul = (this.fullGame ? fullGameSpawnRateMultiplier(elapsed) : 1) * tabletTempo;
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

    // 3) Bewegung: Hash neu befüllen, je Slot spiegeln → Sim-Kern-Schritt →
    //    Rückschrieb in die Entity (Reihenfolge wie Run.updateEnemies).
    this.hash.rebuild(this.entities);
    const n = this.entities.length;
    this.soa.count = n;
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
      const ignoreOrt = enemyIgnoresOrt(defOrt);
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
      if (this.ortRuntime) {
        const rr = this.ortResolveScratch;
        this.ortRuntime.resolveEnemyStepInto(e.x, e.y, e.radius, ignoreOrt, rr);
        e.x = rr.x;
        e.y = rr.y;
        if (this.fullGame && this.ortSpawn && e.emergeTimer <= 0) {
          // Feststeck-Erkennung: Bewegungswunsch, aber kein Fortschritt (Ecke,
          // Gedraenge im Engpass). Nach 3 s Recycling an einer nahen Quelle
          // (gleiche Regel wie weit zurueckgefallene Gegner, kein Kill/Drop).
          const moved = Math.hypot(e.x - e.lastX, e.y - e.lastY);
          const wantsMove = (e.dirX !== 0 || e.dirY !== 0) && e.freezeTimer <= 0;
          const statusMul = e.freezeTimer > 0 ? 0 : e.slowTimer > 0 ? 1 - e.slowFactor : 1;
          const minStep = Math.max(0.04, e.speed * statusMul * SIM_TICK_STEP * 0.12);
          if (wantsMove && moved < minStep) e.stuckTimer += SIM_TICK_STEP;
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
      b.x += b.dirX * speed * SIM_TICK_STEP;
      b.y += b.dirY * speed * SIM_TICK_STEP;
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
    if (this.fullGame) this.stepFullGameSystems(SIM_TICK_STEP, elapsed);

    // 3c) Kampf (K2 m11-render3d-simsource-runsource): Waffen-Auto-Bot,
    //     opt-in (combatActive). Reihenfolge nach der Bewegung — der Hash ist
    //     frisch (Schritt 3), die Treffer-Queries lesen den Ist-Stand des
    //     Ticks. Ohne Combat: kein Schritt (Bestands-Pins bitgleich).
    if (this.combatActive) this.stepCombat(SIM_TICK_STEP, elapsed);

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

  /** Fuehrt eine Archetyp-Aktion der reinen KI aus (fullGame). */
  private applyEnemyAiAction(e: BindEnemy, action: AiAction): void {
    switch (action.type) {
      case "windup":
      case "charge":
        e.telegraph = Math.max(e.telegraph, 0.2);
        break;
      case "shoot":
        this.spawnEnemyShot(e.x, e.y, action.vx, action.vy, 6, e.damage, 2.6);
        break;
      case "summon": {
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
        const dx = this.px - e.x;
        const dy = this.py - e.y;
        if (dx * dx + dy * dy <= action.radius * action.radius) {
          this.hurtPlayer(e.damage, e.x, e.y, "explode");
        }
        if (e.alive) {
          e.hp = 0;
          e.alive = false;
        }
        break;
      }
    }
  }

  private spawnEnemyShot(
    x: number, y: number, vx: number, vy: number, radius: number, damage: number, life: number,
  ): void {
    if (this.enemyShots.length >= 256) {
      const old = this.enemyShots.find((s) => !s.active);
      if (!old) return;
      old.x = x; old.y = y; old.vx = vx; old.vy = vy; old.radius = radius;
      old.damage = damage; old.life = life; old.active = true;
      return;
    }
    this.enemyShots.push({ x, y, vx, vy, radius, damage, life, active: true });
  }

  private spawnHazard(
    x: number, y: number, radius: number, damage: number,
    timer: number, linger = 0, tickInterval = 0.5,
  ): void {
    if (this.hazards.length >= 128) {
      const old = this.hazards.find((h) => !h.active);
      if (!old) return;
      old.x = x; old.y = y; old.radius = radius; old.damage = damage;
      old.timer = timer; old.linger = linger; old.tickTimer = 0;
      old.tickInterval = tickInterval; old.active = true;
      return;
    }
    this.hazards.push({
      x, y, radius, damage, timer, linger, tickTimer: 0, tickInterval, active: true,
    });
  }

  /** Phoenix-Explosion (fullGame): Flaechenschaden + Brandflaeche. */
  private phoenixExplode(x: number, y: number, damage: number): void {
    const radius = 34;
    for (const e of this.entities) {
      if (!e.alive || e.hp <= 0) continue;
      const rr = radius + e.radius;
      if ((e.x - x) ** 2 + (e.y - y) ** 2 > rr * rr) continue;
      const d = damageFor(damage, false, 0, this.combatRng.next());
      e.hp -= d.finalDamage;
      this.addDamage("phoenix", d.finalDamage);
      if (e.hp <= 0) e.alive = false;
      else this.emitHit(e, d.finalDamage, "ember");
    }
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || !b.alive || b.hp <= 0) continue;
      const rr = radius + BOSS_HIT_RADIUS_PX;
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
      if ((b.x - x) ** 2 + (b.y - y) ** 2 <= 28 * 28) {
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

  /** Sichtbare Boss-Telegramme/Hazards fuer den Renderer (Meter). */
  hazardView(): { x: number; z: number; radius: number; timer: number; linger: number }[] {
    const out: { x: number; z: number; radius: number; timer: number; linger: number }[] = [];
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      if (!h.active) continue;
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
    if (this.playerAlive && this.playerHp > 0 && this.playerHp < this.playerMaxHp && this.playerRegen > 0) {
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
        s.active = false;
        continue;
      }
      if (this.ortRuntime && this.ortRuntime.blocksProjectileAtPx(s.x, s.y)) {
        s.active = false;
        continue;
      }
      if (this.playerAlive) {
        const dx = s.x - this.px;
        const dy = s.y - this.py;
        const rr = s.radius + 6;
        if (dx * dx + dy * dy <= rr * rr) {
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
          if (dx * dx + dy * dy <= rr * rr) this.hurtPlayer(h.damage, h.x, h.y, "hazard");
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

    // Kontaktschaden (Gegner + Bosse)
    if (this.playerAlive && this.playerInvuln <= 0) {
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        if (!e.alive || e.emergeTimer > 0) continue;
        const dx = e.x - this.px;
        const dy = e.y - this.py;
        const rr = e.radius + 6;
        if (dx * dx + dy * dy <= rr * rr) {
          this.hurtPlayer(e.damage, e.x, e.y, "contact");
          break;
        }
      }
    }
    if (this.playerAlive && this.playerInvuln <= 0) {
      for (let i = 0; i < BOSS_COUNT; i++) {
        const b = this.bossState[i];
        if (!b || !b.alive || (b.emergeTimer ?? 0) > 0) continue;
        const dx = b.x - this.px;
        const dy = b.y - this.py;
        const rr = 24 + 6;
        if (dx * dx + dy * dy <= rr * rr) {
          this.hurtPlayer(Math.max(1, Math.round(BOSSES[i].touchDamage * 0.35)), b.x, b.y, "boss_contact");
          break;
        }
      }
    }
    void elapsed;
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
    const tele = Math.max(0.35, attack.telegraph);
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
          this.spawnHazard(tx + Math.cos(a) * r, ty + Math.sin(a) * r, attack.radius, dmg, tele, 2.4, 0.5);
        }
        break;
      }
      case "stone_rain": {
        for (let k = 0; k < 4; k++) {
          const a = this.aiRng.next() * Math.PI * 2;
          const r = 20 + this.aiRng.next() * 90;
          this.spawnHazard(tx + Math.cos(a) * r, ty + Math.sin(a) * r, attack.radius, dmg, tele);
        }
        break;
      }
      case "fire_cross": {
        const pts = [[80, 0], [-80, 0], [0, 80], [0, -80]];
        for (let k = 0; k < pts.length; k++) {
          this.spawnHazard(tx + pts[k][0], ty + pts[k][1], attack.radius, dmg, tele);
        }
        break;
      }
      case "thorn_ring": {
        const ringR = 96;
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          this.spawnHazard(tx + Math.cos(a) * ringR, ty + Math.sin(a) * ringR, attack.radius, dmg, tele);
        }
        break;
      }
      case "thorn_burst": {
        for (let k = 0; k < 5; k++) {
          const a = this.aiRng.next() * Math.PI * 2;
          const r = 10 + this.aiRng.next() * 60;
          this.spawnHazard(tx + Math.cos(a) * r, ty + Math.sin(a) * r, attack.radius, dmg, tele);
        }
        break;
      }
      case "jump_slam":
      case "scythe_sweep":
      case "stomp":
      default:
        this.spawnHazard(tx, ty, attack.radius, dmg, tele);
        break;
    }
  }

  private executeBossAttack(
    index: number, b: BindBoss, attack: BossAttackDef, tx: number, ty: number,
  ): void {
    const dmg = bossAttackDamage(BOSSES[index].touchDamage, attack.damageMul);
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
        for (let k = -1; k <= 1; k++) {
          const a = base + k * 0.22;
          const speed = 150;
          this.spawnEnemyShot(b.x, b.y, Math.cos(a) * speed, Math.sin(a) * speed, 7, dmg, 3.0);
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
    if (this.ortSpawn) {
      const def = ENEMY_LIST[e.defIndex];
      const defId = def.id as EnemyId;
      const pick = this.ortSpawn.pick(defId, this.px, this.py, e.elite, e.radius / 32, enemyIgnoresOrt(def));
      if (pick) {
        e.x = pick.x;
        e.y = pick.y;
        e.emergeTimer = pick.durationS;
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
    if (this.ortSpawn && this.fullGame) {
      // Fester Ort: Gegner kommen aus einer passenden Quelle (>= 6 m Abstand,
      // um den Spieler verteilt, mit Auftauch-Bewegung statt Aufploppen).
      const def = ENEMIES[id];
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
      const a = ((this.playerSpawnCount++ * 2.3999632297) + (r1 - 0.5) * 0.35) % (Math.PI * 2);
      const off = outsideViewSpawnOffset(a, SPAWN_RING_RADIUS_M * k);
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
    if (this.entities.length > before && this.ortSpawn) {
      this.ortSpawn.emitEmerge(this.tick.value, id, pick, elite);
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
    const e: BindEnemy = {
      x: sp.x,
      y: sp.y,
      vx: 0,
      vy: 0,
      hp,
      radius: def.radius,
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
      uid: this.nextUid++,
      age: 0,
      // Fruehe erste Minute etwas sanfter (Handbuch: 0:00-0:30 "Ich verstehe
      // es"); danach 0.25. Mit Ruestung 1 ergibt das frueh 1 statt 2 Schaden.
      damage: this.fullGame
        ? Math.max(1, Math.round(enemyContactDamage(def.damage, elapsedForDmg) * (elapsedForDmg < 60 ? 0.20 : 0.25)))
        : def.damage,
      splitDepth: 0,
      ai: this.fullGame && this.combatMode === "player" ? newAiState(this.aiRng) : null,
      aiThinkIn: 0,
      aiDirX: 0,
      aiDirY: 0,
      aiSpeedMul: 1,
      hitTimer: 0,
      emergeTimer,
      emergeYaw,
      stuckTimer: 0,
      lastX: sp.x,
      lastY: sp.y,
      stuckRing: new Float32Array(64),
      stuckRingIdx: 0,
      stuckRingN: 0,
      stuckRingTick: 0,
    };
    this.entities.push(e);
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
      emergeTimer,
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
    b.hp -= dmg;
    if (b.hp <= 0) {
      b.hp = 0;
      b.alive = false;
    }
    this.mirrorBosses();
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
      w++;
    }
    d.count = w;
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
        if (!projectileOverlapsEnemy(p.x, p.y, p.radius, e.x, e.y, e.radius)) continue;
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
        if (e.hp <= 0) e.alive = false;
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
        if (p.freeze > 0) e.freezeTimer = Math.max(e.freezeTimer, p.freeze);
        p.hits.push(e.uid);
        if (p.pierce > 0) p.pierce--;
        else p.active = false;
      }
      // Boss-Treffer (6 Slots, Boss-Enrage über BindBoss.age).
      for (let i = 0; i < BOSS_COUNT && p.active; i++) {
        const b = this.bossState[i];
        if (!b || !b.alive || p.hitBoss === i) continue;
        if (!projectileOverlapsEnemy(p.x, p.y, p.radius, b.x, b.y, BOSS_HIT_RADIUS_PX)) continue;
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
            const rr = b.radius + e.radius;
            if ((e.x - b.x) ** 2 + (e.y - b.y) ** 2 > rr * rr) continue;
            const d = damageFor(b.damage, false, 0, this.combatRng.next());
            e.hp -= d.finalDamage;
            this.addDamage("phoenix", d.finalDamage);
            if (e.hp <= 0) e.alive = false;
            else this.emitHit(e, d.finalDamage, "ember");
          }
          for (let bi = 0; bi < BOSS_COUNT; bi++) {
            const bs = this.bossState[bi];
            if (!bs || !bs.alive || bs.hp <= 0) continue;
            const rr = b.radius + BOSS_HIT_RADIUS_PX;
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

    // 3b) Boss-Tode → Truhe + Beleg-Zähler (+ Endboss → Dämmerung).
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || b.defeated || b.hp > 0) continue;
      b.defeated = true;
      b.alive = false;
      this.kills++;
      this.bossesDefeatedCount++;
      this.bossDefeatLog.push({ index: i, at: Math.round(elapsed * 100) / 100 });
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
      this.mirrorBosses();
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
    let xp = res.grantedPendingXp;
    for (let i = 0; i < res.collects.length; i++) xp += res.collects[i].value;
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
      const reach = r + e.radius;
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
      const reach = r + BOSS_HIT_RADIUS_PX;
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
        const rr = STORM_RADIUS_PX + e.radius;
        if ((e.x - cx) ** 2 + (e.y - cy) ** 2 > rr * rr) continue;
        if (hitKeys.includes(e.uid)) continue;
        hitKeys.push(e.uid);
        this.hitEnemyDirect(e, w);
        hits++;
      }
      for (let bi = 0; bi < BOSS_COUNT; bi++) {
        const b = this.bossState[bi];
        if (!b || !b.alive || b.hp <= 0) continue;
        const rr = STORM_RADIUS_PX + BOSS_HIT_RADIUS_PX;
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
          const rr = e.radius + LANTERN_ORB_HIT_RADIUS_PX;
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
          const rr = BOSS_HIT_RADIUS_PX + LANTERN_ORB_HIT_RADIUS_PX;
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
      const reach = r + e.radius;
      if ((e.x - this.px) ** 2 + (e.y - this.py) ** 2 <= reach * reach) { hasTarget = true; break; }
    }
    if (!hasTarget) {
      for (let i = 0; i < BOSS_COUNT; i++) {
        const b = this.bossState[i];
        if (!b || !b.alive || b.hp <= 0) continue;
        const reach = r + BOSS_HIT_RADIUS_PX;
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
      const reach = r + e.radius;
      if ((e.x - this.px) ** 2 + (e.y - this.py) ** 2 > reach * reach) continue;
      e.slowFactor = Math.max(e.slowFactor, w.slow);
      e.slowTimer = Math.max(e.slowTimer, WINTER_AURA_SLOW_TIME_S);
      e.freezeTimer = Math.max(e.freezeTimer, WINTER_AURA_FREEZE_S);
      const d = damageFor(tickDamage, false, 0, this.combatRng.next());
      e.hp -= d.finalDamage;
      this.addDamage(w.id, d.finalDamage);
      if (e.hp <= 0) e.alive = false;
      if (e.hp > 0) this.emitHit(e, d.finalDamage, w.weaponId);
      anyHit = true;
    }
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || !b.alive || b.hp <= 0) continue;
      const reach = r + BOSS_HIT_RADIUS_PX;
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
    if (e.hp <= 0) e.alive = false;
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
      const result = chestRewards(build.weapons, build.passives, elapsed, this.combatRng);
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
    };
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
      } else {
        // Inaktiver/verstorbener Slot: parken (kein Geister-Render, wie K1.3).
        v.x[i] = PARK_M;
        v.z[i] = PARK_M;
        v.hpRatio[i] = 0;
        v.facing[i] = 0;
        v.alive[i] = 0;
      }
    }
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
