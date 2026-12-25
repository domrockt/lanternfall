/**
 * Tests für die Sonderformen der Nicht-Humanoide (m11-proc-anim-sonderformen):
 * bomber (procWalkStubby: Stummelbein-Schritt + Zünder-Puls pulseM) + treant
 * (procSwayStep: Wank-Schritt + Ast-Schwingen swayM) OHNE Rig als Prop-Rezepte.
 * Rezepte: assets/recipes/enemies/{bomber,treant}-prop.json
 * Muster/Konstanten (nur gelesen): assets/world/prop-set.ts, tests/wolf-proc.test.ts,
 * tests/slime-mudling-proc.test.ts
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_PROP_TRIANGLES, MAX_TREE_TRIANGLES, SHADOW_HEIGHT_M } from "../assets/world/prop-set";
import { C, PAL } from "../src/palette";

interface Part {
  shape: string;
  sizeM: [number, number, number];
  offsetM: [number, number, number];
  colorRole: string;
  group?: string;
}

interface AnimSpec {
  kind: string;
  frames: number;
  fps: number;
  legPivotsM: Record<string, [number, number, number]>;
  legGroups: Record<string, string>;
  legPhase: Record<string, number>[];
  bodyBobM: number[];
  bodyRollDeg?: number[];
  pulseGroup?: string;
  pulsePivotM?: [number, number, number];
  pulseM?: number[];
  swayGroups?: Record<string, string>;
  swayPivotsM?: Record<string, [number, number, number]>;
  swayM?: Record<string, number>[];
}

interface SonderRecipe {
  id: string;
  label: string;
  source: string;
  class: string;
  rig: string;
  triangleBudget: number;
  heightM: number;
  castsShadow: boolean;
  texelDensity: number;
  shadowM: { rx: number; rz: number; cx: number; cz: number };
  parts: Part[];
  animation: AnimSpec;
}

function load(name: string): SonderRecipe {
  // @ts-ignore — s. o.
  return JSON.parse(readFileSync(new URL(`../assets/recipes/enemies/${name}`, import.meta.url), "utf8")) as SonderRecipe;
}

const bomber = load("bomber-prop.json");
const treant = load("treant-prop.json");

/** Dreiecksschätzung wie in prop-set/forgeNotes: Box 12, Kegel 6-Seg 12, Zylinder 6-Seg 24. */
const TRI_PER_SHAPE: Record<string, number> = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 };
const triSum = (r: SonderRecipe) => r.parts.reduce((sum, p) => sum + (TRI_PER_SHAPE[p.shape] ?? 0), 0);

describe("Sonderform-Prop-Rezepte laden (bomber + treant, OHNE Rig)", () => {
  it("beide Rezepte: rig none, Parts + Glow-Augen, Typen erkennbar", () => {
    for (const r of [bomber, treant]) {
      expect(r.rig).toContain("none");
      expect(r.parts.length).toBeGreaterThanOrEqual(12);
      const eyes = r.parts.filter((p) => /auge/i.test(p.colorRole));
      expect(eyes.length).toBe(2);
      expect(eyes.every((p) => /glow/.test(p.colorRole))).toBe(true);
    }
    expect(bomber.id).toBe("bomber");
    expect(bomber.class).toBe("walker-stubby");
    expect(treant.id).toBe("treant");
    expect(treant.class).toBe("walker-root");
  });

  it("bomber: Explosions-Läufer — Rumpf, Stummelbeine, Zünder-Kern", () => {
    const groups = new Set(bomber.parts.map((p) => p.group));
    expect(groups.has("fuseCore")).toBe(true); // Zünder-Kern
    for (const leg of ["legFrontLeft", "legFrontRight", "legHindLeft", "legHindRight"]) {
      expect(groups.has(leg)).toBe(true); // 4 Stummelbeine
    }
    const legs = bomber.parts.filter((p) => /^leg/.test(p.group ?? ""));
    // Stummelbeine: kurz (≤ 0.2 m) — kein Humanoid-Rig, keine langen Beine
    for (const leg of legs) expect(leg.sizeM[1]).toBeLessThanOrEqual(0.2);
    expect(legs.length).toBe(4);
    // Rumpf: Hut + Stiel (Pilz)
    expect(bomber.parts.some((p) => p.shape === "cone" && /Hut/.test(p.colorRole))).toBe(true);
    expect(bomber.parts.some((p) => p.shape === "cylinder" && /Stiel|Rumpf/.test(p.colorRole))).toBe(true);
  });

  it("treant: Baum-Wächter — Stamm, Äste, Wurzel-Füße", () => {
    const groups = new Set(treant.parts.map((p) => p.group));
    expect(groups.has("branchLeft")).toBe(true);
    expect(groups.has("branchRight")).toBe(true);
    expect(groups.has("rootLeft")).toBe(true);
    expect(groups.has("rootRight")).toBe(true);
    // Stamm als Zylinder-Stufen (+ Moos-Tuft als Box darf am Stamm hängen)
    const trunk = treant.parts.filter((p) => /Stamm/.test(p.colorRole) && p.shape === "cylinder");
    expect(trunk.length).toBeGreaterThanOrEqual(3);
    expect(trunk.every((p) => p.shape === "cylinder")).toBe(true);
    // Äste schwingen mit (Parts in der sway-Gruppe)
    const branches = treant.parts.filter((p) => /^branch/.test(p.group ?? ""));
    expect(branches.length).toBeGreaterThanOrEqual(4);
  });
});

describe("Tri-Budget und prop-set-Regeln", () => {
  it("hält das Dreiecksbudget beider Rezepte (≤ MAX_PROP_TRIANGLES, Schätzung aus den Parts)", () => {
    for (const r of [bomber, treant]) {
      expect(r.triangleBudget).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
      expect(r.triangleBudget).toBeLessThanOrEqual(MAX_TREE_TRIANGLES);
      expect(triSum(r)).toBeLessThanOrEqual(r.triangleBudget);
    }
    expect(triSum(bomber)).toBe(156); // 1 Zyl (24) + 2 Kegel (24) + 9 Boxen (108)
    expect(triSum(treant)).toBe(228); // 5 Zyl (120) + 1 Kegel (12) + 8 Boxen (96)
  });

  it("erfüllt die prop-set-Regeln (Schatten ab Höhe, 32 Texel/m, Palettenrollen)", () => {
    for (const r of [bomber, treant]) {
      expect(r.heightM).toBeGreaterThan(SHADOW_HEIGHT_M);
      expect(r.castsShadow).toBe(true);
      expect(r.texelDensity).toBe(32);
      for (const p of r.parts) {
        const role = p.colorRole.split(/[\s(]/)[0] as keyof typeof C;
        expect(C[role]).toBeDefined(); // Rolle muss in src/palette.ts existieren
        expect(PAL[C[role]]).toBeDefined();
      }
    }
  });

  it("bomber und treant sind erkennbar unterschiedlich (Höhe, Tempo, Klassen, Farbrollen)", () => {
    expect(treant.heightM).toBeGreaterThan(bomber.heightM * 2); // Baum vs. Pilz
    expect(bomber.animation.fps).toBeGreaterThan(treant.animation.fps); // hastig vs. träge
    const bomberRoles = new Set(bomber.parts.map((p) => p.colorRole.split(/[\s(]/)[0]));
    const treantRoles = new Set(treant.parts.map((p) => p.colorRole.split(/[\s(]/)[0]));
    expect(bomberRoles.has("flame")).toBe(true); // bomber = C.flame
    expect(treantRoles.has("emberShadow")).toBe(true); // treant = C.emberShadow
    expect(treantRoles.has("mossDark")).toBe(true); // Moos-Krone
    expect(bomberRoles.has("mossDark")).toBe(false);
  });
});

describe("Animationsspec bomber (procWalkStubby, vollständig im Rezept)", () => {
  const anim = bomber.animation;

  it("4 Frames, fps > 0, Spec-Vektoren voll belegt", () => {
    expect(anim.kind).toBe("procWalkStubby");
    expect(anim.frames).toBe(4);
    expect(anim.fps).toBeGreaterThan(0);
    expect(anim.bodyBobM).toHaveLength(4);
    expect(anim.legPhase).toHaveLength(4);
    for (const key of ["legFrontLeft", "legFrontRight", "legHindLeft", "legHindRight"]) {
      expect(anim.legGroups[key]).toBeDefined();
      expect(anim.legPivotsM[key]).toBeDefined();
    }
  });

  it("hastiger Schritt: Diagonal-Paare gleichphasig, gegeneinander entgegengesetzt", () => {
    for (const frame of anim.legPhase) {
      // Diagonal-Gang (Wolf-Pilot): frontLeft + hindRight gegen frontRight + hindLeft
      expect(Object.is(frame.legFrontLeft, frame.legHindRight)).toBe(true);
      expect(Object.is(frame.legFrontRight, frame.legHindLeft)).toBe(true);
      expect(frame.legFrontLeft).toBeCloseTo(-frame.legFrontRight, 10);
    }
    // volle Schwinge in Frame 0/2, Passing-Pose (kleiner) in Frame 1/3 — Frames differenzieren
    const full = Math.abs(anim.legPhase[0]!.legFrontLeft!);
    const passing = Math.abs(anim.legPhase[1]!.legFrontLeft!);
    expect(full).toBeGreaterThan(passing);
    expect(passing).toBeGreaterThan(0); // keine 2-Pose-Identität (Wolf-Korrektur 4)
    expect(full).toBeGreaterThan(20); // hastig: große Winkel
    expect(new Set(anim.bodyBobM).size).toBeGreaterThanOrEqual(2);
  });

  it("Zünder-Puls: pulseM um pulsePivotM auf der fuseCore-Gruppe, asynchron zum Schritt", () => {
    expect(anim.pulseGroup).toBe("fuseCore");
    expect(bomber.parts.some((p) => p.group === "fuseCore" && /glow/.test(p.colorRole))).toBe(true);
    expect(anim.pulseM).toHaveLength(4);
    expect(anim.pulsePivotM).toBeDefined();
    // Peak in Frame 1, Absenkung in Frame 3 — nicht synchron zum Bob (Stance 0/2)
    expect(anim.pulseM![1]).toBeGreaterThan(1);
    expect(anim.pulseM![3]).toBeLessThan(1);
    expect(anim.pulseM![0]).toBeCloseTo(1);
    expect(anim.pulseM![2]).toBeCloseTo(1);
    expect(new Set(anim.pulseM).size).toBeGreaterThanOrEqual(3);
  });
});

describe("Animationsspec treant (procSwayStep, vollständig im Rezept)", () => {
  const anim = treant.animation;

  it("4 Frames, fps > 0, Spec-Vektoren voll belegt (Wurzeln + Äste + Roll)", () => {
    expect(anim.kind).toBe("procSwayStep");
    expect(anim.frames).toBe(4);
    expect(anim.fps).toBeGreaterThan(0);
    expect(anim.bodyBobM).toHaveLength(4);
    expect(anim.legPhase).toHaveLength(4);
    expect(anim.bodyRollDeg).toHaveLength(4);
    expect(anim.swayM).toHaveLength(4);
    for (const key of ["rootLeft", "rootRight"]) {
      expect(anim.legGroups[key]).toBeDefined();
      expect(anim.legPivotsM[key]).toBeDefined();
    }
    for (const key of ["branchLeft", "branchRight"]) {
      expect(anim.swayGroups?.[key]).toBeDefined();
      expect(anim.swayPivotsM?.[key]).toBeDefined();
    }
  });

  it("schwerer Wank-Schritt: kleine Winkel, träge fps, Roll nur auf Stance-Frames", () => {
    // schwer = träge (fps 5) und kleine Winkelschwünge im Vergleich zum hastigen bomber
    expect(anim.fps).toBeLessThan(bomber.animation.fps);
    for (const frame of anim.legPhase) {
      expect(Math.abs(frame.rootLeft!)).toBeLessThan(Math.abs(bomber.animation.legPhase[0]!.legFrontLeft!));
      expect(frame.rootLeft).toBeCloseTo(-frame.rootRight, 10);
    }
    // Wank: Roll gegenphasig auf den Stance-Frames, Mitte neutral
    expect(anim.bodyRollDeg![0]).toBeGreaterThan(0);
    expect(anim.bodyRollDeg![2]).toBeLessThan(0);
    expect(anim.bodyRollDeg![1]).toBe(0);
    expect(anim.bodyRollDeg![3]).toBe(0);
    expect(new Set(anim.bodyBobM).size).toBeGreaterThanOrEqual(2);
  });

  it("Ast-Schwingen: gegenphasig zum Schritt, volle Schwingung in Frame 0/2", () => {
    const sway = anim.swayM!;
    for (const frame of sway) {
      expect(frame.branchLeft).toBeCloseTo(-frame.branchRight!, 10);
    }
    expect(Math.abs(sway[0]!.branchLeft!)).toBeGreaterThan(Math.abs(sway[1]!.branchLeft!));
    expect(sway[1]!.branchLeft).toBeCloseTo(-sway[3]!.branchLeft!, 10); // Passing-Posen spiegelbildlich (wie Wolf ±6°)
    // Frames differenzieren (Wolf-Korrektur 4): volle Schwingung ≠ Passing-Pose
    expect(new Set(sway.map((f) => f.branchLeft)).size).toBeGreaterThanOrEqual(3);
  });
});
