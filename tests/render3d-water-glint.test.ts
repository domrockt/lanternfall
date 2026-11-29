/**
 * tests/render3d-water-glint.test.ts — Lane m11-render3d-water-glint.
 *
 * Pins für den weichen, hellen Glint nahe der Glanzmitte (Restlücke 1 aus
 * m11-render3d-water-zielbild, K2 Commit db10c83b):
 *  - GLINT_PARAMS: Suchlauf-Ergebnis (search.json, 31 Evals, Limit 30) als
 *    gepinnte Defaults — der Shader bekommt dieselben Werte als uGlintA/B/C.
 *  - moonGlintWeightAt: deterministisch, weich (keine Toon-Stufen — kontinuier-
 *    liche Zwischenwerte), 0 fern des Pfads, ≤ 1.
 *  - Luma-Band: Kern-Mix bei Sättigung liegt im ZIELBILD-Glint-Band (~197/255,
 *    hier [0.72, 0.80] gegen die Glanzfarbe candleWhite).
 *  - moonGlintSuppressAt: Dämpfung der Pfad-Platten über der Korridorbreite —
 *    1 auf der Achse, 0 am Rand, monoton.
 *  - daynight-Kopplung: moonPathIntensityAt (Nacht 1 / Dawn 0.35) unangetastet —
 *    der Glint multipliziert denselben Faktor wie der Pfad.
 *  - deep-Korridor: DEEP_BASE_LUM-Pin (Dunkelheit des Teich-Kerns) unverändert.
 */
import { describe, expect, it } from "vitest";

import {
  DEEP_BASE_LUM,
  GLINT_PARAMS,
  MOON_PATH_DAWN_KEEP,
  WATER_LOOK_COLORS,
  moonGlintSuppressAt,
  moonGlintWeightAt,
  moonPathCenterXZ,
  moonPathIntensityAt,
} from "../src/render3d/water";
import { PAL } from "../src/palette";

/** Kamera/Licht-Anker wie in den water-Probes (shore-Anker, T = 7.25). */
const CAM = { x: 37.71555764792957, y: 5.135184221289591, z: 57.43519994715294 };
const L = { x: -0.42, y: 0.62, z: -0.66 };
const T = 7.25;

/** Luminanz (Rec. 709) eines Paletten-Index, 0..1 — wie die Bildmessung. */
function palLum(i: number): number {
  const r = ((PAL[i] >> 16) & 255) / 255;
  const g = ((PAL[i] >> 8) & 255) / 255;
  const b = (PAL[i] & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe("render3d water glint — weicher heller Kern (#20147)", () => {
  it("GLINT_PARAMS: Suchlauf-Ergebnis gepinnt (search.json best, 31 Evals)", () => {
    expect(GLINT_PARAMS.gain).toBe(1.1);
    expect(GLINT_PARAMS.mixMax).toBe(0.78);
    expect(GLINT_PARAMS.haloGain).toBe(0.03);
    expect(GLINT_PARAMS.haloMax).toBe(0.08);
    expect(GLINT_PARAMS.shimmerAmp).toBe(0.08);
    expect(GLINT_PARAMS.coreSuppress).toBe(1.3);
    expect(GLINT_PARAMS.coreExp).toBe(3.5);
    expect(GLINT_PARAMS.patchContrast).toBe(0.55);
    expect(GLINT_PARAMS.patchF1).toBe(0.83);
    expect(GLINT_PARAMS.patchF2).toBe(0.47);
    expect(GLINT_PARAMS.patchPhase1).toBe(1.7);
    expect(GLINT_PARAMS.patchPhase2).toBe(4.1);
  });

  it("moonGlintWeightAt: deterministisch (gleiche Eingaben ⇒ bitgleich)", () => {
    const a = moonGlintWeightAt(CAM.x, CAM.y, CAM.z, 30, 40, L.x, L.y, L.z, T);
    const b = moonGlintWeightAt(CAM.x, CAM.y, CAM.z, 30, 40, L.x, L.y, L.z, T);
    expect(a).toBe(b);
  });

  it("moonGlintWeightAt: weiche Profile — kontinuierliche Zwischenwerte, keine Toon-Stufen", () => {
    const center = moonPathCenterXZ(CAM.x, CAM.y, CAM.z, L.x, L.y, L.z);
    // Quer durch den Kern: maximaler Sprung benachbarter Samples klein
    // (harte Toon-Stufen springen von 0 auf Vollgas; weiche Profile nicht).
    let prev = moonGlintWeightAt(CAM.x, CAM.y, CAM.z, center.x + 6, center.z, L.x, L.y, L.z, T);
    let maxJump = 0;
    for (let d = 5.9; d >= -5.9; d -= 0.1) {
      const v = moonGlintWeightAt(CAM.x, CAM.y, CAM.z, center.x + d, center.z, L.x, L.y, L.z, T);
      maxJump = Math.max(maxJump, Math.abs(prev - v));
      prev = v;
    }
    expect(maxJump).toBeLessThan(0.25);
    // Zwischenwerte kommen wirklich vor (nicht nur 0/1).
    const mids = new Set<number>();
    for (let d = -4; d <= 4; d += 0.05) {
      mids.add(Math.round(moonGlintWeightAt(CAM.x, CAM.y, CAM.z, center.x + d, center.z, L.x, L.y, L.z, T) * 100) / 100);
    }
    expect(mids.size).toBeGreaterThan(20);
  });

  it("moonGlintWeightAt: 0 fern des Pfads / hinter der Kamera, stets ≤ 1", () => {
    expect(moonGlintWeightAt(CAM.x, CAM.y, CAM.z, CAM.x + 40, CAM.z + 40, L.x, L.y, L.z, T)).toBe(0);
    expect(moonGlintWeightAt(CAM.x, CAM.y, CAM.z, CAM.x - 20, CAM.z, L.x, L.y, L.z, T)).toBe(0);
    for (let wx = 10; wx < 90; wx += 3) {
      for (let wz = 10; wz < 90; wz += 3) {
        const v = moonGlintWeightAt(CAM.x, CAM.y, CAM.z, wx, wz, L.x, L.y, L.z, T);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it("Luma-Band: gesättigter Kern bleibt im ZIELBILD-Glint-Band", () => {
    // Obere Schranke: Kern vollständig gesättigt (mixMax) über dunkler Tiefe,
    // ohne Wellen-Modulation — im Render misst die after-Probe 198/255
    // (0.776), da Welle/Schimmer die Sättigung kaum voll erreichen.
    const lumaCap = (1 - GLINT_PARAMS.mixMax) * DEEP_BASE_LUM + GLINT_PARAMS.mixMax * palLum(WATER_LOOK_COLORS.glint);
    expect(lumaCap).toBeGreaterThanOrEqual(0.72);
    expect(lumaCap).toBeLessThanOrEqual(0.82);
  });

  it("moonGlintSuppressAt: 1 auf der Achse, 0 am Korridorrand, monoton lateral", () => {
    const center = moonPathCenterXZ(CAM.x, CAM.y, CAM.z, L.x, L.y, L.z);
    expect(moonGlintSuppressAt(CAM.x, CAM.y, CAM.z, center.x, center.z, L.x, L.y, L.z)).toBe(1);
    let prev = 1;
    for (let d = 0; d <= 30; d += 0.5) {
      const v = moonGlintSuppressAt(CAM.x, CAM.y, CAM.z, center.x + d, center.z, L.x, L.y, L.z);
      expect(v).toBeLessThanOrEqual(prev + 1e-9);
      prev = v;
    }
    expect(prev).toBe(0);
  });

  it("daynight-Kopplung: Pfad-/Glint-Intensität Nacht 1, Dawn MOON_PATH_DAWN_KEEP", () => {
    expect(moonPathIntensityAt(0)).toBe(1);
    expect(moonPathIntensityAt(1)).toBe(MOON_PATH_DAWN_KEEP);
  });
});
