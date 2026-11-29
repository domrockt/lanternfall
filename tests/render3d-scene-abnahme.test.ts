/**
 * tests/render3d-scene-abnahme.test.ts — Lane m11-render3d-scene-abnahme (K4).
 *
 * Guard-Pins für die Szenen-Abnahme Moor-Nacht (Canvas-Stub-Muster
 * tests/render3d-post-grade.test.ts — THREE-Objekte werden nur gebaut,
 * nicht gerendert):
 *   (a) Nacht-Lichter an: LightsRig baut Mond (kühl, 0,9) + Laterne (warm,
 *       PAL 21, > 0) + Moor-Nebel; Biom-Mix hält Nacht-Palette (kein Tag-Weiß),
 *   (b) Gegner-Instanzen > 0: billboardInstanceCount zählt die SoA-Sicht
 *       (enemyCount gewinnt, Kapazitäts-Clip),
 *   (c) Requisiten-Instanzen > 0: Budget-Auswahl nimmt Instanzen an (determin-
 *      istisch) und die 4 Moor-/Ruinen-TypeIds sind auf Schmiede-GLBs gebunden,
 *   (d) Boss-Verkabelung (K6): Boss-Atlas-Texturen liegen im Repo-Pfad
 *       public/v2/bosses/<id>/ (boss.json + atlas.png je der 6 Ids) — die
 *       Datei-Existenz ist der Pin dafür, dass loadBossTextures im Spiel-Entry
 *       liefern kann (Fetch-Pfad = Austausch-SSOT, keine Rezept-Claims).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync, existsSync } from "node:fs";
import { PAL, C } from "../src/palette";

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

afterAll(() => {
  vi.unstubAllGlobals(); // Reviewer-Befund 7: Stub-Sauberkeit über den Worker hinaus
});

describe("Nacht-Lichter an (K2: Moor-Nacht, keine Tag-Szene)", () => {
  it("Mond kühl + Laterne warm an + Moor-Nebel sind ab Boot gesetzt", async () => {
    const { LightsRig } = await import("../src/render3d/lights");
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    // Mond: kühl (paleMist), an (0,9), wirft Schatten (Mondlicht-Schattenwurf).
    expect(rig.moon.intensity).toBeGreaterThan(0);
    expect(rig.moon.color.getHex()).toBe(PAL[9]);
    expect(rig.moon.castShadow).toBe(true);
    // Laterne am Spieler: warm (lantern), an.
    expect(rig.lantern.color.getHex()).toBe(PAL[C.lantern]);
    expect(rig.lantern.intensity).toBeGreaterThan(0);
    // Distanznebel + dunkler Nachthimmel (Moor-Nacht, kein Tageshimmel).
    expect(scene.fog).not.toBeNull();
    expect((scene.background as THREE.Color).getHex()).toBe(PAL[1]); // nightDeep
    rig.update(48, 48, 0);
    expect(rig.lantern.position.z).toBeCloseTo(48, 5);
  });

  it("Biom-Mix hält Nacht-Palette: Fog/Himmel bleiben dunkel (luma < 90/255)", async () => {
    const { LightsRig } = await import("../src/render3d/lights");
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    rig.setBiome([1, 0, 0]); // moor-Zone
    const fog = scene.fog as THREE.Fog;
    // getHex konvertiert linear→sRGB (kein exakter Hex-Roundtrip) — Pin: dunkel.
    const [r, g, b] = fog.color.toArray().map((v) => Math.round(v * 255));
    const fogLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    expect(fogLuma).toBeLessThan(90); // Moor-Zonen-Fog = PAL 3 nightMid (dunkel)
    // Hintergrund = Fog-Horizont, spürbar dunkler (Muster lights.ts setBiome).
    const bg = scene.background as THREE.Color;
    expect(bg.toArray()[2]).toBeLessThanOrEqual(fog.color.toArray()[2] * 0.56 + 1e-3);
  });
});

describe("Gegner-Instanzen > 0 (K3: Atlas-Billboards im Draw)", () => {
  it("billboardInstanceCount zählt lebende Slots und clippt auf die Kapazität", async () => {
    const { billboardInstanceCount, BILLBOARD_INSTANCE_CAPACITY } = await import("../src/render3d/billboards");
    expect(billboardInstanceCount({ count: 300 })).toBe(300);
    expect(billboardInstanceCount({ count: 0, enemyCount: () => 12 })).toBe(12); // enemyCount gewinnt
    expect(billboardInstanceCount({ count: 99_999 })).toBe(BILLBOARD_INSTANCE_CAPACITY);
    expect(BILLBOARD_INSTANCE_CAPACITY).toBeGreaterThan(0);
  });
});

describe("Requisiten-Instanzen > 0 (K2: Schmiede-Requisiten statt Kloetze)", () => {
  it("Budget-Auswahl nimmt Instanzen an (deterministisch, nahe Chunk-Mitte zuerst)", async () => {
    const { selectInstancesWithinBudget } = await import("../src/render3d/propsGltf");
    const inst = (x: number, y: number) => ({ typeId: "moor_mushroom", x, y, rotDeg: 0, scale: 1 });
    const candidates = [inst(10, 10), inst(11, 11), inst(12, 12)].map((inst) => ({
      typeId: inst.typeId,
      inst,
      tris: 1500,
    }));
    const { chosen, skipped } = selectInstancesWithinBudget(candidates, 4000);
    expect(chosen.length).toBeGreaterThan(0); // Instanzen > 0
    expect(chosen.length + skipped).toBe(candidates.length);
    // Determinismus: gleiche Eingabe → gleiche Auswahl.
    const again = selectInstancesWithinBudget(candidates, 4000);
    expect(again.chosen.map((c) => c.inst)).toEqual(chosen.map((c) => c.inst));
  });

  it("Moor-/Ruinen-TypeIds sind auf Schmiede-GLBs gebunden (Pilz= Pilz, Stein = Stein, Grab = Grab)", async () => {
    const { PROP_GLB_BINDINGS } = await import("../src/render3d/propsGltf");
    expect(PROP_GLB_BINDINGS.moor_mushroom.recipe).toBe("moor-leuchtpilz");
    expect(PROP_GLB_BINDINGS.moor_stone.recipe).toBe("moor-mooskiesel");
    expect(PROP_GLB_BINDINGS.ruin_grave.recipe).toBe("ruinen-grab");
    expect(PROP_GLB_BINDINGS.moor_bush.recipe).toBe("moor-mooskissen");
  });
});

describe("Boss-Verkabelung (K6: Register im Renderer-Boot möglich)", () => {
  it("public/v2/bosses/<id>/ trägt boss.json + atlas.png für alle 6 Bosse", async () => {
    const { BOSS_IDS } = await import("../src/render3d/bosses");
    expect(BOSS_IDS.length).toBe(6);
    for (const id of BOSS_IDS) {
      const base = new URL("../public/v2/bosses/", import.meta.url);
      const dir = new URL(`${id}/`, base);
      expect(existsSync(new URL("boss.json", dir).pathname), `${id}/boss.json`).toBe(true);
      expect(existsSync(new URL("atlas.png", dir).pathname), `${id}/atlas.png`).toBe(true);
      const manifest = JSON.parse(readFileSync(new URL("boss.json", dir).pathname, "utf8")) as { id?: string };
      expect(manifest.id ?? id).toBe(id);
    }
  });
});
