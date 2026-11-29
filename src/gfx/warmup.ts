import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH } from "../config";
import { C, PAL } from "../palette";
import { GLYPHS } from "./glyphs";
import {
  addGridTexture,
  createEnemyProjectileTextures,
  createRingTexture,
  createShadowTexture,
  createTelegraphTextures,
  SPRITE_GRIDS,
} from "./textures";
import { createCharTextures } from "./chars";
import { createBossTextures, createEnemyTextures } from "./enemySprites";
import { createFxTextures } from "./gen-fx";
import { createIconTextures } from "./icons";
import { GEN_PROPS } from "./gen-props";
import { GEN_UI } from "./gen-ui";
// m11-loading-progress-real K2: Inventar-Quelle fuer die Task-Gewichtung
// (reines Datenmodul, keine Nebenwirkungen).
import { GEN_TITLE } from "./gen-title";
import { buildRuntimeAtlas } from "./atlas";
import { bakeStaticAtlas } from "./bakeAtlas";
import { createLightTexture, createVignetteTexture } from "./textures";
import { warmGlyphs } from "./font";
import { HD_GRIDS } from "../systems/EnemyProjectiles";
import { createTitleTextures } from "../scenes/Boot";
import { ensureTitleRuntimeTextures } from "../scenes/Title";

/**
 * m10-loading-screen K2: Vorab-Erzeugung ALLER Texturen/Atlanten/Glyphen vor dem
 * Titel (Frueher: Boot-Warmup-Haeppchen HINTER dem ersten Titel-Frame ->
 * sichtbares Nachladen, Beleg docs/lanes/m10-boot-startup.md).
 *
 * Der Warmup ist eine Liste kleiner Tasks ("Haeppchen"): Die Loading-Szene
 * fuehrt genau EINEN Task pro Frame aus (time.addEvent), zeigt Fortschritt und
 * bleibt eingabefaehig/renderfaehig zwischen den Haepplchen. Erst wenn ALLES
 * erzeugt ist (inkl. Baked-/Runtime-Atlas und GPU-Warmup), startet der Titel.
 *
 * Alle Creator sind idempotent (textures.exists-Guards) — Reihenfolge und
 * Doppel-Aufrufe sind harmlos. Lane m10-warmup-chunk-fine K2: die ehemalige
 * "derived-atlas"-Sammelstelle (createAllTextures) ist in Creator-Familien-
 * Chunks aufgeloest (light-vignette/shadow/rings/enemy-projectiles/telegraphs/
 * static-atlas), Reihenfolge nach Sichtbarkeit (Spieler-/Boden zuerst).
 */

/** Ein Warmup-Haeppchen. `run` ist idempotent und synchron. */
export interface WarmupTask {
  label: string;
  run: (scene: Phaser.Scene) => void;
  /**
   * Lane m11-loading-progress-real K2: relatives Gewicht dieses Tasks
   * (0..1, normalisiert — ALLE Gewichtungen eines buildWarmupTasks-Laufs
   * summieren zu genau 1). Wird von computeTaskWeights aus dem Texturen-
   * Inventar abgeleitet; der Ladescreen-Balken folgt diesem Gewicht statt
   * dem uniformen idx/tasks.length (frueher: 32 winzige Glyphen-Chunks
   * = 60 % der Tasks, <5 % der Arbeit).
   */
  weight?: number;
  /**
   * Lane m11-loading-progress-real K2: optionaler Fortschritts-Callback —
   * der Task meldet seinen eigenen Zwischenstand (0..1) waehrend dem
   * run. Synchrone Tasks melden typischerweise nur 0 (Start) und 1 (Ende);
   * der Chunk gpu-warmup meldet echten Zwischenfortschritt pro Textur. Grundlage
   * fuer den v2-Renderer-Boot (T3), dessen Tasks asynchron melden.
   */
  progress?: (frac: number) => void;
}

/**
 * Lane m11-loading-progress-real K2: Texturen-Inventar als Quelle der
 * Task-Gewichte. Alle Werte sind reine Key-Zaehlungen der data-driven
 * Module (keine Phaser-/Canvas-Abhaengigkeit — in Node-Tests erzeugbar).
 */
export interface WarmupInventory {
  spriteGrids: number;
  genUi: number;
  genProps: number;
  genTitle: number;
  glyphs: number;
  paletteColors: number;
}

/** Liest das echte Texturen-Inventar (gleiche Module wie buildWarmupTasks nutzt). */
export function readWarmupInventory(): WarmupInventory {
  return {
    spriteGrids: Object.keys(SPRITE_GRIDS).length,
    genUi: Object.keys(GEN_UI).length,
    genProps: Object.keys(GEN_PROPS).length,
    genTitle: Object.keys(GEN_TITLE).length,
    glyphs: Object.keys(GLYPHS).length,
    paletteColors: PAL.length,
  };
}

/**
 * Lane m11-loading-progress-real K2: ROH-Gewicht eines Tasks (vor Normalisierung).
 * Grundgedanke: Basisgewicht 2 fuer jeden Task + Inventaranteil fuer die Tasks,
 * deren Arbeit direkt aus einem Inventar-Modul kommt (chars ueber SPRITE_GRIDS,
 * props ueber GEN_PROPS usw.). Die schweren Bloecke (fx/Atlas/GPU-Warmup, die
 * ALLE Texturen anfassen) bekommen fixe Zuschlaege — einmalig festgelegt,
 * nicht im Loop getuned (Argus-Regel 27.11.): die Gewichte muessen nur die
 * Groessenordnung treffen, nicht exakte Kosten sein.
 * Glyphen-Chunks (glyphs-cN) bewusst auf 1: 32 Chunks à ~67 Glyphen sind
 * viele kleine, billige Haepplchen.
 */
export function computeTaskWeight(label: string, inv: WarmupInventory): number {
  if (label.startsWith("glyphs-c")) return 1;
  if (label === "glyphs-loading-ui") return 2;
  const base = 2;
  switch (label) {
    case "title-textures": return base + inv.genTitle;
    case "chars": return base + inv.spriteGrids;
    case "ui-frames": return base + inv.genUi;
    case "props": return base + inv.genProps;
    case "enemies": return base + 3;
    case "bosses": return base + 3;
    case "fx": return base + 4;
    case "static-atlas": return base + 4;
    case "runtime-atlas": return base + 3;
    case "gpu-warmup": return base + 5;
    default: return base;
  }
}

/**
 * Lane m11-loading-progress-real K2: normalisierte Gewichtungen zu einer Label-
 * Liste — Rueckgabe hat exakt dieselbe Laenge wie `labels` und SUMMIERT zu
 * genau 1 (Restkorrektur auf dem letzten Eintrag vermeidet Float-Drift, damit
 * 1.0 nur erreichbar ist, wenn ALLE Tasks done sind — K4-Assertion).
 */
export function computeTaskWeights(labels: readonly string[], inv?: WarmupInventory): number[] {
  const inventory = inv ?? readWarmupInventory();
  const raw = labels.map((l) => computeTaskWeight(l, inventory));
  const total = raw.reduce((a, b) => a + b, 0);
  if (total <= 0) return labels.map(() => 1 / Math.max(1, labels.length));
  const weights = raw.map((w) => w / total);
  const last = weights.length - 1;
  if (last >= 0) weights[last] += 1 - weights.reduce((a, b) => a + b, 0);
  return weights;
}

/**
 * Lane m11-loading-progress-real K2: gewichteter Fortschritts-Akkumulator
 * (reine Funktion, von Loading.runChunk genutzt). onTaskProgress(taskIndex, frac)
 * meldet den Stand des Tasks taskIndex (frac 0..1) und liefert den Gesamt-
 * fortschritt 0..1. MONOTON: ein Rueckmeldungs-Wert wird nie unterschritten;
 * 1.0 ist erst erreichbar, wenn ALLE Tasks frac >= 1 gemeldet haben
 * (unabhaengig von der Reihenfolge — Vertrag K4).
 */
export interface WarmupProgressTracker {
  onTaskProgress(taskIndex: number, frac: number): number;
  readonly value: number;
}

export function createProgressTracker(weights: readonly number[]): WarmupProgressTracker {
  const fracs = weights.map(() => 0);
  let value = 0;
  return {
    get value(): number { return value; },
    onTaskProgress(taskIndex: number, frac: number): number {
      if (taskIndex < 0 || taskIndex >= weights.length) return value;
      const f = Math.min(1, Math.max(0, frac));
      if (f <= fracs[taskIndex]) return value; // Monotonie: nur max() merken
      value = Math.min(1, value + (f - fracs[taskIndex]) * weights[taskIndex]);
      fracs[taskIndex] = f;
      return value;
    },
  };
}

/**
 * Zeichensatz, der vorgewaermt wird: ALLE Zeichen aus GLYPHS (inkl. ä ö ü ß,
 * Ziffern, Satzzeichen) — Space erzeugt bewusst keine Textur (PixelText rendert
 * Leerzeichen als Lücke, ensureGlyph wird dafür nie gerufen).
 */
export const GLYPH_WARMUP_CHARS: readonly string[] = Object.keys(GLYPHS).filter((c) => c !== " ");

/**
 * Farben, für die alle Glyphen vorgewaermt werden: die komplette 32er-Palette.
 * Der statische Scan (docs/lanes/m10-loading-screen.md K1-C) findet 11 feste
 * C.*-Farben PLUS dynamische Farben (DamageNumbers v.color, UI-Banner) —
 * alle 32 Farben abzudecken ist robust und passt in ~1 inkrementelle
 * Baked-Seite (512 px fasst ~2.000 Glyphen à 5x7+Gutter).
 */
export const GLYPH_WARMUP_COLORS: readonly number[] = PAL.map((_, i) => i);

/** Zeichen + Farben, die die Loading-UI selbst braucht (Chunk 0, vor dem ersten Rendern der UI-Texte). */
export const LOADING_UI_CHARS = "LADEN .%0123456789";

/** Kleine Laterne (9x14) fuer die Loading-Szene, nur Paletten-Indizes (0-9, a-z). */
export const LOADING_LANTERN: { rows: string[]; w: number; h: number } = {
  w: 9, h: 14,
  rows: [
    "....0....",
    "...0.0...",
    "..00000..",
    "..04440..",
    "..04440..",
    ".0kkkkk0.",
    ".0kjjjk0.",
    ".0kjjjk0.",
    ".0kkkkk0.",
    "..04440..",
    "..04440..",
    ".0444440.",
    "..00000..",
    ".........",
  ],
};

/**
 * Titel-Laufzeit-Texturen (Kanten-Fuellung, Dim-Lasur, gedimmte Vignette) —
 * Quelle der Wahrheit ist die Export-Funktion in Title.ts (gleiche Keys/Guards
 * wie create(), damit das Warmup und der Szenen-Start bitgleich sind).
 */
function warmTitleRuntime(scene: Phaser.Scene): void {
  ensureTitleRuntimeTextures(scene, GAME_WIDTH, GAME_HEIGHT);
}

/**
 * Vignette-Kanten-Texturen fuer CharSelect/Results/Credits (addVignetteBg,
 * src/gfx/vignette-bg.ts — fremde Datei): gleiche Keys und gleiche
 * exists+Groesse-Guard-Logik wie mk() dort. Bewusst KOPIERT statt exportiert:
 * vignette-bg.ts ist fremd geclaimed; der Key-Kontrakt ist im Guard-Test
 * tests/loading-warmup.test.ts gegen die Quelle gesichert.
 */
export function warmVignetteEdges(scene: Phaser.Scene): void {
  const key = "vignette"; // Default-Key von addVignetteBg (CharSelect/Results/Credits rufen ohne key-Arg)
  const source = scene.textures.get(key).getSourceImage() as
    { width: number; height: number } | null;
  if (!source) return;
  const texW = source.width;
  const texH = source.height;
  const mk = (ekey: string, sx: number, sy: number, w: number, h: number): void => {
    const existing = scene.textures.exists(ekey)
      ? (scene.textures.get(ekey).getSourceImage() as { width: number; height: number } | null)
      : null;
    if (existing && existing.width === w && existing.height === h) return;
    if (existing) scene.textures.remove(ekey);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(
      scene.textures.get(key).getSourceImage() as unknown as CanvasImageSource,
      sx, sy, w, h, 0, 0, w, h,
    );
    scene.textures.addCanvas(ekey, canvas);
  };
  mk(`${key}_col_l`, 0, 0, 1, texH);
  mk(`${key}_col_r`, texW - 1, 0, 1, texH);
  mk(`${key}_row_t`, 0, 0, texW, 1);
  mk(`${key}_row_b`, 0, texH - 1, texW, 1);
  mk(`${key}_px_tl`, 0, 0, 1, 1);
  mk(`${key}_px_tr`, texW - 1, 0, 1, 1);
  mk(`${key}_px_bl`, 0, texH - 1, 1, 1);
  mk(`${key}_px_br`, texW - 1, texH - 1, 1, 1);
}

/**
 * HD-Gegnerprojektile (ensureHdShotTextures im EnemyProjectiles-Konstruktor,
 * src/systems/EnemyProjectiles.ts — fremde Datei): dieselben Keys
 * ("enemy_shot_hd_" + family) und dieselbe Raster-Logik wie addHdShotTexture
 * dort. Der exists-Guard im Original sorgt dafuer, dass im Run NICHT doppelt
 * erzeugt wird — der erste Gegnerschuss zeichnet dann schon warme Texturen.
 * Der Key-Kontrakt (HD_PREFIX) ist im Guard-Test tests/loading-warmup.test.ts
 * gegen die Quelle gesichert.
 */
export function warmHdShotTextures(scene: Phaser.Scene): void {
  const prefix = "enemy_shot_hd_"; // muss HD_PREFIX in EnemyProjectiles.ts entsprechen
  for (const [family, rows] of Object.entries(HD_GRIDS)) {
    const key = prefix + family;
    if (scene.textures.exists(key)) continue;
    const h = rows.length;
    const w = rows[0].length;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    const map = (ch: string): number => {
      if (ch >= "0" && ch <= "9") return ch.charCodeAt(0) - 48;
      if (ch >= "a" && ch <= "z") return ch.charCodeAt(0) - 97 + 10;
      return -1;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = map(rows[y][x]);
        if (i < 0) continue;
        ctx.fillStyle = "#" + PAL[i].toString(16).padStart(6, "0");
        ctx.fillRect(x, y, 1, 1);
      }
    }
    scene.textures.addCanvas(key, canvas);
  }
}

/**
 * GPU-Warmup: Jede GL-Textur einmal zeichnen (alpha ~0, offscreen hinter der
 * Loading-UI), damit der Upload auf Mobile-GPUs VOR dem Spiel passiert und der
 * ERSTE Draw im Titel/Run kein Ruckler ist (Briefing K2). Die Images bleiben
 * genau einen Task-Frame lang in der Szene (Cleanup-Task entfernt sie), dann
 * hat der Renderer jede Textur hochgeladen.
 */
export function buildWarmupTasks(
  scene: Phaser.Scene,
  onProgress?: (frac: number, label: string) => void,
): WarmupTask[] {
  const tasks: WarmupTask[] = [];

  // 0) Glyphen der Loading-UI zuerst — PixelText erzeugt Glyphen zwar synchron im
  //    Konstruktor, aber mit diesem Chunk sind saemtliche setText-Updates der
  //    UI (Prozent!) lazy-frei, bevor der Balken das erste Mal gezeichnet wird.
  tasks.push({
    label: "glyphs-loading-ui",
    run: (s) => {
      for (const ch of LOADING_UI_CHARS) if (ch !== " ") warmGlyphs(s, C.mist, [ch]);
    },
  });

  // Titel-kritisch (Boot.ts: GEN_TITLE + ui_frame/title_logo + light_radius/vignette).
  tasks.push({ label: "title-textures", run: (s) => createTitleTextures(s) });

  // Ein Charakter-Chunk (Sprite-Grids), Gegner, Bosse — die grossen Bloecke einzeln.
  tasks.push({
    label: "chars",
    run: (s) => {
      createCharTextures(s);
      for (const [key, def] of Object.entries(SPRITE_GRIDS)) {
        addGridTexture(s, key, def.rows, def.w, def.h);
      }
    },
  });
  tasks.push({ label: "enemies", run: (s) => createEnemyTextures(s) });
  tasks.push({ label: "bosses", run: (s) => createBossTextures(s) });

  // UI-Frames + Props (alle Frames, wie createAllTextures).
  tasks.push({
    label: "ui-frames",
    run: (s) => {
      for (const [key, def] of Object.entries(GEN_UI)) {
        def.frames.forEach((rows, i) => {
          addGridTexture(s, i === 0 ? key : `${key}_${i + 1}`, rows, def.w, def.h);
        });
      }
    },
  });
  tasks.push({
    label: "props",
    run: (s) => {
      for (const [key, def] of Object.entries(GEN_PROPS)) {
        addGridTexture(s, key, def.frames[0], def.w, def.h);
      }
    },
  });

  tasks.push({ label: "fx", run: (s) => createFxTextures(s) });
  tasks.push({ label: "icons", run: (s) => createIconTextures(s) });

  // Lane m10-warmup-chunk-fine K2: Der fruehere Sammel-Chunk "derived-atlas"
  // (createAllTextures — lief hier als idempotenter Reste-Aufruf, weil die
  // Creator module-privat waren) ist aufgeloest: Jede Creator-Familie hat
  // jetzt einen EIGENEN Chunk, Reihenfolge nach Sichtbarkeit — Spieler-/Boden-
  // Texturen (Licht, Vignette, Bodenschatten) zuerst, dann Auren-Ringe, dann
  // Gegner-Projektile/Telegraphen, zuletzt der statische Baked-Atlas. Alle
  // Creator sind idempotent (textures.exists-Guards), createAllTextures bleibt
  // unveraendert fuer die anderen Aufrufer (Boot.ts).
  tasks.push({
    label: "light-vignette",
    run: (s) => {
      createLightTexture(s);
      createVignetteTexture(s);
    },
  });
  tasks.push({ label: "shadow", run: (s) => createShadowTexture(s) });
  tasks.push({
    label: "rings",
    run: (s) => {
      createRingTexture(s, "ring_burst", [17, 19, 21, 13]);
      createRingTexture(s, "ring_seal", [20, 21, 13]);
      createRingTexture(s, "ring_soul", [8, 12, 13]);
      // elite_aura entsteht im Chunk enemy-projectiles (createEnemyProjectile-
      // Textures erzeugt ihn mit, wie im Original).
    },
  });
  tasks.push({ label: "enemy-projectiles", run: (s) => createEnemyProjectileTextures(s) });
  tasks.push({ label: "telegraphs", run: (s) => createTelegraphTextures(s) });
  tasks.push({
    label: "static-atlas",
    run: (s) => {
      // K2 m10-atlas-pack: statische Klein-Texturen (Props, Icons, Player-/
      // Portrait-Frames) nach dem Erzeugen in Atlas-Seiten <= 2048 px kopieren.
      bakeStaticAtlas(s);
    },
  });

  // Alle 32 Farben x alle Zeichen in Farbe-Chunks (~70 Glyphen je Chunk).
  for (const color of GLYPH_WARMUP_COLORS) {
    tasks.push({
      label: `glyphs-c${color}`,
      run: (s) => warmGlyphs(s, color, GLYPH_WARMUP_CHARS),
    });
  }

  // Runtime-Atlas NACH allen Texturen (Reihenfolge wie im alten Boot-Warmup:
  // erst Texturen, dann Atlas), danach die View-abhaengigen
  // Laufzeit-Texturen — exakt wie heute NACH dem Atlas entstanden (Atlas-Vertrag
  // bleibt unveraendert: dieselben Keys wie in Produktion).
  tasks.push({ label: "runtime-atlas", run: (s) => buildRuntimeAtlas(s) });
  tasks.push({ label: "title-runtime", run: (s) => warmTitleRuntime(s) });
  tasks.push({ label: "menu-vignette-edges", run: (s) => warmVignetteEdges(s) });
  tasks.push({ label: "hd-shots", run: (s) => warmHdShotTextures(s) });

  // GPU-Warmup: add -> (>=1 gerenderter Frame) -> cleanup.
  // Lane m11-loading-progress-real K2: der Chunk meldet echten Zwischenfortschritt
  // pro Textur ueber seinen progress-Callback (v2-T3-Vorbild: Tasks melden selbst).
  let warmImages: Phaser.GameObjects.Image[] | null = null;
  const gpuWarmupTask: WarmupTask = {
    label: "gpu-warmup",
    run: (s) => {
      const keys = s.textures.getTextureKeys().filter((k) => !k.startsWith("__")); // Phaser-Platzhalter (__DEFAULT/__MISSING)
      warmImages = [];
      keys.forEach((key, i) => {
        warmImages!.push(
          s.add.image(0, 0, key).setAlpha(0.0001).setDepth(-1000),
        );
        gpuWarmupTask.progress?.((i + 1) / keys.length);
      });
    },
  };
  tasks.push(gpuWarmupTask);
  tasks.push({
    label: "gpu-warmup-cleanup",
    run: () => {
      if (!warmImages) return;
      for (const img of warmImages) img.destroy();
      warmImages = null;
    },
  });

  // Lane m11-loading-progress-real K2: Gewichte aus dem Texturen-Inventar
  // ableiten (normalisiert, Summe = 1) und jeden Task mit seinem progress-
  // Callback verdrahten (an onProgress des Aufrufers, mit Label).
  const weights = computeTaskWeights(tasks.map((t) => t.label));
  tasks.forEach((t, i) => {
    t.weight = weights[i];
    if (onProgress) t.progress = (frac) => onProgress(frac, t.label);
  });

  return tasks;
}
