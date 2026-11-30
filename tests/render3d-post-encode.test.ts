/**
 * tests/render3d-post-encode.test.ts — Lane m11-render3d-post-encode-poolstruktur.
 *
 * Pins auf die zwei Hebel dieser Lane (Belege
 * ~/games/.evidence/m11-render3d-post-encode-poolstruktur/, Doku
 * docs/lanes/m11-render3d-post-encode-poolstruktur.md):
 *
 *   K2 Encode-Vertrag: Hybrid-Encode — echte sRGB-Piecewise (IEC 61966-2-1)
 *   für helle Linearwerte ab ENCODE_SRGB_LO, Einfach-Encode pow 1/2.2
 *   darunter (Dunkelwerte/unlit bytegleich, kuehl-Falsifikation a2 respektiert:
 *   GLOBAL sRGB bricht crushBShare 15,8 → 55,3 %). Kompressor-Tabelle als
 *   Messband-Pin (Befund: sRGB bei heller Luma minimal kompressiver — Hebel
 *   varianzneutral, Beleg A/B inside-HP 6,45 → 6,45).
 *
 *   K3 Maske-Grenzen: Bloom-Pool-Maske — 1 im Pool-Kern, C0-Fade, exakt 0
 *   außerhalb BLOOM_POOL_R_OUT (bitgleich), Radius an den frozen Anker 85 px
 *   (≈ LANTERN_GROUND_RADIUS_M 2,45 m game-cam) gekoppelt, Schalter
 *   ?bloommask=0 / setBloomPoolMaskEnabled().
 *
 *   Erhalt-Pins: Grade-Knee-Konstanten (boden-post-Lane), Glow-Chroma-Band/
 *   Floor (glow-tonung / post-dim-glow), Split-Tints (post-zielbild),
 *   Exposure-Gate (night-exposure), Bright-Pass-Threshold, Körnung kanal-gleich.
 *
 * Canvas-Stub statt DOM (Muster tests/render3d-post-kuehl-bodenlicht.test.ts).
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
afterAll(() => vi.unstubAllGlobals());

async function newPipeline(): Promise<{ post: import("../src/render3d/post").PostPipeline; frag: string }> {
  const { PostPipeline } = await import("../src/render3d/post");
  const fake = { setRenderTarget() {}, clear() {}, render() {} };
  const post = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
  const frag = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } })
    .compositeQuad.mesh.material.fragmentShader as string;
  return { post, frag };
}

describe("K2: Hybrid-Encode-Vertrag (echtes sRGB für helle Linearwerte)", () => {
  it("encodeChannel: pow unter ENCODE_SRGB_LO (bitgleich), sRGB-Piecewise darüber", async () => {
    const post = await import("../src/render3d/post");
    expect(post.ENCODE_SRGB_LO).toBe(0.5);
    // Unter der Schwelle: exakt der Einfach-Encode (unlit/dunkle Werte bytegleich):
    for (const x of [0, 0.001, 0.01, 0.1, 0.25, 0.4999]) {
      expect(post.encodeChannel(x)).toBeCloseTo(Math.pow(Math.max(x, 0), 1 / 2.2), 12);
    }
    // Über der Schwelle: exakt die sRGB-Piecewise (IEC 61966-2-1):
    const srgb = (y: number) => (y < 0.0031308 ? y * 12.92 : 1.055 * Math.pow(y, 1 / 2.4) - 0.055);
    for (const x of [0.5, 0.6, 0.85, 1.0, 1.15]) {
      expect(post.encodeChannel(x)).toBeCloseTo(srgb(Math.max(x, 0)), 12);
    }
  });

  it("encodeKompressor: Messband-Pins der Kompressor-Tabelle (Probe-JSON encodeKompressor)", async () => {
    const post = await import("../src/render3d/post");
    // Dokumentierter Kompressor des Einfach-Encodes bei Luma 0,85 ≈ 0,5:
    expect(post.encodeKompressor(0.85).pow).toBeGreaterThan(0.48);
    expect(post.encodeKompressor(0.85).pow).toBeLessThan(0.52);
    // Befund: sRGB-Piecewise bei heller Luma MINIMAL kompressiver (Hebel falsifiziert):
    expect(post.encodeKompressor(0.85).srgb).toBeLessThan(post.encodeKompressor(0.85).pow);
    // Dunkelwerte: sRGB-Toe hebt ab (1,687 vs 1,598 bei 0,1) — deshalb HYBRID:
    expect(post.encodeKompressor(0.1).srgb).toBeGreaterThan(post.encodeKompressor(0.1).pow);
  });

  it("Shader: Hybrid-Encode sitzt im Composite (pow-Zweig + sRGB-Zweig + Schwelle), Vorher-Override ?encode=pow entfernt ihn", async () => {
    const { frag } = await newPipeline();
    expect(frag).toContain("powEnc = pow(enc, vec3(1.0 / 2.2))");
    expect(frag).toContain("12.92");
    expect(frag).toContain("0.055");
    expect(frag).toContain("mix(powEnc, srgbEnc");
    // Encode sitzt VOR dem Glow-Chroma-Knee (Reihenfolge-Erhalt):
    const encodeAt = frag.indexOf("mix(powEnc, srgbEnc");
    const kneeAt = frag.indexOf("smoothstep(0.42, 0.50, gcLuma)");
    expect(encodeAt).toBeGreaterThan(-1);
    expect(kneeAt).toBeGreaterThan(encodeAt);
  });
});

describe("K3: Bloom-Pool-Maske (Grenzen + Kopplung + Schalter)", () => {
  it("bloomPoolMask: 1 im Kern, exakt 0 außerhalb R_OUT (bitgleich), C0-stetig, monotone", async () => {
    const post = await import("../src/render3d/post");
    expect(post.bloomPoolMask(0)).toBe(1); // Pool-Kern: voller Effekt
    expect(post.bloomPoolMask(post.BLOOM_POOL_R_IN)).toBe(1);
    expect(post.bloomPoolMask(post.BLOOM_POOL_R_OUT)).toBe(0); // bitgleich außerhalb
    expect(post.bloomPoolMask(post.BLOOM_POOL_R_OUT + 0.01)).toBe(0);
    expect(post.bloomPoolMask(10)).toBe(0); // Fernbereich: exakt 0
    // C0 an beiden Faderändern (linker Wert = rechter Wert):
    expect(post.bloomPoolMask(post.BLOOM_POOL_R_IN - 1e-9)).toBeCloseTo(post.bloomPoolMask(post.BLOOM_POOL_R_IN + 1e-9), 6);
    expect(post.bloomPoolMask(post.BLOOM_POOL_R_OUT - 1e-9)).toBeCloseTo(post.bloomPoolMask(post.BLOOM_POOL_R_OUT + 1e-9), 6);
    // monoton fallend im Fade-Band:
    const mid = (post.BLOOM_POOL_R_IN + post.BLOOM_POOL_R_OUT) / 2;
    expect(post.bloomPoolMask(mid)).toBeGreaterThan(0);
    expect(post.bloomPoolMask(mid)).toBeLessThan(1);
    // Schalter aus → exakt 0 (bitgleich überall):
    expect(post.bloomPoolMask(0, false)).toBe(0);
  });

  it("Radius an den Bodenlicht-Pool gekoppelt (frozen Anker 85 px ≈ LANTERN_GROUND_RADIUS_M)", async () => {
    const post = await import("../src/render3d/post");
    expect(post.BLOOM_POOL_R).toBeCloseTo(85 / 720, 12);
    expect(post.BLOOM_POOL_KEEP).toBe(0.4);
    expect(post.BLOOM_POOL_R_IN).toBeCloseTo(post.BLOOM_POOL_R * 0.75, 12);
    expect(post.BLOOM_POOL_R_OUT).toBeCloseTo(post.BLOOM_POOL_R * 1.15, 12);
  });

  it("Uniforms verdrahtet (uPoolCenter/uBloomPoolKeep/uBloomMaskOn) + Schalter setBloomPoolMaskEnabled", async () => {
    const { post } = await newPipeline();
    const u = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } })
      .compositeQuad.mesh.material.uniforms;
    expect((u.uPoolCenter.value as THREE.Vector2).x).toBe(0.5);
    expect((u.uPoolCenter.value as THREE.Vector2).y).toBe(0.5);
    expect(u.uBloomPoolKeep.value).toBe(0.4);
    expect(u.uBloomMaskOn.value).toBe(1.0); // Default an
    post.setBloomPoolMaskEnabled(false);
    expect(u.uBloomMaskOn.value).toBe(0.0);
    post.setBloomPoolMaskEnabled(true);
    expect(u.uBloomMaskOn.value).toBe(1.0);
    post.dispose();
  });

  it("Maske greift NUR auf den Bloom-Term (Szene/DoF-Terme unberührt)", async () => {
    const { frag } = await newPipeline();
    // bloomAdd wird getrennt gehalten und maskiert, bevor es addiert wird:
    expect(frag).toContain("vec3 bloomAdd = texture2D(tBloom, vUv).rgb * uBloom;");
    expect(frag).toContain("bloomAdd *= mix(vec3(1.0), vec3(uBloomPoolKeep), poolMask);");
    expect(frag).toContain("color += bloomAdd;");
    // Die Szene-Mischung (DoF) bleibt eine eigene Zeile OHNE Maske:
    expect(frag).toContain("vec3 color = mix(scene, dof, band * uDof);");
  });
});

describe("Erhalt-Pins (Gates fremder Lanes, unverschoben)", () => {
  it("Grade-Knee-Konstanten + Grade-Contrast (boden-post-Lane / post-grade-Lane)", async () => {
    const post = await import("../src/render3d/post");
    expect(post.GRADE_KNEE_HI).toBe(0.95);
    expect(post.GRADE_KNEE_LO).toBe(0.06);
    expect(post.GRADE_XMIN).toBeCloseTo(-0.125, 12);
    expect(post.GRADE_XMAX).toBeCloseTo(1.125, 12);
    // Knee-Spiegel: monotone, C0, Cap 1.0 (Schulter) / 0.06-Toe:
    expect(post.gradeKnee(0.5)).toBe(0.5);
    expect(post.gradeKnee(1.125)).toBeCloseTo(1.0, 12);
    expect(post.gradeKnee(0.95)).toBeCloseTo(0.95, 12);
    expect(post.gradeKnee(-0.125)).toBeGreaterThanOrEqual(0);
    expect(post.gradeKnee(-0.125)).toBeLessThanOrEqual(0.06);
  });

  it("Glow-Chroma-Band/Floor + Split-Tints + Exposure-Gate (glow-tonung / post-dim-glow / post-zielbild / night-exposure)", async () => {
    const post = await import("../src/render3d/post");
    expect(post.GLOW_CHROMA_BAND).toEqual({ lo: 0.42, peakLo: 0.5, peakHi: 0.55, hi: 0.72 });
    expect(post.GLOW_CHROMA_RESTORE).toBe(0.45);
    expect(post.GLOW_CHROMA_FLOOR_TARGET).toBe(0.18);
    expect(post.GLOW_CHROMA_FLOOR_KMAX).toBe(3.5);
    // Split-Tints luminanz-neutral (pinnt auch render3d-post-zielbild):
    const luma = (c: [number, number, number]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    expect(luma(post.SPLIT_SHADOW_TINT)).toBeCloseTo(1, 10);
    expect(luma(post.SPLIT_WARM_TINT)).toBeCloseTo(1, 10);
  });

  it("Composite-Defaults unberührt (uBloom 0.9, Bright-Threshold 0.72, Körnung kanal-gleich)", async () => {
    const { post, frag } = await newPipeline();
    const u = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } })
      .compositeQuad.mesh.material.uniforms;
    expect(u.uBloom.value).toBe(0.9);
    // Bright-Pass-Threshold (Uniform-Erhalt):
    const bu = (post as unknown as { brightQuad: { mesh: { material: THREE.ShaderMaterial } } })
      .brightQuad.mesh.material.uniforms;
    expect(bu.uThreshold.value).toBe(0.72);
    // Körnung bleibt kanal-gleich (Skalar, kuehl-Pin b1):
    expect(frag).toContain("color += g * (1.0 - luma);");
    post.dispose();
  });
});
