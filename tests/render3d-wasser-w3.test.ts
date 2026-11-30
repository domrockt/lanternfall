/**
 * tests/render3d-wasser-w3.test.ts — Lane m11-render3d-wasser-w3-nachbesser.
 *
 * Pinnt die drei art-director-Nachbesserungen aus dem w2-K5-Urteil (4/5 PASS,
 * Backlog ①②③) gegen den k6fix3-Stand (mondpfad-spiegel, d6f14ff7):
 *  - K2 ① Mondpfad-Dashes: Weichkanten-Cap (Plateau-Garantie) — oberste zwei
 *    Dashes an die Crispness der unteren angleichen; Kette bleibt Kette.
 *  - K3 ② Schilf-Spiegel: organische Horst-Form statt „Kasten".
 *  - K4 ③ Kap-Ellipse-Glow-Kante: 1 Stufe härter (Kap + Stummel bleiben).
 * Erhalt-Bänder (Vorgänger-Lanes) werden soweit unit-testbar mitgepinnt;
 * gerenderte Bänder (deep meanLum, tealFrac, mirrorLift, accentFrac) belegt
 * der Probe-JSON in ~/games/.evidence/m11-render3d-wasser-w3-nachbesser/.
 */
import { describe, expect, it } from "vitest";

import {
  MOON_DASH_PARAMS,
  MOON_DASH_SOFT_CAP,
  MOON_PATH_WIDTH_NEAR_M,
  MOON_PATH_WIDTH_TAPER_M,
  moonPathDashWeightAt,
  waterCellHash,
} from "../src/render3d/water";

/** Nacht-Mond von lights.ts / Probe-Kamera (wie die water-Pins). */
const CAM = { x: 60, y: 20, z: 80 };

/**
 * Laterale Bildschirm-px je Welt-meter bei horizontaler Distanz d —
 * 960×540, fov 26° (Probe-Kamera).
 */
const PX_PER_M = (d: number) => (960 / 2) / (Math.tan((26 * Math.PI) / 360) * (960 / 540) * d);

describe("render3d wasser-w3 — K2: Dash-Weichkanten-Cap (w2-K5-①)", () => {
  /** dLen/dOff je Kettenglied — formgleich zum Shader (h2/h3-Hash). */
  function dashGeom(pDist: number, di: number) {
    const h2 = waterCellHash(di, 9.13);
    const h3 = waterCellHash(di, 5.17);
    const dashLen = Math.max(pDist * MOON_DASH_PARAMS.lenK * (0.6 + 0.8 * h2), 0.02);
    const width = Math.max(0.4, MOON_PATH_WIDTH_NEAR_M + MOON_PATH_WIDTH_TAPER_M * pDist);
    const dashOff = (h3 - 0.5) * width * MOON_DASH_PARAMS.jitter * 2;
    return { dashLen, dashOff, h2 };
  }

  it("Plateau-Garantie: jedes beleuchtete Glied hat einen t=1-Kern (≥ dLen/4)", () => {
    expect(MOON_DASH_SOFT_CAP).toBe(0.25);
    for (const pDist of [8, 16, 32, 46]) {
      const width = Math.max(0.4, MOON_PATH_WIDTH_NEAR_M + MOON_PATH_WIDTH_TAPER_M * pDist);
      for (let di = 0; di < 60; di++) {
        const { dashLen, dashOff, h2 } = dashGeom(pDist, di);
        // Fill-Hash: nur beleuchtete Glieder prüfen (h1 < fill).
        const h1 = waterCellHash(di, 3.71);
        const fill = MOON_DASH_PARAMS.fillCenter; // dc=0 (Glanzmitte)
        if (h1 >= fill) continue;
        // Ketten-Drift rausrechnen: dCoord = (pAlong + t·drift)/step soll genau
        // di sein (sonst liefern h1/h2/h3 nicht die geprüfte Kette). Epsilon
        // gegen Float-Rundung am floor (sonst di−1 bei exakter Kante).
        const step = Math.max(pDist * MOON_DASH_PARAMS.stepK, 0.05);
        const pAlong = (di + 1e-6) * step - 7.25 * MOON_DASH_PARAMS.drift;
        const wC = moonPathDashWeightAt(pDist, dashOff, pAlong, 0, 7.25, width);
        expect(wC).toBeCloseTo(1, 6); // Kern erreicht vollen Wert
        const dSoftCap = dashLen * MOON_DASH_SOFT_CAP;
        const dSoftOld = Math.max(pDist * MOON_DASH_PARAMS.soft, 1e-4);
        if (dSoftOld <= dSoftCap) continue; // Cap inaktiv → w2-Verhalten
        // Plateau-Halbbreite = dLen/2 − dSoft ≥ dLen/4: an der Kernkante ist
        // die Maske noch voll, erst außerhalb fällt sie ab.
        const wEdge = moonPathDashWeightAt(pDist, dashOff + dashLen / 4, pAlong, 0, 7.25, width);
        expect(wEdge).toBeCloseTo(1, 6);
        const wOut = moonPathDashWeightAt(pDist, dashOff + dashLen / 2 + dSoftCap, pAlong, 0, 7.25, width);
        expect(wOut).toBeLessThan(0.5); // Kante fällt innerhalb der (gecappten) Rampe ab
        void h2;
      }
    }
  });

  it("Erhalt: Dash-Kette bleibt Dash-Kette — 2–6 px, Auslasser, Versatz (w2-Pins)", () => {
    for (const d of [8, 16, 32, 46]) {
      const pxMin = MOON_DASH_PARAMS.lenK * 0.6 * d * PX_PER_M(d);
      const pxMax = MOON_DASH_PARAMS.lenK * 1.4 * d * PX_PER_M(d);
      expect(pxMin).toBeGreaterThanOrEqual(2);
      expect(pxMax).toBeLessThanOrEqual(6);
    }
    expect(MOON_DASH_PARAMS.stepK).toBe(0.0085); // Sweep-K5-Best, unverändert
    expect(MOON_DASH_PARAMS.fillCenter).toBeGreaterThan(MOON_DASH_PARAMS.fillFar);
    expect(MOON_DASH_PARAMS.gain).toBe(2.5); // gesättigt (after2-Sweep), unverändert
  });

  it("Erhalt: laterale Begrenzung hash-unabhängig (kurzer Strich, kein Blob)", () => {
    const pDist = 20;
    const width = Math.max(0.4, MOON_PATH_WIDTH_NEAR_M + MOON_PATH_WIDTH_TAPER_M * pDist);
    const dashLen = pDist * MOON_DASH_PARAMS.lenK;
    expect(
      moonPathDashWeightAt(
        pDist,
        width * MOON_DASH_PARAMS.jitter + dashLen * 0.5 + pDist * MOON_DASH_PARAMS.soft + 0.05,
        10, 0, 7.25, width,
      ),
    ).toBe(0);
    // Determinismus.
    expect(moonPathDashWeightAt(pDist, 0, 10, 0, 7.25, width)).toBe(
      moonPathDashWeightAt(pDist, 0, 10, 0, 7.25, width),
    );
  });
});
