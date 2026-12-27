/**
 * v3 Boden A3/C1.6: verstreute Kiesel und kleine Steine als echte Geometrie
 * (Instanzen aus props-v3: kiesel.glb, stein-mittel.glb) mit Kontaktschatten.
 * Deterministisch gestreut, nur auf begehbaren Landzellen, Hoehe aus
 * heightNearest (inkl. Mikrorelief).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FIELD_M, cellAt, heightNearest, walkableAt } from "./worldfield";
import { CELL_WALKABLE } from "../worldgen/terrain";
import { pathWeight } from "../worldgen/worldfield";
import { getComposition } from "../worldgen/clearing";
import { PONDS } from "./landmarks";
import type { OrtDef } from "./orte/types";
import {
  blockedAt, distToPath, innerBounds, localToWorld, surfaceAt,
} from "./orte/ortGeometry";

const GROUND_DECAL_COMP = getComposition({ seed: 1234, fieldM: FIELD_M, anchor: { x: FIELD_M / 2, z: FIELD_M / 2 } });

function hash01(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function makeContactShadowTexture(): THREE.DataTexture {
  const S = 64;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot((x - c) / c, (y - c) / c);
      const a = Math.max(0, 1 - r);
      const o = (y * S + x) * 4;
      d[o] = 0; d[o + 1] = 0; d[o + 2] = 0;
      d[o + 3] = Math.round(a * a * 0.85 * 255);
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

interface ScatterItem {
  x: number;
  z: number;
  y: number;
  yaw: number;
  sx: number;
  sy: number;
  sz: number;
}

function scatter(count: number, seed: number, spacing: number, minScale: number, maxScale: number): ScatterItem[] {
  const out: ScatterItem[] = [];
  const n = Math.floor(FIELD_M / spacing);
  for (let gz = 0; gz < n && out.length < count; gz++) {
    for (let gx = 0; gx < n && out.length < count; gx++) {
      const rPick = hash01(gx, gz, seed);
      // Dichte so, dass die Zellzahl * Wahrscheinlichkeit ~ count ergibt.
      if (rPick > (count / (n * n)) * 1.15) continue;
      const x = (gx + 0.15 + hash01(gx, gz, seed + 11) * 0.7) * spacing;
      const z = (gz + 0.15 + hash01(gx, gz, seed + 23) * 0.7) * spacing;
      if (cellAt(x, z) !== CELL_WALKABLE) continue;
      const y = heightNearest(x, z);
      if (y <= 0.07) continue;
      const s = minScale + hash01(gx, gz, seed + 31) * (maxScale - minScale);
      out.push({
        x, z, y: y + 0.004,
        yaw: hash01(gx, gz, seed + 41) * Math.PI * 2,
        sx: s * (0.82 + hash01(gx, gz, seed + 51) * 0.36),
        sy: s * (0.70 + hash01(gx, gz, seed + 61) * 0.40),
        sz: s * (0.82 + hash01(gx, gz, seed + 71) * 0.36),
      });
    }
  }
  return out;
}

function scatterOrt(
  ort: OrtDef,
  heightAt: (wx: number, wz: number) => number,
  count: number,
  seed: number,
  spacing: number,
  minScale: number,
  maxScale: number,
): ScatterItem[] {
  const out: ScatterItem[] = [];
  const ib = innerBounds(ort);
  const nx = Math.ceil((ib.maxX - ib.minX) / spacing);
  const nz = Math.ceil((ib.maxZ - ib.minZ) / spacing);
  const prob = (count / (nx * nz)) * 1.15;
  for (let gz = 0; gz < nz && out.length < count; gz++) {
    for (let gx = 0; gx < nx && out.length < count; gx++) {
      if (hash01(gx, gz, seed) > prob) continue;
      const lx = ib.minX + (gx + 0.15 + hash01(gx, gz, seed + 11) * 0.7) * spacing;
      const lz = ib.minZ + (gz + 0.15 + hash01(gx, gz, seed + 23) * 0.7) * spacing;
      if (lx > ib.maxX - 0.2 || lz > ib.maxZ - 0.2) continue;
      if (surfaceAt(ort, lx, lz) === "water") continue;
      if (blockedAt(ort, lx, lz, 0.18, false, false)) continue;
      const w = localToWorld(ort, lx, lz);
      const y = heightAt(w.x, w.z);
      const s = minScale + hash01(gx, gz, seed + 31) * (maxScale - minScale);
      out.push({
        x: w.x, z: w.z, y: y + 0.004,
        yaw: hash01(gx, gz, seed + 41) * Math.PI * 2,
        sx: s * (0.82 + hash01(gx, gz, seed + 51) * 0.36),
        sy: s * (0.70 + hash01(gx, gz, seed + 61) * 0.40),
        sz: s * (0.82 + hash01(gx, gz, seed + 71) * 0.36),
      });
    }
  }
  return out;
}

interface DecalItem { x: number; y: number; z: number; yaw: number; s: number }

/** Laub, Fussabdruecke und Kieselgruppen fuer den Ort (dieselbe Atlas-Wahl
 *  wie im WorldField; Ortdatei liefert nur Oberflaechen/Wege/Teich). */
function placeOrtDecals(
  ort: OrtDef,
  tablet: boolean,
  heightAt: (wx: number, wz: number) => number,
): { footprints: DecalItem[]; leaves: DecalItem[]; pebbleDecals: DecalItem[] } {
  const footprints: DecalItem[] = [];
  const leaves: DecalItem[] = [];
  const pebbleDecals: DecalItem[] = [];
  const ib = innerBounds(ort);
  const step = 1.15;
  const nx = Math.floor((ib.maxX - ib.minX) / step);
  const nz = Math.floor((ib.maxZ - ib.minZ) / step);
  for (let gz = 0; gz < nz; gz++) {
    for (let gx = 0; gx < nx; gx++) {
      const lx = ib.minX + (gx + 0.15 + hash01(gx, gz, 0x1a31) * 0.7) * step;
      const lz = ib.minZ + (gz + 0.15 + hash01(gx, gz, 0x2b41) * 0.7) * step;
      if (lx > ib.maxX - 0.2 || lz > ib.maxZ - 0.2) continue;
      const surf = surfaceAt(ort, lx, lz);
      if (surf === "water") continue;
      if (blockedAt(ort, lx, lz, 0.12, false, false)) continue;
      const w = localToWorld(ort, lx, lz);
      const y = heightAt(w.x, w.z) + 0.014;
      const h = hash01(gx, gz, 0x3c51);
      const onPath = surf === "path" || surf === "plaza";
      const dPath = distToPath(ort, lx, lz).dist;
      const nearPath = onPath || dPath < 0.7
        || Math.hypot(lx - ort.plaza.x, lz - ort.plaza.z) < ort.plaza.r + 0.7;
      if (onPath && h < (tablet ? 0.18 : 0.26) && footprints.length < (tablet ? 28 : 110)) {
        const yaw = Math.round(hash01(gx, gz, 0x4d61) * 4) * Math.PI * 0.5
          + (hash01(gx, gz, 0x5e71) - 0.5) * 0.7;
        const s = 0.24 + hash01(gx, gz, 0x6f81) * 0.10;
        footprints.push({ x: w.x, y, z: w.z, yaw, s });
        const ox = Math.cos(yaw) * 0.20, oz = -Math.sin(yaw) * 0.20;
        const wx2 = w.x + ox, wz2 = w.z + oz;
        if (footprints.length < (tablet ? 28 : 110)) {
          footprints.push({ x: wx2, y: heightAt(wx2, wz2) + 0.014, z: wz2, yaw: yaw + 0.12, s: s * 0.96 });
        }
      } else if (h > (onPath ? 0.72 : 0.46) && leaves.length < (tablet ? 24 : 120)) {
        const yaw = hash01(gx, gz, 0x7081) * Math.PI * 2;
        const s = 0.17 + hash01(gx, gz, 0x8191) * 0.14;
        leaves.push({ x: w.x, y, z: w.z, yaw, s });
      } else if (nearPath && h > 0.86 && pebbleDecals.length < (tablet ? 8 : 20)) {
        const yaw = hash01(gx, gz, 0x92a1) * Math.PI * 2;
        const s = 0.22 + hash01(gx, gz, 0xa3b1) * 0.14;
        pebbleDecals.push({ x: w.x, y, z: w.z, yaw, s });
      }
    }
  }
  return { footprints, leaves, pebbleDecals };
}

export class GroundPebbleField {
  readonly group = new THREE.Group();
  readonly ready: Promise<void>;

  constructor(
    scene: THREE.Scene,
    tablet = false,
    ort: OrtDef | null = null,
    ortHeightAt?: (wx: number, wz: number) => number,
  ) {
    this.group.name = "ground-pebbles";
    scene.add(this.group);
    // K340: Fuer feste Orte (Friedhof) gibt es keine Streuung/Kleinkram ohne
    // Ort mehr; Kiesel, Laub und Steine stehen als feste Props in der JSON.
    if (ort) {
      this.ready = Promise.resolve();
      return;
    }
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
        console.warn(`[groundProps] ${url} nicht geladen:`, e);
        return null;
      }
    };
    const shadowTex = makeContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      color: 0x000000,
      fog: true,
    });

    const build = (
      item: { geo: THREE.BufferGeometry; mat: THREE.Material } | null,
      items: ScatterItem[],
      shadowScale: number,
    ): void => {
      if (!item || items.length === 0) return;
      const mat = item.mat as THREE.MeshStandardMaterial;
      if (mat.isMeshStandardMaterial) {
        mat.envMapIntensity = 0.5;
        mat.roughness = Math.max(0.55, mat.roughness ?? 0.8);
      }
      const mesh = new THREE.InstancedMesh(item.geo, mat, items.length);
      mesh.name = "ground-pebbles-mesh";
      mesh.castShadow = !tablet;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, items.length);
      shadows.name = "ground-pebbles-shadow";
      shadows.frustumCulled = false;
      shadows.renderOrder = 1;
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const p = new THREE.Vector3();
      const s = new THREE.Vector3();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        e.set(0, it.yaw, 0);
        q.setFromEuler(e);
        p.set(it.x, it.y, it.z);
        s.set(it.sx, it.sy, it.sz);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
        q.identity();
        p.set(it.x, it.y + 0.028, it.z);
        const sw = Math.max(it.sx, it.sz) * shadowScale;
        s.set(sw, 1, sw);
        m.compose(p, q, s);
        shadows.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
      shadows.instanceMatrix.needsUpdate = true;
      this.group.add(mesh, shadows);
    };

    const suffix = tablet ? "-fern" : "";
    this.ready = Promise.all([
      loadMesh(`/v2/props-v3/kiesel${suffix}.glb`),
      loadMesh(`/v2/props-v3/stein-mittel${suffix}.glb`),
    ]).then(([kiesel, stein]) => {
      const useOrt = ort && ortHeightAt;
      const pebbles = useOrt
        ? scatterOrt(ort, ortHeightAt, tablet ? 30 : 240, 0x51a3, 2.2, 0.35, 1.0)
        : scatter(tablet ? 30 : 240, 0x51a3, 2.2, 0.35, 1.0);
      const stones = useOrt
        ? scatterOrt(ort, ortHeightAt, tablet ? 6 : 36, 0x9c17, 4.8, 0.40, 0.95)
        : scatter(tablet ? 6 : 36, 0x9c17, 4.8, 0.40, 0.95);
      build(kiesel, pebbles, 0.85);
      build(stein, stones, 0.95);
      return this.buildDecals(tablet, ort, ortHeightAt);
    });
  }

  /** Fussabdruecke, nasses Laub und Kieselgruppen auf Wegen/Lichtung (1 Atlas,
   *  3 instanzierte Draw-Calls, Alpha-Test 0.35). */
  private async buildDecals(
    tablet: boolean,
    ort?: OrtDef | null,
    ortHeightAt?: (wx: number, wz: number) => number,
  ): Promise<void> {
    if (typeof document === "undefined") return;
    const tex = await new THREE.TextureLoader().loadAsync("/v2/textures/ground/decal_atlas.png");
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({
      map: tex, alphaTest: 0.40, alphaToCoverage: true, transparent: false, roughness: 0.92, metalness: 0.0,
      // K300: helle Bodensprenkel (Laub/Kiesel) deutlich schwaecher, vor allem im Laternenkreis.
      color: new THREE.Color().setRGB(0.30, 0.28, 0.25),
      envMapIntensity: 0.10, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      depthWrite: true, side: THREE.DoubleSide,
    });
    mat.name = "ground-decal-atlas";
    // K387: Fussspuren weich, erdfarben und kaum sichtbar statt schwarzer
    // Doppelstriche: eigene halbtransparente Matte ohne harten Alpha-Test.
    const footMat = new THREE.MeshStandardMaterial({
      map: tex, alphaTest: 0.04, transparent: true, opacity: 0.30, roughness: 1.0, metalness: 0.0,
      color: new THREE.Color().setRGB(1.0, 0.90, 0.78),
      envMapIntensity: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      depthWrite: false, side: THREE.DoubleSide,
    });
    footMat.name = "ground-decal-footprints";
    const cellGeo = (col: number, row: number): THREE.PlaneGeometry => {
      const g = new THREE.PlaneGeometry(1, 1);
      g.rotateX(-Math.PI / 2);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i), v = uv.getY(i);
        uv.setXY(i, (col + u) * 0.5, 1 - (row + (1 - v)) * 0.5);
      }
      uv.needsUpdate = true;
      return g;
    };
    const buildCell = (
      col: number, row: number,
      items: { x: number; y: number; z: number; yaw: number; s: number }[],
      material: THREE.Material = mat,
    ): void => {
      if (items.length === 0) return;
      const mesh = new THREE.InstancedMesh(cellGeo(col, row), material, items.length);
      mesh.name = "ground-decal-mesh";
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const p = new THREE.Vector3();
      const sc = new THREE.Vector3();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        e.set(0, it.yaw, 0);
        q.setFromEuler(e);
        p.set(it.x, it.y, it.z);
        sc.set(it.s, 1, it.s);
        m.compose(p, q, sc);
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
      this.group.add(mesh);
    };
    if (ort && ortHeightAt) {
      const placed = placeOrtDecals(ort, tablet, ortHeightAt);
      buildCell(0, 0, placed.footprints, footMat);
      buildCell(1, 0, placed.leaves);
      buildCell(0, 1, placed.pebbleDecals);
      return;
    }
    const pathOrClearing = (x: number, z: number): number => {
      const pw = pathWeight(x, z, 1234, FIELD_M);
      const cd = 1 - Math.min(1, Math.max(0, GROUND_DECAL_COMP.clearingDistance(x, z) / 3.0));
      return Math.max(pw, cd);
    };
    const clearOfWater = (x: number, z: number): boolean =>
      walkableAt(x, z) && cellAt(x, z) === CELL_WALKABLE &&
      !PONDS.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + 0.35);

    const footprints: { x: number; y: number; z: number; yaw: number; s: number }[] = [];
    const leaves: typeof footprints = [];
    const pebbleDecals: typeof footprints = [];
    const fStep = 1.15;
    const nf = Math.floor(FIELD_M / fStep);
    for (let gz = 0; gz < nf; gz++) {
      for (let gx = 0; gx < nf; gx++) {
        const x = (gx + 0.15 + hash01(gx, gz, 0x1a31) * 0.7) * fStep;
        const z = (gz + 0.15 + hash01(gx, gz, 0x2b41) * 0.7) * fStep;
        if (!clearOfWater(x, z)) continue;
        const w = pathOrClearing(x, z);
        const y = heightNearest(x, z) + 0.014;
        const h = hash01(gx, gz, 0x3c51);
        if (w > 0.28 && h < (tablet ? 0.20 : 0.30) && footprints.length < (tablet ? 28 : 110)) {
          const yaw = Math.round(hash01(gx, gz, 0x4d61) * 4) * Math.PI * 0.5 + (hash01(gx, gz, 0x5e71) - 0.5) * 0.7;
          const s = 0.24 + hash01(gx, gz, 0x6f81) * 0.10;
          footprints.push({ x, y, z, yaw, s });
          // zweiter, versetzter Abdruck (Schrittpaar)
          const ox = Math.cos(yaw) * 0.20, oz = -Math.sin(yaw) * 0.20;
          if (clearOfWater(x + ox, z + oz) && footprints.length < (tablet ? 28 : 110)) {
            footprints.push({ x: x + ox, y: heightNearest(x + ox, z + oz) + 0.014, z: z + oz, yaw: yaw + 0.12, s: s * 0.96 });
          }
        } else if (w > 0.10 && h > 0.52 && leaves.length < (tablet ? 70 : 420)) {
          const yaw = hash01(gx, gz, 0x7081) * Math.PI * 2;
          const s = 0.17 + hash01(gx, gz, 0x8191) * 0.14;
          leaves.push({ x, y, z, yaw, s });
        } else if (h > 0.88 && pebbleDecals.length < (tablet ? 24 : 80)) {
          const yaw = hash01(gx, gz, 0x92a1) * Math.PI * 2;
          const s = 0.22 + hash01(gx, gz, 0xa3b1) * 0.14;
          pebbleDecals.push({ x, y, z, yaw, s });
        }
      }
    }
    // Laub auch am Rand (Baeume/Teiche): breiter gueltiger Bereich, mehr Blattwerk
    for (let i = leaves.length; i < (tablet ? 90 : 520); i++) {
      const x = 48 + hash01(i, 3, 0xb4c1) * 38;
      const z = 48 + hash01(i, 7, 0xc5d1) * 38;
      if (!clearOfWater(x, z)) continue;
      leaves.push({
        x, y: heightNearest(x, z) + 0.014, z,
        yaw: hash01(i, 11, 0xd6e1) * Math.PI * 2,
        s: 0.16 + hash01(i, 13, 0xe7f1) * 0.15,
      });
    }
    buildCell(0, 0, footprints, footMat);
    buildCell(1, 0, leaves);
    buildCell(0, 1, pebbleDecals);
  }
}
