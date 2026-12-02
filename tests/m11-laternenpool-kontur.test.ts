/**
 * Lane m11-render3d-laternenpool-kontur — Vertrag fuer den Kanten-Dither.
 *
 * Befund (K0 + AD R2): die Aussenkante des Laternen-Lichtpools ist eine harte
 * Isolinie der 3-stufigen Toon-Baender (`lfToonBand3` in `lfToonPool`,
 * lights.ts patchTerrainBandsSource) und liest als Treppe. Der Fix ordnet die
 * Band-Schwelle um einen Bayer-4x4-Wert aus der WELTPOSITION (±0,08 m,
 * 24 Zellen/m) — gestippelter Saum statt Treppe, zwischen Frames stabil.
 *
 * Der Test pinnt:
 *  (a) der gepatchte GLSL traegt den Dither (Bayer-Helfer + ±0,16-m-Term,
 *      Quelle ausschliesslich `world.xz`, KEIN Zeitterm ⇒ kein Flackern),
 *  (b) Bayer 4x4 ist eine Permutation von 0..15 (gleichverteilt, kein Bias),
 *  (c) Amplitude bleibt im Radius-Budget der Lane (±0,15 m) und wirkt
 *      zellweise (Nachbarn 5 cm auseinander liegen nicht auf demselben Wert),
 *  (d) Ring-Stufen (0.05/0.20/0.42) und Gain (2.45) sind unveraendert.
 */
import { describe, it, expect } from "vitest";
import {
  TOON_BAND_THRESHOLDS,
  TOON_POOL_GAIN,
  TOON_POOL_RADIUS_M,
} from "../src/render3d/materials";
import {
  POOL_EDGE_DITHER_CELLS_PER_M,
  POOL_EDGE_DITHER_M,
  patchTerrainBandsSource,
  poolEdgeBayer4,
  poolEdgeDitherOffset,
} from "../src/render3d/lights";

/** Synthetischer TERRAIN_FRAG mit genau den vier Ankern aus worldfield.ts. */
const TERRAIN_SRC = `
uniform vec3 uLanternPos;
const float LANTERN_MULT = 2.10;
float lanternTerm(vec3 world) {
  float rho = length(world.xz);
  return 1.0 - rho;
}
vec3 terrainLit(vec3 albedo, vec3 world, vec3 n) {
  float d = 0.5; float mid = 0.5; float low = 0.3;
  float ramp = d > 0.35 ? 1.0 : (d > 0.05 ? mid : low);
  float lant = lanternTerm(world);
  float light = ramp * mix(1.0, LANTERN_MULT, pow(clamp(lant, 0.0, 1.0), LANTERN_SHAPE));
  vec3 warm = mix(vec3(0.1), vec3(0.9), clamp(lant * 1.4, 0.0, 1.0));
  return albedo * light * warm;
}
void main() { gl_FragColor = vec4(terrainLit(vec3(1.0), vec3(0.0), vec3(0.0, 1.0, 0.0)), 1.0); }
`;

const patched = patchTerrainBandsSource(TERRAIN_SRC);

describe("m11-laternenpool-kontur — (a) Dither im gepatchten GLSL", () => {
  it("patcht weiterhin (Anker intakt) und traegt den Bayer-Kanten-Dither", () => {
    expect(patched).not.toBeNull();
    const s = patched as string;
    // Bayer-Helfer + Anwendung im Pool-Term.
    expect(s).toContain("float lfToonBayer4(vec2 wp)");
    expect(s).toContain("lfToonBayer4(world.xz * 24.0)");
    expect(s).toContain("* 0.16");
    // Nur Weltposition als Quelle: kein Zeit-/Frame-Uniform im Dither-Ausdruck.
    const line = s.split("\n").find((l) => l.includes("lfToonBayer4(world.xz")) ?? "";
    expect(line).not.toMatch(/uTime|iTime|lfTime|uFrame|frameCount/);
    // Dither sitzt auf dem Radius (dh), VOR att/ndl — nicht auf der Ringfarbe.
    expect(s).toMatch(/dh = max\(0\.0, dh \+ \(lfToonBayer4/);
  });

  it("Dither-Gitter und -Amplitude sind die gepinnten Konstanten", () => {
    expect(POOL_EDGE_DITHER_CELLS_PER_M).toBe(24);
    expect(POOL_EDGE_DITHER_M).toBe(0.08);
    expect((patched as string)).toContain("24.0");
    expect((patched as string)).toContain("0.16");
  });
});

describe("m11-laternenpool-kontur — (b) Bayer 4x4 ist gleichverteilt", () => {
  it("liefert jede Ziffer 0..15 genau einmal (Permutation, kein Bias)", () => {
    const seen = new Set<number>();
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) seen.add(Math.round(poolEdgeBayer4(x, y) * 16));
    }
    expect(seen.size).toBe(16);
    expect([...seen].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 16 }, (_, i) => i),
    );
  });

  it("Mittelwert liegt bei ~0,5 (keine Verschiebung des Ring-Radius)", () => {
    let sum = 0;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) sum += poolEdgeBayer4(x, y);
    expect(sum / 16).toBeCloseTo(0.46875, 5); // 0..15/16
    // Bias des Offsets bleibt im Millimeterbereich (<< Radius-Toleranz 0,15 m).
    expect(Math.abs((sum / 16 - 0.5) * 2 * POOL_EDGE_DITHER_M)).toBeLessThan(0.01);
  });
});

describe("m11-laternenpool-kontur — (c) Amplitude, Zellwirkung, Frames-Stabilitaet", () => {
  it("Offset bleibt im Radius-Budget der Lane (±0,15 m) und wirkt ueberhaupt", () => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < 400; i++) {
      const v = poolEdgeDitherOffset(i * 0.037 - 7.3, i * 0.053 - 5.1);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    expect(lo).toBeGreaterThanOrEqual(-POOL_EDGE_DITHER_M - 1e-9);
    expect(hi).toBeLessThanOrEqual(POOL_EDGE_DITHER_M + 1e-9);
    expect(hi - lo).toBeGreaterThan(POOL_EDGE_DITHER_M);
    expect(POOL_EDGE_DITHER_M).toBeLessThanOrEqual(0.15);
  });

  it("Nachbarn im Zellmass (5 cm) liegen nicht durchgehend auf demselben Wert", () => {
    let changes = 0;
    for (let i = 0; i < 200; i++) {
      const a = poolEdgeDitherOffset(i * 0.05, 0.5);
      const b = poolEdgeDitherOffset(i * 0.05 + 0.05, 0.5);
      if (a !== b) changes++;
    }
    expect(changes).toBeGreaterThan(100);
  });

  it("ist deterministisch (gleiche Weltposition ⇒ gleicher Offset, kein Zeitterm)", () => {
    expect(poolEdgeDitherOffset(12.34, -5.67)).toBe(poolEdgeDitherOffset(12.34, -5.67));
  });
});

describe("m11-laternenpool-kontur — (d) Look unveraendert", () => {
  it("Ring-Schwellen, Pool-Radius und Gain sind bytegleich zum Vertrag", () => {
    expect([...TOON_BAND_THRESHOLDS]).toEqual([0.05, 0.2, 0.42]);
    expect(TOON_POOL_RADIUS_M).toBe(5.4);
    expect(TOON_POOL_GAIN).toBe(2.45);
    const s = patched as string;
    expect(s).toContain(
      `lfToonBand3(att * att * (0.35 + 0.65 * ndl), ${TOON_BAND_THRESHOLDS.map((v) => v.toFixed(2)).join(", ")})`,
    );
    expect(s).toContain(`mix(1.0, ${TOON_POOL_GAIN.toFixed(2)}, lfToonPool(world, n))`);
    expect(s.split("void main()").length).toBe(TERRAIN_SRC.split("void main()").length);
  });
});
