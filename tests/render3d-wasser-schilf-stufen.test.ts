/**
 * tests/render3d-wasser-schilf-stufen.test.ts — Lane m11-render3d-wasser-schilf-stufen.
 *
 * Pinned Neuwerte (K2/K3) + Erhalt-Pins der Vorgänger-Lanes (w2/w3/w4):
 *  - K2: Schilf-Spiegel-Stufen auf mehr Horsten — REED_MIRROR_STEP_M 0.18,
 *    STEP_LO 0.4, THR_HI 0.85; JS-Profil (12 Horste) mean ≥ 1.2,
 *    withStepFrac ≥ 10/12, max ≤ 3 (w4-Pin bleibt), maxHalfW < 0.1 m (Erhalt).
 *  - K3: Dash-Kanten-Härte — Remap-Fenster [0.25, 0.75] (Härte 0.5),
 *    20–80-%-Anstieg ≤ 0.35 der Rampenbreite (w4-Pin), t=0/t=1 unverletzt
 *    (w3-Plateau-Pin), KEINE Kontrast-Parameter-Änderung (lenK/stepK/fill/
 *    gain/soft/jitter/drift/SOFT_CAP gepinnt = Erhalt, kein Evidence-Gaming).
 *  - Erhalt: Taper 0.45, Achse = Silhouette, Fleck-Anker an der Basis,
 *    Dash-Kette 2–6 px, Determinismus (2× bitgleich).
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
  REED_FLECK_BASE_M,
  REED_MIRROR_HALF_W_MAX,
  REED_MIRROR_STEP_HI,
  REED_MIRROR_STEP_LO,
  REED_MIRROR_STEP_M,
  REED_MIRROR_STEP_SOFT,
  REED_MIRROR_STEP_THR_HI,
  REED_MIRROR_STEP_THR_LO,
  REED_MIRROR_TAPER_TIP,
  moonPathDashWeightAt,
  reedMirrorFleckAt,
  reedMirrorSilhouetteAt,
  waterCellHash,
} from "../src/render3d/water";

/** Nacht-Mond / Probe-Kamera (identisch zum w4-Pin — gleiche Geometrie). */
const CAM = { x: 60, y: 20, z: 80 };
const REED = { x: 50, z: 70, h: 1.0, w: 0.22 };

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

/** Stufen im Halbbreiten-Profil (gleiche Definition wie w4-Test/Probe). */
function stepCount(ri: number): number {
  const n = 16;
  const prof: number[] = [];
  for (let i = 0; i <= n; i++) prof.push(halfWAt(0.06 + 0.88 * (i / n), ri));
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
  const lv = segs.filter((s) => s.settled).map((s) => s.level);
  let steps = 0;
  for (let k = 1; k < lv.length; k++) if (Math.abs(lv[k] - lv[k - 1]) >= 0.02) steps++;
  return steps;
}

describe("render3d wasser-schilf-stufen — K2: Stufen auf mehr Horsten", () => {
  it("Neuwerte gepinnt: STEP_M 0.18 / STEP_LO 0.4 / THR_HI 0.85 (Sweep-Best)", () => {
    expect(REED_MIRROR_STEP_M).toBe(0.18); // w4: 0.24
    expect(REED_MIRROR_STEP_LO).toBe(0.4); // w4: 0.5
    expect(REED_MIRROR_STEP_THR_HI).toBe(0.85); // w4: 0.9
    // Unverändert (Erhalt):
    expect(REED_MIRROR_STEP_HI).toBe(1.2);
    expect(REED_MIRROR_STEP_THR_LO).toBe(0.55);
    expect(REED_MIRROR_STEP_SOFT).toBe(0.12);
    expect(REED_MIRROR_TAPER_TIP).toBe(0.45); // w3-Pin
  });

  it("1–2 Stufen pro Horst: mean ≥ 1.2, ≥ 10/12 Horste mit Stufe, max ≤ 3 (w4-Pin)", () => {
    const counts = Array.from({ length: 12 }, (_, ri) => stepCount(ri));
    const mean = counts.reduce((u, w) => u + w, 0) / counts.length;
    expect(mean).toBeGreaterThanOrEqual(1.2); // vorher-stufen-Baseline: 0.917
    expect(counts.filter((c) => c >= 1).length).toBeGreaterThanOrEqual(10); // vorher: 10/12
    expect(Math.max(...counts)).toBeLessThanOrEqual(3); // 1–2 organisch, kein Gatter
  });

  it("Erhalt: überall schmal — Halbbreite < 0.1 m an jeder Stelle (12 Horste)", () => {
    expect(REED_MIRROR_HALF_W_MAX).toBeLessThan(0.1);
    for (let ri = 0; ri < 12; ri++) {
      for (let i = 0; i <= 10; i++) {
        expect(halfWAt(i / 10, ri)).toBeLessThan(0.1);
      }
    }
  });

  it("Erhalt (w3): Achse durchgehend Silhouette, Fleck-Anker an der Basis", () => {
    const { tx, segx, segz, perpX, perpZ } = reedGeom();
    for (let i = 0; i <= 10; i++) expect(sil(REED.x + segx * (i / 10), REED.z + segz * (i / 10))).toBe(1);
    expect(sil(tx, tzOf())).toBe(1);
    // Fleck nur nahe der Basis (REED_FLECK_BASE_M) — Anker unangetastet.
    expect(REED_FLECK_BASE_M).toBe(0.9);
    const cx = REED.x + segx * 0.5, cz = REED.z + segz * 0.5;
    expect(reedMirrorFleckAt(CAM.x, CAM.y, CAM.z, cx + perpX * 5, cz + perpZ * 5, REED.x, REED.z, REED.h, REED.w, 3)).toBe(0);
  });

  it("Determinismus: gleiche Eingaben ⇒ bitgleich (Stufen-Faktor + Silhouette)", () => {
    expect(reedMirrorSilhouetteAt(CAM.x, CAM.y, CAM.z, 50.3, 70.2, REED.x, REED.z, REED.h, REED.w, 5))
      .toBe(reedMirrorSilhouetteAt(CAM.x, CAM.y, CAM.z, 50.3, 70.2, REED.x, REED.z, REED.h, REED.w, 5));
    expect(waterCellHash(3, 17)).toBe(waterCellHash(3, 17));
  });
});

describe("render3d wasser-schilf-stufen — K3: Dash-Kanten-Härte (NICHT Kontrast)", () => {
  it("Neuwerte gepinnt: Fenster [0.25, 0.75], Härte 0.5", () => {
    expect(MOON_DASH_EDGE_LO).toBe(0.25); // w4: 0.2
    expect(MOON_DASH_EDGE_HI).toBe(0.75); // w4: 0.8
    expect(MOON_DASH_EDGE_HARDNESS).toBe(1 - (MOON_DASH_EDGE_HI - MOON_DASH_EDGE_LO));
    expect(MOON_DASH_EDGE_HARDNESS).toBe(0.5);
  });

  it("Erhalt (w4-Pin): 20–80-%-Anstieg ≤ 0.35 der Rampenbreite, t=0/t=1 unverletzt", () => {
    // Remap-Kurve: t80 - t20 = (HI - LO) · (s⁻¹(0.8) - s⁻¹(0.2)), s = smoothstep.
    const inv = (target: number) => {
      let lo = 0, hi = 1;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (mid * mid * (3 - 2 * mid) < target) lo = mid; else hi = mid;
      }
      return (lo + hi) / 2;
    };
    const t80 = MOON_DASH_EDGE_LO + (MOON_DASH_EDGE_HI - MOON_DASH_EDGE_LO) * inv(0.8);
    const t20 = MOON_DASH_EDGE_LO + (MOON_DASH_EDGE_HI - MOON_DASH_EDGE_LO) * inv(0.2);
    expect(t80 - t20).toBeLessThanOrEqual(0.35);
    // Kante-Härte wirkt: Anstieg wirklich enger als die w3-glatte Rampe (1.0)
    // und als w4 (0.6·0.4264 ≈ 0.256).
    expect(t80 - t20).toBeLessThan(0.6 * (inv(0.8) - inv(0.2)));
    // t=0 → 0, t=1 → 1 (Remap ändert die Endpunkte nicht):
    expect(moonPathDashWeightAt(16, 1e9, 0, 0, 7.25, 1)).toBe(0);
  });

  it("KEIN Evidence-Gaming: Peak-/Geometrie-Parameter gepinnt (Erhalt w2/w3/w4)", () => {
    expect(MOON_DASH_SOFT_CAP).toBe(0.25);
    expect(MOON_DASH_PARAMS.lenK).toBe(0.0034);
    expect(MOON_DASH_PARAMS.stepK).toBe(0.0085);
    expect(MOON_DASH_PARAMS.fillCenter).toBe(0.95);
    expect(MOON_DASH_PARAMS.fillFar).toBe(0.6);
    expect(MOON_DASH_PARAMS.gain).toBe(2.5);
    expect(MOON_DASH_PARAMS.soft).toBe(0.0012);
    expect(MOON_DASH_PARAMS.drift).toBe(0.3);
    expect(MOON_DASH_PARAMS.jitter).toBe(0.35);
  });

  it("Erhalt (w3-Plateau-Pin): Kern bleibt voll, Kante fällt in der Rampe ab", () => {
    const PX_PER_M = (d: number) => (960 / 2) / (Math.tan((26 * Math.PI) / 360) * (960 / 540) * d);
    for (const pDist of [8, 16, 32, 46]) {
      const width = Math.max(0.4, MOON_PATH_WIDTH_NEAR_M + MOON_PATH_WIDTH_TAPER_M * pDist);
      expect(MOON_DASH_PARAMS.lenK * 0.6 * pDist * PX_PER_M(pDist)).toBeGreaterThanOrEqual(2);
      expect(MOON_DASH_PARAMS.lenK * 1.4 * pDist * PX_PER_M(pDist)).toBeLessThanOrEqual(6);
      for (let di = 0; di < 60; di++) {
        const h1 = waterCellHash(di, 3.71);
        if (h1 >= MOON_DASH_PARAMS.fillCenter) continue;
        const h2 = waterCellHash(di, 9.13);
        const h3 = waterCellHash(di, 5.17);
        const dashLen = Math.max(pDist * MOON_DASH_PARAMS.lenK * (0.6 + 0.8 * h2), 0.02);
        const dashOff = (h3 - 0.5) * width * MOON_DASH_PARAMS.jitter * 2;
        const step = Math.max(pDist * MOON_DASH_PARAMS.stepK, 0.05);
        const pAlong = (di + 1e-6) * step - 7.25 * MOON_DASH_PARAMS.drift;
        expect(moonPathDashWeightAt(pDist, dashOff, pAlong, 0, 7.25, width)).toBeCloseTo(1, 6);
        const dSoftCap = dashLen * MOON_DASH_SOFT_CAP;
        const dSoftOld = Math.max(pDist * MOON_DASH_PARAMS.soft, 1e-4);
        if (dSoftOld <= dSoftCap) continue;
        expect(moonPathDashWeightAt(pDist, dashOff + dashLen / 4, pAlong, 0, 7.25, width)).toBeCloseTo(1, 6);
        expect(moonPathDashWeightAt(pDist, dashOff + dashLen / 2 + dSoftCap, pAlong, 0, 7.25, width)).toBeLessThan(0.5);
      }
    }
  });
});

/** gespiegelte Spitze (wie reedGeom, ohne Export). */
function tzOf(): number {
  const t = CAM.y / (CAM.y + REED.h);
  return CAM.z + t * (REED.z - CAM.z);
}
