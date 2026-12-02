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
  BILLBOARD_MOON_KEY_STRENGTH,
  BILLBOARD_NIGHT_RIM_STRENGTH,
  BILLBOARD_RIM_CLASS_GAIN,
  BILLBOARD_RIM_CLASS_GAIN_DEFAULT,
  BILLBOARD_RIM_STRENGTH,
  BILLBOARD_RIM_WARM_COLOR,
  billboardRimClassGain,
  billboardRimSideMask,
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

describe("K2: Richtermaske (nur Lichtseite, Kappen, alle Rim-Terme)", () => {
  it("Lichtseite liegt auf der Laternen-Seite (positional, Seitenkante)", () => {
    // Laterne rechts: rechte Sprite-Haelfte traegt Saum, linke nicht.
    expect(billboardRimSideMask(1, 0, 1, 0, 0.9)).toBeCloseTo(1, 6);
    expect(billboardRimSideMask(-1, 0, 1, 0, 0.1)).toBe(0);
    // gespiegeltes Facing (Normale zeigt nach innen): Position entscheidet.
    expect(billboardRimSideMask(-1, 0, 1, 0, 0.9)).toBeCloseTo(1, 6);
    expect(billboardRimSideMask(1, 0, 1, 0, 0.1)).toBe(0);
  });

  it("Kappen/waagerechte Kanten (|n.y| > 0,95) richten ueber die Sprite-x-Lage", () => {
    // Oberkante (ny=1), Laterne schraeg unten rechts (lightX>0, lightY<0):
    // die Bevel-Normale zeigt nach oben, die Position entscheidet.
    expect(billboardRimSideMask(0, 1, 1, -0.5, 0.95)).toBeCloseTo(1, 6);
    expect(billboardRimSideMask(0, 1, 1, -0.5, 0.05)).toBe(0);
    // Laterne links → gespiegelt.
    expect(billboardRimSideMask(0, 1, -1, -0.5, 0.05)).toBeCloseTo(1, 6);
    expect(billboardRimSideMask(0, 1, -1, -0.5, 0.95)).toBe(0);
  });

  it("Totband |lightX| ~ 0 faellt auf die Bevel-Normale zurueck", () => {
    // Laterne fast senkrecht unter der Kappe: die Sprite-x-Lage darf nicht
    // entscheiden (vorher lieferte spriteX=0.9 faelschlich Saum=1).
    expect(billboardRimSideMask(0, 1, 0, -0.5, 0.9)).toBe(0);
    expect(billboardRimSideMask(0, 1, 0.002, -0.5, 0.9)).toBe(0);
    // Seitliche Kante mit derselben senkrechten Laterne: Normale entscheidet.
    expect(billboardRimSideMask(0, -1, 0, -0.5, 0.9)).toBe(0);
  });

  it("Fussunterseite (n.y < -0,2) traegt keinen Saum", () => {
    expect(billboardRimSideMask(0, -1, 1, 0, 0.5)).toBe(0);
    expect(billboardRimSideMask(0, -0.5, 0, -1, 0.5)).toBe(0);
    // knapp darueber greift der Fuss-Fade nicht mehr (Maske > 0)
    expect(billboardRimSideMask(0, -0.05, 0, -1, 0.5)).toBeGreaterThan(0.3);
  });

  it("ohne Lichtrichtung kein neuer Schatten (Bestand)", () => {
    expect(billboardRimSideMask(-1, 0, 0, 0, 0.1)).toBe(1);
  });

  it("Laternen-Rim-Terme haengen an der Maske, der Mond-Key NICHT (Reviewer 1)", () => {
    expect(BILLBOARD_FRAG).toContain("lfRimMask");
    expect(BILLBOARD_FRAG).toContain("lfRimSideCap");
    // Basis-, Nachtkontur- und Koerper-Saum: gleiche gepinnte Zeile + Maske.
    expect(BILLBOARD_FRAG).toContain(`* ${BILLBOARD_RIM_STRENGTH} * lfRimMask;`);
    expect(BILLBOARD_FRAG).toContain(`* ${BILLBOARD_NIGHT_RIM_STRENGTH} * lfRimMask;`);
    expect(BILLBOARD_FRAG).toContain("* lfRimGain * lfRimMask;");
    // Mond-Key: ueber lfKeySide (uMoonDir) gerichtet, ohne Laternen-Maske.
    expect(BILLBOARD_FRAG).toContain("lfKeySide");
    expect(BILLBOARD_FRAG).toContain(
      `* ${BILLBOARD_MOON_KEY_STRENGTH.toFixed(2)};\n`,
    );
    expect(BILLBOARD_FRAG).not.toContain(
      `* ${BILLBOARD_MOON_KEY_STRENGTH.toFixed(2)} * lfRimMask;`,
    );
    // Fussunterseite + Totband stehen als Shader-Bausteine da.
    expect(BILLBOARD_FRAG).toContain("lfUpFade");
    expect(BILLBOARD_FRAG).toContain("lfCapBand");
    // Gespiegelte Facings (>= 4): Bevel-Normale x mitspiegeln, sonst Saum
    // auf der falschen Seite (K1-Befund facings 4-7).
    expect(BILLBOARD_FRAG).toContain("n.x *= lfMirror;");
  });
});
