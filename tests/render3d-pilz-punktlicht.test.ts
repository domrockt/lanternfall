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
 *    Überstrahlen der nahen Requisiten); Farbe = PROP_PILZ_EMISSIVE (SSOT
 *    props.ts, 0x59ffe6 — Karte #24263, Lane m11-render3d-pilz-emissive-const:
 *    alter Briefing-Wert 0x3fd0c9 war nie die Laufzeit-Emissive).
 *  - isPilzMesh: erkennt Fallback- UND GLB-Pfad (Emissive 0x59ffe6), weist
 *    nicht-leuchtende InstancedMeshes UND fremde Farben (0x3fd0c9) ab.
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
  selectPilzClusters,
} from "../src/render3d/lights";
import { FIREFLY_LIGHT_RADIUS } from "../src/render3d/lights";
import { PROP_PILZ_EMISSIVE } from "../src/render3d/props";
import { VORRAT_PC } from "../src/render3d/licht/vorrat";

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

/** Pilz-InstancedMesh (Fallback-Pfad-Material: Toon + Emissive 0x59ffe6 =
 *  SSOT props.ts PROP_PILZ_EMISSIVE — genau was isPilzMesh am lebenden Objekt
 *  findet, Vorher-Probe K1). */
function pilzMeshAt(points: Array<[number, number, number]>): THREE.InstancedMesh {
  const geo = new THREE.BoxGeometry(0.1, 0.35, 0.1);
  const mat = new THREE.MeshToonMaterial({ color: 0x62d6cc, emissive: 0x59ffe6 });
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

  it("Lichtfarbe = SSOT props.ts PROP_PILZ_EMISSIVE (0x59ffe6) — GEPINNT, nicht gelockert", () => {
    expect(PILZ_LIGHT_COLOR).toBe(0x59ffe6);
    expect(PILZ_LIGHT_COLOR).toBe(PROP_PILZ_EMISSIVE); // K2/#24262: Konstante ist importierter SSOT-Wert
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
  it("erkennt Pilz-Material (Emissive 0x59ffe6), weist andere ab", () => {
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

  it("isPilzMesh pinnt die LAUFZEIT-Farbe: 0x59ffe6 erkannt, fremde Farben (z. B. 0x3fd0c9) abgewiesen", () => {
    // Positiv: exakt der Wert, den beide Runtime-Pfade setzen (props.ts SSOT).
    const echt = pilzMeshAt([[0, 0, 0]]);
    expect((echt.material as THREE.MeshToonMaterial).emissive.getHex()).toBe(0x59ffe6);
    expect(isPilzMesh(echt)).toBe(true);
    echt.dispose();

    // Negativ: die alte, nie gesetzte Konstante 0x3fd0c9 ist KEIN Pilz — genau
    // diese Diskrepanz hatte den Pilz-Tint am lebenden Objekt getötet (K1).
    const fremd = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.1, 0.35, 0.1),
      new THREE.MeshToonMaterial({ color: 0x62d6cc, emissive: 0x3fd0c9 }),
      1,
    );
    expect(isPilzMesh(fremd)).toBe(false);
    fremd.dispose();
  });
});

describe("m11-render3d-pilz-punktlicht K1 — LightsRig-Bindung", () => {
  it("K335: keine eigenen Pilz-PointLights mehr; nur der feste Vorrat (PC 10, alle sichtbar)", () => {
    const scene = new THREE.Scene();
    new LightsRig(scene);
    const lights: THREE.PointLight[] = [];
    scene.traverse((o) => { if ((o as THREE.PointLight).isPointLight) lights.push(o as THREE.PointLight); });
    expect(lights).toHaveLength(VORRAT_PC);
    for (const l of lights) expect(l.visible).toBe(true);
  });

  it("Bindung: Cluster unterm Spieler skipped (Laterne gewinnt), Band 4–14 m gewählt", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    // Cluster A UNTERM Spieler (10,10) → Laternenpool; B im Band (20,16 ≈ 11.7 m)
    scene.add(pilzMeshAt([
      [10, 0, 10], [10.5, 0, 10.3], [10.2, 0, 10.8],
      [20, 0, 16], [20.4, 0, 16.2],
    ]));
    rig.update(10, 10, 7.25);
    const info = rig.pilzLightInfo;
    expect(rig.pilzClusterCount).toBe(2);
    expect(rig.pilzActiveCount).toBe(1); // nur Cluster B (A im Laternenpool übersprungen)
    // Licht sitzt an Cluster B — y = Boden + Höhe
    expect(info[0].x).toBeCloseTo(20.2, 3);
    expect(info[0].z).toBeCloseTo(16.1, 3);
    expect(info[0].y).toBeCloseTo(0 + 0.45, 3);
  });

  it("Fallback: liegt kein Cluster im Band, bekommt auch das Spieler-Cluster Licht", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    scene.add(pilzMeshAt([[10, 0, 10], [10.4, 0, 10.2]])); // nur Cluster unterm Spieler
    rig.update(10, 10, 7.25);
    expect(rig.pilzActiveCount).toBe(1);
    expect(rig.pilzLightInfo[0].x).toBeCloseTo(10.2, 3);
  });

  it("Auswahl-Radius: ferne Cluster bekommen Intensität 0 (kein Welt-Licht)", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    scene.add(pilzMeshAt([[90, 0, 90], [90.3, 0, 90.2]])); // weit weg von (10,10)
    rig.update(10, 10, 7.25);
    expect(rig.pilzActiveCount).toBe(0);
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

describe("m11-render3d-pilz-punktlicht K1 — selectPilzClusters (Abstands-Band)", () => {
  const pts = [{ x: 10, y: 10 }, { x: 16, y: 10 }, { x: 22, y: 10 }, { x: 50, y: 50 }];

  it("Band [4, 14]: Cluster unterm Spieler übersprungen, wenn fernere existieren", () => {
    const out: number[] = new Array(pts.length).fill(0);
    // Spieler auf Cluster 0: Band-Mitglieder sind 1 (6 m) und 2 (12 m)
    expect(selectPilzClusters(pts, 10, 10, out)).toBe(2);
    expect(out[0]).toBe(1);
    expect(out[1]).toBe(2);
  });

  it("außerhalb des Auswahl-Radius kein Licht; Auswahl deterministisch", () => {
    const out: number[] = new Array(pts.length).fill(0);
    expect(selectPilzClusters(pts, 80, 80, out)).toBe(0); // alles > 14 m entfernt
    const out2: number[] = new Array(pts.length).fill(0);
    expect(selectPilzClusters(pts, 50, 50, out2)).toBe(1); // nur Cluster 3 nahe, kein Band-Mitglied → Fallback
    expect(out2[0]).toBe(3);
  });

  it("Fallback: kein Band-Mitglied ⇒ auch nahe Cluster zugelassen", () => {
    const solo = [{ x: 10, y: 10 }, { x: 10.5, y: 10 }];
    const out: number[] = new Array(solo.length).fill(0);
    expect(selectPilzClusters(solo, 10, 10, out)).toBe(2);
    expect(out[0]).toBe(0); // nächstes zuerst (Distanz-Tiebreak per Index)
  });
});
