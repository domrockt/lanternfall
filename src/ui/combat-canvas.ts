/**
 * K518 (MENUES): Vorab gerasterte Canvas-2D-Ebene fuer Kampf-Rueckmeldung
 * ("STUFE AUF", Randzeiger, Rand-Vignette, Popups). Ersetzt die frueheren
 * fixed-DOM-Elemente ueber der WebGL-Leinwand: deren erster
 * radial-gradient/text-shadow-Overlay kostete im Compositor 60-199 ms
 * (LoAF render, scripts []).
 *
 * K518 (Vorgabe, zweimal gesagt): KEIN gezeichneter Kreis um die Spielfigur
 * (Stufe, Aufsammeln, Heilung, Truhe). Der Schriftzug "STUFE AUF" bleibt.
 *
 * Alle Sprites werden EINMAL beim Start in Offscreen-Canvases gerastert und
 * danach nur noch mit drawImage/globalAlpha gezeichnet. Kein DOM-Reflow, kein
 * neues WebGL-Programm und keine neue GL-Textur; die Ebene bleibt leer
 * (und wird nicht neu gezeichnet), solange nichts aktiv ist.
 */

export interface CombatSpritePos {
  x: number;
  y: number;
  alpha: number;
  scale: number;
}

export interface CombatPopupDraw {
  x: number;
  y: number;
  text: string;
  color: string;
  opacity: number;
}

export interface CombatCanvasFrame {
  hurtAlpha: number;
  levelTag: CombatSpritePos | null;
  threat: { x: number; y: number; angleDeg: number } | null;
  popups: readonly CombatPopupDraw[];
}

interface Sprite {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

const SPRITE_SCALE = 2;
const POPUP_FONT = '700 16px Cinzel, "Trajan Pro", Georgia, serif';
const TAG_FONT = '700 20px Cinzel, "Trajan Pro", Georgia, serif';
const TAG_TEXT = "STUFE AUF";

export class CombatCanvasLayer {
  readonly canvas: HTMLCanvasElement;
  private readonly doc: Document;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly shared: boolean;
  private cssW = 1280;
  private cssH = 720;
  private backingW = 1280;
  private backingH = 720;
  private dirty = false;

  private readonly threatSprite: Sprite;
  private readonly hurtSprite: Sprite;
  private tagSprite: Sprite;

  constructor(doc: Document, sharedCanvas: HTMLCanvasElement | null = null) {
    this.doc = doc;
    let canvas: HTMLCanvasElement;
    if (sharedCanvas) {
      canvas = sharedCanvas;
      this.shared = true;
    } else {
      canvas = doc.createElement("canvas") as HTMLCanvasElement;
      this.shared = false;
    }
    if (!canvas || typeof canvas.getContext !== "function") throw new Error("canvas 2d fehlt");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas 2d fehlt");
    this.canvas = canvas;
    this.ctx = ctx;
    if (!canvas.id) canvas.id = "lf-combat-layer";
    if (!this.shared) {
      canvas.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;z-index:14;";
      (doc.body as HTMLElement).appendChild(canvas);
    }

    this.threatSprite = this.sprite(15, 15, (c, w, h) => {
      c.shadowColor = "rgba(0,0,0,.85)";
      c.shadowBlur = 3 * SPRITE_SCALE;
      c.fillStyle = "rgba(255,128,96,.92)";
      c.beginPath();
      c.moveTo(w, h / 2);
      c.lineTo(0, 0);
      c.lineTo(w * 0.28, h / 2);
      c.lineTo(0, h);
      c.closePath();
      c.fill();
    });
    this.hurtSprite = this.sprite(320, 180, (c, w, h) => {
      c.save();
      c.translate(w / 2, h / 2);
      c.scale(1, h / w);
      const r = (w / 2) * Math.SQRT2;
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, "rgba(138,18,14,0)");
      g.addColorStop(0.87, "rgba(138,18,14,0)");
      g.addColorStop(1, "rgba(138,18,14,.25)");
      c.fillStyle = g;
      c.fillRect(-w / 2, -w / 2, w, w);
      c.restore();
    });
    this.tagSprite = this.buildTagSprite();
    this.resizeIfNeeded(true);
    this.prewarmText();
    const fonts = (doc as Document & {
      fonts?: { load?: (font: string) => Promise<unknown> };
    }).fonts;
    if (fonts && typeof fonts.load === "function") {
      void fonts.load(TAG_FONT).then(() => {
        this.tagSprite = this.buildTagSprite();
        this.prewarmText();
      }).catch(() => { /* Fallback-Schrift bleibt */ });
    }
  }

  private sprite(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void): Sprite {
    const cv = this.doc.createElement("canvas") as HTMLCanvasElement;
    cv.width = Math.max(1, Math.ceil(w * SPRITE_SCALE));
    cv.height = Math.max(1, Math.ceil(h * SPRITE_SCALE));
    const c = cv.getContext("2d");
    if (c) {
      c.setTransform(SPRITE_SCALE, 0, 0, SPRITE_SCALE, 0, 0);
      draw(c, w, h);
    }
    return { canvas: cv, w, h };
  }

  private buildTagSprite(): Sprite {
    return this.sprite(260, 48, (c, w, h) => {
      c.font = TAG_FONT;
      c.textBaseline = "middle";
      c.textAlign = "left";
      c.lineJoin = "round";
      c.lineWidth = 4;
      c.strokeStyle = "rgba(0,0,0,.92)";
      c.shadowColor = "rgba(0,0,0,.9)";
      c.shadowBlur = 10 * SPRITE_SCALE;
      c.shadowOffsetY = 2 * SPRITE_SCALE;
      const chars = [...TAG_TEXT];
      const spacing = 2.8;
      const widths = chars.map((ch) => c.measureText(ch).width);
      const total = widths.reduce((s, v) => s + v, 0) + spacing * (chars.length - 1);
      const y = h / 2 + 1;
      let x = (w - total) / 2;
      for (let i = 0; i < chars.length; i++) {
        c.strokeText(chars[i], x, y);
        c.fillStyle = "#ffe0a0";
        c.fillText(chars[i], x, y);
        x += widths[i] + spacing;
      }
    });
  }

  private resizeIfNeeded(force = false): void {
    const win = typeof window !== "undefined" ? window : null;
    const cssW = Math.max(1, Math.round(win?.innerWidth || this.cssW));
    const cssH = Math.max(1, Math.round(win?.innerHeight || this.cssH));
    if (this.shared) {
      // Teilt die bereits vorhandene DamageNumberLayer-Canvas (kein zweiter
      // Vollbild-Layer, kein erster Compositor-Upload im Spiel).
      const bw = Math.max(1, this.canvas.width);
      const bh = Math.max(1, this.canvas.height);
      if (!force && cssW === this.cssW && cssH === this.cssH && bw === this.backingW && bh === this.backingH) return;
      this.cssW = cssW;
      this.cssH = cssH;
      this.backingW = bw;
      this.backingH = bh;
      return;
    }
    const dpr = Math.min(2, Math.max(1, win?.devicePixelRatio || 1));
    if (!force && cssW === this.cssW && cssH === this.cssH && this.backingW === this.canvas.width && this.backingH === this.canvas.height) return;
    this.cssW = cssW;
    this.cssH = cssH;
    let bw = Math.max(1, Math.round(cssW * dpr));
    let bh = Math.max(1, Math.round(cssH * dpr));
    const cap = Math.min(1, 2560 / bw, 1600 / bh);
    bw = Math.max(1, Math.round(bw * cap));
    bh = Math.max(1, Math.round(bh * cap));
    this.backingW = bw;
    this.backingH = bh;
    this.canvas.width = bw;
    this.canvas.height = bh;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
  }

  /** Glyphen einmal auf dem echten Canvas rasterisieren (kein Erst-Treffer-Stall). */
  private prewarmText(): void {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.backingW, this.backingH);
    const sx = this.backingW / this.cssW;
    const sy = this.backingH / this.cssH;
    c.setTransform(sx, 0, 0, sy, 0, 0);
    c.font = POPUP_FONT;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.globalAlpha = 0.01;
    c.lineWidth = 3;
    c.lineJoin = "round";
    c.strokeStyle = "rgba(6,7,12,.9)";
    c.fillStyle = "#ffffff";
    const text = "0123456789+−k";
    c.strokeText(text, this.cssW / 2, this.cssH / 2);
    c.fillText(text, this.cssW / 2, this.cssH / 2);
    c.globalAlpha = 1;
    c.clearRect(0, 0, this.cssW, this.cssH);
  }

  private drawSprite(sp: Sprite, x: number, y: number, scale: number, alpha: number, rotRad = 0): void {
    if (alpha <= 0.001) return;
    const c = this.ctx;
    c.save();
    c.translate(x, y);
    if (rotRad !== 0) c.rotate(rotRad);
    if (scale !== 1) c.scale(scale, scale);
    c.globalAlpha = Math.max(0, Math.min(1, alpha));
    c.drawImage(sp.canvas, -sp.w / 2, -sp.h / 2, sp.w, sp.h);
    c.restore();
  }

  render(frame: CombatCanvasFrame): void {
    const has = frame.hurtAlpha > 0.001
      || !!frame.levelTag || !!frame.threat
      || frame.popups.length > 0;
    if (!has && !this.dirty) return;
    this.resizeIfNeeded();
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.backingW, this.backingH);
    this.dirty = has;
    if (!has) return;
    const sx = this.backingW / this.cssW;
    const sy = this.backingH / this.cssH;
    c.setTransform(sx, 0, 0, sy, 0, 0);

    if (frame.hurtAlpha > 0.001) {
      c.save();
      c.globalAlpha = Math.max(0, Math.min(1, frame.hurtAlpha));
      c.drawImage(this.hurtSprite.canvas, 0, 0, this.cssW, this.cssH);
      c.restore();
    }
    if (frame.threat) {
      this.drawSprite(this.threatSprite, frame.threat.x, frame.threat.y, 1, 1, (frame.threat.angleDeg * Math.PI) / 180);
    }
    if (frame.levelTag) {
      this.drawSprite(this.tagSprite, frame.levelTag.x, frame.levelTag.y, frame.levelTag.scale, frame.levelTag.alpha);
    }
    for (const p of frame.popups) {
      if (p.opacity <= 0.01) continue;
      c.save();
      c.globalAlpha = Math.max(0, Math.min(1, p.opacity));
      c.font = POPUP_FONT;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineJoin = "round";
      c.lineWidth = 3;
      c.strokeStyle = "rgba(6,7,12,.90)";
      c.strokeText(p.text, p.x, p.y);
      c.fillStyle = p.color;
      c.fillText(p.text, p.x, p.y);
      c.restore();
    }
  }

  clear(): void {
    if (this.shared) { this.dirty = false; return; }
    if (!this.dirty) return;
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.backingW, this.backingH);
    this.dirty = false;
  }

  dispose(): void {
    if (!this.shared) this.canvas.remove?.();
  }
}
