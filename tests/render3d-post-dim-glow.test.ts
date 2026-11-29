/**
 * Gepinnter Test der Lane m11-render3d-post-dim-glow (K3).
 *
 * Fix: Chroma-Floor dim-additiver Glows im Composite (Lift-to-Floor im
 * GLOW_CHROMA_BAND, nach dem Split-Toning) — schwache Glows dürfen in der
 * Post-Tonung nicht zur Neutralton-Grauachse konvergieren (FIX-Urteil der
 * Abnahme m11-render3d-weapon-fx-zielbild K4, „Kern-Messbefund").
 *
 * VORHER-Fixture (K1-Messung, Probe scripts/m11-render3d-post-dim-glow-probe.mjs,
 * JSON m11-post-dim-glow-probe-vorher.json in
 * ~/games/.evidence/m11-render3d-post-dim-glow/, Renderer Mesa Intel iGPU):
 * Kern-Chroma (Grauachse-Abstand, hellste 25 % des Diff-Beitrags, normiert)
 *   frost 0.0505 · eternal_winter 0.0588 · soul_beacon 0.0179 (DEFECT: unter Gate)
 *   Kontrolle ember 0.5886 · lantern 0.3713 · phoenix 0.3164
 * Gepinnt wird:
 *  - die K1-Vorher-Zahlen als Fixture gegen die fixierten Gates (dokumentiert
 *    den Defekt und die Grenze, die NACH K1 und VOR der Nachher-Messung
 *    fixiert wurden — Lane-Doku „Akzeptanzgrenzen"),
 *  - die Floor-Konstanten + das Lift-to-Floor-Profil des TS-Spiegels
 *    glowChromaFloor: luma-erhaltend, richtungserhaltend, selbstbegrenzend
 *    (Farbiges bitgleich, Grau exakt grau, Cap),
 *  - die Shader-Integration: Floor NACH dem Split-Toning, VOR der Körnung;
 *    alle fremden Pins (Glow-Tonung-Band, Split, Grade) bleiben unberührt —
 *    der gemergte Stand m11-render3d-glow-tonung ist Basis, nicht Rückbau.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  GLOW_CHROMA_BAND,
  GLOW_CHROMA_FLOOR_KMAX,
  GLOW_CHROMA_FLOOR_TARGET,
  GLOW_CHROMA_RESTORE,
  glowChromaFloor,
  glowChromaKnee,
  PostPipeline,
} from "../src/render3d/post";

/** K1-Vorher-Fixture (Kern-Chroma je Signatur, normiert — s. Header). */
const VORHER_CORE_CHROMA = {
  frost: 0.0505,
  eternal_winter: 0.0588,
  soul_beacon: 0.0179,
  ember: 0.5886,
  lantern: 0.3713,
  phoenix: 0.3164,
} as const;

/** K1-Vorher-Kern-RGB je Signatur (Diff, normiert). */
const VORHER_CORE_RGB = {
  frost: [0.306, 0.338, 0.356],
  eternal_winter: [0.3, 0.341, 0.359],
  soul_beacon: [0.325, 0.343, 0.331],
  ember: [0.67, 0.25, 0.081],
  lantern: [0.505, 0.362, 0.133],
  phoenix: [0.482, 0.353, 0.165],
} as const;

/** Grauachse-Gate der Lane (fixiert nach K1, Probe-Export CORE_CHROMA_GATE). */
const CORE_CHROMA_GATE = 0.03;
/** Plan-Chroma (normiert, weapon-fx-zielbild-Lane-Doku / Probe-JSON plans). */
const PLAN_CHROMA = { frost: 0.0357, eternal_winter: 0.0489, soul_beacon: 0.0279 } as const;

/** Fake-Renderer (Muster render3d-glow-tonung.test.ts). */
function makeFakeRenderer() {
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
  return { fake };
}

function luma(c: readonly [number, number, number] | number[]): number {
  return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
}
function chroma(c: readonly [number, number, number] | number[]): number {
  return Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
}

describe("render3d-post-dim-glow: K1-Vorher-Fixture gegen die fixierten Gates", () => {
  it("soul_beacon war AUF der Grauachse (Defekt-Beleg): Kern-Chroma < Gate", () => {
    expect(VORHER_CORE_CHROMA.soul_beacon).toBeLessThan(CORE_CHROMA_GATE);
  });
  it("frost/eternal_winter trugen ihre Farbe bereits (über Gate, ≤ 2× Plan)", () => {
    expect(VORHER_CORE_CHROMA.frost).toBeGreaterThanOrEqual(CORE_CHROMA_GATE);
    expect(VORHER_CORE_CHROMA.eternal_winter).toBeGreaterThanOrEqual(CORE_CHROMA_GATE);
    expect(VORHER_CORE_CHROMA.frost).toBeLessThanOrEqual(2 * PLAN_CHROMA.frost);
    expect(VORHER_CORE_CHROMA.eternal_winter).toBeLessThanOrEqual(2 * PLAN_CHROMA.eternal_winter);
  });
  it("Richtungen der schwachen Glows tragen die Element-Farbe (b/g > r, kühl)", () => {
    for (const id of ["frost", "eternal_winter", "soul_beacon"] as const) {
      const c = VORHER_CORE_RGB[id];
      expect(Math.min(c[1], c[2])).toBeGreaterThan(c[0]); // kühl: g oder b dominant
    }
  });
  it("starke Glows (Kontrolle) sind weit farbig — Floor darf sie nie berühren", () => {
    for (const id of ["ember", "lantern", "phoenix"] as const) {
      expect(VORHER_CORE_CHROMA[id]).toBeGreaterThan(0.3);
    }
  });
});

describe("render3d-post-dim-glow: Floor-Konstanten (aus K1 hergeleitet, kein Werteloop)", () => {
  it("Floor-Schwelle und Cap sind gepinnt; Basis glow-tonung unverändert", () => {
    expect(GLOW_CHROMA_FLOOR_TARGET).toBe(0.18); // korrigierende Iteration 1 (art-director FAIL 3.2 auf 0.10)
    expect(GLOW_CHROMA_FLOOR_KMAX).toBe(3.5); // Lift-Cap für rauschnahe Graupixel
    // Basis (m11-render3d-glow-tonung, ee7659d3) bleibt erhalten — kein Rückbau:
    expect(GLOW_CHROMA_RESTORE).toBe(0.45);
    expect(GLOW_CHROMA_BAND).toEqual({ lo: 0.42, peakLo: 0.5, peakHi: 0.55, hi: 0.72 });
  });
});

describe("render3d-post-dim-glow: TS-Spiegel glowChromaFloor (Lift-to-Floor)", () => {
  it("hebt ein dim-additives Kern-Pixel (soul_beacon-artig) AUF die Schwelle, nicht drüber", () => {
    // Endbild-Pixel im Kern: kühler Glow über Moor-Untergrund, Chroma 0.06 < 0.10
    const c: [number, number, number] = [0.52, 0.58, 0.568];
    const l = luma(c);
    const knee = glowChromaKnee(l);
    expect(knee).toBeGreaterThan(0.9); // Kern-Luma sitzt im Band
    const r = glowChromaFloor(c);
    expect(chroma(r)).toBeCloseTo(Math.min(GLOW_CHROMA_FLOOR_TARGET * knee, chroma(c) * GLOW_CHROMA_FLOOR_KMAX), 9);
    expect(chroma(r)).toBeGreaterThan(chroma(c)); // wirkt
  });

  it("ist luma-erhaltend (lumaMean-Band der Nacht-Szene unverändert)", () => {
    const samples: Array<[number, number, number]> = [
      [0.52, 0.58, 0.568], // soul_beacon-Kern (im Band, Chroma < Floor)
      [0.476, 0.538, 0.566], // frost-Kern-Region (Chroma ≈ 0.09)
      [0.69, 0.55, 0.32], // lantern-Kontrolle (weit über Floor)
      [0.5, 0.5, 0.5], // exakt grau im Band
      [0.3, 0.33, 0.36], // unteres Band / Falloff
      [0.28, 0.3, 0.32], // unter der Band-Kante (ember-Tiefe)
      [0.9, 0.92, 0.93], // Near-White über der Kante
    ];
    for (const c of samples) {
      const r = glowChromaFloor(c);
      expect(luma(r)).toBeCloseTo(luma(c), 9);
    }
  });

  it("lässt Farbiges bitgleich: starke Glows und Laternen-Pool", () => {
    const lanternCore: [number, number, number] = [0.69, 0.55, 0.32]; // Chroma 0.37
    expect(glowChromaFloor(lanternCore)).toEqual(lanternCore);
    const emberCore: [number, number, number] = [0.86, 0.43, 0.21]; // Chroma 0.65, Luma 0.545 im Band
    expect(glowChromaFloor(emberCore)).toEqual(emberCore);
    const pool: [number, number, number] = [0.85, 0.35, 0.03]; // Laternen-Pool ≈ Chroma 0.82
    expect(glowChromaFloor(pool)).toEqual(pool);
  });

  it("lässt near-white bitgleich (Band-Oberkante) und unter-Band-Pixel bitgleich", () => {
    const nearWhite: [number, number, number] = [0.9, 0.92, 0.93];
    expect(glowChromaFloor(nearWhite)).toEqual(nearWhite);
    const deep: [number, number, number] = [0.2, 0.22, 0.24];
    expect(glowChromaFloor(deep)).toEqual(deep);
  });

  it("neutralles Grau bleibt EXAKT grau (keine Richtung, kein künstlicher Stich)", () => {
    const gray: [number, number, number] = [0.5, 0.5, 0.5];
    expect(glowChromaFloor(gray)).toEqual(gray);
  });

  it("dreht die Richtung nicht (Vorzeichen der Kanaldifferenzen bleibt)", () => {
    const cool: [number, number, number] = [0.52, 0.58, 0.568];
    const r = glowChromaFloor(cool);
    expect(r[1]).toBeGreaterThan(r[0]); // g bleibt dominant (Cyan-Richtung)
    expect(r[1]).toBeGreaterThan(r[2]);
    expect(r[2]).toBeGreaterThan(r[0]); // b bleibt über r
    const warm: [number, number, number] = [0.56, 0.52, 0.42];
    const w = glowChromaFloor(warm);
    expect(w[0]).toBeGreaterThan(w[2]); // bleibt warm
  });

  it("Cap begrenzt den Lift (rauschnahe Graupixel werden nie übergesteigert)", () => {
    const noisy: [number, number, number] = [0.495, 0.5, 0.505]; // Chroma 0.01
    const r = glowChromaFloor(noisy);
    expect(chroma(r) / chroma(noisy)).toBeLessThanOrEqual(GLOW_CHROMA_FLOOR_KMAX + 1e-9);
  });
});

describe("render3d-post-dim-glow: Shader-Integration", () => {
  function fragOf(post: PostPipeline): string {
    return (post as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } })
      .compositeQuad.mesh.material.fragmentShader as string;
  }

  it("Floor sitzt NACH dem Split-Toning und VOR der Körnung", () => {
    const { fake } = makeFakeRenderer();
    const post = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    const frag = fragOf(post);
    const splitAt = frag.indexOf("color *= mix(vec3(1.0), uSplitWarm, stWarmK)");
    const floorAt = frag.indexOf("color = vec3(flLuma) + (color - vec3(flLuma)) * max(flK, 1.0)");
    const grainAt = frag.indexOf("color += g * (1.0 - luma)");
    expect(splitAt).toBeGreaterThan(-1);
    expect(floorAt).toBeGreaterThan(splitAt);
    expect(grainAt).toBeGreaterThan(floorAt);
    post.dispose();
  });

  it("Floor-Konstanten im Shader entsprechen den TS-Konstanten; Band geteilt", () => {
    const { fake } = makeFakeRenderer();
    const post = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    const frag = fragOf(post);
    expect(frag).toContain("min(0.18 * flKnee / max(flChroma, 0.0001), 3.5)");
    expect(frag).toContain("smoothstep(0.42, 0.50, flLuma)");
    expect(frag).toContain("1.0 - smoothstep(0.55, 0.72, flLuma)");
    post.dispose();
  });

  it("fremde Pins unberührt: glow-tonung-Band, Split-Toning, Grade, Exposure-Gate", () => {
    const { fake } = makeFakeRenderer();
    const post = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    const frag = fragOf(post);
    // Band-Knee der glow-tonung-Lane (Basis, nicht Rückbau):
    expect(frag).toContain("smoothstep(0.42, 0.50, gcLuma)");
    expect(frag).toContain("(1.0 + 0.45 * gcKnee)");
    // Split/Grade/Exposure-Kette:
    expect(frag).toContain("color *= mix(vec3(1.0), uSplitShadow, stShadowK)");
    expect(frag).toContain("uGrade + vec3(0.5)");
    expect(frag).toContain("smoothstep(0.28, 0.33,");
    post.dispose();
  });
});
