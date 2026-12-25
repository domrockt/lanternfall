/**
 * tests/render3d-aussenflaeche-tint.test.ts — Lane m11-render3d-aussenflaeche-tint (K3).
 *
 * AD-Must-fix 5 (Vorgabe 2026-11-30 13:58Z „sollen eine Kulisse bauen"): Die
 * Außenfläche der Overview (rechte Bildhälfte + West-Außenkante) las als plane
 * Fläche. K2 strukturiert sie in worldfield.ts:
 *   - 3 abstandsabhängige, HARTE Tint-Stufen (reine Funktion outerFloorTintAt),
 *   - eine Nebelbank als EIN Parameter (OUTER_FOG_BANK, Ring in Sichtbandnähe),
 *   - gehashte Kamm-/Klippensilhouetten (OUTER_RIDGE_ROWS).
 * Der Test pinnt den Vertrag als REINE FUNKTION (kein Screenshot-Vergleich) und
 * schützt die unberührten Abnahme-Pins:
 *   - Kamera-Sicherheits-Pin CAM_SETUP.overview/game unverändert,
 *   - VOID_FLOOR_TINT (Nahsaum-Kalibration der kulisse-fix-sued-Gates) 0,85,
 *   - Außenboden-Ausdehnung 600 m (> voller Distanznebel).
 *
 * Screenshot-Beleg (nicht hier): Probe scripts/m11-aussenflaeche-tint-probe.mjs,
 * Gates in docs/lanes/m11-render3d-aussenflaeche-tint.md.
 */
import { describe, expect, it } from "vitest";
import { CAM_SETUP } from "../src/render3d/main";
import {
  OUTER_FLOOR_ZONES,
  OUTER_FOG_BANK,
  OUTER_OUTCROPS,
  OUTER_RIDGE_DRIFT_M,
  OUTER_RIDGE_GAP,
  OUTER_RIDGE_ROWS,
  OUTER_RIDGE_TILT_DEG,
  OUTER_RIDGE_WIDTH,
  VOID_FLOOR_EXTENT_M,
  VOID_FLOOR_TINT,
  outerFloorTintAt,
} from "../src/render3d/worldfield";

describe("aussenflaeche-tint: Tint-Zonierung als reine Funktion", () => {
  it("genau 3 Stufen mit harten, aufsteigenden Schwellen", () => {
    expect(OUTER_FLOOR_ZONES.length).toBe(3);
    const edges = OUTER_FLOOR_ZONES.map((z) => z.toM);
    expect(edges[0]).toBeGreaterThan(0);
    expect(edges[1]).toBeGreaterThan(edges[0]);
    expect(edges[2]).toBe(VOID_FLOOR_EXTENT_M);
    for (const z of OUTER_FLOOR_ZONES) expect(z.tint).toBeGreaterThan(0);
  });

  it("Nahsaum = VOID_FLOOR_TINT (Kulisse-Kalibration bleibt)", () => {
    expect(VOID_FLOOR_TINT).toBe(0.85);
    expect(OUTER_FLOOR_ZONES[0].tint).toBe(VOID_FLOOR_TINT);
    expect(outerFloorTintAt(0)).toBe(VOID_FLOOR_TINT);
    expect(outerFloorTintAt(9.999)).toBe(VOID_FLOOR_TINT);
  });

  it("harte Stufen: Grenze gehört zur nächsten Zone, keine Zwischenwerte", () => {
    const [z0, z1, z2] = OUTER_FLOOR_ZONES;
    // Linke Grenze der Stufe = exakter Tabellenwert (kein Gradient dazwischen).
    expect(outerFloorTintAt(z0.toM)).toBe(z1.tint);
    expect(outerFloorTintAt(z0.toM - 1e-9)).toBe(z0.tint);
    expect(outerFloorTintAt(z1.toM)).toBe(z2.tint);
    expect(outerFloorTintAt(z1.toM - 1e-9)).toBe(z1.tint);
    // Nur die 3 Tabellenwerte treten auf (harte Pixelstufen).
    const seen = new Set<number>();
    for (let d = 0; d <= 200; d += 0.25) seen.add(outerFloorTintAt(d));
    expect([...seen].sort((a, b) => a - b)).toEqual([z0.tint, z1.tint, z2.tint].sort((a, b) => a - b));
  });

  it("deterministisch, negativer/ferner Abstand geklemmt", () => {
    for (const d of [-5, 0, 12.5, 19.99, 20, 40, 600, 5000]) {
      expect(outerFloorTintAt(d)).toBe(outerFloorTintAt(d));
    }
    expect(outerFloorTintAt(-5)).toBe(outerFloorTintAt(0));
    expect(outerFloorTintAt(5000)).toBe(OUTER_FLOOR_ZONES[2].tint);
  });

  it("Kontrast der Stufen ist messbar (kein Einheitston)", () => {
    const t = OUTER_FLOOR_ZONES.map((z) => z.tint);
    expect(Math.max(...t) / Math.min(...t)).toBeGreaterThan(2);
  });
});

describe("aussenflaeche-tint: Nebelbank als EIN Parameter", () => {
  it("Ring liegt im Sichtband (hinter dem ersten Kamm, vor der Sichtkante)", () => {
    expect(OUTER_FOG_BANK.atM).toBeGreaterThan(OUTER_RIDGE_ROWS[0].distM);
    expect(OUTER_FOG_BANK.atM).toBeLessThan(OUTER_RIDGE_ROWS[2].distM);
    expect(OUTER_FOG_BANK.atM).toBeLessThan(40);
  });

  it("Höhe gezackt (min<max) und heller als der vernebelte Grund (gain>1)", () => {
    expect(OUTER_FOG_BANK.hMaxM).toBeGreaterThan(OUTER_FOG_BANK.hMinM);
    expect(OUTER_FOG_BANK.gain).toBeGreaterThan(1);
  });
});

describe("aussenflaeche-tint: Kamm-Silhouetten", () => {
  it("aufsteigende Kamm-Reihen, dunkle Wand + helle Krone je Reihe", () => {
    expect(OUTER_RIDGE_ROWS.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < OUTER_RIDGE_ROWS.length; i++) {
      expect(OUTER_RIDGE_ROWS[i].distM).toBeGreaterThan(OUTER_RIDGE_ROWS[i - 1].distM);
    }
    for (const row of OUTER_RIDGE_ROWS) {
      expect(row.hMaxM).toBeGreaterThan(row.hMinM);
      expect(row.crestTint).toBeGreaterThan(row.faceTint); // Lichtkante oben
      expect(row.depthM).toBeGreaterThan(0); // mesa-artige Deckfläche
      expect(row.distM).toBeLessThan(VOID_FLOOR_EXTENT_M);
    }
  });
});

describe("aussenflaeche-tint: Gelände-Struktur statt Reihen (AD-Runde 3)", () => {
  it("Kämme sind unterbrochen (Lückenanteil im Mittelfeld)", () => {
    expect(OUTER_RIDGE_GAP).toBeGreaterThan(0.15);
    expect(OUTER_RIDGE_GAP).toBeLessThan(0.5);
    // Rest-Abdeckung bleibt mehrheitlich — die Kette reißt nicht auf.
    expect(1 - OUTER_RIDGE_GAP).toBeGreaterThan(0.6);
  });

  it("Kamm-Fuß streut lateral (kein durchlaufender Sägezahn)", () => {
    expect(OUTER_RIDGE_DRIFT_M).toBeGreaterThan(0);
    expect(OUTER_RIDGE_DRIFT_M).toBeLessThan(OUTER_RIDGE_ROWS[1].distM);
  });

  it("Blöcke haben variable Footprints + Winkel-Neigung (kein Einheits-Rhombus)", () => {
    // AD-Runde 3-Fix: gehashte Blockbreiten statt 3,2-m-Raster.
    expect(OUTER_RIDGE_WIDTH.max).toBeGreaterThan(OUTER_RIDGE_WIDTH.min);
    expect(OUTER_RIDGE_WIDTH.min).toBeGreaterThan(1);
    // mind. Faktor 2,5 Spreizung der Breiten (sonst wieder Einheitsschindel).
    expect(OUTER_RIDGE_WIDTH.max / OUTER_RIDGE_WIDTH.min).toBeGreaterThanOrEqual(2.5);
    // Neigung als Winkel 2–8°, mit der Höhe skaliert.
    expect(OUTER_RIDGE_TILT_DEG.min).toBeGreaterThanOrEqual(2);
    expect(OUTER_RIDGE_TILT_DEG.max).toBeLessThanOrEqual(8);
    expect(OUTER_RIDGE_TILT_DEG.max).toBeGreaterThan(OUTER_RIDGE_TILT_DEG.min);
  });

  it("Gestreute Felsblöcke: Größen/Höhen plausibel, Tints wie die Kämme", () => {
    const O = OUTER_OUTCROPS;
    expect(O.maxDistM).toBeGreaterThan(O.minDistM);
    expect(O.minDistM).toBeGreaterThan(0); // nie im Spielfeld
    expect(O.perSeg).toBeGreaterThan(0);
    expect(O.perSeg).toBeLessThan(1);
    expect(O.wMaxM).toBeGreaterThan(O.wMinM);
    expect(O.hMaxM).toBeGreaterThan(O.hMinM);
    expect(O.depthMaxM).toBeGreaterThan(O.depthMinM);
    expect(O.crestTint).toBeGreaterThan(O.faceTint); // Mondkante oben
    expect(O.maxDistM).toBeLessThan(VOID_FLOOR_EXTENT_M);
  });

  it("Fernsilhouette reicht über die erste Nebelbank hinaus (Kulisse)", () => {
    const far = OUTER_RIDGE_ROWS[OUTER_RIDGE_ROWS.length - 1];
    expect(far.distM).toBeGreaterThan(OUTER_FOG_BANK.backAtM);
    expect(far.hMaxM).toBeGreaterThan(OUTER_FOG_BANK.hMaxM);
  });
});

describe("aussenflaeche-tint: unberührte Abnahme-Pins", () => {
  it("Kamera-Sicherheits-Pin (Overview) unverändert", () => {
    expect(CAM_SETUP.overview).toEqual({ eye: [136, 100, 64], target: [78, 0, 64], fov: 55 });
  });

  it("Spiel-Kamera (natuerliche 45-Grad-Perspektive, neuer Stil)", () => {
    expect(CAM_SETUP.game).toEqual({ dist: 17, tiltDeg: 50, fov: 45, lift: 0.6 });
  });

  it("Außenboden reicht weiter als der volle Distanznebel", () => {
    expect(VOID_FLOOR_EXTENT_M).toBeGreaterThanOrEqual(200);
  });
});
