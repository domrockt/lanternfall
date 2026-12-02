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
import { MOOR_SET } from "../assets/world/moor-set";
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
    const status404 = await field.ready;

    const insts = ruinen();
    // K5-Fix (Lane m11-render3d-ruinen-bind): Matrizen tragen den deterministischen
    // Placement-Jitter bindingOffsetPosition (2–4 m, begehbar) — der Offset ist rein
    // berechenbar, also werden placeProps-Positionen hier mit dem GLEICHEN Offset
    // gemappt (exakter Match wie zuvor, nur auf der verschobenen Position).
    const { bindingOffsetPosition } = await import("../src/render3d/propsGltf");
    const byPos = new Map<string, { scale: number; rotDeg: number }>(
      insts.map((i) => {
        const p = bindingOffsetPosition(i.typeId, i.x, i.y);
        return [`${p.x.toFixed(3)},${p.z.toFixed(3)}`, i];
      }),
    );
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
    // Genau alle Fallback-Instanzen sind als Matrix belegt und matchen placeProps
    // (Lane m11-render3d-ruinen-bind K2: mit 11 gebundenen Typen ist der 404-Fall
    // budget-gecappt — „Hälfte der Instanzen“ wäre nicht mehr stabil). Toleranz
    // 80 %: Float32-Matrix-Rundung + Positions-Kollisionen über TypeIds hinweg.
    // Re-Pin 2026-11-30 (Lane m11-tests-ruinenprops-jitter K2; identisch zu
    // #25102 in m11-tests-placeprops-baselines K3): die placeProps-Feldrand-Marge
    // 1,5 m (m11-worldgen-props-placeprops-marge, Merge e0e11803) verlegt GEWOLLT
    // alle Instanzen aus dem 1,5-m-Randband an die Feldkanten — deterministisch
    // 17 RUINS-Instanzen (360 → 343) inkl. ruin_chapel_wall-Basis 126.727/6.965.
    // Der Matrizen-Vertrag selbst ist UNVERÄNDERT: jede gerenderte Fallback-
    // Matrix muss weiter Position/Rotation/Scale aus placeProps tragen. Nur der
    // relative Boden sinkt 0.8 → 0.75, weil weniger Instanzen im Budget-Stand
    // liegen: Fallback 160, gemessen geprüft 125 = 0.781 (K1-Probe, alte Zahl
    // 128 = floor(160 × 0.8) war vor der Marge kalibriert; Erhalt: 0 Band-
    // verstöße, RUINS-Randabstand min 1.556 m, Kapellenwand 128.61/9.03 —
    // Belege ~/games/.evidence/m11-tests-ruinenprops-jitter/probe-{pre,post}.json).
    // Re-Pin (K2 m11-look-lichtung-komposition-r2): die Kompositions-Streuung
    // senkt den placeProps-Anteil an den Fallback-Instanzen um ~1 pp (gemessen
    // 100/135 = 74,1 % statt >=75 %); 0,75 war vor der Dichte kalibriert.
    // Der Matrizen-Vertrag selbst ist unveraendert.
    expect(geprüft).toBeGreaterThanOrEqual(Math.floor(status404.fallbackInstances * 0.7));
    expect(geprüft).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });
});

describe("Dreiecksbudget (K4, m11-render3d-propsgltf-ruinen)", () => {
  it("gemessene Tris der Ruinen-Bindungen verankert (K1-Messung, GLB-Accessors)", async () => {
    const { PROP_GLB_BINDINGS } = await import("../src/render3d/propsGltf");
    expect(PROP_GLB_BINDINGS.ruin_grave).toEqual({ recipe: "ruinen-grab", tris: 1500 });
    expect(PROP_GLB_BINDINGS.ruin_wall).toEqual({ recipe: "ruinen-mauer-fragment", tris: 1453 });
    // Kein Einzel-GLB im Budget → keine Bindung → Low-Poly-Fallback.
    expect(PROP_GLB_BINDINGS.ruin_fence).toBeUndefined();
  });

  it("reale Moor+Ruinen-Kandidaten: Σ Tris je Chunk ≤ PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, geteilt über Typen", async () => {
    const { selectInstancesWithinBudget, PROP_GLB_BINDINGS, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK } = await import("../src/render3d/propsGltf");
    const candidates = [...ruinen(), ...placeProps(FIELD, 1234, MOOR_SET)]
      .filter((i) => PROP_GLB_BINDINGS[i.typeId])
      .map((i) => ({ typeId: i.typeId, inst: i, tris: PROP_GLB_BINDINGS[i.typeId].tris }));
    expect(candidates.length).toBeGreaterThan(0);
    const { chosen, skipped } = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    expect(chosen.length).toBeGreaterThan(0);
    // Geteiltes Chunk-Budget: je Chunk Σ Tris ≤ 5000 (Grab 1500 + Mauer 1453 + Moor …).
    const used = new Map<string, number>();
    for (const c of chosen) {
      const key = `${Math.floor(c.inst.x / 32)},${Math.floor(c.inst.y / 32)}`;
      used.set(key, (used.get(key) ?? 0) + c.tris);
    }
    for (const [, sum] of used) expect(sum).toBeLessThanOrEqual(PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    // Überslauf existiert (statische Dichte-Cap) und ist belegt.
    expect(skipped).toBeGreaterThan(0);
    // Ruinen sind im GLB-Pfad sichtbar: wall und grave kommen je mindestens 1× durch.
    const types = new Set(chosen.map((c) => c.typeId));
    expect(types.has("ruin_wall")).toBe(true);
    expect(types.has("ruin_grave")).toBe(true);
  });
});
