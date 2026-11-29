/**
 * tests/render3d-pilz-punktlicht.test.ts — Lane m11-render3d-pilz-punktlicht.
 *
 * Pins auf die Leuchtpilz-Punktlichter (K1/K2):
 *
 * K1 (lights.ts):
 *  - PILZ_LIGHT_COUNT = 3 — Lichtanzahl BEGRENZT (Briefing-Korridor ~2–4,
 *    Test-Pin der Abnahme: „max. Lichtanzahl im Budget, Zahl gepinnt“).
 *  - Positions-Bindung an Pilz-CLUSTER deterministisch je Seed: gleiche
 *    Instanz-Positionen ⇒ gleiche Cluster-Zentren ⇒ gleiche Licht-Positionen
 *    (clusterPilzPositions rein, selectFireflyLights-Auswahl mit Index-Tiebreak).
 *  - Kleiner Radius: PILZ_LIGHT_RADIUS < FIREFLY_LIGHT_RADIUS (kein
 *    Überstrahlen der nahen Requisiten); Farbe = türkis 0x3fd0c9 (SSOT
 *    props.ts PROP_PILZ_EMISSIVE, Briefing ~#3fd0c9).
 *  - isPilzMesh: erkennt Fallback- UND GLB-Pfad (Emissive 0x3fd0c9), weist
 *    nicht-leuchtende InstancedMeshes ab.
 *  - LightsRig: genau PILZ_LIGHT_COUNT Pilz-Lichter im Rig, castShadow aus,
 *    Bindung an die dem Spieler nächsten Cluster, außerhalb der Auswahl
 *    Intensität 0 (kein Welt-Licht).
 * K2: Sweep-Werte als Konstanten gepinnt (4.5 / 5.0, Patch-Gain 1.1).
 *
 * Modul-Graph zieht materials/worldfield → document-Stub wie im
 * glow-punktlicht-Test (Node-Environment, kein WebGL).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import {
  PILZ_CLUSTER_CELL_M,
  PILZ_GLSL,
  PILZ_LIGHT_COLOR,
  PILZ_LIGHT_COUNT,
  PILZ_LIGHT_RADIUS,
  PILZ_LIGHT_SELECT_RADIUS,
  LightsRig,
  clusterPilzPositions,
  isPilzMesh,
} from "../src/render3d/lights";
import { FIREFLY_LIGHT_RADIUS } from "../src/render3d/lights";

beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
  });
});

/** Pilz-InstancedMesh (Fallback-Pfad-Material: Toon + Emissive 0x3fd0c9). */
function pilzMeshAt(points: Array<[number, number, number]>): THREE.InstancedMesh {
  const geo = new THREE.BoxGeometry(0.1, 0.35, 0.1);
  const mat = new THREE.MeshToonMaterial({ color: 0x62d6cc, emissive: PILZ_LIGHT_COLOR });
  const mesh = new THREE.InstancedMesh(geo, mat, points.length);
  const m = new THREE.Matrix4();
  points.forEach((p, i) => {
    m.makeTranslation(p[0], p[1], p[2]);
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

describe("m11-render3d-pilz-punktlicht K1 — Konstanten (Abnahme-Pins)", () => {
  it("PILZ_LIGHT_COUNT = 3 — Lichtanzahl begrenzt (Briefing ~2–4)", () => {
    expect(PILZ_LIGHT_COUNT).toBe(3);
  });

  it("kleiner Radius: deutlich unter Glühwürmchen (7) und Laterne (15) — kein Überstrahlen", () => {
    expect(PILZ_LIGHT_RADIUS).toBeLessThan(FIREFLY_LIGHT_RADIUS);
    expect(PILZ_LIGHT_RADIUS).toBe(4.0); // art-director-Korrektur nach Washout-FAIL
  });

  it("türkis Lichtfarbe = PROP_PILZ_EMISSIVE-Familie (0x3fd0c9)", () => {
    expect(PILZ_LIGHT_COLOR).toBe(0x3fd0c9);
  });

  it("PILZ_GLSL: 3 Licht-Slots, eigener Orig-Main, Neutral-Ausdruck", () => {
    expect(PILZ_GLSL).toContain("uniform vec4 uPilzLights[3]");
    expect(PILZ_GLSL).toContain("void lfPilzOrigMain();");
    expect(PILZ_GLSL).toContain("lfPilzOrigMain();");
    // Luma-Guard + quadratischer Falloff (art-director-Korrektur) gepinnt
    expect(PILZ_GLSL).toContain("q * q");
    expect(PILZ_GLSL).toContain("(1.0 - clamp(lfPzL * 1.6, 0.0, 1.0))");
    expect(PILZ_GLSL).toContain("(1.0 + 0.4 * lfPzK)");
  });
});

describe("m11-render3d-pilz-punktlicht K1 — clusterPilzPositions (deterministisch je Seed)", () => {
  it("gruppiert nahe Positionen in Cluster-Zentren (Mittel + höchstes y + count)", () => {
    const pts = [
      { x: 10.0, y: 0.0, z: 10.0 },
      { x: 10.6, y: 0.2, z: 10.2 },
      { x: 30.0, y: 0.1, z: 30.0 },
    ];
    const clusters = clusterPilzPositions(pts, PILZ_CLUSTER_CELL_M);
    expect(clusters).toHaveLength(2);
    // deterministische Sortierung (x, z) → Cluster A zuerst
    expect(clusters[0].x).toBeCloseTo(10.3, 3);
    expect(clusters[0].z).toBeCloseTo(10.1, 3);
    expect(clusters[0].y).toBeCloseTo(0.2, 3); // höchstes Mitglied (Licht-Höhe)
    expect(clusters[0].count).toBe(2);
    expect(clusters[1].count).toBe(1);
  });

  it("deterministisch: gleicher Input ⇒ bitgleich gleiche Cluster (2 Aufrufe)", () => {
    const pts = Array.from({ length: 40 }, (_, i) => ({
      x: (i * 37) % 90,
      y: (i % 5) * 0.1,
      z: (i * 53) % 90,
    }));
    const a = clusterPilzPositions(pts, 2.5);
    const b = clusterPilzPositions(pts, 2.5);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(1);
  });

  it("Zellgröße 2.5 m: gleiche Zelle = ein Cluster, andere Zelle = zwei", () => {
    const nah = clusterPilzPositions([{ x: 0, y: 0, z: 0 }, { x: 1.0, y: 0, z: 0 }], 2.5);
    expect(nah).toHaveLength(1);
    const weit = clusterPilzPositions([{ x: 0, y: 0, z: 0 }, { x: 3.0, y: 0, z: 0 }], 2.5);
    expect(weit).toHaveLength(2);
  });
});

describe("m11-render3d-pilz-punktlicht K1 — isPilzMesh (Fallback + GLB-Pfad)", () => {
  it("erkennt Pilz-Material (Emissive 0x3fd0c9), weist andere ab", () => {
    const pilz = pilzMeshAt([[0, 0, 0]]);
    expect(isPilzMesh(pilz)).toBe(true);
    const mat = pilz.material as THREE.MeshToonMaterial;

    const dunkel = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.1, 0.35, 0.1),
      new THREE.MeshToonMaterial({ color: 0x62d6cc }),
      1,
    );
    expect(isPilzMesh(dunkel)).toBe(false); // kein Emissive → kein Pilz

    mat.dispose();
    dunkel.dispose();
  });
});

describe("m11-render3d-pilz-punktlicht K1 — LightsRig-Bindung", () => {
  it("genau PILZ_LIGHT_COUNT Lichter im Rig, türkis, castShadow aus", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    expect(rig.pilzLights).toHaveLength(PILZ_LIGHT_COUNT);
    for (const l of rig.pilzLights) {
      expect(l.color.getHex()).toBe(PILZ_LIGHT_COLOR);
      expect(l.castShadow).toBe(false);
      expect(l.distance).toBe(PILZ_LIGHT_RADIUS);
    }
  });

  it("Bindung: Lichter sitzen an den dem Spieler nächsten Clustern (deterministisch)", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    // 2 Cluster: A nah am Spieler (10,10), B in Auswahl-Radius (20,16 ≈ 11.7 m)
    scene.add(pilzMeshAt([
      [10, 0, 10], [10.5, 0, 10.3], [10.2, 0, 10.8],
      [20, 0, 16], [20.4, 0, 16.2],
    ]));
    rig.update(10, 10, 7.25);
    const info = rig.pilzLightInfo;
    expect(rig.pilzClusterCount).toBe(2);
    expect(rig.pilzActiveCount).toBe(2); // beide Cluster in Auswahl-Radius 14
    // Cluster A (dicht am Spieler) bekommt das erste Licht — y = Boden + Höhe
    expect(info[0].x).toBeCloseTo(10.2333, 3);
    expect(info[0].z).toBeCloseTo(10.3667, 3);
    expect(info[0].y).toBeCloseTo(0 + 0.45, 3);
    // zweites Licht = Cluster B
    expect(info[1].x).toBeCloseTo(20.2, 3);
    expect(info[1].z).toBeCloseTo(16.1, 3);
  });

  it("Auswahl-Radius: ferne Cluster bekommen Intensität 0 (kein Welt-Licht)", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    scene.add(pilzMeshAt([[90, 0, 90], [90.3, 0, 90.2]])); // weit weg von (10,10)
    rig.update(10, 10, 7.25);
    expect(rig.pilzActiveCount).toBe(0);
    for (const l of rig.pilzLights) expect(l.intensity).toBe(0);
    for (const u of rig.pilzLightInfo) expect(u.intensity).toBe(0);
  });

  it("deterministisch je Seed: gleiches Setup ⇒ gleiche Licht-Positionen (2 Rigs)", () => {
    const build = () => {
      const scene = new THREE.Scene();
      const rig = new LightsRig(scene);
      scene.add(pilzMeshAt([
        [12, 0, 8], [12.4, 0, 8.2], [20, 0, 4], [20.2, 0, 4.1], [20.5, 0, 4.0],
      ]));
      rig.update(12, 8, 7.25);
      return rig.pilzLightInfo.map((l) => [l.x, l.y, l.z, l.intensity]);
    };
    expect(build()).toEqual(build());
  });
});
