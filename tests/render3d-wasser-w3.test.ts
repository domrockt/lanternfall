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
  MUSHROOM_CAP_EDGE_LO,
  MUSHROOM_CAP_ELONG,
  MUSHROOM_CAP_R_M,
  MUSHROOM_HALO,
  MUSHROOM_MIRROR_MIX,
  REED_MIRROR_ORGANIC_HI,
  REED_MIRROR_ORGANIC_LO,
  REED_MIRROR_TAPER_TIP,
  moonPathDashWeightAt,
  mushroomMirrorAt,
  mushroomStumpAt,
  reedMirrorFleckAt,
  reedMirrorSilhouetteAt,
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

describe("render3d wasser-w3 — K3: organische Schilf-Horst-Form (w2-K5-②)", () => {
  const REED = { x: 50, z: 70, h: 1.0, w: 0.22 };
  const sil = (wx: number, wz: number, ri = 0) =>
    reedMirrorSilhouetteAt(CAM.x, CAM.y, CAM.z, wx, wz, REED.x, REED.z, REED.h, REED.w, ri);
  /** Segment Basis → gespiegelte Spitze + laterale Achse. */
  function geom() {
    const t = CAM.y / (CAM.y + REED.h);
    const tx = CAM.x + t * (REED.x - CAM.x);
    const tz = CAM.z + t * (REED.z - CAM.z);
    const segx = tx - REED.x, segz = tz - REED.z;
    const L = Math.hypot(segx, segz);
    const perpX = -segz / L, perpZ = segx / L;
    return { tx, tz, segx, segz, L, perpX, perpZ };
  }
  /** Gemessene Halbbreite an Strich-Position s (Bisektion quer zum Strich). */
  function halfWAt(s: number, ri = 0): number {
    const { tx, tz, segx, segz, perpX, perpZ } = geom();
    const cx = REED.x + segx * s, cz = REED.z + segz * s;
    let lo = 0, hi = 0.3;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (sil(cx + perpX * mid, cz + perpZ * mid, ri) === 1) lo = mid; else hi = mid;
    }
    return lo;
  }

  it("Taper: Strich verjüngt sich zur Spitze, auf der Achse durchgehend 1", () => {
    expect(REED_MIRROR_TAPER_TIP).toBeLessThan(1);
    const { tx, tz, segx, segz } = geom();
    for (let i = 0; i <= 10; i++) {
      const s = i / 10;
      expect(sil(REED.x + segx * s, REED.z + segz * s)).toBe(1); // Achse = Silhouette
    }
    expect(sil(tx, tz)).toBe(1); // an der Spitze (w2-Pin-Absicht)
    const base = halfWAt(0.05);
    const tip = halfWAt(0.95);
    expect(tip).toBeLessThan(base); // verjüngt, kein Kasten
  });

  it("Wellenprofil: Kante variiert entlang des Strichs, überall schmal (< 0.1 m)", () => {
    expect(REED_MIRROR_ORGANIC_HI).toBeGreaterThan(REED_MIRROR_ORGANIC_LO);
    expect(REED_MIRROR_ORGANIC_LO).toBeGreaterThan(0);
    const widths: number[] = [];
    for (let i = 0; i <= 10; i++) widths.push(halfWAt(i / 10));
    expect(Math.max(...widths)).toBeLessThan(0.1); // schmal (w2-Punkt) bleibt
    expect(new Set(widths.map((w) => Math.round(w * 1000))).size).toBeGreaterThan(2); // organisch, kein Kasten
  });

  it("Deterministisch und pro Horst gesät (reedIndex ändert die Form)", () => {
    const { tx, tz, segx, segz, perpX, perpZ } = geom();
    const s = 0.4;
    const cx = REED.x + segx * s, cz = REED.z + segz * s;
    expect(sil(cx, cz)).toBe(sil(cx, cz)); // deterministisch
    // Anderer Horst (anderer Seed) → andere Kante (formgleich zum Shader-ri).
    const widths = [0, 1, 2, 3].map((ri) => halfWAt(s, ri));
    expect(new Set(widths.map((w) => Math.round(w * 1000))).size).toBeGreaterThan(1);
    // Glint-Fleck bleibt an die (neue) Silhouette gekoppelt.
    expect(reedMirrorFleckAt(CAM.x, CAM.y, CAM.z, cx + perpX * 5, cz + perpZ * 5, REED.x, REED.z, REED.h, REED.w, 3)).toBe(0);
  });
});

describe("render3d wasser-w3 — K4: Kap-Ellipse-Glow-Kante 1 Stufe härter (w2-K5-③)", () => {
  const MUSH = { x: 50, z: 70, h: 0.5 };
  const RX = 50.24390243902439; // Spiegelpunkt (wie w2-Pin)
  const RZ = 70.24390243902439;
  const at = (wx: number, wz: number) => mushroomMirrorAt(CAM.x, CAM.y, CAM.z, wx, wz, MUSH.x, MUSH.z, MUSH.h);

  it("Kantenprofil: Plateau im Kap-Inneren (volles Gewicht), Abfall komprimiert nach außen", () => {
    expect(MUSHROOM_CAP_EDGE_LO).toBeGreaterThan(0);
    expect(MUSHROOM_CAP_EDGE_LO).toBeLessThan(1);
    // Inneres (halber Radius): volles Plateau — vorher paraboloid (~0.75).
    const azLen = Math.hypot(RX - CAM.x, RZ - CAM.z);
    const perpX = -(RZ - CAM.z) / azLen;
    const perpZ = (RX - CAM.x) / azLen;
    expect(at(RX + perpX * MUSHROOM_CAP_R_M * 0.5, RZ + perpZ * MUSHROOM_CAP_R_M * 0.5)).toBeGreaterThan(0.99);
    // Am Rand (b): Kap-Anteil exakt 0, nur Rest-Halo — w2-Pin-Absicht unverändert.
    expect(at(RX + perpX * MUSHROOM_CAP_R_M, RZ + perpZ * MUSHROOM_CAP_R_M)).toBeLessThan(0.03);
    // Gestreckte Kante (a = b·elong): ebenfalls 0 + Halo.
    expect(at(RX - (RX - CAM.x) / azLen * MUSHROOM_CAP_R_M * MUSHROOM_CAP_ELONG, RZ - (RZ - CAM.z) / azLen * MUSHROOM_CAP_R_M * MUSHROOM_CAP_ELONG)).toBeLessThan(0.03);
    // Monoton (ufer-mondpfad-Pin-Absicht): Kern > Umgebung > fern.
    const w0 = at(RX, RZ);
    const w1 = at(51.2439024, 70.2439024);
    const w3 = at(53.2439024, 70.2439024);
    expect(w0).toBeGreaterThan(0.99);
    expect(w1).toBeLessThan(w0);
    expect(w3).toBeLessThan(w1);
    expect(w3).toBeLessThan(0.01);
  });

  it("Erhalt: keine Rückkehr zum Gauß-Smear (Halo/Mix unverändert) + Determinismus", () => {
    expect(MUSHROOM_HALO).toBe(0.02);
    expect(MUSHROOM_MIRROR_MIX).toBeLessThanOrEqual(0.6);
    expect(MUSHROOM_CAP_R_M).toBe(0.18);
    expect(MUSHROOM_CAP_ELONG).toBeGreaterThan(1.5);
    expect(at(RX, RZ)).toBe(at(RX, RZ)); // deterministisch
    // Stummel unverändert: dünne dunkle Linie R → Basis.
    const midX = (RX + MUSH.x) / 2, midZ = (RZ + MUSH.z) / 2;
    expect(mushroomStumpAt(CAM.x, CAM.y, CAM.z, midX, midZ, MUSH.x, MUSH.z, MUSH.h)).toBe(1);
    expect(mushroomStumpAt(CAM.x, CAM.y, CAM.z, midX + 0.2, midZ, MUSH.x, MUSH.z, MUSH.h)).toBe(0);
  });
});
