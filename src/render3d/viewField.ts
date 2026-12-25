/**
 * Reine Sichtfeld-/Spawn-Geometrie der v3-Spielkamera (three-frei, damit
 * simSource sie ohne Render-Abhaengigkeit nutzen kann).
 *
 * Die Kamera steht suedlich hinter dem Spieler (Blick +z), 50 Grad nach unten
 * geneigt, dist 17 m, fov 45 Grad, lift 0,6 (GAME_CAM_SPEC, cameraSpec.ts).
 * Das sichtbare Boden-Trapez wird direkt aus der Kamera abgeleitet:
 *   nearZ = -6,485 m (unterer Bildrand), halfWidth0 = 12,515 m bei z = 0,
 *   halfWidthSlope = 0,4864 (Seitenweitung je Meter nach vorne).
 * Der obere Bildrand blickt 26,16 Grad nach unten; Himmel/Horizont sind nie
 * im Bild. Gegner spawnen knapp ausserhalb der drei erreichbaren
 * Trapez-Aussenkanten (Rueckkante + beide Seiten) — knapp ausserhalb des
 * Bildes, aber nie unfair weit (<= 14 m bei 16:9).
 */
import { GAME_CAM_SPEC } from "./cameraSpec";

const D2R = Math.PI / 180;

export interface ViewGround {
  /** Hintere sichtbare Bodenkante relativ zum Spieler (m). */
  nearZ: number;
  /** Vordere sichtbare Bodenkante relativ zum Spieler (m), oberer Bildrand. */
  farZ: number;
  /** Halbe sichtbare Breite bei z = 0 (m). */
  halfWidth0: number;
  /** Zunahme der halben Breite je Meter nach vorne. */
  halfWidthSlope: number;
}

/** Leitet das sichtbare Bodentrapez aus GAME_CAM_SPEC und Seitenverhaeltnis ab. */
export function viewGroundForAspect(aspect: number): ViewGround {
  const tilt = GAME_CAM_SPEC.tiltDeg * D2R;
  const fov = GAME_CAM_SPEC.fov * D2R;
  const dist = GAME_CAM_SPEC.dist;
  const eyeY = Math.sin(tilt) * dist;
  const eyeZ = -Math.cos(tilt) * dist;
  // Blickrichtung Auge -> Ziel (0, lift, 0) in der YZ-Ebene.
  let fy = GAME_CAM_SPEC.lift - eyeY;
  let fz = -eyeZ;
  const fl = Math.hypot(fy, fz);
  fy /= fl;
  fz /= fl;
  // Kamera-Up = (0, fz, -fy); unterer Bildrand = forward - up * tan(fov/2).
  const tanV = Math.tan(fov / 2);
  const tanH = tanV * aspect;
  const dyBottom = fy - fz * tanV;
  const dzBottom = fz + fy * tanV;
  const nearZ = eyeZ + dzBottom * (-eyeY / dyBottom);
  // Oberer Bildrand = forward + up * tan(fov/2), schneidet den Boden bei farZ.
  const dyTop = fy + fz * tanV;
  const dzTop = fz - fy * tanV;
  const farZ = eyeZ + dzTop * (-eyeY / dyTop);
  // Tiefe des Bodenpunkts (0,0,0) entlang der Blickachse.
  const zc0 = (-eyeY) * fy + (-eyeZ) * fz;
  return {
    nearZ,
    farZ,
    halfWidth0: zc0 * tanH,
    halfWidthSlope: fz * tanH,
  };
}

/** Aktives Seitenverhaeltnis der Spielkamera (setzt app/cameraSetup). */
let activeAspect = 16 / 9;
export function setViewAspect(aspect: number): void {
  if (Number.isFinite(aspect) && aspect > 0.5 && aspect < 4) activeAspect = aspect;
}
export function getViewAspect(): number {
  return activeAspect;
}

/** 16:9-Referenz (Abnahme-/Testkonstanten; aktive Kamera via getViewGround). */
export const VIEW_GROUND: ViewGround = viewGroundForAspect(16 / 9);

const groundCache = new Map<number, ViewGround>();
function groundFor(aspect: number): ViewGround {
  if (aspect === 16 / 9) return VIEW_GROUND;
  let g = groundCache.get(aspect);
  if (!g) {
    g = viewGroundForAspect(aspect);
    groundCache.set(aspect, g);
  }
  return g;
}

/** Fairer Spawn-Radius (m): Referenz fuer die Trapez-Aussenkante. */
export const SPAWN_RING_RADIUS_M = 13.0;

const SPAWN_BACK_MARGIN_M = 1.2;
const SPAWN_SIDE_MARGIN_M = 0.8;
const SPAWN_SIDE_Z_MAX_M = 0.9;

/** Ist der Bodenpunkt (x,z relativ zum Spieler) im sichtbaren Trapez? */
export function isInsideVisibleGround(
  x: number,
  z: number,
  margin = 0,
  aspect = activeAspect,
): boolean {
  const g = groundFor(aspect);
  if (z < g.nearZ - margin || z > g.farZ + margin) return false;
  const half = g.halfWidth0 + g.halfWidthSlope * z + margin;
  return Math.abs(x) <= half;
}

/**
 * Spawn-Punkt knapp ausserhalb des Trapezes auf dem offenen Trapez-Ring
 * (rechte Seite -> Rueckkante -> linke Seite). `angleRad` 0..2pi wird
 * deterministisch auf den Umfang abgebildet.
 */
export function outsideViewSpawnOffset(
  angleRad: number,
  radiusM: number = SPAWN_RING_RADIUS_M,
  sideZMaxM: number = SPAWN_SIDE_Z_MAX_M,
  aspect = activeAspect,
): { x: number; z: number } {
  const g = groundFor(aspect);
  const scale = Math.max(0.2, Math.min(1.15, radiusM / SPAWN_RING_RADIUS_M));
  const zBack = g.nearZ - SPAWN_BACK_MARGIN_M * scale;
  const xBack = g.halfWidth0 + g.halfWidthSlope * g.nearZ
    + SPAWN_SIDE_MARGIN_M * scale;
  const zMax = sideZMaxM * scale;
  const xFront = g.halfWidth0 + g.halfWidthSlope * zMax
    + SPAWN_SIDE_MARGIN_M * scale;
  const sideLen = Math.hypot(xFront - xBack, zMax - zBack);
  const backLen = xBack * 2;
  const total = sideLen * 2 + backLen;
  const t = ((angleRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  let s = (t / (Math.PI * 2)) * total;
  if (s < sideLen) {
    // Rechte Seite: vorne -> hinten
    const u = s / sideLen;
    return { x: xFront + (xBack - xFront) * u, z: zMax + (zBack - zMax) * u };
  }
  s -= sideLen;
  if (s < backLen) {
    // Rueckkante: rechts -> links
    const u = s / backLen;
    return { x: xBack - 2 * xBack * u, z: zBack };
  }
  s -= backLen;
  // Linke Seite: hinten -> vorne
  const u = Math.min(1, s / sideLen);
  return { x: -xBack + (-xFront + xBack) * u, z: zBack + (zMax - zBack) * u };
}
