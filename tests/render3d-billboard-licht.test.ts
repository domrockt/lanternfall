/**
 * Gepinnte Verträge der Lane m11-render3d-billboard-licht-zielbild (K3):
 * Billboard-Licht am Boden-Lichtkreis — Rim nur außerhalb des Laternen-
 * Radius, Schatten folgt der Billboard-Skalierung mit EINER Umrechnung,
 * Toon-Stufen-Zahl unverändert 3.
 */
import { describe, expect, it } from "vitest";
import {
  BILLBOARD_BEVEL_STRENGTH,
  BILLBOARD_FRAG,
  BILLBOARD_LANTERN_GAIN,
  BILLBOARD_LANTERN_RADIUS,
  BILLBOARD_RIM_EDGE_M,
  BILLBOARD_TOON_STEPS,
  bevelNormalRGBA,
  billboardLanternTerm,
  billboardRimFactor,
  contactShadowLift,
  contactShadowScale,
} from "../src/render3d/billboards";

describe("billboard-licht: Laternen-Term (Boden-Lichtkreis, boden-licht-Konstanten)", () => {
  it("pinnt Radius + Gain an den Terrain-Pool (boden-licht-Lane: 2.45 m / 1.75)", () => {
    expect(BILLBOARD_LANTERN_RADIUS).toBe(2.45);
    expect(BILLBOARD_LANTERN_GAIN).toBe(1.75);
  });

  it("ist 0 am und jenseits des Kreisrandes (nur innen warm)", () => {
    expect(billboardLanternTerm(BILLBOARD_LANTERN_RADIUS)).toBe(0);
    expect(billboardLanternTerm(BILLBOARD_LANTERN_RADIUS + 0.01)).toBe(0);
    expect(billboardLanternTerm(12)).toBe(0);
  });

  it("hat quadratischen Ease-out: Zentrum = Gain, halber Radius = Gain/4", () => {
    expect(billboardLanternTerm(0)).toBeCloseTo(BILLBOARD_LANTERN_GAIN, 10);
    expect(billboardLanternTerm(BILLBOARD_LANTERN_RADIUS / 2)).toBeCloseTo(BILLBOARD_LANTERN_GAIN / 4, 10);
  });

  it("ist monoton fallend im Kreis", () => {
    for (let d = 0.1; d < BILLBOARD_LANTERN_RADIUS; d += 0.1) {
      expect(billboardLanternTerm(d)).toBeLessThan(billboardLanternTerm(d - 0.1));
    }
  });
});

describe("billboard-licht: kühles Rand-Rim nur außerhalb des Laternen-Radius", () => {
  it("ist IM Kreis exakt 0 (Test-Pin Lane-Briefing)", () => {
    expect(billboardRimFactor(0)).toBe(0);
    expect(billboardRimFactor(1.0)).toBe(0);
    expect(billboardRimFactor(BILLBOARD_LANTERN_RADIUS)).toBe(0);
  });

  it("steigt am Kreisrand über BILLBOARD_RIM_EDGE_M sanft auf 1 und bleibt dort", () => {
    expect(billboardRimFactor(BILLBOARD_LANTERN_RADIUS + BILLBOARD_RIM_EDGE_M)).toBe(1);
    expect(billboardRimFactor(BILLBOARD_LANTERN_RADIUS + BILLBOARD_RIM_EDGE_M / 2)).toBeCloseTo(0.5, 10);
    expect(billboardRimFactor(30)).toBe(1);
  });

  it("pinnt die Rim-Basiswerte (dezent, kein Glow-Rahmen)", () => {
    // Rim-Stärke/Farbe sind const-Pins; Änderungen am Zielbild-Look müssen
    // bewusst sein (K4-Abnahme zeigt den Rand im Bild).
    expect(BILLBOARD_TOON_STEPS).toBe(3);
    // Shader: 3 Toon-Stufen hart gepinnt + Rim nur via rimF am Lichtrand.
    expect(BILLBOARD_FRAG).toContain("floor(light * 3.0 + 0.5) / 3.0");
    expect(BILLBOARD_FRAG).toContain(`smoothstep(${BILLBOARD_LANTERN_RADIUS}`);
    // Rim-Zusatz nutzt die kühle Farbe und bleibt klein (0.12). Seit der Lane
    // m11-render3d-h5-warm-saum-treant (K2) hängt der Term zusätzlich an der
    // Richtungsmaske lfRimMask; die Stärke 0,12 ist unverändert.
    expect(BILLBOARD_FRAG).toContain("* 0.12 * lfRimMask;");
    expect(BILLBOARD_FRAG).not.toContain("12.0"); // alter 12-m-Falloff weg
  });
});

describe("billboard-licht: Kontaktschatten folgt der Billboard-Skalierung (eine Umrechnung)", () => {
  it("Breite 1.1×h, Tiefe 0.55×h (Vertrag wie bisher)", () => {
    expect(contactShadowScale(1.1).sx).toBeCloseTo(1.21, 10);
    expect(contactShadowScale(1.1).sz).toBeCloseTo(0.605, 10);
  });

  it("Regression Doppel-Umrechnung: min-Screen-Faktor wirkt EXAKT einmal", () => {
    const h = 1.1;
    const f = 2.5; // z. B. BILLBOARD_MINSCREEN_MAX-Faktor aus der Fern-Skalierung
    // Der Schatten muss dem skalierten Billboard exakt folgen — weder
    // (h*f nochmal mit 1.1 multipliziert nachträglich) noch h unverändert.
    expect(contactShadowScale(h * f).sx).toBeCloseTo(contactShadowScale(h).sx * f, 10);
    expect(contactShadowScale(h * f).sz).toBeCloseTo(contactShadowScale(h).sz * f, 10);
  });

  it("hebt den Schatten über Konvexität (K1: Ellipse versank im Laternen-Hügel)", () => {
    expect(contactShadowLift(5, 5, 5, 5, 5)).toBeCloseTo(0.03, 10); // flach: Basis-Offset
    expect(contactShadowLift(5, 4.9, 4.95, 4.92, 4.9)).toBeCloseTo(0.13, 10); // Hügel: 0.1 Drop
    expect(contactShadowLift(5, 5.1, 5.1, 5.1, 5.1)).toBeCloseTo(0.03, 10); // konkav: kein Absenken
  });
});

describe("billboard-licht: Alpha-Bevel-Normale (keine enemy-atlas_normal vorhanden)", () => {
  it("Interior bleibt flache Front-Normale (128/128/255)", () => {
    expect(bevelNormalRGBA(0, 0)).toEqual([128, 128, 255, 255]);
  });

  it("Kippt an der Silhouette zur Außenseite (links R<128, oben G>128)", () => {
    const left = bevelNormalRGBA(1, 0); // Alpha wächst nach rechts (Kante links)
    expect(left[0]).toBeLessThan(128); // Normale kippt nach links (R unter 0.5)
    expect(left[1]).toBe(128);
    const top = bevelNormalRGBA(0, 1); // Alpha wächst nach unten (Kante oben)
    expect(top[1]).toBeGreaterThan(128); // Normale kippt nach oben
    expect(top[0]).toBe(128);
    const bottom = bevelNormalRGBA(0, -1);
    expect(bottom[1]).toBeLessThan(128);
  });

  it("bleibt in Byte-Bereich (starker Gradient satuiert, nie overflow)", () => {
    const s = BILLBOARD_BEVEL_STRENGTH;
    expect(bevelNormalRGBA(s, s)[0]).toBe(0);
    expect(bevelNormalRGBA(-s, -s)[1]).toBe(0);
    expect(bevelNormalRGBA(-s, s)[0]).toBe(255);
  });
});
