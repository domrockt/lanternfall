/**
 * Tests Lane m11-assets-zellframing-hoehe-top6 (K3).
 *
 * Befund K2: `sheet.json` ist NICHT der Renderpfad — die Billboard-Hoehe kommt
 * aus `SHEET_CLASSES`/`HEIGHT_BY_CLASS` in src/render3d/billboards.ts, `sheet.json`
 * traegt die **Soll-Welthoehe der Figur** (Pin in render3d-atlas-humanoid.test.ts).
 * Die Zellfuellung (contentH/96 ≈ 0,80–0,86 nach dem Neu-Crop) muss im
 * Billboard-Scale kompensiert werden (Lane m11-render3d-gegner-klassenband).
 *
 * Dieser Test haelt die drei Groessen zusammen und pinnt:
 *  (a) Daten-Soll-Welthoehe == Renderer-Klassen-heightM (HEIGHT_BY_CLASS),
 *  (b) Zellfuellung (contentH live aus atlas.png) == K1-Baseline und
 *      benoetigte Quad-Hoehe = Soll * 96/contentH >= Soll (nur hochskalieren),
 *  (c) `cellPx` 96, `cols/rows` 4x4 und alle uebrigen Keys unveraendert.
 *
 * Kein Selbstbezug: die Baseline (Soll-Welthoehe + contentH) steht als
 * committete Kopie in BASELINE hier im Test, das Sheet liefert nur den Ist-Wert.
 * Die uebrigen Keys sind als SHA-256 ueber die kanonische Rest-JSON gepinnt.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { createHash } from "node:crypto";
// @ts-ignore
import { fileURLToPath } from "node:url";
// @ts-ignore
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { HEIGHT_BY_CLASS } from "../src/render3d/billboards";
// @ts-ignore — JS-Werkzeug ohne Typdeklarationen (bewusst dasselbe Messverfahren wie --probe).
import { messeTyp } from "../scripts/m11-zellframing-hoehe.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CELL_PX = 96;
const ZELLE_VOLL = 92; // ab hier braucht der Billboard-Scale keinen Aufschlag
const FAKTOR_TOLERANZ = 0.005; // 0,5 %

/**
 * Baseline-Kopie (K1-Probe, commit c3233d4d) — Soll-Welthoehe + contentH.
 *
 * NACHGEZOGEN in Lane m11-assets-gegner-sheet-hardalpha (K5): die Sheets der 6
 * Typen sind auf Binaer-Alpha umgerechnet (a >= 128 -> 255, sonst 0, max. 8
 * Toene je Zelle). Diese Messung zaehlt Inhalt ab `ALPHA_SCHWELLE = 8`, also
 * AUCH die weichen Fransen, die die Binarisierung bewusst entfernt — contentH
 * sinkt dadurch um 0-2 px (Median ueber 16 Zellen). Das ist die gewollte
 * Aenderung der QUELLE, keine Regression: der Renderer misst mit
 * BILLBOARD_ALPHA_TEST_BYTE (a > 127) und liefert unveraenderte Fuellhoehen
 * (Beleg: tests/render3d-sheet-hardalpha.test.ts + K3-Probe
 * ingame.json, Delta <= 0,006 %). Assertions unveraendert.
 */
const BASELINE: Record<string, { soll: number; contentH: number; quad: number }> = {
  banshee: { soll: 1.2, contentH: 78.5, quad: 1.468 },
  skeleton: { soll: 1.1, contentH: 77, quad: 1.371 },
  scarecrow: { soll: 1.3, contentH: 81, quad: 1.541 },
  cultist: { soll: 1.1, contentH: 81, quad: 1.304 },
  bogzombie: { soll: 1.05, contentH: 78, quad: 1.292 },
  golem: { soll: 1.6, contentH: 81, quad: 1.896 },
};

/** Erwartete Key-Menge je Sheet (13 Keys, unveraendert seit dem Zellframing-Import). */
const KEYS = [
  "cellPx",
  "cols",
  "dirs",
  "dirsSource",
  "familie",
  "framesSource",
  "framing",
  "herleitung",
  "id",
  "quelle",
  "rows",
  "worldHeightHinweis",
  "worldHeightM",
];

/** SHA-256 (16 Hex) ueber JSON.stringify(Sheet ohne worldHeightM, Keys sortiert). */
const REST_SHA: Record<string, string> = {
  banshee: "3f399abb06b86ecf",
  skeleton: "d933dc84fd6a7338",
  scarecrow: "1c289cc328f30511",
  cultist: "20b6800aa6401ad9",
  bogzombie: "30e10ce1ca1aff05",
  golem: "2a103d4b1c9d714f",
};

const TYPEN = Object.keys(BASELINE);

function liesSheet(typ: string) {
  return JSON.parse(readFileSync(join(ROOT, "public/v2/enemies", typ, "sheet.json"), "utf8"));
}

function restSha(sheet: Record<string, unknown>) {
  const rest: Record<string, unknown> = {};
  for (const k of Object.keys(sheet).sort()) if (k !== "worldHeightM") rest[k] = sheet[k];
  return createHash("sha256").update(JSON.stringify(rest)).digest("hex").slice(0, 16);
}

function runde3(v: number) {
  return Number(v.toFixed(3));
}

describe("m11-zellframing-hoehe: Daten ↔ Renderer ↔ Zellfuellung", () => {
  it("deckt genau die 6 Lane-Typen ab", () => {
    expect(TYPEN.sort()).toEqual(["banshee", "bogzombie", "cultist", "golem", "scarecrow", "skeleton"]);
  });

  for (const typ of TYPEN) {
    describe(typ, () => {
      const base = BASELINE[typ];
      const sheet = liesSheet(typ);

      it("sheet.json hat die erwartete Struktur (cellPx 96, cols/rows 4x4, 13 Keys)", () => {
        expect(Object.keys(sheet).sort()).toEqual(KEYS);
        expect(sheet.cellPx).toBe(CELL_PX);
        expect(sheet.cols).toBe(4);
        expect(sheet.rows).toBe(4);
        expect(sheet.id).toBe(typ);
      });

      it("(c) alle uebrigen Keys sind byte-gleich zur Baseline", () => {
        expect(restSha(sheet)).toBe(REST_SHA[typ]);
      });

      it("(a) worldHeightM (Daten) == Soll-Welthoehe der Renderer-Klasse", () => {
        const hRender = HEIGHT_BY_CLASS.get(typ);
        expect(hRender, `HEIGHT_BY_CLASS ohne ${typ}`).toBeTypeOf("number");
        expect(sheet.worldHeightM).toBeCloseTo(hRender as number, 6);
        expect(sheet.worldHeightM).toBeCloseTo(base.soll, 6);
      });

      it("alle 16 Zellen sind gefuellt und messbar (contentH 1..96, stabil zur K1-Probe)", () => {
        const m = messeTyp(typ);
        expect(m).not.toBeNull();
        expect(m.zellenMitInhalt).toBe(16);
        expect(m.cellPx).toBe(CELL_PX);
        expect(m.contentH).toBeGreaterThan(1);
        expect(m.contentH).toBeLessThanOrEqual(CELL_PX);
        expect(m.contentH).toBeCloseTo(base.contentH, 6);
      });

      it("(b) benoetigte Quad-Hoehe = Soll * 96/contentH, Faktor +-0,5 %, nur hochskalieren", () => {
        const m = messeTyp(typ);
        const faktor = CELL_PX / m.contentH;
        const quad = runde3(base.soll * faktor);
        expect(quad).toBeCloseTo(base.quad, 3);
        // Der Faktor ist die Zellfuellung — er darf sich ohne neuen Crop nicht aendern.
        expect(Math.abs(quad / base.soll - base.quad / base.soll) / (base.quad / base.soll))
          .toBeLessThanOrEqual(FAKTOR_TOLERANZ);
        // Nur hochskalieren, nie schrumpfen (contentH < 92 ist genau der Crop-Fall).
        expect(quad).toBeGreaterThanOrEqual(base.soll);
        expect(m.contentH).toBeLessThan(ZELLE_VOLL);
        // Sichtbare Figur bei gesetztem Quad-Faktor trifft die Soll-Welthoehe.
        expect(quad * (m.contentH / CELL_PX)).toBeCloseTo(base.soll, 3);
      });
    });
  }
});
