/**
 * Level-up-Kartentexte: Wirkung in EINEM Satz mit Zahl (vorher -> nachher)
 * und Hinweis auf eine moegliche Evolution. Rein, aus den Daten (SSOT).
 */
import { WEAPONS } from "../data/weapons";
import { PASSIVES } from "../data/passives";
import { EVOLUTIONS } from "../data/evolutions";
import { weaponDef } from "../data/weaponIds";
import type { Offer } from "../logic/levelup";
import type { PassiveId, StatMods } from "../data/types";

export interface OfferText {
  iconId: string;
  name: string;
  levelText: string;
  desc: string;
  isEvo: boolean;
  evoHint: string | null;
}

const STAT_LABELS: { key: keyof StatMods; label: string; unit: string; scale?: number }[] = [
  { key: "damagePct", label: "Schaden", unit: " %" },
  { key: "cooldownPct", label: "Abklingzeit", unit: " %" },
  { key: "moveSpeedPct", label: "Bewegungstempo", unit: " %" },
  { key: "pickupRadiusPct", label: "Aufnahmeradius", unit: " %" },
  { key: "areaPct", label: "Fläche", unit: " %" },
  { key: "durationPct", label: "Dauer", unit: " %" },
  { key: "maxHpFlat", label: "Leben", unit: "" },
  { key: "regen", label: "Leben pro Sekunde", unit: "" },
];

function fmt(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r).replace(".", ",");
}

/** Vorzeichen in Karten: Abklingzeit sinkt, wenn cooldownPct steigt. */
function statSign(v: number, key: keyof StatMods): string {
  if (key === "cooldownPct" && v > 0) return `-${fmt(v)}`;
  return v > 0 ? `+${fmt(v)}` : fmt(v);
}

function passiveSentence(id: string, level: number, isNew: boolean): string {
  const def = PASSIVES[id as PassiveId];
  if (!def) return "";
  const cur = def.levels[Math.max(0, Math.min(def.levels.length - 1, level - 1))]?.mods ?? {};
  const prev = level > 1 ? def.levels[Math.min(def.levels.length - 1, level - 2)]?.mods ?? {} : {};
  for (const st of STAT_LABELS) {
    const now = cur[st.key];
    if (typeof now !== "number" || now === 0) continue;
    const before = typeof prev[st.key] === "number" ? (prev[st.key] as number) : 0;
    if (isNew || level <= 1) {
      return `Neu: ${statSign(now, st.key)}${st.unit} ${st.label} auf Stufe 1.`;
    }
    return `${st.label}: ${statSign(before, st.key)}${st.unit} → ${statSign(now, st.key)}${st.unit}.`;
  }
  return def.description;
}

function weaponSentence(id: string, level: number, isNew: boolean): string {
  const def = WEAPONS[id as keyof typeof WEAPONS] ?? weaponDef(id);
  if (!def || !("levels" in def) || !Array.isArray(def.levels)) {
    const evo = EVOLUTIONS.find((e) => e.id === id);
    return evo ? evo.effect : "";
  }
  const cur = def.levels[Math.max(0, Math.min(def.levels.length - 1, level - 1))];
  const prev = level > 1 ? def.levels[Math.max(0, Math.min(def.levels.length - 1, level - 2))] : null;
  if (!cur) return "";
  if (!prev || isNew) {
    const parts: string[] = [];
    if (typeof cur.count === "number") parts.push(`${cur.count} ${cur.count === 1 ? "Geschoss" : "Geschosse"}`);
    if (typeof cur.damage === "number") parts.push(`${cur.damage} Schaden`);
    if (typeof cur.cooldown === "number") parts.push(`alle ${fmt(cur.cooldown)} s`);
    if (typeof cur.radius === "number") parts.push(`Radius ${cur.radius}`);
    return parts.length > 0 ? `Neu: ${parts.join(", ")}.` : def.description;
  }
  // Geaenderte Werte: erst Anzahl/Flaeche/Kontrolle, dann Schaden/Tempo.
  const bits: string[] = [];
  if (cur.count !== prev.count && typeof cur.count === "number" && typeof prev.count === "number") {
    bits.push(`Geschosse ${prev.count} → ${cur.count}`);
  }
  if (typeof cur.radius === "number" && typeof prev.radius === "number" && cur.radius !== prev.radius) {
    bits.push(`Radius ${prev.radius} → ${cur.radius}`);
  }
  if (typeof cur.pierce === "number" && typeof prev.pierce === "number" && cur.pierce !== prev.pierce) {
    bits.push(`Durchschlag ${prev.pierce} → ${cur.pierce}`);
  }
  if (typeof cur.chain === "number" && typeof prev.chain === "number" && cur.chain !== prev.chain) {
    bits.push(`Kette ${prev.chain} → ${cur.chain}`);
  }
  if (typeof cur.slow === "number" && typeof prev.slow === "number" && cur.slow !== prev.slow) {
    bits.push(`Verlangsamung ${Math.round(prev.slow * 100)} % → ${Math.round(cur.slow * 100)} %`);
  }
  if (typeof cur.damage === "number" && typeof prev.damage === "number" && cur.damage !== prev.damage) {
    bits.push(`Schaden ${prev.damage} → ${cur.damage}`);
  }
  if (typeof cur.cooldown === "number" && typeof prev.cooldown === "number" && cur.cooldown !== prev.cooldown) {
    bits.push(`Takt ${fmt(prev.cooldown)} s → ${fmt(cur.cooldown)} s`);
  }
  if (bits.length === 0) return def.description;
  return `${bits.slice(0, 2).join(", ")}.`;
}

export function evolutionHintFor(offer: Offer): string | null {
  const evo = EVOLUTIONS.find((e) => e.id === offer.id);
  if (evo) {
    const base = weaponDef(evo.baseWeapon)?.name ?? evo.baseWeapon;
    const passive = PASSIVES[evo.passive as PassiveId]?.name ?? evo.passive;
    return `Evolution aus ${base} + ${passive}`;
  }
  const possible = EVOLUTIONS.find((e) => e.baseWeapon === offer.id || e.passive === offer.id);
  if (!possible) return null;
  if (possible.baseWeapon === offer.id) {
    const passive = PASSIVES[possible.passive as PassiveId]?.name ?? possible.passive;
    return `Mögliche Evolution: ${possible.name} (${passive})`;
  }
  const base = weaponDef(possible.baseWeapon)?.name ?? possible.baseWeapon;
  return `Mögliche Evolution: ${possible.name} (${base} auf Stufe 8)`;
}

export function offerText(offer: Offer): OfferText {
  const isEvo = EVOLUTIONS.some((e) => e.id === offer.id);
  const levelText = isEvo
    ? "Evolution"
    : offer.isNew ? "Neu" : `Stufe ${offer.level - 1} → ${offer.level}`;
  const desc = offer.kind === "passive"
    ? passiveSentence(offer.id, offer.level, offer.isNew)
    : isEvo
      ? (EVOLUTIONS.find((e) => e.id === offer.id)?.effect ?? offer.description)
      : weaponSentence(offer.id, offer.level, offer.isNew);
  return {
    iconId: offer.id,
    name: offer.name,
    levelText,
    desc: desc || offer.description,
    isEvo,
    evoHint: evolutionHintFor(offer),
  };
}
