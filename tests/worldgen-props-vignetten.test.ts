import { describe, expect, it } from "vitest";
import { MOOR_SET } from "../assets/world/moor-set";
import { RUINS_SET } from "../assets/world/ruins-set";
import { CELL_WALKABLE, CHUNK_SIZE, generateChunks } from "../src/worldgen/terrain";
import {
  MAX_PROPS_PER_CHUNK,
  PLACE_PROPS_LEGACY_DEFAULTS,
  placeProps,
  placePropsForChunk,
  PROP_DENSITY_CAP_FAKTOR,
  PROP_TRIANGLE_BUDGET_PER_CHUNK,
  VIGNETTE_BAND_INNER_M,
  VIGNETTE_BAND_OUTER_M,
  VIGNETTE_FREE_M,
  type PropInstance,
} from "../src/worldgen/props";

const SEED = 1234;
const SPAWN = { x: 48, y: 48 }; // Feldmitte von generateChunks(0,0,3,3) == worldfield.findWalkableAnchor ~ Mitte
const FIELD = generateChunks(0, 0, 3, 3, SEED);

/** Begehbare 1-m-Zellen im Ring [r0, r1) um den Spawn. */
function walkableCellsInRing(r0: number, r1: number): number {
  let n = 0;
  for (let my = 0; my < 96; my++) {
    for (let mx = 0; mx < 96; mx++) {
      const d = Math.hypot(mx + 0.5 - SPAWN.x, my + 0.5 - SPAWN.y);
      if (d < r0 || d >= r1) continue;
      const cx = Math.floor(mx / CHUNK_SIZE), cy = Math.floor(my / CHUNK_SIZE);
      const ch = FIELD.find((c) => c.cx === cx && c.cy === cy);
      if (!ch) continue;
      const lx = mx - cx * CHUNK_SIZE, ly = my - cy * CHUNK_SIZE;
      if (ch.mask[ly * CHUNK_SIZE + lx] === CELL_WALKABLE) n++;
    }
  }
  return n;
}

function propsInRing(all: PropInstance[], r0: number, r1: number): PropInstance[] {
  return all.filter((i) => {
    const d = Math.hypot(i.x - SPAWN.x, i.y - SPAWN.y);
    return d >= r0 && d < r1;
  });
}

const SETS: Array<{ name: string; set: typeof MOOR_SET | typeof RUINS_SET }> = [
  { name: "moor", set: MOOR_SET },
  { name: "ruins", set: RUINS_SET },
];

describe("worldgen Vignetten-Platzierung (Karte 7, Zielbild F7)", () => {
  it("gleicher Seed → byte-identische Platzierung (zwei unabhängige Felder)", () => {
    for (const { set } of SETS) {
      const a = placeProps(FIELD, SEED, set);
      const b = placeProps(generateChunks(0, 0, 3, 3, SEED), SEED, set);
      expect(a.length).toBeGreaterThan(0);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });

  it("freie Mitte: kein Prop innerhalb VIGNETTE_FREE_M um den Spawn (Streuung UND Vignette)", () => {
    for (const { set } of SETS) {
      for (const inst of placeProps(FIELD, SEED, set)) {
        const d = Math.hypot(inst.x - SPAWN.x, inst.y - SPAWN.y);
        expect(d).toBeGreaterThanOrEqual(VIGNETTE_FREE_M);
      }
    }
  });

  it("Dichte-Gradient: Props pro begehbarer m² außen (30–40 m) > innen (10–20 m) — konkrete Zahl", () => {
    for (const { set } of SETS) {
      const all = placeProps(FIELD, SEED, set);
      const walkIn = walkableCellsInRing(10, 20);
      const walkOut = walkableCellsInRing(30, 40);
      expect(walkIn).toBeGreaterThan(0);
      expect(walkOut).toBeGreaterThan(0);
      const dIn = propsInRing(all, 10, 20).length / walkIn;
      const dOut = propsInRing(all, 30, 40).length / walkOut;
      expect(dOut).toBeGreaterThan(dIn);
    }
  });

  it("Vignetten-Band: Member liegen im Band, respektieren aber die freie Mitte", () => {
    for (const { set } of SETS) {
      for (const inst of placeProps(FIELD, SEED, set)) {
        if (!inst.vignette) continue;
        const d = Math.hypot(inst.x - SPAWN.x, inst.y - SPAWN.y);
        // Site ≥ BAND_INNER, Member-Streu-Radius kann bis ~3.6 m in Richtung Spawn gehen;
        // hart garantiert ist die freie Mitte:
        expect(d).toBeGreaterThanOrEqual(VIGNETTE_FREE_M);
        expect(d).toBeLessThanOrEqual(VIGNETTE_BAND_OUTER_M + 4); // + Member-Streu-Radius
      }
    }
  });

  it("Dichte-Caps unverändert hart: Chunk-Cap 128, Rezept-Cap ceil(d·1.5), Dreiecks-Budget 10k", () => {
    for (const { set } of SETS) {
      const all = placeProps(FIELD, SEED, set);
      for (const chunk of FIELD) {
        const inChunk = all.filter(
          (i) => Math.floor(i.x / CHUNK_SIZE) === chunk.cx && Math.floor(i.y / CHUNK_SIZE) === chunk.cy,
        );
        expect(inChunk.length).toBeLessThanOrEqual(MAX_PROPS_PER_CHUNK);
        for (const r of set.props) {
          const nR = inChunk.filter((i) => i.typeId === r.id).length;
          expect(nR).toBeLessThanOrEqual(Math.ceil(r.densityPerChunk * PROP_DENSITY_CAP_FAKTOR));
        }
        const tri = inChunk.reduce((sum, i) => sum + (set.props.find((r) => r.id === i.typeId)?.triangleBudget ?? 0), 0);
        expect(tri).toBeLessThanOrEqual(PROP_TRIANGLE_BUDGET_PER_CHUNK);
      }
    }
  });

  it("Legacy-Flag { vignettes:false } = exakt der Streu-Pfad ohne Vignetten/freie Mitte/Gradient", () => {
    for (const { set } of SETS) {
      const legacy = placeProps(FIELD, SEED, set, PLACE_PROPS_LEGACY_DEFAULTS);
      expect(legacy.every((i) => i.vignette === undefined)).toBe(true);
      // Legacy-Chunks == Legacy-Feld (Konsistenz wie im Bestandstest, gleiche Optionen):
      const perChunk = FIELD.map((c) => placePropsForChunk(c, SEED, set).length).reduce((a, b) => a + b, 0);
      expect(perChunk).toBe(legacy.length);
      // Und: Legacy hat Props nahe am Spawn (freie Mitte ist neu):
      const legacyHasNear = legacy.some((i) => Math.hypot(i.x - SPAWN.x, i.y - SPAWN.y) < VIGNETTE_FREE_M);
      expect(legacyHasNear).toBe(true);
      // Re-Pin (K2 m11-look-lichtung-komposition-r2): der Default-Pfad traegt seit
      // dem Kompositions-Dichtefeld WENIGER Instanzen als Legacy (Lichtung/Pfad
      // bleiben kahl) — der fruehere Superset-Vergleich (withVig > legacy) gilt
      // nicht mehr. Vertrag bleibt: der Default-Pfad enthaelt Vignetten-Member
      // (i.vignette gesetzt) und die freie Mitte ist frei (Test oben).
      const withVig = placeProps(FIELD, SEED, set);
      expect(withVig.some((i) => i.vignette !== undefined)).toBe(true);
    }
  });

  it("Kapelle: selten — feldweit höchstens eine; über Seeds überhaupt vorhanden", () => {
    let seedsWithChapel = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const all = placeProps(FIELD, seed, RUINS_SET);
      const chapels = all.filter((i) => i.vignette === "kapelle");
      expect(chapels.length).toBeLessThanOrEqual(3); // Kapellen-Gruppe = bis 3 Member (Wand+Statue+Brunnen)
      if (chapels.length > 0) {
        seedsWithChapel++;
        // alle Kapellen-Member an EINER Site (≤ 4 m auseinander):
        for (const c of chapels) {
          expect(Math.hypot(c.x - chapels[0].x, c.y - chapels[0].y)).toBeLessThanOrEqual(4);
        }
      }
    }
    expect(seedsWithChapel).toBeGreaterThan(0);
    expect(seedsWithChapel).toBeLessThan(40); // selten, aber nicht nie
  });

  it("alle Vignetten-Typen an mindestens einem getesteten Seed vorhanden (Abdeckung)", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40 && seen.size < 4; seed++) {
      for (const inst of [...placeProps(FIELD, seed, MOOR_SET), ...placeProps(FIELD, seed, RUINS_SET)]) {
        if (inst.vignette) seen.add(inst.vignette);
      }
    }
    expect([...seen].sort()).toEqual(["kapelle", "ruinen_ecke", "teich_pilze", "totholz"]);
  });

  it("Member liegen auf begehbaren Zellen und tragen Rezept-Placement-Jitter", () => {
    for (const { set } of SETS) {
      for (const inst of placeProps(FIELD, SEED, set)) {
        const cx = Math.floor(inst.x / CHUNK_SIZE), cy = Math.floor(inst.y / CHUNK_SIZE);
        const ch = FIELD.find((c) => c.cx === cx && c.cy === cy)!;
        const lx = Math.floor(inst.x) - cx * CHUNK_SIZE, ly = Math.floor(inst.y) - cy * CHUNK_SIZE;
        expect(ch.mask[ly * CHUNK_SIZE + lx]).toBe(CELL_WALKABLE);
        expect(inst.scale).toBeGreaterThan(0);
      }
    }
  });
});
