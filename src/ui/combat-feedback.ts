import { CombatCanvasLayer, type CombatCanvasFrame } from "./combat-canvas";

/**
 * K447 (MENUES): lesbare Kampf-Rueckmeldung ohne neue Schriften.
 * - Treffer auf Mira: kurzer dunkelroter Rand (max. 25 % Deckung, 0,25 s,
 *   hoechstens 3 je Sekunde, kein Weissblitz), unter 30 % Leben bleibt er
 *   schwach. Lebensleiste zuckt/pulst in hud3d.ts.
 * - Gefahr ausserhalb: kleiner Zeiger am Bildrand nur fuer Bosse und
 *   Schuetzen (archetype "ranged"), sonst nichts.
 * - Stufenaufstieg: nur Schriftzug "STUFE AUF" 0,6 s, KEIN Ring/Glow um Mira
 *   (Vorgabe: kein gezeichneter Kreis um die Spielfigur, nirgends).
 * Alles haengt an den vorhandenen Schaltern (Schadenszahlen, Bildwackeln).
 */

export const HIT_FLASH_S = 0.25;
/** Maximale Deckung des dunkelroten Randes (CSS-Gradient-Alpha). */
export const HIT_FLASH_MAX_ALPHA = 0.25;
export const HIT_FLASH_MAX_PER_S = 3;
export const LOW_HP_RATIO = 0.25;
export const LOW_HP_VIGNETTE_MIN = 0.28;
export const LEVELUP_GLOW_S = 0.6;
export const LEVELUP_GLOW_MAX_ALPHA = 0.24;
export const COLLECT_CUE_S = 0.45;
export const THREAT_MARGIN_PX = 22;
export const THREAT_POINTER_PX = 15;
/** Sperrflaechen (HUD-Tafeln, Pausenknopf, Zeit) mit 12 px Sicherheitsrand. */
export const THREAT_EXCLUSION_PAD_PX = 12;

/** Rollierendes 1-s-Fenster: hoechstens 3 Blitze/Randpulse je Sekunde. */
export class HitFlashLimiter {
  private times: number[] = [];
  allow(timeS: number): boolean {
    const t = Number.isFinite(timeS) ? timeS : 0;
    while (this.times.length > 0 && t - this.times[0] >= 1) this.times.shift();
    if (this.times.length >= HIT_FLASH_MAX_PER_S) return false;
    this.times.push(t);
    return true;
  }
  reset(): void { this.times = []; }
}

/** Rand-Deckung nach einem Treffer: linear 1 -> 0 in 0,25 s. */
export function hitFlashOpacity(ageS: number): number {
  if (!(ageS >= 0) || ageS >= HIT_FLASH_S) return 0;
  return 1 - ageS / HIT_FLASH_S;
}

/** Leben unter 30 %: Rand bleibt schwach (ruhiger Puls, 0,28..0,40). */
export function lowHpVignette(timeS: number, hpRatio: number): number {
  if (!(hpRatio > 0) || hpRatio >= LOW_HP_RATIO) return 0;
  const wave = 0.5 + 0.5 * Math.sin((timeS / 1.8) * Math.PI * 2);
  return LOW_HP_VIGNETTE_MIN + 0.12 * wave;
}

/** K518: Stufenaufstieg zeigt nur "STUFE AUF" (0,6 s), keinen Kreis/Glow. */
export function levelUpGlow(_ageS: number): { alpha: number; scale: number } {
  return { alpha: 0, scale: 1 };
}

export interface EdgePointer { x: number; y: number; angleDeg: number }
export interface UiRect { left: number; top: number; right: number; bottom: number }

function inflateRect(r: UiRect, pad: number): UiRect {
  return { left: r.left - pad, top: r.top - pad, right: r.right + pad, bottom: r.bottom + pad };
}
function strictlyInside(r: UiRect, x: number, y: number): boolean {
  return x > r.left + 1e-6 && x < r.right - 1e-6 && y > r.top + 1e-6 && y < r.bottom - 1e-6;
}
/** Naechster gueltiger Punkt am Rand einer Sperrflaeche (gleitet an ihrer Kante). */
function slideToRectEdge(
  px: number, py: number, r: UiRect, all: readonly UiRect[], padX: number, padY: number,
  vw: number, vh: number,
): { x: number; y: number } | null {
  const clampX = (v: number) => Math.max(padX, Math.min(vw - padX, v));
  const clampY = (v: number) => Math.max(padY, Math.min(vh - padY, v));
  const cand: Array<{ x: number; y: number }> = [
    { x: clampX(r.left), y: clampY(py) },
    { x: clampX(r.right), y: clampY(py) },
    { x: clampX(px), y: clampY(r.top) },
    { x: clampX(px), y: clampY(r.bottom) },
  ];
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const c of cand) {
    if (all.some((o) => strictlyInside(o, c.x, c.y))) continue;
    const d = Math.hypot(c.x - px, c.y - py);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

/** Bildschirmpunkt ausserhalb des Bildes -> kleiner Zeiger am Rand.
 *  Sperrflaechen (HUD, Pause, Zeit) werden um 12 px erweitert; liegt der
 *  ideale Randpunkt darin, gleitet der Zeiger an der Sperrkante entlang. */
export function edgePointer(
  x: number, y: number, vw: number, vh: number, margin = THREAT_MARGIN_PX,
  exclusions: readonly UiRect[] = [],
): EdgePointer | null {
  if (!(vw > 0) || !(vh > 0)) return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x >= 0 && x <= vw && y >= 0 && y <= vh) return null;
  const cx = vw / 2, cy = vh / 2;
  const dx = x - cx, dy = y - cy;
  if (Math.hypot(dx, dy) < 1e-6) return null;
  const hw = Math.max(1, vw / 2 - margin);
  const hh = Math.max(1, vh / 2 - margin);
  const ax = Math.abs(dx), ay = Math.abs(dy);
  const s = Math.min(ax > 1e-9 ? hw / ax : Infinity, ay > 1e-9 ? hh / ay : Infinity);
  let px = cx + dx * s;
  let py = cy + dy * s;
  const padX = Math.max(8, THREAT_POINTER_PX / 2 + 0.5);
  const padY = padX;
  if (exclusions.length > 0) {
    const inflated = exclusions
      .filter((r) => r.right > r.left && r.bottom > r.top)
      .map((r) => inflateRect(r, THREAT_EXCLUSION_PAD_PX));
    // Mehrfach verschachtelte/ueberlappende Tafeln: bis zu 4 Randspruenge.
    for (let iter = 0; iter < 4; iter++) {
      const hit = inflated.find((r) => strictlyInside(r, px, py));
      if (!hit) break;
      const next = slideToRectEdge(px, py, hit, inflated, padX, padY, vw, vh);
      if (!next) break;
      px = next.x;
      py = next.y;
    }
  }
  return {
    x: px,
    y: py,
    angleDeg: Math.atan2(dy, dx) * 180 / Math.PI,
  };
}

export type ThreatKind = "boss" | "ranged";
export interface ThreatPoint {
  x: number;
  y: number;
  onScreen: boolean;
  kind: ThreatKind;
  distSq: number;
}

/** Nur Schuetzen (archetype "ranged") und Bosse sind Rand-Gefahren. */
export function isShooterArchetype(archetype: string): boolean {
  return archetype === "ranged";
}

/** Naechste Gefahr ausserhalb: Boss vor Schuetze, sonst nichts. */
export function pickOffscreenThreat(points: readonly ThreatPoint[]): ThreatPoint | null {
  let bestBoss: ThreatPoint | null = null;
  let bestRanged: ThreatPoint | null = null;
  for (const p of points) {
    if (p.onScreen) continue;
    if (p.kind === "boss") {
      if (!bestBoss || p.distSq < bestBoss.distSq) bestBoss = p;
    } else if (!bestRanged || p.distSq < bestRanged.distSq) {
      bestRanged = p;
    }
  }
  return bestBoss ?? bestRanged;
}

export interface CombatFeedback {
  hit(timeS: number): boolean;
  levelUp(timeS: number, screen: { x: number; y: number } | null): void;
  collect(timeS: number): void;
  update(dt: number, timeS: number, opts: {
    hpRatio: number;
    playerScreen: { x: number; y: number } | null;
    threatScreen: { x: number; y: number } | null;
    enabled: boolean;
    /** K518: Popups werden auf der vorgerasterten Canvas-Ebene gezeichnet. */
    popups?: readonly { x: number; y: number; text: string; color: string; opacity: number }[];
  }): void;
  reset(): void;
  dispose(): void;
  readonly hitOpacity: number;
  readonly flashCount: number;
  readonly glowAge: number;
  readonly collectAge: number;
  readonly threatVisible: boolean;
  /** K518: true, wenn die vorgerasterte Canvas-Ebene aktiv ist (Browser). */
  readonly canvasLayer: boolean;
  /** K518: Mess-/Waechterzustand der zuletzt gezeichneten Rueckmeldung. */
  debug(): {
    canvas: boolean;
    hurt: number;
    glow: number;
    ring: number;
    tag: number;
    collect: number;
    hit: number;
    threat: boolean;
    popups: number;
  };
}

interface StubEl {
  id: string;
  className: string;
  textContent: string;
  style: Record<string, string> & { cssText?: string };
  remove?: () => void;
}

function putStyle(el: StubEl | null, prop: string, val: string): void {
  if (!el) return;
  const st = el.style as Record<string, string>;
  if (st[prop] !== val) st[prop] = val;
}

export function createCombatFeedback(sharedCanvas: HTMLCanvasElement | null = null): CombatFeedback {
  const doc = typeof document !== "undefined" ? document : null;
  // K518: Im Browser zeichnet eine vorab gerasterte Canvas-2D-Ebene alle
  // transienten Kampf-Overlays (kein DOM-Reflow/Compositor-Stall). Nur wenn
  // keine 2D-Canvas verfuegbar ist (Node-Tests mit DOM-Stub), greift der alte
  // DOM-Pfad als Rueckfall.
  let layer: CombatCanvasLayer | null = null;
  if (doc) {
    try { layer = new CombatCanvasLayer(doc, sharedCanvas); } catch { layer = null; }
  }
  const make = (id: string, cssText: string): StubEl | null => {
    if (!doc) return null;
    const el = doc.createElement("div") as unknown as StubEl;
    el.id = id;
    el.style.cssText = cssText;
    (doc.body as unknown as { appendChild(n: unknown): void }).appendChild(el);
    return el;
  };
  function createLegacyDom(): {
    hurtEl: StubEl | null; lvlTagEl: StubEl | null; threatEl: StubEl | null;
  } {
    const hurtEl = make("lf-hurt", "");
    const lvlTagEl = make("lf-levelup-tag",
      "position:fixed;z-index:14;pointer-events:none;display:none;white-space:nowrap;font-family:var(--lf-font-display,Georgia,serif);" +
      "font-weight:700;font-size:20px;letter-spacing:.14em;text-transform:uppercase;color:#ffe0a0;" +
      "text-shadow:0 2px 4px #000,0 0 10px rgba(0,0,0,.9);");
    if (lvlTagEl) lvlTagEl.textContent = "STUFE AUF";
    const threatEl = make("lf-threat-pointer",
      "position:fixed;z-index:33;pointer-events:none;width:15px;height:15px;display:none;" +
      "background:rgba(255,128,96,.92);clip-path:polygon(100% 50%,0 0,28% 50%,0 100%);" +
      "filter:drop-shadow(0 0 3px rgba(0,0,0,.85));");
    return { hurtEl, lvlTagEl, threatEl };
  }
  let hurtEl: StubEl | null = null;
  let lvlTagEl: StubEl | null = null;
  let threatEl: StubEl | null = null;
  if (!layer) {
    const dom = createLegacyDom();
    hurtEl = dom.hurtEl;
    lvlTagEl = dom.lvlTagEl;
    threatEl = dom.threatEl;
  }
  // K534: Sperrflaechen des Randzeigers nicht je Frame per
  // getBoundingClientRect messen. Ein erzwungenes Layout direkt nach dem
  // Oeffnen des Level-up-Panels kostete 125-230 ms (Frame-Probe flow).
  // Geometrie nur neu lesen, wenn sich Auswahl oder Fenstergroesse aendern.
  let exclRects: UiRect[] = [];
  let exclKey = "";
  let exclVW = 0;
  let exclVH = 0;
  function exclusionsFor(vw: number, vh: number): UiRect[] {
    if (!doc || typeof (doc as unknown as { querySelectorAll?: unknown }).querySelectorAll !== "function") return exclRects;
    const nodes = (doc as unknown as {
      querySelectorAll: (sel: string) => ArrayLike<{ className?: string; getBoundingClientRect: () => UiRect }>;
    }).querySelectorAll(".lf-hud-left,.lf-hud-right,.lf-hud-boss.is-on,.lf-pause-btn");
    let key = String(nodes.length);
    for (let i = 0; i < nodes.length; i++) key += `|${nodes[i].className ?? ""}`;
    if (key === exclKey && vw === exclVW && vh === exclVH) return exclRects;
    const rects: UiRect[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const r = nodes[i].getBoundingClientRect();
      if (r.right > r.left && r.bottom > r.top) rects.push(r);
    }
    exclRects = rects;
    exclKey = key;
    exclVW = vw;
    exclVH = vh;
    return rects;
  }
  const limiter = new HitFlashLimiter();
  let flashAge = 999;
  let hitOpacity = 0;
  let flashCount = 0;
  let glowAge = 999;
  let glowPos: { x: number; y: number } | null = null;
  let collectAge = 999;
  let collectPos: { x: number; y: number } | null = null;
  let threatVisible = false;
  const debugState = {
    canvas: !!layer, hurt: 0, glow: 0, ring: 0, tag: 0, collect: 0, hit: 0,
    threat: false, popups: 0,
  };

  function hideAll(): void {
    if (layer) layer.clear();
    putStyle(hurtEl, "opacity", "0");
    putStyle(lvlTagEl, "display", "none");
    putStyle(threatEl, "display", "none");
    threatVisible = false;
    debugState.hurt = 0;
    debugState.glow = 0;
    debugState.ring = 0;
    debugState.tag = 0;
    debugState.collect = 0;
    debugState.hit = 0;
    debugState.threat = false;
    debugState.popups = 0;
  }

  return {
    hit(timeS: number): boolean {
      if (!limiter.allow(timeS)) return false;
      flashAge = 0;
      hitOpacity = 1;
      flashCount++;
      return true;
    },
    levelUp(timeS: number, screen: { x: number; y: number } | null): void {
      void timeS;
      glowAge = 0;
      glowPos = screen ? { x: screen.x, y: screen.y } : null;
    },
    collect(timeS: number): void {
      void timeS;
      collectAge = 0;
    },
    update(dt: number, timeS: number, opts): void {
      const d = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
      if (!opts.enabled) {
        hideAll();
        hitOpacity = 0;
        flashAge = 999;
        glowAge = 999;
        collectAge = 999;
        return;
      }
      flashAge += d;
      hitOpacity = hitFlashOpacity(flashAge);
      const low = lowHpVignette(timeS, opts.hpRatio);
      const hurtAlpha = Math.max(hitOpacity, low);

      // K518: Stufenaufstieg zeigt nur den Schriftzug "STUFE AUF" 0,6 s.
      // KEIN Kreis, kein Glow, kein Treffer-/Sammel-Ring um Mira (Vorgabe).
      glowAge += d;
      if (opts.playerScreen) glowPos = { x: opts.playerScreen.x, y: opts.playerScreen.y };
      const tagOn = glowAge < LEVELUP_GLOW_S && !!glowPos;
      const lt = tagOn ? glowAge / LEVELUP_GLOW_S : 0;
      const la = tagOn ? Math.sin(Math.PI * lt) : 0;
      const tagAlpha = Math.min(1, la * 1.6);
      collectAge += d;
      if (opts.playerScreen) collectPos = { x: opts.playerScreen.x, y: opts.playerScreen.y };

      // Rand-Zeiger nur fuer die naechste Gefahr ausserhalb des Bildes;
      // HUD-Tafeln, Pausenknopf und Zeit sind Sperrflaechen (12 px Rand).
      const vw = typeof window !== "undefined" && window.innerWidth > 0 ? window.innerWidth : 1280;
      const vh = typeof window !== "undefined" && window.innerHeight > 0 ? window.innerHeight : 720;
      const exclusions = opts.threatScreen ? exclusionsFor(vw, vh) : [];
      const ptr = opts.threatScreen
        ? edgePointer(opts.threatScreen.x, opts.threatScreen.y, vw, vh, THREAT_MARGIN_PX, exclusions)
        : null;
      threatVisible = !!ptr;

      const popups = opts.popups ?? [];
      if (layer) {
        const frame: CombatCanvasFrame = {
          hurtAlpha,
          levelTag: tagOn && glowPos ? { x: glowPos.x, y: glowPos.y - 62 - 10 * lt, alpha: tagAlpha, scale: 1 } : null,
          threat: ptr ? { x: ptr.x, y: ptr.y, angleDeg: ptr.angleDeg } : null,
          popups,
        };
        layer.render(frame);
      } else {
        putStyle(hurtEl, "opacity", hurtAlpha.toFixed(3));
        if (tagOn && glowPos) {
          putStyle(lvlTagEl, "display", "block");
          putStyle(lvlTagEl, "left", `${Math.round(glowPos.x)}px`);
          putStyle(lvlTagEl, "top", `${Math.round(glowPos.y - 62 - 10 * lt)}px`);
          putStyle(lvlTagEl, "opacity", tagAlpha.toFixed(3));
          putStyle(lvlTagEl, "transform", "translate(-50%,-50%)");
        } else {
          putStyle(lvlTagEl, "display", "none");
        }
        if (ptr) {
          putStyle(threatEl, "display", "block");
          putStyle(threatEl, "left", `${Math.round(ptr.x)}px`);
          putStyle(threatEl, "top", `${Math.round(ptr.y)}px`);
          putStyle(threatEl, "transform", `translate(-50%,-50%) rotate(${ptr.angleDeg.toFixed(1)}deg)`);
        } else {
          putStyle(threatEl, "display", "none");
        }
      }
      debugState.hurt = hurtAlpha;
      debugState.glow = 0;
      debugState.ring = 0;
      debugState.tag = tagOn ? tagAlpha : 0;
      debugState.collect = 0;
      debugState.hit = 0;
      debugState.threat = !!ptr;
      debugState.popups = popups.length;
    },
    reset(): void {
      limiter.reset();
      flashAge = 999;
      hitOpacity = 0;
      flashCount = 0;
      glowAge = 999;
      glowPos = null;
      collectAge = 999;
      collectPos = null;
      threatVisible = false;
      hideAll();
    },
    dispose(): void {
      hurtEl?.remove?.();
      lvlTagEl?.remove?.();
      threatEl?.remove?.();
      layer?.dispose();
    },
    get hitOpacity() { return hitOpacity; },
    get flashCount() { return flashCount; },
    get glowAge() { return glowAge; },
    get collectAge() { return collectAge; },
    get threatVisible() { return threatVisible; },
    get canvasLayer() { return !!layer; },
    debug() { return { ...debugState }; },
  };
}
