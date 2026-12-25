/**
 * Mischmaske des Ort-Bodens aus der Ortdatei (Spur UMGEBUNG, K61).
 *
 * Die Ortdatei steuert nur Wege/Platz, Gras, Grabfelder und Teich; daraus
 * entsteht dieselbe 4-Kanal-Maske wie im WorldField (R Moos/Gras, G Weg/Erde,
 * B Grab/Fels, A Naehe). Die Uebergaenge sind mit Wert-Rauschen verbreitert
 * und unregelmaessig (keine geraden Kanten). Die Maske deckt wie im
 * WorldField 128 x 128 m Weltkoordinaten ab (Shader: gwp / 128.0); der Ort
 * liegt mit centerWorld 64/64 darin.
 */
import * as THREE from "three";
import type { OrtDef } from "./types";
import { distToSegment, worldToLocal } from "./ortGeometry";

export const ORT_GROUND_MASK_SIZE = 512;
export const ORT_GROUND_MASK_WORLD_M = 128;

function hash2(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, z: number, salt: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const fx = x - xi, fz = z - zi;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(xi, zi, salt), b = hash2(xi + 1, zi, salt);
  const c = hash2(xi, zi + 1, salt), d = hash2(xi + 1, zi + 1, salt);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, salt: number): number {
  let v = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < 3; o++) {
    v += vnoise(x, z, salt + o * 17) * amp;
    norm += amp;
    x = x * 2.03 + 11.7;
    z = z * 2.01 - 7.3;
    amp *= 0.5;
  }
  return v / norm;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export interface OrtGroundMaskData {
  size: number;
  worldM: number;
  data: Uint8Array;
}

/** Reine Maskendaten (fuer Tests und Textur). */
export function buildOrtGroundMaskData(ort: OrtDef, size = ORT_GROUND_MASK_SIZE): OrtGroundMaskData {
  const data = new Uint8Array(size * size * 4);
  const S = ORT_GROUND_MASK_WORLD_M;
  for (let py = 0; py < size; py++) {
    const wz = ((py + 0.5) / size) * S;
    for (let px = 0; px < size; px++) {
      const wx = ((px + 0.5) / size) * S;
      const l = worldToLocal(ort, wx, wz);
      const lx = l.x, lz = l.z;

      // Wege + runder Platz (negativ innerhalb).
      let dPath = Infinity;
      for (const p of ort.paths) {
        const half = p.widthM * 0.5;
        for (let i = 0; i + 1 < p.points.length; i++) {
          const a = p.points[i], b = p.points[i + 1];
          const d = distToSegment(lx, lz, a.x, a.z, b.x, b.z) - half;
          if (d < dPath) dPath = d;
        }
      }
      const pl = ort.plaza;
      const dPlaza = Math.hypot(lx - pl.x, lz - pl.z) - pl.r;
      if (dPlaza < dPath) dPath = dPlaza;

      // Grabfelder (Rechtecke, negativ innerhalb).
      let dGrave = Infinity;
      for (const f of ort.graveFields) {
        const d = Math.max(Math.abs(lx - f.x) - f.w * 0.5, Math.abs(lz - f.z) - f.d * 0.5);
        if (d < dGrave) dGrave = d;
      }

      // Teich (Ellipse/Rechteck, negativ innerhalb).
      let dWater = Infinity;
      for (const w of ort.water) {
        let d: number;
        if (w.shape === "ellipse") {
          const rx = w.w * 0.5, rz = w.d * 0.5;
          const q = Math.hypot((lx - w.x) / Math.max(1e-4, rx), (lz - w.z) / Math.max(1e-4, rz));
          d = (q - 1) * Math.min(rx, rz);
        } else {
          d = Math.max(Math.abs(lx - w.x) - w.w * 0.5, Math.abs(lz - w.z) - w.d * 0.5);
        }
        if (d < dWater) dWater = d;
      }

      // Weiche, unregelmaessige Kanten (Rauschen verschiebt die Grenzen).
      const nPath = (fbm(lx * 0.35, lz * 0.35, 0x21) - 0.5) * 1.7
        + (fbm(lx * 1.10, lz * 1.10, 0x22) - 0.5) * 0.5;
      const nGrave = (fbm(lx * 0.45, lz * 0.45, 0x31) - 0.5) * 1.5
        + (fbm(lx * 1.30, lz * 1.30, 0x32) - 0.5) * 0.4;
      const nWater = (fbm(lx * 0.55, lz * 0.55, 0x41) - 0.5) * 0.9;
      const pathK = 1 - smoothstep(-0.25, 1.05, dPath + nPath);
      const graveK = (1 - smoothstep(-0.20, 0.95, dGrave + nGrave)) * 0.95;
      const waterK = 1 - smoothstep(-0.25, 0.75, dWater + nWater);

      const baseGrass = Math.max(0, 1 - Math.max(pathK, graveK, waterK));
      const patch = 0.78 + 0.22 * fbm(lx * 0.22, lz * 0.22, 0x51);
      const fine = 0.86 + 0.14 * fbm(lx * 0.70, lz * 0.70, 0x52);
      const grassK = Math.min(1, baseGrass * patch * fine);

      const rimK = 1 - smoothstep(0.0, 1.8, dWater);
      const wetK = Math.min(1, Math.max(0,
        waterK * 0.90 + pathK * 0.42 + rimK * 0.35
        + 0.30 * (fbm(lx * 0.42, lz * 0.42, 0x61) - 0.45)));

      const o = (py * size + px) * 4;
      data[o] = Math.round(Math.min(1, Math.max(0, grassK)) * 255);
      data[o + 1] = Math.round(Math.min(1, Math.max(0, pathK)) * 255);
      data[o + 2] = Math.round(Math.min(1, Math.max(0, graveK)) * 255);
      data[o + 3] = Math.round(Math.min(1, Math.max(0, wetK)) * 255);
    }
  }
  return { size, worldM: S, data };
}

export function makeOrtGroundMaskTexture(ort: OrtDef, size = ORT_GROUND_MASK_SIZE): THREE.DataTexture {
  const { data } = buildOrtGroundMaskData(ort, size);
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}
