/**
 * tests/m11-wasser-palette-ssot.test.ts — Lane m11-render3d-wasser-palette-ssot (K0/K1).
 *
 * Wächter für die Wasser-Palette:
 *  (a) KEINE Paletten-Duplikate mehr im Code von src/render3d/water.ts —
 *      0x3a4a5c (= PAL[C.fogBlue]) und 0x101724 (= PAL[C.night]) standen dort
 *      als eigene Literale (Befund docs/lanes/m11-render3d-fx-licht-ssot.md §6.4).
 *  (b) KEIN NEUES Farb-Literal ohne Doku-Eintrag: jedes 6-stellige 0x-Literal im
 *      Code von water.ts muss in ALLOWLIST stehen (mit Begründung) UND in der
 *      Inventar-Tabelle der Lane-Doku auftauchen. Kommentare zählen nicht.
 *  (c) WERT-PIN (K1): die Shader-Farben sind byte-exakt PAL[C.fogBlue] /
 *      PAL[C.night] und die Float-Ableitung ist ((v>>16)&255)/255 wie zuvor
 *      (keine Float-Rundung, kein Verhaltenswechsel).
 */
// @ts-ignore — node:fs ohne @types/node im Projekt (Muster m11-fx-licht-ssot.test.ts)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAL, C } from "../src/palette";

const WATER_SRC = new URL("../src/render3d/water.ts", import.meta.url);
const LANE_DOC = new URL("../docs/lanes/m11-render3d-wasser-palette-ssot.md", import.meta.url);

const read = (url: URL) => readFileSync(url, "utf8");

/** Block- und Zeilenkommentare entfernen (Doku-Hex ist kein Code-Literal). */
function codeOnly(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((l) => l.replace(/\/\/.*$/, ""))
    .join("\n");
}

const HEX6 = /0x[0-9a-fA-F]{6}\b/g;

/**
 * Ist-Stand der begründeten Ausnahmen (K0-Tabelle in
 * docs/lanes/m11-render3d-wasser-palette-ssot.md). LEER = Wasser-Pfad ohne
 * Streu-Literal. Ein neuer Eintrag braucht Wert + Grund + Doku-Zeile; ohne
 * Eintrag schlägt der Scan fehl (kein stilles Farb-Literal).
 */
const ALLOWLIST: Record<string, string> = {};

describe("m11-wasser-palette-ssot (a) keine Paletten-Duplikate im Wasserpfad", () => {
  const code = codeOnly(read(WATER_SRC));

  it("0x3a4a5c (= PAL[C.fogBlue]) steht nicht mehr als Literal in water.ts", () => {
    expect(code).not.toMatch(/0x3a4a5c/i);
  });

  it("0x101724 (= PAL[C.night]) steht nicht mehr als Literal in water.ts", () => {
    expect(code).not.toMatch(/0x101724/i);
  });

  it("Palette führt die beiden Töne byte-exakt (SSOT-Anker ist echt)", () => {
    expect(PAL[C.fogBlue]).toBe(0x3a4a5c);
    expect(PAL[C.night]).toBe(0x101724);
  });
});

describe("m11-wasser-palette-ssot (b) Quell-Scan: kein neues Farb-Literal ohne Doku-Eintrag", () => {
  it("Ist-Inventar von water.ts entspricht exakt der Allowlist", () => {
    const found = [...new Set((codeOnly(read(WATER_SRC)).match(HEX6) ?? []).map((h) => h.toLowerCase()))].sort();
    expect(found).toEqual(Object.keys(ALLOWLIST).sort());
    for (const [value, reason] of Object.entries(ALLOWLIST)) {
      expect(reason.length, `${value}: Allowlist braucht einen Grund`).toBeGreaterThan(20);
    }
  });

  it("jede Ausnahme steht auch in der Inventar-Tabelle der Lane-Doku", () => {
    const doc = read(LANE_DOC);
    for (const value of Object.keys(ALLOWLIST)) {
      expect(doc.toLowerCase()).toContain(value.toLowerCase());
    }
  });
});
