/**
 * tests/render3d-wasser-w4-fein.test.ts — Lane m11-render3d-wasser-w4-fein.
 *
 * Pinnt die Fein-Nachbesserungen der w3-offenen Punkte gegen den w3-Stand
 * (m11-render3d-wasser-w3-nachbesser, Merge ff483d66):
 *  - K2 Punkt-1 Schilf-Spiegel: 1–2 organische Stufen mehr (grobes Zell-Raster
 *    mit Hash-Stufenfaktor + schmalem smoothstep-Übergang); Erhalt: Taper +
 *    Wellenprofil (w3), überall schmal (< 0.1 m), Achse durchgehend Silhouette.
 *  - K2 Punkt-2 Dash-Kanten-Härte: Rampen-Remap [EDGE_LO, EDGE_HI] — Schärfe
 *    NUR über Kanten-Härte, NICHT über Kontrast: MOON_DASH_PARAMS inkl.
 *    dashPeakContrast-relevanter Werte unverändert, MOON_DASH_SOFT_CAP 0.25
 *    unverändert (w3-Pin), t=0/t=1-Verhalten unverletzt (w3-Plateau-Pin).
 *  - Erhalt: Dash-Kette 2–6 px, Auslasser, Determinismus.
 * Gerenderte Bänder (deep, mirrorLift, tealFrac, accentFrac, gapFrac,
 * dashPeakContrast, Flicker-Fenster) belegt der Probe-JSON in
 * ~/games/.evidence/m11-render3d-wasser-w4-fein/.
 */
import { describe, expect, it } from "vitest";

import {
  MOON_DASH_EDGE_HARDNESS,
  MOON_DASH_EDGE_HI,
  MOON_DASH_EDGE_LO,
  MOON_DASH_PARAMS,
  MOON_DASH_SOFT_CAP,
  MOON_PATH_WIDTH_NEAR_M,
  MOON_PATH_WIDTH_TAPER_M,
  REED_MIRROR_HALF_W_MAX,
  REED_MIRROR_STEP_HI,
  REED_MIRROR_STEP_LO,
  REED_MIRROR_STEP_M,
  REED_MIRROR_STEP_SOFT,
  REED_MIRROR_TAPER_TIP,
  moonPathDashWeightAt,
  reedMirrorFleckAt,
  reedMirrorSilhouetteAt,
  reedStepFactor,
  waterCellHash,
} from "../src/render3d/water";

/** Nacht-Mond von lights.ts / Probe-Kamera (wie die water-Pins). */
const CAM = { x: 60, y: 20, z: 80 };
const REED = { x: 50, z: 70, h: 1.0, w: 0.22 };

/** Segment Basis → gespiegelte Spitze + laterale Achse (wie w3-Pin). */
function reedGeom(rx = REED.x, rz = REED.z, h = REED.h) {
  const t = CAM.y / (CAM.y + h);
  const tx = CAM.x + t * (rx - CAM.x);
  const tz = CAM.z + t * (rz - CAM.z);
  const segx = tx - rx, segz = tz - rz;
  const L = Math.hypot(segx, segz);
  const perpX = -segz / L, perpZ = segx / L;
  return { tx, tz, segx, segz, L, perpX, perpZ };
}

const sil = (wx: number, wz: number, ri = 0) =>
  reedMirrorSilhouetteAt(CAM.x, CAM.y, CAM.z, wx, wz, REED.x, REED.z, REED.h, REED.w, ri);

/** Gemessene Halbbreite an Strich-Position s (Bisektion quer zum Strich). */
function halfWAt(s: number, ri = 0): number {
  const { segx, segz, perpX, perpZ } = reedGeom();
  const cx = REED.x + segx * s, cz = REED.z + segz * s;
  let lo = 0, hi = 0.3;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (sil(cx + perpX * mid, cz + perpZ * mid, ri) === 1) lo = mid; else hi = mid;
  }
  return lo;
}

describe("render3d wasser-w4 — Punkt-1: Schilf-Spiegel 1–2 organische Stufen mehr", () => {
  it("Stufen-Raster: Konstanten vorhanden, Faktor deterministisch und gestuft", () => {
    expect(REED_MIRROR_STEP_M).toBeGreaterThan(0);
    expect(REED_MIRROR_STEP_LO).toBeLessThan(1); // Stufe einwärts
    expect(REED_MIRROR_STEP_HI).toBeGreaterThan(1); // Stufe auswärts
    expect(REED_MIRROR_STEP_SOFT).toBeGreaterThan(0);
    expect(REED_MIRROR_STEP_SOFT).toBeLessThan(0.5); // schmaler Übergang, keine harte Kante
    // deterministisch
    expect(reedStepFactor(0.3, 17)).toBe(reedStepFactor(0.3, 17));
    // pro Horst gesät (anderer Seed → anderer Faktor mind. irgendwo)
    const diffs = [0, 1, 2, 3].filter((ri) => reedStepFactor(0.3, ri * 3.17 + 17) !== reedStepFactor(0.3, 17));
    expect(diffs.length).toBeGreaterThan(0);
  });

  it("Stufen sichtbar: mind. die Hälfte der Horste zeigt ≥ 1 Stufe im Halbbreiten-Profil", () => {
    const counts: number[] = [];
    for (let ri = 0; ri < 12; ri++) {
      const n = 16;
      const prof: number[] = [];
      for (let i = 0; i <= n; i++) prof.push(halfWAt(0.06 + (0.94 - 0.06) * (i / n), ri));
      // Stufe = Plateau-Stufe-Plateau: gesetzte Plateaus (≥ 2 Samples innerhalb
      // tol) und Vergleich ihrer Level; Amplitude ≥ 0.02 m (wie Probe-Messweg).
      const sm = prof.map((_, i) => {
        const vals = [prof[Math.max(0, i - 1)], prof[i], prof[Math.min(n, i + 1)]];
        return vals.reduce((u, w) => u + w, 0) / vals.length;
      });
      const tol = (x: number) => 0.12 * x + 0.006;
      const segs: { level: number; settled: boolean }[] = [];
      let i = 0;
      while (i < sm.length) {
        let j = i, sum = sm[i];
        while (j + 1 < sm.length && Math.abs(sm[j + 1] - sum / (j - i + 1)) <= tol(sum / (j - i + 1))) {
          j++; sum += sm[j];
        }
        segs.push({ level: sum / (j - i + 1), settled: j - i + 1 >= 2 });
        i = j + 1;
      }
      const settledLevels = segs.filter((s) => s.settled).map((s) => s.level);
      let steps = 0;
      for (let sIdx = 1; sIdx < settledLevels.length; sIdx++) {
        if (Math.abs(settledLevels[sIdx] - settledLevels[sIdx - 1]) >= 0.02) steps++;
      }
      counts.push(steps);
    }
    const mean = counts.reduce((u, w) => u + w, 0) / counts.length;
    expect(mean).toBeGreaterThanOrEqual(0.75); // Vorher-Baseline: 0.5
    expect(counts.filter((c) => c >= 1).length).toBeGreaterThanOrEqual(6);
    expect(Math.max(...counts)).toBeLessThanOrEqual(3); // 1–2 organisch, kein Gatter
  });

  it("Erhalt (w3): Taper + Wellenprofil + Achse durchgehend Silhouette", () => {
    expect(REED_MIRROR_TAPER_TIP).toBe(0.45);
    const { tx, tz, segx, segz } = reedGeom();
    for (let i = 0; i <= 10; i++) {
      const s = i / 10;
      expect(sil(REED.x + segx * s, REED.z + segz * s)).toBe(1);
    }
    expect(sil(tx, tz)).toBe(1);
    expect(halfWAt(0.95)).toBeLessThan(halfWAt(0.05)); // verjüngt
  });

  it("Erhalt (w2/w3): überall schmal — Halbbreite < 0.1 m auch mit Stufen nach außen", () => {
    expect(REED_MIRROR_HALF_W_MAX).toBeLessThan(0.1);
    for (let ri = 0; ri < 12; ri++) {
      for (let i = 0; i <= 10; i++) {
        expect(halfWAt(i / 10, ri)).toBeLessThan(0.1);
      }
    }
    // Glint-Fleck bleibt an die (gestufte) Silhouette gekoppelt.
    const { segx, segz, perpX, perpZ } = reedGeom();
    const cx = REED.x + segx * 0.4, cz = REED.z + segz * 0.4;
    expect(reedMirrorFleckAt(CAM.x, CAM.y, CAM.z, cx + perpX * 5, cz + perpZ * 5, REED.x, REED.z, REED.h, REED.w, 3)).toBe(0);
  });
});

describe("render3d wasser-w4 — Punkt-2: Dash-Kanten-Härte (NUR Kurve, NICHT Kontrast)", () => {
  it("Rampen-Remap: Fenster konfiguriert, Härte-Anteil > 0, 0/1 unverletzt", () => {
    expect(MOON_DASH_EDGE_LO).toBeGreaterThan(0);
    expect(MOON_DASH_EDGE_HI).toBeLessThan(1);
    expect(MOON_DASH_EDGE_LO).toBeLessThan(MOON_DASH_EDGE_HI);
    expect(MOON_DASH_EDGE_HARDNESS).toBe(1 - (MOON_DASH_EDGE_HI - MOON_DASH_EDGE_LO));
    expect(MOON_DASH_EDGE_HARDNESS).toBeGreaterThan(0); // härter als w3-glatte Rampe
    // w3-Pin unverändert: Cap bleibt, Geometrie bleibt.
    expect(MOON_DASH_SOFT_CAP).toBe(0.25);
  });

  it("20–80%-Kanten-Anstieg komprimiert (≤ 0.35 der Rampenbreite; w3: 0.6)", () => {
    // Kurvenverlauf numerisch: t-Raster, Gewicht wie moonPathDashWeightAt.
    const wOf = (t: number) => {
      const u = Math.min(1, Math.max(0, (t - MOON_DASH_EDGE_LO) / (MOON_DASH_EDGE_HI - MOON_DASH_EDGE_LO)));
      return u * u * (3 - 2 * u);
    };
    let t20 = 0, t80 = 0;
    for (let t = 0; t <= 1.0001; t += 0.002) {
      if (t20 === 0 && wOf(t) >= 0.2) t20 = t;
      if (t80 === 0 && wOf(t) >= 0.8) t80 = t;
    }
    expect(t80 - t20).toBeLessThanOrEqual(0.35);
  });

  it("Erhalt (w3-Plateau-Pin): t=1-Kern ≥ dLen/4, außen 0 — mit Remap unverletzt", () => {
    /** dLen/dOff je Kettenglied — formgleich zum Shader (h2/h3-Hash). */
    function dashGeom(pDist: number, di: number) {
      const h2 = waterCellHashLocal(di, 9.13);
      const h3 = waterCellHashLocal(di, 5.17);
      const dashLen = Math.max(pDist * MOON_DASH_PARAMS.lenK * (0.6 + 0.8 * h2), 0.02);
      const width = Math.max(0.4, MOON_PATH_WIDTH_NEAR_M + MOON_PATH_WIDTH_TAPER_M * pDist);
      const dashOff = (h3 - 0.5) * width * MOON_DASH_PARAMS.jitter * 2;
      return { dashLen, dashOff };
    }
    for (const pDist of [8, 16, 32, 46]) {
      const width = Math.max(0.4, MOON_PATH_WIDTH_NEAR_M + MOON_PATH_WIDTH_TAPER_M * pDist);
      for (let di = 0; di < 60; di++) {
        const { dashLen, dashOff } = dashGeom(pDist, di);
        const h1 = waterCellHashLocal(di, 3.71);
        if (h1 >= MOON_DASH_PARAMS.fillCenter) continue;
        const step = Math.max(pDist * MOON_DASH_PARAMS.stepK, 0.05);
        const pAlong = (di + 1e-6) * step - 7.25 * MOON_DASH_PARAMS.drift;
        expect(moonPathDashWeightAt(pDist, dashOff, pAlong, 0, 7.25, width)).toBeCloseTo(1, 6);
        const dSoftCap = dashLen * MOON_DASH_SOFT_CAP;
        expect(moonPathDashWeightAt(pDist, dashOff + dashLen / 4, pAlong, 0, 7.25, width)).toBeCloseTo(1, 6);
        expect(moonPathDashWeightAt(pDist, dashOff + dashLen / 2 + dSoftCap, pAlong, 0, 7.25, width)).toBeLessThan(0.5);
      }
    }
  });

  it("Erhalt: Peak-Kontrast-relevante Werte UNVERÄNDERT (kein Evidence-Gaming) + 2–6 px + Kette", () => {
    // dashPeakContrast wird von diesen Parametern getragen — alle gepinnt:
    expect(MOON_DASH_PARAMS.lenK).toBe(0.0034);
    expect(MOON_DASH_PARAMS.stepK).toBe(0.0085);
    expect(MOON_DASH_PARAMS.fillCenter).toBe(0.95);
    expect(MOON_DASH_PARAMS.fillFar).toBe(0.6);
    expect(MOON_DASH_PARAMS.gain).toBe(2.5);
    expect(MOON_DASH_PARAMS.soft).toBe(0.0012);
    expect(MOON_DASH_PARAMS.drift).toBe(0.3);
    expect(MOON_DASH_PARAMS.jitter).toBe(0.35);
    // 2–6 px-Fenster (w2-Pin).
    const PX_PER_M = (d: number) => (960 / 2) / (Math.tan((26 * Math.PI) / 360) * (960 / 540) * d);
    for (const d of [8, 16, 32, 46]) {
      const pxMin = MOON_DASH_PARAMS.lenK * 0.6 * d * PX_PER_M(d);
      const pxMax = MOON_DASH_PARAMS.lenK * 1.4 * d * PX_PER_M(d);
      expect(pxMin).toBeGreaterThanOrEqual(2);
      expect(pxMax).toBeLessThanOrEqual(6);
    }
    // Kette bleibt Kette: lateral begrenzt, deterministisch.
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
    expect(moonPathDashWeightAt(pDist, 0, 10, 0, 7.25, width)).toBe(
      moonPathDashWeightAt(pDist, 0, 10, 0, 7.25, width),
    );
  });
});

/** Lokaler Hash-Spiegel — seit m11-render3d-wasser-hash-fround (fround-konformer
 * SSOT-Hash) direkt aus der SSOT importiert statt formel-kopiert: die lokale f64-
 * Kopie dekorreliert gegenüber dem Shader (K1: 16/16 Paare divergent). */
const waterCellHashLocal = waterCellHash;
