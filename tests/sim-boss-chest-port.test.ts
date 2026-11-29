// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SeededRng } from "../src/logic/rng";
import { BOSS_CATCHUP_DIST, bossCatchupSpeed, bossPhase } from "../src/logic/bosses";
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
  bossSpeedFor,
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
  magnetRadiusFor,
  mergeGemValues,
  rollGemSize,
  spawnBossChest,
  stepChestOpenings,
  GEMS,
  gemStageForValue,
  type ChestOpenEvent,
  type ChestOpeningSim,
  type GemCollectEvent,
  type GemSim,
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

// ── K4: Parität je Schnitt — bitgleich gegen UNVERÄNDERTE v1-Referenzkopien ──
//
// Methodik wie m11-split-systems-2/3 (docs/lanes/m11-split-systems-2.md K3):
// die v1-Arithmetik steht hier als Inline-Kopie (op-für-op zum m10-Stand,
// Quellen: BossSystem.update-Timing-Block, ChestSystem.updateOpenings,
// PickupSystem drop/rollSize/mergeGemValues/update-Gem-Pfad, Run.collectKills);
// die Sim-Funktionen müssen über Zufallsfälle bitgleiche Ergebnisse liefern.

/** v1-Inline: BossSystem.update Timing-Block (Bewegung/Events bleiben draußen). */
function inlineBossTiming(
  agent: BossSimAgent, dt: number, hpRatio: number, isFinalBoss: boolean,
  dist: number, inView: boolean,
): { phase: number; phaseChanged: boolean; farSeconds: number; attackDue: boolean } {
  agent.age += dt;
  const phase = isFinalBoss ? bossPhase(hpRatio) : 1;
  const phaseChanged = phase !== agent.phase;
  agent.phase = phase;
  // v1: accrueBossCatchup (Schwelle BOSS_CATCHUP_DIST, Reset darunter).
  agent.farSeconds = dist > BOSS_CATCHUP_DIST ? agent.farSeconds + dt : 0;
  let attackDue = false;
  if (inView) {
    // v1: stepBossAttackTimer (Timer-Decay, View-Gate beim Aufrufer).
    agent.timer -= dt;
    attackDue = agent.timer <= 0;
  }
  return { phase, phaseChanged, farSeconds: agent.farSeconds, attackDue };
}

/** v1-Inline: PickupSystem.rollSize. */
function inlineRollSize(rng: { next(): number }): "small" | "medium" | "large" {
  const total = GEMS.small.weight + GEMS.medium.weight + GEMS.large.weight;
  const r = rng.next() * total;
  if (r < GEMS.small.weight) return "small";
  if (r < GEMS.small.weight + GEMS.medium.weight) return "medium";
  return "large";
}

/** v1-Inline: PickupSystem.mergeGemValues. */
function inlineMergeGemValues(a: number, b: number): { size: "small" | "medium" | "large"; value: number; credited: number } {
  const total = Math.max(0, Math.floor(a)) + Math.max(0, Math.floor(b));
  const size = gemStageForValue(total);
  const value = GEMS[size].value;
  return { size, value, credited: Math.max(0, total - value) };
}

/** v1-Inline: ChestSystem.updateOpenings (reiner Teil, Events als Marken). */
function inlineOpenings(openings: ChestOpeningSim[], dtMs: number): string[] {
  const fired: string[] = [];
  for (let i = openings.length - 1; i >= 0; i--) {
    const o = openings[i];
    o.ageMs += dtMs;
    if (!o.lidDone && o.ageMs >= CHEST_OPEN_LID_MS) {
      o.lidDone = true;
      fired.push(`lid:${i}`);
    }
    if (!o.burstDone && o.ageMs >= CHEST_OPEN_BURST_MS) {
      o.burstDone = true;
      fired.push(`burst:${i}`);
    }
    if (o.ageMs >= CHEST_OPENING_TTL_MS) {
      fired.push(`finish:${i}`);
      openings.splice(i, 1);
    }
  }
  return fired;
}

/** v1-Inline: PickupSystem.drop (reiner Kern, Pool/Sprites draußen). */
function inlineGemDrop(
  gems: GemSim[], stats: Record<string, number>, pending: { xp: number },
  maxGems: number, x: number, y: number, size: "small" | "medium" | "large",
  rng: { next(): number },
): void {
  stats.dropped += 1;
  const meta = GEMS[size];
  stats.spawnedXp += meta.value;
  if (gems.length >= maxGems) {
    const oldest = gems.shift();
    if (!oldest) { stats.rejected += 1; return; }
    const merged = inlineMergeGemValues(oldest.value, meta.value);
    oldest.size = merged.size;
    oldest.value = merged.value;
    oldest.vx = 0;
    oldest.vy = 0;
    oldest.age = 0;
    oldest.active = true;
    gems.push(oldest);
    pending.xp += merged.credited;
    stats.mergedGems += 1;
    stats.mergedXp += merged.credited;
    return;
  }
  stats.added += 1;
  gems.push({
    size, value: meta.value, x, y,
    vx: (rng.next() - 0.5) * 30,
    vy: (rng.next() - 0.5) * 30,
    active: true, age: 0,
  });
}

/** v1-Inline: PickupSystem.setCap (reiner Teil — Sprites/Alpha draußen). */
function inlineGemCap(
  gems: GemSim[], stats: Record<string, number>, pending: { xp: number }, cap: number,
): void {
  cap = Math.max(24, Math.min(120, Math.floor(cap)));
  while (gems.length > cap) {
    const oldest = gems.shift();
    if (!oldest) break;
    const next = gems.shift();
    if (!next) continue; // Einzelner Kristall: kann nicht weiter verschmelzen
    const merged = inlineMergeGemValues(oldest.value, next.value);
    oldest.size = merged.size;
    oldest.value = merged.value;
    oldest.age = 0;
    gems.push(oldest);
    pending.xp += merged.credited;
    stats.mergedGems += 1;
    stats.mergedXp += merged.credited;
  }
}

/** v1-Inline: PickupSystem.update Gem-Pfad (pending-Flush, Ablauf-Merge,
 *  Magnet-/Dämpfungs-Kinematik, Sammlung — Sprites/View draußen). */
function inlineGemStep(
  gems: GemSim[], stats: Record<string, number>, pending: { xp: number },
  dt: number, playerX: number, playerY: number, pickupRadius: number,
): number {
  const magnetRadius = magnetRadiusFor(pickupRadius, gems.length);
  let granted = 0;
  if (pending.xp > 0) {
    granted = pending.xp;
    stats.grantedXp += pending.xp;
    pending.xp = 0;
  }
  for (let i = gems.length - 1; i >= 0; i--) {
    const g = gems[i];
    g.age += dt;
    if (!g.active || g.age > 90) {
      if (g.active) {
        stats.expired += 1;
        let nearest: GemSim | null = null;
        let best = Number.POSITIVE_INFINITY;
        for (const other of gems) {
          if (other === g || !other.active) continue;
          const d = (other.x - g.x) ** 2 + (other.y - g.y) ** 2;
          if (d < best) { best = d; nearest = other; }
        }
        if (nearest) {
          const merged = inlineMergeGemValues(nearest.value, g.value);
          nearest.size = merged.size;
          nearest.value = merged.value;
          pending.xp += merged.credited;
          stats.mergedGems += 1;
          stats.mergedXp += merged.credited;
        }
      }
      gems.splice(i, 1);
      continue;
    }
    const dx = playerX - g.x;
    const dy = playerY - g.y;
    const dist = Math.hypot(dx, dy);
    const damping = Math.pow(0.96, dt * 60);
    if (magnetRadius > 0 && dist > 0 && dist <= magnetRadius + 1e-6) {
      const speed = magnetRadius / 0.4;
      const stepLen = Math.min(dist, speed * dt);
      g.vx = (dx / dist) * speed;
      g.vy = (dy / dist) * speed;
      g.x += (dx / dist) * stepLen;
      g.y += (dy / dist) * stepLen;
    } else {
      g.vx *= damping;
      g.vy *= damping;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
    }
    if (dist < 10) {
      stats.collected += 1;
      stats.collectedXp += g.value;
      stats.grantedXp += g.value;
      gems.splice(i, 1);
    }
  }
  return granted;
}

describe("sim-boss-chest-port: K4 Parität je Schnitt (v1-Referenzkopien)", () => {
  const rng = new SeededRng(999983);

  it("Schnitt Boss-Timing: stepBossAgentTiming bitgleich zur v1-Inline-Arithmetik (2000 Fälle)", () => {
    const sim: BossSimAgent = { timer: 1.2, farSeconds: 0, age: 0, phase: 1, attackCounter: 0 };
    const v1: BossSimAgent = { timer: 1.2, farSeconds: 0, age: 0, phase: 1, attackCounter: 0 };
    let dueCount = 0;
    for (let i = 0; i < 2000; i++) {
      const dt = [1 / 60, 1 / 30, 0.016, 0.25][i % 4];
      const ratio = rng.next();
      const isFinal = rng.next() < 0.5;
      const dist = rng.next() * 600;
      const inView = rng.next() < 0.8;
      const a = stepBossAgentTiming(sim, dt, ratio, isFinal, dist, inView);
      const b = inlineBossTiming(v1, dt, ratio, isFinal, dist, inView);
      expect(a).toEqual(b);
      expect(sim).toEqual(v1);
      if (a.attackDue) {
        dueCount += 1;
        sim.timer = 2.5; // v1: agent.timer = launch()
        v1.timer = 2.5;
      }
    }
    expect(dueCount).toBeGreaterThan(10);
  });

  it("Schnitt Boss-Tempo: bossSpeedFor bitgleich zur v1-Inline-Konsumstelle (500 Fälle)", () => {
    for (let i = 0; i < 500; i++) {
      const base = rng.next() * 120;
      const farSeconds = rng.next() * 10;
      const dist = rng.next() * 600;
      const p3 = rng.next() < 0.3;
      expect(bossSpeedFor(base, farSeconds, dist, p3))
        .toBe(bossCatchupSpeed(base, p3 ? 1.25 : 1, dist, farSeconds));
    }
  });

  it("Schnitt Pending-Timer: stepPendingTimers bitgleich zur v1-Splice-Schleife (500 Fälle)", () => {
    for (let i = 0; i < 500; i++) {
      const dt = rng.next() * 0.5;
      const a = Array.from({ length: 1 + (i % 6) }, () => rng.next() * 3);
      const b = [...a];
      const fired = stepPendingTimers(a, dt);
      let inlineFired = 0;
      for (let j = b.length - 1; j >= 0; j--) {
        b[j] -= dt;
        if (b[j] <= 0) { b.splice(j, 1); inlineFired += 1; }
      }
      expect(fired).toBe(inlineFired);
      expect(a).toEqual(b);
    }
  });

  it("Schnitt Öffnungs-Sequenz: stepChestOpenings bitgleich zur v1-Inline-Schleife (300 Fälle)", () => {
    const simOpenings: ChestOpeningSim[] = [];
    const v1Openings: ChestOpeningSim[] = [];
    let events = 0;
    for (let c = 0; c < 300; c++) {
      // Spawn: beide Seiten bekommen dieselbe frische Öffnung.
      const simO: ChestOpeningSim = { ageMs: rng.next() * 800, lidDone: false, burstDone: false };
      simOpenings.push(simO);
      v1Openings.push({ ...simO });
      const dtMs = rng.next() * 40;
      const out: ChestOpenEvent[] = [];
      stepChestOpenings(simOpenings, dtMs, out);
      const inlineMarks = inlineOpenings(v1Openings, dtMs);
      expect(out.map((e) => `${e.event}:${e.index}`)).toEqual(inlineMarks);
      expect(simOpenings).toEqual(v1Openings);
      events += out.length;
    }
    expect(events).toBeGreaterThan(100);
  });

  it("Schnitt XP-Gems: GemDirectorSoA bitgleich zur v1-Inline-Kopie (Drop+Schritt, 40 Runden)", () => {
    const sim = new GemDirectorSoA();
    const v1Gems: GemSim[] = [];
    const v1Stats: Record<string, number> = {
      dropped: 0, added: 0, rejected: 0, expired: 0, mergedGems: 0, mergedXp: 0,
      spawnedXp: 0, collected: 0, collectedXp: 0, grantedXp: 0,
    };
    const v1Pending = { xp: 0 };
    let pendingSeen = 0;
    for (let round = 0; round < 40; round++) {
      // Zwillings-Streams: Sim- und Inline-Seite ziehen aus SEED-IDENTISCHEN
      // Streams (gleiche Konsumreihenfolge) — der Paritätsvergleich misst
      // Arithmetik, nicht Stream-Position.
      const rSim = new SeededRng(5000 + round * 104729);
      const rV1 = new SeededRng(5000 + round * 104729);
      // Drops (op-für-op Run.collectKills: rollSize je Tod, Elite +2 large).
      const elite = rng.next() < 0.25;
      const sizes = gemSizesForDeath(rSim, elite);
      const v1Sizes = [inlineRollSize(rV1)];
      if (elite) v1Sizes.push("large", "large");
      expect(sizes).toEqual(v1Sizes);
      for (const size of sizes) {
        const x = rng.next() * 4096;
        const y = rng.next() * 4096;
        sim.drop(x, y, size, rSim);
        inlineGemDrop(v1Gems, v1Stats, v1Pending, sim.maxGems, x, y, size, rV1);
      }
      // Cap-Verschmelzung (op-für-op PickupSystem.setCap) — erzeugt
      // pendingXp-Rest, den der nächste Schritt dem Spieler zuschreibt.
      const cap = 24 + (round % 30);
      sim.applyCap(cap);
      inlineGemCap(v1Gems, v1Stats, v1Pending, cap);
      expect(sim.gems).toEqual(v1Gems);
      expect(sim.maxGems).toBe(Math.max(24, Math.min(120, cap)));
      // Sim-Schritte gegen Inline-Referenz (Spieler driftet deterministisch).
      for (let s = 0; s < 30; s++) {
        const dt = 1 / 60;
        const px = 2048 + 200 * Math.cos((round * 30 + s) / 45);
        const py = 2048 + 200 * Math.sin((round * 30 + s) / 45);
        const collects: GemCollectEvent[] = [];
        const res = sim.step(dt, px, py, 40, collects);
        const granted = inlineGemStep(v1Gems, v1Stats, v1Pending, dt, px, py, 40);
        expect(res.grantedPendingXp).toBe(granted);
        if (granted > 0) pendingSeen += 1;
        expect(sim.gems).toEqual(v1Gems);
        expect(sim.pendingXp).toBe(v1Pending.xp);
      }
    }
    expect(v1Stats.dropped).toBeGreaterThan(50);
    expect(sim.stats).toEqual(v1Stats);
    expect(pendingSeen).toBeGreaterThan(0);
  });

  it("Schnitt Merge/Roll: mergeGemValues + rollGemSize bitgleich zur v1-Inline-Kopie (1500 Fälle)", () => {
    for (let i = 0; i < 1500; i++) {
      const a = rng.next() < 0.3 ? Math.floor(rng.next() * 60) : rng.next() * 60;
      const b = rng.next() * 40;
      expect(mergeGemValues(a, b)).toEqual(inlineMergeGemValues(a, b));
    }
    for (let i = 0; i < 1500; i++) {
      // Zwilling-Streams: gleicher Seed, beide Seiten konsumieren denselben
      // Ziehungsmuster — verglichen wird die Arithmetik, nicht Stream-Position.
      const rA = new SeededRng(7000 + i * 31);
      const rB = new SeededRng(7000 + i * 31);
      expect(rollGemSize(rA)).toBe(inlineRollSize(rB));
    }
  });
});
