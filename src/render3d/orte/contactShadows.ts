/**
 * K70/Lesbarkeit: weicher Kontaktschatten unter Grabsteinen, Kreuzen, Statuen
 * und Deko (Spur KARTE). Die harten, langen Schlagschatten der Grabsteine
 * (niedriger Mond, viele Steine) streiften den Boden und machten Weg, Gegner
 * und Hindernisse unlesbar. Stattdessen ein InstancedMesh mit weichem
 * dunklem Fleck direkt am Fuss (1 Draw Call, auch Tablet).
 */
import * as THREE from "three";
import type { OrtDef } from "./types";
import { localToWorld } from "./ortGeometry";

const SHADOW_KINDS = new Set(["gravestone", "cross", "statue", "deko", "lantern"]);

function makeShadowTexture(): THREE.DataTexture {
  const S = 64;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot((x - c) / c, (y - c) / c);
      const a = r >= 1 ? 0 : Math.pow(1 - r, 1.7);
      const o = (y * S + x) * 4;
      d[o] = 0; d[o + 1] = 0; d[o + 2] = 0;
      d[o + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function buildContactShadows(
  ort: OrtDef,
  heightAt: (wx: number, wz: number) => number,
): THREE.InstancedMesh | null {
  const items = ort.props.filter((p) => SHADOW_KINDS.has(p.kind));
  if (items.length === 0) return null;
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: makeShadowTexture(),
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    color: 0xffffff,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true,
  });
  mat.name = "ort-contact-shadow";
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  mesh.name = "ort-contact-shadows";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const n = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const w = localToWorld(ort, it.x, it.z);
    const baseW = it.widthM ?? (it.kind === "gravestone" ? 0.5 : it.kind === "cross" ? 0.7 : 0.45);
    const baseD = it.depthM ?? (it.kind === "gravestone" ? 0.16 : it.kind === "cross" ? 0.16 : 0.45);
    const sx = Math.min(3.2, Math.max(0.28, baseW * 1.7));
    const sz = Math.min(3.2, Math.max(0.28, baseD * 2.2));
    // K368: Kontaktschatten legt sich an die Gelaendeneigung.
    const d = 0.5;
    const hx = (heightAt(w.x + d, w.z) - heightAt(w.x - d, w.z)) / (2 * d);
    const hz = (heightAt(w.x, w.z + d) - heightAt(w.x, w.z - d)) / (2 * d);
    n.set(-hx, 1, -hz).normalize();
    q.setFromUnitVectors(up, n);
    p.set(w.x, heightAt(w.x, w.z) + 0.03, w.z);
    s.set(sx, 1, sz);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}
