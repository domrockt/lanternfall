/**
 * tests/render3d-propsgltf-instancing.test.ts — Lane
 * m11-render3d-propsgltf-instancing-w2 (K4).
 *
 * Draw-Vertrag des statischen Prop-Backes (K1/K2): die props.group kommt mit
 * gebackenen Atlas-Meshes auf ≤ 12 Draw-Calls (Baseline 36 = 18 Typ-Meshes +
 * 18 Sil-Rims, probe-vorher.json). Der Vertrag wird ÜBER DIE REINE PLAN-FUNKTION
 * geprüft (propBakePlan/propBakeGroups aus der REALen Worldgen-Auswahl) —
 * kein WebGL/Canvas nötig:
 *   |Atlas-Gruppen (je (Atlas, castShadow) 1 Mesh)| + 1 Pilz + 1 Fallback
 *   + 1 statisches Sil-Rim ≤ 12.
 * Dazu Backe-Erhalt (bakePropInstances: Tris/Transform/UV-Remap/aBaseY/
 * Vertex-Color) und die Erhalt-Pins der Vorgänger-Lanes (tris-budget,
 * dezimierung, geroell-bindung, PROP_GLB_BINDINGS unverändert; der
 * moonRimBind-Vertrag läuft in tests/render3d-mond-rim-bind — 21/21).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  PROP_ATLAS_GUTTER_PX,
  PROP_ATLAS_TILE_PX,
  PROP_ATLAS_TILES_PER_ROW,
  PROP_BAKE_EXCLUDED_TYPE,
  PROP_GLB_BINDINGS,
  PROP_GLB_PRIORITY_NAHBAND_EXTRA_TRIS,
  PROP_GLB_PRIORITY_QUOTA_TRIS_PER_CHUNK,
  PROP_GLB_PRIORITY_TYPES,
  PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK,
  atlasTileRect,
  bakePropInstances,
  propBakeGroups,
  propBakePlan,
  remapUvIntoTile,
  remapUvIntoTileV,
  resolvePropBinding,
  selectInstancesWithinBudget,
} from "../src/render3d/propsGltf";
import { MOOR_SET } from "../assets/world/moor-set";
import { RUINS_SET } from "../assets/world/ruins-set";
import { placeProps } from "../src/worldgen/props";
import { FIELD } from "../src/render3d/worldfield";

/** Reale Worldgen-Auswahl (mustergleich zu PropFieldGltf.build, Seed 1234). */
type PropInstanceLike = (ReturnType<typeof placeProps>)[number];

function realChosenTypes(): Set<string> {
  const instances = [
    ...placeProps(FIELD, 1234, MOOR_SET),
    ...placeProps(FIELD, 1234, RUINS_SET),
  ];
  const byType = new Map<string, PropInstanceLike[]>();
  for (const inst of instances) {
    const list = byType.get(inst.typeId);
    if (list) list.push(inst);
    else byType.set(inst.typeId, [inst]);
  }
  const candidates: { typeId: string; inst: PropInstanceLike; tris: number }[] = [];
  for (const [typeId, list] of byType) {
    const b = resolvePropBinding(typeId);
    if (b.kind !== "glb") continue;
    for (const inst of list) candidates.push({ typeId, inst, tris: b.tris });
  }
  const { chosen } = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, {});
  return new Set(chosen.map((c) => c.typeId));
}

describe("Draw-Vertrag des Prop-Backes (K4, Baseline 36 → ≤ 12)", () => {
  it("reale Worldgen-Auswahl: |Atlas-Gruppen| + Pilz + Fallback + Sil ≤ 12 (gemessen: 8)", () => {
    const plan = propBakePlan(realChosenTypes());
    const groups = propBakeGroups(plan);
    const calls = groups.length + 1 /* Pilz (alter Pfad) */ + 1 /* Fallback */ + 1 /* statisches Sil-Rim */;
    expect(calls).toBeLessThanOrEqual(12);
    // Pin-Anhebung 2026-11-30 (Lane m11-render3d-kleindeko-bind K2, Grafik-Todo
    // 1.16): 2 Kleindeko-Extras (moor-totholzast/moor-wurzel, shadow=false)
    // kommen als Atlas-4-Gruppe dazu — 6 Atlas-Gruppen, 18 Tiles, +1 Draw.
    expect(groups.length, "6 Atlas-Meshes (kleindeko-bind K2: Atlas 4 dazu)").toBe(6);
    expect(plan.length, "18 Tiles = 5 Atlanten à 4").toBe(18);
    expect(atlasTileRect(plan.length - 1).atlas, "letzter Tile liegt in Atlas 4 (Kleindeko)").toBe(4);
  });

  it("Shadow-Split: exakt die 6 heute castenden Extras, in 2 Shadow-Gruppen", () => {
    const plan = propBakePlan(realChosenTypes());
    const shadow = plan.filter((e) => e.shadow);
    // Pin-Anhebung 2026-11-30 (Lane m11-render3d-geroell-wandfuss K3, Owner:
    // m11-render3d-propsgltf-instancing): geroell-platte castet JETZT mit —
    // Dom 17:05Z/00:00Z „dunkler Kontakt-Schatten am Wandfuß" gilt für beide
    // Wandfuß-Typen; die 0,7-m-Shadow-Regel des alten Rings gilt am Wandfuß
    // nicht (Lane-Doku K3). Gruppierung unverändert: 2 Shadow-Gruppen
    // (Atlas 0 + Atlas 1, steine/platte teilen Atlas 1).
    expect(shadow.map((e) => e.key)).toEqual([
      "moor-baum-totholz",
      "moor-laternenpfahl",
      "ruinen-obelisk",
      "ruinen-torbogen",
      "geroell-steine",
      "geroell-platte",
    ]);
    const groups = propBakeGroups(plan);
    const shadowGroups = groups.filter((g) => g.shadow);
    expect(shadowGroups.length).toBe(2);
    // Alle Bindungen casten NICHT (K1-Baseline: castShadow=false je GLB-Typ).
    expect(plan.filter((e) => e.kind === "binding" && e.shadow).length).toBe(0);
  });

  it("Pilz bleibt aus dem Backe draußen (Emissive-Pfad), instanzlose Bindungen werden gefiltert", () => {
    const plan = propBakePlan(realChosenTypes());
    expect(plan.find((e) => e.key === PROP_BAKE_EXCLUDED_TYPE)).toBeUndefined();
    // moor_geroell_* haben KEINE Worldgen-Kandidaten (instanzlos bis fels-wiring)
    // → keine Tiles, kein 5. Atlas.
    expect(plan.find((e) => e.key === "moor_geroell_steine")).toBeUndefined();
    expect(plan.find((e) => e.key === "moor_geroell_platte")).toBeUndefined();
    // Ohne Instanz-Filter (Default) sind sie im Plan — API-Vertrag bleibt.
    const full = propBakePlan();
    expect(full.find((e) => e.key === "moor_geroell_steine")).toBeDefined();
  });
});

describe("Backe-Erhalt: bakePropInstances (K1)", () => {
  /** Kleine indizierte Test-Geometrie (2 Tris) mit uv. */
  function testGeo(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3),
    );
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1]), 2));
    geo.setIndex([0, 1, 2]);
    return geo;
  }

  const rect = atlasTileRect(2);
  const atlasSizePx = PROP_ATLAS_TILE_PX * PROP_ATLAS_TILES_PER_ROW;
  const color = { r: 0.25, g: 0.5, b: 0.75 };
  const mat = new THREE.Matrix4().compose(
    new THREE.Vector3(10, 3, 20),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2),
    new THREE.Vector3(2, 2, 2),
  );

  it("Tris exakt erhalten (nicht-indizierte Expansion ändert keine Dreiecke), Attribute fix", () => {
    const out = bakePropInstances({ geo: testGeo(), matrices: [mat, mat], uvRect: rect, atlasSizePx, color });
    expect(out.getAttribute("position").count).toBe(6); // 2 Tris × 2 Instanzen (nicht-indiziert)
    expect([...Object.keys(out.attributes)].sort()).toEqual(["aBaseY", "color", "normal", "position", "uv"]);
    expect(out.index).toBeNull();
  });

  it("Instanz-Matrix gebacken: Weltposition + Sockel-y (aBaseY) je Vertex", () => {
    const out = bakePropInstances({ geo: testGeo(), matrices: [mat], uvRect: rect, atlasSizePx, color });
    const pos = out.getAttribute("position") as THREE.BufferAttribute;
    // Ursprung des Test-Dreiecks (0,0,0) → Weltposition = Instanz-Translation.
    expect(pos.getX(0)).toBeCloseTo(10, 5);
    expect(pos.getY(0)).toBeCloseTo(3, 5);
    expect(pos.getZ(0)).toBeCloseTo(20, 5);
    const baseY = out.getAttribute("aBaseY") as THREE.BufferAttribute;
    for (let i = 0; i < baseY.count; i++) expect(baseY.getX(i)).toBe(3);
  });

  it("UV in die Tile-Content-Region remappt (U über contentX, V über contentY)", () => {
    const out = bakePropInstances({ geo: testGeo(), matrices: [mat], uvRect: rect, atlasSizePx, color });
    const uv = out.getAttribute("uv") as THREE.BufferAttribute;
    const uMin = Math.min(...Array.from({ length: uv.count }, (_, i) => uv.getX(i)));
    const uMax = Math.max(...Array.from({ length: uv.count }, (_, i) => uv.getX(i)));
    const vMin = Math.min(...Array.from({ length: uv.count }, (_, i) => uv.getY(i)));
    const vMax = Math.max(...Array.from({ length: uv.count }, (_, i) => uv.getY(i)));
    expect(uMin).toBeGreaterThanOrEqual(rect.contentX / atlasSizePx);
    expect(uMax).toBeLessThanOrEqual((rect.contentX + rect.contentSize) / atlasSizePx);
    expect(vMin).toBeGreaterThanOrEqual(rect.contentY / atlasSizePx);
    expect(vMax).toBeLessThanOrEqual((rect.contentY + rect.contentSize) / atlasSizePx);
    // Spaltbild der reinen Remap-Helfer.
    expect(uv.getX(0)).toBeCloseTo(remapUvIntoTile(0, rect, atlasSizePx), 7);
    expect(uv.getY(0)).toBeCloseTo(remapUvIntoTileV(0, rect, atlasSizePx), 7);
  });

  it("Vertex-Color konstant je Typ (Linear-Wert des Ziel-Materials)", () => {
    const out = bakePropInstances({ geo: testGeo(), matrices: [mat], uvRect: rect, atlasSizePx, color });
    const col = out.getAttribute("color") as THREE.BufferAttribute;
    for (let i = 0; i < col.count; i++) {
      expect(col.getX(i)).toBeCloseTo(color.r, 7);
      expect(col.getY(i)).toBeCloseTo(color.g, 7);
      expect(col.getZ(i)).toBeCloseTo(color.b, 7);
    }
  });
});

describe("Atlas-/Tile-Mathematik (K1, Vorgänger-Konstanten unverändert)", () => {
  it("Tile 2048², 2×2 je Atlas, Gutter 16 → Content-Region 2016², 4096er-Atlas", () => {
    expect(PROP_ATLAS_TILE_PX).toBe(2048);
    expect(PROP_ATLAS_TILES_PER_ROW).toBe(2);
    expect(PROP_ATLAS_GUTTER_PX).toBe(16);
    const r0 = atlasTileRect(0);
    expect(r0).toEqual({ atlas: 0, x: 0, y: 0, tile: 2048, contentX: 16, contentY: 16, contentSize: 2016 });
    expect(atlasTileRect(3).atlas).toBe(0); // 4 Tiles je Atlas
    expect(atlasTileRect(4).atlas).toBe(1);
    expect(atlasTileRect(15).atlas).toBe(3);
  });

  it("remapUvIntoTile/V: 0 → Gutter-Kante, 1 → Content-Ende (Kanten-Extension außen)", () => {
    const r = atlasTileRect(5);
    const size = 4096;
    expect(remapUvIntoTile(0, r, size)).toBeCloseTo(r.contentX / size, 9);
    expect(remapUvIntoTile(1, r, size)).toBeCloseTo((r.contentX + r.contentSize) / size, 9);
    expect(remapUvIntoTileV(0, r, size)).toBeCloseTo(r.contentY / size, 9);
    expect(remapUvIntoTileV(1, r, size)).toBeCloseTo((r.contentY + r.contentSize) / size, 9);
  });
});

// --- Erhalt-Pins der Vorgänger-Lanes (tris-budget, dezimierung, geroell) ----

describe("Erhalt-Pins (Vorgänger-Lanes, K4)", () => {
  it("PROP_GLB_BINDINGS unverändert (alle 13 Bindungen, Rezept + gemessene Tris)", () => {
    expect(PROP_GLB_BINDINGS).toEqual({
      moor_stone: { recipe: "moor-mooskiesel", tris: 1500 },
      moor_mushroom: { recipe: "moor-leuchtpilz", tris: 600 },
      moor_bush: { recipe: "moor-mooskissen", tris: 1500 },
      ruin_grave: { recipe: "ruinen-grab", tris: 1500 },
      ruin_wall: { recipe: "ruinen-mauer-fragment", tris: 1453 },
      ruin_column: { recipe: "ruinen-saeule-geborsten", tris: 1476 },
      ruin_chapel_wall: { recipe: "ruinen-kapellenwand", tris: 1450 },
      ruin_statue: { recipe: "ruinen-statue", tris: 1195 },
      ruin_well: { recipe: "ruinen-brunnen", tris: 1434 },
      ruin_stairs: { recipe: "ruinen-treppe", tris: 1470 },
      ruin_fallen_arch: { recipe: "ruinen-bogen-gestuerzt", tris: 1453 },
      moor_geroell_steine: { recipe: "geroell-steine", tris: 966 },
      moor_geroell_platte: { recipe: "geroell-platte", tris: 994 },
    });
  });

  it("Budget-/Kontingent-Konstanten unverändert (tris-budget, dezimierung)", () => {
    expect(PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK).toBe(5000);
    expect(PROP_GLB_PRIORITY_QUOTA_TRIS_PER_CHUNK).toBe(1500);
    expect(PROP_GLB_PRIORITY_NAHBAND_EXTRA_TRIS).toBe(1500);
    expect(PROP_GLB_PRIORITY_TYPES).toEqual({ moor_mushroom: 1500 });
    // Dezimierungs-Pin: Pilz-GLB bleibt die 600-Tris-Variante (Grafik-Todo 1.4).
    expect(PROP_GLB_BINDINGS.moor_mushroom.tris).toBe(600);
  });

  it("geroell-bindung-Pin: beide Geröll-Bindungen weiter gepinnt (auch instanzlos)", () => {
    expect(resolvePropBinding("moor_geroell_steine")).toEqual({ kind: "glb", recipe: "geroell-steine", tris: 966 });
    expect(resolvePropBinding("moor_geroell_platte")).toEqual({ kind: "glb", recipe: "geroell-platte", tris: 994 });
  });
});
