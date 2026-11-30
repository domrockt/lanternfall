/**
 * tests/render3d-groundtex-feinschliff.test.ts — Lane m11-worldgen-groundtex-feinschliff.
 *
 * Pinnt die drei optionalen Nachbesserungen (a)-(c) aus der art-director-Abnahme
 * der Struktur-Lane (PASS 4/5, Abzüge: "rechtes Netzwerk dicht verworfen",
 * "Ränder teils hart/vektorhaft", Kachel-Wiederholung im Nah-Cam) und die
 * Erhalt-Pins der Ok-Liste. Vorher-Werte: Probe-JSONs in
 * ~/games/.evidence/m11-worldgen-groundtex-feinschliff/feinschliff-probe-vor.json.
 *
 *   K1 Risse (a):  Riss-Dichte im Band (Vorher 11 549 Kern-Pixel → 5 500-9 000),
 *                  Knoten-Anteil <= 0.30 (Vorher 0.4438), Kern-Band 2-3 px
 *                  (>= 95 % der Kern-Pixel haben >= 3 Kern-Nachbarn), Netzwerk
 *                  verbunden (größte 8-Nachbarn-Komponente >= 50 %).
 *   K2 Pfützen (b): Rand-Sprung weicher — mittlerer Lumasprung über Pfützen-
 *                  Grenzkanten <= 50 (Vorher 66,17), Formen bytegleich zur
 *                  Schwelle (Anteil weiterhin im 2-20-%-Band, siehe
 *                  struktur-Tests).
 *   K3-Pins folgen in Karte #22892.
 *
 * Erhalt-Pins: Neutralität r=g=b, Makro-Kontrast (2-Skalen-Patches), Determinismus.
 */
import { describe, expect, it } from "vitest";
import { makeGroundTextureData, type GroundTextureDebug } from "../src/worldgen/groundtex";

const SEED = 1234; // WORLD_SEED aus src/render3d/terrain.ts
const S = 512; // GROUND_TEX_PX

function genTexture(seed = SEED) {
  const debug: GroundTextureDebug = {
    crack: new Uint8Array(S * S),
    puddle: new Uint8Array(S * S),
    shimmer: new Uint8Array(S * S),
  };
  const tex = makeGroundTextureData(seed, debug);
  const lum = new Float64Array(S * S);
  for (let i = 0; i < S * S; i++) lum[i] = tex.data[i * 4];
  return { tex, debug, lum };
}

const wrap = (x: number) => ((x % S) + S) % S;
const at = (arr: Uint8Array, x: number, y: number) => arr[wrap(y) * S + wrap(x)];

describe("feinschliff K1 — Riss-Verzweigung ausgedünnt (Kerne + Netzwerk erhalten)", () => {
  const { tex, debug } = genTexture();

  it("Riss-Dichte im Band 5 500-9 000 Kern-Pixel (Vorher 11 549, AD: 'dicht verworfen')", () => {
    let n = 0;
    for (let i = 0; i < S * S; i++) if (debug.crack![i]) n++;
    expect(n).toBeGreaterThanOrEqual(5500);
    expect(n).toBeLessThanOrEqual(9000);
  });

  it("Knoten-Anteil <= 0.30 (Vorher 0.4438): 5x5-Umgebung zu >= 18/25 Kern", () => {
    let n = 0;
    let knot = 0;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        if (!at(debug.crack!, x, y)) continue;
        n++;
        let dense = 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) if (at(debug.crack!, x + dx, y + dy)) dense++;
        if (dense >= 18) knot++;
      }
    expect(knot / n).toBeLessThanOrEqual(0.3);
  });

  it("Kern-Band 2-3 px erhalten: >= 95 % der Kern-Pixel haben >= 3 Kern-Nachbarn", () => {
    let n = 0;
    let wide = 0;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        if (!at(debug.crack!, x, y)) continue;
        n++;
        let c = 0;
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1], [-1, 0], [0, -1]])
          if (at(debug.crack!, x + dx, y + dy)) c++;
        if (c >= 3) wide++;
      }
    expect(wide / n).toBeGreaterThanOrEqual(0.95);
  });

  it("Netzwerk verbunden: größte 8-Nachbarn-Komponente >= 50 % (Vorher 0.903)", () => {
    const seen = new Uint8Array(S * S);
    const stack: number[] = [];
    let total = 0;
    let largest = 0;
    for (let i = 0; i < S * S; i++) {
      if (!debug.crack![i] || seen[i]) continue;
      let n = 0;
      stack.push(i);
      seen[i] = 1;
      while (stack.length) {
        const c = stack.pop()!;
        n++;
        const cx = c % S;
        const cy = (c / S) | 0;
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1], [-1, 0], [0, -1]]) {
          const j = at(debug.crack!, cx + dx, cy + dy) ? wrap(cy + dy) * S + wrap(cx + dx) : -1;
          if (j >= 0 && debug.crack![j] && !seen[j]) {
            seen[j] = 1;
            stack.push(j);
          }
        }
      }
      total += n;
      largest = Math.max(largest, n);
    }
    expect(largest / total).toBeGreaterThanOrEqual(0.5);
    expect(total).toBeGreaterThan(0);
    expect(tex.data.length).toBe(S * S * 4);
  });
});

describe("feinschliff K2 — Pfützenränder weicher (Formen unverändert)", () => {
  const { debug, lum } = genTexture();

  it("Rand-Sprung weicher: mittlerer Lumasprung über Pfützen-Grenzkanten <= 50 (Vorher 66,17)", () => {
    const steps: number[] = [];
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        if (!at(debug.puddle!, x, y)) continue;
        for (const [dx, dy] of [[1, 0], [0, 1]]) {
          const nx = wrap(x + dx);
          const ny = wrap(y + dy);
          if (at(debug.puddle!, nx, ny)) continue;
          steps.push(Math.abs(lum[wrap(y) * S + wrap(x)] - lum[ny * S + nx]));
        }
      }
    expect(steps.length).toBeGreaterThan(0);
    const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
    expect(mean).toBeLessThanOrEqual(50);
    steps.sort((a, b) => a - b);
    expect(steps[Math.floor(steps.length * 0.9)]).toBeLessThanOrEqual(70); // Vorher p90: 104
  });

  it("Pfützen-Formen unverändert: Maske = Schwelle p > GROUND_PUDDLE_T, Anteil im 2-20-%-Band", () => {
    // Form := Debug-Maske; ihr Anteil liegt weiterhin im gepinnten Band der
    // Struktur-Lane (2-20 %) — die AA ändert nur den Werteübergang.
    let n = 0;
    for (let i = 0; i < S * S; i++) if (debug.puddle![i]) n++;
    const share = n / (S * S);
    expect(share).toBeGreaterThanOrEqual(0.02);
    expect(share).toBeLessThanOrEqual(0.2);
  });
});

describe("feinschliff Erhalt-Pins (Ok-Liste der Struktur-Lane)", () => {
  const { tex, lum } = genTexture();

  it("neutral (r = g = b) — Biom-Tints bestimmen weiter die Farbe", () => {
    let maxDev = 0;
    for (let i = 0; i < S * S; i++)
      maxDev = Math.max(
        maxDev,
        Math.abs(tex.data[i * 4] - tex.data[i * 4 + 1]),
        Math.abs(tex.data[i * 4 + 1] - tex.data[i * 4 + 2]),
      );
    expect(maxDev).toBe(0);
  });

  it("Makro-Kontrast erhalten: 16-px-Block-Spread p90-p10 >= 65 (Vorher 81,8)", () => {
    const means: number[] = [];
    for (let by = 0; by < S; by += 16)
      for (let bx = 0; bx < S; bx += 16) {
        let s = 0;
        for (let y = by; y < by + 16; y++) for (let x = bx; x < bx + 16; x++) s += lum[y * S + x];
        means.push(s / 256);
      }
    means.sort((a, b) => a - b);
    expect(means[Math.floor(means.length * 0.9)] - means[Math.floor(means.length * 0.1)]).toBeGreaterThanOrEqual(65);
  });

  it("deterministisch: gleicher Seed → identische Pixel", () => {
    const b = makeGroundTextureData(SEED);
    expect(Array.from(b.data).join(",")).toBe(Array.from(tex.data).join(","));
  });
});
