// Vertrag der Lane m11-render3d-horror-nacht-kontrast (K3):
// Klassenspezifischer Nacht-Kontrast fuer horror im Billboard-Shader.
//
// Gepinnt wird die SSOT-Tabelle BILLBOARD_NIGHT_CLASS_LIFT und ihr reiner
// Shader-Spiegel:
//  - NUR horror weicht von 1,0 ab (jede andere Klasse ist bytegleich, weil
//    Multiplikation mit exakt 1,0 den Pixel nicht ändert).
//  - Default/Lookup für unbekannte Klassen/Ids ist 1,0.
//  - Das Luma-Knie liftet den dunklen Koerper voll und laesst helle Akzente
//    (Augen) unangetastet — kleine luma = mehr Lift, grosse luma = 1.
//  - Fuer lift = 1 ist der Faktor fuer JEDE luma exakt 1 (Bytegleich-Vertrag).
import { describe, expect, it } from "vitest";
import {
  BILLBOARD_CLASS_LIFT_CEIL_LUMA,
  BILLBOARD_FRAG,
  BILLBOARD_NIGHT_CLASS_KNEE_HI,
  BILLBOARD_NIGHT_CLASS_KNEE_LO,
  BILLBOARD_NIGHT_CLASS_LIFT,
  BILLBOARD_NIGHT_CLASS_LIFT_DEFAULT,
  billboardNightClassBodyLift,
  billboardNightClassLift,
} from "../src/render3d/billboards";

describe("BILLBOARD_NIGHT_CLASS_LIFT (SSOT)", () => {
  it("pinnt horror als einzigen Tabelleneintrag mit Lift > 1", () => {
    const keys = Object.keys(BILLBOARD_NIGHT_CLASS_LIFT);
    expect(keys).toEqual(["horror"]);
    const v = BILLBOARD_NIGHT_CLASS_LIFT.horror;
    expect(v).toBeGreaterThan(1);
    // Kein Neon: +1 Wertstufe, nicht +2. Obergrenze aus dem Sweep (Lane-Doku).
    expect(v).toBeLessThanOrEqual(2.6);
  });

  it("Default ist 1,0 und bleibt 1,0 (Bytegleich-Vertrag)", () => {
    expect(BILLBOARD_NIGHT_CLASS_LIFT_DEFAULT).toBe(1);
  });

  it("Lookup: unbekannte Klasse / leerer Key / 0 => 1,0; horror => Tabellenwert", () => {
    expect(billboardNightClassLift("horror")).toBe(BILLBOARD_NIGHT_CLASS_LIFT.horror);
    for (const id of ["wolf", "skeleton", "toad", "bog_rat", "", null, undefined, "HORROR"]) {
      expect(billboardNightClassLift(id as string | null | undefined)).toBe(1);
    }
  });

  it("Knie-Grenzen sind geordnet und im dunklen Band", () => {
    expect(BILLBOARD_NIGHT_CLASS_KNEE_LO).toBeGreaterThan(0);
    expect(BILLBOARD_NIGHT_CLASS_KNEE_HI).toBeGreaterThan(BILLBOARD_NIGHT_CLASS_KNEE_LO);
    expect(BILLBOARD_NIGHT_CLASS_KNEE_HI).toBeLessThan(0.5);
  });
});

describe("billboardNightClassBodyLift (Shader-Spiegel)", () => {
  const lift = BILLBOARD_NIGHT_CLASS_LIFT.horror;

  it("lift = 1 => exakt 1 fuer jede luma (andere Klassen bytegleich)", () => {
    for (const l of [0, 0.001, 0.01, 0.05, 0.06, 0.1, 0.14, 0.4, 1]) {
      expect(billboardNightClassBodyLift(l, 1)).toBe(1);
    }
  });

  it("dunkler Koerper bekommt den vollen Lift, helle Akzente gar keinen", () => {
    expect(billboardNightClassBodyLift(0.001, lift)).toBe(lift);
    expect(billboardNightClassBodyLift(0, lift)).toBe(lift);
    expect(billboardNightClassBodyLift(BILLBOARD_NIGHT_CLASS_KNEE_LO, lift)).toBe(lift);
    expect(billboardNightClassBodyLift(BILLBOARD_NIGHT_CLASS_KNEE_HI, lift)).toBe(1);
    expect(billboardNightClassBodyLift(0.4, lift)).toBe(1);
    expect(billboardNightClassBodyLift(1, lift)).toBe(1);
  });

  it("ist monoton fallend in der luma (kein Ueberschwingen/Neon)", () => {
    let prev = Infinity;
    for (let l = 0; l <= 1; l += 0.01) {
      const v = billboardNightClassBodyLift(l, lift);
      expect(v).toBeLessThanOrEqual(prev + 1e-12);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(lift);
      prev = v;
    }
  });

  it("ist robust gegen Unsinn (NaN luma, lift <= 1)", () => {
    expect(billboardNightClassBodyLift(Number.NaN, lift)).toBe(1);
    expect(billboardNightClassBodyLift(0.001, 0.5)).toBe(1);
    expect(billboardNightClassBodyLift(0.001, Number.NaN)).toBe(1);
  });

  // G4: kein Pixel ueber die Decke 140/255 linear — derselbe Deckel wie beim
  // Klassen-Darklift. Im Messbild ist der Lift ein No-op (bodyMax 116/255),
  // der Guard greift nur bei sehr dunklem Koerper + hellem Licht.
  it("G4-Deckel: hebelt nie ueber BILLBOARD_CLASS_LIFT_CEIL_LUMA", () => {
    const ceil = BILLBOARD_CLASS_LIFT_CEIL_LUMA;
    for (const base of [0.001, 0.01, 0.03, 0.06, 0.1]) {
      const f = billboardNightClassBodyLift(base, lift, ceil);
      expect(base * f).toBeLessThanOrEqual(ceil + 1e-12);
      expect(f).toBeGreaterThanOrEqual(1);
    }
    // Kleiner Restkopfraum => Deckel wirkt (nicht mehr der volle Tabellenwert).
    expect(billboardNightClassBodyLift(0.02, lift, 0.03)).toBeCloseTo(1.5, 6);
    // Ohne Decke (Default) bleibt der Tabellenwert unveraendert.
    expect(billboardNightClassBodyLift(0.001, lift)).toBe(lift);
    // Deckel hebt nie an (Faktor 1 bleibt 1) und akzeptiert Unendlich/0.
    expect(billboardNightClassBodyLift(0.001, 1, ceil)).toBe(1);
    expect(billboardNightClassBodyLift(0.001, lift, 0)).toBe(lift);
  });
});

describe("Shader-Vertrag (der Shader ist das Produkt, nicht die Spiegel-Funktion)", () => {
  it("nutzt die Klassen-Tabelle als Uniform und klemmt sie auf >= 1", () => {
    expect(BILLBOARD_FRAG).toContain("uNightClassLift");
    expect(BILLBOARD_FRAG).toContain("lfNightLift = max(1.0, uNightClassLift[");
    // Knie-Grenzen kommen aus der SSOT, nicht handgetippt.
    expect(BILLBOARD_FRAG).toContain(
      `smoothstep(${BILLBOARD_NIGHT_CLASS_KNEE_LO.toFixed(2)}, ${BILLBOARD_NIGHT_CLASS_KNEE_HI.toFixed(2)}, lfBaseLuma)`,
    );
  });

  it("haelt den G4-Deckel auch fuer den Nacht-Lift (col ist schon mit lfDarkLift skaliert)", () => {
    expect(BILLBOARD_FRAG).toContain("lfNightHead = " + BILLBOARD_CLASS_LIFT_CEIL_LUMA.toFixed(4));
    expect(BILLBOARD_FRAG).toContain("lfBaseLuma * lfDarkLift");
    expect(BILLBOARD_FRAG).toContain("lfNightLift = min(lfNightLift, max(1.0, lfNightHead));");
  });
});
