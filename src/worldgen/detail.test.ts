/**
 * Tests für die Detail-Streuung (K1 Boden, assets/world/detail-set.ts):
 * Determinismus, nur begehbare Zellen, Mindestabstand, Dichte-Sanity.
 */

import { describe, expect, it } from "vitest";
import { generateChunks, CHUNK_SIZE, CELL_WALKABLE } from "./terrain";
import { MOOR_DETAILS, placeDetails, placeDetailsForChunk } from "../../assets/world/detail-set";

describe("placeDetails (K1 Detail-Streuung)", () => {
  const field = generateChunks(0, 0, 2, 2, 1234);

  it("gleicher Seed → identische Liste", () => {
    const a = placeDetails(field, 1234, MOOR_DETAILS);
    const b = placeDetails(field, 1234, MOOR_DETAILS);
    expect(a).toEqual(b);
  });

  it("nur begehbare Zellen", () => {
    const list = placeDetails(field, 1234, MOOR_DETAILS);
    for (const d of list) {
      const cx = Math.floor(d.x / CHUNK_SIZE);
      const cy = Math.floor(d.y / CHUNK_SIZE);
      const chunk = field.find((c) => c.cx === cx && c.cy === cy)!;
      const lx = Math.floor(d.x) - cx * CHUNK_SIZE;
      const ly = Math.floor(d.y) - cy * CHUNK_SIZE;
      expect(chunk.mask[ly * CHUNK_SIZE + lx]).toBe(CELL_WALKABLE);
    }
  });

  it("Mindestabstand innerhalb eines Typs eingehalten (Gitterzellen disjunkt)", () => {
    const chunk = field[0];
    const list = placeDetailsForChunk(chunk, 1234, MOOR_DETAILS);
    const tufts = list.filter((d) => d.recipeId === "detail_tuft");
    // Jitter-Gitter: zwei Instanzen teilen nie dieselbe Gitterzelle
    // → Abstand > 2 · 0.05 · cellSize (Jitter [0.05, 0.95]).
    for (let i = 0; i < tufts.length; i++) {
      for (let j = i + 1; j < tufts.length; j++) {
        const dist = Math.hypot(tufts[i].x - tufts[j].x, tufts[i].y - tufts[j].y);
        expect(dist).toBeGreaterThan(0.15);
      }
    }
  });

  it("Dichte trifft Rezept grob (30–180 %) und anderer Seed → andere Platzierung", () => {
    const a = placeDetails(field, 1234, MOOR_DETAILS);
    const tufts = a.filter((d) => d.recipeId === "detail_tuft").length;
    const expected = MOOR_DETAILS.details[0].densityPerChunk * field.length;
    expect(tufts).toBeGreaterThan(expected * 0.3);
    expect(tufts).toBeLessThan(expected * 1.8);
    const b = placeDetails(field, 999, MOOR_DETAILS);
    expect(a).not.toEqual(b);
  });

  it("Büschel aufrecht, Kiesel/Laub flach", () => {
    const list = placeDetails(field, 1234, MOOR_DETAILS);
    for (const d of list) {
      if (d.recipeId === "detail_tuft") expect(d.upright).toBe(true);
      if (d.recipeId === "detail_pebble" || d.recipeId === "detail_leaf") expect(d.upright).toBe(false);
    }
  });
});
