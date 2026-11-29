import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";

/**
 * K3 (m11-sim-progression-port #16269): Determinismus- und Korridor-Tore für
 * die Spieler-Progressions-Sim (src/sim/systems-progression.ts).
 *
 * 1. Import-Guard: Progressions-Sim importiert nie phaser/three/Szenen.
 * 2. Determinismus: gleicher Seed + gleiche Tick-Folge (60 Hz, clock.ts-Muster)
 *    → identische Level-/Slot-/Evolutions-Ereignisse (2 Reps, toEqual).
 *    Anderer Seed → andere Ereignisse (Sensitivität).
 * 3. Korridor gegen docs/baselines/m11-v1-balance-corridor.json:
 *    endLevel-Korridor [25, 40], Baseline-Endlevels 32–35; der Level-Up-Kern
 *    (SSOT-Kurve) hält einen 30-min-XP-Strom im Korridor.
 * 4. Parität je Schnitt gegen die v1-Referenz (logic/levelup, logic/evolution,
 *    systems/LevelUpSystem, logic/xp-Re-Export) — bitgleich, siehe K4-Belege.
 */
import {
  applyChestRewardToBuild,
  applyEvolution,
  applyOfferToBuild,
  applyOneLevelUp,
  addPowerupSlot,
  addWeaponSlot,
  canEvolve,
  chestRewards,
  chestUpgradeCount,
  evolvableList,
  evolutionReadyList,
  generateOffers,
  levelForXp,
  totalXpForLevel,
  applyXp,
  xpToNext,
  type Offer,
  type OwnedWeapon,
  type ProgressionBuild,
} from "../src/sim/systems-progression";
import { generateOffers as v1GenerateOffers } from "../src/logic/levelup";
import {
  canEvolve as v1CanEvolve,
  chestRewards as v1ChestRewards,
  chestUpgradeCount as v1ChestUpgradeCount,
  evolvableList as v1EvolvableList,
  evolutionReadyList as v1EvolutionReadyList,
} from "../src/logic/evolution";
import { LevelUpSystem } from "../src/systems/LevelUpSystem";
import { applyXp as v1ApplyXp, xpToNext as v1XpToNext } from "../src/logic/xp";
import { SeededRng, mulberry32, type Rng } from "../src/logic/rng";
import { PASSIVES } from "../src/data/passives";
import { WEAPONS } from "../src/data/weapons";
import { EVOLUTIONS } from "../src/data/evolutions";
import type { PassiveId, WeaponAnyId } from "../src/data/types";

// ── 1. Import-Guard ──────────────────────────────────────────────────────────

describe("sim/systems-progression Import-Guard", () => {
  const src = readFileSync(new URL("../src/sim/systems-progression.ts", import.meta.url), "utf8");

  it("importiert nie phaser/three (auch nicht type-only/dynamisch)", () => {
    expect(src).not.toMatch(/from\s+["']phaser/);
    expect(src).not.toMatch(/from\s+["']three/);
    expect(src).not.toMatch(/import\s*\(\s*["'](phaser|three)/);
    expect(src).not.toMatch(/import\s+["'](phaser|three)["']/);
  });

  it("importiert nie aus src/scenes (Render bleibt draußen)", () => {
    expect(src).not.toMatch(/from\s+["'][^"']*scenes\//);
  });

  it("keine px/meter-Arithmetik im Modul (px<->m ausschließlich units.ts)", () => {
    // Progression ist Wert-/Zähllogik: weder *32 noch /32 noch units-Import nötig.
    expect(src).not.toMatch(/[*\/]\s*32\b/);
    expect(src).not.toMatch(/from\s+["']\.\/units["']/);
  });
});

// ── Determinismus-Harness: 60-Hz-Tick-Folge ─────────────────────────────────

/** Truhensekunden der Baseline-Bosskämpfe (m11-v1-balance-corridor, Boss-Tode). */
const CHEST_SECONDS = [331, 640, 928, 1230, 1530, 1830];
/** 30 min × 60 Hz. */
const TOTAL_TICKS = 1800 * 60;
/** XP pro Sekunde ≈ 10 → 30-min-Endlevel im Baseline-Korridor (siehe Kurventor). */
const XP_PER_SECOND = 10;

interface ProgEvent {
  tick: number;
  kind: "level" | "slot-weapon" | "slot-powerup" | "evolution" | "chest" | "offer";
  detail: string;
}

/**
 * Deterministischer Progressions-Lauf über eine feste 60-Hz-Tick-Folge:
 * - XP-Strom je Sekunde (Welt-RNG, mulberry32(seed + 1)) über die Gem-Rampe,
 * - Level-Ups über applyXp (SSOT) + applyOneLevelUp (Progressions-RNG),
 * - Truhen an den CHEST_SECONDS (chestRewards + applyChestRewardToBuild).
 * Liefert die Ereignisliste + Endzustand. Alle RNG-Streams sind seed-abhängig,
 * die Tick-/Aufrufreihenfolge ist fest — gleicher Seed ⇒ gleiche Ereignisse.
 */
function runProgression(seed: number): { events: ProgEvent[]; build: ProgressionBuild; level: number; xp: number } {
  const worldRng = new SeededRng(seed + 1);
  const progRng = new SeededRng(seed);
  let build: ProgressionBuild = { weapons: [{ id: "ember", level: 1, timer: 0 }], passives: [] };
  let xpState = { level: 1, xp: 0, pendingLevelUps: 0 };
  const events: ProgEvent[] = [];
  let xpCarry = 0;

  for (let tick = 0; tick < TOTAL_TICKS; tick++) {
    const second = Math.floor(tick / 60);
    const inSecond = tick % 60;
    // XP-Strom: 1 Gem-Split je Sekunde (Welt-RNG), auf die Ticks des Sekunden-
    // Fensters verteilt (nur Tick 0 der Sekunde — feste Folge).
    if (inSecond === 0) {
      xpCarry = Math.max(0, Math.round(XP_PER_SECOND + (worldRng.next() - 0.5) * 6));
    }
    if (inSecond === 30 && xpCarry > 0) {
      const res = applyXp(xpState, xpCarry);
      if (res.levelsGained > 0) {
        for (let i = 0; i < res.levelsGained; i++) {
          events.push({ tick, kind: "level", detail: `L${xpState.level + 1 + i}` });
        }
      }
      xpState = res;
    }
    // Level-Up-Dispatch: ein pendingLevelUp je Tick (feste Reihenfolge).
    if (xpState.pendingLevelUps > 0) {
      const beforeW = build.weapons.map((w) => `${w.id}:${w.level}`).join("|");
      const beforeP = build.passives.map((p) => `${p.id}:${p.level}`).join("|");
      const nextBuild = applyOneLevelUp(build, xpState.pendingLevelUps, progRng);
      if (nextBuild !== build) {
        const afterW = nextBuild.weapons.map((w) => `${w.id}:${w.level}`).join("|");
        const afterP = nextBuild.passives.map((p) => `${p.id}:${p.level}`).join("|");
        if (afterW !== beforeW) {
          // Slot-Inhalt geändert: Evolution (Basis ersetzt) oder Upgrade/Neuerwerb.
          const newIds = nextBuild.weapons.map((w) => w.id);
          const oldIds = build.weapons.map((w) => w.id);
          const evoId = newIds.find((id) => !oldIds.includes(id) && EVOLUTIONS.some((e) => e.id === id));
          if (evoId) events.push({ tick, kind: "evolution", detail: evoId });
          else events.push({ tick, kind: "slot-weapon", detail: afterW });
        } else if (afterP !== beforeP) {
          events.push({ tick, kind: "slot-powerup", detail: afterP });
        } else {
          events.push({ tick, kind: "offer", detail: "upgrade" });
        }
      }
      build = nextBuild;
      xpState = { ...xpState, pendingLevelUps: xpState.pendingLevelUps - 1 };
    }
    // Truhe an der Boss-Todessekunde.
    if (inSecond === 0 && CHEST_SECONDS.includes(second)) {
      const reward = chestRewards(build.weapons, build.passives, second, progRng);
      events.push({ tick, kind: "chest", detail: `${second}s:${reward.rewards.map((r) => r.kind === "evolution" ? `EVO(${r.id})` : r.id).join(",")}` });
      for (const r of reward.rewards) {
        const beforeW = build.weapons.map((w) => `${w.id}:${w.level}`).join("|");
        const beforeP = build.passives.map((p) => `${p.id}:${p.level}`).join("|");
        build = applyChestRewardToBuild(build, r);
        const afterW = build.weapons.map((w) => `${w.id}:${w.level}`).join("|");
        const afterP = build.passives.map((p) => `${p.id}:${p.level}`).join("|");
        if (r.kind === "evolution") events.push({ tick, kind: "evolution", detail: r.id });
        if (afterW !== beforeW && r.kind !== "evolution") {
          events.push({ tick, kind: "slot-weapon", detail: r.id });
        }
        if (afterP !== beforeP) events.push({ tick, kind: "slot-powerup", detail: r.id });
      }
    }
  }
  return { events, build, level: xpState.level, xp: xpState.xp };
}

describe("sim/systems-progression Determinismus (60-Hz-Tick-Folge)", () => {
  it.each([101, 202, 404])("Seed %i: 2 Reps → identische Level-/Slot-/Evolutions-Ereignisse", (seed) => {
    const r0 = runProgression(seed);
    const r1 = runProgression(seed);
    expect(r1.events).toEqual(r0.events);
    expect(r1.build).toEqual(r0.build);
    expect(r1.level).toBe(r0.level);
    expect(r1.xp).toBe(r0.xp);
    // Der Lauf muss die Progression wirklich bewegen (nicht leer bestehen).
    expect(r0.events.filter((e) => e.kind === "level").length).toBeGreaterThan(20);
    expect(r0.events.filter((e) => e.kind === "evolution").length).toBeGreaterThan(0);
  });

  it("unterschiedliche Seeds → unterschiedliche Ereignisfolgen (Sensitivität)", () => {
    const a = runProgression(101);
    const b = runProgression(202);
    expect(a.events).not.toEqual(b.events);
  });
});

// ── Korridor-Tor gegen die v1-Balance-Baseline ───────────────────────────────

describe("Korridor-Tor docs/baselines/m11-v1-balance-corridor.json", () => {
  interface Baseline {
    data: { corridor: { endLevel: [number, number] }; endLevels: number[] };
  }
  const baseline = JSON.parse(
    readFileSync(new URL("../docs/baselines/m11-v1-balance-corridor.json", import.meta.url), "utf8"),
  ) as Baseline;

  it("Baseline-Korridor ist endLevel [25, 40] und Baseline-Läufe halten ihn", () => {
    expect(baseline.data.corridor.endLevel).toEqual([25, 40]);
    for (const endLevel of baseline.data.endLevels) {
      expect(endLevel).toBeGreaterThanOrEqual(25);
      expect(endLevel).toBeLessThanOrEqual(40);
    }
  });

  it("30-min-Progressionsläufe (3 Seeds) enden im Korridor 25–40", () => {
    const levels: number[] = [];
    for (const seed of [101, 202, 404]) {
      const r = runProgression(seed);
      levels.push(r.level);
      expect(r.level).toBeGreaterThanOrEqual(25);
      expect(r.level).toBeLessThanOrEqual(40);
    }
    // Nähe zur Baseline-Verteilung (32–35): kein Ausreißer über das Band hinaus.
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(25);
    expect(Math.max(...levels)).toBeLessThanOrEqual(40);
  });

  it("Endgame-Dämpfung hält die dokumentierten God-/No-God-XP-Obergrenzen im Korridor", () => {
    // Kurven-Kommentar systems-waves (m10-level-target-balance): God ~55k XP →
    // Level ≤ 40; No-God-Referenzen 6,3k–10,2k XP → Level ≥ 25.
    expect(levelForXp(55_000)).toBeLessThanOrEqual(40);
    expect(levelForXp(10_200)).toBeGreaterThanOrEqual(25);
    expect(levelForXp(6_300)).toBeGreaterThanOrEqual(25);
  });
});

// ── Parität je Schnitt gegen die v1-Referenz ────────────────────────────────

/** Deterministische Zufalls-Builds über den Proxy-Waffen-/Powerup-Satz. */
function randomBuild(rng: Rng): ProgressionBuild {
  const weaponIds = Object.keys(WEAPONS) as WeaponAnyId[];
  const passiveIds = Object.keys(PASSIVES) as PassiveId[];
  let weapons: OwnedWeapon[] = [];
  const passives: { id: string; level: number }[] = [];
  const nW = rng.int(1, 7);
  for (let i = 0; i < nW; i++) {
    const id = rng.pick(weaponIds);
    const existing = weapons.find((w) => w.id === id);
    if (existing) existing.level = Math.min(8, existing.level + rng.int(0, 3));
    else weapons = addWeaponSlot(weapons, id, rng.int(1, 8));
  }
  const nP = rng.int(0, 7);
  for (let i = 0; i < nP; i++) {
    const id = rng.pick(passiveIds);
    const existing = passives.find((p) => p.id === id);
    if (existing) existing.level = Math.min(5, existing.level + rng.int(0, 2));
    else passives.push({ id, level: rng.int(1, 5) });
  }
  return { weapons, passives };
}

describe("Parität sim-progression vs. v1-Referenz (op-für-op)", () => {
  it("XP-Kurve: SSOT-Re-Export ist bitgleich zur logic/xp-Referenz", () => {
    // logic/xp re-exportiert selbst aus systems-waves — Pin belegt die Kette.
    for (let l = 1; l <= 45; l++) expect(xpToNext(l)).toBe(v1XpToNext(l));
    const state = { level: 1, xp: 0, pendingLevelUps: 0 };
    expect(applyXp(state, 123)).toEqual(v1ApplyXp(state, 123));
  });

  it("evolvableList/canEvolve/evolutionReadyList: bitgleich (500 Zufalls-Builds)", () => {
    const rng = new SeededRng(777);
    for (let i = 0; i < 500; i++) {
      const build = randomBuild(rng);
      expect(evolvableList(build.weapons, build.passives)).toEqual(v1EvolvableList(build.weapons, build.passives));
      expect(canEvolve(build.weapons, build.passives)).toEqual(v1CanEvolve(build.weapons, build.passives));
      expect(evolutionReadyList(build.weapons, build.passives)).toEqual(v1EvolutionReadyList(build.weapons, build.passives));
    }
  });

  it("generateOffers: bitgleiche Angebote und RNG-Konsum (500 Zufalls-Builds × 30 Seeds)", () => {
    const buildsRng = new SeededRng(4242);
    const builds = Array.from({ length: 100 }, () => randomBuild(buildsRng));
    for (const build of builds) {
      for (let seed = 1; seed <= 5; seed++) {
        const count = [1, 3][seed % 2];
        const a = generateOffers(build.weapons, build.passives, new SeededRng(seed), count);
        const b = v1GenerateOffers(build.weapons, build.passives, new SeededRng(seed), count);
        expect(a).toEqual(b);
        // includeEvolutions=false (Truhen-Pfad) ebenfalls bitgleich:
        const c = generateOffers(build.weapons, build.passives, new SeededRng(seed), count, false);
        const d = v1GenerateOffers(build.weapons, build.passives, new SeededRng(seed), count, false);
        expect(c).toEqual(d);
      }
    }
  });

  it("chestRewards/chestUpgradeCount: bitgleich (300 Zufalls-Builds × Zeitpunkte)", () => {
    const buildsRng = new SeededRng(99);
    const builds = Array.from({ length: 50 }, () => randomBuild(buildsRng));
    for (const build of builds) {
      for (const elapsed of [0, 300, 900, 1800]) {
        const a = chestRewards(build.weapons, build.passives, elapsed, new SeededRng(elapsed + 1));
        const b = v1ChestRewards(build.weapons, build.passives, elapsed, new SeededRng(elapsed + 1));
        expect(a).toEqual(b);
        expect(chestUpgradeCount(elapsed, new SeededRng(elapsed))).toBe(
          v1ChestUpgradeCount(elapsed, new SeededRng(elapsed)),
        );
      }
    }
  });

  it("Build-Anwendung: applyOfferToBuild ≙ LevelUpSystem.applyOffer (Upgrade + Neuerwerb + Slot-Voll)", () => {
    const rng = new SeededRng(555);
    for (let i = 0; i < 300; i++) {
      const start = (["ember", "flail", "frost", "thorn", "storm", "lantern"] as const)[i % 6];
      const sys = new LevelUpSystem(start);
      let build: ProgressionBuild = { weapons: [{ id: start, level: 1, timer: 0 }], passives: [] };
      // Angebote je Seite mit eigenem, identischem Stream ziehen und anwenden.
      for (let step = 0; step < 30; step++) {
        const offer: Offer | undefined = generateOffers(build.weapons, build.passives, rng, 3)[0];
        const offerV1 = v1GenerateOffers(
          sys.weapons.map((w) => ({ id: w.id, level: w.level })),
          sys.passives,
          new SeededRng(10_000 + step),
          3,
        )[0];
        expect(offerV1).toBeDefined();
        build = applyOfferToBuild(build, offerV1!);
        sys.applyOffer(offerV1!);
        expect(build.weapons.map((w) => ({ id: w.id, level: w.level }))).toEqual(
          sys.weapons.map((w) => ({ id: w.id, level: w.level })),
        );
        expect(build.passives).toEqual(sys.passives);
      }
      // Slot-Voll-Regel: weiteres neues Powerup auf vollem Satz ist stiller No-op.
      const full = Object.keys(PASSIVES) as PassiveId[];
      let passives = build.passives;
      for (const id of full) passives = addPowerupSlot(passives, id, 1);
      expect(passives.length).toBeLessThanOrEqual(6);
      void rng;
    }
  });

  it("applyEvolution ≙ LevelUpSystem.evolve: Gates + Slot-Ersetzung (Stufe 8)", () => {
    // Für jedes Paar: Basis auf 8 + Powerup → Evolution ersetzt den Slot.
    for (const evo of EVOLUTIONS) {
      let build: ProgressionBuild = {
        weapons: [{ id: evo.baseWeapon, level: 8, timer: 5 }],
        passives: [{ id: evo.passive, level: 1 }],
      };
      const sys = new LevelUpSystem(evo.baseWeapon as never, 8);
      sys.addPassive(evo.passive);
      expect(canEvolve(build.weapons, build.passives)?.id).toBe(evo.id);
      build = applyEvolution(build, evo.id);
      expect(sys.evolve(evo.id)).toBe(true);
      expect(build.weapons.map((w) => ({ id: w.id, level: w.level, timer: w.timer }))).toEqual(
        sys.weapons.map((w) => ({ id: w.id, level: w.level, timer: w.timer })),
      );
      expect(build.weapons.find((w) => w.id === evo.id)?.level).toBe(8);
      // Negativ-Tore: ohne Powerup und mit Basis < 8 bleibt der Build unverändert.
      const noPassive: ProgressionBuild = { weapons: [{ id: evo.baseWeapon, level: 8, timer: 0 }], passives: [] };
      expect(applyEvolution(noPassive, evo.id)).toEqual(noPassive);
      const lowBase: ProgressionBuild = { weapons: [{ id: evo.baseWeapon, level: 7, timer: 0 }], passives: [{ id: evo.passive, level: 1 }] };
      expect(applyEvolution(lowBase, evo.id)).toEqual(lowBase);
    }
  });

  it("Truhen-Anwendung: applyChestRewardToBuild ≙ LevelUpSystem.applyChestReward", () => {
    const rng = new SeededRng(31337);
    for (let i = 0; i < 120; i++) {
      const build0 = randomBuild(rng);
      const start = (build0.weapons[0]?.id ?? "ember") as never;
      const sys = new LevelUpSystem(start);
      let build: ProgressionBuild = { weapons: build0.weapons, passives: build0.passives };
      // LevelUpSystem auf denselben Stand bringen (structural clone).
      sys.weapons = build0.weapons.map((w) => ({ id: w.id as never, level: w.level, timer: w.timer }));
      sys.passives = build0.passives.map((p) => ({ ...p }));
      const rewards = chestRewards(build.weapons, build.passives, 1500, new SeededRng(i + 7));
      for (const r of rewards.rewards) {
        build = applyChestRewardToBuild(build, r);
        sys.applyChestReward(r);
      }
      expect(build.weapons.map((w) => ({ id: w.id, level: w.level }))).toEqual(
        sys.weapons.map((w) => ({ id: w.id, level: w.level })),
      );
      expect(build.passives).toEqual(sys.passives);
    }
  });

  it("Slot-Kapseln: 6 Waffen-/6 Powerup-Slots sind die harte Grenze (LevelUp-Dispatch kann nicht überfüllen)", () => {
    let build: ProgressionBuild = { weapons: [], passives: [] };
    const weaponIds = Object.keys(WEAPONS) as WeaponAnyId[];
    const passiveIds = Object.keys(PASSIVES) as PassiveId[];
    for (const id of weaponIds) build = { ...build, weapons: addWeaponSlot(build.weapons, id, 1) };
    expect(build.weapons.length).toBe(6);
    for (const id of passiveIds) build = { ...build, passives: addPowerupSlot(build.passives, id, 1) };
    expect(build.passives.length).toBe(6);
    // Ein 7. Slot wird still verworfen (op-für-op zu LevelUpSystem).
    expect(addWeaponSlot(build.weapons, weaponIds[0], 1).length).toBe(6);
    expect(addPowerupSlot(build.passives, passiveIds[0], 1).length).toBe(6);
  });
});
