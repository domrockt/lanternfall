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
  PROP_CULL_FERN_BAND_UNTERGRENZE_M,
  PROP_CULL_FERN_TRIS_DECKEL,
  PROP_CULL_HYST_M,
  PROP_CULL_KAMERA_AUSNAHME_UEBER_BODEN_M,
  propCullKameraAusnahme,
  propCullResetForTests,
  propCullRestoreAlles,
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
  it("FAR 90 m / Hysterese 6 m / Fern-Tris-Deckel 74 000 — Begründung im Dateikommentar (Analyse-Regel 3)", () => {
    // K2b (Lane m11-render3d-props-cull-fernband): FAR 60→90 — das 60–90-m-
    // Fernband wird geöffnet (Folgebedarf fernband-Lane: 60-m-Cull leerte die
    // GLB-Kulisse hinter 60 m); Zuwachs begrenzt der Fern-Tris-Deckel
    // (74 000 ≈ gemessenes GLB-Fernband ≥ 60 m = 73 734 Tris = 22 %).
    expect(PROP_CULL_FAR_M).toBe(90);
    expect(PROP_CULL_HYST_M).toBe(6);
    expect(PROP_CULL_HYST_M).toBeLessThan(PROP_CULL_FAR_M);
    expect(PROP_CULL_FERN_TRIS_DECKEL).toBe(74_000);
    expect(PROP_CULL_FERN_BAND_UNTERGRENZE_M).toBe(60);
    // Deckel-Guard: oberhalb des gemessenen Fernbands (73 734 Tris), unter
    // dem 2-fachen — gegen unbeabsichtigte Deckel-Anhebung.
    expect(PROP_CULL_FERN_TRIS_DECKEL).toBeGreaterThanOrEqual(73_734);
    expect(PROP_CULL_FERN_TRIS_DECKEL).toBeLessThan(148_000);
  });
});

describe("Kamera-Ausnahme (Hebel A, Lane m11-render3d-props-cull-fernband K2a)", () => {
  it("Overview-Auge (100 m) ausgenommen, Spiel-Kamera-Auge (max ~24,5 m) nie", () => {
    expect(PROP_CULL_KAMERA_AUSNAHME_UEBER_BODEN_M).toBe(30);
    // Overview: Auge 100 m über Boden (CAM_SETUP.overview).
    expect(propCullKameraAusnahme(100, 0)).toBe(true);
    // Spiel-Kamera: Auge ≈ 19,8 m über Boden; Worst Case (Klippe 2,6 m +
    // Welle 0,5 m über, Blick über Wasser −1,6 m) ≈ 24,5 m — nie ausgenommen.
    expect(propCullKameraAusnahme(19.8, 0)).toBe(false);
    expect(propCullKameraAusnahme(24.5, 0)).toBe(false);
    // Grenzen.
    expect(propCullKameraAusnahme(30.01, 0)).toBe(true);
    expect(propCullKameraAusnahme(29.99, 0)).toBe(false);
  });

  it("Restore stellt den Build-Stand bitgleich wieder her; Spiel-Kamera-Cull kehrt exakt zurück", () => {
    const mesh = reihenMesh(5);
    const e = registerPropCullMesh(mesh);
    const build = aktiveSlots(mesh);
    runPropDistanceCull({ x: 105, y: 0, z: 0 }); // i=0 (105) und i=1 (95) culled
    expect(mesh.count).toBe(3);
    propCullRestoreAlles(); // Hoch-Kamera: voller Build-Stand
    expect(mesh.count).toBe(5);
    expect(aktiveSlots(mesh)).toEqual(build);
    // Spiel-Kamera zurück: gleicher gecullter Zustand wie vor der Overview
    // (Bitgleichkeit — Deaktivierung in Index-Reihenfolge).
    runPropDistanceCull({ x: 105, y: 0, z: 0 });
    expect(mesh.count).toBe(3);
    const s = runPropDistanceCull({ x: 105, y: 0, z: 0 });
    expect(s.changes).toBe(0);
    expect(aktiveSlots(mesh)).not.toEqual(build);
  });
});

describe("Distanz-Cull: Hysterese (K3 Pin 2)", () => {
  it("sichtbar bleibt sichtbar bis 90 m, gecullte kehren erst unter 84 m zurück", () => {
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
    expect(propCullSichtbar(87, false)).toBe(true);
    expect(propCullSichtbar(87, true)).toBe(false);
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
    // Kamera bei x=105: Distanzen 105/95/85/75/65 → i=0 (105>90) und i=1
    // (95>90) cull, i=2..i=4 aktiv (Fernband ≤ 90 bzw. Nahband), aufsteigend.
    runPropDistanceCull({ x: 105, y: 0, z: 0 });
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
    // Kamera bei x=125: Distanzen 125/115/105/95/85 → alle ≥ FAR−HYST (84),
    // KEINE kehrt zurück (i=4 liegt mit 85 m in der Hysterese und bleibt weg).
    runPropDistanceCull({ x: 125, y: 0, z: 0 });
    expect(mesh.count).toBe(0);
    // Kamera bei x=120: Distanzen 120/110/100/90/80 → nur i=4 (80 < 84) kehrt
    // zurück; i=3 liegt mit 90 m an/über der Grenze und bleibt weg.
    runPropDistanceCull({ x: 120, y: 0, z: 0 });
    expect(mesh.count).toBe(1);
    expect(aktiveSlots(mesh)[0][1][12]).toBe(40);
    // Kamera in Feldmitte: alle ≤ 84 m → ALLE zurück, Matrizen bitgleich zum Build.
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
    const s1 = runPropDistanceCull({ x: 105, y: 0, z: 0 });
    const s2 = runPropDistanceCull({ x: 105, y: 0, z: 0 });
    expect(s1.changes).toBe(2); // i=0 (105 m) und i=1 (95 m) culled
    expect(s2.changes).toBe(0);
    expect(e.active).toBe(3);
  });

  it("Fern-Tris-Deckel: Fern-Rückkehr nur im Budget, Nahband IMMER (K2b)", () => {
    // Geo mit 40 000 Tris je Instanz (position count / 3) → Deckel 74 000
    // erlaubt nur EINE aktive Fern-Instanz.
    function dichtesMesh(positions: number[]): THREE.InstancedMesh {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(40_000 * 3 * 3), 3));
      const mat = new THREE.MeshToonMaterial();
      (mat.userData as Record<string, unknown>).lfPropsNightAmbient = true;
      const mesh = new THREE.InstancedMesh(geo, mat, positions.length);
      const m = new THREE.Matrix4();
      positions.forEach((x, i) => {
        m.makeTranslation(x, 0, 0);
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      return mesh;
    }
    // Instanzen bei 0 / 70 / 71 / 72 m, Kamera bei x=0: Distanzen 0 (Nahband),
    // 70/71/72 (Fernband). Erst ALLES culled, dann Rückkehr: i=0 IMMER (Nahband,
    // ohne Budget), i=1 kehrt zurück (40 000 ≤ 74 000), i=2/i=3 würden das
    // Budget auf 80 000/120 000 sprengen → bleiben gecullt.
    const mesh = dichtesMesh([0, 70, 71, 72]);
    const e = registerPropCullMesh(mesh);
    runPropDistanceCull({ x: 1_000, y: 0, z: 0 });
    expect(mesh.count).toBe(0);
    const s = runPropDistanceCull({ x: 0, y: 0, z: 0 });
    expect(mesh.count).toBe(2);
    expect(e.active).toBe(2);
    expect(s.fernTris).toBe(40_000); // nur die eine aktive Fern-Instanz
    // Aktive Fern-Instanz wird NIE evaktiert, aber d > FAR deaktiviert: Kamera
    // bei x=−30 → Distanzen 30 (nah, aktiv) und 100 (> FAR → cull, Budget frei).
    runPropDistanceCull({ x: -30, y: 0, z: 0 });
    expect(mesh.count).toBe(1);
    expect(e.active).toBe(1);
  });
});

describe("Distanz-Cull: Rim-Zwilling über Prototyp-Hook (K3 Pin 5)", () => {
  it("Zwilling mit geteilter instanceMatrix folgt dem Prop-Count", () => {
    const prop = reihenMesh(5);
    const rimMat = new THREE.ShaderMaterial(); // KEIN lfPropsNightAmbient-Gate
    const rim = new THREE.InstancedMesh(prop.geometry, rimMat, prop.count);
    rim.instanceMatrix = prop.instanceMatrix; // eliteRim.ts attach (geteiltes Attribut)
    // Prop-Mesh zeichnet zuerst: Hook registriert + culled.
    // Prop-Mesh zeichnet zuerst: Hook registriert + culled (Kamera bei x=105 →
    // i=0/i=1 culled, 3 aktiv).
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(105, 0, 0);
    cam.updateMatrixWorld();
    prop.onBeforeRender(
      {} as THREE.WebGLRenderer, {} as THREE.Scene, cam,
      prop.geometry, prop.material as THREE.Material, new THREE.Group(),
    );
    // Vertragsänderung 2026-12-02 (Lane m11-render3d-propsgltf-distanz-lod K1):
    // der Hook registriert Produktions-Meshes MIT Quoten-LOD — jenseits 30 m
    // dünnt der Hash deterministisch aus (Vorher-Vertrag „alle ≤ 90 m gezeichnet"
    // gesetzt von m11-render3d-props-distanz-cull K3, neues Soll: Nahband ≤ 8 m
    // bitgleich, 30 m+ Instanzquote). Gepinnt wird hier der ZWILLINGS-Sync, nicht
    // eine feste Restzahl: Rim-Count == Prop-Count.
    expect(prop.count).toBeLessThan(3); // i=0/i=1 > FAR, i=2..4 im 60–90-m-Band
    expect(prop.count).toBeGreaterThan(0);
    // Rim-Zwilling zeichnet danach: Hook erkennt das geteilte Attribut.
    rim.onBeforeRender(
      {} as THREE.WebGLRenderer, {} as THREE.Scene, cam,
      rim.geometry, rimMat, new THREE.Group(),
    );
    expect(rim.count).toBe(prop.count);
    // Nahband-Garantie bleibt: Kamera mitten im Feld (≤ 30 m) → alle 5 aktiv.
    cam.position.set(20, 0, 0);
    cam.updateMatrixWorld();
    prop.onBeforeRender(
      {} as THREE.WebGLRenderer, {} as THREE.Scene, cam,
      prop.geometry, prop.material as THREE.Material, new THREE.Group(),
    );
    expect(prop.count).toBe(5);
    expect(rim.count).toBe(5);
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
    // Typen casten (Kontakt-Schatten am Fuß, Vorgabe 17:05Z/00:00Z), Band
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
    // STIL 2026-12-23: 80 % weniger Pilze (22 -> 4/Chunk) => 9 statt 17 feldweit.
    expect(pilz).toBe(9);
  });

  it("glbTris-Einträge unverändert (geroell 966/994, Pilz 600)", () => {
    expect(PROP_GLB_BINDINGS.moor_geroell_steine).toEqual({ recipe: "geroell-steine", tris: 966 });
    expect(PROP_GLB_BINDINGS.moor_geroell_platte).toEqual({ recipe: "geroell-platte", tris: 994 });
    expect(PROP_GLB_BINDINGS.moor_mushroom).toEqual({ recipe: "moor-leuchtpilz", tris: 600 });
  });
});
