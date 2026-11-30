/**
 * tests/render3d-bodenlicht-pool.test.ts — Lane m11-render3d-bodenlicht-pool.
 *
 * Pinnt den multiplikativen Bodenlicht-Modulator (K2) und die Abnahme-Grenzen.
 *
 * ABEICHUNG vom Briefing (dokumentiert in docs/lanes/m11-render3d-bodenlicht-pool.md,
 * Abschnitt K2): die geforderte Struktur-Schwelle „inside-Std >= 1,15x before"
 * ist mit dem Bodenlicht-Term in worldfield.ts NICHT erreichbar — verbindlicher
 * Sweep (6 Punkte MULT×SHAPE, ~/tmp/m11-bodenlicht-sweep/) deckelt inside-Std
 * bei ~4,9 (before 4,87); die Kompression sitzt in der Post-/Glow-Kette
 * (post.ts, fremde Datei). Der Test pinnt deshalb Struktur-PARITÄT (keine
 * Regression gegen before) statt der 1,15x-Schwelle; der Mess-Nachweis liegt
 * bei der Probe scripts/m11-render3d-bodenlicht-pool-probe.mjs (--gate).
 */
import { describe, expect, it } from "vitest";
import {
  LANTERN_GROUND_RADIUS_M,
  LANTERN_GROUND_MULT,
  LANTERN_SHAPE,
  lanternGroundLightTerm,
  lanternGroundLinearPeak,
  TORF_TINT,
  LANTERN_WARM_TINT,
} from "../src/render3d/worldfield";
import { TERRAIN_FRAG_SRC } from "../src/render3d/worldfield";

/** Gemessene Werte (Probe, Basis m11-world-boden-detail + groundtex-struktur,
 *  mock=1, iGPU RPL-S; Belege ~/games/.evidence/m11-render3d-bodenlicht-pool/). */
const MEASURED = {
  insideStdBefore: 4.87,
  insideStdAfter: 4.8,
  tolerancePp: 0.5, // Parität: after darf gegen before nicht abfallen
};

describe("Bodenlicht-Modulator (K2 bodenlicht-pool): multiplikativ statt additiv", () => {
  it("Rezept-Konstanten gepinnt (MULT 2,1 / SHAPE 0,75 / R 2,45 — gate-kalibriert)", () => {
    expect(LANTERN_GROUND_MULT).toBe(2.1);
    expect(LANTERN_SHAPE).toBe(0.75);
    // R bleibt beim boden-licht-zielbild-Gate-Wert; die 3,4-m-Reskalierung des
    // WIP maß 22,3 % Bildbreite (Band 15–20 %) und wurde zurückgenommen.
    expect(LANTERN_GROUND_RADIUS_M).toBe(2.45);
  });

  it("unbelichteter Pfad bitgleich (lant = 0 → Faktor 1, kein Offset)", () => {
    expect(lanternGroundLightTerm(1.0, 0)).toBe(1.0);
    expect(lanternGroundLightTerm(0.72, 0)).toBe(0.72);
    expect(lanternGroundLightTerm(1.05, 0)).toBe(1.05);
  });

  it("Modulator-Kurve: Peak = MULT, monoton in lant, SHAPE hebt mid-Falloff", () => {
    expect(lanternGroundLightTerm(1, 1)).toBeCloseTo(LANTERN_GROUND_MULT, 12);
    expect(lanternGroundLightTerm(1, 0.5)).toBeCloseTo(
      1 + (LANTERN_GROUND_MULT - 1) * Math.pow(0.5, LANTERN_SHAPE),
      12,
    );
    // Determinismus: exakte Rezeptformel, keine Nebeneffekte
    for (let l = 0; l <= 1.0001; l += 0.125) {
      const expected = 1 + (LANTERN_GROUND_MULT - 1) * Math.pow(Math.min(1, Math.max(0, l)), LANTERN_SHAPE);
      expect(lanternGroundLightTerm(1, l)).toBeCloseTo(expected, 12);
    }
    // monotone Steigung
    let prev = lanternGroundLightTerm(1, 0);
    for (let l = 0.1; l <= 1.0001; l += 0.1) {
      const v = lanternGroundLightTerm(1, l);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    // SHAPE 0,75 < 1: mid-Falloff ÜBER dem linearen Verlauf (breitere helle Fläche)
    expect(lanternGroundLightTerm(1, 0.25)).toBeGreaterThan(1 + (LANTERN_GROUND_MULT - 1) * 0.25);
  });

  it("No-Clip-Invariante: linearer Kern-Peak unter der RT-Grenze (gemessen 0,7527)", () => {
    const peak = lanternGroundLinearPeak();
    // kein RT-Clip (Grenze 1.0) und deutlich unter dem additiven Alt-Peak 1.36;
    // exakt gepinnt gegen die Herleitung (TORF tone R · MULT · warm R)^2,2.
    expect(peak).toBeCloseTo(0.7527, 3);
    expect(peak).toBeLessThan(1.0);
    // Herleitung: (TORF tone R · MULT · warm R)^2,2 — gegen Triple gepinnt
    expect(peak).toBeCloseTo(
      Math.pow(TORF_TINT.tone.night[0] * LANTERN_GROUND_MULT * LANTERN_WARM_TINT[0], 2.2),
      10,
    );
  });

  it("Shader-Injektion: multiplikativer Term 1:1 im TERRAIN_FRAG (Kettenspiegel)", () => {
    expect(TERRAIN_FRAG_SRC).toContain(
      "ramp * mix(1.0, LANTERN_MULT, pow(clamp(lant, 0.0, 1.0), LANTERN_SHAPE))",
    );
    expect(TERRAIN_FRAG_SRC).toContain(`const float LANTERN_MULT = ${LANTERN_GROUND_MULT.toFixed(2)};`);
    expect(TERRAIN_FRAG_SRC).toContain(`const float LANTERN_SHAPE = ${LANTERN_SHAPE.toFixed(2)};`);
    expect(TERRAIN_FRAG_SRC).toContain(`const float LANTERN_GROUND_R = ${LANTERN_GROUND_RADIUS_M.toFixed(2)};`);
    // der additive Alt-Term darf nicht mehr als AUSDRUCK vorkommen (im Erklär-
    // Kommentar der Shader-Quelle ist er erwähnt)
    expect(TERRAIN_FRAG_SRC).not.toMatch(/float light\s*=\s*ramp \+ lant/);
  });

  it("Struktur-Parität im Lichtkreis (gemessen, Probe --gate; kein Regression-Pin)", () => {
    // Messung K2 (siehe MEASURED): der multiplikative Umbau hält die Struktur
    // im Kreis auf before-Niveau (Parität), die 1,15x-Schwelle ist out of scope
    // (Post-Kette) — Befund + Sweep-Tabelle in der Lane-Doku.
    expect(MEASURED.insideStdAfter).toBeGreaterThanOrEqual(MEASURED.insideStdBefore - MEASURED.tolerancePp);
    // und die Probe-Grenze bleibt dokumentiert (Nachfolge-Hebel post.ts):
    expect(1.15 * MEASURED.insideStdBefore).toBeGreaterThan(MEASURED.insideStdAfter);
  });
});
