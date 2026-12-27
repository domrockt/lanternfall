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
import { buildOrtGroundMaskData } from "./orte/ortGroundMask";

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
    // K510: Ufer als weicher Uebergang Gras -> Matsch -> nasser Matsch ->
    // Wasser ueber 0,8-1,6 m, aus Bodenhoehe + Rauschen; die feste
    // Naesse-Karte (K507, A-Kanal der Bodenmaske) wird mitbenutzt, nichts
    // doppelt gebaut. Keine einfarbige Flaeche, keine harte Kante.
    const mask = buildOrtGroundMaskData(this.ort, 128);
    const sampleWet = (wx: number, wz: number): number => {
      const S = mask.size, W = mask.worldM;
      const fx = Math.min(S - 1.001, Math.max(0, (wx / W) * S - 0.5));
      const fz = Math.min(S - 1.001, Math.max(0, (wz / W) * S - 0.5));
      const x0 = Math.floor(fx), z0 = Math.floor(fz);
      const tx = fx - x0, tz = fz - z0;
      const o00 = (z0 * S + x0) * 4 + 3;
      const o10 = (z0 * S + x0 + 1) * 4 + 3;
      const o01 = ((z0 + 1) * S + x0) * 4 + 3;
      const o11 = ((z0 + 1) * S + x0 + 1) * 4 + 3;
      const a = mask.data[o00], b = mask.data[o10], c = mask.data[o01], d = mask.data[o11];
      return ((a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * tz) / 255;
    };

    const pos: number[] = [];
    const uv: number[] = [];
    const shore: number[] = [];
    const idx: number[] = [];
    const seg = 128;
    const rings = 9;
    let seed = 0.4;
    for (const w of this.ort.water) {
      if (w.shape !== "ellipse") continue;
      seed += 1.7;
      const rx = w.w * 0.5, rz = w.d * 0.5;
      const meanR = (rx + rz) * 0.5;
      const yWater = w.surfaceY;
      const base = pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const mul = ellipseRmul(a, seed);
        // Uebergangsbreite 0,8 bis 1,6 m, organisch wechselnd.
        const wN = 0.5 + 0.30 * Math.sin(a * 2 + seed * 1.3) + 0.20 * Math.sin(a * 5 + seed * 0.7);
        const widthM = 0.8 + 0.8 * Math.min(1, Math.max(0, wN));
        const qInner = mul * 0.94;
        const qOuter = mul + widthM / meanR;
        for (let k = 0; k < rings; k++) {
          const t = k / (rings - 1);
          const q = qInner + (qOuter - qInner) * t;
          const lx = w.x + Math.cos(a) * rx * q;
          const lz = w.z + Math.sin(a) * rz * q;
          const p = localToWorld(this.ort, lx, lz);
          const gh = this.heightAt(p.x, p.z);
          const sM = (q - mul) * meanR; // Meter vor/nach der Wasserlinie
          let y: number;
          if (sM < 0) {
            y = yWater - 0.035 + 0.012 * Math.sin(a * 9 + seed);
          } else {
            const ripple = 0.006 * Math.sin(a * 13 + 0.5 + seed) + 0.004 * Math.sin(a * 29 + seed * 2.1);
            y = Math.max(yWater - 0.012, gh + 0.006 + ripple * Math.min(1, sM / 0.35));
          }
          pos.push(p.x, y, p.z);
          uv.push(p.x / 2.2, p.z / 2.2);
          shore.push(sM, gh - yWater, sampleWet(p.x, p.z));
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
    geo.setAttribute("aShore", new THREE.Float32BufferAttribute(shore, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.34, 0.32, 0.29),
      roughness: 0.88,
      metalness: 0,
      envMapIntensity: 0.2,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    mat.name = "pond-shore-mud";
    // K510: Material-Uebergang im Shader (Gras/Matsch/nasser Matsch/Wasser).
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 aShore;\nvarying vec3 vShore;\nvarying vec2 vShoreXZ;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vShore = aShore;\n  vShoreXZ = (modelMatrix * vec4(position, 1.0)).xz;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
varying vec3 vShore;
varying vec2 vShoreXZ;
float shHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float shNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(shHash(i), shHash(i + vec2(1.0, 0.0)), u.x),
             mix(shHash(i + vec2(0.0, 1.0)), shHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float shFbm(vec2 p) { return shNoise(p) * 0.62 + shNoise(p * 2.37 + 5.1) * 0.38; }`)
        .replace("#include <map_fragment>", `#include <map_fragment>
  float shN = shFbm(vShoreXZ * 1.35);
  float shS = vShore.x;                 // Meter vor der Wasserlinie
  float shWetMask = vShore.z;           // K507-Naesse-Karte (A)
  float shD = shS + (shN - 0.5) * 0.55; // Rauschen verschiebt die Grenzen
  float shGrass = smoothstep(0.55, 1.25, shD) * (1.0 - 0.75 * smoothstep(0.55, 0.85, shWetMask));
  float shWet = (1.0 - smoothstep(0.08, 0.55, shD)) * (0.62 + 0.38 * shWetMask);
  shWet = max(shWet, smoothstep(0.55, 0.80, shWetMask) * (1.0 - smoothstep(0.55, 1.05, shD)) * 0.75);
  vec3 shMud = diffuseColor.rgb * vec3(0.54, 0.52, 0.48) + vec3(0.014, 0.013, 0.011) * shN;
  vec3 shGrassCol = mix(vec3(0.075, 0.092, 0.058), vec3(0.115, 0.135, 0.078), shN);
  vec3 shWetCol = vec3(0.040, 0.043, 0.042) + vec3(0.018, 0.022, 0.026) * shN;
  vec3 shBase = mix(shMud, shGrassCol, shGrass);
  shBase = mix(shBase, shWetCol, clamp(shWet, 0.0, 1.0));
  diffuseColor.rgb = shBase;
  float shAlphaOut = 1.0 - smoothstep(1.05, 1.48, shD);
  float shAlphaIn = smoothstep(-0.38, -0.06, shD);
  diffuseColor.a = shAlphaOut * mix(0.88, 1.0, shAlphaIn);`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.32, clamp(shWet, 0.0, 1.0));`);
    };
    mat.customProgramCacheKey = () => "pond-shore-k510";
    const bank = new THREE.Mesh(geo, mat);
    bank.name = "pond-shore-bank";
    bank.receiveShadow = true;
    bank.renderOrder = 0;
    this.group.add(bank);
    if (typeof document === "undefined") return;
    // Schlamm-Scan nachladen (Farbe/Normale); der Shader neutralisiert den
    // Warmton und mischt Gras/nassen Matsch nach Hoehe/Naesse/Rauschen.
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
      mat.needsUpdate = true;
    }).catch(() => { /* Fallback: prozedurale Farbe */ });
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
