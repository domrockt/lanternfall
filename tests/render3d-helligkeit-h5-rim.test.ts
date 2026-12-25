/**
 * Lane m11-render3d-helligkeit-h5-rim-gerichtet, K1: Pins für den gerichteten
 * Saum (warm auf der Lichtseite, kalter Saum im Schatten).
 *
 * Vertrag aus der Vorlane (AD-Runde 2, PASS 4/5): Helligkeit/Klassen-Lift
 * bleiben unangetastet (Faktor 3,2). Diese Lane ändert NUR Form/Farbe des
 * Saums — der Test pinnt deshalb auch, dass der Lift nicht mitgewachsen ist.
 */
import { describe, expect, it } from "vitest";
import {
  BILLBOARD_CLASS_DARK_FACTOR,
  BILLBOARD_CLASS_THRESHOLD_SPAN,
  BILLBOARD_FRAG,
  BILLBOARD_RIM_COLOR,
  BILLBOARD_RIM_STEEL_COLOR,
  BILLBOARD_RIM_WARM_COLOR,
  BILLBOARD_RIM_WARM_FADE_M,
  billboardClassLiftGate,
  billboardRimWarmWeight,
} from "../src/render3d/billboards";

describe("K1: gerichteter Saum", () => {
  it("Lichtseite ist warm, Schattenseite kalt (Gewicht 0..1)", () => {
    // Kante zeigt zur Laterne (rechts), Laterne rechts → warm.
    expect(billboardRimWarmWeight(1, 0, 1, 0, 1)).toBeCloseTo(1, 6);
    // Kante zeigt von der Laterne weg → kalter Saum.
    expect(billboardRimWarmWeight(-1, 0, 1, 0, 1)).toBe(0);
    // Kante senkrecht zur Lichtrichtung → Übergang, weder voll warm noch 0.
    const side = billboardRimWarmWeight(0, 1, 1, 0, 1);
    expect(side).toBeGreaterThanOrEqual(0);
    expect(side).toBeLessThan(0.5);
  });

  it("Warm-Anteil klingt ausserhalb des Laternenkreises aus", () => {
    expect(billboardRimWarmWeight(1, 0, 1, 0, 0)).toBe(0);
    expect(billboardRimWarmWeight(1, 0, 1, 0, 0.5)).toBeCloseTo(0.5, 6);
  });

  it("vertikale Lichtrichtung (Laterne unten) wärmt die Unterkante", () => {
    expect(billboardRimWarmWeight(0, -1, 0, -0.5, 1)).toBeCloseTo(1, 6);
  });

  it("ohne Lichtrichtung kein Warm-Saum", () => {
    expect(billboardRimWarmWeight(1, 0, 0, 0, 1)).toBe(0);
  });

  it("warmer Saum ~#e09a5c in linear (AD-Nachbesserung 1, Toleranz 2/255)", () => {
    const [wr, wg, wb] = BILLBOARD_RIM_WARM_COLOR;
    expect(wr).toBeGreaterThan(wg);
    expect(wg).toBeGreaterThan(wb);
    // Vertragsänderung 2026-12-02 (Lane m11-render3d-h5-warm-saum-treant, K1):
    // der art-director hat den Warm-Saum als zu dunkel bewertet ("bei 1:1 nicht
    // als Licht lesbar", Warm/Steel-Luma 1,14) und [0,78/0,33/0,13] verlangt.
    // Vorher: #c8875a = [0,586/0,247/0,101].
    expect(wr).toBeCloseTo(0.78, 2);
    expect(wg).toBeCloseTo(0.33, 2);
    expect(wb).toBeCloseTo(0.13, 2);
  });

  it("Shader nutzt die gerichtete Farbe für den Körper-Saum", () => {
    expect(BILLBOARD_FRAG).toContain("lfWarmW");
    expect(BILLBOARD_FRAG).toContain("lfRimCol");
    expect(BILLBOARD_FRAG).toContain(
      `vec3(${BILLBOARD_RIM_WARM_COLOR.map((v) => v.toFixed(3)).join(", ")})`,
    );
    // Der frühere rundum-gleiche Cool-Fill am Körper-Saum ist ersetzt.
    expect(BILLBOARD_FRAG).not.toContain(
      "max(isEdge, 0.65 * isEdge2)\n    * vec3(0.55, 0.68, 1) *",
    );
    expect(BILLBOARD_FRAG).toContain(`lfRimCol * 0.090`);
    // Warm-Anteil endet am Laternenrand + Fade.
    expect(BILLBOARD_FRAG).toContain(
      `1.0 - smoothstep(2.45, ${(2.45 + BILLBOARD_RIM_WARM_FADE_M).toFixed(2)}, distH)`,
    );
  });

  it("Steel-Saum ist entsättigt (kein Lila/Rosa bei treant/bat)", () => {
    const [sr, sg, sb] = BILLBOARD_RIM_STEEL_COLOR;
    const chroma = Math.max(sr, sg, sb) - Math.min(sr, sg, sb);
    expect(chroma).toBeLessThan(0.15); // Neutralgrau statt paleMist-Blau (0,39)
    expect(sb).toBeGreaterThan(sr); // minimal kühl, kein Rosa
    expect(BILLBOARD_FRAG).toContain(
      `vec3(${BILLBOARD_RIM_STEEL_COLOR.map((v) => v.toFixed(3)).join(", ")})`,
    );
  });

  it("Mond-Rim (ausserhalb des Kreises) bleibt unverändert gepinnt", () => {
    expect(BILLBOARD_RIM_COLOR).toEqual([0.55, 0.68, 1.0]);
  });

  it("Lift-Helligkeit ist NICHT mitgewachsen (Faktor 3,2 bleibt)", () => {
    expect(BILLBOARD_CLASS_DARK_FACTOR).toBe(3.2);
  });
});

/** Gemessene Albedo-Schwelle der h4/h5-Probe (2-Means auf log, 86,3/255). */
const SCHWELLE = 0.3386;

describe("K2: witchling-Grenze 1,02 × Schwelle", () => {
  it("Übergang endet bei 1,02 (nicht mehr 1,12)", () => {
    expect(BILLBOARD_CLASS_THRESHOLD_SPAN).toBe(0.02);
    expect(billboardClassLiftGate(SCHWELLE * 1.02, SCHWELLE)).toBe(0);
  });

  it("witchling (0,3722) bekommt exakt Gate 0 → Faktor 1,0", () => {
    expect(billboardClassLiftGate(0.3722, SCHWELLE)).toBe(0);
  });

  it("dunkle Klassen bleiben voll geliftet", () => {
    expect(billboardClassLiftGate(SCHWELLE * 0.9, SCHWELLE)).toBe(1);
    expect(billboardClassLiftGate(0.1235, SCHWELLE)).toBe(1); // treant
    expect(billboardClassLiftGate(0.3008, SCHWELLE)).toBe(1); // toad
  });
});
