import { describe, expect, it } from "vitest";
import {
  bossAttackDamage,
  computeMaxHp,
  enforceMinSpawnDistance,
  enemyContactDamage,
  fullGameBossHp,
  fullGameEnemyCap,
  fullGameSpawnRateMultiplier,
  fullGameXpToNext,
  MIN_SPAWN_DISTANCE_M,
  startMaxHp,
} from "../src/logic/game-rules";
import { BOSSES } from "../src/data/bosses";
import {
  EARLY_GAME_MIX,
  earlyGameMixForMinute,
  waveForMinute,
} from "../src/data/waves";

describe("v3 M2 Spielregeln", () => {
  it("Max-HP: Mira 90, Kael 130*1.2+90=246 (SSOT-Formel)", () => {
    expect(startMaxHp("mira")).toBe(90);
    expect(startMaxHp("kael")).toBe(246);
    expect(computeMaxHp({ hp: 100 }, { maxHpPct: 20, maxHpFlat: 0 })).toBe(120);
    expect(computeMaxHp({ hp: 100 }, { maxHpPct: 0, maxHpFlat: 20 })).toBe(120);
    // NaN-Schutz
    expect(computeMaxHp({ hp: 100 }, { maxHpPct: Number.NaN, maxHpFlat: 0 })).toBe(100);
  });

  it("Mindestabstand: zu nahe Punkte werden radial auf den Ring geschoben", () => {
    const inside = enforceMinSpawnDistance(0, 0, 2, 4, MIN_SPAWN_DISTANCE_M);
    expect(inside.adjusted).toBe(true);
    expect(Math.hypot(inside.x, inside.y)).toBeCloseTo(MIN_SPAWN_DISTANCE_M, 10);
    // Genau auf dem Mindestabstand bleibt unveraendert.
    expect(enforceMinSpawnDistance(0, 0, 3, 4, MIN_SPAWN_DISTANCE_M).adjusted).toBe(false);
    const outside = enforceMinSpawnDistance(0, 0, 6, 8, MIN_SPAWN_DISTANCE_M);
    expect(outside).toEqual({ x: 6, y: 8, adjusted: false });
    const same = enforceMinSpawnDistance(10, 10, 10, 10, 5);
    expect(same.adjusted).toBe(true);
    expect(same.x).toBe(15);
    expect(same.y).toBe(10);
  });

  it("Kontakt-/Boss-Schaden skalieren und runden", () => {
    expect(enemyContactDamage(10, 0)).toBe(10);
    expect(enemyContactDamage(10, 900)).toBeGreaterThan(10);
    expect(bossAttackDamage(10, 1.15)).toBe(12);
    expect(bossAttackDamage(10, 0)).toBe(4); // Mindestschaden 4
  });

  it("erste 2 Minuten: vor allem Skelette, einzelne Fledermäuse; danach WAVES", () => {
    expect(EARLY_GAME_MIX.skeleton).toBeGreaterThan(EARLY_GAME_MIX.bat ?? 0);
    expect(earlyGameMixForMinute(0)).toEqual(EARLY_GAME_MIX);
    expect(earlyGameMixForMinute(1)).toEqual(EARLY_GAME_MIX);
    expect(earlyGameMixForMinute(2)).toEqual(waveForMinute(2).mix);
    expect(earlyGameMixForMinute(5)).toEqual(waveForMinute(5).mix);
  });

  it("M2-Tempo: Spawnrate steigt stufenlos, Cap bis 300, XP-Kurve steiler", () => {
    expect(fullGameSpawnRateMultiplier(0)).toBe(1.4);
    expect(fullGameSpawnRateMultiplier(30)).toBe(1.4);
    expect(fullGameSpawnRateMultiplier(60)).toBe(2.4);
    expect(fullGameSpawnRateMultiplier(180)).toBe(4.4);
    expect(fullGameSpawnRateMultiplier(300)).toBe(5.2);
    expect(fullGameSpawnRateMultiplier(900)).toBe(6.8);
    expect(fullGameSpawnRateMultiplier(1500)).toBe(9.2);
    expect(fullGameSpawnRateMultiplier(1800)).toBe(10.2);
    let prev = 0;
    for (let t = 0; t <= 1800; t += 30) {
      const v = fullGameSpawnRateMultiplier(t);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(fullGameEnemyCap(0)).toBe(30);
    expect(fullGameEnemyCap(180)).toBe(80);
    expect(fullGameEnemyCap(300)).toBe(180);
    expect(fullGameEnemyCap(900)).toBe(250);
    expect(fullGameEnemyCap(1500)).toBe(300);
    expect(fullGameEnemyCap(1800)).toBe(300);
    expect(fullGameXpToNext(1)).toBe(10);
    expect(fullGameXpToNext(2)).toBeGreaterThan(fullGameXpToNext(1));
    expect(fullGameXpToNext(10)).toBeGreaterThan(300);
    expect(fullGameBossHp(0)).toBeGreaterThan(BOSSES[0].hp);
    expect(fullGameBossHp(5)).toBe(BOSSES[5].hp);
  });
});
