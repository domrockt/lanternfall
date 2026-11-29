/**
 * tests/render3d-nah-fog.test.ts — Lane m11-render3d-nah-fog (K3).
 *
 * Semantische Pins auf die Nah-Nacht-Fog-Kurve (src/render3d/worldfield.ts,
 * Bedarf Argus-Lagebericht 2026-11-29 06:34Z „Nahbereich wirkt tags"):
 *  - NIGHT_FOG_TONE ist exakt PAL 4 nightSlate — keine neuen Fremdfarben,
 *  - Nah-Gewicht: 0 am Objektiv, Band über dem game-Sichtfeld (14 m), exakt 0
 *    ab NEAR_FOG_FAR_M und damit auch fern (overview > 100 m) → Fern-Pfad
 *    (Distanz-Kurve dist/200) unangetastet, fern nicht dunkler,
 *  - NIGHT_FOG_TONE ist dunkler als der Fern-Fog (PAL 6 fogBlue) — Nacht-Ton,
 *  - Uniform-Verdrahtung Terrain + Wasser trägt dieselben Werte,
 *  - GLSL-Spiegel: Shader-Quellen enthalten dieselben Konstanten wie der
 *    TS-Spiegel (Drift-Schutz), Distanz-Kurve dist/200 bleibt unverändert.
 * Kein Pixel-Snapshot, kein WebGL (Canvas-Stub wie im moor-palette-Test).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PAL, C } from "../src/palette";
import {
  NEAR_FOG_FAR_M,
  NEAR_FOG_MAX,
  NEAR_FOG_PEAK_M,
  NIGHT_FOG_TONE,
  WorldField,
  luma709,
  nearFogWeight,
} from "../src/render3d/worldfield";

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

/** PAL-Index → sRGB-Tripel [0,1] (wie palF in worldfield.ts). */
function palF(i: number): [number, number, number] {
  return [((PAL[i] >> 16) & 255) / 255, ((PAL[i] >> 8) & 255) / 255, (PAL[i] & 255) / 255];
}

const FERN_FOG = palF(C.fogBlue); // PAL 6 — bestehender Distanz-Fog
const OVERVIEW_DIST_M = 100; // overview-Kamera ist > 100 m entfernt

describe("Nah-Nacht-Fog-Kurve (m11-render3d-nah-fog #18233/#18234)", () => {
  it("NIGHT_FOG_TONE ist exakt PAL 4 nightSlate — keine neuen Fremdfarben", () => {
    expect(NIGHT_FOG_TONE).toEqual(palF(C.nightSlate));
  });

  it("Nacht-Ton: NIGHT_FOG_TONE ist dunkler als der Fern-Fog (PAL 6 fogBlue)", () => {
    expect(luma709(NIGHT_FOG_TONE)).toBeLessThan(luma709(FERN_FOG));
  });

  it("Nah-Gewicht: 0 am Objektiv, volles Band im game-Sichtfeld (14 m)", () => {
    expect(nearFogWeight(0)).toBe(0);
    expect(nearFogWeight(14)).toBeGreaterThan(0.25); // game-Kamera, deutliche Dichte
    expect(nearFogWeight(14)).toBeLessThanOrEqual(NEAR_FOG_MAX);
    expect(nearFogWeight(7.5)).toBeGreaterThan(0.2); // closeup
  });

  it("Fern-Pfad unangetastet: Gewicht exakt 0 ab NEAR_FOG_FAR_M und fern", () => {
    expect(nearFogWeight(NEAR_FOG_FAR_M)).toBe(0);
    expect(nearFogWeight(NEAR_FOG_FAR_M + 1)).toBe(0);
    expect(nearFogWeight(OVERVIEW_DIST_M)).toBe(0);
    expect(nearFogWeight(1000)).toBe(0);
  });

  it("Kurve fällt hinter dem Peak monoton gegen 0", () => {
    let prev = nearFogWeight(NEAR_FOG_PEAK_M);
    for (let d = NEAR_FOG_PEAK_M + 2; d <= NEAR_FOG_FAR_M; d += 2) {
      const w = nearFogWeight(d);
      expect(w).toBeLessThanOrEqual(prev);
      prev = w;
    }
  });

  it("Uniform-Verdrahtung: Terrain- UND Wasser-Material tragen uNightFog", () => {
    const wf = new WorldField(null);
    const u = (wf.mood as unknown as { uNightFog: { value: import("three").Vector3 } }).uNightFog.value;
    expect(u.x).toBeCloseTo(NIGHT_FOG_TONE[0], 5);
    expect(u.y).toBeCloseTo(NIGHT_FOG_TONE[1], 5);
    expect(u.z).toBeCloseTo(NIGHT_FOG_TONE[2], 5);
    for (const mesh of wf.group.children as import("three").Mesh[]) {
      const mat = mesh.material as import("three").ShaderMaterial;
      expect(mat.uniforms.uNightFog).toBeDefined();
      expect(mat.uniforms.uNightFog.value.x).toBeCloseTo(NIGHT_FOG_TONE[0], 5);
    }
  });

  it("GLSL-Spiegel: Shader-Konstanten == TS-Spiegel, Distanz-Kurve dist/200 unverändert", () => {
    const wf = new WorldField(null);
    const shaders = (wf.group.children as import("three").Mesh[]).map(
      (m) => (m.material as import("three").ShaderMaterial).fragmentShader,
    );
    for (const src of shaders) {
      expect(src).toContain(`const float NEAR_FOG_PEAK_M = ${NEAR_FOG_PEAK_M.toFixed(1)};`);
      expect(src).toContain(`const float NEAR_FOG_FAR_M = ${NEAR_FOG_FAR_M.toFixed(1)};`);
      expect(src).toContain(`const float NEAR_FOG_MAX = ${NEAR_FOG_MAX.toFixed(2)}`);
      expect(src).toContain("clamp(dist / 200.0, 0.0, 1.0)"); // Fern-Kurve byte-identisch
    }
  });
});
