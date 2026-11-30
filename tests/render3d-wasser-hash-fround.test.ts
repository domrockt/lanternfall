/**
 * tests/render3d-wasser-hash-fround.test.ts — Lane m11-render3d-wasser-hash-fround.
 *
 * Pinnt den float32-konformen Wasser-Zell-Hash (`waterCellHash`): der GPU rechnet
 * `cellHash` (fract(sin(dot)·43758.5453)) in f32 — bei Argumenten dot ≈ 7 000–16 000
 * (ulp ≈ 0.002) war der alte float64-JS-Hash vollständig dekorreliert
 * (K1: 16/16 (ri,cell)-Paare divergent, Profil-Korrelation r ≈ 0; GPU-Lauf mit der
 * frozen Zähler-Probe: median r −0.03 → +0.79 nach dem Fix).
 *
 * Referenz: shadergetreue f32-Emulation (Math.fround je Op, Konstanten als f32,
 * double-sin → fround). Node-Check K3: 0/288 divergent, r = 1.0 — hier als
 * Konvergenz-Test gegen die gleiche Referenz gepinnt.
 */
import { describe, expect, it } from "vitest";
import { waterCellHash } from "../src/render3d/water";

const f32 = Math.fround;
const F1 = f32(12.9898);
const F2 = f32(78.233);
const FC = f32(43758.5453);

/** Shadergetreue f32-Referenz des Shader-Hashs (dot/sin/fract je Op in f32). */
function hashF32(x: number, y: number): number {
  const dx = f32(f32(x) * F1);
  const dy = f32(f32(y) * F2);
  const s = f32(dx + dy);
  const sn = f32(Math.sin(s));
  const p = f32(sn * FC);
  return f32(p - Math.floor(p));
}

/** Alter float64-Hash (Vorher-Stand) — nur zur Dokumentation der Dekorrelation. */
function hashF64(x: number, y: number): number {
  const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** Gepinnte Werte (Node, V8): (x, y) → waterCellHash — exakte f32-Brüche. */
const PINS: Array<[[number, number], number]> = [
  [[0, 91], 0.0693359375],
  [[0, 98.31], 0.337890625],
  [[0, 105.62], 0.064453125],
  [[0, 112.93], 0.6171875],
  [[1, 91], 0.09765625],
  [[2, 98.31], 0.6484375],
  [[3, 127.55], 0.5546875],
  [[0, 3.71], 0.28125],
  [[7, 9.13], 0.09765625],
  [[12, 5.17], 0.2734375],
  [[5, 555], 0.9921875],
  [[131, 555.73], 0.30859375],
  [[0, 0], 0],
  [[-3, 17.31], 0.61328125],
  [[0.5, 0.5], 0.18359375],
  [[12345, 1.5], 0.109375],
];

describe("render3d wasser-hash-fround — float32-konformer Zell-Hash", () => {
  it("gepinnte Werte: waterCellHash liefert exakt die f32-Referenzbrüche", () => {
    for (const [[x, y], expected] of PINS) {
      expect(waterCellHash(x, y)).toBe(expected);
    }
  });

  it("deterministisch: gleiche Eingaben ⇒ bitgleich (auch im chaotischen Argumentbereich)", () => {
    for (const [[x, y]] of PINS) {
      expect(waterCellHash(x, y)).toBe(waterCellHash(x, y));
      expect(waterCellHash(x + 1e-9, y)).toBe(waterCellHash(x + 1e-9, y));
    }
  });

  it("Wertebereich [0..1) über dem (ri,cell)-Raster aller drei Hash-Stellen", () => {
    const seedsOf = [
      (ri: number) => f32(f32(ri * 7.31) + 91), // Wobble
      (ri: number) => f32(f32(ri * 3.17) + 17), // Stufen
      (ri: number) => f32(f32(ri * 0.731) + 555), // Fleck
    ];
    for (const seedOf of seedsOf) {
      for (let ri = 0; ri < 16; ri++) {
        for (let ci = 0; ci <= 40; ci++) {
          const h = waterCellHash(ci, seedOf(ri));
          expect(h).toBeGreaterThanOrEqual(0);
          expect(h).toBeLessThan(1);
        }
      }
    }
  });

  it("fract-Konvergenz: SSOT == f32-Referenz auf allen (ri,cell)-Paaren (K3: 0/288, r = 1)", () => {
    const seedsOf = [
      (ri: number) => f32(f32(ri * 7.31) + 91),
      (ri: number) => f32(f32(ri * 3.17) + 17),
      (ri: number) => f32(f32(ri * 0.731) + 555),
    ];
    let divergent = 0;
    let n = 0;
    for (const seedOf of seedsOf) {
      const profSsot: number[] = [];
      const profRef: number[] = [];
      for (let ri = 0; ri < 16; ri++) {
        for (let ci = 0; ci <= 5; ci++) {
          const a = waterCellHash(ci, seedOf(ri));
          const b = hashF32(ci, seedOf(ri));
          if (a !== b) divergent++;
          n++;
          profSsot.push(a);
          profRef.push(b);
        }
      }
      // Profil-Korrelation = 1 (vor dem Fix: r ≈ 0, vollständige Dekorrelation).
      const m = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
      const mA = m(profSsot);
      const mB = m(profRef);
      let cov = 0;
      let sa = 0;
      let sb = 0;
      for (let i = 0; i < profSsot.length; i++) {
        cov += (profSsot[i] - mA) * (profRef[i] - mB);
        sa += (profSsot[i] - mA) ** 2;
        sb += (profRef[i] - mB) ** 2;
      }
      expect(cov / Math.sqrt(sa * sb)).toBeGreaterThan(0.9999);
    }
    expect(divergent).toBe(0);
    expect(n).toBe(288);
  });

  it("Referenztabelle Dekorrelation: der alte float64-Hash weicht massiv ab (K1-Befund bleibt pinned)", () => {
    // Primärpaare der K1-Messung: (ci = 0, seed = ri·7.31 + 91), ri 0..15 —
    // vor dem Fix waren 16/16 dieser Paare divergent (Meldung der Probelane: 15/16).
    let div = 0;
    for (let ri = 0; ri < 16; ri++) {
      const seed = f32(f32(ri * 7.31) + 91);
      if (Math.abs(waterCellHash(0, seed) - hashF64(0, seed)) > 1e-6) div++;
    }
    expect(div).toBe(16);
  });
});
