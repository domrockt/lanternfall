/**
 * tests/render3d-water-ufer-mondpfad.test.ts — Lane m11-render3d-water-ufer-mondpfad.
 *
 * Fix (a) + (b)/(c): der Mondpfad liest sich als Platten/Keile statt weicher
 * Streak (Restlücke 1 aus docs/lanes/m11-render3d-water-zielbild.md), das
 * Uferband als breite/flächige Kante, Pilz-Spiegelung fehlt.
 *
 * Pins dieser Lane:
 *  - K2: weiche Mondpfad-Profile — laterale Hülle (moonPathLatSoftAt),
 *    Zeilen-Ende-Fade (moonPathRowEndAt) und Wellen-Band-Gain
 *    (moonPathBandGainAt) sind KONTINUIERLICH (keine Stufen = keine Platten),
 *    deterministisch und sichtbar (R4-Lektion: nicht unsichtbar machen).
 *  - Die gebrochene Zeilen-Füllung (moonPathRowFillAt, harte Stufen) bleibt —
 *    „Schimmer, nie Fläche" (Regression zur water-zielbild-Pinlogik).
 *  - Deep-Korridor (≈ 0.09-Zielband) bleibt unangetastet.
 */
import { describe, expect, it } from "vitest";

import {
  DEEP_BAND_LIFT,
  DEEP_BASE_LUM,
  DEEP_MIX_GAIN,
  MOON_PATH_ALONG_BASE,
  MOON_PATH_BAND_GAIN_FLOOR,
  MOON_PATH_DAWN_KEEP,
  MOON_PATH_LAT_SOFT_HI,
  MOON_PATH_LAT_SOFT_LO,
  MOON_PATH_ROW_END_START,
  MOON_PATH_ROW_END_STOP,
  MOON_PATH_ROW_FILL_FAR,
  MOON_PATH_ROW_M,
  MOON_PATH_ROW_RISE_PHASE,
  MOON_PATH_ROW_BLEND,
  MOON_PATH_SHIMMER_GAIN,
  MUSHROOM_MIRROR_COLOR,
  MUSHROOM_MIRROR_MAX,
  MUSHROOM_MIRROR_MIX,
  RIM_LINE_BASE,
  RIM_LINE_NOTCH,
  RIM_WET_HI_BASE,
  RIM_WET_HI_NOTCH,
  RIM_WET_LO_BASE,
  RIM_WET_LO_NOTCH,
  WATER_LOOK_COLORS,
  moonPathBandGainAt,
  moonPathCenterXZ,
  moonPathIntensityAt,
  moonPathLatSoftAt,
  moonPathRowEndAt,
  moonPathRowFillAt,
  moonPathRowFillSoftAt,
  moonPathWeightAt,
  mushroomMirrorAt,
  shoreRimAt,
  shoreWetAt,
} from "../src/render3d/water";
import { PAL } from "../src/palette";
import { PROP_PILZ_EMISSIVE } from "../src/render3d/props";

/** Luminanz (Rec. 709) eines Paletten-Index, 0..1 — wie die Bildmessung. */
function palLum(i: number): number {
  const r = ((PAL[i] >> 16) & 255) / 255;
  const g = ((PAL[i] >> 8) & 255) / 255;
  const b = (PAL[i] & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Nacht-Mond von lights.ts / Probe-Kamera (wie water-zielbild-Pins). */
const L = { x: -0.8, y: 0.3, z: -0.52 };
const CAM = { x: 60, y: 20, z: 80 };

describe("render3d water ufer-mondpfad — weicher Mondpfad-Streak (K2, #21905)", () => {
  it("laterale Hülle kontinuierlich: kein Stufen-Sprung > 0.06 je 0.02 latK (Platten-Kanten weg)", () => {
    // Die alte latQ-Stufenkette sprang bei latK 0.33/0.66 um 0.45/0.55 —
    // die weiche Hülle darf je 0.02er-Schritt maximal ~0.06 ändern.
    let prev = moonPathLatSoftAt(0);
    for (let k = 0.02; k <= 1.0001; k += 0.02) {
      const v = moonPathLatSoftAt(k);
      expect(v - prev).toBeLessThan(0.06);
      prev = v;
    }
    // Ränder + Form: 0 unter der Schwelle, 1 über der oberen, monoton.
    expect(moonPathLatSoftAt(MOON_PATH_LAT_SOFT_LO)).toBe(0);
    expect(moonPathLatSoftAt(MOON_PATH_LAT_SOFT_HI)).toBe(1);
    for (let k = 0; k < 1; k += 0.05) {
      expect(moonPathLatSoftAt(k + 0.05)).toBeGreaterThanOrEqual(moonPathLatSoftAt(k) - 1e-12);
    }
    expect(moonPathLatSoftAt(0.4)).toBe(moonPathLatSoftAt(0.4)); // deterministisch
  });

  it("Pfad-Gewicht via moonPathWeightAt: Maximum an der Glanzmitte, lateral stetig fallend, fern < 0.01", () => {
    const center = moonPathCenterXZ(CAM.x, CAM.y, CAM.z, L.x, L.y, L.z);
    const wCenter = moonPathWeightAt(CAM.x, CAM.y, CAM.z, center.x, center.z, L.x, L.y, L.z);
    expect(wCenter).toBeGreaterThan(0); // sichtbar (R4-Lektion: nicht unsichtbar)
    const azLen = Math.hypot(L.x, L.z);
    const perp = { x: -L.z / azLen, z: L.x / azLen };
    let prev = wCenter;
    for (let k = 1; k <= 6; k++) {
      const w = moonPathWeightAt(
        CAM.x, CAM.y, CAM.z,
        center.x + perp.x * k * 0.5, center.z + perp.z * k * 0.5,
        L.x, L.y, L.z,
      );
      expect(w).toBeLessThanOrEqual(prev + 1e-12);
      prev = w;
    }
    // Stetigkeit lateral (Diskriminierung Stufe ↔ weiche Flanke): der maximale
    // Gewichtssprung über 0.1 m muss deutlich kleiner sein als über 0.5 m
    // (weiche Flanke: Sprünge skalieren mit h; harte Stufe: konstant).
    const prof: number[] = [];
    const azLen2 = Math.hypot(L.x, L.z);
    const perp2 = { x: -L.z / azLen2, z: L.x / azLen2 };
    for (let k = 0; k <= 30; k++) {
      prof.push(moonPathWeightAt(
        CAM.x, CAM.y, CAM.z,
        center.x + perp2.x * k * 0.02, center.z + perp2.z * k * 0.02,
        L.x, L.y, L.z,
      ));
    }
    const maxStep = (h: number) => {
      const s = Math.round(h / 0.02);
      let m = 0;
      for (let i = 0; i + s < prof.length; i++) m = Math.max(m, Math.abs(prof[i + s] - prof[i]));
      return m;
    };
    // Harte Stufe: Sprung konstant über alle h. Weiche Flanke: Sprung ∝ h.
    expect(maxStep(0.02)).toBeLessThan(maxStep(0.1) * 0.45);
    const far = moonPathWeightAt(
      CAM.x, CAM.y, CAM.z,
      center.x + perp.x * 15, center.z + perp.z * 15, L.x, L.y, L.z,
    );
    expect(far).toBeLessThan(0.01);
    expect(moonPathWeightAt(CAM.x, CAM.y, CAM.z, center.x, center.z, L.x, L.y, L.z)).toBe(wCenter);
  });

  it("Zeilen-Ende-Fade kontinuierlich: weiches Auslaufen statt Platten-Nähte", () => {
    expect(moonPathRowEndAt(0)).toBe(0);
    expect(moonPathRowEndAt(MOON_PATH_ROW_RISE_PHASE)).toBe(1);
    expect(moonPathRowEndAt(MOON_PATH_ROW_END_START)).toBe(1);
    expect(moonPathRowEndAt(MOON_PATH_ROW_END_STOP)).toBe(0);
    let prev = moonPathRowEndAt(0);
    for (let p = 0.01; p <= 1.0001; p += 0.01) {
      const v = moonPathRowEndAt(p);
      // Weiche Flanke: max. Steigung 1.5/(hi-lo) — je 0.01 Phase ≤ ~0.19.
      expect(Math.abs(v - prev)).toBeLessThan(0.19); // kontinuierlich, keine Kante
      prev = v;
    }
    expect(moonPathRowEndAt(0.4)).toBe(moonPathRowEndAt(0.4)); // deterministisch
  });

  it("Wellen-Band-Gain kontinuierlich: Boden 0.35 (sichtbar), weicher Anstieg auf 1", () => {
    expect(moonPathBandGainAt(0)).toBeCloseTo(MOON_PATH_BAND_GAIN_FLOOR, 12);
    expect(moonPathBandGainAt(2)).toBeCloseTo(1, 12);
    let prev = moonPathBandGainAt(0);
    for (let b = 0.02; b <= 2.0001; b += 0.02) {
      const v = moonPathBandGainAt(b);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-12);
      // Weiche Flanke: 0.65 · 1.5/(1.12-0.9) · 0.02 ≈ 0.089 max je 0.02.
      expect(Math.abs(v - Math.max(prev, 0))).toBeLessThan(0.09); // keine Stufe
      prev = v;
    }
    expect(moonPathBandGainAt(1)).toBe(moonPathBandGainAt(1)); // deterministisch
  });

  it("gebrochener Schimmer bleibt: rowFill behält harte Stufen (Schimmer, nie Fläche)", () => {
    expect(moonPathRowFillAt(3, MOON_PATH_ROW_FILL_FAR + 0.1)).toBe(1);
    expect(moonPathRowFillAt(3, MOON_PATH_ROW_FILL_FAR - 0.35)).toBe(0);
    // An der Glanzmitte (fillBase = 0.25): Zeilen-Hash 0.3 → voll, 0.2 → Stufe.
    expect(moonPathRowFillAt(0, 0.3)).toBe(1);
    expect(moonPathRowFillAt(0, 0.2)).toBe(0.55);
    expect(MOON_PATH_ROW_M).toBeGreaterThan(1);
    expect(MOON_PATH_ROW_M).toBeLessThan(4);
    expect(MOON_PATH_SHIMMER_GAIN).toBeLessThanOrEqual(0.5); // Streifen-Gain-Deckel bleibt
  });

  it("Zeilen-Füll-Übergänge weich gemischt: kontinuierlich über die Zeilengrenze", () => {
    // Mitte einer Zeile (Phase 0.5): reiner Füllgrad der Zeile (hash 0.1 → 0).
    expect(moonPathRowFillSoftAt(3, 0.5, 0.2, 0.1, 0.9)).toBeCloseTo(moonPathRowFillAt(3, 0.1), 12);
    // An der Grenze (Phase 1 − B/2): zur Nächsten (hash 0.9 → Füllgrad 1) hin
    // gemischt — zwischen beiden Füllgraden, kein Sprung.
    const blend = moonPathRowFillSoftAt(3, 1 - MOON_PATH_ROW_BLEND / 2, 0.2, 0.1, 0.9);
    expect(blend).toBeGreaterThan(moonPathRowFillAt(3, 0.1));
    expect(blend).toBeLessThan(moonPathRowFillAt(3, 0.9) + 1e-12);
    // Kontinuität über die Phase: kein Sprung > 0.15 je 0.01 Phase.
    let prev = moonPathRowFillSoftAt(3, 0, 0.2, 0.1, 0.9);
    for (let p = 0.01; p <= 1.0001; p += 0.01) {
      const v = moonPathRowFillSoftAt(3, p, 0.2, 0.1, 0.9);
      expect(Math.abs(v - prev)).toBeLessThan(0.15);
      prev = v;
    }
    expect(moonPathRowFillSoftAt(1, 0.4, 0.3, 0.6, 0.8)).toBe(moonPathRowFillSoftAt(1, 0.4, 0.3, 0.6, 0.8));
  });

  it("Tageszeit-Kopplung unverändert (Nacht 1, Dawn MOON_PATH_DAWN_KEEP)", () => {
    expect(moonPathIntensityAt(0)).toBe(1);
    expect(moonPathIntensityAt(1)).toBeCloseTo(MOON_PATH_DAWN_KEEP, 12);
  });

  it("Along-Basis bleibt: fern der Glanzmitte nur Reststärke (Spiegelung konvergiert)", () => {
    expect(MOON_PATH_ALONG_BASE).toBe(0.35);
  });
});

describe("render3d water ufer-mondpfad — Uferkante schmaler + Pilz-Spiegel (K3, #21906)", () => {
  it("Rim-Fenster schmaler + variabel: Ende 0.54±0.04, Vorband 0.58–0.68 ±Notch", () => {
    // Bandbreite (blend 0.5→Vorband-Ende): before 0.5→0.8, jetzt 0.5→~0.70
    // (±Notch) — −≥ 30 % Welt-Bandbreite, σ wächst durch die Notches.
    expect(RIM_LINE_BASE).toBe(0.54);
    expect(RIM_LINE_NOTCH).toBeLessThan(0.06);
    expect(RIM_WET_HI_BASE + RIM_WET_HI_NOTCH).toBeLessThan(0.75); // war 0.8
    for (let n = 0; n <= 1.0001; n += 0.25) {
      // Linie immer ab der Wasserlinie, nie über das Vorband hinaus.
      expect(shoreRimAt(0.5, n)).toBe(1);
      expect(shoreWetAt(0.5, n)).toBe(0);
      expect(shoreWetAt(RIM_WET_HI_BASE + RIM_WET_HI_NOTCH * n, n)).toBe(0);
      expect(shoreWetAt(RIM_WET_LO_BASE + RIM_WET_LO_NOTCH * n, n)).toBe(1);
    }
    // Notches ändern die Kante organisch (σ > 0 folgt in der Bildmessung).
    expect(shoreRimAt(RIM_LINE_BASE + RIM_LINE_NOTCH, 1)).toBe(0);
    expect(shoreRimAt(RIM_LINE_BASE + RIM_LINE_NOTCH - 0.01, 1)).toBe(1);
    expect(shoreWetAt(0.6, 0.5)).toBe(shoreWetAt(0.6, 0.5)); // deterministisch
  });

  it("mushroomMirrorAt: Spiegelpunkt an der Wasserebene gepinnt, Gauß-Falloff monoton", () => {
    // Kamera (60, 20, 80), Quelle (50, 70), Höhe 0.5 → t = 20/20.5, Spiegelpunkt
    // (50.2439, 70.2439) — dort Gewicht 1, deterministisch.
    const w0 = mushroomMirrorAt(60, 20, 80, 50.2439024, 70.2439024, 50, 70, 0.5);
    expect(w0).toBeGreaterThan(0.99);
    // Falloff: 1 m seitlich deutlich schwächer, 3 m ≈ 0, monoton, deterministisch.
    const w1 = mushroomMirrorAt(60, 20, 80, 51.2439024, 70.2439024, 50, 70, 0.5);
    const w3 = mushroomMirrorAt(60, 20, 80, 53.2439024, 70.2439024, 50, 70, 0.5);
    expect(w1).toBeLessThan(w0);
    expect(w3).toBeLessThan(w1);
    expect(w3).toBeLessThan(0.01);
    expect(mushroomMirrorAt(60, 20, 80, 50.2439024, 70.2439024, 50, 70, 0.5)).toBe(w0);
    // Kleine Höhen gekappt (Division durch ~0 vermieden).
    expect(mushroomMirrorAt(60, 20, 80, 50, 70, 50, 70, 0)).toBe(
      mushroomMirrorAt(60, 20, 80, 50, 70, 50, 70, 0.05),
    );
  });

  it("Pilz-Emissive-Farbe = PROP_PILZ_EMISSIVE (props.ts nur gelesen, kein Edit)", () => {
    expect(MUSHROOM_MIRROR_COLOR).toBe(PROP_PILZ_EMISSIVE);
    expect(MUSHROOM_MIRROR_MAX).toBe(8);
    expect(MUSHROOM_MIRROR_MIX).toBeLessThanOrEqual(0.6); // Tupfer, kein Flutlicht
  });
});

describe("render3d water ufer-mondpfad — Regressionen (deep ≈ 0.09-Zielband, Palette)", () => {
  it("Deep-Korridor [0.08, 0.115] bleibt (Konstanten unangetastet)", () => {
    const deep = palLum(WATER_LOOK_COLORS.deep);
    const water = palLum(WATER_LOOK_COLORS.water);
    const baseLum = water * DEEP_BASE_LUM;
    const deepLum = deep * DEEP_BAND_LIFT;
    const expected = baseLum * (1 - DEEP_MIX_GAIN) + deepLum * DEEP_MIX_GAIN;
    expect(expected).toBeGreaterThan(0.08);
    expect(expected).toBeLessThan(0.115);
  });

  it("Palette unverändert (night = 2 als Tiefe, candleWhite = 12 als Glanz)", () => {
    expect(WATER_LOOK_COLORS.deep).toBe(2);
    expect(WATER_LOOK_COLORS.glint).toBe(12);
  });
});
