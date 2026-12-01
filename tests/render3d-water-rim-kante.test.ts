/**
 * tests/render3d-water-rim-kante.test.ts — Lane m11-render3d-water-rim-kante.
 *
 * Vertrag (Briefing K3):
 *  - Wasser-RIM-Band ist eine KONSTANTE 1–3-px-Linie: `edgeDist <= 0.017`
 *    (vorher `0.02 + 0.03·macro` ⇒ S-Ufer 7 px). Kein Notch-Term mehr.
 *  - RIM_MIX / RIM_LINE_* / RIM_WET_* unverändert gepinnt.
 *  - Mondpfad-Gate unverändert (Konstanten + Semantik von moonPathWeightAt).
 *  - Wasser-Rampe außerhalb des Saums unverändert: depthAt/deepMixAt/
 *    waterBaseLumAt-Werte + die unveränderten Shader-Terme (foamBand, wet,
 *    Tiefen-Rampe) sind als Quelle gepinnt; nur die rim-Zeile trägt 0.017.
 *
 * Die gerenderte Breite (S 7 → 3 px, N 2, mp 1, W/rng ohne messbare Kontur)
 * belegt die Probe scripts/m11-water-rim-kante-probe.mjs
 * (~/games/.evidence/m11-render3d-water-rim-kante/{vorher,nachher}-rim-kante.json).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

declare const __dirname: string;

import {
  DEEP_BASE_LUM,
  MOON_PATH_DAWN_KEEP,
  MOON_PATH_MIX,
  MOON_PATH_MIX_MAX,
  MOON_PATH_WIDTH_NEAR_M,
  MOON_PATH_WIDTH_TAPER_M,
  RIM_LINE_BASE,
  RIM_LINE_NOTCH,
  RIM_MIX,
  RIM_WET_HI_BASE,
  RIM_WET_HI_NOTCH,
  RIM_WET_LO_BASE,
  RIM_WET_LO_NOTCH,
  RIM_WET_MIX,
  WATER_BASE_LUM,
  WATER_RIPPLE_LIFT_M,
  WATER_RIPPLE_M,
  deepMixAt,
  depthAt,
  moonPathWeightAt,
  waterBaseLumAt,
} from "../src/render3d/water";

const SRC = readFileSync(resolve(__dirname, "../src/render3d/water.ts"), "utf8");

/** RIM-Band in Metern (Shader-Konstante dieser Lane). */
const RIM_BAND_M = 0.017;
/** Projektionsmaßstab des belegten S-/N-Viewpoints (Briefing: 0,0066 m/px). */
const M_PER_PX = 0.0066;

describe("Render3D Wasser-RIM-Kante — Hebel (K2)", () => {
  it("rim-Gate ist konstant 0.017 m (kein macro-Notch mehr)", () => {
    expect(SRC).toContain("float rim = myWater > 0.5 && edgeDist <= 0.017 ? 1.0 : 0.0;");
    // Der alte, S-verbreiternde Notch-Term existiert nirgends mehr.
    expect(SRC).not.toContain("0.03 * macro");
    expect(SRC).not.toContain("edgeDist <= (0.02");
  });

  it("Band liegt in der 1–3-px-Latte (0,017 m / 0,0066 m/px ≈ 2,6 px)", () => {
    const px = RIM_BAND_M / M_PER_PX;
    expect(px).toBeGreaterThanOrEqual(2);
    expect(px).toBeLessThanOrEqual(3);
  });

  it("RIM_MIX / RIM_LINE_* / RIM_WET_* unverändert (Pins)", () => {
    expect(RIM_MIX).toBe(0.85);
    expect(RIM_LINE_BASE).toBe(0.54);
    expect(RIM_LINE_NOTCH).toBe(0.04);
    expect(RIM_WET_LO_BASE).toBe(0.58);
    expect(RIM_WET_LO_NOTCH).toBe(0.02);
    expect(RIM_WET_HI_BASE).toBe(0.68);
    expect(RIM_WET_HI_NOTCH).toBe(0.04);
    expect(RIM_WET_MIX).toBe(0.25);
    // RIM-Linie wird weiter mit RIM_MIX gemischt (kein Alpha-/Farbwechsel).
    expect(SRC).toContain("col = mix(col, uFoamCol, rim * ${RIM_MIX.toFixed(2)});");
  });

  it("Ripple-Lift unangetastet (nicht nötig für den Korridor)", () => {
    expect(WATER_RIPPLE_LIFT_M).toBe(0.02);
    expect(WATER_RIPPLE_M).toBe(0.055);
  });
});

describe("Render3D Wasser-RIM-Kante — unverändert außerhalb des Saums", () => {
  it("Schaum-Kante und feuchtes Vorband tragen ihre alten Formeln", () => {
    expect(SRC).toContain("float foamBand = step(edgeDist, 0.25 + 0.15 * macro);");
    expect(SRC).toContain("float wet = blend >= wetLo && blend < wetHi ? 1.0 : 0.0;");
    expect(SRC).toContain("col = mix(col, uFoamCol, wet * ${RIM_WET_MIX.toFixed(2)});");
  });

  it("Tiefen-Rampe bitgleich (Kanten + dokumentierte Werte)", () => {
    expect(depthAt(0)).toBe(0); // an Land
    expect(depthAt(-2)).toBe(1); // ab DEEP_SCALE_M voll
    expect(depthAt(-0.5)).toBeCloseTo(0.4375, 12); // konkav, K2 ufer-saum
    expect(deepMixAt(0)).toBe(0);
    expect(deepMixAt(1)).toBeCloseTo(0.92, 12);
    expect(waterBaseLumAt(0)).toBe(WATER_BASE_LUM);
    expect(waterBaseLumAt(1)).toBe(DEEP_BASE_LUM);
    // 0,10 m vor der Linie (außerhalb des 0,017-m-Bandes) unverändert flach.
    expect(waterBaseLumAt(depthAt(-0.1))).toBeCloseTo(0.78 - 0.36 * 0.0975, 12);
  });

  it("nur die rim-Zeile nutzt die 0,017 — kein zweiter 0.017-Vergleich", () => {
    expect(SRC.split("0.017").length - 1).toBe(1);
  });
});

describe("Render3D Wasser-RIM-Kante — Mondpfad-Gate unverändert", () => {
  it("Mondpfad-Konstanten gepinnt", () => {
    expect(MOON_PATH_WIDTH_NEAR_M).toBe(1.6);
    expect(MOON_PATH_WIDTH_TAPER_M).toBe(-0.028);
    expect(MOON_PATH_MIX).toBe(0.5);
    expect(MOON_PATH_MIX_MAX).toBe(0.55);
    expect(MOON_PATH_DAWN_KEEP).toBe(0.35);
  });

  it("Spiegelmitte liegt auf dem Licht-Azimut, lateral fällt der Pfad ab", () => {
    const cam = { x: 60, y: 20, z: 80 };
    const light = { x: 0.3, y: 0.5, z: 0.8124 }; // normalisiert in der Probe
    const wz = cam.z + 2; // 2 m vor der Kamera entlang +z
    const onAxis = moonPathWeightAt(cam.x, cam.y, cam.z, cam.x, wz, light.x, light.y, light.z);
    const offAxis = moonPathWeightAt(cam.x, cam.y, cam.z, cam.x + 40, wz, light.x, light.y, light.z);
    const farAway = moonPathWeightAt(cam.x, cam.y, cam.z, cam.x, cam.z + 400, light.x, light.y, light.z);
    expect(onAxis).toBeGreaterThan(0);
    expect(offAxis).toBeLessThan(onAxis);
    expect(farAway).toBeLessThan(1e-6); // exp-Dämpfung mit Entfernung
  });

  it("Shader-Gate des Mondpfads unverändert (Kamera-Spiegelung + (1−foam))", () => {
    expect(SRC).toContain("float tC = (uCamPos.y / max(uLightDir.y, 0.05)) * length(vec2(uLightDir.x, uLightDir.z));");
    expect(SRC).toContain("latQ = smoothstep(");
  });
});
