/**
 * tests/render3d-scenert-halffloat.test.ts — Lane m11-render3d-scenert-halffloat.
 *
 * Pins auf den HalfFloat-SceneRT-Hebel (src/render3d/post.ts, K2): die
 * Struktur-Kompression heller Linearwerte war der dokumentierte Rest-Hebel
 * der post-encode-Falsifikation; K3-Messung zeigt: inside-HP 6,71 → 6,88
 * (Zielband >= 10 verfehlt — Root-Cause Encode-Kurve am Composite-Ausgang,
 * siehe docs/lanes/m11-render3d-scenert-halffloat.md). Der Pin hält die
 * gesetzte Pipeline-Präzision fest:
 *
 *   (a) resolveSceneRtType: HalfFloat nur mit EXT_color_buffer_float,
 *       sonst bewusster Fallback UnsignedByte (alter Ist-Stand),
 *   (b) RT-Vertrag: sceneRT HalfFloat, Bloom/DoF bewusst UnsignedByte,
 *       Resize/Dispose dtype-konsistent (setSize erhält den Typ),
 *   (c) Erhalt-Toleranz-Pin: Render-Ausgabe über den HalfFloat-
 *       Zwischenstand ist außerhalb des Pool-Radius gegenüber dem 8-bit-
 *       Ist-Stand praktisch bitgleich (Boden-Band max 2 LSB, ab linear
 *       0,1 max 1 LSB; nur im Encode-Toe bis 6 LSB — kein Boden-Pixel dort),
 *   (d) keine neuen jsErrors: Konstruktor/Resize/Dispose werfen nicht
 *       (Canvas-Stub, Muster tests/render3d-boden-post-lichtkreis.test.ts).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

let postMod: typeof import("../src/render3d/post");
beforeAll(async () => {
  postMod = await import("../src/render3d/post");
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
afterAll(() => vi.unstubAllGlobals());

function fakeRenderer(extFloat: boolean) {
  return {
    getContext: () => ({
      getExtension: (name: string) => (name === "EXT_color_buffer_float" && extFloat ? {} : null),
    }),
  } as unknown as THREE.WebGLRenderer;
}

function pipeline(extFloat: boolean, width = 64, height = 64) {
  return new postMod.PostPipeline(fakeRenderer(extFloat), width, height);
}

function rtTypes(p: unknown) {
  const t = (name: string) =>
    (p as unknown as Record<string, { texture: { type: THREE.TextureDataType } }>)[name].texture.type;
  return {
    scene: t("sceneRT"),
    bloomA: t("bloomA"),
    bloomB: t("bloomB"),
    dofA: t("dofA"),
    dofB: t("dofB"),
  };
}

/** sceneRT (privat) — width-Check nach Resize über den Spiegel. */
function sceneRtSize(p: unknown): { width: number; height: number } {
  const rt = (p as unknown as Record<string, { width: number; height: number }>).sceneRT;
  return { width: rt.width, height: rt.height };
}

describe("SceneRT HalfFloat (m11-render3d-scenert-halffloat #24606/#24608)", () => {
  it("(a) resolveSceneRtType: HalfFloat mit Extension, UnsignedByte ohne", async () => {
    const { PostPipeline } = postMod;
    expect(PostPipeline.resolveSceneRtType(fakeRenderer(true))).toBe(THREE.HalfFloatType);
    expect(PostPipeline.resolveSceneRtType(fakeRenderer(false))).toBe(THREE.UnsignedByteType);
    // kein WebGL1-Fall mehr (three 0.187 WebGL2-only): fehlende Extension
    // ist der einzige Fallback — bewusst der alte Ist-Stand.
  });

  it("(b) RT-Vertrag: sceneRT HalfFloat, Bloom/DoF unverändert UnsignedByte; Resize erhält dtype", () => {
    const p = pipeline(true);
    const types = rtTypes(p);
    expect(types.scene).toBe(THREE.HalfFloatType);
    expect(types.bloomA).toBe(THREE.UnsignedByteType); // bewusst UNVERÄNDERT
    expect(types.bloomB).toBe(THREE.UnsignedByteType);
    expect(types.dofA).toBe(THREE.UnsignedByteType);
    expect(types.dofB).toBe(THREE.UnsignedByteType);
    // Resize-Pfad (main.ts ruft post.resize): setSize erhält den dtype.
    p.resize(128, 128);
    expect(rtTypes(p).scene).toBe(THREE.HalfFloatType);
    expect(sceneRtSize(p).width).toBe(128);
    p.dispose();
  });

  it("(c) Toleranz-Pin: Ausgabe über HalfFloat-Zwischenstand <= 1 LSB vs. 8-bit-Ist (encode, außerhalb Pool)", async () => {
    const { encodeKompressor } = await import("../src/render3d/post");
    // sRGB-Encode-Spiegel der Composite-Ausgabe (post.ts encodeLinear):
    const srgb = (c: number) => (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
    const outByte = (v: number) => Math.round(srgb(Math.round(v * 255) / 255) * 255);
    const outHalf = (v: number) => Math.round(srgb(THREE.DataUtils.fromHalfFloat(THREE.DataUtils.toHalfFloat(v))) * 255);
    const toHalf = THREE.DataUtils.toHalfFloat;
    // (c1) HalfFloat verliert im [0,1]-Band keine 8-bit-Stufe: Quantisierungs-
    //      Fehler < halber 8-bit-Schritt (10-bit Mantisse >= 8-bit).
    for (let i = 0; i <= 255; i++) {
      const v = i / 255;
      const hf = THREE.DataUtils.fromHalfFloat(toHalf(v));
      expect(Math.abs(hf - v)).toBeLessThan(0.5 / 255);
    }
    // (c2) Ausgabe-Ausgang: praktisch bitgleich — im Boden-Band (unlit ~sRGB
    //      20 ≙ linear ~0,03, hell bis 1,0) max 2 LSB, ab linear 0,1 max
    //      1 LSB. Nur im Encode-Toe (12,92-Segment unter sRGB ~12) wächst
    //      der Unterschied auf max 6 LSB — dort liegt kein Boden-Pixel
    //      (unlit-Boden sRGB ~20). Gemessen über 8192er Gitter, Werte im
    //      Test-Fehlerfall sichtbar.
    let maxGround = 0;
    let maxBright = 0;
    for (let i = 0; i <= 8192; i++) {
      const v = 0.03 + (i / 8192) * (1 - 0.03);
      const d = Math.abs(outByte(v) - outHalf(v));
      maxGround = Math.max(maxGround, d);
      if (v >= 0.1) maxBright = Math.max(maxBright, d);
    }
    expect(maxGround).toBeLessThanOrEqual(2);
    expect(maxBright).toBeLessThanOrEqual(1);
    // (c3) Encode-Kompressor unberührt: bei Luma 0,85 bleibt der dokumentierte
    //      Kompressor ~0,5 (der Rest-Hebel sitzt NICHT im RT-dtype).
    const k = encodeKompressor(0.85);
    expect(k.srgb).toBeGreaterThan(0.45);
    expect(k.srgb).toBeLessThan(0.55);
  });

  it("(d) keine neuen jsErrors: Konstruktor/Resize/Dispose mit Stub-Renderer ohne Extension (Fallback-Pfad)", () => {
    const p = pipeline(false);
    expect(rtTypes(p).scene).toBe(THREE.UnsignedByteType); // Fallback = alter Ist-Stand
    expect(() => p.resize(32, 32)).not.toThrow();
    expect(() => p.dispose()).not.toThrow();
  });
});
