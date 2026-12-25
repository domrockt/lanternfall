/**
 * m11-ui-hud-core K4: duenner Adapter hud-core-Zustand -> konkrete
 * Darstellung. Weiterhin framework-frei (kein Phaser): liefert Paletten-
 * Indizes, Textur-Keys, Fuellbreiten und Boxen — der v1-Draw-Pfad bleibt in
 * src/scenes/UI.ts (unangetastet, fremder Bereich; Begruendung in
 * docs/lanes/m11-ui-hud-core.md K4), der v2-Renderer (Three.js) konsumiert
 * dieses ViewModel direkt.
 *
 * Farb-/Geometrie-Werte stammen aussschliesslich aus src/ui/hud-core.ts und
 * src/palette.ts — hier wird nichts neu berechnet, nur gemappt.
 */
import { C, PAL } from "../palette";
import type { AnchorBox, BannerEvent, HudCoreState, HudSlot } from "./hud-core";
import {
  BOSS_NAME_PLATE_ALPHA,
  BANNER_FADE_IN_MS,
  BANNER_HOLD_MS,
  BANNER_FADE_OUT_MS,
  bannerForEvent,
  bannerFrame,
  bossBarGeometry,
  bossFillWidth,
  bossNamePlateRect,
  crispFillWidth,
  HUD_HP_FILL_W,
  HUD_MAX_ICONS,
  hudAnchorBoxes,
  hudEvoHintLines,
  hudHpColor,
  hudHpRatio,
  hudIconSlots,
  hudTopLineTexts,
  hudXpRatio,
} from "./hud-core";

/** Rechteck wie UI-Rects (Spielpixel). */
export interface Rect { x: number; y: number; w: number; h: number }

/** Topstreifen-Block: eine konkrete Darstellungseinheit. */
export interface HudBlock extends Rect {
  colorIndex: number;
  /** Alpha (Topstreifen 0.82, Fuellungen 1.0). */
  alpha: number;
}

export interface HudViewModel {
  /** Streifen-BG hinter der oberen HUD-Zeile. */
  strip: HudBlock;
  /** Obere Zeile: Text + Anker + Palettenfarbe. */
  top: {
    level: { text: string; box: AnchorBox; colorIndex: number; origin: "left" };
    timer: { text: string; box: AnchorBox; colorIndex: number; origin: "center" };
    kills: { text: string; box: AnchorBox; colorIndex: number; origin: "right" };
  };
  xp: {
    bg: AnchorBox;
    /** 1-px-Basis + ganzzahliger Scale: Draw-Pfad skaliert auf fillW. */
    fill: { x: number; y: number; baseW: number; fillW: number; colorIndex: number };
  };
  hp: {
    box: AnchorBox;
    label: { x: number; y: number };
    fill: { x: number; y: number; baseW: number; fillW: number; colorIndex: number };
  };
  /** Icon-Reihe in hud-core-Reihenfolge (Waffen -> Powerups, max. 12). */
  slots: HudSlot[];
  iconRow: { bg: AnchorBox; icons: AnchorBox };
  /** Evo-Hinweis: bis zu 2 Zeilen, leer = keine Zeile sichtbar. */
  evoHint: { lines: string[]; box: AnchorBox; colorIndex: number };
  /** Rohwerte fuer die DOM-HUD-Fassung (3D-Menues, additiv). */
  stats: { hp: number; maxHp: number; xpRatio: number; level: number; kills: number; time: number };
}

export interface BossHudInfo {
  name: string;
  phase: number;
  ratio: number;
  /** Palettenindex der Boss-HP-Farbe (BossSystem-Berechnung). */
  color: number;
}

export interface BossViewModel {
  plate: { box: AnchorBox; alpha: number; colorIndex: number };
  bar: { box: Rect; colorIndex: number; strokeIndex: number };
  fill: { x: number; y: number; baseW: number; fillW: number; colorIndex: number };
  shadow: { x: number; y: number; w: number; h: number; colorIndex: number };
  name: { text: string; x: number; y: number; colorIndex: number };
  phase: { text: string; x: number; y: number; colorIndex: number };
  /** Segment-Trenner und Kappen-Aenderpunkte (ganzzahlige x). */
  segments: number[];
  caps: number[];
}

export interface BannerViewModel {
  title: string;
  sub: string;
  colorIndex: number;
  /** rect = vom Aufrufer uebergeben (v1: bossHudRects(width).banner). */
  rect: Rect;
  titleY: number;
  subY: number;
  frame: { alpha: number; y: number; visible: boolean };
}

/** HP-/XP-Konvention: 1-px-Innenrand links oben (K1.2). */
const XP_INSET = 1;

/**
 * HUD-Zustand -> konkretes ViewModel der oberen Leiste (Spiegel des
 * create()/refreshHud()-Draw-Pfads, aber ohne Phaser-Objekte).
 */
export function hudViewModel(
  width: number,
  height: number,
  state: HudCoreState,
  safe?: Parameters<typeof hudAnchorBoxes>[3],
): HudViewModel {
  const boxes = hudAnchorBoxes(width, height, {
    iconCount: Math.min(HUD_MAX_ICONS, state.weapons.length + state.passives.length),
  }, safe);
  const texts = hudTopLineTexts(state);
  const mLeft = boxes.xp.x;
  const topOff = boxes.xp.y - 8;
  const xpBaseW = boxes.xp.w - 2; // viewW - mLeft - mRight - 2 (K1.2)
  const hpRatio = hudHpRatio(state.hp, state.maxHp);
  const hpColorName = hudHpColor(hpRatio);
  return {
    strip: { x: 0, y: topOff, w: width, h: 12, colorIndex: C.nightDeep, alpha: 0.82 },
    top: {
      level: { text: texts.level, box: boxes.level, colorIndex: C.lantern, origin: "left" },
      timer: { text: texts.timer, box: boxes.timer, colorIndex: C.candleWhite, origin: "center" },
      kills: { text: texts.kills, box: boxes.kills, colorIndex: C.bone, origin: "right" },
    },
    xp: {
      bg: boxes.xp,
      fill: {
        x: mLeft + XP_INSET,
        y: boxes.xp.y + 1,
        baseW: xpBaseW,
        fillW: crispFillWidth(xpBaseW, hudXpRatio(state.xpRatio)),
        colorIndex: C.amber,
      },
    },
    hp: {
      box: boxes.hp,
      label: { x: 9 + (mLeft - 5), y: 16 + topOff },
      fill: {
        x: 25 + (mLeft - 5),
        y: boxes.hp.y + 2,
        baseW: HUD_HP_FILL_W,
        fillW: crispFillWidth(HUD_HP_FILL_W, hpRatio),
        colorIndex: hpColorName === "hotRed" ? C.hotRed
          : hpColorName === "amber" ? C.amber : C.crimson,
      },
    },
    slots: hudIconSlots(state),
    iconRow: { bg: boxes["iconrow-bg"], icons: boxes.icons },
    evoHint: {
      lines: hudEvoHintLines(state.evolutionReady),
      box: boxes["evo-hint"],
      colorIndex: C.lantern,
    },
    stats: {
      hp: state.hp, maxHp: state.maxHp, xpRatio: state.xpRatio,
      level: state.level, kills: state.kills, time: state.time,
    },
  };
}

/**
 * Boss-Zustand -> ViewModel (Spiegel von createBossUI/refreshBoss). boss=null
 * -> null (Leiste aus). phaseText nur ab Phase 2 ("PHASE n").
 */
export function bossViewModel(width: number, boss: BossHudInfo | null): BossViewModel | null {
  if (!boss) return null;
  const g = bossBarGeometry(width);
  const plate = bossNamePlateRect(width);
  return {
    plate: { box: plate, alpha: BOSS_NAME_PLATE_ALPHA, colorIndex: C.ink },
    bar: { box: { x: g.left, y: 46 - 6, w: g.barW, h: 12 }, colorIndex: C.ink, strokeIndex: C.amber },
    fill: {
      x: g.fillX,
      y: 46,
      baseW: g.fillW,
      fillW: bossFillWidth(width, boss.ratio),
      colorIndex: PAL[boss.color] ? boss.color : C.crimson,
    },
    shadow: { x: g.fillX, y: 48, w: g.fillW, h: 2, colorIndex: 23 },
    name: { text: boss.name.toUpperCase(), x: width / 2, y: 33, colorIndex: C.amber },
    phase: {
      text: boss.phase > 1 ? `PHASE ${boss.phase}` : "",
      x: g.left + g.barW - 6,
      y: 33,
      colorIndex: C.candleWhite,
    },
    segments: g.segXs,
    caps: g.capXs,
  };
}

/** Banner-Zustand -> ViewModel (Texte aus bannerForEvent, Kette aus bannerFrame). */
export function bannerViewModel(
  event: BannerEvent,
  msSinceShow: number,
  bannerRect: Rect,
): BannerViewModel | null {
  const view = bannerForEvent(event);
  if (!view) return null;
  return {
    title: view.title,
    sub: view.sub,
    colorIndex: view.colorName === "amber" ? C.amber : C.lantern,
    rect: bannerRect,
    titleY: bannerRect.y + 16,
    subY: bannerRect.y + 30,
    frame: bannerFrame(msSinceShow),
  };
}

/** Exportierte Timings fuer Adapter-Nutzer (Tweens im Draw-Pfad). */
export { BANNER_FADE_IN_MS, BANNER_HOLD_MS, BANNER_FADE_OUT_MS };
