/**
 * tests/render3d-evo-shape.test.ts — Lane m11-render3d-evo-shape-form (K3).
 *
 * Vertrag: jede der 6 Evolutionen hat eine erkennbare, unterscheidbare
 * SIGNATURFORM im 3D-Proto (Quad-Glow-Maske, fx.ts) — statt 6x derselbe
 * radiale Glow mit anderer Farbe. Gemessen wird die Kennzahl aus K1 (Probe):
 * Radialprofil (6 Bins) + Azimutprofil (12 Bins) über die reine TS-Maske
 * `quadGlowMask` (Spiegel der QUAD_FRAG-Formel, gleiche Mathematik); der
 * Browser-Probe belegt, dass das GERENDERTE Bild derselben Kennzahl folgt
 * (~/games/.evidence/m11-render3d-evo-shape-form/evo-shape-probe-*.json).
 *
 * Schwelle: SHAPE_DIST_GATE 0.20 — fixiert VOR dem Vorher-Lauf (K1: alle 6
 * radial ergaben pairMinDist 0.0137, Gate klar verfehlt).
 */
import { describe, expect, it } from "vitest";
import { quadGlowMask } from "../src/render3d/fx";
import {
  EVOLUTION_SIGNATURES,
  EvoSignatureShape,
} from "../src/gfx/gen-fx";
import {
  evoForm,
  WEAPON_VFX_CORE_MIX,
  WEAPON_VFX_EVO_SIZE_PX,
  WEAPON_VFX_FORM,
  WEAPON_VFX_HEIGHT,
  WEAPON_VFX_HEIGHT_OVERRIDE_M,
  WEAPON_VFX_IDS,
  WEAPON_VFX_INTENSITY,
  WEAPON_VFX_TTL_SHOT,
  weaponVfxPlan,
} from "../src/render3d/weaponsVfx";
import { PAL } from "../src/palette";

/** Paarweise-Distanz-Schwelle (fixiert vor dem Vorher-Lauf, Probe K1). */
const SHAPE_DIST_GATE = 0.2;

const RAD_BINS = 6;
const AZI_BINS = 12;
const SAMPLES = 64; // Raster über [-1,1]^2

/** Kennzahl-Vektor: [Radialprofil, Azimutprofil], L2-normiert (wie Probe). */
function shapeVector(form: number, variant: number): number[] {
  const radial = new Float64Array(RAD_BINS);
  const azim = new Float64Array(AZI_BINS);
  let total = 0;
  for (let iy = 0; iy < SAMPLES; iy++) {
    for (let ix = 0; ix < SAMPLES; ix++) {
      const u = (ix / (SAMPLES - 1)) * 2 - 1;
      const v = (iy / (SAMPLES - 1)) * 2 - 1;
      const m = quadGlowMask(u, v, form, variant);
      if (m <= 0) continue;
      const d = Math.hypot(u, v);
      if (d > 1) continue;
      radial[Math.min(RAD_BINS - 1, (d * RAD_BINS) | 0)] += m;
      let a = Math.atan2(v, u);
      a = (a + Math.PI * 2) % (Math.PI * 2);
      azim[Math.min(AZI_BINS - 1, (a / (Math.PI * 2) * AZI_BINS) | 0)] += m;
      total += m;
    }
  }
  expect(total).toBeGreaterThan(0);
  const vec = [...radial, ...azim];
  const norm = Math.hypot(...vec);
  return vec.map((x) => x / norm);
}

const EVO_IDS = Object.keys(EVOLUTION_SIGNATURES);

describe("Form folgt dem Rezept (K2-Mapping, kein neuer Rezept-Pfad)", () => {
  it("plan.form/variant je Evo = evoForm(shape, palette[0])", () => {
    for (const id of EVO_IDS) {
      const sig = EVOLUTION_SIGNATURES[id];
      const plan = weaponVfxPlan(id);
      expect(plan).not.toBeNull();
      const want = evoForm(sig.shape, sig.palette[0]);
      expect(plan!.form).toBe(want.form);
      expect(plan!.variant).toBe(want.variant);
      expect(plan!.variant).toBe(sig.palette[0] % 7);
    }
  });

  it("6/6 Evo haben unterschiedliche Form-Merkmale (Form-Code ODER Variante)", () => {
    const seen = new Map<string, { form: number; variant: number }>();
    for (const id of EVO_IDS) {
      const plan = weaponVfxPlan(id)!;
      const key = `${plan.form}:${plan.variant}`;
      // phoenix/thorn_storm teilen "splitter" — die VARIANTE muss trennen.
      expect(seen.has(key)).toBe(false);
      seen.set(key, { form: plan.form, variant: plan.variant });
    }
    expect(seen.size).toBe(EVO_IDS.length);
  });

  it("Rezept-Mapping-Tabelle (2D-SSOT-Faithfulness)", () => {
    expect(weaponVfxPlan("wrath_pendulum")!.form).toBe(WEAPON_VFX_FORM.ring);
    expect(weaponVfxPlan("thunder_seal")!.form).toBe(WEAPON_VFX_FORM.beam);
    expect(weaponVfxPlan("phoenix")!.form).toBe(WEAPON_VFX_FORM.splitter);
    expect(weaponVfxPlan("thorn_storm")!.form).toBe(WEAPON_VFX_FORM.splitter);
    expect(weaponVfxPlan("eternal_winter")!.form).toBe(WEAPON_VFX_FORM.cloudIce);
    expect(weaponVfxPlan("soul_beacon")!.form).toBe(WEAPON_VFX_FORM.wisp);
    // Varianten trennen die zwei Splitter-/Cloud-Paare:
    expect(weaponVfxPlan("phoenix")!.variant).not.toBe(weaponVfxPlan("thorn_storm")!.variant);
    // cloud-Hauptindex 9 → Eiswolke, sonst Wisp (2D-Zweig palette[0] === 9):
    expect(EVOLUTION_SIGNATURES.eternal_winter.palette[0]).toBe(9);
    expect(EVOLUTION_SIGNATURES.soul_beacon.palette[0]).not.toBe(9);
  });

  it("Basis-Waffen-Schüsse bleiben radial (Form 0, Variante 0)", () => {
    for (const id of WEAPON_VFX_IDS) {
      const plan = weaponVfxPlan(id)!;
      if (plan.evolution) continue;
      expect(plan.shape).toBe("shot");
      expect(plan.form).toBe(WEAPON_VFX_FORM.radial);
      expect(plan.variant).toBe(0);
    }
  });
});

describe("6/6 Evo paarweise unterscheidbar in der Shape-Kennzahl", () => {
  it(`paarweise Distanz > ${SHAPE_DIST_GATE} (Gate fixiert vor dem Vorher-Lauf)`, () => {
    const vecs = new Map<string, number[]>();
    for (const id of EVO_IDS) {
      const plan = weaponVfxPlan(id)!;
      vecs.set(id, shapeVector(plan.form, plan.variant));
    }
    const dists: Array<[string, number]> = [];
    for (let i = 0; i < EVO_IDS.length; i++) {
      for (let j = i + 1; j < EVO_IDS.length; j++) {
        const a = vecs.get(EVO_IDS[i])!;
        const b = vecs.get(EVO_IDS[j])!;
        const d = Math.hypot(...a.map((x, k) => x - b[k]));
        dists.push([`${EVO_IDS[i]}~${EVO_IDS[j]}`, d]);
        expect(d).toBeGreaterThan(SHAPE_DIST_GATE);
      }
    }
    // Referenz: Vorher (alle radial) lag bei 0.0137 — der Sprung ist die Karte.
    const min = Math.min(...dists.map(([, d]) => d));
    expect(min).toBeGreaterThan(SHAPE_DIST_GATE);
  });

  it("keine Evo liest noch wie der alte Radial-Blob (Distanz zur Radial-Referenz > Gate)", () => {
    // Der Ring ist absichtlich 8-fold symmetrisch (niedrige Azimut-Anisotropie)
    // — seine Signatur sitzt im Radialprofil (Peak am Band, nicht im Zentrum).
    // Kriterium für ALLE: Abstand zum radialen Referenz-Vektor (der Vorher-
    // Form, in der alle 6 identisch lasen).
    const radialRef = shapeVector(WEAPON_VFX_FORM.radial, 0);
    for (const id of EVO_IDS) {
      const plan = weaponVfxPlan(id)!;
      const vec = shapeVector(plan.form, plan.variant);
      const d = Math.hypot(...vec.map((x, k) => x - radialRef[k]));
      expect(d).toBeGreaterThan(SHAPE_DIST_GATE);
    }
  });
});

describe("Maske-Vertrag (TS-Spiegel = Shader-Formel)", () => {
  it("radiale Maske ist bitgleich zur bisherigen Formel ((1-d)²)", () => {
    for (let i = 0; i <= 16; i++) {
      const u = (i / 16) * 2 - 1;
      for (let j = 0; j <= 16; j += 4) {
        const v = (j / 16) * 2 - 1;
        const d = Math.hypot(u, v);
        const want = Math.max(0, 1 - d) ** 2;
        expect(quadGlowMask(u, v, WEAPON_VFX_FORM.radial, 0)).toBeCloseTo(want, 12);
      }
    }
  });

  it("alle Formen: finite Werte, kein NaN, oberhalb 0 im Kern", () => {
    for (let form = 0; form <= 5; form++) {
      for (let variant = 0; variant <= 6; variant++) {
        const center = quadGlowMask(0, 0, form, variant);
        expect(center).toBeGreaterThan(0);
        expect(Number.isFinite(center)).toBe(true);
        const rand = quadGlowMask(0.7, -0.35, form, variant);
        expect(Number.isFinite(rand)).toBe(true);
        expect(rand).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("Splitter-Varianten erzeugen wirklich verschiedene Speichenzahl (4+variant%3)", () => {
    // phoenix: palette[0] 20 → variant 6 → 4 Speichen; thorn_storm: 30 → 2 → 6.
    const phoenix = EVOLUTION_SIGNATURES.phoenix.palette[0];
    const thorn = EVOLUTION_SIGNATURES.thorn_storm.palette[0];
    expect(phoenix % 7).toBe(6);
    expect(thorn % 7).toBe(2);
    const vA = shapeVector(WEAPON_VFX_FORM.splitter, phoenix % 7);
    const vB = shapeVector(WEAPON_VFX_FORM.splitter, thorn % 7);
    expect(Math.hypot(...vA.map((x, k) => x - vB[k]))).toBeGreaterThan(SHAPE_DIST_GATE);
  });
});

describe("Kein Off-Palette / Balance unverändert (Form ist der EINZIGE Hebel)", () => {
  it("Farben/Intensität/TTL/Größe/Höhe der Evo-Pläne unverändert", () => {
    for (const id of EVO_IDS) {
      const sig = EVOLUTION_SIGNATURES[id];
      const plan = weaponVfxPlan(id)!;
      // Farbe exakt nach der PAL-Mischformel (Kern bleibt 2D-SSOT):
      const mix = WEAPON_VFX_CORE_MIX[id];
      const mixT = mix?.t ?? 0;
      const mixCore = mix?.with ?? sig.palette[0];
      const want = [0, 1, 2].map((k) => {
        const base = ((PAL[sig.palette[0]] >> ((2 - k) * 8)) & 255) / 255;
        const target = ((PAL[mixCore] >> ((2 - k) * 8)) & 255) / 255;
        return base + (target - base) * mixT;
      });
      expect(plan.r).toBeCloseTo(want[0], 12);
      expect(plan.g).toBeCloseTo(want[1], 12);
      expect(plan.b).toBeCloseTo(want[2], 12);
      expect(plan.ttl).toBe(sig.deathLifetime);
      expect(plan.intensity).toBe(WEAPON_VFX_INTENSITY.signature);
      expect(plan.height).toBe(WEAPON_VFX_HEIGHT_OVERRIDE_M[id] ?? WEAPON_VFX_HEIGHT.signature);
      expect(plan.size).toBeCloseTo(
        (WEAPON_VFX_EVO_SIZE_PX[id] ?? 96) / 32, 12,
      );
      expect(plan.shape).toBe(sig.shape as EvoSignatureShape);
    }
  });

  it("Schuss-Vertrag unverändert (TTL/Intensität/Höhe)", () => {
    expect(WEAPON_VFX_TTL_SHOT).toBe(0.14);
    expect(WEAPON_VFX_INTENSITY.shot).toBe(0.74);
    expect(WEAPON_VFX_HEIGHT.shot).toBe(0.9);
    expect(WEAPON_VFX_HEIGHT.signature).toBe(0.7);
  });
});
