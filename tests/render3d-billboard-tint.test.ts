/**
 * Tests Lane m11-render3d-billboard-punktlicht-tint (K3).
 *
 * Verträge:
 * - BILLBOARD_FRAG deklariert die WISP-/Pilz-Pool-Uniforms (referenzgeteilt
 *   mit lights.ts, kein zweiter Licht-Modellpfad) und wendet den türkis Tint
 *   NUR innerhalb der Radien an (GUARD: außerhalb bytegleich — Branch).
 * - Reine Spiegel-Funktionen: Falloff = WISP_GLSL, Tint-Anwendung neutral bei
 *   wf ≤ 0 (===), Dunkel-Kompensation ∝ (1 − Luma).
 * - Bestehende Pins (compile/licht/kanten) bleiben unverändert grün.
 */
import { describe, expect, it } from "vitest";
import {
  BILLBOARD_FRAG,
  BILLBOARD_WISP_DARK_ADD,
  applyBillboardWispTint,
  billboardWispDarkBoost,
  billboardWispLightTerm,
  smoothstep01,
} from "../src/render3d/billboards";
// lights.ts SSOT nur gelesen (Pins folgen der Quelle automatisch):
import {
  PILZ_LIGHT_COUNT,
  WISP_LIGHT_ADD,
  WISP_LIGHT_COUNT,
  WISP_LIGHT_GAIN,
  WISP_LIGHT_RADIUS,
  WISP_LIGHT_TINT,
} from "../src/render3d/lights";

describe("render3d-billboard-tint (K3): Shader-Verträge", () => {
  it("deklariert die Pool-Uniforms genau einmal (Referenzsharing, kein Doppel-Patch)", () => {
    for (const name of ["uWispLights", "uWispRadius", "uPilzLights", "uPilzRadius"]) {
      const matches = BILLBOARD_FRAG.match(new RegExp(`uniform\\s+\\w+\\s+${name}\\s*\\[?\\d*\\]?\\s*;`, "g")) ?? [];
      expect(matches.length, name).toBe(1);
    }
  });

  it("zählt WISP_LIGHT_COUNT / PILZ_LIGHT_COUNT Lichter im Shader (SSOT lights.ts)", () => {
    expect(BILLBOARD_FRAG).toContain(`uWispLights[${WISP_LIGHT_COUNT}]`);
    expect(BILLBOARD_FRAG).toContain(`uPilzLights[${PILZ_LIGHT_COUNT}]`);
  });

  it("GUARD: Tint-Branch nur innerhalb der Radien — außerhalb Originale-Pfad", () => {
    expect(BILLBOARD_FRAG).toContain("if (lfWf > 0.0 || lfPzF > 0.0) {");
  });

  it("Falloff = WISP_GLSL-Spiegel (smoothstep 0..uWispRadius), Pilz = q*q", () => {
    expect(BILLBOARD_FRAG).toContain(
      "(1.0 - smoothstep(0.0, uWispRadius, length(vWorld - uWispLights[0].xyz)))",
    );
    expect(BILLBOARD_FRAG).toContain("max(0.0, 1.0 - length(vWorld - uPilzLights[0].xyz) / uPilzRadius)");
  });

  it("Stärke = Terrain-SSOT (GAIN/ADD/TINT aus lights.ts, keine Kopie im Source)", () => {
    expect(BILLBOARD_FRAG).toContain(`(1.0 + ${WISP_LIGHT_GAIN.toFixed(2)} * lfWf)`);
    expect(BILLBOARD_FRAG).toContain(
      `(${WISP_LIGHT_ADD.toFixed(2)} + ${BILLBOARD_WISP_DARK_ADD.toFixed(2)} * (1.0 - clamp(lfLuma, 0.0, 1.0)))`,
    );
    expect(BILLBOARD_FRAG).toContain(WISP_LIGHT_TINT.map((v) => v.toFixed(2)).join(", "));
  });

  it("Dunkel-Pixel-Kompensation gepinnt (0.30) + Pilz-Luma-Gegenkoppelung 1.6", () => {
    expect(BILLBOARD_WISP_DARK_ADD).toBe(0.3);
    expect(BILLBOARD_FRAG).toContain("clamp(lfLuma * 1.6, 0.0, 1.0)");
  });

  it("GLSL-Smoke: genau ein main, Klammern balanciert (compile-Vertrag erhalten)", () => {
    expect((BILLBOARD_FRAG.match(/void main\(\)/g) ?? []).length).toBe(1);
    expect((BILLBOARD_FRAG.match(/{/g) ?? []).length).toBe((BILLBOARD_FRAG.match(/}/g) ?? []).length);
  });
});

describe("render3d-billboard-tint (K3): reine Spiegel-Funktionen", () => {
  it("smoothstep01: 0 an edge0, 1 an edge1, glatt dazwischen", () => {
    expect(smoothstep01(0, 3.5, 0)).toBe(0);
    expect(smoothstep01(0, 3.5, 3.5)).toBe(1);
    expect(smoothstep01(0, 3.5, 1.75)).toBeCloseTo(0.5);
    expect(smoothstep01(0, 3.5, 10)).toBe(1); // geklemmt
  });

  it("Falloff: volle Intensität im Zentrum, 0 am/über dem Radius (GUARD)", () => {
    expect(billboardWispLightTerm(0, 1)).toBe(1);
    expect(billboardWispLightTerm(WISP_LIGHT_RADIUS, 1)).toBe(0);
    expect(billboardWispLightTerm(WISP_LIGHT_RADIUS + 0.1, 1)).toBe(0);
    expect(billboardWispLightTerm(1, 0.5)).toBeCloseTo(0.5 * (1 - smoothstep01(0, WISP_LIGHT_RADIUS, 1)));
  });

  it("GUARD bitgleich: Tint-Anwendung bei wf ≤ 0 gibt die Eingabe unverändert zurück", () => {
    const col: [number, number, number] = [0.21, 0.13, 0.09];
    expect(applyBillboardWispTint(col, 0)).toEqual(col);
    expect(applyBillboardWispTint(col, -0.5)).toEqual(col);
  });

  it("Tint im Radius: türkis-Verschiebung (Grün−Rot steigt), dunkler Pixel stärker", () => {
    const dark: [number, number, number] = [0.05, 0.05, 0.05];
    const bright: [number, number, number] = [0.9, 0.9, 0.9];
    const darkT = applyBillboardWispTint(dark, 1);
    const brightT = applyBillboardWispTint(bright, 1);
    // türkis = G−R-Verschiebung positiv
    expect(darkT[1] - darkT[0]).toBeGreaterThan(0);
    expect(brightT[1] - brightT[0]).toBeGreaterThan(0);
    // Dunkel-Kompensation: die RELATIVE Stärkung (out/in) ist am dunklen
    // Pixel deutlich größer — dunkle Silhouetten "lesen" den Pool, helle
    // werden nicht überstrahlt (K1-Befund: absolut gewinnt der multiplikative
    // Anteil auf heller Basis; lesbar ist das Verhältnis).
    expect(darkT[1] / dark[1]).toBeGreaterThan(brightT[1] / bright[1]);
    // kein Washout-Invers: Reihenfolge hell > dunkel bleibt erhalten
    expect(brightT[1]).toBeGreaterThan(darkT[1]);
  });

  it("Dunkel-Kompensation: linear ∝ (1−Luma), 0 bei Luma ≥ 1", () => {
    expect(billboardWispDarkBoost(0)).toBeCloseTo(BILLBOARD_WISP_DARK_ADD);
    expect(billboardWispDarkBoost(0.5)).toBeCloseTo(BILLBOARD_WISP_DARK_ADD * 0.5);
    expect(billboardWispDarkBoost(1)).toBe(0);
    expect(billboardWispDarkBoost(2)).toBe(0); // geklemmt
  });

  it("Stärke-Pins folgen der lights.ts-SSOT (Radius/Gain/Add/Tint)", () => {
    expect(WISP_LIGHT_RADIUS).toBe(3.5);
    expect(WISP_LIGHT_GAIN).toBe(0.4);
    expect(WISP_LIGHT_ADD).toBe(0.06);
    expect(WISP_LIGHT_TINT).toEqual([0.35, 1.0, 0.9]);
  });
});
