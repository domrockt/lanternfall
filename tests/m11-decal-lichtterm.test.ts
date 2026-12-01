/**
 * tests/m11-decal-lichtterm.test.ts — Lane m11-render3d-decal-lichtterm (K1/K3).
 *
 * Vertrag (kein Ist-Verhalten, sondern das SOLL aus dem Briefing):
 *  1. Der Lichtterm ist EIN Mond-/Hemisphaeren-Anteil: flache Stempel werden
 *     so weit getragen wie der Boden daneben (Toon-Stufe "low", d = 0,3),
 *     aufrechte Halme deutlich schwächer (Gate G3: −10 %…+15 % Luma).
 *  2. Der Term ist deterministisch: nur Uniforms (uLightDir/uLampPos/fog/vWorld)
 *     — kein uTime, kein Hash, kein Zufall.
 *  3. Der Laternenkreis wird NICHT mit aufgehellt: Maske 0 innerhalb
 *     LANTERN_GROUND_RADIUS_M, 1 ab dem Laternen-Reaktionsradius.
 *  4. Grenz-Pins der drei Luma-Gates (K0-Baseline → K2-Nachher): außen
 *     ≥ +6 Luma in ≥ 60 % der Stichproben, innen ±1, Pilzlicht ±1.
 *  5. Der Pilzlicht-Pfad (Sprite 6, isMush) bleibt unverändert.
 *  6. Fremde Claims unangetastet (Quell-Grep + best-effort git diff):
 *     lights.ts, worldfield.ts, terrain.ts.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { execSync } from "node:child_process";
// @ts-ignore
import { readFileSync } from "node:fs";
// @ts-ignore
import { resolve } from "node:path";

declare const __dirname: string;
import {
  DECAL_MOON_AMBIENT,
  DECAL_MOON_BRIGHT_FROM,
  DECAL_MOON_BRIGHT_TO,
  DECAL_MOON_DIFFUSE,
  DECAL_MOON_UPRIGHT_SCALE,
  DETAIL_FRAG,
  decalBrightTaper,
  decalMoonAmount,
} from "../src/render3d/details";
import { LANTERN_GROUND_RADIUS_M, MOON_GROUND_TINT } from "../src/render3d/worldfield";
import { PROP_LANTERN_REACTION_RADIUS_M } from "../src/render3d/materials";

/** Mondrichtung zur Laufzeit (lights.ts MOON_DIR; Uniform uLightDir). */
const MOON_DIR: readonly [number, number, number] = [-0.8, 0.3, -0.52];

const enc = (v: number) => Math.round(255 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2));
const toLinear = (v: number) => Math.pow(v / 255, 2.2);
const dec = (lin: number) => 255 * Math.pow(Math.max(0, lin), 1 / 2.2);

describe("K1: Mond-Term — flach vs. aufrecht, Herkunft", () => {
  it("flacher Stempel liegt in der Boden-Toon-Stufe (dot ≈ 0,30) und ist > 0", () => {
    const flat = decalMoonAmount(true, MOON_DIR);
    const dot = 0.3 / Math.hypot(...MOON_DIR);
    expect(flat).toBeCloseTo(DECAL_MOON_AMBIENT + DECAL_MOON_DIFFUSE * dot, 6);
    expect(flat).toBeGreaterThan(0.05);
    expect(flat).toBeLessThan(0.08);
  });

  it("aufrechter Halm ist welterfest (nur Mondrichtung) und deutlich schwächer", () => {
    const up = decalMoonAmount(false, MOON_DIR);
    const flat = decalMoonAmount(true, MOON_DIR);
    expect(up).toBeGreaterThan(0);
    // Gate G3 (max +15 %): der Halm-Anteil bleibt < 1/10 des Stempel-Anteils.
    expect(up).toBeLessThan(flat / 10);
    // Kamera-/windunabhängig: gleiche Mondrichtung → gleicher Wert.
    expect(decalMoonAmount(false, [...MOON_DIR])).toBeCloseTo(up, 12);
    // Eine andere Mondrichtung ändert den Halm-Wert (echter Term, keine Konstante).
    expect(Math.abs(decalMoonAmount(false, [0, 1, 0]) - up)).toBeGreaterThan(1e-5);
  });

  it("Tint kommt aus MOON_GROUND_TINT (Boden daneben), nicht aus einer freien Farbe", () => {
    expect(MOON_GROUND_TINT).toHaveLength(3);
    const glslTint = MOON_GROUND_TINT.map((v) => v.toFixed(2)).join(", ");
    expect(DETAIL_FRAG).toContain(`vec3(${glslTint})`);
  });
});

describe("K1: Laternenkreis-Maske (keine Doppel-Aufhellung)", () => {
  it("Maske 0 bis zum sichtbaren Kreis, 1 ab dem Reaktionsradius", () => {
    // GLSL smoothstep(a,b,d) mit a = LANTERN_GROUND_RADIUS_M, b = Reaktionsradius.
    const a = LANTERN_GROUND_RADIUS_M;
    const b = PROP_LANTERN_REACTION_RADIUS_M;
    const mask = (d: number) => {
      const t = Math.min(1, Math.max(0, (d - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    expect(mask(a)).toBe(0);
    expect(mask(a - 0.5)).toBe(0);
    expect(mask(b)).toBe(1);
    expect(mask(b + 2)).toBe(1);
    expect(mask((a + b) / 2)).toBeCloseTo(0.5, 6);
    // Die Shader-Quelle nutzt genau diese zwei Quellen (SSOT, keine Zahlenkopie).
    expect(DETAIL_FRAG).toContain(`smoothstep(${a.toFixed(2)}, ${b.toFixed(2)}, lampD)`);
  });

  it("Pilzlicht (Sprite 6) ist vom Mond-Term ausgeschlossen", () => {
    expect(DETAIL_FRAG).toMatch(/moonTerm[\s\S]*?\(1\.0 - isMush\)/);
    // Emissive-Pfad unverändert: eigener Boost bleibt.
    expect(DETAIL_FRAG).toContain("col = mix(col, col * 1.1, isMush);");
    expect(DETAIL_FRAG).toContain("step(5.5, vSprite) * step(vSprite, 6.5)");
  });
});

describe("K1: Determinismus (gleicher Tick → gleiches Bild)", () => {
  it("der Mond-/Laternen-Term enthält kein uTime/fract(sin/random", () => {
    const start = DETAIL_FRAG.indexOf("vec3 mdir");
    const end = DETAIL_FRAG.indexOf("gl_FragColor");
    const term = DETAIL_FRAG.slice(start, end);
    expect(start).toBeGreaterThan(0);
    expect(term.length).toBeGreaterThan(100);
    expect(term).not.toContain("uTime");
    expect(term).not.toContain("fract(sin");
    expect(term).not.toContain("hash");
  });
});

describe("K2-Grenzen: drei Luma-Gates (K0-Baseline → Term)", () => {
  /** Nachher-Luma eines Decal-Pixels: linear = Basis + Mond-Term·Maske·(1-fog)·Tint. */
  const afterLuma = (baselineDisplay: number, flat: boolean, lampMask: number, fog = 0) => {
    const amt = decalMoonAmount(flat, MOON_DIR);
    const tint = (MOON_GROUND_TINT[0] + MOON_GROUND_TINT[1] + MOON_GROUND_TINT[2]) / 3;
    return dec(toLinear(baselineDisplay) + amt * tint * lampMask * (1 - fog));
  };

  it("G1 außen (Laterne fern, Maske 1): Decal ≥ Boden + 6 Luma", () => {
    const ground = 65.64; // K0-Baseline, 640×360 game, out-Gruppe
    const decal = 29.23; // K0-Baseline, flache Decals
    expect(afterLuma(decal, true, 1) - ground).toBeGreaterThanOrEqual(6);
    // Auch das dunkelste Sprite (Riss, 25,3) liegt über dem Gate.
    expect(afterLuma(25.28, true, 1) - ground).toBeGreaterThanOrEqual(6);
  });

  it("G2 innen (Laterne nah, Maske 0): ±1 Luma gegen VORHER", () => {
    const inside = 51.65; // K0-Baseline innen
    expect(Math.abs(afterLuma(inside, true, 0) - inside)).toBeLessThanOrEqual(1);
  });

  it("G3 Halme bleiben im Band (≤ +15 % relativ)", () => {
    for (const base of [52.18, 55.8]) {
      const pct = ((afterLuma(base, false, 1) - base) / base) * 100;
      expect(pct).toBeGreaterThanOrEqual(-10);
      expect(pct).toBeLessThanOrEqual(15);
    }
  });

  it("G4 Pilzlicht unverändert (Term × 0) und G7 Nebelferne gedämpft", () => {
    const mush = 217.59;
    expect(afterLuma(mush, true, 1 * 0)).toBeCloseTo(mush, 6);
    // (1-fog) ist im Shader-Term vorhanden → ferner Nebel bleibt neblig.
    expect(DETAIL_FRAG).toContain("(1.0 - fog)");
  });
});

describe("AD-R1: luma-abhaengige Daempfung (keine Leuchtspaene)", () => {
  it("dunkle Decals voll, helle Albedos ohne Mond-Term", () => {
    // Riss/Pfuetze-Koerper (~25-43 display) → voller Term.
    expect(decalBrightTaper(Math.pow(29 / 255, 2.2))).toBeCloseTo(1, 6);
    expect(decalBrightTaper(DECAL_MOON_BRIGHT_FROM)).toBeCloseTo(1, 6);
    // Knochen/Schiefer (~175 display) → gar kein zusaetzliches Licht.
    expect(decalBrightTaper(Math.pow(175 / 255, 2.2))).toBe(0);
    expect(decalBrightTaper(DECAL_MOON_BRIGHT_TO)).toBe(0);
    // monoton fallend zwischen den beiden Quellen-Grenzen.
    expect(decalBrightTaper((DECAL_MOON_BRIGHT_FROM + DECAL_MOON_BRIGHT_TO) / 2)).toBeCloseTo(0.5, 6);
  });

  it("Shader nutzt dieselbe Daempfung vor dem Term", () => {
    expect(DETAIL_FRAG).toContain(
      `smoothstep(${DECAL_MOON_BRIGHT_FROM.toFixed(2)}, ${DECAL_MOON_BRIGHT_TO.toFixed(2)}, ownLum)`,
    );
    expect(DETAIL_FRAG).toMatch(/moonTerm[\s\S]*brightTaper/);
  });
});

describe("K3: fremde Claims unangetastet", () => {
  const root = resolve(__dirname, "..");
  const read = (p: string) => readFileSync(resolve(root, p), "utf8");

  it("lights.ts / worldfield.ts / terrain.ts tragen keine Marke dieser Lane", () => {
    for (const f of ["src/render3d/lights.ts", "src/render3d/worldfield.ts", "src/render3d/terrain.ts"]) {
      expect(read(f)).not.toContain("decal-lichtterm");
    }
  });

  it("best-effort git diff: die drei Dateien sind nicht in diesem Branch-Diff", () => {
    // Warum die Scope-Pruefung (01.12.): Diese Assertion war der Claim-Schutz der
    // Lane m11-render3d-decal-lichtterm (0dec2f37b, Merge 4c42c8f83). Als geteilter
    // Repo-Test ist "nicht im Diff gegen main" aber positionsabhaengig: auf main ist
    // der Diff leer, in JEDER anderen Lane, die worldfield.ts/terrain.ts legitim
    // aendert, wurde sie falsch rot (belegt: Lane m11-worldgen-weltkachel-4m-satz
    // 6056/6057, mit --exclude 6056/6056). Deshalb wertet sie nur auf dem Branch der
    // urspruenglichen Lane aus; der Grep oben ("keine Marke dieser Lane") bleibt auf
    // jedem Branch aktiv und ist der ortsunabhaengige Claim-Schutz.
    const branch = (() => {
      try {
        return execSync("git branch --show-current", { cwd: root, encoding: "utf8" }).trim();
      } catch {
        return ""; // detached HEAD / kein git -> Diff-Pruefung nicht auswerten
      }
    })();
    if (!branch.includes("decal-lichtterm")) return;
    let files: string[] = [];
    try {
      const base = execSync("git merge-base main HEAD", { cwd: root, encoding: "utf8" }).trim();
      files = execSync(`git diff --name-only ${base} HEAD`, { cwd: root, encoding: "utf8" })
        .split("\n")
        .filter(Boolean);
    } catch {
      files = []; // main/merge-base nicht vorhanden (z. B. flacher Klon) → Grep oben gilt.
    }
    if (files.length === 0) return;
    // lights.ts ist seit 2026-12-01 (Lane m11-render3d-fx-licht-ssot-rest,
    // claims.json) claimfrei und wird dort legitim geändert (WISP/Glint an die
    // FX-Licht-SSOT) — der Claim dieser Lane umfasste nur worldfield/terrain.
    for (const f of ["src/render3d/worldfield.ts", "src/render3d/terrain.ts"]) {
      expect(files, `${f} darf nicht im Lane-Diff sein`).not.toContain(f);
    }
  });
});
