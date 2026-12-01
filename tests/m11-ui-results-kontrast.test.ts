import { describe, expect, it } from "vitest";
import { C, PAL } from "../src/palette";
import {
  RESULTS_CONTRAST_GATES,
  RESULTS_INK,
  compositeOver,
  contrastRatio,
  hexToRgb,
  layoutResultRows,
  relativeLuminance,
  resultsInkReport,
  rgbToHex,
  type RGB,
} from "../src/logic/results";

/**
 * m11-ui-results-kontrast (Karte #32366): Vertrag der drei gemeldeten
 * Lesbarkeits-Maengel am Ergebnis-Screen (A2 Fusszeile, A4 Spaltentrennlinie,
 * Balken-Track) plus Balkenfuellung. Die Zahlen stammen aus derselben Funktion,
 * die die Szene in `proof().contrast` legt — Test und Bild messen identisch.
 *
 * Gates (in `RESULTS_CONTRAST_GATES`, VOR der Messung festgeschrieben):
 *   surface = 3:1   Fusszeile / Trennlinie / sichtbare Track-Kante vs Panel
 *   fill    = 4,5:1 Balkenfuellung vs Track-Flaeche
 */

const ink = RESULTS_INK;
/** Panel-Flaeche: `panel` @ panelAlpha ueber dem Kamera-Backdrop. */
const panelSurface: RGB = compositeOver(
  hexToRgb(PAL[C[ink.panel]]), ink.panelAlpha, hexToRgb(PAL[C[ink.backdrop]]));
/** Track-Flaeche (ungefuellter Balkenrest): `trackSurface` @ alpha ueber Panel. */
const trackSurface: RGB = compositeOver(
  hexToRgb(PAL[C[ink.trackSurface]]), ink.trackSurfaceAlpha, panelSurface);

describe("WCAG-Helfer (results.ts)", () => {
  it("Leuchtdichte: schwarz 0, weiss 1", () => {
    expect(relativeLuminance([0, 0, 0])).toBeCloseTo(0, 6);
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 6);
  });

  it("Kontrastverhaeltnis: 21:1 fuer schwarz/weiss, 1:1 fuer gleiche Farbe", () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 2);
    expect(contrastRatio([16, 23, 35], [16, 23, 35])).toBeCloseTo(1, 6);
    // reihenfolge-unabhaengig
    expect(contrastRatio([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 2);
  });

  it("Alpha-Komposition: alpha 1 = oben, alpha 0 = unten, 0,5 = Mitte", () => {
    expect(compositeOver([10, 20, 30], 1, [0, 0, 0])).toEqual([10, 20, 30]);
    expect(compositeOver([10, 20, 30], 0, [5, 5, 5])).toEqual([5, 5, 5]);
    expect(compositeOver([10, 20, 30], 0.5, [0, 0, 0])).toEqual([5, 10, 15]);
  });

  it("Hex-Hilfen sind invers", () => {
    expect(hexToRgb(0x4e5f6e)).toEqual([78, 95, 110]);
    expect(rgbToHex([78, 95, 110])).toBe("#4e5f6e");
    expect(rgbToHex(hexToRgb(PAL[C.lantern]))).toBe("#ffd77a");
  });
});

describe("Kontrast-Gates Ergebnis-Screen", () => {
  it("Gates stehen als Konstanten: 3:1 Flaechen, 4,5:1 Fuellung", () => {
    expect(RESULTS_CONTRAST_GATES).toEqual({ surface: 3, fill: 4.5 });
  });

  it("verwendete Farb-IDs (Palette, keine Literale)", () => {
    expect(ink.footer).toBe("mist");
    expect(ink.divider).toBe("mist");
    expect(ink.trackSurface).toBe("nightMid");
    expect(ink.trackRim).toBe("mist");
    expect(ink.fillBasis).toBe("lantern");
    expect(ink.fillEvolution).toBe("paleMist");
    expect(ink.panel).toBe("night");
    expect(ink.backdrop).toBe("nightDeep");
    // jede Tinte ist ein echter Palettenname
    for (const key of [ink.footer, ink.divider, ink.trackSurface, ink.trackRim,
      ink.fillBasis, ink.fillEvolution, ink.panel, ink.backdrop]) {
      expect(key).not.toBeNull();
      expect(PAL[C[key as keyof typeof C]]).toBeTypeOf("number");
    }
    // Alpha-Werte bleiben die der m10/m11-Politur (Fuellung = Legenden-Swatsches)
    expect(ink.fillAlpha).toBe(0.95);
    expect(ink.trackSurfaceAlpha).toBe(0.9);
    expect(ink.panelAlpha).toBe(0.96);
    expect(ink.footerAlpha).toBe(1);
  });

  it("A2 Fusszeile: >= 3:1 gegen Panel UND Backdrop (Ist 2,73:1 war FAIL)", () => {
    const footer = compositeOver(hexToRgb(PAL[C[ink.footer]]), ink.footerAlpha, panelSurface);
    expect(contrastRatio(footer, panelSurface)).toBeGreaterThanOrEqual(RESULTS_CONTRAST_GATES.surface);
    expect(contrastRatio(footer, hexToRgb(PAL[C[ink.backdrop]])))
      .toBeGreaterThanOrEqual(RESULTS_CONTRAST_GATES.surface);
    const report = resultsInkReport();
    expect(report.ratios.footerOnPanel).toBeCloseTo(4.16, 1);
    expect(report.ratios.footerOnBackdrop).toBeCloseTo(4.46, 1);
  });

  it("A4 Spaltentrennlinie: >= 3:1 gegen Panel (Ist 1,10:1 war FAIL)", () => {
    const divider = compositeOver(hexToRgb(PAL[C[ink.divider]]), ink.dividerAlpha, panelSurface);
    expect(contrastRatio(divider, panelSurface)).toBeGreaterThanOrEqual(RESULTS_CONTRAST_GATES.surface);
    expect(resultsInkReport().ratios.dividerOnPanel).toBeCloseTo(4.16, 1);
  });

  it("Balken-Track: sichtbare Kante >= 3:1 gegen Panel (Ist 1,09:1 war FAIL)", () => {
    // Die Track-FLAECHE allein kann die 3:1 nicht erreichen, ohne die
    // paleMist-Fuellung unter 4,5:1 zu druecken (Rechnung: Lane-Doku K2).
    // Sichtbar ist die 1-px-Kante; sie muss die 3:1 halten.
    expect(ink.trackRim).not.toBeNull();
    const rim = hexToRgb(PAL[C[ink.trackRim as keyof typeof C]]);
    expect(contrastRatio(rim, panelSurface)).toBeGreaterThanOrEqual(RESULTS_CONTRAST_GATES.surface);
    expect(resultsInkReport().ratios.trackRimOnPanel).toBeCloseTo(4.16, 1);
    // Flaeche bleibt dunkel (nicht als Gate, nur als Ist-Pin)
    expect(contrastRatio(trackSurface, panelSurface)).toBeCloseTo(1.09, 1);
  });

  it("Balkenfuellung: lantern UND paleMist >= 4,5:1 gegen die Track-Flaeche", () => {
    for (const key of [ink.fillBasis, ink.fillEvolution]) {
      const fill = compositeOver(hexToRgb(PAL[C[key]]), ink.fillAlpha, trackSurface);
      expect(contrastRatio(fill, trackSurface)).toBeGreaterThanOrEqual(RESULTS_CONTRAST_GATES.fill);
    }
    const report = resultsInkReport();
    expect(report.ratios.fillBasisOnTrack).toBeCloseTo(10.95, 1);
    expect(report.ratios.fillEvolutionOnTrack).toBeCloseTo(5.64, 1);
  });

  it("Report: alle vier Gates gruen, Szene-Werte == Test-Rechnung", () => {
    const report = resultsInkReport();
    expect(report.gates).toEqual({ footer: true, divider: true, track: true, fill: true });
    expect(report.pass).toBe(true);
    expect(report.thresholds).toEqual(RESULTS_CONTRAST_GATES);
    expect(report.surfaces.track).toBe(rgbToHex(trackSurface));
    expect(report.spec.fillBasis).toBe(rgbToHex(hexToRgb(PAL[C[ink.fillBasis]])));
  });

  it("Layout-Masse der m11-Politur bleiben unveraendert (kein Regress)", () => {
    const layout = layoutResultRows([
      { id: "ember", name: "GLUTFUNKE", damage: 400000, isEvolution: false },
    ], { width: 640, oy: 45, rowsTop: 68 });
    expect(layout.header.y - layout.totalLabel.y).toBe(-8);
    expect(layout.totalLabel.y).toBe(68 - 8 + 45);
    expect(layout.rows[0].barBg).toMatchObject({ x: 320 + 112, y: 68 + 45 + 3, w: 56, h: 5 });
    expect(layout.rows[0].valueRect.x + layout.rows[0].valueRect.w).toBe(320 + 208);
    expect(layout.rows[0].barBg.x - (layout.rows[0].nameRects[0].x + layout.rows[0].nameRects[0].w))
      .toBeGreaterThanOrEqual(6);
  });
});
