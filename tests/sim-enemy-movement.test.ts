import { describe, expect, it } from "vitest";
import { WORLD_SIZE } from "../src/config";
import { clampKnockbackSpeed } from "../src/logic/feedback";
import { separationPush } from "../src/logic/separation";
import { SpatialHash } from "../src/systems/SpatialHash";
import { stepEnemyMovement, type EnemyMoveParams } from "../src/sim/systems-movement";
import { EnemySoA } from "../src/sim/state";

/**
 * Bit-Identitäts-Test (Determinismus-Tor S1): die SoA-Migration des
 * Bewegungs-/Separations-Kerns (seit m11-sim-movement-bind: eine gemeinsame
 * Implementierung in src/sim/systems-movement.ts — das S1-Duplikat
 * src/sim/systems/enemyMovement.ts ist entfernt, Repoint-Begründung in
 * docs/lanes/m11-sim-movement-bind.md) muss
 * OP-FÜR-OP dieselben Gleitkommawerte liefern wie der v1-Codepfad aus
 * `Run.updateEnemies` (m10-Stand). Dazu steht hier eine unveränderte Kopie
 * der v1-Arithmetik als Referenz; beide Implementierungen bekommen dieselben
 * Eingaben (deterministischer LCG) und müssen bitgleiche x/y/vx/vy liefern.
 */

/** v1-Clamp (Phaser.Math.Clamp: ternär, kein Math.min/max). */
function v1Clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

interface EnemyLike {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alive: boolean;
  uid: number;
  speed: number;
}

/** Unveränderte Kopie der v1-Loop-Arithmetik (Run.updateEnemies, m10-Stand). */
function v1Reference(
  e: EnemyLike,
  hash: SpatialHash<EnemyLike>,
  scratch: EnemyLike[],
  px: number,
  py: number,
  mx: number,
  my: number,
  statusMul: number,
  speedMul: number,
  terrain: number,
  dt: number,
): void {
  let sx = 0;
  let sy = 0;
  const ddx = e.x - px;
  const ddy = e.y - py;
  if (ddx * ddx + ddy * ddy < 460 * 460) {
    hash.queryCircle(e.x, e.y, e.radius + 10, scratch);
    for (const n of scratch) {
      if (n === e || !n.alive) continue;
      const push = separationPush(e.x, e.y, e.radius, n.x, n.y, n.radius, e.uid);
      if (push) {
        sx += push.x;
        sy += push.y;
      }
    }
  }

  const decay = Math.max(0, 1 - 7 * dt);
  e.vx *= decay;
  e.vy *= decay;
  const kb = clampKnockbackSpeed(e.vx, e.vy);
  e.vx = kb.vx;
  e.vy = kb.vy;
  const speed = e.speed * statusMul * speedMul * terrain;
  e.x += (mx * speed + e.vx + sx * speed * 1.2) * dt;
  e.y += (my * speed + e.vy + sy * speed * 1.2) * dt;
  e.x = v1Clamp(e.x, 10, WORLD_SIZE - 10);
  e.y = v1Clamp(e.y, 10, WORLD_SIZE - 10);
}

/** Deterministischer LCG (kein Math.random — Reproduzierbarkeit). */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeEnemies(rng: () => number, n: number, cluster: boolean): EnemyLike[] {
  const list: EnemyLike[] = [];
  for (let i = 0; i < n; i++) {
    const base = cluster ? 2000 : 0;
    list.push({
      x: base + rng() * 120,
      y: base + rng() * 120,
      vx: (rng() - 0.5) * 400,
      vy: (rng() - 0.5) * 400,
      radius: 4 + rng() * 10,
      alive: rng() > 0.1,
      uid: i + 1,
      speed: 30 + rng() * 60,
    });
  }
  return list;
}

const DT = 1 / 20; // SIM_MAX_STEP (v1)

/**
 * Paritätslauf mit dem ECHTEN Adapter-Muster (Run.updateEnemies):
 * - Slot wird JE Schritt unmittelbar vor dem Kern aus der Entity aufgefrischt
 *   (refreshFrom — Entity ist die Live-Wahrheit),
 * - BLINK: Entity-Position wird nach der KI, vor der Bewegung mutiert
 *   (applyAiAction "blink" macht genau das — Archetyp phaser, ab Minute 10),
 * - SUMMON: mid-Loop wird ein neuer Gegner gepusht (applyAiAction "summon" →
 *   spawner.spawnAt → active.push; v1 verarbeitet ihn im selben Durchlauf,
 *   syncFrom hat ihn noch nicht gespiegelt, der SpatialHash auch nicht).
 */
function runParity(
  n: number,
  seed: number,
  cluster: boolean,
  overrides?: Partial<EnemyMoveParams> & { blinkEvery?: number; summonAt?: number },
): void {
  const rng = lcg(seed);
  const entities = makeEnemies(rng, n, cluster);

  // Referenz (v1-Kopie) auf einer eigenen Entity-/Hash-Kopie:
  const refEntities = entities.map((e) => ({ ...e }));
  const refHash = new SpatialHash<EnemyLike>(32);
  for (const e of refEntities) if (e.alive) refHash.insert(e);
  const refScratch: EnemyLike[] = [];
  const px = 1900 + rng() * 200;
  const py = 1900 + rng() * 200;

  // SoA-Pfad auf der Original-Liste:
  const soa = new EnemySoA(1024);
  soa.syncFrom(
    entities.map((e) => ({ ...e, hp: 1, boss: false, elite: false, freezeTimer: 0, slowTimer: 0, slowFactor: 0, telegraph: 0 })),
    () => 0,
  );
  const simHash = new SpatialHash<EnemyLike>(32);
  for (const e of entities) if (e.alive) simHash.insert(e);
  const simScratch: EnemyLike[] = [];

  const blinkEvery = overrides?.blinkEvery ?? 0;
  const summonAt = overrides?.summonAt ?? -1;

  for (let i = 0; i < entities.length; i++) {
    // Mid-Loop-Summon (wie applyAiAction "summon"): neuer Gegner wird gepusht,
    // wenn der Loop ihn erreicht — NICHT in den Hash eingehängt (v1: Hash
    // wurde vor dem Loop gebaut), syncFrom hat ihn nicht gesehen.
    if (i === summonAt) {
      const minion: EnemyLike = {
        x: 600, y: 600, vx: 0, vy: 0, radius: 6, alive: true, uid: 9999, speed: 40,
      };
      entities.push(minion);
      refEntities.push({ ...minion });
    }
    const soaSelf = entities[i];
    if (!soaSelf.alive) continue;
    const mx = rng() * 2 - 1;
    const my = rng() * 2 - 1;
    // Mid-Loop-Blink (wie applyAiAction "blink"): Position wird VOR der
    // Bewegung direkt auf der Entity geändert.
    if (blinkEvery > 0 && i % blinkEvery === 0) {
      soaSelf.x += 130.5;
      soaSelf.y -= 84.25;
      refEntities[i].x += 130.5;
      refEntities[i].y -= 84.25;
    }
    const statusMul = overrides?.statusMul ?? Math.max(0.15, 1 - rng() * 0.8);
    const speedMul = overrides?.speedMul ?? rng();
    const terrain = overrides?.terrainFactor ?? 0.5 + rng() * 0.5;
    v1Reference(refEntities[i], refHash, refScratch, px, py, mx, my, statusMul, speedMul, terrain, DT);

    // Adapter: Slot auffrischen (auch für Mid-Loop-Pushes jenseits von syncFrom)
    soa.refreshFrom(
      i,
      { ...soaSelf, hp: 1, boss: false, elite: false, freezeTimer: 0, slowTimer: 0, slowFactor: 0, telegraph: 0 },
      0,
    );
    const mp: EnemyMoveParams = {
      playerX: px, playerY: py,
      radius: soaSelf.radius, uid: soaSelf.uid,
      speed: soaSelf.speed, statusMul, speedMul, terrainFactor: terrain,
      moveX: mx, moveY: my, dt: DT,
      ...overrides,
    };
    stepEnemyMovement(soa, i, simHash, simScratch, soaSelf, mp);
    // Adapter-Rückschrieb (wie Run.updateEnemies): der Hash liest Entity-
    // Positionen live — sonst wäre die Reihenfolge-Abhängigkeit verletzt.
    soaSelf.x = soa.x[i];
    soaSelf.y = soa.y[i];
    soaSelf.vx = soa.vx[i];
    soaSelf.vy = soa.vy[i];
  }

  for (let i = 0; i < refEntities.length; i++) {
    expect(soa.x[i]).toBe(refEntities[i].x);
    expect(soa.y[i]).toBe(refEntities[i].y);
    expect(soa.vx[i]).toBe(refEntities[i].vx);
    expect(soa.vy[i]).toBe(refEntities[i].vy);
  }
}

describe("sim/systems/enemyMovement — Bit-Identität zur v1-Arithmetik", () => {
  it("vereinzelter Gegner (keine Separation), diverser Knockback", () => {
    runParity(24, 42, false);
  });

  it("dichter Klumpen (Separation aktiv, tote Nachbarn im Bucket)", () => {
    runParity(120, 1337, true);
  });

  it("Freeze (statusMul = 0) und Weltrand-Clamp", () => {
    runParity(40, 7, true, { statusMul: 0 });
    runParity(40, 8, true, { terrainFactor: 1 });
  });

  it("Blink: Mid-Loop-Positionsmutation wird als Bewegungs-Ursprung genommen (Review C1)", () => {
    // v1-Verhalten: Integration startet ab der geblinkten Position — der
    // vor dem Loop gespiegelte (vor-Blink-)Stand darf die Bewegung nicht
    // zurücknehmen (Bug: blinkende Banshees/Wraiths teleportierten zurück).
    runParity(60, 11, true, { blinkEvery: 3 });
  });

  it("Summon: Mid-Loop-Push wird im selben Durchlauf korrekt bewegt (Review C2)", () => {
    // v1-Verhalten: der frische Minion bewegt sich ab seiner Spawnposition —
    // nicht ab Weltrand-Clamp (10/10) eines nie gespiegelten Slots.
    runParity(30, 12, true, { summonAt: 10 });
    runParity(30, 13, true, { summonAt: 0 });
  });
});
