/**
 * tests/render3d-groundtex-chunkvariant.test.ts — Lane m11-render3d-groundtex-chunkvariant.
 *
 * Pinnt das K3-Wiring der feinschliff-Lane in terrain.ts (Bedarf requests.md
 * 2026-11-30): JE Chunk erhält eine Boden-Kachel-Variante
 * (groundTileVariant(cx, cz, seed) + makeGroundTextureData(seed, debug, variant))
 * → Kachel-Wiederholung des 128-m-Feldes sinkt, Naht bleibt frei (Makro-Felder
 * geteilt). Vorher-Werte (main, ohne Varianten): Probe-JSON
 * ~/games/.evidence/m11-render3d-groundtex-chunkvariant/vorher.json
 * (Paar-Diff 0, Pearson 1.0, Naht 17.05 <= 2x Kontrolle 13.8 + 4).
 *
 *   K2-Wiring: terrain.ts wählt je Chunk groundTileVariant und baut je Variante
 *              ein Material; UV-Skala /4 und BIOME_TINTS bytegleich (ERHALT).
 *   Varianten: >= 2 im 4×4-Feld, Zuteilung deterministisch je Seed.
 *   Bytegleich: Variante 0 = Basis-Kachel (Regressions-Pin).
 *   Naht:      Komposit 4×4 Chunks — Chunk-Grenze <= 2x Kontrolle + 4
 *              (Muster feinschliff K3 / wiring-Abnahme).
 *   Negativ:   alle Chunks Variante 0 → Paar-Diff 0 = Vorher-Wert reproduziert.
 */
import { describe, expect, it } from "vitest";
// @ts-expect-error Vite-?raw-Import ohne vite/client-Typen (Repo-Konvention)
import terrainSrc from "../src/render3d/terrain.ts?raw";
import {
  GROUND_TILE_VARIANTS,
  groundTileVariant,
  makeGroundTextureData,
} from "../src/worldgen/groundtex";
import { WORLD_SEED } from "../src/render3d/terrain";

const TERRAIN_SRC = terrainSrc as string;
const S = 512; // GROUND_TEX_PX
const C = 4; // 4×4 Chunks = 128-m-Feld (wie Probe)

/** Luma-Kanal (Textur neutral, r = g = b). */
function lumOf(variant: number): Float64Array {
  const { data } = makeGroundTextureData(WORLD_SEED, undefined, variant);
  const lum = new Float64Array(S * S);
  for (let i = 0; i < S * S; i++) lum[i] = data[i * 4];
  return lum;
}

/** Mittlere |Diff| + Pearson-Korrelation zweier Kacheln (wie Probe pairStats). */
function pairStats(a: Float64Array, b: Float64Array) {
  let d = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  const n = S * S;
  for (let i = 0; i < n; i++) {
    const x = a[i], y = b[i];
    d += Math.abs(x - y);
    sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y;
  }
  const cov = sab / n - (sa / n) * (sb / n);
  const va = saa / n - (sa / n) ** 2;
  const vb = sbb / n - (sb / n) ** 2;
  return { diff: d / n, corr: va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : 1 };
}

describe("chunkvariant K2 — Wiring in terrain.ts (ERHALT-Pflicht bytegleich)", () => {
  it("terrain.ts wählt je Chunk die Kachel-Variante aus der Chunk-Position", () => {
    expect(TERRAIN_SRC).toContain("groundTileVariant(cx, cz, WORLD_SEED)");
    expect(TERRAIN_SRC).toContain("makeGroundTextureData(WORLD_SEED, undefined, variant)");
    expect(TERRAIN_SRC).toContain("GROUND_TILE_VARIANTS");
  });

  it("UV-Skala bleibt 4 m/Kachel (gepinnte Zeile, bytegleich)", () => {
    expect(TERRAIN_SRC).toContain(
      "uv.setXY(i, (pos.getX(i) + ox + half) / 4, -(pos.getZ(i) + oz + half) / 4);",
    );
  });

  it("BIOME_TINTS unverändert (Muster wiring-Test, exakte Palette-Farben)", async () => {
    const { BIOME_TINTS } = await import("../src/render3d/terrain");
    const { PAL } = await import("../src/palette");
    expect(BIOME_TINTS).toEqual([PAL[29], PAL[28], PAL[6]]);
  });
});

describe("chunkvariant — Varianten-Verteilung deterministisch je Seed", () => {
  it("GROUND_TILE_VARIANTS >= 2 (Ziel: Wiederholung mindern)", () => {
    expect(GROUND_TILE_VARIANTS).toBeGreaterThanOrEqual(2);
  });

  it("gleicher Chunk → gleiche Variante; gleicher Seed → gleiche Zuteilung (2 Läufe)", () => {
    const run = () =>
      Array.from({ length: 64 }, (_, i) =>
        groundTileVariant((i % 8) | 0, (i / 8) | 0, WORLD_SEED),
      );
    const a = run();
    const b = run();
    expect(a).toEqual(b);
    // Andere Chunk-Position kann abweichen, aber der Wert hängt NUR von (cx, cz, seed) ab:
    expect(groundTileVariant(3, 5, WORLD_SEED)).toBe(groundTileVariant(3, 5, WORLD_SEED));
  });

  it("4×4-Feld: beide Varianten kommen vor (Vorher: 1 Variante = Wiederholung)", () => {
    const seen = new Set<number>();
    for (let cz = 0; cz < C; cz++)
      for (let cx = 0; cx < C; cx++) seen.add(groundTileVariant(cx, cz, WORLD_SEED));
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });
});

describe("chunkvariant — Variante 0 bytegleich + Negativ-Check (Vorher reproduziert)", () => {
  it("Variante 0 bytegleich zur Basis-Kachel (Regressions-Pin)", () => {
    const base = makeGroundTextureData(WORLD_SEED);
    const v0 = makeGroundTextureData(WORLD_SEED, undefined, 0);
    expect(v0.size).toBe(base.size);
    // Bytegleich als O(n)-Bulk-Vergleich über das GESAMTE Pixel-Array (Pins
    // semantisch unverändert: jede Komponente muss identisch sein, eine
    // einzige Abweichung lässt den Test rot aussehen). Vorher standen hier
    // 1 048 576 einzelne expect()-Aufrufe in der Schleife — der belegte
    // Last-Timeout (K1, .evidence/lastflake-repro.json: unter Volllast
    // 3/3 rc=1 "Test timed out in 5000", isoliert 10/10 grün) stammt aus
    // diesem Assertions-Overhead, nicht aus der Textur-Arbeit selbst.
    let firstDiff = -1;
    for (let i = 0; i < base.data.length; i++) {
      if (v0.data[i] !== base.data[i]) { firstDiff = i; break; }
    }
    expect(firstDiff).toBe(-1);
  });

  it("Negativ-Check: alle Chunks Variante 0 → Paar-Diff 0 und Pearson 1.0 (Vorher-Wert)", () => {
    const v0 = lumOf(0);
    const stats = pairStats(v0, lumOf(0));
    expect(stats.diff).toBe(0);
    expect(stats.corr).toBe(1);
  });
});

describe("chunkvariant — Komposit 4×4 Chunks: Wiederholung gesenkt, Naht im Band", () => {
  const variantLums = Array.from({ length: GROUND_TILE_VARIANTS }, (_, v) => lumOf(v));
  const variantOf = (cx: number, cz: number) => groundTileVariant(cx, cz, WORLD_SEED);
  const lumaFor = (cx: number, cz: number) => variantLums[variantOf(cx, cz)];

  it("Wiederholung gesenkt: mittlerer Paar-Diff über alle Chunk-Paare >= 5 (Vorher 0)", () => {
    let sum = 0, n = 0;
    for (let cz = 0; cz < C; cz++)
      for (let cx = 0; cx < C; cx++)
        for (let cz2 = cz; cz2 < C; cz2++)
          for (let cx2 = cz2 === cz ? cx + 1 : 0; cx2 < C; cx2++) {
            sum += pairStats(lumaFor(cx, cz), lumaFor(cx2, cz2)).diff;
            n++;
          }
    expect(n).toBe(120);
    expect(sum / n).toBeGreaterThanOrEqual(5); // Grenze G1 (Lane-Doku, vor Messung fixiert)
  });

  it("Naht im Band: Chunk-Grenze <= 2x Kontrolle (Kachel-Inneres) + 4", () => {
    const T = S * C;
    const comp = new Float64Array(T * T);
    for (let cz = 0; cz < C; cz++)
      for (let cx = 0; cx < C; cx++) {
        const lum = lumaFor(cx, cz);
        for (let y = 0; y < S; y++)
          for (let x = 0; x < S; x++) comp[(cz * S + y) * T + cx * S + x] = lum[y * S + x];
      }
    const diffCol = (x0: number, x1: number) => {
      let d = 0;
      for (let y = 0; y < T; y++) d += Math.abs(comp[y * T + x0] - comp[y * T + x1]);
      return d / T;
    };
    const diffRow = (y0: number, y1: number) => {
      let d = 0;
      for (let x = 0; x < T; x++) d += Math.abs(comp[y0 * T + x] - comp[y1 * T + x]);
      return d / T;
    };
    let seam = 0;
    for (let b = 1; b < C; b++) seam += diffCol(b * S - 1, b * S) + diffRow(b * S - 1, b * S);
    seam /= 2 * (C - 1);
    let ctrlSum = 0;
    for (let c = 0; c < C; c++) {
      ctrlSum += diffCol(c * S + 255, c * S + 256) + diffRow(c * S + 255, c * S + 256);
    }
    const control = ctrlSum / (2 * C);
    expect(seam).toBeLessThanOrEqual(control * 2 + 4); // Grenze G2 (Muster feinschliff K3)
  });
});
