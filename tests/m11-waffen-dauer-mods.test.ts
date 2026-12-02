/**
 * m11-render3d-waffen-dauer-mods — Dauer-Mods (`effectiveDuration`) im Bind-Pfad.
 *
 * Vertrag (Board #34612, Folge der Lane m11-render3d-waffenparitaet-v1):
 * Sanduhr/Hourglass (`durationPct`) wirkt im Bind-Rebuild auf die drei
 * v1-Dauerstellen — frost-Freeze, lantern-Orbit-Standzeit, thorn-Leben.
 * Der frost-SLOW bleibt seit Lane m11-render3d-winter-aura-paritaet (#35506)
 * das v1-Literal 1,4 s (CombatSystem.ts:605) und ist von durationPct unberuehrt.
 * Die Zahlen kommen AUSSCHLIESSLICH aus der SSOT:
 *   - `PASSIVES.hourglass` (perLevel durationPct 10/Stufe),
 *   - `WEAPONS.frost` (Freeze der Stufe),
 *   - `THORN_SPEC` / `THORN_STORM_SPEC` (exportierte v1-Projektil-Spec des Bind-Pfads),
 *   - `EVOLUTION_WEAPONS` (Evo-Tabelle, K3).
 * Keine Magic-Number: der Erwartungswert ist immer `Basis × (1 + durationPct/100)`.
 *
 * Bot-/`combat:false`-Pfade tragen kein Aggregat (`playerAgg = null`) und bleiben
 * deshalb bitgleich auf dem v1-Basiswert (Faktor genau 1,0).
 */
import { describe, expect, it } from "vitest";
import {
  createSimBindSource,
  FROST_SLOW_TIME_S,
  THORN_SPEC,
  THORN_STORM_SPEC,
  type SimBindSource,
} from "../src/render3d/simSource";
import { setGameView } from "../src/config";
import { PASSIVES } from "../src/data/passives";
import { WEAPONS } from "../src/data/weapons";
import { EVOLUTION_WEAPONS } from "../src/data/evolution-weapons";
import { EVOLUTIONS } from "../src/data/evolutions";
import { SIM_TICK_STEP } from "../src/sim/clock";

interface BindWeapon {
  id: string;
  weaponId: string;
  damage: number;
  cooldown: number;
  count: number;
  radius: number;
  duration: number;
  freeze: number;
  slow: number;
  speed: number;
  pierce: number;
  chain: number;
  orbTimeLeft: number;
}

interface BindEnemy {
  hp: number;
  slowTimer: number;
  freezeTimer: number;
}

interface BindProjectile {
  active: boolean;
  visual?: boolean;
  life: number;
}

interface Probe {
  px: number;
  py: number;
  entities: BindEnemy[];
  weapons: BindWeapon[];
  projectiles: BindProjectile[];
  spawnAt(id: string, x: number, y: number): void;
  fireDirectWeapon(w: BindWeapon, behavior: string): number;
  fireLanternOrbs(w: BindWeapon): number;
  fireThornFan(w: BindWeapon): number;
}

const probeOf = (src: SimBindSource): Probe => src as unknown as Probe;

/** Sanduhr-Bonus der SSOT (`durationPct` je Stufe). */
const hourglassPct = (level: number): number =>
  PASSIVES.hourglass.levels[level - 1]?.mods.durationPct ?? 0;
/** Erwarteter Dauer-Faktor ohne Sanduhr / Stufe n. */
const durationFactor = (level = 0): number => 1 + hourglassPct(level) / 100;

/** Bind-Quelle im Spielermodus mit genau einer Waffe (Stufe 8) + Sanduhr. */
function playerSource(weaponId: string, hourglassLevel = 0, level = 8): SimBindSource {
  setGameView(640, 360, 1);
  const src = createSimBindSource(101, { combat: "player" });
  let build = {
    weapons: [{ id: weaponId, level, timer: 0 }],
    passives: hourglassLevel > 0 ? [{ id: "hourglass", level: hourglassLevel }] : [],
  };
  src.chestRewardTarget = { getBuild: () => build, setBuild: (b) => { build = b; } };
  src.stepTick(); // Build-Referenz neu → rebuildPlayerWeapons im Kampf-Schritt
  probeOf(src).entities.length = 0; // Wellen-Gegner raus
  return src;
}

function weaponOf(p: Probe, id: string): BindWeapon {
  const w = p.weapons.find((x) => x.id === id);
  if (!w) throw new Error(`Waffe ${id} fehlt`);
  return w;
}

function frostTimers(hourglassLevel: number): { slow: number; freeze: number } {
  const p = probeOf(playerSource("frost", hourglassLevel));
  const w = weaponOf(p, "frost");
  p.spawnAt("bogzombie", p.px + 20, p.py);
  const e = p.entities[p.entities.length - 1];
  e.hp = 1000;
  p.fireDirectWeapon(w, "frost");
  return { slow: e.slowTimer, freeze: e.freezeTimer };
}

function thornLife(id: string, hourglassLevel: number): number {
  const p = probeOf(playerSource(id, hourglassLevel));
  for (const q of p.projectiles) q.active = false; // Auto-Schuss des Ticks verwerfen
  p.fireThornFan(weaponOf(p, id));
  const shot = p.projectiles.find((q) => q.active && !q.visual);
  if (!shot) throw new Error(`${id}: kein Projektil`);
  return shot.life;
}

describe("K1 frost: Freeze traegt die Sanduhr, der Slow bleibt v1-Literal 1,4 s", () => {
  it("Slow ist in JEDER Sanduhr-Stufe exakt 1,4 s (v1 fireFrost, kein durationPct)", () => {
    // Vertragsaenderung (Lane m11-render3d-winter-aura-paritaet, Board #35506):
    // das Briefing #34741 hatte den Slow skalieren lassen; v1
    // (src/systems/CombatSystem.ts:605) haelt ihn als Literal. Der neue
    // Auftrag stellt die v1-Paritaet wieder her — Freeze bleibt skaliert.
    expect(frostTimers(0).slow).toBe(FROST_SLOW_TIME_S);
    expect(frostTimers(1).slow).toBe(FROST_SLOW_TIME_S);
    expect(frostTimers(5).slow).toBe(FROST_SLOW_TIME_S);
  });

  it("Freeze der Stufe (L8 aus WEAPONS.frost) skaliert mit der Sanduhr", () => {
    const baseFreeze = WEAPONS.frost.levels[7].freeze ?? 0;
    expect(baseFreeze).toBeGreaterThan(0);
    expect(frostTimers(0).freeze).toBeCloseTo(baseFreeze, 10);
    expect(frostTimers(1).freeze).toBeCloseTo(baseFreeze * durationFactor(1), 10);
    expect(frostTimers(5).freeze).toBeCloseTo(baseFreeze * durationFactor(5), 10);
  });
});

describe("K1 thorn: Projektil-Leben traegt die Sanduhr (v1 life: effectiveDuration)", () => {
  it("thorn 1,2 s × Faktor; thorn_storm 1,5 s × Faktor", () => {
    expect(thornLife("thorn", 0)).toBeCloseTo(THORN_SPEC.life, 10);
    expect(thornLife("thorn", 1)).toBeCloseTo(THORN_SPEC.life * durationFactor(1), 10);
    expect(thornLife("thorn", 5)).toBeCloseTo(THORN_SPEC.life * durationFactor(5), 10);
    expect(thornLife("thorn_storm", 0)).toBeCloseTo(THORN_STORM_SPEC.life, 10);
    expect(thornLife("thorn_storm", 1)).toBeCloseTo(THORN_STORM_SPEC.life * durationFactor(1), 10);
    expect(thornLife("thorn_storm", 5)).toBeCloseTo(
      THORN_STORM_SPEC.life * durationFactor(5),
      10,
    );
  });
});

describe("K1 Bot/aus bitgleich: ohne Aggregat bleibt Faktor 1,0", () => {
  it("Bot-frost slowTimer = 1,4 s exakt, Bot-thorn life = 1,2 s exakt", () => {
    const bot = createSimBindSource(101, { combat: "bot" });
    const p = probeOf(bot);
    const frost = weaponOf(p, "eternal_winter"); // Bot baut die 6 Evos
    p.spawnAt("bogzombie", p.px + 20, p.py);
    const e = p.entities[p.entities.length - 1];
    e.hp = 1000;
    p.fireDirectWeapon(frost, "frost");
    expect(e.slowTimer).toBe(FROST_SLOW_TIME_S);
    // Faktor 1,0 heisst: exakt der SSOT-Wert der Basiswaffe, nicht "was die Waffe sagt".
    expect(e.freezeTimer).toBe(WEAPONS.frost.levels[7].freeze);

    for (const q of p.projectiles) q.active = false;
    p.fireThornFan(weaponOf(p, "thorn_storm"));
    const shot = p.projectiles.find((q) => q.active && !q.visual);
    expect(shot?.life).toBe(THORN_STORM_SPEC.life);
  });
});

function lanternOrbTime(hourglassLevel: number): number {
  const p = probeOf(playerSource("lantern", hourglassLevel));
  const w = weaponOf(p, "lantern");
  p.fireLanternOrbs(w);
  return w.orbTimeLeft;
}

describe("K2 lantern: Orbit-Standzeit traegt die Sanduhr (v1 fireLantern)", () => {
  it("duration der Stufe (L8 aus WEAPONS.lantern) × Faktor", () => {
    const base = WEAPONS.lantern.levels[7].duration ?? 0;
    expect(base).toBeGreaterThan(0);
    expect(lanternOrbTime(0)).toBeCloseTo(base, 10);
    expect(lanternOrbTime(1)).toBeCloseTo(base * durationFactor(1), 10);
    expect(lanternOrbTime(5)).toBeCloseTo(base * durationFactor(5), 10);
  });

  it("Rebuild-Vertrag der Vorlane: laufende Lichter ueberleben den Rebuild", () => {
    const src = playerSource("lantern", 0);
    const p = probeOf(src);
    const w = weaponOf(p, "lantern");
    p.fireLanternOrbs(w);
    const full = w.orbTimeLeft;
    // 1 s Orbit verbrauchen (v1 updateOrbs zaehlt orbTimeLeft herunter).
    (src as unknown as { stepLanternOrbits(dt: number): void }).stepLanternOrbits(1);
    const remaining = w.orbTimeLeft;
    expect(full - remaining).toBeCloseTo(1, 10);

    // Neuer Build (Sanduhr L5) → naechster Tick rebaut die Waffenliste.
    src.chestRewardTarget?.setBuild({
      weapons: [{ id: "lantern", level: 8, timer: 0 }],
      passives: [{ id: "hourglass", level: 5 }],
    });
    src.stepTick();
    const rebuilt = weaponOf(probeOf(src), "lantern");
    // Kein Neustart auf 0 (Licht erlischt) und kein Reset auf die volle Zeit:
    // die Rest-Standzeit laeuft weiter, nur um den Tick gealtert.
    expect(rebuilt.orbTimeLeft).toBeGreaterThan(0);
    expect(rebuilt.orbTimeLeft).toBeCloseTo(remaining - SIM_TICK_STEP, 10);
    expect(rebuilt.orbTimeLeft).toBeLessThan(lanternOrbTime(5));
  });
});

describe("K3 Evo-Level-Kurve: Bind-Rebuild liest EVOLUTION_WEAPONS statt Basis-Level", () => {
  /** Evo-Tabelle = v1-SSOT; der Test pinnnt ihre Live-Werte, keine Kopie. */
  const evoLevel = (id: "thorn_storm" | "soul_beacon" | "wrath_pendulum", level: number) => {
    const l = EVOLUTION_WEAPONS[id]?.levels[level - 1];
    if (!l) throw new Error(`EVOLUTION_WEAPONS.${id} Stufe ${level} fehlt in der SSOT`);
    return l;
  };

  it("thorn_storm: damage + count je Stufe 1-8 = v1-Tabelle", () => {
    for (let level = 1; level <= 8; level++) {
      const l = evoLevel("thorn_storm", level);
      const w = weaponOf(probeOf(playerSource("thorn_storm", 0, level)), "thorn_storm");
      expect(w.damage, `Stufe ${level} damage`).toBe(l.damage);
      expect(w.count, `Stufe ${level} count`).toBe(l.count);
      if (l.radius !== undefined) {
        expect(w.radius, `Stufe ${level} radius`).toBeCloseTo(l.radius, 10);
      }
    }
  });

  it("SSOT (Luecke geschlossen): thorn_storm-Zeilen fuehren radius", () => {
    // Vertragsaenderung Lane m11-render3d-thorn-storm-radius-ssot (K2): die
    // fruehere SSOT-Luecke ist geschlossen — der Trefferradius steht jetzt in
    // der Evo-Tabelle (5 px je Stufe) und wird ueber w.radius gelesen;
    // THORN_STORM_SPEC traegt nur noch Flugdaten (homing/life).
    // Alter Vertrag: "expect(...radius).toBeUndefined()" + Spec-Radius > 0
    // (docs/lanes/m11-render3d-waffen-dauer-mods.md, Offener Punkt 2).
    for (let level = 1; level <= 8; level++) {
      expect(evoLevel("thorn_storm", level).radius, `Stufe ${level}`).toBe(5);
    }
  });

  it("thorn_storm L8 ist NICHT die Basis-thorn-Kurve (L8 52/18/4 statt 28/7/4)", () => {
    const base = WEAPONS.thorn.levels[7];
    const l = evoLevel("thorn_storm", 8);
    const w = weaponOf(probeOf(playerSource("thorn_storm")), "thorn_storm");
    expect(l.damage).not.toBe(base.damage);
    expect(w.damage).toBe(l.damage);
    expect(w.weaponId).toBe("thorn");
  });

  it("soul_beacon + wrath_pendulum L8 folgen ihrer Evo-Zeile", () => {
    const soul = evoLevel("soul_beacon", 8);
    const ws = weaponOf(probeOf(playerSource("soul_beacon")), "soul_beacon");
    expect(ws.damage).toBe(soul.damage);
    expect(ws.count).toBe(soul.count);
    expect(ws.radius).toBeCloseTo(soul.radius ?? 0, 10);
    expect(ws.duration).toBeCloseTo(soul.duration ?? 0, 10);

    const wrath = evoLevel("wrath_pendulum", 8);
    const ww = weaponOf(probeOf(playerSource("wrath_pendulum")), "wrath_pendulum");
    expect(ww.damage).toBe(wrath.damage);
    expect(ww.radius).toBeCloseTo(wrath.radius ?? 0, 10);
    expect(ww.weaponId).toBe("flail");
  });
});

describe("K3 alle 6 Evolutionen im Bind-Rebuild (kein Rueckfall auf die Basiswaffe)", () => {
  const EVO_IDS = [
    "phoenix",
    "wrath_pendulum",
    "eternal_winter",
    "thorn_storm",
    "thunder_seal",
    "soul_beacon",
  ] as const;

  it("je Evo: damage/count/radius/duration/status/chain = EVOLUTION_WEAPONS-L8, weaponId = Basis", () => {
    for (const id of EVO_IDS) {
      const l = EVOLUTION_WEAPONS[id]?.levels[7];
      if (!l) throw new Error(`EVOLUTION_WEAPONS.${id} L8 fehlt in der SSOT`);
      const base = EVOLUTIONS.find((e) => e.id === id);
      expect(base, `EVOLUTIONS.${id}`).toBeDefined();
      const w = weaponOf(probeOf(playerSource(id)), id);

      expect(w.damage, `${id} damage`).toBe(l.damage);
      expect(w.count, `${id} count`).toBe(l.count);
      expect(w.weaponId, `${id} weaponId`).toBe(base!.baseWeapon);
      if (l.radius !== undefined) expect(w.radius, `${id} radius`).toBeCloseTo(l.radius, 10);
      if (l.duration !== undefined) expect(w.duration, `${id} duration`).toBeCloseTo(l.duration, 10);
      if (l.speed !== undefined) expect(w.speed, `${id} speed`).toBe(l.speed);
      if (l.pierce !== undefined) expect(w.pierce, `${id} pierce`).toBe(l.pierce);
      if (l.chain !== undefined) expect(w.chain, `${id} chain`).toBe(l.chain);
      // slow/freeze sind Dauern/Faktoren und laufen im Bind durch effectiveDuration
      // (ohne Sanduhr = Faktor 1,0 → exakt der SSOT-Wert).
      if (l.slow !== undefined) expect(w.slow, `${id} slow`).toBeCloseTo(l.slow, 10);
      if (l.freeze !== undefined) expect(w.freeze, `${id} freeze`).toBeCloseTo(l.freeze, 10);
    }
  });
});
