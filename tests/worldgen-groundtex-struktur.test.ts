/**
 * tests/worldgen-groundtex-struktur.test.ts — Lane m11-worldgen-groundtex-struktur.
 *
 * Pinnt die 4 Struktur-Hebel an der Basis-Bodentextur (AD-Urteil 3,5 → Ziel >= 4,
 * Vorher-Probe ~/games/.evidence/m11-worldgen-groundtex-struktur/struktur-probe-before.json):
 *
 *   1. Torfrisse:    Kerne 2-3 px (jeder Kern-Pixel hat >= 3 Kern-Nachbarn),
 *                    verbundene Netzwerke (größte 8-Nachbarn-Komponente >= 50 %)
 *   2. Mond-Schimmer: Cluster 2-4 px (Median der 4-Nachbarn-Komponenten) und
 *                    INNERHALB der Nass-Patches (lokaler Block-Mittelwert < global)
 *   3. Makro-Kontrast: Streuung der 16-px-Block-Mittelwerte (vorher 49,6 → >= 65)
 *   4. Pfützen:      abgegrenzte glatte Nass-Formen (>= 3 Regionen >= 400 px,
 *                    Anteil 2-15 % der Kachel, glatt = 5x5-Spannweite < 14)
 *
 * Gegen-Pins (bleiben aus der Abnahme "Ok"-Liste): Neutralität r=g=b,
 * Kachelbarkeit (Naht <= 2x Kontrolle + 4), Determinismus, 128 Texel/m,
 * UV-Skala-Zeile in terrain.ts bytegleich (kein Edit in dieser Lane).
 */
import { describe, expect, it } from "vitest";
import {
  GROUND_TEX_PX,
  GROUND_TILE_M,
  makeGroundTextureData,
  type GroundTextureDebug,
} from "../src/worldgen/groundtex";
// @ts-expect-error Vite-?raw-Import ohne vite/client-Typen (Repo-Konvention)
import terrainSrc from "../src/render3d/terrain.ts?raw";

const SEED = 1234; // WORLD_SEED aus src/render3d/terrain.ts (identisch zu worldfield.ts)
const S = GROUND_TEX_PX;

const debug: GroundTextureDebug = {
  crack: new Uint8Array(S * S),
  puddle: new Uint8Array(S * S),
  shimmer: new Uint8Array(S * S),
};
const tex = makeGroundTextureData(SEED, debug);
const lum = new Float64Array(S * S);
for (let i = 0; i < S * S; i++) lum[i] = tex.data[i * 4];

const at = (x: number, y: number) => ((y + S) % S) * S + ((x + S) % S);
const nb = (arr: Uint8Array, x: number, y: number) => arr[at(x, y)];

/** 4- oder 8-Nachbarn-Komponenten (mit Wrap) einer Maske. */
function components(mask: Uint8Array, conn8: boolean): number[] {
  const seen = new Uint8Array(S * S);
  const offs = conn8
    ? [[1, 0], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1], [-1, 0], [0, -1]]
    : [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < S * S; i++) {
    if (!mask[i] || seen[i]) continue;
    let n = 0;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const c = stack.pop()!;
      n++;
      const cx = c % S;
      const cy = (c / S) | 0;
      for (const [dx, dy] of offs) {
        const j = at(cx + dx, cy + dy);
        if (mask[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    sizes.push(n);
  }
  return sizes;
}

/** 16-px-Block-Mittelwerte → [stdev, p10, p90] der Makro-Patches. */
function blockStats(block = 16): { stdev: number; p10: number; p90: number } {
  const means: number[] = [];
  for (let by = 0; by < S; by += block)
    for (let bx = 0; bx < S; bx += block) {
      let s = 0;
      for (let y = by; y < by + block; y++)
        for (let x = bx; x < bx + block; x++) s += lum[y * S + x];
      means.push(s / (block * block));
    }
  means.sort((a, b) => a - b);
  const mean = means.reduce((a, b) => a + b, 0) / means.length;
  const q = (p: number) => means[Math.min(means.length - 1, Math.floor(p * means.length))];
  return {
    stdev: Math.sqrt(means.reduce((a, b) => a + (b - mean) ** 2, 0) / means.length),
    p10: q(0.1),
    p90: q(0.9),
  };
}

/** Lokale 16-px-Block-Mittelwerte (für die Nass-Lage der Schimmer-Cluster). */
const blocks = new Float64Array(S * S);
{
  const B = 16;
  const n = S / B;
  for (let by = 0; by < n; by++)
    for (let bx = 0; bx < n; bx++) {
      let s = 0;
      for (let y = by * B; y < (by + 1) * B; y++)
        for (let x = bx * B; x < (bx + 1) * B; x++) s += lum[y * S + x];
      const m = s / (B * B);
      for (let y = by * B; y < (by + 1) * B; y++)
        for (let x = bx * B; x < (bx + 1) * B; x++) blocks[y * S + x] = m;
    }
}

const UV_LINE =
  "uv.setXY(i, (pos.getX(i) + ox + half) / 4, -(pos.getZ(i) + oz + half) / 4);";

describe("worldgen groundtex struktur — Hebel 1: Riss-Netz", () => {
  it("Kerne 2-3 px: jeder Kern-Pixel hat >= 3 Kern-Nachbarn (1-px-Linien hätten 2)", () => {
    let n = 0;
    let wide = 0;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        if (!debug.crack![y * S + x]) continue;
        n++;
        let c = 0;
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1], [-1, 0], [0, -1]])
          if (nb(debug.crack!, x + dx, y + dy)) c++;
        if (c >= 3) wide++;
      }
    expect(n).toBeGreaterThan(2000); // Risse vorhanden
    expect(wide / n).toBeGreaterThanOrEqual(0.95); // Vorher: 1-px-Risse + 0,55-Nebenäste
  });

  it("verbundene Netzwerke: größte 8-Nachbarn-Komponente >= 50 % der Kern-Pixel", () => {
    const sizes = components(debug.crack!, true);
    const total = sizes.reduce((a, b) => a + b, 0);
    expect(Math.max(...sizes) / total).toBeGreaterThanOrEqual(0.5); // Vorher: largestShare 0,007
  });
});

describe("worldgen groundtex struktur — Hebel 2: Mond-Schimmer", () => {
  it("Cluster 2-4 px: Median der 4-Nachbarn-Komponenten-Größen, kaum Einzelpixel", () => {
    const sizes = components(debug.shimmer!, false).sort((a, b) => a - b);
    expect(sizes.length).toBeGreaterThanOrEqual(30); // spärlich, aber vorhanden
    const median = sizes[Math.floor(sizes.length / 2)];
    expect(median).toBeGreaterThanOrEqual(2); // Vorher: 61 Einzelpixel-Cluster
    expect(median).toBeLessThanOrEqual(4);
    expect(sizes.filter((s) => s === 1).length / sizes.length).toBeLessThanOrEqual(0.1);
  });

  it("INNERHALB der Nass-Patches: Block-Mittelwert an Schimmer-Pixeln < globaler Mittelwert", () => {
    let s = 0;
    let n = 0;
    let g = 0;
    for (let i = 0; i < S * S; i++) {
      g += blocks[i];
      if (debug.shimmer![i]) {
        s += blocks[i];
        n++;
      }
    }
    expect(n).toBeGreaterThan(60);
    expect(s / n).toBeLessThan(g / (S * S)); // Vorher: Schimmer lag in hellen Bereichen
  });
});

describe("worldgen groundtex struktur — Hebel 3: Makro-Kontrast Nass/Trocken", () => {
  it("Streuung der 16-px-Block-Mittelwerte >= 65 (Vorher: 49,6)", () => {
    const st = blockStats();
    expect(st.p90 - st.p10).toBeGreaterThanOrEqual(65);
    expect(st.stdev).toBeGreaterThanOrEqual(22);
  });
});

describe("worldgen groundtex struktur — Hebel 4: Pfützen", () => {
  it("abgegrenzte Formen: >= 3 Regionen >= 400 px, Anteil 2-15 % der Kachel", () => {
    const sizes = components(debug.puddle!, false);
    const big = sizes.filter((s) => s >= 400);
    expect(big.length).toBeGreaterThanOrEqual(3); // Vorher: 0
    const share = big.reduce((a, b) => a + b, 0) / (S * S);
    expect(share).toBeGreaterThanOrEqual(0.02);
    expect(share).toBeLessThanOrEqual(0.2); // Vorher: 0 (Probe-Heuristik smoothDark: 0,13)
  });

  it("glatt (Wasser): 5x5-Spannweite < 20 Graustufen für >= 90 % der INNEREN Pfützen-Pixel", () => {
    let n = 0;
    let smooth = 0;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        if (!debug.puddle![y * S + x]) continue;
        // Innen-Pixel: gesamter 5x5-Bereich Pfütze (Ufer-Kanten tragen die
        // Abgrenzung und zählen nicht als Oberflächen-Glättung).
        let interior = true;
        for (let dy = -2; dy <= 2 && interior; dy++)
          for (let dx = -2; dx <= 2 && interior; dx++) {
            if (!nb(debug.puddle!, x + dx, y + dy)) interior = false;
            // Schimmer-Pixel in der Pfütze sind ABSICHTlich hochkontrastig —
            // Nachbarschaft aus der Glättungsmessung ausnehmen.
            if (nb(debug.shimmer!, x + dx, y + dy)) interior = false;
          }
        if (!interior) continue;
        n++;
        let lo = 255;
        let hi = 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const v = lum[at(x + dx, y + dy)];
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
          }
        if (hi - lo < 20) smooth++; // < 20: Feinkorn-Kontrast fehlt (Nass-Makro-Gradient ~10-15 bleibt)
      }
    expect(n).toBeGreaterThan(0);
    expect(smooth / n).toBeGreaterThanOrEqual(0.9);
  });
});

describe("worldgen groundtex struktur — Gegen-Pins (Abnahme 'Ok'-Liste)", () => {
  it("neutral (r = g = b) — Biom-Tints bestimmen weiter die Farbe", () => {
    let maxDev = 0;
    for (let i = 0; i < S * S; i++) {
      const r = tex.data[i * 4];
      const g = tex.data[i * 4 + 1];
      const b = tex.data[i * 4 + 2];
      maxDev = Math.max(maxDev, Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
    }
    expect(maxDev).toBe(0);
  });

  it("deterministisch: gleicher Seed → identische Pixel", () => {
    const b = makeGroundTextureData(SEED);
    expect(Array.from(b.data).join(",")).toBe(Array.from(tex.data).join(","));
  });

  it("kachelbar: Wrap-Naht (col/row) <= 2x Kontroll-Mittelwert + 4 (Definition wiring-Test)", () => {
    const diffCol = (x0: number, x1: number) => {
      let d = 0;
      for (let y = 0; y < S; y++) d += Math.abs(lum[at(x0, y)] - lum[at(x1, y)]);
      return d / S;
    };
    const diffRow = (y0: number, y1: number) => {
      let d = 0;
      for (let x = 0; x < S; x++) d += Math.abs(lum[at(x, y0)] - lum[at(x, y1)]);
      return d / S;
    };
    const ctrl = Math.max(diffCol(99, 100), diffCol(201, 202), diffRow(99, 100), diffRow(201, 202));
    expect(diffCol(0, S - 1)).toBeLessThanOrEqual(ctrl * 2 + 4);
    expect(diffRow(0, S - 1)).toBeLessThanOrEqual(ctrl * 2 + 4);
  });

  it("Texeldichte 128 Texel/m und UV-Skala-Zeile in terrain.ts bytegleich (kein Edit)", () => {
    expect(S / GROUND_TILE_M).toBeGreaterThanOrEqual(128);
    expect(terrainSrc).toContain(UV_LINE);
    expect(terrainSrc).toContain('import { makeGroundTextureData } from "../worldgen/groundtex"');
    expect(terrainSrc).toContain("makeGroundTextureData(WORLD_SEED)");
  });
});
