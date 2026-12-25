/**
 * Messmodus `?messung=1` (Tablet-Vorbereitung): kleines Overlay mit FPS,
 * p95/p99-Bildzeit, Aufloesungsstufe, Dreiecken, Draw-Calls und Texturspeicher;
 * alle 5 s eine Zeile in window.__lfMessung. Kein Senden an einen Server.
 * GPU-Zeit optional ueber EXT_disjoint_timer_query_webgl2.
 */
import type * as THREE from "three";

export interface MessZeile {
  t: number;
  fps: number;
  p95: number;
  p99: number;
  gpuMs: number | null;
  res: string;
  resFactor: number;
  triangles: number;
  calls: number;
  textures: number;
  textureMB: number;
  line: string;
}

export function percentile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const FORMAT_BYTES: Record<number, number> = {
  6408: 4, // RGBA
  6407: 3, // RGB
  6409: 1, // LUMINANCE / RED
  33319: 2, // RG
  34842: 8, // RGBA16F
  34841: 8, // RG16F
  34843: 16, // RGBA32F
  34840: 4, // RG16F? fallback
  32856: 4, // RGBA8
  32849: 3, // RGB8
  35907: 4, // SRGB8_ALPHA8
  35898: 4, // R11F_G11F_B10F
  35914: 4, // RGB9_E5
  33189: 2, // DEPTH_COMPONENT16
  33190: 4, // DEPTH_COMPONENT24
  34041: 4, // DEPTH24_STENCIL8
  35056: 8, // DEPTH32F_STENCIL8
};

function bytesPerPixel(internalFormat: number): number {
  return FORMAT_BYTES[internalFormat] ?? 4;
}

/** ASTC-Blockgroesse zu GL-Enum (0x93B0..0x93BD) oder null. */
function astcBlock(internalFormat: number): [number, number] | null {
  const blocks: [number, number][] = [
    [4, 4], [5, 4], [5, 5], [6, 5], [6, 6], [8, 5], [8, 6], [8, 8],
    [10, 5], [10, 6], [10, 8], [10, 10], [12, 10], [12, 12],
  ];
  let i = internalFormat - 0x93b0;
  if (i < 0 || i >= blocks.length) i = internalFormat - 0x93d0; // sRGB-ASTC
  return i >= 0 && i < blocks.length ? blocks[i] : null;
}

function compressedLevelBytes(w: number, h: number, internalFormat: number): number {
  const blk = astcBlock(internalFormat);
  if (!blk) return 0;
  return Math.ceil(w / blk[0]) * Math.ceil(h / blk[1]) * 16;
}

/** Zaehlt Textur-/Renderbuffer-Speicher ueber die GL-Aufrufe (nur Messmodus). */
export class GlMemoryTracker {
  private readonly gl: WebGL2RenderingContext;
  private readonly tex = new Map<WebGLTexture, Map<number, number>>();
  private readonly texInfo = new Map<WebGLTexture, string>();
  private readonly rb = new Map<WebGLRenderbuffer, number>();
  private readonly rbInfo = new Map<WebGLRenderbuffer, string>();
  private readonly mipAdded = new Set<WebGLTexture>();
  private readonly stored = new Set<WebGLTexture>();
  private readonly boundTex = new Map<number, WebGLTexture | null>();
  private boundRb: WebGLRenderbuffer | null = null;
  private texTotal = 0;
  private rbTotal = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.install();
  }

  get textureBytes(): number { return this.texTotal; }
  get renderTargetBytes(): number { return this.rbTotal; }
  get totalBytes(): number { return this.texTotal + this.rbTotal; }

  private setLevel(tex: WebGLTexture, level: number, bytes: number): void {
    let levels = this.tex.get(tex);
    if (!levels) { levels = new Map(); this.tex.set(tex, levels); }
    const old = levels.get(level) ?? 0;
    levels.set(level, bytes);
    this.texTotal += bytes - old;
  }

  private install(): void {
    const gl = this.gl;
    const anyGl = gl as unknown as Record<string, (...args: unknown[]) => unknown>;
    const origBindTex = anyGl.bindTexture.bind(gl);
    anyGl.bindTexture = (target: unknown, tex: unknown) => {
      this.boundTex.set(target as number, tex as WebGLTexture | null);
      return origBindTex(target, tex);
    };
    const origDeleteTex = anyGl.deleteTexture.bind(gl);
    anyGl.deleteTexture = (tex: unknown) => {
      const levels = this.tex.get(tex as WebGLTexture);
      if (levels) {
        for (const b of levels.values()) this.texTotal -= b;
        this.tex.delete(tex as WebGLTexture);
      }
      this.mipAdded.delete(tex as WebGLTexture);
      this.stored.delete(tex as WebGLTexture);
      return origDeleteTex(tex);
    };
    const origTexImage2D = anyGl.texImage2D.bind(gl);
    anyGl.texImage2D = (...args: unknown[]) => {
      const target = args[0] as number;
      const level = args[1] as number;
      const internalFormat = args[2] as number;
      let w = 0, h = 0;
      // 9/10-Arg-Overload: ... width, height, border, format, type, pixels
      // 6-Arg-Overload: ... format, type, source
      if (typeof args[5] === "number") {
        w = args[3] as number;
        h = args[4] as number;
      } else {
        const src = args[5] as { width?: number; height?: number; videoWidth?: number; videoHeight?: number } | null;
        w = src?.width ?? src?.videoWidth ?? 0;
        h = src?.height ?? src?.videoHeight ?? 0;
      }
      const tex = this.boundTex.get(target);
      if (tex && w > 0 && h > 0) {
        this.setLevel(tex, level, w * h * bytesPerPixel(internalFormat));
        if (level === 0) this.texInfo.set(tex, `texImage2D ${w}x${h} fmt${internalFormat}`);
      }
      return origTexImage2D(...args);
    };
    const origTexStorage2D = anyGl.texStorage2D.bind(gl);
    anyGl.texStorage2D = (...args: unknown[]) => {
      const target = args[0] as number;
      const levels = args[1] as number;
      const internalFormat = args[2] as number;
      const w = args[3] as number;
      const h = args[4] as number;
      const tex = this.boundTex.get(target);
      if (tex && w > 0 && h > 0) {
        const comp = astcBlock(internalFormat) !== null;
        let total = 0;
        let ww = w, hh = h;
        for (let l = 0; l < levels; l++) {
          total += comp ? compressedLevelBytes(ww, hh, internalFormat) : ww * hh * bytesPerPixel(internalFormat);
          ww = Math.max(1, ww >> 1);
          hh = Math.max(1, hh >> 1);
        }
        this.setLevel(tex, 0, total);
        for (let l = 1; l < levels; l++) this.setLevel(tex, l, 0);
        this.stored.add(tex);
        this.texInfo.set(tex, `texStorage2D ${w}x${h} fmt${internalFormat} lv${levels}`);
      }
      return origTexStorage2D(...args);
    };
    const origCompressed = anyGl.compressedTexImage2D.bind(gl);
    anyGl.compressedTexImage2D = (...args: unknown[]) => {
      const target = args[0] as number;
      const level = args[1] as number;
      const w = args[3] as number;
      const h = args[4] as number;
      let bytes = 0;
      const data = args[6] as ArrayBufferView | null | undefined;
      if (data && typeof data.byteLength === "number") bytes = data.byteLength;
      else {
        // KTX2/Image-Quelle: grob ueber Blockgroesse 4x4/6x6
        const block = (args[2] as number) === 162 ? 6 : 4;
        bytes = Math.ceil(w / block) * Math.ceil(h / block) * 16;
      }
      const tex = this.boundTex.get(target);
      if (tex && bytes > 0 && !this.stored.has(tex)) {
        this.setLevel(tex, level, bytes);
        if (level === 0) this.texInfo.set(tex, `compressed ${w}x${h} fmt${args[2]}`);
      }
      return origCompressed(...args);
    };
    const origGenMipmap = anyGl.generateMipmap.bind(gl);
    anyGl.generateMipmap = (target: unknown) => {
      const tex = this.boundTex.get(target as number);
      if (tex && !this.mipAdded.has(tex)) {
        const levels = this.tex.get(tex);
        const base = levels?.get(0) ?? 0;
        if (base > 0) {
          this.texTotal += Math.floor(base / 3);
          this.mipAdded.add(tex);
        }
      }
      return origGenMipmap(target);
    };
    const origBindRb = anyGl.bindRenderbuffer.bind(gl);
    anyGl.bindRenderbuffer = (target: unknown, rb: unknown) => {
      this.boundRb = rb as WebGLRenderbuffer | null;
      return origBindRb(target, rb);
    };
    const origDeleteRb = anyGl.deleteRenderbuffer.bind(gl);
    anyGl.deleteRenderbuffer = (rb: unknown) => {
      const b = this.rb.get(rb as WebGLRenderbuffer);
      if (b) { this.rbTotal -= b; this.rb.delete(rb as WebGLRenderbuffer); this.rbInfo.delete(rb as WebGLRenderbuffer); }
      return origDeleteRb(rb);
    };
    const trackRb = (args: unknown[], samples: number): void => {
      const rb = this.boundRb;
      if (!rb) return;
      const internalFormat = args[1] as number;
      const w = args[2] as number;
      const h = args[3] as number;
      const bytes = w * h * bytesPerPixel(internalFormat) * Math.max(1, samples);
      const old = this.rb.get(rb) ?? 0;
      this.rb.set(rb, bytes);
      this.rbTotal += bytes - old;
      this.rbInfo.set(rb, `rb ${w}x${h} fmt${internalFormat} s${samples}`);
    };
    const origRbStorage = anyGl.renderbufferStorage.bind(gl);
    anyGl.renderbufferStorage = (...args: unknown[]) => {
      trackRb(args, 1);
      return origRbStorage(...args);
    };
    const origRbStorageMs = anyGl.renderbufferStorageMultisample.bind(gl);
    anyGl.renderbufferStorageMultisample = (...args: unknown[]) => {
      const rb = this.boundRb;
      if (rb) {
        const samples = args[1] as number;
        const internalFormat = args[2] as number;
        const w = args[3] as number;
        const h = args[4] as number;
        const bytes = w * h * bytesPerPixel(internalFormat) * Math.max(1, samples);
        const old = this.rb.get(rb) ?? 0;
        this.rb.set(rb, bytes);
        this.rbTotal += bytes - old;
        this.rbInfo.set(rb, `rbms ${w}x${h} fmt${internalFormat} s${samples}`);
      }
      return origRbStorageMs(...args);
    };
  }

  dump(): { texTotal: number; rbTotal: number; top: { kind: string; bytes: number }[] } {
    const entries: { kind: string; bytes: number }[] = [];
    for (const [tex, levels] of this.tex) {
      let b = 0;
      for (const v of levels.values()) b += v;
      entries.push({ kind: this.texInfo.get(tex) ?? "tex", bytes: b });
    }
    for (const [rb, b] of this.rb) entries.push({ kind: this.rbInfo.get(rb) ?? "rb", bytes: b });
    entries.sort((a, b) => b.bytes - a.bytes);
    return { texTotal: this.texTotal, rbTotal: this.rbTotal, top: entries.slice(0, 30) };
  }
}

/** GPU-Zeit ueber EXT_disjoint_timer_query_webgl2 (nur wenn vorhanden). */
export class GpuTimer {
  private readonly gl: WebGL2RenderingContext;
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private readonly pool: WebGLQuery[] = [];
  private readonly pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;
  private lastMs: number | null = null;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as
      { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  }

  get available(): boolean { return this.ext !== null; }
  get ms(): number | null { return this.lastMs; }

  begin(): void {
    if (!this.ext || this.active) return;
    const q = this.pool.pop() ?? this.gl.createQuery();
    if (!q) return;
    this.active = q;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
  }

  end(): void {
    if (!this.ext || !this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }

  poll(): number | null {
    if (!this.ext) return null;
    while (this.pending.length > 0) {
      const q = this.pending[0];
      if (!this.gl.getQueryParameter(q, this.gl.QUERY_RESULT_AVAILABLE)) break;
      const disjoint = this.gl.getParameter(this.ext.GPU_DISJOINT_EXT);
      if (!disjoint) {
        const ns = this.gl.getQueryParameter(q, this.gl.QUERY_RESULT) as number;
        this.lastMs = ns / 1e6;
      }
      this.pending.shift();
      this.pool.push(q);
    }
    return this.lastMs;
  }
}

export interface MessungOptions {
  gl: WebGL2RenderingContext;
  info: THREE.WebGLRenderer["info"];
  getSize: () => { w: number; h: number };
  getResFactor: () => number;
}

export class Messung {
  private readonly tracker: GlMemoryTracker;
  private readonly gpu: GpuTimer;
  private readonly info: THREE.WebGLRenderer["info"];
  private readonly getSize: () => { w: number; h: number };
  private readonly getResFactor: () => number;
  private readonly ring = new Float32Array(120);
  private ringN = 0;
  private ringI = 0;
  private lastFrame = 0;
  private lastOverlay = 0;
  private lastLog = 0;
  private readonly el: HTMLDivElement;
  private lastLine = "";
  readonly lines: string[] = [];
  readonly data: MessZeile[] = [];

  constructor(opts: MessungOptions) {
    this.info = opts.info;
    this.getSize = opts.getSize;
    this.getResFactor = opts.getResFactor;
    this.tracker = new GlMemoryTracker(opts.gl);
    this.gpu = new GpuTimer(opts.gl);
    this.el = document.createElement("div");
    this.el.id = "lf-messung";
    this.el.style.cssText =
      "position:fixed;left:8px;bottom:8px;z-index:45;pointer-events:none;max-width:calc(100vw - 16px);" +
      "padding:4px 7px;border-radius:6px;background:rgba(6,7,12,0.62);color:#d9e6df;" +
      "font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;touch-action:none;";
    document.body.appendChild(this.el);
    (window as unknown as { __lfMessung?: string[] }).__lfMessung = this.lines;
    (window as unknown as { __lfMessungDaten?: MessZeile[] }).__lfMessungDaten = this.data;
    (window as unknown as { __lfTexDump?: () => unknown }).__lfTexDump = () => this.tracker.dump();
    this.lastLog = performance.now();
    this.lastOverlay = performance.now();
    this.lastFrame = this.lastLog;
  }

  /** Vor dem Szenen-/Post-Render aufrufen (GPU-Timer). */
  beginGpu(): void { this.gpu.begin(); }
  endGpu(): void { this.gpu.end(); }

  /** Einmal je Frame nach dem Render aufrufen (nur im Messmodus). */
  tick(nowMs: number): void {
    const dt = nowMs - this.lastFrame;
    this.lastFrame = nowMs;
    if (dt > 0 && dt < 5000) {
      this.ring[this.ringI] = dt;
      this.ringI = (this.ringI + 1) % this.ring.length;
      if (this.ringN < this.ring.length) this.ringN++;
    }
    const gpuMs = this.gpu.poll();
    if (nowMs - this.lastOverlay >= 250) {
      this.lastOverlay = nowMs;
      const s = this.snapshot(nowMs, gpuMs);
      this.el.textContent = s.line;
    }
    if (nowMs - this.lastLog >= 5000) {
      this.lastLog = nowMs;
      const s = this.snapshot(nowMs, gpuMs);
      this.data.push(s);
      this.lines.push(s.line);
      this.lastLine = s.line;
    }
  }

  private snapshot(nowMs: number, gpuMs: number | null): MessZeile {
    const vals = Array.from(this.ring.subarray(0, this.ringN)).sort((a, b) => a - b);
    const p95 = percentile(vals, 0.95);
    const p99 = percentile(vals, 0.99);
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const fps = mean > 0 ? 1000 / mean : 0;
    const size = this.getSize();
    const rf = this.getResFactor();
    const r = this.info.render;
    const texMB = this.tracker.totalBytes / 1048576;
    const gpuStr = gpuMs === null ? "-" : gpuMs.toFixed(1);
    const res = `${size.w}x${size.h} (${rf.toFixed(2)})`;
    const line =
      `${fps.toFixed(1)} FPS  p95 ${p95.toFixed(1)}  p99 ${p99.toFixed(1)} ms  GPU ${gpuStr} ms\n` +
      `${res}  ${r.triangles} tris  ${r.calls} calls  tex ${texMB.toFixed(0)} MB`;
    return {
      t: Math.round(nowMs),
      fps: +fps.toFixed(1),
      p95: +p95.toFixed(1),
      p99: +p99.toFixed(1),
      gpuMs: gpuMs === null ? null : +gpuMs.toFixed(2),
      res,
      resFactor: +rf.toFixed(3),
      triangles: r.triangles,
      calls: r.calls,
      textures: this.info.memory.textures,
      textureMB: +texMB.toFixed(1),
      line,
    };
  }

  dispose(): void {
    this.el.remove();
  }
}
