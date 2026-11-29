/**
 * tests/render3d-props-farben.test.ts — Lane m11-render3d-requisiten-farben-zielbild (K3).
 *
 * Pins auf die ZIELBILD-Farben der Requisiten (Dom 2026-11-29T09:45Z Punkt 4:
 * „Requisiten farbig und plastisch — Stein grau-beige, Holz braun, Leuchtpilze
 * leuchtend türkis (Effekt-Lichter/Emissive) — nicht entfärbt durch Nebel“):
 *
 *  - Zielbänder aus der ZIELBILD-Bildmessung (K1, scripts/m11-zielbild-farbband.mjs,
 *    Belege ~/games/.evidence/m11-render3d-requisiten-farben-zielbild/): Stein
 *    grau-beige (Regionen ~#323a3b, Lit-Flächen #7d7a72/#8a8f94), Holz warm-braun
 *    ~#483a33, Pilz türkis (Hut ~#2a9d88, Glanzlicht/Briefing #3fd0c9).
 *  - Emissive NUR für Leuchtpilze, additiv gedimmt (Korrektur 2, art-director
 *    FAIL: Intensität 1,2 flattete die Toon-Plastizität → flache Cyan-Silhouette).
 *  - Stein-Multiplikator kühler grau-beige (Korrektur 2: 0x9c968a las sich auf
 *    der bräunlichen GLB-Albedo als „Schokobraun“).
 *  - Props-Bindung als Regression-Pin: jeder Ziel-Typ-Key löst auf einen
 *    bekannten GLB-TypeId/-Rezeptnamen auf (Tippfehler würden als fehlgeschlagene
 *    GLB-Ladung enden — Probe-Pin failed: [], glbInstances 56, Beleg
 *    props-farben-nachher.json). GLB-/Rezept-Dateien bleiben unverändert.
 *
 * Nachweise (Shots, Messwerte): shots/abnahme/m11-props-farben-* +
 * ~/games/.evidence/m11-render3d-requisiten-farben-zielbild/.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  fallbackPropFor,
  nightTintedColor,
  PROP_NIGHT_TINT,
  PROP_PILZ_EMISSIVE,
  PROP_PILZ_EMISSIVE_INTENSITY,
  PROP_ZIEL_HOLZ,
  PROP_ZIEL_PILZ_HUT,
  PROP_ZIEL_STEIN,
  PROP_ZIEL_TYP,
  propZielTyp,
  zielEmissive,
  zielEmissiveIntensity,
  zielMaterialColor,
} from "../src/render3d/props";

beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
  });
});

const ch = (hex: number) => ({ r: (hex >> 16) & 0xff, g: (hex >> 8) & 0xff, b: hex & 0xff });

describe("ZIELBILD-Band-Pins (K1-Messung, finale Werte der Lane)", () => {
  it("Stein grau-beige: heller Kanalbereich, neutral-beige (keine starke Warm-/Kühltönung)", () => {
    expect(PROP_ZIEL_STEIN).toBe(0x8a948e); // Korrektur 2 (art-director: kühler gegen „Schokobraun“)
    const { r, g, b } = ch(PROP_ZIEL_STEIN);
    for (const c of [r, g, b]) {
      expect(c).toBeGreaterThanOrEqual(0x6a); // Band-Unterdeckel (Lane-Entscheid K1)
      expect(c).toBeLessThanOrEqual(0xa8);
    }
    // grau-beige: Kanäle nah beieinander, g darf leicht führen (ZIELBILD #323a3b)
    expect(Math.abs(r - b)).toBeLessThanOrEqual(0x14);
    expect(Math.abs(g - r)).toBeLessThanOrEqual(0x14);
  });

  it("Holz warm-braun: r > g > b mit deutlicher Wärme (~#483a33-Band, Multiplikator heller gegen Rampen-Schatten)", () => {
    expect(PROP_ZIEL_HOLZ).toBe(0xb08868); // Korrektur 1: 0x8a6f58 blieb fast schwarz
    const { r, g, b } = ch(PROP_ZIEL_HOLZ);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(r - b).toBeGreaterThanOrEqual(24); // warm, aber kein Rot-Überdreh
    expect(r).toBeGreaterThanOrEqual(0x90); // gegen Toon-Rampen-Schatten (Korrektur 1)
    expect(r).toBeLessThanOrEqual(0xc8);
  });

  it("Pilz-Hut türkis: g und b führen deutlich über r (Hut ~#2a9d88, Glanz #3fd0c9)", () => {
    expect(PROP_ZIEL_PILZ_HUT).toBe(0x62d6cc);
    const { r, g, b } = ch(PROP_ZIEL_PILZ_HUT);
    expect(g - r).toBeGreaterThanOrEqual(32);
    expect(b - r).toBeGreaterThanOrEqual(24);
    expect(Math.abs(g - b)).toBeLessThanOrEqual(24); // türkis, nicht grün/blau verkippt
  });

  it("Emissive Leuchtpilz: exakt wispTint-AN-Familie (0x59ffe6, Hue 171° — tuerkis-korridor K1), additiv gedimmt (Plastizität bleibt — art-director Muss-Fix)", () => {
    expect(PROP_PILZ_EMISSIVE).toBe(0x59ffe6); // tuerkis-korridor K1: war 0x3fd0c9 (Briefing, Hue 177°)
    expect(PROP_PILZ_EMISSIVE_INTENSITY).toBe(0.9); // tuerkis-korridor K1: war 0.5; 1,2 flattete die Toon-Stufen (FAIL, Korrektur 2) — 0,9 bleibt darunter
    expect(PROP_PILZ_EMISSIVE_INTENSITY).toBeGreaterThan(0);
  });
});

describe("zielMaterialColor / zielEmissive (Call-Site-Verhalten)", () => {
  it("GLB mit Textur: Zielton als direkter Multiplikator (heller als der alte Nacht-Tint)", () => {
    expect(zielMaterialColor("stein", true)).toBe(PROP_ZIEL_STEIN);
    expect(zielMaterialColor("holz", true)).toBe(PROP_ZIEL_HOLZ);
    expect(zielMaterialColor("pilz", true)).toBe(PROP_ZIEL_PILZ_HUT);
    // Nacht-Grundtönung bleibt auf Fallback-Weg (ohne Textur) erhalten:
    expect(zielMaterialColor("stein", false)).toBe(nightTintedColor(PROP_ZIEL_STEIN).getHex());
  });

  it("ohne Ziel-Typ: unverändertes Nacht-Tint-Verhalten der nacht-tint-Lane (Regression)", () => {
    expect(zielMaterialColor(null, true)).toBe(PROP_NIGHT_TINT);
    expect(zielMaterialColor(null, false)).toBe(nightTintedColor(0xb0b0b0).getHex());
  });

  it("Emissive nur für Leuchtpilze (Stein/Holz/ohne Typ bleiben unbeleuchtet)", () => {
    expect(zielEmissive("pilz")).toBe(PROP_PILZ_EMISSIVE);
    expect(zielEmissive("stein")).toBe(0x000000);
    expect(zielEmissive("holz")).toBe(0x000000);
    expect(zielEmissive(null)).toBe(0x000000);
    expect(zielEmissiveIntensity("pilz")).toBe(PROP_PILZ_EMISSIVE_INTENSITY);
    expect(zielEmissiveIntensity("stein")).toBe(1);
    expect(zielEmissiveIntensity(null)).toBe(1);
  });
});

describe("Typ-Zuordnung PROP_ZIEL_TYP / propZielTyp", () => {
  it("deckt Worldgen-TypeIds UND GLB-Rezeptnamen ab (Probe misst über Rezeptnamen)", () => {
    // Stein: TypeId + Rezept
    expect(propZielTyp("moor_stone")).toBe("stein");
    expect(propZielTyp("moor-mooskiesel")).toBe("stein");
    expect(propZielTyp("ruin_grave")).toBe("stein");
    expect(propZielTyp("ruin_wall")).toBe("stein");
    expect(propZielTyp("ruin_column")).toBe("stein");
    expect(propZielTyp("ruinen-kapellenwand")).toBe("stein");
    expect(propZielTyp("ruinen-bogen-gestuerzt")).toBe("stein");
    // Holz
    expect(propZielTyp("moor-baum-totholz")).toBe("holz");
    expect(propZielTyp("moor-laternenpfahl")).toBe("holz");
    // Pilz
    expect(propZielTyp("moor_mushroom")).toBe("pilz");
    expect(propZielTyp("moor-leuchtpilz")).toBe("pilz");
    // bewusst OHNE Ziel-Typ (Verhalten unverändert): Busch/Grün, Zaun (emberOrange, Lane zaun-fallback)
    expect(propZielTyp("moor_bush")).toBeNull();
    expect(propZielTyp("ruin_fence")).toBeNull();
    expect(propZielTyp("moor-mooskissen")).toBeNull();
    expect(propZielTyp("unbekannt")).toBeNull();
  });

  it("Fallback-Props tragen die Ziel-Farben (Stein/Emissive-Pilz), Zaun bleibt unangetastet", () => {
    expect(fallbackPropFor("moor_stone")?.color).toBe(PROP_ZIEL_STEIN);
    expect(fallbackPropFor("ruin_wall")?.color).toBe(PROP_ZIEL_STEIN);
    const pilz = fallbackPropFor("moor_mushroom");
    expect(pilz?.color).toBe(PROP_ZIEL_PILZ_HUT);
    expect(pilz?.emissive).toBe(PROP_PILZ_EMISSIVE);
    // Regression: ruin_fence ohne Ziel-Typ → alte Palette (PAL[17] emberOrange)
    expect(fallbackPropFor("ruin_fence")?.color).toBe(0xa84a21);
  });

  it("Props-Bindungs-Regression: jeder Ziel-Typ-Key ist eine bekannte GLB-Bindung (keine toten Keys)", async () => {
    const { PROP_GLB_BINDINGS, PROP_GLB_EXTRAS } = await import("../src/render3d/propsGltf");
    const typeIds = new Set(Object.keys(PROP_GLB_BINDINGS));
    const recipes = new Set(Object.values(PROP_GLB_BINDINGS).map((b) => b.recipe));
    for (const e of PROP_GLB_EXTRAS) recipes.add(e.name); // Ring-Extras (Baum, Laternenpfahl, Obelisk, Torbogen)
    for (const [key, typ] of Object.entries(PROP_ZIEL_TYP)) {
      expect(typ, `Typ für ${key}`).toMatch(/^(stein|holz|pilz)$/);
      if (key.includes("-")) {
        // Rezeptname (Extras/Probe): muss in den gebundenen GLB-Rezepten existieren
        expect(recipes.has(key), `Rezept ${key} ist nicht gebunden → würde als failed:GLB enden`).toBe(true);
      } else {
        // Worldgen-TypeId: muss eine GLB-Bindung haben (oder dokumentierter Fallback)
        expect(typeIds.has(key) || key === "moor_bush" || key === "ruin_fence", `TypeId ${key} unbekannt`).toBe(true);
      }
    }
  });
});
