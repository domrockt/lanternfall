/**
 * tests/m11-ufer-wasserseite-r2.test.ts — Lane m11-render3d-ufer-wasserseite-r2.
 *
 * Vertrag (Briefing K3): die Uferkontur ist eine 1–2-px-Kontur mit RUHIGEM
 * Helligkeitsverlauf statt eines Plateaus.
 *  - Peak-Luma-Exzess gegen die Wasserfläche ≤ 1 Helligkeitsstufe
 *    (1 Stufe = fogBlue→fog der Paletten-Wasserrampe, src/palette.ts).
 *  - Amplitude fällt stetig + monoton von der Landkante (edgeDist = 0) auf 0
 *    bei RIM_FADE_M; kein Plateau (keine flache Oberkante), kein harter Sprung.
 *  - 50-%-Breite der Kontur ≤ 2 px bei 640×360 UND 1280×720.
 *  - Der alte Rim-Vertrag (Gate edgeDist ≤ 0,017, RIM_MIX 0,85 als Obergrenze,
 *    wet-Band-Formel, Wasserfarbe/Mondpfad) bleibt bestehen — diese Lane ändert
 *    nur die AMPLITUDE als Funktion der Uferdistanz.
 *
 * Vorher-Stand (fb089b095 / HEAD vor dem Fix) ist rot: `shoreRimMixAt`,
 * `RIM_FADE_M`, `RIM_PEAK_MIX` und der Fade-Term im Shader existieren nicht.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

declare const __dirname: string;

import { PAL } from "../src/palette";
import {
  RIM_FADE_M,
  RIM_MIX,
  RIM_PEAK_MIX,
  RIM_WET_MIX,
  WATER_BASE_LUM,
  DEEP_BASE_LUM,
  depthAt,
  shoreRimMixAt,
} from "../src/render3d/water";

const SRC = readFileSync(resolve(__dirname, "../src/render3d/water.ts"), "utf8");

/** Relative Luma einer Palettenfarbe (Rec. 709, 0..1 — wie die Probe). */
const luma = (idx: number): number => {
  const c = PAL[idx];
  return (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255;
};

/** Wasser-/Neutralrampe: fogBlue (6) → fog (7) = kleinste sichtbare Stufe. */
const LUMA_STEP = luma(7) - luma(6);
const WATER_LUM = luma(6);
const FOAM_LUM = luma(9); // paleMist = uFoamCol

/** Projektionsmaßstab der belegten S-/N-Viewpoints (Vorlane: 0,0066 m/px @960). */
const M_PER_PX_640 = 0.0099;
const M_PER_PX_1280 = 0.00495;

describe("Uferkontur — Amplitude ≤ 1 Helligkeitsstufe (kein helles Band)", () => {
  it("Peak-Mix × (paleMist − fogBlue) ist höchstens eine Palettenstufe", () => {
    expect(LUMA_STEP).toBeCloseTo(0.0806, 3);
    const peakExcess = RIM_PEAK_MIX * (FOAM_LUM - WATER_LUM);
    expect(peakExcess).toBeGreaterThan(0);
    expect(peakExcess).toBeLessThanOrEqual(LUMA_STEP);
  });

  it("Vorher-Gain 0,85 lag bei ~4,7 Stufen — der Fix ist eine echte Absenkung", () => {
    // Beleg: Ist-Peak 0,677 gegen Wasserbase 0,296 = 0,381 Luma ≈ 4,7 Stufen.
    const oldExcess = RIM_MIX * (FOAM_LUM - WATER_LUM);
    expect(oldExcess / LUMA_STEP).toBeGreaterThan(3);
    expect(RIM_PEAK_MIX).toBeLessThan(RIM_MIX * 0.35);
  });

  it("Wasserfarbe bleibt unangetastet (kein Lookwechsel)", () => {
    expect(WATER_BASE_LUM).toBe(0.78);
    expect(DEEP_BASE_LUM).toBe(0.42);
    expect(depthAt(0)).toBe(0);
    expect(depthAt(-2)).toBe(1);
  });

  it("RIM_MIX bleibt als Obergrenze gepinnt, wet-Gain unverändert", () => {
    expect(RIM_MIX).toBe(0.85);
    expect(RIM_WET_MIX).toBe(0.25);
  });
});

describe("Uferkontur — stetiger Verlauf statt Plateau", () => {
  it("Peak liegt an der Landkante, an Land und ab RIM_FADE_M ist die Kontur 0", () => {
    expect(shoreRimMixAt(0, true)).toBeCloseTo(RIM_PEAK_MIX, 12);
    expect(shoreRimMixAt(0.0, false)).toBe(0);
    expect(shoreRimMixAt(RIM_FADE_M, true)).toBe(0);
    expect(shoreRimMixAt(RIM_FADE_M * 2, true)).toBe(0);
    expect(shoreRimMixAt(-0.01, true)).toBeCloseTo(RIM_PEAK_MIX, 12); // Kante geclampt
  });

  it("monoton fallend, kein flaches Oberplateau", () => {
    const n = 32;
    let prev = Infinity;
    for (let i = 0; i <= n; i++) {
      const v = shoreRimMixAt((i / n) * RIM_FADE_M, true);
      expect(v).toBeLessThanOrEqual(prev + 1e-12);
      prev = v;
    }
    const quarter = shoreRimMixAt(RIM_FADE_M * 0.25, true);
    const half = shoreRimMixAt(RIM_FADE_M * 0.5, true);
    const threeQuarter = shoreRimMixAt(RIM_FADE_M * 0.75, true);
    // Strikt fallend — ein Plateau hätte hier gleiche Werte.
    expect(quarter).toBeGreaterThan(half);
    expect(half).toBeGreaterThan(threeQuarter);
    // Kein flaches Dach: nach 1/4 der Fade-Länge ist < 95 % des Peaks.
    expect(quarter).toBeLessThan(RIM_PEAK_MIX * 0.95);
  });

  it("stetig: kein Nachbar-Sprung über einer Helligkeitsstufe im Verlauf", () => {
    const n = 64;
    let maxJump = 0;
    let prev = shoreRimMixAt(0, true);
    for (let i = 1; i <= n; i++) {
      const v = shoreRimMixAt((i / n) * RIM_FADE_M, true);
      maxJump = Math.max(maxJump, Math.abs(v - prev));
      prev = v;
    }
    // Sprünge im Mix sind << 1 Palettenstufe (0,0806) — kein 0,38-Sprung mehr.
    expect(maxJump * (FOAM_LUM - WATER_LUM)).toBeLessThan(LUMA_STEP / 3);
  });

  it("Konturbreite (50 % Hub) ist bei 640 und 1280 höchstens 2 px", () => {
    // smoothstep: 50 % des Peaks liegen bei t = 0,5 ⇒ halbe Fade-Länge.
    const halfWidthM = RIM_FADE_M / 2;
    expect(halfWidthM / M_PER_PX_640).toBeLessThanOrEqual(2);
    expect(halfWidthM / M_PER_PX_1280).toBeLessThanOrEqual(2);
    // Und die volle Fade-Länge bleibt eine 1–2-px-Kontur (640) bzw. ≤ 3,3 px (1280).
    expect(RIM_FADE_M / M_PER_PX_640).toBeGreaterThanOrEqual(1);
    expect(RIM_FADE_M / M_PER_PX_640).toBeLessThanOrEqual(2);
  });
});

describe("Uferkontur — Shader spiegelt die Rechenfunktion", () => {
  it("Fade-Term + Peak-Mix stehen im Shader, Gate und Mix-Zeile bleiben", () => {
    expect(SRC).toContain("float rimT = clamp(1.0 - edgeDist / ${RIM_FADE_M.toFixed(3)}, 0.0, 1.0);");
    expect(SRC).toContain("rim *= rimT * rimT * (3.0 - 2.0 * rimT)");
    // Alter Vertrag der Rim-Breiten-Lane: binäres Gate + RIM_MIX-Zeile unverändert.
    expect(SRC).toContain("float rim = myWater > 0.5 && edgeDist <= 0.017 ? 1.0 : 0.0;");
    expect(SRC).toContain("col = mix(col, uFoamCol, rim * ${RIM_MIX.toFixed(2)});");
    expect(SRC).toContain("float wet = blend >= wetLo && blend < wetHi ? 1.0 : 0.0;");
    // Nur die Gate-Zeile trägt den Literalwert 0,017.
    expect(SRC.split("0.017").length - 1).toBe(1);
  });

  it("Shaderseitiger Peak = RIM_PEAK_MIX (0,17 = 0,85 · 0,2000)", () => {
    const factor = RIM_PEAK_MIX / RIM_MIX;
    expect(factor).toBeCloseTo(0.2, 12);
    // Der Shader wird aus den Konstanten gebaut (kein zweiter Literalwert).
    const expectedLine =
      'rim *= rimT * rimT * (3.0 - 2.0 * rimT) * ${(RIM_PEAK_MIX / RIM_MIX).toFixed(4)};';
    expect(SRC).toContain(expectedLine);
  });

  it("keine zweite 0,017-Kante und kein Plateau-Gain 0,85 mehr am Rim", () => {
    expect(SRC).not.toContain("rim * 0.85");
    expect(SRC).not.toContain("edgeDist <= (0.02");
  });
});
