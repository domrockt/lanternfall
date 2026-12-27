/**
 * M11-S5-Fortsetzung (Lane m11-sim-progression-port, Plan v2): Spieler-
 * Progression der Simulation — SSOT nach `src/sim/` gezogen (Muster
 * m11-split-systems-1..3, op-für-op-Kopien, KEIN Verhaltens-/Balance-Change).
 *
 * Umfang:
 * - XP-Aufnahme + Level-Up-Kurve: bereits SSOT in `src/sim/systems-waves.ts`
 *   (Lane m11-split-systems-3, siehe docs/lanes/m11-sim-progression-port.md
 *   K1-Abschnitt 1) — dieses Modul re-exportiert die Kurve 1:1 statt sie zu
 *   duplizieren (SSOT-Präzedenz `src/logic/xp.ts`).
 * - Waffen-Slot-Erwerb/-Auswahl: `generateOffers` + `eligibleEvolutions`
 *   (vorher `src/logic/levelup.ts`).
 * - Powerup-/Waffen-Anwendung auf den Build: reine Funktionen statt des
 *   `LevelUpSystem`-Klassenkerns (vorher `src/systems/LevelUpSystem.ts`,
 *   addWeapon/addPassive/applyOffer/evolve/applyChestReward — die Klasse
 *   bleibt unangetastet und ist der v1-Referenzpfad für die Parität).
 * - Evolutions-Freischaltung: `canEvolve`/`evolvableList`/`evolutionReadyList`
 *   (vorher `src/logic/evolution.ts`) — Regeln: Basiswaffe Stufe 8,
 *   passendes Powerup ≥ 1, Evolution noch nicht im Slot, implementiert
 *   (Datenbasis `src/data/evolutions.ts` + `src/data/evolution-weapons.ts`,
 *   alle 6 Evo-Waffen maxLevel 8, Evolution ersetzt die Basiswaffe im Slot).
 * - Truhen-Belohnungen: `chestUpgradeCount`/`chestRewards` (vorher
 *   `src/logic/evolution.ts`).
 *
 * Slots: MAX_WEAPON_SLOTS/MAX_PASSIVE_SLOTS = 6/6 aus `src/config.ts`
 * (config liegt im Sim-Scope des Import-Guards, tests/sim-render-guard.test.ts).
 *
 * Takt: die Funktionen sind zustandslos bzw. arbeiten auf explizit
 * übergebenen Build-/XP-Zuständen und sind damit 60-Hz-tick-kompatibel
 * (`src/sim/clock.ts`) — der Aufrufer (späterer Sim-Loop) ruft sie je Tick
 * mit fester Reihenfolge; RNG-Konsum ist ausschließlich das gewichtete
 * Ziehen in `generateOffers` (genau ein `rng.next()` je gezogenem Kandidat)
 * bzw. der Truhensatz-Roll in `chestUpgradeCount` (ein `rng.next()`).
 *
 * Import-Regel: ganz `src/sim` importiert nie `phaser`/`three`
 * (Guards: tests/sim-render-guard.test.ts + tests/sim-progression.test.ts).
 */
import { PASSIVES } from "../data/passives";
import { WEAPONS } from "../data/weapons";
import { EVOLUTIONS } from "../data/evolutions";
import { weaponDef } from "../data/weaponIds";
import type { EvolutionDef, PassiveId, WeaponAnyId, WeaponId } from "../data/types";
import { MAX_PASSIVE_SLOTS, MAX_WEAPON_SLOTS } from "../config";
import type { Rng } from "../logic/rng";

// ── XP-Kurve (SSOT-Re-Export aus systems-waves, kein Duplikat) ──────────────

export {
  applyXp,
  gemStageForValue,
  levelForXp,
  totalXpForLevel,
  xpProgress,
  xpToNext,
  XP_ENDGAME_MULT,
  XP_ENDGAME_START_N,
  GEMS,
  GEM_VALUE_RAMP,
  type GemMeta,
  type GemSize,
  type XpResult,
  type XpState,
} from "./systems-waves";

// ── Build-Zustand (Progressions-Sicht auf 6 Waffen- + 6 Powerup-Slots) ──────

export interface OwnedItem {
  id: string;
  level: number;
}

/**
 * Waffe im Slot. `timer` ist der Kampf-Cooldown (v1 `OwnedWeapon.timer`) —
 * die Progression trägt ihn nur mit (Neuerwerb/Evolution setzen 0, wie v1),
 * dekrementieren tut er im Kampf-System.
 */
export interface OwnedWeapon extends OwnedItem {
  timer: number;
}

/** 6+6-Slots-Build. Reine Datenansicht; Funktionen erzeugen neue Kopien. */
export interface ProgressionBuild {
  weapons: OwnedWeapon[];
  passives: OwnedItem[];
}

export type OfferKind = "weapon" | "passive";

export interface Offer {
  kind: OfferKind;
  id: string;
  name: string;
  description: string;
  level: number;
  isNew: boolean;
  iconColor: number;
}

interface Candidate extends Offer {
  weight: number;
}

// ── Evolutions-Gates (vorher logic/evolution.ts, op-für-op) ─────────────────

/**
 * Alle aktuell möglichen Evolutionen (für UI/Tests). Basiswaffe Stufe 8,
 * passendes Powerup ≥ 1, Evolution noch nicht im Slot, implementiert
 * (M10-reachability: nur implementierte Evo-Waffen). Tabellenreihenfolge
 * `EVOLUTIONS`.
 */
export function evolvableList(
  weapons: readonly OwnedItem[],
  passives: readonly OwnedItem[],
): EvolutionDef[] {
  const passiveLevels = new Map(passives.map((p) => [p.id, p.level]));
  const out: EvolutionDef[] = [];
  for (const evo of EVOLUTIONS) {
    if (!evo.implemented) continue;
    if (weapons.some((w) => w.id === evo.id)) continue;
    if (!weaponDef(evo.id)?.implemented) continue;
    const base = weapons.find((w) => w.id === evo.baseWeapon);
    if (!base || base.level < 8) continue;
    if ((passiveLevels.get(evo.passive) ?? 0) < 1) continue;
    out.push(evo);
  }
  return out;
}

/**
 * Reine Funktion, erster Treffer aus EVOLUTIONS (Tabellenreihenfolge).
 */
export function canEvolve(
  weapons: readonly OwnedItem[],
  passives: readonly OwnedItem[],
): EvolutionDef | null {
  return evolvableList(weapons, passives)[0] ?? null;
}

/**
 * M10: alle Evolutionen, deren Pfad jetzt bereit ist, dedupliziert in
 * Tabellenreihenfolge (für HUD/Panel-Hinweis).
 */
export function evolutionReadyList(
  weapons: readonly OwnedItem[],
  passives: readonly OwnedItem[],
): EvolutionDef[] {
  const seen = new Set<string>();
  const out: EvolutionDef[] = [];
  for (const evo of evolvableList(weapons, passives)) {
    if (seen.has(evo.id)) continue;
    seen.add(evo.id);
    out.push(evo);
  }
  return out;
}

// ── Angebots-/Slot-Auswahl (vorher logic/levelup.ts, op-für-op) ─────────────

/**
 * Einlösbare Evolutionen für die Angebotslogik: Basiswaffe Stufe 8,
 * passendes Powerup ≥ 1, Evolution noch nicht im Slot, Evolution
 * implementiert. Gleiche Regeln wie `evolvableList` (dort ohne Zyklus-Import).
 */
function eligibleEvolutions(
  weapons: readonly OwnedItem[],
  passives: readonly OwnedItem[],
): EvolutionDef[] {
  const passiveLevels = new Map(passives.map((p) => [p.id, p.level]));
  const out: EvolutionDef[] = [];
  for (const evo of EVOLUTIONS) {
    if (!evo.implemented) continue;
    if (weapons.some((w) => w.id === evo.id)) continue;
    const base = weapons.find((w) => w.id === evo.baseWeapon);
    if (!base || base.level < 8) continue;
    if ((passiveLevels.get(evo.passive) ?? 0) < 1) continue;
    if (!weaponDef(evo.id)?.implemented) continue;
    out.push(evo);
  }
  return out;
}

/**
 * Reine Angebots-Logik (Waffen-Slot-Auswahl, op-für-op zu logic/levelup.ts):
 * - maximal 6 Waffen + 6 Powerups,
 * - neue Items nur, wenn ein Slot frei ist,
 * - bereits maxed Items werden nie angeboten (Waffe 8, Powerup 5),
 * - bis zu 3 verschiedene Optionen,
 * - höchstens eine Evolution, nur bei erfüllter Voraussetzung.
 * `includeEvolutions=false` für Truhen: die Truhe vergibt ihre Evolution selbst.
 * RNG-Konsum: genau ein `rng.next()` je gezogenem Kandidat (gewichtetes Ziehen
 * ohne Wiederholung) — die Evolution selbst konsumiert kein RNG.
 */
export function generateOffers(
  weapons: readonly OwnedItem[],
  passives: readonly OwnedItem[],
  rng: Rng,
  count = 3,
  includeEvolutions = true,
): Offer[] {
  const candidates: Candidate[] = [];
  const weaponIds = new Set(weapons.map((w) => w.id));
  // Eine evolvierte Waffe blockiert auch ihre Basiswaffe im Angebot.
  for (const w of weapons) {
    const evo = EVOLUTIONS.find((e) => e.id === w.id);
    if (evo) weaponIds.add(evo.baseWeapon);
  }
  const passiveIds = new Set(passives.map((p) => p.id));
  const weaponSlotsFree = weapons.length < MAX_WEAPON_SLOTS;
  const passiveSlotsFree = passives.length < MAX_PASSIVE_SLOTS;

  for (const owned of weapons) {
    const def = weaponDef(owned.id);
    if (!def || !def.implemented || owned.level >= def.maxLevel) continue;
    const next = owned.level + 1;
    candidates.push({
      kind: "weapon", id: def.id, name: def.name,
      description: def.levels[next - 1]?.note ?? def.description,
      level: next, isNew: false, iconColor: def.iconColor, weight: 20,
    });
  }
  for (const owned of passives) {
    const def = PASSIVES[owned.id as PassiveId];
    if (!def || owned.level >= def.maxLevel) continue;
    candidates.push({
      kind: "passive", id: def.id, name: def.name,
      description: def.description,
      level: owned.level + 1, isNew: false, iconColor: def.iconColor,
      weight: def.id === "heart" ? 4 : def.id === "boots" ? 3 : 3,
    });
  }
  if (weaponSlotsFree) {
    for (const def of Object.values(WEAPONS)) {
      if (weaponIds.has(def.id) || !def.implemented) continue;
      candidates.push({
        kind: "weapon", id: def.id, name: def.name,
        description: def.description, level: 1, isNew: true, iconColor: def.iconColor, weight: 1,
      });
    }
  }
  if (passiveSlotsFree) {
    for (const def of Object.values(PASSIVES)) {
      if (passiveIds.has(def.id)) continue;
      candidates.push({
        kind: "passive", id: def.id, name: def.name,
        description: def.description, level: 1, isNew: true, iconColor: def.iconColor, weight: 2,
      });
    }
  }

  // Evolution hat Vorrang: höchstens eine, und nur wenn die Voraussetzungen
  // erfüllt sind. Sie läuft als Waffe (kind "weapon", Evolutions-ID), damit
  // `applyOffer` sie über `addWeapon` in den Basiswaffen-Slot legt.
  const picked: Offer[] = [];
  if (count > 0 && includeEvolutions) {
    const evo = eligibleEvolutions(weapons, passives)[0];
    if (evo) {
      const def = weaponDef(evo.id);
      picked.push({
        kind: "weapon", id: evo.id, name: evo.name,
        description: evo.effect, level: def?.maxLevel ?? 8,
        isNew: true, iconColor: evo.iconColor,
      });
    }
  }

  // Gewichtetes Ziehen ohne Wiederholung.
  const evoPicked = picked.length > 0;
  const pool = candidates.slice();
  const rolled: Offer[] = [];
  while (picked.length + rolled.length < count && pool.length > 0) {
    const total = pool.reduce((s, c) => s + c.weight, 0);
    let roll = rng.next() * total;
    let idx = 0;
    for (let i = 0; i < pool.length; i++) {
      roll -= pool[i].weight;
      if (roll <= 0) { idx = i; break; }
      idx = i;
    }
    const c = pool.splice(idx, 1)[0];
    rolled.push({
      kind: c.kind, id: c.id, name: c.name, description: c.description,
      level: c.level, isNew: c.isNew, iconColor: c.iconColor,
    });
  }
  // HANDBUCH-SPIELDESIGN §6: "eines davon passt zum Bauplan, eines oeffnet
  // Neues." Die erste Karte ist deshalb die Bauplan-Option (Waffen-Upgrade,
  // dann Passiv-Upgrade, dann neue Waffe, dann neues Passiv); Evolution bleibt
  // ganz vorn. Nur die Reihenfolge wird sortiert, das gezogene Set ist gleich.
  const rank = (o: Offer): number => {
    if (o.kind === "weapon" && !o.isNew) return 0;
    if (o.kind === "passive" && !o.isNew) return 1;
    if (o.kind === "weapon") return 2;
    return 3;
  };
  const sorted = rolled
    .map((o, i) => ({ o, i }))
    .sort((a, b) => rank(a.o) - rank(b.o) || a.i - b.i)
    .map((x) => x.o);
  return evoPicked ? [picked[0], ...sorted] : sorted;
}

// ── Build-Anwendung (vorher systems/LevelUpSystem.ts, op-für-op) ────────────

function cloneWeapons(weapons: readonly OwnedWeapon[]): OwnedWeapon[] {
  return weapons.map((w) => ({ ...w }));
}

function clonePassives(passives: readonly OwnedItem[]): OwnedItem[] {
  return passives.map((p) => ({ ...p }));
}

/**
 * Waffen-Slot-Erwerb/-Upgrade, op-für-op zu `LevelUpSystem.addWeapon`:
 * unbekannte/nicht implementierte Waffe wirft (gleiche Meldungen); eine
 * bereits gehaltene Waffe (oder die Basiswaffe einer Evolution) wird im
 * Slot umgesetzt (`level = clamp(1..maxLevel)`); sonst neuer Slot, solange
 * MAX_WEAPON_SLOTS (6) nicht voll ist — bei vollem Satz stiller No-op.
 */
export function addWeaponSlot(
  weapons: readonly OwnedWeapon[],
  id: WeaponAnyId,
  level = 1,
): OwnedWeapon[] {
  const def = weaponDef(id);
  if (!def) throw new Error(`addWeapon: unbekannte Waffe "${id}"`);
  if (!def.implemented) throw new Error(`addWeapon: "${id}" ist noch nicht spielbar`);
  const out = cloneWeapons(weapons);
  let existing = out.find((w) => w.id === id);
  if (!existing) {
    // Evolvierte Waffe ersetzt ihre Basiswaffe im selben Slot.
    const evo = EVOLUTIONS.find((e) => e.id === id);
    if (evo) existing = out.find((w) => w.id === evo.baseWeapon);
  }
  if (existing) {
    existing.id = id;
    existing.level = Math.max(1, Math.min(def.maxLevel, level));
    return out;
  }
  if (out.length >= MAX_WEAPON_SLOTS) return out;
  out.push({ id, level: Math.max(1, Math.min(def.maxLevel, level)), timer: 0 });
  return out;
}

/**
 * Powerup-Anwendung, op-für-op zu `LevelUpSystem.addPassive`: unbekanntes
 * Powerup wirft (gleiche Meldung); gehaltenes Powerup wird auf
 * `level = clamp(1..maxLevel)` gesetzt; sonst neuer Slot, solange
 * MAX_PASSIVE_SLOTS (6) nicht voll ist — bei vollem Satz stiller No-op.
 */
export function addPowerupSlot(
  passives: readonly OwnedItem[],
  id: PassiveId,
  level = 1,
): OwnedItem[] {
  const def = PASSIVES[id];
  if (!def) throw new Error(`addPassive: unbekanntes Powerup "${id}"`);
  const out = clonePassives(passives);
  const existing = out.find((p) => p.id === id);
  if (existing) {
    existing.level = Math.max(1, Math.min(def.maxLevel, level));
    return out;
  }
  if (out.length >= MAX_PASSIVE_SLOTS) return out;
  out.push({ id, level: Math.max(1, Math.min(def.maxLevel, level)) });
  return out;
}

/**
 * Angebot anwenden (Dispatch wie `LevelUpSystem.applyOffer`): kind "weapon"
 * → `addWeaponSlot`, sonst → `addPowerupSlot`.
 */
export function applyOfferToBuild(
  build: ProgressionBuild,
  offer: Offer,
): ProgressionBuild {
  if (offer.kind === "weapon") {
    return { weapons: addWeaponSlot(build.weapons, offer.id as WeaponAnyId, offer.level), passives: build.passives };
  }
  return { weapons: build.weapons, passives: addPowerupSlot(build.passives, offer.id as PassiveId, offer.level) };
}

/**
 * Evolutions-Freischaltung auf den Build, op-für-op zu `LevelUpSystem.evolve`:
 * Gates (Basiswaffe Stufe ≥ 8, passendes Powerup ≥ 1, implementiert) — bei
 * Erfolg ersetzt die Evolution die Basiswaffe im Slot (Stufe = maxLevel = 8,
 * timer = 0), sonst unveränderter Build. Rückgabe `true` = evolutioniert.
 */
export function applyEvolution(
  build: ProgressionBuild,
  id: string,
): ProgressionBuild {
  const evo = EVOLUTIONS.find((e) => e.id === id);
  if (!evo) return build;
  const base = build.weapons.find((w) => w.id === evo.baseWeapon);
  if (!base || base.level < 8) return build;
  if (!build.passives.some((p) => p.id === evo.passive)) return build;
  const def = weaponDef(evo.id);
  if (!def?.implemented) return build;
  const weapons = cloneWeapons(build.weapons);
  const slot = weapons.find((w) => w.id === evo.baseWeapon)!;
  slot.id = evo.id;
  slot.level = def.maxLevel;
  slot.timer = 0;
  return { weapons, passives: build.passives };
}

// ── Truhen-Belohnungen (vorher logic/evolution.ts, op-für-op) ───────────────

export interface ChestReward {
  kind: "evolution" | "weapon" | "passive";
  id: string;
  name: string;
  description: string;
  level: number;
  isNew: boolean;
  iconColor: number;
  evolution?: EvolutionDef;
}

export interface ChestResult {
  /** Anzahl der Belohnungen: 1, 3 oder 5 (zeitabhängig). */
  count: number;
  rewards: ChestReward[];
}

/**
 * Anzahl der Truhen-Belohnungen. Die Chance auf 3/5 steigt mit der Run-Zeit.
 * Deterministisch über den übergebenen RNG (genau ein `rng.next()`).
 */
export function chestUpgradeCount(elapsedSeconds: number, rng: Rng): 1 | 3 | 5 {
  const t = Math.max(0, Math.min(1, elapsedSeconds / 1800));
  const p5 = 0.05 + 0.45 * t;
  const p3 = 0.15 + 0.25 * t;
  const roll = rng.next();
  if (roll < p5) return 5;
  if (roll < p5 + p3) return 3;
  return 1;
}

/**
 * Truhen-Inhalt: Evolution hat Vorrang (belegt den ersten Slot), danach werden
 * die restlichen Slots mit gültigen Waffen-/Powerup-Upgrades gefüllt.
 * Die Evolutions-Basiswaffe wird dabei nicht erneut angeboten.
 */
export function chestRewards(
  weapons: readonly OwnedItem[],
  passives: readonly OwnedItem[],
  elapsedSeconds: number,
  rng: Rng,
  forcedCount?: 1 | 3 | 5,
  pickOffer?: (offers: readonly Offer[], weapons: readonly OwnedItem[], passives: readonly OwnedItem[]) => number,
): ChestResult {
  const count = forcedCount ?? chestUpgradeCount(elapsedSeconds, rng);
  const evolution = canEvolve(weapons, passives);
  const rewards: ChestReward[] = [];

  let offerWeapons: OwnedItem[] = weapons.map((w) => ({ ...w }));
  if (evolution) {
    const def = weaponDef(evolution.id);
    rewards.push({
      kind: "evolution",
      id: evolution.id,
      name: evolution.name,
      description: evolution.effect,
      level: def?.maxLevel ?? 8,
      isNew: true,
      iconColor: evolution.iconColor,
      evolution,
    });
    // Evolution ersetzt die Basiswaffe → für die Angebotslogik Slot bereits belegt.
    offerWeapons = offerWeapons.filter((w) => w.id !== evolution.baseWeapon);
    offerWeapons.push({ id: evolution.id, level: def?.maxLevel ?? 8 });
  }

  const remaining = Math.max(0, count - rewards.length);
  if (pickOffer) {
    // K404: Bot-Pfad — je Slot 3 Angebote ziehen und das beste nach Bot-Score
    // nehmen (deterministisch ueber den uebergebenen RNG, Evolutionspfad).
    let w: OwnedItem[] = offerWeapons;
    let p: OwnedItem[] = passives.map((x) => ({ ...x }));
    for (let k = 0; k < remaining; k++) {
      const offers = generateOffers(w, p, rng, 3, false);
      if (offers.length === 0) break;
      const idx = Math.max(0, Math.min(offers.length - 1, pickOffer(offers, w, p)));
      const o = offers[idx];
      rewards.push({
        kind: o.kind,
        id: o.id,
        name: o.name,
        description: o.description,
        level: o.level,
        isNew: o.isNew,
        iconColor: o.iconColor,
      });
      if (o.kind === "weapon") w = addWeaponSlot(w as OwnedWeapon[], o.id as WeaponAnyId, o.level);
      else p = addPowerupSlot(p, o.id as PassiveId, o.level);
    }
    return { count: rewards.length, rewards };
  }
  const offers: Offer[] = generateOffers(offerWeapons, passives, rng, remaining, false);
  for (const o of offers) {
    rewards.push({
      kind: o.kind,
      id: o.id,
      name: o.name,
      description: o.description,
      level: o.level,
      isNew: o.isNew,
      iconColor: o.iconColor,
    });
  }
  return { count: rewards.length, rewards };
}

/**
 * Truhensatz anwenden, op-für-op zu `LevelUpSystem.applyChestReward`:
 * kind "evolution" → `applyEvolution`, sonst → `applyOfferToBuild`.
 */
export function applyChestRewardToBuild(
  build: ProgressionBuild,
  reward: ChestReward,
): ProgressionBuild {
  if (reward.kind === "evolution") {
    return applyEvolution(build, reward.id);
  }
  // kind "evolution" ist oben abgeflossen — hier bleibt "weapon" | "passive".
  return applyOfferToBuild(build, {
    kind: reward.kind,
    id: reward.id,
    name: reward.name,
    description: reward.description,
    level: reward.level,
    isNew: reward.isNew,
    iconColor: reward.iconColor,
  });
}

// ── Level-Up-Dispatch (Progression über der XP-SSOT) ─────────────────────────

/**
 * Ein pendingLevelUp: Angebote ziehen (RNG) und das ERSTE anwenden — die
 * Bot-/autoplay-Referenz (`logic/autoplay.ts` offerScore-Pfad) wählt das
 * erste Angebot; die UI lässt den Spieler wählen. Reine Funktion: gibt den
 * neuen Build zurück und dekrementiert `pendingLevelUps` um 1.
 *
 * (Die XP-Aufnahme selbst ist SSOT `applyXp` aus systems-waves — sie erhöht
 * `pendingLevelUps`; dieses Dispatch löst genau einen davon ein.)
 */
export function applyOneLevelUp(
  build: ProgressionBuild,
  pendingLevelUps: number,
  rng: Rng,
): ProgressionBuild {
  if (pendingLevelUps <= 0) return build;
  const offers = generateOffers(build.weapons, build.passives, rng, 3);
  if (offers.length === 0) return build;
  return applyOfferToBuild(build, offers[0]);
}
