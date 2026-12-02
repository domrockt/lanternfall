/**
 * tests/render3d-bodenhoehe-heightnearest.test.ts — Lane
 * m11-render3d-bodenhoehe-heightnearest (K3).
 *
 * Vertrag nach K2 (Wasserlinien-Korrektur im Sampling-SSOT):
 *  1. heightNearest ≡ Höhe des Terrain-Meshes — Raycast gegen die ECHTE
 *     WorldField-Geometrie (K1/K4-Probe-Nachweis als Zahlen: Raster-Divergenz
 *     0.000, K6-Anker 0.0002 m). Hier gepinnt an Grid-Punkten (exakt) und
 *     fraktionalen Punkten (Toleranzband = Nearest-Rundung, K1: max 0.215 m).
 *  2. Wasser-Bereich SEPARAT gepinnt: unter der Wasserlinie liefert
 *     heightNearest die Wasserlinie (WATER_PLANE_Y), nicht den Seegrund
 *     (K1-Vorher: bis −1.52 m unter der opaken Plane).
 *  3. Regressions-Pin am K6-Anker (7.222, 18.175) = 0.282 m (Land-Punkt,
 *     bitgleich zur Vorher-Messung).
 *  4. Konsumenten-Bitgleichheit: details.ts-Clamps (Wisps/Glühwürmchen
 *     max(0.02, ·)) werden zu No-ops; Wasser-Mesh-Position = WATER_PLANE_Y.
 *
 * Quelle der Höhen: dasselbe Höhenraster (FIELD/heights) wie das Terrain-Mesh —
 * die Raycasts laufen gegen die echte buildTerrainGeometry-Geometrie.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { WATER_PLANE_Y, WorldField, heightNearest, FIELD } from "../src/render3d/worldfield";
import { GRID } from "../src/worldgen/terrain";
import { getComposition } from "../src/worldgen/clearing";
import { FIELD_M } from "../src/render3d/worldfield";

const K6_ANCHOR = { x: 7.222, z: 18.175 };

/** K1-Vorher-Beleg (bodenhoehe-probe-vorher.json): Wasser-Rasterpunkte mit
 *  Seegrund-Tiefen — jetzt an der Wasserlinie gepinnt. */
const K1_WATER_POINTS: [number, number, number][] = [
  [60, 4, -1.5235],
  [52, 4, -1.3919],
  [4, 60, -1.3782],
  [4, 52, -1.3554],
  [60, 12, -1.2931],
];

describe("bodenhoehe-heightnearest: Wasserlinien-Vertrag (K2)", () => {
  it("heightNearest fällt nie unter die Wasserlinie (Raster 1 m über die ganze Fläche)", () => {
    for (let x = 0; x <= 128; x++) {
      for (let z = 0; z <= 128; z++) {
        const h = heightNearest(x, z);
        expect(h).toBeGreaterThanOrEqual(WATER_PLANE_Y);
      }
    }
  });

  it("Wasser-Bereich separat gepinnt: Seegrund-Tiefen aus dem K1-Vorher-Beleg liegen jetzt exakt auf der Wasserlinie", () => {
    for (const [x, z, depthVorher] of K1_WATER_POINTS) {
      // Vorher (K1-Beleg): heightNearest = Seegrund (negativ, bis −1.52 m).
      expect(depthVorher).toBeLessThan(0);
      // Nachher (K2): exakt die sichtbare Oberfläche (opake Wasser-Plane).
      expect(heightNearest(x, z)).toBe(WATER_PLANE_Y);
    }
  });

  it("WATER_PLANE_Y = 0.02 (SSOT — Vorher-Wert der Wasser-Mesh-Position, bitgleich)", () => {
    expect(WATER_PLANE_Y).toBe(0.02);
  });
});

describe("bodenhoehe-heightnearest: heightNearest == Raycast-Höhe (Terrain-Mesh)", () => {
  // Ein WorldField pro Suite (Geometrie-Aufbau ~1 s, deterministisch Seed 1234).
  const world = new WorldField(null);
  world.group.updateMatrixWorld(true); // Wasser-Plane-Position für den Raycast
  const terrainMesh = world.group.children[0];
  const waterMesh = world.group.children[2];

  const raycastDown = (x: number, z: number): number => {
    const ray = new THREE.Raycaster();
    ray.far = 200;
    ray.set(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0));
    const hits = ray.intersectObject(terrainMesh, false);
    expect(hits.length).toBeGreaterThan(0);
    return hits[0].point.y;
  };

  it("Grid-Punkte: heightNearest ≡ Terrain-Mesh-Vertex (exakt)", () => {
    for (const [x, z] of [[7, 18], [48, 48], [64, 64], [96, 32], [10, 110], [120, 6]]) {
      expect(raycastDown(x, z)).toBeCloseTo(heightNearest(x, z), 6);
    }
  });

  it("fraktionale Punkte: heightNearest == Mesh-Höhe im Interpolations-Band", () => {
    // Mesh = bilinear interpoliert, heightNearest = nearest: die Divergenz ist
    // Steigung × halbe Zelle (0.5 m) — auf Steigzellen real bis ~0.5 m
    // (gemessen 0.465 m an (7.5, 18.5)). K1: auf den faktischen Prop-/Detail-
    // Positionen (begehbar, moderat) max 0.215 m — daraus KEIN allgemeines Band.
    const pts: [number, number][] = [
      [K6_ANCHOR.x, K6_ANCHOR.z],
      [7.5, 18.5],
      [7.05, 18.95],
      [48.3, 48.7],
      [64.5, 64.5],
      [33.33, 55.55],
      [100.9, 20.1],
    ];
    for (const [x, z] of pts) {
      const meshY = raycastDown(x, z);
      expect(Math.abs(meshY - heightNearest(x, z))).toBeLessThanOrEqual(0.5);
    }
  });

  it("Wasser-Punkte: die sichtbare Oberfläche (Raycast erster Treffer inkl. Wasser-Plane) == heightNearest", () => {
    const ray = new THREE.Raycaster();
    ray.far = 200;
    for (const [x, z] of K1_WATER_POINTS) {
      ray.set(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0));
      const hits = ray.intersectObjects([terrainMesh, waterMesh], false);
      expect(hits.length).toBeGreaterThan(0);
      // Erster Treffer von oben = gerenderte Oberfläche = Wasserlinie.
      expect(hits[0].point.y).toBeCloseTo(WATER_PLANE_Y, 6);
      // Und heightNearest bindet an genau diese Oberfläche.
      expect(heightNearest(x, z)).toBe(WATER_PLANE_Y);
    }
  });

  it("Wasser-Mesh-Position = WATER_PLANE_Y (SSOT-Verkabelung, war 0.02 inline)", () => {
    expect(waterMesh.position.y).toBe(WATER_PLANE_Y);
    expect(waterMesh.position.x).toBe(64);
    expect(waterMesh.position.z).toBe(64);
  });
});

describe("bodenhoehe-heightnearest: Regressions-Pins", () => {
  it("K6-Anker (7.222, 18.175) = 0.282 m — Land-Punkt, bitgleich zur K1-Messung (K6-Widerlegung: Divergenz 0.0002 m)", () => {
    // K1/K4-Beleg (bodenhoehe-probe-vorher/nachher.json): hNear 0.282, meshY 0.2822.
    expect(heightNearest(K6_ANCHOR.x, K6_ANCHOR.z)).toBeCloseTo(0.282, 3);
  });

  it("K6-Anker bitgleich zum Höhenraster (kein Clamp-Eingriff auf Land)", () => {
    const cx = Math.floor(K6_ANCHOR.x / 32);
    const cy = Math.floor(K6_ANCHOR.z / 32);
    const chunk = FIELD[cy * 4 + cx];
    const gx = Math.round(K6_ANCHOR.x) - chunk.cx * 32;
    const gy = Math.round(K6_ANCHOR.z) - chunk.cy * 32;
    expect(heightNearest(K6_ANCHOR.x, K6_ANCHOR.z)).toBe(chunk.heights[gy * GRID + gx]);
    expect(chunk.heights[gy * GRID + gx]).toBeGreaterThan(WATER_PLANE_Y);
  });

  it("Land-Soll: heightNearest ≡ Rasterhöhe − Relief (Lichtung/Pfad), sonst Wasserlinie", () => {
    // Soll-Form (Lane m11-look-lichtung-komposition-r2 K2): die K3-Relief-Senke
    // (Lichtung 0,18 m / Pfad 0,16 m, SSOT worldgen/clearing.ts) liegt seit dem
    // Kompositions-Hebel auch auf heightNearest. Referenz = Rasterhöhe MINUS
    // Relief aus dem SSOT-Modul (gleiche Feldparameter wie worldfield.ts:
    // Seed 1234, Feld 128 m, Anker Feldmitte), darunter die Wasserlinie.
    const RELIEF = getComposition({ seed: 1234, fieldM: FIELD_M, anchor: { x: FIELD_M / 2, z: FIELD_M / 2 } });
    const landPts: [number, number][] = [[7.222, 18.175], [48, 48], [64, 64], [10, 110], [120, 6], [33, 55]];
    for (const [x, z] of landPts) {
      const cx = Math.floor(x / 32);
      const cy = Math.floor(z / 32);
      const chunk = FIELD[cy * 4 + cx];
      const raw = chunk.heights[(Math.round(z) - chunk.cy * 32) * GRID + (Math.round(x) - chunk.cx * 32)];
      const erwartet = Math.max(WATER_PLANE_Y, raw - RELIEF.relief(Math.round(x), Math.round(z)));
      // Toleranz 1e-6: der Relief-Cache in worldfield.ts ist Float32, die
      // Referenz rechnet Float64 (Delta ~7e-9).
      expect(heightNearest(x, z)).toBeCloseTo(erwartet, 6);
    }
  });

  it("details.ts-Clamps werden No-ops: max(0.02, heightNearest) ≡ heightNearest (Wisp/Glühwürmchen-Bitgleichheit)", () => {
    for (const [x, z] of [[60, 4], [4, 52], [7.222, 18.175], [48, 48], [64, 64]]) {
      expect(Math.max(0.02, heightNearest(x, z))).toBe(heightNearest(x, z));
    }
  });
});
