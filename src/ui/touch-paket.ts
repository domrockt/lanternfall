/**
 * K78 Touch-Paket (MENUES): sichtbarer, schwebender Joystick fuer den
 * 3D-Lauf. Der Stick entsteht dort, wo der linke Daumen aufsetzt (nicht fest
 * am Ursprung), bleibt in der sicheren Flaeche (Notch/Gestenleiste) und unter
 * der HUD-/Bosszone. Rechte Bildhaelfte und Bedienknoepfe bleiben frei
 * (Pause unten rechts, Menues). Die Achsen gehen in denselben pointerDrag-
 * Kanal wie bisher (input.ts: rechts = -x, oben = +z).
 */

export const TOUCH_TARGET_MIN = 48;
/** Ring-Radius des Sticks in CSS-Px (~11 mm auf dem 12,1-Zoll-Tablet). */
export const STICK_RADIUS_PX = 56;
export const STICK_KNOB_RADIUS_PX = 22;
export const STICK_MARGIN_PX = 8;
/** Linker Bereich fuer den linken Daumen; rechts liegen Pause/HUD. */
export const STEER_ZONE_FRACTION = 0.58;
/** Obere Schonzone fuer HUD/Bosszeile: Stick-Ring beginnt darunter. */
export const HUD_KEEP_OUT_PX = 100;

export interface SafeInsets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const ZERO_INSETS: SafeInsets = { left: 0, right: 0, top: 0, bottom: 0 };

function finiteNonNeg(v: number): number {
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/** Stick-Ursprung so klemmen, dass der ganze Ring in der sicheren Flaeche
 *  und unterhalb der HUD-/Bosszone bleibt. Rein, testbar. */
export function clampStickOrigin(
  x: number,
  y: number,
  viewW: number,
  viewH: number,
  insets: SafeInsets = ZERO_INSETS,
  radius: number = STICK_RADIUS_PX,
  margin: number = STICK_MARGIN_PX,
): { x: number; y: number } {
  const w = finiteNonNeg(viewW);
  const h = finiteNonNeg(viewH);
  const r = Math.max(1, finiteNonNeg(radius));
  const m = finiteNonNeg(margin);
  const minX = finiteNonNeg(insets.left) + m + r;
  const maxX = Math.max(minX, w - finiteNonNeg(insets.right) - m - r);
  const minY = finiteNonNeg(insets.top) + HUD_KEEP_OUT_PX + r;
  const maxY = Math.max(minY, h - finiteNonNeg(insets.bottom) - m - r);
  const cx = Number.isFinite(x) ? x : minX;
  const cy = Number.isFinite(y) ? y : minY;
  return {
    x: Math.min(maxX, Math.max(minX, cx)),
    y: Math.min(maxY, Math.max(minY, cy)),
  };
}

/** Darf an diesem Punkt eine neue Stick-Geste beginnen? Links, unter HUD/
 *  Bosszeile, innerhalb der sicheren Raender, nicht auf Bedienknoepfen. */
export function isSteerStart(
  x: number,
  y: number,
  viewW: number,
  viewH: number,
  insets: SafeInsets = ZERO_INSETS,
  radius: number = STICK_RADIUS_PX,
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const w = finiteNonNeg(viewW);
  const h = finiteNonNeg(viewH);
  if (w <= 0 || h <= 0) return false;
  const r = Math.max(1, finiteNonNeg(radius));
  if (x < finiteNonNeg(insets.left) || x > w * STEER_ZONE_FRACTION) return false;
  if (y > h - finiteNonNeg(insets.bottom)) return false;
  // Oberhalb der HUD-Schonzone (Ringoberkante waere im HUD) kein Start.
  if (y < finiteNonNeg(insets.top) + HUD_KEEP_OUT_PX + r) return false;
  return true;
}

/** Finger-Delta (CSS-Px) -> Weltachsen des Binds (rechts = -x, oben = +z),
 *  geklemmt auf ±1 bei vollem Ringausschlag. */
export function stickAxesFromDrag(
  dx: number,
  dy: number,
  radius: number = STICK_RADIUS_PX,
): { x: number; z: number } {
  const r = Math.max(1, finiteNonNeg(radius));
  const clamp1 = (v: number): number => (v < -1 ? -1 : v > 1 ? 1 : v);
  const x = clamp1(-(Number.isFinite(dx) ? dx : 0) / r);
  const z = clamp1(-(Number.isFinite(dy) ? dy : 0) / r);
  return { x: x === 0 ? 0 : x, z: z === 0 ? 0 : z };
}

/** Knauf-Auslenkung relativ zum Ringmittelpunkt, auf den Ring geklemmt. */
export function stickKnobOffset(
  dx: number,
  dy: number,
  radius: number = STICK_RADIUS_PX,
): { x: number; y: number } {
  const r = Math.max(1, finiteNonNeg(radius));
  const fx = Number.isFinite(dx) ? dx : 0;
  const fy = Number.isFinite(dy) ? dy : 0;
  const len = Math.hypot(fx, fy);
  if (len <= r || len === 0) return { x: fx, y: fy };
  const k = r / len;
  return { x: fx * k, y: fy * k };
}

/** Sichere Geraete-Raender (env(safe-area-inset-*)) als CSS-Px auslesen. */
export function readSafeInsets(doc: Document | undefined = typeof document !== "undefined" ? document : undefined): SafeInsets {
  if (!doc || !doc.body || !doc.defaultView) return { ...ZERO_INSETS };
  const probe = doc.createElement("div");
  probe.style.cssText =
    "position:fixed;left:-9999px;top:-9999px;visibility:hidden;pointer-events:none;" +
    "padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) " +
    "env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);";
  doc.body.appendChild(probe);
  try {
    const cs = doc.defaultView.getComputedStyle(probe);
    const px = (v: string): number => {
      const n = parseFloat(v);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    return {
      top: px(cs.paddingTop),
      right: px(cs.paddingRight),
      bottom: px(cs.paddingBottom),
      left: px(cs.paddingLeft),
    };
  } catch {
    return { ...ZERO_INSETS };
  } finally {
    probe.remove();
  }
}

/** Ziel des Sticks: derselbe Kanal, den input.ts pro Frame liest. */
export interface PointerDragSink {
  active: boolean;
  pointerId: number;
  x: number;
  z: number;
  startX: number;
  startY: number;
}

export interface TouchPaketOptions {
  pointerDrag: PointerDragSink;
  canSteer: () => boolean;
  resetInput?: () => void;
}

function isUiTarget(target: EventTarget | null): boolean {
  if (typeof Element === "undefined" || !(target instanceof Element)) return false;
  return Boolean(target.closest(
    "button, input, select, textarea, [role=button], #lf-flow, #lf-pause-btn, .lf-levelup, .lf-chest",
  ));
}

/**
 * Sichtbarer schwebender Stick. Faengt Touch-/Stift-Zeiger auf dem Spielfeld
 * in der Capture-Phase ab, damit input.ts sie nicht zusaetzlich als Drag
 * verarbeitet (rechte Daumenbewegung stoert den linken Stick nicht).
 */
export class TouchPaket {
  private readonly opts: TouchPaketOptions;
  private readonly root: HTMLDivElement;
  private readonly knobEl: HTMLDivElement;
  private insets: SafeInsets;
  private activeId: number | null = null;
  private startX = 0;
  private startY = 0;
  private destroyed = false;

  private readonly onDown = (ev: PointerEvent): void => {
    if (this.destroyed || ev.pointerType === "mouse") return;
    if (isUiTarget(ev.target)) return;
    // Touch auf dem Spielfeld gehoert dem Touch-Paket (auch rechte Haelfte:
    // dort gibt es keinen Stick und input.ts soll nicht dazwischenfunken).
    ev.stopImmediatePropagation();
    ev.preventDefault();
    if (!this.opts.canSteer() || this.activeId !== null) return;
    const viewW = this.viewW();
    const viewH = this.viewH();
    if (!isSteerStart(ev.clientX, ev.clientY, viewW, viewH, this.insets)) return;
    const origin = clampStickOrigin(ev.clientX, ev.clientY, viewW, viewH, this.insets);
    this.activeId = ev.pointerId;
    this.startX = ev.clientX;
    this.startY = ev.clientY;
    this.showAt(origin.x, origin.y);
    this.setKnob(0, 0);
    const drag = this.opts.pointerDrag;
    drag.active = true;
    drag.pointerId = ev.pointerId;
    drag.startX = ev.clientX;
    drag.startY = ev.clientY;
    drag.x = 0;
    drag.z = 0;
  };

  private readonly onMove = (ev: PointerEvent): void => {
    if (this.destroyed || this.activeId === null || ev.pointerId !== this.activeId) return;
    ev.stopImmediatePropagation();
    ev.preventDefault();
    if (!this.opts.canSteer()) {
      this.cancel();
      return;
    }
    const dx = ev.clientX - this.startX;
    const dy = ev.clientY - this.startY;
    const off = stickKnobOffset(dx, dy);
    this.setKnob(off.x, off.y);
    const axes = stickAxesFromDrag(dx, dy);
    const drag = this.opts.pointerDrag;
    drag.active = true;
    drag.x = axes.x;
    drag.z = axes.z;
  };

  private readonly onUp = (ev: PointerEvent): void => {
    if (this.destroyed || this.activeId === null || ev.pointerId !== this.activeId) return;
    ev.stopImmediatePropagation();
    ev.preventDefault();
    this.cancel();
  };

  private readonly onWindowBlur = (): void => this.cancel();
  private readonly onResize = (): void => {
    this.insets = readSafeInsets();
    if (this.activeId !== null) this.cancel();
  };

  constructor(opts: TouchPaketOptions) {
    this.opts = opts;
    this.insets = readSafeInsets();
    this.root = document.createElement("div");
    this.root.id = "lf-touch-stick";
    this.root.setAttribute("aria-hidden", "true");
    const ring = document.createElement("div");
    ring.className = "lf-stick-ring";
    this.knobEl = document.createElement("div");
    this.knobEl.className = "lf-stick-knob";
    this.root.append(ring, this.knobEl);
    document.body.appendChild(this.root);
    window.addEventListener("pointerdown", this.onDown, true);
    window.addEventListener("pointermove", this.onMove, true);
    window.addEventListener("pointerup", this.onUp, true);
    window.addEventListener("pointercancel", this.onUp, true);
    window.addEventListener("blur", this.onWindowBlur);
    window.addEventListener("resize", this.onResize);
    window.addEventListener("orientationchange", this.onResize);
  }

  /** Pro Frame aufrufen: Stick ausblenden, sobald Steuern nicht mehr erlaubt ist. */
  update(): void {
    if (this.destroyed || this.activeId === null) return;
    if (!this.opts.canSteer()) this.cancel();
  }

  /** Laufende Geste verwerfen (Pause, Level-up, App-Wechsel, Ergebnis). */
  cancel(): void {
    if (this.destroyed) return;
    const wasActive = this.activeId !== null || this.opts.pointerDrag.active;
    this.activeId = null;
    this.root.classList.remove("is-on");
    if (wasActive) {
      const drag = this.opts.pointerDrag;
      drag.active = false;
      drag.pointerId = -1;
      drag.x = 0;
      drag.z = 0;
      drag.startX = 0;
      drag.startY = 0;
      this.opts.resetInput?.();
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.cancel();
    this.destroyed = true;
    window.removeEventListener("pointerdown", this.onDown, true);
    window.removeEventListener("pointermove", this.onMove, true);
    window.removeEventListener("pointerup", this.onUp, true);
    window.removeEventListener("pointercancel", this.onUp, true);
    window.removeEventListener("blur", this.onWindowBlur);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("orientationchange", this.onResize);
    this.root.remove();
  }

  private showAt(x: number, y: number): void {
    this.root.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
    this.root.classList.add("is-on");
  }

  private setKnob(dx: number, dy: number): void {
    this.knobEl.style.transform = `translate(${Math.round(dx)}px,${Math.round(dy)}px)`;
  }

  private viewW(): number {
    return (typeof window !== "undefined" ? window.innerWidth : 0) || 1;
  }

  private viewH(): number {
    return (typeof window !== "undefined" ? window.innerHeight : 0) || 1;
  }
}
