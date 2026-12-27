/**
 * tests/render3d-ground-detail.test.ts — Lane m11-render3d-ground-detail (K4).
 *
 * Prüft die Boden-Strukturvariation (Bedarf art-director R1,
 * m11-render3d-night-exposure 2026-11-29T04:00Z):
 *  1. Determinismus: gleicher Seed → identische Instanzlisten (auch mit
 *     Cluster-/Dichte-Variation aus K2).
 *  2. Registrierung: alle Rezept-IDs (inkl. der 3 neuen Typen detail_clod,
 *     detail_mushlight, detail_bone) im Detail-Set, Sprite-Indizes im Atlas.
 *  3. Mindestanzahl je Typ (3×3-Feld, Seed 1234 — wie src/render3d/worldfield).
 *  4. Cluster-Variation: keine Gleichverteilung — Dichte variiert sichtbar
 *     zwischen Zellen (max/min > 3) und es gibt kahle Stellen.
 */

import { describe, expect, it } from "vitest";
import { CELL_WALKABLE, CHUNK_SIZE, generateChunks } from "../src/worldgen/terrain";
import {
  MOOR_DETAILS,
  placeDetails,
  placeDetailsForChunk,
  type DetailInstance,
} from "../assets/world/detail-set";
import { SPRITE_COUNT } from "../src/worldgen/preview/textures";

const NEW_RECIPES = ["detail_clod", "detail_mushlight", "detail_bone"] as const;
/** Mindestanzahl je Typ auf dem 3×3-Feld (Erwartung ≈ Dichte · 9 · ~0.9 Cluster-Mittel).
 *
 * Vertragsänderung 2026-12-01 (Lane m11-render3d-boden-stempel-dichte, Vorgabe-
 * Briefing „Boden liest als Stempel-Teppich"): die alten Floors (tuft 1800,
 * pebble 800, leaf 400, clod 300) aus m11-render3d-ground-detail (29.11.)
 * pinnten den dichten Teppich fest. Das neue Soll ist ausdrücklich WENIGER
 * Masse (Gesamt ≤ 55 % des Ist, tuft/pebble/moss_fleck deutlich seltener).
 * Neue Floors = ~65 % des neuen Ist (3×3, Seed 1234) — sie fangen weiterhin
 * „Art verschwunden/zu dünn" ab, ohne die absichtliche Ausdünnung zu blocken.
 */
const MIN_PER_TYPE: Record<string, number> = {
  detail_tuft: 620, // Ist 945 (vorher 1 950)
  // K353: helle Sprenkel halbiert (Dichte 77->38 / 46->23); Floors entsprechend.
  detail_pebble: 130, // Ist ~195 (vorher 391)
  detail_leaf: 65, // Ist ~101 (vorher 202)
  detail_clod: 150, // Ist 241 (vorher 895)
  detail_mushlight: 80, // Ist 102 (unverändert)
  detail_bone: 120, // Ist 179 (vorher 528)
};

const FIELD = generateChunks(0, 0, 3, 3, 1234);

function countByType(list: DetailInstance[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of list) out[d.recipeId] = (out[d.recipeId] ?? 0) + 1;
  return out;
}

describe("ground-detail (m11-render3d-ground-detail #17183)", () => {
  it("gleicher Seed → identische Instanzlisten (Determinismus mit Clustering)", () => {
    const a = placeDetails(FIELD, 1234, MOOR_DETAILS);
    const b = placeDetails(FIELD, 1234, MOOR_DETAILS);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);
  });

  it("neue Rezept-IDs im Detail-Set registriert, Sprite-Indizes im Atlas", () => {
    const ids = MOOR_DETAILS.details.map((r) => r.id);
    for (const id of NEW_RECIPES) expect(ids).toContain(id);
    for (const r of MOOR_DETAILS.details) {
      expect(r.sprite).toBeGreaterThanOrEqual(0);
      expect(r.sprite).toBeLessThan(SPRITE_COUNT);
      expect(r.sizeM[0]).toBeGreaterThan(0);
      expect(r.sizeM[1]).toBeGreaterThan(0);
    }
  });

  it("alle Rezepte kommen vor und erfüllen die Mindestanzahl (3×3, Seed 1234)", () => {
    const counts = countByType(placeDetails(FIELD, 1234, MOOR_DETAILS));
    for (const r of MOOR_DETAILS.details) {
      expect(counts[r.id] ?? 0).toBeGreaterThan(0);
      // m11-world-boden-detail K2: neue Boden-Decal-Typen pinnen ihre eigenen
      // Floors in tests/worldgen-boden-detail.test.ts (MIN_PER_TYPE dort) —
      // hier nur die klassischen Typen (Default 0).
      expect(counts[r.id] ?? 0).toBeGreaterThanOrEqual(MIN_PER_TYPE[r.id] ?? 0);
    }
  });

  it("Pilzlichter aufrecht, Klumpen/Knochen flach (Rezept-Flag durchgereicht)", () => {
    const list = placeDetails(FIELD, 1234, MOOR_DETAILS);
    for (const d of list) {
      if (d.recipeId === "detail_mushlight") expect(d.upright).toBe(true);
      if (d.recipeId === "detail_clod" || d.recipeId === "detail_bone") expect(d.upright).toBe(false);
    }
  });

  it("Cluster-Variation: Dichte variiert zwischen 8-m-Zellen, kahle Stellen vorhanden", () => {
    const list = placeDetails(FIELD, 1234, MOOR_DETAILS).filter((d) => d.recipeId === "detail_clod");
    const CELL = 8;
    const N = (3 * CHUNK_SIZE) / CELL; // 12×12 Zellen à 8 m
    const grid = new Array(N * N).fill(0);
    for (const d of list) {
      const gx = Math.min(N - 1, Math.floor(d.x / CELL));
      const gy = Math.min(N - 1, Math.floor(d.y / CELL));
      grid[gy * N + gx]++;
    }
    const occupied = grid.filter((n) => n > 0);
    expect(Math.max(...grid)).toBeGreaterThan(0);
    // max/min der belegten Zellen > 3 → sichtbare Cluster statt Gleichverteilung
    expect(Math.max(...occupied) / Math.min(...occupied)).toBeGreaterThan(3);
    // Kahle Stellen: mindestens 10 % der 8-m-Zellen leer
    expect(grid.filter((n) => n === 0).length).toBeGreaterThanOrEqual(N * N * 0.1);
  });

  it("anderer Seed → andere Platzierung (auch bei den neuen Typen)", () => {
    const a = placeDetails(FIELD, 1234, MOOR_DETAILS);
    const b = placeDetails(FIELD, 999, MOOR_DETAILS);
    expect(a).not.toEqual(b);
    const aClods = a.filter((d) => d.recipeId === "detail_clod").map((d) => `${d.x},${d.y}`);
    const bClods = b.filter((d) => d.recipeId === "detail_clod").map((d) => `${d.x},${d.y}`);
    expect(aClods).not.toEqual(bClods);
  });

  it("Mindestabstand innerhalb eines Typs bleibt (Gitterzellen disjunkt, auch im Cluster)", () => {
    const chunk = FIELD[0];
    const list = placeDetailsForChunk(chunk, 1234, MOOR_DETAILS);
    for (const recipeId of NEW_RECIPES) {
      const sub = list.filter((d) => d.recipeId === recipeId);
      for (let i = 0; i < sub.length; i++) {
        for (let j = i + 1; j < sub.length; j++) {
          const dist = Math.hypot(sub[i].x - sub[j].x, sub[i].y - sub[j].y);
          expect(dist).toBeGreaterThan(0.15);
        }
      }
    }
  });

  it("nur begehbare Zellen (auch die neuen Typen)", () => {
    const list = placeDetails(FIELD, 1234, MOOR_DETAILS);
    for (const d of list) {
      const cx = Math.floor(d.x / CHUNK_SIZE);
      const cy = Math.floor(d.y / CHUNK_SIZE);
      const chunk = FIELD.find((c) => c.cx === cx && c.cy === cy)!;
      const lx = Math.floor(d.x) - cx * CHUNK_SIZE;
      const ly = Math.floor(d.y) - cy * CHUNK_SIZE;
      expect(chunk.mask[ly * CHUNK_SIZE + lx]).toBe(CELL_WALKABLE);
    }
  });
});
