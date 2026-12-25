/**
 * m11-ui-hud-core (T3-Vorbereitung, Muster m11-ui-pure-contract): Run-HUD als
 * framework-freier, reiner Kern. Kein Phaser-, kein Szenen-, kein GFX-Import —
 * der v2-Renderer (Three.js) kann diese Funktionen unveraendert uebernehmen.
 *
 * Quelle war src/scenes/UI.ts (1432 Zeilen, K1-Bestandsaufnahme in
 * docs/lanes/m11-ui-hud-core.md): die dort bereits reinen Funktionen
 * (crispFillWidth, bossBarGeometry, bossNamePlateRect, hudAnchorBoxes) und
 * Konstanten sind hier 1:1 gespiegelt (Werte aus der gemessenen 640x360-
 * Referenz). UI.ts bleibt bis zum Merge die Laufzeit-SSOT; der duenne Adapter
 * (src/ui/hud.ts, K4) baut seine Darstellung aus DIESEM Kern.
 *
 * Erlaubte Imports (Audit-Regel wie m11-ui-pure-contract): src/logic/**,
 * src/data/** (rein) und resolveScale aus src/audio/options.ts (framework-frei,
 * nur gelesen — Skalierung ist Viewport-Sache, nicht HUD-Geometrie).
 */
import { hudSideMargin, hudTopMargin, type SafeAreaInsets } from "../logic/safearea";
import { isEvolutionWeapon } from "../data/weaponIds";
import { resolveScale } from "../audio/options";

/** Skalierung (AUTO/feste Stufe) — reine Funktion aus der Options-Logik. */
export { resolveScale };

/**
 * M10-hud-wide-anchor: HUD-Anker-Konstanten (Spielpixel), gespiegelt aus
 * src/scenes/UI.ts (K1.1). Safe-Area-Rand: links/rechts 5 px, oben 1 px,
 * unten 7 px. Die Icon-Reihe sitzt 11 px rechts der HP-Leiste; der Evo-Hinweis
 * 13 px hinter der vollen Icon-Reihe.
 */
export const HUD_MARGIN_X = 5;
export const HUD_TOP_Y = 1;
export const HUD_HP_X = HUD_MARGIN_X;
export const HUD_HP_W = 106;
export const HUD_ICONS_X = HUD_HP_X + HUD_HP_W + 11; // 122
export const HUD_ICON_PITCH = 17;
export const HUD_MAX_ICONS = 12;
/** 13 px hinter dem Ende der vollen Icon-Reihe (Referenz: x=330). */
export const HUD_EVO_HINT_X = HUD_ICONS_X + (HUD_MAX_ICONS - 1) * HUD_ICON_PITCH + 8 + 13; // 330
/** Feste HP-Fuellbreite (Spielpixel) der HUD-Leiste. */
export const HUD_HP_FILL_W = 82;

/**
 * Banner-Timing (Vorgabe 4b, K1.4): kurz einblenden, 2,4 s halten, ausblenden.
 * BANNER_TOTAL_MS = Ein+Halten+Aus; danach ist das Banner unsichtbar.
 */
export const BANNER_FADE_IN_MS = 120;
export const BANNER_HOLD_MS = 2400;
export const BANNER_FADE_OUT_MS = 380;
export const BANNER_TOTAL_MS = BANNER_FADE_IN_MS + BANNER_HOLD_MS + BANNER_FADE_OUT_MS;

/** Alpha der Textband-Platte (= Alpha der Boss-Leiste, K1.4). */
export const BOSS_NAME_PLATE_ALPHA = 0.95;

export interface AnchorBox { x: number; y: number; w: number; h: number }

export interface HudAnchorInput {
  /** Textbreiten worst case in Zeichen (Glyph = 6 px). */
  levelChars?: number;
  timerChars?: number;
  killChars?: number;
  evoHintChars?: number;
  iconCount?: number;
}

/**
 * m10-xp-hud-crisp: Fuellbreite als GANZZAHLIGE Spielpixel — keine fraktionale
 * Kante (1-px-Basis + ganzzahliger Scale im Draw-Pfad).
 */
export function crispFillWidth(baseW: number, ratio: number): number {
  const r = Math.max(0, Math.min(1, ratio));
  return Math.max(0, Math.round(r * baseW));
}

export interface BossBarGeom {
  barW: number;
  left: number;
  fillX: number;
  fillW: number;
  segXs: number[];
  capXs: number[];
}

/**
 * m10-xp-hud-crisp: reine Boss-Leisten-Geometrie (ganzzahlige Spielpixel).
 * Je Segment gerundet, barW/fill/caps ganzzahlig.
 */
export function bossBarGeometry(viewWidth: number): BossBarGeom {
  const barW = Math.round(Math.min(236, Math.max(1, viewWidth - 48)));
  const left = Math.round(viewWidth / 2 - barW / 2);
  const segXs: number[] = [];
  for (let i = 1; i < 9; i++) segXs.push(Math.round(left + 4 + (i * (barW - 8)) / 9));
  return {
    barW,
    left,
    fillX: left + 4,
    fillW: barW - 8,
    segXs,
    capXs: [Math.round(left - 5), Math.round(left + barW - 5)],
  };
}

/**
 * m10-boss-name-legibility: Textband-Platte hinter dem Boss-Namen. Bar-Anker
 * y=46 (Origin 0,0.5) -> Leistenoberkante 40; Platte schliesst bündig oben an
 * (28..40), das Textband (y 33..40) liegt vollstaendig in der Platte.
 */
export function bossNamePlateRect(viewWidth: number): AnchorBox {
  const g = bossBarGeometry(viewWidth);
  return { x: g.left, y: 28, w: g.barW, h: 12 };
}

/**
 * M10-hud-wide-anchor: reine Anker-Geometrie des HUD-Topstreifens (gespiegelt
 * aus UI.ts, in tests/hud-core.test.ts gegen den Safe-Area-Rand je Format
 * geprueft). Alle Werte ganzzahlige Spielpixel.
 */
export function hudAnchorBoxes(width: number, height: number, input: HudAnchorInput = {},
  safe?: Partial<SafeAreaInsets>): Record<string, AnchorBox> {
  void height;
  const levelChars = input.levelChars ?? 5;   // "LV 40"
  const timerChars = input.timerChars ?? 5;   // "00:00"
  const killChars = input.killChars ?? 10;    // "KILL 99999"
  const evoHintChars = input.evoHintChars ?? 20; // "EVOLUTION BEREIT (2)"
  const iconCount = Math.max(0, Math.min(HUD_MAX_ICONS, input.iconCount ?? HUD_MAX_ICONS));
  const glyph = (chars: number): number => chars * 6;
  const mLeft = hudSideMargin(HUD_MARGIN_X, safe?.left ?? 0, width);
  const mRight = hudSideMargin(HUD_MARGIN_X, safe?.right ?? 0, width);
  const topY = hudTopMargin(HUD_TOP_Y, safe?.top ?? 0);
  const topOff = topY - HUD_TOP_Y;
  const iconShift = mLeft - HUD_MARGIN_X;
  return {
    level: { x: mLeft, y: topY, w: glyph(levelChars), h: 7 },
    timer: { x: Math.round(width / 2 - glyph(timerChars) / 2), y: topY, w: glyph(timerChars), h: 7 },
    kills: { x: width - mRight - glyph(killChars), y: topY, w: glyph(killChars), h: 7 },
    hp: { x: mLeft, y: 15 + topOff, w: HUD_HP_W, h: 9 },
    xp: { x: mLeft, y: 8 + topOff, w: width - mLeft - mRight, h: 4 },
    "iconrow-bg": { x: HUD_ICONS_X + iconShift - 8, y: 13 + topOff, w: iconCount === 0 ? 0 : 8 + iconCount * HUD_ICON_PITCH, h: 19 },
    icons: { x: HUD_ICONS_X + iconShift, y: 15 + topOff, w: iconCount === 0 ? 0 : (iconCount - 1) * HUD_ICON_PITCH + 16, h: 16 },
    "evo-hint": { x: HUD_EVO_HINT_X + iconShift, y: 15 + topOff, w: glyph(evoHintChars), h: 15 },
  };
}

// ---------------------------------------------------------------------------
// HUD-Zustand -> Texte/Farben/Slots (reine Darstellungsdaten, K1.2/K1.3)
// ---------------------------------------------------------------------------

/** Strukturkontrakt (kein Import aus src/scenes/Run — dort liegt Phaser). */
export interface HudSlotItem {
  id: string;
  level: number;
  /** Cooldown 0..1 (1 = bereit). v1-HUD zeigt keinen Cooldown (K1.3). */
  cooldownRatio?: number;
}

export interface HudCoreState {
  time: number;
  level: number;
  kills: number;
  xpRatio: number;
  hp: number;
  maxHp: number;
  weapons: HudSlotItem[];
  passives: HudSlotItem[];
  /** Bereite Evolutionen fuer den HUD-Hinweis (K1.3); fehlt -> keine Zeilen. */
  evolutionReady?: EvoReadyItem[];
}

/** Evo-Hinweis-Zeilen (max. 2, Spiegel von hudEvolutionHint in UI.ts, K1.3). */
export function hudEvoHintLines(ready: EvoReadyItem[] | undefined): string[] {
  if (!ready || ready.length === 0) return [];
  if (ready.length === 1) return ["EVOLUTION BEREIT", ready[0].name.toUpperCase()];
  return [`EVOLUTION BEREIT (${ready.length})`, `U.A. ${ready[0].name.toUpperCase()}`];
}

/** Ein HUD-Icon-Slot in Reihenfolge der Icon-Reihe (Waffen, dann Powerups). */
export interface HudSlot {
  kind: "weapon" | "passive" | "evolution";
  id: string;
  level: number;
  /** Textur-Key im Format `icon_{weapon|passive|evo}_{id}` (Spiegel von
   * src/gfx/icons.ts iconTextureKey — jene Datei importiert Phaser). */
  textureKey: string;
  /** 0..1, 1 = bereit (v1-Adapter ignoriert das Feld, K1.3). */
  cooldownRatio: number;
}

/** Icon-Textur-Key (Format wie src/gfx/icons.ts iconTextureKey, phaser-frei). */
export function hudIconTextureKey(kind: "weapon" | "passive" | "evolution", id: string): string {
  const prefix = kind === "evolution" ? "evo" : kind;
  return `icon_${prefix}_${id}`;
}

/**
 * Icon-Reihenfolge (K1.3): erst Waffen (evolvierte als kind "evolution"),
 * dann Passives; max. HUD_MAX_ICONS Slots; leere Slots fallen raus.
 */
export function hudIconSlots(state: Pick<HudCoreState, "weapons" | "passives">,
  maxIcons: number = HUD_MAX_ICONS): HudSlot[] {
  const slots: HudSlot[] = [
    ...state.weapons.map((w): HudSlot => ({
      kind: isEvolutionWeapon(w.id) ? "evolution" : "weapon",
      id: w.id,
      level: w.level,
      textureKey: hudIconTextureKey(isEvolutionWeapon(w.id) ? "evolution" : "weapon", w.id),
      cooldownRatio: w.cooldownRatio === undefined ? 1 : w.cooldownRatio,
    })),
    ...state.passives.map((p): HudSlot => ({
      kind: "passive",
      id: p.id,
      level: p.level,
      textureKey: hudIconTextureKey("passive", p.id),
      cooldownRatio: p.cooldownRatio === undefined ? 1 : p.cooldownRatio,
    })),
  ];
  return slots.slice(0, Math.max(0, maxIcons));
}

/** Obere HUD-Zeile als reine Texte (K1.2): "LV n", "MM:SS", "KILL n". */
export function hudTopLineTexts(state: Pick<HudCoreState, "time" | "level" | "kills">): {
  level: string;
  timer: string;
  kills: string;
} {
  const total = Math.max(0, Math.floor(state.time));
  const mm = String(Math.floor(total / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return {
    level: `LV ${state.level}`,
    timer: `${mm}:${ss}`,
    kills: `KILL ${state.kills}`,
  };
}

/** Ratio der XP-Leiste (0.001-Floor wie refreshHud, nie ganz leer zeichnen). */
export function hudXpRatio(ratio: number): number {
  return Math.max(0.001, ratio);
}

export type HudHpColorName = "hotRed" | "amber" | "crimson";

/** HP-Fuellfarbe nach Schwellen (K1.2): <0.3 hotRed, <0.6 amber, sonst crimson. */
export function hudHpColor(hpRatio: number): HudHpColorName {
  return hpRatio < 0.3 ? "hotRed" : hpRatio < 0.6 ? "amber" : "crimson";
}

/** Geclampte HP-Ratio (hp/maxHp, maxHp min. 1 — wie refreshHud). */
export function hudHpRatio(hp: number, maxHp: number): number {
  return Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
}

/** Bereite Evolutionen (nur Name benoetigt) als strukturierter Input. */
export interface EvoReadyItem { name: string }

/** Boss-Leisten-Fuellbreite (ganzzahlig, 0.001-Floor wie refreshBoss). */
export function bossFillWidth(viewWidth: number, ratio: number): number {
  return crispFillWidth(bossBarGeometry(viewWidth).fillW, Math.max(0.001, ratio));
}

// ---------------------------------------------------------------------------
// Banner: reines Timing + Texte (K1.4)
// ---------------------------------------------------------------------------

export interface BannerEvent {
  kind: "bossSpawn" | "bossDefeated" | "evolution" | "bossPhase" | "dawn";
  name?: string;
  /** Nur bossSpawn/bossPhase: Boss-Index (5 = Der Hohe Koenig). */
  index?: number;
  /** Nur bossPhase: Phase 1..3. */
  phase?: number;
}

export interface BannerView {
  title: string;
  sub: string;
  /** Farbname-Semantik; der Adapter mappt auf die Palette (amber/lantern). */
  colorName: "amber" | "lantern";
}

/** Ereignis -> Banner-Texte (1:1 aus UI.ts onBossBanner/onBossDefeated/...). */
export function bannerForEvent(event: BannerEvent): BannerView | null {
  switch (event.kind) {
    case "bossSpawn":
      return event.index === 5
        ? { title: "DER HOHE KÖNIG", sub: "3 PHASEN - SIEG BEI SEINEM TOD", colorName: "amber" }
        : { title: (event.name ?? "BOSS").toUpperCase(), sub: "EIN BOSS ERWACHT", colorName: "amber" };
    case "bossDefeated":
      return { title: `${(event.name ?? "BOSS").toUpperCase()} BESIEGT`, sub: "EINE TRUHE ERSCHEINT", colorName: "amber" };
    case "evolution":
      return { title: "EVOLUTION", sub: (event.name ?? "").toUpperCase(), colorName: "lantern" };
    case "bossPhase":
      if (event.index !== 5) return null;
      return {
        title: `PHASE ${event.phase}`,
        sub: event.phase === 3 ? "DER KÖNIG BRENNT" : "NEUE ANGRIFFE",
        colorName: "amber",
      };
    case "dawn":
      return { title: "MORGENDÄMMERUNG", sub: "DU HAST ÜBERLEBT", colorName: "lantern" };
  }
}

export interface BannerFrame {
  /** Alpha 0..1 (Quad.Out beim Einblenden, linear beim Ausblenden). */
  alpha: number;
  /** Vertikaler Offset in px: −6 (unsichtbar) -> 0 (Ruhelage) -> −6. */
  y: number;
  visible: boolean;
}

/**
 * Reine Banner-Fade-Kette (Spiegel von showBanner, K1.4): msSinceShow=0 startet
 * den Fade-In (Quad.Out 120 ms), BANNER_FADE_IN_MS spaeter beginnt der Hold,
 * nach BANNER_HOLD_MS der Fade-Out (380 ms), danach unsichtbar (alpha 0).
 * Ein erneutes showBanner startet die Kette bei 0 (Tweens werden gekillt).
 */
export function bannerFrame(msSinceShow: number): BannerFrame {
  const t = Math.max(0, msSinceShow);
  if (t <= 0) return { alpha: 0, y: -6, visible: false };
  if (t < BANNER_FADE_IN_MS) {
    const p = t / BANNER_FADE_IN_MS;
    const eased = 1 - (1 - p) * (1 - p); // Quad.Out
    return { alpha: eased, y: -6 * (1 - eased), visible: true };
  }
  const holdEnd = BANNER_FADE_IN_MS + BANNER_HOLD_MS;
  if (t < holdEnd) return { alpha: 1, y: 0, visible: true };
  const outEnd = holdEnd + BANNER_FADE_OUT_MS;
  if (t < outEnd) {
    const p = (t - holdEnd) / BANNER_FADE_OUT_MS;
    return { alpha: 1 - p, y: -6 * p, visible: true };
  }
  return { alpha: 0, y: -6, visible: false };
}
