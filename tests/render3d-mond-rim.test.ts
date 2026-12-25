/**
 * tests/render3d-mond-rim.test.ts — Lane m11-render3d-mond-rim-modul (K4).
 *
 * Gepinnter Vertrag des Mond-Rim-Moduls (createMoonRim/MoonRimLayer in
 * src/render3d/eliteRim.ts, Zielbild F7/F8 „kühle Mondkanten"):
 * 1. Rein-Funktionen als Shader-Spaltbild: moonRimEdgeWeight (Richtung,
 *    Schattseite exakt 0, topBias), moonRimDistanceFade (Nah/Fern/Klemm),
 *    moonRimNormalize.
 * 2. API-Vertrag: createMoonRim-Optionen (Farbe/Richtung/Intensität/Edge/
 *    TopBias/Distanz-Gewichtung landen in den Uniforms/Params), Kapazitäts-
 *    Klemme, writeInstance, allokationsfreies update (ohne und mit Kamera),
 *    instanceCount = 0 → kein Draw (geo.instanceCount 0).
 * 3. Elite-Pfad UNVERÄNDERT: die Elite-Konstanten sind gepinnt (Regression —
 *    die Mond-Rim-Sektion ist eine reine Ergänzung, der Elite-Pfad bitgleich).
 * Kein WebGL: die Layer-Konstruktion baut nur three-Objekte (Geometrie/
 * Material/Uniforms) — render-frei testbar (Muster tests/render3d-elite-rim.test.ts).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { C, PAL } from "../src/palette";
import {
  MOON_RIM_CAPACITY,
  MOON_RIM_COLOR,
  MOON_RIM_DIR_SOURCE,
  MOON_RIM_DISTANCE_FAR,
  MOON_RIM_DISTANCE_NEAR,
  MOON_RIM_EDGE,
  MOON_RIM_GAIN,
  MOON_RIM_INTENSITY,
  MOON_RIM_TOP_BIAS,
  createMoonRim,
  moonRimDistanceFade,
  moonRimEdgeWeight,
  moonRimNormalize,
} from "../src/render3d/eliteRim";
import {
  ELITE_RIM_ALPHA_MIN,
  ELITE_RIM_COLOR,
  ELITE_RIM_DENSITY_FULL,
  ELITE_RIM_DENSITY_GAIN_MUL,
  ELITE_RIM_DENSITY_PULSE_AMP_MUL,
  ELITE_RIM_DENSITY_START,
  ELITE_RIM_INTENSITY as ELITE_INT,
  ELITE_RIM_PULSE_MIN,
  ELITE_RIM_SIL_GAIN,
} from "../src/render3d/eliteRim";

const MOON = moonRimNormalize(MOON_RIM_DIR_SOURCE);

describe("mond-rim: Rein-Funktionen (Shader-Spaltbild)", () => {
  it("moonRimNormalize: Default-Mondrichtung = lights.ts MOON_DIR (NW, oben links), normiert", () => {
    const [x, y, z] = MOON;
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6);
    // Richtung bleibt die lights.ts-Mondrichtung (Dot ≈ 1 mit der Quelle).
    const l = Math.hypot(...MOON_RIM_DIR_SOURCE);
    const dot =
      (x * MOON_RIM_DIR_SOURCE[0] + y * MOON_RIM_DIR_SOURCE[1] + z * MOON_RIM_DIR_SOURCE[2]) / l;
    expect(dot).toBeGreaterThan(0.9999);
    // Flacher NW-Mond: X-Komponente dominiert horizontal, Y positiv („von oben“).
    expect(Math.abs(x)).toBeGreaterThan(Math.abs(y));
    expect(y).toBeGreaterThan(0);
  });

  it("moonRimNormalize: Nullvektor → sicherer Fallback +Z (kein NaN)", () => {
    expect(moonRimNormalize([0, 0, 0])).toEqual([0, 0, 1]);
  });

  it("moonRimEdgeWeight: mondseitiger Offset voll, Schattseite EXAKT 0 (aus der Dunkelheit)", () => {
    // Mond zeigt nach (−0.8, +0.3, −0.52): Offset Richtung Mond → w ≈ 1
    // (dot 0.7998 + topBias·0, Ramp geklemmt).
    expect(moonRimEdgeWeight(-1, 0, 0, ...MOON)).toBeGreaterThan(0.99);
    // Gegenrichtung → exakt 0 (kein Leuchten auf der Schattseite).
    expect(moonRimEdgeWeight(1, 0, 0, ...MOON)).toBe(0);
    expect(moonRimEdgeWeight(0, -1, 0, ...MOON)).toBe(0); // von unten
    // senkrecht (+(0,1,0)): dot = MOON_y, + topBias (ny = 1) → unter Sättigung.
    const up = moonRimEdgeWeight(0, 1, 0, ...MOON);
    expect(up).toBeCloseTo(Math.min(1, (MOON[1] + MOON_RIM_TOP_BIAS) / MOON_RIM_EDGE), 5);
  });

  it("moonRimEdgeWeight: linearer Ramp bis edge, Sättigung bei 1", () => {
    // Offset-Richtung mit dot ≈ 0.35 zur Mondrichtung (unter der Sättigung
    // edge, ohne y-Anteil → kein topBias): Richtung (−1, −1, 0) normiert.
    const n = Math.SQRT2;
    const w = moonRimEdgeWeight(-1, -1, 0, ...MOON);
    const dExpect = (MOON[0] * -1 + MOON[1] * -1) / n; // ny < 0 → kein Bias
    expect(dExpect).toBeGreaterThan(0);
    expect(w).toBeCloseTo(Math.min(1, dExpect / MOON_RIM_EDGE), 5);
    expect(w).toBeLessThan(1);
    // sehr langer Offset in Mondrichtung → geklemmt auf 1
    expect(moonRimEdgeWeight(-5, 0, 0, ...MOON)).toBe(1);
  });

  it("moonRimEdgeWeight: topBias gewichtet Oberkanten zusätzlich (Mond von oben)", () => {
    const without = moonRimEdgeWeight(0, 1, 0, ...MOON, MOON_RIM_EDGE, 0);
    const withBias = moonRimEdgeWeight(0, 1, 0, ...MOON, MOON_RIM_EDGE, MOON_RIM_TOP_BIAS);
    expect(withBias).toBeGreaterThan(without);
    // Bias wirkt nur auf positive y-Anteile: von unten keine Verstärkung.
    expect(moonRimEdgeWeight(0, -1, 0, ...MOON, MOON_RIM_EDGE, MOON_RIM_TOP_BIAS)).toBe(0);
  });

  it("moonRimEdgeWeight: Null-Offset → 0 (kein NaN)", () => {
    expect(moonRimEdgeWeight(0, 0, 0, ...MOON)).toBe(0);
  });

  it("moonRimDistanceFade: Nahband voll, Fernband 0, linear dazwischen, geklemmt", () => {
    expect(moonRimDistanceFade(MOON_RIM_DISTANCE_NEAR)).toBe(1);
    expect(moonRimDistanceFade(MOON_RIM_DISTANCE_FAR)).toBe(0);
    expect(moonRimDistanceFade(MOON_RIM_DISTANCE_FAR + 50)).toBe(0);
    expect(moonRimDistanceFade(1)).toBe(1);
    const mid = moonRimDistanceFade((MOON_RIM_DISTANCE_NEAR + MOON_RIM_DISTANCE_FAR) / 2);
    expect(mid).toBeCloseTo(0.5, 5);
    // degenerates Fenster → harte Stufe an nearM (kein NaN)
    expect(moonRimDistanceFade(3, 4, 4)).toBe(1);
    expect(moonRimDistanceFade(5, 4, 4)).toBe(0);
  });
});

describe("mond-rim: API-Vertrag createMoonRim/MoonRimLayer", () => {
  it("Defaults: #a8bfff linear, lights-MOON_DIR, Konstanten in Params/Uniforms", () => {
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene);
    expect(rim.capacity).toBe(MOON_RIM_CAPACITY);
    // Uniforms: Farbe = palTripleLinear(0xa8bfff) — pow 2.2 (Encoding-Vertrag)
    const u = (rim as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms;
    const col = u.uColor.value as THREE.Vector3;
    const lin = (h: number) => Math.pow(((h >> 16) & 255) / 255, 2.2);
    expect(col.x).toBeCloseTo(lin(MOON_RIM_COLOR), 5);
    // Richtung = normierte MOON_RIM_DIR_SOURCE
    const dir = u.uMoonDir.value as THREE.Vector3;
    const n = Math.hypot(...MOON_RIM_DIR_SOURCE);
    expect(dir.x).toBeCloseTo(MOON_RIM_DIR_SOURCE[0] / n, 5);
    expect(dir.y).toBeCloseTo(MOON_RIM_DIR_SOURCE[1] / n, 5);
    expect(dir.z).toBeCloseTo(MOON_RIM_DIR_SOURCE[2] / n, 5);
    expect(rim.params).toEqual({
      intensity: MOON_RIM_INTENSITY,
      gain: MOON_RIM_GAIN,
      edge: MOON_RIM_EDGE,
      topBias: MOON_RIM_TOP_BIAS,
    });
    // Slab liegt VOR den Requisiten im Order-Sinn, addon zum Elite-Rim (1.5)
    const mesh = rim.group.children[0] as THREE.Mesh;
    expect(mesh.renderOrder).toBe(1.45);
    expect(mesh.frustumCulled).toBe(false);
    expect((mesh.material as THREE.ShaderMaterial).blending).toBe(THREE.AdditiveBlending);
    expect((mesh.material as THREE.ShaderMaterial).depthWrite).toBe(false);
    scene.clear();
  });

  it("Optionen: dir/color/intensity/edge/topBias/distanceFade/capacity werden übernommen", () => {
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene, {
      dir: [2, 0, 0],
      color: 0xff8800,
      intensity: 0.9,
      edge: 0.4,
      topBias: 0,
      distanceFade: { near: 2, far: 20 },
      capacity: 8,
    });
    expect(rim.capacity).toBe(8);
    const u = (rim as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms;
    expect((u.uMoonDir.value as THREE.Vector3).x).toBe(1);
    expect((u.uMoonDir.value as THREE.Vector3).z).toBe(0);
    const col = u.uColor.value as THREE.Vector3;
    expect(col.x).toBeCloseTo(Math.pow(1, 2.2), 5); // 0xff → 1.0 linear
    expect(col.z).toBeCloseTo(0, 5);
    expect(u.uIntensity.value).toBe(0.9);
    expect(u.uEdge.value).toBe(0.4);
    expect(u.uTopBias.value).toBe(0);
    expect(u.uFadeNear.value).toBe(2);
    expect(u.uFadeFar.value).toBe(20);
    scene.clear();
  });

  it("Instanzen: writeInstance schreibt Zentrum+Ausdehnung, instanceCount klemmt auf Kapazität", () => {
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene, { capacity: 4 });
    rim.writeInstance(0, 1, 2, 3, 4, 5, 6);
    rim.writeInstance(3, -1, -2, -3, 0.5, 0.5, 0.5);
    expect(Array.from(rim.box.slice(0, 3))).toEqual([1, 2, 3]);
    expect(Array.from(rim.boxSize.slice(0, 3))).toEqual([4, 5, 6]);
    expect(Array.from(rim.box.slice(9, 12))).toEqual([-1, -2, -3]);
    // außerhalb der Kapazität → no-op (Array hat 4·3 Einträge, Index 12 existiert nicht)
    expect(rim.box.length).toBe(12);
    rim.writeInstance(4, 9, 9, 9, 9, 9, 9);
    expect(Array.from(rim.box)).not.toContain(9);
    rim.instanceCount = 2;
    expect(rim.instanceCount).toBe(2);
    rim.instanceCount = 99;
    expect(rim.instanceCount).toBe(4); // Klemme
    rim.instanceCount = -3;
    expect(rim.instanceCount).toBe(0); // Klemme unten
    scene.clear();
  });

  it("update: schreibt Params in Uniforms, Instanz-Zahl in die Geometrie (ohne WebGL)", () => {
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene, { capacity: 4 });
    rim.writeInstance(0, 0, 0, 0, 1, 1, 1);
    rim.writeInstance(1, 1, 1, 1, 1, 1, 1);
    rim.instanceCount = 2;
    rim.params.intensity = 0.33;
    rim.params.gain = 1.2;
    rim.update(); // Test-Pfad ohne Kamera
    const u = (rim as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms;
    expect(u.uIntensity.value).toBe(0.33);
    expect(u.uGain.value).toBe(1.2);
    expect(rim.metrics.instances).toBe(2);
    const mesh = rim.group.children[0] as THREE.Mesh;
    const geo = mesh.geometry as THREE.InstancedBufferGeometry;
    expect(geo.instanceCount).toBe(2);
    // mit Kamera: Kameraposition für die Distanz-Gewichtung
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(3, 4, 5);
    cam.updateMatrixWorld();
    rim.update(cam);
    expect((u.uCamPos.value as THREE.Vector3).toArray()).toEqual([3, 4, 5]);
    scene.clear();
  });
});

describe("mond-rim: Elite-Pfad unverändert (bitgleich — gepinnte Regression)", () => {
  it("Elite-Konstanten sind durch die Mond-Rim-Ergänzung nicht berührt", () => {
    expect(ELITE_RIM_COLOR).toBe(PAL[C.flameBright]);
    expect(ELITE_RIM_SIL_GAIN).toBe(1.15);
    expect(ELITE_INT).toBe(0.7);
    expect(ELITE_RIM_ALPHA_MIN).toBe(0.15);
    expect(ELITE_RIM_PULSE_MIN).toBe(0.85);
    expect(ELITE_RIM_DENSITY_START).toBe(120);
    expect(ELITE_RIM_DENSITY_FULL).toBe(320);
    expect(ELITE_RIM_DENSITY_GAIN_MUL).toBe(0.85);
    expect(ELITE_RIM_DENSITY_PULSE_AMP_MUL).toBe(0.4);
  });
});
