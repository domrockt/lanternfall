/**
 * tests/render3d-post-grade.test.ts — Lane m11-render3d-post-grade (K4).
 *
 * Pins auf die Post-Pipeline (src/render3d/post.ts) nach dem K3-Fix
 * (Nacht-Grade + Vignette + Körnung im Composite, keine neuen Passes):
 *   (a) Composite-Uniform-Vertrag: Grade/Vignette/Körnung-Konstanten aus den
 *       Code-Konstanten, Bloom/DoF-Defaults wie vor dem Fix,
 *   (b) Pass-Reihenfolge in render(): Szene → Bright → Blur H → Blur V →
 *       DoF H → DoF V → Composite (setRenderTarget-Folge),
 *   (c) Parameter-Quellen: uBloom/uDof über setBloomEnabled/setDofEnabled,
 *       tDof/tBloom-Fallback auf sceneRT bei ausgeschalteter Stufe,
 *   (d) resize(): RT-Größen + uTexel.
 *
 * Canvas-Stub statt DOM (Muster tests/render3d-details-filter.test.ts):
 * PostPipeline selbst braucht kein echtes WebGL — der Renderer wird als
 * Stub injiziert (setRenderTarget/clear/render werden nur aufgezeichnet),
 * WebGLRenderTarget/ShaderMaterial/PlaneGeometry sind reines JS.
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
  const renders = 0;
  const fake = {
    setRenderTarget(rt: unknown) {
      targets.push(rt);
    },
    clear() {},
    render() {},
  };
  return { fake, targets, renders };
}

function compositeUniforms(post: InstanceType<typeof import("../src/render3d/post").PostPipeline>) {
  const quad = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } }).compositeQuad;
  return quad.mesh.material.uniforms;
}

describe("PostPipeline Nacht-Grade-Vertrag (m11-render3d-post-grade #16916/#16917)", () => {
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
    return { post, targets, fake };
  }

  it("Composite-Uniforms: Grade/Vignette/Körnung gesetzt, Bloom/DoF-Defaults unverändert", async () => {
    const { post } = await makePost();
    const u = compositeUniforms(post);
    // K3-Fix (Nacht-Stimmung, Zielkorridor Lane-Doku): Werte aus Code-Konstanten.
    expect(u.uGrade.value).toBe(1.25);
    expect(u.uVignette.value).toBe(0.22);
    expect(u.uGrain.value).toBe(0.012);
    // Unverändert gegenüber dem Vorher-Stand (Probe before-JSON):
    expect(u.uBloom.value).toBe(0.9);
    expect(u.uDof.value).toBe(0.8); // DOF_STRENGTH, Default an
    expect(u.uFocus.value).toBe(0.5);
    expect(u.uTime.value).toBe(0);
    post.dispose();
  });

  it("Pass-Reihenfolge render(): scene → bloomA → bloomB → bloomA → dofA → dofB → Canvas(null)", async () => {
    const { post, targets } = await makePost();
    const scene = new THREE.Scene();
    post.render(scene, new THREE.Camera());
    // 7 setRenderTarget-Aufrufe in fixer Folge (Szene + Bright + 2 Blur + 2 DoF + Composite).
    expect(targets.length).toBe(7);
    const names = targets.map((t) =>
      t === null ? "null" : (t as unknown as { width: number; height: number }).width === 64
        ? (t as unknown as { height: number }).height === 48 ? "full" : "fullhalf"
        : "quarter",
    );
    expect(names).toEqual(["full", "quarter", "quarter", "quarter", "fullhalf", "fullhalf", "null"]);
    post.dispose();
  });

  it("Parameter-Quellen: Flags setzen die Composite-Uniforms beim render()", async () => {
    const { post } = await makePost();
    const u = compositeUniforms(post);
    post.setBloomEnabled(false);
    post.setDofEnabled(false);
    expect(post.isDofEnabled).toBe(false);
    const scene = new THREE.Scene();
    post.render(scene, new THREE.Camera());
    // Vertrag: uBloom/uDof werden im render() aus den Flags geschrieben
    // (uDof zusätzlich sofort in setDofEnabled), Fallback: beide Texture-Slots
    // zeigen auf die Szene (keine leeren Felder).
    expect(u.uBloom.value).toBe(0);
    expect(u.uDof.value).toBe(0);
    const internal = post as unknown as { sceneRT: { texture: unknown } };
    expect(u.tBloom.value).toBe(internal.sceneRT.texture);
    expect(u.tDof.value).toBe(internal.sceneRT.texture);
    // Re-An: Werte zurück aus den Code-Konstanten.
    post.setBloomEnabled(true);
    post.setDofEnabled(true);
    post.render(scene, new THREE.Camera());
    expect(u.uBloom.value).toBe(0.9);
    expect(u.uDof.value).toBe(0.8);
    post.dispose();
  });

  it("Bloom/DoF aus → Pass-Folge nur Szene + Composite (2 setRenderTarget-Aufrufe)", async () => {
    const { post, targets } = await makePost();
    post.setBloomEnabled(false);
    post.setDofEnabled(false);
    post.render(new THREE.Scene(), new THREE.Camera());
    // Nur Szene in RT + Composite auf den Canvas.
    expect(targets.length).toBe(2);
    expect(targets[0]).not.toBeNull();
    expect(targets[1]).toBeNull();
    post.dispose();
  });

  it("resize(): RT-Größen skaliert, uTexel aktualisiert, Bloom 1/4-Auflösung", async () => {
    const { post } = await makePost();
    const internal = post as unknown as {
      sceneRT: THREE.WebGLRenderTarget;
      bloomA: THREE.WebGLRenderTarget;
      dofA: THREE.WebGLRenderTarget;
      dofB: THREE.WebGLRenderTarget;
    };
    post.resize(128, 96);
    expect(internal.sceneRT.width).toBe(128);
    expect(internal.sceneRT.height).toBe(96);
    expect(internal.bloomA.width).toBe(32); // BLOOM_SCALE 0.25 (§10)
    expect(internal.bloomA.height).toBe(24);
    expect(internal.dofA.height).toBe(48); // DOF_HEIGHT_SCALE 0.5 (FIX 3 device-r2)
    expect(internal.dofB.height).toBe(48);
    const u = compositeUniforms(post);
    expect((u.uTexel.value as THREE.Vector2).x).toBeCloseTo(1 / 128);
    expect((u.uTexel.value as THREE.Vector2).y).toBeCloseTo(1 / 96);
    post.dispose();
  });

  it("render() setzt uTime (animierte Körnung) und schreibt Composite-Ziele korrekt", async () => {
    const { post } = await makePost();
    const u = compositeUniforms(post);
    const internal = post as unknown as {
      sceneRT: { texture: unknown };
      bloomA: { texture: unknown };
      dofB: { texture: unknown };
    };
    post.render(new THREE.Scene(), new THREE.Camera());
    expect(u.uTime.value).toBeGreaterThan(0);
    expect(u.tScene.value).toBe(internal.sceneRT.texture);
    expect(u.tBloom.value).toBe(internal.bloomA.texture); // Blur V endet in bloomA
    expect(u.tDof.value).toBe(internal.dofB.texture); // DoF-Blur V endet in dofB
    post.dispose();
  });
});
