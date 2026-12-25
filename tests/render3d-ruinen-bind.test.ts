/**
 * tests/render3d-ruinen-bind.test.ts — Lane m11-render3d-ruinen-bind (K3).
 *
 * Guard für die Worldgen-Bindung der 6 neuen Ruinen-Rezepte (Schmiede-Lane
 * m11-assets-ruinen-props-r2): gepinnte Bindungen (TypeId → Rezept + gemessene
 * Tris), Rezept-Budget ≤ MAX_PROP_TRIANGLES, Chunk-Budget 5000 unverändert,
 * Kopierliste (vite.config PROP_GLB_RECIPES) deckt alle Bindungen ab und die
 * faire Budget-Auswahl lässt JEDEN gebundenen Typ mindestens 1 GLB-Instanz im
 * Worldgen-Feld gewinnen (K4-Vorprüfung, rein deterministisch).
 * Kein WebGL/Canvas — nur reine Funktionen + Set-Daten.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { homedir } from "node:os";
// @ts-ignore
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_PROP_TRIANGLES } from "../assets/world/prop-set";
import { RUINS_SET } from "../assets/world/ruins-set";

/** Rezeptnamen der 6 neuen Ruinen-Typen (Lane m11-assets-ruinen-props-r2). */
const NEU: Record<string, { recipe: string; tris: number }> = {
  ruin_column: { recipe: "ruinen-saeule-geborsten", tris: 1476 },
  ruin_chapel_wall: { recipe: "ruinen-kapellenwand", tris: 1450 },
  ruin_statue: { recipe: "ruinen-statue", tris: 1195 },
  ruin_well: { recipe: "ruinen-brunnen", tris: 1434 },
  ruin_stairs: { recipe: "ruinen-treppe", tris: 1470 },
  ruin_fallen_arch: { recipe: "ruinen-bogen-gestuerzt", tris: 1453 },
};

describe("Bindungen der 6 neuen Ruinen-Typen (K2)", () => {
  it("je TypeId gepinnt: Rezept + gemessene Tris (belege.json der r2-Lane)", async () => {
    const { PROP_GLB_BINDINGS, resolvePropBinding } = await import("../src/render3d/propsGltf");
    for (const [typeId, spec] of Object.entries(NEU)) {
      expect(PROP_GLB_BINDINGS[typeId], typeId).toEqual({ recipe: spec.recipe, tris: spec.tris });
      expect(resolvePropBinding(typeId), typeId).toEqual({ kind: "glb", recipe: spec.recipe, tris: spec.tris });
    }
  });

  it("alle Bindungen halten das Rezept-Budget ≤ MAX_PROP_TRIANGLES (1500)", async () => {
    const { PROP_GLB_BINDINGS } = await import("../src/render3d/propsGltf");
    for (const [typeId, b] of Object.entries(PROP_GLB_BINDINGS)) {
      expect(b.tris, typeId).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
      expect(b.tris, typeId).toBeGreaterThan(0);
    }
  });

  it("RUINS_SET: 6 neue Typen mit Spec der r2-Lane (Höhe, Schatten, Texeldichte, Budget)", () => {
    const heights: Record<string, number> = {
      ruin_column: 3.4, ruin_chapel_wall: 3.6, ruin_statue: 2.6,
      ruin_well: 1.4, ruin_stairs: 1.6, ruin_fallen_arch: 1.2,
    };
    for (const [typeId, h] of Object.entries(heights)) {
      const r = RUINS_SET.props.find((p) => p.id === typeId);
      expect(r, typeId).toBeDefined();
      expect(r!.heightM, typeId).toBe(h);
      expect(r!.castsShadow, typeId).toBe(h > 0.7);
      expect(r!.texelDensity, typeId).toBe(32);
      expect(r!.triangleBudget, typeId).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
      expect(r!.placement.maskOnly, typeId).toBe("walkable");
    }
  });

  it("Kopierliste (vite.config PROP_GLB_RECIPES) deckt alle Bindungen ab", async () => {
    // Specifier berechnet (vite.config liegt außerhalb des tsconfig-Graphen,
    // Muster tests/render3d-dist-assets.test.ts).
    const cfg = (await import("../vite" + ".config")) as { PROP_GLB_RECIPES: string[] };
    const { PROP_GLB_BINDINGS } = await import("../src/render3d/propsGltf");
    const recipes = new Set(cfg.PROP_GLB_RECIPES);
    for (const [typeId, b] of Object.entries(PROP_GLB_BINDINGS)) {
      expect(recipes.has(b.recipe), `${typeId} → ${b.recipe} fehlt in PROP_GLB_RECIPES`).toBe(true);
    }
    for (const spec of Object.values(NEU)) expect(recipes.has(spec.recipe)).toBe(true);
  });

  it("Chunk-Budget unverändert 5000, Worldgen-Seed = Welt-Seed (K3-Freeze)", async () => {
    const { PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, PROP_WORLDGEN_SEED } = await import("../src/render3d/propsGltf");
    expect(PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK).toBe(5000);
    expect(PROP_WORLDGEN_SEED).toBe(1234);
  });
});

describe("Faire Budget-Auswahl (K2-Fix): jeder gebundene Typ kommt im Worldgen vor", () => {
  it("reale Moor+Ruinen-Kandidaten: ALLE 11 gebundenen Typen ≥ 1 gewählte Instanz, Σ Tris je Chunk ≤ 5000", async () => {
    const { FIELD } = await import("../src/render3d/worldfield");
    const { placeProps } = await import("../src/worldgen/props");
    const { MOOR_SET } = await import("../assets/world/moor-set");
    const { selectInstancesWithinBudget, PROP_GLB_BINDINGS, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, PROP_WORLDGEN_SEED } =
      await import("../src/render3d/propsGltf");
    const insts = [
      ...placeProps(FIELD, PROP_WORLDGEN_SEED, MOOR_SET),
      ...placeProps(FIELD, PROP_WORLDGEN_SEED, RUINS_SET),
    ];
    const candidates = insts
      .filter((i) => PROP_GLB_BINDINGS[i.typeId])
      .map((i) => ({ typeId: i.typeId, inst: i, tris: PROP_GLB_BINDINGS[i.typeId].tris }));
    expect(candidates.length).toBeGreaterThan(0);
    const { chosen, skipped } = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    // Geteiltes Chunk-Budget (unverändert): je Chunk Σ Tris ≤ 5000.
    const used = new Map<string, number>();
    for (const c of chosen) {
      const key = `${Math.floor(c.inst.x / 32)},${Math.floor(c.inst.y / 32)}`;
      used.set(key, (used.get(key) ?? 0) + c.tris);
    }
    for (const [, sum] of used) expect(sum).toBeLessThanOrEqual(PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    expect(skipped).toBeGreaterThan(0); // statische Dichte-Cap existiert weiter
    // K4-Vorprüfung: jeder gebundene Typ mit Kandidaten — insbesondere alle
    // 6 neuen Ruinen-Typen — ≥ 1 Instanz. Re-Pin 2026-11-30 (Lane
    // m11-render3d-geroell-bindung K3): die 2 geroell-Bindungen sind bis zum
    // fels-wiring-Job instanzlos im Worldgen (keine Kandidaten) — die
    // Fairness-Zusage gilt weiter für Typen MIT Kandidaten (Semantik
    // unverändert, siehe auch tests/render3d-pilz-tris-budget.test.ts).
    const counts = new Map<string, number>();
    for (const c of chosen) counts.set(c.typeId, (counts.get(c.typeId) ?? 0) + 1);
    const candidateTypes = new Set(candidates.map((c) => c.typeId));
    for (const typeId of Object.keys(PROP_GLB_BINDINGS)) {
      if (!candidateTypes.has(typeId)) continue;
      expect(counts.get(typeId) ?? 0, typeId).toBeGreaterThanOrEqual(1);
    }
    // Und deterministisch: gleiche Eingabe → gleiche Auswahl.
    const again = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    expect(again.chosen.map((c) => [c.typeId, c.inst.x, c.inst.y])).toEqual(chosen.map((c) => [c.typeId, c.inst.x, c.inst.y]));
  });

  it("GLB-Belege der 6 Rezepte liegen in der Schmiede (neuester Job je Rezept)", async () => {
    // Pfad wie vite.config planPropsGlbCopy (Default: ~/.assetforge/done).
    // Kein FS-Layout-Nachmaschen: readdir über Job-Verzeichnisse (absteigend =
    // neuester zuerst); lokale Schmiede fehlt (CI) → stiller Skip-Vertrag.
    // @ts-ignore — Node-Typen sind im Repo nicht installiert.
    const { readdirSync } = await import("node:fs");
    const forge = join(homedir(), "games", ".assetforge", "done");
    let jobs: string[] = [];
    try {
      jobs = readdirSync(forge).sort().reverse();
    } catch {
      return; // keine Schmiede (CI) → stiller Skip, kein FAIL
    }
    for (const spec of Object.values(NEU)) {
      const found = jobs.some((job) => {
        try {
          readFileSync(join(forge, job, `${spec.recipe}.glb`));
          return true;
        } catch {
          return false;
        }
      });
      expect(found, `${spec.recipe}.glb`).toBe(true);
    }
  });
});
