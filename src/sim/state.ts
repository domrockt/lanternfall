/**
 * M11-S1 (Karte m11-split-units K2): SoA-Kern der Simulation.
 *
 * Leitfaden §5.1: Zustand in flachen typisierten Arrays (Struct-of-Arrays) —
 * keine Objekte pro Gegner pro Frame. Pools wie in v1 (der v1-EnemyPool bleibt
 * Eigentümer der Entity-Objekte; dieser Kern spiegelt die Bewegungs-/Status-
 * kerndaten in Arrays, bis die weiteren Systeme migrieren — der Adapter in
 * `Run.updateEnemies` hält beide Sichten zusammen).
 *
 * Einheiten: die Arrays führen in S1 **v1-Pixel** — das ist der bit-exakte
 * Spiegelpfad zur v1-Logik (Determinismus-Tor: gleicher Seed → identische
 * Lauf-Statistik). Meter-Sichten ausschließlich über `units.ts`
 * (`mx()`/`my()` — die EINZIGE Umrechnungsstelle, pxToM/mToPx).
 *
 * Import-Regel: dieses Modul (und ganz `src/sim`) importiert nie `phaser`
 * oder `three` (Guard: tests/sim-render-guard.test.ts). Die gespiegelten
 * Entities werden nur strukturell typisiert (kein EnemyRuntime-Import —
 * der zieht Phaser-Typen).
 */
import { pxToM } from "./units";

/** Bitflags im `flags`-Byte (v1-Status, vom Adapter gespiegelt). */
export const ENEMY_FLAGS = {
  alive: 1 << 0,
  boss: 1 << 1,
  elite: 1 << 2,
  frozen: 1 << 3,
  slowed: 1 << 4,
  telegraph: 1 << 5,
} as const;

/**
 * Was der Adapter je Gegner in den Kern spiegelt (strukturell — EnemyRuntime
 * erfüllt das Schnittstellenshape ohne Import).
 */
export interface EnemyMirrorSource {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  alive: boolean;
  boss: boolean;
  elite: boolean;
  freezeTimer: number;
  slowTimer: number;
  slowFactor: number;
  telegraph: number;
}

/** Kapazität des SoA-Kerns (Pool-Deckel v1 liegt deutlich darunter). */
export const ENEMY_SOA_CAPACITY = 1024;

/** type = „unbenutzt/ohne Def-Mapping“ (Adapter mappt Def → Index). */
export const ENEMY_TYPE_NONE = -1;
/** frame/facing: Render-Mirror wird erst migriert, wenn die Frame-Logik folgt (S2/S3). */
export const ENEMY_FRAME_NONE = -1;

/**
 * Flacher Gegner-Zustand. Slot-Index = Position in der `active`-Liste des
 * Pools während des Bewegungs-Stages (Adapter schreibt je Schritt hinein und
 * die Bewegungsergebnisse je Gegner sofort zurück — der SpatialHash liest die
 * Entity-Felder live, daher keine verdeckte zweite Wahrheit).
 */
export class EnemySoA {
  readonly capacity: number;
  /** Position (v1-Pixel). */
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** Geschwindigkeit (v1-Pixel/s; Knockback-Anteil). */
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  /** Trefferpunkte. */
  readonly hp: Float64Array;
  /** Gegner-Typ als Index der v1-Def-Tabelle (Adapter-Mapping), -1 = ohne. */
  readonly type: Int32Array;
  /** Animations-Frame (Mirror; S1 noch nicht befüllt → ENEMY_FRAME_NONE). */
  readonly frame: Int32Array;
  /** Blickrichtung (Mirror; S1 noch nicht befüllt → 0). */
  readonly facing: Int8Array;
  /** Status-Bitfeld (ENEMY_FLAGS). */
  readonly flags: Uint8Array;
  /** Anzahl belegter Slots im aktuellen Stage-Durchlauf. */
  count = 0;

  constructor(capacity = ENEMY_SOA_CAPACITY) {
    this.capacity = capacity;
    this.x = new Float64Array(capacity);
    this.y = new Float64Array(capacity);
    this.vx = new Float64Array(capacity);
    this.vy = new Float64Array(capacity);
    this.hp = new Float64Array(capacity);
    this.type = new Int32Array(capacity).fill(ENEMY_TYPE_NONE);
    this.frame = new Int32Array(capacity).fill(ENEMY_FRAME_NONE);
    this.facing = new Int8Array(capacity);
    this.flags = new Uint8Array(capacity);
  }

  /**
   * Spiegelt die aktiven Gegner in die Arrays (Slot = Listenposition).
   * `typeOf` liefert den Def-Index (Adapter mapping), sonst ENEMY_TYPE_NONE.
   */
  syncFrom(
    sources: readonly EnemyMirrorSource[],
    typeOf: (e: EnemyMirrorSource) => number,
  ): void {
    const n = Math.min(sources.length, this.capacity);
    this.count = n;
    for (let i = 0; i < n; i++) {
      this.setFrom(i, sources[i], typeOf(sources[i]));
    }
  }

  /**
   * Aktualisiert Slot `i` aus der Entity (Adapter ruft das JE Bewegungsschritt
   * auf, unmittelbar vor dem Kern). Die Entity ist die Live-Wahrheit: Die KI
   * kann zwischen Spiegel und Bewegung Positionen ändern (blink-Archetype),
   * und Summons pushen mid-Loop neue Slots, die `syncFrom` noch nicht sah
   * (v1 verarbeitet sie im selben Durchlauf — Reihenfolge wie v1).
   * OOB-Schutz: Summons/Splitter zählen nicht gegen den Pool-Deckel; Slots
   * jenseits der Kapazität werden verworfen statt NaN in die Arrays zu
   * schreiben (clampWorld(NaN) = NaN).
   */
  refreshFrom(i: number, e: EnemyMirrorSource, typeIndex: number): void {
    if (i < 0 || i >= this.capacity) return;
    this.setFrom(i, e, typeIndex);
    if (i >= this.count) this.count = i + 1;
  }

  /** Schreibt einen Slot aus einer Entity (Adapter-Aufruf). */
  setFrom(i: number, e: EnemyMirrorSource, typeIndex: number): void {
    this.x[i] = e.x;
    this.y[i] = e.y;
    this.vx[i] = e.vx;
    this.vy[i] = e.vy;
    this.hp[i] = e.hp;
    this.type[i] = typeIndex;
    let f = 0;
    if (e.alive) f |= ENEMY_FLAGS.alive;
    if (e.boss) f |= ENEMY_FLAGS.boss;
    if (e.elite) f |= ENEMY_FLAGS.elite;
    if (e.freezeTimer > 0) f |= ENEMY_FLAGS.frozen;
    if (e.slowTimer > 0 || e.slowFactor > 0) f |= ENEMY_FLAGS.slowed;
    if (e.telegraph > 0) f |= ENEMY_FLAGS.telegraph;
    this.flags[i] = f;
    // frame/facing bleiben ENEMY_FRAME_NONE/0, bis die Frame-/Blicklogik
    // selbst migriert (keine erfundenen Werte).
    this.frame[i] = ENEMY_FRAME_NONE;
    this.facing[i] = 0;
  }

  /** Position in Metern — Konsumstelle ausschließlich über units.ts. */
  mx(i: number): number {
    return pxToM(this.x[i]);
  }

  /** Position in Metern — Konsumstelle ausschließlich über units.ts. */
  my(i: number): number {
    return pxToM(this.y[i]);
  }
}

/** Spieler-Kernfelder (Spiegel; das Spieler-Movement migriert in S3). */
export class PlayerSoA {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  readonly hp: Float64Array;
  readonly type: Int32Array;
  readonly frame: Int32Array;
  readonly facing: Int8Array;
  readonly flags: Uint8Array;

  constructor() {
    this.x = new Float64Array(1);
    this.y = new Float64Array(1);
    this.vx = new Float64Array(1);
    this.vy = new Float64Array(1);
    this.hp = new Float64Array(1);
    this.type = new Int32Array(1);
    this.frame = new Int32Array(1).fill(ENEMY_FRAME_NONE);
    this.facing = new Int8Array(1);
    this.flags = new Uint8Array(1);
  }

  /** Kern-Spiegel aus dem Run (Adapter ruft je Sim-Schritt auf). */
  set(x: number, y: number, hp: number, facing: number, flags: number): void {
    this.x[0] = x;
    this.y[0] = y;
    this.hp[0] = hp;
    this.facing[0] = facing;
    this.flags[0] = flags;
    // vx/vy: das v1-Spieler-Movement führt keine Velocity — bleibt 0, bis das
    // Spieler-System migriert (S3). Keine erfundenen Werte.
  }

  mx(): number {
    return pxToM(this.x[0]);
  }

  my(): number {
    return pxToM(this.y[0]);
  }
}
