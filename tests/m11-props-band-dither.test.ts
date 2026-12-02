/**
 * Lane m11-render3d-props-band-dither (K2) — Vertrag.
 *
 * Der Band-Rand der Requisiten (`applyToonBands`, Fragment-Term `lfBand3`)
 * bekommt denselben deterministischen Bayer-4x4-Dither wie der Laternenpool
 * (Lane m11-render3d-laternenpool-kontur): die harte Schwelle wird pro Fragment
 * um <= ±1 px verschoben (hier ueber die Distanz, ±12 mm), Quelle ist NUR die
 * Weltposition — kein Zeitterm, kein Blau-Rausch-Textur-Lookup.
 *
 * Gepinnt wird:
 *  - die reine Funktion (Permutation ohne Bias, Determinismus, Amplitude),
 *  - 0-Dither auf glatten Flaechen und ausserhalb des Radius,
 *  - kein Fullbright (Ausgabe bleibt in den vier Lookdev-Stufen),
 *  - die Shader-Injektion (genau EIN Dither-Term, genau EIN
 *    opaque_fragment-Patch, Instanz-Weltposition unveraendert, idempotent).
 */
import { describe, it, expect } from "vitest";
import {
  applyToonBands,
  lanternBandTerm,
  lanternBandTermDithered,
  propBandBayer4,
  propBandDitherOffset,
  toonBandUniforms,
  PROP_BAND_DITHER_CELLS_PER_M,
  PROP_BAND_DITHER_M,
  TOON_BAND_LEVELS,
  TOON_BAND_THRESHOLDS,
  TOON_POOL_RADIUS_M,
  type ToonBandUniforms,
} from "../src/render3d/materials";

describe("propBandBayer4 — Bayer-4x4 ohne Bias", () => {
  it("ist eine Permutation von 0…15/16 (kein Muster-Bias)", () => {
    const seen = new Map<number, number>();
    for (let z = 0; z < 4; z++) {
      for (let x = 0; x < 4; x++) {
        const v = propBandBayer4(x, z);
        seen.set(v, (seen.get(v) ?? 0) + 1);
      }
    }
    expect(seen.size).toBe(16);
    for (const [, n] of seen) expect(n).toBe(1);
    for (const v of seen.keys()) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(15 / 16);
    }
  });

  it("ist deterministisch und wiederholt sich mit 4 Zellen", () => {
    expect(propBandBayer4(3.7, 11.2)).toBe(propBandBayer4(3.7, 11.2));
    // 4 Zellen Periode: (x, z) und (x + 4, z + 4) liegen auf demselben Feld.
    expect(propBandBayer4(1, 2)).toBe(propBandBayer4(5, 6));
    expect(propBandBayer4(-1, -2)).toBe(propBandBayer4(3, 2)); // negative Weltkoordinaten
  });
});

describe("propBandDitherOffset — Verschiebung der Band-Schwelle", () => {
  it("bleibt in der fixierten Amplitude ±PROP_BAND_DITHER_M", () => {
    for (let z = 0; z < 32; z++) {
      for (let x = 0; x < 32; x++) {
        const o = propBandDitherOffset(x * 0.37, z * 0.41);
        expect(Math.abs(o)).toBeLessThanOrEqual(PROP_BAND_DITHER_M + 1e-12);
      }
    }
  });

  it("hat beide Vorzeichen (kein reiner Auf- oder Ab-Trick) und ist nicht konstant", () => {
    const offs = [];
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) offs.push(propBandDitherOffset(x * 0.02, z * 0.02));
    expect(Math.min(...offs)).toBeLessThan(0);
    expect(Math.max(...offs)).toBeGreaterThan(0);
    expect(new Set(offs.map((o) => o.toFixed(6))).size).toBeGreaterThan(8);
  });

  it("kalibrierte Werte (Commit/Doku nennen sie): 12 mm, 48 Zellen/m", () => {
    expect(PROP_BAND_DITHER_M).toBe(0.012);
    expect(PROP_BAND_DITHER_CELLS_PER_M).toBe(48);
  });
});

describe("lanternBandTermDithered — nur der Bandrand dithert", () => {
  const R = TOON_POOL_RADIUS_M;
  const dCross = (1 - Math.sqrt(TOON_BAND_THRESHOLDS[2])) * R; // 1.0 → 0.62

  it("ist ausserhalb des Radius 0 (Bandstufe 0 bleibt Bandstufe 0)", () => {
    for (let z = 0; z < 8; z++) {
      for (let x = 0; x < 8; x++) {
        expect(lanternBandTermDithered(R + 0.05, 1, x, z)).toBe(0);
        expect(lanternBandTermDithered(R * 2, 1, x, z)).toBe(0);
      }
    }
  });

  it("aendert NICHTS auf glatten Flaechen (Schwelle ausserhalb der Amplitude)", () => {
    // Mitte der Stufe 0.62: v = att² ≈ 0.30, beide Schwellen (0.2 / 0.42) weit weg.
    const dMid = (1 - Math.sqrt(0.3)) * R;
    const base = lanternBandTerm(dMid, 1);
    let changed = 0;
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        const v = lanternBandTermDithered(dMid, 1, x * 0.13, z * 0.17);
        if (v !== base) changed++;
      }
    }
    expect(changed).toBe(0);
  });

  it("bricht die Isolinie auf: an der Schwelle entstehen BEIDE Stufen", () => {
    const levels = new Set<number>();
    for (let z = 0; z < 8; z++) {
      for (let x = 0; x < 8; x++) levels.add(lanternBandTermDithered(dCross, 1, x * 0.01, z * 0.01));
    }
    expect(levels.has(1)).toBe(true);
    expect(levels.has(TOON_BAND_LEVELS[2])).toBe(true);
    // ohne Dither liegt genau EINE Stufe an
    expect([...levels].length).toBeGreaterThan(1);
    expect(lanternBandTerm(dCross - 1e-9, 1)).toBe(1);
  });

  it("liefert nur die vier Lookdev-Stufen (kein Fullbright, keine Rampe)", () => {
    const allowed = new Set<number>(TOON_BAND_LEVELS as unknown as number[]);
    for (let i = 0; i <= 240; i++) {
      const d = (i / 240) * (R * 1.2);
      const v = lanternBandTermDithered(d, (i % 20) / 20, i * 0.31, i * 0.77);
      expect(allowed.has(v)).toBe(true);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("ist deterministisch (gleiche Weltposition ⇒ gleiche Stufe)", () => {
    for (let i = 0; i < 40; i++) {
      const d = 0.5 + i * 0.11;
      expect(lanternBandTermDithered(d, 0.7, 12.34, -5.67)).toBe(lanternBandTermDithered(d, 0.7, 12.34, -5.67));
    }
  });
});

describe("applyToonBands — Shader-Injektion des Dithers", () => {
  function fakeToon(): {
    mat: Record<string, unknown>;
    compile: () => { vertexShader: string; fragmentShader: string; uniforms: Record<string, unknown> };
  } {
    const shader = {
      vertexShader: "#include <common>\nvoid main() {\n#include <project_vertex>\n}",
      fragmentShader: "#include <common>\nvoid main() {\n  vec3 diffuseColor = vec3(1.0);\n#include <opaque_fragment>\n}",
      uniforms: {} as Record<string, unknown>,
    };
    const mat: Record<string, unknown> = {
      isMeshToonMaterial: true,
      userData: {},
      needsUpdate: false,
      onBeforeCompile: null,
    };
    return {
      mat,
      compile: () => {
        (mat.onBeforeCompile as (s: typeof shader, r: unknown) => void)(shader, {});
        return shader;
      },
    };
  }

  it("setzt GENAU EINEN Dither-Term auf die Distanz (kalibrierte Konstanten)", () => {
    const { mat, compile } = fakeToon();
    const u: ToonBandUniforms = toonBandUniforms();
    expect(applyToonBands(mat as never, u)).toBe(true);
    const s = compile().fragmentShader;
    expect(s).toContain("lfPropBayer4");
    expect(s).toContain("lfPropBayerRow");
    expect(s).toContain(`lfPropBayer4(vLFWorld.xz * ${PROP_BAND_DITHER_CELLS_PER_M.toFixed(1)})`);
    expect(s).toContain(`* ${(2 * PROP_BAND_DITHER_M).toFixed(3)}`);
    expect(s).toContain("float lfDist = length(lfToL) + lfDitherM;");
    // genau ein Vorkommen (kein zweiter Term bei wiederholtem Patch-Lauf)
    expect(s.split("lfPropBayer4(vLFWorld.xz").length - 1).toBe(1);
    expect(s.split("float lfDitherM").length - 1).toBe(1);
    // genau EIN opaque_fragment-Patch bleibt
    expect(s.split("#include <opaque_fragment>").length).toBe(2);
    expect(s.split("void main()").length).toBe(2);
    // Band-Aufrufzeile (fremder Vertrag der Lane look-toon) unveraendert
    expect(s).toContain(
      `lfBand3(lfAtt * lfAtt * (0.35 + 0.65 * lfLd), ${TOON_BAND_THRESHOLDS.map((v) => v.toFixed(2)).join(", ")})`,
    );
    // kein Zeitterm im Dither (kein Flackern)
    expect(s).not.toMatch(/lfDitherM\s*=[^;]*(uTime|time|iTime|performance)/);
    // Instanz-Weltposition unveraendert (Baender treffen die Instanz, nicht den Ursprung)
    const v = compile().vertexShader;
    expect(v).toContain("#ifdef USE_INSTANCING");
    expect(v).toContain("lfWorld4 = instanceMatrix * lfWorld4;");
    expect(v).toContain("vLFWorld = (modelMatrix * lfWorld4).xyz;");
  });

  it("ist idempotent: zweiter Aufruf false, kein zweiter Dither-/Band-Term", () => {
    const { mat, compile } = fakeToon();
    expect(applyToonBands(mat as never)).toBe(true);
    expect(applyToonBands(mat as never)).toBe(false);
    const s = compile().fragmentShader;
    expect(s.split("lfPropBayer4(vLFWorld.xz").length - 1).toBe(1);
    expect(s.split("uBandLanternCol").length - 1).toBe(2); // Deklaration + 1 Nutzung
    expect(s.split("#include <opaque_fragment>").length).toBe(2);
  });

  it("lässt Nicht-Toon-Materialien unangetastet", () => {
    const basic = { isMeshBasicMaterial: true, userData: {}, needsUpdate: false } as never;
    expect(applyToonBands(basic)).toBe(false);
  });
});
