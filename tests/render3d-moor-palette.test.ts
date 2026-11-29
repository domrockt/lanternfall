/**
 * tests/render3d-moor-palette.test.ts — Lane m11-render3d-moor-palette (K4).
 *
 * Semantische Pins auf den Moor-Ton der Splat-Mischung (src/render3d/worldfield.ts,
 * Bedarf art-director R1 m11-render3d-night-exposure 2026-11-29T04:00Z):
 *  - MOOR_TONE sind exakt PAL-Quellen (28/29/30) — keine neuen Fremdfarben,
 *  - Uniform-Verdrahtung im Terrain-Material (uMoorNight/uMoorDark/uMoorMarsh,
 *    uMoorNear/uMoorFar) trägt dieselben Werte,
 *  - Nah-Gewicht: voll im Nahbereich (game 14 m / closeup 7,5 m), 0 fern
 *    (overview > 100 m) → Fern-Pfad unangetastet, bleibt hell genug,
 *  - moorToneLumaPreserve: luminanzehaltend (Farb-TON ohne Helligkeits-Hebel —
 *    Helligkeit macht NIGHT_EXPOSURE in post.ts) und Grün-Dominanz senkend.
 * Kein Pixel-Snapshot, kein WebGL (Canvas-Stub wie im details-filter-Test).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PAL, C } from "../src/palette";
import {
  MOOR_FAR_M,
  MOOR_NEAR_M,
  MOOR_TONE,
  WorldField,
  luma709,
  moorNearWeight,
  moorToneLumaPreserve,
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

/** Grün-Dominanz: G/R-Verhältnis (> 1 = grünstichig, "Tagesgrün"). */
const greenDominance = (c: readonly [number, number, number]) => c[1] / Math.max(c[0], 1e-4);

describe("Moor-Ton Splat-Mischung (m11-render3d-moor-palette #17201/#17203)", () => {
  it("MOOR_TONE sind exakt PAL-Quellen (28/29/30) — keine neuen Fremdfarben", () => {
    expect(MOOR_TONE.mossNight).toEqual(palF(C.mossNight));
    expect(MOOR_TONE.mossDark).toEqual(palF(C.mossDark));
    expect(MOOR_TONE.marsh).toEqual(palF(C.marsh));
  });

  it("Uniform-Verdrahtung: Terrain-Material trägt dieselben Moor-Ton-Werte", () => {
    const wf = new WorldField(null);
    const mat = (wf.group.children[0] as import("three").Mesh).material as import("three").ShaderMaterial;
    const u = mat.uniforms;
    expect([...u.uMoorNight.value]).toEqual(palF(28));
    expect([...u.uMoorDark.value]).toEqual(palF(29));
    expect([...u.uMoorMarsh.value]).toEqual(palF(30));
    expect(u.uMoorNear.value).toBe(MOOR_NEAR_M);
    expect(u.uMoorFar.value).toBe(MOOR_FAR_M);
  });

  it("Nah-Gewicht: voll bei Spielkamera-Nähe, 0 fern (Fern-Pfad bleibt hell genug)", () => {
    // Nah-Kameras des Ports: game dist 14 m, closeup 7,5 m → volles Gewicht.
    expect(moorNearWeight(7.5)).toBe(1);
    expect(moorNearWeight(14)).toBe(1);
    expect(moorNearWeight(MOOR_NEAR_M)).toBe(1);
    // Fern-Kamera (overview, > 100 m) → Gewicht exakt 0: der Fern-Pfad wird
    // nicht angefasst, die Absenkung des fern-Korridors bleibt der Mood-Lane.
    expect(moorNearWeight(MOOR_FAR_M)).toBe(0);
    expect(moorNearWeight(100)).toBe(0);
    // Monoton fallend zwischen den Kanten (keine Knicke/Rückläufer).
    for (let d = MOOR_NEAR_M; d < MOOR_FAR_M; d += 2) {
      expect(moorNearWeight(d + 2)).toBeLessThanOrEqual(moorNearWeight(d) + 1e-9);
    }
  });

  it("moorToneLumaPreserve ist luminanzehaltend — Farb-TON ohne Helligkeits-Hebel", () => {
    // Sattes Tagesgrün (heller Moor-Kissen-Ton der Gras-Kachel) als Quelle.
    const src: [number, number, number] = [0.435, 0.608, 0.345]; // marshLight
    for (const target of [MOOR_TONE.mossNight, MOOR_TONE.mossDark, MOOR_TONE.marsh]) {
      const out = moorToneLumaPreserve(src, target);
      expect(luma709(out)).toBeCloseTo(luma709(src), 2);
      // Alle Werte im sRGB-Bereich.
      for (const v of out) expect(v).toBeGreaterThanOrEqual(0);
      for (const v of out) expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("Moor-Ton senkt die Grün-Dominanz (kein Grün-Frosch-Look im Nahbereich)", () => {
    const src: [number, number, number] = [0.435, 0.608, 0.345]; // marshLight
    expect(greenDominance(src)).toBeGreaterThan(1.2); // Ausgang: sattes Grün
    for (const target of [MOOR_TONE.mossNight, MOOR_TONE.mossDark, MOOR_TONE.marsh]) {
      const out = moorToneLumaPreserve(src, target);
      expect(greenDominance(out)).toBeLessThan(greenDominance(src));
    }
  });
});
