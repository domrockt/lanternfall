import { describe, expect, it } from "vitest";
import { MAX_PROP_TRIANGLES, SHADOW_HEIGHT_M, TEXEL_DENSITY, type PropSet } from "../../assets/world/prop-set";
import { MOOR_SET } from "../../assets/world/moor-set";
import { RUINS_SET } from "../../assets/world/ruins-set";
import { CELL_WALKABLE, CHUNK_SIZE, generateChunk, generateChunks } from "./terrain";
import { placeProps, placePropsForChunk, type PropInstance } from "./props";

const SETS: PropSet[] = [MOOR_SET, RUINS_SET];

describe("worldgen Rezept-Regeln (assets/world)", () => {
  it("jeder Typ hält Dreiecksbudget, Schatten-Regel und Texeldichte ein", () => {
    for (const set of SETS) {
      expect(set.props.length).toBeGreaterThanOrEqual(3);
      for (const r of set.props) {
        expect(r.triangleBudget).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
        expect(r.castsShadow).toBe(r.heightM > SHADOW_HEIGHT_M);
        expect(r.texelDensity).toBe(TEXEL_DENSITY);
        expect(r.densityPerChunk).toBeGreaterThan(0);
        expect(r.placement.maskOnly).toBe("walkable");
        expect(r.placement.minSpacingM).toBeGreaterThan(0);
        expect(r.placement.scaleJitter[0]).toBeLessThanOrEqual(r.placement.scaleJitter[1]);
        expect(r.forgeDraft.parts.length).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe("worldgen Requisiten-Platzierung (deterministisch, nur begehbar)", () => {
  const field = generateChunks(-1, -1, 3, 3, 4242);

  it("gleicher Seed → identische Instanzliste", () => {
    const a = placeProps(field, 4242, MOOR_SET);
    const b = placeProps(field, 4242, MOOR_SET);
    expect(a.length).toBeGreaterThan(0);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("alle Instanzen liegen auf begehbaren Zellen (nie Wasser/Klippe/Fels)", () => {
    for (const set of SETS) {
      for (const inst of placeProps(field, 99, set)) {
        const cx = Math.floor(inst.x / CHUNK_SIZE);
        const cy = Math.floor(inst.y / CHUNK_SIZE);
        const chunk = field.find((c) => c.cx === cx && c.cy === cy);
        expect(chunk).toBeDefined();
        const lx = Math.floor(inst.x) - cx * CHUNK_SIZE;
        const ly = Math.floor(inst.y) - cy * CHUNK_SIZE;
        expect(chunk!.mask[ly * CHUNK_SIZE + lx]).toBe(CELL_WALKABLE);
        expect(inst.scale).toBeGreaterThan(0);
      }
    }
  });

  it("Mindestabstand je Typ eingehalten (jittertes Gitter)", () => {
    for (const set of SETS) {
      const all = placeProps(field, 7, set);
      for (const r of set.props) {
        const insts = all.filter((i) => i.typeId === r.id);
        for (let i = 0; i < insts.length; i++) {
          for (let j = i + 1; j < insts.length; j++) {
            const d = Math.hypot(insts[i].x - insts[j].x, insts[i].y - insts[j].y);
            // Gitterzellen überlappen nicht; Jitter ∈ [0.3,0.7]·cell → ≥ 0.55·minSpacing sicher.
            expect(d).toBeGreaterThanOrEqual(0.55 * r.placement.minSpacingM);
          }
        }
      }
    }
  });

  it("Dichte pro Chunk trifft grob das Rezept (Hindernis-Ausfälle eingerechnet)", () => {
    for (const set of SETS) {
      for (const r of set.props) {
        const n = placeProps(field, 5, set).filter((i) => i.typeId === r.id).length;
        const expected = r.densityPerChunk * field.length;
        expect(n).toBeGreaterThan(expected * 0.3);
        expect(n).toBeLessThan(expected * 1.8);
      }
    }
  });

  it("Platzierung pro Chunk und Feld sind konsistent (Summe = Feld)", () => {
    const perChunk = field.map((c) => placePropsForChunk(c, 11, RUINS_SET).length).reduce((a, b) => a + b, 0);
    expect(perChunk).toBe(placeProps(field, 11, RUINS_SET).length);
  });

  it("andere Seeds → andere Platzierung", () => {
    const a: PropInstance[] = placePropsForChunk(field[4], 1, MOOR_SET);
    const b = placePropsForChunk(field[4], 2, MOOR_SET);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });

  it("Einzelchunk-Generator verträgt sich mit generateChunk (Randfall)", () => {
    const c = generateChunk(0, 0, 31337);
    expect(placePropsForChunk(c, 31337, MOOR_SET).every((i) => i.x >= 0 && i.y >= 0 && i.x < CHUNK_SIZE && i.y < CHUNK_SIZE)).toBe(true);
  });
});
