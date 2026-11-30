/**
 * Gepinnter Test der Lane m11-render3d-glow-tonung (K2).
 *
 * Fix: Chroma-Erhalt dim-additiver Glows im Composite (Band-Knee um die
 * Kern-Luma der schwachen Signaturen) — gleicht die Neutralton-Kompression
 * aus, die der Einfach-Encode + Grade + Split-Toning an dim-additiven
 * Beiträgen verursachen (Isolations-Beleg: Probe
 * scripts/m11-glow-tonung-probe.mjs, JSON glow-tonung-probe-vorher.json in
 * ~/games/.evidence/m11-render3d-glow-tonung/ — Kern-Chroma ohne Encode
 * 3–5× höher: frost 0.141 vs 0.031 Ist).
 *
 * Gepinnt wird:
 *  - die Konstanten (Stärke + Band-Kanten) und das Knee-Profil — die Kanten
 *    sind aus den gemessenen Kern-Pixel-Lumas hergeleitet (frost 0.451,
 *    eternal_winter 0.503, soul_beacon 0.614, ember 0.399/p90 0.426,
 *    phoenix 0.634) und schützen ember (starker, dunkler Glow-Kontrolle)
 *    sowie Highlights/Near-White,
 *  - Luma-Erhalt (lumaMean(game) ≤ 110-Tor bleibt unberührt) und
 *    Richtungserhalt (keine Hue-Drehung),
 *  - die Shader-Integration: Einfügung NACH dem Einfach-Encode, VOR dem
 *    Nacht-Grade; alle fremden Pins (Split-Toning, Exposure-Kette) bleiben.
 *
 * Akzeptanz der Lane (Zahlen: Probe-JSON vor/nach): chromaAbstandPlan =
 * |Kern-Chroma − Plan-Chroma(norm)| ≤ 0.05 und dirDistPlan ≤ 0.05 je
 * frost/eternal_winter/soul_beacon; Vorher: 0.0051/0.0232/0.0113.
 */
import { describe, expect, it } from "vitest";
import {
  GLOW_CHROMA_BAND,
  GLOW_CHROMA_RESTORE,
  glowChromaKnee,
  glowChromaRestore,
  PostPipeline,
  SPLIT_SHADOW_TINT,
  SPLIT_WARM_TINT,
} from "../src/render3d/post";
import * as THREE from "three";

/** Fake-Renderer (Muster render3d-night-exposure.test.ts). */
function makeFakeRenderer() {
  const renderTarget = { setSize: () => {}, dispose: () => {} };
  const fake = {
    setRenderTarget: () => {},
    clear: () => {},
    render: () => {},
    getSize: (v: THREE.Vector2) => v.set(64, 48),
    setPixelRatio: () => {},
    setSize: () => {},
    shadowMap: {},
    info: { reset: () => {}, autoReset: true },
    getContext: () => null,
    dispose: () => {},
  };
  return { fake, renderTarget };
}

function luma(c: [number, number, number]): number {
  return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
}

describe("render3d-glow-tonung: Konstanten (aus dem Vorher-JSON hergeleitet, kein Werteloop)", () => {
  it("Stärke und Band-Kanten sind gepinnt", () => {
    expect(GLOW_CHROMA_RESTORE).toBe(0.45);
    expect(GLOW_CHROMA_BAND.lo).toBe(0.42); // ember-Kern 0.399 / p90 0.426 geschützt
    expect(GLOW_CHROMA_BAND.peakLo).toBe(0.5);
    expect(GLOW_CHROMA_BAND.peakHi).toBe(0.55);
    expect(GLOW_CHROMA_BAND.hi).toBe(0.72); // Highlights/Near-White-Cap unberührt
  });
});

describe("render3d-glow-tonung: Band-Knee-Profil", () => {
  it("schützt den starken dunklen Glow ember (Kern-Luma 0.399, p90 0.426)", () => {
    expect(glowChromaKnee(0.399)).toBe(0);
    expect(glowChromaKnee(0.426)).toBeLessThan(0.03);
  });
  it("deckt die Kern-Lumas der schwachen Signaturen ab", () => {
    expect(glowChromaKnee(0.451)).toBeCloseTo(0.334, 3); // frost
    expect(glowChromaKnee(0.503)).toBeCloseTo(1.0, 3); // eternal_winter (Peak)
    expect(glowChromaKnee(0.614)).toBeCloseTo(0.682, 3); // soul_beacon (Ausklang)
  });
  it("lässt phoenix (0.634) ausklingen und Highlights (≥0.72) unberührt", () => {
    expect(glowChromaKnee(0.634)).toBeCloseTo(0.509, 3);
    expect(glowChromaKnee(0.72)).toBe(0);
    expect(glowChromaKnee(0.9)).toBe(0);
  });
});

describe("render3d-glow-tonung: TS-Spiegel glowChromaRestore", () => {
  it("ist luma-erhaltend (lumaMean-Tor unberührt)", () => {
    const samples: Array<[number, number, number]> = [
      [0.42, 0.47, 0.5], // Kern-Band (dim blauer Glow auf Moor)
      [0.3, 0.36, 0.42], // kühl, unteres Band
      [0.5, 0.44, 0.3], // warm im Band
      [0.2, 0.22, 0.24], // tiefer Schatten (unter Kante)
      [0.9, 0.85, 0.8], // Highlight (über Kante)
    ];
    for (const c of samples) {
      const r = glowChromaRestore(c);
      expect(luma(r)).toBeCloseTo(luma(c), 9);
    }
  });

  it("hebt das Chroma im Band um exakt (1 + Stärke·Knee), außerhalb nicht", () => {
    const inBand: [number, number, number] = [0.42, 0.47, 0.5];
    const r = glowChromaRestore(inBand);
    const chromaBefore = Math.max(...inBand) - Math.min(...inBand);
    const chromaAfter = Math.max(...r) - Math.min(...r);
    const k = 1 + GLOW_CHROMA_RESTORE * glowChromaKnee(luma(inBand));
    expect(chromaAfter / chromaBefore).toBeCloseTo(k, 9);
    expect(k).toBeGreaterThan(1.1); // wirkt spürbar im Band

    const below: [number, number, number] = [0.2, 0.22, 0.24];
    expect(glowChromaRestore(below)).toEqual(below); // ember/tiefer Schatten: bitgleich
    const above: [number, number, number] = [0.9, 0.85, 0.8];
    expect(glowChromaRestore(above)).toEqual(above); // Near-White: bitgleich
  });

  it("dreht die Richtung nicht (Vorzeichen der Kanaldifferenzen bleibt)", () => {
    const cool: [number, number, number] = [0.38, 0.44, 0.5];
    const r = glowChromaRestore(cool);
    expect(r[2]).toBeGreaterThan(r[0]); // bleibt kühl (b > r)
    const warm: [number, number, number] = [0.55, 0.44, 0.3];
    const w = glowChromaRestore(warm);
    expect(w[0]).toBeGreaterThan(w[2]); // bleibt warm (r > b)
  });
});

describe("render3d-glow-tonung: Shader-Integration", () => {
  it("Band-Knee sitzt NACH dem Einfach-Encode und VOR dem Nacht-Grade", async () => {
    const { fake } = makeFakeRenderer();
    const post = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    const frag = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } })
      .compositeQuad.mesh.material.fragmentShader as string;
    // K2 m11-render3d-post-encode-poolstruktur: Encode ist jetzt der Hybrid-
    // (srgbPiecewise ab 0,5 Linear / pow darunter) — die Reihenfolge Encode →
    // Glow-Knee → Restore → Grade ist unverändert, nur der Literale hat sich
    // geändert (Beleg: docs/lanes/m11-render3d-post-encode-poolstruktur.md K2).
    const encodeAt = frag.indexOf("srgbEnc = mix(enc * 12.92");
    const kneeAt = frag.indexOf("smoothstep(0.42, 0.50, gcLuma)");
    const restoreAt = frag.indexOf("color = vec3(gcLuma) + (color - vec3(gcLuma))");
    const gradeAt = frag.indexOf("uGrade + vec3(0.5)");
    expect(encodeAt).toBeGreaterThan(-1);
    expect(kneeAt).toBeGreaterThan(encodeAt);
    expect(restoreAt).toBeGreaterThan(kneeAt);
    expect(gradeAt).toBeGreaterThan(restoreAt);
    post.dispose();
  });

  it("Band-Kanten im Shader entsprechen den TS-Konstanten", async () => {
    const { fake } = makeFakeRenderer();
    const post = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    const frag = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } })
      .compositeQuad.mesh.material.fragmentShader as string;
    expect(frag).toContain("smoothstep(0.42, 0.50, gcLuma)");
    expect(frag).toContain("1.0 - smoothstep(0.55, 0.72, gcLuma)");
    expect(frag).toContain("(1.0 + 0.45 * gcKnee)");
    post.dispose();
  });

  it("fremde Pins unberührt: Split-Toning-Tints und Grade-Stärke", async () => {
    const { fake } = makeFakeRenderer();
    const post = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    const frag = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } })
      .compositeQuad.mesh.material.fragmentShader as string;
    expect(frag).toContain("color *= mix(vec3(1.0), uSplitShadow, stShadowK)");
    expect(frag).toContain("color *= mix(vec3(1.0), uSplitWarm, stWarmK)");
    const u = (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } })
      .compositeQuad.mesh.material.uniforms;
    expect(u.uGrade.value).toBe(1.25);
    expect(SPLIT_SHADOW_TINT[2]).toBeGreaterThan(SPLIT_SHADOW_TINT[0]);
    expect(SPLIT_WARM_TINT[0]).toBeGreaterThan(SPLIT_WARM_TINT[2]);
    post.dispose();
  });
});
