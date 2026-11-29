/**
 * Gelände-Chunk-Ring für den HD-2D-Spike (M11-proto).
 *
 * Leitfaden §7.1: Chunks 32 × 32 m, Höhenraster 1 m (33×33 Höhen pro Chunk),
 * Ring um den Spieler, Höhe nur als Kulisse (begehbar nahezu eben ≤ 0,5 m).
 * Höhen kommen aus einem Test-Seed (deterministisch, gleicher Seed → gleiche Welt).
 * Boden: Pixel-Textur 32 Texel/m (Nearest, Mipmaps nur hier — §6.1), Toon-Lambert 3 Stufen.
 */
import * as THREE from "three";
import { PAL } from "../palette";
import { mulberry32 } from "./mockSim";
import { toonGradientMap } from "./materials";

export const CHUNK_SIZE = 32; // Meter
export const HEIGHT_GRID = 33; // 33×33 Höhen pro Chunk (1 m Raster)

const TERRAIN_SEED = 4242;
/** Sichtbarer Ring: 3×3 Chunks um den Spieler (Leitfaden: sichtbar + 1). */
const RADIUS = 1;

// ---------- deterministische Höhenfunktion (Test-Seed) ----------

function hash2(ix: number, iz: number, seed: number): number {
  let h = (ix * 374761393 + iz * 668265263 + seed * 69069) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Value-Noise, bilinear mit Smoothstep — zwei Oktaven. */
function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
}

/**
 * Geländehöhe in Metern. Sanfte Wellen ≤ 0,5 m (begehbare Fläche bleibt eben,
 * Leitfaden §7.1) + eine größere, langwellige Fern-Form als Kulisse.
 */
export function terrainHeight(x: number, z: number): number {
  const fine = valueNoise(x / 22, z / 22, TERRAIN_SEED) * 0.9;
  const broad = valueNoise(x / 60, z / 60, TERRAIN_SEED + 7) * 1.6;
  return (fine - 0.45) * 0.3 + (broad - 0.5) * 0.6;
}

// ---------- Boden-Textur (32 Texel/m, aus src/palette.ts) ----------

const GROUND_TEX_PX = 128; // 128 px = 4 m bei 32 Texel/m

function makeGroundTexture(rng: () => number): THREE.Texture {
  const s = GROUND_TEX_PX;
  const cv = document.createElement("canvas");
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(s, s);
  const data = img.data;

  const base = PAL[30]; // marsh — Moorgras
  const dark = PAL[29]; // mossDark
  const darker = PAL[28]; // mossNight
  const light = PAL[31]; // marshLight
  const patchNoise = (px: number, pz: number) => valueNoise(px / 9, pz / 9, 99);

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      // 2×2-Gruppierung wie v1 (keine Einzelpixel-Rauschflecken)
      const gx = x - (x % 2);
      const gy = y - (y % 2);
      const n = patchNoise(gx, gy) + (rng() - 0.5) * 0.12;
      let c: number;
      if (n < 0.30) c = darker;
      else if (n < 0.52) c = dark;
      else if (n < 0.88) c = base;
      else c = light;
      data[(y * s + x) * 4] = (c >> 16) & 0xff;
      data[(y * s + x) * 4 + 1] = (c >> 8) & 0xff;
      data[(y * s + x) * 4 + 2] = c & 0xff;
      data[(y * s + x) * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter; // 32 Texel/m, kein Bilinears — §6.1
  tex.minFilter = THREE.LinearMipmapLinearFilter; // trilinear: lineares Verkleinern (Dom OK) — kein Nearest-Rauschen in fern
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  return tex;
}

// ---------- Chunk-Ring ----------

export class TerrainRing {
  readonly group = new THREE.Group();
  private readonly chunks = new Map<string, THREE.Mesh>();
  private material: THREE.MeshToonMaterial | THREE.MeshBasicMaterial;
  private readonly geoCache: THREE.PlaneGeometry;

  constructor() {
    const rng = mulberry32(TERRAIN_SEED + 1);
    const tex = makeGroundTexture(rng);
    // 32 Texel/m: Textur deckt 4 m ab → UV-Skala 1/4 pro Meter
    // MeshToonMaterial = Toon-Lambert (3 Stufen) in three 0.187 (gradientMap nur dort).
    this.material = new THREE.MeshToonMaterial({
      map: tex,
      gradientMap: toonGradientMap(),
    });
    // Einmalige Geometrie: 32×32 m, 32 Segmente (1-m-Raster → 33×33 Verts).
    // Höhen werden pro Chunk per Vertex-Setzung aus terrainHeight() befüllt.
    this.geoCache = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, HEIGHT_GRID - 1, HEIGHT_GRID - 1);
    this.geoCache.rotateX(-Math.PI / 2); // XZ-Ebene, +y = oben
  }

  /** Erzeugt/aktualisiert den Ring um (cx, cz) in Chunk-Koordinaten. */
  update(centerX: number, centerZ: number): void {
    const ccx = Math.round(centerX / CHUNK_SIZE);
    const ccz = Math.round(centerZ / CHUNK_SIZE);
    const wanted = new Set<string>();
    for (let dz = -RADIUS; dz <= RADIUS; dz++) {
      for (let dx = -RADIUS; dx <= RADIUS; dx++) {
        const key = `${ccx + dx},${ccz + dz}`;
        wanted.add(key);
        if (!this.chunks.has(key)) this.chunks.set(key, this.buildChunk(ccx + dx, ccz + dz));
      }
    }
    for (const [key, mesh] of this.chunks) {
      if (!wanted.has(key)) {
        this.group.remove(mesh);
        mesh.geometry.dispose(); // Geo-Cache-Klone freigeben (kein GPU-Leak bei Chunk-Churn)
        this.chunks.delete(key);
      }
    }
  }

  /** Probe: Toon durch Basic ersetzen (Isolation von Licht/Toon-Fehlern). */
  setDebugBasic(): void {
    this.material.dispose();
    this.material = new THREE.MeshBasicMaterial({ map: this.material.map });
    for (const mesh of this.chunks.values()) mesh.material = this.material;
  }

  private buildChunk(cx: number, cz: number): THREE.Mesh {
    const geo = this.geoCache.clone();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const ox = cx * CHUNK_SIZE;
    const oz = cz * CHUNK_SIZE;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + ox;
      const wz = pos.getZ(i) + oz;
      pos.setY(i, terrainHeight(wx, wz));
    }
    pos.needsUpdate = true;
    // Analytische Normalen über terrainHeight() (zentrale Differenz): identisch an
    // Chunk-Nähten → keine hellen Normal-Kanten zwischen Chunks.
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + ox;
      const wz = pos.getZ(i) + oz;
      const dhdx = terrainHeight(wx + 0.5, wz) - terrainHeight(wx - 0.5, wz);
      const dhdz = terrainHeight(wx, wz + 0.5) - terrainHeight(wx, wz - 0.5);
      const inv = 1 / Math.hypot(dhdx, 1, dhdz);
      nrm.setXYZ(i, -dhdx * inv, inv, -dhdz * inv);
    }
    nrm.needsUpdate = true;
    // UV über Weltkoordinaten: 1 UV-Einheit = 4 m (Textur deckt 4 m ab)
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (pos.getX(i) + ox) / 4, -(pos.getZ(i) + oz) / 4);
    }
    uv.needsUpdate = true;

    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set(ox, 0, oz);
    mesh.receiveShadow = true; // Mond-Schatten auf Gelände — §10
    mesh.castShadow = false;
    this.group.add(mesh);
    return mesh;
  }
}
