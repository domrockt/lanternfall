/**
 * Tests: bell_golem Klöppel-Sichtbarkeit (Lane m11-render3d-bellgolem-kloeppel).
 *
 * AD-Muss der Boot-Probe-Lane (K3 #26397): „Klöppel ist in keinem Tick lesbar".
 * Fix (K2): emissive Glut-Spur (BELL_GOLEM_CLAPPER_EMISSIVE_*) + Vorverlagerung
 * Z_M 0.32 — belegt per Probe (Gate A: Luminanz-Delta Ball-Disk vs. Ring ≥ 40
 * in ruhe UND phase-30, Ist 95,9/142,0/143,9/79,0 über alle 4 Ticks).
 *
 * Gepinnt:
 * - Glut-Spur: Emissive-Farbe = Paletten-SSOT amber (kein Harcoding daneben),
 *   Intensität 0.8 (Disk unter den Glocken-Highlights — Glocke bleibt die
 *   helle Instanz; 1.2 clamped über ~200, Belegshot kloeppel-nachher-ruhe).
 * - Ein-Hebel-Garantie: ALLE Positions-/Farb-Konstanten der Boot-Probe-Lane
 *   unverändert (BALL_FRAC 0.2, BALL_R 0.13, ROD_R 0.035, ROD_TOP_FRAC 0.5,
 *   COLOR 0x565c66) — der einzige Positions-Hebel ist Z_M 0.12 → 0.32
 *   (Oklusions-Befund: Ball hing in phase-30/60 hinter dem eigenen Bein).
 * - Erhalt-Pflicht (Vorgabe-Auflage, PASS 4,5): Schwung/Amplitude der GLOCKE
 *   unberührt (massive starre Glocke, kein Textil-Look) — SWAY/WIPPE/BOB-Pins.
 */
import { describe, expect, it } from "vitest";
import {
  BELL_GOLEM_CLAPPER_BALL_FRAC,
  BELL_GOLEM_CLAPPER_BALL_R,
  BELL_GOLEM_CLAPPER_COLOR,
  BELL_GOLEM_CLAPPER_EMISSIVE,
  BELL_GOLEM_CLAPPER_EMISSIVE_COLOR,
  BELL_GOLEM_CLAPPER_RAD,
  BELL_GOLEM_CLAPPER_ROD_R,
  BELL_GOLEM_CLAPPER_ROD_TOP_FRAC,
  BELL_GOLEM_CLAPPER_Z_M,
  BELL_GOLEM_SWAY_RAD,
  BELL_GOLEM_WIPPE_RAD,
} from "../src/render3d/bosses";
import { C, hex } from "../src/palette";

describe("bellGolem Klöppel: Glut-Spur (emissive Fix, Lane m11-render3d-bellgolem-kloeppel)", () => {
  it("Emissive-Farbe ist die Paletten-SSOT amber (kein Hardcoding daneben)", () => {
    expect(BELL_GOLEM_CLAPPER_EMISSIVE_COLOR).toBe(hex(C.amber));
    expect(BELL_GOLEM_CLAPPER_EMISSIVE_COLOR).toBe(0xffb84d);
  });

  it("Emissive-Intensität 0.8: Glut-Metall UNTER den Glocken-Highlights (Glocke bleibt hellste Instanz)", () => {
    expect(BELL_GOLEM_CLAPPER_EMISSIVE).toBe(0.8);
    expect(BELL_GOLEM_CLAPPER_EMISSIVE).toBeGreaterThan(0);
    expect(BELL_GOLEM_CLAPPER_EMISSIVE).toBeLessThanOrEqual(1.0);
  });

  it("Klöppel-Stahl-Grundfarbe unverändert (dunkles Eisen-Toon, AD Note 3)", () => {
    expect(BELL_GOLEM_CLAPPER_COLOR).toBe(0x565c66);
  });
});

describe("bellGolem Klöppel: Ein-Hebel-Garantie (nur Z_M bewegt die Position)", () => {
  it("Positions-/Größen-Konstanten der Boot-Probe-Lane unverändert", () => {
    expect(BELL_GOLEM_CLAPPER_BALL_FRAC).toBe(0.2); // 0,54 m Welthöhe
    expect(BELL_GOLEM_CLAPPER_BALL_R).toBe(0.13);
    expect(BELL_GOLEM_CLAPPER_ROD_R).toBe(0.035);
    expect(BELL_GOLEM_CLAPPER_ROD_TOP_FRAC).toBe(0.5); // Stange tritt am Mundsaum aus
  });

  it("Z_M 0.32: Ball VOR Bein/Schürze (Oklusions-Befund Z_M-Sweep: 0.12 → Δ-Ooklusion in phase-30/60)", () => {
    expect(BELL_GOLEM_CLAPPER_Z_M).toBe(0.32);
    expect(BELL_GOLEM_CLAPPER_Z_M).toBeGreaterThan(0.12);
  });
});

describe("bellGolem Erhalt-Pflicht: massive starre Glocke (Vorgabe-Auflage PASS 4,5) unberührt", () => {
  it("Glocken-Schwung klein und unverändert (kein Wackeln, kein Textil)", () => {
    expect(BELL_GOLEM_SWAY_RAD).toBe(0.07); // ≈ 4°
    expect(BELL_GOLEM_WIPPE_RAD).toBe(0.02); // ≈ 1,1°
    expect(BELL_GOLEM_CLAPPER_RAD).toBe(0.22); // Klöppel-Gegenbewegung ≈ 12,6°
  });
});
