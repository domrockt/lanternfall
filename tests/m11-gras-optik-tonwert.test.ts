/**
 * Lane m11-render3d-gras-optik-tonwert — K1/K2/K3-Vertrag.
 *
 * Der art-director hatte die Gras-Ebene mit 3,5/5 (Untergrenze) bewertet:
 * „flaechiger gruener Teppich", keine Lichtantwort. Diese Tests pinnen die
 * drei Hebel aus `src/render3d/grass.ts`, damit sie nicht wieder verschwinden:
 *
 * 1. Determinismus: zwei Bauten liefern identische Instanz-Transforms und
 *    identische Ton-/Sway-Attribute (Hash aus der Zelle, kein Math.random).
 * 2. Streuung: Ton/Sway/Hoehe liegen in ihren Grenzen UND streuen wirklich
 *    (sonst waere der Teppich zurueck).
 * 3. Laternen-Gradient-Vorzeichen: innen heller + warm, aussen dunkler + kuehl
 *    (numerischer Zwilling zum Fragment; Schaderseite wird mitgepinnt).
 * 4. Budget: Instanzen bleiben bei GRASS_MAX_INSTANCES, Geometrie unveraendert
 *    (keine neue Draw-Call-/Tris-Quelle durch die Streuung).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  createGrassField,
  GRASS_HEIGHT_MAX,
  GRASS_HEIGHT_MIN,
  GRASS_LANTERN_BANDS,
  GRASS_LANTERN_COOL,
  GRASS_LANTERN_GAIN,
  GRASS_LANTERN_WARM,
  GRASS_MAX_INSTANCES,
  GRASS_SWAY_MAX,
  GRASS_SWAY_MIN,
  GRASS_TONE_MAX,
  GRASS_TONE_MIN,
  grassHeightAt,
  grassHeightScale,
  grassLanternLightFactor,
  grassLanternTint,
  grassLanternZone,
  grassSwayAt,
  grassSwayScale,
  grassToneAt,
  grassToneScale,
} from "../src/render3d/grass";

type Field = ReturnType<typeof createGrassField>;

function buildField(seed = 1234): Field {
  const field = createGrassField({ clearing: { x: 48, z: 48 }, seed });
  field.update({ x: 48, z: 48 }, 0.5, { x: 48, y: 1.1, z: 48, gain: 1, radius: 5.6 }, true);
  return field;
}

/** Attribut-Puffer bis zur aktuell gezeichneten Instanzzahl. */
function attrArray(field: Field, name: string): number[] {
  const attr = field.mesh.geometry.getAttribute(name);
  return Array.from((attr.array as Float32Array).slice(0, field.count));
}

describe("Determinismus (K1/K3)", () => {
  it("zwei Bauten liefern identische Instanz-Transforms und Attribute", () => {
    const a = buildField();
    const b = buildField();
    expect(a.count).toBeGreaterThan(1000);
    expect(b.count).toBe(a.count);
    expect(Array.from(a.mesh.instanceMatrix.array.slice(0, a.count * 16)))
      .toEqual(Array.from(b.mesh.instanceMatrix.array.slice(0, b.count * 16)));
    expect(attrArray(a, "aTone")).toEqual(attrArray(b, "aTone"));
    expect(attrArray(a, "aSway")).toEqual(attrArray(b, "aSway"));
    expect(attrArray(a, "aVariant")).toEqual(attrArray(b, "aVariant"));
  });

  it("erneutes update() mit gleichen Eingaben schreibt dieselben Transforms", () => {
    const field = buildField();
    const first = Array.from(field.mesh.instanceMatrix.array.slice(0, field.count * 16));
    const tones = attrArray(field, "aTone");
    field.update({ x: 48, z: 48 }, 1.7, { x: 48, y: 1.1, z: 48, gain: 1, radius: 5.6 }, true);
    expect(field.count).toBe(tones.length);
    expect(Array.from(field.mesh.instanceMatrix.array.slice(0, field.count * 16))).toEqual(first);
    expect(attrArray(field, "aTone")).toEqual(tones);
  });

  it("Seed-Wechsel aendert die Streuung (kein konstanter Teppich-Ton)", () => {
    const a = buildField(1234);
    const b = buildField(4321);
    expect(attrArray(a, "aTone")).not.toEqual(attrArray(b, "aTone"));
  });
});

describe("Streuungs-Grenzen (K1/K3)", () => {
  it("Ton/Sway/Hoehe liegen in ihren Grenzen und streuen ueber den ganzen Bereich", () => {
    const xs: number[] = [];
    for (let i = 0; i < 900; i++) {
      const x = (i % 30) * 1.37;
      const z = Math.floor(i / 30) * 1.37;
      xs.push(x);
      const tone = grassToneAt(x, z, 1234);
      expect(tone).toBeGreaterThanOrEqual(0);
      expect(tone).toBeLessThan(1);
      const ts = grassToneScale(tone);
      expect(ts).toBeGreaterThanOrEqual(GRASS_TONE_MIN);
      expect(ts).toBeLessThanOrEqual(GRASS_TONE_MAX);
      const sway = grassSwayAt(x, z, 1234);
      expect(sway).toBeGreaterThanOrEqual(0);
      expect(sway).toBeLessThan(1);
      const ss = grassSwayScale(sway);
      expect(ss).toBeGreaterThanOrEqual(GRASS_SWAY_MIN);
      expect(ss).toBeLessThanOrEqual(GRASS_SWAY_MAX);
      const hs = grassHeightScale(grassHeightAt(x, z, 1234));
      expect(hs).toBeGreaterThanOrEqual(GRASS_HEIGHT_MIN);
      expect(hs).toBeLessThanOrEqual(GRASS_HEIGHT_MAX);
    }
    // Gleiche Koordinaten => gleicher Wert (Hash, kein Zufall).
    expect(grassToneAt(12.3, 7.9, 1234)).toBe(grassToneAt(12.3, 7.9, 1234));
    // Grenzen sind echte Grenzen (Klemmen).
    expect(grassToneScale(-5)).toBe(GRASS_TONE_MIN);
    expect(grassToneScale(5)).toBe(GRASS_TONE_MAX);
  });

  it("instanzierte Attribute streuen breit (std > 0.2, beide Enden belegt)", () => {
    const field = buildField();
    const tones = attrArray(field, "aTone");
    const sways = attrArray(field, "aSway");
    const std = (v: number[]): number => {
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
    };
    expect(std(tones)).toBeGreaterThan(0.2);
    expect(std(sways)).toBeGreaterThan(0.2);
    expect(Math.min(...tones)).toBeLessThan(0.15);
    expect(Math.max(...tones)).toBeGreaterThan(0.85);
  });

  it("Halmhoehe variiert je Cluster, XZ-Skalierung bleibt je Instanz gleich", () => {
    const field = buildField();
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    let minY = Infinity;
    let maxY = -Infinity;
    let sumY = 0;
    for (let i = 0; i < field.count; i++) {
      field.mesh.getMatrixAt(i, m);
      m.decompose(p, q, s);
      expect(s.x).toBeCloseTo(s.z, 5); // Kreuz-Quads bleiben quadratisch in XZ
      minY = Math.min(minY, s.y);
      maxY = Math.max(maxY, s.y);
      sumY += s.y;
    }
    const mean = sumY / field.count;
    expect((maxY - minY) / mean).toBeGreaterThan(0.3);
  });
});

describe("Laternen-Gradient (K2)", () => {
  const R = 5.6;

  it("Zone faellt monoton mit der Distanz und endet am Radius bei 0", () => {
    const near = grassLanternZone(0.5, R);
    const mid = grassLanternZone(2.0, R);
    const far = grassLanternZone(4.0, R);
    const outside = grassLanternZone(R + 0.5, R);
    expect(near).toBe(1);
    expect(near).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThanOrEqual(far);
    expect(outside).toBe(0);
  });

  it("Lichtfaktor innen > aussen (Vorzeichen des Gradienten)", () => {
    const inside = grassLanternLightFactor(1.0, R);
    const edge = grassLanternLightFactor(4.5, R);
    const outside = grassLanternLightFactor(R + 2, R);
    expect(inside).toBeGreaterThan(edge);
    expect(edge).toBeGreaterThanOrEqual(outside);
    expect(outside).toBe(1);
    expect(inside).toBeGreaterThan(GRASS_LANTERN_GAIN * 0.8);
  });

  it("Farbton innen warm (r hoch, b niedrig), aussen kuehl (b hoch)", () => {
    const inside = grassLanternTint(grassLanternZone(1.0, R));
    const outside = grassLanternTint(0);
    expect(inside.r).toBeGreaterThan(outside.r);
    expect(inside.b).toBeLessThan(outside.b);
    // Innen ist Rot der staerkste Kanal, aussen Blau.
    expect(inside.r).toBeGreaterThan(inside.g);
    expect(outside.b).toBeGreaterThan(outside.r);
  });

  it("Shader nutzt dieselben K2-Konstanten wie der numerische Zwilling", () => {
    const src = buildField().material.fragmentShader;
    expect(src).toContain(GRASS_LANTERN_BANDS.map((v) => v.toFixed(2)).join(", "));
    expect(src).toContain(GRASS_LANTERN_GAIN.toFixed(2));
    expect(src).toContain(GRASS_LANTERN_WARM.map((v) => v.toFixed(2)).join(", "));
    expect(src).toContain(GRASS_LANTERN_COOL.map((v) => v.toFixed(2)).join(", "));
    // K1-Streuung + K3-Sway haengen an Instanz-Attributen des EINEN Meshes.
    const geo = buildField().mesh.geometry;
    expect(geo.getAttribute("aTone")).toBeDefined();
    expect(geo.getAttribute("aSway")).toBeDefined();
    expect(buildField().mesh.count).toBeLessThanOrEqual(GRASS_MAX_INSTANCES);
  });
});
