/**
 * K96: unregelmaessiges Teichufer fuer den festen Friedhof (OrtDef-Wasser).
 *
 * Ergaenzt die glatte Wasser-Ellipse um:
 * - einen gebuckelten, unterschiedlich breiten Schlammrand (eigene Geometrie,
 *   bedeckt die Wasserlinie unregelmaessig),
 * - Schilf-Horste (schilf.glb) in Buescheln mit Luecken,
 * - Totholz (totholz.glb) am und im Wasser,
 * - Steine/Kiesel (stein-mittel.glb, kiesel.glb) im Schlamm und flachen Wasser.
 *
 * Statisch, deterministisch (Hash statt Zufall), je Modell ein InstancedMesh.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { fetchGlbBuffer } from "./propsGltf";
import { toTabletLambert } from "./tabletMaterial";
import { localToWorld } from "./orte/ortGeometry";
import type { OrtDef } from "./orte/types";

function hash01(x: number, z: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function ellipseRmul(a: number, seed: number): number {
  return 1
    + 0.052 * Math.sin(a * 3 + 0.6 + seed)
    + 0.034 * Math.sin(a * 7 + 1.4 + seed * 0.7)
    + 0.021 * Math.sin(a * 13 + 2.1 + seed * 1.3)
    + 0.012 * Math.sin(a * 23 + 0.5 + seed * 0.4);
}

function ellipseWidth(a: number, seed: number): number {
  const lobe = 0.5 + 0.5 * Math.sin(a * 3 + 1.1 + seed);
  return 0.09
    + 0.40 * Math.pow(lobe, 1.6)
    + 0.15 * (0.5 + 0.5 * Math.sin(a * 7 + 0.7 + seed * 0.6))
    + 0.07 * (0.5 + 0.5 * Math.sin(a * 13 + 1.9 + seed * 1.1));
}

interface LoadedModel {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  size: THREE.Vector3;
}

export class PondShoreField {
  readonly group = new THREE.Group();
  readonly ready: Promise<void>;

  constructor(
    scene: THREE.Scene,
    private readonly ort: OrtDef,
    private readonly heightAt: (wx: number, wz: number) => number,
    private readonly tablet = false,
  ) {
    this.group.name = "pond-shore";
    scene.add(this.group);
    this.buildBanks();
    if (typeof document === "undefined" || typeof fetch === "undefined") {
      this.ready = Promise.resolve();
      return;
    }
    this.ready = this.buildScatter().catch((e) => {
      console.warn("[pondShore] Modelle nicht geladen:", e);
    });
  }

  private pondPoints(a: number, radial: number, w: { x: number; z: number; w: number; d: number }, seed: number): { x: number; z: number; lx: number; lz: number } {
    const rx = w.w * 0.5, rz = w.d * 0.5;
    const mul = ellipseRmul(a, seed) * radial;
    const lx = w.x + Math.cos(a) * rx * mul;
    const lz = w.z + Math.sin(a) * rz * mul;
    const p = localToWorld(this.ort, lx, lz);
    return { x: p.x, z: p.z, lx, lz };
  }

  private buildBanks(): void {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const seg = 96;
    const rings = 5;
    let seed = 0.4;
    for (const w of this.ort.water) {
      if (w.shape !== "ellipse") continue;
      seed += 1.7;
      const rx = w.w * 0.5, rz = w.d * 0.5;
      const yWater = w.surfaceY;
      const base = pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const mul = ellipseRmul(a, seed);
        const width = ellipseWidth(a, seed);
        const rr = [mul * 0.95, mul, mul + width * 0.36, mul + width * 0.70, mul + width];
        for (let k = 0; k < rings; k++) {
          const lx = w.x + Math.cos(a) * rx * rr[k];
          const lz = w.z + Math.sin(a) * rz * rr[k];
          const p = localToWorld(this.ort, lx, lz);
          let y: number;
          if (k === 0) y = yWater - 0.05;
          else if (k === 1) y = yWater + 0.004 + 0.004 * Math.sin(a * 19 + seed);
          else if (k === 2) y = yWater + 0.015 + 0.006 * Math.sin(a * 11 + 1.3 + seed);
          else if (k === 3) y = yWater + 0.009 + 0.008 * Math.sin(a * 13 + 0.5 + seed);
          else y = Math.max(yWater + 0.004, this.heightAt(p.x, p.z) + 0.002 + 0.006 * Math.sin(a * 17 + seed));
          pos.push(p.x, y, p.z);
          uv.push(p.x / 2.2, p.z / 2.2);
        }
        if (i < seg) {
          for (let k = 0; k < rings - 1; k++) {
            const b = base + i * rings + k;
            idx.push(b, b + rings, b + 1, b + 1, b + rings, b + rings + 1);
          }
        }
      }
    }
    if (pos.length === 0) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = this.tablet
      ? new THREE.MeshLambertMaterial({ color: new THREE.Color(0.36, 0.32, 0.27), side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({
          color: new THREE.Color(0.36, 0.32, 0.27),
          roughness: 0.62,
          metalness: 0,
          envMapIntensity: 0.2,
          side: THREE.DoubleSide,
        });
    mat.name = "pond-shore-mud";
    const bank = new THREE.Mesh(geo, mat);
    bank.name = "pond-shore-bank";
    bank.receiveShadow = true;
    this.group.add(bank);
    if (typeof document === "undefined") return;
    // Schlamm-Scan nachladen (Farbe/Normale), Fallback bleibt einfarbig.
    const loader = new THREE.TextureLoader();
    Promise.all([
      loader.loadAsync("/v2/textures/ground/mud/color.jpg"),
      loader.loadAsync("/v2/textures/ground/mud/normal.jpg"),
    ]).then(([map, nrm]) => {
      for (const t of [map, nrm]) {
        t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = this.tablet ? 2 : 4;
      }
      map.colorSpace = THREE.SRGBColorSpace;
      nrm.colorSpace = THREE.NoColorSpace;
      mat.map = map;
      mat.normalMap = nrm;
      mat.normalScale.setScalar(1.15);
      mat.color.setRGB(0.44, 0.40, 0.34);
      mat.needsUpdate = true;
    }).catch(() => { /* Fallback einfarbig */ });
  }

  private async loadModel(url: string, tint: [number, number, number], rough: number): Promise<LoadedModel | null> {
    try {
      const buf = await fetchGlbBuffer(url);
      const gltf = await new GLTFLoader().parseAsync(buf, "");
      gltf.scene.updateMatrixWorld(true);
      let src: THREE.Mesh | null = null;
      gltf.scene.traverse((o) => {
        if (!src && (o as THREE.Mesh).isMesh) src = o as THREE.Mesh;
      });
      if (!src) return null;
      const m = src as THREE.Mesh;
      const geo = m.geometry.clone();
      geo.applyMatrix4(m.matrixWorld);
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      const size = new THREE.Vector3();
      bb.getSize(size);
      geo.translate(-(bb.min.x + bb.max.x) * 0.5, -bb.min.y, -(bb.min.z + bb.max.z) * 0.5);
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      const srcMat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      const mat = srcMat.clone();
      mat.envMapIntensity = 0.35;
      mat.roughness = Math.max(rough, mat.roughness ?? rough);
      mat.metalness = 0;
      mat.side = THREE.DoubleSide;
      mat.color.multiply(new THREE.Color(...tint));
      for (const t of [mat.map, mat.emissiveMap]) if (t) t.colorSpace = THREE.SRGBColorSpace;
      for (const t of [mat.normalMap, mat.roughnessMap, mat.metalnessMap]) if (t) t.colorSpace = THREE.NoColorSpace;
      const outMat: THREE.Material = this.tablet && mat.isMeshStandardMaterial ? toTabletLambert(mat) : mat;
      return { geo, mat: outMat, size };
    } catch {
      return null;
    }
  }

  private addInstances(
    name: string,
    model: LoadedModel | null,
    items: { x: number; y: number; z: number; yaw: number; tiltX?: number; tiltZ?: number; s: number; sx?: number; sy?: number; sz?: number }[],
    castShadow = false,
  ): void {
    if (!model || items.length === 0) return;
    const mesh = new THREE.InstancedMesh(model.geo, model.mat, items.length);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      e.set(it.tiltX ?? 0, it.yaw, it.tiltZ ?? 0);
      q.setFromEuler(e);
      p.set(it.x, it.y, it.z);
      s.set(it.sx ?? it.s, it.sy ?? it.s, it.sz ?? it.s);
      m4.compose(p, q, s);
      mesh.setMatrixAt(i, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);
  }

  private async buildScatter(): Promise<void> {
    const [reed, deadwood, stone, pebble] = await Promise.all([
      this.loadModel("/v2/props-v3/schilf.glb", [0.66, 0.70, 0.56], 0.84),
      this.loadModel("/v2/props-v3/totholz.glb", [0.72, 0.70, 0.66], 0.86),
      this.loadModel("/v2/props-v3/stein-mittel.glb", [0.60, 0.60, 0.58], 0.84),
      this.loadModel("/v2/props-v3/kiesel.glb", [0.58, 0.58, 0.56], 0.86),
    ]);
    const reeds: { x: number; y: number; z: number; yaw: number; tiltX?: number; tiltZ?: number; s: number; sx?: number; sy?: number; sz?: number }[] = [];
    const woods: typeof reeds = [];
    const stones: typeof reeds = [];
    const pebbles: typeof reeds = [];
    let seed = 0;
    for (const w of this.ort.water) {
      if (w.shape !== "ellipse") continue;
      seed += 1;
      const yWater = w.surfaceY;
      // Schilf: 8 ungleiche Horstbaender mit Luecken (nicht rundum gleich).
      const beds = [0.18, 0.92, 1.52, 2.38, 3.04, 3.86, 4.72, 5.48];
      // K120: Schilf kostete 64k Tris (22 Instanzen); Tablet 2 je Horst.
      const perBed = this.tablet ? 2 : 4;
      for (let b = 0; b < beds.length; b++) {
        const baseA = beds[b] + seed * 0.4;
        const n = perBed - (hash01(b, seed, 0x11) > 0.66 ? 1 : 0);
        for (let k = 0; k < n; k++) {
          const a = baseA + (hash01(b * 7 + k, seed, 0x23) - 0.5) * 0.40;
          const radial = 0.94 + hash01(b * 5 + k, seed, 0x37) * 0.20;
          const p = this.pondPoints(a, radial, w, seed * 0.6);
          const y = radial < 1.02 ? yWater - 0.035 : this.heightAt(p.x, p.z) - 0.025;
          const s = 0.92 + hash01(b * 11 + k, seed, 0x49) * 0.62;
          reeds.push({
            x: p.x, y, z: p.z,
            yaw: hash01(b * 13 + k, seed, 0x5b) * Math.PI * 2,
            tiltX: (hash01(b + k, seed, 0x6d) - 0.5) * 0.14,
            tiltZ: (hash01(b + k, seed, 0x7f) - 0.5) * 0.14,
            s, sx: s * (1.0 + hash01(b + k, seed, 0x81) * 0.45), sz: s * (1.0 + hash01(b + k, seed, 0x93) * 0.45),
          });
        }
      }
      // Totholz: 3 Stuecke schraeg am Ufer, eines halb im Wasser.
      const woodAngles = [0.66, 2.16, 4.02, 5.12];
      const woodN = this.tablet ? 2 : 3;
      for (let k = 0; k < woodN; k++) {
        const a = woodAngles[k] + seed * 0.25;
        const radial = k === 1 ? 0.93 : 1.03 + hash01(k, seed, 0xa5) * 0.10;
        const p = this.pondPoints(a, radial, w, seed * 0.6);
        const h = 0.55 + hash01(k * 3, seed, 0xb7) * 0.30;
        const s = deadwood ? h / Math.max(0.05, deadwood.size.y) : 1;
        const y = radial < 1.0 ? yWater - 0.035 : this.heightAt(p.x, p.z) - 0.02;
        woods.push({
          x: p.x, y, z: p.z,
          yaw: a + Math.PI * 0.5 + (hash01(k, seed, 0xc9) - 0.5) * 0.5,
          tiltX: (hash01(k, seed, 0xdb) - 0.5) * 0.12,
          tiltZ: (hash01(k, seed, 0xed) - 0.5) * 0.12,
          s, sx: s, sy: s, sz: s,
        });
      }
      // Steine: 8 groessere, 18 Kiesel im Schlamm und flachen Wasser.
      const stoneN = this.tablet ? 5 : 8;
      for (let k = 0; k < stoneN; k++) {
        const a = (k / stoneN) * Math.PI * 2 + (hash01(k, seed, 0x101) - 0.5) * 0.55;
        const radial = 0.92 + hash01(k, seed, 0x113) * 0.42;
        const p = this.pondPoints(a, radial, w, seed * 0.6);
        const targetH = 0.18 + hash01(k, seed, 0x125) * 0.24;
        const s = stone ? targetH / Math.max(0.05, stone.size.y) : 1;
        const y = radial < 1.0 ? yWater - targetH * 0.45 : this.heightAt(p.x, p.z) - targetH * 0.16;
        stones.push({
          x: p.x, y, z: p.z,
          yaw: hash01(k, seed, 0x137) * Math.PI * 2,
          tiltX: (hash01(k, seed, 0x149) - 0.5) * 0.25,
          tiltZ: (hash01(k, seed, 0x15b) - 0.5) * 0.25,
          s, sx: s * (0.85 + hash01(k, seed, 0x16d) * 0.4), sz: s * (0.85 + hash01(k, seed, 0x17f) * 0.4),
        });
      }
      const pebbleN = this.tablet ? 16 : 30;
      for (let k = 0; k < pebbleN; k++) {
        const a = hash01(k, seed, 0x191) * Math.PI * 2;
        const radial = 0.90 + hash01(k, seed, 0x1a3) * 0.55;
        const p = this.pondPoints(a, radial, w, seed * 0.6);
        const targetH = 0.10 + hash01(k, seed, 0x1b5) * 0.15;
        const s = pebble ? targetH / Math.max(0.04, pebble.size.y) : 1;
        const y = radial < 1.0 ? yWater - targetH * 0.5 : this.heightAt(p.x, p.z) - targetH * 0.22;
        pebbles.push({
          x: p.x, y, z: p.z,
          yaw: hash01(k, seed, 0x1c7) * Math.PI * 2,
          tiltX: (hash01(k, seed, 0x1d9) - 0.5) * 0.3,
          tiltZ: (hash01(k, seed, 0x1eb) - 0.5) * 0.3,
          s, sx: s * (0.85 + hash01(k, seed, 0x1fd) * 0.45), sz: s * (0.85 + hash01(k, seed, 0x20f) * 0.45),
        });
      }
    }
    this.addInstances("pond-shore-reeds", reed, reeds, false);
    this.addInstances("pond-shore-deadwood", deadwood, woods, false);
    this.addInstances("pond-shore-stones", stone, stones, false);
    this.addInstances("pond-shore-pebbles", pebble, pebbles, false);
  }
}
