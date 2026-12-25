/**
 * Tests für das reaper_bat-Prop-Rezept (m11-proc-anim-flieger-w2):
 * Abschluss der Flieger-Klasse der Nicht-Humanoide (crow, bat sind gemergt) —
 * Prop-Parts OHNE Biped-Rig + prozeduraler Flügelschlag (procFlyFlap).
 * Rezept: assets/recipes/enemies/reaper-bat-prop.json
 * Muster/Konstanten (nur gelesen): tests/crow-bat-proc.test.ts, assets/world/prop-set.ts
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

const reaperBat: PropRecipe = JSON.parse(
  // @ts-ignore — s. o.
  readFileSync(new URL("../assets/recipes/enemies/reaper-bat-prop.json", import.meta.url), "utf8"),
) as PropRecipe;
const bat: PropRecipe = JSON.parse(
  // @ts-ignore — s. o.
  readFileSync(new URL("../assets/recipes/enemies/bat-prop.json", import.meta.url), "utf8"),
) as PropRecipe;

/** Dreiecksschätzung wie in prop-set/forgeNotes: Box 12, Kegel 6-Seg 12, Zylinder 6-Seg 24. */
const TRI_PER_SHAPE: Record<string, number> = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 };

const WINGS = ["wingLeft", "wingRight"] as const;
/** Dunkle Farbrollen des Flieger-Körperbaus (Glow-Augen sind die bewusste Ausnahme). */
const DARK_ROLES = ["ink", "nightDeep", "night", "nightMid", "nightSlate"];

describe("reaper-bat-prop (Flieger-Prop-Rezept ohne Rig)", () => {
  it("lädt und beschreibt einen Flieger als Prop-Rezept ohne Biped-Rig", () => {
    expect(reaperBat.id).toBe("reaper_bat"); // Bestiarium-Schlüssel aus src/data/enemies.ts
    expect(reaperBat.class).toBe("flyer");
    expect(reaperBat.rig).toContain("none");
    // Sensen-/Umhang-Silhouette aus Prop-Blöcken: Umhang + Kapuze + Sense (Stiel + Blatt).
    expect(reaperBat.parts.filter((p) => /Umhang[,\u002d]/.test(p.colorRole)).length).toBe(2);
    expect(reaperBat.parts.some((p) => /Kapuze/.test(p.colorRole))).toBe(true);
    expect(reaperBat.parts.filter((p) => /Sensen(stiel|blatt)/.test(p.colorRole)).length).toBe(2);
    const wings = reaperBat.parts.filter((p) => /Flughaut/.test(p.colorRole));
    expect(wings.length).toBe(2);
    const eyes = reaperBat.parts.filter((p) => /Auge/.test(p.colorRole));
    expect(eyes.length).toBe(2);
    // Kein Bodenkontakt-Gang: keine Bein-Parts.
    expect(reaperBat.parts.filter((p) => /Bein/.test(p.colorRole)).length).toBe(0);
  });

  it("hält das Dreiecksbudget (Schätzung ≤ Rezept-Budget ≤ 1500)", () => {
    expect(reaperBat.triangleBudget).toBeLessThanOrEqual(MAX_PROP_TRIANGLES); // 1500
    expect(reaperBat.triangleBudget).toBeLessThanOrEqual(MAX_TREE_TRIANGLES);
    const triSum = reaperBat.parts.reduce((sum, p) => sum + (TRI_PER_SHAPE[p.shape] ?? 0), 0);
    expect(triSum).toBeLessThanOrEqual(reaperBat.triangleBudget);
    expect(triSum).toBeLessThanOrEqual(1500);
  });

  it("erfüllt die prop-set-Regeln (Hover-Flughöhe/Schatten, 32 Texel/m, Palettenrollen)", () => {
    // heightM ist bei Fliegern die Hover-Flughöhe; castsShadow ist daran gekoppelt
    // (kleiner Bodenfleck weit unter dem schwebenden Koerper).
    expect(reaperBat.heightM).toBeGreaterThan(SHADOW_HEIGHT_M);
    expect(reaperBat.castsShadow).toBe(true);
    expect(reaperBat.texelDensity).toBe(32);
    for (const p of reaperBat.parts) {
      const role = p.colorRole.split(/[\s(]/)[0] as keyof typeof C;
      expect(C[role]).toBeDefined(); // Rolle muss in src/palette.ts existieren
      expect(PAL[C[role]]).toBeDefined();
    }
  });

  it("nutzt nur dunkle Farbrollen (+ Glow-Augen als bewusste Ausnahme)", () => {
    for (const p of reaperBat.parts) {
      const role = p.colorRole.split(/[\s(]/)[0];
      if (role === "glow") continue;
      expect(DARK_ROLES, `Rolle "${role}" ist keine dunkle Farbrolle`).toContain(role);
    }
  });

  it("schwebt: kein Part berührt die Grundlinie (Hover-Drift-Semantik)", () => {
    for (const p of reaperBat.parts) {
      const bottom = p.offsetM[1] - p.sizeM[1] / 2;
      expect(bottom, `Part "${p.colorRole}" berührt den Boden`).toBeGreaterThan(0);
    }
  });
});

describe("reaper-bat-prop Animationsspec (prozeduraler Flügelschlag, 4 Frames)", () => {
  const anim = reaperBat.animation;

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
      const part = reaperBat.parts.find((p) => p.name === wing);
      expect(part, `Part "${wing}" fehlt`).toBeDefined();
      // Konvention: Flügel-Part sitzt bewusst neben dem Schulter-Pivot — Offset != Pivot.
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

  it("driftet im Hover über der Grundlinie (Bob-Physik: Abwärtsschlag hebt)", () => {
    expect(anim.bodyBobM[0]).toBeCloseTo(-anim.bodyBobM[2]!);
    expect(anim.bodyBobM[0]).not.toBe(anim.bodyBobM[1]);
    expect(anim.bodyBobM[2]).toBeGreaterThan(anim.bodyBobM[0]);
  });
});

describe("reaper_bat vs. bat (größer/unheimlicher, erkennbar andere Silhouette)", () => {
  it("ist durchgängig größer: Spanne, Hover-Höhe, Schwinge, Bob", () => {
    const span = (r: PropRecipe) => Math.max(...r.parts.map((p) => p.sizeM[0]));
    expect(span(reaperBat)).toBeGreaterThan(span(bat)); // 0.85 vs. 0.72 Flughaut
    expect(reaperBat.heightM).toBeGreaterThan(bat.heightM); // 1.15 vs. 1.0
    expect(reaperBat.animation.swingDeg).toBeGreaterThan(bat.animation.swingDeg); // 40 vs. 34
    expect(Math.abs(reaperBat.animation.bodyBobM[0]!)).toBeGreaterThan(Math.abs(bat.animation.bodyBobM[0]!));
  });

  it("hat eigene Kennzeichen: Umhang + Kapuze + Sense statt Ohren", () => {
    expect(reaperBat.parts.filter((p) => /Umhang[,\u002d]/.test(p.colorRole)).length).toBe(2);
    expect(reaperBat.parts.some((p) => /Kapuze/.test(p.colorRole))).toBe(true);
    expect(reaperBat.parts.some((p) => /Sensenstiel/.test(p.colorRole))).toBe(true);
    expect(reaperBat.parts.some((p) => /Sensenblatt/.test(p.colorRole))).toBe(true);
    expect(reaperBat.parts.some((p) => /Ohr/.test(p.colorRole))).toBe(false);
    expect(reaperBat.parts.some((p) => /Schnabel/.test(p.colorRole))).toBe(false);
  });

  it("ragt mit dem Sensenblatt seitlich über den Rumpf hinaus (Sensen-Silhouette)", () => {
    const blade = reaperBat.parts.find((p) => /Sensenblatt/.test(p.colorRole));
    expect(blade).toBeDefined();
    const shaft = reaperBat.parts.find((p) => /Sensenstiel/.test(p.colorRole))!;
    // Blatt sitzt am Stiel oben und ragt über dessen x-Position hinaus.
    expect(blade!.offsetM[1]).toBeGreaterThan(shaft.offsetM[1] + shaft.sizeM[1] / 2 - 0.05);
    expect(blade!.offsetM[0] + blade!.sizeM[0] / 2).toBeGreaterThan(shaft.offsetM[0] + shaft.sizeM[0] / 2);
  });

  it("hat größeren Glow-Augen-Ueberstand als die z-Fighting-Schwelle (0.005 m)", () => {
    const head = reaperBat.parts.find((p) => /Kopf/.test(p.colorRole))!;
    const eyes = reaperBat.parts.filter((p) => /Auge/.test(p.colorRole));
    for (const eye of eyes) {
      const overhang = eye.offsetM[2] + eye.sizeM[2] / 2 - (head.offsetM[2] + head.sizeM[2] / 2);
      expect(overhang).toBeGreaterThanOrEqual(0.005);
    }
  });
});
