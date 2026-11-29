/**
 * K3 m11-render3d-simsource-humanoid-spawn: gepinnter Test zum K2-Fix in
 * src/render3d/simSource.ts (Bedarfsmeldung m11-sim-humanoid-spawn, #18547).
 *
 * Belegt (Baseline-Befund in docs/lanes/m11-render3d-simsource-humanoid-spawn.md,
 * Vorher-Beleg ~/games/.evidence/m11-render3d-simsource-humanoid-spawn/
 * spawn-probe-vorher.json):
 * 1. (a) view.type trägt den defIndex — auch für Tier-4-Humanoide (defIndex
 *    24-29). Vorher: atlasRowForDef-Mapping (0/1/2), Atlas-Blöcke 14-29 wurden
 *    nie angewählt (965 Passthrough-Verstöße in der Baseline).
 * 2. (b) Cap-Recycling: bei maxActiveEnemies wird recycelt statt Cap-Stillstand
 *    — Spawns materialisieren weiter, entities bleibt am Cap. Vorher:
 *    Sättigung bei ENEMY_SOA_CAPACITY 1024 (≈ Minute 17,5), Tier-4 (24-29)
 *    materialisierten nie (0 Spawns).
 * 3. (c) Bestehende Sim-Zahlen bitgleich: der RNG-Strom (Wellen-Picks) wird
 *    vom Fix NICHT verbraucht — die Spawn-Sequenz der ersten Materialisierungen
 *    ist gegen den Vorher-Stand gepinnt (gleiche defs, gleiche uids).
 */
import { describe, expect, it } from "vitest";
import { createSimBindSource, type SimBindSource } from "../src/render3d/simSource";
import { SIM_TICK_HZ } from "../src/sim/clock";
import { ENEMY_LIST } from "../src/data";
import { TYPE_CLASS_IDS } from "../src/render3d/billboards";
import { maxActiveEnemies } from "../src/logic/scaling";
import { GAME_HEIGHT, GAME_WIDTH } from "../src/config";

/** Tier-4-Humanoide materialisieren erst ab Minute ~20 (Wellen-Mix). */
const PROBE_MINUTES = 22;
const TICKS = PROBE_MINUTES * 60 * SIM_TICK_HZ;

interface BindEnemyLike {
  defIndex: number;
  uid: number;
}

/** Materialisierte Spawns je defIndex (abgewiesene Calls am Cap zählen nicht). */
function monitorSpawns(
  src: SimBindSource,
): { counts: number[]; firstDefs: number[]; firstUids: number[] } {
  const counts = new Array(ENEMY_LIST.length).fill(0);
  const firstDefs: number[] = [];
  const firstUids: number[] = [];
  const any = src as unknown as {
    spawnAt: (id: string, x: number, y: number, elite?: boolean) => void;
    entities: BindEnemyLike[];
  };
  const orig = any.spawnAt.bind(src);
  any.spawnAt = (id, x, y, elite) => {
    const before = any.entities.length;
    orig(id, x, y, elite);
    if (any.entities.length > before) {
      const e = any.entities[any.entities.length - 1];
      counts[e.defIndex]++;
      if (firstDefs.length < 48) {
        firstDefs.push(e.defIndex);
        firstUids.push(e.uid);
      }
    }
  };
  return { counts, firstDefs, firstUids };
}

/** Geteilter 22-Minuten-Lauf (einmal pro Datei, Determinismus Seed 90210). */
const shared = (() => {
  let cache: {
    src: SimBindSource;
    counts: number[];
    firstDefs: number[];
    firstUids: number[];
  } | null = null;
  return () => {
    if (!cache) {
      const src = createSimBindSource();
      const mon = monitorSpawns(src);
      for (let i = 0; i < TICKS; i++) src.stepTick();
      cache = { src, ...mon };
    }
    return cache;
  };
})();

describe("K3 (a) view.type == defIndex — Tier-4-Humanoide, kein atlasRowForDef-Mapping", () => {
  it(
    "alle lebenden Slots: view.type[i] == defIndex; Tier-4-Typen (24-29) leben am Laufende",
    { timeout: 600_000 },
    () => {
      const { src } = shared();
      const any = src as unknown as { entities: BindEnemyLike[] };
      const n = src.enemyCount();
      expect(n).toBeGreaterThan(0);
      const liveTypes = new Set<number>();
      for (let i = 0; i < n; i++) {
        expect(src.view.type[i]).toBe(any.entities[i].defIndex);
        liveTypes.add(src.view.type[i]);
      }
      // Kein Radius-Mapping mehr: die Render-Sicht enthält Werte > 2.
      expect([...liveTypes].some((t) => t > 2)).toBe(true);
      // Tier-4-Humanoide materialisieren UND leben am Laufende (Vorher: 0).
      const tier4 = [...liveTypes].filter((t) => t >= 24 && t <= 29);
      expect(tier4.length).toBeGreaterThan(0);
      // Gebundene Klassen, kein Mock-Fallback (blockForType-Vertrag).
      for (const t of liveTypes) {
        expect(TYPE_CLASS_IDS[t]).toBe(ENEMY_LIST[t].id);
      }
    },
  );
});

describe("K3 (b) Cap-Recycling: Spawns laufen weiter, entities am maxActiveEnemies", () => {
  it(
    "entities ≤ Cap + Marge, materialisierte Spawns weit über die Cap-Grenze",
    { timeout: 600_000 },
    () => {
      const { src, counts } = shared();
      const elapsed = PROBE_MINUTES * 60;
      const cap = maxActiveEnemies(elapsed, GAME_WIDTH, GAME_HEIGHT);
      expect(src.enemyCount()).toBeGreaterThan(0);
      // Late-Deckel geführt (Vorher: 1024-Slots-Sättigung).
      expect(src.enemyCount()).toBeLessThanOrEqual(cap + 24);
      // Umschlag läuft: am Cap wird weiter materialisiert (Recycling übernimmt
      // die Tode-Rolle). Vorher: Abweisung aller Spawns ab der Sättigung.
      const total = counts.reduce((a, b) => a + b, 0);
      expect(total).toBeGreaterThan(cap);
      // Und ALLE Humanoid-Typen (defIndex 4-29) materialisieren (Vorher:
      // 24-29 = 0 Spawns).
      const missing: string[] = [];
      for (let d = 4; d < ENEMY_LIST.length; d++) {
        if (counts[d] < 1) missing.push(`${d}:${ENEMY_LIST[d].id}=${counts[d]}`);
      }
      expect(missing, `fehlende Humanoid-Spawns: ${missing.join(", ")}`).toEqual([]);
    },
  );
});

describe("K3 (c) Bestehende Sim-Zahlen bitgleich (RNG-Strom unverändert)", () => {
  it(
    "Spawn-Sequenz der ersten 48 Materialisierungen gepinnt (defs + uids)",
    { timeout: 600_000 },
    () => {
      const { firstDefs, firstUids } = shared();
      // Golden aus dem VORHER-Stand (Baseline-Probe, Seed 90210): der Fix
      // verbraucht kein RNG — pickEnemy-Reihenfolge und uids bleiben gleich.
      // (Erste 48 Spawns liegen in Minute ~1, weit unter jedem Cap-Effekt.)
      expect(firstUids).toEqual(Array.from({ length: 48 }, (_, i) => i + 1));
      expect(firstDefs).toEqual([
        0, 0, 0, 3, 3, 0, 1, 5, 0, 4, 4, 0, 5, 0, 4, 0, 0, 3, 1, 4,
        1, 0, 1, 0, 0, 3, 0, 0, 4, 3, 0, 3, 3, 2, 0, 3, 5, 0, 0, 0,
        0, 0, 4, 3, 0, 1, 0, 0,
      ]);
    },
  );
});
