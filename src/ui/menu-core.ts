/**
 * M11-ui-pure-contract (K2/K3): reiner Kern der Menü-Logik — ohne jeden
 * Framework-Griff (kein phaser, keine Szenen/Audio/Render3D-Imports).
 * Inhalt von v2 (HD-2D): Menü-Visuals, Repeat-Tick, Fokus-Kreis.
 * Die Phaser-Adapter in menu.ts/options-menu.ts importieren von hier und
 * re-exportieren, damit bestehende Importpfade (Szenen, Tests) unverändert
 * bleiben. Verhalten bitgleich zur Vorher-Version (m10-options-focus /
 * m10-gamepad-menu-nav).
 */

import { C } from "../palette";

/** Anteil, auf den der Knopf-Hintergrund im Pressed-Zustand abdunkelt. */
export const BUTTON_PRESSED_ALPHA = 0.72;

/** Eingabe-Zustand eines Menüknopfs (rein, testbar — m10-options-focus). */
export interface ButtonVisualState {
  focus: boolean;
  hover: boolean;
  pressed: boolean;
  baseColorIndex: number;
}

/** Sichtbares Ergebnis (Outline/Textfarbe/Hintergrund-Abdunkelung). */
export interface ButtonVisual {
  outlineVisible: boolean;
  labelColorIndex: number;
  bgAlpha: number;
}

/**
 * M10-options-focus: einheitliche Zustandsmatrix aller Menüknöpfe. Tastatur-Fokus,
 * Maus-Hover und Touch-Press zeigen denselben aktiven Zustand (Lanternfarbe +
 * 1-px-Rahmen); gedrückt wirkt zusätzlich kurz dunkler. Idle bleibt unverändert
 * (AE=0): kein Outline, Basisfarbe, bgAlpha 1.
 */
export function menuButtonVisual(s: ButtonVisualState): ButtonVisual {
  const active = s.focus || s.hover || s.pressed;
  return {
    outlineVisible: active,
    labelColorIndex: active ? C.lantern : s.baseColorIndex,
    bgAlpha: s.pressed ? BUTTON_PRESSED_ALPHA : 1,
  };
}

// ---------------------------------------------------------------------------
// M10-gamepad-menu-nav: Repeat-Debounce (Widget-Ebene).
// ---------------------------------------------------------------------------

/** Erstwiederholung beim Halten einer Richtung (ms). */
export const MENU_REPEAT_FIRST_MS = 200;
/** Folgerepeat beim weiteren Halten (ms). */
export const MENU_REPEAT_NEXT_MS = 100;

/** Veränderlicher Zustand des Repeat-Debounce (reine Funktion, testbar). */
export interface MenuRepeatState {
  held: boolean;
  /** Anzahl Feuer seit Press-Flanke (1 = der Press selbst). */
  fires: number;
  /** Zeitpunkt des letzten Feuers (ms). */
  lastFireMs: number;
}

/**
 * Ein Repeat-Kanal (z. B. „Hoch gehalten“). Rein und testbar:
 * - Press-Flanke (held false→true) feuert sofort.
 * - Nach MENU_REPEAT_FIRST_MS feuert die Erstwiederholung,
 *   danach alle MENU_REPEAT_NEXT_MS (driftfrei via lastFireMs += interval).
 * - Loslassen setzt zurück; ein neuer Press feuert wieder sofort.
 */
export function menuRepeatTick(
  s: MenuRepeatState,
  held: boolean,
  nowMs: number,
): boolean {
  if (held) {
    if (!s.held) {
      s.held = true;
      s.fires = 1;
      s.lastFireMs = nowMs;
      return true;
    }
    const interval = s.fires === 1 ? MENU_REPEAT_FIRST_MS : MENU_REPEAT_NEXT_MS;
    if (nowMs - s.lastFireMs >= interval) {
      s.fires++;
      s.lastFireMs += interval;
      return true;
    }
    return false;
  }
  s.held = false;
  s.fires = 0;
  return false;
}

// ---------------------------------------------------------------------------
// Fokus-Kreis über einer Knopfliste (Widget-Ebene).
// ---------------------------------------------------------------------------

/**
 * Strukturelle Knopf-API, die der Fokus-Kreis braucht (rein). Die Phaser-
 * Adapter implementieren sie über MenuButton (menu.ts) — strukturell
 * kompatibel, kein Typ-Import nötig.
 */
export interface MenuFocusButton {
  /** Hovern/Fokus setzt Rahmen + Text auf Laternenfarbe. */
  setFocused(value: boolean): void;
  /** Löst den Knopf ohne Zeiger aus (Gamepad-Fokus). */
  press(): void;
}

/** Rückrufe des Fokus-Kreises. */
export interface MenuFocusCallbacks {
  /** Back (z. B. B-Knopf) — Szenen-Verantwortung (Overlay schließen o. ä.). */
  onBack?: () => void;
}

/**
 * Fokus-Kreis über einer Knopfliste (Widget-Ebene). moveFocus(delta) springt
 * wrapping weiter/zurück und visualisiert Fokus genau wie Hover (setFocused →
 * Lanternfarbe + 1-px-Rahmen). confirm()/back() feuern die Rückrufe; Maus- und
 * Touch-Pfade (pointerover/pointerdown) werden nicht berührt (AE=0).
 */
export class MenuFocus {
  private readonly buttons: readonly MenuFocusButton[];
  private readonly callbacks: MenuFocusCallbacks;
  private index = 0;

  constructor(buttons: readonly MenuFocusButton[], callbacks: MenuFocusCallbacks = {}) {
    this.buttons = buttons;
    this.callbacks = callbacks;
    this.paint();
  }

  get currentIndex(): number {
    return this.index;
  }

  /** delta = +1 (weiter) / −1 (zurück), wrappt am Kreis. */
  moveFocus(delta: number): void {
    const count = this.buttons.length;
    if (count === 0) return;
    const next = ((this.index + delta) % count + count) % count;
    if (next !== this.index) {
      this.index = next;
      this.paint();
    }
  }

  /** Springt direkt auf einen Index (z. B. um Hover-Fokus zu übernehmen). */
  setIndex(i: number): void {
    if (i < 0 || i >= this.buttons.length || i === this.index) return;
    this.index = i;
    this.paint();
  }

  /**
   * Confirm auf dem fokussierten Knopf: feuert genau EIN Event (den onClick des
   * Knopfs via press()); deaktivierte Knöpfe tun nichts. Kein zusätzlicher
   * onConfirm-Hook — ein Pad-Frame darf nie zwei Events auslösen.
   */
  confirm(): void {
    this.buttons[this.index]?.press();
  }

  back(): void {
    this.callbacks.onBack?.();
  }

  private paint(): void {
    this.buttons.forEach((b, i) => b.setFocused(i === this.index));
  }
}
