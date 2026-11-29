/**
 * tests/render3d-boden-licht.test.ts — Lane m11-render3d-boden-licht-zielbild (K3).
 *
 * Pinnt die K2-Hebel gegen das ZIELBILD (Dom 2026-11-29T09:45Z Punkt 2+3):
 *  - Torf-Tonziel des Bodens (TORF_TINT.tone = ZIELBILD-Messung #4f392b/#2f3326,
 *    Luminanz im Zielband 15–25 %, warm R > G > B) + 1:1-Injektion in TERRAIN_FRAG
 *  - Moos-Inseln (grünliche Ausnahme über Splat-Gewicht, Injektion gepinnt)
 *  - Laternenkreis: Radius 2,45 m, Gain 1,75, quadratischer Ease-out-Falloff
 *    (1 am Zentrum, 0 am/über dem Radius, weich — keine harte Kante), lit/unlit-
 *    Luminanz-Verhältnis ≈ ZIELBILD (2,3)
 *  - Mond-Grundtint neutral-warm (kippt das Torf-Tonziel nicht ins Blaue)
 *  - Fog/Nebel-Hebel UNANGETASTET (NEAR_FOG-Konstanten und moorNearWeight
 *    unverändert — „keine globale Nebel-/Himmel-Änderung“) und water.ts nicht
 *    berührt (FOAM_BREATH-Konstanten aus water.ts importiert und gegen diese
 *    Datei gepinnt — Wasser-Regression der worldfield-water-anim-Lane).
 *
 * Messbelege (Vorher/Nachher, Renderer-String) liegen NICHT im Repo:
 * ~/games/.evidence/m11-render3d-boden-licht-zielbild/ (Probe: scripts/m11-boden-licht-probe.mjs).
 */
import { describe, expect, it } from "vitest";
import {
  LANTERN_GROUND_MULT,
  LANTERN_SHAPE,
  lanternGroundLightTerm,
  LANTERN_GROUND_RADIUS_M,
  LANTERN_WARM_TINT,
  MOON_GROUND_TINT,
  TERRAIN_FRAG_SRC,
  TERRAIN_RAMP,
  TORF_TINT,
  lanternGroundFalloff,
  luma709,
  moorNearWeight,
  NEAR_FOG_MAX,
} from "../src/render3d/worldfield";
import { FOAM_BREATH, FOAM_BREATH_BASE } from "../src/render3d/water";

const lumaPct = (c: readonly [number, number, number]): number => luma709(c) * 100;

describe("Torf-Boden (ZIELBILD-Band unbelichtet 15–25 %, warm)", () => {
  it("Tonziel #4f392b/#2f3326 exakt aus der ZIELBILD-Messung (K1)", () => {
    expect([...TORF_TINT.tone.night]).toEqual([0.31, 0.224, 0.169]); // #4f392b
    expect([...TORF_TINT.tone.dark]).toEqual([0.184, 0.2, 0.149]); // #2f3326
  });

  it("Tonziel-Luminanz im Zielband 15–25 % und warm (R > B; night R > G)", () => {
    for (const tone of [TORF_TINT.tone.night, TORF_TINT.tone.dark]) {
      expect(lumaPct(tone)).toBeGreaterThanOrEqual(15);
      expect(lumaPct(tone)).toBeLessThanOrEqual(25);
      expect(tone[0]).toBeGreaterThan(tone[2]); // warm: R > B
    }
    // #4f392b torfig (R > G), #2f3326 oliv-torfig (G ≥ R — Moos-Patch)
    expect(TORF_TINT.tone.night[0]).toBeGreaterThan(TORF_TINT.tone.night[1]);
    expect(TORF_TINT.tone.dark[1]).toBeGreaterThanOrEqual(TORF_TINT.tone.dark[0]);
    // #4f392b ist das wärmere Ziel (#2f3326 oliv-torfig)
    expect(TORF_TINT.tone.night[0] - TORF_TINT.tone.night[2]).toBeGreaterThan(
      TORF_TINT.tone.dark[0] - TORF_TINT.tone.dark[2],
    );
  });

  it("Moos-Inseln bleiben grünliche Ausnahme (G > R), Splat-Fenster sortiert", () => {
    expect(TORF_TINT.moss[1]).toBeGreaterThan(TORF_TINT.moss[0]);
    expect(TORF_TINT.moss[1]).toBeGreaterThan(TORF_TINT.moss[2]);
    expect(TORF_TINT.mossMinWeight).toBeLessThan(TORF_TINT.mossMaxWeight);
    expect(TORF_TINT.mossMix).toBeGreaterThan(0);
    expect(TORF_TINT.mossMix).toBeLessThan(1);
  });

  it("1:1-Injektion in TERRAIN_FRAG (Tonziel, Torf-Multiplikator, Moos-Inseln, Ramp)", () => {
    expect(TERRAIN_FRAG_SRC).toContain("vec3(0.310, 0.224, 0.169)"); // tone.night
    expect(TERRAIN_FRAG_SRC).toContain("vec3(0.184, 0.200, 0.149)"); // tone.dark
    expect(TERRAIN_FRAG_SRC).toContain("vec3(1.06, 0.95, 0.78)"); // base (Fern-Pfad)
    expect(TERRAIN_FRAG_SRC).toContain("vec3(0.88, 1.02, 0.90)"); // moss
    expect(TERRAIN_FRAG_SRC).toContain("smoothstep(0.32, 0.62, vW0.z + 0.30 * vW0.w)");
    expect(TERRAIN_FRAG_SRC).toContain("mossIsl * 0.70");
    expect(TERRAIN_FRAG_SRC).toContain(`vWorld, ${TERRAIN_RAMP.mid.toFixed(2)}, ${TERRAIN_RAMP.low.toFixed(2)}`);
  });

  it("Fern-Pfad-Multiplikator und Nah-Neutralisierung gepinnt", () => {
    expect([...TORF_TINT.base]).toEqual([1.06, 0.95, 0.78]);
    expect(TERRAIN_FRAG_SRC).toContain("vec3(1.0), moorW)"); // Nahkern: Tonziel trägt die Farbe
  });
});

describe("Laternenkreis (ZIELBILD: warm, 15–20 % Bildbreite, weicher Abfall)", () => {
  it("Radius/Modulator auf Gate-Messung gepinnt (K2: 15,1 % Bildbreite; K2 bodenlicht-pool: multiplikativ statt additiv — R-Clip-Headroom)", () => {
    expect(LANTERN_GROUND_RADIUS_M).toBe(3.4); // bodenlicht-pool K2: Reskalierung 2,45→3,4 — Kontur-Ehalt unter No-Clip-Peak (Kontur-Modell rho* 0,73×, Begründung worldfield.ts/Lane-Doku)
    // Lane m11-render3d-bodenlicht-pool: der additive GAIN 1,75 clipte den
    // R-Kanal an der 8-bit-RT (linear (0.31·2.75·1.35)^2.2 ≈ 1.36 > 1) — der
    // Kern las als strukturlose Waschung (art-director FAIL 3,5 #22096).
    // Multiplikativer Modulator mit Headroom (Pin-Semantik unverändert:
    // „Verstärkung des Laternen-Terms").
    expect(LANTERN_GROUND_MULT).toBe(2.1);
    expect(LANTERN_SHAPE).toBe(0.75);
    expect(TERRAIN_RAMP.mid).toBe(1.35);
    expect(TERRAIN_RAMP.low).toBe(1.05);
  });

  it("Falloff: 1 am Zentrum, 0 am/über dem Radius, monoton fallend", () => {
    expect(lanternGroundFalloff(0)).toBe(1);
    expect(lanternGroundFalloff(LANTERN_GROUND_RADIUS_M)).toBe(0);
    expect(lanternGroundFalloff(LANTERN_GROUND_RADIUS_M + 10)).toBe(0);
    expect(lanternGroundFalloff(-1)).toBe(1); // negativ = am Zentrum
    let prev = Number.POSITIVE_INFINITY;
    for (let d = 0; d <= LANTERN_GROUND_RADIUS_M; d += 0.1) {
      const f = lanternGroundFalloff(d);
      expect(f).toBeLessThanOrEqual(prev);
      expect(f).toBeGreaterThanOrEqual(0);
      prev = f;
    }
  });

  it("Kurvenform: parabolisch-konkav (1 am Zentrum, 0 am Radius), kein Sprung", () => {
    // 1−x² fällt am Radius auf 0 und bleibt 0 (Ableitung dort −2/R ≠ 0 — der
    // TERM ist stetig, die visuelle Kante weich, weil die 40-%-Kontur weit
    // innen liegt). Gepinnt ist die Kurvenform:
    const f = (d: number) => lanternGroundFalloff(d);
    expect(f(LANTERN_GROUND_RADIUS_M / 2)).toBeCloseTo(0.75, 12); // 1−0.5²
    expect(f(LANTERN_GROUND_RADIUS_M * 0.75)).toBeCloseTo(1 - 0.5625, 12);
  });

  it("40-%-Luminanz-Kontur bleibt erhalten (multiplikativ vs. additiv, Kettenspiegel)", () => {
    // Modell: Post-Kettenspiegel (encode 1/2.2, Glow-Chroma-Knee, Grade 1.25,
    // NIGHT_EXPOSURE 0.85, Split-Warm) — bodenlicht-pool K2. Der multiplikative
    // Modulator (MULT 2.1, kein R-Clip) hat einen kleineren Peak als der
    // additiv-geclippte Term (2.75 + RT-Clip); der Radius ist entsprechend
    // reskaliert (2.45 → 3.4). Gepinnt: die 40-%-Luma-Kontur (luma ∝ Boden-
    // fläche des sichtbaren Kreises) bleibt in der Modelltiefe erhalten.
    const TONE = [0.31, 0.224, 0.169]; // TORF_TINT.tone.night
    const lumaN = (c: number[]) => { const l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; return c.map((v) => v / l); };
    const SW = lumaN([1.14, 1.02, 0.86]);
    const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const mixv = (a: number, b: number, t: number) => a + (b - a) * t;
    const chain = (light: number, lant: number) => {
      const warm = [1.02, 1.0, 0.93].map((m, i) => m + ([1.35, 1.0, 0.58][i] - m) * Math.min(1, lant * 1.4));
      let c = TONE.map((a, i) => Math.pow(Math.min(1, Math.pow(a * light * warm[i], 2.2)), 1 / 2.2));
      let l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
      const knee = ss(0.42, 0.5, l) * (1 - ss(0.55, 0.72, l));
      c = c.map((v) => l + (v - l) * (1 + 0.45 * knee));
      c = c.map((v) => Math.min(1, Math.max(0, (v - 0.5) * 1.25 + 0.5)));
      l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
      c = c.map((v) => v * mixv(1, 0.85, ss(0.28, 0.33, l)));
      l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
      c = c.map((v, i) => v * mixv(1, SW[i], ss(0.5, 0.78, l) * 0.5));
      return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    };
    const contourRho = (lightAt: (s: number) => number, R: number) => {
      for (let s = 0; s <= 1.0001; s += 0.002) {
        if (chain(lightAt(s), s) * 100 >= 40) return R * Math.sqrt(1 - s);
      }
      return 0;
    };
    const rhoOld = contourRho((s) => 1 + 1.75 * s, 2.45); // additiv (alt, geclippt)
    const rhoNew = contourRho((s) => lanternGroundLightTerm(1, s), LANTERN_GROUND_RADIUS_M);
    expect(rhoOld).toBeGreaterThan(0);
    // Kontur-Ehalt: neue Kontur ± 15 % um die alte (Modelltiefe; die absolute
    // Bildbreite misst die Probe --gate, K1-Gate „circle-kontur“).
    expect(rhoNew).toBeGreaterThanOrEqual(rhoOld * 0.85);
    expect(rhoNew).toBeLessThanOrEqual(rhoOld * 1.15);
  });

  it("lit/unlit-Luminanz-Verhältnis ≈ ZIELBILD (47 % / 21 % ≈ 2,2; Post-Kompression misst kleiner)", () => {
    const ratio = TERRAIN_RAMP.mid * lanternGroundLightTerm(1, 1) / TERRAIN_RAMP.mid *
      (luma709(LANTERN_WARM_TINT) / luma709(MOON_GROUND_TINT));
    expect(ratio).toBeGreaterThan(1.7);
    expect(ratio).toBeLessThan(2.6);
  });

  it("Shader-Injektion: Ease-out-Falloff + multiplikativer Modulator + orange Warm-Mix gepinnt", () => {
    expect(TERRAIN_FRAG_SRC).toContain("float x = min(1.0, rho / LANTERN_GROUND_R);");
    expect(TERRAIN_FRAG_SRC).toContain("return 1.0 - x * x;");
    expect(TERRAIN_FRAG_SRC).toContain("ramp * mix(1.0, LANTERN_MULT, pow(clamp(lant, 0.0, 1.0), LANTERN_SHAPE))");
    expect(TERRAIN_FRAG_SRC).toContain("vec3(1.35, 1.00, 0.58)"); // LANTERN_WARM_TINT injiziert
    expect(TERRAIN_FRAG_SRC).toContain("clamp(lant * 1.4, 0.0, 1.0)");
  });
});

describe("Mond + Nebel unangetastet (Dom: nur Boden + Laternenkreis)", () => {
  it("Mond-Grundtint neutral-leicht-warm (kein Blau-Kippen des Torf-Tonziels)", () => {
    expect([...MOON_GROUND_TINT]).toEqual([1.02, 1.0, 0.93]);
    expect(MOON_GROUND_TINT[0]).toBeGreaterThanOrEqual(MOON_GROUND_TINT[1]);
    expect(MOON_GROUND_TINT[1]).toBeGreaterThan(MOON_GROUND_TINT[2]);
    expect(TERRAIN_FRAG_SRC).toContain("vec3(1.02, 1.00, 0.93)");
  });

  it("Nah-Nebel-Hebel unverändert (keine globale Nebel-Änderung)", () => {
    expect(NEAR_FOG_MAX).toBe(0.38);
    expect(moorNearWeight(0)).toBe(1);
    expect(moorNearWeight(100)).toBe(0);
    expect(TERRAIN_FRAG_SRC).toContain("NEAR_FOG_MAX");
  });

  it("Wasser-Hebel der worldfield-water-anim-Lane unberührt (water.ts Konstanten)", () => {
    // Regression-Anker: diese Lane fasst water.ts NICHT an — die Foam-Atem-
    // Konstanten (worldfield-water-anim K2) bleiben exakt stehen, und
    // worldfield.ts bindet sie weiterhin als Import (kein Duplikat).
    expect(FOAM_BREATH_BASE).toBe(0.78);
    expect(FOAM_BREATH).toBe(0.3);
    // Injektion in WATER_FRAG ist zur Laufzeit evaluiert (Template) — der Pin
    // auf die water.ts-Exporte genügt als Regression-Anker.
  });
});
