/**
 * tests/render3d-pilz-glow-quelle.test.ts — Lane m11-render3d-pilz-glow-quelle (K3).
 *
 * Pins zur Karte #24528 (AD-FAIL „Emissive-Quelle im Glow nicht ablesbar"):
 * 1. SSOT-Erhalt: props.ts Emissive-Konstanten unangetastet (0x59ffe6 / 0.9).
 * 2. Quell-Erhalt-Gate (post.ts K2): rein, bandbegrenzt — hell gesättigtes
 *    Pilz-SSOT-Türkis wird aus Exposure-Gate + warmem Split herausgenommen,
 *    Grau/Near-White/dim Glows/frost-Hues bleiben bitgleich (gate 0).
 * 3. sightHideHero-Default bitgleich (main.ts, Sight-Lane 27429d9e): ohne Opt-in
 *    ist der Held in JEDER Kamera sichtbar; Opt-in wirkt nur an der closeup.
 * 4. GLSL-Verdrahtung: das Gate hängt an BEIDEN Desaturierungstermen
 *    (Exposure-Multiplikator + stWarmK) — sonst wirkt der Erhalt nur einseitig.
 */
import { describe, expect, it } from "vitest";
// @ts-expect-error – Vite-Raw-Import (nur String, post.ts wird nicht ausgefuehrt)
import postSrc from "../src/render3d/post.ts?raw";

import {
  PROP_PILZ_EMISSIVE,
  PROP_PILZ_EMISSIVE_INTENSITY,
} from "../src/render3d/props";
import {
  PILZ_SOURCE_CHROMA_MIN,
  PILZ_SOURCE_HUE,
  PILZ_SOURCE_LUMA_LO,
  hueOfRGB,
  pilzSourceGate,
} from "../src/render3d/post";
import {
  sightHeroVisibleForCamera,
  sightHideHeroEnabled,
} from "../src/render3d/main";

describe("pilz-glow-quelle: SSOT-Erhalt (props.ts unberührt, Erhalt-Pflicht)", () => {
  it("PROP_PILZ_EMISSIVE bleibt 0x59ffe6 (SSOT, uPilzLights-Kontrakt)", () => {
    expect(PROP_PILZ_EMISSIVE).toBe(0x59ffe6);
  });
  it("PROP_PILZ_EMISSIVE_INTENSITY bleibt 0.9 (Erhalt-Pflicht Karte #24528)", () => {
    expect(PROP_PILZ_EMISSIVE_INTENSITY).toBe(0.9);
  });
  it("Emissive liegt in der gepinnten türkis-Familie (Hue 165–200°)", () => {
    const hue = hueOfRGB(
      ((PROP_PILZ_EMISSIVE >> 16) & 0xff) / 255,
      ((PROP_PILZ_EMISSIVE >> 8) & 0xff) / 255,
      (PROP_PILZ_EMISSIVE & 0xff) / 255,
    );
    expect(hue).toBeGreaterThanOrEqual(165);
    expect(hue).toBeLessThanOrEqual(200);
  });
});

describe("pilz-glow-quelle: pilzSourceGate (post.ts K2, Quell-Erhalt)", () => {
  // Encode-Ziel der SSOT-Emissive nach sRGB-Encode (K1-Befund): ≈ (0.31, 0.95, 0.855)
  const QUELLE = [0.31, 0.95, 0.855] as const;
  it("hell gesättigtes SSOT-Türkis → Gate ≈ 1 (Quelle bleibt hell/gesättigt)", () => {
    expect(pilzSourceGate(...QUELLE)).toBeGreaterThan(0.95);
  });
  it("entsättigte Quelle nach Kette (0.45, 0.63, 0.59) → ≈0 (unter Nachweis-Schwelle)", () => {
    // Der K1-Speck (Final-Farbe) liegt nahe dem Chroma-Bandunterrand: das Gate
    // wirkt auf dem Grade-Ausgang (Quelle dort noch hell/gesättigt); der Speck
    // selbst bekommt nur den Restanteil — Erwartung: praktisch 0.
    const g = pilzSourceGate(0.45, 0.63, 0.59);
    expect(g).toBeLessThan(0.05);
  });
  it("graue Pixel → 0 (Erhalt glow-tonung: Grau bleibt exakt grau)", () => {
    expect(pilzSourceGate(0.5, 0.5, 0.5)).toBe(0);
  });
  it("near-white Laternen-Kern → 0 (kein Washout-Pfad, M3)", () => {
    expect(pilzSourceGate(0.92, 0.9, 0.88)).toBe(0);
  });
  it("warmer Laternen-Pool → 0 (Hue außerhalb des türkis-Bands)", () => {
    // sRGB ~ (0.85, 0.6, 0.3) → Hue ~ 35°
    expect(pilzSourceGate(0.85, 0.6, 0.3)).toBe(0);
  });
  it("frost/Kuehl-Hue (≥ 200°, blau-cyan) → 0 (Kuehl-Korridor unberührt)", () => {
    // sRGB ~ (0.35, 0.75, 0.95) → Hue ~ 200°+ (Mond-Cyan-Richtung)
    const hue = hueOfRGB(0.35, 0.75, 0.95);
    expect(hue).toBeGreaterThan(PILZ_SOURCE_HUE.peakHi);
    expect(pilzSourceGate(0.35, 0.75, 0.95)).toBe(0);
  });
  it("dim türkiser Glow (Luma < 0.55) → 0 (Glow wird nicht aufgehellt, M2/M3)", () => {
    // sRGB ~ (0.2, 0.45, 0.42): türkis, Chroma 0.25, Luma 0.39
    expect(PILZ_SOURCE_LUMA_LO).toBe(0.55);
    expect(pilzSourceGate(0.2, 0.45, 0.42)).toBe(0);
  });
  it("Band-Kanten bytegleich: Hue 164°/200° exakt → Gate 0 (Erhalt an der Naht)", () => {
    // Hue 164° (g-max-Zweig): (b-r)/c = 44/60 → b = 44/60, c = 1, r = 0, g = 1
    expect(pilzSourceGate(0, 1, 44 / 60)).toBe(0);
    // Hue 200° (b-max-Zweig): (r-g)/d = -2/3 → r=0.25, g=0.75, b=1
    expect(hueOfRGB(0.25, 0.75, 1)).toBeCloseTo(200, 1);
    expect(pilzSourceGate(0.25, 0.75, 1)).toBe(0);
  });
  it("Band-Kanten bytegleich: Chroma 0.15 exakt und Luma 0.55 exakt → Gate 0", () => {
    // türkis-Farbe mit Chroma exakt 0.15, Hue 170°, Luma 0.60 ≥ 0.55:
    // r = 0.4977, g = r+0.15, b = r+0.125 → luma = r + 0.1023 = 0.6
    expect(pilzSourceGate(0.4977, 0.6477, 0.6227)).toBeLessThan(1e-6);
    // gleiche Familie mit Luma exakt 0.55: r = 0.4477
    expect(pilzSourceGate(0.4477, 0.5977, 0.5727)).toBe(0);
  });
  it("Band-Konstanten sind die aus der Lane-Doku fixierten (164–200°, Chroma 0.15)", () => {
    expect(PILZ_SOURCE_HUE).toEqual({ lo: 164, peakLo: 172, peakHi: 192, hi: 200 });
    expect(PILZ_SOURCE_CHROMA_MIN).toBe(0.15);
  });
  it("hueOfRGB spiegelt die Probe-Definition (türkis-Familie 165–200°)", () => {
    expect(hueOfRGB(0, 1, 0.9)).toBeGreaterThan(160);
    expect(hueOfRGB(1, 1, 1)).toBe(0); // grau → 0
    expect(hueOfRGB(1, 0.5, 0)).toBe(30); // warm-orange
  });
});

describe("pilz-glow-quelle: sightHideHero-Default bitgleich (main.ts unberührt)", () => {
  it("Default (kein Param, keine Option): Held in jeder Kamera sichtbar", () => {
    expect(sightHideHeroEnabled(null, undefined)).toBe(false);
    expect(sightHeroVisibleForCamera("closeup", false)).toBe(true);
    expect(sightHeroVisibleForCamera("game", false)).toBe(true);
  });
  it("Opt-in (?sightHideHero=1) wirkt NUR an der Sight-Kamera (closeup)", () => {
    expect(sightHideHeroEnabled("1", undefined)).toBe(true);
    expect(sightHeroVisibleForCamera("closeup", true)).toBe(false);
    expect(sightHeroVisibleForCamera("game", true)).toBe(true);
  });
});

describe("pilz-glow-quelle: GLSL-Verdrahtung (Gate an beiden Desaturierungstermen)", () => {
  const src = postSrc;
  it("Exposure-Multiplikator trägt das Gate (expGate * (1.0 - lfPzGate))", () => {
    expect(src).toMatch(/expGate \* \(1\.0 - lfPzGate\)/);
  });
  it("warmes Split-Toning trägt das Gate (stWarmK * (1.0 - lfPzGate))", () => {
    expect(src).toMatch(/stWarmK = smoothstep\(0\.50, 0\.78, stLuma\) \* uSplit\.y \* \(1\.0 - lfPzGate\)/);
  });
  it("Gate ist Hue-bandbegrenzt im Shader (gepinnte türkis-Familie, Template-Interpolation)", () => {
    expect(src).toMatch(/smoothstep\(\$\{PILZ_SOURCE_HUE\.lo\.toFixed\(1\)\}, \$\{PILZ_SOURCE_HUE\.peakLo\.toFixed\(1\)\}, lfPzHue\)/);
    expect(src).toMatch(/smoothstep\(\$\{PILZ_SOURCE_HUE\.peakHi\.toFixed\(1\)\}, \$\{PILZ_SOURCE_HUE\.hi\.toFixed\(1\)\}, lfPzHue\)/);
  });
  it("props.ts wird im Post-Gate NICHT referenziert (Erhalt: keine Kopplung)", () => {
    expect(src.includes("PROP_PILZ")).toBe(false);
  });
});
