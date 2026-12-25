import { describe, expect, it } from "vitest";
import {
  MAX_PROP_TRIANGLES,
  MAX_TREE_TRIANGLES,
  SHADOW_HEIGHT_M,
  TEXEL_DENSITY,
  type PropSet,
} from "../assets/world/prop-set";
import { MOOR_SET } from "../assets/world/moor-set";
import { RUINS_SET } from "../assets/world/ruins-set";
import { CELL_WALKABLE, CELL_WATER, CHUNK_SIZE, generateChunks, type ChunkTerrain } from "../src/worldgen/terrain";
import {
  comparePropInstances,
  MAX_PROPS_PER_CHUNK,
  placeProps,
  placePropsForChunk,
  PROP_DENSITY_CAP_FAKTOR,
  PLACE_PROPS_LEGACY_DEFAULTS,
  PROP_TRIANGLE_BUDGET_PER_CHUNK,
} from "../src/worldgen/props";

const SETS: PropSet[] = [MOOR_SET, RUINS_SET];
const SEEDS = [4242, 9001];

/** Synthetischer Chunk mit einheitlicher Maske (kein terrain.ts-Generator nötig). */
function syntheticChunk(cx: number, cy: number, cell: number): ChunkTerrain {
  return {
    cx,
    cy,
    heights: new Float32Array((CHUNK_SIZE + 1) * (CHUNK_SIZE + 1)),
    mask: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE).fill(cell),
  };
}

describe("v2-Rezept-Anbindung (K3, m11-worldgen-props-v2)", () => {
  it("Rezept-Regeln: Dreiecksbudget ≤ MAX_PROP_TRIANGLES, castsShadow ⇔ Höhe > SHADOW_HEIGHT_M, texelDensity = TEXEL_DENSITY", () => {
    for (const set of SETS) {
      for (const r of set.props) {
        expect(r.triangleBudget).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
        expect(r.castsShadow).toBe(r.heightM > SHADOW_HEIGHT_M);
        expect(r.texelDensity).toBe(TEXEL_DENSITY);
      }
    }
  });

  it("gleicher Seed → byteidentische Prop-Liste (2 Seeds × je 2 Läufe × beide Sets)", () => {
    for (const seed of SEEDS) {
      const fieldA = generateChunks(-2, -2, 3, 3, seed);
      const fieldB = generateChunks(-2, -2, 3, 3, seed);
      for (const set of SETS) {
        const a = placeProps(fieldA, seed, set);
        const b = placeProps(fieldB, seed, set);
        expect(a.length).toBeGreaterThan(0);
        expect(JSON.stringify(a)).toBe(JSON.stringify(b));
        // Auch der zweite Lauf desselben Feldes ist byte-identisch.
        expect(JSON.stringify(placeProps(fieldA, seed, set))).toBe(JSON.stringify(a));
      }
    }
  });

  it("Dichte-Caps: Rezept-Cap und Gesamt-Cap werden nie überschritten", () => {
    for (const seed of SEEDS) {
      const field = generateChunks(-1, -1, 3, 3, seed);
      for (const set of SETS) {
        for (const chunk of field) {
          const perChunk = placePropsForChunk(chunk, seed, set);
          expect(perChunk.length).toBeLessThanOrEqual(MAX_PROPS_PER_CHUNK);
          for (const r of set.props) {
            const n = perChunk.filter((i) => i.typeId === r.id).length;
            expect(n).toBeLessThanOrEqual(Math.ceil(r.densityPerChunk * PROP_DENSITY_CAP_FAKTOR));
          }
        }
      }
    }
  });

  it("Triangle-Budget: Σ triangleBudget je Chunk ≤ PROP_TRIANGLE_BUDGET_PER_CHUNK; Cap bindet bei pathologischem Rezept hart", () => {
    for (const seed of SEEDS) {
      const field = generateChunks(-1, -1, 3, 3, seed);
      for (const set of SETS) {
        for (const chunk of field) {
          const perChunk = placePropsForChunk(chunk, seed, set);
          const tris = perChunk.reduce((sum, i) => {
            const r = set.props.find((p) => p.id === i.typeId);
            expect(r).toBeDefined();
            return sum + r!.triangleBudget;
          }, 0);
          expect(tris).toBeLessThanOrEqual(PROP_TRIANGLE_BUDGET_PER_CHUNK);
        }
      }
    }
    // Pathologisch: Dichte 4000 × triangleBudget 1500 → ohne Cap ~6 Mio. Dreiecke/Chunk.
    const fatSet = {
      props: [
        {
          id: "fat",
          triangleBudget: MAX_PROP_TRIANGLES,
          heightM: 1,
          castsShadow: true,
          texelDensity: TEXEL_DENSITY,
          densityPerChunk: 4000,
          placement: { maskOnly: "walkable", minSpacingM: 0.25, scaleJitter: [1, 1], rotJitterDeg: 0 },
        },
      ],
    } as unknown as PropSet;
    const walk = syntheticChunk(0, 0, CELL_WALKABLE);
    const list = placePropsForChunk(walk, 42, fatSet);
    const tris = list.length * MAX_PROP_TRIANGLES;
    expect(tris).toBeLessThanOrEqual(PROP_TRIANGLE_BUDGET_PER_CHUNK);
    // Cap bindet wirklich (nicht nur zufällig leer): bis dicht am Budget akzeptiert.
    expect(list.length).toBeGreaterThan(0);
    expect(list.length * MAX_PROP_TRIANGLES).toBeGreaterThan(PROP_TRIANGLE_BUDGET_PER_CHUNK - MAX_PROP_TRIANGLES);

    // Chunk-weit über REZEPT-GRENZEN hinweg: zwei fette (Baum-)Rezepte à MAX_TREE_TRIANGLES —
    // das zweite Rezept bekommt kein Budget mehr, Σ bleibt ≤ Cap (Regression: Budget galt je Rezept).
    const twoFat = {
      props: [0, 1].map((k) => ({
        id: `fattree${k}`,
        triangleBudget: MAX_TREE_TRIANGLES,
        heightM: 2,
        castsShadow: true,
        texelDensity: TEXEL_DENSITY,
        densityPerChunk: 4000,
        placement: { maskOnly: "walkable", minSpacingM: 0.25, scaleJitter: [1, 1], rotJitterDeg: 0 },
      })),
    } as unknown as PropSet;
    const list2 = placePropsForChunk(walk, 42, twoFat);
    const tris2 = list2.reduce((sum, i) => {
      const r = twoFat.props.find((p) => p.id === i.typeId);
      expect(r).toBeDefined();
      return sum + r!.triangleBudget;
    }, 0);
    expect(tris2).toBeLessThanOrEqual(PROP_TRIANGLE_BUDGET_PER_CHUNK);
    expect(tris2).toBeGreaterThan(PROP_TRIANGLE_BUDGET_PER_CHUNK - MAX_TREE_TRIANGLES);
  });

  it("Wasser-Ausschluss: nur-Wasser-Maske → leer; gemischt → nie auf Nicht-begehbar", () => {
    for (const set of SETS) {
      const water = syntheticChunk(4, -7, CELL_WATER);
      expect(placePropsForChunk(water, 123, set)).toEqual([]);
      const walk = syntheticChunk(-4, 7, CELL_WALKABLE);
      const onWalk = placePropsForChunk(walk, 123, set);
      expect(onWalk.length).toBeGreaterThan(0);
      for (const inst of onWalk) {
        const lx = Math.floor(inst.x) - walk.cx * CHUNK_SIZE;
        const ly = Math.floor(inst.y) - walk.cy * CHUNK_SIZE;
        expect(walk.mask[ly * CHUNK_SIZE + lx]).toBe(CELL_WALKABLE);
      }
    }
  });

  it("castsShadow je Instanz: skalierte Höhe (heightM · scale) entscheidet über SHADOW_HEIGHT_M", () => {
    for (const seed of SEEDS) {
      const field = generateChunks(-1, -1, 3, 3, seed);
      for (const set of SETS) {
        for (const inst of placeProps(field, seed, set)) {
          const r = set.props.find((p) => p.id === inst.typeId)!;
          expect(inst.castsShadow).toBe(r.heightM * inst.scale > SHADOW_HEIGHT_M);
        }
      }
    }
    // Beide Seiten der 0,7-m-Grenze kommen in echten Sets vor.
    const field = generateChunks(-1, -1, 3, 3, 4242);
    const flags = SETS.flatMap((set) => placeProps(field, 4242, set).map((i) => i.castsShadow!));
    expect(flags.includes(true)).toBe(true);
    expect(flags.includes(false)).toBe(true);
  });

  it("Randkonsistenz: Σ placePropsForChunk == placeProps; jeder Prop in genau einem Chunk (auch negative Grenzen)", () => {
    for (const seed of SEEDS) {
      const field = generateChunks(-2, -2, 3, 3, seed);
      for (const set of SETS) {
        // Merge-Fix m11-render3d-vignetten-platzierung: Legacy-vs-Legacy (placePropsForChunk
        // ohne Feld-Kontext = Streu-Pfad); Vignetten-Konsistenz: worldgen-props-vignetten.test.ts.
        const all = placeProps(field, seed, set, PLACE_PROPS_LEGACY_DEFAULTS);
        const perChunkSum = field.map((c) => placePropsForChunk(c, seed, set).length).reduce((a, b) => a + b, 0);
        expect(perChunkSum).toBe(all.length);
        for (const inst of all) {
          const cx = Math.floor(inst.x / CHUNK_SIZE);
          const cy = Math.floor(inst.y / CHUNK_SIZE);
          const lx = inst.x - cx * CHUNK_SIZE;
          const ly = inst.y - cy * CHUNK_SIZE;
          expect(lx).toBeGreaterThanOrEqual(0);
          expect(ly).toBeGreaterThanOrEqual(0);
          expect(lx).toBeLessThan(CHUNK_SIZE);
          expect(ly).toBeLessThan(CHUNK_SIZE);
          expect(field.filter((c) => c.cx === cx && c.cy === cy).length).toBe(1);
        }
        // Stabile Totalordnung auch über Chunk-Grenzen hinweg.
        for (let i = 1; i < all.length; i++) {
          expect(comparePropInstances(all[i - 1], all[i])).toBeLessThanOrEqual(0);
        }
      }
    }
  });
});
