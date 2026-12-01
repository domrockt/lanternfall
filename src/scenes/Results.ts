import Phaser from "phaser";
import { C, PAL } from "../palette";
import { GAME_HEIGHT, GAME_WIDTH } from "../config";
import { PixelText } from "../gfx/font";
import { fitBanner } from "../gfx/text";
import { iconTextureKey } from "../gfx/icons";
import { damageTotal, layoutResultRows, resultsInkReport, resultsLayout, stressEntries, RESULTS_INK } from "../logic/results";
import { hasFlag } from "../logic/rng";
import { CHARACTERS } from "../data/characters";
import type { CharacterId } from "../data/types";
import { formatDuration, readMeta, recordRun, writeMeta } from "../logic/meta";
import { createMenuButton, MenuFocus, type MenuButton } from "../ui/menu";
import { InputState, allActionsReleased } from "../input/InputState";
import { readSceneGamepad } from "../input/Gamepad";
import { addVignetteBg } from "../gfx/vignette-bg";

export interface RunResult {
  reason: "death" | "dawn" | "giveup";
  elapsed: number;
  kills: number;
  level: number;
  character: string;
  damageByWeapon: Record<string, number>;
  god: boolean;
  seed?: number;
  debug?: boolean;
}

/** Fuell-Alpha der Schadensbalken — die Legenden-Swatches nutzen DENSELBEN Wert,
 *  sonst weichen Legenden- und Balkenfarbe sichtbar voneinander ab (AD-Befund). */
const BAR_FILL_ALPHA = RESULTS_INK.fillAlpha;

export class Results extends Phaser.Scene {
  private result!: RunResult;
  private buttons: MenuButton[] = [];
  /** m10-gamepad-nav-scenes-r2 K4: Kern-MenuFocus über NEUE RUNDE/TITEL. */
  private focus!: MenuFocus;
  private leaving = false;
  private pad = new InputState();
  /** Erst nach einem Loslassen aller Pad-Aktionen wieder Eingaben annehmen. */
  private padArmed = false;
  /** Messbeleg fuer den Abnahme-Lauf: HUD-Gesamtschaden vs. Summe der Balken. */
  private proofData: Record<string, unknown> = {};

  /** Abnahme-Hook: von scripts/m10-results-attribution.mjs gelesen. */
  proof(): Record<string, unknown> {
    return this.proofData;
  }

  constructor() { super("results"); }

  init(data: RunResult): void {
    this.result = data;
  }

  private viewW = 0;
  private viewH = 0;

  create(): void {
    this.leaving = false;
    this.pad.reset();
    this.padArmed = false;
    this.buttons = [];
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
    // Vignette pixelgenau (m10-menubg-crisp): ganzzahliger Scale + Kanten-Fuellung.
    addVignetteBg(this, W, H);
    // M10-results-followup (#4382): Panel 250 -> 254 hoch (Mitte bleibt
    // 136+oy). Bodenluft der letzten Zeile war real 2px (before-JSON, alle
    // 3 Formate), jetzt 4px; oben bleibt der Titel mit 6px im Panel.
    this.add.rectangle(cx, 136 + oy, 440, 254, PAL[C.night], 0.96).setStrokeStyle(2, PAL[C.lantern]).setDepth(0);

    const victory = this.result.reason === "dawn";
    const giveUp = this.result.reason === "giveup";
    const title = victory ? "MORGENDÄMMERUNG" : giveUp ? "AUFGEGEBEN" : "DIE LATERNE ERLISCHT";
    // M10-results-followup (#4382): Titel 24+oy -> 22+oy. Real gemessene
    // Grundlinie Titel->Untertitel war 2px (before-JSON, alle 3 Formate);
    // jetzt 4px (Untertitel- und Header-Abstand unveraendert).
    new PixelText(this, cx, 22 + oy, title, victory ? C.lantern : C.crimson, "center").setScale(2).setDepth(2);
    // Untertitel top 40+oy (Ende 47+oy): laesst 3px zu Header (50+oy) und 2px
    // zum skalierten Titel - keine gebrochene Grundlinie mehr in der Bildmitte.
    new PixelText(this, cx, 40 + oy, victory ? "SIEG - DU HAST ÜBERLEBT" : "NIEDERLAGE", C.mist, "center").setDepth(2);

    // Zwei Spalten: links Charakter/Zeit/Kills/Level, rechts Schadensbalken.
    // m11-ui-results-kontrast: Tinte/Alpha aus RESULTS_INK (Test + Probe messen
    // denselben Wert); Layout-Masse bleiben unveraendert.
    this.add.rectangle(cx - 34, 132 + oy, 1, 140, PAL[C[RESULTS_INK.divider]], RESULTS_INK.dividerAlpha)
      .setOrigin(0.5).setDepth(1);

    const char = CHARACTERS[this.result.character as CharacterId];
    const charName = char ? char.name.toUpperCase() : "?";
    const portraitKey = char ? `portrait_${char.id}` : "portrait_mira";
    // Portrait ganz im Panel: Center cx-169 -> linke Kante cx-217, 2px neben
    // dem Panel-Rahmen (cx-220); zuvor cx-186 ragte die Flagge 14px heraus.
    if (this.textures.exists(portraitKey)) {
      this.add.image(cx - 169, 72 + oy, portraitKey).setScale(2).setDepth(2);
    }
    new PixelText(this, cx - 114, 58 + oy, "CHARAKTER", C.mist).setDepth(2);
    new PixelText(this, cx - 114, 70 + oy, charName.slice(0, 14), C.bone).setDepth(2);

    new PixelText(this, cx - 200, 134 + oy, `ZEIT: ${formatDuration(this.result.elapsed)}`, C.candleWhite).setDepth(2);
    new PixelText(this, cx - 200, 148 + oy, `KILLS: ${this.result.kills}`, C.candleWhite).setDepth(2);
    new PixelText(this, cx - 200, 162 + oy, `LEVEL: ${this.result.level}`, C.candleWhite).setDepth(2);
    if (this.result.god) new PixelText(this, cx - 200, 176 + oy, "GOTT-MODUS - NICHT GEWERTET", C.amber).setDepth(2);

    // Bestwert als zentriertes Banner in der linken Spalte.
    let bannerText = "BESTWERTE BLEIBEN STEHEN";
    let bannerColor: number = C.mist;
    if (!this.result.god && char) {
      const recorded = recordRun(readMeta(), {
        character: char.id,
        time: this.result.elapsed,
        kills: this.result.kills,
        level: this.result.level,
        victory,
      });
      writeMeta(recorded.meta);
      const labels: string[] = [];
      if (recorded.records.time) labels.push("ZEIT");
      if (recorded.records.kills) labels.push("KILLS");
      if (recorded.records.level) labels.push("LEVEL");
      if (recorded.records.victory) labels.push("SIEG");
      if (labels.length > 0) {
        // M10-text-wrap: an Wortgrenzen mit Ellipsis statt Fallback oder
        // Wort-Schnitt. 26 Zeichen passen in die 164px-Box (27 Zeichen
        // wären 161px + Rahmen).
        bannerText = fitBanner(`NEUER BESTWERT: ${labels.join(", ")}`, 26);
        bannerColor = C.lantern;
      }
    }
    this.add.rectangle(cx - 118, 196 + oy, 164, 17, PAL[C.nightMid], 0.9)
      .setStrokeStyle(1, bannerColor).setDepth(1);
    new PixelText(this, cx - 118, 196 + oy, bannerText, bannerColor, "center").setDepth(2);

    // Rechte Spalte: sortierte Schadensbalken mit Waffen-Icons. Positionen kommen
    // aus resultsLayout(), damit Tests und Screen exakt dieselben Rechtecke pruefen.
    // ?debug=1&stress12 = Layout-Stressbeleg mit allen 12 moeglichen Waffennamen.
    // rowsTop 68: 12 Zeilen enden mit Icon bei 302..304 (Panel-Inneres bis
    // 306) und lassen 2px Luft zum Total-Label (59..66+oy).
    // m11-ui-results-layout: includeBases -> 6 Waffen + 6 Entwicklungen als
    // 12 eigene Zeilen (vorher kollabierte die Tabelle auf 6 und die untere
    // Panelhaelfte blieb leer). Kopfblock (Header/Total) ist rechtsbuendig
    // ueber der Wertspalte, nicht mehr unter dem zentrierten Untertitel.
    const stress = this.result.debug === true && hasFlag("stress12");
    const layout = stress
      ? layoutResultRows(stressEntries(), { width: W, oy, rowsTop: 68 })
      : resultsLayout(this.result.damageByWeapon, { width: W, oy, rowsTop: 68, includeBases: true });
    const totalDamage = stress
      ? layout.rows.reduce((sum, row) => sum + row.damage, 0)
      : damageTotal(this.result.damageByWeapon);
    new PixelText(this, layout.header.x, layout.header.y, layout.headerText, C.lantern).setDepth(2);
    // AD M4: EINE Einheit — Zeilen und GESAMT beide in K (layout.totalText).
    // Gold statt Kerzenweiss: der Kopfblock (Header+Total) liest sich als eigener
    // Block, nicht als Teil der ersten Datenzeile (1 px Luft im 8-px-Raster).
    new PixelText(this, layout.totalLabel.x, layout.totalLabel.y, layout.totalText, C.lantern).setDepth(2);
    // AD M3: Legende der beiden Balkenfarben (Basis = lantern/gold,
    // Evolution = paleMist). Farben ausschliesslich aus der Palette; die
    // Geometrie (2 Swatches + Labels, rechtsbuendig auf der Untertitel-Zeile)
    // kommt aus layoutResultRows, damit der Test dieselben Rechtecke sieht.
    layout.legend.entries.forEach((entry) => {
      const sw = entry.swatch;
      this.add.rectangle(sw.x, sw.y + sw.h / 2, sw.w, sw.h, PAL[C[entry.colorKey]], BAR_FILL_ALPHA)
        .setOrigin(0, 0.5).setDepth(3);
      new PixelText(this, entry.labelRect.x, entry.labelRect.y, entry.label, C.bone).setDepth(3);
    });
    if (layout.rows.length === 0) {
      new PixelText(this, cx - 20, 80 + oy, "KEINE TREFFER", C.fog).setDepth(2);
    }
    layout.rows.forEach((row) => {
      const key = iconTextureKey(row.isEvolution ? "evolution" : "weapon", row.id);
      if (this.textures.exists(key)) {
        this.add.image(row.icon.x + row.icon.w / 2, row.icon.y + row.icon.h / 2, key).setDepth(2);
      }
      row.lines.forEach((line, i) => {
        const rect = row.nameRects[i];
        new PixelText(this, rect.x, rect.y, line, C.bone).setDepth(2);
      });
      const bar = row.barBg;
      this.add.rectangle(bar.x, bar.y + bar.h / 2, bar.w, bar.h, PAL[C[RESULTS_INK.trackSurface]], RESULTS_INK.trackSurfaceAlpha)
        .setOrigin(0, 0.5).setDepth(1);
      if (RESULTS_INK.trackRim) {
        // 1-px-Kante oben/unten/rechts: die Track-Tinte allein erreicht auf dem
        // Panel keine 3:1 (nightMid 1,09; zwischen fog 2,73 und mist 4,16 gibt
        // es keine Palettenfarbe), und eine helle Track-FLAECHE wuerde die
        // paleMist-Fuellung unter 4,5:1 druecken. Deshalb dunkle Flaeche +
        // helle Kante; als 1-px-Rechtecke ganzzahlig auf dem Pixelraster.
        const rim = PAL[C[RESULTS_INK.trackRim]];
        this.add.rectangle(bar.x, bar.y - 1, bar.w + 1, 1, rim).setOrigin(0, 0).setDepth(1);
        this.add.rectangle(bar.x, bar.y + bar.h, bar.w + 1, 1, rim).setOrigin(0, 0).setDepth(1);
        this.add.rectangle(bar.x + bar.w, bar.y - 1, 1, bar.h + 2, rim).setOrigin(0, 0).setDepth(1);
      }
      const fill = row.barFill;
      const fillColorKey = row.isEvolution ? RESULTS_INK.fillEvolution : RESULTS_INK.fillBasis;
      this.add.rectangle(fill.x, fill.y + fill.h / 2, fill.w, fill.h,
        PAL[C[fillColorKey]], BAR_FILL_ALPHA).setOrigin(0, 0.5).setDepth(1);
      new PixelText(this, row.valueRect.x, row.valueRect.y, row.valueText, C.candleWhite).setDepth(2);
    });

    const barsSum = layout.rows.reduce((sum, row) => sum + row.damage, 0);
    const deltaPct = totalDamage > 0 ? Math.abs(barsSum - totalDamage) / totalDamage * 100 : 0;
    this.proofData = {
      totalDamage,
      barsSum,
      deltaPct: Math.round(deltaPct * 10000) / 10000,
      rowCount: layout.rows.length,
      totalText: layout.totalText,
      legendDraws: layout.legend.entries.length,
      legendColors: layout.legend.entries.map((e) => e.colorKey),
      overlaps: layout.overlaps.length,
      overlapList: layout.overlaps,
      rows: layout.rows.map((row) => ({
        id: row.id, name: row.name, damage: row.damage, isEvolution: row.isEvolution,
        lines: row.lines, nameRects: row.nameRects,
      })),
      banner: {
        text: bannerText,
        chars: bannerText.length,
        boxW: 164,
        textW: Math.max(0, bannerText.length * 6 - 1),
        maxChars: 26,
      },
      // m11-ui-results-kontrast: gemessene WCAG-Verhaeltnisse der eingesetzten
      // Tinten (Fusszeile, Trennlinie, Track, Fuellung) — Probe liest sie hier.
      contrast: resultsInkReport(),
    };
    this.registry.set("lf-results-proof", this.proofData);

    this.buttons.push(createMenuButton(
      this, cx - 94, H - 26, 136, "NEUE RUNDE", () => this.newRun(), { height: 20, depth: 4 },
    ));
    this.buttons.push(createMenuButton(
      this, cx + 76, H - 26, 112, "TITEL", () => this.toTitle(), { height: 20, depth: 4 },
    ));
    // m10-gamepad-nav-scenes-r2 K4: Fokus-Kreis der Kern-API; wrappt zwischen
    // den beiden Knöpfen, Fokus sieht wie Hover aus (setFocused). Kein
    // scrollbares Element in Results (Schadensliste max. 12 Zeilen, statisch
    // im Panel — siehe docs/lanes/m10-gamepad-nav-scenes-r2.md).
    this.focus = new MenuFocus(this.buttons);
    new PixelText(this, cx, H - 9, "ENTER/PFEILE ODER MAUS", C[RESULTS_INK.footer], "center")
      .setDepth(2).setAlpha(RESULTS_INK.footerAlpha);

    const kb = this.input.keyboard!;
    kb.removeAllListeners("keydown");
    kb.on("keydown", (ev: KeyboardEvent) => this.onKey(ev));
  }

  private onScaleResize(): void {
    if (this.viewW === GAME_WIDTH && this.viewH === GAME_HEIGHT) return;
    this.time.delayedCall(0, () => {
      if (this.scene.isActive()) this.scene.restart();
    });
  }

  update(): void {
    if (this.leaving) return;
    const a = this.pad.update({ gamepad: readSceneGamepad(this) }).actions;
    if (!this.padArmed) {
      if (allActionsReleased(a)) this.padArmed = true;
      return;
    }
    if (a.left || a.up) this.focus.moveFocus(-1);
    else if (a.right || a.down) this.focus.moveFocus(1);
    else if (a.confirm) this.focus.confirm();
    else if (a.back) this.toTitle();
  }

  private onKey(ev: KeyboardEvent): void {
    if (ev.repeat || this.leaving) return;
    const key = ev.key.toLowerCase();
    if (key === "1") { this.newRun(); return; }
    if (key === "2" || ev.key === "Escape") { this.toTitle(); return; }
    if (ev.key === "ArrowLeft" || key === "a") { this.focus.moveFocus(-1); return; }
    if (ev.key === "ArrowRight" || key === "d") { this.focus.moveFocus(1); return; }
    if (ev.key === "Enter" || ev.key === " ") this.focus.confirm();
  }

  private newRun(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start("run", {
      character: this.result.character as CharacterId,
      seed: (this.result.seed ?? 1) + 1,
      debug: this.result.debug ?? false,
    });
  }

  private toTitle(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start("title", { seed: this.result.seed ?? 1, debug: this.result.debug ?? false });
  }
}
