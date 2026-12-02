/**
 * tests/m11-look-lichtung.test.ts — Lane m11-look-lichtung-komposition.
 *
 * K1: Lichtungs-/Pfad-Feld ist deterministisch, liegt im Design-Korridor und
 *     enthält die Startposition (Anker) in einer Lichtung.
 * K2: Cluster-Placement — Randrahmen dichter als Mitte, Pfad/Lichtung leer.
 * K3: Relief-Senke 0,15–0,20 m, Pfad/Lichtung blockieren die Bewegung nicht
 *     (Zellmaske bleibt unverändert) und heightNearest == Mesh-Höhe.
 */
import { describe, expect, it } from "vitest";

import {
  CLEARING_MAX_LINK_M,
  CLEARING_MIN_GAP_M,
  CLEARING_RELIEF_M,
  PATH_RELIEF_M,
  buildComposition,
  getComposition,
} from "../src/worldgen/clearing";
import { placementDensity, placementSeedDensity } from "../src/worldgen/placement";
import { placeProps } from "../src/worldgen/props";
import { generateChunks } from "../src/worldgen/terrain";
import { MOOR_SET } from "../assets/world/moor-set";

const SEED = 1234;
const FIELD_M = 128;
const ANCHOR = { x: 64, z: 64 };

const field = getComposition({ seed: SEED, fieldM: FIELD_M, anchor: ANCHOR });

describe("K1 Lichtungs- und Pfad-Feld", () => {
  it("ist deterministisch (gleicher Seed → bitgleiche Geometrie + Gewichte)", () => {
    const a = buildComposition({ seed: SEED, fieldM: FIELD_M, anchor: ANCHOR });
    const b = buildComposition({ seed: SEED, fieldM: FIELD_M, anchor: ANCHOR });
    expect(b.clearings).toEqual(a.clearings);
    expect(b.segments).toEqual(a.segments);
    for (const [x, z] of [[0, 0], [32, 32], [64, 64], [96, 12], [127, 127]] as const) {
      expect(b.weight(x, z)).toBe(a.weight(x, z));
      expect(b.relief(x, z)).toBe(a.relief(x, z));
      expect(b.rim(x, z)).toBe(a.rim(x, z));
    }
  });

  it("hat mindestens 3 Lichtungen im Feld, Abstand im Korridor 25–42 m", () => {
    expect(field.clearings.length).toBeGreaterThanOrEqual(3);
    for (const c of field.clearings) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x).toBeLessThanOrEqual(FIELD_M);
      expect(c.z).toBeGreaterThanOrEqual(0);
      expect(c.z).toBeLessThanOrEqual(FIELD_M);
      expect(c.r).toBeGreaterThan(4);
      expect(c.r).toBeLessThan(6);
    }
    // Design-Korridor gilt für den NÄCHSTEN Nachbarn (Rasterweite 34 ± 8 m);
    // Diagonalen sind naturgemäß länger — nur der Mindestabstand gilt paarweise.
    for (let i = 0; i < field.clearings.length; i++) {
      let nearest = Infinity;
      for (let j = 0; j < field.clearings.length; j++) {
        if (i === j) continue;
        const d = Math.hypot(
          field.clearings[i].x - field.clearings[j].x,
          field.clearings[i].z - field.clearings[j].z,
        );
        expect(d).toBeGreaterThanOrEqual(CLEARING_MIN_GAP_M);
        if (d < nearest) nearest = d;
      }
      if (Number.isFinite(nearest)) {
        expect(nearest).toBeLessThanOrEqual(52);
      }
    }
  });

  it("enthält die Startposition in einer Lichtung", () => {
    const near = field.clearings.some(
      (c) => Math.abs(c.x - ANCHOR.x) < 1e-6 && Math.abs(c.z - ANCHOR.z) < 1e-6,
    );
    expect(near).toBe(true);
    expect(field.weight(ANCHOR.x, ANCHOR.z)).toBeGreaterThan(0.9);
  });

  it("verbindet jede Lichtung mit dem Pfadnetz (Pfad endet im Zentrum)", () => {
    for (const c of field.clearings) {
      expect(field.pathDistance(c.x, c.z)).toBeLessThan(0.5);
    }
    for (const s of field.segments) {
      const d = Math.hypot(s.bx - s.ax, s.bz - s.az);
      expect(d).toBeLessThanOrEqual(CLEARING_MAX_LINK_M / 3 + 1e-6);
    }
  });

  it("führt einen Pfad zu jedem Fokus-Punkt (Ruine/Kapelle)", () => {
    const focal = [{ x: 20, z: 100 }, { x: 110, z: 30 }];
    const f = buildComposition({ seed: SEED, fieldM: FIELD_M, anchor: ANCHOR, focal });
    const ends = (p: { x: number; z: number }) =>
      f.segments.some((s) => Math.hypot(s.bx - p.x, s.bz - p.z) < 1e-6);
    for (const p of focal) expect(ends(p)).toBe(true);
  });

  it("Matsch-Gewicht: Mitte voll, fern 0", () => {
    expect(field.weight(ANCHOR.x, ANCHOR.z)).toBeGreaterThan(0.9);
    // Punkt weit weg von jeder Lichtung/Pfad (aus der Geometrie gesucht).
    let far = { x: 0, z: 0, w: 1 };
    for (let x = 1; x < FIELD_M; x += 3) {
      for (let z = 1; z < FIELD_M; z += 3) {
        const w = field.weight(x, z);
        if (w < far.w) far = { x, z, w };
      }
    }
    expect(far.w).toBeLessThan(0.05);
  });
});

describe("K2 Cluster-Placement mit Randverdichtung", () => {
  it("ist deterministisch und begrenzt", () => {
    for (const [x, z] of [[10, 10], [64, 64], [40, 90]] as const) {
      expect(placementDensity(x, z, field)).toBe(placementDensity(x, z, field));
      expect(placementSeedDensity(x, z, field, SEED)).toBe(placementSeedDensity(x, z, field, SEED));
      expect(placementDensity(x, z, field)).toBeGreaterThanOrEqual(0);
      expect(placementDensity(x, z, field)).toBeLessThanOrEqual(2);
    }
  });

  it("worldgen-Streuung: Randrahmen dichter, Lichtung kahl (echte placeProps)", () => {
    const FIELD = generateChunks(0, 0, 4, 4, SEED);
    const props = placeProps(FIELD, SEED, MOOR_SET);
    let inner = 0;
    let rim = 0;
    for (const p of props) {
      const cd = field.clearingDistance(p.x, p.y);
      if (cd < -1) inner++;
      else if (cd > 0.5 && cd < 5.5) rim++;
    }
    // Ringflächen (nur Lichtungen mit Rand im Feld): Mitte r−1, Rahmen r+0,5…r+5,5.
    let innerArea = 0;
    let rimArea = 0;
    for (const c of field.clearings) {
      innerArea += Math.PI * Math.max(0, c.r - 1) ** 2;
      rimArea += Math.PI * ((c.r + 5.5) ** 2 - (c.r + 0.5) ** 2);
    }
    const innerD = inner / Math.max(1, innerArea);
    const rimD = rim / Math.max(1, rimArea);
    expect(rimD).toBeGreaterThan(innerD * 1.5);
  });

  it("Randrahmen dichter als Lichtungsmitte, Pfad/Lichtung fast leer", () => {
    const c = field.clearings[0];
    const center = placementDensity(c.x, c.z, field);
    // Randpunkt: 2,5 m vor der Kante (im Rim-Band).
    const rimPts: Array<{ x: number; z: number; d: number }> = [];
    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * Math.PI * 2;
      for (let r = c.r + 1; r < c.r + 5; r += 0.5) {
        const x = c.x + Math.cos(ang) * r;
        const z = c.z + Math.sin(ang) * r;
        if (x < 2 || z < 2 || x > FIELD_M - 2 || z > FIELD_M - 2) continue;
        rimPts.push({ x, z, d: placementDensity(x, z, field) });
      }
    }
    const rimMean = rimPts.reduce((s, p) => s + p.d, 0) / Math.max(1, rimPts.length);
    expect(rimMean).toBeGreaterThan(center);
    expect(rimMean).toBeGreaterThan(0.8);
    expect(center).toBeLessThan(0.3);
    // Pfadkern: fast leer.
    const s = field.segments[0];
    const mx = (s.ax + s.bx) / 2;
    const mz = (s.az + s.bz) / 2;
    expect(placementDensity(mx, mz, field)).toBeLessThan(0.3);
  });
});

describe("K3 Relief-Senke", () => {
  it("Lichtungsmitte 0,15–0,20 m tiefer, fern 0", () => {
    expect(field.relief(ANCHOR.x, ANCHOR.z)).toBeGreaterThanOrEqual(0.15);
    expect(field.relief(ANCHOR.x, ANCHOR.z)).toBeLessThanOrEqual(0.2);
    expect(field.relief(ANCHOR.x, ANCHOR.z)).toBeCloseTo(CLEARING_RELIEF_M, 5);
    let far = { x: 0, z: 0, h: 1 };
    for (let x = 1; x < FIELD_M; x += 3) {
      for (let z = 1; z < FIELD_M; z += 3) {
        const h = field.relief(x, z);
        if (h < far.h) far = { x, z, h };
      }
    }
    expect(far.h).toBe(0);
  });

  it("heightNearest trägt dieselbe Senke wie das Mesh (SSOT relief)", async () => {
    const { FIELD, heightNearest, cellAt } = await import("../src/render3d/worldfield");
    // Feldmitte = Anker-Lichtung (Chunk 2/2, Rasterpunkt 0/0).
    const chunk = FIELD[2 * 4 + 2];
    const raw = chunk.heights[0];
    const expected = raw - field.relief(64, 64);
    expect(Math.abs(heightNearest(64, 64) - expected)).toBeLessThan(1e-6);
    expect(heightNearest(64, 64)).toBeLessThan(raw - 0.15);
    // Relief ändert die Zellmaske (Kollision/Begehbarkeit) NICHT.
    expect(cellAt(64, 64)).toBe(chunk.mask[0]);
  });

  it("Pfadspur ist 0,16 m tief", () => {
    const s = field.segments[0];
    const mx = (s.ax + s.bx) / 2;
    const mz = (s.az + s.bz) / 2;
    expect(field.relief(mx, mz)).toBeGreaterThanOrEqual(PATH_RELIEF_M - 1e-6);
    expect(field.relief(mx, mz)).toBeLessThanOrEqual(CLEARING_RELIEF_M + 1e-6);
  });

  it("K4: Boden-Shader glättet die Normale NUR in Lichtung/Pfad (kein Facetten-Kippen)", async () => {
    // Befund K4: die 0,18-m-Senke kippte auf dem 1-m-Mesh den dFdx-Flächen-
    // normalen-Term in eine Toon-Stufe → harte dreieckige Shading-Keile im Bild.
    // Vertrag: der Blend hängt am aClear-Attribut (Lichtung/Pfad) und setzt für
    // die Senkenfläche die Normale auf senkrecht; außerhalb bleibt nFace.
    const { TERRAIN_FRAG_SRC } = await import("../src/render3d/worldfield");
    expect(TERRAIN_FRAG_SRC).toMatch(/varying float vClear/);
    expect(TERRAIN_FRAG_SRC).toMatch(/flatK\s*=\s*clamp\(smoothstep\([^)]*vClear\)/);
    expect(TERRAIN_FRAG_SRC).toMatch(/mix\(nFace,\s*vec3\(0\.0,\s*1\.0,\s*0\.0\),\s*flatK\)/);
  });
});
