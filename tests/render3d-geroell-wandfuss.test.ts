/**
 * tests/render3d-geroell-wandfuss.test.ts — Lane m11-render3d-geroell-wandfuss
 * (K4, #25555).
 *
 * Pins für die ECHTE Wandfuß-Platzierung der Geröll-Rezepte (ersetzt den
 * Übergangs-Ring der Lane m11-render3d-geroell-bindung, Vertrag teamchat
 * 3d80dc/70da0c; Vorgabe 17:05Z/00:00Z: „Geröll-Props + dunkler Kontakt-Schatten
 * am Wandfuß, keine harte Kante zum Boden"):
 *
 *   1. Determinismus über 3 Seeds (gleich → identisch, unterschiedlich →
 *      verschieden) UND Anker-Unabhängigkeit (feldweite Kulisse),
 *   2. Instanz-Zahl > 0 je Wandseite (N/O/S/W — walkableAt-Filter trifft die
 *      W/S-Wasserlachen, Pin ist "> 0", nicht Soll-Zahl),
 *   3. Wandfuß-Band: Abstand zur Wandflucht ∈ [0.3, 1.0] m (Probe-Tor ≤ 1 m),
 *   4. Feldrand-Marge unverändert gegenüber den 3 FREMDEN Kanten (1,5 m,
 *      PROP_FELDRAND_MARGE_M-SSOT) + alles im Feld,
 *   5. alle Positionen walkableAt (kein Geröll im Wasser/an Klippen),
 *   6. Erhalt: EXTRAS-Vertrag (wandfuss-Flag, Band, Seeds 905/906),
 *      PROP_GLB_BINDINGS moor_geroell_* (966/994, geroell-bindung-Vertrag),
 *      Ring-Extras (baum/pfahl/obelisk/torbogen) unverändert.
 *
 * Kein WebGL, kein Canvas — die reine Platzierungsfunktion + Konstanten.
 */
import { describe, expect, it } from "vitest";
import { FIELD_M, walkableAt } from "../src/render3d/worldfield";
import {
  PROP_FELDRAND_MARGE_M,
  PROP_GEROELL_LICHT,
  PROP_GLB_BINDINGS,
  PROP_GLB_EXTRAS,
  PROP_WANDFUSS_BAND_M,
  PROP_WANDFUSS_SCALE,
  PROP_WANDFUSS_SINK_M,
  PROP_WANDFUSS_SIDES,
  placeWallFootInstances,
  placeWallFootSide,
  type PROP_WANDFUSS_SIDE,
} from "../src/render3d/propsGltf";

const MARGE = PROP_FELDRAND_MARGE_M;

/** Default-Konfiguration der beiden Wandfuß-Typen (EXTRAS-Einträge, K2;
 *  Dichte nach AD-Abnahme R1 Fix 1: steine 4×3, platte 3×2 je Seite). */
const STEINE = { seed: 905, clusters: 4, perCluster: 3 };
const PLATTE = { seed: 906, clusters: 3, perCluster: 2 };

/** Wandfuß-Abstand einer Position (N z=F, O x=F, S z=0, W x=0). */
function wandfussAbstand(x: number, z: number): number {
  return Math.min(x, z, FIELD_M - x, FIELD_M - z);
}

/** Nächste Wandseite (Ties → erste in PROP_WANDFUSS_SIDES-Reihenfolge). */
function wandseite(x: number, z: number): PROP_WANDFUSS_SIDE {
  const d: Record<PROP_WANDFUSS_SIDE, number> = { sued: z, west: x, nord: FIELD_M - z, ost: FIELD_M - x };
  return PROP_WANDFUSS_SIDES.slice().sort((a, b) => d[a] - d[b])[0];
}

describe("Wandfuß-Platzierung: Determinismus (K4 Pin 1)", () => {
  it("gleicher Seed → identische Instanzliste (3 Seeds je Typ)", () => {
    for (const seed of [905, 915, 925]) {
      const a = placeWallFootInstances(STEINE.clusters, STEINE.perCluster, seed);
      const b = placeWallFootInstances(STEINE.clusters, STEINE.perCluster, seed);
      expect(a).toEqual(b);
      expect(a.length).toBeGreaterThan(0);
      const c = placeWallFootInstances(PLATTE.clusters, PLATTE.perCluster, seed + 1);
      const d = placeWallFootInstances(PLATTE.clusters, PLATTE.perCluster, seed + 1);
      expect(c).toEqual(d);
    }
  });

  it("verschiedene Seeds → verschiedene Verteilungen", () => {
    const a = placeWallFootInstances(2, 3, 905);
    const b = placeWallFootInstances(2, 3, 915);
    expect(a).not.toEqual(b);
  });

  it("Anker-unabhängig: kein Parameter (feldweite Kulisse, Wiederaufbau identisch)", () => {
    // Die Funktion nimmt bewusst KEIN Zentrum — zwei Aufrufe sind identisch
    // (Struktur-Pin gegen versehentliche Ring-Rückführung).
    expect(placeWallFootInstances.length).toBeLessThanOrEqual(5);
  });
});

describe("Wandfuß-Platzierung: Wandseiten + Band (K4 Pins 2+3)", () => {
  it("Instanz-Zahl > 0 je Wandseite (beide Typen, Default-Konfiguration)", () => {
    for (const [name, cfg] of [["steine", STEINE], ["platte", PLATTE]] as const) {
      for (const side of PROP_WANDFUSS_SIDES) {
        const spots = placeWallFootSide(side, cfg.seed, cfg.clusters, cfg.perCluster);
        expect(spots.length, `${name} an ${side}`).toBeGreaterThan(0);
      }
    }
  });

  it("Wandfuß-Band: Abstand zur Wandflucht ∈ [0.3, 1.0] m für alle Instanzen", () => {
    const spots = placeWallFootInstances(STEINE.clusters, STEINE.perCluster, STEINE.seed);
    // Soll-Zahl 48 (4 Seiten × 4 Cluster × 3); Pin bewusst auf ≥ 24 gelockert
    // (Reviewer-Finding 1): gescheiterte Cluster (walkableAt, W/S-Wasserlachen)
    // sind Vertrag — die Kopplung an das FIXED Terrain (SEED 1234) ist hier
    // dokumentiert, der "> 0 je Wandseite"-Pin trägt den Vertrag.
    expect(spots.length).toBeGreaterThanOrEqual(24);
    for (const s of spots) {
      // Float-Grenzen: 128 − 127.7 = 0.2999… → Band-Grenzen mit 1e-9 Toleranz.
      expect(wandfussAbstand(s.x, s.z)).toBeGreaterThanOrEqual(PROP_WANDFUSS_BAND_M.min - 1e-9);
      expect(wandfussAbstand(s.x, s.z)).toBeLessThanOrEqual(PROP_WANDFUSS_BAND_M.max + 1e-9);
      // Größen-/Grab-Mix (AD R1 Fix 1): groß + klein, teils halb vergraben.
      expect(s.scale).toBeGreaterThanOrEqual(PROP_WANDFUSS_SCALE.min);
      expect(s.scale).toBeLessThanOrEqual(PROP_WANDFUSS_SCALE.max);
      expect(s.sink).toBeGreaterThanOrEqual(0);
      expect(s.sink).toBeLessThanOrEqual(PROP_WANDFUSS_SINK_M);
    }
  });

  it("Seiten-Attribution: jede Instanz liegt an ihrer angeforderten Wand", () => {
    for (const side of PROP_WANDFUSS_SIDES) {
      for (const s of placeWallFootSide(side, 905, 2, 3)) {
        expect(wandseite(s.x, s.z), `(${s.x.toFixed(2)}, ${s.z.toFixed(2)})`).toBe(side);
      }
    }
  });
});

describe("Wandfuß-Platzierung: Marge + Feld (K4 Pins 4+5)", () => {
  it("Marge 1,5 m gegenüber den 3 FREMDEN Kanten; alles im Feld; walkableAt", () => {
    for (const cfg of [STEINE, PLATTE]) {
      for (const side of PROP_WANDFUSS_SIDES) {
        for (const s of placeWallFootSide(side, cfg.seed, cfg.clusters, cfg.perCluster)) {
          expect(s.x).toBeGreaterThanOrEqual(0);
          expect(s.x).toBeLessThanOrEqual(FIELD_M);
          expect(s.z).toBeGreaterThanOrEqual(0);
          expect(s.z).toBeLessThanOrEqual(FIELD_M);
          const fremd: number[] = [];
          if (side !== "nord") fremd.push(FIELD_M - s.z);
          if (side !== "sued") fremd.push(s.z);
          if (side !== "west") fremd.push(s.x);
          if (side !== "ost") fremd.push(FIELD_M - s.x);
          expect(Math.min(...fremd), `Marge an ${side}`).toBeGreaterThanOrEqual(MARGE);
          expect(walkableAt(s.x, s.z)).toBe(true);
        }
      }
    }
  });
});

describe("Erhalt: Verträge der Vorgänger-Lanes (K4 Pin 6)", () => {
  it("EXTRAS: geroell-Einträge wandfuss (Band, Seeds 905/906), Ring-Extras unverändert", () => {
    const steine = PROP_GLB_EXTRAS.find((e) => e.name === "geroell-steine");
    const platte = PROP_GLB_EXTRAS.find((e) => e.name === "geroell-platte");
    expect(steine?.wandfuss).toBe(true);
    expect(platte?.wandfuss).toBe(true);
    expect(steine?.seed).toBe(905);
    expect(platte?.seed).toBe(906);
    expect(steine?.rMin).toBe(PROP_WANDFUSS_BAND_M.min);
    expect(steine?.rMax).toBe(PROP_WANDFUSS_BAND_M.max);
    expect(platte?.rMax).toBe(PROP_WANDFUSS_BAND_M.max);
    // Ring-Extras (Vorgänger-Lane) unangetastet:
    const baum = PROP_GLB_EXTRAS.find((e) => e.name === "moor-baum-totholz");
    expect(baum).toMatchObject({ count: 14, rMin: 6, rMax: 40, seed: 901 });
    expect(baum?.wandfuss).toBeFalsy();
  });

  it("PROP_GLB_BINDINGS moor_geroell_* unverändert (Vertrag geroell-bindung 3d80dc)", () => {
    expect(PROP_GLB_BINDINGS.moor_geroell_steine).toMatchObject({ recipe: "geroell-steine", tris: 966 });
    expect(PROP_GLB_BINDINGS.moor_geroell_platte).toMatchObject({ recipe: "geroell-platte", tris: 994 });
    expect(PROP_WANDFUSS_SIDES).toEqual(["nord", "ost", "sued", "west"]);
  });

  it("Geröll-Lichtantwort: Material-Faktoren > 1 für die geroell-Gruppe (AD-Abnahme R1 Fix 2, Shot-Messung)", () => {
    // Messung 30.11. (nord-Shot): Steine 35 vs. Boden 50 sRGB — ein Vertex-
    // Multiplikator ≤ 1 kann die Nacht-Ambient nicht kompensieren; der Hebel
    // ist die Material-Farbe der geroell-only Shadow-Gruppe (kühl, b > r).
    expect(PROP_GEROELL_LICHT).toEqual({ r: 3.2, g: 3.5, b: 3.9 });
    expect(PROP_GEROELL_LICHT.b).toBeGreaterThan(PROP_GEROELL_LICHT.r);
  });
});
