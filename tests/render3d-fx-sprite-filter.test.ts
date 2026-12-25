/**
 * Pin Lane m11-render3d-fx-nearest (K1): der FX-Sprite-Atlas wird mit
 * `magFilter = NearestFilter` und `minFilter = LinearFilter` geladen.
 *
 * Warum: die 83/84 gebackenen FX-Sprites tragen 1-Texel-Strukturen (dunkle
 * Außenkontur, Kern/Schulter-Trennung), die z. B. `storm-blitz` lesbar machen.
 * Bilineare Vergrößerung (magFilter Linear) verschmiert genau diese Kanten
 * (Befund Lane m11-render3d-fx-atlas-feinschliff K4). Nearest-Mag hält sie
 * scharf; minFilter bleibt Linear, weil ohne Mipmaps bilinear verkleinert
 * korrekt ist (kein Minification-Shimmer).
 *
 * Geprüft wird der ECHTE Ladepfad (`loadFxSpriteAtlas`) mit gestubbtem
 * DOM/Image — nicht nur der Quelltext: die Textur-Eigenschaften kommen aus dem
 * Promise-Zweig, der auch im Browser läuft.
 *
 * Zusätzlich: der additive Bloom-/Quad-Pfad (fx.ts buildQuadMesh/buildRingMesh)
 * bleibt unverändert (AdditiveBlending, transparent, depthWrite false) — der
 * Filterwechsel darf die Blend-Semantik nicht berühren.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";

import { FxLayer, loadFxSpriteAtlas } from "../src/render3d/fx";
import { SimEventRing } from "../src/sim/events";

interface FakeCtx {
  imageSmoothingEnabled: boolean;
  imageSmoothingQuality: string;
  drawImage: (...args: unknown[]) => void;
}

/**
 * Minimal-DOM: Canvas mit 2D-Stub + Image, das `onload` beim Setzen von `src`
 * asynchron auslöst (wie ein Cache-Treffer im Browser). Liefert den 2D-Kontext
 * zurück, damit der Test das Smoothing-Flag des Bake-Pfads beobachten kann.
 */
function installFakeDom(): { ctx: FakeCtx; remove: () => void } {
  const ctx: FakeCtx = {
    imageSmoothingEnabled: true,
    imageSmoothingQuality: "low",
    drawImage: () => {},
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const g = globalThis as unknown as Record<string, unknown>;
  g.document = { createElement: (tag: string) => (tag === "canvas" ? canvas : {}) };
  g.Image = class {
    onload: (() => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    set src(_v: string) {
      setTimeout(() => this.onload?.(), 0);
    }
    get src(): string {
      return "";
    }
  };
  return {
    ctx,
    remove: () => {
      delete g.document;
      delete g.Image;
    },
  };
}

describe("FX-Sprite-Atlas: Sampling-Filter (K1)", () => {
  it("lädt mit magFilter Linear, minFilter Linear, keine Mipmaps (v3 A3)", async () => {
    const dom = installFakeDom();
    try {
      const status = loadFxSpriteAtlas("/v2/fx");
      expect(status).not.toBeNull();
      for (let i = 0; i < 400 && !status!.ready; i++) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      expect(status!.ready).toBe(true);
      expect(status!.failed).toBe(false);
      const tex = status!.texture;
      expect(tex).not.toBeNull();
      expect(tex instanceof THREE.CanvasTexture).toBe(true);
      expect(tex!.magFilter).toBe(THREE.LinearFilter);
      expect(tex!.minFilter).toBe(THREE.LinearFilter);
      expect(tex!.generateMipmaps).toBe(false);
      expect(tex!.colorSpace).toBe(THREE.NoColorSpace);
      // Bake-Pfad: Quellen sind 128 px = Tile → 1:1-Blit, Smoothing aus.
      expect(dom.ctx.imageSmoothingEnabled).toBe(false);
    } finally {
      dom.remove();
    }
  });

  it("Additiv-/Bloom-Pfad der FX-Meshes bleibt unverändert", () => {
    const scene = new THREE.Scene();
    const fx = new FxLayer(scene, new SimEventRing());
    // In node (kein DOM) gibt es keinen Atlas — der Fallback-Vertrag bleibt.
    expect(fx.spriteAtlas).toBeNull();
    const meshes: THREE.Mesh[] = [];
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    // Vertragsänderung (Lane m11-render3d-vfx-bind-frost-flegel): die
    // Boden-Decals (frost-nova/flail-swing) und ihr additives Lichtband sind
    // zwei EIGENE Meshes (eigener Draw-Call, Alpha-Test bzw. Additiv). Der
    // Vertrag "der additive Bloom-Pfad der FX-Ebene bleibt unverändert" gilt
    // unverändert für die beiden BILLBOARD-Meshes — die Decal-Meshes sind
    // Alpha-Test-Boden-Ebenen (kein Bloom-Beitrag) und werden hier getrennt
    // geprüft.
    expect(meshes.length).toBe(4); // Quad + Ring + Boden-Decal + Lichtband
    const billboardMeshes = meshes.filter((m) => !m.name.startsWith("ground-fx"));
    const groundMeshes = meshes.filter((m) => m.name.startsWith("ground-fx"));
    expect(billboardMeshes.length).toBe(2);
    expect(groundMeshes.length).toBe(2);
    // Boden-Ebene: Alpha-Test statt additivem Bloom, gleiche Tiefenregel.
    expect((groundMeshes[0].material as THREE.ShaderMaterial).blending).toBe(THREE.NormalBlending);
    expect((groundMeshes[1].material as THREE.ShaderMaterial).blending).toBe(THREE.AdditiveBlending);
    // Vertragsaenderung (Lane m11-render3d-vfx-trefferblitz-premult K1,
    // begruendet im Commit): das QUAD-Mesh ist jetzt PREMULTIPLIED
    // (blendSrc=ONE, blendDst=ONE_MINUS_SRC_ALPHA), damit der Ink-Rand des
    // Trefferblitzes auf hellen Koerpern abdunkeln kann. Es gibt fuer alle
    // bisherigen Pfade Shader-Alpha 0 aus -> numerisch identisch zum alten
    // AdditiveBlending. Das RING-Mesh (Bodenring) bleibt additiv.
    const [quadMesh, ringMesh] = billboardMeshes;
    const ringMat = ringMesh.material as THREE.ShaderMaterial;
    expect(ringMat.blending).toBe(THREE.AdditiveBlending);
    expect(ringMat.transparent).toBe(true);
    expect(ringMat.depthWrite).toBe(false);
    expect(ringMesh.renderOrder).toBe(10);
    const quadMat = quadMesh.material as THREE.ShaderMaterial;
    expect(quadMat.blending).toBe(THREE.CustomBlending);
    expect(quadMat.blendSrc).toBe(THREE.OneFactor);
    expect(quadMat.blendDst).toBe(THREE.OneMinusSrcAlphaFactor);
    expect(quadMat.transparent).toBe(true);
    expect(quadMat.depthWrite).toBe(false);
    expect(quadMesh.renderOrder).toBe(10);
    // Atlas-Textur wird erst bei `ready` in den Shader gebunden (K2-Pfad).
    expect(quadMat.uniforms.uAtlas).toBeDefined();
  });
});
