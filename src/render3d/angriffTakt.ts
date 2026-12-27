/**
 * K315: Takt und Phasen der Gegner-Angriffsclips (Spielablauf → Darstellung).
 *
 * Die Clip-Laengen stammen aus public/v2/figures3d/anim-meta.json (30 Gegner)
 * bzw. aus den Boss-GLB (5x 0,4 s; bell_golem 1,0 s). Die Phasen windup/strike
 * stehen in scripts/animation/humanoid_params.py (windFrames/strikeFrames/
 * followFrames) und den Familien-Buildern (docs/v3/BERICHT-DEKO.md u. a.).
 * `windup` = Anteil des Ausholens bis zum Schlagbeginn, `strikeEnd` = Ende des
 * Schlagfensters. Nur reine Zahlen, keine Allokation im Frame-Pfad.
 */

/** Leerwert fuer angriffStart in den Float32-Ansichten (Spielzeit kann am Anfang negativ sein). */
export const ANGRIFF_KEIN = -1e9;

export const ANGRIFF_ART = {
  NONE: 0,
  KONTAKT: 1,
  SCHUSS: 2,
  TELEGRAPH: 3,
  EXPLODE: 4,
  SUMMON: 5,
  BOSS: 6,
} as const;

export type AngriffArt = (typeof ANGRIFF_ART)[keyof typeof ANGRIFF_ART];

interface AngriffProfil {
  /** Clip-Laenge in Sekunden (anim-meta attack.durationS bzw. Boss-GLB). */
  dur: number;
  /** Ausholen bis Schlagbeginn (Anteil 0..1). */
  windup: number;
  /** Ende des Schlagfensters (Anteil 0..1). */
  strikeEnd: number;
}

const H = 1 / 24;

const PROFILE: Record<string, AngriffProfil> = {
  // ── Humanoid (humanoid_params.py; wind/strike/follow in Frames @24 fps) ──
  // K523: Ausholen 0,35-0,50 s (sichtbar vor dem Schlag), Schlagfenster 0,12-0,25 s.
  skeleton: { dur: 0.75, windup: 0.38 / 0.75, strikeEnd: 0.52 / 0.75 },
  bogzombie: { dur: 0.75, windup: 0.38 / 0.75, strikeEnd: 0.52 / 0.75 },
  mudling: { dur: 0.75, windup: 0.38 / 0.75, strikeEnd: 0.52 / 0.75 },
  ghoul: { dur: 0.75, windup: 0.38 / 0.75, strikeEnd: 0.63 / 0.75 },
  scarecrow: { dur: 0.7083, windup: 0.36 / 0.7083, strikeEnd: 0.485 / 0.7083 },
  golem: { dur: 0.7917, windup: 0.38 / 0.7917, strikeEnd: 0.505 / 0.7917 },
  witchling: { dur: 0.7917, windup: 0.38 / 0.7917, strikeEnd: 0.505 / 0.7917 },
  cultist: { dur: 0.7083, windup: 0.36 / 0.7083, strikeEnd: 0.485 / 0.7083 },
  bomber: { dur: 0.8333, windup: 0.40 / 0.8333, strikeEnd: 0.525 / 0.8333 },
  imp: { dur: 0.75, windup: 0.38 / 0.75, strikeEnd: 0.52 / 0.75 },
  lich: { dur: 0.7083, windup: 0.36 / 0.7083, strikeEnd: 0.485 / 0.7083 },
  knight: { dur: 0.9167, windup: 0.42 / 0.9167, strikeEnd: 0.545 / 0.9167 },
  abom: { dur: 0.75, windup: 0.38 / 0.75, strikeEnd: 0.52 / 0.75 },
  treant: { dur: 0.75, windup: 0.38 / 0.75, strikeEnd: 0.52 / 0.75 },
  // ── Familien (GEGNER.md / BERICHT-DEKO / BERICHT-EFFEKTE: 37/19/44 usw.) ──
  wisp: { dur: 1.5, windup: 0.40, strikeEnd: 0.57 },
  banshee: { dur: 1.5, windup: 0.40, strikeEnd: 0.57 },
  wraith: { dur: 1.5, windup: 0.40, strikeEnd: 0.57 },
  horror: { dur: 1.5, windup: 0.40, strikeEnd: 0.57 },
  voidcaller: { dur: 1.5, windup: 0.40, strikeEnd: 0.57 },
  bat: { dur: 0.9, windup: 0.37, strikeEnd: 0.56 },
  crow: { dur: 0.9, windup: 0.37, strikeEnd: 0.56 },
  // K205/K206: Flieger-Angriff 1,3 s: 0,6 s Ausholen, 0,4 s Sturzflug (Schlagfenster), 0,3 s Abdrehen.
  harpy: { dur: 1.3, windup: 0.6 / 1.3, strikeEnd: 1.0 / 1.3 },
  gargoyle: { dur: 0.9, windup: 0.37, strikeEnd: 0.56 },
  reaper_bat: { dur: 1.3, windup: 0.6 / 1.3, strikeEnd: 1.0 / 1.3 },
  bog_rat: { dur: 1.2, windup: 0.37, strikeEnd: 0.56 },
  wolf: { dur: 3.0, windup: 0.37, strikeEnd: 0.56 },
  toad: { dur: 0.6, windup: 0.41, strikeEnd: 0.59 },
  slime: { dur: 0.75, windup: 7 / 18, strikeEnd: 10 / 18 },
  spider: { dur: 0.55, windup: 0.37, strikeEnd: 0.56 },
  centipede: { dur: 0.75, windup: 0.37, strikeEnd: 0.56 },
  // ── Bosse (GLB-Laengen; 37/19/44, bell_golem 38/17/45) ──
  moor_queen: { dur: 0.4, windup: 0.37, strikeEnd: 0.56 },
  bone_lord: { dur: 0.4, windup: 0.37, strikeEnd: 0.56 },
  pale_shepherd: { dur: 0.4, windup: 0.37, strikeEnd: 0.56 },
  bell_golem: { dur: 1.0, windup: 0.38, strikeEnd: 0.55 },
  coven: { dur: 0.4, windup: 0.37, strikeEnd: 0.56 },
  hollow_king: { dur: 0.4, windup: 0.37, strikeEnd: 0.56 },
};

const FALLBACK: AngriffProfil = { dur: 0.55, windup: 0.37, strikeEnd: 0.56 };

export function angriffProfil(id: string): AngriffProfil {
  return PROFILE[id] ?? FALLBACK;
}

export function angriffDauer(id: string): number {
  return angriffProfil(id).dur;
}

/** Mitte des Schlagfensters in Sekunden (Zielpunkt fuer Treffer/Schuss). */
export function angriffMitteS(id: string): number {
  const p = angriffProfil(id);
  return ((p.windup + p.strikeEnd) * 0.5) * p.dur;
}

/** Ausholen in Sekunden. */
export function angriffAusholenS(id: string): number {
  const p = angriffProfil(id);
  return p.windup * p.dur;
}

/** Schlagfenster in Clip-Fortschritt 0..1. */
export function angriffFenster(id: string): { von: number; bis: number } {
  const p = angriffProfil(id);
  return { von: p.windup, bis: p.strikeEnd };
}

export function imAngriffsfenster(id: string, progress: number): boolean {
  const p = angriffProfil(id);
  return progress >= p.windup && progress <= p.strikeEnd;
}

/**
 * Deterministischer Versatz je Exemplar (Spanne bis 0,15 s, innerhalb des
 * Schlagfensters, damit Treffer/Schuss trotz Versatz im Fenster bleiben).
 */
export function angriffStreuung(uid: number, id: string): number {
  const p = angriffProfil(id);
  const maxA = Math.min(0.075, (p.strikeEnd - p.windup) * p.dur * 0.4);
  if (!(maxA > 0)) return 0;
  let x = (Math.imul(uid | 0, 2654435761) >>> 0);
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  const r = (x >>> 0) / 4294967296;
  return (r * 2 - 1) * maxA;
}
