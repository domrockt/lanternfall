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
 */
import { C, css } from "../palette";
import { GLYPHS } from "../gfx/glyphs";
import type { HudCoreState } from "../ui/hud-core";
import { HUD_ICON_PITCH } from "../ui/hud-core";
import type { HudViewModel } from "../ui/hud";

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
export type HudStateSource = () => HudCoreState;

/** Deterministischer Demo-Zustand (gleiche Zeit → gleicher Zustand). */
export function demoHudCoreState(time: number): HudCoreState {
  const t = Math.max(0, time);
  const hpWave = 0.5 + 0.5 * Math.sin(t * 0.35);
  return {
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
      { id: "magnet", level: 3 },
    ],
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
// Overlay-Plan: ViewModel -> deterministische Draw-Ops (rein, testbar)
// ---------------------------------------------------------------------------

export type HudTextOrigin = "left" | "center" | "right";

export type HudOp =
  | { kind: "rect"; x: number; y: number; w: number; h: number; colorIndex: number; alpha: number }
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
 */
export function planHudOverlay(vm: HudViewModel, cache: HudTextCache): HudOp[] {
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

  // Icon-Reihe: BG nightDeep @0.6, je Slot ein 16×16-Rahmen (Platzhalter bis
  // die Icon-Atlas-Textur angebunden ist — Geometrie exakt wie v1 hudIcons).
  rect(vm.iconRow.bg.x, vm.iconRow.bg.y, vm.iconRow.bg.w, vm.iconRow.bg.h, C.nightDeep, 0.6);
  for (let i = 0; i < vm.slots.length; i++) {
    const x = vm.iconRow.icons.x + i * HUD_ICON_PITCH;
    rect(x, vm.iconRow.icons.y, 16, 16, C.ink);
    rect(x + 1, vm.iconRow.icons.y + 1, 14, 14, C.nightSlate);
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

  return ops;
}

/** Zeichnet Ops in einen 2D-Kontext (dünner Canvas-Executor, keine Logik). */
export function applyHudOps(
  ctx: CanvasRenderingContext2D,
  ops: HudOp[],
  cache: HudTextCache,
): void {
  ctx.imageSmoothingEnabled = false;
  for (const op of ops) {
    if (op.kind === "rect") {
      ctx.globalAlpha = op.alpha;
      ctx.fillStyle = css(op.colorIndex);
      ctx.fillRect(op.x, op.y, op.w, op.h);
      ctx.globalAlpha = 1;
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
 */
export function hudDisplayScale(viewW: number, viewH: number, resW: number, resH: number): number {
  return Math.max(1, Math.floor(Math.min(viewW / resW, viewH / resH)));
}

/** Anzeige-Größe (ganzzahliges Vielfaches der Render-Auflösung). */
export function hudDisplaySize(viewW: number, viewH: number, resW: number, resH: number): {
  w: number; h: number; scale: number;
} {
  const scale = hudDisplayScale(viewW, viewH, resW, resH);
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
  /** Backing-Store + ganzzahlige CSS-Skalierung (crisp-Regel, wie WebGL-Canvas). */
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
  let lastOps: HudOp[] = [];
  return {
    canvas,
    draw(vm) {
      const ops = planHudOverlay(vm, cache);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      applyHudOps(ctx, ops, cache);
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
