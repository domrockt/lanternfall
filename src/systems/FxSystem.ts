import Phaser from "phaser";
import { DEPTH } from "../gfx/depth";
import { EVOLUTION_SIGNATURES, FX_FRAME_COUNTS, SIGNATURE_FRAME_COUNT, fxFrames, signatureTextureKey, fxAlphaForDpr, glowCapFor, isBossFxKey, GlowBudget, mixelFrameKey, mixelLevelFor, type FxLodLevel } from "../gfx/gen-fx";
import { applyTexture, currentFrame, makeImage } from "../gfx/atlas";
import { ambientBudgetFor, lodFor } from "../logic/lod";
import { QUALITY, DEVICE_NODE, DEVICE_MAX_FX_ACTIVE, DEVICE_MAX_PARTICLES } from "../config";
import {
  effectiveFxSpriteCap,
  effectiveParticleCap,
  glowAreaCapForQuality,
  glowEnabledFor,
} from "../logic/quality";

/**
 * M10-A4 (Bedarfsmeldung m10-android-perf, 2026-11-27): ADD-Glows klein halten.
 * Messbasis shots/m10-fx-add-cap-baseline.json (500-Gegner-Frame, 780x360@3):
 * der fx-Pool bringt ~217k Device-Pixel ADD-Overdraw (77 % Bildflaeche) bei nur
 * ~17 Sprites — groszuegige Halo-Groessen plus ausgebrannte Glows (alpha 0,014)
 * kosten volle Fuellrate ohne Sichtbarkeit. Zwei Deckel, beide rein visuell:
 */
/** ADD-Glows unter diesem Alpha sind unsichtbar, aber voll rasterisiert -> frueh freigeben. */
export const ADD_GLOW_ALPHA_FLOOR = 0.04;

/**
 * M10 #5220 (Blocker "Boss-FX-Kontrast"): Mindest-Alpha-Boden fuer Boss-spezifische
 * Effekte (isBossFxKey, nur fx_boss_core). Beim Spawn wird alphaFrom auf >= 0,7
 * geklemmt; Boss-FX sind von fxAlpha-Daempfung, dpr-Alpha und ADD-Glow-Deckel
 * ausgenommen und rendern bewusst NORMAL — unter ADD waere die dunkle Tintenkontur
 * aus Karte #5219 unsichtbar (ADD kann nicht abdunkeln). Der Lifetime-Fade
 * (alphaTo) bleibt wie bei allen FX unveraendert.
 */
export const BOSS_FX_ALPHA_FLOOR = 0.7;

// ── M10-weapon-shot-readability (K3): Draw-Pfad-Hebel fuer Waffen-Shots ─────
// Vorher-Messung (~/games/.evidence/m10-weapon-shot-readability/m10-weapon-shot-
// before.json): im 300er-Chaos liegen 29-64 % der Schuss-Pixel an A7-Near-White,
// weil additive Support-Glows (fx_halo) hinter den Projektilen auf Weiss
// stacken und additive Schweife im Endgame (alphaScale 0,2-0,5 + dprAlpha 0,6 — seit Stufe 2 (m10-vfx-restore-st2-r2) 0,7)
// versanden. Beide Hebel wirken nur auf die Start-Alpha von FX im Waffen-Shot-
// Umfeld — Trefferpfad, Radius, Timing und Schaden bleiben unberuehrt.
/**
 * Deckel fuer additive Support-Glows (fx_halo): deren Kern ist lanternWhite;
 * mit Start-Alpha 0,8-0,9 stacken sie hinter Orb/Kugel/Ring zu Near-White.
 * Max. 45 % Start-Alpha haelt den Glow als Kante sichtbar, ohne das Projektil
 * auszuwaschen. (fx_halo hinter Boss-/Event-Pfaden bleibt via makeImage-Pfad
 * in CombatSystem — bewusst nicht Teil dieses Deckels.)
 */
export const SHOT_SUPPORT_ADD_ALPHA_CEIL = 0.45;
export const SHOT_SUPPORT_GLOW_KEYS: ReadonlySet<string> = new Set(["fx_halo"]);

/**
 * Alpha-Boden fuer additive Waffen-Trail-/Schweif-Keys: unter Endgame-
 * Daempfung (alphaScale bis 0,2, dprAlpha 0,6 — seit Stufe 2: 0,7) fallen sie auf <= 0,12 und
 * das Projektil liest sich als nacktes Sprite ohne Bewegungsrichtung. Der
 * Boden haelt die Schweif-Signatur sichtbar (rein visuell).
 */
export const SHOT_TRAIL_ALPHA_FLOOR = 0.3;
export const SHOT_TRAIL_KEYS: ReadonlySet<string> = new Set(["fx_ember_trail", "fx_ice", "fx_fire", "fx_thorn"]);

/** Max. Screengroesse (Device-Pixel-Flaeche) je ADD-Glow, solange der Regler gesenkt hat (96x96 @dpr3). */
export const ADD_GLOW_MAX_SCREEN_AREA = 9216;

/**
 * M10-perf-cap-rollback (2026-11-27): der Flaechen-Deckel greift nur noch, wenn
 * der adaptive DPR-Budget-Regler tatsaechlich gesenkt hat (RENDER_SCALE > 1,
 * Android-Sicherheitsnetz). Auf iGPU/GPU bleibt RENDER_SCALE = 1 — grosse Feuer-/
 * Aura-Glows laufen wieder volllaufend (Befund: Deckel kostete Optik ohne
 * FPS-Nutzen, alle iGPU-Läufe vsync-60, siehe docs/lanes/m10-perf-cap-rollback.md).
 * Rein funktional; Laufzeit nutzt das Live-Binding RENDER_SCALE aus config.ts.
 */
/**
 * M10-android-scale-floor-r2 (K2): RETIERT — der Teiler-Regler existiert
 * nicht mehr (RENDER_SCALE_MAX = 1), der Flaechen-Deckel kommt jetzt aus der
 * Qualitaetsstufe (glowAreaCapForQuality). Funktion bleibt fuer die
 * Unit-Tests des alten Verhaltens (tests/fx-add-cap.test.ts).
 */
export function glowAreaCapForRenderScale(renderScale: number): number {
  if (!Number.isFinite(renderScale)) {
    return renderScale === Number.POSITIVE_INFINITY ? ADD_GLOW_MAX_SCREEN_AREA : Number.POSITIVE_INFINITY;
  }
  return renderScale > 1 ? ADD_GLOW_MAX_SCREEN_AREA : Number.POSITIVE_INFINITY;
}

export interface GlowScaleClamp {
  scaleFrom: number;
  scaleTo: number;
  capped: boolean;
}

/**
 * Skaliert einen ADD-Glow so, dass seine Device-Pixel-Flaeche <= capArea bleibt.
 * texW/texH in Device-Pixel, aspect = scaleX/scaleY-Faktor. Flaeche, nicht Kante:
 * duenne Beams (Blitz/Kette) bleiben lang, nur die Flaeche wird begrenzt.
 * Rein funktional und deterministisch (unit-getestet in tests/fx-add-cap.test.ts).
 */
export function clampGlowScreenArea(
  texW: number,
  texH: number,
  scaleFrom: number,
  scaleTo: number,
  aspect: number,
  capArea: number,
): GlowScaleClamp {
  if (!(capArea > 0) || !Number.isFinite(capArea)) return { scaleFrom, scaleTo, capped: false };
  const w = Math.max(0, texW) * Math.abs(aspect || 1);
  const h = Math.max(0, texH);
  if (!(w > 0) || !(h > 0)) return { scaleFrom, scaleTo, capped: false };
  const worst = Math.max(Math.abs(scaleFrom), Math.abs(scaleTo));
  const area = w * h * worst * worst;
  if (area <= capArea) return { scaleFrom, scaleTo, capped: false };
  const f = Math.sqrt(capArea / area);
  return { scaleFrom: scaleFrom * f, scaleTo: scaleTo * f, capped: true };
}

/** M10: aktueller dpr (Geraetepixel/Spielpixel); node-Tests ohne window -> 1. */
function currentDpr(): number {
  return typeof window !== "undefined" && window.devicePixelRatio ? window.devicePixelRatio : 1;
}

/** M10: Ein Glow-Budget pro Szene — FX- und Partikel-Pool teilen sich den
 *  Deckel, damit die Summe aller additiven Sprites begrenzt bleibt. */
const glowBudgets = new WeakMap<Phaser.Scene, GlowBudget>();
function glowBudgetFor(scene: Phaser.Scene): GlowBudget {
  let budget = glowBudgets.get(scene);
  if (!budget) {
    budget = new GlowBudget(glowCapFor("full"));
    glowBudgets.set(scene, budget);
    // M10 (Review K2/S1): Szenen-Shutdown ohne combat.clear() wuerde Slots der
    // alten Run ewig belegen — Budget beim Shutdown freigeben, nicht leaken.
    scene.events?.once?.(Phaser.Scenes.Events.SHUTDOWN, () => budget?.reset());
  }
  return budget;
}

/**
 * M10-tablet-fx-hotspot (K2, 2026-11-28): alle ADD-Glow-Sprites rendern in einem
 * zusammenhaengenden Depth-Band. Root Cause (docs/lanes/m10-tablet-fx-rootcause.md,
 * Beleg ~/games/.evidence/m10-tablet-fx-rootcause/): Phaser flushed den Batch bei
 * jeder ADD↔NORMAL-Grenze im depth-sortierten Walk (WebGLRenderer.setBlendMode,
 * flush + blendFunc + Vertex-Upload). ADD-Glows lagen bisher auf DEPTH.fxLow (7)
 * MITTEN zwischen NORMAL-Draws -> 29-35 Blend-Wechsel/Frame bei vollem Evo-Stapel
 * (gemessen 32/Frame). Liegen alle ADD-Glows in einem Band, bleiben genau 2
 * Grenzen (Eintritt/Austritt) — gemessen stackA:+6: 32 -> 2 FX-Grenzen.
 * Das Band liegt zwischen fxLow (7, NORMAL-FX-Formen) und death (8): Glows
 * ueberlagern weiter ihre Form und bleiben unter Gegnern (9) — Zeichenreihenfolge
 * aus GAME.md unveraendert, nur additives Licht zeichnet leicht spaeter.
 */
export const FX_GLOW_DEPTH = DEPTH.fxLow + 0.5;

/**
 * Pure Helfer (unit-getestet in tests/tablet-fx-budget.test.ts): Tiefe eines
 * FX-Sprites aus Basis-Tiefe und Glow-Zustand. glow=true zwingt das Sprite in
 * das ADD-Band, glow=false laesst die gewuenschte Basis-Tiefe unverändert.
 * Nur Sprites, deren Basis UNTERHALB der Gegner liegt (<= death), ruecken ins
 * Band (Review m10-tablet-fx-hotspot): additive Treffer-/Tod-FX auf
 * enemyDeath (11) MUSSSEN ueber den Gegnern bleiben (im 300er-Gedraenge sonst
 * unsichtbar, s. CombatSystem shard-/dust-/sputter-Bursts) — sie rendern
 * weiter auf ihrer Basis-Tiefe (bewusste Rest-Insel, dokumentiert in der
 * Lane-Doku).
 */
export function glowDepthFor(baseDepth: number, glow: boolean): number {
  return glow && baseDepth <= DEPTH.death ? FX_GLOW_DEPTH : baseDepth;
}

// ── m10-fx-alloc-trim (K2): alloc-arme Spawn-/Draw-Pfade ────────────────────
/**
 * Frame-Arrays sind deterministisch (fxFrames bzw. mixelFrameKey) und werden
 * nur gelesen — je Basis+Stufe genau ein geteiltes Array statt einem je Spawn
 * (Chaos: mehrere hundert Spawns/s). Identitaets-Schutz: nur Arrays, die aus
 * diesem Cache stammen, werden auch fuer den Mixel-Cache benutzt; fremde
 * Frame-Arrays (Caller) verhalten sich bitgleich wie bisher (frisches map()).
 */
const framesCache = new Map<string, string[]>();
const mixelFramesCache = new Map<string, string[]>();

function cachedFrames(base: string, count: number): string[] {
  const key = `${base}|${count}`;
  let arr = framesCache.get(key);
  if (!arr) {
    arr = fxFrames(base, count);
    framesCache.set(key, arr);
  }
  return arr;
}

function mixelFramesFor(frames: string[], level: number): string[] {
  const canonical = cachedFrames(frames[0], frames.length);
  if (frames !== canonical) return frames.map((k) => mixelFrameKey(k, level));
  const key = `${frames[0]}|${frames.length}|${level}`;
  let arr = mixelFramesCache.get(key);
  if (!arr) {
    arr = frames.map((k) => mixelFrameKey(k, level));
    mixelFramesCache.set(key, arr);
  }
  return arr;
}

/**
 * Wiederverwendetes Options-Objekt fuer die Spawn-Helfer (burst/shards/beam/
 * bolt/decal/spawnAnim/spawnEvolution). Vorher erzeugte jeder Helper je Aufruf
 * ein Objekt-Literal-Spread im Young-Gen; spawn() liest die Felder
 * ausschliesslich synchron, es gibt keine Retention -> Wiederverwendung
 * verhaelt sich bitgleich.
 */
function resetOpts(o: FxOptions): FxOptions {
  o.vx = undefined; o.vy = undefined; o.life = undefined;
  o.scaleFrom = undefined; o.scaleTo = undefined; o.aspect = undefined;
  o.alphaFrom = undefined; o.alphaTo = undefined; o.rotation = undefined;
  o.spin = undefined; o.tint = undefined; o.additive = undefined;
  o.depth = undefined; o.frames = undefined; o.frameRate = undefined;
  o.alphaScaleExempt = undefined;
  return o;
}

/** Alle Felder von src in den (bereits resetteten) Scratch uebernehmen. */
function copyOptsInto(dst: FxOptions, src: Partial<FxOptions>): FxOptions {
  dst.vx = src.vx; dst.vy = src.vy; dst.life = src.life;
  dst.scaleFrom = src.scaleFrom; dst.scaleTo = src.scaleTo; dst.aspect = src.aspect;
  dst.alphaFrom = src.alphaFrom; dst.alphaTo = src.alphaTo; dst.rotation = src.rotation;
  dst.spin = src.spin; dst.tint = src.tint; dst.additive = src.additive;
  dst.depth = src.depth; dst.frames = src.frames; dst.frameRate = src.frameRate;
  dst.alphaScaleExempt = src.alphaScaleExempt;
  return dst;
}

/** Spawn-Evolution-Cooldown-Key ohne String-Allokation je Aufruf. */
const SIG_SLOT = new Map<string, number>(
  Object.keys(EVOLUTION_SIGNATURES).map((k, i) => [k, i] as const),
);
function sigSlotFor(evolution: string, kind: "hit" | "death"): number {
  const base = SIG_SLOT.get(evolution) ?? -1;
  return base * 2 + (kind === "hit" ? 0 : 1);
}

/** Laufzeitdatensatz eines Effekt-Sprites (public fuer Tests). */
export interface FxRuntime {
  sprite: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  scaleFrom: number;
  scaleTo: number;
  /** Seitenverhältnis-Multiplikator: scaleX = scale * aspect (Beams bleiben dünn). */
  aspect: number;
  alphaFrom: number;
  alphaTo: number;
  rotation: number;
  spin: number;
  frames: string[];
  frameRate: number;
  active: boolean;
  additive: boolean;
  /** M10: Evolutions-Signaturen bleiben auch im Minimal-LOD voll sichtbar. */
  alphaScaleExempt: boolean;
  /** M10: Sprite belegt gerade einen Glow-Slot (ADD-Blend) des Overdraw-Deckels. */
  glow: boolean;
  /** M10-tablet-fx-hotspot: gewuenschte Basis-Tiefe (ohne ADD-Band-Verschiebung). */
  depthBase: number;
  /**
   * Mixel-Fix (Dom 21:15Z): aktive Bake-Stufe der Effekt-Textur (1 = Level-1-
   * Key). scaleFrom/scaleTo bleiben die gewuenschte Groesse in Spielpixeln;
   * gezeichnet wird mit Scale/mixelLevel (<= 1), damit ein Textur-Pixel
   * hoechstens 1 Spielpixel deckt (keine 6–8-px-Bloecke mehr).
   */
  mixelLevel: number;
  /**
   * m10-fx-alloc-trim (K2): zuletzt gezeichnete Werte. Phaser-Setter werden im
   * Draw-Pfad nur aufgerufen, wenn sich der Wert geaendert hat — identischer
   * Wert => identischer Sprite-Zustand (bitgleich), aber kein Setter-/Dirty-
   * Churn fuer ruhende Werte (Rotation ohne Spin, eingeschwungene Scale).
   */
  cx: number;
  cy: number;
  csx: number;
  csy: number;
  ca: number;
  cr: number;
}

export interface FxOptions {
  texture: string;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  life?: number;
  scaleFrom?: number;
  scaleTo?: number;
  /** Optionaler Seitenverhältnis-Multiplikator (nur X); Beams nutzen das für dünne Linien. */
  aspect?: number;
  alphaFrom?: number;
  alphaTo?: number;
  rotation?: number;
  spin?: number;
  tint?: number;
  additive?: boolean;
  depth?: number;
  /** Frame-Animation (4–8 handgesetzte Frames); ohne Angabe statische Textur. */
  frames?: string[];
  /** Frames pro Sekunde der Animation (Default 18). */
  frameRate?: number;
  /** M10: von der Endgame-Alpha-Dämpfung ausnehmen (Evolutions-Signaturen). */
  alphaScaleExempt?: boolean;
}

/**
 * Gepoolter Effekt-Pool für Waffen-VFX, Ringe, Blitze und Ereignis-Inszenierung.
 * Bewusst ohne Phaser-Tweens (Massen-VFX bei 500 Gegnern), Update in festen Schritten.
 *
 * Zusätzlich gibt es einen eigenen Partikel-Pool (`ParticleSystem`) mit größerem
 * Cap: die 160er-Grenze gilt nur für große Effekt-Sprites, nicht für Funken.
 */
export class FxSystem {
  readonly active: FxRuntime[] = [];
  private readonly free: FxRuntime[] = [];
  private readonly scene: Phaser.Scene;
  /** Obergrenze für große Effekt-Sprites (LOD senkt sie bei Extremlast).
   *  M10-device-janky-node: am Geräteknoten auf das medium-Budget geklemmt
   *  (DEVICE_MAX_FX_ACTIVE). m10-fx-medium-cap K2: das Tier-Budget klemmt
   *  zusätzlich am Spawn-Gate (effectiveFxSpriteCap) — medium = 80. */
  private maxActive = DEVICE_NODE ? Math.min(220, DEVICE_MAX_FX_ACTIVE) : 220;
  /** Trails abschaltbar (LOD): spart Draw-Aufrufe bei > 400 Gegnern. */
  trailsEnabled = true;
  /** M6-Endgame-Dämpfung: Alpha-Faktor für alle neuen Effekte (1 = unverändert). */
  alphaScale = 1;
  /** M10-Attribution: kompletter FX-Pool abschaltbar (nur Messung, kein Spielpfad). */
  enabled = true;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /** Effekt-Alpha dämpfen (Endgame): 1 = voll, < 1 = transparenter.
   *  Wirkt auch auf bereits aktive Effekte, damit ein LOD-Wechsel mitten im
   *  Kampf sofort lesbar wird (und Debug-Vorher/Nachher im selben Frame geht). */
  setAlphaScale(scale: number): void {
    const next = Math.max(0.2, Math.min(1, scale));
    if (next === this.alphaScale) return;
    const ratio = next / this.alphaScale;
    this.alphaScale = next;
    const budget = glowBudgetFor(this.scene);
    for (const fx of this.active) {
      if (fx.alphaScaleExempt) continue;
      fx.alphaFrom = Math.max(0, Math.min(1, fx.alphaFrom * ratio));
      const a = Math.max(0, Math.min(1, fx.sprite.alpha * ratio));
      // m10-fx-alloc-trim (K2, Reviewer-Sollte 1): ca-Invariante halten,
      // sonst unterschlaegt das Alpha-Gate in update() den neuen Wert.
      fx.ca = a;
      fx.sprite.setAlpha(a);
      const blendAdd = fx.additive && next >= 0.7;
      // M10 (Review K2/K1): Re-Promotion braucht einen echten Glow-Slot —
      // sonst hebelt ein LOD-Rueckwechsel (minimal -> full) den Deckel aus,
      // weil frueher per NORMAL-Fallback abgewiesene Sprites ohne Slot-Request
      // wieder auf ADD gestellt wuerden. Ohne freien Slot bleibt NORMAL.
      if (blendAdd && !fx.glow && glowEnabledFor(QUALITY)) fx.glow = budget.request();
      // M10: faellt ein Glow unter den ADD-Schwellwert, gibt er seinen Slot frei.
      if (!blendAdd && fx.glow) {
        budget.release();
        fx.glow = false;
      }
      fx.sprite.setBlendMode(fx.glow ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
      // M10-tablet-fx-hotspot: Glow-Zustand aendert auch das Band (ADD-Band vs. Basis).
      fx.sprite.setDepth(glowDepthFor(fx.depthBase, fx.glow));
    }
  }

  setMaxActive(max: number): void {
    // M10-device-janky-node: Geräteknoten — LOD-Cap an das medium-Budget
    // klemmen (Desktop: DEVICE_NODE = false -> bitgleich max).
    const capped = DEVICE_NODE ? Math.min(max, DEVICE_MAX_FX_ACTIVE) : max;
    this.maxActive = Math.max(24, Math.floor(capped));
    // M10: LOD-Stufe aus dem Effekt-Cap ableiten (lod.ts wird nur gelesen) und
    // den geteilten Glow-Deckel anpassen: 180 = full, 90 = reduced, 60 = minimal.
    const level: FxLodLevel = this.maxActive <= 60 ? "minimal" : this.maxActive <= 90 ? "reduced" : "full";
    glowBudgetFor(this.scene).setCap(glowCapFor(level));
  }

  spawn(opts: FxOptions): FxRuntime | null {
    if (!this.enabled) return null;
    // m10-fx-medium-cap (K2): Tier-Budget zusätzlich am Gate — high bleibt
    // bitgleich (min(lodCap, 220) = lodCap), medium klemmt auf 80.
    if (this.active.length >= effectiveFxSpriteCap(QUALITY, this.maxActive)) return null;
    const fx = this.free.pop() ?? this.createRuntime();
    fx.x = opts.x;
    fx.y = opts.y;
    fx.vx = opts.vx ?? 0;
    fx.vy = opts.vy ?? 0;
    fx.life = opts.life ?? 0.35;
    fx.maxLife = fx.life;
    fx.scaleFrom = opts.scaleFrom ?? 1;
    fx.scaleTo = opts.scaleTo ?? fx.scaleFrom;
    fx.aspect = opts.aspect ?? 1;
    // Additive Glows stacken auf 255: im Endgame deshalb quadratisch dämpfen,
    // sonst bleibt der weiße Kern trotz Alpha-Faktor stehen.
    // M10 #5220: Boss-spezifische Effekte sind vom gesamten LOD-Pfad ausgenommen
    // (Daempfung, dpr-Alpha, ADD-Glow-Deckel) und bekommen den Mindest-Alpha-Boden.
    const bossFx = isBossFxKey(opts.texture) || (opts.frames !== undefined && isBossFxKey(opts.frames[0]));
    const additive = opts.additive !== false && !bossFx;
    const exempt = opts.alphaScaleExempt === true || bossFx;
    const scaleFactor = exempt ? 1 : this.alphaScale;
    const extra = additive ? scaleFactor : 1;
    // M10: dpr-Skalierung — bei dpr > 2 kostet jedes additive Sprite die volle
    // Device-Flaeche (2,5 Mio px bei 780x360@3), Alpha daher daempfend (Stufe 2, m10-vfx-restore-st2-r2: 0,7 statt 0,6).
    const dprAlpha = additive ? fxAlphaForDpr(currentDpr()) : 1;
    let alphaFrom = (opts.alphaFrom ?? 0.9) * scaleFactor * extra * dprAlpha;
    if (bossFx) alphaFrom = Math.max(alphaFrom, BOSS_FX_ALPHA_FLOOR);
    // M10-weapon-shot-readability (K3): Support-Glows deckeln, Schweife mit
    // Alpha-Boden halten — siehe Konstanten-Kommentar oben.
    if (SHOT_SUPPORT_GLOW_KEYS.has(opts.texture)) {
      alphaFrom = Math.min(alphaFrom, SHOT_SUPPORT_ADD_ALPHA_CEIL);
    }
    if (SHOT_TRAIL_KEYS.has(opts.texture)) {
      alphaFrom = Math.max(alphaFrom, SHOT_TRAIL_ALPHA_FLOOR);
    }
    fx.alphaFrom = alphaFrom;
    fx.alphaScaleExempt = exempt;
    fx.alphaTo = opts.alphaTo ?? 0;
    fx.rotation = opts.rotation ?? 0;
    fx.spin = opts.spin ?? 0;
    fx.frames = opts.frames ?? cachedFrames(opts.texture, 1);
    fx.frameRate = opts.frameRate ?? 18;
    fx.active = true;
    const sprite = fx.sprite;
    applyTexture(sprite, fx.frames[0]);
    // m10-fx-alloc-trim (K2): Draw-Caches initial mitsetzen (Spawn-Pfad
    // bleibt unveraendert, nur die Felder werden mitgeschrieben).
    fx.cx = Math.round(fx.x);
    fx.cy = Math.round(fx.y);
    sprite.setPosition(fx.cx, fx.cy);
    // M10-android-scale-floor-r2 (K3): ADD-Glows auf Screengroesse cappen —
    // Deckel aus der Qualitaetsstufe (medium = 9216, low = 2025; high offen).
    if (additive) {
      const clamped = clampGlowScreenArea(
        sprite.width || 0, sprite.height || 0,
        fx.scaleFrom, fx.scaleTo, fx.aspect,
        glowAreaCapForQuality(QUALITY),
      );
      if (clamped.capped) {
        fx.scaleFrom = clamped.scaleFrom;
        fx.scaleTo = clamped.scaleTo;
      }
    }
    // Mixel-Fix: Bake-Stufe waehlen, BEVOR skaliert wird. Der Screengroessen-
    // Deckel oben rechnet bewusst mit der Level-1-Textur und Spielpixel-Scale;
    // die echte Device-Flaeche ist texW*L * (Scale/L)^2 = texW*Scale^2/L und
    // bleibt damit UNTER der Deckel-Obergrenze (Stufe L verkleinert um Faktor L).
    fx.mixelLevel = mixelLevelFor(fx.frames[0], Math.max(Math.abs(fx.scaleFrom), Math.abs(fx.scaleTo)));
    if (fx.mixelLevel > 1) {
      fx.frames = mixelFramesFor(fx.frames, fx.mixelLevel);
      applyTexture(sprite, fx.frames[0]);
    }
    fx.csx = (fx.scaleFrom * fx.aspect) / fx.mixelLevel;
    fx.csy = fx.scaleFrom / fx.mixelLevel;
    sprite.setScale(fx.csx, fx.csy);
    fx.ca = fx.alphaFrom;
    sprite.setAlpha(fx.ca);
    fx.cr = fx.rotation;
    sprite.setRotation(fx.cr);
    fx.depthBase = opts.depth ?? DEPTH.fxLow;
    fx.additive = additive;
    // Minimal-LOD: grosse additive Flächen auf NORMAL legen, sonst bleibt der
    // Kern trotz Alpha-Dämpfung weiß (additive Sprites stacken auf 255).
    // M10: Deckel — nur Sprites mit echtem ADD-Blend belegen einen Glow-Slot;
    // ueber dem Deckel faellt das Sprite auf NORMAL zurueck (Form bleibt).
    const blendAdd = fx.additive && this.alphaScale >= 0.7;
    const budget = glowBudgetFor(this.scene);
    // K3 (m10-android-scale-floor-r2): low schaltet den ADD-Glow-Pfad ab
    // (Glow-Budget glow=false -> NORMAL-Blend, wie beim Slot-Fallback).
    fx.glow = blendAdd && glowEnabledFor(QUALITY) ? budget.request() : false;
    sprite.setBlendMode(fx.glow ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
    // M10-tablet-fx-hotspot: echte ADD-Glows rendern im zusammenhaengenden Band.
    sprite.setDepth(glowDepthFor(fx.depthBase, fx.glow));
    if (opts.tint !== undefined) sprite.setTint(opts.tint);
    else sprite.clearTint();
    sprite.setVisible(true).setActive(true);
    this.active.push(fx);
    return fx;
  }

  /** Frame-Animation per Basis-Key (Frame-Anzahl aus FX_FRAME_COUNTS). */
  spawnAnim(base: string, x: number, y: number, opts: Partial<FxOptions> = {}): FxRuntime | null {
    const count = FX_FRAME_COUNTS[base] ?? 1;
    // m10-fx-alloc-trim (K2): Scratch statt Objekt-Spread je Aufruf.
    const o = copyOptsInto(resetOpts(this.scratchOpts), opts);
    o.texture = base;
    o.x = x;
    o.y = y;
    o.frames = opts.frames ?? cachedFrames(base, count);
    o.frameRate = opts.frameRate ?? count / Math.max(0.05, opts.life ?? 0.35);
    return this.spawn(o);
  }

  /** Kurzer Partikel-Burst (Treffer/Tod), radial gestreut. */
  burst(texture: string, x: number, y: number, count: number, opts: Partial<FxOptions> = {}): void {
    const life = opts.life ?? 0.22;
    for (let i = 0; i < count; i++) {
      const a = this.rand() * Math.PI * 2;
      const speed = 24 + this.rand() * 46;
      const o = copyOptsInto(resetOpts(this.scratchOpts), opts);
      o.texture = texture;
      o.x = x;
      o.y = y;
      o.vx = Math.cos(a) * speed;
      o.vy = Math.sin(a) * speed;
      o.life = life * (0.7 + this.rand() * 0.6);
      o.scaleFrom = opts.scaleFrom ?? 1;
      o.scaleTo = opts.scaleTo ?? 0.2;
      o.alphaFrom = opts.alphaFrom ?? 0.9;
      o.alphaTo = 0;
      this.spawn(o);
    }
  }

  /**
   * M10: Treffer-/Todes-Signatur einer Evolution. Form, Palette und Lifetime kommen
   * aus `EVOLUTION_SIGNATURES`; die Textur ist bereits in Palettenfarben gebacken.
   * LOD-Garantie: Alpha faellt nie unter 0,5, Blend bleibt NORMAL — die Form und
   * der Haupt-Palettenindex bleiben damit auch bei 300+ Gegnern unterscheidbar.
   * Cooldown pro Evolution+Art verhindert Sprite-Flut in AoE-Kills.
   */
  spawnEvolution(
    evolution: string,
    kind: "hit" | "death",
    x: number,
    y: number,
    opts: Partial<FxOptions> = {},
  ): FxRuntime | null {
    const sig = EVOLUTION_SIGNATURES[evolution];
    if (!sig) return null;
    // m10-fx-alloc-trim (K2): Cooldown-Slot ohne String-Key je Aufruf.
    const slot = sigSlotFor(evolution, kind);
    const now = this.scene.time.now;
    const baseLife = kind === "hit" ? sig.hitLifetime : sig.deathLifetime;
    const last = this.signatureLast.get(slot) ?? -1e9;
    if (now - last < baseLife * 450) return null;
    this.signatureLast.set(slot, now);
    const texture = signatureTextureKey(evolution, kind);
    // M10-evo-fx-phoenix / -soulpyre / -winter: Signaturen mit drawScale rendern
    // ihre Textur in Zielgrösse (Phönix 128x128, Seelenleuchtfeuer 96x96,
    // Ewiger Winter 128x128) und zeichnen mit Draw-Scale 1 —
    // Mixel-Regel „nie > 1x hochskalieren". Alt: 32x32-Texturen, Hit 3,2–3,6 /
    // Death 4,0–4,6, volle Alpha auch im Minimal-LOD (alphaScaleExempt,
    // Untergrenze effektiv 0,95).
    const drawScale = sig.drawScale;
    const spin = sig.shape === "splitter" ? (kind === "hit" ? 2.2 : 1.4) : sig.shape === "cloud" ? 0.7 : 0;
    // m10-fx-alloc-trim (K2): Scratch statt Objekt-Spread je Aufruf.
    const o = copyOptsInto(resetOpts(this.scratchOpts), opts);
    o.texture = texture;
    o.frames = opts.frames ?? cachedFrames(texture, SIGNATURE_FRAME_COUNT);
    o.x = x;
    o.y = y;
    o.life = opts.life ?? baseLife;
    o.scaleFrom = opts.scaleFrom ?? drawScale?.[0] ?? (kind === "hit" ? 3.2 : 4.0);
    o.scaleTo = opts.scaleTo ?? drawScale?.[1] ?? (kind === "hit" ? 3.6 : 4.6);
    o.alphaFrom = opts.alphaFrom ?? 0.95;
    o.alphaTo = 0;
    o.additive = false;
    o.depth = DEPTH.enemyDeath;
    o.spin = opts.spin ?? spin;
    o.rotation = opts.rotation ?? (sig.palette[0] % 7) * 0.42;
    o.alphaScaleExempt = true;
    return this.spawn(o);
  }

  private signatureLast = new Map<number, number>();

  /** Deterministischer LCG statt Math.random (reproduzierbare VFX-Screenshots). */
  private seq = 0x9e3779b9;
  private rand(): number {
    this.seq = (this.seq * 1664525 + 1013904223) >>> 0;
    return this.seq / 0x100000000;
  }

  /** Linie (Blitz/Speer) als rotiertes Segment. */
  beam(texture: string, x1: number, y1: number, x2: number, y2: number, opts: Partial<FxOptions> = {}): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    // Nur in Y strecken: die Linie bleibt texW Pixel breit statt len/8-fach aufzublähen.
    const stretch = len / 8;
    // m10-fx-alloc-trim (K2): Scratch statt Objekt-Spread je Aufruf.
    const o = copyOptsInto(resetOpts(this.scratchOpts), opts);
    o.texture = texture;
    o.x = (x1 + x2) / 2;
    o.y = (y1 + y2) / 2;
    o.rotation = Math.atan2(dy, dx) + Math.PI / 2;
    o.scaleFrom = stretch;
    o.scaleTo = stretch;
    o.aspect = opts.aspect ?? 1 / stretch;
    o.life = opts.life ?? 0.18;
    o.alphaFrom = opts.alphaFrom ?? 1;
    o.alphaTo = 0;
    o.additive = opts.additive ?? true;
    this.spawn(o);
  }

  /**
   * Gezackter, verzweigter Blitz aus 3–6 Segmenten. Jedes Segment behält die
   * volle Texturbreite (kein aspect-Stauch) und wird nur in Y gestreckt.
   */
  bolt(x1: number, y1: number, x2: number, y2: number, opts: Partial<FxOptions> = {}): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ang = Math.atan2(dy, dx);
    const nx = -dy / len;
    const ny = dx / len;
    const segments = Math.max(3, Math.min(6, Math.ceil(len / 26)));
    const seed = Math.abs(Math.floor(x1 * 13 + y1 * 7 + x2 * 3 + y2 * 11));
    const life = opts.life ?? 0.3;
    const tint = opts.tint;
    // m10-fx-alloc-trim (K2): eigenes Scratch je Bolt (spawnAnim nutzt
    // scratchOpts intern und kopiert daraus) — kein Segment-Spread mehr.
    const bo = copyOptsInto(resetOpts(this.boltOpts), opts);
    const jitter = (i: number): number => (Math.sin(seed * 0.7 + i * 2.3) * 4.2 + Math.sin(seed + i * 5.1) * 1.8);
    for (let i = 0; i < segments; i++) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      const o0 = i === 0 ? 0 : jitter(i);
      const o1 = i === segments - 1 ? 0 : jitter(i + 1);
      const ax = x1 + dx * t0 + nx * o0;
      const ay = y1 + dy * t0 + ny * o0;
      const bx = x1 + dx * t1 + nx * o1;
      const by = y1 + dy * t1 + ny * o1;
      const segLen = Math.hypot(bx - ax, by - ay) || 1;
      bo.rotation = Math.atan2(by - ay, bx - ax) + Math.PI / 2;
      bo.scaleFrom = segLen / 16;
      bo.scaleTo = segLen / 16;
      bo.life = life;
      bo.alphaFrom = opts.alphaFrom ?? 1;
      bo.alphaTo = opts.alphaTo ?? 0;
      bo.tint = tint;
      this.spawnAnim("fx_bolt", (ax + bx) / 2, (ay + by) / 2, bo);
    }
    // Zwei Seitenäste (verzweigt), nicht nur eine gerade Säule.
    for (let b = 0; b < 2; b++) {
      const t = 0.35 + b * 0.22;
      const ox = x1 + dx * t + nx * jitter(b + 2);
      const oy = y1 + dy * t + ny * jitter(b + 2);
      const side = (b === 0 ? 1 : -1) * (0.55 + (seed % 3) * 0.12);
      const bx = ox + Math.cos(ang + side) * 20;
      const by = oy + Math.sin(ang + side) * 20;
      bo.rotation = Math.atan2(by - oy, bx - ox) + Math.PI / 2;
      bo.scaleFrom = 0.9; bo.scaleTo = 0.9;
      bo.life = life * 0.75; bo.alphaFrom = 0.85; bo.alphaTo = 0; bo.tint = tint;
      this.spawnAnim("fx_bolt", (ox + bx) / 2, (oy + by) / 2, bo);
    }
  }

  /** Boden-Decal (unter Gegnern, Normal-Blend). */
  decal(texture: string, x: number, y: number, opts: Partial<FxOptions> = {}): FxRuntime | null {
    // m10-fx-alloc-trim (K2): Scratch statt Objekt-Spread je Aufruf.
    const o = copyOptsInto(resetOpts(this.scratchOpts), opts);
    o.texture = texture; o.x = x; o.y = y;
    o.depth = DEPTH.decal;
    o.additive = false;
    o.alphaFrom = opts.alphaFrom ?? 0.9;
    o.alphaTo = opts.alphaTo ?? 0;
    o.life = opts.life ?? 1.2;
    return this.spawn(o);
  }

  update(dt: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const fx = this.active[i];
      if (!fx.active) continue;
      fx.life -= dt;
      if (fx.life <= 0) {
        fx.active = false;
        fx.sprite.setVisible(false).setActive(false);
        fx.sprite.clearTint();
        // M10: Glow-Slot freigeben, damit neue additive Sprites den Deckel nutzen.
        if (fx.glow) {
          glowBudgetFor(this.scene).release();
          fx.glow = false;
        }
        this.active.splice(i, 1);
        this.free.push(fx);
        continue;
      }
      const t = 1 - fx.life / fx.maxLife;
      fx.x += fx.vx * dt;
      fx.y += fx.vy * dt;
      fx.rotation += fx.spin * dt;
      const scale = fx.scaleFrom + (fx.scaleTo - fx.scaleFrom) * t;
      const frame = fx.frames[Math.min(fx.frames.length - 1, Math.floor(t * fx.frames.length))];
      if (frame && currentFrame(fx.sprite) !== frame) applyTexture(fx.sprite, frame);
      // m10-fx-alloc-trim (K2): Setter nur bei geaendertem Wert (bitgleich —
      // derselbe Wert wuerde denselben Sprite-Zustand erzeugen).
      const px = Math.round(fx.x);
      const py = Math.round(fx.y);
      if (px !== fx.cx || py !== fx.cy) {
        fx.cx = px; fx.cy = py;
        fx.sprite.setPosition(px, py);
      }
      // Mixel-Fix: Draw-Scale = Spielpixel-Größe / Bake-Stufe (<= 1).
      const sx = (scale * fx.aspect) / fx.mixelLevel;
      const sy = scale / fx.mixelLevel;
      if (sx !== fx.csx || sy !== fx.csy) {
        fx.csx = sx; fx.csy = sy;
        fx.sprite.setScale(sx, sy);
      }
      const alpha = Math.max(0, fx.alphaFrom + (fx.alphaTo - fx.alphaFrom) * t);
      // M10-A4: ausgebrannte ADD-Glows (alpha <= 4 %) kosten volle Fuellrate,
      // sind aber nicht mehr sichtbar -> frueh freigeben statt ausschleichen.
      // Achtung bei kuenftigen Fade-in-Glows (alphaFrom klein): der Boden
      // cuellt sie sofort — Fade-in dann ueber alphaTo/-From >= Floor bauen.
      if (fx.glow && alpha <= ADD_GLOW_ALPHA_FLOOR) {
        fx.active = false;
        fx.sprite.setVisible(false).setActive(false);
        fx.sprite.clearTint();
        glowBudgetFor(this.scene).release();
        fx.glow = false;
        this.active.splice(i, 1);
        this.free.push(fx);
        continue;
      }
      if (alpha !== fx.ca) {
        fx.ca = alpha;
        fx.sprite.setAlpha(alpha);
      }
      if (fx.rotation !== fx.cr) {
        fx.cr = fx.rotation;
        fx.sprite.setRotation(fx.rotation);
      }
    }
  }

  /** Effekt-Runtimes vor dem ersten Spawn anlegen (Peak-Allokation vermeiden). */
  prewarm(n: number): void {
    while (this.free.length < n) {
      const fx = this.createRuntime();
      fx.active = false;
      fx.sprite.setVisible(false).setActive(false);
      this.free.push(fx);
    }
  }

  private createRuntime(): FxRuntime {
    const sprite = makeImage(this.scene, 0, 0, "fx_spark").setDepth(DEPTH.fxLow);
    return {
      sprite, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1,
      scaleFrom: 1, scaleTo: 1, aspect: 1, alphaFrom: 1, alphaTo: 0, rotation: 0, spin: 0,
      frames: ["fx_spark"], frameRate: 18, active: false, additive: true, alphaScaleExempt: false, glow: false,
      depthBase: DEPTH.fxLow,
      mixelLevel: 1,
      cx: 0, cy: 0, csx: 1, csy: 1, ca: 1, cr: 0,
    };
  }

  /**
   * m10-fx-alloc-trim (K2): wiederverwendete Options-Objekte der Spawn-Helfer
   * (burst/beam/decal/spawnAnim/spawnEvolution bzw. bolt). spawn() liest sie
   * synchron, keine Retention — siehe resetOpts/copyOptsInto.
   */
  private readonly scratchOpts: FxOptions = {} as FxOptions;
  private readonly boltOpts: FxOptions = {} as FxOptions;

  clear(): void {
    for (const fx of this.active) {
      fx.active = false;
      fx.sprite.setVisible(false).setActive(false);
      if (fx.glow) {
        glowBudgetFor(this.scene).release();
        fx.glow = false;
      }
      this.free.push(fx);
    }
    this.active.length = 0;
    this.seq = 0x9e3779b9;
    this.signatureLast.clear();
  }

  get count(): number {
    return this.active.length;
  }

  /** M10-A4: aktueller Glow-Deckel/Beleg (Messung + Abnahme, geteilt je Szene). */
  get glowCap(): number {
    return glowBudgetFor(this.scene).cap;
  }

  get glowUsed(): number {
    return glowBudgetFor(this.scene).current;
  }

  /**
   * M10-A4: Gegnerlast an den Pool melden und die Glow-Slots an den LOD-Cap
   * koppeln (lod.ts wird nur gelesen). Run.applyLod -> CombatSystem.setLod ->
   * setMaxActive treibt denselben Deckel bereits bei jedem LOD-Wechsel; diese
   * Methode macht die Kopplung explizit: ab 250 Gegnern schaltet
   * ambientBudgetFor die Ambient-Glows ganz ab (glow 0) — dann greift fuer
   * FX-Glows der minimale Deckel, sonst glowCapFor der lodFor-Stufe.
   * Drosselt monoton (hebt nie wieder an) — aktuell ohne produktiven Aufrufer;
   * falls verdrahtet, muss der Aufrufer die Last jeden Frame melden, sonst
   * bleibt der Minimal-Deckel nach einer schweren Welle haengen.
   */
  setEnemyLoad(enemies: number): void {
    const level = lodFor(enemies).level;
    const ambient = ambientBudgetFor(enemies);
    const cap = ambient.glow === 0 ? glowCapFor("minimal") : glowCapFor(level);
    const budget = glowBudgetFor(this.scene);
    if (cap < budget.cap) budget.setCap(cap);
  }

  /** Aktive Frame-Key-Liste (Debug/Abnahme). */
  get keys(): string[] {
    return [...new Set(this.active.map((f) => f.frames[0]))];
  }
}

/** Eigener Partikel-Pool: Funken/Splitter/Staub, deutlich über dem Effekt-Cap. */
export class ParticleSystem {
  active: FxRuntime[] = [];
  private readonly free: FxRuntime[] = [];
  private readonly scene: Phaser.Scene;
  /** M10-device-janky-node: am Geräteknoten auf DEVICE_MAX_PARTICLES (240)
   *  geklemmt — Proportion medium/high angewandt auf 360 ≈ 229.
   *  m10-fx-medium-cap K2: das Tier-Budget (maxParticles) klemmt zusätzlich
   *  am Spawn-Gate (effectiveParticleCap) — medium = 160. */
  private maxActive = DEVICE_NODE ? Math.min(360, DEVICE_MAX_PARTICLES) : 360;
  /** M6-Endgame-Dämpfung: Alpha-Faktor für neue Partikel (1 = unverändert). */
  alphaScale = 1;
  /** M10-Attribution: kompletter Partikel-Pool abschaltbar (nur Messung). */
  enabled = true;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  setAlphaScale(scale: number): void {
    const next = Math.max(0.2, Math.min(1, scale));
    if (next === this.alphaScale) return;
    const ratio = next / this.alphaScale;
    this.alphaScale = next;
    const budget = glowBudgetFor(this.scene);
    for (const p of this.active) {
      // M10 m10-boss-death-shards (Folgekarte aus m10-boss-fx-contrast, analog
      // #5220 im FxSystem-Pfad): Boss-Partikel sind vom Alpha-LOD-Pfad
      // komplett ausgenommen — weder Daempfung noch Re-Promotion (sie
      // rendern dauerhaft NORMAL, s. spawn()).
      if (isBossFxKey(p.frames[0])) continue;
      p.alphaFrom = Math.max(0, Math.min(1, p.alphaFrom * ratio));
      const a = Math.max(0, Math.min(1, p.sprite.alpha * ratio));
      // m10-fx-alloc-trim (K2, Reviewer-Sollte 1): ca-Invariante halten.
      p.ca = a;
      p.sprite.setAlpha(a);
      const blendAdd = p.additive && next >= 0.7;
      // M10 (Review K2/K1): Re-Promotion wie im FxSystem nur mit Glow-Slot.
      if (blendAdd && !p.glow && glowEnabledFor(QUALITY)) p.glow = budget.request();
      // M10: faellt ein Glow unter den ADD-Schwellwert, gibt er seinen Slot frei.
      if (!blendAdd && p.glow) {
        budget.release();
        p.glow = false;
      }
      p.sprite.setBlendMode(p.glow ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
      // M10-tablet-fx-hotspot: Glow-Zustand aendert auch das Band (ADD-Band vs. Basis).
      p.sprite.setDepth(glowDepthFor(p.depthBase, p.glow));
    }
  }

  setMaxActive(max: number): void {
    // M10-device-janky-node: Geräteknoten — LOD-Cap an DEVICE_MAX_PARTICLES
    // klemmen (Desktop: DEVICE_NODE = false -> bitgleich max).
    const capped = DEVICE_NODE ? Math.min(max, DEVICE_MAX_PARTICLES) : max;
    this.maxActive = Math.max(40, Math.floor(capped));
    // M10: LOD-Stufe aus dem Partikel-Cap ableiten (lod.ts wird nur gelesen):
    // 280 = full, 140 = reduced, 100 = minimal.
    const level: FxLodLevel = this.maxActive <= 100 ? "minimal" : this.maxActive <= 140 ? "reduced" : "full";
    glowBudgetFor(this.scene).setCap(glowCapFor(level));
  }

  spawn(opts: FxOptions): FxRuntime | null {
    if (!this.enabled) return null;
    // m10-fx-medium-cap (K2): Tier-Budget zusätzlich am Gate — high bleibt
    // bitgleich (min(lodCap, 360) = lodCap), medium klemmt auf 160.
    if (this.active.length >= effectiveParticleCap(QUALITY, this.maxActive)) return null;
    const p = this.free.pop() ?? this.createRuntime();
    p.x = opts.x;
    p.y = opts.y;
    p.vx = opts.vx ?? 0;
    p.vy = opts.vy ?? 0;
    p.life = opts.life ?? 0.3;
    p.maxLife = p.life;
    p.scaleFrom = opts.scaleFrom ?? 1;
    p.scaleTo = opts.scaleTo ?? 0.2;
    p.aspect = opts.aspect ?? 1;
    // M10 m10-boss-death-shards (Folgekarte aus m10-boss-fx-contrast): Boss-
    // Partikel (isBossFxKey, aktuell nur fx_boss_core — eine Wahrheit via
    // gen-fx.ts, SYNC-Hinweis im Patch) sind analog #5220 im FxSystem-Pfad vom
    // gesamten LOD-Pfad ausgenommen: keine fxAlpha-/dpr-Daempfung, Mindest-
    // Alpha-Boden 0,7, kein Glow-Slot, bewusst NORMAL — unter ADD waere die
    // dunkle Tintenkontur aus #5219 unsichtbar. Der Lifetime-Fade (alphaTo)
    // bleibt wie bei allen Partikeln unveraendert.
    const bossFx = isBossFxKey(opts.texture) || (opts.frames !== undefined && isBossFxKey(opts.frames[0]));
    const additive = opts.additive !== false && !bossFx;
    const scaleFactor = bossFx ? 1 : this.alphaScale;
    const extra = additive ? scaleFactor : 1;
    // M10: dpr-Skalierung — bei dpr > 2 kostet jedes additive Sprite die volle
    // Device-Flaeche (2,5 Mio px bei 780x360@3), Alpha daher daempfend (Stufe 2, m10-vfx-restore-st2-r2: 0,7 statt 0,6).
    const dprAlpha = additive ? fxAlphaForDpr(currentDpr()) : 1;
    let alphaFrom = (opts.alphaFrom ?? 0.95) * scaleFactor * extra * dprAlpha;
    if (bossFx) alphaFrom = Math.max(alphaFrom, BOSS_FX_ALPHA_FLOOR);
    p.alphaFrom = alphaFrom;
    p.alphaTo = opts.alphaTo ?? 0;
    p.rotation = opts.rotation ?? 0;
    p.spin = opts.spin ?? 0;
    p.frames = opts.frames ?? cachedFrames(opts.texture, 1);
    p.frameRate = opts.frameRate ?? 18;
    p.active = true;
    const s = p.sprite;
    applyTexture(s, p.frames[0]);
    // m10-fx-alloc-trim (K2): Draw-Caches initial mitsetzen.
    p.cx = Math.round(p.x);
    p.cy = Math.round(p.y);
    s.setPosition(p.cx, p.cy);
    // M10-android-scale-floor-r2 (K3): Deckel aus der Qualitaetsstufe
    // (identisch zum FxSystem-Spawn oben).
    if (additive) {
      const clamped = clampGlowScreenArea(
        s.width || 0, s.height || 0,
        p.scaleFrom, p.scaleTo, p.aspect,
        glowAreaCapForQuality(QUALITY),
      );
      if (clamped.capped) {
        p.scaleFrom = clamped.scaleFrom;
        p.scaleTo = clamped.scaleTo;
      }
    }
    // Mixel-Fix: Bake-Stufe waehlen, dann mit Scale/Stufe (<= 1) zeichnen.
    // Deckel oben: Level-1-Dims * Spielpixel-Scale = Deckel-Obergrenze; die
    // echte Device-Flaeche texW*Scale^2/L bleibt um Faktor L darunter.
    p.mixelLevel = mixelLevelFor(p.frames[0], Math.max(Math.abs(p.scaleFrom), Math.abs(p.scaleTo)));
    if (p.mixelLevel > 1) {
      p.frames = mixelFramesFor(p.frames, p.mixelLevel);
      applyTexture(s, p.frames[0]);
    }
    p.csx = (p.scaleFrom * p.aspect) / p.mixelLevel;
    p.csy = p.scaleFrom / p.mixelLevel;
    s.setScale(p.csx, p.csy);
    p.ca = p.alphaFrom;
    s.setAlpha(p.ca);
    p.cr = p.rotation;
    s.setRotation(p.cr);
    p.depthBase = opts.depth ?? DEPTH.fxLow;
    p.additive = additive;
    // M10: Deckel — geteilt mit FxSystem, nur echte ADD-Sprites belegen Slots.
    // Boss-Partikel sind ab oben non-additiv und belegen deshalb nie einen Slot.
    const blendAdd = p.additive && this.alphaScale >= 0.7 && !bossFx;
    const budget = glowBudgetFor(this.scene);
    // K3: Deckel wie im FxSystem-Spawn (Glow an/aus aus der Qualitaetsstufe).
    p.glow = blendAdd && glowEnabledFor(QUALITY) ? budget.request() : false;
    s.setBlendMode(p.glow ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
    // M10-tablet-fx-hotspot: echte ADD-Glows rendern im zusammenhaengenden Band.
    s.setDepth(glowDepthFor(p.depthBase, p.glow));
    if (opts.tint !== undefined) s.setTint(opts.tint);
    else s.clearTint();
    s.setVisible(true).setActive(true);
    this.active.push(p);
    return p;
  }

  /** Radialer Burst mit optionaler Frame-Animation. */
  burst(texture: string, x: number, y: number, count: number, opts: Partial<FxOptions> = {}): void {
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2 + (opts.rotation ?? 0);
      const speed = (opts.vx ?? 33) + this.rand() * 42;
      // m10-fx-alloc-trim (K2): Scratch statt Objekt-Spread je Partikel.
      const o = copyOptsInto(resetOpts(this.scratchOpts), opts);
      o.texture = texture; o.x = x; o.y = y;
      o.vx = Math.cos(a) * speed;
      o.vy = Math.sin(a) * speed;
      o.life = (opts.life ?? 0.32) * (0.75 + this.rand() * 0.5);
      this.spawn(o);
    }
  }

  /** Zerfalls-Splitter in eine Richtung (Todes-Effekt). */
  shards(texture: string, x: number, y: number, count: number, opts: Partial<FxOptions> = {}): void {
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2 + this.rand() * 0.5;
      const speed = 20 + this.rand() * 55;
      // m10-fx-alloc-trim (K2): Scratch statt Objekt-Spread je Splitter.
      const o = copyOptsInto(resetOpts(this.scratchOpts), opts);
      o.texture = texture; o.x = x; o.y = y;
      o.vx = Math.cos(a) * speed;
      o.vy = Math.sin(a) * speed;
      o.life = (opts.life ?? 0.4) * (0.7 + this.rand() * 0.6);
      o.scaleFrom = opts.scaleFrom ?? 1;
      o.scaleTo = 0.15;
      o.alphaFrom = opts.alphaFrom ?? 1;
      o.alphaTo = 0;
      this.spawn(o);
    }
  }

  private seq = 0x1234567;
  private rand(): number {
    this.seq = (this.seq * 1103515245 + 12345) >>> 0;
    return this.seq / 0x100000000;
  }

  update(dt: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const p = this.active[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.sprite.setVisible(false).setActive(false);
        p.sprite.clearTint();
        // M10: Glow-Slot freigeben, damit neue additive Sprites den Deckel nutzen.
        if (p.glow) {
          glowBudgetFor(this.scene).release();
          p.glow = false;
        }
        this.active.splice(i, 1);
        this.free.push(p);
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.max(0, 1 - dt * 2.2);
      p.vy *= Math.max(0, 1 - dt * 2.2);
      p.rotation += p.spin * dt;
      const scale = p.scaleFrom + (p.scaleTo - p.scaleFrom) * t;
      const frame = p.frames[Math.min(p.frames.length - 1, Math.floor(t * p.frames.length))];
      if (frame && currentFrame(p.sprite) !== frame) applyTexture(p.sprite, frame);
      // m10-fx-alloc-trim (K2): Setter nur bei geaendertem Wert (bitgleich).
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      if (px !== p.cx || py !== p.cy) {
        p.cx = px; p.cy = py;
        p.sprite.setPosition(px, py);
      }
      // Mixel-Fix: Draw-Scale = Spielpixel-Größe / Bake-Stufe (<= 1).
      const sx = (scale * p.aspect) / p.mixelLevel;
      const sy = scale / p.mixelLevel;
      if (sx !== p.csx || sy !== p.csy) {
        p.csx = sx; p.csy = sy;
        p.sprite.setScale(sx, sy);
      }
      const alpha = Math.max(0, p.alphaFrom + (p.alphaTo - p.alphaFrom) * t);
      // M10-A4: ausgebrannte ADD-Glows frueh freigeben (Fuellrate ohne Sichtbarkeit).
      if (p.glow && alpha <= ADD_GLOW_ALPHA_FLOOR) {
        p.active = false;
        p.sprite.setVisible(false).setActive(false);
        p.sprite.clearTint();
        glowBudgetFor(this.scene).release();
        p.glow = false;
        this.active.splice(i, 1);
        this.free.push(p);
        continue;
      }
      if (alpha !== p.ca) {
        p.ca = alpha;
        p.sprite.setAlpha(alpha);
      }
      if (p.rotation !== p.cr) {
        p.cr = p.rotation;
        p.sprite.setRotation(p.rotation);
      }
    }
  }

  prewarm(n: number): void {
    while (this.free.length < n) {
      const p = this.createRuntime();
      p.active = false;
      p.sprite.setVisible(false).setActive(false);
      this.free.push(p);
    }
  }

  private createRuntime(): FxRuntime {
    const sprite = makeImage(this.scene, 0, 0, "fx_spark").setDepth(DEPTH.fxLow);
    return {
      sprite, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1,
      scaleFrom: 1, scaleTo: 1, aspect: 1, alphaFrom: 1, alphaTo: 0, rotation: 0, spin: 0,
      frames: ["fx_spark"], frameRate: 18, active: false, additive: true, alphaScaleExempt: false, glow: false,
      depthBase: DEPTH.fxLow,
      mixelLevel: 1,
      cx: 0, cy: 0, csx: 1, csy: 1, ca: 1, cr: 0,
    };
  }

  /** m10-fx-alloc-trim (K2): Scratch der Spawn-Helfer burst/shards. */
  private readonly scratchOpts: FxOptions = {} as FxOptions;

  clear(): void {
    for (const p of this.active) {
      p.active = false;
      p.sprite.setVisible(false).setActive(false);
      if (p.glow) {
        glowBudgetFor(this.scene).release();
        p.glow = false;
      }
      this.free.push(p);
    }
    this.active.length = 0;
  }

  get count(): number {
    return this.active.length;
  }

  /** M10-A4: aktueller Glow-Deckel/Beleg (Messung + Abnahme, geteilt je Szene). */
  get glowCap(): number {
    return glowBudgetFor(this.scene).cap;
  }

  get glowUsed(): number {
    return glowBudgetFor(this.scene).current;
  }

  /** M10-A4: Gegnerlast melden — Deckel wie FxSystem.setEnemyLoad (lod.ts nur gelesen,
   *  monoton, aktuell ohne produktiven Aufrufer). */
  setEnemyLoad(enemies: number): void {
    const level = lodFor(enemies).level;
    const ambient = ambientBudgetFor(enemies);
    const cap = ambient.glow === 0 ? glowCapFor("minimal") : glowCapFor(level);
    const budget = glowBudgetFor(this.scene);
    if (cap < budget.cap) budget.setCap(cap);
  }
}
