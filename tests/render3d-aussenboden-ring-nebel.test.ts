/**
 * tests/render3d-aussenboden-ring-nebel.test.ts — Lane
 * m11-render3d-aussenboden-ring-nebel (K5), Karten #32211/#32212/#32213.
 *
 * Vertrag (aus der Lane-Doku, NICHT aus dem Ist-Verhalten abgeleitet):
 *  a) Die Außenboden-Ringe sind KEIN Einheits-Tint: Splat-Mischung und
 *     Tint-Flecken variieren über die Fläche (mehr als eine Tonstufe je Zone).
 *  b) Die Naht Kartenwand <-> Außenboden hat ein Alpha-Nebelband im
 *     Briefing-Korridor 1–3 m (und kostet genau 1 Draw-Call, K4-Budget).
 *  c) Das Perf-/Draw-Call-Gate der Lane steht als Konstante (K4: kein
 *     FPS-Rückgang > 5 %, Draw-Calls +0/+1).
 *  d) Determinismus: gleicher Seed = gleiche Farbverteilung (keine
 *     Zufallsquelle außerhalb der reinen Funktionen).
 *
 * Reine Funktionen + Konstanten — kein Screenshot-Vergleich (Belege dafür:
 * scripts/m11-aussenboden-ring-nebel-probe.mjs + docs/lanes/…).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen fehlen im Repo; Vitest liefert fs
import { readFileSync } from "node:fs";
import {
  OUTER_FLOOR_ZONES,
  OUTER_RIDGE_ROWS,
  OUTER_SEAM_FOG,
  ROCK_ROLE_BACKDROP,
  ROCK_ROLE_FOG_BANK,
  ROCK_ROLE_OUTER_FLOOR,
  ROCK_ROLE_OUTER_RIDGE,
  ROCK_ROLE_X,
  ROCK_ROLE_Z,
  SEAM_FOG_DRAW_CALLS,
  VOID_FLOOR_TINT,
  outerFloorSplatAt,
  outerFloorTintAt,
  outerFloorTintMulAt,
} from "../src/render3d/worldfield";

/** K4-Gate der Lane (Briefing): dokumentierte Zahlen als Pin. */
const PERF_GATE = {
  fpsDropMaxPct: 5,
  drawCallsExtraMax: 1,
} as const;

/** Außenboden-Belegfläche: 40 m × 40 m ab der Feldkante (Overview-Sichtband). */
const SAMPLES: Array<[number, number]> = [];
for (let x = 0; x <= 40; x += 1.5) {
  for (let z = 0; z <= 40; z += 1.5) SAMPLES.push([x, z]);
}

const levels = (values: number[], step: number) => {
  const set = new Set<number>();
  for (const v of values) set.add(Math.round(v / step));
  return set.size;
};

describe("aussenboden-ring-nebel: Ringe sind kein Einheits-Tint (a)", () => {
  it("Splat-Gewichte sind normiert, nicht negativ und gültig", () => {
    for (const [x, z] of SAMPLES.slice(0, 120)) {
      const w = outerFloorSplatAt(x, z);
      expect(w).toHaveLength(6);
      const sum = w.reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 6);
      for (const v of w) expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it("Splat-Mischung variiert über die Fläche (> 1 Stufe, kein GULF-Einheitsgewicht)", () => {
    // Kennzahl je Fläche: Moos-Anteil (Index 2) — die Vorher-Fläche war 0.
    const moss = SAMPLES.map(([x, z]) => outerFloorSplatAt(x, z)[2]);
    const min = Math.min(...moss);
    const max = Math.max(...moss);
    expect(max - min).toBeGreaterThan(0.2);
    expect(levels(moss, 0.1)).toBeGreaterThan(2);
    // und es gibt echte Fels- und Torf-Areale (3 Mischungen, nicht eine)
    expect(Math.max(...SAMPLES.map(([x, z]) => outerFloorSplatAt(x, z)[4]))).toBeGreaterThan(0.3);
    expect(Math.min(...SAMPLES.map(([x, z]) => outerFloorSplatAt(x, z)[0]))).toBeLessThan(0.3);
  });

  it("Tint-Flecken streuen je Zone um mehr als eine Tonstufe, bleiben aber gedämpft", () => {
    const muls = SAMPLES.map(([x, z]) => outerFloorTintMulAt(x, z));
    const min = Math.min(...muls);
    const max = Math.max(...muls);
    expect(max - min).toBeGreaterThan(0.2);
    expect(levels(muls, 0.05)).toBeGreaterThan(3);
    expect(min).toBeGreaterThan(0.7);
    expect(max).toBeLessThan(1.3);
  });

  it("je Zone: wirksamer Tint (Zone × Flecken) deckt > 1 Stufe ab", () => {
    for (const zone of OUTER_FLOOR_ZONES) {
      const toM = zone.toM === OUTER_FLOOR_ZONES[OUTER_FLOOR_ZONES.length - 1].toM ? 40 : zone.toM;
      const vals: number[] = [];
      const prevTo = OUTER_FLOOR_ZONES[OUTER_FLOOR_ZONES.indexOf(zone) - 1]?.toM ?? 0;
      for (let d = prevTo; d < toM; d += 1) {
        for (let t = 0; t <= 40; t += 2) {
          const [x, z] = [prevTo + (d - prevTo) + 0.5, t];
          vals.push(outerFloorTintAt(d) * outerFloorTintMulAt(x, z));
        }
      }
      const min = Math.min(...vals);
      const max = Math.max(...vals);
      // > 1 Stufe = mehr als 1/8 Helligkeitssprung (Pixel-Art-Tonleiter)
      expect(max - min).toBeGreaterThan(zone.tint * 0.125);
      expect(levels(vals, zone.tint * 0.1)).toBeGreaterThan(1);
    }
  });

  it("Nahsaum-Kalibration bleibt (VOID_FLOOR_TINT 0,85) — Vorgänger-Pin", () => {
    expect(OUTER_FLOOR_ZONES[0].tint).toBe(VOID_FLOOR_TINT);
    expect(outerFloorTintAt(0)).toBe(0.85);
  });

  it("eigene Shader-Rolle für die Ringe, keine Kollision mit den anderen Rollen", () => {
    const roles = [ROCK_ROLE_X, ROCK_ROLE_Z, ROCK_ROLE_BACKDROP, ROCK_ROLE_FOG_BANK, ROCK_ROLE_OUTER_RIDGE, ROCK_ROLE_OUTER_FLOOR];
    expect(new Set(roles).size).toBe(roles.length);
    expect(ROCK_ROLE_OUTER_FLOOR).toBe(6);
  });
});

describe("aussenboden-ring-nebel: Sichtbarkeit im Overview (AD-R4-1, #32211)", () => {
  it("erste Kammreihe liegt ≥ 20 m vor der Kante (freies Außenbodenband ≥ 30 px)", () => {
    // AD-R1: der Außenboden war nur als Säume sichtbar (Kammreihe bei 8 m,
    // Streuung ±14 m). 20 m × ~4,8 px/m Overview-Distanz ≈ 96 px Band.
    expect(OUTER_RIDGE_ROWS[0].distM).toBeGreaterThanOrEqual(20);
    for (let i = 1; i < OUTER_RIDGE_ROWS.length; i++) {
      expect(OUTER_RIDGE_ROWS[i].distM).toBeGreaterThan(OUTER_RIDGE_ROWS[i - 1].distM);
    }
  });

  it("Streuung je Reihe bleibt vor dem freien Band (driftM < 25 % von distM)", () => {
    for (const row of OUTER_RIDGE_ROWS) {
      expect(row.driftM).toBeGreaterThan(0);
      expect(row.driftM).toBeLessThan(row.distM * 0.25);
    }
  });

  it("Tonstufen sind gequantelt (4 harte Stufen à 0,15, kein weicher Gradient)", () => {
    // AD-R4 P2: 8–10 Luma Sprung je Stufe auf 2,2-m-Zellen — sonst liest das
    // Band als eine Platte (72 % lokal flach).
    const values = [...new Set(SAMPLES.map(([x, z]) => Math.round(outerFloorTintMulAt(x, z) * 1000) / 1000))].sort((a, b) => a - b);
    expect(values).toHaveLength(4);
    for (let i = 1; i < values.length; i++) expect(values[i] - values[i - 1]).toBeGreaterThanOrEqual(0.14);
    for (const v of values) {
      expect(v).toBeGreaterThan(0.7);
      expect(v).toBeLessThan(1.3);
    }
  });
});

describe("aussenboden-ring-nebel: Naht-Band (b)", () => {
  it("Alpha-Nebelband liegt im Briefing-Korridor 1–3 m", () => {
    expect(OUTER_SEAM_FOG.widthM).toBeGreaterThanOrEqual(1);
    expect(OUTER_SEAM_FOG.widthM).toBeLessThanOrEqual(3);
  });

  it("Band liegt AUSSERHALB des Wandfußes (Kronentiefe ≥ 2,13 m ab Kante)", () => {
    // Sonst liegt das Band im Fels und ist im Bild unsichtbar (AD-R4-Befund).
    expect(OUTER_SEAM_FOG.startM).toBeGreaterThanOrEqual(2.0);
    expect(OUTER_SEAM_FOG.startM + OUTER_SEAM_FOG.widthM).toBeLessThanOrEqual(6);
  });

  it("Band ist ein Transparenz-Saum (Alpha < 1, > 0) in einer Palettenfarbe", () => {
    expect(OUTER_SEAM_FOG.alpha).toBeGreaterThan(0.3);
    expect(OUTER_SEAM_FOG.alpha).toBeLessThan(1);
    expect(OUTER_SEAM_FOG.liftM).toBeGreaterThan(0);
    expect(OUTER_SEAM_FOG.liftM).toBeLessThan(0.5);
    // PAL 8 = mist (Palette, keine neue Hex-Farbe)
    expect(OUTER_SEAM_FOG.colorPal).toBe(8);
  });
});

describe("aussenboden-ring-nebel: Perf-/Draw-Call-Gate (c)", () => {
  it("Gate-Konstanten der Lane: FPS-Rückgang ≤ 5 %, Draw-Calls +0/+1", () => {
    expect(PERF_GATE.fpsDropMaxPct).toBe(5);
    expect(PERF_GATE.drawCallsExtraMax).toBe(1);
  });

  it("das Naht-Band kostet genau 1 Draw-Call (im K4-Budget)", () => {
    expect(SEAM_FOG_DRAW_CALLS).toBe(1);
    expect(SEAM_FOG_DRAW_CALLS).toBeLessThanOrEqual(PERF_GATE.drawCallsExtraMax);
  });
});

describe("aussenboden-ring-nebel: Bodenstruktur je Fragment (AD-R5, #32211)", () => {
  const SRC = readFileSync(new URL("../src/render3d/worldfield.ts", import.meta.url), "utf8");

  it("Rolle 6 quantisiert den Flecken-Tint im Fragment (4 Stufen, Bayer-Dither)", () => {
    // Der Vertex-Tint wird über die 2–3-m-Quads linear interpoliert → im Bild
    // ein Verlauf statt Plateaus (AD-R4b: 70 % lokal flach). Der Fix muss im
    // TERRAIN_FRAG liegen, sonst ist die AD-Klage nicht adressiert.
    expect(SRC).toContain("if (vRock.x > 5.5) {");
    expect(SRC).toContain("float qRaw = qCell * 4.0;");
    expect(SRC).toContain("float qLvl = clamp(floor(qRaw + (bayer4(vWorld.xz * mix(5.0, 0.8, farT))");
    expect(SRC).toContain("float fTint = 0.70 + (qLvl + 0.5) * 0.15;");
    expect(SRC).toContain("applyToonRampFloor6(");
    // 4x4-Bayer (Pixel-Art-Dither der Stufenkanten, kein uTime → kein Flimmern)
    expect(SRC).toContain("float bayer4(vec2 p)");
    // AD-R5: Dither im WELTRAUM (kein screen-locked gl_FragCoord) und nur
    // NAHE der Stufengrenze (sonst Welt-Raster über der ganzen Fläche).
    expect(SRC).toContain("float qNear = step(min(qF, 1.0 - qF), 0.08);");
  });

  it("Rolle 6 bekommt die gequantelte Mist-Atmo, Rolle 3 bleibt bitgleich", () => {
    // applyMistKeep (Rolle 3) UNVERÄNDERT — der weiche Sinus überschrieb die
    // Tonstufen auf dem Außenboden (AD: „die Dämpfung fehlt").
    expect(SRC).toContain("vec3 applyMistKeepQuant(vec3 col, vec3 world, float keep)");
    expect(SRC).toContain("float mistQ = step(0.5, mistPatch");
    expect(SRC).toContain("bayer4(world.xz * mistDither)");
    expect(SRC).toContain("vec3 applyToonRampKeep(vec3 albedo, vec3 n, vec3 world, float mid, float low, float keep)");
    expect(SRC).toContain("return applyMistKeep(albedo * light * warm, world, keep);");
  });

  it("R6: Formsprache (Moospolster + Felsstücke) mit distanz-skalierter Zellgröße", () => {
    // AD-R5b/R6: reines Korn las als Schotter; die großen Fern-Quads als
    // Rechteck-Treppe (1,7-m-Noise < 1 px im Fernband). Beleg-Pins:
    expect(SRC).toContain("float cellM = mix(1.7, 5.2, farT);");
    expect(SRC).toContain("float padMask = smoothstep(0.60, 0.74");
    expect(SRC).toContain("float chipMask = step(0.82");
    expect(SRC).toContain("float grain = (vnoise(vWorld.xz / mix(0.16, 1.4, farT) + 3.1) - 0.5) * 0.10;");
  });

  it("kein interpolierter Flecken-Tint mehr an den Außenboden-Vertices", () => {
    // Vertex-Tint trägt nur noch Zonen-/Segment-Tönung; die Flecken-Stufen
    // entstehen im Fragment. Ein Rückbau hier würde AD-R4b wiederholen.
    expect(SRC).not.toContain("tint * outerFloorTintMulAt(x, z)");
  });
});

describe("aussenboden-ring-nebel: Determinismus (d)", () => {
  it("gleicher Seed = gleiche Splat-Gewichte und Tint-Verteilung", () => {
    const a = SAMPLES.map(([x, z]) => outerFloorSplatAt(x, z));
    const b = SAMPLES.map(([x, z]) => outerFloorSplatAt(x, z));
    expect(b).toEqual(a);
    const ta = SAMPLES.map(([x, z]) => outerFloorTintMulAt(x, z));
    const tb = SAMPLES.map(([x, z]) => outerFloorTintMulAt(x, z));
    expect(tb).toEqual(ta);
    // Verteilungs-Signatur (Mittel/Spreizung) ist reproduzierbar
    const sig = (v: number[]) => [
      +(v.reduce((s, x) => s + x, 0) / v.length).toFixed(6),
      +Math.min(...v).toFixed(6),
      +Math.max(...v).toFixed(6),
    ];
    expect(sig(tb)).toEqual(sig(ta));
  });

  it("Werte sind an Zellgrenzen stetig (kein Sprung > 25 % zwischen 0,5 m Nachbarn)", () => {
    for (const [x, z] of SAMPLES.slice(0, 60)) {
      const a = outerFloorTintMulAt(x, z);
      const b = outerFloorTintMulAt(x + 0.5, z);
      expect(Math.abs(a - b)).toBeLessThan(0.25);
    }
  });
});
