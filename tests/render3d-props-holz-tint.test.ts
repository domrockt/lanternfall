/**
 * tests/render3d-props-holz-tint.test.ts — Lane m11-render3d-props-holz-tint.
 *
 * Pins des AD-Folgebedarfs der kleindeko-Lane (Grafik-Todo 1.16, AD-Hinweis 1
 * in docs/lanes/m11-render3d-kleindeko-bind.md K4): die Kleindeko-Extras
 * moor-totholzast/moor-wurzel bekommen PROP_ZIEL_TYP-Einträge "holz" — vorher
 * typ=null → kühler NIGHT-TINT (0x7e8899), nachher warmer Holz-Multiplikator
 * PROP_ZIEL_HOLZ (0xb08868). Bestands-Typen bleiben BITGLEICH (gleiche Werte,
 * keine neuen Ziel-Farben — Rampe/SSOT, kein Freihand-Wert).
 *
 * Belege: ~/games/.evidence/m11-render3d-props-holz-tint/ (Probe vorher/nachher,
 * woodMean totholzast vorher #91846a), Lane-Doku docs/lanes/
 * m11-render3d-props-holz-tint.md.
 */
import { describe, expect, it } from "vitest";
import {
  PROP_NIGHT_TINT,
  PROP_ZIEL_HOLZ,
  PROP_ZIEL_PILZ_HUT,
  PROP_ZIEL_STEIN,
  PROP_ZIEL_TYP,
  nightTintedColor,
  propZielTyp,
  zielEmissive,
  zielEmissiveIntensity,
  zielMaterialColor,
  type PropZielTyp,
} from "../src/render3d/props";
import { propBakeColorLinear } from "../src/render3d/propsGltf";

/** Die 2 Kleindeko-Extras (Grafik-Todo 1.16) — Rezeptname als Key. */
const EXTRAS = ["moor-totholzast", "moor-wurzel"] as const;

/** Bestands-Einträge vor der Lane (Snapshot aus kleindeko-bind-Fassung). */
const BESTAND_VORHER: ReadonlyArray<readonly [string, PropZielTyp]> = [
  ["moor_stone", "stein"],
  ["moor-mooskiesel", "stein"],
  ["ruin_grave", "stein"],
  ["ruin_wall", "stein"],
  ["ruin_column", "stein"],
  ["ruin_chapel_wall", "stein"],
  ["ruin_statue", "stein"],
  ["ruin_well", "stein"],
  ["ruin_stairs", "stein"],
  ["ruin_fallen_arch", "stein"],
  ["ruinen-grab", "stein"],
  ["ruinen-mauer-fragment", "stein"],
  ["ruinen-saeule-geborsten", "stein"],
  ["ruinen-kapellenwand", "stein"],
  ["ruinen-statue", "stein"],
  ["ruinen-brunnen", "stein"],
  ["ruinen-treppe", "stein"],
  ["ruinen-bogen-gestuerzt", "stein"],
  ["ruinen-obelisk", "stein"],
  ["ruinen-torbogen", "stein"],
  ["moor-baum-totholz", "holz"],
  ["moor-laternenpfahl", "holz"],
  ["moor_mushroom", "pilz"],
  ["moor-leuchtpilz", "pilz"],
];

describe("Kleindeko-Extras: PROP_ZIEL_TYP-Eintrag holz (AD-Folgebedarf 1.16)", () => {
  it("moor-totholzast + moor-wurzel sind mit 'holz' eingetragen (Rezeptname als Key)", () => {
    for (const e of EXTRAS) {
      expect(propZielTyp(e)).toBe("holz");
      expect(PROP_ZIEL_TYP[e]).toBe("holz");
    }
  });

  it("moor-knochen bleibt DRAUSSEN (kein AD-PASS-Fassung, kleindeko-bind K1-Entscheidung)", () => {
    expect(propZielTyp("moor-knochen")).toBeNull();
  });

  it("Extras wechseln den Vertex-Multiplikator: NIGHT-TINT (kühl) → PROP_ZIEL_HOLZ (warm)", () => {
    for (const e of EXTRAS) {
      const typ = propZielTyp(e);
      // GLB-Extras tragen Textur (map) → Multiplikator direkt PROP_ZIEL_HOLZ.
      expect(zielMaterialColor(typ, true)).toBe(PROP_ZIEL_HOLZ);
      // Vorher-Verhalten (typ=null) wäre der kühle Nacht-Tint — Referenz-Pin.
      expect(zielMaterialColor(null, true)).toBe(PROP_NIGHT_TINT);
      // Gebackene Vertex-Color (propBakeColorLinear) folgt demselben Wert.
      const lin = propBakeColorLinear(typ, true);
      const ref = propBakeColorLinear(null, true);
      // rot-Anteil steigt, blau-Anteil sinkt (wärmer) — Holz-Signal, nicht grau.
      expect(lin.r).toBeGreaterThan(ref.r);
      expect(lin.b).toBeLessThan(ref.b);
    }
  });

  it("Emissive bleibt aus (Extras leuchten NICHT — nur Leuchtpilze)", () => {
    for (const e of EXTRAS) {
      expect(zielEmissive(propZielTyp(e))).toBe(0x000000);
      expect(zielEmissiveIntensity(propZielTyp(e))).toBe(1);
    }
  });
});

describe("Bestands-Typen bitgleich (Erhalt-Pflicht)", () => {
  it("alle Bestands-Einträge unverändert (Typ + Wert)", () => {
    for (const [key, typ] of BESTAND_VORHER) {
      expect(PROP_ZIEL_TYP[key]).toBe(typ);
      expect(propZielTyp(key)).toBe(typ);
    }
  });

  it("Ziel-Farben-SSOT unverändert (RAMPE, kein Freihand-Wert)", () => {
    expect(PROP_ZIEL_HOLZ).toBe(0xb08868);
    expect(PROP_ZIEL_STEIN).toBe(0x8a948e);
    expect(PROP_ZIEL_PILZ_HUT).toBe(0x62d6cc);
    expect(PROP_NIGHT_TINT).toBe(0x7e8899);
    expect(zielMaterialColor("holz", true)).toBe(PROP_ZIEL_HOLZ);
    expect(zielMaterialColor("stein", true)).toBe(PROP_ZIEL_STEIN);
    expect(zielMaterialColor("pilz", true)).toBe(PROP_ZIEL_PILZ_HUT);
  });
});
