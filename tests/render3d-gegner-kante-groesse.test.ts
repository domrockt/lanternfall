/**
 * tests/render3d-gegner-kante-groesse.test.ts — Lane
 * m11-render3d-gegner-kante-und-groesse (K4).
 *
 * Pinnt die drei reinen Funktionen, die den Gegner-Billboard-Pfad bestimmen,
 * und die zwei Kanten-Konstanten dieser Lane:
 *
 *   enemyBillboardHeightM(classH, fill)   Quad-Hoehe = classH x 1,06 / fill
 *   billboardShadowHeightM(quad, fill, c) Kontaktschatten = FIGUR, nie 1/fill
 *   billboardGroundOffsetM(classH, ...)   Fuss bleibt auf dem Boden
 *   BILLBOARD_ALPHA_TEST (0,5) / _BYTE   Shader-Alpha-Test == Fill-Schwelle
 *   hardenBillboardAtlasSampler(tex)     Sampler-Vertrag (Nearest, keine Mips)
 *
 * Basiszahlen: Messlauf `scripts/m11-gegner-kante-groesse-probe.mjs --tag
 * nachher3` (echter Renderpfad, 1280x720, Mesa RPL-S, 0 JS-Fehler),
 * Beleg `~/games/.evidence/m11-render3d-gegner-kante-und-groesse/nachher3/probe.json`.
 * `fill` = Alpha-BBox-Huelle des LIVE-Atlas bei der Shader-Schwelle (127) —
 * die Groesse, die `computeContentFill` zur Laufzeit misst.
 *
 * Die Tabelle ist GEPINNT: ein neuer Atlas-Crop, ein anderer Alpha-Test oder
 * eine andere Kompensationskette bricht diesen Test bewusst.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  BILLBOARD_ALPHA_TEST,
  BILLBOARD_ALPHA_TEST_BYTE,
  BILLBOARD_DARK_EDGE_LUMA_HI,
  BILLBOARD_DARK_EDGE_RING2,
  BILLBOARD_DARK_EDGE_STRENGTH,
  BILLBOARD_FRAG,
  ENEMY_ENVELOPE_TARGET_FACTOR,
  HEIGHT_BY_CLASS,
  billboardDarkEdgeTerm,
  billboardGroundOffsetM,
  billboardShadowHeightM,
  enemyBillboardHeightM,
  enemyEnvelopeHeightM,
  hardenBillboardAtlasSampler,
  measureCellContent,
} from "../src/render3d/billboards";
import { ENEMY_LIST } from "../src/data";

/** Ziel-Quad-Tabelle der 6 gemessenen Typen (docs/lanes/
 *  m11-assets-zellframing-hoehe-top6.md, K4): Quad-Hoehe, bei der die
 *  BOGEN-POSE (frame 0) die Soll-Welthoehe traf. Basis = classHeightM,
 *  nicht x1,06 — deshalb liegt sie unter dem Hüllkurven-Quad dieser Lane. */
const ZIEL_QUAD_BOGEN: Readonly<Record<string, number>> = {
  banshee: 1.531,
  skeleton: 1.433,
  scarecrow: 1.533,
  cultist: 1.33,
  bogzombie: 1.233,
  golem: 2.073,
};

/** Gemessen (Lane klassen-bind-rest, bindrest-nachher-rgba2/probe.json): Hüllkurven-Fuellung des LIVE-Atlas bei
 *  Alpha-Schwelle 127, Hüllkurven-Silhouette (m) und Bogen-Pose (frame 0, m). */
const MESSUNG: readonly {
  id: string; fill: number; envM: number; bogenM: number;
}[] = [
  { id: "bog_rat", fill: 0.9063, envM: 0.739, bogenM: 0.694 },
  { id: "wisp", fill: 0.8438, envM: 0.938, bogenM: 0.848 },
  { id: "mudling", fill: 0.8542, envM: 0.987, bogenM: 0.805 },
  { id: "crow", fill: 0.8854, envM: 0.876, bogenM: 0.554 },
  { id: "bogzombie", fill: 0.8646, envM: 1.095, bogenM: 1.097 },
  { id: "toad", fill: 0.8333, envM: 0.786, bogenM: 0.786 },
  { id: "skeleton", fill: 0.8438, envM: 1.161, bogenM: 1.072 },
  // bat: die huell-Variante des Laufs ist durch ein waehrend der Messung
  // nachgeladenes Prop verunreinigt (+169 %); derselbe Typ in derselben Pose
  // mit dem Alternativ-Sampler und in frame 0 misst 1,040 / 1,042 m.
  { id: "bat", fill: 0.8542, envM: 1.029, bogenM: 0.94 },
  { id: "ghoul", fill: 0.875, envM: 1.163, bogenM: 0.914 },
  { id: "witchling", fill: 0.875, envM: 0.965, bogenM: 0.873 },
  { id: "slime", fill: 0.8229, envM: 0.785, bogenM: 0.578 },
  { id: "scarecrow", fill: 0.8646, envM: 1.363, bogenM: 1.364 },
  { id: "wolf", fill: 0.5833, envM: 0.739, bogenM: 0.739 },
  { id: "banshee", fill: 0.875, envM: 1.249, bogenM: 1.159 },
  { id: "golem", fill: 0.8646, envM: 1.703, bogenM: 1.502 },
  { id: "spider", fill: 0.8438, envM: 0.626, bogenM: 0.604 },
  { id: "cultist", fill: 0.8542, envM: 1.166, bogenM: 1.167 },
  { id: "bomber", fill: 0.8646, envM: 0.739, bogenM: 0.739 },
  { id: "knight", fill: 0.7917, envM: 1.316, bogenM: 1.272 },
  // harpy/imp: Lane m11-assets-gegner-harpy-imp-groesse K4 (Zell-Zuschnitt +
  // Nachmessung mit derselben frozen Probe) -> im Band. envM = Median 3 Laeufe.
  { id: "harpy", fill: 0.8229, envM: 1.16, bogenM: 0.9573 },
  { id: "lich", fill: 0.875, envM: 1.465, bogenM: 1.421 },
  { id: "wraith", fill: 0.9063, envM: 1.252, bogenM: 1.026 },
  { id: "treant", fill: 0.8854, envM: 2.208, bogenM: 2.186 },
  { id: "imp", fill: 0.8333, envM: 0.8967, bogenM: 0.8528 },
  { id: "horror", fill: 0.7917, envM: 1.413, bogenM: 1.414 },
  { id: "centipede", fill: 0.125, envM: 0.373, bogenM: 0.373 },
  { id: "gargoyle", fill: 0.8646, envM: 1.341, bogenM: 1.159 },
  { id: "reaper_bat", fill: 0.9063, envM: 1.184, bogenM: 1.027 },
  { id: "abom", fill: 0.8854, envM: 1.576, bogenM: 1.419 },
  { id: "voidcaller", fill: 0.875, envM: 1.447, bogenM: 1.357 },
];

describe("Kante/Groesse: reine Kompensationskette", () => {
  it("Alpha-Test 0,5 und Fill-Schwelle 127 gehoeren zusammen", () => {
    expect(ENEMY_ENVELOPE_TARGET_FACTOR).toBe(1.06);
    expect(BILLBOARD_ALPHA_TEST).toBe(0.5);
    // Texel mit a >= 128 werden gezeichnet (128/255 = 0,502 > 0,5); der Fill
    // wird mit GENAU dieser Byte-Schwelle gemessen (K3).
    expect(BILLBOARD_ALPHA_TEST_BYTE).toBe(127);
    expect((BILLBOARD_ALPHA_TEST_BYTE + 1) / 255).toBeGreaterThan(BILLBOARD_ALPHA_TEST);
    expect(BILLBOARD_ALPHA_TEST_BYTE / 255).toBeLessThan(BILLBOARD_ALPHA_TEST);
  });

  it("Quad-Hoehe: Hüllkurve = classH x 1,06, Kompensation = 1/fill", () => {
    for (const fill of [1, 0.9, 0.8, 0.5, 0.219, 0.125]) {
      expect(enemyBillboardHeightM(1.1, fill)).toBeCloseTo(1.166 / fill, 10);
      // Sichtbar = Quad x Fill = Hüllkurve (keine Doppel-Kompensation).
      expect(enemyBillboardHeightM(1.1, fill) * fill).toBeCloseTo(1.166, 10);
    }
    expect(enemyEnvelopeHeightM(1.1)).toBeCloseTo(1.166, 10);
  });

  it("Monotonie: kleinere Fuellung ⇒ groesseres Quad (strikt fallend)", () => {
    const fills = [1, 0.9, 0.85, 0.8, 0.6, 0.4, 0.219, 0.125, 0.05];
    for (let i = 1; i < fills.length; i++) {
      expect(enemyBillboardHeightM(1.2, fills[i]))
        .toBeGreaterThan(enemyBillboardHeightM(1.2, fills[i - 1]));
    }
    // und streng monoton in der Klasse
    expect(enemyBillboardHeightM(1.6, 0.7)).toBeGreaterThan(enemyBillboardHeightM(1.1, 0.7));
  });

  it("Entartung: fill <= 0 / NaN / Infinity ⇒ keine Kompensation", () => {
    expect(enemyBillboardHeightM(1, 0)).toBeCloseTo(1.06, 10);
    expect(enemyBillboardHeightM(1, -0.5)).toBeCloseTo(1.06, 10);
    expect(enemyBillboardHeightM(1, Number.NaN)).toBeCloseTo(1.06, 10);
    expect(enemyBillboardHeightM(1, Number.POSITIVE_INFINITY)).toBeCloseTo(1.06, 10);
    // Untergrenze 0,05 gegen entartete Zellen (leer/kaputt).
    expect(enemyBillboardHeightM(1, 0.001)).toBeCloseTo(1.06 / 0.05, 10);
    expect(enemyBillboardHeightM(1, 0.05)).toBeCloseTo(1.06 / 0.05, 10);
  });

  it("Kontaktschatten: FIGUR-Hoehe, waechst NICHT um 1/fill (R2-Fall bat)", () => {
    // Reviewer-R2: ohne Rückrechnung wuchs die Ellipse um 1/fill (bat 5,32 m).
    const batFill = 0.2188; // live gemessen (nachher3)
    const batQuad = enemyBillboardHeightM(1.0, batFill);
    const batShadow = billboardShadowHeightM(batQuad, batFill, true);
    expect(batShadow).toBeCloseTo(1.0, 10); // = classH, nicht 5,32 m
    expect(batShadow).toBeLessThan(1.2);
    for (const fill of [0.125, 0.219, 0.5, 0.8, 1]) {
      const q = enemyBillboardHeightM(1.6, fill);
      expect(billboardShadowHeightM(q, fill, true)).toBeCloseTo(1.6, 10);
    }
    // Nicht kompensierte Pfade (Mock / o.h-Override) bleiben unveraendert.
    expect(billboardShadowHeightM(1.5, 0.2, false)).toBe(1.5);
    // Entartung: Fuellung 0/NaN ⇒ Fill-Fallback 1 (bestehender Vertrag aus
    // tests/render3d-gegner-klassenband.test.ts), Wert bleibt endlich. Die
    // Kette bleibt dabei RUND: das Quad ohne Kompensation ist classH x 1,06,
    // der Schatten rechnet /1,06 zurueck → genau classH.
    expect(billboardShadowHeightM(1.5, 0, true)).toBeCloseTo(1.5 / 1.06, 10);
    expect(billboardShadowHeightM(enemyBillboardHeightM(1.5, 0), 0, true))
      .toBeCloseTo(1.5, 10);
    expect(Number.isFinite(billboardShadowHeightM(1.5, Number.NaN, true))).toBe(true);
  });

  it("Fuss-Ausgleich: Bodenrand schiebt die Plane nach unten, Flieger behalten Schwebe", () => {
    expect(billboardGroundOffsetM(1.1, 1.4, 0, false)).toBe(0);
    expect(billboardGroundOffsetM(1.1, 1.4, 0.1, false)).toBeCloseTo(0.14, 10);
    // Schweber: Referenz = Klassenhoehe, nur der Zuwachs durch die Kompensation.
    expect(billboardGroundOffsetM(1.0, 4.8, 0.3, true)).toBeCloseTo(0.3 * 3.8, 10);
    expect(billboardGroundOffsetM(1.0, 4.8, 0.3, false)).toBeCloseTo(0.3 * 4.8, 10);
    // Monotonie + Klemmen (pad in [0,1], entartete Eingaben).
    expect(billboardGroundOffsetM(1, 2, 0.4, false))
      .toBeGreaterThan(billboardGroundOffsetM(1, 2, 0.2, false));
    expect(billboardGroundOffsetM(1, 2, 5, false)).toBeCloseTo(2, 10);
    expect(billboardGroundOffsetM(1, 2, -3, false)).toBe(0);
    expect(billboardGroundOffsetM(1, 2, Number.NaN, false)).toBe(0);
  });

  it("Sampler-Vertrag: hardenBillboardAtlasSampler setzt Nearest + keine Mipmaps", () => {
    const tex = new THREE.Texture();
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    const version0 = tex.version;
    const out = hardenBillboardAtlasSampler(tex);
    expect(out).toBe(tex);
    expect(tex.minFilter).toBe(THREE.NearestFilter);
    expect(tex.magFilter).toBe(THREE.NearestFilter);
    expect(tex.generateMipmaps).toBe(false);
    expect(tex.version).toBeGreaterThan(version0); // einmaliger Re-Upload
    // Idempotent: zweiter Aufruf laedt NICHT erneut hoch.
    const version1 = tex.version;
    hardenBillboardAtlasSampler(tex);
    expect(tex.version).toBe(version1);
    // Auch eine schon harte Textur bleibt unangetastet.
    const soft = new THREE.Texture();
    soft.minFilter = THREE.LinearFilter;
    hardenBillboardAtlasSampler(soft);
    expect(soft.minFilter).toBe(THREE.NearestFilter);
  });

  it("measureCellContent: Schwelle ist Parameter, Fill folgt der gezeichneten Schwelle", () => {
    const cell = 4;
    const width = 4;
    const data = new Uint8Array(width * cell * 4);
    // Zeile 1: Alpha 20 (unter dem Alpha-Test), Zeile 2: Alpha 200 (gezeichnet).
    for (let x = 0; x < cell; x++) {
      data[(1 * width + x) * 4 + 3] = 20;
      data[(2 * width + x) * 4 + 3] = 200;
    }
    expect(measureCellContent(data, width, 0, 0, cell).fill).toBeCloseTo(0.5, 10); // > 8
    expect(measureCellContent(data, width, 0, 0, cell, BILLBOARD_ALPHA_TEST_BYTE).fill)
      .toBeCloseTo(0.25, 10); // nur die gezeichnete Zeile
    // Bodenrand zaehlt ab der Schwelle: 2 leere Zeilen unter der gezeichneten.
    expect(measureCellContent(data, width, 0, 0, cell, BILLBOARD_ALPHA_TEST_BYTE).bottomPadFrac)
      .toBeCloseTo(0.25, 10);
  });
});

describe("Kante/Groesse: gemessene Hüllkurve trifft das Sollband", () => {
  it("30 Typen: Messung gepinnt, Huelle = classH x 1,06 +-5 % (>= 27/30 im Band)", () => {
    expect(ENEMY_LIST).toHaveLength(30);
    for (const m of MESSUNG) {
      expect(HEIGHT_BY_CLASS.get(m.id)).toBeTypeOf("number");
    }
    const imBand: string[] = [];
    const ausserhalb: Record<string, number> = {};
    for (const m of MESSUNG) {
      const h = HEIGHT_BY_CLASS.get(m.id)!;
      const soll = h * 1.06;
      const delta = m.envM / soll - 1;
      if (Math.abs(delta) <= 0.05) imBand.push(m.id);
      else ausserhalb[m.id] = delta;
    }
    // Abnahmekriterium des Briefings: mindestens 27 von 30 Typen im Band.
    expect(MESSUNG).toHaveLength(30);
    expect(imBand.length, `im Band: ${imBand.length}/30`).toBeGreaterThanOrEqual(27);
    // Rest-Ausreisser sind GEPINNT (kein "passt schon"): computeContentFill
    // ueberschaetzt die gezeichnete Fuellung dieser Zellen (Figur/Quad gegen
    // Fill-Messung). bog_rat ist mit dem Forge-Sheet (Fill 0,9063) jetzt im
    // Band; harpy/imp wurden in Lane m11-assets-gegner-harpy-imp-groesse per
    // Zell-Zuschnitt (Fransenzeilen < 4 Texel) ins Band gebracht. Es bleibt
    // wisp (weiche Flammen-Zelle, Fill 0,8438, gerenderte Silhouette 6,85 %
    // unter dem Soll) — innerhalb der -12..+5-%-Grenze fuer die 8 geaenderten
    // Klassen, Ursache = weicher Alpha-Saum, kein Tuning.
    expect(Object.keys(ausserhalb).sort()).toEqual(["wisp"]);
    expect(ausserhalb.wisp).toBeLessThan(-0.05);
    expect(ausserhalb.wisp).toBeGreaterThan(-0.12);
  });

  it("Bogen-Pose (frame 0) ist per Konstruktion kleiner als die Hüllkurve", () => {
    // Kein Defekt, sondern der Vertrag der Lane gegner-klassenband: die
    // Kompensation zielt auf die HÖCHSTE Pose, damit Animationen nicht zoomen.
    // Toleranz bis zur Band-Obergrenze (+5 %): ist die Bogen-Pose zugleich die
    // Hüllkurven-Pose (centipede/wisp/crow/toad …), sind beide Messungen
    // identisch und liegen mit dem Messrauschen bis zu ~3 % ueber dem Soll
    // (centipede +3,4 %). Groesser als das Band darf die Bogen-Pose nie sein.
    for (const m of MESSUNG) {
      const h = HEIGHT_BY_CLASS.get(m.id)!;
      expect(m.bogenM, m.id).toBeLessThanOrEqual(h * 1.06 * 1.05);
    }
  });

  it("Kontur-Lift für sehr dunkle Klassen (K5-R2): nur Kante, helle Klassen bytegleich", () => {
    // Helle Klassen (luma >= HI) bekommen NICHTS — Erhalt-Pflicht der Licht-Lane.
    expect(billboardDarkEdgeTerm(0.2, 1, 1)).toBe(0);
    expect(billboardDarkEdgeTerm(BILLBOARD_DARK_EDGE_LUMA_HI, 1, 1)).toBe(0);
    // Sehr dunkel (cultist ~0,013): voller Lift am 1. Kantenring, RING2 am 2.
    expect(billboardDarkEdgeTerm(0.013, 1, 0)).toBeCloseTo(BILLBOARD_DARK_EDGE_STRENGTH, 10);
    expect(billboardDarkEdgeTerm(0.013, 0, 1))
      .toBeCloseTo(BILLBOARD_DARK_EDGE_STRENGTH * BILLBOARD_DARK_EDGE_RING2, 10);
    // Kein Kantenpixel (Körpermitte) ⇒ 0: die Körperfarbe wird NICHT gewaschen.
    expect(billboardDarkEdgeTerm(0.013, 0, 0)).toBe(0);
    // Zwischenbereich (bogzombie ~0,03) monoton fallend gegen HI.
    const mittel = billboardDarkEdgeTerm(0.035, 1, 0);
    expect(mittel).toBeGreaterThan(0);
    expect(mittel).toBeLessThan(BILLBOARD_DARK_EDGE_STRENGTH);
    expect(billboardDarkEdgeTerm(0.05, 1, 0)).toBeLessThan(mittel);
    // AD-R2-Auflage: für helle Klassen ist der Term GEDECKELT, damit ein
    // späterer Strength-Bump skeleton/banshee nicht wäscht (dort gemessen
    // +1,1 / +0,3 Luma im Figuren-Mittel, Ring 1 Texel).
    expect(billboardDarkEdgeTerm(0.05, 1, 0))
      .toBeLessThanOrEqual(0.45 * BILLBOARD_DARK_EDGE_STRENGTH);
    expect(billboardDarkEdgeTerm(0.06, 1, 0))
      .toBeLessThanOrEqual(0.2 * BILLBOARD_DARK_EDGE_STRENGTH);
    // Der Term steht im Fragment-Shader (Quell-Pin) und nutzt die Basis-Luma
    // (vor Rim/Pools) — helle Pixel bleiben damit unberührt.
    expect(BILLBOARD_FRAG).toContain("float lfDarkEdge = 1.0 - smoothstep(");
    expect(BILLBOARD_FRAG).toContain("col += lfDarkEdge * max(isEdge,");
  });

  it("Ziel-Quad-Tabelle der 6 (top6-Doku, Bogen-Basis) liegt ÜBER dem Hüllkurven-Quad", () => {
    // Dokumentiert die Beziehung: die top6-Ziel-Quads sind auf die Bogen-Pose
    // kalibriert (Basis classH), diese Lane kompensiert die Hüllkurve
    // (Basis classH x 1,06) — deshalb ist das Laufzeit-Quad kleiner.
    for (const m of MESSUNG) {
      const ziel = ZIEL_QUAD_BOGEN[m.id];
      if (ziel === undefined) continue;
      const h = HEIGHT_BY_CLASS.get(m.id)!;
      const quad = enemyBillboardHeightM(h, m.fill);
      expect(quad, `${m.id}`).toBeLessThan(ziel * 1.06);
      expect(ziel * 1.06, `${m.id}`).toBeLessThan(quad * 1.35);
    }
  });
});
