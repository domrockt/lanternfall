/**
 * Reine Pfadgeometrie fuer den Blitz-Hauptkanal (K27): Mittelpunkt-
 * Verschiebung mit 7 Stufen, Versatz je Stufe halbiert; Ecken hoechstens
 * 35 Grad. Aeste laufen 20-45 Grad nach unten, radial nach aussen und
 * monoton nach unten (kein Kreuzen, kein Zuruecklaufen), spitz auslaufend.
 * Kein three-Import: direkt testbar.
 */
export type Vec3 = [number, number, number];

export interface BoltBranch {
  points: Vec3[];
  /** Neigung gegen die Senkrechte in Grad (20-45). */
  tiltDeg: number;
  azimuth: number;
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function len(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}
function norm(a: Vec3): Vec3 {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function perpendicularBasis(dir: Vec3): [Vec3, Vec3] {
  const up: Vec3 = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const e1 = norm(cross(dir, up));
  const e2 = norm(cross(dir, e1));
  return [e1, e2];
}

/**
 * Mittelpunkt-Verschiebung: jede Stufe halbiert den Versatz (und die
 * Segmentlaenge). Der Versatz ist hoechstens so gross, dass ein Kindsegment
 * um `maxDeviationDeg` vom Elternsegment abweicht -> Ecken <= 2*dev.
 */
export function midpointDisplacement(
  rng: () => number,
  a: Vec3, b: Vec3,
  levels: number,
  maxDeviationDeg: number,
  maxCornerDeg = 35,
): Vec3[] {
  let pts: Vec3[] = [a, b];
  const tanDev = Math.tan((maxDeviationDeg * Math.PI) / 180);
  for (let level = 0; level < levels; level++) {
    const next: Vec3[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const seg = sub(p1, p0);
      const l = len(seg);
      if (l < 1e-6) {
        next.push(p0);
        continue;
      }
      const dir = scale(seg, 1 / l);
      const [e1, e2] = perpendicularBasis(dir);
      const phi = rng() * Math.PI * 2;
      const mag = 0.5 * l * tanDev * (0.40 + 0.60 * rng());
      const d = add(scale(e1, Math.cos(phi)), scale(e2, Math.sin(phi)));
      const mid = add(scale(add(p0, p1), 0.5), scale(d, mag));
      next.push(p0, mid);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return limitCorners(pts, maxCornerDeg);
}

/**
 * Begrenzt jeden Knickwinkel auf `maxCornerDeg`, indem zu spitze Ecken
 * (nur Innenpunkte, Enden bleiben fix) schrittweise zur Sehne gezogen werden.
 */
export function limitCorners(pts: Vec3[], maxCornerDeg: number): Vec3[] {
  const out = pts.map((p) => [p[0], p[1], p[2]] as Vec3);
  for (let pass = 0; pass < 120; pass++) {
    let changed = false;
    for (let i = 1; i < out.length - 1; i++) {
      const p0 = out[i - 1], p1 = out[i], p2 = out[i + 1];
      const d0 = norm(sub(p1, p0));
      const d1 = norm(sub(p2, p1));
      const c = Math.max(-1, Math.min(1, d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2]));
      const deg = (Math.acos(c) * 180) / Math.PI;
      if (deg > maxCornerDeg) {
        const k = 0.35;
        const mx = (p0[0] + p2[0]) * 0.5, my = (p0[1] + p2[1]) * 0.5, mz = (p0[2] + p2[2]) * 0.5;
        p1[0] += (mx - p1[0]) * k;
        p1[1] += (my - p1[1]) * k;
        p1[2] += (mz - p1[2]) * k;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return out;
}

/** Groesster Knickwinkel (Grad) zwischen aufeinanderfolgenden Segmenten. */
export function maxCornerAngleDeg(pts: readonly Vec3[]): number {
  let maxDeg = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d0 = norm(sub(pts[i], pts[i - 1]));
    const d1 = norm(sub(pts[i + 1], pts[i]));
    const c = Math.max(-1, Math.min(1, d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2]));
    const deg = (Math.acos(c) * 180) / Math.PI;
    if (deg > maxDeg) maxDeg = deg;
  }
  return maxDeg;
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Baut einen Ast in seinem Azimut-Sektor um die Hauptachse (axisX, axisZ):
 * Neigung `tiltDeg` (20-45) gegen die Senkrechte, radial monoton nach
 * aussen, Hoehe monoton nach unten, Ende spitz in der Luft (>= groundY+minEndHeight).
 */
export function buildBranch(
  rng: () => number,
  start: Vec3,
  axisX: number, axisZ: number,
  groundY: number,
  tiltDeg: number,
  azimuth: number,
  reachDesired: number,
  minEndHeight = 0.6,
  levels = 4,
): BoltBranch {
  const tilt = (tiltDeg * Math.PI) / 180;
  const r0 = Math.hypot(start[0] - axisX, start[2] - axisZ);
  const maxReachByGround = (start[1] - (groundY + minEndHeight)) / Math.max(0.15, Math.cos(tilt));
  const reach = Math.max(0.3, Math.min(reachDesired, maxReachByGround));
  const rEnd = r0 + reach * Math.sin(tilt);
  const yEnd = start[1] - reach * Math.cos(tilt);
  const end: Vec3 = [
    axisX + Math.cos(azimuth) * rEnd,
    yEnd,
    axisZ + Math.sin(azimuth) * rEnd,
  ];
  const raw = midpointDisplacement(rng, start, end, levels, 9);
  // Monotonie erzwingen: radial nach aussen, Hoehe nach unten, Azimut im Sektor.
  const out: Vec3[] = [start];
  let prevR = r0;
  let prevY = start[1];
  for (let i = 1; i < raw.length; i++) {
    const p = raw[i];
    const dx = p[0] - axisX;
    const dz = p[2] - axisZ;
    const rRaw = Math.hypot(dx, dz);
    const azRaw = Math.atan2(dz, dx);
    const da = Math.max(-0.34, Math.min(0.34, wrapAngle(azRaw - azimuth)));
    const r = Math.max(rRaw, prevR + 0.006);
    const y = Math.min(p[1], prevY - 0.004);
    out.push([axisX + Math.cos(azimuth + da) * r, y, axisZ + Math.sin(azimuth + da) * r]);
    prevR = r;
    prevY = y;
  }
  return { points: out, tiltDeg, azimuth };
}
