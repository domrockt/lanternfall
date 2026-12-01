/**
 * Lane m11-render3d-gegner-hoehe-zellkompensation — K0-Vertrag (VERIFY-FIRST).
 *
 * Pinnt die Messung, die den Folgebedarf "Billboard haengt an der vollen
 * 96er-Zelle" schliesst:
 *  - Zellinhalt der 21 Forge-Typen aus public/v2/enemies/<typ>/atlas.png
 *    (Alpha-BBox-Hoehe der 96er-Zelle, Schwelle 127 = Shader-Alpha-Test),
 *  - gerenderte Bildhoehe je Typ (Masken-Probe @ REF 25 m / game-Kamera,
 *    Werte aus ~/games/.evidence/m11-render3d-gegner-hoehe-zellkompensation/
 *    probe-vorher.json),
 *  - Bandgrenze 6-8 % bei 1,1 m, proportional x heightM/1,1, +-0,3 pp
 *    (ACCEPTANCE/Claude 2026-11-29 12:15Z).
 *
 * Die Kompensation selbst ist bereits auf main (src/render3d/billboards.ts,
 * ENEMY_ENVELOPE_TARGET_FACTOR=1.06, Alpha-Test 0.5) und wird hier als
 * geschlossene Kette gepinnt: Quad = heightM*1.06/fill, sichtbar = Quad*fill.
 * Kein src-Eingriff dieser Lane.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { join } from "node:path";
// @ts-ignore — .mjs-Werkzeug ohne Deklarationsdatei (nur Mess-Helfer).
import { decodePng, alphaBbox } from "../scripts/m11-wisp-zellbleed-import.mjs";
import {
  BILLBOARD_ALPHA_TEST,
  BILLBOARD_ALPHA_TEST_BYTE,
  ENEMY_ENVELOPE_TARGET_FACTOR,
  enemyBillboardHeightM,
  HEIGHT_BY_CLASS,
} from "../src/render3d/billboards";

const CELL = 96;
const ATLAS_PX = 384;
const COLS = 4;
const ROWS = 4;
const ROOT = new URL("..", import.meta.url).pathname;

/** Band: 6-8 % bei 1,1 m, proportional, +-0,3 pp (fixiert, nicht anpassen). */
export function bandFor(heightM: number): [number, number] {
  return [6 * (heightM / 1.1) - 0.3, 8 * (heightM / 1.1) + 0.3];
}

/** Kamera-Modell der gepinnten Nearest-Referenz (main.ts, nur gelesen). */
const DIST = 25;
const FOV = 25;
const TILT = 50;
const ASPECT = 16 / 9;
const CAL = 1.048; // Kalibrierung der Lane m11-render3d-kamera-zielbild
function fracPct(heightM: number): number {
  const halfExtentM = DIST * Math.tan((FOV * Math.PI) / 360);
  return ((heightM * Math.cos((TILT * Math.PI) / 180)) / (2 * halfExtentM)) * 100 * CAL;
}
void ASPECT;

/**
 * GEPINNTE Messwerte K0 (2026-12-01): `fill` = max Alpha-BBox-Hoehe der 96er-
 * Zelle / 96 (th 127), `silPct` = gerenderte Bildhoehe in % der Buffer-Hoehe
 * (Masken-Probe, Maximum ueber 4 Frames x 4 Richtungen = Huelle).
 * Beleg: ~/games/.evidence/m11-render3d-gegner-hoehe-zellkompensation/.
 */
const PINS: { id: string; h: number; fill: number; silPct: number }[] = [
  { id: "ghoul", h: 1.1, fill: 0.875, silPct: 7.08 },
  { id: "cultist", h: 1.1, fill: 0.854, silPct: 7.08 },
  { id: "knight", h: 1.25, fill: 0.792, silPct: 8.06 },
  { id: "imp", h: 0.85, fill: 0.833, silPct: 5.42 },
  { id: "skeleton", h: 1.1, fill: 0.844, silPct: 6.94 },
  { id: "bogzombie", h: 1.05, fill: 0.865, silPct: 6.67 },
  { id: "witchling", h: 0.9, fill: 0.875, silPct: 5.69 },
  { id: "scarecrow", h: 1.3, fill: 0.865, silPct: 8.33 },
  { id: "banshee", h: 1.2, fill: 0.875, silPct: 7.78 },
  { id: "golem", h: 1.6, fill: 0.865, silPct: 10.42 },
  { id: "harpy", h: 1.1, fill: 0.823, silPct: 6.94 },
  { id: "lich", h: 1.4, fill: 0.875, silPct: 9.03 },
  { id: "wraith", h: 1.2, fill: 0.906, silPct: 7.64 },
  { id: "gargoyle", h: 1.3, fill: 0.865, silPct: 8.33 },
  { id: "abom", h: 1.5, fill: 0.885, silPct: 9.72 },
  { id: "voidcaller", h: 1.35, fill: 0.875, silPct: 8.61 },
  { id: "bat", h: 1.0, fill: 0.854, silPct: 6.39 },
  { id: "bog_rat", h: 0.72, fill: 0.906, silPct: 4.58 },
  { id: "crow", h: 0.85, fill: 0.885, silPct: 5.42 },
  { id: "reaper_bat", h: 1.15, fill: 0.906, silPct: 7.22 },
  { id: "spider", h: 0.59, fill: 0.844, silPct: 3.75 },
];

function atlasPath(id: string): string {
  return join(ROOT, "public/v2/enemies", id, "atlas.png");
}

function measureFill(id: string): number {
  const img = decodePng(readFileSync(atlasPath(id)));
  expect(img.width).toBe(ATLAS_PX);
  expect(img.height).toBe(ATLAS_PX);
  let maxH = 0;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const b = alphaBbox(img.rgba, img.width, col * CELL, row * CELL, CELL, BILLBOARD_ALPHA_TEST_BYTE);
      if (b) maxH = Math.max(maxH, b.maxy - b.miny + 1);
    }
  }
  return maxH / CELL;
}

describe("m11-gegner-hoehe-zellkompensation: Band + Alpha-Test (fixierte Pins)", () => {
  it("Bandgrenze ist 6-8 % bei 1,1 m, proportional, +-0,3 pp", () => {
    expect(bandFor(1.1)).toEqual([5.7, 8.3]);
    expect(bandFor(0.72)[0]).toBeCloseTo(3.63, 2);
    expect(bandFor(1.5)[1]).toBeCloseTo(11.21, 2);
  });

  it("Shader-Alpha-Test ist 0,5 (Byte 127) — Kompensation misst die GEZEICHNETE Silhouette", () => {
    expect(BILLBOARD_ALPHA_TEST).toBe(0.5);
    expect(BILLBOARD_ALPHA_TEST_BYTE).toBe(127);
    expect(ENEMY_ENVELOPE_TARGET_FACTOR).toBe(1.06);
  });
});

describe("m11-gegner-hoehe-zellkompensation: Zellinhalt der 21 Forge-Atlanten", () => {
  it("21 Typen, heightM-Pin = HEIGHT_BY_CLASS (SSOT)", () => {
    expect(PINS).toHaveLength(21);
    for (const p of PINS) expect(HEIGHT_BY_CLASS.get(p.id)).toBe(p.h);
  });

  it("Alpha-BBox-Fuellung je Typ bleibt beim gemessenen Wert (±2 px Toleranz)", () => {
    for (const p of PINS) {
      // 0,02 = 2 px der 96er-Zelle; die Zellframing-Grenzen 74-90 % liegen
      // weit ausserhalb, ein Rueckfall auf "volle Zelle" (1,0) faellt auf.
      expect(Math.abs(measureFill(p.id) - p.fill), p.id).toBeLessThanOrEqual(0.02);
    }
  });
});

describe("m11-gegner-hoehe-zellkompensation: geschlossene Kette", () => {
  it("Quad-Hoehe = heightM × 1,06 / Fuellung; sichtbar = Quad × Fuellung", () => {
    for (const p of PINS) {
      const quad = enemyBillboardHeightM(p.h, p.fill);
      expect(quad, p.id).toBeCloseTo((p.h * 1.06) / p.fill, 6);
      expect(quad * p.fill, p.id).toBeCloseTo(p.h * 1.06, 6);
      // Deckel-Erwartung: Zellfuellung 0,74-0,91 => Faktor 1,10-1,36.
      expect(1 / p.fill, p.id).toBeLessThan(1.5);
    }
  });

  it("Modell trifft die gerenderte Bildhoehe (Δ ≤ 0,6 pp) — kein Weltmass-Selbstzertifikat", () => {
    for (const p of PINS) {
      const visible = fracPct(enemyBillboardHeightM(p.h, p.fill)) * p.fill;
      expect(Math.abs(visible - p.silPct), `${p.id}: Modell ${visible.toFixed(2)} vs Ist ${p.silPct}`)
        .toBeLessThanOrEqual(0.6);
    }
  });

  it("alle 21 Typen liegen im proportionalen Band 6-8 %·h/1,1 ± 0,3 pp", () => {
    for (const p of PINS) {
      const [lo, hi] = bandFor(p.h);
      expect(p.silPct, p.id).toBeGreaterThanOrEqual(lo);
      expect(p.silPct, p.id).toBeLessThanOrEqual(hi);
    }
  });

  it("Streuung der Abweichung zur Bandmitte ≤ 0,5 pp (Tor K3)", () => {
    const dev = PINS.map((p) => Math.abs(p.silPct - 7 * (p.h / 1.1)));
    expect(Math.max(...dev)).toBeLessThanOrEqual(0.5);
  });
});
