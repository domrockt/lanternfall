/**
 * K499 (KAMERA): Kampfhaltung fuer Mira und Kael.
 *
 * Befund basis-2330: Kael (Standardspieler) hat keinen idle/cast-Clip; der
 * Angriff lief als Ganzkoerper-Crossfade ueber `attack` (Gewicht 1.0) und
 * dessen Arme standen in der A-Pose waagerecht nach aussen (Hand 0.70-0.85 m
 * von der Beckenmitte). Zusaetzlich sass das Szenen-Licht 0.58 m ueber der
 * Laterne und Kael hatte gar keine sichtbare Laterne.
 *
 * Diese Datei ist eine reine Nachschicht NACH figures3d.update:
 *  - Grundhaltung: linke Hand traegt die Laterne vor der Huefte (Ellbogen
 *    ~90 Grad, IK auf Armlaenge), rechte Hand an der Waffe, Oberkoerper
 *    leicht vor; Haende bleiben <= 0.55 m von der Beckenmitte.
 *  - Schlag/Zauber: nur Oberkoerper, ausholen 0.12 s, Schlag 0.10 s,
 *    zurueck 0.25 s; Beine bleiben im Gehen (Kael: walk-Clip, Mira: ihr
 *    Lauf-Clip). Die Schlag-Ausnahme dauert 0.10 s (<= 0.35 s).
 *  - Stillstand: ruhiges Atmen, Blick zum naechsten Gegner, Laterne und
 *    Mantel schwingen nach.
 *  - Laterne sichtbar (Mira vorhandenes Modell am Knochen, Kael neues
 *    kleines Laternenmodell an handL); Licht sitzt exakt an der Laternenmitte.
 *
 * Tempo, Schaden, Reichweite und Kamera werden nicht veraendert.
 */
import * as THREE from "three";
import type { AppContext } from "./app/context";
import { shortestAngle, springStep, turnToward, type SpringState } from "./animMath";

export const HALTUNG = {
  maxHandM: 0.55,
  windupS: 0.12,
  strikeS: 0.10,
  returnS: 0.25,
  totalS: 0.47,
  maxStrikeExemptS: 0.35,
  lanternLightMaxM: 0.10,
  footSlipMaxM: 0.01,
  leanSpineRad: 0.05,
  leanChestRad: 0.05,
  lanternDropM: 0.12,
  lanternCenterDropM: 0.05,
} as const;

export type HaltungPhase = "ausholen" | "schlag" | "zurueck" | null;

export interface OverlayWeights {
  phase: HaltungPhase;
  /** Aushol-Gewicht 0..1. */
  windup: number;
  /** Schlag-Gewicht 0..1 (Rueckweg blendet es aus). */
  strike: number;
  /** Nur im eigentlichen Schlag 0.10 s wahr (Ausnahme <= 0.35 s). */
  strikeActive: boolean;
}

function smooth01(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / Math.max(1e-6, b - a)));
  return t * t * (3 - 2 * t);
}

/** Reine Phasenfunktion: ausholen 0.12 s, Schlag 0.10 s, zurueck 0.25 s. */
export function overlayPhaseAt(age: number): OverlayWeights {
  if (!(age >= 0) || age >= HALTUNG.totalS) {
    return { phase: null, windup: 0, strike: 0, strikeActive: false };
  }
  const windEnd = HALTUNG.windupS;
  const strikeEnd = windEnd + HALTUNG.strikeS;
  if (age < windEnd) {
    return { phase: "ausholen", windup: smooth01(0, windEnd, age), strike: 0, strikeActive: false };
  }
  if (age < strikeEnd) {
    return {
      phase: "schlag",
      windup: 0,
      strike: smooth01(windEnd, windEnd + 0.04, age),
      strikeActive: true,
    };
  }
  return {
    phase: "zurueck",
    windup: 0,
    strike: 1 - smooth01(strikeEnd, HALTUNG.totalS, age),
    strikeActive: false,
  };
}

export interface Vec3Like { x: number; y: number; z: number; }

export function handDistanceToCenter(hand: Vec3Like, center: Vec3Like): number {
  return Math.hypot(hand.x - center.x, hand.y - center.y, hand.z - center.z);
}

export function lanternLightDistance(light: Vec3Like, lanternCenter: Vec3Like): number {
  return Math.hypot(light.x - lanternCenter.x, light.y - lanternCenter.y, light.z - lanternCenter.z);
}

/** Winkeltest fuer die Grundhaltung (Ellbogen ~90 Grad). */
export function elbowAngleDeg(shoulder: Vec3Like, elbow: Vec3Like, hand: Vec3Like): number {
  const a = { x: shoulder.x - elbow.x, y: shoulder.y - elbow.y, z: shoulder.z - elbow.z };
  const b = { x: hand.x - elbow.x, y: hand.y - elbow.y, z: hand.z - elbow.z };
  const la = Math.hypot(a.x, a.y, a.z), lb = Math.hypot(b.x, b.y, b.z);
  if (la < 1e-6 || lb < 1e-6) return 0;
  const c = Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y + a.z * b.z) / (la * lb)));
  return (Math.acos(c) * 180) / Math.PI;
}

interface TrackData { times: Float32Array; values: Float32Array; }

interface FigState {
  init: boolean;
  overlayAge: number;
  prevAttackT: number;
  prevCastT: number;
  armed: Map<string, boolean>;
  prevShots: Map<string, number>;
  lastT: number;
  lookYaw: number;
  lastSpeed: number;
  lastFacing: number;
  swingX: SpringState;
  swingZ: SpringState;
  lanternRef: THREE.Quaternion | null;
  lanternGroup: THREE.Group | null;
  tracks: Record<string, Record<string, { q?: TrackData; p?: TrackData }>>;
  ownWalkPhase: number;
  lastPx: number;
  lastPz: number;
  ownFacing: number | null;
}

const states = new Map<string, FigState>();

function stateFor(id: string): FigState {
  let s = states.get(id);
  if (!s) {
    s = {
      init: false, overlayAge: -1, prevAttackT: 0, prevCastT: 0,
      armed: new Map(), prevShots: new Map(), lastT: -1,
      lookYaw: 0, lastSpeed: 0, lastFacing: 0,
      swingX: { x: 0, v: 0 }, swingZ: { x: 0, v: 0 },
      lanternRef: null, lanternGroup: null, tracks: {},
      ownWalkPhase: 0, lastPx: Number.NaN, lastPz: Number.NaN, ownFacing: null,
    };
    states.set(id, s);
  }
  return s;
}

function sampleTrack(tr: TrackData, time: number, out: Float32Array): void {
  const times = tr.times;
  const n = times.length;
  if (n === 0) return;
  const v = tr.values;
  if (time <= times[0] || n === 1) {
    for (let i = 0; i < out.length; i++) out[i] = v[i];
    return;
  }
  if (time >= times[n - 1]) {
    const o = (n - 1) * out.length;
    for (let i = 0; i < out.length; i++) out[i] = v[o + i];
    return;
  }
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= time) lo = mid; else hi = mid;
  }
  const t0 = times[lo], t1 = times[hi];
  const a = t1 > t0 ? (time - t0) / (t1 - t0) : 0;
  const o0 = lo * out.length, o1 = hi * out.length;
  if (out.length === 4) {
    // Quaternionen: kuerzester Weg (sonst kippt nlerp bei q/-q-Vorzeichen).
    let sign = 1;
    const dot = v[o0] * v[o1] + v[o0 + 1] * v[o1 + 1] + v[o0 + 2] * v[o1 + 2] + v[o0 + 3] * v[o1 + 3];
    if (dot < 0) sign = -1;
    for (let i = 0; i < 4; i++) out[i] = v[o0 + i] * (1 - a) + v[o1 + i] * sign * a;
    const l = Math.hypot(out[0], out[1], out[2], out[3]) || 1;
    out[0] /= l; out[1] /= l; out[2] /= l; out[3] /= l;
    return;
  }
  for (let i = 0; i < out.length; i++) out[i] = v[o0 + i] * (1 - a) + v[o1 + i] * a;
}

function buildTracks(clip: THREE.AnimationClip | undefined): Record<string, { q?: TrackData; p?: TrackData }> {
  const out: Record<string, { q?: TrackData; p?: TrackData }> = {};
  if (!clip) return out;
  for (const tr of clip.tracks) {
    const m = /^(.+)\.(quaternion|position)$/.exec(tr.name);
    if (!m) continue;
    const entry = out[m[1]] ?? (out[m[1]] = {});
    const data = { times: tr.times as Float32Array, values: tr.values as Float32Array };
    if (m[2] === "quaternion") entry.q = data;
    else entry.p = data;
  }
  return out;
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _q4 = new THREE.Quaternion();
const _e1 = new THREE.Euler();
const _buf = new Float32Array(4);
const _buf3 = new Float32Array(3);
const _center = new THREE.Vector3();

/** Dreht einen Knochen um eine Achse im Modellraum (x rechts, y hoch, z vorn). */
function rotateBoneModel(fig: any, boneName: string, ax: number, ay: number, az: number, angle: number): void {
  if (Math.abs(angle) < 1e-5) return;
  const bone = fig.boneMap?.[boneName];
  if (!bone || !bone.parent) return;
  fig.root.getWorldQuaternion(_q1);
  bone.parent.getWorldQuaternion(_q2);
  _v1.set(ax, ay, az).applyQuaternion(_q1).normalize();
  _q3.setFromAxisAngle(_v1, angle);
  _q4.copy(_q2).invert().multiply(_q3).multiply(_q2);
  bone.quaternion.premultiply(_q4).normalize();
}

/** Richtet einen Knochen so aus, dass seine +Y-Knochenachse in targetDir (Welt) zeigt. */
function aimBoneWorld(bone: THREE.Object3D, targetDir: THREE.Vector3): void {
  if (!bone.parent) return;
  bone.getWorldQuaternion(_q1);
  _v1.set(0, 1, 0).applyQuaternion(_q1).normalize();
  _q2.setFromUnitVectors(_v1, targetDir);
  _q3.copy(_q2).multiply(_q1);
  bone.parent.getWorldQuaternion(_q4);
  bone.quaternion.copy(_q4.invert().multiply(_q3)).normalize();
}

function restoreBoneFromTracks(fig: any, bone: THREE.Object3D, name: string, tr: { q?: TrackData; p?: TrackData } | undefined, time: number): void {
  if (!tr) return;
  if (tr.q) {
    sampleTrack(tr.q, time, _buf);
    bone.quaternion.set(_buf[0], _buf[1], _buf[2], _buf[3]);
  }
  if (tr.p) {
    sampleTrack(tr.p, time, _buf3);
    bone.position.set(_buf3[0], _buf3[1], _buf3[2]);
  }
  bone.updateMatrixWorld(true);
}

/** 2-Knochen-IK in Weltkoordinaten; Ziel lokal in root, Ellbogen-Stange lokal. */
function solveArm(
  fig: any,
  side: "L" | "R",
  targetLocal: THREE.Vector3,
  poleLocal: THREE.Vector3,
  reachFactor: number,
): { hand: THREE.Vector3; shoulder: THREE.Vector3; elbow: THREE.Vector3; angleDeg: number } | null {
  const upper = fig.boneMap?.[`arm${side}_upper`];
  const lower = fig.boneMap?.[`arm${side}_lower`];
  const hand = fig.boneMap?.[`hand${side}`];
  if (!upper || !lower || !hand) return null;
  fig.root.updateMatrixWorld(true);
  upper.getWorldPosition(_v1); // shoulder
  lower.getWorldPosition(_v2); // elbow
  hand.getWorldPosition(_v3); // wrist
  const L1 = _v1.distanceTo(_v2);
  const L2 = _v2.distanceTo(_v3);
  if (!(L1 > 1e-4 && L2 > 1e-4)) return null;
  const shoulder = _v1.clone();
  const target = fig.root.localToWorld(targetLocal.clone());
  const dir = target.clone().sub(shoulder);
  let dist = dir.length();
  if (dist < 1e-5) return null;
  dir.divideScalar(dist);
  const L90 = Math.sqrt(L1 * L1 + L2 * L2);
  const maxReach = L1 + L2 - 0.004;
  const reach = Math.max(Math.abs(L1 - L2) + 0.01, Math.min(maxReach, L90 * reachFactor));
  dist = Math.min(dist, reach);
  const handTarget = shoulder.clone().addScaledVector(dir, dist);
  const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  // Ellbogen-Stange: lokal -> Weltrichtung
  fig.root.getWorldQuaternion(_q1);
  const pole = poleLocal.clone().normalize().applyQuaternion(_q1);
  pole.addScaledVector(dir, -pole.dot(dir));
  if (pole.lengthSq() < 1e-6) pole.set(0, -1, 0);
  pole.normalize();
  const elbow = shoulder.clone().addScaledVector(dir, a).addScaledVector(pole, h);
  aimBoneWorld(upper, elbow.clone().sub(shoulder).normalize());
  fig.root.updateMatrixWorld(true);
  lower.getWorldPosition(_v2);
  aimBoneWorld(lower, handTarget.clone().sub(_v2).normalize());
  fig.root.updateMatrixWorld(true);
  hand.getWorldPosition(_v3);
  const angle = elbowAngleDeg(shoulder, _v2, _v3);
  return { hand: _v3.clone(), shoulder, elbow: _v2.clone(), angleDeg: angle };
}

function ensureKaelLantern(fig: any, state: FigState): THREE.Group {
  if (state.lanternGroup) return state.lanternGroup;
  const g = new THREE.Group();
  g.name = "k499-lantern-kael";
  const iron = new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.55, metalness: 0.35, fog: false });
  const glass = new THREE.MeshStandardMaterial({
    color: 0xffc070, emissive: 0xff8a2a, emissiveIntensity: 1.6, roughness: 0.35, metalness: 0.0, fog: false,
  });
  const capGeo = new THREE.CylinderGeometry(0.062, 0.07, 0.026, 8);
  const top = new THREE.Mesh(capGeo, iron); top.position.y = 0.085;
  const bot = new THREE.Mesh(capGeo, iron); bot.position.y = -0.085;
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), glass);
  core.scale.set(1, 1.45, 1);
  const postGeo = new THREE.BoxGeometry(0.012, 0.155, 0.012);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const p = new THREE.Mesh(postGeo, iron);
    p.position.set(sx * 0.052, 0, sz * 0.052);
    g.add(p);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 5, 10), iron);
  ring.position.y = 0.128;
  g.add(top, bot, core, ring);
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; m.renderOrder = 4; } });
  fig.root.add(g);
  state.lanternGroup = g;
  return g;
}

function nearestEnemyYaw(ctx: AppContext, px: number, pz: number): number | null {
  const sim = ctx.sim as any;
  if (!sim) return null;
  const n = Math.min(1024, sim.enemyCount?.() ?? sim.count ?? 0);
  let best = 14 * 14, bx = 0, bz = 0, found = false;
  for (let i = 0; i < n; i++) {
    const x = sim.x?.[i], z = sim.z?.[i];
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const dx = x - px, dz = z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 < best) { best = d2; bx = dx; bz = dz; found = true; }
  }
  if (!found) return null;
  return Math.atan2(bx, bz);
}

/** Nachschicht nach figures3d.update: Haltung, Schlag-Overlay, Laterne, Licht. */
export function applyHeroHaltung(ctx: AppContext): void {
  const fh = ctx.figures?.figureHero3d as any;
  if (!fh || !fh.enabled) return;
  const id: string = fh.id;
  const fig = fh.figs?.get?.(id);
  if (!fig) return;
  const st = stateFor(id);
  const tSec = ctx.frame?.tSec ?? ctx.source?.animTime?.() ?? 0;
  const dt = st.lastT < 0 ? 0 : Math.max(0, Math.min(0.1, tSec - st.lastT));
  st.lastT = tSec;
  const dead = !!fig.dead;

  // --- Schlag-/Zauber-Overlay-Zustand ---
  const attackT = Number(fig.attackT) || 0;
  const castT = Number(fig.castT) || 0;
  let started = false;
  if (!dead) {
    if (id === "kael") {
      if (attackT > st.prevAttackT + 0.01) {
        st.overlayAge = 0;
        started = true;
      }
    } else {
      const previews = fh.castPreviews as Array<{ id: string; hasTarget: boolean; timer: number; shotCount: number }> | undefined;
      if (previews) {
        for (const p of previews) {
          const prev = st.prevShots.get(p.id) ?? p.shotCount;
          const shotChanged = p.shotCount !== prev;
          st.prevShots.set(p.id, p.shotCount);
          if (shotChanged) {
            st.armed.set(p.id, false);
            if (!started && (st.overlayAge < 0 || st.overlayAge > HALTUNG.windupS)) {
              st.overlayAge = HALTUNG.windupS;
              started = true;
            }
          }
          if (p.hasTarget && p.timer > 0 && p.timer <= HALTUNG.windupS && !st.armed.get(p.id)) {
            st.armed.set(p.id, true);
            if (!started) {
              st.overlayAge = Math.max(0, HALTUNG.windupS - p.timer);
              started = true;
            }
          } else if (!p.hasTarget) {
            st.armed.set(p.id, false);
          }
        }
      }
      // Fallback: alter Ganzkoerper-Angriff (falls doch getriggert)
      if (attackT > st.prevAttackT + 0.01 || castT > st.prevCastT + 0.01) {
        if (!started) { st.overlayAge = 0; started = true; }
      }
    }
  }
  st.prevAttackT = attackT;
  st.prevCastT = castT;
  if (!started && st.overlayAge >= 0 && dt > 0) st.overlayAge += dt;
  if (st.overlayAge >= HALTUNG.totalS) st.overlayAge = -1;
  const ow = dead ? overlayPhaseAt(-1) : overlayPhaseAt(st.overlayAge);

  const pxNow = ctx.sim?.playerX ?? 0, pzNow = ctx.sim?.playerZ ?? 0;
  const moveDx = Number.isFinite(st.lastPx) ? pxNow - st.lastPx : 0;
  const moveDz = Number.isFinite(st.lastPz) ? pzNow - st.lastPz : 0;
  const moveDd = Math.hypot(moveDx, moveDz);

  // --- Kael: Beine/Rumpf immer aus walk-Clip (kein idle/cast; attack ist kaputt) ---
  if (id === "kael" && !dead) {
    if (!st.tracks.walk) st.tracks.walk = buildTracks(fig.actions?.walk?.getClip?.());
    const walkDur = fig.actions?.walk?.getClip?.().duration ?? 0.8;
    const moving = (fig.speedSmooth ?? 0) > 0.1;
    if (moving && moveDd > 0 && moveDd < 0.5) {
      // Gemessene Schrittlaenge des walk-Clips: 0.99 m je Zyklus (Fuss +0.239 -> -0.256 m).
      st.ownWalkPhase = (st.ownWalkPhase + moveDd / 0.99) % 1;
    }
    const wt = (moving ? st.ownWalkPhase : 0) * walkDur;
    const names = [
      "root", "pelvis", "spine", "chest", "neck", "head",
      "armL_upper", "armL_lower", "handL", "armR_upper", "armR_lower", "handR",
      "legL_upper", "legL_lower", "footL", "legR_upper", "legR_lower", "footR",
    ];
    for (const n of names) {
      const b = fig.boneMap?.[n];
      if (b) restoreBoneFromTracks(fig, b, n, st.tracks.walk[n], wt);
    }
  }
  // --- Mira: Beine immer aus walk/idle-Clip (kein walk/run-Blend; der Blend
  // zweier versetzter Zyklen liess die Fuesse bis 4 cm je Bild rutschen und
  // applyMiraCastPose drehte Becken/Beine waehrend des Zaubers). ---
  if (id === "mira" && !dead) {
    const act = fig.actions ?? {};
    if (!st.tracks.walk) st.tracks.walk = buildTracks(act.walk?.getClip?.());
    if (!st.tracks.idle) st.tracks.idle = buildTracks(act.idle?.getClip?.());
    const speed = fig.speedSmooth ?? 0;
    const moving = speed > 0.1 || moveDd > 0.004;
    const lower = ["root", "pelvis", "legL_upper", "legL_lower", "footL", "legR_upper", "legR_lower", "footR"];
    if (moving && act.walk) {
      if (moveDd > 0 && moveDd < 0.5) st.ownWalkPhase = (st.ownWalkPhase + moveDd / 0.9857) % 1;
      const wDur = act.walk.getClip().duration || 1;
      const wt = st.ownWalkPhase * wDur;
      for (const n of lower) {
        const b = fig.boneMap?.[n];
        if (b) restoreBoneFromTracks(fig, b, n, st.tracks.walk[n], wt);
      }
    } else if (act.idle) {
      const dur = act.idle.getClip().duration || 1;
      const tt = (fig.idleT ?? 0) % dur;
      for (const n of lower) {
        const b = fig.boneMap?.[n];
        if (b) restoreBoneFromTracks(fig, b, n, st.tracks.idle[n], tt);
      }
    }
  }

  if (dead) {
    // Im Tod keine Haltungs-Nachschicht; Laterne bleibt am Knochen (Mira) bzw. aus.
    if (st.lanternGroup) st.lanternGroup.visible = false;
    fh.__haltung = { id, dead: true, overlay: null, strike: false };
    return;
  }

  // --- Wurzel-Blick: beim Gehen in die tatsaechliche Laufrichtung halten
  // (Zielhilfe dreht sonst die Wurzel waehrend des Zaubers; Ausweichen weicht
  // von der Eingaberichtung ab -> Fuesse rutschen seitlich). ---
  st.lastPx = pxNow; st.lastPz = pzNow;
  let ownFacing: number = st.ownFacing ?? (fig.root.rotation?.y ?? 0);
  const forcedFacing = fh.forcedFacing;
  if (forcedFacing !== null && forcedFacing !== undefined) {
    ownFacing = forcedFacing;
  } else if (moveDd > 0.004 && moveDd < 0.5) {
    ownFacing = Math.atan2(moveDx, moveDz);
  }
  st.ownFacing = ownFacing;
  fig.root.rotation.set(0, ownFacing, 0);

  // --- Stillstand: Blick zum naechsten Gegner + ruhiges Atmen ---
  const moving = (fig.speedSmooth ?? 0) > 0.15;
  const px = ctx.sim?.playerX ?? 0;
  const pz = ctx.sim?.playerZ ?? 0;
  let targetLook = 0;
  if (!moving) {
    const yaw = nearestEnemyYaw(ctx, px, pz);
    if (yaw !== null) {
      const facing = fig.root.rotation?.y ?? 0;
      targetLook = Math.max(-0.8, Math.min(0.8, shortestAngle(facing, yaw)));
    }
  }
  const kLook = dt > 0 ? 1 - Math.exp(-dt * 5) : 1;
  st.lookYaw += (targetLook - st.lookYaw) * kLook;
  if (Math.abs(st.lookYaw) > 0.01) {
    rotateBoneModel(fig, "neck", 0, 1, 0, st.lookYaw * 0.35);
    rotateBoneModel(fig, "head", 0, 1, 0, st.lookYaw * 0.65);
  }
  const breath = moving ? 0 : Math.sin(tSec * 1.55) * 0.014;
  // --- Oberkoerper leicht vor + Schlag-Rumpf ---
  const lean = HALTUNG.leanSpineRad + 0.10 * ow.strike - 0.03 * ow.windup;
  rotateBoneModel(fig, "spine", 1, 0, 0, lean * 0.5 + breath * 0.35);
  rotateBoneModel(fig, "chest", 1, 0, 0, HALTUNG.leanChestRad + 0.12 * ow.strike - 0.04 * ow.windup + breath * 0.65);

  // --- Arme: linke Hand Laterne vor Huefte, rechte Hand Waffe ---
  fig.root.updateMatrixWorld(true);
  const pelvisBone = fig.bones?.pelvis ?? fig.boneMap?.pelvis;
  if (!pelvisBone) return;
  pelvisBone.getWorldPosition(_v1);
  const pelvisLocal = fig.root.worldToLocal(_v1.clone());
  const shL = fig.boneMap?.armL_upper, shR = fig.boneMap?.armR_upper;
  if (!shL || !shR) return;
  shL.getWorldPosition(_v1); const shLl = fig.root.worldToLocal(_v1.clone());
  shR.getWorldPosition(_v2); const shRl = fig.root.worldToLocal(_v2.clone());
  const sideL = Math.sign(shLl.x - pelvisLocal.x) || 1;
  const sideR = Math.sign(shRl.x - pelvisLocal.x) || -1;

  // Zielpunkte lokal (Basis: vor der Huefte; Schlag: rechte Hand nach vorn)
  const leftTarget = pelvisLocal.clone().add(new THREE.Vector3(sideL * 0.16, 0.16 + breath * 0.6, 0.22));
  const rightBase = pelvisLocal.clone().add(new THREE.Vector3(sideR * 0.20, 0.10, 0.16));
  const rightWind = pelvisLocal.clone().add(new THREE.Vector3(sideR * 0.28, 0.20, -0.02));
  const rightStrike = pelvisLocal.clone().add(new THREE.Vector3(sideR * 0.10, 0.20, 0.48));
  let rightTarget: THREE.Vector3;
  if (ow.windup > 0) rightTarget = rightBase.clone().lerp(rightWind, ow.windup);
  else if (ow.strike > 0) rightTarget = rightBase.clone().lerp(rightStrike, ow.strike);
  else rightTarget = rightBase.clone();

  const poleL = new THREE.Vector3(sideL * 0.65, -0.55, -0.5);
  const poleR = new THREE.Vector3(sideR * 0.65, -0.55, -0.5);
  const armL = solveArm(fig, "L", leftTarget, poleL, 0.98);
  const armR = solveArm(fig, "R", rightTarget, poleR, ow.strike > 0.05 ? 1.04 : 0.98);

  // --- Laterne: schwingt nach, haengt an handL; Licht exakt an der Mitte ---
  const handL = fig.boneMap?.handL;
  if (!handL) return;
  fig.root.updateMatrixWorld(true);
  handL.getWorldPosition(_v1);
  const speed = fig.speedSmooth ?? 0;
  const facing = fig.root.rotation?.y ?? 0;
  const accel = dt > 0 ? Math.max(-18, Math.min(18, (speed - st.lastSpeed) / Math.max(dt, 1e-3))) : 0;
  const turnDelta = shortestAngle(st.lastFacing, facing);
  const turnRate = dt > 0 ? Math.abs(turnDelta) / Math.max(dt, 1e-3) : 0;
  springStep(st.swingX, -accel * 0.012 - Math.min(3, speed) * 0.035 + Math.sin(tSec * 1.55) * 0.012, 95, 9, dt);
  springStep(st.swingZ, Math.min(0.25, turnRate * 0.03) * Math.sign(turnDelta || 1), 85, 8, dt);
  st.lastSpeed = speed;
  st.lastFacing = facing;
  const swingQ = _q1.setFromEuler(_e1.set(st.swingX.x, 0, st.swingZ.x));
  const rootQ = fig.root.getWorldQuaternion(_q2).clone();
  const handPos = _v1.clone();
  const hangLocal = new THREE.Vector3(0, -HALTUNG.lanternDropM, 0.04).applyQuaternion(swingQ);
  const hangWorld = hangLocal.applyQuaternion(rootQ);
  const lanternOrigin = handPos.clone().add(hangWorld);

  let lanternCenter: THREE.Vector3;
  if (id === "mira" && fig.bones?.lantern) {
    const lb = fig.bones.lantern;
    if (!st.lanternRef) {
      lb.getWorldQuaternion(_q3);
      st.lanternRef = rootQ.clone().invert().multiply(_q3);
    }
    const desiredQ = rootQ.clone().multiply(swingQ).multiply(st.lanternRef);
    const parent = lb.parent;
    if (parent) {
      parent.updateWorldMatrix(true, false);
      parent.getWorldQuaternion(_q3);
      const localQ = _q3.clone().invert().multiply(desiredQ);
      const localP = parent.worldToLocal(lanternOrigin.clone());
      lb.position.copy(localP);
      lb.quaternion.copy(localQ);
      lb.updateMatrixWorld(true);
    }
    lanternCenter = lanternOrigin.clone().add(new THREE.Vector3(0, -HALTUNG.lanternCenterDropM, 0));
  } else {
    const g = ensureKaelLantern(fig, st);
    g.visible = true;
    // Gruppe haengt an fig.root: lokale Position aus Weltzentrum
    lanternCenter = lanternOrigin.clone();
    const localCenter = fig.root.worldToLocal(lanternCenter.clone());
    g.position.copy(localCenter);
    g.quaternion.copy(rootQ.clone().invert().multiply(swingQ));
    g.updateMatrixWorld(true);
  }

  fig.root.updateMatrixWorld(true);
  // Licht exakt an die Laternenmitte (Abstand 0)
  const lights = ctx.lighting?.lights;
  if (lights?.lantern) lights.lantern.position.copy(lanternCenter);
  fh.lanternWorld.copy(lanternCenter);
  if (fh.glowSprite) fh.glowSprite.position.copy(lanternCenter);

  // Messzustand fuer Waechter (nur lesen)
  pelvisBone.getWorldPosition(_v1);
  const bodyCenter = _v1.clone();
  const hLw = handL.getWorldPosition(new THREE.Vector3());
  const handR = fig.boneMap?.handR;
  const hRw = handR ? handR.getWorldPosition(new THREE.Vector3()) : bodyCenter.clone();
  fh.__haltung = {
    id,
    dead: false,
    overlay: ow.phase,
    strike: ow.strikeActive,
    overlayAge: +st.overlayAge.toFixed(3),
    lanternCenter: { x: +lanternCenter.x.toFixed(4), y: +lanternCenter.y.toFixed(4), z: +lanternCenter.z.toFixed(4) },
    bodyCenter: { x: +bodyCenter.x.toFixed(4), y: +bodyCenter.y.toFixed(4), z: +bodyCenter.z.toFixed(4) },
    handL: { x: +hLw.x.toFixed(4), y: +hLw.y.toFixed(4), z: +hLw.z.toFixed(4) },
    handR: { x: +hRw.x.toFixed(4), y: +hRw.y.toFixed(4), z: +hRw.z.toFixed(4) },
    handDistL: +handDistanceToCenter(hLw, bodyCenter).toFixed(4),
    handDistR: +handDistanceToCenter(hRw, bodyCenter).toFixed(4),
    elbowL: armL ? +armL.angleDeg.toFixed(1) : null,
    elbowR: armR ? +armR.angleDeg.toFixed(1) : null,
    lightDist: +lanternLightDistance(lights?.lantern?.position ?? lanternCenter, lanternCenter).toFixed(4),
  };
}

/** Nur fuer Tests/Reset: Zustand einer Figur vergessen. */
export function resetHeroHaltung(id?: string): void {
  if (id) states.delete(id);
  else states.clear();
}
