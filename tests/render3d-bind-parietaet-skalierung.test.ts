/**
 * Lane m11-render3d-bind-parietaet-skalierung — Paritäts-Pins zum v1-/Run-SSOT.
 *
 * K1: Gegner-Tempo im Spielermodus = `def.speed * enemySpeedScale(elapsed)`
 *     (src/systems/Spawner.ts:459, src/logic/scaling.ts:34) — bei
 *     t = 0/300/900 s Sim-Zeit auf 0,1 % genau; Bot/ohne Kampf unverändert.
 * K2: `grantXp` gewichtet mit dem xpPct-Mod des aktiven Charakters
 *     (Muster src/scenes/Run.ts:1646) — Kael = 75 % von Mira.
 * K3: `setPlayerCharacter` baut Start-Build + Mods neu, ohne LEVEL_UP-Ereignis
 *     und ohne Wellen-Resets; gleicher Aufruf = gleiche Build-Signatur.
 */
import { describe, expect, it } from "vitest";
import {
  createSimBindSource,
  playerStartBuild,
  SIM_BIND_SEED,
} from "../src/render3d/simSource";
import { ENEMIES } from "../src/data/enemies";
import { CHARACTERS } from "../src/data/characters";
import { enemySpeedScale } from "../src/logic/scaling";
import { xpToNext } from "../src/sim/systems-waves";
import { SIM_EVENT } from "../src/sim/events";

const TICKS_PER_SEC = 60;
const SLIME = "slime";

describe("K1 Gegner-Tempo: Spawner-SSOT im Spielermodus", () => {
  it("Spawn-Geschwindigkeit trifft def.speed * enemySpeedScale bei 0/300/900 s auf 0,1 %", () => {
    const src = createSimBindSource(SIM_BIND_SEED, { combat: "player" });
    const defSpeed = ENEMIES[SLIME].speed;
    for (const t of [0, 300, 900]) {
      while (src.tick.value < t * TICKS_PER_SEC) src.stepTick();
      const actual = src.debugSpawnSpeed(SLIME);
      const expected = defSpeed * enemySpeedScale(t);
      expect(actual).toBeGreaterThan(0);
      // 0,1 % Toleranz (vorab fixiert, Lane-Doku K0)
      expect(Math.abs(actual - expected)).toBeLessThanOrEqual(expected * 0.001);
    }
  });

  it("Bot-Pfad bleibt bei def.speed (kein Scale) — Erhalt", () => {
    const src = createSimBindSource(SIM_BIND_SEED, { combat: "bot" });
    src.tick.value = 900 * TICKS_PER_SEC; // Uhr stellen reicht: spawnAt liest tick.value
    expect(src.debugSpawnSpeed(SLIME)).toBe(ENEMIES[SLIME].speed);
  });

  it("Elite-Pakete desselben Pfads skalieren mit (kein Sonderweg)", () => {
    const src = createSimBindSource(SIM_BIND_SEED, { combat: "player" });
    src.tick.value = 300 * TICKS_PER_SEC;
    const actual = src.debugSpawnSpeed(SLIME, true);
    expect(Math.abs(actual - ENEMIES[SLIME].speed * enemySpeedScale(300))).toBeLessThanOrEqual(
      ENEMIES[SLIME].speed * enemySpeedScale(300) * 0.001,
    );
  });
});

describe("K2 XP-Modifikator: grantXp gewichtet mit xpPct (Run.ts:1646)", () => {
  const GEM = 4; // < xpToNext(1) = 8 → kein Level-Up, reiner XP-Gewinn

  it("Kael (xpPct −25) bekommt 75 % des Betrags, xpPct 0 bleibt unverändert", () => {
    expect(CHARACTERS.kael.mods.xpPct).toBe(-25);
    const kael = createSimBindSource(SIM_BIND_SEED, { combat: "player" });
    const k0 = kael.xp;
    kael.grantXp(GEM);
    const kaelGain = kael.xp - k0;
    expect(kaelGain).toBeCloseTo(GEM * 0.75, 12);

    // Mira hat xpPct 0 → Rohbetrag (Kampf-aus-Quelle als mod-freie Referenz;
    // der echte Wechsel folgt in K3 über setPlayerCharacter).
    const free = createSimBindSource(SIM_BIND_SEED, {});
    const f0 = free.xp;
    free.grantXp(GEM);
    const miraGain = free.xp - f0;
    expect(miraGain).toBe(GEM);
    expect(kaelGain / miraGain).toBeCloseTo(0.75, 12);
  });

  it("Level-2-Zeitpunkt folgt der Formel: 11 Gems (Kael) statt 8 (xpPct 0)", () => {
    const need = (src: ReturnType<typeof createSimBindSource>): number => {
      let n = 0;
      while (src.level < 2 && n < 100) {
        src.grantXp(1);
        n++;
      }
      return n;
    };
    expect(need(createSimBindSource(SIM_BIND_SEED, {}))).toBe(xpToNext(1)); // 8 × 1 XP
    expect(need(createSimBindSource(SIM_BIND_SEED, { combat: "player" }))).toBe(
      Math.ceil(xpToNext(1) / 0.75), // 11 × 0,75 XP
    );
  });

  it("Bot-Pfad ohne Charakter-Mod bleibt bitgleich (Rohbetrag)", () => {
    const bot = createSimBindSource(SIM_BIND_SEED, { combat: "bot" });
    const b0 = bot.xp;
    bot.grantXp(GEM);
    expect(bot.xp - b0).toBe(GEM);
  });
});
