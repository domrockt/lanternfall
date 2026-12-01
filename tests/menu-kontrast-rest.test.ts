/**
 * m11-ui-menu-kontrast-rest K5: Vertrag für die vier Menü-Restpunkte
 * (Options-Footer, Credits-/CharSelect-Labels, Title-Bestwerte-Block).
 *
 * Die Fixes selbst stammen aus main (5678d763 Options-Footer, 183e795c
 * Credits/CharSelect, d7d5f1e0 Title-Gap). Dieser Test nagelt den
 * abgenommenen Zustand fest, damit er nicht still zurückfällt:
 *  - Labels >= 4,5:1 WCAG gegen den GEMESSENEN Hintergrund
 *    (bgMedianLum je Zeile aus scripts/m11-menu-kontrast-scan.mjs,
 *    Beleg ~/games/.evidence/m11-ui-menu-kontrast-rest/nachher-scan.json),
 *  - 0 Overlap zwischen Options-Footer und den Title-Hint-Zeilen,
 *  - Gap KAEL-Zeile <-> Knopfrahmen >= 4 px (titleStatsLayout),
 *  - kein Menü-Text in den vier Dateien auf fog/mist (die alten 2,5-4,2-Werte).
 *
 * Muster: tests/menu-contrast-fixes.test.ts und
 * tests/title-bestwert-spacing.test.ts (Phaser wird neutral gemockt).
 */
import { describe, expect, it, vi } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";

vi.mock("phaser", () => {
  class Container {}
  class Scene {}
  return { default: { GameObjects: { Container }, Scene } };
});

import { C, PAL } from "../src/palette";
import { GLYPH_H } from "../src/gfx/font";
import {
  TITLE_BUTTON_H,
  TITLE_STATS_BUTTON_GAP_MIN,
  titleStatsLayout,
} from "../src/scenes/Title";

const ROOT = new URL("..", import.meta.url);
const src = (p: string) => readFileSync(new URL(p, ROOT), "utf8");

function lum(hex: number): number {
  const f = (v: number) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f((hex >> 16) & 255) + 0.7152 * f((hex >> 8) & 255) + 0.0722 * f(hex & 255);
}
function ratio(a: number, b: number): number {
  const hi = Math.max(a, b), lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Zielzeilen: Quelle (Datei), Textmarker im Quelltext, erwarteter Farbindex,
 * gemessener Hintergrund (Median-Luminanz) und gemessenes Verhältnis aus dem
 * Nachher-Scan (identisch in 640x360, 1280x720 und 780x360@3).
 */
interface Target {
  file: string;
  marker: string;
  color: number;
  bgLum: number;
  measured: number;
}
const TARGETS: Target[] = [
  // K2 options-menu.ts: Footer
  { file: "src/ui/options-menu.ts", marker: "OPTIONEN GELTEN SOFORT", color: C.bone, bgLum: 0.0028, measured: 11.09 },
  // K3 Credits.ts
  { file: "src/scenes/Credits.ts", marker: "cx - 148, y, role,", color: C.bone, bgLum: 0.0084, measured: 10.04 },
  { file: "src/scenes/Credits.ts", marker: "ESC / ENTER = ZURÜCK", color: C.bone, bgLum: 0.0041, measured: 10.83 },
  { file: "src/scenes/Credits.ts", marker: "LANTERNFALL - DIE LETZTE LATERNE", color: C.paleMist, bgLum: 0.0084, measured: 6.64 },
  { file: "src/scenes/Credits.ts", marker: "GRAFIK-PIPELINE", color: C.paleMist, bgLum: 0.0084, measured: 6.64 },
  // K3 CharSelect.ts
  { file: "src/scenes/CharSelect.ts", marker: "PFEILE/MAUS = WAHL", color: C.bone, bgLum: 0.0040, measured: 10.85 },
  { file: "src/scenes/CharSelect.ts", marker: "START: ${weaponName", color: C.bone, bgLum: 0.0141, measured: 9.13 },
  { file: "src/scenes/CharSelect.ts", marker: "bonusText(char)", color: C.paleMist, bgLum: 0.0141, measured: 6.04 },
  // K4 Title.ts: Bestwerte-Zeilen
  { file: "src/scenes/Title.ts", marker: "KAEL   ${metaLine", color: C.bone, bgLum: 0.0222, measured: 8.12 },
];

/** Vollständige Anweisung um den Marker (PixelText-Aufrufe sind teils mehrzeilig). */
function blockOf(file: string, marker: string): string | null {
  const lines = src(file).split("\n");
  const i = lines.findIndex((l: string) => l.includes(marker));
  if (i < 0) return null;
  // Anweisungsanfang rueckwaerts (mehrzeilige PixelText-Aufrufe), -ende vorwaerts.
  let k = i;
  while (k > 0 && !/[;{]$/.test(lines[k - 1].trim()) && i - k < 4) k--;
  let j = i;
  while (j < lines.length && !lines[j].trim().endsWith(";") && j - i < 8) j++;
  return lines.slice(k, j + 1).join("\n");
}

/** Farbe, mit der eine Quellzeile ihren PixelText anlegt (C.xxx -> Index). */
function colorOfLine(file: string, marker: string): number | null {
  const block = blockOf(file, marker);
  if (!block || !block.includes("PixelText")) return null;
  const m = /C\.(\w+)/.exec(block);
  if (!m) return null;
  return (C as Record<string, number>)[m[1]] ?? null;
}

describe("m11-ui-menu-kontrast-rest: Menü-Labels >= 4,5:1 gegen den echten Grund", () => {
  it.each(TARGETS)("$file :: $marker", ({ file, marker, color, bgLum }) => {
    expect(colorOfLine(file, marker), "PixelText-Zeile mit Farbindex").toBe(color);
    const r = ratio(lum(PAL[color]), bgLum);
    expect(r, `${file} ${marker}`).toBeGreaterThanOrEqual(4.5);
  });

  it("gemessene Verhältnisse sind reproduzierbar (Scan-Werte)", () => {
    for (const t of TARGETS) {
      expect(ratio(lum(PAL[t.color]), t.bgLum), t.marker).toBeCloseTo(t.measured, 1);
    }
  });

  it("kein Menü-Text der vier Zieldateien nutzt fog oder mist", () => {
    for (const file of [
      "src/ui/options-menu.ts", "src/scenes/Credits.ts",
      "src/scenes/CharSelect.ts", "src/scenes/Title.ts",
    ]) {
      const bad = src(file).split("\n")
        .filter((l: string) => l.includes("PixelText") && /C\.(fog|fogBlue|mist)\b/.test(l));
      expect(bad, `${file}: ${bad.join(" | ")}`).toEqual([]);
    }
  });
});

/** Zeilenrechteck einer PixelText-Zeile: Origin oben-links, 5x7-Glyphen. */
function textRect(y: number, text: string): { y0: number; y1: number } {
  return { y0: y, y1: y + GLYPH_H };
}

/** y-Ausdruck "H - n" aus der Anweisung um den Marker ziehen. */
function anchorOf(file: string, marker: string): number | null {
  const block = blockOf(file, marker);
  if (!block) return null;
  const m = /H - (\d+)/.exec(block);
  return m ? Number(m[1]) : null;
}

/** Logische View-Höhe ist immer 360 (src/logic/view.ts BASE_HEIGHT); 1280x720
 *  ist derselbe 640x360-View bei Geräte-Maßstab 2. */
const FORMATS: Array<{ name: string; h: number }> = [
  { name: "640x360", h: 360 },
  { name: "1280x720 (@2, intern 640x360)", h: 360 },
];

describe("K2: Options-Footer überlappt die Title-Hint-Zeilen nicht", () => {
  it.each(FORMATS)("$name: Footer unterhalb des Hint-Blocks, 0 px² Schnitt", ({ h }) => {
    const footerOffset = anchorOf("src/ui/options-menu.ts", "OPTIONEN GELTEN SOFORT");
    expect(footerOffset).toBe(50);
    const footer = textRect(h - footerOffset!, "OPTIONEN GELTEN SOFORT UND BLEIBEN GESPEICHERT");
    for (const marker of [
      "WASD/PFEILE BEWEGEN", "MAUS ODER PFEILE + ENTER WÄHLEN", "ESC = PAUSE - O = OPTIONEN",
    ]) {
      const off = anchorOf("src/scenes/Title.ts", marker);
      expect(off, marker).not.toBeNull();
      const hint = textRect(h - off!, marker);
      const overlap = Math.min(footer.y1, hint.y1) - Math.max(footer.y0, hint.y0);
      expect(Math.max(0, overlap), `Footer vs ${marker}`).toBe(0);
      // Mindestens 1 px Luft (gemessen 5 px bis zur obersten Hint-Zeile).
      expect(hint.y0 - footer.y1, `Abstand zu ${marker}`).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("K4: Title-Bestwerte-Block hält >= 4 px Abstand zur Knopfreihe", () => {
  it.each(FORMATS)("$name: KAEL-Unterkante bis ui_frame-Oberkante >= 4 px", ({ h }) => {
    const oy = Math.round((h - 270) / 2);
    const st = titleStatsLayout();
    const kael = textRect(st.kaelY + oy, "KAEL");
    const frameTop = st.buttonsY + oy - TITLE_BUTTON_H / 2;
    expect(frameTop - kael.y1).toBeGreaterThanOrEqual(TITLE_STATS_BUTTON_GAP_MIN);
    expect(Math.max(0, kael.y1 - frameTop)).toBe(0); // kein Overlap
    // Im Scan belegter Ist-Puffer (vorher 1 px).
    expect(st.statsButtonGap).toBe(7);
  });
});
