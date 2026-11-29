/**
 * tests/render3d-details-filter.test.ts — Lane m11-render3d-details-filter (K4).
 *
 * Semantischer Pin auf den Detail-Atlas-Sampler (Befund/Fix #16826): der
 * Details-Atlas in src/render3d/details.ts ist der Rest-Rauschen-Verdächtige
 * aus m11-render3d-terrain-filter (Z. 185/186: beides NearestFilter) — der Fix
 * setzt trilineare Verkleinerung (LinearMipmapLinearFilter + generateMipmaps,
 * Dom-Regel 21:45Z: „lineares Verkleinern erlaubt“), hält aber magFilter auf
 * NearestFilter (Pixel-Look beim Vergrößern). Kein Snapshot-Test — nur die
 * Filter-Entscheidung.
 *
 * DetailLayer braucht kein 2D-Canvas (Atlas = reines Uint8Array), aber der
 * Modul-Graph zieht worldfield/preview-Imports → document-Stub wie im
 * terrain-filter-Test, three liest die Pixel erst beim GPU-Upload.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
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

describe("details filter pin (m11-render3d-details-filter #16825)", () => {
  it("DetailLayer-Atlas: trilineares Minification, magFilter bleibt Nearest, Mipmaps an", async () => {
    const { DetailLayer } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    expect(layer.group.children.length).toBeGreaterThan(0);
    const mesh = layer.group.children[0] as THREE.Mesh;
    const mat = mesh.material as THREE.ShaderMaterial;
    const tex = mat.uniforms.uAtlas.value as THREE.Texture;
    expect(tex).toBeTruthy();
    expect(tex.minFilter).toBe(THREE.LinearMipmapLinearFilter); // Fix #16825 (war NearestFilter)
    expect(tex.magFilter).toBe(THREE.NearestFilter); // unverändert: Pixel-Look beim Vergrößern
    // art-director-FAIL-Behebung (K5): manuelle alpha-gewichtete Mip-Kette —
    // Auto-Mips bluten RGB-Schwarz der Alpha-0-Texel in die Sprites (matschige
    // Blobs an Spieldistanz). mipmaps[0] = Basis, Kette vollständig.
    expect(tex.generateMipmaps).toBe(false);
    expect(tex.mipmaps.length).toBeGreaterThan(2);
    expect(tex.wrapS).toBe(THREE.ClampToEdgeWrapping);
    expect(tex.wrapT).toBe(THREE.ClampToEdgeWrapping);
  });
});
