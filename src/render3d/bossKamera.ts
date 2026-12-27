/**
 * K448: kleines deterministisches Kamerawackeln beim Boss-Auftritt
 * (Schlag auf den Boden). Tick-gebunden, keine Wanduhr; ohne gesetzten
 * Impuls exakt null (Kamera-Pins bleiben unberuehrt).
 */
export const BOSS_WACKEL_TICKS = 17; // ~0,28 s bei 60 Hz

let startTick = -1;
let staerke = 0;

export function setzeBossKameraWackel(tick: number, s: number): void {
  if (!(s > 0)) return;
  startTick = tick;
  staerke = Math.min(0.25, s);
}

export function bossKameraWackelReset(): void {
  startTick = -1;
  staerke = 0;
}

/** Liefert den Versatz (Meter) fuer den aktuellen Tick; Scratch-Objekt. */
const offset = { x: 0, y: 0, z: 0 };

export function bossKameraOffset(tick: number): { x: number; y: number; z: number } {
  offset.x = 0; offset.y = 0; offset.z = 0;
  if (startTick < 0 || !(staerke > 0)) return offset;
  const age = tick - startTick;
  if (age < 0 || age >= BOSS_WACKEL_TICKS) {
    if (age >= BOSS_WACKEL_TICKS) { startTick = -1; staerke = 0; }
    return offset;
  }
  const k = 1 - age / BOSS_WACKEL_TICKS;
  const a = Math.sin(age * 2.7) * staerke * k * k;
  const b = Math.cos(age * 3.9) * staerke * 0.6 * k * k;
  offset.x = a;
  offset.y = b * 0.8;
  offset.z = b * 0.35;
  return offset;
}
