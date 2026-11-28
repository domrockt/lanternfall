/**
 * M11-S1 (Karte m11-split-units K2): Bewegungs-/Separations-Kern auf SoA-Arrays.
 *
 * Das erste migrierte System (Plan v2.md S1): Separation + Rückstoß-Decay +
 * Integration + Welt-Clamp laufen auf den flachen Arrays aus `sim/state.ts`.
 * Die Arithmetik ist **bewusst Op-für-Op die v1-Logik** aus
 * `Run.updateEnemies` (m10-Stand) — jede Umstellung (Reihenfolge, Assoziativ-
 *ität, Konstanten) würde das Determinismus-Tor dieser Lane brechen. Der
 * Adapter in `Run.updateEnemies` ruft je Gegner `stepEnemyMovement` auf und
 * schreibt die vier Bewegungswerte sofort in die Entity zurück: der
 * SpatialHash hält Entity-Referenzen und liest Positionen live (die v1-
 * Separation ist reihenfolgeabhängig — Nachbarn mit kleinerem Index haben
 * ihren Schritt schon hinter sich), daher keine verdeckte zweite Wahrheit.
 *
 * Was hier NICHT passiert: KI (`stepEnemyAi`), Swarm-Wobble, Timer (freeze/
 * slow/telegraph/age) und Terrain-Cache bleiben in Run.ts — sie migrieren in
 * S3–S5 (Plan v2.md).
 *
 * Einheiten: v1-Pixel (bit-exakter Spiegelpfad, siehe sim/state.ts).
 */
import { WORLD_SIZE } from "../../config";
import { clampKnockbackSpeed } from "../../logic/feedback";
import { separationPush } from "../../logic/separation";
import type { SpatialHash } from "../../systems/SpatialHash";
import type { EnemySoA } from "../state";

/** v1: Separation nur nahe am Spieler (LOD — Nachbarsuche ist teuer). */
export const SEPARATION_VIEW_RANGE_PX = 460;
/** v1: Query-Pad über den Radien hinaus (erfasst Nachbarzellen sicher). */
export const SEPARATION_QUERY_PAD_PX = 10;
/** v1: Welt-Rand in Pixeln (Clamp unten/oben). */
export const WORLD_MARGIN_PX = 10;
/** v1: Separations-Grundverstärkung am Integrations-/Geschwindigkeitsterm. */
export const SEPARATION_SPEED_GAIN = 1.2;
/** v1: Decay-Faktor des Knockbacks pro Sekunde. */
export const KNOCKBACK_DECAY_PER_SEC = 7;

const WORLD_MIN = WORLD_MARGIN_PX;
const WORLD_MAX = WORLD_SIZE - WORLD_MARGIN_PX;

/** strukturell: was die Separation von Hash-Nachbarn liest (kein Phaser-Import). */
export interface SeparationNeighbor {
  x: number;
  y: number;
  radius: number;
  alive: boolean;
}

/** Parameter je Gegner und Schritt (vom Adapter befüllt, Objekt wiederverwendet). */
export interface EnemyMoveParams {
  /** Spieler-Position (v1-Pixel) — Anker der Separations-LOD-Schranke. */
  playerX: number;
  playerY: number;
  /** Eigener Kollisionsradius (px). */
  radius: number;
  /** Spawn-UID (deterministischer Fallback/Tangential-Anteil). */
  uid: number;
  /** Basis-Tempo (px/s) aus der Def. */
  speed: number;
  /** Freeze/Slow-Multiplikator (0..1, Run-Status). */
  statusMul: number;
  /** Tempo-Multiplikator aus der KI dieses Schritts. */
  speedMul: number;
  /** Terrain-Faktor an der PRE-Move-Position (Run-Terrain-Cache). */
  terrainFactor: number;
  /** Bewegungsanteil der KI (nach Swarm-Wobble), normiert ~0..1. */
  moveX: number;
  moveY: number;
  /** Feste Schrittlänge (v1: SIM_MAX_STEP). */
  dt: number;
}

/** v1-Clamp-Semantik (Phaser.Math.Clamp: ternär, kein Math.min/max). */
export function clampWorld(v: number): number {
  if (v < WORLD_MIN) return WORLD_MIN;
  if (v > WORLD_MAX) return WORLD_MAX;
  return v;
}

/**
 * Ein Bewegungsschritt für Slot `i`: Separation akkumulieren, Knockback
 * decayen/klemmen, integrieren, an die Weltgrenzen klemmen — alles auf den
 * SoA-Arrays. `self` ist die eigene Entity (für den `n === self`-Vergleich im
 * Hash-Bucket); der Adapter schreibt x/y/vx/vy danach in die Entity zurück.
 *
 * Op-für-Op-Parität zu v1 (Run.updateEnemies):
 *   sx/sy aus queryCircle + separationPush → decay → clampKnockbackSpeed →
 *   speed = speed·statusMul·speedMul·terrain → x += (mx·speed + vx + sx·speed·1.2)·dt → Clamp.
 */
export function stepEnemyMovement<T extends SeparationNeighbor>(
  soa: EnemySoA,
  i: number,
  hash: SpatialHash<T>,
  scratch: T[],
  self: T,
  p: EnemyMoveParams,
): void {
  // OOB-Schutz (Review-Hinweis): Slots jenseits der Kapazität werden nicht
  // bewegt — sonst läse soa.x[i] = undefined und der Adapter-Rückschrieb
  // schriebe undefined in die Entity. Practisch unerreichbar (Spawner-Cap
  // << ENEMY_SOA_CAPACITY, Summons/Splits gehen an der Cap vorbei), aber
  // abgeschlossen statt angenommen.
  if (i < 0 || i >= soa.capacity) return;
  const x0 = soa.x[i];
  const y0 = soa.y[i];

  // Separation: Gegner stapeln sich nicht auf einem Pixel. Weit außerhalb
  // des Views (LOD) entfällt die Nachbarsuche — wie v1.
  let sx = 0;
  let sy = 0;
  const ddx = x0 - p.playerX;
  const ddy = y0 - p.playerY;
  if (ddx * ddx + ddy * ddy < SEPARATION_VIEW_RANGE_PX * SEPARATION_VIEW_RANGE_PX) {
    hash.queryCircle(x0, y0, p.radius + SEPARATION_QUERY_PAD_PX, scratch);
    for (let k = 0; k < scratch.length; k++) {
      const n = scratch[k];
      if (n === self || !n.alive) continue;
      const push = separationPush(x0, y0, p.radius, n.x, n.y, n.radius, p.uid);
      if (push) {
        sx += push.x;
        sy += push.y;
      }
    }
  }

  const decay = Math.max(0, 1 - KNOCKBACK_DECAY_PER_SEC * p.dt);
  let vx = soa.vx[i] * decay;
  let vy = soa.vy[i] * decay;
  // Mehrere Treffer im selben Substep dürfen sich nicht zu einem Sprung
  // addieren: Rückstoß bleibt sichtbar, aber unter der Höchstgeschwindigkeit.
  const kb = clampKnockbackSpeed(vx, vy);
  vx = kb.vx;
  vy = kb.vy;
  soa.vx[i] = vx;
  soa.vy[i] = vy;

  const speed = p.speed * p.statusMul * p.speedMul * p.terrainFactor;
  soa.x[i] = x0 + (p.moveX * speed + vx + sx * speed * SEPARATION_SPEED_GAIN) * p.dt;
  soa.y[i] = y0 + (p.moveY * speed + vy + sy * speed * SEPARATION_SPEED_GAIN) * p.dt;
  soa.x[i] = clampWorld(soa.x[i]);
  soa.y[i] = clampWorld(soa.y[i]);
}
