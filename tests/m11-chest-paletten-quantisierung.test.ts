/**
 * m11-chest-paletten-quantisierung.test.ts — K3 der Lane
 * m11-render3d-chest-paletten-quantisierung.
 *
 * Vertrag (ohne GPU, ohne WebGL): die Klassen-Rampe der Truhe liefert
 * ausschliesslich PAL-Toene, monoton steigende Stufen, ist deterministisch und
 * veraendert weder Tri-Budget noch Materialzahl; der emissive Kern/Strahl
 * behaelt seine Palettenfarbe (lanternWhite).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { C, PAL } from "../src/palette";
import {
  CHEST_ALPHA_EMISSIVE,
  CHEST_ALPHA_LIT,
  CHEST_MASK,
  CHEST_PAL_FAMILIES,
  CHEST_PALETTE_RAMP,
  applyChestPaletteRamp,
  chestLinearFromSrgbByte,
  chestPalNeighbor,
  chestRampColor,
  chestRampIndex,
  chestRecipe,
  makeChestPaletteTextures,
  palLuma,
} from "../src/render3d/chest";
import { encodeChannel } from "../src/render3d/post";

const PAL_SET = new Set<number>(PAL as readonly number[]);
const CLASSES = Object.keys(CHEST_PALETTE_RAMP) as (keyof typeof CHEST_PALETTE_RAMP)[];

/** Synthetische 16x16-Zelle: vier Klassenbloecke wie im Bake + leere Kanten. */
function fixture(): { data: Uint8ClampedArray; mask: Uint8Array; w: number; h: number } {
  const w = 16, h = 16;
  const data = new Uint8ClampedArray(w * h * 4);
  const mask = new Uint8Array(w * h);
  const put = (x: number, y: number, hex: number, cls: number) => {
    const i = (y * w + x) * 4;
    data[i] = (hex >> 16) & 255;
    data[i + 1] = (hex >> 8) & 255;
    data[i + 2] = hex & 255;
    data[i + 3] = 255;
    mask[y * w + x] = cls;
  };
  for (let y = 2; y <= 13; y++) {
    for (let x = 2; x <= 13; x++) {
      // Korpus: exakter PAL-Ton + zwei beleuchtete Toon-Varianten (off-palette).
      if (y <= 6) put(x, y, x % 3 === 0 ? 0x9a5a2c : 0x7a331a, CHEST_MASK.body);
      // Deckel: eine off-palette Variante (Lambert-Term) + ein exakter Ton.
      else if (y <= 9) put(x, y, x % 2 === 0 ? 0xa86a3a : PAL[C.flame], CHEST_MASK.lid);
      // Eisenband: kuehles, beleuchtetes Metall (off-palette).
      else if (y <= 11) put(x, y, x < 8 ? 0x1c2431 : 0x4a5666, CHEST_MASK.trim);
      // Lichtkern/Strahl: emissiv, exakt lanternWhite.
      else put(x, y, PAL[C.lanternWhite], CHEST_MASK.emissive);
    }
  }
  return { data, mask, w, h };
}

describe("Chasen-Rampe: PAL-Menge, Monotonie, Determinismus", () => {
  it("(a) jede Ausgabe der Rampen-Funktion liegt in PAL", () => {
    for (const cls of CLASSES) {
      const steps = CHEST_PALETTE_RAMP[cls].length;
      for (let i = 0; i <= 200; i++) {
        const t = i / 200;
        expect(PAL_SET.has(chestRampColor(cls, t))).toBe(true);
      }
      // Rand-/Fehlerfaelle: nie ein Fremdwert.
      for (const t of [-5, -0.01, 0, 0.5, 1, 1.01, 9, NaN, Infinity]) {
        const idx = chestRampIndex(t, steps);
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(steps);
        expect(PAL_SET.has(chestRampColor(cls, t))).toBe(true);
      }
    }
  });

  it("(b) Stufenfolge ist monoton heller (Stufe n+1 > n), Nachbarn bleiben in der Familie", () => {
    for (const cls of CLASSES) {
      const ramp = CHEST_PALETTE_RAMP[cls] as readonly number[];
      for (let i = 1; i < ramp.length; i++) {
        expect(palLuma(ramp[i])).toBeGreaterThan(palLuma(ramp[i - 1]));
      }
    }
    // heller/dunkler springt nur innerhalb der Familie und ist spiegelsymmetrisch.
    for (const fam of CHEST_PAL_FAMILIES) {
      for (const idx of fam) {
        const up = chestPalNeighbor(idx, 1);
        const down = chestPalNeighbor(idx, -1);
        expect(fam).toContain(up);
        expect(fam).toContain(down);
        expect(palLuma(PAL[up])).toBeGreaterThanOrEqual(palLuma(PAL[idx]));
        expect(palLuma(PAL[down])).toBeLessThanOrEqual(palLuma(PAL[idx]));
      }
      expect(chestPalNeighbor(fam[0], -1)).toBe(fam[0]); // Rand klemmt
      expect(chestPalNeighbor(fam[fam.length - 1], 1)).toBe(fam[fam.length - 1]);
    }
  });

  it("(c) Determinismus: zweimal gleicher Input -> gleiche Farbwahl", () => {
    for (const cls of CLASSES) {
      for (const t of [0, 0.17, 0.5, 0.83, 1]) {
        expect(chestRampColor(cls, t)).toBe(chestRampColor(cls, t));
      }
    }
    const a = fixture();
    const b = fixture();
    const changedA = applyChestPaletteRamp(a.data, a.w, a.h, a.mask);
    const changedB = applyChestPaletteRamp(b.data, b.w, b.h, b.mask);
    expect(changedA).toBe(changedB);
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    // Zweiter Lauf ist ein No-Op (kein Drift beim Re-Bake).
    expect(applyChestPaletteRamp(a.data, a.w, a.h, a.mask)).toBe(0);
  });
});

describe("Palette-Pass auf der Zelle", () => {
  it("macht die Zelle palette-rein und haelt die Silhouette", () => {
    const f = fixture();
    const alphaBefore = Array.from({ length: f.w * f.h }, (_, k) => f.data[k * 4 + 3] > 127);
    expect(applyChestPaletteRamp(f.data, f.w, f.h, f.mask)).toBeGreaterThan(0);
    let distinct = new Set<number>();
    for (let k = 0; k < f.w * f.h; k++) {
      const i = k * 4;
      if (f.data[i + 3] <= 127) continue;
      const hex = (f.data[i] << 16) | (f.data[i + 1] << 8) | f.data[i + 2];
      expect(PAL_SET.has(hex)).toBe(true);
      distinct.add(hex);
    }
    expect(distinct.size).toBeLessThanOrEqual(6); // 3 Klassen-Rampen + Kern
    const alphaAfter = Array.from({ length: f.w * f.h }, (_, k) => f.data[k * 4 + 3] > 127);
    expect(alphaAfter).toEqual(alphaBefore);
  });

  it("(e) Kern/Strahl bleibt lanternWhite-emissiv (Alpha-Flag, keine Umfaerbung)", () => {
    const f = fixture();
    const i = (13 * f.w + 5) * 4;
    const before = [f.data[i], f.data[i + 1], f.data[i + 2]];
    applyChestPaletteRamp(f.data, f.w, f.h, f.mask);
    expect([f.data[i], f.data[i + 1], f.data[i + 2]]).toEqual(before);
    expect(f.data[i + 3]).toBe(CHEST_ALPHA_EMISSIVE);
    // beleuchtete Flaeche traegt das andere Flag
    const lit = (3 * f.w + 3) * 4;
    expect(f.data[lit + 3]).toBe(CHEST_ALPHA_LIT);
    expect(CHEST_PALETTE_RAMP.emissive).toEqual([PAL[C.lanternWhite]]);
  });
});

describe("(d) Budget-Vertrag unveraendert", () => {
  it("Tri-Budget der Bake bleibt 144 (closed) / 120 (open), Budget 224", () => {
    const recipe = chestRecipe();
    for (const state of ["closed", "open"] as const) {
      const parts = recipe.states[state].parts.length;
      expect(parts * 12).toBe(state === "closed" ? 144 : 120);
      expect(parts * 12).toBeLessThanOrEqual(224);
    }
    // Die Klassen-Rampe ist ein Pixel-Pass: kein Mesh, kein Material, keine Tri.
    const tex = makeChestPaletteTextures();
    for (const t of [tex.palSrgb, tex.palLin, tex.up, tex.down]) {
      expect(t).toBeInstanceOf(THREE.DataTexture);
      expect(t.image.width).toBe(32);
      expect(t.image.height).toBe(1);
    }
    expect(tex.palSrgb.magFilter).toBe(THREE.NearestFilter);
  });

  it("Paletten-Texturen: Rohwerte = PAL, Rampen = Familien-Nachbarn", () => {
    const tex = makeChestPaletteTextures();
    const srgb = tex.palSrgb.image.data as Uint8Array;
    const up = tex.up.image.data as Uint8Array;
    const down = tex.down.image.data as Uint8Array;
    for (let i = 0; i < 32; i++) {
      expect((srgb[i * 4] << 16) | (srgb[i * 4 + 1] << 8) | srgb[i * 4 + 2]).toBe(PAL[i]);
      expect(up[i * 4]).toBe(chestPalNeighbor(i, 1));
      expect(down[i * 4]).toBe(chestPalNeighbor(i, -1));
    }
  });
});

describe("Ausgabe-Linearwert invertiert den Post-Encode bytegenau", () => {
  it("chestLinearFromSrgbByte -> encodeChannel -> gleicher PAL-Bytewert", () => {
    // Der Post-Encode ist hybrid: unter 0,5 Linear pow(1/2,2), darueber sRGB.
    // An der Grenze springt er um ~1,4/255 — die Bytes 186/187 sind dort nicht
    // erreichbar. KEIN PAL-Kanal liegt in diesem Fenster (geprueft unten), der
    // Vertrag gilt also fuer alle Palettenfarben bytegenau.
    const palBytes = new Set<number>();
    for (const hex of PAL) palBytes.add((hex >> 16) & 255).add((hex >> 8) & 255).add(hex & 255);
    for (const v of palBytes) {
      const lin = chestLinearFromSrgbByte(v);
      expect(Math.round(encodeChannel(lin) * 255)).toBe(v);
    }
    expect(palBytes.has(186)).toBe(false);
    expect(palBytes.has(187)).toBe(false);
    // Randwerte des Encodes bleiben ebenfalls exakt.
    for (const v of [0, 1, 128, 254, 255]) {
      expect(Math.round(encodeChannel(chestLinearFromSrgbByte(v)) * 255)).toBe(v);
    }
  });
});
