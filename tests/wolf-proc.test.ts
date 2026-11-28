/**
 * Tests für das Prop-Rezept des Schattenwolfs (m11-wolf-proc-pilot):
 * Nicht-Humanoid als Prop-Parts OHNE Biped-Rig + prozedurale Walk-Animationsspec.
 * Rezept: assets/recipes/enemies/wolf-prop.json
 * Muster/Konstanten (nur gelesen): assets/world/prop-set.ts
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_PROP_TRIANGLES, MAX_TREE_TRIANGLES, SHADOW_HEIGHT_M } from "../assets/world/prop-set";
import { C, PAL } from "../src/palette";

const recipe = JSON.parse(
  // @ts-ignore — s. o.
  readFileSync(new URL("../assets/recipes/enemies/wolf-prop.json", import.meta.url), "utf8"),
) as {
  id: string;
  class: string;
  rig: string;
  triangleBudget: number;
  heightM: number;
  castsShadow: boolean;
  texelDensity: number;
  parts: { shape: string; sizeM: [number, number, number]; offsetM: [number, number, number]; colorRole: string }[];
  animation: {
    kind: string;
    frames: number;
    fps: number;
    pivotsM: Record<string, [number, number, number]>;
    swingDeg: number;
    bodyBobM: number[];
    legAnglesDeg: Record<string, number>[];
  };
};

/** Dreiecksschätzung wie in prop-set/forgeNotes: Box 12, Kegel 6-Seg 12, Zylinder 6-Seg 24. */
const TRI_PER_SHAPE: Record<string, number> = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 };

describe("wolf-prop Rezept (Pilot: Nicht-Humanoid ohne Rig)", () => {
  it("lädt und beschreibt den Schattenwolf als Prop-Rezept ohne Biped-Rig", () => {
    expect(recipe.id).toBe("wolf");
    expect(recipe.class).toBe("quadruped");
    expect(recipe.rig).toContain("none");
    expect(recipe.parts.length).toBeGreaterThanOrEqual(8); // Körper + Kopf + 4 Beine + …
    const legs = recipe.parts.filter((p) => /Bein/.test(p.colorRole));
    expect(legs.length).toBe(4);
  });

  it("hält das Dreiecksbudget (≤ MAX_PROP_TRIANGLES, Schätzung aus den Parts)", () => {
    expect(recipe.triangleBudget).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
    expect(recipe.triangleBudget).toBeLessThanOrEqual(MAX_TREE_TRIANGLES);
    const triSum = recipe.parts.reduce((sum, p) => sum + (TRI_PER_SHAPE[p.shape] ?? 0), 0);
    expect(triSum).toBeLessThanOrEqual(recipe.triangleBudget);
  });

  it("erfüllt die prop-set-Regeln (Schatten ab Höhe, 32 Texel/m, Palettenrollen)", () => {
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

describe("wolf-prop Animationsspec (prozeduraler Diagonal-Gang)", () => {
  const anim = recipe.animation;
  const LEGS = ["frontLeft", "frontRight", "hindLeft", "hindRight"] as const;

  it("hat 4 Frames mit gültigen Beinwinkeln für alle 4 Beine", () => {
    expect(anim.kind).toBe("procWalkQuadruped");
    expect(anim.frames).toBe(4);
    expect(anim.fps).toBeGreaterThan(0);
    expect(anim.legAnglesDeg).toHaveLength(4);
    expect(anim.bodyBobM).toHaveLength(4);
    for (const frame of anim.legAnglesDeg) {
      for (const leg of LEGS) {
        expect(typeof frame[leg]).toBe("number");
        expect(Math.abs(frame[leg]!)).toBeLessThanOrEqual(anim.swingDeg);
      }
    }
    for (const leg of LEGS) expect(anim.pivotsM[leg]).toBeDefined();
  });

  it("läuft gegenphasig: Diagonalpaare FL+HR gegen FR+HL", () => {
    for (const frame of anim.legAnglesDeg) {
      const [fl, fr, hl, hr] = LEGS.map((leg) => frame[leg]!);
      // Diagonalpaare in gleicher Phase …
      expect(fl).toBe(hr);
      expect(fr).toBe(hl);
      // … und die Paare gegeneinander entgegengesetzt (CloseTo: +0/-0 unter Object.is).
      expect(fl).toBeCloseTo(-fr);
    }
    // Ausschreiten statt Dauer-Null: Frame 0/2 nutzen die volle Schwinge.
    expect(Math.abs(anim.legAnglesDeg[0]!.frontLeft!)).toBe(anim.swingDeg);
    expect(Math.abs(anim.legAnglesDeg[2]!.frontLeft!)).toBe(anim.swingDeg);
  });

  it("alterniert den Körper-Bob über den Zyklus", () => {
    expect(anim.bodyBobM[0]).toBe(anim.bodyBobM[2]);
    expect(anim.bodyBobM[0]).not.toBe(anim.bodyBobM[1]);
  });
});
