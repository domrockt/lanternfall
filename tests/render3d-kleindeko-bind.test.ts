/**
 * tests/render3d-kleindeko-bind.test.ts — Lane m11-render3d-kleindeko-bind (K4).
 *
 * Pins der Kleindeko-Bindung (Grafik-Todo 1.16): moor-totholzast + moor-wurzel
 * als PROP_GLB_EXTRAS-Ring (Muster moor-baum-totholz), moor-knochen bewusst
 * DRAUSSEN (keine AD-PASS-Fassung, FAIL 2/5 R3 — m11-props-moor-recover).
 *
 * Belege: ~/games/.evidence/m11-render3d-kleindeko-bind/ (Probe vorher/nachher,
 * Diag propbake:atlas4:solid = 56 960 Tris), Lane-Doku docs/lanes/
 * m11-render3d-kleindeko-bind.md.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-ignore
import { join, resolve } from "node:path";
// Node-Builtins in Vitest (Muster tests/audio-mix.test.ts).
declare const __dirname: string;
import { FIELD_M } from "../src/render3d/worldfield";
import {
  PROP_GLB_BINDINGS,
  PROP_GLB_EXTRAS,
  PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK,
  atlasTileRect,
  placeInstances,
  propBakeGroups,
  propBakePlan,
  selectInstancesWithinBudget,
} from "../src/render3d/propsGltf";

const REPO = resolve(__dirname, "..");

/** GLB-Dreiecke (JSON-Chunk, Accessoren, mode 4) — Zählbasis K1-Probe. */
function countGlbTris(path: string): number {
  const buf = readFileSync(path);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("kein GLB-Magic");
  let off = 12;
  let json: {
    accessors: { count: number }[];
    meshes?: { primitives: { mode?: number; indices?: number; attributes: { POSITION: number } }[] }[];
  } | null = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    if (type === 0x4e4f534a) json = JSON.parse(buf.subarray(off + 8, off + 8 + len).toString("utf8"));
    off += 8 + len;
  }
  let tris = 0;
  for (const mesh of json?.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if (prim.mode !== undefined && prim.mode !== 4) continue;
      if (prim.indices !== undefined) tris += json!.accessors[prim.indices].count / 3;
      else tris += json!.accessors[prim.attributes.POSITION].count / 3;
    }
  }
  return tris;
}

describe("Kleindeko-Bindung: EXTRAS-Einträge (K2)", () => {
  it("moor-totholzast: Ring 4–52 m, seed 907, 20 Instanzen, h 0.5, kein Schattenwurf", () => {
    const e = PROP_GLB_EXTRAS.find((x) => x.name === "moor-totholzast");
    expect(e).toMatchObject({ count: 20, rMin: 4, rMax: 52, seed: 907, targetHeight: 0.5, shadow: false });
  });

  it("moor-wurzel: Ring 5–50 m, seed 908, 18 Instanzen, h 0.45, kein Schattenwurf", () => {
    const e = PROP_GLB_EXTRAS.find((x) => x.name === "moor-wurzel");
    expect(e).toMatchObject({ count: 18, rMin: 5, rMax: 50, seed: 908, targetHeight: 0.45, shadow: false });
  });

  it("moor-knochen bleibt DRAUSSEN (AD-FAIL 2/5 R3, kein Re-Forge in dieser Lane)", () => {
    expect(PROP_GLB_EXTRAS.find((x) => x.name === "moor-knochen")).toBeUndefined();
  });

  it("GLB-Tris gepinnt (K1, GLB-Accessor): totholzast 1498, wurzel 1500", () => {
    expect(countGlbTris(join(REPO, "public/v2/props/moor-totholzast.glb"))).toBe(1498);
    expect(countGlbTris(join(REPO, "public/v2/props/moor-wurzel.glb"))).toBe(1500);
  });
});

describe("Kleindeko-Platzierung: deterministischer Ring (K2)", () => {
  const totholzast = PROP_GLB_EXTRAS.find((x) => x.name === "moor-totholzast")!;
  const wurzel = PROP_GLB_EXTRAS.find((x) => x.name === "moor-wurzel")!;

  it("gleicher Seed ⇒ bitgleiche Ring-Positionen (Feld-Mitte als Anker)", () => {
    const a = placeInstances(totholzast.count, totholzast.rMin, totholzast.rMax, totholzast.seed, FIELD_M / 2, FIELD_M / 2);
    const b = placeInstances(totholzast.count, totholzast.rMin, totholzast.rMax, totholzast.seed, FIELD_M / 2, FIELD_M / 2);
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
    const w = placeInstances(wurzel.count, wurzel.rMin, wurzel.rMax, wurzel.seed, FIELD_M / 2, FIELD_M / 2);
    const w2 = placeInstances(wurzel.count, wurzel.rMin, wurzel.rMax, wurzel.seed, FIELD_M / 2, FIELD_M / 2);
    expect(w).toEqual(w2);
  });

  it("alle Positionen im Ring [rMin, rMax] zur Anker-Mitte und in der Feldrand-Marge", () => {
    for (const e of [totholzast, wurzel]) {
      const spots = placeInstances(e.count, e.rMin, e.rMax, e.seed, FIELD_M / 2, FIELD_M / 2);
      expect(spots.length).toBe(e.count); // Feld-Mitte: kein Randverwurf erwartet
      for (const s of spots) {
        const d = Math.hypot(s.x - FIELD_M / 2, s.z - FIELD_M / 2);
        expect(d).toBeGreaterThanOrEqual(e.rMin - 1e-9);
        expect(d).toBeLessThanOrEqual(e.rMax + 1e-9);
        expect(s.x).toBeGreaterThanOrEqual(1.5);
        expect(s.z).toBeGreaterThanOrEqual(1.5);
        expect(s.x).toBeLessThanOrEqual(FIELD_M - 1.5);
        expect(s.z).toBeLessThanOrEqual(FIELD_M - 1.5);
      }
    }
  });

  it("verstreut, keine Felder: Ring-Positionen der beiden Rezepte überlappen nicht clump-artig (≥ 8 verschiedene Distanz-Ringe à 5 m)", () => {
    const all = [totholzast, wurzel].flatMap((e) =>
      placeInstances(e.count, e.rMin, e.rMax, e.seed, FIELD_M / 2, FIELD_M / 2),
    );
    const rings = new Set(all.map((s) => Math.floor(Math.hypot(s.x - FIELD_M / 2, s.z - FIELD_M / 2) / 5)));
    expect(rings.size).toBeGreaterThanOrEqual(8);
  });
});

describe("Budget-Erhalt (K3/K4)", () => {
  it("selectInstancesWithinBudget: 5000er-Cap unverändert — 4×1500-Tris-Kandidaten in EINEM Chunk ⇒ 3 gewählt, 1 skipped", () => {
    const inst = (i: number) => ({ typeId: "t", x: 32 + i, y: 32 + i, rotDeg: 0, scale: 1 });
    const candidates = [0, 1, 2, 3].map((i) => ({ typeId: "t", inst: inst(i), tris: 1500 }));
    const { chosen, skipped } = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    expect(chosen.length).toBe(3);
    expect(skipped).toBe(1);
  });

  it("Backe-Plan: 18 Tiles (5 Atlanten), Atlas-4-Gruppe trägt genau die 2 Kleindeko-Extras", () => {
    // Muster realer Build (instancing-Test realChosenTypes): Bindungen ohne
    // eigene Worldgen-Instanzen (moor_geroell_*, Wandfuß-Pfad) tragen keine Tiles.
    const keysWithInstances = new Set(
      Object.keys(PROP_GLB_BINDINGS).filter((k) => !k.startsWith("moor_geroell")),
    );
    const plan = propBakePlan(keysWithInstances);
    expect(plan.length).toBe(18);
    const groups = propBakeGroups(plan);
    const atlas4 = groups.filter((g) => g.atlas === 4);
    expect(atlas4.length).toBe(1);
    expect(atlas4[0].shadow).toBe(false);
    expect([...atlas4[0].keys].sort()).toEqual(["moor-totholzast", "moor-wurzel"]);
    expect(plan.find((e) => e.key === "moor-knochen")).toBeUndefined();
    expect(atlasTileRect(plan.length - 1).atlas).toBe(4);
  });
});
