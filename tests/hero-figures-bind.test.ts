/**
 * Lane m11-render3d-hero-figures-bind — K2: Der Lade-Pfad der Hero-Figure-
 * Sheets (hero.ts bootHeroProbe) löst seine Quellen über die SSOT
 * FIGURE_SHEET_SOURCES (src/render3d/billboards.ts, von der Lane
 * m11-assets-mira-bind angelegt) auf — der Probe-Route-Hardcode
 * /hero-sheets/<id>.png ist aus dem Lade-Pfad entfernt.
 *
 * Gepinnt werden:
 * 1. String-Scan: src/render3d/hero.ts enthält /hero-sheets/ 0× (weder im
 *    Lade-Pfad noch sonstwo — der Test-Scan ist absichtlich streng).
 * 2. Verdrahtung: hero.ts importiert FIGURE_SHEET_SOURCES aus ./billboards und
 *    lädt über FIGURE_SHEET_SOURCES[id].albedoUrl.
 * 3. SSOT-Deckung: FIGURE_SHEET_SOURCES hat für jede HERO_IDS-id einen Eintrag
 *    mit nicht-leerer albedoUrl; mira zeigt auf das gebundene R2-PASS-
 *    Deliverable /v2/figures/mira/ (Albedo + Layout-JSON, Pins wie in
 *    tests/mira-figures-bind.test.ts).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { existsSync, readFileSync } from "node:fs";
import { HERO_IDS, type HeroId } from "../src/render3d/hero";
import { FIGURE_SHEET_SOURCES } from "../src/render3d/billboards";

const HERO_TS = readFileSync("src/render3d/hero.ts", "utf8");
const countOccurrences = (haystack: string, needle: string): number =>
  haystack.split(needle).length - 1;

describe("hero-figures-bind: Lade-Pfad ohne Route-Hardcode", () => {
  it("String-Scan: /hero-sheets/ kommt in src/render3d/hero.ts 0× vor", () => {
    expect(countOccurrences(HERO_TS, "/hero-sheets/")).toBe(0);
  });

  it("hero.ts löst über die SSOT auf: FIGURE_SHEET_SOURCES aus ./billboards importiert und [id].albedoUrl geladen", () => {
    expect(HERO_TS).toContain('FIGURE_SHEET_SOURCES } from "./billboards"');
    expect(HERO_TS).toContain("FIGURE_SHEET_SOURCES[id].albedoUrl");
    // Der alte Template-String-Ladepfad ist weg:
    expect(HERO_TS).not.toContain("`/hero-sheets/");
  });
});

describe("hero-figures-bind: SSOT deckt alle Helden ab", () => {
  it("für jede HERO_IDS-id existiert ein FIGURE_SHEET_SOURCES-Eintrag mit nicht-leerer albedoUrl", () => {
    for (const id of HERO_IDS as readonly HeroId[]) {
      const src = FIGURE_SHEET_SOURCES[id];
      expect(src, `FIGURE_SHEET_SOURCES[${id}] fehlt`).toBeDefined();
      expect(typeof src.albedoUrl).toBe("string");
      expect(src.albedoUrl.length, `albedoUrl[${id}] leer`).toBeGreaterThan(0);
    }
  });

  it("mira ist an das gebundene R2-PASS-Deliverable gebunden (/v2/figures/mira/, Dateien existieren)", () => {
    expect(FIGURE_SHEET_SOURCES.mira.albedoUrl).toBe("/v2/figures/mira/mira_albedo.png");
    expect(FIGURE_SHEET_SOURCES.mira.layoutUrl).toBe("/v2/figures/mira/mira.json");
    expect(existsSync(`public${FIGURE_SHEET_SOURCES.mira.albedoUrl}`)).toBe(true);
    expect(existsSync(`public${FIGURE_SHEET_SOURCES.mira.layoutUrl}`)).toBe(true);
  });
});
