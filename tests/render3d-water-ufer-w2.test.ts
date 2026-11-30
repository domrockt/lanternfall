/**
 * tests/render3d-water-ufer-w2.test.ts — Lane m11-render3d-water-ufer-w2.
 *
 * Pinnt die drei Form-Fixes gegen die art-director-FAILs 3.3/5 der
 * ufer-mondpfad-Abnahme (docs/lanes/m11-render3d-water-ufer-mondpfad.md K4):
 *  - K2 Schilf-Spiegel: schmale dunkle Silhouetten-Striche + deterministische
 *    Glint-Flecken (uReeds, gleicher Weg wie setMushroomLights).
 *  - K3 Mondpfad-Dash-Kette: vertikale Kette kurzer horizontaler Dashes
 *    (2–6 px auf dem Schirm, lateral versetzt, Auslasser).
 *  - K4 Pilz-Spiegel: Kap-Ellipse + Stummel-Silhouette statt Gauß-Smear.
 * Die alten Pins (water-zielbild/-look/-anim/-glint/-mondpfad/ufer-mondpfad)
 * bleiben unangetastet und grün — dieser Test pinnt NUR die neuen Formen.
 */
import { afterEach, describe, expect, it } from "vitest";

import {
  MOON_DASH_PARAMS,
  MOON_PATH_WIDTH_NEAR_M,
  MOON_PATH_WIDTH_TAPER_M,
  MUSHROOM_CAP_ELONG,
  MUSHROOM_CAP_R_M,
  MUSHROOM_STUMP_MAX_M,
  MUSHROOM_STUMP_W_M,
  REED_MIRROR_FLECK_THR,
  REED_MIRROR_MAX,
  REED_MIRROR_VIS_EPS,
  REED_MIRROR_WIDTH_FACTOR,
  RIM_BLEND_THRESHOLD,
  moonPathDashWeightAt,
  mushroomMirrorAt,
  mushroomStumpAt,
  reedMirrorFleckAt,
  reedMirrorSilhouetteAt,
  setReedMirrorVisibility,
  waterCellHash,
} from "../src/render3d/water";

/** Nacht-Mond von lights.ts / Probe-Kamera (wie die water-Pins). */
const L = { x: -0.8, y: 0.3, z: -0.52 };
const CAM = { x: 60, y: 20, z: 80 };

/**
 * Laterale Bildschirm-px je Welt-meter bei horizontaler Distanz d —
 * 960×540, fov 26° (Probe-Kamera): tan(h) = tan(13°)·(960/540).
 */
const PX_PER_M = (d: number) => (960 / 2) / (Math.tan((26 * Math.PI) / 360) * (960 / 540) * d);

describe("render3d water ufer-w2 — Schilf-Spiegel (K2, #22581)", () => {
  const REED = { x: 50, z: 70, h: 1.0, w: 0.22 };

  it("Silhouette schmal: 1 im Strich, 0 seitlich, Halbweite = width·0.35 (< 0.1 m)", () => {
    // Punkt auf dem Segment Basis → gespiegelte Spitze (Mitte).
    const t = CAM.y / (CAM.y + REED.h);
    const tx = CAM.x + t * (REED.x - CAM.x);
    const tz = CAM.z + t * (REED.z - CAM.z);
    const mx = (REED.x + tx) / 2;
    const mz = (REED.z + tz) / 2;
    expect(reedMirrorSilhouetteAt(CAM.x, CAM.y, CAM.z, mx, mz, REED.x, REED.z, REED.h, REED.w)).toBe(1);
    // Seitlich außerhalb der Halbweite: 0 (schmal, art-director-Punkt 2).
    const azLen = Math.hypot(tx - REED.x, tz - REED.z);
    const perpX = -(tz - REED.z) / azLen;
    const perpZ = (tx - REED.x) / azLen;
    const halfW = Math.max(REED.w * REED_MIRROR_WIDTH_FACTOR, 0.02);
    expect(halfW).toBeLessThan(0.1);
    expect(
      reedMirrorSilhouetteAt(CAM.x, CAM.y, CAM.z, mx + perpX * (halfW + 0.05), mz + perpZ * (halfW + 0.05), REED.x, REED.z, REED.h, REED.w),
    ).toBe(0);
  });

  it("Spiegel-Strich endet an der gespiegelten Halm-Spitze (t = camY/(camY+h))", () => {
    const t = CAM.y / (CAM.y + REED.h);
    const tx = CAM.x + t * (REED.x - CAM.x);
    const tz = CAM.z + t * (REED.z - CAM.z);
    // An der Spitze: 1 (Strichende), deutlich darüber hinaus: 0.
    expect(reedMirrorSilhouetteAt(CAM.x, CAM.y, CAM.z, tx, tz, REED.x, REED.z, REED.h, REED.w)).toBe(1);
    const segL = Math.hypot(tx - REED.x, tz - REED.z);
    const ex = tx + ((tx - REED.x) / segL) * 0.5;
    const ez = tz + ((tz - REED.z) / segL) * 0.5;
    expect(reedMirrorSilhouetteAt(CAM.x, CAM.y, CAM.z, ex, ez, REED.x, REED.z, REED.h, REED.w)).toBe(0);
  });

  it("Glint-Flecken deterministisch, nur innerhalb der Silhouette, sparsam", () => {
    const t = CAM.y / (CAM.y + REED.h);
    const tx = CAM.x + t * (REED.x - CAM.x);
    const tz = CAM.z + t * (REED.z - CAM.z);
    const mx = (REED.x + tx) / 2;
    const mz = (REED.z + tz) / 2;
    const inSide = reedMirrorFleckAt(CAM.x, CAM.y, CAM.z, mx, mz, REED.x, REED.z, REED.h, REED.w, 3);
    expect(inSide).toBe(reedMirrorFleckAt(CAM.x, CAM.y, CAM.z, mx, mz, REED.x, REED.z, REED.h, REED.w, 3));
    expect(inSide).toBeGreaterThanOrEqual(0);
    expect(inSide).toBeLessThanOrEqual(1);
    // Außerhalb: immer 0 (Fleck nur im Strich).
    expect(
      reedMirrorFleckAt(CAM.x, CAM.y, CAM.z, mx + 5, mz, REED.x, REED.z, REED.h, REED.w, 3),
    ).toBe(0);
    // Sparsam: Schwelle > 0.5 (weniger als die Hälfte der Zellen glänzt).
    expect(REED_MIRROR_FLECK_THR).toBeGreaterThan(0.5);
  });

  it("Sparsame Akzente: Uniform-Kappe REED_MIRROR_MAX 16, schmal (Faktor < 0.5)", () => {
    expect(REED_MIRROR_MAX).toBe(16);
    expect(REED_MIRROR_WIDTH_FACTOR).toBeLessThan(0.5);
  });
});

describe("render3d water ufer-w2 — Mondpfad-Dash-Kette (K3, #22582)", () => {
  it("Dash-Länge 2–6 px auf dem Schirm — bei jeder Entfernung (entfernungs-kompensiert)", () => {
    for (const d of [8, 16, 32, 46]) {
      const width = Math.max(0.4, MOON_PATH_WIDTH_NEAR_M + MOON_PATH_WIDTH_TAPER_M * d);
      // Jitter-Faktor (0.6 + 0.8·h2) ∈ [0.6, 1.4) → px-Bereich:
      const pxMin = MOON_DASH_PARAMS.lenK * 0.6 * d * PX_PER_M(d);
      const pxMax = MOON_DASH_PARAMS.lenK * 1.4 * d * PX_PER_M(d);
      expect(pxMin).toBeGreaterThanOrEqual(2);
      expect(pxMax).toBeLessThanOrEqual(6);
      expect(width).toBeGreaterThanOrEqual(0.4); // Korridor bleibt, Form ändert sich
    }
  });

  it("Kette mit Auslassern und Versatz: nicht jedes Glied beleuchtet, Offsets variieren", () => {
    // fillFar < 1 → es gibt Hash-Werte mit Auslasser (present = 0).
    let lit = 0;
    let offVals = new Set<number>();
    for (let di = 0; di < 40; di++) {
      const pDist = 16;
      const pAlong = di * pDist * MOON_DASH_PARAMS.stepK;
      const w = moonPathDashWeightAt(pDist, 0, pAlong, 0, 7.25, 1.2);
      if (w > 0) lit++;
      const h3 = waterCellHash(di, 5.17);
      offVals.add(h3);
    }
    expect(lit).toBeLessThan(40); // Auslasser vorhanden (gebrochen, nicht Band)
    expect(offVals.size).toBeGreaterThan(30); // Versatz-Hash variiert je Glied
    // Dichte-Korridor: fillCenter ≥ fillFar, beide < 1.
    expect(MOON_DASH_PARAMS.fillCenter).toBeGreaterThan(MOON_DASH_PARAMS.fillFar);
    expect(MOON_DASH_PARAMS.fillFar).toBeLessThan(1);
  });

  it("Dash-Maske lateral begrenzt (kurzer Strich, kein Blob) und deterministisch", () => {
    const pDist = 20;
    const width = Math.max(0.4, MOON_PATH_WIDTH_NEAR_M + MOON_PATH_WIDTH_TAPER_M * pDist);
    const dashLen = pDist * MOON_DASH_PARAMS.lenK; // Meter lateral
    // Deutlich außerhalb des Strichs (aber im Korridor): 0 — kurzer Strich,
    // kein Blob. Punkt jenseits des MAXIMALEN Jitter-Offsets (width·jitter)
    // + halbe Dash-Länge + Anti-Alias-Puffer → hash-unabhängig 0 (bei K3-Abnahme
    // kollidierte der feste Punkt pAlong=10 mit neuem stepK zufällig mit einem
    // versetzten Glied — Sweep-K5: stepK 0.0085).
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

describe("render3d water ufer-w2 — Pilz-Spiegel: Kap-Ellipse + Stummel (K4, #22583)", () => {
  const MUSH = { x: 50, z: 70, h: 0.5 };
  // Spiegelpunkt (wie ufer-mondpfad-Pin): t = 20/20.5 → (50.2439, 70.2439).
  const RX = 50.24390243902439;
  const RZ = 70.24390243902439;

  it("Kap-Ellipse: 1 am Spiegelpunkt, 0 an der Ellipsenkante, Gauß-Smear weg", () => {
    expect(mushroomMirrorAt(CAM.x, CAM.y, CAM.z, RX, RZ, MUSH.x, MUSH.z, MUSH.h)).toBeGreaterThan(0.99);
    // Ellipsenkante lateral (b = 0.18 m): Kap-Anteil 0, nur Rest-Halo
    // (MUSHROOM_HALO 0.02 · Gauß am Ellipsenrand ≈ 0.02) — kein Smear mehr.
    const azLen = Math.hypot(RX - CAM.x, RZ - CAM.z);
    const perpX = -(RZ - CAM.z) / azLen;
    const perpZ = (RX - CAM.x) / azLen;
    const wEdge = mushroomMirrorAt(CAM.x, CAM.y, CAM.z, RX + perpX * MUSHROOM_CAP_R_M, RZ + perpZ * MUSHROOM_CAP_R_M, MUSH.x, MUSH.z, MUSH.h);
    expect(wEdge).toBeLessThan(0.03);
    // Ellipse in Sicht-Richtung GESTRECKT: Kante bei a = b·elong liegt weiter weg.
    const wStretch = mushroomMirrorAt(CAM.x, CAM.y, CAM.z, RX - (RX - CAM.x) / azLen * MUSHROOM_CAP_R_M * MUSHROOM_CAP_ELONG, RZ - (RZ - CAM.z) / azLen * MUSHROOM_CAP_R_M * MUSHROOM_CAP_ELONG, MUSH.x, MUSH.z, MUSH.h);
    expect(wStretch).toBeLessThan(0.03);
    expect(MUSHROOM_CAP_ELONG).toBeGreaterThan(1.5); // Foreshortening aktiv
  });

  it("Stummel-Silhouette: dünne dunkle Linie R → Pilz-Basis, schmal (≤ 0.1 m)", () => {
    expect(MUSHROOM_STUMP_W_M).toBeLessThanOrEqual(0.1);
    // Mitte des Stummels: 1; lateral daneben: 0.
    const midX = (RX + MUSH.x) / 2;
    const midZ = (RZ + MUSH.z) / 2;
    expect(mushroomStumpAt(CAM.x, CAM.y, CAM.z, midX, midZ, MUSH.x, MUSH.z, MUSH.h)).toBe(1);
    expect(mushroomStumpAt(CAM.x, CAM.y, CAM.z, midX + 0.2, midZ, MUSH.x, MUSH.z, MUSH.h)).toBe(0);
    // Der Stummel reicht NICHT über die Pilz-Basis hinaus.
    const beyondX = MUSH.x + (MUSH.x - RX) / Math.hypot(MUSH.x - RX, MUSH.z - RZ) * 0.5;
    const beyondZ = MUSH.z + (MUSH.z - RZ) / Math.hypot(MUSH.x - RX, MUSH.z - RZ) * 0.5;
    expect(mushroomStumpAt(CAM.x, CAM.y, CAM.z, beyondX, beyondZ, MUSH.x, MUSH.z, MUSH.h)).toBe(0);
    expect(mushroomStumpAt(CAM.x, CAM.y, CAM.z, midX, midZ, MUSH.x, MUSH.z, MUSH.h)).toBe(
      mushroomStumpAt(CAM.x, CAM.y, CAM.z, midX, midZ, MUSH.x, MUSH.z, MUSH.h),
    );
  });

  it("Stummel-Länge gekappt (MUSHROOM_STUMP_MAX_M) und deterministisch", () => {
    expect(MUSHROOM_STUMP_MAX_M).toBeLessThanOrEqual(1.5);
    // Weiter Pilz: Stummel endet an der Kappe, nicht an der Basis.
    const farMush = { x: 30, z: 50, h: 0.5 };
    const t = CAM.y / (CAM.y + farMush.h);
    const frx = CAM.x + t * (farMush.x - CAM.x);
    const frz = CAM.z + t * (farMush.z - CAM.z);
    expect(mushroomStumpAt(CAM.x, CAM.y, CAM.z, frx, frz, farMush.x, farMush.z, farMush.h)).toBe(1);
  });
});

/**
 * Sichtbarkeits-Semantik, Kompakt-Pins (Lane m11-wasser-reed-js-saum, K3):
 * ohne Kontext bleibt die Truth reine Geometrie (alle Pins oben unverändert),
 * mit Kontext greifen reedOn-Gate und Floor-Amplituden-Schwelle. Ausführliche
 * Semantik-Pins: tests/render3d-wasser-schilf-stufen.test.ts (K3-Block).
 */
describe("Schilf-Spiegel Sichtbarkeits-Semantik, Kompakt (reed-js-saum K3)", () => {
  const REED = { x: 50, z: 70, h: 1.0, w: 0.22 };
  const mid = () => {
    const t = CAM.y / (CAM.y + REED.h);
    return {
      mx: (REED.x + CAM.x + t * (REED.x - CAM.x)) / 2,
      mz: (REED.z + CAM.z + t * (REED.z - CAM.z)) / 2,
    };
  };
  const ctx = (depth: number, blend: number) => ({
    depthAt: () => depth,
    blendAt: () => blend,
    time: 12.5,
  });

  afterEach(() => {
    setReedMirrorVisibility(null);
  });

  it("EPS-Pin + Kontext-Registrierung/Abbau restores Geometrie-Verhalten", () => {
    expect(REED_MIRROR_VIS_EPS).toBe(0.002);
    const { mx, mz } = mid();
    setReedMirrorVisibility(ctx(0, 1));
    expect(reedMirrorSilhouetteAt(CAM.x, CAM.y, CAM.z, mx, mz, REED.x, REED.z, REED.h, REED.w)).toBe(1);
    setReedMirrorVisibility(null);
    expect(reedMirrorSilhouetteAt(CAM.x, CAM.y, CAM.z, mx, mz, REED.x, REED.z, REED.h, REED.w)).toBe(1);
  });

  it("reedOn-Gate: blend unter RIM_BLEND_THRESHOLD ⇒ 0 trotz Geometrie-Treffer", () => {
    const { mx, mz } = mid();
    setReedMirrorVisibility(ctx(0, RIM_BLEND_THRESHOLD - 0.01));
    expect(reedMirrorSilhouetteAt(CAM.x, CAM.y, CAM.z, mx, mz, REED.x, REED.z, REED.h, REED.w)).toBe(0);
    setReedMirrorVisibility(ctx(0, RIM_BLEND_THRESHOLD));
    expect(reedMirrorSilhouetteAt(CAM.x, CAM.y, CAM.z, mx, mz, REED.x, REED.z, REED.h, REED.w)).toBe(1);
  });
});
