/**
 * tests/render3d-props-matband.test.ts — Lane m11-render3d-props-matband (K4).
 *
 * Pinnt den K2-Fix: die Material-Reaktion der Prop-/Detail-Shader auf die
 * Laterne wirkt effektiv im Laternenkreis (~5–6 m, quadratischer Abfall,
 * Zielbild F6) statt flächig im 12-m-Uniform-Radius (LANTERN_RADIUS, lights.ts
 * — fremd, unangetastet). Mond-/Ambient-Anteile: unberührt (Patch hängt NUR
 * den Warm-Falloff ans Original-main).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  applyLanternReaction,
  lanternReaction,
  propLanternReaction,
  PROP_LANTERN_REACTION_RADIUS_M,
  type LanternUniforms,
} from "../src/render3d/materials";
import { LANTERN_RADIUS } from "../src/render3d/lights";

const GAIN = 0.85; // LANTERN_REACTION_GAIN (lights.ts, Stand K2)

function makeLanternUniforms(): LanternUniforms {
  return {
    uLanternPos: { value: new THREE.Vector3(0, 1.7, 0) },
    uLanternParams: { value: new THREE.Vector2(GAIN, LANTERN_RADIUS) },
  };
}

/** Detail-artiger Fragment-Shader (vWorld + eigener main, kein uLantern). */
const DETAIL_LIKE_FRAG = `
varying vec3 vWorld;
uniform vec3 uFog;
void main() {
  vec3 c = vec3(0.2, 0.25, 0.2);
  c = mix(c, uFog, 0.3);
  gl_FragColor = vec4(c, 1.0);
}`;

describe("render3d-props-matband: Zielband-Konstante (K2)", () => {
  it("PROP_LANTERN_REACTION_RADIUS_M liegt im Zielband ~5–6 m (Zielbild F6)", () => {
    expect(PROP_LANTERN_REACTION_RADIUS_M).toBe(5.5);
  });
});

describe("render3d-props-matband: geklemmter Spiegel propLanternReaction (K2)", () => {
  it("Zentrum: brighten = 1 + gain (Deckel, kein Fullbright)", () => {
    const r = propLanternReaction(0, GAIN);
    expect(r.lant).toBeCloseTo(GAIN, 12);
    expect(r.brighten).toBeCloseTo(1 + GAIN, 12);
    expect(r.warm).toBeLessThanOrEqual(1);
  });

  it("am/über dem Zielband: 0 — Reaktion endet im ~5,5-m-Kreis", () => {
    for (const dist of [5.5, 5.6, 8]) {
      const r = propLanternReaction(dist, GAIN);
      expect(r.lant).toBe(0);
      expect(r.brighten).toBe(1);
      expect(r.warm).toBe(0);
    }
  });

  it("der 12-m-Uniform-Radius wird geschnitten: 9 m war vorher reagiert, jetzt 0", () => {
    // Gegenprobe: ungeklemmter Term mit dem alten 12-m-Radius reagiert bei 9 m.
    const old = lanternReaction(9, GAIN, LANTERN_RADIUS);
    expect(old.lant).toBeGreaterThan(0);
    // Fix: geklemmter Term — 9 m liegt außerhalb des Zielbands → 0 (Mond-Niveau).
    const fixed = propLanternReaction(9, GAIN, LANTERN_RADIUS);
    expect(fixed.lant).toBe(0);
    expect(fixed.brighten).toBe(1);
  });

  it("quadratischer Abfall (Ease-out 1−(d/r)², wie Boden-Kreis worldfield)", () => {
    const r = PROP_LANTERN_REACTION_RADIUS_M;
    const at1 = propLanternReaction(1, GAIN).lant;
    const at3 = propLanternReaction(3, GAIN).lant;
    expect(at1).toBeCloseTo(GAIN * (1 - (1 / r) ** 2), 12);
    expect(at3).toBeCloseTo(GAIN * (1 - (3 / r) ** 2), 12);
    // quadratisch ≠ linear: nahe Mitte heller, am Rand steiler als 1−d/r
    expect(at3).toBeGreaterThan(GAIN * (1 - 3 / r) - 1e-12);
  });

  it("gain 0 → identisch neutral (keine Konstante wenn Quelle fehlt)", () => {
    const r = propLanternReaction(2, 0);
    expect(r.lant).toBe(0);
    expect(r.brighten).toBe(1);
    expect(r.warm).toBe(0);
  });
});

describe("render3d-props-matband: GLSL-Patch pinnt Radius-Schnitt + Abfall (K2)", () => {
  it("gepatchter Fragment-Shader: min(uniform, 5,50) + quadratischer Term, Original-main gerettet", () => {
    const lu = makeLanternUniforms();
    const mat = new THREE.ShaderMaterial({
      fragmentShader: DETAIL_LIKE_FRAG,
      uniforms: { uFog: { value: new THREE.Vector3() } },
    });
    expect(applyLanternReaction(mat, lu)).toBe(true);
    const src = mat.fragmentShader;
    // Radius-Schnitt aufs Zielband (Konstante mit toFixed(2)):
    expect(src).toContain("min(uLanternParams.y, 5.50)");
    // quadratischer Abfall:
    expect(src).toContain("(lfD / lfR) * (lfD / lfR)");
    // altes lineares Vollradius-Term ist weg:
    expect(src).not.toContain("1.0 - lfD / uLanternParams.y");
    // genau EIN main, Original als lfLanternOrigMain erhalten (Mond-/Ambient-
    // Anteile des Originals unangetastet — Patch hängt nur den Falloff an):
    expect(src.split("void main()").length - 1).toBe(1);
    expect(src.startsWith(DETAIL_LIKE_FRAG.replace("void main()", "void lfLanternOrigMain()"))).toBe(true);
    // Uniforms referenz-geteilt:
    expect(mat.uniforms.uLanternParams).toBe(lu.uLanternParams);
    expect(mat.uniforms.uLanternPos).toBe(lu.uLanternPos);
  });

  it("idempotent: gepatchte/eigene Laterne-Shader werden übersprungen", () => {
    const lu = makeLanternUniforms();
    const mat = new THREE.ShaderMaterial({
      fragmentShader: DETAIL_LIKE_FRAG,
      uniforms: { uFog: { value: new THREE.Vector3() } },
    });
    expect(applyLanternReaction(mat, lu)).toBe(true);
    expect(applyLanternReaction(mat, lu)).toBe(false); // Flag gesetzt
    const withOwn = new THREE.ShaderMaterial({
      fragmentShader: DETAIL_LIKE_FRAG + "\nuniform vec3 uLanternPos;\n",
      uniforms: {},
    });
    expect(applyLanternReaction(withOwn, lu)).toBe(false); // eigener Laterne-Term
  });
});
