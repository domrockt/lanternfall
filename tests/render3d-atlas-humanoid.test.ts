/**
 * Tests Lane m11-render3d-atlas-humanoid-classes (K4).
 *
 * Rein ohne WebGL: Rezept-Atlas-Zuordnung (Sim-Typ → Klasse/Sheet) muss
 * DETERMINISTISCH sein (Index = defIndex = ENEMY_LIST-Order, SimView.type
 * wird von simSource.ts aus soa.type gespiegelt), Fallback-Verhalten für
 * ungebundene Typen gepinnt, Instanz-Kapazität ENEMY_SOA_CAPACITY unverändert.
 * Sheet-Assets (public/v2/enemies/) werden per fs geprüft — der Renderer
 * lädt sie zur Laufzeit über denselben Pfad (fetch /v2/enemies/<id>/atlas.png).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ENEMY_LIST } from "../src/data";
import { ENEMY_SOA_CAPACITY } from "../src/sim/state";
import {
  ATLAS_COLS,
  ATLAS_DIRS,
  ATLAS_ROWS,
  atlasCellOrigin,
  billboardCellUv,
  createAtlasLookup,
  planAtlasBlocks,
} from "../src/render3d/sprites";
import { TYPE_CLASS_IDS, SHEET_CLASSES } from "../src/render3d/billboards";

// public/v2/enemies liegt am Repo-Root; import.meta.url ist die Testdatei.
const ROOT = new URL("..", import.meta.url).pathname;

describe("K4 Typ → Klasse/Sheet-Zuordnung (deterministisch)", () => {
  it("TYPE_CLASS_IDS ist Index = defIndex = ENEMY_LIST-Order (SimView.type-Vertrag)", () => {
    expect(TYPE_CLASS_IDS).toHaveLength(ENEMY_LIST.length);
    // Jeder Sim-Typ ist gebunden (30/30): keine null-Einträge
    expect(TYPE_CLASS_IDS.every((c) => c !== null)).toBe(true);
    // Zuordnung identisch mit der Def-Order (simSource: defIndex = ENEMY_LIST.indexOf(def))
    for (let t = 0; t < ENEMY_LIST.length; t++) {
      expect(TYPE_CLASS_IDS[t]).toBe(ENEMY_LIST[t].id);
    }
  });

  it("Gepinnte Familien-Vertreter (K2) und Proc-Klassen (K3) an ihren defIndex", () => {
    // K2: Familien-Vertreter
    expect(TYPE_CLASS_IDS[ENEMY_LIST.findIndex((e) => e.id === "ghoul")]).toBe("ghoul");
    expect(TYPE_CLASS_IDS[ENEMY_LIST.findIndex((e) => e.id === "cultist")]).toBe("cultist");
    expect(TYPE_CLASS_IDS[ENEMY_LIST.findIndex((e) => e.id === "knight")]).toBe("knight");
    expect(TYPE_CLASS_IDS[ENEMY_LIST.findIndex((e) => e.id === "imp")]).toBe("imp");
    // K3: Proc-Anim-Klassen (Alt-Spec + Group-Spec)
    for (const id of [
      "wolf", "slime", "crow", "bog_rat", "toad", "spider", "centipede", "mudling",
      "wisp", "horror", "bomber", "treant", "bat", "reaper_bat",
    ]) {
      expect(TYPE_CLASS_IDS[ENEMY_LIST.findIndex((e) => e.id === id)]).toBe(id);
    }
  });

  it("SHEET_CLASSES deckt exakt die 26 Sheet-Klassen ab (16 Humanoide + 10 Forge-Sheets)", () => {
    const ids = SHEET_CLASSES.map((s) => s.classId).sort();
    expect(ids).toEqual(
      [
        "abom", "banshee", "bogzombie", "cultist", "gargoyle", "ghoul", "golem",
        "harpy", "imp", "knight", "lich", "scarecrow", "skeleton", "voidcaller",
        "witchling", "wraith",
        "bat", "bog_rat", "crow", "reaper_bat", "spider", "wisp",
        // enforced Forge-Sheets Runde 3 (Lane m11-assets-enforced-sheets-bind)
        "horror", "toad", "wolf", "mudling",
      ].sort(),
    );
    // Sheet-Klassen dürfen KEIN Rezept-Bake sein (Rezepte sind die Humanoid-16
    // OHNE -prop-Datei) — Determinismus: ein Class-Id erscheint genau einmal
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("Sheet-Assets liegen unter dem Laufzeit-Pfad (fetch /v2/enemies/<id>/atlas.png)", () => {
    for (const s of SHEET_CLASSES) {
      const png = `${ROOT}public/v2/enemies/${s.classId}/atlas.png`;
      expect(existsSync(png), `fehlt: ${png}`).toBe(true);
      const meta = JSON.parse(readFileSync(`${ROOT}public/v2/enemies/${s.classId}/sheet.json`, "utf8"));
      expect(meta.id).toBe(s.classId);
      expect(meta.cellPx).toBe(96); // 96px-Zellen (VRAM-FIX cell96, 2304²-Atlas)
      expect(meta.cols).toBe(4);
      expect(meta.rows).toBe(4);
      expect(meta.worldHeightM).toBeCloseTo(s.heightM); // SSOT-Höhe == Renderer
    }
  });
});

describe("K4 Fallback-Verhalten für ungebundene Typen (createAtlasLookup)", () => {
  const inputs = [
    { classId: "wolf", recipe: { heightM: 0.72 } },
    { classId: "ghoul", heightM: 1.1 },
  ];

  it("Typ ohne Klasse → eigener Mock-Block, Crash-frei, Mock-Höhen", () => {
    const plan = planAtlasBlocks(2, 3);
    const lookup = createAtlasLookup(inputs as never, ["wolf", null, null], plan);
    expect(lookup.status.real).toEqual(["wolf", "ghoul"]);
    expect(lookup.status.fallback).toEqual(["type1", "type2"]);
    expect(lookup.blockForType(0)).toBe(0); // wolf → eigener Block
    expect(lookup.blockForType(1)).toBe(2); // mockBlock(2) + 0
    expect(lookup.blockForType(2)).toBe(3); // mockBlock(2) + 1
    expect(lookup.isRealType(1)).toBe(false);
    expect(lookup.worldHeightForType(1)).toBeCloseTo(1.1); // Mock-Höhe Irrlicht
    expect(lookup.worldHeightForType(99)).toBe(1); // Typ außerhalb → neutral
  });

  it("Klasse im Mapping, aber nicht gebacken → Mock-Fallback (kein Crash)", () => {
    const plan = planAtlasBlocks(1, 3);
    const lookup = createAtlasLookup([inputs[0]] as never, ["wolf", "ghoul", null], plan);
    expect(lookup.blockForType(0)).toBe(0);
    expect(lookup.blockForType(1)).toBe(1); // ghoul nicht gebacken → Mock
    expect(lookup.status.fallback).toEqual(["type1", "type2"]);
  });

  it("Sheet-Eingabe: heightM aus der Sheet-Meta (nicht aus recipe)", () => {
    const plan = planAtlasBlocks(2, 1);
    const lookup = createAtlasLookup(
      [
        { classId: "wolf", recipe: { heightM: 0.72 } },
        { classId: "ghoul", heightM: 1.1 },
      ] as never,
      ["wolf", "ghoul"],
      plan,
    );
    expect(lookup.worldHeightForType(0)).toBeCloseTo(0.72);
    expect(lookup.worldHeightForType(1)).toBeCloseTo(1.1);
  });
});

describe("K4 Atlas-Layout + UV-Spiegel (Shader-Vertrag)", () => {
  it("31 Blöcke (30 Klassen + 1 Mock-Reserve) → 6/Kante → 2304² (cell96-FIX, war 128/3072²)", () => {
    const plan = planAtlasBlocks(30, 1);
    expect(plan.blocks).toBe(6);
    expect(plan.blocks * 96 * ATLAS_COLS).toBe(2304); // Atlas-Kante px
    expect(plan.mockBlock).toBe(30);
  });

  it("Zell-Ursprung: Block-Gitter 2D (Regression, kein Linear-Clamp)", () => {
    // Block 14 (erster Sheet-Block in Reihe 3 des 6er-Gitters bei 30 Klassen)
    const o = atlasCellOrigin(14, 2, 1, 6);
    expect(o.px).toBe((2 * ATLAS_COLS + 2) * 96);
    expect(o.py).toBe((2 * ATLAS_ROWS + 1) * 96);
  });

  it("billboardCellUv ist der BILLBOARD_FRAG-Spiegel (Block/Flip/Row-0-oben)", () => {
    // facing 1 (Seite, mx = uv.x) vs facing 5 (gleiche dir, mx = 1 - uv.x):
    // gleiche Zelle, Flip kehrt mx innerhalb der Zelle um (Δu = 0.5 Zellen).
    const edge = 6 * ATLAS_COLS;
    const uvNoFlip = billboardCellUv(14, 2, 1, 6, { x: 0.25, y: 0.75 });
    const uvFlip = billboardCellUv(14, 2, 5, 6, { x: 0.25, y: 0.75 });
    expect(uvFlip.u).toBeCloseTo(uvNoFlip.u + 0.5 / edge); // mx 0.25 → 0.75
    expect(uvNoFlip.v).toBeCloseTo(uvFlip.v); // dir identisch (facing mod 4)
    const uvCenter = billboardCellUv(14, 2, 1, 6, { x: 0.5, y: 0.5 });
    const uvCenterFlip = billboardCellUv(14, 2, 5, 6, { x: 0.5, y: 0.5 });
    expect(uvCenter.u).toBeCloseTo(uvCenterFlip.u); // bei mx=0.5 Flip-invariant
    // dir = facing mod ATLAS_DIRS
    expect(ATLAS_DIRS).toBe(4);
    expect(ATLAS_COLS).toBe(4);
  });
});

describe("K4 Instanz-Kapazität unverändert", () => {
  it("ENEMY_SOA_CAPACITY bleibt 1024 (Fix K2 der capacity-512-Lane)", () => {
    expect(ENEMY_SOA_CAPACITY).toBe(1024);
  });
});
