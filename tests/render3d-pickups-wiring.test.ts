/**
 * Lane m11-render3d-pickups-live-wiring — Tests (K3).
 *
 * Befund (Offener Punkt 1 der Lane-Doku m11-render3d-gem-glint-optik +
 * AD-Bilanz "weiße/amber Strichel"-Quellanalyse): der PickupsLayer
 * (src/render3d/pickups.ts, gemergt 87a6c71f) renderte nur im Probe-Entry —
 * im Spiel-Entry (src/render3d/main.ts) fehlte jede Referenz (grep = 0).
 *
 * Diese Tests pinnen NUR die Verkabelung (Sicht-/Rezept-Pfad pickups.ts ist
 * unverändert, Sparkle bleibt GENAU 1 px, candleWhite, ~30 % Duty):
 * 1. Live-Entry: main.ts erzeugt den Layer im Spiel-Entry mit EIGENEM Ring +
 *    EIGENER Brücke auf derselben SoA-Sicht (Muster fxRing — ein Ring pro
 *    Consumer, zwei Brücken halten je eigene Delta-Snapshots) und ruft
 *    drainEvents → stepSim → render im Frame-Pfad.
 * 2. Frame-Zyklus funktional: DEATH-Ereignis aus dem Ring → Drop an der
 *    Todesposition (mesh.count = aktiv), Sammlung am Spieler → Park-Slots
 *    (keine Leichen) — derselbe Pfad, den main.ts je Frame fährt.
 * 3. Probe-/Verify-Hook: Konstruktor exponiert __lf3dPickups { mesh, layer }
 *    (Konvention __lf3d-Beleg-Hooks, Muster Probe-Entry).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen (Muster tests/render3d-evo-hint-wiring.test.ts)
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { SIM_EVENT, SimEventRing } from "../src/sim/events";
import { SIM_TICK_STEP } from "../src/sim/clock";
import { mToPx, pxToM } from "../src/sim/units";
import { PickupsLayer, PICKUP_BIND_SEED } from "../src/render3d/pickups";

const MAIN_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/main.ts", import.meta.url)),
  "utf8",
);

const DT = SIM_TICK_STEP;
const heightAt = () => 0; // Test: flaches Feld (worldfield-frei)

function newLayer(scene = new THREE.Scene()): PickupsLayer {
  return new PickupsLayer(scene, {
    seed: PICKUP_BIND_SEED,
    texture: new THREE.Texture(), // Node-Pfad: neutrale Textur (Muster Bind-Test)
    heightAt,
  });
}

describe("m11-render3d-pickups-live-wiring: Live-Entry (main.ts, Source-Pins)", () => {
  it("K2: Layer im Spiel-Entry erzeugt — eigener Ring + eigene Brücke (Muster fxRing)", () => {
    expect(MAIN_SOURCE).toContain('import { PickupsLayer } from "./pickups"');
    // Boot: Konstruktion im Entry (nicht nur Probe-Entry).
    expect(MAIN_SOURCE).toContain("new PickupsLayer(scene)");
    // EIGENER Ring pro Consumer (Vertrag events.ts: drain leert) — der
    // Pickup-Ring ist NICHT der fx-Ring (zwei Consumer würden sich Ereignisse
    // abjagen), die Brücke hängt an derselben SoA-Sicht.
    expect(MAIN_SOURCE).toContain("const pickupsRing = new SimEventRing()");
    expect(MAIN_SOURCE).toMatch(
      /const pickupsProducer = bindSource\?\.simView\s*\n\s*\? new SimEventsBridge\(bindSource\.simView\.enemies, pickupsRing\)/,
    );
    expect(MAIN_SOURCE).not.toMatch(/new SimEventsBridge\([^,)]+fxRing[^,)]*, pickupsRing\)/);
    // K4-Fix: DoubleSide — die Instanz-Quads stehen auf +Z (Rezept, q =
    // Identität), die Spiel-/Sight-Kameras blicken von Süden → ohne DoubleSide
    // cullt FrontSide ALLE Fragmente (Diagnose: +6 tris, 0 Pixel).
    expect(MAIN_SOURCE).toContain("(pickups.mesh.material as THREE.ShaderMaterial).side = THREE.DoubleSide");
  });

  it("K2: Frame-Update angebindet — observeTick + drainEvents/stepSim/render im Frame-Pfad", () => {
    // Brücke NACH dem Sim-Schritt bedienen (Vertrag simEventsBridge.ts).
    expect(MAIN_SOURCE).toMatch(
      /if \(pickupsProducer\) pickupsProducer\.observeTick\(source\.tickNow\?\.\(\) \?\? 0\)/,
    );
    // EIN drain + EIN Sim-Schritt + Mirror je Frame, in dieser Reihenfolge.
    expect(MAIN_SOURCE.indexOf("pickups.drainEvents(pickupsRing)")).toBeGreaterThan(
      MAIN_SOURCE.indexOf("fxProducer.observeTick"),
    );
    expect(MAIN_SOURCE).toMatch(
      /pickups\.drainEvents\(pickupsRing\);\s*\n\s*pickups\.stepSim\(dt, pxToM\(sim\.playerX\), pxToM\(sim\.playerZ\)\);\s*\n\s*pickups\.render\(lights\.lantern\.position, tSec\)/,
    );
  });

  it("K2: Rezept-Muss Erhalt — pickups.ts ist NICHT Teil der Lane (nur main.ts)", () => {
    // Sicht-Pfad bleibt unverändert: der 1-px-Sparkle (drawGem P(8, 5, …)) und
    // die ~30-%-Duty-Blink-Schwelle step(0.7, …) stehen noch unverändert da.
    const pickupSrc = readFileSync(
      fileURLToPath(new URL("../src/render3d/pickups.ts", import.meta.url)),
      "utf8",
    );
    expect(pickupSrc).toContain("P(8, 5, sparkle)");
    expect(pickupSrc).toContain("step(0.7, fract(uTime * 1.5");
  });
});

describe("m11-render3d-pickups-live-wiring: Frame-Zyklus (funktional, derselbe Pfad wie main.ts)", () => {
  it("K3: DEATH aus dem Ring → Drop an der Todesposition → Sammlung am Spieler → Park-Slots", () => {
    const layer = newLayer();
    const ring = new SimEventRing();
    const t = 10;
    // Todesposition nahe, aber NICHT auf dem Spieler (40 px Versatz): Drop
    // erscheint im ersten Frame (kein Sofort-Sammeln), Sammlung im zweiten.
    ring.pushDeath(t, 0, Math.round(mToPx(0.5)) + 40, Math.round(mToPx(0.5)));
    // drainEvents → stepSim → render: genau der main.ts-Frame-Pfad.
    layer.drainEvents(ring);
    expect(layer.director.gems.length).toBe(1);
    layer.stepSim(DT, 0.5, 0.5);
    const lantern = new THREE.Vector3(0, 0, 0);
    layer.render(lantern, t);
    expect(layer.mesh.count).toBe(1); // Drop gespiegelt, keine Leichen-Slots

    // Weiterer Schritt: Spieler auf dem Gem → gesammelt → Park-Slots
    // (mesh.count = aktiv = 0, keine Leichen-Matrizen).
    layer.stepSim(DT, pxToM(Math.round(mToPx(0.5)) + 40), 0.5);
    layer.render(lantern, t + DT);
    expect(layer.mesh.count).toBe(0);
    expect(layer.activeCount).toBe(0);
  });

  it("K3: ohne Ereignisse bleibt die Ebene ein No-Op (mesh.count 0, Mock-Pfad bitgleich)", () => {
    const layer = newLayer();
    const ring = new SimEventRing();
    layer.drainEvents(ring);
    layer.stepSim(DT, 0.5, 0.5);
    layer.render(new THREE.Vector3(), 0);
    expect(layer.mesh.count).toBe(0);
  });
});

describe("m11-render3d-pickups-live-wiring: __lf3dPickups-Hook (Konvention)", () => {
  it("K3: Konstruktor exponiert __lf3dPickups { mesh, layer } (wie __lf3d-Beleg-Hooks)", () => {
    // window-Stub (pickups.ts setzt den Hook nur bei typeof window !== "undefined").
    const g = globalThis as unknown as { window?: Record<string, unknown> };
    const prev = g.window;
    g.window = {};
    try {
      const scene = new THREE.Scene();
      const layer = newLayer(scene);
      const hook = g.window.__lf3dPickups as { mesh: THREE.Object3D; layer: PickupsLayer };
      expect(hook).toBeDefined();
      expect(hook.layer).toBe(layer);
      expect(hook.mesh).toBe(layer.mesh);
    } finally {
      g.window = prev;
    }
  });
});
