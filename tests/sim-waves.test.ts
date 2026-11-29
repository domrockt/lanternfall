import { describe, expect, it } from "vitest";
import { SeededRng } from "../src/logic/rng";
import type { EnemyId } from "../src/data/types";
import { waveForMinute } from "../src/data/waves";
import * as simWaves from "../src/sim/systems-waves";
import * as logicWaves from "../src/logic/waves";
import * as logicXp from "../src/logic/xp";

/**
 * M11-S5 (Lane m11-split-systems-3, Karte K1): Wellen-/Spawn- und XP-Logik
 * nach `src/sim/systems-waves.ts` migriert (SSOT), `src/logic/waves.ts` /
 * `src/logic/xp.ts` re-exportieren.
 *
 * Determinismus-Tor wie S3-1 (tests/sim-movement.test.ts): die v1-Referenz
 * (Inline-Kopie des alten Stands aus logic/waves.ts + logic/xp.ts, op-für-op)
 * und die Sim-Implementierung bekommen dieselben mulberry32-gewürfelten
 * Eingaben — `toBe` (bitgleich, keine Toleranz) je Ergebnis. Konstanten-Drift-
 * Schutz gegen versehentliche Balance-Änderungen; Phaser-Import-Guard für das
 * neue Sim-Modul (Glob deckt src/sim/*.ts automatisch mit ab).
 */

// ── v1-Referenz (op-für-op-Kopie des alten Stands, NICHT importiert) ────────

type RngT = { next(): number };

function refPickEnemy(mix: Partial<Record<EnemyId, number>>, rng: RngT): EnemyId | null {
  const entries = Object.entries(mix).filter(([, w]) => (w ?? 0) > 0) as [EnemyId, number][];
  if (entries.length === 0) return null;
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let roll = rng.next() * total;
  for (const [id, w] of entries) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return entries[entries.length - 1][0];
}

function refAdvanceSpawnBudget(budget: number, rate: number, dt: number): { budget: number; count: number } {
  const total = budget + Math.max(0, rate) * Math.max(0, dt);
  const count = Math.floor(total);
  return { budget: total - count, count };
}

function refSplitSpawnBurst(granted: number, allowance: number): { now: number; deferred: number; allowanceLeft: number } {
  const want = Number.isFinite(granted) ? Math.max(0, Math.floor(granted)) : 0;
  const allow = Number.isFinite(allowance) ? Math.max(0, Math.floor(allowance)) : 0;
  const now = Math.min(want, allow);
  return { now, deferred: want - now, allowanceLeft: allow - now };
}

function refRingSpawnOffsets(count: number, radius: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / Math.max(1, count)) * Math.PI * 2;
    out.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }
  return out;
}

function refStreamSpawnOffsets(count: number, radius: number, angle: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const base = angle + Math.PI;
  const perp = base + Math.PI / 2;
  for (let i = 0; i < count; i++) {
    const lateral = (i - (count - 1) / 2) * 16;
    out.push({
      x: Math.cos(base) * radius + Math.cos(perp) * lateral,
      y: Math.sin(base) * radius + Math.sin(perp) * lateral,
    });
  }
  return out;
}

function refElitePackCount(minute: number): number {
  return Math.min(5, 2 + Math.floor(minute / 8));
}

function refXpToNext(level: number): number {
  const n = Math.max(1, level) - 1;
  const late = n > 24 ? 10 * (n - 24) * (n - 24) : 0;
  const endgame =
    n > 26
      ? 40 * (n - 26) * (n - 26)
      : 0;
  return 8 + Math.round(1.1 * n * n) + late + endgame;
}

function refApplyXp(state: { level: number; xp: number; pendingLevelUps: number }, amount: number) {
  let level = state.level;
  let xp = state.xp + Math.max(0, amount);
  let gained = 0;
  let guard = 0;
  while (xp >= refXpToNext(level) && guard++ < 1000) {
    xp -= refXpToNext(level);
    level += 1;
    gained += 1;
  }
  return { level, xp, pendingLevelUps: state.pendingLevelUps + gained, levelsGained: gained };
}

function refLevelForXp(totalXp: number, startLevel = 1): number {
  let level = Math.max(1, startLevel);
  let xp = Math.max(0, totalXp);
  let guard = 0;
  while (xp >= refXpToNext(level) && guard++ < 10000) {
    xp -= refXpToNext(level);
    level += 1;
  }
  return level;
}

function refTotalXpForLevel(level: number): number {
  let total = 0;
  for (let l = 1; l < Math.max(1, level); l++) total += refXpToNext(l);
  return total;
}

function refGemStageForValue(value: number): string {
  return value >= 18 ? "large" : value >= 6 ? "medium" : "small";
}

// Reine 30-min-Abdeckungssimulation (Referenzkopie des alten Stands) —
// bitgleicher Vergleich gegen simulateEnemyCoverage.
const REF_IDS = ["bog_rat", "wisp", "bogzombie", "crow", "wolf", "golem"] as const;

function refSimulateEnemyCoverage(seed: number, seconds: number, rateFactor = 1) {
  const rng = new SeededRng(seed);
  const spawns: Record<string, number> = Object.fromEntries(REF_IDS.map((id) => [id, 0]));
  const firstSpawn: Record<string, number | null> = Object.fromEntries(REF_IDS.map((id) => [id, null]));
  const blockCounts = Array.from({ length: Math.ceil(seconds / 300) }, () =>
    Object.fromEntries(REF_IDS.map((id) => [id, 0])) as Record<string, number>);
  const blockTotals = Array(blockCounts.length).fill(0) as number[];
  let budget = 0;
  let lastMinute = -1;

  const record = (id: string, second: number): void => {
    spawns[id] += 1;
    if (firstSpawn[id] === null) firstSpawn[id] = second;
    const block = Math.min(blockCounts.length - 1, Math.floor(second / 300));
    blockCounts[block][id] += 1;
    blockTotals[block] += 1;
  };

  for (let second = 0; second < seconds; second++) {
    const minute = Math.min(29, Math.floor(second / 60));
    const wave = waveForMinute(minute);
    if (minute !== lastMinute) {
      lastMinute = minute;
      if (wave.special === "ring" || wave.special === "stream") {
        const count = wave.special === "ring"
          ? 6 + Math.floor(wave.minute / 6)
          : 6 + Math.floor(wave.minute / 5);
        for (let i = 0; i < count; i++) {
          const id = refPickEnemy(wave.mix, rng);
          if (id) record(id, second);
        }
      }
      if (wave.elitePack) {
        const count = refElitePackCount(wave.minute);
        for (let i = 0; i < count; i++) {
          const id = refPickEnemy(wave.mix, rng);
          if (id) record(id, second);
        }
      }
    }
    const scaled = refAdvanceSpawnBudget(budget, wave.spawnRate * rateFactor, 1);
    budget = scaled.budget;
    for (let i = 0; i < scaled.count; i++) {
      const id = refPickEnemy(wave.mix, rng);
      if (!id) throw new Error(`pickEnemy lieferte null (Minute ${minute})`);
      record(id, second);
    }
  }

  return { spawns, firstSpawn, blockTotals, totalSpawns: blockTotals.reduce((a, b) => a + b, 0) };
}

// ── Wellen-/Spawn-Director: bitgleich zur v1-Referenz ───────────────────────

describe("K1 Sim-Wellen: pickEnemy / Budget / Burst / Offsets bitgleich zur v1-Referenz", () => {
  const MIXES: Partial<Record<EnemyId, number>>[] = [
    { bog_rat: 4, wisp: 3, bogzombie: 2, crow: 2, mudling: 1, toad: 1 },
    { wolf: 2, banshee: 2, golem: 1, spider: 3, cultist: 1, bomber: 2 },
    { knight: 2, harpy: 2, lich: 2, wraith: 2, treant: 1, imp: 2 },
    { horror: 2, centipede: 2, gargoyle: 2, reaper_bat: 3, abom: 1, voidcaller: 1 },
    {}, // leere Mischung
    { bog_rat: 0 }, // nur Null-Gewichte
  ];

  it("pickEnemy: gleiche Ziehungsfolge für gleiche Seeds (4 Mixes × 3 Seeds × 200 Züge)", () => {
    for (const mix of MIXES) {
      for (const seed of [101, 202, 404]) {
        const sim = new SeededRng(seed);
        const ref = new SeededRng(seed);
        for (let i = 0; i < 200; i++) {
          expect(simWaves.pickEnemy(mix, sim)).toBe(refPickEnemy(mix, ref));
        }
      }
    }
  });

  it("advanceSpawnBudget: Budgetfolge bitgleich (2 Seeds × 600 Ticks, wechselnde Raten)", () => {
    for (const seed of [7, 99]) {
      const simRng = new SeededRng(seed);
      const refRng = new SeededRng(seed);
      let simBudget = 0;
      let refBudget = 0;
      for (let t = 0; t < 600; t++) {
        const rate = simRng.next() * 6;
        const dt = refRng.next() * 0.5;
        // Gleiche Raten/dt für beide Seiten: dt aus refRng, rate aus simRng —
        // beide Seiten bekommen dieselben Werte über denselben Seed-Strom.
        const a = simWaves.advanceSpawnBudget(simBudget, rate, dt);
        const b = refAdvanceSpawnBudget(refBudget, rate, dt);
        expect(a.count).toBe(b.count);
        expect(a.budget).toBe(b.budget);
        simBudget = a.budget;
        refBudget = b.budget;
      }
    }
  });

  it("splitSpawnBurst: Summe bleibt erhalten, Grenz-/Müllwerte → 0 (bitgleich)", () => {
    const sim = new SeededRng(55);
    const ref = new SeededRng(55);
    for (let i = 0; i < 400; i++) {
      const granted = sim.next() * 40 - 5; // inkl. Negativwerte
      const allowance = ref.next() * 12; // gleicher Seed-Strom → gleiche Werte je Seite
      const a = simWaves.splitSpawnBurst(granted, allowance);
      const b = refSplitSpawnBurst(granted, allowance);
      expect(a.now).toBe(b.now);
      expect(a.deferred).toBe(b.deferred);
      expect(a.allowanceLeft).toBe(b.allowanceLeft);
      expect(a.now + a.deferred).toBe(Math.max(0, Math.floor(Number.isFinite(granted) ? granted : 0)));
      expect(a.now).toBeLessThanOrEqual(allowance);
    }
    // Müllwerte: v1-Verhalten — nicht-finites granted → 0; nicht-finites/neg.
    // allowance → allow=0, fällige Spawns landen komplett in `deferred`.
    // (Vergleich gegen die Referenzkopie statt gegen 0 — SSOT-Kriterium ist
    // Bitgleichheit, keine neue Semantik.)
    for (const [g, al] of [[NaN, 4], [Infinity, 4], [3, NaN], [3, -1], [0, 0], [-2, -2]] as const) {
      const a = simWaves.splitSpawnBurst(g, al);
      const b = refSplitSpawnBurst(g, al);
      expect(a.now).toBe(b.now);
      expect(a.deferred).toBe(b.deferred);
      expect(a.allowanceLeft).toBe(b.allowanceLeft);
    }
  });

  it("ring/stream-Offsets: Werte bitgleich (Radius/Angle-Gitter)", () => {
    for (const count of [1, 2, 6, 13]) {
      for (const radius of [40, 120, 307.5]) {
        expect(simWaves.ringSpawnOffsets(count, radius)).toEqual(refRingSpawnOffsets(count, radius));
        for (const angle of [0, 0.7, Math.PI]) {
          expect(simWaves.streamSpawnOffsets(count, radius, angle)).toEqual(
            refStreamSpawnOffsets(count, radius, angle),
          );
        }
      }
    }
  });

  it("elitePackCount: Tabelle bitgleich (Minute 0..29)", () => {
    for (let m = 0; m < 30; m++) expect(simWaves.elitePackCount(m)).toBe(refElitePackCount(m));
  });

  it("spawnRateForMinute/directorPlan: identisch zu waveForMinute", () => {
    for (let m = 0; m < 30; m++) {
      const wave = waveForMinute(m);
      expect(simWaves.spawnRateForMinute(m)).toBe(wave.spawnRate);
      const plan = simWaves.directorPlan(m * 60);
      expect(plan.minute).toBe(m);
      expect(plan.wave).toEqual(wave);
      expect(plan.elite).toBe(wave.elitePack);
    }
  });

  it("simulateEnemyCoverage: 2 Seeds × 600 s — bitgleich zur Referenzsimulation", () => {
    for (const seed of [101, 404]) {
      const a = simWaves.simulateEnemyCoverage(seed, 600, REF_IDS);
      const b = refSimulateEnemyCoverage(seed, 600);
      expect(a.totalSpawns).toBe(b.totalSpawns);
      expect(a.spawns).toEqual(b.spawns);
      expect(a.firstSpawn).toEqual(b.firstSpawn);
      expect(a.blockTotals).toEqual(b.blockTotals);
    }
  });
});

// ── XP: bitgleich zur v1-Referenz ────────────────────────────────────────────

describe("K1 Sim-XP: Kurve/Anwendung bitgleich zur v1-Referenz", () => {
  it("xpToNext: Tabelle Level 1..60 bitgleich", () => {
    for (let l = 1; l <= 60; l++) expect(simWaves.xpToNext(l)).toBe(refXpToNext(l));
  });

  it("applyXp: Zufalls-XP-Ströme bitgleich (3 Seeds × 300 Ticks)", () => {
    for (const seed of [11, 22, 33]) {
      const simRng = new SeededRng(seed);
      let simState = { level: 1, xp: 0, pendingLevelUps: 0 };
      let refState = { level: 1, xp: 0, pendingLevelUps: 0 };
      for (let i = 0; i < 300; i++) {
        const amount = simRng.next() * 120;
        const a = simWaves.applyXp(simState, amount);
        const b = refApplyXp(refState, amount);
        expect(a).toEqual(b);
        simState = a;
        refState = b;
      }
    }
  });

  it("levelForXp/totalXpForLevel: Roundtrip bitgleich (Level 1..45)", () => {
    for (let l = 1; l <= 45; l++) {
      expect(simWaves.totalXpForLevel(l)).toBe(refTotalXpForLevel(l));
      const total = simWaves.totalXpForLevel(l);
      expect(simWaves.levelForXp(total)).toBe(l);
      // startLevel ist ein Offset (Subtraktion der Schritte ab startLevel),
      // kein absoluter Level-Start: Vergleich gegen die Referenzkopie.
      expect(simWaves.levelForXp(total, l)).toBe(refLevelForXp(total, l));
    }
    for (const xp of [0, 1, 7.5, 1e6, 1e9]) {
      expect(simWaves.levelForXp(xp)).toBe(refLevelForXp(xp));
    }
  });

  it("gemStageForValue/xpProgress: bitgleich (Grenzwerte + Zufallswerte)", () => {
    for (const v of [0, 1, 2, 5, 6, 17, 18, 100]) {
      expect(simWaves.gemStageForValue(v)).toBe(refGemStageForValue(v));
    }
    const simRng = new SeededRng(4);
    for (let i = 0; i < 100; i++) {
      const amount = simRng.next() * 60;
      const state = { level: 1 + (i % 12), xp: simRng.next() * 40, pendingLevelUps: 0 };
      const need = simWaves.xpToNext(state.level);
      expect(simWaves.xpProgress(state)).toBe(Math.max(0, Math.min(1, state.xp / need)));
      expect(need).toBe(refXpToNext(state.level));
      expect(amount).toBeGreaterThanOrEqual(0);
    }
  });
});

// ── Konstanten-Drift-Schutz (kein Balance-Change über die Migration) ────────

describe("K1 Konstanten-Drift-Schutz", () => {
  it("Spawn-/XP-Konstanten unverändert zum v1-Stand", () => {
    expect(simWaves.SPAWN_FRAME_BUDGET).toBe(8);
    expect(simWaves.XP_ENDGAME_START_N).toBe(26);
    expect(simWaves.XP_ENDGAME_MULT).toBe(40);
  });

  it("Gem-Werte/-Farben unverändert (m10-gem-value-reading-Vertrag)", () => {
    expect(simWaves.GEMS.small).toEqual({ size: "small", value: 2, color: 10, weight: 70 });
    expect(simWaves.GEMS.medium).toEqual({ size: "medium", value: 6, color: 20, weight: 24 });
    expect(simWaves.GEMS.large).toEqual({ size: "large", value: 18, color: 25, weight: 6 });
    expect(simWaves.GEM_VALUE_RAMP.small).toEqual({ core: 10, highlight: 12, sparkle: 13 });
    expect(simWaves.GEM_VALUE_RAMP.medium).toEqual({ core: 20, highlight: 21, sparkle: 13 });
    expect(simWaves.GEM_VALUE_RAMP.large).toEqual({ core: 25, highlight: 26 });
  });
});

// ── SSOT-Verdrahtung: logic/* re-exportiert die Sim-Implementierung ─────────

describe("K1 SSOT: logic/waves + logic/xp re-exportieren die Sim-Funktionen (gleiche Referenzen)", () => {
  it("logic/waves.ts === sim/systems-waves.ts (Referenzidentität)", () => {
    expect(logicWaves.pickEnemy).toBe(simWaves.pickEnemy);
    expect(logicWaves.spawnRateForMinute).toBe(simWaves.spawnRateForMinute);
    expect(logicWaves.advanceSpawnBudget).toBe(simWaves.advanceSpawnBudget);
    expect(logicWaves.splitSpawnBurst).toBe(simWaves.splitSpawnBurst);
    expect(logicWaves.ringSpawnOffsets).toBe(simWaves.ringSpawnOffsets);
    expect(logicWaves.streamSpawnOffsets).toBe(simWaves.streamSpawnOffsets);
    expect(logicWaves.elitePackCount).toBe(simWaves.elitePackCount);
    expect(logicWaves.simulateEnemyCoverage).toBe(simWaves.simulateEnemyCoverage);
    expect(logicWaves.directorPlan).toBe(simWaves.directorPlan);
    expect(logicWaves.SPAWN_FRAME_BUDGET).toBe(simWaves.SPAWN_FRAME_BUDGET);
  });

  it("logic/xp.ts === sim/systems-waves.ts (Referenzidentität)", () => {
    expect(logicXp.xpToNext).toBe(simWaves.xpToNext);
    expect(logicXp.totalXpForLevel).toBe(simWaves.totalXpForLevel);
    expect(logicXp.levelForXp).toBe(simWaves.levelForXp);
    expect(logicXp.applyXp).toBe(simWaves.applyXp);
    expect(logicXp.xpProgress).toBe(simWaves.xpProgress);
    expect(logicXp.gemStageForValue).toBe(simWaves.gemStageForValue);
    expect(logicXp.GEMS).toBe(simWaves.GEMS);
    expect(logicXp.GEM_VALUE_RAMP).toBe(simWaves.GEM_VALUE_RAMP);
    expect(logicXp.XP_ENDGAME_START_N).toBe(simWaves.XP_ENDGAME_START_N);
    expect(logicXp.XP_ENDGAME_MULT).toBe(simWaves.XP_ENDGAME_MULT);
  });
});

// ── K2: Boss-Director + Agent-Timing + Truhen-Records (op-für-op) ───────────

/** Referenz: Run.trySpawnScheduledBosses (m10-Stand), op-für-op. */
function refStepBossDirector(
  flags: readonly boolean[], elapsed: number, dawn: boolean, out: number[],
): number {
  let n = 0;
  for (let i = 0; i < 5; i++) {
    if (flags[i]) continue;
    if (elapsed >= (i + 1) * 5 * 60) out[n++] = i;
  }
  if (!flags[5] && !dawn && elapsed >= 30 * 60) out[n++] = 5;
  return n;
}

describe("K2 Boss-Director: stepBossDirector bitgleich zur Run-Regel", () => {
  const FLAG_PATTERNS: boolean[][] = [
    [false, false, false, false, false, false],
    [true, false, true, false, false, false],
    [true, true, true, true, true, false],
    [true, true, true, true, true, true],
    [false, false, false, false, false, true],
  ];
  const SECONDS = [0, 299.999, 300, 300.5, 599, 600, 1499.999, 1500, 1799.999, 1800, 1801, 1e9];

  it("gleiche fällige Indizes in gleicher Reihenfolge (Flags × Sekunden × dawn)", () => {
    for (const flags of FLAG_PATTERNS) {
      for (const elapsed of SECONDS) {
        for (const dawn of [false, true]) {
          const a: number[] = [];
          const b: number[] = [];
          const na = simWaves.stepBossDirector(flags, elapsed, dawn, a);
          const nb = refStepBossDirector(flags, elapsed, dawn, b);
          expect(na).toBe(nb);
          expect(a.slice(0, na)).toEqual(b.slice(0, nb));
        }
      }
    }
  });

  it("Grenzen: Boss 0 exakt bei 300 s fällig, Endboss bei 1800 s, dawn blockt Endboss", () => {
    const noFlags = [false, false, false, false, false, false];
    const out: number[] = [];
    expect(simWaves.stepBossDirector(noFlags, 299.9, false, out)).toBe(0);
    expect(simWaves.stepBossDirector(noFlags, 300, false, out)).toBe(1);
    expect(out[0]).toBe(0);
    expect(simWaves.stepBossDirector(noFlags, 1800, false, out)).toBe(6); // 1..5 + Endboss
    expect(out).toEqual([0, 1, 2, 3, 4, 5]);
    expect(simWaves.stepBossDirector(noFlags, 1800, true, out)).toBe(5); // dawn → kein Endboss
  });

  it("Flags bleiben unangetastet (Aufrufer flaggt via spawnBossAt, wie v1)", () => {
    const flags = [false, false, false, false, false, false];
    const snapshot = flags.slice();
    simWaves.stepBossDirector(flags, 4000, false, []);
    expect(flags).toEqual(snapshot);
  });
});

/** Referenz: BossSystem.update Timing (m10-Stand), op-für-op. */
function refAccrueCatchup(agent: { farSeconds: number }, dt: number, dist: number): number {
  agent.farSeconds = dist > 360 ? agent.farSeconds + dt : 0;
  return agent.farSeconds;
}

function refStepAttackTimer(agent: { timer: number }, dt: number): boolean {
  agent.timer -= dt;
  return agent.timer <= 0;
}

describe("K2 Boss-Agent-Timing: Catch-up + Angriffs-Timer bitgleich", () => {
  it("accrueBossCatchup: Schwelle 360 px, Reset unterhalb (3 Seeds × 200 Ticks)", () => {
    for (const seed of [5, 15, 25]) {
      const rng = new SeededRng(seed);
      const a = { timer: 1.2, farSeconds: 0 };
      const b = { timer: 1.2, farSeconds: 0 };
      for (let i = 0; i < 200; i++) {
        const dt = rng.next() * 0.2;
        const dist = rng.next() * 800;
        expect(simWaves.accrueBossCatchup(a, dt, dist)).toBe(refAccrueCatchup(b, dt, dist));
        expect(a.farSeconds).toBe(b.farSeconds);
        // Angriffs-Timer mit denselben dt-Werten
        expect(simWaves.stepBossAttackTimer(a, dt)).toBe(refStepAttackTimer(b, dt));
        expect(a.timer).toBe(b.timer);
        if (a.timer <= 0) {
          a.timer = 2.5;
          b.timer = 2.5;
        }
      }
    }
  });

  it("Grenzen: genau 360 px → Reset, 360.001 px → Akkumulation; Timer ≤ 0 → fällig", () => {
    expect(simWaves.accrueBossCatchup({ timer: 0, farSeconds: 3 }, 0.5, 360)).toBe(0);
    expect(simWaves.accrueBossCatchup({ timer: 0, farSeconds: 3 }, 0.5, 360.001)).toBe(3.5);
    expect(simWaves.stepBossAttackTimer({ timer: 0, farSeconds: 0 }, 0.1)).toBe(true);
    expect(simWaves.stepBossAttackTimer({ timer: 0.1, farSeconds: 0 }, 0.1)).toBe(true);
    expect(simWaves.stepBossAttackTimer({ timer: 0.11, farSeconds: 0 }, 0.1)).toBe(false);
  });
});

describe("K2 Truhen-Director: ChestDirectorSoA-Rundungen bitgleich zum v1-Record", () => {
  it("recordSpawn: identische Rundungen wie ChestSystem.spawns-Record (m10-Stand)", () => {
    const director = new simWaves.ChestDirectorSoA();
    const rng = new SeededRng(77);
    for (let i = 0; i < 16; i++) {
      const x = rng.next() * 4096;
      const y = rng.next() * 4096;
      const at = rng.next() * 1800;
      const fromX = rng.next() * 4096;
      const fromY = rng.next() * 4096;
      const slot = director.recordSpawn(x, y, at, fromX, fromY);
      expect(slot).toBe(i);
      // v1-Record: { x: Math.round(x), y: Math.round(y), at: Math.round(at*1000)/1000, fromX, fromY }
      expect(director.x[i]).toBe(Math.round(x));
      expect(director.y[i]).toBe(Math.round(y));
      expect(director.at[i]).toBe(Math.round(at * 1000) / 1000);
      expect(director.fromX[i]).toBe(fromX);
      expect(director.fromY[i]).toBe(fromY);
      expect(director.drops).toBe(i + 1);
      expect(director.count).toBe(i + 1);
    }
    expect(director.drops).toBe(16);
  });

  it("Kapazität: jenseits CHEST_SOA_CAPACITY → -1, kein Overflow", () => {
    const director = new simWaves.ChestDirectorSoA(4);
    for (let i = 0; i < 4; i++) expect(director.recordSpawn(i, 0, 0, 0, 0)).toBe(i);
    expect(director.recordSpawn(99, 0, 0, 0, 0)).toBe(-1);
    expect(director.count).toBe(4);
    expect(director.drops).toBe(4);
    director.reset();
    expect(director.count).toBe(0);
    expect(director.drops).toBe(0);
  });
});

// ── Phaser-Import-Guard (src/sim/systems-waves.ts bleibt rein) ──────────────

describe("Phaser-Import-Guard: src/sim/systems-waves.ts", () => {
  // @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
  const simFiles = import.meta.glob("../src/sim/*.ts", { query: "?raw", eager: true, import: "default" }) as Record<string, string>;

  it("systems-waves.ts importiert nie phaser/three/Szenen", () => {
    const src = simFiles["../src/sim/systems-waves.ts"];
    expect(src).toBeDefined();
    const TAINT = /(?:^|[\s(])(?:import|export)\s+(?:type\s+)?[^;'"]*?from\s+["'](phaser|three)[^"']*["']|\bimport\s*\(\s*["'](phaser|three)[^"']*["']|\.\.\/scenes\//;
    expect(TAINT.test(src)).toBe(false);
  });
});
