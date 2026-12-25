/**
 * tests/render3d-props-rim-fix.test.ts — Lane m11-render3d-props-rim-fix (K3).
 *
 * VERTRAG (vor dem Fix gesetzt): der helle blass-cyane Rim-Strich im Nahband
 * der Requisiten (Vorlane m11-render3d-props-rim-nahband, K1: 100 %
 * `moonRimSilStatic`, 0 % Mesh-Albedo) wird distanzbandweise gedämpft:
 *  - Nahband (<= MOON_RIM_SIL_NEAR_FULL_M): Faktor <= 0.25 (Strich weg),
 *  - Rampe monoton auf exakt 1.0,
 *  - Fernband (>= MOON_RIM_SIL_NEAR_END_M): Faktor EXAKT 1.0 (Rim-Erhalt,
 *    Gate ±10 % in K4).
 * Die reine Funktion `moonRimSilNearGain` ist das Spaltbild des Shader-Terms
 * in eliteRim.ts (`mix(uNearGain, 1.0, smoothstep(uNearFull, uNearEnd, dist))`).
 *
 * Kein WebGL: nur die reinen Funktionen/Konstanten (Muster tests/render3d-
 * mond-rim.test.ts).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  MOON_RIM_SIL_NEAR_END_M,
  MOON_RIM_SIL_NEAR_FULL_M,
  MOON_RIM_SIL_NEAR_GAIN,
  createMoonRimSil,
  moonRimSilNearGain,
} from "../src/render3d/eliteRim";

describe("moonRimSilNearGain — Distanzband des Sil-Rims", () => {
  it("Nahband ist voll gedämpft (Faktor <= 0.25) und <= Gate-Grenze", () => {
    expect(MOON_RIM_SIL_NEAR_GAIN).toBeLessThanOrEqual(0.25);
    for (const d of [0, 1, 5, 10, MOON_RIM_SIL_NEAR_FULL_M]) {
      expect(moonRimSilNearGain(d)).toBeCloseTo(MOON_RIM_SIL_NEAR_GAIN, 10);
    }
  });

  it("Fernband behält exakt 1.0 — der Fernband-Rim wird nicht kleiner", () => {
    for (const d of [MOON_RIM_SIL_NEAR_END_M, 30, 40, 55, 80, 300]) {
      expect(moonRimSilNearGain(d)).toBe(1);
    }
    // und die Bandgrenze liegt nicht im Fernband-Gate (Probe: >= 27 m).
    expect(MOON_RIM_SIL_NEAR_END_M).toBeLessThanOrEqual(27);
    expect(MOON_RIM_SIL_NEAR_FULL_M).toBeLessThan(MOON_RIM_SIL_NEAR_END_M);
  });

  it("Rampe ist monoton steigend und stetig an beiden Grenzen", () => {
    const steps = 200;
    let prev = -1;
    for (let i = 0; i <= steps; i++) {
      const d = (MOON_RIM_SIL_NEAR_END_M + 4) * (i / steps);
      const g = moonRimSilNearGain(d);
      expect(g).toBeGreaterThanOrEqual(prev - 1e-12);
      expect(g).toBeGreaterThanOrEqual(MOON_RIM_SIL_NEAR_GAIN - 1e-12);
      expect(g).toBeLessThanOrEqual(1 + 1e-12);
      prev = g;
    }
    // stetig: ein ε-Schritt (1 cm) ändert den Faktor nur um < 0.01 (keine Stufe).
    expect(Math.abs(moonRimSilNearGain(MOON_RIM_SIL_NEAR_FULL_M + 0.01) - MOON_RIM_SIL_NEAR_GAIN)).toBeLessThan(0.01);
    expect(Math.abs(moonRimSilNearGain(MOON_RIM_SIL_NEAR_END_M - 0.01) - 1)).toBeLessThan(0.01);
  });

  it("klemmt Gain auf [0,1] und degenerierte Bänder deterministisch", () => {
    expect(moonRimSilNearGain(10, 2)).toBe(1);
    expect(moonRimSilNearGain(10, -1)).toBe(0);
    // endM <= fullM: harte Stufe statt NaN.
    expect(moonRimSilNearGain(20, 0.1, 20, 20)).toBe(0.1);
    expect(moonRimSilNearGain(21, 0.1, 20, 20)).toBe(1);
    // gleiche Eingabe -> gleiche Ausgabe (kein RNG, keine Wanduhr).
    expect(moonRimSilNearGain(23)).toBe(moonRimSilNearGain(23));
  });
});

describe("MoonRimSilLayer — Uniform-Vertrag", () => {
  it("Defaults landen in uNearGain/uNearFull/uNearEnd", () => {
    const scene = new THREE.Scene();
    const layer = createMoonRimSil(scene);
    const u = layer.material.uniforms;
    expect(u.uNearGain.value).toBe(MOON_RIM_SIL_NEAR_GAIN);
    expect(u.uNearFull.value).toBe(MOON_RIM_SIL_NEAR_FULL_M);
    expect(u.uNearEnd.value).toBe(MOON_RIM_SIL_NEAR_END_M);
    // Shader benutzt den Term wirklich (sonst wäre der Fix wirkungslos) —
    // MULTIPLIKATIV (nicht `fade =`, sonst gingen DistanceFade/Sockelfade
    // verloren) und NACH der Sockel-Ausblendung (reviewer S2).
    expect(layer.material.fragmentShader).toContain(
      "fade *= mix(uNearGain, 1.0, smoothstep(uNearFull, uNearEnd, dist));",
    );
    const shader = layer.material.fragmentShader;
    expect(shader.indexOf("uGroundFade, 1e-5")).toBeGreaterThan(-1);
    expect(shader.indexOf("uGroundFade, 1e-5")).toBeLessThan(shader.indexOf("uNearGain, 1.0"));
  });

  it("klemmt Options (GLSL-smoothstep-Definition, reviewer S1)", () => {
    const scene = new THREE.Scene();
    const hi = createMoonRimSil(scene, { nearGain: 2, nearFullM: 20, nearEndM: 10 });
    expect(hi.material.uniforms.uNearGain.value).toBe(1);
    expect(hi.material.uniforms.uNearEnd.value).toBeGreaterThanOrEqual(20 + 1e-3);
    const lo = createMoonRimSil(scene, { nearGain: -1 });
    expect(lo.material.uniforms.uNearGain.value).toBe(0);
  });

  it("Optionen überschreiben das Band (sweepbar ohne Recompile)", () => {
    const scene = new THREE.Scene();
    const layer = createMoonRimSil(scene, { nearGain: 0.5, nearFullM: 8, nearEndM: 12 });
    const u = layer.material.uniforms;
    expect(u.uNearGain.value).toBe(0.5);
    expect(u.uNearFull.value).toBe(8);
    expect(u.uNearEnd.value).toBe(12);
    expect(moonRimSilNearGain(12, 0.5, 8, 12)).toBe(1);
  });
});
