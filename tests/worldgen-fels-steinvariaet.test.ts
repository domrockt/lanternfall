/**
 * Steinform-Varietät im Fuß-Band (Lane m11-worldgen-fels-steinvariaet).
 *
 * Pinnt den Leitstein-Hebel in src/worldgen/rocktex.ts: ein fester Anteil der
 * Fuß-Cluster trägt mindestens einen ECKIGEN (sq >= 3) UND GRÖSSEREN
 * (ry >= 2 × Mooskissen-Median) Leitstein; deterministisch je Seed; die
 * Cluster-Bänder der Fels-Kette (40–50 Zentren, 3–6 Steine) bleiben unberührt.
 * Kriterium identisch zur Probe scripts/m11-fels-steinvariaet-probe.mjs.
 */
import { describe, expect, it } from "vitest";
import { buildRockFussStones, ROCK_TEX_PX } from "../src/worldgen/rocktex";

const SEEDS = [118990, 42, 7, 1337, 9001, 314];
const S = ROCK_TEX_PX;

const sqOf = (st: { sq?: number }): number => st.sq ?? 2;
const median = (arr: number[]): number => {
  const a = Float64Array.from(arr).sort();
  return a.length ? a[a.length >> 1] : 0;
};

function leitsteineOf(seed: number) {
  return buildRockFussStones(seed).map((c) => {
    const normal = c.stones.filter((st) => sqOf(st) < 3);
    const medRy = median(normal.map((st) => st.ry));
    return c.stones.filter((st) => sqOf(st) >= 3 && st.ry >= 2 * medRy);
  });
}

describe("worldgen fels_fuss — Leitsteine (Steinform-Varietät)", () => {
  it("Anteil Cluster mit >= 1 Leitstein >= 60 % über alle Seeds", () => {
    for (const seed of SEEDS) {
      const clusters = buildRockFussStones(seed);
      const withLeit = leitsteineOf(seed).filter((l) => l.length >= 1).length;
      const anteil = withLeit / clusters.length;
      expect(
        anteil,
        `Seed ${seed}: Anteil ${anteil} (${withLeit}/${clusters.length}) < 0.6`,
      ).toBeGreaterThanOrEqual(0.6);
    }
  });

  it("Leitsteine sind eckig (sq >= 3) und >= 2× Mooskissen-Median hoch", () => {
    for (const seed of SEEDS) {
      const clusters = buildRockFussStones(seed);
      for (const c of clusters) {
        const normal = c.stones.filter((st) => sqOf(st) < 3);
        const medRy = median(normal.map((st) => st.ry));
        for (const st of c.stones) {
          if (sqOf(st) >= 3) {
            expect(st.ry).toBeGreaterThanOrEqual(2 * medRy);
            expect(st.ry).toBeLessThanOrEqual(11); // Cap: nichts ragt ins Band oben
          } else {
            expect(sqOf(st)).toBe(2); // Mooskissen bleiben Ellipsen
          }
        }
      }
    }
  });

  it("höchster Stein bleibt im Fuß-Band-Kontext (rubble-freie Zone oben unberührt)", () => {
    for (const seed of SEEDS) {
      for (const c of buildRockFussStones(seed)) {
        const top = Math.min(...c.stones.map((st) => st.y - st.ry));
        expect(top, `Seed ${seed} Cluster ${c.cx},${c.cy}: top=${top}`).toBeGreaterThan(S - 112 - 16);
      }
    }
  });

  it("Determinismus: gleicher Seed → identische Cluster-Daten (inkl. sq), anderer Seed → anders", () => {
    const a1 = JSON.stringify(buildRockFussStones(118990));
    const a2 = JSON.stringify(buildRockFussStones(118990));
    const b = JSON.stringify(buildRockFussStones(118991));
    expect(a1).toBe(a2);
    expect(a1).not.toBe(b);
  });

  it("Cluster-Bänder der Fels-Kette unverändert: 40–50 Zentren, 3–6 Steine", () => {
    for (const seed of SEEDS) {
      const clusters = buildRockFussStones(seed);
      expect(clusters.length).toBeGreaterThanOrEqual(40);
      expect(clusters.length).toBeLessThanOrEqual(50);
      for (const c of clusters) {
        expect(c.stones.length).toBeGreaterThanOrEqual(3);
        expect(c.stones.length).toBeLessThanOrEqual(6);
      }
    }
  });
});
