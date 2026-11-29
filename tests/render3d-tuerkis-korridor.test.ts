/**
 * Lane m11-render3d-tuerkis-korridor — Tests.
 *
 * Ziel: türkis-Anteil der Nacht-Szene in den Korridor 3–12 % (ZIELBILD 8,39 %;
 * gepinnte Mess-Definition der tuerkis-Lane: HSV-Hue 165–200°, sat ≥ 0.25,
 * val ≥ 50). Hebel: K1 Pilzlicht-Emissive türkis (props.ts/propsGltf.ts),
 * K2 Irrlicht-Punktlichter (lights.ts), K3 Nachmessen (Probe).
 *
 * Messung: scripts/m11-tuerkis-korridor-probe.mjs (eingefroren nach K1-Baseline,
 * ground 4,04 % — Beleg ~/games/.evidence/m11-render3d-tuerkis-korridor/).
 */
import { describe, expect, it } from "vitest";
import {
  PROP_PILZ_EMISSIVE,
  PROP_PILZ_EMISSIVE_INTENSITY,
  PROP_ZIEL_PILZ_HUT,
  zielEmissive,
  zielEmissiveIntensity,
  zielMaterialColor,
} from "../src/render3d/props";

function hsv(hex: number): { h: number; s: number; v: number } {
  const r = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  let h = 0;
  if (d > 0) {
    h = mx === r ? (((g - b) / d) * 60 + 360) % 360 : mx === g ? ((b - r) / d) * 60 + 120 : ((r - g) / d) * 60 + 240;
  }
  return { h, s: mx === 0 ? 0 : d / mx, v: mx * 255 };
}

describe("K1 — Pilzlicht-Emissive türkis (props.ts)", () => {
  it("PROP_PILZ_EMISSIVE liegt im gepinnten türkis-Farbraum (Hue 165–200°, sat ≥ 0.25, val ≥ 50)", () => {
    const { h, s, v } = hsv(PROP_PILZ_EMISSIVE);
    expect(h).toBeGreaterThanOrEqual(165);
    expect(h).toBeLessThanOrEqual(200);
    expect(s).toBeGreaterThanOrEqual(0.25);
    expect(v).toBeGreaterThanOrEqual(50);
  });

  it("Emissive = flache wispTint-AN-Familie (Hue 171–173°, G voll — kein Produkt mit warmem Glow-RGB)", () => {
    expect(PROP_PILZ_EMISSIVE).toBe(0x59ffe6);
    const { h } = hsv(PROP_PILZ_EMISSIVE);
    expect(h).toBeGreaterThanOrEqual(170);
    expect(h).toBeLessThanOrEqual(173);
    expect((PROP_PILZ_EMISSIVE >> 8) & 255).toBe(255); // AN-Stufe: G voll (wispTint ON)
  });

  it("Intensität 0,9: Flächen-Hebel Richtung ZIELBILD-Glow, unter dem verworfenen 1,2 (Kleckseffekt-FAIL der requisiten-farben-Lane)", () => {
    expect(PROP_PILZ_EMISSIVE_INTENSITY).toBe(0.9);
    expect(PROP_PILZ_EMISSIVE_INTENSITY).toBeLessThan(1.2);
  });

  it("NUR Farbwerte/Intensität: Hut-Multiplikator und Call-Sites unverändert (keine Geometrie-/GLB-/Rezept-Änderung)", () => {
    expect(PROP_ZIEL_PILZ_HUT).toBe(0x62d6cc); // requisiten-farben-Lane-Stand unverändert
    expect(zielMaterialColor("pilz", true)).toBe(PROP_ZIEL_PILZ_HUT);
    expect(zielEmissive("pilz")).toBe(PROP_PILZ_EMISSIVE);
    expect(zielEmissive("stein")).toBe(0x000000);
    expect(zielEmissive("holz")).toBe(0x000000);
    expect(zielEmissiveIntensity("pilz")).toBe(PROP_PILZ_EMISSIVE_INTENSITY);
    expect(zielEmissiveIntensity("stein")).toBe(1);
  });
});
