/**
 * K2/K3 m11-sim-humanoid-spawn: Spawn-Abdeckung der Humanoid-Typen im
 * Bind-Lauf (SimBindSource, Seed 90210) + defIndex-Passthrough der Render-
 * Sicht.
 *
 * Belegt (Baseline-Befund der Lane, docs/lanes/m11-sim-humanoid-spawn.md):
 * 1. ALLE Humanoid-Typen (defIndex 4–29) materialisieren im Bind-Lauf —
 *    zuvor saturierte `entities` bei ENEMY_SOA_CAPACITY (≈ Minute 17,5) und
 *    Tier-4-Typen (24–29) materialisierten nie (Cap ohne Recycling).
 * 2. Cap-Vertrag: maxActiveEnemies wird geführt (wie Spawner), das Recycling
 *    übernimmt die Umschlag-Rolle der Tode (kein Kampfsystem in der Quelle)
 *    — der Lauf kommt am Cap nicht zum Stillstand.
 * 3. Render-Sicht: view.type trägt den defIndex (Kontrakt
 *    BillboardLayer.blockForType: Index = defIndex = ENEMY_LIST-Order,
 *    TYPE_CLASS_IDS-SSOT) — Humanoid-Atlas-Blöcke 14–29 werden regulär
 *    angewählt, kein Atlas-Zeilen-Mapping (0/1/2) mehr.
 */
import { describe, expect, it } from "vitest";
import { createSimBindSource, SimBindSource } from "../src/render3d/simSource";
import { SIM_TICK_HZ } from "../src/sim/clock";
import { ENEMY_LIST } from "../src/data";
import { TYPE_CLASS_IDS } from "../src/render3d/billboards";
import { maxActiveEnemies } from "../src/logic/scaling";
import { GAME_HEIGHT, GAME_WIDTH } from "../src/config";
import type { EnemyId } from "../src/data/types";

/** Letzte Sim-Minute der Abdeckungs-Probe: Tier 4 (defIndex 24–29) ab Minute 20. */
const PROBE_MINUTES = 22;

type SpawnAt = (id: EnemyId, x: number, y: number, elite?: boolean) => void;

/** Materialisierte Spawns je defIndex zählen (abgewiesene Calls am Cap zählen nicht). */
function monitorSpawns(src: SimBindSource): number[] {
  const counts = new Array(ENEMY_LIST.length).fill(0);
  const any = src as unknown as {
    spawnAt: SpawnAt;
    entities: { length: number }[];
  };
  const orig: SpawnAt = any.spawnAt.bind(src);
  any.spawnAt = (id, x, y, elite) => {
    const before = any.entities.length;
    orig(id, x, y, elite);
    if (any.entities.length > before) {
      counts[ENEMY_LIST.findIndex((d) => d.id === id)]++;
    }
  };
  return counts;
}

describe("K1 Spawn-Abdeckung: Humanoid-Typen (defIndex 4–29) materialisieren im Bind-Lauf", () => {
  it(
    "je Humanoid-defIndex 4–29 ≥ 1 materialisierter Spawn (22 Sim-Minuten, Seed 90210)",
    { timeout: 600_000 },
    () => {
      const src = createSimBindSource();
      const counts = monitorSpawns(src);
      for (let i = 0; i < PROBE_MINUTES * 60 * SIM_TICK_HZ; i++) src.stepTick();

      const missing: string[] = [];
      for (let d = 4; d < ENEMY_LIST.length; d++) {
        if (counts[d] < 1) missing.push(`${d}:${ENEMY_LIST[d].id}=${counts[d]}`);
      }
      expect(missing, `fehlende Humanoid-Spawns: ${missing.join(", ")}`).toEqual([]);
      // Alle 30 Typen laufen durch die gleichen Wellen-Mixe — auch 0–3.
      expect(counts[0]).toBeGreaterThan(0);
    },
  );
});

describe("K2 Cap-Vertrag: maxActiveEnemies geführt, Recycling übernimmt die Tode-Rolle", () => {
  it(
    "lebende Slots ≤ Cap und Lauf kommt am Cap nicht zum Stillstand",
    { timeout: 600_000 },
    () => {
      const src = createSimBindSource();
      const counts = monitorSpawns(src);
      for (let i = 0; i < PROBE_MINUTES * 60 * SIM_TICK_HZ; i++) src.stepTick();

      const elapsed = PROBE_MINUTES * 60;
      const cap = maxActiveEnemies(elapsed, GAME_WIDTH, GAME_HEIGHT);
      // Transiente Marge (wie im Spawner: der Recycle-Loop bricht ohne
      // Kandidaten ab — Elite-Pakete/Ring-/Stream-Spawns dürfen kurz über
      // dem Cap liegen und bauen erst in den Folgeticks ab).
      expect(src.enemyCount()).toBeLessThanOrEqual(cap + 24);
      expect(src.enemyCount()).toBeGreaterThan(0);
      // Umschlag läuft: am Cap wird weiter gespawnt (Recycling statt Stau).
      // Cap bei Minute 22 = 360; ohne Recycling wären es ≥ 1024-Slots-Stau
      // bzw. 0 Ankünfte — hier materialisieren weit über Cap-Grenze Spawns.
      expect(counts.reduce((a, b) => a + b, 0)).toBeGreaterThan(cap);
    },
  );
});

describe("K2 Render-Sicht: view.type trägt den defIndex (Atlas-Kontrakt)", () => {
  it("view.type[i] == defIndex der Entity (kein Atlas-Zeilen-Mapping 0/1/2)", () => {
    const src = createSimBindSource();
    for (let i = 0; i < 600; i++) src.stepTick(); // 10 Sim-Sekunden
    const any = src as unknown as { entities: { defIndex: number }[] };
    const n = src.enemyCount();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      expect(src.view.type[i]).toBe(any.entities[i].defIndex);
    }
  });

  it("lebende Humanoid-Slots zeigen auf echte Atlas-Klassen (nicht Mock-Fallback)", { timeout: 300_000 }, () => {
    const src = createSimBindSource();
    for (let i = 0; i < 12 * 60 * SIM_TICK_HZ; i++) src.stepTick(); // Minute 12: Tier 1–2 aktiv
    const any = src as unknown as { entities: { defIndex: number }[] };
    const n = src.enemyCount();
    const humanoidAlive = new Set<number>();
    for (let i = 0; i < n; i++) {
      const d = src.view.type[i];
      expect(d).toBe(any.entities[i].defIndex);
      // Kein Mock-Fallback für gebundene Typen: TYPE_CLASS_IDS[d] ≠ null
      expect(TYPE_CLASS_IDS[d]).toBe(ENEMY_LIST[d].id);
      if (d >= 4) humanoidAlive.add(d);
    }
    // Nach 12 Minuten sind Humanoid-Typen (defIndex ≥ 4) in der Render-Sicht.
    expect(humanoidAlive.size).toBeGreaterThan(0);
  });
});
