/**
 * tests/render3d-ruinen-props.test.ts — Lane m11-render3d-propsgltf-ruinen (K3/K4).
 *
 * Variation (K3): Rotation/Scale-Jitter des Ruinen-Sets ist deterministisch
 * (PROP_WORLDGEN_SEED = Welt-Seed) und wird WIRKLICH an die Instanz-Matrizen
 * durchgereicht (Fallback-Pfad via setInstanceMatrices). Budget (K4): die
 * Ruinen-Bindungen (grab 1500, mauer-fragment 1453 Tris) teilen das
 * Chunk-Budget von 5000 Tris mit den Moor-Bindungen.
 * Canvas-Stub statt DOM (Muster tests/render3d-props-bind.test.ts).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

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

import { RUINS_SET } from "../assets/world/ruins-set";
import { FIELD } from "../src/render3d/worldfield";
import { placeProps } from "../src/worldgen/props";

const ruinen = () => placeProps(FIELD, 1234, RUINS_SET);

describe("Ruinen-Variation (K3, deterministisch via PROP_WORLDGEN_SEED=1234)", () => {
  it("Jitter innerhalb der Set-Platzierung (scaleJitter/rotJitterDeg je Typ)", () => {
    const insts = ruinen();
    expect(insts.length).toBeGreaterThan(0);
    for (const recipe of RUINS_SET.props) {
      const list = insts.filter((i) => i.typeId === recipe.id);
      expect(list.length).toBeGreaterThan(0);
      const [lo, hi] = recipe.placement.scaleJitter;
      for (const i of list) {
        expect(i.scale).toBeGreaterThanOrEqual(lo - 1e-9);
        expect(i.scale).toBeLessThanOrEqual(hi + 1e-9);
        expect(i.rotDeg).toBeGreaterThanOrEqual(0);
        expect(i.rotDeg).toBeLessThan(recipe.placement.rotJitterDeg);
      }
    }
  });

  it("Ruinen-Set variiert: ≥ 4 verschiedene Rotationen/Scales über alle Typen (Jitter aktiv, aber zell-deterministisch)", () => {
    const insts = ruinen();
    // Hinweis (Implementierung worldgen/props.ts): rotDeg/scale sind an die
    // Gitterzelle gebunden — gleiche Zelle über Chunks ⇒ gleicher Wert
    // (deterministisch wiederholbar, gewollt). Beleg hier: Variation überleben
    // mehrere Zellen Maske/Dichte-Caps.
    expect(new Set(insts.map((i) => i.rotDeg.toFixed(3))).size).toBeGreaterThanOrEqual(4);
    expect(new Set(insts.map((i) => i.scale.toFixed(3))).size).toBeGreaterThanOrEqual(4);
    // ruin_wall: Rotationen bleiben im [0, 360)-Fenster des Rezepts.
    const wall = insts.filter((i) => i.typeId === "ruin_wall");
    for (const i of wall) expect(i.rotDeg).toBeLessThan(360);
    expect(Math.max(...insts.map((i) => i.scale)) - Math.min(...insts.map((i) => i.scale))).toBeGreaterThan(0.1);
  });

  it("gleicher Seed ⇒ byteidentische Ruinen-Instanzen (2 Läufe)", () => {
    expect(JSON.stringify(ruinen())).toBe(JSON.stringify(ruinen()));
  });

  it("Instanz-Matrizen tragen Jitter: Position/Rotation/Scale der Fallback-Meshes == placeProps", async () => {
    vi.stubGlobal("fetch", (() => Promise.resolve(new Response("fehlt", { status: 404 }))) as typeof fetch);
    const { PropFieldGltf } = await import("../src/render3d/propsGltf");
    const field = new PropFieldGltf(48, 48);
    await field.ready;

    const insts = ruinen();
    // Instanz-Matrizen sind Float32 — Positionen auf 3 Dezimalstellen matchen.
    const byPos = new Map(insts.map((i) => [`${i.x.toFixed(3)},${i.y.toFixed(3)}`, i]));
    const up = new THREE.Vector3(0, 1, 0);
    let geprüft = 0;
    for (const child of field.group.children) {
      const mesh = child as THREE.InstancedMesh;
      if (!(mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) continue;
      const m = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        m.decompose(pos, q, scl);
        const inst = byPos.get(`${pos.x.toFixed(3)},${pos.z.toFixed(3)}`);
        if (!inst) continue; // Ring-Extras (hashR) — nicht Teil des Worldgen-Sets
        // Scale-Jitter direkt an der Matrix (Float32 → 3 Dezimalstellen).
        expect(scl.x).toBeCloseTo(inst.scale, 3);
        // Rotations-Jitter: erwartetes Quaternion aus rotDeg (Float32-Toleranz).
        const expected = new THREE.Quaternion().setFromAxisAngle(up, (inst.rotDeg * Math.PI) / 180);
        expect(q.angleTo(expected)).toBeLessThan(1e-4);
        geprüft++;
      }
    }
    // Mindestens die Hälfte der Worldgen-Instanzen ist als Matrix belegt
    // (gebundene Typen sind im 404-Fall budget-gecappt → Teilmenge).
    expect(geprüft).toBeGreaterThanOrEqual(Math.floor(insts.length / 2));
    vi.unstubAllGlobals();
  });
});
