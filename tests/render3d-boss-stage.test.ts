/**
 * m11-render3d-boss-stage (K2): Spawn-Anker im game-Sichtfenster.
 *
 * Belegt: Spawn-Anker als reine Funktion (Seiten-Vorzeichen aus der Ring-
 * Richtung, Anker vor dem Spieler im game-Sichtfenster), deterministisch ohne
 * RNG. Intro/Glide (K3) kommen in den nächsten Karten.
 */
import { describe, expect, it } from "vitest";
import {
  BOSS_SPAWN_ANCHOR_FRONT_M,
  BOSS_SPAWN_ANCHOR_SIDE_M,
  bossSpawnAnchor,
  bossSpawnSide,
} from "../src/render3d/bosses";

describe("K2 Spawn-Anker: reine Funktion, deterministisch, im Sichtfenster vor dem Spieler", () => {
  it("Seiten-Vorzeichen folgt der Ring-Richtung (rechts gespawnt → rechts vor dem Spieler)", () => {
    expect(bossSpawnSide(10, 0)).toBe(1);
    expect(bossSpawnSide(-10, 0)).toBe(-1);
    expect(bossSpawnSide(0, 0)).toBe(1); // gleich X → deterministisch +1
  });

  it("Anker liegt VOR dem Spieler (+z = Kamera-Blickrichtung) seitlich versetzt", () => {
    const [ax1, az1] = bossSpawnAnchor(1, 50, 40);
    const [ax2, az2] = bossSpawnAnchor(-1, 50, 40);
    expect(az1).toBe(40 + BOSS_SPAWN_ANCHOR_FRONT_M);
    expect(az2).toBe(40 + BOSS_SPAWN_ANCHOR_FRONT_M);
    expect(ax1).toBe(50 + BOSS_SPAWN_ANCHOR_SIDE_M);
    expect(ax2).toBe(50 - BOSS_SPAWN_ANCHOR_SIDE_M);
  });

  it("Anker im Sichtkorridor: ein 3-m-Boss am Anker ist vollständig im Bild (Geometrie main.ts CAM_SETUP.game)", () => {
    // obere Bildkante trifft den Boden bei ~1,7 m vor dem Spieler (K1-Befund);
    // der Anker (1,2 m) hält den 3-m-Kopf unter der Kante UND über dem HUD-Band.
    expect(BOSS_SPAWN_ANCHOR_FRONT_M).toBeGreaterThan(0);
    expect(BOSS_SPAWN_ANCHOR_FRONT_M).toBeLessThan(1.7);
    // lateral: Kopf-X ~ atan(2,6 / (1,2+9)) = 14,3° → ~528 px > 438 (Banner)
    const headAngleDeg = (Math.atan(BOSS_SPAWN_ANCHOR_SIDE_M / (BOSS_SPAWN_ANCHOR_FRONT_M + 9)) * 180) / Math.PI;
    expect(headAngleDeg).toBeGreaterThan(12.5); // >12,5° → X > ~500 px, klar neben 438
  });
});
