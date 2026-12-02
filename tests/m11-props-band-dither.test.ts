/**
 * Lane m11-render3d-props-band-ab-zertifizierung (K2/K3) — Vertrag nach der
 * Verwerfung des Prop-Band-Dithers.
 *
 * Der Dither aus der Vorgaenger-Lane (Commit e1681e682: Bayer-4x4 auf der
 * Prop-Banddistanz, ±12 mm / 48 Zellen/m) wurde im Same-Frame-A/B gemessen
 * (`scripts/m11-props-band-ab-probe.mjs`, Dither an/aus im identischen Frame):
 * die Plateau-Laenge an der Bandkante aendert sich NICHT — 1280 und 640
 * median_px 1→1, p90 3→3 bzw. 2→2, share_ge4 3,2→3,2 % bzw. 0→0 % (Delta 0,
 * innerhalb des Rauschbands ±0,6 pp). Sichtbar aendert der Dither 0,14 % der
 * Pixel (RMSE 0,0088 %); der ganze Laternen-Bandterm ist an der dokumentierten
 * Pose nur ein duenner Saum. Begruendung + Belege:
 * docs/lanes/m11-render3d-props-band-dither.md K1/K2.
 *
 * Endstand (dieser Test): `applyToonBands` injiziert GENAU den Laternen-
 * Bandterm der Lane m11-look-toon-lichtbaender — KEINEN Dither-Term, kein
 * Dither-Uniform, keine Bayer-Helfer. Der Vertrag der Vorgaenger-Lane
 * (Band-Rampe, ein opaque_fragment-Patch, Instanz-Weltposition, Idempotenz)
 * bleibt gepinnt.
 */
import { describe, it, expect } from "vitest";
import {
  applyToonBands,
  band3,
  lanternBandTerm,
  toonBandUniforms,
  TOON_BAND_LEVELS,
  TOON_BAND_THRESHOLDS,
  TOON_POOL_RADIUS_M,
  type ToonBandUniforms,
} from "../src/render3d/materials";

describe("applyToonBands — Endstand ohne Dither (K2-Verwerfung)", () => {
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

  it("injiziert GENAU den Bandterm und KEINEN Dither (Bayer/DitherM/Uniform fehlen)", () => {
    const { mat, compile } = fakeToon();
    const u: ToonBandUniforms = toonBandUniforms();
    expect(applyToonBands(mat as never, u)).toBe(true);
    const s = compile().fragmentShader;
    expect(s).not.toContain("lfPropBayer");
    expect(s).not.toContain("lfDitherM");
    expect(s).not.toContain("uBandDither");
    // Bandterm-Vertrag der Vorgaenger-Lane unveraendert:
    expect(s).toContain("float lfDist = length(lfToL);");
    expect(s).toContain(
      `lfBand3(lfAtt * lfAtt * (0.35 + 0.65 * lfLd), ${TOON_BAND_THRESHOLDS.map((v) => v.toFixed(2)).join(", ")})`,
    );
    // genau EIN opaque_fragment-Patch bleibt
    expect(s.split("#include <opaque_fragment>").length).toBe(2);
    expect(s.split("void main()").length).toBe(2);
    // uBandLanternCol: Deklaration + genau 1 Nutzung
    expect(s.split("uBandLanternCol").length - 1).toBe(2);
    // Instanz-Weltposition unveraendert (Baender treffen die Instanz)
    const v = compile().vertexShader;
    expect(v).toContain("#ifdef USE_INSTANCING");
    expect(v).toContain("lfWorld4 = instanceMatrix * lfWorld4;");
    expect(v).toContain("vLFWorld = (modelMatrix * lfWorld4).xyz;");
  });

  it("Uniform-Satz ist der Band-Vertrag (3 Uniforms, kein uBandDither)", () => {
    const u = toonBandUniforms();
    expect(Object.keys(u).sort()).toEqual(["uBandLanternCol", "uBandLanternParams", "uBandLanternPos"]);
    const { mat, compile } = fakeToon();
    applyToonBands(mat as never, u);
    const s = compile();
    expect(Object.keys(s.uniforms).sort()).toEqual(["uBandLanternCol", "uBandLanternParams", "uBandLanternPos"]);
    // Referenz-geteilt (LightsRig befuellt sie je Frame, 0 Allokationen)
    expect(s.uniforms.uBandLanternPos).toBe(u.uBandLanternPos);
    expect(s.uniforms.uBandLanternParams).toBe(u.uBandLanternParams);
    expect(s.uniforms.uBandLanternCol).toBe(u.uBandLanternCol);
  });

  it("ist idempotent: zweiter Aufruf false, kein zweiter Band-Term", () => {
    const { mat, compile } = fakeToon();
    expect(applyToonBands(mat as never)).toBe(true);
    expect(applyToonBands(mat as never)).toBe(false);
    const s = compile().fragmentShader;
    expect(s.split("uBandLanternCol").length - 1).toBe(2);
    expect(s.split("#include <opaque_fragment>").length).toBe(2);
  });

  it("laesst Nicht-Toon-Materialien unangetastet", () => {
    const basic = { isMeshBasicMaterial: true, userData: {}, needsUpdate: false } as never;
    expect(applyToonBands(basic)).toBe(false);
  });
});

describe("Band-Rampe — Vertrag der Vorgaenger-Lane bleibt", () => {
  it("band3 liefert die vier Lookdev-Stufen", () => {
    expect([...TOON_BAND_LEVELS]).toEqual([0, 0.32, 0.62, 1]);
    const [a, b, c] = TOON_BAND_THRESHOLDS;
    expect(band3(0, a, b, c)).toBe(0);
    expect(band3(0.1, a, b, c)).toBe(0.32);
    expect(band3(0.3, a, b, c)).toBe(0.62);
    expect(band3(0.5, a, b, c)).toBe(1);
  });

  it("lanternBandTerm ist 0 ausserhalb des Pools und monoton in der Distanz", () => {
    expect(lanternBandTerm(TOON_POOL_RADIUS_M + 0.01, 1)).toBe(0);
    const near = lanternBandTerm(0.5, 1);
    const mid = lanternBandTerm(3.5, 1);
    expect(near).toBeGreaterThanOrEqual(mid);
    expect([0, 0.32, 0.62, 1]).toContain(mid);
  });
});
