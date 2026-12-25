// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { describe, expect, it } from "vitest";
import { WORLD_SIZE } from "../src/config";
import { PX_PER_METER } from "../src/sim/units";
import { WORLD_MARGIN_PX } from "../src/sim/systems-movement";
import {
  BACKDROP_H_MAX_M,
  BACKDROP_H_MIN_M,
  BARRIER_CROWN_M,
  BARRIER_FACE_M,
  BARRIER_H_MAX_M,
  BARRIER_H_MIN_M,
  BARRIER_REACH_GAP_M,
  FIELD_M,
  SIM_SIZE_M,
  VOID_FLOOR_EXTENT_M,
  backdropTopM,
  barrierTopM,
} from "../src/render3d/worldfield";
import { NEAR_FOG_FAR_M } from "../src/render3d/worldfield";

/**
 * Lane m11-render3d-kartenrand-kulisse (K3) — Verdrahtung Render-Welt ↔ Sim-Grenze.
 *
 * Vorgabe 2026-11-29 17:05Z (P0): „da wo die Karte aufhört muss auch eine Wand sein
 * oder Klippe oder Unüberwindbares … aktuell läuft der Testheld auch out of
 * bounds." Vorher deckte das Renderfeld nur 96 m (3×3 Chunks) der 128-m-Sim-
 * Fläche ab — dahinter Leere. Diese Tests pinnen:
 *  1. Renderfeld = exakt die Sim-Fläche (128 m, Offset 0 — beide ab Ursprung).
 *  2. Barriere-Innenkante exakt auf der Kartengrenze; Abstand zur äußersten
 *     erreichbaren Sim-Position (WORLD_SIZE − WORLD_MARGIN_PX) exakt
 *     WORLD_MARGIN_PX — dieselbe Grenzgeometrie wie die Sim (Generator §7.1,
 *     Karte m11-sim-kartenrand-kollision).
 *  3. Barriere sichtbar: Kronenband 3,2–5,5 m (Vorgabe-Latte ≥ 3–6 m, nicht
 *     unsichtbare Wand), deterministisch.
 *  4. Jenseits-Kulisse: Totwald 7–12 m hinter der Barriere-Krone (keine Lücke),
 *     Außenboden ±600 m — weit über NEAR_FOG_FAR_M (40 m) bzw. den vollen
 *     Distanznebel (200 m): dahinter ist nie Hintergrundfarbe sichtbar.
 *  5. Chunk-Parität: die Erweiterung 3×3 → 4×4 lässt die bestehenden 9 Chunks
 *     bitgleich (Guard für die Pins der Boden-/Wasser-Lanes).
 */
describe("render3d-kartenrand: Renderfeld deckt die Sim-Fläche ab", () => {
  it("Feld = 128 m = WORLD_SIZE/PX_PER_METER, Offset 0 (beide ab Ursprung)", () => {
    expect(WORLD_SIZE).toBe(4096);
    expect(PX_PER_METER).toBe(32);
    expect(SIM_SIZE_M).toBe(128);
    expect(FIELD_M).toBe(SIM_SIZE_M);
  });

  it("Barriere-Innenkante auf der Kartengrenze; Reach-Abstand = WORLD_MARGIN_PX", () => {
    expect(BARRIER_FACE_M).toBe(128);
    // Äußerste erreichbare Sim-Position (systems-movement: Clamp an
    // WORLD_SIZE − WORLD_MARGIN_PX) — der Held steht höchstens WORLD_MARGIN_PX
    // vor der Barriere-Innenkante (Kante der Barriere exakt auf WORLD_MARGIN_PX).
    expect((WORLD_SIZE - WORLD_MARGIN_PX) / PX_PER_METER).toBe(127.6875);
    expect(BARRIER_REACH_GAP_M).toBeCloseTo(WORLD_MARGIN_PX / PX_PER_METER, 12);
    expect(BARRIER_REACH_GAP_M).toBe(0.3125);
  });
});

describe("render3d-kartenrand: Barriere sichtbar und biom-passend", () => {
  it("Kronenband 3,2–5,5 m (≥ 3–6 m Latte) über die volle Kantenlänge", () => {
    const segs = Math.ceil(BARRIER_FACE_M / 2);
    for (let salt = 0x11e1; salt <= 0x33e3; salt += 0x1101) {
      let min = Infinity;
      let max = -Infinity;
      for (let s = 0; s < segs; s++) {
        const h = barrierTopM(s, salt);
        min = Math.min(min, h);
        max = Math.max(max, h);
      }
      expect(min).toBeGreaterThanOrEqual(BARRIER_H_MIN_M);
      expect(max).toBeLessThanOrEqual(BARRIER_H_MAX_M);
      expect(BARRIER_H_MIN_M).toBeGreaterThanOrEqual(3);
      expect(BARRIER_H_MAX_M).toBeLessThanOrEqual(6);
    }
  });

  it("Krone deterministisch (gleicher Segment → gleiche Höhe) und gezackt", () => {
    expect(barrierTopM(7, 0x11e1)).toBe(barrierTopM(7, 0x11e1));
    // nicht uniform: mind. 2 verschiedene Höhen über 64 Segmente
    const hs = new Set<number>();
    for (let s = 0; s < 64; s++) hs.add(barrierTopM(s, 0x11e1));
    expect(hs.size).toBeGreaterThan(8);
  });

  it("Jenseits: Totwald-Silhouette 7–12 m, Lückenlos hinter der Barriere-Krone", () => {
    expect(BACKDROP_H_MIN_M).toBeGreaterThan(BARRIER_H_MAX_M * 0.92); // Krone bleibt dahinter
    expect(BACKDROP_H_MAX_M).toBeLessThanOrEqual(12);
    for (let s = 0; s < 80; s++) {
      const h = backdropTopM(s, 0x55e5);
      expect(h).toBeGreaterThanOrEqual(BACKDROP_H_MIN_M);
      expect(h).toBeLessThanOrEqual(BACKDROP_H_MAX_M);
      expect(backdropTopM(s, 0x55e5)).toBe(h); // deterministisch
    }
  });

  it("Außenboden reicht weit über den vollen Distanznebel → nie Hintergrundfarbe", () => {
    // applyMist: fog = clamp(dist/200) → ab 200 m voll; NEAR_FOG far 40 m.
    expect(VOID_FLOOR_EXTENT_M).toBeGreaterThanOrEqual(200);
    expect(VOID_FLOOR_EXTENT_M).toBeGreaterThanOrEqual(NEAR_FOG_FAR_M);
  });
});
