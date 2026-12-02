/**
 * Lane m11-render3d-h5-warm-saum-treant, K1/K2:
 *  (1) Saum-Stärke ist ein KLASSEN-Parameter (Treant eigener Wert, Default
 *      exakt 1,0 = bytegleich für alle anderen Klassen).
 *  (2) Saum ist gerichtet: nur die Lichtseite trägt Saum, Schattenseite und
 *      Innenkanten sind frei. Bei Kappen/runden Bevel-Normalen richtet die
 *      Sprite-x-Lage gegen die Laterne (AD-Punkt 2, Treant).
 *
 * Vertrag aus der Vorlane (h5-rim, AD PASS 4,1/5): Warm-Farbe (#c8875a),
 * Steel-Farbe, Rim-Stärken und Lift-Helligkeit (Faktor 3,2) bleiben
 * unverändert — diese Lane ändert NUR Stärke je Klasse und Richtung.
 */
import { describe, expect, it } from "vitest";
import {
  BILLBOARD_CLASS_DARK_FACTOR,
  BILLBOARD_DARK_EDGE_STRENGTH,
  BILLBOARD_FRAG,
  BILLBOARD_NIGHT_RIM_STRENGTH,
  BILLBOARD_RIM_CLASS_GAIN,
  BILLBOARD_RIM_CLASS_GAIN_DEFAULT,
  BILLBOARD_RIM_STRENGTH,
  BILLBOARD_RIM_WARM_COLOR,
  billboardRimClassGain,
} from "../src/render3d/billboards";

describe("K1: Saum-Stärke je Klasse", () => {
  it("Default ist exakt 1,0 (Bytegleich-Vertrag)", () => {
    expect(BILLBOARD_RIM_CLASS_GAIN_DEFAULT).toBe(1);
    expect(billboardRimClassGain(null)).toBe(1);
    expect(billboardRimClassGain(undefined)).toBe(1);
    expect(billboardRimClassGain("crow")).toBe(1);
    expect(billboardRimClassGain("bogzombie")).toBe(1);
    expect(billboardRimClassGain("gibtsnicht")).toBe(1);
  });

  it("treant hat einen eigenen, verstaerkten Wert (>= +30 % Zielpfad)", () => {
    const g = billboardRimClassGain("treant");
    expect(g).toBeGreaterThanOrEqual(1.3);
    expect(BILLBOARD_RIM_CLASS_GAIN.treant).toBe(g);
  });

  it("kein Klassen-Gain dunkelt ab (alle >= 1)", () => {
    for (const v of Object.values(BILLBOARD_RIM_CLASS_GAIN)) expect(v).toBeGreaterThanOrEqual(1);
  });

  it("Gain multipliziert die Saum-Stärke linear", () => {
    // Shader: lfRimCol * 0.090 * lfRimGain * lfRimMask
    expect(BILLBOARD_FRAG).toContain(`lfRimCol * ${BILLBOARD_DARK_EDGE_STRENGTH.toFixed(3)}`);
    expect(BILLBOARD_FRAG).toContain("lfRimGain");
    expect(BILLBOARD_FRAG).toContain("uRimClassGain");
    // Für eine Kontrollklasse ist der Faktor exakt 1,0 → keine Änderung.
    expect(0.09 * billboardRimClassGain("crow")).toBe(0.09);
  });

  it("Warm-Farbe ist die AD-Nachbesserung (heller), Steel-Terme/Lift unangetastet", () => {
    // AD-Nachbesserung 1 dieser Lane: #c8875a ([0,586/0,247/0,101]) war bei 1:1
    // luma-schwächer als der Steel-Saum → [0,78/0,33/0,13] (+33 % Luma).
    expect(BILLBOARD_RIM_WARM_COLOR[0]).toBeCloseTo(0.78, 3);
    expect(BILLBOARD_RIM_WARM_COLOR[1]).toBeCloseTo(0.33, 3);
    expect(BILLBOARD_RIM_WARM_COLOR[2]).toBeCloseTo(0.13, 3);
    expect(BILLBOARD_CLASS_DARK_FACTOR).toBe(3.2);
    expect(BILLBOARD_RIM_STRENGTH).toBe(0.12);
    expect(BILLBOARD_NIGHT_RIM_STRENGTH).toBe(0.06);
  });
});
