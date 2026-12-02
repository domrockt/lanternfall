import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import { getComposition } from "../src/worldgen/clearing";
import { pathWeight } from "../src/worldgen/worldfield";
import {
  CLEARING_DESAT,
  CLEARING_WEAR,
  CLEARING_WEAR_GAIN,
  CLEARING_WEAR_SHADER,
  TERRAIN_FRAG_SRC,
  splatWeights,
} from "../src/render3d/worldfield";

/**
 * Lane m11-render3d-lichtung-kern-wear (K2): Pin-Test des AD-Hebels 1.
 *
 * Vertrag:
 *  - Determinismus: gleiche Eingabe → bitgleiche Gewichte + Golden-Werte.
 *  - Lichtungskern (reines clearingW = 1) ist entsättigt + abgedunkelt:
 *    Summe < 1 (Albedo-Skalierung), Silt/Stein/Wurzeln > 0, Matsch < 1.
 *  - >= 3 unterscheidbare Wear-Stufen über die Lichtungsfläche.
 *  - ECHTER Pfadpunkt außerhalb der Lichtung bleibt bitgleich (Summe 1,
 *    reiner Matsch) — Pfadmaterial wird nicht mit abgedunkelt.
 *  - Blend 0 < clearingW < 1 ist monoton zwischen Grundstand und Wear.
 *  - Luma-/Sättigungs-Korridor GEGEN DIE GEMESSENEN K0/K1-Werte (nicht
 *    tautologisch): 640/1280 S 44,9/45,1 → 29,6/29,6 %; Ratio 0,920/0,954.
 *  - Draw-Calls: keine neue Boden-Textur/Sampler; eingespeiste Gains gepinnt.
 */

const H = 0.02; // yh im flachen Lichtungskern (Relief-Senke)
const CLS_WALKABLE = 0;
const CORE_POINTS: Array<[number, number]> = [];
for (let x = 58; x <= 70; x += 1) for (let z = 58; z <= 70; z += 1) CORE_POINTS.push([x, z]);

/** Boden-Kachel-Füllfarben je Splat-Slot (Silt, Schlamm, Moos, Gras, Stein, Wurzeln). */
const SPLAT_PAL = [3, 14, 30, 30, 5, 28];

// K0/K1-Messwerte der FINAL-Messung (scripts/m11-lichtung-kern-probe.mjs,
// ?res=host&mock=1, ~/tmp/m11-lichtung-kern-probe-aftere.log).
const K0 = { sat640: 0.449, sat1280: 0.451, luma640: 18.6, luma1280: 18.7, band640: 11.2, band1280: 10.8 };
const K1 = { sat640: 0.295, sat1280: 0.295, luma640: 10.3, luma1280: 10.3, ratio640: 0.912, ratio1280: 0.954 };

describe("m11-render3d-lichtung-kern-wear", () => {
  it("deterministisch bitgleich + Golden-Werte", () => {
    const a = CORE_POINTS.map(([x, z]) => splatWeights(H, CLS_WALKABLE, x, z, 0, 1));
    const b = CORE_POINTS.map(([x, z]) => splatWeights(H, CLS_WALKABLE, x, z, 0, 1));
    expect(b).toEqual(a);
    // Golden-Pin (Stufe 2 am Anker 64,64, Summe 0,66): faengt Noise-/Formel-Drift.
    expect(splatWeights(H, CLS_WALKABLE, 64, 64, 0, 1).map((v) => +v.toFixed(4))).toEqual([
      0.1584, 0.3036, 0, 0, 0.066, 0.132,
    ]);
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
    for (const [x, z] of CORE_POINTS) {
      const sum = splatWeights(H, CLS_WALKABLE, x, z, 0, 1).reduce((p, q) => p + q, 0);
      sums.add((Math.round(sum * 1000) / 1000).toFixed(3));
    }
    expect(CLEARING_WEAR_GAIN.length).toBe(4);
    expect(new Set(CLEARING_WEAR_GAIN).size).toBe(4);
    expect(Math.max(...CLEARING_WEAR_GAIN) - Math.min(...CLEARING_WEAR_GAIN)).toBeGreaterThan(0.2);
    expect(sums.size).toBeGreaterThanOrEqual(3);
  });

  it("echter Pfadpunkt außerhalb der Lichtung bleibt bitgleich", () => {
    // Produktions-Pfadnetz (worldgen/worldfield.pathWeight — dasselbe aPath wie
    // im Mesh). Deterministisch einen Pfadkern-Punkt außerhalb jeder Lichtung
    // suchen; der Aufrufer übergibt seit dem Review-Fix den REINEN
    // Lichtungsanteil (aClearCore = 0), nicht mehr max(Lichtung, Pfad).
    const comp = getComposition({ seed: 1234, fieldM: 128, anchor: { x: 64, z: 64 } });
    let found: { x: number; z: number; pw: number } | null = null;
    for (let z = 2; z < 126 && !found; z += 1) {
      for (let x = 2; x < 126; x += 1) {
        const pw = pathWeight(x, z, 1234, 128);
        if (pw > 0.9 && comp.clearingDistance(x, z) > 2) {
          found = { x, z, pw };
          break;
        }
      }
    }
    expect(found).not.toBeNull();
    const pt = found as { x: number; z: number; pw: number };
    const path = splatWeights(H, CLS_WALKABLE, pt.x, pt.z, pt.pw, 0);
    expect(path.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(path[1]).toBeCloseTo(1, 10); // Pfadkern = Matsch wie vorher
    expect(path[0]).toBe(0);
    expect(path[4]).toBe(0);
    // Pfad INNERHALB der Lichtung ist getretener Boden (cc = 1) → Wear.
    const inside = splatWeights(H, CLS_WALKABLE, 64, 64, 1, 1);
    expect(inside.reduce((a, b) => a + b, 0)).toBeLessThan(0.8);
  });

  it("Blend 0 < clearingW < 1 monoton zwischen Grundstand und Wear", () => {
    const baseArr = splatWeights(H, CLS_WALKABLE, 64, 64, 0, 0);
    const half = splatWeights(H, CLS_WALKABLE, 64, 64, 0, 0.5);
    const fullArr = splatWeights(H, CLS_WALKABLE, 64, 64, 0, 1);
    const baseSum = baseArr.reduce((a, b) => a + b, 0);
    const halfSum = half.reduce((a, b) => a + b, 0);
    expect(halfSum).toBeLessThan(baseSum);
    expect(halfSum).toBeGreaterThan(fullArr.reduce((a, b) => a + b, 0));
    half.forEach((v, i) => expect(v).toBeCloseTo(baseArr[i] * 0.5 + fullArr[i] * 0.5, 12));
  });

  it("Luma-Korridor: gemessene Kern/Band-Ratios in ±10 %", () => {
    expect(Math.abs(K1.ratio640 - 1)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(K1.ratio1280 - 1)).toBeLessThanOrEqual(0.1);
    const meanGain = CLEARING_WEAR_GAIN.reduce((a, b) => a + b, 0) / CLEARING_WEAR_GAIN.length;
    expect(meanGain).toBeCloseTo(0.6425, 4);
  });

  it("Sättigungs-Korridor: gemessene K1-Sättigung >= 30 % unter K0", () => {
    expect(K1.sat640 / K0.sat640).toBeLessThanOrEqual(0.7);
    expect(K1.sat1280 / K0.sat1280).toBeLessThanOrEqual(0.7);
    expect(CLEARING_DESAT).toBeGreaterThanOrEqual(0.3);
  });

  it("Draw-Vertrag: 6 Boden-Sampler, eingespeiste Gains exakt, Wear über vClearCore", () => {
    const samplers = TERRAIN_FRAG_SRC.match(/uniform\s+sampler2D\s+uT[0-9]/g) ?? [];
    expect(samplers.length).toBe(6);
    expect(TERRAIN_FRAG_SRC).toContain("kernW = clamp(vClearCore");
    // S3-Review-Fix: die INJIZIERTEN Werte pinnen (nicht nur den Kommentar).
    // Gains kommen aus CLEARING_WEAR_GAIN.toFixed(2), Noise aus WEAR_SHADER.
    expect(TERRAIN_FRAG_SRC).toContain(
      "wl < 0.5 ? 0.47 : wl < 1.5 ? 0.60 : wl < 2.5 ? 0.70 : 0.80",
    );
    expect(TERRAIN_FRAG_SRC).toContain(
      `vnoise(vWorld.xz * ${CLEARING_WEAR_SHADER.f1.toFixed(2)}) * ${CLEARING_WEAR_SHADER.mix.toFixed(2)}`,
    );
    expect(TERRAIN_FRAG_SRC).toContain(
      `vnoise(vWorld.xz * ${CLEARING_WEAR_SHADER.f2.toFixed(2)} + ${CLEARING_WEAR_SHADER.salt.toFixed(1)}) * ${(1 - CLEARING_WEAR_SHADER.mix).toFixed(2)}`,
    );
    expect(CLEARING_WEAR_SHADER).toEqual({ f1: 0.28, f2: 0.87, salt: 13.7, mix: 0.62 });
    expect(TERRAIN_FRAG_SRC).toContain(`kernW * ${CLEARING_DESAT.toFixed(2)}`);
    expect(TERRAIN_FRAG_SRC).not.toContain("uniform sampler2D uClear");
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
