/**
 * K303 (ANIMATION): Zielhilfe fuer Miras Wurf (rein, ohne three/DOM).
 *
 * - Beim Beginn des Ausholens wird das Ziel festgehalten; der Winkel zwischen
 *   Blickrichtung und Ziel wird auf die Kette verteilt:
 *   Becken 20 %, Wirbelsaeule 40 %, Schulter 25 %, Kopf 15 %, weich in 0,12 s.
 * - Ueber 100 Grad dreht die ganze Figur (Wurzel), die Kette bleibt im Limit.
 * - Die Zielhilfe dreht die Schulter so, dass Schulter->Hand exakt in
 *   Flugrichtung zeigt (Vektor-Drehung als Quaternion).
 */
export const AIM_EASE_S = 0.12;
export const CHAIN_MAX_RAD = (100 * Math.PI) / 180;
export const CHAIN_PELVIS = 0.2;
export const CHAIN_SPINE = 0.4;
export const CHAIN_SHOULDER = 0.25;
export const CHAIN_HEAD = 0.15;

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface QuatLike {
  x: number;
  y: number;
  z: number;
  w: number;
}

export function smooth01(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / Math.max(1e-6, b - a)));
  return t * t * (3 - 2 * t);
}

/** Kuerzester Winkel von `from` nach `to` im Bogenmass (-PI..PI). */
export function shortestAngle(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function aimEase(age: number): number {
  return smooth01(0, AIM_EASE_S, age);
}

/** Wurzel-Drehung: nur ueber 100 Grad Abweichung, weich in 0,12 s. */
export function castRootTurn(deltaStart: number, age: number): number {
  if (Math.abs(deltaStart) <= CHAIN_MAX_RAD) return 0;
  return deltaStart * aimEase(age);
}

/** Verteilung des Kettenwinkels auf Becken/Spine/Schulter/Kopf. */
export function castChainYaw(
  deltaStart: number,
  age: number,
): { pelvis: number; spine: number; chest: number; head: number } {
  const rootTurn = castRootTurn(deltaStart, age);
  const remaining = Math.max(-CHAIN_MAX_RAD, Math.min(CHAIN_MAX_RAD, deltaStart - rootTurn));
  const twist = remaining * aimEase(age);
  return {
    pelvis: twist * CHAIN_PELVIS,
    spine: twist * CHAIN_SPINE,
    chest: twist * CHAIN_SHOULDER,
    head: twist * CHAIN_HEAD,
  };
}

/**
 * Quaternion, das den Vektor shoulder->hand auf die horizontale Flugrichtung
 * (dirX, 0, dirZ) dreht. Damit zeigt der Arm exakt in Flugrichtung.
 */
export function aimArmQuaternion(
  shoulder: Vec3Like,
  hand: Vec3Like,
  dirX: number,
  dirZ: number,
): QuatLike {
  let vx = hand.x - shoulder.x;
  let vy = hand.y - shoulder.y;
  let vz = hand.z - shoulder.z;
  const vl = Math.hypot(vx, vy, vz);
  const dl = Math.hypot(dirX, dirZ);
  if (vl < 1e-9 || dl < 1e-9) return { x: 0, y: 0, z: 0, w: 1 };
  vx /= vl; vy /= vl; vz /= vl;
  const dx = dirX / dl, dz = dirZ / dl;
  const dot = Math.max(-1, Math.min(1, vx * dx + vz * dz));
  // Kreuzprodukt v x d mit d = (dx, 0, dz).
  let cx = vy * dz;
  let cy = vz * dx - vx * dz;
  let cz = -vy * dx;
  const cl = Math.hypot(cx, cy, cz);
  if (cl < 1e-8) {
    if (dot > 0) return { x: 0, y: 0, z: 0, w: 1 };
    // Gegenrichtung: Achse senkrecht zu v waehlen.
    cx = -vz; cy = 0; cz = vx;
    let al = Math.hypot(cx, cy, cz);
    if (al < 1e-8) { cx = 0; cy = vz; cz = -vy; al = Math.hypot(cx, cy, cz) || 1; }
    cx /= al; cy /= al; cz /= al;
    return { x: cx, y: cy, z: cz, w: 0 };
  }
  const angle = Math.atan2(cl, dot);
  const s = Math.sin(angle / 2) / cl;
  return { x: cx * s, y: cy * s, z: cz * s, w: Math.cos(angle / 2) };
}

export type EmberStartSlot = "palm" | "offHand" | "lantern";

/**
 * K303: Wichtigstes Geschoss (erstes, waehrend der Geste) startet in der
 * Handflaeche; alle weiteren aus freier Hand oder Laterne, nie Koerpermitte.
 */
export function emberStartSlot(activeEmbers: number, gestureActive: boolean, cursor: number): EmberStartSlot {
  if (activeEmbers === 0 && gestureActive) return "palm";
  return (cursor & 1) === 1 ? "lantern" : "offHand";
}

/** Winkel zwischen Schulter->Hand und Flugrichtung in Grad (fuer Messung/Test). */
export function armDirectionAngleDeg(
  shoulder: Vec3Like,
  hand: Vec3Like,
  dirX: number,
  dirZ: number,
): number {
  const vx = hand.x - shoulder.x;
  const vy = hand.y - shoulder.y;
  const vz = hand.z - shoulder.z;
  const vl = Math.hypot(vx, vy, vz);
  const dl = Math.hypot(dirX, dirZ);
  if (vl < 1e-9 || dl < 1e-9) return 0;
  const dot = Math.max(-1, Math.min(1, (vx * dirX + vz * dirZ) / (vl * dl)));
  return (Math.acos(dot) * 180) / Math.PI;
}
