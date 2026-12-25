/**
 * v3-Kamera: Lens-Shift-Projektion, sichtbares Bodentrapez und Spawn-Ring.
 * Pinnt die neue Freigabe (Vorgabe 24.12.2026): dist 17 m, tilt 50 Grad, fov 45,
 * lift 0,6 — Himmel/Horizont sind im Spiel nie im Bild, sichtbarer Boden von
 * -6,49 m bis +15,58 m, 25,0 m breit (16:9), Spieler in der Bildmitte,
 * Spawn-Punkte knapp ausserhalb des Trapezes (auch 16:10 und 21:9).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CAM_SETUP, GAME_CAM_SPEC } from "../src/render3d/main";
import { applyGameCamera, horizonNdc } from "../src/render3d/gameCamera";
import {
  isInsideVisibleGround,
  outsideViewSpawnOffset,
  SPAWN_RING_RADIUS_M,
  VIEW_GROUND,
  viewGroundForAspect,
} from "../src/render3d/viewField";
import { MOON_IMAGE_FRAC } from "../src/render3d/cameraRig";

describe("v3 Kamera: Lens-Shift und Bildaufbau", () => {
  it("CAM_SETUP.game: 50° Draufsicht, fov 45, lift 0,6 — Himmel/Horizont nicht im Bild", () => {
    const spec = CAM_SETUP.game;
    expect(spec.fov).toBe(45);
    expect(spec.tiltDeg).toBe(50);
    expect(spec.dist).toBe(17);
    expect(spec.lift).toBe(0.6);
    expect(GAME_CAM_SPEC).toBe(spec);
    const gs = GAME_CAM_SPEC;
    expect(gs.shiftNdc).toBeUndefined();
    // Horizont liegt oberhalb des oberen Bildrands (NDC > 1): kein Himmel.
    const hNdc = horizonNdc(gs);
    expect(hNdc).toBeGreaterThan(1);
    const skyFrac = (1 - hNdc) / 2;
    expect(skyFrac).toBeLessThan(0);
  });

  it("Spieler in der Bildmitte; Horizont oberhalb des Bildes", () => {
    const cam = new THREE.PerspectiveCamera(25, 16 / 9, 0.5, 300);
    applyGameCamera(cam, 10, 20, 0, GAME_CAM_SPEC, 16 / 9);
    cam.updateMatrixWorld();
    const center = new THREE.Vector3(10, GAME_CAM_SPEC.lift, 20).project(cam);
    expect(center.x).toBeCloseTo(0, 5);
    expect(center.y).toBeCloseTo(0, 5);
    const horizon = new THREE.Vector3(10, cam.position.y, 20 + 1000).project(cam);
    expect(horizon.y).toBeGreaterThan(1.2);
  });

  it("Mondgroesse 12-18 % der Bildhoehe (Menue/andere Kameras; im Spiel nie im Bild)", () => {
    expect(MOON_IMAGE_FRAC).toBeGreaterThanOrEqual(0.12);
    expect(MOON_IMAGE_FRAC).toBeLessThanOrEqual(0.18);
  });
});

describe("v3 Kamera: Spawn-Ring ausserhalb des Trapezes", () => {
  it("VIEW_GROUND aus der Kamera abgeleitet (nearZ -6,49, farZ 15,58, 12,52 ± 0,486·z)", () => {
    expect(VIEW_GROUND.nearZ).toBeLessThan(0);
    expect(VIEW_GROUND.nearZ).toBeCloseTo(-6.485, 2);
    expect(VIEW_GROUND.farZ).toBeCloseTo(15.58, 1);
    expect(VIEW_GROUND.halfWidth0).toBeCloseTo(12.515, 2);
    expect(VIEW_GROUND.halfWidthSlope).toBeGreaterThan(0.4);
    expect(VIEW_GROUND.halfWidthSlope).toBeCloseTo(0.4864, 3);
    expect(isInsideVisibleGround(0, 0)).toBe(true);
    expect(isInsideVisibleGround(0, VIEW_GROUND.nearZ - 0.01)).toBe(false);
    expect(isInsideVisibleGround(0, VIEW_GROUND.farZ + 0.01)).toBe(false);
    expect(isInsideVisibleGround(VIEW_GROUND.halfWidth0 + 0.5, 0)).toBe(false);
  });

  it("alle 360 Ringwinkel (auch mit Radius-Streuung 0,9-1,1) liegen ausserhalb, 5-14 m", () => {
    const quadrants = new Set<number>();
    for (const scale of [0.9, 1.0, 1.1]) {
      for (let i = 0; i < 360; i++) {
        const a = (i / 360) * Math.PI * 2;
        const off = outsideViewSpawnOffset(a, SPAWN_RING_RADIUS_M * scale);
        const d = Math.hypot(off.x, off.z);
        expect(isInsideVisibleGround(off.x, off.z), `Winkel ${i}° Radius ${scale}`).toBe(false);
        expect(d).toBeGreaterThanOrEqual(5);
        expect(d).toBeLessThanOrEqual(14);
        quadrants.add((off.x >= 0 ? 0 : 2) + (off.z >= 0 ? 0 : 1));
      }
    }
    // Rundum erreichbar (Seiten + Rueckkante).
    expect(quadrants.size).toBe(4);
  });

  it("auch 16:10 und 21:9: kein Spawn-Punkt im sichtbaren Feld", () => {
    for (const aspect of [16 / 10, 16 / 9, 21 / 9]) {
      const g = viewGroundForAspect(aspect);
      expect(g.farZ).toBeCloseTo(VIEW_GROUND.farZ, 6); // vertikales FOV bleibt
      for (let i = 0; i < 360; i++) {
        const a = (i / 360) * Math.PI * 2;
        const off = outsideViewSpawnOffset(a, SPAWN_RING_RADIUS_M, 0.9, aspect);
        expect(isInsideVisibleGround(off.x, off.z, 0, aspect), `aspect ${aspect.toFixed(2)} Winkel ${i}°`).toBe(false);
      }
    }
  });

  it("Boss-Variante (seitlich, z ~ 0): knapp ausserhalb und fair", () => {
    for (let i = 0; i < 6; i++) {
      const off = outsideViewSpawnOffset((i / 6) * Math.PI * 2, SPAWN_RING_RADIUS_M * 0.3, 0);
      expect(isInsideVisibleGround(off.x, off.z)).toBe(false);
      // Neue Kamera: halbe Sichtbreite bei z=0 ist 12,52 m -> fair bis 13 m.
      expect(Math.hypot(off.x, off.z)).toBeLessThanOrEqual(13);
    }
  });
});
