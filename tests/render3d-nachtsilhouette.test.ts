/**
 * Gepinnte Verträge der Lane m11-render3d-nachtsilhouette-lesbar (K3):
 * Nacht-Silhouetten-Lesbarkeit — Mindest-Luma-Floor + Nacht-Kontur-Rim für
 * Feind-Billboards, beide an rimF gekoppelt (nur außerhalb des Laternen-
 * kreises → im Lichtband bytegleich, Erhalt-Pflicht). K1-Basis: silLuma mean
 * je Stand 0,033–0,078 (fast rein schwarz), Zielband K4 silLuma mean ≥ 0,12 /
 * min ≥ 0,08, dSep ≥ 0,10, max ≤ 0,55 (kein Neon).
 */
import { describe, expect, it } from "vitest";
import {
  BILLBOARD_FRAG,
  BILLBOARD_LANTERN_RADIUS,
  BILLBOARD_NIGHT_FLOOR_LUMA,
  BILLBOARD_NIGHT_FLOOR_TINT,
  BILLBOARD_NIGHT_RIM_STRENGTH,
  BILLBOARD_RIM_STRENGTH,
  billboardNightFloorTerm,
  billboardNightRimTerm,
} from "../src/render3d/billboards";

describe("nachtsilhouette: Konstanten (Zielband-begründet, K1 vorher.json)", () => {
  // Post-Pipeline-Spiegel (post.ts: Encode pow → Grade ×1.25 um 0,5 → Knee-
  // Toe < 0,06 → Exposure-Gate Luma < 0,28 unberührt; NIGHT_EXPOSURE 0.85).
  const GRADE_CONTRAST = 1.25;
  const gradeKneeSim = (x: number): number => {
    if (x < 0.06) {
      const s = Math.min(1, Math.max(0, (x + 0.125) / 0.185));
      return 0.06 * s * s;
    }
    return x;
  };
  const finalSrgb = (lin: number): number => {
    const enc = Math.pow(Math.max(0, lin), 1 / 2.2);
    const graded = (enc - 0.5) * GRADE_CONTRAST + 0.5;
    const kneed = gradeKneeSim(graded);
    const gate = Math.min(1, Math.max(0, (kneed - 0.28) / 0.05));
    return kneed * (1 + (0.85 - 1) * gate);
  };

  it("Floor 0,030 linear → Final ≈ 0,13 sRGB (Zielband mean ≥ 0,12; K1 sil 0,033–0,078, BG 0,15–0,28)", () => {
    expect(BILLBOARD_NIGHT_FLOOR_LUMA).toBeCloseTo(0.03, 10);
    const final = finalSrgb(BILLBOARD_NIGHT_FLOOR_LUMA * 0.95); // Tint-Mittel ~0.95
    expect(final).toBeGreaterThanOrEqual(0.12);
    expect(final).toBeLessThanOrEqual(0.15);
  });

  it("Nacht-Rim bleibt dezent (Zusatz < Basis-Rim-Stärke — kein Neon-Kontur)", () => {
    expect(BILLBOARD_RIM_STRENGTH).toBe(0.12); // Erhalt-Pin Licht-Lane
    expect(BILLBOARD_NIGHT_RIM_STRENGTH).toBeGreaterThan(0);
    expect(BILLBOARD_NIGHT_RIM_STRENGTH).toBeLessThan(BILLBOARD_RIM_STRENGTH);
    expect(BILLBOARD_NIGHT_FLOOR_TINT).toEqual([0.85, 0.95, 1.1]); // kühle Mond-Richtung
  });

  it("Pipeline-Spiegel: heller Grain bleibt unberührt (Erhalt-Check der Simulation)", () => {
    // Ein Linearwert im unangetasteten Bereich: Exposure-Gate wirkt erst > 0,28.
    expect(finalSrgb(0.045)).toBeGreaterThan(finalSrgb(0.03));
  });
});

describe("nachtsilhouette: billboardNightFloorTerm (rein, deterministisch)", () => {
  it("ist 0 im Laternenband (rimF = 0) — Erhalt-Pflicht Licht-Lane (bytegleich)", () => {
    expect(billboardNightFloorTerm(0.0, 0)).toBe(0);
    expect(billboardNightFloorTerm(0.0005, 0)).toBe(0);
    expect(billboardNightFloorTerm(0.05, 0)).toBe(0);
  });

  it("liftet nur unter dem Floor — helle Pixel exakt unverändert (0)", () => {
    expect(billboardNightFloorTerm(BILLBOARD_NIGHT_FLOOR_LUMA, 1)).toBe(0);
    expect(billboardNightFloorTerm(0.05, 1)).toBe(0);
    expect(billboardNightFloorTerm(1.0, 1)).toBe(0);
  });

  it("liftet linear bis zum Floor (∝ rimF, Randband gedämpft)", () => {
    expect(billboardNightFloorTerm(0.0, 1)).toBeCloseTo(BILLBOARD_NIGHT_FLOOR_LUMA, 10);
    expect(billboardNightFloorTerm(0.001, 1)).toBeCloseTo(BILLBOARD_NIGHT_FLOOR_LUMA - 0.001, 10);
    expect(billboardNightFloorTerm(0.0, 0.5)).toBeCloseTo(BILLBOARD_NIGHT_FLOOR_LUMA * 0.5, 10);
    expect(billboardNightFloorTerm(0.005, 0.25)).toBeCloseTo((BILLBOARD_NIGHT_FLOOR_LUMA - 0.005) * 0.25, 10);
  });

  it("ist deterministisch (gleiche Eingaben → bytegleiches Ergebnis)", () => {
    const a = billboardNightFloorTerm(0.0007, 0.8);
    const b = billboardNightFloorTerm(0.0007, 0.8);
    expect(a).toBe(b);
  });
});

describe("nachtsilhouette: billboardNightRimTerm (rein, deterministisch)", () => {
  it("ist 0 ohne Kante und im Laternenband", () => {
    expect(billboardNightRimTerm(1, 0)).toBe(0);
    expect(billboardNightRimTerm(0, 1)).toBe(0);
  });

  it("addiert NIGHT_RIM_STRENGTH an voller Kante außerhalb des Kreises", () => {
    expect(billboardNightRimTerm(1, 1)).toBeCloseTo(BILLBOARD_NIGHT_RIM_STRENGTH, 10);
    expect(billboardNightRimTerm(0.5, 1)).toBeCloseTo(BILLBOARD_NIGHT_RIM_STRENGTH * 0.5, 10);
  });
});

describe("nachtsilhouette: BILLBOARD_FRAG enthält den Fix (Quell-Pins)", () => {
  it("Floor ist an rimF gekoppelt und nutzt die gepinnte Linear-Luma", () => {
    expect(BILLBOARD_FRAG).toContain(`max(0.0, ${BILLBOARD_NIGHT_FLOOR_LUMA.toFixed(4)} - lfBaseLuma)`);
    expect(BILLBOARD_FRAG).toContain(`* vec3(${BILLBOARD_NIGHT_FLOOR_TINT.map((v) => v.toFixed(2)).join(", ")})`);
    // lfBaseLuma = Körper-Luma VOR Rim/Pools (0.2126/0.7152/0.0722).
    expect(BILLBOARD_FRAG).toContain("float lfBaseLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));");
  });

  it("Nacht-Rim ist Zusatz-Term mit eigener Stärke, Basis-Rim 0.12 unverändert", () => {
    // Vertragsänderung 2026-12-02 (Lane m11-render3d-h5-warm-saum-treant, K2):
    // der Saum ist ab jetzt GERICHTET — alle Rim-Terme hängen zusätzlich an
    // lfRimMask (nur die Lichtseite trägt Saum, K0-Schattenanteil 42-46 %).
    // Die Stärken selbst (0,06 Nachtkontur / 0,12 Basis) sind unverändert.
    expect(BILLBOARD_FRAG).toContain(`* ${BILLBOARD_NIGHT_RIM_STRENGTH} * lfRimMask;`);
    expect(BILLBOARD_FRAG).toContain("* 0.12 * lfRimMask;"); // Erhalt-Pin Licht-Lane (Wert 0,12)
  });

  it("beide Terme stehen VOR dem Pools-Branch (Floor wirkt auf die Basis, Pools unverändert drauf)", () => {
    const floorIdx = BILLBOARD_FRAG.indexOf("lfBaseLuma)");
    const poolIdx = BILLBOARD_FRAG.indexOf("if (lfWf > 0.0 || lfPzF > 0.0)");
    expect(floorIdx).toBeGreaterThan(-1);
    expect(poolIdx).toBeGreaterThan(floorIdx);
  });
});

describe("nachtsilhouette: Zielband-Simulation (K4-Tore als reine Funktion)", () => {
  // Shader + Post gespiegelt: linear col (+ Floor/Rim) → Encode pow → Grade
  // ×1.25 → Knee-Toe → Exposure-Gate (hell ×0.85, dunkel unberührt).
  const GRADE_CONTRAST = 1.25;
  const srgb = (lin: number): number => {
    const enc = Math.pow(Math.max(0, lin), 1 / 2.2);
    const graded = (enc - 0.5) * GRADE_CONTRAST + 0.5;
    let out = graded;
    if (out < 0.06) {
      const s = Math.min(1, Math.max(0, (out + 0.125) / 0.185));
      out = 0.06 * s * s;
    }
    const gate = Math.min(1, Math.max(0, (out - 0.28) / 0.05));
    return out * (1 + (0.85 - 1) * gate);
  };

  it("fast-schwarzer Körper (K1: 0,0005 linear) erreicht ≥ 0,08 sRGB bei vollem rimF", () => {
    const lifted = 0.0005 + billboardNightFloorTerm(0.0005, 1);
    expect(srgb(lifted)).toBeGreaterThanOrEqual(0.08);
  });

  it("Kontur (Basis-Rim + Nacht-Rim) trägt die Abhebung: ≥ 0,10 über BG 0,15–0,28 sRGB", () => {
    const edgeSrgb = srgb(0.0005 + (BILLBOARD_RIM_STRENGTH + BILLBOARD_NIGHT_RIM_STRENGTH));
    for (const bg of [0.15, 0.2, 0.28]) {
      expect(edgeSrgb - bg).toBeGreaterThanOrEqual(0.10);
    }
  });

  it("kein Neon: gelifteter Körper + Kontur bleibt unter 0,55 sRGB", () => {
    const bodySrgb = srgb(0.0005 + billboardNightFloorTerm(0.0005, 1));
    const edgeSrgb = srgb(0.0005 + (BILLBOARD_RIM_STRENGTH + BILLBOARD_NIGHT_RIM_STRENGTH));
    expect(bodySrgb).toBeLessThanOrEqual(0.55);
    expect(edgeSrgb).toBeLessThanOrEqual(0.55);
  });
});
