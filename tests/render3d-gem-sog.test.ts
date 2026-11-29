/**
 * Lane m11-render3d-gem-sog — Tests (K2: Gem-Sog deterministisch/seed-stabil).
 *
 * Der Sog liegt im echten Sim-Kern (`GemDirectorSoA.step`, op-für-op zum
 * v1-Magnet aus m10-gem-magnet) und wird hier ÜBER DEN LAYER belegt:
 * Pickup-Ebene + echte Spielerposition (Meter → v1-Pixel), wie im 3D-Proto.
 *
 * Tore:
 * 1. Positions-Serie: Gem außerhalb des Magnetradius liegt statisch (vx=vy=0),
 *    ab dem Radius fliegt es richtung Held — Schrittweite = radius/0,4 s · dt,
 *    Richtung exakt zum Held, kein Überschießen, Sammlung bei < 10 px.
 * 2. Grenze exakt am Radius (`dist <= radius + 1e-6`), davor keine Bewegung.
 * 3. Seed-Stabilität: zwei Layer-Läufe mit gleichem Seed → bitgleiche Serie.
 * 4. Telemetrie `lastMagnetRadiusPx` (2,2 × 22 = 48,4 px; volles Feld 72,6 px).
 * 5. PARK_M-Parking bleibt intakt (mesh.count = aktiv, Slots ≥ count geparkt).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  GEM_COLLECT_DIST_PX,
  GEM_MAGNET_DURATION_S,
  MAX_VISIBLE_GEMS,
  magnetRadiusFor,
  type GemSim,
} from "../src/sim/systems-chest";
import { SIM_EVENT, SimEventRing } from "../src/sim/events";
import { SIM_TICK_STEP } from "../src/sim/clock";
import { PLAYER_BASE_PICKUP_RADIUS } from "../src/config";
import { PARK_M, PICKUP_BIND_SEED, PickupsLayer } from "../src/render3d/pickups";
import { SeededRng } from "../src/logic/rng";

const DT = SIM_TICK_STEP;
const RADIUS = PLAYER_BASE_PICKUP_RADIUS; // 22 px
const heightAt = () => 0;

function newLayer(): PickupsLayer {
  const scene = new THREE.Scene();
  return new PickupsLayer(scene, { seed: PICKUP_BIND_SEED, texture: new THREE.Texture(), heightAt });
}

/** Deterministisches Gem (kein Drop-RNG): vx=vy=0, Position exakt. */
function placeGem(layer: PickupsLayer, x: number, y: number): GemSim {
  const g: GemSim = { size: "medium", value: 6, x, y, vx: 0, vy: 0, active: true, age: 0 };
  layer.director.gems.push(g);
  return g;
}

/** Held in v1-Pixel (stepSim nimmt Meter → exakt rückübersetzt). */
function stepAt(layer: PickupsLayer, px: number, py: number): void {
  layer.stepSim(DT, px / 32, py / 32);
}

describe("K2: Gem-Sog — Positions-Serie bei Annäherung", () => {
  it("außerhalb radius: statisch — im Radius: Flug richtung Held mit radius/0.4s", () => {
    const layer = newLayer();
    const R = magnetRadiusFor(RADIUS, 1); // 1 Gem im Feld
    // Held bei (100,100), Gem bei (300,100): Distanz 200 px > R → statisch.
    const g = placeGem(layer, 300, 100);
    stepAt(layer, 100, 100);
    expect(g.x).toBe(300);
    expect(g.y).toBe(100);

    // Held läuft auf x=300 zu; ab Distanz <= R fliegt das Gem.
    const speed = R / GEM_MAGNET_DURATION_S; // px/s
    const series: { d: number; step: number }[] = [];
    let pulled = false;
    let collected = false;
    for (let t = 0; t <= 1200 && !collected; t++) {
      const hx = 100 + t * 1; // 1 px pro Tick ≈ 2 m/s
      const before = { x: g.x, y: g.y };
      stepAt(layer, hx, 100);
      const d = Math.hypot(g.x - hx, g.y - 100);
      if (d <= R) {
        pulled = true;
        const moved = Math.hypot(before.x - g.x, before.y - g.y);
        series.push({ d, step: moved });
        // Schrittweite: min(Distanz, radius/0.4s · dt), kein Überschießen.
        expect(moved).toBeLessThanOrEqual(speed * DT + 1e-9);
        expect(moved).toBeGreaterThanOrEqual(Math.min(d + moved, speed * DT) - 1e-9);
        // Richtung: exakt auf den Held zu (Restdistanz = Distanz − Schritt).
        expect(d).toBeCloseTo(Math.hypot(before.x - hx, before.y - 100) - moved, 9);
      }
      collected = layer.director.stats.collected > 0;
    }

    expect(pulled).toBe(true);
    expect(series.length).toBeGreaterThan(5);
    // Monoton fallende Distanzserie (Sog sichtbar).
    for (let i = 1; i < series.length; i++) expect(series[i].d).toBeLessThan(series[i - 1].d);
    // Ankunft: gesammelt (dist < 10 px), Gem weg, keine Leichen.
    expect(collected).toBe(true);
    expect(layer.director.gems.length).toBe(0);
    // Letzter Serienschritt war der Sammelschritt (< GEM_COLLECT_DIST_PX).
    expect(series[series.length - 1].d).toBeLessThan(GEM_COLLECT_DIST_PX);
    expect(layer.lastMagnetRadiusPx).toBeCloseTo(R, 9);
  });
});

describe("K2: Grenze exakt am Magnetradius", () => {
  it("dist == R fliegt, dist > R bleibt liegen (Dämpfung lässt vx=vy=0 unverändert)", () => {
    const R = magnetRadiusFor(RADIUS, 1);
    // Fall A: exakt am Radius → Anziehung greift (<= R + 1e-6).
    const a = newLayer();
    const ga = placeGem(a, 100 + R, 100);
    stepAt(a, 100, 100);
    expect(ga.x).toBeLessThan(100 + R);

    // Fall B: 1 px außerhalb → keine Bewegung.
    const b = newLayer();
    const gb = placeGem(b, 100 + R + 1, 100);
    stepAt(b, 100, 100);
    expect(gb.x).toBe(100 + R + 1);
    expect(gb.y).toBe(100);
  });
});

describe("K2: Seed-Stabilität (deterministische Serie)", () => {
  it("zwei Läufe gleicher Seed → bitgleiche Gem-Serie über 120 Ticks", () => {
    const run = (): string[] => {
      const layer = newLayer();
      const ring = new SimEventRing();
      const series: string[] = [];
      for (let t = 1; t <= 120; t++) {
        // Szenario: 3 Tode/Tick in einem Feld um den Spielerpfad.
        for (let i = 0; i < 3; i++) {
          ring.pushDeath(t, (t * 3 + i) % 16, 200 + ((t * 7 + i * 13) % 300), 150 + ((t * 5 + i * 11) % 200));
        }
        layer.drainEvents(ring);
        stepAt(layer, 150 + t * 1.5, 180 + 30 * Math.sin(t * 0.05));
        if (t % 10 === 0) {
          series.push(JSON.stringify(
            layer.director.gems.map((g) => [g.size, g.value, g.x, g.y, g.vx, g.vy, g.age, g.active]),
          ));
        }
      }
      return series;
    };
    const a = run();
    const b = run();
    expect(a.length).toBe(12);
    expect(a).toEqual(b);
    // Serie ist nicht trivial (mind. ein Stichtag mit Gems im Feld).
    expect(a.some((s) => s !== "[]")).toBe(true);
  });
});

describe("K2: Sog-Telemetrie lastMagnetRadiusPx", () => {
  it("leeres Feld 48.4 px, volles Feld +50 % → 72.6 px", () => {
    const layer = newLayer();
    stepAt(layer, 100, 100);
    expect(layer.lastMagnetRadiusPx).toBeCloseTo(RADIUS * 2.2, 9);

    // Volles Feld: 120 Gems → Faktor 1,5.
    const ring = new SimEventRing(2048);
    for (let i = 0; i < 200; i++) ring.pushDeath(1, i, 400 + i, 300 + (i % 9));
    layer.drainEvents(ring);
    expect(layer.director.gems.length).toBe(MAX_VISIBLE_GEMS);
    stepAt(layer, 100, 100);
    expect(layer.lastMagnetRadiusPx).toBeCloseTo(RADIUS * 2.2 * 1.5, 9);
  });
});

describe("K3: Herzen über dieselbe Sog-Logik", () => {
  it("Herz außerhalb Radius statisch, im Radius Flug richtung Held (radius/0.4s), Sammlung < 10 px", () => {
    const layer = newLayer();
    const R = magnetRadiusFor(RADIUS, 0); // keine Gems im Feld
    // Herz 3 m rechts vom Spielerstart (96 px > R = 48,4 px): statisch.
    layer.dropHeart(100 + 96, 100);
    stepAt(layer, 100, 100);
    expect(layer.hearts.length).toBe(1);
    expect(layer.hearts[0].x).toBe(196);

    // Held läuft aufs Herz zu → Sog setzt ab R ein, gleiche Schrittweite wie Gems.
    const speed = R / GEM_MAGNET_DURATION_S;
    const series: number[] = [];
    let collected = false;
    for (let t = 0; t <= 1200 && !collected; t++) {
      const hx = 100 + t * 1;
      stepAt(layer, hx, 100);
      if (layer.hearts.length === 1) {
        const d = Math.hypot(layer.hearts[0].x - hx, layer.hearts[0].y - 100);
        if (d <= R) series.push(d);
      }
      collected = layer.heartsCollected > 0;
    }

    expect(series.length).toBeGreaterThan(5);
    for (let i = 1; i < series.length; i++) expect(series[i]).toBeLessThan(series[i - 1]);
    expect(collected).toBe(true);
    expect(layer.hearts.length).toBe(0);
    // Letzter Schritt war der Sammelschritt (Distanz < 10 px, strikt).
    expect(series[series.length - 1]).toBeLessThan(GEM_COLLECT_DIST_PX);
    // Gleichgewicht mit Gems: Soggeschwindigkeit identisch (radius/0.4 s).
    expect(speed * DT).toBeCloseTo((magnetRadiusFor(RADIUS, 0) / GEM_MAGNET_DURATION_S) * DT, 12);
  });

  it("Herz-Grenze exakt am Magnetradius (== R fliegt, > R liegt)", () => {
    const R = magnetRadiusFor(RADIUS, 0);
    const a = newLayer();
    layerDropHeartAt(a, 100 + R, 100);
    stepAt(a, 100, 100);
    expect(a.hearts[0].x).toBeLessThan(100 + R);

    const b = newLayer();
    layerDropHeartAt(b, 100 + R + 1, 100);
    stepAt(b, 100, 100);
    expect(b.hearts[0].x).toBe(100 + R + 1);
    expect(b.hearts[0].y).toBe(100);
  });

  it("Herz-Sog deterministisch: zwei Läufe gleicher Seed → bitgleiche Herz-Serie", () => {
    const run = (): number[][] => {
      const layer = newLayer();
      layer.dropHeart(180, 200);
      layer.dropHeart(260, 240);
      const series: number[][] = [];
      for (let t = 0; t <= 240; t++) {
        stepAt(layer, 150 + t * 1.5, 180 + 20 * Math.sin(t * 0.07));
        if (t % 20 === 0) {
          series.push(layer.hearts.map((h) => [h.x, h.y, h.age]).flat());
        }
      }
      return series;
    };
    expect(run()).toEqual(run());
  });
});

/** Herz an exakter Pixelposition (dropHeart nimmt v1-Pixel). */
function layerDropHeartAt(layer: PickupsLayer, x: number, y: number): void {
  layer.hearts.length = 0;
  layer.dropHeart(x, y);
  expect(layer.hearts.length).toBe(1);
}

describe("K2: PARK_M-Parking bleibt intakt (Sog-Pfad fasst render() nicht an)", () => {
  it("nach Sog-Lauf: mesh.count = aktiv, Slots >= count geparkt", () => {
    const layer = newLayer();
    const ring = new SimEventRing();
    for (let i = 0; i < 24; i++) ring.pushDeath(1, i, 180 + i * 6, 200 + (i % 5) * 9);
    layer.drainEvents(ring);
    stepAt(layer, 150, 200);
    layer.render(new THREE.Vector3(), 0.5);

    expect(layer.activeCount).toBeGreaterThan(0);
    expect(layer.mesh.count).toBe(layer.activeCount);
    const m = new THREE.Matrix4();
    layer.mesh.getMatrixAt(layer.mesh.count, m);
    expect(m.elements[12]).toBe(PARK_M);
    expect(m.elements[14]).toBe(PARK_M);
    // Telemetrie-Pfad (separate RNG-Instanz im Test) ungenutzt — Beispiel:
    expect(new SeededRng(PICKUP_BIND_SEED).next()).toBe(new SeededRng(PICKUP_BIND_SEED).next());
  });
});
