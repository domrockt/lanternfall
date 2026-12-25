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
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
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
import { ENEMY_LIST } from "../data";
import { loadAstcKtx2, astcUploadSupported } from "./ktx2";
import {
  ENEMY_TURN_RATE,
  HERO_TURN_RATE,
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

const SRGB_MAP_FRAGMENT = `#ifdef USE_MAP
	vec4 sampledDiffuseColor = sRGBTransferEOTF( texture2D( map, vMapUv ) );
	diffuseColor *= sampledDiffuseColor;
#endif`;
const SRGB_EMISSIVE_FRAGMENT = `#ifdef USE_EMISSIVEMAP
	vec4 emissiveColor = sRGBTransferEOTF( texture2D( emissiveMap, vEmissiveMapUv ) );
	totalEmissiveRadiance *= emissiveColor.rgb;
#endif`;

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
      .replace("#include <emissivemap_fragment>", SRGB_EMISSIVE_FRAGMENT);
  };
}

/** Kraeftiger weicher Kontaktschatten (dunkle Figuren brauchen Bodenhaftung). */
function makeFigureShadowTexture(): THREE.Texture {
  const s = 64;
  const data = new Uint8Array(s * s * 4);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (x + 0.5) / s - 0.5, dy = (y + 0.5) / s - 0.5;
      const r = Math.sqrt(dx * dx + dy * dy) * 2;
      const a = r >= 1 ? 0 : r < 0.45 ? 0.92 - (r / 0.45) * 0.24 : 0.68 * Math.pow(1 - (r - 0.45) / 0.55, 1.6);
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
  anim: THREE.InstancedBufferAttribute;
  anim2: THREE.InstancedBufferAttribute;
  material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  emerge: THREE.InstancedBufferAttribute;
  count: number;
  tris: number;
  /** K120: naechste Instanz zur Kamera (fuer LRZ-Reihenfolge von vorn nach hinten). */
  minDist2: number;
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
  emerge?: number;
  far?: boolean;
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
}

function makeVatMaterial(
  tex: VatTextures,
  vat: THREE.DataTexture,
  clips: { walk: [number, number]; attack: [number, number]; hit: [number, number]; death: [number, number]; death2: [number, number] },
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
  // K120: Tablet ohne anisotropes Filtern auf Figurenkarten (Fragmentzeit).
  const figAniso = tablet ? 1 : 4;
  albedo.anisotropy = figAniso;
  if (normal) normal.anisotropy = figAniso;
  const uLantern = { value: new THREE.Vector3() };
  const uClipStart = { value: new THREE.Vector4(clips.walk[0], clips.attack[0], clips.hit[0], clips.death[0]) };
  const uClipLen = { value: new THREE.Vector4(clips.walk[1], clips.attack[1], clips.hit[1], clips.death[1]) };
  const uDeath2Start = { value: clips.death2[0] };
  const uDeath2Len = { value: clips.death2[1] };
  const uVatMin = { value: opts.vatMin ?? new THREE.Vector3(0, 0, 0) };
  const uVatMax = { value: opts.vatMax ?? new THREE.Vector3(1, 1, 1) };
  const uVatW = { value: opts.vatW ?? 1 };
  const uVatStride = { value: opts.vatStride ?? 1 };
  const uVatFrames = { value: opts.vatFrames ?? 1 };
  // K120: Auf dem Tablet kosten Normal-Maps auf den vielen Gegner-Fragmenten
  // ~6-8 ms/Bild (Tangentenraum + KTX2-Sampler). K149: bei 15:00 (Boss + viele
  // Nahgegner) reichte die Restzeit nicht fuer 0/12 >37 ms; deshalb auf dem
  // Tablet alle Figuren ohne Normalen-Map (Farbe/Emissive/Lambert bleiben).
  const dropNormal = tablet;
  const useNormal = dropNormal ? null : normal;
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
  mat.userData.uLanternPos = uLantern;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVat = { value: vat };
    shader.uniforms.uLanternPos = uLantern;
    shader.uniforms.uClipStart = uClipStart;
    shader.uniforms.uClipLen = uClipLen;
    shader.uniforms.uDeath2Start = uDeath2Start;
    shader.uniforms.uDeath2Len = uDeath2Len;
    shader.uniforms.uVatMin = uVatMin;
    shader.uniforms.uVatMax = uVatMax;
    shader.uniforms.uVatW = uVatW;
    shader.uniforms.uVatStride = uVatStride;
    shader.uniforms.uVatFrames = uVatFrames;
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
}`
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
}`
      : `vec3 vatReadNrm(float frame) {
  return texelFetch(uVat, vatCoord(int(frame + 0.5), 1.0), 0).xyz;
}`;
    // K24: Tablet-Fernfiguren interpolieren jetzt wie Nahfiguren zwischen
    // zwei Nachbarframes. Vorher rastete der Frame auf gerade Zahlen (halbe
    // Bildrate, jedes zweite Bild stehenbleiben = Zucken bei 30 FPS).
    const animCode = !tablet
      ? `
        float vf0; float vf1; float vbl;
        float vModeT = aAnim.y < 0.5 ? aAnim.x : aAnim.z;
        vatClipFrames(aAnim.y, vModeT, vf0, vf1, vbl);
        vec3 vatPos1 = mix(vatReadPos(vf0), vatReadPos(vf1), vbl);
        vec3 vatNrm1 = normalize(mix(vatReadNrm(vf0), vatReadNrm(vf1), vbl));
        float vs0; float vs1; float vsb;
        float vsModeT = aAnim2.y < 0.5 ? aAnim2.x : aAnim2.z;
        vatClipFrames(aAnim2.y, vsModeT, vs0, vs1, vsb);
        vec3 vatPos2 = mix(vatReadPos(vs0), vatReadPos(vs1), vsb);
        vec3 vatNrm2 = normalize(mix(vatReadNrm(vs0), vatReadNrm(vs1), vsb));
        vec3 vatPos = mix(vatPos1, vatPos2, aAnim2.w);
        vec3 vatNrm = normalize(mix(vatNrm1, vatNrm2, aAnim2.w));
        vec3 objectNormal = vatNrm;`
      : `
        float vf0; float vf1; float vbl;
        float vModeT = aAnim.y < 0.5 ? aAnim.x : aAnim.z;
        vatClipFrames(aAnim.y, vModeT, vf0, vf1, vbl);
        vec3 vatPos = mix(vatReadPos(vf0), vatReadPos(vf1), vbl);
        vec3 vatNrm = normalize(mix(vatReadNrm(vf0), vatReadNrm(vf1), vbl));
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
uniform float uEmergeDepth;
uniform float uEmergeScale;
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
${readPos}
${readNrm}
void vatClipFrames(float mode, float modeT, out float f0, out float f1, out float bl) {
  float frame;
  float last;
  float loop = 0.0;
  if (mode < 0.5) {
    frame = uClipStart.x + fract(modeT) * uClipLen.x;
    last = uClipStart.x + uClipLen.x - 1.0;
    loop = 1.0;
  } else if (mode < 1.5) {
    frame = uClipStart.y + clamp(modeT, 0.0, 1.0) * (uClipLen.y - 1.0);
    last = uClipStart.y + uClipLen.y - 1.0;
  } else if (mode < 2.5) {
    frame = uClipStart.z + clamp(modeT, 0.0, 1.0) * (uClipLen.z - 1.0);
    last = uClipStart.z + uClipLen.z - 1.0;
  } else if (mode < 3.5) {
    frame = uClipStart.w + clamp(modeT, 0.0, 1.0) * (uClipLen.w - 1.0);
    last = uClipStart.w + uClipLen.w - 1.0;
  } else {
    frame = uDeath2Start + clamp(modeT, 0.0, 1.0) * (uDeath2Len - 1.0);
    last = uDeath2Start + uDeath2Len - 1.0;
  }
  f0 = floor(frame);
  f1 = f0 + 1.0;
  if (loop > 0.5) {
    if (f1 > last) f1 = uClipStart.x;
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
        vHit = aAnim.w;`)
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vFigWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    const emissiveChunk = tablet ? SRGB_EMISSIVE_FRAGMENT : `#include <emissivemap_fragment>`;
    let frag = shader.fragmentShader
      .replace("#include <lights_pars_begin>", FIGURE_LIGHTS_PARS)
      .replace("#include <lights_fragment_end>", FIGURE_FILL)
      .replace("#include <common>", `#include <common>\nvarying float vHit;\nvarying vec3 vFigWorld;\nuniform vec3 uLanternPos;`)
      .replace(
        "#include <emissivemap_fragment>",
        `${emissiveChunk}
        float figRim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.2);
        float figD = distance(vFigWorld, uLanternPos);
        float figWarm = pow(clamp(1.0 - figD / 4.6, 0.0, 1.0), 2.0);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.03, 0.03, 0.04);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.80, 0.55) * figWarm * 0.18;
        // K56 (FREMD v3-KAMERA): blaues Fresnel-Randlicht war Ursache des Glas-Looks;
        // nur noch ein schmaler warmer Schimmer, Knochen/Stoff bleiben matt.
        totalEmissiveRadiance += vec3(0.52, 0.42, 0.30) * figRim * 0.09;
        float hitRim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.0);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.62, 0.34) * vHit * 0.28;
        totalEmissiveRadiance += vec3(1.0, 0.48, 0.20) * hitRim * vHit * 0.42;
        ${tablet ? "totalEmissiveRadiance += diffuseColor.rgb * vec3(0.34, 0.35, 0.39) * 0.60;" : ""}`,
      );
    if (tablet) frag = frag.replace("#include <map_fragment>", SRGB_MAP_FRAGMENT);
    shader.fragmentShader = frag;
  };
  mat.customProgramCacheKey = () =>
    `lf-vat-figure-v5-${tablet ? "tl" : "ps"}-${farMode ? "f" : "n"}-${quantized ? "q" : "h"}-${useNormal ? 1 : 0}${emissive ? 1 : 0}${roughness ? 1 : 0}`;
  return mat;
}

async function loadVatTextures(
  dir: string,
  meta: FigureMeta,
  tag: "near" | "far" = "near",
  tablet = false,
): Promise<VatTextures> {
  if (tablet && astcUploadSupported()) {
    const opt = { anisotropy: 1 };
    const maps = (await loadTabletMaps())[meta.id] ?? { normal: true, emissive: true, roughness: true };
    const albedo = await loadAstcKtx2(`${dir}/albedo.ktx2`, { ...opt, colorSpace: THREE.NoColorSpace });
    if (albedo) {
      // K149: keine Normalen-Map auf dem Tablet (Fragmentzeit bei 45 Gegnern/Boss).
      const wantNormal = false && maps.normal && !(tag === "far");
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

async function loadVatClass(
  id: string,
  meta: FigureMeta,
  parent: THREE.Object3D,
  tag: "near" | "far",
  textures: VatTextures,
  capacity = 1024,
  tablet = false,
  binOverride?: string,
  nameSuffix = "",
): Promise<VatClass> {
  const dir = `${BASE}/${id}`;
  const binName = binOverride ?? (tag === "near" ? (meta.near?.bin ?? "geo.bin") : (meta.far?.bin ?? "geo.bin"));
  let ab: ArrayBuffer;
  if (tablet) {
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
  const dv = new DataView(ab);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  const quantized = magic === "LFQ1" || magic === "LFQ2";
  const rgbQuant = magic === "LFQ2";
  let nvert: number, nidx: number, nframes: number, dataOff: number;
  let vatMin = new THREE.Vector3(0, 0, 0), vatMax = new THREE.Vector3(1, 1, 1);
  if (quantized) {
    nvert = dv.getUint32(4, true);
    nidx = dv.getUint32(8, true);
    nframes = dv.getUint32(12, true);
    vatMin = new THREE.Vector3(dv.getFloat32(16, true), dv.getFloat32(20, true), dv.getFloat32(24, true));
    vatMax = new THREE.Vector3(dv.getFloat32(28, true), dv.getFloat32(32, true), dv.getFloat32(36, true));
    dataOff = 40;
  } else {
    nvert = dv.getUint32(0, true);
    nidx = dv.getUint32(4, true);
    nframes = dv.getUint32(8, true);
    dataOff = 16;
  }
  let off = dataOff;
  const pos = new Float32Array(ab, off, nvert * 3); off += nvert * 12;
  const nrm = new Float32Array(ab, off, nvert * 3); off += nvert * 12;
  const uv = new Float32Array(ab, off, nvert * 2); off += nvert * 8;
  const idx = new Uint32Array(ab, off, nidx); off += nidx * 4;
  const vatBytes = quantized
    ? nvert * nframes * 2 * (rgbQuant ? 3 : 4)
    : nvert * nframes * 2 * 4 * 2;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const vatIndex = new Float32Array(nvert);
  for (let i = 0; i < nvert; i++) vatIndex[i] = i;
  geo.setAttribute("aVatIndex", new THREE.BufferAttribute(vatIndex, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, meta.heightM * 0.5, 0), meta.heightM * 1.5);

  let vatW = nvert;
  let vatStride = 1;
  let vatData: Uint8Array | Uint16Array;
  if (rgbQuant) {
    // LFQ2: RGB8 -> RGBA8 fuer die DataTexture expandieren, optional mit
    // Zeilenumbruch gegen Adreno MAX_TEXTURE_SIZE 8192.
    if (nvert > 8192) {
      vatW = 4096;
      vatStride = Math.ceil(nvert / vatW);
    }
    const src = new Uint8Array(ab, off, vatBytes);
    const dst = new Uint8Array(vatW * vatStride * 2 * nframes * 4);
    const plane = vatW * vatStride;
    for (let f = 0; f < nframes; f++) {
      for (let ro = 0; ro < 2; ro++) {
        const so = (f * 2 + ro) * nvert * 3;
        const dBase = (f * 2 + ro) * plane * 4;
        for (let i = 0; i < nvert; i++) {
          const d = dBase + i * 4;
          const si = so + i * 3;
          dst[d] = src[si];
          dst[d + 1] = src[si + 1];
          dst[d + 2] = src[si + 2];
          dst[d + 3] = 255;
        }
      }
    }
    vatData = dst;
  } else if (quantized && tablet && nvert > 8192) {
    // Adreno MAX_TEXTURE_SIZE 8192: Zeilenumbruch statt zu breiter Textur.
    vatW = 4096;
    vatStride = Math.ceil(nvert / vatW);
    const src = new Uint8Array(ab, off, vatBytes);
    const srcRow = nvert * 4;
    const dst = new Uint8Array(vatW * vatStride * 2 * nframes * 4);
    for (let f = 0; f < nframes; f++) {
      const sf = f * 2 * srcRow;
      const df = f * 2 * vatStride * vatW * 4;
      for (let r = 0; r < vatStride; r++) {
        const s0 = r * vatW * 4;
        const len = Math.min(vatW, nvert - r * vatW) * 4;
        dst.set(src.subarray(sf + s0, sf + s0 + len), df + s0);
        dst.set(src.subarray(sf + srcRow + s0, sf + srcRow + s0 + len), df + vatStride * vatW * 4 + s0);
      }
    }
    vatData = dst;
  } else {
    vatData = quantized ? new Uint8Array(ab, off, vatBytes) : new Uint16Array(ab, off, vatBytes / 2);
  }
  const vat = quantized
    ? new THREE.DataTexture(vatData as Uint8Array, vatW, vatStride * nframes * 2, THREE.RGBAFormat, THREE.UnsignedByteType)
    : new THREE.DataTexture(vatData as Uint16Array, vatW, vatStride * nframes * 2, THREE.RGBAFormat, THREE.HalfFloatType);
  vat.minFilter = THREE.NearestFilter;
  vat.magFilter = THREE.NearestFilter;
  vat.generateMipmaps = false;
  vat.flipY = false;
  vat.needsUpdate = true;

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
  };
  const style = meta.style || "humanoid";
  const emergeDepth = style === "ghost" ? meta.heightM * 0.25 : style === "flyer" ? meta.heightM * 0.15 : meta.heightM * 1.05;
  const emergeScale = style === "ghost" ? 0.55 : style === "flyer" ? 0.85 : 1.0;
  const material = makeVatMaterial(textures, vat, clips, {
    tablet, far: tag === "far", quantized, vatMin, vatMax, vatW, vatStride, vatFrames: nframes,
  }, emergeDepth, emergeScale);
  material.userData.vatTexture = vat;
  const mesh = new THREE.InstancedMesh(geo, material, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.name = `fig3d-${id}-${tag}${nameSuffix}`;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const anim = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  anim.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aAnim", anim);
  const anim2 = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  anim2.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aAnim2", anim2);
  const emerge = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  emerge.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aEmerge", emerge);
  parent.add(mesh);
  return { id, meta, mesh, anim, anim2, emerge, material, count: 0, tris: Math.floor(nidx / 3), minDist2: Infinity };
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

  setCullCamera(camera: THREE.Camera): void { this.cullCamera = camera; }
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
  private scratchMat = new THREE.Matrix4();
  private scratchPos = new THREE.Vector3();
  private scratchQuat = new THREE.Quaternion();
  private scratchScale = new THREE.Vector3();
  private yAxis = new THREE.Vector3(0, 1, 0);
  private shadowMat = new THREE.Matrix4();
  private shadowPos = new THREE.Vector3();
  private shadowQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  private shadowScale = new THREE.Vector3();
  private lastTime = 0;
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
  private slotAttackT = new Float32Array(1024);
  private slotAttackCd = new Float32Array(1024);
  private slotDeath2 = new Uint8Array(1024);
  enabled = true;
  shadowsEnabled = true;

  constructor(scene: THREE.Scene, tablet = false) {
    const tabletMode = tablet;
    this.tablet = tablet;
    this.group.name = "figures3d";
    // K149: kein groupOrder -1 — die Sky-Dome (Gruppe camera-rig, groupOrder 0,
    // renderOrder -1000) wuerde sonst NACH den Gegnern gezeichnet und deren
    // Farbe mit der Horizontfarbe ueberdecken (einfarbige Silhouetten). Die
    // Gegner bekommen stattdessen negative mesh.renderOrder (-N..-1): nach dem
    // Himmel (-1000), vor dem Boden (0), vorn->hinten fuer LRZ.
    scene.add(this.group);
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    this.shadows = new THREE.InstancedMesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ map: makeFigureShadowTexture(), transparent: true, depthWrite: false }),
      1024,
    );
    this.shadows.count = 0;
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    this.shadows.name = "figures3d-shadows";
    scene.add(this.shadows);
    this.readyPromise = (async () => {
      const loaded: string[] = [];
      const failed: string[] = [];
      try {
        const r = await fetch(`${BASE}/manifest.json`);
        if (!r.ok) throw new Error(`manifest ${r.status}`);
        this.manifest = (await r.json()) as Record<string, FigureMeta>;
      } catch (e) {
        failed.push(`manifest: ${(e as Error).message}`);
        return { loaded, failed };
      }
      const jobs: Promise<void>[] = [];
      for (const e of ENEMY_LIST) {
        const meta = this.manifest?.[e.id];
        if (!meta || meta.boss || meta.hero) continue;
        const idx = ENEMY_LIST.indexOf(e);
        jobs.push(
          (async () => {
            const texNear = await loadVatTextures(`${BASE}/${e.id}`, meta, "near", tabletMode);
            const texFar = meta.farMaps ? await loadVatTextures(`${BASE}/${e.id}`, meta, "far", tabletMode) : texNear;
            const far = await loadVatClass(e.id, meta, this.group, "far", texFar, 1024, tabletMode);
            this.classes.set(idx, far);
            this.byId.set(e.id, far);
            if (meta.near) {
              // Tablet: mittlere Stufe (~2500 Tris) unter 6 m statt der 8160er-Nahstufe
              // (K47: Dreiecksbudget bei 50+ Gegnern; Paketgroesse).
              const nearBin = tabletMode && meta.mid?.bin ? meta.mid.bin : undefined;
              const near = await loadVatClass(e.id, meta, this.group, "near", texNear, 64, tabletMode, nearBin);
              this.nearClasses.set(idx, near);
            }
            if (meta.variants && meta.variants.length > 0) {
              const vNear: VatClass[] = [];
              const vFar: VatClass[] = [];
              for (let vi = 0; vi < meta.variants.length; vi++) {
                const v = meta.variants[vi];
                vFar.push(await loadVatClass(e.id, meta, this.group, "far", texFar, 1024, tabletMode, v.farBin, `-v${vi + 1}`));
                // Tablet: nur die Fern-Varianten laden (spart ~14 MB qbin);
                // die naechsten 4 laufen ueber das normale Nah-Modell.
                if (!tabletMode) {
                  vNear.push(await loadVatClass(e.id, meta, this.group, "near", texNear, 64, tabletMode, v.nearBin, `-v${vi + 1}`));
                }
              }
              if (vNear.length > 0) this.variantNear.set(idx, vNear);
              this.variantFar.set(idx, vFar);
            }
            loaded.push(e.id);
          })().catch((err) => {
            failed.push(`${e.id}: ${(err as Error).message}`);
          }),
        );
      }
      await Promise.all(jobs);
      return { loaded, failed };
    })();
    void this.readyPromise.catch(() => {});
  }

  get ready(): Promise<{ loaded: string[]; failed: string[] }> {
    return this.readyPromise;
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

  setOverride(list: FigureInstanceOverride[] | null): void {
    this.override = list;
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
  ): void {
    const gy = heightNearest(x, z);
    const y = gy + c.meta.hover;
    this.scratchPos.set(x, y, z);
    this.scratchQuat.setFromAxisAngle(this.yAxis, facing);
    this.scratchScale.set(1, scaleY, 1);
    this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
    c.mesh.setMatrixAt(c.count, this.scratchMat);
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
    c.count++;
    if (this.shadowCount < 1024) {
      const s = heightM * 0.62;
      this.shadowPos.set(x, gy + 0.035, z);
      this.shadowScale.set(s, s, 1);
      this.shadowMat.compose(this.shadowPos, this.shadowQuat, this.shadowScale);
      this.shadows.setMatrixAt(this.shadowCount++, this.shadowMat);
    }
  }

  update(sim: SimView, lantern: THREE.Vector3, time: number): void {
    const allVat = this.allClasses();
    for (const c of allVat) {
      (c.material.userData.uLanternPos.value as THREE.Vector3).copy(lantern);
      c.minDist2 = Infinity;
    }
    if (this.cullCamera) {
      this.sortCamX = this.cullCamera.position.x;
      this.sortCamZ = this.cullCamera.position.z;
    } else {
      this.sortCamX = lantern.x;
      this.sortCamZ = lantern.z;
    }
    if (!this.enabled) {
      for (const c of allVat) {
        c.mesh.visible = false;
        c.count = 0;
      }
      this.shadows.visible = false;
      return;
    }
    const dt = this.lastTime < 0 ? 0 : Math.max(0, Math.min(0.1, time - this.lastTime));
    this.lastTime = time;
    for (const c of allVat) c.count = 0;
    this.shadowCount = 0;

    const facingRot = (f: number) => (f & 7) * (Math.PI / 4);
    if (this.override) {
      for (const o of this.override) {
        const far = this.classes.get(o.type);
        if (!far) continue;
        const vList = this.variantNear.get(o.type);
        const c = o.far === true ? far : ((vList && vList.length > 0 ? vList[0] : this.nearClasses.get(o.type)) ?? far);
        const h = c.meta.heightM;
        const seed = stableSeed(o.type, o.type);
        const phase = o.phase !== undefined
          ? (((o.phase % 1) + 1) % 1)
          : ((((o.frame ?? 0) / 8 + time * 1.5 + seed) % 1) + 1) % 1;
        let mode = 0, modeT = 0, sy = 1, mix2 = 0;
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
        }
        this.put(c, o.x, o.z, facingRot(o.facing), h, phase, mode, modeT, vatHitFlashLevel(o.hit ?? 0), sy, phase, 0, 0, mix2, o.emerge ?? 0);
      }
    } else {
      const n = Math.min((sim as SimView & { enemyCount?: () => number }).enemyCount?.() ?? sim.count, 1024);
      // Die naechsten Gegner bekommen das Nah-Modell, der Rest das Fern-Modell.
      // Tablet: nur die 8 naechsten im 10-m-Radius (Dreiecksbudget), Rest Fern.
      this.nearSelected.fill(0);
      if (this.nearClasses.size > 0) {
        const topNBase = Math.min(40, n);
        // Tablet: ALLES unter 6 m bekommt die Nahstufe (Regel Vorgabe 2026-12-23);
        // erst darueber Fernstufe mit weichen Normalen.
        const topN = this.tablet ? Math.min(24, topNBase) : topNBase;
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
        const maxD2 = this.tablet ? 20.25 : Infinity; // K47: 4,5 m (60 Gegner -> Vertex-Fetches)
        for (let k = 0; k < topN; k++) {
          if (this.nearDist[k] <= maxD2) this.nearSelected[this.nearList[k]] = 1;
        }
      }
      const hitArr = sim.hit;
      const ageArr = sim.spawnAge;
      for (let i = 0; i < n; i++) {
        const type = sim.type[i];
        const far = this.classes.get(type);
        if (!far) continue;
        const x = sim.x[i], z = sim.z[i];
        // K158: Blick/Oberkoerper zur Heldin (statt Oktant oder Rueckstossrichtung).
        const ax = lantern.x - x, az = lantern.z - z;
        const heroYaw = ax * ax + az * az > 1e-4 ? Math.atan2(ax, az) : facingRot(sim.facing[i]);
        // K24: stabiler Seed/Phase/Drehwinkel je Slot statt x/z- und Tempo-Hash.
        if (!this.slotInit[i] || this.slotType[i] !== type) {
          const seed = stableSeed(i, type);
          this.slotInit[i] = 1;
          this.slotType[i] = type;
          this.slotSeed[i] = seed;
          this.slotPhase[i] = seed;
          this.slotYaw[i] = heroYaw;
          this.slotLastX[i] = x;
          this.slotLastZ[i] = z;
          this.slotLastHit[i] = 0;
          this.slotKnockX[i] = 0;
          this.slotKnockZ[i] = 0;
          this.slotAttackT[i] = 0;
          this.slotAttackCd[i] = 0.7 + seed * 1.6;
          this.slotDeath2[i] = seed > 0.5 ? 1 : 0;
        } else {
          const dx = x - this.slotLastX[i], dz = z - this.slotLastZ[i];
          const dist = Math.hypot(dx, dz);
          if (dist > 2.0) {
            // Recycled/teleportierter Slot: neu initialisieren, nicht interpolieren.
            const seed = this.slotSeed[i];
            this.slotPhase[i] = seed;
            this.slotYaw[i] = heroYaw;
            this.slotLastHit[i] = 0;
            this.slotKnockX[i] = 0;
            this.slotKnockZ[i] = 0;
            this.slotAttackT[i] = 0;
          } else {
            const stride = (far.meta.anim?.walk?.strideM ?? Math.max(0.35, far.meta.heightM * 0.56)) *
              (0.86 + 0.28 * stableSeed(i + 97, type));
            this.slotPhase[i] = integratePhase(this.slotPhase[i], dist, stride);
            this.slotYaw[i] = turnToward(this.slotYaw[i], heroYaw, ENEMY_TURN_RATE, dt);
          }
          this.slotLastX[i] = x;
          this.slotLastZ[i] = z;
        }
        const seed = this.slotSeed[i];
        const vNear = this.variantNear.get(type);
        const vFar = this.variantFar.get(type);
        let c: VatClass;
        if (vNear && vNear.length > 0) {
          const vi = Math.min(vNear.length - 1, Math.floor(seed * 997) % vNear.length);
          c = this.nearSelected[i] ? vNear[vi] : (vFar?.[vi] ?? far);
        } else if (vFar && vFar.length > 0) {
          const vi = Math.min(vFar.length - 1, Math.floor(seed * 997) % vFar.length);
          const nearBase = this.nearClasses.get(type) ?? far;
          c = this.nearSelected[i] ? nearBase : vFar[vi];
        } else {
          c = (this.nearSelected[i] && this.nearClasses.get(type)) || far;
        }
        // K149: kein Sichtfeld-Culling mehr — jeder lebende Gegner wird
        // gezeichnet (Tablet-Deckel 45 liegt in der Simulation, nicht im Render).
        const h = c.meta.heightM;
        const phase = this.slotPhase[i];
        // Rueckstoss (Render-Offset, keine Sim-Aenderung): beim neuen Treffer
        // in Schlagrichtung (vom Spieler weg) setzen, dann weich abklingen.
        const hv = hitArr ? (hitArr[i] ?? 0) : 0;
        if (hv > 0.001 && this.slotLastHit[i] <= 0.001) {
          let kx = x - lantern.x, kz = z - lantern.z;
          const kl = Math.hypot(kx, kz);
          if (kl > 1e-4) { kx /= kl; kz /= kl; } else { kx = Math.sin(this.slotYaw[i]); kz = Math.cos(this.slotYaw[i]); }
          const push = 0.18 + Math.min(0.14, hv * 0.14);
          this.slotKnockX[i] = kx * push;
          this.slotKnockZ[i] = kz * push;
        }
        this.slotLastHit[i] = hv;
        this.slotKnockX[i] = decayImpulse(this.slotKnockX[i], dt, 0.085);
        this.slotKnockZ[i] = decayImpulse(this.slotKnockZ[i], dt, 0.085);
        // Angriff (Render-Trigger): nah am Spieler, mit Ausholen (Clip-Windup).
        this.slotAttackCd[i] = Math.max(0, this.slotAttackCd[i] - dt);
        if (this.slotAttackT[i] > 0) this.slotAttackT[i] = Math.max(0, this.slotAttackT[i] - dt);
        const pdx = lantern.x - x, pdz = lantern.z - z;
        const pdist = Math.hypot(pdx, pdz);
        const atkDur = c.meta.anim?.attack?.durationS ?? 0.55;
        if (hv <= 0.001 && this.slotAttackT[i] <= 0 && this.slotAttackCd[i] <= 0 && pdist < 0.75 + h * 0.22) {
          this.slotAttackT[i] = atkDur;
          this.slotAttackCd[i] = 2.2 + seed * 1.7;
          if (pdist > 1e-4) {
            this.slotYaw[i] = turnToward(this.slotYaw[i], Math.atan2(pdx, pdz), ENEMY_TURN_RATE * 2, Math.max(dt, 0.016));
          }
        }
        const age = ageArr ? ageArr[i] : 999;
        const dur = emergeDuration(type);
        const emerge = age < dur ? Math.max(0, 1 - age / dur) : 0;
        let mode = 0, modeT = phase, hit = 0, walkW = 0;
        if (hv > 0.001) {
          hit = vatHitFlashLevel(hv);
          const p = 1 - Math.min(1, hv);
          mode = 2; modeT = p;
          walkW = actionWalkWeight(p, 0.2, 0.65);
        } else if (this.slotAttackT[i] > 0) {
          const p = 1 - Math.max(0, Math.min(1, this.slotAttackT[i] / Math.max(0.1, atkDur)));
          mode = 1; modeT = p;
          walkW = actionWalkWeight(p, 0.18, 0.72);
        }
        this.put(
          c, x + this.slotKnockX[i], z + this.slotKnockZ[i], this.slotYaw[i], h,
          phase, mode, modeT, hit, 1, phase, 0, 0, walkW, emerge,
        );
      }
      const dying = sim.dying;
      if (dying && dying.count > 0) {
        const nd = Math.min(dying.count, 1024);
        for (let j = 0; j < nd; j++) {
          const dx0 = dying.x[j], dz0 = dying.z[j];
          const seed = ((dx0 * 0.137 + dz0 * 0.193 + 0.31) % 1 + 1) % 1;
          const vFar = this.variantFar.get(dying.type[j]);
          const c = (vFar && vFar.length > 0
            ? vFar[Math.min(vFar.length - 1, Math.floor(seed * 997) % vFar.length)]
            : this.classes.get(dying.type[j]));
          if (!c) continue;
          const p = Math.min(1, Math.max(0, dying.age[j] / 0.45));
          const phase = seed;
          const mode = seed > 0.5 ? 4 : 3;
          const walkW = 1 - smoothstep01(p / 0.2);
          this.put(c, dx0, dz0, facingRot(dying.facing[j]), c.meta.heightM, phase, mode, p, 0, 1 - 0.18 * p,
            phase, 0, 0, walkW, 0);
        }
      }
    }

    // K149/LRZ: aktive Klassen von vorn (naechste Instanz zur Kamera) nach
    // hinten sortieren; negative renderOrder (-N..-1) haelt alle Gegner nach
    // dem Himmel (-1000) und vor dem Boden (0).
    const active = allVat.filter((c) => c.count > 0).sort((a, b) => a.minDist2 - b.minDist2);
    for (let i = 0; i < active.length; i++) active[i].mesh.renderOrder = i - active.length;
    for (const c of allVat) {
      c.mesh.visible = c.count > 0;
      c.mesh.count = c.count;
      if (c.count > 0) {
        c.mesh.instanceMatrix.needsUpdate = true;
        c.anim.needsUpdate = true;
        c.anim2.needsUpdate = true;
        c.emerge.needsUpdate = true;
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
      1024,
    );
    this.shadows.count = 0;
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
          if (tex.a < 0.45) discard;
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
          gl_FragColor = vec4(col, 1.0);
        }
      `,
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
  if (!astcUploadSupported()) return;
  const cache = new Map<string, THREE.Texture | null>();
  const figSkip = new Set(String(new URLSearchParams(location.search).get("figskip") ?? "").split(","));
  const getTex = async (role: string, colorSpace: THREE.ColorSpace): Promise<THREE.Texture | null> => {
    if (figSkip.has(role)) return null;
    if (cache.has(role)) return cache.get(role) ?? null;
    const t = await loadAstcKtx2(`${BASE}/${id}/${role}.ktx2`, { colorSpace, anisotropy: 4 });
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
        // K149: Held/Boss auf dem Tablet ohne Normalen-Map (Fragmentzeit;
        // K109-Farben/Fuelllicht und K121-Matte bleiben unveraendert).
        const curN = m.normalMap;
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
      if (!cur) continue;
      const tex = await getTex(role, cs);
      if (!tex) continue;
      oldTextures.add(cur);
      (m as unknown as Record<string, unknown>)[slot] = tex;
      if (slot === "map") mapReplaced = true;
      if (slot === "roughnessMap" && m.metalnessMap === cur) m.metalnessMap = tex;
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
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (m && "map" in m) {
      if (!m.userData.lfTabletSrgb) {
        if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
        if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      }
      if (m.normalMap) m.normalMap.colorSpace = THREE.NoColorSpace;
      // AO steckt bereits in der Farbkarte (gk-Bake) -> keine doppelte AO.
      m.aoMap = null;
      // Held: Laternenglas nicht ausbrennen (Form/Kafig bleibt lesbar).
      m.emissiveIntensity = heroLayer1 ? 0.25 : 1.2;
      m.roughness = 0.82;
      if (heroLayer1 && id === "mira") {
        // Neue realistische Mira (beige Mantel, helle Karte): im Nachtlicht
        // auf gedeckte Werte bringen; Laternenglas bernsteinfarben ueber
        // Emissive statt weissem Lichtfleck, Eisenrahmen bleibt lesbar.
        if (m.name === "mira_render") {
          m.color.multiplyScalar(0.45);
        } else if (m.name === "lantern_glass") {
          m.color.setRGB(0.45, 0.32, 0.14);
          m.emissiveIntensity = 0.7;
          m.roughness = 0.35;
        } else if (m.name === "lantern_iron") {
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
  const mkSpring = (): SpringState => ({ x: 0, v: 0 });
  return {
    id, root, mixer, actions, current: "idle", attackT: 0, hitT: 0, deathT: 0, heightM, mats, uLantern,
    bones: { lantern, body, pelvis, spine, chest, neck, head, cloakA, cloakB },
    upperCast, upperTurn, boneMap, dead: false,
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
  private lastX = 0;
  private lastZ = 0;
  private hasLastPos = false;
  private glowLight: THREE.PointLight;
  private fillLight: THREE.PointLight;
  private glowSprite: THREE.Sprite;
  /** Weltposition der Handlaterne (bzw. Front der Brust) fuer die Szene-Laterne. */
  readonly lanternWorld = new THREE.Vector3();
  enabled = true;
  debugHidden = false;
  readonly ready: Promise<{ loaded: string[]; failed: string[] }>;
  private animMeta: Record<string, FigureAnimMeta> = {};

  constructor(scene: THREE.Scene, tablet = false) {
    this.tablet = tablet;
    this.group.name = "figures3d-hero";
    scene.add(this.group);
    // Warme Laterne am Helden: leuchtet Figur und nahen Boden an (Zielbild:
    // dunkle Kapuze, warme Laterne vor der Brust als Lichtquelle).
    this.glowLight = new THREE.PointLight(0xffd2a0, 0.3, 3.0, 2);
    this.glowLight.layers.enable(1);
    this.glowLight.visible = false;
    scene.add(this.glowLight);
    // Warme Fuell-Lampe vor der Brust: die Laterne sitzt am Handknochen seitlich,
    // ohne Fuelllicht bleibt die Vorderseite des Umhangs schwarz mit hellem Rand.
    this.fillLight = new THREE.PointLight(0xffc890, 0.6, 3.8, 2);
    this.fillLight.layers.enable(1);
    this.fillLight.visible = false;
    scene.add(this.fillLight);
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
    this.ready = (async () => {
      const loaded: string[] = [];
      const failed: string[] = [];
      const loader = new GLTFLoader();
      const specs: [string, number][] = [["mira", 1.70], ["kael", 1.88]];
      const metaJob = fetch(`${BASE}/anim-meta.json`)
        .then((r) => (r.ok ? r.json() : {}))
        .then((m) => { this.animMeta = (m as Record<string, FigureAnimMeta>) ?? {}; })
        .catch(() => { this.animMeta = {}; });
      await Promise.all([
        metaJob,
        ...specs.map(async ([id, h]) => {
          try {
            // Eigener fetch + parse statt FileLoader-Stream: verhindert
            // sporadisches net::ERR_ABORTED (Chromium/ReadableStream-Wrap)
            // im Netz-Log der Abnahme.
            // K65/K79: Mira auf dem Tablet als 12k-MittellOD mit allen 10 Clips
            // und den vollen 2048er KTX2-Karten (40k kostete ~4 ms/Bild, 6k war blockig).
            const modelFile = tablet && id === "mira" ? "model_mid.glb" : "model.glb";
            const buf = await fetch(`${BASE}/${id}/${modelFile}`).then((r) => {
              if (!r.ok) throw new Error(`model.glb ${r.status}`);
              return r.arrayBuffer();
            });
            const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>((res, rej) => {
              loader.parse(buf, "", res as never, rej);
            });
            if (this.tablet) await applyTabletFigureMaps(gltf, id);
            const fig = setupGltfFigure(gltf, id, h, true);
            fig.root.visible = false;
            this.figs.set(id, fig);
            this.group.add(fig.root);
            loaded.push(id);
          } catch (e) {
            failed.push(`${id}: ${(e as Error).message}`);
          }
        }),
      ]);
      if (!this.figs.has(this.activeId)) {
        const first = this.figs.keys().next().value;
        if (first) this.activeId = first;
      }
      for (const [id, f] of this.figs) f.root.visible = id === this.activeId;
      return { loaded, failed };
    })();
    void this.ready.catch(() => {});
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
    if (!this.figs.has(id)) return false;
    if (id !== this.activeId) {
      const prev = this.figs.get(this.activeId);
      if (prev) prev.root.visible = false;
      this.activeId = id;
      const next = this.figs.get(id);
      if (next) next.root.visible = this.enabled;
    }
    return true;
  }

  triggerHit(): void {
    const f = this.figs.get(this.activeId);
    if (!f || f.dead) return;
    f.hitT = 0.22;
  }

  triggerAttack(): void {
    const f = this.figs.get(this.activeId);
    if (!f || f.dead) return;
    f.attackT = 0.5;
    f.castT = f.castDur;
  }

  triggerDeath(): void {
    const f = this.figs.get(this.activeId);
    if (!f) return;
    f.deathT = 0.9;
    f.dead = true;
    f.castT = 0;
  }

  resetFx(): void {
    for (const f of this.figs.values()) {
      f.attackT = 0;
      f.hitT = 0;
      f.deathT = 0;
      f.dead = false;
      f.castT = 0;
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
    this.hasLastPos = false;
  }

  update(view: { playerX: number; playerZ: number; playerDirX: number; playerDirZ: number; time: number }, lantern: THREE.Vector3): void {
    const fig = this.figs.get(this.activeId);
    if (!fig) return;
    fig.uLantern.value.copy(lantern);
    const isMira = this.activeId === "mira";
    this.glowLight.visible = this.enabled && !this.debugHidden;
    this.glowLight.intensity = (isMira ? 0.3 : 0.45) + 0.03 * Math.sin(view.time * 9.0);
    this.fillLight.visible = this.enabled && !this.debugHidden && isMira;
    this.fillLight.intensity = 0.6 + 0.04 * Math.sin(view.time * 9.0 + 0.6);
    this.glowSprite.visible = this.enabled && !this.debugHidden && isMira;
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

    // Wurzel: kein kuenstlicher Bob mehr (Fusskontakt kommt aus dem Clip).
    const gy = heightNearest(view.playerX, view.playerZ);
    fig.root.position.set(view.playerX, gy, view.playerZ);
    fig.root.rotation.set(0, this.facing, 0);
    fig.root.rotation.z = 0;
    const lz = isMira ? 0.30 : 0.40, ly = isMira ? 0.92 : 0.50;
    const lwx = view.playerX + Math.sin(this.facing) * lz;
    const lwz = view.playerZ + Math.cos(this.facing) * lz;
    this.glowLight.position.set(lwx, gy + ly, lwz);
    this.glowSprite.position.set(lwx, gy + ly, lwz);
    this.fillLight.position.set(
      view.playerX + Math.sin(this.facing) * 0.62,
      gy + 1.15,
      view.playerZ + Math.cos(this.facing) * 0.62,
    );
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
      const locoW = fig.hitT > 0 ? actionWalkWeight(pHit, 0.45, 0.55) : 1;
      const inW = smooth01(0, 1, fig.moveBlend);
      const startW = fig.startActive && A.start ? 1 - smooth01(0.6, 1, fig.startPhase) : 0;
      const rest = locoW * inW * (1 - startW);
      heroSetW(A, "idle", locoW * (1 - inW));
      heroSetW(A, "start", locoW * inW * startW);
      heroSetW(A, "walk", rest * (1 - runW));
      heroSetW(A, "run", rest * runW);
      if (fig.hitT > 0) heroSetW(A, "hit", 1 - locoW);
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
    // Zaubern (Oberkoerper getrennt): cast-Clip nur auf Oberkoerper-Bahnen
    // ueber die Laufbewegung legen; Beine bleiben im Walk/Run/Idle-Clip.
    let castUpperW = 0;
    if (fig.upperCast && !fig.dead && fig.castT > 0) {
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
  alive: boolean;
  lastX: number;
  lastZ: number;
  lastFacing: number;
  deathT: number;
  mats: THREE.MeshStandardMaterial[];
  uLantern: { value: THREE.Vector3 };
}

export class FigureBoss3DLayer {
  readonly group = new THREE.Group();
  private bosses = new Map<string, Boss3D>();
  private forcePlace = new Map<string, { x: number; z: number; facing: number }>();
  private seen = new Set<string>();
  private intro = new Map<string, { spawnTick: number; side: 1 | -1 }>();
  private lastTime = -1;
  enabled = true;
  visibleCount = 0;
  readonly ready: Promise<{ loaded: string[]; failed: string[] }>;
  private readonly tablet: boolean;

  constructor(scene: THREE.Scene, tablet = false) {
    this.tablet = tablet;
    this.group.name = "figures3d-bosses";
    scene.add(this.group);
    this.ready = (async () => {
      const loaded: string[] = [];
      const failed: string[] = [];
      const loader = new GLTFLoader();
      const specs: [string, number][] = [
        ["moor_queen", 2.5],
        ["bone_lord", 3.0],
        ["pale_shepherd", 2.9],
        ["bell_golem", 2.7],
        ["coven", 2.8],
        ["hollow_king", 3.0],
      ];
      await Promise.all(
        specs.map(async ([id, h]) => {
          try {
            // fetch + parse statt FileLoader-Stream (verhindert sporadisches
            // net::ERR_ABORTED im Netz-Log der Abnahme, wie beim Helden).
            const buf = await fetch(`${BASE}/${id}/model.glb`).then((r) => {
              if (!r.ok) throw new Error(`model.glb ${r.status}`);
              return r.arrayBuffer();
            });
            const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>((res, rej) => {
              loader.parse(buf, "", res as never, rej);
            });
            if (this.tablet) await applyTabletFigureMaps(gltf, id);
            const fig = setupGltfFigure(gltf, id, h, false);
            const root = fig.root;
            root.visible = false;
            const shadowGeo = new THREE.PlaneGeometry(1, 1);
            shadowGeo.rotateX(-Math.PI / 2);
            const shadow = new THREE.Mesh(
              shadowGeo,
              new THREE.MeshBasicMaterial({ map: makeFigureShadowTexture(), transparent: true, depthWrite: false }),
            );
            shadow.renderOrder = 1;
            shadow.visible = false;
            scene.add(shadow);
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
            scene.add(ring);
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
              attackCooldown: 1.2 + (this.bosses.size % 4) * 0.7,
              alive: false,
              lastX: 0,
              lastZ: 0,
              lastFacing: 0,
              deathT: 0,
              mats: fig.mats,
              uLantern: fig.uLantern,
            });
            loaded.push(id);
          } catch (e) {
            failed.push(`${id}: ${(e as Error).message}`);
          }
        }),
      );
      return { loaded, failed };
    })();
    void this.ready.catch(() => {});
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

  syncMirror(mirror: BossMirrorView, lantern: THREE.Vector3, tick: number): void {
    const now = performance.now() / 1000;
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, now - this.lastTime);
    this.lastTime = now;
    let visible = 0;
    for (let i = 0; i < mirror.count; i++) {
      const id = mirror.bossIds[i];
      const b = this.bosses.get(id);
      if (!b) continue;
      b.uLantern.value.copy(lantern);
      const alive = mirror.alive[i];
      const fp = this.forcePlace.get(id);
      let x = fp ? fp.x : mirror.x[i];
      let z = fp ? fp.z : mirror.z[i];
      const hp = mirror.hpRatio[i];
      const facing = ((fp ? fp.facing : mirror.facing[i]) & 7) * (Math.PI / 4);
      let grow = 1;
      if (alive && !fp) {
        // Kameraabhaengige Spawn-Inszenierung (wie BossBillboardLayer): der
        // Boss erscheint am Anker im Bild, waechst auf und gleitet dann auf
        // die Sim-Position, sobald diese in den Sichtkorridor laeuft.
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
          grow = bossSpawnRise(tick - st.spawnTick);
          if (w >= 1 && grow >= 1) this.intro.delete(id);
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
        b.lastX = x;
        b.lastZ = z;
        b.lastFacing = facing;
        const gy = heightNearest(x, z);
        b.root.visible = true;
        b.root.position.set(x, gy, z);
        b.root.rotation.y = facing;
        b.root.scale.setScalar(grow);
        const s = b.heightM * 0.68 * grow;
        b.shadow.visible = true;
        b.shadow.position.set(x, gy + 0.04, z);
        b.shadow.scale.set(s, s, s);
        // Treffer bei HP-Abfall
        if (b.prevHp > 0 && hp < b.prevHp - 0.0005) {
          b.hitT = 0.22;
          b.actions.hit?.reset().play();
        }
        b.prevHp = hp;
        // Angriffszyklus mit Ankuendigung (Windup ~0.55 s vor dem Schlag)
        if (b.attackCooldown > 0) b.attackCooldown -= dt;
        if (b.hitT > 0) b.hitT = Math.max(0, b.hitT - dt);
        if (b.attackT > 0) {
          b.attackT -= dt;
          if (b.attackT <= 0) b.attackT = 0;
        }
        if (b.attackCooldown <= 0 && b.attackT <= 0 && b.hitT <= 0) {
          b.attackT = 1.1;
          b.attackCooldown = 3.6 + (i % 3) * 0.8;
          b.actions.attack?.reset().play();
        }
        // Ring-Telegraph: waechst in den ersten 0.55 s des Angriffs
        if (b.attackT > 0.55) {
          const p = Math.min(1, (1.1 - b.attackT) / 0.55);
          b.ring.visible = true;
          b.ring.position.set(x, gy + 0.06, z);
          const rs = b.heightM * (0.45 + 0.45 * p);
          b.ring.scale.set(rs, 1, rs);
          (b.ring.material as THREE.MeshBasicMaterial).opacity = 0.55 * p + 0.15;
        } else if (b.attackT > 0) {
          b.ring.visible = true;
          b.ring.position.set(x, gy + 0.06, z);
          const rs = b.heightM * 0.9;
          b.ring.scale.set(rs, 1, rs);
          (b.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, b.attackT / 0.55) * 0.5;
        } else {
          b.ring.visible = false;
        }
        // Clip-Zustand
        if (b.hitT > 0) {
          if (b.current !== "hit") {
            const prev = b.actions[b.current];
            const next = b.actions.hit;
            if (next) {
              next.reset().play();
              if (prev) prev.crossFadeTo(next, 0.05, false);
              b.current = "hit";
            }
          }
        } else if (b.attackT > 0) {
          if (b.current !== "attack") {
            const prev = b.actions[b.current];
            const next = b.actions.attack;
            if (next) {
              next.reset().play();
              if (prev) prev.crossFadeTo(next, 0.08, false);
              b.current = "attack";
            }
          }
        } else if (b.current !== "walk") {
          const prev = b.actions[b.current];
          const next = b.actions.walk;
          if (next) {
            next.reset().play();
            if (prev) prev.crossFadeTo(next, 0.15, false);
            b.current = "walk";
          }
        }
        b.mixer.update(dt);
      } else if (b.alive && !alive && this.enabled) {
        // Tod einmal ausspielen
        b.alive = false;
        b.deathT = 1.4;
        b.root.visible = true;
        b.root.position.set(b.lastX, heightNearest(b.lastX, b.lastZ), b.lastZ);
        b.root.rotation.y = b.lastFacing;
        b.shadow.visible = true;
        b.shadow.position.set(b.lastX, heightNearest(b.lastX, b.lastZ) + 0.04, b.lastZ);
        const s = b.heightM * 0.68;
        b.shadow.scale.set(s, s, s);
        b.ring.visible = false;
        const next = b.actions.death;
        if (next) {
          const prev = b.actions[b.current];
          next.reset().play();
          if (prev) prev.crossFadeTo(next, 0.08, false);
          b.current = "death";
        }
        b.mixer.update(0);
      } else if (b.deathT > 0 && this.enabled) {
        b.deathT = Math.max(0, b.deathT - dt);
        b.mixer.update(dt);
        if (b.deathT <= 0) {
          b.root.visible = false;
          b.shadow.visible = false;
          b.ring.visible = false;
        }
      } else {
        if (!b.alive) {
          b.root.visible = false;
          b.shadow.visible = false;
          b.ring.visible = false;
        }
      }
      if (!this.enabled) {
        b.root.visible = false;
        b.shadow.visible = false;
        b.ring.visible = false;
      }
    }
    this.visibleCount = visible;
  }
}
