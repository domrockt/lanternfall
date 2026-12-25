/**
 * Boss-Auftritte im Friedhof: aus Teich, Gruft, Tor oder Kapelle, mit
 * Auftauch-Ereignis und genug Platz fuer alle Angriffsmuster (Bauplan).
 */
import { describe, expect, it } from "vitest";
import { FRIEDHOF } from "../src/render3d/orte/friedhof";
import { localToWorld, freeRadiusAround } from "../src/render3d/orte/ortGeometry";
import { createSimBindSource } from "../src/render3d/simSource";
import { BOSSES } from "../src/data/bosses";
import { attacksFor } from "../src/logic/bosses";

describe("Ort-Bosse: Auftritt und Arena", () => {
  it("jeder Boss erscheint an seinem Ort (Teich/Gruft/Tor/Kapelle) mit Ereignis", () => {
    const src = createSimBindSource(1, { combat: "player", fullGame: true, character: "mira", bot: "good", ort: FRIEDHOF });
    src.ortSpawn!.drainEvents();
    for (let i = 0; i < BOSSES.length; i++) {
      src.debugSpawnBoss(i);
    }
    const events = src.ortSpawn!.drainEvents();
    for (const e of FRIEDHOF.bossEntrances) {
      const w = localToWorld(FRIEDHOF, e.x, e.z);
      const slot = src.bossSlot(e.bossIndex);
      expect(slot.alive, e.bossId).toBe(true);
      expect(slot.x, `${e.bossId} x`).toBeCloseTo(w.x, 2);
      expect(slot.z, `${e.bossId} z`).toBeCloseTo(w.z, 2);
      const ev = events.find((v) => v.enemyId === e.bossId);
      expect(ev, `${e.bossId} Ereignis`).toBeDefined();
      expect(ev!.durationS).toBe(e.emerge.durationS);
      expect(ev!.sourceId).toBe(e.sourceId);
    }
  });

  it("alle Angriffsmuster passen in die jeweilige Boss-Arena", () => {
    // Groesste Reichweite der Angriffe in Metern (Radius + Offset).
    const reach = (kind: string, radiusPx: number): number => {
      switch (kind) {
        case "jump_slam": return radiusPx / 32;
        case "poison_puddles": return (60 + radiusPx) / 32;
        case "scythe_sweep": return radiusPx / 32;
        case "stomp": return radiusPx / 32;
        case "stone_rain": return (90 + radiusPx) / 32;
        case "fire_cross": return (80 + radiusPx) / 32;
        case "thorn_ring": return (96 + radiusPx) / 32;
        case "thorn_burst": return (70 + radiusPx) / 32;
        case "summon_ring": return 96 / 32;
        case "summon_wolves": return 70 / 32;
        default: return 0;
      }
    };
    for (const e of FRIEDHOF.bossEntrances) {
      const phases = attacksFor(e.bossIndex, 1);
      let maxReach = 0;
      for (const a of phases) maxReach = Math.max(maxReach, reach(a.kind, a.radius));
      const free = freeRadiusAround(FRIEDHOF, e.arena.x, e.arena.z, 10);
      expect(free, `${e.bossId} frei ${free.toFixed(2)} >= ${maxReach.toFixed(2)}`).toBeGreaterThanOrEqual(maxReach);
    }
  });
});
