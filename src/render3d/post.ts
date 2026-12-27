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
import {
  KNACKIG_CLAMP_HI, KNACKIG_CLAMP_LO, KNACKIG_GRAIN, KNACKIG_PC_SHARPEN,
} from "./knackig";
import {
  BODEN_NEBEL_GLSL,
  BODEN_NEBEL_MIX_GLSL,
  makeBodenNebelUniforms,
  syncBodenNebelUniforms,
  type BodenNebelUniforms,
} from "./nebel/bodenNebel";
import { k543FogAlt, k543SchattenAlt } from "./shaderAlt";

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
const GRAIN_AMPLITUDE = KNACKIG_GRAIN;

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

const NEBEL_FRAG = /* glsl */ `
uniform sampler2D tScene;
varying vec2 vUv;
${BODEN_NEBEL_GLSL}
void main() {
  vec3 color = texture2D(tScene, vUv).rgb;
  gl_FragColor = bodenNebelBerechnen(color, vUv);
}
`;

const DUST_DEPTH_FRAG = /* glsl */ `
uniform sampler2D tDepth;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(tDepth, vUv).x, 0.0, 0.0, 1.0);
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

// K543: Tiefe (tSceneDepth) und Schattentiefe (tShadow.g) duerfen nicht in
// mediump (16 Bit, ~10 Mantissenbits) gelesen/verrechnet werden: bei 20 m
// linearisiert ein 0,001-Schritt der Tiefe zu ~0,2 m und zerlegt die
// Schattenkante in waagerechte Balken. highp + NearestFilter (Ziel-RT) haelt
// die Zeilen stabil.
const schattenMixGlsl = (hoch: boolean): string => {
  const q = hoch ? "highp " : "";
  return /* glsl */ `
uniform ${q}sampler2D tShadow;
uniform ${q}sampler2D tSceneDepth;
uniform float uShadowOn;
uniform vec3 uShadowColor;
uniform ${q}vec2 uShadowNearFar;
vec3 lfSchatten(vec3 scene, vec2 uv) {
  if (uShadowOn < 0.5) return scene;
  ${q}vec4 m = texture2D(tShadow, uv);
  ${q}float d = texture2D(tSceneDepth, uv).x;
  ${q}float near = uShadowNearFar.x;
  ${q}float far = uShadowNearFar.y;
  ${q}float lin = (2.0 * near * far) / (far + near - (d * 2.0 - 1.0) * (far - near));
  if (m.r > 0.002 && lin + 0.06 >= m.g) {
    scene = mix(scene, uShadowColor, clamp(m.r, 0.0, 1.0));
  }
  return scene;
}
`;
};
const SCHATTEN_MIX_GLSL = schattenMixGlsl(true);

const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform sampler2D tDof;
uniform sampler2D tAO;
uniform sampler2D tFog;
uniform float uAoStrength;
uniform float uFogStrength;
uniform vec2 uTexel;
${SCHATTEN_MIX_GLSL}
uniform float uBloom;
uniform float uDof;
uniform float uFocus;
uniform float uVignette;
uniform float uGrain;
uniform float uTime;
uniform float uExposure;
varying vec2 vUv;
${BODEN_NEBEL_MIX_GLSL}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// PC-Endpass: gleiche Schaerfung wie Tablet, aber 0,30 statt 0,55 (K353).
vec3 pcSharp(vec2 uv) {
  vec3 e = texture2D(tScene, uv).rgb;
  vec2 q = uTexel * 0.75;
  vec3 n = texture2D(tScene, uv + vec2(q.x, q.y)).rgb;
  vec3 m = texture2D(tScene, uv - vec2(q.x, q.y)).rgb;
  vec3 o = texture2D(tScene, uv + vec2(q.x, -q.y)).rgb;
  vec3 u = texture2D(tScene, uv + vec2(-q.x, q.y)).rgb;
  vec3 lo = min(e, min(min(n, m), min(o, u)));
  vec3 hi = max(e, max(max(n, m), max(o, u)));
  vec3 mi = (n + m + o + u) * 0.25;
  return clamp(e + (e - mi) * ${KNACKIG_PC_SHARPEN.toFixed(2)}, lo * ${KNACKIG_CLAMP_LO.toFixed(2)}, hi * ${KNACKIG_CLAMP_HI.toFixed(2)});
}

void main() {
  vec3 scene = pcSharp(vUv);
  scene = lfSchatten(scene, vUv);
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

  // Sehr milde Koernung gegen Banding in dunklen Verlaeufen (nativ, halbiert)
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float g = (hash12(vUv / uTexel + fract(uTime * 0.731) * 61.7) - 0.5) * uGrain;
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
  // K349 R3: Nebel NACH dem Schatten-Lift einmischen, sonst frisst der
  // K102-Lift (0,008 linear) die dunklen Schwaden in dunklen Bildteilen auf.
  color = bodenNebelEinmischen(color, vUv);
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

const tabletCompositeFrag = (schattenAlt: boolean): string => /* glsl */ `
precision mediump float;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uVignette;
uniform float uGrain;
uniform highp float uTime;
uniform float uToneExposure;
uniform highp vec4 uViewportInfo; // xy=1/Szenengroesse, zw=Szenengroesse
uniform vec2 uOutputSize; // native Leinwandgroesse (Grain)
varying vec2 vUv;
${BODEN_NEBEL_MIX_GLSL}
${schattenMixGlsl(!schattenAlt)}

// K359: Tablet-Composite liest die Szene bilinear (1 Tap); Nachschaerfung
// am Reden-Geraet abgeschaltet (Flimmern 6,86 vs 6,69 + ~1,3 ms, s. Bericht).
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
  vec3 color = texture2D(tScene, vUv).rgb;
  color = lfSchatten(color, vUv);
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
  float g = (hash12(vUv * uOutputSize + fract(uTime * 0.731) * 61.7) - 0.5) * uGrain;
  color += g * (1.0 - clamp(luma, 0.0, 1.0));
  color = max(color, vec3(0.0));
  float sl = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float shK = (1.0 - smoothstep(0.02, 0.22, sl)) * 0.45;
  float hiK = smoothstep(0.22, 0.75, sl) * 0.28;
  color *= mix(vec3(1.0), vec3(0.84, 0.98, 1.20), shK);
  color *= mix(vec3(1.0), vec3(1.12, 1.0, 0.86), hiK);
  float satL = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(satL), color, 1.08);
  color = bodenNebelEinmischen(color, vUv);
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
  private outputWidth: number;
  private outputHeight: number;
  private time = 0;
  private ultraHooks: UltraPostHooks | null = null;
  private readonly nebelUniforms: BodenNebelUniforms;
  private nebelRT!: THREE.WebGLRenderTarget;
  private nebelQuad!: FullscreenQuad;
  private schattenRT!: THREE.WebGLRenderTarget;
  private dustDepthRT!: THREE.WebGLRenderTarget;
  private dustCopyQuad!: FullscreenQuad;
  private nebelScene: THREE.Scene | null = null;
  private nebelSceneAktiv = false;
  private readonly whiteTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  private readonly blackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number, samples = 4, tablet = false) {
    this.renderer = renderer;
    this.whiteTex.needsUpdate = true;
    this.blackTex.needsUpdate = true;
    this.tablet = tablet;
    this.width = width;
    this.height = height;
    this.outputWidth = width;
    this.outputHeight = height;
    this.samples = Math.max(1, Math.min(8, Math.floor(samples)));
    this.dofEnabled = true;
    renderer.toneMapping = CLEAN_TONE_MAPPING;
    renderer.toneMappingExposure = CLEAN_EXPOSURE;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.sceneRT = this.makeSceneRT(width, height);
    this.nebelUniforms = makeBodenNebelUniforms();
    this.nebelRT = this.makeNebelRT(width, height);
    this.nebelQuad = new FullscreenQuad(new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: NEBEL_FRAG,
      uniforms: { ...this.nebelUniforms, tScene: { value: null } },
      // K543: Nebel rechnet Weltposition/Rauschkoordinaten aus der Tiefe;
      // mediump (K488) verlor ueber 64 Nachkommastellen -> Zeilenstreifen.
      precision: tablet && k543FogAlt() ? "mediump" : "highp",
      depthTest: false,
      depthWrite: false,
    }));
    this.schattenRT = this.makeSchattenRT(width, height);
    this.dustDepthRT = this.makeDustDepthRT(width, height);
    this.dustCopyQuad = new FullscreenQuad(new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: DUST_DEPTH_FRAG,
      uniforms: { tDepth: { value: null } },
      depthTest: false,
      depthWrite: false,
    }));
    this.bindNebelDepth();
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
        fragmentShader: tabletCompositeFrag(k543SchattenAlt()),
        uniforms: {
          tScene: { value: null }, tBloom: { value: null },
          uBloom: { value: 0.42 }, uVignette: { value: VIGNETTE_STRENGTH },
          uGrain: { value: GRAIN_AMPLITUDE }, uTime: { value: 0 }, uToneExposure: { value: CLEAN_EXPOSURE },
          uViewportInfo: { value: new THREE.Vector4(1 / width, 1 / height, width, height) },
          uOutputSize: { value: new THREE.Vector2(width, height) },
          tShadow: { value: null }, tSceneDepth: { value: null },
          uShadowOn: { value: 0 }, uShadowColor: { value: new THREE.Color(0.045, 0.028, 0.018) },
          uShadowNearFar: { value: new THREE.Vector2(0.5, 300) },
          ...this.nebelUniforms,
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
        tShadow: { value: null }, tSceneDepth: { value: null },
        uShadowOn: { value: 0 }, uShadowColor: { value: new THREE.Color(0.045, 0.028, 0.018) },
        uShadowNearFar: { value: new THREE.Vector2(0.5, 300) },
        ...this.nebelUniforms,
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
    // K349 R2: Tiefe fuer den Nebel-Durchgang aus dem aufgeloesten Bild lesen.
    const depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;
    const rt = this.tablet
      ? new THREE.WebGLRenderTarget(width, height, {
          type: THREE.HalfFloatType,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: true,
          stencilBuffer: false,
          generateMipmaps: false,
          depthTexture,
          resolveDepthBuffer: true,
          storeMultisampledDepthBuffer: false,
        })
      : new THREE.WebGLRenderTarget(width, height, {
          type: THREE.HalfFloatType,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: true,
          generateMipmaps: false,
          depthTexture,
        });
    rt.samples = this.samples;
    return rt;
  }

  /** K496: Schattenmaske (halbe Aufloesung, Tiefe = naechster Schattenpunkt). */
  private makeSchattenRT(width: number, height: number): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(
      Math.max(1, Math.round(width * 0.5)),
      Math.max(1, Math.round(height * 0.5)),
      {
        type: THREE.HalfFloatType,
        // K543: G traegt die lineare Kameratiefe; LINEAR filterte Tiefe und
        // Abdunklung zusammen und verschmierte die Kante. NEAREST erhaelt
        // jeden Maskenpixel exakt (nur ?k543=schatten/alt stellt LINEAR zurueck).
        minFilter: k543SchattenAlt() ? THREE.LinearFilter : THREE.NearestFilter,
        magFilter: k543SchattenAlt() ? THREE.LinearFilter : THREE.NearestFilter,
        depthBuffer: true,
        stencilBuffer: false,
        generateMipmaps: false,
      },
    );
  }

  /** K486: Tiefenkopie (1/4) fuer die weiche Trefferstaub-Blende. */
  private makeDustDepthRT(width: number, height: number): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(
      Math.max(1, Math.round(width * 0.25)),
      Math.max(1, Math.round(height * 0.25)),
      {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
      },
    );
  }

  /** K496: projizierte Schatten in die Maske zeichnen (einmal je Bild). */
  private renderSchatten(scene: THREE.Scene, camera: THREE.Camera): void {
    const ud = scene.userData as Record<string, unknown>;
    const ss = ud.schattenScene as THREE.Scene | undefined;
    const active = !!ss && ss.visible !== false && ud.schattenAktiv === true;
    const cam = camera as THREE.PerspectiveCamera;
    const near = cam.near ?? 0.5;
    const far = cam.far ?? 300;
    for (const q of [this.compositeQuad, this.tabletCompositeQuad]) {
      if (!q) continue;
      const u = (q.mesh.material as THREE.ShaderMaterial).uniforms;
      u.uShadowOn.value = active ? 1 : 0;
      u.tShadow.value = this.schattenRT.texture;
      u.tSceneDepth.value = this.sceneRT.depthTexture;
      (u.uShadowNearFar.value as THREE.Vector2).set(near, far);
    }
    if (!active || !ss) return;
    const r = this.renderer;
    const prevAuto = r.autoClear;
    r.setRenderTarget(this.schattenRT);
    r.clear();
    r.render(ss, camera);
    r.setRenderTarget(null);
    r.autoClear = prevAuto;
  }

  /** K486: Trefferstaub nach der Szene mit Tiefenvergleich zeichnen. */
  private renderHitDust(scene: THREE.Scene, camera: THREE.Camera): void {
    const ud = scene.userData as Record<string, unknown>;
    const dustScene = ud.hitDustScene as THREE.Scene | undefined;
    if (!dustScene || dustScene.visible === false || ud.hitDustActive !== true) return;
    const depthTex = this.sceneRT.depthTexture;
    if (!depthTex) return;
    const r = this.renderer;
    const pts = ud.hitDustPoints as THREE.Points | undefined;
    const mat = pts?.material as THREE.ShaderMaterial | undefined;
    if (this.tablet) {
      // K566: am Tablet keine zusaetzliche Tiefenkopie je Bild (neuer K486-
      // Posten); Staub bleibt sichtbar, nur ohne weiche Tiefenblende.
      if (mat?.uniforms) mat.uniforms.uSoftOn.value = 0;
    } else {
      const cm = this.dustCopyQuad.mesh.material as THREE.ShaderMaterial;
      cm.uniforms.tDepth.value = depthTex;
      r.setRenderTarget(this.dustDepthRT);
      this.dustCopyQuad.render(r);
      if (mat?.uniforms) {
        const cam = camera as THREE.PerspectiveCamera;
        mat.uniforms.uSoftOn.value = 1;
        mat.uniforms.tSoftDepth.value = this.dustDepthRT.texture;
        (mat.uniforms.uSoftRes.value as THREE.Vector2).set(this.width, this.height);
        (mat.uniforms.uSoftNearFar.value as THREE.Vector2).set(cam.near ?? 0.1, cam.far ?? 100);
        mat.uniforms.uSoftRange.value = 0.35;
      }
    }
    const prevAuto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.sceneRT);
    r.render(dustScene, camera);
    r.autoClear = prevAuto;
  }

  /** K349 R2: kleiner Nebel-Durchgang in halber Szenengroesse. */
  private makeNebelRT(width: number, height: number): THREE.WebGLRenderTarget {
    // PC: halbe Szenengroesse (640x360). K488: Tablet 1/4 (320x200 bei 1280x800),
    // der Nebel ist grossflaechig und wird tiefenrichtig hochgezogen.
    const sc = this.tablet ? 0.25 : 0.5;
    return new THREE.WebGLRenderTarget(Math.max(1, Math.round(width * sc)), Math.max(1, Math.round(height * sc)), {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
  }

  private bindNebelDepth(): void {
    this.nebelUniforms.tDepth.value = this.sceneRT.depthTexture;
    this.nebelUniforms.tNebelFarbe.value = this.nebelRT.texture;
    (this.nebelUniforms.uNebelFarbeTexel.value as THREE.Vector2).set(1 / this.nebelRT.width, 1 / this.nebelRT.height);
  }

  private nebelAktiv(scene: THREE.Scene): boolean {
    if (this.nebelScene !== scene) {
      this.nebelScene = scene;
      this.nebelSceneAktiv = !!scene.getObjectByName("ort-terrain");
    } else if (!this.nebelSceneAktiv) {
      this.nebelSceneAktiv = !!scene.getObjectByName("ort-terrain");
    }
    return this.nebelSceneAktiv;
  }

  private renderNebel(camera: THREE.Camera, scene: THREE.Scene): void {
    const r = this.renderer;
    const fu = this.nebelQuad.mesh.material as THREE.ShaderMaterial;
    fu.uniforms.tScene.value = this.sceneRT.texture;
    this.nebelUniforms.tDepth.value = this.sceneRT.depthTexture;
    syncBodenNebelUniforms(this.nebelUniforms, camera, this.time, this.nebelAktiv(scene));
    this.nebelUniforms.tNebelFarbe.value = this.nebelRT.texture;
    (this.nebelUniforms.uNebelFarbeTexel.value as THREE.Vector2).set(1 / this.nebelRT.width, 1 / this.nebelRT.height);
    r.setRenderTarget(this.nebelRT);
    this.nebelQuad.render(r);
  }

  /** MSAA-Stufe wechseln (high 4, tablet 2). */
  setSamples(n: number): void {
    const v = Math.max(1, Math.min(8, Math.floor(n)));
    if (v === this.samples) return;
    this.samples = v;
    this.sceneRT.dispose();
    this.sceneRT = this.makeSceneRT(this.width, this.height);
    this.bindNebelDepth();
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
  /** Tablet-Endpass: native Leinwandgroesse fuer Grain (Szene bleibt klein). */
  setOutputSize(width: number, height: number): void {
    this.outputWidth = Math.max(1, Math.round(width));
    this.outputHeight = Math.max(1, Math.round(height));
    const cm = this.tabletCompositeQuad?.mesh.material as THREE.ShaderMaterial | undefined;
    if (cm?.uniforms.uOutputSize) {
      (cm.uniforms.uOutputSize.value as THREE.Vector2).set(this.outputWidth, this.outputHeight);
    }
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
    const nsc = this.tablet ? 0.25 : 0.5;
    this.nebelRT.setSize(Math.max(1, Math.round(width * nsc)), Math.max(1, Math.round(height * nsc)));
    this.schattenRT.setSize(Math.max(1, Math.round(width * 0.5)), Math.max(1, Math.round(height * 0.5)));
    this.dustDepthRT.setSize(Math.max(1, Math.round(width * 0.25)), Math.max(1, Math.round(height * 0.25)));
    this.bindNebelDepth();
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
    // K522: renderer.autoClear ist an; ein zusaetzliches r.clear() war doppelt.
    r.render(scene, camera);
    this.renderSchatten(scene, camera);
    this.renderHitDust(scene, camera);
    this.renderNebel(camera, scene);
    const srcTex = this.sceneRT.texture;
    const cm = this.tabletCompositeQuad!.mesh.material as THREE.ShaderMaterial;
    if (this.bloomEnabled) {
      const bm = this.brightQuad.mesh.material as THREE.ShaderMaterial;
      bm.uniforms.tSrc.value = srcTex;
      r.setRenderTarget(this.bloomA);
      this.brightQuad.render(r);
      const blm = this.tabletBlurQuad!.mesh.material as THREE.ShaderMaterial;
      blm.uniforms.tSrc.value = this.bloomA.texture;
      (blm.uniforms.uDir.value as THREE.Vector2).set(0, 1 / this.bloomA.height);
      r.setRenderTarget(this.bloomB);
      this.tabletBlurQuad!.render(r);
    }
    cm.uniforms.tScene.value = srcTex;
    cm.uniforms.tBloom.value = this.bloomEnabled ? this.bloomB.texture : srcTex;
    cm.uniforms.uBloom.value = this.bloomEnabled ? 0.42 : 0.0;
    cm.uniforms.uTime.value = this.time;
    r.setRenderTarget(null);
    this.tabletCompositeQuad!.render(r);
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
    this.renderSchatten(scene, camera);
    this.renderHitDust(scene, camera);

    if (this.ultraHooks) {
      this.ultraHooks.afterScene(r, camera, this.width, this.height);
      const cu = (this.compositeQuad.mesh.material as THREE.ShaderMaterial).uniforms;
      cu.tAO.value = this.ultraHooks.aoTexture ?? this.whiteTex;
      cu.uAoStrength.value = this.ultraHooks.aoTexture ? this.ultraHooks.aoStrength : 0;
      cu.tFog.value = this.ultraHooks.fogTexture ?? this.blackTex;
      cu.uFogStrength.value = this.ultraHooks.fogTexture ? this.ultraHooks.fogStrength : 0;
    }

    this.renderNebel(camera, scene);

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
    this.nebelRT.dispose();
    this.nebelQuad.dispose();
    this.schattenRT.dispose();
    this.dustDepthRT.dispose();
    this.dustCopyQuad.dispose();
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
