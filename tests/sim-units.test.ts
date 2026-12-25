import { describe, expect, it } from "vitest";
import { mToPx, pxAsMeters, pxToM, PX_PER_METER } from "../src/sim/units";

describe("sim/units — einzige px↔m-Umrechnungsstelle", () => {
  it("PX_PER_METER ist 32 (Leitfaden §6.1)", () => {
    expect(PX_PER_METER).toBe(32);
  });

  it("m = px / 32 und zurück", () => {
    expect(pxToM(64)).toBe(2);
    expect(pxToM(1)).toBe(1 / 32);
    expect(mToPx(2)).toBe(64);
    expect(mToPx(1 / 32)).toBe(1);
  });

  it("Roundtrip px→m→px ist bit-exakt (Zweierpotenz-Skalierung)", () => {
    for (let i = 0; i < 2000; i++) {
      const px = (i * 37) % 4097 + (i % 7) / 8;
      expect(mToPx(pxToM(px))).toBe(px);
    }
  });

  it("typische v1-Werte: Welt 4096 px = 128 m, Normal-Gegner ~56 px = 1,75 m", () => {
    expect(pxToM(4096)).toBe(128);
    expect(pxAsMeters(56).m).toBeCloseTo(1.75, 12);
  });

  it("auch für Nicht-Zweierpotenzen bleibt der Roundtrip exakt (Division/Multiplikation mit 32 kompensiert sich bitweise)", () => {
    // Eigenschaft, auf der das Determinismus-Tor der S1-Migration ruht.
    const samples = [0.1, 0.37, 123.456, 4095.999, 1e-6, 3.999e3];
    for (const px of samples) {
      expect(mToPx(pxToM(px))).toBe(px);
    }
  });
});
