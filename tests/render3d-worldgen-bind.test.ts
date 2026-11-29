/**
 * tests/render3d-worldgen-bind.test.ts — Lane m11-render3d-worldgen-bind (K4).
 *
 * Pinnt die Anbindung von src/render3d/terrain.ts an die echten v2-Worldgen-
 * Module (K2/K3): gleicher Seed → bitgleiche Höhen, TerrainRing-Mesh liest die
 * Generator-Höhen (kein Doppel-Carve), Wasser-/Ufer-Zellen korrekt markiert,
 * Begehbarkeit (CELL_WALKABLE/CELL_ROCK/CELL_WATER) durchgereicht, Export-API
 * stabil (CHUNK_SIZE=32, HEIGHT_GRID=33, terrainHeight 2-Arg für props.ts).
 *
 * TerrainRing braucht ein 2D-Canvas (makeGroundTexture) → document-Stub wie in
 * tests/terrain-filter.test.ts; three liest die Pixel erst beim GPU-Upload,
 * im Node-Test passiert das nie.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { BufferGeometry, Mesh } from "three";

beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
  });
});

import {
  CHUNK_SIZE,
  HEIGHT_GRID,
  WORLD_SEED,
  TerrainRing,
  terrainHeight,
} from "../src/render3d/terrain";
import {
  CELL_ROCK,
  CELL_WALKABLE,
  CELL_WATER,
  GRID,
  WATER_LEVEL_M,
  cellIsBlocked,
  generateChunk,
  generateChunks,
  terrainHeight as worldgenHeight,
} from "../src/worldgen/terrain";
import { computeWaterMask, computeWaterMaskForChunks } from "../src/worldgen/water";

describe("render3d ↔ worldgen bind (m11-render3d-worldgen-bind)", () => {
  it("API stabil: CHUNK_SIZE=32, HEIGHT_GRID=33 == worldgen GRID, Seed == WorldField-Seed", () => {
    expect(CHUNK_SIZE).toBe(32);
    expect(HEIGHT_GRID).toBe(GRID);
    expect(HEIGHT_GRID).toBe(33);
    expect(WORLD_SEED).toBe(1234); // src/render3d/worldfield.ts SEED
    expect(typeof terrainHeight).toBe("function");
    expect(terrainHeight.length).toBe(2); // 2-Arg (x, z) — props.ts ruft so auf
  });

  it("deterministisch: gleicher Seed → bitgleiche Höhen (render3d == worldgen)", () => {
    // Exportierte 2-Arg-Funktion ist bitgleich zum Generator am selben Seed.
    for (let i = 0; i < 500; i++) {
      const x = (i * 37) % 97 - 3.5;
      const z = (i * 61) % 89 - 2.25;
      expect(terrainHeight(x, z)).toBe(worldgenHeight(x, z, WORLD_SEED));
    }
    // Und: zweimal gleiche Koordinate → bitidentisch (kein Zustand).
    expect(terrainHeight(41.5, 63.25)).toBe(terrainHeight(41.5, 63.25));
  });

  it("TerrainRing-Mesh liest Generator-Höhen: Vertex == generateChunk().heights am 1-m-Raster", () => {
    const ring = new TerrainRing();
    ring.update(48, 48); // Ring um (48, 48) → Chunks 0..2 (worldgen-Konvention)
    const data = generateChunk(1, 1, WORLD_SEED);
    // Chunk (1,1) deckt [32, 64) ab; alle 33×33 Rasterhöhen müssen auf den
    // Mesh-Vertices liegen (lokal [-16, 16] + Chunk-Mitte 48).
    const chunks = (ring as unknown as { chunks: Map<string, Mesh> }).chunks;
    const pos = (chunks.get("1,1")!.geometry as BufferGeometry)
      .attributes.position as unknown as {
      getX: (i: number) => number;
      getY: (i: number) => number;
      getZ: (i: number) => number;
      count: number;
    };
    expect(pos.count).toBe(HEIGHT_GRID * HEIGHT_GRID);
    for (let i = 0; i < pos.count; i++) {
      const gx = Math.round(pos.getX(i)) + 16;
      const gy = Math.round(pos.getZ(i)) + 16;
      const expected = data.heights[gy * GRID + gx];
      // Mesh-Höhe ist Float32-gerundet → mit Genauigkeit vergleichen.
      expect(pos.getY(i)).toBeCloseTo(expected, 5);
    }
  });

  it("Wasser-/Ufer-Maske: water == Höhe < WATER_LEVEL, walkable = Komplement, Ufer-Band am Rand", () => {
    // shoreVariationAmplitudeM: 0 → Basis-Schwellwert-Semantik pinnen. Die
    // organische Uferlinien-Variation (Default, m11-worldgen-shore-variation)
    // verschiebt die Kante nur im schmalen Uferstreifen und ist in
    // tests/worldgen-shore-variation.test.ts abgedeckt; der TerrainRing nutzt
    // dieselbe Default-Maske wie die Vergleichs-Assertions weiter unten.
    // (computeWaterMask over 96×96 == computeWaterMaskForChunks(0,0,3,3) — nur
    // syntaktischer Zucker; hier direkt mit amp 0.)
    const mask = computeWaterMask({
      originX: 0,
      originY: 0,
      width: 96,
      height: 96,
      seed: WORLD_SEED,
      shoreVariationAmplitudeM: 0,
    });
    expect(mask.width).toBe(96);
    expect(mask.height).toBe(96);
    let waterCount = 0;
    let shoreBand = 0;
    for (let y = 0; y < mask.height; y++) {
      for (let x = 0; x < mask.width; x++) {
        const i = y * mask.width + x;
        const h = worldgenHeight(mask.originX + x + 0.5, mask.originY + y + 0.5, WORLD_SEED);
        expect(mask.water[i]).toBe(h < WATER_LEVEL_M ? 1 : 0);
        expect(mask.walkable[i]).toBe(mask.water[i] ? 0 : 1);
        if (mask.water[i]) waterCount++;
        if (mask.waterBlend[i] > 0 && mask.waterBlend[i] < 1) shoreBand++;
      }
    }
    // Proto-Seed hat Moor-Wasser (Weltgen-Ziel ~10 %) und ein Ufer-Band.
    expect(waterCount).toBeGreaterThan(0);
    expect(shoreBand).toBeGreaterThan(0);
  });

  it("Begehbarkeit durchgereicht: Wasserzellen blockiert, Fels blockiert, Walkable frei", () => {
    const ring = new TerrainRing();
    ring.update(48, 48);
    const mask = generateChunk(1, 1, WORLD_SEED).mask;
    const classes = new Set<number>(mask);
    // Der Ring kennt mindestens begehbare Zellen; blockierte Klassen kommen
    // aus demselben Generator (cellIsBlocked-Semantik).
    expect(classes.has(CELL_WALKABLE)).toBe(true);
    for (let z = 32; z < 64; z++) {
      for (let x = 32; x < 64; x++) {
        const cls = ring.cellAt(x + 0.5, z + 0.5);
        expect([CELL_WALKABLE, CELL_ROCK, CELL_WATER, 3]).toContain(cls);
        expect(ring.walkableAt(x + 0.5, z + 0.5)).toBe(cls === CELL_WALKABLE);
      }
    }
    // Semantik-Pin: Zellklasse des Rings == Maske des Generators (Stichprobe).
    for (let k = 0; k < 200; k++) {
      const x = 32 + (k * 13) % 32;
      const z = 32 + (k * 29) % 32;
      expect(ring.cellAt(x + 0.5, z + 0.5)).toBe(mask[(z - 32) * CHUNK_SIZE + (x - 32)]);
    }
    // cellIsBlocked bleibt die eine Blocked-Quelle.
    expect(cellIsBlocked(CELL_WATER)).toBe(true);
    expect(cellIsBlocked(CELL_ROCK)).toBe(true);
    expect(cellIsBlocked(CELL_WALKABLE)).toBe(false);
  });

  it("Wasserfläche des Rings liegt exakt über den Wasserzellen der Wasser-Maske", () => {
    const ring = new TerrainRing();
    ring.update(48, 48);
    const mask = computeWaterMaskForChunks(0, 0, 3, 3, WORLD_SEED);
    const waterMesh = (ring as unknown as { waterMesh: Mesh | null }).waterMesh;
    expect(waterMesh).toBeTruthy();
    waterMesh!.geometry.computeBoundingBox();
    const bb = waterMesh!.geometry.boundingBox!;
    expect(bb).toBeTruthy();
    // Jede Wasserzelle der Maske hat ein Quad [wx, wx+1) × [wz, wz+1) auf
    // WATER_LEVEL + 0,02 — die Bounding-Box muss die Wasser-Extrema umschließen.
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, waterCount = 0;
    for (let y = 0; y < mask.height; y++) {
      for (let x = 0; x < mask.width; x++) {
        if (!mask.water[y * mask.width + x]) continue;
        waterCount++;
        minX = Math.min(minX, mask.originX + x);
        maxX = Math.max(maxX, mask.originX + x + 1);
        minZ = Math.min(minZ, mask.originY + y);
        maxZ = Math.max(maxZ, mask.originY + y + 1);
      }
    }
    expect(bb.min.x).toBeCloseTo(minX, 5);
    expect(bb.max.x).toBeCloseTo(maxX, 5);
    expect(bb.min.z).toBeCloseTo(minZ, 5);
    expect(bb.max.z).toBeCloseTo(maxZ, 5);
    expect(bb.min.y).toBeCloseTo(WATER_LEVEL_M + 0.02, 5);
    expect(waterCount).toBeGreaterThan(0);
  });
});
