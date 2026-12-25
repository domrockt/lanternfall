/**
 * Szenenablauf der 3D-Fassung: Titel -> Charakterwahl -> Run -> Pause /
 * Einstellungen / Level-up / Truhe / Ergebnis -> Neustart. Die sichtbare
 * Oberflaeche liegt in src/ui/flow-ui.ts (Thema: Verwittertes Eisen &
 * Pergament), das HUD in src/ui/hud3d.ts.
 *
 * Ausserdem: Treffer-/Level-up-Feedback, Audio-Anbindung, Gamepad-Navigation
 * und die GAME.md-Debug-API window.__lf.
 */
import type { SimBindSource } from "../render3d/simSource";
import type { BindBotMode } from "../render3d/simSource";
import { damageTable, damageTotal, formatDamageCompact } from "../logic/results";
import { CHARACTERS } from "../data/characters";
import { WEAPONS } from "../data/weapons";
import { PASSIVES } from "../data/passives";
import { EVOLUTIONS } from "../data/evolutions";
import { weaponDef } from "../data/weaponIds";
import type { CharacterId, EnemyId, PassiveId, WeaponAnyId } from "../data/types";
import { Audio3d } from "../audio/audio3d";
import { changeSetting, getSettings } from "../audio/settings";
import { hasFlag } from "../logic/rng";
import type { Offer } from "../logic/levelup";
import { startMaxHp } from "../logic/game-rules";
import { readNavigatorGamepad } from "../input/Gamepad";
import { FlowUi, type CharCardData, type ChestData, type LevelupCardData, type ResultData } from "../ui/flow-ui";
import { TouchPaket, type PointerDragSink } from "../ui/touch-paket";
import { vibrateHaptic } from "../ui/touchPrefs";
import { offerText } from "../ui/offerText";
import { portraitUrl } from "../ui/portraits";
import { buildResultTips } from "../ui/resultTips";
import { LEVELUP_PANEL_TIMEOUT_S } from "../render3d/hud";

export type FlowState = "title" | "charselect" | "run" | "pause" | "result";

export interface FlowBuildView {
  weapons: { id: string; level: number }[];
  passives: { id: string; level: number }[];
}

export interface Flow3dOptions {
  source: SimBindSource;
  initialScene: "title" | "run";
  initialCharacter?: CharacterId;
  seed: number;
  levelupOpen: () => boolean;
  getBuild: () => FlowBuildView;
  setCharacter: (id: CharacterId) => void;
  pickLevelUp: (index: number) => void;
  advanceSim: (seconds: number) => void;
  drainEvents?: () => void;
  projectToClient?: (xM: number, zM: number, y?: number) => { x: number; y: number } | null;
  getRestartUrl: (char: CharacterId, seed: number) => string;
  getTitleUrl: () => string;
  getWeaponFireEvents?: () => void;
  onStateChange?: (state: FlowState) => void;
  /** K78: Zielkanal des Touch-Sticks (ctx.input.pointerDrag in input.ts). */
  touchInput?: PointerDragSink;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

const CHAR_ORDER: CharacterId[] = ["mira", "kael"];

interface Popup {
  el: HTMLDivElement;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  value: number;
  color: string;
}

interface LevelupFieldsLike {
  offers: Offer[];
  elapsed_s?: number;
  level?: number;
  focusIndex?: number;
  evoReady?: string[];
}

export class GameFlow {
  state: FlowState;
  paused: boolean;
  readonly audio: Audio3d;
  private readonly opts: Flow3dOptions;
  private readonly debug: boolean;
  private charIndex: number;
  private ui: FlowUi | null = null;
  private hurtEl: HTMLDivElement | null = null;
  private hurtOpacity = 0;
  private popups: Popup[] = [];
  private hazardEls: HTMLDivElement[] = [];
  private lastKills = 0;
  private lastLevel = 1;
  private lastHurt = 0;
  private lastHeal = 0;
  private lastChests = 0;
  private lastEvos = 0;
  private lastBossAlive = 0;
  private lastBossDefeated = 0;
  private lastEdgeHint = 0;
  private hadBoss = false;
  private fps = 60;
  private frameEma = 1 / 60;
  private disposed = false;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private touchPaket: TouchPaket | null = null;
  private readonly onWindowBlur = (): void => { this.pauseForBackground(); };
  private settingsOpen = false;
  private settingsFrom: "title" | "pause" = "title";
  private hintStartX = 0;
  private hintStartZ = 0;
  private hintTime = 0;
  private hintShown = false;
  // Menue-Rundgang fuer die Video-Aufnahme (nur ?menueTour=1|victory, Start mit F9)
  private tourKind: "full" | "victory" | null = null;
  private tourT = -1;
  private tourStart = 0;
  private tourStep = 0;
  // Gamepad
  private padTimer = 0;
  private padPrev: boolean[] = new Array(16).fill(false);
  private padDirX = 0;
  private padDirY = 0;

  constructor(opts: Flow3dOptions) {
    this.opts = opts;
    this.audio = new Audio3d();
    this.debug = hasFlag("debug");
    this.state = opts.initialScene;
    this.paused = opts.initialScene !== "run";
    this.charIndex = opts.initialCharacter === "kael" ? 1 : 0;
    this.lastKills = opts.source.kills;
    this.lastLevel = opts.source.level;
    this.lastHurt = opts.source.hurtSerial;
    this.lastHeal = opts.source.healSerial;
    this.lastChests = opts.source.chestOpenEvents.length;
    this.lastEvos = opts.source.evolutionsAccepted.length;
    this.lastBossAlive = opts.source.bossAliveCount();
    this.lastBossDefeated = opts.source.bossesDefeatedCount;
    if (typeof location !== "undefined") {
      const tour = new URLSearchParams(location.search).get("menueTour");
      if (tour === "1" || tour === "full") this.tourKind = "full";
      else if (tour === "victory") this.tourKind = "victory";
    }
    if (typeof document !== "undefined") this.mountDom();
    this.installTouchPaket();
    this.installHitSink();
    this.installKeys();
    this.installDebugApi();
    if (typeof window !== "undefined") window.addEventListener("blur", this.onWindowBlur);
    if (this.state === "title") {
      this.setRunChrome(false);
      this.renderOverlay();
    } else {
      this.setRunChrome(true);
      this.startControlHint();
      this.audio.setMusic("run");
    }
  }

  private mountDom(): void {
    this.hurtEl = document.createElement("div");
    this.hurtEl.id = "lf-hurt";
    document.body.appendChild(this.hurtEl);
    this.ui = new FlowUi({
      onTitleStart: () => this.toCharSelect(),
      onOpenSettings: (from) => this.openSettings(from),
      onSettingsBack: () => this.closeSettings(),
      onSelectChar: (index) => this.selectChar(index),
      onStartRun: () => this.startRun(),
      onResume: () => this.resume(),
      onPause: () => this.pause(),
      onGoTitle: () => this.goTitle(),
      onRestart: () => this.restart(),
      onPickLevelUp: (index) => this.opts.pickLevelUp(index),
      onPlaySound: (id) => { this.audio.play(id); },
    });
  }

  private setRunChrome(on: boolean): void {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("lf-in-run", on);
  }

  /** K78: schwebender Touch-Stick nur im laufenden Spiel (nicht in Menues/Pause). */
  private installTouchPaket(): void {
    if (typeof document === "undefined" || !this.opts.touchInput) return;
    this.touchPaket = new TouchPaket({
      pointerDrag: this.opts.touchInput,
      canSteer: () => this.state === "run" && !this.settingsOpen && !this.opts.levelupOpen(),
      resetInput: () => { this.opts.source.setPlayerInput(0, 0); },
    });
  }

  private installHitSink(): void {
    const src = this.opts.source;
    src.addHitSink({
      onSimHit: (_tick, _index, _x, _y, _damage, _weaponId) => {
        // Schadenszahlen zeichnet die DamageNumberLayer im Renderer (eine Quelle).
        this.audio.play("hit");
      },
    });
  }

  private spawnPopup(xM: number, zM: number, value: number, color: string, prefix = ""): void {
    if (!this.opts.projectToClient || typeof document === "undefined") return;
    const pos = this.opts.projectToClient(xM, zM, 0.9);
    if (!pos) return;
    const n = Math.max(1, Math.round(Math.abs(value)));
    // Viele gleiche Treffer/Heilungen kurz zusammenfassen statt zu spammen.
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      if (p.color === color && p.life > p.maxLife - 0.22) {
        p.value += n;
        p.el.textContent = `${prefix}${p.value}`;
        p.life = p.maxLife;
        p.x = pos.x;
        p.y = pos.y;
        p.el.style.left = `${Math.round(pos.x)}px`;
        p.el.style.top = `${Math.round(pos.y)}px`;
        return;
      }
    }
    if (this.popups.length >= 12) return;
    const el = document.createElement("div");
    el.className = "lf-pop";
    el.textContent = `${prefix}${n}`;
    el.style.color = color;
    el.style.left = `${Math.round(pos.x)}px`;
    el.style.top = `${Math.round(pos.y)}px`;
    document.body.appendChild(el);
    this.popups.push({ el, x: pos.x, y: pos.y, vy: 26, life: 0.65, maxLife: 0.65, value: n, color });
  }

  private showBanner(text: string, life = 1.4): void {
    this.ui?.showBanner(text, life);
  }

  private startControlHint(): void {
    if (!this.ui) return;
    const v = this.opts.source.view;
    this.hintStartX = v.playerX;
    this.hintStartZ = v.playerZ;
    this.hintTime = 0;
    this.hintShown = true;
    this.ui.refreshControlHint();
    this.ui.showControlHint(true);
  }

  private installKeys(): void {
    this.keyHandler = (e: KeyboardEvent) => {
      if (this.disposed) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      let handled = false;
      if (k === "F9" && this.tourKind) {
        this.tourT = 0;
        this.tourStart = performance.now();
        this.tourStep = 0;
        handled = true;
      } else if (this.settingsOpen) {
        if (k === "Escape") this.closeSettings();
        else this.ui?.settingsKey(k);
        handled = true;
      } else if (this.opts.levelupOpen()) {
        return;
      } else if (this.state === "title") {
        if (k === "Enter" || k === " ") {
          if (this.ui?.getTitleFocus() === 1) this.openSettings("title");
          else this.toCharSelect();
          handled = true;
        } else if (k === "ArrowDown" || k === "ArrowUp" || k === "ArrowLeft" || k === "ArrowRight" || k === "Tab") {
          this.ui?.setTitleFocus(1 - (this.ui.getTitleFocus()));
          this.audio.play("xp");
          handled = true;
        } else if (k === "e" || k === "E") {
          this.openSettings("title");
          handled = true;
        } else if (k === "m" || k === "M") {
          const o = getSettings();
          changeSetting("muted", !o.muted);
          handled = true;
        }
      } else if (this.state === "charselect") {
        if (k === "ArrowLeft" || k === "a" || k === "A") {
          this.selectChar((this.charIndex + CHAR_ORDER.length - 1) % CHAR_ORDER.length);
          handled = true;
        } else if (k === "ArrowRight" || k === "d" || k === "D") {
          this.selectChar((this.charIndex + 1) % CHAR_ORDER.length);
          handled = true;
        } else if (k === "1") { this.selectChar(0); handled = true; }
        else if (k === "2") { this.selectChar(1); handled = true; }
        else if (k === "Enter" || k === " ") { this.startRun(); handled = true; }
        else if (k === "Escape") { this.state = "title"; this.paused = true; this.renderOverlay(); handled = true; }
      } else if (this.state === "run") {
        if (k === "Escape" || k === "p" || k === "P") { this.pause(); handled = true; }
      } else if (this.state === "pause") {
        if (k === "Escape" || k === "Enter" || k === " ") { this.resume(); handled = true; }
        else if (k === "t" || k === "T") { this.goTitle(); handled = true; }
        else if (k === "e" || k === "E") { this.openSettings("pause"); handled = true; }
      } else if (this.state === "result") {
        if (k === "Enter" || k === " " || k === "r" || k === "R") { this.restart(); handled = true; }
        else if (k === "Escape" || k === "t" || k === "T") { this.goTitle(); handled = true; }
      }
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", this.keyHandler, true);
  }

  private charCards(): CharCardData[] {
    const weaponName = (id: string): string => weaponDef(id)?.name ?? id;
    const mira = CHARACTERS.mira;
    const kael = CHARACTERS.kael;
    return [
      {
        id: "mira",
        name: mira.name,
        shortName: "Mira",
        title: mira.title,
        lead: "Schnell und flächenstark.",
        traits: ["Schnell", "+10 % Fläche", `${startMaxHp("mira")} Leben`],
        start: `Startwaffe: ${weaponName(mira.startWeapon)}`,
        portrait: portraitUrl("mira"),
      },
      {
        id: "kael",
        name: kael.name,
        shortName: "Kael",
        title: kael.title,
        lead: "Robust und ausdauernd, aber etwas langsamer.",
        traits: ["Robust", `${startMaxHp("kael")} Leben`, "Etwas langsamer"],
        start: `Startwaffe: ${weaponName(kael.startWeapon)}`,
        portrait: portraitUrl("kael"),
      },
    ];
  }

  private toCharSelect(): void {
    this.settingsOpen = false;
    this.state = "charselect";
    this.paused = true;
    this.setRunChrome(false);
    this.selectChar(this.charIndex, false);
    this.renderOverlay();
  }

  private selectChar(index: number, rerender = true): void {
    this.charIndex = Math.max(0, Math.min(CHAR_ORDER.length - 1, index));
    const id = CHAR_ORDER[this.charIndex];
    this.opts.setCharacter(id);
    if (rerender) {
      if (this.ui && this.ui.currentScreen === "charselect") {
        this.ui.updateCharSelection(this.charCards(), this.charIndex);
      } else {
        this.renderOverlay();
      }
      this.audio.play("xp");
    }
  }

  private startRun(): void {
    const id = CHAR_ORDER[this.charIndex];
    this.opts.setCharacter(id);
    this.settingsOpen = false;
    this.state = "run";
    this.paused = false;
    this.ui?.showNone();
    this.ui?.updateLevelup(null);
    this.setRunChrome(true);
    this.startControlHint();
    this.audio.setMusic("run");
    this.lastKills = this.opts.source.kills;
    this.lastLevel = this.opts.source.level;
    this.lastHurt = this.opts.source.hurtSerial;
    this.opts.onStateChange?.("run");
  }

  /** App in den Hintergrund: laufenden Run pausieren (Bild/Ton aus). */
  pauseForBackground(): void {
    if (this.state === "run") this.pause();
  }

  private pause(): void {
    if (this.state !== "run") return;
    this.state = "pause";
    this.paused = true;
    this.touchPaket?.cancel();
    this.ui?.hideControlHint();
    this.ui?.updateLevelup(null);
    this.renderOverlay();
    this.setRunChrome(false);
    this.opts.onStateChange?.("pause");
  }

  private resume(): void {
    if (this.state !== "pause") return;
    this.settingsOpen = false;
    this.state = "run";
    this.paused = false;
    this.ui?.showNone();
    this.setRunChrome(true);
    this.opts.onStateChange?.("run");
  }

  private openSettings(from: "title" | "pause"): void {
    this.ui?.hideControlHint();
    this.settingsOpen = true;
    this.settingsFrom = from;
    this.ui?.showSettings(from);
  }

  private closeSettings(): void {
    if (!this.settingsOpen) return;
    this.settingsOpen = false;
    this.renderOverlay();
    this.audio.play("xp");
  }

  private goTitle(): void {
    if (typeof location !== "undefined") location.href = this.opts.getTitleUrl();
  }

  private restart(): void {
    const id = CHAR_ORDER[this.charIndex];
    if (typeof location !== "undefined") location.href = this.opts.getRestartUrl(id, this.opts.seed + 1);
  }

  private pauseData() {
    const s = this.opts.source.resultSummary();
    const b = this.opts.getBuild();
    return {
      timeText: formatClock(s.time),
      level: s.level,
      kills: s.kills,
      hp: s.hp,
      maxHp: s.maxHp,
      weapons: b.weapons.map((w) => ({ id: w.id, name: weaponDef(w.id)?.name ?? w.id, level: w.level })),
      passives: b.passives.map((p) => ({ id: p.id, name: PASSIVES[p.id as PassiveId]?.name ?? p.id, level: p.level })),
    };
  }

  private resultData(): ResultData {
    const s = this.opts.source.resultSummary();
    const b = this.opts.getBuild();
    const entries = damageTable(s.damageByWeapon, 12);
    const total = damageTotal(s.damageByWeapon);
    const maxDmg = entries.reduce((m, e) => Math.max(m, e.damage), 0);
    const victory = s.victory || s.resultReason === "dawn";
    const hasEvolution = b.weapons.some((w) => EVOLUTIONS.some((e) => e.id === w.id));
    const tips = buildResultTips({
      victory,
      time: s.time,
      kills: s.kills,
      level: s.level,
      weaponCount: b.weapons.length,
      passiveCount: b.passives.length,
      hasEvolution,
      damageTakenBySource: s.damageTakenBySource ?? {},
      hp: s.hp,
      maxHp: s.maxHp,
    });
    return {
      victory,
      characterName: CHARACTERS[s.character]?.name ?? s.character,
      timeText: formatClock(s.time),
      kills: s.kills,
      level: s.level,
      totalDamageText: formatDamageCompact(total),
      rows: entries.map((e) => ({
        id: e.id,
        name: e.name,
        damageText: formatDamageCompact(e.damage),
        pct: maxDmg > 0 ? (e.damage / maxDmg) * 100 : 0,
        isEvolution: e.isEvolution,
      })),
      tips,
    };
  }

  private showResult(): void {
    if (this.state === "result") return;
    this.state = "result";
    this.paused = true;
    this.touchPaket?.cancel();
    this.settingsOpen = false;
    const s = this.opts.source.resultSummary();
    if (s.victory) this.audio.play("victory");
    else this.audio.play("defeat");
    this.audio.setMusic("none");
    this.ui?.hideControlHint();
    this.ui?.updateLevelup(null);
    this.renderOverlay();
    this.setRunChrome(false);
    this.opts.onStateChange?.("result");
  }

  private renderOverlay(): void {
    if (!this.ui) return;
    if (this.settingsOpen) {
      this.ui.showSettings(this.settingsFrom);
      return;
    }
    if (this.state === "title") {
      this.ui.showTitle();
    } else if (this.state === "charselect") {
      this.ui.showCharSelect(this.charCards(), this.charIndex);
    } else if (this.state === "pause") {
      this.ui.showPause(this.pauseData());
    } else if (this.state === "result") {
      this.ui.showResult(this.resultData());
    } else {
      this.ui.showNone();
    }
  }

  /** Zeichnet Boss-/Gegner-Warnflaechen als sichtbare Telegraphen-Marker. */
  private updateHazards(): void {
    if (typeof document === "undefined" || !this.opts.projectToClient) return;
    const list = this.opts.source.hazardView();
    while (this.hazardEls.length < list.length) {
      const el = document.createElement("div");
      el.style.cssText =
        "position:fixed;z-index:17;pointer-events:none;border:2px solid #e0605a;" +
        "background:rgba(224,96,90,0.14);border-radius:50%;transform:translate(-50%,-50%);" +
        "box-sizing:border-box;transition:opacity 0.08s linear;";
      document.body.appendChild(el);
      this.hazardEls.push(el);
    }
    for (let i = 0; i < this.hazardEls.length; i++) {
      const el = this.hazardEls[i];
      const h = list[i];
      if (!h) { el.style.display = "none"; continue; }
      const c = this.opts.projectToClient(h.x, h.z, 0.05);
      const px = this.opts.projectToClient(h.x + h.radius, h.z, 0.05);
      const pz = this.opts.projectToClient(h.x, h.z + h.radius, 0.05);
      if (!c || !px || !pz) { el.style.display = "none"; continue; }
      const rx = Math.abs(px.x - c.x);
      const rz = Math.abs(pz.y - c.y);
      const r = Math.max(8, Math.max(rx, rz));
      el.style.display = "block";
      el.style.left = `${Math.round(c.x)}px`;
      el.style.top = `${Math.round(c.y)}px`;
      el.style.width = `${Math.round(r * 2)}px`;
      el.style.height = `${Math.round(r * 2)}px`;
      const hot = h.timer <= 0 ? 0.9 : 0.35 + 0.4 * (1 - Math.min(1, h.timer / 1.2));
      el.style.opacity = String(hot);
      el.style.borderColor = h.linger > 0 ? "#ffad5c" : "#e0605a";
    }
  }

  private chestData(rewards: string[], evolutionAccepted: string | null): ChestData {
    if (evolutionAccepted) {
      const evo = EVOLUTIONS.find((e) => e.id === evolutionAccepted);
      return {
        title: evo?.name ?? evolutionAccepted,
        name: "Neue Evolution",
        effect: evo?.effect ?? "",
        iconId: evolutionAccepted,
        evolution: true,
      };
    }
    const names: string[] = [];
    let iconId = "chest";
    for (const r of rewards) {
      const [kind, id] = r.split(":");
      if (!id) continue;
      const name = kind === "passive"
        ? PASSIVES[id as PassiveId]?.name ?? id
        : weaponDef(id)?.name ?? id;
      names.push(name);
      if (iconId === "chest") iconId = id;
    }
    return {
      title: names.length > 0 ? names.join(" · ") : "Neue Gabe",
      name: "Truhe geöffnet",
      effect: "Eine Gabe für deinen Bauplan.",
      iconId,
      evolution: false,
    };
  }

  private levelupData(): Parameters<FlowUi["updateLevelup"]>[0] {
    const f = this.getLevelupFields?.() ?? null;
    if (!f || !f.offers || f.offers.length === 0) return null;
    const cards: LevelupCardData[] = f.offers.map((o, i) => {
      const t = offerText(o);
      return {
        index: i, iconId: t.iconId, name: t.name, levelText: t.levelText,
        desc: t.desc, isEvo: t.isEvo, evoHint: t.evoHint,
      };
    });
    const hintLines = f.evoReady && f.evoReady.length > 0
      ? [`Evolution bereit: ${f.evoReady.slice(0, 2).join(" · ")}`]
      : [];
    return {
      level: f.level ?? 0,
      cards,
      hintLines,
      elapsed: f.elapsed_s ?? 0,
      timeout: LEVELUP_PANEL_TIMEOUT_S,
      focusIndex: f.focusIndex ?? 0,
    };
  }

  private pollGamepad(dt: number): void {
    this.padTimer += dt;
    if (this.padTimer < 0.1) return;
    this.padTimer = 0;
    const snap = readNavigatorGamepad();
    if (!snap) {
      this.padPrev.fill(false);
      this.padDirX = 0;
      this.padDirY = 0;
      return;
    }
    const b = snap.buttons;
    const ax = snap.axes[0] ?? 0;
    const ay = snap.axes[1] ?? 0;
    const dx = ax > 0.55 ? 1 : ax < -0.55 ? -1 : 0;
    const dy = ay > 0.55 ? 1 : ay < -0.55 ? -1 : 0;
    const edge = (i: number): boolean => {
      const now = Boolean(b[i]);
      const was = this.padPrev[i] ?? false;
      this.padPrev[i] = now;
      return now && !was;
    };
    const leftEdge = (dx === -1 && this.padDirX !== -1) || edge(14);
    const rightEdge = (dx === 1 && this.padDirX !== 1) || edge(15);
    const upEdge = (dy === -1 && this.padDirY !== -1) || edge(12);
    const downEdge = (dy === 1 && this.padDirY !== 1) || edge(13);
    this.padDirX = dx;
    this.padDirY = dy;
    const a = edge(0);
    const bb = edge(1);
    const x = edge(2);
    const y = edge(3);
    const start = edge(9);
    if (!(leftEdge || rightEdge || upEdge || downEdge || a || bb || x || y || start)) return;
    this.ui?.setModality("gamepad");
    if (this.settingsOpen) {
      if (bb) { this.closeSettings(); return; }
      if (upEdge) this.ui?.settingsKey("ArrowUp");
      else if (downEdge) this.ui?.settingsKey("ArrowDown");
      else if (leftEdge) this.ui?.settingsKey("ArrowLeft");
      else if (rightEdge) this.ui?.settingsKey("ArrowRight");
      else if (a) this.ui?.settingsKey("Enter");
      return;
    }
    if (this.opts.levelupOpen()) {
      if (leftEdge) this.ui?.levelupMoveFocus(-1);
      else if (rightEdge) this.ui?.levelupMoveFocus(1);
      else if (a) this.ui?.levelupConfirm();
      return;
    }
    if (this.state === "title") {
      if (leftEdge || rightEdge || upEdge || downEdge) {
        this.ui?.setTitleFocus(1 - (this.ui.getTitleFocus()));
        this.audio.play("xp");
      } else if (a || start) {
        if (this.ui?.getTitleFocus() === 1) this.openSettings("title");
        else this.toCharSelect();
      } else if (x) {
        this.openSettings("title");
      }
    } else if (this.state === "charselect") {
      if (leftEdge) this.selectChar((this.charIndex + CHAR_ORDER.length - 1) % CHAR_ORDER.length);
      else if (rightEdge) this.selectChar((this.charIndex + 1) % CHAR_ORDER.length);
      else if (a || start) this.startRun();
      else if (bb) { this.state = "title"; this.paused = true; this.renderOverlay(); }
    } else if (this.state === "pause") {
      if (a || start) this.resume();
      else if (x) this.openSettings("pause");
      else if (y) this.goTitle();
    } else if (this.state === "result") {
      if (a || start) this.restart();
      else if (bb) this.goTitle();
    } else if (this.state === "run") {
      if (start) this.pause();
    }
  }

  private updateTour(_dt: number): void {
    if (!this.tourKind || this.tourT < 0) return;
    this.tourT = (performance.now() - this.tourStart) / 1000;
    if (this.tourT < 0) return;
    const src = this.opts.source;
    if (this.tourKind === "victory") {
      if (this.tourStep === 0 && this.tourT >= 2.0) {
        this.tourStep = 1;
        src.debugFinishRun("dawn");
      }
      return;
    }
    if (this.tourStep === 0 && this.tourT >= 2.2) { this.tourStep = 1; this.toCharSelect(); }
    else if (this.tourStep === 1 && this.tourT >= 4.2) { this.tourStep = 2; this.selectChar(1); }
    else if (this.tourStep === 2 && this.tourT >= 5.6) { this.tourStep = 3; this.selectChar(0); }
    else if (this.tourStep === 3 && this.tourT >= 6.6) { this.tourStep = 4; this.startRun(); }
    else if (this.tourStep === 4 && this.tourT >= 10.4) {
      this.tourStep = 5;
      src.grantXp(60);
      this.opts.drainEvents?.();
    } else if (this.tourStep === 5 && this.tourT >= 13.2) {
      this.tourStep = 6;
      for (let i = 0; i < 8 && this.opts.levelupOpen(); i++) this.opts.pickLevelUp(0);
    } else if (this.tourStep === 6 && this.tourT >= 14.4) { this.tourStep = 7; this.pause(); }
    else if (this.tourStep === 7 && this.tourT >= 16.4) { this.tourStep = 8; this.openSettings("pause"); }
    else if (this.tourStep === 8 && this.tourT >= 19.4) { this.tourStep = 9; this.closeSettings(); }
    else if (this.tourStep === 9 && this.tourT >= 20.4) { this.tourStep = 10; this.resume(); }
    else if (this.tourStep === 10 && this.tourT >= 21.6) {
      this.tourStep = 11;
      src.debugAddWeapon("ember", 8);
      src.debugAddPassive("tome", 1);
      src.debugOpenChest();
      this.opts.drainEvents?.();
    } else if (this.tourStep === 11 && this.tourT >= 25.4) {
      this.tourStep = 12;
      src.debugFinishRun("death");
    }
  }

  /** Wird einmal je Render-Frame mit Echtzeit-dt aufgerufen. */
  update(realDt: number): void {
    if (this.disposed) return;
    this.touchPaket?.update();
    const dt = Math.max(0, Math.min(0.1, realDt));
    this.frameEma = this.frameEma * 0.95 + (dt || 1 / 60) * 0.05;
    this.fps = 1 / Math.max(1e-4, this.frameEma);
    const src = this.opts.source;
    this.audio.updateWorld(dt, this.state, src.view, src.bossView);

    if (this.state === "run" && src.result().finished) this.showResult();
    if (this.state === "run" || this.state === "pause") this.updateHazards();
    else for (const el of this.hazardEls) el.style.display = "none";

    // Audio-/Feedback-Polling (nur waehrend Run/Pause).
    if (this.state === "run" || this.state === "pause") {
      if (src.kills !== this.lastKills) {
        if (src.kills > this.lastKills) this.audio.play("kill");
        this.lastKills = src.kills;
      }
      if (src.level !== this.lastLevel) {
        if (src.level > this.lastLevel) {
          this.audio.play("levelup");
          vibrateHaptic("levelup");
        }
        this.lastLevel = src.level;
      }
      if (src.edgeHintSerial !== this.lastEdgeHint) {
        this.lastEdgeHint = src.edgeHintSerial;
        this.showBanner("DER MOOR-NEBEL DRÄNGT DICH ZURÜCK", 2.2);
      }
      if (src.healSerial !== this.lastHeal) {
        this.lastHeal = src.healSerial;
        this.audio.play("xp");
        if (getSettings().damageNumbers !== false) {
          this.spawnPopup(src.view.playerX, src.view.playerZ, src.lastHealAmount, "#9fe0c8", "+");
        }
      }
      if (src.hurtSerial !== this.lastHurt) {
        this.lastHurt = src.hurtSerial;
        this.audio.play("hit");
        vibrateHaptic("hit");
        this.hurtOpacity = 1;
        if (getSettings().damageNumbers !== false) {
          this.spawnPopup(src.view.playerX, src.view.playerZ, src.lastHurtAmount, "#f08a7a", "−");
        }
      }
      const chests = src.chestOpenEvents.length;
      if (chests !== this.lastChests) {
        this.lastChests = chests;
        this.audio.play("chest");
        const ev = src.chestOpenEvents[chests - 1];
        if (ev) {
          if (ev.evolutionAccepted) {
            this.audio.play("evolution");
          }
          this.ui?.showChest(this.chestData(ev.rewards ?? [], ev.evolutionAccepted ?? null), 3.0);
        }
      }
      const evos = src.evolutionsAccepted.length;
      if (evos !== this.lastEvos) this.lastEvos = evos;
      const bossAlive = src.bossAliveCount();
      if (bossAlive > this.lastBossAlive) {
        this.audio.play("bossWarn");
        this.audio.setMusic("boss");
        vibrateHaptic("boss");
        this.hadBoss = true;
      } else if (bossAlive === 0 && this.lastBossAlive > 0) {
        this.audio.play("bossDeath");
        this.audio.setMusic("run");
        vibrateHaptic("boss");
      }
      this.lastBossAlive = bossAlive;
      this.lastBossDefeated = src.bossesDefeatedCount;
      if (this.hadBoss && this.lastBossDefeated > 0 && bossAlive === 0) this.hadBoss = true;
    }

    // Steuerhinweis ausblenden, sobald der Spieler sich bewegt (oder nach 12 s).
    if (this.hintShown) {
      this.hintTime += dt;
      const v = src.view;
      const moved = Math.hypot(v.playerX - this.hintStartX, v.playerZ - this.hintStartZ) > 0.05;
      if (this.state !== "run" || moved || this.hintTime > 12) {
        this.hintShown = false;
        this.ui?.showControlHint(false);
      }
    }

    // Level-up-Karten (DOM, 0,35-s-Tippschutz in FlowUi)
    if (this.state === "run" && this.opts.levelupOpen()) {
      if (this.hintShown) {
        this.hintShown = false;
        this.ui?.hideControlHint();
      }
      const data = this.levelupData();
      this.ui?.updateLevelup(data);
      const f = this.getLevelupFields?.();
      const left = Math.max(0, LEVELUP_PANEL_TIMEOUT_S - (f?.elapsed_s ?? 0));
      if (left <= 8 && left > 0) {
        this.showBanner(`Automatische Wahl in ${Math.ceil(left)} s`, 0.65);
      }
    } else {
      this.ui?.updateLevelup(null);
    }

    this.pollGamepad(dt);
    this.updateTour(realDt);

    // Popups animieren
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.el.remove();
        this.popups.splice(i, 1);
        continue;
      }
      p.y -= p.vy * dt;
      p.el.style.top = `${Math.round(p.y)}px`;
      p.el.style.opacity = String(Math.max(0, Math.min(1, p.life / p.maxLife * 1.6)));
    }
    if (this.hurtOpacity > 0) {
      this.hurtOpacity = Math.max(0, this.hurtOpacity - dt * 2.4);
      if (this.hurtEl) this.hurtEl.style.opacity = String(this.hurtOpacity * 0.9);
    }
    this.ui?.update(dt);
  }

  /** AutoPlay: waehlt bei offenem Panel sofort das beste Angebot. */
  autoPickLevelUp(): void {
    if (!this.opts.levelupOpen()) return;
    const src = this.opts.source;
    if (src.bot !== "good" && src.bot !== "weak") return;
    const f = this.getLevelupFields?.();
    const offers = f?.offers ?? [];
    if (offers.length === 0) return;
    const idx = src.pickBestOfferIndex(offers);
    this.opts.pickLevelUp(idx);
  }

  private getLevelupFields: (() => LevelupFieldsLike | null) | null = null;
  setLevelupFieldsGetter(fn: () => LevelupFieldsLike | null): void {
    this.getLevelupFields = fn;
  }

  /** Debug-API window.__lf (GAME.md): state() immer, Cheats nur mit ?debug=1. */
  private installDebugApi(): void {
    if (typeof window === "undefined") return;
    const src = this.opts.source;
    const flow = this;
    const requireDebug = (): void => {
      if (!this.debug) throw new Error("window.__lf: Cheats nur mit ?debug=1");
    };
    const api = {
      state: () => {
        const s = src.resultSummary();
        const b = this.opts.getBuild();
        return {
          scene: flow.state === "result" ? "results" : flow.state,
          time: s.time,
          level: s.level,
          xp: src.xp,
          hp: s.hp,
          maxHp: s.maxHp,
          kills: s.kills,
          enemies: src.enemyCount(),
          weapons: b.weapons.map((w) => ({ id: w.id, level: w.level })),
          passives: b.passives.map((p) => ({ id: p.id, level: p.level })),
          bossesDefeated: s.bossesDefeated,
          fps: Math.round(flow.fps * 10) / 10,
          character: s.character,
          paused: flow.paused,
          seed: this.opts.seed,
          bot: src.bot,
          damageTaken: s.damageTakenBySource,
          bossSpawns: s.bossSpawns,
          bossDefeats: s.bossDefeats,
          chestsOpened: s.chestsOpened,
          evolutions: b.weapons
            .filter((w) => EVOLUTIONS.some((e) => e.id === w.id))
            .map((w) => w.id),
        };
      },
      setTimeScale: (n: number) => {
        requireDebug();
        const v = Math.max(1, Math.min(60, Number.isFinite(n) ? n : 1));
        (window as unknown as { __lfTimeScale?: number }).__lfTimeScale = v;
        return v;
      },
      skipTo: (seconds: number) => {
        requireDebug();
        const target = Math.max(0, Number(seconds) || 0);
        const delta = target - src.elapsedSeconds;
        if (delta > 0) this.opts.advanceSim(delta);
        return src.elapsedSeconds;
      },
      god: (on: boolean) => {
        requireDebug();
        src.setGod(Boolean(on));
        return src.god;
      },
      giveXp: (n: number) => {
        requireDebug();
        src.grantXp(Math.max(0, Number(n) || 0));
        this.opts.drainEvents?.();
        return src.level;
      },
      addWeapon: (id: string, level: number) => {
        requireDebug();
        if (!weaponDef(id as WeaponAnyId)) throw new Error(`window.__lf.addWeapon: unbekannte Waffe "${id}"`);
        src.debugAddWeapon(id, Number(level) || 1);
        return true;
      },
      addPassive: (id: string, level: number) => {
        requireDebug();
        if (!(id in PASSIVES)) throw new Error(`window.__lf.addPassive: unbekanntes Powerup "${id}"`);
        src.debugAddPassive(id as PassiveId, Number(level) || 1);
        return true;
      },
      spawnEnemy: (id: string, n = 1) => {
        requireDebug();
        const placed = src.debugSpawnEnemyNearPlayer(id as EnemyId, Math.max(1, Math.floor(Number(n) || 1)), 12345);
        return placed;
      },
      spawnBoss: (index: number) => {
        requireDebug();
        src.debugSpawnBoss(Math.floor(Number(index) || 0));
        return src.bossAliveCount();
      },
      openChest: () => {
        requireDebug();
        return src.debugOpenChest();
      },
      pickLevelUp: (i: number) => {
        if (!this.opts.levelupOpen()) throw new Error("window.__lf.pickLevelUp: kein Level-Up aktiv");
        this.opts.pickLevelUp(Math.max(0, Math.floor(Number(i) || 0)));
        return true;
      },
      autoPlay: (on: boolean) => {
        requireDebug();
        src.setBotMode(on ? "good" : "none");
        return src.bot;
      },
      finishRun: (reason: string) => {
        requireDebug();
        if (reason !== "death" && reason !== "dawn" && reason !== "giveup") {
          throw new Error(`window.__lf.finishRun: unbekannter Grund "${reason}"`);
        }
        src.debugFinishRun(reason);
        return true;
      },
      audio: () => this.audio.state(),
      options: () => getSettings(),
      setOption: (key: string, value: number | boolean) => {
        if (key !== "music" && key !== "sfx" && key !== "shake"
          && key !== "damageNumbers" && key !== "muted" && key !== "scale" && key !== "fps") {
          throw new Error(`window.__lf.setOption: unbekannter Schlüssel "${key}"`);
        }
        return changeSetting(key as "music", value);
      },
    };
    (window as unknown as { __lf: typeof api }).__lf = api;
  }

  dispose(): void {
    this.disposed = true;
    this.touchPaket?.destroy();
    this.touchPaket = null;
    if (typeof window !== "undefined") window.removeEventListener("blur", this.onWindowBlur);
    if (this.keyHandler) window.removeEventListener("keydown", this.keyHandler, true);
    for (const p of this.popups) p.el.remove();
    this.popups = [];
    for (const el of this.hazardEls) el.remove();
    this.hazardEls = [];
    this.ui?.dispose();
    this.ui = null;
    if (this.hurtEl) this.hurtEl.remove();
    this.hurtEl = null;
    if (typeof document !== "undefined") document.body.classList.remove("lf-in-run");
  }
}

export function createGameFlow(opts: Flow3dOptions): GameFlow {
  return new GameFlow(opts);
}
