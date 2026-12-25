/**
 * Tests für die Prop-Rezepte der Quadrupeden bog_rat + toad
 * (m11-proc-anim-quadrupede): Nicht-Humanoide als Prop-Parts OHNE Rig +
 * prozedurale 4-Bein-Walk-Animationsspec (Diagonalpaare; toad als dokumentierter
 * Hopp-Bob). Rezepte: assets/recipes/enemies/{bog-rat,toad}-prop.json
 * Muster/Konstanten (nur gelesen): assets/world/prop-set.ts, tests/wolf-proc.test.ts
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_PROP_TRIANGLES, MAX_TREE_TRIANGLES, SHADOW_HEIGHT_M } from "../assets/world/prop-set";
import { C, PAL } from "../src/palette";

const LEGS = ["frontLeft", "frontRight", "hindLeft", "hindRight"] as const;

/** Dreiecksschätzung wie in prop-set/forgeNotes: Box 12, Kegel 6-Seg 12, Zylinder 6-Seg 24. */
const TRI_PER_SHAPE: Record<string, number> = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 };

interface PropPart {
  shape: string;
  sizeM: [number, number, number];
  offsetM: [number, number, number];
  colorRole: string;
}
interface PropRecipe {
  id: string;
  class: string;
  rig: string;
  triangleBudget: number;
  heightM: number;
  castsShadow: boolean;
  texelDensity: number;
  parts: PropPart[];
  animation: {
    kind: string;
    note: string;
    frames: number;
    fps: number;
    pivotsM: Record<string, [number, number, number]>;
    swingDeg: number;
    bodyBobM: number[];
    legAnglesDeg: Record<string, number>[];
    tailPivotM?: [number, number, number];
    tailRestTiltDeg?: number;
    tailYawDeg?: number[];
  };
}

function loadRecipe(file: string): PropRecipe {
  // @ts-ignore — s. o.
  return JSON.parse(readFileSync(new URL(`../assets/recipes/enemies/${file}`, import.meta.url), "utf8")) as PropRecipe;
}

const bogRat = loadRecipe("bog-rat-prop.json");
const toad = loadRecipe("toad-prop.json");

function expectQuadrupedRules(r: PropRecipe) {
  it(`${r.id}: lädt und beschreibt ein Quadruped als Prop-Rezept ohne Rig`, () => {
    expect(r.class).toBe("quadruped");
    expect(r.rig).toContain("none");
    // Körper + Kopf/Schnauze + 4 Beine + Details
    expect(r.parts.length).toBeGreaterThanOrEqual(10);
    const legs = r.parts.filter((p) => /Bein|Schenkel/.test(p.colorRole));
    expect(legs.length).toBe(4);
    // mindestens ein Kopf-Part und Glow-Augen (Klassenkennung)
    expect(r.parts.some((p) => /Kopf/.test(p.colorRole))).toBe(true);
    expect(r.parts.filter((p) => /glow \(Auge/.test(p.colorRole)).length).toBe(2);
  });

  it(`${r.id}: hält das Dreiecksbudget (≤ 1500, Schätzung aus den Parts)`, () => {
    expect(r.triangleBudget).toBeLessThanOrEqual(1500);
    expect(r.triangleBudget).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
    expect(r.triangleBudget).toBeLessThanOrEqual(MAX_TREE_TRIANGLES);
    const triSum = r.parts.reduce((sum, p) => sum + (TRI_PER_SHAPE[p.shape] ?? 0), 0);
    expect(triSum).toBeLessThanOrEqual(r.triangleBudget);
  });

  it(`${r.id}: erfüllt die prop-set-Regeln (Schatten ab Höhe, 32 Texel/m, Palettenrollen)`, () => {
    expect(r.heightM).toBeGreaterThan(SHADOW_HEIGHT_M);
    expect(r.castsShadow).toBe(true);
    expect(r.texelDensity).toBe(32);
    for (const p of r.parts) {
      const role = p.colorRole.split(/[\s(]/)[0] as keyof typeof C;
      expect(C[role]).toBeDefined(); // Rolle muss in src/palette.ts existieren
      expect(PAL[C[role]]).toBeDefined();
    }
  });
}

function expectWalkCycle(r: PropRecipe) {
  const anim = r.animation;

  it(`${r.id}: hat 4 Frames mit gültigen Beinwinkeln für alle 4 Beine`, () => {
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

  it(`${r.id}: läuft gegenphasig — Diagonalpaare FL+HR gegen FR+HL`, () => {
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
    // Passing-Pose (Frames 1/3) differenzieren — Pilot-Lehre, keine 2-Pose-Zyklen.
    expect(Math.abs(anim.legAnglesDeg[1]!.frontLeft!)).toBeLessThan(anim.swingDeg);
    expect(Math.abs(anim.legAnglesDeg[1]!.frontLeft!)).toBeGreaterThan(0);
  });

  it(`${r.id}: Bob auf den Stance-Frames (alternier über den Zyklus)`, () => {
    expect(anim.bodyBobM[0]).toBe(anim.bodyBobM[2]);
    expect(anim.bodyBobM[0]).not.toBe(anim.bodyBobM[1]);
    expect(anim.bodyBobM[0]).toBeGreaterThan(0);
  });

  it(`${r.id}: Bein-Pivots sitzen an den Bein-Parts (x/z-Versatz je Bein)`, () => {
    for (const leg of LEGS) {
      const pivot = anim.pivotsM[leg]!;
      const match = r.parts.find(
        (p) => Math.abs(p.offsetM[0] - pivot[0]) < 1e-6 && Math.abs(p.offsetM[2] - pivot[2]) < 1e-6,
      );
      expect(match).toBeDefined(); // Renderer matcht Beine über den Pivot-Versatz
    }
  });
}

describe("bog-rat-prop Rezept (Quadruped 3: Moorratte, swarm/tier 0)", () => {
  it("ist die Moorratte aus src/data/enemies.ts", () => {
    expect(bogRat.id).toBe("bog_rat");
  });
  expectQuadrupedRules(bogRat);
  expectWalkCycle(bogRat);
  it("hat einen Schwanz-Part mit Schwanz-Spec (Ratte)", () => {
    expect(bogRat.animation.tailPivotM).toBeDefined();
    expect(bogRat.animation.tailYawDeg).toHaveLength(4);
    expect(bogRat.parts.some((p) => /Schwanz/.test(p.colorRole))).toBe(true);
  });
});

describe("toad-prop Rezept (Quadruped 4: Giftkröte, ranged/tier 0)", () => {
  it("ist die Giftkröte aus src/data/enemies.ts", () => {
    expect(toad.id).toBe("toad");
  });
  expectQuadrupedRules(toad);
  expectWalkCycle(toad);
  it("hat keinen Schwanz (Hopp-Bob statt Lauf-Rhythmus im Rezept dokumentiert)", () => {
    expect(toad.animation.tailPivotM).toBeUndefined();
    expect(toad.parts.some((p) => /Schwanz/.test(p.colorRole))).toBe(false);
    expect(toad.animation.note).toContain("Hopp-Bob");
  });
  it("Passing-Posen ±7° (Restpunkt 1 aus m11-proc-anim-quadrupede: ±4° waren in f1/f3 fast identisch)", () => {
    for (const f of [1, 3] as const) {
      expect(Math.abs(toad.animation.legAnglesDeg[f]!.frontLeft!)).toBe(7);
      expect(Math.abs(toad.animation.legAnglesDeg[f]!.frontLeft!)).toBeGreaterThanOrEqual(6);
    }
  });
  it("Schattenseite eine Stufe über dem Bodenton: Sprungfüsse mossDark statt mossNight (Restpunkt 2)", () => {
    const feet = toad.parts.filter((p) => /Sprungfuss/.test(p.colorRole));
    expect(feet).toHaveLength(2);
    expect(feet.every((p) => p.colorRole.startsWith("mossDark"))).toBe(true);
  });
});

describe("bog_rat ≠ toad (erkennbar unterschiedliche Typen)", () => {
  it("unterscheiden sich in Proportionen, Farbrollen und Rhythmus", () => {
    expect(toad.heightM).not.toBe(bogRat.heightM);
    expect(toad.animation.fps).not.toBe(bogRat.animation.fps); // 5 vs 10
    expect(toad.animation.swingDeg).not.toBe(bogRat.animation.swingDeg); // 12 vs 24
    expect(toad.triangleBudget).not.toBe(bogRat.triangleBudget);
    const roles = (r: PropRecipe) => new Set(r.parts.map((p) => p.colorRole.split(/[\s(]/)[0]));
    const ratRoles = roles(bogRat);
    const toadRoles = roles(toad);
    expect([...ratRoles].filter((x) => toadRoles.has(x)).length).toBeLessThanOrEqual(1); // nur glow geteilt
  });
});
