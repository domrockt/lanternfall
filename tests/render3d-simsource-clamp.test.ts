/**
 * K4 m11-render3d-simsource-clamp-spawns: Gegner-/Boss-Spawns UND Boss-
 * Bewegung der Render-Simquelle (src/render3d/simSource.ts) klemmen an der
 * Sim-Grenze [10, 4086] px (WORLD_CLAMP_MIN_PX/WORLD_CLAMP_MAX_PX,
 * src/sim/systems-movement.ts) — keine Entität läuft oder spawnt außerhalb
 * des Felds.
 *
 * Belegbasis: Vorher-Probe der Lane (~/games/.evidence/m11-render3d-
 * simsource-clamp-spawns/clamp-probe-before.json): 1832 OOB-Gegner-Spawns,
 * 4 OOB-Boss-Spawns, 25/30 Minuten Boss-OOB (max 379 px über die Grenze) —
 * Spieler an der Clamp-Ecke gepinnt (Worst Case, wie im Bind-Bot-Lauf der
 * Vorgänger-Lane m11-sim-kartenrand-kollision, kartenrand-red-probe.json).
 *
 * Der Lauf ist ein 10-Minuten-Äquivalent (36 000 stepTick-Aufrufe) mit dem
 * Spieler an der Clamp-Ecke — genau die Konstellation, in der die Löcher
 * sichtbar waren (Ring-Spawns ±380 px um den Spieler, Boss-Chase b.x += …).
 */
import { describe, expect, it } from "vitest";
import { createSimBindSource, type SimBindSource } from "../src/render3d/simSource";
import { WORLD_CLAMP_MAX_PX, WORLD_CLAMP_MIN_PX } from "../src/sim/systems-movement";

const TEN_MINUTES_TICKS = 10 * 60 * 60; // 36 000 Ticks (SIM_TICK_HZ = 60)

interface Pos {
  x: number;
  y: number;
}

const inBounds = (p: Pos): boolean =>
  p.x >= WORLD_CLAMP_MIN_PX && p.x <= WORLD_CLAMP_MAX_PX && p.y >= WORLD_CLAMP_MIN_PX && p.y <= WORLD_CLAMP_MAX_PX;

/** Alle materialisierten Spawn-Positionen überwachen (Gegner + Boss). */
function monitorSpawns(src: SimBindSource): { enemies: Pos[]; bosses: Pos[] } {
  const any = src as unknown as {
    spawnAt: (id: unknown, x: number, y: number, elite?: boolean) => unknown;
    spawnBossAt: (index: number) => unknown;
    bossState: (Pos | null)[];
    entities: { x: number; y: number }[];
  };
  const enemies: Pos[] = [];
  const bosses: Pos[] = [];
  const origSpawnAt = any.spawnAt.bind(src);
  any.spawnAt = (id, x, y, elite) => {
    const before = any.entities.length;
    const r = origSpawnAt(id, x, y, elite);
    // Materialisierte Position messen (NACH dem Clamp im Spawn-Eingang).
    if (any.entities.length > before) {
      const e = any.entities[any.entities.length - 1];
      enemies.push({ x: e.x, y: e.y });
    }
    return r;
  };
  const origSpawnBossAt = any.spawnBossAt.bind(src);
  any.spawnBossAt = (index) => {
    const had = any.bossState[index] !== null;
    const r = origSpawnBossAt(index);
    const after = any.bossState[index];
    if (!had && after) bosses.push({ x: after.x, y: after.y });
    return r;
  };
  return { enemies, bosses };
}

describe("render3d-simsource-clamp: Sim-Quelle hält die Grenze [10, 4086] px (K4)", () => {
  it("10-min-Äquivalent an der Clamp-Ecke: kein Spawn, keine Entität, kein Boss außerhalb", () => {
    const src = createSimBindSource();
    const any = src as unknown as {
      px: number;
      py: number;
      entities: { alive: boolean; x: number; y: number }[];
      bossState: ({ alive: boolean; x: number; y: number } | null)[];
    };
    const { enemies, bosses } = monitorSpawns(src);

    // Worst Case wie im Vorher-Beleg: Spieler an der Clamp-Ecke pinnen
    // (in-bounds — der Sim-Kern clampt den Held ohnehin dort hin).
    for (let t = 0; t < TEN_MINUTES_TICKS; t++) {
      any.px = WORLD_CLAMP_MAX_PX;
      any.py = WORLD_CLAMP_MAX_PX;
      src.stepTick();
    }

    // 1) Kein materialisierter Spawn außerhalb der Grenze (Gegner + Boss).
    const oobEnemySpawns = enemies.filter((p) => !inBounds(p));
    expect(oobEnemySpawns, `OOB-Gegner-Spawns: ${JSON.stringify(oobEnemySpawns.slice(0, 3))}`).toEqual([]);
    const oobBossSpawns = bosses.filter((p) => !inBounds(p));
    expect(oobBossSpawns, `OOB-Boss-Spawns: ${JSON.stringify(oobBossSpawns.slice(0, 3))}`).toEqual([]);

    // 2) Der Pin ist real: Spawns und Bosse haben im Lauf stattgefunden.
    expect(enemies.length).toBeGreaterThan(0);
    expect(bosses.length).toBeGreaterThan(0);

    // 3) Keine lebende Entität außerhalb (Deckt Boss-Bewegung b.x += … ab).
    const oobAlive = any.entities.filter((e) => e.alive && !inBounds(e));
    expect(oobAlive, `lebende OOB-Entitäten: ${oobAlive.length}`).toEqual([]);
    const oobBosses = any.bossState.filter((b) => b && b.alive && !inBounds(b));
    expect(oobBosses, `lebende OOB-Bosse: ${oobBosses.length}`).toEqual([]);

    // 4) Der Held selbst bleibt im Intervall (Sim-Kern, unverändert).
    expect(inBounds({ x: any.px, y: any.py })).toBe(true);
  }, 120_000);
});
