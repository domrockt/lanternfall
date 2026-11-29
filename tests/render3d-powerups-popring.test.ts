/**
 * Lane m11-render3d-powerups-popring — Tests (K3).
 *
 * Tor 1 (Fix, K2): Pop-Ring UND Powerup-Slots stehen quaternion-basiert zur
 * Kamera, wenn render() eine Kamera erhält — Blickrichtung (Plane-Normale,
 * lokal +z) ist parallel zur Kamera-Blickrichtung für 3 Kamerawinkel
 * (frontal, 45°-Diagonal, 90°-seitlich), Toleranz klein (|dot| >= 0.999).
 * Ohne Kamera-Arg bleibt der Legacy-Stand (Normale +z, Identität) bitgleich.
 *
 * Tor 2 (Bestand): Kapazitäten, Orbit-Radius/-Geschwindigkeit, Pop-Lifetime/
 * -Radius und die Instanz-POSITIONEN sind vom Fix unberührt — die Orientierung
 * ändert nur die Rotation, nie die Position (compose(pos, q, scale)).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  PARK_M,
  POWERUP_INSTANCE_CAPACITY,
  POWERUP_ORBIT_RAD_S,
  POWERUP_ORBIT_RADIUS_M,
  POWERUP_POP_CAPACITY,
  POWERUP_POP_LIFETIME_S,
  POWERUP_POP_RADIUS_M,
  POWERUP_SLOT_CAPACITY,
  PowerupsLayer,
} from "../src/render3d/powerups";

const heightAt = () => 0; // Test: flaches Feld (worldfield-frei)

function newLayer(): PowerupsLayer {
  const scene = new THREE.Scene();
  return new PowerupsLayer(scene, { texture: new THREE.Texture(), heightAt });
}

/** Kamera-Stub: Position + Blickrichtung (lookAt), wie die Probe sie setzt. */
function cameraAt(px: number, py: number, pz: number, tx: number, ty: number, tz: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 60);
  cam.position.set(px, py, pz);
  cam.lookAt(tx, ty, tz);
  return cam;
}

/** Plane-Normale (lokal +z) der Instanz i aus ihrer Matrix (transformDirection
 * normalisiert — Scaling-unabhängig). */
function instanceNormal(layer: PowerupsLayer, i: number): THREE.Vector3 {
  const m = new THREE.Matrix4();
  layer.mesh.getMatrixAt(i, m);
  return new THREE.Vector3(0, 0, 1).transformDirection(m);
}

/** Blickrichtung der Kamera (lokal −z). */
function viewDir(cam: THREE.PerspectiveCamera): THREE.Vector3 {
  return new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
}

const LANTERN = new THREE.Vector3(0, 1.2, 0);

/** 3 Kamerawinkel um den Ring am Spieler (0,0): frontal (+z), 45°-Diagonal,
 * 90° seitlich (+x) — dieselben Familien wie Probe-/Boss-Kameras. */
const ANGLES: [string, THREE.PerspectiveCamera][] = [
  ["frontal +z", cameraAt(0, 0.3, 2.4, 0, 0.2, 0)],
  ["diagonal 45°", cameraAt(1.7, 1.0, 1.7, 0, 0.2, 0)],
  ["seitlich 90° +x", cameraAt(2.4, 0.3, 0, 0, 0.2, 0)],
];

describe("PowerupsLayer — Kamera-Facing (K2, m11-render3d-powerups-popring)", () => {
  it("Pop-Ring: Blickrichtung parallel zur Kamera-Blickrichtung für 3 Kamerawinkel", () => {
    for (const [name, cam] of ANGLES) {
      const layer = newLayer();
      layer.render(0, 0, LANTERN, 0); // Spielerposition dem Layer bekannt geben
      layer.grantPowerup("charm", 1); // Pop spawnt an Spielerposition
      layer.build = { weapons: [], passives: [] }; // NUR der Ring
      layer.render(0, 0, LANTERN, 0, cam);
      expect(layer.mesh.count).toBe(1);
      const dot = instanceNormal(layer, 0).dot(viewDir(cam));
      expect(Math.abs(dot), `Kamerawinkel ${name}`).toBeGreaterThanOrEqual(0.999);
    }
  });

  it("Powerup-Slot: dieselbe Orientierungs-Invariante für 3 Kamerawinkel", () => {
    for (const [name, cam] of ANGLES) {
      const layer = newLayer();
      layer.render(0, 0, LANTERN, 0);
      layer.grantPowerup("charm", 1); // 1 Slot + 1 Pop → Slot ist Instanz 0
      layer.pops.length = 0; // nur der Slot
      layer.render(0, 0, LANTERN, 0, cam);
      expect(layer.mesh.count).toBe(1);
      const dot = instanceNormal(layer, 0).dot(viewDir(cam));
      expect(Math.abs(dot), `Kamerawinkel ${name}`).toBeGreaterThanOrEqual(0.999);
    }
  });

  it("Legacy ohne Kamera-Arg unverändert: Normale +z (bitgleicher alter Stand)", () => {
    const layer = newLayer();
    layer.render(0, 0, LANTERN, 0);
    layer.grantPowerup("charm", 1);
    layer.build = { weapons: [], passives: [] };
    layer.render(0, 0, LANTERN, 0);
    const n = instanceNormal(layer, 0);
    expect(n.x).toBeCloseTo(0, 6);
    expect(n.y).toBeCloseTo(0, 6);
    expect(n.z).toBeCloseTo(1, 6);
  });

  it("Facing ändert nie die POSITION: Orbit-Mathematik bitgleich (Slot 0 bei t=0)", () => {
    const layer = newLayer();
    layer.render(2, 3, LANTERN, 0);
    layer.grantPowerup("charm", 1);
    layer.pops.length = 0;
    layer.render(2, 3, LANTERN, 0, ANGLES[2][1]); // seitliche Kamera — Position darf nicht mitdrehen
    const m = new THREE.Matrix4();
    layer.mesh.getMatrixAt(0, m);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    expect(p.x).toBeCloseTo(2 + POWERUP_ORBIT_RADIUS_M, 6); // cos(0) = 1
    expect(p.z).toBeCloseTo(3, 6); // sin(0) = 0
    expect(p.y).toBeCloseTo(0 + 0.55, 6); // hover, bob-Frame 0
  });

  it("Facing ändert nie die POSITION: Pop bleibt an der Spielerposition", () => {
    const layer = newLayer();
    layer.render(5, 6, LANTERN, 0);
    layer.grantPowerup("charm", 1);
    layer.build = { weapons: [], passives: [] };
    layer.render(5, 6, LANTERN, 0, ANGLES[1][1]);
    const m = new THREE.Matrix4();
    layer.mesh.getMatrixAt(0, m);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    expect(p.x).toBeCloseTo(5, 6);
    expect(p.z).toBeCloseTo(6, 6);
    expect(p.y).toBeCloseTo(0.06, 6);
  });

  it("Parks bleiben geparkt, auch mit Kamera-Arg (keine Leichen-Matrizen)", () => {
    const layer = newLayer();
    layer.render(0, 0, LANTERN, 0);
    layer.grantPowerup("charm", 1); // 1 Pop, Build geleert
    layer.build = { weapons: [], passives: [] };
    layer.render(0, 0, LANTERN, 0, ANGLES[0][1]);
    expect(layer.mesh.count).toBe(1);
    const m = new THREE.Matrix4();
    layer.mesh.getMatrixAt(POWERUP_INSTANCE_CAPACITY - 1, m);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    expect(p.x).toBe(PARK_M);
  });
});

describe("PowerupsLayer — Bestandsverhalten gepinnt (unverändert zum Fix)", () => {
  it("Konstanten: Kapazitäten, Orbit-Radius/-Geschwindigkeit, Pop-Lifetime/-Radius", () => {
    expect(POWERUP_SLOT_CAPACITY).toBe(6);
    expect(POWERUP_POP_CAPACITY).toBe(8);
    expect(POWERUP_INSTANCE_CAPACITY).toBe(POWERUP_SLOT_CAPACITY + POWERUP_POP_CAPACITY);
    expect(POWERUP_ORBIT_RADIUS_M).toBe(1.1);
    expect(POWERUP_ORBIT_RAD_S).toBe(0.5);
    expect(POWERUP_POP_LIFETIME_S).toBe(0.4);
    expect(POWERUP_POP_RADIUS_M).toBe(0.9);
  });

  it("Orbit-Tempo unverändert: Slot-0-Winkel bei t = 2 s = 2·0.5 rad (Position)", () => {
    const layer = newLayer();
    layer.render(0, 0, LANTERN, 2);
    layer.grantPowerup("charm", 1);
    layer.pops.length = 0;
    layer.render(0, 0, LANTERN, 2, ANGLES[0][1]);
    const m = new THREE.Matrix4();
    layer.mesh.getMatrixAt(0, m);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    const a = 2 * POWERUP_ORBIT_RAD_S;
    expect(p.x).toBeCloseTo(Math.cos(a) * POWERUP_ORBIT_RADIUS_M, 6);
    expect(p.z).toBeCloseTo(Math.sin(a) * POWERUP_ORBIT_RADIUS_M, 6);
  });

  it("Pop-Alter/Lifetime unverändert: nach 0.4 s ist der Ring weg (mit Kamera-Arg)", () => {
    const layer = newLayer();
    layer.render(0, 0, LANTERN, 0);
    layer.grantPowerup("charm", 1);
    layer.build = { weapons: [], passives: [] };
    const dt = POWERUP_POP_LIFETIME_S / 4;
    for (let i = 0; i < 4; i++) {
      layer.stepSim(dt);
      layer.render(0, 0, LANTERN, 0, ANGLES[0][1]);
    }
    expect(layer.pops.length).toBe(0);
    expect(layer.mesh.count).toBe(0);
  });
});
