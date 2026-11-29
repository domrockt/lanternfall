/**
 * tests/render3d-post-zielbild.test.ts — Lane m11-render3d-post-zielbild (K3).
 *
 * Pins auf den POST-Teil des Zielbild-Plans (F9: „Schatten blau, Lichter warm;
 * KEINE globale Aufhellung, KEINE Sättigungsanhebung auf Grün“):
 *   (a) Split-Toning-Koeffizienten gepinnt: Tints uSplitShadow/uSplitWarm
 *       (luminanz-normiert) + Stärken uSplit (0.6 / 0.5),
 *   (b) Luma-Neutralität der Tints (dot mit 0.299/0.587/0.114 = 1) → kein
 *       Aufhellungspfad, Gesamt-Luma-Delta ≈ 0 (Probe: +0,03/255), Korridor
 *       Luma 50–75 der Ziel-Szene unberührt,
 *   (c) Vignette aktiv (0.22, „leicht“) und DoF/Grade/Exposure/Körnung
 *       unverändert gegenüber dem Vorher-Stand,
 *   (d) Composite-Shader-Vertrag: Split-Bänder (Schatten < 0.40, Lichter
 *       > 0.50) multiplikativ — keine additive Sättigung, kein Grün-Pfad,
 *   (e) Pass-Reihenfolge unverändert (7 setRenderTarget — KEINE neuen Passes).
 *
 * Canvas-Stub statt DOM (Muster tests/render3d-post-grade.test.ts):
 * PostPipeline braucht kein echtes WebGL — der Renderer wird als Stub injiziert.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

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

/** Renderer-Stub: zeichnet setRenderTarget-Aufrufe auf (Pass-Reihenfolge-Pin). */
function makeFakeRenderer() {
  const targets: unknown[] = [];
  const fake = {
    setRenderTarget(rt: unknown) {
      targets.push(rt);
    },
    clear() {},
    render() {},
  };
  return { fake, targets };
}

function compositeUniforms(post: InstanceType<typeof import("../src/render3d/post").PostPipeline>) {
  const quad = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } }).compositeQuad;
  return quad.mesh.material.uniforms;
}

function compositeFrag(post: InstanceType<typeof import("../src/render3d/post").PostPipeline>): string {
  const quad = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } }).compositeQuad;
  return quad.mesh.material.fragmentShader;
}

/** Gleiche Normierung wie post.ts (lumaNeutral): dot = 1 → luma-neutral. */
function lumaOf(c: [number, number, number]): number {
  return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
}

describe("PostPipeline Zielbild-POST-Vertrag (m11-render3d-post-zielbild F9)", () => {
  let cleanup: (() => void) | null = null;

  beforeAll(() => {
    cleanup = () => vi.unstubAllGlobals();
  });
  afterAll(() => {
    cleanup?.();
  });

  async function makePost() {
    const { PostPipeline } = await import("../src/render3d/post");
    const { fake, targets } = makeFakeRenderer();
    const post = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    return { post, targets };
  }

  it("Split-Toning-Koeffizienten gepinnt: Tints luminanz-normiert, Stärken 0.6/0.5", async () => {
    const { post } = await makePost();
    const u = compositeUniforms(post);
    const { SPLIT_SHADOW_TINT, SPLIT_WARM_TINT } = await import("../src/render3d/post");
    // Dokumentation (nicht als Schutz): die Uniforms werden aus denselben
    // Konstanten initialisiert — die HARTEN Pins stehen unten und im
    // dot=1-Test. Änderungen an post.ts-Konstanten fallen hier auf die
    // hardcodierten Basen/Stärken.
    expect([...u.uSplitShadow.value.toArray()]).toEqual(SPLIT_SHADOW_TINT);
    expect([...u.uSplitWarm.value.toArray()]).toEqual(SPLIT_WARM_TINT);
    const expectNeutral = (base: [number, number, number]) =>
      base.map((c) => c / lumaOf(base));
    // ALLE drei Komponenten gepinnt — besonders [1] (Grün): eine Sättigungs-
    // anhebung auf Grün (NEGATIV-Regel, z. B. Basis 1.0 → 1.2) muss testseitig
    // gefangen werden, nicht nur über die Richtungs-Checks.
    const shadowExp = expectNeutral([0.88, 1.0, 1.14]);
    const warmExp = expectNeutral([1.14, 1.02, 0.86]);
    SPLIT_SHADOW_TINT.forEach((c, i) => expect(c).toBeCloseTo(shadowExp[i], 10));
    SPLIT_WARM_TINT.forEach((c, i) => expect(c).toBeCloseTo(warmExp[i], 10));
    // Stärken: x = Schatten (kühl), y = Lichter (warm) — Probe after: Separation
    // messbar (highlightWarmBias 0.170→0.219, shadowBlueBias −0.049→−0.040).
    expect(u.uSplit.value.x).toBe(0.6);
    expect(u.uSplit.value.y).toBe(0.5);
    post.dispose();
  });

  it("NEGATIV-Regel: Tints luminanz-neutral (dot = 1) → KEINE globale Aufhellung", async () => {
    const { SPLIT_SHADOW_TINT, SPLIT_WARM_TINT } = await import("../src/render3d/post");
    expect(lumaOf(SPLIT_SHADOW_TINT)).toBeCloseTo(1, 9);
    expect(lumaOf(SPLIT_WARM_TINT)).toBeCloseTo(1, 9);
    // Keine Tint-Komponente darf global satttrennt wirken: kanonische Richtung
    // kühl (B > R) bzw. warm (R > B), G bleibt Mittelfeld (kein Grün-Schub).
    expect(SPLIT_SHADOW_TINT[2]).toBeGreaterThan(SPLIT_SHADOW_TINT[0]);
    expect(SPLIT_WARM_TINT[0]).toBeGreaterThan(SPLIT_WARM_TINT[2]);
    expect(SPLIT_SHADOW_TINT[1]).toBeGreaterThan(SPLIT_SHADOW_TINT[0]); // G > R kühl
    expect(SPLIT_WARM_TINT[1]).toBeLessThan(SPLIT_WARM_TINT[0]); // G < R warm
  });

  it("Vignette aktiv (leicht, 0.22) und Grade/Exposure/DoF/Bloom/Körnung unverändert", async () => {
    const { post } = await makePost();
    const u = compositeUniforms(post);
    const { NIGHT_EXPOSURE } = await import("../src/render3d/daynight");
    expect(u.uVignette.value).toBe(0.22); // VIGNETTE_STRENGTH, „leicht“
    expect(u.uGrade.value).toBe(1.25); // GRADE_CONTRAST unberührt
    expect(u.uExposure.value).toBe(NIGHT_EXPOSURE); // 0.85 — kein zweiter Hebel
    expect(u.uGrain.value).toBe(0.012);
    expect(u.uBloom.value).toBe(0.9);
    expect(u.uDof.value).toBe(0.8); // Tilt-Shift bleibt
    expect(u.uFocus.value).toBe(0.5);
    post.dispose();
  });

  it("Composite-Shader: Split-Bänder multiplikativ (Schatten < 0.40, Lichter > 0.50), kein additiver Pfad", async () => {
    const { post } = await makePost();
    const frag = compositeFrag(post);
    // Uniform-Vertrag:
    expect(frag).toContain("uniform vec3 uSplitShadow");
    expect(frag).toContain("uniform vec3 uSplitWarm");
    expect(frag).toContain("uniform vec2 uSplit");
    // Band-Edges gepinnt (Schatten 0.06–0.40, Lichter 0.50–0.78):
    expect(frag).toContain("1.0 - smoothstep(0.06, 0.40, stLuma)");
    expect(frag).toContain("smoothstep(0.50, 0.78, stLuma)");
    // Multiplikativ (keine additiven Verschiebungen → keine Sättigungsanhebung):
    expect(frag).toContain("color *= mix(vec3(1.0), uSplitShadow, stShadowK)");
    expect(frag).toContain("color *= mix(vec3(1.0), uSplitWarm, stWarmK)");
    // Kein additiver Split-Term im Shader:
    expect(frag).not.toMatch(/color \+= uSplit/);
    post.dispose();
  });

  it("KEINE neuen Passes: Pass-Reihenfolge unverändert (7 setRenderTarget)", async () => {
    const { post, targets } = await makePost();
    const scene = new THREE.Scene();
    post.render(scene, new THREE.Camera());
    expect(targets.length).toBe(7);
    const names = targets.map((t) =>
      t === null ? "null" : (t as unknown as { width: number }).width === 64
        ? (t as unknown as { height: number }).height === 48 ? "full" : "fullhalf"
        : "quarter",
    );
    expect(names).toEqual(["full", "quarter", "quarter", "quarter", "fullhalf", "fullhalf", "null"]);
    post.dispose();
  });
});
