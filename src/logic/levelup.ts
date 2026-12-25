import { PASSIVES } from "../data/passives";
import { WEAPONS } from "../data/weapons";
import { EVOLUTIONS } from "../data/evolutions";
import { weaponDef } from "../data/weaponIds";
import type { EvolutionDef, PassiveId, WeaponId } from "../data/types";
import { MAX_PASSIVE_SLOTS, MAX_WEAPON_SLOTS } from "../config";
import type { Rng } from "./rng";

export interface OwnedItem {
  id: string;
  level: number;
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

/**
 * Einlösbare Evolutionen: Basiswaffe Stufe 8, passendes Powerup ≥ 1,
 * Evolution noch nicht im Slot, Evolution implementiert.
 * Gleiche Regeln wie `evolvableList` in `evolution.ts` (dort ohne Zyklus-Import).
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
 * Reine Angebots-Logik:
 * - maximal 6 Waffen + 6 Powerups,
 * - neue Items nur, wenn ein Slot frei ist,
 * - bereits maxed Items werden nie angeboten (Waffe 8, Powerup 5),
 * - bis zu 3 verschiedene Optionen,
 * - höchstens eine Evolution, nur bei erfüllter Voraussetzung.
 * `includeEvolutions=false` für Truhen: die Truhe vergibt ihre Evolution selbst.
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
