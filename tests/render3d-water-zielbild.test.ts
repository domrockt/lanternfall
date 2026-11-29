/**
 * tests/render3d-water-zielbild.test.ts — Lane m11-render3d-water-zielbild.
 *
 * ZIELBILD-Punkt 5 (Dom 09:45Z, verbindlich): „Wasser: dunkle Teiche mit
 * heller Uferkante und Spiegelung.“ Referenz-Messung
 * (~/games/.evidence/m11-render3d-water-zielbild/before-probe.json):
 * Teich-Innenraum im ZIELBILD meanLum 0.087 (rgb 16,22,28), IST deep 0.153.
 *
 * K2-Pins — dunkle Teiche (src/render3d/water.ts):
 *  - deepMixAt/waterBaseLumAt: deterministisch, monotone Abdunklung, pinnte
 *    Konstanten (Shader interpoliert dieselben Werte).
 *  - Tiefe-Zielkorridor: der erwartete Deep-Output (night-Term dominiert)
 *    liegt im ZIELBILD-Korridor [0.08, 0.115] meanLum — dunkel statt
 *    flächigem Blau.
 *  - Paletten-Treue: WATER_LOOK_COLORS unverändert (night = 2 als Tiefe).
 *
 * K4-Pins (Spiegelung/Mondpfad) folgen in dieser Datei.
 */
import { describe, expect, it } from "vitest";

import {
  DEEP_BAND_LIFT,
  DEEP_BASE_LUM,
  DEEP_MIX_GAIN,
  DEEP_MIX_HI,
  DEEP_MIX_LO,
  DEEP_SCALE_M,
  WATER_BASE_LUM,
  WATER_LOOK_COLORS,
  deepMixAt,
  depthAt,
  waterBaseLumAt,
} from "../src/render3d/water";
import { PAL } from "../src/palette";

/** Luminanz (Rec. 709) eines Paletten-Index, 0..1 — wie die Bildmessung. */
function palLum(i: number): number {
  const r = ((PAL[i] >> 16) & 255) / 255;
  const g = ((PAL[i] >> 8) & 255) / 255;
  const b = (PAL[i] & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe("render3d water zielbild — dunkle Teiche (K2, #19391)", () => {
  it("deepMixAt: 0 im Flachen, pinntes Maximum DEEP_MIX_GAIN, monoton, deterministisch", () => {
    expect(deepMixAt(0)).toBe(0);
    expect(deepMixAt(DEEP_MIX_LO)).toBe(0);
    expect(deepMixAt(1)).toBeCloseTo(DEEP_MIX_GAIN, 12);
    // Monoton nicht-fallend über der Tiefe (keine Helligkeits-Sprünge rückwärts).
    let prev = -1;
    for (let d = 0; d <= 1.0001; d += 0.05) {
      const v = deepMixAt(d);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    // Rein funktional: gleiche Eingaben ⇒ bitgleich.
    expect(deepMixAt(0.4)).toBe(deepMixAt(0.4));
  });

  it("waterBaseLumAt: pinnter Verlauf WATER_BASE_LUM → DEEP_BASE_LUM, monoton fallend", () => {
    expect(waterBaseLumAt(0)).toBeCloseTo(WATER_BASE_LUM, 12);
    expect(waterBaseLumAt(1)).toBeCloseTo(DEEP_BASE_LUM, 12);
    for (let d = 0; d < 1; d += 0.1) {
      expect(waterBaseLumAt(d + 0.1)).toBeLessThanOrEqual(waterBaseLumAt(d) + 1e-12);
    }
  });

  it("Tiefe-Zielkorridor: erwarteter Deep-Output im ZIELBILD-Korridor [0.08, 0.115] meanLum", () => {
    // ZIELBILD Teich-Innenraum: meanLum 0.087 (rgb 16,22,28). IST (before):
    // 0.153 — ~1.8× zu hell. Erwarteter Shader-Output in der Tiefe (depth = 1,
    // Wellen-Band neutral 1.0): Grund-Term und night-Term gemischt.
    const deep = palLum(WATER_LOOK_COLORS.deep);
    const water = palLum(WATER_LOOK_COLORS.water);
    const baseLum = water * DEEP_BASE_LUM; // depth = 1 → Grund-Term abgedunkelt
    const deepLum = deep * DEEP_BAND_LIFT; // night-Term (band = 1)
    const expected = baseLum * (1 - DEEP_MIX_GAIN) + deepLum * DEEP_MIX_GAIN;
    expect(deep).toBeLessThan(0.11); // night ist die dunkle Tiefe
    expect(expected).toBeGreaterThan(0.08);
    expect(expected).toBeLessThan(0.115);
    // Und deutlich unter dem IST-Korridor des flächigen Blaus (before deep
    // 0.153): der Fix darf den alten Wert nicht reproduzieren.
    expect(expected).toBeLessThan(0.13);
  });

  it("depthAt bleibt der alte Tiefenfaktor (Kanten unverändert für Schaum/Schilf)", () => {
    expect(depthAt(0)).toBe(0);
    expect(depthAt(-DEEP_SCALE_M)).toBeCloseTo(1, 12);
    expect(depthAt(1)).toBe(0); // an Land 0
  });
});
