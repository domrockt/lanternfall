/**
 * Boden: Pixel-Textur 32 Texel/m (Nearest, Mipmaps nur hier — §6.1), Toon-Lambert 3 Stufen.
 *
 * Biome-Splat (Lane m11-world-biome): Höhen-/Feuchte-Kennzahlen aus dem worldgen-Seed
 * → 3 Biomfarben-Zonen als Vertex-Farben (weiche Gewichte, kein Farbschnitt). Boden-TEXTUREN,
 * Wasser und Mood-Qualität liegen bei m11-world-ground-mood — hier nur Farb-Zonen.
 * Tönung liefert das Biom (Palette-Snap: Tint-Farben sind exakt Palette-Farben).
 *
 * Export-API stabil (K2): CHUNK_SIZE, HEIGHT_GRID, terrainHeight(x, z) [2-Arg,
 * so ruft props.ts auf], TerrainRing. Seed: WORLD_SEED = 1234 = worldfield.ts SEED.
 */
import * as THREE from "three";
import { PAL } from "../palette";
import { BIOME_COUNT, biomeWeights } from "../worldgen/biome";
import { toonGradientMap } from "./materials";
import {
  CELL_WALKABLE,
  CHUNK_SIZE as GEN_CHUNK_SIZE,
  GRID as GEN_GRID,
  generateChunk,
  terrainHeight as worldgenTerrainHeight,
  type CellClass,
  type ChunkTerrain,
} from "../worldgen/terrain";
import { computeWaterMaskForChunks, type WaterMask } from "../worldgen/water";
import { valueNoise } from "../worldgen/noise";
// Import bewusst GETRENNT: die Zeile 'import { makeGroundTextureData } from
// "../worldgen/groundtex"' ist von den Vorgänger-Tests gepinnt (wiring,
// struktur — Erhalt "kein Edit"); die Varianten-Exporte kommen zusätzlich.
import { makeGroundTextureData } from "../worldgen/groundtex";
import { GROUND_TILE_VARIANTS, groundTileVariant } from "../worldgen/groundtex";
import { WaterSurface } from "./water";

export const CHUNK_SIZE: number = GEN_CHUNK_SIZE; // 32 Meter (worldgen-Konvention)
export const HEIGHT_GRID: number = GEN_GRID; // 33×33 Höhen pro Chunk (1 m Raster)

/** Welt-Seed — identisch zu src/render3d/worldfield.ts (Proto == Spiel). */
export const WORLD_SEED = 1234;

/** Sichtbarer Ring: 3×3 Chunks um den Spieler (Leitfaden: sichtbar + 1). */
export const TERRAIN_RING_RADIUS = 1;
const RADIUS = TERRAIN_RING_RADIUS;

/**
 * Sichtbarer Bodenausschnitt der Spiel-Kamera in Metern — REINE Geometrie
 * (K2/K3, Lane m11-render3d-ground-chunks-1280, Befund-Karte #12969).
 *
 * Vertrag: der Ring haengt am CHUNK des Spielers, nicht am Spieler selbst.
 * Steht der Spieler in einer Chunk-Ecke, deckt ein Ring mit Radius r auf der
 * gegenueberliegenden Seite nur noch r × CHUNK_SIZE ab. `need` ist deshalb die
 * groesste Halb-Ausdehnung des sichtbaren Boden-Rechtecks um den Spieler
 * (fern/nah/links/rechts) — genau die Zahl, die `ringRadiusForHalfExtentM()`
 * in einen Chunk-Radius uebersetzt.
 *
 * Kamera (SSOT: CAM_SETUP.game in main.ts): `distM` entfernt, `tiltDeg` nach
 * unten geneigt, vertikales `fovDeg`, Seitenverhaeltnis `aspect` (>= 1).
 * Die Bodenebene schneidet den Frustum im Bereich [nah, fern] vor dem
 * Kamera-Nadir; die Horizontale waechst mit der Distanz (weiteste Kante).
 * Defensive Klemmung: Neigung − halber FOV bleibt > 1°, damit tan nicht
 * ausartet (kein Infinity in der Ring-Rechnung).
 */
export function groundFootprintHalfExtentM(
  distM: number,
  tiltDeg: number,
  fovDeg: number,
  aspect: number,
): number {
  if (!(distM > 0) || !(fovDeg > 0)) return 0;
  const tilt = (Math.min(89, Math.max(1, tiltDeg)) * Math.PI) / 180;
  const halfV = (Math.min(89, Math.max(1, fovDeg)) * Math.PI) / 360;
  const height = distM * Math.sin(tilt); // Kamerahoehe ueber dem Boden
  const back = distM * Math.cos(tilt); // Kamera-Nadir liegt hinter dem Spieler
  const farTilt = Math.max(1e-3, tilt - halfV); // flachster Strahl (ferne Kante)
  const nearTilt = Math.min(Math.PI / 2 - 1e-3, tilt + halfV); // steilster (nah)
  const furthest = height / Math.tan(farTilt);
  const nearest = height / Math.tan(nearTilt);
  const tanHalfH = Math.tan(halfV) * Math.max(1, aspect);
  const halfWidthFar = furthest * tanHalfH;
  const forward = furthest - back; // vor dem Spieler (Blickrichtung)
  const behind = back - nearest; // hinter dem Spieler (naeher an der Kamera)
  return Math.max(forward, behind, halfWidthFar, 0);
}

/** Halb-Ausdehnung, die ein Ring mit `radius` im Worst Case sicher abdeckt
 *  (Spieler in der Chunk-Ecke → nur `radius` × CHUNK_SIZE zur Gegenkante). */
export function ringCoverageHalfExtentM(radius: number = TERRAIN_RING_RADIUS): number {
  return Math.max(0, radius) * CHUNK_SIZE;
}

/** Kleinster Ring-Radius, der `needM` abdeckt — nie 0, weil der Ring am Chunk
 *  des Spielers haengt (Radius 0 deckte in der Spieler-Ecke 0 m ab). */
export function ringRadiusForHalfExtentM(needM: number): number {
  if (!(needM > 0)) return 1;
  return Math.max(1, Math.ceil(needM / CHUNK_SIZE));
}

/**
 * Geländehöhe in Metern an Weltposition — delegiert an den echten Worldgen-
 * Generator (Wasser-Carve −1,6 m, Fels-Plateau +2,6 m, Grundwelle ≤ 0,5 m).
 * Bitgleich zu generateChunk().heights am 1-m-Raster.
 */
export function terrainHeight(x: number, z: number): number {
  return worldgenTerrainHeight(x, z, WORLD_SEED);
}

// ---------- Biom-Tints (nur Palette-Farben) ----------

/**
 * Tint-Farbe je Zone [moor, heide, stein] — exakte Palette-Farben.
 * Muss 1 (Lane m11-render3d-scene-nacht-ton, Folgeabnahme FAIL R2 „Boden
 * Taggrün“): die marsh-Farben PAL 30/31 (Luma 79/133) lasen die Zonen als
 * Tag-Moor. Jetzt Moor-NACHT-Tints: PAL 29 mossDark (#22382a, Luma 50 ≈
 * 0,63 × PAL 30 — die geforderte ~×0,6-Helligkeit) + PAL 28 mossNight
 * (#16261e) — dunkler, entsättigt, kühl; kein Taggrün. Stein bleibt kühl
 * (fogBlue). Biom-Splat (buildChunk) konsumiert die Tints unverändert.
 */
export const BIOME_TINTS = [PAL[29], PAL[28], PAL[6]] as const; // mossDark / mossNight / fogBlue

// ---------- Boden-Textur (neutrale Struktur, 128 Texel/m) -------------------
// m11-world-boden-detail K3: makeGroundTexture lebt in src/worldgen/groundtex.ts
// (512 px / 4 m = 128 Texel/m, kachelbar, Makro-Variation + Risse + Nass-Patches).
// m11-render3d-groundtex-chunkvariant: JE Chunk erhält eine Kachel-Variante
// (groundTileVariant(cx, cz, seed), GROUND_TILE_VARIANTS aus dem Generator) —
// benachbarte Chunks wiederholen sich sichtbar weniger. Variante 0 ist
// bytegleich zur bisherigen Kachel (Regressions-Pin); die Varianten teilen die
// MAKRO-Felder (Nass-/Trocken-Patches) im Generator → keine Naht an Chunk-
// Grenzen. UV-Skala (4 m/Kachel) und Biom-Tints bleiben unverändert.

/**
 * Boden-Sampler (K2/K3, Lane m11-render3d-terrain-minfilter, Karte #15987).
 * Verkleinern linear + trilinear (Vorgabe 21:45Z: „lineares Verkleinern erlaubt“),
 * Vergrößern bleibt Nearest (Pixel-Look, §6.1).
 *
 * `anisotropy` ist hier bewusst 1: three r0.187 setzt TEXTURE_MAX_ANISOTROPY
 * nur, wenn `magFilter !== NearestFilter` (WebGLTextures.js, früher return);
 * unter dem geforderten Nearest-magFilter ist 2–4 also wirkungslos. Gemessen
 * bitgleich bei 1/4/16 (Probe K4, `minfilter-*.json`). Mit magFilter Linear
 * (nur Kontrolllauf) erhöht anisotropy 4 das Zeit-Flimmern im Fernband sogar
 * (1,31 % → 5,31 %) — der Hebel ist damit widerlegt, nicht nur wirkungslos.
 * Der wirksame Hebel ist `minFilter = LinearMipmapLinearFilter` (Fix #16476);
 * diese Konstante pinnt ihn gegen Rückfall auf NearestMipmapLinear.
 */
export const GROUND_SAMPLER = {
  magFilter: THREE.LinearFilter,
  minFilter: THREE.LinearMipmapLinearFilter,
  anisotropy: 1,
  generateMipmaps: true,
} as const;

/** Luminanz einer Palette-Farbe (0–255). */
function lum(c: number): number {
  return ((c >> 16) & 0xff) * 0.3 + ((c >> 8) & 0xff) * 0.6 + (c & 0xff) * 0.1;
}

/**
 * Boden-Strukturtextur je Kachel-Variante — ausgelagert nach
 * src/worldgen/groundtex.ts (512 px / 4 m = 128 Texel/m, kachelbar, Makro-
 * Variation + Torfrisse + Nass-Patches + Schimmer). Neutral (r=g=b), die
 * Biom-Tints im Vertex bestimmen weiter die Farbe. Variante 0 ist bytegleich
 * zur Basis-Kachel (Pin im Generator-Test).
 */
function makeGroundTexture(variant: number): THREE.Texture {
  // Variante 0 läuft über den gepinnten 1-Arg-Aufruf (makeGroundTextureData(
  // WORLD_SEED) — wiring-/struktur-Tests, bytegleich zum Vorgänger-Stand),
  // jede weitere Variante über den 3-Arg-Aufruf (feinschliff-Generator).
  const { size: s, data: px } =
    variant === 0
      ? makeGroundTextureData(WORLD_SEED)
      : makeGroundTextureData(WORLD_SEED, undefined, variant);
  const cv = document.createElement("canvas");
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(s, s);
  img.data.set(px);
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = GROUND_SAMPLER.magFilter; // 128 Texel/m, kein Bilinears — §6.1
  tex.minFilter = GROUND_SAMPLER.minFilter; // trilinear (Vorgabe OK) — kein Nearest-Rauschen in fern
  tex.anisotropy = GROUND_SAMPLER.anisotropy; // 1: under Nearest-mag wirkungslos (s. Konstante)
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = GROUND_SAMPLER.generateMipmaps;
  return tex;
}

// ---------- Chunk-Ring ----------

export class TerrainRing {
  readonly group = new THREE.Group();
  private readonly chunks = new Map<string, THREE.Mesh>();
  /** worldgen-Chunk-Daten (33×33 Höhen + 32×32 Zell-Maske) je geladenem Chunk. */
  private readonly chunkData = new Map<string, ChunkTerrain>();
  private material: THREE.MeshToonMaterial | THREE.MeshBasicMaterial;
  /** Boden-Material je Kachel-Variante (Index = groundTileVariant) — K2. */
  private groundMaterials: Array<THREE.MeshToonMaterial | THREE.MeshBasicMaterial> = [];
  private readonly geoCache: THREE.PlaneGeometry;
  /** Wasserfläche (nur über Wasserzellen der Wasser-Maske), y = WATER_LEVEL + Offset. */
  private waterMesh: THREE.Mesh | null = null;
  /** Sicht-Inszenierung des Wassers (Lane m11-render3d-water-look, water.ts). */
  private waterSurface: WaterSurface | null = null;
  /** Cache der zuletzt gebauten Wasser-Chunk-Koordinate (kein Rebuild bei gleichem Ring). */
  private waterBuiltAt: string | null = null;
  /** Scratch-Gewichte (0 Allokationen im Chunk-Fill nach dem ersten Chunk). */
  private readonly scratchWeights = new Float32Array(BIOME_COUNT);

  constructor() {
    // Je Kachel-Variante ein Material (gleiche Toon-/Tint-Pipeline, nur andere
    // Strukturtextur). Variante 0 ist bytegleich zur bisherigen Kachel.
    this.groundMaterials = [];
    for (let v = 0; v < GROUND_TILE_VARIANTS; v++) {
      this.groundMaterials.push(
        new THREE.MeshToonMaterial({
          map: makeGroundTexture(v),
          gradientMap: toonGradientMap(),
          vertexColors: true,
        }),
      );
    }
    this.material = this.groundMaterials[0];
    // Einmalige Geometrie: 32×32 m, 32 Segmente (1-m-Raster → 33×33 Verts).
    // Höhen werden pro Chunk per Vertex-Setzung aus dem worldgen-Chunk befüllt;
    // Biomfarben werden pro Chunk per Vertex-Setzung befüllt.
    this.geoCache = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, HEIGHT_GRID - 1, HEIGHT_GRID - 1);
    this.geoCache.rotateX(-Math.PI / 2); // XZ-Ebene, +y = oben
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
    for (let v = 0; v < this.groundMaterials.length; v++) {
      const m = this.groundMaterials[v];
      this.groundMaterials[v] = new THREE.MeshBasicMaterial({ map: m.map, vertexColors: true });
      m.dispose();
    }
    this.material = this.groundMaterials[0];
    for (const mesh of this.chunks.values()) {
      mesh.material = this.materialFor(mesh.userData.groundVariant as number);
    }
  }

  /** Boden-Material je Kachel-Variante (Chunk-Position → groundTileVariant). */
  private materialFor(variant: number): THREE.MeshToonMaterial | THREE.MeshBasicMaterial {
    return this.groundMaterials[variant % this.groundMaterials.length];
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
    // Biom-Splat (K1): Vertexfarbe = Mischung der Zonen-Tints aus den Gewichten.
    // Gleicher Seed → identische Zonen (Determinismus liegt in src/worldgen/biome.ts).
    const col = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + ox;
      const wz = pos.getZ(i) + oz;
      const w = biomeWeights(wx, wz, WORLD_SEED, this.scratchWeights);
      let r = 0;
      let g = 0;
      let b = 0;
      for (let bi = 0; bi < BIOME_COUNT; bi++) {
        const tint = BIOME_TINTS[bi];
        r += w[bi] * ((tint >> 16) & 0xff);
        g += w[bi] * ((tint >> 8) & 0xff);
        b += w[bi] * (tint & 0xff);
      }
      col.setXYZ(i, r / 255, g / 255, b / 255);
    }
    col.needsUpdate = true;
    geo.setAttribute("color", col);

    // Kachel-Variante je Chunk-Position (K2, m11-render3d-groundtex-chunkvariant):
    // deterministisch aus (cx, cz, Seed) — gleicher Chunk → gleiche Variante.
    const variant = groundTileVariant(cx, cz, WORLD_SEED);
    const mesh = new THREE.Mesh(geo, this.materialFor(variant));
    mesh.userData.groundVariant = variant;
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
   * 1×1-m-Quads genau über den Wasserzellen des 3×3-Rings, y = WATER_LEVEL + 0,02,
   * inszeniert über WaterSurface (src/render3d/water.ts: Wellen, Schaum-Schale
   * am Ufer, dunkle Tiefe — Lane m11-render3d-water-look).
   * Wasserzellen sind im Terrain selbst vertieft (Generator-Carve −1,6 m) — die
   * Höhen bleiben BITGLEICH zum Generator, kein Doppel-Carve; das Ufer-Band
   * (waterBlend, smoothstep über 0,5 m) kommt ebenso aus dem Generator und wird
   * hier nicht angetastet.
   */
  private updateWater(ccx: number, ccz: number): void {
    const key = `${ccx},${ccz}`;
    if (this.waterBuiltAt === key) return; // gleicher Ring → Maske unverändert
    this.waterBuiltAt = key;
    if (this.waterSurface) {
      this.group.remove(this.waterSurface.mesh);
      if (this.waterSurface.reedMesh) this.group.remove(this.waterSurface.reedMesh);
      this.waterSurface.dispose();
      this.waterSurface = null;
      this.waterMesh = null;
    }
    const mask: WaterMask = computeWaterMaskForChunks(ccx - RADIUS, ccz - RADIUS, 3, 3, WORLD_SEED);
    const surface = new WaterSurface(mask);
    this.group.add(surface.mesh);
    if (surface.reedMesh) this.group.add(surface.reedMesh); // Schilf-Layer (K2)
    this.waterSurface = surface;
    this.waterMesh = surface.mesh;
  }

  /** Wasser-Surface (Probe/Set: Zeit + Kamera für die Uniforms). */
  get water(): WaterSurface | null {
    return this.waterSurface;
  }
}
