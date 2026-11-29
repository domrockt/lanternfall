/**
 * Tests für die Flieger-Prop-Rezepte (m11-proc-anim-flieger):
 * Nicht-Boden-Klasse nach dem wolf-Pilot — Prop-Parts OHNE Biped-Rig +
 * prozedurale Flügelschlag-Animationsspec (procFlyFlap, gegenphasige
 * wingAnglesDeg analog legAnglesDeg).
 * Rezepte: assets/recipes/enemies/{crow,bat}-prop.json
 * Muster/Konstanten (nur gelesen): assets/world/prop-set.ts, tests/wolf-proc.test.ts
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_PROP_TRIANGLES, MAX_TREE_TRIANGLES, SHADOW_HEIGHT_M } from "../assets/world/prop-set";
import { C, PAL } from "../src/palette";

type PropRecipe = {
  id: string;
  class: string;
  rig: string;
  triangleBudget: number;
  heightM: number;
  castsShadow: boolean;
  texelDensity: number;
  parts: { name?: string; shape: string; sizeM: [number, number, number]; offsetM: [number, number, number]; colorRole: string }[];
  animation: {
    kind: string;
    frames: number;
    fps: number;
    pivotsM: Record<string, [number, number, number]>;
    swingDeg: number;
    bodyBobM: number[];
    wingAnglesDeg: Record<string, number>[];
  };
};

function load(name: string): PropRecipe {
  // @ts-ignore — s. o.
  return JSON.parse(readFileSync(new URL(`../assets/recipes/enemies/${name}.json`, import.meta.url), "utf8")) as PropRecipe;
}

const RECIPES: [string, PropRecipe][] = [
  ["crow-prop", load("crow-prop")],
  ["bat-prop", load("bat-prop")],
];

/** Dreiecksschätzung wie in prop-set/forgeNotes: Box 12, Kegel 6-Seg 12, Zylinder 6-Seg 24. */
const TRI_PER_SHAPE: Record<string, number> = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 };

describe.each(RECIPES.map(([name, r]) => [name, r]))("%s (Flieger-Prop-Rezept ohne Rig)", (_name, recipe) => {
  it("lädt und beschreibt einen Flieger als Prop-Rezept ohne Biped-Rig", () => {
    expect(recipe.class).toBe("flyer");
    expect(recipe.rig).toContain("none");
    expect(recipe.parts.length).toBeGreaterThanOrEqual(7); // Rumpf + Kopf + 2 Flügel + Augen + …
    const wings = recipe.parts.filter((p) => /Fluegel|Flughaut/.test(p.colorRole));
    expect(wings.length).toBe(2);
    const eyes = recipe.parts.filter((p) => /Auge/.test(p.colorRole));
    expect(eyes.length).toBe(2);
    // Kein Bodenkontakt-Gang: keine Bein-Parts.
    expect(recipe.parts.filter((p) => /Bein/.test(p.colorRole)).length).toBe(0);
  });

  it("hält das Dreiecksbudget (≤ MAX_PROP_TRIANGLES, Schätzung aus den Parts)", () => {
    expect(recipe.triangleBudget).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
    expect(recipe.triangleBudget).toBeLessThanOrEqual(MAX_TREE_TRIANGLES);
    const triSum = recipe.parts.reduce((sum, p) => sum + (TRI_PER_SHAPE[p.shape] ?? 0), 0);
    expect(triSum).toBeLessThanOrEqual(recipe.triangleBudget);
  });

  it("erfüllt die prop-set-Regeln (Schatten, 32 Texel/m, Palettenrollen)", () => {
    // heightM ist bei Fliegern die Hover-Flughöhe; castsShadow ist daran gekoppelt.
    expect(recipe.heightM).toBeGreaterThan(SHADOW_HEIGHT_M);
    expect(recipe.castsShadow).toBe(true);
    expect(recipe.texelDensity).toBe(32);
    for (const p of recipe.parts) {
      const role = p.colorRole.split(/[\s(]/)[0] as keyof typeof C;
      expect(C[role]).toBeDefined(); // Rolle muss in src/palette.ts existieren
      expect(PAL[C[role]]).toBeDefined();
    }
  });
});

describe.each(RECIPES.map(([name, r]) => [name, r]))("%s Animationsspec (prozeduraler Flügelschlag)", (_name, recipe) => {
  const anim = recipe.animation;
  const WINGS = ["wingLeft", "wingRight"] as const;

  it("hat 4 Frames mit gültigen Flügelwinkeln und Pivots", () => {
    expect(anim.kind).toBe("procFlyFlap");
    expect(anim.frames).toBe(4);
    expect(anim.fps).toBeGreaterThan(0);
    expect(anim.wingAnglesDeg).toHaveLength(4);
    expect(anim.bodyBobM).toHaveLength(4);
    for (const frame of anim.wingAnglesDeg) {
      for (const wing of WINGS) {
        expect(typeof frame[wing]).toBe("number");
        expect(Math.abs(frame[wing]!)).toBeLessThanOrEqual(anim.swingDeg);
      }
    }
    for (const wing of WINGS) expect(anim.pivotsM[wing]).toBeDefined();
  });

  it("benennt Flügel-Parts nach ihren Pivots (Solver-Kontrakt, art-director-Korrektur)", () => {
    for (const [wing, pivot] of Object.entries(anim.pivotsM)) {
      const part = recipe.parts.find((p) => p.name === wing);
      expect(part, `Part "${wing}" fehlt`).toBeDefined();
      // Konvention: Flügel-Part ist bewusst vom Pivot nach außen versetzt (Klappe
      // am Schultergelenk) — Offset != Pivot, Rotation um das Pivot.
      expect(part!.offsetM[0]).not.toBeCloseTo(pivot[0]);
    }
  });

  it("schlägt gegenphasig/spiegelverkehrt: beide Flügel hoch und runter zusammen", () => {
    for (const frame of anim.wingAnglesDeg) {
      // Spiegelverkehrt: wingLeft = -wingRight (CloseTo: +0/-0 unter Object.is).
      expect(frame.wingLeft).toBeCloseTo(-frame.wingRight!);
    }
    // Voller Schlag statt Dauer-Null: Frame 0/2 nutzen die volle Schwinge.
    expect(Math.abs(anim.wingAnglesDeg[0]!.wingLeft!)).toBe(anim.swingDeg);
    expect(Math.abs(anim.wingAnglesDeg[2]!.wingLeft!)).toBe(anim.swingDeg);
    // Auf- und Abschlag wechseln wirklich (kein eingefrorener Flügel).
    expect(anim.wingAnglesDeg[0]!.wingLeft).toBeGreaterThan(0);
    expect(anim.wingAnglesDeg[2]!.wingLeft).toBeLessThan(0);
  });

  it("bobbt im Hover (kein Bodenkontakt)", () => {
    // Flieger-Bob: Abwärtspunkt bei Fluegeln oben (Frame 0), Aufwärtspunkt bei
    // Fluegeln unten (Frame 2, Ende des Abstichs hebt den Koerper).
    expect(anim.bodyBobM[0]).toBeCloseTo(-anim.bodyBobM[2]!);
    expect(anim.bodyBobM[0]).not.toBe(anim.bodyBobM[1]);
    expect(anim.bodyBobM[2]).toBeGreaterThan(anim.bodyBobM[0]);
  });
});

describe("crow vs. bat (erkennbar verschiedene Silhouetten)", () => {
  const crow = RECIPES[0][1];
  const bat = RECIPES[1][1];

  it("unterscheiden sich in Flügelspanne und Körperbau", () => {
    const span = (r: PropRecipe) => Math.max(...r.parts.map((p) => p.sizeM[0]));
    const body = (r: PropRecipe) => Math.max(...r.parts.map((p) => p.sizeM[0] * p.sizeM[1] * p.sizeM[2]));
    expect(span(bat)).toBeGreaterThan(span(crow)); // Fledermaus: breitere Spanne
    expect(body(bat)).toBeGreaterThan(body(crow)); // … bei rundlicherem Rumpf
  });

  it("nutzen verschiedene Kennzeichen (Schnabel+Schwanzfedern vs. Ohren)", () => {
    expect(crow.parts.some((p) => /Schnabel/.test(p.colorRole))).toBe(true);
    expect(crow.parts.some((p) => /Schwanzfedern/.test(p.colorRole))).toBe(true);
    expect(crow.parts.some((p) => /Ohr/.test(p.colorRole))).toBe(false);
    expect(bat.parts.filter((p) => /Ohr/.test(p.colorRole)).length).toBe(2);
    expect(bat.parts.some((p) => /Schnabel/.test(p.colorRole))).toBe(false);
  });

  it("haben unterschiedliche Schwingen und Hover-Höhen", () => {
    expect(bat.animation.swingDeg).not.toBe(crow.animation.swingDeg);
    expect(bat.heightM).not.toBe(crow.heightM);
  });
});
