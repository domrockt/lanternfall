import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// Lane m11-ui-pause-hauptmenue-repeat K2/K3: Vertrag fuer den Repeat-Takt im
// PAUSEN-HAUPTMENUE (FORTSETZEN/OPTIONEN/AUFGABE, src/scenes/UI.ts handlePad).
//
// Befund (docs/lanes/m11-ui-pause-padrepeat.md, "Offene Punkte / Grenzen" und
// K0-Beleg dieser Lane): der Pausen-Zweig tickte seine Repeat-Kanaele mit der
// PRESS-FLANKE (a[dir] aus InputState.update) und syncte beim Overlay-Close
// nicht. Ist-Stand vorher (Probe `--tag vorher`): 1 Fokus-Wechsel in 1,2 s
// gehaltenem Stick, 0 Wechsel nach Options-Close mit gehaltenem Stick.
//
// Soll (dieser Vertrag, Kern-API wie Titel/Options-Overlay):
//  (a) gehaltener Stick wiederholt im Takt (Press sofort, dann 200/100 ms),
//  (b) Loslassen setzt zurueck, ein neuer Press feuert sofort,
//  (c) ein Loslass-Zyklus = genau 1 Aktion pro Flanke, kein Doppel,
//  (d) Rueckkehr aus dem Options-Overlay mit gehaltenem Stick: kein
//      Sofort-Schritt (Flanke konsumiert) UND kein Stillstand (Repeat laeuft).
// Die UI-Verdrahtung wird zusaetzlich per Quelltext-Pin geprueft.
import { readGamepadMoveActions } from "../src/input/InputState";
import type { ActionState } from "../src/input/InputState";
import {
  MENU_REPEAT_FIRST_MS,
  MENU_REPEAT_NEXT_MS,
  freshMenuPadNav,
  menuPadStep,
  primeMenuPadNav,
  syncMenuPadNav,
} from "../src/ui/menu-core";

const FRAME_MS = 1000 / 60;
const UI_SRC = readFileSync(new URL("../src/scenes/UI.ts", import.meta.url), "utf8");

/** Gehaltene Aktionen als ActionState (Pad-Treiber-Form). */
function held(parts: Partial<ActionState> = {}): ActionState {
  return {
    pause: false, confirm: false, back: false,
    up: false, down: false, left: false, right: false,
    ...parts,
  };
}

/** Ein Fokus-Durchlauf ueber [0, durationMs] mit fester Frame-Rate. */
function runHold(
  nav: ReturnType<typeof freshMenuPadNav>,
  a: ActionState,
  durationMs: number,
  startMs = 0,
): { action: string; t: number }[] {
  const out: { action: string; t: number }[] = [];
  for (let t = startMs; t <= startMs + durationMs; t += FRAME_MS) {
    const action = menuPadStep(nav, a, t);
    if (action !== null) out.push({ action, t });
  }
  return out;
}

describe("Pausen-Hauptmenue – gehaltener Stick (K1a)", () => {
  it("wiederholt im Takt 200/100 ms: >= 8 Schritte in 1,2 s, erster sofort", () => {
    const nav = freshMenuPadNav();
    const steps = runHold(nav, held({ down: true }), 1200);
    expect(steps.length).toBeGreaterThanOrEqual(8);
    expect(steps.every((s) => s.action === "down")).toBe(true);
    // Press-Flanke feuert sofort (erster Frame).
    expect(steps[0]!.t).toBe(0);
    // Erstwiederholung nach MENU_REPEAT_FIRST_MS (Frame-Quantisierung: erster
    // Frame >= Schwelle), danach im 100-ms-Takt; nie zwei Schritte in Folge-
    // Frames (kein Doppel-Trigger).
    const frames = (ms: number) => Math.ceil(ms / FRAME_MS) * FRAME_MS;
    const gaps = steps.slice(1).map((s, i) => s.t - steps[i]!.t);
    expect(gaps[0]).toBeGreaterThanOrEqual(frames(MENU_REPEAT_FIRST_MS) - FRAME_MS);
    for (const gap of gaps.slice(1)) expect(gap).toBeGreaterThanOrEqual(2 * FRAME_MS);
  });

  it("1 Frame = hoechstens eine Aktion, auch wenn mehrere Achsen gehalten werden", () => {
    const nav = freshMenuPadNav();
    const a = held({ down: true, right: true });
    for (let t = 0; t <= 600; t += FRAME_MS) {
      const action = menuPadStep(nav, a, t);
      // Rueckgabe ist EIN Wert oder null — kein Frame liefert zwei Aktionen.
      expect(action === null || typeof action === "string").toBe(true);
      if (action !== null) expect(["up", "down", "left", "right", "confirm", "back"]).toContain(action);
    }
  });

  it("Pad-D-Pad (Button) laeuft ueber denselben Held-Pfad wie der Stick", () => {
    // readGamepadMoveActions bildet D-Pad 12-15 auf up/down/left/right ab.
    const snap = { axes: [0, 0], buttons: Array.from({ length: 17 }, (_, i) => i === 13) };
    const padHeld = readGamepadMoveActions(snap);
    expect(padHeld.down).toBe(true);
    const nav = freshMenuPadNav();
    const steps = runHold(nav, padHeld, 1200);
    expect(steps.length).toBeGreaterThanOrEqual(8);
  });
});

describe("Pausen-Hauptmenue – Loslassen (K1b/K2c)", () => {
  it("Loslassen setzt zurueck, ein neuer Press feuert sofort wieder", () => {
    const nav = freshMenuPadNav();
    const first = runHold(nav, held({ down: true }), 120);
    expect(first.length).toBe(1); // nur die Press-Flanke, Erstwiederholung erst nach 200 ms
    // Loslassen: ein Frame ohne Richtung.
    expect(menuPadStep(nav, held(), 130)).toBeNull();
    // Naechster Frame nach dem Loslassen: kein Nachlauf.
    expect(menuPadStep(nav, held(), 150)).toBeNull();
    // Neuer Press feuert sofort (Press-Flanke), nicht erst nach 200 ms.
    const again = menuPadStep(nav, held({ down: true }), 200);
    expect(again).toBe("down");
  });

  it("genau 1 Aktion pro Loslass-Zyklus: 60-ms-Tap = 1 Schritt, danach Ruhe", () => {
    const nav = freshMenuPadNav();
    const tap = runHold(nav, held({ down: true }), 60);
    expect(tap.map((s) => s.action)).toEqual(["down"]);
    // Nach dem Loslassen 500 ms ohne Eingabe: keine weiteren Schritte.
    const idle = runHold(nav, held(), 500, 70);
    expect(idle).toEqual([]);
    // Zweiter Zyklus: wieder genau 1.
    const secondTap = runHold(nav, held({ down: true }), 60, 600);
    expect(secondTap.map((s) => s.action)).toEqual(["down"]);
  });

  it("gehalten ueber 1,2 s: genau eine Aktion pro Takt, keine Doppel-Frames", () => {
    const nav = freshMenuPadNav();
    const steps = runHold(nav, held({ down: true }), 1200);
    // Keine zwei Schritte im selben Frame (t eindeutig).
    const times = steps.map((s) => s.t);
    expect(new Set(times).size).toBe(times.length);
    // Nach Loslassen ist der Zyklus beendet.
    expect(menuPadStep(nav, held(), 1300)).toBeNull();
    expect(runHold(nav, held(), 400, 1310)).toEqual([]);
  });
});

describe("Pausen-Hauptmenue – Rueckkehr aus dem Options-Overlay (K2d)", () => {
  it("gehaltener Stick: kein Sofort-Schritt, aber Repeat laeuft (kein Stillstand)", () => {
    const nav = freshMenuPadNav();
    const a = held({ down: true });
    // Overlay offen (500 ms): Frame wird konsumiert, die UI synct die Navigation
    // jeden Frame und ruft menuPadStep NICHT (Overlay-Zweig kehrt vorher zurueck).
    for (let t = 0; t <= 500; t += FRAME_MS) syncMenuPadNav(nav, a);
    // Overlay schliesst bei tClose=520 ms mit weiterhin gehaltenem Stick:
    // UI primet (primeMenuPadNav) -> Flanke ist verbraucht.
    const tClose = 520;
    primeMenuPadNav(nav, a, tClose);
    const after = runHold(nav, a, 1200, tClose);
    // Genau EIN Sofort-Schritt-Verbot: bei tClose selbst passiert nichts.
    expect(after[0]!.t).toBeGreaterThanOrEqual(tClose + MENU_REPEAT_FIRST_MS);
    // Und es bleibt nicht still: Repeat laeuft im Takt weiter.
    expect(after.length).toBeGreaterThanOrEqual(8);
    expect(after.every((s) => s.action === "down")).toBe(true);
  });

  it("ohne Prime wuerde der gehaltene Stick sofort feuern (Regression-Schutz)", () => {
    const nav = freshMenuPadNav();
    const a = held({ down: true });
    // Nur Sync, kein Prime (alter Zustand): der naechste Frame feuert sofort —
    // genau dieser Doppel-Schritt ist der Fehler, den das Prime verhindert.
    syncMenuPadNav(nav, a);
    expect(menuPadStep(nav, a, 0)).toBe("down");
  });

  it("Overlay-Rueckkehr + Loslassen: danach genau 1 Aktion pro neuem Press", () => {
    const nav = freshMenuPadNav();
    const a = held({ down: true });
    syncMenuPadNav(nav, a);
    primeMenuPadNav(nav, a, 0);
    const steps = runHold(nav, a, 420, 0); // 200/300/400 (Takt laeuft)
    expect(steps.length).toBeGreaterThanOrEqual(2);
    // Loslassen direkt nach dem Overlay, dann neuer Tap = genau 1.
    expect(menuPadStep(nav, held(), 450)).toBeNull();
    expect(runHold(nav, held({ down: true }), 60, 500).length).toBe(1);
  });
});

describe("Pausen-Hauptmenue – UI-Verdrahtung (Quelltext-Pins)", () => {
  it("Pausen-Zweig tickt die Kern-Navigation mit GEHALTENEN Aktionen", () => {
    // Merge m11-ui-pause-padrepeat (K2-Followup) + dieser Lane: gleicher
    // Quelltext traegt beides — Held wird nur in Pause-/Overlay-Frames
    // abgeleitet (Gameplay spart die Allokation) und ausserhalb aus
    // `lastPadHeld` aufgeloest; die Nav-Kanaele ticken weiter mit `held`.
    expect(UI_SRC).toContain("heldNow = s.paused || overlayOpen ? readGamepadMoveActions(snap) : null");
    expect(UI_SRC).toContain("const held: ActionState = heldNow ?? this.lastPadHeld;");
    expect(UI_SRC).toContain("menuPadStep(this.pauseNav, held, now)");
    expect(UI_SRC).not.toContain("menuRepeatTick(this.pausePadRepeat");
    expect(UI_SRC).not.toContain("pausePadRepeat");
  });

  it("Overlay-Pfad synct und primet die Pausen-Navigation", () => {
    expect(UI_SRC).toContain("syncMenuPadNav(this.pauseNav, held)");
    expect(UI_SRC).toContain("primeMenuPadNav(this.pauseNav, held, now)");
    // Kein Sofort-Schritt: prime steht hinter dem Options-Fruehreturn (Overlay
    // konsumiert) und vor dem Pausen-Zweig.
    const syncIdx = UI_SRC.indexOf("syncMenuPadNav(this.pauseNav, held)");
    const primeIdx = UI_SRC.indexOf("primeMenuPadNav(this.pauseNav, held, now)");
    const stepIdx = UI_SRC.indexOf("menuPadStep(this.pauseNav, held, now)");
    expect(syncIdx).toBeGreaterThan(-1);
    expect(primeIdx).toBeGreaterThan(syncIdx);
    expect(stepIdx).toBeGreaterThan(primeIdx);
  });

  it("Nav wird jeden Frame getickt (Loslassen setzt Kanaele zurueck, kein Catch-up)", () => {
    const tickIdx = UI_SRC.indexOf("menuPadStep(this.pauseNav, held, now)");
    const anyIdx = UI_SRC.indexOf("const any = a.up");
    expect(tickIdx).toBeGreaterThan(-1);
    expect(anyIdx).toBeGreaterThan(-1);
    // Der Tick muss VOR dem "keine Aktion"-Fruehreturn stehen, sonst bleiben die
    // Repeat-Kanaele nach dem Loslassen "held" und holen beim naechsten Press
    // mehrere Schritte nach (Probe nachher: 4 statt 1).
    expect(tickIdx).toBeLessThan(anyIdx);
  });

  it("kein neuer Magic-Number-Takt: Repeat-Konstanten kommen aus dem Kern", () => {
    // UI.ts darf den Takt nicht selbst setzen (keine own-Delay-Werte).
    expect(UI_SRC).not.toMatch(/MENU_REPEAT_FIRST_MS\s*=\s*\d+/);
    expect(UI_SRC).not.toMatch(/MENU_REPEAT_NEXT_MS\s*=\s*\d+/);
    // Hide-Zeit "Loslassen setzt zurueck": Pause-Wechsel resettet die Nav.
    expect(UI_SRC).toContain("resetMenuPadNav(this.pauseNav);");
  });

  it("Options-Overlay-Verhalten unveraendert: handlePadFrame vor dem Fruehreturn", () => {
    expect(UI_SRC).toContain("this.options.handlePadFrame(held, now)");
    expect(UI_SRC).not.toContain("this.options.handlePad(a)");
    const callIdx = UI_SRC.indexOf("this.options.handlePadFrame(held, now)");
    const earlyReturnIdx = UI_SRC.indexOf("const any = a.up");
    expect(callIdx).toBeGreaterThan(-1);
    expect(earlyReturnIdx).toBeGreaterThan(-1);
    expect(callIdx).toBeLessThan(earlyReturnIdx);
    const branch = UI_SRC.slice(callIdx, UI_SRC.indexOf("return;", callIdx));
    expect(branch).not.toMatch(/resumeRun|togglePause|giveUp|run\.pause/);
  });
});
