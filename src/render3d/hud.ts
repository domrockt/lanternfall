/**
 * m11-render3d-hud-bind K1: HUD-Overlay-Adapter für den HD-2D-Renderer.
 *
 * Bindet das framework-freie ViewModel (src/ui/hud.ts über src/ui/hud-core.ts —
 * dort nur GELESEN, fremder Bereich) als 2D-Canvas-Overlay über dem
 * WebGL-Canvas an (Leitfaden §9: HUD als Pixel-Overlay in derselben
 * Low-Res-Auflösung). Diese Datei ist three-frei UND phaser-frei.
 *
 * Muster m10-ui-text-cost: Glyphen werden pro (Farbe, Text) genau EINMAL in ein
 * Mini-Canvas gerastert (Cache); der Frame-Pfad macht nur noch fillRect und
 * drawImage aus dem Cache — bei stehendem HUD gibt es KEINEN Glyph-Rebuild.
 *
 * Anker/Geometrie/Füllbreiten kommen ausschließlich aus hud-core/hud
 * (hudAnchorBoxes, crispFillWidth); die hier gespiegelten Draw-Details stammen
 * 1:1 aus dem v1-Draw-Pfad src/scenes/UI.ts (nur gelesen, fremder Bereich):
 * - XP-/HP-Hintergrund: fill C.ink + 1-px-Stroke C.nightSlate (UI.ts create).
 * - XP-Füllung: (x+1, y+1, fillW, 2); HP-Füllung: (25+shift, y+2, fillW, 4).
 * - Icon-Reihen-BG: C.nightDeep @ 0.6 (UI.ts createHudIcons).
 * - Glyph-Maße: 5×7, Advance 6 (Werte aus src/gfx/font.ts; jene Datei importiert
 *   Phaser und kann daher hier nicht importiert werden — die Tabelle GLYPHS ist
 *   phaser-frei).
 *
 * Lane m11-render3d-hud-boss-banner (K1/K2): Boss-Banner-Felder
 * (BossBannerFields/HudCoreStateWithBoss), Boss-Banner-ViewModel (Platte +
 * Name + HP-Block-Glyphen + Countdown) und Integration in planHudOverlay.
 * Die ECHTE Quelle ist der BossMirror aus m11-render3d-boss-sim-bind; die
 * Verkabelung in main.ts ist NICHT Teil dieser Lane.
 *
 * Lane m11-render3d-hud-safe-banner (K2): bossBannerViewModel ist
 * safe-aware (bossBannerTopOffset, vertraglicher Legacy-Fallback bitgleich).
 *
 * Lane m11-render3d-hud-levelup-panel (K1): Level-up-Panel im Pixelstil als
 * HUD-Overlay (Grafik-Todo v2 3.6 🟡): Zustand aus dem Levelup-Ereignisring
 * (SIM_EVENT.LEVEL_UP, LevelupPanelFeed), Angebote wie im v1-Vertrag
 * (generateOffers, deterministisch), Geometrie/Texte 1:1 aus dem v1-Panel
 * gespiegelt (UI.ts, nur gelesen), Draw über das bestehende Glyph-System
 * (GLYPH_W/GLYPH_H/GLYPH_ADVANCE + textScaled-Op mit ganzzahliger Skala).
 * Verkabelung in main.ts bleibt EINE Zeile (setLevelupPanelSource); bis dahin
 * liefert die Demo-Quelle ein deterministisches Panel.
 *
 * Lane m11-render3d-hud-icons-bind (K1/K2): Die 18 echten 16×16-UI-Icons
 * (SSOT: src/gfx/icons.ts ICON_GRIDS, generiert von src/gfx/gen-icons.ts —
 * AUTO-GENERIERT) werden in einen deterministischen HUD-Icon-Atlas gebacken
 * (Zellbelegung sortiert, ganzzahlig) und je HUD-Slot als Icon-Quad über die
 * Atlas-Zelle gezeichnet (kein Sub-Pixel). Icon-Ids kommen aus den hud-core-
 * Slot-Texture-Keys (Spiegel von src/gfx/icons.ts iconTextureKey/iconKeyForOffer).
 * src/gfx/icons.ts selbst importiert Phaser und bleibt daher unimportiert —
 * die Pixel-Quelle ist gen-icons.ts (rein), die Derivation (frames[0] je Key)
 * ist die gleiche Zeile wie in icons.ts. KEIN Duplikat-Raster, KEINE Änderung
 * an src/gfx/**.
 */
import { C, css } from "../palette";
import { GEN_ICONS } from "../gfx/gen-icons";
import { GLYPHS } from "../gfx/glyphs";
import { generateOffers, type Offer } from "../logic/levelup";
import { slotNameLines } from "../logic/text";
import { SeededRng } from "../logic/rng";
import { isEvolutionWeapon } from "../data/weaponIds";
import { SIM_EVENT, type SimEvent, type SimEventHandler } from "../sim/events";
import type { AnchorBox, HudCoreState } from "../ui/hud-core";
import {
  BOSS_NAME_PLATE_ALPHA,
  HUD_ICON_PITCH,
  HUD_TOP_Y,
  bossBarGeometry,
  bossNamePlateRect,
} from "../ui/hud-core";
import type { SafeAreaInsets } from "../logic/safearea";
import { hudTopMargin } from "../logic/safearea";
import type { HudViewModel } from "../ui/hud";
import { hudViewModel } from "../ui/hud";
import { createHud3d, type Hud3d } from "../ui/hud3d";

/** Glyph-Maße (Spiegel src/gfx/font.ts, siehe Header). Advance 6 = hud-core glyph(). */
export const GLYPH_W = 5;
export const GLYPH_H = 7;
export const GLYPH_ADVANCE = 6;

// ---------------------------------------------------------------------------
// HUD-Zustandsquelle (Seam für m11-render3d-sim-bind)
// ---------------------------------------------------------------------------

/**
 * Die SimView-Injection der Lane m11-render3d-sim-bind liegt auf main noch
 * NICHT vor (Vorrat-Job): bis dahin liefert `demoHudCoreState` einen
 * deterministischen Zustand aus der Sim-Zeit. sim-bind ersetzt die Quelle
 * einfach durch einen eigenen `HudStateSource` — der Rest des Draw-Pfads
 * bleibt unverändert.
 */
export type HudStateSource = () => HudCoreStateWithBoss;

// ---------------------------------------------------------------------------
// Boss-Banner-Felder (Lane m11-render3d-hud-boss-banner K1)
// ---------------------------------------------------------------------------

/**
 * Boss-Phase im HUD: "none" = kein Boss (evtl. Countdown), "announce" =
 * Ankündigungs-Banner + Countdown, "active" = Boss-HP-Leiste + Name.
 */
export type BossBannerPhase = "none" | "announce" | "active";

/**
 * Boss-Felder als ViewModel-Erweiterung von HudCoreState. Die ECHTE Quelle
 * ist der BossMirror aus m11-render3d-boss-sim-bind (Verkabelung in main.ts —
 * NICHT Teil dieser Lane); bis dahin liefert demoHudCoreState Test-Daten.
 * Alle Felder optional (bis auf bossPhase), damit Teilverkabelung nicht kracht.
 */
export interface BossBannerFields {
  bossPhase: BossBannerPhase;
  bossName?: string;
  /** 0..1 (nur aktiv) — wird auf ganzzahlige Block-Glyphen quantisiert (K2). */
  bossHpRatio?: number;
  /** Sekunden bis zum nächsten Boss (Countdown in none/announce). */
  nextBossIn_s?: number;
}

/** HudCoreState + Boss-Felder (K1): das ViewModel, das planHudOverlay konsumiert. */
export type HudCoreStateWithBoss = HudCoreState & BossBannerFields;

/** Demo-Bossname (Test-Daten; echte Namen kommen aus der Sim). */
export const DEMO_BOSS_NAME = "KAEL";

/**
 * Deterministischer Demo-Zustand (gleiche Zeit → gleicher Zustand).
 *
 * Zwei Modi:
 * - `demoHudCoreState(t)` (Legacy, ohne Phase): op-identisch zum Stand vor
 *   K1 — keine Boss-Draw-Daten (nextBossIn_s bleibt unset), damit die
 *   Bestands-Tests (render3d-hud-bind) unverändert grün bleiben.
 * - `demoHudCoreState(t, phase)`: Test-Daten für ALLE 3 Phasen — none/announce
 *   mit Countdown (300-s-Zyklus), announce/active mit Demo-Bossname, active
 *   mit deterministischer HP-Welle.
 */
export function demoHudCoreState(time: number, bossPhase?: BossBannerPhase): HudCoreStateWithBoss {
  const t = Math.max(0, time);
  const hpWave = 0.5 + 0.5 * Math.sin(t * 0.35);
  const state: HudCoreStateWithBoss = {
    time: t,
    level: 1 + Math.floor(t / 20),
    kills: Math.floor(t * 3.7),
    xpRatio: (t % 12) / 12,
    hp: Math.round(270 * (0.15 + 0.85 * hpWave)),
    maxHp: 270,
    weapons: [
      { id: "ember", level: 2 },
      { id: "frost", level: 1 },
    ],
    passives: [
      { id: "boots", level: 1 },
      { id: "tome", level: 3 },
    ],
    bossPhase: bossPhase ?? "none",
  };
  if (bossPhase === undefined) return state;
  if (bossPhase !== "active") {
    state.nextBossIn_s = Math.max(0, Math.ceil(300 - (t % 300)));
  }
  if (bossPhase === "announce" || bossPhase === "active") {
    state.bossName = DEMO_BOSS_NAME;
  }
  if (bossPhase === "active") {
    state.bossHpRatio = 0.5 + 0.5 * Math.sin(t * 0.2);
  }
  return state;
}

// ---------------------------------------------------------------------------
// Boss-Banner: ViewModel + Ops (Lane m11-render3d-hud-boss-banner K2)
// ---------------------------------------------------------------------------

/**
 * Block-Glyphen der Boss-HP-Füllung: Feste 4-px-Blöcke mit 1-px-Lücke — die
 * Füllbreite wird auf Blockanzahl quantisiert (kein fraktionaler Kanten-Neubau,
 * auditHudOps bleibt 0 fraktionale Kanten). Anker: bossBarGeometry (hud-core,
 * nur gelesen).
 */
export const BOSS_BLOCK_W = 4;
export const BOSS_BLOCK_GAP = 1;

/**
 * Banner-Anker (Lane K2/K3). Bewusst UNTER den v1-Ankern (hud-core: Platte 28,
 * Bar-Oberkante 40): dort kollidiert die Platte (y 28..40) mit der Evo-Hint-
 * Zone (y 15..30) im 640-Referenz-HUD — AC K3 verlangt 0 Überlappungen mit
 * allen Kern-HUD-Zonen. Neu: Platte 30..42, Bar 44..56 (2 px Padding unter der
 * Namensplatte, art-director R1: „KAEL"-Baseline verschmolz mit dem Stroke),
 * Countdown 58..65.
 * X-Geometrie (barW/left/fillX) bleibt exakt bossBarGeometry (nur gelesen).
 */
export const BOSS_PLATE_Y = 30;
export const BOSS_BAR_Y = 44;
export const BOSS_COUNTDOWN_Y = 58;

/**
 * Safe-Area (Lane m11-render3d-hud-safe-banner K2): Bei `top > 0` verschiebt
 * hud-core ALLE oberen Zonen um topOff = hudTopMargin(HUD_TOP_Y, top) - HUD_TOP_Y
 * nach unten — die safe-blinde Platte (y 30 fix) wurde dann von der Evo-Hint-
 * Zone (y 15+topOff..30+topOff) überlappt (K1-Beleg: 864 px² bei top=20). Der
 * Fix legt die Banner-Kanten an dieselbe Verschiebung: Platte/Bar/Countdown
 * wandern um denselben topOff, die Relativgeometrie (und damit der
 * 0-Überlappungs-AC) bleibt exakt wie bei top=0. Seiten-/Boden-Insets sind
 * ohne Einfluss auf die Y-Trennung (x-Überlappung Platte/Evo-Hint existiert
 * schon bei top=0 und ist harmlos — der AC trennt über y). `safe = undefined`
 * ODER top=0 → 0 (Legacy-Aufruf bitgleich, vertraglicher Fallback).
 */
export function bossBannerTopOffset(safe?: Partial<SafeAreaInsets>): number {
  return hudTopMargin(HUD_TOP_Y, safe?.top ?? 0) - HUD_TOP_Y;
}

/** Banner-Maße (Reviewer-Befund: keine Inline-Offsets). */
export const BOSS_PLATE_H = 12;
/** Titel-Oberkante relativ zur Platte. 12-px-Platte, Glyph 7: DY 5 war
 * bodenbündig (art-director R2); DY 4 = Margins 4:1 (art-director R3 FAIL:
 * klebt an der Oberkante) → 3 = optische Zentrierung (oben 3/unten 2, typografisch
 * ½ px über der geometrischen Mitte — korrekt für Cap-Text ohne Descender). */
export const BOSS_TITLE_DY = 3;
export const BOSS_BAR_H = 12;
/** Block-Oberkante relativ zur Bar (Bar-Innenraum 1..11, Block 4 hoch). */
export const BOSS_BLOCK_DY = 6;
export const BOSS_COUNTDOWN_H = 7;

export interface BossBannerViewModel {
  phase: BossBannerPhase;
  /** Textband-Platte hinter dem Titel (null in Phase none). */
  plate: AnchorBox | null;
  plateAlpha: number;
  /** Boss-Name, zentriert in der Platte (null in Phase none). */
  title: { text: string; box: AnchorBox; y: number; colorIndex: number } | null;
  /** HP-Leiste (nur active): Stroke-Rahmen + Ink-Innenfläche. */
  bar: { box: AnchorBox; strokeIndex: number; colorIndex: number } | null;
  /** Block-Glyphen der Füllung (ganzzahlig, nur active; [] wenn leer). */
  blocks: { x: number; y: number; w: number; h: number; colorIndex: number }[];
  /** Countdown-Text (none/announce), zentriert über der Bar-Breite. */
  countdown: { text: string; box: AnchorBox; y: number; colorIndex: number } | null;
  /** Rohwerte fuer die DOM-Bossleiste (3D-Menues, additiv). */
  bossName: string;
  bossRatio: number;
  bossCountdown_s: number | null;
}

/** Countdown-Sekunden: ganzzahlig aufrunden, nie negativ. */
export function bossCountdownSeconds(nextBossIn_s: number | undefined): number {
  return Math.max(0, Math.ceil(nextBossIn_s ?? 0));
}

/**
 * Boss-Felder -> Banner-ViewModel (rein, deterministisch). Anker kommen
 * ausschließlich aus hud-core (bossBarGeometry/bossNamePlateRect); null, wenn
 * nichts zu zeigen ist (Phase none ohne Countdown-Feld). Der Countdown wird
 * nur gezeigt, wenn nextBossIn_s gesetzt ist — nie „IN 0S" erfinden.
 *
 * Safe-Area (K2, Lane m11-render3d-hud-safe-banner): Mit `safe` verschiebt
 * sich der ganze Banner um `bossBannerTopOffset(safe)` nach unten — dieselbe
 * Verschiebung wie die hud-core-Zonen (Evo-Hint, HP, XP), sodass die
 * 0-Überlappungs-Relativgeometrie je Inset-Kombination erhalten bleibt
 * (Guard-Test: tests/render3d-hud-safe-banner.test.ts). Vertraglicher
 * Fallback: OHNE `safe` (undefined) ist der Aufruf BITGLEICH zum Stand vor
 * K2 — der Legacy-Einstieg `hudViewModelWithBoss` leitet `safe` bewusst NICHT
 * an den Banner weiter (bestehender Vertrag „3D-HUD rendert safe=undefined"
 * bleibt gepinnt); der safe-aware Pfad ist der direkte Aufruf
 * `bossBannerViewModel(w, state, safe)` + 3. Arg an `planHudOverlay`
 * (Verkabelung: m11-render3d-scene-abnahme, main.ts bleibt hier unberührt).
 */
export function bossBannerViewModel(
  width: number,
  boss: BossBannerFields | undefined,
  safe?: Partial<SafeAreaInsets>,
): BossBannerViewModel | null {
  if (!boss) return null;
  if (boss.bossPhase === "none" && boss.nextBossIn_s === undefined) return null;
  const g = bossBarGeometry(width);
  const dy = bossBannerTopOffset(safe);
  const plate: AnchorBox = { ...bossNamePlateRect(width), y: BOSS_PLATE_Y + dy, h: BOSS_PLATE_H };
  const barBox: AnchorBox = { x: g.left, y: BOSS_BAR_Y + dy, w: g.barW, h: BOSS_BAR_H };
  const name = (boss.bossName ?? "BOSS").toUpperCase();
  const count = bossCountdownSeconds(boss.nextBossIn_s);

  if (boss.bossPhase === "active") {
    // Block-Glyphen: Füllbreite auf Blockanzahl quantisieren (ganzzahlig).
    const maxBlocks = Math.floor((g.fillW + BOSS_BLOCK_GAP) / (BOSS_BLOCK_W + BOSS_BLOCK_GAP));
    const ratio = Math.max(0, Math.min(1, boss.bossHpRatio ?? 0));
    const filled = Math.round(ratio * maxBlocks);
    const blocks = Array.from({ length: Math.max(0, Math.min(maxBlocks, filled)) }, (_, i) => ({
      x: g.fillX + i * (BOSS_BLOCK_W + BOSS_BLOCK_GAP),
      y: barBox.y + BOSS_BLOCK_DY,
      w: BOSS_BLOCK_W,
      h: 4,
      colorIndex: C.crimson,
    }));
    return {
      phase: "active",
      plate,
      plateAlpha: BOSS_NAME_PLATE_ALPHA,
      title: { text: name, box: plate, y: plate.y + BOSS_TITLE_DY, colorIndex: C.amber },
      bar: { box: barBox, strokeIndex: C.amber, colorIndex: C.ink },
      blocks,
      countdown: null,
      bossName: name,
      bossRatio: Math.max(0, Math.min(1, boss.bossHpRatio ?? 0)),
      bossCountdown_s: null,
    };
  }

  // Countdown nur mit echter Quelle (nextBossIn_s) — nie „IN 0S" erfinden
  // (Reviewer-Befund 4: announce/active ohne Feld fielen stumm auf 0).
  const showCountdown = boss.nextBossIn_s !== undefined;
  const countText = boss.bossPhase === "announce"
    ? `EIN BOSS ERWACHT IN ${count}S`
    : `BOSS IN ${count}S`;
  return {
    phase: boss.bossPhase,
    plate: boss.bossPhase === "announce" ? plate : null,
    plateAlpha: BOSS_NAME_PLATE_ALPHA,
    title: boss.bossPhase === "announce"
      ? { text: name, box: plate, y: plate.y + BOSS_TITLE_DY, colorIndex: C.amber }
      : null,
    bar: null,
    blocks: [],
    countdown: showCountdown
      ? {
          text: countText,
          box: { x: g.left, y: BOSS_COUNTDOWN_Y + dy, w: g.barW, h: BOSS_COUNTDOWN_H },
          y: BOSS_COUNTDOWN_Y + dy,
          colorIndex: C.bone,
        }
      : null,
    bossName: name,
    bossRatio: 0,
    bossCountdown_s: showCountdown ? count : null,
  };
}

// ---------------------------------------------------------------------------
// Glyph-Cache (Muster m10-ui-text-cost)
// ---------------------------------------------------------------------------

/** Minimale Raster-Zielform (Tests injecten einen Fake, Browser nutzt Canvas). */
export interface RasterTarget { width: number; height: number }

/**
 * Eintrag = gerastertes Mini-Canvas. `key()` ist rein (kein Raster, node-tauglich);
 * `canvas()` rastert beim ersten Zugriff NACH und zählt jeden Raster-Vorgang —
 * stehendes HUD → lauter Cache-Hits → rasterCount bleibt konstant.
 */
export interface HudTextCache {
  key(colorIndex: number, text: string): string;
  canvas(key: string): (HTMLCanvasElement & RasterTarget) | RasterTarget | null;
  rasterCount(): number;
}

/** Browser-Rasterung eines Textes in die 5×7-Pixel-Font (Palette-Farbe). */
function defaultRaster(
  key: string,
  colorIndex: number,
  text: string,
): (HTMLCanvasElement & RasterTarget) | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = text.length * GLYPH_ADVANCE;
  canvas.height = GLYPH_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = css(colorIndex);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const upper = ch.toUpperCase();
    const rows = GLYPHS[upper] ?? GLYPHS[ch] ?? GLYPHS["?"];
    if (!rows) continue;
    for (let y = 0; y < GLYPH_H; y++) {
      for (let x = 0; x < GLYPH_W; x++) {
        if (rows[y][x] === "1") ctx.fillRect(i * GLYPH_ADVANCE + x, y, 1, 1);
      }
    }
  }
  return canvas;
}

export function createHudTextCache(
  raster: (key: string, colorIndex: number, text: string) => RasterTarget | null = defaultRaster,
): HudTextCache {
  const entries = new Map<string, RasterTarget | null>();
  let rasters = 0;
  return {
    key(colorIndex, text) {
      return `hudtxt_${colorIndex}_${text}`;
    },
    canvas(key) {
      if (entries.has(key)) return entries.get(key)!;
      // Key-Form: hudtxt_<color>_<text> — Farbe/Text aus dem Key rekonstruieren.
      const sep = key.indexOf("_", 7);
      const colorIndex = Number(key.slice(7, sep));
      const text = key.slice(sep + 1);
      const target = raster(key, colorIndex, text);
      entries.set(key, target);
      rasters++;
      return target;
    },
    rasterCount() {
      return rasters;
    },
  };
}

// ---------------------------------------------------------------------------
// Icon-Atlas (Lane m11-render3d-hud-icons-bind K1)
// ---------------------------------------------------------------------------

/** Kantenlänge einer Atlas-Zelle: die UI-Icons sind 16×16 (SSOT src/gfx/icons.ts). */
export const HUD_ICON_CELL = 16;
/** Atlas-Spalten: 18 Icons (6 Waffen + 6 Powerups + 6 Evolutionen) → 5×4 Zellen. */
export const HUD_ICON_ATLAS_COLS = 5;

/**
 * SSOT-Spiegel: 16×16-Raster je Icon-Key. Die Pixel kommen 1:1 aus
 * src/gfx/gen-icons.ts (AUTO-GENERIERT); die Derivation (frames[0] je Key)
 * ist op-identisch zu src/gfx/icons.ts ICON_GRIDS — jene Datei importiert
 * Phaser und kann hier (three-/phaser-frei, Header) nicht importiert werden.
 * Kein Duplikat-Raster: nur der erste Frame je Key, keine eigenen Pixel.
 */
export const HUD_ICON_GRIDS: Record<string, readonly string[]> = Object.fromEntries(
  Object.entries(GEN_ICONS).map(([key, def]) => [key, def.frames[0]]),
);

/** Palettenindex eines Grid-Zeichens ('0'-'9','a'-'f', wie src/gfx/icons.ts). */
export function hudIconCharColorIndex(ch: string): number {
  return ch >= "0" && ch <= "9" ? ch.charCodeAt(0) - 48 : ch.charCodeAt(0) - 87;
}

/**
 * Slot-Textur-Key → Atlas-Grid-Key ("icon_weapon_ember" → "weapon_ember").
 * Die Slot-Keys stammen aus hud-core hudIconSlots (Spiegel von
 * src/gfx/icons.ts iconTextureKey/iconKeyForOffer — Evolutionen laufen dort
 * bereits als "evo_"). SSOT für die Icon-Ids bleibt damit die gfx-Pipeline.
 */
export function hudIconGridKey(textureKey: string): string {
  return textureKey.startsWith("icon_") ? textureKey.slice(5) : textureKey;
}

/** Eine Atlas-Zelle: Icon-Key, laufender Index, ganzzahlige Atlas-Position. */
export interface HudIconAtlasCell {
  key: string;
  index: number;
  sx: number;
  sy: number;
}

/**
 * Deterministische Zellbelegung: Keys alphabetisch sortiert, Zeilen-Haupt-
 * ordnung über HUD_ICON_ATLAS_COLS Spalten (stabil → gleiche Zeit, gleicher
 * Atlas — Determinismus-Pin im Test).
 */
export function hudIconAtlasCells(): HudIconAtlasCell[] {
  return Object.keys(HUD_ICON_GRIDS).sort().map((key, index) => ({
    key,
    index,
    sx: (index % HUD_ICON_ATLAS_COLS) * HUD_ICON_CELL,
    sy: Math.floor(index / HUD_ICON_ATLAS_COLS) * HUD_ICON_CELL,
  }));
}

/** Atlas-Maße (ganzzahlig): 18 Icons → 80×64. */
export function hudIconAtlasSize(): { w: number; h: number } {
  const cells = hudIconAtlasCells().length;
  return {
    w: HUD_ICON_ATLAS_COLS * HUD_ICON_CELL,
    h: Math.ceil(cells / HUD_ICON_ATLAS_COLS) * HUD_ICON_CELL,
  };
}

/**
 * Ziel-Form des Atlas-Backings (Muster RasterTarget/HudTextCache: Tests
 * injecten einen Fake, der Browser nutzt Canvas). `paint` setzt EINEN
 * Paletten-Pixel; `canvas` trägt das blittbare Bild (drawImage-Quelle).
 */
export interface HudIconAtlasTarget {
  width: number;
  height: number;
  paint(x: number, y: number, colorIndex: number): void;
  canvas?: HTMLCanvasElement | null;
}

/** Browser-Backing: Atlas-Canvas + Pixel-Painter (kein document → null). */
function defaultIconAtlasRaster(): HudIconAtlasTarget | null {
  if (typeof document === "undefined") return null;
  const size = hudIconAtlasSize();
  const canvas = document.createElement("canvas");
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  return {
    width: size.w,
    height: size.h,
    canvas,
    paint(x, y, colorIndex) {
      ctx.fillStyle = css(colorIndex);
      ctx.fillRect(x, y, 1, 1);
    },
  };
}

/** Backt die SSOT-Grids in ein Atlas-Target (nur '.' ist transparent). */
function bakeIconAtlas(target: HudIconAtlasTarget, cells: HudIconAtlasCell[]): void {
  for (const cell of cells) {
    const rows = HUD_ICON_GRIDS[cell.key];
    for (let y = 0; y < HUD_ICON_CELL; y++) {
      for (let x = 0; x < HUD_ICON_CELL; x++) {
        const ch = rows[y][x];
        if (ch === ".") continue;
        target.paint(cell.sx + x, cell.sy + y, hudIconCharColorIndex(ch));
      }
    }
  }
}

/** Eine belegte Atlas-Zelle als drawImage-Quelle (ganzzahlig). */
export interface HudIconAtlasSource {
  target: HudIconAtlasTarget;
  sx: number;
  sy: number;
  w: number;
  h: number;
}

/**
 * HUD-Icon-Atlas: backt ALLE 18 Icons einmal (lazy beim ersten Zugriff —
 * stehendes HUD ohne Icons backt nie) und liefert Zellen als
 * drawImage-Quellen. Unbekannte Keys → null (Draw-Pfad überspringt wie bei
 * Text ohne Raster).
 */
export interface HudIconAtlas {
  cell(gridKey: string): HudIconAtlasSource | null;
  rasterCount(): number;
  baked(): boolean;
}

export function createHudIconAtlas(
  raster: () => HudIconAtlasTarget | null = defaultIconAtlasRaster,
): HudIconAtlas {
  const cells = hudIconAtlasCells();
  const byKey = new Map(cells.map((c) => [c.key, c]));
  let target: HudIconAtlasTarget | null = null;
  let rasters = 0;
  return {
    cell(gridKey) {
      const cell = byKey.get(gridKey);
      if (!cell) return null;
      if (!target) {
        target = raster();
        rasters++;
        if (target) bakeIconAtlas(target, cells);
      }
      if (!target) return null;
      return { target, sx: cell.sx, sy: cell.sy, w: HUD_ICON_CELL, h: HUD_ICON_CELL };
    },
    rasterCount() {
      return rasters;
    },
    baked() {
      return target !== null;
    },
  };
}

// ---------------------------------------------------------------------------
// Overlay-Plan: ViewModel -> deterministische Draw-Ops (rein, testbar)
// ---------------------------------------------------------------------------

export type HudTextOrigin = "left" | "center" | "right";

export type HudOp =
  | { kind: "rect"; x: number; y: number; w: number; h: number; colorIndex: number; alpha: number }
  | { kind: "icon"; key: string; x: number; y: number; w: number; h: number }
  | { kind: "text"; key: string; colorIndex: number; text: string; x: number; y: number; origin: HudTextOrigin }
  | { kind: "textScaled"; key: string; colorIndex: number; text: string; x: number; y: number; origin: HudTextOrigin; scale: number };

/** Text-Draw-x je Origin, ganzzahlig (keine fraktionale Kante). */
export function textDrawX(text: string, box: { x: number; w: number }, origin: HudTextOrigin): number {
  const w = text.length * GLYPH_ADVANCE;
  if (origin === "left") return box.x;
  if (origin === "center") return Math.round(box.x + box.w / 2 - w / 2);
  return box.x + box.w - w;
}

/**
 * ViewModel -> Ops in v1-Draw-Reihenfolge (Spiegel des UI.ts create/refreshHud-
 * Pfads; Farben für die nicht im ViewModel getragenen Hintergründe sind die
 * gespiegelten v1-Werte — siehe Header). Rein und deterministisch.
 *
 * K2 (m11-render3d-hud-boss-banner): optionaler Boss-Banner-Zusatz —
 * Ankündigungs-Banner, Boss-HP-Leiste (Block-Glyphen) und Countdown werden
 * NACH den Kern-Ops geplant. Quelle: `boss`-Parameter ODER `vm.boss`
 * (hudViewModelWithBoss). Ohne Boss-Daten bleibt der Plan op-identisch.
 *
 * K1 (m11-render3d-hud-levelup-panel): optionales Level-up-Panel als 4. Arg —
 * wird NACH den Boss-Ops geplant (v1: levelGroup depth 100, über dem HUD).
 * Ohne 4. Arg bleibt der Plan op-identisch (Legacy-Pins unverändert).
 */
export function planHudOverlay(
  vm: HudViewModel,
  cache: HudTextCache,
  boss?: BossBannerViewModel | null,
  levelup?: LevelupPanelViewModel | null,
): HudOp[] {
  const ops: HudOp[] = [];
  const rect = (
    x: number, y: number, w: number, h: number, colorIndex: number, alpha = 1,
  ): void => {
    if (w <= 0 || h <= 0) return;
    ops.push({ kind: "rect", x, y, w, h, colorIndex, alpha });
  };
  const text = (
    txt: string, colorIndex: number, x: number, y: number, origin: HudTextOrigin,
  ): void => {
    if (txt.length === 0) return;
    ops.push({ kind: "text", key: cache.key(colorIndex, txt), colorIndex, text: txt, x, y, origin });
  };

  // Topstreifen (volle Breite, Alpha 0.82 — wie v1 create).
  rect(vm.strip.x, vm.strip.y, vm.strip.w, vm.strip.h, vm.strip.colorIndex, vm.strip.alpha);

  // XP-Leiste: Hintergrund ink + 1-px nightSlate-Rahmen, Füllung (x+1,y+1,fillW,2).
  rect(vm.xp.bg.x, vm.xp.bg.y, vm.xp.bg.w, vm.xp.bg.h, C.nightSlate);
  rect(vm.xp.bg.x + 1, vm.xp.bg.y + 1, vm.xp.bg.w - 2, vm.xp.bg.h - 2, C.ink);
  rect(vm.xp.fill.x, vm.xp.fill.y, vm.xp.fill.fillW, 2, vm.xp.fill.colorIndex);

  // HP: Hintergrund ink + Rahmen, Label "HP" (bone), Füllung (x, y, fillW, 4).
  rect(vm.hp.box.x, vm.hp.box.y, vm.hp.box.w, vm.hp.box.h, C.nightSlate);
  rect(vm.hp.box.x + 1, vm.hp.box.y + 1, vm.hp.box.w - 2, vm.hp.box.h - 2, C.ink);
  text("HP", C.bone, vm.hp.label.x, vm.hp.label.y, "left");
  rect(vm.hp.fill.x, vm.hp.fill.y, vm.hp.fill.fillW, 4, vm.hp.fill.colorIndex);

  // Icon-Reihe: BG nightDeep @0.6, je Slot ein Icon-Quad über die Atlas-Zelle
  // (K2 m11-render3d-hud-icons-bind): echte 16×16-Icons aus der SSOT-Pipeline,
  // ganzzahlig platziert (HUD_ICON_PITCH, iconRow-Anker aus hud-core) — die
  // Platzhalter-Rahmen (ink/nightSlate) sind entfernt. Lesbarkeit über die
  // dunkle 1-px-Kontur der Grids gegen den HUD-Hintergrund.
  rect(vm.iconRow.bg.x, vm.iconRow.bg.y, vm.iconRow.bg.w, vm.iconRow.bg.h, C.nightDeep, 0.6);
  for (let i = 0; i < vm.slots.length; i++) {
    ops.push({
      kind: "icon",
      key: hudIconGridKey(vm.slots[i].textureKey),
      x: vm.iconRow.icons.x + i * HUD_ICON_PITCH,
      y: vm.iconRow.icons.y,
      w: HUD_ICON_CELL,
      h: HUD_ICON_CELL,
    });
  }

  // Evo-Hinweis (max. 2 Zeilen, 8 px Zeilenabstand — wie v1 hudEvoHint).
  vm.evoHint.lines.forEach((line, i) => {
    text(line, vm.evoHint.colorIndex, vm.evoHint.box.x, vm.evoHint.box.y + i * 8, "left");
  });

  // Obere Textzeile: Anker-Boxen aus hud-core (worst case), Draw-x aus dem
  // tatsächlichen Text (Origin wie v1 PixelText).
  const top = vm.top;
  text(top.level.text, top.level.colorIndex, textDrawX(top.level.text, top.level.box, "left"),
    top.level.box.y, "left");
  text(top.timer.text, top.timer.colorIndex, textDrawX(top.timer.text, top.timer.box, "center"),
    top.timer.box.y, "center");
  text(top.kills.text, top.kills.colorIndex, textDrawX(top.kills.text, top.kills.box, "right"),
    top.kills.box.y, "right");

  // Boss-Banner (K2): Platte + Name + HP-Block-Glyphen + Countdown, alles
  // ganzzahlig über den hud-core-Ankern (bossBarGeometry/bossNamePlateRect).
  const bossVm = boss === undefined
    ? ((vm as Partial<HudViewModelWithBoss>).boss ?? null)
    : boss;
  if (bossVm) {
    if (bossVm.plate) {
      // nightSlate (Palette idx 4): ink-Platte war auf dunkler Welt nicht
      // trennbar (art-director R1) — nightSlate = HUD-Strip-Familie.
      rect(bossVm.plate.x, bossVm.plate.y, bossVm.plate.w, bossVm.plate.h,
        C.nightSlate, bossVm.plateAlpha);
    }
    if (bossVm.title) {
      text(bossVm.title.text, bossVm.title.colorIndex,
        textDrawX(bossVm.title.text, bossVm.title.box, "center"), bossVm.title.y, "center");
    }
    if (bossVm.bar) {
      rect(bossVm.bar.box.x, bossVm.bar.box.y, bossVm.bar.box.w, bossVm.bar.box.h,
        bossVm.bar.strokeIndex);
      rect(bossVm.bar.box.x + 1, bossVm.bar.box.y + 1, bossVm.bar.box.w - 2, bossVm.bar.box.h - 2,
        bossVm.bar.colorIndex);
    }
    for (const b of bossVm.blocks) rect(b.x, b.y, b.w, b.h, b.colorIndex);
    if (bossVm.countdown) {
      text(bossVm.countdown.text, bossVm.countdown.colorIndex,
        textDrawX(bossVm.countdown.text, bossVm.countdown.box, "center"),
        bossVm.countdown.y, "center");
    }
  }

  // Level-up-Panel (K1): als eigene Op-Gruppe NACH dem Boss-Banner — die
  // Probe/Tests trennen die Gruppen am Dim-Op (alpha < 1, volle Canvas-Fläche).
  if (levelup) {
    for (const op of planLevelupPanelOps(levelup, cache)) ops.push(op);
  }

  return ops;
}

/**
 * ViewModel + Boss-Felder (K1): hudViewModel (src/ui/hud.ts, nur gelesen)
 * plus Boss-Banner-Zusatz — der Einstiegspunkt für die spätere main.ts-
 * Verkabelung (BossMirror aus m11-render3d-boss-sim-bind; NICHT Teil dieser
 * Lane). planHudOverlay liest vm.boss automatisch mit.
 *
 * Safe-Area-Vertrag (K2, m11-render3d-hud-safe-banner): `safe` geht NUR an
 * das Kern-ViewModel, NICHT an `bossBannerViewModel` — der Banner bleibt im
 * Legacy-Einstieg safe-blind (bitgleich, bestehender Test gepinnt). Ein
 * safe-aware Banner liefert der direkte Aufruf
 * `bossBannerViewModel(width, state, safe)` als 3. Arg an `planHudOverlay`
 * (0-Überlappungs-AC je Inset-Kombination: tests/render3d-hud-safe-banner.test.ts).
 */
export interface HudViewModelWithBoss extends HudViewModel {
  boss: BossBannerViewModel | null;
}

export function hudViewModelWithBoss(
  width: number,
  height: number,
  state: HudCoreStateWithBoss,
  safe?: Parameters<typeof hudViewModel>[3],
): HudViewModelWithBoss {
  // K2 (m11-render3d-hud-native-skalierung): im nativen Frame (Backing größer
  // als die 1280-Referenz) wird das VM auf der ganzzahlig verkleinerten
  // INHALTSauflösung gerechnet (k = hudContentScaleStep) — createHudOverlay.draw
  // rastert den Plan ganzzahlig k-fach hochskaliert (Nearest, 0 Mixel). Damit
  // behalten die 640er-Basis-Elemente (Boss-Leiste 236 px, Glyphen, Icons) die
  // Referenz-Proportion des Geräte-Frames (K1: sonst exakt Faktor 2 zu klein).
  // k = 1: floor(x/1) = x → BITGLEICH zum Stand vor der Lane.
  const k = hudContentScaleStep(width, height);
  const w = Math.floor(width / k);
  const h = Math.floor(height / k);
  return { ...hudViewModel(w, h, state, safe), boss: bossBannerViewModel(w, state) };
}

/** Zeichnet Ops in einen 2D-Kontext (dünner Canvas-Executor, keine Logik).
 * Icon-Quads werden aus dem HUD-Icon-Atlas geblittet (K2) — ohne Atlas oder
 * mit unbekanntem Key wird übersprungen (wie Text ohne Raster). */
export function applyHudOps(
  ctx: CanvasRenderingContext2D,
  ops: HudOp[],
  cache: HudTextCache,
  icons?: HudIconAtlas,
  textScale = 1,
): void {
  ctx.imageSmoothingEnabled = false;
  const ts = textScale > 0 ? textScale : 1;
  for (const op of ops) {
    if (op.kind === "rect") {
      ctx.globalAlpha = op.alpha;
      ctx.fillStyle = css(op.colorIndex);
      ctx.fillRect(op.x, op.y, op.w, op.h);
      ctx.globalAlpha = 1;
    } else if (op.kind === "icon") {
      const src = icons?.cell(op.key);
      const canvas = src?.target.canvas;
      if (!canvas) continue;
      ctx.drawImage(canvas, src.sx, src.sy, src.w, src.h, op.x, op.y, op.w, op.h);
    } else if (op.kind === "textScaled") {
      // Glyphenband skaliert (bei skaliertem Cache 1:1 Geraetepixel).
      const target = cache.canvas(op.key) as (HTMLCanvasElement & RasterTarget) | null;
      if (!target) continue;
      ctx.drawImage(
        target as CanvasImageSource, op.x, op.y,
        (target.width / ts) * op.scale, (target.height / ts) * op.scale,
      );
    } else {
      const target = cache.canvas(op.key) as (HTMLCanvasElement & RasterTarget) | null;
      if (!target) continue;
      ctx.drawImage(target as CanvasImageSource, op.x, op.y, target.width / ts, target.height / ts);
    }
  }
}

// ---------------------------------------------------------------------------
// Crisp-Audit (K3): 0 fraktionale Kanten, alles ganzzahlig im Overlay-Rechteck
// ---------------------------------------------------------------------------

/**
 * K3-Skalierungsformel (reine Funktion — vom Test getrieben, nicht in main.ts
 * iteriert): Overlay- und WebGL-Canvas teilen EINE ganzzahlige Skala. Anzeige-
 * Größe = Render-Auflösung × Skala (ganzzahliges Vielfaches, crisp-Regel);
 * kürzerer Seitenverhältnis-Fit, Rest als Rand, minimum 1 (Leitfaden §5.3).
 *
 * Lane m11-render3d-hud-dpr-stufen (K2): die Skala ist seitdem die
 * **Geräte**-Stufe (device px je Backing-px), nicht mehr die CSS-Stufe —
 * bei fraktionalen DPRs war CSS-Stufe × dpr fraktional und das Nearest-
 * Sampling (`image-rendering: pixelated`) mischte 1/2-px-Konturen
 * (Befund K1, siehe docs/lanes/m11-render3d-hud-dpr-stufen.md). viewport-
 * CSS-px vs. device-px sind sauber getrennt: der Fit wird in device-px
 * gerechnet (viewport-CSS-px × dpr), die zurückgegebene Skala ist CSS-px
 * pro Backing-px (= Geräte-Stufe / dpr), sodass CSS-Größe × dpr = Stufe ×
 * Backing exakt aufgeht. Bei DPR 1 ist das Verhalten bitgleich zum Stand
 * vor der Lane (Bestands-Pins in tests/render3d-hud-bind.test.ts und
 * tests/render3d-hud-boss-banner.test.ts greift unverändert).
 */
/**
 * Stufenfunktion — Kern (rein): kontinuierlicher Geräte-Fit (device px je
 * HUD-Backing-px) → ganzzahlige Geräte-Stufe. **floor** (Wahl mit Begründung):
 * floor garantiert, dass die Stufe NIE in den Viewport hineinragt (K3-Vertrag
 * „kürzerer Fit, Rest als Rand“); `round` hätte bei Fits wie 2,9 → Stufe 3
 * bis zu ~3 % Überlauf (abgeschnittene HUD-Kante). Stufe 0 (Fit < 1, z. B.
 * DPR 0,75 oder Mini-Viewport) bleibt als 0 sichtbar — der Aufrufer entscheidet
 * (Legacy CSS-Stufe 1 statt Überlauf zu erzwingen).
 */
export function hudScaleStep(deviceFit: number): number {
  return Math.max(0, Math.floor(deviceFit));
}

/**
 * Stufenfunktion (Lane m11-render3d-hud-dpr-stufen): DPR → ganzzahlige
 * Geräte-Stufe für die gegebene Viewport-/Backing-Geometrie. Rein (dpr kommt
 * als Argument) — der Test pinnt die 5 DPR-Werte + Grenzfall 0,75.
 */
export function hudDprStep(
  viewW: number, viewH: number, resW: number, resH: number, dpr: number,
): number {
  return hudScaleStep(Math.min(viewW / resW, viewH / resH) * dpr);
}

/** Aktives DPR. Browser: window.devicePixelRatio; Tests/node: 1 (rein bleiben). */
function activeDpr(): number {
  return typeof devicePixelRatio === "undefined" ? 1 : devicePixelRatio;
}

/**
 * K4-Nachbesserung (AD R1, Lane m11-render3d-entry-hud): HUD-Canvas in
 * **Anzeige-Geraetepixeln** anlegen statt im Szenen-Backing.
 *
 * Befund AD R1 (3/5, „sichtbar aber nicht lesbar"): das HUD lebte im
 * 2560x1600-Backing und wurde mit 0,45 auf 1152 CSS-px heruntergerechnet —
 * zusammen mit der Inhalts-Stufe k=2 ein 0,9-Nearest-Downscale, dem pro Glyphe
 * eine Zeile und zwei Spalten fehlen (Level „1" wurde zu „│"). Jetzt:
 * Backing = gerundete Anzeige-Geraetepixel (`resW*shown*dpr`), CSS-Skala =
 * `cssW / w`. Damit rastert das HUD 1:1 auf das, was der Bildschirm zeigt:
 * 1280x720-Fenster/native → 1152x720 (k=1, Glyphen 5x7), 640x360/host →
 * 640x360 (k=1). Auf dem Zielgeraet (Backing = Anzeige-Geraetepixel) aendert
 * sich NICHTS: 2560x1600-Backing, gezeigt auf 1280x800 CSS mit dpr 2 →
 * w = 2560, Skala 0,5 — bitgleich zum Stand vor dieser Nachbesserung.
 */
export function hudOverlaySize(
  resW: number, resH: number, shown: number, dpr: number = activeDpr(),
): { w: number; h: number; scale: number } {
  const cssW = resW * shown;
  const w = Math.max(1, Math.round(cssW * Math.max(1, dpr)));
  const scale = w > 0 ? cssW / w : 1;
  return { w, h: Math.max(1, Math.round(resH * shown * Math.max(1, dpr))), scale };
}

/**
 * CSS-Stufe (CSS px je Backing-px) aus dem viewport-CSS-px-Fit UND dem DPR:
 * Geräte-Stufe = floor(min(viewport-device-px / Backing-px)) — ganzzahlig
 * (crisp-Regel, hudScaleStep) — und darauf die CSS-Stufe = Stufe / dpr
 * (fraktionale CSS-px sind ok: CSS-Größe × dpr = Stufe × Backing exakt).
 * Stufe 0 (dpr < 1 oder Mini-Viewport): Legacy CSS-Stufe 1 — bitgleich zum
 * Stand vor der Lane (`max(1, floor(min-fit))`), kein erzwungener Überlauf.
 * `dpr` defaultet auf das aktive devicePixelRatio — main.ts bleibt NICHT
 * geändert (Kepler-Pfad dieser Lane): die Stufen-Logik liegt lokal hier.
 * Tests reichen dpr explizit (rein, deterministisch).
 */
export function hudDisplayScale(
  viewW: number, viewH: number, resW: number, resH: number,
  dpr: number = activeDpr(),
): number {
  const step = hudDprStep(viewW, viewH, resW, resH, dpr);
  return step >= 1 ? step / dpr : 1;
}

/** Anzeige-Größe: CSS-px (Stufe/dpr × Backing) — device-exakt ganzzahlig. */
export function hudDisplaySize(viewW: number, viewH: number, resW: number, resH: number, dpr: number = activeDpr()): {
  w: number; h: number; scale: number;
} {
  const scale = hudDisplayScale(viewW, viewH, resW, resH, dpr);
  return { w: resW * scale, h: resH * scale, scale };
}

/**
 * K1 (Lane m11-render3d-entry-hud): tatsaechlich angezeigte CSS-Skala.
 *
 * `hudDisplayScale` liefert im Stufe-0-Fall (Backing GROESSER als der
 * Viewport — z. B. Default `res`=native 2560x1600 im 1280x720-Fenster) bewusst
 * die Legacy-CSS-Stufe 1 (Bestands-Pin tests/render3d-hud-dpr.test.ts). Die
 * Buehne waere dann groesser als das Fenster; `body` zentriert sie
 * (src/render3d/index.html: flex center) und der oben am Frame verankerte
 * HUD-Kern (Strip y=0, HP y=15, Level/Timer y=1) liegt komplett ausserhalb des
 * Viewports — K0-Befund: 61440 Strip-Pixel gezeichnet, 0 auf dem Schirm.
 *
 * Diese Funktion klemmt die Anzeige auf den exakten Viewport-Fit
 * (`min(viewW/resW, viewH/resH)`), sobald die gewuenschte Skala groesser ist.
 * Szene und HUD teilen danach WEITERHIN eine Skala (deckungsgleich), der Kern
 * sitzt an der Fenster-Oberkante. Ganzzahlige Geraete-Stufen (>= 1) sind
 * unveraendert — der Pfad greift nur, wenn die Anzeige sonst ueberliefe.
 * Degenerierter Viewport (0 px, z. B. vor dem ersten Layout) → unveraendert.
 */
export function hudShownScale(
  viewW: number, viewH: number, resW: number, resH: number, scale: number,
): number {
  const fit = Math.min(viewW / resW, viewH / resH);
  return fit > 0 && scale > fit ? fit : scale;
}

// ---------------------------------------------------------------------------
// Native-Frame-Inhaltsskalierung (Lane m11-render3d-hud-native-skalierung K2)
// ---------------------------------------------------------------------------

/**
 * Referenz-Frame der HUD-Inhaltsskalierung: der 1280×720-Frame der
 * hud-gesamt-abnahme (Lane m11-render3d-hud-gesamt-abnahme, AD PASS 4,5/5).
 * K1-Befund dieser Lane (Probe scripts/m11-hud-native-probe.mjs): die
 * HUD-Zonen sind im nativen Frame (`?res=native`, 2560×1600 — Gerät-Standard
 * Redmi Pad) exakt Faktor 2 unterproportional, weil hud-core-Anker auf
 * 640er-Basis fixe Pixelgrößen haben (Boss-Leiste 236 px = 9,2 % Framebreite
 * statt 18,4 % in der Referenz; Band-Regel >= 15 % verletzt).
 */
export const HUD_CONTENT_REF_W = 1280;
export const HUD_CONTENT_REF_H = 720;

/**
 * Inhalts-Stufe (rein): ganzzahliger Faktor k, mit dem das HUD-VM auf der
 * gegenüber dem Backing verkleinerten Inhaltsauflösung gerechnet und beim
 * Draw ganzzahlig hochskaliert wird (createHudOverlay.draw). **floor + max 1**
 * (Begründung wie hudScaleStep): k füllt nie mehr als das Backing
 * (Inhaltsauflösung = floor(Backing/k) ≥ Referenz), ganzzahlig = crisp-Regel
 * (Nearest-Hochskalierung ganzzahliger Glyph-/Icon-Kanten → 0 Mixel).
 * k = 1 für alle Frames ≤ Referenz — 640/780/1280/960/1920-Pfade sind
 * BITGLEICH zum Stand vor dieser Lane (Erhalt-Pflicht hud-gesamt-Gates).
 */
export function hudContentScaleStep(width: number, height: number): number {
  return Math.max(1, Math.min(
    Math.floor(width / HUD_CONTENT_REF_W),
    Math.floor(height / HUD_CONTENT_REF_H),
  ));
}

/**
 * Prüft Ops auf die crisp-Regel (K3): alle Koordinaten/Breiten ganzzahlig,
 * nichts außerhalb des Overlay-Puffers, Alpha in [0,1]. Rückgabe: Liste von
 * Verstoß-Strings (leer = sauber). Rein — Probe und Tests konsumieren sie.
 */
export function auditHudOps(ops: HudOp[], width: number, height: number): string[] {
  const bad: string[] = [];
  const int = (v: number): boolean => Number.isInteger(v);
  ops.forEach((op, i) => {
    const where = `op[${i}] ${op.kind}`;
    if (op.kind === "rect") {
      if (!int(op.x) || !int(op.y) || !int(op.w) || !int(op.h)) bad.push(`${where}: fraktional`);
      if (op.x < 0 || op.y < 0 || op.x + op.w > width || op.y + op.h > height) bad.push(`${where}: außerhalb`);
      if (!int(op.alpha * 100)) bad.push(`${where}: fraktales Alpha`);
    } else if (op.kind === "icon") {
      if (!int(op.x) || !int(op.y) || !int(op.w) || !int(op.h)) bad.push(`${where}: fraktional`);
      if (op.x < 0 || op.y < 0 || op.x + op.w > width || op.y + op.h > height) bad.push(`${where}: außerhalb`);
    } else if (op.kind === "textScaled") {
      // K1: ganzzahlige Glyph-Skala (Mixel-Regel) + Bounds über die skalierte
      // Glyphenfläche (Advance×Skala breit, GLYPH_H×Skala hoch).
      if (!int(op.x) || !int(op.y) || !int(op.scale) || op.scale < 1) bad.push(`${where}: fraktional`);
      const w = op.text.length * GLYPH_ADVANCE * op.scale;
      const h = GLYPH_H * op.scale;
      if (op.x < 0 || op.y < 0 || op.x + w > width || op.y + h > height) bad.push(`${where}: außerhalb`);
    } else {
      if (!int(op.x) || !int(op.y)) bad.push(`${where}: fraktional`);
      if (op.x < 0 || op.y < 0 || op.x > width || op.y + GLYPH_H > height) bad.push(`${where}: außerhalb`);
    }
  });
  return bad;
}

// ---------------------------------------------------------------------------
// Level-up-Panel (Lane m11-render3d-hud-levelup-panel K1)
// ---------------------------------------------------------------------------

/**
 * Grafik-Todo v2 3.6 🟡: das Level-up-Panel im Pixelstil als HUD-Overlay.
 *
 * Draw-Details sind 1:1 aus dem v1-Panel gespiegelt (src/scenes/UI.ts
 * createLevelUpUI/showOffers/levelUpPanelBoxes — nur gelesen, fremder Bereich):
 * Dim ink @0.86 über allem (v1 levelGroup depth 100), Titel "LEVEL UP"
 * (lantern, Glyph-Skala 2), Untertitel "STUFE n - WÄHLE EINE BELOHNUNG"
 * (mist), Karten nightMid + 2-px-nightSlate-Stroke, Icon-Slot nightDeep +
 * ink-Stroke (Icon 16×16 @ Skala 3 = 48 px), Trennlinie nightSlate,
 * Nummer (lantern), Name (candleWhite), "NEU|STUFE n" (amber), 3
 * Beschreibungszeilen (mist, Wortumbruch wie v1 wrapText), Fußzeile (fog).
 *
 * Zustandsquelle: der Levelup-Ereignisring (SIM_EVENT.LEVEL_UP, aux = neues
 * Level — Vertrag src/sim/events.ts pushLevelUp; Kapazität
 * SIM_LEVELUP_EVENT_CAPACITY aus src/render3d/simSource.ts). `LevelupPanelFeed`
 * konsumiert den Ring (SimEventHandler) und hält den Panel-Zustand mit
 * CACHES (keine Angebot-Neuberechnung im Frame-Pfad). Angebote = v1-Vertrag
 * generateOffers (src/logic/levelup.ts), deterministisch aus dem Level
 * (levelupOfferSeed → SeededRng).
 *
 * Timeout-Vertrag: v1 pausiert die Welt, bis gewählt wurde. Der HUD-Overlay-
 * Pfad hat keine Eingangsverkabelung (main.ts bleibt unangetastet — belegter
 * Bereich), daher schließt das Panel nach LEVELUP_PANEL_TIMEOUT_S ohne Auswahl
 * und sofort nach `pick()`. Die Demo-Quelle (demoLevelupPanelSource, Default
 * bis zur main.ts-Verkabelung — dort EINE Zeile: setLevelupPanelSource
 * (Ring-Feed)) blendet im Fenster LEVELUP_PANEL_DEMO_VISIBLE_S je Level-
 * Grenze deterministisch ein.
 */

/** Panel-Konstanten (Spiegel UI.ts LEVELUP_*; 270er-Proportionen, mittig). */
export const LEVELUP_PANEL_BAND_H = 270;
export const LEVELUP_PANEL_TITLE_Y = 36;
export const LEVELUP_PANEL_TITLE_TEXT = "LEVEL UP";
export const LEVELUP_PANEL_TITLE_SCALE = 2;
export const LEVELUP_PANEL_SUBTITLE_Y = 56;
export const LEVELUP_PANEL_CARD_GAP = 18;
export const LEVELUP_PANEL_CARD_CY = 158;
export const LEVELUP_PANEL_CARD_H = 150;
export const LEVELUP_PANEL_SLOT_CY = 112;
export const LEVELUP_PANEL_SLOT_SIZE = 60;
export const LEVELUP_PANEL_ICON_SCALE = 3;
export const LEVELUP_PANEL_DIVIDER_Y = 148;
export const LEVELUP_PANEL_NUMBER_Y = 88;
export const LEVELUP_PANEL_NAME_Y = 154;
export const LEVELUP_PANEL_LEVEL_Y = 166;
export const LEVELUP_PANEL_DESC_Y = 180;
export const LEVELUP_PANEL_DESC_PITCH = 12;
// K2 (m11-render3d-main-levelup-anschluss): Evolutionspfad-Zeilen zwischen
// Untertitel und Karten — Spiegel UI.ts LEVELUP_HINT_Y/LEVELUP_HINT_PITCH
// (v1-Positionen, PixelText center @ 66/74 + oy).
export const LEVELUP_PANEL_HINT_Y = 66;
export const LEVELUP_PANEL_HINT_PITCH = 8;
export const LEVELUP_PANEL_FOOT_TEXT = "1-3, PFEILE + ENTER ODER MAUS";
/** Dim über allem (v1: rectangle ink @ 0.86, levelGroup depth 100). */
export const LEVELUP_PANEL_DIM_ALPHA = 0.86;

/** Timeout-Vertrag (s): Panel schließt ohne Auswahl — v2-Overlay-Pfad. */
export const LEVELUP_PANEL_TIMEOUT_S = 20;
/** Demo-Quelle: Sichtfenster je Level-Grenze (demoHudCoreState: 20-s-Raster). */
export const LEVELUP_PANEL_DEMO_VISIBLE_S = 12;

// --- Karten-Geometrie als reine Funktionen (K2 m11-render3d-levelup-wahl-echt) ---
// EINE Quelle für Render (levelupPanelViewModel) UND Eingabe (main.ts pointerdown):
// Klick-Koordinaten werden gegen DIESELBEN Rechtecke geprüft, die gezeichnet
// werden — kein zweites Layout, keine DOM-Abhängigkeit, unit-testbar.

/** Eine Level-up-Karte als Rechteck (Spielpixel der Content-Auflösung). */
export interface LevelupCardRect {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Rein: Kartenbreite der 3 Karten (Spiegel v1 levelUpPanelBoxes). */
export function levelupCardWidth(viewportW: number): number {
  return Math.max(120, Math.min(160, Math.floor((viewportW - 32 - 2 * LEVELUP_PANEL_CARD_GAP) / 3)));
}

/**
 * Rein: Karten-Rechtecke der Level-up-Wahl (Default 3 Karten) für einen
 * Viewport in Spielpixeln — exakt die Geometrie, die `levelupPanelViewModel`
 * rendert (270er-Band mittig, Karten nightMid, gleiche Gaps).
 */
export function levelupCardRects(
  viewportW: number,
  viewportH: number,
  count = 3,
): LevelupCardRect[] {
  const oy = Math.round((viewportH - LEVELUP_PANEL_BAND_H) / 2);
  const cx = Math.round(viewportW / 2);
  const gap = LEVELUP_PANEL_CARD_GAP;
  const cardW = levelupCardWidth(viewportW);
  const y = LEVELUP_PANEL_CARD_CY + oy - Math.floor(LEVELUP_PANEL_CARD_H / 2);
  const out: LevelupCardRect[] = [];
  for (let i = 0; i < Math.max(0, Math.min(3, count)); i++) {
    const cardX = cx + (i - 1) * (cardW + gap);
    out.push({ index: i, x: cardX - Math.floor(cardW / 2), y, w: cardW, h: LEVELUP_PANEL_CARD_H });
  }
  return out;
}

/**
 * Rein: getroffene Karte (Index 0..2) oder -1 (außerhalb/keine Karte).
 * Halboffene Intervalle [x, x+w) — Kartenkanten gehören nie zu zwei Karten.
 */
export function levelupCardIndexAt(
  x: number,
  y: number,
  viewportW: number,
  viewportH: number,
  count = 3,
): number {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return -1;
  for (const r of levelupCardRects(viewportW, viewportH, count)) {
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return r.index;
  }
  return -1;
}

/**
 * K3c (Reviewer-Befund): Pointer im CLIENT-Raum → getroffene Karte.
 *
 * Die Kette hat DREI Räume: Client-CSS → Canvas-Backing (`canvas.width`, z. B.
 * 2560 bei `?res=native`) → Content-Auflösung (`floor(backing / k)`, k =
 * `hudContentScaleStep`, z. B. 2). Das Panel wird auf der CONTENT-Auflösung
 * geplant und k-fach hochgerastert — die Kartenrechtecke sind also Content-
 * Pixel. Ohne die Division durch k trifft der Klick bei k=2 daneben (Review:
 * sichtbare Kartenmitte lieferte -1, die Dim-Fläche links lieferte 0/1).
 *
 * Rein und ohne DOM: `rect` ist das `getBoundingClientRect()` des Overlay-
 * Canvas (nur left/top/width/height werden gelesen), `canvasW/H` die Backing-
 * Größe. k = 1 ⇒ bitgleich zur einfachen Umrechnung.
 */
export function levelupCardIndexAtClient(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  canvasW: number,
  canvasH: number,
  count = 3,
): number {
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return -1;
  if (!(rect.width > 0) || !(rect.height > 0)) return -1;
  const k = hudContentScaleStep(canvasW, canvasH);
  const bx = ((clientX - rect.left) * canvasW) / rect.width;
  const by = ((clientY - rect.top) * canvasH) / rect.height;
  return levelupCardIndexAt(
    Math.floor(bx / k), Math.floor(by / k),
    Math.floor(canvasW / k), Math.floor(canvasH / k),
    count,
  );
}

/** Level-up-Panel-Zustand (aus dem Ereignisring, caching-freundlich). */
export interface LevelupPanelFields {
  /** Neues Level (aux des LEVEL_UP-Ereignisses). */
  level: number;
  /** Bis zu 3 Angebote (v1-Vertrag generateOffers, deterministisch). */
  offers: Offer[];
  /** Sekunden seit Level-Up (Timeout-Vertrag). */
  elapsed_s: number;
  /** Fokussierte Karte (v1: selected, Start 0) — goldene Kartenfassung. */
  focusIndex?: number;
  /**
   * K2 (m11-render3d-main-levelup-anschluss): bereite Evolutionen als Namen
   * (evolutionReadyList über den ECHTEN Besitz, Quelle main.ts/PowerupsLayer-
   * build). Fehlt/leer → keine hint-Zeilen (wie v1: leer = kein Pfad bereit).
   */
  evoReady?: string[];
}

/**
 * Deterministischer Angebots-Seed: gleiche Level-Stufe → gleicher Seed →
 * gleiche 3 Optionen (K3-Pin). Reine Funktion.
 */
export function levelupOfferSeed(level: number): number {
  return ((level * 7919 + 0x5f37) >>> 0);
}

/** Demo-Besitz (Spiegel demoHudCoreState — dieselben Items, dokumentiert). */
const LEVELUP_DEMO_WEAPONS: { id: string; level: number }[] = [
  { id: "ember", level: 2 },
  { id: "frost", level: 1 },
];
const LEVELUP_DEMO_PASSIVES: { id: string; level: number }[] = [
  { id: "boots", level: 1 },
  { id: "tome", level: 3 },
];

/**
 * Demo-Angebote je Level, memoisiert (Muster Glyph-Cache: gleiche Level-Stufe
 * → DASSELBE Array-Objekt, keine Neuberechnung/Allokation im Frame-Pfad).
 */
const demoLevelupOfferCache = new Map<number, Offer[]>();

function demoLevelupOffers(level: number): Offer[] {
  let offers = demoLevelupOfferCache.get(level);
  if (!offers) {
    offers = generateOffers(
      LEVELUP_DEMO_WEAPONS, LEVELUP_DEMO_PASSIVES, new SeededRng(levelupOfferSeed(level)),
    );
    demoLevelupOfferCache.set(level, offers);
  }
  return offers;
}

/**
 * Ergebnis einer Level-up-Entscheidung (K2 m11-render3d-levelup-wahl-echt):
 * die beim Öffnen gecachten Panel-`offers` + der gewählte Index. Genau dieses
 * Objektpaar wendet der Grant an (`PowerupsLayer.grantLevelUp`) — eine
 * Angebots-SSOT für Anzeige UND Build.
 */
export interface LevelupResolution {
  /** Neues Level (aux des LEVEL_UP-Ereignisses). */
  level: number;
  /** Die angezeigten Angebote (dieselbe Liste wie das Panel). */
  offers: Offer[];
  /** Gewählter Index (0..offers.length-1); Timeout = 0. */
  index: number;
  /** true = 20-s-Fallback (Angebot 0 ohne Eingabe), false = echte Wahl. */
  timeout: boolean;
}

/**
 * Levelup-Ereignisring → Panel-Zustand (K1). Implementiert SimEventHandler
 * (Konsum via SimEventRing.drain) und hält GEN EIN aktives Level-Up; ein
 * weiteres LEVEL_UP-Ereignis ersetzt das Pending (v1: pendingLevelUps-Kette
 * — die HUD-Seite zeigt je Ereignis ein Panel). Angebot wird EINMAL beim
 * ersten `fields`-Aufruf erzeugt und im Slot gehalten (keine Frame-Allokation).
 *
 * K2 (m11-render3d-levelup-wahl-echt): `begin()` erzeugt die Angebote SOFORT
 * beim Ereignis (Spielermodus, Angebots-SSOT), `pick()`/Timeout liefern eine
 * `LevelupResolution`, die der Entry über `takeResolution()` abholt und
 * grantet. `onSimEvent`/`fields`/`pick` bleiben für den Bot-/Demo-Pfad
 * vertraglich unverändert (kein Verhaltens-Change ohne `begin`).
 */
export class LevelupPanelFeed implements SimEventHandler {
  private pending: { level: number; at: number; offers: Offer[] | null } | null = null;
  private resolution: LevelupResolution | null = null;
  /** K3: gestaute Level-Ups (mehrere Schwellen in EINEM Tick, z. B. Truhen-XP). */
  private backlog: number[] = [];

  onSimEvent(event: Readonly<SimEvent>): void {
    if (event.kind !== SIM_EVENT.LEVEL_UP) return;
    this.pending = { level: event.aux, at: -1, offers: null };
  }

  /**
   * K2: Level-Up eröffnen und die Angebote SOFORT aus dem Build erzeugen
   * (dieselbe Funktion/Seed wie die Anzeige: generateOffers +
   * levelupOfferSeed(level)). Spielermodus-Pfad; Bot-Pfad nutzt onSimEvent.
   * K3: Ist schon ein Panel offen (mehrere Stufen in einem Tick), wird die
   * Stufe GESTAUT und nach der Wahl per `resume()` mit dem dann aktuellen
   * Build eröffnet — kein Level-Up geht verloren (v1: pendingLevelUps-Kette).
   * K3c: Liefert `generateOffers` nichts (alles gemaxt), wird GAR KEIN Panel
   * geöffnet — sonst stünde die Welt 20 s ohne Wahlmöglichkeit still
   * (v1-Verhalten: leer = stiller No-op).
   */
  begin(
    level: number,
    weapons: readonly { id: string; level: number }[],
    passives: readonly { id: string; level: number }[],
  ): void {
    if (this.pending) {
      this.backlog.push(level);
      return;
    }
    const offers = generateOffers(weapons, passives, new SeededRng(levelupOfferSeed(level)));
    if (offers.length === 0) return; // nichts anzubieten → kein Panel, kein Pause-Loch
    this.pending = { level, at: -1, offers };
  }

  /**
   * K3: nächste gestaute Stufe eröffnen (nachdem die vorige Wahl grantet ist —
   * Angebote deshalb aus dem DANN aktuellen Build). No-op ohne Rückstau.
   */
  resume(
    weapons: readonly { id: string; level: number }[],
    passives: readonly { id: string; level: number }[],
  ): void {
    if (this.pending || this.backlog.length === 0) return;
    this.begin(this.backlog.shift()!, weapons, passives);
  }

  /** Anzahl gestauter Level-Ups (Beleg/Tests). */
  get queued(): number {
    return this.backlog.length;
  }

  /** Panel-Zustand zur Zeit `time` (null = geschlossen). Rein lesend. */
  fields(
    time: number,
    weapons: readonly { id: string; level: number }[],
    passives: readonly { id: string; level: number }[],
  ): LevelupPanelFields | null {
    const p = this.pending;
    if (!p) return null;
    if (p.at < 0) {
      // Erste Abfrage nach dem Ereignis: Fenster starten, Angebot EINMAL bauen.
      p.at = time;
      if (!p.offers) {
        p.offers = generateOffers(weapons, passives, new SeededRng(levelupOfferSeed(p.level)));
      }
    }
    const elapsed = time - p.at;
    if (elapsed >= LEVELUP_PANEL_TIMEOUT_S) {
      // K2: definierter Fallback — Timeout wendet Angebot 0 an und gibt die
      // Wahl frei (der Entry grantet die Resolution; ohne Entry passiert wie
      // bisher nichts).
      if (p.offers && p.offers.length > 0) {
        this.resolution = { level: p.level, offers: p.offers, index: 0, timeout: true };
      }
      this.pending = null;
      return null;
    }
    return { level: p.level, offers: p.offers!, elapsed_s: elapsed };
  }

  /**
   * Auswahl-Vertrag (v1 pickLevelUp: Panel schließt sofort). K2: liefert die
   * `LevelupResolution` (Angebote + Index) für den Grant — `null`, wenn kein
   * Panel offen oder (Bot-Pfad ohne `begin`) noch keine Angebote erzeugt sind.
   * Ein Index außerhalb der Liste wird auf die gültige Liste geklemmt.
   */
  pick(index = 0): LevelupResolution | null {
    const p = this.pending;
    if (!p) return null;
    this.pending = null;
    if (!p.offers || p.offers.length === 0) return null;
    const clamped = Math.max(0, Math.min(p.offers.length - 1, Math.trunc(index)));
    const resolution = { level: p.level, offers: p.offers, index: clamped, timeout: false };
    this.resolution = resolution;
    return resolution;
  }

  /**
   * K2: die noch nicht grantete Entscheidung abholen (Entry, 1x je Frame).
   * Genau EIN Verbrauch — kein Doppel-Grant bei wiederholtem Polling.
   */
  takeResolution(): LevelupResolution | null {
    const r = this.resolution;
    this.resolution = null;
    return r;
  }

  /** Szenen-Reset (Pause-Ende, Run-Neustart) — wie SimEventRing.reset. */
  reset(): void {
    this.pending = null;
    this.resolution = null;
    this.backlog.length = 0;
  }

  /** Panel offen (unabhängig vom Timeout-Fenster)? */
  get open(): boolean {
    return this.pending !== null;
  }
}

// --- Demo-Quelle (Default bis zur main.ts-Verkabelung) ----------------------

/** Top-Zeile "LV n" → Level (rein; Quelle demoHudCoreState/hudTopLineTexts). */
export function parseHudTopLevel(text: string): number {
  const n = Number.parseInt(text.replace(/[^0-9]/g, ""), 10);
  return Number.isNaN(n) ? 1 : n;
}

/** Timer-Zeile "MM:SS" → Sekunden (rein; Quelle hudTopLineTexts). */
export function parseHudTimerSeconds(text: string): number {
  const m = /^(\d+):(\d+)$/.exec(text.trim());
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Panel-Zustandsquelle für die Browser-Verkabelung (Seam, Muster HudStateSource). */
export type LevelupPanelSource = (vm: HudViewModel) => LevelupPanelFields | null;

/**
 * Demo-Fenster (rein): Panel im ersten LEVELUP_PANEL_DEMO_VISIBLE_S des
 * 20-s-Level-Rasters ab Level 2 — deterministisch, vom Test gepinnt.
 */
export function demoLevelupPanelFields(level: number, timerSeconds: number): LevelupPanelFields | null {
  if (level < 2) return null;
  const elapsed = timerSeconds % 20;
  if (elapsed >= LEVELUP_PANEL_DEMO_VISIBLE_S) return null;
  return { level, offers: demoLevelupOffers(level), elapsed_s: elapsed };
}

/**
 * Demo-Quelle: deterministisch aus dem Demo-HUD-Zustand (Level-Raster 20 s).
 * Liest NUR die Top-Zeilen-Texte des ViewModels — bis zur main.ts-Verkabelung
 * (EINE Zeile: setLevelupPanelSource(Ring-Feed)) zeigt der Live-Einstieg das
 * Panel so.
 */
const demoLevelupPanelSource: LevelupPanelSource = (vm) =>
  demoLevelupPanelFields(parseHudTopLevel(vm.top.level.text), parseHudTimerSeconds(vm.top.timer.text));

let levelupPanelSource: LevelupPanelSource | null = null;

/** Verkabelung (später in main.ts, EINE Zeile): Quelle setzen (null → Demo). */
export function setLevelupPanelSource(source: LevelupPanelSource | null): void {
  levelupPanelSource = source;
}

// --- Panel-Geometrie (Spiegel levelUpPanelBoxes, UI.ts nur gelesen) ---------

/** Icon-Grid-Key eines Angebots (Spiegel iconKeyForOffer, src/gfx/icons.ts). */
export function levelupOfferGridKey(kind: "weapon" | "passive", id: string): string {
  const prefix = kind === "weapon" && isEvolutionWeapon(id) ? "evo" : kind;
  return `${prefix}_${id}`;
}

/** Wortumbruch (Spiegel wrapText, UI.ts nur gelesen — max. 3 Zeilen). */
/**
 * K2 (m11-render3d-main-levelup-anschluss): Evolutionspfad-Zeilen für das
 * Panel (Spiegel levelUpEvolutionHint, UI.ts nur gelesen — verlustfrei auf
 * max. 2 Zeilen). Quelle sind die NAMEN der bereiten Evolutionen aus dem
 * echten Besitz (fields.evoReady, main.ts/PowerupsLayer-build); leer = keine
 * Zeilen (wie v1: leer = kein Pfad bereit).
 */
function levelupHintLines(names: readonly string[] | undefined, maxChars: number): string[] {
  if (!names || names.length === 0) return [];
  if (names.length === 1) {
    return slotNameLines(`EVOLUTION BEREIT: ${names[0].toUpperCase()}`, maxChars).slice(0, 2);
  }
  return [`EVOLUTION BEREIT (${names.length})`, `U.A. ${names[0].toUpperCase()}`];
}

function levelupWrapText(text: string, maxChars: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length > maxChars && current.length > 0) {
      lines.push(current.trim());
      current = word;
    } else {
      current = (current + " " + word).trim();
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

/** Eine Panel-Karte (Angebot) im ViewModel. */
export interface LevelupPanelCard {
  index: number;
  card: AnchorBox;
  slot: AnchorBox;
  icon: AnchorBox;
  divider: AnchorBox;
  /** Karte fokussiert (v1 highlight: goldene Fassung, Start Karte 0). */
  focused: boolean;
  number: { text: string; x: number; y: number };
  name: { text: string; x: number; y: number };
  level: { text: string; x: number; y: number };
  desc: { text: string; x: number; y: number }[];
  gridKey: string;
}

/** Panel-ViewModel (alle Boxen ganzzahlig, Spiegel der v1-Proportionen). */
export interface LevelupPanelViewModel {
  dim: AnchorBox;
  frame: AnchorBox;
  title: { text: string; x: number; y: number; scale: number };
  subtitle: { text: string; x: number; y: number };
  foot: { text: string; x: number; y: number };
  /** K2: Evolutionspfad-Zeilen (max. 2, leer = kein Pfad bereit — wie v1). */
  hints: { text: string; x: number; y: number }[];
  cards: LevelupPanelCard[];
  /** Flache Box-Liste (ohne Dim) für Überlappungs-/Bounds-Prüfungen. */
  boxes: Record<string, AnchorBox>;
}

/**
 * Level-up-Panel-Zustand → ViewModel (rein, deterministisch). Geometrie wie
 * v1 levelUpPanelBoxes: 270er-Band mittig in der Höhe, Karten nightMid,
 * Text-Anker auf den v1-Koordinaten. `width`/`height` = HUD-Backing (Spielpixel).
 */
export function levelupPanelViewModel(
  width: number,
  height: number,
  fields: LevelupPanelFields,
): LevelupPanelViewModel {
  const oy = Math.round((height - LEVELUP_PANEL_BAND_H) / 2);
  const cx = Math.round(width / 2);
  const gap = LEVELUP_PANEL_CARD_GAP;
  const cardW = levelupCardWidth(width);
  const frameW = Math.min(width - 24, cardW * 3 + gap * 2 + 28);
  const frame: AnchorBox = { x: cx - Math.floor(frameW / 2), y: 24 + oy, w: frameW, h: 220 };
  const titleChars = LEVELUP_PANEL_TITLE_TEXT.length;
  const titleW = titleChars * GLYPH_ADVANCE * LEVELUP_PANEL_TITLE_SCALE;
  const title = {
    text: LEVELUP_PANEL_TITLE_TEXT,
    x: cx - Math.floor(titleW / 2),
    y: LEVELUP_PANEL_TITLE_Y + oy,
    scale: LEVELUP_PANEL_TITLE_SCALE,
  };
  const subtitleText = `STUFE ${fields.level} - WÄHLE EINE BELOHNUNG`;
  const subtitle = {
    text: subtitleText,
    x: cx - Math.floor((subtitleText.length * GLYPH_ADVANCE) / 2),
    y: LEVELUP_PANEL_SUBTITLE_Y + oy,
  };
  const foot = {
    text: LEVELUP_PANEL_FOOT_TEXT,
    x: cx - Math.floor((LEVELUP_PANEL_FOOT_TEXT.length * GLYPH_ADVANCE) / 2),
    y: height - 14,
  };
  // K2 (m11-render3d-main-levelup-anschluss): Evolutionspfad-Zeilen zwischen
  // Untertitel und Karten — v1-Positionen (66/74 + oy), zentriert, max. 2.
  const hints = levelupHintLines(fields.evoReady, Math.max(20, Math.floor((frameW - 20) / 6)))
    .map((text, i) => ({
      text,
      x: cx - Math.floor((text.length * GLYPH_ADVANCE) / 2),
      y: LEVELUP_PANEL_HINT_Y + i * LEVELUP_PANEL_HINT_PITCH + oy,
    }));
  const wrapChars = Math.max(16, Math.floor((cardW - 10) / 6));
  const focusIndex = Math.max(0, Math.min(fields.offers.length - 1, fields.focusIndex ?? 0));
  const cardRects = levelupCardRects(width, height, fields.offers.length);
  const cards: LevelupPanelCard[] = [];
  const boxes: Record<string, AnchorBox> = {
    frame,
    title: { x: title.x, y: title.y, w: titleW, h: GLYPH_H * title.scale },
    subtitle: { x: subtitle.x, y: subtitle.y, w: subtitleText.length * GLYPH_ADVANCE, h: GLYPH_H },
    foot: { x: foot.x, y: foot.y, w: LEVELUP_PANEL_FOOT_TEXT.length * GLYPH_ADVANCE, h: GLYPH_H },
  };
  for (let i = 0; i < fields.offers.length; i++) {
    const offer = fields.offers[i];
    const rect = cardRects[i];
    if (!rect) break; // K3c-Guard: mehr als 3 Angebote → kein Rechteck (nie im Vertrag)
    const cardX = cx + (i - 1) * (cardW + gap);
    const textX = cardX - Math.floor(cardW / 2) + 4;
    const card: AnchorBox = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
    const slot: AnchorBox = {
      x: cardX - Math.floor(LEVELUP_PANEL_SLOT_SIZE / 2),
      y: LEVELUP_PANEL_SLOT_CY + oy - Math.floor(LEVELUP_PANEL_SLOT_SIZE / 2),
      w: LEVELUP_PANEL_SLOT_SIZE, h: LEVELUP_PANEL_SLOT_SIZE,
    };
    const iconHalf = (HUD_ICON_CELL * LEVELUP_PANEL_ICON_SCALE) / 2;
    const icon: AnchorBox = {
      x: cardX - iconHalf, y: LEVELUP_PANEL_SLOT_CY + oy - iconHalf,
      w: iconHalf * 2, h: iconHalf * 2,
    };
    const divider: AnchorBox = { x: textX, y: LEVELUP_PANEL_DIVIDER_Y + oy, w: cardW - 8, h: 1 };
    const num = { text: `${i + 1}`, x: textX + 2, y: LEVELUP_PANEL_NUMBER_Y + oy };
    const nameText = offer.name.toUpperCase();
    const name = { text: nameText, x: textX, y: LEVELUP_PANEL_NAME_Y + oy };
    const levelText = `${offer.isNew ? "NEU" : "STUFE"} ${offer.level}`;
    const level = { text: levelText, x: textX, y: LEVELUP_PANEL_LEVEL_Y + oy };
    const desc = levelupWrapText(offer.description, wrapChars).map((line, li) => ({
      text: line, x: textX, y: LEVELUP_PANEL_DESC_Y + li * LEVELUP_PANEL_DESC_PITCH + oy,
    }));
    cards.push({ index: i, card, slot, icon, divider, focused: i === focusIndex, number: num, name, level, desc, gridKey: levelupOfferGridKey(offer.kind, offer.id) });
    boxes[`card-${i}`] = card;
    boxes[`slot-${i}`] = slot;
    boxes[`icon-${i}`] = icon;
    boxes[`divider-${i}`] = divider;
    boxes[`number-${i}`] = { x: num.x, y: num.y, w: num.text.length * GLYPH_ADVANCE, h: GLYPH_H };
    boxes[`name-${i}`] = { x: name.x, y: name.y, w: name.text.length * GLYPH_ADVANCE, h: GLYPH_H };
    boxes[`level-${i}`] = { x: level.x, y: level.y, w: level.text.length * GLYPH_ADVANCE, h: GLYPH_H };
    desc.forEach((d, li) => {
      boxes[`desc-${i}-${li}`] = { x: d.x, y: d.y, w: d.text.length * GLYPH_ADVANCE, h: GLYPH_H };
    });
  }
  hints.forEach((h, hi) => {
    boxes[`hint-${hi}`] = { x: h.x, y: h.y, w: h.text.length * GLYPH_ADVANCE, h: GLYPH_H };
  });
  return { dim: { x: 0, y: 0, w: width, h: height }, frame, title, subtitle, foot, hints, cards, boxes };
}

// --- Panel-Ops (rein; konsumiert das bestehende Glyph-System) ---------------

/**
 * Panel-ViewModel → Ops in v1-Zeichenreihenfolge (Dim → Rahmen → Titel →
 * Untertitel → Karten → Fußzeile). Konsumiert NUR das bestehende HUD-Glyph-
 * System (GLYPH_W/GLYPH_H/GLYPH_ADVANCE über textDrawX/cache.key — kein
 * eigener Font-Pfad); der Titel nutzt den textScaled-Op (ganzzahlige Skala 2,
 * wie v1 PixelText.setScale(2)).
 */
export function planLevelupPanelOps(vm: LevelupPanelViewModel, cache: HudTextCache): HudOp[] {
  const ops: HudOp[] = [];
  const rect = (x: number, y: number, w: number, h: number, colorIndex: number, alpha = 1): void => {
    if (w <= 0 || h <= 0) return;
    ops.push({ kind: "rect", x, y, w, h, colorIndex, alpha });
  };
  // Dim über allem (v1-Vertrag). Vom 0-Überlappungs-Check AUSGENOMMEN
  // (alpha < 1) — der Scrim liegt by design über dem kompletten HUD.
  rect(vm.dim.x, vm.dim.y, vm.dim.w, vm.dim.h, C.ink, LEVELUP_PANEL_DIM_ALPHA);
  // Rahmen: nightSlate-Stroke + nightDeep-Platte (HUD-Platten-Familie wie
  // boss-banner Platte; v1 nutzt ui_frame-Nineslice — hier 2 Ops, ganzzahlig).
  rect(vm.frame.x, vm.frame.y, vm.frame.w, vm.frame.h, C.nightSlate);
  rect(vm.frame.x + 1, vm.frame.y + 1, vm.frame.w - 2, vm.frame.h - 2, C.nightDeep);
  // Titel (Glyph-Skala 2) + Untertitel.
  ops.push({
    kind: "textScaled", key: cache.key(C.lantern, vm.title.text), colorIndex: C.lantern,
    text: vm.title.text, x: vm.title.x, y: vm.title.y, origin: "left", scale: vm.title.scale,
  });
  ops.push({
    kind: "text", key: cache.key(C.mist, vm.subtitle.text), colorIndex: C.mist,
    text: vm.subtitle.text, x: vm.subtitle.x, y: vm.subtitle.y, origin: "left",
  });
  // K2 (m11-render3d-main-levelup-anschluss): Evolutionspfad-Zeilen (lantern,
  // zentriert, max. 2) — wie v1 levelup-hint-0/1 (PixelText lantern center).
  for (const hint of vm.hints) {
    ops.push({
      kind: "text", key: cache.key(C.lantern, hint.text), colorIndex: C.lantern,
      text: hint.text, x: hint.x, y: hint.y, origin: "left",
    });
  }
  // Karten: nightMid + 2-px-nightSlate-Stroke, Slot nightDeep + ink-Stroke,
  // Icon über die SSOT-Atlas-Zelle, Trennlinie, Nummer/Name/Stufe/Beschreibung.
  for (const card of vm.cards) {
    // Fokus (v1 highlight): fokussierte Karte goldene Fassung (amber),
    // sonst nightSlate — art-director Nachbesserung 1 (Selektionszustand).
    rect(card.card.x, card.card.y, card.card.w, card.card.h,
      card.focused ? C.amber : C.nightSlate);
    rect(card.card.x + 2, card.card.y + 2, card.card.w - 4, card.card.h - 4, C.nightMid);
    rect(card.slot.x, card.slot.y, card.slot.w, card.slot.h, C.ink);
    rect(card.slot.x + 2, card.slot.y + 2, card.slot.w - 4, card.slot.h - 4, C.nightDeep);
    ops.push({
      kind: "icon", key: card.gridKey, x: card.icon.x, y: card.icon.y,
      w: card.icon.w, h: card.icon.h,
    });
    rect(card.divider.x, card.divider.y, card.divider.w, card.divider.h, C.nightSlate);
    ops.push({
      kind: "text", key: cache.key(C.lantern, card.number.text), colorIndex: C.lantern,
      text: card.number.text, x: card.number.x, y: card.number.y, origin: "left",
    });
    ops.push({
      kind: "text", key: cache.key(C.candleWhite, card.name.text), colorIndex: C.candleWhite,
      text: card.name.text, x: card.name.x, y: card.name.y, origin: "left",
    });
    ops.push({
      kind: "text", key: cache.key(C.amber, card.level.text), colorIndex: C.amber,
      text: card.level.text, x: card.level.x, y: card.level.y, origin: "left",
    });
    for (const line of card.desc) {
      ops.push({
        kind: "text", key: cache.key(C.mist, line.text), colorIndex: C.mist,
        text: line.text, x: line.x, y: line.y, origin: "left",
      });
    }
  }
  // Fußzeile am unteren Rand (wie v1 levelup-foot).
  ops.push({
    kind: "text", key: cache.key(C.fog, vm.foot.text), colorIndex: C.fog,
    text: vm.foot.text, x: vm.foot.x, y: vm.foot.y, origin: "left",
  });
  return ops;
}

/**
 * K1-Einstieg (Auftrag): rendert das Level-up-Panel in einen 2D-Kontext
 * (Canvas/Buffer). Rein im Sinne der Trennung: Planung (levelupPanelViewModel
 * + planLevelupPanelOps) ist rein, der Executor ist der dünne applyHudOps.
 * Rückgabe: Op-Anzahl (Beleg-Hook, Muster HudOverlay.draw).
 */
export function renderLevelupPanel(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fields: LevelupPanelFields,
  cache: HudTextCache,
  icons?: HudIconAtlas,
): number {
  const vm = levelupPanelViewModel(width, height, fields);
  const ops = planLevelupPanelOps(vm, cache);
  applyHudOps(ctx, ops, cache, icons);
  return ops.length;
}

// ---------------------------------------------------------------------------
// Overlay-Controller (Browser): Canvas über dem WebGL-Canvas
// ---------------------------------------------------------------------------

export interface HudOverlay {
  canvas: HTMLCanvasElement;
  /** Ein Frame: ViewModel -> Ops -> Canvas. Rückgabe: Op-Anzahl (Beleg-Hook). */
  draw(vm: HudViewModel): number;
  /** Backing-Store + CSS-Skalierung. Optional contentW/contentH: Inhalt in
   *  Referenzpixeln (A3: HUD unabhaengig von der Szenenaufloesung, Zeichen-
   *  skala = Backing/Inhalt, scharf gerastert). */
  resize(width: number, height: number, scale: number, contentW?: number, contentH?: number): void;
  ops(): HudOp[];
  cache(): HudTextCache;
  /** Aktuelles Panel-ViewModel (null = geschlossen) — Beleg-Hook K1. */
  levelup(): LevelupPanelViewModel | null;
}

/** Skalierter Text-Cache (A3/v3 HUD-Schrift): echte Monospace-Schrift in
 *  Geraetepixeln (keine 5x7-Pixelglyphen mehr). 10-px-Monospace hat ~6 px
 *  Zeichenvorschub — passt exakt auf das 6-px-Raster der HUD-Ops. */
function createScaledTextCache(scale: number): HudTextCache {
  const s = Math.max(0.5, scale);
  const FONT = 10;
  return createHudTextCache((_key, colorIndex, text) => {
    if (typeof document === "undefined") return null;
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.ceil(text.length * GLYPH_ADVANCE * s));
    cv.height = Math.max(1, Math.ceil(FONT * s));
    const c = cv.getContext("2d");
    if (!c) return null;
    c.fillStyle = css(colorIndex);
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    c.font = `600 ${Math.round(FONT * s)}px "DejaVu Sans Mono", "Liberation Mono", Consolas, "Courier New", monospace`;
    const baseY = 7.6 * s;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === " ") continue;
      c.fillText(ch, i * GLYPH_ADVANCE * s, baseY);
    }
    return cv;
  });
}

/** Skalierter HUD-Icon-Atlas (A3): 16x16-Grids in Geraetepixeln, Blockkanten
 *  ganzzahlig -> scharf statt Nearest-Hochskalierung. */
function createScaledIconAtlas(scale: number): HudIconAtlas {
  const s = Math.max(0.5, scale);
  const cellPx = Math.max(1, Math.round(HUD_ICON_CELL * s));
  const cells = hudIconAtlasCells();
  const byKey = new Map(cells.map((c) => [c.key, c]));
  let canvas: HTMLCanvasElement | null = null;
  let baked = false;
  let rasters = 0;
  return {
    cell(gridKey) {
      const cell = byKey.get(gridKey);
      if (!cell) return null;
      if (!baked) {
        baked = true;
        rasters++;
        if (typeof document !== "undefined") {
          const rows = Math.ceil(cells.length / HUD_ICON_ATLAS_COLS);
          canvas = document.createElement("canvas");
          canvas.width = HUD_ICON_ATLAS_COLS * cellPx;
          canvas.height = rows * cellPx;
          const c = canvas.getContext("2d");
          if (c) {
            for (const cell2 of cells) {
              const grid = HUD_ICON_GRIDS[cell2.key];
              const ox = (cell2.index % HUD_ICON_ATLAS_COLS) * cellPx;
              const oy = Math.floor(cell2.index / HUD_ICON_ATLAS_COLS) * cellPx;
              for (let y = 0; y < HUD_ICON_CELL; y++) {
                for (let x = 0; x < HUD_ICON_CELL; x++) {
                  const ch = grid[y][x];
                  if (ch === ".") continue;
                  c.fillStyle = css(hudIconCharColorIndex(ch));
                  const x0 = Math.round(ox + x * s), x1 = Math.round(ox + (x + 1) * s);
                  const y0 = Math.round(oy + y * s), y1 = Math.round(oy + (y + 1) * s);
                  c.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
                }
              }
            }
          }
        }
      }
      if (!canvas) return null;
      const col = cell.index % HUD_ICON_ATLAS_COLS;
      const row = Math.floor(cell.index / HUD_ICON_ATLAS_COLS);
      return {
        target: { width: canvas.width, height: canvas.height, paint() {}, canvas },
        sx: col * cellPx, sy: row * cellPx, w: cellPx, h: cellPx,
      };
    },
    rasterCount: () => rasters,
    baked: () => baked,
  };
}

export function createHudOverlay(cache: HudTextCache = createHudTextCache()): HudOverlay {
  // 3D-Menues (Richtung "Verwittertes Eisen & Pergament"): Das sichtbare HUD
  // ist jetzt ein DOM-Overlay (src/ui/hud3d.ts) — scharf auf jedem DPR,
  // kleine Schrift, Randlage, Aufblitzen nur bei Aenderung. Das Canvas bleibt
  // als unsichtbares 0x0-Element fuer die bestehende main.ts-Verdrahtung
  // (appendChild, Level-up-Klickpfad -> levelupCardIndexAtClient liefert -1;
  // die DOM-Karten uebernehmen die Wahl mit 0,35-s-Tippschutz).
  const canvas = document.createElement("canvas");
  canvas.width = 0;
  canvas.height = 0;
  canvas.style.position = "absolute";
  canvas.style.left = "0";
  canvas.style.top = "0";
  canvas.style.width = "0";
  canvas.style.height = "0";
  canvas.style.display = "none";
  canvas.style.pointerEvents = "none";
  const domHud: Hud3d | null = typeof document !== "undefined" ? createHud3d() : null;
  let content: { w: number; h: number } = { w: HUD_CONTENT_REF_W, h: HUD_CONTENT_REF_H };
  let lastOps: HudOp[] = [];
  let lastLevelup: LevelupPanelViewModel | null = null;
  // Messhaken fuer scripts/menues-check.mjs (HUD-Kosten/Allokation je Bild).
  const measureHook = typeof window !== "undefined"
    ? ((window as unknown as { __lfHud3d?: { hud: Hud3d | null; vm: HudViewModelWithBoss | null } }).__lfHud3d = { hud: domHud, vm: null as HudViewModelWithBoss | null })
    : null;
  return {
    canvas,
    draw(vm) {
      if (measureHook) measureHook.vm = vm as HudViewModelWithBoss;
      // Beleg-Hook __lf3d.hud.levelup(): Panel-ViewModel aus derselben Quelle
      // wie die DOM-Karten (nur bei offenem Panel, kein Frame-Overhead).
      const fields = levelupPanelSource ? levelupPanelSource(vm) : null;
      lastLevelup = fields ? levelupPanelViewModel(content.w, content.h, fields) : null;
      if (!domHud) return 0;
      return domHud.update(vm as HudViewModelWithBoss);
    },
    resize(_width, _height, _scale, contentW, contentH) {
      if (contentW !== undefined && contentH !== undefined && contentW > 0 && contentH > 0) {
        content = { w: contentW, h: contentH };
      }
    },
    ops: () => lastOps,
    cache: () => cache,
    levelup: () => lastLevelup,
  };
}
