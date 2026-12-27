/**
 * K198 (EFFEKTE): Schaedel-/Kopfbone-Bahn des Irrlichts fuer Flamme, Glut und
 * Licht. Die VAT-Animation bewegt den Schaedel (Vorstoss im Angriff, Fall im
 * Tod) relativ zur Sim-Position; deshalb wird die Kopfbone-Bahn je Clip-Frame
 * mit derselben Clip-/Ueberblendlogik wie der VAT-Shader ausgewertet und NACH
 * der Animation (figure3d.update) fuer die Effekt-Ebene bereitgestellt.
 */
import { WISP_SKULL_TRACK } from "./wispSkullTrack";

export interface WispSkullPose {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  /** Blickrichtung des Schaedels in der XZ-Ebene (normiert). */
  fx: number;
  fz: number;
}

const SLOT_CAP = 1024;
const posX = new Float32Array(SLOT_CAP);
const posY = new Float32Array(SLOT_CAP);
const posZ = new Float32Array(SLOT_CAP);
const quatX = new Float32Array(SLOT_CAP);
const quatY = new Float32Array(SLOT_CAP);
const quatZ = new Float32Array(SLOT_CAP);
const quatW = new Float32Array(SLOT_CAP);
const slotValid = new Uint8Array(SLOT_CAP);

const dyX = new Float32Array(SLOT_CAP);
const dyY = new Float32Array(SLOT_CAP);
const dyZ = new Float32Array(SLOT_CAP);
const dyQx = new Float32Array(SLOT_CAP);
const dyQy = new Float32Array(SLOT_CAP);
const dyQz = new Float32Array(SLOT_CAP);
const dyQw = new Float32Array(SLOT_CAP);
const dyValid = new Uint8Array(SLOT_CAP);

interface LocalPose {
  x: number; y: number; z: number;
  qx: number; qy: number; qz: number; qw: number;
}

function clipForMode(mode: number): string {
  if (mode === 1) return "attack";
  if (mode === 2) return "hit";
  if (mode === 3 || mode === 4) return "death";
  if (mode === 5) return "idle";
  return "walk";
}

function sampleClip(mode: number, modeT: number, phase: number, out: LocalPose): void {
  const name = clipForMode(mode);
  const tr = WISP_SKULL_TRACK[name] ?? WISP_SKULL_TRACK.walk;
  const n = tr.frames.length;
  if (n <= 0) {
    out.x = 0; out.y = 0.3; out.z = 0; out.qx = 0; out.qy = 0; out.qz = 0; out.qw = 1;
    return;
  }
  const raw = mode === 0 ? phase : modeT;
  let frame: number;
  if (tr.loop) {
    const u = raw - Math.floor(raw);
    frame = u * n;
  } else {
    const u = Math.max(0, Math.min(1, raw));
    frame = u * (n - 1);
  }
  const f0 = Math.max(0, Math.min(n - 1, Math.floor(frame)));
  let f1 = f0 + 1;
  if (tr.loop) {
    if (f1 >= n) f1 = 0;
  } else if (f1 >= n) {
    f1 = n - 1;
  }
  const bl = frame - Math.floor(frame);
  const a = tr.frames[f0];
  const b = tr.frames[f1];
  out.x = a[0] + (b[0] - a[0]) * bl;
  out.y = a[1] + (b[1] - a[1]) * bl;
  out.z = a[2] + (b[2] - a[2]) * bl;
  // Quaternionen kurz halten (kann bei Loop-Wrap das Vorzeichen wechseln).
  const dot = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6];
  const sgn = dot < 0 ? -1 : 1;
  out.qx = a[3] + (b[3] * sgn - a[3]) * bl;
  out.qy = a[4] + (b[4] * sgn - a[4]) * bl;
  out.qz = a[5] + (b[5] * sgn - a[5]) * bl;
  out.qw = a[6] + (b[6] * sgn - a[6]) * bl;
  const ql = Math.hypot(out.qx, out.qy, out.qz, out.qw) || 1;
  out.qx /= ql; out.qy /= ql; out.qz /= ql; out.qw /= ql;
}

function qMul(ax: number, ay: number, az: number, aw: number, bx: number, by: number, bz: number, bw: number, out: number[]): void {
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
}

const _cur: LocalPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
const _prev: LocalPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
const _qy = [0, 0, 0, 1];

/** Lokale Kopfbone-Pose (Modellraum) fuer aktuellen Clip + Ueberblendung. */
export function wispSkullLocal(
  mode: number, modeT: number, phase: number,
  prevMode: number, prevModeT: number, prevPhase: number, prevW: number,
): LocalPose {
  sampleClip(mode, modeT, phase, _cur);
  if (prevW > 0.001) {
    sampleClip(prevMode, prevModeT, prevPhase, _prev);
    const w = Math.max(0, Math.min(1, prevW));
    const dot = _cur.qx * _prev.qx + _cur.qy * _prev.qy + _cur.qz * _prev.qz + _cur.qw * _prev.qw;
    const sgn = dot < 0 ? -1 : 1;
    const out = {
      x: _cur.x * (1 - w) + _prev.x * w,
      y: _cur.y * (1 - w) + _prev.y * w,
      z: _cur.z * (1 - w) + _prev.z * w,
      qx: _cur.qx * (1 - w) + _prev.qx * sgn * w,
      qy: _cur.qy * (1 - w) + _prev.qy * sgn * w,
      qz: _cur.qz * (1 - w) + _prev.qz * sgn * w,
      qw: _cur.qw * (1 - w) + _prev.qw * sgn * w,
    };
    const ql = Math.hypot(out.qx, out.qy, out.qz, out.qw) || 1;
    out.qx /= ql; out.qy /= ql; out.qz /= ql; out.qw /= ql;
    return out;
  }
  return { ..._cur };
}

function writeWorld(
  px: Float32Array, py: Float32Array, pz: Float32Array,
  qx: Float32Array, qy: Float32Array, qz: Float32Array, qw: Float32Array,
  valid: Uint8Array, idx: number,
  x: number, z: number, yaw: number, size: number, gy: number, hover: number,
  mode: number, modeT: number, phase: number,
  prevMode: number, prevModeT: number, prevPhase: number, prevW: number,
): void {
  if (idx < 0 || idx >= SLOT_CAP) return;
  const loc = wispSkullLocal(mode, modeT, phase, prevMode, prevModeT, prevPhase, prevW);
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const lx = loc.x * size, ly = loc.y, lz = loc.z * size;
  px[idx] = x + lx * cy + lz * sy;
  py[idx] = gy + hover + ly;
  pz[idx] = z - lx * sy + lz * cy;
  // Weltquaternion = qYaw * qLocal.
  const hy = yaw * 0.5;
  qMul(Math.sin(hy), 0, 0, Math.cos(hy), loc.qx, loc.qy, loc.qz, loc.qw, _qy);
  const n = Math.hypot(_qy[0], _qy[1], _qy[2], _qy[3]) || 1;
  qx[idx] = _qy[0] / n; qy[idx] = _qy[1] / n; qz[idx] = _qy[2] / n; qw[idx] = _qy[3] / n;
  valid[idx] = 1;
}

/** Aufruf aus figure3d.update NACH put()/Animation fuer lebende Wisp-Slots. */
export function recordWispSkullSlot(
  slot: number, x: number, z: number, yaw: number, size: number, gy: number, hover: number,
  mode: number, modeT: number, phase: number,
  prevMode: number, prevModeT: number, prevPhase: number, prevW: number,
): void {
  writeWorld(posX, posY, posZ, quatX, quatY, quatZ, quatW, slotValid, slot,
    x, z, yaw, size, gy, hover, mode, modeT, phase, prevMode, prevModeT, prevPhase, prevW);
}

/** Aufruf aus figure3d.update NACH put() fuer sterbende Wisps (sim.dying). */
export function recordWispSkullDying(
  index: number, x: number, z: number, yaw: number, size: number, gy: number, hover: number,
  mode: number, modeT: number, phase: number,
  prevMode: number, prevModeT: number, prevPhase: number, prevW: number,
): void {
  writeWorld(dyX, dyY, dyZ, dyQx, dyQy, dyQz, dyQw, dyValid, index,
    x, z, yaw, size, gy, hover, mode, modeT, phase, prevMode, prevModeT, prevPhase, prevW);
}

function readPose(
  px: Float32Array, py: Float32Array, pz: Float32Array,
  qx: Float32Array, qy: Float32Array, qz: Float32Array, qw: Float32Array,
  valid: Uint8Array, idx: number, out: WispSkullPose,
): boolean {
  if (idx < 0 || idx >= SLOT_CAP || !valid[idx]) return false;
  out.x = px[idx]; out.y = py[idx]; out.z = pz[idx];
  out.qx = qx[idx]; out.qy = qy[idx]; out.qz = qz[idx]; out.qw = qw[idx];
  // Lokale Front +Z mit Weltquaternion drehen.
  const { qx: x, qy: y, qz: z, qw: w } = out;
  const fx = 2 * (x * z + w * y);
  const fz = 1 - 2 * (x * x + y * y);
  const fl = Math.hypot(fx, fz) || 1;
  out.fx = fx / fl; out.fz = fz / fl;
  return true;
}

export function wispSkullSlot(slot: number, out: WispSkullPose): boolean {
  return readPose(posX, posY, posZ, quatX, quatY, quatZ, quatW, slotValid, slot, out);
}

export function wispSkullDying(index: number, out: WispSkullPose): boolean {
  return readPose(dyX, dyY, dyZ, dyQx, dyQy, dyQz, dyQw, dyValid, index, out);
}

export function clearWispSkulls(): void {
  slotValid.fill(0);
  dyValid.fill(0);
}
