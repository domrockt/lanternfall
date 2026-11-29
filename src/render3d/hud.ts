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
  | { kind: "text"; key: string; colorIndex: number; text: string; x: number; y: number; origin: HudTextOrigin };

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
 */
export function planHudOverlay(
  vm: HudViewModel,
  cache: HudTextCache,
  boss?: BossBannerViewModel | null,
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
  return { ...hudViewModel(width, height, state, safe), boss: bossBannerViewModel(width, state) };
}

/** Zeichnet Ops in einen 2D-Kontext (dünner Canvas-Executor, keine Logik).
 * Icon-Quads werden aus dem HUD-Icon-Atlas geblittet (K2) — ohne Atlas oder
 * mit unbekanntem Key wird übersprungen (wie Text ohne Raster). */
export function applyHudOps(
  ctx: CanvasRenderingContext2D,
  ops: HudOp[],
  cache: HudTextCache,
  icons?: HudIconAtlas,
): void {
  ctx.imageSmoothingEnabled = false;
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
    } else {
      const target = cache.canvas(op.key) as HTMLCanvasElement | null;
      if (!target) continue;
      ctx.drawImage(target as CanvasImageSource, op.x, op.y);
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
    } else {
      if (!int(op.x) || !int(op.y)) bad.push(`${where}: fraktional`);
      if (op.x < 0 || op.y < 0 || op.x > width || op.y + GLYPH_H > height) bad.push(`${where}: außerhalb`);
    }
  });
  return bad;
}

// ---------------------------------------------------------------------------
// Overlay-Controller (Browser): Canvas über dem WebGL-Canvas
// ---------------------------------------------------------------------------

export interface HudOverlay {
  canvas: HTMLCanvasElement;
  /** Ein Frame: ViewModel -> Ops -> Canvas. Rückgabe: Op-Anzahl (Beleg-Hook). */
  draw(vm: HudViewModel): number;
  /** Backing-Store + CSS-Skalierung (device-exakt: CSS-Stufe × dpr = ganzzahlige
   * Geräte-Stufe, Lane m11-render3d-hud-dpr-stufen — wie WebGL-Canvas). */
  resize(width: number, height: number, scale: number): void;
  ops(): HudOp[];
  cache(): HudTextCache;
}

export function createHudOverlay(cache: HudTextCache = createHudTextCache()): HudOverlay {
  const canvas = document.createElement("canvas");
  canvas.style.position = "absolute";
  canvas.style.left = "0";
  canvas.style.top = "0";
  canvas.style.pointerEvents = "none";
  let ctx = canvas.getContext("2d")!;
  // K2 m11-render3d-hud-icons-bind: HUD-Icon-Atlas (alle 18 Icons, lazy bake
  // beim ersten Icon-Op) — main.ts bleibt unverändert.
  const icons = createHudIconAtlas();
  let lastOps: HudOp[] = [];
  return {
    canvas,
    draw(vm) {
      const ops = planHudOverlay(vm, cache);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      applyHudOps(ctx, ops, cache, icons);
      lastOps = ops;
      return ops.length;
    },
    resize(width, height, scale) {
      canvas.width = width;
      canvas.height = height;
      ctx = canvas.getContext("2d")!;
      canvas.style.width = `${width * scale}px`;
      canvas.style.height = `${height * scale}px`;
      // Spätestens hier existiert das Element im Browser-Kontext.
      ctx.imageSmoothingEnabled = false;
    },
    ops: () => lastOps,
    cache: () => cache,
  };
}
