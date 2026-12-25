/**
 * K178 Etappe 3: Sichtgrenzen der 50-Grad-Spielkamera. Himmel/Mond und Ferne
 * jenseits GAME_CAM_FAR_M sind im Spiel nie im Bild (oberer Bildrand blickt
 * 26,2 Grad nach unten, sichtbarer Boden endet 15,6 m vor dem Spieler).
 * Diese Datei blendet ferne Ort-Kacheln aus und stellt sie in anderen
 * Kameramodi wieder her; die Kamera-Werte selbst bleiben unveraendert.
 */
import type * as THREE from "three";
import type { OrtField } from "./orte/ortField";

export const ORT_TILE_M = 12;

/** Abstand der Kamera (xz) zur 12-m-Kachel-AABB in Weltmetern. */
export function ortTileDistanceToCamera(
  ort: { widthM: number; heightM: number; centerWorld: { x: number; z: number } },
  tx: number,
  tz: number,
  camX: number,
  camZ: number,
): number {
  const lx0 = -ort.widthM / 2 + tx * ORT_TILE_M;
  const lx1 = lx0 + ORT_TILE_M;
  const lz0 = -ort.heightM / 2 + tz * ORT_TILE_M;
  const lz1 = lz0 + ORT_TILE_M;
  // localToWorld dreht 180 Grad um die Weltmitte (wx = cx - lx, wz = cz - lz).
  const x0 = ort.centerWorld.x - lx1;
  const x1 = ort.centerWorld.x - lx0;
  const z0 = ort.centerWorld.z - lz1;
  const z1 = ort.centerWorld.z - lz0;
  const dx = camX < x0 ? x0 - camX : camX > x1 ? camX - x1 : 0;
  const dz = camZ < z0 ? z0 - camZ : camZ > z1 ? camZ - z1 : 0;
  return Math.hypot(dx, dz);
}

/** Blendet ferne 12-m-Kacheln im Spielmodus aus (andere Modi: alle sichtbar).
 *  Requisiten-Kacheln jenseits der Ferngrenze bleiben als Schattenwerfer auf
 *  Layer 2 (nur Mond-Schattenkamera), damit ihre langen Schatten im Bild
 *  bleiben, aber im Hauptbild nicht gezeichnet werden. Streu-Kleinteile
 *  (ohne Schatten) werden direkt versteckt. */
export function cullOrtFieldFar(
  ortField: Pick<OrtField, "ort" | "propsGroup" | "scatterGroup">,
  camera: THREE.Camera,
  farM: number,
  gameMode: boolean,
): void {
  const cx = camera.position.x;
  const cz = camera.position.z;
  const setMeshesLayer = (g: THREE.Object3D, layer: number): void => {
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.layers.mask !== (1 << layer)) mesh.layers.set(layer);
    });
  };
  for (const g of ortField.propsGroup.children) {
    const m = /^ort-tile-(-?\d+)-(-?\d+)$/.exec(g.name);
    if (!m) continue;
    if (!gameMode) {
      g.visible = true;
      setMeshesLayer(g, 0);
      continue;
    }
    const tx = Number(m[1]);
    const tz = Number(m[2]);
    const far = ortTileDistanceToCamera(ortField.ort, tx, tz, cx, cz) > farM;
    g.visible = true;
    setMeshesLayer(g, far ? 2 : 0);
  }
  for (const g of ortField.scatterGroup.children) {
    const m = /^ort-detail-tile-(-?\d+)-(-?\d+)$/.exec(g.name);
    if (!m) continue;
    if (!gameMode) {
      g.visible = true;
      continue;
    }
    const tx = Number(m[1]);
    const tz = Number(m[2]);
    g.visible = ortTileDistanceToCamera(ortField.ort, tx, tz, cx, cz) <= farM;
  }
}
