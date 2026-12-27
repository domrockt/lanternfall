/**
 * K515: Die Kapelle traegt ihr Dach jetzt selbst (kapelle.glb: einzelne
 * Schieferplatten, fehlende Stellen mit sichtbaren Holzsparren/Brettern).
 * Der fruehere Laufzeit-Aufsatz (K340, geschlossene dunkle Platte) entfaellt.
 * Hier bleibt nur das warme, schwache Kerzenlicht der zwei Fenster an der
 * Suedwand (Modellkoordinaten wie kapelle.glb, Front +Z).
 */
import * as THREE from "three";

export interface KapellenFenster {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
}

/** Positionen aus scripts/blender/deko/k515_bauten.py (Blender -> glTF). */
export const KAPELLEN_FENSTER: KapellenFenster[] = [
  { x: -1.75, y: 2.74, z: 3.99, w: 0.34, h: 0.82 },
  { x: 1.57, y: 2.74, z: 3.99, w: 0.34, h: 0.82 },
];

export const KAPELLEN_DACH = {
  xHalf: 2.52,
  zHalf: 4.38,
  eaveY: 4.48,
  ridgeY: 7.72,
  rows: 9,
};

/** Kein Laufzeit-Dach mehr: das Dach ist Teil des gebackenen Modells. */
export function kapellenDachParts(): never[] {
  return [];
}

export function buildKapellenRoofGroup(tablet: boolean): THREE.Group {
  const group = new THREE.Group();
  group.name = "ort-kapelle-licht";
  for (let i = 0; i < KAPELLEN_FENSTER.length; i++) {
    const f = KAPELLEN_FENSTER[i];
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(f.w * 2.1, f.h * 1.8),
      new THREE.MeshBasicMaterial({
        color: 0x7a4a22,
        transparent: true,
        opacity: tablet ? 0.22 : 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    halo.name = `ort-kapelle-fenster-hof-${i}`;
    halo.position.set(f.x, f.y, f.z + 0.008);
    group.add(halo);
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(f.w * 0.84, f.h * 0.84),
      new THREE.MeshBasicMaterial({
        color: tablet ? 0xe8a05c : 0xf2a860,
        transparent: true,
        opacity: tablet ? 0.50 : 0.58,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    pane.name = `ort-kapelle-fenster-${i}`;
    pane.position.set(f.x, f.y, f.z + 0.014);
    group.add(pane);
  }
  return group;
}
