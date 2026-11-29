/**
 * Tests für die Schweber-Prop-Rezepte (m11-proc-anim-schweber, Klasse 5/6 der
 * 13 Nicht-Humanoide): wisp + horror OHNE Rig mit prozeduraler Hover-Spec
 * (procHover — Hover-Bob, KEIN Bodenkontakt).
 * Rezepte: assets/recipes/enemies/{wisp,horror}-prop.json
 * Muster/Konstanten (nur gelesen): assets/world/prop-set.ts, tests/slime-mudling-proc.test.ts
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_PROP_TRIANGLES, MAX_TREE_TRIANGLES, SHADOW_HEIGHT_M } from "../assets/world/prop-set";
import { C, PAL } from "../src/palette";

interface FloaterRecipe {
  id: string;
  label: string;
  source: string;
  class: string;
  rig: string;
  triangleBudget: number;
  heightM: number;
  castsShadow: boolean;
  texelDensity: number;
  parts: {
    name?: string;
    shape: string;
    sizeM: [number, number, number];
    offsetM: [number, number, number];
    colorRole: string;
  }[];
  animation: {
    kind: string;
    note: string;
    frames: number;
    fps: number;
    hoverM: number;
    bodyBobM: number[];
    bobAmplitudeM: number;
    bobPhaseDeg: Record<string, number>;
  };
}

function load(name: string): FloaterRecipe {
  // @ts-ignore — s. o.
  return JSON.parse(readFileSync(new URL(`../assets/recipes/enemies/${name}`, import.meta.url), "utf8")) as FloaterRecipe;
}

const wisp = load("wisp-prop.json");
const horror = load("horror-prop.json");

/** Dreiecksschätzung wie in prop-set/forgeNotes: Box 12, Kegel 6-Seg 12, Zylinder 6-Seg 24. */
const TRI_PER_SHAPE: Record<string, number> = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 };
const triSum = (r: FloaterRecipe) => r.parts.reduce((sum, p) => sum + (TRI_PER_SHAPE[p.shape] ?? 0), 0);
/** Tiefster Punkt eines Parts (Unterkante) — Schweber: kein Bodenkontakt. */
const lowestPoint = (r: FloaterRecipe) =>
  Math.min(...r.parts.map((p) => p.offsetM[1] - p.sizeM[1] / 2));
const roleOf = (p: { colorRole: string }) => p.colorRole.split(/[\s(]/)[0];

describe("Schweber-Prop-Rezepte laden (wisp + horror, OHNE Rig, kein Bodenkontakt)", () => {
  it("beide Rezepte: floater-Klasse, rig none, Parts + Glow-Augen, keine Bein-/Kontakt-Parts", () => {
    for (const r of [wisp, horror]) {
      expect(r.class).toBe("floater");
      expect(r.rig).toContain("none");
      expect(r.parts.length).toBeGreaterThanOrEqual(5);
      expect(r.parts.map((p) => p.shape).every((s) => TRI_PER_SHAPE[s] !== undefined)).toBe(true);
      // Schweber: KEIN Bein/Kontakt-Part (Gegenstück zu legAnglesDeg beim Quadrupeden)
      const legParts = r.parts.filter((p) => /bein|beine|foot|ferse/i.test(`${p.name ?? ""} ${p.colorRole}`));
      expect(legParts).toHaveLength(0);
    }
    expect(wisp.id).toBe("wisp");
    expect(horror.id).toBe("horror");
  });

  it("kein Bodenkontakt: tiefste Part-Unterkante schwebt clearly über dem Boden (> 0.25 m)", () => {
    for (const r of [wisp, horror]) {
      expect(lowestPoint(r)).toBeGreaterThan(0.25);
    }
    expect(lowestPoint(horror)).toBeGreaterThan(lowestPoint(wisp) - 0.5); // beide klar schwebend
  });

  it("hält das Dreiecksbudget beider Rezepte (≤ 1500 = MAX_PROP_TRIANGLES, Schätzung aus den Parts)", () => {
    for (const r of [wisp, horror]) {
      expect(r.triangleBudget).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
      expect(r.triangleBudget).toBeLessThanOrEqual(MAX_TREE_TRIANGLES);
      expect(triSum(r)).toBeLessThanOrEqual(r.triangleBudget);
      expect(triSum(r)).toBeLessThanOrEqual(1500); // Abnahme-Kriterium je Rezept
    }
    expect(triSum(wisp)).toBe(96); // 1 Zylinder (24) + 6 Boxen × 12
    expect(triSum(horror)).toBe(168); // 6 Boxen × 12 + 4 Zylinder × 24
  });

  it("erfüllt die prop-set-Regeln (Schatten ab Höhe, 32 Texel/m, Palettenrollen erlaubt)", () => {
    for (const r of [wisp, horror]) {
      expect(r.heightM).toBeGreaterThan(SHADOW_HEIGHT_M);
      expect(r.castsShadow).toBe(true);
      expect(r.texelDensity).toBe(32);
      for (const p of r.parts) {
        const role = roleOf(p) as keyof typeof C;
        expect(C[role]).toBeDefined(); // Rolle muss in src/palette.ts existieren
        expect(PAL[C[role]]).toBeDefined();
      }
    }
  });

  it("wisp und horror sind erkennbar unterschiedlich (Höhe, Tempo, Farbrollen, Augen)", () => {
    expect(horror.heightM).toBeGreaterThan(wisp.heightM); // tier 4, radius 10 vs 6
    expect(horror.animation.fps).toBeLessThan(wisp.animation.fps); // unheimlich-träges Schweben
    const wispRoles = new Set(wisp.parts.map(roleOf));
    const horrorRoles = new Set(horror.parts.map(roleOf));
    // wisp = warmes Irrlicht (lantern/lanternWhite/glow), horror = dunkle Masse + Rot-Glut
    expect(wispRoles.has("lantern")).toBe(true);
    expect(horrorRoles.has("hotRed")).toBe(true);
    expect(horrorRoles.has("lantern")).toBe(false);
    const wispEyes = wisp.parts.filter((p) => /Auge/.test(p.colorRole));
    const horrorEyes = horror.parts.filter((p) => /Auge/.test(p.colorRole));
    expect(wispEyes.length).toBe(2);
    expect(horrorEyes.length).toBe(4); // asymmetrische Augen-Paare = unheimlich
    expect(horrorEyes.every((p) => ["hotRed", "crimson"].includes(roleOf(p)))).toBe(true);
    // Umriss unklar (Silhouette statt Detail): 4 ungleiche hängende Ranken nur beim horror
    const wispTendrils = wisp.parts.filter((p) => /ranke/i.test(p.name ?? ""));
    const horrorTendrils = horror.parts.filter((p) => /ranke/i.test(p.name ?? ""));
    expect(wispTendrils).toHaveLength(0);
    expect(horrorTendrils.length).toBe(4);
    expect(new Set(horrorTendrils.map((p) => p.sizeM[1])).size).toBe(4); // ungleiche Längen
  });
});

describe("Hover-Animationsspec (procHover, vollständig im Rezept — kein Renderer-Sonderwissen)", () => {
  for (const r of [wisp, horror]) {
    const anim = r.animation;

    it(`${r.id}: 4 Frames mit hoverM + bodyBobM + Phase aus der Spec`, () => {
      expect(anim.kind).toBe("procHover");
      expect(anim.frames).toBe(4);
      expect(anim.fps).toBeGreaterThan(0);
      expect(anim.hoverM).toBeGreaterThan(0); // Basis-Schwebehöhe
      // hoverM = Schwebehöhe des Kerns (des volumen größten Parts), nicht des höchsten Parts
      const core = r.parts.reduce((a, b) => (a.sizeM[0] * a.sizeM[1] * a.sizeM[2] >= b.sizeM[0] * b.sizeM[1] * b.sizeM[2] ? a : b));
      expect(anim.hoverM).toBeCloseTo(core.offsetM[1], 5);
      expect(anim.bodyBobM).toHaveLength(4);
      expect(anim.bobAmplitudeM).toBeGreaterThan(0);
    });

    it(`${r.id}: Hover-Bob-Semantik — phasensymmetrisch (−a/0/+a/0), Amplitude aus der Spec`, () => {
      const bob = anim.bodyBobM;
      expect(bob[1]).toBe(0); // Nulldurchgang (Grund-Schwebehöhe)
      expect(bob[3]).toBe(0);
      expect(bob[0]).toBeLessThan(0); // Tiefpunkt
      expect(bob[2]).toBeGreaterThan(0); // Hochpunkt
      const amp = Math.max(...bob) - Math.min(...bob);
      expect(amp).toBeCloseTo(anim.bobAmplitudeM * 2, 5); // Spec-Amplitude = halbe Spannweite
      expect(anim.hoverM + Math.min(...bob)).toBeGreaterThan(0.3); // nie unter Schwebehöhe 0.3 m
      // Frames differenzieren sich (mindestens 3 Bob-Phasen sichtbar)
      expect(new Set(bob).size).toBeGreaterThanOrEqual(3);
    });

    it(`${r.id}: bobPhaseDeg nur für existierende Named Parts, Werte in 90er-Schritten [0,360)`, () => {
      const names = new Set(r.parts.map((p) => p.name).filter(Boolean) as string[]);
      expect(names.size).toBe(r.parts.length); // alle Parts benannt (Phase adressierbar)
      const entries = Object.entries(anim.bobPhaseDeg);
      expect(entries.length).toBeGreaterThanOrEqual(1); // Phase ist im Rezept, nicht im Renderer
      for (const [name, deg] of entries) {
        expect(names.has(name)).toBe(true);
        expect(deg).toBeGreaterThanOrEqual(0);
        expect(deg).toBeLessThan(360);
        expect(deg % 90).toBe(0);
      }
      // Mindestens ein Part ist gegenphasig (90..270) — schwebendes Treiben, kein starres Wackeln
      expect(entries.some(([, deg]) => deg === 90 || deg === 180 || deg === 270)).toBe(true);
    });
  }
});
