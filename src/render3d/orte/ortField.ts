/**
 * Darstellung eines Ortes aus der Ortdatei (Spur KARTE).
 *
 * - Boden, Wasser, Ringmauer, Tor, Kapelle, Gruft, Mausoleum, Eiche, Denkmal,
 *   Grabsteine, Deko, Laternen, Nebelzonen und Kleinteile kommen aus `OrtDef`.
 * - Statisches wird je 12x12-m-Kachel gebuendelt (InstancedMesh je Modell und
 *   Kachel in einer eigenen Gruppe `ort-tile-<x>-<z>`).
 * - Modelle werden ueber Namen geladen (propTable / /v2/deko / /v2/props-v3);
 *   fehlt ein Modell, zeichnet ein Platzhalter in den richtigen Massen.
 * - Kleinteile (Gras, Moos, Pilze, Kiesel) werden deterministisch je Seed
 *   gestreut; grosse Stuecke stehen fest in der Ortdatei.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { fetchGlbBuffer } from "../propsGltf";
import { propModelCandidates } from "../propTable";
import { makePondWaterMaterial } from "../waterLook";
import {
  makeGroundMaterial,
  makeTabletGroundMaterial,
  makeTabletGroundUniforms,
  loadGroundScanTextures,
  type GroundDetailUniforms,
} from "../groundMaterial";
import { makeMoodUniforms, type MoodUniforms } from "../worldfield";
import { toTabletLambert } from "../tabletMaterial";
import { makeOrtGroundMaskTexture } from "./ortGroundMask";
import { bruchWallLayout } from "./mauerBruch";
import type { OrtDef, OrtProp, OrtScatterRule } from "./types";
import { buildOpenGraveGroup, buildOrtTerrainGeometry } from "./openGraves";
import { lowWallLayout } from "./mauerLayout";
import { buildContactShadows } from "./contactShadows";
import {
  blockedAt,
  distToPath,
  innerBounds,
  localToWorld,
  pointInEllipse,
  pointInRect,
  surfaceAt,
  waterAt,
  worldToLocal,
} from "./ortGeometry";

export interface OrtFieldOptions {
  seed?: number;
  tablet?: boolean;
}

interface OrtAsset {
  name: string;
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  size: THREE.Vector3;
  tris: number;
}

interface PropsStatusLike {
  ready: boolean;
  loaded: string[];
  failed: string[];
  failedLoads: number;
  fallback: string[];
  glbInstances: number;
  fallbackInstances: number;
  budgetSkipped: number;
  lodSkipped: number;
  samples: { name: string; x: number; z: number }[];
  instances: Record<string, { x: number; z: number }[]>;
  lodCandidates: { key: string; x: number; z: number; kept: boolean }[];
  lodAnchor: { x: number; z: number };
}

const TILE_M = 12;

function hash01(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function makeSoftSpriteTexture(): THREE.DataTexture {
  const S = 64;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x - c) / c;
      const dy = (y - c) / c;
      const r = Math.hypot(dx * 0.9, dy * 1.3);
      const a = r >= 1 ? 0 : Math.pow(1 - r, 2.0);
      const o = (y * S + x) * 4;
      d[o] = 125; d[o + 1] = 145; d[o + 2] = 168; d[o + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function makeGlowTexture(): THREE.DataTexture {
  const S = 48;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot(x - c, y - c) / c;
      const a = r >= 1 ? 0 : Math.pow(1 - r, 2.4);
      const o = (y * S + x) * 4;
      d[o] = 255; d[o + 1] = 190; d[o + 2] = 110; d[o + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Weicher tuerkiser Bodenschein (nur dort, wo ein Leuchtpilz steht). */
function makeMushroomGlowTexture(): THREE.DataTexture {
  const S = 64;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot(x - c, y - c) / c;
      const a = r >= 1 ? 0 : Math.pow(1 - r, 2.6);
      const o = (y * S + x) * 4;
      d[o] = 255; d[o + 1] = 255; d[o + 2] = 255; d[o + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

let stoneTexCache: THREE.Texture | null = null;
function makeStoneTexture(): THREE.Texture {
  if (stoneTexCache) return stoneTexCache;
  if (typeof document === "undefined") {
    const d = new Uint8Array([110, 108, 102, 255, 96, 94, 90, 255, 120, 116, 108, 255, 88, 86, 82, 255]);
    const t = new THREE.DataTexture(d, 2, 2, THREE.RGBAFormat);
    t.needsUpdate = true;
    stoneTexCache = t;
    return t;
  }
  const S = 256;
  const cv = document.createElement("canvas");
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#6f6b62";
  ctx.fillRect(0, 0, S, S);
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    const off = (row % 2) * 24;
    for (let col = -1; col < 7; col++) {
      const x = col * 48 + off;
      const v = 92 + Math.floor(hash01(row, col, 501) * 46);
      ctx.fillStyle = `rgb(${v + 4},${v + 2},${v - 4})`;
      ctx.fillRect(x + 2, y + 2, 44, 28);
      ctx.fillStyle = "rgba(30,34,30,0.55)";
      ctx.fillRect(x, y, 48, 2);
      ctx.fillRect(x, y, 2, 32);
      if (hash01(row, col, 503) < 0.35) {
        ctx.fillStyle = "rgba(46,66,42,0.5)";
        ctx.beginPath();
        ctx.ellipse(x + 10 + hash01(row, col, 505) * 26, y + 20, 9, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = hash01(i, 1, 507) > 0.5 ? "rgba(220,214,198,0.08)" : "rgba(10,12,10,0.12)";
    ctx.fillRect(hash01(i, 2, 509) * S, hash01(i, 3, 511) * S, 2, 2);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  stoneTexCache = tex;
  return tex;
}

function makePlaceholderGeometry(shape: string): THREE.BufferGeometry {
  switch (shape) {
    case "cylinder": {
      const g = new THREE.CylinderGeometry(0.35, 0.45, 1, 10, 1);
      g.translate(0, 0.5, 0);
      return g;
    }
    case "cross": {
      const a = new THREE.BoxGeometry(0.18, 1, 0.14);
      a.translate(0, 0.5, 0);
      const b = new THREE.BoxGeometry(0.62, 0.16, 0.14);
      b.translate(0, 0.68, 0);
      return mergeGeometries([a, b]) ?? a;
    }
    case "slab": {
      const g = new THREE.BoxGeometry(1, 1, 1);
      g.translate(0, 0.5, 0);
      return g;
    }
    case "gate": {
      const g = new THREE.BoxGeometry(1, 1, 1);
      g.translate(0, 0.5, 0);
      return g;
    }
    case "mound": {
      const g = new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      g.scale(1, 0.45, 1);
      return g;
    }
    case "arch": {
      const g = new THREE.BoxGeometry(1, 1, 1);
      g.translate(0, 0.5, 0);
      return g;
    }
    case "box":
    default: {
      const g = new THREE.BoxGeometry(1, 1, 1);
      g.translate(0, 0.5, 0);
      return g;
    }
  }
}

export class OrtField {
  readonly ort: OrtDef;
  readonly group = new THREE.Group();
  readonly propsGroup = new THREE.Group();
  readonly detailsGroup = new THREE.Group();
  readonly scatterGroup = new THREE.Group();
  readonly props!: {
    group: THREE.Group;
    ready: Promise<PropsStatusLike>;
    status: PropsStatusLike;
    updateMoonRim: (camera: THREE.Camera) => void;
  };
  readonly groundReady: Promise<void>;
  readonly ready: Promise<PropsStatusLike>;
  readonly status: PropsStatusLike;
  readonly seed: number;
  readonly tablet: boolean;

  private terrainMat!: THREE.MeshStandardMaterial | THREE.ShaderMaterial;
  private groundUniforms: GroundDetailUniforms | null = null;
  private groundMood: MoodUniforms | null = null;
  private waterMat!: THREE.Material;
  private gateRoot: THREE.Group | null = null;
  private readonly fogSprites: { sprite: THREE.Sprite; baseOp: number; phase: number; zone: number }[] = [];
  private readonly glowSprites: { sprite: THREE.Sprite; phase: number; base: number }[] = [];
  private readonly mushroomGlows: { mat: THREE.MeshBasicMaterial; phase: number; baseOp: number }[] = [];
  private readonly pointLights: { light: THREE.PointLight; base: number; phase: number; hz: number }[] = [];
  private readonly mushroomGlowGroup = new THREE.Group();
  private readonly mushroomPointLights: THREE.PointLight[] = [];
  private mushroomGlowTex: THREE.Texture | null = null;
  private mushroomGlowGeo: THREE.PlaneGeometry | null = null;
  private gateLeft: THREE.Group | null = null;
  private gateRight: THREE.Group | null = null;
  private dawnSprite: THREE.Sprite | null = null;
  private readonly tileGroups = new Map<string, THREE.Group>();
  private readonly scatterTileGroups = new Map<string, THREE.Group>();
  /** Tablet: Modelle (ausser Bruchsteinmauer) ueber alle Kacheln je Modell gemergt. */
  private readonly tabletMergedMeshes: THREE.Mesh[] = [];
  private availableUrls: Set<string> | null = null;
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpE = new THREE.Euler();
  private readonly tmpP = new THREE.Vector3();
  private readonly tmpS = new THREE.Vector3();

  constructor(ort: OrtDef, opts: OrtFieldOptions = {}) {
    this.ort = ort;
    this.seed = opts.seed ?? 1;
    this.tablet = opts.tablet === true;
    this.group.name = "ort-world";
    this.propsGroup.name = "ort-props";
    this.detailsGroup.name = "ort-details";
    this.scatterGroup.name = "ort-scatter";
    this.propsGroup.add(this.scatterGroup);
    this.status = {
      ready: false, loaded: [], failed: [], failedLoads: 0, fallback: [],
      glbInstances: 0, fallbackInstances: 0, budgetSkipped: 0, lodSkipped: 0,
      samples: [], instances: {}, lodCandidates: [], lodAnchor: { ...ort.centerWorld },
    };
    this.props = {
      group: this.propsGroup,
      ready: Promise.resolve(this.status),
      status: this.status,
      updateMoonRim: () => {},
    };

    this.groundReady = this.buildGround();
    this.buildWater();
    this.buildFogAndLights();
    // Sofortige Platzhalter-Darstellung (Modellaustausch folgt atomar).
    this.buildStaticProps(new Map());
    this.buildGate();
    // K71: offene Graeber als echte Loecher (Grube, Rand, Erdhaufen, Bretter).
    this.group.add(buildOpenGraveGroup(this.ort, (wx, wz) => this.heightAt(wx, wz), this.tablet));
    // K70: weicher Kontaktschatten statt harter langer Grabstein-Streifen.
    const contactShadows = buildContactShadows(this.ort, (wx, wz) => this.heightAt(wx, wz));
    if (contactShadows) this.group.add(contactShadows);
    this.status.ready = true;
    this.ready = this.loadAndRebuild();
    this.props.ready = this.ready;
  }

  /** Gelaendehoehe in Weltmetern (flach, Teich leicht abgesenkt). */
  heightAt = (wx: number, wz: number): number => {
    const l = worldToLocal(this.ort, wx, wz);
    for (const w of this.ort.water) {
      if (w.shape === "ellipse") {
        if (pointInEllipse(l.x, l.z, w.x, w.z, w.w * 0.5, w.d * 0.5)) return -0.14;
      } else if (pointInRect(l.x, l.z, w)) return -0.14;
    }
    const d = distToPath(this.ort, l.x, l.z).dist;
    if (d <= 0) return -0.012;
    if ((l.x - this.ort.plaza.x) ** 2 + (l.z - this.ort.plaza.z) ** 2 <= this.ort.plaza.r ** 2) return -0.012;
    const n = Math.sin(l.x * 0.37 + 1.3) * Math.cos(l.z * 0.31 - 0.7) * 0.022 + Math.sin(l.x * 0.11 - l.z * 0.13) * 0.018;
    return 0.03 + n;
  };

  setFineRelief(_on: boolean): void { /* flacher Ort: kein Feingitter */ }

  /** Kompatibilitaet zur v3-WorldField-Schnittstelle (Kamera-Backdrop). */
  setBackdropMode(_mode: "game" | "overview" | "reference"): void { /* Ort hat feste Kulisse */ }

  private buildGround(): Promise<void> {
    // K71: Loecher an den offenen Graebern schneiden (openGraves.ts).
    const geo = buildOrtTerrainGeometry(this.ort, (wx, wz) => this.heightAt(wx, wz));
    // Gemeinsames WorldField-Bodenmaterial: gescannte Farbe, NRH-Normalen/
    // Relief, nasse Stellen; die Ortdatei liefert nur die weiche Mischmaske.
    const mask = makeOrtGroundMaskTexture(this.ort);
    if (this.tablet) {
      mask.anisotropy = 2; // K120: Bodenkosten senken (vorher 8)
      this.groundMood = makeMoodUniforms();
      this.terrainMat = makeTabletGroundMaterial(makeTabletGroundUniforms(mask, this.groundMood));
    } else {
      const made = makeGroundMaterial(mask);
      this.terrainMat = made.mat;
      this.groundUniforms = made.uniforms;
    }
    // Der Ort hat nur die eine warme Laterne (kein K11-Lichtrig wie das
    // WorldField); die Scan-Karte bleibt dieselbe, nur die Belichtung des
    // Bodens wird angehoben, damit die Laterneninsel nicht absaeuft.
    const gainU = (this.terrainMat.userData.groundUniforms as { uGroundGain?: { value: number } } | undefined)?.uGroundGain;
    if (gainU) gainU.value = 1.2;
    const mesh = new THREE.Mesh(geo, this.terrainMat);
    mesh.name = "ort-terrain";
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return loadGroundScanTextures(this.terrainMat, this.tablet, "ortField");
  }

  private buildWater(): void {
    const mat = typeof document === "undefined" ? new THREE.MeshStandardMaterial({ color: 0x0a1418, roughness: 0.1 }) : makePondWaterMaterial();
    this.waterMat = mat;
    const waterGroup = new THREE.Group();
    waterGroup.name = "ort-water";
    for (const w of this.ort.water) {
      const seg = 48;
      const rx = w.w * 0.5, rz = w.d * 0.5;
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      const center = localToWorld(this.ort, w.x, w.z);
      pos.push(center.x, w.surfaceY, center.z);
      uv.push(0.5, 0.5);
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const lx = w.x + Math.cos(a) * rx;
        const lz = w.z + Math.sin(a) * rz;
        const p = localToWorld(this.ort, lx, lz);
        pos.push(p.x, w.surfaceY, p.z);
        uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
      }
      for (let i = 1; i <= seg; i++) idx.push(0, i, i + 1);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = "ort-pond";
      mesh.receiveShadow = true;
      mesh.renderOrder = 1;
      waterGroup.add(mesh);
    }
    this.group.add(waterGroup);
  }

  private buildFogAndLights(): void {
    const tex = makeSoftSpriteTexture();
    for (let zi = 0; zi < this.ort.fogZones.length; zi++) {
      const z = this.ort.fogZones[zi];
      const n = this.tablet ? 3 : 6;
      for (let k = 0; k < n; k++) {
        const mat = new THREE.SpriteMaterial({
          map: tex, color: 0x4e5f6e, transparent: true, opacity: 0.1,
          depthWrite: false, fog: false,
        });
        const sp = new THREE.Sprite(mat);
        const jx = (hash01(zi * 17 + k, 3, 301) - 0.5) * ((z.shape === "rect" ? z.w ?? 0 : (z.rx ?? 0) * 2));
        const jz = (hash01(zi * 17 + k, 5, 307) - 0.5) * ((z.shape === "rect" ? z.d ?? 0 : (z.rz ?? 0) * 2));
        const w = localToWorld(this.ort, z.x + jx, z.z + jz);
        sp.position.set(w.x, z.heightM * (0.45 + hash01(zi * 13 + k, 7, 311) * 0.6), w.z);
        const sc = (z.shape === "rect" ? Math.max(z.w ?? 4, z.d ?? 4) : Math.max((z.rx ?? 2) * 2, (z.rz ?? 2) * 2)) * (0.32 + hash01(zi + k, 11, 313) * 0.22);
        sp.scale.set(sc, sc * 0.5, 1);
        sp.renderOrder = 2;
        this.detailsGroup.add(sp);
        this.fogSprites.push({ sprite: sp, baseOp: z.density * 0.22, phase: hash01(zi * 19 + k, 13, 317) * 20, zone: zi });
      }
    }
    // Lichter + Glow
    const glowTex = makeGlowTexture();
    for (const l of this.ort.lights) {
      if (!l.lit) continue;
      const w = localToWorld(this.ort, l.x, l.z);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: l.color, blending: THREE.AdditiveBlending, transparent: true,
        opacity: 0.55, depthWrite: false, fog: false,
      }));
      glow.position.set(w.x, l.heightM, w.z);
      const s = l.kind === "lantern" ? 1.6 : 1.1;
      glow.scale.set(s, s, 1);
      glow.renderOrder = 4;
      this.detailsGroup.add(glow);
      this.glowSprites.push({ sprite: glow, phase: hashStr(l.id) % 17, base: l.kind === "lantern" ? 0.55 : 0.35 });
      if (!this.tablet || l.kind === "lantern") {
        const pl = new THREE.PointLight(l.color, l.intensity, l.distanceM, 2);
        pl.position.set(w.x, l.heightM, w.z);
        this.detailsGroup.add(pl);
        this.pointLights.push({ light: pl, base: l.intensity, phase: hashStr(l.id) % 23, hz: l.flickerHz ?? 0 });
      }
    }
    // Tuerkiser Pilzschein: entsteht erst beim Streuen der Leuchtpilze
    // (buildStaticProps) und liegt dann nur am Boden unter echten Pilzen.
    this.mushroomGlowTex = makeMushroomGlowTexture();
    this.mushroomGlowGeo = new THREE.PlaneGeometry(1, 1);
    this.mushroomGlowGeo.rotateX(-Math.PI / 2);
    this.mushroomGlowGroup.name = "ort-mushroom-glow";
    this.detailsGroup.add(this.mushroomGlowGroup);
    // Morgendaemmerung im Osten (warmer Schimmer ab timeline.dawnFromS)
    const dawn = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0xffb070, transparent: true, opacity: 0, depthWrite: false, fog: false,
    }));
    const dw = localToWorld(this.ort, this.ort.widthM * 0.5 + 8, 0);
    dawn.position.set(dw.x, 6, dw.z);
    dawn.scale.set(42, 18, 1);
    dawn.renderOrder = 1;
    this.detailsGroup.add(dawn);
    this.dawnSprite = dawn;
  }

  private candidatesFor(name: string): string[] {
    // K47/K79: Ringmauer auf dem Tablet als 180-Tris-LOD mit vollen 1024er
    // Karten (bruchsteinmauer-fern hatte 600 Tris x ~200 Stuecke = ~118k Tris
    // im Bild und kostete ~2,5 ms/Bild + 50-ms-Ausreisser).
    if (this.tablet && name === "bruchsteinmauer") {
      return ["/v2/tablet/bruchsteinmauer-tablet.glb"];
    }
    const avail = this.availableUrls;
    if (!avail) return [];
    // Tablet-Profil: nur die Fernstufen der props-v3/deko-Modelle (Paketgroesse,
    // Dreiecksbudget); PC bleibt bei den Nahstufen.
    const urls = this.tablet ? propModelCandidates(name, true, "fern") : propModelCandidates(name);
    const extra = this.tablet
      ? [`/v2/deko/${name}-fern.glb`, `/v2/props-v3/${name}-fern.glb`, `/v2/props-v3/${name}.glb`, `/v2/props/${name}.glb`]
      : [`/v2/deko/${name}.glb`, `/v2/props-v3/${name}.glb`, `/v2/props/${name}.glb`];
    for (const u of extra) if (!urls.includes(u)) urls.push(u);
    return urls.filter((u) => avail.has(u));
  }

  private async loadManifest(): Promise<void> {
    try {
      const res = await fetch("/v2/orte/modelle.json");
      if (!res.ok) return;
      const j = (await res.json()) as { dirs?: Record<string, string[]> };
      const set = new Set<string>();
      for (const [dir, files] of Object.entries(j.dirs ?? {})) {
        for (const f of files) set.add(`${dir}/${f}`);
      }
      this.availableUrls = set;
    } catch {
      // ohne Manifest bleiben Platzhalter (keine 404en)
    }
  }

  private async loadAsset(name: string): Promise<OrtAsset | null> {
    const loader = new GLTFLoader();
    for (const url of this.candidatesFor(name)) {
      try {
        const buf = await fetchGlbBuffer(url);
        const gltf = await loader.parseAsync(buf, "");
        const geos: THREE.BufferGeometry[] = [];
        let mat: THREE.Material | null = null;
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          // Sauberes, einheitliches Geometrieformat fuer mergeGeometries:
          // nicht-indiziert, nur position/normal/uv als Float32 (GLBs mischen
          // sonst quantisierte/interleaved uv mit gpuType -> mergeAttributes
          // bricht ab, BufferGeometryUtils-Fehler).
          const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
          src.applyMatrix4(m.matrixWorld);
          const pos = src.attributes.position;
          const count = pos.count;
          const clean = new THREE.BufferGeometry();
          const pArr = new Float32Array(count * 3);
          for (let i = 0; i < count; i++) {
            pArr[i * 3] = pos.getX(i);
            pArr[i * 3 + 1] = pos.getY(i);
            pArr[i * 3 + 2] = pos.getZ(i);
          }
          clean.setAttribute("position", new THREE.BufferAttribute(pArr, 3));
          const nrm = src.attributes.normal;
          if (nrm) {
            const nArr = new Float32Array(count * 3);
            for (let i = 0; i < count; i++) {
              nArr[i * 3] = nrm.getX(i);
              nArr[i * 3 + 1] = nrm.getY(i);
              nArr[i * 3 + 2] = nrm.getZ(i);
            }
            clean.setAttribute("normal", new THREE.BufferAttribute(nArr, 3));
          } else {
            clean.computeVertexNormals();
          }
          const uvs = src.attributes.uv;
          const uArr = new Float32Array(count * 2);
          if (uvs) {
            for (let i = 0; i < count; i++) {
              uArr[i * 2] = uvs.getX(i);
              uArr[i * 2 + 1] = uvs.getY(i);
            }
          }
          clean.setAttribute("uv", new THREE.BufferAttribute(uArr, 2));
          src.dispose();
          geos.push(clean);
          if (!mat) mat = Array.isArray(m.material) ? m.material[0] : m.material;
        });
        if (geos.length === 0 || !mat) continue;
        const merged = geos.length === 1 ? geos[0] : (mergeGeometries(geos, false) ?? geos[0]);
        merged.computeBoundingBox();
        const bb = merged.boundingBox!;
        const size = new THREE.Vector3();
        bb.getSize(size);
        const cx = (bb.min.x + bb.max.x) * 0.5;
        const cz = (bb.min.z + bb.max.z) * 0.5;
        merged.translate(-cx, -bb.min.y, -cz);
        merged.computeBoundingSphere();
        const material = mat as THREE.MeshStandardMaterial;
        if (material.isMeshStandardMaterial) {
          material.side = THREE.DoubleSide;
          material.envMapIntensity = 0.7;
          // Ringmauer matt (KARTE); der neue Bruchstein-Scan ist bereits dunkel
          // und matt gebacken, deshalb nur noch leichte Abdunklung statt 0.25.
          if (name.includes("mauer") || name.includes("bruchstein")) {
            // K156: gleiche Abdunklung wie PC; die alte 1,9x-Aufhellung plus
            // Emissive machte die Ringmauer auf dem Tablet zur hellen Wand
            // (helles Band im Ferngrund).
            material.color.multiplyScalar(0.9);
            material.roughness = Math.max(material.roughness, 0.92);
            material.envMapIntensity = 0.25;
          }
          for (const t of [material.map, material.emissiveMap]) if (t) t.colorSpace = THREE.SRGBColorSpace;
          for (const t of [material.normalMap, material.roughnessMap, material.metalnessMap]) if (t) t.colorSpace = THREE.NoColorSpace;
          if (name.includes("leuchtpilz")) {
            material.emissive = new THREE.Color(0x38e8dc);
            material.emissiveMap = material.map ?? null;
            material.emissiveIntensity = 0.9;
            material.color.setRGB(0.9, 1.0, 1.0);
          }
          if (name.includes("bruchsteinmauer")) {
            // Ringmauer: mattes Bruchstein-Material (kein Metallglanz, flacheres Relief).
            material.envMapIntensity = 0.35;
            material.roughness = Math.max(material.roughness ?? 1, 0.85);
            if (material.normalScale) material.normalScale.setScalar(Math.min(material.normalScale.x, 0.7));
            // K156: Die gebackene Tablet-Normalenkarte der 12-Tris-Huelle traegt
            // Moos-/Steilnormalen, die auf der flachen Box als helle Rasterflecken
            // aufleuchten; auf dem Tablet ohne Normalenkarte (Farbe/Relief bleiben).
            if (this.tablet) material.normalMap = null;
          }
        }
        const tris = merged.index ? merged.index.count / 3 : merged.attributes.position.count / 3;
        // K120: Tablet-Props ohne PBR-GGX (Lambert), PC bleibt PBR.
        const outMat: THREE.Material = this.tablet && material.isMeshStandardMaterial
          ? toTabletLambert(material)
          : material;
        return { name, geo: merged, mat: outMat, size, tris };
      } catch {
        // naechster Kandidat
      }
    }
    return null;
  }

  private async loadAndRebuild(): Promise<PropsStatusLike> {
    if (typeof document === "undefined" || typeof fetch === "undefined") {
      this.status.ready = true;
      return this.status;
    }
    await this.loadManifest();
    const names = new Set<string>();
    for (const p of this.ort.props) {
      if (p.kind === "open-grave") continue; // K71: eigene Loch-Meshes
      names.add(p.name);
    }
    for (const w of this.ort.walls) names.add(w.model);
    if (this.ort.walls.some((w) => w.style !== "niedrig-zerfallen")) {
      names.add("stein-mittel");
      names.add("stein-gross");
      names.add("geroell-steine");
    }
    for (const s of this.ort.scatter) names.add(s.model);
    const assets = new Map<string, OrtAsset>();
    const list = [...names];
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < list.length) {
        const name = list[cursor++];
        const a = await this.loadAsset(name);
        if (a) assets.set(name, a);
        else this.status.failed.push(name);
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, list.length) }, () => worker()));
    if (typeof document !== "undefined") {
      this.buildStaticProps(assets);
      this.buildGate();
      this.status.ready = true;
    }
    return this.status;
  }

  private tileGroup(lx: number, lz: number): THREE.Group {
    const tx = Math.floor((lx + this.ort.widthM / 2) / TILE_M);
    const tz = Math.floor((lz + this.ort.heightM / 2) / TILE_M);
    const key = `${tx},${tz}`;
    let g = this.tileGroups.get(key);
    if (!g) {
      g = new THREE.Group();
      g.name = `ort-tile-${tx}-${tz}`;
      this.tileGroups.set(key, g);
      this.propsGroup.add(g);
    }
    return g;
  }

  private scatterTileGroup(lx: number, lz: number): THREE.Group {
    const tx = Math.floor((lx + this.ort.widthM / 2) / TILE_M);
    const tz = Math.floor((lz + this.ort.heightM / 2) / TILE_M);
    const key = `${tx},${tz}`;
    let g = this.scatterTileGroups.get(key);
    if (!g) {
      g = new THREE.Group();
      g.name = `ort-detail-tile-${tx}-${tz}`;
      this.scatterTileGroups.set(key, g);
      this.scatterGroup.add(g);
    }
    return g;
  }

  private buildStaticProps(assets: Map<string, OrtAsset>): void {
    // Alte Kacheln entfernen (Modellaustausch atomar).
    for (const g of this.tileGroups.values()) this.propsGroup.remove(g);
    this.tileGroups.clear();
    for (const g of this.scatterTileGroups.values()) this.scatterGroup.remove(g);
    this.scatterTileGroups.clear();
    for (const m of this.tabletMergedMeshes) m.parent?.remove(m);
    this.tabletMergedMeshes.length = 0;
    // Status fuer den Neuaufbau leeren (Zaehler nicht doppelt).
    this.status.loaded.length = 0;
    this.status.fallback.length = 0;
    this.status.instances = {};
    this.status.samples.length = 0;
    this.status.lodCandidates.length = 0;
    this.status.glbInstances = 0;
    this.status.fallbackInstances = 0;
    this.status.budgetSkipped = 0;
    this.status.lodSkipped = 0;
    for (const g of this.mushroomGlows) g.mat.dispose();
    this.mushroomGlows.length = 0;
    for (const pl of this.mushroomPointLights) {
      const idx = this.pointLights.findIndex((p) => p.light === pl);
      if (idx >= 0) this.pointLights.splice(idx, 1);
      pl.dispose();
    }
    this.mushroomPointLights.length = 0;
    while (this.mushroomGlowGroup.children.length > 0) {
      this.mushroomGlowGroup.remove(this.mushroomGlowGroup.children[0]);
    }
    const mushroomSpots: { x: number; y: number; z: number; gross: boolean; heightM: number }[] = [];
    const buckets = new Map<string, { tile: THREE.Group; model: string; placeholder: string; items: { x: number; z: number; y: number; rot: number; sx: number; sy: number; sz: number; tiltX?: number; tiltZ?: number; color?: [number, number, number] }[]; castShadow: boolean }>();
    const addInst = (tile: THREE.Group, model: string, placeholder: string, x: number, z: number, y: number, rot: number, sx: number, sy: number, sz: number, castShadow: boolean, tiltX = 0, tiltZ = 0, color?: [number, number, number]): void => {
      // Tablet: gleiche Modelle ueber alle 12-m-Kacheln je Modell mergen
      // (178 -> ~50 Draw-Calls; nur die schwere Bruchsteinmauer bleibt je
      // Kachel frustum-cullbar, damit ihre ~210k Tris nicht alle gezeichnet werden).
      const scatter = tile.parent === this.scatterGroup;
      const mergeTablet = this.tablet;
      const root = mergeTablet ? (scatter ? this.scatterGroup : this.propsGroup) : tile;
      const key = mergeTablet ? `m|${scatter ? "s" : "p"}|${model}|${placeholder}` : `${tile.name}|${model}|${placeholder}`;
      let b = buckets.get(key);
      if (!b) {
        b = { tile: root, model, placeholder, items: [], castShadow };
        buckets.set(key, b);
      }
      b.items.push({ x, z, y, rot, sx, sy, sz, tiltX, tiltZ, color });
    };
    const addModel = (p: { name: string; placeholder?: string }, lx: number, lz: number, rot: number, heightM: number, widthM: number | undefined, depthM: number | undefined, castShadow = true, tiltX = 0, tiltZ = 0, sink = 0): void => {
      const tile = this.tileGroup(lx, lz);
      const w = localToWorld(this.ort, lx, lz);
      const y = this.heightAt(w.x, w.z);
      const asset = assets.get(p.name);
      if (asset) {
        const s = heightM > 0 ? heightM / Math.max(1e-4, asset.size.y) : 1;
        addInst(tile, p.name, "", w.x, w.z, y - sink, rot + Math.PI, s, s, s, castShadow, tiltX, tiltZ);
        this.status.glbInstances++;
        (this.status.instances[p.name] ??= []).push({ x: w.x, z: w.z });
        if (this.status.samples.length < 120) this.status.samples.push({ name: p.name, x: w.x, z: w.z });
      } else {
        const shape = p.placeholder ?? "box";
        const sx = widthM && widthM > 0 ? widthM : (shape === "cylinder" ? 0.9 : 1.0);
        const sz = depthM && depthM > 0 ? depthM : (shape === "cylinder" ? 0.9 : 1.0);
        addInst(tile, `__ph:${shape}`, shape, w.x, w.z, y, rot + Math.PI, sx, heightM, sz, castShadow, tiltX, tiltZ);
        this.status.fallbackInstances++;
        if (!this.status.fallback.includes(p.name)) this.status.fallback.push(p.name);
      }
    };

    // --- Requisiten aus der Ortdatei (inkl. Grabsteine) --------------------
    for (const p of this.ort.props) {
      if (p.kind === "gate") continue; // Tor baut buildGate() animiert auf
      if (p.kind === "open-grave") continue; // K71: eigene Loch-Meshes
      let rot = p.rot;
      let tiltX = p.tiltX ?? 0, tiltZ = p.tiltZ ?? 0;
      let h = p.heightM;
      let sink = 0;
      if (p.kind === "gravestone" || p.kind === "cross") {
        const hs = hashStr(p.id) ^ this.seed;
        rot += (hash01(hs & 0xffff, 3, 401) - 0.5) * 0.10;
        // K70: bis 15 Grad schief, meist vor/zurueck, selten seitlich;
        // alte Steine sinken tiefer ein (Verwitterung).
        tiltX = Math.max(-0.26, Math.min(0.26, tiltX + (hash01(hs & 0xffff, 5, 409) - 0.5) * 0.06));
        tiltZ = Math.max(-0.10, Math.min(0.10, tiltZ + (hash01(hs & 0xffff, 7, 419) - 0.5) * 0.04));
        h *= 0.96 + hash01(hs & 0xffff, 11, 421) * 0.08;
        sink = hash01(hs & 0xffff, 13, 431) * 0.13;
      }
      // K70/Lesbarkeit: Steine, Deko und Mauern werfen keine langen harten
      // Schlagschatten mehr (Kontaktschatten liegt darunter); Bauten, Baeume
      // und die wenigen grossen Statuen werfen noch Schatten (Tonwert).
      const castShadow = p.kind === "structure" || p.kind === "tree" || p.kind === "statue";
      addModel(p, p.x, p.z, rot, h, p.widthM, p.depthM, castShadow, tiltX, tiltZ, sink);
    }

    // --- Ringmauer (Oeffnungen ausgespart) ----------------------------------
    for (const wall of this.ort.walls) {
      const horizontal = wall.side === "north" || wall.side === "south";
      const lo = horizontal ? Math.min(wall.from.x, wall.to.x) : Math.min(wall.from.z, wall.to.z);
      const hi = horizontal ? Math.max(wall.from.x, wall.to.x) : Math.max(wall.from.z, wall.to.z);
      const fixed = horizontal ? wall.from.z : wall.from.x;
      const asset = assets.get(wall.model);
      // K70/Lesbarkeit: die niedrige Suedmauer steht zwischen Kamera und Spiel
      // und wirft keine harten Streifen ins Vordergrundbild; die hohen Ring-
      // mauern geben weiter Tonwert/Schatten.
      const wallShadow = wall.style !== "niedrig-zerfallen";
      if (wall.style === "niedrig-zerfallen") {
        // K106: alte niedrige Suedmauer statt Kastenreihe: ungleiche
        // Bruchstein-Stuecke (Laenge/Hoehe), Luecken, schraege/abgesunkene
        // Steine und Moos-/Feuchtton je Stueck (mauerLayout.ts). Nur
        // Darstellung; Kollision und Wege bleiben wie in der Ortdatei.
        const baseLen = asset
          ? Math.max(0.45, asset.size.x * (wall.heightM / Math.max(1e-4, asset.size.y)))
          : 1.6;
        const baseS = asset ? wall.heightM / Math.max(1e-4, asset.size.y) : 1;
        for (const piece of lowWallLayout(wall, baseLen)) {
          const lx = horizontal ? piece.center : fixed + piece.jitter;
          const lz = horizontal ? fixed + piece.jitter : piece.center;
          const tile = this.tileGroup(lx, lz);
          const w = localToWorld(this.ort, lx, lz);
          const y = this.heightAt(w.x, w.z);
          const rot = (horizontal ? 0 : Math.PI / 2) + Math.PI + piece.yaw;
          const depthF = 0.86 + hash01(Math.round(piece.center * 100), wall.side.length, 445) * 0.24;
          if (asset) {
            addInst(tile, wall.model, "", w.x, w.z, y - piece.sink, rot, baseS * piece.lenF, baseS * piece.hF, baseS * depthF, wallShadow, piece.tiltX, piece.tiltZ, piece.color);
            this.status.glbInstances++;
          } else {
            addInst(tile, "__ph:box", "box", w.x, w.z, y - piece.sink, rot, piece.len, wall.heightM * piece.hF, wall.thicknessM * depthF, wallShadow, piece.tiltX, piece.tiltZ, piece.color);
            this.status.fallbackInstances++;
          }
        }
        continue;
      }
      if (asset) {
        // K91: hohe Ringmauer mit ungleichen Steinlaengen/-hoehen, versetzten
        // Lagen und unregelmaessigen Decksteinen statt 2-m-Stapel (Suedmauer
        // unten unveraendert). K69-Stein/K119-Moos bleiben im GLB erhalten.
        const capAsset = assets.get("stein-mittel");
        const layout = bruchWallLayout(wall, Math.max(0.8, asset.size.x), asset.size.y, capAsset?.size.y ?? 0.22);
        for (const p of layout.pieces) {
          const lx = horizontal ? p.center : fixed + p.crossJitter;
          const lz = horizontal ? fixed + p.crossJitter : p.center;
          const tile = this.tileGroup(lx, lz);
          const w = localToWorld(this.ort, lx, lz);
          const y = this.heightAt(w.x, w.z);
          const rot = (horizontal ? 0 : Math.PI / 2) + Math.PI + (p.yawFlip ? Math.PI : 0) + p.yawJitter;
          addInst(tile, wall.model, "", w.x, w.z, y + p.y, rot, p.scaleX, p.scaleY, p.depthF, wallShadow, p.tiltX, p.tiltZ);
          this.status.glbInstances++;
        }
        if (capAsset) {
          for (const c of layout.capstones) {
            const lx = horizontal ? c.center : fixed + c.crossJitter;
            const lz = horizontal ? fixed + c.crossJitter : c.center;
            const tile = this.tileGroup(lx, lz);
            const w = localToWorld(this.ort, lx, lz);
            const y = this.heightAt(w.x, w.z);
            const rot = (horizontal ? 0 : Math.PI / 2) + c.yaw;
            addInst(tile, "stein-mittel", "", w.x, w.z, y + c.y, rot, c.scale, c.scale, c.scale, wallShadow, c.tiltX, c.tiltZ);
            this.status.glbInstances++;
          }
        }
        // K159: Torpfeiler an den Torwangen (gleiches Bruchstein-Modell).
        for (const p of layout.piers) {
          const lx = horizontal ? p.center : fixed + p.crossJitter;
          const lz = horizontal ? fixed + p.crossJitter : p.center;
          const tile = this.tileGroup(lx, lz);
          const w = localToWorld(this.ort, lx, lz);
          const y = this.heightAt(w.x, w.z);
          const rot = (horizontal ? 0 : Math.PI / 2) + Math.PI + (p.yawFlip ? Math.PI : 0) + p.yawJitter;
          addInst(tile, wall.model, "", w.x, w.z, y + p.y, rot, p.scaleX, p.scaleY, p.depthF, wallShadow, p.tiltX, p.tiltZ);
          this.status.glbInstances++;
        }
        // K159: Schutt/Halden aus vorhandenen Steinmodellen an den Mauerenden.
        for (const r of layout.rubble) {
          const ra = assets.get(r.model);
          if (!ra) continue;
          const lx = horizontal ? r.center : fixed + r.cross;
          const lz = horizontal ? fixed + r.cross : r.center;
          const tile = this.tileGroup(lx, lz);
          const w = localToWorld(this.ort, lx, lz);
          const y = this.heightAt(w.x, w.z);
          const s = r.heightM / Math.max(1e-4, ra.size.y);
          addInst(tile, r.model, "", w.x, w.z, y + r.y - r.sink, r.yaw, s, s, s, wallShadow, r.tiltX, r.tiltZ);
          this.status.glbInstances++;
        }
        continue;
      } else {
        const piece = 2.0;
        for (let t = lo + piece * 0.5; t < hi; t += piece) {
          const inOpening = wall.openings.some((o) => Math.abs(t - o.at) < o.widthM * 0.5 + 0.2);
          if (inOpening) continue;
          const lx = horizontal ? t : fixed;
          const lz = horizontal ? fixed : t;
          const rot = horizontal ? 0 : Math.PI / 2;
          const tile = this.tileGroup(lx, lz);
          const w = localToWorld(this.ort, lx, lz);
          const y = this.heightAt(w.x, w.z);
          addInst(tile, "__ph:box", "box", w.x, w.z, y, rot + Math.PI, piece, wall.heightM, wall.thicknessM, wallShadow);
          this.status.fallbackInstances++;
        }
      }
    }

    // --- Kleinteile je Seed -------------------------------------------------
    const ib = innerBounds(this.ort);
    const area = this.ort.widthM * this.ort.heightM;
    for (let ri = 0; ri < this.ort.scatter.length; ri++) {
      const rule: OrtScatterRule = this.ort.scatter[ri];
      // K47/K79: Tablet streut Kleinteile (Gras/Farn/Pilze/Kiesel) duenner
      // (0,45x) — die 160 InstancedMeshes/162k Tris der Streuung kosteten
      // sonst ~3-4 ms/Bild; feste Graeber/Deko bleiben unveraendert.
      const total = Math.round(rule.density * (area / 100) * (this.tablet ? 0.10 : 1));
      let placed = 0;
      const maxAttempts = Math.max(40, total * 30);
      for (let k = 0; k < maxAttempts && placed < total; k++) {
        const hs = (this.seed * 73856093) ^ (ri * 19349663) ^ (k * 83492791);
        const lx = ib.minX + 0.6 + hash01(hs & 0xffff, 3, 433) * (ib.maxX - ib.minX - 1.2);
        const lz = ib.minZ + 0.6 + hash01(hs & 0xffff, 5, 439) * (ib.maxZ - ib.minZ - 1.2);
        const surf = surfaceAt(this.ort, lx, lz);
        if (!rule.surfaces.includes(surf)) continue;
        if (surf === "path" || surf === "plaza") {
          if (rule.pathClearanceM > 0.5) continue;
        } else if (rule.pathClearanceM > 0) {
          const dp = distToPath(this.ort, lx, lz).dist;
          if (dp < rule.pathClearanceM) continue;
        }
        if (blockedAt(this.ort, lx, lz, 0.28, false, false)) continue;
        if (surf === "water" && !rule.surfaces.includes("water")) continue;
        const scale = rule.minScale + hash01(hs & 0xffff, 7, 443) * (rule.maxScale - rule.minScale);
        const w = localToWorld(this.ort, lx, lz);
        const y = this.heightAt(w.x, w.z) - (rule.sinkM ?? 0);
        const rot = hash01(hs & 0xffff, 11, 449) * Math.PI * 2;
        const tile = this.scatterTileGroup(lx, lz);
        const asset = assets.get(rule.model);
        if (!asset) {
          // Kleinteile ohne Modell werden ausgelassen (keine Platzhalter-Wuerfel
          // im Gras); sobald das Modell da ist, erscheinen sie automatisch.
          placed = total;
          break;
        }
        const s = rule.heightM && rule.heightM > 0
          ? (rule.heightM * scale) / Math.max(0.02, asset.size.y)
          : scale;
        addInst(tile, rule.model, "", w.x, w.z, y, rot + Math.PI, s, s, s, rule.castShadow !== false);
        if (rule.model.includes("leuchtpilz")) {
          mushroomSpots.push({
            x: w.x, y, z: w.z,
            gross: rule.model.includes("gross"),
            heightM: (rule.heightM ?? 0.2) * scale,
          });
        }
        this.status.glbInstances++;
        placed++;
      }
    }

    // --- Pilzschein nur an echten Pilzstandorten, am Boden, halb so stark --
    if (this.mushroomGlowTex && this.mushroomGlowGeo) {
      const addGlowInstances = (
        spots: { x: number; y: number; z: number }[],
        size: number,
        opacity: number,
        phase: number,
      ): void => {
        if (spots.length === 0) return;
        const mat = new THREE.MeshBasicMaterial({
          map: this.mushroomGlowTex,
          color: 0x58f0e0,
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity,
          depthWrite: false,
          fog: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const mesh = new THREE.InstancedMesh(this.mushroomGlowGeo!, mat, spots.length);
        mesh.name = "ort-mushroom-glow";
        mesh.frustumCulled = false;
        mesh.renderOrder = 2;
        this.tmpQ.identity();
        for (let i = 0; i < spots.length; i++) {
          const m = spots[i];
          this.tmpP.set(m.x, m.y + 0.025, m.z);
          this.tmpS.set(size, 1, size * 0.82);
          this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
          mesh.setMatrixAt(i, this.tmpM);
        }
        mesh.instanceMatrix.needsUpdate = true;
        this.mushroomGlowGroup.add(mesh);
        this.mushroomGlows.push({ mat, phase, baseOp: opacity });
      };
      const gross = mushroomSpots.filter((m) => m.gross);
      const small = mushroomSpots.filter((m) => !m.gross);
      addGlowInstances(gross, 1.9, 0.42, 0.7);
      addGlowInstances(small, 1.3, 0.36, 2.1);
      let grossLightCount = 0;
      for (let i = 0; i < gross.length && grossLightCount < 6; i++) {
        const m = gross[i];
        grossLightCount++;
        const pl = new THREE.PointLight(0x45e0d2, 3.0, 6.5, 2);
        pl.position.set(m.x, m.y + 0.18, m.z);
        this.mushroomGlowGroup.add(pl);
        this.mushroomPointLights.push(pl);
        this.pointLights.push({ light: pl, base: 3.0, phase: i * 0.9, hz: 1.4 });
      }
    }

    // --- Buckets -> InstancedMeshes ----------------------------------------
    const phGeos = new Map<string, THREE.BufferGeometry>();
    const phMats = new Map<string, THREE.Material>();
    const matFor = (shape: string, model: string): THREE.Material => {
      let m = phMats.get(shape);
      if (m) return m;
      const isMetal = shape === "gate";
      const isEarth = shape === "mound";
      const color = isMetal ? 0x34383c : isEarth ? 0x6a5844 : 0xb9b4a8;
      m = this.tablet
        ? new THREE.MeshLambertMaterial({
            color,
            map: isMetal || isEarth ? null : makeStoneTexture(),
          })
        : new THREE.MeshStandardMaterial({
            color,
            map: isMetal || isEarth ? null : makeStoneTexture(),
            roughness: isMetal ? 0.55 : 0.9,
            metalness: isMetal ? 0.6 : 0.02,
            envMapIntensity: 0.5,
          });
      m.name = `ort-ph:${shape}`;
      phMats.set(shape, m);
      return m;
    };
    const tmpColor = new THREE.Color();
    for (const b of buckets.values()) {
      let geo: THREE.BufferGeometry;
      let mat: THREE.Material;
      if (b.model.startsWith("__ph:")) {
        const shape = b.placeholder || "box";
        geo = phGeos.get(shape) ?? makePlaceholderGeometry(shape);
        phGeos.set(shape, geo);
        mat = matFor(shape, b.model);
      } else {
        const asset = assets.get(b.model)!;
        geo = asset.geo;
        mat = asset.mat;
      }
      const mesh = new THREE.InstancedMesh(geo, mat, b.items.length);
      mesh.name = b.model.startsWith("__ph:") ? `ort-ph-${b.placeholder}` : `ort-prop-${b.model}`;
      // KAMERA K55: Vordergrund-Ausblendung (foregroundFade.ts) erkennt die
      // statischen Requisiten an diesem Merkmal; Streu-Kleinteile bleiben aus.
      if (b.tile.parent === this.propsGroup) mesh.userData.foregroundFade = true;
      // K79: statische Schatten wie am PC; die Mondkarte wird auf dem Tablet
      // einmal im Prewarm gebacken (kein Schatten-Pass je Bild).
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const hasColor = b.items.some((it) => it.color !== undefined);
      for (let i = 0; i < b.items.length; i++) {
        const it = b.items[i];
        this.tmpE.set(it.tiltX ?? 0, it.rot, it.tiltZ ?? 0);
        this.tmpQ.setFromEuler(this.tmpE);
        this.tmpP.set(it.x, it.y, it.z);
        this.tmpS.set(it.sx, it.sy, it.sz);
        this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
        mesh.setMatrixAt(i, this.tmpM);
        if (hasColor) {
          const c = it.color ?? [1, 1, 1];
          tmpColor.setRGB(c[0], c[1], c[2]);
          mesh.setColorAt(i, tmpColor);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (hasColor && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      // Tablet: Kachel-Frustum-Culling (nur sichtbare 12-m-Kacheln zeichnen;
      // vorher wurden alle ~30 Kacheln / 225k Prop-Tris jeden Frame gerendert).
      if (this.tablet) {
        mesh.frustumCulled = true;
        mesh.computeBoundingSphere();
        if (b.tile === this.scatterGroup || b.tile === this.propsGroup) this.tabletMergedMeshes.push(mesh);
      }
      b.tile.add(mesh);
    }
    // status.loaded fuers Look-at-Format
    this.status.loaded.length = 0;
    for (const [name, asset] of assets) {
      const n = this.status.instances[name]?.length ?? 0;
      if (n > 0) this.status.loaded.push(`${name}(${n}×, h=${asset.size.y.toFixed(2)}→${asset.size.y.toFixed(2)}m)`);
    }
  }

  /** Eisentor (zwei Fluegel, oeffnen/schliessen ueber die Run-Zeit). */
  private buildGate(): void {
    if (this.gateRoot) {
      this.propsGroup.remove(this.gateRoot);
      this.gateRoot = null;
    }
    const g = this.ort.props.find((p) => p.kind === "gate");
    if (!g) return;
    const w = localToWorld(this.ort, g.x, g.z);
    const y = this.heightAt(w.x, w.z);
    const root = new THREE.Group();
    root.name = "ort-gate";
    root.userData.foregroundFade = true;
    root.position.set(w.x, y, w.z);
    root.rotation.y = Math.PI;
    const metal = new THREE.MeshStandardMaterial({ color: 0x24272a, roughness: 0.55, metalness: 0.7, envMapIntensity: 0.5 });
    const halfW = (g.widthM ?? 4.5) * 0.5;
    const h = g.heightM ?? 3.4;
    const makeLeaf = (sign: number): THREE.Group => {
      const leaf = new THREE.Group();
      const barGeo = new THREE.BoxGeometry(0.07, h - 0.3, 0.07);
      for (let i = 0; i < 7; i++) {
        const bar = new THREE.Mesh(barGeo, metal);
        bar.position.set(sign * (0.12 + i * (halfW - 0.12) / 7), (h - 0.3) * 0.5, 0);
        leaf.add(bar);
      }
      const railGeo = new THREE.BoxGeometry(halfW - 0.1, 0.09, 0.09);
      for (const yy of [0.35, h * 0.55, h - 0.35]) {
        const rail = new THREE.Mesh(railGeo, metal);
        rail.position.set(sign * halfW * 0.5, yy, 0);
        leaf.add(rail);
      }
      // Spitzbogen-Andeutung
      const arch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.8, 0.08), metal);
      arch.position.set(sign * 0.3, h - 0.05, 0);
      arch.rotation.z = sign * -0.5;
      leaf.add(arch);
      return leaf;
    };
    const left = makeLeaf(1);
    const right = makeLeaf(-1);
    left.position.x = -halfW;
    right.position.x = halfW;
    root.add(left, right);
    this.gateLeft = left;
    this.gateRight = right;
    this.gateRoot = root;
    this.propsGroup.add(root);
  }

  /** Je Frame: Nebel, Laternen, Tor, Morgendaemmerung. */
  update(camPos: THREE.Vector3, lanternPos: THREE.Vector3, time: number, focusX?: number, focusZ?: number): void {
    if (this.groundMood) {
      this.groundMood.uCamPos.value.copy(camPos);
      this.groundMood.uLanternPos.value.copy(lanternPos);
      this.groundMood.uTime.value = time;
    }
    this.groundUniforms?.uGroundLanternPos.value.copy(lanternPos);
    const tl = this.ort.timeline;
    const runT = Math.max(0, time);
    const fx = focusX ?? camPos.x;
    const fz = focusZ ?? camPos.z;
    const fogK = 1 + (tl.fogDensityEnd - 1) * Math.min(1, runT / 1800);
    for (const f of this.fogSprites) {
      const m = f.sprite.material as THREE.SpriteMaterial;
      const drift = Math.sin(time * 0.08 + f.phase) * 0.25 + 1;
      m.opacity = Math.min(0.5, f.baseOp * fogK * drift);
      f.sprite.position.x += Math.sin(time * 0.05 + f.phase) * 0.0015;
    }
    for (const g of this.glowSprites) {
      const m = g.sprite.material as THREE.SpriteMaterial;
      m.opacity = g.base * (0.86 + 0.14 * Math.sin(time * 7 + g.phase));
    }
    for (const p of this.pointLights) {
      const fl = p.hz > 0 ? 1 + Math.sin(time * p.hz + p.phase) * 0.08 : 1;
      p.light.intensity = p.base * fl;
    }
    for (const g of this.mushroomGlows) {
      g.mat.opacity = g.baseOp * (0.82 + 0.18 * Math.sin(time * 1.5 + g.phase));
    }
    if (this.gateLeft && this.gateRight) {
      const span = Math.max(1, tl.gateCloseToS - tl.gateCloseFromS);
      const k = Math.max(0, Math.min(1, (runT - tl.gateCloseFromS) / span));
      const ease = k * k * (3 - 2 * k);
      const openAngle = 1.35 * (1 - ease);
      this.gateLeft.rotation.y = openAngle;
      this.gateRight.rotation.y = -openAngle;
    }
    if (this.dawnSprite) {
      const k = Math.max(0, Math.min(1, (runT - tl.dawnFromS) / Math.max(1, 1800 - tl.dawnFromS)));
      (this.dawnSprite.material as THREE.SpriteMaterial).opacity = k * 0.5;
    }
    void camPos;
  }

  updateDetails(_camPos: THREE.Vector3, _camRight: THREE.Vector3, time: number): void {
    // Details (Nebel) werden in update() mit der Run-Zeit bewegt; hier nur
    // die Uhr weiterreichen, damit der Aufrufvertrag von DetailLayer bleibt.
    void time;
  }

  updateProps(_camera: THREE.Camera): void { /* statisch gebuendelt; kein Rim-Patch noetig */ }

  /** Aktive Modellnamen (Diagnose/Test). */
  modelNames(): string[] {
    return [...new Set(this.ort.props.map((p) => p.name))];
  }
}
