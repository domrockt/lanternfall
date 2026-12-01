import { describe, expect, it } from "vitest";
import { computeView, type DeviceInput } from "../src/logic/view";
import {
  damageTable, layoutResultRows, resultsLayout, NAME_HYPHEN_HINTS, type Rect, type ResultLayoutRow,
} from "../src/logic/results";
import { wrapNameLines } from "../src/logic/text";

/**
 * m11-ui-results-layout (Karte #30262): Vertrag fuer den Ergebnis-Screen.
 *
 * Belegter Defekt (art-director FAIL 3,25/5, ~/games/.evidence/m11-ui-results-layout/before):
 *  - SIEG-Untertitel, "SCHADEN PRO WAFFE" und "GESAMT: 3.7M" standen auf
 *    versetzten Grundlinien direkt untereinander (Kopfblock linksbuendig unter
 *    dem zentrierten Untertitel) -> Las sich als Ueberlappung.
 *  - "SEELENLEUCHTFEUER" riss mitten im Wort ("SEELENLEU" / "CHTFEUER").
 *  - Die Tabelle zeigte nur 6 Zeilen (Basiswaffe in die Evolutionszeile
 *    kollabiert), die untere Panelhaelfte blieb leer.
 *
 * Der Test prueft DIESELBEN Rechtecke, die die Szene zeichnet (resultsLayout ->
 * layoutResultRows), in beiden Abnahme-Aufloesungen 640x360 und 1280x720
 * (logisch beide 640x360).
 */

interface RunStats {
  damageByWeapon: Record<string, number>;
}

/** Synthetische, reproduzierbare Stats: 6 Waffen + 6 Entwicklungen, 3.700.000. */
const STATS: RunStats = {
  damageByWeapon: {
    ember: 400000, flail: 320000, frost: 250000, thorn: 210000, storm: 170000, lantern: 70000,
    phoenix: 600000, wrath_pendulum: 460000, eternal_winter: 380000,
    thorn_storm: 340000, thunder_seal: 290000, soul_beacon: 210000,
  },
};

const ROWS_TOP = 68; // Results.ts
const PANEL = { w: 440, h: 254 }; // Results.ts: add.rectangle(cx, 136+oy, 440, 254)

const VIEWS: DeviceInput[] = [
  { width: 640, height: 360, dpr: 1 }, // Abnahme 640x360 (Fill-View, logisch 640)
  { width: 1280, height: 720, dpr: 1 }, // Abnahme 1280x720 (logisch 640x360@2)
];

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function contained(small: Rect, big: Rect): boolean {
  return small.x >= big.x - 0.5 && small.y >= big.y - 0.5 &&
    small.x + small.w <= big.x + big.w + 0.5 && small.y + small.h <= big.y + big.h + 0.5;
}

/** Untertitel "SIEG - DU HAST ÜBERLEBT" (Results.ts: cx, 40+oy, zentriert). */
function subtitleRect(width: number, oy: number): Rect {
  const text = "SIEG - DU HAST ÜBERLEBT";
  const w = text.length * 6 - 1;
  return { x: width / 2 - Math.floor(w / 2), y: 40 + oy, w, h: 7 };
}

function sceneLayout(view: DeviceInput) {
  const spec = computeView(view);
  const oy = Math.round((spec.height - 270) / 2);
  const layout = resultsLayout(STATS.damageByWeapon, {
    width: spec.width, oy, rowsTop: ROWS_TOP, includeBases: true,
  });
  const cx = spec.width / 2;
  const panel: Rect = { x: cx - PANEL.w / 2, y: 136 + oy - PANEL.h / 2, w: PANEL.w, h: PANEL.h };
  return { spec, oy, layout, panel, cx };
}

function rowRects(row: ResultLayoutRow): Rect[] {
  return [row.icon, ...row.nameRects, row.barBg, row.barFill, row.valueRect];
}

describe("m11-results-layout: 12 Waffen-Zeilen (6 Waffen + 6 Entwicklungen)", () => {
  it("der echte Tabellenpfad zeigt Basiswaffe und Entwicklung als eigene Zeilen", () => {
    const rows = damageTable(STATS.damageByWeapon, 12, { includeBases: true });
    expect(rows).toHaveLength(12);
    const ids = rows.map((row) => row.id);
    // Alle sechs Basiswaffen und alle sechs Entwicklungen sind vertreten.
    for (const id of ["ember", "flail", "frost", "thorn", "storm", "lantern"]) expect(ids).toContain(id);
    for (const id of ["phoenix", "wrath_pendulum", "eternal_winter", "thorn_storm", "thunder_seal", "soul_beacon"]) {
      expect(ids).toContain(id);
    }
    // Absteigend sortiert, Summe exakt der Gesamtschaden (keine Doppelzaehlung).
    expect(rows.map((row) => row.damage)).toEqual([...rows.map((row) => row.damage)].sort((a, b) => b - a));
    expect(rows.reduce((sum, row) => sum + row.damage, 0)).toBe(3_700_000);
  });

  it("ohne includeBases bleibt der alte Slot-Pfad (6 Zeilen) unveraendert", () => {
    // Vertrag von M10 (Evolutions-Slot-Ersetzung) bleibt fuer andere Aufrufer gueltig.
    const collapsed = damageTable(STATS.damageByWeapon);
    expect(collapsed).toHaveLength(6);
  });
});

describe("m11-results-layout: 0 Ueberlappungen + alles im Panel (640x360 + 1280x720)", () => {
  for (const view of VIEWS) {
    it(`${view.width}x${view.height}: 12 Zeilen, 0 Overlaps, Panel-Clip 0`, () => {
      const { spec, oy, layout, panel } = sceneLayout(view);
      expect(spec.height).toBe(360);
      expect(layout.rows).toHaveLength(12);
      // Reine Layout-Pruefung (Szene zeichnet genau diese Rechtecke).
      expect(layout.overlaps).toEqual([]);

      // Jede Zeile (Icon, Name(n), Balken, Wert) liegt komplett im Panel.
      for (const row of layout.rows) {
        for (const rect of rowRects(row)) {
          expect(contained(rect, panel), `row ${row.id} rect ${JSON.stringify(rect)} ausserhalb Panel`).toBe(true);
        }
      }
      // Kopfblock im Panel und NICHT auf der Grundlinie des zentrierten Untertitels.
      for (const rect of [layout.header, layout.totalLabel]) {
        expect(contained(rect, panel)).toBe(true);
        expect(intersects(rect, subtitleRect(spec.width, oy))).toBe(false);
      }
      // Kopfblock ueber der ersten Zeile.
      expect(layout.header.y + layout.header.h).toBeLessThanOrEqual(layout.totalLabel.y);
      expect(layout.totalLabel.y + layout.totalLabel.h).toBeLessThanOrEqual(layout.rows[0].y - 1);
      // 12 Zeilen enden mit >= 4px Luft ueber dem Panel-Boden.
      const lastBottom = Math.max(...layout.rows.map((row) => row.icon.y + row.icon.h));
      expect(lastBottom).toBeLessThanOrEqual(panel.y + panel.h - 4);
    });
  }

  it("keine zwei Zeilen teilen sich eine Grundlinie (jede Zeile 16px Raster)", () => {
    const { layout } = sceneLayout(VIEWS[0]);
    for (let i = 1; i < layout.rows.length; i++) {
      expect(layout.rows[i].y - layout.rows[i - 1].y).toBe(16);
    }
  });
});

describe("m11-results-layout: kein Umbruch ohne Trennstrich", () => {
  it("echte Namen: der laengste (SEELENLEUCHTFEUER, 17) bleibt ganz", () => {
    const { layout } = sceneLayout(VIEWS[0]);
    const soul = layout.rows.find((row) => row.id === "soul_beacon");
    expect(soul?.lines).toEqual(["SEELENLEUCHTFEUER"]);
  });

  it("jede mehrzeilige Zeile bricht an der Wortgrenze oder mit '-'", () => {
    for (const view of VIEWS) {
      const { layout } = sceneLayout(view);
      for (const row of layout.rows) {
        const name = row.name.toUpperCase();
        expect(row.lines.length).toBeLessThanOrEqual(2);
        // Kein Zeichen verloren: Trennstriche/Spalten wieder entfernen.
        const rebuilt = row.lines.join("|").replace(/-\|/g, "").replace(/\|/g, " ").replace(/\s+/g, " ");
        expect(rebuilt).toBe(name.replace(/\s+/g, " "));
        for (let i = 0; i < row.lines.length - 1; i++) {
          const line = row.lines[i];
          const wordBreak = name.charAt(row.lines.slice(0, i + 1).join("").replace(/-/g, "").length) === " ";
          expect(line.endsWith("-") || wordBreak, `${row.id}: '${line}' ohne Trennstrich`).toBe(true);
        }
      }
    }
  });

  it("Ueberlaenge: Einzelwort > Spaltenbreite nur MIT Trennstrich", () => {
    expect(wrapNameLines("SEELENLEUCHTFEUER", 11, 2, NAME_HYPHEN_HINTS)).toEqual(["SEELEN-", "LEUCHTFEUER"]);
    const long = "URWELTVERNICHTUNGSFLAMME";
    const lines = wrapNameLines(long, 15);
    expect(lines.length).toBeLessThanOrEqual(2);
    expect(lines[0].endsWith("-")).toBe(true);
    expect(lines.join("").replace(/-/g, "")).toBe(long);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(15);
  });

  it("Mehrwort-Namen brechen an der Wortgrenze (ohne Trennstrich)", () => {
    expect(wrapNameLines("EWIGER WINTERSUPPE", 11)).toEqual(["EWIGER", "WINTERSUPPE"]);
  });
});

describe("m11-results-layout: Layout-Helfer direkt (ohne Szene)", () => {
  it("layoutResultRows(12 Eintraege) liefert dieselben 12 Zeilen und 0 Overlaps", () => {
    const entries = damageTable(STATS.damageByWeapon, 12, { includeBases: true });
    const layout = layoutResultRows(entries, { width: 640, oy: 45, rowsTop: ROWS_TOP });
    expect(layout.rows).toHaveLength(12);
    expect(layout.overlaps).toEqual([]);
    expect(layout.totalLabel.w).toBeGreaterThan(0);
  });
});
