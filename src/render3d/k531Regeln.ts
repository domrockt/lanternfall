/**
 * K531 (KAMERA): reine Regeln fuer Kampfgefuehl — weiches Kamerafolgen mit
 * begrenztem Vorausblick, dosiertes Wackeln, lokale Schwer-Treffer-Verlangsamung,
 * Schadenszahlen-Grenzen und Richtung des eigenen Treffers.
 * Three-frei und ohne DOM, damit die Waechter direkt testbar sind.
 */

// ── 1. Kamera folgt weich (0,12..0,18 s), Vorausblick bis 0,8 m, kein Nachschwingen ──
export const K531_CAM_FOLLOW_S = 0.15;
export const K531_CAM_LEAD_MAX_M = 0.8;
export const K531_CAM_LEAD_S = 0.15;
export const K531_CAM_LEAD_VEL_S = 0.16;

export interface K531FollowResult {
  x: number;
  z: number;
  leadX: number;
  leadZ: number;
  errorM: number;
}

/**
 * Exponentielles Folgen (kein Ueberschwingen): Position und Vorausblick naehern
 * sich monoton an ihr Ziel. Bei einem Richtungswechsel bleibt die Kamera
 * innerhalb eines kleinen, begrenzten Fehlers und schwingt nicht nach.
 */
export class K531CameraFollow {
  x = Number.NaN;
  z = Number.NaN;
  leadX = 0;
  leadZ = 0;
  private lastPx = Number.NaN;
  private lastPz = Number.NaN;
  private velX = 0;
  private velZ = 0;
  private readonly out: K531FollowResult = { x: 0, z: 0, leadX: 0, leadZ: 0, errorM: 0 };

  reset(px = 0, pz = 0): void {
    this.x = px;
    this.z = pz;
    this.leadX = 0;
    this.leadZ = 0;
    this.lastPx = px;
    this.lastPz = pz;
    this.velX = 0;
    this.velZ = 0;
  }

  step(dtRaw: number, px: number, pz: number): K531FollowResult {
    const dt = Math.max(0, Math.min(0.1, Number.isFinite(dtRaw) ? dtRaw : 0));
    if (!Number.isFinite(this.x) || !Number.isFinite(this.z) || !Number.isFinite(this.lastPx)) {
      this.reset(px, pz);
    }
    // dt=0 (Pause/Standbild-Probe): Kamera steht exakt auf der Pose.
    if (dt <= 1e-6) {
      this.reset(px, pz);
      this.out.x = px; this.out.z = pz; this.out.leadX = 0; this.out.leadZ = 0; this.out.errorM = 0;
      return this.out;
    }
    if (dt > 0) {
      const instVx = (px - this.lastPx) / dt;
      const instVz = (pz - this.lastPz) / dt;
      const kv = 1 - Math.exp(-dt / K531_CAM_LEAD_VEL_S);
      this.velX += (instVx - this.velX) * kv;
      this.velZ += (instVz - this.velZ) * kv;
      const followK = 1 - Math.exp(-dt / K531_CAM_FOLLOW_S);
      this.x += (px - this.x) * followK;
      this.z += (pz - this.z) * followK;
      let tx = this.velX * K531_CAM_LEAD_VEL_S;
      let tz = this.velZ * K531_CAM_LEAD_VEL_S;
      const len = Math.hypot(tx, tz);
      if (len > K531_CAM_LEAD_MAX_M) {
        const s = K531_CAM_LEAD_MAX_M / len;
        tx *= s;
        tz *= s;
      }
      const leadK = 1 - Math.exp(-dt / K531_CAM_LEAD_S);
      this.leadX += (tx - this.leadX) * leadK;
      this.leadZ += (tz - this.leadZ) * leadK;
      this.lastPx = px;
      this.lastPz = pz;
    }
    const lx = Math.max(-K531_CAM_LEAD_MAX_M, Math.min(K531_CAM_LEAD_MAX_M, this.leadX));
    const lz = Math.max(-K531_CAM_LEAD_MAX_M, Math.min(K531_CAM_LEAD_MAX_M, this.leadZ));
    this.out.x = this.x + lx;
    this.out.z = this.z + lz;
    this.out.leadX = lx;
    this.out.leadZ = lz;
    this.out.errorM = Math.hypot(this.x - px, this.z - pz);
    return this.out;
  }
}

// ── 2. Schwer-Treffer: 40..60 ms nur die getroffene Figur verlangsamen ──
export const K531_HEAVY_SLOW_S = 0.05;
export const K531_HEAVY_SLOW_FACTOR = 0.2;

/** Waffen-/Schadensarten, die als schwere Treffer gelten. */
export function k531IsHeavyHit(weaponId: number, damage: number, flailId = 2, emberId = 1): boolean {
  // Kettenflegel (flail = 2), Phoenix-Explosion (ember-Schaden >= 28 bzw.
  // Phoenix-Kennung 7), grosse Einschlaege/Boss-Treffer.
  if (weaponId === flailId) return true;
  if (weaponId === 7) return true;
  if (weaponId === emberId && Number.isFinite(damage) && damage >= 28) return true;
  return Number.isFinite(damage) && damage >= 55;
}

const heavyUntil = new Map<number, number>();
const HEAVY_MS_CAP = 512;

/** Registriert eine lokale Verlangsamung fuer genau diese Figur (UID/Slot). */
export function k531RegisterHeavyHit(uid: number, nowS: number = performance.now() / 1000): void {
  if (!Number.isFinite(uid)) return;
  const until = nowS + K531_HEAVY_SLOW_S;
  const prev = heavyUntil.get(uid);
  if (prev !== undefined && prev >= until) return;
  heavyUntil.set(uid, until);
  if (heavyUntil.size > HEAVY_MS_CAP) {
    const first = heavyUntil.keys().next().value;
    if (first !== undefined) heavyUntil.delete(first);
  }
}

/** Schneller Vorab-Test: laeuft gerade irgendeine Schwer-Treffer-Verlangsamung? */
export function k531HeavySlowActive(): boolean {
  return heavyUntil.size > 0;
}

/** Zeitfaktor 0..1 fuer die Figur (1 = normal, 0.2 = stark verlangsamt). */
export function k531SlowFactor(uid: number, nowS?: number): number {
  if (heavyUntil.size === 0) return 1;
  const until = heavyUntil.get(uid);
  if (until === undefined) return 1;
  const now = nowS ?? performance.now() / 1000;
  if (now >= until) {
    heavyUntil.delete(uid);
    return 1;
  }
  return K531_HEAVY_SLOW_FACTOR;
}

export function k531ResetHeavyHits(): void {
  heavyUntil.clear();
}

// ── 3. Wackeln: nur Boss-Schlag, Explosion nah, eigener Tod; max 6 cm, 0,18 s ──
export type K531ShakeKind = "bossSlam" | "explosionNear" | "playerDeath";
export const K531_SHAKE_KINDS: readonly K531ShakeKind[] = ["bossSlam", "explosionNear", "playerDeath"];
export const K531_SHAKE_MAX_M = 0.06;
export const K531_SHAKE_DURATION_S = 0.18;
const K531_SHAKE_FREQ = 34;
const ZERO_SHAKE = { x: 0, y: 0, z: 0 };

export class K531Shake {
  private start = Number.NEGATIVE_INFINITY;
  private amplitude = 0;
  private seed = 1;

  /** Startet nur erlaubte Arten; laufender Shake wird nicht verlaengert. */
  trigger(kind: K531ShakeKind, enabled = true, nowS: number = performance.now() / 1000, strength = 1): boolean {
    if (!enabled || !K531_SHAKE_KINDS.includes(kind)) return false;
    const amp = Math.max(0, Math.min(K531_SHAKE_MAX_M, K531_SHAKE_MAX_M * Math.max(0.2, Math.min(1, strength))));
    if (nowS < this.start + K531_SHAKE_DURATION_S) {
      // Nicht verlaengern, nur ggf. verstaerken.
      this.amplitude = Math.max(this.amplitude, amp);
      return true;
    }
    this.start = nowS;
    this.amplitude = amp;
    this.seed++;
    return true;
  }

  /** Weiches Ausklingen (1-t)^2, Vektorlaenge nie ueber K531_SHAKE_MAX_M. */
  offset(nowS: number = performance.now() / 1000): { x: number; y: number; z: number } {
    const t = (nowS - this.start) / K531_SHAKE_DURATION_S;
    if (!(t >= 0) || t >= 1 - 1e-9) return ZERO_SHAKE;
    const env = (1 - t) * (1 - t);
    const phase = nowS * K531_SHAKE_FREQ + this.seed * 1.7;
    // Kleine, weiche 3D-Auslenkung; Summe der Betraege bleibt <= Amplitude.
    const x = Math.sin(phase) * 0.62 * this.amplitude * env;
    const z = Math.cos(phase * 0.83 + 1.1) * 0.62 * this.amplitude * env;
    const y = Math.sin(phase * 1.27 + 0.4) * 0.16 * this.amplitude * env;
    const len = Math.hypot(x, y, z);
    if (len > this.amplitude && len > 0) {
      const s = this.amplitude / len;
      return { x: x * s, y: y * s, z: z * s };
    }
    return { x, y, z };
  }

  reset(): void {
    this.start = Number.NEGATIVE_INFINITY;
    this.amplitude = 0;
  }
}

// ── 4. Eigener Treffer: Richtung des Randes + Schwellen ──
export type K531HurtSide = "left" | "right" | "top" | "bottom";
export const K531_HURT_FLASH_S = 0.25;
export const K531_HURT_FLASH_ALPHA = 0.38;
export const K531_HURT_MAX_PER_S = 3;
export const K531_LOW_HP_RATIO = 0.25;
export const K531_LANTERN_HIT_FLICKER_S = 0.35;

/**
 * Schlagrichtung aus der Sim: lastHurtDirX/Z zeigt vom Angreifer zum Spieler.
 * Die Seite, von der er kam, ist die Gegenrichtung. Kamera blickt nach +z:
 * +x = rechts, +z = oben.
 */
export function k531HurtSide(dirX: number, dirZ: number): K531HurtSide {
  const sx = -dirX;
  const sz = -dirZ;
  if (Math.abs(sx) >= Math.abs(sz)) return sx < 0 ? "left" : "right";
  return sz > 0 ? "top" : "bottom";
}

/** CSS-Gradient fuer den Rand genau auf der Trefferseite (Mitte frei). */
export function k531HurtGradient(side: K531HurtSide): string {
  const a = `rgba(150,22,16,${K531_HURT_FLASH_ALPHA})`;
  const z = "rgba(150,22,16,0)";
  switch (side) {
    case "left": return `linear-gradient(to right,${a} 0%,${z} 26%,${z} 100%)`;
    case "right": return `linear-gradient(to left,${a} 0%,${z} 26%,${z} 100%)`;
    case "top": return `linear-gradient(to bottom,${a} 0%,${z} 26%,${z} 100%)`;
    case "bottom": return `linear-gradient(to top,${a} 0%,${z} 26%,${z} 100%)`;
  }
}

export function k531HurtFlashOpacity(ageS: number): number {
  if (!(ageS >= 0) || ageS >= K531_HURT_FLASH_S) return 0;
  return 1 - ageS / K531_HURT_FLASH_S;
}

/** Rollendes 1-s-Fenster gegen Blitzen ueber 3 Mal je Sekunde. */
export class K531FlashLimiter {
  private times: number[] = [];
  allow(nowS: number): boolean {
    const t = Number.isFinite(nowS) ? nowS : 0;
    while (this.times.length > 0 && t - this.times[0] >= 1) this.times.shift();
    if (this.times.length >= K531_HURT_MAX_PER_S) return false;
    this.times.push(t);
    return true;
  }
  reset(): void { this.times = []; }
}

// ── 5. Schadenszahlen: je Gegner eine, 0,25 s buendeln, Caps 12/18 ──
export type K531DamageNumbersMode = boolean | "little";
export const K531_DAMAGE_MERGE_S = 0.25;
export const K531_DAMAGE_CAP_PC = 18;
export const K531_DAMAGE_CAP_TABLET = 12;
export const K531_DAMAGE_CAP_LITTLE_PC = 8;
export const K531_DAMAGE_CAP_LITTLE_TABLET = 6;

export function k531DamageNumberCap(mode: K531DamageNumbersMode, tablet: boolean): number {
  if (mode === false) return 0;
  if (mode === "little") return tablet ? K531_DAMAGE_CAP_LITTLE_TABLET : K531_DAMAGE_CAP_LITTLE_PC;
  return tablet ? K531_DAMAGE_CAP_TABLET : K531_DAMAGE_CAP_PC;
}

// ── 6. Tod der Spielfigur: 0,8 s langsamer, Laterne faellt und erlischt ──
export const K531_DEATH_SLOW_S = 0.8;
export const K531_DEATH_SLOW_FACTOR = 0.35;
export const K531_LANTERN_FALL_M = 0.95;

export function k531DeathTimeScale(deathAgeS: number): number {
  if (!(deathAgeS >= 0) || deathAgeS >= K531_DEATH_SLOW_S) return 1;
  return K531_DEATH_SLOW_FACTOR;
}

export function k531DeathLanternFall(deathAgeS: number): number {
  if (!(deathAgeS >= 0)) return 0;
  const t = Math.max(0, Math.min(1, deathAgeS / K531_DEATH_SLOW_S));
  return t * t;
}

export function k531DeathLanternFade(deathAgeS: number): number {
  if (!(deathAgeS >= 0)) return 1;
  const t = Math.max(0, Math.min(1, deathAgeS / K531_DEATH_SLOW_S));
  return 1 - t;
}
