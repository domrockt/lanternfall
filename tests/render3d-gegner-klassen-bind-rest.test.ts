/**
 * tests/render3d-gegner-klassen-bind-rest.test.ts — Lane
 * m11-render3d-gegner-klassen-bind-rest (K2 Teil 1, K3-Pins, K5 Teil 2).
 *
 * Vertrag: 22 Sheet-Klassen (16 Humanoide + 6 Forge-Sheets) + 8 Proc-Klassen
 * = alle 30 ENEMY_LIST-Ids, disjunkt; Höhen-SSOT HEIGHT_BY_CLASS unverändert;
 * genau ein Sheet-Schweber (wisp); die 6 Forge-Sheets liegen als 384x384-RGBA
 * am Laufzeitpfad und sind NICHT mehr im Proc-Bake.
 *
 * Rein ohne WebGL (PNG-Header/Bytes via fs), Muster
 * tests/render3d-zellframing-rest-b.test.ts.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path/zlib bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { inflateSync } from "node:zlib";
import { ENEMY_LIST } from "../src/data";
import { CELL, ATLAS_COLS, createAtlasLookup, planAtlasBlocks } from "../src/render3d/sprites";
import {
  BILLBOARD_ALPHA_TEST_BYTE,
  HEIGHT_BY_CLASS,
  RECIPE_CLASS_IDS,
  SHEET_CLASSES,
  TYPE_CLASS_IDS,
  measureCellContent,
} from "../src/render3d/billboards";

const ROOT = new URL("..", import.meta.url).pathname;
const ENEMIES = `${ROOT}public/v2/enemies/`;

const HUMANOID_16 = [
  "ghoul", "cultist", "knight", "imp", "skeleton", "bogzombie", "witchling",
  "scarecrow", "banshee", "golem", "harpy", "lich", "wraith", "gargoyle",
  "abom", "voidcaller",
] as const;
const FORGE_6 = ["bat", "bog_rat", "crow", "reaper_bat", "spider", "wisp"] as const;
const SHEET_22 = [...HUMANOID_16, ...FORGE_6] as const;
const PROC_8 = ["wolf", "slime", "toad", "centipede", "mudling", "horror", "bomber", "treant"] as const;

/** E1: Rezept-heightM der -prop.json = HEIGHT_BY_CLASS der 6. */
const E1_HEIGHT: Record<string, number> = {
  bat: 1.0,
  bog_rat: 0.72,
  crow: 0.85,
  reaper_bat: 1.15,
  spider: 0.59,
  wisp: 0.95,
};

/** HEIGHT_BY_CLASS aller 30 Klassen — unverändert gegen main (Drift-Pin). */
const ALL_HEIGHT: Record<string, number> = {
  bog_rat: 0.72, wisp: 0.95, mudling: 0.94, crow: 0.85, bogzombie: 1.05,
  toad: 0.74, skeleton: 1.1, bat: 1.0, ghoul: 1.1, witchling: 0.9,
  slime: 0.74, scarecrow: 1.3, wolf: 0.72, banshee: 1.2, golem: 1.6,
  spider: 0.59, cultist: 1.1, bomber: 0.72, knight: 1.25, harpy: 1.1,
  lich: 1.4, wraith: 1.2, treant: 2.1, imp: 0.85, horror: 1.35,
  centipede: 0.34, gargoyle: 1.3, reaper_bat: 1.15, abom: 1.5,
  voidcaller: 1.35,
};

/** Minimaler RGBA-8-bit-PNG-Leser (Format der Atlanten). */
function decodePng(path: string): { w: number; h: number; rgba: Uint8Array } {
  const d = readFileSync(path);
  expect(d.readUInt32BE(0), "PNG-Signatur").toBe(0x89504e47);
  const w = d.readUInt32BE(16);
  const h = d.readUInt32BE(20);
  expect(d[24], "8-bit").toBe(8);
  expect(d[25], "RGBA").toBe(6);
  expect(d[28], "non-interlaced").toBe(0);
  const idat: Uint8Array[] = [];
  let len = 0;
  let off = 8;
  while (off < d.length) {
    const clen = d.readUInt32BE(off);
    const type = d.toString("ascii", off + 4, off + 8);
    if (type === "IDAT") {
      idat.push(d.subarray(off + 8, off + 8 + clen));
      len += clen;
    }
    off += 12 + clen;
  }
  const packed = new Uint8Array(len);
  let po = 0;
  for (const ch of idat) {
    packed.set(ch, po);
    po += ch.length;
  }
  const raw = inflateSync(packed) as unknown as Uint8Array;
  const bpp = 4;
  const stride = w * bpp;
  const out = new Uint8Array(w * h * bpp);
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[pos++];
    const line = raw.subarray(pos, pos + stride);
    pos += stride;
    const o = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[o + x - bpp] : 0;
      const b = y > 0 ? out[o - stride + x] : 0;
      const c = x >= bpp && y > 0 ? out[o - stride + x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[o + x] = v & 0xff;
    }
  }
  return { w, h, rgba: out };
}

describe("Klassen-Bindung: 22 Sheets + 8 Proc (Teil 1)", () => {
  it("SHEET_CLASSES = 22, RECIPE_CLASS_IDS = 8, disjunkt, Vereinigung = alle 30", () => {
    expect(SHEET_CLASSES.map((s) => s.classId).sort()).toEqual([...SHEET_22].sort());
    expect([...RECIPE_CLASS_IDS].sort()).toEqual([...PROC_8].sort());
    const sheet = new Set(SHEET_CLASSES.map((s) => s.classId));
    for (const id of RECIPE_CLASS_IDS) expect(sheet.has(id), `${id} doppelt`).toBe(false);
    const union = new Set([...sheet, ...RECIPE_CLASS_IDS]);
    expect(union.size).toBe(30);
    const enemyIds = ENEMY_LIST.map((e) => e.id).sort();
    expect([...union].sort()).toEqual(enemyIds);
    // TYPE_CLASS_IDS bleibt Index = defIndex und 30/30 gebunden.
    expect(TYPE_CLASS_IDS).toHaveLength(30);
    expect(TYPE_CLASS_IDS.every((c) => c !== null)).toBe(true);
    for (let t = 0; t < ENEMY_LIST.length; t++) expect(TYPE_CLASS_IDS[t]).toBe(ENEMY_LIST[t].id);
  });

  it("Höhen: E1 der 6 = sheet.json.worldHeightM; HEIGHT_BY_CLASS aller 30 unverändert", () => {
    for (const id of FORGE_6) {
      const s = SHEET_CLASSES.find((x) => x.classId === id)!;
      expect(s.heightM, id).toBe(E1_HEIGHT[id]);
      const meta = JSON.parse(readFileSync(`${ENEMIES}${id}/sheet.json`, "utf8"));
      expect(meta.worldHeightM, `${id} sheet.json`).toBe(E1_HEIGHT[id]);
      expect(meta.worldHeightMAltHeuristik, `${id} Alt-Wert`).toBeTypeOf("number");
    }
    expect(HEIGHT_BY_CLASS.size).toBe(30);
    for (const e of ENEMY_LIST) {
      expect(HEIGHT_BY_CLASS.get(e.id), e.id).toBe(ALL_HEIGHT[e.id]);
    }
  });

  it("Hover: genau wisp in SHEET_CLASSES; Rezept-move konsistent", () => {
    expect(SHEET_CLASSES.filter((s) => s.hover).map((s) => s.classId)).toEqual(["wisp"]);
    const move = (file: string) =>
      JSON.parse(readFileSync(`${ROOT}assets/recipes/enemies/${file}`, "utf8")).move;
    expect(move("wisp.json")).toBe("hover");
    expect(move("bat.json")).toBe("walk");
    expect(move("crow.json")).toBe("walk");
    expect(move("reaper-bat.json")).toBe("walk");
  });

  it("22 Sheets: atlas.png 384x384 RGBA (= CELL*ATLAS_COLS)", () => {
    const edge = CELL * ATLAS_COLS;
    expect(edge).toBe(384);
    for (const s of SHEET_CLASSES) {
      const { w, h } = decodePng(`${ENEMIES}${s.classId}/atlas.png`);
      expect(w, `${s.classId} Breite`).toBe(edge);
      expect(h, `${s.classId} Höhe`).toBe(edge);
    }
  });

  it("Atlas-Plan: 30 Klassen + 1 Mock = 6 Blöcke, Kante 2304; Manifest passt", () => {
    const plan = planAtlasBlocks(30, 1);
    expect(plan.blocks).toBe(6);
    const manifest = JSON.parse(readFileSync(`${ENEMIES}atlas-combined.json`, "utf8"));
    expect(manifest.edge).toBe(6 * CELL * ATLAS_COLS); // 2304
    expect(manifest.blocks).toBe(plan.blocks);
  });

  it("Mock-Fallback: ein null-Typ → isRealType false, Mock-Block hinter den Klassen", () => {
    const inputs = ENEMY_LIST.map((e) => ({ classId: e.id, heightM: ALL_HEIGHT[e.id] }));
    const plan = planAtlasBlocks(30, 3);
    const fallbackIds: (string | null)[] = TYPE_CLASS_IDS.map((c, t) => (t === 0 ? null : c));
    const lookup = createAtlasLookup(inputs.slice(1) as never, fallbackIds, plan);
    expect(lookup.isRealType(0)).toBe(false);
    expect(lookup.blockForType(0)).toBeGreaterThanOrEqual(inputs.length - 1);
    expect(lookup.worldHeightForType(0)).toBeCloseTo(0.75); // Mock-Höhe Typ 0 (Ratte)
  });
});

describe("Drift-Pin: Zell-Fuellung der 22 Sheets == Engine-Fill (Teil 2)", () => {
  // Erwartung aus den PNG-Bytes (Huelle ueber 16 Zellen, Alpha-Schwelle 127 =
  // BILLBOARD_ALPHA_TEST_BYTE, wie computeContentFill). Die 6 Forge-Sheets aus
  // dem K5-Lauf (bindrest-nachher-rgba2), die 16 Humanoiden aus dem Live-Atlas.
  const FILL: Record<string, number> = {
    ghoul: 0.875, cultist: 0.8542, knight: 0.7917, imp: 0.8333,
    skeleton: 0.8438, bogzombie: 0.8646, witchling: 0.875, scarecrow: 0.8646,
    banshee: 0.875, golem: 0.8646, harpy: 0.8229, lich: 0.875,
    wraith: 0.9063, gargoyle: 0.8646, abom: 0.8854, voidcaller: 0.875,
    bat: 0.8542, bog_rat: 0.9063, crow: 0.8854, reaper_bat: 0.9063,
    spider: 0.8438, wisp: 0.8438,
  };

  it("22 Sheet-Dateien: max. Zell-Fuellung == gepinnter Fill (+-0,00005)", () => {
    expect(SHEET_CLASSES).toHaveLength(22);
    for (const s of SHEET_CLASSES) {
      // Jede Sheet-Datei ist 4x4 Zellen (384², 96 px) — nicht der kombinierte
      // Atlas; der Bake kopiert diesen Block 1:1 in den Laufzeit-Atlas.
      const { w, rgba } = decodePng(`${ENEMIES}${s.classId}/atlas.png`);
      let max = 0;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const m = measureCellContent(rgba, w, col, row, CELL, BILLBOARD_ALPHA_TEST_BYTE);
          if (m.fill > max) max = m.fill;
        }
      }
      expect(max, `${s.classId} Fill`).toBeCloseTo(FILL[s.classId], 4);
      expect(Math.abs(max - FILL[s.classId]), s.classId).toBeLessThanOrEqual(0.00005);
    }
  });
});
