/**
 * Lane m11-render3d-pickups-elite-bonus — Tests (K1/K2/K3).
 *
 * K1 (aux-Konsum, nur lesen): DEATH-Ereignisse mit aux === 1 (Elite-Bit,
 * Merge m11-render3d-elite-death-aux) fahren den Elite-Drop-Pfad —
 * `gemSizesForDeath(rng, true)` = 1 gewürfelter Kristall + 2 große. DEATH
 * ohne aux (aux === 0) bleibt BITGLEICH zur gems-bind-Lane (elite = false).
 *
 * K2 (Elite-Visual): die 2 Elite-Kristalle rendern in der EIGENEN Atlas-Zelle
 * PICKUP_CELL_ELITE (4); der sichtbare KÖRPER = 2× der Körper des großen
 * Standard-Gems (Zellhöhe (2·0.7975·11)/21 ≈ 0.8355 m, da die Elite-Zelle
 * 21 Körperreihen gegenüber 11 beim Standard-Gem hat).
 *
 * K3 (Sog-/Pickup-Kompatibilität gepinnt): Magnet/Sammel läuft unverändert
 * über `GemDirectorSoA.step` + `magnetRadiusFor` (gem-sog-Serie) — die Tests
 * pinnen Drop-Zahl (0/1/2 Elites), RNG-Sequenz-Bitgleichheit, Sog-Radius und
 * Collect-Verhalten gegen die Sim-Referenz-Replikation.
 *
 * Der DEATH-aux-Produzent (simEventsBridge, Fremd-Claim) liegt in der Lane
 * m11-render3d-elite-death-aux — gefüttert wird hier über den Ring-Vertrag
 * (PickupEventSource: count/peek/drain), ohne src/sim/** anzufassen.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  GemDirectorSoA,
  GEMS,
  gemSizesForDeath,
  magnetRadiusFor,
  type GemSim,
} from "../src/sim/systems-chest";
import { SIM_EVENT, type SimEvent, type SimEventHandler } from "../src/sim/events";
import { SIM_TICK_STEP } from "../src/sim/clock";
import { mToPx } from "../src/sim/units";
import { PLAYER_BASE_PICKUP_RADIUS } from "../src/config";
import {
  ELITE_GEM_HEIGHT_M,
  PARK_M,
  PICKUP_BIND_SEED,
  PICKUP_CELL_ELITE,
  PICKUP_CELL_GEM,
  PICKUP_CELL_HEART,
  PickupsLayer,
  pickupHeightM,
  type PickupEventSource,
} from "../src/render3d/pickups";
import { SeededRng } from "../src/logic/rng";

const DT = SIM_TICK_STEP;
const RADIUS = PLAYER_BASE_PICKUP_RADIUS;
const heightAt = () => 0; // Test: flaches Feld (worldfield-frei)

function newLayer(): PickupsLayer {
  const scene = new THREE.Scene();
  return new PickupsLayer(scene, { seed: PICKUP_BIND_SEED, texture: new THREE.Texture(), heightAt });
}

/** Test-Double: Ereignis-Quelle über den Ring-Vertrag (count/peek/drain). */
function eventSource(events: SimEvent[]): PickupEventSource {
  let list = events;
  return {
    get count(): number {
      return list.length;
    },
    peek(i: number): Readonly<SimEvent> {
      return list[i];
    },
    drain(handler: SimEventHandler): void {
      const snapshot = list;
      list = [];
      for (const e of snapshot) handler.onSimEvent(e);
    },
  };
}

function deathEvent(x: number, y: number, aux: number): SimEvent {
  return { kind: SIM_EVENT.DEATH, tick: 1, index: 0, x, y, aux } as SimEvent;
}

/** Gem-Feld als bitgleicher Vergleichswert (alle SoA-Felder, exakt). */
function gemsSnapshot(gems: readonly GemSim[]): string {
  return JSON.stringify(gems.map((g) => [g.size, g.value, g.x, g.y, g.vx, g.vy, g.age, g.active]));
}

describe("K1: DEATH-aux-Konsum (nur lesen)", () => {
  it("aux = 0: DEATH droppt GENAU 1 Kristall — bitgleich zur gems-bind-Lane", () => {
    const layer = newLayer();
    // 5 normale Tode (aux 0) um den Spielerstart.
    for (let i = 0; i < 5; i++) layer.drainEvents(eventSource([deathEvent(100 + i * 30, 100, 0)]));
    // Referenz: dieselbe Replikation wie tests/render3d-pickups-bind.test.ts.
    const refRng = new SeededRng(PICKUP_BIND_SEED);
    const refDirector = new GemDirectorSoA();
    for (let i = 0; i < 5; i++) {
      const sizes = gemSizesForDeath(refRng, false);
      for (const size of sizes) refDirector.drop(100 + i * 30, 100, size, refRng);
    }
    expect(layer.director.gems.length).toBe(5);
    expect(gemsSnapshot(layer.director.gems)).toBe(gemsSnapshot(refDirector.gems));
    expect(layer.lastEliteRendered).toBe(0);
  });

  it("aux = 1: Elite-Tod droppt 1 gewürfelten + 2 GROSSE Kristalle", () => {
    const layer = newLayer();
    layer.drainEvents(eventSource([deathEvent(100, 100, 1)]));
    expect(layer.director.gems.length).toBe(3);
    // Reihenfolge wie Sim-Referenz: [gewürfelt, large, large].
    expect(layer.director.gems[1].size).toBe("large");
    expect(layer.director.gems[2].size).toBe("large");
    // Genau EIN RNG-Wurf für den Größenwürfel (Determinismus, wie Referenz).
    const refRng = new SeededRng(PICKUP_BIND_SEED);
    const refSizes = gemSizesForDeath(refRng, true);
    expect(refSizes).toEqual([layer.director.gems[0].size, "large", "large"]);
  });
});

describe("K2: Elite-Kristalle rendern in der eigenen Zelle (2× Skala)", () => {
  it("Atlas-Contract: Elite-Zelle 4, Herz 3, Elite-Höhe = 2× großes Gem", () => {
    expect(PICKUP_CELL_ELITE).toBe(4);
    expect(PICKUP_CELL_GEM.large).toBe(2);
    expect(PICKUP_CELL_HEART).toBe(3);
    expect(ELITE_GEM_HEIGHT_M).toBeCloseTo((2 * pickupHeightM(PICKUP_CELL_GEM.large) * 11) / 21, 12);
    // Sichtbarer KÖRPER (21 von 32 Texelreihen der Zelle) = 2× Standard-Gem-
    // Körper (11 von 32 Reihen) — art-director-Abnahme K4, nicht 2× Zellhöhe
    // (das hätte den Körper 3,8× gemacht).
    expect((ELITE_GEM_HEIGHT_M * 21) / 32).toBeCloseTo((2 * pickupHeightM(PICKUP_CELL_GEM.large) * 11) / 32, 12);
    expect(pickupHeightM(PICKUP_CELL_ELITE)).toBe(ELITE_GEM_HEIGHT_M);
    // Altes Pin „Elite-Zelle > Herz-Zelle" (1.595-m-Ära) entfallen: mit der
    // korrigierten Körper-basierten Höhe (art-director K4) liegt die Elite-
    // Zelle knapp unter der Herz-Zelle (0.9 m, Muss aus gems-bind). Geprüft
    // wird die Körperquote (2× Standard-Körper), siehe assertion oben.
  });

  it("1 Elite-Tod → genau 2 Instanzen in der Elite-Zelle mit Elite-Höhe", () => {
    const layer = newLayer();
    layer.drainEvents(eventSource([deathEvent(100, 100, 1)]));
    layer.render(new THREE.Vector3(), 0.5);
    expect(layer.lastEliteRendered).toBe(2);
    const d = layerMeshData(layer);
    // Zellen: [gewürfelt, ELITE, ELITE]
    expect(d[3]).toBe(PICKUP_CELL_ELITE);
    expect(d[6]).toBe(PICKUP_CELL_ELITE);
    expect(d[0]).not.toBe(PICKUP_CELL_ELITE);
    // Höhen der Elite-Instanzen (Matrix-Scale Y, Float32 → toBeCloseTo).
    const m = new THREE.Matrix4();
    layer.mesh.getMatrixAt(1, m);
    expect(m.elements[5]).toBeCloseTo(ELITE_GEM_HEIGHT_M, 5);
    layer.mesh.getMatrixAt(2, m);
    expect(m.elements[5]).toBeCloseTo(ELITE_GEM_HEIGHT_M, 5);
  });
});

/** aData-Attribut des Layer-Meshes lesen (Zellen je Instanz). */
function layerMeshData(layer: PickupsLayer): Float32Array {
  const geo = layer.mesh.geometry as THREE.BufferGeometry;
  return (geo.getAttribute("aData") as THREE.BufferAttribute).array as Float32Array;
}

describe("K3: Sog-/Pickup-Kompatibilität gepinnt (gem-sog-Serie unverändert)", () => {
  it("0/1/2 Elites → 0/3/6 Gems, RNG-Sequenz bitgleich zur Referenz", () => {
    for (const elites of [0, 1, 2]) {
      const layer = newLayer();
      const events: SimEvent[] = [];
      for (let i = 0; i < 3; i++) events.push(deathEvent(120 + i * 40, 90, elites > i ? 1 : 0));
      layer.drainEvents(eventSource(events));
      expect(layer.director.gems.length).toBe(3 + 2 * elites);

      // RNG-Bitgleichheit: gleicher Seed, gleiche Konsum-Reihenfolge.
      const refRng = new SeededRng(PICKUP_BIND_SEED);
      const refDirector = new GemDirectorSoA();
      for (let i = 0; i < 3; i++) {
        const sizes = gemSizesForDeath(refRng, elites > i);
        for (const size of sizes) refDirector.drop(120 + i * 40, 90, size, refRng);
      }
      expect(gemsSnapshot(layer.director.gems)).toBe(gemsSnapshot(refDirector.gems));

      // Sog-Radius gepinnt: unverändert magnetRadiusFor(pickupRadius, count).
      layer.stepSim(DT, 0.5, 0.5);
      expect(layer.lastMagnetRadiusPx).toBe(
        magnetRadiusFor(RADIUS, layer.director.gems.length),
      );
      // Elite-Zellen je nach Elite-Zahl: 2 pro Elite-Tod.
      layer.render(new THREE.Vector3(), 0);
      expect(layer.lastEliteRendered).toBe(2 * elites);
    }
  });

  it("Elite-Kristalle werden gesammelt (Collect über den Sim-Kern, bitgleich)", () => {
    const layer = newLayer();
    layer.drainEvents(eventSource([deathEvent(mToPx(0.5) + 8, mToPx(0.5), 1)]));
    layer.stepSim(DT, 0.5, 0.5);
    let collected = 0;
    for (let t = 0; t < 600 && collected < 3; t++) {
      layer.stepSim(DT, 0.5, 0.5);
      collected = layer.director.stats.collected;
    }
    expect(collected).toBe(3);
    expect(layer.director.gems.length).toBe(0);
    layer.render(new THREE.Vector3(), 0);
    expect(layer.mesh.count).toBe(0);
    expect(layer.lastEliteRendered).toBe(0);
  });

  it("Merge-Pfad (volles Feld): Elite-Markierung verfällt, XP bleibt VOLL erhalten", () => {
    const layer = newLayer();
    layer.director.maxGems = 2; // Feld künstlich voll stellen
    layer.drainEvents(eventSource([deathEvent(100, 100, 0)]));
    layer.drainEvents(eventSource([deathEvent(140, 100, 0)]));
    expect(layer.director.gems.length).toBe(2);
    // Elite-Tod bei vollem Feld: alle 3 Drops laufen über den Merge-Pfad.
    layer.drainEvents(eventSource([deathEvent(180, 100, 1)]));
    expect(layer.director.stats.dropped).toBe(5); // 2 + 3 Drops gezählt
    layer.render(new THREE.Vector3(), 0);
    expect(layer.lastEliteRendered).toBe(0); // Slot-Recycling löscht Markierung
    // XP bleibt voll erhalten (spawnedXp bitgleich zur RNG-Replikation).
    // Der Replikations-Director braucht denselben Cap: der Merge-Pfad
    // konsumiert KEIN Velocity-RNG → sonst divergiert der Größenwurf.
    const refRng = new SeededRng(PICKUP_BIND_SEED);
    const refDirector = new GemDirectorSoA();
    refDirector.maxGems = 2;
    let refSpawnedXp = 0;
    const deathPos = [
      [100, 100],
      [140, 100],
      [180, 100],
    ] as const;
    for (let i = 0; i < 3; i++) {
      for (const size of gemSizesForDeath(refRng, i === 2)) {
        refSpawnedXp += GEMS[size].value;
        refDirector.drop(deathPos[i][0], deathPos[i][1], size, refRng);
      }
    }
    expect(layer.director.stats.spawnedXp).toBe(refSpawnedXp);
    expect(gemsSnapshot(layer.director.gems)).toBe(gemsSnapshot(refDirector.gems));
    expect(layer.director.stats.rejected).toBe(0);
  });

  it("keine Leichen-Instanzen: mesh.count = aktiv, Slots >= count geparkt", () => {
    const layer = newLayer();
    layer.drainEvents(eventSource([deathEvent(100, 100, 1)]));
    layer.render(new THREE.Vector3(), 0.5);
    expect(layer.mesh.count).toBe(layer.activeCount);
    expect(layer.mesh.count).toBe(3);
    const m = new THREE.Matrix4();
    layer.mesh.getMatrixAt(layer.mesh.count, m);
    expect(m.elements[12]).toBe(PARK_M);
    expect(m.elements[14]).toBe(PARK_M);
  });

  it("Determinismus: 2 Läufe mit Elite-Szenario (gleicher Seed) bitgleich", () => {
    const run = (): string => {
      const layer = newLayer();
      for (let i = 0; i < 6; i++) {
        layer.drainEvents(eventSource([deathEvent(100 + i * 25, 100, i % 2 === 0 ? 1 : 0)]));
      }
      layer.stepSim(DT, 0.5, 0.5);
      layer.render(new THREE.Vector3(), 0.25);
      return JSON.stringify({
        gems: gemsSnapshot(layer.director.gems),
        stats: layer.director.stats,
        elite: layer.lastEliteRendered,
        magnet: layer.lastMagnetRadiusPx,
      });
    };
    expect(run()).toBe(run());
  });
});
