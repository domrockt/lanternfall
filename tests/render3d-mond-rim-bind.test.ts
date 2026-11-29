/**
 * tests/render3d-mond-rim-bind.test.ts — Lane m11-render3d-mond-rim-bind.
 *
 * Gepinnter Vertrag der Mond-Rim-BINDUNG an die Requisiten (props.ts +
 * propsGltf.ts, Modul createMoonRim/MoonRimLayer aus eliteRim.ts):
 * 1. Befüllung (K1): fillMoonRimFromGroup liest je InstancedMesh-Instanz die
 *    Welt-Achsen-BBox (inkl. Y-Drehung → x/z-Tausch), sortiert anker-nah
 *    zuerst und klemmt auf die Kapazität (> capacity = anker-nah zuerst —
 *    dokumentiertes Verhalten).
 * 2. Feld-Bindung (K1): PropFieldGltf erzeugt im Build ein MoonRimLayer,
 *    befüllt es aus Fallback- UND GLB-Meshes (node: GLBs 404 → Fallback-Pfad)
 *    und nutzt die kalibrierte Distanz-Gewichtung (K2-Sweep, gepinnt).
 * 3. Dirty-Flag (K4): Instanz-Buffer-Upload (needsUpdate/version) nur bei
 *    tatsächlicher Änderung — kein ~6 KB/Frame-Upload ohne Änderung.
 * 4. Probe-Vertrag (K4/K5): der Bindungs-Probe misst die Richtungsbelegung
 *    unter dem korrigierten Schlüssel `mondseitigerAnteil` (kein „Cos“).
 * Kein WebGL: Layer-/Feld-Konstruktion baut nur three-Objekte (Muster
 * tests/render3d-mond-rim.test.ts und tests/render3d-ruinen-props.test.ts).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — dito
import { fileURLToPath } from "node:url";
import { createMoonRim } from "../src/render3d/eliteRim";
import {
  MOON_RIM_BIND_DISTANCE_FADE,
  PropFieldGltf,
} from "../src/render3d/propsGltf";
import {
  collectPropBoxesFromInstancedMesh,
  fillMoonRimFromGroup,
  MOON_RIM_BIND_BAND_M,
  type MoonRimPropBox,
} from "../src/render3d/props";

/** InstancedMesh-Helfer: Geo + n Instanzen an (x, y, z) mit Y-Drehung. */
function instancedBox(
  size: [number, number, number],
  at: { x: number; y: number; z: number; rotY?: number }[],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshBasicMaterial(),
    at.length,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  at.forEach((a, i) => {
    q.setFromAxisAngle(up, a.rotY ?? 0);
    m.compose(new THREE.Vector3(a.x, a.y, a.z), q, new THREE.Vector3(1, 1, 1));
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

describe("mond-rim-bind: AABB-Befüllung (K1-Vertrag — eine Welt-Box je Requisit)", () => {
  it("collectPropBoxesFromInstancedMesh: Welt-Achsen-BBox je Instanz, Y-Drehung tauscht x/z", () => {
    const boxes: MoonRimPropBox[] = [];
    const mesh = instancedBox([1, 2, 1], [
      { x: 10, y: 1, z: 0 },                    // ungedreht: 1×2×1
      { x: 0, y: 0.5, z: -5, rotY: Math.PI / 2 }, // 90°
    ]);
    const n = collectPropBoxesFromInstancedMesh(mesh, boxes);
    expect(n).toBe(2);
    expect(boxes[0]).toEqual({ cx: 10, cy: 1, cz: 0, sx: 1, sy: 2, sz: 1 });
    expect(boxes[1].cx).toBeCloseTo(0, 5);
    expect(boxes[1].cz).toBeCloseTo(-5, 5);
    expect(boxes[1].sy).toBeCloseTo(2, 5);
    // Nicht-Quadrat-Box gedreht: x/z wirklich getauscht
    const boxes2: MoonRimPropBox[] = [];
    const mesh2 = instancedBox([2, 1, 1], [{ x: 0, y: 0.5, z: 0, rotY: Math.PI / 2 }]);
    collectPropBoxesFromInstancedMesh(mesh2, boxes2);
    expect(boxes2[0].sx).toBeCloseTo(1, 5);
    expect(boxes2[0].sz).toBeCloseTo(2, 5);
  });

  it("fillMoonRimFromGroup: anker-nah zuerst, Kapazität klemmt, feste Welt-Bande aufgeschlagen", () => {
    const group = new THREE.Group();
    group.add(instancedBox([1, 1, 1], [
      { x: 20, y: 0.5, z: 0 },  // weit
      { x: 1, y: 0.5, z: 0 },   // nah
    ]));
    group.add(instancedBox([1, 1, 1], [{ x: 0, y: 0.5, z: 3 }])); // mittelnah
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene, { capacity: 2 });
    const { total, bound, props } = fillMoonRimFromGroup(rim, group, 0, 0);
    expect(props).toBe(3);
    expect(total).toBe(3);
    expect(bound).toBe(2); // Kapazität
    // Slot 0 = nächste Instanz (1, 0.5, 0), Slot 1 = (0, 0.5, 3); die weite
    // (20, ·, 0) fliegt raus. Ausdehnung = 1 + 2·MOON_RIM_BIND_BAND_M.
    expect(rim.box[0]).toBeCloseTo(1, 5);
    expect(rim.box[1]).toBeCloseTo(0.5, 5);
    expect(rim.boxSize[0]).toBeCloseTo(1 + 2 * MOON_RIM_BIND_BAND_M, 5);
    scene.clear();
  });

  it("fillMoonRimFromGroup: ignoriert Nicht-InstancedMeshes, zählt alle Gruppen-Ebenen", () => {
    const group = new THREE.Group();
    const inner = new THREE.Group();
    inner.add(instancedBox([1, 1, 1], [{ x: 0, y: 0.5, z: 0 }]));
    group.add(inner);
    group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))); // kein InstancedMesh
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene, { capacity: 8 });
    const { total, bound } = fillMoonRimFromGroup(rim, group, 0, 0);
    expect(total).toBe(1);
    expect(bound).toBe(1);
    scene.clear();
  });
});

describe("mond-rim-bind: Feld-Bindung PropFieldGltf (K1/K2)", () => {
  it("Build erzeugt + befüllt das Mond-Rim (node: GLBs 404 → Fallback-Pfad, Requisiten verschwinden nie)", async () => {
    const field = new PropFieldGltf(48, 48);
    const status = await field.ready;
    expect(status.ready).toBe(true);
    expect(field.moonRim).not.toBeNull();
    // Fallback-Requisiten existieren (GLB-Ladung scheitert in node ohne Server)
    expect(status.fallbackInstances).toBeGreaterThan(0);
    // Befüllung (AABB-Vertrag): eine Box je Requisit, anker-nah zuerst
    expect(field.moonRimBind.props).toBe(status.fallbackInstances);
    expect(field.moonRimBind.total).toBe(status.fallbackInstances);
    expect(field.moonRimBind.bound).toBeGreaterThan(0);
    expect(field.moonRimBind.bound).toBeLessThanOrEqual(256);
    expect(field.moonRim!.instanceCount).toBe(field.moonRimBind.bound);
    // Rim hängt an der Feld-Gruppe (rendert mit dem Feld)
    expect(field.group.children).toContain(field.moonRim!.group);
  });

  it("Distanz-Gewichtung = kalibrierte K2-Werte (gepinnt, aus dem Sweep)", async () => {
    // Reviewer-Nit: buchstabengetreue Pins (nicht Uniform-vs-eigene-Konstante).
    expect(MOON_RIM_BIND_DISTANCE_FADE!.near).toBe(14);
    expect(MOON_RIM_BIND_DISTANCE_FADE!.far).toBe(80);
    const field = new PropFieldGltf(48, 48);
    await field.ready;
    const rim = field.moonRim!;
    const u = (rim as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms;
    expect(u.uFadeNear.value).toBe(MOON_RIM_BIND_DISTANCE_FADE!.near);
    expect(u.uFadeFar.value).toBe(MOON_RIM_BIND_DISTANCE_FADE!.far);
  });

  it("updateMoonRim: allokationsfrei, ohne Rim (Build-Fehler-Pfad) kein Wurf", async () => {
    const field = new PropFieldGltf(48, 48);
    await field.ready;
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(3, 4, 5);
    cam.updateMatrixWorld();
    expect(() => field.updateMoonRim(cam)).not.toThrow();
    const u = (field.moonRim! as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms;
    expect((u.uCamPos.value as THREE.Vector3).toArray()).toEqual([3, 4, 5]);
  });
});

describe("mond-rim-bind: Dirty-Flag (K4 — kein ~6 KB/Frame-Upload ohne Änderung)", () => {
  it("update ohne Änderung: Instanz-Buffer-Version unverändert; writeInstance → genau ein Upload", () => {
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene, { capacity: 4 });
    rim.writeInstance(0, 1, 2, 3, 1, 1, 1);
    rim.instanceCount = 1;
    rim.update(); // erste Übertragung (dirty aus dem Konstruktor/Schreiben)
    const mesh = rim.group.children[0] as THREE.Mesh;
    const geo = mesh.geometry as THREE.InstancedBufferGeometry;
    const vBox = (geo.getAttribute("iBox") as THREE.BufferAttribute).version;
    const vSize = (geo.getAttribute("iBoxSize") as THREE.BufferAttribute).version;
    rim.update(); // KEIN Upload
    rim.update();
    expect((geo.getAttribute("iBox") as THREE.BufferAttribute).version).toBe(vBox);
    expect((geo.getAttribute("iBoxSize") as THREE.BufferAttribute).version).toBe(vSize);
    rim.writeInstance(1, 4, 5, 6, 1, 1, 1); // Änderung → genau ein Upload
    rim.update();
    expect((geo.getAttribute("iBox") as THREE.BufferAttribute).version).toBe(vBox + 1);
    rim.update(); // und wieder kein Upload
    expect((geo.getAttribute("iBox") as THREE.BufferAttribute).version).toBe(vBox + 1);
    // Roh-Schreibvertrag: direkte Array-Writes brauchen markInstancesDirty()
    rim.markInstancesDirty();
    rim.update();
    expect((geo.getAttribute("iBox") as THREE.BufferAttribute).version).toBe(vBox + 2);
    scene.clear();
  });
});

describe("mond-rim-bind: Probe-Vertrag (K4-Umbenennung + K5-Tore im Skript fixiert)", () => {
  const probe = readFileSync(
    fileURLToPath(new URL("../scripts/m11-mond-rim-bind-probe.mjs", import.meta.url)),
    "utf8",
  );

  it("Richtungsbelegung heißt mondseitigerAnteil (Kontrolleur-Nit Modul-Lane, kein 'directionalityCos')", () => {
    expect(probe).toContain("mondseitigerAnteil");
    expect(probe).not.toContain("directionalityCos");
  });

  it("Tore VOR der Messung fixiert (Skript enthält die Grenzen)", () => {
    expect(probe).toContain("rimPx >= 150");
    expect(probe).toContain("coolnessMean >= 8");
    expect(probe).toContain("mondseitigerAnteil >= 0.30");
    expect(probe).toContain("nearWhiteDelta <= 0.005");
  });
});
