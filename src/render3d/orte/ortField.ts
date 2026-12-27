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
import { knackigNormals, KNORM_STEINE } from "../knackig";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SimplifyModifier } from "three/examples/jsm/modifiers/SimplifyModifier.js";
import { fetchGlbBuffer } from "../propsGltf";
import { filtereStartModelle } from "../../laden/ortStart";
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
import { makeOrtGroundMaskTextureLaden } from "./ortMaskeLaden";
import { bruchWallLayout } from "./mauerBruch";
import type { OrtDef, OrtProp, OrtScatterRule } from "./types";
import { buildOpenGraveGroup, buildOrtTerrainTiles, gelaendeAttributeAt } from "./openGraves";
import { lowWallLayout } from "./mauerLayout";
import { remapBoxUV, WALL_TEXEL_PER_M } from "./mauerUV";
import { buildCryptRoofGroup } from "./gruftDach";
import { WatenRinge, type WatenSim } from "./waten";
import { PfuetzenRinge } from "./pfuetzeRinge";
import { buildKapellenRoofGroup } from "./kapellenDach";
import { pondShoreGlsl } from "./teichUfer";
import { NASS_PC_MAP, NASS_TABLET_MAP, NASS_PC_SHEEN, NASS_TABLET_SHEEN, NASS_GLINT_GLSL } from "./nassheit";
import { gelaendeMaterialGlsl, gelaendeNoiseGlsl, gelaendeVertexAssign, gelaendeVertexDecl, hangLightGlsl, hangVertexAssign, hangVertexDecl } from "./gelaendeMaterial";
import { applyEarthLook, applyStoneLook, isLooseRockModel, isStoneModel } from "./friedhofMaterial";
import { buildContactShadows } from "./contactShadows";
import { buildOrtFootprints } from "./ortWegSpuren";
import { heightAt as gelaendeHeightAt, terrainNormalAt, neigungAusNormal, type TerrainNormal } from "./hoehe";
import { findeVorrat } from "../licht/vorrat";
import { loadOrtFest, type OrtFest } from "./ortFest";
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

function k540Mark(name: string): void {
  if (typeof performance !== "undefined" && typeof performance.mark === "function") performance.mark(`lf-k540-${name}`);
}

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
  private moundMat!: THREE.MeshStandardMaterial | THREE.ShaderMaterial;
  private groundUniforms: GroundDetailUniforms | null = null;
  private groundMood: MoodUniforms | null = null;
  private waterMat!: THREE.Material;
  private waten: WatenRinge | null = null;
  private pfuetzeRinge: PfuetzenRinge | null = null;
  private gateRoot: THREE.Group | null = null;
  private readonly fogSprites: { sprite: THREE.Sprite; baseOp: number; phase: number; zone: number }[] = [];
  private readonly glowSprites: { sprite: THREE.Sprite; phase: number; base: number }[] = [];
  private readonly mushroomGlows: { mat: THREE.MeshBasicMaterial; phase: number; baseOp: number }[] = [];
  private readonly pointLights: {
    id: string; pos: THREE.Vector3; color: number; base: number; distance: number; phase: number; hz: number;
  }[] = [];
  private readonly mushroomGlowGroup = new THREE.Group();
  private mushroomGlowTex: THREE.Texture | null = null;
  private mushroomGlowGeo: THREE.PlaneGeometry | null = null;
  private gateLeft: THREE.Group | null = null;
  private gateRight: THREE.Group | null = null;
  private dawnSprite: THREE.Sprite | null = null;
  private readonly tileGroups = new Map<string, THREE.Group>();
  private fest: OrtFest | null = null;
  private readonly festOn: boolean;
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

    this.festOn = typeof document !== "undefined" && typeof location !== "undefined"
      && new URLSearchParams(location.search).get("fest") !== "0";
    k540Mark("ortfield-start");
    this.groundReady = this.buildGround();
    k540Mark("ortfield-ground-ende");
    this.buildWater();
    k540Mark("ortfield-water-ende");
    this.buildFogAndLights();
    k540Mark("ortfield-fog-ende");
    // Fester Friedhof (?fest=1, Standard): gebackene Datei statt Requisitenaufbau.
    // ?fest=0 haelt den alten Weg fuer den Vergleich.
    if (!this.festOn) {
      // Sofortige Platzhalter-Darstellung (Modellaustausch folgt atomar).
      this.buildStaticProps(new Map());
    }
    this.buildGate();
    k540Mark("ortfield-gate-ende");
    // K71: offene Graeber als echte Loecher (Grube, Rand, Erdhaufen, Bretter).
    this.group.add(buildOpenGraveGroup(this.ort, (wx, wz) => this.heightAt(wx, wz), this.tablet));
    k540Mark("ortfield-opengraves-ende");
    // K357: Teichufer gehoert zum Boden (1,5 m nasse dunkle Erde im
    // Boden-Shader, kein eigenes Band, keine Scheibe, keine erhabene Kante).
    // K70: weicher Kontaktschatten; auch im festen Weg wie im alten Weg
    // (gleiches Bild, Bodenabdunklung unter Requisiten).
    {
      const contactShadows = buildContactShadows(this.ort, (wx, wz) => this.heightAt(wx, wz));
      if (contactShadows) this.group.add(contactShadows);
    }
    k540Mark("ortfield-contacts-ende");
    {
      const spuren = buildOrtFootprints(this.ort, (wx, wz) => this.heightAt(wx, wz), this.tablet);
      if (spuren) this.group.add(spuren);
    }
    k540Mark("ortfield-footprints-ende");
    this.status.ready = true;
    k540Mark("ortfield-ende");
    this.ready = this.festOn ? this.loadFest() : this.loadAndRebuild();
    this.props.ready = this.ready;
  }

  /** Gelaendehoehe in Weltmetern aus der eingefrorenen Hoehenkarte (0,5 m). */
  heightAt = (wx: number, wz: number): number => gelaendeHeightAt(this.ort, wx, wz);

  /** Gelaendenormale an einer Weltposition (fuer Neigung von Teilen/Effekten). */
  terrainNormal(wx: number, wz: number, out?: TerrainNormal): TerrainNormal {
    return terrainNormalAt(this.ort, wx, wz, out);
  }

  /** Kippwinkel fuer ein Teil, das der Neigung folgt (anteil 0..1). */
  tiltAt(wx: number, wz: number, anteil = 1): { tiltX: number; tiltZ: number } {
    return neigungAusNormal(this.terrainNormal(wx, wz), anteil);
  }

  setFineRelief(_on: boolean): void { /* flacher Ort: kein Feingitter */ }

  /** Kompatibilitaet zur v3-WorldField-Schnittstelle (Kamera-Backdrop). */
  setBackdropMode(_mode: "game" | "overview" | "reference"): void { /* Ort hat feste Kulisse */ }

  private buildGround(): Promise<void> {
    // K71/K368: 0,5-m-Bodennetz in Kacheln, Loecher an den offenen Graebern,
    // Normalen aus der Hoehenkarte, Aussenkranz mit gleichem Uebergang.
    k540Mark("terrain-start");
    const tiles = buildOrtTerrainTiles(
      this.ort,
      (wx, wz) => this.heightAt(wx, wz),
      (wx, wz) => this.terrainNormal(wx, wz),
    );
    k540Mark("terrain-tiles-ende");
    // Gemeinsames WorldField-Bodenmaterial: gescannte Farbe, NRH-Normalen/
    // Relief, nasse Stellen; die Ortdatei liefert nur die weiche Mischmaske.
    // K540: Maske aus gebackener Datei (asynchron, identische Bytes), damit
    // die 1024x1024-Berechnung den Boot nicht ~0,85 s synchron blockiert.
    const maskLaden = makeOrtGroundMaskTextureLaden(this.ort);
    const mask = maskLaden.texture;
    k540Mark("terrain-mask-ende");
    // K145 (2. Ansatz): Der Weg liegt als weicher, ausgefranster Streifen in
    // dieser Bodenmaske (kein eigenes Band, kein Schweben, keine harte Kante).
    // K145 (50-Grad-Kamera): Der Weg ist nasser Kies/Erde, kein helles/blaues
    // Band. Im selben Bodenmaterial wird der Weg-Ton (gPath) nur maskiert und
    // warm Richtung Erde verschoben (PC/Tablet getrennt, weil das Tablet-Licht
    // dunkler mischt); kein eigenes Band, kein Einheits-Gain 1,8.
    // K161 (Vorgabe 26.12. 19:57): Weg = dunkler, warmer Lehm. Im Mondlicht
    // 0,75-1,05x so hell wie das Gras daneben, Farbton 20-40 Grad, Saettigung
    // 0,08-0,2; im Laternenlicht warmbraun (Tablet war weiss-lila).
    // Tablet bekommt weniger Blau, weil sein Licht staerker blau traegt.
    const pathTintPc = " * mix(vec3(1.0), vec3(2.6, 0.65, 0.0), gPath)";
    const pathTintTablet = " * mix(vec3(1.0), vec3(1.65, 0.38, 0.0), gPath)";
    if (this.tablet) {
      mask.anisotropy = 2; // K120: Bodenkosten senken (vorher 8)
      this.groundMood = makeMoodUniforms();
      const tmat = makeTabletGroundMaterial(makeTabletGroundUniforms(mask, this.groundMood));
      // K376: Gelaende-Attribut (Neigung/Hoehe/Senke/Kante) im Tablet-Shader.
      tmat.vertexShader = tmat.vertexShader
        .replace("varying highp vec3 vGroundWorld;", `varying highp vec3 vGroundWorld;\n${gelaendeVertexDecl()}${hangVertexDecl()}`)
        .replace("vGroundWorld = wp.xyz;", `vGroundWorld = wp.xyz;\n  ${gelaendeVertexAssign()}\n  ${hangVertexAssign()}`);
      tmat.fragmentShader = tmat.fragmentShader.replace(
        "varying highp vec3 vGroundWorld;",
        "varying highp vec3 vGroundWorld;\nvarying vec4 vGelaende;\nvarying vec4 vHang;\n" + gelaendeNoiseGlsl() + NASS_GLINT_GLSL,
      );
      // K507: Zustand der Naesse-Karte fuer den Glanzblock (Wet-A-Wert).
      tmat.fragmentShader = tmat.fragmentShader.replace(
        "  float puddle = 0.0;\n  float pathWet = 0.0;",
        "  float puddle = 0.0;\n  float pathWet = 0.0;\n  float nNassWetA = 0.0;",
      );
      tmat.fragmentShader = tmat.fragmentShader.replace(
        "col = mix(col, col * vec3(1.02, 1.12, 1.24), gPath * 0.92);",
        `col = mix(col, col * vec3(1.02, 1.12, 1.24), gPath * 0.92)${pathTintTablet};`,
      );
      tmat.fragmentShader = tmat.fragmentShader.replace(
        "col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, mix(0.72, 0.50, clamp(gMoss + gRock, 0.0, 1.0)));",
        "col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, min(1.0, mix(0.72, 0.50, clamp(gMoss + gRock, 0.0, 1.0)) + 0.15 * gPath));\n    col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.0 + 0.30 * pathWet * (1.0 - puddle));",
      );
      // K507: feste Naesse-Karte aus A, Pfuetzen mit Himmelsfleck, laengliche
      // Glanzstellen (Mond kalt, Laterne warm) statt der alten Zufalls-Pfuetzen.
      tmat.fragmentShader = tmat.fragmentShader.replace(
        `    // K405: Pfuetzenphase ebenfalls stetig (fract erzeugte gerade diagonale
    // Kanten mit harten Pfuetze/Nicht-Pfuetze-Spruengen).
    float puddleN = 0.5 + 0.5
      * sin(wp.x * 1.45 + wp.y * 1.19 + sin(wp.y * 0.83 - wp.x * 0.71) * 1.6);
    float puddleTh = mix(0.76, 0.58, gPath);
    puddle = smoothstep(puddleTh, puddleTh + 0.21, gWetMask * 0.70 + puddleN * 0.14);
    float wet = clamp(gWetMask * 0.55 * uGroundWet, 0.0, 1.0);
    col *= mix(1.0, 0.80, wet * 0.6);
    pathWet = gPath * clamp(gWetMask * 0.90 + 0.35 * cloud, 0.0, 1.0);
    col *= mix(1.0, 0.74, pathWet * 0.78);
    col = mix(col, col * vec3(0.17, 0.19, 0.21), puddle * 0.92);`,
        NASS_TABLET_MAP,
      );
      tmat.fragmentShader = tmat.fragmentShader.split("N = normalize(vGroundNormalW);").join(
        "N = normalize(vGroundNormalW);\n    N = normalize(mix(N, vec3(0.0, 1.0, 0.0), max(puddle * 0.58, pathWet * 0.30)));",
      );
      // K507: in Pfuetzen die Textur-Sprenkel daempfen (Steine/Fussspuren
      // bleiben sichtbar, aber kein Flimmern/Glitzern auf dem Wasser).
      tmat.fragmentShader = tmat.fragmentShader.replace(
        "col = max((col - vec3(0.022)) * 1.32 + vec3(0.022), vec3(0.0));",
        "col = max((col - vec3(0.022)) * mix(1.32, 0.80, puddle) + vec3(0.022), vec3(0.0));",
      );
      tmat.fragmentShader = tmat.fragmentShader.replace(
        `  // K161: nasse Wegstellen/Pfuetzen auch auf dem Tablet als mattes, breites
  // Glaenzen (entspricht PC-Rauheit 0,44); weich, kein Spiegelstreifen.
  vec3 Vd = normalize(uCamPos - vGroundWorld);
  vec3 LwD = normalize(Lw);
  float wetSheen = clamp(pathWet * 0.85 + puddle * 0.90, 0.0, 1.0);
  float mSheen = pow(max(dot(N, normalize(Lm + Vd)), 0.0), 10.0);
  float lSheen = pow(max(dot(N, normalize(LwD + Vd)), 0.0), 10.0) * lantN * min(1.0, lantAtt * 0.20);
  outCol += (vec3(0.22, 0.27, 0.34) * mSheen + vec3(0.55, 0.30, 0.12) * lSheen) * wetSheen * 0.045;`,
        NASS_TABLET_SHEEN,
      );
      // K363: warmer Laternenfleck im Ort etwas kraeftiger (K340 dunkler
      // Stein + K335 fester Lichtvorrat senkten warm bei 1:00 auf 1,4 %).
      // Kein neues Licht, nur der vorhandene Boden-Laternenkreis der KARTE.
      tmat.fragmentShader = tmat.fragmentShader.replace(
        "outCol += vec3(0.145, 0.078, 0.036) * lfF;",
        "outCol += vec3(0.1885, 0.1014, 0.0468) * lfF;",
      );
      // K357: 1,5-m-Uferstreifen als nasse dunkle Erde im Boden selbst.
      tmat.fragmentShader = tmat.fragmentShader.replace(
        "vec3 albedo = col * uGroundGain;",
        `${pondShoreGlsl(this.ort, "wp", false)}${gelaendeMaterialGlsl(false)}${hangLightGlsl()}  vec3 albedo = col * uGroundGain;`,
      );
      this.terrainMat = tmat;
      // K357: Huegelmaterial = derselbe Boden-Shader (gleiche Textur, gleiche
      // Weltkoordinaten, gleiche Farbe), aber mit echten Flaechennormalen und
      // ohne Glanz (Rauheit 0,95) -> Form/Schatten statt Einheitsfarbe.
      const mv = tmat.vertexShader
        .replace("varying highp vec3 vGroundWorld;", "varying highp vec3 vGroundWorld;\nvarying highp vec3 vMoundN;")
        .replace("vGroundWorld = wp.xyz;", "vGroundWorld = wp.xyz;\n  vMoundN = normalize(normal);");
      const mf = tmat.fragmentShader
        .replace("varying highp vec3 vGroundWorld;", "varying highp vec3 vGroundWorld;\nvarying highp vec3 vMoundN;")
        .split("N = normalize(vGroundNormalW);").join("N = normalize(vMoundN);")
        // Huegel-Requisiten bleiben wie am PC trocken (PC/Tablet gleich).
        .replace(NASS_TABLET_MAP, "    puddle = 0.0;\n    pathWet = 0.0;\n    nNassWetA = 0.0;\n    float nGloss = 0.0;");
      const mm = new THREE.ShaderMaterial({ uniforms: tmat.uniforms, vertexShader: mv, fragmentShader: mf, fog: false });
      mm.name = "mound-ground";
      mm.side = THREE.DoubleSide;
      mm.userData.groundKind = "tablet";
      mm.userData.groundUniforms = tmat.userData.groundUniforms;
      this.moundMat = mm;
    } else {
      const made = makeGroundMaterial(mask);
      const prevCompile = made.mat.onBeforeCompile;
      made.mat.onBeforeCompile = (shader, renderer) => {
        prevCompile?.call(made.mat, shader, renderer);
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", `#include <common>\n${gelaendeVertexDecl()}${hangVertexDecl()}`)
          .replace("#include <begin_vertex>", `#include <begin_vertex>\n  ${gelaendeVertexAssign()}\n  ${hangVertexAssign()}`);
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <common>",
          "#include <common>\nvarying vec4 vGelaende;\nvarying vec4 vHang;\nfloat gNassK = 0.0;\nfloat gPudK = 0.0;\nfloat gRimK = 0.0;\nfloat gNassWetA = 0.0;\nvec3 gNassN = vec3(0.0, 1.0, 0.0);\nfloat gNassRough = 0.4;\n" + gelaendeNoiseGlsl() + NASS_GLINT_GLSL,
        );
        // K507: feste Naesse-Karte aus A, Pfuetzen mit Himmelsfleck, laengliche
        // Glanzstellen (Mond kalt, Laterne warm) statt der alten Zufalls-Pfuetzen.
        shader.fragmentShader = shader.fragmentShader.replace(
          `    // Naehe/Pfuetzen: nur tiefe Senken auf nassem Pfad, fast schwarz, spiegelglatt.
    float low = 1.0 - smoothstep(0.10, 0.40, h);
    float puddleN = 0.5 + 0.5 * sin(gwp.x * 0.57 + sin(gwp.y * 0.41) * 1.8)
                  * sin(gwp.y * 0.49 + sin(gwp.x * 0.33) * 1.6);
    float puddleTh = mix(0.76, 0.58, gPath);
    float puddle = smoothstep(puddleTh, puddleTh + 0.21, gWetMask * 0.70 + low * 0.50 + puddleN * 0.14);
    // K90: Grabfeld/Gras bleiben matt und dunkel; nasse Glanzstellen/Pfuetzen
    // sitzen auf Weg/Plaza (klares Material, nicht ueberall verstreut).
    puddle *= 1.0 - 0.85 * gMatte;
    float wet = clamp(gWetMask * 0.55 * uGroundWet, 0.0, 1.0) * (1.0 - 0.65 * gMatte);
    col *= mix(1.0, 0.80, wet * 0.6);
    // K111: nasse Wegflaeche grossflaechig abdunkeln (zusammenhaengend).
    float pathWet = gPath * clamp(gWetMask * 0.90 + 0.35 * smoothstep(0.35, 0.75, cloud), 0.0, 1.0);
    col *= mix(1.0, 0.80, pathWet * 0.72);
    col = mix(col, col * vec3(0.17, 0.19, 0.21), puddle * 0.92);`,
          NASS_PC_MAP,
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          "gGroundN = normalize(mix(nW, vec3(0.0, 1.0, 0.0), puddle * 0.92));",
          "gGroundN = normalize(mix(nW, vec3(0.0, 1.0, 0.0), max(puddle * 0.58, gNassK * 0.30)));",
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          "gGroundRough = mix(gGroundRough, 0.45, puddle * 0.94);\n    gGroundPuddle = puddle;",
          "gGroundRough = mix(gGroundRough, clamp(gNassRough, 0.25, 0.50), gNassK * 0.90);\n    gGroundRough = mix(gGroundRough, clamp(gNassRough * 0.72, 0.25, 0.50), puddle * 0.90);\n    gGroundPuddle = max(gGroundPuddle, puddle);",
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          "  reflectedLight.indirectSpecular *= mix(1.0, 0.38, gGroundMatte) * mix(1.0, 0.05, gPath);\n  reflectedLight.directSpecular *= mix(1.0, 0.28, gGroundMatte) * mix(1.0, 0.30, gPath);",
          "  reflectedLight.indirectSpecular *= mix(mix(1.0, 0.38, gGroundMatte) * mix(1.0, 0.05, gPath), 0.35, gNassK) * (1.0 - 0.96 * gPudK);\n  reflectedLight.directSpecular *= mix(mix(1.0, 0.28, gGroundMatte) * mix(1.0, 0.30, gPath), mix(0.30, 0.22, gGroundMatte), gNassK) * (1.0 - 0.96 * gPudK);",
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          "col = mix(col, col * vec3(1.00, 1.08, 1.16), gPath * 0.92);",
          `col = mix(col, col * vec3(1.00, 1.08, 1.16), gPath * 0.92)${pathTintPc};`,
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          "col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, mix(0.70, 0.50, gMatte));",
          "col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, min(1.0, mix(0.70, 0.50, gMatte) + 0.12 * gPath));\n    col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.0 + 0.30 * gNassK * (1.0 - gPudK));",
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          "col = max((col - vec3(0.020)) * 1.32 + vec3(0.020), vec3(0.0));",
          "col = max((col - vec3(0.020)) * mix(1.32, 0.80, puddle) + vec3(0.020), vec3(0.0));",
        );
        // K145: auf dem Weg den Hochpass daempfen, damit der Streifen als
        // zusammenhaengende nasse Kies-/Erdflaeche liest (keine Sprenkelwolke).
        shader.fragmentShader = shader.fragmentShader.replace(
          "col *= clamp(1.0 + 0.64 * lDetail * mix(0.55, 1.0, gMatte), 0.70, 1.40);",
          "col *= clamp(1.0 + 0.64 * lDetail * mix(0.55, 1.0, gMatte) * (1.0 - 0.80 * gPath), 0.70, 1.40);",
        );
        // K507: laengliche Glanzstellen + Pfuetzen-Himmelsfleck linear vor der
        // Ausgabekappe (kein Szene-Spiegel, keine weissen Spitzen).
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          "#include <opaque_fragment>\n" + NASS_PC_SHEEN,
        );
        // K363: warmer Laternenfleck im Ort etwas kraeftiger (K340 dunkler
        // Stein + K335 fester Lichtvorrat senkten warm bei 1:00 auf 1,4 %).
        // Kein neues Licht, nur der vorhandene Boden-Laternenkreis der KARTE.
        shader.fragmentShader = shader.fragmentShader.replace(
          "gl_FragColor.rgb += vec3(0.150, 0.0520, 0.0145) * lfF;",
          "gl_FragColor.rgb += vec3(0.195, 0.0676, 0.0188) * lfF;",
        );
        // K357: 1,5-m-Uferstreifen als nasse dunkle Erde im Boden selbst.
        shader.fragmentShader = shader.fragmentShader.replace(
          "diffuseColor.rgb = col * uGroundGain;",
          `${pondShoreGlsl(this.ort, "gwp", true)}${gelaendeMaterialGlsl(true)}${hangLightGlsl()}  diffuseColor.rgb = col * uGroundGain;`,
        );
      };
      made.mat.customProgramCacheKey = () => "ground-scan-v15-k507-nass3";
      this.terrainMat = made.mat;
      this.groundUniforms = made.uniforms;
      // K357: Huegelmaterial wie Boden (gleiche Textur/Weltkoordinaten/Farbe),
      // aber echte Flaechennormalen, Rauheit 0,95, kein Glanz.
      const mmade = makeGroundMaterial(mask);
      const tu = made.uniforms as unknown as Record<string, unknown>;
      const mu = mmade.uniforms as unknown as Record<string, unknown>;
      for (const k of Object.keys(mu)) if (k in tu) mu[k] = tu[k];
      mmade.mat.envMapIntensity = 0.0;
      mmade.mat.side = THREE.DoubleSide;
      const mprev = mmade.mat.onBeforeCompile;
      mmade.mat.onBeforeCompile = (shader, renderer) => {
        mprev?.call(mmade.mat, shader, renderer);
        // K402: Huegel am Suedhang brauchen wie der Boden dieselben
        // Gelaende-/Hanglicht-Einschuebe (vorher fehlten sie im Huegelmaterial
        // -> 6x dunkler als der Mondhang, dunkle Loecher). Dazu echte
        // Flaechennormalen fuer die leichte Mondkante auf der Oberseite.
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", `#include <common>\n${gelaendeVertexDecl()}${hangVertexDecl()}`)
          .replace("#include <begin_vertex>", `#include <begin_vertex>\n  ${gelaendeVertexAssign()}\n  ${hangVertexAssign()}`);
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying vec4 vGelaende;\nvarying vec4 vHang;\n" + gelaendeNoiseGlsl())
          .replace("diffuseColor.rgb = col * uGroundGain;", `${pondShoreGlsl(this.ort, "gwp", true)}${gelaendeMaterialGlsl(true)}${hangLightGlsl()}  diffuseColor.rgb = col * uGroundGain;`)
          .replace("normal = normalize((viewMatrix * vec4(gGroundN, 0.0)).xyz);", "normal = normalize(vNormal);")
          .replace("float roughnessFactor = gGroundRough;", "float roughnessFactor = 0.95;")
          .replace("reflectedLight.directSpecular *= mix(1.0, 0.28, gGroundMatte);", "reflectedLight.directSpecular *= mix(1.0, 0.28, gGroundMatte) * 0.03;\n  reflectedLight.indirectSpecular *= 0.03;")
          // K507: Huegel bleiben trocken (keine Pfuetzen auf Grabkissen).
          .replace(/    \/\/ Naehe\/Pfuetzen:[\s\S]*?col = mix\(col, col \* vec3\(0\.17, 0\.19, 0\.21\), puddle \* 0\.92\);/, "    float puddle = 0.0;\n    float wet = 0.0;\n    float pathWet = 0.0;");
      };
      mmade.mat.customProgramCacheKey = () => "mound-scan-v2-k402";
      this.moundMat = mmade.mat;
    }
    // Der Ort hat nur die eine warme Laterne (kein K11-Lichtrig wie das
    // WorldField); die Scan-Karte bleibt dieselbe, nur die Belichtung des
    // Bodens wird angehoben, damit die Laterneninsel nicht absaeuft.
    const gainU = (this.terrainMat.userData.groundUniforms as { uGroundGain?: { value: number } } | undefined)?.uGroundGain;
    if (gainU) gainU.value = 1.2;
    k540Mark("terrain-mat-ende");
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      const mesh = new THREE.Mesh(tile.geometry, this.terrainMat);
      mesh.name = i === 0 ? "ort-terrain" : `ort-terrain-${tile.name}`;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    k540Mark("terrain-meshes-ende");
    // K145 (2. Ansatz): Der Weg ist kein eigenes Band ueber dem Terrain mehr,
    // sondern Teil der Ort-Mischmaske des bestehenden Bodens (ortGroundMask.ts):
    // festerer nasser Kies/Erde mit unregelmaessig ueber 0,4-1 m auslaufenden
    // Raendern, im selben Mesh/Material wie der Boden (kein Schweben, keine
    // harte Bandkante, kein eigener Gain; Kollision/Balance unberuehrt).
    return Promise.all([
      maskLaden.ready,
      loadGroundScanTextures(this.terrainMat, this.tablet, "ortField"),
    ]).then(() => undefined);
  }

  private buildWater(): void {
    const mat = typeof document === "undefined" ? new THREE.MeshStandardMaterial({ color: 0x0a1418, roughness: 0.1 }) : makePondWaterMaterial();
    // K340 (2. Stand): matter Mondglanz statt schwarzem Spiegel (Bildurteil Teich).
    const wm = mat as THREE.MeshPhysicalMaterial;
    if (wm.color) wm.color.setHex(0x3f4b55);
    // Ohne Zweig-Spiegelkarte (die dunklen Aeste lasen auf dem Tablet als
    // breite schwarze Diagonalstreifen); matte, gleichmaessige Wasserflaeche.
    wm.map = null;
    wm.roughness = 0.38;
    if (typeof wm.clearcoatRoughness === "number") wm.clearcoatRoughness = 0.35;
    if (typeof wm.clearcoat === "number") wm.clearcoat = 0.35;
    wm.envMapIntensity = 0.35;
    // K376: halb durchsichtig, damit Beine unter der Wasserlinie dunkel
    // durchscheinen (Waten im Teich).
    wm.opacity = 0.62;
    wm.transparent = true;
    wm.depthWrite = false;
    wm.needsUpdate = true;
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
    // K376: Ringe am Bein + zwei Wellenringe beim Gehen (ein Zeichenaufruf).
    if (!this.waten) {
      this.waten = new WatenRinge();
      this.group.add(this.waten.mesh);
    }
    // K507: kleine Ringe in Pfuetzen (eigenes InstancedMesh, max. 12).
    if (!this.pfuetzeRinge) {
      this.pfuetzeRinge = new PfuetzenRinge();
      this.group.add(this.pfuetzeRinge.mesh);
    }
  }

  /** K376: Waten-Ringe je Bild (aus der Sim: Heldin + Gegner). */
  updateWaten(sim: WatenSim, time: number): void {
    this.waten?.update(this.ort, sim, time);
    this.pfuetzeRinge?.update(this.ort, sim, time, this.heightAt);
  }

  private buildFogAndLights(): void {
    const tex = makeSoftSpriteTexture();
    // K340 (2. Stand, Bildurteil Punkt 7): alter ortField-Nebel (weisse
    // Bodenschwaden-Sprites) ist abgeschaltet; die Nebel-Ebenen der Kamera
    // (K160) sind aus, der Szenen-Nebel bleibt.
    for (let zi = 0; zi < 0; zi++) {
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
      // K162: Die warme Andachtslaterne (kind "candle") bekommt denselben
      // weichen Lichthof wie eine Wegelaterne, bleibt aber ohne Tablet-Punktlicht.
      const s = l.kind === "lantern" ? 2.4 : l.kind === "candle" ? 0.7 : 1.1;
      glow.scale.set(s, s, 1);
      glow.renderOrder = 4;
      this.detailsGroup.add(glow);
      this.glowSprites.push({
        sprite: glow,
        phase: hashStr(l.id) % 17,
        base: l.kind === "lantern" ? 0.7 : l.kind === "candle" ? 0.35 : 0.35,
      });
      if (!this.tablet || l.kind === "lantern") {
        // K335: Quelle nur anmelden; das PointLight kommt aus dem Vorrat.
        this.pointLights.push({
          id: `ort-${l.id}`,
          pos: new THREE.Vector3(w.x, l.heightM, w.z),
          color: l.color,
          base: l.intensity,
          distance: l.distanceM,
          phase: hashStr(l.id) % 23,
          hz: l.flickerHz ?? 0,
        });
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
    // K357: lose Steinbrocken (Geroell/Kiesel) immer als dunkle Fassung laden
    // (DEKO bakt dieselben dunklen Modelle aus friedhof.fest.json).
    const ROCK_DARK: Record<string, string> = {
      "geroell-steine": "geroell-steine-dunkel",
      "geroell-platte": "geroell-platte-dunkel",
      "stein-gross": "stein-gross-dunkel",
      "kiesel": "kiesel-dunkel",
    };
    if (ROCK_DARK[name]) return this.candidatesFor(ROCK_DARK[name]);
    // K47/K79: Ringmauer auf dem Tablet als 180-Tris-LOD mit vollen 1024er
    // Karten (bruchsteinmauer-fern hatte 600 Tris x ~200 Stuecke = ~118k Tris
    // im Bild und kostete ~2,5 ms/Bild + 50-ms-Ausreisser).
    if (this.tablet && name === "bruchsteinmauer") {
      return ["/v2/tablet/bruchsteinmauer-tablet.glb"];
    }
    if (this.tablet && name === "mausoleum") {
      return ["/v2/deko/mausoleum.glb"];
    }
    // K308: Gruft auf dem Tablet mit Mittel-LOD (2K-Atlas, Dachplatten/
    // Gesims/Moos/Risse erhalten) statt der groben 512er-Fernstufe.
    if (this.tablet && name === "gruft") {
      return ["/v2/deko/gruft-mittel.glb"];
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
        let merged = geos.length === 1 ? geos[0] : (mergeGeometries(geos, false) ?? geos[0]);
        // K340 (2. Stand): Erdhuegel-Modell (1496 Tris) auf ~160 Tris vereinfachen;
        // 75+ neue Huegel bleiben so im Tablet-Budget (DEKO backt ebenfalls <=160).
        if (name === "moor-torfhuegel") {
          try {
            const welded = mergeVertices(merged);
            const unique = welded.attributes.position.count;
            const trisNow = (welded.index ? welded.index.count : unique) / 3;
            if (trisNow > 160) {
              const targetUnique = Math.max(48, Math.round(unique * 160 / trisNow));
              const simp = await new SimplifyModifier().modify(welded, Math.max(1, unique - targetUnique));
              if (simp && simp.attributes.position && simp.attributes.position.count >= 24) merged = simp;
            }
          } catch { /* Originalgeometrie behalten */ }
        }
        merged.computeBoundingBox();
        const bb = merged.boundingBox!;
        const size = new THREE.Vector3();
        bb.getSize(size);
        const cx = (bb.min.x + bb.max.x) * 0.5;
        const cz = (bb.min.z + bb.max.z) * 0.5;
        merged.translate(-cx, -bb.min.y, -cz);
        // K308: Bruchsteinmauer-UVs auf 512 Texel/m isotrop neu projizieren
        // (PC-Quelle ~731/m mit Steinversatz, Tablet-Atlas 504x673/m).
        if (name === "bruchsteinmauer") {
          const img = (mat as THREE.MeshStandardMaterial).map?.image as { width?: number } | undefined;
          const texPx = img?.width ?? 1024;
          remapBoxUV(merged, texPx, WALL_TEXEL_PER_M, this.tablet ? 0.25 : 0);
        }
        merged.computeBoundingSphere();
        const material = mat as THREE.MeshStandardMaterial;
        if (material.isMeshStandardMaterial) {
          material.side = THREE.DoubleSide;
          material.envMapIntensity = 0.7;
          // K340 (2. Stand): alle Steine gleicher dunkler Grauton (Albedo ~0,20,
          // Saettigung 0, PC/Tablet gleich), Erdhuegel in Bodenfarbe.
          const stoneLook = isStoneModel(name);
          if (stoneLook) applyStoneLook(material, isLooseRockModel(name));
          else if (name === "moor-torfhuegel") applyEarthLook(material);
          // Ringmauer matt (KARTE); der neue Bruchstein-Scan ist bereits dunkel
          // und matt gebacken, deshalb nur noch leichte Abdunklung statt 0.25.
          if (name.includes("mauer") || name.includes("bruchstein")) {
            // K156: gleiche Abdunklung wie PC; die alte 1,9x-Aufhellung plus
            // Emissive machte die Ringmauer auf dem Tablet zur hellen Wand
            // (helles Band im Ferngrund). K340: Steinfarbe kommt aus applyStoneLook.
            if (!stoneLook) material.color.multiplyScalar(0.9);
            material.roughness = Math.max(material.roughness, 0.92);
            material.envMapIntensity = 0.25;
          }
          for (const t of [material.map, material.emissiveMap]) if (t) t.colorSpace = THREE.SRGBColorSpace;
          if (name === "bruchsteinmauer" && material.map) {
            material.map.wrapS = THREE.RepeatWrapping;
            material.map.wrapT = THREE.RepeatWrapping;
            material.map.needsUpdate = true;
          }
          for (const t of [material.normalMap, material.roughnessMap, material.metalnessMap]) if (t) t.colorSpace = THREE.NoColorSpace;
          if (name.includes("leuchtpilz")) {
            // K300: Pilze klein und matt statt tuerkiser Leuchtflecken.
            material.emissive = new THREE.Color(0x1c3a36);
            material.emissiveMap = material.map ?? null;
            material.emissiveIntensity = 0.08;
            material.color.setRGB(0.50, 0.56, 0.52);
            material.roughness = 0.96;
            material.metalness = 0;
          }
          // K234: Metall ohne Umgebungskarte ist schwarz (Eisenkreuz, Kette,
          // Schaufel); Metalness begrenzen. Tablet-Lambert ignoriert sie.
          if (!name.includes("leuchtpilz")) {
            material.metalness = Math.min(material.metalness ?? 1, 0.2);
          }
          // K234: Stein bleibt bei angehobenem Umgebungslicht 1-2x so hell
          // wie der Boden direkt daneben (kein Leuchten, PC+Tablet gleich).
          if (name.startsWith("grab-") && !name.startsWith("grab-aufgebrochen") && !stoneLook) {
            material.color.multiplyScalar(0.75);
          }
          // K234: dunkle Kleinteile (Ring/Kette, Schaufel/Eimer, Laternenrest,
          // Vase, Eisenkreuz) heben ihre Albedo leicht an, damit auch die
          // abgewandte Seite Form und Material zeigt (kein Emissive).
          if (name === "kette" || name === "schaufel" || name === "laterne-rest" || name === "vase" || (name === "eisenkreuz" && !stoneLook)) {
            material.color.multiplyScalar(1.35);
          }
          if (name.includes("bruchsteinmauer")) {
            // Ringmauer: mattes Bruchstein-Material (kein Metallglanz, flacheres Relief).
            material.envMapIntensity = 0.35;
            material.roughness = Math.max(material.roughness ?? 1, 0.85);
            if (material.normalScale) material.normalScale.setScalar(Math.min(material.normalScale.x, 0.7));
            // K353: Steine bekommen ihre Normalenkarte zurueck (Falten/Relief),
            // abschaltbar per ?knorm=0 (Kostenmessung).
            if (this.tablet && !knackigNormals(KNORM_STEINE)) material.normalMap = null;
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

  /** Fester Friedhof: eine Datei + Atlas laden, direkt als Puffer anlegen. */
  private async loadFest(): Promise<PropsStatusLike> {
    try {
      const fest = await loadOrtFest({ tablet: this.tablet });
      this.fest = fest;
      // Kachelgruppen direkt unter propsGroup: cullOrtFieldFar und der
      // Ferne-Sichtgrenze sehen sie (ort-tile-<x>-<z>).
      for (const g of [...fest.group.children]) { g.userData.fest = fest; this.propsGroup.add(g); }
      this.status.loaded.push(`fest(${fest.stats.parts} Teile, ${fest.stats.tiles} Kacheln)`);
      this.status.glbInstances = fest.stats.parts;
      // K515: warmer, schwacher Kerzenschein der zwei Kapellenfenster
      // (Dach steckt im gebackenen Modell; kein Aufsatz mehr).
      const kp = this.ort.props.find((p) => p.id === "kapelle");
      if (kp) {
        const kw = localToWorld(this.ort, kp.x, kp.z);
        let ksum = 0;
        for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) {
          const q = localToWorld(this.ort, kp.x + u * 3, kp.z + v * 3);
          ksum += this.heightAt(q.x, q.z);
        }
        const ky = ksum / 9 - 0.05;
        const licht = buildKapellenRoofGroup(this.tablet);
        licht.position.set(kw.x, ky, kw.z);
        licht.rotation.y = kp.rot + Math.PI;
        licht.scale.setScalar((kp.heightM ?? 7.5) / 7.65);
        this.propsGroup.add(licht);
      }
      const terrain = this.group.getObjectByName("ort-terrain") as THREE.Mesh | undefined;
      if (terrain) terrain.renderOrder = 2; // Figuren -> Friedhof -> Boden
      return this.status;
    } catch (e) {
      console.warn("[ort] fester Friedhof nicht ladbar, alter Weg:", e);
      return this.loadAndRebuild();
    }
  }

  /** Abblenden vor Mira fuer den gebackenen Friedhof (Wert je Teil). */
  updateFestFade(camera: THREE.Camera, heroX: number, heroY: number, heroZ: number, dt: number): void {
    this.fest?.updateFade(camera, heroX, heroY, heroZ, dt);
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
      names.add("geroell-platte");
    }
    const assets = new Map<string, OrtAsset>();
    const list = filtereStartModelle([...names], this);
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
    for (const ch of [...this.propsGroup.children]) {
      if (ch.name.startsWith("ort-mound-")) this.propsGroup.remove(ch);
    }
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
    while (this.mushroomGlowGroup.children.length > 0) {
      this.mushroomGlowGroup.remove(this.mushroomGlowGroup.children[0]);
    }
    const mushroomSpots: { x: number; y: number; z: number; gross: boolean; heightM: number }[] = [];
    const moundPlacements: { model: string; matrix: THREE.Matrix4; heightM: number; mulde: boolean }[] = [];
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
    /** Mittlere Gelaendehoehe unter einer gedrehten Grundflaeche (3x3). */
    const avgGround = (lx: number, lz: number, wM: number, dM: number, rot = 0): number => {
      const hw = Math.min(6, Math.max(0.2, wM)) * 0.5;
      const hd = Math.min(6, Math.max(0.2, dM)) * 0.5;
      const cr = Math.cos(rot), sr = Math.sin(rot);
      let sum = 0, n = 0;
      for (const u of [-1, 0, 1]) {
        for (const v of [-1, 0, 1]) {
          const ox = u * hw * cr - v * hd * sr;
          const oz = u * hw * sr + v * hd * cr;
          const q = localToWorld(this.ort, lx + ox, lz + oz);
          sum += this.heightAt(q.x, q.z);
          n++;
        }
      }
      return sum / n;
    };
    const FOOT_SINK = 0.05;
    const addModel = (p: { name: string; kind?: string; placeholder?: string; stretch?: boolean }, lx: number, lz: number, rot: number, heightM: number, widthM: number | undefined, depthM: number | undefined, castShadow = true, tiltX = 0, tiltZ = 0, sink = 0): void => {
      const tile = this.tileGroup(lx, lz);
      const w = localToWorld(this.ort, lx, lz);
      const asset = assets.get(p.name);
      // K368: Grabhuegel und Bodenkissen legen sich an die Gelaendeneigung;
      // Grabsteine/Mauern bleiben senkrecht (nur ihre Fuesse folgen der Hoehe).
      const slope = p.name === "moor-torfhuegel" || p.name.startsWith("grabhuegel") || p.placeholder === "mound"
        ? this.tiltAt(w.x, w.z, 1)
        : { tiltX: 0, tiltZ: 0 };
      const tx = tiltX + slope.tiltX, tz = tiltZ + slope.tiltZ;
      if (asset) {
        const sy = heightM > 0 ? heightM / Math.max(1e-4, asset.size.y) : 1;
        // K340: flache Erdhuegel (0,8 x 1,9 m) aus vorhandenem Torfhuegel-Modell
        // exakt in Breite/Tiefe/Hoehe setzen; alle anderen Modelle bleiben
        // proportional (nur Hoehe skaliert).
        const sx = p.stretch && widthM ? widthM / Math.max(1e-4, asset.size.x) : sy;
        const sz = p.stretch && depthM ? depthM / Math.max(1e-4, asset.size.z) : sy;
        let fpW = asset.size.x * sx, fpD = asset.size.z * sz;
        if (p.kind === "tree") { fpW = 0.9; fpD = 0.9; }
        else if (p.kind === "lantern") { fpW = 0.45; fpD = 0.45; }
        else if (p.kind !== "structure") { fpW = Math.min(fpW, 2.6); fpD = Math.min(fpD, 2.6); }
        // K376: auf steilen Boeschungen sitzt der Fuss am Mittelpunkt (sonst
        // traegt die mittlere Grundflaeche ueber der Kante und das Teil schwebt).
        const y = (p.kind === "structure" ? avgGround(lx, lz, fpW, fpD, rot) : this.heightAt(w.x, w.z)) - FOOT_SINK;
        if (p.name.startsWith("grabhuegel")) {
          // K357: Grab-Huegel/Mulden laufen mit demselben Bodenmaterial wie
          // der Boden daneben (Weltkoordinaten -> identische Textur/Farbe);
          // Mulden sitzen tiefer (Rand knapp ueber Boden, Loch im Terrain).
          const mulde = p.name.startsWith("grabhuegel-mulde");
          // y=0: die Hoehe wird beim Zusammenbau je Eckpunkt an heightAt
          // angeschmiegt (kein Schweben/Graben an Haengen, Mulde folgt Boden).
          const m4 = new THREE.Matrix4().compose(
            new THREE.Vector3(w.x, 0, w.z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot + Math.PI, 0)),
            new THREE.Vector3(sx, sy, sz),
          );
          moundPlacements.push({ model: p.name, matrix: m4, heightM, mulde });
          this.status.glbInstances++;
          (this.status.instances[p.name] ??= []).push({ x: w.x, z: w.z });
          if (this.status.samples.length < 120) this.status.samples.push({ name: p.name, x: w.x, z: w.z });
        } else {
          addInst(tile, p.name, "", w.x, w.z, y - sink, rot + Math.PI, sx, sy, sz, castShadow, tx, tz);
          this.status.glbInstances++;
          (this.status.instances[p.name] ??= []).push({ x: w.x, z: w.z });
          if (this.status.samples.length < 120) this.status.samples.push({ name: p.name, x: w.x, z: w.z });
        }
      } else {
        const shape = p.placeholder ?? "box";
        const sx = widthM && widthM > 0 ? widthM : (shape === "cylinder" ? 0.9 : 1.0);
        const sz = depthM && depthM > 0 ? depthM : (shape === "cylinder" ? 0.9 : 1.0);
        let fpW = sx, fpD = sz;
        if (p.kind === "tree") { fpW = 0.9; fpD = 0.9; }
        else if (p.kind === "lantern") { fpW = 0.45; fpD = 0.45; }
        else if (p.kind !== "structure") { fpW = Math.min(fpW, 2.6); fpD = Math.min(fpD, 2.6); }
        const y = (p.kind === "structure" ? avgGround(lx, lz, fpW, fpD, rot) : this.heightAt(w.x, w.z)) - FOOT_SINK;
        addInst(tile, `__ph:${shape}`, shape, w.x, w.z, y, rot + Math.PI, sx, heightM, sz, castShadow, tx, tz);
        this.status.fallbackInstances++;
        if (!this.status.fallback.includes(p.name)) this.status.fallback.push(p.name);
      }
    };

    // --- Requisiten aus der Ortdatei (inkl. Grabsteine) --------------------
    for (const p of this.ort.props) {
      if (p.kind === "gate") continue; // Tor baut buildGate() animiert auf
      if (p.kind === "open-grave") continue; // K71: eigene Loch-Meshes
      // K340: alle Werte stehen fest in friedhof.fest.json (keine Streuung
      // und keine Seed-Variation mehr fuer Grabsteine/Kreuze).
      const rot = p.rot;
      const tiltX = p.tiltX ?? 0, tiltZ = p.tiltZ ?? 0;
      const h = p.heightM;
      const sink = 0;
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
          const y = this.heightAt(w.x, w.z) - FOOT_SINK;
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
          const y = this.heightAt(w.x, w.z) - FOOT_SINK;
          const rot = (horizontal ? 0 : Math.PI / 2) + Math.PI + (p.yawFlip ? Math.PI : 0) + p.yawJitter;
          addInst(tile, wall.model, "", w.x, w.z, y + p.y, rot, p.scaleX, p.scaleY, p.depthF, wallShadow, p.tiltX, p.tiltZ);
          this.status.glbInstances++;
        }
        if (capAsset) {
          // K308: flache, verwitterte Deckstein-Platten (geroell-platte,
          // moosig) statt runder stein-mittel-Kugeln; Masse aus dem Layout.
          const slab = assets.get("geroell-platte");
          for (const c of layout.capstones) {
            const lx = horizontal ? c.center : fixed + c.crossJitter;
            const lz = horizontal ? fixed + c.crossJitter : c.center;
            const tile = this.tileGroup(lx, lz);
            const w = localToWorld(this.ort, lx, lz);
            const y = this.heightAt(w.x, w.z) - FOOT_SINK;
            const rot = (horizontal ? 0 : Math.PI / 2) + c.yaw;
            if (slab) {
              const sx = c.w / Math.max(1e-4, slab.size.x);
              const sy = c.h / Math.max(1e-4, slab.size.y);
              const sz = c.d / Math.max(1e-4, slab.size.z);
              const hs = hash01(Math.round(c.center * 100), c.top * 100 | 0, 911);
              const tone = 0.82 + hs * 0.16;
              const tint: [number, number, number] = hs < 0.34
                ? [tone * 0.74, tone * 0.92, tone * 0.62]
                : [tone, tone * 1.03, tone * 0.95];
              addInst(tile, "geroell-platte", "", w.x, w.z, y + c.y, rot, sx, sy, sz, wallShadow, c.tiltX, c.tiltZ, tint);
              this.status.glbInstances++;
            } else {
              addInst(tile, "stein-mittel", "", w.x, w.z, y + c.y, rot, c.scale, c.scale, c.scale, wallShadow, c.tiltX, c.tiltZ);
              this.status.glbInstances++;
            }
          }
        }
        // K159: Torpfeiler an den Torwangen (gleiches Bruchstein-Modell).
        for (const p of layout.piers) {
          const lx = horizontal ? p.center : fixed + p.crossJitter;
          const lz = horizontal ? fixed + p.crossJitter : p.center;
          const tile = this.tileGroup(lx, lz);
          const w = localToWorld(this.ort, lx, lz);
          const y = this.heightAt(w.x, w.z) - FOOT_SINK;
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
          const s = r.heightM / Math.max(1e-4, ra.size.y);
          const y = this.heightAt(w.x, w.z) - FOOT_SINK;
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
          const y = this.heightAt(w.x, w.z) - FOOT_SINK;
          addInst(tile, "__ph:box", "box", w.x, w.z, y, rot + Math.PI, piece, wall.heightM, wall.thicknessM, wallShadow);
          this.status.fallbackInstances++;
        }
      }
    }

    // --- K308: Steinplattendach/Gesims/Risse/Moos auf der Gruft ------------
    const gruftProp = this.ort.props.find((p) => p.id === "gruft");
    const gruftAsset = assets.get("gruft");
    const wallAsset = assets.get("bruchsteinmauer");
    if (gruftProp && gruftAsset) {
      const lx = gruftProp.x, lz = gruftProp.z;
      const tile = this.tileGroup(lx, lz);
      const w = localToWorld(this.ort, lx, lz);
      const y = avgGround(lx, lz, gruftProp.widthM ?? 5, gruftProp.depthM ?? 6, gruftProp.rot) - FOOT_SINK;
      const s = gruftProp.heightM / Math.max(1e-4, gruftAsset.size.y);
      const wallMat = wallAsset?.mat as THREE.MeshStandardMaterial | undefined;
      // K394 (Nachtrag CLAUDE D): Der Erdklumpen ueber dem Dach las sich im
      // Spiel als oranger-brauner Klumpen; Mound entfernt, K308-Steinplattendach
      // bleibt (Eingangsseite und Dach Stein, kein Klumpen im Spiel).
      const dach = buildCryptRoofGroup(wallMat?.map ?? null, this.tablet);
      dach.position.set(w.x, y, w.z);
      dach.rotation.y = gruftProp.rot + Math.PI;
      dach.scale.setScalar(s);
      tile.add(dach);
      this.status.glbInstances += dach.children.length;
    }
    // K340 (2. Stand): geschlossenes Schieferdach auf der Kapelle (GLB hat ~17 % Loecher).
    const kapelleProp = this.ort.props.find((p) => p.id === "kapelle");
    const kapelleAsset = assets.get("kapelle");
    if (kapelleProp && kapelleAsset) {
      const tile = this.tileGroup(kapelleProp.x, kapelleProp.z);
      const w = localToWorld(this.ort, kapelleProp.x, kapelleProp.z);
      const y = avgGround(kapelleProp.x, kapelleProp.z, kapelleProp.widthM ?? 6, kapelleProp.depthM ?? 8, kapelleProp.rot) - FOOT_SINK;
      const s = kapelleProp.heightM / Math.max(1e-4, kapelleAsset.size.y);
      const dach = buildKapellenRoofGroup(this.tablet);
      dach.position.set(w.x, y, w.z);
      dach.rotation.y = kapelleProp.rot + Math.PI;
      dach.scale.setScalar(s);
      tile.add(dach);
      this.status.glbInstances += dach.children.length;
    }

    // K340: Keine Streuregeln mehr im Friedhof; alle Kleinteile (Gras, Moos,
    // Farn, Kiesel, Pilze) stehen als feste Props in friedhof.fest.json.
    // K300/K335: Leuchtpilze sind reine Bodenflecken; die leuchtende Scheibe
    // (pilzGlows in lights.ts) traegt die Wirkung, kein eigenes PointLight.

    // --- Buckets -> InstancedMeshes ----------------------------------------
    const phGeos = new Map<string, THREE.BufferGeometry>();
    const phMats = new Map<string, THREE.Material>();
    const matFor = (shape: string, model: string): THREE.Material => {
      let m = phMats.get(shape);
      if (m) return m;
      const isMetal = shape === "gate";
      const isEarth = shape === "mound";
      const color = isMetal ? 0x34383c : isEarth ? 0x6a5844 : 0x333333;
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
      // K406-neu: Grabsteine und Kreuze werfen in die Laternen-Schattenkarte
      // (Layer 2). Layer 0 bleibt aus, damit der Mond unveraendert bleibt.
      if (/^(grab-[1-5]|grabstein-hoch|eisenkreuz|kreuz-klein|grabglocke|kindergrab)$/.test(b.model)) {
        mesh.castShadow = true;
        mesh.layers.set(2);
      }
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
    // K357: Grab-Huegel als ein Netz je Form in Weltkoordinaten mit dem
    // Bodenmaterial (dieselbe Bodentextur, dieselben Weltkoordinaten, matt).
    if (moundPlacements.length > 0) {
      const byModel = new Map<string, { matrix: THREE.Matrix4; heightM: number; mulde: boolean }[]>();
      for (const mp of moundPlacements) {
        let arr = byModel.get(mp.model);
        if (!arr) { arr = []; byModel.set(mp.model, arr); }
        arr.push({ matrix: mp.matrix, heightM: mp.heightM, mulde: mp.mulde });
      }
      for (const [model, items] of byModel) {
        const asset = assets.get(model);
        if (!asset) continue;
        const geos: THREE.BufferGeometry[] = [];
        for (const it of items) {
          const g = asset.geo.clone();
          g.applyMatrix4(it.matrix);
          const pa = g.attributes.position as THREE.BufferAttribute;
          const off = it.mulde ? it.heightM - 0.005 : 0.05;
          for (let i = 0; i < pa.count; i++) {
            const wx = pa.getX(i), wz = pa.getZ(i);
            pa.setY(i, this.heightAt(wx, wz) + pa.getY(i) - off);
          }
          pa.needsUpdate = true;
          // K402: Huegel nehmen dieselben Gelaende-/Hanglicht-Attribute wie der
          // Boden direkt daneben an (vorher 0 -> am Suedhang 6x dunkler als der
          // Mondhang, sah aus wie dunkle Loecher). Oberseite bekommt durch neu
          // berechnete Normalen eine leichte Mondkante.
          const gel = new Float32Array(pa.count * 4);
          const hang = new Float32Array(pa.count * 4);
          for (let i = 0; i < pa.count; i++) {
            const wx = pa.getX(i), wz = pa.getZ(i);
            const l = worldToLocal(this.ort, wx, wz);
            const a = gelaendeAttributeAt(this.ort, (x, z) => this.heightAt(x, z), l.x, l.z);
            for (let k = 0; k < 4; k++) { gel[i * 4 + k] = a.gel[k]; hang[i * 4 + k] = a.hang[k]; }
          }
          g.setAttribute("aGelaende", new THREE.BufferAttribute(gel, 4));
          g.setAttribute("aHang", new THREE.BufferAttribute(hang, 4));
          g.computeVertexNormals();
          g.computeBoundingBox();
          g.computeBoundingSphere();
          geos.push(g);
        }
        const merged = mergeGeometries(geos, false) ?? geos[0];
        for (const g of geos) if (g !== merged) g.dispose();
        const mesh = new THREE.Mesh(merged, this.moundMat);
        mesh.name = `ort-mound-${model}`;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.userData.mound = true;
        this.propsGroup.add(mesh);
      }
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
    const y = this.heightAt(w.x, w.z) - 0.05;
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
    // K515: der rechte Fluegel haengt schief (abgesackt, freies Ende tiefer).
    right.rotation.z = 0.12;
    right.position.y = -0.07;
    root.add(left, right);
    this.gateLeft = left;
    this.gateRight = right;
    this.gateRoot = root;
    this.propsGroup.add(root);
  }

  /** Je Frame: Nebel, Laternen, Tor, Morgendaemmerung. */
  update(camPos: THREE.Vector3, lanternPos: THREE.Vector3, time: number, focusX?: number, focusZ?: number): void {
    this.fest?.updateLod(focusX ?? camPos.x, focusZ ?? camPos.z);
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
    const vorrat = findeVorrat(this.group);
    for (const p of this.pointLights) {
      const fl = p.hz > 0 ? 1 + Math.sin(time * p.hz + p.phase) * 0.08 : 1;
      vorrat?.melde({
        id: p.id,
        pos: p.pos,
        farbe: p.color,
        staerke: p.base * fl,
        reichweite: p.distance,
        vorrang: 1.0,
      });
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
