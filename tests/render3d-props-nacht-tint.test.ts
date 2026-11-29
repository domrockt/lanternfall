/**
 * tests/render3d-props-nacht-tint.test.ts — Lane m11-render3d-props-nacht-tint.
 *
 * Pins auf die Nacht-Tönung der GLB-/Fallback-Props (Muss 3 der
 * Folgeabnahme, art-director R2 2/3/3/3/3): Props wirkten in Übersicht/Ufer
 * entfärbt blassgrau statt als Nacht-Objekte. Hebel (K2, src/render3d/props.ts
 * + propsGltf.ts):
 *
 *  - PROP_NIGHT_GRADIENT_STEPS: eigene Toon-Rampe der Props, Top-Stufe < 255
 *    → die Mond-Lichtseite erreicht kein Near-White mehr.
 *  - PROP_NIGHT_TINT: kühler Multiplikator (r < g < b) → dunkle, entsättigte
 *    Grundtönung statt Tagschau-Grau.
 *  - PROP_NIGHT_AMBIENT_SCALE: Ambient-/Hemi-Anteil gedimmt, direkte Lichter
 *    (warme Laterne) bleiben unangetastet.
 *  - PROP_NIGHT_FOG_SCALE: Fog-Faktor gedimmt — Root cause (K2-Diagnose):
 *    Fog(#607183, 12, 44) fegte die Props der Übersicht-Kamera (~148 m) zu
 *    100 % in die helle Nebelfarbe; ohne Dimmung liest sich jede Tint-Arbeit
 *    in der Übersicht nicht.
 *
 * Der Modul-Graph zieht materials.ts (Canvas-Toon-Rampe) → document-Stub wie
 * im details-/ambient-life-Test. Nachweise (Screenshots, Messwerte):
 * ~/games/.evidence/m11-render3d-props-nacht-tint/.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import {
  applyPropsNightAmbient,
  nightTintedColor,
  propsNightGradientMap,
  PROP_NIGHT_AMBIENT_SCALE,
  PROP_NIGHT_FOG_SCALE,
  PROP_NIGHT_GRADIENT_STEPS,
  PROP_NIGHT_TINT,
} from "../src/render3d/props";

beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
  });
});

describe("PROP_NIGHT_* Pins (Muss 3 Folgeabnahme)", () => {
  it("Nacht-Rampe: 3 Stufen, aufsteigend, Top-Stufe unter 255 (kein Near-White auf der Mondseite)", () => {
    expect(PROP_NIGHT_GRADIENT_STEPS).toEqual([46, 92, 205]);
    const [a, b, c] = PROP_NIGHT_GRADIENT_STEPS;
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
    expect(c).toBeLessThan(255); // geteilte Rampe hatte 255 → blassgrau-FAIL
    expect(a).toBeGreaterThanOrEqual(40); // Grundtönung bleibt lesbar dunkel, nicht schwarz
  });

  it("Nacht-Tint: kühler Multiplikator r < g < b, entsättigt (kein Tagschau-Grau)", () => {
    expect(PROP_NIGHT_TINT).toBe(0x7e8899);
    const r = (PROP_NIGHT_TINT >> 16) & 0xff;
    const g = (PROP_NIGHT_TINT >> 8) & 0xff;
    const b = PROP_NIGHT_TINT & 0xff;
    expect(r).toBeLessThan(g);
    expect(g).toBeLessThan(b);
    // entsättigt: Kanäle nah beieinander (Spanne < 0.15 der Skala)
    expect(b - r).toBeLessThan(40);
    // dunkel genug, um Grundtönung zu halten
    expect(r).toBeLessThan(160);
  });

  it("Ambient-/Fog-Skalare: Ambient gedimmt, Fog gedimmt aber > 0 (Tiefenstaffelung bleibt)", () => {
    expect(PROP_NIGHT_AMBIENT_SCALE).toBeCloseTo(0.45, 5);
    // 0,4 → 0,25 (Lane m11-render3d-requisiten-farben-zielbild, Dom
    // 2026-11-29 Punkt 4 „Requisiten … nicht entfärbt durch Nebel“):
    // props-seitiger Fog-Anteil weiter reduziert, Rest-Dunst bleibt.
    expect(PROP_NIGHT_FOG_SCALE).toBeCloseTo(0.25, 5);
    expect(PROP_NIGHT_FOG_SCALE).toBeGreaterThan(0); // kein harter Fog-Abschalter
    expect(PROP_NIGHT_FOG_SCALE).toBeLessThan(1);
  });
});

describe("propsNightGradientMap", () => {
  it("DataTexture mit den Nacht-Stufen, Nearest, keine Mipmaps — gecacht (dieselbe Instanz)", () => {
    const tex = propsNightGradientMap();
    expect(tex).toBeInstanceOf(THREE.DataTexture);
    expect(tex.image.width).toBe(3);
    expect(tex.minFilter).toBe(THREE.NearestFilter);
    expect(tex.magFilter).toBe(THREE.NearestFilter);
    expect(tex.generateMipmaps).toBe(false);
    const data = tex.image.data as Uint8Array;
    PROP_NIGHT_GRADIENT_STEPS.forEach((v, i) => {
      expect(data[i * 4]).toBe(v);
      expect(data[i * 4 + 1]).toBe(v);
      expect(data[i * 4 + 2]).toBe(v);
      expect(data[i * 4 + 3]).toBe(255);
    });
    expect(propsNightGradientMap()).toBe(tex); // Cache, keine Neu-Allokation
  });
});

describe("nightTintedColor", () => {
  it("multipliziert kühl und mutiert die Eingabefarbe nicht (reine Funktion)", () => {
    const base = new THREE.Color(0xb0b0b0);
    const out = nightTintedColor(0xb0b0b0);
    expect(base.getHex()).toBe(0xb0b0b0); // kein Mutieren
    const expected = new THREE.Color(0xb0b0b0).multiply(new THREE.Color(PROP_NIGHT_TINT));
    expect(out.getHex()).toBe(expected.getHex());
    // dunkler als Basis (Grundtönung bleibt Nacht)
    expect(out.r).toBeLessThan(base.r);
    expect(out.b).toBeLessThan(base.b);
  });
});

describe("applyPropsNightAmbient", () => {
  it("patcht Fragment-Shader (Ambient-Skalar + Fog-Skalierung) und setzt Program-Cache-Key", () => {
    const mat = new THREE.MeshToonMaterial({ color: 0xb0b0b0 });
    applyPropsNightAmbient(mat);
    expect((mat.userData as Record<string, unknown>).lfPropsNightAmbient).toBe(true);
    expect(mat.customProgramCacheKey?.()).toBe("lf-prop-night-ambient");

    const shader = {
      uniforms: {} as Record<string, { value: number }>,
      fragmentShader: [
        "#include <common>",
        "void main() {",
        "#include <lights_fragment_begin>",
        "#include <fog_fragment>",
        "}",
      ].join("\n"),
    };
    mat.onBeforeCompile!(shader as never, {} as never);
    // Uniforms mit den gepinnten Werten
    expect(shader.uniforms.uLfPropNightAmbient.value).toBeCloseTo(0.45, 5);
    expect(shader.uniforms.uLfPropFogScale.value).toBeCloseTo(0.25, 5);
    // Ambient-Patch: Irradiance-Dimmung nur indirekt (RE_IndirectDiffuse)
    expect(shader.fragmentShader).toContain("uniform float uLfPropNightAmbient;");
    expect(shader.fragmentShader).toContain("irradiance *= uLfPropNightAmbient;");
    // Fog-Patch: Faktor wird mit uLfPropFogScale skaliert, Nebelfarbe unverändert gemischt
    expect(shader.fragmentShader).toContain("smoothstep( fogNear, fogFar, vFogDepth ) * uLfPropFogScale");
    expect(shader.fragmentShader).not.toMatch(/#include <fog_fragment>/);
    // Direkte Lichter unangetastet: kein Patch auf light.color bzw. directLight
    expect(shader.fragmentShader).not.toContain("directLight.color");
  });

  it("ist idempotent: zweiter Aufruf ändert nichts (Flag gesetzt, onBeforeCompile unverändert)", () => {
    const mat = new THREE.MeshToonMaterial({ color: 0xb0b0b0 });
    applyPropsNightAmbient(mat);
    const first = mat.onBeforeCompile;
    const firstKey = mat.customProgramCacheKey;
    applyPropsNightAmbient(mat);
    expect(mat.onBeforeCompile).toBe(first);
    expect(mat.customProgramCacheKey).toBe(firstKey);
  });
});
