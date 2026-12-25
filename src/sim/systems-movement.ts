/**
 * M11-S3-1 (m11-split-systems-1, Plan v2.md Karte 4): Bewegungs-Update für
 * Spieler und Gegner auf der SoA-Feldform — Spieler-Integration, Separation,
 * Knockback-Decay/-Clamp, Integration und Welt-Clamp als reine Funktionen.
 *
 * Separation konsumiert `src/logic/separation.ts` (nur importiert — die
 * Funktionen bleiben dort; vgl. Muster requests.md-Präzedenzfälle). Der
 * SpatialHash wird nur als Typ referenziert (phaser-frei, siehe
 * tests/sim-render-guard.test.ts: ganz `src/sim/**` importiert nie
 * phaser/three/Szenen).
 *
 * ── S1/S2-Abhängigkeits-Notiz (S2-Präzedenz, Bindenotiz für den Merge) ─────
 * Diese Lane startete, bevor S1 (`m11-split-units`: src/sim/state.ts, clock.ts,
 * src/sim/systems/enemyMovement.ts) und S2 (`m11-split-events`) in main
 * gemergt waren. Wie S2 bewusst ohne S1-Compile-Abhängigkeit baute
 * (docs/lanes/m11-split-events.md, Abhängigkeits-Notiz), definiert diese Datei
 * die SoA-Feldform **strukturell** exakt wie S1 (`EnemySoA`/`PlayerSoA` in
 * src/sim/state.ts: x/y/vx/vy/hp als Float64Array, `count`, `capacity`) und
 * erfüllt die S1-Schnittstellen damit ohne Import. TypeScript strukturelle
 * Typisierung akzeptiert S1-Instanzen direkt.
 *
 * Nach dem Merge-Kettenlauf S0→S1→S2 gilt:
 * - Die Kern-Arithmetik (`stepEnemyMovement`) war Op-für-Op identisch zu
 *   S1 `src/sim/systems/enemyMovement.ts` (beide waren Op-für-Op-Kopien der
 *   v1-Logik aus `Run.updateEnemies`, m10-Stand). GEBUNDEN (m11-sim-movement-bind,
 *   Karte #15872): der Run-Adapter in `Run.updateEnemies` bindet diese Datei
 *   als EINZIGE Implementierung; das S1-Duplikat `src/sim/systems/
 *   enemyMovement.ts` ist entfernt (Duplikat-Konstanten/Logik diese Seite),
 *   der Pin tests/sim-enemy-movement.test.ts repointet — Begründung:
 *   docs/lanes/m11-sim-movement-bind.md. Bitgleichheit weiterhin nachgewiesen
 *   in tests/sim-movement.test.ts und tests/sim-enemy-movement.test.ts.
 * - Konstanten sind dupliziert wie in S1 (SEPARATION_VIEW_RANGE_PX u. a.);
 *   beim Zusammenziehen eine Seite entfernen, Werte sind identisch.
 * - Der Spieler-Schritt (`stepPlayerMovement`) ist die S3-Migration des
 *   v1-Spieler-Movements (`Run.movePlayer`, Arithmetik-Kern) — S1 hatte ihn
 *   bewusst ausgespart (state.ts: „Spieler-Movement migriert in S3“);
 *   `PlayerSoA.vx/vy` bleibt 0 (v1 führt keine Spieler-Velocity).
 *
 * Einheiten: v1-Pixel (bit-exakter Spiegelpfad, siehe S1 sim/state.ts).
 * Kein Verhaltens-/Balance-Change: alles Op-für-Op, inkl. der ternären
 * Clamp-Semantik von Phaser.Math.Clamp (kein Math.min/max — andere
 * NaN-Ergebnisse!).
 */
import { WORLD_SIZE } from "../config";
import { clampKnockbackSpeed } from "../logic/feedback";
import { separationPush } from "../logic/separation";
import type { SpatialHash } from "../systems/SpatialHash";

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

/**
 * SSOT-Konstanten der Kartenrand-Geometrie (m11-sim-kartenrand-kollision):
 * die Sim-Grenze in v1-Pixeln — dieselbe Geometrie, die die 3D-Barriere zeigt
 * (Folge-Karte m11-render3d-kartenrand-kulisse, Leitfaden §7.1). Konsumenten
 * (Spawner, BossSystem, Barriere-Kulisse) nehmen DIESE Konstanten, keine
 * hardcodierten 20/30/4096-Literale und keinen zweiten Margin.
 */
export const WORLD_CLAMP_MIN_PX = WORLD_MIN;
export const WORLD_CLAMP_MAX_PX = WORLD_MAX;

/**
 * Strukturell = S1 `EnemySoA` (src/sim/state.ts, Feldform): Position (v1-Pixel)
 * und Knockback-Geschwindigkeit in flachen Arrays; `count` = belegte Slots des
 * aktuellen Stage-Durchlaufs, `capacity` = Pool-Deckel.
 */
export interface EnemyMovementSoA {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  readonly capacity: number;
  count: number;
}

/** Strukturell = S1 `PlayerSoA` (Positionsteil; vx/vy bleiben 0 in v1). */
export interface PlayerMovementSoA {
  readonly x: Float64Array;
  readonly y: Float64Array;
}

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
 * SSOT-Grenzgeometrie (m11-sim-kartenrand-kollision, Vorgabe 2026-11-29 17:05Z):
 * clampWorld für beide Achsen EINER Spawn-Position. Die Sim-Grenze
 * [WORLD_MARGIN_PX, WORLD_SIZE − WORLD_MARGIN_PX] IST die Kartenrand-Geometrie,
 * die die 3D-Barriere zeigt (Folge-Karte m11-render3d-kartenrand-kulisse,
 * Leitfaden §7.1 „ein Generator, zwei Ausgaben“) — keine zweite Wahrheitsquelle.
 * Alle Spawn-Trichter (Gegner-Ring, Elite-Pakete, Bosse, Wellen-Sonderformen)
 * laufen über diese Funktion; Bewegung selbst clampt in stepPlayerMovement/
 * stepEnemyMovement.
 */
export function clampSpawnPoint(x: number, y: number): { x: number; y: number } {
  return { x: clampWorld(x), y: clampWorld(y) };
}

/**
 * Ein Bewegungsschritt für Slot `i`: Separation akkumulieren, Knockback
 * decayen/klemmen, integrieren, an die Weltgrenzen klemmen — alles auf den
 * SoA-Arrays. `self` ist die eigene Entity (für den `n === self`-Vergleich im
 * Hash-Bucket); der Adapter schreibt x/y/vx/vy danach in die Entity zurück.
 *
 * Op-für-Op-Parität zu v1 (Run.updateEnemies) UND zu S1 (stepEnemyMovement):
 *   sx/sy aus queryCircle + separationPush → decay → clampKnockbackSpeed →
 *   speed = speed·statusMul·speedMul·terrain → x += (mx·speed + vx + sx·speed·1.2)·dt → Clamp.
 */
export function stepEnemyMovement<T extends SeparationNeighbor>(
  soa: EnemyMovementSoA,
  i: number,
  hash: SpatialHash<T>,
  scratch: T[],
  self: T,
  p: EnemyMoveParams,
): void {
  // OOB-Schutz (S1-Review-Stand): Slots jenseits der Kapazität werden nicht
  // bewegt — sonst läse soa.x[i] = undefined und der Adapter-Rückschrieb
  // schriebe undefined in die Entity.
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

/** Parameter des Spieler-Schritts (v1 `Run.movePlayer`, Arithmetik-Kern). */
export interface PlayerMoveParams {
  /** Eingabe-/Bot-Richtung (analog, noch NICHT geklemmt). */
  dx: number;
  dy: number;
  /** Effektives Basistempo (v1: effectiveMoveSpeed(character.speed, agg)) in px/s. */
  speed: number;
  /** Terrain-Faktor an der PRE-Move-Position (Run-Terrain-Cache). */
  terrainFactor: number;
  /** Feste Schrittlänge (v1: SIM_MAX_STEP). */
  dt: number;
}

/** Ergebnis des Spieler-Schritts (Adapter schreibt posX/posY/moving/facing). */
export interface PlayerMoveResult {
  /** Neue Position (v1-Pixel, an den Weltrand geklemmt). */
  x: number;
  y: number;
  /** Blickrichtung (Einheitsvektor aus der ungeklemmten Länge; bei Stop 0/0). */
  lookX: number;
  lookY: number;
  /** v1 `moving` (false bei len < 0.001 — Position/Richtung bleiben). */
  moving: boolean;
  /** v1 `walkDir`: dominante Achse („side“/„up“/„down“), bei Stop unverändert. */
  walkDir?: "side" | "up" | "down";
}

/**
 * Spieler-Bewegungsschritt, Op-für-Op die Arithmetik aus v1 `Run.movePlayer`:
 *   len = hypot(dx,dy) → Stop-Schwelle 0.001 → look = d/len → Klemme auf 1 →
 *   speed = speed·terrain → posX += dx·speed·dt → Clamp(WELTRAND 10).
 * facing-Bot-Ziel (AutoPlay) und Sprite-Flip bleiben beim Adapter — hier nur
 * der reine Bewegungs-/Richtungs-Kern (S3-Scope: „Spieler-Movement migriert“).
 */
export function stepPlayerMovement(
  px: number,
  py: number,
  p: PlayerMoveParams,
  prevWalkDir?: "side" | "up" | "down",
): PlayerMoveResult {
  const dx = p.dx;
  const dy = p.dy;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) {
    // v1: früher Return — moving=false, Position, facing UND walkDir bleiben.
    return { x: px, y: py, lookX: 0, lookY: 0, moving: false, walkDir: prevWalkDir };
  }
  // Blickrichtung aus der ungeklemmten Länge, danach Sicherheitsklemme.
  // So bleibt facing auch bei (theoretisch) >1 langen Vektoren ein Einheitsvektor.
  const lookX = dx / len;
  const lookY = dy / len;
  let mx = dx;
  let my = dy;
  if (len > 1) {
    mx = dx / len;
    my = dy / len;
  }
  const speed = p.speed * p.terrainFactor;
  const walkDir = Math.abs(dx) > Math.abs(dy) ? "side" : dy < 0 ? "up" : "down";
  return {
    x: clampWorld(px + mx * speed * p.dt),
    y: clampWorld(py + my * speed * p.dt),
    lookX,
    lookY,
    moving: true,
    walkDir,
  };
}
