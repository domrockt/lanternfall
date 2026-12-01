/**
 * Labe m11-render3d-helligkeit-nachbesser-h3-klassenlift, K2: Pins für den
 * klassenbedingten Lift (src/render3d/billboards.ts) und die daraus folgende
 * Klassentabelle. Die Albedo-Werte sind die GEMESSENEN Mittel aus
 * ~/games/.evidence/m11-helligkeit-h4-klassenlift/vorher/probe.json (Atlas-
 * Canvas, Alpha-Mittel, 8-bit-sRGB-Luma / 255) — der Test pinnt damit die
 * Datenlage, aus der die Schwelle abgeleitet wird (kein Magic-Wert je Typ).
 */
import { describe, expect, it } from "vitest";
import {
  BILLBOARD_CLASS_ALBEDO_MIN,
  BILLBOARD_CLASS_FACTOR_MAX,
  BILLBOARD_CLASS_LIFT_CEIL_LUMA,
  BILLBOARD_CLASS_LUMA_MAX,
  BILLBOARD_CLASS_THRESHOLD_SPAN,
  BILLBOARD_MOON_DARK_LIFT,
  BILLBOARD_FRAG,
  billboardClassAlbedoThreshold,
  billboardClassDeficitFactor,
  billboardClassLiftGate,
  billboardLiftCeil,
  billboardMoonClassLift,
  measureBlockAlbedoLuma,
} from "../src/render3d/billboards";

/** Gemessene Klassen-Albedo-Luma (sRGB 0..1), 30 echte Klassen, aufsteigend. */
const GEMESSEN: ReadonlyArray<readonly [string, number]> = [
  ["treant", 0.1235],
  ["horror", 0.1438],
  ["voidcaller", 0.1509],
  ["slime", 0.1891],
  ["wolf", 0.1974],
  ["bat", 0.2063],
  ["bomber", 0.2131],
  ["spider", 0.2172],
  ["knight", 0.2772],
  ["crow", 0.2798],
  ["reaper_bat", 0.2799],
  ["bog_rat", 0.2943],
  ["mudling", 0.2962],
  ["toad", 0.3008],
  ["witchling", 0.3722],
  ["cultist", 0.3771],
  ["lich", 0.4032],
  ["golem", 0.4322],
  ["imp", 0.4621],
  ["harpy", 0.4732],
  ["bogzombie", 0.4755],
  ["centipede", 0.5019],
  ["abom", 0.5153],
  ["gargoyle", 0.5267],
  ["ghoul", 0.5309],
  ["scarecrow", 0.5794],
  ["banshee", 0.7073],
  ["skeleton", 0.7503],
  ["wisp", 0.7706],
  ["wraith", 0.791],
];

const DUNKEL_ERWARTET = [
  "bat", "bog_rat", "bomber", "crow", "horror", "knight", "mudling",
  "reaper_bat", "slime", "spider", "toad", "treant", "voidcaller", "wolf",
];

describe("Klassentabelle / Albedo-Schwelle", () => {
  it("trennt die 14 dunklen Klassen von den 16 hellen (2-Means auf log)", () => {
    const thr = billboardClassAlbedoThreshold(GEMESSEN.map(([, v]) => v));
    // Messung: Centroids 0,218 / 0,526 -> geometrisches Mittel 0,3386.
    expect(thr).toBeGreaterThan(0.33);
    expect(thr).toBeLessThan(0.35);
    const dunkel = GEMESSEN.filter(([, v]) => v < thr).map(([c]) => c).sort();
    const hell = GEMESSEN.filter(([, v]) => v >= thr).map(([c]) => c).sort();
    expect(dunkel).toEqual(DUNKEL_ERWARTET);
    expect(dunkel).toHaveLength(14);
    expect(hell).toHaveLength(16);
    // Helle Klassen, die in h3 innerStd verloren, sind ausdruecklich hell.
    for (const c of ["skeleton", "wisp", "ghoul", "banshee", "scarecrow"]) {
      expect(hell).toContain(c);
    }
  });

  it("Grenze liegt echt zwischen dunkelster heller und hellster dunkler Klasse", () => {
    const thr = billboardClassAlbedoThreshold(GEMESSEN.map(([, v]) => v));
    const maxDunkel = Math.max(...GEMESSEN.filter(([, v]) => v < thr).map(([, v]) => v));
    const minHell = Math.min(...GEMESSEN.filter(([, v]) => v >= thr).map(([, v]) => v));
    expect(maxDunkel).toBeLessThan(thr);
    expect(minHell).toBeGreaterThan(thr);
    expect(thr / maxDunkel).toBeGreaterThan(1.1); // kein Grenzfall
  });

  it("ist deterministisch und reihenfolgeunabhaengig", () => {
    const a = billboardClassAlbedoThreshold(GEMESSEN.map(([, v]) => v));
    const b = billboardClassAlbedoThreshold([...GEMESSEN].reverse().map(([, v]) => v));
    const c = billboardClassAlbedoThreshold(GEMESSEN.map(([, v]) => v));
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it("meldet 'nicht trennbar' statt zu raten", () => {
    expect(billboardClassAlbedoThreshold([])).toBe(0);
    expect(billboardClassAlbedoThreshold([0.2, 0.3])).toBe(0);
    // Eng beieinander: Abstand der Cluster < BILLBOARD_CLASS_MIN_SPLIT.
    expect(billboardClassAlbedoThreshold([0.5, 0.52, 0.51, 0.53, 0.505])).toBe(0);
    expect(billboardClassAlbedoThreshold([0.2, Number.NaN, -1, 0.4, 0.3, 0.45, 0.5])).toBeGreaterThan(0);
  });
});

describe("Klassen-Gate", () => {
  const thr = billboardClassAlbedoThreshold(GEMESSEN.map(([, v]) => v));

  it("dunkle Klasse = 1, helle Klasse = 0, Uebergang monoton", () => {
    expect(billboardClassLiftGate(0.2, thr)).toBe(1);
    expect(billboardClassLiftGate(0.9, thr)).toBe(0);
    const g1 = billboardClassLiftGate(thr * 1.02, thr);
    const g2 = billboardClassLiftGate(thr * 1.08, thr);
    expect(g1).toBeGreaterThan(0);
    expect(g1).toBeLessThan(1);
    expect(g2).toBeLessThan(g1);
    expect(billboardClassLiftGate(thr * (1 + BILLBOARD_CLASS_THRESHOLD_SPAN), thr)).toBe(0);
  });

  it("ohne trennbare Verteilung kein Lift (alte Optik, G4-Schutz)", () => {
    expect(billboardClassLiftGate(0.1, 0)).toBe(0);
    expect(billboardClassLiftGate(0, thr)).toBe(0);
  });
});

describe("klassenbedingter Lift", () => {
  const thr = billboardClassAlbedoThreshold(GEMESSEN.map(([, v]) => v));

  it("helle Klassen exakt 1,0 auf jeder Toon-Stufe (innerStd-Erhalt)", () => {
    for (const hell of [0.39, 0.5, 0.74, 0.79]) {
      for (const light of [0.3, 0.3667, 0.5, 0.7, 1.0]) {
        expect(billboardMoonClassLift(hell, thr, light)).toBe(1);
      }
    }
  });

  it("dunkle Klassen: Defizit-Faktor auf ALLEN Toon-Stufen (h3-Luecke)", () => {
    for (const dunkel of [0.12, 0.2, 0.3]) {
      const f = billboardClassDeficitFactor(dunkel, thr);
      expect(f).toBeGreaterThanOrEqual(BILLBOARD_MOON_DARK_LIFT);
      for (const light of [0.3, 0.7, 1.0]) {
        expect(billboardMoonClassLift(dunkel, thr, light)).toBe(f);
      }
    }
  });

  it("Uebergangsklasse: Lift klingt mit dem Gate ab (helle Stufe schwaecher)", () => {
    const g = billboardClassLiftGate(thr * 1.05, thr);
    const darkStep = billboardMoonClassLift(thr * 1.05, thr, 0.3);
    const brightStep = billboardMoonClassLift(thr * 1.05, thr, 0.7);
    expect(g).toBeGreaterThan(0);
    expect(g).toBeLessThan(1);
    expect(darkStep).toBeGreaterThan(1);
    expect(brightStep).toBeGreaterThanOrEqual(1);
    expect(brightStep).toBeLessThan(darkStep);
  });

  it("ist deterministisch", () => {
    expect(billboardMoonClassLift(0.25, thr, 0.55)).toBe(billboardMoonClassLift(0.25, thr, 0.55));
  });
});

describe("Defizit-Faktor (K3-Fix)", () => {
  const thr = billboardClassAlbedoThreshold(GEMESSEN.map(([, v]) => v));

  it("je dunkler die Albedo, desto mehr Lift; Grenzen eingehalten", () => {
    const treant = billboardClassDeficitFactor(0.1235, thr);
    const horror = billboardClassDeficitFactor(0.1438, thr);
    const bogRat = billboardClassDeficitFactor(0.2943, thr);
    expect(treant).toBeGreaterThan(horror);
    expect(horror).toBeGreaterThan(bogRat);
    expect(bogRat).toBeGreaterThanOrEqual(BILLBOARD_MOON_DARK_LIFT);
    // Messwerte: treant 27,4 / horror 23,6 / bog_rat 11,5 (auf 0,1 gerundet).
    expect(treant).toBeCloseTo(27.4, 0);
    expect(horror).toBeCloseTo(23.6, 0);
    expect(bogRat).toBeCloseTo(11.5, 0);
    // Klemmung nach oben (Albedo unter ALBEDO_MIN) und unten.
    expect(billboardClassDeficitFactor(0.001, thr)).toBe(BILLBOARD_CLASS_FACTOR_MAX);
    expect(billboardClassDeficitFactor(thr, thr)).toBe(BILLBOARD_MOON_DARK_LIFT);
    expect(billboardClassDeficitFactor(0, thr)).toBe(1);
    expect(billboardClassDeficitFactor(0.2, 0)).toBe(1);
    expect(BILLBOARD_CLASS_ALBEDO_MIN).toBeGreaterThan(0);
  });

  it("das Defizit-Ziel bleibt unter dem G4-Deckel", () => {
    // Fast schwarze Klasse (treant): Faktor 27,4 landet bei ~0,10 linear < Deckel.
    const base = 0.00375; // dunkelste Toon-Stufe, linear
    const f = billboardClassDeficitFactor(0.1235, thr);
    expect(billboardLiftCeil(f, base)).toBe(f);
    expect(base * f).toBeLessThan(BILLBOARD_CLASS_LIFT_CEIL_LUMA);
  });

  it("DOF-Randband bekommt genau den Zusatz-Lift (nur dunkle Klassen)", () => {
    const f0 = billboardMoonClassLift(0.1235, thr, 0.7, 0);
    const f1 = billboardMoonClassLift(0.1235, thr, 0.7, 1);
    expect(f1).toBeGreaterThan(f0);
    expect(f1 / f0).toBeCloseTo(1 + 0.35, 1);
    // helle Klasse bleibt auch im Band exakt 1,0
    expect(billboardMoonClassLift(0.77, thr, 0.7, 1)).toBe(1);
  });
});

describe("G4-Deckel", () => {
  it("kein Pixel ueber 140/255 (linear)", () => {
    expect(BILLBOARD_CLASS_LIFT_CEIL_LUMA).toBeCloseTo(Math.pow(140 / 255, 2.2), 6);
    // Bei kleinem Basis-Luma greift der volle Faktor ...
    expect(billboardLiftCeil(8, 0.012)).toBe(8);
    // ... bei hellem Basis-Luma wird er so gekappt, dass Basis*Faktor <= Deckel.
    for (const base of [0.02, 0.05, 0.1, 0.2, 0.26, 0.5]) {
      const f = billboardLiftCeil(8, base);
      expect(f).toBeGreaterThanOrEqual(1);
      expect(Math.min(f, 8)).toBeLessThanOrEqual(8);
      if (base > BILLBOARD_CLASS_LIFT_CEIL_LUMA) expect(f).toBe(1);
      else expect(base * f).toBeLessThanOrEqual(BILLBOARD_CLASS_LIFT_CEIL_LUMA + 1e-9);
    }
    // Nie abdunkeln.
    expect(billboardLiftCeil(1, 0.9)).toBe(1);
    expect(billboardLiftCeil(0.5, 0.9)).toBe(0.5);
  });
});

describe("Albedo-Messung aus dem Atlas", () => {
  it("mittelt nur Alpha-Pixel der 4x4-Zellen (sRGB-Luma)", () => {
    const blocks = 1;
    const W = 4 * 96; // ATLAS_COLS * CELL
    const data = new Uint8Array(W * W * 4);
    // Genau 4 Pixel (eine Zelle pro Richtung) weiss, Rest transparent.
    const put = (x: number, y: number, r: number, g: number, b: number) => {
      const i = (y * W + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    };
    put(0, 0, 255, 255, 255);
    put(96, 0, 255, 255, 255);
    put(0, 96, 255, 255, 255);
    put(96, 96, 255, 255, 255);
    // (4) rot: Luma 0,2126
    const rot = measureBlockAlbedoLuma(data, W, blocks, 0);
    expect(rot).toBeCloseTo(1, 5);
    put(1, 1, 255, 0, 0);
    const gemischt = measureBlockAlbedoLuma(data, W, blocks, 0);
    expect(gemischt).toBeCloseTo((4 + 0.2126) / 5, 4);
    // leerer Atlas (nur transparente Pixel) -> 0
    expect(measureBlockAlbedoLuma(new Uint8Array(W * W * 4), W, blocks, 0)).toBe(0);
  });
});

describe("Shader-Vertrag", () => {
  it("nutzt die Klassen-Uniforms, nicht mehr den per-Pixel-Luma-Gate der h3", () => {
    expect(BILLBOARD_CLASS_LUMA_MAX).toBe(64);
    expect(BILLBOARD_FRAG).toContain("uClassLuma");
    expect(BILLBOARD_FRAG).toContain("uClassThresh");
    expect(BILLBOARD_FRAG).toContain("lfClassDark");
    expect(BILLBOARD_FRAG).toContain("lfDarkLift");
    // h3-Gate (lfBaseLuma 0,06..0,10) darf den Lift nicht mehr steuern.
    expect(BILLBOARD_FRAG).not.toContain("smoothstep(0.06, 0.10, lfBaseLuma)");
    // G4-Deckel und Defizit-Faktor sind im Shader verankert.
    expect(BILLBOARD_FRAG).toContain(Math.pow(140 / 255, 2.2).toFixed(4));
    expect(BILLBOARD_FRAG).toContain("lfClassFactor");
    expect(BILLBOARD_FRAG).toContain(String(BILLBOARD_CLASS_FACTOR_MAX.toFixed(1)));
  });
});
