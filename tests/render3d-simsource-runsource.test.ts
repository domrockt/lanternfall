/**
 * K4 m11-render3d-simsource-runsource: Pins für den Run-Sinn der Bind-Quelle
 * (src/render3d/simSource.ts). Vorher führte die Quelle keinen Kampf
 * (systems-combat nicht importiert, Bosse blieben lebendig), kein ChestSystem
 * und keinen Sieg-Mirror — die drei strukturellen Gates des v2-Guards
 * (bosses-defeated, chests-6, victory-dawn) waren unprüfbar.
 *
 * Gepinnt wird:
 * 1. Combat-/Chest-Importe + enableBindCombat-Export (Verdrahtung vorhanden,
 *    Muster TAINT-Check aus tests/render3d-sim-bind.test.ts).
 * 2. Opt-in-Vertrag: ohne Combat (Default + Bestands-Pins) wird NICHT
 *    gekämpft — bossesDefeatedCount bleibt 0 (Wellen-RNG unberührt).
 * 3. result()-Vertrag: frische Quelle läuft unf beendet; Endboss-Tod →
 *    Dämmerung → Sieg mit resultReason "dawn" (dawnFinished, v1-Form).
 * 4. Chest-Vertrag: je Boss-Tod GENAU EINE Truhe (spawnBossChest), Zähler ==
 *    Events, Event-Shape (bossIndex/at/x/y/reason).
 * 5. Dawn-Zeitpunkt: der Endboss (Index 5) spawnt erst bei FINAL_BOSS_AT
 *    (1800 s) — davor nie (stepBossDirector dawn-Flag wie v1 Run Z. 895).
 */
import { describe, expect, it } from "vitest";
import { createSimBindSource, SimBindSource } from "../src/render3d/simSource";
import { FINAL_BOSS_AT } from "../src/logic/scaling";
import { BOSS_COUNT } from "../src/sim/systems-boss";

const TICKS_PER_MINUTE = 3600;

// @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
const srcFiles = import.meta.glob("../src/render3d/simSource.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

describe("m11-render3d-simsource-runsource: Verdrahtung (Combat/Chest)", () => {
  it("simSource.ts importiert systems-combat UND systems-chest (Run-Sinn verdrahtet)", () => {
    const src = srcFiles["../src/render3d/simSource.ts"];
    expect(src).toContain('from "../sim/systems-combat"');
    expect(src).toContain('from "../sim/systems-chest"');
    // Opt-in-Schalter existiert (Guard-/Probe-Pfad, Bestands-Pins bleiben aus).
    expect(src).toContain("export function enableBindCombat");
    // Director erhält das dawn-Flag (kein hartes false mehr).
    expect(src).not.toMatch(/stepBossDirector\([^)]*,\s*false\s*,/);
  });

  it("Opt-in-Vertrag: Default-Quelle kämpft NICHT (Bestands-Pins bitgleich)", () => {
    const src = createSimBindSource();
    for (let t = 0; t < 3 * TICKS_PER_MINUTE; t++) src.stepTick();
    // Gegner sind da, aber es wird nicht gekämpft (kein Boss-Tod, keine Truhe).
    expect(src.enemyCount()).toBeGreaterThan(0);
    expect(src.bossesDefeatedCount).toBe(0);
    expect(src.chestsDroppedCount).toBe(0);
    expect(src.chestSpawnEvents).toEqual([]);
    expect(src.result()).toEqual({ finished: false, victory: false, resultReason: null });
  });
});

describe("m11-render3d-simsource-runsource: Run-Sinn (combat:true)", () => {
  it(
    "Endboss-Tod → Dämmerung → Sieg mit resultReason 'dawn'; genau eine Truhe",
    { timeout: 120_000 },
    () => {
      const src = createSimBindSource(90210, { combat: true });
      src.debugSpawnBoss(5); // Endboss sofort (deterministisch, kein RNG)
      let finished = false;
      for (let t = 0; t < 6000 && !src.result().finished; t++) src.stepTick();
      finished = src.result().finished;
      expect(finished).toBe(true);
      const result = src.result();
      expect(result.victory).toBe(true);
      expect(result.resultReason).toBe("dawn");
      // Chest-Vertrag: Endboss-Tod → GENAU EINE Truhe an der Todesposition.
      expect(src.bossesDefeatedCount).toBe(1);
      expect(src.chestsDroppedCount).toBe(1);
      expect(src.chestSpawnEvents.length).toBe(1);
      const ev = src.chestSpawnEvents[0];
      expect(ev.bossIndex).toBe(5);
      expect(ev.reason).toBe("free");
      expect(ev.x).toBeGreaterThanOrEqual(48); // CHEST_EDGE_MARGIN_PX
      expect(ev.y).toBeGreaterThanOrEqual(48);
      expect(ev.at).toBeGreaterThan(0);
      // XP-Pfad (Kills → Gems → applyXp → LEVEL_UP-Ring) ist in der Probe
      // belegt (31-Minuten-Lauf, 62 Level-Ups); hier kurzer Dawn-Pfad.
    },
  );

  it("Mirror-Konsistenz nach Compaction: SoA-Slots == kompakte Entities (kein Geist-Render)", { timeout: 120_000 }, () => {
    const src = createSimBindSource(90210, { combat: true });
    for (let t = 0; t < 3 * TICKS_PER_MINUTE; t++) src.stepTick();
    // Im Kampf sind Gegner im selben Tick gestorben, in dem sie gespawnt/
    // bewegt wurden — nach der Compaction müssen die SoA-Slots 0..count-1
    // exakt der kompakten Entity-Liste entsprechen (Reviewer sollte 1:
    // sonst rendern Leichen 1 Tick als Geist an der Todesposition).
    const soa = src.simView.enemies;
    const entities = (src as unknown as {
      entities: Array<{ x: number; y: number }>;
    }).entities;
    expect(entities.length).toBeGreaterThan(0);
    expect(src.enemyCount()).toBe(entities.length);
    for (let i = 0; i < entities.length; i++) {
      expect(soa.flags[i] & 1).not.toBe(0); // ENEMY_FLAGS.alive
      expect(soa.x[i]).toBeCloseTo(entities[i].x, 6);
      expect(soa.y[i]).toBeCloseTo(entities[i].y, 6);
    }
    for (let i = entities.length; i < soa.count; i++) {
      expect(soa.flags[i] & 1).toBe(0); // hinter der kompakten Liste: kein Alive
    }
  });

  it("Dawn-Zeitpunkt: Endboss (Index 5) spawnt erst bei FINAL_BOSS_AT (1800 s)", { timeout: 240_000 }, () => {
    const src = createSimBindSource();
    const entities = (src as unknown as { bossState: (unknown | null)[] }).bossState;
    for (let m = 0; m < 29; m++) {
      for (let t = 0; t < TICKS_PER_MINUTE; t++) src.stepTick();
    }
    // Minute 29 (elapsed 1740 s): Endboss noch NICHT gespawnt …
    expect(entities[5]).toBeNull();
    // … aber die fünf regulären Bosse sind längst da.
    for (let i = 0; i < 5; i++) expect(entities[i]).not.toBeNull();
    for (let t = 0; t < TICKS_PER_MINUTE; t++) src.stepTick();
    expect(src.tick.value).toBeGreaterThanOrEqual((FINAL_BOSS_AT / 60) | 0);
    // Minute 30 (elapsed >= 1800 s): Endboss gespawnt (dawn=false bis zur
    // Dämmerung — ohne Combat stirbt er nicht, Spawn-Zeitpunkt ist der Pin).
    expect(entities[5]).not.toBeNull();
    expect(src.bossSlot(5).alive).toBe(true);
    expect(BOSS_COUNT).toBe(6);
  });
});
