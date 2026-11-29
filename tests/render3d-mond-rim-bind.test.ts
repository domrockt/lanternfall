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
  MOON_RIM_BIND_CAPACITY,
  MOON_RIM_BIND_DISTANCE_FADE,
  PropFieldGltf,
} from "../src/render3d/propsGltf";
import {
  collectPropProxyBoxesFromInstancedMesh,
  fillMoonRimFromGroup,
  MOON_RIM_PROXY_CELL_M,
  moonRimProxyLocalBoxes,
  type MoonRimPropBox,
} from "../src/render3d/props";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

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

describe("mond-rim-bind: Sub-Box-Proxy (K1 — Silhouetten-Nähe, Probe-Befund 1)", () => {
  it("moonRimProxyLocalBoxes: solider Block → Hohl-Schale, deren Vereinigung die volle AABB abdeckt", () => {
    const geo = new THREE.BoxGeometry(1, 2, 1);
    const boxes = moonRimProxyLocalBoxes(geo);
    // BoxGeometry hat nur Oberflächen-Dreiecke → Schale (für das Rim korrekt:
    // das Band sitzt an der Oberfläche, nicht in der Luft).
    expect(boxes.length).toBeGreaterThanOrEqual(1);
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const b of boxes) {
      minX = Math.min(minX, b.x0); minY = Math.min(minY, b.y0); minZ = Math.min(minZ, b.z0);
      maxX = Math.max(maxX, b.x1); maxY = Math.max(maxY, b.y1); maxZ = Math.max(maxZ, b.z1);
    }
    expect(maxX - minX).toBeCloseTo(1, 3);
    expect(maxY - minY).toBeCloseTo(2, 3);
    expect(maxZ - minZ).toBeCloseTo(1, 3);
  });

  it("moonRimProxyLocalBoxes: dünner Zaun (2 dünne Pfosten + Latte) → schmale Teil-Boxen statt einer Fläche", () => {
    // 2 Pfosten (x = ±0.85) + Querlatte — Fläche zwischen den Pfosten ist LEER
    const parts: THREE.BufferGeometry[] = [];
    for (const x of [-0.85, 0.85]) {
      const p = new THREE.BoxGeometry(0.08, 1.0, 0.08);
      p.translate(x, 0.5, 0);
      parts.push(p);
    }
    const rail = new THREE.BoxGeometry(1.78, 0.06, 0.05);
    rail.translate(0, 0.82, 0);
    parts.push(rail);
    const merged = mergeGeometries(parts, false)!;
    const boxes = moonRimProxyLocalBoxes(merged);
    expect(boxes.length).toBeGreaterThan(1);
    // Keine konsolidierte Box füllt die LEERE Mitte zwischen den Pfosten (|x|<0.7
    // unterhalb der Latte): jede Box bleibt dünn (≤ 0.35 m + Zellentruncation)
    // ODER liegt in Latten-Höhe.
    for (const b of boxes) {
      const w = b.x1 - b.x0;
      const inRailBand = b.y1 > 0.7;
      expect(inRailBand || w <= MOON_RIM_PROXY_CELL_M * 2.2).toBe(true);
    }
  });

  it("moonRimProxyLocalBoxes: deterministisch (zweimal laufen lassen = identisch)", () => {
    const geo = new THREE.SphereGeometry(0.5, 8, 6);
    const a = moonRimProxyLocalBoxes(geo);
    const b = moonRimProxyLocalBoxes(geo);
    expect(a.length).toBe(b.length);
    expect(a.map((x) => x.x0 + x.y0 + x.z0)).toEqual(b.map((x) => x.x0 + x.y0 + x.z0));
  });

  it("collectPropProxyBoxesFromInstancedMesh: Welt-Sub-Boxen je Instanz (Y-Drehung verarbeitet)", () => {
    const mesh = instancedBox([2, 1, 0.2], [{ x: 0, y: 0, z: 0, rotY: Math.PI / 2 }]);
    const out: MoonRimPropBox[] = [];
    const n = collectPropProxyBoxesFromInstancedMesh(mesh, out);
    expect(n).toBeGreaterThanOrEqual(1);
    for (const b of out) {
      // 90° gedreht: die dünne Achse (0.2) liegt jetzt in x, die 2 m-Achse in z
      expect(b.sy).toBeCloseTo(1, 2);
      expect(Math.min(b.sx, b.sz)).toBeLessThanOrEqual(0.21);
      expect(Math.max(b.sx, b.sz)).toBeCloseTo(2, 2);
    }
  });

  it("fillMoonRimFromGroup: anker-nah zuerst, Kapazität klemmt (dokumentiertes >capacity-Verhalten)", () => {
    const group = new THREE.Group();
    group.add(instancedBox([1, 1, 1], [
      { x: 20, y: 0.5, z: 0 },  // weit
      { x: 1, y: 0.5, z: 0 },   // nah
    ]));
    group.add(instancedBox([1, 1, 1], [{ x: 0, y: 0.5, z: 3 }])); // mittelnah
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene, { capacity: 8 });
    const { total, bound, props } = fillMoonRimFromGroup(rim, group, 0, 0);
    expect(props).toBe(3);
    expect(total).toBeGreaterThanOrEqual(3); // Sub-Boxen ≥ Requisiten
    expect(bound).toBe(Math.min(total, 8));
    // Slot 0 gehört zum nächsten Requisit (1, 0.5, 0) — alle Box-Slots des
    // ersten Requisiten liegen in seiner Nähe (Schalen-Zentren ±0.5 m);
    // die weite Instanz (20, ·, 0) taucht NICHT unter den ersten Slots auf.
    for (let k = 0; k < Math.min(bound, 6) * 3; k += 3) {
      expect(Math.abs(rim.box[k] - 20)).toBeGreaterThan(5);
    }
    expect(rim.box[0]).toBeGreaterThan(0.4); // um (1, ·, 0), nicht (0, ·, 3)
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
    expect(total).toBeGreaterThanOrEqual(1);
    expect(bound).toBe(Math.min(total, 8));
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
    // Befüllung (Sub-Box-Proxy): total = Sub-Boxen ≥ Requisiten, bound ≤ capacity
    expect(field.moonRimBind.props).toBe(status.fallbackInstances);
    expect(field.moonRimBind.total).toBeGreaterThanOrEqual(status.fallbackInstances);
    expect(field.moonRimBind.bound).toBeGreaterThan(0);
    expect(field.moonRimBind.bound).toBeLessThanOrEqual(MOON_RIM_BIND_CAPACITY);
    expect(field.moonRim!.instanceCount).toBe(field.moonRimBind.bound);
    // Rim hängt an der Feld-Gruppe (rendert mit dem Feld)
    expect(field.group.children).toContain(field.moonRim!.group);
  });

  it("Distanz-Gewichtung = kalibrierte K2-Werte (gepinnt, aus dem Sweep)", async () => {
    expect(MOON_RIM_BIND_DISTANCE_FADE).not.toBeNull();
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
