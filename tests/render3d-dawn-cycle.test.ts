/**
 * tests/render3d-dawn-cycle.test.ts — Lane m11-render3d-dawn-cycle (K2/K4).
 *
 * Tageszeit-Kurve src/render3d/daynight.ts (rein, three-frei — Renderer-frei
 * testbar):
 *   (a) Nacht [0, 1740) konstant BITGLEICH NIGHT_EXPOSURE 0,85 / Tint (1,1,1)
 *       → night-exposure-Korridore konstruktiv gewahrt (K2);
 *   (b) Dawn-Endwerte: exposure 1,20, Tint amber 0xffb84d (Palette Index 20);
 *   (c) Monotonie + Stetigkeit am Phasenübergang (kein Flackern, C1: Neigung 0
 *       an beiden Phasenrändern) (K4);
 *   (d) Sim-Uhr-Bindung bitgleich: simSecondsFromTick ist exakt die
 *       SimBindSource.animTime()-Formel; gleiche Tickfolge (fixer Seed) →
 *       bitgleiche Samples (K4).
 *
 * Verbindliche Werte (EINMAL festgelegt, kein Suchlauf): DAWN_EXPOSURE 1,20,
 * Tint amber. Dawn-lumaMean-Korridor [105, 125] wird K5 per Probe belegt.
 */
import { describe, expect, it, vi } from "vitest";
import {
  clampSimSeconds,
  DAWN_EXPOSURE,
  DAWN_START_SECONDS,
  DAWN_TINT_B,
  DAWN_TINT_G,
  DAWN_TINT_R,
  dayNightAt,
  dayNightInto,
  NIGHT_EXPOSURE,
  ROUND_SECONDS,
  simSecondsFromTick,
} from "../src/render3d/daynight";
import { SIM_TICK_HZ, SIM_TICK_STEP } from "../src/sim/clock";

vi.stubGlobal("document", {
  createElement: (tag: string) =>
    tag === "canvas"
      ? { width: 0, height: 0, getContext: () => null }
      : {},
});

/** Ampel der Kurve an diskreten Punkten (Hilfsfunktion, test-only). */
function exposureAt(t: number): number {
  return dayNightAt(t).exposure;
}

describe("daynight Kurve — Nacht (K2)", () => {
  it("Nacht ist konstant bitgleich NIGHT_EXPOSURE 0,85 und Tint neutral (1,1,1)", () => {
    for (const t of [0, 1, 60, 600, 1680, 1739.999, DAWN_START_SECONDS - 1e-9]) {
      const s = dayNightAt(t);
      expect(s.exposure).toBe(NIGHT_EXPOSURE);
      expect(s.tintR).toBe(1);
      expect(s.tintG).toBe(1);
      expect(s.tintB).toBe(1);
      expect(s.dawnK).toBe(0);
    }
  });

  it("Minute 28 (1680 s, Probe-Bedingung Nacht) ist exakt Nacht", () => {
    const s = dayNightAt(28 * 60);
    expect(s.exposure).toBe(0.85);
    expect(s.dawnK).toBe(0);
  });

  it("Clamp: unter 0 und über ROUND_SECONDS wird gehalten, NaN/∞ → Nacht", () => {
    expect(clampSimSeconds(-5)).toBe(0);
    expect(clampSimSeconds(1e9)).toBe(ROUND_SECONDS);
    expect(clampSimSeconds(Number.NaN)).toBe(0);
    expect(clampSimSeconds(Number.POSITIVE_INFINITY)).toBe(0);
    expect(exposureAt(-5)).toBe(NIGHT_EXPOSURE);
    expect(exposureAt(1e9)).toBe(DAWN_EXPOSURE);
  });
});

describe("daynight Kurve — Dawn (K2)", () => {
  it("Endwerte: Rundenende (1800 s) = DAWN_EXPOSURE 1,20, Tint amber 0xffb84d", () => {
    const s = dayNightAt(ROUND_SECONDS);
    expect(s.exposure).toBe(DAWN_EXPOSURE);
    expect(s.exposure).toBe(1.2);
    expect(s.tintR).toBe(DAWN_TINT_R);
    expect(s.tintG).toBe(DAWN_TINT_G);
    expect(s.tintB).toBe(DAWN_TINT_B);
    expect(s.dawnK).toBe(1);
    // Palette-Herkunft: amber Index 20 = 0xffb84d.
    expect(DAWN_TINT_R).toBe(1);
    expect(DAWN_TINT_G).toBeCloseTo(184 / 255, 15);
    expect(DAWN_TINT_B).toBeCloseTo(77 / 255, 15);
  });

  it("Dawn-Moment ist klar von Nacht getrennt (Wahrnehmbarkeit, art-director Runde 1 von night-exposure)", () => {
    // Nacht 0,85 → Dawn 1,20: +41 % auf dem belichteten Band — deutlich über
    // der Wahrnehmungsschwelle, die 0,98 (−0,13) gerade noch FAILte.
    expect(DAWN_EXPOSURE / NIGHT_EXPOSURE).toBeGreaterThan(1.4);
  });
});

describe("daynight Kurve — Stetigkeit/Monotonie (K4: kein Flackern)", () => {
  it("Rampe ist monoton nicht-fallend über die volle Runde", () => {
    const step = 0.25;
    let prev = exposureAt(0);
    for (let t = step; t <= ROUND_SECONDS + 1e-9; t += step) {
      const cur = exposureAt(t);
      expect(cur).toBeGreaterThanOrEqual(prev);
      prev = cur;
    }
  });

  it("Übergang ist stetig: Grenzwert am Phasenrand = Kurvenwert (Sprung 0)", () => {
    const eps = 1e-6;
    const left = dayNightAt(DAWN_START_SECONDS - eps);
    const right = dayNightAt(DAWN_START_SECONDS + eps);
    const at = dayNightAt(DAWN_START_SECONDS);
    expect(Math.abs(left.exposure - at.exposure)).toBeLessThan(1e-6);
    expect(Math.abs(right.exposure - at.exposure)).toBeLessThan(1e-6);
    expect(Math.abs(left.tintB - right.tintB)).toBeLessThan(1e-6);
  });

  it("Rampe ist glatt: Neigung an beiden Phasenrändern ≈ 0 (C1, kein Flackern am Übergang)", () => {
    const h = 0.01;
    const slopeStart = (exposureAt(DAWN_START_SECONDS + h) - exposureAt(DAWN_START_SECONDS)) / h;
    const slopeEnd = (exposureAt(ROUND_SECONDS) - exposureAt(ROUND_SECONDS - h)) / h;
    const slopeMid =
      (exposureAt(DAWN_START_SECONDS + 30 + h) - exposureAt(DAWN_START_SECONDS + 30 - h)) / (2 * h);
    expect(Math.abs(slopeStart)).toBeLessThan(Math.abs(slopeMid) * 0.01);
    expect(Math.abs(slopeEnd)).toBeLessThan(Math.abs(slopeMid) * 0.01);
    expect(slopeMid).toBeGreaterThan(0);
  });
});

/** Renderer-Stub (nur Aufzeichnung, Muster tests/render3d-night-exposure.test.ts). */
function makeFakeRenderer() {
  const targets: unknown[] = [];
  return {
    fake: {
      setRenderTarget(rt: unknown) { targets.push(rt); },
      clear() {},
      render() {},
    },
    targets,
  };
}

/** Uniform-Zugriff wie im Muster (compositeQuad ist privat). */
async function compositeUniforms() {
  const { PostPipeline } = await import("../src/render3d/post");
  const { fake } = makeFakeRenderer();
  const post = new PostPipeline(fake as unknown as import("three").WebGLRenderer, 64, 48);
  const u = (post as unknown as { compositeQuad: { mesh: { material: { uniforms: Record<string, { value: unknown }> } } } })
    .compositeQuad.mesh.material.uniforms;
  return { post, u };
}

describe("daynight Kurve — Sim-Uhr-Bindung bitgleich (K4, fixer Seed)", () => {
  it("simSecondsFromTick ist EXAKT die SimBindSource.animTime()-Formel (tick/60 + alpha·1/60)", () => {
    expect(SIM_TICK_HZ).toBe(60);
    expect(SIM_TICK_STEP).toBe(1 / 60);
    // Minute 28 (Probe-Bedingung Nacht): 100800 Ticks.
    expect(simSecondsFromTick(100800, 0)).toBe(1680);
    // Rundenende: 108000 Ticks.
    expect(simSecondsFromTick(108000, 0)).toBe(1800);
    // Alpha-Rest des letzten Frame-Ticks (wie advance() in simSource.ts).
    expect(simSecondsFromTick(107999, 0.5)).toBeCloseTo(107999 / 60 + 0.5 / 60, 15);
  });

  it("Gleiche Tickfolge (fixer Seed) → bitgleiche Samples (Object.is je Feld)", () => {
    const runA: import("../src/render3d/daynight").DayNightSample[] = [];
    const runB: import("../src/render3d/daynight").DayNightSample[] = [];
    const outA: import("../src/render3d/daynight").DayNightSample = { exposure: 0, tintR: 1, tintG: 1, tintB: 1, dawnK: 0 };
    const outB: import("../src/render3d/daynight").DayNightSample = { exposure: 0, tintR: 1, tintG: 1, tintB: 1, dawnK: 0 };
    for (let tick = 100000; tick <= 108000; tick += 137) {
      for (const alpha of [0, 0.25, 0.5]) {
        const s = simSecondsFromTick(tick, alpha);
        runA.push({ ...dayNightInto(s, outA) });
        runB.push({ ...dayNightInto(s, outB) });
      }
    }
    expect(runA.length).toBe(runB.length);
    for (let i = 0; i < runA.length; i++) {
      expect(Object.is(runA[i].exposure, runB[i].exposure)).toBe(true);
      expect(Object.is(runA[i].tintR, runB[i].tintR)).toBe(true);
      expect(Object.is(runA[i].tintG, runB[i].tintG)).toBe(true);
      expect(Object.is(runA[i].tintB, runB[i].tintB)).toBe(true);
      expect(Object.is(runA[i].dawnK, runB[i].dawnK)).toBe(true);
    }
  });
});

describe("PostPipeline-Wiring (K3/K4): Uniform aus der Sim-Uhr", () => {
  it("Ohne Host-Hook (Tests/Node): nach render() Nacht bitgleich — uExposure 0,85, uTint (1,1,1)", async () => {
    const { post, u } = await compositeUniforms();
    post.render(new (await import("three")).Scene(), new (await import("three")).Camera());
    expect(u.uExposure.value).toBe(NIGHT_EXPOSURE);
    expect(u.uExposure.value).toBe(0.85);
    const tint = u.uTint.value as { x: number; y: number; z: number };
    expect(tint.x).toBe(1);
    expect(tint.y).toBe(1);
    expect(tint.z).toBe(1);
    post.dispose();
  });

  it("Mit Sim-Uhr-Hook animTime()=1800: nach render() Dawn-Endwerte (uExposure 1,2, uTint amber)", async () => {
    vi.stubGlobal("window", { __lf3d: { simSource: { animTime: () => 1800 } } });
    try {
      const { post, u } = await compositeUniforms();
      post.render(new (await import("three")).Scene(), new (await import("three")).Camera());
      expect(u.uExposure.value).toBe(DAWN_EXPOSURE);
      const tint = u.uTint.value as { x: number; y: number; z: number };
      expect(tint.x).toBe(DAWN_TINT_R);
      expect(tint.y).toBe(DAWN_TINT_G);
      expect(tint.z).toBe(DAWN_TINT_B);
      post.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("Mit Sim-Uhr-Hook animTime()=1680 (Minute 28, Probe-Bedingung): exakt Nacht", async () => {
    vi.stubGlobal("window", { __lf3d: { simSource: { animTime: () => 1680 } } });
    try {
      const { post, u } = await compositeUniforms();
      post.render(new (await import("three")).Scene(), new (await import("three")).Camera());
      expect(u.uExposure.value).toBe(0.85);
      const tint = u.uTint.value as { x: number; y: number; z: number };
      expect(tint.x).toBe(1);
      expect(tint.y).toBe(1);
      expect(tint.z).toBe(1);
      post.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
