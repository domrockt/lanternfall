/**
 * Lane m11-render3d-hero-salmon-bind — K3: Der Restpunkt-1-Patch (187 Salmon-px
 * Stiefelspitze, patchMiraBootSalmon aus src/render3d/billboards.ts) ist Teil
 * des SSOT-Lade-Pfads (hero.ts loadHeroSheetFromUrl), nicht nur ein Probe-
 * Workaround. Gepinnt werden:
 *
 * 1. Lade-Pfad: applyHeroSourcePatch("mira", FIGURE_SHEET_SOURCES.mira.albedoUrl)
 *    wendet den Patch auf der echten Albedo an — 187 → 0 Salmon im Fenster,
 *    idempotent (2. Lauf 0), row-7-Ausnahme (17 px) unberührt.
 * 2. Andere Quellen byte-identisch: kael (kein Patch-Eintrag) und mira über
 *    eine NICHT-SSOT-URL (z. B. die alte Probe-Route /hero-sheets/mira.png)
 *    ändern NICHTS (0 px). Suffix-Match: absolute URLs derselben SSOT-Datei
 *    werden gepatcht.
 * 3. Die Sheet-DATEI bleibt byte-identisch (Patch ist Bind-Kontext) — der md5-
 *    Pin liegt in tests/mira-figures-bind.test.ts; hier Diff auf Pixel-Ebene.
 *
 * End-to-End-Beleg des Lade-Pfads (echter Browser, bootHeroProbe): Probe-
 * Skript scripts/m11-hero-salmon-bind-probe.mjs → probe-before/after.json.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { decodePng } from "../scripts/terrain-coverage.mjs";
import { applyHeroSourcePatch, type HeroSheetImg } from "../src/render3d/hero";
import { FIGURE_SHEET_SOURCES, countFigureSalmon, MIRA_BOOT_PATCH, MIRA_ROW7_SALMON_EXCEPTION } from "../src/render3d/billboards";

const ALBEDO_PATH = "public/v2/figures/mira/mira_albedo.png";
const SSOT_URL = FIGURE_SHEET_SOURCES.mira.albedoUrl;
const RAW = new Uint8ClampedArray(decodePng(readFileSync(ALBEDO_PATH)).data);
const RAW_W = decodePng(readFileSync(ALBEDO_PATH)).width;
/** Copy-Fabrik (Patch arbeitet in place, RAW bleibt Referenz). */
function sheetCopy(): HeroSheetImg {
  return { w: RAW_W, h: RAW.length / 4 / RAW_W, data: new Uint8ClampedArray(RAW) };
}
function byteDiffCount(a: HeroSheetImg, b: HeroSheetImg): number {
  expect(a.w).toBe(b.w);
  expect(a.h).toBe(b.h);
  let n = 0;
  for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) n++;
  return n;
}

describe("hero-salmon-bind: Patch im SSOT-Lade-Pfad (mira, 187 → 0)", () => {
  it("SSOT-URL gepinnt: /v2/figures/mira/mira_albedo.png", () => {
    expect(SSOT_URL).toBe("/v2/figures/mira/mira_albedo.png");
  });

  it("Lade-Pfad: applyHeroSourcePatch(mira, SSOT-URL) ersetzt 187 Salmon-px → Rest 0", () => {
    const img = sheetCopy();
    expect(applyHeroSourcePatch("mira", SSOT_URL, img)).toBe(187);
    expect(countFigureSalmon(img, MIRA_BOOT_PATCH.row, MIRA_BOOT_PATCH.frames,
      MIRA_BOOT_PATCH.x0, MIRA_BOOT_PATCH.x1, MIRA_BOOT_PATCH.y0, MIRA_BOOT_PATCH.y1)).toBe(0);
  });

  it("idempotent: zweiter Lade-Pfad-Lauf ändert nichts (0)", () => {
    const img = sheetCopy();
    expect(applyHeroSourcePatch("mira", SSOT_URL, img)).toBe(187);
    expect(applyHeroSourcePatch("mira", SSOT_URL, img)).toBe(0);
  });

  it("row-7-Ausnahme (17 px) bleibt vom Lade-Pfad-Patch unberührt", () => {
    const img = sheetCopy();
    applyHeroSourcePatch("mira", SSOT_URL, img);
    expect(countFigureSalmon(img, MIRA_ROW7_SALMON_EXCEPTION.row,
      [0, 1, 2, 3, 4, 5, 6, 7], 0, 277, MIRA_ROW7_SALMON_EXCEPTION.y0, MIRA_ROW7_SALMON_EXCEPTION.y1))
      .toBe(MIRA_ROW7_SALMON_EXCEPTION.expectedCount);
  });
});

describe("hero-salmon-bind: andere Quellen byte-identisch (kein Kollateral)", () => {
  it("kael: keine Patch-Quelle → 0 geänderte px", () => {
    const img = sheetCopy();
    expect(applyHeroSourcePatch("kael", FIGURE_SHEET_SOURCES.kael.albedoUrl, img)).toBe(0);
    expect(byteDiffCount(img, sheetCopy())).toBe(0);
  });

  it("mira über NICHT-SSOT-URL (alte Probe-Route) → 0 geänderte px", () => {
    const img = sheetCopy();
    expect(applyHeroSourcePatch("mira", "/hero-sheets/mira.png", img)).toBe(0);
    expect(applyHeroSourcePatch("mira", "https://probe.example/anderes-sheet.png", img)).toBe(0);
    expect(byteDiffCount(img, sheetCopy())).toBe(0);
  });

  it("Suffix-Match: absolute URL derselben SSOT-Datei wird gepatcht (187)", () => {
    const img = sheetCopy();
    expect(applyHeroSourcePatch("mira", `http://127.0.0.1:5173${SSOT_URL}`, img)).toBe(187);
  });
});
