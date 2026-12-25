/**
 * Lane m11-render3d-hud-dpr-stufen (K3): ganzzahlige HUD-Skalierungsstufen
 * für fraktionale DPRs.
 *
 * Pinned:
 * - Stufenfunktion hudDprStep: DPR -> ganzzahlige Geräte-Stufe (device px je
 *   HUD-Backing-px) für die 5 DPR-Werte aus dem Briefing (1 / 1,5 / 2 / 2,25 / 3)
 *   + Grenzfall 0,75 (kein ganzzahliger Schritt >= 1 passt → Stufe 0).
 * - crisp-Regel: device px je Backing-px = CSS-Stufe × dpr ist ganzzahlig und
 *   die CSS-Anzeige-Größe überschreitet den Viewport nicht (floor-Wahl, K2).
 * - Bestandsverhalten bei DPR 1 bitgleich (Pins aus render3d-hud-bind und
 *   render3d-hud-boss-banner: 640/360-, 780/360-, 1920/1080-, Overflow-Fall).
 *
 * Referenzgeometrie = K1-Befund-Setup: CSS-Viewport 1280×800, HUD-Backing
 * 1280×800 (?res=50, Redmi-Pad-Geometrie — docs/lanes/
 * m11-render3d-hud-dpr-stufen.md).
 */
import { describe, expect, it } from "vitest";
import { hudDisplayScale, hudDisplaySize, hudDprStep } from "../src/render3d/hud";

const VW = 1280;
const VH = 800;
const RW = 1280;
const RH = 800;

describe("render3d-hud-dpr: ganzzahlige HUD-Skalierungsstufen", () => {
  it("Stufenfunktion: DPR -> ganzzahlige Geräte-Stufe (5 DPR-Werte + Grenzfall 0,75)", () => {
    expect(hudDprStep(VW, VH, RW, RH, 1)).toBe(1);
    expect(hudDprStep(VW, VH, RW, RH, 1.5)).toBe(1);
    expect(hudDprStep(VW, VH, RW, RH, 2)).toBe(2);
    expect(hudDprStep(VW, VH, RW, RH, 2.25)).toBe(2);
    expect(hudDprStep(VW, VH, RW, RH, 3)).toBe(3);
    // Grenzfall 0,75: device-Fit 0,75 → kein ganzzahliger Schritt >= 1 passt
    // in den Viewport → Stufe 0 (Aufrufer: Legacy CSS-Stufe 1, kein Überlauf).
    expect(hudDprStep(VW, VH, RW, RH, 0.75)).toBe(0);
  });

  it("crisp-Regel: CSS-Stufe × dpr ist ganzzahlig, CSS-Größe bleibt im Viewport", () => {
    for (const dpr of [1, 1.5, 2, 2.25, 3]) {
      const { w, h, scale } = hudDisplaySize(VW, VH, RW, RH, dpr);
      const devicePxPerBacking = scale * dpr;
      const step = Math.round(devicePxPerBacking);
      expect(Math.abs(devicePxPerBacking - step)).toBeLessThan(1e-9);
      expect(step).toBeGreaterThanOrEqual(1);
      // floor-Wahl: nie Viewport-Überlauf, Backing × Stufe = device Größe exakt
      expect(w).toBeLessThanOrEqual(VW + 1e-9);
      expect(h).toBeLessThanOrEqual(VH + 1e-9);
      expect(w * dpr).toBeCloseTo(RW * step, 6);
      expect(h * dpr).toBeCloseTo(RH * step, 6);
    }
  });

  it("Grenzfall 0,75: Legacy CSS-Stufe 1 (bitgleich zum Stand vor der Lane)", () => {
    expect(hudDisplayScale(VW, VH, RW, RH, 0.75)).toBe(1);
    expect(hudDisplaySize(VW, VH, RW, RH, 0.75)).toEqual({ w: RW, h: RH, scale: 1 });
  });

  it("Bestandsverhalten bei DPR 1 bitgleich (640/360-, 780/360-, Overflow-Pins)", () => {
    expect(hudDisplaySize(640, 360, 640, 360, 1)).toEqual({ w: 640, h: 360, scale: 1 });
    expect(hudDisplaySize(780, 360, 640, 360, 1)).toEqual({ w: 640, h: 360, scale: 1 });
    expect(hudDisplaySize(1920, 1080, 640, 360, 1)).toEqual({ w: 1920, h: 1080, scale: 3 });
    expect(hudDisplaySize(100, 50, 640, 360, 1)).toEqual({ w: 640, h: 360, scale: 1 });
    expect(hudDisplayScale(1920, 1080, 640, 360, 1)).toBe(3);
    expect(hudDisplayScale(100, 50, 640, 360, 1)).toBe(1);
  });

  it("Befund-Beispiel K1: DPR 1,5 → Geräte-Stufe 1, CSS-Stufe 2/3 (HUD kleiner, device-exakt)", () => {
    const { w, h, scale } = hudDisplaySize(VW, VH, RW, RH, 1.5);
    expect(scale).toBeCloseTo(1 / 1.5, 12);
    expect(w).toBeCloseTo(RW / 1.5, 6);
    expect(h).toBeCloseTo(RH / 1.5, 6);
    // DPR 2,25 → Geräte-Stufe 2 (nicht 2,25): CSS 1137,78 × 2,25 = 2560 exakt.
    const r225 = hudDisplaySize(VW, VH, RW, RH, 2.25);
    expect(r225.scale).toBeCloseTo(2 / 2.25, 12);
    expect(r225.w * 2.25).toBeCloseTo(RW * 2, 6);
  });
});
