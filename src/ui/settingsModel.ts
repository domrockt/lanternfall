/**
 * Reine Regeln des Einstellungsbildschirms (3D-Menues): Zeilen, Schrittwerte,
 * Umschalter und Bildraten-Zyklus 30 / 60 / Auto. Ohne DOM testbar.
 */
import { FPS_30, FPS_60, FPS_AUTO } from "../logic/fps-cap";
import type { FontSizePref } from "./uiPrefs";

export interface SettingsView {
  music: number;
  sfx: number;
  ambient: number;
  shake: boolean;
  damageNumbers: boolean | "little";
  fontSize: FontSizePref;
  haptics: boolean;
  fps: number;
}

export type SettingKey = keyof SettingsView;

export const SETTINGS_LABELS: readonly string[] = [
  "Musik", "Effekte", "Umgebung", "Bildwackeln", "Schadenszahlen", "Schriftgröße", "Vibration", "Bildrate",
];
export const SETTINGS_BACK_ROW = 8;
export const SETTINGS_ROW_COUNT = 9;
export const FPS_CYCLE: readonly number[] = [FPS_30, FPS_60, FPS_AUTO];

export interface SettingChange {
  key: SettingKey;
  value: number | string | boolean;
}

function round1(v: number): number {
  return Math.round(Math.max(0, Math.min(1, v)) * 10) / 10;
}

/**
 * Naechster Wert einer Zeile. `step` = -1/0/+1 (links/rechts bzw. bestaetigen).
 * Slider (0..2): ±0,1, bestaetigen ohne Wirkung. Umschalter (3..6): jeder
 * Tastendruck wechselt bzw. zyklisiert. Zeile 7 = Zurueck -> null.
 */
export function stepSettingRow(view: SettingsView, row: number, step: number): SettingChange | null {
  if (!Number.isFinite(row) || row < 0 || row >= SETTINGS_ROW_COUNT) return null;
  if (row === SETTINGS_BACK_ROW) return null;
  const dir = step < 0 ? -1 : 1;
  switch (row) {
    case 0: return step === 0 ? null : { key: "music", value: round1(view.music + dir * 0.1) };
    case 1: return step === 0 ? null : { key: "sfx", value: round1(view.sfx + dir * 0.1) };
    case 2: return step === 0 ? null : { key: "ambient", value: round1(view.ambient + dir * 0.1) };
    case 3: return { key: "shake", value: !view.shake };
    case 4: {
      const steps: Array<boolean | "little"> = [false, "little", true];
      const idx = Math.max(0, steps.indexOf(view.damageNumbers));
      const next = (idx + (step < 0 ? steps.length - 1 : 1)) % steps.length;
      return { key: "damageNumbers", value: steps[next] };
    }
    case 5: return { key: "fontSize", value: view.fontSize === "gross" ? "normal" : "gross" };
    case 6: return { key: "haptics", value: !view.haptics };
    case 7: {
      const idx = FPS_CYCLE.indexOf(view.fps);
      const next = (idx < 0 ? 0 : (idx + dir + FPS_CYCLE.length) % FPS_CYCLE.length);
      return { key: "fps", value: FPS_CYCLE[next] };
    }
    default: return null;
  }
}
