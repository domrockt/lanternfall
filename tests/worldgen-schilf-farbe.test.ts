/**
 * tests/worldgen-schilf-farbe.test.ts — Lane m11-worldgen-schilf-farbe.
 *
 * Pinnt die oliv/braun-Farb-Rampe der Büschel/Schilf-Details (Grafik-Todo 1.3
 * "Farbe zu hellgrün"): Band (Mittelton + kein Rampenton hellgrün),
 * Paletten-Regel, Determinismus und Streuung je Seed.
 *
 * Beleg-Kette: Vorher-Messung #21311
 * (~/games/.evidence/m11-worldgen-schilf-farbe/schilf-farbe-before.json —
 * Büschel-Sprite 55.2 % hellgrün) ↔ Tint-Simulation schilf-farbe-after-tint.json
 * (hellgrün 0 %, Mittelton im Band).
 */
import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import {
  SCHILF_RAMP,
  SCHILF_TINT_RECIPES,
  schilfRampMeanRgb,
  schilfTintFor,
} from "../assets/world/detail-set";

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

/** Oliv/braun-Band (VOR der Messung festgelegt, wie in der Probe gepinnt). */
function inOlivBraunBand(hsv: { h: number; s: number; v: number }): boolean {
  return hsv.h >= 15 && hsv.h <= 120 && hsv.v <= 0.45 && hsv.s >= 0.15;
}
/** Hellgrün (Ist-Mangel, Vorher 55.2 %): hue 80–160°, sat ≥ 0.25, val ≥ 0.5. */
function isHellgruen(hsv: { h: number; s: number; v: number }): boolean {
  return hsv.h >= 80 && hsv.h < 160 && hsv.s >= 0.25 && hsv.v >= 0.5;
}

describe("m11-worldgen-schilf-farbe: Farb-Rampe oliv/braun", () => {
  it("alle Rampen-Farben sind Paletten-Farben (32er-Regel)", () => {
    for (const e of SCHILF_RAMP) expect(PAL).toContain(e.hex);
  });

  it("Rampen-Gewichte summieren zu 1", () => {
    const sum = SCHILF_RAMP.reduce((a, e) => a + e.weight, 0);
    expect(sum).toBeCloseTo(1, 6);
  });

  it("gepinntes Mittel-Band: Mittelton RGB(61,65,42) liegt im oliv/braun-Band", () => {
    const [r, g, b] = schilfRampMeanRgb();
    expect([r, g, b]).toEqual([61, 65, 42]); // Pin (Probe #21312)
    const hsv = rgbToHsv(r, g, b);
    expect(inOlivBraunBand(hsv)).toBe(true);
    // kein Rampenton liest als hellgrün (Ist-Mangel) — der Mittelton erst recht nicht
    expect(isHellgruen(hsv)).toBe(false);
  });

  it("kein einzelner Rampenton ist hellgrün", () => {
    for (const e of SCHILF_RAMP) {
      const hsv = rgbToHsv((e.hex >> 16) & 255, (e.hex >> 8) & 255, e.hex & 255);
      expect(isHellgruen(hsv)).toBe(false);
    }
  });

  it("Tönung trifft NUR Büschel/Schilf (kein Layer-Tint)", () => {
    const andere = ["detail_pebble", "detail_leaf", "detail_clod", "detail_mushlight", "detail_bone"];
    for (const id of andere) expect(schilfTintFor(id, 1.3, 2.7, 1234)).toBe(0);
    for (const id of SCHILF_TINT_RECIPES) {
      expect(schilfTintFor(id, 1.3, 2.7, 1234)).not.toBe(0);
    }
  });

  it("Determinismus: gleiche (Rezept, Position, Seed) ⇒ gleicher Ton", () => {
    for (const id of SCHILF_TINT_RECIPES) {
      for (let i = 0; i < 50; i++) {
        const x = i * 0.37, y = i * 0.53;
        expect(schilfTintFor(id, x, y, 99)).toBe(schilfTintFor(id, x, y, 99));
      }
    }
  });

  it("Streuung: alle 4 Ramptöne kommen vor, Häufigkeit ≈ Gewicht (±0.12)", () => {
    const n = 4000;
    const counts = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      const hex = schilfTintFor("detail_tuft", (i % 64) * 0.61, (i / 64) * 0.83, 1234);
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
    for (const e of SCHILF_RAMP) {
      const share = (counts.get(e.hex) ?? 0) / n;
      expect(share).toBeGreaterThan(e.weight - 0.12);
      expect(share).toBeLessThan(e.weight + 0.12);
    }
  });

  it("Streuung ist deterministisch je Seed (gleicher Seed ⇒ gleiche Multimenge)", () => {
    const collect = (seed: number): number[] =>
      Array.from({ length: 200 }, (_, i) => schilfTintFor("detail_reed", (i % 20) * 0.41, (i / 20) * 0.67, seed));
    expect(collect(7)).toEqual(collect(7));
    // verschiedene Seeds dürfen (und sollen) unterschiedliche Mischungen liefern
    const a = collect(7).join(",");
    const b = collect(8).join(",");
    expect(a).not.toBe(b);
  });
});
