/**
 * Tests Lane m11-assets-zellframing-hoehe-top6 (K3).
 *
 * Die 6 bereits gemergten Typen werden daten-only ueber `worldHeightM`
 * kompensiert (`worldHeightM_neu = round3(alt * 96 / contentH)`, contentH =
 * Median der Alpha-BBox-Hoehen der 16 Zellen). Gepinnt wird:
 *  (a) Faktor je Typ = 96/contentH (live aus atlas.png gemessen) +-0,5 %,
 *  (b) `worldHeightM_neu >= worldHeightM_alt` (nur hochskaliert, nie geschrumpft),
 *  (c) `cellPx` 96, `cols/rows` 4x4 und alle uebrigen Keys unveraendert.
 *
 * Kein Selbstbezug: die ALT-Werte und die contentH-Baseline stehen als
 * committete Kopie in BASELINE hier im Test, das Sheet liefert nur den NEU-Wert.
 * Die uebrigen Keys sind als SHA-256 ueber die kanonische Rest-JSON gepinnt
 * (Beleg des byte-gleichen `git diff -U0` aus K2).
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
// @ts-ignore — JS-Werkzeug ohne Typdeklarationen (bewusst dasselbe Messverfahren wie --probe).
import { messeTyp } from "../scripts/m11-zellframing-hoehe.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CELL_PX = 96;
const ZELLE_VOLL = 92; // ab hier unveraendert lassen
const FAKTOR_TOLERANZ = 0.005; // 0,5 %

/** Baseline-Kopie (K1-Probe, commit c3233d4d) — alt + contentH VOR der Aenderung. */
const BASELINE: Record<string, { alt: number; contentH: number; neu: number }> = {
  banshee: { alt: 1.2, contentH: 79.5, neu: 1.449 },
  skeleton: { alt: 1.1, contentH: 77, neu: 1.371 },
  scarecrow: { alt: 1.3, contentH: 83, neu: 1.504 },
  cultist: { alt: 1.1, contentH: 82, neu: 1.288 },
  bogzombie: { alt: 1.05, contentH: 80, neu: 1.26 },
  golem: { alt: 1.6, contentH: 81.5, neu: 1.885 },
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

describe("m11-zellframing-hoehe: Kompensation der 6 gemergten Typen", () => {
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

      it("alle 16 Zellen sind gefuellt und messbar (contentH 1..96)", () => {
        const m = messeTyp(typ);
        expect(m).not.toBeNull();
        expect(m.zellenMitInhalt).toBe(16);
        expect(m.cellPx).toBe(CELL_PX);
        expect(m.contentH).toBeGreaterThan(1);
        expect(m.contentH).toBeLessThanOrEqual(CELL_PX);
        // contentH ist seit der K1-Probe stabil (Atlas unveraendert).
        expect(m.contentH).toBeCloseTo(base.contentH, 6);
      });

      it("(a) worldHeightM = round3(alt * 96 / contentH), Faktor +-0,5 %", () => {
        const m = messeTyp(typ);
        const faktor = CELL_PX / m.contentH;
        const erwartet = runde3(base.alt * faktor);
        expect(sheet.worldHeightM).toBeCloseTo(erwartet, 9);

        const istFaktor = sheet.worldHeightM / base.alt;
        expect(Math.abs(istFaktor - faktor) / faktor).toBeLessThanOrEqual(FAKTOR_TOLERANZ);
      });

      it("(b) worldHeightM ist nur hochskaliert, nie geschrumpft", () => {
        expect(sheet.worldHeightM).toBeGreaterThanOrEqual(base.alt);
      });

      it("contentH < 92 → Typ wurde tatsaechlich kompensiert", () => {
        const m = messeTyp(typ);
        expect(m.contentH).toBeLessThan(ZELLE_VOLL);
        expect(sheet.worldHeightM).toBeGreaterThan(base.alt);
        // Sichtbare Figur trifft jetzt die Soll-Welthoehe (Billboard an voller Zelle).
        expect(m.figurHoeheIstM).toBeCloseTo(base.alt, 6);
      });
    });
  }
});
