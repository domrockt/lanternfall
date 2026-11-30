/**
 * Lane m11-render3d-bodenhoehe-heightnearest (K3) — Verträge des Boden-Höhen-
 * Samplings gegen die gerenderte Oberfläche.
 *
 * Befund K1 (docs/lanes/m11-render3d-bodenhoehe-heightnearest.md): die EINZIGE
 * systematische Divergenz zwischen heightNearest und der gerenderten Oberfläche
 * war die Wasserlinie (opake Wasser-Plane y = 0.02 über dem Seegrund, bis
 * 1.524 m); am K6-Anker (7.222, 18.175) war die behauptete ≥ 2,5-m-Divergenz
 * widerlegt (0.0002 m, Terrain-Mesh ≡ Rasterhöhe). Fix K2: heightNearest
 * liefert unter der Wasserlinie die Wasserlinie (WATER_PLANE_Y).
 *
 * Diese Tests pinnen den Vertrag (keine Drehregler — Lehren 04:04):
 *   1. heightNearest < WATER_PLANE_Y ist über die GANZE Feldfläche unmöglich.
 *   2. Land-Punkte bleiben BITGLEICH zum Höhenraster (Regressions-Pin K6-Anker).
 *   3. Wasser-Bereiche sind separat gepinnt (Seegrund → Wasserlinie).
 *   4. Die consumer-seitigen Clamps (details.ts max(0.02, ·)) sind No-ops.
 */
import { describe, expect, it } from "vitest";
import { WATER_PLANE_Y, heightNearest, cellAt, FIELD } from "../src/render3d/worldfield";
import { CELL_WATER, CELL_WALKABLE, GRID } from "../src/worldgen/terrain";

/** K6-Anker (diag10 der pilz-glow-quelle-Lane, erster gebundener Pilz) —
 *  Regressions-Pin des Lane-Briefings. */
const K6_ANCHOR = { x: 7.222, z: 18.175 } as const;

/** Rasterhöhe (SSOT, die Terrain-Mesh-Vertices nutzen denselben Buffer). */
function gridHeightAt(x: number, z: number): number {
  const c = FIELD[Math.floor(z / 32) * 4 + Math.floor(x / 32)];
  return c.heights[(Math.round(z) % 32) * GRID + (Math.round(x) % 32)];
}

describe("bodenhoehe-heightnearest: Wasserlinien-Vertrag (K2)", () => {
  it("heightNearest < WATER_PLANE_Y ist über die ganze Feldfläche unmöglich", () => {
    for (let x = 0; x <= 128; x += 1) {
      for (let z = 0; z <= 128; z += 1) {
        const h = heightNearest(x, z);
        expect(h).toBeGreaterThanOrEqual(WATER_PLANE_Y);
      }
    }
  });

  it("fractional Positionen im Wasser liefern exakt die Wasserlinie", () => {
    // K1-Nachher-Beleg: (68, 4) Seegrund −1.5646 → WATER_PLANE_Y (bodenhoehe-probe-nachher.json).
    for (const [x, z] of [
      [60, 4],
      [52, 4],
      [4, 60],
      [68, 4],
      [76, 12],
      [12, 68],
      [7.5, 44.25],
    ] as const) {
      expect(cellAt(x, z)).toBe(CELL_WATER);
      expect(heightNearest(x, z)).toBe(WATER_PLANE_Y);
    }
  });

  it("Land-Punkte (h >= WATER_PLANE_Y) bleiben bitgleich zum Höhenraster", () => {
    // Stichproben: K6-Anker, Feldmitte, Ufer-Senken-Nähe, Rand-Nähe — die
    // K2-Klammer darf Land NICHT verschieben (Kernbänder-Erhalt).
    const landPoints: Array<[number, number]> = [
      [K6_ANCHOR.x, K6_ANCHOR.z],
      [7, 18],
      [64, 64],
      [48, 48],
      [4, 4],
      [124, 124],
      [7.5, 24.75],
      [100.3, 100.7],
    ];
    for (const [x, z] of landPoints) {
      expect(cellAt(x, z)).toBe(CELL_WALKABLE);
      const grid = gridHeightAt(x, z);
      expect(grid).toBeGreaterThanOrEqual(WATER_PLANE_Y);
      expect(heightNearest(x, z)).toBe(grid);
    }
  });
});

describe("bodenhoehe-heightnearest: Regressions-Pins (Lane-Briefing)", () => {
  it("K6-Anker (7.222, 18.175): Terrain-Rasterhöhe 0.282 unverändert (K1: div zum Mesh 0.0002 m)", () => {
    // Vorher UND nachher identisch — der Anker ist ein Land-Punkt; der K6-Befund
    // „≥ 2,5 m unter der gerenderten Oberfläche" war widerlegt (K1-Messung).
    const grid = gridHeightAt(K6_ANCHOR.x, K6_ANCHOR.z);
    expect(grid).toBeCloseTo(0.282, 3);
    expect(heightNearest(K6_ANCHOR.x, K6_ANCHOR.z)).toBe(grid);
  });

  it("Wasser-Bereich separat gepinnt: (60, 4) war Seegrund −1.5235, jetzt Wasserlinie", () => {
    // Vorher-Beleg bodenhoehe-probe-vorher.json: hNear −1.5235, visY (Plane) 0.02.
    expect(gridHeightAt(60, 4)).toBeLessThan(0); // Seegrund im Raster unverändert
    expect(heightNearest(60, 4)).toBe(WATER_PLANE_Y);
  });

  it("WATER_PLANE_Y ist die SSOT-Vertragszahl 0.02 (Wasser-Mesh-Position)", () => {
    expect(WATER_PLANE_Y).toBe(0.02);
  });
});

describe("bodenhoehe-heightnearest: consumer-Clamps werden No-ops (details.ts-Erhalt)", () => {
  it("max(0.02, heightNearest) === heightNearest über Stichraster (Wisp-/Glühwürmchen-Pfad)", () => {
    for (let x = 2; x < 128; x += 8) {
      for (let z = 2; z < 128; z += 8) {
        const h = heightNearest(x, z);
        expect(Math.max(0.02, h)).toBe(h);
      }
    }
  });
});
