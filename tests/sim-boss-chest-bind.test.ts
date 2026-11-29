// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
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
    const moveIdx = update.indexOf("boss.x = Phaser.Math.Clamp(boss.x, 20, 4096 - 20)");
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

// ── K3-Verträge (Truhe + XP-Gems) folgen mit Karte #16353 ────────────────────
