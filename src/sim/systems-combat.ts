/**
 * M11-S3-2 (m11-split-systems-2, Plan v2 S4 Karte 7): Kampf-/Projektil-Kern
 * als reine Funktionen — Projektil-Kinematik (Life-Decay, sanftes Homing,
 * Integration), Treffer-Test, Schadensanwendung (Boss-Enrage, Crit-Roll,
 * Kill-Erkennung) und Knockback-Masse — Op-für-Op-Kopien der v1-Logik aus
 * `src/systems/CombatSystem.ts` (m10-Stand: updateProjectiles, hitEnemy,
 * bossNearby, explode-Overlap).
 *
 * ── S3-1-Präzedenz (Bindenotiz für den Merge) ───────────────────────────────
 * Wie S3-1 (`src/sim/systems-movement.ts`) definiert diese Datei die
 * Entity-Sichten **strukturell** (`CombatEnemyView` erfüllt EnemyRuntime ohne
 * Import — der zieht Phaser-Typen). Die v1-Seite wird in K2 Adapter: sie ruft
 * diese Funktionen auf und behält ausschließlich Phaser-nahen Code (Sprites,
 * FX, DamageNumbers, Audio). Der Adapter-Anschluss läuft über
 * `CombatSystem.ts`/`ProjectilePool.ts` (beide im Lane-Claim); `Run.ts` bleibt
 * unberührt (nicht im Claim — siehe docs/lanes/m11-split-systems-2.md).
 *
 * Einheiten: v1-Pixel (bit-exakter Spiegelpfad, siehe S1 sim/state.ts). Die
 * EINZIGE Umrechnungsstelle v1-Pixel ↔ Meter bleibt `src/sim/units.ts`
 * (pxToM/mToPx) — diese Datei rechnet ausschließlich in v1-Pixeln.
 *
 * Import-Regel: ganz `src/sim` importiert nie `phaser`/`three`
 * (Guard: tests/sim-render-guard.test.ts). Kein Verhaltens-/Balance-Change:
 * alles Op-für-Op, Reihenfolge der RNG-Streams (Crit-Roll) unverändert.
 */
import { knockbackVector } from "../logic/combat";
import { knockbackFor } from "../logic/feedback";
import { rollCrit, critDamage } from "../logic/damage-numbers";

/**
 * v1: Ein aktiver Boss im Umkreis von 320 px ist das Ziel des ersten
 * Projektils je Salve (M6-Balance, CombatSystem.bossNearby).
 */
export const BOSS_FOCUS_RADIUS_PX = 320;

/** v1: Feuervögel kurven sanfter als Ember (updateProjectiles). */
export const PHOENIX_TURN_RATE = 3;
/** v1: Homing-Turn-Rate aller anderen zielenden Projektile (rad/s). */
export const DEFAULT_TURN_RATE = 6;

/**
 * Strukturell: was der Kampf-Kern von einem Gegner liest/schreibt (EnemyRuntime
 * erfüllt das Shape ohne Import; Feldform von S1 `EnemySoA` — x/y/vx/vy/hp).
 */
export interface CombatEnemyView {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  radius: number;
  /** Referenz-HP für die Knockback-Masse (v1 e.maxHp). */
  maxHp: number;
  /** Spawn-UID (hit-Set des Projektils, Pooling-sicher). */
  uid: number;
  alive: boolean;
  boss: boolean;
  /** Kampfzeit des Gegners in s (v1 e.age, Boss-Enrage-Schwelle). */
  age: number;
}

/** Parameter eines Projektil-Schritts (Adapter befüllt, Objekt wiederverwendet). */
export interface ProjectileStepParams {
  /** Feste Schrittlänge (v1: SIM_MAX_STEP). */
  dt: number;
  /** Ziel existiert UND ist noch live (v1: target && target.alive && uid match). */
  hasTarget: boolean;
  /** Ziel-Position (v1-Pixel) — Homing-Anker. */
  targetX: number;
  targetY: number;
  /** v1 p.weaponId — nur "phoenix" dreht anders (Konstanten oben). */
  weaponId: string;
}

/** Ergebnis des Projektil-Schritts (Adapter schreibt in das Runtime-Objekt). */
export interface ProjectileStepResult {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Rest-Lebenszeit in s; <= 0 ⇒ Projektil stirbt (v1: active = false). */
  life: number;
}

/**
 * Ein Projektil-Schritt, Op-für-Op die Arithmetik aus v1
 * `CombatSystem.updateProjectiles` (Zeilen 1098–1114, m10-Stand):
 *   life -= dt → Homing (Winkel-Diff auf ±π gewrappt, Turn-Rate geklemmt,
 *   Geschwindigkeit aus hypot erhalten, Winkel + turn) → x += vx·dt.
 * Sprite-Position/Rotation, Trails und Phoenix-Flatter-Frames bleiben beim
 * Adapter (Phaser-nah); die Reihenfolge life→homing→Integration ist v1.
 */
export function stepProjectileKinematics(
  x: number,
  y: number,
  vx: number,
  vy: number,
  life: number,
  p: ProjectileStepParams,
): ProjectileStepResult {
  let life2 = life - p.dt;
  if (p.hasTarget) {
    const desired = Math.atan2(p.targetY - y, p.targetX - x);
    const current = Math.atan2(vy, vx);
    let diff = desired - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    // Feuervögel kurven sanfter, damit der Fächer als Schwarm sichtbar bleibt.
    const turnRate = p.weaponId === "phoenix" ? PHOENIX_TURN_RATE : DEFAULT_TURN_RATE;
    const turn = Math.max(-turnRate * p.dt, Math.min(turnRate * p.dt, diff));
    const speed = Math.hypot(vx, vy);
    const angle = current + turn;
    vx = Math.cos(angle) * speed;
    vy = Math.sin(angle) * speed;
  }
  return {
    x: x + vx * p.dt,
    y: y + vy * p.dt,
    vx,
    vy,
    life: life2,
  };
}

/**
 * Treffer-Test Projektil ↔ Gegner, Op-für-Op die v1-Overlap-Zeile
 * (updateProjectiles UND explode): `(e.x-p.x)² + (e.y-p.y)² > (r+p.radius)²`
 * ⇒ kein Treffer. Der hit-Set (p.hit.has(uid)) bleibt beim Adapter — er ist
 * Pool-Zustand, nicht Arithmetik.
 */
export function projectileOverlapsEnemy(
  px: number,
  py: number,
  pRadius: number,
  ex: number,
  ey: number,
  eRadius: number,
): boolean {
  return (ex - px) ** 2 + (ey - py) ** 2 <= (eRadius + pRadius) ** 2;
}

/**
 * v1-Knockback-Masse: `Math.max(0.6, Math.min(2.5, e.maxHp / 60))` — ein
 * Gegner mit viel HP nimmt weniger Rückstoß (updateProjectiles UND
 * updateSwings, identische Zeile).
 */
export function hitMassFor(maxHp: number): number {
  return Math.max(0.6, Math.min(2.5, maxHp / 60));
}

/**
 * Knockback-Impuls eines Projektil-Treffers, Op-für-Op v1
 * (updateProjectiles Zeilen 1162–1164): knockbackFor(base, Masse) →
 * knockbackVector von der Trefferposition weg → {vx, vy}-Anteil.
 * Der Adapter addiert die Anteile auf e.vx/e.vy.
 */
export function projectileKnockback(
  px: number,
  py: number,
  ex: number,
  ey: number,
  baseKnockback: number,
  maxHp: number,
): { vx: number; vy: number } {
  const mass = hitMassFor(maxHp);
  return knockbackVector(px, py, ex, ey, knockbackFor(baseKnockback, mass));
}

/** Ergebnis der Schadensanwendung (Adapter wendet hp-/Feedback-Seite an). */
export interface DamageResult {
  /** v1 `scaled` (nach Boss-Enrage, vor Crit). */
  scaled: number;
  /** Crit? (RNG-Stream: genau EIN `rng.next()`-Konsum — Reihenfolge wie v1). */
  crit: boolean;
  /** v1 `finalDamage` (crit ? critDamage(scaled) : scaled). */
  finalDamage: number;
}

/**
 * Schadensanwendung, Op-för-Op der deterministischen Kern von v1
 * `CombatSystem.hitEnemy` (Zeilen 1216–1218):
 *   Boss-Enrage: ab 20 s Kampfdauer +10 %/s erlittener Schaden (M6-Balance)
 *   → Crit-Roll (genau ein RNG-Konsum) → Crit-Schaden.
 * hp-Abzug, flash, Damage-Label, onHit-Event und Kill-Erkennung
 * (`wasAlive && e.hp <= 0`) bleiben beim Adapter — nur die Mathematik wandert.
 */
export function damageFor(
  damage: number,
  isBoss: boolean,
  bossAge: number,
  critRoll: number,
): DamageResult {
  // M6-Balance: Boss-Enrage. Ab 20 s Kampfdauer steigt der erlittene Schaden
  // um 10 %/s, damit ein Boss nicht durch Positionierungs-/Trash-Pech 60 s
  // überschreitet (beobachtete Ausreißer 88–99 s).
  const scaled = isBoss && bossAge > 20 ? damage * (1 + (bossAge - 20) * 0.1) : damage;
  const crit = rollCrit(critRoll);
  const finalDamage = crit ? critDamage(scaled) : scaled;
  return { scaled, crit, finalDamage };
}

/**
 * Boss-Fokus des ersten Projektils je Salve, Op-für-Op v1 `bossNearby`
 * (M6-Balance, CombatSystem Zeilen 68–74): erster aktiver Boss mit hp > 0 im
 * Umkreis BOSS_FOCUS_RADIUS_PX (320 px), sonst null.
 */
export function bossNearbyInRadius(
  enemies: readonly CombatEnemyView[],
  px: number,
  py: number,
): CombatEnemyView | null {
  for (const e of enemies) {
    if (!e.alive || e.hp <= 0 || !e.boss) continue;
    if ((e.x - px) ** 2 + (e.y - py) ** 2 <= BOSS_FOCUS_RADIUS_PX * BOSS_FOCUS_RADIUS_PX) return e;
  }
  return null;
}
