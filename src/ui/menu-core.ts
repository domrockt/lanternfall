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
import type { ActionState, GamepadSnapshot } from "../input/InputState";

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
// M11-ui-gamepad-menues: gemeinsame Pad-Navigation (gehaltene Richtungen).
// ---------------------------------------------------------------------------

/** Ausgabe eines Pad-Frames: hoechstens EINE Aktion. */
export type MenuPadAction = "up" | "down" | "left" | "right" | "confirm" | "back";

export type MenuPadDirection = "up" | "down" | "left" | "right";

/** Zustand der gemeinsamen Pad-Navigation (ein Objekt pro Menue-Szene). */
export interface MenuPadNav {
  /** Ein Repeat-Kanal je Richtung (Press-Flanke feuert sofort). */
  repeat: Record<MenuPadDirection, MenuRepeatState>;
  /** Confirm/Back sind reine Flanken (kein Repeat). */
  prevConfirm: boolean;
  prevBack: boolean;
}

export function freshMenuPadNav(): MenuPadNav {
  return {
    repeat: {
      up: { held: false, fires: 0, lastFireMs: -1 },
      down: { held: false, fires: 0, lastFireMs: -1 },
      left: { held: false, fires: 0, lastFireMs: -1 },
      right: { held: false, fires: 0, lastFireMs: -1 },
    },
    prevConfirm: false,
    prevBack: false,
  };
}

/** Setzt die Navigation komplett zurueck (Szenenwechsel, Overlay auf/zu). */
export function resetMenuPadNav(nav: MenuPadNav): void {
  nav.repeat.up = { held: false, fires: 0, lastFireMs: -1 };
  nav.repeat.down = { held: false, fires: 0, lastFireMs: -1 };
  nav.repeat.left = { held: false, fires: 0, lastFireMs: -1 };
  nav.repeat.right = { held: false, fires: 0, lastFireMs: -1 };
  nav.prevConfirm = false;
  nav.prevBack = false;
}

/**
 * Uebernimmt gehaltene Aktionen ohne zu feuern (z. B. waehrend ein Overlay die
 * Eingabe konsumiert) — verhindert nachlaufende Flanken/Repeats beim Schliessen.
 */
export function syncMenuPadNav(nav: MenuPadNav, held: ActionState): void {
  resetMenuPadNav(nav);
  nav.prevConfirm = held.confirm === true;
  nav.prevBack = held.back === true;
}

const MENU_PAD_DIRECTIONS = ["up", "down", "left", "right"] as const;

/**
 * Priming beim "Scharfschalten" einer Szene (padArmed) oder beim Öffnen eines
 * Overlays: gehaltene Richtungen gelten als bereits gedrueckt (kein sofortiger
 * Schritt aus einer alten Flanke), Confirm/Back sind als Flanke verbraucht.
 * Der Repeat-Takt laeuft danach normal weiter (200 ms / 100 ms).
 */
export function primeMenuPadNav(nav: MenuPadNav, held: ActionState, nowMs: number): void {
  resetMenuPadNav(nav);
  nav.prevConfirm = held.confirm === true;
  nav.prevBack = held.back === true;
  for (const dir of MENU_PAD_DIRECTIONS) {
    if (held[dir] !== true) continue;
    nav.repeat[dir] = { held: true, fires: 1, lastFireMs: nowMs };
  }
}

/**
 * "Pad wieder scharf"-Gate fuer Menue-Szenen: nur echte Knoepfe/D-Pad
 * blockieren (A/B/Start sowie 12-15). Analogachsen zaehlen bewusst NICHT:
 * ein driftender Stick (Bluetooth/Android-TV) darf die Szene nicht dauerhaft
 * eingabesblind machen. Die Achsen sind im Adapter bereits totzonen-gefiltert
 * (Gamepad.ts, Engage 0.34), echte Richtungen kommen weiterhin als Aktionen an.
 */
export function menuPadArmReady(pad: GamepadSnapshot | null | undefined): boolean {
  const buttons = pad?.buttons ?? [];
  const blocked = [0, 1, 9, 12, 13, 14, 15];
  for (const i of blocked) if (buttons[i] === true) return false;
  return true;
}

/**
 * Ein Pad-Frame der Menue-Navigation. Erwartet GEHALTENE Aktionen
 * (`readGamepadMoveActions(snapshot)`), nicht die Flanken aus
 * `InputState.update` — nur so kann der Repeat-Takt greifen.
 *
 * - Richtungen laufen ueber `menuRepeatTick`: Press sofort, dann
 *   `MENU_REPEAT_FIRST_MS`, danach `MENU_REPEAT_NEXT_MS` (driftfrei).
 * - Confirm/Back feuern nur auf der Press-Flanke.
 * - Prioritaet back > up > down > left > right > confirm; pro Frame genau
 *   EINE Aktion (kein Doppel-Event, auch wenn mehrere Achsen/Knoepfe gleich-
 *   zeitig gehalten werden).
 * - Alle vier Repeat-Kanaele werden JEDEN Frame gepflegt. Eine Confirm-Flanke,
 *   die in einem Frame mit Richtungs-Repeat zuruecksteht, wird NICHT verbraucht
 *   — sie feuert im naechsten ruhigen Frame (sonst ginge jeder ~6. A-Tap
 *   waehrend gehaltener Richtung verloren).
 */
export function menuPadStep(
  nav: MenuPadNav,
  held: ActionState,
  nowMs: number,
): MenuPadAction | null {
  const fired = {
    up: menuRepeatTick(nav.repeat.up, held.up === true, nowMs),
    down: menuRepeatTick(nav.repeat.down, held.down === true, nowMs),
    left: menuRepeatTick(nav.repeat.left, held.left === true, nowMs),
    right: menuRepeatTick(nav.repeat.right, held.right === true, nowMs),
  };
  const backEdge = held.back === true && !nav.prevBack;
  const confirmEdge = held.confirm === true && !nav.prevConfirm;
  nav.prevBack = held.back === true;
  if (backEdge) {
    nav.prevConfirm = held.confirm === true;
    return "back";
  }
  if (fired.up) return "up";
  if (fired.down) return "down";
  if (fired.left) return "left";
  if (fired.right) return "right";
  nav.prevConfirm = held.confirm === true;
  if (confirmEdge) return "confirm";
  return null;
}

/**
 * Fokus-Delta einer Navigations-Aktion fuer lineare Fokus-Listen:
 * up/left = -1, down/right = +1; confirm/back/null = null (kein Schritt).
 */
export function menuPadFocusDelta(action: MenuPadAction | null): -1 | 1 | null {
  if (action === "up" || action === "left") return -1;
  if (action === "down" || action === "right") return 1;
  return null;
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
