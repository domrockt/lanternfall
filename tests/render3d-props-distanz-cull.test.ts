/**
 * tests/render3d-props-distanz-cull.test.ts — Lane m11-render3d-props-distanz-cull (K3).
 *
 * Pins für den Distanz-Cull mit Hysterese an den Prop-InstancedMeshes
 * (src/render3d/props.ts, K2). Quelle: Lane m11-v2-endurance-guard, K4
 * Befund B + Fix-Empfehlung 1 (props.group = 58 % Calls / 80 % Tris).
 *
 *  1. Schwellwert-Konstanten (EINMALIG gewählt, Analyse-Regel 3): FAR 60 m
 *     außerhalb des sichtbaren Bodens der Spiel-Kamera (dist 25, tilt 50°,
 *     fov 25° — sichtbarer Grund endet ~45 m), Hysterese 6 m gegen Flattern.
 *  2. Hysterese (rein, propCullSichtbar): Grenzen 60 / 54 m.
 *  3. Mechanik (Kompression): aktive Slots bleiben AUFSTEIGEND sortiert
 *     (Draw-Order = Teilfolge der Build-Folge → Nahbereich bitgleich, auch
 *     für den additiven Rim-Zwilling), Matrizen werden aus dem Build-Stand
 *     (`orig`) geschrieben, Hysterese kehrt Instanzen unter 54 m zurück.
 *  4. Nah-bitgleich: alle Instanzen im Nahbereich → Count UND Slot-Matrizen
 *     unverändert.
 *  5. Rim-Zwilling: geteilte instanceMatrix (eliteRim.ts attach) → Count-
 *     Sync über den Prototyp-Hook (Material-Gate lfPropsNightAmbient).
 *  6. ERHALT-Pins (Vorgänger-Lanes, unverletzt durch Cull/Rebase):
 *     geroell-steine/-platte feldweit 6/4 und Pilz 17 feldweit (Merge
 *     05:37Z / pilz-stand), glbTris-Einträge 966/994/600.
 *
 * Kein WebGL — Geometrie/Matrizen in Node (three ohne Renderer).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  PROP_CULL_FAR_M,
  PROP_CULL_HYST_M,
  propCullResetForTests,
  propCullSichtbar,
  registerPropCullMesh,
  runPropDistanceCull,
} from "../src/render3d/props";
import {
  PROP_GLB_BINDINGS,
  PROP_GLB_EXTRAS,
  PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK,
  PROP_WORLDGEN_SEED,
  selectInstancesWithinBudget,
  type BudgetCandidate,
} from "../src/render3d/propsGltf";
import { generateChunks } from "../src/worldgen/terrain";
import { placeProps } from "../src/worldgen/props";
import { MOOR_SET } from "../assets/world/moor-set";
import { RUINS_SET } from "../assets/world/ruins-set";

afterEach(() => {
  propCullResetForTests();
});

describe("Distanz-Cull: Schwellwerte (K3 Pin 1)", () => {
  it("FAR 60 m / Hysterese 6 m — Begründung im Dateikommentar (Analyse-Regel 3)", () => {
    expect(PROP_CULL_FAR_M).toBe(60);
    expect(PROP_CULL_HYST_M).toBe(6);
    expect(PROP_CULL_HYST_M).toBeLessThan(PROP_CULL_FAR_M);
  });
});

describe("Distanz-Cull: Hysterese (K3 Pin 2)", () => {
  it("sichtbar bleibt sichtbar bis 60 m, gecullte kehren erst unter 54 m zurück", () => {
    const far = PROP_CULL_FAR_M;
    const hyst = PROP_CULL_HYST_M;
    // Sichtbare Instanz: exakt an der Grenze noch sichtbar, darüber cull.
    expect(propCullSichtbar(far, false)).toBe(true);
    expect(propCullSichtbar(far + 0.001, false)).toBe(false);
    // Gecullte Instanz: an/über der Rückkehr-Grenze bleibt sie weg, knapp
    // darunter kommt sie zurück.
    expect(propCullSichtbar(far - hyst, true)).toBe(false);
    expect(propCullSichtbar(far - hyst + 0.001, true)).toBe(false);
    expect(propCullSichtbar(far - hyst - 0.001, true)).toBe(true);
    // Innerhalb der Hysterese gibt es KEIN Flattern (Zustand bleibt).
    expect(propCullSichtbar(57, false)).toBe(true);
    expect(propCullSichtbar(57, true)).toBe(false);
  });
});

/** Test-Mesh: N Instanzen in einer Reihe entlang +x bei (10·i, 0, 0). */
function reihenMesh(n: number, y = 0): THREE.InstancedMesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const mat = new THREE.MeshToonMaterial();
  (mat.userData as Record<string, unknown>).lfPropsNightAmbient = true;
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    m.makeTranslation(10 * i, y, 0);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/** Aktive Slot-Matrizen als [index, 16 floats]-Liste (Lesepfad wie die Probe). */
function aktiveSlots(mesh: THREE.InstancedMesh): [number, number[]][] {
  const out: [number, number[]][] = [];
  const arr = mesh.instanceMatrix.array as Float32Array;
  for (let s = 0; s < mesh.count; s++) out.push([s, Array.from(arr.slice(s * 16, s * 16 + 16))]);
  return out;
}

describe("Distanz-Cull: Mechanik (K3 Pin 3)", () => {
  it("ferne Instanzen werden komprimiert (count sinkt), aktive Slots bleiben aufsteigend", () => {
    const mesh = reihenMesh(5); // Instanz i bei x = 10·i
    const e = registerPropCullMesh(mesh);
    // Kamera bei x=75: Distanzen 75/65/55/45/35 → i=0,i=1 cull (NUR > 60),
    // i=2..i=4 aktiv, Reihenfolge aufsteigend.
    runPropDistanceCull({ x: 75, y: 0, z: 0 });
    expect(e.active).toBe(3);
    expect(mesh.count).toBe(3);
    const slots = aktiveSlots(mesh);
    expect(slots.map(([s, m]) => [s, m[12]])).toEqual([
      [0, 20], [1, 30], [2, 40],
    ]);
  });

  it("Hysterese kehrt gecullte Instanzen bitgleich aus dem Build-Stand zurück", () => {
    const mesh = reihenMesh(5);
    const e = registerPropCullMesh(mesh);
    const build = aktiveSlots(mesh);
    // Kamera weit weg → alles culled.
    runPropDistanceCull({ x: 10_000, y: 0, z: 0 });
    expect(mesh.count).toBe(0);
    // Kamera bei x=90: Distanzen 90/80/70/60/50 → nur i=4 (50 < 54) kehrt
    // zurück; i=3 liegt mit 60 m in/über der Hysterese und bleibt weg.
    runPropDistanceCull({ x: 90, y: 0, z: 0 });
    expect(mesh.count).toBe(1);
    expect(aktiveSlots(mesh)[0][1][12]).toBe(40);
    // Kamera in Feldmitte: alle ≤ 54 m → ALLE zurück, Matrizen bitgleich zum Build.
    runPropDistanceCull({ x: 20, y: 0, z: 0 });
    expect(mesh.count).toBe(5);
    expect(aktiveSlots(mesh)).toEqual(build);
  });

  it("Nahbereich bitgleich: alle Instanzen < 54 m → Count und Matrizen unverändert", () => {
    const mesh = reihenMesh(6);
    const build = aktiveSlots(mesh);
    registerPropCullMesh(mesh);
    runPropDistanceCull({ x: 0, y: 0, z: 0 }); // max. Distanz 50 m < 54
    expect(mesh.count).toBe(6);
    expect(aktiveSlots(mesh)).toEqual(build);
  });

  it("Dedupe: derselbe Kamerapunkt läuft nur einmal (idempotent)", () => {
    const mesh = reihenMesh(5);
    const e = registerPropCullMesh(mesh);
    const s1 = runPropDistanceCull({ x: 75, y: 0, z: 0 });
    const s2 = runPropDistanceCull({ x: 75, y: 0, z: 0 });
    expect(s1.changes).toBe(2); // i=0 (75 m) und i=1 (65 m) culled
    expect(s2.changes).toBe(0);
    expect(e.active).toBe(3);
  });
});

describe("Distanz-Cull: Rim-Zwilling über Prototyp-Hook (K3 Pin 5)", () => {
  it("Zwilling mit geteilter instanceMatrix folgt dem Prop-Count", () => {
    const prop = reihenMesh(5);
    const rimMat = new THREE.ShaderMaterial(); // KEIN lfPropsNightAmbient-Gate
    const rim = new THREE.InstancedMesh(prop.geometry, rimMat, prop.count);
    rim.instanceMatrix = prop.instanceMatrix; // eliteRim.ts attach (geteiltes Attribut)
    // Prop-Mesh zeichnet zuerst: Hook registriert + culled.
    // Prop-Mesh zeichnet zuerst: Hook registriert + culled (Kamera bei x=75 →
    // i=0/i=1 culled, 3 aktiv).
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(75, 0, 0);
    cam.updateMatrixWorld();
    prop.onBeforeRender(
      {} as THREE.WebGLRenderer, {} as THREE.Scene, cam,
      prop.geometry, prop.material as THREE.Material, new THREE.Group(),
    );
    expect(prop.count).toBe(3);
    // Rim-Zwilling zeichnet danach: Hook erkennt das geteilte Attribut.
    rim.onBeforeRender(
      {} as THREE.WebGLRenderer, {} as THREE.Scene, cam,
      rim.geometry, rimMat, new THREE.Group(),
    );
    expect(rim.count).toBe(3);
  });

  it("fremde InstancedMeshes (ohne Prop-Material-Gate) werden nie registriert", () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    const fremd = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 3);
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(10_000, 0, 0);
    cam.updateMatrixWorld();
    fremd.onBeforeRender(
      {} as THREE.WebGLRenderer, {} as THREE.Scene, cam,
      geo, fremd.material as THREE.Material, new THREE.Group(),
    );
    expect(fremd.count).toBe(3); // unverändert — kein Cull ohne Gate
  });
});

// --- ERHALT-Pins (Vorgänger-Lanes, K3) --------------------------------------

const CHUNK_M = 32;
const PILZ_TYPE = "moor_mushroom";

/** Reale Worldgen-Kandidaten (identische Zählbasis wie tests/render3d-pilz-dezim.test.ts). */
function fieldCandidates(): BudgetCandidate[] {
  const instances = [
    ...placeProps(generateChunks(0, 0, 3, 3, PROP_WORLDGEN_SEED), PROP_WORLDGEN_SEED, MOOR_SET),
    ...placeProps(generateChunks(0, 0, 3, 3, PROP_WORLDGEN_SEED), PROP_WORLDGEN_SEED, RUINS_SET),
  ];
  const candidates: BudgetCandidate[] = [];
  for (const inst of instances) {
    const b = PROP_GLB_BINDINGS[inst.typeId];
    if (!b) continue;
    candidates.push({ typeId: inst.typeId, inst, tris: b.tris });
  }
  return candidates;
}

describe("ERHALT-Pins: Worldgen-/Budget-Basis unverändert (K3 Pin 6)", () => {
  it("geroell-steine/-platte: Wandfuß-EXTRAS (Lane m11-render3d-geroell-wandfuss K2/K3)", () => {
    // Pin-Anhebung 2026-11-30 (Lane m11-render3d-geroell-wandfuss, Owner:
    // m11-render3d-props-distanz-cull): der Übergangs-Ring (6/4, rMin 6–40,
    // platte ohne Schatten) ist ERFREMT — die echte Wandfuß-Platzierung
    // (fels-wiring K3-Handover, Vertrag teamchat 3d80dc/70da0c) ersetzt ihn.
    // Neuer Vertrag: wandfuss-Einträge mit den selben Seeds (905/906), beide
    // Typen casten (Kontakt-Schatten am Fuß, Dom 17:05Z/00:00Z), Band
    // 0.3–1.0 m; Pin über die exportierte PROP_GLB_EXTRAS-Liste (statt
    // Quelltext-Muster — EXTRAS ist längst exportiert).
    const steine = PROP_GLB_EXTRAS.find((e) => e.name === "geroell-steine");
    const platte = PROP_GLB_EXTRAS.find((e) => e.name === "geroell-platte");
    expect(steine).toMatchObject({ wandfuss: true, shadow: true, rMin: 0.3, rMax: 1.0, seed: 905 });
    expect(platte).toMatchObject({ wandfuss: true, shadow: true, rMin: 0.3, rMax: 1.0, seed: 906 });
  });

  it("Pilz 17 feldweit (Lane m11-props-pilz-dezimierung, 600-Tris-GLB)", () => {
    const candidates = fieldCandidates().map((c) =>
      c.typeId === PILZ_TYPE ? { ...c, tris: 600 } : c,
    );
    const r = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, { anchorX: 64, anchorZ: 64 });
    const pilz = r.chosen.filter((c) => c.typeId === PILZ_TYPE).length;
    expect(pilz).toBe(17);
  });

  it("glbTris-Einträge unverändert (geroell 966/994, Pilz 600)", () => {
    expect(PROP_GLB_BINDINGS.moor_geroell_steine).toEqual({ recipe: "geroell-steine", tris: 966 });
    expect(PROP_GLB_BINDINGS.moor_geroell_platte).toEqual({ recipe: "geroell-platte", tris: 994 });
    expect(PROP_GLB_BINDINGS.moor_mushroom).toEqual({ recipe: "moor-leuchtpilz", tris: 600 });
  });
});
