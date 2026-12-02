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
  BILLBOARD_FRAG,
  BILLBOARD_RIM_COLOR,
  BILLBOARD_RIM_WARM_COLOR,
  BILLBOARD_RIM_WARM_FADE_M,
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

  it("warmer Saum ~#c8875a in linear (Toleranz 2/255)", () => {
    const [wr, wg, wb] = BILLBOARD_RIM_WARM_COLOR;
    expect(wr).toBeGreaterThan(wg);
    expect(wg).toBeGreaterThan(wb);
    // #c8875a in linear: 0,586 / 0,247 / 0,101.
    expect(wr).toBeCloseTo(0.586, 2);
    expect(wg).toBeCloseTo(0.247, 2);
    expect(wb).toBeCloseTo(0.101, 2);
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

  it("Mond-Rim (ausserhalb des Kreises) bleibt unverändert gepinnt", () => {
    expect(BILLBOARD_RIM_COLOR).toEqual([0.55, 0.68, 1.0]);
  });

  it("Lift-Helligkeit ist NICHT mitgewachsen (Faktor 3,2 bleibt)", () => {
    expect(BILLBOARD_CLASS_DARK_FACTOR).toBe(3.2);
  });
});
