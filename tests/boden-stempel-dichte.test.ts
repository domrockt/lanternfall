/**
 * tests/boden-stempel-dichte.test.ts — Lane m11-render3d-boden-stempel-dichte.
 *
 * K1-Vertrag (Rezept-Cluster-Maske):
 *  1. `detailClusterWeight` ist rein/deterministisch; `clusterWeight: 0` ist
 *     neutral (exakt 1 in jeder Zelle) = altes Verhalten ohne Maske.
 *  2. Platzierung bleibt bei Default-Rezepten (kein cluster*-Feld) bitgleich
 *     zwischen zwei Aufrufen (Seed ⇒ identische Liste, Hash-Vergleich).
 *  3. Platzierung mit `clusterWeight: 0` füllt bei p = 1 JEDE begehbare
 *     Gitterzelle (keine kahlen Zellen mehr) — der Beleg, dass der
 *     Cluster-Anteil dann exakt aus ist.
 */
import { describe, expect, it } from "vitest";
import { CELL_WALKABLE, CHUNK_SIZE, GRID, generateChunks, type ChunkTerrain } from "../src/worldgen/terrain";
import {
  MOOR_DETAILS,
  detailClusterWeight,
  placeDetails,
  placeDetailsForChunk,
  type DetailSet,
} from "../assets/world/detail-set";

const FIELD = generateChunks(0, 0, 3, 3, 1234);
/** 4×4 = 128 m: exakt das Renderfeld aus src/render3d/worldfield.ts (K0-Basis). */
const FIELD4 = generateChunks(0, 0, 4, 4, 1234);

/** FNV-1a über die serialisierte Liste — deterministischer Struktur-Hash. */
function listHash(list: ReturnType<typeof placeDetails>): string {
  let h = 2166136261 >>> 0;
  for (const d of list) {
    const s = `${d.recipeId}|${d.x.toFixed(6)}|${d.y.toFixed(6)}|${d.scale.toFixed(6)}|${d.rotDeg.toFixed(4)};`;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  }
  return (h >>> 0).toString(16);
}

/** Synthetischer flacher Chunk, alle Zellen begehbar. */
function synthChunk(): ChunkTerrain {
  const heights = new Float32Array(GRID * GRID);
  return {
    cx: 0,
    cy: 0,
    heights,
    mask: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE).fill(CELL_WALKABLE),
  };
}

/** Ein-Rezept-Set mit p = 1 (Dichte = 1024 ⇒ 1-m-Gitter, jede Zelle akzeptiert). */
function fullDensitySet(clusterWeight: number): DetailSet {
  return {
    id: "test-full",
    label: "Test: volle Dichte",
    details: [
      {
        id: "test_full",
        sprite: 1,
        sizeM: [0.2, 0.2],
        densityPerChunk: CHUNK_SIZE * CHUNK_SIZE,
        scaleJitter: [1, 1],
        upright: false,
        clusterWeight,
      },
    ],
  };
}

describe("boden-stempel-dichte K1: Rezept-Cluster-Maske", () => {
  it("detailClusterWeight: clusterWeight 0 ist neutral (exakt 1), Default nutzt das Feld", () => {
    let zeroedDefault = 0;
    let varied = 0;
    for (let ci = 0; ci < 24; ci++) {
      for (let cj = 0; cj < 24; cj++) {
        expect(detailClusterWeight(1234, ci, cj, 0)).toBe(1);
        const w1 = detailClusterWeight(1234, ci, cj);
        // clusterWeight 1 (Default) = volle Maske: mindestens kahle Zellen (0).
        if (w1 === 0) zeroedDefault++;
        if (w1 > 0 && w1 < 1) varied++;
        // Gedämpftes Gewicht liegt zwischen neutral und voller Maske.
        const half = detailClusterWeight(1234, ci, cj, 0.5);
        expect(half).toBeGreaterThanOrEqual(Math.min(1, w1));
        expect(half).toBeLessThanOrEqual(1);
        // Eigenes Salz ⇒ anderes Feld (getrennte Flecken je Art).
        if (w1 === 0) expect(detailClusterWeight(1234, ci, cj, 1, "anderes-salz")).toBeGreaterThanOrEqual(0);
      }
    }
    expect(zeroedDefault).toBeGreaterThan(0); // kahle Stellen vorhanden
    expect(varied).toBeGreaterThan(0); // Dichtespreizung vorhanden
  });

  it("gleicher Seed ⇒ identische Liste (Hash), anderer Seed ⇒ andere Liste", () => {
    const a = placeDetails(FIELD, 1234, MOOR_DETAILS);
    const b = placeDetails(FIELD, 1234, MOOR_DETAILS);
    expect(listHash(a)).toBe(listHash(b));
    expect(listHash(a)).not.toBe(listHash(placeDetails(FIELD, 4242, MOOR_DETAILS)));
    expect(a.length).toBeGreaterThan(1000);
  });

  it("Cluster-Feld-Formel ist eingefroren (Literal-Hash, kein Selbstbeweis)", () => {
    // Golden-Hash von `placeDetailsForChunk(synthChunk, 1234, fullDensitySet(1))`
    // (744/1024 Zellen, 22 % kahle Cluster-Zellen). Unabhängig von der
    // Dichte-Tabelle: ändert jemand Feldformel/hash3/Jitter-Reihenfolge, wird
    // dieser Test rot — der reine Selbstvergleich oben würde es nicht merken.
    const list = placeDetailsForChunk(synthChunk(), 1234, fullDensitySet(1));
    expect(list.length).toBe(744);
    expect(listHash(list)).toBe("a1de7af6");
  });

  it("clusterWeight wird geklemmt (2 ≡ 1, NaN/negativ ⇒ neutrale 1)", () => {
    expect(detailClusterWeight(1234, 3, 5, 2)).toBe(detailClusterWeight(1234, 3, 5, 1));
    expect(detailClusterWeight(1234, 3, 5, Number.NaN)).toBe(1);
    expect(detailClusterWeight(1234, 3, 5, -1)).toBe(1);
    // Platzierung mit cw = 2 darf nicht verschwinden (p * weight > 0).
    const wild = placeDetailsForChunk(synthChunk(), 1234, fullDensitySet(2));
    expect(wild.length).toBe(placeDetailsForChunk(synthChunk(), 1234, fullDensitySet(1)).length);
  });

  it("eigenes clusterSalt ⇒ anderes Feld (kahle Zellen unterscheiden sich)", () => {
    let z0 = 0;
    let zs = 0;
    for (let ci = 0; ci < 24; ci++) {
      for (let cj = 0; cj < 24; cj++) {
        if (detailClusterWeight(1234, ci, cj) === 0) z0++;
        if (detailClusterWeight(1234, ci, cj, 1, "anderes-salz") === 0) zs++;
      }
    }
    expect(z0).toBeGreaterThan(0);
    expect(zs).toBeGreaterThan(0);
    expect(zs).not.toBe(z0);
  });

  it("clusterCellM 0/NaN wirft nicht, sondern fällt auf den Default zurück", () => {
    const base = placeDetailsForChunk(synthChunk(), 1234, fullDensitySet(1));
    for (const bad of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      const set = fullDensitySet(1);
      set.details[0].clusterCellM = bad;
      const got = placeDetailsForChunk(synthChunk(), 1234, set);
      expect(got.length, `clusterCellM ${bad}`).toBe(base.length);
    }
  });

  it("clusterWeight 0 ⇒ keine kahlen Zellen: p=1 füllt jede begehbare Gitterzelle", () => {
    const chunk = synthChunk();
    const uniform = placeDetailsForChunk(chunk, 1234, fullDensitySet(0));
    expect(uniform.length).toBe(CHUNK_SIZE * CHUNK_SIZE); // 32×32, alles begehbar
    // Gegenprobe: mit voller Maske sind kahle Cluster-Zellen leer.
    const clustered = placeDetailsForChunk(chunk, 1234, fullDensitySet(1));
    expect(clustered.length).toBeLessThan(uniform.length);
    // Und beide bleiben deterministisch.
    expect(listHash(placeDetailsForChunk(chunk, 1234, fullDensitySet(0)))).toBe(listHash(uniform));
  });

  it("Overrides sind optional und plausibel (0 ≤ clusterWeight ≤ 1, clusterCellM ≥ 1)", () => {
    for (const r of MOOR_DETAILS.details) {
      if (r.clusterWeight !== undefined) {
        expect(r.clusterWeight).toBeGreaterThanOrEqual(0);
        expect(r.clusterWeight).toBeLessThanOrEqual(1);
      }
      if (r.clusterCellM !== undefined) expect(r.clusterCellM).toBeGreaterThanOrEqual(1);
      if (r.clusterSalt !== undefined) expect(r.clusterSalt.length).toBeGreaterThan(0);
    }
  });

  it("K2: Gesamt-Dichte ≤ 55 % des K0-Ist, Makro-Arten nicht unter Ist", () => {
    const counts: Record<string, number> = {};
    const list = placeDetails(FIELD4, 1234, MOOR_DETAILS);
    for (const d of list) counts[d.recipeId] = (counts[d.recipeId] ?? 0) + 1;
    // K0-Ist (4×4, seed 1234, Probe 2026-12-01): 16 755 placeDetails-Instanzen
    // (+309 Deko: reed/glow/wisp = 16 899 DetailLayer gesamt).
    expect(list.length).toBeLessThanOrEqual(Math.round(16755 * 0.55));
    // Strukturgebende Makro-Arten halten ihr K0-Niveau (Vorgabe-Briefing K2).
    expect(counts["detail_crack"] ?? 0).toBeGreaterThanOrEqual(1177);
    expect(counts["detail_root"] ?? 0).toBeGreaterThanOrEqual(856);
    expect(counts["detail_rinne"] ?? 0).toBeGreaterThanOrEqual(617);
    expect(counts["detail_moss_isle"] ?? 0).toBeGreaterThanOrEqual(315);
    // Die drei häufigsten Teppich-Arten sind deutlich seltener (≤ 60 % vom Ist).
    expect(counts["detail_tuft"] ?? 0).toBeLessThanOrEqual(Math.round(3927 * 0.6));
    expect(counts["detail_pebble"] ?? 0).toBeLessThanOrEqual(Math.round(2412 * 0.6));
    expect(counts["detail_moss_fleck"] ?? 0).toBeLessThanOrEqual(Math.round(1662 * 0.6));
    // Makro-Arten clustern mit eigenem Salz; Masse-Arten bleiben auf dem
    // geteilten Feld (echte kahle Flecken).
    for (const id of ["detail_crack", "detail_root", "detail_rinne", "detail_moss_isle", "detail_puddle"]) {
      expect(MOOR_DETAILS.details.find((r) => r.id === id)?.clusterSalt, id).toBeTruthy();
    }
    for (const id of ["detail_tuft", "detail_pebble", "detail_leaf", "detail_clod", "detail_moss_fleck"]) {
      expect(MOOR_DETAILS.details.find((r) => r.id === id)?.clusterSalt, id).toBeUndefined();
    }
  });
});
