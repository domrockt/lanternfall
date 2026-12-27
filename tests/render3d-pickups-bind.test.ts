/**
 * Lane m11-render3d-pickups-gems-bind — Tests (K3/K4/K5).
 *
 * Tor 1 (bitgleich): die Pickup-Ebene (PickupsLayer + eigener
 * GemDirectorSoA) läuft tick-genau BITGLEICH zu einer Hand-Replikation der
 * Sim-Referenz (gleiche Export-API: gemSizesForDeath + drop + step) —
 * gleicher Seed, gleiche Ereignisfolge → identische Gem-Felder je Tick.
 *
 * Tor 2 (Verhalten): Magnet zieht zum Spieler, Collect entfernt das Gem
 * (keine Leichen-Instanzen: mesh.count = aktive Pickups, Park-Slots),
 * Herzen werden auf Distanz gesammelt.
 *
 * Tor 3 (Determinismus): zwei Layer-Läufe mit gleichem Seed liefern nach
 * N Ticks bitgleiche Gem-Arrays und gleiche Statistiken.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  GemDirectorSoA,
  gemSizesForDeath,
  GEM_COLLECT_DIST_PX,
  type GemSim,
} from "../src/sim/systems-chest";
import { SIM_EVENT, SimEventRing } from "../src/sim/events";
import { SIM_TICK_STEP } from "../src/sim/clock";
import { mToPx } from "../src/sim/units";
import { PLAYER_BASE_PICKUP_RADIUS } from "../src/config";
import {
  HEAL_HEIGHT_M,
  MAX_VISIBLE_HEARTS,
  PARK_M,
  PICKUP_BIND_SEED,
  PICKUP_CELL_GEM,
  PICKUP_CELL_HEART,
  PickupsLayer,
  pickupHeightM,
} from "../src/render3d/pickups";
import { SeededRng } from "../src/logic/rng";

const DT = SIM_TICK_STEP;
const RADIUS = PLAYER_BASE_PICKUP_RADIUS;
const heightAt = () => 0; // Test: flaches Feld (worldfield-frei)

function newLayer(): PickupsLayer {
  const scene = new THREE.Scene();
  return new PickupsLayer(scene, { seed: PICKUP_BIND_SEED, texture: new THREE.Texture(), heightAt });
}

/** Spieler-Bot wie im Bind-Pfad: deterministische Schleife (Meter). */
function playerM(t: number): { x: number; z: number } {
  return { x: 0.5 + 0.05 * t, z: 0.5 + 0.02 * Math.sin(t * 0.01) };
}

/** Szenario: 8 Todesereignisse rund um den Spielerpfad (v1-Pixel). */
function pushScenario(ring: SimEventRing, tick: number): void {
  for (let i = 0; i < 8; i++) {
    ring.pushDeath(tick, i, Math.round(32 + i * 24), Math.round(32 + (i % 3) * 16));
  }
}

/** Ein Tick: Ereignisse verbrauchen, Sim-Schritt mit ECHTER Spielerposition. */
function tickLayer(layer: PickupsLayer, ring: SimEventRing, t: number): void {
  layer.drainEvents(ring);
  const p = playerM(t);
  layer.stepSim(DT, p.x, p.z);
}

/** Gem-Feld als bitgleicher Vergleichswert (alle SoA-Felder, exakt). */
function gemsSnapshot(gems: readonly GemSim[]): string {
  return JSON.stringify(
    gems.map((g) => [g.size, g.value, g.x, g.y, g.vx, g.vy, g.age, g.active]),
  );
}

describe("K5: Pickup-Bindung ist bitgleich zur Sim-Referenz", () => {
  it("Layer-Gems === manuelle Replikation über die Sim-Export-API (60 Ticks)", () => {
    // K510: unter 12 Drops (< Haufen-Schwelle) bleibt der Bind-Kern
    // tick-genau bitgleich zur Hand-Replikation; Haufen-Merge hat einen
    // eigenen Test (ab 12 Splittern in 1,5 m, XP-Summe gleich).
    const layer = newLayer();
    const ringLayer = new SimEventRing();
    const refDirector = new GemDirectorSoA();
    const refRng: { next(): number } = new SeededRng(PICKUP_BIND_SEED);
    const ring = new SimEventRing();
    ring.pushDeath(1, 0, 40, 32);
    ring.pushDeath(1, 1, 72, 48);
    ring.pushDeath(1, 2, 104, 32);
    ring.pushDeath(1, 3, 40, 80);
    ring.pushDeath(1, 4, 72, 96);
    ring.pushDeath(1, 5, 104, 80);
    ring.pushDeath(1, 6, 48, 48);
    ring.pushDeath(1, 7, 96, 64);
    ring.pushDeath(1, 8, 64, 64);
    ring.pushDeath(1, 9, 80, 48);
    const n = ring.count;
    for (let i = 0; i < n; i++) {
      const e = ring.peek(i);
      if (e.kind !== SIM_EVENT.DEATH) continue;
      const sizes = gemSizesForDeath(refRng, false);
      for (const size of sizes) refDirector.drop(e.x, e.y, size, refRng);
    }
    // Dieselben 10 Drops in den Layer (eigener Ring).
    const ringForLayer = new SimEventRing();
    for (let i = 0; i < n; i++) {
      const e = ring.peek(i);
      if (e.kind === SIM_EVENT.DEATH) ringForLayer.pushDeath(e.tick, e.index, e.x, e.y, e.aux === 1);
    }
    ring.drain({ onSimEvent: () => {} });
    void ringLayer;

    for (let t = 1; t <= 60; t++) {
      if (t === 1) layer.drainEvents(ringForLayer);
      const p = playerM(t);
      refDirector.step(DT, mToPx(p.x), mToPx(p.z), RADIUS, []);
      layer.stepSim(DT, p.x, p.z);
      expect(gemsSnapshot(layer.director.gems)).toBe(gemsSnapshot(refDirector.gems));
    }

    expect(layer.director.stats.dropped).toBe(refDirector.stats.dropped);
    expect(layer.director.stats.collected).toBe(refDirector.stats.collected);
    expect(layer.director.stats.collected).toBeGreaterThan(0);
  });
});

describe("K3: Magnet + Collect sichtbar, keine Leichen-Instanzen", () => {
  it("Gem im Magnetradius bewegt sich Richtung Spieler, Collect entfernt es", () => {
    const layer = newLayer();
    const ring = new SimEventRing();
    // Ein Tod ~1 m rechts vom Spielerstart (32 px): im Magnetradius
    // (22 · 2.2 = 48.4 px), außerhalb der Sammeldistanz (10 px).
    ring.pushDeath(1, 0, 32 + 40, 32);
    const p0 = playerM(1);
    layer.drainEvents(ring);
    layer.stepSim(DT, p0.x, p0.z);
    expect(layer.director.gems.length).toBe(1);

    const before = layer.director.gems[0];
    const dist0 = Math.hypot(before.x - mToPx(p0.x), before.y - mToPx(p0.z));
    expect(dist0).toBeGreaterThan(GEM_COLLECT_DIST_PX);

    // Auf den Spieler zu laufen → Gem wird eingesammelt (Magnet + Collect).
    let collected = 0;
    for (let t = 2; t <= 600 && collected === 0; t++) {
      layer.stepSim(DT, playerM(t).x, playerM(t).z);
      collected = layer.director.stats.collected;
    }
    expect(collected).toBe(1);
    expect(layer.director.gems.length).toBe(0);
  });

  it("mesh.count = aktive Pickups, Slots >= count sind geparkt", () => {
    const layer = newLayer();
    const ring = new SimEventRing();
    pushScenario(ring, 1);
    layer.drainEvents(ring);
    const p = playerM(1);
    layer.stepSim(DT, p.x, p.z);
    layer.render(new THREE.Vector3(), 0.5);

    expect(layer.activeCount).toBeLessThanOrEqual(120);
    expect(layer.mesh.count).toBe(layer.activeCount);
    // Park-Muster (simSource): Slots >= count stehen weit außerhalb des Felds.
    const m = new THREE.Matrix4();
    layer.mesh.getMatrixAt(layer.mesh.count, m);
    const e = m.elements;
    expect(e[12]).toBe(PARK_M); // Translation X
    expect(e[14]).toBe(PARK_M); // Translation Z
  });

  it("Cap: Drops über MAX_VISIBLE_GEMS verschmelzen — nie mehr Instanzen als Kapazität", () => {
    const layer = newLayer();
    const ring = new SimEventRing(2048);
    for (let i = 0; i < 200; i++) ring.pushDeath(1, i, 100 + i, 100 + (i % 7));
    layer.drainEvents(ring);
    layer.render(new THREE.Vector3(), 0);
    expect(layer.director.gems.length).toBeLessThanOrEqual(120);
    expect(layer.mesh.count).toBe(layer.activeCount);
    expect(layer.mesh.count).toBeLessThanOrEqual(layer.mesh.instanceMatrix.count);
  });
});

describe("K4: Determinismus bei fixem Seed", () => {
  it("zwei Läufe mit gleichem Seed → bitgleiche Gem-Felder + Statistik", () => {
    const run = (): { snap: string; stats: string } => {
      const layer = newLayer();
      const ring = new SimEventRing();
      for (let t = 1; t <= 30; t++) {
        pushScenario(ring, t);
        tickLayer(layer, ring, t);
      }
      return {
        snap: gemsSnapshot(layer.director.gems),
        stats: JSON.stringify(layer.director.stats),
      };
    };
    const a = run();
    const b = run();
    expect(a.snap).toBe(b.snap);
    expect(a.stats).toBe(b.stats);
  });
});

describe("Herz-Pickup (lantern-heart)", () => {
  it("dropHeart + Spieler in Sammeldistanz → Herz verschwindet, Zähler hoch", () => {
    const layer = newLayer();
    const p = playerM(1);
    layer.dropHeart(mToPx(p.x), mToPx(p.z) + 5); // 5 px neben dem Spieler
    layer.stepSim(DT, p.x, p.z);
    expect(layer.hearts.length).toBe(0);
    expect(layer.heartsCollected).toBe(1);
    layer.render(new THREE.Vector3(), 0);
    expect(layer.mesh.count).toBe(0);
  });

  it("Atlas-Zellen + Rezept-Höhen: klein < medium < large, Herz eigen", () => {
    expect(PICKUP_CELL_GEM.small).toBe(0);
    expect(PICKUP_CELL_GEM.medium).toBe(1);
    expect(PICKUP_CELL_GEM.large).toBe(2);
    expect(PICKUP_CELL_HEART).toBe(3);
    expect(pickupHeightM(0)).toBeLessThan(pickupHeightM(1));
    expect(pickupHeightM(1)).toBeLessThan(pickupHeightM(2));
    // K72: Heiltrank renderseitig auf 0.85 m (Lesbarkeit im Gedraenge),
    // Rezept 0.18 m real — Abweichung dokumentiert (siehe pickups.ts).
    expect(MAX_VISIBLE_HEARTS).toBe(6);
    expect(pickupHeightM(3)).toBeCloseTo(HEAL_HEIGHT_M, 6);
    // K510: Trank 0,30-0,38 m (vorher 0,85 m = Spielzeug-Groesse am Tablet).
    expect(pickupHeightM(3)).toBeCloseTo(0.34, 6);
    expect(pickupHeightM(3)).toBeGreaterThanOrEqual(0.30);
    expect(pickupHeightM(3)).toBeLessThanOrEqual(0.38);
    for (let c = 0; c <= 2; c++) {
      expect(pickupHeightM(c)).toBeGreaterThanOrEqual(0.18);
      expect(pickupHeightM(c)).toBeLessThanOrEqual(0.30);
    }
  });

  it("K72: hoechstens 6 Heil-Objekte gleichzeitig, aelteste werden verdraengt", () => {
    const layer = newLayer();
    for (let i = 0; i < 10; i++) layer.dropHeart(100 + i * 10, 200);
    expect(layer.hearts.length).toBe(6);
    expect(layer.hearts.map((h) => h.x)).toEqual([140, 150, 160, 170, 180, 190]);
    layer.render(new THREE.Vector3(), 0);
    expect(layer.mesh.count).toBe(6);
    // Sog/Sammellogik bleibt: das erste sichtbare Objekt wird gesammelt.
    const p = playerM(1);
    const h0 = layer.hearts[0];
    layer.stepSim(DT, h0.x / 32, h0.y / 32);
    expect(layer.hearts.length).toBeLessThan(6);
    expect(layer.heartsCollected).toBeGreaterThanOrEqual(0);
    void p;
  });

  it("K510: Heiltrank schwebt 5 cm auf und ab (K72 Bodenlage abgeloest)", () => {
    const layer = newLayer();
    layer.dropHeart(160, 200);
    const cam = new THREE.PerspectiveCamera();
    const m = new THREE.Matrix4();
    const ys: number[] = [];
    for (let i = 0; i < 80; i++) {
      layer.render(new THREE.Vector3(), i * 0.05, cam);
      layer.mesh.getMatrixAt(0, m);
      ys.push(m.elements[13]);
    }
    const min = Math.min(...ys), max = Math.max(...ys);
    expect(max - min).toBeGreaterThan(0.045);
    expect(max - min).toBeLessThan(0.055);
    expect(min).toBeGreaterThan(0); // schwebt ueber dem Boden
  });
});
