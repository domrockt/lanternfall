import { describe, expect, it, vi } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// Lane m11-ui-pause-padrepeat K3: Vertrag fuer den Repeat-Takt im
// PAUSEN-Optionsmenue (src/scenes/UI.ts handlePad).
//
// Befund (requests.md 13:35Z): UI.ts reichte im Options-Pfad nur die
// FLANKEN-Actions (this.pad.update(...).actions) an OptionsMenu.handlePad.
// menuPadStep braucht GEHALTENE Aktionen (readGamepadMoveActions), sonst gibt
// es genau einen Zeilenwechsel pro Stick-Press und keinen Repeat.
// Probe-Vorher (K1): 1 Wechsel in 1,2 s gehaltenem Stick; Titel 11.
//
// Pins:
//  (a) gehaltener Stick -> > 1 Wechsel (Repeat laeuft, ~200/100 ms),
//  (b) eine Flanke / kurzer Tap -> genau 1 Wechsel (kein Doppel-Sprung),
//  (c) Pause-Gate unveraendert: der Options-Pfad resumt nicht und nutzt den
//      Held-Zustand; Oeffnen mit gehaltenem A aendert keinen Wert (Prime),
//      bestehende pause-Tests (pause-freeze, pad-start-pause) bleiben gruen.
// Phaser/Audio werden neutral gemockt (Muster tests/m11-ui-gamepad-menues.test.ts).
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

import { readGamepadMoveActions, type ActionState, type GamepadSnapshot } from "../src/input/InputState";
import { OptionsMenu } from "../src/ui/options-menu";

const FRAME_MS = 1000 / 60;
const UI_SRC = readFileSync(new URL("../src/scenes/UI.ts", import.meta.url), "utf8");

/** Minimaler Fake-Scene fuer den OptionsMenu-Konstruktor (Optik irrelevant). */
function makeOptionsMenu(): { menu: OptionsMenu; row: () => number } {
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
  const menu = new OptionsMenu(scene as never, 10, () => {});
  const row = (): number => (menu as unknown as { selected: number }).selected;
  return { menu, row };
}

const noButtons = (): boolean[] => Array.from({ length: 17 }, () => false);
const stick = (x: number, y: number): GamepadSnapshot => ({ axes: [x, y], buttons: noButtons() });
const padWith = (pressed: number): GamepadSnapshot => {
  const buttons = noButtons();
  buttons[pressed] = true;
  return { axes: [0, 0], buttons };
};
const actions = (p: Partial<ActionState> = {}): ActionState => ({
  pause: false,
  confirm: p.confirm === true,
  back: p.back === true,
  up: p.up === true,
  down: p.down === true,
  left: p.left === true,
  right: p.right === true,
});

describe("Pausen-Optionsmenue – Repeat-Takt aus gehaltenem Pad (K3a)", () => {
  it("gehaltener Stick (1,2 s) erzeugt mehr als einen Fokus-Wechsel (Repeat ~200/100 ms)", () => {
    const { menu, row } = makeOptionsMenu();
    menu.open();
    const frames: number[] = [];
    const times: number[] = [];
    let prev = row();
    for (let i = 0; i * FRAME_MS <= 1200; i++) {
      menu.handlePadFrame(readGamepadMoveActions(stick(0, 1)), i * FRAME_MS);
      const r = row();
      if (r !== prev) { frames.push(i); times.push(i * FRAME_MS); prev = r; }
    }
    // (Probe-Vorher: genau 1 — der Fix muss den Repeat sichtbar machen.)
    expect(frames.length).toBeGreaterThan(1);
    expect(frames.length).toBeGreaterThanOrEqual(8);
    expect(frames[0]).toBe(0); // Press feuert sofort
    // Nach der ersten Wiederholung bei 200 ms danach ~100 ms — kein Doppel (<45 ms).
    for (let i = 1; i < times.length; i++) {
      expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(3 * FRAME_MS);
    }
  });

  it("2 s gehaltener Stick laeuft weiter (kein Einschlafen nach der ersten Wiederholung)", () => {
    const { menu, row } = makeOptionsMenu();
    menu.open();
    let prev = row();
    let steps = 0;
    for (let i = 0; i * FRAME_MS <= 2000; i++) {
      menu.handlePadFrame(readGamepadMoveActions(stick(0, 1)), i * FRAME_MS);
      const r = row();
      if (r !== prev) { steps += 1; prev = r; }
    }
    expect(steps).toBeGreaterThanOrEqual(12);
  });
});

describe("Pausen-Optionsmenue – Flanke bleibt ein Schritt (K3b)", () => {
  it("Flanken-Action (ein Frame true, danach losgelassen) = genau 1 Zeilenwechsel", () => {
    const { menu, row } = makeOptionsMenu();
    menu.open();
    let prev = row();
    const steps: number[] = [];
    menu.handlePadFrame(actions({ down: true }), 0);
    if (row() !== prev) { steps.push(0); prev = row(); }
    for (let i = 1; i * FRAME_MS <= 800; i++) {
      menu.handlePadFrame(actions({}), i * FRAME_MS);
      const r = row();
      if (r !== prev) { steps.push(i); prev = r; }
    }
    expect(steps.length).toBe(1);
  });

  it("kurzer Tap (60 ms gehalten) = genau 1 Zeilenwechsel (kein Doppel-Sprung)", () => {
    const { menu, row } = makeOptionsMenu();
    menu.open();
    let prev = row();
    let steps = 0;
    for (let i = 0; i * FRAME_MS <= 400; i++) {
      const t = i * FRAME_MS;
      const a = t < 60 ? readGamepadMoveActions(stick(0, 1)) : readGamepadMoveActions(null);
      menu.handlePadFrame(a, t);
      const r = row();
      if (r !== prev) { steps += 1; prev = r; }
    }
    expect(steps).toBe(1);
  });
});

describe("Pausen-Optionsmenue – Pause-Gate unveraendert (K3c)", () => {
  it("UI.ts-Optionspfad nutzt Held-Actions, liegt vor dem Fruehreturn und resumt nicht", () => {
    expect(UI_SRC).toContain("readGamepadMoveActions(snap)");
    expect(UI_SRC).toContain("this.options.handlePadFrame(held ?? this.lastPadHeld, now)");
    expect(UI_SRC).not.toContain("this.options.handlePad(a)");
    const callIdx = UI_SRC.indexOf("this.options.handlePadFrame(held ?? this.lastPadHeld, now)");
    const earlyReturnIdx = UI_SRC.indexOf("const any = a.up");
    expect(callIdx).toBeGreaterThan(-1);
    expect(earlyReturnIdx).toBeGreaterThan(-1);
    // Gehaltener Stick muss VOR dem „keine Aktion“-Fruehreturn getickt werden.
    expect(callIdx).toBeLessThan(earlyReturnIdx);
    const branch = UI_SRC.slice(callIdx, UI_SRC.indexOf("return;", callIdx));
    expect(branch).not.toMatch(/resumeRun|togglePause|giveUp|run\.pause/);
  });

  it("Options-Oeffnen primet den Held-Zustand (kein Wert-Wechsel durch gehaltenes A)", () => {
    expect(UI_SRC.match(/this\.options\.open\(this\.lastPadHeld\)/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
    expect(UI_SRC).not.toContain("this.options.open()");
    appliedOptions.length = 0;
    const { menu } = makeOptionsMenu();
    const heldConfirm = readGamepadMoveActions(padWith(0));
    menu.open(heldConfirm);
    for (let i = 0; i * FRAME_MS <= 600; i++) {
      menu.handlePadFrame(heldConfirm, i * FRAME_MS);
    }
    expect(appliedOptions.length).toBe(0);
  });
});
