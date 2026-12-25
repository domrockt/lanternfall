/**
 * Eigene Ton-Option "Umgebung" (ambient 0..1), getrennt von Options in
 * options.ts (deren 7-Felder-Vertrag von fremden Tests gepinnt ist).
 * Persistiert unter eigenem localStorage-Schlüssel, Default 0.7.
 */
import type { StorageLike } from "./options";

export const AMBIENT_KEY = "lanternfall-ton-ambient-v1";
export const DEFAULT_AMBIENT = 0.7;

export type AmbientListener = (value: number) => void;

function clampAmbient(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return DEFAULT_AMBIENT;
  return Math.max(0, Math.min(1, n));
}

function storage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

let current = loadAmbient();
const listeners = new Set<AmbientListener>();

export function loadAmbient(s: StorageLike | null = storage()): number {
  if (!s) return DEFAULT_AMBIENT;
  try {
    const raw = s.getItem(AMBIENT_KEY);
    if (raw === null) return DEFAULT_AMBIENT;
    const parsed = JSON.parse(raw) as { ambient?: unknown };
    return clampAmbient(parsed?.ambient ?? DEFAULT_AMBIENT);
  } catch {
    return DEFAULT_AMBIENT;
  }
}

export function getAmbient(): number {
  return current;
}

export function setAmbient(value: number): number {
  current = clampAmbient(value);
  try {
    storage()?.setItem(AMBIENT_KEY, JSON.stringify({ ambient: current }));
  } catch { /* Quota/Privacy: still */ }
  for (const fn of listeners) {
    try { fn(current); } catch { /* Listener darf UI nicht stoppen */ }
  }
  return current;
}

export function onAmbientChanged(fn: AmbientListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Für Tests: Modulzustand neu aus einem Storage laden. */
export function resetAmbientForTest(s: StorageLike | null = null): number {
  current = loadAmbient(s);
  return current;
}
