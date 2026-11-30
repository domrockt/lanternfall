/**
 * tests/render3d-kulisse-kante-sued.test.ts — Lane m11-render3d-kulisse-fix-sued.
 *
 * Pins der Kulisse-Fix-Lane (Mess-Lane m11-render3d-kulisse-kante-sued: 6 Gates
 * als Tore, Fix-Umsetzung in src/render3d/worldfield.ts):
 *
 * - K1 S-Klippe/Nassband: SOUTH_FACE_TINT (Corner-Tints, kalibriert gegen G1/G2),
 *   SOUTH_LIP_BAND, SOUTH_WET_BAND (G4-Gradient) + role-3 fog/mist-Keep
 *   (BACKDROP_FOG_KEEP) als einziger Atmo-Hebel der Kulisse-Quads.
 * - K1 Moor-Bäume (R1b → ENTFERNT): AD-Entscheidung (b) 30.11. — Band z ∈ [−5,−3]
 *   ausgebaut (Baum-Deckenanalyse: L3-Pin 5,0 m vs. nötige 5,9 m; Monolithe
 *   = aktiver Defekt). Guard: MOOR_TREE_REMOVED. Gate G3 (silhouette) entfällt.
 * - K2 wall(): Vertikal-Gradient WALL_FACE_GRAD (kalibriert: Krone muss den
 *   verdeckten Bodenrand um ≥ 0.10 Luma schlagen — nachher5: west +0.41) und
 *   gehashte Segmentbreiten (kein 2-m-Rhythmus).
 * - K3 Backdrop: W-Backdrop an der KARTENGRENZE x=−(CROWN+GAP)=−7.6 (nicht
 *   bgIn=135.6 — das war 128 m zu weit), S bewusst AUF bgIn (nahes S-Backdrop
 *   würde den Kartenstreifen verdecken), N/E auf bgIn; Nebelhorizont-Bahn
 *   (role 4) deckt die fogRef-Strahlen (Ray-Höhe ~20 m an z=FOG_BANK_Z).
 *
 * Die Gate-WERTE selbst misst scripts/m11-kulisse-kante-sued-probe.mjs
 * (Belege ~/games/.evidence/m11-render3d-kulisse-fix-sued/) — hier werden die
 * dahinterstehenden Konstanten/Hebel gepinnt, damit kein Nachfolger sie
 * unbemerkt zurückdreht.
 */
import { describe, expect, it } from "vitest";
import {
  BACKDROP_CROWN_M,
  BACKDROP_FOG_KEEP,
  BACKDROP_GAP_M,
  BARRIER_CROWN_M,
  BARRIER_FACE_M,
  FOG_BANK_GAIN,
  FOG_BANK_TOP_M,
  FOG_BANK_Z_M,
  MOOR_TREE_REMOVED,
  ROCK_ROLE_BACKDROP,
  ROCK_ROLE_FOG_BANK,
  ROCK_ROLE_X,
  ROCK_ROLE_Z,
  SOUTH_FACE_TINT,
  SOUTH_LIP_BAND,
  SOUTH_WET_BAND,
  VOID_FLOOR_TINT,
  WALL_CROWN_TINT_CAP,
  WALL_FACE_GRAD,
  WALL_SEG_WIDTH,
  backdropTopM,
  barrierTopM,
} from "../src/render3d/worldfield";

describe("kulisse-fix-sued K1: S-Klippe + Nassband (Moor-Bäume entfernt, s. Versuch 11)", () => {
  it("S-Face-Gradient ist kalibriert (G1/G2): Fuß dunkel, Krone hell, Tint-Band auseinander", () => {
    expect(SOUTH_FACE_TINT.foot).toBe(0.22);
    expect(SOUTH_FACE_TINT.crown).toBe(1.35);
    expect(SOUTH_FACE_TINT.crown - SOUTH_FACE_TINT.foot).toBeGreaterThanOrEqual(1.0);
  });

  it("Lip-Bande liegt unter der Kronenkante (y ≤ 0.6) und dunkelt ab", () => {
    expect(SOUTH_LIP_BAND.yMin).toBe(0.42);
    expect(SOUTH_LIP_BAND.yMax).toBe(0.6);
    expect(SOUTH_LIP_BAND.tint).toBeLessThan(SOUTH_FACE_TINT.crown);
  });

  it("Nassband: z ∈ [−3,0] mit dunklem Fuß-Gradient (G4-Hebel, role-3 fog/mist-Keep)", () => {
    expect(SOUTH_WET_BAND.zMin).toBe(-3);
    expect(SOUTH_WET_BAND.zMax).toBe(0);
    expect(SOUTH_WET_BAND.tintNear).toBe(0.1);
    expect(SOUTH_WET_BAND.tintFar).toBe(0.28);
    expect(BACKDROP_FOG_KEEP).toBe(0.35); // kalibriert (nachher3/4: Mist dominiert)
  });

  it("Süd-Moor-Bäume sind ENTFERNT (AD-Entscheidung (b), 30.11.): kein Export mehr", () => {
    // AD-Entscheidung (b) (Teamchat c85cf4/a57c3d, art-director 11:0xZ): nach 3
    // Versuchen lasen die Kronen als Rechteck-Monolithe; eine lesbare Silhouette
    // über der Lippe braucht 5,9 m Kronenhöhe — über dem L3-Sicherheits-Pin
    // (5,0 m). (a) vom AD abgelehnt (Sicherheits-Pin), (c) verworfen (aktiver
    // Defekt). Gate G3 (silhouette) entfällt mit dem Band (nachher12-Probe).
    expect(MOOR_TREE_REMOVED).toBe(true);
  });

  it("Außenboden-Tint ist kalibriert (0.45 war uFog-gesättigt, G4/G6)", () => {
    expect(VOID_FLOOR_TINT).toBe(0.85);
  });
});

describe("kulisse-fix-sued K2: wall() Gradient + Segmentbreiten", () => {
  it("Vertikal-Gradient: Krone hell, Fuß dunkel (G5 war INVERTIERT); Moos-Kronen-Bande gecappt (AD-Fix: kein Neongrün)", () => {
    expect(WALL_FACE_GRAD.top).toBe(5.2);
    expect(WALL_FACE_GRAD.foot).toBe(0.55);
    expect(WALL_FACE_GRAD.top).toBeGreaterThan(WALL_FACE_GRAD.foot);
    expect(WALL_CROWN_TINT_CAP).toBe(2.7);
    expect(WALL_CROWN_TINT_CAP).toBeLessThan(WALL_FACE_GRAD.top);
  });

  it("Segmentbreiten gehasht 1.2–2.8 m (kein 2-m-Rhythmus)", () => {
    expect(WALL_SEG_WIDTH.min).toBe(1.2);
    expect(WALL_SEG_WIDTH.max).toBe(2.8);
    expect(WALL_SEG_WIDTH.min).toBeLessThan(WALL_SEG_WIDTH.max);
  });

  it("Wand-/Backdrop-Höhen bleiben deterministisch aus dem Feld-Seed (ERHALT)", () => {
    for (let s = 0; s < 32; s++) {
      const h = barrierTopM(s, 0x11e1);
      expect(h).toBeGreaterThanOrEqual(3.2);
      expect(h).toBeLessThanOrEqual(5.5);
      const bh = backdropTopM(s, 0x55e5);
      expect(bh).toBeGreaterThanOrEqual(7);
      expect(bh).toBeLessThanOrEqual(12);
    }
  });
});

describe("kulisse-fix-sued K3: Backdrop-Positionen + Nebelhorizont-Bahn", () => {
  it("W-Backdrop an der Kartengrenze −7.6 (vorher 128 m zu weit weg, G6 −0.008)", () => {
    expect(BACKDROP_GAP_M).toBe(5);
    expect(BARRIER_CROWN_M + BACKDROP_GAP_M).toBeCloseTo(7.6, 6);
  });

  it("N/E-Backdrop auf bgIn = F + CROWN + GAP; S bewusst AUF bgIn (Kartenstreifen)", () => {
    const bgIn = BARRIER_FACE_M + BARRIER_CROWN_M + BACKDROP_GAP_M;
    expect(bgIn).toBeCloseTo(135.6, 6);
  });

  it("role-Codierung: Fels 1/2 unverändert (ERHALT fels-wiring), Kulisse 3/4 neu", () => {
    expect(ROCK_ROLE_X).toBe(1);
    expect(ROCK_ROLE_Z).toBe(2);
    expect(ROCK_ROLE_BACKDROP).toBe(3);
    expect(ROCK_ROLE_FOG_BANK).toBe(4);
  });

  it("Nebelhorizont-Bahn deckt die fogRef-Strahlen (Ray-Höhe ~20 m an z=156)", () => {
    expect(FOG_BANK_Z_M).toBeGreaterThan(BARRIER_FACE_M + BARRIER_CROWN_M + BACKDROP_GAP_M); // hinter dem N-Backdrop
    expect(FOG_BANK_Z_M).toBeLessThan(160); // vor den fogRef-Punkten (z=160)
    expect(FOG_BANK_TOP_M).toBeGreaterThanOrEqual(21); // Strahl quert z=156 bei y≈19.5–20
    expect(FOG_BANK_GAIN).toBeGreaterThan(1); // heller als der vernebelte Himmel (G6)
    expect(BACKDROP_CROWN_M).toBe(4);
  });
});
