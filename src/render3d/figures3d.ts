/**
 * Figuren v3 – sauber beleuchtete 3D-Figuren (Stilwechsel, kein Pixel-Look).
 *
 * - Figure3DLayer: alle 30 Gegner als instanzierte 3D-Modelle mit
 *   Vertex-Animation-Textur (VAT), Farb-/Normalen-/Emissive-Karte und
 *   MeshStandardMaterial (PBR, reagiert auf Laterne + Mond). 1 Draw Call je
 *   Klasse, 800-1500 Dreiecke je Modell.
 * - SkeletonSpriteLayer: Vergleichsvariante (8 Richtungen x 8 Frames, 256 px
 *   Atlas + Normalenkarte) fuer den Technikentscheid am Skelett.
 * - FigureHero3DLayer: Mira / Kael als animierte GLB-Modelle (walk, attack,
 *   hit, death).
 * - FigureBoss3DLayer: 6 Bosse als animierte GLB-Modelle mit Angriff samt
 *   Ankuendigung (Bodenring + Windup), Treffer und Tod.
 */
import * as THREE from "three";
import { ShaderChunk } from "three";
import { findeVorrat, type LichtVorrat } from "./licht/vorrat";
import { k489Alt } from "./shaderAlt";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { knackigNormals, KNORM_GEGNER, KNORM_MIRA } from "./knackig";
import type { SimView } from "./mockSim";
import {
  BOSS_SPAWN_ANCHOR_FRONT_M,
  BOSS_SPAWN_ANCHOR_SIDE_M,
  BOSS_SPAWN_GLIDE_END_M,
  BOSS_SPAWN_GLIDE_START_M,
  bossSpawnAnchor,
  bossSpawnRise,
  bossSpawnSide,
  type BossMirrorView,
} from "./bosses";
import { heightNearest } from "./worldfield";
import { sanftFolgen, neigungAusNormal } from "./orte/hoehe";
import { ORT_WASSER_Y } from "./orte/waten";

/** K368: Gelaendeneigung an (x,z) aus heightNearest (Weltkoordinaten). */
function terrainTiltAt(x: number, z: number, anteil = 1): { tiltX: number; tiltZ: number } {
  const d = 0.5;
  const hx = (heightNearest(x + d, z) - heightNearest(x - d, z)) / (2 * d);
  const hz = (heightNearest(x, z + d) - heightNearest(x, z - d)) / (2 * d);
  const len = Math.hypot(hx, 1, hz) || 1;
  return neigungAusNormal({ x: -hx / len, y: 1 / len, z: -hz / len }, anteil);
}
import { recordWispSkullSlot, recordWispSkullDying } from "./effekte/wispSkull";
import { TodImpactLayer, todDissolve, todImpactTime, todMinHeight } from "./dekoTod";
import {
  flugClipT, flugFallDauer, flugLage, flugParams, flugTodAufprall, flugTodDissolve,
  flugTodKoerperHoehe, istFlugArt,
} from "./flugBewegung";
import { ANGRIFF_ART, ANGRIFF_KEIN, angriffDauer, angriffProfil } from "./angriffTakt";
import { k531HeavySlowActive, k531SlowFactor } from "./k531Regeln";
import { artMotionFor, deathCodeFor, deathVariantFor } from "./bewegungK535";
import { SIM_TICK_STEP } from "../sim/clock";
import {
  BOSS_RECOVER_S,
  BOSS_STRIKE_S,
  BOSS_TOD_S,
  BossBodenZeichen,
  bossAngriffPhase,
  bossFarbe,
  bossHatAuftritt,
  bossIntroPose,
  bossTodStufe,
  makeBossAshTexture,
  makeBossGlowTexture,
} from "./bossAuftritt";
import { setzeBossKameraWackel } from "./bossKamera";
import {
  clearBossNebelSlots,
  NEBEL_REGLER,
  setBodenNebelLicht,
  setBodenNebelLichtFarbe,
  setBossNebelRing,
  setBossNebelSlot,
} from "./nebel/bodenNebel";
import { ENEMY_LIST } from "../data";
import {
  ENEMY_MIN_SEP_FACTOR,
  WATCHDOG_HOLD_S,
  WATCHDOG_SEP_FACTOR,
  enemyHeroSumRadiiM,
} from "./enemyAbstand";
import { zaehleGegner, zaehleHeldin } from "./beweis";
import {
  HeroCastGestureState,
  type CastGestureKind,
  type GesturePose,
  type WeaponCastPreview,
} from "./heroCastGesture";
import {
  CHAIN_MAX_RAD,
  aimArmQuaternion,
  castChainYaw,
  castRootTurn,
  shortestAngle,
} from "./heroCastAim";
import { loadAstcKtx2, astcUploadSupported, ktx2TexturAusBytes } from "./ktx2";
import { applyPcFigureMaps, pcFigureModelFile } from "./pcKtx2";
import { qbinImWorker } from "../laden/arbeit";
import { ladePak } from "../laden/pak";
import { hochladen, hochladenNetz, hochladenObjekt, hochladenTextur, texturBytes, waermeShaderObjekte } from "../laden/hochladen";
import { ladePlan, startIds } from "../laden/plan";
import {
  ENEMY_TURN_RATE,
  HERO_TURN_RATE,
  enemyTurnRate,
  enemyBodyBuild,
  actionWalkWeight,
  decayImpulse,
  integratePhase,
  runBlendForSpeed,
  smoothstep as smooth01,
  springStep,
  stableSeed,
  turnToward,
  type FigureAnimMeta,
  type SpringState,
} from "./animMath";

const BASE = "/v2/figures3d";

/** K299: gemeinsame Mondrichtung (Welt) = CLEAN_MOON_DIR aus lights.ts. */
const FIGURE_MOON_DIR = new THREE.Vector3(0.4268, 0.065, 0.902).normalize();
/** K299: Groessenbudget der vier Kleintiere (LESBARKEIT.md: >= 30 px im
 *  50-Grad-Bild). Nur Render-Skalierung; Rig/Clips/Form bleiben unveraendert. */
export const FIGURE_RENDER_SCALE: Readonly<Record<string, number>> = {
  wolf: 1.15,
  bog_rat: 1.4,
  spider: 1.2,
  // K535b: Tausendfuessler 1,4 m lang (vorher 0,8 m; Modell/Rig unveraendert).
  centipede: 2.73,
};
export function figureRenderScale(id: string): number {
  return FIGURE_RENDER_SCALE[id] ?? 1;
}
/** K436: artspezifisches Merkmal (helle Chitin-/Felltoene aus dem Konzept)
 *  statt weiterer Groesse: Tausendfuessler und Ratte bleiben im Massstab,
 *  werden aber ueber ihre eigene Albedo-Helligkeit vom dunklen Boden getrennt. */
export const FIGURE_ALBEDO_TINT: Readonly<Record<string, readonly [number, number, number]>> = {
  // K470: keine weissen/rosa aufgehellten Kleintiere mehr. Wolf dunkelgrau,
  // Ratte schmutzig braun (Albedo-Helligkeit <= 0,35); Merkmal ist die Form.
  wolf: [1.35, 1.38, 1.45],
  bog_rat: [0.94, 0.80, 0.66],
  spider: [1.15, 1.15, 1.2],
  // K535b: dunkles Chitin statt hellem Keil (Kontrast ueber Kante/Beine).
  centipede: [0.58, 0.50, 0.42],
};
/** K436: staerkere kalte Trennkante nur fuer die vier Kleintiere. */
export function figureRimGain(id: string): number {
  if (MOON_RIM_OFF_IDS.has(id)) return 0;
  return id in FIGURE_RENDER_SCALE ? 2.0 : 1;
}
export function figureRimCap(id: string): number {
  return id in FIGURE_RENDER_SCALE ? 0.28 : 0.18;
}
export function figureAlbedoTint(id: string): readonly [number, number, number] {
  return FIGURE_ALBEDO_TINT[id] ?? [1, 1, 1];
}
/** K299: helle Arten bekommen keine Mondkante (VORBILDER: Skelette kein Randlicht;
 *  Banshee/Augenhorror sind ebenfalls zu hell und wuerden ausbrennen). */
export const MOON_RIM_OFF_IDS: ReadonlySet<string> = new Set(["skeleton", "banshee", "horror"]);

/**
 * Figuren-Lichtabgleich (v3 A): Punktlichter (Szene-Laterne 64 cd sitzt im
 * Spieler, eigene Warm-Lampen ~0,5 m vor der Brust) brennen mit 1/d^2 aus und
 * lassen die Schattenseite schwarz. Fuer Figurenmaterialien gilt deshalb eine
 * Mindestdistanz (groessere, weichere Lichtquelle) plus gemeinsamer Gain;
 * gerichtetes Mondlicht und IBL bleiben unberuehrt.
 */
const FIGURE_LIGHT_MIN_DIST = 1.6;
const FIGURE_POINT_GAIN = 0.34;
const FIGURE_LIGHTS_PARS = ShaderChunk.lights_pars_begin.replace(
  "float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );",
  `float figLightDist = max( lightDistance, ${FIGURE_LIGHT_MIN_DIST.toFixed(2)} );
	float distanceFalloff = ${FIGURE_POINT_GAIN.toFixed(2)} / max( pow( figLightDist, decayExponent ), 0.01 );`,
);
/** Kuehles, weiches Figuren-Fuelllicht (Kamera-/Mondseite), damit die
 *  Schattenseite nicht auf 0 faellt; richtet sich nach der Normale (Form bleibt). */
const FIGURE_FILL = `#include <lights_fragment_end>
	{
		float figFill = 0.5 + 0.5 * dot(normalize(normal), normalize(vec3(-0.25, 0.45, 0.85)));
		reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.34, 0.35, 0.39) * (0.30 + 0.70 * clamp(figFill, 0.0, 1.0));
	}`;
function patchFigurePointLights(mat: THREE.MeshStandardMaterial, key: string): void {
  const prev = mat.onBeforeCompile;
  // K109: Tablet hat kein PMREM-IBL (K79); Held/Boss-GLB bekommen denselben
  // kuehlen Fuellausgleich wie die VAT-Gegner (K121), sonst bleibt Mira ~8
  // Luma dunkler und deutlich brauner als am PC.
  const fill = mat.userData.lfTabletSrgb
    ? `${FIGURE_FILL}\n{ reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.17, 0.21, 0.27) * 0.60; }`
    : FIGURE_FILL;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <lights_pars_begin>", FIGURE_LIGHTS_PARS)
      .replace("#include <lights_fragment_end>", fill);
  };
  const cacheKey = mat.userData.lfTabletSrgb ? `${key}-srgb` : key;
  mat.customProgramCacheKey = () => cacheKey;
}

// K353/K470: Karten mit neutralem Mip-Bias (0.0) statt -0.5-Schaerfung; die
// Normalkarte bekommt +0.5 groeberen Mip gegen Flimmern/Glanz-Aliasing.
const SRGB_MAP_FRAGMENT = `#ifdef USE_MAP
	vec4 sampledDiffuseColor = sRGBTransferEOTF( texture2D( map, vMapUv, 0.0 ) );
	diffuseColor *= sampledDiffuseColor;
#endif`;
const SRGB_EMISSIVE_FRAGMENT = `#ifdef USE_EMISSIVEMAP
	vec4 emissiveColor = sRGBTransferEOTF( texture2D( emissiveMap, vEmissiveMapUv ) );
	totalEmissiveRadiance *= emissiveColor.rgb;
#endif`;
const SRGB_NORMAL_FRAGMENT = `#ifdef USE_NORMALMAP_OBJECTSPACE
	normal = texture2D( normalMap, vNormalMapUv, 0.5 ).xyz * 2.0 - 1.0;
	#ifdef FLIP_SIDED
		normal = - normal;
	#endif
	#ifdef DOUBLE_SIDED
		normal = normal * faceDirection;
	#endif
	normal = normalize( normalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
	vec3 mapN = texture2D( normalMap, vNormalMapUv, 0.5 ).xyz * 2.0 - 1.0;
	#if defined( USE_PACKED_NORMALMAP )
		mapN = vec3( mapN.xy, sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) ) );
	#endif
	mapN.xy *= normalScale;
	normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
	normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif`;
/** K470: Rauheit der VAT-Figuren nicht unter 0,80 (kein Glanz-Flimmern am PC). */
const ROUGHNESS_CLAMP_FRAGMENT = `float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
	vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
	roughnessFactor *= texelRoughness.g;
#endif
roughnessFactor = clamp( roughnessFactor, 0.80, 1.0 );`;

/** K121: Tablet-KTX2 traegt sRGB-kodierte Werte (NoColorSpace/lineares ASTC);
 *  hier einmal im Shader sRGB->linear dekodieren (wie PC-Hardware-sRGB). */
function patchTabletSrgbMaps(mat: THREE.MeshStandardMaterial): void {
  if (mat.userData.lfTabletSrgbPatched) return;
  mat.userData.lfTabletSrgbPatched = true;
  mat.userData.lfTabletSrgb = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <map_fragment>", SRGB_MAP_FRAGMENT)
      .replace("#include <emissivemap_fragment>", SRGB_EMISSIVE_FRAGMENT)
      .replace("#include <normal_fragment_maps>", SRGB_NORMAL_FRAGMENT);
  };
}

/** K299: weicher Kontaktschatten (dunkle Figuren brauchen Bodenhaftung). */
function makeFigureShadowTexture(): THREE.Texture {
  const s = 64;
  const data = new Uint8Array(s * s * 4);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (x + 0.5) / s - 0.5, dy = (y + 0.5) / s - 0.5;
      const r = Math.sqrt(dx * dx + dy * dy) * 2;
      const t = Math.min(1, r);
      const sm = t * t * (3 - 2 * t);
      const a = r >= 1 ? 0 : 0.78 * (1 - sm) + 0.10 * (1 - t) * (1 - t);
      const i = (y * s + x) * 4;
      data[i] = 0; data[i + 1] = 0; data[i + 2] = 0; data[i + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, s, s, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeWarmGlowTexture(): THREE.Texture {
  const s = 64;
  const data = new Uint8Array(s * s * 4);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (x + 0.5) / s - 0.5, dy = (y + 0.5) / s - 0.5;
      const r = Math.sqrt(dx * dx + dy * dy) * 2;
      const a = r >= 1 ? 0 : Math.pow(1 - r, 2.2);
      const i = (y * s + x) * 4;
      data[i] = 255;
      data[i + 1] = Math.round(200 + 40 * (1 - r));
      data[i + 2] = Math.round(120 + 70 * (1 - r));
      data[i + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, s, s, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface FigureMeta {
  id: string;
  heightM: number;
  hover: number;
  style: string;
  boss: boolean;
  hero: boolean;
  lantern: [number, number, number] | null;
  tris: number;
  verts: number;
  frames: number;
  clips: Record<string, [number, number]>;
  glb: boolean;
  maps?: number;
  midMaps?: number;
  farMaps?: number;
  emissive?: boolean;
  bones?: number;
  roughness?: boolean;
  near?: { bin: string; json: string; tris: number; verts: number };
  mid?: { bin: string; json: string; tris: number; verts: number; frames?: number; clips?: Record<string, [number, number]> };
  far?: { bin: string; json: string; tris: number; verts: number };
  variants?: { nearBin: string; farBin: string; tris: number; farTris: number }[];
  anim?: FigureAnimMeta;
}

interface VatTextures {
  albedo: THREE.Texture;
  normal: THREE.Texture | null;
  emissive: THREE.Texture | null;
  roughness: THREE.Texture | null;
}

// Tablet-Kartenauswahl (public/v2/figures3d/tablet-maps.json): flache Normalen,
// fast konstante Rauheit (~0.78) und schwarze Emissive werden nicht geladen.
let tabletMapsPromise: Promise<Record<string, { normal?: boolean; emissive?: boolean; roughness?: boolean }>> | null = null;
function loadTabletMaps(): Promise<Record<string, { normal?: boolean; emissive?: boolean; roughness?: boolean }>> {
  if (!tabletMapsPromise) {
    tabletMapsPromise = fetch(`${BASE}/tablet-maps.json`)
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}));
  }
  return tabletMapsPromise;
}

interface VatClass {
  id: string;
  meta: FigureMeta;
  mesh: THREE.InstancedMesh;
  /** K470: echte Silhouetten-Geometrie (Ohren/Schwanz, Kamm/Schnauze, Beine/Ringe). */
  silhouette?: THREE.InstancedMesh;
  anim: THREE.InstancedBufferAttribute;
  anim2: THREE.InstancedBufferAttribute;
  material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  emerge: THREE.InstancedBufferAttribute;
  count: number;
  tris: number;
  clips: { walk: [number, number]; attack: [number, number]; hit: [number, number]; death: [number, number]; death2: [number, number]; idle?: [number, number] };
  dissolve: THREE.InstancedBufferAttribute;
  /** K535: kodierte Todesart (0 lebt, sonst 1 + element*10 + variante). */
  death: THREE.InstancedBufferAttribute;
  quantized: boolean;
  vatMin: THREE.Vector3;
  vatMax: THREE.Vector3;
  vatW: number;
  vatStride: number;
  vatFrames: number;
  /** K299: groesste horizontale Ruhe-Ausdehnung (m) fuer den Kontaktschatten. */
  footprint: number;
  /** K207: tiefster lokaler Hautpunkt je Todesclip-Fortschritt (Stichproben). */
  deathMin?: Map<number, Float32Array>;
  /** K341-FUND: mittlere gezeichnete Koerpermitte je VAT-Frame (Modellraum, m). */
  rootOff?: { x: Float32Array; z: Float32Array };
  /** K205/K206: mittlere lokale Hauthoehe je Todesclip-Fortschritt. */
  deathMean?: Map<number, Float32Array>;
  /** K205/K206: Flug-Art (Gleitpose im Shader) und Gleit-Attribut. */
  istFlug: boolean;
  flugAttr: THREE.InstancedBufferAttribute;
  /** K120: naechste Instanz zur Kamera (fuer LRZ-Reihenfolge von vorn nach hinten). */
  minDist2: number;
  /** K406-neu: Fernstufe darf in die Laternen-Schattenkarte (16 naechste). */
  istFern: boolean;
  shadowCast: THREE.InstancedBufferAttribute | null;
  /** STRUKTUR L2: Netz erst hochgeladen, wenn es gebraucht wird. */
  hochgeladen: boolean;
}

/** STRUKTUR L2: Varianten teilen sich die Geometrie-Puffer (nur die VAT-Textur
 *  unterscheidet sich); die GPU sieht je Attribut genau einen Puffer. */
interface VatSharedGeo {
  nvert: number;
  nidx: number;
  position: THREE.BufferAttribute;
  normal: THREE.BufferAttribute;
  uv: THREE.BufferAttribute;
  vatIndex: THREE.BufferAttribute;
  index: THREE.BufferAttribute;
}
interface VatSharedHolder {
  geo: VatSharedGeo | null;
}

/** K470: echte Geometrie-Merkmale fuer die drei bei 400 px unklaren
 *  Kleintiere (statt Shader-Punkten/Skalierung). Rest-Koordinaten des Netzes. */
export const SILHOUETTE_COLOR: Readonly<Record<string, readonly [number, number, number]>> = {
  bog_rat: [0.060, 0.040, 0.024],
  wolf: [0.020, 0.022, 0.026],
  centipede: [0.74, 0.52, 0.22],
};
/** K470: dunklere Koerperfarbe fuer Schnauze/Rumpfteile der Silhouetten-Merkmale. */
export const SILHOUETTE_DARK: Readonly<Record<string, readonly [number, number, number]>> = {
  bog_rat: [0.032, 0.022, 0.016],
  wolf: [0.020, 0.022, 0.026],
  centipede: [0.74, 0.52, 0.22],
};
function tintFeatureGeo(g: THREE.BufferGeometry, c: readonly [number, number, number]): THREE.BufferGeometry {
  const n = g.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

function mergeFeatureGeos(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalV = 0, totalI = 0;
  for (const g of parts) {
    totalV += g.getAttribute("position").count;
    totalI += g.index ? g.index.count : g.getAttribute("position").count;
  }
  const pos = new Float32Array(totalV * 3);
  const nrm = new Float32Array(totalV * 3);
  const col = new Float32Array(totalV * 3);
  const idx = new Uint32Array(totalI);
  let vo = 0, io = 0;
  for (const g of parts) {
    const pg = g.getAttribute("position");
    const ng = g.getAttribute("normal");
    const cg = g.getAttribute("color");
    pos.set(pg.array as Float32Array, vo * 3);
    nrm.set(ng.array as Float32Array, vo * 3);
    if (cg) col.set(cg.array as Float32Array, vo * 3);
    const gi = g.index;
    if (gi) {
      const ia = gi.array as ArrayLike<number>;
      for (let k = 0; k < gi.count; k++) idx[io++] = ia[k] + vo;
    } else {
      for (let k = 0; k < pg.count; k++) idx[io++] = k + vo;
    }
    vo += pg.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

function featureEllipsoid(rx: number, ry: number, rz: number, x: number, y: number, z: number, rotZ = 0): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 10, 8);
  g.scale(rx, ry, rz);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  return g;
}

function featureSpike(r: number, h: number, x: number, y: number, z: number, tiltX = 0, tiltZ = 0): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, h, 6, 1, false);
  if (tiltX) g.rotateX(tiltX);
  if (tiltZ) g.rotateZ(tiltZ);
  g.translate(x, y + h * 0.5, z);
  return g;
}

function featureTube(points: THREE.Vector3[], r0: number, r1: number, sides = 6, segs = 10): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(segs, false);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = curve.getPointAt(t);
    const N = frames.normals[i], B = frames.binormals[i];
    const r = r0 + (r1 - r0) * t;
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      pos.push(
        c.x + (N.x * Math.cos(a) + B.x * Math.sin(a)) * r,
        c.y + (N.y * Math.cos(a) + B.y * Math.sin(a)) * r,
        c.z + (N.z * Math.cos(a) + B.z * Math.sin(a)) * r,
      );
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j;
      const b = i * sides + ((j + 1) % sides);
      const c = (i + 1) * sides + j;
      const d = (i + 1) * sides + ((j + 1) % sides);
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildSilhouetteGeometry(id: string): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  const base = SILHOUETTE_COLOR[id] ?? [0.7, 0.7, 0.7];
  const dark = SILHOUETTE_DARK[id] ?? base;
  // Materialfarbe traegt die dunkle Grundfarbe (kein weisses Mesh), Vertexfarbe
  // ist der relative Faktor 1.0 (Ohren/Schwanz/Kamm) bzw. dunkler (Schnauze).
  const hi = [1, 1, 1] as const;
  const lo = [
    Math.min(1, dark[0] / Math.max(base[0], 1e-4)),
    Math.min(1, dark[1] / Math.max(base[1], 1e-4)),
    Math.min(1, dark[2] / Math.max(base[2], 1e-4)),
  ] as const;
  if (id === "bog_rat") {
    // Ratte: zwei grosse runde Ohren + Schnauze + langer duenner Schwanz.
    // K470: nur Ohren/Schwanz etwas heller, Schnauze wie der Koerper.
    parts.push(tintFeatureGeo(featureEllipsoid(0.105, 0.085, 0.095, -0.10, 0.45, 0.14, 0.25), hi));
    parts.push(tintFeatureGeo(featureEllipsoid(0.105, 0.085, 0.095, 0.10, 0.45, 0.14, -0.25), hi));
    parts.push(tintFeatureGeo(featureTube([
      new THREE.Vector3(0, 0.30, 0.18),
      new THREE.Vector3(0, 0.26, 0.34),
    ], 0.075, 0.035, 6, 4), lo));
    parts.push(tintFeatureGeo(featureTube([
      new THREE.Vector3(0, 0.15, -0.16),
      new THREE.Vector3(0.06, 0.11, -0.30),
      new THREE.Vector3(-0.07, 0.08, -0.44),
      new THREE.Vector3(0.03, 0.055, -0.60),
    ], 0.055, 0.022, 6, 14), hi));
  } else if (id === "wolf") {
    // Wolf: zwei grosse spitze Ohren, langer Nackenkamm, lange Schnauze,
    // buschiger Schwanz; alles dunkelgrau (kein weisser Rueckenstreifen).
    parts.push(tintFeatureGeo(featureSpike(0.095, 0.28, 0.05, 0.74, 0.36, 0, 0.26), hi));
    parts.push(tintFeatureGeo(featureSpike(0.095, 0.28, 0.29, 0.74, 0.36, 0, -0.26), hi));
    const crest: Array<[number, number, number, number]> = [
      [0.040, 0.12, 0.34, 0.70],
      [0.048, 0.15, 0.24, 0.74],
      [0.050, 0.16, 0.13, 0.76],
      [0.048, 0.14, 0.02, 0.74],
      [0.042, 0.12, -0.09, 0.69],
    ];
    for (const [r, h, z, y] of crest) {
      parts.push(tintFeatureGeo(featureSpike(r, h, 0.17, y, z, -0.28, 0), hi));
    }
    parts.push(tintFeatureGeo(featureTube([
      new THREE.Vector3(0.17, 0.68, 0.40),
      new THREE.Vector3(0.17, 0.63, 0.66),
      new THREE.Vector3(0.17, 0.59, 0.86),
    ], 0.12, 0.045, 7, 9), lo));
    parts.push(tintFeatureGeo(featureTube([
      new THREE.Vector3(0.02, 0.48, -0.40),
      new THREE.Vector3(-0.06, 0.40, -0.60),
      new THREE.Vector3(-0.16, 0.30, -0.86),
    ], 0.13, 0.055, 7, 10), hi));
  } else if (id === "centipede") {
    // Tausendfuessler: 5 Paar lange duenne, leicht gespreizte Beine (Comb-
    // Silhouette von oben mit Luecken) + zwei Fuehler; Koerper bleibt Originalnetz.
    const ys = [0.06, 0.12, 0.18, 0.24, 0.30, 0.36, 0.42];
    for (let i = 0; i < ys.length; i++) {
      const y = ys[i];
      const halfW = 0.13 - i * 0.011;
      const zs = (i % 2 === 0) ? 1 : -1;
      for (const s of [-1, 1]) {
        const hip = new THREE.Vector3(s * halfW, y, 0.005);
        const knee = new THREE.Vector3(s * (halfW + 0.20), y + 0.008, 0.05 * zs);
        const foot = new THREE.Vector3(s * (halfW + 0.40), y + 0.025, 0.13 * zs);
        parts.push(tintFeatureGeo(featureTube([hip, knee], 0.011, 0.008, 4, 3), hi));
        parts.push(tintFeatureGeo(featureTube([knee, foot], 0.008, 0.004, 4, 4), hi));
      }
    }
    for (const s of [-1, 1]) {
      parts.push(tintFeatureGeo(featureTube([
        new THREE.Vector3(s * 0.03, 0.46, 0.0),
        new THREE.Vector3(s * 0.16, 0.58, 0.02),
        new THREE.Vector3(s * 0.34, 0.70, 0.03),
      ], 0.022, 0.007, 5, 8), hi));
    }
  } else {
    return null;
  }
  return mergeFeatureGeos(parts);
}

function makeSilhouetteMaterial(id: string, emergeDepth: number, emergeScale: number): THREE.MeshStandardMaterial {
  const c = SILHOUETTE_COLOR[id] ?? [0.7, 0.7, 0.7];
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(c[0], c[1], c[2]),
    vertexColors: true,
    roughness: 1.0,
    metalness: 0.0,
    side: THREE.DoubleSide,
    fog: false,
  });
  const uMoonRimOn = { value: 1 };
  // K470: schmaler Mondrand an der Form, kein Aufhellen der Flaeche.
  const uMoonRimGain = { value: id === "wolf" ? 1.0 : 1.3 };
  const uMoonRimCap = { value: id === "wolf" ? 0.10 : 0.14 };
  mat.userData.uMoonRimOn = uMoonRimOn;
  mat.userData.uMoonRimGain = uMoonRimGain;
  mat.userData.uMoonRimCap = uMoonRimCap;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uEmergeDepth = { value: emergeDepth };
    shader.uniforms.uEmergeScale = { value: emergeScale };
    shader.uniforms.uMoonDir = { value: FIGURE_MOON_DIR.clone() };
    shader.uniforms.uMoonRimOn = uMoonRimOn;
    shader.uniforms.uMoonRimGain = uMoonRimGain;
    shader.uniforms.uMoonRimCap = uMoonRimCap;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
attribute vec4 aAnim;
attribute float aEmerge;
attribute float aDissolve;
uniform float uEmergeDepth;
uniform float uEmergeScale;
varying float vFeatHide;
varying vec3 vFeatNrmW;
varying vec3 vFeatWorld;`)
      .replace("#include <begin_vertex>", `vec3 transformed = position;
        vFeatHide = ((aAnim.y > 3.5 && aAnim.y < 4.5) || aDissolve > 0.001) ? 1.0 : 0.0;
        float em = clamp(aEmerge, 0.0, 1.0);
        transformed.y -= em * uEmergeDepth;
        transformed.xz *= mix(1.0, uEmergeScale, em);`)
      .replace("#include <project_vertex>", `#include <project_vertex>
        #ifdef USE_INSTANCING
          vFeatWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          vFeatNrmW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
        #else
          vFeatWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vFeatNrmW = normalize(mat3(modelMatrix) * objectNormal);
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
varying float vFeatHide;
varying vec3 vFeatNrmW;
varying vec3 vFeatWorld;
uniform vec3 uMoonDir;
uniform float uMoonRimOn;
uniform float uMoonRimGain;
uniform float uMoonRimCap;`)
      .replace("#include <lights_pars_begin>", FIGURE_LIGHTS_PARS)
      .replace("#include <lights_fragment_end>", `${FIGURE_FILL}
	{
		vec3 figNW = normalize(vFeatNrmW);
		vec3 figVW = normalize(cameraPosition - vFeatWorld);
		float figNdV = clamp(dot(figNW, figVW), 0.0, 1.0);
		float figFres = pow(1.0 - figNdV, 2.8);
		float figMoonFace = clamp(dot(figNW, normalize(uMoonDir)), 0.0, 1.0);
		float figMoonMask = smoothstep(0.0, 0.45, figMoonFace);
		float figUpMask = smoothstep(-0.25, 0.55, figNW.y);
		float figMoonRim = figFres * figMoonMask * figUpMask * uMoonRimGain * uMoonRimOn;
		figMoonRim = min(figMoonRim * 1.8, uMoonRimCap);
		reflectedLight.indirectDiffuse += vec3(0.60, 0.72, 0.92) * figMoonRim * 0.46;
	}`)
      .replace("void main() {", "void main() {\n  if (vFeatHide > 0.5) discard;");
  };
  mat.customProgramCacheKey = () => `fig-silhouette-${id}`;
  return mat;
}

interface FigureInstanceOverride {
  x: number;
  z: number;
  type: number;
  facing: number;
  frame?: number;
  /** K25-Beleg: feste Walk-Phase (0..1) statt Zeitlauf. */
  phase?: number;
  /** K25-Beleg: Angriffsfortschritt (0..1), nur Inszenierung. */
  attack?: number;
  /** K25-Beleg: Trefferfortschritt (0..1) ohne Trefferblitz. */
  hitP?: number;
  hit?: number;
  death?: number;
  /** K217: Lauer-/idle-Clip (Fortschritt 0..1) fuer additive Beleginszenierung. */
  idle?: number;
  emerge?: number;
  far?: boolean;
  /** K535: Todesart fuer die Beleginszenierung (0..3) und Element (0..3). */
  deathVariant?: number;
  deathKind?: number;
}

// Clip-Layout aus dem Generator (frames 0..25):
// walk 0..9, attack 10..15, hit 16..19, death 20..25.
/** K73: Trefferlicht der VAT-Gegner kurz (60-80 ms), nicht 0,16 s. */
export const VAT_HIT_FLASH_S = 0.073;
const VAT_HIT_TIMER_FULL_S = 0.16;
/** Helligkeitsanteil 0..1 aus dem Sim-Treffer-Timer (1 = frisch getroffen).
 *  hitTimer laeuft ueber 0,16 s von 1 auf 0; das Licht ist nur die ersten
 *  VAT_HIT_FLASH_S nach dem Treffer an (danach 0, nicht bis 0,16 s nachgluehen). */
export function vatHitFlashLevel(hitTimer: number): number {
  const h = Math.max(0, Math.min(1, Number.isFinite(hitTimer) ? hitTimer : 0));
  const elapsed = (1 - h) * VAT_HIT_TIMER_FULL_S;
  return elapsed < VAT_HIT_FLASH_S ? 1 : 0;
}

export const CLIP_WALK: [number, number] = [0, 10];
export const CLIP_HIT: [number, number] = [16, 4];
export const CLIP_DEATH: [number, number] = [20, 6];
/** K182: Ueberblendfenster (GEGNER.md 5: 0,10-0,20 s, nur waehrenddessen). */
export const BLEND_ATTACK_S = 0.14;
export const BLEND_HIT_S = 0.12;
export const BLEND_IDLE_S = 0.14;
export const BLEND_DEATH_S = 0.15;
/** K523: Treffer-Ruck 0,12-0,20 s (Rise 0,05 + Fall bis 0,16 s). */
export const KNOCK_RISE_S = 0.05;
export const KNOCK_TOTAL_S = 0.16;
/** K523: schwere Treffer taumeln 0,30-0,50 m, danach ein Fangschritt (0,20 s). */
export const HEAVY_KNOCK_MIN_M = 0.30;
export const HEAVY_KNOCK_MAX_M = 0.50;
export const CATCH_STEP_S = 0.20;
export const CATCH_STEP_RATE = 1.7;
/** K523: Gangart (0 schlurft, 1 humpelt, 2 hastet) -> Variantenindex. */
export function gaitVariantIndex(id: string, gait: number, len: number, seed = 0): number {
  if (len <= 1) return 0;
  const g = ((Math.floor(gait) % 3) + 3) % 3;
  if (len >= 3) {
    if (id === "skeleton") {
      // v1 schleift rechts (schlurft), v4 hinkt/lehnt (humpelt), v3 aufrecht (hastet).
      const map = [0, 3, 2];
      return map[g] % len;
    }
    return g % len;
  }
  return g % len;
}
/** K182: Lauern unter diesem Tempo (m/s). */
export const LURK_SPEED_MPS = 0.12;
/** K182: Doppelstand-Phase der langsamsten Laufphase (bis eigener idle-Clip da ist). */
export const IDLE_STEP_PHASE = 0.55;

/** Auftauchdauer je Gegner-Typ (s; Moorwesen 0.8, Skelett 0.9, Flieger/Geister 0.6). */
function emergeDuration(type: number): number {
  const id = ENEMY_LIST[type]?.id;
  switch (id) {
    case "skeleton": return 0.9;
    case "bogzombie": case "mudling": case "ghoul": case "slime": case "toad": case "bog_rat": return 0.8;
    case "bat": case "crow": case "wisp": case "banshee": case "wraith": case "voidcaller":
    case "harpy": case "gargoyle": case "reaper_bat": return 0.6;
    default: return 0.7;
  }
}

function smoothstep01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export interface VatFrames {
  a: number;
  b: number;
  t: number;
}

/** Walk-Frame (0..1 Phase) → zwei Nachbarframes + Blend-Anteil (Loop). */
export function vatWalkFrames(phase: number, start: number = CLIP_WALK[0], len: number = CLIP_WALK[1]): VatFrames {
  const p = ((phase % 1) + 1) % 1;
  const wf = p * len;
  const a = start + Math.floor(wf);
  const b = start + ((Math.floor(wf) + 1) % len);
  return { a, b, t: wf - Math.floor(wf) };
}

/** Hit-/Tod-Frame (Fortschritt 0..1) → zwei Frames + Blend-Anteil (Clamp). */
export function vatClipFrames(clip: "hit" | "death", progress: number, start?: number, len?: number): VatFrames {
  const [s0, l0] = clip === "hit" ? CLIP_HIT : CLIP_DEATH;
  const startF = start ?? s0;
  const lenF = len ?? l0;
  const p = Math.min(1, Math.max(0, progress));
  const f = startF + p * (lenF - 1);
  const a = Math.floor(f);
  return { a, b: Math.min(startF + lenF - 1, a + 1), t: f - a };
}

function clipOf(meta: { clips?: Record<string, [number, number]> }, clip: "walk" | "attack" | "hit" | "death" | "death2"): [number, number] {
  const c = meta.clips?.[clip] ?? (clip === "death2" ? meta.clips?.death : undefined);
  if (c && c.length === 2) return c;
  return clip === "walk" ? CLIP_WALK : clip === "hit" ? CLIP_HIT : clip === "death" || clip === "death2" ? CLIP_DEATH : [10, 6];
}

/** Sim-Oktant (0 = +Z, 4 = -Z zur Kamera) → Sprite-Reihe (0 = Front). */
export function spriteDirForFacing(facing: number): number {
  return (4 - (((facing % 8) + 8) % 8) + 8) % 8;
}

interface VatMaterialOpts {
  tablet?: boolean;
  far?: boolean;
  quantized?: boolean;
  vatMin?: THREE.Vector3;
  vatMax?: THREE.Vector3;
  vatW?: number;
  vatStride?: number;
  vatFrames?: number;
  /** K299: Arten-Gain der Mondkante (0 = helle Art ohne Kante). */
  rimGain?: number;
  /** K299: Obergrenze der Mondkante gegen helle Spitzen (p90). */
  rimCap?: number;
  /** K436: artspezifischer Albedo-Faktor (Merkmal statt Skalierung). */
  albedoTint?: readonly [number, number, number];
  /** K205/K206: Flug-Art (1 = Gleitpose aus VAT-Frame im Vertex-Shader). */
  flugArt?: number;
  glideFrame?: number;
  /** K535: Art fuer Angriffsform/Todesart + Koerperhoehe. */
  artId?: string;
  heightM?: number;
}

function makeVatMaterial(
  tex: VatTextures,
  vat: THREE.DataTexture,
  clips: { walk: [number, number]; attack: [number, number]; hit: [number, number]; death: [number, number]; death2: [number, number]; idle?: [number, number] },
  opts: VatMaterialOpts = {},
  emergeDepth = 0,
  emergeScale = 1,
): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  const tablet = opts.tablet === true;
  const farMode = tablet && opts.far === true;
  const quantized = opts.quantized === true;
  const { albedo, normal, emissive, roughness } = tex;
  // K121: Tablet-KTX2 traegt sRGB-kodierte Werte als lineares ASTC
  // (NoColorSpace, Adreno-sicher); der Shader dekodiert sRGB->linear selbst.
  // PC-PNGs bleiben hardware-sRGB.
  albedo.colorSpace = tablet ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (emissive) emissive.colorSpace = tablet ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (normal) normal.colorSpace = THREE.NoColorSpace;
  if (roughness) roughness.colorSpace = THREE.NoColorSpace;
  // K353: Tablet 4x (vorher 1x), PC 8x anisotropes Filtern.
  const figAniso = tablet ? 4 : 8;
  albedo.anisotropy = figAniso;
  if (normal) normal.anisotropy = figAniso;
  if (roughness) roughness.anisotropy = figAniso;
  const uLantern = { value: new THREE.Vector3() };
  const uMoonDir = { value: FIGURE_MOON_DIR.clone() };
  // K299: Negativkontrolle Mondkante an/aus am selben Frame (Default an).
  const uMoonRimOn = { value: 1 };
  const uMoonRimGain = { value: opts.rimGain ?? 1 };
  const uMoonRimCap = { value: opts.rimCap ?? 0.18 };
  // K471: Wasseroberflaeche fuer Unterwasser-Absorption der Koerperteile.
  const uWaterY = { value: ORT_WASSER_Y };
  const uFlugArt = { value: opts.flugArt ?? 0 };
  const uGlideFrame = { value: opts.glideFrame ?? 0 };
  const uClipStart = { value: new THREE.Vector4(clips.walk[0], clips.attack[0], clips.hit[0], clips.death[0]) };
  const uClipLen = { value: new THREE.Vector4(clips.walk[1], clips.attack[1], clips.hit[1], clips.death[1]) };
  const uDeath2Start = { value: clips.death2[0] };
  const uDeath2Len = { value: clips.death2[1] };
  const uIdleStart = { value: clips.idle ? clips.idle[0] : clips.walk[0] };
  const uIdleLen = { value: clips.idle ? clips.idle[1] : clips.walk[1] };
  const uHasIdle = { value: clips.idle ? 1 : 0 };
  const uTime = { value: 0 };
  const uVatMin = { value: opts.vatMin ?? new THREE.Vector3(0, 0, 0) };
  const uVatMax = { value: opts.vatMax ?? new THREE.Vector3(1, 1, 1) };
  const uVatW = { value: opts.vatW ?? 1 };
  const uVatStride = { value: opts.vatStride ?? 1 };
  const uVatFrames = { value: opts.vatFrames ?? 1 };
  // K535: artspezifische Angriffs-/Todesform (Uniforms je Klasse, kein neues
  // Shader-Programm: gleiche Formel fuer alle Arten).
  const art = artMotionFor(opts.artId ?? "");
  const uArtWind = { value: new THREE.Vector4(art.back, art.rise, art.crouch, art.widen) };
  const uArtStrike = { value: new THREE.Vector4(art.lean, art.lunge, art.drop, art.hop) };
  const uArtExtra = { value: new THREE.Vector4(art.twist, art.arc, art.glow, art.trail) };
  const uArtId = { value: art.kind };
  const uArtH = { value: Math.max(0.1, opts.heightM ?? 1.5) };
  // K353: Normalen-Map fuer Gegner unter 6 m (Nahklasse) wieder an; die
  // Fernklasse bleibt auf dem Tablet ohne (K149-Budget).
  const useNormal = normal;
  // K120: Tablet nutzt Lambert (diffus/matt) statt PBR-GGX — ~3-5 ms/Bild
  // weniger auf 45 Gegnern; Farbe/Emissive/Fill/Rim bleiben ueber dieselben
  // Shader-Hooks erhalten (K121: matte Haut/Stoff).
  const mat = tablet
    ? new THREE.MeshLambertMaterial({
        map: albedo,
        normalMap: useNormal ?? undefined,
        emissiveMap: emissive ?? undefined,
        emissive: new THREE.Color(emissive ? 0xffffff : 0x000000),
        emissiveIntensity: 1.15,
        side: THREE.DoubleSide,
        fog: false,
      })
    : new THREE.MeshStandardMaterial({
        map: albedo,
        normalMap: useNormal ?? undefined,
        roughnessMap: roughness ?? undefined,
        emissiveMap: emissive ?? undefined,
        emissive: new THREE.Color(emissive ? 0xffffff : 0x000000),
        emissiveIntensity: 1.15,
        roughness: 1.0,
        metalness: 0.0,
        side: THREE.DoubleSide,
        fog: false,
      });
  if (opts.albedoTint) mat.color.setRGB(opts.albedoTint[0], opts.albedoTint[1], opts.albedoTint[2]);
  mat.userData.uLanternPos = uLantern;
  mat.userData.uTime = uTime;
  mat.userData.uMoonRimOn = uMoonRimOn;
  mat.userData.uMoonRimGain = uMoonRimGain;
  mat.userData.uMoonRimCap = uMoonRimCap;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVat = { value: vat };
    shader.uniforms.uLanternPos = uLantern;
    shader.uniforms.uClipStart = uClipStart;
    shader.uniforms.uClipLen = uClipLen;
    shader.uniforms.uDeath2Start = uDeath2Start;
    shader.uniforms.uDeath2Len = uDeath2Len;
    shader.uniforms.uIdleStart = uIdleStart;
    shader.uniforms.uIdleLen = uIdleLen;
    shader.uniforms.uHasIdle = uHasIdle;
    shader.uniforms.uTime = uTime;
    shader.uniforms.uVatMin = uVatMin;
    shader.uniforms.uVatMax = uVatMax;
    shader.uniforms.uVatW = uVatW;
    shader.uniforms.uVatStride = uVatStride;
    shader.uniforms.uVatFrames = uVatFrames;
    shader.uniforms.uMoonDir = uMoonDir;
    shader.uniforms.uMoonRimOn = uMoonRimOn;
    shader.uniforms.uMoonRimGain = uMoonRimGain;
    shader.uniforms.uMoonRimCap = uMoonRimCap;
    shader.uniforms.uWaterY = uWaterY;
    shader.uniforms.uFlugArt = uFlugArt;
    shader.uniforms.uGlideFrame = uGlideFrame;
    shader.uniforms.uArtWind = uArtWind;
    shader.uniforms.uArtStrike = uArtStrike;
    shader.uniforms.uArtExtra = uArtExtra;
    shader.uniforms.uArtId = uArtId;
    shader.uniforms.uArtH = uArtH;
    // Tablet: breite VAT-Texturen > MAX_TEXTURE_SIZE (Adreno 8192) werden in
    // mehrere Zeilen umgebrochen (uVatW/uVatStride); PC bleibt stride=1.
    // LFQ2 speichert nur gerade Originalframes (Halbframes); quantisiert wird
    // dazwischen linear geblendet (uVatFrames = gespeicherte Frames).
    const vatCoord = `ivec2 vatCoord(int f, float rowOff) {
  int idx = int(aVatIndex + 0.5);
  int w = int(uVatW + 0.5);
  int st = int(uVatStride + 0.5);
  int x = idx - (idx / w) * w;
  int row = idx / w;
  int y = f * 2 * st + int(rowOff + 0.5) * st + row;
  return ivec2(x, y);
}`;
    // K489: quantisierte VAT-Frames liegen als Halbframes; vatReadPos(f0) und
    // vatReadPos(f1=f0+1) lasen bisher dieselben Rohtexel doppelt (4 Fetches je
    // Clip und Kanal). Pair-Helfer liest 2-3 Rohtexel einmal.
    const dedupeVat = quantized && !k489Alt();
    const readPos = quantized
      ? `${vatCoord}
vec3 vatReadPosRaw(int f) {
  vec4 q = texelFetch(uVat, vatCoord(f, 0.0), 0);
  return mix(uVatMin, uVatMax, q.rgb);
}
vec3 vatReadPos(float frame) {
  float h = clamp(frame * 0.5, 0.0, uVatFrames - 1.0);
  int i0 = int(floor(h));
  int i1 = min(i0 + 1, int(uVatFrames + 0.5) - 1);
  return mix(vatReadPosRaw(i0), vatReadPosRaw(i1), h - float(i0));
}${dedupeVat ? `
void vatReadPosPair(float frame, out vec3 p0, out vec3 p1) {
  float h0 = clamp(frame * 0.5, 0.0, uVatFrames - 1.0);
  float h1 = clamp((frame + 1.0) * 0.5, 0.0, uVatFrames - 1.0);
  int last = int(uVatFrames + 0.5) - 1;
  int i0 = int(floor(h0));
  int j0 = int(floor(h1));
  vec3 r0 = vatReadPosRaw(i0);
  vec3 r1 = vatReadPosRaw(min(i0 + 1, last));
  p0 = mix(r0, r1, h0 - float(i0));
  if (j0 > i0) {
    vec3 r2 = vatReadPosRaw(min(j0 + 1, last));
    p1 = mix(r1, r2, h1 - float(j0));
  } else {
    p1 = mix(r0, r1, h1 - float(j0));
  }
}` : ""}`
      : `${vatCoord}
vec3 vatReadPos(float frame) {
  return texelFetch(uVat, vatCoord(int(frame + 0.5), 0.0), 0).xyz;
}`;
    const readNrm = quantized
      ? `vec3 vatReadNrmRaw(int f) {
  vec4 q = texelFetch(uVat, vatCoord(f, 1.0), 0);
  return normalize(q.rgb * 2.0 - 1.0);
}
vec3 vatReadNrm(float frame) {
  float h = clamp(frame * 0.5, 0.0, uVatFrames - 1.0);
  int i0 = int(floor(h));
  int i1 = min(i0 + 1, int(uVatFrames + 0.5) - 1);
  return normalize(mix(vatReadNrmRaw(i0), vatReadNrmRaw(i1), h - float(i0)));
}${dedupeVat ? `
void vatReadNrmPair(float frame, out vec3 n0, out vec3 n1) {
  float h0 = clamp(frame * 0.5, 0.0, uVatFrames - 1.0);
  float h1 = clamp((frame + 1.0) * 0.5, 0.0, uVatFrames - 1.0);
  int last = int(uVatFrames + 0.5) - 1;
  int i0 = int(floor(h0));
  int j0 = int(floor(h1));
  vec3 r0 = vatReadNrmRaw(i0);
  vec3 r1 = vatReadNrmRaw(min(i0 + 1, last));
  n0 = normalize(mix(r0, r1, h0 - float(i0)));
  if (j0 > i0) {
    vec3 r2 = vatReadNrmRaw(min(j0 + 1, last));
    n1 = normalize(mix(r1, r2, h1 - float(j0)));
  } else {
    n1 = normalize(mix(r0, r1, h1 - float(j0)));
  }
}` : ""}`
      : `vec3 vatReadNrm(float frame) {
  return texelFetch(uVat, vatCoord(int(frame + 0.5), 1.0), 0).xyz;
}`;
    // K24: Tablet-Fernfiguren interpolieren jetzt wie Nahfiguren zwischen
    // zwei Nachbarframes. Vorher rastete der Frame auf gerade Zahlen (halbe
    // Bildrate, jedes zweite Bild stehenbleiben = Zucken bei 30 FPS).
    // K182: BEIDE Profile tasten zwei Clips mit eigenen Zeiten ab und mischen
    // nur waehrend des Ueberblendfensters (aAnim2.w > 0). Tablet-Ferngegner
    // bekommen aAnim2.w = 0 (harter Wechsel am Schrittpunkt).
    const animCode = dedupeVat
      ? `
        float vf0; float vf1; float vbl;
        float vModeT = aAnim.y < 0.5 ? aAnim.x : aAnim.z;
        vatClipFrames(aAnim.y, vModeT, vf0, vf1, vbl);
        vec3 vp0; vec3 vp1; vatReadPosPair(vf0, vp0, vp1);
        vec3 vn0; vec3 vn1; vatReadNrmPair(vf0, vn0, vn1);
        vec3 vatPos1 = mix(vp0, vp1, vbl);
        vec3 vatNrm1 = normalize(mix(vn0, vn1, vbl));
        vec3 vatPos = vatPos1;
        vec3 vatNrm = vatNrm1;
        if (aAnim2.w > 0.001) {
          float vs0; float vs1; float vsb;
          float vsModeT = aAnim2.y < 0.5 ? aAnim2.x : aAnim2.z;
          vatClipFrames(aAnim2.y, vsModeT, vs0, vs1, vsb);
          vec3 sp0; vec3 sp1; vatReadPosPair(vs0, sp0, sp1);
          vec3 sn0; vec3 sn1; vatReadNrmPair(vs0, sn0, sn1);
          vec3 vatPos2 = mix(sp0, sp1, vsb);
          vec3 vatNrm2 = normalize(mix(sn0, sn1, vsb));
          vatPos = mix(vatPos1, vatPos2, aAnim2.w);
          vatNrm = normalize(mix(vatNrm1, vatNrm2, aAnim2.w));
        }
        if (uFlugArt > 0.5 && aFlug.x > 0.001) {
          vec3 gp = vatReadPos(uGlideFrame);
          vec3 gn = vatReadNrm(uGlideFrame);
          vatPos = mix(vatPos, gp, clamp(aFlug.x, 0.0, 1.0));
          vatNrm = normalize(mix(vatNrm, gn, clamp(aFlug.x, 0.0, 1.0)));
        }
        vec3 objectNormal = vatNrm;`
      : `
        float vf0; float vf1; float vbl;
        float vModeT = aAnim.y < 0.5 ? aAnim.x : aAnim.z;
        vatClipFrames(aAnim.y, vModeT, vf0, vf1, vbl);
        vec3 vatPos1 = mix(vatReadPos(vf0), vatReadPos(vf1), vbl);
        vec3 vatNrm1 = normalize(mix(vatReadNrm(vf0), vatReadNrm(vf1), vbl));
        vec3 vatPos = vatPos1;
        vec3 vatNrm = vatNrm1;
        if (aAnim2.w > 0.001) {
          float vs0; float vs1; float vsb;
          float vsModeT = aAnim2.y < 0.5 ? aAnim2.x : aAnim2.z;
          vatClipFrames(aAnim2.y, vsModeT, vs0, vs1, vsb);
          vec3 vatPos2 = mix(vatReadPos(vs0), vatReadPos(vs1), vsb);
          vec3 vatNrm2 = normalize(mix(vatReadNrm(vs0), vatReadNrm(vs1), vsb));
          vatPos = mix(vatPos1, vatPos2, aAnim2.w);
          vatNrm = normalize(mix(vatNrm1, vatNrm2, aAnim2.w));
        }
        if (uFlugArt > 0.5 && aFlug.x > 0.001) {
          vec3 gp = vatReadPos(uGlideFrame);
          vec3 gn = vatReadNrm(uGlideFrame);
          vatPos = mix(vatPos, gp, clamp(aFlug.x, 0.0, 1.0));
          vatNrm = normalize(mix(vatNrm, gn, clamp(aFlug.x, 0.0, 1.0)));
        }
        vec3 objectNormal = vatNrm;`;
    shader.uniforms.uEmergeDepth = { value: emergeDepth };
    shader.uniforms.uEmergeScale = { value: emergeScale };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float aVatIndex;
attribute vec4 aAnim;
attribute vec4 aAnim2;
attribute float aEmerge;
attribute float aDissolve;
attribute vec4 aFlug;
attribute float aDeath;
uniform float uFlugArt;
uniform float uGlideFrame;
uniform float uEmergeDepth;
uniform float uEmergeScale;
uniform highp float uTime;
uniform vec4 uArtWind;
uniform vec4 uArtStrike;
uniform vec4 uArtExtra;
uniform float uArtId;
uniform float uArtH;
varying float vArtGlow;
varying vec3 vDeath;
uniform float uIdleStart;
uniform float uIdleLen;
uniform float uHasIdle;
uniform highp sampler2D uVat;
uniform vec3 uVatMin;
uniform vec3 uVatMax;
uniform float uVatW;
uniform float uVatStride;
uniform float uVatFrames;
uniform vec3 uLanternPos;
uniform vec4 uClipStart;
uniform vec4 uClipLen;
uniform float uDeath2Start;
uniform float uDeath2Len;
varying float vHit;
varying vec3 vFigWorld;
varying vec3 vFigNrmW;
varying float vDissolve;
varying vec3 vDisPos;
${readPos}
${readNrm}
void vatClipFrames(float mode, float modeT, out float f0, out float f1, out float bl) {
  float frame;
  float last;
  float loop = 0.0;
  float loopStart = uClipStart.x;
  if (mode < 0.5) {
    frame = uClipStart.x + fract(modeT) * uClipLen.x;
    last = uClipStart.x + uClipLen.x - 1.0;
    loop = 1.0;
    loopStart = uClipStart.x;
  } else if (mode < 1.5) {
    frame = uClipStart.y + clamp(modeT, 0.0, 1.0) * (uClipLen.y - 1.0);
    last = uClipStart.y + uClipLen.y - 1.0;
  } else if (mode < 2.5) {
    frame = uClipStart.z + clamp(modeT, 0.0, 1.0) * (uClipLen.z - 1.0);
    last = uClipStart.z + uClipLen.z - 1.0;
  } else if (mode < 3.5) {
    frame = uClipStart.w + clamp(modeT, 0.0, 1.0) * (uClipLen.w - 1.0);
    last = uClipStart.w + uClipLen.w - 1.0;
  } else if (mode < 4.5) {
    frame = uDeath2Start + clamp(modeT, 0.0, 1.0) * (uDeath2Len - 1.0);
    last = uDeath2Start + uDeath2Len - 1.0;
  } else {
    // K182: Lauern. Eigener idle-Clip (Schleife), bis dahin langsamste Laufphase.
    if (uHasIdle > 0.5) {
      frame = uIdleStart + fract(modeT) * uIdleLen;
      last = uIdleStart + uIdleLen - 1.0;
      loop = 1.0;
      loopStart = uIdleStart;
    } else {
      frame = uClipStart.x + 0.55 * (uClipLen.x - 1.0);
      last = uClipStart.x + uClipLen.x - 1.0;
    }
  }
  f0 = floor(frame);
  f1 = f0 + 1.0;
  if (loop > 0.5) {
    if (f1 > last) f1 = loopStart;
  } else {
    f1 = min(f1, last);
  }
  bl = frame - f0;
}`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        animCode + `
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
        #endif
        `,
      )
      .replace("#include <begin_vertex>", `vec3 transformed = vatPos;
        float em = clamp(aEmerge, 0.0, 1.0);
        transformed.y -= em * uEmergeDepth;
        transformed.xz *= mix(1.0, uEmergeScale, em);
        // K523: Aufstehen aus dem Grab - Hand/Kopf recken sich, Erde broeckelt
        // (leichter Zug nach oben + Zittern der oberen Koerperhaelfte).
        float emUp = smoothstep(0.0, 0.85, position.y);
        transformed.y += sin(uTime * 7.0 + aAnim.x * 6.2831853) * 0.012 * em * emUp;
        transformed.x += sin(uTime * 11.0 + aAnim.x * 6.2831853) * 0.018 * em * emUp;
        transformed.z += cos(uTime * 8.5 + aAnim.x * 4.1) * 0.012 * em * emUp;
        if (aAnim.y > 4.5 && uHasIdle < 0.5) {
          float ph = aAnim.x * 6.2831853;
          float br = sin(uTime * 2.1 + ph);
          float sw = sin(uTime * 1.05 + ph + 1.3);
          float upM = smoothstep(0.65, 1.35, position.y);
          float swM = smoothstep(0.35, 1.30, position.y);
          transformed.y += br * 0.022 * upM;
          transformed.x += sw * 0.014 * swM;
          transformed.z += br * 0.008 * upM;
        }
        // K535: artspezifischer Angriff (Ausholen/Schlag) und Tod (4 Arten,
        // Feuer/Frost/Blitz). Nur waehrend Angriff (mode 1) bzw. Tod (mode 3/4).
        float kArtGlow = 0.0;
        vec3 kDeath = vec3(0.0);
        float kMode = aAnim.y;
        float kT = clamp(aAnim.z, 0.0, 1.0);
        float kBlendW = 1.0 - clamp(aAnim2.w, 0.0, 1.0);
        float kH = max(0.1, uArtH);
        // K566: Fernstufe (Tablet) spart die artspezifische Angriffsform im
        // Vertex-Shader (groesster neuer GPU-Posten bei 40+ Gegnern); Angriffs-
        // Clip, Laufen, Treffer und Tod bleiben.
        if (${farMode ? "false" : "kMode > 0.5 && kMode < 1.5 && kBlendW > 0.001"}) {
          float kWind = smoothstep(0.0, 0.28, kT) * (1.0 - smoothstep(0.34, 0.46, kT));
          float kStrike = smoothstep(0.36, 0.52, kT) * (1.0 - smoothstep(0.74, 1.0, kT));
          if (uArtId > 4.5 && uArtId < 5.5) {
            kWind = smoothstep(0.0, 0.05, kT) * (1.0 - smoothstep(0.32, 0.38, kT)) * 0.25;
            kStrike = smoothstep(0.40, 0.46, kT) * (1.0 - smoothstep(0.78, 1.0, kT));
          } else if (uArtId > 5.5 && uArtId < 8.5) {
            if (uArtId > 7.5) kStrike = smoothstep(0.36, 0.55, kT) * (1.0 - smoothstep(0.76, 1.0, kT));
            else kStrike = smoothstep(0.36, 0.50, kT) * (1.0 - smoothstep(0.78, 1.0, kT));
          } else if (uArtId > 9.5 && uArtId < 10.5) {
            kWind = smoothstep(0.0, 0.42, kT) * (1.0 - smoothstep(0.44, 0.55, kT));
            kStrike = smoothstep(0.44, 0.62, kT) * (1.0 - smoothstep(0.80, 1.0, kT));
          }
          float kHop = sin(3.14159265 * clamp((kT - 0.34) / 0.34, 0.0, 1.0));
          float kW = kWind * kBlendW;
          float kS = kStrike * kBlendW;
          float kYaw = uArtExtra.x * (kW * 0.65 - kS);
          float kcy = cos(kYaw); float ksy = sin(kYaw);
          vec3 kp = transformed;
          kp.xz = mat2(kcy, -ksy, ksy, kcy) * kp.xz;
          float kAng = -uArtWind.x * kW + uArtStrike.x * kS;
          float kca = cos(kAng); float ksa = sin(kAng);
          kp.yz = vec2(kp.y * kca - kp.z * ksa, kp.y * ksa + kp.z * kca);
          kp.y *= 1.0 - uArtWind.z * kW;
          kp.xz *= 1.0 + uArtWind.w * kW;
          kp.y += uArtWind.y * kH * kW;
          kp.y -= uArtStrike.z * kH * kS;
          kp.z += uArtStrike.y * kH * kS;
          kp.x += uArtExtra.y * kH * kS;
          kp.y += uArtStrike.w * kH * kHop * kS;
          if (uArtId > 0.5 && uArtId < 1.5) {
            float sh = smoothstep(0.50, 0.54, kT) * (1.0 - smoothstep(0.56, 0.80, kT));
            kp.y += sin(kT * 220.0) * 0.010 * kH * sh * kBlendW;
          }
          if (uArtId > 7.5 && uArtId < 8.5) {
            kp.y *= 1.0 + 0.14 * kS;
            kp.z *= 1.0 + 0.38 * kS;
          }
          if (uArtId > 5.5 && uArtId < 6.5) {
            kp.y *= 1.0 + 0.12 * kS;
            kp.xz *= 1.0 - 0.06 * kS;
          }
          if (uArtId > 6.5 && uArtId < 7.5) {
            kp.z *= 1.0 + 0.26 * kS;
            kp.y *= 1.0 + 0.08 * kS;
          }
          kp.z -= uArtExtra.w * kH * kS * (1.0 - smoothstep(0.0, 0.9, position.y / kH)) * 0.45;
          kp.z -= uArtExtra.w * kH * kW * 0.12 * (1.0 - smoothstep(0.0, 0.9, position.y / kH));
          kp.y = max(kp.y, 0.0);
          transformed = kp;
          float kGlowCurve = (uArtId > 2.5 && uArtId < 3.5) ? (kW * 0.9 + kS * 0.6)
            : (uArtId > 3.5 && uArtId < 4.5) ? (kW * 0.55 + kS * 0.35)
            : (kW * 0.4 + kS * 0.25);
          vec3 krp = clamp(vec3(position.x, position.y / kH, position.z), 0.0, 1.0);
          float kHand = smoothstep(0.35, 0.5, krp.y) * smoothstep(0.78, 0.62, krp.y) * (0.08 + 0.92 * smoothstep(0.45, 0.8, krp.z));
          kArtGlow = uArtExtra.z * kGlowCurve * kHand;
        }
        if (aDeath > 0.5) {
          float kD = aDeath - 1.0;
          float kElem = floor(kD / 10.0 + 0.5);
          float kVar = kD - kElem * 10.0;
          if (kElem > 1.5 && kElem < 2.5) kVar = 2.0;
          float kP = clamp(aAnim.z, 0.0, 1.0);
          float kDw = kBlendW;
          float kAmt = kP * kP * kDw;
          if (kVar > 1.5 && kVar < 2.5) kAmt = smoothstep(0.05, 0.85, kP) * kDw;
          if (kVar > 2.5) kAmt = smoothstep(0.0, 0.9, kP) * kDw;
          if ((kVar > 0.5 && kVar < 1.5) || kVar > 2.5) {
            float df0; float df1; float dbl;
            vatClipFrames(0.0, 0.55, df0, df1, dbl);
            vec3 dp1 = mix(vatReadPos(df0), vatReadPos(df1), dbl);
            vec3 dn1 = normalize(mix(vatReadNrm(df0), vatReadNrm(df1), dbl));
            transformed = dp1;
            objectNormal = dn1;
          }
          vec3 kd = transformed;
          if (kVar > 0.5 && kVar < 1.5) {
            // Nach hinten geworfen: erst zur Seite kippen (in der Draufsicht
            // lesbar), dann flach nach hinten wegfliegen.
            float ar = 1.12 * kAmt;
            float cr = cos(ar); float sr = sin(ar);
            kd.xy = vec2(kd.x * cr - kd.y * sr, kd.x * sr + kd.y * cr);
            float a = -1.0 * kAmt;
            float ca = cos(a); float sa = sin(a);
            kd.yz = vec2(kd.y * ca - kd.z * sa, kd.y * sa + kd.z * ca);
            kd.z -= 0.38 * kH * kAmt;
            kd.y += 0.12 * kH * sin(3.14159265 * kP) * kDw;
            kd.x += 0.04 * kH * sin(kP * 9.0 + aAnim.x * 6.28) * kDw;
          } else if (kVar > 1.5 && kVar < 2.5) {
            ${farMode
              ? `// K566: Fernstufe sinkt ein statt zu zersplittern. Geteilte Eckpunkte
            // im fernen Netz wuerden bei Block-Versatz lange schwarze Zacken ziehen.
            kd.y -= 0.55 * kH * kAmt;
            kd.xz *= 1.0 - 0.12 * kAmt;`
              : `kd.y *= 1.0 - 0.52 * kAmt;
            kd.xz *= 1.0 + 0.16 * kAmt;
            vec3 blk = floor(position * 7.0 + vec3(aAnim.x * 13.0));
            float bh = fract(sin(dot(blk, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
            float bh2 = fract(bh * 7.13 + 0.37);
            kd.y -= bh * 0.28 * kH * kAmt * kAmt;
            kd.xz += (vec2(bh, bh2) - 0.5) * 0.16 * kH * kAmt;`}
          } else if (kVar > 2.5) {
            kd.y += 0.42 * kH * kAmt;
            kd.xz *= 1.0 - 0.32 * kAmt;
            kd.x += sin(uTime * 2.3 + aAnim.x * 6.28 + position.y * 4.0) * 0.06 * kH * kAmt;
            kd.z += cos(uTime * 1.9 + position.y * 3.0) * 0.05 * kH * kAmt;
          } else {
            float a = 0.14 * kAmt;
            float ca = cos(a); float sa = sin(a);
            kd.yz = vec2(kd.y * ca - kd.z * sa, kd.y * sa + kd.z * ca);
            kd.z += 0.04 * kH * kAmt;
          }
          if (kElem > 2.5) {
            float tw = sin(uTime * 73.0 + position.y * 31.0 + aAnim.x * 19.0);
            kd.x += tw * 0.032 * kH * kDw;
            kd.z += cos(uTime * 61.0 + position.y * 27.0) * 0.028 * kH * kDw;
            kd.y += abs(sin(uTime * 55.0 + position.x * 20.0)) * 0.02 * kH * kDw;
          }
          kd.y = max(kd.y, 0.0);
          transformed = kd;
          kDeath = vec3(kElem, kVar, kP);
        }
        vArtGlow = kArtGlow;
        vDeath = kDeath;
        vHit = aAnim.w;
        vDissolve = aDissolve;
        vDisPos = position;`)
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vFigWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #ifdef USE_INSTANCING
          vFigNrmW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
        #else
          vFigNrmW = normalize(mat3(modelMatrix) * objectNormal);
        #endif`,
      );
    const emissiveChunk = tablet ? SRGB_EMISSIVE_FRAGMENT : `#include <emissivemap_fragment>`;
    // K299: schmale kalte Mondkante oben/hinten (Fresnel * Normale nach oben *
    // Mondrichtung), nur grobe Netz-Normale (vFigNrmW, keine Normal-Map),
    // Arten-Gain statt Albedo-Schwelle (keine Salz-Punkte), in reflectedLight.
    const moonRimCode = `${FIGURE_FILL}
	{
		vec3 figNW = normalize(vFigNrmW);
		vec3 figVW = normalize(cameraPosition - vFigWorld);
		float figNdV = clamp(dot(figNW, figVW), 0.0, 1.0);
		float figFres = pow(1.0 - figNdV, 2.8);
		float figMoonFace = clamp(dot(figNW, normalize(uMoonDir)), 0.0, 1.0);
		float figMoonMask = smoothstep(0.0, 0.45, figMoonFace);
		float figUpMask = smoothstep(-0.25, 0.55, figNW.y);
		float figMoonRim = figFres * figMoonMask * figUpMask * uMoonRimGain * uMoonRimOn;
		// K299: weiche Grundstaerke 1.8x, harte Spitzen bei 0.18 kappen (p90).
		figMoonRim = min(figMoonRim * 1.8, uMoonRimCap);
		reflectedLight.indirectDiffuse += vec3(0.60, 0.72, 0.92) * figMoonRim * 0.46;
	}`;
    let frag = shader.fragmentShader
      .replace("#include <lights_pars_begin>", FIGURE_LIGHTS_PARS)
      .replace("#include <lights_fragment_end>", moonRimCode)
      .replace("#include <common>", `#include <common>
varying float vHit;
varying vec3 vFigWorld;
varying vec3 vFigNrmW;
varying float vDissolve;
varying vec3 vDisPos;
varying float vArtGlow;
varying vec3 vDeath;
// K489: highp wie im Vertex-Shader (mediump-Fragment sonst Linkfehler:
// "Uniforms with the same name but different type/precision: uLanternPos").
uniform highp vec3 uLanternPos;
uniform highp float uTime;
uniform vec3 uMoonDir;
uniform float uMoonRimOn;
uniform float uMoonRimGain;
uniform float uMoonRimCap;
uniform highp float uWaterY;
float disHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float disNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(disHash(i + vec3(0.0, 0.0, 0.0)), disHash(i + vec3(1.0, 0.0, 0.0)), f.x),
                 mix(disHash(i + vec3(0.0, 1.0, 0.0)), disHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(disHash(i + vec3(0.0, 0.0, 1.0)), disHash(i + vec3(1.0, 0.0, 1.0)), f.x),
                 mix(disHash(i + vec3(0.0, 1.0, 1.0)), disHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}`)
      .replace(
        "#include <emissivemap_fragment>",
        `${emissiveChunk}
        float figD = distance(vFigWorld, uLanternPos);
        float figWarm = pow(clamp(1.0 - figD / 4.6, 0.0, 1.0), 2.0);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.03, 0.03, 0.04);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.80, 0.55) * figWarm * 0.18;
        // K56 (FREMD v3-KAMERA): kein blauer Fresnel-Glas-Look; Knochen/Stoff matt.
        // K299: Mondkante oben/hinten liegt in reflectedLight (kein Emissive).
        float hitRim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.0);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.62, 0.34) * vHit * 0.28;
        totalEmissiveRadiance += vec3(1.0, 0.48, 0.20) * hitRim * vHit * 0.42;
        totalEmissiveRadiance += vec3(1.0, 0.55, 0.16) * vArtGlow * 0.85;
        ${tablet ? "totalEmissiveRadiance += diffuseColor.rgb * vec3(0.34, 0.35, 0.39) * 0.60;" : ""}
        if (vDissolve > 0.001) {
          // K202: 0.002 + 0.998*dp markiert "sterbend" (auch vor dem Aufloesen).
          float dp = clamp((vDissolve - 0.002) / 0.998, 0.0, 1.0);
          // K535: Todesart/Element (0 neutral, 1 Feuer, 2 Frost, 3 Blitz).
          float kElem = vDeath.x;
          float kVar = vDeath.y;
          float kProg = vDeath.z;
          // Wahrend des ganzen Todes matt und ohne Eigenlicht: keine harten
          // Glanzlichter, kein warmes Gluehen.
          ${tablet ? "" : "roughnessFactor = mix(roughnessFactor, 1.0, 0.85);"}
          totalEmissiveRadiance *= 0.35;
          if (kVar > 2.5) {
            // Rauch: dunkler Rauch, loest sich von unten/innen auf.
            float sn = disNoise(vDisPos * 3.2 + vec3(0.0, -uTime * 0.6, 0.0)) * 0.65
              + disNoise(vDisPos * 6.1 + 1.7) * 0.35;
            if (sn < smoothstep(0.02, 0.9, kProg) * 0.88) discard;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.10, 0.13), 0.65);
            totalEmissiveRadiance *= 0.25;
            totalEmissiveRadiance += vec3(0.24, 0.22, 0.28) * smoothstep(0.1, 0.8, kProg) * 0.30;
          } else if (kElem > 1.5 && kElem < 2.5) {
            // Frost zersplittert: eisige Farbe, Block-Discard mit hellem Rand.
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.80, 0.96), 0.62);
            ${farMode
              ? `// K566: Fernstufe zersplittert nicht (kein Block-Discard), sie sinkt ein.
            totalEmissiveRadiance += vec3(0.55, 0.78, 1.0) * 0.10;`
              : `float cell = disHash(floor(vDisPos * 13.0 + vec3(0.3)));
            float th = smoothstep(0.12, 0.88, kProg) * 0.92;
            if (cell < th) discard;
            float edge = 1.0 - clamp((cell - th) / 0.06, 0.0, 1.0);
            totalEmissiveRadiance += vec3(0.55, 0.78, 1.0) * edge * 0.85;
            totalEmissiveRadiance += vec3(0.35, 0.55, 0.75) * 0.16;`}
          } else if (kElem > 0.5 && kElem < 1.5) {
            // Feuer verkohlt: schwarz mit Glutrissen, dann Asche.
            float crack = disNoise(vDisPos * 7.0 + vec3(0.0, uTime * 0.3, 0.0));
            diffuseColor.rgb = mix(diffuseColor.rgb * 0.55, vec3(0.035, 0.03, 0.028), 0.78);
            totalEmissiveRadiance *= 0.30;
            float glowCrack = smoothstep(0.52, 0.68, crack) * (0.35 + 0.65 * smoothstep(0.05, 0.7, kProg));
            totalEmissiveRadiance += vec3(1.0, 0.36, 0.08) * glowCrack * 0.85;
            vec3 dq = vDisPos * 4.2;
            float dn = disNoise(dq) * 0.65 + disNoise(dq * 2.07 + 3.1) * 0.35;
            if (dn < dp * 1.08) discard;
          } else if (kElem > 2.5) {
            // Blitz zuckt: blau-weisses Flackern.
            float fl = 0.35 + 0.65 * abs(sin(uTime * 62.0 + vDisPos.y * 18.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.48, 0.92), 0.42 * fl);
            totalEmissiveRadiance += vec3(0.30, 0.52, 1.0) * fl * 0.40;
            vec3 dq = vDisPos * 4.2;
            float dn = disNoise(dq) * 0.65 + disNoise(dq * 2.07 + 3.1) * 0.35;
            if (dn < dp * 1.08) discard;
          } else {
            // Asche statt Glut (Bestand): aschgrau, dunkelroter schmaler Rand.
            float ash = mix(0.80, 1.0, smoothstep(0.0, 0.45, dp));
            diffuseColor.rgb *= mix(1.0, 0.30, ash);
            totalEmissiveRadiance *= mix(1.0, 0.25, ash);
            vec3 dq = vDisPos * 4.2;
            float dn = disNoise(dq) * 0.65 + disNoise(dq * 2.07 + 3.1) * 0.35;
            float dth = dp * 1.08;
            if (dn < dth) discard;
            float dedge = dp > 0.001 ? (1.0 - clamp((dn - dth) / 0.007, 0.0, 1.0)) * smoothstep(0.0, 0.04, dp) : 0.0;
            totalEmissiveRadiance += vec3(0.40, 0.035, 0.015) * dedge;
          }
        }`,
      );
    // K471: Koerperteile unter der Wasserlinie abdunkeln und zum Wasserton
    // faerben: 10 cm tief 40 %, 40 cm tief 85 % (linear 0 -> 40 % bis 10 cm,
    // dann 40 -> 85 % bis 40 cm). PC und Tablet teilen diesen Fragment-Pfad.
    frag = frag.replace(
      "#include <opaque_fragment>",
      `#include <opaque_fragment>
      {
        float figWDepth = uWaterY - vFigWorld.y;
        if (figWDepth > 0.0) {
          float figWK = figWDepth <= 0.10
            ? figWDepth * 4.0
            : mix(0.40, 0.85, clamp((figWDepth - 0.10) / 0.30, 0.0, 1.0));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.045, 0.060, 0.075), clamp(figWK, 0.0, 0.85));
        }
      }`,
    );
    if (tablet) {
      frag = frag
        .replace("#include <map_fragment>", SRGB_MAP_FRAGMENT)
        .replace("#include <normal_fragment_maps>", SRGB_NORMAL_FRAGMENT);
    } else {
      // K470: Glanz-Flimmern am PC ueber Mip-Stufe (Normale +0.5) und
      // Rauheits-Untergrenze 0,80 loesen.
      frag = frag
        .replace("#include <normal_fragment_maps>", SRGB_NORMAL_FRAGMENT)
        .replace("#include <roughnessmap_fragment>", ROUGHNESS_CLAMP_FRAGMENT);
    }
    shader.fragmentShader = frag;
  };
  // K369: Auf dem Tablet (Lambert) zaehlt nur die Emissive-Karte; Rauheit/
  // Normalen-Map veraendern den Shader dort nicht, duerfen also nicht den
  // Programm-Schluessel spalten.
  const roughBit = !tablet && roughness ? 1 : 0;
  mat.customProgramCacheKey = () =>
    `lf-vat-figure-v8-${tablet ? "tl" : "ps"}-${farMode ? "f" : "n"}-${quantized ? "q" : "h"}-${useNormal ? 1 : 0}${emissive ? 1 : 0}${roughBit}`;
  return mat;
}


/** K355: Textur aus PNG-Bytes (Paket) ohne Netz. */
async function texturAusPngBytes(bytes: Uint8Array): Promise<THREE.Texture> {
  const blob = new Blob([bytes as unknown as BlobPart], { type: "image/png" });
  const url = URL.createObjectURL(blob);
  try {
    return await new THREE.TextureLoader().loadAsync(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function pakUrl(id: string, phase: "start" | "rest", astc: boolean): string {
  return `/v2/struktur/startpaket/${id}-${phase}-${astc ? "astc" : "fallback"}.pak`;
}

async function loadVatTextures(
  dir: string,
  meta: FigureMeta,
  tag: "near" | "far" = "near",
  tablet = false,
): Promise<VatTextures> {
  if (tablet && astcUploadSupported()) {
    const opt = { anisotropy: 4 };
    const maps = (await loadTabletMaps())[meta.id] ?? { normal: true, emissive: true, roughness: true };
    const albedo = await loadAstcKtx2(`${dir}/albedo.ktx2`, { ...opt, colorSpace: THREE.NoColorSpace });
    if (albedo) {
      // K353: Normalen-Map fuer Gegner unter 6 m (Nahklasse) wieder laden.
      const wantNormal = knackigNormals(KNORM_GEGNER) && maps.normal && tag !== "far";
      const [normal, emissive, roughness] = await Promise.all([
        wantNormal ? loadAstcKtx2(`${dir}/normal.ktx2`, { ...opt, colorSpace: THREE.NoColorSpace }) : Promise.resolve(null),
        maps.emissive ? loadAstcKtx2(`${dir}/emissive.ktx2`, { ...opt, colorSpace: THREE.NoColorSpace }) : Promise.resolve(null),
        maps.roughness && meta.roughness
          ? loadAstcKtx2(`${dir}/roughness.ktx2`, { ...opt, colorSpace: THREE.NoColorSpace })
          : Promise.resolve(null),
      ]);
      return { albedo, normal, emissive, roughness };
    }
  }
  const loader = new THREE.TextureLoader();
  const suf = tag === "far" && meta.farMaps ? "_far" : (tag === "near" && tablet && meta.midMaps ? "_mittel" : "");
  const [albedo, normal, emissive] = await Promise.all([
    loader.loadAsync(`${dir}/albedo${suf}.png`),
    loader.loadAsync(`${dir}/normal${suf}.png`),
    meta.emissive ? loader.loadAsync(`${dir}/emissive.png`) : Promise.resolve(null),
  ]);
  // Rauheitskarte nur bei Figuren mit HQ-Bake laden (sonst 404-Rauschen im Netz-Log).
  let roughness: THREE.Texture | null = null;
  if (meta.roughness) {
    try {
      roughness = await loader.loadAsync(`${dir}/roughness${suf}.png`);
    } catch {
      roughness = null;
    }
  }
  return { albedo, normal, emissive, roughness };
}

/** K406-neu: Schatten-Tiefenmaterialien der VAT-Gegner. Die Fernstufe wirft
 *  nur fuer die 16 naechsten Instanzen (aShadowCast), die Nahstufe alle. */
const VAT_NEAR_SHADOW_DEPTH = new THREE.MeshDepthMaterial();
const VAT_FAR_SHADOW_DEPTH = (() => {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aShadowCast;\nvarying float vShadowCast;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShadowCast = aShadowCast;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vShadowCast;")
      .replace("void main() {", "void main() {\n  if (vShadowCast < 0.5) discard;");
  };
  m.customProgramCacheKey = () => "vat-far-shadow-cast";
  return m;
})();

async function loadVatClass(
  id: string,
  meta: FigureMeta,
  parent: THREE.Object3D,
  tag: "near" | "far",
  textures: VatTextures,
  capacity = 64,
  tablet = false,
  binOverride?: string,
  nameSuffix = "",
  sharedHolder?: VatSharedHolder,
  qbinBytes?: Uint8Array,
): Promise<VatClass> {
  const dir = `${BASE}/${id}`;
  const binName = binOverride ?? (tag === "near" ? (meta.near?.bin ?? "geo.bin") : (meta.far?.bin ?? "geo.bin"));
  let ab: ArrayBuffer;
  if (qbinBytes) {
    ab = qbinBytes.slice().buffer;
  } else if (tablet) {
    const qName = binName.replace(/\.bin$/, ".qbin");
    const qr = await fetch(`${dir}/${qName}`);
    if (qr.ok) {
      ab = await qr.arrayBuffer();
    } else {
      const r = await fetch(`${dir}/${binName}`);
      if (!r.ok) throw new Error(`${binName} ${r.status}`);
      ab = await r.arrayBuffer();
    }
  } else {
    ab = await fetch(`${dir}/${binName}`).then((r) => {
      if (!r.ok) throw new Error(`${binName} ${r.status}`);
      return r.arrayBuffer();
    });
  }
  // K355 Schritt 3: qbin lesen + VAT umrechnen im Worker; Ergebnis-Puffer
  // kommt uebertragen zurueck, hier entstehen nur Sichten (keine Kopie).
  const q = await qbinImWorker(ab, tablet);
  const { meta: qm, pos, nrm, uv, idx, vatData } = q;
  const quantized = qm.quantized;
  const rgbQuant = qm.rgbQuant;
  const nvert = qm.nvert;
  const nidx = qm.nidx;
  const nframes = qm.nframes;
  const vatMin = new THREE.Vector3(...qm.vatMin);
  const vatMax = new THREE.Vector3(...qm.vatMax);
  const vatW = qm.vatW;
  const vatStride = qm.vatStride;

  let fpMinX = Infinity, fpMaxX = -Infinity, fpMinZ = Infinity, fpMaxZ = -Infinity;
  for (let i = 0; i < nvert; i++) {
    const px = pos[i * 3], pz = pos[i * 3 + 2];
    if (px < fpMinX) fpMinX = px;
    if (px > fpMaxX) fpMaxX = px;
    if (pz < fpMinZ) fpMinZ = pz;
    if (pz > fpMaxZ) fpMaxZ = pz;
  }
  const footprint = Math.max(fpMaxX - fpMinX, fpMaxZ - fpMinZ);

  const geo = new THREE.BufferGeometry();
  let shared = sharedHolder?.geo ?? null;
  if (shared && shared.nvert === nvert && shared.nidx === nidx) {
    // Variante: gleiche Geometrie wie die Basis, nur eigene VAT-Textur.
    geo.setAttribute("position", shared.position);
    geo.setAttribute("normal", shared.normal);
    geo.setAttribute("uv", shared.uv);
    geo.setAttribute("aVatIndex", shared.vatIndex);
    geo.setIndex(shared.index);
  } else {
    const vatIndex = new Float32Array(nvert);
    for (let i = 0; i < nvert; i++) vatIndex[i] = i;
    shared = {
      nvert, nidx,
      position: new THREE.BufferAttribute(pos, 3),
      normal: new THREE.BufferAttribute(nrm, 3),
      uv: new THREE.BufferAttribute(uv, 2),
      vatIndex: new THREE.BufferAttribute(vatIndex, 1),
      index: new THREE.BufferAttribute(idx, 1),
    };
    if (sharedHolder) sharedHolder.geo = shared;
    geo.setAttribute("position", shared.position);
    geo.setAttribute("normal", shared.normal);
    geo.setAttribute("uv", shared.uv);
    geo.setAttribute("aVatIndex", shared.vatIndex);
    geo.setIndex(shared.index);
  }
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, meta.heightM * 0.5, 0), meta.heightM * 1.5);

  const vat = quantized
    ? new THREE.DataTexture(vatData as Uint8Array, vatW, vatStride * nframes * 2, THREE.RGBAFormat, THREE.UnsignedByteType)
    : new THREE.DataTexture(vatData as Uint16Array, vatW, vatStride * nframes * 2, THREE.RGBAFormat, THREE.HalfFloatType);
  vat.minFilter = THREE.NearestFilter;
  vat.magFilter = THREE.NearestFilter;
  vat.generateMipmaps = false;
  vat.flipY = false;
  vat.needsUpdate = true;
  vat.userData.lazy = true;

  // K120: Die Mittlere-Stufe (geo_mittel.qbin) hat ein eigenes Clip-Layout
  // (66 statt 54 Originalframes). Vorher liefen Mid-Gegner mit den Clips der
  // Fernstufe und griffen beim Angriff/Treffer/Tod in falsche Frames.
  const clipMeta = binOverride && meta.mid?.bin === binOverride ? meta.mid : meta;
  const clips = {
    walk: clipOf(clipMeta, "walk"),
    attack: clipOf(clipMeta, "attack"),
    hit: clipOf(clipMeta, "hit"),
    death: clipOf(clipMeta, "death"),
    death2: clipOf(clipMeta, "death2"),
    idle: (clipMeta as FigureMeta).clips?.idle ?? meta.clips?.idle,
  };
  const style = meta.style || "humanoid";
  const emergeDepth = style === "ghost" ? meta.heightM * 0.25 : style === "flyer" ? meta.heightM * 0.15 : meta.heightM * 1.05;
  const emergeScale = style === "ghost" ? 0.55 : style === "flyer" ? 0.85 : 1.0;
  const material = makeVatMaterial(textures, vat, clips, {
    tablet, far: tag === "far", quantized, vatMin, vatMax, vatW, vatStride, vatFrames: nframes,
    rimGain: figureRimGain(id),
    rimCap: figureRimCap(id),
    albedoTint: figureAlbedoTint(id),
    flugArt: istFlugArt(id) ? 1 : 0,
    glideFrame: istFlugArt(id) ? flugParams(id).glideFrame : 0,
    artId: id,
    heightM: meta.heightM,
  }, emergeDepth, emergeScale);
  material.userData.vatTexture = vat;
  const mesh = new THREE.InstancedMesh(geo, material, capacity);
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.name = `fig3d-${id}-${tag}${nameSuffix}`;
  mesh.userData.vatMeta = { quantized, vatMin, vatMax, vatW, vatStride, vatFrames: nframes, clips, emergeDepth, emergeScale };
  // K406-neu: Fernstufe werfen begrenzt (16 naechste) in die Laternenkarte,
  // Nahstufe alle. Layer 2 nur fuer die Laternenkarte; Layer 0 bleibt fuer
  // Kamera/Mond wie im Grundstand.
  const istFern = tag === "far";
  let shadowCast: THREE.InstancedBufferAttribute | null = null;
  if (istFern) {
    shadowCast = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    shadowCast.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aShadowCast", shadowCast);
  }
  mesh.castShadow = true;
  mesh.receiveShadow = !tablet;
  mesh.layers.enable(2);
  mesh.customDepthMaterial = istFern ? VAT_FAR_SHADOW_DEPTH : VAT_NEAR_SHADOW_DEPTH;
  const anim = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  anim.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aAnim", anim);
  const anim2 = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  anim2.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aAnim2", anim2);
  const emerge = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  emerge.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aEmerge", emerge);
  const dissolve = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  dissolve.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aDissolve", dissolve);
  const flugAttr = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  flugAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aFlug", flugAttr);
  const death = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  death.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aDeath", death);
  parent.add(mesh);
  let silhouette: THREE.InstancedMesh | undefined;
  const silGeo = buildSilhouetteGeometry(id);
  if (silGeo) {
    silGeo.setAttribute("aAnim", anim);
    silGeo.setAttribute("aEmerge", emerge);
    silGeo.setAttribute("aDissolve", dissolve);
    silhouette = new THREE.InstancedMesh(silGeo, makeSilhouetteMaterial(id, emergeDepth, emergeScale), capacity);
    silhouette.count = 0;
    silhouette.visible = false;
    silhouette.frustumCulled = false;
    silhouette.name = `fig3d-${id}-${tag}${nameSuffix}-sil`;
    parent.add(silhouette);
  }
  return {
    id, meta, mesh, silhouette, anim, anim2, emerge, dissolve, flugAttr, death, istFlug: istFlugArt(id), material, count: 0, tris: Math.floor(nidx / 3),
    clips, quantized, vatMin, vatMax, vatW, vatStride, vatFrames: nframes, footprint, minDist2: Infinity,
    istFern, shadowCast,
    hochgeladen: false,
  };
}

// --- Beleg-/Messhilfe (K182): VAT-Punkte exakt wie im Shader abtasten. ---
function halfToFloat(h: number): number {
  const s = (h & 0x8000) ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const f = h & 0x3ff;
  if (e === 0) return s * Math.pow(2, -14) * (f / 1024);
  if (e === 31) return f ? NaN : s * Infinity;
  return s * Math.pow(2, e - 15) * (1 + f / 1024);
}

function vatTexel(c: VatClass, x: number, y: number, out: [number, number, number]): void {
  const data = c.material.userData.vatTexture?.image?.data as Uint8Array | Uint16Array | undefined;
  if (!data) { out[0] = out[1] = out[2] = 0; return; }
  const idx = (y * c.vatW + x) * 4;
  if (c.quantized) {
    const q = data as Uint8Array;
    const mn = c.vatMin, mx = c.vatMax;
    out[0] = mn.x + (mx.x - mn.x) * (q[idx] / 255);
    out[1] = mn.y + (mx.y - mn.y) * (q[idx + 1] / 255);
    out[2] = mn.z + (mx.z - mn.z) * (q[idx + 2] / 255);
  } else {
    const q = data as Uint16Array;
    out[0] = halfToFloat(q[idx]);
    out[1] = halfToFloat(q[idx + 1]);
    out[2] = halfToFloat(q[idx + 2]);
  }
}

function vatPosRaw(c: VatClass, f: number, vertex: number, out: [number, number, number]): void {
  const idx = vertex;
  const w = c.vatW;
  const st = c.vatStride;
  const x = idx - Math.floor(idx / w) * w;
  const row = Math.floor(idx / w);
  const y = f * 2 * st + row;
  vatTexel(c, x, y, out);
}

function vatReadPosDebug(c: VatClass, frame: number, vertex: number, out: [number, number, number]): void {
  if (c.quantized) {
    const h = Math.max(0, Math.min(c.vatFrames - 1, frame * 0.5));
    const i0 = Math.floor(h);
    const i1 = Math.min(i0 + 1, Math.round(c.vatFrames) - 1);
    const a: [number, number, number] = [0, 0, 0];
    const b: [number, number, number] = [0, 0, 0];
    vatPosRaw(c, i0, vertex, a);
    vatPosRaw(c, i1, vertex, b);
    const t = h - i0;
    out[0] = a[0] + (b[0] - a[0]) * t;
    out[1] = a[1] + (b[1] - a[1]) * t;
    out[2] = a[2] + (b[2] - a[2]) * t;
  } else {
    vatPosRaw(c, Math.floor(frame + 0.5), vertex, out);
  }
}

/** K426: nur die y-Koordinate eines VAT-Punkts (fuer Todeshoehen-Tabellen).
 *  Gleiche Formel wie vatReadPosDebug/vatTexel, ohne Tupel/GC im inneren Loop. */
function vatReadY(c: VatClass, frame: number, vertex: number): number {
  const data = c.material.userData.vatTexture?.image?.data as Uint8Array | Uint16Array | undefined;
  if (!data) return 0;
  const w = c.vatW;
  const row = (vertex / w) | 0;
  const x = vertex - row * w;
  const st = c.vatStride;
  if (c.quantized) {
    const q = data as Uint8Array;
    const h = Math.max(0, Math.min(c.vatFrames - 1, frame * 0.5));
    const i0 = Math.floor(h);
    const i1 = Math.min(i0 + 1, Math.round(c.vatFrames) - 1);
    const t = h - i0;
    const mn = c.vatMin.y, mx = c.vatMax.y;
    const span = mx - mn;
    const a = mn + span * (q[((i0 * 2 * st + row) * w + x) * 4 + 1] / 255);
    const b = mn + span * (q[((i1 * 2 * st + row) * w + x) * 4 + 1] / 255);
    return a + (b - a) * t;
  }
  const q = data as Uint16Array;
  const f = Math.floor(frame + 0.5);
  return halfToFloat(q[((f * 2 * st + row) * w + x) * 4 + 1]);
}

function vatClipFramesDebug(c: VatClass, mode: number, modeT: number): [number, number, number] {
  let frame: number, last: number;
  let loop = false;
  let loopStart = c.clips.walk[0];
  const cs = c.clips;
  if (mode < 0.5) {
    const p = modeT - Math.floor(modeT);
    frame = cs.walk[0] + p * cs.walk[1];
    last = cs.walk[0] + cs.walk[1] - 1;
    loop = true;
    loopStart = cs.walk[0];
  } else if (mode < 1.5) {
    const p = Math.max(0, Math.min(1, modeT));
    frame = cs.attack[0] + p * (cs.attack[1] - 1);
    last = cs.attack[0] + cs.attack[1] - 1;
  } else if (mode < 2.5) {
    const p = Math.max(0, Math.min(1, modeT));
    frame = cs.hit[0] + p * (cs.hit[1] - 1);
    last = cs.hit[0] + cs.hit[1] - 1;
  } else if (mode < 3.5) {
    const p = Math.max(0, Math.min(1, modeT));
    frame = cs.death[0] + p * (cs.death[1] - 1);
    last = cs.death[0] + cs.death[1] - 1;
  } else if (mode < 4.5) {
    const p = Math.max(0, Math.min(1, modeT));
    frame = cs.death2[0] + p * (cs.death2[1] - 1);
    last = cs.death2[0] + cs.death2[1] - 1;
  } else {
    if (cs.idle) {
      const p = modeT - Math.floor(modeT);
      frame = cs.idle[0] + p * cs.idle[1];
      last = cs.idle[0] + cs.idle[1] - 1;
      loop = true;
      loopStart = cs.idle[0];
    } else {
      frame = cs.walk[0] + 0.55 * (cs.walk[1] - 1);
      last = cs.walk[0] + cs.walk[1] - 1;
    }
  }
  const f0 = Math.floor(frame);
  let f1 = f0 + 1;
  if (loop) {
    if (f1 > last) f1 = loopStart;
  } else {
    f1 = Math.min(f1, last);
  }
  return [f0, f1, frame - f0];
}

export interface VatDebugInstance {
  x: number; y: number; z: number; yaw: number; scaleX: number; scaleY: number; scaleZ: number;
  phase: number; mode: number; modeT: number; hit: number;
  phase2: number; mode2: number; modeT2: number; mix2: number; emerge: number; dissolve: number; death: number;
  /** K205/K206: Flug-Neigung (Roll/Pitch) und Gleitgewicht. */
  roll?: number; pitch?: number; glide?: number;
}

export class Figure3DLayer {
  readonly group = new THREE.Group();
  private sortCamX = 0;
  private sortCamZ = 0;
  private classes = new Map<number, VatClass>();
  private nearClasses = new Map<number, VatClass>();
  private allCache: VatClass[] = [];
  private allCacheSize = -1;
  private cullCamera: THREE.Camera | null = null;
  private uploadCtx: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera } | null = null;
  private uploadQueue = new Set<VatClass>();
  private geladen = new Set<string>();
  private ladend = new Map<string, Promise<void>>();
  private restOffen = new Set<string>();
  private restGestartet = new Set<string>();
  private patchHaken: (() => void) | null = null;
  private warmHalten: THREE.Object3D[] = [];
  private texturesById = new Map<string, VatTextures>();
  private sharedNear = new Map<string, VatSharedHolder>();
  private sharedFar = new Map<string, VatSharedHolder>();
  private extraIdx = new Map<string, number>();
  private manifestReady: Promise<void> = Promise.resolve();
  private manifestFehler: string | null = null;
  private readyDone = false;
  private unbereitGemeldet = new Set<string>();
  /** Zaehler: Gegner erschien, bevor seine Klasse bereit war (Protokoll/Test). */
  unbereitFehler = 0;
  /** Einmalige Protokollzeile je nicht bereiter Klasse. */
  private meldeUnbereit(id: string): void {
    if (this.unbereitGemeldet.has(id)) return;
    this.unbereitGemeldet.add(id);
    this.unbereitFehler++;
    console.error(`[figures3d] Gegner nicht bereit: ${id} (Ersatzkasse gleicher Groesse)`);
  }
  private holder(map: Map<string, VatSharedHolder>, id: string): VatSharedHolder {
    let h = map.get(id);
    if (!h) { h = { geo: null }; map.set(id, h); }
    return h;
  }

  setCullCamera(camera: THREE.Camera): void { this.cullCamera = camera; }

  /** STRUKTUR L2: Zugang fuer gestaffeltes Hochladen (Schlange, 3 ms im Spiel). */
  setUploadContext(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    this.uploadCtx = { renderer, scene, camera };
    for (const c of this.allClasses()) if (c.count > 0) this.queueNetz(c);
  }

  /** Gewuenschte Netzstufe noch nicht auf der Grafikkarte: anstellen und solange
   *  eine fertige Stufe desselben Gegners zeichnen, nie gar nichts. */
  private zeichenbar(c: VatClass, far: VatClass, type: number): VatClass {
    if (c.hochgeladen) return c;
    this.queueNetz(c);
    if (far.hochgeladen) return far;
    const near = this.nearClasses.get(type);
    if (near?.hochgeladen) return near;
    for (const l of [this.variantFar.get(type), this.variantNear.get(type)]) {
      if (l) for (const k of l) if (k.hochgeladen) return k;
    }
    return c;
  }

  private queueNetz(c: VatClass): void {
    if (c.hochgeladen || this.uploadQueue.has(c)) return;
    if (!this.uploadCtx) { c.hochgeladen = true; return; }
    this.uploadQueue.add(c);
    const geo = c.mesh.geometry;
    let bytes = c.mesh.instanceMatrix?.array?.byteLength ?? 0;
    for (const a of Object.values(geo.attributes)) bytes += (a as THREE.BufferAttribute).array?.byteLength ?? 0;
    bytes += geo.index?.array?.byteLength ?? 0;
    const ctx = this.uploadCtx;
    void hochladenNetz(ctx.renderer, ctx.scene, ctx.camera, c.mesh, c.mesh.name, bytes)
      .catch((e) => console.warn("[figures3d] Netz-Upload:", c.mesh.name, e))
      .finally(() => {
        c.hochgeladen = true;
        this.uploadQueue.delete(c);
      });
  }
  private variantNear = new Map<number, VatClass[]>();
  private variantFar = new Map<number, VatClass[]>();
  private byId = new Map<string, VatClass>();
  private nearSelected = new Uint8Array(1024);
  private nearList = new Int32Array(40);
  private nearDist = new Float32Array(40);
  readonly shadows: THREE.InstancedMesh;
  private shadowCount = 0;
  private readyPromise: Promise<{ loaded: string[]; failed: string[] }>;
  private manifest: Record<string, FigureMeta> | null = null;
  private override: FigureInstanceOverride[] | null = null;
  private overrideAdditive = false;
  private scratchMat = new THREE.Matrix4();
  private scratchPos = new THREE.Vector3();
  private todFx: TodImpactLayer;
  private dyingState = new Map<number, { h0: number; h0Body?: number; prevAge: number; impacted: boolean }>();
  private dyingSeen = new Set<number>();
  // K417: je sterbender Figur einmal gewaehlte Klasse/Variante + Pose sichern.
  private dyingLook = new Map<number, {
    c: VatClass; mode: number; phase: number; yaw: number; size: number;
    prevMode: number; prevModeT: number;
  }>();
  private dyingLookSeen = new Set<number>();
  private scratchQuat = new THREE.Quaternion();
  private scratchQuat2 = new THREE.Quaternion();
  private scratchScale = new THREE.Vector3();
  private yAxis = new THREE.Vector3(0, 1, 0);
  private xAxis = new THREE.Vector3(1, 0, 0);
  private zAxis = new THREE.Vector3(0, 0, 1);
  private shadowMat = new THREE.Matrix4();
  private shadowPos = new THREE.Vector3();
  private shadowQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  private shadowScale = new THREE.Vector3();
  private lanternX = 0;
  private lanternZ = 0;
  private shadowCand: Array<{ c: VatClass; idx: number; d2: number }> = [];
  private lastTime = 0;
  private lastDt = 0;
  private groundSm = new WeakMap<VatClass, Float32Array>();
  private debugTime = 0;
  private readonly tablet: boolean;
  // K24: Stabiler Zustand je Sim-Slot (Seed, Phase aus Weg, Drehwinkel,
  // Rueckstoss, Angriff). Vorher haing Phase/Variante an x/z und Tempo.
  private slotInit = new Uint8Array(1024);
  private slotType = new Int16Array(1024);
  private slotSeed = new Float32Array(1024);
  private slotPhase = new Float32Array(1024);
  private slotYaw = new Float32Array(1024);
  private slotLastX = new Float32Array(1024);
  private slotLastZ = new Float32Array(1024);
  private slotLastHit = new Float32Array(1024);
  private slotKnockX = new Float32Array(1024);
  private slotKnockZ = new Float32Array(1024);
  private slotKnockAge = new Float32Array(1024);
  /** K418: zuletzt gezeichnete Position je Sim-Slot (inkl. Rueckstoss). */
  readonly slotDrawX = new Float32Array(1024);
  readonly slotDrawY = new Float32Array(1024);
  readonly slotDrawZ = new Float32Array(1024);
  /** K341-FUND: gezeichnete Koerpermitte (inkl. Wurzelbewegung/Ausfallschritt). */
  readonly slotDrawnX = new Float32Array(1024);
  readonly slotDrawnZ = new Float32Array(1024);
  /** K341-FUND: Zeit, die ein lebender Gegner zu nah am Helden gezeichnet wird. */
  private slotInHeldT = new Float32Array(1024);
  private gegnerInHeldListe: string[] = [];
  /** K341-FUND: Waechter-Meldungen fuer __lf3d.beweis().maengel. */
  gegnerInHeldMeldungen(): string[] { return this.gegnerInHeldListe; }
  private slotAttackT = new Float32Array(1024);
  private slotAttackCd = new Float32Array(1024);
  /** K315: zuletzt gespielter Sim-Angriff (angriffStart) je Slot. */
  private slotAttackStart = new Float32Array(1024).fill(ANGRIFF_KEIN);
  /** K315: durch Treffer unterbrochener Angriff (wird nicht fortgesetzt). */
  private slotInterruptedStart = new Float32Array(1024).fill(ANGRIFF_KEIN);
  private slotDeath2 = new Uint8Array(1024);
  // K182: Clip-Zustand je Slot (eigene Zeiten, Ueberblendung, Lauern, Groesse).
  private slotMode = new Uint8Array(1024);
  private slotModeT = new Float32Array(1024);
  private slotPrevMode = new Int8Array(1024).fill(-1);
  private slotPrevPhase = new Float32Array(1024);
  private slotPrevModeT = new Float32Array(1024);
  /** K461: zuletzt angezeigte Clip-Zeit je Slot (erster Ueberblendframe = kein Sprung). */
  private slotFramePhase = new Float32Array(1024);
  private slotFrameModeT = new Float32Array(1024);
  private slotBlendT = new Float32Array(1024);
  private slotBlendDur = new Float32Array(1024);
  private slotLurk = new Uint8Array(1024);
  private slotSize = new Float32Array(1024).fill(1);
  /** K523: Neigung (rad), Gangart, schwerer Treffer/Fangschritt je Slot. */
  private slotTilt = new Float32Array(1024);
  private slotGait = new Uint8Array(1024);
  private slotHeavy = new Uint8Array(1024);
  private slotStaggerT = new Float32Array(1024);
  private slotCatchT = new Float32Array(1024);
  private scratchTiltQuat = new THREE.Quaternion();
  private slotBlendNear = new Uint8Array(1024);
  /** K205/K206: Flugzustand je Slot (Neigung, Gleiten, Hoehenversatz). */
  private slotBank = new Float32Array(1024);
  private slotPitch = new Float32Array(1024);
  private slotGlide = new Float32Array(1024);
  private slotYOff = new Float32Array(1024);
  private slotYawRate = new Float32Array(1024);
  /** STRUKTUR K337: Beweiszaehler - Schlagfenster je Slot erreicht / Tod gezaehlt. */
  private slotStrikeSeen = new Uint8Array(1024);
  private dyingClipSeen = new Set<number>();
  private slotMaxInit = 0;
  private animMeta: Record<string, FigureAnimMeta> = {};
  enabled = true;
  shadowsEnabled = true;

  constructor(scene: THREE.Scene, tablet = false, extraIds: string[] = []) {
    const tabletMode = tablet;
    this.tablet = tablet;
    this.group.name = "figures3d";
    // K149: kein groupOrder -1 — die Sky-Dome (Gruppe camera-rig, groupOrder 0,
    // renderOrder -1000) wuerde sonst NACH den Gegnern gezeichnet und deren
    // Farbe mit der Horizontfarbe ueberdecken (einfarbige Silhouetten). Die
    // Gegner bekommen stattdessen negative mesh.renderOrder (-N..-1): nach dem
    // Himmel (-1000), vor dem Boden (0), vorn->hinten fuer LRZ.
    scene.add(this.group);
    this.todFx = new TodImpactLayer();
    scene.add(this.todFx.group);
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    this.shadows = new THREE.InstancedMesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ map: makeFigureShadowTexture(), transparent: true, depthWrite: false }),
      64,
    );
    this.shadows.count = 0;
    this.shadows.visible = false;
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    this.shadows.name = "figures3d-shadows";
    scene.add(this.shadows);
    for (let i = 0; i < extraIds.length; i++) this.extraIdx.set(extraIds[i], ENEMY_LIST.length + i);
    this.manifestReady = (async () => {
      try {
        const r = await fetch(`${BASE}/manifest.json`);
        if (!r.ok) throw new Error(`manifest ${r.status}`);
        this.manifest = (await r.json()) as Record<string, FigureMeta>;
      } catch (e) {
        this.manifestFehler = `manifest: ${(e as Error).message}`;
        return;
      }
      try {
        const am = await fetch(`${BASE}/anim-meta.json`);
        if (am.ok) this.animMeta = (await am.json()) as Record<string, FigureAnimMeta>;
      } catch { /* Fallback auf Manifest/Standardwerte */ }
    })();
    this.readyPromise = (async () => {
      const loaded: string[] = [];
      const failed: string[] = [];
      await this.manifestReady;
      if (this.manifestFehler || !this.manifest) {
        failed.push(this.manifestFehler ?? "manifest fehlt");
        this.readyDone = true;
        return { loaded, failed };
      }
      // Startpaket: nur die Gegner der ersten 90 s laut Wellendaten, plus
      // ausdrueckliche Zusatzklassen (?figextras=...). Alles andere laedt
      // spaeter sicher(id) rechtzeitig vor dem ersten Auftritt.
      const startGegner = startIds(ladePlan()).gegner;
      const zuLaden = [...new Set([...startGegner, ...extraIds])];
      const startSet = new Set(startGegner);
      await Promise.all(zuLaden.map(async (id) => {
        try {
          if (tabletMode && startSet.has(id) && this.nutztStartPaket(id) && !extraIds.includes(id)) await this.sicherStart(id);
          else await this.sicher(id);
          loaded.push(id);
        } catch (err) {
          failed.push(`${id}: ${(err as Error).message}`);
        }
      }));
      this.readyDone = true;
      return { loaded, failed };
    })();
    void this.readyPromise.catch(() => {});
  }

  private idxFuer(id: string): number | undefined {
    const i = ENEMY_LIST.findIndex((e) => e.id === id);
    if (i >= 0) return i;
    return this.extraIdx.get(id);
  }

  /** STRUKTUR L4: eine Gegnerklasse einzeln laden (beide Netzstufen + Texturen,
   *  compileAsync, einmal verdeckt gezeichnet) und erst dann bereit melden. */
  sicher(id: string): Promise<void> {
    if (this.geladen.has(id)) return Promise.resolve();
    const alt = this.ladend.get(id);
    if (alt) return alt;
    const p = (async () => {
      await this.manifestReady;
      if (!this.manifest) throw new Error("manifest fehlt");
      const idx = this.idxFuer(id);
      if (idx === undefined) throw new Error(`unbekannte Figur ${id}`);
      const meta = this.manifest[id];
      if (!meta || meta.hero) throw new Error(`keine Gegnerklasse ${id}`);
      await this.ladeKlasse(id, idx, meta);
      this.geladen.add(id);
    })();
    this.ladend.set(id, p);
    void p.catch(() => { if (this.ladend.get(id) === p) this.ladend.delete(id); });
    return p;
  }

  private klassenFuer(id: string): VatClass[] {
    const idx = this.idxFuer(id);
    if (idx === undefined) return [];
    const out: VatClass[] = [];
    const far = this.classes.get(idx); if (far) out.push(far);
    const near = this.nearClasses.get(idx); if (near) out.push(near);
    const vn = this.variantNear.get(idx); if (vn) out.push(...vn);
    const vf = this.variantFar.get(idx); if (vf) out.push(...vf);
    return out;
  }

  /** STRUKTUR L4: ist die Klasse vollstaendig bereit (geladen + hochgeladen)? */
  bereit(id: string): boolean {
    if (!this.geladen.has(id)) return false;
    const idx = this.idxFuer(id);
    if (idx === undefined) return false;
    const far = this.classes.get(idx);
    return !!far && far.hochgeladen;
  }

  /** Naechste bereite Klasse gleicher Groesse (Ersatz fuer nicht bereite Gegner). */
  private fallbackVat(type: number): VatClass | null {
    const id = ENEMY_LIST[type]?.id;
    const zielH = (id && this.manifest?.[id]?.heightM) || 1.2;
    let best: VatClass | null = null;
    let bestD = Infinity;
    for (const c of this.classes.values()) {
      const d = Math.abs(c.meta.heightM - zielH);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  /** K369: Haken, der die Held-Licht-Patches (heroLight) vor dem Kompilieren
   *  anwendet, damit kein Programm nach dem Start neu entsteht. */
  setzePatchHaken(fn: (() => void) | null): void { this.patchHaken = fn; }

  /** K369: alle Tablet-VAT-Programmarten (fern/nah x Emissive) einmal vor dem
   *  Start verlinken und verdeckt zeichnen; spaetere Gegnerklassen teilen sie.
   *  K352: im PC-Profil dieselben PBR-VAT-Arten (nah, unquantisiert,
   *  Normal/Rauheit, Emissive an/aus) vorwaermen. */
  async waermeShaderVarianten(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    patchen: () => void,
  ): Promise<void> {
    if (!this.uploadCtx) return;
    const dummyTex = (): THREE.DataTexture => {
      const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
      t.needsUpdate = true;
      return t;
    };
    const clips: { walk: [number, number]; attack: [number, number]; hit: [number, number]; death: [number, number]; death2: [number, number]; idle: [number, number] } = {
      walk: [0, 1], attack: [0, 1], hit: [0, 1], death: [0, 1], death2: [0, 1], idle: [0, 1],
    };
    const objekte: THREE.Object3D[] = [];
    const varianten: Array<{ far: boolean; em: boolean; tablet: boolean; quantized: boolean }> = [];
    if (this.tablet) {
      for (const far of [true, false]) for (const em of [false, true]) varianten.push({ far, em, tablet: true, quantized: true });
    } else {
      // PC: unquantisierte Rohdaten (geo_near.bin), Normal- und Rauheitskarte
      // vorhanden; nur Emissive-Karte unterscheidet die Gegnerklassen.
      for (const em of [false, true]) varianten.push({ far: false, em, tablet: false, quantized: false });
    }
    for (const v of varianten) {
      const { far, em, tablet, quantized } = v;
      {
        const vat = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
        vat.needsUpdate = true;
        const tex: VatTextures = {
          albedo: dummyTex(),
          normal: tablet ? null : dummyTex(),
          emissive: em ? dummyTex() : null,
          roughness: tablet ? null : dummyTex(),
        };
        const mat = makeVatMaterial(tex, vat, clips, {
          tablet, far, quantized,
          vatMin: new THREE.Vector3(0, 0, 0), vatMax: new THREE.Vector3(1, 1, 1),
          vatW: 1, vatStride: 1, vatFrames: 1,
        }, 1, 1);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, 1, 0, 1, 0, 0]), 3));
        geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
        geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 0]), 2));
        geo.setAttribute("aVatIndex", new THREE.BufferAttribute(new Float32Array([0, 0, 0]), 1));
        geo.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1));
        geo.setAttribute("aAnim", new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
        geo.setAttribute("aAnim2", new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
        geo.setAttribute("aEmerge", new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
        geo.setAttribute("aDissolve", new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
        geo.setAttribute("aFlug", new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
        geo.setAttribute("aDeath", new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
        const mesh = new THREE.InstancedMesh(geo, mat, 1);
        mesh.name = tablet ? `fig3d-warm-${em ? "e" : "o"}-${far ? "far" : "near"}` : `fig3d-warm-pc-${em ? "e" : "o"}`;
        mesh.count = 1;
        mesh.visible = true;
        mesh.frustumCulled = false;
        mesh.setMatrixAt(0, new THREE.Matrix4());
        mesh.setColorAt(0, new THREE.Color(1, 1, 1));
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        // K352: in die Gegnergruppe (figures3d), damit verdeckung/scanEnemies
        // den k8-Fade-Patch auch auf die Warm-Varianten legt.
        if (this.tablet) scene.add(mesh); else this.group.add(mesh);
        objekte.push(mesh);
      }
    }
    for (let versuch = 0; versuch < 31; versuch++) {
      const alle = objekte.every((o) => ((o as THREE.Mesh).material as THREE.Material & { userData?: { lfHeroDimPatched?: boolean } })?.userData?.lfHeroDimPatched === true);
      if (alle) break;
      try { patchen(); } catch { break; }
    }
    try {
      await waermeShaderObjekte(renderer, scene, camera, objekte);
    } catch { /* Waerme-Frame holt den Rest */ }
    // Materialien am Leben halten, damit die Programme im Cache bleiben.
    for (const o of objekte) o.parent?.remove(o);
    this.warmHalten.push(...objekte);
  }

  /** K355: Startpakete gibt es nur fuer die Startgruppe des vollen Spiels. */
  nutztStartPaket(id: string): boolean {
    return id === "skeleton" || id === "bat";
  }

  /** K355: Startgegner im Tablet-Profil nur mit ferner Netzstufe + Farbkarte. */
  sicherStart(id: string): Promise<void> {
    if (this.geladen.has(id)) return Promise.resolve();
    const alt = this.ladend.get(id);
    if (alt) return alt;
    const p = (async () => {
      await this.manifestReady;
      if (!this.manifest) throw new Error("manifest fehlt");
      const idx = this.idxFuer(id);
      if (idx === undefined) throw new Error(`unbekannte Figur ${id}`);
      const meta = this.manifest[id];
      if (!meta || meta.hero) throw new Error(`keine Gegnerklasse ${id}`);
      // PC laedt immer alles auf einmal. Der Rest-Schritt gehoert NUR zum Tablet: auf dem
      // PC ueberschrieb er die fertige Nahstufe, nahe Gegner waren unsichtbar (nur Schatten).
      if (!this.tablet || !this.nutztStartPaket(id)) {
        await this.ladeKlasse(id, idx, meta);
        this.geladen.add(id);
        return;
      }
      await this.ladeKlasseStart(id, idx, meta);
      this.geladen.add(id);
      this.restOffen.add(id);
    })();
    this.ladend.set(id, p);
    void p.catch(() => { if (this.ladend.get(id) === p) this.ladend.delete(id); });
    return p;
  }

  /** K355: nahe Stufe, Varianten und Restkarten der Startgegner nach startBereit. */
  ladeNachStart(): void {
    for (const id of [...this.restOffen]) {
      if (this.restGestartet.has(id)) continue;
      this.restGestartet.add(id);
      void this.sicherRest(id).catch((e: unknown) => console.warn("[laden] Rest", id, e));
    }
  }

  private async sicherRest(id: string): Promise<void> {
    if (!this.restOffen.has(id)) return;
    if (!this.manifest) return;
    const idx = this.idxFuer(id);
    const meta = this.manifest[id];
    if (idx === undefined || !meta) return;
    await this.ladeKlasseRest(id, idx, meta);
    this.restOffen.delete(id);
  }

  private async ladeKlasseStart(id: string, idx: number, meta: FigureMeta): Promise<void> {
    if (!this.tablet) {
      await this.ladeKlasse(id, idx, meta);
      return;
    }
    if (!meta.anim && this.animMeta[id]) meta.anim = this.animMeta[id];
    const astc = astcUploadSupported();
    const pak = await ladePak(pakUrl(id, "start", astc));
    const farBin = meta.far?.bin ?? "geo_far.bin";
    const farQ = farBin.replace(/\.bin$/, ".qbin");
    const farBytes = pak.get(farQ) ?? pak.get("geo_far.qbin");
    if (!farBytes) throw new Error(`${id}: ${farQ} fehlt im Startpaket`);
    let tex: VatTextures;
    if (astc) {
      const albBytes = pak.get("albedo.ktx2");
      const albedo = albBytes ? await ktx2TexturAusBytes(albBytes, { colorSpace: THREE.NoColorSpace, anisotropy: 1 }) : null;
      if (!albedo) throw new Error(`${id}: albedo.ktx2 fehlt im Startpaket`);
      tex = { albedo, normal: null, emissive: null, roughness: null };
    } else {
      const albBytes = pak.get("albedo_mittel.png");
      if (!albBytes) throw new Error(`${id}: albedo_mittel.png fehlt im Startpaket`);
      tex = { albedo: await texturAusPngBytes(albBytes), normal: null, emissive: null, roughness: null };
    }
    this.texturesById.set(id, tex);
    const far = await loadVatClass(id, meta, this.group, "far", tex, 64, true, undefined, "", this.holder(this.sharedFar, id), farBytes);
    this.classes.set(idx, far);
    this.byId.set(id, far);
    this.finalisiereVatMesh(far.mesh);
    await this.bereiteVor([far]);
  }

  private async ladeKlasseRest(id: string, idx: number, meta: FigureMeta): Promise<void> {
    if (!meta.anim && this.animMeta[id]) meta.anim = this.animMeta[id];
    const astc = astcUploadSupported();
    const pak = await ladePak(pakUrl(id, "rest", astc));
    const baseTex = this.texturesById.get(id) ?? { albedo: null as unknown as THREE.Texture, normal: null, emissive: null, roughness: null };
    let texNear = baseTex;
    if (!astc) {
      const [normal, roughness] = await Promise.all([
        pak.get("normal_mittel.png") ? texturAusPngBytes(pak.get("normal_mittel.png")!) : Promise.resolve(null),
        pak.get("roughness_mittel.png") ? texturAusPngBytes(pak.get("roughness_mittel.png")!) : Promise.resolve(null),
      ]);
      texNear = { albedo: baseTex.albedo, normal, emissive: null, roughness };
    }
    const klassen: VatClass[] = [];
    const midBin = this.tablet && meta.mid?.bin ? meta.mid.bin : undefined;
    const nearQ = (midBin ?? meta.near?.bin ?? "geo.bin").replace(/\.bin$/, ".qbin");
    const nearBytes = pak.get(nearQ) ?? pak.get("geo_mittel.qbin");
    if (nearBytes) {
      const near = await loadVatClass(id, meta, this.group, "near", texNear, 64, true, midBin, "", this.holder(this.sharedNear, id), nearBytes);
      this.nearClasses.set(idx, near);
      klassen.push(near);
    }
    if (meta.variants && meta.variants.length > 0) {
      const vFar: VatClass[] = [];
      for (let vi = 0; vi < meta.variants.length; vi++) {
        const v = meta.variants[vi];
        const vQ = v.farBin.replace(/\.bin$/, ".qbin");
        const vBytes = pak.get(vQ);
        if (!vBytes) continue;
        const vf = await loadVatClass(id, meta, this.group, "far", baseTex, 64, true, v.farBin, `-v${vi + 1}`, this.holder(this.sharedFar, id), vBytes);
        vFar.push(vf); klassen.push(vf);
      }
      if (vFar.length > 0) this.variantFar.set(idx, vFar);
    }
    for (const c of klassen) this.finalisiereVatMesh(c.mesh);
    if (klassen.length > 0) await this.bereiteVor(klassen);
  }

  private async ladeKlasse(id: string, idx: number, meta: FigureMeta): Promise<void> {
    const e = { id };
    const tabletMode = this.tablet;
    if (!meta.anim && this.animMeta[e.id]) meta.anim = this.animMeta[e.id];
    const texNear = await loadVatTextures(`${BASE}/${id}`, meta, "near", tabletMode);
    this.texturesById.set(id, texNear);
    // Tablet-KTX2 ist fuer Nah und Fern dieselbe Karte -> nicht doppelt laden.
    const texFar = tabletMode ? texNear : (meta.farMaps ? await loadVatTextures(`${BASE}/${id}`, meta, "far", tabletMode) : texNear);
    const klassen: VatClass[] = [];
    const far = await loadVatClass(id, meta, this.group, "far", texFar, 64, tabletMode, undefined, "", this.holder(this.sharedFar, id));
    this.classes.set(idx, far);
    this.byId.set(id, far);
    klassen.push(far);
    if (meta.near) {
      // Tablet: mittlere Stufe (~2500 Tris) unter 6 m statt der 8160er-Nahstufe
      // (K47: Dreiecksbudget bei 50+ Gegnern; Paketgroesse).
      const nearBin = tabletMode && meta.mid?.bin ? meta.mid.bin : undefined;
      const near = await loadVatClass(e.id, meta, this.group, "near", texNear, 64, tabletMode, nearBin, "", this.holder(this.sharedNear, id));
      this.nearClasses.set(idx, near);
      klassen.push(near);
    }
    if (meta.variants && meta.variants.length > 0) {
      const vNear: VatClass[] = [];
      const vFar: VatClass[] = [];
      for (let vi = 0; vi < meta.variants.length; vi++) {
        const v = meta.variants[vi];
        const vf = await loadVatClass(id, meta, this.group, "far", texFar, 64, tabletMode, v.farBin, `-v${vi + 1}`, this.holder(this.sharedFar, id));
        vFar.push(vf); klassen.push(vf);
        // Tablet: nur die Fern-Varianten laden (spart ~14 MB qbin);
        // die naechsten 4 laufen ueber das normale Nah-Modell.
        if (!tabletMode) {
          const vn = await loadVatClass(id, meta, this.group, "near", texNear, 64, tabletMode, v.nearBin, `-v${vi + 1}`, this.holder(this.sharedNear, id));
          vNear.push(vn); klassen.push(vn);
        }
      }
      if (vNear.length > 0) this.variantNear.set(idx, vNear);
      this.variantFar.set(idx, vFar);
    }
    // Material/Farben zuerst festlegen, damit compileAsync und die verdeckte
    // Zeichnung schon das endgueltige Programm (inkl. Instanzfarbe) backen.
    for (const c of klassen) this.finalisiereVatMesh(c.mesh);
    // K426 R2: Todeshoehen-Tabellen der Flieger schon beim Laden bauen
    // (erster Tod kostete sonst 50-100 ms im Spiel; PC 180 s Luecken 40-82 s).
    if (meta.style === "flyer") {
      for (const c of klassen) {
        if (c.meta.style !== "flyer") continue;
        this.deathMinLocalY(c, 3, 0);
        this.deathMinLocalY(c, 4, 0);
        if (c.istFlug) {
          this.deathMeanLocalY(c, 3, 0);
          this.deathMeanLocalY(c, 4, 0);
        }
      }
    }
    await this.bereiteVor(klassen);
  }

  /** compileAsync fuer die neuen Materialien, danach jedes Netz einmal
   *  verdeckt zeichnen (ueber die Upload-Schlange). */
  private async bereiteVor(klassen: VatClass[]): Promise<void> {
    if (!this.uploadCtx) {
      for (const c of klassen) c.hochgeladen = true;
      return;
    }
    const { renderer, scene, camera } = this.uploadCtx;
    // K369: Held-Licht-Patch (heroLight) vor dem Kompilieren anwenden, sonst
    // aendert sich der Programm-Schluessel nach dem Start und linkt neu.
    // NUR Tablet: auf dem PC wurden so vorgewaermte Netze danach nie gezeichnet
    // (26.12., gemessen: 543 statt 2687 helle Bildpunkte, Gegner = nur Schatten).
    if (this.patchHaken && this.tablet) {
      const braucht = (): boolean => klassen.some((c) => {
        const m = c.mesh.material as THREE.Material & { userData?: { lfHeroDimPatched?: boolean } };
        return m?.userData?.lfHeroDimPatched !== true;
      });
      for (let versuch = 0; versuch < 31 && braucht(); versuch++) {
        try { this.patchHaken(); } catch { break; }
      }
    }
    // Texturen (VAT + Karten) zuerst als eigene Stuecke in die Schlange,
    // danach je Klasse kompilieren + verdeckt zeichnen (3 ms Budget im Spiel).
    const texturen = new Map<THREE.Texture, string>();
    const sammleTexturen = (mat: unknown, basis: string): void => {
      const m = mat as Record<string, unknown>;
      const vat = (m.userData as { vatTexture?: THREE.Texture } | undefined)?.vatTexture;
      if (vat?.isTexture) texturen.set(vat, `${basis}:vat`);
      for (const k of ["map", "normalMap", "emissiveMap", "roughnessMap", "metalnessMap", "aoMap"]) {
        const t = m[k] as THREE.Texture | undefined;
        if (t?.isTexture) texturen.set(t, `${basis}:${k}`);
      }
    };
    for (const c of klassen) {
      if (!c.hochgeladen) sammleTexturen(c.material, c.mesh.name);
    }
    const texTasks: Promise<void>[] = [];
    for (const [tex, name] of texturen) {
      texTasks.push(hochladenTextur(renderer, tex, name, texturBytes(tex)).catch(() => {}));
    }
    const tasks: Promise<void>[] = [];
    for (const c of klassen) {
      if (c.hochgeladen) continue;
      const geo = c.mesh.geometry;
      let bytes = c.mesh.instanceMatrix?.array?.byteLength ?? 0;
      for (const a of Object.values(geo.attributes)) bytes += (a as THREE.BufferAttribute).array?.byteLength ?? 0;
      bytes += geo.index?.array?.byteLength ?? 0;
      tasks.push(hochladenObjekt(renderer, scene, camera, c.mesh, [c.material], c.mesh.name, bytes).then(
        () => { c.hochgeladen = true; },
        (e) => { c.hochgeladen = true; console.warn("[figures3d] Netz-Upload:", c.mesh.name, e); },
      ));
    }
    const alle = [...texTasks, ...tasks];
    if (alle.length > 0) await hochladen.warteAuf(alle);
  }

  private finalisiereVatMesh(mesh: THREE.InstancedMesh): void {
    if (mesh.userData.lfTweaked) return;
    mesh.userData.lfTweaked = true;
    const m = mesh.material as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
    const matType = m as unknown as { isMeshStandardMaterial?: boolean; isMeshLambertMaterial?: boolean };
    if (m && (matType.isMeshStandardMaterial || matType.isMeshLambertMaterial)) {
      m.color.multiply(new THREE.Color(0.90, 0.88, 0.84));
      m.emissiveIntensity = Math.min(m.emissiveIntensity, 0.2);
      m.needsUpdate = true;
    }
    if (!this.tablet) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    const n = Math.min(1024, mesh.instanceMatrix.count);
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const h1 = Math.abs(Math.sin((i + 1) * 12.9898) * 43758.5453) % 1;
      const h2 = Math.abs(Math.sin((i + 1) * 78.233) * 12543.123) % 1;
      const v = 0.84 + h1 * 0.24;
      col.setRGB(v * (0.96 + h2 * 0.08), v * (0.95 + h1 * 0.06), v * (0.88 + h2 * 0.08));
      mesh.setColorAt(i, col);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (m) m.needsUpdate = true;
  }

  get ready(): Promise<{ loaded: string[]; failed: string[] }> {
    return this.readyPromise.then((r) => ({
      loaded: [...new Set([...r.loaded, ...this.geladen])],
      failed: r.failed,
    }));
  }

  get manifestData(): Record<string, FigureMeta> | null {
    return this.manifest;
  }

  private allClasses(): VatClass[] {
    let size = this.classes.size + this.nearClasses.size;
    for (const arr of this.variantNear.values()) size += arr.length;
    for (const arr of this.variantFar.values()) size += arr.length;
    if (size !== this.allCacheSize) {
      const out = [...this.classes.values(), ...this.nearClasses.values()];
      for (const arr of this.variantNear.values()) out.push(...arr);
      for (const arr of this.variantFar.values()) out.push(...arr);
      this.allCache = out;
      this.allCacheSize = size;
    }
    return this.allCache;
  }

  setOverride(list: FigureInstanceOverride[] | null, additive = false): void {
    this.override = list;
    this.overrideAdditive = additive;
  }

  /** K182: Setzt nur die Anim-Zustaende (Yaw/Phase/Angriff) fuer reproduzierbare Laeufe zurueck. */
  debugReset(): void {
    this.dyingState.clear();
    this.dyingSeen.clear();
    this.dyingLook.clear();
    this.dyingLookSeen.clear();
    this.dyingClipSeen.clear();
    this.todFx.reset();
    this.slotInit.fill(0);
    this.slotPrevMode.fill(-1);
    this.slotBlendT.fill(0);
    this.slotBlendDur.fill(0);
    this.slotMode.fill(0);
    this.slotModeT.fill(0);
    this.slotBank.fill(0);
    this.slotPitch.fill(0);
    this.slotGlide.fill(0);
    this.slotYOff.fill(0);
    this.slotAttackStart.fill(ANGRIFF_KEIN);
    this.slotInterruptedStart.fill(ANGRIFF_KEIN);
    this.slotStrikeSeen.fill(0);
    this.lastTime = -1;
  }

  stats(): { instances: number; classes: number; triangles: number; meshes: number; drawCalls: number } {
    let instances = 0;
    let triangles = 0;
    let meshes = 0;
    const allClasses = [...this.classes.values(), ...this.nearClasses.values()];
    for (const arr of this.variantNear.values()) allClasses.push(...arr);
    for (const arr of this.variantFar.values()) allClasses.push(...arr);
    for (const c of allClasses) {
      if (c.count > 0) {
        instances += c.count;
        triangles += c.count * c.tris;
        meshes++;
      }
    }
    const shadowTris = this.shadowCount * 2;
    return {
      instances,
      classes: this.classes.size,
      triangles: triangles + shadowTris,
      meshes,
      drawCalls: meshes + (this.shadowCount > 0 && this.shadowsEnabled ? 1 : 0),
    };
  }

  /** K341-FUND: mittlere gezeichnete Koerpermitte je VAT-Frame (Modellraum, m). */
  private rootOffTable(c: VatClass): { x: Float32Array; z: Float32Array } {
    if (c.rootOff) return c.rootOff;
    const cs = c.clips;
    let maxFrame = 0;
    for (const k of ["walk", "attack", "hit", "death", "death2", "idle"] as const) {
      const cl = (cs as Record<string, [number, number] | undefined>)[k];
      if (cl) maxFrame = Math.max(maxFrame, cl[0] + cl[1] - 1);
    }
    const posAttr = c.mesh.geometry.getAttribute("position");
    const nvert = posAttr ? posAttr.count : 0;
    const n = maxFrame + 1;
    const x = new Float32Array(n);
    const z = new Float32Array(n);
    if (nvert > 0) {
      const stride = Math.max(1, Math.floor(nvert / 192));
      const p: [number, number, number] = [0, 0, 0];
      for (let f = 0; f < n; f++) {
        let sx = 0, sz = 0, cnt = 0;
        for (let vi = 0; vi < nvert; vi += stride) {
          vatReadPosDebug(c, f, vi, p);
          sx += p[0]; sz += p[2]; cnt++;
        }
        if (cnt > 0) { x[f] = sx / cnt; z[f] = sz / cnt; }
      }
    }
    c.rootOff = { x, z };
    return c.rootOff;
  }

  /** K341-FUND: gezeichnete Verschiebung aus Clip/Wurzelbewegung (inkl. Ueberblendung). */
  private rootOffAt(
    c: VatClass, mode: number, modeT: number,
    mode2: number, modeT2: number, mix2: number, size: number,
  ): { x: number; z: number } {
    const tab = this.rootOffTable(c);
    const sample = (m: number, t: number, out: { x: number; z: number }): void => {
      const [f0, f1, bl] = vatClipFramesDebug(c, m, t);
      const a = Math.max(0, Math.min(tab.x.length - 1, f0));
      const b = Math.max(0, Math.min(tab.x.length - 1, f1));
      out.x = tab.x[a] + (tab.x[b] - tab.x[a]) * bl;
      out.z = tab.z[a] + (tab.z[b] - tab.z[a]) * bl;
    };
    const cur = { x: 0, z: 0 };
    sample(mode, modeT, cur);
    if (mix2 > 0.001) {
      const prev = { x: 0, z: 0 };
      sample(mode2, modeT2, prev);
      cur.x = cur.x * (1 - mix2) + prev.x * mix2;
      cur.z = cur.z * (1 - mix2) + prev.z * mix2;
    }
    cur.x *= size; cur.z *= size;
    return cur;
  }

  /** Setzt eine Instanz in die Klasse. aAnim = (phase, mode, modeT, hit);
   *  aAnim2 = (phase2, mode2, modeT2, mix2) fuer Clip-Ueberblendung. */
  private put(
    c: VatClass,
    x: number,
    z: number,
    facing: number,
    heightM: number,
    phase: number,
    mode: number,
    modeT: number,
    hit: number,
    scaleY: number,
    phase2 = phase,
    mode2 = 0,
    modeT2 = 0,
    mix2 = 0,
    emerge = 0,
    size = 1,
    dissolve = 0,
    yOff = 0,
    slotIndex = -1,
    scaleZ = size,
    roll = 0,
    pitch = 0,
    glide = 0,
    tilt = 0,
    death = 0,
  ): void {
    const gyTarget = heightNearest(x, z);
    let sm = this.groundSm.get(c);
    if (!sm) { sm = new Float32Array(1024).fill(Number.NaN); this.groundSm.set(c, sm); }
    const gi = Math.min(1023, c.count);
    const gy = sanftFolgen(sm[gi], gyTarget, this.lastDt);
    sm[gi] = gy;
    const y = gy + c.meta.hover + yOff;
    if (slotIndex >= 0) this.slotDrawY[slotIndex] = y;
    this.scratchPos.set(x, y, z);
    this.scratchQuat.setFromAxisAngle(this.yAxis, facing);
    if (pitch !== 0) {
      this.scratchQuat2.setFromAxisAngle(this.xAxis, pitch);
      this.scratchQuat.multiply(this.scratchQuat2);
    }
    if (roll !== 0) {
      this.scratchQuat2.setFromAxisAngle(this.zAxis, roll);
      this.scratchQuat.multiply(this.scratchQuat2);
    }
    if (tilt !== 0) {
      this.scratchTiltQuat.setFromAxisAngle(this.zAxis, tilt);
      this.scratchQuat.multiply(this.scratchTiltQuat);
    }
    this.scratchScale.set(size, size * scaleY, scaleZ);
    this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
    c.mesh.setMatrixAt(c.count, this.scratchMat);
    c.silhouette?.setMatrixAt(c.count, this.scratchMat);
    const sdx = x - this.sortCamX, sdz = z - this.sortCamZ;
    const sd2 = sdx * sdx + sdz * sdz;
    if (sd2 < c.minDist2) c.minDist2 = sd2;
    const a = c.anim.array as Float32Array;
    const k = c.count * 4;
    a[k] = phase;
    a[k + 1] = mode;
    a[k + 2] = modeT;
    a[k + 3] = hit;
    const a2 = c.anim2.array as Float32Array;
    a2[k] = phase2;
    a2[k + 1] = mode2;
    a2[k + 2] = modeT2;
    a2[k + 3] = mix2;
    (c.emerge.array as Float32Array)[c.count] = emerge;
    (c.dissolve.array as Float32Array)[c.count] = dissolve;
    if (c.flugAttr) {
      const af = c.flugAttr.array as Float32Array;
      af[c.count * 4] = glide; af[c.count * 4 + 1] = roll; af[c.count * 4 + 2] = pitch; af[c.count * 4 + 3] = 0;
    }
    if (c.death) (c.death.array as Float32Array)[c.count] = death;
    c.count++;
    if (c.istFern && c.shadowCast) {
      const ldx = x - this.lanternX, ldz = z - this.lanternZ;
      this.shadowCand.push({ c, idx: c.count - 1, d2: ldx * ldx + ldz * ldz });
    }
    if (this.shadowCount < 64) {
      const baseShadow = (c.meta.style === "quad" || c.meta.style === "spider")
        ? Math.max(c.footprint, heightM * 0.55) * 0.95
        : heightM * 0.68;
      const s = baseShadow * size;
      this.shadowPos.set(x, gy + 0.035, z);
      this.shadowScale.set(s, s, 1);
      this.shadowMat.compose(this.shadowPos, this.shadowQuat, this.shadowScale);
      this.shadows.setMatrixAt(this.shadowCount++, this.shadowMat);
    }
  }

  /** K182: Nur lesende Messhilfe - alle sichtbaren Instanzen mit Anim-Zustand. */
  debugInstances(): Array<{ mesh: string; id: string; instances: VatDebugInstance[] }> {
    const out: Array<{ mesh: string; id: string; instances: VatDebugInstance[] }> = [];
    for (const c of this.allClasses()) {
      if (c.count <= 0) continue;
      const a = c.anim.array as Float32Array;
      const a2 = c.anim2.array as Float32Array;
      const m = new THREE.Matrix4();
      const p = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const s = new THREE.Vector3();
      const inst: VatDebugInstance[] = [];
      for (let i = 0; i < c.count; i++) {
        c.mesh.getMatrixAt(i, m);
        m.decompose(p, q, s);
        const e = new THREE.Euler().setFromQuaternion(q, "YXZ");
        const k = i * 4;
        inst.push({
          x: p.x, y: p.y, z: p.z, yaw: e.y, scaleX: s.x, scaleY: s.y, scaleZ: s.z,
          phase: a[k], mode: a[k + 1], modeT: a[k + 2], hit: a[k + 3],
          phase2: a2[k], mode2: a2[k + 1], modeT2: a2[k + 2], mix2: a2[k + 3],
          emerge: (c.emerge.array as Float32Array)[i],
          dissolve: (c.dissolve.array as Float32Array)[i],
          roll: e.z, pitch: e.x, glide: c.flugAttr ? (c.flugAttr.array as Float32Array)[i * 4] : 0,
          death: c.death ? (c.death.array as Float32Array)[i] : 0,
        });
      }
      out.push({ mesh: c.mesh.name, id: c.id, instances: inst });
    }
    return out;
  }

  /** K207: Zaehler der Todes-Aufprallseffekte (Staub/Steinbrocken) fuer Belege. */
  debugTodFx(): { dust: number; shards: number } {
    return this.todFx.counts();
  }
  /** K202: Todes-Staub/-Brocken ausblenden (Helligkeitsmessung nur am Koerper). */
  debugSetTodFxVisible(v: boolean): void {
    this.todFx.group.visible = v;
  }

  /** K182: Ruhepositionen des Netzes (fuer Messpunkt-Gruppen). */
  debugBasePositions(meshName: string): Float32Array {
    const c = this.allClasses().find((x) => x.mesh.name === meshName);
    if (!c) return new Float32Array(0);
    const attr = c.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    return new Float32Array(attr.array as ArrayLike<number>);
  }

  /** K182: VAT-Punkt (drei Koordinaten, Three-Welt) exakt wie der Shader. */
  private debugSampleLocal(c: VatClass, inst: VatDebugInstance, vertex: number, out: [number, number, number]): void {
    const a: [number, number, number] = [0, 0, 0];
    const b: [number, number, number] = [0, 0, 0];
    const modeT1 = inst.mode < 0.5 ? inst.phase : inst.modeT;
    const [f0, f1, bl] = vatClipFramesDebug(c, inst.mode, modeT1);
    vatReadPosDebug(c, f0, vertex, a);
    vatReadPosDebug(c, f1, vertex, b);
    const p1x = a[0] + (b[0] - a[0]) * bl;
    const p1y = a[1] + (b[1] - a[1]) * bl;
    const p1z = a[2] + (b[2] - a[2]) * bl;
    let rx = p1x, ry = p1y, rz = p1z;
    if (inst.mix2 > 0) {
      const modeT2 = inst.mode2 < 0.5 ? inst.phase2 : inst.modeT2;
      const [g0, g1, bl2] = vatClipFramesDebug(c, inst.mode2, modeT2);
      vatReadPosDebug(c, g0, vertex, a);
      vatReadPosDebug(c, g1, vertex, b);
      const p2x = a[0] + (b[0] - a[0]) * bl2;
      const p2y = a[1] + (b[1] - a[1]) * bl2;
      const p2z = a[2] + (b[2] - a[2]) * bl2;
      const w = inst.mix2;
      rx = p1x * (1 - w) + p2x * w;
      ry = p1y * (1 - w) + p2y * w;
      rz = p1z * (1 - w) + p2z * w;
    }
    if (inst.mode > 4.5 && !c.clips.idle) {
      const base = c.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
      const by = (base.array as ArrayLike<number>)[vertex * 3 + 1] ?? 0;
      const ph = inst.phase * 6.2831853;
      const br = Math.sin(this.debugTime * 2.1 + ph);
      const sw = Math.sin(this.debugTime * 1.05 + ph + 1.3);
      const sm = (lo: number, hi: number, v: number) => {
        const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
        return t * t * (3 - 2 * t);
      };
      ry += br * 0.022 * sm(0.65, 1.35, by);
      rx += sw * 0.014 * sm(0.35, 1.30, by);
      rz += br * 0.008 * sm(0.65, 1.35, by);
    }
    const glw = Math.max(0, Math.min(1, inst.glide ?? 0));
    if (glw > 0.001 && c.istFlug) {
      const gf = c.clips.walk[0] + flugParams(c.meta.id).glideFrame;
      vatReadPosDebug(c, gf, vertex, a);
      rx = rx * (1 - glw) + a[0] * glw;
      ry = ry * (1 - glw) + a[1] * glw;
      rz = rz * (1 - glw) + a[2] * glw;
    }
    out[0] = rx; out[1] = ry; out[2] = rz;
  }

  /** K182: Weltkoordinaten ausgewaehlter VAT-Punkte einer Instanz. */
  debugSamplePoints(meshName: string, instanceIndex: number, indices: number[]): number[] {
    const c = this.allClasses().find((x) => x.mesh.name === meshName);
    if (!c) return [];
    const list = this.debugInstances().find((d) => d.mesh === meshName);
    const inst = list?.instances[instanceIndex];
    if (!inst) return [];
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(inst.pitch ?? 0, inst.yaw, inst.roll ?? 0, "YXZ"));
    const v = new THREE.Vector3();
    const out: number[] = [];
    const p: [number, number, number] = [0, 0, 0];
    for (const vi of indices) {
      this.debugSampleLocal(c, inst, vi, p);
      v.set(p[0] * inst.scaleX, p[1] * inst.scaleY, p[2] * inst.scaleZ).applyQuaternion(q);
      out.push(inst.x + v.x, inst.y + v.y, inst.z + v.z);
    }
    return out;
  }

  /** K182: Alle VAT-Punkte einer Instanz (Weltkoordinaten). */
  debugAllWorld(meshName: string, instanceIndex: number): Float32Array {
    const c = this.allClasses().find((x) => x.mesh.name === meshName);
    if (!c) return new Float32Array(0);
    const list = this.debugInstances().find((d) => d.mesh === meshName);
    const inst = list?.instances[instanceIndex];
    if (!inst) return new Float32Array(0);
    const attr = c.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const n = attr.count;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(inst.pitch ?? 0, inst.yaw, inst.roll ?? 0, "YXZ"));
    const v = new THREE.Vector3();
    const out = new Float32Array(n * 3);
    const p: [number, number, number] = [0, 0, 0];
    for (let vi = 0; vi < n; vi++) {
      this.debugSampleLocal(c, inst, vi, p);
      v.set(p[0] * inst.scaleX, p[1] * inst.scaleY, p[2] * inst.scaleZ).applyQuaternion(q);
      out[vi * 3] = inst.x + v.x;
      out[vi * 3 + 1] = inst.y + v.y;
      out[vi * 3 + 2] = inst.z + v.z;
    }
    return out;
  }

  /** K207: tiefster lokaler y-Wert der verformten Haut im Todesclip (Tabelle). */
  private deathMinLocalY(c: VatClass, mode: number, progress: number): number {
    if (!c.deathMin) c.deathMin = new Map();
    let table = c.deathMin.get(mode);
    if (!table) {
      const cs = c.clips;
      const [start, len] = mode === 4 ? cs.death2 : cs.death;
      const steps = Math.max(4, (len - 1) * 3);
      table = new Float32Array(steps + 1);
      const posAttr = c.mesh.geometry.getAttribute("position");
      if (!posAttr) { table.fill(0); c.deathMin.set(mode, table); return 0; }
      const n = posAttr.count;
      for (let s = 0; s <= steps; s++) {
        const p = s / steps;
        const frame = start + p * (len - 1);
        const f0 = Math.floor(frame);
        const f1 = Math.min(start + len - 1, f0 + 1);
        const bl = frame - f0;
        let mn = Infinity;
        if (bl > 0.001) {
          for (let vi = 0; vi < n; vi++) {
            const y0 = vatReadY(c, f0, vi);
            const y = y0 + (vatReadY(c, f1, vi) - y0) * bl;
            if (y < mn) mn = y;
          }
        } else {
          for (let vi = 0; vi < n; vi++) {
            const y = vatReadY(c, f0, vi);
            if (y < mn) mn = y;
          }
        }
        table[s] = mn;
      }
      c.deathMin.set(mode, table);
    }
    const p = Math.max(0, Math.min(1, progress));
    const x = p * (table.length - 1);
    const i0 = Math.floor(x);
    const i1 = Math.min(table.length - 1, i0 + 1);
    return table[i0] + (table[i1] - table[i0]) * (x - i0);
  }

  /** K207: tiefster lokaler y-Wert einer Pose (optional mit Ueberblendung). */
  private poseMinLocalY(
    c: VatClass,
    mode: number, modeT: number, phase: number,
    mode2 = 0, modeT2 = 0, phase2 = 0, mix2 = 0,
  ): number {
    const posAttr = c.mesh.geometry.getAttribute("position");
    if (!posAttr) return 0;
    const n = posAttr.count;
    const t1 = mode < 0.5 ? phase : modeT;
    const [f0, f1, bl] = vatClipFramesDebug(c, mode, t1);
    let g0 = 0, g1 = 0, bl2 = 0;
    const use2 = mix2 > 0.001;
    if (use2) {
      const t2 = mode2 < 0.5 ? phase2 : modeT2;
      const f = vatClipFramesDebug(c, mode2, t2);
      g0 = f[0]; g1 = f[1]; bl2 = f[2];
    }
    let mn = Infinity;
    for (let vi = 0; vi < n; vi++) {
      const a0 = vatReadY(c, f0, vi);
      let y = a0 + (vatReadY(c, f1, vi) - a0) * bl;
      if (use2) {
        const b0 = vatReadY(c, g0, vi);
        const y2 = b0 + (vatReadY(c, g1, vi) - b0) * bl2;
        y = y * (1 - mix2) + y2 * mix2;
      }
      if (y < mn) mn = y;
    }
    return mn;
  }

  /** K205/K206: mittlere lokale Hauthoehe im Todesclip (Tabelle). */
  private deathMeanLocalY(c: VatClass, mode: number, progress: number): number {
    if (!c.deathMean) c.deathMean = new Map();
    let table = c.deathMean.get(mode);
    if (!table) {
      const cs = c.clips;
      const [start, len] = mode === 4 ? cs.death2 : cs.death;
      const steps = Math.max(4, (len - 1) * 3);
      table = new Float32Array(steps + 1);
      const posAttr = c.mesh.geometry.getAttribute("position");
      if (!posAttr) { table.fill(0); c.deathMean.set(mode, table); return 0; }
      const n = posAttr.count;
      for (let s = 0; s <= steps; s++) {
        const p = s / steps;
        const frame = start + p * (len - 1);
        const f0 = Math.floor(frame);
        const f1 = Math.min(start + len - 1, f0 + 1);
        const bl = frame - f0;
        let sum = 0;
        for (let vi = 0; vi < n; vi++) {
          const y0 = vatReadY(c, f0, vi);
          sum += bl > 0.001 ? y0 + (vatReadY(c, f1, vi) - y0) * bl : y0;
        }
        table[s] = sum / Math.max(1, n);
      }
      c.deathMean.set(mode, table);
    }
    const p = Math.max(0, Math.min(1, progress));
    const x = p * (table.length - 1);
    const i0 = Math.floor(x);
    const i1 = Math.min(table.length - 1, i0 + 1);
    return table[i0] + (table[i1] - table[i0]) * (x - i0);
  }

  /** K205/K206: mittlere lokale Hauthoehe einer Pose (optional mit Ueberblendung). */
  private poseMeanLocalY(
    c: VatClass,
    mode: number, modeT: number, phase: number,
    mode2 = 0, modeT2 = 0, phase2 = 0, mix2 = 0,
  ): number {
    const posAttr = c.mesh.geometry.getAttribute("position");
    if (!posAttr) return 0;
    const n = posAttr.count;
    const t1 = mode < 0.5 ? phase : modeT;
    const [f0, f1, bl] = vatClipFramesDebug(c, mode, t1);
    let g0 = 0, g1 = 0, bl2 = 0;
    const use2 = mix2 > 0.001;
    if (use2) {
      const t2 = mode2 < 0.5 ? phase2 : modeT2;
      const f = vatClipFramesDebug(c, mode2, t2);
      g0 = f[0]; g1 = f[1]; bl2 = f[2];
    }
    let sum = 0;
    for (let vi = 0; vi < n; vi++) {
      const a0 = vatReadY(c, f0, vi);
      let y = a0 + (vatReadY(c, f1, vi) - a0) * bl;
      if (use2) {
        const b0 = vatReadY(c, g0, vi);
        const y2 = b0 + (vatReadY(c, g1, vi) - b0) * bl2;
        y = y * (1 - mix2) + y2 * mix2;
      }
      sum += y;
    }
    return sum / Math.max(1, n);
  }

  update(sim: SimView, lantern: THREE.Vector3, time: number): void {
    const allVat = this.allClasses();
    this.lanternX = lantern.x;
    this.lanternZ = lantern.z;
    this.shadowCand.length = 0;
    for (const c of allVat) {
      (c.material.userData.uLanternPos.value as THREE.Vector3).copy(lantern);
      const ut = c.material.userData.uTime as { value: number } | undefined;
      if (ut) ut.value = time;
      c.minDist2 = Infinity;
    }
    if (this.cullCamera) {
      this.sortCamX = this.cullCamera.position.x;
      this.sortCamZ = this.cullCamera.position.z;
    } else {
      this.sortCamX = lantern.x;
      this.sortCamZ = lantern.z;
    }
    this.debugTime = time;
    if (!this.enabled) {
      for (const c of allVat) {
        c.mesh.visible = false;
        if (c.silhouette) c.silhouette.visible = false;
        c.count = 0;
      }
      this.shadows.visible = false;
      return;
    }
    const dt = this.lastTime < 0 ? 0 : Math.max(0, Math.min(0.1, time - this.lastTime));
    this.lastTime = time;
    this.lastDt = dt;
    const simHatAngriff = !!sim.angriffStart;
    const heavySlow = k531HeavySlowActive();
    const slowNow = heavySlow ? performance.now() / 1000 : 0;
    for (const c of allVat) c.count = 0;
    this.shadowCount = 0;

    const facingRot = (f: number) => (f & 7) * (Math.PI / 4);
    const nearStepPoint = (p: number): number => {
      const q = ((p % 1) + 1) % 1;
      return Math.min(Math.abs(q), Math.abs(q - 0.5), Math.abs(q - 1));
    };
    const startTransition = (i: number, mode: number, phase: number, modeT: number, blendDur: number): void => {
      const vorher = this.slotMode[i];
      if (mode === 1) {
        if (vorher !== 1) zaehleGegner(ENEMY_LIST[this.slotType[i]]?.id, "angriffClipGestartet");
        this.slotStrikeSeen[i] = 0;
      } else if (mode === 2 && vorher !== 2) {
        zaehleGegner(ENEMY_LIST[this.slotType[i]]?.id, "trefferClip");
      }
      // K358 R1: Wird ein noch einblendender Clip (z. B. Angriff aus Laufen)
      // sofort von einem Treffer unterbrochen, den aelteren Vorgaenger-Clip
      // behalten; sonst faellt die laufende Ueberblendung weg und die Pose
      // springt (Ghul Angriff->Treffer 7,95x).
      const keepPrev = mode === 2 && this.slotMode[i] === 1 && this.slotPrevMode[i] >= 0 &&
        this.slotBlendDur[i] > 0 && this.slotBlendT[i] < this.slotBlendDur[i];
      if (!keepPrev) {
        this.slotPrevMode[i] = this.slotMode[i];
        // K461: ersten Ueberblendframe auf die zuletzt angezeigte Pose setzen
        // (sonst springt der alte Clip beim Wechsel um einen Frame weiter).
        this.slotPrevPhase[i] = this.slotFramePhase[i];
        this.slotPrevModeT[i] = this.slotFrameModeT[i];
      }
      this.slotMode[i] = mode;
      this.slotPhase[i] = phase;
      this.slotModeT[i] = mode === 5 && ENEMY_LIST[this.slotType[i]]?.id === "wisp" ? this.slotSeed[i] : modeT;
      this.slotBlendT[i] = -1e-4;
      this.slotBlendDur[i] = Math.max(0, blendDur);
      if (blendDur <= 0) this.slotPrevMode[i] = -1;
    };
    const putOverride = (o: FigureInstanceOverride): void => {
      let far = this.classes.get(o.type);
      if (!far) {
        this.meldeUnbereit(ENEMY_LIST[o.type]?.id ?? `type${o.type}`);
        far = this.fallbackVat(o.type) ?? undefined;
        if (!far) return;
      }
      const vList = this.variantNear.get(o.type);
      const c = o.far === true ? far : ((vList && vList.length > 0 ? vList[0] : this.nearClasses.get(o.type)) ?? far);
      const h = c.meta.heightM;
      const seed = stableSeed(o.type, o.type);
      const phase = o.phase !== undefined
        ? (((o.phase % 1) + 1) % 1)
        : ((((o.frame ?? 0) / 8 + time * 1.5 + seed) % 1) + 1) % 1;
      let mode = 0, modeT = 0, sy = 1, mix2 = 0;
      let deathOut = 0, dissOut = 0;
      if (o.attack !== undefined && o.attack > 0) {
        const p = Math.min(1, o.attack);
        mode = 1; modeT = p;
        mix2 = actionWalkWeight(p, 0.18, 0.72);
      }
      if (o.hitP !== undefined) {
        const p = Math.max(0, Math.min(1, o.hitP));
        mode = 2; modeT = p;
        mix2 = actionWalkWeight(p, 0.2, 0.65);
      } else if (o.hit && o.hit > 0) {
        const p = 1 - Math.min(1, o.hit);
        mode = 2; modeT = p;
        mix2 = actionWalkWeight(p, 0.2, 0.65);
      }
      if (o.death && o.death > 0) {
        const p = Math.min(1, o.death);
        mode = (o as FigureInstanceOverride & { death2?: boolean }).death2 ? 4 : 3;
        modeT = p; sy = 1 - 0.18 * p;
        mix2 = 1 - smoothstep01(p / 0.2);
        const elem = o.deathKind ?? 0;
        const variant = o.deathVariant ?? deathVariantFor(c.meta.id);
        deathOut = 1 + (elem === 2 ? 2 : variant) + elem * 10;
        dissOut = 0.002;
      }
      if (o.idle !== undefined) {
        mode = 5;
        modeT = Math.max(0, Math.min(1, o.idle));
        mix2 = 0;
      }
      this.put(c, o.x, o.z, facingRot(o.facing), h, phase, mode, modeT, vatHitFlashLevel(o.hit ?? 0), sy, phase, 0, 0, mix2, o.emerge ?? 0, figureRenderScale(c.meta.id), dissOut, 0, -1, figureRenderScale(c.meta.id), 0, 0, 0, 0, deathOut);
    };
    if (this.override && !this.overrideAdditive) {
      for (const o of this.override) putOverride(o);
    } else {
      const n = Math.min((sim as SimView & { enemyCount?: () => number }).enemyCount?.() ?? sim.count, 1024);
      // Die naechsten Gegner bekommen das Nah-Modell, der Rest das Fern-Modell.
      this.nearSelected.fill(0);
      if (this.nearClasses.size > 0) {
        const topNBase = Math.min(40, n);
        // K566: Tablet-Nahstufen 24 -> 20 (je ~9k Dreiecke bei 40+ Gegnern).
        // Die 20 naechsten bleiben voll detailliert, der Rest nutzt die Fernstufe.
        const topN = this.tablet ? Math.min(20, topNBase) : topNBase;
        let worst = Infinity;
        let worstIdx = -1;
        for (let i = 0; i < n; i++) {
          const dx = sim.x[i] - lantern.x, dz = sim.z[i] - lantern.z;
          const d2 = dx * dx + dz * dz;
          if (i < topN) {
            this.nearList[i] = i;
            this.nearDist[i] = d2;
            if (i === topN - 1) {
              worst = -Infinity;
              for (let k = 0; k < topN; k++) {
                if (this.nearDist[k] > worst) { worst = this.nearDist[k]; worstIdx = k; }
              }
            }
          } else if (d2 < worst) {
            this.nearList[worstIdx] = i;
            this.nearDist[worstIdx] = d2;
            worst = -Infinity;
            for (let k = 0; k < topN; k++) {
              if (this.nearDist[k] > worst) { worst = this.nearDist[k]; worstIdx = k; }
            }
          }
        }
        // K353: Gegner unter 6 m bekommen die Nahklasse (mit Normalen-Map).
        const maxD2 = this.tablet ? 36.0 : Infinity;
        for (let k = 0; k < topN; k++) {
          if (this.nearDist[k] <= maxD2) this.nearSelected[this.nearList[k]] = 1;
        }
        // K566: toad behaelt am Tablet immer die Nahstufe (K487-Ausnahme;
        // in der Fernstufe faellt er unter die 3-%-Sichtgrenze, Abnahme 1:00).
        if (this.tablet) {
          for (let i = 0; i < n; i++) {
            if (ENEMY_LIST[sim.type[i]]?.id === "toad") this.nearSelected[i] = 1;
          }
        }
      }
      // K182: Tablet blendet nur die naechsten 15 Gegner; der Rest wechselt hart
      // am passenden Schrittpunkt. PC blendet alle.
      this.slotBlendNear.fill(0);
      if (!this.tablet) {
        for (let i = 0; i < n; i++) this.slotBlendNear[i] = 1;
      } else if (n > 0) {
        const K = Math.min(15, n);
        const idxs: number[] = [];
        const dists: number[] = [];
        for (let i = 0; i < n; i++) {
          const dx = sim.x[i] - sim.playerX, dz = sim.z[i] - sim.playerZ;
          const d2 = dx * dx + dz * dz;
          if (idxs.length < K) {
            idxs.push(i); dists.push(d2);
          } else {
            let w = 0;
            for (let k = 1; k < K; k++) if (dists[k] > dists[w]) w = k;
            if (d2 < dists[w]) { idxs[w] = i; dists[w] = d2; }
          }
        }
        for (const i of idxs) this.slotBlendNear[i] = 1;
      }
      const hitArr = sim.hit;
      const ageArr = sim.spawnAge;
      const tiltArr = sim.tilt;
      const gaitArr = sim.gait;
      const heavyArr = sim.hitHeavy;
      const emergeTotalArr = sim.emergeTotal;
      const heroX = sim.playerX, heroZ = sim.playerZ;
      const inHeld = new Map<string, number>();
      for (let i = 0; i < n; i++) {
        const type = sim.type[i];
        // K461: zuletzt angezeigte Clip-Zeit sichern (vor Phase/Mode-Fortschritt).
        this.slotFramePhase[i] = this.slotPhase[i];
        this.slotFrameModeT[i] = this.slotModeT[i];
        let far = this.classes.get(type);
        if (!far) {
          // Sicherheit: Fehler ins Protokoll, im Spiel Ersatzklasse gleicher Groesse.
          this.meldeUnbereit(ENEMY_LIST[type]?.id ?? `type${type}`);
          far = this.fallbackVat(type) ?? undefined;
          if (!far) continue;
        }
        const x = sim.x[i], z = sim.z[i];
        // K182: Ziel ist die HELDIN (sim.playerX/Z), nicht die schraeg davor
        // sitzende Laterne (vorher 13-30 Grad daneben, Angriff oft ausser Reichweite).
        const ax = heroX - x, az = heroZ - z;
        const heroYaw = ax * ax + az * az > 1e-4 ? Math.atan2(ax, az) : facingRot(sim.facing[i]);
        const turnRate = enemyTurnRate(far.meta.id);
        const blendNear = this.slotBlendNear[i] === 1;
        let moved = 0;
        let justInit = false;
        if (!this.slotInit[i] || this.slotType[i] !== type) {
          justInit = true;
          const seed = (sim as { phase?: Float32Array }).phase?.[i] ?? stableSeed(i, type);
          this.slotInit[i] = 1;
          this.slotType[i] = type;
          this.slotSeed[i] = seed;
          this.slotPhase[i] = seed;
          this.slotYaw[i] = facingRot(sim.facing[i]);
          this.slotLastX[i] = x;
          this.slotLastZ[i] = z;
          this.slotLastHit[i] = 0;
          this.slotKnockX[i] = 0;
          this.slotKnockZ[i] = 0;
          this.slotKnockAge[i] = 9;
          this.slotAttackT[i] = 0;
          this.slotAttackCd[i] = 0.7 + seed * 1.6;
          this.slotAttackStart[i] = ANGRIFF_KEIN;
          this.slotInterruptedStart[i] = ANGRIFF_KEIN;
          this.slotDeath2[i] = seed > 0.5 ? 1 : 0;
          this.slotMode[i] = 0;
          this.slotModeT[i] = 0;
          this.slotPrevMode[i] = -1;
          this.slotBlendT[i] = 0;
          this.slotBlendDur[i] = 0;
          this.slotLurk[i] = 0;
          this.slotInHeldT[i] = 0;
          this.slotBank[i] = 0;
          this.slotPitch[i] = 0;
          this.slotGlide[i] = 0;
          this.slotYOff[i] = 0;
          this.slotYawRate[i] = 0;
          // GEGNER.md 7: Groesse +-6 % je Exemplar; K430: feste Groesse je UID;
          // K299/K436: Mindestgroesse der Kleintiere.
          const sizeVar = (sim as { size?: Float32Array }).size?.[i] ?? 0.94 + 0.12 * (((i * 0.6180339 + stableSeed(i + 311, type) * 0.25) % 1) + 1) % 1;
          this.slotSize[i] = sizeVar * figureRenderScale(far.meta.id);
          this.slotTilt[i] = tiltArr ? (tiltArr[i] ?? 0) : 0;
          this.slotGait[i] = gaitArr ? (gaitArr[i] ?? 0) : 0;
          this.slotHeavy[i] = 0;
          this.slotStaggerT[i] = 0;
          this.slotCatchT[i] = 0;
          if (i + 1 > this.slotMaxInit) this.slotMaxInit = i + 1;
        } else {
          const dx = x - this.slotLastX[i], dz = z - this.slotLastZ[i];
          const dist = Math.hypot(dx, dz);
          if (dist > 2.0) {
            // Recycled/teleportierter Slot: neu initialisieren, nicht interpolieren.
            justInit = true;
            const seed = this.slotSeed[i];
            this.slotPhase[i] = seed;
            this.slotYaw[i] = facingRot(sim.facing[i]);
            this.slotLastHit[i] = 0;
            this.slotKnockX[i] = 0;
            this.slotKnockZ[i] = 0;
            this.slotKnockAge[i] = 9;
            this.slotAttackT[i] = 0;
            this.slotAttackStart[i] = ANGRIFF_KEIN;
            this.slotInterruptedStart[i] = ANGRIFF_KEIN;
            this.slotMode[i] = 0;
            this.slotModeT[i] = 0;
            this.slotPrevMode[i] = -1;
            this.slotBlendT[i] = 0;
            this.slotBlendDur[i] = 0;
            this.slotLurk[i] = 0;
            this.slotInHeldT[i] = 0;
            this.slotBank[i] = 0;
            this.slotPitch[i] = 0;
            this.slotGlide[i] = 0;
            this.slotYOff[i] = 0;
            this.slotYawRate[i] = 0;
            this.slotHeavy[i] = 0;
            this.slotStaggerT[i] = 0;
            this.slotCatchT[i] = 0;
            this.slotTilt[i] = tiltArr ? (tiltArr[i] ?? 0) : 0;
            this.slotGait[i] = gaitArr ? (gaitArr[i] ?? 0) : 0;
          } else {
            // K182: Phase exakt aus Weg / Clip-Schrittlaenge (kein Rutschen).
            // Tempo-Streuung +-8 % kommt aus der Sim-Geschwindigkeit je Exemplar.
            const stride = far.meta.anim?.walk?.strideM ?? Math.max(0.35, far.meta.heightM * 0.56);
            // K184: Das Exemplar ist mit slotSize skaliert, also auch seine
            // Fussbahn; Phase aus Weg/stride * Groesse verhindert Rutschen.
            this.slotPhase[i] = integratePhase(this.slotPhase[i], dist, stride * this.slotSize[i]);
            if (this.slotCatchT[i] > 0) {
              // K523: Fangschritt nach schwerem Treffer (ein Schritt, kein Rutschen).
              this.slotPhase[i] = integratePhase(this.slotPhase[i], CATCH_STEP_RATE * dt, 1);
            }
            let imAngriff = false;
            if (simHatAngriff && sim.angriffStart && sim.zielWinkel) {
              const aS = sim.angriffStart[i];
              const aDur = Math.max(0.1, far.meta.anim?.attack?.durationS ?? angriffDauer(far.meta.id));
              imAngriff = aS > ANGRIFF_KEIN * 0.5 && time >= aS && time - aS < aDur;
            }
            const prevYaw = this.slotYaw[i];
            if (imAngriff && sim.zielWinkel) {
              this.slotYaw[i] = turnToward(this.slotYaw[i], sim.zielWinkel[i], turnRate, dt);
            } else {
              this.slotYaw[i] = turnToward(this.slotYaw[i], heroYaw, turnRate, dt);
            }
            this.slotYawRate[i] = dt > 1e-4 ? shortestAngle(prevYaw, this.slotYaw[i]) / dt : 0;
            moved = dist;
          }
          this.slotLastX[i] = x;
          this.slotLastZ[i] = z;
        }
        const seed = this.slotSeed[i];
        const speed = dt > 1e-5 ? moved / dt : 0;
        const vNear = this.variantNear.get(type);
        const vFar = this.variantFar.get(type);
        let c: VatClass;
        if (vNear && vNear.length > 0) {
          const vi = gaitArr
            ? gaitVariantIndex(far.meta.id, this.slotGait[i], vNear.length, seed)
            : Math.min(vNear.length - 1, Math.floor(seed * 997) % vNear.length);
          c = this.nearSelected[i] ? vNear[vi] : (vFar?.[vi] ?? far);
        } else if (vFar && vFar.length > 0) {
          const vi = gaitArr
            ? gaitVariantIndex(far.meta.id, this.slotGait[i], vFar.length, seed)
            : Math.min(vFar.length - 1, Math.floor(seed * 997) % vFar.length);
          const nearBase = this.nearClasses.get(type) ?? far;
          c = this.nearSelected[i] ? nearBase : vFar[vi];
        } else {
          c = (this.nearSelected[i] && this.nearClasses.get(type)) || far;
        }
        c = this.zeichenbar(c, far, type);
        // K149: kein Sichtfeld-Culling mehr — jeder lebende Gegner wird
        // gezeichnet (Tablet-Deckel 45 liegt in der Simulation, nicht im Render).
        const h = c.meta.heightM;
        const istFlug = istFlugArt(c.meta.id);
        const atkDur = istFlug ? Math.max(0.1, angriffDauer(c.meta.id)) : Math.max(0.1, c.meta.anim?.attack?.durationS ?? 0.55);
        const hitDur = istFlug ? 0.15 : Math.max(0.1, c.meta.anim?.hit?.durationS ?? 0.2083);
        const dtFig = heavySlow ? dt * k531SlowFactor(i, slowNow) : dt;
        const hv = hitArr ? (hitArr[i] ?? 0) : 0;
        // Rueckstoss beim neuen Treffer (weg von der Heldin), dann weich abklingen.
        // K210: schwere Koerper (Abom/Golem/Ritter) blenden Treffer in 0,20 s
        // ueber (GEGNER.md 5: 0,10-0,20 s); lange Arme springen sonst im Bild.
        const blendHit = enemyBodyBuild(c.meta.id) === "heavy" ? 0.20 : BLEND_HIT_S;
        if (hv > 0.001 && this.slotLastHit[i] <= 0.001) {
          let kx = x - heroX, kz = z - heroZ;
          const kl = Math.hypot(kx, kz);
          if (kl > 1e-4) { kx /= kl; kz /= kl; } else { kx = Math.sin(this.slotYaw[i]); kz = Math.cos(this.slotYaw[i]); }
          // K523: schwere Treffer (grosse Wucht oder schwerer Koerper) taumeln
          // 0,30-0,50 m mit Fangschritt, normale Treffer rucken 0,16 s weg.
          const heavy = (heavyArr ? (heavyArr[i] ?? 0) : 0) > 0.5;
          let push: number;
          if (heavy) {
            push = HEAVY_KNOCK_MIN_M + (HEAVY_KNOCK_MAX_M - HEAVY_KNOCK_MIN_M) * (0.35 + 0.65 * seed);
          } else {
            // FREMD (EFFEKTE K198): leichtes Irrlicht wird weniger weit weggestossen.
            push = (0.18 + Math.min(0.10, hv * 0.10)) * (c.meta.id === "wisp" ? 0.55 : 1);
          }
          this.slotKnockX[i] = kx * push;
          this.slotKnockZ[i] = kz * push;
          this.slotKnockAge[i] = 0;
          this.slotHeavy[i] = heavy ? 1 : 0;
          this.slotStaggerT[i] = heavy ? 0.40 : 0;
          this.slotCatchT[i] = 0;
          if (this.slotMode[i] !== 2) {
            startTransition(i, 2, this.slotPhase[i], 0, blendNear ? blendHit : 0);
          }
          if (simHatAngriff && sim.angriffStart) {
            const aS = sim.angriffStart[i];
            if (aS > ANGRIFF_KEIN * 0.5) {
              this.slotAttackStart[i] = aS;
              this.slotInterruptedStart[i] = aS;
            }
          }
        }
        this.slotLastHit[i] = hv;
        // K523: Rueckstoss in 0,16 s aufbauen und ganz abklingen (0,12-0,20 s).
        this.slotKnockAge[i] += dtFig;
        if (this.slotStaggerT[i] > 0) this.slotStaggerT[i] = Math.max(0, this.slotStaggerT[i] - dtFig);
        if (this.slotCatchT[i] > 0) this.slotCatchT[i] = Math.max(0, this.slotCatchT[i] - dtFig);
        const ka = this.slotKnockAge[i];
        const knockRiseS = istFlug ? 0.05 : KNOCK_RISE_S;
        const knockTotalS = istFlug ? 0.10 : KNOCK_TOTAL_S;
        const knockScale = ka >= knockTotalS
          ? 0
          : smoothstep01(ka / knockRiseS) * (1 - smoothstep01((ka - knockRiseS) / (knockTotalS - knockRiseS)));
        const knockOffX = this.slotKnockX[i] * knockScale;
        const knockOffZ = this.slotKnockZ[i] * knockScale;
        this.slotDrawX[i] = x + knockOffX;
        this.slotDrawZ[i] = z + knockOffZ;
        // Aktuellen Aktionsclip weiterzaehlen; am Ende zurueck zu Laufen/Lauern.
        if (this.slotMode[i] === 5 && c.clips.idle) {
          const idleDur = Math.max(0.2, c.meta.anim?.idle?.durationS ?? 1.0);
          this.slotModeT[i] = (this.slotModeT[i] + dtFig / idleDur) % 1;
        } else if (this.slotMode[i] === 1) {
          this.slotModeT[i] += dtFig / atkDur;
          if (simHatAngriff && sim.angriffStart) {
            const aS = sim.angriffStart[i];
            if (aS > ANGRIFF_KEIN * 0.5 && this.slotAttackStart[i] === aS) {
              this.slotModeT[i] = Math.max(0, Math.min(1, (time - aS) / atkDur));
            }
          }
          if (!this.slotStrikeSeen[i]) {
            const prof = angriffProfil(c.meta.id);
            const p = this.slotModeT[i];
            if (p >= prof.windup && p <= prof.strikeEnd) {
              this.slotStrikeSeen[i] = 1;
              zaehleGegner(c.meta.id, "angriffTraf");
            }
          }
          if (this.slotModeT[i] >= 1) {
            const wantL = speed < LURK_SPEED_MPS;
            startTransition(i, wantL ? 5 : 0, wantL ? IDLE_STEP_PHASE : this.slotPhase[i], 0,
              blendNear ? BLEND_ATTACK_S : 0);
          }
        } else if (this.slotMode[i] === 2) {
          this.slotModeT[i] += dtFig / hitDur;
          if (this.slotModeT[i] >= 1) {
            const wantL = speed < LURK_SPEED_MPS;
            if (this.slotHeavy[i] && this.slotStaggerT[i] > 0) {
              // K523: Taumelschritt mit Fangschritt (ein Laufschritt zum Wiederfassen).
              this.slotCatchT[i] = Math.min(CATCH_STEP_S, this.slotStaggerT[i]);
              this.slotStaggerT[i] = 0;
              startTransition(i, 0, 0.25, 0, blendNear ? blendHit : 0);
            } else {
              startTransition(i, wantL ? 5 : 0, wantL ? IDLE_STEP_PHASE : this.slotPhase[i], 0,
                blendNear ? blendHit : 0);
            }
          }
        }
        // Vorherigen Clip mit eigener Zeit weiterlaufen lassen (Ueberblenden).
        // K461: ersten Ueberblendframe nicht weiterzaehlen (Pose = Vorframe).
        if (this.slotPrevMode[i] >= 0 && this.slotBlendT[i] >= 0) {
          const pm = this.slotPrevMode[i];
          if (pm === 0 || pm === 5) {
            if (pm === 0) {
              const stride = far.meta.anim?.walk?.strideM ?? Math.max(0.35, far.meta.heightM * 0.56);
              const distStep = speed * dtFig;
              this.slotPrevPhase[i] = integratePhase(this.slotPrevPhase[i], distStep, stride * this.slotSize[i]);
            }
          } else if (pm === 1) {
            this.slotPrevModeT[i] = Math.min(1, this.slotPrevModeT[i] + dtFig / atkDur);
          } else if (pm === 2) {
            this.slotPrevModeT[i] = Math.min(1, this.slotPrevModeT[i] + dtFig / hitDur);
          } else if (pm === 5 && c.clips.idle) {
            const idleDur = Math.max(0.2, c.meta.anim?.idle?.durationS ?? 1.0);
            this.slotPrevModeT[i] = (this.slotPrevModeT[i] + dtFig / idleDur) % 1;
          }
        }
        // K315: Angriff aus dem Spielablauf (Sim-Ansicht) statt lokalem Render-Trigger.
        if (simHatAngriff && sim.angriffStart) {
          const aS = sim.angriffStart[i];
          if (Number.isFinite(aS) && aS > ANGRIFF_KEIN * 0.5) {
            if (aS !== this.slotAttackStart[i]) {
              if (hv > 0.001 || this.slotMode[i] === 2) {
                // Treffer unterbricht den Angriff.
                this.slotAttackStart[i] = aS;
                this.slotInterruptedStart[i] = aS;
              } else if (time + 1e-3 >= aS) {
                // K461: sim.angriffStart ist Float32; ohne Toleranz startet der
                // Angriff einen Frame zu spaet (p=0.083 > 0.08 -> ohne Blend).
                const p = Math.max(0, Math.min(1, (time - aS) / atkDur));
                if (p < 1) {
                  if (this.slotInterruptedStart[i] !== aS) {
                    const blend = p > 0.08 ? 0 : (blendNear ? BLEND_ATTACK_S : 0);
                    startTransition(i, 1, this.slotPhase[i], p, blend);
                    this.slotInterruptedStart[i] = ANGRIFF_KEIN;
                  }
                  this.slotAttackStart[i] = aS;
                } else {
                  this.slotAttackStart[i] = aS;
                }
              }
            } else if (time + 1e-3 >= aS) {
              const p = Math.max(0, (time - aS) / atkDur);
              if (p >= 0 && p < 1 && this.slotInterruptedStart[i] !== aS &&
                  this.slotMode[i] !== 1 && this.slotMode[i] !== 2) {
                const blend = p > 0.08 ? 0 : (blendNear ? BLEND_ATTACK_S : 0);
                startTransition(i, 1, this.slotPhase[i], p, blend);
              }
            }
          }
        } else {
          // Legacy/Mock ohne Sim-Angriffszustand: lokaler Trigger wie bisher.
          this.slotAttackCd[i] = Math.max(0, this.slotAttackCd[i] - dt);
          this.slotAttackT[i] = Math.max(0, this.slotAttackT[i] - dt);
          const pdx = heroX - x, pdz = heroZ - z;
          const pdist = Math.hypot(pdx, pdz);
          if (hv <= 0.001 && this.slotMode[i] !== 1 && this.slotMode[i] !== 2 &&
              this.slotAttackCd[i] <= 0 && pdist < 0.75 + h * 0.22) {
            const waitStep = this.tablet && !blendNear && this.slotMode[i] === 0 && speed > 0.15 && nearStepPoint(this.slotPhase[i]) > 0.06;
            if (!waitStep) {
              this.slotAttackT[i] = atkDur;
              this.slotAttackCd[i] = 2.2 + seed * 1.7 + (stableSeed(i + 97, type) - 0.5) * 0.3;
              if (pdist > 1e-4) {
                this.slotYaw[i] = turnToward(this.slotYaw[i], Math.atan2(pdx, pdz), turnRate, Math.max(dt, 0.016));
              }
              startTransition(i, 1, this.slotPhase[i], 0, blendNear ? BLEND_ATTACK_S : 0);
            }
          }
        }
        // K182: Lauern, wenn der Weg je Sekunde klein ist (nicht auf der Stelle laufen).
        if (this.slotMode[i] === 0 || this.slotMode[i] === 5) {
          const wantLurk = !justInit && speed < LURK_SPEED_MPS && hv <= 0.001 && this.slotCatchT[i] <= 0;
          // K461: laufende Ueberblendung nicht ueberschreiben (Angriff->Laufen
          // blendete 0,1 s spaeter nach Idle und sprang 0,71 m).
          const blendingNow = this.slotPrevMode[i] >= 0 && this.slotBlendDur[i] > 0 &&
            this.slotBlendT[i] < this.slotBlendDur[i];
          if (blendingNow) {
            // warten, bis die laufende Ueberblendung fertig ist
          } else if (wantLurk && this.slotMode[i] === 0) {
            if (blendNear) {
              startTransition(i, 5, IDLE_STEP_PHASE, 0, BLEND_IDLE_S);
            } else if (speed <= 0.02 || nearStepPoint(this.slotPhase[i]) <= 0.06) {
              startTransition(i, 5, IDLE_STEP_PHASE, 0, 0);
            }
          } else if (!wantLurk && this.slotMode[i] === 5) {
            if (blendNear) {
              startTransition(i, 0, IDLE_STEP_PHASE, 0, BLEND_IDLE_S);
            } else {
              startTransition(i, 0, IDLE_STEP_PHASE, 0, 0);
            }
          }
        }
        // Ueberblendgewicht (nur waehrend 0,10-0,20 s).
        let prevW = 0;
        if (this.slotPrevMode[i] >= 0 && this.slotBlendDur[i] > 0) {
          if (this.slotBlendT[i] < 0) {
            // Erster Frame des Ueberblendens: noch 100 % alter Clip (kein Sprung).
            this.slotBlendT[i] = 0;
            prevW = 1;
          } else {
            this.slotBlendT[i] = Math.min(this.slotBlendDur[i], this.slotBlendT[i] + dt);
            prevW = 1 - smoothstep01(this.slotBlendT[i] / this.slotBlendDur[i]);
            if (prevW <= 0.001) this.slotPrevMode[i] = -1;
          }
        } else if (this.slotBlendDur[i] <= 0) {
          this.slotPrevMode[i] = -1;
        }
        const age = ageArr ? ageArr[i] : 999;
        const total = emergeTotalArr ? (emergeTotalArr[i] ?? 0) : 0;
        let emerge: number;
        if (emergeTotalArr) {
          // K523: nur wer aus dem Boden steigt (emergeTotal > 0), sonst aus dem Nebel gelaufen.
          emerge = total > 0 && age < total ? Math.max(0, 1 - age / total) : 0;
        } else {
          const dur = emergeDuration(type);
          emerge = age < dur ? Math.max(0, 1 - age / dur) : 0;
        }
        const hitFlash = vatHitFlashLevel(hv);
        const hasPrev = this.slotPrevMode[i] >= 0 && prevW > 0.001;
        let fRoll = 0, fPitch = 0, fGlide = 0, fYOff = 0;
        let modeTVis = this.slotModeT[i];
        let prevModeTVis = this.slotPrevModeT[i];
        if (istFlug) {
          const fl = flugLage({
            id: c.meta.id,
            seed,
            phase: this.slotPhase[i],
            mode: this.slotMode[i],
            modeT: this.slotModeT[i],
            yawRate: this.slotYawRate[i],
            hitAge: this.slotMode[i] === 2 ? this.slotModeT[i] * hitDur : undefined,
          }, dt, this.slotBank[i]);
          this.slotBank[i] = fl.roll;
          this.slotPitch[i] = fl.pitch;
          this.slotGlide[i] = fl.glide;
          this.slotYOff[i] = fl.yOff;
          fRoll = fl.roll;
          fPitch = fl.pitch;
          fGlide = fl.glide;
          fYOff = fl.yOff;
          if (this.slotMode[i] === 1) modeTVis = flugClipT(this.slotModeT[i]);
          if (hasPrev && this.slotPrevMode[i] === 1) prevModeTVis = flugClipT(this.slotPrevModeT[i]);
        }
        // K341-FUND: gezeichnete Koerpermitte inkl. Wurzelbewegung/Ausfallschritt.
        let ox = x + knockOffX, oz = z + knockOffZ;
        const yaw = this.slotYaw[i];
        const off = this.rootOffAt(
          c, this.slotMode[i], this.slotModeT[i],
          hasPrev ? this.slotPrevMode[i] : 0,
          hasPrev ? this.slotPrevModeT[i] : 0,
          hasPrev ? prevW : 0, this.slotSize[i],
        );
        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        let dcx = ox + off.x * cy + off.z * sy;
        let dcz = oz - off.x * sy + off.z * cy;
        const sumR = enemyHeroSumRadiiM(c.meta.id);
        const minDraw = sumR * ENEMY_MIN_SEP_FACTOR;
        let ddx = dcx - heroX, ddz = dcz - heroZ;
        let dd = Math.hypot(ddx, ddz);
        if (dd < minDraw) {
          if (dd > 1e-5) { ddx /= dd; ddz /= dd; }
          else { ddx = -sy; ddz = -cy; }
          const shift = minDraw - dd;
          ox += ddx * shift; oz += ddz * shift;
          dcx += ddx * shift; dcz += ddz * shift;
          dd = minDraw;
        }
        this.slotDrawX[i] = ox;
        this.slotDrawZ[i] = oz;
        this.slotDrawnX[i] = dcx;
        this.slotDrawnZ[i] = dcz;
        if (dd < sumR * WATCHDOG_SEP_FACTOR) {
          this.slotInHeldT[i] += dt;
          if (this.slotInHeldT[i] > WATCHDOG_HOLD_S) {
            const old = inHeld.get(c.meta.id);
            if (old === undefined || dd < old) inHeld.set(c.meta.id, dd);
          }
        } else {
          this.slotInHeldT[i] = 0;
        }
        this.put(
          c, ox, oz, yaw, h,
          this.slotPhase[i], this.slotMode[i], modeTVis, hitFlash, 1,
          hasPrev ? this.slotPrevPhase[i] : this.slotPhase[i],
          hasPrev ? this.slotPrevMode[i] : 0,
          prevModeTVis,
          hasPrev ? prevW : 0,
          emerge, this.slotSize[i], 0, fYOff, i, this.slotSize[i], fRoll, fPitch, fGlide, this.slotTilt[i],
        );
        if (c.meta.id === "wisp") {
          recordWispSkullSlot(i, ox, oz, yaw, this.slotSize[i], heightNearest(ox, oz), c.meta.hover,
            this.slotMode[i], this.slotModeT[i], this.slotPhase[i],
            hasPrev ? this.slotPrevMode[i] : 0, hasPrev ? this.slotPrevModeT[i] : 0,
            hasPrev ? this.slotPrevPhase[i] : this.slotPhase[i], hasPrev ? prevW : 0);
        }
      }
      this.gegnerInHeldListe = [...inHeld].map(([id, d]) => `GEGNER IN HELD: ${id} ${d.toFixed(2)}`);
      const dying = sim.dying;
      if (dying && dying.count > 0) {
        const nd = Math.min(dying.count, 1024);
        for (let j = 0; j < nd; j++) {
          const dx0 = dying.x[j], dz0 = dying.z[j], ty = dying.type[j];
          const clipKey = ty * 100000 + Math.round(dx0 * 100) * 7 + Math.round(dz0 * 100) * 13;
          if (!this.dyingClipSeen.has(clipKey)) {
            this.dyingClipSeen.add(clipKey);
            zaehleGegner(ENEMY_LIST[ty]?.id, "todClip");
          }
          // K417: Mesh/Variante/Mode im ersten Todframe einmal festlegen und bis
          // zum Verschwinden behalten. Die mi-Suche nach dem naechsten lebenden
          // Slot darf sonst mitten im Sturz umschalten, sobald ein lebender
          // Gegner < 1,8 m herankommt (Seed/Variante/Mode springen).
          let look = this.dyingLook.get(clipKey);
          if (!look) {
            // K182: letzten lebenden Slot an derselben Stelle uebernehmen (Phase,
            // Blick, Groesse, Vorgaenger-Pose) -> kein LOD-/Oktant-/Posensprung.
            let mi = -1, bestD = 1.8;
            for (let i = 0; i < this.slotMaxInit; i++) {
              if (!this.slotInit[i] || this.slotType[i] !== ty) continue;
              const d = Math.hypot(this.slotLastX[i] - dx0, this.slotLastZ[i] - dz0);
              if (d < bestD) { bestD = d; mi = i; }
            }
            const seed = mi >= 0 ? this.slotSeed[mi] : (((dx0 * 0.137 + dz0 * 0.193 + 0.31) % 1) + 1) % 1;
            let far = this.classes.get(ty);
            if (!far) {
              this.meldeUnbereit(ENEMY_LIST[ty]?.id ?? `type${ty}`);
              far = this.fallbackVat(ty) ?? undefined;
              if (!far) continue;
            }
            const vNear = this.variantNear.get(ty);
            const vFar = this.variantFar.get(ty);
            const nearWanted = mi >= 0 ? (!this.tablet || this.nearSelected[mi] === 1) : !this.tablet;
            let c: VatClass | undefined;
            const vi = vNear && vNear.length > 0 ? Math.min(vNear.length - 1, Math.floor(seed * 997) % vNear.length) : -1;
            if (vNear && vNear.length > 0) {
              c = nearWanted ? vNear[vi] : (vFar?.[vi] ?? far);
            } else if (vFar && vFar.length > 0) {
              const vf = vFar[Math.min(vFar.length - 1, Math.floor(seed * 997) % vFar.length)];
              c = nearWanted ? (this.nearClasses.get(ty) ?? vf) : vf;
            } else {
              c = (nearWanted && this.nearClasses.get(ty)) || far;
            }
            if (c) c = this.zeichenbar(c, far, ty);
            if (!c) continue;
            look = {
              c,
              mode: (mi >= 0 ? this.slotDeath2[mi] : (seed > 0.5 ? 1 : 0)) ? 4 : 3,
              phase: mi >= 0 ? this.slotPhase[mi] : seed,
              yaw: mi >= 0 ? this.slotYaw[mi] : facingRot(dying.facing[j]),
              size: mi >= 0 ? this.slotSize[mi] : figureRenderScale(c.meta.id),
              prevMode: mi >= 0 ? this.slotMode[mi] : -1,
              prevModeT: mi >= 0 ? this.slotModeT[mi] : 0,
            };
            this.dyingLook.set(clipKey, look);
          }
          this.dyingLookSeen.add(clipKey);
          const c = look.c;
          const deathDur = Math.max(0.15, c.meta.anim?.death?.durationS ?? 0.5833);
          const age = dying.age[j];
          const p = Math.min(1, Math.max(0, age / deathDur));
          const mode = look.mode;
          const phase = look.phase;
          const yaw = look.yaw;
          const size = look.size;
          const sy = 1 - 0.18 * p;
          // K207: Flieger stuerzen mit 9,8 m/s2 bis der tiefste Punkt der
          // verformten Haut den Boden beruehrt; danach kleiner Rueckprall,
          // 0,8 s liegen, dann aufloesen. Der Versatz hebt die im Clip
          // eingebaute Hoehe auf, statt sie doppelt abzuziehen.
          // K209: schwere Koerper (Golem/Ritter) ueberblenden 0,18 s statt
          // 0,15 s (GEGNER.md 5: 0,10-0,20 s), kein harter Pose-Sprung.
          const blendDeath = enemyBodyBuild(c.meta.id) === "heavy" ? 0.18 : BLEND_DEATH_S;
          const prevW = look.prevMode >= 0 ? 1 - smoothstep01(age / blendDeath) : 0;
          const hasPrev = look.prevMode >= 0 && prevW > 0.001;
          const dissolve = Math.min(1, Math.max(0, (age - deathDur - 0.10) / 0.80));
          const isFlyer = c.meta.style === "flyer";
          // K202: 0.002 + 0.998*dissolve markiert den ganzen Tod (auch vor dem
          // Aufloesen) fuer den Asche-/Matt-Zweig im Shader; lebend = 0.
          let dissolveOut = 0.002 + 0.998 * dissolve;
          let yOff = 0;
          if (isFlyer) {
            const hover = c.meta.hover;
            const prevMode = hasPrev ? look.prevMode : 0;
            const prevModeT = hasPrev ? look.prevModeT : 0;
            const prevPhase = phase;
            const prevMix = hasPrev ? prevW : 0;
            const key = ty * 100000 + Math.round(dx0 * 100) * 7 + Math.round(dz0 * 100) * 13;
            let st = this.dyingState.get(key);
            if (istFlugArt(c.meta.id)) {
              // K205/K206: grosser Flieger faellt in 0,4..0,7 s mit dem ganzen
              // Koerper zu Boden (nicht nur tiefste Fluegelspitze), liegt >=1,2 s
              // und loest sich dann ueber 0,8 s auf.
              const curMean = hasPrev
                ? this.poseMeanLocalY(c, mode, p, phase, prevMode, prevModeT, prevPhase, prevMix)
                : this.deathMeanLocalY(c, mode, p);
              if (!st) {
                let h0Body: number;
                if (hasPrev) {
                  const liveMean = this.poseMeanLocalY(c, prevMode, prevModeT, prevPhase);
                  h0Body = hover + liveMean * size;
                } else {
                  h0Body = hover + this.deathMeanLocalY(c, mode, 0) * size;
                }
                st = { h0: h0Body, h0Body, prevAge: -1, impacted: false };
                this.dyingState.set(key, st);
              }
              this.dyingSeen.add(key);
              const h0Body = st.h0Body ?? st.h0;
              const bodyY = flugTodKoerperHoehe(c.meta.id, h0Body, age);
              yOff = bodyY - (hover + curMean * size * sy);
              dissolveOut = 0.002 + 0.998 * flugTodDissolve(c.meta.id, age, h0Body);
              const tHit = flugTodAufprall(c.meta.id, h0Body);
              if (!st.impacted && st.prevAge < tHit && age >= tHit) {
                st.impacted = true;
                const gy = heightNearest(dx0, dz0);
                this.todFx.spawn(dx0, dz0, gy, Math.max(0.7, Math.min(1.6, size * (c.meta.heightM / 1.2))));
              }
              st.prevAge = age;
            } else {
              const curMin = hasPrev
                ? this.poseMinLocalY(c, mode, p, phase, prevMode, prevModeT, prevPhase, prevMix)
                : this.deathMinLocalY(c, mode, p);
              if (!st) {
                let h0: number;
                if (hasPrev) {
                  const liveMin = this.poseMinLocalY(c, prevMode, prevModeT, prevPhase);
                  h0 = hover + liveMin * size;
                } else {
                  h0 = hover + this.deathMinLocalY(c, mode, 0) * size;
                }
                st = { h0, prevAge: -1, impacted: false };
                this.dyingState.set(key, st);
              }
              this.dyingSeen.add(key);
              const h0 = st.h0;
              yOff = todMinHeight(h0, age) - (hover + curMin * size * sy);
              dissolveOut = 0.002 + 0.998 * todDissolve(h0, age);
              const tHit = todImpactTime(h0);
              if (!st.impacted && st.prevAge < tHit && age >= tHit) {
                st.impacted = true;
                const gy = heightNearest(dx0, dz0);
                this.todFx.spawn(dx0, dz0, gy, Math.max(0.7, Math.min(1.6, size * (c.meta.heightM / 1.2))));
              }
              st.prevAge = age;
            }
          }
          // K341-FUND: Sterbende kippen vom Helden WEG (Todesclip faellt nach
          // vorn; negative Z-Skalierung spiegelt den Fall nach hinten, ohne
          // dass die Figur im Todesframe um 180 Grad springt).
          const prevTVis = hasPrev && istFlugArt(c.meta.id) && look.prevMode === 1
            ? flugClipT(look.prevModeT) : (hasPrev ? look.prevModeT : 0);
          const elem = dying.kind ? dying.kind[j] : 0;
          this.put(c, dx0, dz0, yaw, c.meta.heightM, phase, mode, p, 0,
            c.meta.id === "wisp" ? 1 : 1 - 0.18 * p,
            phase,
            hasPrev ? look.prevMode : 0,
            prevTVis,
            hasPrev ? prevW : 0,
            0, size, dissolveOut, yOff, -1, -size, 0, 0, 0, 0, deathCodeFor(c.meta.id, elem));
          if (c.meta.id === "wisp") {
            recordWispSkullDying(j, dx0, dz0, yaw, size, heightNearest(dx0, dz0), c.meta.hover,
              mode, p, phase,
              hasPrev ? look.prevMode : 0, hasPrev ? look.prevModeT : 0,
              phase, hasPrev ? prevW : 0);
          }
        }
        for (const k of this.dyingState.keys()) if (!this.dyingSeen.has(k)) this.dyingState.delete(k);
        this.dyingSeen.clear();
        for (const k of this.dyingLook.keys()) if (!this.dyingLookSeen.has(k)) this.dyingLook.delete(k);
        this.dyingLookSeen.clear();
        this.dyingClipSeen.clear();
      } else if (this.dyingState.size > 0 || this.dyingLook.size > 0) {
        this.dyingState.clear();
        this.dyingLook.clear();
        this.dyingLookSeen.clear();
        this.dyingClipSeen.clear();
      }
      this.todFx.update(dt);
    }

    if (this.override && this.overrideAdditive) {
      for (const o of this.override) putOverride(o);
    }

    // K406-neu: hoechstens 16 naechste Fern-Gegner werfen in die Laternenkarte.
    for (const c of allVat) {
      if (c.shadowCast) (c.shadowCast.array as Float32Array).fill(0, 0, Math.max(0, c.count));
    }
    if (this.shadowCand.length > 0) {
      this.shadowCand.sort((a, b) => a.d2 - b.d2);
      const max = Math.min(16, this.shadowCand.length);
      for (let i = 0; i < max; i++) {
        const k = this.shadowCand[i];
        if (k.c.shadowCast) (k.c.shadowCast.array as Float32Array)[k.idx] = 1;
      }
    }
    for (const c of allVat) {
      if (c.shadowCast && c.count > 0) c.shadowCast.needsUpdate = true;
    }

    // K149/LRZ: aktive Klassen von vorn (naechste Instanz zur Kamera) nach
    // hinten sortieren; negative renderOrder (-N..-1) haelt alle Gegner nach
    // dem Himmel (-1000) und vor dem Boden (0).
    const active = allVat.filter((c) => c.count > 0).sort((a, b) => a.minDist2 - b.minDist2);
    for (let i = 0; i < active.length; i++) active[i].mesh.renderOrder = i - active.length;
    for (const c of allVat) {
      if (c.count > 0 && !c.hochgeladen) this.queueNetz(c);
      // Ein lebender Gegner ist IMMER zu sehen (26.12.: PC zeigte nur Schatten).
      c.mesh.visible = c.count > 0;
      c.mesh.count = c.count;
      if (c.silhouette) {
        c.silhouette.visible = c.count > 0;
        c.silhouette.count = c.count;
        if (c.count > 0) {
          c.silhouette.instanceMatrix.needsUpdate = true;
          c.silhouette.renderOrder = c.mesh.renderOrder;
        }
      }
      if (c.count > 0) {
        c.mesh.instanceMatrix.needsUpdate = true;
        c.anim.needsUpdate = true;
        c.anim2.needsUpdate = true;
        c.emerge.needsUpdate = true;
        c.dissolve.needsUpdate = true;
        if (c.death) c.death.needsUpdate = true;
      }
    }
    this.shadows.visible = this.shadowCount > 0 && this.shadowsEnabled;
    this.shadows.count = this.shadowCount;
    if (this.shadowCount > 0) this.shadows.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// Sprite-Vergleichsvariante (nur Skelett, 8 Richtungen x 8 Frames, 256 px)
// ---------------------------------------------------------------------------
export class SkeletonSpriteLayer {
  readonly mesh: THREE.InstancedMesh;
  private shadows: THREE.InstancedMesh;
  private data: THREE.InstancedBufferAttribute;
  private material: THREE.ShaderMaterial;
  private count = 0;
  private override: FigureInstanceOverride[] | null = null;
  private scratchMat = new THREE.Matrix4();
  private scratchPos = new THREE.Vector3();
  private scratchQuat = new THREE.Quaternion();
  private scratchScale = new THREE.Vector3();
  private shadowQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  enabled = false;
  heightM = 1.12;
  readonly ready: Promise<boolean>;

  constructor(scene: THREE.Scene, heightM = 1.12, tablet = false) {
    this.heightM = heightM;
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    this.shadows = new THREE.InstancedMesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ map: makeFigureShadowTexture(), transparent: true, depthWrite: false }),
      64,
    );
    this.shadows.count = 0;
    this.shadows.visible = false;
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    scene.add(this.shadows);
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0);
    const data = new THREE.InstancedBufferAttribute(new Float32Array(1024 * 3), 3);
    data.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aSprite", data);
    this.data = data;
    const uniforms = {
      uAtlas: { value: new THREE.Texture() },
      uNormal: { value: new THREE.Texture() },
      uLantern: { value: new THREE.Vector3() },
      uMoonDir: { value: new THREE.Vector3(-0.8, 0.3, -0.52).normalize() },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 aSprite;
        varying vec2 vUv;
        varying vec3 vWorld;
        varying vec3 vSprite;
        void main() {
          vUv = uv;
          vSprite = aSprite;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        uniform sampler2D uNormal;
        uniform vec3 uLantern;
        uniform vec3 uMoonDir;
        varying vec2 vUv;
        varying vec3 vWorld;
        varying vec3 vSprite;
        void main() {
          float frame = floor(vSprite.x + 0.5);
          float dir = floor(vSprite.y + 0.5);
          vec2 cell = vec2(mod(frame, 8.0), mod(dir, 8.0));
          vec2 uv = (cell + vec2(vUv.x, 1.0 - vUv.y)) / 8.0;
          vec4 tex = texture2D(uAtlas, uv);
          float spriteCov = smoothstep(0.45, 0.45 + max(fwidth(tex.a), 1e-4), tex.a);
          if (spriteCov <= 0.0) discard;
          vec3 albedo = pow(tex.rgb, vec3(2.2));
          vec3 nrm = texture2D(uNormal, uv).rgb * 2.0 - 1.0;
          vec3 N = normalize(vec3(nrm.x, nrm.y, -nrm.z));
          vec3 L = uLantern - vWorld;
          float dist = length(L);
          L /= max(dist, 0.001);
          float near = clamp(1.0 - dist / 3.6, 0.0, 1.0);
          float att = near * near * 2.2;
          float ndl = max(dot(N, L), 0.0);
          vec3 warm = vec3(1.0, 0.72, 0.42);
          vec3 cool = vec3(0.48, 0.62, 0.95);
          float moon = max(dot(N, uMoonDir), 0.0);
          vec3 light = vec3(0.22, 0.26, 0.34) + cool * moon * 0.55
                     + warm * (ndl * att + 0.18 * att);
          vec3 V = normalize(cameraPosition - vWorld);
          float rim = pow(1.0 - max(dot(N, V), 0.0), 2.0) * (0.12 + 0.25 * near);
          vec3 col = albedo * light + cool * rim * 0.35;
          col += vec3(1.0, 0.42, 0.18) * vSprite.z * 0.9;
          gl_FragColor = vec4(col, spriteCov);
        }
      `,
      alphaToCoverage: true,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.material, 1024);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.name = "fig3d-skeleton-sprites";
    scene.add(this.mesh);
    this.ready = (async () => {
      if (tablet) return false; // Vergleichsmodus: auf dem Tablet nicht laden (42 MB VRAM)
      try {
        const [a, n] = await Promise.all([
          new THREE.TextureLoader().loadAsync(`${BASE}/skeleton/sprite.png`),
          new THREE.TextureLoader().loadAsync(`${BASE}/skeleton/sprite_normal.png`),
        ]);
        a.colorSpace = THREE.NoColorSpace;
        a.minFilter = THREE.LinearFilter;
        a.magFilter = THREE.LinearFilter;
        a.generateMipmaps = false;
        n.colorSpace = THREE.NoColorSpace;
        n.minFilter = THREE.LinearFilter;
        n.magFilter = THREE.LinearFilter;
        n.generateMipmaps = false;
        uniforms.uAtlas.value = a;
        uniforms.uNormal.value = n;
        return true;
      } catch {
        return false;
      }
    })();
  }

  setOverride(list: FigureInstanceOverride[] | null): void {
    this.override = list;
  }

  stats(): { instances: number; drawCalls: number; triangles: number } {
    const n = this.count;
    return {
      instances: n,
      drawCalls: n > 0 ? 2 : 0,
      triangles: n * 4, // 2 Dreiecke Sprite + 2 Dreiecke Kontaktschatten je Instanz
    };
  }

  update(_sim: SimView, lantern: THREE.Vector3, time: number): void {
    if (!this.enabled) {
      this.mesh.visible = false;
      this.mesh.count = 0;
      this.shadows.visible = false;
      this.shadows.count = 0;
      return;
    }
    (this.material.uniforms.uLantern.value as THREE.Vector3).copy(lantern);
    const list = this.override ?? [];
    let n = 0;
    for (const o of list) {
      if (n >= 1024) break;
      const gy = heightNearest(o.x, o.z);
      this.scratchPos.set(o.x, gy, o.z);
      this.scratchQuat.identity();
      this.scratchScale.set(this.heightM, this.heightM, 1);
      this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
      this.mesh.setMatrixAt(n, this.scratchMat);
      const s = this.heightM * 0.62;
      this.scratchPos.set(o.x, gy + 0.035, o.z);
      this.scratchScale.set(s, s, 1);
      this.scratchMat.compose(this.scratchPos, this.shadowQuat, this.scratchScale);
      this.shadows.setMatrixAt(n, this.scratchMat);
      const frame = ((o.frame ?? 0) + Math.floor(time * 10)) % 8;
      const dir = spriteDirForFacing(o.facing);
      const a = this.data.array as Float32Array;
      a[n * 3] = frame;
      a[n * 3 + 1] = dir;
      a[n * 3 + 2] = o.hit ?? 0;
      n++;
    }
    this.count = n;
    this.mesh.visible = n > 0;
    this.mesh.count = n;
    this.shadows.visible = n > 0;
    this.shadows.count = n;
    if (n > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.data.needsUpdate = true;
      this.shadows.instanceMatrix.needsUpdate = true;
    }
  }
}

// ---------------------------------------------------------------------------
// Helden (Mira, Kael) als echte animierte 3D-Modelle
// ---------------------------------------------------------------------------
/**
 * K303: Handflaeche/Faust fuer den Feuerball-Ursprung (Weltkoordinaten).
 * Wird jeden Frame fuer Mira aktualisiert; spellVfx liest nur.
 */
export interface MiraCastVfxState {
  active: boolean;
  kind: CastGestureKind | null;
  weight: number;
  gather: number;
  impulse: number;
  rapid: boolean;
  palm: THREE.Vector3;
  hand: THREE.Vector3;
  /** Freie Hand (handL) und Laterne: Startpunkte fuer Nebengeschosse. */
  offHand: THREE.Vector3;
  lantern: THREE.Vector3;
}
export const miraCastVfx: MiraCastVfxState = {
  active: false,
  kind: null,
  weight: 0,
  gather: 0,
  impulse: 0,
  rapid: false,
  palm: new THREE.Vector3(),
  hand: new THREE.Vector3(),
  offHand: new THREE.Vector3(),
  lantern: new THREE.Vector3(),
};

interface QuatTrackData {
  times: Float32Array;
  values: Float32Array;
}
type UpperOverlay = Partial<Record<string, QuatTrackData>>;

interface AnimatedFigure {
  id: string;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  current: string;
  attackT: number;
  hitT: number;
  deathT: number;
  heightM: number;
  mats: THREE.MeshStandardMaterial[];
  uLantern: { value: THREE.Vector3 };
  bones: {
    lantern?: THREE.Object3D;
    body?: THREE.Object3D;
    pelvis?: THREE.Object3D;
    spine?: THREE.Object3D;
    chest?: THREE.Object3D;
    neck?: THREE.Object3D;
    head?: THREE.Object3D;
    cloakA?: THREE.Object3D;
    cloakB?: THREE.Object3D;
  };
  upperCast?: UpperOverlay;
  upperTurn?: UpperOverlay;
  upperHit?: UpperOverlay;
  /** K316: Rueckstoss des Treffers (Richtung vom Angreifer weg, 0..1). */
  hitDirX: number;
  hitDirZ: number;
  hitPush: number;
  boneMap: Record<string, THREE.Object3D>;
  dead: boolean;
  /** Laufzustand (K23): Phase aus zurueckgelegtem Weg, weiche Drehung. */
  walkPhase: number;
  runPhase: number;
  startPhase: number;
  idleT: number;
  stopT: number;
  stopDur: number;
  startDur: number;
  startActive: boolean;
  stopActive: boolean;
  castT: number;
  castDur: number;
  turnT: number;
  prevX: number;
  prevZ: number;
  hasPrev: boolean;
  lastSpeed: number;
  wasMoving: boolean;
  /** Weicher Uebergang Stand -> Gang (0..1) und geglaettetes Tempo (m/s). */
  moveBlend: number;
  speedSmooth: number;
  speedQHist: number[];
  springs: {
    lanternX: SpringState;
    lanternZ: SpringState;
    cloakX: SpringState;
    cloakZ: SpringState;
    cloak2X: SpringState;
    cloak2Z: SpringState;
  };
}

const UPPER_BONES = ["spine", "chest", "neck", "head", "armL_upper", "armL_lower", "handL", "armR_upper", "armR_lower", "handR", "lantern"];
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

function buildUpperOverlay(clip: THREE.AnimationClip | undefined): UpperOverlay | undefined {
  if (!clip) return undefined;
  const out: UpperOverlay = {};
  for (const bn of UPPER_BONES) {
    const tr = clip.tracks.find((t) => t.name === `${bn}.quaternion`);
    if (!tr) continue;
    out[bn] = { times: tr.times as Float32Array, values: tr.values as Float32Array };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sampleQuatTrack(tr: QuatTrackData, time: number, out: THREE.Quaternion): THREE.Quaternion {
  const times = tr.times;
  const n = times.length;
  if (n === 0) return out.identity();
  if (time <= times[0] || n === 1) {
    const v = tr.values;
    return out.set(v[0], v[1], v[2], v[3]);
  }
  if (time >= times[n - 1]) {
    const o = (n - 1) * 4, v = tr.values;
    return out.set(v[o], v[o + 1], v[o + 2], v[o + 3]);
  }
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= time) lo = mid; else hi = mid;
  }
  const t0 = times[lo], t1 = times[hi];
  const a = t1 > t0 ? (time - t0) / (t1 - t0) : 0;
  const v = tr.values, o0 = lo * 4, o1 = hi * 4;
  _q1.set(v[o0], v[o0 + 1], v[o0 + 2], v[o0 + 3]);
  _q2.set(v[o1], v[o1 + 1], v[o1 + 2], v[o1 + 3]);
  return out.copy(_q1).slerp(_q2, a);
}

async function applyTabletFigureMaps(
  gltf: { scene: THREE.Group },
  id: string,
): Promise<void> {
  // K509: Ohne ASTC (Tablet-Profil im PC-Browser) laufen dieselben Tablet-Karten
  // als PNG-Fallback durch denselben Shader-Pfad (Lambert, NoColorSpace+sRGB-
  // Decode, Held-Licht). Sonst testet der PC-Browser einen anderen Pfad als das Geraet.
  const astc = astcUploadSupported();
  const cache = new Map<string, THREE.Texture | null>();
  const figSkip = new Set(String(new URLSearchParams(location.search).get("figskip") ?? "").split(","));
  const getTex = async (role: string, colorSpace: THREE.ColorSpace): Promise<THREE.Texture | null> => {
    if (figSkip.has(role)) return null;
    if (cache.has(role)) return cache.get(role) ?? null;
    let t: THREE.Texture | null = null;
    if (astc) {
      t = await loadAstcKtx2(`${BASE}/${id}/${role}.ktx2`, { colorSpace, anisotropy: 4 });
    } else {
      try {
        t = await new THREE.TextureLoader().loadAsync(`${BASE}/${id}/${role}.png`);
        t.flipY = false;
        t.colorSpace = colorSpace;
        t.anisotropy = 4;
        t.wrapS = THREE.ClampToEdgeWrapping;
        t.wrapT = THREE.ClampToEdgeWrapping;
        t.needsUpdate = true;
      } catch { t = null; }
    }
    cache.set(role, t);
    return t;
  };
  const tabletMaps = await loadTabletMaps();
  // Gegner folgen tablet-maps.json; Held/Boss (nicht in der Liste) laden wie PC
  // auch die Rauheitskarte (K65).
  const allowRoughness = tabletMaps[id] ? tabletMaps[id].roughness === true : id === "mira";
  const oldTextures = new Set<THREE.Texture>();
  const mats: THREE.MeshStandardMaterial[] = [];
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (m && "map" in m) mats.push(m);
  });
  for (const m of mats) {
    const slots: [keyof THREE.MeshStandardMaterial, string, THREE.ColorSpace][] = [
      ["map", "albedo", THREE.NoColorSpace],
      ["normalMap", "normal", THREE.NoColorSpace],
      ["emissiveMap", "emissive", THREE.NoColorSpace],
      ["roughnessMap", "roughness", THREE.NoColorSpace],
    ];
    let mapReplaced = false;
    for (const [slot, role, cs] of slots) {
      if (role === "normal") {
        // K353: Mira bekommt die Normalenkarte zurueck (Falten/Mantel);
        // Bosse bleiben auf dem Tablet ohne (K149-Budget).
        const curN = m.normalMap;
        if (id === "mira" && knackigNormals(KNORM_MIRA)) {
          const tex = await getTex(role, cs);
          if (curN) oldTextures.add(curN);
          if (tex) (m as unknown as Record<string, unknown>)[slot] = tex;
          continue;
        }
        if (curN) {
          oldTextures.add(curN);
          m.normalMap = null;
        }
        continue;
      }
      if (role === "roughness" && !allowRoughness) {
        // Konstante weisse Rauheit: Sampler sparen, Wert 1.0 wie PC-Map.
        const curR = m.roughnessMap;
        if (curR) {
          oldTextures.add(curR);
          m.roughnessMap = null;
          if (m.metalnessMap === curR) m.metalnessMap = null;
        }
        m.roughness = 1.0;
        continue;
      }
      const cur = m[slot] as THREE.Texture | null | undefined;
      // model.tablet.glb hat keine Bilder mehr: extras.karten sagt, welche Karte das Material braucht.
      const soll = Array.isArray(m.userData?.karten) && (m.userData.karten as string[]).includes(role);
      if (!cur && !soll) continue;
      const tex = await getTex(role, cs);
      if (!tex) {
        if (soll) throw new Error(`${id}: Karte ${role}.ktx2 fehlt - Figur waere weiss`);
        continue;
      }
      if (cur) oldTextures.add(cur);
      (m as unknown as Record<string, unknown>)[slot] = tex;
      if (slot === "map") mapReplaced = true;
      if (cur && slot === "roughnessMap" && m.metalnessMap === cur) m.metalnessMap = tex;
    }
    if (mapReplaced) {
      // KTX2-Albedo/Emissive sind sRGB-kodiert (NoColorSpace) -> im Shader dekodieren.
      if (m.map) m.map.colorSpace = THREE.NoColorSpace;
      if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.NoColorSpace;
      patchTabletSrgbMaps(m);
    }
    // Tablet: kein Metallglanz an Figuren (Moorleichen matte Haut/Stoff).
    m.metalness = 0;
    if (m.metalnessMap) m.metalnessMap = null;
    if (allowRoughness) m.roughness = Math.max(0.7, Math.min(0.9, m.roughness ?? 0.82));
    m.needsUpdate = true;
  }
  // K149: Bosse auf dem Tablet als Lambert (diffus/matt) statt PBR-GGX wie
  // die VAT-Gegner (K120) — bei 15:00 (Boss + 45 Gegner) fehlte sonst die
  // Restzeit fuer 0/12 Fenster >37 ms. Farben/Emissive bleiben, K109-Held
  // (Mira/Kael) bleibt unveraendert MeshStandard.
  {
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = mesh.material as THREE.MeshStandardMaterial;
      if (!m || !("map" in m)) return;
      const lam = new THREE.MeshLambertMaterial({
        name: m.name,
        map: m.map ?? null,
        emissiveMap: m.emissiveMap ?? null,
        emissive: m.emissive ? m.emissive.clone() : new THREE.Color(0x000000),
        emissiveIntensity: m.emissiveIntensity,
        color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
        transparent: m.transparent,
        opacity: m.opacity,
        alphaTest: m.alphaTest,
        alphaToCoverage: (m.alphaTest ?? 0) > 0,
        normalMap: m.normalMap ?? null,
        normalScale: m.normalScale ? m.normalScale.clone() : new THREE.Vector2(1, 1),
        normalMapType: m.normalMapType,
        side: m.side,
        depthWrite: m.depthWrite,
        fog: false,
      });
      lam.userData.lfTabletSrgb = m.userData.lfTabletSrgb;
      lam.userData.lfTabletSrgbPatched = m.userData.lfTabletSrgbPatched;
      lam.onBeforeCompile = m.onBeforeCompile;
      lam.customProgramCacheKey = m.customProgramCacheKey;
      mesh.material = lam;
    });
  }
  for (const t of oldTextures) t.dispose();
}

const HERO_CLIP_NAMES = new Set(["attack", "cast", "death", "hit", "idle", "run", "start", "stop", "turn", "walk"]);
/** K109: Blender-Export haengt bei LOD-GLBs den Armature-Suffix an ("idle_mira_arm"). */
export function canonicalHeroClipName(raw: string): string {
  if (HERO_CLIP_NAMES.has(raw)) return raw;
  const base = raw.split("_")[0];
  return HERO_CLIP_NAMES.has(base) ? base : raw;
}

function setupGltfFigure(
  gltf: { scene: THREE.Group; animations: THREE.AnimationClip[] },
  id: string,
  heightM: number,
  heroLayer1 = false,
): AnimatedFigure {
  const root = new THREE.Group();
  root.name = `fig3d-${id}`;
  root.add(gltf.scene);
  const mats: THREE.MeshStandardMaterial[] = [];
  const uLantern = { value: new THREE.Vector3() };
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = !heroLayer1;
    mesh.receiveShadow = false;
    // Held auf Layer 1: die Szene-Laterne (Punktlicht im Spielerzentrum) wuerde
    // sonst von INNEN auf den Helden scheinen und ihn weiss ausbrennen. Der
    // Held bekommt Mond/Hemisphaere (Layer 1 aktiviert) + eigenes warmes Licht.
    if (heroLayer1) mesh.layers.set(1);
    // K406-neu: Mira wirft in die Laternenkarte (Layer 2), nicht in den Mond.
    if (heroLayer1 && id === "mira") {
      mesh.castShadow = true;
      mesh.layers.enable(2);
    }
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (m && "map" in m) {
      if (!m.userData.lfTabletSrgb) {
        if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
        if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      }
      if (m.normalMap) m.normalMap.colorSpace = THREE.NoColorSpace;
      // K353 PC: Figurenkarten mit 8x anisotropem Filtern (Tablet-KTX2 bleibt 4x).
      for (const t of [m.map, m.normalMap, m.emissiveMap, m.roughnessMap]) {
        if (t && !(t as unknown as { isCompressedTexture?: boolean }).isCompressedTexture) t.anisotropy = 8;
      }
      // AO steckt bereits in der Farbkarte (gk-Bake) -> keine doppelte AO.
      m.aoMap = null;
      m.alphaToCoverage = (m.alphaTest ?? 0) > 0;
      // Held: Laternenglas nicht ausbrennen (Form/Kafig bleibt lesbar).
      m.emissiveIntensity = heroLayer1 ? 0.25 : 1.2;
      m.roughness = 0.82;
      if (heroLayer1 && (id === "mira" || id === "kael")) {
        // K509: Mira UND Kael bekommen Mantel-Gradierung/Tuch (Mantel dunkel-
        // blaugrau, Tuch dunkelrot). Bind-Pose-Massstab: quantisierte Tablet-
        // Netze (KHR_mesh_quantization) liefern position in [-1,1], PC in Metern.
        const posAttr = mesh.geometry?.getAttribute?.("position") as { normalized?: boolean } | undefined;
        const maxAbs = id === "kael" ? 1.991 : 1.70066;
        m.userData.lfHeroLocalScale = posAttr?.normalized ? maxAbs : 1;
        m.userData.lfHeroHeight = maxAbs;
        if (id === "mira" && /^(mira_render|RETOPO_MAT)/.test(m.name)) {
          m.userData.lfHeroBody = true;
          if (m.name === "mira_render") m.color.multiplyScalar(0.45);
        } else if (id === "kael" && /^(spiel|RETOPO_MAT|mira_render)/.test(m.name)) {
          m.userData.lfHeroBody = true;
        } else if (m.name === "lantern_glass" || m.name === "lantern_glass-tablet") {
          m.color.setRGB(0.55, 0.38, 0.16);
          m.emissiveIntensity = m.name === "lantern_glass" ? 0.65 : 0.25;
          m.roughness = 0.35;
        } else if (m.name === "lantern_iron" || m.name === "lantern_iron-tablet") {
          m.color.setRGB(0.14, 0.12, 0.10);
          m.roughness = 0.5;
        }
      }
      m.metalness = 0.0;
      m.side = THREE.DoubleSide;
      // Kein Szenen-Nebel auf Figuren: auf 25 m Kameraabstand wuerde der
      // blaugraue Moor-Nebel dunkle Figuren auswaschen (Zielbild: Figuren
      // im Fokus, Nebel nur hinten).
      m.fog = false;
      patchFigurePointLights(m, "lf-fig-pbr-v1");
      m.needsUpdate = true;
      mats.push(m);
    }
  });
  // K509: Mira-Laterne auf <= 0,25 m verkleinern (Modell bleibt, nur Rahmen/
  // Glas um den gemeinsamen Bind-Mittelpunkt skaliert; haengt am lantern-Bone).
  if (id === "mira") {
    const lanMeshes: THREE.Mesh[] = [];
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const mn = (mesh.material as THREE.Material | undefined)?.name ?? "";
      if (mesh.isMesh && /^lantern_(iron|glass)/.test(mn)) lanMeshes.push(mesh);
    });
    if (lanMeshes.length) {
      const box = new THREE.Box3();
      for (const mesh of lanMeshes) { mesh.geometry.computeBoundingBox(); if (mesh.geometry.boundingBox) box.union(mesh.geometry.boundingBox); }
      const c = box.getCenter(new THREE.Vector3());
      for (const mesh of lanMeshes) {
        const pos = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          pos.setXYZ(i, c.x + (pos.getX(i) - c.x) * 0.76, c.y + (pos.getY(i) - c.y) * 0.76, c.z + (pos.getZ(i) - c.z) * 0.76);
        }
        pos.needsUpdate = true;
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
      }
    }
  }
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const actions: Record<string, THREE.AnimationAction> = {};
  const clipByName: Record<string, THREE.AnimationClip> = {};
  for (const clip of gltf.animations) {
    // K109: Mira-MittellOD (model_mid.glb) traegt Blender-Suffixe wie
    // "idle_mira_arm"; ohne Normalisierung blieb sie in der A-Pose stehen.
    const name = canonicalHeroClipName(clip.name);
    clipByName[name] = clip;
    const act = mixer.clipAction(clip);
    actions[name] = act;
    act.timeScale = 0; // K23: Zeiten werden aus Weg/Phase gesetzt, nicht gemischt
  }
  for (const name of ["attack", "cast", "hit", "death", "stop", "start"]) {
    const a = actions[name];
    if (a) {
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
    }
  }
  for (const name of ["idle", "walk", "run", "turn"]) {
    const a = actions[name];
    if (a) a.setLoop(THREE.LoopRepeat, Infinity);
  }
  for (const a of Object.values(actions)) {
    a.enabled = true;
    a.setEffectiveWeight(0);
    a.play();
  }
  let lantern: THREE.Object3D | undefined;
  let body: THREE.Object3D | undefined;
  let pelvis: THREE.Object3D | undefined;
  let spine: THREE.Object3D | undefined;
  let chest: THREE.Object3D | undefined;
  let neck: THREE.Object3D | undefined;
  let head: THREE.Object3D | undefined;
  let cloakA: THREE.Object3D | undefined;
  let cloakB: THREE.Object3D | undefined;
  const boneMap: Record<string, THREE.Object3D> = {};
  gltf.scene.traverse((o) => {
    if (o.name === "lantern") lantern = o;
    else if (o.name === "body") body = o;
    else if (o.name === "pelvis") pelvis = o;
    else if (o.name === "spine") spine = o;
    else if (o.name === "chest") chest = o;
    else if (o.name === "neck") neck = o;
    else if (o.name === "head") head = o;
    else if (o.name === "cloak_a") cloakA = o;
    else if (o.name === "cloak_b") cloakB = o;
    if (o.name && (o as THREE.Bone).isBone) boneMap[o.name] = o;
  });
  const castClip = clipByName.cast ?? clipByName.attack;
  const upperCast = buildUpperOverlay(clipByName.cast);
  const upperTurn = buildUpperOverlay(clipByName.turn);
  const upperHit = buildUpperOverlay(clipByName.hit);
  const mkSpring = (): SpringState => ({ x: 0, v: 0 });
  return {
    id, root, mixer, actions, current: "idle", attackT: 0, hitT: 0, deathT: 0, heightM, mats, uLantern,
    bones: { lantern, body, pelvis, spine, chest, neck, head, cloakA, cloakB },
    upperCast, upperTurn, upperHit, hitDirX: 0, hitDirZ: 0, hitPush: 0, boneMap, dead: false,
    walkPhase: 0, runPhase: 0, startPhase: 0, idleT: 0, stopT: 0,
    stopDur: actions.stop?.getClip().duration ?? 0.3,
    startDur: actions.start?.getClip().duration ?? 0.2,
    startActive: false, stopActive: false,
    castT: 0, castDur: castClip?.duration ?? 0.5,
    turnT: 0, prevX: 0, prevZ: 0, hasPrev: false, lastSpeed: 0, wasMoving: false,
    moveBlend: 0, speedSmooth: 0, speedQHist: [],
    springs: { lanternX: mkSpring(), lanternZ: mkSpring(), cloakX: mkSpring(), cloakZ: mkSpring(), cloak2X: mkSpring(), cloak2Z: mkSpring() },
  };
}

function playAction(fig: AnimatedFigure, name: string, fade = 0.12): void {
  const next = fig.actions[name];
  if (!next) return;
  if (fig.current === name && name === "walk") return;
  const prev = fig.actions[fig.current];
  next.reset();
  if (name === "walk") {
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = false;
  }
  next.play();
  if (prev && prev !== next) prev.crossFadeTo(next, fade, false);
  fig.current = name;
}

const HERO_ACTION_NAMES = ["idle", "walk", "run", "start", "stop", "hit", "attack", "cast", "death", "turn"] as const;
const heroW: Record<string, number> = {};
const heroQSort = new Float32Array(9);
const heroWp = new THREE.Vector3();
const EMPTY_ANIM: FigureAnimMeta = {};
function heroActionDur(A: Record<string, THREE.AnimationAction>, name: string): number {
  return A[name]?.getClip().duration ?? 1;
}
function heroSetW(A: Record<string, THREE.AnimationAction>, name: string, val: number): void {
  if (A[name]) heroW[name] = Math.max(0, Math.min(1, val));
}

const _gAxis = new THREE.Vector3();
const _gRootQ = new THREE.Quaternion();
const _gParentQ = new THREE.Quaternion();
const _gDelta = new THREE.Quaternion();
const _gLocal = new THREE.Quaternion();
const _gInv = new THREE.Quaternion();
const _heroPalm = new THREE.Vector3();
const _heroHandDir = new THREE.Vector3();
const _aimShoulder = new THREE.Vector3();
const _aimHand = new THREE.Vector3();
const _aimQ = new THREE.Quaternion();

/** Dreht einen Knochen um eine Achse im Modellraum (x rechts, y hoch, z vorn). */
function rotateBoneModel(fig: AnimatedFigure, boneName: string, ax: number, ay: number, az: number, angle: number): void {
  if (Math.abs(angle) < 1e-5) return;
  const bone = fig.boneMap[boneName];
  if (!bone || !bone.parent) return;
  fig.root.getWorldQuaternion(_gRootQ);
  bone.parent.getWorldQuaternion(_gParentQ);
  _gAxis.set(ax, ay, az).applyQuaternion(_gRootQ).normalize();
  _gDelta.setFromAxisAngle(_gAxis, angle);
  _gInv.copy(_gParentQ).invert();
  _gLocal.copy(_gInv).multiply(_gDelta).multiply(_gParentQ);
  bone.quaternion.premultiply(_gLocal).normalize();
}

/** Dreht einen Knochen um eine Welt-Rotationsdifferenz (Zielhilfe Schulter). */
function rotateBoneWorldQuat(fig: AnimatedFigure, boneName: string, qWorld: THREE.Quaternion): void {
  const bone = fig.boneMap[boneName];
  if (!bone || !bone.parent) return;
  bone.parent.getWorldQuaternion(_gParentQ);
  _gInv.copy(_gParentQ).invert();
  _gLocal.copy(_gInv).multiply(qWorld).multiply(_gParentQ);
  bone.quaternion.premultiply(_gLocal).normalize();
}

/** K303: Miras Zauber-Geste (rechte freie Hand; Linke/Laterne bleiben unberuehrt). */
function applyMiraCastPose(fig: AnimatedFigure, pose: GesturePose, facing: number, playerX: number, playerZ: number): void {
  const w = pose.weight;
  const imp = pose.impulse;
  if (w <= 0.0001 && imp <= 0.0001) return;
  fig.root.updateMatrixWorld(true);
  // Zielwinkel auf die Kette verteilen (Becken 20 %, Spine 40 %, Schulter 25 %,
  // Kopf 15 %), weich in 0,12 s; ueber 100 Grad dreht die Wurzel (in update).
  const chainBlend = smooth01(0, 0.06, w);
  if (pose.hasAim && chainBlend > 0) {
    const dx = pose.aimX - playerX;
    const dz = pose.aimZ - playerZ;
    if (Math.hypot(dx, dz) > 0.05) {
      const aimYaw = Math.atan2(dx, dz);
      const delta = shortestAngle(facing, aimYaw);
      const clamped = Math.max(-CHAIN_MAX_RAD, Math.min(CHAIN_MAX_RAD, delta));
      const chain = castChainYaw(clamped, pose.age);
      rotateBoneModel(fig, "pelvis", 0, 1, 0, chain.pelvis * chainBlend);
      rotateBoneModel(fig, "spine", 0, 1, 0, chain.spine * chainBlend);
      rotateBoneModel(fig, "chest", 0, 1, 0, chain.chest * chainBlend);
      rotateBoneModel(fig, "head", 0, 1, 0, chain.head * chainBlend);
    }
  }
  if (pose.kind === "throw") {
    // Wurf: freie Hand von der Huefte nach vorn, beim Schuss vorn.
    rotateBoneModel(fig, "armR_upper", 1, 0, 0, (-1.36 - 0.24 * imp) * w);
    rotateBoneModel(fig, "armR_upper", 0, 1, 0, -0.28 * w);
    rotateBoneModel(fig, "armR_lower", 1, 0, 0, (-0.32 - 0.18 * imp) * w);
    rotateBoneModel(fig, "handR", 1, 0, 0, 0.35 * w);
  } else if (pose.kind === "summon") {
    // Rufen: Hand steil nach oben, Blick hoch.
    rotateBoneModel(fig, "armR_upper", 1, 0, 0, (-2.79 - 0.18 * imp) * w);
    rotateBoneModel(fig, "armR_upper", 0, 1, 0, -0.21 * w);
    rotateBoneModel(fig, "armR_lower", 1, 0, 0, -0.14 * w);
    rotateBoneModel(fig, "handR", 1, 0, 0, -0.18 * w);
    rotateBoneModel(fig, "spine", 1, 0, 0, -0.06 * w);
    rotateBoneModel(fig, "chest", 1, 0, 0, -0.08 * w);
    rotateBoneModel(fig, "neck", 1, 0, 0, -0.14 * w);
    rotateBoneModel(fig, "head", 1, 0, 0, -0.30 * w);
  } else if (pose.kind === "circle") {
    // Kreis: Hand flach zum Boden, Knie geben 3 cm nach.
    rotateBoneModel(fig, "armR_upper", 1, 0, 0, (-0.73 - 0.14 * imp) * w);
    rotateBoneModel(fig, "armR_upper", 0, 1, 0, -0.17 * w);
    rotateBoneModel(fig, "armR_lower", 1, 0, 0, -0.14 * w);
    rotateBoneModel(fig, "handR", 1, 0, 0, 0.96 * w);
    const knee = 0.29 * w;
    rotateBoneModel(fig, "legL_upper", 1, 0, 0, -knee);
    rotateBoneModel(fig, "legR_upper", 1, 0, 0, -knee);
    rotateBoneModel(fig, "legL_lower", 1, 0, 0, 2 * knee);
    rotateBoneModel(fig, "legR_lower", 1, 0, 0, 2 * knee);
    rotateBoneModel(fig, "footL", 1, 0, 0, -knee);
    rotateBoneModel(fig, "footR", 1, 0, 0, -knee);
    if (fig.bones.pelvis) fig.bones.pelvis.position.y -= 0.03 * w;
  }
  // Zielhilfe Wurfarm: Schulter so drehen, dass Schulter->Hand in Flugrichtung
  // zeigt. Reihenfolge je Bild: Animation -> Zielhilfe -> Matrizen -> Startpunkt.
  if (pose.kind === "throw" && pose.hasAim && w > 0.05) {
    const dx = pose.aimX - playerX;
    const dz = pose.aimZ - playerZ;
    const dl = Math.hypot(dx, dz);
    const shoulder = fig.boneMap["armR_upper"];
    const hand = fig.boneMap["handR"];
    if (dl > 0.05 && shoulder && hand) {
      fig.root.updateMatrixWorld(true);
      shoulder.getWorldPosition(_aimShoulder);
      hand.getWorldPosition(_aimHand);
      const q = aimArmQuaternion(
        { x: _aimShoulder.x, y: _aimShoulder.y, z: _aimShoulder.z },
        { x: _aimHand.x, y: _aimHand.y, z: _aimHand.z },
        dx / dl,
        dz / dl,
      );
      _aimQ.set(q.x, q.y, q.z, q.w);
      rotateBoneWorldQuat(fig, "armR_upper", _aimQ);
      fig.root.updateMatrixWorld(true);
    }
  }
}

export class FigureHero3DLayer {
  readonly group = new THREE.Group();
  private readonly tablet: boolean;
  private figs = new Map<string, AnimatedFigure>();
  private activeId = "mira";
  private shadow: THREE.Mesh;
  private lastPos = new THREE.Vector2(0, 0);
  private lastDir = new THREE.Vector2(0, 1);
  private facing = Math.PI; // Start: Gesicht zur Kamera (Zielbild)
  private forcedFacing: number | null = null;
  private lastTime = -1;
  private groundSm = Number.NaN;
  private lastX = 0;
  private lastZ = 0;
  private hasLastPos = false;
  private glowSprite: THREE.Sprite;
  /** Weltposition der Handlaterne (bzw. Front der Brust) fuer die Szene-Laterne. */
  readonly lanternWorld = new THREE.Vector3();
  enabled = true;
  debugHidden = false;
  private readyPromise: Promise<{ loaded: string[]; failed: string[] }>;
  private heroGeladen = new Set<string>();
  private heroLadend = new Map<string, Promise<void>>();
  private uploadCtx: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera } | null = null;
  private animMeta: Record<string, FigureAnimMeta> = {};
  private castState = new HeroCastGestureState();
  private castPreviews: readonly WeaponCastPreview[] = [];
  private castPose: GesturePose | null = null;
  private castLockActive = false;
  private castLockKind: CastGestureKind | null = null;
  private castStartFacing = 0;
  private castDeltaStart = 0;
  /** STRUKTUR K337: Wurf-Geste war im letzten Bild aktiv (Beweiszaehler). */
  private lastThrowActive = false;

  constructor(scene: THREE.Scene, tablet = false) {
    this.tablet = tablet;
    this.group.name = "figures3d-hero";
    scene.add(this.group);
    // K335: glowLight/fillLight sind mit heroLamp zu EINEM Held-Licht im
    // Vorrat zusammengefasst (app/lighting.ts, id "held"); hier bleibt nur
    // der sichtbare Glow-Sprite.
    this.glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeWarmGlowTexture(),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.04,
    }));
    this.glowSprite.scale.set(0.22, 0.22, 1);
    this.glowSprite.renderOrder = 3;
    this.glowSprite.visible = false;
    scene.add(this.glowSprite);
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ map: makeFigureShadowTexture(), transparent: true, depthWrite: false }),
    );
    this.shadow.renderOrder = 1;
    this.shadow.name = "figures3d-hero-shadow";
    scene.add(this.shadow);
    const metaJob = fetch(`${BASE}/anim-meta.json`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((m) => { this.animMeta = (m as Record<string, FigureAnimMeta>) ?? {}; })
      .catch(() => { this.animMeta = {}; });
    this.readyPromise = (async () => {
      // Nur Metadaten; die gewaehlte Figur laedt der Fahrplan ueber sicher(id).
      await metaJob;
      return { loaded: [] as string[], failed: [] as string[] };
    })();
    void this.readyPromise.catch(() => {});
  }

  get ready(): Promise<{ loaded: string[]; failed: string[] }> {
    return this.readyPromise.then((r) => ({
      loaded: [...new Set([...r.loaded, ...this.heroGeladen])],
      failed: r.failed,
    }));
  }

  setUploadContext(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    this.uploadCtx = { renderer, scene, camera };
  }

  /** STRUKTUR L4: Held einzeln laden (beide Netzstufen = GLB, Texturen,
   *  compileAsync, einmal verdeckt gezeichnet), dann bereit. */
  sicher(id: string): Promise<void> {
    if (this.heroGeladen.has(id)) return Promise.resolve();
    const alt = this.heroLadend.get(id);
    if (alt) return alt;
    const p = (async () => {
      const h = id === "kael" ? 1.88 : 1.70;
      const loader = new GLTFLoader();
      // Eigener fetch + parse statt FileLoader-Stream: verhindert
      // sporadisches net::ERR_ABORTED (Chromium/ReadableStream-Wrap).
      // K65/K79: Mira auf dem Tablet als 12k-MittellOD mit allen 10 Clips
      // und den vollen 2048er KTX2-Karten.
      // Ohne ASTC (Tablet-Profil im PC-Browser) gibt es die KTX2-Karten nicht: Modell MIT Bildern, sonst steht Mira weiss im Testbild.
      const modelFile = this.tablet ? "model.tablet.glb" : pcFigureModelFile();
      const buf = await fetch(`${BASE}/${id}/${modelFile}`).then((r) => {
        if (!r.ok) throw new Error(`model.glb ${r.status}`);
        return r.arrayBuffer();
      });
      const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>((res, rej) => {
        loader.parse(buf, "", res as never, rej);
      });
      if (this.tablet) await applyTabletFigureMaps(gltf, id); else await applyPcFigureMaps(gltf, id);
      const fig = setupGltfFigure(gltf, id, h, true);
      fig.root.visible = id === this.activeId;
      this.figs.set(id, fig);
      this.group.add(fig.root);
      if (this.uploadCtx) {
        const { renderer, scene, camera } = this.uploadCtx;
        const meshes: THREE.Mesh[] = [];
        const texturen = new Map<THREE.Texture, string>();
        fig.root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          meshes.push(mesh);
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            const mm = mat as unknown as Record<string, unknown>;
            for (const k of ["map", "normalMap", "emissiveMap", "roughnessMap", "metalnessMap", "aoMap"]) {
              const t = mm[k] as THREE.Texture | undefined;
              if (t?.isTexture) texturen.set(t, `held-${id}:${k}`);
            }
          }
        });
        const texTasks = [...texturen].map(([t, n]) => hochladenTextur(renderer, t, n, texturBytes(t)).catch(() => {}));
        const tasks = meshes.map((mesh) => {
          const mats = Array.isArray(mesh.material) ? mesh.material as THREE.Material[] : [mesh.material as THREE.Material];
          return hochladenObjekt(renderer, scene, camera, mesh, mats, `held-${id}:${mesh.name || "mesh"}`).catch(() => {});
        });
        const alle = [...texTasks, ...tasks];
        if (alle.length > 0) await hochladen.warteAuf(alle);
      }
      this.heroGeladen.add(id);
    })();
    this.heroLadend.set(id, p);
    void p.catch(() => { if (this.heroLadend.get(id) === p) this.heroLadend.delete(id); });
    return p;
  }

  bereit(id: string): boolean {
    return this.heroGeladen.has(id);
  }

  get id(): string {
    return this.activeId;
  }

  get activeHeightM(): number | null {
    return this.figs.get(this.activeId)?.heightM ?? null;
  }

  setFacing(angle: number | null): void {
    this.forcedFacing = angle;
    if (angle !== null) this.facing = angle;
  }

  setHero(id: string): boolean {
    if (!this.figs.has(id)) {
      if (id === "mira" || id === "kael") {
        void this.sicher(id).then(() => {
          if (this.figs.has(id) && this.activeId !== id) {
            const prev = this.figs.get(this.activeId);
            if (prev) prev.root.visible = false;
            this.activeId = id;
            const next = this.figs.get(id);
            if (next) next.root.visible = this.enabled;
          }
        }).catch(() => {});
      }
      return false;
    }
    if (id !== this.activeId) {
      const prev = this.figs.get(this.activeId);
      if (prev) prev.root.visible = false;
      this.activeId = id;
      const next = this.figs.get(id);
      if (next) next.root.visible = this.enabled;
    }
    return true;
  }

  /** K303: nur lesende Sim-Vorschau (Waffe feuert in t s, Ziel) fuer Miras Geste. */
  setCastPreview(previews: readonly WeaponCastPreview[] | null): void {
    this.castPreviews = previews ?? [];
  }

  triggerHit(dirX = 0, dirZ = 0): void {
    const f = this.figs.get(this.activeId);
    if (!f || f.dead) return;
    zaehleHeldin("trefferClip");
    f.hitT = 0.22;
    const len = Math.hypot(dirX, dirZ);
    if (len > 1e-4) {
      f.hitDirX = dirX / len;
      f.hitDirZ = dirZ / len;
      f.hitPush = 1;
    } else {
      f.hitPush = 0;
    }
  }

  /** K316: Laternenlicht-Faktor 1 -> 0 in 0,8 s nach dem Tod. */
  get lanternLightK(): number {
    const f = this.figs.get(this.activeId);
    if (!f || !f.dead) return 1;
    const t = Math.max(0, 0.9 - f.deathT);
    return Math.max(0, 1 - t / 0.8);
  }

  triggerAttack(): void {
    const f = this.figs.get(this.activeId);
    if (!f || f.dead) return;
    if (this.activeId !== "mira") zaehleHeldin("wurfClip");
    f.attackT = 0.5;
    f.castT = f.castDur;
  }

  triggerDeath(): void {
    const f = this.figs.get(this.activeId);
    if (!f) return;
    if (!f.dead) zaehleHeldin("todClip");
    f.deathT = 0.9;
    f.dead = true;
    f.castT = 0;
    f.hitPush = 0;
  }

  resetFx(): void {
    for (const f of this.figs.values()) {
      f.attackT = 0;
      f.hitT = 0;
      f.deathT = 0;
      f.dead = false;
      f.castT = 0;
      f.hitDirX = 0;
      f.hitDirZ = 0;
      f.hitPush = 0;
      f.startActive = false;
      f.stopActive = false;
      f.stopT = 0;
      f.current = "idle";
      f.walkPhase = 0;
      f.runPhase = 0;
      f.startPhase = 0;
      f.idleT = 0;
      f.turnT = 0;
      f.prevX = 0;
      f.prevZ = 0;
      f.hasPrev = false;
      f.lastSpeed = 0;
      f.wasMoving = false;
      f.moveBlend = 0;
      f.speedSmooth = 0;
      f.speedQHist.length = 0;
      for (const s of Object.values(f.springs)) { s.x = 0; s.v = 0; }
      for (const a of Object.values(f.actions)) {
        a.time = 0;
        a.setEffectiveWeight(0);
      }
    }
    this.lastTime = -1;
    this.groundSm = Number.NaN;
    this.hasLastPos = false;
    this.castState.reset();
    this.castPose = null;
    this.lastThrowActive = false;
    this.castLockActive = false;
    this.castLockKind = null;
    this.castStartFacing = 0;
    this.castDeltaStart = 0;
    miraCastVfx.active = false;
    miraCastVfx.kind = null;
    miraCastVfx.weight = 0;
    miraCastVfx.gather = 0;
    miraCastVfx.impulse = 0;
    miraCastVfx.rapid = false;
  }

  update(view: { playerX: number; playerZ: number; playerDirX: number; playerDirZ: number; time: number }, lantern: THREE.Vector3): void {
    const fig = this.figs.get(this.activeId);
    if (!fig) return;
    fig.uLantern.value.copy(lantern);
    const isMira = this.activeId === "mira";
    const lk = this.lanternLightK; // K316: Laternenlicht nach Tod ausblenden (Held-Licht im Vorrat)
    this.glowSprite.visible = this.enabled && !this.debugHidden && isMira;
    (this.glowSprite.material as THREE.SpriteMaterial).opacity = 0.04 * lk;
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, Math.max(0, view.time - this.lastTime));
    this.lastTime = view.time;
    fig.root.visible = this.enabled && !this.debugHidden;
    this.shadow.visible = this.enabled && !this.debugHidden;
    if (!this.enabled || this.debugHidden) return;

    const dx = view.playerDirX;
    const dz = view.playerDirZ;
    const dirLen = Math.hypot(dx, dz);
    const dirMoving = dirLen > 0.05;
    // Zurueckgelegter Weg aus der Sim-Position (nicht aus Wunschrichtung):
    // Phase = Weg / Schrittlaenge -> Fuesse bleiben in jeder Lage am Boden.
    let dist = 0;
    if (this.hasLastPos) dist = Math.hypot(view.playerX - this.lastX, view.playerZ - this.lastZ);
    // Die Sim laeuft im festen 60-Hz-Takt: je Bild 0/1/2 Ticks, dadurch
    // springt dist/dt zwischen 0 und 2x Tempo. Pro Tick-Distanz q = dist /
    // round(dt*60) rechnen und den Median der letzten 9 Werte nehmen: stabil
    // gegen 0/2-Tick-Ausreisser, ohne Traegheit; Eingaberichtung traegt "bewegt".
    const moving = dirMoving || (dist > 0.0004 && fig.speedSmooth > 0.12);
    if (moving) {
      if (dist > 1e-5 && dt > 1e-4) {
        const nTicks = Math.max(1, Math.round(dt * 60));
        const q = dist / nTicks;
        fig.speedQHist.push(q);
        if (fig.speedQHist.length > 9) fig.speedQHist.shift();
        // Median ohne Allokation (9 Werte, Insertion-Sort in Scratch).
        const n = fig.speedQHist.length;
        for (let i = 0; i < n; i++) heroQSort[i] = fig.speedQHist[i];
        for (let i = 1; i < n; i++) {
          const v = heroQSort[i];
          let j = i - 1;
          while (j >= 0 && heroQSort[j] > v) { heroQSort[j + 1] = heroQSort[j]; j--; }
          heroQSort[j + 1] = v;
        }
        fig.speedSmooth = Math.min(8, (heroQSort[n >> 1] ?? q) * 60);
      }
    } else {
      fig.speedQHist.length = 0;
      fig.speedSmooth = 0;
    }
    const speed = fig.speedSmooth;
    const am = this.animMeta[this.activeId] ?? EMPTY_ANIM;
    const strideWalk = am.walk?.strideM && am.walk.strideM > 0.2 ? am.walk.strideM : 1.15;
    const strideRun = am.run?.strideM && am.run.strideM > 0.2 ? am.run.strideM : 1.9;
    let yawErr = 0;
    if (moving) {
      const ndx = dirMoving ? dx / dirLen : (view.playerX - this.lastX) / Math.max(1e-6, dist);
      const ndz = dirMoving ? dz / dirLen : (view.playerZ - this.lastZ) / Math.max(1e-6, dist);
      this.lastDir.set(ndx, ndz).normalize();
      const targetYaw = Math.atan2(ndx, ndz);
      if (this.forcedFacing !== null) {
        this.facing = this.forcedFacing;
      } else if (dt > 0) {
        yawErr = shortestAngleLocal(this.facing, targetYaw);
        this.facing = turnToward(this.facing, targetYaw, HERO_TURN_RATE, dt);
      }
      fig.stopActive = false;
      fig.stopT = 0;
      fig.moveBlend = Math.min(1, fig.moveBlend + dt / 0.14);
      fig.walkPhase = integratePhase(fig.walkPhase, dist, strideWalk);
      fig.runPhase = integratePhase(fig.runPhase, dist, strideRun);
      if (!fig.wasMoving && fig.actions.start) {
        fig.startActive = true;
        fig.startPhase = 0;
      }
      if (fig.startActive) {
        if (!fig.actions.start) fig.startActive = false;
        else {
          fig.startPhase += dist / (am.start?.strideM && am.start.strideM > 0.2 ? am.start.strideM : strideWalk);
          if (fig.startPhase >= 1) fig.startActive = false;
        }
      }
      fig.idleT = 0;
    } else {
      fig.moveBlend = 0;
      if (fig.wasMoving) {
        if (fig.actions.stop) {
          fig.stopActive = true;
          fig.stopT = fig.stopDur;
        }
        fig.startActive = false;
      }
      fig.idleT += dt;
      if (fig.stopActive) {
        fig.stopT -= dt;
        if (fig.stopT <= 0) { fig.stopT = 0; fig.stopActive = false; }
      }
    }
    if (fig.attackT > 0) fig.attackT = Math.max(0, fig.attackT - dt);
    if (fig.hitT > 0) fig.hitT = Math.max(0, fig.hitT - dt);
    if (fig.deathT > 0) fig.deathT = Math.max(0, fig.deathT - dt);
    if (fig.castT > 0) fig.castT = Math.max(0, fig.castT - dt);
    if (dt > 0 && fig.hitPush > 0) fig.hitPush = decayImpulse(fig.hitPush, dt, 0.09);
    if (fig.hitT <= 0) fig.hitPush = 0;

    // K303: Gestenplan aus der Sim-Vorschau; Ziel beim Ausholbeginn festhalten.
    // Ueber 100 Grad Abweichung dreht die ganze Figur (sie laeuft rueckwaerts
    // weiter, weil die Laufrichtung unveraendert bleibt), darunter traegt die Kette.
    let castPose: GesturePose | null = null;
    if (isMira) {
      castPose = this.castState.update(dt, fig.dead ? [] : this.castPreviews, view.playerX, view.playerZ);
      const cp = castPose;
      if (!fig.dead && cp && cp.kind !== null && cp.hasAim) {
        const adx = cp.aimX - view.playerX;
        const adz = cp.aimZ - view.playerZ;
        if (Math.hypot(adx, adz) > 0.05) {
          const targetYaw = Math.atan2(adx, adz);
          if (!this.castLockActive || this.castLockKind !== cp.kind) {
            this.castLockActive = true;
            this.castLockKind = cp.kind;
            this.castStartFacing = this.facing;
            this.castDeltaStart = shortestAngle(this.facing, targetYaw);
          }
          if (Math.abs(this.castDeltaStart) > CHAIN_MAX_RAD && this.forcedFacing === null) {
            this.facing = this.castStartFacing + castRootTurn(this.castDeltaStart, cp.age);
          }
        }
      } else {
        this.castLockActive = false;
        this.castLockKind = null;
      }
    }
    this.castPose = castPose;
    {
      const throwAktiv = isMira && !fig.dead && castPose !== null && castPose.kind === "throw" && castPose.weight > 0.05;
      if (throwAktiv && !this.lastThrowActive) zaehleHeldin("wurfClip");
      this.lastThrowActive = throwAktiv;
    }

    // Wurzel: kein kuenstlicher Bob mehr (Fusskontakt kommt aus dem Clip).
    // K368: Hoehe folgt dem Gelaende weich ueber 0,1 s (kein Sprung an Kanten).
    const gyTarget = heightNearest(view.playerX, view.playerZ);
    this.groundSm = sanftFolgen(this.groundSm, gyTarget, dt);
    const gy = this.groundSm;
    const push = fig.hitPush * 0.16;
    fig.root.position.set(view.playerX + fig.hitDirX * push, gy, view.playerZ + fig.hitDirZ * push);
    fig.root.rotation.set(0, this.facing, 0);
    fig.root.rotation.z = 0;
    const lz = isMira ? 0.30 : 0.40, ly = isMira ? 0.92 : 0.50;
    const lwx = view.playerX + Math.sin(this.facing) * lz;
    const lwz = view.playerZ + Math.cos(this.facing) * lz;
    this.glowSprite.position.set(lwx, gy + ly, lwz);
    const s = fig.heightM * 0.62;
    this.shadow.position.set(view.playerX, gy + 0.035, view.playerZ);
    this.shadow.scale.set(s, s, s);

    const A = fig.actions;
    for (const name of HERO_ACTION_NAMES) heroW[name] = 0;
    const w = heroW;
    const pDeath = fig.dead ? Math.min(1, (0.9 - fig.deathT) / Math.max(0.1, heroActionDur(A, "death"))) : 0;
    const pHit = fig.hitT > 0 ? 1 - fig.hitT / 0.22 : 0;
    const pCast = fig.castT > 0 ? 1 - fig.castT / Math.max(0.1, fig.castDur) : 0;
    const pAtk = fig.attackT > 0 ? 1 - fig.attackT / 0.5 : 0;
    const runW = A.run ? runBlendForSpeed(speed, 1.35, 2.35) : 0;
    let castW = 0;
    if (fig.dead) {
      const deathW = smooth01(0, 0.14, 0.9 - fig.deathT);
      if (deathW >= 1) heroSetW(A, "death", 1);
      else {
        heroSetW(A, "death", deathW);
        if (A.idle) heroSetW(A, "idle", 1 - deathW);
        else heroSetW(A, "walk", 1 - deathW);
      }
    } else if (fig.stopActive && A.stop) {
      const pStop = Math.max(0, Math.min(1, 1 - fig.stopT / Math.max(0.05, fig.stopDur)));
      const walkOut = 1 - smooth01(0, 0.28, pStop);
      const stopW = smooth01(0, 0.28, pStop) * (1 - smooth01(0.7, 1, pStop));
      const idleW = smooth01(0.7, 1, pStop);
      heroSetW(A, "walk", walkOut * (1 - runW));
      heroSetW(A, "run", walkOut * runW);
      heroSetW(A, "stop", stopW);
      heroSetW(A, "idle", idleW);
    } else if (moving) {
      // K316: Laufen geht weiter; der Treffer liegt nur als Oberkoerper-Overlay
      // ueber dem Walk/Run-Clip (Beine laufen ungestoert weiter).
      const locoW = 1;
      const inW = smooth01(0, 1, fig.moveBlend);
      const startW = fig.startActive && A.start ? 1 - smooth01(0.6, 1, fig.startPhase) : 0;
      const rest = locoW * inW * (1 - startW);
      heroSetW(A, "idle", locoW * (1 - inW));
      heroSetW(A, "start", locoW * inW * startW);
      heroSetW(A, "walk", rest * (1 - runW));
      heroSetW(A, "run", rest * runW);
    } else {
      const locoW = fig.hitT > 0 ? actionWalkWeight(pHit, 0.45, 0.55) : 1;
      if (A.idle) heroSetW(A, "idle", locoW);
      else heroSetW(A, "walk", locoW); // Kael (alte GLB ohne idle): Stand = Walk-Frame 0
      if (fig.hitT > 0) heroSetW(A, "hit", 1 - locoW);
    }
    // Kael (alte GLB ohne cast-Clip): Angriff als Ganzkoerper-Crossfade.
    if (!fig.upperCast && A.attack && !fig.dead && (fig.castT > 0 || fig.attackT > 0)) {
      const pA = fig.castT > 0 ? pCast : pAtk;
      castW = 1 - actionWalkWeight(pA, 0.15, 0.7);
      for (const k of HERO_ACTION_NAMES) w[k] *= 1 - castW;
      heroSetW(A, "attack", castW);
    }
    // Zeiten aus Phase/Weg bzw. Timer setzen und Gewichte anwenden.
    for (const name of HERO_ACTION_NAMES) {
      const act = A[name];
      if (!act) continue;
      let t = 0;
      switch (name) {
        case "idle": t = heroActionDur(A, "idle") > 0 ? fig.idleT % heroActionDur(A, "idle") : 0; break;
        case "walk": t = (!A.idle && !moving && !fig.stopActive && !fig.dead && fig.hitT <= 0) ? 0 : fig.walkPhase * heroActionDur(A, "walk"); break;
        case "run": t = fig.runPhase * heroActionDur(A, "run"); break;
        case "start": t = Math.min(1, fig.startPhase) * heroActionDur(A, "start"); break;
        case "stop": t = Math.max(0, Math.min(1, 1 - fig.stopT / Math.max(0.05, fig.stopDur))) * heroActionDur(A, "stop"); break;
        case "hit": t = pHit * heroActionDur(A, "hit"); break;
        case "attack": t = (fig.castT > 0 ? pCast : pAtk) * heroActionDur(A, "attack"); break;
        case "cast": t = pCast * heroActionDur(A, "cast"); break;
        case "death": t = pDeath * heroActionDur(A, "death"); break;
        case "turn": t = 0; break;
        default: break;
      }
      act.time = t;
      act.setEffectiveWeight(w[name] ?? 0);
    }
    fig.mixer.update(0);
    // K303: Miras Zauber-Geste ueber die Clip-Pose legen (Beine laufen weiter).
    if (isMira && castPose) {
      applyMiraCastPose(fig, castPose, this.facing, view.playerX, view.playerZ);
    }
    // Zaubern (Oberkoerper getrennt): cast-Clip nur auf Oberkoerper-Bahnen
    // ueber die Laufbewegung legen; Beine bleiben im Walk/Run/Idle-Clip.
    let castUpperW = 0;
    if (fig.upperCast && !fig.dead && fig.castT > 0 && !isMira) {
      castUpperW = smooth01(0, 0.18, pCast) * (1 - smooth01(0.75, 1, pCast));
      const clipDur = Math.max(0.05, heroActionDur(A, "cast"));
      const tt = pCast * clipDur;
      for (const bn in fig.upperCast) {
        const tr = fig.upperCast[bn];
        const bone = fig.boneMap[bn];
        if (!bone || !tr) continue;
        sampleQuatTrack(tr, tt, _q0);
        bone.quaternion.slerp(_q0, castUpperW);
      }
    }
    // K316: Treffer im Laufen nur auf den Oberkoerper legen.
    if (fig.upperHit && fig.hitT > 0 && moving && !fig.dead) {
      const hitUpperW = actionWalkWeight(pHit, 0.12, 0.72);
      const clipDur = Math.max(0.05, heroActionDur(A, "hit"));
      const tt = pHit * clipDur;
      for (const bn in fig.upperHit) {
        const tr = fig.upperHit[bn];
        const bone = fig.boneMap[bn];
        if (!bone || !tr) continue;
        sampleQuatTrack(tr, tt, _q0);
        bone.quaternion.slerp(_q0, hitUpperW);
      }
    }
    // Drehen: Oberkoerper-Drehung als Overlay, Wurzel dreht mit 360 Grad/s.
    if (fig.upperTurn && moving && Math.abs(yawErr) > 0.2 && !fig.dead) {
      const tw = Math.max(0, Math.min(1, (Math.abs(yawErr) - 0.2) / 0.9)) * 0.85;
      fig.turnT = (fig.turnT + dt * 1.6) % 1;
      const clipDur = Math.max(0.05, heroActionDur(A, "turn"));
      const tt = fig.turnT * clipDur;
      for (const bn in fig.upperTurn) {
        const tr = fig.upperTurn[bn];
        const bone = fig.boneMap[bn];
        if (!bone || !tr) continue;
        sampleQuatTrack(tr, tt, _q0);
        bone.quaternion.slerp(_q0, tw);
      }
    }
    // Nachschwingen von Laterne und Umhang (gedaempfte Feder statt Sinus).
    if (dt > 0) {
      const accel = Math.max(-18, Math.min(18, (speed - fig.lastSpeed) / Math.max(dt, 1e-3)));
      const sp = Math.min(3, speed);
      const turnRate = Math.abs(yawErr) / Math.max(dt, 1e-3);
      const sp0 = fig.springs;
      springStep(sp0.lanternX, -accel * 0.012 - sp * 0.035, 95, 9, dt);
      springStep(sp0.lanternZ, Math.min(0.25, turnRate * 0.03) * Math.sign(yawErr || 1), 85, 8, dt);
      springStep(sp0.cloakX, -accel * 0.018 - sp * 0.075, 55, 7.5, dt);
      springStep(sp0.cloakZ, Math.min(0.28, turnRate * 0.04) * Math.sign(yawErr || 1), 48, 7, dt);
      springStep(sp0.cloak2X, -accel * 0.024 - sp * 0.11, 32, 6, dt);
      springStep(sp0.cloak2Z, Math.min(0.35, turnRate * 0.055) * Math.sign(yawErr || 1), 28, 5.5, dt);
    }
    if (fig.bones.lantern) {
      const b = fig.bones.lantern;
      b.rotation.x += fig.springs.lanternX.x;
      b.rotation.z += fig.springs.lanternZ.x;
    }
    if (fig.bones.cloakA) {
      const b = fig.bones.cloakA;
      b.rotation.x += fig.springs.cloakX.x;
      b.rotation.z += fig.springs.cloakZ.x;
    }
    if (fig.bones.cloakB) {
      const b = fig.bones.cloakB;
      b.rotation.x += fig.springs.cloak2X.x;
      b.rotation.z += fig.springs.cloak2Z.x;
    }
    this.lastX = view.playerX;
    this.lastZ = view.playerZ;
    this.hasLastPos = true;
    fig.prevX = view.playerX;
    fig.prevZ = view.playerZ;
    fig.lastSpeed = speed;
    fig.wasMoving = moving;
    fig.current = fig.dead ? "death" : fig.hitT > 0 ? "hit" : castUpperW > 0 || castW > 0 ? "attack" : moving ? "walk" : "idle";

    // Lichtpunkt und Glow-Hof sitzen am Laternen-Knochen (eigenes Laternenmodell am Handknochen).
    const frontX = view.playerX + Math.sin(this.facing) * 0.55;
    const frontZ = view.playerZ + Math.cos(this.facing) * 0.55;
    this.lanternWorld.set(frontX, gy + 1.02, frontZ);
    if (isMira && fig.bones.lantern) {
      fig.root.updateMatrixWorld(true);
      const wp = heroWp;
      fig.bones.lantern.getWorldPosition(wp);
      wp.y -= 0.05;
      // Nur der Glow-Hof sitzt am Laternenknochen; das Punktlicht bleibt
      // vor der Brust (im Glas wuerde es das Glas sofort ausbrennen).
      this.glowSprite.position.copy(wp);
      this.lanternWorld.copy(wp);
    }
    // K303: Handflaeche + Nebenstartpunkte fuer den Feuerball-Ursprung
    // (nur lesend fuer spellVfx; Matrizen sind nach Animation+Zielhilfe aktuell).
    if (isMira) {
      fig.root.updateMatrixWorld(true);
      const hand = fig.boneMap["handR"];
      if (hand) {
        hand.getWorldPosition(miraCastVfx.hand);
        hand.getWorldQuaternion(_gParentQ);
        _heroHandDir.set(0, 1, 0).applyQuaternion(_gParentQ);
        miraCastVfx.palm.copy(miraCastVfx.hand).addScaledVector(_heroHandDir, 0.055);
      }
      const handL = fig.boneMap["handL"];
      if (handL) {
        handL.getWorldPosition(miraCastVfx.offHand);
      } else {
        const f = this.facing;
        miraCastVfx.offHand.set(
          view.playerX + Math.sin(f) * 0.25 - Math.cos(f) * 0.35,
          gy + 1.0,
          view.playerZ + Math.cos(f) * 0.25 + Math.sin(f) * 0.35,
        );
      }
      if (fig.bones.lantern) {
        fig.bones.lantern.getWorldPosition(miraCastVfx.lantern);
      } else {
        const f = this.facing;
        miraCastVfx.lantern.set(
          view.playerX + Math.sin(f) * 0.35 + Math.cos(f) * 0.25,
          gy + 1.0,
          view.playerZ + Math.cos(f) * 0.35 - Math.sin(f) * 0.25,
        );
      }
      const cp = this.castPose;
      miraCastVfx.active = !fig.dead && cp !== null && cp.kind !== null && cp.weight > 0.05;
      miraCastVfx.kind = cp?.kind ?? null;
      miraCastVfx.weight = cp?.weight ?? 0;
      miraCastVfx.gather = cp?.gather ?? 0;
      miraCastVfx.impulse = cp?.impulse ?? 0;
      miraCastVfx.rapid = cp?.rapid ?? false;
    } else {
      miraCastVfx.active = false;
      miraCastVfx.kind = null;
      miraCastVfx.weight = 0;
      miraCastVfx.gather = 0;
      miraCastVfx.impulse = 0;
      miraCastVfx.rapid = false;
    }
  }
}

function shortestAngleLocal(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// ---------------------------------------------------------------------------
// Bosse als echte animierte 3D-Modelle
// ---------------------------------------------------------------------------
interface Boss3D {
  id: string;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  current: string;
  heightM: number;
  shadow: THREE.Mesh;
  ring: THREE.Mesh;
  prevHp: number;
  hitT: number;
  attackT: number;
  attackCooldown: number;
  /** K315: zuletzt gespielter Sim-Angriff (angriffStart). */
  lastAtkStart: number;
  /** STRUKTUR K337: Angriff, dessen Schlagfenster schon gezaehlt wurde. */
  strikeAtkStart: number;
  alive: boolean;
  lastX: number;
  lastZ: number;
  lastFacing: number;
  deathT: number;
  mats: THREE.MeshStandardMaterial[];
  uLantern: { value: THREE.Vector3 };
  /** K448: Knochen fuer Auftritts-/Aushol-/Todesposen. */
  bones: Record<string, THREE.Object3D>;
  /** K448: Ruhe-Quaternionen der gesteuerten Knochen (keine Clip-Addition). */
  restQuats: Record<string, THREE.Quaternion>;
  /** K448: Grundfarben fuer das Erloeschen im Tod. */
  baseColors: { color: THREE.Color; emissive: THREE.Color; emissiveIntensity: number }[];
  /** K448: vertikaler Schnitt (Welt-Y) fuer Zerfall von unten nach oben. */
  todCut: { value: number };
  /** K448: dunkles Glimmen, Asche-Moten, Auftritts-/Todeszustand. */
  glow?: THREE.Sprite;
  ash?: THREE.Sprite[];
  introSlamDone?: boolean;
  todAge?: number;
  /** K448: zuletzt ausgeloester Schlag-Burst / Riss-Burst. */
  strikeBurstAtk?: number;
  crackBurstDone?: boolean;
  todFogSlot?: number;
}

interface BossRock {
  start: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  size: number;
  rot: number;
  spin: number;
}

/** Staubwolke (heller graubrauner Ballen mit weichem Rand, fuer Schlag-Burst). */
function makeBossDustTexture(): THREE.DataTexture {
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N * 2 - 1;
      const v = (y + 0.5) / N * 2 - 1;
      const r = Math.hypot(u, v);
      const n = hashBoss(x * 7 + y * 13) * 0.35 + 0.65;
      const fall = Math.max(0, 1 - r) * 1.35;
      const a = Math.min(1, fall) * Math.min(1, fall) * n;
      const g = 128 + Math.round(hashBoss(x * 31 + y * 17) * 46);
      data[(y * N + x) * 4 + 0] = g;
      data[(y * N + x) * 4 + 1] = Math.round(g * 0.90);
      data[(y * N + x) * 4 + 2] = Math.round(g * 0.76);
      data[(y * N + x) * 4 + 3] = Math.round(Math.min(1, a) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function hashBoss(n: number): number {
  let h = Math.imul(n | 0, 0x27d4eb2d) ^ 0x9e3779b1;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** K448: schneidet das Bossnetz im Tod von unten nach oben ab (Welt-Y). */
function patchBossTodCut(mat: THREE.Material, cut: { value: number }): void {
  const m = mat as THREE.MeshStandardMaterial;
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(m, shader, renderer);
    shader.uniforms.uBossTodCut = cut;
    shader.vertexShader = "varying vec3 vBossTodW;\n" + shader.vertexShader.replace(
      "#include <project_vertex>",
      "#include <project_vertex>\n vBossTodW = (modelMatrix * vec4(transformed, 1.0)).xyz;",
    );
    shader.fragmentShader = "uniform float uBossTodCut;\nvarying vec3 vBossTodW;\n" + shader.fragmentShader.replace(
      "#include <clipping_planes_fragment>",
      "#include <clipping_planes_fragment>\n if (vBossTodW.y < uBossTodCut) discard;",
    );
  };
  m.customProgramCacheKey = () => `${prevKey ? prevKey() : ""}-boss-todcut`;
  m.needsUpdate = true;
}

const _rockM = new THREE.Matrix4();
const _rockQ = new THREE.Quaternion();
const _rockE = new THREE.Euler();
const _rockV = new THREE.Vector3();
const _rockS = new THREE.Vector3();
const _bossQRoot = new THREE.Quaternion();
const _bossQParent = new THREE.Quaternion();
const _bossQAxis = new THREE.Vector3();
const _bossQDelta = new THREE.Quaternion();
const _bossQInv = new THREE.Quaternion();
const _bossQLocal = new THREE.Quaternion();

/** Dreht einen Boss-Knochen um eine Achse im Modellraum (x rechts, y hoch, z vorn). */
function rotateBossBone(b: Boss3D, boneName: string, ax: number, ay: number, az: number, angle: number): void {
  if (Math.abs(angle) < 1e-5) return;
  const bone = b.bones?.[boneName];
  if (!bone || !bone.parent) return;
  b.root.getWorldQuaternion(_bossQRoot);
  bone.parent.getWorldQuaternion(_bossQParent);
  _bossQAxis.set(ax, ay, az).applyQuaternion(_bossQRoot).normalize();
  _bossQDelta.setFromAxisAngle(_bossQAxis, angle);
  _bossQInv.copy(_bossQParent).invert();
  _bossQLocal.copy(_bossQInv).multiply(_bossQDelta).multiply(_bossQParent);
  bone.quaternion.premultiply(_bossQLocal).normalize();
}

/** Setzt einen Knochen auf Ruhepose + Modellraum-Drehung (keine Clip-Addition). */
function rotateBossBoneFromRest(b: Boss3D, boneName: string, ax: number, ay: number, az: number, angle: number): void {
  const bone = b.bones?.[boneName];
  const rest = b.restQuats?.[boneName];
  if (!bone || !rest) return;
  bone.quaternion.copy(rest);
  if (Math.abs(angle) < 1e-5 || !bone.parent) return;
  b.root.getWorldQuaternion(_bossQRoot);
  bone.parent.getWorldQuaternion(_bossQParent);
  _bossQAxis.set(ax, ay, az).applyQuaternion(_bossQRoot).normalize();
  _bossQDelta.setFromAxisAngle(_bossQAxis, angle);
  _bossQInv.copy(_bossQParent).invert();
  _bossQLocal.copy(_bossQInv).multiply(_bossQDelta).multiply(_bossQParent);
  bone.quaternion.premultiply(_bossQLocal).normalize();
}

/** Arme heben/senken: +angle links, -angle rechts (Modell-Z-Achse). */
function bossArme(b: Boss3D, links: number, rechts: number, unterLinks = 0, unterRechts = 0): void {
  rotateBossBoneFromRest(b, "armL_upper", 0, 0, 1, links);
  rotateBossBoneFromRest(b, "armR_upper", 0, 0, 1, -rechts);
  rotateBossBoneFromRest(b, "armL_lower", 0, 0, 1, unterLinks);
  rotateBossBoneFromRest(b, "armR_lower", 0, 0, 1, -unterRechts);
}

export class FigureBoss3DLayer {
  readonly group = new THREE.Group();
  private bosses = new Map<string, Boss3D>();
  private forcePlace = new Map<string, { x: number; z: number; facing: number }>();
  private seen = new Set<string>();
  private intro = new Map<string, { spawnTick: number; side: 1 | -1 }>();
  private groundSm = new Map<string, number>();
  private lastTime = -1;
  private lastTick = -1;
  private bodenZeichen: BossBodenZeichen | null = null;
  private vorrat: LichtVorrat | null = null;
  private rockMesh: THREE.InstancedMesh | null = null;
  private rocks: BossRock[] = [];
  private rockHead = 0;
  private rockCount = 64;
  private dustSprites: THREE.Sprite[] = [];
  private dusts: { start: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; s0: number; s1: number }[] = [];
  private dustHead = 0;
  private dustCount = 40;
  enabled = true;
  visibleCount = 0;
  private readyPromise: Promise<{ loaded: string[]; failed: string[] }>;
  private readonly tablet: boolean;
  private readonly szene: THREE.Scene;
  private readonly specs = new Map<string, number>([
    ["moor_queen", 2.5], ["bone_lord", 3.0], ["pale_shepherd", 2.9],
    ["bell_golem", 2.7], ["coven", 2.8], ["hollow_king", 3.0],
  ]);
  private bossGeladen = new Set<string>();
  private bossLadend = new Map<string, Promise<void>>();
  private uploadCtx: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera } | null = null;
  private unbereitGemeldet = new Set<string>();
  unbereitFehler = 0;

  constructor(scene: THREE.Scene, tablet = false) {
    this.tablet = tablet;
    this.szene = scene;
    this.group.name = "figures3d-bosses";
    scene.add(this.group);
    this.bodenZeichen = new BossBodenZeichen(scene);
    // STRUKTUR L4: Bosse laden erst sicher(id) rechtzeitig vor dem Auftritt
    // (spaetestens 45 s vorher laut Plan), nicht alle 6 im Startpaket.
    this.readyPromise = Promise.resolve({ loaded: [] as string[], failed: [] as string[] });
    void this.readyPromise.catch(() => {});
  }

  get ready(): Promise<{ loaded: string[]; failed: string[] }> {
    return this.readyPromise.then((r) => ({
      loaded: [...new Set([...r.loaded, ...this.bossGeladen])],
      failed: r.failed,
    }));
  }

  setUploadContext(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    this.uploadCtx = { renderer, scene, camera };
  }

  private meldeUnbereit(id: string): void {
    if (this.unbereitGemeldet.has(id)) return;
    this.unbereitGemeldet.add(id);
    this.unbereitFehler++;
    console.error(`[figures3d] Boss nicht bereit: ${id} (Ersatzklasse gleicher Groesse)`);
  }

  /** STRUKTUR L4: Boss einzeln laden, compileAsync, verdeckt zeichnen, dann bereit. */
  sicher(id: string): Promise<void> {
    if (this.bossGeladen.has(id)) return Promise.resolve();
    const alt = this.bossLadend.get(id);
    if (alt) return alt;
    const h = this.specs.get(id);
    if (h === undefined) return Promise.reject(new Error(`unbekannter Boss ${id}`));
    const p = (async () => {
      const loader = new GLTFLoader();
      // fetch + parse statt FileLoader-Stream (verhindert sporadisches
      // net::ERR_ABORTED im Netz-Log der Abnahme, wie beim Helden).
      const modelFile = this.tablet ? "model.tablet.glb" : pcFigureModelFile();
      const buf = await fetch(`${BASE}/${id}/${modelFile}`).then((r) => {
        if (!r.ok) throw new Error(`${modelFile} ${r.status}`);
        return r.arrayBuffer();
      });
      const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>((res, rej) => {
        loader.parse(buf, "", res as never, rej);
      });
      if (this.tablet) await applyTabletFigureMaps(gltf, id); else await applyPcFigureMaps(gltf, id);
      const fig = setupGltfFigure(gltf, id, h, false);
      const restQuats: Record<string, THREE.Quaternion> = {};
      for (const n of ["armL_upper", "armR_upper", "armL_lower", "armR_lower", "spine"]) {
        const bn = fig.boneMap[n];
        if (bn) restQuats[n] = bn.quaternion.clone();
      }
      const todCut = { value: -1e9 };
      for (const m of fig.mats) patchBossTodCut(m, todCut);
      const baseColors = fig.mats.map((m) => ({
        color: m.color.clone(),
        emissive: m.emissive.clone(),
        emissiveIntensity: m.emissiveIntensity,
      }));
      const root = fig.root;
      root.rotation.order = "YXZ"; // K448: Neigen relativ zur Blickrichtung (Y zuerst)
      root.visible = false;
      const shadowGeo = new THREE.PlaneGeometry(1, 1);
      shadowGeo.rotateX(-Math.PI / 2);
      const shadow = new THREE.Mesh(
        shadowGeo,
        new THREE.MeshBasicMaterial({ map: makeFigureShadowTexture(), transparent: true, depthWrite: false }),
      );
      shadow.renderOrder = 1;
      shadow.visible = false;
      this.szene.add(shadow);
      // Angriffs-Ankuendigung: Bodenring, waechst waehrend des Windups
      const ringGeo = new THREE.RingGeometry(0.82, 1.0, 40);
      ringGeo.rotateX(-Math.PI / 2);
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff8a3c,
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      ring.renderOrder = 3;
      ring.visible = false;
      this.szene.add(ring);
      this.group.add(root);
      this.bosses.set(id, {
        id,
        root,
        mixer: fig.mixer,
        actions: fig.actions,
        current: "walk",
        heightM: h,
        shadow,
        ring,
        prevHp: 0,
        hitT: 0,
        attackT: 0,
        attackCooldown: 0,
        lastAtkStart: ANGRIFF_KEIN,
        strikeAtkStart: ANGRIFF_KEIN,
        alive: false,
        lastX: 0,
        lastZ: 0,
        lastFacing: 0,
        deathT: 0,
        mats: fig.mats,
        uLantern: fig.uLantern,
        bones: fig.boneMap,
        restQuats,
        baseColors,
        todCut,
      });
      if (this.uploadCtx) {
        const { renderer, scene, camera } = this.uploadCtx;
        const meshes: THREE.Mesh[] = [];
        const texturen = new Map<THREE.Texture, string>();
        root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          meshes.push(mesh);
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            const mm = mat as unknown as Record<string, unknown>;
            for (const k of ["map", "normalMap", "emissiveMap", "roughnessMap", "metalnessMap", "aoMap"]) {
              const t = mm[k] as THREE.Texture | undefined;
              if (t?.isTexture) texturen.set(t, `boss-${id}:${k}`);
            }
          }
        });
        const texTasks = [...texturen].map(([t, n]) => hochladenTextur(renderer, t, n, texturBytes(t)).catch(() => {}));
        const tasks = meshes.map((mesh) => {
          const mats = Array.isArray(mesh.material) ? mesh.material as THREE.Material[] : [mesh.material as THREE.Material];
          return hochladenObjekt(renderer, scene, camera, mesh, mats, `boss-${id}:${mesh.name || "mesh"}`).catch(() => {});
        });
        const alle = [...texTasks, ...tasks];
        if (alle.length > 0) await hochladen.warteAuf(alle);
      }
      this.bossGeladen.add(id);
    })();
    this.bossLadend.set(id, p);
    void p.catch(() => { if (this.bossLadend.get(id) === p) this.bossLadend.delete(id); });
    return p;
  }

  bereit(id: string): boolean {
    return this.bossGeladen.has(id);
  }

  /** STRUKTUR L6: Sicht-/Inszenierungszustand fuer einen Neustart zuruecksetzen. */
  debugReset(): void {
    this.seen.clear();
    this.intro.clear();
    this.forcePlace.clear();
    this.groundSm.clear();
    this.lastTime = -1;
    this.lastTick = -1;
    this.visibleCount = 0;
    for (const b of this.bosses.values()) {
      b.alive = false;
      b.prevHp = 0;
      b.hitT = 0;
      b.attackT = 0;
      b.deathT = 0;
      b.lastAtkStart = ANGRIFF_KEIN;
      b.strikeAtkStart = ANGRIFF_KEIN;
      b.root.visible = false;
      b.shadow.visible = false;
      b.ring.visible = false;
    }
  }

  /** Gerenderte Boss-Pose (Spawn-Anker/Glide) fuer Projektions-Hooks/Abnahme. */
  visualState(id: string): { x: number; z: number; heightM: number; grow: number } | null {
    const b = this.bosses.get(id);
    if (!b || !b.root.visible) return null;
    return { x: b.root.position.x, z: b.root.position.z, heightM: b.heightM, grow: b.root.scale.x };
  }

  /** Debug/Kontaktbogen: Boss sichtbar nahe der Kamera platzieren (Sim unberuehrt). */
  setBossOverride(id: string | null, x = 0, z = 0, facing = 4): void {
    if (id === null) this.forcePlace.clear();
    else this.forcePlace.set(id, { x, z, facing });
  }

  private ensureBossFx(b: Boss3D): void {
    if (!b.glow) {
      const mat = new THREE.SpriteMaterial({
        map: makeBossGlowTexture(), transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, fog: false,
      });
      mat.color.setHex(bossFarbe(b.id).hex);
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      sp.renderOrder = 4;
      this.szene.add(sp);
      b.glow = sp;
    }
    if (!b.ash) {
      const list: THREE.Sprite[] = [];
      for (let i = 0; i < 28; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: makeBossAshTexture(), color: 0xa89e90, transparent: true, opacity: 0, depthWrite: false,
        }));
        sp.visible = false;
        sp.renderOrder = 5;
        this.szene.add(sp);
        list.push(sp);
      }
      b.ash = list;
    }
  }

  /** K448/K335: Boss-Glimmen ueber den festen Licht-Vorrat (kein eigenes
   *  PointLight; Anzahl sichtbarer Lichter bleibt konstant). */
  private setzeBossLicht(farbe: number, x: number, y: number, z: number, staerke: number): void {
    const vorrat = this.vorrat ?? (this.vorrat = findeVorrat(this.szene));
    vorrat?.melde({
      id: "boss-glimmen",
      pos: { x, y, z },
      farbe,
      staerke,
      reichweite: 8,
      vorrang: 2,
      decay: 2,
    });
  }

  private ensureRockPool(): void {
    if (this.rockMesh) return;
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1, metalness: 0, flatShading: true });
    const mesh = new THREE.InstancedMesh(geo, mat, this.rockCount);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.visible = false;
    const m = new THREE.Matrix4();
    m.makeScale(0, 0, 0);
    for (let i = 0; i < this.rockCount; i++) mesh.setMatrixAt(i, m);
    this.szene.add(mesh);
    this.rockMesh = mesh;
    this.rocks = Array.from({ length: this.rockCount }, () => ({
      start: -1e9, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, size: 0, rot: 0, spin: 0,
    }));
  }

  /** K448: Erdbrocken-Burst (deterministisch aus Seed). */
  private spawnRocks(tick: number, x: number, y: number, z: number, count: number, radius: number, speed: number, seed: number, up = 2.8, sizeMul = 1): void {
    this.ensureRockPool();
    const start = tick / 60;
    for (let k = 0; k < count; k++) {
      const h1 = hashBoss(seed * 131 + k * 17 + 3);
      const h2 = hashBoss(seed * 733 + k * 29 + 11);
      const h3 = hashBoss(seed * 191 + k * 7 + 5);
      const a = k * 2.399963 + h1 * 0.9 + seed * 0.37;
      const r = radius * (0.25 + 0.75 * h2);
      const i = this.rockHead;
      this.rockHead = (this.rockHead + 1) % this.rockCount;
      const rk = this.rocks[i];
      rk.start = start;
      rk.x = x + Math.cos(a) * r;
      rk.y = y + 0.16;
      rk.z = z + Math.sin(a) * r;
      rk.vx = Math.cos(a) * speed * (0.35 + 0.85 * h1);
      rk.vz = Math.sin(a) * speed * (0.35 + 0.85 * h1);
      rk.vy = up * (0.45 + 0.75 * h3);
      rk.life = 0.45 + 0.40 * h3;
      rk.size = (0.16 + 0.18 * h2) * sizeMul;
      rk.rot = h1 * 6.28;
      rk.spin = (h2 - 0.5) * 14;
    }
  }

  private updateRocks(tick: number): void {
    if (!this.rockMesh) return;
    const t = tick / 60;
    const m = _rockM;
    const q = _rockQ;
    const v = _rockV;
    const sc = _rockS;
    let any = false;
    for (let i = 0; i < this.rockCount; i++) {
      const r = this.rocks[i];
      const age = t - r.start;
      if (age < 0 || age >= r.life) {
        sc.set(0, 0, 0);
        m.compose(v.set(r.x, -100, r.z), q.identity(), sc);
      } else {
        any = true;
        const k = age / r.life;
        const y = r.y + r.vy * age - 9.8 * age * age;
        const s = r.size * (1 - 0.35 * k);
        sc.set(s, s, s);
        q.setFromEuler(_rockE.set(r.rot + r.spin * age, r.rot * 0.7 + r.spin * age * 0.6, r.rot * 1.3));
        m.compose(v.set(r.x + r.vx * age, y, r.z + r.vz * age), q, sc);
      }
      this.rockMesh.setMatrixAt(i, m);
    }
    this.rockMesh.visible = any;
    if (any) this.rockMesh.instanceMatrix.needsUpdate = true;
  }

  private ensureDustPool(): void {
    if (this.dustSprites.length > 0) return;
    for (let i = 0; i < this.dustCount; i++) {
      const mat = new THREE.SpriteMaterial({
        map: makeBossDustTexture(), transparent: true, opacity: 0, depthWrite: false,
        color: 0xbfb29c, fog: true,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      sp.renderOrder = 4;
      this.szene.add(sp);
      this.dustSprites.push(sp);
    }
    this.dusts = Array.from({ length: this.dustCount }, () => ({
      start: -1e9, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, s0: 0, s1: 0,
    }));
  }

  private spawnDust(tick: number, x: number, y: number, z: number, count: number, radius: number, seed: number): void {
    this.ensureDustPool();
    const start = tick / 60;
    for (let k = 0; k < count; k++) {
      const h1 = hashBoss(seed * 97 + k * 13 + 1);
      const h2 = hashBoss(seed * 311 + k * 23 + 5);
      const a = k * 2.399963 + h1 * 1.2;
      const r = radius * (0.15 + 0.7 * h2);
      const i = this.dustHead;
      this.dustHead = (this.dustHead + 1) % this.dustCount;
      const d = this.dusts[i];
      d.start = start;
      d.x = x + Math.cos(a) * r;
      d.y = y + 0.18;
      d.z = z + Math.sin(a) * r;
      d.vx = Math.cos(a) * (0.5 + 1.2 * h1);
      d.vz = Math.sin(a) * (0.5 + 1.2 * h1);
      d.vy = 0.35 + 0.55 * h2;
      d.life = 0.50 + 0.30 * h1;
      d.s0 = radius * (0.55 + 0.35 * h2);
      d.s1 = d.s0 * (1.9 + 0.7 * h1);
    }
  }

  private updateDust(tick: number): void {
    if (this.dustSprites.length === 0) return;
    const t = tick / 60;
    for (let i = 0; i < this.dustCount; i++) {
      const d = this.dusts[i];
      const sp = this.dustSprites[i];
      const age = t - d.start;
      if (age < 0 || age >= d.life) { sp.visible = false; continue; }
      const k = age / d.life;
      sp.visible = true;
      sp.position.set(d.x + d.vx * age, d.y + d.vy * age, d.z + d.vz * age);
      const sz = d.s0 + (d.s1 - d.s0) * k;
      sp.scale.set(sz, sz, 1);
      (sp.material as THREE.SpriteMaterial).opacity = (1 - k) * (1 - k) * 0.92;
    }
  }

  /** K448: Boss-Farbe erlischt im Tod (Faktor 1 = normal, 0 = dunkel). */
  private setBossTodFarbe(b: Boss3D, factor: number): void {
    const f = Math.max(0, Math.min(1, factor));
    for (let i = 0; i < b.mats.length; i++) {
      const m = b.mats[i];
      const base = b.baseColors?.[i];
      if (!m || !base) continue;
      const lum = base.color.r * 0.2126 + base.color.g * 0.7152 + base.color.b * 0.0722;
      const grau = lum * (0.32 + 0.68 * f);
      const bunt = f * f;
      m.color.setRGB(
        grau * (1 - bunt) + base.color.r * bunt,
        grau * (1 - bunt) + base.color.g * bunt,
        grau * (1 - bunt) + base.color.b * bunt,
      );
      m.emissive.copy(base.emissive);
      m.emissiveIntensity = base.emissiveIntensity * f;
    }
  }

  private restoreBossFarbe(b: Boss3D): void {
    for (let i = 0; i < b.mats.length; i++) {
      const m = b.mats[i];
      const base = b.baseColors?.[i];
      if (!m || !base) continue;
      m.color.copy(base.color);
      m.emissive.copy(base.emissive);
      m.emissiveIntensity = base.emissiveIntensity;
    }
    if (b.todCut) b.todCut.value = -1e9;
  }

  private setBossOpacity(b: Boss3D, opacity: number): void {
    const o = Math.max(0, Math.min(1, opacity));
    for (const m of b.mats) {
      if (!m) continue;
      const wantTrans = o < 0.999;
      if (m.transparent !== wantTrans) { m.transparent = wantTrans; m.needsUpdate = true; }
      m.opacity = o;
      m.depthWrite = o > 0.5;
    }
  }

  private hideBossFx(b: Boss3D): void {
    if (b.glow) b.glow.visible = false;
    if (b.ash) for (const sp of b.ash) sp.visible = false;
  }

  /** K448 Tod 2,2 s: Knie, Oberkoerper sackt vor, Farbe erlischt, Zerfall
   *  von unten nach oben zu Asche (Wind nimmt sie mit), Nebel zieht wieder zu. */
  private updateBossTod(b: Boss3D, age: number, gyD: number, tiltD: { tiltX: number; tiltZ: number }): void {
    const st = bossTodStufe(age);
    this.ensureBossFx(b);
    let pitch = 0;
    let scale = 1;
    let sink = 0;
    let farbeF = 1;
    let cut = -1e9;
    let spineBend = 0;
    let arms = 0;
    let syMul = 1;
    if (st.stufe === "kneel") {
      // K448 R2: Knie geben nach, Koerper sinkt sichtbar nach unten (nie
      // aufwaerts wie beim Auftritt), Oberkoerper sackt nach vorn.
      pitch = 0.42 * st.u;
      scale = 1 - 0.06 * st.u;
      syMul = 1 - 0.32 * st.u;
      sink = 0.10 * b.heightM * st.u;
      farbeF = 1 - 0.35 * st.u;
      spineBend = 0.38 * st.u;
      arms = 0;
    } else if (st.stufe === "fall") {
      pitch = 0.42 + 0.62 * st.u;
      scale = 0.94 - 0.04 * st.u;
      syMul = 0.68 - 0.18 * st.u;
      sink = 0.10 * b.heightM + 0.05 * st.u;
      farbeF = 0.65 - 0.30 * st.u;
      spineBend = 0.38 + 0.30 * st.u;
      arms = 0;
    } else if (st.stufe === "ash") {
      pitch = 1.04;
      scale = 0.90;
      syMul = 0.50;
      sink = 0.10 * b.heightM + 0.05;
      farbeF = 0.35 * (1 - 0.85 * st.u);
      spineBend = 0.68;
      arms = 0;
      // Koerper zerfaellt von unten nach oben: Schnitt steigt ueber Welt-Y
      // durch den geduckten Koerper (Fuss zuerst, Kopf zuletzt).
      const unten = gyD - 0.05;
      const oben = gyD + b.heightM * 0.36;
      cut = st.u >= 0.96 ? gyD + 100 : unten + (oben - unten) * Math.min(1, st.u * 1.02);
      // Asche-Moten: erscheinen mit dem Schnitt, der Wind traegt sie mit.
      const asche = b.ash!;
      const wr = (NEBEL_REGLER.wind1Grad * Math.PI) / 180;
      const wx = Math.cos(wr);
      const wz = Math.sin(wr);
      for (let k = 0; k < asche.length; k++) {
        const sp = asche[k];
        const hf = (k + 0.5) / asche.length;
        const appear = Math.max(0, Math.min(1, (st.u - hf * 0.52) / 0.14));
        if (appear <= 0.001) { sp.visible = false; continue; }
        const a = k * 2.399963 + 0.7;
        const rad = b.heightM * (0.10 + 0.30 * ((k * 37) % 10) / 10);
        const drift = (0.45 + 2.8 * st.u) * (0.55 + 0.45 * ((k * 13) % 10) / 10);
        sp.visible = true;
        sp.position.set(
          b.lastX + Math.cos(a) * rad + wx * drift,
          gyD - sink + 0.08 + hf * b.heightM * 0.34 + 0.26 * st.u * (0.5 + 0.5 * ((k * 7) % 5) / 4),
          b.lastZ + Math.sin(a) * rad + wz * drift,
        );
        const sz = b.heightM * (0.09 + 0.09 * ((k * 7) % 5) / 4) * (0.80 + 0.65 * st.u);
        sp.scale.set(sz, sz, 1);
        (sp.material as THREE.SpriteMaterial).opacity = appear * (1 - 0.20 * st.u) * (0.68 + 0.24 * ((k * 7) % 5) / 4);
      }
      // Der Nebel zieht nach dem Zerfall wieder zu (Reserve-Slot 3).
      const fogIn = smooth01(0.20, 0.90, st.u);
      if (fogIn > 0.001) setBossNebelSlot(3, b.lastX, b.lastZ, 4.0, 0.9 * fogIn);
    }
    if (st.stufe !== "ash" && b.ash) for (const sp of b.ash) sp.visible = false;
    b.root.position.set(b.lastX, gyD - sink, b.lastZ);
    b.root.rotation.set(tiltD.tiltX + pitch, b.lastFacing, tiltD.tiltZ);
    b.root.scale.set(scale, scale * syMul, scale);
    if (b.todCut) b.todCut.value = cut;
    this.setBossTodFarbe(b, farbeF);
    this.setBossOpacity(b, 1);
    // Oberkoerper sackt vor (Ruecken beugt sich), Arme fallen leicht mit.
    if (b.bones && (b.bones.spine || b.bones.armL_upper)) {
      b.root.updateWorldMatrix(true, true);
      rotateBossBoneFromRest(b, "spine", 1, 0, 0, spineBend);
      bossArme(b, arms, arms);
    }
    if (b.shadow.visible) {
      const s = b.heightM * 0.68 * (1 - (st.stufe === "ash" ? 0.55 * st.u : 0.15 * (st.stufe === "kneel" ? st.u : 1)));
      b.shadow.scale.set(s, s, s);
      (b.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - (st.stufe === "ash" ? st.u : 0));
    }
  }

  syncMirror(mirror: BossMirrorView, lantern: THREE.Vector3, tick: number): void {
    // K448: Tick-gebundenes dt (deterministisch, kein performance.now im Frame).
    const now = performance.now() / 1000;
    const bossHeavy = k531HeavySlowActive();
    const dt = this.lastTick < 0 ? 0 : Math.min(0.1, Math.max(0, (tick - this.lastTick) / 60));
    this.lastTick = tick;
    clearBossNebelSlots();
    this.setzeBossLicht(0xffffff, 0, -100, 0, 0);
    setBodenNebelLicht(1, 0, 0, 0, 0);
    let nebelN = 0;
    let visible = 0;
    for (let i = 0; i < mirror.count; i++) {
      const id = mirror.bossIds[i];
      const target = bossHatAuftritt(i);
      let b = this.bosses.get(id);
      if (!b) {
        // K448: Inaktive Slots nie auf eine Ersatzklasse abbilden (sonst wuerde
        // ein nicht geladener Slot den geladenen Boss als "gestorben" werten).
        if (!mirror.alive[i]) continue;
        // Nicht bereiter Boss: Fehler protokollieren, Ersatzklasse gleicher Groesse.
        this.meldeUnbereit(id);
        const zielH = this.specs.get(id) ?? 2.8;
        let bestD = Infinity;
        for (const k of this.bosses.values()) {
          const d = Math.abs(k.heightM - zielH);
          if (d < bestD) { bestD = d; b = k; }
        }
        if (!b) continue;
      }
      b.uLantern.value.copy(lantern);
      const alive = mirror.alive[i];
      const fp = this.forcePlace.get(id);
      let x = fp ? fp.x : mirror.x[i];
      let z = fp ? fp.z : mirror.z[i];
      const hp = mirror.hpRatio[i];
      const facing = ((fp ? fp.facing : mirror.facing[i]) & 7) * (Math.PI / 4);
      const emergeTotal = mirror.emergeTotal ? mirror.emergeTotal[i] : 0;
      const emergeRest = mirror.emergeT ? mirror.emergeT[i] : 0;
      const introActive = target && alive && emergeTotal > 0 && emergeRest > 0;
      const introP = introActive ? Math.max(0, Math.min(1, 1 - emergeRest / emergeTotal)) : 1;
      let grow = 1;
      if (alive && !fp) {
        // Kameraabhaengige Spawn-Inszenierung (wie BossBillboardLayer): der
        // Boss erscheint am Anker im Bild und gleitet auf die Sim-Position,
        // sobald diese in den Sichtkorridor laeuft.
        if (!this.seen.has(id)) {
          this.seen.add(id);
          this.intro.set(id, { spawnTick: tick, side: bossSpawnSide(mirror.x[i], lantern.x) });
        }
        const st = this.intro.get(id);
        if (st) {
          const [ax, az] = bossSpawnAnchor(
            st.side, lantern.x, lantern.z, BOSS_SPAWN_ANCHOR_FRONT_M, BOSS_SPAWN_ANCHOR_SIDE_M,
          );
          const d = Math.hypot(mirror.x[i] - lantern.x, mirror.z[i] - lantern.z);
          const w = Math.min(1, Math.max(0,
            (BOSS_SPAWN_GLIDE_START_M - d) / (BOSS_SPAWN_GLIDE_START_M - BOSS_SPAWN_GLIDE_END_M)));
          x = ax + (mirror.x[i] - ax) * w;
          z = az + (mirror.z[i] - az) * w;
          if (!target) grow = bossSpawnRise(tick - st.spawnTick);
          if (w >= 1 && (target ? !introActive : grow >= 1)) this.intro.delete(id);
        }
      } else if (alive) {
        this.seen.add(id);
      } else {
        this.seen.delete(id);
        this.intro.delete(id);
      }
      if (alive && this.enabled) {
        visible++;
        b.alive = true;
        b.deathT = 0;
        b.todAge = 0;
        b.lastX = x;
        b.lastZ = z;
        b.lastFacing = facing;
        this.ensureBossFx(b);
        if (b.todCut && b.todCut.value > -1e8) this.restoreBossFarbe(b);
        if (b.ash) for (const sp of b.ash) sp.visible = false;
        const gyTarget = heightNearest(x, z);
        const gy = sanftFolgen(this.groundSm.get(id) ?? Number.NaN, gyTarget, dt);
        this.groundSm.set(id, gy);
        const tilt = terrainTiltAt(x, z, 0.6);
        b.root.visible = true;
        b.root.position.set(x, gy, z);
        b.root.rotation.set(tilt.tiltX, facing, tilt.tiltZ);
        b.root.scale.setScalar(grow);
        this.setBossOpacity(b, 1);
        const s = b.heightM * 0.68 * grow;
        b.shadow.visible = true;
        b.shadow.position.set(x, gy + 0.04, z);
        b.shadow.scale.set(s, s, s);
        if (b.glow) b.glow.visible = false;
        if (b.ash) for (const sp of b.ash) sp.visible = false;

        // ── K448: Auftritt 2,4 s in 4 Stufen: Nebel (0-0,6), Risse (0,6-1,2),
        //    Heraussteigen (1,2-2,0), Arme weit + Schrei (2,0-2,4).
        if (introActive) {
          const pose = bossIntroPose(introP);
          const farbe = bossFarbe(id);
          const faceYaw = Math.atan2(lantern.x - x, lantern.z - z);
          const depth = b.heightM * 1.05;
          if (introP < 0.03) { b.introSlamDone = false; b.crackBurstDone = false; }
          const riseScale = 0.84 + 0.16 * Math.min(1, pose.rise);
          const scaleX = grow * riseScale * (1 + 0.55 * pose.arms);
          const scaleY = grow * riseScale * (1 + 0.06 * pose.arms);
          b.root.position.set(x, gy - depth * (1 - pose.rise), z);
          const lean = (1 - pose.rise) * 0.22 - 0.16 * pose.arms;
          b.root.rotation.set(tilt.tiltX + lean, faceYaw, tilt.tiltZ);
          b.root.scale.set(scaleX, scaleY, grow * riseScale);
          b.shadow.visible = pose.rise > 0.06 || pose.gather > 0.15;
          b.shadow.position.set(x, gy + 0.04, z);
          b.ring.visible = false;
          // 0,0-0,6 s: Nebel stroemt zur Stelle und verdichtet sich (Radius 4 m).
          if (pose.gather > 0.001 && nebelN < 3) {
            setBossNebelSlot(nebelN++, x, z, 4.0, pose.gather);
          }
          if (pose.gather > 0.001 && pose.rise < 0.001 && (tick % 5) < 2) {
            setzeBossKameraWackel(tick, 0.024 * pose.gather);
          }
          // 0,6-1,2 s: Erdbrocken springen aus den Rissen.
          if (pose.crack > 0.03 && !b.crackBurstDone) {
            b.crackBurstDone = true;
            this.spawnRocks(tick, x, gy, z, 22, 2.3, 3.8, i * 7 + 3, 3.8);
          }
          // 2,0-2,4 s: Schrei bläst den Nebel ringfoermig weg.
          if (pose.ring > 0.001) {
            const ringR = 1.1 + 4.4 * pose.ring;
            setBossNebelRing(0, x, z, ringR, 0.9 * Math.min(1, pose.ring * 2.5) * (1 - 0.25 * pose.ring));
          }
          // Sparsames Leuchten in der Boss-Farbe (Boden + Nebel).
          if (b.glow) {
            const gl = pose.gather * 0.5 + pose.arms * 0.5;
            b.glow.visible = gl > 0.02;
            b.glow.position.set(x, gy + b.heightM * 0.55, z);
            const gs = b.heightM * (0.7 + 0.9 * pose.gather + 0.4 * pose.arms);
            b.glow.scale.set(gs, gs, 1);
            (b.glow.material as THREE.SpriteMaterial).opacity = 0.10 * pose.gather + 0.34 * pose.arms;
          }
          const lichtK = 0.7 * pose.gather + 0.6 * pose.arms;
          this.setzeBossLicht(farbe.hex, x, gy + 0.9, z, 1.1 * lichtK);
          setBodenNebelLicht(1, x, gy + 0.9, z, 0.65 * lichtK);
          setBodenNebelLichtFarbe(1, farbe.rgb[0] / 255, farbe.rgb[1] / 255, farbe.rgb[2] / 255);
          if (pose.slam && !b.introSlamDone) {
            b.introSlamDone = true;
            setzeBossKameraWackel(tick, 0.16);
            this.spawnRocks(tick, x, gy, z, 24, 2.6, 4.2, i * 11 + 5, 4.2);
            const atk = b.actions.attack;
            if (atk) {
              const prev = b.actions[b.current];
              atk.reset().play();
              atk.paused = true;
              atk.time = 0;
              if (prev && prev !== atk) {
                prev.paused = false;
                prev.crossFadeTo?.(atk, 0.06, false);
              }
              b.current = "attack";
            }
          }
          if (b.current === "attack" && b.actions.attack) {
            const act = b.actions.attack;
            const prof = angriffProfil(id);
            const clip = (act as unknown as { getClip?: () => { duration: number } }).getClip?.();
            const clipDur = clip && clip.duration > 0 ? clip.duration : 0.4;
            const u = Math.max(0, Math.min(1, (introP - 0.84) / 0.16));
            act.time = Math.min(clipDur, prof.windup * clipDur * (0.45 + 0.55 * u));
            act.paused = true;
          } else {
            const baseClip = b.actions.idle ? "idle" : "walk";
            if (b.current !== baseClip) {
              const prev = b.actions[b.current];
              const next = b.actions[baseClip];
              if (next) {
                next.reset().play();
                if (prev) {
                  prev.paused = false;
                  prev.crossFadeTo?.(next, 0.15, false);
                }
                b.current = baseClip;
              }
            }
          }
          b.prevHp = hp;
          b.hitT = 0;
          b.mixer.update(dt);
          b.root.updateWorldMatrix(true, true);
          const armRise = 0.65 * pose.rise * (1 - pose.arms);
          bossArme(b, armRise + 1.25 * pose.arms, armRise + 1.25 * pose.arms);
          continue;
        }

        // K315: Angriffszustand aus der Sim (kein lokaler Zufallszyklus).
        const simT = tick * SIM_TICK_STEP;
        const aS = mirror.angriffStart ? mirror.angriffStart[i] : -1;
        const aArt = mirror.angriffArt ? mirror.angriffArt[i] : 0;
        const ziel = mirror.zielWinkel ? mirror.zielWinkel[i] : facing;
        const aDur = Math.max(0.05, angriffDauer(id));
        const aElapsed = aS > ANGRIFF_KEIN * 0.5 ? simT - aS : -1;
        const wNew = mirror.angriffWindup ? mirror.angriffWindup[i] : 0;
        const sNew = mirror.angriffStrike ? mirror.angriffStrike[i] : BOSS_STRIKE_S;
        const rNew = mirror.angriffRecover ? mirror.angriffRecover[i] : BOSS_RECOVER_S;
        const useNew = target && wNew > 0;
        let attackLive = false;
        let aP = 0;
        let clipFrac = 0;
        let yawExtra = 0;
        let phaseKind: "windup" | "strike" | "recover" | "none" = "none";
        let phaseU = 0;
        if (useNew) {
          const ph = bossAngriffPhase(aElapsed, wNew, sNew, rNew);
          phaseKind = ph.phase;
          phaseU = ph.u;
          attackLive = ph.phase !== "none";
          const prof = angriffProfil(id);
          if (ph.phase === "windup") {
            clipFrac = ph.u * prof.windup;
            // K448 R2: Hohler Koenig schwingt seitlich (4/4), Knochenherr und
            // Moorkoenigin bleiben aufrecht (kein seitliches Wegkippen).
            yawExtra = id === "hollow_king"
              ? -0.78 * Math.sin(Math.min(1, ph.u * 1.15) * Math.PI * 0.5)
              : 0;
          } else if (ph.phase === "strike") {
            clipFrac = prof.windup + ph.u * (prof.strikeEnd - prof.windup);
            yawExtra = 0.16 * (1 - ph.u);
          } else if (ph.phase === "recover") {
            clipFrac = prof.strikeEnd + ph.u * (1 - prof.strikeEnd);
          }
          aP = clipFrac;
        } else {
          attackLive = aElapsed >= 0 && aElapsed < aDur;
          aP = attackLive ? aElapsed / aDur : 0;
          clipFrac = aP;
        }
        // Treffer bei HP-Abfall (unterbricht den Angriff)
        if (b.prevHp > 0 && hp < b.prevHp - 0.0005) {
          b.hitT = 0.22;
          if (attackLive) b.lastAtkStart = aS;
          b.actions.hit?.reset().play();
        }
        b.prevHp = hp;
        if (b.hitT > 0) b.hitT = Math.max(0, b.hitT - dt * (bossHeavy ? k531SlowFactor(1000 + i, now) : 1));
        if (attackLive && aS !== b.lastAtkStart) {
          b.lastAtkStart = aS;
          b.strikeAtkStart = ANGRIFF_KEIN;
          if (b.hitT <= 0) {
            zaehleGegner(id, "angriffClipGestartet");
            const next = b.actions.attack;
            if (next) {
              next.reset().play();
              const clip = (next as unknown as { getClip?: () => { duration: number } }).getClip?.();
              const clipDur = clip && clip.duration > 0 ? clip.duration : aDur;
              next.time = Math.min(clipDur, Math.max(0, clipFrac * clipDur));
              next.paused = true;
              const prev = b.actions[b.current];
              if (prev && prev !== next) {
                prev.paused = false;
                prev.crossFadeTo?.(next, 0.08, false);
              }
              b.current = "attack";
            }
            b.root.rotation.y = ziel;
            b.lastFacing = ziel;
          }
        }
        // STRUKTUR K337: Schlagfenster des Boss-Angriffs sichtbar erreicht.
        if (attackLive && b.strikeAtkStart !== aS) {
          if (useNew) {
            if (phaseKind === "strike" || phaseKind === "recover") {
              b.strikeAtkStart = aS;
              zaehleGegner(id, "angriffTraf");
            }
          } else {
            const prof = angriffProfil(id);
            if (aP >= prof.windup && aP <= prof.strikeEnd) {
              b.strikeAtkStart = aS;
              zaehleGegner(id, "angriffTraf");
            }
          }
        }
        // K448: sparsames Glimmen in der Boss-Farbe im Ausholen/Schlag.
        if (b.glow) {
          if (useNew && (phaseKind === "windup" || phaseKind === "strike" || phaseKind === "recover")) {
            const u = phaseKind === "windup" ? phaseU : 1;
            const fade = phaseKind === "recover" ? 1 - phaseU : 1;
            const farbe = bossFarbe(id);
            const stark = id === "hollow_king";
            b.glow.visible = true;
            b.glow.position.set(x, gy + b.heightM * 0.55, z);
            const gs = b.heightM * (stark ? 0.55 + 0.75 * u : 0.42 + 0.30 * u);
            b.glow.scale.set(gs, gs, 1);
            // K448 R2: kein blauer Aura-Nebel um Knochenherr/Moorkoenigin;
            // das Glimmen sitzt am Bodenriss (BossBodenZeichen), nicht als
            // grosser Leuchtballen am Koerper.
            (b.glow.material as THREE.SpriteMaterial).opacity =
              (stark ? 0.14 + 0.34 * u : 0.03 + 0.07 * u) * fade;
            const lichtK = (0.45 + 0.55 * u) * fade;
            this.setzeBossLicht(farbe.hex, x, gy + 0.85, z, 1.15 * lichtK);
            setBodenNebelLicht(1, x, gy + 0.85, z, 0.60 * lichtK);
            setBodenNebelLichtFarbe(1, farbe.rgb[0] / 255, farbe.rgb[1] / 255, farbe.rgb[2] / 255);
          } else {
            b.glow.visible = false;
          }
        }
        // K448: Schlag platzt auf: Erdbrocken an der Trefferflaeche.
        if (useNew && phaseKind === "strike" && b.strikeBurstAtk !== aS) {
          b.strikeBurstAtk = aS;
          const hz = mirror.hazards;
          let burst = false;
          if (hz) {
            for (let j = 0; j < hz.count; j++) {
              if (hz.owner[j] !== i) continue;
              const hx = hz.x[j], hz2 = hz.z[j];
              this.spawnRocks(
                tick, hx, heightNearest(hx, hz2), hz2, 20,
                Math.max(0.5, hz.radius[j] * 0.8), 4.0, i * 31 + j + 1, 4.0,
              );
              burst = true;
            }
          }
          const khBurst = id === "hollow_king";
          if (!burst) {
            const tx = mirror.angriffX ? mirror.angriffX[i] : x;
            const tz = mirror.angriffZ ? mirror.angriffZ[i] : z;
            if (Number.isFinite(tx) && Number.isFinite(tz)) {
              this.spawnRocks(tick, tx, heightNearest(tx, tz), tz, khBurst ? 22 : 36, khBurst ? 1.9 : 2.6, khBurst ? 4.1 : 5.0, i * 17 + 2, 4.6, khBurst ? 1 : 1.8);
            }
          }
          this.spawnRocks(tick, x, gy, z, khBurst ? 12 : 18, 1.4, 3.4, i * 23 + 7, 3.8, khBurst ? 1 : 1.5);
          const dx = mirror.angriffX ? mirror.angriffX[i] : x;
          const dz = mirror.angriffZ ? mirror.angriffZ[i] : z;
          const dustX = Number.isFinite(dx) ? dx : x;
          const dustZ = Number.isFinite(dz) ? dz : z;
          this.spawnDust(tick, dustX, heightNearest(dustX, dustZ), dustZ, khBurst ? 10 : 24, khBurst ? 1.8 : 2.6, i * 29 + 3);
          this.spawnDust(tick, x, gy, z, khBurst ? 4 : 10, khBurst ? 1.2 : 2.0, i * 37 + 9);
        }
        // Ring-Telegraph nur noch fuer die anderen Bosse; die K448-Bosse zeigen
        // ihren dunklen Riss/Schatten (BossBodenZeichen), keinen hellen Ring.
        if (!useNew && attackLive && (aArt === ANGRIFF_ART.BOSS || aArt === ANGRIFF_ART.TELEGRAPH || aArt === ANGRIFF_ART.EXPLODE)) {
          const prof = angriffProfil(id);
          b.ring.visible = true;
          b.ring.position.set(x, gy + 0.06, z);
          if (aP < prof.windup) {
            const p = Math.min(1, aP / Math.max(0.001, prof.windup));
            const rs = b.heightM * (0.45 + 0.45 * p);
            b.ring.scale.set(rs, 1, rs);
            (b.ring.material as THREE.MeshBasicMaterial).opacity = 0.55 * p + 0.15;
          } else {
            const p = Math.max(0, Math.min(1, (aP - prof.windup) / Math.max(0.001, prof.strikeEnd - prof.windup)));
            const rs = b.heightM * 0.9;
            b.ring.scale.set(rs, 1, rs);
            (b.ring.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.5;
          }
        } else {
          b.ring.visible = false;
        }
        // Clip-Zustand (Tod geht vor, Treffer unterbricht, Angriff laeuft aus der Sim-Zeit)
        if (b.hitT > 0) {
          if (b.current !== "hit") {
            zaehleGegner(id, "trefferClip");
            const prev = b.actions[b.current];
            const next = b.actions.hit;
            if (next) {
              next.reset().play();
              if (prev) {
                prev.paused = false;
                prev.crossFadeTo?.(next, 0.05, false);
              }
              b.current = "hit";
            }
          }
        } else if (attackLive && b.current === "attack") {
          const act = b.actions.attack;
          if (act) {
            const clip = (act as unknown as { getClip?: () => { duration: number } }).getClip?.();
            const clipDur = clip && clip.duration > 0 ? clip.duration : aDur;
            act.time = Math.min(clipDur, Math.max(0, clipFrac * clipDur));
            act.paused = true;
          }
          b.root.rotation.y = ziel + yawExtra;
          b.lastFacing = ziel;
        } else {
          // K315: idle waehrend des Auftauch-Intros; sonst Laufclip.
          const rest = this.intro.has(id) && grow < 0.999;
          const baseClip = rest && b.actions.idle ? "idle" : "walk";
          if (b.current !== baseClip) {
            const prev = b.actions[b.current];
            const next = b.actions[baseClip];
            if (next) {
              next.reset().play();
              if (prev) {
                prev.paused = false;
                prev.crossFadeTo?.(next, 0.15, false);
              }
              b.current = baseClip;
            }
          }
        }
        b.mixer.update(dt * (bossHeavy ? k531SlowFactor(1000 + i, now) : 1));
        // K448 R2: Aushol-Pose (Arme hoch + Koerper zurueck) nach dem Mixer.
        // Hohler Koenig behaelt seine seitliche Schwung-Pose (Sehprobe 4/4);
        // Knochenherr und Moorkoenigin holen aufrecht mit hohen Armen aus und
        // schlagen dann sichtbar nach vorn/unten (kein seitliches Kippen, kein
        // abgeloester Kopf).
        if (useNew && phaseKind !== "none") {
          b.root.updateWorldMatrix(true, true);
          const kh = id === "hollow_king";
          const armA = kh ? 1.85 : id === "bone_lord" ? 1.75 : 1.30;
          const strikeArm = kh ? -0.35 : 0.0;
          const pitchBack = kh ? 0.62 : 0.14;
          const pitchStrike = kh ? 0.55 : 0.62;
          const scaleWide = kh ? 0.22 : 0.14;
          const scaleHigh = kh ? 0.48 : 0.50;
          const spineBack = kh || id !== "bone_lord" ? 0 : -0.06;
          const spineStrike = kh ? 0 : 0.34;
          if (phaseKind === "windup") {
            const u = phaseU;
            bossArme(b, armA * u, armA * u, 0.32 * u, 0.32 * u);
            b.root.rotation.x = tilt.tiltX - pitchBack * u;
            b.root.scale.set(grow * (1 + scaleWide * u), grow * (1 + scaleHigh * u), grow * (1 + scaleWide * u));
            if (spineBack !== 0) rotateBossBoneFromRest(b, "spine", 1, 0, 0, spineBack * u);
          } else if (phaseKind === "strike") {
            const u = phaseU;
            const k = Math.min(1, u * 6 + 0.35);
            const back = 1 - k;
            bossArme(b, armA * back + strikeArm * k, armA * back + strikeArm * k, 0.32 * back, 0.32 * back);
            b.root.rotation.x = tilt.tiltX - pitchBack * back + pitchStrike * k;
            b.root.scale.set(
              grow * (1 + scaleWide * back) * (1 + 0.14 * k),
              grow * (1 + scaleHigh * back) * (1 - (kh ? 0.12 : 0.20) * k),
              grow * (1 + scaleWide * back),
            );
            if (spineStrike !== 0) rotateBossBoneFromRest(b, "spine", 1, 0, 0, spineBack * back + spineStrike * k);
          } else {
            const back = 1 - phaseU;
            bossArme(b, strikeArm * back, strikeArm * back);
            b.root.rotation.x = tilt.tiltX + pitchStrike * back;
            b.root.scale.set(grow * (1 + 0.14 * back), grow * (1 - (kh ? 0.12 : 0.20) * back), grow);
            if (spineStrike !== 0) rotateBossBoneFromRest(b, "spine", 1, 0, 0, spineStrike * back);
          }
        }

      } else if (b.alive && !alive && this.enabled) {
        // Tod einmal ausspielen (K448: 2,0 s in Stufen fuer die 3 Auftritts-Bosse)
        b.alive = false;
        b.deathT = target ? BOSS_TOD_S : 1.4;
        b.todAge = 0;
        zaehleGegner(id, "todClip");
        this.ensureBossFx(b);
        b.root.visible = true;
        const gyD = sanftFolgen(this.groundSm.get(id) ?? Number.NaN, heightNearest(b.lastX, b.lastZ), dt);
        this.groundSm.set(id, gyD);
        const tiltD = terrainTiltAt(b.lastX, b.lastZ, 0.6);
        b.root.position.set(b.lastX, gyD, b.lastZ);
        b.root.rotation.set(tiltD.tiltX, b.lastFacing, tiltD.tiltZ);
        b.shadow.visible = true;
        b.shadow.position.set(b.lastX, heightNearest(b.lastX, b.lastZ) + 0.04, b.lastZ);
        const s = b.heightM * 0.68;
        b.shadow.scale.set(s, s, s);
        b.ring.visible = false;
        if (b.glow) b.glow.visible = false;
        const next = b.actions.death;
        if (next) {
          const prev = b.actions[b.current];
          next.reset().play();
          if (prev) prev.crossFadeTo(next, 0.08, false);
          b.current = "death";
        }
        b.mixer.update(0);
        if (target) this.updateBossTod(b, 0, gyD, tiltD);
      } else if (b.deathT > 0 && this.enabled) {
        const stepDt = Math.min(dt, b.deathT);
        b.deathT = Math.max(0, b.deathT - dt);
        b.todAge = (b.todAge ?? 0) + stepDt;
        b.mixer.update(dt * (bossHeavy ? k531SlowFactor(1000 + i, now) : 1));
        if (target) {
          const gyD = sanftFolgen(this.groundSm.get(id) ?? Number.NaN, heightNearest(b.lastX, b.lastZ), dt);
          this.groundSm.set(id, gyD);
          const tiltD = terrainTiltAt(b.lastX, b.lastZ, 0.6);
          this.updateBossTod(b, b.todAge, gyD, tiltD);
        }
        if (b.deathT <= 0) {
          b.root.visible = false;
          b.shadow.visible = false;
          b.ring.visible = false;
          this.restoreBossFarbe(b);
          this.hideBossFx(b);
        }
      } else {
        if (!b.alive) {
          b.root.visible = false;
          b.shadow.visible = false;
          b.ring.visible = false;
          this.hideBossFx(b);
        }
      }
      if (!this.enabled) {
        b.root.visible = false;
        b.shadow.visible = false;
        b.ring.visible = false;
        this.hideBossFx(b);
      }
    }
    this.bodenZeichen?.update(mirror, tick);
    this.updateRocks(tick);
    this.updateDust(tick);
    this.visibleCount = visible;
  }
}
