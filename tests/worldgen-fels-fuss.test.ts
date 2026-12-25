/**
 * Fels-Fuß-Geröll-Cluster (m11-worldgen-fels-fuss-geroell K4).
 *
 * Pinnt AD-Punkt 3b: das Fuß-Geröll in src/worldgen/rocktex.ts ist GE BÜNDELT —
 * 40–50 Cluster-Zentren mit je 3–6 Steinen (statt 190 Einzelstreuung) — und
 * deterministisch je Seed. Methodik der Cluster-Zählung = K1-Probe
 * (scripts/m11-fels-fuss-probe.mjs): Connected Components (4-Nachbarn,
 * horizontaler Wrap) der rubble-Debug-Maske.
 */
import { describe, expect, it } from "vitest";
import {
  buildRockFussStones,
  makeRockTextureData,
  ROCK_FUSS_M,
  ROCK_TEX_PX,
} from "../src/worldgen/rocktex";

const S = ROCK_TEX_PX;
const SEED = 118990;

/** Connected Components (4-Nachbarn + horizontaler Wrap) der rubble-Maske. */
function countComponents(rubble: Uint8Array): number {
  const label = new Uint8Array(S * S);
  let comps = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      if (!rubble[i] || label[i]) continue;
      comps++;
      const stack = [i];
      label[i] = 1;
      while (stack.length) {
        const j = stack.pop()!;
        const jx = j % S;
        const jy = (j / S) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = jx + dx;
          const ny = jy + dy;
          if (ny < 0 || ny >= S) continue;
          const k = ny * S + (((nx % S) + S) % S);
          if (rubble[k] && !label[k]) {
            label[k] = 1;
            stack.push(k);
          }
        }
      }
    }
  }
  return comps;
}

describe("worldgen fels_fuss — Geröll-Cluster (AD-Punkt 3b)", () => {
  it("Cluster-Zentren im Band 40–50 über mehrere Seeds", () => {
    for (const seed of [118990, 42, 7, 1337, 9001, 314]) {
      const clusters = buildRockFussStones(seed);
      expect(
        clusters.length,
        `Seed ${seed}: ${clusters.length} Zentren außerhalb 40–50`,
      ).toBeGreaterThanOrEqual(40);
      expect(clusters.length).toBeLessThanOrEqual(50);
    }
  });

  it("Steine je Cluster 3–6, Zentren im Fuß-Band, Mindestabstand gehalten", () => {
    const clusters = buildRockFussStones(SEED);
    for (const c of clusters) {
      expect(c.stones.length).toBeGreaterThanOrEqual(3);
      expect(c.stones.length).toBeLessThanOrEqual(6);
      // Zentrum liegt im Fuß-Band (max. ROCK_FUSS_M über dem Boden, Boden frei)
      expect(S - 1 - c.cy).toBeLessThanOrEqual(ROCK_FUSS_M);
      expect(S - 1 - c.cy).toBeGreaterThanOrEqual(6);
    }
    // Mindestabstand ≥ 16 px zwischen Zentren (progressive Annahme-Pässe 26/20/16,
    // horizontaler Wrap beachtet — dichtere Passes nur wenn nötig)
    for (let a = 0; a < clusters.length; a++) {
      for (let b = a + 1; b < clusters.length; b++) {
        let dxx = Math.abs(clusters[a].cx - clusters[b].cx);
        if (dxx > S / 2) dxx = S - dxx;
        const dyy = clusters[a].cy - clusters[b].cy;
        expect(dxx * dxx + dyy * dyy).toBeGreaterThanOrEqual(16 * 16);
      }
    }
  });

  it("rubble-Maske: Cluster-Komponenten im Band 40–50, keine Streu-Splitter oben", () => {
    const rubble = new Uint8Array(S * S);
    makeRockTextureData("fels_fuss", SEED, { rubble });
    const comps = countComponents(rubble);
    // Komponenten ≈ Cluster (kleine Abweichung nach unten durch Anker-dichte
    // Nachbarschaften erlaubt); entscheidend ist die Zentren-Band oben.
    expect(comps).toBeGreaterThanOrEqual(36);
    expect(comps).toBeLessThanOrEqual(50);
    // keine Einzel-Pixelstreuung oberhalb des Fuß-Bands (+ Kontextstreifen)
    let top = 0;
    for (let y = 0; y < S - ROCK_FUSS_M - 16; y++) {
      for (let x = 0; x < S; x++) if (rubble[y * S + x]) top++;
    }
    expect(top).toBe(0);
  });

  it("Determinismus: gleicher Seed → byteidentisch, anderer Seed → anders", () => {
    const a1 = makeRockTextureData("fels_fuss", SEED);
    const a2 = makeRockTextureData("fels_fuss", SEED);
    const b = makeRockTextureData("fels_fuss", SEED + 1);
    expect(Array.from(a1.data)).toEqual(Array.from(a2.data));
    expect(Array.from(buildRockFussStones(SEED))).toEqual(
      Array.from(buildRockFussStones(SEED)),
    );
    expect(Array.from(a1.data)).not.toEqual(Array.from(b.data));
  });
});
