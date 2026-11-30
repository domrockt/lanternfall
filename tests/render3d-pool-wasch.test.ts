/**
 * tests/render3d-pool-wasch.test.ts — Lane m11-render3d-pool-wasch.
 *
 * Pinnt den Pool-Wasch-Hebel (K2) gegen Drift:
 *
 *  K2 Multiplikativer Struktur-Auslass im Laternen-Pool (TERRAIN_FRAG): das
 *  Moor-Nahband komprimiert bei moorW = 1 die Albedo-Luminanz voll auf das
 *  Torf-Tonziel ⇒ keine Textur-Struktur < 16 m (Baseline pool hp-std 7,78).
 *  Hebel: albedo *= mix(1, clamp(lumaSrc/lumaOut, 1±clamp)/center, poolK) mit
 *  poolK = amount · (1 − smoothstep(nearM, farM, moorDist)) — multiplikativ,
 *  mean-neutral (center), bandbegrenzt auf Pool-Nähe, deterministisch.
 *
 *  ERHALT (Messbelege ~/games/.evidence/m11-render3d-pool-wasch/
 *  pool-wasch-probe-{vor,nach}.json):
 *    - fern-Cam (18,5–28 m, außerhalb Band) bitgleich: Δ ≤ 0,02 (GATE 2),
 *    - pool hp-std 7,78 → 13,19 (GATE 1: ≥ 12,0), lit.mean −1,4 %,
 *    - FLATGREEN-Pin der boden-flatgreen-Lane unangetastet (lumaK-Zeile),
 *    - Game-View (Boden ab ~25 m) komplett außerhalb des Bands.
 *
 * Wert-Historie: amount/clamp/center aus Grid-Suche (12 Kombis, Limit 20,
 * pool-wasch-probe-suche2.json) — kein Hand-Loop.
 */
import { describe, expect, it } from "vitest";
import {
  MOOR_NEAR_M,
  MOOR_FAR_M,
  POOL_WASH,
  poolWashBand,
  moorNearWeight,
  WorldField,
  TERRAIN_FRAG_SRC,
} from "../src/render3d/worldfield";

describe("Pool-Wasch Band (K2, m11-render3d-pool-wasch)", () => {
  it("POOL_WASH-Konstanten: Suche-Best amount 1,4 / clamp 0,7 / grain 1,2 / pebBand 0,40-0,56 / pebMean 0,24, Band 10/16", () => {
    expect(POOL_WASH.nearM).toBe(10);
    expect(POOL_WASH.farM).toBe(16);
    expect(POOL_WASH.amount).toBe(1.4);
    expect(POOL_WASH.clamp).toBe(0.7);
    expect(POOL_WASH.grain).toBe(1.2);
    expect(POOL_WASH.pebBand[0]).toBe(0.4);
    expect(POOL_WASH.pebBand[1]).toBe(0.56);
    expect(POOL_WASH.pebMean).toBe(0.24);
    // Mean-Neutralisator — driftet unsichtbar, darum explizit gepinnt (Reviewer K3).
    expect(POOL_WASH.center).toBe(0.777);
  });

  it("Uniform-Wiring: Defaults der Pool-Wasch-Uniforms = POOL_WASH (Drift-Schutz)", () => {
    const wf = new WorldField(null);
    const mat = (wf.group.children[0] as import("three").Mesh)
      .material as import("three").ShaderMaterial;
    const u = mat.uniforms;
    expect(u.uPoolAmt.value).toBe(POOL_WASH.amount);
    expect(u.uPoolCenter.value).toBe(POOL_WASH.center);
    expect(u.uPoolClamp.value).toBe(POOL_WASH.clamp);
    expect(u.uPoolGrain.value).toBe(POOL_WASH.grain);
    expect(u.uPoolPebMean.value).toBe(POOL_WASH.pebMean);
    expect(u.uPoolPebLo.value).toBe(POOL_WASH.pebBand[0]);
    expect(u.uPoolPebHi.value).toBe(POOL_WASH.pebBand[1]);
  });

  it("Band: voll im Pool-Kern (5–8 m Pool-Zoom), 0 ab 16 m — fern-Cam/Overview bitgleich", () => {
    expect(poolWashBand(0)).toBe(1);
    expect(poolWashBand(6)).toBe(1); // Pool-Zoom-Cam: Boden 5–8 m
    expect(poolWashBand(POOL_WASH.nearM)).toBe(1);
    expect(poolWashBand(12)).toBeLessThan(1); // game-Cam-Nahrand: Bandauslauf
    expect(poolWashBand(POOL_WASH.farM)).toBe(0);
    expect(poolWashBand(22)).toBe(0); // fern-Cam: ERHALT bitgleich (GATE 2)
    expect(poolWashBand(60)).toBe(0); // Game-View-Fernkante
    expect(poolWashBand(100)).toBe(0); // Overview
  });

  it("Moor-Rampe unverändert (ERHALT flatgreen): NEAR/FAR 36/88, moorW bei 22 m noch 1", () => {
    // Der Pool-Auslass koppelt NUR an poolK — das Moor-Nahband selbst bleibt.
    expect(MOOR_NEAR_M).toBe(36);
    expect(MOOR_FAR_M).toBe(88);
    expect(moorNearWeight(22)).toBe(1); // fern-Cam liegt im Moor-Band, aber poolK = 0
  });

  it("Shader/TS-Drift-Schutz: TERRAIN_FRAG trägt poolK-Faktor, flatgreen-lumaK unangetastet", () => {
    const frag = TERRAIN_FRAG_SRC;
    // Hebel: multiplikativ, mean-neutral, bandbegrenzt (1:1 zu poolWashBand/POOL_WASH).
    expect(frag).toContain(
      `float poolK = uPoolAmt * (1.0 - smoothstep(${POOL_WASH.nearM.toFixed(2)}, ${POOL_WASH.farM.toFixed(2)}, moorDist));`,
    );
    expect(frag).toContain(
      "clamp(lumaSrc / max(lumaOut, 1e-4), 1.0 - uPoolClamp, 1.0 + uPoolClamp) / uPoolCenter",
    );
    // K2-R3 (AD-FAIL R2 "Value-Noise-Körnung klumpen"): Kiesel-Schwellwert-
    // Cluster in der PATH_MATERIAL-Pebble-Formel (9/33 Zyklen/m, Mix 0.65/0.35),
    // Band auf die lokale Verteilung bisektiert (pebMean ≈ 0,24), mean-neutral.
    expect(frag).toContain("float poolPebV = vnoise(vWorld.xz * 9.0) * 0.65 + vnoise(vWorld.xz * 33.0 + 17.3) * 0.35;");
    expect(frag).toContain("float poolPeb = smoothstep(uPoolPebLo, uPoolPebHi, poolPebV);");
    expect(frag).toContain("(1.0 + uPoolGrain * (uPoolPebMean - poolPeb))");
    // K2-R2 (AD-FAIL Chroma-Drift): Struktur wird LUMINANZ-ONLY injiziert — die
    // Chroma-Spanne (albedo − lumaOut, luma-0) bleibt exakt, keine Kanal-
    // Mitskalierung.
    expect(frag).toContain("albedo = vec3(lumaOut * poolF) + (albedo - vec3(lumaOut));");
    expect(frag).not.toContain("albedo *= mix(1.0, poolRel, poolK);");
    // ERHALT: FLATGREEN-Pin (boden-flatgreen) bleibt Zeile für Zeile.
    expect(frag).toContain("float lumaK = mix(lumaSrc / lumaTgt, 1.0, moorW);");
    // dbg4 (Center-Messung) MUSS vor dem uDbg > 2.5-Return liegen (sonst misst
    // die Probe die Pfadmaske — Befund suche1).
    expect(frag.indexOf("uDbg > 3.5")).toBeLessThan(frag.indexOf("uDbg > 2.5"));
  });
});
