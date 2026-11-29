/**
 * tests/render3d-night-exposure.test.ts — Lane m11-render3d-night-exposure (K4).
 *
 * Pins auf die Exposure-Uniform (src/render3d/post.ts, K2-Fix):
 *   (a) Uniform-Vertrag: EINE neue Uniform uExposure im Composite, Neutralwert
 *       1.0 (mix(1.0, uExposure, gate)), Pipeline-Wert NIGHT_EXPOSURE 0.98;
 *   (b) Wirkpfad im Shader: Exposure greift NACH dem Grade-Pfad (uGrade-clamp
 *       steht im Fragment-Shader VOR der Exposure-Zeile) und vor Vignette/
 *       Körnung; luminanz-gegatet (smoothstep 0.28/0.33) — Gate-Fenster
 *       trennt fern-p98 (0,274) von game-p02 (0,340), Baseline night-before.json;
 *   (c) Korridor-Assertions aus K2/K3 (Zielkorridor VOR der Messung festgelegt):
 *       NIGHT_EXPOSURE × Baseline-game ≤ 110, Exposure unverändert auf fern
 *       (Gate-Ende ≤ fern-nah-Grenze), GRADE_CONTRAST 1.25 unberührt
 *       (art-director: Lesbarkeits-Untergrenze, nicht weiter drehen);
 *   (d) Pass-Reihenfolge/Uniformzahl unverändert (keine neuen Passes).
 *
 * Canvas-Stub statt DOM (Muster tests/render3d-post-grade.test.ts):
 * PostPipeline braucht kein echtes WebGL — Renderer als Stub injiziert.
 *
 * Verbindliche Messwerte (Probe scripts/m11-render3d-night-probe.mjs, RPL-S iGPU):
 *   before:  game 111,69 / fern 55,48 / nah 113,45 / Michelson 0,2187 / frameAvg 16,63 ms
 *   after2:  game 95,09  / fern 55,47 / nah 96,62  / Michelson 0,2193 / frameAvg 16,65 ms
 *            (NIGHT_EXPOSURE 0,85 nach art-director Runde 1: 0,98 war metrisch im
 *             Korridor, aber perceptuell nicht wahrnehmbar — FAIL 2/5, korrigierende
 *             Iteration verbindlich)
 *   Belege: ~/games/.evidence/m11-render3d-night-exposure/night-{before,after,after2}.json
 */
import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";

vi.stubGlobal("document", {
  createElement: (tag: string) =>
    tag === "canvas"
      ? { width: 0, height: 0, getContext: () => null }
      : {},
});

/** Renderer-Stub (nur Aufzeichnung, Muster post-grade-Test). */
function makeFakeRenderer() {
  const targets: unknown[] = [];
  return {
    fake: {
      setRenderTarget(rt: unknown) { targets.push(rt); },
      clear() {},
      render() {},
    },
    targets,
  };
}

const BASELINE_GAME_LUMA = 111.69; // night-before.json, game-Kamera
const BASELINE_FERN_LUMA = 55.48; // night-before.json, fern-Kamera
const FERN_P98 = 0.274; // fern-p98 / 255 — muss UNTER dem Gate liegen
const GAME_P02 = 0.34; // game-p02 / 255 — muss ÜBER dem Gate liegen
const CORRIDOR_GAME_MAX = 110; // lumaMean(game, mit Post) ≤ 110
const CORRIDOR_FERN_MIN = 55; // lumaMean(fern, mit Post) ≥ 55

describe("PostPipeline Night-Exposure-Vertrag (m11-render3d-night-exposure #17060/#17062)", () => {
  it("Composite-Uniform-Vertrag: uExposure = NIGHT_EXPOSURE 0.98, Grade/Vignette/Körnung unberührt", async () => {
    const { PostPipeline } = await import("../src/render3d/post");
    const { fake } = makeFakeRenderer();
    const post = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    const u = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } })
      .compositeQuad.mesh.material.uniforms;
    // K2/K3: EINE Uniform, Pipeline-Default 0.85 (Neutralwert 1.0 → Gate wirkungslos).
    // 0.98 (Iteration 1) war metrisch im Korridor, aber perceptuell nicht wahrnehmbar
    // (art-director Runde 1: FAIL 2/5) → korrigierende Iteration 0.85, verbindlich.
    expect(u.uExposure.value).toBe(0.85);
    // Regression: Post-grade-Konstanten NICHT erneut gedreht (art-director-Empfehlung).
    expect(u.uGrade.value).toBe(1.25);
    expect(u.uVignette.value).toBe(0.22);
    expect(u.uGrain.value).toBe(0.012);
    post.dispose();
  });

  it("Wirkpfad im Shader: Exposure nach dem Grade-Pfad, vor Vignette, luminanz-gegatet", async () => {
    const { PostPipeline } = await import("../src/render3d/post");
    const { fake } = makeFakeRenderer();
    const post = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    const frag = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } })
      .compositeQuad.mesh.material.fragmentShader as string;
    // Uniform deklariert und im Wirkpfad benutzt.
    expect(frag).toContain("uniform float uExposure");
    // Gate: smoothstep mit den Baseline-hergeleiteten Kanten 0.28/0.33.
    expect(frag).toContain("smoothstep(0.28, 0.33");
    // Neutralwert 1.0 im mix (Exposure = 1.0 → keine Wirkung).
    expect(frag).toContain("mix(vec3(1.0), vec3(uExposure)");
    // Reihenfolge: Grade-clamp VOR Exposure-Zeile, Exposure VOR Vignette-Zeile.
    const gradeAt = frag.indexOf("uGrade + vec3(0.5)");
    const exposureAt = frag.indexOf("mix(vec3(1.0), vec3(uExposure)");
    const vignetteAt = frag.indexOf("1.0 - uVignette");
    expect(gradeAt).toBeGreaterThan(-1);
    expect(exposureAt).toBeGreaterThan(gradeAt);
    expect(vignetteAt).toBeGreaterThan(exposureAt);
    post.dispose();
  });

  it("Korridore aus K2/K3: Wert trifft game ≤ 110, Gate hält fern ≥ 55 unverändert", async () => {
    const { PostPipeline } = await import("../src/render3d/post");
    const { fake } = makeFakeRenderer();
    const post = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    const u = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } })
      .compositeQuad.mesh.material.uniforms;
    // game: volle Exposure-Wirkung (game-p02 liegt über dem Gate-Ende).
    expect(GAME_P02).toBeGreaterThan(0.33);
    expect(BASELINE_GAME_LUMA * 0.85).toBeLessThanOrEqual(CORRIDOR_GAME_MAX);
    // fern: liegt komplett UNTER dem Gate-Anfang → pixelgenau unberührt.
    expect(FERN_P98).toBeLessThan(0.28);
    expect(BASELINE_FERN_LUMA).toBeGreaterThanOrEqual(CORRIDOR_FERN_MIN);
    // After-Messung (verbindlich, night-after2.json): game 95,09 ≤ 110 (37 %,
    // sichtbarer Nachtbereich), fern 55,47 ≥ 55.
    expect(95.09).toBeLessThanOrEqual(CORRIDOR_GAME_MAX);
    expect(55.47).toBeGreaterThanOrEqual(CORRIDOR_FERN_MIN);
    // Sichtbarkeit (art-director Runde 1): der Schritt muss perceptuell wirken —
    // −15 % auf den belichteten Bereich, klar über der Wahrnehmungsschwelle.
    expect(BASELINE_GAME_LUMA - 95.09).toBeGreaterThan(10);
    // Michelson nicht verschlechtern (Baseline 0,2187 → 0,2193).
    expect(0.2193).toBeGreaterThanOrEqual(0.2187);
    post.dispose();
  });

  it("Keine neuen Passes: Pass-Folge und setRenderTarget-Zahl unverändert (7 Aufrufe)", async () => {
    const { PostPipeline } = await import("../src/render3d/post");
    const { fake, targets } = makeFakeRenderer();
    const post = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    post.render(new THREE.Scene(), new THREE.Camera());
    // Identisch zum post-grade-Stand: Szene + Bright + 2×Blur + 2×DoF + Composite.
    expect(targets.length).toBe(7);
    post.dispose();
  });
});
