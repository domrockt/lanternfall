/**
 * Lane m11-render3d-gras-tint-flip-entkopplung — K2-Vertrag (Tint != Spiegel-Bit).
 *
 * AD-Befund 4 der Vorgaenger-Lane (m11-render3d-gras-fernband-varianten-8):
 * gespiegelte Halme waren +5,66 % heller, weil `flipU = step(0.5, ph)` und
 * `vTint = ph` dieselbe Instanz-Hash-Zahl waren (K0-Beleg dieser Lane).
 *
 * Dieser Test pinnt:
 * 1. die reine Tint-Abbildung `grassTintFromPh` — deterministisch, 0..1,
 *    beide Tint-Haelften gleichverteilt (+-5 %), unabhaengig vom Flip-Bit;
 * 2. den Shader-Vertrag: `flipU`-Ausdruck unveraendert, `vTint` genau EIN
 *    Term (aus `fract(ph * GRASS_TINT_MIX)`), die alte Kopplung `vTint = ph`
 *    ist weg.
 */
import { describe, expect, it } from "vitest";
import {
  createGrassField,
  GRASS_TINT_MIX,
  grassRng,
  grassTintFromPh,
} from "../src/render3d/grass";

function stripedPh(n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push((i + 0.5) / n);
  return out;
}

describe("grassTintFromPh (reine Funktion)", () => {
  it("liefert 0..1, ist deterministisch und nutzt den Shader-Mischfaktor", () => {
    expect(GRASS_TINT_MIX).toBe(7.919);
    for (const ph of [0, 0.01, 0.25, 0.5, 0.5001, 0.75, 0.99999, 1]) {
      const t = grassTintFromPh(ph);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(1);
      expect(grassTintFromPh(ph)).toBe(t);
    }
    // ph und ph + k/GRASS_TINT_MIX sind fuer den Term gleich (fract-Muster).
    expect(grassTintFromPh(0.123)).toBeCloseTo(
      grassTintFromPh(0.123 + 3 / GRASS_TINT_MIX), 10,
    );
    // Grenzfall: 0.5 landet nicht in einer einzigen Tint-Haelfte (keine Kopplung).
    expect(grassTintFromPh(0.5)).toBeCloseTo(0.5 * GRASS_TINT_MIX - 3, 12);
  });

  it("Determinismus per Seed: gleicher Seed = gleiche Tint-Reihe, anderer Seed anders", () => {
    const draw = (seed: number): number[] => {
      const rng = grassRng(seed);
      const out: number[] = [];
      for (let i = 0; i < 5000; i++) out.push(grassTintFromPh(rng()));
      return out;
    };
    const a = draw(1234);
    const b = draw(1234);
    const c = draw(4321);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it("beide Tint-Haelften gleichverteilt (+-5 %) — kein haeufungs-Bias", () => {
    const vals = stripedPh(20000).map(grassTintFromPh);
    const low = vals.filter((v) => v < 0.5).length;
    const share = low / vals.length;
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.55);
  });

  it("unabhaengig vom Flip-Bit: beide ph-Haelften haben dieselbe Tint-Verteilung", () => {
    const ph = stripedPh(20000);
    const groups = [ph.filter((p) => p < 0.5), ph.filter((p) => p >= 0.5)];
    const stats = groups.map((g) => {
      const tint = g.map(grassTintFromPh);
      const mean = tint.reduce((a, b) => a + b, 0) / tint.length;
      const lowShare = tint.filter((v) => v < 0.5).length / tint.length;
      return { mean, lowShare };
    });
    // Vorher war mean(flip=1) - mean(flip=0) = 0,5; jetzt ~0.
    expect(Math.abs(stats[1].mean - stats[0].mean)).toBeLessThan(0.02);
    for (const s of stats) {
      expect(s.lowShare).toBeGreaterThan(0.45);
      expect(s.lowShare).toBeLessThan(0.55);
    }
    // Nicht die alte Kopplung: die obere ph-Haelfte ist NICHT durchgehend
    // hoher Tint (sonst lowShare ~0).
    expect(stats[1].lowShare).toBeGreaterThan(0.4);
  });
});

describe("Shader-Vertrag (Tint entkoppelt, Flip unveraendert)", () => {
  const field = createGrassField({ clearing: { x: 48, z: 48 }, seed: 1234 });
  const vert = field.material.vertexShader;
  const frag = field.material.fragmentShader;

  it("flipU/Wind-Hash unveraendert (step(0.5, ph) bleibt)", () => {
    expect(vert).toContain("float ph = fract(sin(dot(origin.xz, vec2(12.9898, 78.233))) * 43758.5453);");
    expect(vert).toContain("float flipU = step(0.5, ph);");
    expect(vert).toContain("float uu = mix(uv.x, 1.0 - uv.x, flipU);");
    expect(vert).toContain("sway = sin(uTime * 1.6 + w.x * 0.9 + w.z * 0.6 + ph * 6.283)");
  });

  it("vTint kommt aus fract(ph * GRASS_TINT_MIX), nicht mehr aus ph", () => {
    expect(vert).toContain(`vTint = fract(ph * ${GRASS_TINT_MIX.toFixed(3)});`);
    expect(vert).not.toContain("vTint = ph;");
  });

  it("Fragment nutzt genau EINEN vTint-Term (Helligkeits-Streuung)", () => {
    const uses = frag.split("vTint").length - 1;
    // 1x varying-Deklaration + 1x der eine Helligkeits-Term.
    expect(uses).toBe(2);
    expect(frag).toContain("(0.94 + 0.12 * vTint)");
    expect(frag).not.toContain("vTint =");
  });
});
