import Phaser from "phaser";
import { C, PAL } from "../palette";
import { PixelText } from "../gfx/font";
import { GAME_HEIGHT, GAME_WIDTH } from "../config";
import { applyOptions } from "../audio/AudioSystem";
import { getSettings } from "../audio/settings";
import {
  OPTION_ROWS, optionValueLabel, stepOption,
} from "../audio/options";
import type { ActionState } from "../input/InputState";
// M11-ui-pure-contract: reine Zeilen-Logik lebt framework-frei in options-core.ts.
import {
  arrowHitDelta,
  hoverRowAllowed,
  isOptionsBackRow,
  wrapRowIndex,
} from "./options-core";
import { fitTouchListZone, touchRowIndex } from "./touch-targets";
import { menuRepeatTick, type MenuRepeatState } from "./menu-core";

// Bestehende Importpfade (Szenen, Tests) bleiben gültig.
export { hoverRowAllowed };

interface RowView {
  label: PixelText;
  value: PixelText;
  outline: Phaser.GameObjects.Rectangle;
}

/**
 * Optionsmenü für Titel und Pause: 5 Werte + ZURÜCK, Tastatur und Maus/Touch.
 * Werte werden sofort persistiert (localStorage) und angewendet.
 */
export class OptionsMenu {
  readonly container: Phaser.GameObjects.Container;
  private readonly scene: Phaser.Scene;
  private readonly rows: RowView[] = [];
  private readonly onClose: () => void;
  private readonly interactives: Phaser.GameObjects.GameObject[] = [];
  private selected = 0;
  /** Zeigerposition beim Öffnen (Hover-Guard, hoverRowAllowed). */
  private openPointer: { x: number; y: number } | null = null;
  /**
   * M10-gamepad-menu-nav: Repeat-Kanäle für gehaltene Pad-Richtungen
   * (Erstwiederholung ~200 ms, Folgerepeat ~100 ms, siehe menu.ts).
   * Confirm ist bewusst KEIN Repeat-Kanal (Toggle-Zeilen sollen beim Halten
   * nicht durchschalten) — nur Rising-Edge.
   */
  private readonly padRepeat: Record<"up" | "down" | "left" | "right", MenuRepeatState> = {
    up: { held: false, fires: 0, lastFireMs: -1 },
    down: { held: false, fires: 0, lastFireMs: -1 },
    left: { held: false, fires: 0, lastFireMs: -1 },
    right: { held: false, fires: 0, lastFireMs: -1 },
  };
  private prevConfirmHeld = false;

  constructor(scene: Phaser.Scene, depth: number, onClose: () => void) {
    this.scene = scene;
    this.onClose = onClose;
    const W = GAME_WIDTH;
    const H = GAME_HEIGHT;
    const cx = W / 2;
    const oy = Math.round((H - 270) / 2);
    const rowW = Math.min(520, W - 40);
    const rowLeft = cx - rowW / 2;
    const labelX = rowLeft + 12;
    const valueX = rowLeft + rowW - 12;
    const arrowL = valueX - 100;
    const arrowR = rowLeft + rowW - 4;
    this.container = scene.add.container(0, 0).setDepth(depth).setVisible(false);
    // Klick-Blocker: verhindert, dass Mausklicks durch das Menü darunterliegende
    // Knöpfe (Titel/Pause) auslösen.
    const blocker = scene.add.zone(cx, H / 2, W, H).setInteractive();
    blocker.on("pointerdown", () => { /* schluckt Klicks */ });
    this.container.add(blocker);
    this.interactives.push(blocker);
    this.container.add(scene.add.rectangle(0, 0, W, H, PAL[C.ink], 0.92).setOrigin(0, 0));
    this.container.add(scene.add.nineslice(
      cx, 135 + oy, "ui_frame", undefined, Math.min(rowW + 24, W - 24), 234, 8, 8, 8, 8,
    ));
    this.container.add(new PixelText(scene, cx, 42 + oy, "OPTIONEN", C.lantern, "center").setScale(2));
    this.container.add(new PixelText(scene, cx, 62 + oy, "PFEILE ODER MAUS - ENTER/ESC", C.bone, "center"));

    // M10: Jede Zeile hatte eine eigene Trefferflaeche (20 px Pitch). 
    // M11-ui-menu-touch K2: 20 px sind unter der Mindest-Touchgroesse (44), und
    // sechs disjointe 44-px-Zonen sind bei Pitch 20 geometrisch unmoeglich.
    // Deshalb jetzt EINE verbundene Listen-Zone ueber alle Zeilen via
    // fitTouchListZone (520 x 120 >= 44x44, in der View gehalten, disjoint) —
    // identische Tap-Flaeche wie vorher, Tap/Hover wird per touchRowIndex der
    // naechstgelegenen Zeile zugeordnet. Bewusst KEIN Pitch-Relayout (wuerde
    // Panel-Layout + fremd-claimed Tests/Screenshots brechen, siehe Lane-Doku).
    const ROW_PITCH = 20;
    const listTop = 84 + oy;
    for (let i = 0; i < OPTION_ROWS.length; i++) {
      const y = listTop + i * ROW_PITCH;
      // Hintergrundfläche als sichtbarer Fokus-Streifen.
      const outline = scene.add.rectangle(cx, y + 3, rowW, 16, PAL[C.ink], 0)
        .setStrokeStyle(1, PAL[C.lantern]).setVisible(false);
      const label = new PixelText(scene, labelX, y, "", C.bone);
      const value = new PixelText(scene, valueX, y, "", C.candleWhite, "right");
      this.container.add([outline, label, value]);
      if (i < OPTION_ROWS.length - 1) {
        this.container.add(new PixelText(scene, arrowL, y, "<", C.lantern, "center"));
        this.container.add(new PixelText(scene, arrowR, y, ">", C.lantern, "center"));
      }
      this.rows.push({ label, value, outline });
    }
    const listZone = fitTouchListZone(cx, listTop, rowW, OPTION_ROWS.length, ROW_PITCH, W, H);
    const rowZone = scene.add.rectangle(
      listZone.x, listZone.y, listZone.w, listZone.h, PAL[C.nightMid], 0,
    ).setOrigin(0.5);
    this.container.add(rowZone);
    const rowFromPointer = (pointer: Phaser.Input.Pointer): number =>
      touchRowIndex(pointer.y, listTop, OPTION_ROWS.length, ROW_PITCH);
    const hoverToRow = (pointer: Phaser.Input.Pointer): void => {
      if (!hoverRowAllowed(pointer, this.openPointer)) return;
      this.selected = rowFromPointer(pointer);
      this.refresh();
    };
    rowZone.setInteractive({ useHandCursor: true });
    rowZone.on("pointerover", hoverToRow);
    rowZone.on("pointermove", hoverToRow);
    rowZone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      const i = rowFromPointer(pointer);
      this.selected = i;
      this.refresh();
      if (isOptionsBackRow(i, OPTION_ROWS.length)) { this.close(); return; }
      // Tap auf dem "<"-Glyph senkt, alles andere erhoeht/umschaltet.
      const delta = arrowHitDelta(pointer.x, arrowL);
      this.apply(i, delta);
    });
    this.interactives.push(rowZone);
    // m10-menu-contrast-fixes K3: Footer stand auf H-14 und schnitt mit 465 px^2
    // in die Title-Hint-Zeile "ESC = PAUSE - O = OPTIONEN" (H-18) — der Knopf-
    // freie Slot direkt UEBER dem Hint-Block (H-50) ist overlap-frei zu allen
    // Title-Texten beider Profile (Gap 5 px zur obersten Hint-Zeile). Farbe
    // mist -> bone (Kontrast-Ziel >= 10).
    // m11-ui-menu-kontrast-rest #30301: eigener Scan (640x360, 1280x720,
    // 780x360@3) misst 11,09:1 und 0 px^2 Overlap zur Title-Hint-Zeile.
    this.container.add(new PixelText(
      scene, cx, H - 50, "OPTIONEN GELTEN SOFORT UND BLEIBEN GESPEICHERT",
      C.bone, "center",
    ));
    this.refresh();
    this.setInputEnabled(false);
  }

  private setInputEnabled(value: boolean): void {
    for (const obj of this.interactives) {
      if (value) (obj as Phaser.GameObjects.GameObject & { setInteractive: () => void }).setInteractive();
      else (obj as Phaser.GameObjects.GameObject & { disableInteractive: () => void }).disableInteractive();
    }
  }

  get visible(): boolean {
    return this.container.visible;
  }

  open(): void {
    this.selected = 0;
    this.refresh();
    this.setInputEnabled(true);
    this.container.setVisible(true);
    this.resetPadRepeat();
    // M10-options-focus: Zeigerposition beim Öffnen merken — stillstehender
    // Zeiger darf beim Erscheinen des Overlays keine Zeile anwählen.
    const p = this.scene.input.activePointer;
    this.openPointer = { x: p.x, y: p.y };
  }

  close(): void {
    this.container.setVisible(false);
    this.setInputEnabled(false);
    this.openPointer = null;
    this.resetPadRepeat();
    this.onClose();
  }

  /** Tastatur; gibt true zurück, wenn das Menü die Taste verarbeitet hat. */
  handleKey(ev: KeyboardEvent): boolean {
    if (!this.visible || ev.repeat) return false;
    const key = ev.key.toLowerCase();
    if (key === "o" || ev.key === "Escape") { this.close(); return true; }
    if (ev.key === "ArrowUp" || key === "w") {
      this.selected = (this.selected + OPTION_ROWS.length - 1) % OPTION_ROWS.length;
      this.refresh();
      return true;
    }
    if (ev.key === "ArrowDown" || key === "s") {
      this.selected = (this.selected + 1) % OPTION_ROWS.length;
      this.refresh();
      return true;
    }
    if (ev.key === "ArrowLeft" || key === "a") { this.apply(this.selected, -1); return true; }
    if (ev.key === "ArrowRight" || key === "d") { this.apply(this.selected, 1); return true; }
    if (ev.key === "Enter" || ev.key === " ") {
      if (this.selected === OPTION_ROWS.length - 1) this.close();
      else this.apply(this.selected, 1);
      return true;
    }
    return true;
  }

  /** M8-input: Gamepad-Navigation (A/B/D-Pad/Stick); true wenn verarbeitet.
   *  Edge-Aktionen (InputState) — delegiert an handlePadFrame. */
  handlePad(actions: ActionState): boolean {
    return this.handlePadFrame(actions, performance.now());
  }

  /** Repeat-Zustände zurücksetzen (nach Schließen/Öffnen, kein Nachbrennen). */
  private resetPadRepeat(): void {
    for (const key of Object.keys(this.padRepeat) as Array<keyof typeof this.padRepeat>) {
      this.padRepeat[key] = { held: false, fires: 0, lastFireMs: -1 };
    }
    this.prevConfirmHeld = false;
  }

  /**
   * M10-gamepad-menu-nav: Pad-Frame mit GEHALTENEN Richtungen + Zeitstempel.
   * Repeat-Debounce über menuRepeatTick (200/100 ms), Confirm/Back nur als
   * Rising-Edge. Priorität back > up > down > left > right > confirm und
   * Return nach der ersten Aktion → ein Pad-Frame löst maximal EINE Aktion
   * aus (kein Doppel-Event). true, wenn das Menü sichtbar ist.
   */
  handlePadFrame(a: ActionState, nowMs: number): boolean {
    if (!this.visible) return false;
    const fire = (dir: keyof typeof this.padRepeat): boolean =>
      menuRepeatTick(this.padRepeat[dir], a[dir] === true, nowMs);
    if (a.back === true) { this.close(); return true; }
    if (fire("up")) { this.moveRow(-1); return true; }
    if (fire("down")) { this.moveRow(1); return true; }
    if (fire("left")) { this.apply(this.selected, -1); return true; }
    if (fire("right")) { this.apply(this.selected, 1); return true; }
    const confirmEdge = a.confirm === true && !this.prevConfirmHeld;
    this.prevConfirmHeld = a.confirm === true;
    if (confirmEdge) {
      if (this.selected === OPTION_ROWS.length - 1) this.close();
      else this.apply(this.selected, 1);
    }
    return true;
  }

  private moveRow(delta: number): void {
    this.selected = wrapRowIndex(this.selected, delta, OPTION_ROWS.length);
    this.refresh();
  }

  private apply(row: number, delta: number): void {
    if (isOptionsBackRow(row, OPTION_ROWS.length)) {
      this.close();
      return;
    }
    applyOptions(stepOption(getSettings(), row, delta));
    this.refresh();
  }

  private refresh(): void {
    const opts = getSettings();
    this.rows.forEach((row, i) => {
      const selected = i === this.selected;
      row.label.setText(`${selected ? "> " : "  "}${OPTION_ROWS[i]}`)
        .setColorIndex(selected ? C.lantern : C.bone);
      row.value.setText(i === OPTION_ROWS.length - 1 ? "" : optionValueLabel(opts, i))
        .setColorIndex(selected ? C.candleWhite : C.bone);
      row.outline.setVisible(selected);
    });
  }
}
