/**
 * K161 (Rueckgabe): Fussspuren auf den Friedhofswegen (PC+Tablet).
 * Eigene Datei (Spur UMGEBUNG), nutzt den vorhandenen Boden-Decal-Atlas
 * (Fussabdruck-Zelle oben links) als eine InstancedMesh. Die Abdruecke liegen
 * versetzt links/rechts der Wegmitte, damit die Weg-Messpunkte frei bleiben.
 */
import * as THREE from "three";
import type { OrtDef } from "./types";
import { localToWorld } from "./ortGeometry";

function hash01(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function buildOrtFootprints(
  ort: OrtDef,
  heightAt: (wx: number, wz: number) => number,
  tablet = false,
): THREE.Mesh | null {
  if (typeof document === "undefined") return null;
  const items: { x: number; y: number; z: number; yaw: number; s: number }[] = [];
  const max = tablet ? 70 : 120;
  let idx = 0;
  for (const p of ort.paths) {
    const pts = p.points;
    let side = 1;
    for (let i = 0; i + 1 < pts.length && items.length < max; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 1e-3) continue;
      const ux = dx / len, uz = dz / len;
      const nx = -uz, nz = ux;
      for (let s = 0.6; s < len - 0.2 && items.length < max; s += 0.82) {
        idx++;
        const lat = 0.32 * side;
        const lx = a.x + ux * s + nx * lat;
        const lz = a.z + uz * s + nz * lat;
        const w = localToWorld(ort, lx, lz);
        const y = heightAt(w.x, w.z) + 0.018;
        const yaw = Math.atan2(ux, uz) + (hash01(idx, 7, 0x61a1) - 0.5) * 0.28;
        const sc = 0.25 + hash01(idx, 11, 0x72b1) * 0.07;
        items.push({ x: w.x, y, z: w.z, yaw, s: sc });
        side = -side;
      }
    }
  }
  if (items.length === 0) return null;
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  // Atlas-Zelle (0,0) wie groundProps: Fussabdruck.
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    uv.setXY(i, u * 0.5, 0.5 + 0.5 * v);
  }
  uv.needsUpdate = true;
  const tex = new THREE.TextureLoader().load("/v2/textures/ground/decal_atlas.png", (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
  });
  const mat = new THREE.MeshStandardMaterial({
    map: tex, alphaTest: 0.02, transparent: true, opacity: 0.46, roughness: 0.55, metalness: 0.0,
    color: new THREE.Color().setRGB(0.86, 0.80, 0.72),
    envMapIntensity: 0.08, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    depthWrite: false, side: THREE.DoubleSide,
  });
  mat.name = "ort-weg-fussspuren-mat";
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  mesh.name = "ort-weg-fussspuren";
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pos = new THREE.Vector3();
  const sc = new THREE.Vector3();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    e.set(0, it.yaw, 0);
    q.setFromEuler(e);
    pos.set(it.x, it.y, it.z);
    sc.set(it.s, 1, it.s);
    m.compose(pos, q, sc);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}
