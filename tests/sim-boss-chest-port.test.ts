// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SeededRng } from "../src/logic/rng";
import { SIM_TICK_HZ } from "../src/sim/clock";
import {
  BOSS_AGENT_FIRST_ATTACK_S,
  BOSS_COUNT,
  bossSpawnSchedule,
  bossSpawnSecond,
  FINAL_BOSS_AT,
  stepBossAgentTiming,
  stepBossDirector,
  stepPendingTimers,
  type BossSimAgent,
} from "../src/sim/systems-boss";
import {
  CHEST_OPEN_BURST_MS,
  CHEST_OPEN_LID_MS,
  CHEST_OPENING_TTL_MS,
  CHESTS_PER_BOSS_DEATH,
  ChestDirectorSoA,
  chestOpenTimeline,
  GemDirectorSoA,
  gemSizesForDeath,
  spawnBossChest,
  stepChestOpenings,
  type ChestOpenEvent,
  type ChestOpeningSim,
  type GemCollectEvent,
} from "../src/sim/systems-chest";

// ── Import-Guard: src/sim/systems-{boss,chest}.ts bleibt phaser-/three-frei ──

describe("sim-boss-chest-port: Import-Guard", () => {
  const FORBIDDEN = /from\s+["'](phaser|three)["']|import\s+Phaser|require\(["'](phaser|three)["']\)/;

  for (const file of ["src/sim/systems-boss.ts", "src/sim/systems-chest.ts"]) {
    it(`${file} importiert nie phaser/three`, () => {
      const src = readFileSync(file, "utf8");
      expect(FORBIDDEN.test(src)).toBe(false);
      // Passthrough-Importe (re-export from) sind ebenfalls Importe — der
      // Regex oben deckt sie ab; zweiter Belt: keine "phaser"-Tokens in
      // Import-/Export-Klauseln.
      for (const line of src.split("\n")) {
        if (/^\s*(import|export)\b/.test(line)) {
          expect(line.includes("phaser")).toBe(false);
          expect(line.includes("three")).toBe(false);
        }
      }
    });
  }
});

// ── Boss-Spawn-Schedule: Tor gegen die v1-Fullrun-Baseline ───────────────────

interface BaselineBoss {
  index: number;
  at: number;
}
interface BaselineGuard {
  data: {
    bossesSpawned: BaselineBoss[];
    bossesDefeated: number;
    chestsDropped: number;
  };
}

describe("sim-boss-chest-port: Boss-Spawn-Zeitpunkte (alle 5 min)", () => {
  const baseline = JSON.parse(
    readFileSync("docs/baselines/m11-v1-fullrun-guard.json", "utf8"),
  ) as BaselineGuard;

  it("bossSpawnSchedule() === Baseline-Spawn-Sekunden (300/600/.../1800)", () => {
    expect(bossSpawnSchedule()).toEqual(baseline.data.bossesSpawned.map((b) => b.at));
    expect(bossSpawnSchedule()).toEqual([300, 600, 900, 1200, 1500, 1800]);
    expect(bossSpawnSecond(0)).toBe(5 * 60);
    expect(FINAL_BOSS_AT).toBe(30 * 60);
    expect(BOSS_COUNT).toBe(6);
  });

  it("Boss-Tod → genau eine Truhe (Baseline: chestsDropped === bossesDefeated)", () => {
    expect(CHESTS_PER_BOSS_DEATH).toBe(1);
    expect(baseline.data.chestsDropped).toBe(baseline.data.bossesDefeated);
    expect(baseline.data.chestsDropped).toBe(6);
  });

  it("stepBossDirector: fällige Indizes an den 5-min-Marken, Flags/Dawn-Gate", () => {
    const flags = [false, false, false, false, false, false];
    const out: number[] = [];
    expect(stepBossDirector(flags, 299.999, false, out)).toBe(0);
    expect(stepBossDirector(flags, 300, false, out)).toBe(1);
    expect(out.slice(0, 1)).toEqual([0]);
    // Gespawnte Bosse werden geflaggt und kommen nicht erneut.
    const flags1 = [true, true, true, true, true, false];
    expect(stepBossDirector(flags1, 300.5, false, out)).toBe(0);
    // Endboss nur ab 1800 und ohne Dämmerung.
    expect(stepBossDirector(flags1, 1799.999, false, out)).toBe(0);
    expect(stepBossDirector(flags1, 1800, true, out)).toBe(0);
    expect(stepBossDirector(flags1, 1800, false, out)).toBe(1);
    expect(out.slice(0, 1)).toEqual([5]);
  });
});

// ── Determinismus: gleicher Seed + Tick-Folge → identische Boss-/Truhe-Events ─

const DT = 1 / SIM_TICK_HZ;
const RUN_SECONDS = 660; // Bosse 0 und 1 (Spawn 300/600) + 30 s Leben
const BOSS_LIFETIME_S = 30;

interface BossEvent {
  kind: "spawn" | "phase" | "attack" | "defeat" | "chest" | "gem";
  bossIndex?: number;
  tick?: number;
  at?: number;
  x?: number;
  y?: number;
  data?: string;
}

/**
 * Reine 60-Hz-Sim-Loop über die neuen Module: Boss-Spawn-Schedule →
 * Agent-Timing (Angriff/Catch-up) → Tod → Truhe + XP-Gems → 60-Hz-Gem-Schritt.
 * Kein Phaser, kein Zufall außer SeededRng — deterministisch per Konstruktion.
 */
function runSim(seed: number): { events: BossEvent[]; gems: GemDirectorSoA; chests: ChestDirectorSoA } {
  const rng = new SeededRng(seed);
  const events: BossEvent[] = [];
  const flags = [false, false, false, false, false, false];
  const agents: { bossIndex: number; agent: BossSimAgent; x: number; y: number }[] = [];
  const chests = new ChestDirectorSoA();
  const gems = new GemDirectorSoA();
  const openEvents: ChestOpenEvent[] = [];
  const openings: ChestOpeningSim[] = [];
  const due: number[] = [];
  const collects: GemCollectEvent[] = [];

  for (let tick = 0; tick < RUN_SECONDS * SIM_TICK_HZ; tick++) {
    const elapsed = tick / SIM_TICK_HZ;
    const px = 2048 + 100 * Math.cos(tick / 60);
    const py = 2048 + 100 * Math.sin(tick / 60);

    // 1. Boss-Director (op-für-op Run.trySpawnScheduledBosses).
    due.length = 0;
    const nDue = stepBossDirector(flags, elapsed, false, due);
    for (let i = 0; i < nDue; i++) {
      const index = due[i];
      flags[index] = true;
      agents.push({
        bossIndex: index,
        agent: {
          timer: BOSS_AGENT_FIRST_ATTACK_S,
          farSeconds: 0,
          age: 0,
          phase: 1,
          attackCounter: 0,
        },
        x: px + 200,
        y: py + 120,
      });
      events.push({ kind: "spawn", bossIndex: index, tick, at: elapsed });
    }

    // 2. Agent-Timing (op-für-op BossSystem.update-Timing-Block) + Tod.
    for (let i = agents.length - 1; i >= 0; i--) {
      const a = agents[i];
      const dist = 240 + 40 * Math.sin(tick / 30);
      const hpRatio = Math.max(0, 1 - a.agent.age / BOSS_LIFETIME_S);
      const step = stepBossAgentTiming(a.agent, DT, hpRatio, a.bossIndex === 5, dist, true);
      if (step.phaseChanged) events.push({ kind: "phase", bossIndex: a.bossIndex, tick });
      if (step.attackDue) {
        a.agent.timer = 2.5 + 0.5 * a.bossIndex; // v1: agent.timer = launch()-Intervall
        a.agent.attackCounter += 1;
        events.push({ kind: "attack", bossIndex: a.bossIndex, tick, data: String(a.agent.attackCounter) });
      }
      if (a.agent.age >= BOSS_LIFETIME_S) {
        // Boss-Tod: XP-Gems + Truhe (op-für-op Run.collectKills Boss-Zweig).
        events.push({ kind: "defeat", bossIndex: a.bossIndex, tick, at: elapsed });
        const sizes = gemSizesForDeath(rng, a.bossIndex % 2 === 1);
        for (const size of sizes) {
          gems.drop(a.x, a.y, size, rng);
          events.push({ kind: "gem", bossIndex: a.bossIndex, tick, data: size });
        }
        const fair = spawnBossChest(chests, a.x, a.y, elapsed, {
          worldSize: 4096,
          isBlocked: () => false,
        });
        events.push({ kind: "chest", bossIndex: a.bossIndex, tick, x: fair.x, y: fair.y, at: elapsed });
        openings.push({ ageMs: 0, lidDone: false, burstDone: false });
        agents.splice(i, 1);
      }
    }

    // 3. Gem-Schritt (op-für-op PickupSystem.update-Gem-Pfad).
    collects.length = 0;
    const gemStep = gems.step(DT, px, py, 40, collects);
    for (const c of collects) events.push({ kind: "gem", tick, data: `collect:${c.value}:${c.size}` });
    if (gemStep.grantedPendingXp > 0) {
      events.push({ kind: "gem", tick, data: `pending:${gemStep.grantedPendingXp}` });
    }

    // 4. Öffnungs-Sequenz (op-für-op ChestSystem.updateOpenings).
    openEvents.length = 0;
    const nOpen = stepChestOpenings(openings, DT * 1000, openEvents);
    for (let i = 0; i < nOpen; i++) {
      events.push({ kind: "chest", tick, data: openEvents[i].event });
    }
  }
  return { events, gems, chests };
}

describe("sim-boss-chest-port: Determinismus je Seed", () => {
  it("gleicher Seed + Tick-Folge → bitgleiche Boss-/Truhe-Ereignisse (3 Seeds × 2 Reps)", () => {
    for (const seed of [101, 202, 404]) {
      const r0 = runSim(seed);
      const r1 = runSim(seed);
      expect(r0.events).toEqual(r1.events);
      // Zähl-Marken zusätzlich hart behaupten (nicht nur Strukturgleichheit):
      expect(r0.chests.drops).toBe(r1.chests.drops);
      expect(r0.chests.drops).toBe(2); // Boss 0 + 1 in 660 s
      expect(r0.gems.stats).toEqual(r1.gems.stats);
      expect(r0.gems.stats.collected).toBeGreaterThan(0);
      expect(r0.gems.stats.spawnedXp).toBe(r1.gems.stats.spawnedXp);
      // Spawn-Sekunden exakt an den 5-min-Marken (Baseline-Tor im Loop):
      const spawnTicks = r0.events.filter((e) => e.kind === "spawn").map((e) => e.at);
      expect(spawnTicks).toEqual([300, 600]);
    }
  });

  it("verschiedene Seeds → verschiedene Ereignisströme (Sensitivität)", () => {
    const a = runSim(101);
    const b = runSim(202);
    expect(a.events).not.toEqual(b.events);
  });

  it("Agent-Timing-Angriffsmarken folgen exakt der v1-Inline-Decay-Arithmetik (60 Hz)", () => {
    // Referenz: manuelles op-für-op-Decay (v1: agent.timer -= dt; feuert bei
    // <= 0, danach Reset auf das Intervall) gegen den komponierten Schritt.
    const inline: BossSimAgent = { timer: BOSS_AGENT_FIRST_ATTACK_S, farSeconds: 0, age: 0, phase: 1, attackCounter: 0 };
    const viaStep: BossSimAgent = { ...inline };
    const inlineMarks: number[] = [];
    const stepMarks: number[] = [];
    for (let tick = 0; tick < 310 * SIM_TICK_HZ; tick++) {
      // Inline-Referenz (v1-Arithmetik, hier 1:1):
      inline.timer -= DT;
      if (inline.timer <= 0) { inlineMarks.push(tick); inline.timer = 2.5; }
      // Sim-Schritt:
      const step = stepBossAgentTiming(viaStep, DT, 1, false, 100, true);
      if (step.attackDue) { stepMarks.push(tick); viaStep.timer = 2.5; }
    }
    expect(inlineMarks.length).toBeGreaterThan(5);
    expect(stepMarks).toEqual(inlineMarks);
  });
});

// ── Öffnungs-Sequenz-Timing (Nutzen aus chest-reveal.ts, unverändert) ────────

describe("sim-boss-chest-port: Öffnungs-Sequenz", () => {
  it("chestOpenTimeline (SSOT chest-reveal) bleibt unverändert: Struktur + Zeiten", () => {
    const tl = chestOpenTimeline(3);
    expect(tl.map((s) => s.step)).toEqual([
      "shine", "lid", "beam", "burst", "reveal",
      "revealSettle", "revealSettle", "revealSettle", "finish",
    ]);
    expect(tl.find((s) => s.step === "lid")?.at).toBe(CHEST_OPEN_LID_MS);
    expect(tl.find((s) => s.step === "burst")?.at).toBe(CHEST_OPEN_BURST_MS);
    expect(tl.find((s) => s.step === "finish")?.at).toBe(1650 + 3 * 220);
  });

  it("Welt-Sequenz: Lid/Burst/Finish an den v1-Schwellen, deterministisch", () => {
    const openings: ChestOpeningSim[] = [{ ageMs: 0, lidDone: false, burstDone: false }];
    const out: ChestOpenEvent[] = [];
    const marks: Record<string, number> = {};
    for (let tick = 0; tick < 1700 / (1000 / 60); tick++) {
      out.length = 0;
      const n = stepChestOpenings(openings, 1000 / 60, out);
      for (let i = 0; i < n; i++) marks[out[i].event] = Math.round((tick + 1) * (1000 / 60));
    }
    // Schritte-Grenzen bei 60 Hz: 280 ms → Schritt 17 (283.3 ms), 420 →
    // Schritt 26 (433.3), 1600 → Schritt 96 (1600.0). Bitgleiche Marken,
    // keine Drift.
    expect(marks.lid).toBe(283);
    expect(marks.burst).toBe(433);
    expect(marks.finish).toBe(1600);
    expect(openings.length).toBe(0); // TTL → entfernt
  });

  it("stepPendingTimers: Decay/Feuern/Reihenfolge wie v1 PendingAction", () => {
    const round = (t: number): number => Math.round(t * 1e9) / 1e9;
    const timers = [0.05, 0.5, 1.2];
    expect(stepPendingTimers(timers, 0.1)).toBe(1); // 0.05 feuert
    expect(timers.map(round)).toEqual([0.4, 1.1]);
    expect(stepPendingTimers(timers, 0.5)).toBe(1);
    expect(timers.map(round)).toEqual([0.6]);
  });
});
