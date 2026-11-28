import { describe, expect, it, vi } from "vitest";
import { WORLD_SIZE } from "../src/config";
import { accrueSpawnAllowance, SPAWN_ALLOWANCE_MAX, debugRingPosition, drainSpawnQueue, SPAWN_DEBUG_BATCH_PER_FRAME } from "../src/systems/Spawner";
import { SpatialHash } from "../src/systems/SpatialHash";
import {
  clampWorld,
  KNOCKBACK_DECAY_PER_SEC,
  SEPARATION_QUERY_PAD_PX,
  SEPARATION_SPEED_GAIN,
  SEPARATION_VIEW_RANGE_PX,
  stepEnemyMovement,
  stepPlayerMovement,
  type EnemyMovementSoA,
} from "../src/sim/systems-movement";
import { clampKnockbackSpeed } from "../src/logic/feedback";
import { separationPush } from "../src/logic/separation";

// Spawner nutzt Phaser nur fuer Math.Clamp — Mock muss top-level stehen
// (Hoisting); Technik wie tests/spawn-budget-dt.test.ts. Die sim-seitigen
// Importe (src/sim/systems-movement.ts, logic/*) brauchen den Mock nicht.
vi.mock("phaser", () => ({
  default: {
    Math: { Clamp: (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)) },
  },
}));

/**
 * M11-S3-1 (m11-split-systems-1 K3): Verhaltenstest für den migrierten
 * Bewegungs-/Separations-Kern. Tor der Lane: KEIN Verhaltens-/Balance-Change —
 * deshalb laufen die neue Pfad (src/sim/systems-movement.ts) und eine
 * UNVERÄNDERTE KOPIE der v1-Arithmetik (Run.updateEnemies / Run.movePlayer,
 * m10-Stand) mit denselben LCG-gewürfelten Eingaben und müssen BITGLEICHE
 * Ergebnisse liefern (`toBe` — keine Toleranz). PRNG-Muster wie
 * tests/separation-crowd.test.ts (mulberry32, seed-stabil).
 *
 * Der Adapter-Pfad spiegelt Entities in die SoA-Arrays, ruft je Slot
 * stepEnemyMovement und schreibt sofort zurück — genau die S1-Adapter-Form
 * (Entity bleibt Live-Wahrheit, Hash hält Entity-Referenzen).
 */

/** Deterministischer PRNG (mulberry32), damit "seed-stabil" pruefbar ist. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── v1-Referenz (UNVERÄNDERTE Kopie der Arithmetik aus Run.ts) ──────────── */

/** Phaser.Math.Clamp-Semantik (ternär) — wie v1 in Run.ts. */
function v1Clamp(v: number, min: number, max: number): number {
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

interface RefEnemy {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  uid: number;
  speed: number;
  alive: boolean;
}

interface RefMove {
  playerX: number;
  playerY: number;
  statusMul: number;
  speedMul: number;
  terrain: number;
  mx: number;
  my: number;
  dt: number;
}

/** Kopie des Bewegungs-/Separations-Kerns aus Run.updateEnemies (m10-Stand):
 *  LOD-Schranke 460, Query-Pad 10, decay 1-7·dt, clampKnockbackSpeed,
 *  speed = speed·statusMul·speedMul·terrain, Gain 1.2, Clamp 10/WORLD-10. */
function v1EnemyStep(e: RefEnemy, m: RefMove, hash: SpatialHash<RefEnemy>, scratch: RefEnemy[]): void {
  let sx = 0;
  let sy = 0;
  const ddx = e.x - m.playerX;
  const ddy = e.y - m.playerY;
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
  const decay = Math.max(0, 1 - 7 * m.dt);
  e.vx *= decay;
  e.vy *= decay;
  const kb = clampKnockbackSpeed(e.vx, e.vy);
  e.vx = kb.vx;
  e.vy = kb.vy;
  const speed = e.speed * m.statusMul * m.speedMul * m.terrain;
  e.x += (m.mx * speed + e.vx + sx * speed * 1.2) * m.dt;
  e.y += (m.my * speed + e.vy + sy * speed * 1.2) * m.dt;
  e.x = v1Clamp(e.x, 10, WORLD_SIZE - 10);
  e.y = v1Clamp(e.y, 10, WORLD_SIZE - 10);
}

/** Kopie des Arithmetik-Kerns aus Run.movePlayer (m10-Stand, ohne AutoPlay-
 *  Ziel und Sprite-Flip — die bleiben beim Adapter). */
function v1PlayerStep(
  px: number,
  py: number,
  dxIn: number,
  dyIn: number,
  speed: number,
  terrain: number,
  dt: number,
): { x: number; y: number; lookX: number; lookY: number; moving: boolean; walkDir?: "side" | "up" | "down" } {
  let dx = dxIn;
  let dy = dyIn;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) {
    return { x: px, y: py, lookX: 0, lookY: 0, moving: false };
  }
  const lookX = dx / len;
  const lookY = dy / len;
  if (len > 1) {
    dx /= len;
    dy /= len;
  }
  const sp = speed * terrain;
  const walkDir = Math.abs(dx) > Math.abs(dy) ? "side" : dy < 0 ? "up" : "down";
  return {
    x: v1Clamp(px + dx * sp * dt, 10, WORLD_SIZE - 10),
    y: v1Clamp(py + dy * sp * dt, 10, WORLD_SIZE - 10),
    lookX,
    lookY,
    moving: true,
    walkDir,
  };
}

/* ── SoA-Adapter (wie der Run-Adapter: Spiegel → Schritt → Rückschrieb) ──── */

interface SoARig {
  entities: RefEnemy[];
  soa: EnemyMovementSoA;
  hash: SpatialHash<RefEnemy>;
  scratch: RefEnemy[];
}

function makeSoaRig(entities: RefEnemy[]): SoARig {
  const soa: EnemyMovementSoA = {
    x: new Float64Array(entities.length),
    y: new Float64Array(entities.length),
    vx: new Float64Array(entities.length),
    vy: new Float64Array(entities.length),
    capacity: entities.length,
    count: entities.length,
  };
  const hash = new SpatialHash<RefEnemy>(32);
  const scratch: RefEnemy[] = [];
  return { entities, soa, hash, scratch };
}

/** Ein voller updateEnemies-Streifen: Hash neu, je Gegner (Listenreihenfolge)
 *  Spiegel + stepEnemyMovement + sofortiger Rückschrieb (Reihenfolge wie v1:
 *  Nachbarn mit kleinerem Index haben ihren Schritt schon hinter sich). */
function soaStage(rig: SoARig, m: RefMove): void {
  rig.hash.clear();
  for (const e of rig.entities) if (e.alive) rig.hash.insert(e);
  for (let i = 0; i < rig.entities.length; i++) {
    const e = rig.entities[i];
    if (!e.alive) continue;
    rig.soa.x[i] = e.x;
    rig.soa.y[i] = e.y;
    rig.soa.vx[i] = e.vx;
    rig.soa.vy[i] = e.vy;
    stepEnemyMovement(rig.soa, i, rig.hash, rig.scratch, e, {
      playerX: m.playerX,
      playerY: m.playerY,
      radius: e.radius,
      uid: e.uid,
      speed: e.speed,
      statusMul: m.statusMul,
      speedMul: m.speedMul,
      terrainFactor: m.terrain,
      moveX: m.mx,
      moveY: m.my,
      dt: m.dt,
    });
    e.x = rig.soa.x[i];
    e.y = rig.soa.y[i];
    e.vx = rig.soa.vx[i];
    e.vy = rig.soa.vy[i];
  }
}

/* ── Szenarien ────────────────────────────────────────────────────────────── */

const DT = 1 / 20; // v1: SIM_MAX_STEP

interface Scenario {
  name: string;
  seed: number;
  count: number;
  /** Spawn-Cluster um den Spieler (Dichte), Streuung in px. */
  spread: number;
  statusMul: number;
  knockback?: boolean;
  /** Positionen nahe Weltrand platzieren (Clamp-Fall). */
  worldEdge?: boolean;
  steps: number;
}

function buildCrowd(s: Scenario, playerX: number, playerY: number): RefEnemy[] {
  const r = rng(s.seed);
  const out: RefEnemy[] = [];
  for (let i = 0; i < s.count; i++) {
    const angle = r() * Math.PI * 2;
    const dist = r() * s.spread;
    let x = playerX + Math.cos(angle) * dist;
    let y = playerY + Math.sin(angle) * dist;
    if (s.worldEdge) {
      x = i % 2 === 0 ? 10 + r() * 0.5 : WORLD_SIZE - 10 - r() * 0.5;
      y = i % 3 === 0 ? 10 + r() * 0.5 : WORLD_SIZE - 10 - r() * 0.5;
    }
    out.push({
      x,
      y,
      vx: s.knockback ? (r() - 0.5) * 800 : (r() - 0.5) * 40,
      vy: s.knockback ? (r() - 0.5) * 800 : (r() - 0.5) * 40,
      radius: 4 + r() * 10,
      uid: 1000 + i,
      speed: 30 + r() * 60,
      alive: true,
    });
  }
  return out;
}

function runScenario(s: Scenario, move: (step: number) => { mx: number; my: number; speedMul: number }): void {
  const playerX = WORLD_SIZE / 2;
  const playerY = WORLD_SIZE / 2;
  const mine = buildCrowd(s, playerX, playerY);
  const ref = buildCrowd(s, playerX, playerY);
  const rig = makeSoaRig(mine);
  for (let step = 0; step < s.steps; step++) {
    const mv = move(step);
    const m: RefMove = {
      playerX,
      playerY,
      statusMul: s.statusMul,
      speedMul: mv.speedMul,
      terrain: 1,
      mx: mv.mx,
      my: mv.my,
      dt: DT,
    };
    soaStage(rig, m);
    const refHash = new SpatialHash<RefEnemy>(32);
    const refScratch: RefEnemy[] = [];
    refHash.clear();
    for (const e of ref) if (e.alive) refHash.insert(e);
    for (const e of ref) {
      if (!e.alive) continue;
      v1EnemyStep(e, m, refHash, refScratch);
    }
  }
  for (let i = 0; i < mine.length; i++) {
    expect(mine[i].x).toBe(ref[i].x);
    expect(mine[i].y).toBe(ref[i].y);
    expect(mine[i].vx).toBe(ref[i].vx);
    expect(mine[i].vy).toBe(ref[i].vy);
  }
}

describe("sim/systems-movement: Bitgleichheit zur v1-Referenz (Run.updateEnemies)", () => {
  it("Einzelgegner ohne Nachbarn: reine KI-Integration bitgleich", () => {
    runScenario(
      { name: "solo", seed: 11, count: 1, spread: 120, statusMul: 1, steps: 120 },
      () => ({ mx: 0.6, my: -0.8, speedMul: 1 }),
    );
  });

  it("dichter Klumpen (30 Gegner): Separations-Werte bitgleich zum Vorher-Stand", () => {
    runScenario(
      { name: "crowd", seed: 22, count: 30, spread: 60, statusMul: 1, steps: 180 },
      (step) => {
        const a = (step % 8) / 8 * Math.PI * 2;
        return { mx: Math.cos(a), my: Math.sin(a), speedMul: 1 };
      },
    );
  });

  it("Freeze (statusMul 0): nur Knockback-Decay bitgleich", () => {
    runScenario(
      { name: "freeze", seed: 33, count: 12, spread: 40, statusMul: 0, steps: 90 },
      () => ({ mx: 1, my: 0, speedMul: 1 }),
    );
  });

  it("Knockback-Clamp: hohe Rückstoß-Geschwindigkeiten bleiben bitgleich", () => {
    runScenario(
      { name: "knockback", seed: 44, count: 16, spread: 30, statusMul: 1, knockback: true, steps: 120 },
      () => ({ mx: -0.3, my: 0.3, speedMul: 1.4 }),
    );
  });

  it("Weltrand: Clamp-Semantik (ternär) bitgleich", () => {
    runScenario(
      { name: "edge", seed: 55, count: 10, spread: 20, statusMul: 1, worldEdge: true, steps: 150 },
      () => ({ mx: -1, my: -1, speedMul: 1.2 }),
    );
  });

  it("LOD-Schranke: Gegner außerhalb 460 px bekommen keine Separations-Nachbarn", () => {
    const playerX = WORLD_SIZE / 2;
    const playerY = WORLD_SIZE / 2;
    const far = playerY + SEPARATION_VIEW_RANGE_PX + 50;
    const mine: RefEnemy[] = [
      { x: playerX, y: far, vx: 0, vy: 0, radius: 6, uid: 1, speed: 50, alive: true },
      { x: playerX + 2, y: far + 2, vx: 0, vy: 0, radius: 6, uid: 2, speed: 50, alive: true },
    ];
    const rig = makeSoaRig(mine);
    soaStage(rig, { playerX, playerY, statusMul: 1, speedMul: 1, terrain: 1, mx: 0, my: -1, dt: DT });
    // Beide haben sich nur geradlinig um speed·dt bewegt (vx/vy 0, keine Pushes).
    expect(mine[0].y).toBeCloseTo(far - 50 * DT, 12);
    expect(mine[1].x).toBe(playerX + 2);
  });
});

describe("sim/systems-movement: Spieler-Schritt bitgleich zur v1-Referenz (Run.movePlayer)", () => {
  const cases: { name: string; dx: number; dy: number; speed: number; terrain: number; px: number; py: number }[] = [
    { name: "analog halb", dx: 0.5, dy: 0.25, speed: 90, terrain: 1, px: 500, py: 500 },
    { name: "diagonal lang (Klemme auf 1)", dx: 2, dy: 2, speed: 90, terrain: 1, px: 500, py: 500 },
    { name: "Terrain 0.5", dx: 1, dy: 0, speed: 90, terrain: 0.5, px: 500, py: 500 },
    { name: "Weltrand oben", dx: 0, dy: -1, speed: 120, terrain: 1, px: 500, py: 10.4 },
    { name: "Weltrand rechts", dx: 1, dy: 0, speed: 120, terrain: 1, px: WORLD_SIZE - 10.4, py: 500 },
    { name: "exakt diagonal", dx: 1, dy: 1, speed: 75, terrain: 0.9, px: 300, py: 700 },
  ];

  for (const c of cases) {
    it(`v1-Parität: ${c.name}`, () => {
      const mine = stepPlayerMovement(c.px, c.py, { dx: c.dx, dy: c.dy, speed: c.speed, terrainFactor: c.terrain, dt: DT });
      const ref = v1PlayerStep(c.px, c.py, c.dx, c.dy, c.speed, c.terrain, DT);
      expect(mine.x).toBe(ref.x);
      expect(mine.y).toBe(ref.y);
      expect(mine.lookX).toBe(ref.lookX);
      expect(mine.lookY).toBe(ref.lookY);
      expect(mine.moving).toBe(ref.moving);
      expect(mine.walkDir).toBe(ref.walkDir);
    });
  }

  it("Stop-Schwelle: len < 0.001 friert Position/Richtung/walkDir ein", () => {
    const mine = stepPlayerMovement(420, 420, { dx: 0.0005, dy: 0, speed: 90, terrainFactor: 1, dt: DT }, "up");
    expect(mine.moving).toBe(false);
    expect(mine.x).toBe(420);
    expect(mine.y).toBe(420);
    expect(mine.walkDir).toBe("up");
  });

  it("walkDir: dominante Achse wie v1 (side/up/down)", () => {
    const side = stepPlayerMovement(500, 500, { dx: 1, dy: 0.9, speed: 90, terrainFactor: 1, dt: DT });
    const down = stepPlayerMovement(500, 500, { dx: 0.5, dy: 1, speed: 90, terrainFactor: 1, dt: DT });
    const up = stepPlayerMovement(500, 500, { dx: 0, dy: -0.5, speed: 90, terrainFactor: 1, dt: DT });
    expect(side.walkDir).toBe("side");
    expect(down.walkDir).toBe("down");
    expect(up.walkDir).toBe("up");
  });
});

describe("sim/systems-movement: Kernwerte", () => {
  it("clampWorld reproduziert die v1-Clamp-Semantik an den Rändern", () => {
    expect(clampWorld(9.999)).toBe(10);
    expect(clampWorld(10)).toBe(10);
    expect(clampWorld(WORLD_SIZE - 10)).toBe(WORLD_SIZE - 10);
    expect(clampWorld(WORLD_SIZE - 9.9)).toBe(WORLD_SIZE - 10);
  });

  it("Konstanten entsprechen dem v1-Stand (Drift-Schutz gegen stille Änderung)", () => {
    expect(SEPARATION_VIEW_RANGE_PX).toBe(460);
    expect(SEPARATION_QUERY_PAD_PX).toBe(10);
    expect(SEPARATION_SPEED_GAIN).toBe(1.2);
    expect(KNOCKBACK_DECAY_PER_SEC).toBe(7);
  });
});

describe("Spawner: Spawn-Zyklus ist simzeitbestimmt (K2-Vertrag, reine Funktionen)", () => {
  it("debugRingPosition: gleicher RNG-Stand → bitgleich gleiche Position (Winkel, Radius)", () => {
    const a = rng(777);
    const b = rng(777);
    for (let i = 0; i < 50; i++) {
      const pa = debugRingPosition({ next: a }, 600, 400);
      const pb = debugRingPosition({ next: b }, 600, 400);
      expect(pa.x).toBe(pb.x);
      expect(pa.y).toBe(pb.y);
    }
  });

  it("accrueSpawnAllowance: wächst mit Sim-dt, Kap bei SPAWN_ALLOWANCE_MAX, ungültig → Kap", () => {
    expect(SPAWN_ALLOWANCE_MAX).toBeGreaterThan(0);
    let acc = 0;
    for (let i = 0; i < 100; i++) acc = accrueSpawnAllowance(acc, DT);
    expect(acc).toBe(SPAWN_ALLOWANCE_MAX); // 100 Substeps à 1/20 s erschöpfen das Kap
    expect(accrueSpawnAllowance(Number.NaN, DT)).toBe(SPAWN_ALLOWANCE_MAX);
    expect(accrueSpawnAllowance(0, -1)).toBe(0); // negatives dt trägt nicht bei
  });

  it("drainSpawnQueue: Reihenfolge erhalten, Kap-Semantik wie SPAWN_DEBUG_BATCH_PER_FRAME", () => {
    const queue = [1, 2, 3, 4, 5];
    const first = drainSpawnQueue(queue, 3);
    expect(first.now).toEqual([1, 2, 3]);
    expect(first.rest).toEqual([4, 5]);
    const rest = drainSpawnQueue(first.rest, SPAWN_DEBUG_BATCH_PER_FRAME);
    expect(rest.now).toEqual([4, 5]);
    expect(rest.rest).toEqual([]);
  });
});

describe("Phaser-Import-Guard: src/sim/** importiert nie phaser/three/Szenen", () => {
  // @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
  const simFiles = import.meta.glob("../src/sim/*.ts", { query: "?raw", eager: true, import: "default" }) as Record<string, string>;

  it("systems-movement.ts (und jedes weitere src/sim-Modul) bleibt phaser-frei", () => {
    const names = Object.keys(simFiles);
    expect(names.length).toBeGreaterThan(0);
    const TAINT = /(?:^|[\s(])(?:import|export)\s+(?:type\s+)?[^;'"]*?from\s+["'](phaser|three)[^"']*["']|\bimport\s*\(\s*["'](phaser|three)[^"']*["']|\.\.\/scenes\//;
    for (const [name, src] of Object.entries(simFiles)) {
      expect(TAINT.test(src), `Guard-Verstoß in ${name}`).toBe(false);
    }
    expect(names.some((n) => n.endsWith("systems-movement.ts"))).toBe(true);
  });
});
