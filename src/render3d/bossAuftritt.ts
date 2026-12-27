/**
 * K448 (ANIMATION): Boss-Auftritt, Ankuendigung und Tod in Stufen.
 *
 * Reine Zeit-/Phasenlogik (three-frei testbar) + dunkle Bodenzeichen
 * (Riss/Schatten) fuer die 3D-Bossfiguren. Kein leuchtender Ring, kein
 * Symbol: der Riss ist eine dunkle, unregelmaessige DataTexture auf dem
 * Boden und zeigt waehrend des Ausholens die Trefferflaeche.
 */
import * as THREE from "three";
import { heightNearest } from "./worldfield";

/** Auftritt der 3 Bosse aus K448 (Moorkoenigin, Knochenfuerst, Hohler Koenig). */
export const BOSS_INTRO_TARGETS: readonly number[] = [0, 1, 5];
/** Dauer des Auftritts in s (K448 Auftrag: 2,4 s in 4 Stufen). */
export const BOSS_INTRO_S = 2.4;
/** Schlagdauer nach dem Ausholen (Vorgabe 0,12 bis 0,2 s). */
export const BOSS_STRIKE_S = 0.15;
/** Erholung nach dem Schlag, in der man zuschlagen kann (Vorgabe 0,5 s). */
export const BOSS_RECOVER_S = 0.5;
/** Ausholzeit-Grenzen (Auftrag: 0,7 bis 0,9 s). */
export const BOSS_WINDUP_MIN_S = 0.7;
export const BOSS_WINDUP_MAX_S = 0.9;
/** Tod in Stufen: 2,2 s (Knie, Fall, Zerfall zu Asche). */
export const BOSS_TOD_S = 2.2;
export const BOSS_TOD_KNIE_S = 0.6;
export const BOSS_TOD_FALL_S = 1.3;

/** Boss-Farben (K448): kein Rosa. Werte sRGB 0..255 + Hex fuer Materialien. */
export interface BossFarbe {
  hex: number;
  rgb: readonly [number, number, number];
}
export const BOSS_FARBEN: Record<string, BossFarbe> = {
  // Krankes, dunkles Sumpfgruen.
  moor_queen: { hex: 0x3f5a1e, rgb: [63, 90, 30] },
  // Kaltes Knochenweiss-Blau.
  bone_lord: { hex: 0xa8c4d8, rgb: [168, 196, 216] },
  // Mattes Altgold, fast erloschen.
  hollow_king: { hex: 0x8a7432, rgb: [138, 116, 50] },
};
export const BOSS_FARBE_STANDARD: BossFarbe = { hex: 0x6f7d82, rgb: [111, 125, 130] };

export function bossFarbe(id: string): BossFarbe {
  return BOSS_FARBEN[id] ?? BOSS_FARBE_STANDARD;
}

export function bossHatAuftritt(index: number): boolean {
  return BOSS_INTRO_TARGETS.includes(index);
}

/** Wirksame Ausholzeit: fuer die K448-Bosse auf 0,6..0,9 s geklemmt. */
export function bossAusholS(index: number, telegraph: number): number {
  if (!bossHatAuftritt(index)) return telegraph;
  const t = Number.isFinite(telegraph) ? telegraph : BOSS_WINDUP_MIN_S;
  return Math.max(BOSS_WINDUP_MIN_S, Math.min(BOSS_WINDUP_MAX_S, t));
}

export interface BossAngriffPhase {
  phase: "windup" | "strike" | "recover" | "none";
  /** Fortschritt 0..1 innerhalb der Phase. */
  u: number;
}

/** Phasen des angekuendigten Angriffs (Ausholen -> Schlag -> Erholung). */
export function bossAngriffPhase(
  elapsed: number,
  windup: number,
  strike: number,
  recover: number,
): BossAngriffPhase {
  if (!(elapsed >= 0) || !(windup > 0)) return { phase: "none", u: 0 };
  if (elapsed < windup) return { phase: "windup", u: Math.max(0, Math.min(1, elapsed / windup)) };
  if (elapsed < windup + strike) {
    return { phase: "strike", u: Math.max(0, Math.min(1, (elapsed - windup) / Math.max(1e-6, strike))) };
  }
  if (elapsed < windup + strike + recover) {
    return { phase: "recover", u: Math.max(0, Math.min(1, (elapsed - windup - strike) / Math.max(1e-6, recover))) };
  }
  return { phase: "none", u: 0 };
}

export interface BossIntroPose {
  /** Nebel lokal verdichtet (0..1). */
  fog: number;
  /** 0,0-0,6 s: Nebel stroemt zur Stelle und verdichtet sich. */
  gather: number;
  /** 0,6-1,2 s: dunkle Risse laufen sternfoermig (3 m) ueber den Boden. */
  crack: number;
  /** 1,2-2,0 s: Gestalt steigt heraus (0 = unter Boden, 1 = auf Boden). */
  rise: number;
  /** 2,0-2,4 s: Arme breit / Aufrichten. */
  stand: number;
  /** 2,0-2,4 s: Arme weit ausgebreitet. */
  arms: number;
  /** 2,0-2,4 s: Schrei bläst Nebel ringfoermig weg (0..1). */
  ring: number;
  /** Schrei-/Schlag-Moment erreicht. */
  slam: boolean;
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

function smooth01(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / Math.max(1e-6, b - a));
  return t * t * (3 - 2 * t);
}

/** Auftritts-Pose aus dem Fortschritt p = 1 - emergeT/emergeTotal. */
export function bossIntroPose(p: number): BossIntroPose {
  const q = clamp01(p);
  const t = q * BOSS_INTRO_S;
  const gather = smooth01(0, 0.6, t);
  const crackIn = smooth01(0.6, 1.2, t);
  const slamOut = smooth01(2.0, 2.4, t);
  const crack = crackIn * (1 - slamOut);
  const rise = smooth01(1.2, 2.0, t);
  const arms = smooth01(2.0, 2.28, t);
  const fog = gather * (1 - slamOut);
  const ring = slamOut;
  return { fog, gather, crack, rise, stand: arms, arms, ring, slam: t >= 2.0 - 1e-9 };
}

export type BossTodStufe = "kneel" | "fall" | "ash" | "done";

/** Tod in 3 Stufen ueber 2,2 s: Knie (0..0,6), Fall (0,6..1,3), Asche (1,3..2,2). */
export function bossTodStufe(age: number): { stufe: BossTodStufe; u: number } {
  if (!(age >= 0) || age >= BOSS_TOD_S) return { stufe: "done", u: 1 };
  if (age < BOSS_TOD_KNIE_S) return { stufe: "kneel", u: age / BOSS_TOD_KNIE_S };
  if (age < BOSS_TOD_FALL_S) {
    return { stufe: "fall", u: (age - BOSS_TOD_KNIE_S) / (BOSS_TOD_FALL_S - BOSS_TOD_KNIE_S) };
  }
  return { stufe: "ash", u: (age - BOSS_TOD_FALL_S) / (BOSS_TOD_S - BOSS_TOD_FALL_S) };
}

// ── Dunkle Bodenzeichen (Riss/Schatten) ─────────────────────────────────────

/** Deterministischer Hash fuer die Riss-Textur (kein Zufall im Frame). */
function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix + 1, 0x27d4eb2d) ^ Math.imul(iy + 1, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Dunkle Riss-Textur (DataTexture, 128x128): sternfoermige Spalten mit
 *  dunklem Kern und schmalem Rand-Glimmen in der Boss-Farbe. */
function makeCrackTexture(rgb: readonly [number, number, number]): THREE.DataTexture {
  const N = 128;
  const data = new Uint8Array(N * N * 4);
  const [cr, cg, cb] = rgb;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N * 2 - 1;
      const v = (y + 0.5) / N * 2 - 1;
      const r = Math.hypot(u, v);
      const a = Math.atan2(v, u);
      const wobble = (hash2(Math.floor(a * 9), 3, 17) - 0.5) * 0.22;
      const mainD = Math.abs(Math.sin(a * 3 + wobble));
      const sideD = Math.abs(Math.sin(a * 7 + wobble * 2 + r * 2.4));
      const grain = hash2(x, y, 31);
      const mainCore = mainD < 0.23;
      const mainRim = mainD < 0.36 && !mainCore;
      const sideCore = sideD < 0.16 && r > 0.18;
      const sideRim = sideD < 0.27 && sideD >= 0.16 && r > 0.18;
      const core = mainCore || sideCore;
      const rim = mainRim || sideRim;
      const edge = 1 - smooth01(0.78, 1.0, r);
      const shadow = (1 - smooth01(0.08, 0.98, r)) * 0.50;
      const coreA = core ? 0.96 * (0.78 + 0.22 * grain) : 0;
      const rimA = rim ? (0.14 + 0.22 * grain) * edge : 0;
      const alpha = clamp01((shadow + coreA + rimA) * edge * 1.45);
      let R = 4 + Math.round(grain * 6);
      let G = 5 + Math.round(grain * 6);
      let B = 5 + Math.round(grain * 6);
      if (core) { R = 2; G = 3; B = 3; }
      if (rim) {
        R = Math.round(Math.max(R, cr * (0.30 + 0.24 * grain)));
        G = Math.round(Math.max(G, cg * (0.30 + 0.24 * grain)));
        B = Math.round(Math.max(B, cb * (0.30 + 0.24 * grain)));
      }
      data[(y * N + x) * 4 + 0] = R;
      data[(y * N + x) * 4 + 1] = G;
      data[(y * N + x) * 4 + 2] = B;
      data[(y * N + x) * 4 + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Weicher Glimmen-Sprite (DataTexture, weiss; Farbe kommt aus dem Material). */
export function makeBossGlowTexture(): THREE.DataTexture {
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N * 2 - 1;
      const v = (y + 0.5) / N * 2 - 1;
      const r = Math.hypot(u, v);
      const fall = Math.max(0, 1 - r);
      const a = fall * fall * (0.6 + 0.4 * hash2(x, y, 7));
      data[(y * N + x) * 4 + 0] = 255;
      data[(y * N + x) * 4 + 1] = 255;
      data[(y * N + x) * 4 + 2] = 255;
      data[(y * N + x) * 4 + 3] = Math.round(clamp01(a) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Asche-Mote (kleiner dunkelgrauer Punkt mit weichem Rand). */
export function makeBossAshTexture(): THREE.DataTexture {
  const N = 32;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N * 2 - 1;
      const v = (y + 0.5) / N * 2 - 1;
      const r = Math.hypot(u, v);
      const a = clamp01(1 - r) * 0.75;
      const g = 74 + Math.round(hash2(x, y, 5) * 48);
      data[(y * N + x) * 4 + 0] = g;
      data[(y * N + x) * 4 + 1] = g;
      data[(y * N + x) * 4 + 2] = Math.min(255, g + 8);
      data[(y * N + x) * 4 + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

interface DecalSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  texKey: string;
}

const BOSS_HOEHE: Record<string, number> = {
  moor_queen: 2.5, bone_lord: 3.0, hollow_king: 3.0,
  pale_shepherd: 2.9, bell_golem: 2.7, coven: 2.8,
};

/**
 * Dunkle Bodenzeichen fuer Auftritt (sternfoermiger Bodenriss), Ankuendigung
 * (Trefferflaeche als Riss mit Rand-Glimmen in der Boss-Farbe) und Tod.
 * Wird von FigureBoss3DLayer gepflegt; keine Frame-Allokation, fester Pool.
 */
export class BossBodenZeichen {
  readonly group = new THREE.Group();
  private readonly slots: DecalSlot[] = [];
  private readonly tex: Map<string, THREE.DataTexture> = new Map();
  private readonly geo: THREE.PlaneGeometry;

  constructor(scene: THREE.Scene, kapazitaet = 28) {
    this.group.name = "boss-boden-zeichen";
    this.tex.set("default", makeCrackTexture(BOSS_FARBE_STANDARD.rgb));
    for (const [id, f] of Object.entries(BOSS_FARBEN)) this.tex.set(id, makeCrackTexture(f.rgb));
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < kapazitaet; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.tex.get("default")!,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.slots.push({ mesh, mat, texKey: "default" });
    }
    scene.add(this.group);
  }

  private setSlot(
    idx: number,
    x: number,
    y: number,
    z: number,
    durchmesser: number,
    opacity: number,
    rotation: number,
    farbeId = "default",
  ): void {
    if (idx >= this.slots.length) return;
    const s = this.slots[idx];
    const key = this.tex.has(farbeId) ? farbeId : "default";
    if (s.texKey !== key) {
      s.texKey = key;
      s.mat.map = this.tex.get(key)!;
      s.mat.needsUpdate = true;
    }
    s.mesh.visible = true;
    s.mesh.position.set(x, y, z);
    s.mesh.scale.set(durchmesser, 1, durchmesser);
    s.mesh.rotation.y = rotation;
    s.mat.opacity = opacity;
  }

  /** Aktualisiert Riss/Schatten aus dem BossMirror. */
  update(mirror: {
    count: number;
    bossIds: readonly string[];
    x: Float32Array;
    z: Float32Array;
    alive: Uint8Array;
    emergeT?: Float32Array;
    emergeTotal?: Float32Array;
    angriffStart?: Float32Array;
    angriffWindup?: Float32Array;
    angriffStrike?: Float32Array;
    angriffRecover?: Float32Array;
    angriffX?: Float32Array;
    angriffZ?: Float32Array;
    hazards?: {
      count: number;
      x: Float32Array;
      z: Float32Array;
      radius: Float32Array;
      timer: Float32Array;
      total: Float32Array;
      linger?: Float32Array;
      owner: Int8Array;
    };
  }, tick: number): void {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (s.mesh.visible) s.mesh.visible = false;
    }
    let n = 0;
    const simT = tick / 60;
    // 1) Auftritt: sternfoermiger Bodenriss (3 m Radius) an der Boss-Stelle.
    for (let i = 0; i < mirror.count && n < this.slots.length; i++) {
      if (!mirror.alive[i] || !bossHatAuftritt(i)) continue;
      const total = mirror.emergeTotal ? mirror.emergeTotal[i] : 0;
      const rest = mirror.emergeT ? mirror.emergeT[i] : 0;
      if (!(total > 0) || !(rest > 0)) continue;
      const p = 1 - rest / total;
      const pose = bossIntroPose(p);
      if (pose.crack <= 0.001) continue;
      const id = mirror.bossIds[i];
      // 0,6-1,2 s waechst der Stern auf 3 m Radius (6 m Durchmesser).
      const d = 6.2 * pose.crack;
      this.setSlot(
        n++, mirror.x[i], heightNearest(mirror.x[i], mirror.z[i]) + 0.045, mirror.z[i],
        d, 0.95 * Math.min(1, pose.crack * 1.6), i * 1.7, id,
      );
    }
    // 2) Ankuendigung: Trefferflaechen als dunkle Risse mit Rand-Glimmen.
    const hz = mirror.hazards;
    const ownerHatHazard = new Array<boolean>(mirror.count).fill(false);
    if (hz) {
      for (let j = 0; j < hz.count && n < this.slots.length; j++) {
        const owner = hz.owner[j];
        if (owner < 0 || owner >= mirror.count || !bossHatAuftritt(owner)) continue;
        const timer = hz.timer[j];
        const linger = hz.linger ? hz.linger[j] : 0;
        if (!(timer > 0) && !(linger > 0)) continue;
        ownerHatHazard[owner] = true;
        const total = hz.total[j] > 0 ? hz.total[j] : 1;
        const prog = timer > 0 ? Math.max(0, Math.min(1, 1 - timer / total)) : 1;
        const r = Math.max(0.35, hz.radius[j]);
        const d = r * 2.5 * (0.45 + 0.55 * prog);
        const id = mirror.bossIds[owner];
        this.setSlot(
          n++, hz.x[j], heightNearest(hz.x[j], hz.z[j]) + 0.042, hz.z[j], d,
          timer > 0 ? 0.58 + 0.38 * prog : 0.42,
          j * 2.13, id,
        );
      }
    }
    // 3) Ankuendigung ohne Flaechen-Hazard (Bone-Lord/Hohler-Koenig): Riss
    //    genau ueber der Ziel-/Trefferflaeche, waechst waehrend des Ausholens.
    if (mirror.angriffWindup) {
      for (let i = 0; i < mirror.count && n < this.slots.length; i++) {
        if (!mirror.alive[i] || !bossHatAuftritt(i)) continue;
        const w = mirror.angriffWindup[i];
        if (!(w > 0)) continue;
        const aS = mirror.angriffStart ? mirror.angriffStart[i] : -1;
        const elapsed = simT - aS;
        const phase = bossAngriffPhase(
          elapsed, w,
          mirror.angriffStrike ? mirror.angriffStrike[i] : BOSS_STRIKE_S,
          mirror.angriffRecover ? mirror.angriffRecover[i] : BOSS_RECOVER_S,
        );
        if (phase.phase !== "windup" && phase.phase !== "strike" && phase.phase !== "recover") continue;
        const id = mirror.bossIds[i];
        const u = phase.u;
        // Faint Riss am Bossfuss (Bodenhaftung), nur waehrend des Ausholens.
        if (phase.phase === "windup") {
          const h = BOSS_HOEHE[id] ?? 2.8;
          this.setSlot(
            n++, mirror.x[i], heightNearest(mirror.x[i], mirror.z[i]) + 0.041, mirror.z[i],
            h * (0.62 + 0.20 * u), 0.14 + 0.18 * u, i * 0.9, id,
          );
        }
        if (ownerHatHazard[i]) continue;
        const tx = mirror.angriffX ? mirror.angriffX[i] : mirror.x[i];
        const tz = mirror.angriffZ ? mirror.angriffZ[i] : mirror.z[i];
        if (!Number.isFinite(tx) || !Number.isFinite(tz)) continue;
        if (phase.phase === "windup") {
          const d = 4.0 + 2.6 * u;
          this.setSlot(
            n++, tx, heightNearest(tx, tz) + 0.044, tz, d,
            0.52 + 0.42 * u, i * 1.37 + 0.4, id,
          );
        } else {
          // K448 R2: Riss platzt beim Schlag auf (grosser, heller Rand in
          // Boss-Farbe) und verblasst in der Erholung.
          const burstU = phase.phase === "strike" ? u : 1;
          const fade = phase.phase === "strike" ? 1 : 1 - u;
          const d = 5.4 + 3.4 * burstU;
          this.setSlot(
            n++, tx, heightNearest(tx, tz) + 0.046, tz, d,
            (0.96 - 0.34 * burstU) * fade, i * 1.37 + 0.4, id,
          );
        }
      }
    }
  }
}
