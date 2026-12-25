/**
 * Tests: bell_golem Prop-Bindung + prozedurale Boss-Animation
 * (Lane m11-render3d-bell-golem-procanim, Vorgabe-Latte 16:35Z: „die Bell sieht
 * aus wie ein Kleid" → Prop OHNE Rig + Prozedural-Pose).
 *
 * Gepinnt:
 * - Determinismus: gleicher Sim-Tick ⇒ exakt gleiche Pose; keine Wanduhr.
 * - Keine Per-Frame-Allokation: bellGolemPose beschreibt ein vorab allokiertes
 *   Objekt (identische Referenz), Werte werden vollständig überschrieben.
 * - Phasen-Samples: Ruhelage t=0, Maximal-Schwung ±BELL_GOLEM_SWAY_RAD,
 *   Klöppel entgegen dem Schwung (Nachlauf), Bob-Band [0, BELL_GOLEM_BOB_M].
 * - v1-Sprite-Fallback: fehlendes GLB ⇒ Quelle "v1-sprite" (Bestandsvertrag).
 * - Klöppel-Geometrie-Pins: Stange bleibt unterm Glockenkranz (kein Herausschauen),
 *   Ball unter dem Mundsaum, Akzent-Verhältnisse.
 */
import { describe, expect, it } from "vitest";
import {
  BELL_GOLEM_BOB_M,
  BELL_GOLEM_BOB_TICKS,
  BELL_GOLEM_CLAPPER_BALL_FRAC,
  BELL_GOLEM_CLAPPER_LAG_TICKS,
  BELL_GOLEM_CLAPPER_RAD,
  BELL_GOLEM_CLAPPER_ROD_TOP_FRAC,
  BELL_GOLEM_PROP_HEIGHT_M,
  BELL_GOLEM_SWAY_RAD,
  BELL_GOLEM_SWAY_TICKS,
  BELL_GOLEM_WIPPE_RAD,
  bellGolemPose,
  bellGolemRenderSource,
  WORLD_HEIGHT_M,
} from "../src/render3d/bosses";

describe("bellGolemPose: Determinismus (gleicher Tick ⇒ gleiche Pose)", () => {
  it("zwei Aufrufe mit gleichem Tick liefern identische Werte", () => {
    const a = bellGolemPose(1234);
    const b = bellGolemPose(1234);
    expect(a.liftM).toBe(b.liftM);
    expect(a.swayRad).toBe(b.swayRad);
    expect(a.wippeRad).toBe(b.wippeRad);
    expect(a.clapperRad).toBe(b.clapperRad);
  });

  it("Periode: Pose bei t und t + Periode ist exakt gleich (Sway UND Klöppel)", () => {
    for (const t of [0, 7, 61, 119]) {
      const a = bellGolemPose(t);
      const b = bellGolemPose(t + BELL_GOLEM_SWAY_TICKS);
      expect(a.swayRad).toBeCloseTo(b.swayRad, 12);
      expect(a.clapperRad).toBeCloseTo(b.clapperRad, 12);
    }
  });

  it("keine Wanduhr: Pose hängt NUR vom Tick ab (große Ticks bleiben stabil)", () => {
    const early = bellGolemPose(BELL_GOLEM_SWAY_TICKS * 100 + 5);
    const late = bellGolemPose(BELL_GOLEM_SWAY_TICKS * 100000 + 5);
    expect(late.swayRad).toBeCloseTo(early.swayRad, 10);
    expect(late.clapperRad).toBeCloseTo(early.clapperRad, 10);
  });
});

describe("bellGolemPose: keine Per-Frame-Allokation", () => {
  it("returned dasselbe vorab allokierte Objekt (Scratch-Vertrag)", () => {
    const a = bellGolemPose(0);
    const b = bellGolemPose(1000);
    expect(b).toBe(a);
  });

  it("alle Felder werden je Aufruf überschrieben (keine Stale-Werte)", () => {
    // Sprung von Maximal-Schwung in die Ruhelage: alle Felder müssen setzen.
    const t90 = BELL_GOLEM_SWAY_TICKS / 4; // sway max, clapper aktiv
    const a = bellGolemPose(t90);
    expect(a.swayRad).not.toBe(0);
    const rest = bellGolemPose(BELL_GOLEM_SWAY_TICKS / 2); // sway 0, Klöppel teils
    expect(rest.swayRad).toBeCloseTo(0, 12);
    // Bob-Phase synchron: beide Ticks sind Bob-Viertel — lift identisch überschrieben
    expect(rest.liftM).toBe(a.liftM);
  });
});

describe("bellGolemPose: Phasen-Samples", () => {
  it("t=0: Ruhelage — kein Schwung, kein Lift, Klöppel nur Nachlauf-Ausschlag", () => {
    const p = bellGolemPose(0);
    expect(p.swayRad).toBe(0);
    expect(p.liftM).toBe(0);
    expect(Math.abs(p.clapperRad)).toBeLessThan(BELL_GOLEM_CLAPPER_RAD);
    expect(Math.abs(p.wippeRad)).toBeLessThanOrEqual(BELL_GOLEM_WIPPE_RAD);
  });

  it("Viertelperiode: Schwung am Maximum ±BELL_GOLEM_SWAY_RAD (klein, massiv)", () => {
    const p1 = bellGolemPose(BELL_GOLEM_SWAY_TICKS / 4);
    expect(p1.swayRad).toBeCloseTo(BELL_GOLEM_SWAY_RAD, 12);
    const p3 = bellGolemPose((3 * BELL_GOLEM_SWAY_TICKS) / 4);
    expect(p3.swayRad).toBeCloseTo(-BELL_GOLEM_SWAY_RAD, 12);
    // Vorgabe-Latte: KLEINE Rotation — Schwung bleibt unter ~5° (massiv, kein Wackeln)
    expect(BELL_GOLEM_SWAY_RAD).toBeLessThan((5 * Math.PI) / 180);
  });

  it("Klöppel schwingt ENTGEGEN dem Schwung und stärker (Akzent-Lesung)", () => {
    const p1 = bellGolemPose(BELL_GOLEM_CLAPPER_LAG_TICKS + BELL_GOLEM_SWAY_TICKS / 4);
    expect(Math.sign(p1.swayRad)).toBe(1);
    expect(Math.sign(p1.clapperRad)).toBe(-1);
    expect(Math.abs(p1.clapperRad)).toBeGreaterThan(Math.abs(p1.swayRad));
    // Note-3-Befund: Gegenbewegung muss im Shot lesbar sein → 12,6° (0,22 rad)
    expect(BELL_GOLEM_CLAPPER_RAD).toBeCloseTo(0.22, 12);
  });

  it("Bob (Stampfen): Lift bleibt im Band [0, BELL_GOLEM_BOB_M], Periode 30 Ticks", () => {
    expect(BELL_GOLEM_BOB_TICKS).toBe(30);
    let maxLift = 0;
    for (let t = 0; t < BELL_GOLEM_BOB_TICKS; t++) {
      const p = bellGolemPose(t);
      expect(p.liftM).toBeGreaterThanOrEqual(0);
      expect(p.liftM).toBeLessThanOrEqual(BELL_GOLEM_BOB_M + 1e-12);
      maxLift = Math.max(maxLift, p.liftM);
    }
    expect(maxLift).toBeCloseTo(BELL_GOLEM_BOB_M, 12);
    // Ruhelage kehrt exakt zurück (2 Weltpixel-Lift, Muster Präsenz-Bob)
    expect(bellGolemPose(0).liftM).toBe(0);
    expect(bellGolemPose(BELL_GOLEM_BOB_TICKS).liftM).toBe(0);
  });
});

describe("bellGolemRenderSource: v1-Sprite-Fallback (Bestandsvertrag)", () => {
  it("GLB geladen ⇒ prop, GLB fehlgeschlagen ⇒ v1-sprite", () => {
    expect(bellGolemRenderSource(true)).toBe("prop");
    expect(bellGolemRenderSource(false)).toBe("v1-sprite");
  });
});

describe("Klöppel-Geometrie-Pins (Befunde aus den Probe-Iterationen)", () => {
  it("Stangen-Top tritt am Mundsaum aus (sichtbar UND unter dem Scheitel)", () => {
    // Frac = Anteil der Boss-Höhe über dem Boden: Top der Stange AM Mundsaum
    // (art-director Note 3: „Stange + Ball vollständig unter dem Glockenmund
    // sichtbar"), Ball deutlich darunter; der frühere Befund „Stange am
    // Scheitel sichtbar" bleibt ausgeschlossen (0.5 << 1.0 = Scheitel).
    expect(BELL_GOLEM_CLAPPER_ROD_TOP_FRAC).toBeGreaterThan(BELL_GOLEM_CLAPPER_BALL_FRAC);
    expect(BELL_GOLEM_CLAPPER_ROD_TOP_FRAC).toBeLessThan(0.9);
    expect(BELL_GOLEM_CLAPPER_ROD_TOP_FRAC).toBe(0.5);
  });

  it("Ball hängt deutlich unterm Mundsaum (bei 20 % der Boss-Höhe)", () => {
    expect(BELL_GOLEM_CLAPPER_BALL_FRAC).toBe(0.2);
  });

  it("Boss-Höhe bleibt beim Bestandsvertrag (Boss-Band 2,4–3,0 m)", () => {
    expect(BELL_GOLEM_PROP_HEIGHT_M).toBe(WORLD_HEIGHT_M.bell_golem);
    expect(BELL_GOLEM_PROP_HEIGHT_M).toBeGreaterThanOrEqual(2.4);
    expect(BELL_GOLEM_PROP_HEIGHT_M).toBeLessThanOrEqual(3.0);
  });
});
