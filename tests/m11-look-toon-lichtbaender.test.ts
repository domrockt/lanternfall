/**
 * Lane m11-look-toon-lichtbaender (Hebel 2 der Lookdev-Leiter) — Test-Pin.
 *
 * Vertrag (Briefing): Laternen-Pool = band3(att² · (0.35 + 0.65·NdotL)) mit
 * Schwellen 0.05/0.20/0.42 → Stufen 0/0.32/0.62/1.0, R ≈ 5,6 m; Mond in drei
 * Bändern (Schwellen 0.25/0.55/0.78 auf NdotL·0.5+0.5), Ambient (0.10,0.12,0.19).
 * Der Test pinnt die QUANTISIERUNG (harte Stufen, keine Rampe) und die
 * Shader-Injektion (ein `void main()`, geteilte Uniforms, idempotent).
 */
import { describe, it, expect } from "vitest";
import {
  applyToonBands,
  band3,
  lanternBandTerm,
  moonBandTerm,
  toonBandUniforms,
  TOON_AMBIENT,
  TOON_BAND_LEVELS,
  TOON_BAND_THRESHOLDS,
  TOON_LANTERN_COLOR,
  TOON_MOON_THRESHOLDS,
  TOON_POOL_GAIN,
  TOON_POOL_RADIUS_M,
  TOON_POOL_TINT_GAIN,
  type ToonBandUniforms,
} from "../src/render3d/materials";

describe("band3 — Lookdev-Quantisierung", () => {
  it("liefert GENAU die vier Stufen 0 / 0.32 / 0.62 / 1.0", () => {
    const [a, b, c] = TOON_BAND_THRESHOLDS;
    expect(band3(0, a, b, c)).toBe(0);
    expect(band3(a + 1e-6, a, b, c)).toBe(TOON_BAND_LEVELS[1]);
    expect(band3(b + 1e-6, a, b, c)).toBe(TOON_BAND_LEVELS[2]);
    expect(band3(c + 1e-6, a, b, c)).toBe(TOON_BAND_LEVELS[3]);
    // Schwellen sind exklusiv (v > a), nicht >=.
    expect(band3(a, a, b, c)).toBe(0);
  });

  it("hat nur 4 verschiedene Ausgabewerte über den ganzen Wertebereich (harte Ringe)", () => {
    const seen = new Set<number>();
    for (let v = 0; v <= 1; v += 0.001) {
      const [a, b, c] = TOON_BAND_THRESHOLDS;
      seen.add(band3(v, a, b, c));
    }
    expect([...seen].sort((x, y) => x - y)).toEqual([0, 0.32, 0.62, 1]);
  });
});

describe("lanternBandTerm — Laternen-Pool", () => {
  const R = TOON_POOL_RADIUS_M;

  it("ist 0 außerhalb des Pools und voll im Zentrum", () => {
    expect(lanternBandTerm(R + 0.01, 1)).toBe(0);
    expect(lanternBandTerm(R * 2, 1)).toBe(0);
    expect(lanternBandTerm(0, 1)).toBe(1);
  });

  it("erzeugt drei Ringe: die Stufe fällt monoton nach außen", () => {
    const profile = [0, 1, 2, 3, 4, 5, 5.4].map((d) => lanternBandTerm(d, 1));
    for (let i = 1; i < profile.length; i++) {
      expect(profile[i]).toBeLessThanOrEqual(profile[i - 1]);
    }
    // mindestens drei verschiedene Stufen im Profil (Ringe, keine Fläche)
    expect(new Set(profile).size).toBeGreaterThanOrEqual(3);
  });

  it("Ring-Grenzen liegen bei ≈ 1,9 / 3,0 / 4,2 m (R 5,4, NdotL = 1)", () => {
    // Stufe 1.0 bis att² > 0.42 (d < 0.352·R), 0.62 bis att² > 0.20
    // (d < 0.553·R), 0.32 bis att² > 0.05 (d < 0.776·R), danach 0.
    expect(lanternBandTerm(0.34 * R, 1)).toBe(1);
    expect(lanternBandTerm(0.36 * R, 1)).toBe(0.62);
    expect(lanternBandTerm(0.6 * R, 1)).toBe(0.32);
    expect(lanternBandTerm(0.8 * R, 1)).toBe(0);
  });

  it("wird vom Relief gebrochen: flache Flächen (NdotL 0.2) sind dunkler als senkrechte", () => {
    expect(lanternBandTerm(0.7 * R, 0.2)).toBeLessThan(lanternBandTerm(0.7 * R, 1));
    expect(lanternBandTerm(0.7 * R, 0)).toBe(0); // att²·0.35 unter der ersten Schwelle
  });

  it("Werte aus dem Briefing-Korridor: R 5,0-6,0 m, kein 12/15-m-Flutlicht", () => {
    expect(R).toBeGreaterThanOrEqual(5);
    expect(R).toBeLessThanOrEqual(6);
  });
});

describe("moonBandTerm — Mond in drei Bändern", () => {
  it("trifft die Schwellen 0.25 / 0.55 / 0.78 auf NdotL·0.5+0.5", () => {
    const [a, b, c] = TOON_MOON_THRESHOLDS;
    // v = ndl*0.5+0.5 → ndl = 2v-1
    expect(moonBandTerm(2 * (a - 0.01) - 1)).toBe(0);
    expect(moonBandTerm(2 * (a + 0.01) - 1)).toBe(0.32);
    expect(moonBandTerm(2 * (b + 0.01) - 1)).toBe(0.62);
    expect(moonBandTerm(2 * (c + 0.01) - 1)).toBe(1);
  });

  it("bleibt bei NdotL = -1 endlich und klemmt auf 0", () => {
    expect(moonBandTerm(-5)).toBe(0);
    expect(moonBandTerm(5)).toBe(1);
  });

  it("hat nur 4 Stufen (harte Bänder, kein Verlauf)", () => {
    const seen = new Set<number>();
    for (let ndl = -1; ndl <= 1; ndl += 0.002) seen.add(moonBandTerm(ndl));
    expect([...seen].sort((x, y) => x - y)).toEqual([0, 0.32, 0.62, 1]);
  });
});

describe("Konstanten (Lookdev-Briefing)", () => {
  it("Laternenfarbe (2.5, 1.55, 0.55) und Ambient (0.10, 0.12, 0.19)", () => {
    expect(TOON_LANTERN_COLOR).toEqual([2.5, 1.55, 0.55]);
    expect(TOON_AMBIENT).toEqual([0.1, 0.12, 0.19]);
  });

  it("Pool-Gain/Tint sind die kalibrierten Iteration-2-Werte", () => {
    expect(TOON_POOL_GAIN).toBe(1.95);
    expect(TOON_POOL_TINT_GAIN).toBe(1.25);
  });

  it("Uniforms sind EIN geteiltes Objekt (ein Schreibvorgang pro Frame)", () => {
    expect(toonBandUniforms()).toBe(toonBandUniforms());
  });
});

describe("applyToonBands — Shader-Injektion", () => {
  /** Minimal-Duck eines MeshToonMaterial mit dem realen three-Chunk-Gerüst. */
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
        // drei ruft onBeforeCompile nach dem Programm-Bau auf
        (mat.onBeforeCompile as (s: typeof shader, r: unknown) => void)(shader, {});
        return shader;
      },
    };
  }

  it("patcht MeshToonMaterial einmalig und teilt die Uniforms mit der LightsRig", () => {
    const { mat, compile } = fakeToon();
    const u: ToonBandUniforms = toonBandUniforms();
    expect(applyToonBands(mat as never, u)).toBe(true);
    const shader = compile();
    expect(shader.fragmentShader).toContain("lfBand3");
    expect(shader.fragmentShader).toContain("uBandLanternCol");
    expect(shader.fragmentShader).toContain("vLFWorld");
    expect(shader.vertexShader).toContain("vLFWorld = (modelMatrix");
    // Referenz-geteilt (kein Klon): LightsRig schreibt, alle Shader folgen.
    expect(shader.uniforms.uBandLanternPos).toBe(u.uBandLanternPos);
    expect(shader.uniforms.uBandLanternParams).toBe(u.uBandLanternParams);
    // genau EIN main() bleibt übrig
    expect(shader.fragmentShader.split("void main()").length).toBe(2);
  });

  it("ist idempotent (zweiter Aufruf false, kein doppelter Term)", () => {
    const { mat, compile } = fakeToon();
    expect(applyToonBands(mat as never)).toBe(true);
    expect(applyToonBands(mat as never)).toBe(false);
    const shader = compile();
    expect(shader.fragmentShader.split("lfBand3").length).toBe(3); // Definition + 1 Aufruf
  });

  it("lässt Nicht-Toon-Materialien unangetastet", () => {
    const basic = { isMeshBasicMaterial: true, userData: {}, needsUpdate: false } as never;
    expect(applyToonBands(basic)).toBe(false);
  });
});
