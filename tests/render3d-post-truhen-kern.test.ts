/**
 * tests/render3d-post-truhen-kern.test.ts — Lane m11-render3d-post-truhen-kern-rest
 * (K4, Vertrag der Weisspunkt-Schulter aus K1).
 *
 * Befund (K0, Belege ~/games/.evidence/m11-render3d-post-truhen-kern-rest/):
 * der Truhen-Kern im Live-Frame sass auf dem Exposure-Deckel 255 × 0,85
 * (gemessen 214,5-230,6), waehrend die Referenz ohne Post denselben Pixel bei
 * 224,6-255 zeigt. `?bloom=0`, `?lut=1`, `?encode=pow` aendern den Kern nicht,
 * `?daynight=1799` (Exposure 1,20) hebt ihn ⇒ der Deckel ist die
 * Exposure-Stufe (post.ts:1213-1215).
 *
 * Vertrag dieser Datei:
 *  - GENAU EIN neuer Term im Composite (nach Split-Toning, vor Chroma-Floor/
 *    Grain), keine neue Uniform/kein neues Render-Target;
 *  - Schatten und Mitten (Luma < Gate-lo 0,78) bitgleich;
 *  - emissiver Kern (Luma >= 0,84) erreicht >= 250/255 (Weisspunkt);
 *  - Mittel-Luma-Delta auf einer realistischen Frame-Verteilung <= 2/255.
 */
import { describe, expect, it } from "vitest";

async function post() {
  return import("../src/render3d/post");
}

const luma = (c: readonly [number, number, number]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

describe("Weisspunkt-Schulter — Konstante und GLSL-Pin", () => {
  it("HIGHLIGHT_WHITE: Gate 0,78-0,86, Gain 1,22 (= 1 / NIGHT_EXPOSURE-Reserve)", async () => {
    const m = await post();
    expect(m.HIGHLIGHT_WHITE).toEqual({ lo: 0.78, hi: 0.84, gain: 1.25 });
    // Bezug zum Exposure-Deckel: 1/0,85 = 1,176 < 1,22 ⇒ Kern wird nicht nur
    // auf den alten Deckel zurueckgeholt, sondern bis zum Weisspunkt geklemmt.
    expect(m.HIGHLIGHT_WHITE.gain).toBeGreaterThan(1 / 0.85);
  });

  it("Shader: ein Term, Gate/Gain aus der Konstante, Kanal-Klemme auf 1,0", async () => {
    const m = await post();
    const frag = m.COMPOSITE_FRAG;
    expect(frag).toContain("float wpL = dot(color, vec3(0.299, 0.587, 0.114));");
    expect(frag).toContain("float wpW = smoothstep(0.78, 0.84, wpL);");
    expect(frag).toContain("color = mix(color, min(color * 1.25, vec3(1.0)), wpW);");
    // Kein neues Uniform / kein neues Target: nur lokale Variablen.
    expect(frag).not.toContain("uWhite");
    expect(frag).not.toContain("tWhite");
  });

  it("Reihenfolge: nach Split-Toning, vor Chroma-Floor und Grain", async () => {
    const m = await post();
    const frag = m.COMPOSITE_FRAG;
    const split = frag.indexOf("uSplitWarm, stWarmK");
    const white = frag.indexOf("float wpL = dot(color");
    const floor = frag.indexOf("flChroma");
    const grain = frag.indexOf("color += g * (1.0 - luma);");
    expect(split).toBeGreaterThan(-1);
    expect(white).toBeGreaterThan(split);
    expect(floor).toBeGreaterThan(white);
    expect(grain).toBeGreaterThan(floor);
    // Grade/Exposure bleiben davor unveraendert (Erhalt der abgenommenen Kette).
    expect(frag.indexOf("vec3(uExposure), expGate")).toBeLessThan(split);
    expect(frag).toContain("vec3 graded = (color - vec3(0.5)) * uGrade + vec3(0.5);");
  });
});

describe("Weisspunkt-Schulter — TS-Spiegel (Kern, Mitten, Schatten)", () => {
  it("Schatten und Mitten (< Gate-lo) sind BITGLEICH", async () => {
    const m = await post();
    for (const v of [0, 0.05, 0.2, 0.35, 0.5, 0.6, 0.7, 0.77]) {
      const c: [number, number, number] = [v, v * 0.94, v * 0.88];
      expect(m.highlightWhite(c)).toEqual(c);
    }
    // Genau an der Gate-Kante: Gate = 0 (smoothstep-Anfang) ⇒ unveraendert.
    expect(m.highlightWhite([0.78, 0.78, 0.78])).toEqual([0.78, 0.78, 0.78]);
  });

  it("emissiver Kern (gemessene Live-Werte 0,841 / 0,904) erreicht den Weisspunkt", async () => {
    const m = await post();
    // K0-Messung: Luma-Max im Truhen-ROI 214,5 (=0,841) bzw. 230,6 (=0,904).
    const core: [number, number, number] = [0.904, 0.86, 0.80];
    const out = m.highlightWhite(core);
    expect(luma(out) * 255).toBeGreaterThanOrEqual(250);
    // Warmer Kern mit Luma 0,841 (Vorher-Lauf 1: 214,5) — Kanaltupel so, dass
    // die LUMA (nicht der Kanal-Max) 0,841 ist, wie gemessen.
    const mid: [number, number, number] = [0.90, 0.84, 0.72];
    expect(luma(mid)).toBeCloseTo(0.841, 2);
    expect(luma(m.highlightWhite(mid)) * 255).toBeGreaterThanOrEqual(250);
    // Grauer Kern exakt 0,841 ebenfalls:
    expect(luma(m.highlightWhite([0.841, 0.841, 0.841])) * 255).toBeGreaterThanOrEqual(250);
  });

  it("nie dunkler, Kanal-Klemme 1,0, Hue-Richtung bleibt (kein Grau-Lift)", async () => {
    const m = await post();
    for (let l = 0.7; l <= 1.0; l += 0.01) {
      const c: [number, number, number] = [l, l * 0.9, l * 0.8];
      const out = m.highlightWhite(c);
      expect(luma(out)).toBeGreaterThanOrEqual(luma(c) - 1e-9);
      for (const ch of out) expect(ch).toBeLessThanOrEqual(1 + 1e-12);
    }
    // Ohne Klemme bleibt das Kanal-Verhaeltnis (Hue) erhalten:
    const small: [number, number, number] = [0.795, 0.7155, 0.5];
    const out = m.highlightWhite(small);
    expect(out[0] / out[1]).toBeCloseTo(small[0] / small[1], 6);
    expect(out[1] / out[2]).toBeCloseTo(small[1] / small[2], 6);
  });

  it("Mittel-Luma-Delta auf realistischer Verteilung <= 2/255 (kein globales Aufhellen)", async () => {
    const m = await post();
    // Verteilung des gemessenen Truhen-Frames (K0: p50 0,616 / p95 0,82 /
    // Mittel 0,583): 94 % der Pixel unter dem Gate, 5 % im Uebergang, 1 % Kern.
    const bins: Array<[share: number, value: number]> = [
      [0.5, 0.2], [0.3, 0.45], [0.14, 0.62], [0.05, 0.8], [0.01, 0.9],
    ];
    let before = 0, after = 0, share = 0;
    for (const [s, v] of bins) {
      const c: [number, number, number] = [v, v, v];
      before += s * luma(c);
      after += s * luma(m.highlightWhite(c));
      share += s;
    }
    expect(share).toBeCloseTo(1, 6);
    expect((after - before) * 255).toBeLessThanOrEqual(2);
    expect((after - before) * 255).toBeGreaterThanOrEqual(0);
  });
});
