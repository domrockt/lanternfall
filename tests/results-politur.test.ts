import { describe, expect, it } from "vitest";
import { C, PAL } from "../src/palette";
import {
  RESULTS_GRID, damageTable, formatDamageThousands, layoutResultRows, resultsLayout, stressEntries,
  type Rect, type ResultsLayout,
} from "../src/logic/results";

/**
 * m11-ui-results-politur (Karte #30970): Vertrag fuer die fuenf AD-Politurpunkte
 * am Ergebnis-Screen. Vorher-Beleg (Probe `--tag before`, 640/1280 identisch):
 *   M1 Raster 95/104/113 (9/9) · M2 Wertspalte rechts x534, links 10 / rechts 5 ·
 *   M3 0 Legenden-Draws · M4 Total "3.7M" neben 12x "K" · M5 Name 5 px vor Balken.
 * Der Test pinnt das NEUE Soll (8-px-Raster, symmetrischer Anker, Legende,
 * eine Einheit, 8 px Namensluft) — kein Screenshot-Vergleich, reine Geometrie
 * derselben Layout-Funktion, die die Szene zeichnet.
 */

const OY = 45;      // 640x360 / 1280x720: round((360-270)/2)
const ROWS_TOP = 68; // Results.ts
const WIDTHS = [640, 780];
const CX = (w: number) => w / 2;
const PANEL_INNER_RIGHT = (w: number) => CX(w) + RESULTS_GRID.panelHalfW - RESULTS_GRID.panelStroke / 2;

/** Synthetische Stats wie in der Probe: 6 Basen + 6 Entwicklungen, Summe 3.700.000. */
const STATS: Record<string, number> = {
  ember: 400000, flail: 320000, frost: 250000, thorn: 210000, storm: 170000, lantern: 70000,
  phoenix: 600000, wrath_pendulum: 460000, eternal_winter: 380000,
  thorn_storm: 340000, thunder_seal: 290000, soul_beacon: 210000,
};

function layoutOf(width = 640): ResultsLayout {
  return resultsLayout(STATS, { width, oy: OY, rowsTop: ROWS_TOP, includeBases: true });
}

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

describe("m11-ui-results-politur M1: Kopfblock im 8-px-Takt des Korpus", () => {
  for (const width of WIDTHS) {
    it(`${width}: Header/Total/Zeile 1 = rowsTop-16 / rowsTop-8 / rowsTop`, () => {
      const layout = layoutOf(width);
      expect(layout.header.y).toBe(ROWS_TOP - 16 + OY);
      expect(layout.totalLabel.y).toBe(ROWS_TOP - 8 + OY);
      expect(layout.rows[0].y).toBe(ROWS_TOP + OY);
      // Das war der AD-Befund: 9 px / 9 px (2 px/2 px Luft). Jetzt exakt 8/8.
      expect(layout.totalLabel.y - layout.header.y).toBe(8);
      expect(layout.rows[0].y - layout.totalLabel.y).toBe(8);
      // Kein Overlap: 1 px Luft zwischen den 7-px-Textzeilen.
      expect(layout.totalLabel.y - (layout.header.y + layout.header.h)).toBe(1);
      expect(layout.rows[0].y - (layout.totalLabel.y + layout.totalLabel.h)).toBe(1);
      expect(layout.overlaps).toEqual([]);
    });
  }

  it("Raster-Konstanten sind exportiert (keine Magic Numbers in der Szene)", () => {
    expect(RESULTS_GRID.headerOffsetY).toBe(-16);
    expect(RESULTS_GRID.totalOffsetY).toBe(-8);
    expect(RESULTS_GRID.rowHeight).toBe(16);
    expect(RESULTS_GRID.lineHeight).toBe(8);
  });
});

describe("m11-ui-results-politur M2: Wertspalte sitzt mittig im Korridor", () => {
  for (const width of WIDTHS) {
    it(`${width}: links/rechts gleich (|d| <= 2) und >= 6 px Luft`, () => {
      const layout = layoutOf(width);
      const barEnd = Math.max(...layout.rows.map((row) => row.barBg.x + row.barBg.w));
      const valueRight = CX(width) + RESULTS_GRID.valueRightOffsetX;
      const valueColumnLeft = valueRight - RESULTS_GRID.valueColumnW;
      const leftGap = valueColumnLeft - barEnd;
      const rightGap = PANEL_INNER_RIGHT(width) - valueRight;
      expect(valueRight).toBe(CX(width) + 208);
      expect(Math.abs(leftGap - rightGap)).toBeLessThanOrEqual(2);
      expect(Math.min(leftGap, rightGap)).toBeGreaterThanOrEqual(6);
      // Vorher: 10/5 (AD: 5 px vor der Innenkante) — jetzt 10/11.
      expect(rightGap).toBe(11);
      // Alle Werte enden exakt auf demselben Anker.
      for (const row of layout.rows) {
        expect(row.valueRect.x + row.valueRect.w).toBe(valueRight);
      }
      // Und liegen im reservierten Band (keine Zeile schiebt sich in den Balken).
      for (const row of layout.rows) {
        expect(row.valueRect.x).toBeGreaterThanOrEqual(valueColumnLeft);
      }
    });
  }
});

describe("m11-ui-results-politur M5: laengster Name stoesst nicht an", () => {
  it("SEELENLEUCHTFEUER (17 Zeichen) einzeilig mit 8 px Luft zum Balken", () => {
    const layout = layoutOf(640);
    const row = layout.rows.find((r) => r.id === "soul_beacon")!;
    expect(row.lines).toEqual(["SEELENLEUCHTFEUER"]);
    const rect = row.nameRects[0];
    expect(rect.x + rect.w).toBe(323 + 101);
    expect(row.barBg.x - (rect.x + rect.w)).toBeGreaterThanOrEqual(6);
    expect(row.barBg.x - (rect.x + rect.w)).toBe(8); // vorher 5
  });

  it("Stress-Set (alle 12 Namen): jede Zeile haelt 6 px", () => {
    const layout = layoutResultRows(stressEntries(), { width: 640, oy: OY, rowsTop: ROWS_TOP });
    for (const row of layout.rows) {
      const end = Math.max(...row.nameRects.map((r) => r.x + r.w));
      expect(row.barBg.x - end, row.id).toBeGreaterThanOrEqual(6);
    }
    expect(layout.overlaps).toEqual([]);
  });
});

describe("m11-ui-results-politur M4: eine Einheit (K) fuer Zeilen und Total", () => {
  it("formatDamageThousands: ganzzahlige K, kleine Werte mit einer Nachkommastelle", () => {
    expect(formatDamageThousands(3700000)).toBe("3700K");
    expect(formatDamageThousands(600000)).toBe("600K");
    expect(formatDamageThousands(70000)).toBe("70K");
    expect(formatDamageThousands(950)).toBe("0.9K"); // float-Rundung von 0.95
    expect(formatDamageThousands(999)).toBe("1K");
    expect(formatDamageThousands(300)).toBe("0.3K");
    expect(formatDamageThousands(0)).toBe("0K");
  });

  it("Layout: alle 12 Zeilen und GESAMT enden auf K, kein M", () => {
    const layout = layoutOf(640);
    for (const row of layout.rows) expect(row.valueText).toMatch(/^[0-9]+K$/);
    expect(layout.totalText).toBe("GESAMT: 3700K");
    expect(layout.totalText.endsWith("K")).toBe(true);
    expect(layout.totalText.replace(/^GESAMT: /, "")).not.toMatch(/M/);
    // Summe nachrechenbar: die gerundeten K-Werte ergeben den Gesamtwert.
    const kSum = layout.rows.reduce((sum, row) => sum + Number.parseInt(row.valueText, 10), 0);
    expect(`${kSum}K`).toBe("3700K");
  });
});

describe("m11-ui-results-politur M3: Legende der beiden Balkenfarben", () => {
  it("genau 2 Eintraege mit den bestehenden Balkenfarben (lantern/paleMist)", () => {
    const layout = layoutOf(640);
    expect(layout.legend.entries).toHaveLength(2);
    expect(layout.legend.entries.map((e) => e.key)).toEqual(["basis", "evolution"]);
    expect(layout.legend.entries.map((e) => e.label)).toEqual(["BASIS", "EVOLUTION"]);
    expect(layout.legend.entries.map((e) => e.colorKey)).toEqual(["lantern", "paleMist"]);
    // Farben sind exakt die Balkenfarben der Szene (PAL[C.lantern]/PAL[C.paleMist]).
    const legendColors = layout.legend.entries.map((e) => PAL[C[e.colorKey]]);
    expect(legendColors).toEqual([PAL[C.lantern], PAL[C.paleMist]]);
    const barColor = (isEvolution: boolean) => (isEvolution ? PAL[C.paleMist] : PAL[C.lantern]);
    const rowColors = new Set(layout.rows.map((row) => barColor(row.isEvolution)));
    for (const color of legendColors) expect(rowColors.has(color)).toBe(true);
  });

  it("Geometrie: Swatch 6x5, rechtsbuendig am Wertanker, kein Overlap mit Kopf/Untertitel", () => {
    const layout = layoutOf(640);
    const valueRight = CX(640) + RESULTS_GRID.valueRightOffsetX;
    const last = layout.legend.entries[layout.legend.entries.length - 1];
    expect(last.labelRect.x + last.labelRect.w).toBe(valueRight);
    for (const entry of layout.legend.entries) {
      expect(entry.swatch.w).toBe(6);
      expect(entry.swatch.h).toBe(5);
      expect(entry.labelRect.h).toBe(7);
      expect(entry.swatch.y).toBe(layout.legend.y + 1);
      // Swatch sitzt links vom Label, 2 px Luft.
      expect(entry.labelRect.x).toBe(entry.swatch.x + entry.swatch.w + 2);
      // Innerhalb des Panels.
      expect(entry.swatch.x).toBeGreaterThan(CX(640) - 220 + 2);
      expect(entry.labelRect.x + entry.labelRect.w).toBeLessThan(CX(640) + 219);
    }
    // Kein Overlap mit Kopfblock/Untertitel-Zeile (Legend sitzt auf y=40+oy).
    expect(layout.legend.y).toBe(40 + OY);
    const subtitle: Rect = { x: 251, y: 40 + OY, w: 137, h: 7 }; // "SIEG - DU HAST ÜBERLEBT"
    for (const entry of layout.legend.entries) {
      expect(intersects(entry.swatch, subtitle)).toBe(false);
      expect(intersects(entry.labelRect, subtitle)).toBe(false);
      expect(intersects(entry.labelRect, layout.header)).toBe(false);
      expect(intersects(entry.swatch, layout.header)).toBe(false);
    }
    expect(layout.overlaps).toEqual([]);
  });

  it("Basis-/Evolutionszeilen sind im 12-Zeilen-Set beide vertreten", () => {
    const layout = layoutOf(640);
    expect(layout.rows.filter((r) => r.isEvolution)).toHaveLength(6);
    expect(layout.rows.filter((r) => !r.isEvolution)).toHaveLength(6);
  });
});

describe("m11-ui-results-politur: Gesamtlayout bleibt sauber", () => {
  it("12 Zeilen, 0 Overlaps, Panel-Clip 0, Summe = GESAMT (640x360)", () => {
    const layout = layoutOf(640);
    expect(layout.rows).toHaveLength(12);
    expect(layout.overlaps).toEqual([]);
    expect(layout.rows.reduce((s, r) => s + r.damage, 0)).toBe(3700000);
    // Letzte Zeile endet >= 4 px ueber dem Panelboden (unveraendert seit m10).
    const lastIconBottom = Math.max(...layout.rows.map((r) => r.icon.y + r.icon.h));
    expect(lastIconBottom).toBeLessThanOrEqual(136 + OY + 127 - 4);
  });

  it("damageTable/62er-Pfad unberuehrt (kein Sim-/Balance-Eingriff)", () => {
    expect(damageTable(STATS)).toHaveLength(6); // alte Slot-Semantik weiter aktiv
  });
});
