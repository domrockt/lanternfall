/**
 * Spielkamera (v3, STIL.md): natuerliche Perspektive (45° vertikal), gerade
 * Linien, flacher Boden; obere ~17 % des Bildes zeigen Nebel, Himmel und Mond.
 */
import * as THREE from "three";
import { GAME_CAM_SPEC, GAME_CAM_FAR_M, type GameCamSpec } from "./cameraSpec";
export { GAME_CAM_SPEC, GAME_CAM_FAR_M, type GameCamSpec };

const D2R = Math.PI / 180;

/** Setzt Position, Blick und Projektion der Spielkamera. */
export function applyGameCamera(
  camera: THREE.PerspectiveCamera,
  sx: number,
  sz: number,
  groundY: number,
  spec: GameCamSpec,
  aspect: number,
): void {
  const tilt = spec.tiltDeg * D2R;
  const dist = spec.dist;
  const eyeY = groundY + Math.sin(tilt) * dist;
  const eyeZ = sz - Math.cos(tilt) * dist;
  camera.position.set(sx, eyeY, eyeZ);
  camera.fov = spec.fov;
  camera.aspect = aspect;
  // K178: Ferne/Himmel sind im 50-Grad-Blick nie sichtbar -> nicht zeichnen.
  camera.far = GAME_CAM_FAR_M;
  camera.updateProjectionMatrix();
  if (spec.shiftNdc) {
    camera.projectionMatrix.elements[9] = spec.shiftNdc;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  camera.lookAt(sx, groundY + spec.lift, sz);
  camera.updateMatrixWorld();
}

/** Wirksame vertikale FOV (Grad). */
export function effectiveFovDeg(spec: GameCamSpec): number {
  return spec.fov;
}

/** Projektionsmodell: Bildhoehen-Anteil (0..1) eines senkrechten Objekts der
 *  Hoehe h in Spieler-Ebene (ohne Kalibrationsfaktor). */
export function projectedHeightFraction(heightM: number, spec: GameCamSpec): number {
  const tilt = spec.tiltDeg * D2R;
  const eyeY = Math.sin(tilt) * spec.dist;
  const thetaP = Math.atan2(eyeY - spec.lift, Math.cos(tilt) * spec.dist);
  return (heightM * Math.cos(thetaP)) / (2 * spec.dist * Math.tan((spec.fov * D2R) / 2));
}

/** Wirksame Horizontlage in NDC (y) fuer eine Kamera-Spec. */
export function horizonNdc(spec: GameCamSpec): number {
  const tilt = spec.tiltDeg * D2R;
  const eyeY = Math.sin(tilt) * spec.dist;
  const thetaP = Math.atan2(eyeY - spec.lift, Math.cos(tilt) * spec.dist);
  const f = 1 / Math.tan((spec.fov * D2R) / 2);
  return f * Math.tan(thetaP) - (spec.shiftNdc ?? 0);
}

/** Objektiv-Verschiebung, die den Horizont auf `horizonFrac` von oben legt. */
export function lensShiftForHorizon(spec: Omit<GameCamSpec, "shiftNdc">, horizonFrac: number): number {
  const tilt = spec.tiltDeg * D2R;
  const eyeY = Math.sin(tilt) * spec.dist;
  const thetaP = Math.atan2(eyeY - spec.lift, Math.cos(tilt) * spec.dist);
  const f = 1 / Math.tan((spec.fov * D2R) / 2);
  return f * Math.tan(thetaP) - (1 - 2 * horizonFrac);
}
