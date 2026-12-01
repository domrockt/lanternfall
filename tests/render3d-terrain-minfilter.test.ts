/**
 * tests/render3d-terrain-minfilter.test.ts — Lane m11-render3d-terrain-minfilter
 * (K3, Karte #15987; Folge aus m11-proto-atlas-512).
 *
 * Vertrag: Der Boden-Sampler aus src/render3d/terrain.ts verkleinert trilinear
 * (LinearMipmapLinearFilter — der EINZIGE wirksame Hebel gegen
 * Minification-Flimmern, Fix #16476 / Lane m11-render3d-terrain-filter),
 * vergrößert weiter Nearest (Pixel-Look, §6.1) und hält Mipmaps an.
 *
 * `anisotropy` ist bewusst 1 und NICHT 2–4: three r0.187 setzt
 * TEXTURE_MAX_ANISOTROPY nur, wenn `magFilter !== NearestFilter`
 * (WebGLTextures.js, früher return). Unter dem geforderten Nearest-magFilter
 * ist der Wert wirkungslos (gemessen bitgleich bei 1/4/16, Belege
 * ~/games/.evidence/m11-render3d-terrain-minfilter/minfilter-*.json); mit
 * magFilter Linear würde anisotropy 4 das Zeit-Flimmern im Fernband sogar
 * erhöhen (1,31 % → 5,31 %, Kontrolllauf). Der Test schützt deshalb sowohl den
 * Nearest-Pixel-Look als auch den bewusst neutralen Anisotropie-Wert.
 *
 * makeGroundTexture ist privat und braucht ein 2D-Canvas → TerrainRing mit
 * document-Stub instanziieren (Muster tests/terrain-filter.test.ts); three
 * liest die Pixel erst beim GPU-Upload, der im Node-Test nie passiert.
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

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("Terrain-Sampler (m11-render3d-terrain-minfilter #15987)", () => {
  it("GROUND_SAMPLER: trilinear min, Nearest mag, Mipmaps an, anisotropy neutral", async () => {
    const { GROUND_SAMPLER } = await import("../src/render3d/terrain");
    expect(GROUND_SAMPLER.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(GROUND_SAMPLER.magFilter).toBe(THREE.NearestFilter); // Pixel-Look beim Vergrößern
    expect(GROUND_SAMPLER.generateMipmaps).toBe(true);
    expect(GROUND_SAMPLER.anisotropy).toBe(1); // unter Nearest-mag in three r187 wirkungslos
  });

  it("makeGroundTexture nutzt den gepinnten Sampler (CanvasTexture)", async () => {
    const { TerrainRing, GROUND_SAMPLER } = await import("../src/render3d/terrain");
    const ring = new TerrainRing();
    const map = (ring as unknown as { material: THREE.MeshToonMaterial }).material.map;
    expect(map).toBeTruthy();
    expect(map!.minFilter).toBe(GROUND_SAMPLER.minFilter);
    expect(map!.minFilter).toBe(THREE.LinearMipmapLinearFilter); // kein Rückfall auf NearestMipmapLinear
    expect(map!.magFilter).toBe(GROUND_SAMPLER.magFilter);
    expect(map!.magFilter).toBe(THREE.NearestFilter);
    expect(map!.generateMipmaps).toBe(true);
    expect(map!.anisotropy).toBe(1);
    expect(map!.wrapS).toBe(THREE.RepeatWrapping);
    expect(map!.wrapT).toBe(THREE.RepeatWrapping);
  });
});
