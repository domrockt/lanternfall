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
  stepEnemyMovement,
  stepPlayerMovement,
  type EnemyMoveParams,
} from "../sim/systems-movement";
import { advanceSpawnBudget, elitePackCount, pickEnemy, ringSpawnOffsets } from "../sim/systems-waves";
import { waveForMinute } from "../data/waves";
import { ENEMIES, ENEMY_LIST } from "../data/enemies";
import type { EnemyDef, EnemyId } from "../data/types";
import { SeededRng } from "../logic/rng";
import { SpatialHash } from "../systems/SpatialHash";
import type { SimSource } from "./mockSim";

/** Fixer Seed der Bind-Quelle (Determinismus-Tor, Test + Probe). */
export const SIM_BIND_SEED = 90210;

/** Park-Position (Meter) für ungenutzte/tote Slots — weit außerhalb des Felds. */
export const PARK_M = -1000;

/** Spawn-Ring um den Spieler (außerhalb des logischen Screens 640×360). */
const SPAWN_RING_RADIUS_PX = 380;

/** Spieler-Bot: Basistempo (px/s) und Richtungs-Drall (rad/Tick). */
const BOT_SPEED_PX = 64;
const BOT_TURN = 0.004;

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
}

/** Mock-typ -> Atlas-Zeile (0 Ratte / 1 Irrlicht / 2 Moorleiche): nach Größe. */
function atlasRowForDef(def: EnemyDef): number {
  if (def.radius >= 10) return 2;
  if (def.radius >= 8) return 1;
  return 0;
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

  /** Echter SimView-Vertrag (src/sim/view.ts) über den SoA-Kern. */
  readonly simView: RealSimView;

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
          if (id) this.spawnOnRing(id);
        }
      }
    }
    const scaled = advanceSpawnBudget(this.spawnBudget, wave.spawnRate, SIM_TICK_STEP);
    this.spawnBudget = scaled.budget;
    for (let i = 0; i < scaled.count; i++) {
      const id = pickEnemy(wave.mix, this.rng);
      if (id) this.spawnOnRing(id);
    }

    // 3) Bewegung: Hash neu befüllen, je Slot spiegeln → Sim-Kern-Schritt →
    //    Rückschrieb in die Entity (Reihenfolge wie Run.updateEnemies).
    this.hash.rebuild(this.entities);
    const n = this.entities.length;
    this.soa.count = n;
    for (let i = 0; i < n; i++) {
      const e = this.entities[i];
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

  private spawnOnRing(id: EnemyId): void {
    const a = this.rng.next() * Math.PI * 2;
    const r = SPAWN_RING_RADIUS_PX * (0.9 + this.rng.next() * 0.2);
    this.spawnAt(id, this.px + Math.cos(a) * r, this.py + Math.sin(a) * r);
  }

  private spawnAt(id: EnemyId, x: number, y: number): void {
    if (this.entities.length >= ENEMY_SOA_CAPACITY) return; // Pool-Deckel
    const def = ENEMIES[id];
    const e: BindEnemy = {
      x,
      y,
      vx: 0,
      vy: 0,
      hp: def.hp,
      radius: def.radius,
      speed: def.speed,
      alive: true,
      boss: false,
      elite: false,
      freezeTimer: 0,
      slowTimer: 0,
      slowFactor: 0,
      telegraph: 0,
      defIndex: ENEMY_LIST.indexOf(def),
      dirX: 0,
      dirY: 0,
      uid: this.nextUid++,
    };
    this.entities.push(e);
    this.soa.refreshFrom(this.entities.length - 1, e, e.defIndex);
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
        const defIndex = soa.type[i];
        v.type[i] = defIndex === ENEMY_TYPE_NONE
          ? 0
          : atlasRowForDef(ENEMY_LIST[defIndex]);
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
