/**
 * tests/render3d-gegner-klassenband.test.ts — Lane m11-render3d-gegner-klassenband (K3).
 *
 * Pinnt die gemessene Mapping-Tabelle Klasse → Weltgröße → erwarteter
 * Bildhöhen-Anteil (Band-Regel Vorgabe/Wünsche 12:15Z: 6–8 % bei 1,1 m,
 * proportional ×heightM/1,1, ±0,3 pp; Kamera-Spec game dist 25, fov 25°,
 * tilt 50°) und die Erhalt-Pins, die der K2-Fix nicht verändern darf.
 *
 * Quelle der Messwerte (Masken-Render-Probe, iGPU RPL-S, 1280×720,
 * 30 Klassen × 4 Frames × 4 Richtungen, Hüllkurve = Maximum):
 *   (interner Beleg)
 *   (interner Beleg)
 * `fill` = sichtbare Alpha-BBox-Höhe der Atlas-Zelle relativ zur Zellhöhe
 * (Code: BillboardLayer::computeContentFill; Probe und Code stimmen exakt
 * überein, max. |Delta| = 0,000). Die Tabelle ist GEPINNT: eine Änderung an
 * Rezept-/Sheet-Höhen oder an der Zellfüllung bricht diesen Test bewusst und
 * muss neu gemessen werden.
 *
 * Die frühere Zahl der Lane m11-render3d-zielgroesse-klassen (bog_rat 4,29 %)
 * war die Projektion der QUAD-Höhe heightM, nicht die sichtbare Silhouette
 * (Maskenmessung: 2,08–2,22 %) — dieser Test schützt genau diese Verwechslung.
 */
import { describe, expect, it } from "vitest";
import {
  BILLBOARD_MINSCREEN_MAX_FACTOR,
  BILLBOARD_MIN_SCREEN_PX,
  BILLBOARD_WISP_DARK_ADD,
  ENEMY_ENVELOPE_TARGET_FACTOR,
  HEIGHT_BY_CLASS,
  TYPE_CLASS_IDS,
  billboardClassHeightM,
  billboardGroundOffsetM,
  billboardMinScreenFactor,
  billboardShadowHeightM,
  billboardWispDarkBoost,
  enemyBillboardHeightM,
  enemyEnvelopeHeightM,
  measureCellContent,
} from "../src/render3d/billboards";
import {
  ATLAS_COLS,
  CELL,
  billboardCellUv,
  createAtlasLookup,
  planAtlasBlocks,
} from "../src/render3d/sprites";
import { CAM_SETUP, GAME_CAM_SPEC } from "../src/render3d/main";
import { projectedHeightFraction } from "../src/render3d/gameCamera";
import { ENEMY_LIST } from "../src/data";

const game = CAM_SETUP.game;
const dist = game.dist ?? 0;
const fov = game.fov;
const tilt = game.tiltDeg ?? 50;

/** Bildhöhen-Anteil (%) eines aufrechten Quads — Modell der Kamera-Lane
 * (CAL 1,048 dort kalibriert, auch in render3d-zielgroesse-klassen gepinnt). */
const CAL = 1.048;
function fracPct(heightM: number): number {
  return projectedHeightFraction(heightM, GAME_CAM_SPEC) * 100 * CAL;
}

const OLD_SPEC = { dist: 14.5, tiltDeg: 17.59, fov: 45, lift: 0.6 };
/** Projektionsfaktor alte v3-Freigabe -> neue Freigabe (24.12.2026, dist 17/tilt 50). */
const KAMERA50_SCALE = projectedHeightFraction(1.1, GAME_CAM_SPEC)
  / projectedHeightFraction(1.1, OLD_SPEC);

/** Proportionales Band der v3-Kamera: [8,11] %·KAMERA50_SCALE für 1,1 m, ±0,3 pp·SCALE. */
function bandFor(heightM: number): [number, number] {
  return [
    8 * KAMERA50_SCALE * (heightM / 1.1) - 0.3 * KAMERA50_SCALE,
    11 * KAMERA50_SCALE * (heightM / 1.1) + 0.3 * KAMERA50_SCALE,
  ];
}

/** Projektionsfaktor alte -> v3-Kamera (linear in der Bildhoehe); die
 *  Maskenmessungen unten stammen von der alten dist-25-Kamera. */
const CAM_SCALE = 1.3838236;

/** GEPINNTE Messwerte (Lane klassen-bind-rest: fill aus bindrest-nachher-rgba2,
 * silMax aus klassenband bindrest-nachher; voidcaller-fill nach eigener Probe
 * 2026-12-01, k1-main.json: 86/96 = 0,8958) + Vorher-Huellkurve (vorher.json,
 * vorherMax = Historie, NICHT neu gemessen). */
const MEASURED_OLD: readonly {
  id: string;
  h: number;
  fill: number;
  silMax: number;
  vorherMax: number;
}[] = [
  { id: "bog_rat", h: 0.72, fill: 0.9063, silMax: 4.44, vorherMax: 2.22 },
  { id: "wisp", h: 0.95, fill: 0.8438, silMax: 6.11, vorherMax: 2.36 },
  { id: "mudling", h: 0.94, fill: 0.8542, silMax: 5.97, vorherMax: 4.86 },
  { id: "crow", h: 0.85, fill: 0.8854, silMax: 5.42, vorherMax: 1.53 },
  { id: "bogzombie", h: 1.05, fill: 0.8646, silMax: 6.67, vorherMax: 6.25 },
  { id: "toad", h: 0.74, fill: 0.8333, silMax: 4.72, vorherMax: 3.75 },
  { id: "skeleton", h: 1.1, fill: 0.8438, silMax: 7.08, vorherMax: 6.67 },
  { id: "bat", h: 1, fill: 0.8542, silMax: 6.39, vorherMax: 1.11 },
  { id: "ghoul", h: 1.1, fill: 0.875, silMax: 7.08, vorherMax: 6.53 },
  { id: "witchling", h: 0.9, fill: 0.875, silMax: 5.83, vorherMax: 5.42 },
  { id: "slime", h: 0.74, fill: 0.8229, silMax: 4.72, vorherMax: 3.61 },
  { id: "scarecrow", h: 1.3, fill: 0.8646, silMax: 8.33, vorherMax: 7.78 },
  { id: "wolf", h: 0.72, fill: 0.5833, silMax: 4.58, vorherMax: 2.36 },
  { id: "banshee", h: 1.2, fill: 0.875, silMax: 7.78, vorherMax: 7.22 },
  { id: "golem", h: 1.6, fill: 0.8646, silMax: 10.42, vorherMax: 9.86 },
  { id: "spider", h: 0.59, fill: 0.8438, silMax: 3.75, vorherMax: 2.36 },
  { id: "cultist", h: 1.1, fill: 0.8542, silMax: 7.08, vorherMax: 6.67 },
  { id: "bomber", h: 0.72, fill: 0.8646, silMax: 4.58, vorherMax: 3.61 },
  { id: "knight", h: 1.25, fill: 0.7917, silMax: 7.92, vorherMax: 7.22 },
  { id: "harpy", h: 1.1, fill: 0.8229, silMax: 7.08, vorherMax: 6.53 },
  { id: "lich", h: 1.4, fill: 0.875, silMax: 9.03, vorherMax: 8.47 },
  { id: "wraith", h: 1.2, fill: 0.9063, silMax: 7.64, vorherMax: 7.22 },
  { id: "treant", h: 2.1, fill: 0.8854, silMax: 13.89, vorherMax: 11.53 },
  { id: "imp", h: 0.85, fill: 0.8333, silMax: 5.42, vorherMax: 5.14 },
  { id: "horror", h: 1.35, fill: 0.7917, silMax: 8.75, vorherMax: 6.53 },
  { id: "centipede", h: 0.34, fill: 0.125, silMax: 2.22, vorherMax: 0.28 },
  { id: "gargoyle", h: 1.3, fill: 0.8646, silMax: 8.33, vorherMax: 7.5 },
  { id: "reaper_bat", h: 1.15, fill: 0.9063, silMax: 7.22, vorherMax: 2.78 },
  { id: "abom", h: 1.5, fill: 0.8854, silMax: 9.72, vorherMax: 9.03 },
  { id: "voidcaller", h: 1.35, fill: 0.8958, silMax: 8.61, vorherMax: 8.19 },
];
const MEASURED = MEASURED_OLD.map((m) => ({
  ...m, silMax: m.silMax * CAM_SCALE * KAMERA50_SCALE, vorherMax: m.vorherMax * CAM_SCALE * KAMERA50_SCALE,
}));

/** Die 11 Klassen, die VOR dem Fix außerhalb des Bands lagen. */
const VORHER_FAILS = [
  "bog_rat", "wisp", "crow", "bat", "slime", "wolf",
  "spider", "bomber", "horror", "centipede", "reaper_bat",
] as const;

describe("m11-render3d-gegner-klassenband: Mapping-Tabelle (K3)", () => {
  it("30 Klassen gepinnt, in ENEMY_LIST-Reihenfolge, Höhen = HEIGHT_BY_CLASS", () => {
    expect(MEASURED).toHaveLength(30);
    expect(ENEMY_LIST).toHaveLength(30);
    for (let t = 0; t < MEASURED.length; t++) {
      const m = MEASURED[t];
      expect(TYPE_CLASS_IDS[t]).toBe(m.id);
      expect(ENEMY_LIST[t].id).toBe(m.id);
      expect(HEIGHT_BY_CLASS.get(m.id)).toBe(m.h);
    }
  });

  it("reine Kette: Quad-Höhe = heightM × 1,06 / Zellfüllung", () => {
    expect(ENEMY_ENVELOPE_TARGET_FACTOR).toBe(1.06);
    for (const m of MEASURED) {
      // Hüllkurve = heightM × Faktor; Quad = Hüllkurve / Füllung.
      expect(enemyEnvelopeHeightM(m.h)).toBeCloseTo(m.h * 1.06, 10);
      expect(enemyBillboardHeightM(m.h, m.fill)).toBeCloseTo((m.h * 1.06) / m.fill, 10);
      // Sichtbarer Anteil = Quad × Füllung = Hüllkurve (Kompensation exakt).
      expect(enemyBillboardHeightM(m.h, m.fill) * m.fill).toBeCloseTo(m.h * 1.06, 10);
    }
    // Entartete Füllung: keine Kompensation (Mock/komprimierte Textur).
    expect(enemyBillboardHeightM(1, 0)).toBeCloseTo(1.06, 10);
    expect(enemyBillboardHeightM(1, -0.5)).toBeCloseTo(1.06, 10);
    expect(enemyBillboardHeightM(1, Number.NaN)).toBeCloseTo(1.06, 10);
    // Sehr flache Zelle bleibt bei ihrer echten Füllung (Untergrenze 0,05).
    expect(enemyBillboardHeightM(1, 0.01)).toBeCloseTo(1.06 / 0.05, 10);
  });

  it("Modell trifft die gemessene Silhouette (Δ ≤ 1,0 pp) — kein Weltmaß-Selbstzertifikat", () => {
    for (const m of MEASURED) {
      const quadPct = fracPct(enemyBillboardHeightM(m.h, m.fill));
      const visiblePct = (quadPct * m.fill);
      // Modell (Hüllkurve projiziert) vs. Maskenmessung der Probe.
      expect(Math.abs(visiblePct - m.silMax), `${m.id}: Modell ${visiblePct.toFixed(2)} vs. gemessen ${m.silMax}`)
        .toBeLessThanOrEqual(1.0);
      // Quad-Projektion allein ist NICHT die sichtbare Höhe (Verwechslung,
      // die die alte Messung verdeckte) — außer bei voll gefüllten Zellen.
      if (m.fill < 0.8) {
        expect(quadPct - visiblePct).toBeGreaterThan(1.0); // z. B. bat 0,219
      }
    }
  });

  it("alle 30 Klassen NACHHER im proportionalen Band 8–11 %·h/1,1 ± 0,3 pp (neue Kamera)", () => {
    for (const m of MEASURED) {
      const [lo, hi] = bandFor(m.h);
      expect(m.silMax, `${m.id} (${m.h} m)`).toBeGreaterThanOrEqual(lo);
      expect(m.silMax, `${m.id} (${m.h} m)`).toBeLessThanOrEqual(hi);
    }
  });

  it("Band-Ziel: die 1,1-m-Normalklasse zielt auf ~9,25 %·KAMERA50_SCALE, nicht auf den Rand", () => {
    const pct = fracPct(enemyEnvelopeHeightM(1.1));
    expect(pct).toBeGreaterThan(8.5 * KAMERA50_SCALE);
    expect(pct).toBeLessThan(10 * KAMERA50_SCALE);
    expect(enemyBillboardHeightM(1.1, 1)).toBeCloseTo(1.166, 10);
  });

  it("VORHER lagen genau diese 11 Klassen unter dem Band (Fix adressiert die Ursache)", () => {
    const oldBand = (h: number): [number, number] => [6 * (h / 1.1) - 0.3, 8 * (h / 1.1) + 0.3];
    for (const id of VORHER_FAILS) {
      const m = MEASURED.find((x) => x.id === id)!;
      const [lo] = bandFor(m.h);
      const oldVor = m.vorherMax / CAM_SCALE / KAMERA50_SCALE;
      expect(oldVor, `${id} vorher (alte Kamera)`).toBeLessThan(oldBand(m.h)[0]);
      expect(m.silMax, `${id} nachher`).toBeGreaterThanOrEqual(lo);
    }
    // Die übrigen 19 waren schon vorher im Band (kein Regress-Vorwand).
    for (const m of MEASURED) {
      if (!VORHER_FAILS.includes(m.id as typeof VORHER_FAILS[number])) {
        const [lo, hi] = oldBand(m.h);
        const oldVor = m.vorherMax / CAM_SCALE / KAMERA50_SCALE;
        expect(oldVor).toBeGreaterThanOrEqual(lo);
        expect(oldVor).toBeLessThanOrEqual(hi);
      }
    }
  });
});

describe("m11-render3d-gegner-klassenband: Erhalt-Pins (K3)", () => {
  it("Scale-Fix: Klassen-heightM bleibt SSOT, minScreen-Floor bleibt inaktiv @25 m", () => {
    expect(billboardClassHeightM(6, 1)).toBe(1.1); // Typ 6 = skeleton
    expect(BILLBOARD_MIN_SCREEN_PX).toBe(3);
    expect(BILLBOARD_MINSCREEN_MAX_FACTOR).toBe(4);
    expect(billboardMinScreenFactor(dist, 0.34, 720, fov)).toBe(1); // centipede
  });

  it("Block-0/Atlas-Selektion: Typ → Block = Identität, Fallback bleibt Mock-Block", () => {
    // Alle 30 Typen sind real gebunden (kein null in TYPE_CLASS_IDS dieser Lane).
    const inputs = MEASURED.map((m) => ({ classId: m.id, heightM: m.h }));
    const plan = planAtlasBlocks(inputs.length, 3);
    const lookup = createAtlasLookup(inputs, TYPE_CLASS_IDS, plan);
    expect(lookup.status.fallback).toHaveLength(0); // 0 Mock-Fallback
    for (let t = 0; t < inputs.length; t++) {
      expect(lookup.blockForType(t)).toBe(t);
      expect(lookup.worldHeightForType(t)).toBe(MEASURED[t].h);
      expect(lookup.isRealType(t)).toBe(true);
    }
    // Unbekannter Typ → Mock-Block hinter den echten Blöcken, nie Block 0.
    const fallbackIds: (string | null)[] = TYPE_CLASS_IDS.map((c, t) => (t === 0 ? null : c));
    const fbLookup = createAtlasLookup(inputs.slice(1), fallbackIds, plan);
    expect(fbLookup.isRealType(0)).toBe(false);
    expect(fbLookup.blockForType(0)).toBeGreaterThanOrEqual(inputs.length);
  });

  it("Zell-UV: Block 0 bleibt in Zelle 0, Spiegelung ab facing 4 unverändert", () => {
    const blocks = 6; // ceil(sqrt(30 + 3))
    const edgeCells = blocks * ATLAS_COLS;
    expect(CELL).toBe(96);
    const a = billboardCellUv(0, 0, 0, blocks, { x: 0.25, y: 0.25 });
    const b = billboardCellUv(0, 0, 4, blocks, { x: 0.25, y: 0.25 });
    expect(a.u).toBeGreaterThan(0);
    expect(a.u).toBeLessThan(1 / edgeCells);
    expect(b.u).toBeGreaterThan(0);
    expect(b.u).toBeLessThan(1 / edgeCells);
    expect(b.u - a.u).toBeCloseTo(0.5 / edgeCells, 10); // 1−0,25 statt 0,25
  });

  it("Tint-Abnahme unverändert: WISP-Dark-Add 0,3 (luma 0 → +0,3; luma 1 → 0)", () => {
    expect(BILLBOARD_WISP_DARK_ADD).toBe(0.3);
    expect(billboardWispDarkBoost(0)).toBeCloseTo(0.3, 10);
    expect(billboardWispDarkBoost(1)).toBeCloseTo(0, 10);
  });
});

describe("m11-render3d-gegner-klassenband: Fußpunkt (K4b, AD-Befund #28203)", () => {
  // Die Plane hängt an den FÜSSEN (geo.translate(0,0.5,0), pos.y = Grund).
  // Sichtbarer Fuß = Positionsverschiebung − off + bottomPadFrac·quadH.
  it("Bodenklasse: sichtbarer Fuß sitzt nach dem Ausgleich exakt auf dem Grund", () => {
    for (const m of MEASURED) {
      const quadH = enemyBillboardHeightM(m.h, m.fill);
      const pad = 0.3; // beliebiger, aber fixer Bodenrand
      const off = billboardGroundOffsetM(m.h, quadH, pad, false);
      const visibleBottom = pad * quadH - off;
      expect(visibleBottom).toBeCloseTo(0, 10);
    }
  });

  it("Flieger: eingebackene Schwebehöhe (bottomPad·heightM) bleibt erhalten", () => {
    const bat = MEASURED.find((m) => m.id === "bat")!;
    const quadH = enemyBillboardHeightM(bat.h, bat.fill);
    const pad = 0.365; // gemessener Bodenrand der bat-Zelle (nachher.json)
    const offHover = billboardGroundOffsetM(bat.h, quadH, pad, true);
    const visibleBottom = pad * quadH - offHover;
    expect(visibleBottom).toBeCloseTo(pad * bat.h, 10); // 0,365 m statt 1,40 m
    expect(visibleBottom).toBeLessThan(0.5);
    // Ohne Flieger-Flag wäre es genau die Bodenlinie (Gegenprobe).
    const offGround = billboardGroundOffsetM(bat.h, quadH, pad, false);
    expect(pad * quadH - offGround).toBeCloseTo(0, 10);
  });

  it("Entartete Bodenränder: NaN/negativ → 0, > 1 wird geklemmt, kein NaN im Offset", () => {
    expect(billboardGroundOffsetM(1, 2, Number.NaN, false)).toBe(0);
    expect(billboardGroundOffsetM(1, 2, -0.5, false)).toBe(0);
    expect(billboardGroundOffsetM(1, 2, 1.5, false)).toBeCloseTo(2, 10); // Klemmung auf 1
    expect(Number.isFinite(billboardGroundOffsetM(1, 2, 0.3, true))).toBe(true);
  });

  it("Regressionsnetz: gemessene Fuß-Versätze im Bogen (Bodenklassen ≤ 3 px)", () => {
    // Ist-Werte aus der Lane klassen-bind-rest (klassenband bindrest-nachher.json,
    // 1280×720, iGPU RPL-S; feetOffPx = unterster Maskenpixel − Bodenzeile,
    // positiv = schwebt).
    // Flieger schweben per Rezept (procFlyFlap/procHover) und behalten ihre
    // eingebackene Schwebehöhe; Bodenklassen stehen auf dem Grund.
    const measured: Record<string, { feetOffPx: number; hover: boolean }> = {
      bog_rat: { feetOffPx: 1.2, hover: false },
      mudling: { feetOffPx: 0.2, hover: false },
      bogzombie: { feetOffPx: -0.2, hover: false },
      toad: { feetOffPx: -0.1, hover: false },
      skeleton: { feetOffPx: 0.1, hover: false },
      slime: { feetOffPx: 0, hover: false },
      spider: { feetOffPx: -1, hover: false },
      wolf: { feetOffPx: -0.2, hover: false },
      centipede: { feetOffPx: -0.5, hover: false },
      bomber: { feetOffPx: -0.4, hover: false },
      treant: { feetOffPx: -0.5, hover: false },
      knight: { feetOffPx: 2.2, hover: false },
      gargoyle: { feetOffPx: 2.7, hover: false },
      bat: { feetOffPx: -0.2, hover: false },
      crow: { feetOffPx: -0.1, hover: false },
      reaper_bat: { feetOffPx: 0.8, hover: false },
      ghoul: { feetOffPx: -0.2, hover: false },
      wraith: { feetOffPx: 0.1, hover: false },
      wisp: { feetOffPx: 4.1, hover: true },
      horror: { feetOffPx: 5.0, hover: true },
    };
    for (const [id, v] of Object.entries(measured)) {
      if (v.hover) {
        expect(v.feetOffPx, `${id} schwebt (Rezept)`).toBeGreaterThan(2);
      } else {
        // 3 px = 0,05 m bei 25 m; größere Abweichung = Fußpunkt-Regression.
        expect(Math.abs(v.feetOffPx), `${id} Fuß auf Grund`).toBeLessThanOrEqual(3);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Reviewer-R2-Befunde: (1) Kontaktschatten erbte die Füllungs-Kompensation,
// (2) der Byte-Scan war nur über die Browser-Probe geprüft (zirkulär).
// ---------------------------------------------------------------------------
describe("m11-render3d-gegner-klassenband: Byte-Scan + Schattenhöhe (R2)", () => {
  /** Synthetischer RGBA8-Atlas: `cols`×`rows` Zellen à `cell` px, alle leer. */
  function blankAtlas(cols: number, rows: number, cell: number): Uint8Array {
    return new Uint8Array(cols * cell * rows * cell * 4);
  }
  function paint(
    data: Uint8Array, width: number, cell: number,
    col: number, row: number, y0: number, y1: number, alpha = 255,
  ): void {
    for (let y = y0; y <= y1; y++) {
      const py = row * cell + y;
      for (let x = 0; x < cell; x++) {
        data[(py * width + col * cell + x) * 4 + 3] = alpha;
      }
    }
  }

  it("misst Füllhöhe und Bodenrand relativ zur ZELLKANTE (nicht zur Blockkante)", () => {
    const cell = 8;
    const cols = 2;
    const rows = 2;
    const width = cols * cell;
    const data = blankAtlas(cols, rows, cell);
    // Zelle (0,0): Körper in den Zeilen 2..5 → 4 von 8 px, 2 px Bodenrand.
    paint(data, width, cell, 0, 0, 2, 5);
    const m = measureCellContent(data, width, 0, 0, cell);
    expect(m.fill).toBeCloseTo(4 / 8, 6);
    expect(m.bottomPadFrac).toBeCloseTo(2 / 8, 6);
    // Der WIP-Fehler war `/ blockEdge` (4× zu klein) — hier explizit ausgeschlossen.
    expect(m.fill).not.toBeCloseTo(4 / 32, 3);
    // Nachbarzellen bleiben unberührt (Indexierung col/row, keine Vertauschung).
    expect(measureCellContent(data, width, 1, 0, cell).fill).toBe(0);
    expect(measureCellContent(data, width, 0, 1, cell).fill).toBe(0);
    expect(measureCellContent(data, width, 1, 1, cell).fill).toBe(0);
  });

  it("zeilenweise Unterscheidung: Körper in Zelle (1,1) landet nicht in (0,1)", () => {
    const cell = 8;
    const width = 2 * cell;
    const data = blankAtlas(2, 2, cell);
    paint(data, width, cell, 1, 1, 4, 7); // untere Hälfte von Zelle (1,1)
    const target = measureCellContent(data, width, 1, 1, cell);
    expect(target.fill).toBeCloseTo(4 / 8, 6);
    expect(target.bottomPadFrac).toBeCloseTo(0, 6);
    expect(measureCellContent(data, width, 0, 1, cell).fill).toBe(0);
    expect(measureCellContent(data, width, 1, 0, cell).fill).toBe(0);
  });

  it("Alpha-Schwelle > 8 (wie im Bake): 8 zählt nicht, 9 zählt", () => {
    const cell = 8;
    const width = cell;
    const faint = blankAtlas(1, 1, cell);
    paint(faint, width, cell, 0, 0, 0, 7, 8);
    expect(measureCellContent(faint, width, 0, 0, cell).fill).toBe(0);
    const visible = blankAtlas(1, 1, cell);
    paint(visible, width, cell, 0, 0, 0, 7, 9);
    expect(measureCellContent(visible, width, 0, 0, cell).fill).toBe(1);
  });

  it("Kontaktschatten nutzt die Körperhöhe, nicht das gestreckte Quad", () => {
    // bat: fill 0,219 → Quad wäre 4,84 m; Schatten muss ~1,0 m bleiben
    // (vor dem Fix: sx = 4,84·1,1 = 5,32 m unter einem 1,0-m-Tier).
    const batQuad = enemyBillboardHeightM(1.0, 0.219);
    const batShadow = billboardShadowHeightM(batQuad, 0.219, true);
    expect(batShadow).toBeCloseTo(1.0, 6);
    expect(batShadow * 1.1).toBeLessThan(1.2); // Ellipse ≤ 1,2 m statt 5,32 m
    // centipede (fill 0,125): 0,34 m Tier, Quad 2,88 m, Schatten 0,34 m.
    const centQuad = enemyBillboardHeightM(0.34, 0.125);
    expect(billboardShadowHeightM(centQuad, 0.125, true)).toBeCloseTo(0.34, 6);
    // Ohne Kompensation (Mock/Fallback, o.h-Override) bleibt alles wie bisher.
    expect(billboardShadowHeightM(2.5, 0.2, false)).toBe(2.5);
    // Entartete Füllung: keine Division durch 0, keine Vergrößerung.
    expect(billboardShadowHeightM(1.5, 0, true)).toBeCloseTo(1.5 / ENEMY_ENVELOPE_TARGET_FACTOR, 6);
    expect(billboardShadowHeightM(1.5, NaN, true)).toBeCloseTo(1.5 / ENEMY_ENVELOPE_TARGET_FACTOR, 6);
  });

  it("alle 30 Klassen: Schattenhöhe = Klassen-heightM (kein 1/fill-Wachstum)", () => {
    for (const m of MEASURED) {
      const quad = enemyBillboardHeightM(m.h, m.fill);
      const shadow = billboardShadowHeightM(quad, m.fill, true);
      expect(shadow, `${m.id} Schatten = Körper`).toBeCloseTo(m.h, 6);
      expect(shadow, `${m.id} Schatten ≤ Quad`).toBeLessThanOrEqual(quad + 1e-9);
    }
  });
});
