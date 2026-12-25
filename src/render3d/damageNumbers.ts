/**
 * v3 A3.6: Schadenszahlen als scharfe Canvas-2D-Schrift (keine Bitmap-Glyphen,
 * keine schwarzen Bloecke). Eigene duenne Overlay-Ebene ueber dem Spielfeld;
 * Weltanker werden je Frame mit der echten Kamera projiziert.
 */
import * as THREE from "three";

interface DamageEntry {
  wx: number;
  wz: number;
  value: number;
  text: string;
  crit: boolean;
  age: number;
  ttl: number;
  drift: number;
}

const MAX_ENTRIES = 12;

/**
 * K9 (DOM): Schadenszahlen ruhiger und filmischer — kleinere, weniger fette
 * Serifenschrift in gedecktem Pergamentton statt grellem Weiss, kuerzere
 * Standzeit, wenig Drift, und schnelle Mehrfachtreffer auf denselben Gegner
 * werden zu EINER Zahl gesammelt (kein Zahlenregen).
 */
export const DAMAGE_NUMBER_STYLE = {
  sizeFactor: 0.0135,
  minPx: 12,
  maxPx: 18,
  critSizeMul: 1.15,
  weight: 600,
  fontFamily: 'Georgia, "DejaVu Serif", "Times New Roman", serif',
  normalColor: "#e6d8bd",
  critColor: "#edc07a",
  outlineColor: "rgba(10, 8, 12, 0.58)",
  outlineFactor: 0.13,
  ttlNormal: 0.55,
  ttlCrit: 0.65,
  risePx: 0.9,
  driftBase: 0.04,
  driftStep: 0.015,
  mergeWindowS: 0.12,
  mergeRadiusM: 0.35,
} as const;

export class DamageNumberLayer {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private entries: DamageEntry[] = [];
  private cssW = 1280;
  private cssH = 720;
  private backingW = 1280;
  private backingH = 720;
  private readonly scratch = new THREE.Vector3();

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement("canvas");
    this.canvas.style.position = "absolute";
    this.canvas.style.left = "0";
    this.canvas.style.top = "0";
    this.canvas.style.pointerEvents = "none";
    parent.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d")!;
  }

  resize(cssW: number, cssH: number, dpr: number): void {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    const d = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
    let bw = Math.max(1, Math.round(cssW * d));
    let bh = Math.max(1, Math.round(cssH * d));
    const cap = Math.min(1, 2560 / bw, 1600 / bh);
    bw = Math.max(1, Math.round(bw * cap));
    bh = Math.max(1, Math.round(bh * cap));
    this.backingW = bw;
    this.backingH = bh;
    this.canvas.width = bw;
    this.canvas.height = bh;
    this.canvas.style.width = `${this.cssW}px`;
    this.canvas.style.height = `${this.cssH}px`;
  }

  private static labelFor(value: number, crit: boolean): string {
    const text = value >= 100000 ? `${(value / 1000).toFixed(0)}k` : String(value);
    return crit ? `${text}!` : text;
  }

  /** Treffer aus der Sim: Position in Metern, Schaden als Zahl. */
  spawn(wx: number, wz: number, damage: number, crit = false): void {
    const n = Math.max(1, Math.round(Number.isFinite(damage) ? damage : 1));
    const st = DAMAGE_NUMBER_STYLE;
    // Schnelle Folge-Treffer auf denselben Gegner sammeln -> eine ruhige Zahl.
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i];
      if (e.crit !== crit || e.age > st.mergeWindowS) continue;
      if (Math.hypot(e.wx - wx, e.wz - wz) > st.mergeRadiusM) continue;
      e.value += n;
      e.text = DamageNumberLayer.labelFor(e.value, e.crit);
      e.age = Math.min(e.age, 0.05);
      return;
    }
    const entry: DamageEntry = {
      wx,
      wz,
      value: n,
      text: DamageNumberLayer.labelFor(n, crit),
      crit,
      age: 0,
      ttl: crit ? st.ttlCrit : st.ttlNormal,
      drift: (this.entries.length % 2 === 0 ? -1 : 1) * (st.driftBase + (this.entries.length % 3) * st.driftStep),
    };
    this.entries.push(entry);
    if (this.entries.length > MAX_ENTRIES) this.entries.shift();
  }

  clear(): void {
    this.entries = [];
  }

  count(): number {
    return this.entries.length;
  }

  /** dt in Sekunden; project liefert CSS-Pixel fuer einen Weltpunkt. */
  update(dt: number, project: (x: number, z: number, y: number) => { x: number; y: number } | null): void {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.backingW, this.backingH);
    if (this.entries.length === 0) return;
    const sx = this.backingW / this.cssW;
    const sy = this.backingH / this.cssH;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    const alive: DamageEntry[] = [];
    const st = DAMAGE_NUMBER_STYLE;
    const basePx = Math.max(st.minPx, Math.min(st.maxPx, Math.round(this.cssH * st.sizeFactor)));
    for (const e of this.entries) {
      e.age += dt;
      if (e.age >= e.ttl) continue;
      alive.push(e);
      const t = e.age / e.ttl;
      const p = project(e.wx, e.wz, 1.15 + t * 0.40);
      if (!p) continue;
      const a = Math.min(1, t < 0.12 ? t / 0.12 : (1 - t) / 0.30);
      if (a <= 0.01) continue;
      const px = Math.round(basePx * (e.crit ? st.critSizeMul : 1));
      ctx.font = `${st.weight} ${px}px ${st.fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.globalAlpha = Math.max(0, Math.min(1, a));
      const x = p.x + e.drift * this.cssW * 0.02 * (0.4 + t);
      const y = p.y - t * basePx * st.risePx;
      ctx.lineWidth = Math.max(1.5, px * st.outlineFactor);
      ctx.lineJoin = "round";
      ctx.strokeStyle = st.outlineColor;
      ctx.strokeText(e.text, x, y);
      ctx.fillStyle = e.crit ? st.critColor : st.normalColor;
      ctx.fillText(e.text, x, y);
    }
    ctx.globalAlpha = 1;
    this.entries = alive;
  }
}
