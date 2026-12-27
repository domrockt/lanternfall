/**
 * v3-Tonengine für den 3D-Renderer (framework-frei, WebAudio).
 *
 * - Busse: Musik / Effekte / Umgebung -> Master -> Begrenzer -> Ausgang.
 * - Start erst nach der ersten Berührung (unlock), Suspend bei verstecktem Tab.
 * - Hintergrundladen: Kern-WAVs zuerst, dann Figuren/Mira/Umgebung/Musik in
 *   Häppchen (yield zwischen den Gruppen), kein Blockieren des Spielthreads.
 * - 4 Musikstufen (60 BPM, 32 s) taktgenau (Takt = 4 s) überblendet, Bossloop
 *   20 s, Ducking bei Boss/Level-up.
 * - Umgebungsloops (Wind, Tropfen, Knarren, Frösche/Insekten, Teich, Kapelle)
 *   mit Pegelzonen (Teich/Kapelle) + seltener ferner Glocke + Hall an der Kapelle.
 * - Figuren je Rig-Familie (3-4 Varianten, ±6 % Tonhöhe, Pan/Entfernung),
 *   Schwarmklang ab 6 Tieren, harte Stimmenobergrenze (Tablet 16).
 * - Mira: Schlammschritte, Mantel, leise quietschende Laterne.
 */
import { getSettings, onSettingsChanged } from "./settings";
import { SFX_CONFIG, SFX_KEYS } from "./mixing";
import {
  BOSS_BEAT_SEC, MAX_VOICES_TABLET, PITCH_RANGE, STAGE_BAR_SEC, STAGE_LOOP_SEC,
  busGain, duckGain, isSwarm, nextBoundary, panGain, pitchFactor, stageFor, voiceCapFor, voiceDecision,
} from "./tonMix";
import { getAmbient, onAmbientChanged } from "./tonSettings";
import {
  AMBIENT_FILES, AUDIO_BASE, CORE_SFX, CREATURE_FAMILIES, CREATURE_VARIANTS,
  MIRA_FILES, MUSIC_FILES, creatureFiles, familyForEnemyType, type CreatureFamily,
} from "./tonManifest";

export type Sfx3dId = keyof typeof SFX_KEYS;

export interface WorldViewLike {
  playerX?: number;
  playerZ?: number;
  time?: number;
  enemyCount?: () => number;
  x?: Float32Array;
  z?: Float32Array;
  type?: Uint8Array;
  hit?: Float32Array;
}

export interface BossViewLike {
  bossIds?: readonly string[];
  x?: Float32Array;
  z?: Float32Array;
  alive?: Uint8Array;
}

export interface Audio3dState {
  sfxPlayed: number;
  plays: Record<string, number>;
  musicTrack: "run" | "boss" | "none";
  musicStage: number;
  muted: boolean;
  failed: boolean;
  voices: number;
  maxVoices: number;
  voicePeak: number;
  unlocked: boolean;
  suspended: boolean;
  loaded: number;
  ambient: number;
  duck: number;
}

interface VoiceRec {
  id: string;
  priority: number;
  startedAt: number;
  source: AudioBufferSourceNode;
  gain: GainNode;
  pan: StereoPannerNode | null;
}

interface MusicRec {
  src: AudioBufferSourceNode;
  gain: GainNode;
  startAt: number;
  kind: "run" | "boss";
  stage: number;
}

interface AmbientRec {
  src: AudioBufferSourceNode;
  gain: GainNode;
}

// Pegel-Grundwerte der Busse (kalibriert auf -16 LUFS Gesamtmix, siehe ton-render-mix).
const MUSIC_BASE = 1.35;
const SFX_BASE = 1.0;
const AMBIENT_BASE = 0.85;

// Weltfeste Zonen (Meter), Koordinaten aus src/render3d/landmarks.ts.
const PONDS: readonly [number, number, number][] = [
  [70.0, 62.8, 1.75], [80.6, 63.0, 1.5], [75.6, 109.5, 1.95],
  [64.4, 109.6, 1.65], [92.8, 97.2, 1.6],
];
const CHAPELS: readonly [number, number][] = [[77.4, 72.2], [69.2, 116.4]];

const FAMILY_MOVE_INTERVAL: Record<string, number> = {
  rat: 1.5, bat: 1.7, crow: 2.3, toad: 2.7, skeleton: 2.4, bogzombie: 2.9, wisp: 2.2, moorqueen: 3.0,
};
const SWARM_FAMILIES = new Set<CreatureFamily>(["rat", "bat", "crow"]);

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

function yieldMain(): Promise<void> {
  // setTimeout(0): gibt den Main-Thread zwischen Ladehäppchen frei, ohne auf
  // seltene Idle-Slots zu warten (in dichten 3D-Szenen sonst sehr zäh).
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export class Audio3d {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private ambientBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private convolver: ConvolverNode | null = null;

  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly pendingLoads = new Map<string, Promise<AudioBuffer | null>>();
  private opusOk = true;
  private unlocked = false;
  private suspended = false;
  private failed = false;
  private readonly unlockWaiters: (() => void)[] = [];

  private muted = false;
  private sfxVolume = 0.8;
  private musicVolume = 0.55;
  private ambientVolume = 0.7;

  private readonly lastPlay = new Map<string, number>();
  private readonly counts: Record<string, number> = {};
  private sfxPlayed = 0;

  private readonly activeVoices: VoiceRec[] = [];
  private voiceCap = MAX_VOICES_TABLET;
  private voicePeak = 0;
  private rngState = 0x9e3779b9;

  private musicTrack: "run" | "boss" | "none" = "none";
  private musicKind: "run" | "boss" | null = null;
  private stageTarget: 1 | 2 | 3 | 4 = 1;
  private currentStage = 0;
  private runStartTime = 0;
  private levelupUntil = 0;
  private readonly musicNodes: MusicRec[] = [];

  private readonly ambientNodes = new Map<string, AmbientRec>();
  private ambientAccum = 0;
  private bellTimer = 32 + Math.random() * 20;
  private sceneState = "title";

  private scanAccum = 0;
  private readonly prevFamilyCount = new Map<string, number>();
  private readonly lastFamilyPos = new Map<string, { x: number; z: number }>();
  private readonly nextFamilyMove = new Map<string, number>();
  private readonly nextFamilyHurt = new Map<string, number>();
  private readonly nextFamilyDeath = new Map<string, number>();

  private lastPlayerX = 0;
  private lastPlayerZ = 0;
  private playerInit = false;
  private stepTimer = 0;
  private stepSide = 1;
  private cloakTimer = 2;
  private lanternTimer = 6 + Math.random() * 5;

  private queenAlive = false;
  private nextQueenCall = 0;

  private readonly creatureByFamily = new Map<string, Map<string, string[]>>();
  private readonly unsubSettings: () => void;
  private readonly unsubAmbient: () => void;
  private readonly unlockHandler: (() => void) | null = null;
  private readonly visHandler: (() => void) | null = null;

  constructor() {
    try {
      const o = getSettings();
      this.muted = o.muted;
      this.sfxVolume = o.sfx;
      this.musicVolume = o.music;
    } catch { /* Node/Tests: Defaults */ }
    this.ambientVolume = getAmbient();
    this.unsubSettings = onSettingsChanged((n) => {
      this.muted = n.muted;
      this.sfxVolume = n.sfx;
      this.musicVolume = n.music;
      if (!n.muted) {
        this.ensureAmbient();
        this.ensureMusic();
      }
      this.applyMix(true);
    });
    this.unsubAmbient = onAmbientChanged((v) => {
      this.ambientVolume = v;
      this.applyMix(true);
    });
    for (const fam of CREATURE_FAMILIES) {
      const kinds = new Map<string, string[]>();
      for (const { kind } of CREATURE_VARIANTS[fam] ?? []) {
        kinds.set(kind, creatureFiles(fam).filter((f) => f.includes(`_${kind}_`)));
      }
      this.creatureByFamily.set(fam, kinds);
    }
    this.initContext();
    this.installListeners();
    void this.startBackgroundLoad();
  }

  private rand(): number {
    // xorshift32: schnell, deterministisch genug für Variation (±6 %, Pan)
    let s = this.rngState | 0;
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    this.rngState = s | 0;
    return ((s >>> 0) % 1_000_003) / 1_000_003;
  }

  private randRange(a: number, b: number): number {
    return a + (b - a) * this.rand();
  }

  private pick<T>(arr: readonly T[]): T | null {
    if (!arr.length) return null;
    return arr[Math.floor(this.rand() * arr.length) % arr.length] ?? null;
  }

  private initContext(): void {
    const g = globalThis as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const AC = g.AudioContext ?? g.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC({ latencyHint: "interactive" });
      this.ctx = ctx;
      try {
        const probe = typeof document !== "undefined" ? document.createElement("audio") : null;
        this.opusOk = !probe || probe.canPlayType('audio/ogg; codecs="opus"') !== "";
      } catch { this.opusOk = true; }
      const master = ctx.createGain();
      master.gain.value = 1;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -4;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.25;
      master.connect(limiter);
      limiter.connect(ctx.destination);
      this.master = master;
      this.limiter = limiter;
      const musicBus = ctx.createGain();
      const sfxBus = ctx.createGain();
      const ambientBus = ctx.createGain();
      musicBus.connect(master);
      sfxBus.connect(master);
      ambientBus.connect(master);
      this.musicBus = musicBus;
      this.sfxBus = sfxBus;
      this.ambientBus = ambientBus;
      // Eigene Raumantwort für hohlen Kapellen-Hall auf den Effektbus.
      const convolver = ctx.createConvolver();
      convolver.buffer = this.makeImpulse(ctx, 2.8, 0x51a7);
      const send = ctx.createGain();
      send.gain.value = 0;
      send.connect(convolver);
      convolver.connect(sfxBus);
      this.convolver = convolver;
      this.reverbSend = send;
      this.applyMix(true);
    } catch {
      this.ctx = null;
      if (typeof window !== "undefined") this.failed = true;
    }
  }

  private makeImpulse(ctx: AudioContext, seconds: number, seed: number): AudioBuffer {
    const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    let s = seed | 0;
    const next = (): number => {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      return ((s >>> 0) % 2_000_003) / 1_000_003 * 2 - 1;
    };
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        const n = next();
        lp += (n - lp) * 0.28; // weich, hohl
        const env = Math.exp(-t * 6.9 / seconds) * Math.min(1, t / 0.012);
        d[i] = lp * env * 0.55;
      }
    }
    return buf;
  }

  private installListeners(): void {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const unlock = (): void => { void this.unlock(); };
    for (const ev of ["pointerdown", "touchstart", "mousedown", "keydown"]) {
      window.addEventListener(ev, unlock, { capture: true, passive: true });
    }
    const vis = (): void => {
      if (!this.ctx) return;
      if (document.hidden) {
        this.suspended = true;
        void this.ctx.suspend().catch(() => {});
      } else {
        this.suspended = false;
        if (this.unlocked) void this.ctx.resume().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", vis);
    (this as unknown as { _unlock?: () => void })._unlock = unlock;
    (this as unknown as { _vis?: () => void })._vis = vis;
  }

  /** App/Canvas im Hintergrund: Audio-Kontext anhalten. */
  suspend(): void {
    this.suspended = true;
    if (this.ctx) void this.ctx.suspend().catch(() => {});
  }

  /** Zurueck im Vordergrund: Audio-Kontext fortsetzen. */
  resume(): void {
    this.suspended = false;
    if (this.ctx && this.unlocked) void this.ctx.resume().catch(() => {});
  }

  private async unlock(): Promise<void> {
    if (!this.ctx) return;
    const first = !this.unlocked;
    this.unlocked = true;
    if (first) {
      const waiters = this.unlockWaiters.splice(0);
      for (const w of waiters) w();
    }
    try {
      if (this.ctx.state !== "running") await this.ctx.resume();
    } catch { /* Autoplay verweigert: nächster Gestus versucht es erneut */ }
    this.ensureAmbient();
    this.ensureMusic();
    this.applyMix(true);
  }

  // ── Laden ────────────────────────────────────────────────────────────────
  private async loadFile(file: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(file);
    if (cached) return cached;
    const pending = this.pendingLoads.get(file);
    if (pending) return pending;
    const ctx = this.ctx;
    if (!ctx) return null;
    if (file.endsWith(".ogg") && !this.opusOk) return null;
    const p = (async () => {
      try {
        const res = await fetch(`${AUDIO_BASE}${file}`);
        if (!res.ok) return null;
        const ab = await res.arrayBuffer();
        const buf = await ctx.decodeAudioData(ab);
        this.buffers.set(file, buf);
        return buf;
      } catch {
        return null;
      } finally {
        this.pendingLoads.delete(file);
      }
    })();
    this.pendingLoads.set(file, p);
    return p;
  }

  private async loadBatch(files: readonly string[], concurrency: number): Promise<void> {
    let idx = 0;
    const worker = async (): Promise<void> => {
      for (;;) {
        const i = idx++;
        if (i >= files.length) return;
        await this.loadFile(files[i]!);
        if (i % 2 === 1) await yieldMain();
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, concurrency) }, () => worker()));
  }

  private async startBackgroundLoad(): Promise<void> {
    if (!this.ctx) return;
    // 1) Kern-SFX zuerst (kleine WAVs, damit Treffer/Waffen sofort da sind).
    await this.loadBatch(Object.values(CORE_SFX).map((k) => `${k}.wav`), 4);
    this.ensureAmbient();
    this.ensureMusic();
    await yieldMain();
    // Rest erst nach der ersten Berührung im Hintergrund laden: kein Boot-/
    // Titel-Ruckler, keine Requests solange niemand das Spiel berührt hat.
    if (!this.unlocked) {
      await new Promise<void>((resolve) => {
        if (this.unlocked) resolve();
        else this.unlockWaiters.push(resolve);
      });
    }
    await yieldMain();
    // 2) Figuren + Mira
    const creatures: string[] = [];
    for (const fam of CREATURE_FAMILIES) creatures.push(...creatureFiles(fam));
    const mira = [...MIRA_FILES.step, ...MIRA_FILES.cloak, ...MIRA_FILES.lantern];
    await this.loadBatch([...mira, ...creatures], 3);
    this.ensureAmbient();
    await yieldMain();
    // 3) Umgebung
    await this.loadBatch([
      AMBIENT_FILES.wind, AMBIENT_FILES.drip, AMBIENT_FILES.creak, AMBIENT_FILES.frogs,
      AMBIENT_FILES.pond, AMBIENT_FILES.chapel, ...AMBIENT_FILES.bell,
    ], 2);
    this.ensureAmbient();
    await yieldMain();
    // 4) Musik
    await this.loadBatch(Object.values(MUSIC_FILES), 1);
    this.ensureMusic();
    this.applyMix(true);
  }

  // ── Mischen ──────────────────────────────────────────────────────────────
  private setParam(param: AudioParam, value: number, now: number, tau = 0.06): void {
    try { param.setTargetAtTime(value, now, tau); } catch { param.value = value; }
  }

  private applyMix(immediate = false): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const muted = this.muted;
    const duck = duckGain(now, { boss: this.musicTrack === "boss", levelupUntil: this.levelupUntil });
    if (this.master) {
      if (immediate) this.master.gain.value = muted ? 0 : 1;
      else this.setParam(this.master.gain, muted ? 0 : 1, now, 0.05);
    }
    if (this.musicBus) this.setParam(this.musicBus.gain, muted ? 0 : busGain(this.musicVolume, MUSIC_BASE, false) * duck, now, 0.08);
    if (this.sfxBus) this.setParam(this.sfxBus.gain, muted ? 0 : busGain(this.sfxVolume, SFX_BASE, false), now, 0.05);
    if (this.ambientBus) this.setParam(this.ambientBus.gain, muted ? 0 : busGain(this.ambientVolume, AMBIENT_BASE, false), now, 0.1);
  }

  // ── Stimmen-Budget ───────────────────────────────────────────────────────
  private countActive(id: string): number {
    let n = 0;
    for (const v of this.activeVoices) if (v.id === id) n++;
    return n;
  }

  private evictVoice(priority: number): boolean {
    let idx = -1;
    for (let i = 0; i < this.activeVoices.length; i++) {
      const v = this.activeVoices[i]!;
      if (v.priority >= priority) continue;
      if (idx < 0 || v.startedAt < this.activeVoices[idx]!.startedAt) idx = i;
    }
    if (idx < 0) return false;
    const victim = this.activeVoices[idx]!;
    try { victim.source.onended = null; victim.source.stop(); } catch { /* schon vorbei */ }
    try { victim.source.disconnect(); victim.gain.disconnect(); victim.pan?.disconnect(); } catch { /* egal */ }
    this.activeVoices.splice(idx, 1);
    return true;
  }

  private startBuffer(
    file: string, opts: {
      id: string; gain: number; pan?: number; pitch?: number; priority: number;
      bus?: "sfx" | "ambient"; delay?: number; offset?: number;
    },
  ): boolean {
    const ctx = this.ctx;
    const buf = this.buffers.get(file);
    if (!ctx || !buf || !this.unlocked) return false;
    const priority = opts.priority;
    const hasLower = this.activeVoices.some((v) => v.priority < priority);
    const decision = voiceDecision(this.activeVoices.length, this.voiceCap, priority, hasLower);
    if (decision === "drop") return false;
    if (decision === "evict") {
      if (!this.evictVoice(priority)) return false;
    }
    const bus = opts.bus === "ambient" ? this.ambientBus : this.sfxBus;
    if (!bus) return false;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = opts.pitch ?? pitchFactor(this.rand());
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, opts.gain);
      src.connect(gain);
      let pan: StereoPannerNode | null = null;
      if (typeof ctx.createStereoPanner === "function") {
        pan = ctx.createStereoPanner();
        pan.pan.value = Math.max(-1, Math.min(1, opts.pan ?? 0));
        gain.connect(pan);
        pan.connect(bus);
        if (opts.bus !== "ambient" && this.reverbSend) pan.connect(this.reverbSend);
      } else {
        gain.connect(bus);
        if (opts.bus !== "ambient" && this.reverbSend) gain.connect(this.reverbSend);
      }
      const rec: VoiceRec = {
        id: opts.id, priority, startedAt: ctx.currentTime, source: src, gain, pan,
      };
      this.activeVoices.push(rec);
      this.voicePeak = Math.max(this.voicePeak, this.activeVoices.length);
      src.onended = () => {
        const i = this.activeVoices.indexOf(rec);
        if (i >= 0) this.activeVoices.splice(i, 1);
        try { src.disconnect(); gain.disconnect(); pan?.disconnect(); } catch { /* egal */ }
      };
      const when = ctx.currentTime + Math.max(0, opts.delay ?? 0);
      src.start(when, Math.max(0, opts.offset ?? 0));
      return true;
    } catch {
      return false;
    }
  }

  // ── Kern-SFX (bestehende Aufrufer) ───────────────────────────────────────
  /** Spielt einen SFX-Key (z. B. "hit", "levelup", "ember"). */
  play(id: string, nowMs = performance.now()): boolean {
    if (this.muted || this.failed) return false;
    if (this.sfxVolume <= 0) return false;
    const cfg = SFX_CONFIG[id];
    const file = CORE_SFX[id];
    if (!cfg || !file) return false;
    if (!this.unlocked || !this.ctx) return false;
    const now = nowMs / 1000;
    const last = this.lastPlay.get(id) ?? -Infinity;
    if (now - last < cfg.cooldown) return false;
    if (this.countActive(id) >= cfg.maxVoices) return false;
    if (!this.buffers.has(`${file}.wav`)) return false;
    const ok = this.startBuffer(`${file}.wav`, {
      id, gain: cfg.volume, priority: cfg.priority, pan: this.randRange(-0.08, 0.08),
      pitch: pitchFactor(this.rand()),
    });
    if (!ok) return false;
    this.lastPlay.set(id, now);
    this.sfxPlayed++;
    this.counts[id] = (this.counts[id] ?? 0) + 1;
    if (id === "levelup" || id === "evolution") {
      this.levelupUntil = this.ctx.currentTime + (id === "levelup" ? 0.9 : 1.1);
      this.applyMix();
    }
    return true;
  }

  // ── Musik ────────────────────────────────────────────────────────────────
  private musicFileForStage(stage: number): string {
    return stage <= 1 ? MUSIC_FILES.stage1 : stage === 2 ? MUSIC_FILES.stage2 : stage === 3 ? MUSIC_FILES.stage3 : MUSIC_FILES.stage4;
  }

  private fadeOutMusic(rec: MusicRec, at: number, dur: number): void {
    try {
      if (rec.startAt > at) {
        // noch nicht gestartet: Start abbestellen
        rec.gain.gain.cancelScheduledValues(0);
        rec.gain.gain.setValueAtTime(0, at);
        rec.src.stop(rec.startAt + 0.02);
        return;
      }
      const g = rec.gain.gain;
      if (typeof g.cancelAndHoldAtTime === "function") g.cancelAndHoldAtTime(at);
      else { g.cancelScheduledValues(at); g.setValueAtTime(g.value, at); }
      g.linearRampToValueAtTime(0, at + dur);
      rec.src.stop(at + dur + 0.08);
    } catch { /* bereits gestoppt */ }
  }

  private startMusicRec(file: string, kind: "run" | "boss", stage: number, at: number, offset: number, fadeIn: number): MusicRec | null {
    const ctx = this.ctx;
    const buf = this.buffers.get(file);
    const bus = this.musicBus;
    if (!ctx || !buf || !bus) return null;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = buf.duration;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(1, at + fadeIn);
      src.connect(gain);
      gain.connect(bus);
      const off = buf.duration > 0 ? ((offset % buf.duration) + buf.duration) % buf.duration : 0;
      src.start(at, off);
      const rec: MusicRec = { src, gain, startAt: at, kind, stage };
      src.onended = () => {
        const i = this.musicNodes.indexOf(rec);
        if (i >= 0) this.musicNodes.splice(i, 1);
        try { src.disconnect(); gain.disconnect(); } catch { /* egal */ }
      };
      this.musicNodes.push(rec);
      return rec;
    } catch {
      return null;
    }
  }

  private ensureMusic(): void {
    const ctx = this.ctx;
    if (!ctx || !this.unlocked || this.muted) return;
    const track = this.musicTrack;
    if (track === "none") return;
    if (this.musicNodes.length > 0) return;
    const now = ctx.currentTime;
    if (track === "boss") {
      if (!this.buffers.has(MUSIC_FILES.boss)) return;
      this.startMusicRec(MUSIC_FILES.boss, "boss", 0, now, 0, 0.6);
      this.musicKind = "boss";
      this.currentStage = 0;
      return;
    }
    const stage = this.stageTarget;
    const file = this.musicFileForStage(stage);
    if (!this.buffers.has(file)) return;
    if (this.runStartTime <= 0) this.runStartTime = now;
    const offset = ((now - this.runStartTime) % STAGE_LOOP_SEC + STAGE_LOOP_SEC) % STAGE_LOOP_SEC;
    this.startMusicRec(file, "run", stage, now, offset, 0.8);
    this.musicKind = "run";
    this.currentStage = stage;
  }

  /** Musik-Loop wechseln ("run" | "boss" | "none"). */
  setMusic(track: "run" | "boss" | "none"): void {
    if (track === this.musicTrack && track !== "none") {
      this.applyMix();
      return;
    }
    const ctx = this.ctx;
    const now = ctx ? ctx.currentTime : 0;
    this.musicTrack = track;
    if (track === "none") {
      if (ctx) for (const rec of [...this.musicNodes]) this.fadeOutMusic(rec, now, 0.5);
      this.musicKind = null;
      this.currentStage = 0;
      return;
    }
    if (!ctx || !this.unlocked || this.muted) return;
    // Falls noch nichts läuft (z. B. Musik lädt noch): ensureMusic übernimmt.
    if (this.musicNodes.length === 0) {
      this.ensureMusic();
      this.applyMix();
      return;
    }
    if (track === "boss") {
      if (!this.buffers.has(MUSIC_FILES.boss)) return;
      const at = nextBoundary(now, 0, BOSS_BEAT_SEC);
      for (const rec of [...this.musicNodes]) this.fadeOutMusic(rec, at, 0.7);
      this.startMusicRec(MUSIC_FILES.boss, "boss", 0, at, 0, 0.5);
      this.musicKind = "boss";
      this.currentStage = 0;
      return;
    }
    // track === "run"
    const stage = this.stageTarget;
    const file = this.musicFileForStage(stage);
    if (!this.buffers.has(file)) return;
    if (this.runStartTime <= 0) this.runStartTime = now;
    const at = nextBoundary(now, this.runStartTime, 1);
    const offset = ((at - this.runStartTime) % STAGE_LOOP_SEC + STAGE_LOOP_SEC) % STAGE_LOOP_SEC;
    for (const rec of [...this.musicNodes]) this.fadeOutMusic(rec, at, 0.8);
    this.startMusicRec(file, "run", stage, at, offset, 0.8);
    this.musicKind = "run";
    this.currentStage = stage;
  }

  private updateMusic(dt: number, enemyCount: number, timeSec: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (this.musicTrack === "none") {
      this.musicKind = null;
      return;
    }
    if (this.muted) return;
    this.ensureMusic();
    if (this.musicTrack !== "run" || this.musicKind !== "run") return;
    const desired = stageFor(enemyCount, timeSec / 60);
    if (desired !== this.stageTarget) {
      const file = this.musicFileForStage(desired);
      if (!this.buffers.has(file)) return;
      if (this.runStartTime <= 0) this.runStartTime = now;
      let at = nextBoundary(now, this.runStartTime, STAGE_BAR_SEC);
      if (at - now < 0.06) at += STAGE_BAR_SEC;
      const offset = ((at - this.runStartTime) % STAGE_LOOP_SEC + STAGE_LOOP_SEC) % STAGE_LOOP_SEC;
      for (const rec of [...this.musicNodes]) {
        if (rec.kind === "run") this.fadeOutMusic(rec, at, 1.4);
      }
      this.startMusicRec(file, "run", desired, at, offset, 1.4);
      this.stageTarget = desired;
      this.currentStage = desired;
    }
  }

  // ── Umgebung ─────────────────────────────────────────────────────────────
  private ensureAmbient(): void {
    const ctx = this.ctx;
    const bus = this.ambientBus;
    if (!ctx || !bus || !this.unlocked) return;
    const loops: [string, string][] = [
      ["wind", AMBIENT_FILES.wind], ["drip", AMBIENT_FILES.drip], ["creak", AMBIENT_FILES.creak],
      ["frogs", AMBIENT_FILES.frogs], ["pond", AMBIENT_FILES.pond], ["chapel", AMBIENT_FILES.chapel],
    ];
    for (const [key, file] of loops) {
      if (this.ambientNodes.has(key)) continue;
      const buf = this.buffers.get(file);
      if (!buf) continue;
      try {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.loopStart = 0;
        src.loopEnd = buf.duration;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        src.connect(gain);
        gain.connect(bus);
        const off = (this.rand() * 0.5 * buf.duration) % buf.duration;
        src.start(ctx.currentTime, off);
        this.ambientNodes.set(key, { src, gain });
      } catch { /* egal */ }
    }
  }

  private zoneFactors(px: number, pz: number): { pond: number; chapel: number } {
    let pond = 0;
    for (const [x, z, r] of PONDS) {
      const d = Math.hypot(px - x, pz - z) - r;
      pond = Math.max(pond, 1 - clamp01(Math.max(0, d) / 7));
    }
    let chapel = 0;
    for (const [x, z] of CHAPELS) {
      const d = Math.hypot(px - x, pz - z);
      chapel = Math.max(chapel, 1 - clamp01(d / 12));
    }
    return { pond: clamp01(pond), chapel: clamp01(chapel) };
  }

  private updateAmbient(dt: number, px: number, pz: number, state: string): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.ensureAmbient();
    const { pond, chapel } = this.zoneFactors(px, pz);
    if (this.reverbSend) {
      const wet = 0.5 * chapel;
      this.setParam(this.reverbSend.gain, wet, ctx.currentTime, 0.5);
    }
    this.ambientAccum += dt;
    if (this.ambientAccum >= 0.25) {
      this.ambientAccum = 0;
      const now = ctx.currentTime;
      const sf = state === "run" ? 1 : state === "title" ? 0.55 : state === "pause" ? 0.6 : 0.2;
      const targets: Record<string, number> = {
        wind: 0.8 * sf,
        drip: 0.55 * sf,
        creak: 0.5 * sf,
        frogs: 0.38 * sf,
        pond: 0.8 * pond * sf,
        chapel: 0.75 * chapel * sf,
      };
      for (const [key, rec] of this.ambientNodes) {
        const target = targets[key] ?? 0;
        this.setParam(rec.gain.gain, target, now, 0.6);
      }
    }
    // Seltene ferne Glocke (nur im Lauf, mit großen Abständen)
    if (state === "run") {
      this.bellTimer -= dt;
      if (this.bellTimer <= 0) {
        const file = this.pick(AMBIENT_FILES.bell);
        if (file) {
          this.startBuffer(file, {
            id: "bell_far", gain: 0.75, pan: this.randRange(-0.8, 0.8),
            pitch: this.randRange(0.97, 1.03), priority: 1, bus: "ambient",
          });
        }
        this.bellTimer = this.randRange(42, 88);
      }
    }
  }

  // ── Figuren + Mira ───────────────────────────────────────────────────────
  private playCreature(family: CreatureFamily, kind: string, gain: number, pan: number, priority: number): boolean {
    const kinds = this.creatureByFamily.get(family);
    const files = kinds?.get(kind);
    const file = files ? this.pick(files) : null;
    if (!file) return false;
    const ok = this.startBuffer(file, {
      id: `${family}_${kind}`, gain, pan, pitch: pitchFactor(this.rand()), priority,
    });
    if (ok) {
      this.sfxPlayed++;
      const k = `creature:${family}:${kind}`;
      this.counts[k] = (this.counts[k] ?? 0) + 1;
    }
    return ok;
  }

  private scanEnemies(view: WorldViewLike | undefined, bossView: BossViewLike | undefined, px: number, pz: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const count = Math.max(0, Math.floor(view?.enemyCount?.() ?? 0));
    const xs = view?.x;
    const zs = view?.z;
    const types = view?.type;
    const hits = view?.hit;
    const stats = new Map<string, { count: number; nd: number; nx: number; nz: number; hit: boolean }>();
    const n = xs && zs && types ? Math.min(count, xs.length, zs.length, types.length) : 0;
    for (let i = 0; i < n; i++) {
      const fam = familyForEnemyType(types![i]!);
      const x = xs![i]!;
      const z = zs![i]!;
      const d = Math.hypot(x - px, z - pz);
      let st = stats.get(fam);
      if (!st) { st = { count: 0, nd: Infinity, nx: x, nz: z, hit: false }; stats.set(fam, st); }
      st.count++;
      if (d < st.nd) { st.nd = d; st.nx = x; st.nz = z; }
      if (hits && hits[i]! > 0.5 && d < 18 && !st.hit) st.hit = true;
    }
    for (const fam of CREATURE_FAMILIES) {
      if (fam === "moorqueen") continue;
      const st = stats.get(fam) ?? { count: 0, nd: Infinity, nx: px, nz: pz, hit: false };
      const prev = this.prevFamilyCount.get(fam) ?? st.count;
      const lastPos = this.lastFamilyPos.get(fam);
      if (st.count > 0) this.lastFamilyPos.set(fam, { x: st.nx, z: st.nz });
      // Treffer (hurt) für nahe Gegner
      if (st.hit && now >= (this.nextFamilyHurt.get(fam) ?? 0)) {
        const pg = panGain(st.nx - px, st.nz - pz, 24);
        if (pg.gain > 0.02) {
          this.playCreature(fam, "hurt", 0.75 * pg.gain, pg.pan, 2);
          this.nextFamilyHurt.set(fam, now + 0.4);
        }
      }
      // Tod: Anzahl gesunken
      if (prev > st.count) {
        const deaths = prev - st.count;
        const pos = lastPos ?? { x: st.nx, z: st.nz };
        const pg = panGain(pos.x - px, pos.z - pz, 26);
        if (pg.gain > 0.02 && now >= (this.nextFamilyDeath.get(fam) ?? 0)) {
          if (isSwarm(st.count) || deaths >= 3) {
            this.playCreature(fam, "death", 0.45, this.randRange(-0.6, 0.6), 2);
            this.nextFamilyDeath.set(fam, now + 0.9);
          } else {
            this.playCreature(fam, "death", 0.85 * pg.gain, pg.pan, 2);
            this.nextFamilyDeath.set(fam, now + 0.25);
          }
        }
      }
      this.prevFamilyCount.set(fam, st.count);
      // Lauf-/Präsenzgeräusche
      if (st.count > 0 && now >= (this.nextFamilyMove.get(fam) ?? 0)) {
        const interval = FAMILY_MOVE_INTERVAL[fam] ?? 2.5;
        if (isSwarm(st.count) || SWARM_FAMILIES.has(fam)) {
          this.playCreature(fam, "move", st.count >= 12 ? 0.32 : 0.45, this.randRange(-0.7, 0.7), 1);
          this.nextFamilyMove.set(fam, now + interval * this.randRange(0.55, 0.95));
        } else {
          const pg = panGain(st.nx - px, st.nz - pz, 26);
          if (pg.gain > 0.02) this.playCreature(fam, "move", 0.8 * pg.gain, pg.pan, 1);
          this.nextFamilyMove.set(fam, now + interval * this.randRange(0.75, 1.35));
        }
      } else if (st.count === 0) {
        this.nextFamilyMove.set(fam, Math.max(this.nextFamilyMove.get(fam) ?? 0, now + 0.4));
      }
    }
    // Moorkönigin: Auftritt, Ruf, Tod
    if (bossView?.bossIds && bossView.alive && bossView.x && bossView.z) {
      let alive = false;
      let bx = px;
      let bz = pz;
      for (let i = 0; i < bossView.bossIds.length; i++) {
        if (bossView.bossIds[i] === "moor_queen" && bossView.alive[i]) {
          alive = true;
          bx = bossView.x[i] ?? px;
          bz = bossView.z[i] ?? pz;
          break;
        }
      }
      const pg = panGain(bx - px, bz - pz, 30);
      if (alive && !this.queenAlive) {
        this.queenAlive = true;
        this.playCreature("moorqueen", "appear", 0.95, pg.pan, 3);
        this.nextQueenCall = now + this.randRange(5, 8);
      } else if (alive && this.queenAlive && now >= this.nextQueenCall) {
        this.playCreature("moorqueen", "call", 0.75 * Math.max(0.35, pg.gain), pg.pan, 2);
        this.nextQueenCall = now + this.randRange(7, 11);
      } else if (!alive && this.queenAlive) {
        this.queenAlive = false;
        this.playCreature("moorqueen", "death", 1.0, pg.pan, 3);
      }
    } else if (this.queenAlive) {
      this.queenAlive = false;
    }
  }

  private updateMira(dt: number, state: string, px: number, pz: number): void {
    if (!this.playerInit) {
      this.playerInit = true;
      this.lastPlayerX = px;
      this.lastPlayerZ = pz;
      return;
    }
    const moved = Math.hypot(px - this.lastPlayerX, pz - this.lastPlayerZ);
    this.lastPlayerX = px;
    this.lastPlayerZ = pz;
    if (state !== "run") return;
    const moving = moved > 0.002;
    if (moving) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        const file = this.pick(MIRA_FILES.step);
        if (file) {
          this.stepSide = -this.stepSide;
          if (this.startBuffer(file, {
            id: "mira_step", gain: 0.62, pan: this.stepSide * 0.14,
            pitch: pitchFactor(this.rand()), priority: 1,
          })) {
            this.sfxPlayed++;
            this.counts.mira_step = (this.counts.mira_step ?? 0) + 1;
          }
        }
        this.stepTimer = this.randRange(0.48, 0.58);
      }
      this.cloakTimer -= dt;
      if (this.cloakTimer <= 0) {
        const file = this.pick(MIRA_FILES.cloak);
        if (file) {
          this.startBuffer(file, {
            id: "mira_cloak", gain: 0.38, pan: this.randRange(-0.2, 0.2),
            pitch: pitchFactor(this.rand()), priority: 1,
          });
        }
        this.cloakTimer = this.randRange(3.2, 6.0);
      }
    } else if (this.stepTimer < 0.15) {
      this.stepTimer = 0.15;
    }
    this.lanternTimer -= dt;
    if (this.lanternTimer <= 0) {
      const file = this.pick(MIRA_FILES.lantern);
      if (file) {
        this.startBuffer(file, {
          id: "mira_lantern", gain: 0.42, pan: this.randRange(-0.12, 0.12),
          pitch: pitchFactor(this.rand()), priority: 1,
        });
      }
      this.lanternTimer = this.randRange(9, 17);
    }
  }

  /** Wird einmal je Frame aus dem GameFlow aufgerufen (Welt-/Figuren-/Musiklogik). */
  updateWorld(dt: number, state: string, view?: WorldViewLike, bossView?: BossViewLike): void {
    if (!this.ctx) return;
    const step = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
    this.sceneState = state;
    const px = Number.isFinite(view?.playerX) ? view!.playerX! : 0;
    const pz = Number.isFinite(view?.playerZ) ? view!.playerZ! : 0;
    this.updateAmbient(step, px, pz, state);
    this.updateMira(step, state, px, pz);
    if (state === "run") {
      this.scanAccum += step;
      if (this.scanAccum >= 0.18) {
        this.scanAccum = 0;
        this.scanEnemies(view, bossView, px, pz);
      }
    } else if (state !== "pause") {
      this.scanAccum = 0;
      this.prevFamilyCount.clear();
      this.queenAlive = false;
    }
    const enemyCount = Math.max(0, Math.floor(view?.enemyCount?.() ?? 0));
    const timeSec = Number.isFinite(view?.time) ? view!.time! : 0;
    this.updateMusic(step, enemyCount, timeSec);
    this.applyMix();
  }

  state(): Audio3dState {
    const ctx = this.ctx;
    const now = ctx ? ctx.currentTime : 0;
    const duck = duckGain(now, { boss: this.musicTrack === "boss", levelupUntil: this.levelupUntil });
    return {
      sfxPlayed: this.sfxPlayed,
      plays: { ...this.counts },
      musicTrack: this.musicTrack,
      musicStage: this.musicTrack === "run" ? this.stageTarget : 0,
      muted: this.muted,
      failed: this.failed,
      voices: this.activeVoices.length,
      maxVoices: this.voiceCap,
      voicePeak: this.voicePeak,
      unlocked: this.unlocked,
      suspended: this.suspended,
      loaded: this.buffers.size,
      ambient: this.ambientVolume,
      duck,
    };
  }

  /** Setzt die Stimmenobergrenze (Tablet 16 / Desktop 24). */
  setVoiceProfile(profile: "tablet" | "desktop"): void {
    this.voiceCap = voiceCapFor(profile);
  }

  setAmbientVolume(v: number): void {
    this.ambientVolume = clamp01(v);
    this.applyMix(true);
  }

  dispose(): void {
    this.unsubSettings();
    this.unsubAmbient();
    if (typeof window !== "undefined") {
      const u = (this as unknown as { _unlock?: () => void })._unlock;
      if (u) for (const ev of ["pointerdown", "touchstart", "mousedown", "keydown"]) window.removeEventListener(ev, u, true);
    }
    if (typeof document !== "undefined") {
      const v = (this as unknown as { _vis?: () => void })._vis;
      if (v) document.removeEventListener("visibilitychange", v);
    }
    try { void this.ctx?.close(); } catch { /* egal */ }
    this.ctx = null;
  }
}

export { PITCH_RANGE };
