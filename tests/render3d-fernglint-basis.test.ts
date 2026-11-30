/**
 * tests/render3d-fernglint-basis.test.ts — Lane m11-render3d-pilz-fernglint-basis.
 *
 * Pins den Distanz-Minimum-Glint (K2, AD-Must-fix #25874): Fern-Glints der
 * Leuchtpilze brauchen ab Distanz eine erkennbare Basis — sichtbare Quelle
 * (Glow-Sprite + Bodenscheibe) an der existierenden pilzLight-Bindung.
 * SSOT-Erhalt-Pins: PROP_PILZ_EMISSIVE 0x59ffe6 (keine Kopie), uPilzLights-
 * Kontrakt, gepinnte PointLight-Werte (fremde pilz-punktlicht-Lane).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  LightsRig,
  PILZ_BASE_DIST_GAIN,
  PILZ_BASE_MAX_SIZE_M,
  PILZ_BASE_MIN_SIZE_M,
  PILZ_BASE_OPACITY,
  PILZ_GLOW_DIST_GAIN,
  PILZ_GLOW_MAX_POOLS,
  PILZ_GLOW_MAX_SIZE_M,
  PILZ_GLOW_MIN_SIZE_M,
  PILZ_GLOW_OPACITY,
  PILZ_GLOW_RADIUS_M,
  PILZ_LIGHT_COLOR,
  makePilzGlowTexture,
  pilzBaseScaleAt,
  pilzGlowScaleAt,
} from "../src/render3d/lights";
import { PROP_PILZ_EMISSIVE } from "../src/props";

/** InstancedMesh mit Pilz-Material (Emissive = SSOT) — Muster isPilzMesh. */
function pilzMesh(count: number, positions: Array<[number, number, number]>): THREE.InstancedMesh {
  const mat = new THREE.MeshToonMaterial();
  mat.emissive = new THREE.Color(PILZ_LIGHT_COLOR);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.35, 0.2), mat, count);
  const m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    m.makeTranslation(positions[i][0], positions[i][1], positions[i][2]);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

describe("Distanz-Minimum-Glint (fernglint-basis)", () => {
  it("SSOT: Lichtfarbe ist PROP_PILZ_EMISSIVE (Import, keine Kopie)", () => {
    expect(PILZ_LIGHT_COLOR).toBe(PROP_PILZ_EMISSIVE);
    expect(PILZ_LIGHT_COLOR).toBe(0x59ffe6);
  });

  it("Glow-Skalierung: Distanz-Minimum — nah = MIN, fern wächst auf MAX, monoton", () => {
    expect(pilzGlowScaleAt(0)).toBe(PILZ_GLOW_MIN_SIZE_M);
    expect(pilzGlowScaleAt(200)).toBe(PILZ_GLOW_MAX_SIZE_M);
    // Fernband: ab ~MIN/GAIN bleibt die Quelle ≥ MIN (kein 2-px-Schrumpfen)
    for (let d = 0; d < 60; d += 2) {
      expect(pilzGlowScaleAt(d)).toBeGreaterThanOrEqual(PILZ_GLOW_MIN_SIZE_M);
      expect(pilzGlowScaleAt(d)).toBeLessThanOrEqual(PILZ_GLOW_MAX_SIZE_M);
      expect(pilzGlowScaleAt(d + 2)).toBeGreaterThanOrEqual(pilzGlowScaleAt(d));
    }
    // monoton wachsend bis zum Deckel
    expect(pilzGlowScaleAt(10)).toBeCloseTo(PILZ_GLOW_DIST_GAIN * 10, 6);
  });

  it("Bodenscheibe: gleicher Mechanismus, ≥ Glow-MIN, eigener Deckel", () => {
    expect(pilzBaseScaleAt(0)).toBe(PILZ_BASE_MIN_SIZE_M);
    expect(pilzBaseScaleAt(200)).toBe(PILZ_BASE_MAX_SIZE_M);
    expect(pilzBaseScaleAt(10)).toBeCloseTo(PILZ_BASE_DIST_GAIN * 10, 6);
    expect(PILZ_BASE_MIN_SIZE_M).toBeGreaterThanOrEqual(PILZ_GLOW_MIN_SIZE_M);
  });

  it("Glow-Textur: SSOT-Teal-Familie (hue der Bänder türkis), Alpha-Bänder + Dither-Saum", () => {
    const tex = makePilzGlowTexture();
    const data = tex.image.data as Uint8Array;
    const S = 32;
    const c = (S - 1) / 2;
    // Zentrum: heißester Bandkern — hue türkis (165–200°), sat ≥ 0.25
    const i = ((S >> 1) * S + (S >> 1)) * 4;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = (mx - mn) / mx;
    let hue = 60 * (2 + (b - r) / (mx - mn)); // max = grün-Kanal
    expect(hue).toBeGreaterThanOrEqual(160);
    expect(hue).toBeLessThanOrEqual(200);
    expect(sat).toBeGreaterThanOrEqual(0.25);
    // Rand: alpha 0 (kein Quadrat-Blob)
    const corner = (0 * S + 0) * 4;
    expect(data[corner + 3]).toBe(0);
    // Deckkraft-Knopf steckt in den Alpha-Bändern
    expect(data[i + 3]).toBe(Math.round(PILZ_GLOW_OPACITY * 255));
    expect(tex.magFilter).toBe(THREE.NearestFilter);
  });

  it("Rig: Cluster im Glow-Radius bekommen sichtbare Glow-Quelle + Basis in Distanz-Minimum-Größe", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    // Cluster A nah am Spieler (10 m), Cluster B fern (> Radius), gleiches Mesh.
    scene.add(pilzMesh(2, [[10, 0.2, 0], [PILZ_GLOW_RADIUS_M + 6, 0.2, 0]]));
    rig.update(0, 0, 1.0); // erster update-Aufruf = Bind-Fenster (bindAttempts 1)
    expect(rig.pilzClusterCount).toBe(2);
    expect(rig.pilzGlows.length).toBe(Math.min(2, PILZ_GLOW_MAX_POOLS));
    // Cluster A (10 m) sichtbar, Größe exakt aus dem Distanz-Minimum:
    const glow = rig.pilzGlows[0];
    const base = rig.pilzBases[0];
    expect(glow.visible).toBe(true);
    expect(base.visible).toBe(true);
    expect(glow.scale.x).toBeCloseTo(pilzGlowScaleAt(10), 5);
    expect(base.scale.x).toBeCloseTo(pilzBaseScaleAt(10), 5);
    // Glow über den Hüten, Basis flach auf dem Boden (Basis unterm Glint):
    expect(glow.position.y).toBeGreaterThan(0.4);
    expect(base.position.y).toBeLessThan(0.2);
    // Cluster B außerhalb des Glow-Radius: kein zweiter Pool, Pool-Slots versteckt
    let visible = 0;
    for (const g of rig.pilzGlows) if (g.visible) visible++;
    expect(visible).toBe(1);
  });

  it("Rig: außerhalb des Radius / ohne Cluster bleibt jede Quelle versteckt (Neutral-Vertrag)", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    rig.update(0, 0, 1.0); // keine Pilz-Meshes im Scene-Graph
    expect(rig.pilzClusterCount).toBe(0);
    expect(rig.pilzGlows.length).toBe(0);
    scene.add(pilzMesh(1, [[40, 0.2, 40]])); // fern jenseits des Radius
    rig.update(0, 0, 2.0);
    expect(rig.pilzClusterCount).toBe(1);
    for (const g of rig.pilzGlows) expect(g.visible).toBe(false);
    for (const b of rig.pilzBases) expect(b.visible).toBe(false);
  });

  it("Erhalt: gepinnte PointLight-Werte der pilz-punktlicht-Lane unangetastet", async () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    scene.add(pilzMesh(1, [[10, 0.2, 0]]));
    rig.update(0, 0, 1.0);
    expect(rig.pilzLights.length).toBe(3);
    expect(rig.pilzLights[0].distance).toBe(4.0); // art-director-Korrektur (fremder Pin)
    // Deckkraft-Knöpfe im Lantern-Muster (kein Fullbright)
    expect(PILZ_GLOW_OPACITY).toBeLessThan(1);
    expect(PILZ_BASE_OPACITY).toBeLessThan(1);
  });
});
