/**
 * v3 A3 (Vorgabe 2026-12-23): feste RES_STAGES sind abgeloest. Gepinnt wird der
 * neue Vertrag:
 *  - Zeichenflaeche = Fenster x devicePixelRatio, begrenzt auf 2560x1600,
 *    Seitenverhaeltnis des Fensters, `?res=` nur Faktor 0.5..1,
 *  - HUD-Layout unabhaengig von der Szenenaufloesung (Geraetepixel, 1280x720-
 *    Referenzproportion, Zeichenskala Backing/Inhalt),
 *  - Quell-Audit: keine RES_STAGES, kein festes res=host mehr in main.ts.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import {
  HUD_HP_BOX_CONTENT_PX,
  HUD_MIN_HP_CSS_PX,
  MAX_SURFACE_H,
  MAX_SURFACE_W,
  hudCssLayout,
  resFactorFromQuery,
  surfaceSizeFor,
} from "../src/render3d/main";
import { render3dMainSource } from "./_render3d-source";

const MAIN_SOURCE = render3dMainSource();

describe("surfaceSizeFor — Fenster x DPR, max 2560x1600", () => {
  it("1920x1080 dpr 1 → 1920x1080 (Abnahme-Standard)", () => {
    expect(surfaceSizeFor(1920, 1080, 1, 1)).toEqual({ w: 1920, h: 1080 });
  });
  it("2560x1600 dpr 1 → 2560x1600 (volle Aufloesung)", () => {
    expect(surfaceSizeFor(2560, 1600, 1, 1)).toEqual({ w: 2560, h: 1600 });
  });
  it("Zielgeraet 1280x800 CSS dpr 2 → 2560x1600", () => {
    expect(surfaceSizeFor(1280, 800, 2, 1)).toEqual({ w: 2560, h: 1600 });
  });
  it("groessere Fenster werden auf 2560x1600 begrenzt, Seitenverhaeltnis bleibt", () => {
    const s = surfaceSizeFor(3840, 2160, 1, 1);
    expect(s.w).toBeLessThanOrEqual(MAX_SURFACE_W);
    expect(s.h).toBeLessThanOrEqual(MAX_SURFACE_H);
    expect(s.w / s.h).toBeCloseTo(16 / 9, 2);
  });
  it("Faktor 0.5 halbiert (Test-Stufe), Fenster-Seitenverhaeltnis bleibt", () => {
    expect(surfaceSizeFor(1920, 1080, 1, 0.5)).toEqual({ w: 960, h: 540 });
    expect(surfaceSizeFor(1280, 720, 1, 0.75)).toEqual({ w: 960, h: 540 });
  });
  it("Degenerierte Werte stuerzen nicht ab", () => {
    expect(surfaceSizeFor(0, 0, 0, 0)).toEqual({ w: 1, h: 1 });
  });
});

describe("resFactorFromQuery — ?res= ist nur Faktor 0.5..1", () => {
  it("leer/fehlt → 1, gueltige Faktoren werden uebernommen", () => {
    expect(resFactorFromQuery(null)).toBe(1);
    expect(resFactorFromQuery("")).toBe(1);
    expect(resFactorFromQuery("0.5")).toBe(0.5);
    expect(resFactorFromQuery("0.75")).toBe(0.75);
    expect(resFactorFromQuery("1")).toBe(1);
  });
  it("unbekannt/ausserhalb → 1 (Altwerte wie host fallen weich zurueck)", () => {
    expect(resFactorFromQuery("host")).toBe(1);
    expect(resFactorFromQuery("native")).toBe(1);
    expect(resFactorFromQuery("0.2")).toBe(1);
    expect(resFactorFromQuery("2")).toBe(1);
    expect(resFactorFromQuery("abc")).toBe(1);
  });
});

describe("hudCssLayout — HUD unabhaengig von der Szenenaufloesung", () => {
  it("1920x1080 dpr 1: Backing 1920x1080, Inhalt 1280x720, Skala 1.5", () => {
    const L = hudCssLayout(1920, 1080, 1);
    expect(L.backingW).toBe(1920);
    expect(L.backingH).toBe(1080);
    expect(L.contentW).toBe(1280);
    expect(L.contentH).toBe(720);
    expect(L.drawScale).toBeCloseTo(1.5, 6);
    expect(L.cssScale).toBeCloseTo(1, 6);
  });
  it("2560x1600 dpr 1: Inhalt 1280x800, Skala 2", () => {
    const L = hudCssLayout(2560, 1600, 1);
    expect(L.backingW).toBe(2560);
    expect(L.contentW).toBe(1280);
    expect(L.contentH).toBe(800);
    expect(L.drawScale).toBeCloseTo(2, 6);
  });
  it("1280x800 dpr 2: Backing 2560x1600, CSS-Skala 0.5", () => {
    const L = hudCssLayout(1280, 800, 2);
    expect(L.backingW).toBe(2560);
    expect(L.backingH).toBe(1600);
    expect(L.cssScale).toBeCloseTo(0.5, 6);
    expect(L.contentW).toBe(1280);
    expect(L.contentH).toBe(800);
  });
  it("kleines Fenster 640x360: HUD wird nicht unter 1280-Referenz verkleinert", () => {
    const L = hudCssLayout(640, 360, 1);
    expect(L.backingW).toBe(640);
    expect(L.contentW).toBe(640);
    expect(L.contentH).toBe(360);
    expect(L.drawScale).toBe(1);
  });
});

describe("Messlatte (K0-Konstanten bleiben)", () => {
  it("HP-Box = 9 Content-px, Lesbarkeitsgrenze 8 CSS-px", () => {
    expect(HUD_HP_BOX_CONTENT_PX).toBe(9);
    expect(HUD_MIN_HP_CSS_PX).toBe(8);
  });
});

describe("Quell-Audit: keine festen RES_STAGES mehr", () => {
  it("main.ts hat keine RES_STAGES/RES_STAGE-Tabelle und kein res=host mehr", () => {
    expect(MAIN_SOURCE).not.toContain("const RES_STAGES");
    expect(MAIN_SOURCE).not.toContain("RES_STAGE:");
    expect(MAIN_SOURCE).not.toContain("?res=host");
    expect(MAIN_SOURCE).toContain("resFactorFromQuery(");
    expect(MAIN_SOURCE).toContain("surfaceSizeFor(");
    expect(MAIN_SOURCE).toContain("hudCssLayout(");
    expect(MAIN_SOURCE).toContain("dynResEnabled");
  });
});
