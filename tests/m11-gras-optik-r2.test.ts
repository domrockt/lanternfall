/**
 * Lane m11-render3d-gras-optik-r2 — R2-Vertrag (Warmton + Dichtemaske).
 *
 * Die Vorgaenger-Lane (m11-render3d-gras-optik-tonwert) endete bei AD 3,7/5:
 * die Laterne wirkte als Helligkeit statt als warme Farbe, die Horste als
 * Punktmuster. Diese Tests pinnen die drei R2-Hebel in `src/render3d/grass.ts`:
 *
 * 1. Warmton-Grundton: im Pool Rot hoch / Blau runter, G leicht mit (damit die
 *    Gruen-Klassifikation haelt); Aussenrand kuehl -> R/B innen > aussen und
 *    aussen <= 1,00. Spitzen (k >= Bandmax) und dunkelster Fuss bleiben aussen vor.
 * 2. Dichtemaske 4–8 m: Faktor 0,4 … 1,0, deterministisch, fleckig (Nachbarn
 *    aehnlicher als 8 m entfernte Stellen) — kein gleichfoermiges Punktmuster.
 * 3. Archetypen + Budget: 3 Silhouetten patchweise, Instanzen 3750 ±15 %,
 *    Geometrie unveraendert (keine neue Draw-Call-/Tris-Quelle).
 */
import { describe, expect, it } from "vitest";
import {
  createGrassField,
  GRASS_ARCHETYPES,
  GRASS_DENSITY_MIN,
  GRASS_LANTERN_BASE_BAND_MAX,
  GRASS_LANTERN_BASE_WARM_B,
  GRASS_LANTERN_BASE_WARM_G,
  GRASS_LANTERN_BASE_WARM_R,
  GRASS_LANTERN_COOL,
  GRASS_LANTERN_WARM,
  GRASS_MAX_INSTANCES,
  GRASS_PATCH_M,
  GRASS_VARIANTS,
  grassArchetypeAt,
  grassDensityAt,
  grassLanternBaseBand,
  grassLanternHueFactor,
  grassLanternTint,
  grassLanternZone,
} from "../src/render3d/grass";

type Field = ReturnType<typeof createGrassField>;

function buildField(seed = 1234): Field {
  const field = createGrassField({ clearing: { x: 48, z: 48 }, seed });
  field.update({ x: 48, z: 48 }, 0.5, { x: 48, y: 1.1, z: 48, gain: 1, radius: 5.6 }, true);
  return field;
}

describe("Warmton-Grundton (R2, AD-Hebel 1)", () => {
  it("Hue-Faktor: innen r hoch / b runter / g leicht hoch, aussen neutral", () => {
    const out = grassLanternHueFactor(0);
    expect(out).toEqual({ r: 1, g: 1, b: 1 });
    const inside = grassLanternHueFactor(1);
    expect(inside.r).toBeCloseTo(GRASS_LANTERN_BASE_WARM_R, 5);
    expect(inside.g).toBeCloseTo(GRASS_LANTERN_BASE_WARM_G, 5);
    expect(inside.b).toBeCloseTo(GRASS_LANTERN_BASE_WARM_B, 5);
    expect(inside.r).toBeGreaterThan(1);
    expect(inside.b).toBeLessThan(1);
    // Gruen-Marge bleibt: g steigt mit (sonst faellt green_pct unter das Tor).
    expect(inside.g).toBeGreaterThanOrEqual(1);
    // Klemmen: Zone ausserhalb 0..1 kippt den Faktor nicht.
    expect(grassLanternHueFactor(-2)).toEqual(out);
    expect(grassLanternHueFactor(3)).toEqual(inside);
  });

  it("R/B-Verhaeltnis innen > aussen und aussen <= 1,00", () => {
    const tintIn = grassLanternTint(grassLanternZone(1.0, 5.6));
    const tintOut = grassLanternTint(0);
    const hueIn = grassLanternHueFactor(1);
    const hueOut = grassLanternHueFactor(0);
    const ratioIn = (tintIn.r * hueIn.r) / (tintIn.b * hueIn.b);
    const ratioOut = (tintOut.r * hueOut.r) / (tintOut.b * hueOut.b);
    expect(ratioIn).toBeGreaterThan(1.05);
    expect(ratioOut).toBeLessThanOrEqual(1.0);
    expect(ratioIn).toBeGreaterThan(ratioOut);
  });

  it("Grundton-Maske: Fuss ausgenommen, Mittelband voll, Spitzen unveraendert", () => {
    expect(grassLanternBaseBand(0.05)).toBe(0); // dunkelster Fuss bleibt aussen vor
    expect(grassLanternBaseBand(0.45)).toBeCloseTo(1, 5); // sichtbares Mittelband warm
    expect(grassLanternBaseBand(0.62)).toBeCloseTo(1, 5);
    expect(grassLanternBaseBand(0.9)).toBe(0); // Spitzen unveraendert
    expect(grassLanternBaseBand(GRASS_LANTERN_BASE_BAND_MAX)).toBe(0);
    // monoton: Fuss-Rampe steigt, Spitzen-Rampe faellt
    expect(grassLanternBaseBand(0.2)).toBeGreaterThan(0);
    expect(grassLanternBaseBand(0.2)).toBeLessThan(grassLanternBaseBand(0.35));
    expect(grassLanternBaseBand(0.75)).toBeLessThan(grassLanternBaseBand(0.65));
  });

  it("Shader koppelt dieselben Warmton-/Fuss-Konstanten (kein harter 0,14-Balken)", () => {
    const src = buildField().material.fragmentShader;
    expect(src).toContain((GRASS_LANTERN_BASE_WARM_R - 1).toFixed(2));
    expect(src).toContain((GRASS_LANTERN_BASE_WARM_G - 1).toFixed(2));
    expect(src).toContain((1 - GRASS_LANTERN_BASE_WARM_B).toFixed(2));
    expect(src).toContain(GRASS_LANTERN_BASE_BAND_MAX.toFixed(2));
    expect(src).toContain(GRASS_LANTERN_COOL.map((v) => v.toFixed(2)).join(", "));
    expect(src).toContain(GRASS_LANTERN_WARM.map((v) => v.toFixed(2)).join(", "));
    expect(src).toContain("smoothstep(0.10, 0.30, k)");
    expect(src).not.toContain("k < 0.14");
  });
});

describe("Dichtemaske 4–8 m (R2, AD-Hebel 2)", () => {
  it("Faktor liegt in 0,4 … 1,0, ist deterministisch und streut ueber den Bereich", () => {
    const vals: number[] = [];
    for (let i = 0; i < 40; i++) {
      for (let j = 0; j < 40; j++) {
        const x = 10 + i * 0.7;
        const z = 10 + j * 0.7;
        const d = grassDensityAt(x, z, 1234);
        expect(d).toBeGreaterThanOrEqual(GRASS_DENSITY_MIN);
        expect(d).toBeLessThanOrEqual(1);
        expect(grassDensityAt(x, z, 1234)).toBe(d);
        vals.push(d);
      }
    }
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const std = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
    expect(std).toBeGreaterThan(0.1);
    expect(Math.min(...vals)).toBeLessThan(0.45);
    expect(Math.max(...vals)).toBeGreaterThan(0.95);
    // Seed-Wechsel aendert das Muster (kein konstanter Faktor).
    expect(grassDensityAt(11.3, 17.9, 1234)).not.toBe(grassDensityAt(11.3, 17.9, 4321));
  });

  it("ist fleckig: 0,3 m entfernte Stellen aehnlicher als 8 m entfernte", () => {
    const near: number[] = [];
    const far: number[] = [];
    for (let i = 0; i < 60; i++) {
      const x = 5 + (i % 6) * 7 + 0.2;
      const z = 5 + Math.floor(i / 6) * 5 + 0.2;
      const d0 = grassDensityAt(x, z, 1234);
      near.push(Math.abs(grassDensityAt(x + 0.3, z + 0.3, 1234) - d0));
      far.push(Math.abs(grassDensityAt(x + GRASS_PATCH_M, z + GRASS_PATCH_M, 1234) - d0));
    }
    const avg = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
    expect(avg(near)).toBeLessThan(avg(far));
  });

  it("3 Archetypen: ganzzahlig, deterministisch, patchweise zusammenhaengend", () => {
    expect(GRASS_ARCHETYPES).toBe(3);
    const seen = new Set<number>();
    let same = 0;
    const pairs = 80;
    for (let i = 0; i < pairs; i++) {
      const x = 6 + (i % 8) * 9 + 0.4;
      const z = 6 + Math.floor(i / 8) * 9 + 0.4;
      const a = grassArchetypeAt(x, z, 1234);
      expect(Number.isInteger(a)).toBe(true);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(GRASS_ARCHETYPES);
      expect(grassArchetypeAt(x, z, 1234)).toBe(a);
      seen.add(a);
      // innerhalb eines 9-m-Flecks (0,5 m daneben) dieselbe Familie
      if (grassArchetypeAt(x + 0.5, z + 0.5, 1234) === a) same++;
    }
    expect(seen.size).toBe(GRASS_ARCHETYPES);
    expect(same / pairs).toBeGreaterThan(0.6);
  });
});

describe("Budget bleibt (R2)", () => {
  it("Instanzen 3750 ±15 %, Geometrie unveraendert, alle Textur-Varianten genutzt", () => {
    const field = buildField();
    expect(field.count).toBeGreaterThanOrEqual(3188);
    expect(field.count).toBeLessThanOrEqual(4312);
    expect(field.mesh.count).toBeLessThanOrEqual(GRASS_MAX_INSTANCES);
    // Drei Kreuz-Quads, non-indexed: 3 x 6 Vertices = 18 — keine neue Geometrie.
    expect(field.mesh.geometry.getAttribute("position").count).toBe(18);
    const variants = new Set<number>();
    const attr = field.mesh.geometry.getAttribute("aVariant");
    for (let i = 0; i < field.count; i++) variants.add((attr.array as Float32Array)[i]);
    // Vertrag angehoben (Lane m11-render3d-gras-fernband-varianten-8, #36489):
    // R2 pinnte "alle 4 Textur-Varianten"; GRASS_VARIANTS ist jetzt 8 und jede
    // Instanz sampelt eine davon — das Soll ist "alle Varianten genutzt", nicht
    // mehr die Zahl 4. Kern-Aussage (keine tote Atlas-Spalte) bleibt.
    expect(variants.size).toBe(GRASS_VARIANTS);
  });
});
