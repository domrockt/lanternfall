/**
 * m11-render3d-dawn-cycle K2: Tageszeit-Kurve Nacht → Dämmerung → Dawn.
 *
 * Eine Spielrunde ist 30 min (Vorgabe); Sieg = Morgendämmerung. Die Sim kennt KEINEN
 * Tageszeit-Zustand (Befund K1: SimView exponiert nur `tick`/`alpha`, src/sim/view.ts)
 * — die Tageszeit ist daher eine REINE Funktion der Sim-Sekunden:
 *
 *     simSeconds = tick / SIM_TICK_HZ + alpha · SIM_TICK_STEP   (Formel von
 *                  SimBindSource.animTime(), src/render3d/simSource.ts)
 *
 *   [0, 1740)   Nacht      — exposure 0,85 (SSOT aus m11-render3d-night-exposure),
 *                            Tint neutral (1,1,1) → BITGLEICH zur main-Baseline;
 *                            die night-exposure-Korridore (game ≤ 110, fern unberührt
 *                            vom Gate, Michelson) bleiben konstruktiv gewahrt.
 *   [1740, 1800] Dämmerung — smoothstep-Rampe auf Dawn (C1-stetig, Ableitung 0 an
 *                            beiden Phasenrändern → kein Flackern am Übergang, K4).
 *   [1800, ∞)   Dawn-Halt — Rundenende = Sieg-Moment, hell + warm (amber).
 *
 * Werte (EINMAL festgelegt, kein Suchlauf — Analyse-Regel 3):
 *   DAWN_EXPOSURE 1,20 — Dawn lumaMean(game)-Korridor [105, 125]: gegenüber Nacht
 *   (95,09, night-after2.json) klar wahrnehmbar heller, Near-White-Tor (≤ 4,16 %)
 *   bleibt K5-Beleg. Leuchtfarbe = Palette-Farbe amber (src/palette.ts Index 20,
 *   0xffb84d) — Projekt-Palette statt freier Farbwahl.
 *
 * Diese Datei ist THREE-FREI (und phaser-frei) — testbar ohne Renderer; post.ts
 * (K3) setzt die bestehende uExposure-Uniform aus dieser Kurve.
 */

/** Feste Ticklänge/Rate der Sim (Quelle: src/sim/clock.ts, S1-Kontrakt). */
import { SIM_TICK_HZ, SIM_TICK_STEP } from "../sim/clock";

/** Eine Spielrunde: 30 min (Vorgabe-Briefing). */
export const ROUND_SECONDS = 30 * 60;

/** Rundenminute, ab der die Dämmerungsrampe beginnt (29:00). */
export const DAWN_START_SECONDS = 29 * 60;

/** Nacht-Exposure — SSOT übernommen aus m11-render3d-night-exposure (post.ts 0,85). */
export const NIGHT_EXPOSURE = 0.85;

/** Dawn-Endexposition (Sieg-Moment, Korridor [105, 125] lumaMean(game), siehe oben). */
export const DAWN_EXPOSURE = 1.2;

/** Leuchtfarbe Dawn: amber 0xffb84d (src/palette.ts Index 20) normiert auf [0,1]. */
export const DAWN_TINT_R = 255 / 255;
export const DAWN_TINT_G = 184 / 255;
export const DAWN_TINT_B = 77 / 255;

/** Ein Tageszeit-Sample (Exposition + Leuchtfarbe + Rampenwert). */
export interface DayNightSample {
  exposure: number;
  tintR: number;
  tintG: number;
  tintB: number;
  /** Rampenwert 0 = Nacht, 1 = Dawn (für Tests/Probes). */
  dawnK: number;
}

/**
 * Sim-Sekunden aus dem festen Takt — EXAKT die Formel von
 * `SimBindSource.animTime()` (src/render3d/simSource.ts). Die Bindung der
 * Kurve an diese Formel ist das Determinismus-Tor (K4: bitgleich bei fixem Seed).
 */
export function simSecondsFromTick(tick: number, alpha = 0): number {
  return tick / SIM_TICK_HZ + alpha * SIM_TICK_STEP;
}

/** Clamp auf die Rundenlänge; NaN/∞ → 0 (Nacht — sicherer Default). */
export function clampSimSeconds(simSeconds: number): number {
  if (!Number.isFinite(simSeconds)) return 0;
  return simSeconds < 0 ? 0 : simSeconds > ROUND_SECONDS ? ROUND_SECONDS : simSeconds;
}

/** Hermite-smoothstep auf [0,1] (3t² − 2t³), Eingabe ungeclampt. */
function smooth01(x: number): number {
  const t = x < 0 ? 0 : x > 1 ? 1 : x;
  return t * t * (3 - 2 * t);
}

/**
 * Reine Kurvenfunktion, allokationsfrei über `out` (Render-Pfad, keine
 * Allokationen im Frame — Android-Regel). Nacht-Zweig ist bitgleich: k = 0
 * liefert exakt `NIGHT_EXPOSURE` und Tint exakt (1,1,1).
 */
export function dayNightInto(simSeconds: number, out: DayNightSample): DayNightSample {
  const t = clampSimSeconds(simSeconds);
  const k = smooth01((t - DAWN_START_SECONDS) / (ROUND_SECONDS - DAWN_START_SECONDS));
  out.dawnK = k;
  if (k === 0) {
    // Nacht bitgleich (night-exposure-Baseline 0,85 / Tint neutral).
    out.exposure = NIGHT_EXPOSURE;
    out.tintR = 1;
    out.tintG = 1;
    out.tintB = 1;
  } else if (k === 1) {
    // Dawn-Endwert bit-exakt (smooth01(1) === 1 — kein 1-ulp-Drift durchs Lerp).
    out.exposure = DAWN_EXPOSURE;
    out.tintR = DAWN_TINT_R;
    out.tintG = DAWN_TINT_G;
    out.tintB = DAWN_TINT_B;
  } else {
    out.exposure = NIGHT_EXPOSURE + (DAWN_EXPOSURE - NIGHT_EXPOSURE) * k;
    out.tintR = 1 + (DAWN_TINT_R - 1) * k;
    out.tintG = 1 + (DAWN_TINT_G - 1) * k;
    out.tintB = 1 + (DAWN_TINT_B - 1) * k;
  }
  return out;
}

/** Bequeme Test-/Probe-Form (allokiert). */
export function dayNightAt(simSeconds: number): DayNightSample {
  return dayNightInto(simSeconds, { exposure: 0, tintR: 1, tintG: 1, tintB: 1, dawnK: 0 });
}
