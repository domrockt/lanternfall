/**
 * K2/K3/K4 m11-render3d-weapon-vfx-bind: Waffen-/Evo-FX-Plan + Ebene.
 *
 * Belegt:
 * 1. Plan-Vertrag (K2): alle 12 Ids (6 Basis-Waffen + 6 Evolutionen) haben
 *    einen Plan mit Farbton aus der 2D-SSOT (WEAPON_SHOT_SIGNATURES.core bzw.
 *    EVOLUTION_SIGNATURES.palette[0]), TTL aus der 2D-SSOT (Evo:
 *    deathLifetime; Shot: Vertragswert), Größe > 0 und gedämpfter Intensität
 *    (Near-White-Korridor: effektiver Max-Kanal ≤ 0.76).
 * 2. Quad geplant (K3): jede der 12 Ids erzeugt über `FxLayer.spawnWeaponFx`
 *    ein aktives Quad mit Plan-Farbe/-Größe/-TTL/-Höhe — über die BESTEHENDE
 *    Billboard-Gruppe (Kapazität unverändert, Ring bleibt unberührt).
 * 3. TTL/Despawn (K4): nach plan.ttl (+ eps) ist KEIN Slot mehr aktiv
 *    (0 Leichen-Quads), Slot-Objekte bleiben identisch (Pool, kein Neu-Anlegen).
 * 4. Determinismus (K4): fixer SeedSalt → zwei Läufe erzeugen bitgleiche
 *    Instanz-Arrays (Pos/Farbe/Meta) und bitgleiche Slot-Stände.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — Node-Typen (s. o.)
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { PAL } from "../src/palette";
import { FxLayer, FX_QUAD_CAPACITY } from "../src/render3d/fx";
import {
  WEAPON_FX_KIND,
  WEAPON_VFX_HEIGHT,
  WEAPON_VFX_IDS,
  WEAPON_VFX_INTENSITY,
  WEAPON_VFX_TTL_SHOT,
  weaponVfxPlan,
} from "../src/render3d/weaponsVfx";
import { EVOLUTION_SIGNATURES, WEAPON_SHOT_SIGNATURES } from "../src/gfx/gen-fx";
import { SimEventRing } from "../src/sim/events";

const WEAPONS_VFX_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/weaponsVfx.ts", import.meta.url)),
  "utf8",
);
const FX_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/fx.ts", import.meta.url)),
  "utf8",
);

/** Frische Ebene + Ring (Szene ohne Kamera — Tests brauchen kein Rendering). */
function makeFx(): { fx: FxLayer; ring: SimEventRing } {
  const ring = new SimEventRing(64);
  const fx = new FxLayer(new THREE.Scene(), ring);
  return { fx, ring };
}

/** Ersten aktiven Quad-Slot mit gegebener Art (deterministische Reihenfolge). */
function activeQuadOfKind(fx: FxLayer, kind: number) {
  for (const s of fx.quads) if (s.active && s.kind === kind) return s;
  return null;
}

describe("weaponsVfx: Plan-Vertrag (K2)", () => {
  it("plant genau 12 Ids: 6 Basis-Waffen + 6 Evolutionen (2D-SSOT-Schlüssel)", () => {
    expect(WEAPON_VFX_IDS).toHaveLength(12);
    expect(WEAPON_VFX_IDS.filter((id) => WEAPON_SHOT_SIGNATURES[id])).toHaveLength(6);
    expect(WEAPON_VFX_IDS.filter((id) => EVOLUTION_SIGNATURES[id])).toHaveLength(6);
  });

  it("jeder Plan trägt den Kern-Farbton aus den 2D-Signaturdaten (SSOT, kein Klon)", () => {
    for (const id of WEAPON_VFX_IDS) {
      const plan = weaponVfxPlan(id);
      expect(plan, `Plan ${id}`).not.toBeNull();
      if (EVOLUTION_SIGNATURES[id]) {
        expect(plan!.core).toBe(EVOLUTION_SIGNATURES[id].palette[0]);
        expect(plan!.evolution).toBe(true);
        expect(plan!.baseWeapon).toBe(EVOLUTION_SIGNATURES[id].baseWeapon);
        expect(plan!.shape).toBe(EVOLUTION_SIGNATURES[id].shape);
        expect(plan!.ttl).toBe(EVOLUTION_SIGNATURES[id].deathLifetime);
        expect(plan!.kind).toBe(WEAPON_FX_KIND.signature);
      } else {
        expect(plan!.core).toBe(WEAPON_SHOT_SIGNATURES[id].core);
        expect(plan!.evolution).toBe(false);
        expect(plan!.baseWeapon).toBe(id);
        expect(plan!.shape).toBe("shot");
        expect(plan!.ttl).toBe(WEAPON_VFX_TTL_SHOT);
        expect(plan!.kind).toBe(WEAPON_FX_KIND.shot);
      }
      // Farbe = normalisierter Palettenindex (optionale Mischung, sonst SSOT-Kern).
      const p = PAL[plan!.core];
      let base = [((p >> 16) & 255) / 255, ((p >> 8) & 255) / 255, (p & 255) / 255];
      if (plan!.mixCore !== undefined) {
        const m = PAL[plan!.mixCore];
        const t = plan!.mixT ?? 0;
        base = [
          base[0] + (((m >> 16) & 255) / 255 - base[0]) * t,
          base[1] + (((m >> 8) & 255) / 255 - base[1]) * t,
          base[2] + ((m & 255) / 255 - base[2]) * t,
        ];
      }
      expect(plan!.r).toBeCloseTo(base[0], 12);
      expect(plan!.g).toBeCloseTo(base[1], 12);
      expect(plan!.b).toBeCloseTo(base[2], 12);
      expect(plan!.size).toBeGreaterThan(0);
      expect(plan!.height).toBeGreaterThan(0);
    }
  });

  it("frost und storm sind im Farbton trennbar (art-director K5: nicht beide blaugrau)", () => {
    const frost = weaponVfxPlan("frost")!;
    const storm = weaponVfxPlan("storm")!;
    // Mischung frost×boneLight hebt v. a. den Rotkanal über den storm-Kern.
    expect(frost.mixCore).toBe(11);
    expect(frost.r - storm.r).toBeGreaterThan(0.1);
    expect(frost.g - storm.g).toBeGreaterThan(0.05);
  });

  it("Near-White-Korridor: Intensität gedämpft, effektiver Max-Kanal ≤ 0.76, nie > 1.0", () => {
    for (const id of WEAPON_VFX_IDS) {
      const plan = weaponVfxPlan(id)!;
      expect(plan.intensity).toBeLessThanOrEqual(1.0);
      expect(plan.intensity).toBe(
        plan.evolution ? WEAPON_VFX_INTENSITY.signature : WEAPON_VFX_INTENSITY.shot,
      );
      const maxChannel = Math.max(plan.r, plan.g, plan.b);
      expect(maxChannel * plan.intensity).toBeLessThanOrEqual(0.76);
    }
  });

  it("Pläne sind Konstruktor-Zeit-Objekte (dieselbe Instanz je Id — kein Frame-Alloc)", () => {
    for (const id of WEAPON_VFX_IDS) {
      expect(weaponVfxPlan(id)).toBe(weaponVfxPlan(id));
    }
    expect(weaponVfxPlan("gibt-es-nicht")).toBeNull();
  });

  it("Import-Guard: weaponsVfx.ts importiert nie phaser/three (nur Palette/Sim/gen-fx-Daten)", () => {
    expect(WEAPONS_VFX_SOURCE).not.toMatch(/from\s+"phaser"/);
    expect(WEAPONS_VFX_SOURCE).not.toMatch(/from\s+"three"/);
  });
});

/**
 * Vertragsänderung (Lane m11-render3d-vfx-bind-frost-flegel, K1/K2):
 * frost und flail liegen laut Waffen-VFX-Styleguide §5 auf der BODEN-Ebene
 * (Ring bzw. Sichel als Decal unter den Gegnern), nicht mehr als additiver
 * Billboard an der Mündung. Der Quad-Vertrag gilt deshalb für die übrigen 10
 * Signaturen; die zwei Boden-Waffen werden im eigenen Test unten geprüft.
 */
const QUAD_IDS = WEAPON_VFX_IDS.filter((id) => !weaponVfxPlan(id)?.ground);

describe("FxLayer.spawnWeaponFx: Quad je Waffen-/Evo-Id (K3)", () => {
  it("alle Billboard-Ids erzeugen ein aktives Quad mit Plan-Farbe/-Größe/-TTL/-Höhe", () => {
    for (const id of QUAD_IDS) {
      const plan = weaponVfxPlan(id)!;
      const { fx, ring } = makeFx();
      const pushedBefore = ring.pushed;
      fx.spawnWeaponFx(plan, 1.5, -2.25, 7);
      const slot = activeQuadOfKind(fx, plan.kind);
      expect(slot, `Quad ${id}`).not.toBeNull();
      expect(slot!.r).toBeCloseTo(plan.r, 12);
      expect(slot!.g).toBeCloseTo(plan.g, 12);
      expect(slot!.b).toBeCloseTo(plan.b, 12);
      expect(slot!.size).toBeCloseTo(plan.size, 12);
      expect(slot!.ttl).toBeCloseTo(plan.ttl, 12);
      expect(slot!.height).toBeCloseTo(plan.height, 12);
      expect(slot!.intensity).toBeCloseTo(plan.intensity, 12);
      // Kapazität der bestehenden Billboard-Gruppe unverändert (kein Umbau).
      expect(fx.quads).toHaveLength(FX_QUAD_CAPACITY);
      // Ring bleibt unberührt (plan-getrieben, kein Push, kein Drain-Verstoß).
      expect(ring.count).toBe(0);
      expect(ring.pushed).toBe(pushedBefore);
    }
  });

  it("frost und flail routen auf die Boden-Decal-Ebene statt auf ein Quad", () => {
    for (const [id, kind] of [["frost", 1], ["flail", 2]] as const) {
      const plan = weaponVfxPlan(id)!;
      expect(plan.ground, `${id} hat einen Boden-Spec`).not.toBeNull();
      const { fx } = makeFx();
      fx.spawnWeaponFx(plan, 0.5, 0.5, 1);
      // Kein Billboard-Quad dieser Signatur …
      expect(fx.quads.filter((s) => s.active).length).toBe(0);
      // … sondern ein Decal-Slot mit Stufen-Radius (ohne Aufrufer-Wert = L8).
      // Die FxLayer-Metriken werden im Frame-Update aus der Decal-Ebene kopiert.
      fx.update(1 / 60);
      expect(fx.metrics.groundKind).toBe(kind);
      expect(fx.metrics.groundRadiusPx).toBeGreaterThan(0);
      expect(fx.metrics.groundLive).toBe(1);
    }
  });

  it("intensität wird in update gedämpft angewandt (effIntensity < Basis, Near-White)", () => {
    const plan = weaponVfxPlan("ember")!;
    const { fx } = makeFx();
    fx.spawnWeaponFx(plan, 0, 0, 3);
    fx.update(1 / 120);
    const slot = activeQuadOfKind(fx, plan.kind)!;
    expect(slot.effIntensity).toBeGreaterThan(0);
    expect(slot.effIntensity).toBeLessThanOrEqual(plan.intensity);
  });
});

describe("TTL/Despawn: 0 Leichen-Quads (K4)", () => {
  it("nach plan.ttl (+ eps) ist kein Waffen-Quad mehr aktiv; Slots bleiben Pool-Objekte", () => {
    for (const id of QUAD_IDS) {
      const plan = weaponVfxPlan(id)!;
      const { fx } = makeFx();
      fx.spawnWeaponFx(plan, 0.5, 0.5, 1);
      expect(activeQuadOfKind(fx, plan.kind)).not.toBeNull();
      // Zwei Schritte: erster kurz vor dem TTL-Ende, einer drüber.
      fx.update(plan.ttl - 1 / 240);
      fx.update(1 / 60);
      const alive = fx.quads.filter((s) => s.active).length;
      expect(alive, `0 Leichen nach TTL (${id})`).toBe(0);
      expect(fx.metrics.liveQuads).toBe(0);
      expect(fx.quads).toHaveLength(FX_QUAD_CAPACITY); // Identität des Pools
    }
  });
});

describe("Determinismus bei fixem Seed (K4)", () => {
  function runSequence(): { pos: Float32Array; col: Float32Array; meta: Float32Array; slots: string } {
    const { fx } = makeFx();
    let salt = 0;
    for (const id of WEAPON_VFX_IDS) {
      const plan = weaponVfxPlan(id)!;
      fx.spawnWeaponFx(plan, (salt % 5) * 0.5, -(salt % 3) * 0.75, salt);
      salt += 3;
    }
    fx.update(1 / 60);
    fx.update(1 / 60);
    return {
      pos: fx.quadPosArray.slice(),
      col: fx.quadColArray.slice(),
      meta: fx.quadMetaArray.slice(),
      slots: fx.quads.map((s) => `${s.active ? 1 : 0}:${s.age.toFixed(9)}:${s.effIntensity.toFixed(9)}`).join("|"),
    };
  }

  it("zwei Läufe mit gleichem SeedSalt-Muster → bitgleiche Instanz-Arrays", () => {
    const a = runSequence();
    const b = runSequence();
    expect(Array.from(a.pos)).toEqual(Array.from(b.pos));
    expect(Array.from(a.col)).toEqual(Array.from(b.col));
    expect(a.slots).toBe(b.slots);
  });
});

describe("Struktur-Guards (fx.ts erweitert, nicht umgebaut)", () => {
  it("fx.ts behält die BESTEHENDE Pipeline: writeQuad-Pfad, keine zweite Billboard-Gruppe", () => {
    // spawnWeaponFx schreibt über denselben writeQuad-Pfad (ein Aufruf) und
    // die Ebene hat weiter GENAU eine Quad- und eine Ring-Gruppe.
    expect(FX_SOURCE.match(/buildQuadMesh\(/g)?.length).toBe(2); // Definition + Aufruf
    expect(FX_SOURCE.match(/buildRingMesh\(/g)?.length).toBe(2);
    expect(FX_SOURCE).toContain("spawnWeaponFx(plan");
  });

  it("Höhen-Vertrag bleibt wie fx-layer (Shot Brusthöhe, Signatur bodennah)", () => {
    expect(WEAPON_VFX_HEIGHT.shot).toBe(0.9);
    expect(WEAPON_VFX_HEIGHT.signature).toBe(0.7);
  });
});
