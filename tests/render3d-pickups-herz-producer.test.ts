/**
 * Lane m11-render3d-pickups-herz-producer — Tests (K2/K3).
 *
 * K2: `dropHeart` ist an die Ereignis-SSOT gebunden — CHEST- (Truhe-Öffnen,
 * Position = Truhen-Mitte) und BOSS-Ereignisse (Position = Boss-Spawnposition)
 * aus einem `SimEventRing` (Vertrag src/sim/events.ts) erzeugen je EIN Herz an
 * der Ereignisposition (v1-Pixel), bitgleich zum Direktaufruf `dropHeart(x,y)`
 * (kein RNG-Konsum, gleiche Kapazitäts-Grenze).
 *
 * K3: das produzierte Herz ist SOGBAR und SAMMELBAR wie ein Direkt-Drop —
 * dieselbe Kinematik (gem-sog-Serie bleibt unveraendert, gepinnt):
 * bitgleiche Positionen Layer(Ereignis) vs. Layer(Direktaufruf) über Ticks.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SIM_EVENT, SimEventRing } from "../src/sim/events";
import { SIM_TICK_STEP } from "../src/sim/clock";
import { mToPx } from "../src/sim/units";
import { MAX_VISIBLE_HEARTS, PICKUP_BIND_SEED, PICKUP_INSTANCE_CAPACITY, PickupsLayer } from "../src/render3d/pickups";

const DT = SIM_TICK_STEP;
const heightAt = () => 0; // Test: flaches Feld (worldfield-frei)

function newLayer(): PickupsLayer {
  const scene = new THREE.Scene();
  return new PickupsLayer(scene, { seed: PICKUP_BIND_SEED, texture: new THREE.Texture(), heightAt });
}

/** Spieler-Bot wie im Bind-Pfad (Meter) — deterministische Schleife. */
function playerM(t: number): { x: number; z: number } {
  return { x: 0.5 + 0.05 * t, z: 0.5 + 0.02 * Math.sin(t * 0.01) };
}

/** Ein Tick: Ereignisse verbrauchen, Sim-Schritt mit echter Spielerposition. */
function tickLayer(layer: PickupsLayer, ring: SimEventRing, t: number): void {
  layer.drainEvents(ring);
  const p = playerM(t);
  layer.stepSim(DT, p.x, p.z);
}

describe("Herz-Producer (K2): CHEST-/BOSS-Ereignis → dropHeart an der Ereignisposition", () => {
  it("CHEST-Ereignis erzeugt genau 1 Herz an der Truhe-Position (v1-Pixel, ohne RNG)", () => {
    const layer = newLayer();
    const ring = new SimEventRing(64);
    ring.pushChest(10, 413, 233); // Truhe: Position = Ereignis-SSOT (v1-Pixel)
    tickLayer(layer, ring, 0);
    expect(layer.hearts.length).toBe(1);
    expect(layer.hearts[0].x).toBe(413);
    expect(layer.hearts[0].y).toBe(233);
    expect(layer.director.gems.length).toBe(0); // CHEST konsumiert kein RNG
  });

  it("BOSS-Ereignis erzeugt genau 1 Herz an der Boss-Spawnposition", () => {
    const layer = newLayer();
    const ring = new SimEventRing(64);
    ring.pushBoss(12, 2, 640, 320); // Boss-Index 2, Spawnposition
    tickLayer(layer, ring, 0);
    expect(layer.hearts.length).toBe(1);
    expect(layer.hearts[0].x).toBe(640);
    expect(layer.hearts[0].y).toBe(320);
  });

  it("Gem-Bindung bleibt unberührt: DEATH + CHEST imselben Ring → Gems bitgleich zum DEATH-only-Layer", () => {
    const ringA = new SimEventRing(64); // nur DEATH
    const ringB = new SimEventRing(64); // DEATH + CHEST
    const layerA = newLayer();
    const layerB = newLayer();
    for (let i = 0; i < 5; i++) {
      ringA.pushDeath(20 + i, i, 100 + i * 30, 90 + i * 12);
      ringB.pushDeath(20 + i, i, 100 + i * 30, 90 + i * 12);
    }
    ringB.pushChest(26, 413, 233);
    for (let t = 0; t < 30; t++) {
      tickLayer(layerA, ringA, t);
      tickLayer(layerB, ringB, t);
    }
    // Gem-Felder bitgleich (Herz-Bindung konsumiert kein RNG):
    expect(layerB.director.gems.length).toBe(layerA.director.gems.length);
    for (let i = 0; i < layerA.director.gems.length; i++) {
      expect(layerB.director.gems[i]).toEqual(layerA.director.gems[i]);
    }
    // und genau 1 Herz zusätzlich:
    expect(layerB.hearts.length).toBe(1);
    expect(layerA.hearts.length).toBe(0);
  });

  it("K72-Grenze: hoechstens 6 Herzen gleichzeitig (statt 400), nie über PICKUP-Instanz-Cap", () => {
    const layer = newLayer();
    const ring = new SimEventRing(512);
    for (let i = 0; i < 400; i++) ring.pushChest(100 + i, 300 + i, 200); // weit mehr als Capacity
    tickLayer(layer, ring, 0);
    expect(layer.hearts.length).toBe(MAX_VISIBLE_HEARTS);
    expect(layer.hearts.length).toBeLessThanOrEqual(layer.activeCount);
    expect(layer.activeCount).toBeLessThanOrEqual(PICKUP_INSTANCE_CAPACITY);
    // Die neuesten 6 Drops bleiben sichtbar (aelteste verdraengt).
    expect(layer.hearts.map((h) => h.x)).toEqual([694, 695, 696, 697, 698, 699]);
  });
});

describe("Herz-Sog-Kompatibilität (K3): produziertes Herz wie ein Direkt-Drop", () => {
  it("Herz aus CHEST-Event läuft bitgleich zum Direktaufruf dropHeart (Positionen je Tick)", () => {
    const ring = new SimEventRing(64);
    const layerEvent = newLayer();
    const layerDirect = newLayer();
    const CHEST = { x: mToPx(1.4), y: mToPx(0.6) };
    ring.pushChest(5, Math.round(CHEST.x), Math.round(CHEST.y));

    for (let t = 0; t < 90; t++) {
      // Ring-Vertrag: Queue, kein Tick-Planer — das Ereignis wird beim ERSTEN
      // drain verbraucht (t=0). Direkt-Layer legt das Herz deshalb ebenfalls
      // bei t=0 ab, VOR dem Sim-Schritt (drainEvents läuft vor stepSim).
      tickLayer(layerEvent, ring, t);
      if (t === 0) layerDirect.dropHeart(Math.round(CHEST.x), Math.round(CHEST.y));
      const p = playerM(t);
      layerDirect.stepSim(DT, p.x, p.z);

      expect(layerDirect.hearts.length).toBe(layerEvent.hearts.length);
      for (let i = 0; i < layerEvent.hearts.length; i++) {
        expect(layerEvent.hearts[i]).toEqual(layerDirect.hearts[i]);
      }
    }
  });

  it("produziertes Herz wird vom stillstehenden Spieler gesogen und gesammelt (heartsCollected)", () => {
    const layer = newLayer();
    const ring = new SimEventRing(64);
    // Herz genau auf den Spielerpfad legen: Spieler steht bei Tick t auf
    // playerM(t); Herz 3 px neben der Position bei t=10 → im Sammelradius.
    const p10 = playerM(10);
    ring.pushChest(0, Math.round(mToPx(p10.x)), Math.round(mToPx(p10.z) + 3));
    // Spieler läuft auf die Position zu und bleibt dann stehen (Sog zieht).
    for (let t = 0; t < 40; t++) tickLayer(layer, ring, t);
    expect(layer.hearts.length).toBe(0);
    expect(layer.heartsCollected).toBe(1);
    expect(layer.director.stats.collected).toBe(0); // kein Gem im Spiel
  });
});
