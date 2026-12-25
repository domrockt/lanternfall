/**
 * tests/render3d-wasser-ufer-saum.test.ts — Lane m11-render3d-wasser-ufer-saum.
 *
 * Pinnt den K2-Hebel (Tiefen-Rampe in src/render3d/water.ts) und das Ziel
 * „heller Ufer-Saum schmal und konturiert“:
 *  - depthAt: konkave Rampe (schneller Abfall in den ersten ~0,5 m), Kanten
 *    unverändert (0 an Land, 1 bei −DEEP_SCALE_M), monoton.
 *  - Ufer-Plattform weg: die erwartete Render-Luminanz (Modell wie der
 *    gepinnte Zielbild-Test: Grund-Term × waterBaseLumAt + night-Term über
 *    deepMixAt, Wellen-Band neutral 1,0) fällt bei −0,5 m unter die Probe-
 *    Schwelle 0,5 — die 0,6-Plattform über ~1,5–2 m (= ~90-px-Saum) entfällt.
 *  - RIM-Kontur unverändert: die 1–3-px-Linie (RIM_*-Konstanten) bleibt auf
 *    dem Vorgänger-Stand (wird dort bereits gepinnt — hier nur Gegenprobe).
 *
 * Die sichtbare Saum-Breite in Bildpixeln misst die Probe
 * scripts/m11-wasser-ufer-saum-probe.mjs (6 Ufer + mondpfad-Viewpoint).
 */
import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import {
  DEEP_BASE_LUM,
  DEEP_BAND_LIFT,
  DEEP_MIX_GAIN,
  DEEP_SCALE_M,
  RIM_LINE_BASE,
  WATER_BASE_LUM,
  WATER_LOOK_COLORS,
  deepMixAt,
  depthAt,
  waterBaseLumAt,
} from "../src/render3d/water";

const palLum = (i: number): number => {
  const r = (PAL[i] & 255) / 255;
  const g = ((PAL[i] >> 8) & 255) / 255;
  const b = ((PAL[i] >> 16) & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * Erwartete Render-Luminanz des Wasser-Grund-Terms + night-Term bei gegebener
 * Ufer-Distanz m (m > 0 = meters INTO the water, wie shoreDistance = −m),
 * Wellen-Band neutral 1.0 — Modell identisch zum gepinnten Zielbild-Test.
 */
function expectedLumAtShoreDistance(m: number): number {
  const depth = depthAt(-m);
  const base =
    palLum(WATER_LOOK_COLORS.water) *
    waterBaseLumAt(depth);
  const deep = palLum(WATER_LOOK_COLORS.deep) * DEEP_BAND_LIFT;
  const deepMix = deepMixAt(depth);
  return base * (1 - deepMix) + deep * deepMix;
}

describe("render3d wasser-ufer-saum — Tiefen-Rampe (K2, #23985)", () => {
  it("DEEP_SCALE_M: 3 → 2 (gepinnt, Übergabe-Hebel ufer-saum-terrain)", () => {
    expect(DEEP_SCALE_M).toBe(2);
    expect(WATER_BASE_LUM).toBe(0.78); // Ufer-Anlauf unverändert (Kontur-Träger)
    expect(DEEP_BASE_LUM).toBe(0.42); // Zielbild-Tiefe unverändert
  });

  it("depthAt: Kanten unverändert — 0 an Land, 1 bei −DEEP_SCALE_M, monoton", () => {
    expect(depthAt(0)).toBe(0);
    expect(depthAt(1)).toBe(0); // an Land keine Tiefe
    expect(depthAt(-DEEP_SCALE_M)).toBeCloseTo(1, 12);
    expect(depthAt(-5 * DEEP_SCALE_M)).toBe(1);
    let prev = -1;
    for (let m = 0; m <= 2.5; m += 0.1) {
      const v = depthAt(-m);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(depthAt(-0.3)).toBe(depthAt(-0.3)); // deterministisch
  });

  it("depthAt: KONKAV — schneller Abfall, über der Sehne des linearen Werts", () => {
    for (let m = 0.1; m < DEEP_SCALE_M - 1e-9; m += 0.1) {
      const linear = m / DEEP_SCALE_M;
      expect(depthAt(-m)).toBeGreaterThan(linear);
    }
    // in den ersten 0,5 m schon ≥ 40 % der Tiefe (linear wäre 25 %)
    expect(depthAt(-0.5)).toBeGreaterThanOrEqual(0.4);
  });

  it("Ufer-Plattform entfällt: Luminanz bei −0,5 m unter Probe-Schwelle 0,5", () => {
    // Vorher (lineare Rampe, Skala 3): waterBaseLum ≈ 0,60 hielt sich über
    // ~1,5–2 m = der helle ~90-px-Saum (mp-Viewpoint 96 px).
    // Nachher: bei −0,5 m sind Grund-Term + night-Mix unter der hellen
    // Saum-Schwelle 0,5 der Probe (vorher-probe.json thr 0.5).
    expect(expectedLumAtShoreDistance(0.5)).toBeLessThan(0.5);
    // und in 1 m Tiefe deutlich Richtung Zielbild-Tiefe (Korridor 0.08–0.115
    // angesetzt über DEEP_MIX_GAIN am Sättigungspunkt):
    expect(expectedLumAtShoreDistance(1)).toBeLessThan(0.2);
  });

  it("Ufer-Kontur bleibt: an der Wasserlinie hell wie gehabt, fallend, Kontrast zur Tiefe", () => {
    const shore = expectedLumAtShoreDistance(0);
    expect(shore).toBeCloseTo(palLum(WATER_LOOK_COLORS.water) * WATER_BASE_LUM, 12);
    expect(shore).toBeGreaterThan(expectedLumAtShoreDistance(0.5));
    expect(expectedLumAtShoreDistance(0.5)).toBeGreaterThan(
      expectedLumAtShoreDistance(1),
    );
  });

  it("RIM-Kontur unverändert (1–3-px-Linie): Vorgänger-Stand wird nicht angefasst", () => {
    // gepinnt in tests/render3d-water-ufer-mondpfad.test.ts — Gegenprobe, dass
    // diese Lane die Kontur-Konstanten nicht verschoben hat.
    expect(RIM_LINE_BASE).toBe(0.54);
  });
});
