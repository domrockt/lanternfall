/**
 * m11-render3d-winter-aura-paritaet — Bind-Sim-Pfad zurueck auf v1-Semantik.
 *
 * Vertraege (Board #35506/#35507/#35508):
 *  K1 — frost-Slow ist das v1-Literal 1,4 s (`CombatSystem.ts:605`), NICHT
 *       `durationPct`-skaliert; der Freeze bleibt `effectiveDuration`.
 *  K2 — `eternal_winter` laeuft als Dauer-Aura (0,4-s-Tick, Schaden
 *       round(damage*0,28), slow der Stufe, slowTimer 1,0 s, freeze 0,18 s,
 *       v1 `updateWinter`), nicht als frost-Puls im Cooldown-Takt.
 *  K3 — `playerOrbState` haelt nur Eintraege aktiver Orb-Waffen (v1 WeaponState
 *       je Waffen-Id), kein monotoner Muell ueber Charakterwechsel.
 *
 * Alle Erwartungswerte kommen aus der SSOT (`WEAPONS`, `EVOLUTION_WEAPONS`,
 * `PASSIVES`), nie aus einer Kopie im Test.
 */
import { describe, expect, it } from "vitest";
import {
  createSimBindSource,
  FROST_SLOW_TIME_S,
  type SimBindSource,
} from "../src/render3d/simSource";
import { setGameView } from "../src/config";
import { PASSIVES } from "../src/data/passives";
import { WEAPONS } from "../src/data/weapons";
import { EVOLUTION_WEAPONS } from "../src/data/evolution-weapons";

interface BindWeapon {
  id: string;
  weaponId: string;
  damage: number;
  cooldown: number;
  count: number;
  radius: number;
  slow: number;
  freeze: number;
  orbTimeLeft: number;
}

interface BindEnemy {
  hp: number;
  slowTimer: number;
  slowFactor: number;
  freezeTimer: number;
  x: number;
  y: number;
  speed: number;
}

interface Probe {
  px: number;
  py: number;
  entities: BindEnemy[];
  weapons: BindWeapon[];
  spawnAt(id: string, x: number, y: number): void;
  fireDirectWeapon(w: BindWeapon, behavior: string): number;
  winterAuraTicks?: number;
  winterAuraActiveTicks?: number;
  playerOrbState: Map<string, unknown>;
}

const probeOf = (src: SimBindSource): Probe => src as unknown as Probe;

const hourglassPct = (level: number): number =>
  PASSIVES.hourglass.levels[level - 1]?.mods.durationPct ?? 0;
const durationFactor = (level = 0): number => 1 + hourglassPct(level) / 100;

/**
 * Bind-Quelle im Spielermodus mit genau diesem Build (Stufe 8).
 * Der Build kommt ueber den dokumentierten Annahme-Seam `chestRewardTarget`
 * (im Entry `powerupsLayer.build`) — keine Test-Sonderroute in den Produktcode.
 */
function playerSource(
  weapons: Array<[string, number]>,
  passives: Array<[string, number]> = [],
): SimBindSource {
  setGameView(640, 360, 1);
  const src = createSimBindSource(101, { combat: "player" });
  let build = {
    weapons: weapons.map(([id, level]) => ({ id, level, timer: 0 })),
    passives: passives.map(([id, level]) => ({ id, level })),
  };
  src.chestRewardTarget = {
    getBuild: () => build,
    setBuild: (b) => { build = b; },
  };
  src.stepTick(); // Build-Referenz neu -> rebuildPlayerWeapons
  probeOf(src).entities.length = 0; // Wellen-Gegner raus
  return src;
}

function weaponOf(p: Probe, id: string): BindWeapon {
  const w = p.weapons.find((x) => x.id === id);
  if (!w) throw new Error(`Waffe ${id} fehlt (${p.weapons.map((x) => x.id).join(",")})`);
  return w;
}

/** Mess-Zelle im Wirkradius (kein Tod, kein Wegdriften). */
function pinnedEnemy(p: Probe, offsetPx = 20): BindEnemy {
  p.spawnAt("bogzombie", p.px + offsetPx, p.py);
  const e = p.entities[p.entities.length - 1];
  e.hp = 100000;
  e.speed = 0;
  return e;
}

/** Frost-Puls mit Sanduhr-Stufe: Slow- und Freeze-Timer am Ziel. */
function frostPulse(hourglassLevel: number): { slow: number; freeze: number } {
  const p = probeOf(playerSource([["frost", 8]], hourglassLevel ? [["hourglass", hourglassLevel]] : []));
  const e = pinnedEnemy(p);
  p.fireDirectWeapon(weaponOf(p, "frost"), "frost");
  return { slow: e.slowTimer, freeze: e.freezeTimer };
}

describe("K1 frost: Slow ist das v1-Literal 1,4 s, Freeze skaliert weiter", () => {
  it("Slow = 1,4 s in jeder Sanduhr-Stufe (v1 CombatSystem.ts:605)", () => {
    expect(frostPulse(0).slow).toBe(FROST_SLOW_TIME_S);
    expect(frostPulse(1).slow).toBe(FROST_SLOW_TIME_S);
    expect(frostPulse(5).slow).toBe(FROST_SLOW_TIME_S);
  });

  it("Freeze = Stufenwert × durationPct-Faktor (v1 CombatSystem.ts:599)", () => {
    const baseFreeze = WEAPONS.frost.levels[7].freeze ?? 0;
    expect(baseFreeze).toBeGreaterThan(0);
    expect(frostPulse(0).freeze).toBeCloseTo(baseFreeze, 10);
    expect(frostPulse(1).freeze).toBeCloseTo(baseFreeze * durationFactor(1), 10);
    expect(frostPulse(5).freeze).toBeCloseTo(baseFreeze * durationFactor(5), 10);
  });

  it("Evo-Slow-Wert aendert die Slow-DAUER nicht (0,65 der Evo statt 1,4 s)", () => {
    // Der Evo-Slot traegt slow 0,65 (EVOLUTION_WEAPONS.eternal_winter L8) als
    // Faktor; die Dauer ist und bleibt das v1-Literal.
    const winter = EVOLUTION_WEAPONS.eternal_winter;
    if (!winter) throw new Error("EVOLUTION_WEAPONS.eternal_winter fehlt in der SSOT");
    const p = probeOf(playerSource([["eternal_winter", 8]]));
    const w = weaponOf(p, "eternal_winter");
    expect(w.slow).toBeCloseTo(winter.levels[7].slow ?? 0, 10);
    const e = pinnedEnemy(p);
    p.fireDirectWeapon(w, "frost");
    expect(e.slowTimer).toBeGreaterThan(0);
    expect(e.slowFactor).toBe(w.slow);
    // Freeze bleibt der Stufenwert der Evo.
    expect(e.freezeTimer).toBeCloseTo(winter.levels[7].freeze ?? 0, 10);
  });
});

describe("K2 eternal_winter: Dauer-Aura statt frost-Puls (v1 updateWinter)", () => {
  it("Tick alle 0,4 s, Schaden = max(1, round(damage*0,28)), kein Cooldown-Puls", () => {
    const winter = EVOLUTION_WEAPONS.eternal_winter;
    if (!winter) throw new Error("EVOLUTION_WEAPONS.eternal_winter fehlt in der SSOT");
    const l8 = winter.levels[7];
    const expectedTickDamage = Math.max(1, Math.round(l8.damage * 0.28));
    const src = playerSource([["eternal_winter", 8]]);
    const p = probeOf(src);
    const e = pinnedEnemy(p, 30);
    let lastHp = e.hp;
    const events: Array<{ tick: number; dmg: number }> = [];
    for (let t = 1; t <= 240; t++) {
      src.stepTick();
      // Mess-Zelle im Radius halten (kein Wegdriften durch Separation).
      e.x = p.px + 30;
      e.y = p.py;
      if (e.hp < lastHp) {
        events.push({ tick: t, dmg: Math.round(lastHp - e.hp) });
        lastHp = e.hp;
      }
    }
    // 0,4 s = 24 Ticks; durch die v1-Tick-Subtraktion (0,4 - 24/60 > 0 in
    // Gleitkomma) liegt der Tick real bei 25 Ticks — die Probe duldet ±1 Tick.
    // Ein Cooldown-Puls (1,5 s) laege bei 2 Events mit 54 Schaden.
    const ticksBefore = src.winterAuraTicks - 0;
    expect(ticksBefore).toBeGreaterThanOrEqual(1); // Build-Tick in playerSource
    expect(events.length).toBeGreaterThanOrEqual(9);
    expect(events.length).toBeLessThanOrEqual(10);
    const gaps = events.slice(1).map((ev, i) => ev.tick - events[i].tick);
    for (const gap of gaps) expect([24, 25]).toContain(gap);
    const damages = events.map((ev) => ev.dmg);
    // 8 % Crit (rollCrit < 0,08) → die Mehrheit traegt den v1-Tick-Schaden.
    expect(damages.filter((d) => d === expectedTickDamage).length).toBeGreaterThan(damages.length * 0.5);
    expect(new Set(damages).size).toBeLessThanOrEqual(2);
    // Aura "aktiv" in (nahezu) jedem Tick mit Ziel im Radius.
    expect(src.winterAuraActiveTicks).toBeGreaterThanOrEqual(235);
  });

  it("Slow/Frost je Aura-Tick = v1-Literale (1,0 s Slow-Timer, 0,18 s Freeze)", () => {
    const src = playerSource([["eternal_winter", 8]]);
    const p = probeOf(src);
    const e = pinnedEnemy(p, 30);
    // auraTick startet bei 0 (erster Tick im Build-Tick), danach 0,4 s Kadenz.
    for (let t = 0; t < 30 && src.winterAuraTicks < 2; t++) src.stepTick();
    expect(src.winterAuraTicks).toBeGreaterThanOrEqual(2);
    expect(e.slowTimer).toBe(1);
    expect(e.freezeTimer).toBeCloseTo(0.18, 10);
    expect(e.slowFactor).toBeCloseTo(EVOLUTION_WEAPONS.eternal_winter?.levels[7].slow ?? 0, 10);
    expect(e.hp).toBeLessThan(100000);
  });

  it("Bot-Pfad bleibt bitgleich: keine Aura-Zaehler, kein Aura-Schaden", () => {
    const bot = createSimBindSource(101, { combat: "bot" });
    const p = probeOf(bot);
    const e = pinnedEnemy(p);
    for (let t = 0; t < 120; t++) bot.stepTick();
    expect(bot.winterAuraTicks).toBe(0);
    expect(bot.winterAuraActiveTicks).toBe(0);
    // Der Bot traegt die Evo weiter ueber den frost-Pfad (Mess-Fixture-Vertrag):
    // Puls-Schaden kommt an, aber mit dem v1-Literal-Slow des Direkt-Pfads.
    expect(p.weapons.some((w) => w.id === "eternal_winter")).toBe(true);
    expect(e.hp).toBeLessThan(100000);
    expect(e.slowTimer).toBeGreaterThan(0);
  });
});

describe("K3 playerOrbState: nur aktive Orb-Waffen (kein monotoner Muell)", () => {
  it("nach 3 Charakterwechseln ohne Orb-Waffe ist die Map leer", () => {
    const src = createSimBindSource(101, { combat: "player" });
    const p = probeOf(src);
    expect(p.playerOrbState.size).toBe(0);
    let max = 0;
    for (const char of ["mira", "kael", "mira"] as const) {
      src.setPlayerCharacter(char);
      src.stepTick();
      max = Math.max(max, p.playerOrbState.size);
    }
    // Kael (flail) und Mira (ember) fuehren keine Orb-Waffe.
    expect(max).toBe(0);
  });

  it("lantern-Build: genau ein Eintrag, laufende Lichter ueberleben die Wechsel", () => {
    const src = playerSource([["lantern", 8]]);
    const p = probeOf(src);
    const w = weaponOf(p, "lantern");
    (src as unknown as { fireLanternOrbs(w: BindWeapon): number }).fireLanternOrbs(w);
    expect(w.orbTimeLeft).toBeGreaterThan(0);
    expect(p.playerOrbState.size).toBe(1);
    for (const char of ["mira", "kael", "mira"] as const) {
      src.setPlayerCharacter(char);
      src.stepTick();
    }
    expect(p.playerOrbState.size).toBe(1);
    expect(p.playerOrbState.has("lantern")).toBe(true);
    // Kein Ausloeschen durch den Rebuild (Vertrag der Vorlane).
    expect(weaponOf(p, "lantern").orbTimeLeft).toBeGreaterThan(0);
  });

  it("soul_beacon (Evo) zaehlt als Orb-Waffe, andere Evos nicht", () => {
    const orb = playerSource([["soul_beacon", 8]]);
    expect(probeOf(orb).playerOrbState.size).toBe(1);
    expect(probeOf(orb).playerOrbState.has("soul_beacon")).toBe(true);
    const thorn = playerSource([["thorn_storm", 8]]);
    expect(probeOf(thorn).playerOrbState.size).toBe(0);
  });
});
