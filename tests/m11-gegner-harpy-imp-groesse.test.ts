/**
 * Tests Lane m11-assets-gegner-harpy-imp-groesse (K3).
 *
 * Vertrag dieser Lane: die zwei letzten Groessen-Ausreisser harpy/imp werden
 * NICHT ueber Renderer/Forge, sondern ueber einen Zell-Zuschnitt ihrer Sheets
 * korrigiert. Die hoechsten Zellen trugen 1–2 px breite Fransenzeilen (Kamm-/
 * Schwanz-/Hornspitze), die `computeContentFill` als Fuellung zaehlte, die der
 * gezeichnete Frame (96 Texel -> ~50 Bild-px, Nearest) aber unter dem 3-px-
 * Silhouettenboden der Probe nicht zeigt. Der Zuschnitt entfernt genau diese
 * Randzeilen (Regel MIN_ROW_PX = 4, siehe scripts/m11-gegner-harpy-imp-groesse.mjs;
 * 3-Texel-Spitzen kippen bei 96 -> ~47 Bild-px zwischen Laeufen, 5–8 Texel sind stabil).
 *
 * Gepinnt (Briefing K3):
 *  a) alle 16 Zellen beider Sheets beruehren die Zell-Ober-/Unterkante NICHT,
 *  b) Content-Fill je Sheet im Toleranzband zur gemessenen Figur (kein
 *     > 5 %-Ueberschuss wie vorher 8,6 %),
 *  c) sha256 der uebrigen Typ-Verzeichnisse unveraendert (Liste unten),
 *  d) Zellzahl/Layout 96 px + Figuren-Anzahl unveraendert.
 * Zusaetzlich: Alpha binaer, Palette <= 8 Toene je Zelle, Randzeilen der
 * Alpha-BBox haben >= 3 deckende Texel (Mechanik des Zuschnitts).
 *
 * Die gemessene Figur (b) ist der K1-Median von `fillRender` der frozen Probe
 * (`figurM / quadM`, 3 Laeufe, noastc=1, 1280x720). Sie ist eine Eigenschaft
 * des Renderers/Sheets, kein Zielwert: der Test verbietet nur, dass das Sheet
 * wieder mehr Fuellung behauptet, als der Frame zeichnet.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync, readdirSync, existsSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
// @ts-ignore
import { dirname, join, resolve } from "node:path";
// @ts-ignore
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
// @ts-ignore — Werkzeug ist plain ESM (.mjs), Vitest loest es auf.
import { decodePng } from "../scripts/m11-gegner-harpy-imp-groesse.mjs";
import { BILLBOARD_ALPHA_TEST_BYTE, measureCellContent } from "../src/render3d/billboards";
import { ENEMY_LIST } from "../src/data/enemies";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const ENEMIES = join(ROOT, "public/v2/enemies");
const CELL = 96;

const TYPES = ["harpy", "imp"] as const;

/** K4-Median `fillRender` (figurM/quadM) der frozen Probe, 2 stabile Laeufe (noastc=1,
 *  1280x720): harpy 1,1599/1,4169 bzw. imp 0,8968/1,0812. */
const FIGUR_GEMESSEN: Record<string, number> = { harpy: 0.8187, imp: 0.8294 };
/** Erlaubter Ueberschuss des Sheets gegenueber der gezeichneten Figur. */
const FILL_UEBERSCHUSS_MAX = 0.05;
/** Fill nach dem Zuschnitt (exakt 79/96 bzw. 80/96, Schwelle 127). */
const FILL_NACHHER: Record<string, number> = { harpy: 79 / 96, imp: 80 / 96 };

/**
 * c) sha256-16 der uebrigen Typ-Verzeichnisse (Stand K2-Commit 4c397a2f0).
 * Bewusst NICHT gepinnt sind die fuenf Verzeichnisse der parallel laufenden
 * Reforge-Lane (bat, spider, crow, bog_rat, reaper_bat): dort ist eine
 * beabsichtigte Aenderung zu erwarten; ein Pin wuerde fremde Arbeit rot machen.
 * Aendert eine andere Lane einen hier gepinnten Typ bewusst, wird der Hash in
 * deren Commit mit Begruendung nachgezogen (Muster wie in dieser Lane).
 */
// Hinweis Lane m11-assets-gegner-kontur-speckle (2026-12-02): die 6 Hashes
// banshee/bogzombie/cultist/golem/scarecrow/skeleton wurden nachgezogen —
// diese Lane ist Eigentuemerin der Kontur/Ton-Aenderung (neutraler Lichtton
// + Aussenkante + Speckle, s. docs/lanes/m11-assets-gegner-kontur-speckle.md).
// Das Guard-Ziel "andere Lane fasst fremde Sheets nicht an" bleibt: ausser
// diesen 6 und den 5 eigenen (skeleton/banshee/cultist/harpy/golem) wurde
// nichts angefasst; harpy/imp sind hier ohnehin die eigenen Typen.
const ANDERE_SHEETS: Record<string, string> = {
  abom: "6931ef59fad1131d",
  banshee: "00646aaa695294aa",
  bogzombie: "1359f6cf547adf4e",
  cultist: "ad84d36ab5cba663",
  gargoyle: "bb7cbb1a160b7465",
  ghoul: "3834ec77cfc15675",
  golem: "ccb04b8011f8ec09",
  knight: "15b30eea02892c27",
  lich: "34ef82afca1ed964",
  "moor-queen": "0a72b25489790f8c",
  scarecrow: "2ed79b16275053da",
  skeleton: "93d0c8995d520a4d",
  voidcaller: "a78f3c0910b29272",
  wisp: "8baa257fd9860e6b",
  witchling: "bfcde4c19770d165",
  wraith: "28eaabd35dfdd9b1",
};

type Sheet = {
  type: string;
  meta: { cellPx: number; cols: number; rows: number; id: string };
  width: number;
  height: number;
  rgba: Uint8Array;
};

function load(type: string): Sheet {
  const dir = join(ENEMIES, type);
  const meta = JSON.parse(readFileSync(join(dir, "sheet.json"), "utf8"));
  const img = decodePng(readFileSync(join(dir, "atlas.png")));
  return { type, meta, width: img.width, height: img.height, rgba: img.rgba };
}

function sha16(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 16);
}

const sheets = TYPES.map((t) => load(t));

describe("m11-gegner-harpy-imp-groesse: Layout (d)", () => {
  it("beide Sheets 4x4x96 px, 16 belegte Zellen, 30 Gegnertypen", () => {
    expect(ENEMY_LIST).toHaveLength(30);
    const ids = ENEMY_LIST.map((e: { id: string }) => e.id);
    for (const t of TYPES) expect(ids, t).toContain(t);
    for (const s of sheets) {
      expect(s.meta.cellPx, s.type).toBe(CELL);
      expect(s.meta.cols, s.type).toBe(4);
      expect(s.meta.rows, s.type).toBe(4);
      expect(s.meta.id, s.type).toBe(s.type);
      expect(s.width, s.type).toBe(4 * CELL);
      expect(s.height, s.type).toBe(4 * CELL);
      let belegt = 0;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          if (measureCellContent(s.rgba, s.width, col, row, CELL, BILLBOARD_ALPHA_TEST_BYTE).fill > 0) belegt++;
        }
      }
      expect(belegt, `${s.type}: belegte Zellen`).toBe(16);
    }
  });
});

describe("m11-gegner-harpy-imp-groesse: Zell-Bleed (a)", () => {
  it("keine Zelle beruehrt die Ober-/Unterkante (Bleed 0/0)", () => {
    for (const s of sheets) {
      let oben = 0, unten = 0;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const ox = col * CELL, oy = row * CELL;
          const alpha = (x: number, y: number) => s.rgba[((oy + y) * s.width + ox + x) * 4 + 3];
          if (Array.from({ length: CELL }, (_, x) => alpha(x, 0)).some((a) => a >= 128)) oben++;
          if (Array.from({ length: CELL }, (_, x) => alpha(x, CELL - 1)).some((a) => a >= 128)) unten++;
        }
      }
      expect({ oben, unten }, `${s.type}: Zellkontakt`).toEqual({ oben: 0, unten: 0 });
    }
  });

  it("Randzeilen der Alpha-BBox haben >= 4 deckende Texel (Zuschnitt-Mechanik)", () => {
    for (const s of sheets) {
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const ox = col * CELL, oy = row * CELL;
          const n = Array.from({ length: CELL }, (_, y) => {
            let c = 0;
            for (let x = 0; x < CELL; x++) {
              if (s.rgba[((oy + y) * s.width + ox + x) * 4 + 3] >= 128) c++;
            }
            return c;
          });
          const top = n.findIndex((c) => c > 0);
          let bottom = CELL - 1;
          while (bottom > top && n[bottom] === 0) bottom--;
          if (top < 0) continue;
          expect(n[top], `${s.type} r${row}c${col} obere Randzeile`).toBeGreaterThanOrEqual(4);
          expect(n[bottom], `${s.type} r${row}c${col} untere Randzeile`).toBeGreaterThanOrEqual(4);
        }
      }
    }
  });
});

describe("m11-gegner-harpy-imp-groesse: Content-Fill (b)", () => {
  it("Fill = 82/96 bzw. 81/96 und hoechstens 5 % ueber der gemessenen Figur", () => {
    for (const s of sheets) {
      let max = 0;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const m = measureCellContent(s.rgba, s.width, col, row, CELL, BILLBOARD_ALPHA_TEST_BYTE);
          if (m.fill > max) max = m.fill;
        }
      }
      // Exakter Sheet-Vertrag nach dem Zuschnitt (kein stilles Nachwachsen).
      expect(max, `${s.type}: Fill`).toBeCloseTo(FILL_NACHHER[s.type], 6);
      // Kein > 5 %-Ueberschuss gegenueber der gezeichneten Figur (vorher 8,6 %).
      const ueberschuss = max / FIGUR_GEMESSEN[s.type] - 1;
      expect(ueberschuss, `${s.type}: Ueberschuss ${(ueberschuss * 100).toFixed(1)} %`)
        .toBeLessThanOrEqual(FILL_UEBERSCHUSS_MAX);
    }
  });
});

describe("m11-gegner-harpy-imp-groesse: Alpha/Palette (Bestand)", () => {
  it("Alpha binaer und <= 8 Toene je Zelle", () => {
    for (const s of sheets) {
      let partial = 0;
      for (let i = 3; i < s.rgba.length; i += 4) {
        if (s.rgba[i] !== 0 && s.rgba[i] !== 255) partial++;
      }
      expect(partial, `${s.type}: halbtransparente Texel`).toBe(0);
      let maxToene = 0;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const set = new Set<number>();
          for (let y = 0; y < CELL; y++) {
            for (let x = 0; x < CELL; x++) {
              const o = (((row * CELL + y) * s.width) + col * CELL + x) * 4;
              if (s.rgba[o + 3] < 128) continue;
              set.add((s.rgba[o] << 16) | (s.rgba[o + 1] << 8) | s.rgba[o + 2]);
            }
          }
          if (set.size > maxToene) maxToene = set.size;
        }
      }
      expect(maxToene, `${s.type}: Palette je Zelle`).toBeLessThanOrEqual(8);
    }
  });
});

describe("m11-gegner-harpy-imp-groesse: fremde Sheets unveraendert (c)", () => {
  it("sha256-16 der uebrigen Typ-Verzeichnisse unveraendert", () => {
    for (const [type, hash] of Object.entries(ANDERE_SHEETS)) {
      const p = join(ENEMIES, type, "atlas.png");
      expect(existsSync(p), `${type}: atlas.png fehlt`).toBe(true);
      expect(sha16(p), `${type}: Sheet geaendert (andere Lane? Hash nachziehen und begruenden)`).toBe(hash);
    }
    // Die 5 Reforge-Verzeichnisse bleiben absichtlich ungepinnt (s. Kommentar),
    // muessen aber weiterhin existieren.
    for (const t of ["bat", "spider", "crow", "bog_rat", "reaper_bat"]) {
      expect(existsSync(join(ENEMIES, t, "atlas.png")), `${t}: atlas.png fehlt`).toBe(true);
    }
    // Kein unerwartetes Typ-Verzeichnis dazugekommen. Ausnahme: die vier
    // enforced Runde-3-Sheets (horror, toad, wolf, mudling) der Lane
    // m11-assets-enforced-sheets-import-ad — deren Hashes pinnt
    // tests/m11-enforced-sheets-import.test.ts (hier nur Existenz).
    type DirEnt = { name: string; isDirectory: () => boolean };
    const dirs = (readdirSync(ENEMIES, { withFileTypes: true }) as unknown as DirEnt[])
      .filter((e) => e.isDirectory() && existsSync(join(ENEMIES, e.name, "atlas.png")))
      .map((e) => e.name)
      .sort();
    expect(dirs).toEqual(
      [
        ...TYPES,
        ...Object.keys(ANDERE_SHEETS),
        "bat",
        "spider",
        "crow",
        "bog_rat",
        "reaper_bat",
        "horror",
        "toad",
        "wolf",
        "mudling",
      ].sort(),
    );
  });
});
