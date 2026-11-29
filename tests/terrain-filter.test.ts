/**
 * tests/terrain-filter.test.ts — Lane m11-render3d-terrain-filter (K4).
 *
 * Semantischer Pin auf den Terrain-Textur-Sampler (Befund m11-proto-atlas-512,
 * Fix #16476): makeGroundTexture setzt trilineares Minification
 * (LinearMipmapLinearFilter — Dom: „lineares Verkleinern erlaubt“), hält aber
 * magFilter auf NearestFilter (Pixel-Look beim Vergrößern, §6.1) und
 * generateMipmaps an. Kein Snapshot-Overkill — nur die Filter-Entscheidung.
 *
 * makeGroundTexture ist privat und braucht ein 2D-Canvas → TerrainRing wird mit
 * einem document.createElement("canvas")-Stub instanziiert (three liest die
 * Pixel erst beim GPU-Upload, im Node-Test passiert das nie).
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

describe("terrain filter pin (m11-render3d-terrain-filter #16476)", () => {
  it("makeGroundTexture: trilinear minFilter, magFilter bleibt Nearest, Mipmaps an", async () => {
    const { TerrainRing } = await import("../src/render3d/terrain");
    const ring = new TerrainRing();
    const map = (ring as unknown as { material: THREE.MeshToonMaterial }).material.map;
    expect(map).toBeTruthy();
    expect(map!.minFilter).toBe(THREE.LinearMipmapLinearFilter); // Fix #16476 (war NearestMipmapLinearFilter)
    expect(map!.magFilter).toBe(THREE.NearestFilter); // unverändert: Pixel-Look beim Vergrößern
    expect(map!.generateMipmaps).toBe(true);
    expect(map!.wrapS).toBe(THREE.RepeatWrapping);
    expect(map!.wrapT).toBe(THREE.RepeatWrapping);
  });
});
