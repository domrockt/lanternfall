/**
 * Sauberer 3D-Post-Pfad (v3, Vorgabe-Entscheidung 2026-12-23):
 * Szene -> HalfFloat-RT (MSAA 4x, linear) -> Bloom (helle Quellen) ->
 * Tilt-Shift-Unschaerfe (weicher Verlauf, Spielzone scharf) -> Composite
 * (Vignette, milde Farbkurve) -> OutputPass (ACES-Tone-Mapping + sRGB).
 *
 * Kein Paletten-LUT, kein Bayer-Dither, keine Nearest-Filter, keine
 * kuenstlich niedrige Aufloesung.
 */
import * as THREE from "three";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";

export const CLEAN_TONE_MAPPING = THREE.ACESFilmicToneMapping;
export const CLEAN_EXPOSURE = 0.96;
const BLOOM_SCALE = 0.5;
const DOF_HEIGHT_SCALE = 0.5;
const DOF_STRENGTH = 0.62;
// v3 A3/D2: Spielzone (mittlere 70 % der Bildhoehe) bleibt voll scharf;
// Tilt-Shift nur in den oberen/unteren 15 % (0.35..0.5 ab Bildmitte).
const DOF_SHARP_UV = 0.35;
const DOF_FULL_UV = 0.5;
const VIGNETTE_STRENGTH = 0.52;
const GRAIN_AMPLITUDE = 0.004;

/** Kompatibilitaets-Hook fuer bestehende Probes (nur Messwerte). */
export const postTimeHook: Record<string, unknown> = {
  tSec: 0,
  lutOn: 0,
  rewardOn: 0,
  chestExpoOn: 0,
};

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BRIGHT_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tSrc, vUv);
  float l = max(max(c.r, c.g), c.b);
  float k = max(l - uThreshold, 0.0) / max(l, 1e-4);
  gl_FragColor = vec4(c.rgb * k, 1.0);
}
`;

const BLUR_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec3 acc = texture2D(tSrc, vUv).rgb * 0.227027;
  acc += texture2D(tSrc, vUv + uDir * 1.384615).rgb * 0.316216;
  acc += texture2D(tSrc, vUv - uDir * 1.384615).rgb * 0.316216;
  acc += texture2D(tSrc, vUv + uDir * 3.230769).rgb * 0.070270;
  acc += texture2D(tSrc, vUv - uDir * 3.230769).rgb * 0.070270;
  gl_FragColor = vec4(acc, 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform sampler2D tDof;
uniform sampler2D tAO;
uniform sampler2D tFog;
uniform float uAoStrength;
uniform float uFogStrength;
uniform vec2 uTexel;
uniform float uBloom;
uniform float uDof;
uniform float uFocus;
uniform float uVignette;
uniform float uGrain;
uniform float uTime;
uniform float uExposure;
varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec3 scene = texture2D(tScene, vUv).rgb;
  if (uAoStrength > 0.0) {
    float ao = texture2D(tAO, vUv).r;
    scene *= mix(1.0, ao, uAoStrength);
  }
  if (uFogStrength > 0.0) {
    vec4 fog = texture2D(tFog, vUv);
    scene = scene * mix(1.0, fog.a, uFogStrength) + fog.rgb * uFogStrength;
  }
  vec3 dof = texture2D(tDof, vUv).rgb;
  float band = smoothstep(${DOF_SHARP_UV.toFixed(2)}, ${DOF_FULL_UV.toFixed(2)}, abs(vUv.y - uFocus));
  vec3 color = mix(scene, dof, band * uDof);

  vec3 bloom = texture2D(tBloom, vUv).rgb * uBloom;
  color += bloom;

  // Milde Vignette (Ecken dunkler, Mitte unberuehrt)
  float vig = 1.0 - uVignette * smoothstep(0.34, 0.8, distance(vUv, vec2(0.5)));
  color *= vig;

  // Hoehennebel / Luftperspektive: oben blaugrauer Dunst (D1)
  float haze = smoothstep(0.42, 1.02, vUv.y);
  vec3 hazeCol = vec3(0.09, 0.15, 0.21);
  color = mix(color, color * 0.80 + hazeCol, haze * 0.28);
  // v3 D1: kuehler Randdunst (Tiefenstaffelung, Ecken wie im Zielbild)
  float edgeFog = smoothstep(0.42, 0.98, length((vUv - vec2(0.5, 0.46)) * vec2(1.05, 1.0)));
  color = mix(color, color * 0.86 + vec3(0.07, 0.10, 0.14), edgeFog * 0.16);

  // Sehr milde Koernung gegen Banding in dunklen Verlaeufen
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float g = (hash12(vUv * vec2(1280.0, 720.0) + fract(uTime * 0.731) * 61.7) - 0.5) * uGrain;
  color += g * (1.0 - clamp(luma, 0.0, 1.0));

  color = max(color, vec3(0.0));
  // Split-Toning: kuehle Schatten, warme Lichter (Nachtblau/Orange)
  float sl = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float shK = (1.0 - smoothstep(0.02, 0.22, sl)) * 0.45;
  float hiK = smoothstep(0.22, 0.75, sl) * 0.28;
  color *= mix(vec3(1.0), vec3(0.84, 0.98, 1.20), shK);
  color *= mix(vec3(1.0), vec3(1.12, 1.0, 0.86), hiK);
  float satL = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(satL), color, 1.20); // FREMD v3-KAMERA: Saettigung 1.08->1.20 (K102 abnahme sat>=0.30)
  // K102-Rest: dunkelste Schatten neutral-kuehl anheben (p10 Boden >= 18), helle Lichter unberuehrt.
  float darkK = 1.0 - smoothstep(0.008, 0.18, satL);
  color += vec3(0.008, 0.0085, 0.0095) * darkK;
  color *= uExposure;
  gl_FragColor = vec4(color, 1.0);
}
`;

const TABLET_BRIGHT_H_FRAG = /* glsl */ `
precision mediump float;
uniform sampler2D tSrc;
uniform float uThreshold;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  for (int i = -2; i <= 2; i++) {
    float fi = float(i);
    float w = i == 0 ? 0.227027 : (abs(i) == 1 ? 0.316216 : 0.070270);
    vec3 c = texture2D(tSrc, vUv + vec2(fi * 1.384615 * uTexel.x, 0.0)).rgb;
    float l = max(max(c.r, c.g), c.b);
    float k = max(l - uThreshold, 0.0) / max(l, 1e-4);
    acc += c * k * w;
    wsum += w;
  }
  gl_FragColor = vec4(acc / wsum, 1.0);
}
`;

const TABLET_BLUR_V_FRAG = /* glsl */ `
precision mediump float;
uniform sampler2D tSrc;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec3 acc = texture2D(tSrc, vUv).rgb * 0.227027;
  acc += texture2D(tSrc, vUv + uDir * 1.384615).rgb * 0.316216;
  acc += texture2D(tSrc, vUv - uDir * 1.384615).rgb * 0.316216;
  acc += texture2D(tSrc, vUv + uDir * 3.230769).rgb * 0.070270;
  acc += texture2D(tSrc, vUv - uDir * 3.230769).rgb * 0.070270;
  gl_FragColor = vec4(acc, 1.0);
}
`;

const TABLET_COMPOSITE_FRAG = /* glsl */ `
precision mediump float;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uVignette;
uniform float uGrain;
uniform highp float uTime;
uniform float uToneExposure;
uniform highp vec4 uViewportInfo; // xy=1/Szenengroesse, zw=Szenengroesse
uniform float uUpscale; // 1 = SGSR1 (BSD-3-Clause Qualcomm), 0 = bilinear
uniform float uEdgeThreshold;
uniform float uEdgeSharpness;
uniform float uDeltaClamp;
varying vec2 vUv;

// SGSR1 (Snapdragon Game Super Resolution v1, mobile shader)
// Copyright (c) 2025 Qualcomm Innovation Center, Inc. SPDX-License-Identifier: BSD-3-Clause
float sgsrLanczos2(float x) {
  float wA = x - 4.0;
  float wB = x * wA - wA;
  wA *= wA;
  return wB * wA;
}
vec2 sgsrWeightY(float dx, float dy, float c, float st) {
  float x = ((dx * dx) + (dy * dy)) * 0.55 + clamp(abs(c) * st, 0.0, 1.0);
  float w = sgsrLanczos2(x);
  return vec2(w, w * c);
}
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec4 gatherL(vec2 coord) {
  vec2 t = uViewportInfo.xy * 0.5;
  return vec4(
    luma(textureLod(tScene, coord + vec2(-t.x, -t.y), 0.0).rgb),
    luma(textureLod(tScene, coord + vec2( t.x, -t.y), 0.0).rgb),
    luma(textureLod(tScene, coord + vec2(-t.x,  t.y), 0.0).rgb),
    luma(textureLod(tScene, coord + vec2( t.x,  t.y), 0.0).rgb)
  );
}
vec3 sgsrScene(vec2 uv) {
  vec3 base = textureLod(tScene, uv, 0.0).rgb;
  float baseL = luma(base);
  vec4 color = vec4(base, baseL);
  vec2 imgCoord = uv * uViewportInfo.zw + vec2(-0.5, 0.5);
  vec2 imgCoordPixel = floor(imgCoord);
  vec2 coord = imgCoordPixel * uViewportInfo.xy;
  vec2 pl = imgCoord - imgCoordPixel;
  vec4 left = gatherL(coord);
  float edgeVote = abs(left.z - left.y) + abs(baseL - left.y) + abs(baseL - left.z);
  if (edgeVote > uEdgeThreshold) {
    coord.x += uViewportInfo.x;
    vec4 right = gatherL(coord + vec2(uViewportInfo.x, 0.0));
    vec4 upDown;
    upDown.xy = gatherL(coord + vec2(0.0, -uViewportInfo.y)).wz;
    upDown.zw = gatherL(coord + vec2(0.0, uViewportInfo.y)).yx;
    float mean = (left.y + left.z + right.x + right.w) * 0.25;
    left -= vec4(mean);
    right -= vec4(mean);
    upDown -= vec4(mean);
    color.w = baseL - mean;
    float sum = abs(left.x) + abs(left.y) + abs(left.z) + abs(left.w)
      + abs(right.x) + abs(right.y) + abs(right.z) + abs(right.w)
      + abs(upDown.x) + abs(upDown.y) + abs(upDown.z) + abs(upDown.w);
    float st = 2.181818 / max(sum, 1e-5);
    vec2 aWY = sgsrWeightY(pl.x, pl.y + 1.0, upDown.x, st);
    aWY += sgsrWeightY(pl.x - 1.0, pl.y + 1.0, upDown.y, st);
    aWY += sgsrWeightY(pl.x - 1.0, pl.y - 2.0, upDown.z, st);
    aWY += sgsrWeightY(pl.x, pl.y - 2.0, upDown.w, st);
    aWY += sgsrWeightY(pl.x + 1.0, pl.y - 1.0, left.x, st);
    aWY += sgsrWeightY(pl.x, pl.y - 1.0, left.y, st);
    aWY += sgsrWeightY(pl.x, pl.y, left.z, st);
    aWY += sgsrWeightY(pl.x + 1.0, pl.y, left.w, st);
    aWY += sgsrWeightY(pl.x - 1.0, pl.y - 1.0, right.x, st);
    aWY += sgsrWeightY(pl.x - 2.0, pl.y - 1.0, right.y, st);
    aWY += sgsrWeightY(pl.x - 2.0, pl.y, right.z, st);
    aWY += sgsrWeightY(pl.x - 1.0, pl.y, right.w, st);
    float finalY = aWY.y / max(aWY.x, 1e-5);
    float maxY = max(max(left.y, left.z), max(right.x, right.w));
    float minY = min(min(left.y, left.z), min(right.x, right.w));
    finalY = clamp(uEdgeSharpness * finalY, minY, maxY);
    float deltaY = clamp(finalY - color.w, -uDeltaClamp, uDeltaClamp);
    color.rgb = max(color.rgb + deltaY, vec3(0.0));
  }
  return color.rgb;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 acesFilmic(vec3 color) {
  const mat3 acesIn = mat3(
    vec3(0.59719, 0.07600, 0.02840),
    vec3(0.35458, 0.90834, 0.13383),
    vec3(0.04823, 0.01566, 0.83777)
  );
  const mat3 acesOut = mat3(
    vec3(1.60475, -0.10208, -0.00327),
    vec3(-0.53108, 1.10813, -0.07276),
    vec3(-0.07367, -0.00605, 1.07602)
  );
  color *= uToneExposure / 0.6;
  color = acesIn * color;
  vec3 a = color * (color + 0.0245786) - 0.000090537;
  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
  color = a / b;
  color = acesOut * color;
  return clamp(color, 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec3 color = uUpscale > 0.5 ? sgsrScene(vUv) : texture2D(tScene, vUv).rgb;
  vec3 bloom = texture2D(tBloom, vUv).rgb * uBloom;
  color += bloom;
  float vig = 1.0 - uVignette * smoothstep(0.34, 0.8, distance(vUv, vec2(0.5)));
  color *= vig;
  float haze = smoothstep(0.42, 1.02, vUv.y);
  vec3 hazeCol = vec3(0.09, 0.15, 0.21);
  color = mix(color, color * 0.80 + hazeCol, haze * 0.28);
  float edgeFog = smoothstep(0.42, 0.98, length((vUv - vec2(0.5, 0.46)) * vec2(1.05, 1.0)));
  color = mix(color, color * 0.86 + vec3(0.07, 0.10, 0.14), edgeFog * 0.16);
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float g = (hash12(vUv * vec2(1280.0, 720.0) + fract(uTime * 0.731) * 61.7) - 0.5) * uGrain;
  color += g * (1.0 - clamp(luma, 0.0, 1.0));
  color = max(color, vec3(0.0));
  float sl = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float shK = (1.0 - smoothstep(0.02, 0.22, sl)) * 0.45;
  float hiK = smoothstep(0.22, 0.75, sl) * 0.28;
  color *= mix(vec3(1.0), vec3(0.84, 0.98, 1.20), shK);
  color *= mix(vec3(1.0), vec3(1.12, 1.0, 0.86), hiK);
  float satL = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(satL), color, 1.08);
  color = toSRGB(acesFilmic(color));
  gl_FragColor = vec4(color, 1.0);
}
`;

class FullscreenQuad {
  readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.Camera();

  constructor(material: THREE.Material) {
    this.mesh.material = material;
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Kleine Einhaengepunkte der eigenen Ultra-Stufe (src/render3d/quality/ultra*). */
export interface UltraPostHooks {
  afterScene(renderer: THREE.WebGLRenderer, camera: THREE.Camera, width: number, height: number): void;
  readonly aoTexture: THREE.Texture | null;
  readonly aoStrength: number;
  readonly fogTexture: THREE.Texture | null;
  readonly fogStrength: number;
  resize?(width: number, height: number): void;
  dispose?(): void;
}

export class PostPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly tablet: boolean;
  private sceneRT!: THREE.WebGLRenderTarget;
  private compositeRT: THREE.WebGLRenderTarget | null = null;
  private bloomA!: THREE.WebGLRenderTarget;
  private bloomB!: THREE.WebGLRenderTarget;
  private dofA: THREE.WebGLRenderTarget | null = null;
  private dofB: THREE.WebGLRenderTarget | null = null;
  private brightQuad!: FullscreenQuad;
  private blurQuad: FullscreenQuad | null = null;
  private compositeQuad!: FullscreenQuad;
  private tabletBrightQuad: FullscreenQuad | null = null;
  private tabletBlurQuad: FullscreenQuad | null = null;
  private tabletCompositeQuad: FullscreenQuad | null = null;
  private readonly outputPass: OutputPass | null = null;
  private readonly smaaPass: SMAAPass | null = null;
  private ldrRT: THREE.WebGLRenderTarget | null = null;
  private samples: number;
  private bloomEnabled = true;
  private smaaEnabled = true;
  private dofEnabled: boolean;
  private width: number;
  private height: number;
  private time = 0;
  private ultraHooks: UltraPostHooks | null = null;
  private readonly whiteTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  private readonly blackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number, samples = 4, tablet = false) {
    this.renderer = renderer;
    this.whiteTex.needsUpdate = true;
    this.blackTex.needsUpdate = true;
    this.tablet = tablet;
    this.width = width;
    this.height = height;
    this.samples = Math.max(1, Math.min(8, Math.floor(samples)));
    this.dofEnabled = true;
    renderer.toneMapping = CLEAN_TONE_MAPPING;
    renderer.toneMappingExposure = CLEAN_EXPOSURE;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.sceneRT = this.makeSceneRT(width, height);
    if (tablet) {
      // K47: Bloom-Zwischenbilder auf 1/4 (statt 1/2) — spart Fuellrate bei
      // gleicher weicher Glut (nur helle Quellen, niedrig aufgeloest).
      const bw = Math.max(1, Math.round(width * 0.25));
      const bh = Math.max(1, Math.round(height * 0.25));
      const tOpts: THREE.RenderTargetOptions = {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
      };
      this.bloomA = new THREE.WebGLRenderTarget(bw, bh, tOpts);
      this.bloomB = new THREE.WebGLRenderTarget(bw, bh, tOpts);
      this.brightQuad = new FullscreenQuad(new THREE.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: TABLET_BRIGHT_H_FRAG,
        uniforms: { tSrc: { value: null }, uThreshold: { value: 0.92 }, uTexel: { value: new THREE.Vector2(2 / width, 2 / height) } },
        depthTest: false,
        depthWrite: false,
      }));
      this.tabletBrightQuad = this.brightQuad;
      this.tabletBlurQuad = new FullscreenQuad(new THREE.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: TABLET_BLUR_V_FRAG,
        uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2(0, 1 / bh) } },
        depthTest: false,
        depthWrite: false,
      }));
      this.tabletCompositeQuad = new FullscreenQuad(new THREE.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: TABLET_COMPOSITE_FRAG,
        uniforms: {
          tScene: { value: null }, tBloom: { value: null },
          uBloom: { value: 0.42 }, uVignette: { value: VIGNETTE_STRENGTH },
          uGrain: { value: GRAIN_AMPLITUDE }, uTime: { value: 0 }, uToneExposure: { value: CLEAN_EXPOSURE },
          uViewportInfo: { value: new THREE.Vector4(1 / width, 1 / height, width, height) },
          uUpscale: { value: 1 }, uEdgeThreshold: { value: 8 / 255 }, uEdgeSharpness: { value: 2.0 }, uDeltaClamp: { value: 23 / 255 },
        },
        depthTest: false,
        depthWrite: false,
      }));
      this.compositeQuad = this.tabletCompositeQuad;
      if (typeof window !== "undefined") {
        (window as unknown as Record<string, unknown>).__lf3dPost = postTimeHook;
      }
      return;
    }

    this.compositeRT = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    });
    const bw = Math.max(1, Math.round(width * BLOOM_SCALE));
    const bh = Math.max(1, Math.round(height * BLOOM_SCALE));
    const bloomOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    };
    this.bloomA = new THREE.WebGLRenderTarget(bw, bh, bloomOpts);
    this.bloomB = new THREE.WebGLRenderTarget(bw, bh, bloomOpts);
    const dw = Math.max(1, Math.round(width));
    const dh = Math.max(1, Math.round(height * DOF_HEIGHT_SCALE));
    this.dofA = new THREE.WebGLRenderTarget(dw, dh, bloomOpts);
    this.dofB = new THREE.WebGLRenderTarget(dw, dh, bloomOpts);

    this.brightQuad = new FullscreenQuad(new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BRIGHT_FRAG,
      uniforms: { tSrc: { value: null }, uThreshold: { value: 0.92 } },
      depthTest: false,
      depthWrite: false,
    }));
    this.blurQuad = new FullscreenQuad(new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
    }));
    this.compositeQuad = new FullscreenQuad(new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        tDof: { value: null },
        tAO: { value: this.whiteTex },
        tFog: { value: this.blackTex },
        uAoStrength: { value: 0 },
        uFogStrength: { value: 0 },
        uTexel: { value: new THREE.Vector2(1 / width, 1 / height) },
        uBloom: { value: 0.55 },
        uDof: { value: DOF_STRENGTH },
        uFocus: { value: 0.5 },
        uVignette: { value: VIGNETTE_STRENGTH },
        uGrain: { value: GRAIN_AMPLITUDE },
        uTime: { value: 0 },
        uExposure: { value: 1.0 },
      },
      depthTest: false,
      depthWrite: false,
    }));
    // LDR-Ziel nach OutputPass (ACES + sRGB, 8 Bit): SMAA laeuft auf LDR —
    // auf HDR-Werten (>1) erzeugte die Kantenerkennung schwarze Punkte.
    this.ldrRT = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    });
    this.smaaPass = new SMAAPass();
    this.smaaPass.setSize(width, height);
    this.smaaPass.renderToScreen = false;
    this.outputPass = new OutputPass();
    this.outputPass.renderToScreen = true;
    if (typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>).__lf3dPost = postTimeHook;
    }
  }

  private makeSceneRT(width: number, height: number): THREE.WebGLRenderTarget {
    const rt = this.tablet
      ? new THREE.WebGLRenderTarget(width, height, {
          type: THREE.HalfFloatType,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: true,
          stencilBuffer: false,
          generateMipmaps: false,
          resolveDepthBuffer: false,
          storeMultisampledDepthBuffer: false,
        })
      : new THREE.WebGLRenderTarget(width, height, {
          type: THREE.HalfFloatType,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: true,
          generateMipmaps: false,
        });
    rt.samples = this.samples;
    return rt;
  }

  /** MSAA-Stufe wechseln (high 4, tablet 2). */
  setSamples(n: number): void {
    const v = Math.max(1, Math.min(8, Math.floor(n)));
    if (v === this.samples) return;
    this.samples = v;
    this.sceneRT.dispose();
    this.sceneRT = this.makeSceneRT(this.width, this.height);
  }

  setUltraHooks(hooks: UltraPostHooks | null): void {
    this.ultraHooks = hooks;
    if (!hooks) {
      const u = (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms;
      u.tAO.value = this.whiteTex;
      u.tFog.value = this.blackTex;
      u.uAoStrength.value = 0;
      u.uFogStrength.value = 0;
    }
  }

  setLutEnabled(_on: boolean): void { /* entfernt: kein Paletten-LUT mehr */ }
  get isLutEnabled(): boolean { return false; }
  setBloomPoolMaskEnabled(_on: boolean): void { /* entfernt */ }
  get isBloomPoolMaskEnabled(): boolean { return false; }
  setRewardBandEnabled(_on: boolean): void { /* entfernt */ }
  get isRewardBandEnabled(): boolean { return false; }
  setChestExpoEnabled(_on: boolean): void { /* entfernt */ }
  get isChestExpoEnabled(): boolean { return false; }
  setChestExpoTuning(_g: number, _b: number): void { /* entfernt */ }
  setBloomEnabled(on: boolean): void { this.bloomEnabled = on; }
  /** Tablet-Endpass: SGSR1 (default) oder einfache bilineare Vergroesserung. */
  setUpscaleMode(mode: "sgsr" | "linear"): void {
    const cm = this.tabletCompositeQuad?.mesh.material as THREE.ShaderMaterial | undefined;
    if (cm?.uniforms.uUpscale) cm.uniforms.uUpscale.value = mode === "linear" ? 0 : 1;
  }
  setSmaaEnabled(on: boolean): void { this.smaaEnabled = on; }
  setDofEnabled(on: boolean): void {
    this.dofEnabled = on;
    if (this.tablet) return;
    (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms.uDof.value = on ? DOF_STRENGTH : 0;
  }
  get isDofEnabled(): boolean { return this.dofEnabled; }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.sceneRT.dispose();
    this.sceneRT = this.makeSceneRT(width, height);
    const bw = Math.max(1, Math.round(width * (this.tablet ? 0.25 : BLOOM_SCALE)));
    const bh = Math.max(1, Math.round(height * (this.tablet ? 0.25 : BLOOM_SCALE)));
    this.bloomA.setSize(bw, bh);
    this.bloomB.setSize(bw, bh);
    if (this.tablet) {
      const bm = this.brightQuad.mesh.material as THREE.ShaderMaterial;
      (bm.uniforms.uTexel.value as THREE.Vector2).set(2 / width, 2 / height);
      const cm = this.tabletCompositeQuad!.mesh.material as THREE.ShaderMaterial;
      (cm.uniforms.uViewportInfo.value as THREE.Vector4).set(1 / width, 1 / height, width, height);
      const blm = this.tabletBlurQuad?.mesh.material as THREE.ShaderMaterial | undefined;
      if (blm) (blm.uniforms.uDir.value as THREE.Vector2).set(0, 1 / bh);
      return;
    }
    this.compositeRT?.setSize(width, height);
    this.dofA?.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height * DOF_HEIGHT_SCALE)));
    this.dofB?.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height * DOF_HEIGHT_SCALE)));
    this.ldrRT?.setSize(width, height);
    this.smaaPass?.setSize(width, height);
    (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms.uTexel.value.set(1 / width, 1 / height);
    this.ultraHooks?.resize?.(width, height);
  }

  private renderTablet(scene: THREE.Scene, camera: THREE.Camera): void {
    const r = this.renderer;
    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);
    const cm = this.tabletCompositeQuad!.mesh.material as THREE.ShaderMaterial;
    if (this.bloomEnabled) {
      const bm = this.brightQuad.mesh.material as THREE.ShaderMaterial;
      bm.uniforms.tSrc.value = this.sceneRT.texture;
      r.setRenderTarget(this.bloomA);
      this.brightQuad.render(r);
      const blm = this.tabletBlurQuad!.mesh.material as THREE.ShaderMaterial;
      blm.uniforms.tSrc.value = this.bloomA.texture;
      (blm.uniforms.uDir.value as THREE.Vector2).set(0, 1 / this.bloomA.height);
      r.setRenderTarget(this.bloomB);
      this.tabletBlurQuad!.render(r);
    }
    cm.uniforms.tScene.value = this.sceneRT.texture;
    cm.uniforms.tBloom.value = this.bloomEnabled ? this.bloomB.texture : this.sceneRT.texture;
    cm.uniforms.uBloom.value = this.bloomEnabled ? 0.42 : 0.0;
    cm.uniforms.uTime.value = this.time;
    r.setRenderTarget(null);
    this.tabletCompositeQuad!.render(r);
    r.setRenderTarget(null);
    postTimeHook.tSec = this.time;
  }

  render(scene: THREE.Scene, camera: THREE.Camera, tSec?: number): void {
    const r = this.renderer;
    if (tSec !== undefined && Number.isFinite(tSec)) this.time = tSec;
    if (this.tablet) {
      this.renderTablet(scene, camera);
      return;
    }

    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);

    if (this.ultraHooks) {
      this.ultraHooks.afterScene(r, camera, this.width, this.height);
      const cu = (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms;
      cu.tAO.value = this.ultraHooks.aoTexture ?? this.whiteTex;
      cu.uAoStrength.value = this.ultraHooks.aoTexture ? this.ultraHooks.aoStrength : 0;
      cu.tFog.value = this.ultraHooks.fogTexture ?? this.blackTex;
      cu.uFogStrength.value = this.ultraHooks.fogTexture ? this.ultraHooks.fogStrength : 0;
    }

    if (this.bloomEnabled && this.blurQuad) {
      const bm = this.brightQuad.mesh.material as THREE.ShaderMaterial;
      bm.uniforms.tSrc.value = this.sceneRT.texture;
      r.setRenderTarget(this.bloomA);
      this.brightQuad.render(r);
      const blm = this.blurQuad.mesh.material as THREE.ShaderMaterial;
      blm.uniforms.tSrc.value = this.bloomA.texture;
      (blm.uniforms.uDir.value as THREE.Vector2).set(1 / this.bloomA.width, 0);
      r.setRenderTarget(this.bloomB);
      this.blurQuad.render(r);
      blm.uniforms.tSrc.value = this.bloomB.texture;
      (blm.uniforms.uDir.value as THREE.Vector2).set(0, 1 / this.bloomA.height);
      r.setRenderTarget(this.bloomA);
      this.blurQuad.render(r);
    }

    if (this.dofEnabled && this.dofA && this.dofB && this.blurQuad) {
      const blm = this.blurQuad.mesh.material as THREE.ShaderMaterial;
      blm.uniforms.tSrc.value = this.sceneRT.texture;
      (blm.uniforms.uDir.value as THREE.Vector2).set(3.0 / this.width, 0);
      r.setRenderTarget(this.dofA);
      this.blurQuad.render(r);
      blm.uniforms.tSrc.value = this.dofA.texture;
      (blm.uniforms.uDir.value as THREE.Vector2).set(0, 3.5 / this.dofA.height);
      r.setRenderTarget(this.dofB);
      this.blurQuad.render(r);
    }

    const cm = this.compositeQuad.mesh.material as THREE.ShaderMaterial;
    cm.uniforms.tScene.value = this.sceneRT.texture;
    cm.uniforms.tBloom.value = this.bloomEnabled ? this.bloomA.texture : this.sceneRT.texture;
    cm.uniforms.uBloom.value = this.bloomEnabled ? 0.42 : 0.0;
    cm.uniforms.tDof.value = this.dofEnabled && this.dofB ? this.dofB.texture : this.sceneRT.texture;
    cm.uniforms.uTime.value = this.time;
    r.setRenderTarget(this.compositeRT);
    this.compositeQuad.render(r);

    // A3: SMAA in linearem Halb-Float (vor OutputPass/ACES), danach OutputPass
    // mit ACES + sRGB direkt auf den Schirm.
    if (this.smaaEnabled && this.outputPass && this.smaaPass && this.ldrRT && this.compositeRT) {
      this.outputPass.renderToScreen = false;
      this.outputPass.render(r, this.ldrRT, this.compositeRT, 0, false);
      this.smaaPass.renderToScreen = true;
      this.smaaPass.render(r, null as unknown as THREE.WebGLRenderTarget, this.ldrRT, 0, false);
    } else if (this.outputPass && this.compositeRT) {
      this.outputPass.renderToScreen = true;
      this.outputPass.render(r, null as unknown as THREE.WebGLRenderTarget, this.compositeRT, 0, false);
    }
    r.setRenderTarget(null);
    postTimeHook.tSec = this.time;
  }

  dispose(): void {
    this.ultraHooks?.dispose?.();
    this.whiteTex.dispose();
    this.blackTex.dispose();
    this.sceneRT.dispose();
    this.compositeRT?.dispose();
    this.bloomA.dispose();
    this.bloomB.dispose();
    this.dofA?.dispose();
    this.dofB?.dispose();
    this.brightQuad.dispose();
    this.blurQuad?.dispose();
    this.compositeQuad.dispose();
    this.tabletBlurQuad?.dispose();
    this.tabletCompositeQuad?.dispose();
    this.ldrRT?.dispose();
    this.smaaPass?.dispose();
    this.outputPass?.dispose();
  }
}
