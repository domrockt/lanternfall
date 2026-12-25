/**
 * tests/render3d-wisp-glimmer.test.ts — Lane m11-render3d-wisp-glimmer-dither.
 *
 * Pins der Glimmer-/Dither-/Boden-Kette (K3) — NUR die Lane-eigenen Pins
 * (Reviewer-Befund 2: Vorgänger-Pins NICHT doppeln):
 *  - Puls-Fenster-Pin: bestes 2.75-s-Fenster (12 Frames @ 0.25 s) erreicht
 *    Glow-Swing ≥ 0.2 je Wisp — Recheck-Muss 2a „glimmernd" als Bewegtbild-
 *    Beleg vorbereitet (Puls-Träger: Halo/Band).
 *  - WISP_VERT-Spiegel-Kopplung: Shader-Pulsformel und wispGlow konsistent.
 *  - Halo-Bindungs-Pin: Halo-Unterkanten-Modell (Vorgänger-Lane wisp-nahband,
 *    basis-relativ) inkl. Drift-y·Clamp über alle 150 Wisps × 241 Samples
 *    ≤ 0.01 m über Grund (wisp-form-details OP 3 Fix) + Konstruktions-Grenze
 *    des neuen Koeffizienten (hover ≤ 0.25·Kante — Regression auf 0.25-
 *    Koeffizient = 0.30·Kante würde greifen).
 * ERHALT-Pins in ihren Vorgänger-Dateien (bewusst NICHT hier dupliziert):
 * WISP_FLOOR 0.45/Bereich (tuerkis-akzente, drift-clamp:198), Kern-/Band-
 * Alpha + wispDither + FRAG-Formeln band/edge/k=max(k,core) (tuerkis-dichte:
 * 138–162, wisp-form:98), wispHover-Grenzen 0.30/0.4375·Kante + Mip-Kern
 * ≥ 191 + WISP_MIP_ACCENT_LEVELS 6 (wisp-nahband:125, 56).
 */
import { describe, expect, it } from "vitest";

const WISP_COUNT = 150;

describe("wisp-glimmer: Puls-Metrik-Pins (Recheck-Muss 2a „glimmernd“)", () => {
  it("Puls-Fenster lesen: bestes 2.75-s-Fenster (12 Frames @ 0.25 s) erreicht Glow-Swing ≥ 0.2 je Wisp (Stichprobe)", async () => {
    const { makeWisps, buildWispData, wispGlow } = await import("../src/render3d/details");
    const data = buildWispData(makeWisps());
    const FRAMES = 12, STEP = 0.25;
    for (const i of [0, 1, 31, 62, 93, 124, 149]) { // deterministische Stichprobe
      const ph = data[i * 8 + 7];
      let best = 0;
      for (let s = 0; s + (FRAMES - 1) * STEP <= 60; s += 0.05) {
        let mn = Infinity, mx = -Infinity;
        for (let f = 0; f < FRAMES; f++) {
          const v = wispGlow(s + f * STEP, ph);
          mn = Math.min(mn, v); mx = Math.max(mx, v);
        }
        best = Math.max(best, mx - mn);
      }
      expect(best).toBeGreaterThanOrEqual(0.2); // AD-taugliches Aufleuchten im Fenster
    }
  });

  it("Puls-Formel im WISP_VERT bleibt an den Spiegel gekoppelt (0.5 + 0.5·sin(t·0.5 + ph·2.9), quadratisch)", async () => {
    const { WISP_VERT, wispGlow, WISP_FLOOR } = await import("../src/render3d/details");
    expect(WISP_VERT).toContain("0.5 + 0.5 * sin(t * 0.5 + ph * 2.9)");
    expect(WISP_VERT).toContain("* pulse * pulse");
    // Spiegel-Konsistenz: wispGlow(t, ph) = FLOOR + (1−FLOOR)·pulse²
    for (const t of [1.3, 4.4, 9.9]) {
      for (const ph of [0.7, 2.2]) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 0.5 + ph * 2.9);
        expect(wispGlow(t, ph)).toBeCloseTo(WISP_FLOOR + (1 - WISP_FLOOR) * pulse * pulse, 10);
      }
    }
    // Glimmer-Träger ist Halo/Band: der Kern ist gepinnt OHNE Puls-Dimnung
    // (tuerkis-dichte K3, dort wörtlich gepinnt — hier nur Kopplungs-Referenz).
    expect(WISP_VERT).toContain("vGlow");
  });
});

describe("wisp-glimmer: Halo-Bindungs-Pin (wisp-form-details OP 3 — Bodenbindung inkl. Drift)", () => {
  it("Halo-Unterkante (Hover + Drift-y·Clamp − 0.4375·Kante, basis-relatives Modell der Vorgänger-Lane) ≤ 0.01 m über Grund über alle Wisps × 241 Samples", async () => {
    const { makeWisps, buildWispData, wispDrift } = await import("../src/render3d/details");
    const wisps = makeWisps();
    expect(wisps.length).toBe(WISP_COUNT); // Dichte-Pin (ERHALT)
    const data = buildWispData(wisps);
    const HALO_R = 0.4375; // Alpha-0-Kante 56/64 (ERHALT)
    let worst = -Infinity;
    for (let t = 0; t <= 120; t += 0.5) {
      for (let i = 0; i < wisps.length; i++) {
        const k = data[i * 8 + 6];
        const dy = wispDrift(t, data[i * 8 + 7])[1] * k;
        const margin = data[i * 8 + 4] + dy - HALO_R * data[i * 8 + 3];
        worst = Math.max(worst, margin);
        expect(margin).toBeLessThanOrEqual(0.01 + 1e-9);
      }
    }
    expect(worst).toBeLessThanOrEqual(0.01);
  });

  it("wispHover: Konstruktions-Grenze des OP-3-Koeffizienten — hover ≤ 0.25·Kante (Regression auf den 0.25-Koeffizienten = 0.30·Kante würde greifen)", async () => {
    const { wispHover, makeWisps } = await import("../src/render3d/details");
    for (const f of makeWisps()) {
      const hover = wispHover(f);
      expect(hover).toBeGreaterThan(0);
      expect(hover).toBeLessThanOrEqual(0.25 * f.scale + 1e-9); // (0.05 + 0.20)·Kante
    }
  });
});
