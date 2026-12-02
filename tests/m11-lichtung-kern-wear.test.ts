import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import {
  CLEARING_DESAT,
  CLEARING_WEAR,
  CLEARING_WEAR_GAIN,
  TERRAIN_FRAG_SRC,
  splatWeights,
} from "../src/render3d/worldfield";

/**
 * Lane m11-render3d-lichtung-kern-wear (K2): Pin-Test des AD-Hebels 1.
 *
 * Vertrag:
 *  - Determinismus: gleiche Eingabe → bitgleiche Gewichte (kein Math.random).
 *  - Lichtungskern (clearingW = 1) ist entsättigt + abgedunkelt: Summe < 1
 *    (Albedo-Skalierung), Silt/Stein/Wurzeln > 0, Matsch-Anteil < 1.
 *  - >= 3 unterscheidbare Wear-Stufen über die Lichtungsfläche.
 *  - Außerhalb der Lichtung (clearingW = 0) bleibt der Grundstand bitgleich
 *    (Summe 1, reiner Matsch im getretenen Pfad).
 *  - Luma-Korridor: Wear-Gain-Mittel bringt den Kern ins ±10-%-Band des
 *    umgebenden Bodens (Baseline-Verhältnis 1,66 aus der K0-Probe).
 *  - Sättigungs-Korridor: Entsättigung >= 30 % relativ zu K0.
 *  - Draw-Calls: unverändert — keine neue Boden-Textur/Sampler im Fragment.
 */

const H = 0.02; // yh im flachen Lichtungskern (Relief-Senke)
const CLS_WALKABLE = 0;
const CORE_POINTS: Array<[number, number]> = [];
for (let x = 58; x <= 70; x += 1) for (let z = 58; z <= 70; z += 1) CORE_POINTS.push([x, z]);

/** Boden-Kachel-Füllfarben je Splat-Slot (Silt, Schlamm, Moos, Gras, Stein, Wurzeln). */
const SPLAT_PAL = [3, 14, 30, 30, 5, 28];
const CORE_SAT = 0.447; // K0-Probe 640x360, scripts/m11-lichtung-kern-probe.mjs
const CORE_TO_BAND = 1.661; // K0: Kern-Luma 18,6 % / Band 11,2 %

describe("m11-render3d-lichtung-kern-wear", () => {
  it("deterministisch bitgleich (Kern + Pfad + Außenboden)", () => {
    const a = CORE_POINTS.map(([x, z]) => splatWeights(H, CLS_WALKABLE, x, z, 0, 1));
    const b = CORE_POINTS.map(([x, z]) => splatWeights(H, CLS_WALKABLE, x, z, 0, 1));
    expect(b).toEqual(a);
    expect(splatWeights(H, CLS_WALKABLE, 64, 64, 1, 0)).toEqual(splatWeights(H, CLS_WALKABLE, 64, 64, 1, 0));
    expect(splatWeights(H, CLS_WALKABLE, 10, 10, 0, 0)).toEqual(splatWeights(H, CLS_WALKABLE, 10, 10, 0, 0));
  });

  it("Kern: Summe < 1, entsättigt, Matsch gebrochen", () => {
    for (const [x, z] of CORE_POINTS) {
      const w = splatWeights(H, CLS_WALKABLE, x, z, 0, 1);
      const sum = w.reduce((p, q) => p + q, 0);
      expect(sum).toBeGreaterThan(0.4);
      expect(sum).toBeLessThan(0.8); // Abdunkelung
      expect(w[0]).toBeGreaterThan(0.05); // Silt entsättigt
      expect(w[1]).toBeLessThan(0.45); // nicht mehr reiner orange Matsch
      expect(w[4]).toBeGreaterThan(0); // Stein/Wear
      expect(w[5]).toBeGreaterThan(0); // Wurzeln
    }
  });

  it(">= 3 unterscheidbare Wear-Stufen im Kern", () => {
    const sums = new Set<string>();
    const levels = new Set<number>();
    for (const [x, z] of CORE_POINTS) {
      const w = splatWeights(H, CLS_WALKABLE, x, z, 0, 1);
      const sum = Math.round(w.reduce((p, q) => p + q, 0) * 1000) / 1000;
      sums.add(sum.toFixed(3));
      levels.add(CLEARING_WEAR.findIndex((lv) => Math.abs(lv.reduce((p, q) => p + q, 0) - sum) < 1e-6));
    }
    expect(CLEARING_WEAR_GAIN.length).toBe(4);
    expect(new Set(CLEARING_WEAR_GAIN).size).toBe(4);
    expect(sums.size).toBeGreaterThanOrEqual(3);
    expect(levels.size).toBeGreaterThanOrEqual(3);
  });

  it("außerhalb der Lichtung bitgleich (Summe 1, Pfad = Matsch)", () => {
    const outside = splatWeights(H, CLS_WALKABLE, 10, 10, 0, 0);
    expect(outside.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(outside[0]).toBe(0); // kein Silt außerhalb
    expect(outside[4]).toBe(0); // kein Stein außerhalb
    const path = splatWeights(H, CLS_WALKABLE, 64, 64, 1, 0);
    expect(path.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(path[1]).toBeCloseTo(1, 10); // Pfadkern = Matsch wie vorher
  });

  it("Luma-Korridor ±10 % des Bodenbands (Wear-Gain-Mittel)", () => {
    const meanGain = CLEARING_WEAR_GAIN.reduce((a, b) => a + b, 0) / CLEARING_WEAR_GAIN.length;
    const ratio = CORE_TO_BAND * meanGain; // Kern/Band nach Abdunkelung
    expect(Math.abs(ratio - 1)).toBeLessThanOrEqual(0.1);
  });

  it("Sättigungs-Korridor >= 30 % unter K0", () => {
    expect(1 - CLEARING_DESAT).toBeLessThanOrEqual(0.7);
    expect(CORE_SAT * (1 - CLEARING_DESAT)).toBeLessThanOrEqual(CORE_SAT * 0.7);
  });

  it("Draw-Calls: keine neue Boden-Textur/Sampler, Wear nur über vClear", () => {
    // Genau die 6 vorhandenen Boden-Sampler (uT0..uT5) — kein zusätzlicher
    // sampler2D im TERRAIN_FRAG, also kein zusätzlicher Draw-/Texturbindung.
    const samplers = TERRAIN_FRAG_SRC.match(/uniform\s+sampler2D\s+uT[0-9]/g) ?? [];
    expect(samplers.length).toBe(6);
    expect(TERRAIN_FRAG_SRC).toContain("kernW = clamp(vClear");
    expect(TERRAIN_FRAG_SRC).toContain("CLEARING_WEAR_GAIN");
  });

  it("Splat-Modell: Kern-Sättigung >= 30 % unter reinem Matsch", () => {
    const sat = (rgb: number[]): number => {
      const mx = Math.max(...rgb);
      const mn = Math.min(...rgb);
      return mx === 0 ? 0 : (mx - mn) / mx;
    };
    const rgbOf = (i: number): number[] => [16, 8, 0].map((sh) => (PAL[i] >> sh) & 255);
    const mudSat = sat(rgbOf(14));
    const meanSat =
      CLEARING_WEAR.reduce((acc, lv) => {
        const rgb = [0, 1, 2].map((c) => lv.reduce((p, w, i) => p + w * rgbOf(SPLAT_PAL[i])[c], 0));
        return acc + sat(rgb);
      }, 0) / CLEARING_WEAR.length;
    expect(meanSat).toBeLessThanOrEqual(mudSat * 0.7);
  });
});
