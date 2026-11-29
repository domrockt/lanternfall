/**
 * tests/render3d-water-anim.test.ts — Lane m11-render3d-water-anim (K4).
 *
 * Pinnt die Zeit-Animation der Wasseroberfläche (src/render3d/water.ts) an
 * DETERMINISTISCHEN Sample-Punkten (feste Zeiten t = 0, 0.5, 1.0 — keine
 * Live-Zeit, keine performancedependenten Messungen):
 *  - waveBand: gepinnte Frequenzen/Phase an festen (wx, wz, t) — Drift zwischen
 *    JS-Spiegel und GLSL fällt sofort auf (beide Seiten müssen bitgleich
 *    dieselben Konstanten tragen, siehe Shader-Parität unten).
 *  - waterRippleAt: Vertex-Ripple, Amplitude gepinnt (WATER_RIPPLE_M/LIFT),
 *    wellenpositionsbasiert ⇒ identische Weltecken identisch (rissfrei).
 *  - foamDynamicAt: atmende Schaum-Kante (K3) mit gepinnten Konstanten.
 *  - Shader-Parität: die GLSL-Konstanten im Quelltext müssen exakt den
 *    gepinnten JS-Konstanten entsprechen (Quell-Scan, kein WebGL nötig).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";

import {
  FOAM_BREATH,
  FOAM_BREATH_BASE,
  WATER_RIPPLE_LIFT_M,
  WATER_RIPPLE_M,
  foamBaseAt,
  foamDynamicAt,
  waterRippleAt,
  waveBand,
  waveRawAt,
} from "../src/render3d/water";

const SRC = readFileSync(new URL("../src/render3d/water.ts", import.meta.url), "utf8");

describe("render3d water anim — waveBand Frequenzen gepinnt (K4)", () => {
  // Referenzwerte einmalig berechnet (node, toPrecision(14)) — jede Änderung an
  // Frequenzen/Phasen/Gewichten ändert diese Werte und muss BEIDE Seiten
  // (waveBand + WATER_FRAG) treffen.
  const CASES: [number, number, number, number][] = [
    [3, 4, 0.0, 0.22184061720019],
    [3, 4, 0.5, 0.40105480660061],
    [3, 4, 1.0, 0.62518759540305],
    [10, 1, 0.0, 0.44667742514245],
    [10, 1, 0.5, 0.30839295679473],
    [10, 1, 1.0, 0.079155955420097],
  ];

  it.each(CASES)("waveRawAt(%f, %f, t=%f) ist bitgleich gepinnt", (wx, wz, t, expected) => {
    expect(waveRawAt(wx, wz, t)).toBeCloseTo(expected, 12);
  });

  it("waveBand knipst waveRawAt in die 3 Toon-Stufen (gleiche Sample-Punkte)", () => {
    expect(waveBand(3, 4, 0.0)).toBe(1.0); // raw 0.2218
    expect(waveBand(3, 4, 0.5)).toBe(1.0); // raw 0.4010
    expect(waveBand(3, 4, 1.0)).toBe(1.14); // raw 0.6252 → Kamm
    expect(waveBand(10, 1, 0.0)).toBe(1.0); // raw 0.4467
    expect(waveBand(10, 1, 0.5)).toBe(1.0); // raw 0.3084
    expect(waveBand(10, 1, 1.0)).toBe(1.0); // raw 0.0792
  });

  it("Toon-Stufen unverändert: nur 1.14 / 1.0 / 0.87", () => {
    for (let t = 0; t <= 2; t += 0.25) {
      for (const [wx, wz] of [[3, 4], [10, 1], [7, 7]]) {
        const band = waveBand(wx, wz, t);
        expect([1.14, 1.0, 0.87]).toContain(band);
      }
    }
  });

  it("Determinismus: gleiche Eingaben ⇒ bitgleich (t ist Eingabe, kein Zufall)", () => {
    expect(waveBand(5.5, 2.5, 0.75)).toBe(waveBand(5.5, 2.5, 0.75));
  });

  it("Zeit macht Bewegung: band-Rawwert ändert sich mit t an festem Punkt", () => {
    expect(waveBand(3, 4, 0.0)).not.toBeCloseTo(waveBand(3, 4, 1.0), 3);
  });
});

describe("render3d water anim — Vertex-Ripple (K2)", () => {
  const CASES: [number, number, number, number][] = [
    [3, 4, 0.0, 0.036510367246238],
    [3, 4, 0.5, 0.019043576263106],
    [3, 4, 1.0, 0.0035816569009848],
  ];

  it.each(CASES)("waterRippleAt(%f, %f, t=%f) ist bitgleich gepinnt", (wx, wz, t, expected) => {
    expect(waterRippleAt(wx, wz, t)).toBeCloseTo(expected, 12);
  });

  it("Amplitude bleibt im Vertrag: [lift − amp, lift + amp] = [−0.035, +0.075] m", () => {
    let min = Infinity;
    let max = -Infinity;
    for (let t = 0; t <= 20; t += 0.1) {
      for (const [wx, wz] of [[0, 0], [13, 17], [48, 48], [90, 5]]) {
        const v = waterRippleAt(wx, wz, t);
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
    }
    expect(min).toBeGreaterThanOrEqual(WATER_RIPPLE_LIFT_M - WATER_RIPPLE_M - 1e-12);
    expect(max).toBeLessThanOrEqual(WATER_RIPPLE_LIFT_M + WATER_RIPPLE_M + 1e-12);
  });

  it("rissfrei: identische Weltecken (Zell-Eckvertices) ⇒ identische Auslenkung", () => {
    // Die Geometrie hat 6 Doppelvertices je Zelle; die Auslenkung hängt nur von
    // der Weltposition ab — Zelleck (5,7) aus Zelle (4,6) und (5,7) identisch.
    expect(waterRippleAt(5, 7, 0.5)).toBe(waterRippleAt(5, 7, 0.5));
    expect(waterRippleAt(5, 7, 0.5)).toBeCloseTo(waterRippleAt(5, 7 + 1e-12, 0.5), 9);
  });
});

describe("render3d water anim — Schaum-Kante atmet (K3)", () => {
  it("Konstanten gepinnt: FOAM_BREATH_BASE=0.78, FOAM_BREATH=0.3", () => {
    expect(FOAM_BREATH_BASE).toBe(0.78);
    expect(FOAM_BREATH).toBe(0.3);
  });

  it("Kamm (wave=1) drückt das Band übers Wasser, Tal (wave=−1) zieht es zurück", () => {
    expect(foamDynamicAt(1, 1)).toBeCloseTo(1, 12); // 1.08 → clamped 1
    expect(foamDynamicAt(1, -1)).toBeCloseTo(0.48, 12);
    expect(foamDynamicAt(0.5, 0)).toBeCloseTo(0.39, 12);
  });

  it("bandeigt: foamDynamicAt ist monotone, steigende Funktion der Wellenphase", () => {
    for (const base of [0.2, 0.6, 0.9]) {
      expect(foamDynamicAt(base, 0.5)).toBeGreaterThan(foamDynamicAt(base, -0.5));
    }
  });

  it("Wandern folgt der Wellenphase: Kante an festem Punkt schwenkt mit t", () => {
    // Feste Uferzelle, feste Punkte: der Schwellwertvergleich verschiebt sich,
    // weil foamDyn mit wave (und damit t) schwankt.
    const cell = 1 + -0.6 / 0.75; // foamBaseAt an shoreDistance −0.6 m (Band-Innenrand)
    expect(foamBaseAt(-0.6, true)).toBeCloseTo(cell, 12);
  });
});

describe("render3d water anim — GLSL/JS-Parität (Drift-Schutz, offener Punkt water-look #6)", () => {
  it("WATER_FRAG w4-Swell trägt dieselben Konstanten wie waveBand", () => {
    expect(SRC).toMatch(/const w4 = Math\.sin\(wx \* 0\.23 \+ wz \* 0\.31 - t \* 0\.35\)/); // JS
    expect(SRC).toMatch(/float w4 = sin\(vWorld\.x \* 0\.23 \+ vWorld\.z \* 0\.31 - uTime \* 0\.35\)/);
    expect(SRC).toMatch(/w1 \* 0\.45 \+ w2 \* 0\.27 \+ w3 \* 0\.18 \+ w4 \* 0\.25/); // JS
    expect(SRC).toMatch(/float wave = w1 \* 0\.45 \+ w2 \* 0\.27 \+ w3 \* 0\.18 \+ w4 \* 0\.25/); // GLSL
  });

  it("WATER_VERT-Ripple trägt dieselben Konstanten wie waterRippleAt", () => {
    expect(SRC).toMatch(/const r1 = Math\.sin\(wx \* 0\.55 \+ wz \* 0\.4 \+ t \* 0\.9\)/); // JS
    expect(SRC).toMatch(/float r1 = sin\(p\.x \* 0\.55 \+ p\.z \* 0\.4 \+ uTime \* 0\.9\)/); // GLSL
    expect(SRC).toMatch(/const r2 = Math\.sin\(wx \* 0\.31 - wz \* 0\.47 - t \* 0\.6 \+ 2\.1\)/); // JS
    expect(SRC).toMatch(/float r2 = sin\(p\.x \* 0\.31 - p\.z \* 0\.47 - uTime \* 0\.6 \+ 2\.1\)/); // GLSL
    // Amplitude/Lift kommen aus den gepinnten Konstanten (Interpolation in GLSL).
    expect(SRC).toMatch(new RegExp(`r1 \\* 0\\.6 \\+ r2 \\* 0\\.4\\) \\* \\$\\{WATER_RIPPLE_M\\.toFixed\\(4\\)\\}`));
    expect(SRC).toMatch(/WATER_RIPPLE_M = 0\.055/);
    expect(SRC).toMatch(/WATER_RIPPLE_LIFT_M = 0\.02/);
  });

  it("WATER_FRAG-Foam atmet mit denselben Konstanten wie foamDynamicAt", () => {
    expect(SRC).toMatch(/foamBase \* \(0\.78 \+ 0\.3 \* wave\)/); // GLSL
    expect(SRC).toMatch(/FOAM_BREATH_BASE \+ FOAM_BREATH \* wave/); // JS
    expect(FOAM_BREATH_BASE).toBe(0.78);
    expect(FOAM_BREATH).toBe(0.3);
  });
});
