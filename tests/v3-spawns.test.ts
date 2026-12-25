/**
 * M2-Spawnregeln im echten fullGame-Spielpfad: erste 2 Minuten vor allem
 * Skelette + einzelne Fledermaeuse, Spawns im Ring mit Mindestabstand und
 * rundum (alle vier Quadranten) um den Helden.
 */
import { describe, expect, it } from "vitest";
import { createSimBindSource } from "../src/render3d/simSource";
import { FULL_GAME_START_GROUP, MIN_SPAWN_DISTANCE_M } from "../src/logic/game-rules";
import { GAME_HEIGHT, GAME_WIDTH } from "../src/config";
import { ENEMY_LIST } from "../src/data/enemies";
import { isInsideVisibleGround } from "../src/render3d/viewField";

describe("M2 Spawns (erste 2 Minuten, fullGame)", () => {
  it("Skelette dominieren, einzelne Fledermaeuse, Mindestabstand 5 m, alle Quadranten", { timeout: 60_000 }, () => {
    const src = createSimBindSource(7, { combat: "player", fullGame: true, character: "mira", bot: "good" });
    const raw = src as unknown as {
      spawnAt: (id: string, x: number, y: number, elite?: boolean) => void;
      px: number;
      py: number;
      entities: { x: number; y: number; defIndex: number }[];
    };
    // Startgruppe steht schon im Konstruktor (vor dem Hook): 1 Fledermaus + 1 Skelett.
    expect(raw.entities.map((e) => ENEMY_LIST[e.defIndex].id)).toEqual([...FULL_GAME_START_GROUP]);
    for (const e of raw.entities) {
      expect(isInsideVisibleGround((e.x - raw.px) / 32, (e.y - raw.py) / 32)).toBe(false);
    }
    const orig = raw.spawnAt.bind(src);
    const counts: Record<string, number> = {};
    const dists: number[] = [];
    const quadrants = new Set<number>();
    const outsideView: boolean[] = [];
    raw.spawnAt = (id, x, y, elite) => {
      const before = src.enemyCount();
      orig(id, x, y, elite);
      if (src.enemyCount() < before) return;
      counts[id] = (counts[id] ?? 0) + 1;
      const dx = x - raw.px;
      const dy = y - raw.py;
      const d = Math.hypot(dx, dy) / 32;
      dists.push(d);
      quadrants.add((dx >= 0 ? 0 : 2) + (dy >= 0 ? 0 : 1));
      // Kein Spawn im sichtbaren Trapez (Spawn-Ring knapp ausserhalb).
      outsideView.push(!isInsideVisibleGround(dx / 32, dy / 32));
    };
    // 2 Sim-Minuten (ohne Boss, erster Boss bei 5:00).
    for (let t = 0; t < 120 * 60; t++) src.stepTick();
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(15);
    expect(counts.skeleton ?? 0).toBeGreaterThan(total * 0.5);
    expect(counts.bat ?? 0).toBeGreaterThan(0);
    expect(Object.keys(counts).every((id) => id === "skeleton" || id === "bat")).toBe(true);
    expect(dists.length).toBeGreaterThan(10);
    const minD = Math.min(...dists);
    expect(minD).toBeGreaterThanOrEqual(MIN_SPAWN_DISTANCE_M - 0.05);
    // Rundum: alle vier Quadranten kommen vor.
    expect(quadrants.size).toBe(4);
    // Kein Gegner spawnt im Sichtfeld (Spieler sieht keinen Auftauchen).
    expect(outsideView.every(Boolean)).toBe(true);
  });
});
