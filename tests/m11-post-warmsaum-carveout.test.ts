/**
 * m11-render3d-post-warmsaum-carveout K1 — Vertrag des Post-Carve-outs.
 *
 * Der Pool-Desat (POOL_CHROMA_DESAT) nimmt dem warmen Gegner-Saum die Chroma
 * (K0-Beleg: 66,8 % Rest). Der Carve-out setzt den Desat an duennen warmen
 * Kanten vor dunklem Koerper aus, laesst flaechig warmen Boden und kalte
 * Pixel aber exakt beim alten Verhalten.
 */
import { describe, expect, it } from "vitest";
import {
  COMPOSITE_FRAG,
  POOL_CHROMA_DESAT,
  POOL_CHROMA_R,
  POOL_RIM_CARVE_HI,
  POOL_RIM_CARVE_LO,
  poolChromaMask,
  poolRimCarve,
} from "../src/render3d/post";

/** Faktor, mit dem der Post die Chroma eines Pixels Richtung Luma zieht. */
function chromaFactor(r: number, b: number, carve: number, distY = 0.05): number {
  const warm = b < r ? smoothstep(0.02, 0.1, r - b) : 0;
  return POOL_CHROMA_DESAT * warm * poolChromaMask(distY) * (1 - carve);
}

function smoothstep(lo: number, hi: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

describe("poolRimCarve — reine Kante", () => {
  it("Rim-Kante (hell vor dunklem Koerper) setzt den Desat aus", () => {
    expect(poolRimCarve(0.25, 0.04)).toBe(1);
    expect(poolRimCarve(0.1, 0.02)).toBe(1);
  });

  it("flaechiger Boden (Nachbar gleich hell) bleibt beim alten Desat", () => {
    expect(poolRimCarve(0.038, 0.036)).toBe(0);
    expect(poolRimCarve(0.2, 0.199)).toBe(0);
  });

  it("Schwelle sitzt zwischen Rim- und Bodenkontrast der K0-Messung", () => {
    // K0 (1280, ?sim=bind): Rim-Median 0,032 / p10 0,017, Boden-Median 0,0015.
    expect(POOL_RIM_CARVE_LO).toBeGreaterThanOrEqual(0.005);
    expect(POOL_RIM_CARVE_HI).toBeLessThanOrEqual(0.03);
    expect(poolRimCarve(0.0324, 0)).toBe(1); // Rim-Median
    expect(poolRimCarve(0.017, 0)).toBeGreaterThan(0.5); // Rim-p10
    expect(poolRimCarve(0.0015, 0)).toBe(0); // Boden-Median
  });

  it("monoton und geklemmt", () => {
    let prev = -1;
    for (let d = 0; d <= 0.04; d += 0.001) {
      const v = poolRimCarve(d, 0);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
});

describe("Carve-out im Composite", () => {
  const RIM = { r: 0.55, b: 0.3 }; // r-b = 0,25 (Rim-Median der K0-Messung)
  const GROUND = { r: 0.45, b: 0.24 }; // r-b = 0,21 (Boden-p50)

  it("Rim-Chroma bleibt (Retention >= 0,95 gegen den Post ohne Desat)", () => {
    const carve = poolRimCarve(0.25, 0.04);
    const factor = chromaFactor(RIM.r, RIM.b, carve);
    expect(1 - factor).toBeGreaterThanOrEqual(0.95);
  });

  it("Boden-Pixel im Pool exakt wie vorher (Faktor bitgleich)", () => {
    const oldFactor = chromaFactor(GROUND.r, GROUND.b, 0);
    const carve = poolRimCarve(0.038, 0.036); // flach
    const newFactor = chromaFactor(GROUND.r, GROUND.b, carve);
    expect(carve).toBe(0);
    expect(newFactor).toBe(oldFactor);
  });

  it("Kaltpixel-Delta 0 (warm-Gate unberuehrt)", () => {
    const cold = { r: 0.3, b: 0.4 };
    expect(chromaFactor(cold.r, cold.b, poolRimCarve(0.25, 0.04))).toBe(0);
    expect(chromaFactor(cold.r, cold.b, 0)).toBe(0);
  });

  it("ausserhalb des Pool-Radius bleibt der Faktor 0", () => {
    expect(chromaFactor(0.55, 0.3, poolRimCarve(0.25, 0.04), POOL_CHROMA_R * 1.05)).toBe(0);
  });

  it("Shader nutzt die Kante, aber erst nach pcWarm>0 (keine Taps ausserhalb)", () => {
    expect(COMPOSITE_FRAG).toContain(`${POOL_CHROMA_DESAT.toFixed(2)} * pcWarm`);
    expect(COMPOSITE_FRAG).toContain(`${POOL_RIM_CARVE_LO.toFixed(3)}`);
    expect(COMPOSITE_FRAG).toContain(`${POOL_RIM_CARVE_HI.toFixed(3)}`);
    expect(COMPOSITE_FRAG).toContain("1.0 - pcRim");
    const guard = COMPOSITE_FRAG.indexOf("if (pcWarm > 0.0)");
    const tap = COMPOSITE_FRAG.indexOf("texture2D(tScene, vUv + vec2( 2.0 * uTexel.x");
    const mixLine = COMPOSITE_FRAG.indexOf(`${POOL_CHROMA_DESAT.toFixed(2)} * pcWarm`);
    expect(guard).toBeGreaterThan(0);
    expect(tap).toBeGreaterThan(guard);
    expect(mixLine).toBeGreaterThan(tap);
  });

  it("kein neuer Fullscreen-Pass: nur Taps im bestehenden Composite", () => {
    // Der Carve-out darf keinen zweiten Composite-/Bright-/Blur-Aufruf einfuehren.
    expect(COMPOSITE_FRAG.match(/gl_FragColor/g)?.length).toBe(1);
    expect(COMPOSITE_FRAG).not.toContain("tScene2");
  });
});
