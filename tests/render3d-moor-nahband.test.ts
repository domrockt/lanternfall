/**
 * tests/render3d-moor-nahband.test.ts — Lane m11-render3d-moor-nahband (K3).
 *
 * Guard-Pins für die Luminanz-Kompression im Moor-Ton-NAHBAND
 * (src/render3d/worldfield.ts TERRAIN_FRAG + moorToneNearCompress):
 *  - Nahband-Luminanz gedeckelt: im Nahkern (moorW = 1) hat das Ergebnis exakt
 *    die (dunkle) Moor-Tonziel-Luminanz — helle Quellen (Gras-Albedo) werden
 *    Richtung Nachtdunkel komprimiert, die Kappe ist die dunkelste Ziel-Luminanz
 *    (mossDark, PAL 29) + Toleranz,
 *  - Fern-Pfad unverändert: moorW = 0 → Quelle byte-identisch zurück
 *    (shaderseitig wird der Block bei moorW <= 0.001 übersprungen — Quelle
 *    gepinnt), overview-Kamera (> 100 m) misst damit den alten Pfad,
 *  - Shader/TS-Drift-Schutz: das Terrain-Fragment-Shader trägt die
 *    Kompressionsformel und die marsh-Bandrand-Injektion mit denselben Werten,
 *  - Palette-Compliance: MOOR_TONE bleiben exakt PAL 28/29/30.
 * Kein WebGL-Render, kein Pixel-Snapshot (Canvas-Stub wie moor-palette-Test).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PAL, C } from "../src/palette";
import {
  MOOR_CHROMA_KEEP,
  MOOR_FAR_M,
  MOOR_MARSH_BAND,
  MOOR_NEAR_M,
  MOOR_TONE,
  WorldField,
  luma709,
  moorNearWeight,
  moorToneNearCompress,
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

afterAll(() => {
  vi.unstubAllGlobals();
});

/** PAL-Index → sRGB-Tripel [0,1] (wie palF in worldfield.ts). */
function palF(i: number): [number, number, number] {
  return [((PAL[i] >> 16) & 255) / 255, ((PAL[i] >> 8) & 255) / 255, (PAL[i] & 255) / 255];
}

/** Helle Splat-Quellen (Gras/Moos-Kacheln) — die „Tageswiese“-Treiber. */
const BRIGHT_SOURCES: [number, number, number][] = [
  [0.435, 0.608, 0.345], // marshLight (PAL 31) — sattes Tagesgrün
  [0.55, 0.68, 0.42], // heller Gras-Albedo (uT3)
  [0.72, 0.78, 0.55], // sehr helle Kachel-Spitzen
];

describe("Moor-Nahband Luminanz-Kompression (m11-render3d-moor-nahband)", () => {
  it("Palette-Compliance: MOOR_TONE sind exakt PAL 28/29/30", () => {
    expect(MOOR_TONE.mossNight).toEqual(palF(C.mossNight));
    expect(MOOR_TONE.mossDark).toEqual(palF(C.mossDark));
    expect(MOOR_TONE.marsh).toEqual(palF(C.marsh));
  });

  it("Nahband-Luminanz gedeckelt: Nahkern (moorW = 1) sitzt auf der dunklen Tonziel-Luminanz", () => {
    // Tonziel im Nahkern = mix(mossNight, mossDark, patchT) — Kappe = mossDark-Luma.
    const cap = luma709(MOOR_TONE.mossDark);
    for (const src of BRIGHT_SOURCES) {
      expect(luma709(src)).toBeGreaterThan(cap); // Quelle wirklich heller als die Kappe
      for (let patchT = 0; patchT <= 1.0001; patchT += 0.25) {
        const out = moorToneNearCompress(src, patchT, 1);
        expect(luma709(out)).toBeLessThanOrEqual(cap + 1e-6);
        // Kompression ist eine echte Abdunklung gegenüber der Quelle.
        expect(luma709(out)).toBeLessThan(luma709(src));
        // sRGB-Bereich gehalten.
        for (const v of out) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("Fern-Pfad unverändert: moorW = 0 gibt die Quelle byte-identisch zurück", () => {
    for (const src of BRIGHT_SOURCES) {
      for (let patchT = 0; patchT <= 1.0001; patchT += 0.5) {
        expect(moorToneNearCompress(src, patchT, 0)).toEqual([...src] as [number, number, number]);
      }
    }
    // Und der Kreis selbst: ab MOOR_FAR_M ist das Gewicht exakt 0 (overview > 100 m).
    expect(moorNearWeight(MOOR_FAR_M)).toBe(0);
    expect(moorNearWeight(100)).toBe(0);
    expect(moorNearWeight(MOOR_NEAR_M)).toBe(1);
  });

  it("Kompression wächst monoton mit moorW (kein Helligkeits-Rückläufer im Band)", () => {
    const src: [number, number, number] = BRIGHT_SOURCES[1];
    let prev = luma709(src);
    for (let w = 0; w <= 1.0001; w += 0.1) {
      const out = moorToneNearCompress(src, 0.5, w);
      expect(luma709(out)).toBeLessThanOrEqual(prev + 1e-9);
      prev = luma709(out);
    }
  });

  it("marsh ist nur Bandrand-Tint: Nahkern-Tonziel ohne marsh-Anteil", () => {
    // Nahkern (moorW = 1): Tonziel-Luminanz liegt im mossNight..mossDark-Fenster,
    // deutlich unter der marsh-Luminanz (PAL 30, „helle Moor-Kissen“).
    const lumaMarsh = luma709(MOOR_TONE.marsh);
    const src: [number, number, number] = BRIGHT_SOURCES[0];
    for (let patchT = 0; patchT <= 1.0001; patchT += 0.5) {
      const out = moorToneNearCompress(src, patchT, 1);
      expect(luma709(out)).toBeLessThan(lumaMarsh);
    }
    expect(MOOR_MARSH_BAND).toBeGreaterThan(0); // Bandrand-Tint existiert
  });

  it("Shader/TS-Drift-Schutz: Terrain-Fragment-Shader trägt Kompressionsformel + marsh-Bandrand", () => {
    const wf = new WorldField(null);
    const mat = (wf.group.children[0] as import("three").Mesh)
      .material as import("three").ShaderMaterial;
    const frag = mat.fragmentShader;
    // Kompressionsgewicht = moorW (volle Kompression im Nahkern) — die 0,75-Stufe
    // der scene-abnahme-Korrektur ist ersetzt.
    expect(frag).toContain("float lumaK = mix(lumaSrc / lumaTgt, 1.0, moorW);");
    expect(frag).not.toContain("mix(lumaSrc / lumaTgt, 1.0, 0.75)");
    // marsh-Anteil läuft mit (1 - moorW) aus — Nahkern ohne marsh-Anhebung.
    expect(frag).toContain(`${MOOR_MARSH_BAND} * (1.0 - moorW)`);
    // Chroma-Basis = komprimierte Luminanz (Mechanismus 89d0c6ce bleibt).
    expect(frag).toContain("float lumaOut = lumaTgt * lumaK;");
    expect(frag).toContain(`(moorToned - vec3(lumaOut)) * ${MOOR_CHROMA_KEEP}`);
    // Fern-Pfad: der Moor-Block wird bei moorW <= 0.001 übersprungen.
    expect(frag).toContain("if (moorW > 0.001)");
    // Uniform-Verdrahtung unverändert (moor-palette-Pins bleiben gültig).
    const u = mat.uniforms;
    expect(u.uMoorNear.value).toBe(MOOR_NEAR_M);
    expect(u.uMoorFar.value).toBe(MOOR_FAR_M);
    expect([...u.uMoorMarsh.value]).toEqual(palF(30));
  });
});
