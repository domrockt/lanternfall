/**
 * Wasser-Inszenierung für den HD-2D-Renderer (Lane m11-render3d-water-look).
 *
 * Sicht-Inszenierung des Wassers passend zum TerrainRing (src/render3d/terrain.ts):
 * statt einer flachen Farbfläche bekommt das Wasser die 21:50Z-Qualitätslatte —
 *  - Ufer-Band: aus der echten worldgen-Wasser-Maske (computeWaterMask →
 *    waterBlend/shoreDistance, nur GELESEN — Generator bleibt unangetastet),
 *    per Mask-Textur pro Fragment abgreifbar (keine Vertex-Quantisierung).
 *  - dunkle Tiefe: Farbverlauf mit Ufer-Distanz (shoreDistance < 0).
 *  - Schaum-Schale am Ufer: helles Band im Flachwasser + laufende Böen-Arcs.
 *  - Wellen: deterministische Textur-Puls-Bänder (sin-Wellenzüge + uTime,
 *    kein Zufall außer dem festen Zell-Hash — gleiche Zeit ⇒ gleiche Farbe).
 *
 * Farben NUR aus src/palette.ts (WATER_LOOK_COLORS). Schilf am Ufer folgt in K2,
 * Mond-Glanz/Nebel-Konsum in K3 (lights.ts wird nur gelesen/consumiert).
 *
 * Distanznebel/Mist im Shader wie worldfield.ts (§6.2) — die Palette-Werte
 * uFog/uMist kommen vom Aufrufer (LightsRig-Palette bzw. Defaults).
 */
import * as THREE from "three";
import { PAL } from "../palette";
import type { WaterMask } from "../worldgen/water";
import { WATER_LEVEL_M } from "../worldgen/terrain";

/** Wasserlinie-Offset (Fläche liegt minimal über dem Terrain). */
export const WATER_Y_OFFSET = 0.02;

/** Schaum-Band: Flachwasserzone (m Ufer-Distanz) mit Schaum-Schale. */
export const FOAM_BAND_M = 0.75;
/** Tiefe-Skala: shoreDistance/DEEP_SCALE_M = Tiefenfaktor [0..1]. */
export const DEEP_SCALE_M = 3;

/** Wasserfarben der Lane — ausschließlich Palette-Indizes (Test pinnt das). */
export const WATER_LOOK_COLORS = {
  water: 6, // fogBlue — Basis-Wasser (wie worldfield uWaterCol)
  deep: 2, // night — dunkle Tiefe
  foam: 9, // paleMist — Schaum/Glanz
} as const;

/** Deterministischer 2D-Zell-Hash → [0,1) (gleiche Konstruktion wie worldfield.hashR). */
export function reedHash(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * Schaum-Basis an einer Zelle (JS-Spiegel zum Shader): 1 an der Uferzelle,
 * linear ausklingend über FOAM_BAND_M Flachwasser; an Land 0.
 */
export function foamBaseAt(shoreDistance: number, waterCell: boolean): number {
  if (!waterCell) return 0;
  return clamp01(1 + shoreDistance / FOAM_BAND_M);
}

/** Tiefenfaktor [0..1] aus der Ufer-Distanz (JS-Spiegel zum Shader). */
export function depthAt(shoreDistance: number): number {
  return clamp01(-shoreDistance / DEEP_SCALE_M);
}

/**
 * Wellen-Band-Multiplikator (JS-Spiegel zum Shader, Textur-Puls): zwei überlagerte
 * sin-Wellenzüge, in 3 harte Toon-Stufen geknipst. Deterministisch: gleiche
 * Eingaben ⇒ bitgleiches Ergebnis (kein Zufall, uTime ist Eingabe).
 */
export function waveBand(wx: number, wz: number, t: number): number {
  const w1 = Math.sin(wx * 0.55 + wz * 0.8 + t * 1.3);
  const w2 = Math.sin(wx * 0.9 - wz * 0.7 + t * 0.9 + 1.7);
  const wave = w1 * 0.65 + w2 * 0.35;
  return wave > 0.45 ? 1.14 : wave > -0.3 ? 1.0 : 0.87;
}

/**
 * Backt die Wasser-Maske in eine RGBA-Byte-Textur (1 Zelle = 1 px):
 *  R = waterBlend (Ufer-Band, geglättet), G = Tiefenfaktor (nur Wasser),
 *  B = Schaum-Basis (nur Wasser). Linear gefiltert (wie die Höhen-Textur in
 *  worldfield.ts) — gegen Quantisierungs-Konturen im Ufer-Band.
 */
export function bakeWaterMaskTexture(mask: WaterMask): THREE.DataTexture {
  const n = mask.width * mask.height;
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const d = mask.shoreDistance[i];
    const water = mask.water[i] === 1;
    data[i * 4] = Math.round(clamp01(mask.waterBlend[i]) * 255);
    data[i * 4 + 1] = Math.round(depthAt(water ? d : 0) * 255);
    data[i * 4 + 2] = Math.round(foamBaseAt(d, water) * 255);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, mask.width, mask.height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Wasser-Geometrie: 1×1-m-Quads genau über den Wasserzellen der Maske
 * (CCW von oben, Normal +Y), y = WATER_LEVEL_M + WATER_Y_OFFSET — identische
 * Konstruktion wie die bisherige Fläche in terrain.ts (Bounding-Box-Test bleibt).
 */
export function buildWaterGeometry(mask: WaterMask, y: number): THREE.BufferGeometry {
  const cells: number[] = [];
  for (let cy = 0; cy < mask.height; cy++) {
    for (let cx = 0; cx < mask.width; cx++) {
      if (mask.water[cy * mask.width + cx]) cells.push(cx, cy);
    }
  }
  const nCells = cells.length / 2;
  const pos = new Float32Array(nCells * 6 * 3);
  let p = 0;
  const put = (x: number, z: number) => {
    pos[p++] = x; pos[p++] = y; pos[p++] = z;
  };
  for (let c = 0; c < cells.length; c += 2) {
    const wx = mask.originX + cells[c];
    const wz = mask.originY + cells[c + 1];
    put(wx, wz); put(wx, wz + 1); put(wx + 1, wz);
    put(wx + 1, wz); put(wx, wz + 1); put(wx + 1, wz + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  return geo;
}

// ---------- Shader ------------------------------------------------------------

const WATER_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Farben sind Paletten-Werte (sRGB) und werden 1:1 ausgegeben — die Fläche wird
// wie MeshBasicMaterial direkt gerendert (Probe ohne Post; Post-Pipeline grade
// den Frame selbst). Bewusst KEIN toLinear: sonst doppelt heller im Probe-Render.
const WATER_FRAG = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform sampler2D uMaskTex;
uniform vec2 uMaskOrigin;
uniform float uMaskSize;
uniform vec3 uCamPos;
uniform vec3 uFog;
uniform vec3 uMist;
uniform vec3 uWaterCol;
uniform vec3 uDeepCol;
uniform vec3 uFoamCol;
uniform float uTime;
float cellHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  vec2 uv = (vWorld.xz - uMaskOrigin) / uMaskSize;
  vec4 m = texture2D(uMaskTex, uv);
  float blend = m.r;
  float depth = m.g;     // dunkle Tiefe mit Ufer-Distanz
  float foamBase = m.b;  // Schaum-Schale: Flachwasser am Ufer

  // Wellen: deterministische Textur-Puls-Bänder (3 Toon-Stufen).
  float w1 = sin(vWorld.x * 0.55 + vWorld.z * 0.8 + uTime * 1.3);
  float w2 = sin(vWorld.x * 0.9 - vWorld.z * 0.7 + uTime * 0.9 + 1.7);
  float wave = w1 * 0.65 + w2 * 0.35;
  float band = wave > 0.45 ? 1.14 : (wave > -0.3 ? 1.0 : 0.87);
  vec3 col = uWaterCol * band * 0.78;

  // Dunkle Tiefe: mit Ufer-Distanz abdunkeln (flach bleibt hell).
  col = mix(col, uDeepCol, smoothstep(0.12, 0.75, depth) * 0.85);

  // Schaum-Schale am Ufer: Basis-Band + laufende Böen-Arcs mit Lücken.
  float arc = step(0.5, fract(depth * 10.0 - uTime * 0.22 + cellHash(floor(vWorld.xz)) * 0.15));
  float foam = foamBase * (0.55 + 0.45 * arc);
  foam += smoothstep(0.55, 0.9, blend) * (0.5 + 0.5 * arc); // hellster Saum am Ufer
  col = mix(col, uFoamCol, clamp(foam, 0.0, 1.0) * 0.85);

  // Distanznebel + Bodennebel-Schwaden wie worldfield.ts (§6.2).
  float dist = length(vWorld - uCamPos);
  float fog = clamp(dist / 120.0, 0.0, 1.0);
  float mistPatch = 0.5 + 0.5 * sin(vWorld.x * 0.21 + uTime * 0.23) * sin(vWorld.z * 0.17 - uTime * 0.19 + 2.0);
  float mist = clamp((0.5 - vWorld.y) / 0.7, 0.0, 1.0) * mistPatch * 0.22;
  col = mix(mix(col, uMist, mist), uFog, fog);
  gl_FragColor = vec4(col, 1.0);
}
`;

// ---------- WaterSurface ------------------------------------------------------

function palVec(i: number): THREE.Vector3 {
  return new THREE.Vector3(((PAL[i] >> 16) & 255) / 255, ((PAL[i] >> 8) & 255) / 255, (PAL[i] & 255) / 255);
}

/** Geteilte Uniform-Gruppe (Aufrufer kann LightsRig-Werte durchreichen — K3). */
export interface WaterUniforms {
  uTime: { value: number };
  uCamPos: { value: THREE.Vector3 };
  uFog: { value: THREE.Vector3 };
  uMist: { value: THREE.Vector3 };
}

/**
 * Wasser-Oberfläche für einen Masken-Ausschnitt (TerrainRing 3×3 = 96×96 m):
 * Geometrie über den Wasserzellen + Shader-Material (Wellen/Schaum/Tiefe).
 */
export class WaterSurface {
  readonly mesh: THREE.Mesh;
  readonly uniforms: WaterUniforms;
  private readonly maskTex: THREE.DataTexture;
  private readonly material: THREE.ShaderMaterial;

  constructor(mask: WaterMask, mood?: { fog?: THREE.Vector3; mist?: THREE.Vector3 }) {
    this.maskTex = bakeWaterMaskTexture(mask);
    this.uniforms = {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3(48, 30, 130) },
      uFog: { value: mood?.fog ?? palVec(6) }, // fogBlue (lights.ts-Nebel-Palette)
      uMist: { value: mood?.mist ?? palVec(8) }, // mist (lights.ts-Dunst)
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      uniforms: {
        ...this.uniforms,
        uMaskTex: { value: this.maskTex },
        uMaskOrigin: { value: new THREE.Vector2(mask.originX, mask.originY) },
        uMaskSize: { value: mask.width },
        uWaterCol: { value: palVec(WATER_LOOK_COLORS.water) },
        uDeepCol: { value: palVec(WATER_LOOK_COLORS.deep) },
        uFoamCol: { value: palVec(WATER_LOOK_COLORS.foam) },
      },
    });
    this.mesh = new THREE.Mesh(buildWaterGeometry(mask, WATER_LEVEL_M + WATER_Y_OFFSET), this.material);
    this.mesh.frustumCulled = false; // Masken-Ausschnitt deckt den ganzen Ring ab
  }

  /** Pro Frame: Zeit + Kamera (Nebel) — Licht folgt in K3. */
  update(time: number, camPos?: THREE.Vector3): void {
    this.uniforms.uTime.value = time;
    if (camPos) this.uniforms.uCamPos.value.copy(camPos);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.maskTex.dispose();
  }
}
