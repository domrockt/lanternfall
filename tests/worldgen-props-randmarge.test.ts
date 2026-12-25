/**
 * tests/worldgen-props-randmarge.test.ts — Lane m11-worldgen-props-placeprops-marge (K3, #24907).
 *
 * Feldrand-Marge für die Worldgen-Platzierung (placeProps in src/worldgen/props.ts):
 * Instanzen bleiben ≥ 1,5 m von allen 4 Feldkanten entfernt (analog
 * PROP_FELDRAND_MARGE_M in src/render3d/propsGltf.ts für die GLB-Extras,
 * Lane m11-render3d-props-feldrand-abstand) — Instanzen im Randband klemmen
 * in/über die Barrier-Wände. Empirie (Vorher-Beleg
 * (interner Beleg)):
 * ruin_chapel_wall, Worldgen-Basis (126.727, 6.965), gerendert nach
 * bindingOffsetPosition (128.61, 9.03) — der Ost-Beleg-Clipper.
 *
 * Negativ-Check: OHNE Marge enthält der ungefilterte Chunk-Pfad genau diese
 * Band-Instanzen (Σ placePropsForChunk am 4×4-Feld) — der Test rot, wenn der
 * Ausschluss entfernt wird. Kernband-Pin (analog propsGltf-Lane): die
 * Kernband-Verteilung je Typ ist als Counts gepinnt — jede Änderung im Kernband
 * zwingt zu bewusstem Re-Pin; die Marge selbst löscht ausschließlich im Band.
 */
import { describe, expect, it } from "vitest";
import { CHUNK_SIZE, generateChunks, type ChunkTerrain } from "../src/worldgen/terrain";
import {
  PROP_FELDRAND_MARGE_M,
  placeProps,
  placePropsForChunk,
  type PropInstance,
} from "../src/worldgen/props";
import { MOOR_SET } from "../assets/world/moor-set";
import { RUINS_SET } from "../assets/world/ruins-set";

/** Produktions-Feld: 4×4 Chunks = 128 m (= FIELD in src/render3d/worldfield.ts). */
function prodField(seed: number): ChunkTerrain[] {
  return generateChunks(0, 0, 4, 4, seed);
}

const M = PROP_FELDRAND_MARGE_M;
const FIELD_M = 4 * CHUNK_SIZE; // 128 — SSOT: render3d/worldfield.ts FIELD_M (hier gespiegelt, Weltgen sieht render3d nicht)
const imBand = (x: number, y: number): boolean =>
  x < M || y < M || x > FIELD_M - M || y > FIELD_M - M;

const round3 = (v: number): number => Math.round(v * 1000) / 1000;
const fingerprintOf = (p: PropInstance): string =>
  `${p.typeId}|${p.x}|${p.y}|${p.scale}|${p.rotDeg}`;

/** Kernband-Counts je TypeId (Pin-Basis). */
function kernCounts(inst: PropInstance[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const p of inst) if (!imBand(p.x, p.y)) counts[p.typeId] = (counts[p.typeId] ?? 0) + 1;
  return counts;
}

describe("worldgen placeProps — Feldrand-Marge 1,5 m (Lane m11-worldgen-props-placeprops-marge)", () => {
  it("keine placeProps-Instanz im 1,5-m-Randband (MOOR_SET + alle RUINS_SET-Typen, Seed 1234, Produktionsfeld 4×4)", () => {
    const field = prodField(1234);
    for (const set of [MOOR_SET, RUINS_SET]) {
      const inst = placeProps(field, 1234, set);
      expect(inst.length).toBeGreaterThan(0);
      const violen = inst.filter((p) => imBand(p.x, p.y));
      expect(violen, `${set.id}: ${JSON.stringify(violen.slice(0, 5))}`).toEqual([]);
      // Jeder Rezept-Typ bleibt feldweit vertreten (Marge löscht nichts im Kernband).
      const types = new Set(inst.map((p) => p.typeId));
      for (const r of set.props) {
        const vorhanden = inst.some((p) => p.typeId === r.id);
        if (!vorhanden) continue;
        expect(types.has(r.id), `${set.id}/${r.id}`).toBe(true);
      }
    }
  });

  it("Negativ-Check: ohne Marge rot — Kapellenwand-Basis (126.727, 6.965) im ungefilterten Chunk-Pfad, von placeProps verworfen", () => {
    const field = prodField(1234);
    // Ungefilterter Ist-Stand: Σ placePropsForChunk (kennt die Feldgrenze nicht).
    const roh: PropInstance[] = [];
    for (const chunk of field) roh.push(...placePropsForChunk(chunk, 1234, RUINS_SET));
    const rohBand = roh.filter((p) => imBand(p.x, p.y));
    // Ohne Marge gibt es Randband-Instanzen (sonst wäre der Fix wirkungslos).
    expect(rohBand.length).toBeGreaterThan(0);
    // Die Kapellenwand-Basis des Ost-Belegs existiert ungefiltert …
    const kapelle = rohBand.find((p) => p.typeId === "ruin_chapel_wall");
    expect(kapelle).toBeDefined();
    expect(round3(kapelle!.x)).toBe(126.727);
    expect(round3(kapelle!.y)).toBe(6.965);
    // … und wird von placeProps (Marge) nicht mehr ausgeliefert.
    const gefiltert = placeProps(field, 1234, RUINS_SET);
    expect(gefiltert.find((p) => round3(p.x) === 126.727 && round3(p.y) === 6.965)).toBeUndefined();
    expect(gefiltert.filter((p) => imBand(p.x, p.y))).toEqual([]);
  });

  it("deterministisch über 3 Seeds (gleicher Seed ⇒ byte-identische Liste, keine Band-Verstöße)", () => {
    for (const seed of [777, 1234, 20260115]) {
      for (const set of [MOOR_SET, RUINS_SET]) {
        const a = placeProps(prodField(seed), seed, set);
        const b = placeProps(prodField(seed), seed, set);
        expect(a.map(fingerprintOf)).toEqual(b.map(fingerprintOf));
        expect(a.filter((p) => imBand(p.x, p.y))).toEqual([]);
      }
    }
  });

  it("Kernband-Pin: Verteilung je Typ im Kernband unverändert (Counts, Seed 1234) — Re-Pin erzwingen, wenn Kernband-Platzierung absichtlich ändert", () => {
    // Counts aus dem Ist-Stand NACH der Marge (K2 #24906). Die Marge entfernt
    // ausschließlich Band-Instanzen (Vorher-Beleg: MOOR 16, RUINS 9 im Band) —
    // die Kernband-Counts sind gegenüber dem Vor-Fix bytegleich.
    const moor = kernCounts(placeProps(prodField(1234), 1234, MOOR_SET));
    const ruinen = kernCounts(placeProps(prodField(1234), 1234, RUINS_SET));
    expect(moor).toEqual({
      moor_bush: 88,
      // STIL 2026-12-23: 80 % weniger Pilze (Dichte 22 -> 4 je Chunk)
      moor_mushroom: 40,
      moor_stone: 145,
    });
    // Re-Pin (K2 m11-look-lichtung-komposition-r2): die Kompositions-Streuung
    // aendert die Kernband-Verteilung GEWOLLT (Cluster + Randverdichtung, Lichtung/
    // Pfad kahl) — Counts neu gemessen auf dieser Basis. Vertrag der Datei bleibt:
    // 0 Instanzen im 1,5-m-Randband.
    expect(ruinen).toEqual({
      ruin_chapel_wall: 11,
      ruin_column: 46,
      ruin_fence: 72,
      ruin_fallen_arch: 1,
      ruin_grave: 108,
      ruin_stairs: 1,
      ruin_statue: 1,
      ruin_wall: 51,
      ruin_well: 1,
    });
  });
});
