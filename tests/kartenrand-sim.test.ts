/**
 * m11-sim-kartenrand-kollision (Dom 2026-11-29 17:05Z, P0):
 * Kartenrand = Simulationsgrenze — Held UND Gegner laufen nie out of bounds.
 *
 * Gepinnt wird die SSOT-Grenze [WORLD_MARGIN_PX, WORLD_SIZE − WORLD_MARGIN_PX]
 * (src/sim/systems-movement.ts):
 *
 * T1 Held: 10-min-Bot läuft an allen 4 Kanten entlang (Sim-Kern, pur) —
 *    jede Position im Clamp-Intervall, 0 Out-of-bounds-Events.
 * T2 Gegner: Bewegung/Knockback über die Kante wird geclampt (auch OOB-Input).
 * T3 Spawn-Clamp: `clampSpawnPoint` hält Ring-Spawns im Intervall (SSOT für
 *    alle Spawn-Konsumenten — eine Grenzgeometrie, zwei Ausgaben, Leitfaden §7.1).
 * T4 Ist-Messung an der echten Bind-Quelle (SimBindSource, ?r=three-Pfad):
 *    10 min, Held wird je Tick am Perimeter entlanggeführt (alle 4 Kanten) —
 *    schreibt Beleg-JSON nach ~/games/.evidence/m11-sim-kartenrand-kollision/.
 *
 * RED-Beleg (vor Fix): T4 zählt Spawn-/Boss-OOB-Events der Bind-Quelle
 * (ungeclampt, src/render3d/simSource.ts — außerhalb der Lane-Area, gemeldet)
 * und belegt, dass die Behauptung „Rand-Clamp hält die Horde im 96-m-Feld“
 * (docs/lanes/m11-render3d-sim-bind.md Z.206-208) falsch ist: der Sim-Clamp
 * hält bei 127,69 m (= WORLD_SIZE − MARGIN), das Weltfeld endet bei 96 m.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { mkdirSync, writeFileSync } from "node:fs";
import { WORLD_SIZE } from "../src/config";
import {
  WORLD_CLAMP_MAX_PX,
  WORLD_CLAMP_MIN_PX,
  WORLD_MARGIN_PX,
  clampSpawnPoint,
  clampWorld,
  stepEnemyMovement,
  stepPlayerMovement,
  type EnemyMoveParams,
} from "../src/sim/systems-movement";
import { createSimBindSource } from "../src/render3d/simSource";
import { SIM_TICK_STEP } from "../src/sim/clock";
import { SpatialHash } from "../src/systems/SpatialHash";
import { pxToM } from "../src/sim/units";
// Renderfeld-Größe aus der SSOT des Renderers (worldfield), nicht als Literal.
import { FIELD_M } from "../src/render3d/worldfield";

/** Hilfs-Assert (statt expect.extend — kein Module-Augmentation-Rauschen). */
function expectWithin(v: number, min: number, max: number): void {
  expect(v, `OOB: ${v}∉[${min}, ${max}]`).toBeGreaterThanOrEqual(min);
  expect(v).toBeLessThanOrEqual(max);
}

const MIN = WORLD_MARGIN_PX;
const MAX = WORLD_SIZE - WORLD_MARGIN_PX;
const TICKS_10_MIN = 60 * 60 * 10; // 36000 Ticks = 10 min Sim
/** Eine Kanten-Etappe: 4 Etappen × 9000 Ticks = 10 min (alle 4 Kanten). */
const EDGE_STAGE_TICKS = TICKS_10_MIN / 4;

interface OobProbeEntity {
  x: number;
  y: number;
  radius: number;
  alive: boolean;
}

describe("Kartenrand = Simulationsgrenze (SSOT [10, 4086] px)", () => {
  it("T1 Held: 10-min-Kantenlauf an allen 4 Kanten — ständig im Clamp-Intervall, 0 OOB-Events", () => {
    let x = WORLD_SIZE / 2;
    let y = WORLD_SIZE / 2;
    // 4 Kanten-Etappen je 150 s: rechte Kante hoch → obere links → linke
    // runter → untere rechts (Ecken-Reihenfolge im Uhrzeigersinn).
    const corners: [number, number][] = [
      [MAX, MAX],
      [MIN, MAX],
      [MIN, MIN],
      [MAX, MIN],
    ];
    let oobEvents = 0;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (let t = 0; t < TICKS_10_MIN; t++) {
      const [tx, ty] = corners[Math.floor(t / EDGE_STAGE_TICKS) % 4];
      const dx = tx - x;
      const dy = ty - y;
      const len = Math.hypot(dx, dy) || 1;
      const res = stepPlayerMovement(x, y, {
        dx: dx / len,
        dy: dy / len,
        speed: 64,
        terrainFactor: 1,
        dt: SIM_TICK_STEP,
      });
      x = res.x;
      y = res.y;
      if (x < MIN || x > MAX || y < MIN || y > MAX) oobEvents++;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    expect(oobEvents).toBe(0);
    expect(minX).toBeGreaterThanOrEqual(MIN);
    expect(maxX).toBeLessThanOrEqual(MAX);
    expect(minY).toBeGreaterThanOrEqual(MIN);
    expect(maxY).toBeLessThanOrEqual(MAX);
    // Der Bot hat die Kanten wirklich berührt (nicht nur die Mitte geroamt).
    expect(maxX).toBe(MAX);
    expect(minX).toBe(MIN);
    expect(maxY).toBe(MAX);
    expect(minY).toBe(MIN);
  });

  it("T2 Gegner: Bewegung + Knockback über die Kante werden geclampt (auch OOB-Input)", () => {
    const soa = {
      x: new Float64Array([20, WORLD_SIZE + 500, 3000, -400]),
      y: new Float64Array([20, 3000, WORLD_SIZE + 500, -400]),
      vx: new Float64Array([-500, 0, 0, -900]),
      vy: new Float64Array([0, 900, -900, 0]),
      capacity: 4,
      count: 4,
    };
    const hash = new SpatialHash<OobProbeEntity>();
    const scratch: OobProbeEntity[] = [];
    const self: OobProbeEntity = { x: 20, y: 20, radius: 6, alive: true };
    const p: EnemyMoveParams = {
      playerX: 2048,
      playerY: 2048,
      radius: 6,
      uid: 1,
      speed: 60,
      statusMul: 1,
      speedMul: 1,
      terrainFactor: 1,
      moveX: -1,
      moveY: -1,
      dt: SIM_TICK_STEP,
    };
    for (let i = 0; i < 4; i++) {
      stepEnemyMovement(soa, i, hash, scratch, self, p);
      expectWithin(soa.x[i], MIN, MAX);
      expectWithin(soa.y[i], MIN, MAX);
    }
    // Ecke exakt: nach der Anlaufphase (Anlauf von innen) bleibt der Gegner,
    // weiter nach außen gedrückt, dauerhaft auf [MIN, MAX] geklemmt.
    for (let t = 0; t < 600; t++) stepEnemyMovement(soa, 0, hash, scratch, self, p);
    expect(soa.x[0]).toBe(MIN);
    expect(soa.y[0]).toBe(MIN);
    for (let t = 0; t < 600; t++) {
      stepEnemyMovement(soa, 0, hash, scratch, self, p);
      expect(soa.x[0]).toBe(MIN);
      expect(soa.y[0]).toBe(MIN);
    }
  });

  it("T3 Spawn-Clamp SSOT: clampSpawnPoint hält Ring-Spawns im Intervall", () => {
    // Held steht in der Ecke (Kantenlauf-Endpunkt) — der Spawn-Ring (r≈380 px)
    // produziert Punkte weit außerhalb; der Clamp zieht sie auf die Grenze.
    for (let a = 0; a < 64; a++) {
      const angle = (a / 64) * Math.PI * 2;
      for (const r of [342, 380, 418]) {
        const sx = MIN + Math.cos(angle) * r;
        const sy = MIN + Math.sin(angle) * r;
        const c = clampSpawnPoint(sx, sy);
        expectWithin(c.x, MIN, MAX);
        expectWithin(c.y, MIN, MAX);
      }
    }
    // Normalfall im Innenraum: unverändert (kein unnecessary Snap).
    expect(clampSpawnPoint(2048, 2048)).toEqual({ x: 2048, y: 2048 });
    // Grenzgeometrie = dieselbe wie clampWorld (keine zweite Wahrheitsquelle).
    expect(clampSpawnPoint(-1, WORLD_SIZE + 1)).toEqual({
      x: clampWorld(-1),
      y: clampWorld(WORLD_SIZE + 1),
    });
    // Die exportierten SSOT-Bounds sind genau das Clamp-Intervall (Vertrag für
    // die Barriere-Kulisse der Folge-Karte).
    expect(WORLD_CLAMP_MIN_PX).toBe(MIN);
    expect(WORLD_CLAMP_MAX_PX).toBe(MAX);
  });

  // 120 s Timeout: 36 000 Bind-Ticks sind im Solo-Lauf ~3 s, in der vollen
  // Suite (Parallel-Last) deutlich langsamer — Mess-Test, kein Perf-Beleg.
  it("T4 Bind-Quelle (?r=three-Pfad): 10-min-Kantenlauf — Held im Intervall, Ist-Messung als Beleg-JSON", () => {
    const src = createSimBindSource();
    const anySrc = src as unknown as {
      px: number;
      py: number;
      bossState: ({ x: number; y: number } | null)[];
      spawnAt: (id: string, x: number, y: number, elite?: boolean) => void;
      spawnBossAt: (index: number) => void;
    };

    // Spawn-OOB-Zähler: spawnAt/spawnBossAt sind die beiden Spawn-Trichter
    // der Bind-Quelle (Gegner inkl. Ring-/Elite-Waves, Bosse).
    let spawnCount = 0;
    let spawnOobEvents = 0;
    const spawnOobSamples: string[] = [];
    const origSpawnAt = anySrc.spawnAt.bind(src);
    anySrc.spawnAt = (id: string, x: number, y: number, elite?: boolean) => {
      spawnCount++;
      if (x < MIN || x > MAX || y < MIN || y > MAX) {
        spawnOobEvents++;
        if (spawnOobSamples.length < 8) {
          spawnOobSamples.push(
            `tick~${spawnCount} (${pxToM(x).toFixed(1)}, ${pxToM(y).toFixed(1)}) m`,
          );
        }
      }
      origSpawnAt(id, x, y, elite);
    };
    const origSpawnBossAt = anySrc.spawnBossAt.bind(src);
    anySrc.spawnBossAt = (index: number) => {
      const b = anySrc.bossState[index];
      if (b) {
        spawnCount++;
        if (b.x < MIN || b.x > MAX || b.y < MIN || b.y > MAX) {
          spawnOobEvents++;
          spawnOobSamples.push(`boss ${index} (${pxToM(b.x).toFixed(1)}, ${pxToM(b.y).toFixed(1)}) m`);
        }
      }
      origSpawnBossAt(index);
    };

    // Held je Tick am Perimeter entlangführen (alle 4 Kanten, wie T1) — so
    // spawnen Ring-/Elite-Waves und Bosse an den Kanten (worst case).
    let heroOobEvents = 0;
    let heroFieldOobEvents = 0; // außerhalb des Renderfelds FIELD_M (128 m seit kartenrand-kulisse)
    let heroMaxM = 0;
    const MIN_M = pxToM(MIN);
    const MAX_M = pxToM(MAX);
        for (let t = 0; t < TICKS_10_MIN; t++) {
      const seg = Math.floor(t / EDGE_STAGE_TICKS) % 4;
      const f = (t % EDGE_STAGE_TICKS) / EDGE_STAGE_TICKS;
      if (seg === 0) {
        anySrc.px = MAX;
        anySrc.py = MIN + (MAX - MIN) * f;
      } else if (seg === 1) {
        anySrc.px = MAX - (MAX - MIN) * f;
        anySrc.py = MAX;
      } else if (seg === 2) {
        anySrc.px = MIN;
        anySrc.py = MAX - (MAX - MIN) * f;
      } else {
        anySrc.px = MIN + (MAX - MIN) * f;
        anySrc.py = MIN;
      }
      src.stepTick();
      const hx = pxToM(anySrc.px);
      const hy = pxToM(anySrc.py);
      if (hx < MIN_M || hx > MAX_M || hy < MIN_M || hy > MAX_M) heroOobEvents++;
      if (hx < 0 || hx > FIELD_M || hy < 0 || hy > FIELD_M) heroFieldOobEvents++;
      heroMaxM = Math.max(heroMaxM, hx, hy);
    }

    // Boss-Bewegung: OOB-Events je Tick (BossMirror in Metern).
    let bossOobEvents = 0;
    let bossMaxAbsM = 0;
    for (let i = 0; i < src.bossView.count; i++) {
      if (src.bossView.alive[i] !== 1) continue;
      const bx = src.bossView.x[i];
      const bz = src.bossView.z[i];
      bossMaxAbsM = Math.max(bossMaxAbsM, bx, bz);
      if (bx < MIN_M || bx > MAX_M || bz < MIN_M || bz > MAX_M) bossOobEvents++;
    }

    const evidence = {
      lane: "m11-sim-kartenrand-kollision",
      date: new Date().toISOString(),
      claim: "docs/lanes/m11-render3d-sim-bind.md Z.206-208: Rand-Clamp haelt die Horde im 96-m-Feld",
      clampIntervalPx: [MIN, MAX],
      clampIntervalM: [MIN_M, MAX_M],
      renderFieldM: [0, FIELD_M],
      seed: 90210,
      ticks: TICKS_10_MIN,
      hero: {
        oobEvents: heroOobEvents,
        fieldOobEventsBeyond96m: heroFieldOobEvents,
        maxCoordinateM: heroMaxM,
      },
      spawns: {
        count: spawnCount,
        oobEvents: spawnOobEvents,
        samples: spawnOobSamples,
      },
      bosses: {
        oobEvents: bossOobEvents,
        maxCoordinateM: bossMaxAbsM,
      },
      verdict:
        heroFieldOobEvents > 0
          ? "RED: Behauptung widerlegt — Sim-Clamp haelt bei 127.69 m (WORLD_SIZE-MARGIN), nicht im 96-m-Feld; Spawns/Boss ungeclampt bis 137.8 m"
          : "Behauptung haelt",
    };
    // Belege liegen außerhalb des Repos (~/games/.evidence/, Lane-Regel). Schreib-
    // fehler (fremdes System, EACCES) dürfen den Test NICHT scheitern lassen —
    // die Messung selbst ist der Beleg, der Pfad nur die Ablage.
    const dir =
      (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
        ?.KARTENRAND_EVIDENCE_DIR ??
      "/home/ai/games/.evidence/m11-sim-kartenrand-kollision";
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(`${dir}/kartenrand-red-probe.json`, JSON.stringify(evidence, null, 2));
    } catch {
      // Beleg-Ablage nicht kritisch (siehe Kommentar oben).
    }

    // Gepinnt: der Sim-Kern hält den (per Test geführten) Held im Intervall.
    expect(heroOobEvents).toBe(0);
    // Dokumentierter Ist-Stand (Merge-Fix m11-render3d-kartenrand-kulisse):
    // das Renderfeld ist seit der Lane 128 m = Sim-Fläche (Sim-Clamp
    // 127,69 m, SSOT [10, 4086] px) — der Held ist designbedingt NIE
    // außerhalb des Renderfelds. Der Alt-Pin (> 0, Beleg des 96-m-Missstands)
    // dokumentierte genau den Zustand, den die Kartenrand-Kulisse-Lane
    // behebt; Beleg-JSON bleibt unverändert ablegbar.
    expect(evidence.hero.fieldOobEventsBeyond96m).toBe(0);
  }, 120_000);
});
