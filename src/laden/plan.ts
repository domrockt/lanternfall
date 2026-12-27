/**
 * Ladeplan aus den ECHTEN Wellendaten der Simulation (keine Handliste).
 *
 * Startpaket: Boden, Himmel, Friedhof um den Start, gewaehlte Figur, alle
 * Gegner, die laut Wellendaten in den ersten 90 s kommen, Startwaffe, HUD.
 * Alles andere (Bosse, spaetere Gegner) ist spaetestens 45 s vor dem ersten
 * moeglichen Auftritt fertig.
 */
import { ENEMY_LIST } from "../data/enemies";
import { BOSSES } from "../data/bosses";
import { CHARACTERS } from "../data/characters";
import { earlyGameMixForMinute, waveForMinute, WAVES } from "../data/waves";
import { FULL_GAME_START_GROUP } from "../logic/game-rules";
import type { CharacterId } from "../data/types";

export const START_FENSTER_S = 90;
export const VORLAUF_S = 45;

export type PlanArt = "gegner" | "boss" | "held";

export interface PlanEintrag {
  id: string;
  art: PlanArt;
  /** Frueheste Spielzeit (s), zu der der Eintrag auftreten kann. */
  ersteS: number;
  /** Ab dieser Spielzeit muss der Eintrag bereit sein. */
  bereitAbS: number;
  /** Im Startpaket (sofort vor dem Level noetig). */
  start: boolean;
}

export interface LadePlan {
  seed: number;
  charakter: CharacterId;
  startwaffe: string;
  eintraege: PlanEintrag[];
  start: PlanEintrag[];
}

/** Frueheste moegliche Auftrittszeit je Gegner-ID aus den echten Wellendaten. */
export function ersterAuftrittGegner(): Map<string, number> {
  const erste = new Map<string, number>();
  const merke = (id: string, s: number): void => {
    const alt = erste.get(id);
    if (alt === undefined || s < alt) erste.set(id, s);
  };
  // Startgruppe des vollstaendigen Spiels (simSource FULL_GAME_START_GROUP).
  for (const id of FULL_GAME_START_GROUP) merke(id, 0);
  for (let minute = 0; minute < WAVES.length; minute++) {
    const s = minute * 60;
    const early = earlyGameMixForMinute(minute);
    for (const [id, w] of Object.entries(early)) {
      if ((w ?? 0) > 0) merke(id, s);
    }
    // Spezialwelle und Elite-Paket am Minutenrand nutzen waveForMinute(minute).mix.
    const wave = waveForMinute(minute);
    if (wave.special || wave.elitePack) {
      for (const [id, w] of Object.entries(wave.mix)) {
        if ((w ?? 0) > 0) merke(id, s);
      }
    }
  }
  // Jeder Gegner der Daten muss einen Auftritt haben; fehlt einer, ist die
  // Wellenquelle unvollstaendig -> sofort sichtbar machen.
  for (const e of ENEMY_LIST) {
    if (!erste.has(e.id)) throw new Error(`Wellendaten ohne Auftritt fuer ${e.id}`);
  }
  return erste;
}

export function ladePlan(opts: { seed?: number; character?: CharacterId; alles?: boolean; fruehTier0?: boolean } = {}): LadePlan {
  const seed = opts.seed ?? 90210;
  const character: CharacterId = opts.character === "kael" ? "kael" : "mira";
  const ersteGegner = ersterAuftrittGegner();
  // Probe-/Nicht-fullGame-Pfad (z. B. ?sim=bind ohne full=1) nutzt ab t=0
  // die volle Tier-0-Mischung; diese Gegner gehoeren dann ins Startpaket.
  if (opts.fruehTier0 === true) {
    for (const e of ENEMY_LIST) if (e.tier === 0) ersteGegner.set(e.id, 0);
  }
  const eintraege: PlanEintrag[] = [];
  const alle = opts.alles === true;
  const add = (id: string, art: PlanArt, ersteS: number): void => {
    const start = alle || ersteS <= START_FENSTER_S;
    eintraege.push({
      id, art, ersteS,
      bereitAbS: start ? 0 : Math.max(0, ersteS - VORLAUF_S),
      start,
    });
  };
  for (const e of ENEMY_LIST) {
    add(e.id, "gegner", ersteGegner.get(e.id) ?? 0);
  }
  for (const b of BOSSES) {
    add(b.id, "boss", b.atSecond);
  }
  add(character, "held", 0);
  eintraege.sort((a, b) => a.bereitAbS - b.bereitAbS || a.ersteS - b.ersteS || a.id.localeCompare(b.id));
  return {
    seed,
    charakter: character,
    startwaffe: CHARACTERS[character].startWeapon,
    eintraege,
    start: eintraege.filter((e) => e.start),
  };
}

/** Eintraege, die bis zur Spielzeit tS bereit sein muessen. */
export function faelligeEintraege(plan: LadePlan, tS: number): PlanEintrag[] {
  return plan.eintraege.filter((e) => e.bereitAbS <= tS);
}

/** Eintraege, deren erster moeglicher Auftritt bis tS liegt (fuer Tests/Belege). */
export function auftretendeEintraege(plan: LadePlan, tS: number): PlanEintrag[] {
  return plan.eintraege.filter((e) => e.ersteS <= tS);
}

export function startIds(plan: LadePlan): { gegner: string[]; boss: string[]; held: string[] } {
  const gegner: string[] = [];
  const boss: string[] = [];
  const held: string[] = [];
  for (const e of plan.start) {
    if (e.art === "gegner") gegner.push(e.id);
    else if (e.art === "boss") boss.push(e.id);
    else held.push(e.id);
  }
  return { gegner, boss, held };
}
