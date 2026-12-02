/**
 * Lane m11-look-toon-lichtbaender (Hebel 2 der Lookdev-Leiter) — Test-Pin.
 *
 * Vertrag (Briefing): Laternen-Pool = band3(att² · (0.35 + 0.65·NdotL)) mit
 * Schwellen 0.05/0.20/0.42 → Stufen 0/0.32/0.62/1.0, R ≈ 5,4 m; Mond in drei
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
import { BAND_EDGE_KEEP, BAND_EDGE_R, COMPOSITE_FRAG, bandEdgeMask, POOL_CHROMA_DESAT, POOL_CHROMA_R, poolChromaMix } from "../src/render3d/post";
import { patchTerrainBandsSource } from "../src/render3d/lights";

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

  it("Pool-Gain (AD-R3: 2,45) / Tint sind die kalibrierten Werte", () => {
    expect(TOON_POOL_GAIN).toBe(2.45);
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
    // GLSL-Stufen sind der TS-Spiegel (band3) — Duplikat gepinnt, nicht nur vorhanden.
    expect(shader.fragmentShader).toContain("v > c ? 1.0 : (v > b ? 0.62 : (v > a ? 0.32 : 0.0))");
    expect(shader.fragmentShader).toContain("vLFWorld");
    expect(shader.fragmentShader).toContain("vLFWorld");
    // Instanz-Weltposition (Reviewer-Befund): die Bänder müssen die
    // Instanz-Matrix mitnehmen, sonst leuchten alle Instanzen am Mesh-Ursprung.
    expect(shader.vertexShader).toContain("#ifdef USE_INSTANCING");
    expect(shader.vertexShader).toContain("lfWorld4 = instanceMatrix * lfWorld4;");
    expect(shader.vertexShader).toContain("vLFWorld = (modelMatrix * lfWorld4).xyz;");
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

describe("Band-Kanten-Maske in post.ts (Resthebel der Vorgänger-Lane)", () => {
  it("deckt den Laternen-Radius 5,4 m ≡ 187 px/720 und fällt bis R auf 0", () => {
    expect(BAND_EDGE_R).toBeCloseTo(187 / 720, 10);
    expect(bandEdgeMask(0)).toBe(1); // Pool-Mitte: voll gedämpft
    expect(bandEdgeMask(BAND_EDGE_R * 0.5)).toBe(1);
    expect(bandEdgeMask(BAND_EDGE_R * 0.92)).toBe(1); // Fade beginnt erst hier
    expect(bandEdgeMask(BAND_EDGE_R)).toBe(0); // Bandrand: Maske aus
    expect(bandEdgeMask(BAND_EDGE_R * 2)).toBe(0);
    // monoton fallend zwischen Fade-Start und Rand
    let prev = 1;
    for (let d = BAND_EDGE_R * 0.9; d <= BAND_EDGE_R; d += 0.001) {
      const m = bandEdgeMask(d);
      expect(m).toBeLessThanOrEqual(prev + 1e-9);
      prev = m;
    }
  });

  it("ist bei ?bloommask=0 exakt 0 (A/B im selben Build, bitgleich)", () => {
    expect(bandEdgeMask(0, false)).toBe(0);
    expect(bandEdgeMask(BAND_EDGE_R * 0.5, false)).toBe(0);
  });

  it("dämpft NUR das Bloom-Additiv: ein main, Szene/Grade unberührt", () => {
    expect(COMPOSITE_FRAG.split("void main()").length).toBe(2);
    // Der Term sitzt ausschließlich auf bloomAdd, vor dem Add auf color.
    expect(COMPOSITE_FRAG).toContain(
      `bloomAdd *= mix(vec3(1.0), vec3(${BAND_EDGE_KEEP.toFixed(2)}), bandMask);`,
    );
    expect(COMPOSITE_FRAG.indexOf("bandMask")).toBeLessThan(COMPOSITE_FRAG.indexOf("color += bloomAdd;"));
    // Kein Eingriff in die Szene selbst (die Stufen bleiben hart im RT).
    expect(COMPOSITE_FRAG).not.toMatch(/scene \*=/);
  });

  it("KEEP bleibt im Korridor 0,15–0,6 (Schleier weg, Rest-Glanz bleibt)", () => {
    expect(BAND_EDGE_KEEP).toBeGreaterThanOrEqual(0.15);
    expect(BAND_EDGE_KEEP).toBeLessThanOrEqual(0.6);
    // exakter Wert (Commit/Doku nennen ihn; ein stiller Wechsel soll auffallen)
    expect(BAND_EDGE_KEEP).toBe(0.2);
  });
});

describe("Patch des WorldField-TERRAIN_FRAG (Boden, Reviewer-Befund)", () => {
  /** Synthetischer TERRAIN_FRAG mit genau den Ankern aus worldfield.ts. */
  const TERRAIN_SRC = `
uniform vec3 uLanternPos;
const float LANTERN_MULT = 2.10;
float lanternTerm(vec3 world) {
  float rho = length(world.xz);
  return 1.0 - rho;
}
vec3 terrainLit(vec3 albedo, vec3 world, vec3 n) {
  float d = 0.5; float mid = 0.5; float low = 0.3;
  float ramp = d > 0.35 ? 1.0 : (d > 0.05 ? mid : low);
  float lant = lanternTerm(world);
  float light = ramp * mix(1.0, LANTERN_MULT, pow(clamp(lant, 0.0, 1.0), LANTERN_SHAPE));
  vec3 warm = mix(vec3(0.1), vec3(0.9), clamp(lant * 1.4, 0.0, 1.0));
  return albedo * light * warm;
}
void main() { gl_FragColor = vec4(terrainLit(vec3(1.0), vec3(0.0), vec3(0.0, 1.0, 0.0)), 1.0); }
`;

  it("ersetzt Pool, Mond und Ringfarbe und pinnt den kalibrierten Gain 2,45", () => {
    const out = patchTerrainBandsSource(TERRAIN_SRC);
    expect(out).not.toBeNull();
    const s = out as string;
    expect(s).toContain("lfToonPool(world, n)");
    // Band-Stufen exakt die Lookdev-Schwellen aus materials.ts
    expect(s).toContain(
      `lfToonBand3(att * att * (0.35 + 0.65 * ndl), ${TOON_BAND_THRESHOLDS.map((v) => v.toFixed(2)).join(", ")})`,
    );
    expect(s).toContain(`mix(1.0, ${TOON_POOL_GAIN.toFixed(2)}, lfToonPool(world, n))`);
    expect(s).not.toContain("mix(1.0, LANTERN_MULT, lfToonPool(world, n))"); // kein stiller Rückfall auf 2,1
    expect(s).toContain(
      `clamp(lfToonPool(world, n) * ${TOON_POOL_TINT_GAIN.toFixed(2)}, 0.0, 1.0)`,
    );
    expect(s).toContain("float ramp = 0.32 + 0.68 * lfMoonB;");
    // genau ein main bleibt
    expect(s.split("void main()").length).toBe(TERRAIN_SRC.split("void main()").length);
  });

  it("patcht NICHTS, wenn ein Anker fehlt (worldfield-Drift wird laut, nicht still)", () => {
    expect(patchTerrainBandsSource(TERRAIN_SRC.replace("float lanternTerm(vec3 world) {", "float lanternTerm( vec3 world) {"))).toBeNull();
    expect(patchTerrainBandsSource(TERRAIN_SRC.replace("clamp(lant * 1.4, 0.0, 1.0)", "clamp(lant * 1.6, 0.0, 1.0)"))).toBeNull();
    expect(patchTerrainBandsSource("void main() {}")).toBeNull();
  });
});

describe("Pool-Farbe (post.ts, Laterne statt Feuer)", () => {
  it("zieht nur warme Pixel im Warm-Pool-Radius (260 px) auf den Luma-Grauwert", () => {
    expect(POOL_CHROMA_DESAT).toBeGreaterThan(0.15);
    expect(POOL_CHROMA_DESAT).toBeLessThan(0.5);
    expect(POOL_CHROMA_DESAT).toBe(0.35); // exakter Wert (Commit/Doku nennen ihn)
    expect(POOL_CHROMA_R).toBeCloseTo(260 / 720, 10);
    // Außerhalb des Radius bzw. bei ausgeschalteter Maske: kein Farb-Eingriff.
    expect(poolChromaMix(POOL_CHROMA_R * 1.05, 1)).toBe(0);
    expect(poolChromaMix(0, 0)).toBe(0); // kalte Pixel (warm-Gate 0)
    expect(poolChromaMix(0, 1)).toBeCloseTo(POOL_CHROMA_DESAT, 10);
    // Äußere Warmzone (200 px > Band-Radius 187 px) wird jetzt MIT entsättigt
    // (AD-R3-Befund: vorher blieb sie unangetastet).
    expect(poolChromaMix(200 / 720, 1)).toBeCloseTo(POOL_CHROMA_DESAT, 10);
    expect(COMPOSITE_FRAG).toContain(`* pcMask`);
    expect(COMPOSITE_FRAG).toContain(`${POOL_CHROMA_DESAT.toFixed(2)} * pcWarm`);
    // Der Farb-Term läuft NACH dem Bloom-Add (kein Rückbau der Kanten).
    expect(COMPOSITE_FRAG.indexOf("pcWarm")).toBeGreaterThan(COMPOSITE_FRAG.indexOf("color += bloomAdd;"));
  });
});
