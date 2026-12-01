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
    // spawnAt liest elapsed = tick.value * SIM_TICK_STEP; hier wird die Uhr
    // gestellt (die echte Tick-Kette bei denselben Zeitpunkten belegt die
    // Probe), damit der Pin unter Volllast nicht ins Timeout läuft.
    const defSpeed = ENEMIES[SLIME].speed;
    for (const t of [0, 300, 900]) {
      const src = createSimBindSource(SIM_BIND_SEED, { combat: "player" });
      src.tick.value = t * TICKS_PER_SEC;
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

describe("K3 setPlayerCharacter: Build/Mods-Wechsel ohne Level-Up/Wellen-Reset", () => {
  const sig = (src: ReturnType<typeof createSimBindSource>): string =>
    (src.build?.weapons ?? []).map((w) => `${w.id}:${w.level}`).join(",");

  it("wechselt Startwaffe + Mods, lässt XP/Level und Wellen unberührt", () => {
    const src = createSimBindSource(SIM_BIND_SEED, { combat: "player" });
    expect(src.activeCharacter).toBe("kael");
    expect(sig(src)).toBe("flail:1");
    src.grantXp(4); // Kael: +3 XP (K2), noch Level 1
    const lvl = src.level;
    const xp = src.xp;
    const emitted = src.levelUpsEmitted;
    const tickBefore = src.tick.value;
    const eventsBefore = src.events.count;

    src.setPlayerCharacter("mira");

    expect(src.activeCharacter).toBe("mira");
    expect(sig(src)).toBe("ember:1");
    expect(src.level).toBe(lvl); // kein Level-Reset
    expect(src.xp).toBe(xp); // kein XP-Reset
    expect(src.levelUpsEmitted).toBe(emitted); // kein Level-Up emittiert
    expect(src.events.count).toBe(eventsBefore);
    expect(src.tick.value).toBe(tickBefore); // keine Welle/Zeit weitergeschaltet
  });

  it("Determinismus: gleicher Aufruf = gleiche Build-Signatur", () => {
    const a = createSimBindSource(SIM_BIND_SEED, { combat: "player" });
    a.setPlayerCharacter("mira");
    const b = createSimBindSource(SIM_BIND_SEED, { combat: "player" });
    b.setPlayerCharacter("mira");
    b.setPlayerCharacter("kael");
    b.setPlayerCharacter("mira");
    expect(sig(b)).toBe(sig(a));
    expect(sig(a)).toBe("ember:1");
  });

  it("XP-Mod folgt dem Wechsel: Kael 75 %, Mira 100 % desselben Betrags", () => {
    const src = createSimBindSource(SIM_BIND_SEED, { combat: "player" });
    const k0 = src.xp;
    src.grantXp(4);
    const kaelGain = src.xp - k0;
    src.setPlayerCharacter("mira");
    const m0 = src.xp;
    src.grantXp(4);
    const miraGain = src.xp - m0;
    expect(kaelGain).toBeCloseTo(3, 12);
    expect(miraGain).toBe(4);
    expect(kaelGain / miraGain).toBeCloseTo(0.75, 12);
  });

  it("Bot-Pfad: Wechsel setzt keinen Spieler-Build (Erhalt)", () => {
    const bot = createSimBindSource(SIM_BIND_SEED, { combat: "bot" });
    expect(bot.build).toBeNull();
    bot.setPlayerCharacter("mira");
    expect(bot.activeCharacter).toBe("mira");
    expect(bot.build).toBeNull();
  });
});
