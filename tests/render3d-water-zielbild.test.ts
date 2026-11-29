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
  MOON_PATH_ALONG_BASE,
  MOON_PATH_DAWN_KEEP,
  MOON_PATH_FADE_M,
  MOON_PATH_ROW_FILL_CENTER,
  MOON_PATH_ROW_FILL_FAR,
  MOON_PATH_ROW_M,
  RIM_BLEND_THRESHOLD,
  RIM_MIX,
  RIM_WET_MIX,
  WATER_BASE_LUM,
  WATER_LOOK_COLORS,
  deepMixAt,
  depthAt,
  moonPathCenterXZ,
  moonPathIntensityAt,
  moonPathRowFillAt,
  moonPathWeightAt,
  rimThreshold,
  shoreRimAt,
  shoreWetAt,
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

describe("render3d water zielbild — helle Uferkante (K3/K5, #19392)", () => {
  it("rimThreshold: Wasserlinie der geglätteten Maske (waterBlend 0.5) — gepinnt", () => {
    // worldgen/water.ts: waterBlend 0 = trocken, 1 = tief, 0.5 exakt am Ufer.
    // Die 0.5-Linie folgt lückenlos dem organischen Teichverlauf (keine
    // Punktkette — art-director Muss 2).
    expect(rimThreshold()).toBe(0.5);
    expect(RIM_BLEND_THRESHOLD).toBe(0.5);
  });

  it("shoreRimAt: hart 1 ab der Wasserlinie, 0 davor; Vorband eine schwache Stufe", () => {
    // K3 Folgelane m11-render3d-water-ufer-mondpfad: Band SCHMALER + NOTCHES
    // (art-director: breit/flächig) — Fensterende 0.54 ± 0.04·Notch, Vorband
    // eine Stufe 0.58–0.68 (±Notch).
    expect(shoreRimAt(1)).toBe(0); // tiefes Wasser: KEIN Saal (Linie, kein Band)
    expect(shoreRimAt(0.5)).toBe(1); // exakt Wasserlinie (>=)
    expect(shoreRimAt(0.53, 0)).toBe(1);
    expect(shoreRimAt(0.55, 0)).toBe(0); // hart, kein Gradient-Saum
    expect(shoreRimAt(0.57, 1)).toBe(1); // Notch macht die Kante variabel
    expect(shoreRimAt(0)).toBe(0); // trocken
    expect(shoreRimAt(0.3)).toBe(shoreRimAt(0.3));
    // Feuchtes Vorband: eine schwache Stufe (schmaler als die 2-Stufen-Kette).
    expect(shoreWetAt(0.59, 0)).toBe(1);
    expect(shoreWetAt(0.55, 0)).toBe(0);
    expect(shoreWetAt(0.69, 0)).toBe(0);
    expect(shoreWetAt(0.5)).toBe(0);
    expect(RIM_WET_MIX).toBeLessThan(RIM_MIX);
  });

  it("Uferhelligkeit: erwarteter Saal-Output im ZIELBILD-Rim-Korridor [0.5, 0.72] meanLum", () => {
    // ZIELBILD-Rim (Threshold-Sweep): Rim-Luminanz 0.55–0.7. Erwarteter Output
    // an der Wasserlinie (band ≈ 1, Tiefe ≈ 0):
    // col = mix(Grund-Term, paleMist, RIM_MIX) — Luminanz-Rechnung wie oben.
    const foam = palLum(WATER_LOOK_COLORS.foam); // paleMist
    const water = palLum(WATER_LOOK_COLORS.water);
    const baseLum = water * WATER_BASE_LUM; // depth ≈ 0 am Ufer
    const rimLum = baseLum * (1 - RIM_MIX) + foam * RIM_MIX;
    expect(rimLum).toBeGreaterThan(0.5);
    expect(rimLum).toBeLessThan(0.72);
    // Und deutlich heller als die Tiefe (Kontrast Uferkante ↔ Teich, ZIELBILD):
    const deepLum =
      (water * DEEP_BASE_LUM) * (1 - DEEP_MIX_GAIN) +
      palLum(WATER_LOOK_COLORS.deep) * DEEP_BAND_LIFT * DEEP_MIX_GAIN;
    expect(rimLum - deepLum).toBeGreaterThan(0.3);
  });
});

describe("render3d water zielbild — Spiegelung/Mondpfad-Kopplung (K4, #19393)", () => {
  /** Nacht-Mond von lights.ts (flacher NW-Mond, moonDirOf im Probe). */
  const L = { x: -0.8, y: 0.3, z: -0.52 };
  /** Probe-Kamera wie im Shot (Ufer-Blick W/NW). */
  const CAM = { x: 60, y: 20, z: 80 };

  it("Pin 1 — deterministische Glanzmitte: Spiegelung der Licht-Richtung an der Wasserebene", () => {
    // s = camY / L.y = 20/0.3 → Mitte (6.6̄, 45.3̄) — gepinnte Zahlen.
    const c1 = moonPathCenterXZ(CAM.x, CAM.y, CAM.z, L.x, L.y, L.z);
    expect(c1.x).toBeCloseTo(6.6667, 3);
    expect(c1.z).toBeCloseTo(45.3333, 3);
    // Rein funktional: gleiche Eingaben ⇒ bitgleich gleiche Mitte.
    const c2 = moonPathCenterXZ(CAM.x, CAM.y, CAM.z, L.x, L.y, L.z);
    expect(c2.x).toBe(c1.x);
    expect(c2.z).toBe(c1.z);
  });

  it("Pin 2 — Pfad-Profil konvergiert zur Glanzmitte (kein grauer Keil): Along-Basis gepinnt", () => {
    const center = moonPathCenterXZ(CAM.x, CAM.y, CAM.z, L.x, L.y, L.z);
    const azLen = Math.hypot(L.x, L.z);
    const azx = L.x / azLen;
    const azz = L.z / azLen;
    // Auf der Achse: fern der Glanzmitte (dc >> 1) bleibt nur MOON_PATH_ALONG_BASE,
    // an der Glanzmitte der volle Boost (1.0) — Verhältnis = Along-Basis.
    const tC = (CAM.y / Math.max(L.y, 0.05)) * azLen;
    const sig = Math.max(tC * 0.45, 2.0);
    const FAR = 120; // pAlong weit jenseits der Glanzmitte (tC ≈ 63.6)
    const far = { x: CAM.x + azx * FAR, z: CAM.z + azz * FAR };
    const wCenter = moonPathWeightAt(CAM.x, CAM.y, CAM.z, center.x, center.z, L.x, L.y, L.z);
    const wFar = moonPathWeightAt(CAM.x, CAM.y, CAM.z, far.x, far.z, L.x, L.y, L.z);
    // distFade-Ratio rückgerechnet (pDist ≈ pAlong auf der Achse):
    const ratio = (wFar / wCenter) * Math.exp((FAR - tC) / MOON_PATH_FADE_M);
    const dc = (FAR - tC) / sig;
    const expected = MOON_PATH_ALONG_BASE + (1 - MOON_PATH_ALONG_BASE) * Math.exp(-dc * dc);
    expect(ratio).toBeCloseTo(expected, 2);
    // Laterale Stufen weiterhin monoton nicht-steigend (Toon-Stufen erhalten).
    const perp = { x: -azz, z: azx };
    let prev = wCenter;
    for (let k = 1; k <= 6; k++) {
      const w = moonPathWeightAt(
        CAM.x, CAM.y, CAM.z,
        center.x + perp.x * k * 2, center.z + perp.z * k * 2,
        L.x, L.y, L.z,
      );
      expect(w).toBeLessThanOrEqual(prev + 1e-12);
      prev = w;
    }
    // Deterministisch: gleiche Eingaben ⇒ bitgleich.
    expect(moonPathWeightAt(CAM.x, CAM.y, CAM.z, center.x, center.z, L.x, L.y, L.z)).toBe(wCenter);
  });

  it("Pin 3 — Tageszeit-Kopplung: nachts dominant (1), Dawn auf MOON_PATH_DAWN_KEEP abgeschwächt", () => {
    expect(moonPathIntensityAt(0)).toBe(1); // Nacht bitgleich voll
    expect(moonPathIntensityAt(1)).toBeCloseTo(MOON_PATH_DAWN_KEEP, 12);
    expect(moonPathIntensityAt(0.5)).toBeCloseTo(1 + (MOON_PATH_DAWN_KEEP - 1) * 0.5, 12);
    // Rein funktional.
    expect(moonPathIntensityAt(0.3)).toBe(moonPathIntensityAt(0.3));
  });

  it("Pin 4 — Uferhelligkeit unter Spiegelung: der Saal bleibt Korridor [0.5, 0.72]", () => {
    // rimFree = 1 − rim·0.8 dämpft den Pfad über dem Saal; der Saal-Output
    // (K3-Pin) darf durch die Spiegelung nicht aus dem Korridor kippen: der
    // Pfad-Mix ist auf MOON_PATH_MIX_MAX begrenzt und rimFree kappelt den Rest.
    const foam = palLum(WATER_LOOK_COLORS.foam);
    const water = palLum(WATER_LOOK_COLORS.water);
    const baseLum = water * WATER_BASE_LUM;
    const rimLum = baseLum * (1 - RIM_MIX) + foam * RIM_MIX;
    // Pfad-Anteil am Saal: path ≤ 1, Intensität 1, rimFree 0.2, MIX-Mix 0.55,
    // toonBand ≤ 1 → maximaler Zusatz mix(rim, candleWhite, 0.55·0.2).
    const glint = palLum(WATER_LOOK_COLORS.glint);
    const rimMax = rimLum * (1 - 0.55 * 0.2) + glint * (0.55 * 0.2);
    expect(rimMax).toBeLessThan(0.72);
    expect(rimLum).toBeGreaterThan(0.5);
  });

  it("Pin 5 — gebrochene Schimmerstreifen: 3 harte Stufen, mehr Füllung an der Glanzmitte, deterministisch", () => {
    // Fern der Glanzmitte: fillBase = MOON_PATH_ROW_FILL_FAR → Zeilen-Hash
    // darüber = voll, darunter = aus.
    expect(moonPathRowFillAt(3, MOON_PATH_ROW_FILL_FAR + 0.1)).toBe(1);
    expect(moonPathRowFillAt(3, MOON_PATH_ROW_FILL_FAR - 0.35)).toBe(0);
    // Mittlere Stufe (0.55) zwischen fillBase und fillBase/2 (fern fillBase ≈ 0.52).
    expect(moonPathRowFillAt(3, MOON_PATH_ROW_FILL_FAR * 0.75)).toBe(0.55);
    // An der Glanzmitte (dc = 0): fillBase = MOON_PATH_ROW_FILL_CENTER —
    // mehr Zeilen beleuchtet (Spiegelung konzentriert sich zur Mitte).
    expect(moonPathRowFillAt(0, MOON_PATH_ROW_FILL_CENTER + 0.1)).toBe(1);
    expect(moonPathRowFillAt(0, MOON_PATH_ROW_FILL_CENTER - 0.2)).toBe(0);
    // Rein funktional.
    expect(moonPathRowFillAt(1.2, 0.4)).toBe(moonPathRowFillAt(1.2, 0.4));
    // Zeilenhöhe gepinnt (Muss 1: Bänder, keine Keil-Fläche).
    expect(MOON_PATH_ROW_M).toBeGreaterThan(1);
    expect(MOON_PATH_ROW_M).toBeLessThan(4);
  });
});
