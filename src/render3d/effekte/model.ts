/**
 * Pure Modell-/Vertragswerte der v3-Zaubareffekte (K26 Feuerball, K27 Blitz).
 * Kein three/phaser-Import: Tests koennen diese Datei direkt laden.
 *
 * Qualitaetsstufen: PC und Tablet teilen sich EXAKT dieselbe Form (Kopf-/
 * Schweif-Radien, Wolkenhoehe, Blitzradius, Aufschlagradius). Der Tablet-Pfad
 * spart nur Rechenarbeit (weniger Raymarch-Schritte, weniger Partikel/Aeste,
 * kein Schatten-Spot, weniger Lichter) — nie die Silhouette.
 */

export const SPELL_FX = {
  fireball: {
    /** Sichtbarer Durchmesser des Flugkoerpers (0,35-0,5 m); K341 R2 = 16 px Trefferflaeche. */
    diameterM: 0.5,
    /** K452: Kern 0,16-0,2 m (Radius), hellgelb nur im inneren Kern. */
    coreRadiusM: 0.18,
    /** K452: Schweif 0,8-1,1 m lang, dunkelorange ausgefranst. */
    tailLengthM: 0.97,
    /** Anzahl Flammenzungen (5-9 laut K26). */
    tongues: 7,
    /** Hellgelbweisser Kern: Anteil am Kugeldurchmesser. */
    coreFraction: 0.4,
    /** Flammensaeule beim Einschlag. */
    impactHeightM: 1.2,
    /** Stroemungsgeschwindigkeit des Rauschens durchs Volumen (m/s). */
    noiseFlowSpeedMS: 2.6,
    /** Fluglaenge zu Hoehe hoechstens 1,5. */
    maxFlightAspect: 1.5,
    /** Dauer der Entzuendung in Miras Hand. */
    igniteS: 0.15,
    /** Nachbrennen am Einschlag. */
    afterburnS: 1.7,
    /** Brandfleck-Lebensdauer. */
    scorchS: 9.0,
    /** Kurzes Brennen am getroffenen Gegner. */
    burnS: 1.25,
    /** K452: 0,06 s Blitz, 0,3 s Flammenzungen nach aussen (0,9 m), 0,5 s Rauch, 1,5 s Fleck. */
    emberFlashS: 0.06,
    emberAfterburnS: 0.3,
    emberSmokeS: 0.5,
    emberScorchS: 1.5,
    emberBurnS: 0.2,
    /** K452: sichtbarer Blitzdurchmesser 0,45 m (Radius 0,225 m). */
    emberFlashRadiusM: 0.225,
    /** K452: warmes Einschlaglicht auf Boden/Gegner im Umkreis 2 m, 0,15 s. */
    emberImpactLightS: 0.15,
    emberImpactLightRadiusM: 2.0,
    /** K452: getroffener Gegner bleibt 50 ms stehen. */
    emberHitHoldS: 0.05,
    /** Flughoehe ueber dem Boden. */
    flightHeightM: 0.95,
    /** Hoehe des Lichts ueber dem Boden. */
    lightHeightM: 0.85,
  },
  lightning: {
    /** Wirkradius laut GAME.md (2,0 m). */
    radiusM: 2.2,
    /** Wolkenhoehe ueber dem Ziel (im Bild sichtbar unter dem oberen Rand). */
    cloudHeightM: 5.0,
    /** Vorzeichen: Wolke leuchtet auf. */
    presignS: 0.15,
    /** 2-3 Nachzuckungen in 0,25 s. */
    twitchWindowS: 0.25,
    twitchCountPc: 3,
    twitchCountTablet: 2,
    /** Gesamtdauer des sichtbaren Blitzes. */
    boltS: 0.46,
    /** Druckwelle / Bodenring. */
    shockS: 0.55,
    /** Verzweigter Brandfleck gluht aus. */
    scorchS: 4.5,
    /** Photoschutz: hoechstens 3 helle Blitze je Sekunde. */
    flashMaxPerSec: 3,
    flashWindowS: 1.0,
    /** Hauptkanal: Mittelpunkt-Verschiebung, 7 Stufen, Versatz halbiert. */
    mainLevels: 7,
    maxCornerDeg: 35,
    /** Dicke des Hauptkanals oben -> unten (voller Durchmesser). */
    topThicknessM: 0.06,
    bottomThicknessM: 0.03,
    /** Aeste: 5-8, 20-45 Grad nach unten, halbe Dicke je Verzweigung. */
    branchMinCount: 5,
    branchMaxCount: 8,
    branchMinDeg: 20,
    branchMaxDeg: 45,
    branchThicknessRatio: 0.5,
    /** Nachverzweigungen (K84): 1-2 je Ast, kuerzer, duenner, dunkler, spitz in der Luft. */
    twigMinPerBranch: 1,
    twigMaxPerBranch: 2,
    twigLengthRatioMin: 0.32,
    twigLengthRatioMax: 0.54,
    twigThicknessRatio: 0.34,
    twigFadeMin: 0.42,
    twigFadeMax: 0.58,
    twigMinDeg: 24,
    twigMaxDeg: 48,
    twigLevels: 3,
    twigMinEndHeightM: 0.45,
    /** Umgebung wird 80 ms hell. */
    flashHoldS: 0.08,
    /** Staubwelle und Risse bis Radius 2,0 m. */
    dustWaveS: 0.75,
    cracksS: 4.5,
  },
} as const;

export const FIREBALL_PHASES = ["ignite", "flight", "impact", "afterburn"] as const;
export type FireballPhase = (typeof FIREBALL_PHASES)[number];
export const LIGHTNING_PHASES = ["presign", "strike", "twitch", "impact"] as const;

export interface EffectTier {
  readonly name: "pc" | "tablet";
  /** Raymarch-Schritte im Begrenzungskoerper (nur dort, 10-16). */
  readonly raymarchSteps: number;
  readonly noiseOctaves: number;
  readonly smokeOctaves: number;
  readonly fireSparksPerBall: number;
  readonly impactSparks: number;
  readonly afterburnSparks: number;
  readonly burnSparks: number;
  readonly lightningSegments: number;
  readonly lightningBranches: number;
  readonly lightningChainBranches: number;
  readonly earthClods: number;
  readonly lightningSparks: number;
  readonly steamPuffs: number;
  readonly twitches: number;
  readonly fireLights: number;
  readonly lightningLights: number;
  readonly shadowFlash: boolean;
  readonly shadowMapSize: number;
  readonly maxFireVolumes: number;
  readonly maxSparks: number;
  readonly maxSmoke: number;
  readonly maxDecals: number;
  readonly maxStrikes: number;
}

export const EFFECT_TIERS: Readonly<Record<"pc" | "tablet", EffectTier>> = {
  pc: {
    name: "pc",
    raymarchSteps: 16,
    noiseOctaves: 3,
    smokeOctaves: 2,
    fireSparksPerBall: 8,
    impactSparks: 12,
    afterburnSparks: 3,
    burnSparks: 1,
    lightningSegments: 26,
    lightningBranches: 6,
    lightningChainBranches: 2,
    earthClods: 10,
    lightningSparks: 42,
    steamPuffs: 10,
    twitches: SPELL_FX.lightning.twitchCountPc,
    fireLights: 8,
    lightningLights: 3,
    shadowFlash: true,
    shadowMapSize: 1024,
    maxFireVolumes: 20,
    maxSparks: 900,
    maxSmoke: 220,
    maxDecals: 24,
    maxStrikes: 8,
  },
  tablet: {
    name: "tablet",
    raymarchSteps: 12,
    noiseOctaves: 2,
    smokeOctaves: 1,
    fireSparksPerBall: 6,
    impactSparks: 8,
    afterburnSparks: 2,
    burnSparks: 1,
    lightningSegments: 16,
    lightningBranches: 5,
    lightningChainBranches: 1,
    earthClods: 5,
    lightningSparks: 14,
    steamPuffs: 4,
    twitches: SPELL_FX.lightning.twitchCountTablet,
    fireLights: 2,
    lightningLights: 1,
    shadowFlash: false,
    shadowMapSize: 512,
    maxFireVolumes: 12,
    maxSparks: 360,
    maxSmoke: 90,
    maxDecals: 14,
    maxStrikes: 5,
  },
};

export function effectTier(tablet: boolean): EffectTier {
  return tablet ? EFFECT_TIERS.tablet : EFFECT_TIERS.pc;
}

/**
 * Form-Signatur Feuerball (identisch fuer PC und Tablet). Tests pinnen, dass
 * die Stufen dieselbe Silhouette haben und der Primärkoerper ein raumliches
 * Raymarch-Volumen ist (kein flaches Billboard).
 */
export function fireballShapeSignature(tier: EffectTier): Readonly<Record<string, string | number | boolean>> {
  return {
    primary: "raymarch-volume-head-tail",
    billboardPrimary: false,
    spatial3d: true,
    diameterM: SPELL_FX.fireball.diameterM,
    coreRadiusM: SPELL_FX.fireball.coreRadiusM,
    tailLengthM: SPELL_FX.fireball.tailLengthM,
    flightHeightM: SPELL_FX.fireball.flightHeightM,
    tongues: SPELL_FX.fireball.tongues,
    coreFraction: SPELL_FX.fireball.coreFraction,
    impactHeightM: SPELL_FX.fireball.impactHeightM,
    noiseFlowSpeedMS: SPELL_FX.fireball.noiseFlowSpeedMS,
    maxFlightAspect: SPELL_FX.fireball.maxFlightAspect,
    steps: tier.raymarchSteps,
  };
}

/** Form-Signatur Blitz (identisch fuer PC und Tablet; Radius = Hitradius). */
export function lightningShapeSignature(tier: EffectTier): Readonly<Record<string, string | number | boolean>> {
  return {
    primary: "spatial-branched-bolt-from-cloud",
    billboardPrimary: false,
    spatial3d: true,
    radiusM: SPELL_FX.lightning.radiusM,
    cloudHeightM: SPELL_FX.lightning.cloudHeightM,
    presignS: SPELL_FX.lightning.presignS,
    twitchWindowS: SPELL_FX.lightning.twitchWindowS,
    twitches: tier.twitches,
    shockRadiusM: SPELL_FX.lightning.radiusM,
    scorchRadiusM: SPELL_FX.lightning.radiusM,
    mainLevels: SPELL_FX.lightning.mainLevels,
    maxCornerDeg: SPELL_FX.lightning.maxCornerDeg,
    topThicknessM: SPELL_FX.lightning.topThicknessM,
    bottomThicknessM: SPELL_FX.lightning.bottomThicknessM,
    branchAngleMinDeg: SPELL_FX.lightning.branchMinDeg,
    branchAngleMaxDeg: SPELL_FX.lightning.branchMaxDeg,
    branchThicknessRatio: SPELL_FX.lightning.branchThicknessRatio,
    twigMinPerBranch: SPELL_FX.lightning.twigMinPerBranch,
    twigMaxPerBranch: SPELL_FX.lightning.twigMaxPerBranch,
    twigLengthRatioMin: SPELL_FX.lightning.twigLengthRatioMin,
    twigLengthRatioMax: SPELL_FX.lightning.twigLengthRatioMax,
    twigThicknessRatio: SPELL_FX.lightning.twigThicknessRatio,
    twigFadeMin: SPELL_FX.lightning.twigFadeMin,
    twigFadeMax: SPELL_FX.lightning.twigFadeMax,
    twigMinDeg: SPELL_FX.lightning.twigMinDeg,
    twigMaxDeg: SPELL_FX.lightning.twigMaxDeg,
    flashHoldS: SPELL_FX.lightning.flashHoldS,
  };
}

/** Lichtstoss der Umgebung: 80 ms voll hell, danach schneller Abfall. */
export function lightningFlashEnvelope(strikeT: number): number {
  if (strikeT <= 0) return 0;
  const hold = SPELL_FX.lightning.flashHoldS;
  if (strikeT <= hold) return 1;
  return Math.exp(-(strikeT - hold) * 26);
}

/** Die Form-Kennung fuer den Beleg-Hook: beide Stufen muessen gleich sein. */
export function shapeKey(sig: Readonly<Record<string, string | number | boolean>>): string {
  const keys = Object.keys(sig).filter((k) => k !== "steps" && k !== "twitches").sort();
  return keys.map((k) => `${k}=${sig[k]}`).join("|");
}

/** Deterministischer PRNG (mulberry32) fuer reproduzierbare Effekt-Seeds. */
export function seededRandom(seed: number): () => number {
  let a = (seed | 0) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Photoschutz-Zaehler: laesst hoechstens `max` Blitz-Lichtstosse in einem
 * rollierenden Fenster (`windowS`) zu. Weitere Blitze werden ohne Lichtstoss
 * gezeichnet (Bolt-Geometrie bleibt sichtbar, nur gedaempft).
 */
export class FlashLimiter {
  private readonly times: number[] = [];
  constructor(
    readonly max: number = SPELL_FX.lightning.flashMaxPerSec,
    readonly windowS: number = SPELL_FX.lightning.flashWindowS,
  ) {}

  /** Darf bei Zeit `now` ein heller Blitz-Lichtstoss starten? */
  allow(now: number): boolean {
    while (this.times.length > 0 && now - this.times[0] >= this.windowS) this.times.shift();
    if (this.times.length >= this.max) return false;
    this.times.push(now);
    return true;
  }

  count(now: number): number {
    while (this.times.length > 0 && now - this.times[0] >= this.windowS) this.times.shift();
    return this.times.length;
  }

  reset(): void {
    this.times.length = 0;
  }
}

/** Reine Bewertung eines Bildes fuer den Photoschutz: Anteil Pixel > 200. */
export function brightPixelFraction(luma: ArrayLike<number>, threshold = 200): number {
  if (luma.length === 0) return 0;
  let n = 0;
  for (let i = 0; i < luma.length; i++) if (luma[i] > threshold) n++;
  return n / luma.length;
}

export const PHOTOSENSITIVITY = {
  /** Hoechstens 60 % der Bildflaeche duerfen ueber 200 liegen. */
  maxBrightFraction: 0.6,
  maxFlashesPerSec: SPELL_FX.lightning.flashMaxPerSec,
  lumaThreshold: 200,
} as const;
