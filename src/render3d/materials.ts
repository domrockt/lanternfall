/**
 * Gemeinsame Material-Helfer für den HD-2D-Spike.
 *
 * Toon-Lambert mit 3 Stufen (Leitfaden §6.2): MeshToonMaterial (three 0.187:
 * gradientMap nur dort) + gradientMap mit 3 Stufen und NearestFilter —
 * kein PBR, keine Glanzlichter außer Emissive.
 */
import * as THREE from "three";

let gradient: THREE.DataTexture | null = null;

/** 3-stufige Toon-Rampe (Schatten / Basis / Licht), NearestFilter.
 *  RGBA mit replizierten Kanälen — RedFormat würde .gb=0 liefern (rot-only Licht). */
export function toonGradientMap(): THREE.DataTexture {
  if (gradient) return gradient;
  const steps = [90, 160, 255];
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => {
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  });
  const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  gradient = tex;
  return tex;
}
