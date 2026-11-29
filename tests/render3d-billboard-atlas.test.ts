// Tests für die reinen Atlas-Verträge der Lane m11-render3d-billboard-atlas
// (K4): Block-Plan/Atlas-Dims, Frame-Sampling (Zell-Ursprung + Shader-UV-
// Spiegel), Mock-Fallback-Pfad und 0 Mock-Rest bei voller Abdeckung.
// Die WebGL-Bake selbst ist Browser-only (buildBillboardAtlas) — hier werden
// die reinen Funktionen aus src/render3d/sprites.ts geprüft.
import { describe, expect, it } from "vitest";
import {
  ATLAS_COLS,
  ATLAS_DIRS,
  ATLAS_ROWS,
  CELL,
  atlasCellOrigin,
  billboardCellUv,
  createAtlasLookup,
  planAtlasBlocks,
  type EnemyBakeRecipe,
} from "../src/render3d/sprites";

const recipe = (id: string, heightM: number): EnemyBakeRecipe =>
  ({ id, heightM, parts: [], animation: { kind: "procWalkQuadruped", frames: 4 } }) as EnemyBakeRecipe;

describe("planAtlasBlocks (Atlas-Dims)", () => {
  it("3 Klassen + Mock → 2 Blöcke pro Kante = 1024² Atlas", () => {
    const plan = planAtlasBlocks(3, 1);
    expect(plan.blocks).toBe(2);
    expect(plan.blockOf).toEqual([0, 1, 2]);
    expect(plan.mockBlock).toBe(3);
    // Kante = blocks * 384 px (Klassen-Block 384² = 4 Zellen à 96², cell96-FIX)
    expect(plan.blocks * CELL * ATLAS_COLS).toBe(768);
  });

  it("0 Klassen (nur Mock-Fallback) → Blöcke pro Kante = ceil(sqrt(3)) = 2 (Kante 768²)", () => {
    const plan = planAtlasBlocks(0, 3);
    expect(plan.blocks).toBe(2); // ceil(sqrt(0 + 3))
    expect(plan.mockBlock).toBe(0);
    expect(plan.mockBlocks).toBe(3);
  });

  it("13 Klassen + 1 Mock → 4 Blöcke pro Kante (Zelle 96: Kante 1536², war 2048²)", () => {
    expect(planAtlasBlocks(13, 1).blocks).toBe(4);
  });
});

describe("atlasCellOrigin (Frame-Sampling, 2D-Block-Gitter)", () => {
  it("Block 0: Spalte = Frame, Reihe = Richtung", () => {
    expect(atlasCellOrigin(0, 0, 0, 3)).toEqual({ px: 0, py: 0 });
    expect(atlasCellOrigin(0, 2, 1, 3)).toEqual({ px: 2 * CELL, py: 1 * CELL });
  });

  it("Block 1 (blocks=3): BlockX = 1 → Spalten 4..7, Reihen 0..3 (Regression: 2D-Gitter, nicht Streifen)", () => {
    expect(atlasCellOrigin(1, 0, 0, 3)).toEqual({ px: 4 * CELL, py: 0 });
    expect(atlasCellOrigin(1, 3, 2, 3)).toEqual({ px: 7 * CELL, py: 2 * CELL });
  });

  it("Mock-Block 3 (blocks=3): BlockY = 1 → Reihen 4..7", () => {
    expect(atlasCellOrigin(3, 0, 0, 3)).toEqual({ px: 0, py: 4 * CELL });
    expect(atlasCellOrigin(3, 2, 3, 3)).toEqual({ px: 2 * CELL, py: 7 * CELL });
  });

  it("Block 2 (blocks=2): BlockY = 1 → unten links im 1024²-Atlas", () => {
    expect(atlasCellOrigin(2, 1, 0, 2)).toEqual({ px: 1 * CELL, py: 4 * CELL });
  });
});

describe("billboardCellUv (Shader-Spiegel: dir = facing mod 4, Flip ab facing 4)", () => {
  it("facing 0 (vorne, ungespiegelt) trifft die Zell-Ecke genau", () => {
    const uv = billboardCellUv(0, 0, 0, 2, { x: 0, y: 0 });
    expect(uv.u).toBeCloseTo(0);
    expect(uv.v).toBeCloseTo(1 / 8); // Plane-Unterkante (vUv.y=0 → 1-0)
    const top = billboardCellUv(0, 0, 0, 2, { x: 0, y: 1 });
    expect(top.v).toBeCloseTo(0);
  });

  it("facing 4 flippt horizontal innerhalb derselben Zelle", () => {
    const left = billboardCellUv(1, 2, 3, 2, { x: 0, y: 0.5 });
    const right = billboardCellUv(1, 2, 7, 2, { x: 0, y: 0.5 });
    // gleiche Zelle (Block 1, Frame 2, Reihe 3), u gespiegelt
    expect(left.u).toBeCloseTo((1 * 4 + 2) / 8 + 0 / 8);
    expect(right.u).toBeCloseTo((1 * 4 + 2) / 8 + 1 / 8);
    expect(left.v).toBeCloseTo(right.v);
  });

  it("UV bleibt im Atlas (alle Facings/Frames/Blöcke)", () => {
    for (let block = 0; block < 3; block++) {
      for (let frame = 0; frame < ATLAS_COLS; frame++) {
        for (let facing = 0; facing < 8; facing++) {
          for (const [x, y] of [[0, 0], [1, 1], [0.5, 0.25]] as const) {
            const { u, v } = billboardCellUv(block, frame, facing, 2, { x, y });
            expect(u).toBeGreaterThanOrEqual(0);
            expect(u).toBeLessThanOrEqual(1);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });
});

describe("createAtlasLookup (Fallback-Pfad + 0 Mock-Rest)", () => {
  const inputs = [
    { classId: "wolf", recipe: recipe("wolf", 0.72) },
    { classId: "slime", recipe: recipe("slime", 0.74) },
    { classId: "crow", recipe: recipe("crow", 0.85) },
  ];

  it("volle Abdeckung: 3 Typen → echte Blöcke, 0 Mock-Rest", () => {
    const lookup = createAtlasLookup(inputs, ["wolf", "slime", "crow"], planAtlasBlocks(3, 1));
    expect(lookup.status.real).toEqual(["wolf", "slime", "crow"]);
    expect(lookup.status.fallback).toEqual([]);
    expect(lookup.blockForType(0)).toBe(0);
    expect(lookup.blockForType(1)).toBe(1);
    expect(lookup.blockForType(2)).toBe(2);
    expect(lookup.isRealType(0)).toBe(true);
    expect(lookup.isRealType(1)).toBe(true);
    expect(lookup.isRealType(2)).toBe(true);
    expect(lookup.worldHeightForType(0)).toBeCloseTo(0.72);
  });

  it("Fallback: Typ ohne Klasse → eigener Mock-Block, kein Crash, Höhen-Fallback", () => {
    const lookup = createAtlasLookup(inputs, ["wolf", null, null], planAtlasBlocks(3, 2));
    expect(lookup.status.fallback).toEqual(["type1", "type2"]);
    expect(lookup.blockForType(0)).toBe(0); // wolf
    expect(lookup.blockForType(1)).toBe(3); // mockBlock + 0
    expect(lookup.blockForType(2)).toBe(4); // mockBlock + 1
    expect(lookup.isRealType(1)).toBe(false);
    expect(lookup.worldHeightForType(1)).toBeCloseTo(1.1); // Mock-Höhe Irrlicht
    expect(lookup.worldHeightForType(9)).toBe(1); // Typ außerhalb → neutrales Mock
  });

  it("Klasse im Mapping, aber nicht gebacken → fällt auf Mock zurück", () => {
    const lookup = createAtlasLookup([inputs[0]], ["wolf", "slime", "crow"], planAtlasBlocks(1, 3));
    expect(lookup.blockForType(0)).toBe(0);
    expect(lookup.blockForType(1)).toBe(1); // mockBlock(1) + 0
    expect(lookup.blockForType(2)).toBe(2);
    expect(lookup.status.fallback).toEqual(["type1", "type2"]);
  });
});

describe("Contract-Konstanten", () => {
  it("Zelle 96², Block 384², 4 Richtungen, 4 Frames (cell96-FIX, war 128/512)", () => {
    expect(CELL).toBe(96);
    expect(ATLAS_COLS).toBe(4);
    expect(ATLAS_ROWS).toBe(4);
    expect(ATLAS_DIRS).toBe(4);
    expect(CELL * ATLAS_COLS).toBe(384);
  });
});
