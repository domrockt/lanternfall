/**
 * Lane m11-render3d-helligkeit-nachbesser-h3-klassenlift, K2: Pins für den
 * klassenbedingten Lift (src/render3d/billboards.ts) und die daraus folgende
 * Klassentabelle. Die Albedo-Werte sind die GEMESSENEN Mittel aus
 * ~/games/.evidence/m11-helligkeit-h4-klassenlift/vorher/probe.json (Atlas,
 * Alpha-Mittel, 8-bit-sRGB-Luma / 255) — der Test pinnt damit die Datenlage,
 * aus der die Schwelle abgeleitet wird (kein Magic-Wert je Typ).
 *
 * Vertrag nach AD-Runde 1 (2/5, K4): der multiplikative Defizit-Faktor hob die
 * Körper-Mediane auf 86…122/255 (bis 2,2× über den Ring, "Selbstbeleuchtung,
 * kein Licht") und wurde durch einen ZIELKORRIDOR ersetzt — additiver Lift im
 * sRGB-Luma, pixelweise gekappt. Der Test pinnt jetzt beides: R1 (Körper−Ring
 * ≥ +8) UND den AD-Korridor (≤ Ring+25, ≤ 110/255) für alle 14 dunklen Klassen.
 */
import { describe, expect, it } from "vitest";
import {
  BILLBOARD_CLASS_DOF_SRGB,
  BILLBOARD_CLASS_LIFT_CEIL_SRGB,
  BILLBOARD_CLASS_LUMA_MAX,
  BILLBOARD_CLASS_SRGB_LIFT,
  BILLBOARD_CLASS_THRESHOLD_SPAN,
  BILLBOARD_FRAG,
  billboardClassAlbedoThreshold,
  billboardClassLiftGate,
  billboardClassSrgbLift,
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

/**
 * K3-Messwerte je dunkler Klasse: Körper-Median VORHER und Ring (aus
 * `Körper nachher − dMed nachher` der Klassentabelle, 1280×720). Beides in
 * 8-bit-sRGB. Grundlage des Korridor-Pins unten.
 */
const K3_MESSUNG: ReadonlyArray<readonly [string, number, number]> = [
  // Klasse, Körper VORHER, Ring
  ["treant", 25.1, 67.1],
  ["horror", 30.3, 66.1],
  ["voidcaller", 30.4, 66.1],
  ["slime", 30.4, 65.0],
  ["wolf", 29.3, 65.7],
  ["bat", 28.6, 66.8],
  ["bomber", 32.2, 65.3],
  ["spider", 30.2, 64.8],
  ["knight", 32.4, 65.9],
  ["crow", 31.7, 66.2],
  ["reaper_bat", 30.9, 66.1],
  ["bog_rat", 35.7, 65.7],
  ["mudling", 31.5, 66.6],
  ["toad", 31.5, 66.4],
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

describe("Zielkorridor-Lift (AD-Runde 2)", () => {
  const thr = billboardClassAlbedoThreshold(GEMESSEN.map(([, v]) => v));

  it("helle Klassen: exakt 0 Zusatz auf jedem Basis-Luma (bytegleich)", () => {
    for (const hell of [0.39, 0.5, 0.74, 0.79]) {
      for (const base of [0.02, 0.1, 0.3, 0.8]) {
        expect(billboardClassSrgbLift(base, hell, thr)).toBe(0);
        expect(billboardClassSrgbLift(base, hell, thr, 1)).toBe(0);
      }
    }
  });

  it("dunkle Klassen: konstanter Zusatz 52/255 im Messband 25…36/255", () => {
    expect(BILLBOARD_CLASS_SRGB_LIFT).toBeCloseTo(52 / 255, 6);
    for (const dunkel of [0.12, 0.2, 0.3]) {
      for (const base of [25 / 255, 30 / 255, 36 / 255]) {
        expect(billboardClassSrgbLift(base, dunkel, thr)).toBeCloseTo(BILLBOARD_CLASS_SRGB_LIFT, 9);
      }
    }
  });

  it("TOR: R1 (Koerper−Ring >= +8) UND AD-Korridor (<= Ring+25, <= 110) fuer alle 14", () => {
    for (const [klasse, koerper, ring] of K3_MESSUNG) {
      const baseSrgb = koerper / 255;
      const nach = (koerper + billboardClassSrgbLift(baseSrgb, 0.2, thr) * 255);
      const dMed = nach - ring;
      expect(dMed, `${klasse}: dMed`).toBeGreaterThanOrEqual(8);
      expect(dMed, `${klasse}: AD-Korridor`).toBeLessThanOrEqual(25);
      expect(nach, `${klasse}: AD-Koerperdeckel`).toBeLessThanOrEqual(110);
    }
  });

  it("Deckel 88/255: kappt nur die Spitze, dunkelt nie ab", () => {
    expect(BILLBOARD_CLASS_LIFT_CEIL_SRGB).toBeCloseTo(88 / 255, 6);
    // base 84 -> nur 4/255 Platz
    expect(billboardClassSrgbLift(84 / 255, 0.2, thr)).toBeCloseTo(4 / 255, 9);
    // base ueber dem Deckel -> kein Zusatz (und nie negativ)
    expect(billboardClassSrgbLift(95 / 255, 0.2, thr)).toBe(0);
    expect(billboardClassSrgbLift(1, 0.2, thr)).toBe(0);
    // Deckel bleibt unter dem alten G4-Deckel 140/255 (Neon-Tor strukturell).
    expect(BILLBOARD_CLASS_LIFT_CEIL_SRGB).toBeLessThan(140 / 255);
  });

  it("DOF-Randband bekommt genau 4/255 Zusatz (nur dunkle Klassen)", () => {
    expect(BILLBOARD_CLASS_DOF_SRGB).toBeCloseTo(4 / 255, 6);
    const f0 = billboardClassSrgbLift(30 / 255, 0.2, thr, 0);
    const f1 = billboardClassSrgbLift(30 / 255, 0.2, thr, 1);
    expect(f1 - f0).toBeCloseTo(BILLBOARD_CLASS_DOF_SRGB, 9);
    expect(billboardClassSrgbLift(1, 0.77, thr, 1)).toBe(0);
  });

  it("Uebergangsklasse (witchling) bekommt nur den Gate-Anteil", () => {
    const g = billboardClassLiftGate(thr * 1.05, thr);
    expect(g).toBeGreaterThan(0);
    expect(g).toBeLessThan(1);
    const l = billboardClassSrgbLift(30 / 255, thr * 1.05, thr);
    expect(l).toBeGreaterThan(0);
    expect(l).toBeLessThan(BILLBOARD_CLASS_SRGB_LIFT);
    expect(l).toBeCloseTo(BILLBOARD_CLASS_SRGB_LIFT * g, 9);
  });

  it("ist deterministisch", () => {
    expect(billboardClassSrgbLift(0.12, 0.25, thr)).toBe(billboardClassSrgbLift(0.12, 0.25, thr));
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
    expect(BILLBOARD_FRAG).toContain("lfAdd");
    // h3-Gate (lfBaseLuma 0,06..0,10) darf den Lift nicht mehr steuern.
    expect(BILLBOARD_FRAG).not.toContain("smoothstep(0.06, 0.10, lfBaseLuma)");
    // AD-Runde 2: additiver sRGB-Lift + Deckel sind im Shader verankert,
    // der multiplikative Defizit-Faktor der Fix-Iteration 1/2 ist weg.
    expect(BILLBOARD_FRAG).toContain(BILLBOARD_CLASS_SRGB_LIFT.toFixed(4));
    expect(BILLBOARD_FRAG).toContain(BILLBOARD_CLASS_LIFT_CEIL_SRGB.toFixed(4));
    expect(BILLBOARD_FRAG).toContain("vec3(lfAdd)");
    expect(BILLBOARD_FRAG).not.toContain("lfClassFactor");
    // Gate 0 => bytegleich: Branch statt mix ueber den Lift.
    expect(BILLBOARD_FRAG).toContain("if (lfClassDark > 0.0) {");
  });
});
