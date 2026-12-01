import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { existsSync, readdirSync, readFileSync } from "node:fs";
// @ts-ignore
import { join } from "node:path";
import { ENEMY_LIST } from "../src/data/enemies";
import { TYPE_CLASS_IDS } from "../src/render3d/billboards";
import { ATLAS_COLS, ATLAS_ROWS, CELL, planAtlasBlocks } from "../src/render3d/sprites";
// @ts-expect-error — reine JS-Helfer aus dem .mjs-Skript, keine d.ts vorhanden
import { ALPHA_PX, ATLAS_COLS as SCRIPT_COLS, ATLAS_ROWS as SCRIPT_ROWS, CELL as SCRIPT_CELL, alphaBbox, buildSheet, computeGeometry, countCellEdges, decodePng, encodePngRgba, importAtlas } from "../scripts/m11-gegner-8typen-import.mjs";

/**
 * m11-assets-gegner-8typen-import-w2 (#30176): die 8 Rezept-Typen ohne Typ-Dir
 * (bomber, centipede, horror, mudling, slime, toad, treant, wolf) und ihre
 * Schmiede-Import-Kette.
 *
 * Befund K1 (docs/lanes/m11-assets-gegner-8typen-import-w2.md, inventory.json):
 * alle 8 haben ein Proc-Rezept und sind im v2-Atlas gebunden (kein v1-Fallback),
 * aber nur 1/8 hat einen Schmiede-Bake (slime, AD 2/5 FAIL) → 0 Typ-Dirs.
 *
 * Pins:
 *  1. 30/30 ENEMY_LIST-Ids sind im v2-Pfad gebunden (TYPE_CLASS_IDS nicht null),
 *     kein Typ doppelt — Fallback bleibt nur für fehlende Klassen im Atlas-Bau.
 *  2. Jeder Typ-Dir im Build hält das 4×4-Schema (384², cellPx 96, framesSource
 *     [0,2,4,6], dirsSource [0,2,4,mirror(2)]) — sonst bricht der Sheet-Bind.
 *  3. Die 8: fehlt der Dir, steht der Typ mit Beleg-Grund in OFFLINE_BAKE
 *     (dokumentierte Lücke, kein stiller Fallback); existiert er, ist er Pin 2.
 *  4. Import-Pipeline (Union-Bbox + Rand + Spiegelzeile) liefert 0 Zellkontakt —
 *     synthetisch geprüft, damit ein kommender Bake ohne Nachjustieren landet.
 *  5. KTX2-Manifest passt zur Laufzeit-Atlasplanung (edge/blocks/Format).
 */
const ROOT = new URL("..", import.meta.url).pathname;
const ENEMIES = join(ROOT, "public/v2/enemies");

/** Typen des Briefings ohne Schmiede-Dir; Grund = K1-Beleg (Job-Id/Urteil). */
const OFFLINE_BAKE: Record<string, string> = {
  bomber: "2x technisch gescheitert (20261201-130908-bomber-a192, 20261201-131830-bomber-a1dd) — Rig-Schritt animated exit 1, kein Bake",
  centipede: "A1 2/5 FAIL (20261201-131754-centipede-2fc8: Weiss-/Grau-Drift, 0 Amber-Augen); A2 (20261201-134129-centipede-f66e, image-Pfad, pin 0,02 %) ohne PASS",
  horror: "A1 3/5, A2 3/5 FAIL (20261201-124651-horror-5390, 20261201-131830-horror-8d16) — Bein-Tentakel, Profil-Auge, Koerper zu hell",
  mudling: "A1 2/5, A2 3/5 FAIL (20261201-125135-mudling-bd19, 20261201-131830-mudling-e13b) — Koerper graubraun statt mossNight/marsh",
  slime: "A1 2/5, A2 2/5 FAIL (20261201-123946-slime-37a2, 20261201-131830-slime-6559) — Weiss-Drift, Kuppel-Navy, 2-px-Augen; alt 4459 3/5, ed76 2/5",
  toad: "A1 3/5, A2 3/5 FAIL (20261201-130352-toad-1600, 20261201-131830-toad-de5c) — Iris creme, Kite-Membranen, Farb-Ramp",
  treant: "A1 technisch gescheitert (20261201-131405-treant-0c99, animated); A2 20261201-131830-treant-b3c5 ohne PASS",
  wolf: "A1 2/5, A2 2/5 FAIL (20261201-125812-wolf-7f77, 20261201-131830-wolf-a3f4) — Fell hellblau/weiss off-palette, Profil-Auge Schlitz, Cape-Arme",
};
const TYPEN8 = Object.keys(OFFLINE_BAKE);

/** Bosse/Prop-Sonderfaelle liegen nicht im 4×4-Gegnerlayout. */
const NICHT_4X4 = new Set(["moor-queen"]);

interface Sheet {
  id?: string;
  cellPx?: number;
  cols?: number;
  rows?: number;
  worldHeightM?: number;
  framesSource?: unknown;
  dirsSource?: unknown;
}

function readSheet(id: string): Sheet {
  return JSON.parse(readFileSync(join(ENEMIES, id, "sheet.json"), "utf8")) as Sheet;
}

/** PNG-Kopf (IHDR) ohne Decoder: Maße + Format reichen fuers Layout-Pin. */
function pngSize(path: string): { w: number; h: number; bitDepth: number; colorType: number } {
  const d = readFileSync(path);
  expect(d.readUInt32BE(0), `${path}: PNG-Signatur`).toBe(0x89504e47);
  return { w: d.readUInt32BE(16), h: d.readUInt32BE(20), bitDepth: d[24], colorType: d[25] };
}

function dirIds(): string[] {
  return (readdirSync(ENEMIES) as string[])
    .filter((n: string) => existsSync(join(ENEMIES, n, "sheet.json")))
    .sort();
}

describe("8 Rezept-Typen im v2-Renderpfad", () => {
  it("30/30 ENEMY_LIST-Ids sind gebunden, kein Typ doppelt (kein v1-Fallback)", () => {
    expect(ENEMY_LIST).toHaveLength(30);
    expect(TYPE_CLASS_IDS).toHaveLength(ENEMY_LIST.length);
    // Kein null: jeder Sim-Typ zeigt eine echte Klasse statt Mock-Block.
    expect(TYPE_CLASS_IDS.filter((c) => c === null)).toEqual([]);
    // Zuordnung 1:1 (Index = defIndex der Sim) — deckt Doppelungen mit ab.
    ENEMY_LIST.forEach((e, i) => expect(TYPE_CLASS_IDS[i]).toBe(e.id));
  });

  it("die 8 Briefing-Typen sind in der Sim vorhanden und gebunden", () => {
    for (const id of TYPEN8) {
      const idx = ENEMY_LIST.findIndex((e) => e.id === id);
      expect(idx, `${id} fehlt in ENEMY_LIST`).toBeGreaterThanOrEqual(0);
      expect(TYPE_CLASS_IDS[idx], `${id} ohne v2-Klasse`).toBe(id);
    }
  });
});

describe("Typ-Dirs halten das 4×4-Schema", () => {
  const ids = dirIds();

  it("die 23 Bestands-Dirs sind vorhanden und gehoeren zu bekannten IDs", () => {
    expect(ids.length).toBeGreaterThanOrEqual(23);
    const bekannt = new Set([...ENEMY_LIST.map((e) => e.id), "moor-queen"]);
    for (const id of ids) expect(bekannt.has(id), `unbekannter Typ-Dir ${id}`).toBe(true);
  });

  it("Atlas ist 384² und sheet.json traegt das Billboard-Layout", () => {
    for (const id of ids) {
      if (NICHT_4X4.has(id)) continue;
      const px = pngSize(join(ENEMIES, id, "atlas.png"));
      expect([px.w, px.h], `${id}: Atlasmaße`).toEqual([
        CELL * ATLAS_COLS,
        CELL * ATLAS_ROWS,
      ]);
      expect(px.bitDepth).toBe(8);
      expect([6, 2]).toContain(px.colorType); // RGBA/RGB, kein Paletten-PNG
      const sheet = readSheet(id);
      expect(sheet.cellPx, `${id}: cellPx`).toBe(CELL);
      expect(sheet.cols, `${id}: cols`).toBe(ATLAS_COLS);
      expect(sheet.rows, `${id}: rows`).toBe(ATLAS_ROWS);
      expect(sheet.framesSource, `${id}: framesSource`).toEqual([0, 2, 4, 6]);
      expect(sheet.dirsSource, `${id}: dirsSource`).toEqual([0, 2, 4, "mirror(2)"]);
      expect(typeof sheet.worldHeightM, `${id}: worldHeightM`).toBe("number");
      expect(sheet.worldHeightM as number).toBeGreaterThan(0);
    }
  });

  it("die 8 Typen: fehlender Dir ist dokumentiert, vorhandener erfuellt Pin 2", () => {
    for (const id of TYPEN8) {
      const hat = existsSync(join(ENEMIES, id, "sheet.json"));
      if (hat) continue; // dann greift der Schema-Pin oben
      expect(OFFLINE_BAKE[id], `${id}: Luecke ohne Beleg`).toBeDefined();
      expect(OFFLINE_BAKE[id].length, `${id}: Begruendung fehlt`).toBeGreaterThan(12);
    }
  });
});

/** Synthetischer 8×8-Forge-Bogen: 8 Zellen à 32 px, Figur 4..27 (Rand 4). */
function synthSource(): { width: number; height: number; rgba: Uint8Array } {
  const srcCell = 32;
  const size = srcCell * 8;
  const rgba = new Uint8Array(size * size * 4);
  const rows = [0, 2, 4];
  const cols = [0, 2, 4, 6];
  rows.forEach((r, ri) => {
    cols.forEach((c, ci) => {
      // Je Zelle eine andere Fuellhoehe -> Union-Bbox ist echt verschieden.
      const h = 24 - ri * 2 - ci;
      for (let y = 0; y < h; y++) {
        for (let x = 4; x < 28; x++) {
          const gx = c * srcCell + x;
          const gy = r * srcCell + 4 + y;
          const o = (gy * size + gx) * 4;
          rgba[o] = 200;
          rgba[o + 1] = 120 + ri * 20;
          rgba[o + 2] = 60 + ci * 10;
          rgba[o + 3] = 255;
        }
      }
    });
  });
  return { width: size, height: size, rgba };
}

describe("Import-Pipeline (Union-Bbox + Rand + Spiegelzeile)", () => {
  const src = synthSource();
  const srcCell = src.width / 8;

  it("Zell-Konstanten des Werkzeugs sind die SSOT aus sprites.ts", () => {
    expect(SCRIPT_CELL).toBe(CELL);
    expect(SCRIPT_COLS).toBe(ATLAS_COLS);
    expect(SCRIPT_ROWS).toBe(ATLAS_ROWS);
    expect(ALPHA_PX).toBe(8);
  });

  it("PNG-Roundtrip: encode -> decode liefert identische Pixel", () => {
    const w = 6;
    const h = 5;
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      rgba[i * 4] = i * 7;
      rgba[i * 4 + 1] = 255 - i;
      rgba[i * 4 + 2] = (i * 13) % 256;
      rgba[i * 4 + 3] = i % 3 === 0 ? 0 : 200;
    }
    const back = decodePng(encodePngRgba(w, h, rgba));
    expect([back.width, back.height]).toEqual([w, h]);
    expect(Array.from(back.rgba as Uint8Array)).toEqual(Array.from(rgba));
  });

  it("buildSheet liefert das Schema aller Bestands-Dirs", () => {
    const t = {
      id: "slime",
      rezept: "slime-prop.json",
      forge: { doneDir: "20261130-085548-slime-ed76", albedo: "slime_albedo.png" },
    };
    const geo = computeGeometry(src, srcCell, CELL, 4);
    const sheet = buildSheet(t, geo, 4, "deadbeefdeadbeef") as Record<string, unknown>;
    expect(sheet.id).toBe("slime");
    expect(sheet.cellPx).toBe(CELL);
    expect(sheet.cols).toBe(ATLAS_COLS);
    expect(sheet.rows).toBe(ATLAS_ROWS);
    expect(sheet.framesSource).toEqual([0, 2, 4, 6]);
    expect(sheet.dirsSource).toEqual([0, 2, 4, "mirror(2)"]);
    expect(typeof sheet.worldHeightM).toBe("number");
    expect((sheet.worldHeightM as number)).toBeCloseTo(0.74, 5);
    expect(typeof sheet.herleitung).toBe("string");
    const quelle = sheet.quelle as Record<string, unknown>;
    expect(quelle.albedo).toBe("slime_albedo.png");
    expect(quelle.sha256_16).toBe("deadbeefdeadbeef");
    expect(quelle.rezept).toBe("assets/recipes/enemies/slime-prop.json");
  });

  it("Fenster deckt die Union-Bbox aller 16 Zellen + Rand", () => {
    const geo = computeGeometry(src, srcCell, CELL, 4);
    const b = alphaBbox(src.rgba, src.width, 0, 0, srcCell)!;
    expect(b).not.toBeNull();
    expect(geo.union.x0).toBe(4);
    expect(geo.union.x1).toBe(28);
    expect(geo.window.side).toBeGreaterThan(geo.union.contentW);
    // Fenster zentriert um die Union-Bbox.
    const cx = (geo.union.x0 + geo.union.x1) / 2;
    expect(Math.abs(geo.window.x0 + geo.window.side / 2 - cx)).toBeLessThanOrEqual(1);
  });

  it("Ergebnis: 384², 0 Zellkontakt auf allen vier Kanten", () => {
    const built = importAtlas({ src, srcCell, atlasCell: CELL, marginPx: 4 });
    expect([built.width, built.height]).toEqual([CELL * ATLAS_COLS, CELL * ATLAS_ROWS]);
    const m = countCellEdges({ width: built.width, height: built.height, rgba: built.rgba }, CELL);
    expect(m.cols).toBe(ATLAS_COLS);
    expect(m.rows).toBe(ATLAS_ROWS);
    for (const c of m.cells) {
      expect(c.opaque, `Zelle ${c.cell} leer`).toBeGreaterThan(0);
      expect([c.top, c.bottom, c.left, c.right], `Zelle ${c.cell} beruehrt Zellkante`).toEqual([0, 0, 0, 0]);
    }
  });

  it("Zeile 3 ist das horizontale Spiegelbild von Zeile 1", () => {
    const built = importAtlas({ src, srcCell, atlasCell: CELL, marginPx: 4 });
    const px = (x: number, y: number) => [
      built.rgba[(y * built.width + x) * 4],
      built.rgba[(y * built.width + x) * 4 + 1],
      built.rgba[(y * built.width + x) * 4 + 2],
      built.rgba[(y * built.width + x) * 4 + 3],
    ];
    let verglichen = 0;
    for (let c = 0; c < ATLAS_COLS; c++) {
      for (let y = 0; y < CELL; y += 7) {
        for (let x = 0; x < CELL; x += 5) {
          const a = px(c * CELL + x, CELL + y); // Zeile 1 (W)
          const b = px(c * CELL + (CELL - 1 - x), 3 * CELL + y); // Zeile 3 (mirror W)
          expect(b, `Zelle ${c} y${y} x${x}`).toEqual(a);
          verglichen++;
        }
      }
    }
    expect(verglichen).toBeGreaterThan(0);
  });
});

describe("KTX2-Manifest passt zur Laufzeit-Atlasplanung", () => {
  it("blocks/edge stimmen mit planAtlasBlocks(30 Klassen) ueberein", () => {
    const plan = planAtlasBlocks(ENEMY_LIST.length, 1);
    const manifest = JSON.parse(readFileSync(join(ENEMIES, "atlas-combined.json"), "utf8")) as {
      vkFormat?: number;
      edge?: number;
      blocks?: number;
      levelCount?: number;
      compressedBytes?: number;
      checksum?: number;
    };
    expect(manifest.blocks).toBe(plan.blocks);
    expect(manifest.edge).toBe(plan.blocks * CELL * ATLAS_COLS);
    expect([158, 162]).toContain(manifest.vkFormat); // ASTC 4×4 / 6×6
    expect(manifest.levelCount).toBeGreaterThan(1);
    expect(manifest.compressedBytes).toBeGreaterThan(0);
    expect(manifest.checksum).toBeGreaterThan(0);
  });
});
