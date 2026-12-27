/**
 * K2/K3/K4 Lane m11-render3d-fx-shapes: Struktur + Kern-Chroma der 12
 * Waffen-/Evo-Signaturen im 3D-Quad-Pfad.
 *
 * Belegt (Kennzahlen ohne WebGL — der Probe scripts/m11-fx-shapes-probe.mjs
 * belegt, dass das GERENDERTE Bild derselben Kennzahl folgt):
 * 1. STRUKTUR (K2): alle 12 Signaturen haben ≥ 2 Form-Bausteine (Haupt-Quad +
 *    Satelliten); der Haupt-Quad trägt exakt die Plan-Werte (Pins der
 *    Nachbartests), die Satelliten formen Silhouetten (Funken/Kristall-Ring/
 *    Ketten-Pendel/Blitz/Wisp). MultiQuad=false stellt den Ein-Quad-Pfad
 *    bitgleich wieder her. Spawn deterministisch, kein Ring-Verstoß.
 * 2. KERN-CHROMA (K3): die 3 Neutralton-Effekte (frost/eternal_winter/
 *    soul_beacon) liegen plan-seitig am PAL-Chroma-Deckel (0.05–0.09, hier
 *    als Vorher dokumentiert und gepinnt) und erreichen NACH dem Glow-Chroma-
 *    Boost (FX_GLOW_CHROMA, gleiche Formel wie der Quad-Shader) Kern-Chroma
 *    > 0.05 — der Boost kompensiert die Post-Desaturierung gedimmter
 *    additiver Werte direkt an der Quelle (post.ts ist fremd, Konsum nur über
 *    die bestehende Post-API).
 * 3. NEAR-WHITE-KORRIDOR (K3): auch nach Boost gilt max(Kanal) × Intensität
 *    ≤ 0.76 (nie > 1.0) — gerenderte Near-White-Anteile bleiben im Korridor
 *    der Vorgänger-Lane (≤ 4.16 %, Probe-Nachweis).
 * 4. CAPS/PERF (K4): FX_CAP_DEFAULT 64/12 und FX_QUAD_CAPACITY 128 unverändert;
 *    12 Signaturen mit allen Bausteinen passen zusammen unter das Quad-Cap;
 *    p95 der Update-Kosten bei vollem Slot-Pool ≤ 0.2 ms (iGPU-Maßstab der
 *    Vorgänger-Lane, CPU-Seite des Frame-Pfads).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — Node-Typen (s. o.)
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-ignore Node-Typen
import process from "node:process";
import * as THREE from "three";
import {
  FxLayer,
  FX_CAP_DEFAULT,
  FX_GLOW_CHROMA,
  FX_MULTI_QUAD,
  FX_QUAD_CAPACITY,
  FX_RING_CAPACITY,
  glowChroma,
} from "../src/render3d/fx";
import { WEAPON_VFX_FORM, WEAPON_VFX_IDS, WEAPON_VFX_INTENSITY, weaponVfxPlan } from "../src/render3d/weaponsVfx";
import { SimEventRing } from "../src/sim/events";

const FX_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/fx.ts", import.meta.url)),
  "utf8",
);

/** Kern-Chroma (max−min Kanal) eines normalisierten Tripels. */
function chroma(r: number, g: number, b: number): number {
  return Math.max(r, g, b) - Math.min(r, g, b);
}

/** Frische Ebene + Ring (Szene ohne Kamera — Tests brauchen kein Rendering). */
function makeFx(options = {}): { fx: FxLayer; ring: SimEventRing } {
  const ring = new SimEventRing(64);
  const fx = new FxLayer(new THREE.Scene(), ring, options);
  return { fx, ring };
}

describe("fx-shapes: Mehr-Quad-Struktur je Signatur (K2)", () => {
  it("alle 12 Signaturen haben ≥ 2 Form-Bausteine; Haupt-Quad = Plan-Identität", () => {
    for (const id of WEAPON_VFX_IDS) {
      const plan = weaponVfxPlan(id)!;
      expect(plan.quads.length, `Bausteine ${id}`).toBeGreaterThanOrEqual(2);
      const main = plan.quads[0];
      expect(main.dx, `${id} main.dx`).toBe(0);
      expect(main.dz, `${id} main.dz`).toBe(0);
      expect(main.dHeight, `${id} main.dHeight`).toBe(0);
      expect(main.sizeMul, `${id} main.sizeMul`).toBe(1);
      expect(main.intensityMul, `${id} main.intensityMul`).toBe(1);
      if (plan.evolution) {
        // Evo: Haupt-Baustein trägt exakt die gepinnte evoForm-Maske.
        expect(main.form, `${id} main.form`).toBe(plan.form);
        expect(main.variant, `${id} main.variant`).toBe(plan.variant);
      } else {
        // Shot: plan-seitig radial gepinnt (render3d-evo-shape), die Form-
        // Silhouette trägt der Mehr-Quad-Pfad.
        expect(plan.form, `${id} plan.form radial`).toBe(WEAPON_VFX_FORM.radial);
        expect(plan.variant, `${id} plan.variant`).toBe(0);
      }
      for (const q of plan.quads) {
        expect(q.sizeMul).toBeGreaterThan(0);
        expect(q.intensityMul).toBeGreaterThan(0);
        expect(Number.isFinite(q.dx + q.dz + q.dHeight)).toBe(true);
      }
    }
  });

  it("Form-Mapping je Signatur (Silhouetten): beam/splitter/ring/wisp sitzen am rechten Baustein", () => {
    const formOf = (id: string) => weaponVfxPlan(id)!.quads.map((q) => q.form);
    // Beam-Form: thunder_seal (Haupt) + storm (Haupt, Gewitter-Blitz).
    expect(formOf("thunder_seal")[0]).toBe(WEAPON_VFX_FORM.beam);
    expect(formOf("storm")[0]).toBe(WEAPON_VFX_FORM.beam);
    // Splitter-Muster: phoenix/thorn_storm (Haupt) + thorn (Haupt).
    expect(formOf("phoenix")[0]).toBe(WEAPON_VFX_FORM.splitter);
    expect(formOf("thorn_storm")[0]).toBe(WEAPON_VFX_FORM.splitter);
    expect(formOf("thorn")[0]).toBe(WEAPON_VFX_FORM.splitter);
    // Kristall-Ring: eternal_winter trägt Splitter-Kristalle als Satelliten.
    expect(formOf("eternal_winter")[0]).toBe(WEAPON_VFX_FORM.cloudIce);
    expect(formOf("eternal_winter")).toContain(WEAPON_VFX_FORM.splitter);
    // Ketten-/Pendel-Silhouette: flail UND wrath_pendulum tragen Ring-Glieder.
    expect(formOf("flail")).toContain(WEAPON_VFX_FORM.ring);
    expect(formOf("wrath_pendulum")).toContain(WEAPON_VFX_FORM.ring);
    // Schwebender Geist-Wisp: soul_beacon trägt Kern + Umkreis-Wispen.
    expect(formOf("soul_beacon").every((f) => f === WEAPON_VFX_FORM.wisp)).toBe(true);
    expect(formOf("soul_beacon").length).toBeGreaterThanOrEqual(3);
    // Laternen-Ring + Glut-Funken + Eiskristalle als Shot-Satelliten.
    expect(formOf("lantern")).toContain(WEAPON_VFX_FORM.ring);
    expect(formOf("ember")).toContain(WEAPON_VFX_FORM.splitter);
    expect(formOf("frost")).toContain(WEAPON_VFX_FORM.splitter);
  });

  it("spawn schreibt alle Bausteine in die BESTEHENDE Gruppe; Flag aus = Ein-Quad-Pfad bitgleich", () => {
    for (const id of WEAPON_VFX_IDS) {
      const plan = weaponVfxPlan(id)!;
      const multi = makeFx();
      multi.fx.spawnWeaponFx(plan, 1.5, -2.25, 7);
      multi.fx.update(1 / 60); // liveQuads zählt im Frame-Update
      // Vertragsänderung 2026-12-02 (#34635, Auftrag Vorgabe/Team): frost/flail
      // sind Boden-Decals (groundFx.ts, Styleguide §5 Ebene 2) — sie schreiben
      // KEINE Billboards mehr, sondern genau ein Decal je Schwung. Die
      // Satelliten-Specs bleiben im Plan (weaponVfxQuads, Pin unten).
      if (plan.ground) {
        expect(multi.fx.metrics.liveQuads, `Boden-Decal ${id}`).toBe(0);
        expect(multi.fx.metrics.groundLive + multi.fx.metrics.groundKind, `${id} Decal`).toBeGreaterThan(0);
        continue;
      }
      expect(multi.fx.metrics.liveQuads, `Multi-Quads ${id}`).toBe(plan.quads.length);
      // Haupt-Quad zuerst (Slot-Index 0) mit exakt den Plan-Werten (Pins).
      const main = multi.fx.quads[0];
      expect(main.active).toBe(true);
      expect(main.size).toBeCloseTo(plan.size, 12);
      expect(main.height).toBeCloseTo(plan.height, 12);
      expect(main.intensity).toBeCloseTo(plan.intensity, 12);
      if (plan.evolution) expect(main.form).toBe(plan.form);
      // Satelliten: kleinere Intensität, eigene Form/Baustein-Parameter.
      if (plan.quads.length > 1) {
        const sat = multi.fx.quads[1];
        expect(sat.active).toBe(true);
        expect(sat.intensity).toBeCloseTo(plan.intensity * plan.quads[1].intensityMul, 12);
        expect(sat.size).toBeCloseTo(plan.size * plan.quads[1].sizeMul, 12);
      }
      // Flag aus: exakt EIN Quad mit Plan-Werten (Vorgänger-Vertrag).
      const single = makeFx({ multiQuad: false });
      single.fx.spawnWeaponFx(plan, 1.5, -2.25, 7);
      single.fx.update(1 / 60);
      expect(single.fx.metrics.liveQuads, `Ein-Quad ${id}`).toBe(1);
      const s = single.fx.quads[0];
      expect(s.size).toBeCloseTo(plan.size, 12);
      expect(s.form).toBe(plan.form);
      expect(s.variant).toBe(plan.variant);
    }
    expect(FX_MULTI_QUAD).toBe(true); // Feature-Flag: Spiel-Pfad = Mehr-Quad
  });

  it("Baustein-Spawn ist deterministisch (bitgleiche Slot-Stände bei fixem SeedSalt)", () => {
    const run = () => {
      const { fx } = makeFx();
      for (const id of WEAPON_VFX_IDS) fx.spawnWeaponFx(weaponVfxPlan(id)!, 0.5, 0.5, 7);
      fx.update(1 / 60);
      return fx.quads.map((s) => `${s.active ? 1 : 0}:${s.x.toFixed(9)}:${s.effIntensity.toFixed(9)}`).join("|");
    };
    expect(run()).toBe(run());
  });

  it("Ring bleibt unberührt (plan-getrieben, kein Push/Drain-Verstoß)", () => {
    const { fx, ring } = makeFx();
    const pushedBefore = ring.pushed;
    for (const id of WEAPON_VFX_IDS) fx.spawnWeaponFx(weaponVfxPlan(id)!, 0.5, 0.5, 1);
    expect(ring.count).toBe(0);
    expect(ring.pushed).toBe(pushedBefore);
  });
});

describe("fx-shapes: Kern-Chroma gegen Neutralton-Konvergenz (K3)", () => {
  /** Plan-Kern-Chroma der Vorgänger-Probe (fx-shapes-probe-vorher.json) — SSOT-Doku. */
  const NEUTRAL = ["frost", "eternal_winter", "soul_beacon"] as const;

  it("Boost-Formel gepinnt (FX_GLOW_CHROMA) und im Quad-Shader verdrahtet", () => {
    expect(FX_GLOW_CHROMA).toEqual({ boostMax: 2.0, fullChroma: 0.15 });
    expect(FX_SOURCE).toMatch(/vec3 c = glowChroma\(vCol\.rgb\) \* vCol\.a \* m \* flick/);
    // Spiegel-Vertrag komplett: dieselben Luma-Gewichte in GLSL und TS-Spiegel.
    expect(FX_SOURCE).toContain("vec3(0.299, 0.587, 0.114)");
  });

  it("chromatische Farben (chroma ≥ 0.15 — alle Sim-Event-Farben) bleiben bitgleich", () => {
    for (const [r, g, b] of [
      [239 / 255, 145 / 255, 48 / 255], // flameBright (HIT)
      [168 / 255, 74 / 255, 33 / 255], // emberOrange (DEATH)
      [255 / 255, 215 / 255, 122 / 255], // lantern (CHEST)
      [184 / 255, 48 / 255, 63 / 255], // crimson (BOSS)
      [255 / 255, 238 / 255, 176 / 255], // glow (LEVEL_UP)
    ]) {
      const [br, bg, bb] = glowChroma(r, g, b);
      expect(br).toBeCloseTo(r, 12);
      expect(bg).toBeCloseTo(g, 12);
      expect(bb).toBeCloseTo(b, 12);
    }
  });

  it("die 3 Neutralton-Effekte: Plan-Chroma am PAL-Deckel (Vorher gepinnt), geboostet > 0.05", () => {
    for (const id of NEUTRAL) {
      const plan = weaponVfxPlan(id)!;
      const before = chroma(plan.r, plan.g, plan.b);
      // Vorher (PAL-Chroma-Deckel, Probe fx-shapes-probe-vorher): < 0.10.
      expect(before, `${id} Plan-Chroma (Vorher)`).toBeLessThan(0.1);
      const [br, bg, bb] = glowChroma(plan.r, plan.g, plan.b);
      const after = chroma(br, bg, bb);
      expect(after, `${id} geboostetes Kern-Chroma`).toBeGreaterThan(0.05);
    }
  });

  it("die 3 Neutralton-Effekte werden nicht auf denselben Grau-Ton geboostet (Paar-Distanz)", () => {
    const boosted = NEUTRAL.map((id) => {
      const p = weaponVfxPlan(id)!;
      return glowChroma(p.r, p.g, p.b);
    });
    for (let i = 0; i < boosted.length; i++) {
      for (let j = i + 1; j < boosted.length; j++) {
        const d = Math.hypot(
          boosted[i][0] - boosted[j][0],
          boosted[i][1] - boosted[j][1],
          boosted[i][2] - boosted[j][2],
        );
        expect(d, `${NEUTRAL[i]}~${NEUTRAL[j]}`).toBeGreaterThan(0.02);
      }
    }
  });
});

describe("fx-shapes: Near-White-Korridor nach Boost (K3)", () => {
  it("max(geboosteter Kanal) × Intensität ≤ 0.76, nie > 1.0 (alle 12)", () => {
    // Korridor-Pin: 0.76 = effektiver Max-Kanal der Vorgänger-Lane
    // (WEAPON_VFX_INTENSITY.signature; shots 0.74 liegen darunter).
    const CORRIDOR = WEAPON_VFX_INTENSITY.signature;
    for (const id of WEAPON_VFX_IDS) {
      const plan = weaponVfxPlan(id)!;
      const [br, bg, bb] = glowChroma(plan.r, plan.g, plan.b);
      const maxBoosted = Math.max(br, bg, bb);
      expect(maxBoosted * plan.intensity, `${id} effektiver Max-Kanal`).toBeLessThanOrEqual(CORRIDOR);
      expect(maxBoosted).toBeLessThanOrEqual(1.0);
    }
  });
});

describe("fx-shapes: Caps + Frame-Kosten (K4)", () => {
  it("Caps unverändert (64/12, Kapazität 128/16) und 12 Signaturen passen unter das Quad-Cap", () => {
    expect(FX_CAP_DEFAULT).toEqual({ quads: 64, rings: 12 });
    expect(FX_QUAD_CAPACITY).toBe(128);
    expect(FX_RING_CAPACITY).toBe(16);
    const { fx } = makeFx();
    for (const id of WEAPON_VFX_IDS) fx.spawnWeaponFx(weaponVfxPlan(id)!, 0.5, 0.5, 1);
    fx.update(1 / 60);
    expect(fx.metrics.liveQuads).toBeLessThanOrEqual(FX_CAP_DEFAULT.quads);
    expect(fx.metrics.capSkippedQuads).toBe(0);
  });

  it("p95 der Update-Kosten bei vollem Slot-Pool ≤ 0.2 ms (iGPU-Maßstab, CPU-Seite)", () => {
    const { fx } = makeFx();
    // Slot-Pool füllen: 12 Signaturen × Bausteine, mehrfach (Cursor läuft um).
    for (let round = 0; round < 12; round++) {
      for (const id of WEAPON_VFX_IDS) {
        fx.spawnWeaponFx(weaponVfxPlan(id)!, (round % 5) * 0.5, -(round % 3) * 0.75, round);
      }
    }
    fx.update(1 / 60); // Warmup (JIT)
    const samples: number[] = [];
    for (let i = 0; i < 600; i++) {
      const c0 = process.cpuUsage();
      fx.update(1 / 60);
      const cd = process.cpuUsage(c0);
      samples.push((cd.user + cd.system) / 1000); // CPU-Zeit in ms (K524)
    }
    samples.sort((a, b) => a - b);
    const p95 = samples[Math.floor(samples.length * 0.95)];
    expect(p95, `p95 Update (liveQuads ${fx.metrics.liveQuads})`).toBeLessThanOrEqual(0.2);
  });
});
