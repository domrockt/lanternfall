import { describe, expect, it } from "vitest";
import {
  BOSS_SECONDS,
  CHEST_TARGET,
  HEAP_TARGET_PCT,
  BOSS_TOLERANCE_S,
  // @ts-expect-error – reine JS-Tor-Definitionen aus dem m10-Guard, keine d.ts
} from "../scripts/m10-fullrun-guard.mjs";
import {
  FRAME_BUDGET_MS,
  V2_SIM_TARGET_S,
  V2_STRUCTURAL_GATES,
  V2_TIME_SCALE,
  evaluateV2GuardGates,
  frameBudgetSharePct,
  frameWindowStats,
  // @ts-expect-error – reine JS-Tor-Definitionen aus dem v2-Guard, keine d.ts
} from "../scripts/m11-v2-fullrun-guard.mjs";

// Lane m11-v2-endurance-guard (K3): Die Gate-Definitionen des v2-Endurance-
// Wächters sind reine Funktionen in scripts/m11-v2-fullrun-guard.mjs und werden
// hier deterministisch geprüft — Bewertung, Toleranzen (geerbt aus m10),
// Renderer-Verdict und die strukturelle Anwendbarkeit der v2-Gates. Kein
// Browser im Unit-Test; der echte 30-min-Lauf läuft mit flock (K2).

/** Renderer-Strings für den Renderer-Pflicht-Gate. */
const RPL_S = "ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)";
const SWIFT = "ANGLE (SwiftShader, llvmpipe (x86_64), OpenGL 4.5)";

/** Fixture: gültiger Lauf MIT Run-Sinn (K2/K3 m11-render3d-simsource-runsource:
 *  die Bind-Quelle kämpft, spawnt Truhen und beendet den Run als Sieg). */
function goodV2Run() {
  return {
    bossesSpawned: BOSS_SECONDS.map((expected: number, index: number) => ({ index, at: expected })),
    bossesDefeated: 6,
    chestsDropped: 6,
    resultReason: "dawn",
    jsErrors: [] as string[],
    rendererString: RPL_S,
    heap: { minute1MB: 40, endMB: 44 }, // +10 % -> im Tor (<= +15 %)
  };
}

describe("v2-fullrun-guard Konstanten", () => {
  it("hält die Lane-Verträge fest (timeScale 30, 30-min-Ziel, Framebudget 60 Hz)", () => {
    expect(V2_TIME_SCALE).toBe(30);
    expect(V2_SIM_TARGET_S).toBe(1800);
    expect(FRAME_BUDGET_MS).toBeCloseTo(16.67, 2);
  });

  it("erbt die m10-Tore unverändert (Toleranz ±2 s, Heap +15 %, 6 Truhen)", () => {
    expect(BOSS_TOLERANCE_S).toBe(2);
    expect(HEAP_TARGET_PCT).toBe(15);
    expect(CHEST_TARGET).toBe(6);
    expect(BOSS_SECONDS).toEqual([300, 600, 900, 1200, 1500, 1800]);
  });

  it("strukturelle Gates sind seit m11-render3d-simsource-runsource gelöst (Liste leer)", () => {
    // K3-Fix (Commits b18ccddc/5a1a6c63): systems-combat + systems-chest sind
    // an die Bind-Quelle verdrahtet, result() spiegelt den Dawn-Sieg — die
    // drei Gates sind echte Tore, keine strukturellen Lücken mehr.
    expect(V2_STRUCTURAL_GATES).toEqual([]);
  });
});

describe("v2-fullrun-guard evaluateV2GuardGates", () => {
  it("grüner Lauf mit Run-Sinn: alle Gates anwendbar und grün, passed true", () => {
    const verdict = evaluateV2GuardGates(goodV2Run());
    expect(verdict.passedApplicable).toBe(true);
    expect(verdict.failuresApplicable).toEqual([]);
    expect(verdict.structuralGaps).toEqual([]);
    const byGate = Object.fromEntries(
      (verdict.gates as Array<{ gate: string; [k: string]: unknown }>).map((g) => [g.gate, g]),
    );
    // Alle Tore grün — auch die vormals strukturellen:
    expect(byGate["bosses-6-timing"].ok).toBe(true);
    expect(byGate["js-errors-0"].ok).toBe(true);
    expect(byGate["heap-growth"].ok).toBe(true);
    expect(byGate["renderer-igpu"].ok).toBe(true);
    expect(byGate["bosses-defeated"].ok).toBe(true);
    expect(byGate["bosses-defeated"].applicable).toBe(true);
    expect(byGate["chests-6"].ok).toBe(true);
    expect(byGate["victory-dawn"].ok).toBe(true);
    expect(verdict.passed).toBe(true);
  });

  it("Run-Sinn-Defizite sind jetzt echte FAILs (kein Anwendbarkeits-Freiweg mehr)", () => {
    const noKills = goodV2Run();
    noKills.bossesDefeated = 0;
    expect(evaluateV2GuardGates(noKills).failuresApplicable).toContain("bosses-defeated");

    const noChests = goodV2Run();
    noChests.chestsDropped = 3;
    expect(evaluateV2GuardGates(noChests).failuresApplicable).toContain("chests-6");

    const noDawn = goodV2Run();
    noDawn.resultReason = "death"; // nicht "dawn" → Tor rot
    expect(evaluateV2GuardGates(noDawn).failuresApplicable).toContain("victory-dawn");
  });

  it("Boss-Timing-Toleranz ±2 s greift (geerbt): 301 s ok, 303 s FAIL", () => {
    const base = goodV2Run();
    base.bossesSpawned = BOSS_SECONDS.map((expected: number, index: number) => ({
      index,
      at: index === 0 ? expected + 2 : expected,
    }));
    expect(evaluateV2GuardGates(base).failuresApplicable).toEqual([]);
    base.bossesSpawned[0] = { index: 0, at: 303 };
    const verdict = evaluateV2GuardGates(base);
    expect(verdict.failuresApplicable).toContain("bosses-6-timing");
    expect(verdict.passedApplicable).toBe(false);
  });

  it("fehlender Boss (index 4 nie gespawnt) FAIL", () => {
    const run = goodV2Run();
    run.bossesSpawned = run.bossesSpawned.filter((b: { index: number }) => b.index !== 4);
    expect(evaluateV2GuardGates(run).failuresApplicable).toContain("bosses-6-timing");
  });

  it("JS-Fehler- und Heap-Tore: je ein Belegfehler reicht für FAIL", () => {
    const withJsError = goodV2Run();
    withJsError.jsErrors = ["TypeError: x is not a function"];
    expect(evaluateV2GuardGates(withJsError).failuresApplicable).toContain("js-errors-0");

    const heapRun = goodV2Run();
    heapRun.heap = { minute1MB: 40, endMB: 47 }; // +17,5 % > +15 %
    expect(evaluateV2GuardGates(heapRun).failuresApplicable).toContain("heap-growth");

    const flatHeap = goodV2Run();
    flatHeap.heap = { minute1MB: 40, endMB: 40 }; // +0 % -> ok
    expect(evaluateV2GuardGates(flatHeap).failuresApplicable).toEqual([]);
  });

  it("Heap-Delta: null bei unbrauchbaren Messwerten (nicht als grün durchlassen)", () => {
    const run = goodV2Run();
    run.heap = { minute1MB: 0, endMB: 10 };
    const verdict = evaluateV2GuardGates(run);
    expect(verdict.heapDeltaPct).toBeNull();
    expect(verdict.failuresApplicable).toContain("heap-growth");
  });
});

describe("v2-fullrun-guard Renderer-Verdict", () => {
  it("Mesa Intel RPL-S iGPU ist gültig, SwiftShader/llvmpipe/software nicht", () => {
    expect(evaluateV2GuardGates({ ...goodV2Run(), rendererString: RPL_S }).passedApplicable).toBe(true);
    for (const bad of [SWIFT, "llvmpipe (x86_64)", "Software Renderer", "", null, undefined]) {
      const verdict = evaluateV2GuardGates({ ...goodV2Run(), rendererString: bad as string });
      const rg = (verdict.gates as Array<{ gate: string; ok: boolean }>).find((g) => g.gate === "renderer-igpu");
      expect(rg?.ok).toBe(false);
      expect(verdict.failuresApplicable).toContain("renderer-igpu");
    }
  });
});

describe("v2-fullrun-guard frameWindowStats", () => {
  it("leer/unsinnig -> null-Werte, keine Exception", () => {
    expect(frameWindowStats([])).toEqual({ n: 0, avg: null, p50: null, p95: null, max: null });
    expect(frameWindowStats(null)).toEqual({ n: 0, avg: null, p50: null, p95: null, max: null });
    expect(frameWindowStats([NaN, -5, Infinity])).toEqual({ n: 0, avg: null, p50: null, p95: null, max: null });
  });

  it("Perzentile (nearest-rank) und Mittelwert sind gepinnt", () => {
    const stats = frameWindowStats([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    expect(stats.n).toBe(10);
    expect(stats.p50).toBe(50);
    expect(stats.p95).toBe(100);
    expect(stats.max).toBe(100);
    expect(stats.avg).toBe(55);
    expect(frameWindowStats([16.7])).toEqual({ n: 1, avg: 16.7, p50: 16.7, p95: 16.7, max: 16.7 });
  });

  it("frameBudgetSharePct: 16.67 ms = 100 % vom 60-Hz-Budget, >1/3-Budget-Schwelle bei 5,56 ms", () => {
    expect(frameBudgetSharePct(1000 / 60)).toBe(100);
    expect(frameBudgetSharePct(1000 / 180)).toBeCloseTo(33.3, 1);
    expect(frameBudgetSharePct(5.56)).toBeCloseTo(33.4, 1);
    expect(frameBudgetSharePct(0)).toBe(0);
    expect(frameBudgetSharePct(NaN)).toBeNull();
    expect(frameBudgetSharePct(-1)).toBeNull();
  });
});
