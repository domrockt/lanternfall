/**
 * v3 Umgebung: hohes nasses Gras (3 Varianten), Farn, Dornenranken, Schilf
 * und Mooskissen als echte 3D-Instanzen aus props-v3. Deterministisch in
 * Clustern an Raendern/Steinen/Wasser, Lichtung und Wege bleiben frei.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FIELD_M, cellAt, heightNearest, walkableAt } from "./worldfield";
import { CELL_WALKABLE } from "../worldgen/terrain";
import { PONDS } from "./landmarks";

function hash01(x: number, z: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

interface PlantItem { x: number; z: number; y: number; yaw: number; s: number; sx: number; sz: number; variant: number; }

function scatterBushes(count: number, clearing: { x: number; z: number }, spacing: number): PlantItem[] {
  const out: PlantItem[] = [];
  const n = Math.floor(FIELD_M / spacing);
  for (let gz = 0; gz < n && out.length < count; gz++) {
    for (let gx = 0; gx < n && out.length < count; gx++) {
      const r = hash01(gx, gz, 0x7a31);
      if (r > 0.17) continue;
      const cx = (gx + 0.2 + hash01(gx, gz, 13) * 0.6) * spacing;
      const cz = (gz + 0.2 + hash01(gx, gz, 29) * 0.6) * spacing;
      if (Math.hypot(cx - clearing.x, cz - clearing.z) < 5.8) continue;
      if (!walkableAt(cx, cz)) continue;
      const nSub = 1 + Math.floor(hash01(gx, gz, 41) * 3);
      for (let k = 0; k < nSub && out.length < count; k++) {
        const a = hash01(gx * 7 + k, gz, 53) * Math.PI * 2;
        const rr = k === 0 ? 0 : 0.20 + hash01(gx + k, gz, 67) * 0.42;
        const x = cx + Math.cos(a) * rr;
        const z = cz + Math.sin(a) * rr;
        if (cellAt(x, z) !== CELL_WALKABLE || !walkableAt(x, z)) continue;
        const y = heightNearest(x, z);
        if (y <= 0.07) continue;
        if (PONDS.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + 0.25)) continue;
        const s = 0.82 + hash01(gx + k, gz, 71) * 0.56;
        out.push({
          x, z, y: y - 0.015,
          yaw: hash01(gx + k, gz, 79) * Math.PI * 2,
          s,
          sx: s * (0.85 + hash01(gx + k, gz, 83) * 0.32),
          sz: s * (0.85 + hash01(gx + k, gz, 89) * 0.32),
          variant: Math.floor(hash01(gx + k, gz, 97) * 3) % 3,
        });
      }
    }
  }
  // Grasringe um die Teiche
  for (let p = 0; p < PONDS.length; p++) {
    const pond = PONDS[p];
    for (let k = 0; k < 10; k++) {
      const a = hash01(p * 17 + k, 7, 0x3b19) * Math.PI * 2;
      const rr = pond.r + 0.55 + hash01(p, k, 0x4c21) * 0.95;
      const x = pond.x + Math.cos(a) * rr;
      const z = pond.z + Math.sin(a) * rr;
      if (cellAt(x, z) !== CELL_WALKABLE || !walkableAt(x, z)) continue;
      const y = heightNearest(x, z);
      if (y <= 0.07) continue;
      if (Math.hypot(x - clearing.x, z - clearing.z) < 5.2) continue;
      const s = 0.62 + hash01(p * 9 + k, 3, 0x5d31) * 0.48;
      out.push({
        x, z, y: y - 0.015,
        yaw: hash01(p + k, 11, 0x6e41) * Math.PI * 2,
        s,
        sx: s * (0.85 + hash01(p + k, 13, 0x7f51) * 0.3),
        sz: s * (0.85 + hash01(p + k, 17, 0x8051) * 0.3),
        variant: Math.floor(hash01(p + k, 19, 0x9161) * 3) % 3,
      });
    }
  }
  return out;
}

function scatterKind(
  count: number, clearing: { x: number; z: number }, spacing: number,
  seed: number, minScale: number, maxScale: number, minClear = 5.5,
): PlantItem[] {
  const out: PlantItem[] = [];
  const n = Math.floor(FIELD_M / spacing);
  for (let gz = 0; gz < n && out.length < count; gz++) {
    for (let gx = 0; gx < n && out.length < count; gx++) {
      if (hash01(gx, gz, seed) > 0.16) continue;
      const x = (gx + 0.15 + hash01(gx, gz, seed + 11) * 0.7) * spacing;
      const z = (gz + 0.15 + hash01(gx, gz, seed + 23) * 0.7) * spacing;
      if (Math.hypot(x - clearing.x, z - clearing.z) < minClear) continue;
      if (cellAt(x, z) !== CELL_WALKABLE || !walkableAt(x, z)) continue;
      if (PONDS.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + 0.25)) continue;
      const y = heightNearest(x, z);
      if (y <= 0.07) continue;
      const s = minScale + hash01(gx, gz, seed + 31) * (maxScale - minScale);
      out.push({
        x, z, y: y - 0.02,
        yaw: hash01(gx, gz, seed + 41) * Math.PI * 2,
        s, sx: s * (0.9 + hash01(gx, gz, seed + 51) * 0.2), sz: s * (0.9 + hash01(gx, gz, seed + 61) * 0.2),
        variant: 0,
      });
    }
  }
  return out;
}

export class GrassBushField {
  readonly group = new THREE.Group();
  readonly ready: Promise<void>;
  count = 0;

  constructor(scene: THREE.Scene, clearing: { x: number; z: number }, tablet = false) {
    this.group.name = "grass-bushes";
    scene.add(this.group);
    if (typeof document === "undefined") {
      this.ready = Promise.resolve();
      return;
    }
    const loader = new GLTFLoader();
    const loadMesh = async (url: string): Promise<{ geo: THREE.BufferGeometry; mat: THREE.Material } | null> => {
      try {
        const gltf = await loader.loadAsync(url);
        let found: { geo: THREE.BufferGeometry; mat: THREE.Material } | null = null;
        gltf.scene.traverse((o) => {
          if (found) return;
          const m = o as THREE.Mesh;
          if (m.isMesh) found = { geo: m.geometry, mat: m.material as THREE.Material };
        });
        return found;
      } catch (e) {
        console.warn(`[bushField] ${url} nicht geladen:`, e);
        return null;
      }
    };
    const prep = (src: { geo: THREE.BufferGeometry; mat: THREE.Material } | null, tint: [number, number, number], rough = 0.86): THREE.MeshStandardMaterial | null => {
      if (!src) return null;
      const mat = src.mat as THREE.MeshStandardMaterial;
      if (!mat.isMeshStandardMaterial) return null;
      mat.envMapIntensity = 0.32;
      mat.roughness = Math.max(rough, mat.roughness ?? rough);
      mat.color.multiply(new THREE.Color(...tint));
      mat.side = THREE.DoubleSide;
      return mat;
    };
    const total = tablet ? 220 : 760;
    const suffix = tablet ? "-fern" : "";
    this.ready = Promise.all([
      loadMesh("/v2/props-v3/gras-hoch-a.glb"),
      loadMesh("/v2/props-v3/gras-hoch-b.glb"),
      loadMesh("/v2/props-v3/gras-hoch-c.glb"),
      loadMesh("/v2/props-v3/farn.glb"),
      loadMesh("/v2/props-v3/dornenranke.glb"),
      loadMesh("/v2/props-v3/schilf.glb"),
      loadMesh(`/v2/props-v3/mooskissen${suffix}.glb`),
    ]).then(([ga, gb, gc, fern, thorn, reed, moss]) => {
      const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const e = new THREE.Euler();
      const pv = new THREE.Vector3(); const sv = new THREE.Vector3();
      const addInstanced = (
        name: string, src: { geo: THREE.BufferGeometry; mat: THREE.Material } | null,
        mat: THREE.MeshStandardMaterial | null, list: PlantItem[], castShadow: boolean, sink = 0,
      ): void => {
        if (!src || !mat || list.length === 0) return;
        const mesh = new THREE.InstancedMesh(src.geo, mat, list.length);
        mesh.name = name;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          e.set(0, it.yaw, 0); q.setFromEuler(e);
          pv.set(it.x, it.y - sink, it.z); sv.set(it.sx, it.s, it.sz);
          m4.compose(pv, q, sv); mesh.setMatrixAt(i, m4);
        }
        mesh.instanceMatrix.needsUpdate = true;
        this.group.add(mesh);
        this.count += list.length;
      };
      const items = scatterBushes(total, clearing, 2.2);
      const byVariant: PlantItem[][] = [[], [], []];
      for (const it of items) byVariant[it.variant].push(it);
      const sources = [ga, gb, gc];
      for (let v = 0; v < 3; v++) {
        addInstanced("grass-bush-mesh", sources[v], prep(sources[v], [0.70, 0.80, 0.68], 0.82), byVariant[v], !tablet);
      }
      const ferns = scatterKind(tablet ? 36 : 120, clearing, 4.2, 0x1f3a, 0.65, 1.15, 5.8);
      addInstanced("fern-mesh", fern, prep(fern, [0.74, 0.84, 0.70], 0.84), ferns, !tablet);
      const thorns = scatterKind(tablet ? 24 : 70, clearing, 5.4, 0x2b4c, 0.65, 1.10, 5.2);
      addInstanced("thorn-mesh", thorn, prep(thorn, [0.95, 0.92, 0.85], 0.88), thorns, false, 0.02);
      // Schilf am Ufer
      const reeds: PlantItem[] = [];
      for (let p = 0; p < PONDS.length; p++) {
        const pond = PONDS[p];
        for (let k = 0; k < 7; k++) {
          const a = hash01(p * 23 + k, 5, 0x6a1f) * Math.PI * 2;
          const rr = pond.r + 0.35 + hash01(p, k, 0x7b2e) * 0.7;
          const x = pond.x + Math.cos(a) * rr;
          const z = pond.z + Math.sin(a) * rr;
          if (!walkableAt(x, z)) continue;
          const s = 0.78 + hash01(p + k, 9, 0x8c3d) * 0.32;
          reeds.push({ x, z, y: heightNearest(x, z), yaw: hash01(p + k, 11, 0x9d4c) * Math.PI * 2, s, sx: s, sz: s, variant: 0 });
        }
      }
      addInstanced("reed-mesh", reed, prep(reed, [0.62, 0.66, 0.54], 0.84), reeds, false, 0.03);
      // Mooskissen zwischen den Bueschen
      if (moss) {
        const mm = prep(moss, [0.26, 0.38, 0.24], 0.9);
        const mossItems: PlantItem[] = [];
        const spacing = 3.1;
        const n = Math.floor(FIELD_M / spacing);
        for (let gz = 0; gz < n && mossItems.length < (tablet ? 24 : 70); gz++) {
          for (let gx = 0; gx < n && mossItems.length < (tablet ? 24 : 70); gx++) {
            if (hash01(gx, gz, 0x3c7f) > 0.11) continue;
            const x = (gx + 0.2 + hash01(gx, gz, 0x4d81) * 0.6) * spacing;
            const z = (gz + 0.2 + hash01(gx, gz, 0x5e91) * 0.6) * spacing;
            if (Math.hypot(x - clearing.x, z - clearing.z) < 5.4) continue;
            if (cellAt(x, z) !== CELL_WALKABLE || !walkableAt(x, z)) continue;
            if (PONDS.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + 0.2)) continue;
            const y = heightNearest(x, z);
            if (y <= 0.07) continue;
            const s = 0.30 + hash01(gx, gz, 0x6fa1) * 0.38;
            mossItems.push({
              x, z, y: y - 0.03,
              yaw: hash01(gx, gz, 0x70b1) * Math.PI * 2,
              s, sx: s * (0.85 + hash01(gx, gz, 0x81c1) * 0.4), sz: s * (0.85 + hash01(gx, gz, 0x92d1) * 0.4),
              variant: 0,
            });
          }
        }
        addInstanced("moss-cushion-mesh", moss, mm, mossItems, false);
      }
    });
  }
}
