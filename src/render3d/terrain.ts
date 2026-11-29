/**
 * Gelände-Chunk-Ring für den HD-2D-Proto (M11-proto, Lane m11-render3d-worldgen-bind).
 *
 * Höhen-/Wasser-Quelle ist der ECHTE v2-Worldgen-Generator (src/worldgen/terrain.ts
 * + src/worldgen/water.ts) — nicht mehr ein interner Test-Seed. Damit gilt:
 * Proto-Welt == Spiel-Welt (WorldField in worldfield.ts nutzt denselben Generator
 * mit demselben Seed 1234; auch props.ts erbt die Korrektur über terrainHeight).
 * Die Wasser-Maske (computeWaterMaskForChunks) steuert die Wasserfläche; die
 * Zell-Maske (WALKABLE/ROCK/WATER/CLIFF) wird über cellAt/walkableAt durchgereicht.
 *
 * Leitfaden §7.1: Chunks 32 × 32 m, Höhenraster 1 m (33×33 Höhen pro Chunk),
 * Ring 3×3 um den Spieler, Höhe als Kulisse (begehbar nahezu eben ≤ 0,5 m).
 * Chunk-Ursprung = worldgen-Konvention: Chunk (cx, cz) deckt Welt [cx*32, cx*32+32) ab.
 * Boden: Pixel-Textur 32 Texel/m (Nearest, Mipmaps nur hier — §6.1), Toon-Lambert 3 Stufen.
 *
 * Export-API stabil (K2): CHUNK_SIZE, HEIGHT_GRID, terrainHeight(x, z) [2-Arg,
 * so ruft props.ts auf], TerrainRing. Seed: WORLD_SEED = 1234 = worldfield.ts SEED.
 */
import * as THREE from "three";
import { PAL } from "../palette";
import { mulberry32 } from "./mockSim";
import { toonGradientMap } from "./materials";
import {
  CELL_WALKABLE,
  CHUNK_SIZE as GEN_CHUNK_SIZE,
  GRID as GEN_GRID,
  WATER_LEVEL_M,
  generateChunk,
  terrainHeight as worldgenTerrainHeight,
  type CellClass,
  type ChunkTerrain,
} from "../worldgen/terrain";
import { computeWaterMaskForChunks, type WaterMask } from "../worldgen/water";
import { valueNoise } from "../worldgen/noise";

export const CHUNK_SIZE: number = GEN_CHUNK_SIZE; // 32 Meter (worldgen-Konvention)
export const HEIGHT_GRID: number = GEN_GRID; // 33×33 Höhen pro Chunk (1 m Raster)

/** Welt-Seed — identisch zu src/render3d/worldfield.ts (Proto == Spiel). */
export const WORLD_SEED = 1234;

/** Sichtbarer Ring: 3×3 Chunks um den Spieler (Leitfaden: sichtbar + 1). */
const RADIUS = 1;

/**
 * Geländehöhe in Metern an Weltposition — delegiert an den echten Worldgen-
 * Generator (Wasser-Carve −1,6 m, Fels-Plateau +2,6 m, Grundwelle ≤ 0,5 m).
 * Bitgleich zu generateChunk().heights am 1-m-Raster.
 */
export function terrainHeight(x: number, z: number): number {
  return worldgenTerrainHeight(x, z, WORLD_SEED);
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
  /** worldgen-Chunk-Daten (33×33 Höhen + 32×32 Zell-Maske) je geladenem Chunk. */
  private readonly chunkData = new Map<string, ChunkTerrain>();
  private material: THREE.MeshToonMaterial | THREE.MeshBasicMaterial;
  private readonly geoCache: THREE.PlaneGeometry;
  /** Wasserfläche (nur über Wasserzellen der Wasser-Maske), y = WATER_LEVEL + Offset. */
  private waterMesh: THREE.Mesh | null = null;
  private readonly waterMaterial: THREE.MeshBasicMaterial;
  private readonly WATER_LIFT = 0.02;
  /** Cache der zuletzt gebauten Wasser-Chunk-Koordinate (kein Rebuild bei gleichem Ring). */
  private waterBuiltAt: string | null = null;

  constructor() {
    const rng = mulberry32(WORLD_SEED + 1);
    const tex = makeGroundTexture(rng);
    // 32 Texel/m: Textur deckt 4 m ab → UV-Skala 1/4 pro Meter
    // MeshToonMaterial = Toon-Lambert (3 Stufen) in three 0.187 (gradientMap nur dort).
    this.material = new THREE.MeshToonMaterial({
      map: tex,
      gradientMap: toonGradientMap(),
    });
    // Einmalige Geometrie: 32×32 m, 32 Segmente (1-m-Raster → 33×33 Verts).
    // Höhen werden pro Chunk per Vertex-Setzung aus dem worldgen-Chunk befüllt.
    this.geoCache = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, HEIGHT_GRID - 1, HEIGHT_GRID - 1);
    this.geoCache.rotateX(-Math.PI / 2); // XZ-Ebene, +y = oben
    this.waterMaterial = new THREE.MeshBasicMaterial({ color: PAL[6] }); // Wasser-Farbe wie worldfield
  }

  /** Erzeugt/aktualisiert den Ring um (centerX, centerZ) in Weltmetern. */
  update(centerX: number, centerZ: number): void {
    // worldgen-Chunk-Konvention: Chunk (cx, cz) deckt [cx*32, cx*32+32) ab.
    const ccx = Math.floor(centerX / CHUNK_SIZE);
    const ccz = Math.floor(centerZ / CHUNK_SIZE);
    const wanted = new Set<string>();
    for (let dz = -RADIUS; dz <= RADIUS; dz++) {
      for (let dx = -RADIUS; dx <= RADIUS; dx++) {
        const key = `${ccx + dx},${ccz + dz}`;
        wanted.add(key);
        if (!this.chunks.has(key)) this.buildChunk(ccx + dx, ccz + dz);
      }
    }
    for (const [key, mesh] of this.chunks) {
      if (!wanted.has(key)) {
        this.group.remove(mesh);
        mesh.geometry.dispose(); // Geo-Cache-Klone freigeben (kein GPU-Leak bei Chunk-Churn)
        this.chunks.delete(key);
        this.chunkData.delete(key);
      }
    }
    this.updateWater(ccx, ccz);
  }

  /**
   * Zellklasse an Weltposition (WALKABLE/ROCK/WATER/CLIFF) aus der worldgen-
   * Chunk-Maske. Zellen außerhalb des geladenen Rings gelten als begehbar
   * (Ring ist Kulisse; die Sim-Quelle bleibt die WorldField-Maske).
   */
  cellAt(x: number, z: number): CellClass {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = this.chunkData.get(`${cx},${cz}`);
    if (!chunk) return CELL_WALKABLE;
    const gx = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(x) - cx * CHUNK_SIZE));
    const gy = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(z) - cz * CHUNK_SIZE));
    return chunk.mask[gy * CHUNK_SIZE + gx] as CellClass;
  }

  /** Begehbar? (Wasser/Klippe/Fels sind blockiert — §7.1, wie worldgen cellIsBlocked.) */
  walkableAt(x: number, z: number): boolean {
    return this.cellAt(x, z) === CELL_WALKABLE;
  }

  /** Probe: Toon durch Basic ersetzen (Isolation von Licht/Toon-Fehlern). */
  setDebugBasic(): void {
    this.material.dispose();
    this.material = new THREE.MeshBasicMaterial({ map: this.material.map });
    for (const mesh of this.chunks.values()) mesh.material = this.material;
  }

  private buildChunk(cx: number, cz: number): void {
    const key = `${cx},${cz}`;
    // EIN Generator, eine Quelle: Höhen + Zell-Maske aus dem worldgen-Chunk.
    const data = generateChunk(cx, cz, WORLD_SEED);
    this.chunkData.set(key, data);

    const geo = this.geoCache.clone();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const ox = cx * CHUNK_SIZE;
    const oz = cz * CHUNK_SIZE;
    const half = CHUNK_SIZE / 2;
    for (let i = 0; i < pos.count; i++) {
      // PlaneGeometry ist zentriert: lokal [-16, 16] → Rasterindex 0..32.
      const gx = Math.round(pos.getX(i)) + half;
      const gy = Math.round(pos.getZ(i)) + half;
      // Höhe direkt aus dem Chunk-Raster (identische Quelle wie der Generator;
      // Float32-gerundet — Abweichung zur float64-Funktion ~1e-7 m, irrelevant).
      pos.setY(i, data.heights[gy * HEIGHT_GRID + gx]);
    }
    pos.needsUpdate = true;
    // Analytische Normalen über terrainHeight() (zentrale Differenz): identisch an
    // Chunk-Nähten → keine hellen Normal-Kanten zwischen Chunks.
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + ox + half;
      const wz = pos.getZ(i) + oz + half;
      const dhdx = terrainHeight(wx + 0.5, wz) - terrainHeight(wx - 0.5, wz);
      const dhdz = terrainHeight(wx, wz + 0.5) - terrainHeight(wx, wz - 0.5);
      const inv = 1 / Math.hypot(dhdx, 1, dhdz);
      nrm.setXYZ(i, -dhdx * inv, inv, -dhdz * inv);
    }
    nrm.needsUpdate = true;
    // UV über Weltkoordinaten: 1 UV-Einheit = 4 m (Textur deckt 4 m ab)
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (pos.getX(i) + ox + half) / 4, -(pos.getZ(i) + oz + half) / 4);
    }
    uv.needsUpdate = true;

    const mesh = new THREE.Mesh(geo, this.material);
    // Chunk-Ursprung ist die Weltecke [ox, oz); die zentrierte Geometrie sitzt
    // in der Chunk-Mitte.
    mesh.position.set(ox + half, 0, oz + half);
    mesh.receiveShadow = true; // Mond-Schatten auf Gelände — §10
    mesh.castShadow = false;
    this.group.add(mesh);
    this.chunks.set(key, mesh);
  }

  /**
   * Wasserfläche aus der echten Wasser-Maske (K3, computeWaterMaskForChunks):
   * 1×1-m-Quads genau über den Wasserzellen des 3×3-Rings, y = WATER_LEVEL + 0,02.
   * Wasserzellen sind im Terrain selbst vertieft (Generator-Carve −1,6 m) — die
   * Höhen bleiben BITGLEICH zum Generator, kein Doppel-Carve; das Ufer-Band
   * (waterBlend, smoothstep über 0,5 m) kommt ebenso aus dem Generator und wird
   * hier nicht angetastet.
   */
  private updateWater(ccx: number, ccz: number): void {
    const key = `${ccx},${ccz}`;
    if (this.waterBuiltAt === key) return; // gleicher Ring → Maske unverändert
    this.waterBuiltAt = key;
    if (this.waterMesh) {
      this.group.remove(this.waterMesh);
      this.waterMesh.geometry.dispose();
      this.waterMesh = null;
    }
    const mask: WaterMask = computeWaterMaskForChunks(ccx - RADIUS, ccz - RADIUS, 3, 3, WORLD_SEED);
    const cells: number[] = [];
    for (let y = 0; y < mask.height; y++) {
      for (let x = 0; x < mask.width; x++) {
        if (mask.water[y * mask.width + x]) cells.push(x, y);
      }
    }
    if (cells.length === 0) return;
    const nCells = cells.length / 2;
    const pos = new Float32Array(nCells * 6 * 3);
    let p = 0;
    const put = (x: number, z: number) => {
      pos[p++] = x; pos[p++] = WATER_LEVEL_M + this.WATER_LIFT; pos[p++] = z;
    };
    // CCW von oben (Normal +Y).
    for (let c = 0; c < cells.length; c += 2) {
      const wx = mask.originX + cells[c];
      const wz = mask.originY + cells[c + 1];
      put(wx, wz); put(wx, wz + 1); put(wx + 1, wz);
      put(wx + 1, wz); put(wx, wz + 1); put(wx + 1, wz + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mesh = new THREE.Mesh(geo, this.waterMaterial);
    this.group.add(mesh);
    this.waterMesh = mesh;
  }
}
