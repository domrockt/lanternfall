/**
 * tests/render3d-post-frost-ew.test.ts — Lane m11-render3d-post-frost-ew-lesbarkeit.
 *
 * Pinnt den Kuehl-Lese-Floor (K2 dieser Lane): zweiter Lift-to-Floor im Band
 * 0.28–0.68 mit Kuehl-Gate (b > r) — die kuehlen Signaturen (frost/ew) sitzen
 * nach den spaeteren Merges UNTER dem gepinnten GLOW_CHROMA_BAND (0.42–0.72)
 * und wurden von dessen Floor nicht mehr erreicht (K1-Vorher-Befund).
 * REGELN: keine gepinnten Gates der Vorgaenger angefasst (GLOW_CHROMA_BAND,
 * GLOW_CHROMA_FLOOR_* bleiben bytegleich gepinnt in ihren eigenen Tests).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  KUEHL_LESE_FLOOR_TARGET,
  KUEHL_LESE_BAND,
  kuehlLeseFloor,
  PostPipeline,
} from "../src/render3d/post";

const luma = (c: [number, number, number]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const chroma = (c: [number, number, number]) => Math.max(...c) - Math.min(...c);

describe("Kuehl-Lese-Floor Konstanten (K2 m11-render3d-post-frost-ew-lesbarkeit)", () => {
  it("Zielwert aus dem festen Gitter-Sweep {0.16,0.20,0.24}, Pick-Regel dokumentiert", () => {
    expect(KUEHL_LESE_FLOOR_TARGET).toBe(0.16); // kleinster Gwert: frost/ew >= 0.18, soul = Ist, Near-White 0 %
  });

  it("Band 0.28–0.68: untere Kante haelt das tiefe Schatten-Band aussen, obere haelt Near-White aussen", () => {
    expect(KUEHL_LESE_BAND.lo).toBe(0.28); // Moor-Luma-Korridor 50–75/255 ≈ 0.20–0.29 bleibt aussen
    expect(KUEHL_LESE_BAND.peakLo).toBe(0.36); // kuehle Kerne am Floor-Stellen ≈ 0.41 (K1-Rückrechnung)
    expect(KUEHL_LESE_BAND.peakHi).toBe(0.52);
    expect(KUEHL_LESE_BAND.hi).toBe(0.68); // Near-White/Highlights (Luma ≥ ~0.65) unberührt
  });
});

describe("kuehlLeseFloor (TS-Spiegel des Shader-Terms, AD-Fix Iteration 2)", () => {
  it("grau-gruenliche Flaeche im Band wird Richtung Mond-Cyan gehoben (ew-Scherben-Fix)", () => {
    // ew-Scherbenflaeche nach Post (AD Runde 1): chroma ~0.06, grau-gruenlich (r ≈ b)
    const c: [number, number, number] = [0.40, 0.44, 0.41];
    const r = kuehlLeseFloor(c);
    expect(chroma(r)).toBeGreaterThan(chroma(c)); // gehoben Richtung Schwelle
    expect(r[2]).toBeGreaterThan(r[0]); // Richtung kuehl (b > r nach dem Lift)
    expect(luma(r)).toBeCloseTo(luma(c), 3); // luma-erhaltend (kühle Richtung dot(Rec.601) ≈ −0.0003)
  });

  it("kuehles Dim-Pixel bleibt gehoben und luma-erhaltend", () => {
    const c: [number, number, number] = [0.38, 0.42, 0.46]; // Luma ≈ 0.41 (Knee = 1), Chroma 0.08
    const r = kuehlLeseFloor(c);
    expect(chroma(r)).toBeGreaterThan(chroma(c));
    expect(chroma(r)).toBeLessThanOrEqual(KUEHL_LESE_FLOOR_TARGET + 1e-9); // selbstbegrenzt an der Schwelle
    expect(luma(r)).toBeCloseTo(luma(c), 3);
    expect(r[2]).toBeGreaterThan(r[0]);
  });

  it("selbstbegrenzend: alles Farbigere als die Schwelle bleibt bitgleich", () => {
    const c: [number, number, number] = [0.2, 0.5, 0.65]; // Chroma 0.45 > 0.16
    expect(kuehlLeseFloor(c)).toEqual(c);
  });

  it("exaktes Grau und rauschnahe Neutrale bleiben grau (keine Richtung, kein Stich)", () => {
    expect(kuehlLeseFloor([0.35, 0.35, 0.35])).toEqual([0.35, 0.35, 0.35]);
    const nearGrey: [number, number, number] = [0.346, 0.351, 0.356]; // Chroma 0.01 < 0.02
    expect(kuehlLeseFloor(nearGrey)).toEqual(nearGrey);
  });

  it("warme Pixel (r > b) bleiben bitgleich — ember/Laternen-Pool/litWarm unberührt", () => {
    const emberDim: [number, number, number] = [0.42, 0.30, 0.24]; // warm, im Band, Chroma < Floor
    expect(kuehlLeseFloor(emberDim)).toEqual(emberDim);
    const lanternPool: [number, number, number] = [0.9, 0.62, 0.30]; // warmer Pool, Chroma 0.6
    expect(kuehlLeseFloor(lanternPool)).toEqual(lanternPool);
  });

  it("Ausserhalb des Bands (tiefes Schatten-Band / Near-White) bleibt bitgleich", () => {
    const shadow: [number, number, number] = [0.16, 0.20, 0.26]; // Luma ≈ 0.20 < lo
    expect(kuehlLeseFloor(shadow)).toEqual(shadow);
    const nearWhite: [number, number, number] = [0.95, 0.93, 0.98]; // Luma > hi
    expect(kuehlLeseFloor(nearWhite)).toEqual(nearWhite);
  });
});

describe("Shader-Pfad (Composite-Frag, echte Pipeline mit Fake-Renderer)", () => {
  function makeFakeRenderer() {
    const fake = {
      setRenderTarget: () => {},
      clear: () => {},
      render: () => {},
      getSize: (v: { set: (w: number, h: number) => void }) => v.set(64, 48),
      setPixelRatio: () => {},
      setSize: () => {},
      shadowMap: {},
      info: { reset: () => {}, autoReset: true },
      getContext: () => null,
      dispose: () => {},
    };
    return fake;
  }
  function compositeFrag(): string {
    const post = new PostPipeline(makeFakeRenderer() as unknown as THREE.WebGLRenderer, 64, 48);
    const frag = (post as unknown as { compositeQuad: { mesh: { material: { fragmentShader: string } } } })
      .compositeQuad.mesh.material.fragmentShader;
    post.dispose();
    return frag;
  }

  it("Kuehl-Lese-Floor steht NACH dem bestehenden Chroma-Floor und VOR der Körnung", () => {
    const frag = compositeFrag();
    const floorAt = frag.indexOf("color = vec3(flLuma) + (color - vec3(flLuma)) * max(flK, 1.0)");
    const klAt = frag.indexOf("color = vec3(klLuma) + mix(klOwn,");
    const grainAt = frag.indexOf("color += g * (1.0 - luma)");
    expect(klAt).toBeGreaterThan(floorAt);
    expect(grainAt).toBeGreaterThan(klAt);
  });

  it("Band-Werte, Warm-Gate und Richtungsneigung im GLSL (Zielwert 0.16, Override ?kuehlfloor)", () => {
    const frag = compositeFrag();
    expect(frag).toContain("smoothstep(0.28, 0.36, klLuma)");
    expect(frag).toContain("1.0 - smoothstep(0.52, 0.68, klLuma)");
    expect(frag).toContain("1.0 - smoothstep(0.0, 0.06, color.r - color.b)");
    expect(frag).toContain("smoothstep(0.02, 0.06, klChroma)");
    expect(frag).toContain("clamp(1.0 - klChroma / 0.1600, 0.0, 1.0)");
    expect(frag).toContain("mix(klOwn, vec3(-0.430, 0.135, 0.430) * 0.1600, klKnee * klCool * klGrey * klNeed)");
  });

  it("Vorgaenger-Pins unberuehrt (GLOW_CHROMA_BAND/Floor stehen unverändert im Shader)", () => {
    const frag = compositeFrag();
    expect(frag).toContain("min(0.18 * flKnee / max(flChroma, 0.0001), 3.5)");
    expect(frag).toContain("smoothstep(0.42, 0.50, flLuma)");
    expect(frag).toContain("smoothstep(0.42, 0.50, gcLuma)");
  });
});
