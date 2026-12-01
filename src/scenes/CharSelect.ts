import Phaser from "phaser";
import { C, PAL } from "../palette";
import { PixelText } from "../gfx/font";
import { GAME_HEIGHT, GAME_WIDTH } from "../config";
import { CHARACTER_LIST } from "../data/characters";
import { WEAPONS } from "../data/weapons";
import type { CharacterDef } from "../data/types";
import { iconTextureKey } from "../gfx/icons";
import { readMeta, metaLine } from "../logic/meta";
import { createMenuButton, MenuFocus, type MenuButton } from "../ui/menu";
import { InputState, allActionsReleased } from "../input/InputState";
import { readSceneGamepad } from "../input/Gamepad";
import { ensureMoorNightBackdrop } from "./Title";

interface CharSelectData { seed?: number; debug?: boolean }

// ---------------------------------------------------------------------------
// m10-gamepad-nav-scenes-r2 K3: Pad-Navigation als reine Funktion (unit-testbar).
// Zwei Fokus-Reihen: 0 = Charakter-Panels (Fokus-Rahmen = derselbe Lantern-Strok
// wie Hover), 1 = Knopfleiste (ZURÜCK/START via Kern-MenuFocus).
// Ein Pad-Frame = genau EINE Aktion (Priorität back > up > down > left > right
// > confirm, InputState liefert ohnehin nur Rising-Edges).
// M10-gamepad-charselect-start (B1, Lane m10-sightprep-smoke): Startfokus ist
// Reihe 0 (Charakter-Panel). Confirm in Reihe 0 wählt den fokussierten
// Charakter und startet den Run — d-right/d-left wechselt IMMER den
// Charakter und kann nie in die Knopfreihe wappen. "back" bleibt erreichbar:
// B-Knopf (back) in beiden Reihen, oder down in die Knopfreihe + A auf ZURÜCK.
// ---------------------------------------------------------------------------

export interface CharSelectNavState {
  row: 0 | 1;
  charIndex: number;
  buttonIndex: number;
}

export type CharSelectAction = "start" | "back" | null;

export function charSelectPadNav(
  s: CharSelectNavState,
  a: { up: boolean; down: boolean; left: boolean; right: boolean; confirm: boolean; back: boolean },
  counts: { chars: number; buttons: number },
): { row: 0 | 1; charIndex: number; buttonIndex: number; action: CharSelectAction } {
  const st = { row: s.row, charIndex: s.charIndex, buttonIndex: s.buttonIndex, action: null as CharSelectAction };
  const wrap = (i: number, d: number, n: number): number => ((i + d) % n + n) % n;
  if (a.back) { st.action = "back"; return st; }
  if (a.up) { if (st.row === 1) st.row = 0; return st; }
  if (a.down) { if (st.row === 0) st.row = 1; return st; }
  if (a.left) {
    if (st.row === 0) st.charIndex = wrap(st.charIndex, -1, counts.chars);
    else st.buttonIndex = wrap(st.buttonIndex, -1, counts.buttons);
    return st;
  }
  if (a.right) {
    if (st.row === 0) st.charIndex = wrap(st.charIndex, 1, counts.chars);
    else st.buttonIndex = wrap(st.buttonIndex, 1, counts.buttons);
    return st;
  }
  if (a.confirm) {
    // B1: Confirm in Reihe 0 = Charakter bestätigen und Run starten
    // (d-right wählt vor, A startet — siehe Harness scripts/verify-input.mjs).
    if (st.row === 0) st.action = "start";
    else st.action = st.buttonIndex === 0 ? "back" : "start";
    return st;
  }
  return st;
}

export class CharSelect extends Phaser.Scene {
  private seed = 1;
  private debug = false;
  private index = 0;
  private panels: Phaser.GameObjects.Rectangle[] = [];
  private started = false;
  private pad = new InputState();
  /** m10-gamepad-nav-scenes-r2 K3 + B1: Fokus-Reihe (0 Panels, 1 Knöpfe).
   * Startfokus Reihe 0 (Charakter-Panel) — Pad-Start aus CharSelect darf nie
   * in der Knopfreihe beginnen (B1: d-right wrappte auf ZURÜCK). */
  private padRow: 0 | 1 = 0;
  private buttonFocus!: MenuFocus;
  private footerButtons: MenuButton[] = [];
  /** Erst nach einem Loslassen aller Pad-Aktionen wieder Eingaben annehmen. */
  private padArmed = false;
  private viewW = 0;
  private viewH = 0;

  constructor() { super("charselect"); }

  init(data: CharSelectData): void {
    this.seed = data.seed ?? 1;
    this.debug = data.debug ?? false;
  }

  create(): void {
    this.index = 0;
    this.started = false;
    this.pad.reset();
    this.padArmed = false;
    this.padRow = 0;
    this.panels = [];
    const W = GAME_WIDTH;
    const H = GAME_HEIGHT;
    const cx = W / 2;
    const oy = Math.round((H - 270) / 2);
    this.viewW = W;
    this.viewH = H;
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onScaleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,
      () => this.scale.off(Phaser.Scale.Events.RESIZE, this.onScaleResize, this));

    this.cameras.main.setBackgroundColor(PAL[C.nightDeep]);
    // m11-scenes-titel-charselect-v2 K3: derselbe v2-Moor-Nacht-Grund wie im
    // Title (Bildsprache ZIELBILD) ersetzt die flache Vignette (m10-menubg-
    // crisp). Portraets/Logik/Flows unveraendert — nur Darstellung.
    const moorKey = `moor_night_bg_${W}x${H}`;
    const moor = ensureMoorNightBackdrop(this, W, H);
    this.add.image(0, 0, moorKey).setOrigin(0, 0).setDepth(0);
    // Atemender warmer Glow unter dem Panel-Band (Laternen-Pool-Anker wie im
    // Title — gleiche Lichtquelle-Welt), kuehler Mond-Glow oben links.
    const poolGlow = this.add.image(moor.poolX, moor.poolY, "light_radius")
      .setBlendMode(Phaser.BlendModes.ADD).setTint(PAL[C.lantern])
      .setScale((moor.poolR * 0.9) / 64).setAlpha(0.12).setDepth(1);
    this.tweens.add({ targets: poolGlow, alpha: 0.08, duration: 2600, yoyo: true, repeat: -1 });
    this.add.image(moor.moonX, moor.moonY, "light_radius")
      .setBlendMode(Phaser.BlendModes.ADD).setTint(PAL[C.mist])
      .setScale((moor.moonR * 3) / 64).setAlpha(0.2).setDepth(1);
    // Kontrast-Lasur hinter dem Panel-Band (ink, halbtransparent) — Panels
    // bleiben kontrastfest ueber dem strukturierten Grund.
    this.add.rectangle(cx, 140 + oy, W, 220, PAL[C.ink], 0.42).setDepth(1);
    new PixelText(this, cx, 16, "WÄHLE DEINEN CHARAKTER", C.lantern, "center").setScale(2).setDepth(4);
    // m11-ui-menu-kontrast-rest #30302: Scan misst SEED-Zeile 10,85:1, START
    // 9,13:1, Bonuszeilen (paleMist) 6,04:1 (vorher fog 2,77/2,48, mist 3,78).
    new PixelText(this, cx, 32, `SEED ${this.seed} · PFEILE/MAUS = WAHL`, C.bone, "center").setDepth(4);

    CHARACTER_LIST.forEach((char, i) => {
      const x = cx + (i - 0.5) * 224;
      const panel = this.add.rectangle(x, 140 + oy, 204, 196, PAL[C.nightMid])
        .setStrokeStyle(2, PAL[C.nightSlate]).setDepth(2).setInteractive({ useHandCursor: true });
      panel.on("pointerover", () => {
        // K3 Hover-Sync: Zeiger übernimmt Pad-Fokus (AE=0 — nur Indizes).
        this.padRow = 0;
        this.index = i;
        this.refresh();
      });
      panel.on("pointerdown", () => this.pick(i));
      this.panels.push(panel);
      // Portrait 48x48 @2x sitzt oben bündig im Rahmen.
      this.add.image(x, 92 + oy, `portrait_${char.id}`).setScale(2).setDepth(3);
      this.add.image(x, 92 + oy, "light_radius").setBlendMode(Phaser.BlendModes.ADD).setScale(0.55).setAlpha(0.3).setDepth(1);
      new PixelText(this, x, 148 + oy, char.name, C.candleWhite, "center").setDepth(4);
      new PixelText(this, x, 160 + oy, char.title.toUpperCase(), C.amber, "center").setDepth(4);

      // Stats als reine Anzeige (keine Balance-Änderung).
      new PixelText(this, x - 92, 174 + oy, `HP        ${char.hp}`, C.bone).setDepth(4);
      new PixelText(this, x - 92, 184 + oy, `TEMPO     ${char.speed}`, C.bone).setDepth(4);
      new PixelText(this, x - 92, 194 + oy, `RÜSTUNG   ${char.armor}`, C.bone).setDepth(4);
      new PixelText(this, x, 204 + oy, bonusText(char), C.paleMist, "center").setDepth(4);

      // Startwaffe mit 16x16-Icon (links neben dem Text, keine Überlappung
      // mit der Bonuszeile darüber).
      const icon = iconTextureKey("weapon", char.startWeapon);
      if (this.textures.exists(icon)) {
        this.add.image(x - 92, 210 + oy, icon).setOrigin(0, 0).setDepth(4);
      }
      new PixelText(this, x - 72, 214 + oy, `START: ${weaponName(char)}`, C.bone).setDepth(4);

      const meta = readMeta();
      new PixelText(this, x, 228 + oy, metaLine(char.id === "mira" ? meta.mira : meta.kael), C.lantern, "center")
        .setDepth(4);
    });

    const backButton = createMenuButton(
      this, cx - 154, H - 18, 96, "ZURÜCK", () => this.back(), { height: 18, depth: 6 },
    );
    const start = createMenuButton(
      this, cx + 40, H - 18, 132, "START (ENTER)", () => this.start(), { height: 18, depth: 6 },
    );
    this.footerButtons = [backButton, start];
    // K3: Kern-MenuFocus über der Knopfleiste. Fokus liegt auf START (Index 1),
    // aber der Pad-Startfokus ist Reihe 0 (B1): d-right/d-left wechselt dort
    // den Charakter, erst down springt in die Knopfreihe. Hover übernimmt den
    // Fokus-Index (AE=0).
    this.buttonFocus = new MenuFocus(this.footerButtons);
    this.buttonFocus.setIndex(1);
    this.footerButtons.forEach((b, i) => {
      const hit = b.container.list[b.container.list.length - 1] as
        Phaser.GameObjects.Zone | undefined;
      hit?.on("pointerover", () => { this.padRow = 1; this.buttonFocus.setIndex(i); });
    });

    this.refresh();
    const kb = this.input.keyboard!;
    for (const event of [
      "keydown-LEFT", "keydown-RIGHT", "keydown-A", "keydown-D",
      "keydown-ONE", "keydown-TWO", "keydown-ENTER", "keydown-SPACE", "keydown-ESC",
    ]) kb.removeAllListeners(event);
    kb.on("keydown-LEFT", () => this.move(-1));
    kb.on("keydown-RIGHT", () => this.move(1));
    kb.on("keydown-A", () => this.move(-1));
    kb.on("keydown-D", () => this.move(1));
    kb.on("keydown-ONE", () => this.pick(0));
    kb.on("keydown-TWO", () => this.pick(1));
    kb.on("keydown-ENTER", () => this.start());
    kb.on("keydown-SPACE", () => this.start());
    kb.on("keydown-ESC", () => this.back());
  }

  private onScaleResize(): void {
    if (this.viewW === GAME_WIDTH && this.viewH === GAME_HEIGHT) return;
    this.time.delayedCall(0, () => {
      if (this.scene.isActive()) this.scene.restart();
    });
  }

  update(): void {
    if (this.started) return;
    const a = this.pad.update({ gamepad: readSceneGamepad(this) }).actions;
    if (!this.padArmed) {
      if (allActionsReleased(a)) this.padArmed = true;
      return;
    }
    const counts = { chars: CHARACTER_LIST.length, buttons: this.footerButtons.length };
    const next = charSelectPadNav(
      { row: this.padRow, charIndex: this.index, buttonIndex: this.buttonFocus.currentIndex }, a, counts,
    );
    this.padRow = next.row;
    if (next.charIndex !== this.index) { this.index = next.charIndex; this.refresh(); }
    if (next.buttonIndex !== this.buttonFocus.currentIndex) this.buttonFocus.setIndex(next.buttonIndex);
    if (next.action === "start") this.start();
    else if (next.action === "back") this.back();
  }

  private move(delta: number): void {
    this.index = (this.index + delta + CHARACTER_LIST.length) % CHARACTER_LIST.length;
    this.refresh();
  }

  private refresh(): void {
    this.panels.forEach((panel, i) => {
      panel.setStrokeStyle(i === this.index ? 3 : 1, i === this.index ? PAL[C.lantern] : PAL[C.nightSlate]);
    });
  }

  private pick(i: number): void {
    this.index = i;
    this.refresh();
  }

  private start(): void {
    if (this.started) return;
    this.started = true;
    const char = CHARACTER_LIST[this.index];
    this.cameras.main.fadeOut(200, 6, 7, 12);
    this.time.delayedCall(200, () => {
      this.scene.start("run", { character: char.id, seed: this.seed, debug: this.debug });
    });
  }

  private back(): void {
    if (this.started) return;
    this.started = true;
    this.scene.start("title", { seed: this.seed, debug: this.debug });
  }
}

// SSOT (m10-charselect-truth): Anzeige folgt den Daten, nie umgekehrt.
function weaponName(char: CharacterDef): string {
  return (WEAPONS[char.startWeapon]?.name ?? char.startWeapon).toUpperCase();
}

const pct = (v: number): string => `${v >= 0 ? "+" : ""}${v}%`;

/** Bonus-Zeile aus char.mods abgeleitet (m10-charselect-truth): Werte kommen
 * aus src/data, nur die Anzeige-Reihenfolge/Label-Wahl liegt hier. Nicht
 * angezeigt (bewusster Anzeige-Scope, siehe docs/lanes): maxHpFlat, regen, xpPct. */
function bonusText(char: CharacterDef): string {
  const m = char.mods;
  const parts: string[] = [];
  if (m.areaPct) parts.push(`${pct(m.areaPct)} FLÄCHENWIRKUNG`);
  if (m.maxHpPct) parts.push(`${pct(m.maxHpPct)} MAX-HP`);
  if (m.moveSpeedPct) parts.push(`${pct(m.moveSpeedPct)} TEMPO`);
  return parts.join(" / ");
}
