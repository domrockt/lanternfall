/**
 * tests/render3d-props-feldrand.test.ts — Lane m11-render3d-props-feldrand-abstand (K3).
 *
 * Feldrand-Marge für die GLB-Extras (PROP_GLB_EXTRAS: moor-baum-totholz,
 * moor-laternenpfahl, ruinen-obelisk, ruinen-torbogen, geroell-*): placeInstances
 * verwirft Positionen im 1,5-m-Randband (x/z < 1,5 bzw. > FIELD_M − 1,5), damit
 * keine Instanz mehr in/über die Barrier-Wände klemmt (Vorher-Beleg:
 * ~/games/.evidence/m11-render3d-props-feldrand-abstand/vorher.json — toter Baum
 * x=128.425, z=9.954, Ost-Kante, Spieler 114/25; 19 505 Verstöße/49 920 Instanzen).
 *
 * Geprüft wird die REALE Platzierungsfunktion (exportiert in K1) — kein WebGL nötig:
 *   1) Marge greift für ALLE Extras-Typen über Spieler-Raster an allen 4 Kanten,
 *   2) Repro Ost-Kante (Spieler 114/25) hat nach dem Fix keinen Baum mehr am Rand,
 *   3) alle Instanzen liegen im Feld,
 *   4) Determinismus bei gleichem Seed,
 *   5) Erhalt: Platzierung im Feldinneren erreicht weiterhin die Soll-Anzahl.
 */
import { describe, expect, it } from "vitest";
import { FIELD_M } from "../src/render3d/worldfield";
import { PROP_FELDRAND_MARGE_M, PROP_GLB_EXTRAS, placeInstances } from "../src/render3d/propsGltf";

const MARGE = PROP_FELDRAND_MARGE_M;

/** Spieler-Raster nahe aller 4 Feldkanten (Ringe rMax bis 40 m reichen von dort ins Randband). */
function playerSpotsAmRand(): [number, number][] {
  const spots: [number, number][] = [];
  for (let x = 88; x <= FIELD_M - 1; x += 2) for (let z = 1; z <= 32; z += 2) spots.push([x, z]); // Ost
  for (let x = 1; x <= 40; x += 2) for (let z = 1; z <= 32; z += 2) spots.push([x, z]); // West
  for (let z = 88; z <= FIELD_M - 1; z += 2) for (let x = 1; x <= 32; x += 2) spots.push([x, z]); // Süd
  for (let z = 1; z <= 40; z += 2) for (let x = 1; x <= 32; x += 2) spots.push([x, z]); // Nord
  return spots;
}

describe("propsGltf placeInstances — Feldrand-Marge (Lane m11-render3d-props-feldrand-abstand)", () => {
  it("Marge greift für alle PROP_GLB_EXTRAS-Typen: 0 Instanzen im 1,5-m-Randband (Spieler-Raster an allen 4 Kanten)", () => {
    let total = 0;
    let violations = 0;
    for (const extra of PROP_GLB_EXTRAS) {
      for (const [cx, cz] of playerSpotsAmRand()) {
        for (const s of placeInstances(extra.count, extra.rMin, extra.rMax, extra.seed, cx, cz)) {
          total++;
          if (s.x < MARGE || s.z < MARGE || s.x > FIELD_M - MARGE || s.z > FIELD_M - MARGE) violations++;
        }
      }
    }
    expect(violations).toBe(0);
    expect(total).toBeGreaterThan(0);
  });

  it("Repro Ost-Kante (Spieler 114/25): toter Baum nicht mehr bei x≈127.5–128, z 8–10 (vorher x=128.425)", () => {
    const baum = PROP_GLB_EXTRAS.find((e) => e.name === "moor-baum-totholz");
    expect(baum).toBeDefined();
    const spots = placeInstances(baum!.count, baum!.rMin, baum!.rMax, baum!.seed, 114, 25);
    expect(spots.length).toBeGreaterThan(0);
    for (const s of spots) {
      expect(s.x).toBeLessThanOrEqual(FIELD_M - MARGE);
      expect(s.z).toBeGreaterThanOrEqual(MARGE);
    }
  });

  it("alle Instanzen liegen innerhalb des Felds [0, FIELD_M]", () => {
    for (const extra of PROP_GLB_EXTRAS) {
      for (const [cx, cz] of [[64, 64] as [number, number], ...playerSpotsAmRand().slice(0, 40)]) {
        for (const s of placeInstances(extra.count, extra.rMin, extra.rMax, extra.seed, cx, cz)) {
          expect(s.x).toBeGreaterThanOrEqual(0);
          expect(s.x).toBeLessThanOrEqual(FIELD_M);
          expect(s.z).toBeGreaterThanOrEqual(0);
          expect(s.z).toBeLessThanOrEqual(FIELD_M);
        }
      }
    }
  });

  it("Determinismus: gleicher Seed → identische Instanzliste", () => {
    for (const extra of PROP_GLB_EXTRAS) {
      const a = placeInstances(extra.count, extra.rMin, extra.rMax, extra.seed, 100, 20);
      const b = placeInstances(extra.count, extra.rMin, extra.rMax, extra.seed, 100, 20);
      expect(a).toEqual(b);
    }
  });

  it("Erhalt: Platzierung im Feldinneren erreicht weiterhin die Soll-Anzahl je Extras-Typ", () => {
    for (const extra of PROP_GLB_EXTRAS) {
      const spots = placeInstances(extra.count, extra.rMin, extra.rMax, extra.seed, 64, 64);
      expect(spots.length).toBe(extra.count);
    }
  });
});
