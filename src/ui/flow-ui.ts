/**
 * DOM-Oberflaeche des 3D-Spielablaufs: Titel, Charakterwahl, Pause,
 * Einstellungen, Ergebnis (Tod/Sieg), Truhe, Banner, Steuerhinweis und
 * Level-up-Karten. Optik kommt vollstaendig aus src/ui/theme.ts
 * ("Verwittertes Eisen & Pergament").
 */
import { injectTheme } from "./theme";
import { iconImg, iconUrl } from "./icons";
import { applyUiPrefs, getUiPrefs, setFontSizePref } from "./uiPrefs";
import { getTouchPrefs, setHapticsPref } from "./touchPrefs";
import { preloadPortraits } from "./portraits";
import { changeSetting, getSettings } from "../audio/settings";
import { getAmbient, setAmbient } from "../audio/tonSettings";
import { FPS_30, FPS_60, FPS_AUTO } from "../logic/fps-cap";
import { SETTINGS_BACK_ROW, stepSettingRow, type SettingsView } from "./settingsModel";
import { metaLine, readMeta } from "../logic/meta";

export type InputModality = "none" | "touch" | "keyboard" | "gamepad";
export type FlowScreenName = "none" | "title" | "charselect" | "pause" | "settings" | "result";

export interface CharCardData {
  id: string;
  name: string;
  shortName: string;
  title: string;
  lead: string;
  traits: string[];
  start: string;
  portrait: string;
}

export interface ResultRowData {
  id: string;
  name: string;
  damageText: string;
  pct: number;
  isEvolution: boolean;
}

export interface ResultData {
  victory: boolean;
  characterName: string;
  timeText: string;
  kills: number;
  level: number;
  totalDamageText: string;
  rows: ResultRowData[];
  tips: string[];
}

export interface PauseData {
  timeText: string;
  level: number;
  kills: number;
  hp: number;
  maxHp: number;
  weapons: { id: string; name: string; level: number }[];
  passives: { id: string; name: string; level: number }[];
}

export interface ChestData {
  title: string;
  name: string;
  effect: string;
  iconId: string;
  evolution: boolean;
}

export interface LevelupCardData {
  index: number;
  iconId: string;
  name: string;
  levelText: string;
  desc: string;
  isEvo: boolean;
  evoHint: string | null;
}

export interface LevelupData {
  level: number;
  cards: LevelupCardData[];
  hintLines: string[];
  elapsed: number;
  timeout: number;
  focusIndex: number;
}

export interface FlowUiCallbacks {
  onTitleStart(): void;
  onOpenSettings(from: "title" | "pause"): void;
  onSettingsBack(): void;
  onSelectChar(index: number): void;
  onStartRun(): void;
  onResume(): void;
  onPause(): void;
  onGoTitle(): void;
  onRestart(): void;
  onPickLevelUp(index: number): void;
  onPlaySound(id: string): void;
}

const HINTS: Record<string, Partial<Record<InputModality, string>>> = {
  title: {
    touch: "Tippe auf <b>Beginnen</b>.",
    keyboard: "<b>Enter</b>: Beginnen · <b>E</b>: Einstellungen",
    gamepad: "<b>A</b>: Beginnen · <b>X</b>: Einstellungen",
  },
  charselect: {
    touch: "Tippe eine Figur an, dann auf <b>Beginnen</b>.",
    keyboard: "<b>A / D</b> oder <b>1 / 2</b>: Figur · <b>Enter</b>: Start · <b>Esc</b>: Zurück",
    gamepad: "<b>Links / Rechts</b>: Figur · <b>A</b>: Start · <b>B</b>: Zurück",
  },
  pause: {
    touch: "Tippe einen Knopf an.",
    keyboard: "<b>Esc</b>: Weiter · <b>E</b>: Einstellungen · <b>T</b>: Titel",
    gamepad: "<b>Start</b>: Weiter · <b>X</b>: Einstellungen · <b>Y</b>: Titel",
  },
  settings: {
    touch: "Regler ziehen oder Knopf tippen.",
    keyboard: "<b>Pfeile</b>: Zeile und Wert · <b>Esc</b>: Zurück",
    gamepad: "<b>Steuerkreuz</b>: Zeile und Wert · <b>B</b>: Zurück",
  },
  result: {
    touch: "Tippe <b>Noch einmal</b> oder <b>Zum Titel</b>.",
    keyboard: "<b>Enter</b>: Noch einmal · <b>T</b>: Zum Titel",
    gamepad: "<b>A</b>: Noch einmal · <b>B</b>: Zum Titel",
  },
  levelup: {
    touch: "Tippe eine Karte an.",
    keyboard: "<b>1–3</b> oder <b>Pfeile + Enter</b>",
    gamepad: "<b>Steuerkreuz + A</b>",
  },
};

const SETTINGS_ROWS = 9;
/** Versehentliches Antippen einer Level-up-Karte in den ersten 0,35 s ignorieren. */
export const LEVELUP_TAP_GUARD_MS = 350;

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Eigener Schriftzug LANTERNFALL (SVG mit Cinzel, Goldverlauf + Glanz). */
export function wordmarkSvg(): string {
  return `<svg class="lf-wordmark" viewBox="0 0 1120 200" role="img" aria-label="LANTERNFALL">
    <defs>
      <linearGradient id="lf-gold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff1cf"/><stop offset=".38" stop-color="#e7c188"/>
        <stop offset=".62" stop-color="#b98549"/><stop offset="1" stop-color="#7a4d22"/>
      </linearGradient>
      <filter id="lf-bevel" x="-10%" y="-20%" width="120%" height="150%">
        <feDropShadow dx="0" dy="3" stdDeviation="1.2" flood-color="#120b05" flood-opacity=".95"/>
        <feDropShadow dx="0" dy="0" stdDeviation="10" flood-color="#ffb45c" flood-opacity=".32"/>
      </filter>
    </defs>
    <path d="M250 28h620" stroke="url(#lf-gold)" stroke-width="2" opacity=".65"/>
    <path d="M560 8l14 14-14 14-14-14z" fill="url(#lf-gold)"/>
    <text x="560" y="156" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-weight="900" font-size="142"
      letter-spacing="6" textLength="1020" lengthAdjust="spacing" fill="url(#lf-gold)" filter="url(#lf-bevel)">LANTERNFALL</text>
    <path d="M250 180h620" stroke="url(#lf-gold)" stroke-width="2" opacity=".65"/>
  </svg>`;
}

function hintHtml(key: string, modality: InputModality): string {
  return HINTS[key]?.[modality] ?? "";
}

export class FlowUi {
  readonly root: HTMLDivElement;
  readonly flow: HTMLDivElement;
  private readonly cb: FlowUiCallbacks;
  private readonly bannerEl: HTMLDivElement;
  private readonly hintEl: HTMLDivElement;
  private readonly chestEl: HTMLDivElement;
  private screen: FlowScreenName = "none";
  private modality: InputModality = "none";
  private readonly touchDevice: boolean;
  private bannerLife = 0;
  private chestTimer = 0;
  private titleFocus = 0;
  private charIndex = 0;
  private settingsFrom: "title" | "pause" = "title";
  private settingsRow = 0;
  private settingsData: {
    music: number; sfx: number; ambient: number; shake: boolean;
    damageNumbers: boolean | "little"; fontSize: "normal" | "gross"; haptics: boolean; fps: number;
  } | null = null;
  private levelupEl: HTMLDivElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly backdropEl: HTMLDivElement;
  private backdropPause = false;
  private backdropChest = false;
  private levelupTouchArmed = -1;
  private levelupOpen = false;
  private levelupOpenedAt = 0;
  private levelupData: LevelupData | null = null;
  private levelupLocalFocus = 0;
  private levelupPicked = -1;
  private levelupSig = "";
  private levelupLastExternalFocus = 0;
  private levelupPanelKey = "";
  private readonly levelupClickHandler: (ev: Event) => void;
  private readonly onKeyModality: (ev: KeyboardEvent) => void;
  private readonly onPointerModality: (ev: PointerEvent) => void;
  private readonly onGamepadModality: () => void;
  private readonly rootClickHandler: (ev: Event) => void;
  private readonly rootInputHandler: (ev: Event) => void;
  private readonly rootPointerOverHandler: (ev: Event) => void;
  private lastHoverAction = "";

  constructor(cb: FlowUiCallbacks) {
    this.cb = cb;
    injectTheme();
    applyUiPrefs(getUiPrefs());
    preloadPortraits();
    this.root = document.createElement("div");
    this.root.id = "lf-ui-root";
    this.root.innerHTML = `
      <div id="lf-flow" role="dialog" aria-modal="true"></div>
      <div id="lf-banner" role="status" aria-live="polite"></div>
      <div id="lf-control-hint"></div>
      <div class="lf-chest" id="lf-chest" role="status" aria-live="polite"></div>
      <button type="button" class="lf-pause-btn" data-action="pause-open" aria-label="Pause" title="Pause"><span></span><span></span></button>
      <div class="lf-levelup" id="lf-levelup" role="dialog" aria-modal="true" aria-label="Stufenaufstieg"></div>`;
    this.backdropEl = document.createElement("div");
    this.backdropEl.id = "lf-backdrop";
    this.backdropEl.setAttribute("aria-hidden", "true");
    document.body.appendChild(this.backdropEl);
    document.body.appendChild(this.root);
    this.flow = this.root.querySelector<HTMLDivElement>("#lf-flow")!;
    this.bannerEl = this.root.querySelector<HTMLDivElement>("#lf-banner")!;
    this.hintEl = this.root.querySelector<HTMLDivElement>("#lf-control-hint")!;
    this.chestEl = this.root.querySelector<HTMLDivElement>("#lf-chest")!;
    this.levelupEl = this.root.querySelector<HTMLDivElement>("#lf-levelup")!;
    this.pauseBtn = this.root.querySelector<HTMLButtonElement>(".lf-pause-btn")!;

    this.rootClickHandler = (ev: Event) => this.handleClick(ev);
    this.root.addEventListener("click", this.rootClickHandler);
    this.rootInputHandler = (ev: Event) => this.handleInput(ev);
    this.root.addEventListener("input", this.rootInputHandler);
    this.rootPointerOverHandler = (ev: Event) => {
      const t = (ev.target as HTMLElement | null)?.closest?.("[data-action]") as HTMLElement | null;
      if (!t) return;
      const act = t.dataset.action ?? "";
      if (act && act !== this.lastHoverAction && t.tagName === "BUTTON") {
        this.lastHoverAction = act;
        this.cb.onPlaySound("xp");
      }
    };
    this.root.addEventListener("pointerover", this.rootPointerOverHandler);

    this.levelupClickHandler = (ev: Event) => {
      const card = (ev.target as HTMLElement | null)?.closest?.(".lf-lu-card") as HTMLElement | null;
      if (!card) return;
      const idx = Number(card.dataset.index);
      if (!Number.isFinite(idx)) return;
      // K518: Fuer Daumen - erster Tipp waehlt die Karte, zweiter Tipp
      // bestaetigt. Innerhalb der ersten 0,35 s wird nichts gewaehlt.
      if (this.modality === "touch") {
        if (performance.now() - this.levelupOpenedAt < LEVELUP_TAP_GUARD_MS) return;
        if (!this.levelupOpen || !this.levelupData || this.levelupPicked >= 0) return;
        if (this.levelupTouchArmed !== idx) {
          this.levelupTouchArmed = idx;
          this.levelupLocalFocus = idx;
          this.levelupEl.querySelectorAll<HTMLElement>(".lf-lu-card").forEach((el) => {
            el.classList.toggle("is-focus", Number(el.dataset.index) === idx);
          });
          this.cb.onPlaySound("xp");
          return;
        }
        this.tryPickLevelup(idx);
        return;
      }
      this.tryPickLevelup(idx);
    };
    this.levelupEl.addEventListener("click", this.levelupClickHandler);

    // Eingabeart erkennen (Finger / Tastatur / Gamepad). Tastaturhinweise
    // erscheinen erst nach einer Tastatureingabe, auf Touchgeraeten nie.
    this.touchDevice = typeof navigator !== "undefined" && (
      navigator.maxTouchPoints > 0
      || (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches)
    );
    this.modality = this.touchDevice ? "touch" : "keyboard";
    this.root.classList.toggle("lf-touch", this.touchDevice);
    this.onKeyModality = () => {
      if (!this.touchDevice) this.setModality("keyboard");
    };
    this.onPointerModality = (ev: PointerEvent) => {
      if (ev.pointerType === "touch") this.setModality("touch");
      else if (!this.touchDevice) this.setModality("keyboard");
      else this.setModality("none");
    };
    this.onGamepadModality = () => this.setModality("gamepad");
    window.addEventListener("keydown", this.onKeyModality, true);
    window.addEventListener("pointerdown", this.onPointerModality, true);
    window.addEventListener("gamepadconnected", this.onGamepadModality);
  }

  get currentScreen(): FlowScreenName {
    return this.screen;
  }

  get currentModality(): InputModality {
    return this.modality;
  }

  setModality(m: InputModality): void {
    if (m === this.modality) return;
    this.modality = m;
    this.refreshHints();
    if (this.hintEl.classList.contains("is-on")) this.refreshControlHint();
  }

  private refreshHints(): void {
    if (this.screen !== "none") {
      const h = this.flow.querySelector<HTMLElement>(".lf-hint");
      if (h) h.innerHTML = hintHtml(this.screen, this.modality);
    }
    if (this.levelupOpen) {
      const h = this.levelupEl.querySelector<HTMLElement>(".lf-lu-hint");
      if (h) h.innerHTML = hintHtml("levelup", this.modality);
    }
  }

  /** K518: Szene abdunkeln (38 %) + leicht entsaettigen, 0,2 s ein/aus. */
  private syncBackdrop(): void {
    const on = this.backdropPause || this.levelupOpen || this.backdropChest;
    this.backdropEl.classList.toggle("is-on", on);
  }

  private hideAllScreens(): void {
    this.flow.className = "";
    this.flow.style.display = "none";
    this.flow.innerHTML = "";
  }

  private showFlowScreen(classes: string): void {
    this.flow.className = classes;
    this.flow.style.display = "flex";
  }

  hideBanner(): void {
    this.bannerLife = 0;
    this.bannerEl.style.opacity = "0";
  }

  showNone(): void {
    this.screen = "none";
    this.hideAllScreens();
  }

  showTitle(): void {
    this.hideBanner();
    this.backdropPause = false;
    this.syncBackdrop();
    this.screen = "title";
    this.titleFocus = 0;
    const meta = readMeta();
    const hasBest = meta.mira.runs > 0 || meta.kael.runs > 0;
    const bestHtml = hasBest
      ? `<div class="lf-title-best"><span>Mira: ${esc(metaLine(meta.mira))}</span><span>Kael: ${esc(metaLine(meta.kael))}</span></div>`
      : "";
    this.showFlowScreen("lf-screen lf-title-screen is-on");
    this.flow.innerHTML = `
      <div class="lf-title-fog"></div>
      <div class="lf-title-vignette"></div>
      <div class="lf-title-panel">
        <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">LANTERNFALL</span>
        ${wordmarkSvg()}
        <div class="lf-title-tag">Ein Licht in der letzten Nacht</div>
        ${bestHtml}
        <div class="lf-title-btns">
          <button type="button" class="lf-btn lf-primary is-focus" data-action="title-start" data-title-btn="0">Beginnen</button>
          <button type="button" class="lf-btn" data-action="title-settings" data-title-btn="1">Einstellungen</button>
        </div>
      </div>
      <div class="lf-title-foot"><div class="lf-hint">${hintHtml("title", this.modality)}</div></div>`;
  }

  setTitleFocus(index: number): void {
    this.titleFocus = index === 1 ? 1 : 0;
    const btns = this.flow.querySelectorAll<HTMLButtonElement>("[data-title-btn]");
    btns.forEach((b) => b.classList.toggle("is-focus", Number(b.dataset.titleBtn) === this.titleFocus));
  }

  getTitleFocus(): number {
    return this.titleFocus;
  }

  showCharSelect(cards: CharCardData[], selected: number): void {
    this.hideBanner();
    this.backdropPause = false;
    this.syncBackdrop();
    this.screen = "charselect";
    this.charIndex = selected;
    this.showFlowScreen("lf-screen lf-screen is-modal lf-char-screen is-on");
    const meta = readMeta();
    const cardsHtml = cards.map((c, i) => {
      const best = meta[c.id === "kael" ? "kael" : "mira"];
      return `
      <div class="lf-char-card${i === selected ? " is-sel" : ""}" data-action="char-pick" data-index="${i}" role="button" tabindex="0" aria-pressed="${i === selected}">
        <span class="lf-char-pick">Gewählt</span>
        <div class="lf-char-art"><img src="${c.portrait}" alt="${esc(c.name)}" draggable="false"></div>
        <div class="lf-char-body">
          <div class="lf-char-name">${esc(c.name)}</div>
          <div class="lf-char-title">${esc(c.title)}</div>
          <div class="lf-char-lead">${esc(c.lead)}</div>
          <div class="lf-char-traits">${c.traits.map((t) => `<span>${esc(t)}</span>`).join("")}</div>
          <div class="lf-char-start">${esc(c.start)}</div>
          <div class="lf-char-best">${esc(metaLine(best))}</div>
        </div>
      </div>`;
    }).join("");
    const sel = cards[Math.max(0, Math.min(cards.length - 1, selected))];
    this.flow.innerHTML = `
      <div class="lf-char-head">
        <span class="lf-kicker">Die letzte Laterne</span>
        <h1 class="lf-screen-title">CHARAKTER WÄHLEN</h1>
      </div>
      <div class="lf-char-cards">${cardsHtml}</div>
      <div class="lf-char-actions">
        <button type="button" class="lf-btn lf-primary" data-action="char-start">Mit ${esc(sel?.shortName ?? "Figur")} beginnen</button>
        <button type="button" class="lf-btn lf-ghost" data-action="char-back">Zurück</button>
      </div>
      <div class="lf-hint">${hintHtml("charselect", this.modality)}</div>`;
  }

  updateCharSelection(cards: CharCardData[], selected: number): void {
    if (this.screen !== "charselect") return;
    this.charIndex = selected;
    const cardEls = this.flow.querySelectorAll<HTMLElement>(".lf-char-card");
    cardEls.forEach((el, i) => {
      el.classList.toggle("is-sel", i === selected);
      el.setAttribute("aria-pressed", String(i === selected));
    });
    const sel = cards[Math.max(0, Math.min(cards.length - 1, selected))];
    const startBtn = this.flow.querySelector<HTMLButtonElement>('[data-action="char-start"]');
    if (startBtn && sel) startBtn.textContent = `Mit ${sel.shortName} beginnen`;
  }

  showPause(data: PauseData): void {
    this.hideBanner();
    this.backdropPause = true;
    this.syncBackdrop();
    this.screen = "pause";
    const w = data.weapons.map((x) => `${esc(x.name)} <b>Stufe ${x.level}</b>`).join(" · ") || "—";
    const p = data.passives.map((x) => `${esc(x.name)} <b>Stufe ${x.level}</b>`).join(" · ") || "—";
    this.showFlowScreen("lf-screen lf-pause-screen is-on");
    this.flow.innerHTML = `
      <div class="lf-pause-box">
        <span class="lf-kicker">Die Nacht hält inne</span>
        <h1 class="lf-screen-title">PAUSE</h1>
        <div class="lf-pause-stats">
          <span>Zeit<b>${esc(data.timeText)}</b></span>
          <span>Stufe<b>${data.level}</b></span>
          <span>Gegner<b>${data.kills}</b></span>
          <span>Leben<b>${Math.max(0, Math.round(data.hp))} / ${Math.round(data.maxHp)}</b></span>
        </div>
        <div class="lf-build">
          <div class="lf-build-row"><b>Waffen:</b><span>${w}</span></div>
          <div class="lf-build-row"><b>Gaben:</b><span>${p}</span></div>
        </div>
        <div class="lf-actions">
          <button type="button" class="lf-btn lf-primary" data-action="pause-resume">Weiter</button>
          <button type="button" class="lf-btn" data-action="pause-settings">Einstellungen</button>
          <button type="button" class="lf-btn lf-ghost" data-action="pause-title">Zum Titel</button>
        </div>
        <div class="lf-hint">${hintHtml("pause", this.modality)}</div>
      </div>`;
  }

  showResult(data: ResultData): void {
    this.hideBanner();
    this.backdropPause = false;
    this.syncBackdrop();
    this.screen = "result";
    const rows = data.rows.length > 0
      ? data.rows.map((r) => `
        <tr>
          <td><div class="lf-dmg-row">${iconImg(r.id, r.name)}<span class="nm">${esc(r.name)}${r.isEvolution ? "<em>Evolution</em>" : ""}</span></div></td>
          <td style="width:34%"><div class="lf-dmg-bar"><i style="width:${Math.max(2, Math.min(100, Math.round(r.pct)))}%"></i></div></td>
          <td class="num">${esc(r.damageText)}</td>
        </tr>`).join("")
      : `<tr><td>Kein Schaden</td><td></td><td class="num">0</td></tr>`;
    const tips = data.tips.map((t) => `<div>${esc(t)}</div>`).join("");
    const title = data.victory ? "DU HAST ÜBERLEBT" : "DIE LATERNE ERLISCHT";
    const sub = data.victory
      ? `${esc(data.characterName)} · Die Morgendämmerung ist da`
      : `${esc(data.characterName)} · Gefallen in der Nacht`;
    const embers = Array.from({ length: 12 }, (_, i) =>
      `<i style="left:${6 + i * 8}%;animation-delay:${(i * 0.47) % 4.2}s;animation-duration:${4 + (i % 3)}s"></i>`).join("");
    this.showFlowScreen(`lf-screen is-modal is-on lf-result-screen ${data.victory ? "lf-victory" : "lf-death"}`);
    this.flow.innerHTML = `
      <div class="lf-result-embers">${embers}</div>
      <div class="lf-result-box">
        <span class="lf-kicker">${data.victory ? "Sieg" : "Tod"}</span>
        <h1 class="lf-result-title">${title}</h1>
        <div class="lf-result-sub">${sub}</div>
        <div class="lf-result-stats">
          <div class="lf-result-stat"><div class="k">Zeit</div><div class="v">${esc(data.timeText)}</div></div>
          <div class="lf-result-stat"><div class="k">Gegner</div><div class="v">${data.kills}</div></div>
          <div class="lf-result-stat"><div class="k">Stufe</div><div class="v">${data.level}</div></div>
          <div class="lf-result-stat"><div class="k">Schaden</div><div class="v">${esc(data.totalDamageText)}</div></div>
        </div>
        <table class="lf-dmg-table">
          <thead><tr><th>Waffe</th><th></th><th class="num">Schaden</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="lf-result-tip"><b>Was beim nächsten Mal hilft</b>${tips}</div>
        <div class="lf-actions">
          <button type="button" class="lf-btn lf-primary" data-action="result-restart">Noch einmal</button>
          <button type="button" class="lf-btn lf-ghost" data-action="result-title">Zum Titel</button>
        </div>
        <div class="lf-hint">${hintHtml("result", this.modality)}</div>
      </div>`;
  }

  // ---------- Einstellungen ----------
  showSettings(from: "title" | "pause"): void {
    this.hideBanner();
    this.backdropPause = from === "pause";
    this.syncBackdrop();
    this.screen = "settings";
    this.settingsFrom = from;
    this.settingsRow = 0;
    this.settingsData = null;
    this.renderSettings();
  }

  private readSettings(): NonNullable<FlowUi["settingsData"]> {
    const o = getSettings();
    return {
      music: o.music, sfx: o.sfx, ambient: getAmbient(), shake: o.shake,
      damageNumbers: o.damageNumbers, fontSize: getUiPrefs().fontSize,
      haptics: getTouchPrefs().haptics, fps: o.fps,
    };
  }

  private pct(v: number): string {
    return `${Math.round(Math.max(0, Math.min(1, v)) * 100)} %`;
  }

  private renderSettings(): void {
    if (!this.settingsData) this.settingsData = this.readSettings();
    const d = this.settingsData;
    const fpsLabel = d.fps === FPS_30 ? "30" : d.fps === FPS_60 ? "60" : "Selbst";
    const row = (i: number, label: string, ctl: string): string => `
      <div class="lf-set-row${i === this.settingsRow ? " is-focus" : ""}" data-row="${i}">
        <span class="lf-set-label">${label}</span>
        <div class="lf-set-ctl">${ctl}</div>
      </div>`;
    const slider = (key: "music" | "sfx" | "ambient", val: number): string => `
      <button type="button" class="lf-step" data-step="${key}" data-dir="-1" aria-label="weniger">−</button>
      <input type="range" class="lf-range" min="0" max="100" step="10" value="${Math.round(val * 100)}"
        data-range="${key}" style="--lf-fill:${Math.round(val * 100)}%" aria-label="${key}">
      <button type="button" class="lf-step" data-step="${key}" data-dir="1" aria-label="mehr">+</button>
      <span class="lf-set-val" data-val="${key}">${this.pct(val)}</span>`;
    const seg = (key: string, opts: { val: string; label: string; on: boolean }[]): string => `
      <div class="lf-seg" data-seg="${key}">${opts.map((o) =>
        `<button type="button" class="${o.on ? "is-on" : ""}" data-segval="${o.val}" data-segkey="${key}">${o.label}</button>`).join("")}</div>`;
    this.showFlowScreen(this.settingsFrom === "pause" ? "lf-screen lf-pause-screen is-on" : "lf-screen is-modal is-on");
    this.flow.innerHTML = `
      <div class="lf-settings-box">
        <div class="lf-settings-head">
          <h1 class="lf-screen-title" style="font-size:clamp(22px,3.4vh,32px)">EINSTELLUNGEN</h1>
        </div>
        <div class="lf-settings-list">
          ${row(0, "Musik", slider("music", d.music))}
          ${row(1, "Effekte", slider("sfx", d.sfx))}
          ${row(2, "Umgebung", slider("ambient", d.ambient))}
          ${row(3, "Bildwackeln", seg("shake", [{ val: "1", label: "An", on: d.shake }, { val: "0", label: "Aus", on: !d.shake }]))}
          ${row(4, "Schadenszahlen", seg("damageNumbers", [
            { val: "0", label: "Aus", on: d.damageNumbers === false },
            { val: "little", label: "Wenig", on: d.damageNumbers === "little" },
            { val: "1", label: "Alle", on: d.damageNumbers === true },
          ]))}
          ${row(5, "Schriftgröße", seg("fontSize", [{ val: "normal", label: "Normal", on: d.fontSize === "normal" }, { val: "gross", label: "Groß", on: d.fontSize === "gross" }]))}
          ${row(6, "Vibration", seg("haptics", [{ val: "1", label: "An", on: d.haptics }, { val: "0", label: "Aus", on: !d.haptics }]))}
          ${row(7, "Bildrate", seg("fps", [
            { val: "30", label: "30", on: fpsLabel === "30" },
            { val: "60", label: "60", on: fpsLabel === "60" },
            { val: "auto", label: "Selbst", on: fpsLabel === "Selbst" },
          ]))}
          ${row(SETTINGS_BACK_ROW, "Fertig", `<button type="button" class="lf-btn lf-primary" style="min-width:140px" data-action="settings-back">Zurück</button>`)}
        </div>
        <div class="lf-hint">${hintHtml("settings", this.modality)}</div>
      </div>`;
    this.settingsData = this.readSettings();
  }

  private applySetting(key: string, value: string | number): void {
    const d = this.settingsData ?? this.readSettings();
    if (key === "music" || key === "sfx") {
      const v = typeof value === "number" ? Math.max(0, Math.min(1, value)) : Number(value) / 100;
      changeSetting(key, v);
    } else if (key === "ambient") {
      const v = typeof value === "number" ? Math.max(0, Math.min(1, value)) : Number(value) / 100;
      setAmbient(v);
    } else if (key === "shake") {
      changeSetting("shake", value === "1");
    } else if (key === "damageNumbers") {
      changeSetting("damageNumbers", value === "little" ? "little" : value === "1" ? true : false);
    } else if (key === "fontSize") {
      setFontSizePref(value === "gross" ? "gross" : "normal");
    } else if (key === "haptics") {
      setHapticsPref(value === "1");
    } else if (key === "fps") {
      changeSetting("fps", value === "30" ? FPS_30 : value === "60" ? FPS_60 : FPS_AUTO);
    }
    this.settingsData = this.readSettings();
    this.updateSettingsDom();
    this.cb.onPlaySound("xp");
  }

  private updateSettingsDom(): void {
    const d = this.settingsData;
    if (!d || this.screen !== "settings") return;
    const setSlider = (key: "music" | "sfx" | "ambient", val: number): void => {
      const p = Math.round(val * 100);
      const inp = this.flow.querySelector<HTMLInputElement>(`input[data-range="${key}"]`);
      if (inp) { inp.value = String(p); inp.style.setProperty("--lf-fill", `${p}%`); }
      const out = this.flow.querySelector<HTMLElement>(`[data-val="${key}"]`);
      if (out) out.textContent = this.pct(val);
    };
    setSlider("music", d.music);
    setSlider("sfx", d.sfx);
    setSlider("ambient", d.ambient);
    const setSeg = (key: string, active: string): void => {
      this.flow.querySelectorAll<HTMLButtonElement>(`[data-segkey="${key}"]`).forEach((b) => {
        b.classList.toggle("is-on", b.dataset.segval === active);
      });
    };
    setSeg("shake", d.shake ? "1" : "0");
    setSeg("damageNumbers", d.damageNumbers === "little" ? "little" : d.damageNumbers ? "1" : "0");
    setSeg("fontSize", d.fontSize);
    setSeg("haptics", d.haptics ? "1" : "0");
    setSeg("fps", d.fps === FPS_30 ? "30" : d.fps === FPS_60 ? "60" : "auto");
  }

  private focusSettingsRow(row: number): void {
    this.settingsRow = Math.max(0, Math.min(SETTINGS_ROWS - 1, row));
    this.flow.querySelectorAll<HTMLElement>(".lf-set-row").forEach((el) => {
      const on = Number(el.dataset.row) === this.settingsRow;
      el.classList.toggle("is-focus", on);
      if (on) el.scrollIntoView({ block: "nearest" });
    });
  }

  /** Tastatur/Gamepad im Einstellungsbildschirm. Rückgabe: true = verarbeitet. */
  settingsKey(key: string): boolean {
    if (this.screen !== "settings") return false;
    const d = this.settingsData ?? this.readSettings();
    if (key === "ArrowUp" || key === "w" || key === "W") {
      this.focusSettingsRow(this.settingsRow - 1);
      this.cb.onPlaySound("xp");
      return true;
    }
    if (key === "ArrowDown" || key === "s" || key === "S") {
      this.focusSettingsRow(this.settingsRow + 1);
      this.cb.onPlaySound("xp");
      return true;
    }
    const dir = key === "ArrowLeft" || key === "a" || key === "A" ? -1
      : key === "ArrowRight" || key === "d" || key === "D" ? 1 : 0;
    const confirm = key === "Enter" || key === " ";
    if (this.settingsRow === SETTINGS_BACK_ROW) {
      if (confirm) this.cb.onSettingsBack();
      return true;
    }
    if (!dir && !confirm) return false;
    const view: SettingsView = {
      music: d.music, sfx: d.sfx, ambient: d.ambient, shake: d.shake,
      damageNumbers: d.damageNumbers, fontSize: d.fontSize, haptics: d.haptics, fps: d.fps,
    };
    const change = stepSettingRow(view, this.settingsRow, dir);
    if (!change) return true;
    if (change.key === "damageNumbers") {
      this.applySetting("damageNumbers", change.value === "little" ? "little" : change.value ? "1" : "0");
    } else if (change.key === "shake" || change.key === "haptics") {
      this.applySetting(change.key, change.value ? "1" : "0");
    } else if (change.key === "fps") {
      this.applySetting("fps", change.value === FPS_30 ? "30" : change.value === FPS_60 ? "60" : "auto");
    } else {
      this.applySetting(change.key, change.value as string | number);
    }
    return true;
  }

  settingsWheel(delta: number): void {
    if (this.screen !== "settings") return;
    if (delta > 0) this.settingsKey("ArrowDown"); else this.settingsKey("ArrowUp");
  }

  // ---------- Level-up ----------
  updateLevelup(data: LevelupData | null): void {
    if (!data || data.cards.length === 0) {
      if (this.levelupOpen) {
        this.levelupOpen = false;
        this.levelupTouchArmed = -1;
        this.levelupEl.classList.remove("is-on");
        this.pauseBtn.classList.remove("is-off");
        this.levelupEl.innerHTML = "";
        this.levelupData = null;
        this.levelupPicked = -1;
        this.levelupSig = "";
        this.syncBackdrop();
      }
      return;
    }
    const panelKey = `${data.level}|${data.hintLines.join(",")}|${data.cards.map((c) => `${c.index}:${c.name}`).join(",")}`;
    const fresh = !this.levelupOpen || panelKey !== this.levelupPanelKey;
    if (fresh) {
      // Neues Angebot (auch direkt nach gestautem Level-up): Tippschutz und
      // Auswahl-Zustand neu starten.
      this.levelupOpen = true;
      this.levelupPanelKey = panelKey;
      this.levelupOpenedAt = performance.now();
      this.levelupLocalFocus = data.focusIndex;
      this.levelupLastExternalFocus = data.focusIndex;
      this.levelupPicked = -1;
      this.levelupTouchArmed = -1;
      this.levelupSig = "";
      this.levelupEl.classList.add("is-on");
      this.pauseBtn.classList.add("is-off");
      this.syncBackdrop();
    }
    // main.ts (Tastatur) verschiebt focusIndex — uebernehmen, wenn er sich aendert
    if (data.focusIndex !== this.levelupLastExternalFocus) {
      this.levelupLastExternalFocus = data.focusIndex;
      this.levelupLocalFocus = data.focusIndex;
    }
    this.levelupData = data;
    const focus = this.levelupLocalFocus;
    const left = Math.max(0, Math.ceil(data.timeout - data.elapsed));
    // Signatur: nur neu aufbauen, wenn sich Angebote/Stufe/Timer-Sekunde aendern.
    // (Kein DOM-Neubau je Frame — sonst ginge ein Tipp zwischen down und click verloren.)
    let sig = `${data.level}|${left}|${data.hintLines.join(",")}|${this.levelupPicked}|${focus}`;
    for (const c of data.cards) {
      sig += `|${c.index}:${c.iconId}:${c.name}:${c.levelText}:${c.desc}:${c.isEvo}:${c.evoHint ?? ""}`;
    }
    if (sig === this.levelupSig) return;
    this.levelupSig = sig;
    const cards = data.cards.map((c) => `
      <button type="button" class="lf-lu-card${c.isEvo ? " is-evo" : ""}${c.index === focus ? " is-focus" : ""}${c.index === this.levelupPicked ? " is-picked" : ""}"
        data-index="${c.index}" aria-label="${esc(c.name)}: ${esc(c.desc)}">
        <span class="lf-lu-icon">${iconImg(c.iconId, c.name)}</span>
        <span class="lf-lu-name">${esc(c.name)}</span>
        <span class="lf-lu-sub">${esc(c.levelText)}</span>
        <span class="lf-lu-desc">${esc(c.desc)}</span>
        <span class="lf-lu-evo${c.evoHint ? "" : " is-dim"}"><span>${c.evoHint ? esc(c.evoHint) : "Keine Evolution möglich"}</span></span>
      </button>`).join("");
    const hints = data.hintLines.length > 0
      ? `<div style="font-family:var(--lf-font-display);font-size:16px;letter-spacing:.12em;text-transform:uppercase;color:#ffcf8e;margin-bottom:8px">${esc(data.hintLines.join(" · "))}</div>`
      : "";
    this.levelupEl.innerHTML = `
      <div class="lf-lu-wrap">
        <div class="lf-lu-head">
          <h2>Wähle deine Gabe</h2>
          <span class="lf-lu-level">Stufe ${data.level}</span>
        </div>
        ${hints}
        <div class="lf-lu-cards">${cards}</div>
        <div class="lf-lu-hint">${hintHtml("levelup", this.modality)}</div>
        <div class="lf-lu-timer">Automatische Wahl in ${left} s</div>
      </div>`;
  }

  private tryPickLevelup(index: number): void {
    if (!this.levelupOpen || !this.levelupData) return;
    if (performance.now() - this.levelupOpenedAt < LEVELUP_TAP_GUARD_MS) return;
    if (this.levelupPicked >= 0) return;
    if (index < 0 || index >= this.levelupData.cards.length) return;
    this.levelupPicked = index;
    this.levelupEl.querySelectorAll<HTMLElement>(".lf-lu-card").forEach((el) => {
      el.classList.toggle("is-picked", Number(el.dataset.index) === index);
    });
    this.cb.onPlaySound("powerup");
    this.cb.onPickLevelUp(index);
  }

  levelupMoveFocus(delta: number): void {
    if (!this.levelupOpen || !this.levelupData) return;
    const n = this.levelupData.cards.length;
    if (n <= 0) return;
    this.levelupLocalFocus = (this.levelupLocalFocus + delta + n) % n;
    this.levelupEl.querySelectorAll<HTMLElement>(".lf-lu-card").forEach((el) => {
      el.classList.toggle("is-focus", Number(el.dataset.index) === this.levelupLocalFocus);
    });
    this.cb.onPlaySound("xp");
  }

  levelupConfirm(): void {
    if (!this.levelupOpen) return;
    this.tryPickLevelup(this.levelupLocalFocus);
  }

  isLevelupOpen(): boolean {
    return this.levelupOpen;
  }

  // ---------- Truhe / Banner / Steuerhinweis ----------
  showChest(data: ChestData, seconds = 2.2): void {
    this.chestEl.innerHTML = `
      <div class="lf-kicker">${data.evolution ? "Evolution" : "Truhe geöffnet"}</div>
      <div class="lf-chest-title">${esc(data.title)}</div>
      <div class="lf-chest-reward">
        <img src="${iconUrl(data.iconId)}" alt="" draggable="false">
        <div><div class="nm">${esc(data.name)}</div><div class="ef">${esc(data.effect)}</div></div>
      </div>`;
    this.chestEl.classList.remove("is-on");
    // Reflow, damit die Einblend-Animation neu startet
    void this.chestEl.offsetWidth;
    this.chestEl.classList.add("is-on");
    this.backdropChest = true;
    this.syncBackdrop();
    if (this.chestTimer) clearTimeout(this.chestTimer);
    this.chestTimer = window.setTimeout(() => {
      this.chestEl.classList.remove("is-on");
      this.chestTimer = 0;
      this.backdropChest = false;
      this.syncBackdrop();
    }, Math.max(600, seconds * 1000));
  }

  hideChest(): void {
    if (this.chestTimer) clearTimeout(this.chestTimer);
    this.chestTimer = 0;
    this.chestEl.classList.remove("is-on");
    this.backdropChest = false;
    this.syncBackdrop();
  }

  showBanner(text: string, life = 1.6): void {
    this.bannerEl.textContent = text;
    this.bannerEl.style.opacity = "1";
    this.bannerLife = life;
  }

  showControlHint(on: boolean): void {
    this.hintEl.classList.toggle("is-on", on);
    if (on) this.refreshControlHint();
  }

  hideControlHint(): void {
    this.hintEl.classList.remove("is-on");
  }

  refreshControlHint(): void {
    const m = this.modality;
    if (m === "gamepad") this.hintEl.innerHTML = "<b>Stick</b>: Laufen · <b>Start</b>: Pause";
    else if (m === "touch") this.hintEl.innerHTML = "<b>Ziehen</b>: Laufen · <b>Pause</b> unten rechts";
    else if (m === "keyboard") this.hintEl.innerHTML = "<b>WASD</b> oder <b>Pfeile</b>: Laufen · <b>Esc</b>: Pause";
    else this.hintEl.innerHTML = "";
  }

  /** Wird einmal je Frame von GameFlow.update aufgerufen. */
  update(dt: number): void {
    if (this.bannerLife > 0) {
      this.bannerLife -= dt;
      if (this.bannerLife <= 0) this.bannerEl.style.opacity = "0";
    }
  }

  private handleClick(ev: Event): void {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    const stepBtn = target.closest<HTMLElement>("[data-step]");
    if (stepBtn) {
      const key = stepBtn.dataset.step!;
      const dir = Number(stepBtn.dataset.dir) || 1;
      const d = this.settingsData ?? this.readSettings();
      const cur = key === "music" ? d.music : key === "sfx" ? d.sfx : d.ambient;
      this.applySetting(key, Math.round((cur + dir * 0.1) * 10) / 10);
      return;
    }
    const segBtn = target.closest<HTMLElement>("[data-segkey]");
    if (segBtn) {
      this.applySetting(segBtn.dataset.segkey!, segBtn.dataset.segval ?? "");
      return;
    }
    const rowEl = target.closest<HTMLElement>(".lf-set-row");
    if (rowEl && this.screen === "settings") {
      const r = Number(rowEl.dataset.row);
      if (Number.isFinite(r) && r !== this.settingsRow) this.focusSettingsRow(r);
    }
    const actionEl = target.closest<HTMLElement>("[data-action]");
    if (!actionEl) return;
    const action = actionEl.dataset.action ?? "";
    if (action === "char-pick") {
      const idx = Number(actionEl.dataset.index);
      if (Number.isFinite(idx)) {
        if (idx === this.charIndex) return;
        this.cb.onPlaySound("xp");
        this.cb.onSelectChar(idx);
      }
      return;
    }
    this.cb.onPlaySound("xp");
    switch (action) {
      case "title-start": this.cb.onTitleStart(); break;
      case "title-settings": this.cb.onOpenSettings("title"); break;
      case "char-start": this.cb.onStartRun(); break;
      case "char-back": this.cb.onGoTitle(); break;
      case "pause-open": this.cb.onPause(); break;
      case "pause-resume": this.cb.onResume(); break;
      case "pause-settings": this.cb.onOpenSettings("pause"); break;
      case "pause-title": this.cb.onGoTitle(); break;
      case "settings-back": this.cb.onSettingsBack(); break;
      case "result-restart": this.cb.onRestart(); break;
      case "result-title": this.cb.onGoTitle(); break;
      default: break;
    }
  }

  private handleInput(ev: Event): void {
    const inp = ev.target as HTMLInputElement | null;
    if (!inp || inp.tagName !== "INPUT") return;
    const key = inp.dataset.range;
    if (!key) return;
    const val = Number(inp.value);
    if (!Number.isFinite(val)) return;
    inp.style.setProperty("--lf-fill", `${val}%`);
    const out = this.flow.querySelector<HTMLElement>(`[data-val="${key}"]`);
    if (out) out.textContent = `${val} %`;
    const d = this.settingsData ?? this.readSettings();
    if (key === "music") this.applySetting("music", val / 100);
    else if (key === "sfx") this.applySetting("sfx", val / 100);
    else if (key === "ambient") this.applySetting("ambient", val / 100);
    else void d;
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyModality, true);
    window.removeEventListener("pointerdown", this.onPointerModality, true);
    window.removeEventListener("gamepadconnected", this.onGamepadModality);
    this.root.removeEventListener("click", this.rootClickHandler);
    this.root.removeEventListener("input", this.rootInputHandler);
    this.root.removeEventListener("pointerover", this.rootPointerOverHandler);
    this.levelupEl.removeEventListener("click", this.levelupClickHandler);
    if (this.chestTimer) clearTimeout(this.chestTimer);
    this.backdropEl.remove();
    this.root.remove();
  }
}
