import Phaser from "phaser";
import { ALL_BOSS_FRAMES, ALL_ENEMY_FRAMES } from "./enemySprites";

/**
 * Laufzeit-Atlas für heiße Sprite-Klassen (Gegner, Gems, Projektile, Partikel,
 * Waffen-VFX). Vorher hatte jede Frame-Textur eigene WebGL-Textur; Phaser
 * musste dadurch zwischen bis zu ~20 Texturen pro Frame flushen. Mit einem
 * gemeinsamen Atlas bleiben Gegner/Gems/Effekte in wenigen Batches.
 *
 * Die Original-Texturen bleiben erhalten (Debug/Tileset/Abnahme-Skripte greifen
 * weiterhin auf ihre Keys zu); gerendert wird über Frame-Namen im Atlas.
 */
export const ATLAS_KEY = "runtime_atlas";

const atlased = new Set<string>();

/** Zustand des Runtime-Atlas (für spät ankommende heiße Keys, siehe unten). */
/** Minimaler Renderer-Schnitt (WebGL-Pfad), um Wert-Importe zu vermeiden. */
interface WebGLRendererLike {
  createCanvasTexture?: (c: HTMLCanvasElement, noRepeat?: boolean, flipY?: boolean) => unknown;
  updateCanvasTexture?: (c: HTMLCanvasElement, t: unknown, flipY?: boolean) => unknown;
}

interface RuntimeAtlasState {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Quelle je gepacktem Frame (für Neuzeichnen nach Höhenwachstum). */
  sources: Map<string, CanvasImageSource>;
  /** Bisher gepackte Zellen (kanonisch; Aliase teilen sich ein Rect). */
  rects: AtlasFrameRect[];
  /** Shelf-Schreibkopf hinter dem letzten gepackten Cell. */
  cursor: { x: number; y: number; rowH: number };
  /** WebGL-Pfad: hochgeladene GL-Textur der Seite (Update nach Append/Höhen-
   *  wachstum via renderer.updateCanvasTexture). null = CanvasTexture-Pfad. */
  gl: { renderer: WebGLRendererLike; wrapper: unknown } | null;
}

let runtimeState: RuntimeAtlasState | null = null;

/**
 * Probe-/Telemetrie-Hook (Lane m11-ladezeit-atlasbake K1): grobe Phasen-Dauern
 * des letzten buildRuntimeAtlas-Aufrufs. Rein informativ (performance.now),
 * aendert kein Verhalten; ueber `globalThis.__lfAtlasBreakdown` auch fuer
 * Messskripte/Telemetrie lesbar.
 */
export interface RuntimeAtlasBreakdown {
  /** Textur-Sammeln + Inventar-Hash (ms). */
  collectMs: number;
  /** packAtlas + Dedup-Auswahl (ms). */
  packMs: number;
  /** Canvas-Erzeugung + drawImage-Loop (ms). */
  drawMs: number;
  /** addCanvas + Frame-/Alias-Registrierung (ms). */
  registerMs: number;
  /** Davon: scene.textures.addCanvas (CanvasTexture-Konstruktor: getImageData
   *  der ganzen Seite + GPU-Upload) (ms). */
  addCanvasMs: number;
  /** Davon: atlas.add-Loops fuer Frames + Aliase (ms). */
  framesMs: number;
  /** Kandidaten-Keys / gepackte Zellen / Atlas-Groesse. */
  keys: number;
  packed: number;
  width: number;
  height: number;
}

let lastRuntimeAtlasBreakdown: RuntimeAtlasBreakdown | null = null;

export function runtimeAtlasBreakdown(): RuntimeAtlasBreakdown | null {
  return lastRuntimeAtlasBreakdown;
}

function publishBreakdown(b: RuntimeAtlasBreakdown): void {
  lastRuntimeAtlasBreakdown = b;
  const g = globalThis as unknown as {
    __lfAtlasBreakdown?: RuntimeAtlasBreakdown;
    __lfAtlasCanvas?: HTMLCanvasElement;
  };
  g.__lfAtlasBreakdown = b;
  // Probe-/Telemetrie-Hook: Im WebGL-Registrierungspfad (textures.create mit
  // GL-Wrapper) ist der CPU-Canvas nicht mehr ueber getSourceImage lesbar —
  // fuer Bitgleich-Anker wird er hier ausgehaengt (kein Verhaltenseinfluss).
  g.__lfAtlasCanvas = runtimeState?.canvas ?? undefined;
}

/**
 * Diese Präfixe landen im Atlas (kleine, massenhaft gezeichnete Sprites).
 * `flail_`/`chain_`/`bone_`/`puddle_` sind ebenfalls heisse Waffen-/Boss-VFX,
 * die vorher als Einzeltexturen zusätzliche Draw-Calls erzeugt haben.
 */
export const ATLAS_PREFIXES = [
  "enemy_", "boss_", "gem_", "fx_", "projectile_", "orb_",
  "enemy_shot_", "telegraph_", "ring_", "chest_", "arrow_chest",
  "elite_aura", "water_ripple_", "flail_", "chain_", "bone_", "puddle_",
];

export const ATLAS_DENY = new Set(["light_radius", "vignette", "shadow"]);

/** Atlasbreite und Sicherheitsabstände (Pixel). */
export const ATLAS_WIDTH = 1024;
/** Mindestabstand zwischen zwei Zellen im Atlas. */
export const ATLAS_GUTTER = 2;
/** Transparentes Padding um jeden Frame innerhalb seiner Zelle. */
export const ATLAS_PAD = 1;

export interface AtlasFrameRect {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AtlasPackResult {
  width: number;
  height: number;
  frames: AtlasFrameRect[];
  /** Shelf-Schreibkopf hinter der letzten Zelle (für append-only Nachpacken). */
  cursor: { x: number; y: number; rowH: number };
}

const KNOWN_FRAMES = new Set<string>([
  ...Object.values(ALL_ENEMY_FRAMES).flat(),
  ...Object.values(ALL_BOSS_FRAMES).flat(),
]);

export function shouldAtlasKey(key: string): boolean {
  if (ATLAS_DENY.has(key) || key === ATLAS_KEY) return false;
  if (KNOWN_FRAMES.has(key)) return true;
  return ATLAS_PREFIXES.some((p) => key.startsWith(p));
}

/**
 * Reine, deterministische Shelf-Packung. Jede Zelle ist `frame + 2 * ATLAS_PAD`
 * gross; zwischen Zellen liegt mindestens `gutter` px. Dadurch kann
 * GPU-Sampling weder die eigene Kante noch die Nachbarzelle treffen.
 * Gleiche Eingaben ergeben immer dieselbe Atlasgrösse und dieselben Rechtecke.
 */
export function packAtlas(
  sizes: readonly { key: string; w: number; h: number }[],
  width: number = ATLAS_WIDTH,
  gutter: number = ATLAS_GUTTER,
  pad: number = ATLAS_PAD,
): AtlasPackResult {
  const ordered = [...sizes].sort((a, b) => (b.h - a.h) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const frames: AtlasFrameRect[] = [];
  let x = 0;
  let y = 0;
  let rowH = 0;
  for (const s of ordered) {
    const cellW = s.w + pad * 2;
    const cellH = s.h + pad * 2;
    if (cellW > width) throw new Error(`Atlas: Frame "${s.key}" (${s.w}px) passt nicht in ${width}px Breite`);
    if (x + cellW > width) {
      x = 0;
      y += rowH + gutter;
      rowH = 0;
    }
    frames.push({ key: s.key, x: x + pad, y: y + pad, w: s.w, h: s.h });
    x += cellW + gutter;
    rowH = Math.max(rowH, cellH);
  }
  return { width, height: Math.max(1, y + rowH), frames, cursor: { x, y, rowH } };
}

/**
 * Quell-Identitaet fuer den Inventar-Hash (K2 m11-gfx-ladezeit-bake).
 * Canvas-Quellen bekommen eine stabile Instanz-Nummer (WeakMap — identische
 * INHALTE auf verschiedenen Canvases werden NICHT als Duplikat erkannt),
 * Bild-Quellen ihre URL. `null`, wenn die Quelle weder Canvas noch Bild ist —
 * solche Keys werden nie als Duplikat behandelt.
 */
let canvasSeq = 0;
const canvasIds = new WeakMap<HTMLCanvasElement, number>();

function sourceIdentity(source: CanvasImageSource): string | null {
  if (source instanceof HTMLCanvasElement) {
    let id = canvasIds.get(source);
    if (id === undefined) {
      id = ++canvasSeq;
      canvasIds.set(source, id);
    }
    return `c${id}`;
  }
  if (source instanceof HTMLImageElement) {
    return `i:${source.currentSrc || source.src || ""}`;
  }
  return null;
}

/**
 * Inventar-Hash einer Frame-Region (Duplikat-Erkennung, K2 m11-gfx-ladezeit-bake):
 * Hash ueber (Quell-Identitaet, cutX, cutY, w, h) — ERSETZT den alten
 * Pixel-Hash (getImageData ueber die ganze Frame-Region je Key, gemessen
 * ~2,0 s pro Kaltstart auf dem Redmi Pad, = groesster Einzel-Task).
 *
 * Bewusste Einschraenkung (dokumentiert in docs/lanes/m11-gfx-ladezeit-bake.md):
 * Die Pixel-Duplikat-Erkennung (`byHash`-Alias-Pfad) greift jetzt nur noch,
 * wenn ZWEI Keys dieselbe Quell-Instanz mit derselben Cut-Region teilen.
 * Pixel-identische Frames auf VERSCHIEDENEN Canvases (gemessen: 9 Paare, alle
 * FX-Folgeframes wie fx_orb_1/2) teilen sich keine Zelle mehr — Kosten:
 * 9 Zellen mehr im 1024er-Atlas (< 1 % Hoehe), Gewinn: ~2 s Kaltstart.
 */
function sourceHash(
  source: CanvasImageSource,
  fx: number,
  fy: number,
  fw: number,
  fh: number,
): string | null {
  const id = sourceIdentity(source);
  if (!id) return null;
  return `${id}|${fx},${fy},${fw}x${fh}`;
}

/**
 * Reine Duplikat-Auswahl (K2 m11-gfx-ladezeit-bake): der ERSTE Key eines
 * Hash-Werts bleibt kanonisch, alle weiteren werden zu Aliassen (packen kein
 * eigenes Rect, teilen sich das des kanonischen Frames). Keys mit `null`-Hash
 * (lesbare Quell-Identitaet fehlt) werden nie dedupliziert. Deterministisch
 * bei sortierter Eingabe (buildRuntimeAtlas sortiert vor dem Aufruf).
 */
export function dedupeBySourceHash(
  sizes: readonly { key: string; w: number; h: number }[],
  hashOf: (key: string) => string | null,
): { packSizes: { key: string; w: number; h: number }[]; aliasOf: Map<string, string> } {
  const aliasOf = new Map<string, string>();
  const byHash = new Map<string, string>();
  const packSizes = sizes.filter((s) => {
    const h = hashOf(s.key);
    if (h && byHash.has(h)) {
      aliasOf.set(s.key, byHash.get(h)!);
      return false;
    }
    if (h) byHash.set(h, s.key);
    return true;
  });
  return { packSizes, aliasOf };
}

/** Packt alle passenden Canvas-Texturen in einen 1024er-Shelf-Atlas. */
export function buildRuntimeAtlas(scene: Phaser.Scene): void {
  if (scene.textures.exists(ATLAS_KEY)) return;
  atlased.clear();
  runtimeState = null;
  const tCollect = performance.now();
  const keys = scene.textures.getTextureKeys().filter(shouldAtlasKey).sort();
  const sources = new Map<string, CanvasImageSource>();
  const sizes: { key: string; w: number; h: number }[] = [];
  const hashes = new Map<string, string | null>();
  for (const key of keys) {
    const texture = scene.textures.get(key);
    const source = texture.getSourceImage() as CanvasImageSource;
    const frame = texture.get();
    if (!source || !frame || frame.width <= 0 || frame.height <= 0) continue;
    sources.set(key, source);
    sizes.push({ key, w: frame.width, h: frame.height });
    hashes.set(key, sourceHash(source, frame.cutX, frame.cutY, frame.width, frame.height));
  }
  const collectMs = performance.now() - tCollect;
  const tPack = performance.now();
  // Duplikate: Keys mit identischem Inventar-Hash teilen sich eine Zelle
  // (Aliase werden nach dem Packen auf das Rect ihres kanonischen Frames
  // registriert). Reine Auswahl in dedupeBySourceHash (unit-getestet).
  const { packSizes, aliasOf } = dedupeBySourceHash(
    sizes,
    (key) => hashes.get(key) ?? null,
  );
  const packed = packAtlas(packSizes);
  const packMs = performance.now() - tPack;
  const tDraw = performance.now();
  const canvas = document.createElement("canvas");
  canvas.width = packed.width;
  canvas.height = packed.height;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  for (const p of packed.frames) {
    ctx.drawImage(sources.get(p.key)!, p.x, p.y, p.w, p.h);
  }
  const drawMs = performance.now() - tDraw;
  const tRegister = performance.now();
  const tAddCanvas = performance.now();
  // Registrierung analog bakeAtlas.registerBaked (K2 m10-atlas-pack): die
  // GL-Textur einmal selbst hochladen (renderer.createCanvasTexture) und per
  // TextureManager.create mit expliziten Seitenmassen registrieren. Der
  // CanvasTexture-Konstruktor von addCanvas macht zusaetzlich getImageData
  // ueber die GANZE Seite — gemessen ~540 ms des runtime-atlas-Tasks (host
  // UND Geraet, siehe docs/lanes/m11-ladezeit-atlasbake.md) — der entfaellt.
  // Canvas-Renderer (kein WebGL): Fallback addCanvas wie bisher.
  const renderer = scene.game.renderer as unknown as WebGLRendererLike;
  const glWrapper = renderer.createCanvasTexture
    ? (renderer.createCanvasTexture(canvas, false, false) as unknown)
    : null;
  let glWrapperOk = false;
  if (glWrapper) {
    const tex = scene.textures.create(ATLAS_KEY, glWrapper as never, packed.width, packed.height);
    if (tex) {
      glWrapperOk = true;
      if (!tex.has("__BASE")) tex.add("__BASE", 0, 0, 0, packed.width, packed.height);
    } else {
      scene.textures.addCanvas(ATLAS_KEY, canvas);
    }
  } else {
    scene.textures.addCanvas(ATLAS_KEY, canvas);
  }
  const addCanvasMs = performance.now() - tAddCanvas;
  const tFrames = performance.now();
  const atlas = scene.textures.get(ATLAS_KEY);
  for (const p of packed.frames) {
    atlas.add(p.key, 0, p.x, p.y, p.w, p.h);
    atlased.add(p.key);
  }
  for (const [key, canonical] of aliasOf) {
    const r = packed.frames.find((f) => f.key === canonical);
    if (!r) continue;
    atlas.add(key, 0, r.x, r.y, r.w, r.h);
    atlased.add(key);
  }
  const framesMs = performance.now() - tFrames;
  runtimeState = {
    canvas,
    ctx,
    sources,
    rects: [...packed.frames],
    cursor: packed.cursor,
    gl: glWrapperOk ? { renderer, wrapper: glWrapper } : null,
  };
  publishBreakdown({
    collectMs, packMs, drawMs, registerMs: performance.now() - tRegister,
    addCanvasMs, framesMs,
    keys: sizes.length, packed: packed.frames.length,
    width: packed.width, height: packed.height,
  });
  // Spät erzeugte heiße Texturen (z. B. enemy_shot_hd_*, die im Warmup NACH
  // dieser Aufgabe entstehen) werden synchron in den Atlas angehängt —
  // append-only am Shelf-Ende, bestehende Rechtecke bleiben unverändert.
  scene.textures.on("addtexture", (key: string) => {
    appendLateTexture(scene, key);
  });
}

/**
 * Hängt einen spät erzeugten heißen Key append-only an das Atlas-Ende.
 * Bestehende Frame-Rechtecke bleiben unverändert (kein Repack); passt der
 * Cell nicht mehr in die Canvas-Höhe, wird die Seite einmalig nach unten
 * vergrößert und aus den gehaltenen Quellen neu gezeichnet.
 */
function appendLateTexture(scene: Phaser.Scene, key: string): void {
  const st = runtimeState;
  if (!st || key === ATLAS_KEY || atlased.has(key) || !shouldAtlasKey(key)) return;
  if (!scene.textures.exists(key)) return;
  const texture = scene.textures.get(key);
  const source = texture.getSourceImage() as CanvasImageSource;
  const frame = texture.get();
  if (!source || !frame || frame.width <= 0 || frame.height <= 0) return;
  const cellW = frame.width + ATLAS_PAD * 2;
  const cellH = frame.height + ATLAS_PAD * 2;
  if (cellW > ATLAS_WIDTH) return;
  let { x, y, rowH } = st.cursor;
  if (x + cellW > ATLAS_WIDTH) {
    x = 0;
    y += rowH + ATLAS_GUTTER;
    rowH = 0;
  }
  if (y + cellH > st.canvas.height) {
    // Höhenwachstum leert den Canvas -> alle Zellen neu zeichnen.
    st.canvas.height = y + cellH;
    st.ctx.imageSmoothingEnabled = false;
    for (const r of st.rects) st.ctx.drawImage(st.sources.get(r.key)!, r.x, r.y, r.w, r.h);
  }
  st.ctx.drawImage(source, x + ATLAS_PAD, y + ATLAS_PAD, frame.width, frame.height);
  const rect: AtlasFrameRect = { key, x: x + ATLAS_PAD, y: y + ATLAS_PAD, w: frame.width, h: frame.height };
  st.rects.push(rect);
  st.sources.set(key, source);
  scene.textures.get(ATLAS_KEY).add(key, 0, rect.x, rect.y, rect.w, rect.h);
  atlased.add(key);
  st.cursor = { x: x + cellW + ATLAS_GUTTER, y, rowH: Math.max(rowH, cellH) };
  // Canvas-Upload nach dem Append: WebGL-Pfad direkt (updateCanvasTexture —
  // upload-only, ohne getImageData), CanvasTexture-Pfad (Fallback) via refresh.
  if (st.gl) {
    st.gl.renderer.updateCanvasTexture?.(st.canvas, st.gl.wrapper, false);
  } else {
    const pageTex = scene.textures.get(ATLAS_KEY) as Phaser.Textures.CanvasTexture | null;
    if (pageTex && typeof pageTex.refresh === "function") pageTex.refresh();
  }
}

/** Texture-Key, der zum Zeichnen benutzt werden soll (Atlas oder Original). */
export function atlasTextureKey(key: string): string {
  return atlased.has(key) ? ATLAS_KEY : key;
}

/** Setzt eine Textur korrekt, auch wenn ihr Frame im Atlas liegt. */
export function applyTexture(
  obj: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image,
  key: string,
): void {
  if (atlased.has(key)) obj.setTexture(ATLAS_KEY, key);
  else obj.setTexture(key);
}

/** Aktueller Frame-/Textur-Name (für „nur bei Änderung setzen“-Vergleiche). */
export function currentFrame(obj: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image): string {
  return obj.frame?.name ?? obj.texture.key;
}

/** Erzeugt ein Image direkt mit Atlas-Frame (spart einen setTexture-Aufruf). */
export function makeImage(scene: Phaser.Scene, x: number, y: number, key: string): Phaser.GameObjects.Image {
  return atlased.has(key)
    ? scene.add.image(x, y, ATLAS_KEY, key)
    : scene.add.image(x, y, key);
}

// ---------------------------------------------------------------------------
// Baked Atlas-Seiten (K2 m10-atlas-pack) — reine Packungs-Logik.
//
// Zweite Stufe neben dem Runtime-Atlas: statische, kleine Canvas-Texturen
// (Props, Icons, Player-/Portrait-Frames, Glyphen) werden NACH dem Erzeugen
// in Atlas-Seiten <= 2048 px kopiert. Der urspruengliche Texture-Key bleibt
// erhalten: Er wird mit einer Texture re-registriert, deren Source dieselbe
// WebGL-Textur wie die Seite benutzt und deren __BASE-Frame auf die Zelle
// zeigt (siehe bakeAtlas.ts, der Phaser-ABI-Teil). Aufrufer (GroundRenderer-
// Props, UI-Icons, font.ts-Glyphen) aendern sich nicht, aber alle gepackten
// Keys teilen sich eine GL-Textur pro Seite -> weniger Texturwechsel.
//
// Diese Datei bleibt frei von Laufzeit-Phaser-Nutzung, damit Vitest die
// puren Funktionen ohne DOM importieren kann.
// ---------------------------------------------------------------------------

/** Maximale Kantenlaenge einer gebackenen Atlas-Seite (Dom: <= 2048 px). */
export const BAKED_PAGE_SIZE = 2048;
/**
 * Kantenlaenge inkrementeller Seiten (Glyphen): kleiner, damit der Refresh
 * (Neu-Upload bei jeder neuen Glyphe) billig bleibt. 512 px fassen ~2200
 * 5x7-Glyphen — mehrere Seitenaequivalente der vorkommenden Glyphen.
 */
export const BAKED_INCREMENTAL_SIZE = 512;
/** Mindestabstand zwischen zwei Zellen auf einer Seite. */
export const BAKED_GUTTER = 2;
/** Transparentes Padding um jede Zelle (1 px Rand gegen Bleeding). */
export const BAKED_PAD = 1;

/** Praefixe der statischen, kleinen Texturen, die gebacken werden. */
export const BAKE_PREFIXES = ["prop_", "icon_", "player_", "portrait_", "glyph_"];

export function shouldBakeKey(key: string): boolean {
  return BAKE_PREFIXES.some((p) => key.startsWith(p));
}

export interface PackedFrame {
  key: string;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PackPagesResult {
  pageSize: number;
  pages: { width: number; height: number; usedHeight: number }[];
  frames: PackedFrame[];
  /** Keys, die zu gross fuer eine Seite waren (bleiben Einzeltexturen). */
  overflow: string[];
}

/**
 * Reine, deterministische Shelf-Packung in Seiten <= pageSize.
 * Sortierung (Hoehe absteigend, dann Key) macht das Ergebnis unabhaengig von
 * der Eingabereihenfolge. Jede Zelle ist `frame + 2 * pad` gross, zwischen
 * Zellen liegt mindestens `gutter` px.
 */
export function packPages(
  sizes: readonly { key: string; w: number; h: number }[],
  pageSize: number = BAKED_PAGE_SIZE,
  gutter: number = BAKED_GUTTER,
  pad: number = BAKED_PAD,
): PackPagesResult {
  const ordered = [...sizes].sort((a, b) => (b.h - a.h) || (a.key < b.key ? -1 : 1));
  const frames: PackedFrame[] = [];
  const overflow: string[] = [];
  const pages: { width: number; height: number; usedHeight: number }[] = [];
  let x = 0;
  let y = 0;
  let rowH = 0;
  for (const s of ordered) {
    const cellW = s.w + pad * 2;
    const cellH = s.h + pad * 2;
    if (cellW > pageSize || cellH > pageSize) {
      overflow.push(s.key);
      continue;
    }
    if (pages.length === 0) pages.push({ width: pageSize, height: pageSize, usedHeight: 0 });
    if (x + cellW > pageSize) {
      x = 0;
      y += rowH + gutter;
      rowH = 0;
    }
    if (y + cellH > pageSize) {
      pages.push({ width: pageSize, height: pageSize, usedHeight: 0 });
      x = 0;
      y = 0;
      rowH = 0;
    }
    frames.push({ key: s.key, page: pages.length - 1, x: x + pad, y: y + pad, w: s.w, h: s.h });
    x += cellW + gutter;
    rowH = Math.max(rowH, cellH);
    pages[pages.length - 1].usedHeight = Math.max(pages[pages.length - 1].usedHeight, y + rowH);
  }
  return { pageSize, pages, frames, overflow };
}
