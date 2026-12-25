/**
 * Darstellungs-Voreinstellungen der 3D-Menues (Schriftgroesse).
 * Eigenes Modul wie tonSettings.ts, damit der gepinnte 7-Felder-Vertrag von
 * Options (src/audio/options.ts) unangetastet bleibt.
 */
import type { StorageLike } from "../audio/options";

export const UI_PREFS_KEY = "lanternfall-ui-prefs-v1";

export type FontSizePref = "normal" | "gross";

export interface UiPrefs {
  fontSize: FontSizePref;
}

export const DEFAULT_UI_PREFS: UiPrefs = { fontSize: "normal" };

/** Fliesstext-Groesse in CSS-Px (nie unter 16 px). */
export const FONT_SIZE_PX: Record<FontSizePref, number> = { normal: 16, gross: 19 };

function storage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function clampFontSize(v: unknown): FontSizePref {
  return v === "gross" ? "gross" : "normal";
}

export function loadUiPrefs(s: StorageLike | null = storage()): UiPrefs {
  if (!s) return { ...DEFAULT_UI_PREFS };
  try {
    const raw = s.getItem(UI_PREFS_KEY);
    if (!raw) return { ...DEFAULT_UI_PREFS };
    const parsed = JSON.parse(raw) as { fontSize?: unknown };
    return { fontSize: clampFontSize(parsed?.fontSize) };
  } catch {
    return { ...DEFAULT_UI_PREFS };
  }
}

export function saveUiPrefs(s: StorageLike | null, prefs: UiPrefs): void {
  if (!s) return;
  try {
    s.setItem(UI_PREFS_KEY, JSON.stringify({ fontSize: clampFontSize(prefs.fontSize) }));
  } catch { /* Quota/Privacy: still */ }
}

let current: UiPrefs = loadUiPrefs();
const listeners = new Set<(prefs: UiPrefs) => void>();

export function getUiPrefs(): UiPrefs {
  return { ...current };
}

export function setFontSizePref(value: unknown): UiPrefs {
  current = { fontSize: clampFontSize(value) };
  saveUiPrefs(storage(), current);
  applyUiPrefs(current);
  for (const fn of listeners) {
    try { fn(getUiPrefs()); } catch { /* UI darf nicht stoppen */ }
  }
  return getUiPrefs();
}

export function onUiPrefsChanged(fn: (prefs: UiPrefs) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** CSS-Laenge fuer Fliesstext: waechst mit der Bildhoehe, nie unter 16 px. */
export function fontSizeCss(pref: FontSizePref): string {
  return pref === "gross" ? "clamp(19px, 2.35vh, 26px)" : "clamp(16px, 1.9vh, 21px)";
}

/** Setzt die CSS-Variable --lf-font-size auf dem Wurzelelement. */
export function applyUiPrefs(prefs: UiPrefs = current): void {
  if (typeof document === "undefined") return;
  document.documentElement.style.setProperty("--lf-font-size", fontSizeCss(clampFontSize(prefs.fontSize)));
}

/** Nur fuer Tests: Modulzustand aus Storage neu laden. */
export function resetUiPrefsForTest(s: StorageLike | null = null): UiPrefs {
  current = loadUiPrefs(s);
  return { ...current };
}
