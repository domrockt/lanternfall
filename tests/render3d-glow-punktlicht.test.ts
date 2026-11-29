/**
 * tests/render3d-glow-punktlicht.test.ts — Lane m11-render3d-glow-punktlicht.
 *
 * Pins auf die beiden Folge-Karten der Ambient-Life-Lane:
 *
 * K2 (details.ts): Blink-Boden 0.45 (art-director R2-Empfehlung: 0.3 las den
 *   AUS-Zustand matt-braun, nur 1 Tier im Ufer-Still sofort lesbar) —
 *   (a) GLOW_FLOOR = 0.45, im GLOW_VERT-Source gepinnt;
 *   (b) fireflyGlow(t, ph) bleibt in [GLOW_FLOOR, 1], deterministisch und
 *       stetig (keine Sprünge);
 *   (c) AUS-Tönung wärmer: fireflyTint(GLOW_FLOOR) = (1, 0.70, 0.38) — R voll,
 *       B am tiefsten (Glut-Richtung), im AN-Zustand unverändert die
 *       R1-Tönung (1, 0.85, 0.55); GLOW_FRAG-Source enthält die Mischung.
 *
 * Determinismus-Vertrag (Ambient-Life-Lane, unverändert): alles reine
 * Funktionen aus t + Welt-Hash-Phase — gleicher Tick ⇒ gleicher Wert.
 *
 * DetailLayer braucht kein 2D-Canvas (Atlas = reines Uint8Array), aber der
 * Modul-Graph zieht worldfield/preview-Imports → document-Stub wie im
 * ambient-life-Test.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  FIREFLY_COUNT,
  GLOW_FLOOR,
  GLOW_FRAG,
  GLOW_VERT,
  detailSwayPhase,
  fireflyGlow,
  fireflyTint,
  makeFireflies,
} from "../src/render3d/details";

beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
  });
});

describe("K2: Blink-Boden 0.45 + wärmere AUS-Tönung", () => {
  it("GLOW_FLOOR ist 0.45 und steht im Vertex-Shader-Source", () => {
    expect(GLOW_FLOOR).toBe(0.45);
    expect(GLOW_VERT).toContain("0.450");
    expect(GLOW_VERT).toContain("0.550 * pulse * pulse");
  });

  it("fireflyGlow bleibt in [GLOW_FLOOR, 1] — nie tiefer als der Boden", () => {
    for (let t = 0; t < 20; t += 0.05) {
      for (const ph of [0, 1.3, 2.9, 5.1]) {
        const g = fireflyGlow(t, ph);
        expect(g).toBeGreaterThanOrEqual(GLOW_FLOOR - 1e-9);
        expect(g).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });

  it("fireflyGlow ist deterministisch und stetig (keine Sprünge)", () => {
    // deterministisch: gleiche Eingaben ⇒ bitgleicher Wert
    expect(fireflyGlow(7.25, detailSwayPhase(48.2, 47.1)))
      .toBe(fireflyGlow(7.25, detailSwayPhase(48.2, 47.1)));
    // stetig: benachbarte Zeitpunkte springen nicht über 0.05
    for (const ph of [0, 2.2, 4.9]) {
      let prev = fireflyGlow(0, ph);
      for (let t = 0.01; t < 12; t += 0.01) {
        const g = fireflyGlow(t, ph);
        expect(Math.abs(g - prev)).toBeLessThan(0.05);
        prev = g;
      }
    }
  });

  it("AUS-Zustand tönt wärmer (R2: matt-braun weg), AN-Zustand = R1-Tönung", () => {
    const off = fireflyTint(GLOW_FLOOR);
    expect(off[0]).toBeCloseTo(1.0, 5); // R voll — Glut-Richtung
    expect(off[1]).toBeCloseTo(0.7, 5);
    expect(off[2]).toBeCloseTo(0.38, 5); // B am tiefsten
    const on = fireflyTint(1);
    expect(on[0]).toBeCloseTo(1.0, 5);
    expect(on[1]).toBeCloseTo(0.85, 5); // unverändert zur R1-Tönung
    expect(on[2]).toBeCloseTo(0.55, 5);
    // G und B steigen monoton mit dem Glow (wärmer = duster unten)
    for (let g = GLOW_FLOOR; g < 1; g += 0.01) {
      expect(fireflyTint(g + 0.01)[1]).toBeGreaterThanOrEqual(fireflyTint(g)[1] - 1e-9);
      expect(fireflyTint(g + 0.01)[2]).toBeGreaterThanOrEqual(fireflyTint(g)[2] - 1e-9);
    }
    // Source enthält die Mischung mit den gepinnten Endpunkten UND die
    // sRGB-Intensität (K2-Korrektur: toLinear nur auf die Farbe)
    expect(GLOW_FRAG).toContain("mix(vec3(1.00, 0.70, 0.38), vec3(1.00, 0.85, 0.55)");
    expect(GLOW_FRAG).toContain("toLinear(warm) * vGlow");
  });

  it("Regalstand Ambient-Life bleibt: 15 Glühwürmchen (Korridor 8–15), Phase aus Welt-Hash", () => {
    const flies = makeFireflies();
    expect(flies.length).toBeGreaterThanOrEqual(8);
    expect(flies.length).toBeLessThanOrEqual(15);
    expect(FIREFLY_COUNT).toBe(15);
    // gleicher Aufruf ⇒ bitgleiche Platzierung (Build-Zeit, kein Zufall)
    expect(makeFireflies().map((f) => `${f.x},${f.y}`)).toEqual(flies.map((f) => `${f.x},${f.y}`));
  });
});
