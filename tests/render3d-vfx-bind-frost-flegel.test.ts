/**
 * tests/render3d-vfx-bind-frost-flegel.test.ts — Lane
 * m11-render3d-vfx-bind-frost-flegel K4 (Vertrag des Boden-Decals).
 *
 * Geprüft wird der VERTRAG, nicht das Ist-Verhalten:
 *  1. Frame-Reihenfolge und `hold`-Ticks sind deterministisch (kein Interpolieren);
 *     Werte stammen aus den Rezept-JSONs (`~/games/.vfx/out/*.json`) und stehen
 *     als SSOT in `GROUND_FX_SETS`.
 *  2. Der sichtbare Decal-Radius == Hitbox-Radius der Stufe aus dem SSOT
 *     `src/data/weapons.ts` (±0,01 px) — auf JEDER Stufe, nicht nur L8.
 *  3. Das Decal liegt UNTER den Billboards (renderOrder + Gruppenreihenfolge)
 *     und folgt dem Relief (Vertex-Y = heightNearest + 0,03 m).
 *  4. L5-Rückschwung: gespiegelt + 100 ms versetzt, nur ab `count ≥ 2` im SSOT
 *     (flail L5–L8), Frost hat keinen Rückschwung.
 *  5. Live-Radius-Registry: Render-Pfad liest den zuletzt gefeuerten
 *     Hitbox-Radius der Sim (Weg ohne main.ts-Edit, s. Lane-Doku).
 */
import { describe, expect, it, beforeEach } from "vitest";
import {
  GROUND_FX_SETS,
  GROUND_FX_CAPACITY,
  GROUND_FX_LIFT_M,
  GROUND_FX_BACKSWING_DELAY_S,
  GroundFxLayer,
  groundFxDurationS,
  groundFxFrameAt,
  groundFxHalfExtentM,
  groundFxVisibleRadiusPx,
  type GroundFxAtlas,
} from "../src/render3d/groundFx";
import {
  WEAPON_VFX_GROUND,
  weaponVfxGroundLookup,
} from "../src/render3d/weaponsVfx";
import {
  liveWeaponRadiusPx,
  resetLiveWeaponRadiusPx,
  setLiveWeaponRadiusPx,
} from "../src/render3d/weaponRadiusLive";
import { WEAPONS } from "../src/data/weapons";
import { heightNearest } from "../src/render3d/worldfield";
import { pxToM, mToPx } from "../src/sim/units";

/** Fake-Atlas: 8×10 Tiles wie fx.ts (Tile-Index = Reihenfolge der Set-Frames). */
const atlas: GroundFxAtlas = {
  tileOf: (name: string) => {
    const frames: string[] = [];
    for (const set of Object.values(GROUND_FX_SETS)) {
      for (let f = 0; f < set.frames; f++) frames.push(`${set.id}-f${f}`);
    }
    return frames.indexOf(name);
  },
  cols: 8,
  rows: 10,
};

const weaponLevels = (id: string) =>
  (WEAPONS as Record<string, { levels?: readonly { radius?: number; count?: number }[] } | undefined>)[id]
    ?.levels ?? [];

describe("Boden-Decal: Frame-Reihenfolge und hold-Ticks", () => {
  it("frost-nova: 7 Frames à 1 Tick bei 20 fps, danach beendet", () => {
    const set = GROUND_FX_SETS["frost-nova"];
    expect(set.frames).toBe(7);
    expect(set.hold).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(set.fps).toBe(20);
    expect(groundFxDurationS(set)).toBeCloseTo(0.35, 6);
    // Tick-Grenzen exakt: 0,05 s je Frame, kein Interpolieren.
    for (let f = 0; f < 7; f++) {
      expect(groundFxFrameAt(set, f * 0.05)).toBe(f);
      expect(groundFxFrameAt(set, f * 0.05 + 0.049)).toBe(f);
    }
    expect(groundFxFrameAt(set, 0.35)).toBe(-1);
  });

  it("flail-swing: hold [1,3,1,1] = 300 ms, F2 wird 3 Ticks gehalten", () => {
    const set = GROUND_FX_SETS["flail-swing"];
    expect(set.frames).toBe(4);
    expect(set.hold).toEqual([1, 3, 1, 1]);
    expect(groundFxDurationS(set)).toBeCloseTo(0.3, 6);
    expect(groundFxFrameAt(set, 0.0)).toBe(0);
    expect(groundFxFrameAt(set, 0.049)).toBe(0);
    expect(groundFxFrameAt(set, 0.05)).toBe(1);
    // Der Follow-through (F2) bleibt 3 Ticks = 150 ms stehen.
    expect(groundFxFrameAt(set, 0.19)).toBe(1);
    expect(groundFxFrameAt(set, 0.20)).toBe(2);
    expect(groundFxFrameAt(set, 0.24)).toBe(2);
    expect(groundFxFrameAt(set, 0.25)).toBe(3);
    expect(groundFxFrameAt(set, 0.30)).toBe(-1);
  });

  it("Licht-Band des Flegels läuft im gleichen Takt wie das Decal", () => {
    const decal = GROUND_FX_SETS["flail-swing"];
    const light = GROUND_FX_SETS["flail-swing-light"];
    expect(light.hold).toEqual(decal.hold);
    expect(light.fps).toBe(decal.fps);
    expect(light.worldRadiusPx).toBe(decal.worldRadiusPx);
  });

  it("Frost hat kein additives Element (Rezept: kein Licht, kein Nebel)", () => {
    expect(WEAPON_VFX_GROUND.frost.light).toBeUndefined();
    expect(WEAPON_VFX_GROUND.flail.light?.id).toBe("flail-swing-light");
  });
});

describe("Boden-Decal: sichtbarer Radius = Hitbox-SSOT je Stufe", () => {
  for (const id of ["frost", "flail"] as const) {
    it(`${id}: jede Stufe aus src/data/weapons.ts trifft ±0,01 px`, () => {
      const set = WEAPON_VFX_GROUND[id].set;
      const levels = weaponLevels(id);
      expect(levels.length).toBeGreaterThanOrEqual(8);
      for (const l of levels) {
        const radius = l.radius ?? 0;
        expect(radius).toBeGreaterThan(0);
        const half = groundFxHalfExtentM(set.worldRadiusPx, radius);
        const seen = groundFxVisibleRadiusPx(half, set.worldRadiusPx);
        expect(Math.abs(seen - radius)).toBeLessThanOrEqual(0.01);
      }
    });
  }

  it("pxToM/mToPx-Rundlauf bleibt der einzige Umrechner", () => {
    expect(mToPx(pxToM(94))).toBeCloseTo(94, 6);
  });

  it("Radius 0 (kein Wert) liefert keine Geometrie (kein 0-m-Decall)", () => {
    expect(groundFxHalfExtentM(GROUND_FX_SETS["frost-nova"].worldRadiusPx, 0)).toBe(0);
    expect(groundFxHalfExtentM(0, 56)).toBe(0);
  });
});

describe("Flegel: Blickrichtung und L5-Rückschwung", () => {
  it("SSOT-Stufenbild entscheidet den Rückschwung: L1–L4 nein, L5–L8 ja", () => {
    const levels = weaponLevels("flail");
    for (const l of levels) {
      const radius = l.radius ?? 0;
      const look = weaponVfxGroundLookup("flail", radius);
      const both = (l.count ?? 1) >= 2;
      expect(look.backswing).toBe(both);
      expect(look.radiusPx).toBe(radius);
    }
  });

  it("Frost schwingt nie zurück (count = 1 auf allen Stufen)", () => {
    for (const l of weaponLevels("frost")) {
      expect(weaponVfxGroundLookup("frost", l.radius ?? 0).backswing).toBe(false);
    }
  });

  it("ohne Radius gilt L8 (Default des Live-Pfads)", () => {
    expect(weaponVfxGroundLookup("flail", 0)).toEqual({ radiusPx: 94, backswing: true });
    expect(weaponVfxGroundLookup("frost", 0)).toEqual({ radiusPx: 78, backswing: false });
  });

  it("Rückschwung ist 100 ms versetzt", () => {
    expect(GROUND_FX_BACKSWING_DELAY_S).toBeCloseTo(0.1, 6);
  });
});

describe("GroundFxLayer: unter den Billboards, Relief, Kick, Mirror", () => {
  let layer: GroundFxLayer;
  beforeEach(() => {
    layer = new GroundFxLayer(atlas);
    layer.setAtlasTexture({} as never); // Textur fertig = Slots rendern
  });

  it("renderOrder -10 liegt VOR (unter) den transparenten Billboards", () => {
    // Billboards der FX-/Gegner-Ebenen laufen bei renderOrder 0+ (Standard);
    // das Decal muss kleiner sein, sonst liegt es über den Gegnern.
    expect(layer.groundMesh.renderOrder).toBeLessThan(0);
    expect(layer.group.name).toBe("ground-fx");
  });

  it("additive Licht-Ebene: AdditiveBlending, renderOrder über dem Decal und unter 0", () => {
    const light = new GroundFxLayer(atlas, { additive: true, renderOrder: -9 });
    const mat = light.groundMesh.material as unknown as { blending: number; name: string };
    expect(light.group.name).toBe("ground-fx-light");
    expect(mat.name).toBe("ground-fx-light-material");
    expect(mat.blending).toBe(2 /* THREE.AdditiveBlending */);
    expect(light.groundMesh.renderOrder).toBeGreaterThan(layer.groundMesh.renderOrder);
    expect(light.groundMesh.renderOrder).toBeLessThan(0);
  });

  it("jeder Vertex folgt dem Relief (+0,03 m) statt flach zu liegen", () => {
    const set = GROUND_FX_SETS["flail-swing"];
    const half = groundFxHalfExtentM(set.worldRadiusPx, 56);
    expect(layer.spawn({ x: 3, z: 4, halfExtentM: half, rotationRad: 0.7, set, kick: true })).toBe(true);
    const pos = layer.groundMesh.geometry.getAttribute("position") as unknown as {
      array: Float32Array; count: number;
    };
    // Nur Slot 0 ist befüllt (Vertexte je Slot = (SEG+1)²).
    const vertsPerSlot = 33 * 33;
    let checked = 0;
    for (let v = 0; v < vertsPerSlot; v += 37) {
      const x = pos.array[v * 3];
      const y = pos.array[v * 3 + 1];
      const z = pos.array[v * 3 + 2];
      expect(y).toBeCloseTo(heightNearest(x, z) + GROUND_FX_LIFT_M, 5);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it("Kick verschiebt das Decal 1 px entgegen der Blickrichtung und nimmt ihn zurück", () => {
    const set = GROUND_FX_SETS["flail-swing"];
    const half = groundFxHalfExtentM(set.worldRadiusPx, 56);
    const rot = 0; // Blickrichtung +x
    const a = new GroundFxLayer(atlas);
    a.setAtlasTexture({} as never);
    const b = new GroundFxLayer(atlas);
    b.setAtlasTexture({} as never);
    a.spawn({ x: 0, z: 0, halfExtentM: half, rotationRad: rot, set, kick: false });
    b.spawn({ x: 0, z: 0, halfExtentM: half, rotationRad: rot, set, kick: true });
    const ax = (a.groundMesh.geometry.getAttribute("position") as unknown as { array: Float32Array }).array;
    const bx = (b.groundMesh.geometry.getAttribute("position") as unknown as { array: Float32Array }).array;
    // Erster Vertex (Ecke): Kick = -1 px in +x-Richtung = -1/32 m.
    expect(ax[0] - bx[0]).toBeCloseTo(1 / 32, 5);
    // Nach 33 ms ist der Kick zurückgenommen (nur 1 Ruckeln je Schwung).
    b.update(1 / 30 + 1e-4);
    const bx2 = (b.groundMesh.geometry.getAttribute("position") as unknown as { array: Float32Array }).array;
    expect(bx2[0]).toBeCloseTo(ax[0], 5);
  });

  it("Mirror spiegelt um die Blickachse (Rückschwung)", () => {
    const set = GROUND_FX_SETS["flail-swing"];
    const half = groundFxHalfExtentM(set.worldRadiusPx, 56);
    const plain = new GroundFxLayer(atlas);
    const mirrored = new GroundFxLayer(atlas);
    plain.spawn({ x: 0, z: 0, halfExtentM: half, rotationRad: 0, set });
    mirrored.spawn({ x: 0, z: 0, halfExtentM: half, rotationRad: 0, set, mirror: true });
    const pa = (plain.groundMesh.geometry.getAttribute("position") as unknown as { array: Float32Array }).array;
    const ma = (mirrored.groundMesh.geometry.getAttribute("position") as unknown as { array: Float32Array }).array;
    // Linke Kante (lx = -half) landet gespiegelt auf +half der anderen Ebene.
    expect(ma[0]).toBeCloseTo(-pa[0], 5);
  });

  it("verzögerter Rückschwung bleibt vor seiner Startzeit unsichtbar", () => {
    const set = GROUND_FX_SETS["flail-swing"];
    const half = groundFxHalfExtentM(set.worldRadiusPx, 56);
    layer.spawn({ x: 0, z: 0, halfExtentM: half, rotationRad: 0, set, delayS: GROUND_FX_BACKSWING_DELAY_S });
    layer.update(0.05);
    expect(layer.metrics.live).toBe(0);
    layer.update(0.06);
    expect(layer.metrics.live).toBe(1);
  });

  it("leere Ebene kostet keinen Draw-Call (visible aus, bis ein Slot lebt)", () => {
    layer.update(0);
    expect(layer.groundMesh.visible).toBe(false);
    layer.spawn({
      x: 0, z: 0, halfExtentM: 0.5, rotationRad: 0, set: GROUND_FX_SETS["frost-nova"],
    });
    layer.update(0.01);
    expect(layer.groundMesh.visible).toBe(true);
    layer.update(1);
    expect(layer.groundMesh.visible).toBe(false);
  });

  it("Kapazität ist der Styleguide-Deckel (8 Slots), nicht unbegrenzt", () => {
    expect(GROUND_FX_CAPACITY).toBe(8);
    const set = GROUND_FX_SETS["frost-nova"];
    for (let i = 0; i < GROUND_FX_CAPACITY + 3; i++) {
      layer.spawn({ x: i, z: 0, halfExtentM: 0.5, rotationRad: 0, set });
    }
    expect(layer.metrics.dropped).toBe(3);
  });
});

describe("Live-Radius-Registry (Sim → Decal ohne main.ts-Edit)", () => {
  beforeEach(() => resetLiveWeaponRadiusPx());

  it("gibt den zuletzt gefeuerten Hitbox-Radius unverändert zurück", () => {
    expect(liveWeaponRadiusPx("flail")).toBe(0);
    setLiveWeaponRadiusPx("flail", 74);
    expect(liveWeaponRadiusPx("flail")).toBe(74);
    setLiveWeaponRadiusPx("flail", 94);
    expect(liveWeaponRadiusPx("flail")).toBe(94);
  });

  it("ignoriert ungültige Werte (0/negativ/NaN) statt den letzten zu überschreiben", () => {
    setLiveWeaponRadiusPx("frost", 54);
    setLiveWeaponRadiusPx("frost", 0);
    setLiveWeaponRadiusPx("frost", Number.NaN);
    setLiveWeaponRadiusPx("frost", -1);
    expect(liveWeaponRadiusPx("frost")).toBe(54);
  });
});
