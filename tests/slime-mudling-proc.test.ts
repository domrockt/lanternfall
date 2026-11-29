/**
 * Tests für die Blob-/Splitter-Prop-Rezepte (m11-proc-anim-blobs, 1. Klasse nach
 * dem Wolf-Pilot): slime + mudling OHNE Rig mit prozeduraler Squash/Stretch-Spec.
 * Rezepte: assets/recipes/enemies/{slime,mudling}-prop.json
 * Muster/Konstanten (nur gelesen): assets/world/prop-set.ts, tests/wolf-proc.test.ts
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_PROP_TRIANGLES, MAX_TREE_TRIANGLES, SHADOW_HEIGHT_M } from "../assets/world/prop-set";
import { C, PAL } from "../src/palette";

interface BlobRecipe {
  id: string;
  label: string;
  source: string;
  class: string;
  rig: string;
  triangleBudget: number;
  heightM: number;
  castsShadow: boolean;
  texelDensity: number;
  parts: { shape: string; sizeM: [number, number, number]; offsetM: [number, number, number]; colorRole: string }[];
  animation: {
    kind: string;
    note: string;
    frames: number;
    fps: number;
    scalePivotM: [number, number, number];
    bodyBobM: number[];
    scalePulse: { x: number; y: number }[];
  };
}

function load(name: string): BlobRecipe {
  // @ts-ignore — s. o.
  return JSON.parse(readFileSync(new URL(`../assets/recipes/enemies/${name}`, import.meta.url), "utf8")) as BlobRecipe;
}

const slime = load("slime-prop.json");
const mudling = load("mudling-prop.json");

/** Dreiecksschätzung wie in prop-set/forgeNotes: Box 12, Kegel 6-Seg 12, Zylinder 6-Seg 24. */
const TRI_PER_SHAPE: Record<string, number> = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 };
const triSum = (r: BlobRecipe) => r.parts.reduce((sum, p) => sum + (TRI_PER_SHAPE[p.shape] ?? 0), 0);

describe("Blob-Prop-Rezepte laden (slime + mudling, OHNE Rig)", () => {
  it("beide Rezepte: Blob-Klasse, rig none, Parts 1-3 Körper-Hierarchie + Glow-Augen", () => {
    for (const r of [slime, mudling]) {
      expect(r.class).toBe("blob");
      expect(r.rig).toContain("none");
      expect(r.parts.length).toBeGreaterThanOrEqual(3); // Körper-Stufen + Augen
      expect(r.parts.length).toBeLessThanOrEqual(7); // Blob = kleinste Part-Zahl der Klassen
      const eyes = r.parts.filter((p) => /Auge/.test(p.colorRole));
      expect(eyes.length).toBe(2);
      expect(eyes.every((p) => /glow/.test(p.colorRole))).toBe(true);
    }
    expect(slime.id).toBe("slime");
    expect(mudling.id).toBe("mudling");
  });

  it("hält das Dreiecksbudget beider Rezepte (≤ MAX_PROP_TRIANGLES, Schätzung aus den Parts)", () => {
    for (const r of [slime, mudling]) {
      expect(r.triangleBudget).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
      expect(r.triangleBudget).toBeLessThanOrEqual(MAX_TREE_TRIANGLES);
      expect(triSum(r)).toBeLessThanOrEqual(r.triangleBudget);
    }
    expect(triSum(slime)).toBe(60); // 5 Boxen × 12
    expect(triSum(mudling)).toBe(72); // 6 Boxen × 12
  });

  it("erfüllt die prop-set-Regeln (Schatten ab Höhe, 32 Texel/m, Palettenrollen)", () => {
    for (const r of [slime, mudling]) {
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

  it("slime und mudling sind erkennbar unterschiedlich (Höhe, Farbrollen, Kern)", () => {
    expect(mudling.heightM).toBeGreaterThan(slime.heightM); // größer
    expect(mudling.animation.fps).toBeLessThan(slime.animation.fps); // träger/erdiger
    const slimeRoles = new Set(slime.parts.map((p) => p.colorRole.split(/[\s(]/)[0]));
    const mudlingRoles = new Set(mudling.parts.map((p) => p.colorRole.split(/[\s(]/)[0]));
    expect(slimeRoles.has("fogBlue")).toBe(true); // slime = Moorschleim (C.fogBlue)
    expect(mudlingRoles.has("marsh")).toBe(true); // mudling = Schlammling (C.marsh)
    expect(mudlingRoles.has("nightSlate")).toBe(true); // Steinkern nur beim Mudling
    expect(slimeRoles.has("nightSlate")).toBe(false);
  });
});

describe("Squash/Stretch-Animationsspec (procSquashStretch, vollständig im Rezept)", () => {
  for (const r of [slime, mudling]) {
    const anim = r.animation;

    it(`${r.id}: 4 Frames mit Bob + Pulse aus der Spec (kein Renderer-Sonderwissen)`, () => {
      expect(anim.kind).toBe("procSquashStretch");
      expect(anim.frames).toBe(4);
      expect(anim.fps).toBeGreaterThan(0);
      expect(anim.bodyBobM).toHaveLength(4);
      expect(anim.scalePulse).toHaveLength(4);
      expect(anim.scalePivotM).toEqual([0, 0, 0]); // Bodenkontakt-Basis
      for (const pulse of anim.scalePulse) {
        expect(pulse.x).toBeGreaterThan(0);
        expect(pulse.y).toBeGreaterThan(0);
      }
    });

    it(`${r.id}: Squash/Stretch-Semantik — Kontakt squash (y<1), Absprung stretch (y>1), Volumen x*y≈1`, () => {
      const [contact, launch, apex, land] = anim.scalePulse;
      expect(contact!.y).toBeLessThan(1); // Frame 0: squash am Boden
      expect(contact!.x).toBeGreaterThan(1);
      expect(launch!.y).toBeGreaterThan(1); // Frame 1: stretch beim Absprung
      expect(launch!.x).toBeLessThan(1);
      expect(apex!.x).toBeCloseTo(1); // Frame 2: Scheitel neutral
      expect(apex!.y).toBeCloseTo(1);
      for (const pulse of anim.scalePulse) {
        expect(pulse.x * pulse.y).toBeCloseTo(1, 1); // Volumen approx. erhalten
      }
      // Bodenkontakt in Frame 0, Scheitel (Frame 2) am höchsten, Landung nahe 0
      expect(anim.bodyBobM[0]).toBe(0);
      expect(anim.bodyBobM[2]).toBeGreaterThan(anim.bodyBobM[1]); // Scheitel > Absprung
      expect(anim.bodyBobM[2]).toBeGreaterThan(anim.bodyBobM[3]); // Scheitel > Landung
    });

    it(`${r.id}: Frames differenzieren sich (Squash ≠ Stretch, Bob variiert)`, () => {
      const pulses = anim.scalePulse.map((p) => `${p.x.toFixed(2)}x${p.y.toFixed(2)}`);
      expect(new Set(pulses).size).toBeGreaterThanOrEqual(3); // mindestens 3 verschiedene Posen
      expect(new Set(anim.bodyBobM).size).toBeGreaterThanOrEqual(3);
    });
  }
});
