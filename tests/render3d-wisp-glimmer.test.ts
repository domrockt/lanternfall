/**
 * tests/render3d-wisp-glimmer.test.ts — Lane m11-render3d-wisp-glimmer-dither.
 *
 * Pins der Glimmer-/Dither-/Boden-Kette (K3):
 *  - Puls-Metrik-Pins: wispGlow-Spiegel (WISP_FLOOR 0.45 ERHALT), Puls-Periode,
 *    bestes 2.75-s-Fenster je Wisp liest auf (Swing ≥ 0.2 — Recheck-Muss 2a
 *    „glimmernd" als Bewegtbild-Beleg vorbereitet), Kern OHNE Puls-Dimnung
 *    (tuerkis-dichte K3 ERHALT — der Glimmer-Träger ist Halo/Band).
 *  - Dither-Ring-Pins: WISP_BAND_ALPHA 0.5 + Hash-Stipple + WISP_CORE_ALPHA
 *    0.75 (ERHALT, tuerkis-dichte), WISP_MIP_ACCENT_LEVELS 6 mit Kern-Alpha
 *    ≥ 191 bis zur tiefsten Stufe (ERHALT wisp-nahband K2 — keine kernlosen
 *    Blasen bei mittlerer Distanz).
 *  - Halo-Bindungs-Pin: Halo-Unterkante (Hover + Drift-y·Clamp − 0.4375·Kante)
 *    bleibt über alle 150 Wisps × 241 Drift-Samples ≤ 0.01 m über Grund
 *    (wisp-form-details OP 3: Bodenbindung inkl. Drift).
 * Erhalt-Pflicht: die Vorgänger-Pins (tuerkis-akzente, drift-clamp Basis-Band,
 * wisp-nahband Musts) bleiben in ihren Dateien grün — hier keine Doppel-Pins.
 */
import { describe, expect, it } from "vitest";

const WISP_COUNT = 150;

describe("wisp-glimmer: Puls-Metrik-Pins (Recheck-Muss 2a „glimmernd“)", () => {
  it("wispGlow: Boden WISP_FLOOR 0.45, Bereich [0.45, 1], deterministisch (ERHALT)", async () => {
    const { WISP_FLOOR, wispGlow } = await import("../src/render3d/details");
    expect(WISP_FLOOR).toBe(0.45); // ERHALT-Pin (tuerkis-akzente, drift-clamp)
    for (const t of [0, 3.1, 7.7, 12.57, 31.4]) {
      for (const ph of [0, 1.23, 2.9, 5.67]) {
        const g = wispGlow(t, ph);
        expect(g).toBeGreaterThanOrEqual(WISP_FLOOR - 1e-9);
        expect(g).toBeLessThanOrEqual(1 + 1e-9);
        expect(wispGlow(t, ph)).toBe(g); // deterministisch
      }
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
  });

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

  it("Kern bleibt ohne Puls-Dimnung (Glimmer-Träger = Halo/Band, tuerkis-dichte K3 ERHALT)", async () => {
    const { WISP_FRAG } = await import("../src/render3d/details");
    expect(WISP_FRAG).toContain("k = max(k, core);");
    expect(WISP_FRAG).toContain("* sqrt(c.a) * edge * mix(vGlow, 1.0, core);");
    // Dither-Band + Halo tragen den Puls weiter (vGlow multipliziert außerhalb
    // des Kerns) — Hash-Stipple an der Kante unverändert:
    expect(WISP_FRAG).toContain("float band = step(0.50, c.a) - core;");
    expect(WISP_FRAG).toContain("float edge = max(core, max(1.0 - band, step(dith, c.a)));");
  });
});

describe("wisp-glimmer: Dither-Ring-Pins (wisp-form-details OP 2 — keine kernlosen Blasen)", () => {
  it("Konstanten gepinnt: WISP_CORE_ALPHA 0.75, WISP_BAND_ALPHA 0.5, Dither-Hash deterministisch", async () => {
    const { WISP_CORE_ALPHA, WISP_BAND_ALPHA, wispDither } = await import("../src/render3d/details");
    expect(WISP_CORE_ALPHA).toBe(0.75); // ERHALT (tuerkis-dichte, wisp-form)
    expect(WISP_BAND_ALPHA).toBe(0.5); // ERHALT — Dither-Band-Schwelle
    for (let i = 0; i < 64; i++) {
      const d = wispDither(i * 7 + 1, i * 13 + 3);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThan(1);
      expect(wispDither(i * 7 + 1, i * 13 + 3)).toBe(d);
    }
  });

  it("WISP-Mip-Kette: Kern-Alpha ≥ 191 (0.75·255) bis zur tiefsten Stufe (ERHALT wisp-nahband K2)", async () => {
    const { makeWispSprite, buildAtlasMipChain, WISP_MIP_ACCENT_LEVELS } = await import("../src/render3d/details");
    expect(WISP_MIP_ACCENT_LEVELS).toBe(6); // ERHALT — tiefes Alpha-Max nur im WISP-Pfad
    const chain = buildAtlasMipChain(makeWispSprite(), WISP_MIP_ACCENT_LEVELS);
    expect(chain.length).toBeGreaterThanOrEqual(7); // 128 → … → 2/1 Texel
    for (const m of chain) {
      const c = m.width >> 1;
      expect(m.data[(c * m.width + c) * 4 + 3]).toBeGreaterThanOrEqual(191);
    }
  });
});

describe("wisp-glimmer: Halo-Bindungs-Pin (wisp-form-details OP 3 — Bodenbindung inkl. Drift)", () => {
  it("Halo-Unterkante (Hover + Drift-y·Clamp − 0.4375·Kante) ≤ 0.01 m über Grund über alle Wisps × 241 Samples", async () => {
    const { makeWisps, buildWispData, wispDrift, wispHover } = await import("../src/render3d/details");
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

  it("wispHover bleibt positiv und unter der Konstruktions-Grenze (ERHALT wisp-nahband K3)", async () => {
    const { wispHover, makeWisps } = await import("../src/render3d/details");
    for (const f of makeWisps()) {
      const hover = wispHover(f);
      expect(hover).toBeGreaterThan(0);
      expect(hover).toBeLessThanOrEqual(0.30 * f.scale); // nahband-K3-Grenze
      expect(hover).toBeLessThanOrEqual(0.4375 * f.scale); // sichtbarer Halo-Radius
    }
  });
});
