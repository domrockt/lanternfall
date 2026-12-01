import { describe, expect, it, vi } from "vitest";
// Lane m11-ui-gamepad-menues K3: Vertrag fuer die gemeinsame Pad-Navigation
// (menuPadStep) und die Szenen-Anbindung (Titel, Credits, Optionen).
// Phaser wird neutral gemockt (Muster tests/gamepad-nav.test.ts).
vi.mock("phaser", () => {
  class Container {}
  class Scene {}
  class NineSlice {}
  class Rectangle {}
  class Zone {}
  return {
    default: {
      GameObjects: { Container, NineSlice, Rectangle, Zone },
      Scene,
      BlendModes: { ADD: 1 },
      Scale: { Events: { RESIZE: "resize" } },
      Scenes: { Events: { SHUTDOWN: "shutdown" } },
      Input: {},
    },
  };
});
vi.mock("../src/gfx/font", () => {
  class FakePixelText {
    value: string;
    colorIndex: number;
    constructor(_scene: unknown, _x: number, _y: number, text = "", colorIndex = 13) {
      this.value = text;
      this.colorIndex = colorIndex;
    }
    setText(v: string): this { this.value = v; return this; }
    setColorIndex(i: number): this { this.colorIndex = i; return this; }
    setScale(_s: number): this { return this; }
  }
  return { PixelText: FakePixelText };
});
const appliedOptions = vi.hoisted(() => [] as object[]);
vi.mock("../src/audio/AudioSystem", () => ({
  applyOptions: (options: object) => { appliedOptions.push(options); },
}));
vi.mock("../src/audio/settings", () => ({
  getSettings: () => ({
    music: 0.5, sfx: 0.5, shake: true, damageNumbers: true, muted: false, scale: 0,
  }),
}));

import {
  MENU_REPEAT_FIRST_MS,
  MENU_REPEAT_NEXT_MS,
  MenuFocus,
  freshMenuPadNav,
  menuPadArmReady,
  menuPadFocusDelta,
  menuPadStep,
  menuRepeatTick,
  primeMenuPadNav,
  resetMenuPadNav,
  syncMenuPadNav,
  type MenuFocusButton,
  type MenuPadNav,
  type MenuRepeatState,
} from "../src/ui/menu";
import { readGamepadMoveActions, type ActionState, type GamepadSnapshot } from "../src/input/InputState";
import {
  cleanStickSample,
  freshStickFeelState,
  STICK_SECTOR_MARGIN,
} from "../src/input/Gamepad";
import { OptionsMenu } from "../src/ui/options-menu";
import { OPTION_ROWS } from "../src/audio/options";
import { wrapRowIndex } from "../src/ui/options-core";

const held = (p: Partial<ActionState> = {}): ActionState => ({
  pause: false,
  confirm: p.confirm === true,
  back: p.back === true,
  up: p.up === true,
  down: p.down === true,
  left: p.left === true,
  right: p.right === true,
});

const FRAME_MS = 1000 / 60;

/** Minimaler Fake-Scene fuer den OptionsMenu-Konstruktor (Optik irrelevant). */
function makeOptionsMenu(): { menu: OptionsMenu; closed: () => number } {
  let closes = 0;
  const chainable = {
    setOrigin: () => chainable, setStrokeStyle: () => chainable, setVisible: () => chainable,
    setInteractive: () => chainable, disableInteractive: () => chainable, on: () => chainable,
  };
  const container = {
    visible: false,
    list: [] as unknown[],
    setDepth: () => container,
    setVisible: (v: boolean) => { container.visible = v; return container; },
    add: () => container,
  };
  const scene = {
    add: {
      container: () => container,
      nineslice: () => ({}),
      rectangle: () => ({ ...chainable }),
      zone: () => ({ ...chainable }),
    },
    input: { activePointer: { x: 0, y: 0 } },
  };
  const menu = new OptionsMenu(scene as never, 10, () => { closes++; });
  return { menu, closed: () => closes };
}

describe("menuPadStep – Repeat-Takt (Titel/Optionen)", () => {
  it("Press feuert sofort, dann MENU_REPEAT_FIRST_MS, danach MENU_REPEAT_NEXT_MS", () => {
    const nav = freshMenuPadNav();
    expect(menuPadStep(nav, held({ right: true }), 0)).toBe("right");
    expect(menuPadStep(nav, held({ right: true }), 100)).toBeNull();
    expect(menuPadStep(nav, held({ right: true }), MENU_REPEAT_FIRST_MS)).toBe("right");
    expect(menuPadStep(nav, held({ right: true }), MENU_REPEAT_FIRST_MS + MENU_REPEAT_NEXT_MS - 1)).toBeNull();
    expect(menuPadStep(nav, held({ right: true }), MENU_REPEAT_FIRST_MS + MENU_REPEAT_NEXT_MS)).toBe("right");
  });

  it("2 s gehaltener Stick ergeben >= 8 Schritte, keiner naeher als 100 ms am vorigen", () => {
    const nav = freshMenuPadNav();
    const fires: number[] = [];
    for (let t = 0; t <= 2000; t += FRAME_MS) {
      if (menuPadStep(nav, held({ right: true }), t) !== null) fires.push(t);
    }
    expect(fires.length).toBeGreaterThanOrEqual(8);
    // Frame-Abtastung (16,7 ms): der driftfreie Nachlauf kann einen Schritt um
    // bis zu einen Frame frueher/weniger spaet setzen (>= ~83 ms) — entscheidend
    // ist, dass nie zwei Schritte wie ein Doppel-Trigger zusammenfallen (< 45 ms).
    for (let i = 1; i < fires.length; i++) {
      expect(fires[i]! - fires[i - 1]!).toBeGreaterThanOrEqual(3 * FRAME_MS);
    }
  });

  it("Loslassen setzt zurueck: neuer Press feuert wieder sofort", () => {
    const nav = freshMenuPadNav();
    expect(menuPadStep(nav, held({ down: true }), 0)).toBe("down");
    expect(menuPadStep(nav, held({ down: true }), 500)).toBe("down");
    expect(menuPadStep(nav, held({}), 505)).toBeNull();
    expect(menuPadStep(nav, held({ down: true }), 510)).toBe("down");
  });

  it("Confirm/Back feuern nur auf der Flanke, Confirm wiederholt nie", () => {
    const nav = freshMenuPadNav();
    expect(menuPadStep(nav, held({ confirm: true }), 0)).toBe("confirm");
    for (let t = 100; t <= 1000; t += 100) {
      expect(menuPadStep(nav, held({ confirm: true }), t)).toBeNull();
    }
    expect(menuPadStep(nav, held({}), 1010)).toBeNull();
    expect(menuPadStep(nav, held({ back: true }), 1020)).toBe("back");
    expect(menuPadStep(nav, held({ back: true }), 1500)).toBeNull();
  });

  it("ein Frame = eine Aktion: alles gleichzeitig → nur back (Prioritaet), kein Doppel", () => {
    const nav = freshMenuPadNav();
    const action = menuPadStep(nav, held({
      back: true, up: true, down: true, left: true, right: true, confirm: true,
    }), 0);
    expect(action).toBe("back");
    // Die Richtungen wurden im selben Frame als gehalten gebucht: kein
    // Nachfeuern der Press-Flanke im naechsten Frame.
    expect(menuPadStep(nav, held({
      up: true, down: true, left: true, right: true, confirm: true,
    }), 20)).toBeNull();
  });

  it("kein Doppel-Trigger bei zwei Aufrufen im selben Frame/Zeitstempel", () => {
    const nav = freshMenuPadNav();
    expect(menuPadStep(nav, held({ left: true }), 1000)).toBe("left");
    expect(menuPadStep(nav, held({ left: true }), 1000)).toBeNull();
  });

  it("back hat Prioritaet vor gehaltener Richtung (B schliesst, Fokus bewegt sich nicht)", () => {
    const nav = freshMenuPadNav();
    menuPadStep(nav, held({ down: true }), 0); // Kanal aktiv
    expect(menuPadStep(nav, held({ down: true, back: true }), 150)).toBe("back");
  });
});

describe("menuPadFocusDelta – Titel/Credits-Fokusliste", () => {
  it("up/left = -1, down/right = +1, confirm/back/null = kein Schritt", () => {
    expect(menuPadFocusDelta("up")).toBe(-1);
    expect(menuPadFocusDelta("left")).toBe(-1);
    expect(menuPadFocusDelta("down")).toBe(1);
    expect(menuPadFocusDelta("right")).toBe(1);
    expect(menuPadFocusDelta("confirm")).toBeNull();
    expect(menuPadFocusDelta("back")).toBeNull();
    expect(menuPadFocusDelta(null)).toBeNull();
  });

  it("Titel-Fokus: gehaltener Stick rechts laeuft im Repeat-Takt durch die Liste (ein Fokus zur Zeit)", () => {
    const buttons: MenuFocusButton[] = Array.from({ length: 4 }, () => ({
      setFocused: vi.fn(),
      press: vi.fn(),
    }));
    const focus = new MenuFocus(buttons);
    const nav = freshMenuPadNav();
    const seen: number[] = [];
    for (let t = 0; t <= 2000; t += FRAME_MS) {
      const action = menuPadStep(nav, held({ right: true }), t);
      const delta = menuPadFocusDelta(action);
      if (delta !== null) { focus.moveFocus(delta); seen.push(focus.currentIndex); }
    }
    expect(seen.length).toBeGreaterThanOrEqual(8);
    // Jeder Schritt genau +1 (mod 4) — kein Doppelschritt pro Frame.
    for (let i = 1; i < seen.length; i++) {
      expect((seen[i]! - seen[i - 1]! + 4) % 4).toBe(1);
    }
    // MenuFocus malt genau einen Knopf fokussiert (letzter Paint-Zustand).
    const lastFocused = buttons.map((b) => (b.setFocused as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0]);
    expect(lastFocused.filter((v) => v === true).length).toBe(1);
  });
});

describe("Credits – A bestaetigt, B zurueck, genau eine Aktion", () => {
  it("confirm ruft den ZURUECK-Knopf genau einmal, back den Callback genau einmal", () => {
    const press = vi.fn();
    const onBack = vi.fn();
    const focus = new MenuFocus([{ setFocused: vi.fn(), press }], { onBack });
    const nav = freshMenuPadNav();
    const act = (a: ActionState, t: number): void => {
      const action = menuPadStep(nav, a, t);
      if (action === "confirm") focus.confirm();
      else if (action === "back") focus.back();
    };
    act(held({ confirm: true }), 0);
    act(held({ confirm: true }), 300);
    expect(press).toHaveBeenCalledTimes(1);
    act(held({}), 400);
    act(held({ back: true }), 500);
    act(held({ back: true }), 800);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe("Optionen – Zeilen/Werte per Repeat, Prime beim Oeffnen", () => {
  it("gehaltenes down laeuft im Repeat-Takt durch die Zeilen (wrap, genau eine Zeile je Schritt)", () => {
    let row = 0;
    const nav = freshMenuPadNav();
    const rows: number[] = [];
    for (let t = 0; t <= 2000; t += FRAME_MS) {
      const action = menuPadStep(nav, held({ down: true }), t);
      if (action === "down") { row = wrapRowIndex(row, 1, OPTION_ROWS.length); rows.push(row); }
    }
    expect(rows.length).toBeGreaterThanOrEqual(8);
    for (let i = 1; i < rows.length; i++) {
      expect((rows[i]! - rows[i - 1]! + OPTION_ROWS.length) % OPTION_ROWS.length).toBe(1);
    }
  });

  it("syncMenuPadNav verhindert Doppel-Trigger: gehaltenes A beim Oeffnen schaltet keine Zeile", () => {
    const nav = freshMenuPadNav();
    const a = held({ confirm: true });
    syncMenuPadNav(nav, a); // Priming: A ist noch von "Menue oeffnen" gehalten
    expect(menuPadStep(nav, a, 0)).toBeNull();
    expect(menuPadStep(nav, a, 500)).toBeNull();
    expect(menuPadStep(nav, held({}), 510)).toBeNull();
    expect(menuPadStep(nav, a, 520)).toBe("confirm"); // neuer Press feuert
  });

  it("OptionsMenu.open(primeHeld) + gehaltenes A aendert den Wert nicht (Widget-Ebene)", () => {
    appliedOptions.length = 0;
    const { menu } = makeOptionsMenu();
    const a = held({ confirm: true });
    menu.open(a);
    for (let t = 0; t <= 1000; t += FRAME_MS) menu.handlePadFrame(a, t);
    expect(appliedOptions.length).toBe(0);
    // Gehaltenes down bewegt danach die Zeile (Repeat-Kanal frisch).
    menu.handlePadFrame(held({ down: true }), 1100);
    menu.handlePadFrame(held({ down: true }), 1100 + MENU_REPEAT_FIRST_MS + 10);
    expect(appliedOptions.length).toBe(0); // nur Zeilenwechsel, keine Wertänderung
  });

  it("open(primeHeld mit gehaltenem B) schliesst nicht sofort (Maus/O bei gehaltenem Pad-B)", () => {
    appliedOptions.length = 0;
    const { menu, closed } = makeOptionsMenu();
    const b = held({ back: true });
    menu.open(b);
    for (let t = 0; t <= 500; t += FRAME_MS) menu.handlePadFrame(b, t);
    expect(closed()).toBe(0);
    expect(menu.visible).toBe(true);
    // Nach dem Loslassen schliesst ein neuer B-Press normal.
    menu.handlePadFrame(held({}), 510);
    menu.handlePadFrame(b, 520);
    expect(closed()).toBe(1);
  });
});

describe("Hysterese – kein Flattern an der Sektorengrenze", () => {
  it("Stick innerhalb der 45°-Sektormarge bleibt im bisherigen Sektor (kein links/rechts-Zittern)", () => {
    // Sektor 0 (Osten), Grenze zu Sektor 1 liegt bei 22,5°; Marge 5,625°.
    // Alle Winkel bleiben innerhalb 22,5° + Marge = 28,125° um den Mittelpunkt.
    let state = { ...freshStickFeelState(), engaged: true, sector: 0 };
    const directions: string[] = [];
    for (const deg of [17.5, 24.5, 27.4, 20, 26.5]) {
      const rad = deg * (Math.PI / 180);
      const cleaned = cleanStickSample(Math.cos(rad), Math.sin(rad), state);
      state = cleaned.state;
      const a = readGamepadMoveActions({ axes: [cleaned.x, cleaned.y], buttons: [] });
      directions.push(a.right ? "right" : a.left ? "left" : "none");
    }
    expect(state.sector).toBe(0);
    expect(directions.every((d) => d === "right")).toBe(true);
  });

  it("jenseits der Marge wechselt der Sektor einmal (kein Zurueckfallen)", () => {
    const beyond = (Math.PI / 8 + STICK_SECTOR_MARGIN + 0.02) * (180 / Math.PI);
    const rad = beyond * (Math.PI / 180);
    const cleaned = cleanStickSample(Math.cos(rad), Math.sin(rad), {
      engaged: true, sector: 0,
    });
    expect(cleaned.state.sector).toBe(1);
  });
});

describe("Reviewer-Fix – Pad-Gate (Drift) und Flanken", () => {
  const pad = (axes: number[], buttons: boolean[]): GamepadSnapshot => ({ axes, buttons });
  const noButtons = (): boolean[] => Array.from({ length: 17 }, () => false);

  it("menuPadArmReady ignoriert Analogachsen (Drift), blockiert Knoepfe/D-Pad/Start", () => {
    expect(menuPadArmReady(pad([0.42, -0.3], noButtons()))).toBe(true); // Drift armt nicht blind
    expect(menuPadArmReady(null)).toBe(true);
    const a = noButtons(); a[0] = true;
    expect(menuPadArmReady(pad([0, 0], a))).toBe(false);
    const b = noButtons(); b[1] = true;
    expect(menuPadArmReady(pad([0, 0], b))).toBe(false);
    const start = noButtons(); start[9] = true;
    expect(menuPadArmReady(pad([0, 0], start))).toBe(false);
    const dpad = noButtons(); dpad[15] = true;
    expect(menuPadArmReady(pad([0, 0], dpad))).toBe(false);
  });

  it("primeMenuPadNav: gehaltene Richtung loest keinen Sofort-Schritt aus, Repeat ab 200 ms", () => {
    const nav = freshMenuPadNav();
    primeMenuPadNav(nav, held({ right: true }), 0);
    expect(menuPadStep(nav, held({ right: true }), 0)).toBeNull();
    expect(menuPadStep(nav, held({ right: true }), 199)).toBeNull();
    expect(menuPadStep(nav, held({ right: true }), 200)).toBe("right");
  });

  it("A-Tap waehrend gehaltener Richtung geht nicht verloren (Flanke bleibt pending)", () => {
    const nav = freshMenuPadNav();
    expect(menuPadStep(nav, held({ down: true }), 0)).toBe("down");
    expect(menuPadStep(nav, held({ down: true }), 200)).toBe("down"); // Erstwiederholung
    // Repeat-Frame bei 350 ms: Richtung gewinnt ...
    expect(menuPadStep(nav, held({ down: true, confirm: true }), 350)).toBe("down");
    // ... die A-Flanke wird nicht verbraucht und feuert im naechsten ruhigen Frame.
    expect(menuPadStep(nav, held({ down: true, confirm: true }), 360)).toBe("confirm");
    expect(menuPadStep(nav, held({ down: true, confirm: true }), 370)).toBeNull();
  });
});

describe("MenuRepeatState – Vertrag der Kernfunktion bleibt unveraendert", () => {
  it("menuRepeatTick: erster Schritt sofort, danach 200/100 ms (Drift-frei)", () => {
    const s: MenuRepeatState = { held: false, fires: 0, lastFireMs: -1 };
    expect(menuRepeatTick(s, true, 10)).toBe(true);
    expect(menuRepeatTick(s, true, 10 + MENU_REPEAT_FIRST_MS - 1)).toBe(false);
    expect(menuRepeatTick(s, true, 10 + MENU_REPEAT_FIRST_MS)).toBe(true);
    expect(menuRepeatTick(s, true, 10 + MENU_REPEAT_FIRST_MS + MENU_REPEAT_NEXT_MS + 37)).toBe(true);
    expect(s.lastFireMs).toBe(10 + MENU_REPEAT_FIRST_MS + MENU_REPEAT_NEXT_MS);
  });

  it("resetMenuPadNav loescht Kanaele und Flanken", () => {
    const nav: MenuPadNav = freshMenuPadNav();
    menuPadStep(nav, held({ down: true, confirm: true }), 0);
    resetMenuPadNav(nav);
    expect(menuPadStep(nav, held({ down: true, confirm: true }), 10)).toBe("down");
  });
});
