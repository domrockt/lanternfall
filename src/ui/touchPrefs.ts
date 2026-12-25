/**
 * K78 Touch-Paket: eigene Praeferenz "Vibration" (Haptik) getrennt vom
 * gepinnten 7-Felder-Vertrag von Options. Default an; abschaltbar in den
 * Einstellungen. Vibration nur fuer seltene, wichtige Ereignisse
 * (eigener Treffer, Aufstieg, Boss-Auftritt/-Tod, SPIELGEFUEHL.md).
 */
import type { StorageLike } from "../audio/options";

export const TOUCH_PREFS_KEY = "lanternfall-touch-prefs-v1";

export interface TouchPrefs {
  haptics: boolean;
}

export const DEFAULT_TOUCH_PREFS: TouchPrefs = { haptics: true };

export type HapticKind = "hit" | "levelup" | "boss";

/** Kurze Muster (ms): 20-50 ms, keine Dauerbrummler. */
export const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  hit: 24,
  levelup: [16, 24, 20],
  boss: [36, 40, 36],
};

export interface VibrationLike {
  vibrate?: (pattern: number | number[]) => boolean;
}

function storage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function clampHaptics(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  if (v === 1 || v === "1" || v === "on") return true;
  if (v === 0 || v === "0" || v === "off") return false;
  return DEFAULT_TOUCH_PREFS.haptics;
}

export function loadTouchPrefs(s: StorageLike | null = storage()): TouchPrefs {
  if (!s) return { ...DEFAULT_TOUCH_PREFS };
  try {
    const raw = s.getItem(TOUCH_PREFS_KEY);
    if (!raw) return { ...DEFAULT_TOUCH_PREFS };
    const parsed = JSON.parse(raw) as { haptics?: unknown };
    return { haptics: clampHaptics(parsed?.haptics) };
  } catch {
    return { ...DEFAULT_TOUCH_PREFS };
  }
}

export function saveTouchPrefs(s: StorageLike | null, prefs: TouchPrefs): void {
  if (!s) return;
  try {
    s.setItem(TOUCH_PREFS_KEY, JSON.stringify({ haptics: clampHaptics(prefs.haptics) }));
  } catch { /* Quota/Privacy: still */ }
}

let current: TouchPrefs = loadTouchPrefs();
const listeners = new Set<(prefs: TouchPrefs) => void>();

export function getTouchPrefs(): TouchPrefs {
  return { ...current };
}

export function setHapticsPref(value: unknown): TouchPrefs {
  current = { haptics: clampHaptics(value) };
  saveTouchPrefs(storage(), current);
  for (const fn of listeners) {
    try { fn(getTouchPrefs()); } catch { /* UI darf nicht stoppen */ }
  }
  return getTouchPrefs();
}

export function onTouchPrefsChanged(fn: (prefs: TouchPrefs) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Nur fuer Tests: Modulzustand aus Storage neu laden. */
export function resetTouchPrefsForTest(s: StorageLike | null = null): TouchPrefs {
  current = loadTouchPrefs(s);
  return { ...current };
}

/**
 * Kurze Haptik fuer ein seltenes Ereignis. Respektiert die Einstellung und
 * fehlende Plattform-Unterstuetzung (WebView/Desktop ohne navigator.vibrate).
 */
export function vibrateHaptic(
  kind: HapticKind,
  nav: VibrationLike | undefined = typeof navigator !== "undefined" ? (navigator as VibrationLike) : undefined,
): boolean {
  if (!getTouchPrefs().haptics) return false;
  if (!nav || typeof nav.vibrate !== "function") return false;
  try {
    return nav.vibrate(HAPTIC_PATTERNS[kind]) === true;
  } catch {
    return false;
  }
}
