/**
 * K205/K206: Flugbewegung der beiden grossen Flieger (Harpyie, Nachtsense).
 *
 * Eigene, reine Flugmathematik je Art (ohne three, direkt testbar):
 * - Fluegelschlag 40/60 (Abschlag schnell, Aufschlag langsam) ist im Clip
 *   gebacken; hier kommen Koerperhub, Gleitphasen alle 3-5 Schlaege,
 *   Schraeglage in Kurven, Angriff (Ausholen/Sturzflug/Abdrehen) und der
 *   echte Todessturz bis zum Boden dazu.
 * - Alles ist deterministisch aus Seed/Phase/Spielzeit abgeleitet, damit
 *   kein zweites Tier im Gleichtakt schlaegt (Seed = Sim-Slot-Phase).
 */

export const FLUG_IDS: ReadonlySet<string> = new Set(["harpy", "reaper_bat"]);

export function istFlugArt(id: string): boolean {
  return FLUG_IDS.has(id);
}

export interface FlugParams {
  /** Zusaetzlicher Koerperhub (m) aus dem Clip-Anteil heraus gerechnet. */
  bobKorrM: number;
  /** Neigung in Kurven: max. Winkel (rad) und Verstaerkung aus Gierrate. */
  bankMaxRad: number;
  bankGain: number;
  /** Schlaege je Walk-Zyklus (VAT walk) und Abschlag-Anteil. */
  strokesPerCycle: number;
  downFrac: number;
  /** Gleitphase: alle N Schlaege (3..5 je Tier aus Seed), Laenge in Schlaganteil. */
  glideEvery: number;
  glideLen: number;
  /** Angriff: sichtbares Ausholen, Sturzflug, Abdrehen (Sekunden). */
  attackDurS: number;
  telegraphS: number;
  diveS: number;
  riseM: number;
  diveDropM: number;
  /** Treffer-Ruck (s). */
  hitS: number;
  /** Tod: Fall (0,4..0,7 s), Liegen (>=1,2 s), Aufloesen (0,8 s). */
  fallMinS: number;
  fallMaxS: number;
  holdS: number;
  dissolveS: number;
  /** Zielhoehe des Koerpers (Mittel) beim Liegen ueber dem Boden (m). */
  bodyGroundM: number;
  /** VAT-Frame fuer die Gleitpose (Fluegel offen/waagerecht). */
  glideFrame: number;
}

const PARAMS: Record<string, Omit<FlugParams, "glideEvery">> = {
  harpy: {
    // Clip-Hub ~21 cm; -8 cm Korrektur ergibt ~13 cm Abschlag-Hub (8..15 cm).
    bobKorrM: -0.05,
    bankMaxRad: (28 * Math.PI) / 180,
    bankGain: 1.15,
    strokesPerCycle: 2,
    downFrac: 0.4,
    glideLen: 0.55,
    attackDurS: 1.3,
    telegraphS: 0.6,
    diveS: 0.4,
    riseM: 0.6,
    diveDropM: 0.85,
    hitS: 0.15,
    fallMinS: 0.45,
    fallMaxS: 0.65,
    holdS: 1.2,
    dissolveS: 0.8,
    bodyGroundM: 0.16,
    glideFrame: 12,
  },
  reaper_bat: {
    bobKorrM: 0,
    bankMaxRad: (26 * Math.PI) / 180,
    bankGain: 1.2,
    strokesPerCycle: 2,
    downFrac: 0.4,
    glideLen: 0.55,
    attackDurS: 1.3,
    telegraphS: 0.6,
    diveS: 0.4,
    riseM: 0.6,
    diveDropM: 0.85,
    hitS: 0.15,
    fallMinS: 0.45,
    fallMaxS: 0.65,
    holdS: 1.2,
    dissolveS: 0.8,
    bodyGroundM: 0.16,
    glideFrame: 9,
  },
};

export function flugParams(id: string, seed = 0.5): FlugParams {
  const base = PARAMS[id] ?? PARAMS.harpy;
  // Gleitphase alle 3..5 Schlaege, deterministisch je Tier (kein Gleichtakt).
  const k = Math.abs(Math.floor((Number.isFinite(seed) ? seed : 0.5) * 9973));
  const glideEvery = 3 + (k % 3);
  return { ...base, glideEvery };
}

function fract(x: number): number {
  return x - Math.floor(x);
}
function smooth(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

export interface FlugLage {
  /** Zusatzhoehe (m) relativ zur normalen Schwebehoehe. */
  yOff: number;
  /** Querneigung (rad, Roll um Vorwaertsachse) und Laengsneigung (rad, Pitch). */
  roll: number;
  pitch: number;
  /** Gleitgewicht 0..1 (1 = Fluegel ruhig/offen, Koerper sackt leicht). */
  glide: number;
  /** Schlagphase 0..1 innerhalb eines Schlags (fuer Messungen). */
  strokeQ: number;
  /** Angriffsfortschritt 0..1 (-1 = kein Angriff). */
  attackP: number;
}

export interface FlugEingabe {
  id: string;
  seed: number;
  phase: number;
  mode: number;
  modeT: number;
  yawRate: number;
  hitAge?: number;
  bankSmooth?: number;
}

/**
 * Fluglage eines lebenden Tieres. `phase` ist die VAT-Walk-Phase (aus Weg,
 * Start = seed), `mode` 0 laufen/fliegen, 1 Angriff, 2 Treffer, 5 lauern.
 */
export function flugLage(e: FlugEingabe, dt = 0, bankSmooth = 0): FlugLage {
  const p = flugParams(e.id, e.seed);
  // VAT-Walk-Phase laeuft 0..1 je Zyklus (2 Schlaege); Start = seed.
  const strokes = Math.max(0, e.phase * p.strokesPerCycle);
  const strokeIdx = Math.floor(strokes) + Math.floor(Math.abs(e.seed) * 17);
  const q = fract(strokes);
  // Gleitphase: jeder glideEvery-te Schlag, Laenge glideLen eines Schlags.
  const glideOn = strokeIdx % p.glideEvery === p.glideEvery - 1 && q < p.glideLen;
  let glide = 0;
  if (glideOn) {
    const u = q / Math.max(1e-4, p.glideLen);
    glide = smooth(Math.min(1, u * 3)) * (1 - smooth(Math.max(0, (u - 0.75) / 0.25)));
  }
  // Koerperhub im Abschlag (schnell hoch, langsam runter) + leichtes Sinken im Gleiten.
  const down = q < p.downFrac;
  const bobShape = down ? smooth(q / p.downFrac) : 1 - smooth((q - p.downFrac) / (1 - p.downFrac));
  let yOff = p.bobKorrM * (bobShape - 0.5);
  yOff += -0.035 * glide;
  let roll = 0;
  let pitch = 0;
  let attackP = -1;
  if (e.mode === 1) {
    yOff = 0; // Angriff: Hoehe relativ zur Schwebehoehe (Ausholen +0,6 m exakt)
    const dur = p.attackDurS;
    const t = Math.max(0, Math.min(dur, e.modeT * dur));
    attackP = t / dur;
    if (t < p.telegraphS) {
      const u = smooth(t / p.telegraphS);
      yOff += p.riseM * u;
      pitch = -(18 * Math.PI) / 180 * u; // Nase hoch beim Ausholen
      roll = 0;
    } else if (t < p.telegraphS + p.diveS) {
      const u = smooth((t - p.telegraphS) / p.diveS);
      yOff += p.riseM - p.diveDropM * u;
      pitch = ((18 + 42) * Math.PI) / 180 * u; // Nase tief im Sturzflug
      roll = 0;
    } else {
      const u = smooth((t - p.telegraphS - p.diveS) / Math.max(0.05, dur - p.telegraphS - p.diveS));
      const from = p.riseM - p.diveDropM;
      yOff += from * (1 - u) + 0.12 * u; // Abdrehen nach oben, Ende leicht ueber Ausgang
      pitch = (60 * Math.PI) / 180 * (1 - u) - (14 * Math.PI) / 180 * u;
      roll = 0;
    }
    return { yOff, roll, pitch, glide: 0, strokeQ: q, attackP };
  }
  if (e.mode === 2) {
    // Kurzer Ruck (0,15 s) nach oben/hinten; kein Dauerflackern.
    const age = Math.max(0, Math.min(p.hitS, e.hitAge ?? e.modeT * p.hitS));
    const u = age / p.hitS;
    yOff += 0.06 * Math.sin(Math.PI * u);
    pitch = -(10 * Math.PI) / 180 * Math.sin(Math.PI * u);
    return { yOff, roll: 0, pitch, glide: 0, strokeQ: q, attackP: -1 };
  }
  // Neigung in Kurven: Gierrate -> Schraeglage 15..28 Grad, weich nachgefuehrt.
  const raw = Math.max(-p.bankMaxRad, Math.min(p.bankMaxRad, e.yawRate * p.bankGain));
  const k = dt > 1e-4 ? 1 - Math.exp(-dt / 0.16) : 1;
  roll = bankSmooth + (raw - bankSmooth) * k;
  if (Math.abs(roll) < (6 * Math.PI) / 180) roll *= 0.6;
  return { yOff, roll, pitch, glide, strokeQ: q, attackP };
}

/** Sichtbare Angriffsphasen in Sekunden (fuer Pruefung/Waechter). */
export function flugAngriffZeiten(id: string): { telegraphS: number; diveS: number; riseM: number; diveDropM: number; durS: number } {
  const p = flugParams(id);
  return { telegraphS: p.telegraphS, diveS: p.diveS, riseM: p.riseM, diveDropM: p.diveDropM, durS: p.attackDurS };
}

/** Fallzeit (0,4..0,7 s) aus Startkoerperhoehe. */
export function flugFallDauer(id: string, h0: number): number {
  const p = flugParams(id);
  const raw = Math.sqrt((2 * Math.max(0, h0)) / 9.8) * 1.45;
  return Math.max(p.fallMinS, Math.min(p.fallMaxS, raw));
}

/** Koerperhoehe (Mittel) waehrend des Todessturzes (m ueber Grund). */
export function flugTodKoerperHoehe(id: string, h0: number, age: number): number {
  const p = flugParams(id);
  const fall = flugFallDauer(id, h0);
  if (!(h0 > 0)) return 0;
  if (age <= fall) {
    const u = Math.max(0, age / fall);
    return Math.max(p.bodyGroundM, h0 * (1 - u * u));
  }
  const tb = age - fall;
  if (tb < 0.14) {
    const u = tb / 0.14;
    return p.bodyGroundM + 0.03 * Math.sin(Math.PI * u) * (1 - 0.3 * u);
  }
  return p.bodyGroundM;
}

export function flugTodAufprall(id: string, h0: number): number {
  return flugFallDauer(id, h0);
}

export function flugTodDissolve(id: string, age: number, h0: number): number {
  const p = flugParams(id);
  const start = flugFallDauer(id, h0) + 0.14 + p.holdS;
  return Math.max(0, Math.min(1, (age - start) / p.dissolveS));
}

export function flugTodGesamt(id: string, h0: number): number {
  const p = flugParams(id);
  return flugFallDauer(id, h0) + 0.14 + p.holdS + p.dissolveS;
}

/** VAT-Angriffsclip (12 Frames) auf die Flieger-Zeitachse legen:
 *  0..0,6 s Ausholen (Frames 0..5), 0,6..1,0 s Sturz (5..7), 1,0..1,3 s Abdrehen (7..12). */
export function flugClipT(progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  const tTele = 0.6 / 1.3;
  const tDive = 1.0 / 1.3;
  if (p < tTele) return (p / tTele) * 0.435;
  if (p < tDive) return 0.435 + ((p - tTele) / (tDive - tTele)) * (0.56 - 0.435);
  return 0.56 + ((p - tDive) / (1 - tDive)) * (1 - 0.56);
}
