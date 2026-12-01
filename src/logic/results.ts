import { weaponDef, isEvolutionWeapon } from "../data/weaponIds";
import { EVOLUTIONS } from "../data/evolutions";
import { C, PAL } from "../palette";
import { wrapNameLines } from "./text";

export interface DamageEntry {
  id: string;
  name: string;
  damage: number;
  isEvolution: boolean;
}

/**
 * Schadenstabelle für den Ergebnis-Screen: nur Waffen mit Schaden > 0,
 * absteigend sortiert, begrenzt auf die verfügbaren Tabellenplätze.
 */
/** Gesamtschaden aller Waffen (nur endliche, positive Werte), kaufmännisch gerundet. */
export function damageTotal(damageByWeapon: Record<string, number>): number {
  let sum = 0;
  for (const value of Object.values(damageByWeapon)) {
    if (Number.isFinite(value) && value > 0) sum += value;
  }
  return Math.round(sum);
}

/** Kompakte Schadenszahl: grosse Endgame-Werte sprengen sonst die Spalte. */
export function formatDamageCompact(damage: number): string {
  const d = Math.max(0, Math.round(damage));
  if (d >= 1_000_000) {
    const v = (d / 1_000_000).toFixed(1).replace(/\.0$/, "");
    return `${v}M`;
  }
  if (d >= 10_000) {
    const v = (d / 1000).toFixed(1).replace(/\.0$/, "");
    return `${v}K`;
  }
  return String(d);
}

/**
 * Einheitliche Schadenszahl in **K** (m11-ui-results-politur, AD M4): Zeilen UND
 * Gesamtwert nutzen dieselbe Einheit, damit der Spieler sie vergleichen und die
 * Summe nachrechnen kann (600K + ... = 3700K). Ganzzahlig gerundet; unter
 * 1000 Schaden eine Nachkommastelle (0.3K), damit kleine Laeufe nicht "0K" zeigen.
 */
export function formatDamageThousands(damage: number): string {
  const d = Math.max(0, Math.round(damage));
  if (d < 1000) return `${(d / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return `${Math.round(d / 1000)}K`;
}

/**
 * Pixel-Raster des Ergebnis-Screens als Zahlen-Konstanten (AD-Politur M1/M2/M5).
 * Szene und Tests lesen dieselben Werte; keine Magic Numbers im Szenen-Code.
 */
export const RESULTS_GRID = {
  /** Panel 440x254 um (cx, 136+oy), Rahmen 2 px -> Innenkante cx +- 219. */
  panelHalfW: 220,
  panelStroke: 2,
  iconOffsetX: -20,
  iconSize: 16,
  rowHeight: 16,
  lineHeight: 8,
  /** Namensspalte linksbuendig bei cx+3; 17 Zeichen = 101 px, 8 px Luft zum Balken. */
  nameOffsetX: 3,
  nameBarGap: 8,
  /** Balken ab cx+112, 56 px breit (Ende cx+168). */
  barOffsetX: 112,
  barWidth: 56,
  /** Wertspalte rechtsbuendig bei cx+208, reserviert 30 px -> Band cx+178..cx+208. */
  valueRightOffsetX: 208,
  valueColumnW: 30,
  /** Kopfblock auf dem 8-px-Raster des Korpus: Zeile 1 -16 / -8 / 0. */
  headerOffsetY: -16,
  totalOffsetY: -8,
  /** Legende rechtsbuendig auf der Untertitel-Zeile (y 40+oy). */
  legendOffsetY: 40,
  legendSwatchW: 6,
  legendSwatchH: 5,
  legendSwatchPadX: 2,
  legendEntryGap: 8,
} as const;

/**
 * Kontrast-Tinten des Ergebnis-Screens (m11-ui-results-kontrast). Die Szene
 * liest ausschliesslich diese Werte — keine Farb-Literale im Szenen-Code.
 * Der Test (tests/m11-ui-results-kontrast.test.ts) pinnt die Farb-IDs, die
 * Probe liest denselben Report ueber `resultsInkReport()` aus `proof().contrast`
 * und rechnet ihn unabhaengig nach (zwei Quellen, s. Lane-Doku).
 */
export type ResultsInkKey = keyof typeof C;

export interface ResultsInkSpec {
  /** Fusszeile "ENTER/PFEILE ODER MAUS" (liegt unter dem Panel auf dem Backdrop). */
  footer: ResultsInkKey;
  footerAlpha: number;
  /** 1-px-Spaltentrennlinie zwischen Werte-/Balkenspalte. */
  divider: ResultsInkKey;
  dividerAlpha: number;
  /** Flaeche des UNGEFUELLTEN Balkenrests (Track). */
  trackSurface: ResultsInkKey;
  trackSurfaceAlpha: number;
  /** 1-px-Kante um den Track; macht die Tracklaenge bei 640 sichtbar. */
  trackRim: ResultsInkKey | null;
  fillBasis: ResultsInkKey;
  fillEvolution: ResultsInkKey;
  /** Fuell-Alpha der Balken UND der Legenden-Swatches (muessen identisch sein). */
  fillAlpha: number;
  panel: ResultsInkKey;
  panelAlpha: number;
  /** Kamera-Hintergrund hinter dem Panel (Vignette-Basis). */
  backdrop: ResultsInkKey;
}

export const RESULTS_INK: ResultsInkSpec = {
  footer: "fog",
  footerAlpha: 1,
  divider: "nightMid",
  dividerAlpha: 1,
  trackSurface: "nightMid",
  trackSurfaceAlpha: 0.9,
  trackRim: null,
  fillBasis: "lantern",
  fillEvolution: "paleMist",
  fillAlpha: 0.95,
  panel: "night",
  panelAlpha: 0.96,
  backdrop: "nightDeep",
};

/** WCAG-Kontrast-Gates, VOR der Messung festgeschrieben (Lane-Doku K1). */
export const RESULTS_CONTRAST_GATES = { surface: 3, fill: 4.5 } as const;

export type RGB = readonly [number, number, number];

export function hexToRgb(hex: number): RGB {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

function channelToLinear(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function rgbToHex(rgb: RGB): string {
  return "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
}

/** Relative Leuchtdichte nach WCAG 2.x (0 = schwarz, 1 = weiss). */
export function relativeLuminance(rgb: RGB): number {
  return 0.2126 * channelToLinear(rgb[0]) +
    0.7152 * channelToLinear(rgb[1]) +
    0.0722 * channelToLinear(rgb[2]);
}

/** WCAG-Kontrastverhaeltnis 1..21 (reihenfolge-unabhaengig). */
export function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/** Alpha-Komposition in sRGB (so blendet die GPU ohne Farbraumwechsel). */
export function compositeOver(top: RGB, alpha: number, bottom: RGB): RGB {
  return [
    top[0] * alpha + bottom[0] * (1 - alpha),
    top[1] * alpha + bottom[1] * (1 - alpha),
    top[2] * alpha + bottom[2] * (1 - alpha),
  ];
}

export interface ResultsInkReport {
  /** Verwendete Tinten als Hex + Alpha (Quelle fuer die unabhaengige Probe). */
  spec: {
    footer: string; footerAlpha: number;
    divider: string; dividerAlpha: number;
    trackSurface: string; trackSurfaceAlpha: number;
    trackRim: string | null;
    fillBasis: string; fillEvolution: string; fillAlpha: number;
    panel: string; panelAlpha: number; backdrop: string;
  };
  /** Kompositierte Flaechen, auf denen gemessen wird. */
  surfaces: { panel: string; track: string; backdrop: string };
  ratios: {
    footerOnPanel: number;
    footerOnBackdrop: number;
    dividerOnPanel: number;
    trackOnPanel: number;
    trackRimOnPanel: number | null;
    fillBasisOnTrack: number;
    fillEvolutionOnTrack: number;
  };
  thresholds: { surface: number; fill: number };
  gates: { footer: boolean; divider: boolean; track: boolean; fill: boolean };
  pass: boolean;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Kontrast-Report des Ergebnis-Screens: alle drei in der Lane gemeldeten
 * Lesbarkeits-Maengel (Fusszeile, Spaltentrennlinie, Balken-Track) plus die
 * Balkenfuellung gegen die Track-Flaeche — dieselbe Rechnung fuer Szene,
 * Test und Probe.
 */
export function resultsInkReport(): ResultsInkReport {
  const ink = RESULTS_INK;
  const hexOf = (key: ResultsInkKey) => "#" + PAL[C[key]].toString(16).padStart(6, "0");
  const panelSurface = compositeOver(hexToRgb(PAL[C[ink.panel]]), ink.panelAlpha, hexToRgb(PAL[C[ink.backdrop]]));
  const trackSurface = compositeOver(hexToRgb(PAL[C[ink.trackSurface]]), ink.trackSurfaceAlpha, panelSurface);
  const footerRgb = compositeOver(hexToRgb(PAL[C[ink.footer]]), ink.footerAlpha, panelSurface);
  const dividerRgb = compositeOver(hexToRgb(PAL[C[ink.divider]]), ink.dividerAlpha, panelSurface);
  const rimRgb = ink.trackRim ? hexToRgb(PAL[C[ink.trackRim]]) : null;
  const fillRgb = (key: ResultsInkKey) =>
    compositeOver(hexToRgb(PAL[C[key]]), ink.fillAlpha, trackSurface);

  const ratios = {
    footerOnPanel: round2(contrastRatio(footerRgb, panelSurface)),
    footerOnBackdrop: round2(contrastRatio(footerRgb, hexToRgb(PAL[C[ink.backdrop]]))),
    dividerOnPanel: round2(contrastRatio(dividerRgb, panelSurface)),
    trackOnPanel: round2(contrastRatio(trackSurface, panelSurface)),
    trackRimOnPanel: rimRgb ? round2(contrastRatio(rimRgb, panelSurface)) : null,
    fillBasisOnTrack: round2(contrastRatio(fillRgb(ink.fillBasis), trackSurface)),
    fillEvolutionOnTrack: round2(contrastRatio(fillRgb(ink.fillEvolution), trackSurface)),
  };
  const th = RESULTS_CONTRAST_GATES;
  const gates = {
    footer: Math.min(ratios.footerOnPanel, ratios.footerOnBackdrop) >= th.surface,
    divider: ratios.dividerOnPanel >= th.surface,
    track: (ratios.trackRimOnPanel ?? ratios.trackOnPanel) >= th.surface,
    fill: Math.min(ratios.fillBasisOnTrack, ratios.fillEvolutionOnTrack) >= th.fill,
  };
  return {
    spec: {
      footer: hexOf(ink.footer), footerAlpha: ink.footerAlpha,
      divider: hexOf(ink.divider), dividerAlpha: ink.dividerAlpha,
      trackSurface: hexOf(ink.trackSurface), trackSurfaceAlpha: ink.trackSurfaceAlpha,
      trackRim: ink.trackRim ? hexOf(ink.trackRim) : null,
      fillBasis: hexOf(ink.fillBasis), fillEvolution: hexOf(ink.fillEvolution), fillAlpha: ink.fillAlpha,
      panel: hexOf(ink.panel), panelAlpha: ink.panelAlpha, backdrop: hexOf(ink.backdrop),
    },
    surfaces: {
      panel: rgbToHex(panelSurface),
      track: rgbToHex(trackSurface),
      backdrop: hexOf(ink.backdrop),
    },
    ratios,
    thresholds: { surface: th.surface, fill: th.fill },
    gates,
    pass: Object.values(gates).every(Boolean),
  };
}

export function collapseEvolutionDamage(damageByWeapon: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, value] of Object.entries(damageByWeapon)) {
    if (Number.isFinite(value) && value > 0) out[id] = value;
  }
  // Eine Evolution ersetzt ihren Basis-Slot: historischer Basis-Schaden gehoert
  // zur selben Zeile wie die Evolutionswaffe, sonst erscheint der Slot doppelt.
  for (const evolution of EVOLUTIONS) {
    const base = out[evolution.baseWeapon];
    const evolved = out[evolution.id];
    if (base != null && evolved != null) {
      out[evolution.id] = evolved + base;
      delete out[evolution.baseWeapon];
    }
  }
  return out;
}

/**
 * Deterministische Schadenstabelle: Evolutionen ersetzen ihre Basiswaffe,
 * absteigend nach Schaden, Gleichstand nach id. Die angezeigten Ganzzahlen
 * werden per Largest-Remainder so verteilt, dass ihre Summe exakt dem
 * gerundeten Gesamtschaden entspricht (kein Rundungs-Delta).
 */
export interface DamageTableOptions {
  /**
   * true = Basiswaffe UND Entwicklung als eigene Zeilen (12 Zeilen bei
   * vollem Build: 6 Waffen + 6 Entwicklungen) statt die Basis in die
   * Evolutionszeile zu kollabieren. Der Ergebnis-Screen zeigt beide.
   */
  includeBases?: boolean;
}

export function damageTable(
  damageByWeapon: Record<string, number>,
  limit = 12,
  options: DamageTableOptions = {},
): DamageEntry[] {
  const collapsed = options.includeBases
    ? Object.fromEntries(
      Object.entries(damageByWeapon).filter(([, value]) => Number.isFinite(value) && value > 0),
    )
    : collapseEvolutionDamage(damageByWeapon);
  const selected = Object.entries(collapsed)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, Math.max(0, limit));
  if (selected.length === 0) return [];

  const exact = selected.map(([, value]) => value);
  const target = Math.round(exact.reduce((sum, value) => sum + value, 0));
  const rounded = exact.map(Math.floor);
  let remainder = target - rounded.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let i = 0; i < order.length && remainder > 0; i++, remainder--) {
    rounded[order[i].index] += 1;
  }

  return selected
    .map(([id], index) => ({
      id,
      name: weaponDef(id)?.name ?? id,
      damage: rounded[index],
      isEvolution: isEvolutionWeapon(id),
    }))
    .sort((a, b) => b.damage - a.damage || a.id.localeCompare(b.id));
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ResultLayoutRow {
  id: string;
  name: string;
  damage: number;
  isEvolution: boolean;
  lines: string[];
  y: number;
  icon: Rect;
  nameRects: Rect[];
  barBg: Rect;
  barFill: Rect;
  valueText: string;
  valueRect: Rect;
}

export interface ResultsLayoutOptions {
  width?: number;
  /** Vertikaler Offset der Szenen-Mitte (Results nutzt round((H-270)/2)). */
  oy?: number;
  rowsTop?: number;
  limit?: number;
  /** Bereits gerundeter Gesamtschaden fuer das "GESAMT:"-Label. */
  totalDamage?: number;
  /** Basiswaffen + Entwicklungen als eigene Zeilen (12 statt 6). */
  includeBases?: boolean;
}

export type ResultLegendColorKey = "lantern" | "paleMist";

export interface ResultLegendEntry {
  key: "basis" | "evolution";
  label: string;
  /** Palettenname (C.lantern = Basis-Balken, C.paleMist = Evolutions-Balken). */
  colorKey: ResultLegendColorKey;
  swatch: Rect;
  labelRect: Rect;
}

export interface ResultLegend {
  y: number;
  entries: ResultLegendEntry[];
}

export interface ResultsLayout {
  rows: ResultLayoutRow[];
  /** Kopfzeilen-Texte, damit die Szene exakt den gemessenen Text zeichnet. */
  headerText: string;
  totalText: string;
  header: Rect;
  totalLabel: Rect;
  divider: Rect;
  banner: Rect;
  legend: ResultLegend;
  overlaps: string[];
}

function sumRounded(entries: DamageEntry[]): number {
  return entries.reduce((sum, entry) => sum + entry.damage, 0);
}

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * Natuerliche Trennstellen der langen Waffennamen (deutsche Komposita):
 * Index, hinter dem der Trennstrich sitzt. SEELENLEUCHTFEUER (17 Zeichen)
 * bricht so als "SEELEN-" / "LEUCHTFEUER" statt "SEELENLEU" / "CHTFEUER".
 */
export const NAME_HYPHEN_HINTS: Record<string, number> = {
  SEELENLEUCHTFEUER: 6,
  GEWITTERSIEGEL: 8,
  GEISTERLATERNE: 7,
  PHÖNIXSCHWARM: 6,
};

/**
 * Layout des Ergebnis-Screens als reine Funktion, damit der echte Screen und
 * die Tests dieselben Rechtecke sehen. Namen brechen an Wortgrenzen bzw. mit
 * Trennstrich auf max. 2 Zeilen; `overlaps` listet jede Ueberlappung
 * (Text vs. Trennlinie/Banner/Balken/Zahlen) mit Namen.
 */
export function layoutResultRows(
  entries: DamageEntry[],
  options: ResultsLayoutOptions = {},
): ResultsLayout {
  const width = options.width ?? 640;
  const oy = options.oy ?? 45;
  const cx = width / 2;
  const g = RESULTS_GRID;
  const rowsTop = options.rowsTop ?? 68;
  const nameX = cx + g.nameOffsetX;
  // m11-ui-results-politur (AD M5): 17 Zeichen (SEELENLEUCHTFEUER) passen in
  // EINE Zeile UND behalten 8 px Luft zum Balken; Ueberlaengen bricht
  // wrapNameLines mit Trennstrich.
  const barX = cx + g.barOffsetX;
  const barW = g.barWidth;
  // AD M2: Wertspalte rechtsbuendig bei cx+208; das reservierte 30-px-Band
  // (cx+178..cx+208) sitzt mittig im Korridor Balkenende (cx+168) und
  // Panel-Innenkante (cx+219): links 10 px, rechts 11 px.
  const valueRightX = cx + g.valueRightOffsetX;
  const nameMaxWidth = barX - nameX - g.nameBarGap;
  const nameMaxChars = Math.max(1, Math.floor((nameMaxWidth + 1) / 6));
  const maxDamage = entries.reduce((m, e) => Math.max(m, e.damage), 1);

  let y = rowsTop + oy;
  const rows: ResultLayoutRow[] = entries.map((entry) => {
    const lines = wrapNameLines(entry.name.toUpperCase(), nameMaxChars, 2, NAME_HYPHEN_HINTS);
    const nameRects = lines.map((line, i) => ({
      x: nameX, y: y + i * g.lineHeight, w: Math.max(1, line.length * 6 - 1), h: 7,
    }));
    // 16-px-Zeilen passen zu den 16-px-Icons; zwei Textzeilen liegen bei +0/+8.
    const rowHeight = g.rowHeight;
    const valueText = formatDamageThousands(entry.damage);
    const valueRect = {
      x: valueRightX - Math.max(0, valueText.length * 6 - 1),
      y, w: Math.max(1, valueText.length * 6 - 1), h: 7,
    };
    const row: ResultLayoutRow = {
      id: entry.id,
      name: entry.name,
      damage: entry.damage,
      isEvolution: entry.isEvolution,
      lines,
      y,
      icon: { x: cx + g.iconOffsetX, y: y - 1, w: g.iconSize, h: g.iconSize },
      nameRects,
      barBg: { x: barX, y: y + 3, w: barW, h: 5 },
      barFill: { x: barX, y: y + 3, w: Math.max(2, Math.round(entry.damage / maxDamage * barW)), h: 5 },
      valueText,
      valueRect,
    };
    y += rowHeight;
    return row;
  });

  const headerText = "SCHADEN PRO WAFFE";
  const totalText = `GESAMT: ${formatDamageThousands(options.totalDamage ?? sumRounded(entries))}`;
  // Kopfblock rechtsbuendig ueber der Wertspalte (Ende = valueRightX). Vorher
  // stand er links bei cx-20 direkt unter dem ZENTRIERTEN Untertitel; die
  // versetzten Grundlinien lasen sich als Ueberlappung ("gebrochene
  // Grundlinie", art-director-FAIL). Rechtsbuendig teilt er sich keine
  // Grundlinie mehr mit dem Untertitel und steht ueber den Zahlen.
  // AD M1: Header/Total liegen auf DEMSELBEN 8-px-Raster wie der Korpus
  // (Zeile 1 -16 / -8 / 0), nicht mehr im 9-px-Takt (2 px/2 px Luft).
  const headerW = headerText.length * 6 - 1;
  const totalW = totalText.length * 6 - 1;
  const header: Rect = { x: valueRightX - headerW, y: rowsTop + g.headerOffsetY + oy, w: headerW, h: 7 };
  const totalLabel: Rect = { x: valueRightX - totalW, y: rowsTop + g.totalOffsetY + oy, w: totalW, h: 7 };
  const divider: Rect = { x: cx - 35, y: 107 + oy, w: 2, h: 140 };
  const banner: Rect = { x: cx - 200, y: 187 + oy, w: 164, h: 17 };
  // AD M3: Legende fuer die zwei Balkenfarben, rechtsbuendig auf der
  // Untertitel-Zeile (die Mitte der Zeile ist vom Untertitel belegt).
  const legend = layoutLegend(valueRightX, g.legendOffsetY + oy);

  const named: { label: string; rect: Rect }[] = [
    { label: "header", rect: header },
    { label: "total", rect: totalLabel },
    { label: "divider", rect: divider },
    { label: "banner", rect: banner },
  ];
  for (const entry of legend.entries) {
    named.push({ label: `legend:${entry.key}`, rect: entry.swatch });
    named.push({ label: `legend:${entry.key}:label`, rect: entry.labelRect });
  }
  for (const row of rows) {
    named.push({ label: `${row.id}:icon`, rect: row.icon });
    row.nameRects.forEach((rect, i) => named.push({ label: `${row.id}:name${i}`, rect }));
    named.push({ label: `${row.id}:bar`, rect: row.barBg });
    named.push({ label: `${row.id}:value`, rect: row.valueRect });
  }
  const overlaps: string[] = [];
  for (let i = 0; i < named.length; i++) {
    for (let j = i + 1; j < named.length; j++) {
      if (intersects(named[i].rect, named[j].rect)) {
        overlaps.push(`${named[i].label}|${named[j].label}`);
      }
    }
  }

  return { rows, headerText, totalText, header, totalLabel, divider, banner, legend, overlaps };
}

/**
 * Legende der beiden Balkenfarben (AD M3): zwei Eintraege, rechtsbuendig am
 * Wertspaltenanker, Swatch 6x5 + Label. Farben kommen NICHT hierher, sondern
 * ueber `colorKey` aus `src/palette.ts` (Szene) — die Palette bleibt tabu.
 */
export function layoutLegend(valueRightX: number, y: number): ResultLegend {
  const g = RESULTS_GRID;
  const defs: { key: "basis" | "evolution"; label: string; colorKey: ResultLegendColorKey }[] = [
    { key: "basis", label: "BASIS", colorKey: "lantern" },
    { key: "evolution", label: "EVOLUTION", colorKey: "paleMist" },
  ];
  const widths = defs.map((d) =>
    g.legendSwatchW + g.legendSwatchPadX + Math.max(1, d.label.length * 6 - 1));
  const totalW = widths.reduce((sum, w) => sum + w, 0) + g.legendEntryGap * (defs.length - 1);
  let x = valueRightX - totalW;
  const entries: ResultLegendEntry[] = defs.map((def, i) => {
    const swatch: Rect = { x, y: y + 1, w: g.legendSwatchW, h: g.legendSwatchH };
    const labelW = Math.max(1, def.label.length * 6 - 1);
    const labelRect: Rect = { x: x + g.legendSwatchW + g.legendSwatchPadX, y, w: labelW, h: 7 };
    x += widths[i] + g.legendEntryGap;
    return { ...def, swatch, labelRect };
  });
  return { y, entries };
}

/** Komfort-Wrapper: Schadenstabelle + Layout in einem Schritt. */
export function resultsLayout(
  damageByWeapon: Record<string, number>,
  options: ResultsLayoutOptions = {},
): ResultsLayout {
  const entries = damageTable(damageByWeapon, options.limit ?? 12, { includeBases: options.includeBases });
  return layoutResultRows(entries, {
    ...options,
    totalDamage: options.totalDamage ?? damageTotal(damageByWeapon),
  });
}

/** Alle 12 moeglichen Waffennamen als Layout-Stresstabelle (Test/Beleg). */
export function stressEntries(): DamageEntry[] {
  const ids = [
    "ember", "phoenix", "flail", "wrath_pendulum", "frost", "eternal_winter",
    "thorn", "thorn_storm", "storm", "thunder_seal", "lantern", "soul_beacon",
  ];
  return ids.map((id, i) => ({
    id,
    name: weaponDef(id)?.name ?? id,
    damage: 300000 - i * 21000,
    isEvolution: isEvolutionWeapon(id),
  }));
}
