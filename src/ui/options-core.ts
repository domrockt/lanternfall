/**
 * M11-ui-pure-contract (K2/K3): reine Options-Zeilen-Logik — ohne jeden
 * Framework-Griff. Inhalt von v2 (HD-2D): Zeilen-Auswahl/Wrap, ZURÜCK-Zeile,
 * "<"-Glyph-Treffer und Hover-Guard. Der Phaser-Adapter (options-menu.ts)
 * importiert von hier und re-exportiert hoverRowAllowed, damit bestehende
 * Importpfade (Szenen, Tests) unverändert bleiben. Verhalten bitgleich.
 */

/**
 * M10-options-focus: Zeilen-Hover gilt nur, wenn der Zeiger sich seit dem
 * Öffnen bewegt hat. Ohne diesen Guard öffnet das Overlay unter einem
 * stillstehenden Mauszeiger (OPTIONEN-Knopf sitzt über Zeile 6 ZURÜCK) mit
 * fokussierter ZURÜCK-Zeile statt Zeile 0 — Uneinigkeit zwischen Tastatur-
 * und Maus-Fokus-Start (Befund K1, shots/m10-options-focus-before.json).
 * Rein, testbar.
 */
export function hoverRowAllowed(
  pointer: { x: number; y: number },
  openPointer: { x: number; y: number } | null,
): boolean {
  if (!openPointer) return true;
  return pointer.x !== openPointer.x || pointer.y !== openPointer.y;
}

/**
 * Zeilen-Auswahl mit Wrap (hoch/runter über die Kreisliste). Rein, testbar —
 * entspricht 1:1 der bisherigen moveRow-/handleKey-Arithmetik.
 */
export function wrapRowIndex(index: number, delta: number, count: number): number {
  return ((index + delta) % count + count) % count;
}

/**
 * Die letzte Zeile ist ZURÜCK (schließt das Menü statt einen Wert zu ändern).
 */
export function isOptionsBackRow(row: number, rowCount: number): boolean {
  return row >= rowCount - 1;
}

/** Toleranz, in der ein Tap neben dem "<"-Glyph noch als Senken zählt (px). */
export const ARROW_HIT_TOLERANCE_PX = 22;

/**
 * Tap auf dem "<"-Glyph senkt (-1), alles andere erhöht/umschaltet (+1).
 * Entspricht 1:1 dem bisherigen pointerdown-Delta im Optionsmenü.
 */
export function arrowHitDelta(pointerX: number, arrowLeftX: number): -1 | 1 {
  return Math.abs(pointerX - arrowLeftX) <= ARROW_HIT_TOLERANCE_PX ? -1 : 1;
}
