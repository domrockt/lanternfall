/**
 * tests/render3d-props-bind.test.ts — Lane m11-render3d-props-gltf-bind (K4).
 *
 * Pins auf die Prop-Bindung (K2/K3): Rezept→GLB-Auflösung je Worldgen-TypeId,
 * geteiltes Chunk-Dreiecksbudget (deterministische Auswahl, nahe Chunk-Mitte
 * zuerst), deterministische Worldgen-Platzierung (gleicher Seed ⇒ gleiche
 * Props) und Fallback-Verhalten bei fehlgeschlagenen GLB-Ladungen.
 * Canvas-Stub statt DOM (Muster tests/render3d-details-filter.test.ts);
 * kein WebGL — THREE-Objekte werden nur gebaut, nicht gerendert.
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

describe("Rezept→GLB-Auflösung (K2)", () => {
  it("bindet die 4 Worldgen-TypeIds auf die gemergten Rezept-GLBs (K1-Inventar-Tris)", async () => {
    const { resolvePropBinding, PROP_GLB_BINDINGS } = await import("../src/render3d/propsGltf");
    expect(Object.fromEntries(Object.entries(PROP_GLB_BINDINGS).map(([k, v]) => [k, v.recipe]))).toEqual({
      moor_stone: "moor-mooskiesel",
      moor_mushroom: "moor-leuchtpilz",
      moor_bush: "moor-mooskissen",
      ruin_grave: "ruinen-grab",
      // Lane m11-render3d-propsgltf-ruinen (K2): mauer-fragment an ruin_wall gebunden.
      ruin_wall: "ruinen-mauer-fragment",
      // Lane m11-render3d-ruinen-bind (K2): die 6 neuen Ruinen-Rezepte (Schmiede-Lane
      // m11-assets-ruinen-props-r2, TypeIds/Spec aus deren Lane-Doku K5).
      ruin_column: "ruinen-saeule-geborsten",
      ruin_chapel_wall: "ruinen-kapellenwand",
      ruin_statue: "ruinen-statue",
      ruin_well: "ruinen-brunnen",
      ruin_stairs: "ruinen-treppe",
      ruin_fallen_arch: "ruinen-bogen-gestuerzt",
      // Lane m11-render3d-geroell-bindung (K3): die 2 Geröll-Rezepte (Schmiede-
      // Lane m11-assets-geroell-fuss). NEUE TypeIds — das Worldgen kennt Geröll
      // am Wandfuß noch nicht (Platzierung = fels-wiring-Job); bis dahin
      // instanzlos (Übergangs-Sichtbarkeit über die GEROELL-Extras in
      // propsGltf.ts, Muster obelisk/torbogen).
      moor_geroell_steine: "geroell-steine",
      moor_geroell_platte: "geroell-platte",
    });
    // Tris = K1-Inventar-Messung (Budget-Fahrer, .evidence/k1-inventory.json +
    // Lane-Doku m11-render3d-propsgltf-ruinen: mauer-fragment c7e7 = 1453;
    // belege.json der r2-Lane: 1476/1450/1195/1434/1470/1453).
    // Re-Pin 2026-11-30 (Lane m11-props-pilz-dezimierung K2/K3): moor_mushroom
    // fährt das dezimierte 600-Tris-GLB (gltfpack -si 0.40 -se 0.04, GLB-Accessor
    // 600, md5 8a41f3da) — Zielband >= 12 Pilz feldweit (Grafik-Todo 1.4).
    const expectedTris: Record<string, number> = {
      moor_stone: 1500, moor_mushroom: 600, moor_bush: 1500, ruin_grave: 1500, ruin_wall: 1453,
      ruin_column: 1476, ruin_chapel_wall: 1450, ruin_statue: 1195,
      ruin_well: 1434, ruin_stairs: 1470, ruin_fallen_arch: 1453,
      // Lane m11-render3d-geroell-bindung (K3): GLB-Accessor-Zählung der Probe
      // (geroell-bind-vorher.json, Zählbasis countGlbTris wie K1-Inventar).
      moor_geroell_steine: 966, moor_geroell_platte: 994,
    };
    for (const [k, b] of Object.entries(PROP_GLB_BINDINGS)) expect(b.tris).toBe(expectedTris[k]);
    // ruin_wall ist jetzt gebunden; ruin_fence hat weiter kein Einzel-GLB → Fallback.
    expect(resolvePropBinding("ruin_wall")).toEqual({ kind: "glb", recipe: "ruinen-mauer-fragment", tris: 1453 });
    expect(resolvePropBinding("ruin_fence")).toEqual({ kind: "fallback" });
    expect(resolvePropBinding("unbekannt")).toEqual({ kind: "fallback" });
  });

  it("Budget-Konstante eingefroren (K3, Herleitung Lane-Doku)", async () => {
    const { PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, PROP_WORLDGEN_SEED } = await import("../src/render3d/propsGltf");
    expect(PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK).toBe(5000);
    expect(PROP_WORLDGEN_SEED).toBe(1234); // = Welt-Seed (worldfield SEED)
  });
});

describe("geteiltes Chunk-Dreiecksbudget (K3)", () => {
  it("nimmt je Chunk höchstens Budget/Tris Instanzen — GETEILT über Typen", async () => {
    const { selectInstancesWithinBudget } = await import("../src/render3d/propsGltf");
    const mk = (typeId: string, x: number, y: number) => ({ typeId, inst: { typeId, x, y, scale: 1, rotDeg: 0 }, tris: 1500 });
    // 6 Kandidaten im selben Chunk (0,0), Budget 5000 → 3 × 1500 = 4500 passen.
    const candidates = [mk("a", 4, 4), mk("b", 5, 5), mk("a", 6, 6), mk("b", 7, 7), mk("a", 8, 8), mk("b", 9, 9)];
    const { chosen, skipped } = selectInstancesWithinBudget(candidates, 5000);
    expect(chosen.length).toBe(3);
    expect(skipped).toBe(3);
  });

  it("wählt die der Chunk-Mitte nächsten Instanzen zuerst (deterministisch)", async () => {
    const { selectInstancesWithinBudget } = await import("../src/render3d/propsGltf");
    const mk = (typeId: string, x: number, y: number) => ({ typeId, inst: { typeId, x, y, scale: 1, rotDeg: 0 }, tris: 1500 });
    // Chunk-Mitte (16,16): der nahe Kandidat (15,15) muss gewinnen, der ferne (1,1) fliegt.
    const { chosen } = selectInstancesWithinBudget([mk("fern", 1, 1), mk("nah", 15, 15)], 1500);
    expect(chosen.map((c) => c.typeId)).toEqual(["nah"]);
  });

  it("Budget gilt je Chunk (zwei Chunks → je eine Instanz), Ergebnis total geordnet", async () => {
    const { selectInstancesWithinBudget } = await import("../src/render3d/propsGltf");
    const mk = (typeId: string, x: number, y: number) => ({ typeId, inst: { typeId, x, y, scale: 1, rotDeg: 0 }, tris: 1500 });
    const { chosen, skipped } = selectInstancesWithinBudget([mk("a", 1, 1), mk("a", 33, 1)], 1500);
    expect(chosen.length).toBe(2); // verschiedene Chunks (0,0) und (1,0)
    expect(skipped).toBe(0);
    expect(chosen[0].typeId <= chosen[1].typeId).toBe(true);
  });
});

describe("deterministische Worldgen-Platzierung (K2)", () => {
  it("gleicher Seed ⇒ byte-identische Prop-Liste über die Render-Feld-API", async () => {
    const { generateChunks } = await import("../src/worldgen/terrain");
    const { placeProps } = await import("../src/worldgen/props");
    const { MOOR_SET } = await import("../assets/world/moor-set");
    const { RUINS_SET } = await import("../assets/world/ruins-set");
    const a = [
      ...placeProps(generateChunks(0, 0, 3, 3, 1234), 1234, MOOR_SET),
      ...placeProps(generateChunks(0, 0, 3, 3, 1234), 1234, RUINS_SET),
    ];
    const b = [
      ...placeProps(generateChunks(0, 0, 3, 3, 1234), 1234, MOOR_SET),
      ...placeProps(generateChunks(0, 0, 3, 3, 1234), 1234, RUINS_SET),
    ];
    expect(a.length).toBe(b.length);
    expect(a.length).toBeGreaterThan(300); // Ist: 247 moor + 136 ruins (K2-Messung)
    expect(JSON.stringify(a.map((p) => [p.typeId, p.x, p.y, p.scale, p.rotDeg]))).toBe(
      JSON.stringify(b.map((p) => [p.typeId, p.x, p.y, p.scale, p.rotDeg])),
    );
  });
});

describe("Low-Poly-Fallback (K2/K3)", () => {
  it("alle 12 Worldgen-TypeIds haben Fallback-Geometrie (Palettenfarbe + Höhe)", async () => {
    const { fallbackPropFor } = await import("../src/render3d/props");
    for (const typeId of [
      "moor_stone", "moor_mushroom", "moor_bush",
      "ruin_grave", "ruin_wall", "ruin_fence",
      // Lane m11-render3d-ruinen-bind (K2): Fallback-Silhouetten für die neuen Typen
      // (Ladefehler-Pfad — Requisiten verschwinden nie, v1-Lektion).
      "ruin_column", "ruin_chapel_wall", "ruin_statue", "ruin_well", "ruin_stairs", "ruin_fallen_arch",
    ]) {
      const fb = fallbackPropFor(typeId);
      expect(fb, typeId).not.toBeNull();
      expect(fb!.geo.getAttribute("position")).toBeInstanceOf(THREE.BufferAttribute);
      expect(fb!.height).toBeGreaterThan(0);
    }
    expect(fallbackPropFor("unbekannt")).toBeNull();
  });

  it("fehlgeschlagene GLB-Ladungen (404) → Fallback-Meshes + Status-Flags, 0 geworfene Fehler", async () => {
    vi.stubGlobal("fetch", (() => Promise.resolve(new Response("fehlt", { status: 404 }))) as typeof fetch);
    const { PropFieldGltf } = await import("../src/render3d/propsGltf");
    const field = new PropFieldGltf(48, 48);
    const status = await field.ready;
    // Alle 11 gelieferten gebundenen Rezepte + 8 Extras schlagen fehl (Route
    // fehlt). Die 2 geroell-Bindungen (K3, moor_geroell_*) sind bis zum
    // fels-wiring-Job instanzlos im Worldgen → keine Ladeversuche.
    // Re-Pin 2026-11-30 (kleindeko-bind K2): 17 → 19 (+2 Kleindeko-Extras).
    expect(status.failed.length).toBe(19);
    expect(status.glbInstances).toBe(0);
    // Dauerhaft-Fallback-Typen (nur noch fence), dann die gebundenen
    // Positionen auf Fallback (deterministische Reihenfolge: ungebunden → gebunden).
    expect(status.fallback).toEqual([
      "ruin_fence",
      "moor_bush", "moor_mushroom", "moor_stone",
      "ruin_chapel_wall", "ruin_column", "ruin_fallen_arch",
      "ruin_grave", "ruin_stairs", "ruin_statue", "ruin_wall", "ruin_well",
    ]);
    // ruin_wall läuft jetzt über die Budget-Auswahl (gebunden) — bei 404 nur die
    // auserwählten Positionen auf Fallback; daher weniger Instanzen als zuvor
    // (vorher ungedeckelte Low-Poly-Platzierung, siehe Lane-Doku m11-render3d-propsgltf-ruinen).
    expect(status.fallbackInstances).toBeGreaterThan(60);
    expect(status.ready).toBe(true);
    // Feld bleibt belegt: Fallback-Meshes sind in der Gruppe (v1-Lektion).
    expect(field.group.children.length).toBeGreaterThan(2);
    vi.unstubAllGlobals();
  });
});
