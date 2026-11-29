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
import { pxToM } from "../sim/units";
import {
  clampSpawnPoint,
  clampWorld,
  stepEnemyMovement,
  stepPlayerMovement,
  type EnemyMoveParams,
} from "../sim/systems-movement";
import { advanceSpawnBudget, elitePackCount, pickEnemy, ringSpawnOffsets } from "../sim/systems-waves";
import { maxActiveEnemies, pickRecycleIndex } from "../logic/scaling";
import { waveForMinute } from "../data/waves";
import { ENEMIES, ENEMY_LIST } from "../data/enemies";
import { BOSSES } from "../data/bosses";
import {
  accrueBossCatchup,
  BOSS_COUNT,
  bossSpeedFor,
  stepBossDirector,
} from "../sim/systems-boss";
import type { EnemyId } from "../data/types";
import { SeededRng } from "../logic/rng";
import { SpatialHash } from "../systems/SpatialHash";
import { SimEventRing } from "../sim/events";
import { applyXp, type XpState } from "../sim/systems-waves";
import type { SimSource } from "./mockSim";

/** Fixer Seed der Bind-Quelle (Determinismus-Tor, Test + Probe). */
export const SIM_BIND_SEED = 90210;

/**
 * Kapazität des Level-Up-Rings (K1 m11-render3d-simsource-levelup): Level-Ups
 * sind selten (einzelne Ereignisse, keine Treffer-Flut) — kleiner fester Ring;
 * Überlauf würde `ring.dropped` zählen (Messsignal, Muster events.ts).
 */
export const SIM_LEVELUP_EVENT_CAPACITY = 16;

/** Park-Position (Meter) für ungenutzte/tote Slots — weit außerhalb des Felds. */
export const PARK_M = -1000;

/** Spawn-Ring um den Spieler (außerhalb des logischen Screens 640×360). */
const SPAWN_RING_RADIUS_PX = 380;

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

/** Frame-Zyklus der Interimslösung: 4 Lauf-Frames über 32 Ticks. */
const FRAME_TICKS = 8;

/** Separierradius-Pad für die Hash-Abfrage (siehe systems-movement). */
const SEPARATION_QUERY_PAD_PX = 10;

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
  alive: boolean;
  /** Bewegungsrichtung des letzten Schritts (→ facing-Oktant). */
  dirX: number;
  dirY: number;
  /** Sekunden in Folge jenseits der Catch-up-Distanz (accrueBossCatchup). */
  farSeconds: number;
  /** Angriffs-Pause (BossAgentTiming-Form, hier ungenutzt — keine Angriffe). */
  timer: number;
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
    x: new Float32Array(ENEMY_SOA_CAPACITY),
    z: new Float32Array(ENEMY_SOA_CAPACITY),
    vx: new Float32Array(ENEMY_SOA_CAPACITY),
    vz: new Float32Array(ENEMY_SOA_CAPACITY),
    type: new Uint8Array(ENEMY_SOA_CAPACITY),
    frame: new Uint8Array(ENEMY_SOA_CAPACITY),
    facing: new Uint8Array(ENEMY_SOA_CAPACITY),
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

  constructor(seed = SIM_BIND_SEED) {
    this.seed = seed;
    this.rng = new SeededRng(seed);
    this.simView = new RealSimView(this.soa);
    this.label = `REAL (bound, seed=${seed})`;
    this.syncPlayer(0, 0, 0, 1);
    // Kapazitäts-Contract: BillboardLayer liest sim.count beim Bau — die
    // Render-Sicht muss also schon VOR dem ersten Tick die volle Kapazität
    // melden (alle Slots geparkt, aliveCount = 0).
    this.mirrorRenderView();
    this.mirrorBosses();
  }

  // ── SimSource-Vertrag (K2) ────────────────────────────────────────────────

  /** Animationszeit tick-gebunden (Lücke 9): tick/HZ + alpha·tickStep. */
  animTime(): number {
    return this.tick.value / SIM_TICK_HZ + this.clock.alpha * SIM_TICK_STEP;
  }

  readonly tickNow = (): number => this.tick.value;

  /** Echte (lebende) Gegnerzahl — view.count ist die KAPAZITÄT, siehe unten. */
  readonly enemyCount = (): number => this.aliveCount;

  /**
   * Nimmt Echtzeit-dt auf und spielt die fälligen festen Ticks (SimClock-
   * Akkumulator). Frame-raten-unabhängig: gleiche dt-Summe → gleiche Ticks.
   */
  advance(dtSeconds: number): void {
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

    // 1) Spieler-Bot (deterministisch, kein Input) — Schritt über den echten
    //    Sim-Kern (stepPlayerMovement, op-für-op v1-Arithmetik).
    const p = this.playerParams;
    p.dx = Math.cos(t * BOT_TURN) * 0.6;
    p.dy = Math.sin(t * BOT_TURN) * 0.6;
    const res = stepPlayerMovement(this.px, this.py, p);
    this.px = res.x;
    this.py = res.y;
    this.syncPlayer(res.lookX, res.lookY, p.dx, p.dy);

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
        const offsets = ringSpawnOffsets(count, SPAWN_RING_RADIUS_PX);
        for (let i = 0; i < offsets.length; i++) {
          const id = pickEnemy(wave.mix, this.rng);
          if (id) this.spawnAt(id, this.px + offsets[i].x, this.py + offsets[i].y);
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
    const scaled = advanceSpawnBudget(this.spawnBudget, wave.spawnRate, SIM_TICK_STEP);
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
    const cap = maxActiveEnemies(elapsed, GAME_WIDTH, GAME_HEIGHT);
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
    for (let i = 0; i < toSpawn; i++) {
      const id = pickEnemy(wave.mix, this.rng);
      if (id) this.spawnOnRing(id);
    }

    // 2b) Boss-Director (K2 m11-render3d-boss-sim-bind): fällige Bosse spawnen,
    //     op-für-op zu Run.trySpawnScheduledBosses. dawn=false — die Bind-Quelle
    //     führt kein Dämmerungs-Endspiel (Endboss spawnt bei FINAL_BOSS_AT).
    const due = this.bossDue;
    const dueCount = stepBossDirector(this.bossFlags, elapsed, false, due);
    for (let i = 0; i < dueCount; i++) this.spawnBossAt(due[i]);

    // 3) Bewegung: Hash neu befüllen, je Slot spiegeln → Sim-Kern-Schritt →
    //    Rückschrieb in die Entity (Reihenfolge wie Run.updateEnemies).
    this.hash.rebuild(this.entities);
    const n = this.entities.length;
    this.soa.count = n;
    for (let i = 0; i < n; i++) {
      const e = this.entities[i];
      e.age += SIM_TICK_STEP;
      const ddx = this.px - e.x;
      const ddy = this.py - e.y;
      const len = Math.hypot(ddx, ddy) || 1;
      e.dirX = ddx / len;
      e.dirY = ddy / len;
      this.soa.refreshFrom(i, e, e.defIndex);
      const p = this.moveParams;
      p.playerX = this.px;
      p.playerY = this.py;
      p.radius = e.radius;
      p.uid = e.uid;
      p.speed = e.speed;
      p.moveX = e.dirX;
      p.moveY = e.dirY;
      stepEnemyMovement(this.soa, i, this.hash, this.scratch, e, p);
      e.x = this.soa.x[i];
      e.y = this.soa.y[i];
      e.vx = this.soa.vx[i];
      e.vy = this.soa.vy[i];
    }

    // 3b) Boss-Bewegung (K2, Interim — siehe Lane-Doku): Annäherung an den
    //     Spieler-Bot mit BOSSES[i].speed px/s, Catch-up über den Sim-Export
    //     bossSpeedFor (accrueBossCatchup als Agent-Form, px-Raum wie v1).
    for (let i = 0; i < BOSS_COUNT; i++) {
      const b = this.bossState[i];
      if (!b || !b.alive) continue;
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
      b.x = clampWorld(b.x);
      b.y = clampWorld(b.y);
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

  // ── Intern ────────────────────────────────────────────────────────────────

  private syncPlayer(lookX: number, lookY: number, moveX: number, moveY: number): void {
    this.playerSoa.set(this.px, this.py, 100, facingOctant(lookX, lookY), 0);
    this.view.playerX = pxToM(this.px);
    this.view.playerZ = pxToM(this.py);
    this.view.playerDirX = moveX;
    this.view.playerDirZ = moveY;
    this.view.time = this.animTime();
  }

  private spawnOnRing(id: EnemyId, elite = false): void {
    const a = this.rng.next() * Math.PI * 2;
    const r = SPAWN_RING_RADIUS_PX * (0.9 + this.rng.next() * 0.2);
    this.spawnAt(id, this.px + Math.cos(a) * r, this.py + Math.sin(a) * r, elite);
  }

  private spawnAt(id: EnemyId, x: number, y: number, elite = false): void {
    if (this.entities.length >= ENEMY_SOA_CAPACITY) return; // Pool-Deckel
    // Sim-Grenze (m11-render3d-simsource-clamp-spawns K2): kein Gegner spawnt
    // außerhalb des Felds — derselbe Clamp wie der Sim-Kern (SSOT-Exporte,
    // systems-movement.ts, keine zweite Wahrheitsquelle).
    const sp = clampSpawnPoint(x, y);
    const def = ENEMIES[id];
    const e: BindEnemy = {
      x: sp.x,
      y: sp.y,
      vx: 0,
      vy: 0,
      hp: def.hp,
      radius: def.radius,
      speed: def.speed,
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
    // Sim-Grenze (K2): auch der Boss-Spawn klemmt an derselben SSOT-Grenze
    // (v1-Referenz: Spawner.spawnBossAt clampt den Ring ebenfalls).
    const bsp = clampSpawnPoint(
      this.px + Math.cos(a) * SPAWN_RING_RADIUS_PX,
      this.py + Math.sin(a) * SPAWN_RING_RADIUS_PX,
    );
    this.bossState[index] = {
      x: bsp.x,
      y: bsp.y,
      hp: def.hp,
      alive: true,
      dirX: 0,
      dirY: 0,
      farSeconds: 0,
      timer: 0,
    };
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
    const res = applyXp(this.xpState, amount);
    this.xpState.level = res.level;
    this.xpState.xp = res.xp;
    this.xpState.pendingLevelUps = 0;
    for (let l = before + 1; l <= res.level; l++) {
      this.events.pushLevelUp(this.tick.value, l);
      this.levelUpsEmitted++;
    }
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
        v.hpRatio[i] = b.hp / BOSSES[i].hp;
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
      } else {
        // Toter Slot: parken (kein Geister-Render, Review-FAIL K1.3)
        this.parkSlot(i);
      }
    }
    for (let i = n; i < ENEMY_SOA_CAPACITY; i++) this.parkSlot(i);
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
  }
}

/** Fabrik für main.ts (K2-Injektion) und Tests. */
export function createSimBindSource(seed = SIM_BIND_SEED): SimBindSource {
  return new SimBindSource(seed);
}

/** EnemyMirrorSource-Form ist erfüllt (strukturell, siehe BindEnemy). */
export type BindEnemyMirror = EnemyMirrorSource;
