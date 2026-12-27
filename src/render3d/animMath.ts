/**
 * Reine Animationsmathematik (K24/K23): Phasen-Integration aus zurueckgelegtem
 * Weg, begrenzte Drehrate, stabiler Seed je Instanz, Tempomischung und
 * Clip-Gewichte. Three-frei und direkt testbar (tests/animation-k24.test.ts).
 */

export const TAU = Math.PI * 2;
/** Maximale Drehrate des Helden: 360 Grad/s – kein 90/180-Grad-Sprung mehr. */
export const HERO_TURN_RATE = Math.PI * 2;
/** GEGNER.md 2: humanoid etwa 240 Grad/s, schwere 120, kleine 480. */
export type EnemyBodyBuild = "humanoid" | "heavy" | "small";
export const ENEMY_TURN_RATES: Record<EnemyBodyBuild, number> = {
  humanoid: (240 * Math.PI) / 180,
  heavy: (120 * Math.PI) / 180,
  small: (480 * Math.PI) / 180,
};
/** Standard (humanoid) 240 Grad/s. */
export const ENEMY_TURN_RATE = ENEMY_TURN_RATES.humanoid;
const SMALL_ENEMIES = new Set([
  "bog_rat", "wisp", "crow", "bat", "spider", "toad", "imp", "slime", "reaper_bat",
]);
const HEAVY_ENEMIES = new Set([
  "knight", "golem", "abom", "treant", "bone_lord", "bell_golem", "moor_queen",
  "pale_shepherd", "hollow_king", "gargoyle", "horror",
  // K184: Moorleiche ist schwer und dreht traege (GEGNER.md: schwere 120 Grad/s).
  "bogzombie",
]);
export function enemyBodyBuild(id: string): EnemyBodyBuild {
  if (HEAVY_ENEMIES.has(id)) return "heavy";
  if (SMALL_ENEMIES.has(id)) return "small";
  return "humanoid";
}
export function enemyTurnRate(id: string): number {
  return ENEMY_TURN_RATES[enemyBodyBuild(id)];
}

export function wrap01(v: number): number {
  const x = v % 1;
  return x < 0 ? x + 1 : x;
}

/** Deterministischer 0..1-Hash (stabil, keine Positionsabhaengigkeit). */
export function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Stabiler Seed je Sim-Slot und Gegnertyp (bleibt ueber die Lebenszeit gleich). */
export function stableSeed(slot: number, type: number): number {
  return hash01((slot + 1) * 0.731 + (type + 1) * 17.13 + 3.7);
}

/** Phase aus zurueckgelegtem Weg: dist/stride, keine Zeit*Tempo-Spruenge. */
export function integratePhase(phase: number, dist: number, stride: number): number {
  if (!Number.isFinite(dist) || dist <= 0) return wrap01(phase);
  const s = Number.isFinite(stride) && stride > 1e-4 ? stride : 0.8;
  return wrap01(phase + dist / s);
}

export function shortestAngle(from: number, to: number): number {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d < -Math.PI) d += TAU;
  return d;
}

/** Dreht current um hoechstens maxRate*dt auf target zu (kuerzester Weg). */
export function turnToward(current: number, target: number, maxRate: number, dt: number): number {
  const d = shortestAngle(current, target);
  const step = Math.min(Math.abs(d), Math.max(0, maxRate) * Math.max(0, dt));
  if (step <= 0) return current;
  return current + Math.sign(d) * step;
}

export function smoothstep(lo: number, hi: number, v: number): number {
  const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

/** Lauf-Anteil nach Tempo: 0 = Gehen, 1 = Laufen (weicher Uebergang). */
export function runBlendForSpeed(speed: number, walkMax = 1.35, runMin = 2.35): number {
  if (!Number.isFinite(speed)) return 0;
  return smoothstep(walkMax, runMin, speed);
}

/** Stride-Meta eines Clips mit sicherem Rueckfall. */
export interface ClipAnimMeta {
  strideM?: number;
  durationS?: number;
}

export interface FigureAnimMeta {
  walk?: ClipAnimMeta;
  run?: ClipAnimMeta;
  idle?: ClipAnimMeta;
  start?: ClipAnimMeta;
  stop?: ClipAnimMeta;
  turn?: ClipAnimMeta;
  hit?: ClipAnimMeta;
  attack?: ClipAnimMeta;
  cast?: ClipAnimMeta;
  death?: ClipAnimMeta;
  death2?: ClipAnimMeta;
}

/** Gewicht des Walk-Clips gegenueber einem Aktionsclip (1 = Walk). */
export function actionWalkWeight(progress: number, fadeIn = 0.2, fadeOutStart = 0.7): number {
  const p = Math.max(0, Math.min(1, progress));
  const inW = 1 - smoothstep(0, fadeIn, p);
  const outW = smoothstep(fadeOutStart, 1, p);
  return Math.max(inW, outW);
}

/** Exponentiell abklingender Rueckstoss (Meter) fuer Treffer in Schlagrichtung. */
export function decayImpulse(value: number, dt: number, halfLife = 0.09): number {
  if (dt <= 0) return value;
  return value * Math.pow(0.5, dt / halfLife);
}

/** Gedämpfte Feder fuer Nachschwingen (Laterne/Umhang). */
export interface SpringState {
  x: number;
  v: number;
}
export function springStep(s: SpringState, target: number, stiffness: number, damping: number, dt: number): void {
  const d = Math.max(0, Math.min(0.05, dt));
  if (d <= 0) return;
  const a = (target - s.x) * stiffness - s.v * damping;
  s.v += a * d;
  s.x += s.v * d;
}
