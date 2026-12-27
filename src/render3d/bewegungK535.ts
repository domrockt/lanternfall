/**
 * K535 (ANIMATION): artspezifische Angriffs- und Todes-Bewegung als reine
 * Daten/Formeln. Die Werte gehen als Uniforms in den VAT-Vertex-Shader
 * (keine Clip-/Modellwechsel, kein Schaden, kein Tempo, kein Licht, keine
 * Kamera). Alle Angriffswerte sind bei t=0 und t=1 null, damit die
 * Uebergaenge Laufen<->Angriff<->Treffer<->Tod weich bleiben.
 */

export interface ArtMotion {
  /** Ausholen: Rueckenlehnen (rad), Anheben, Stauchen (y), Breiter (xz). */
  back: number;
  rise: number;
  crouch: number;
  widen: number;
  /** Schlag: Vorbeugen (rad), Vorstoss, Absinken, Sprungbogen (in H). */
  lean: number;
  lunge: number;
  drop: number;
  hop: number;
  /** Drehung um Y (rad), seitlicher Bogen, Handgluehen 0..1, Stoff-Nachzug. */
  twist: number;
  arc: number;
  glow: number;
  trail: number;
  /** K535b: Koerperteile bewegen (Anteil der Koerperhoehe):
   *  arm = Arme heben/schlagen, head = Kopf zurueck/vor, bend = Rumpf beugen. */
  arm: number;
  head: number;
  bend: number;
  /** Sonderform im Shader: 0 allgemein, 1 Golem, 2 Ritter, 3 Hexe, 4 Kultist,
   *  5 Vogelscheuche, 6 Kroete, 7 Spinne, 8 Schleim, 9 Geist, 10 Baumwesen. */
  kind: number;
}

const BASE: ArtMotion = {
  back: 0.08, rise: 0.02, crouch: 0.03, widen: 0.015,
  lean: 0.14, lunge: 0.08, drop: 0.02, hop: 0.0,
  twist: 0.08, arc: 0.0, glow: 0, trail: 0.0, arm: 0.24, head: 0.12, bend: 0.10, kind: 0,
};

const m = (p: Partial<ArtMotion>): ArtMotion => ({ ...BASE, ...p });

/** Je Art eine eigene Angriffsform. Die zehn schwaechsten Arten (K535) haben
 *  eigene Sonderformen; die uebrigen behalten eine passende Familienform. */
export const ART_MOTION: Readonly<Record<string, ArtMotion>> = {
  // Golem: schwer, hebt sich im Ausholen, Schlag von oben auf den Boden.
  golem: m({ back: 0.14, rise: 0.06, crouch: 0.03, widen: 0.02, lean: 0.20, lunge: 0.08, drop: 0.05, hop: 0.0, twist: 0.04, kind: 1 }),
  abom: m({ back: 0.12, rise: 0.06, crouch: 0.05, widen: 0.02, lean: 0.20, lunge: 0.09, drop: 0.07, hop: 0.05, arm: 0.48, head: 0.17, bend: 0.22, kind: 1 }),
  // Ritter: Schwert zieht einen Bogen, Schild/Stoss nach vorn.
  knight: m({ back: 0.08, rise: 0.02, crouch: 0.015, widen: 0.0, lean: 0.12, lunge: 0.12, drop: 0.015, twist: 0.75, arc: 0.16, kind: 2 }),
  // Hexe: sammelt Licht in den Haenden (Gluehen), wirft nach vorn.
  witchling: m({ back: 0.07, rise: 0.03, crouch: 0.05, widen: 0.02, lean: 0.12, lunge: 0.08, drop: 0.0, twist: 0.15, glow: 0.65, trail: 0.02, kind: 3 }),
  // Kultist: hebt beide Arme (aufrichten + Gluehen), Sprung mit Messer.
  cultist: m({ back: 0.10, rise: 0.10, crouch: 0.03, widen: 0.0, lean: 0.14, lunge: 0.12, drop: 0.02, hop: 0.24, twist: 0.08, glow: 0.30, trail: 0.03, kind: 4 }),
  // Vogelscheuche: haengt still, springt dann ruckartig los.
  scarecrow: m({ back: 0.03, rise: 0.01, crouch: 0.0, widen: 0.0, lean: 0.24, lunge: 0.20, drop: 0.0, hop: 0.10, twist: 0.40, arc: 0.08, trail: 0.04, kind: 5 }),
  // Kroete: hockt, blaeht sich auf, huepft.
  toad: m({ back: 0.04, rise: 0.0, crouch: 0.20, widen: 0.16, lean: 0.06, lunge: 0.16, drop: 0.03, hop: 0.46, twist: 0.0, arm: 0.30, head: 0.12, kind: 6 }),
  // Spinne: hastet, haelt an (Ducken), springt.
  spider: m({ back: 0.06, rise: 0.04, crouch: 0.12, widen: 0.03, lean: 0.13, lunge: 0.32, drop: 0.03, hop: 0.34, twist: 0.0, arm: 0.30, head: 0.12, kind: 7 }),
  centipede: m({ back: 0.05, rise: 0.03, crouch: 0.08, widen: 0.02, lean: 0.12, lunge: 0.18, drop: 0.015, hop: 0.16, twist: 0.0, arm: 0.30, head: 0.12, kind: 7 }),
  // Schleim: zieht sich zusammen (schmal/kompakt), streckt sich nach vorn.
  slime: m({ back: 0.0, rise: 0.015, crouch: 0.18, widen: -0.12, lean: 0.06, lunge: 0.18, drop: 0.04, hop: 0.04, twist: 0.0, kind: 8 }),
  mudling: m({ back: 0.04, rise: 0.025, crouch: 0.14, widen: -0.08, lean: 0.10, lunge: 0.16, drop: 0.03, hop: 0.22, arm: 0.36, head: 0.16, bend: 0.14, kind: 8 }),
  // Geist/Banshee: gleiten durch die Figur hindurch, Stoff zieht nach.
  banshee: m({ back: 0.05, rise: 0.04, crouch: 0.0, widen: 0.015, lean: 0.20, lunge: 0.36, drop: 0.0, hop: 0.03, twist: 0.0, arc: 0.07, glow: 0.10, trail: 0.22, kind: 9 }),
  wraith: m({ back: 0.06, rise: 0.05, crouch: 0.0, widen: 0.015, lean: 0.19, lunge: 0.30, drop: 0.0, hop: 0.08, twist: 0.0, arc: 0.08, glow: 0.10, trail: 0.22, arm: 0.42, head: 0.12, bend: 0.14, kind: 9 }),
  wisp: m({ back: 0.04, rise: 0.07, crouch: 0.0, widen: 0.015, lean: 0.16, lunge: 0.30, drop: 0.0, hop: 0.16, arc: 0.07, glow: 0.55, trail: 0.16, arm: 0.32, head: 0.16, kind: 9 }),
  voidcaller: m({ back: 0.06, rise: 0.045, crouch: 0.0, widen: 0.015, lean: 0.17, lunge: 0.28, drop: 0.0, hop: 0.12, glow: 0.20, trail: 0.18, arm: 0.40, head: 0.16, bend: 0.14, kind: 9 }),
  horror: m({ back: 0.05, rise: 0.04, crouch: 0.03, widen: 0.03, lean: 0.15, lunge: 0.20, drop: 0.02, hop: 0.06, twist: 0.22, glow: 0.14, trail: 0.16, arm: 0.46, head: 0.20, bend: 0.20, kind: 9 }),
  // Baumwesen: Wurzeln, langsames Drehen, Astpeitsche.
  treant: m({ back: 0.06, rise: 0.02, crouch: 0.03, widen: 0.015, lean: 0.16, lunge: 0.06, drop: 0.04, hop: 0.0, twist: 0.55, arc: 0.07, trail: 0.03, kind: 10 }),
  // Uebrige Arten: eigene Familienstufe, damit keine Art wie die andere schlaegt.
  skeleton: m({ back: 0.09, rise: 0.03, lean: 0.15, lunge: 0.10, hop: 0.14, twist: 0.14, arm: 0.38, head: 0.16, bend: 0.14 }),
  bogzombie: m({ back: 0.07, rise: 0.025, crouch: 0.04, lean: 0.15, lunge: 0.12, hop: 0.10, twist: 0.07, arm: 0.34, head: 0.22, bend: 0.13 }),
  ghoul: m({ back: 0.08, rise: 0.05, crouch: 0.09, lean: 0.16, lunge: 0.18, hop: 0.22, twist: 0.10, arm: 0.40, head: 0.17, bend: 0.17 }),
  imp: m({ back: 0.07, rise: 0.04, crouch: 0.10, lean: 0.14, lunge: 0.15, hop: 0.42, twist: 0.14, arm: 0.36, head: 0.14, bend: 0.12 }),
  bomber: m({ back: 0.08, rise: 0.03, crouch: 0.05, lean: 0.15, lunge: 0.16, hop: 0.22, twist: 0.20, arm: 0.36, head: 0.18 }),
  lich: m({ back: 0.09, rise: 0.04, lean: 0.13, lunge: 0.10, hop: 0.06, twist: 0.16, glow: 0.42, arm: 0.44, head: 0.15, bend: 0.10 }),
  wolf: m({ back: 0.08, rise: 0.03, crouch: 0.09, lean: 0.17, lunge: 0.20, hop: 0.30, arm: 0.38, head: 0.20, bend: 0.16 }),
  bog_rat: m({ back: 0.05, rise: 0.02, crouch: 0.08, lean: 0.13, lunge: 0.20, hop: 0.28, arm: 0.38, head: 0.20, bend: 0.14 }),
  bat: m({ back: 0.06, rise: 0.04, lean: 0.16, lunge: 0.14, hop: 0.18, arm: 0.44, head: 0.12 }),
  crow: m({ back: 0.06, rise: 0.04, lean: 0.16, lunge: 0.16, hop: 0.18, arm: 0.44, head: 0.12 }),
  harpy: m({ back: 0.07, rise: 0.04, lean: 0.18, lunge: 0.16, hop: 0.14, arm: 0.44, head: 0.14 }),
  gargoyle: m({ back: 0.08, rise: 0.05, lean: 0.20, lunge: 0.16, drop: 0.05, hop: 0.16, arm: 0.44, head: 0.16 }),
  reaper_bat: m({ back: 0.07, rise: 0.04, lean: 0.18, lunge: 0.18, hop: 0.18, twist: 0.14, arm: 0.44, head: 0.12 }),
};

export const ART_DEFAULT: ArtMotion = { ...BASE };

export function artMotionFor(id: string): ArtMotion {
  return ART_MOTION[id] ?? ART_DEFAULT;
}

/** Todesart je Art: 0 stuerzt vornueber, 1 nach hinten geworfen,
 *  2 zerfaellt, 3 loest sich in Rauch auf. */
export const DEATH_VARIANT: Readonly<Record<string, number>> = {
  // stuerzt vornueber (schwer/aufrecht)
  skeleton: 0, bogzombie: 0, ghoul: 0, cultist: 0, knight: 0, golem: 0,
  abom: 0, lich: 0, treant: 0, witchling: 0, bomber: 0, imp: 0, harpy: 0,
  // nach hinten geworfen (leicht/schnell)
  bog_rat: 1, wolf: 1, bat: 1, crow: 1, reaper_bat: 1, scarecrow: 1, toad: 1, centipede: 1,
  // zerfaellt (Stein/Chitin/Schleim)
  spider: 2, slime: 2, mudling: 2, gargoyle: 2,
  // loest sich in Rauch auf (Geister/Schweber)
  wisp: 3, banshee: 3, wraith: 3, horror: 3, voidcaller: 3,
};

export function deathVariantFor(id: string): number {
  return DEATH_VARIANT[id] ?? 0;
}

/** Waffenart fuer den Tod: 0 neutral, 1 Feuer verkohlt, 2 Frost zersplittert,
 *  3 Blitz zuckt. */
export function deathKindForWeapon(weaponId: string | null | undefined): number {
  switch (weaponId) {
    case "ember": case "phoenix": return 1;
    case "frost": case "eternal_winter": return 2;
    case "storm": case "thunder_seal": return 3;
    default: return 0;
  }
}

/** Kodierung fuer den Shader: 0 = lebt; sonst 1 + element*10 + variante.
 *  Frost zersplittert immer (Variante 2), Blitz/Feuer behalten die Artform. */
export function deathCodeFor(id: string, element: number): number {
  const e = element === 1 || element === 2 || element === 3 ? element : 0;
  const v = e === 2 ? 2 : deathVariantFor(id);
  return 1 + e * 10 + v;
}

export interface AttackPose {
  wind: number;
  strike: number;
  hopArc: number;
  glow: number;
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Angriffskurven je Art (identisch zur Shader-Formel; fuer Tests/Waechter). */
export function k535AttackPose(id: string, tRaw: number): AttackPose {
  const p = artMotionFor(id);
  const t = clamp01(tRaw);
  let wind = smooth(0, 0.28, t) * (1 - smooth(0.34, 0.46, t));
  let strike = smooth(0.36, 0.52, t) * (1 - smooth(0.74, 1.0, t));
  if (p.kind === 5) {
    wind = smooth(0, 0.05, t) * (1 - smooth(0.32, 0.38, t)) * 0.25;
    strike = smooth(0.40, 0.46, t) * (1 - smooth(0.78, 1.0, t));
  } else if (p.kind === 6 || p.kind === 7) {
    strike = smooth(0.36, 0.50, t) * (1 - smooth(0.78, 1.0, t));
  } else if (p.kind === 8) {
    strike = smooth(0.36, 0.55, t) * (1 - smooth(0.76, 1.0, t));
  } else if (p.kind === 10) {
    wind = smooth(0, 0.42, t) * (1 - smooth(0.44, 0.55, t));
    strike = smooth(0.44, 0.62, t) * (1 - smooth(0.80, 1.0, t));
  }
  const hopArc = Math.sin(Math.PI * clamp01((t - 0.34) / 0.34));
  const glow = p.kind === 3
    ? (wind * 0.85 + strike * 0.55)
    : p.kind === 4
      ? (wind * 0.55 + strike * 0.35)
      : (wind * 0.4 + strike * 0.25);
  return { wind, strike, hopArc, glow };
}

/** Todeskurve (Anteil 0..1) je Variante: alle bei p=0 null, bei p=1 gesetzt. */
export function k535DeathAmount(variant: number, pRaw: number): number {
  const p = clamp01(pRaw);
  switch (variant) {
    case 1: return p * p;
    case 2: return smooth(0.05, 0.85, p);
    case 3: return smooth(0.0, 0.9, p);
    default: return p * p;
  }
}


/** K535b: verbindliche Zeiten/Mengen der Waffen-Tode (Sekunden, Stuecke). */
export const K535_FIRE_CHAR_S = 0.4;
export const K535_FROST_RIGID_S = 0.2;
export const K535_FROST_PIECES_MIN = 8;
export const K535_FROST_PIECES_MAX = 14;
export const K535_SMOKE_PLUME_S = 0.8;
export const K535_LIGHTNING_TWITCHES = 4;
export const K535_CENTIPEDE_LENGTH_M = 1.4;

export function k535FireChar(ageS: number): number {
  const t = Math.max(0, Math.min(1, ageS / K535_FIRE_CHAR_S));
  return t * t * (3 - 2 * t);
}

export function k535FrostShatter(ageS: number): number {
  return Math.max(0, ageS - K535_FROST_RIGID_S);
}

/** Vier kurze Zuckungen (0..1) fuer den Blitztod. */
export function k535LightningTwitch(ageS: number): number {
  const centers = [0.06, 0.17, 0.29, 0.41];
  let v = 0;
  for (let i = 0; i < centers.length; i++) {
    const d = Math.abs(ageS - centers[i]) / 0.045;
    if (d < 1) v = Math.max(v, 1 - d * d * (3 - 2 * d));
  }
  return v;
}
