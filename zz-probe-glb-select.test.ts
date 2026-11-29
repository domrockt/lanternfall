import { describe, expect, it } from "vitest";

describe("probe main: GLB-Auswahl", () => {
  it("welche gebundenen Typen werden gewählt?", async () => {
    const wf = await import("./src/render3d/worldfield");
    const { placeProps } = await import("./src/worldgen/props");
    const { MOOR_SET } = await import("./assets/world/moor-set");
    const { RUINS_SET } = await import("./assets/world/ruins-set");
    const pg = await import("./src/render3d/propsGltf");
    const instances = [
      ...placeProps(wf.FIELD, pg.PROP_WORLDGEN_SEED, MOOR_SET),
      ...placeProps(wf.FIELD, pg.PROP_WORLDGEN_SEED, RUINS_SET),
    ];
    const candidates: any[] = [];
    for (const inst of instances) {
      const b = (pg as any).resolvePropBinding(inst.typeId);
      if (b && b.kind === "glb") candidates.push({ typeId: inst.typeId, inst, tris: b.tris });
    }
    const { chosen, skipped } = (pg as any).selectInstancesWithinBudget(candidates, (pg as any).PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    const chosenTypes = new Set(chosen.map((c: any) => c.typeId));
    console.log("candidates:", candidates.length, "chosen:", chosen.length, "skipped:", skipped, "chunks:", (wf.FIELD as any).length);
    for (const t of ["ruin_well", "ruin_fallen_arch", "ruin_stairs", "ruin_statue"]) {
      console.log(t, "kandidaten:", candidates.filter((c: any) => c.typeId === t).length, "gewählt:", chosenTypes.has(t) ? "JA" : "NEIN");
    }
    expect(true).toBe(true);
  });
});
