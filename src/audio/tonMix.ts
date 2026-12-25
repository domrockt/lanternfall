/**
 * Reine Ton-Mischlogik der v3-3D-Fassung (framework-frei, node-testbar).
 *
 * Getrennt von src/audio/mixing.ts (Legacy-Phaser-Mixer, Tests pinnen dessen
 * Konstanten). Hier: Stimmenobergrenze (Tablet 16), Tonhöhenvariation ±6 %,
 * 4 Musikstufen nach Gegnerzahl und Minute, Ducking, Pan/Entfernung und
 * taktgenaue Übergangszeiten.
 */

/** Harte Obergrenze gleichzeitiger Figuren-/Effektstimmen auf dem Tablet. */
export const MAX_VOICES_TABLET = 16;
/** Desktop darf etwas mehr, bleibt aber ebenfalls gedeckelt. */
export const MAX_VOICES_DESKTOP = 24;
/** Tonhöhenvariation je Klangvariante: ±6 %. */
export const PITCH_RANGE = 0.06;

/** Musikraster: 60 BPM, 4/4, 8 Takte = 32 s; Takt = 4 s. */
export const STAGE_BAR_SEC = 4;
export const STAGE_LOOP_SEC = 32;
export const STAGE_COUNT = 4;
/** Bossmusik: 96 BPM, 8 Takte = 20 s; Schlag = 0.625 s. */
export const BOSS_BEAT_SEC = 60 / 96;
export const BOSS_LOOP_SEC = 20;

export type VoiceProfile = "tablet" | "desktop";

/** Stimmenobergrenze je Geräteprofil (unbekannt -> Tablet, sicherer Deckel). */
export function voiceCapFor(profile: VoiceProfile | string | null | undefined): number {
  return profile === "desktop" ? MAX_VOICES_DESKTOP : MAX_VOICES_TABLET;
}

export type VoiceDecision = "start" | "evict" | "drop";

/**
 * Entscheidet einen neuen Stimmenstart bei harter Obergrenze.
 * Prio >= 2 (Treffer/Boss/Figur) darf die älteste niederpriorere Stimme
 * verdrängen; Prio < 2 wird bei vollem Budget verworfen. Die Summe bleibt
 * immer <= cap (1:1-Verdrängung).
 */
export function voiceDecision(
  activeCount: number,
  cap: number,
  priority: number,
  hasLowerPriority: boolean,
): VoiceDecision {
  if (!Number.isFinite(activeCount) || activeCount < 0) activeCount = 0;
  if (!Number.isFinite(cap) || cap < 1) cap = 1;
  if (activeCount < cap) return "start";
  if (priority >= 2 && hasLowerPriority) return "evict";
  return "drop";
}

/** Tonhöhenfaktor aus Zufall 0..1: 1 ± PITCH_RANGE (auf [0.94, 1.06] geklemmt). */
export function pitchFactor(rand: number, range: number = PITCH_RANGE): number {
  const r = Number.isFinite(rand) ? Math.max(0, Math.min(1, rand)) : 0.5;
  const span = Number.isFinite(range) ? Math.max(0, Math.min(0.5, range)) : PITCH_RANGE;
  const f = 1 + (r * 2 - 1) * span;
  return Math.max(1 - span, Math.min(1 + span, f));
}

/** Musikstufe 1..4 aus Minute und Gegnerzahl (monoton, beide Hebel zählen). */
export function stageFor(enemyCount: number, minute: number): 1 | 2 | 3 | 4 {
  const e = Number.isFinite(enemyCount) ? Math.max(0, enemyCount) : 0;
  const m = Number.isFinite(minute) ? Math.max(0, minute) : 0;
  if (m >= 20 || e >= 220) return 4;
  if (m >= 12 || e >= 80) return 3;
  if (m >= 5 || e >= 20) return 2;
  return 1;
}

export interface DuckState {
  /** Boss aktiv (Bossmusik läuft). */
  boss: boolean;
  /** Zeitpunkt (AudioContext-Zeit), bis zu dem ein Level-up duckt. */
  levelupUntil: number;
}

/** Ziel-Lautstärke der Musik (1 = normal, Boss 0.55, Level-up 0.35). */
export function duckGain(now: number, state: DuckState): number {
  if (Number.isFinite(state.levelupUntil) && state.levelupUntil > now) return 0.35;
  if (state.boss) return 0.55;
  return 1;
}

export interface PanGain {
  /** Entfernungsdämpfung 0..1 (linear auf 1 bei 0 m, 0 ab maxDist). */
  gain: number;
  /** Stereoposition -1 (links) .. +1 (rechts). */
  pan: number;
}

/**
 * Entfernung und Richtung im Stereobild aus Relativposition (Meter).
 * relX bestimmt die Seite (Welt-X ≈ Bild-X der festen Kamera), relZ die Tiefe.
 */
export function panGain(relX: number, relZ: number, maxDist: number = 26): PanGain {
  const x = Number.isFinite(relX) ? relX : 0;
  const z = Number.isFinite(relZ) ? relZ : 0;
  const dist = Math.hypot(x, z);
  const max = Number.isFinite(maxDist) && maxDist > 0.5 ? maxDist : 26;
  const t = Math.max(0, Math.min(1, dist / max));
  const gain = Math.pow(1 - t, 1.5);
  const pan = Math.max(-1, Math.min(1, x / Math.max(3.5, dist)) * 0.9);
  return { gain, pan };
}

/**
 * Nächster Taktgrenze-Zeitpunkt >= now im Raster (start + n*period).
 * Exakt auf der Grenze wird die folgende Grenze geliefert (Übergang braucht
 * Vorlauf, nie rückwärts planen).
 */
export function nextBoundary(now: number, start: number, period: number): number {
  if (!Number.isFinite(period) || period <= 0) return now;
  const n = Number.isFinite(now) && Number.isFinite(start)
    ? Math.floor((now - start) / period + 1e-9) + 1
    : 1;
  return start + n * period;
}

/** Wirksame Bus-Lautstärke aus Optionen (0..1) und Bus-Grundpegel. */
export function busGain(option: number, base: number, muted: boolean): number {
  if (muted) return 0;
  const o = Number.isFinite(option) ? Math.max(0, Math.min(1, option)) : 0;
  const b = Number.isFinite(base) ? Math.max(0, base) : 0;
  return o * b;
}

/** Swarm-Dichte: ab so vielen Tieren einer Familie nur noch Schwarmklang. */
export const SWARM_THRESHOLD = 6;
export function isSwarm(count: number): boolean {
  return Number.isFinite(count) && count >= SWARM_THRESHOLD;
}
