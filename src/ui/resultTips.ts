/**
 * "Was beim naechsten Mal hilft": kurze, konkrete Tipps fuer den Ergebnis-
 * Bildschirm. Rein und ohne DOM, damit die Regeln testbar bleiben.
 */
export interface ResultTipInput {
  victory: boolean;
  time: number;
  kills: number;
  level: number;
  weaponCount: number;
  passiveCount: number;
  hasEvolution: boolean;
  /** Schaden nach Quelle (z. B. contact, projectile, hazard) oder leer. */
  damageTakenBySource: Record<string, number>;
  hp: number;
  maxHp: number;
}

export function buildResultTips(input: ResultTipInput): string[] {
  const tips: string[] = [];
  const time = Number.isFinite(input.time) ? Math.max(0, input.time) : 0;
  const hpRatio = input.maxHp > 0 ? input.hp / input.maxHp : 0;

  if (input.victory) {
    tips.push("Stark gespielt. Probiere beim nächsten Mal die andere Figur oder eine neue Waffenkombination.");
  } else {
    const contact = input.damageTakenBySource.contact ?? 0;
    const total = Object.values(input.damageTakenBySource).reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0);
    const contactShare = total > 0 ? contact / total : 0;
    if (contactShare >= 0.35 || (total > 0 && contact >= total * 0.35)) {
      tips.push("Bleib in Bewegung und lauf Bogen um Gegner, statt mitten durch sie hindurch.");
    } else if (hpRatio < 0.2) {
      tips.push("Halte dein Leben hoch: Das Eisenherz bringt zusätzlich Leben und Regeneration.");
    } else {
      tips.push("Weiche Angriffen früher aus und halte dir eine offene Lücke zum Ausweichen.");
    }
  }

  if (input.weaponCount < 2 && time > 60) {
    tips.push("Nimm früh eine zweite Waffe mit: Mehr Fläche schützt dich vor Einkesselung.");
  } else if (input.passiveCount === 0 && time > 90) {
    tips.push("Ein Powerup wie Windstiefel oder Wetzstein stärkt deinen ganzen Bauplan.");
  }

  if (!input.hasEvolution && input.level >= 6) {
    tips.push("Bringe eine Waffe auf Stufe 8 und nimm das passende Powerup, dann winkt eine Evolution.");
  }

  if (input.level < 4 && time > 120) {
    tips.push("Sammle Erfahrungskristalle sofort ein; das Magnetamulett zieht sie zu dir.");
  }

  return tips.slice(0, 3);
}
