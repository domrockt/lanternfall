// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { bossCatchupSpeed } from "../src/logic/bosses";
import { bossSpeedFor, stepBossDirector, stepPendingTimers } from "../src/sim/systems-boss";

// M11-split-Fortsetzung (Lane m11-sim-boss-chest-bind): Guard-Tests für die
// Bindung der portierten Sim-Module (src/sim/systems-boss.ts, systems-chest.ts)
// an die Run-Adapter. Die op-für-op-Parität der Sim-Schritte selbst bleibt im
// Port-Test (tests/sim-boss-chest-port.test.ts) abgedeckt — hier wird bewiesen,
// dass die Adapter die Sim-Schritte AUCH AUSFÜHREN (Quelltext-Guards) und die
// Delegation vertragstreu ist. SSOT-Dateien werden nicht angefasst.

const runSrc = readFileSync("src/scenes/Run.ts", "utf8");
const bossSrc = readFileSync("src/systems/BossSystem.ts", "utf8");

describe("sim-boss-chest-bind: Bindung Boss-Timing + Spawn-Schedule (K2)", () => {
  it("Run.trySpawnScheduledBosses ruft stepBossDirector aus src/sim/systems-boss", () => {
    expect(runSrc).toContain('import { stepBossDirector } from "../sim/systems-boss";');
    expect(runSrc).toContain("stepBossDirector(this.bossFlags, this.elapsed, this.dawn, due)");
    // Die v1-Inline-Regel ist weg (Repoint, kein Duplikat):
    expect(runSrc).not.toContain("this.elapsed >= bossSpawnSecond(i)");
    expect(runSrc).not.toContain("FINAL_BOSS_AT) this.spawnBossAt(5)");
    // Kein Wert-Duplikat: Run importiert die Sekunden nicht mehr selbst.
    expect(runSrc).not.toMatch(/import\s*{[^}]*FINAL_BOSS_AT[^}]*}\s*from\s*["']\.\.\/logic\/scaling["']/);
  });

  it("BossSystem ist Adapter: Timing/Tempo/Pending über src/sim/systems-boss", () => {
    expect(bossSrc).toContain('from "../sim/systems-boss"');
    for (const fn of ["stepBossAgentTiming(", "bossSpeedFor(", "stepPendingTimers(", "stepBossAttackTimer("]) {
      expect(bossSrc).toContain(fn);
    }
    // Die v1-Inline-Arithmetik ist entfernt (keine Doppel-Implementierung):
    expect(bossSrc).not.toContain("accrueBossCatchup");
    expect(bossSrc).not.toContain("bossCatchupSpeed");
    expect(bossSrc).not.toMatch(/import\s*{[^}]*bossPhase[^}]*}\s*from\s*["']\.\.\/logic\/bosses["']/);
    expect(bossSrc).not.toContain('from "../sim/systems-waves"');
  });

  it("View-Gate des Angriffs-Timers bleibt POST-Bewegung (m10-boss-lure-fair)", () => {
    // stepBossAgentTiming wird mit inView=false gerufen (kein Decay darin);
    // stepBossAttackTimer läuft nach Move+Clamp hinter isPointInView.
    const update = bossSrc.slice(bossSrc.indexOf("update(dt: number, playerX: number"));
    const gateIdx = update.indexOf("isPointInView(boss.x, boss.y, this.viewRect()");
    const attackIdx = update.indexOf("stepBossAttackTimer(agent, dt)");
    const moveIdx = update.indexOf(
      "boss.x = Phaser.Math.Clamp(boss.x, WORLD_CLAMP_MIN_PX, WORLD_CLAMP_MAX_PX)",
    );
    expect(gateIdx).toBeGreaterThan(-1);
    expect(attackIdx).toBeGreaterThan(gateIdx);
    expect(moveIdx).toBeGreaterThan(-1);
    expect(moveIdx).toBeLessThan(gateIdx);
    expect(update).toContain("stepBossAgentTiming(sim, dt, ratio, boss.bossIndex === 5, dist, false)");
  });
});

describe("sim-boss-chest-bind: Adapter-Delegation vertragstreu (K2)", () => {
  it("stepPendingTimers dekrementiert, feuert bei <= 0 und erhaelt die Reihenfolge", () => {
    // Adapter-Spiegel-Bedingung (decayPending) muss zur Sim-Bedingung passen:
    // survival <-> t - dt > 0. Direkter Vertragstest der gebundenen Funktion.
    const timers = [0.5, 0.05, 2, 0.05, 3];
    expect(stepPendingTimers(timers, 0.1)).toBe(2);
    expect(timers).toEqual([0.4, 1.9, 2.9]); // Reihenfolge der Verbleibenden erhalten
  });

  it("bossSpeedFor entspricht dem v1-Konsum (Phase-3-Aufschlag nur beim Endboss)", () => {
    expect(bossSpeedFor(40, 0, 100, false)).toBe(bossCatchupSpeed(40, 1, 100, 0));
    expect(bossSpeedFor(40, 5, 500, true)).toBe(bossCatchupSpeed(40, 1.25, 500, 5));
    expect(bossSpeedFor(40, 5, 500, false)).toBe(bossCatchupSpeed(40, 1, 500, 5));
  });

  it("Spawn-Schedule-Vertrag: stepBossDirector markiert exakt die Baseline-Sekunden", () => {
    const flags = [false, false, false, false, false, false];
    // 300 s: nur Boss 0; 1800 s + dawn: kein Endboss; 1800 s ohne dawn: alle 6.
    const out: number[] = [];
    expect(stepBossDirector(flags, 300, false, out)).toBe(1);
    expect(out.slice(0, 1)).toEqual([0]);
    out.length = 0;
    expect(stepBossDirector(flags, 1800, true, out)).toBe(5);
    expect(out.slice(0, 5)).toEqual([0, 1, 2, 3, 4]);
    out.length = 0;
    expect(stepBossDirector(flags, 1800, false, out)).toBe(6);
    expect(out.slice(0, 6)).toEqual([0, 1, 2, 3, 4, 5]);
    // Flags schuetzen vor Doppel-Spawn:
    out.length = 0;
    expect(stepBossDirector([true, false, false, false, false, false], 600, false, out)).toBe(1);
    expect(out[0]).toBe(1);
  });
});

// ── K3: Bindung Truhe + XP-Gems ──────────────────────────────────────────────

const chestSrc = readFileSync("src/systems/ChestSystem.ts", "utf8");
const pickupSrc = readFileSync("src/systems/PickupSystem.ts", "utf8");

// PickupSystem importiert Phaser + Atlas; fuer die Vertrags-Tests genuegen Stubs
// (wie tests/pickup-gems.test.ts).
vi.mock("phaser", () => ({
  default: { BlendModes: { NORMAL: 0, ADD: 1 } },
}));
vi.mock("../src/gfx/atlas", () => ({
  makeImage: () => {
    const img: Record<string, unknown> = {};
    for (const m of [
      "setDepth", "setBlendMode", "setScale", "setAlpha", "setTint",
      "setRotation", "setVisible", "setActive", "setPosition", "setTexture",
      "setFrame", "destroy",
    ]) img[m] = () => img;
    return img;
  },
  applyTexture: () => {},
}));

import { MAX_VISIBLE_GEMS as SIM_MAX_VISIBLE_GEMS, magnetRadiusFor, mergeGemValues as simMergeGemValues } from "../src/sim/systems-chest";
import { PickupSystem, mergeGemValues, MAGNET_RADIUS_FACTOR, MAX_VISIBLE_GEMS } from "../src/systems/PickupSystem";

describe("sim-boss-chest-bind: Bindung Truhe + XP-Gems (K3)", () => {
  it("ChestSystem.spawn ruft spawnBossChest (fair + recordSpawn in der Sim)", () => {
    expect(chestSrc).toContain('from "../sim/systems-chest"');
    expect(chestSrc).toContain("spawnBossChest(this.director");
    // v1-Inline-Reste weg (keine Doppel-Implementierung):
    expect(chestSrc).not.toContain("fairChestSpawn(x, y,");
    expect(chestSrc).not.toContain("this.director.recordSpawn(");
  });

  it("ChestSystem.updateOpenings ruft stepChestOpenings + chestGlowPhase", () => {
    expect(chestSrc).toContain("stepChestOpenings(this.openings");
    expect(chestSrc).toContain("chestGlowPhase(o.ageMs)");
    // Inline-Übergänge (Alter/Deckel/Burst/TTL) sind in der Sim:
    expect(chestSrc).not.toContain("o.ageMs += dtMs");
    expect(chestSrc).not.toContain("o.ageMs >= CHEST_PHASE_LID_MS");
  });

  it("PickupSystem ist Adapter: GemDirectorSoA ist die Sim-SSOT", () => {
    expect(pickupSrc).toContain("readonly director = new GemDirectorSoA()");
    expect(pickupSrc).toContain("this.director.drop(");
    expect(pickupSrc).toContain("this.director.applyCap(");
    expect(pickupSrc).toContain("this.director.step(");
    // v1-Inline-Kinematik/-Buchhaltung weg:
    expect(pickupSrc).not.toContain("Math.pow(0.96");
    expect(pickupSrc).not.toContain("magnetRadius / 0.4");
    expect(pickupSrc).not.toContain("private pendingXp");
  });

  it("Konstanten-Pins: kein Wert-Duplikat gegen die Sim-SSOT", () => {
    expect(MAX_VISIBLE_GEMS).toBe(SIM_MAX_VISIBLE_GEMS);
    expect(MAGNET_RADIUS_FACTOR).toBe(2.2);
  });

  it("Delegation vertragstreu: statische Helfer === Sim-Funktionen", () => {
    expect(PickupSystem.magnetRadiusFor(40, 0)).toBe(magnetRadiusFor(40, 0));
    expect(PickupSystem.magnetRadiusFor(40, 120)).toBe(magnetRadiusFor(40, 120));
    expect(PickupSystem.rollSize({ next: () => 0.99 })).toBe("large");
    expect(PickupSystem.rollSize({ next: () => 0.0 })).toBe("small");
    for (const [a, b] of [[2, 2], [6, 6], [2, 18], [18, 18]] as [number, number][]) {
      expect(mergeGemValues(a, b)).toEqual(simMergeGemValues(a, b));
    }
  });

  it("Adapter-Spiegel: ps.gems traegt exakt die Felder der Sim-Liste", () => {
    const ps = new PickupSystem({} as never);
    const rng = { next: () => 0.5 };
    for (let i = 0; i < 26; i++) ps.drop(i * 3, i * 2, i % 3 === 0 ? "medium" : "small", rng);
    expect(ps.director.count).toBe(26);
    expect(ps.gems.length).toBe(26);
    expect(ps.stats.added).toBe(26);
    for (let i = 0; i < 26; i++) {
      const s = ps.director.gems[i];
      const g = ps.gems[i];
      expect([g.size, g.value, g.x, g.y, g.active]).toEqual([s.size, s.value, s.x, s.y, s.active]);
    }
    expect(ps.totalXp).toBe(ps.director.totalXp);
    expect(ps.cap).toBe(ps.director.maxGems);
  });

  it("Cap-Merge + pendingXp-Flush laufen ueber die Sim (Reihenfolge wie v1)", () => {
    const ps = new PickupSystem({} as never);
    ps.setCap(24);
    for (let i = 0; i < 24; i++) ps.drop(i, i, "small", { next: () => 0.5 });
    const before = ps.totalXp;
    for (let i = 0; i < 10; i++) ps.drop(500 + i, 500, "small", { next: () => 0.5 });
    expect(ps.count).toBeLessThanOrEqual(24);
    expect(ps.stats.rejected).toBe(0);
    expect(ps.stats.mergedGems).toBeGreaterThan(0);
    // XP-Erhaltung: Feld + pendingXp, noch nichts an den Spieler verbraucht.
    expect(ps.totalXp + ps.stats.grantedXp).toBe(before + 10 * 2);
    // Merge-Überlauf erzeugt Rest-XP (small+small=4 -> small(2) + credited 2 je
    // Merge; v1 flushed den GESAMTEN pendingXp-Stau in EINEM onCollect).
    const calls: [number, string][] = [];
    ps.update(1 / 60, -1000, -1000, 0, (v, s) => calls.push([v, s]));
    expect(calls[0]).toEqual([20, "small"]);
    // Sammlungen: Spieler weit weg -> keine weiteren Collects, kein XP-Verlust.
    expect(ps.stats.spawnedXp).toBe(ps.stats.grantedXp + ps.totalXp);
  });
});
