import { describe, expect, it } from "vitest";
import { DEFAULT_MAX_TICKS_PER_FRAME, SIM_TICK_HZ, SIM_TICK_STEP, SimClock } from "../src/sim/clock";

describe("sim/clock — 60-Hz-Akkumulator", () => {
  it("Konstanten: 60 Hz, 1/60 s", () => {
    expect(SIM_TICK_HZ).toBe(60);
    expect(SIM_TICK_STEP).toBeCloseTo(1 / 60, 15);
  });

  it("sammelt dt auf und liefert nur volle Ticks", () => {
    const c = new SimClock();
    // ein 60-Hz-Frame (16,67 ms) → noch kein ganzer Tick
    expect(c.advance(1 / 60 - 1e-9)).toBe(0);
    expect(c.alpha).toBeGreaterThan(0.99);
    // der nächste Frame löst genau einen Tick aus
    expect(c.advance(1e-6)).toBe(1);
    expect(c.carrySeconds).toBeLessThan(SIM_TICK_STEP);
  });

  it("zeitlose Schrittfolge: 1 s Echtzeit = genau 64 Ticks, egal wie gerastet (Zweierpotenz-Takt = FP-exakt)", () => {
    const step = 1 / 64;
    const run = (frameDt: number, frames: number): number => {
      const c = new SimClock(step);
      let ticks = 0;
      for (let i = 0; i < frames; i++) ticks += c.advance(frameDt);
      return ticks;
    };
    expect(run(step, 64)).toBe(64);
    expect(run(step * 2, 32)).toBe(64);
    expect(run(step * 4, 16)).toBe(64);
    expect(run(step / 2, 128)).toBe(64);
  });

  it("60-Hz-Standardtakt: 1 s Echtzeit = 60 Ticks (±1 durch FP-Raster des 1/60-Adds)", () => {
    const c = new SimClock();
    let ticks = 0;
    for (let i = 0; i < 60; i++) ticks += c.advance(1 / 60);
    expect(Math.abs(ticks - 60)).toBeLessThanOrEqual(1);
    // und kein Tick geht verloren, wenn weiter dt kommt:
    for (let i = 0; i < 60; i++) ticks += c.advance(1 / 60);
    expect(Math.abs(ticks - 120)).toBeLessThanOrEqual(2);
  });

  it("Spiral-of-death-Schutz: max Ticks je Frame, Überschuss wird verworfen", () => {
    const c = new SimClock();
    expect(DEFAULT_MAX_TICKS_PER_FRAME).toBe(5);
    expect(c.advance(1)).toBe(5);
    expect(c.carrySeconds).toBe(0);
    // danach läuft der Takt wieder sauber (keine Doppelzählung)
    expect(c.advance(SIM_TICK_STEP)).toBe(1);
  });

  it("negatives/NaN-dt wird als 0 behandelt; reset() wirft Carry weg", () => {
    const c = new SimClock();
    expect(c.advance(-1)).toBe(0);
    expect(c.advance(Number.NaN)).toBe(0);
    c.advance(SIM_TICK_STEP * 0.99);
    c.reset();
    expect(c.carrySeconds).toBe(0);
    expect(c.alpha).toBe(0);
  });
});
