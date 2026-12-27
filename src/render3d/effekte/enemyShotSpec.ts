/**
 * K314 (EFFEKTE): reine Daten und Helfer fuer sichtbare Gegner-/Boss-Geschosse.
 *
 * Kein three-/phaser-Import: simSource.ts (Spawn-Ursprung) und die Render-
 * Ebene (enemyShots.ts) lesen dieselbe Tabelle. Die Optik folgt der v2-Familie
 * (spit/bone/shadow/fire, shotTextureKeyFor in logic/bosses.ts), ist aber als
 * raeumliches, helles 3D-Objekt fuer die 50-Grad-Spielkamera ausgelegt.
 */
import { PX_PER_METER } from "../../sim/units";

export const ENEMY_SHOT_KIND = {
  spit: 0,
  bone: 1,
  shadow: 2,
  fire: 3,
} as const;
export type EnemyShotKind = keyof typeof ENEMY_SHOT_KIND;
export const ENEMY_SHOT_KINDS: readonly EnemyShotKind[] = ["spit", "bone", "shadow", "fire"];

export type EnemyShotShape = "glob" | "bone" | "halo" | "flame";
export type EnemyShotAnchor = "mouth" | "hand" | "eye" | "bone";

export interface EnemyShotVisualSpec {
  kind: EnemyShotKind;
  shape: EnemyShotShape;
  /** Lineare Koerperfarben (dunkel, unter Miras Laterne; lit statt Leuchtzeichen). */
  core: readonly [number, number, number];
  glow: readonly [number, number, number];
  rim: readonly [number, number, number];
  /** Sichtbare Groesse des Kerns (Meter Durchmesser/Laenge). */
  sizeM: number;
  /** Glut-Huelle relativ zum Kern (nur weicher Rauch/Schein, kein Leuchtball). */
  glowScale: number;
  /** Flughoehe ueber Grund (Meter). */
  flightHeightM: number;
  /** Impact: Dauer (s), Radius (m), Funkenzahl (PC; Tablet skaliert). */
  impactLifeS: number;
  impactRadiusM: number;
  impactSparks: number;
  /** Rollgeschwindigkeit um die Flugachse (rad/s). */
  spin: number;
  /** Rauheit des koerperlichen Materials (MeshStandardMaterial). */
  roughness: number;
  /** Eigene Glut nur beim Feuer (0 = kein Emissive, echte Beleuchtung traegt). */
  emissive: number;
  /** Weicher Schweif/Rauch (Farbe linear, Deckkraft). */
  smoke: readonly [number, number, number];
  smokePeak: number;
  /** Licht aus dem Lichter-Vorrat (Farbe, Staerke cd, Reichweite m, Vorrang). */
  lightColor: number;
  lightStrength: number;
  lightRange: number;
  lightPriority: number;
}

/**
 * Helle Kernfarben (linear, absichtlich > 1 fuer Bloom): jede Art ist im
 * dunklen Friedhof klar heller als Boden/Gegner und von den anderen Arten
 * ueber Farbe UND Form unterscheidbar.
 */
export const ENEMY_SHOT_SPECS: Readonly<Record<EnemyShotKind, EnemyShotVisualSpec>> = {
  // Gift: dunkler mooriger Klumpen mit Schweif (kein neonheller Ball).
  spit: {
    kind: "spit",
    shape: "glob",
    core: [0.095, 0.195, 0.052],
    glow: [0.045, 0.095, 0.025],
    rim: [0.014, 0.030, 0.009],
    sizeM: 0.54,
    glowScale: 1.85,
    flightHeightM: 0.55,
    impactLifeS: 0.30,
    impactRadiusM: 0.46,
    impactSparks: 10,
    spin: 2.6,
    roughness: 0.28,
    emissive: 0,
    smoke: [0.070, 0.115, 0.040],
    smokePeak: 0.50,
    lightColor: 0x4f8a3a,
    lightStrength: 0.75,
    lightRange: 1.8,
    lightPriority: 0.35,
  },
  // Knochen: Splitter (kein reinweisses Kreuz), ocker-beige, scharfkantig.
  bone: {
    kind: "bone",
    shape: "bone",
    core: [0.34, 0.285, 0.18],
    glow: [0.15, 0.122, 0.075],
    rim: [0.11, 0.088, 0.055],
    sizeM: 0.64,
    glowScale: 1.55,
    flightHeightM: 1.02,
    impactLifeS: 0.30,
    impactRadiusM: 0.44,
    impactSparks: 12,
    spin: 7.5,
    roughness: 0.52,
    emissive: 0,
    smoke: [0.18, 0.16, 0.125],
    smokePeak: 0.42,
    lightColor: 0xd8c49a,
    lightStrength: 1.5,
    lightRange: 2.4,
    lightPriority: 0.25,
  },
  // Fluch: dunkle violette Wolke (kein heller Halo/Ring).
  shadow: {
    kind: "shadow",
    shape: "halo",
    core: [0.090, 0.072, 0.145],
    glow: [0.060, 0.048, 0.105],
    rim: [0.020, 0.016, 0.036],
    sizeM: 0.78,
    glowScale: 2.05,
    flightHeightM: 1.15,
    impactLifeS: 0.34,
    impactRadiusM: 0.52,
    impactSparks: 9,
    spin: 2.0,
    roughness: 0.88,
    emissive: 0,
    smoke: [0.070, 0.058, 0.105],
    smokePeak: 0.62,
    lightColor: 0x7a78c0,
    lightStrength: 1.4,
    lightRange: 2.4,
    lightPriority: 0.22,
  },
  // Glut: dunkler Glutklumpen mit Schweif, warm aber unter der Laterne.
  fire: {
    kind: "fire",
    shape: "flame",
    core: [0.64, 0.235, 0.058],
    glow: [0.27, 0.085, 0.020],
    rim: [0.12, 0.036, 0.010],
    sizeM: 0.56,
    glowScale: 1.80,
    flightHeightM: 0.95,
    impactLifeS: 0.32,
    impactRadiusM: 0.50,
    impactSparks: 12,
    spin: 0,
    roughness: 0.42,
    emissive: 0.65,
    smoke: [0.09, 0.072, 0.058],
    smokePeak: 0.46,
    lightColor: 0xff9a4a,
    lightStrength: 2.8,
    lightRange: 3.6,
    lightPriority: 0.75,
  },
};

export interface EnemyShotOriginSpec {
  kind: EnemyShotKind;
  anchor: EnemyShotAnchor;
  /** Versatz vor der Gegnermitte entlang Schussrichtung (Meter). */
  forwardM: number;
  /** Seitlicher Versatz (Meter, rechts der Schussrichtung). */
  sideM: number;
  /** Hoehe ueber Grund am Ursprung = Flughoehe (Meter). */
  heightM: number;
}

/** Spiegelt shotTextureKeyFor (v2): ranged-Tier 0/1/3/4 -> spit/bone/shadow/fire. */
export function enemyShotKindForRangedTier(tier: number): EnemyShotKind {
  if (tier >= 4) return "fire";
  if (tier >= 3) return "shadow";
  if (tier >= 1) return "bone";
  return "spit";
}

/**
 * Ursprung je Gegnertyp: Hand (Witchling/Lich), Mund (Kröte/Horror) oder
 * Knochen (Bosse) — nie die Koerpermitte.
 */
export function enemyShotForEnemy(def: { id: string; archetype: string; tier: number }): EnemyShotOriginSpec {
  switch (def.id) {
    case "toad":
      return { kind: "spit", anchor: "mouth", forwardM: 0.55, sideM: 0, heightM: 0.48 };
    case "witchling":
      return { kind: "bone", anchor: "hand", forwardM: 0.46, sideM: 0.18, heightM: 1.02 };
    case "lich":
      return { kind: "shadow", anchor: "hand", forwardM: 0.52, sideM: 0.20, heightM: 1.28 };
    case "horror":
      return { kind: "fire", anchor: "eye", forwardM: 0.62, sideM: 0, heightM: 1.18 };
    default:
      break;
  }
  if (def.archetype === "summoner") {
    return { kind: "shadow", anchor: "hand", forwardM: 0.52, sideM: 0.20, heightM: 1.18 };
  }
  const kind = enemyShotKindForRangedTier(def.tier);
  if (kind === "spit") return { kind, anchor: "mouth", forwardM: 0.50, sideM: 0, heightM: 0.58 };
  if (kind === "fire") return { kind, anchor: "eye", forwardM: 0.58, sideM: 0, heightM: 1.08 };
  return { kind, anchor: "hand", forwardM: 0.48, sideM: 0.18, heightM: 1.08 };
}

/** Boss-Geschosse (bone_boomerang): Knochenhand des Bosses, nicht die Mitte. */
export function enemyShotForBoss(bossId: string): EnemyShotOriginSpec {
  switch (bossId) {
    case "bone_lord":
      return { kind: "bone", anchor: "bone", forwardM: 0.95, sideM: 0.34, heightM: 1.38 };
    case "hollow_king":
      return { kind: "bone", anchor: "bone", forwardM: 1.02, sideM: 0.34, heightM: 1.62 };
    default:
      return { kind: "bone", anchor: "bone", forwardM: 0.90, sideM: 0.30, heightM: 1.35 };
  }
}

/**
 * Ursprung in Sim-Pixeln (x/y-Ebene) aus Koerpermitte + Blick-/Schussrichtung.
 * Allokiert nur beim Spawn (kein Hot-Path).
 */
export function enemyShotOriginPx(
  origin: EnemyShotOriginSpec,
  x: number, y: number, dirX: number, dirY: number,
): { x: number; y: number } {
  const len = Math.hypot(dirX, dirY) || 1;
  const dx = dirX / len;
  const dy = dirY / len;
  // Rechts der Schussrichtung in der XZ-Ebene.
  const sx = -dy;
  const sy = dx;
  return {
    x: x + (dx * origin.forwardM + sx * origin.sideM) * PX_PER_METER,
    y: y + (dy * origin.forwardM + sy * origin.sideM) * PX_PER_METER,
  };
}

export interface EnemyShotTier {
  readonly name: "pc" | "tablet";
  readonly maxSparks: number;
  readonly maxImpacts: number;
  readonly trailRate: number;
  readonly launchSparks: number;
  readonly impactSparks: number;
}

export const ENEMY_SHOT_TIERS: Readonly<Record<"pc" | "tablet", EnemyShotTier>> = {
  pc: { name: "pc", maxSparks: 360, maxImpacts: 32, trailRate: 10, launchSparks: 5, impactSparks: 1.0 },
  tablet: { name: "tablet", maxSparks: 160, maxImpacts: 20, trailRate: 6, launchSparks: 3, impactSparks: 0.55 },
};

export function enemyShotTier(tablet: boolean): EnemyShotTier {
  return tablet ? ENEMY_SHOT_TIERS.tablet : ENEMY_SHOT_TIERS.pc;
}

/** Form-Signatur (PC/Tablet gleich; nur Partikelzahlen unterscheiden sich). */
export function enemyShotShapeSignature(): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {
    spatial3d: true,
    billboardPrimary: false,
    litStandardMaterial: true,
    softEdges: true,
    lightFromBudget: true,
  };
  for (const kind of ENEMY_SHOT_KINDS) {
    const s = ENEMY_SHOT_SPECS[kind];
    out[`${kind}.shape`] = s.shape;
    out[`${kind}.sizeM`] = s.sizeM;
    out[`${kind}.lit`] = true;
  }
  return out;
}
