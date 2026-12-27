/**
 * v3 A3.6: Schadenszahlen als scharfe Canvas-2D-Schrift (keine Bitmap-Glyphen,
 * keine schwarzen Bloecke). Eigene duenne Overlay-Ebene ueber dem Spielfeld;
 * Weltanker werden je Frame mit der echten Kamera projiziert.
 *
 * K447 (MENUES): Treffer am selben Gegner innerhalb 0,4 s werden EINE
 * wachsende Zahl (hoechstens 14 zugleich), kleine Werte klein/gedaempft,
 * kritische und grosse deutlich groesser, Zahlen weichen seitlich vor Mira
 * aus, steigen 0,5 m und sind nach 0,6 s weg. Schalter "Schadenszahlen"
 * schaltet die Ebene sofort aus.
 */
import * as THREE from "three";
import { getSettings } from "../audio/settings";
import {
  K531_DAMAGE_MERGE_S, k531DamageNumberCap,
} from "./k531Regeln";

interface DamageEntry {
  wx: number;
  wz: number;
  key: number | string | null;
  value: number;
  text: string;
  crit: boolean;
  age: number;
  ttl: number;
  drift: number;
  /** Kurzer Aufplopp nach dem Falten (wachsende Zahl). */
  grow: number;
  /** K447: Anzahl in diese Zahl gebuendelter Einzeltreffer (>=1 = gebuendelt). */
  merges: number;
}

export const MAX_DAMAGE_ENTRIES = 18;
export const MAX_DAMAGE_ENTRIES_TABLET = 12;
export const DAMAGE_MERGE_WINDOW_S = K531_DAMAGE_MERGE_S;
export const DAMAGE_TTL_S = 0.6;
export const DAMAGE_RISE_M = 0.5;

/**
 * K9 (DOM): Schadenszahlen ruhiger und filmischer — kleinere, weniger fette
 * Serifenschrift in gedecktem Pergamentton statt grellem Weiss, kuerzere
 * Standzeit, wenig Drift, und schnelle Mehrfachtreffer auf denselben Gegner
 * werden zu EINER Zahl gesammelt (kein Zahlenregen).
 * K447: Fenster 0,4 s, Standzeit 0,6 s, Aufstieg 0,5 m, Wertstufen.
 */
export const DAMAGE_NUMBER_STYLE = {
  sizeFactor: 0.0135,
  minPx: 13,
  maxPx: 18,
  critSizeMul: 1.55,
  smallSizeMul: 0.72,
  largeSizeMul: 1.18,
  hugeSizeMul: 1.34,
  smallThreshold: 20,
  largeThreshold: 60,
  hugeThreshold: 120,
  weight: 600,
  fontFamily: 'Georgia, "DejaVu Serif", "Times New Roman", serif',
  normalColor: "#fff2d4",
  smallColor: "#cfc3ad",
  largeColor: "#fff6e0",
  critColor: "#ffc94a",
  outlineColor: "rgba(8, 6, 10, 0.90)",
  outlineFactor: 0.22,
  ttlNormal: 0.6,
  ttlCrit: 0.6,
  riseM: 0.5,
  driftBase: 0.04,
  driftStep: 0.015,
  sideDriftFrac: 0.05,
  mergeWindowS: K531_DAMAGE_MERGE_S,
  mergeRadiusM: 0.35,
  smallAlpha: 0.62,
  avoidRadiusPx: 46,
} as const;

export interface DamageNumberVisual {
  px: number;
  alpha: number;
  color: string;
}

/** Wertstufe: klein/gedaempft, normal, gross/hell, kritisch deutlich groesser. */
export function damageNumberVisual(value: number, crit: boolean, basePx: number): DamageNumberVisual {
  const st = DAMAGE_NUMBER_STYLE;
  const v = Math.max(1, Math.round(Number.isFinite(value) ? value : 1));
  const small = v < st.smallThreshold;
  const large = v >= st.largeThreshold;
  const huge = v >= st.hugeThreshold;
  let mul: number = small ? st.smallSizeMul
    : huge ? st.hugeSizeMul
      : large ? st.largeSizeMul : 1;
  if (crit) mul = Math.max(mul, st.critSizeMul);
  const px = Math.max(9, Math.round(basePx * mul));
  const color = crit ? st.critColor
    : small ? st.smallColor
      : large ? st.largeColor : st.normalColor;
  const alpha = small && !crit ? st.smallAlpha : 1;
  return { px, alpha, color };
}

export class DamageNumberLayer {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private entries: DamageEntry[] = [];
  private cssW = 1280;
  private cssH = 720;
  private backingW = 1280;
  private backingH = 720;
  private readonly scratch = new THREE.Vector3();
  private readonly tablet: boolean;

  constructor(parent: HTMLElement, opts?: { tablet?: boolean }) {
    this.tablet = opts?.tablet === true;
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

  /** Treffer aus der Sim: Position in Metern, Schaden als Zahl. key = Gegner-Uid. */
  spawn(wx: number, wz: number, damage: number, crit = false, key?: number | string): void {
    if (typeof location !== "undefined" && new URLSearchParams(location.search).has("nodmg")) return;
    const mode = getSettings().damageNumbers;
    const cap = k531DamageNumberCap(mode, this.tablet);
    if (cap <= 0) return;
    const n = Math.max(1, Math.round(Number.isFinite(damage) ? damage : 1));
    const st = DAMAGE_NUMBER_STYLE;
    const k = key === undefined ? null : key;
    // K531: je Gegner hoechstens EINE Zahl; Treffer innerhalb 0,25 s werden
    // zusammengezaehlt, spaetere Treffer aktualisieren dieselbe Zahl.
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i];
      const sameTarget = k !== null && e.key !== null
        ? e.key === k
        : Math.hypot(e.wx - wx, e.wz - wz) <= st.mergeRadiusM;
      if (!sameTarget) continue;
      if (e.age <= st.mergeWindowS) {
        e.value += n;
        e.crit = e.crit || crit;
        e.text = DamageNumberLayer.labelFor(e.value, e.crit);
        e.merges += 1;
      } else {
        e.value = n;
        e.crit = crit;
        e.text = DamageNumberLayer.labelFor(n, crit);
        e.merges = 0;
      }
      e.wx = wx;
      e.wz = wz;
      e.age = 0;
      e.ttl = st.ttlNormal;
      e.grow = 1;
      return;
    }
    const entry: DamageEntry = {
      wx,
      wz,
      key: k,
      value: n,
      text: DamageNumberLayer.labelFor(n, crit),
      crit,
      age: 0,
      ttl: st.ttlNormal,
      drift: (this.entries.length % 2 === 0 ? -1 : 1) * (st.driftBase + (this.entries.length % 3) * st.driftStep),
      grow: 0,
      merges: 0,
    };
    this.entries.push(entry);
    while (this.entries.length > cap) this.entries.shift();
  }

  clear(): void {
    this.entries = [];
  }

  /** K407: Glyphen/Font und Canvas-Textur vor dem ersten Treffer vorwaermen
   *  (sonst 50-ms-Stillstand beim ersten Schadenszahl-Bild ~31 s). Der erste
   *  echte update() loescht die Probe wieder. */
  prewarm(): void {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.backingW, this.backingH);
    const st = DAMAGE_NUMBER_STYLE;
    const basePx = Math.max(st.minPx, Math.min(st.maxPx, Math.round(this.cssH * st.sizeFactor)));
    const sx = this.backingW / this.cssW;
    const sy = this.backingH / this.cssH;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    ctx.font = `${st.weight} ${basePx}px ${st.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.globalAlpha = 0.02;
    ctx.lineWidth = Math.max(1.5, basePx * st.outlineFactor);
    ctx.lineJoin = "round";
    ctx.strokeStyle = st.outlineColor;
    ctx.fillStyle = st.normalColor;
    const text = "0123456789k!";
    const x = this.cssW / 2, y = this.cssH / 2;
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
    ctx.globalAlpha = 1;
  }

  count(): number {
    return this.entries.length;
  }

  /** K447: Zusammenfassung fuer Filmblatt/Waechter (nur lesen). */
  summary(): { count: number; maxValue: number; bundled: number; entries: { value: number; merges: number; crit: boolean }[] } {
    let maxValue = 0, bundled = 0;
    const entries: { value: number; merges: number; crit: boolean }[] = [];
    for (const e of this.entries) {
      if (e.value > maxValue) maxValue = e.value;
      if (e.merges > 0) bundled++;
      entries.push({ value: e.value, merges: e.merges, crit: e.crit });
    }
    return { count: this.entries.length, maxValue, bundled, entries };
  }

  /** dt in Sekunden; project liefert CSS-Pixel fuer einen Weltpunkt.
   *  avoid = Mira-Bildschirmpunkt: Zahlen weichen seitlich aus, nie darueber. */
  update(
    dt: number,
    project: (x: number, z: number, y: number) => { x: number; y: number } | null,
    avoid?: { x: number; y: number; radius?: number } | null,
  ): void {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.backingW, this.backingH);
    const mode = getSettings().damageNumbers;
    if (!mode) {
      this.entries = [];
      return;
    }
    const cap = k531DamageNumberCap(mode, this.tablet);
    if (this.entries.length > cap) this.entries.splice(0, this.entries.length - cap);
    if (this.entries.length === 0) return;
    const sx = this.backingW / this.cssW;
    const sy = this.backingH / this.cssH;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    const alive: DamageEntry[] = [];
    const st = DAMAGE_NUMBER_STYLE;
    const basePx = Math.max(st.minPx, Math.min(st.maxPx, Math.round(this.cssH * st.sizeFactor)));
    const avoidR = Math.max(24, avoid?.radius ?? st.avoidRadiusPx);
    for (const e of this.entries) {
      e.age += dt;
      if (e.age >= e.ttl) continue;
      alive.push(e);
      const t = e.age / e.ttl;
      const p = project(e.wx, e.wz, 1.15 + t * st.riseM);
      if (!p) continue;
      const fade = Math.min(1, t < 0.10 ? t / 0.10 : (1 - t) / 0.30);
      const critical = e.crit || e.value >= st.hugeThreshold;
      const vis = damageNumberVisual(e.value, critical, basePx);
      const grow = e.grow > 0 ? 1 + 0.16 * e.grow : 1;
      e.grow = Math.max(0, e.grow - dt * 8);
      const px = Math.round(vis.px * grow);
      const a = Math.max(0, Math.min(1, fade * vis.alpha));
      if (a <= 0.01) continue;
      ctx.font = `${st.weight} ${px}px ${st.fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.globalAlpha = a;
      const halfW = Math.max(8, e.text.length * px * 0.3);
      // K531: Zahlen steigen seitlich weg (klarer Bogen, nicht auf Mira zu).
      const sideSign = e.drift >= 0 ? 1 : -1;
      let x = p.x + sideSign * this.cssW * st.sideDriftFrac * (0.15 + t * 0.85);
      let y = p.y - t * basePx * 0.9;
      // Nie ueber Mira: seitlich zur naechsten freien Seite ausweichen.
      if (avoid && Math.abs(x - avoid.x) < avoidR + halfW && Math.abs(y - avoid.y) < avoidR * 1.35) {
        const side = x === avoid.x ? sideSign : Math.sign(x - avoid.x) || 1;
        x = avoid.x + side * (avoidR + halfW);
      }
      ctx.lineWidth = Math.max(1.5, px * st.outlineFactor);
      ctx.lineJoin = "round";
      ctx.strokeStyle = st.outlineColor;
      ctx.strokeText(e.text, x, y);
      ctx.fillStyle = vis.color;
      ctx.fillText(e.text, x, y);
    }
    ctx.globalAlpha = 1;
    this.entries = alive;
  }
}
