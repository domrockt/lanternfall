/**
 * Gepinnte Verträge der Lane m11-render3d-sprites-shadow-fix (K3):
 * Alpha-Kurve der Kontakt-Schatten-Ellipse (makeShadowTexture, sprites.ts).
 * K1-Befund: auf near-schwarzem Moorgrund war das sichtbare Schattenband nur
 * 7,5–9,5/255 absolut (Boden-Luma 16–25) — unlesbar. K2: Zentrum 0.9,
 * Mid 0.5 bei t=0.6 (Post-Pipeline-gemessen: rel 56–72 %, golem abs 12,6).
 * Weicher Falloff bleibt gepinnt: monoton fallend, Rand == 0 — kein Neon-Ring.
 */
import { describe, expect, it } from "vitest";
import {
  SHADOW_ALPHA_CENTER,
  SHADOW_ALPHA_MID,
  SHADOW_ALPHA_MID_T,
  shadowAlphaCurve,
} from "../src/render3d/sprites";

describe("sprites-shadow: Alpha-Kurve der Kontakt-Ellipse (Lane m11-render3d-sprites-shadow-fix)", () => {
  it("pinnt die Stops (K2: 0.9 / 0.5 bei t=0.6)", () => {
    expect(SHADOW_ALPHA_CENTER).toBe(0.9);
    expect(SHADOW_ALPHA_MID).toBe(0.5);
    expect(SHADOW_ALPHA_MID_T).toBe(0.6);
    expect(shadowAlphaCurve(0)).toBe(SHADOW_ALPHA_CENTER);
    expect(shadowAlphaCurve(SHADOW_ALPHA_MID_T)).toBe(SHADOW_ALPHA_MID);
  });

  it("liegt über dem Vorher-Stand 0.55/0.3 (K1: Band auf Moor unlesbar)", () => {
    expect(SHADOW_ALPHA_CENTER).toBeGreaterThan(0.55);
    expect(SHADOW_ALPHA_MID).toBeGreaterThan(0.3);
  });

  it("fällt monoton über die gesamte Kurve (weicher Falloff, kein Ring)", () => {
    let prev = shadowAlphaCurve(0);
    for (let t = 0.01; t <= 1.0001; t += 0.01) {
      const v = shadowAlphaCurve(t);
      expect(v).toBeLessThanOrEqual(prev);
      prev = v;
    }
  });

  it("ist am Rand exakt 0 (Schatten verschwindet weich)", () => {
    expect(shadowAlphaCurve(1)).toBe(0);
    expect(shadowAlphaCurve(1.5)).toBe(0);
  });

  it("interpoliert linear zwischen den Stops (wie der Canvas-Gradient)", () => {
    expect(shadowAlphaCurve(SHADOW_ALPHA_MID_T / 2)).toBeCloseTo(
      (SHADOW_ALPHA_CENTER + SHADOW_ALPHA_MID) / 2, 10,
    );
    expect(shadowAlphaCurve((SHADOW_ALPHA_MID_T + 1) / 2)).toBeCloseTo(SHADOW_ALPHA_MID / 2, 10);
  });

  it("klemmt t ausserhalb [0,1] (keine Alpha>1, kein Negativ)", () => {
    expect(shadowAlphaCurve(-0.5)).toBe(SHADOW_ALPHA_CENTER);
    expect(shadowAlphaCurve(-0.5)).toBeLessThanOrEqual(1);
    expect(shadowAlphaCurve(2)).toBe(0);
  });
});
