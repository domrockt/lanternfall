/**
 * K496 (EFFEKTE): projizierte Laternenschatten (planar projected shadows).
 *
 * Statt einer Punktlicht-Cubemap (6 Passes, K406 entfernt) werden die
 * naechsten Figuren (VAT, max. 14 im 7-m-Kreis) und Requisiten (Grabsteine,
 * Kreuze, Baeume) ein zweites Mal gezeichnet: jeder Vertex wird vom
 * Laternenpunkt durch den Koerper auf die Bodenhoehe projiziert (Hoehenkarte
 * aus heightNearest + 2 cm). Ein Stencil-Test im Szenen-Ziel stellt sicher,
 * dass jeder Bodenpunkt nur EINMAL dunkler wird (keine schwarzen Knoten).
 * Der Schatten blendet mit der Entfernung vom Fuss weich auf 0 und ist ein
 * dunkles Braun (kein reines Schwarz). Die Spielfigur wirft nur einen kurzen
 * Schatten, weil sie das Licht selbst traegt.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { heightNearest } from "../worldfield";
import type { OrtDef } from "../orte/types";

export const SCHATTENWURF = {
  radiusM: 7.0,
  maxFiguren: 14,
  maxProps: 32,
  maxLenM: 3.5,
  heroMaxLenM: 0.85,
  alphaFuss: 0.78,
  heroAlpha: 0.38,
  farbe: [0.045, 0.028, 0.018] as const,
  heightOffsetM: 0.02,
  heightMin: -2.0,
  heightMax: 4.5,
  heightStep: 0.5,
  x0: 26.0,
  x1: 102.0,
  z0: 32.0,
  z1: 96.0,
  /** Laternhoehe fuer die Rechnung (Soll 1,5-1,9 m, Ist 1,6 m). */
  lanternHeight: 1.6,
  /** K513: kurze harte Blitzschatten (Figuren im 6-m-Kreis, max. 2,2 m). */
  blitzRadiusM: 6.0,
  blitzMaxLenM: 2.2,
  blitzAlpha: 0.9,
  blitzMaxFiguren: 12,
} as const;

export interface SchattenwurfOptions {
  scene: THREE.Scene;
  tablet: boolean;
  sim: { playerX: number; playerZ: number };
  figureGroup: THREE.Object3D;
  propsGroup: THREE.Object3D | null;
  ortDef?: OrtDef | null;
  lights?: {
    lantern: THREE.PointLight;
    lanternShadow: THREE.SpotLight;
  };
}

interface HeightTex {
  tex: THREE.DataTexture;
  res: THREE.Vector2;
  minXZ: THREE.Vector2;
  sizeXZ: THREE.Vector2;
  step: number;
}

function makeHeightTexture(): HeightTex {
  const { x0, x1, z0, z1, heightStep, heightMin, heightMax } = SCHATTENWURF;
  const nx = Math.round((x1 - x0) / heightStep) + 1;
  const nz = Math.round((z1 - z0) / heightStep) + 1;
  const data = new Uint8Array(nx * nz * 4);
  const range = heightMax - heightMin;
  for (let iz = 0; iz < nz; iz++) {
    const wz = z0 + iz * heightStep;
    for (let ix = 0; ix < nx; ix++) {
      const wx = x0 + ix * heightStep;
      const h = heightNearest(wx, wz);
      const v = Math.max(0, Math.min(65535, Math.round(((h - heightMin) / range) * 65535)));
      const o = (iz * nx + ix) * 4;
      data[o] = (v >> 8) & 0xff;
      data[o + 1] = v & 0xff;
      data[o + 2] = 0;
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.needsUpdate = true;
  return {
    tex,
    res: new THREE.Vector2(nx, nz),
    minXZ: new THREE.Vector2(x0, z0),
    sizeXZ: new THREE.Vector2(x1 - x0, z1 - z0),
    step: heightStep,
  };
}

const HEIGHT_GLSL = /* glsl */ `
uniform highp sampler2D uHeightTex;
uniform vec2 uHeightRes;
uniform vec2 uHeightMinXZ;
uniform float uHeightStep;
uniform float uHeightMin;
uniform float uHeightRange;
float lfDecodeH(vec4 c) {
  float hi = floor(c.r * 255.0 + 0.5);
  float lo = floor(c.g * 255.0 + 0.5);
  return ((hi * 256.0 + lo) / 65535.0) * uHeightRange + uHeightMin;
}
float lfSampleHeight(vec2 xz) {
  vec2 f = (xz - uHeightMinXZ) / uHeightStep;
  f = clamp(f, vec2(0.0), uHeightRes - vec2(1.001));
  vec2 i = floor(f);
  vec2 t = f - i;
  vec2 inv = 1.0 / uHeightRes;
  vec4 c00 = texture2D(uHeightTex, (i + vec2(0.5)) * inv);
  vec4 c10 = texture2D(uHeightTex, (i + vec2(1.5, 0.5)) * inv);
  vec4 c01 = texture2D(uHeightTex, (i + vec2(0.5, 1.5)) * inv);
  vec4 c11 = texture2D(uHeightTex, (i + vec2(1.5)) * inv);
  float h0 = mix(lfDecodeH(c00), lfDecodeH(c10), t.x);
  float h1 = mix(lfDecodeH(c01), lfDecodeH(c11), t.x);
  return mix(h0, h1, t.y);
}
`;

const PROJECT_GLSL = /* glsl */ `
uniform vec3 uLanternPos;
uniform float uMaxLen;
uniform float uHeightOffset;
varying float vDist;
varying float vMaxLen;
varying float vFade;
varying vec3 vWorld;
varying float vDepth;
vec3 lfProject(vec3 P, vec3 base) {
  float lightY = max(base.y + 1.2, uLanternPos.y);
  float groundAtBase = base.y + uHeightOffset;
  float denom = max(0.22, lightY - P.y);
  float t = clamp((lightY - groundAtBase) / denom, 0.35, 2.8);
  vec3 Q = vec3(uLanternPos.x, lightY, uLanternPos.z) + t * (P - vec3(uLanternPos.x, lightY, uLanternPos.z));
  float ld = distance(base.xz, uLanternPos.xz);
  // K496: je weiter weg, desto laenger (1,2 bis 3,5 m) und blasser.
  float maxL = min(uMaxLen, clamp(0.8 + 0.45 * ld, 1.2, 3.5));
  vec2 d = Q.xz - base.xz;
  float len = length(d);
  if (len > maxL) {
    d *= maxL / max(len, 1e-4);
    len = maxL;
    Q.xz = base.xz + d;
  }
  Q.y = lfSampleHeight(Q.xz) + uHeightOffset;
  vDist = len;
  vMaxLen = maxL;
  vFade = 1.0 - 0.32 * clamp((ld - 1.0) / 6.0, 0.0, 1.0);
  vWorld = Q;
  vDepth = -(viewMatrix * vec4(Q, 1.0)).z;
  return Q;
}
`;

const FRAG_GLSL = /* glsl */ `
uniform float uAlpha;
uniform float uMaxLen;
varying float vDist;
varying float vMaxLen;
varying float vFade;
varying vec3 vWorld;
varying float vDepth;
void main() {
  float u = clamp(vDist / max(vMaxLen, 0.05), 0.0, 1.0);
  float endFade = 1.0 - smoothstep(0.72, 1.0, u);
  float a = uAlpha * vFade * endFade;
  if (a < 0.005) discard;
  // Maske: R = Abdunklung 0..1, G = lineare Kameratiefe fuer den
  // Tiefenvergleich im Composite (verdeckt durch Figuren/Mauern).
  gl_FragColor = vec4(a, vDepth, 0.0, 1.0);
}
`;

const PROP_VERT = /* glsl */ `
${HEIGHT_GLSL}
${PROJECT_GLSL}
attribute vec3 aBase;
void main() {
  vec4 wp = instanceMatrix * vec4(position, 1.0);
  vec3 P = (modelMatrix * wp).xyz;
  vec3 Q = lfProject(P, aBase);
  gl_Position = projectionMatrix * viewMatrix * vec4(Q, 1.0);
}
`;

function makeUnitSlab(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.translate(0, 0.5, 0);
  return g;
}

function makeUnitCross(): THREE.BufferGeometry {
  const v = new THREE.BoxGeometry(0.18, 1, 1);
  v.translate(0, 0.5, 0);
  const h = new THREE.BoxGeometry(1, 0.18, 1);
  h.translate(0, 0.72, 0);
  const g = mergeGeometries([v, h], false) ?? v;
  h.dispose();
  return g;
}

function makeUnitTree(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.10, 0.16, 1, 6, 1);
  trunk.translate(0, 0.5, 0);
  const b1 = new THREE.CylinderGeometry(0.035, 0.06, 0.58, 5, 1);
  b1.translate(0, 0.29, 0);
  b1.rotateZ(0.95);
  b1.translate(0.16, 0.62, 0.04);
  const b2 = new THREE.CylinderGeometry(0.03, 0.055, 0.52, 5, 1);
  b2.translate(0, 0.26, 0);
  b2.rotateZ(-1.05);
  b2.translate(-0.16, 0.74, -0.03);
  const b3 = new THREE.CylinderGeometry(0.028, 0.05, 0.46, 5, 1);
  b3.translate(0, 0.23, 0);
  b3.rotateX(0.85);
  b3.translate(0.02, 0.84, 0.14);
  const g = mergeGeometries([trunk, b1, b2, b3], false) ?? trunk;
  b1.dispose(); b2.dispose(); b3.dispose();
  return g;
}

interface OrtSchattenProp {
  kind: "gravestone" | "cross" | "tree";
  x: number;
  z: number;
  gy: number;
  rot: number;
  sx: number;
  sy: number;
  sz: number;
}

interface OrtKindSchatten {
  kind: OrtSchattenProp["kind"];
  items: OrtSchattenProp[];
  mesh: THREE.InstancedMesh;
  base: THREE.InstancedBufferAttribute;
}

interface VatMeta {
  quantized: boolean;
  vatMin: THREE.Vector3;
  vatMax: THREE.Vector3;
  vatW: number;
  vatStride: number;
  vatFrames: number;
  clips: {
    walk: [number, number];
    attack: [number, number];
    hit: [number, number];
    death: [number, number];
    death2: [number, number];
    idle?: [number, number];
  };
  emergeDepth: number;
  emergeScale: number;
}

function vatVertexShader(quantized: boolean): string {
  const readPos = quantized
    ? `ivec2 vatCoord(int f) {
  int idx = int(aVatIndex + 0.5);
  int w = int(uVatW + 0.5);
  int st = int(uVatStride + 0.5);
  int x = idx - (idx / w) * w;
  int row = idx / w;
  int y = f * 2 * st + row;
  return ivec2(x, y);
}
vec3 vatReadPosRaw(int f) {
  vec4 q = texelFetch(uVat, vatCoord(f), 0);
  return mix(uVatMin, uVatMax, q.rgb);
}
vec3 vatReadPos(float frame) {
  float h = clamp(frame * 0.5, 0.0, uVatFrames - 1.0);
  int i0 = int(floor(h));
  int i1 = min(i0 + 1, int(uVatFrames + 0.5) - 1);
  return mix(vatReadPosRaw(i0), vatReadPosRaw(i1), h - float(i0));
}`
    : `ivec2 vatCoord(int f) {
  int idx = int(aVatIndex + 0.5);
  int w = int(uVatW + 0.5);
  int st = int(uVatStride + 0.5);
  int x = idx - (idx / w) * w;
  int row = idx / w;
  int y = f * 2 * st + row;
  return ivec2(x, y);
}
vec3 vatReadPos(float frame) {
  return texelFetch(uVat, vatCoord(int(frame + 0.5)), 0).xyz;
}`;
  return /* glsl */ `
${HEIGHT_GLSL}
${PROJECT_GLSL}
attribute float aVatIndex;
attribute vec4 aAnim;
attribute vec4 aAnim2;
attribute float aEmerge;
attribute vec3 aBase;
uniform highp sampler2D uVat;
uniform vec3 uVatMin;
uniform vec3 uVatMax;
uniform float uVatW;
uniform float uVatStride;
uniform float uVatFrames;
uniform vec4 uClipStart;
uniform vec4 uClipLen;
uniform float uDeath2Start;
uniform float uDeath2Len;
uniform float uIdleStart;
uniform float uIdleLen;
uniform float uHasIdle;
uniform float uEmergeDepth;
uniform float uEmergeScale;
${readPos}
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
}
void main() {
  float vf0; float vf1; float vbl;
  float vModeT = aAnim.y < 0.5 ? aAnim.x : aAnim.z;
  vatClipFrames(aAnim.y, vModeT, vf0, vf1, vbl);
  vec3 vatPos = mix(vatReadPos(vf0), vatReadPos(vf1), vbl);
  if (aAnim2.w > 0.001) {
    float vs0; float vs1; float vsb;
    float vsModeT = aAnim2.y < 0.5 ? aAnim2.x : aAnim2.z;
    vatClipFrames(aAnim2.y, vsModeT, vs0, vs1, vsb);
    vec3 vatPos2 = mix(vatReadPos(vs0), vatReadPos(vs1), vsb);
    vatPos = mix(vatPos, vatPos2, aAnim2.w);
  }
  float em = clamp(aEmerge, 0.0, 1.0);
  vatPos.y -= em * uEmergeDepth;
  vatPos.xz *= mix(1.0, uEmergeScale, em);
  vec4 wp = modelMatrix * instanceMatrix * vec4(vatPos, 1.0);
  vec3 Q = lfProject(wp.xyz, aBase);
  gl_Position = projectionMatrix * viewMatrix * vec4(Q, 1.0);
}
`;
}

function makeShadowMaterial(
  vertexShader: string,
  height: HeightTex,
  opts: { maxLen: number; alpha: number; quantized?: boolean },
  extraUniforms: Record<string, THREE.IUniform> = {},
): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: FRAG_GLSL,
    transparent: false,
    depthTest: true,
    depthWrite: true,
    depthFunc: THREE.LessDepth,
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    uniforms: {
      uHeightTex: { value: height.tex },
      uHeightRes: { value: height.res },
      uHeightMinXZ: { value: height.minXZ },
      uHeightStep: { value: height.step },
      uHeightMin: { value: SCHATTENWURF.heightMin },
      uHeightRange: { value: SCHATTENWURF.heightMax - SCHATTENWURF.heightMin },
      uLanternPos: { value: new THREE.Vector3() },
      uMaxLen: { value: opts.maxLen },
      uHeightOffset: { value: SCHATTENWURF.heightOffsetM },
      uColor: { value: new THREE.Color().setRGB(SCHATTENWURF.farbe[0], SCHATTENWURF.farbe[1], SCHATTENWURF.farbe[2]) },
      uAlpha: { value: opts.alpha },
      ...extraUniforms,
    },
  });
  mat.name = opts.quantized ? "lf-schattenwurf-vat-q" : "lf-schattenwurf";
  mat.customProgramCacheKey = () => `lf-schattenwurf-${opts.quantized ? "q" : "n"}-${opts.maxLen.toFixed(2)}-${opts.alpha.toFixed(2)}`;
  return mat;
}

interface VatShadow {
  mesh: THREE.InstancedMesh;
  mat: THREE.ShaderMaterial;
  anim: THREE.InstancedBufferAttribute;
  anim2: THREE.InstancedBufferAttribute;
  emerge: THREE.InstancedBufferAttribute;
  dissolve: THREE.InstancedBufferAttribute;
  base: THREE.InstancedBufferAttribute;
}

interface PropShadow {
  mesh: THREE.InstancedMesh;
  base: THREE.InstancedBufferAttribute;
}

interface PropQuelle {
  mesh: THREE.InstancedMesh;
  count: number;
}

function isSchattenProp(name: string): boolean {
  const n = name.toLowerCase();
  if (n.includes("aufgebrochen") || n.includes("huegel") || n.includes("mulde")) return false;
  return /grab-|grabstein|eisenkreuz|kreuz-|baum-|eiche-|totholz/.test(n);
}

export class Schattenwurf {
  private readonly scene: THREE.Scene;
  private readonly shadowScene = new THREE.Scene();
  private readonly sim: { playerX: number; playerZ: number };
  private readonly figureGroup: THREE.Object3D;
  private readonly propsGroup: THREE.Object3D | null;
  private readonly ortProps: OrtSchattenProp[] = [];
  private readonly ortKindMeshes = new Map<OrtSchattenProp["kind"], OrtKindSchatten>();
  private readonly candOrt: Array<{ p: OrtSchattenProp; d2: number }> = [];
  private readonly height: HeightTex;
  private readonly group = new THREE.Group();
  private readonly vatShadows = new Map<THREE.InstancedMesh, VatShadow>();
  private readonly propShadows = new Map<THREE.InstancedMesh, PropShadow>();
  private propQuellen: PropQuelle[] = [];
  private propQuellenFrame = -1;
  private readonly blitzVatShadows = new Map<THREE.InstancedMesh, VatShadow>();
  private readonly blitzKernMesh: THREE.InstancedMesh;
  private readonly blitzKernMat: THREE.ShaderMaterial;
  private readonly blitzKernBase: THREE.InstancedBufferAttribute;
  private readonly blitzPos = new THREE.Vector3();
  private blitzK = 0;
  private readonly candBlitz: Array<{ mesh: THREE.InstancedMesh; idx: number; d2: number }> = [];
  private readonly proBlitz = new Map<THREE.InstancedMesh, number[]>();
  private readonly heroMesh: THREE.InstancedMesh;
  private readonly heroMat: THREE.ShaderMaterial;
  private readonly heroBase: THREE.InstancedBufferAttribute;
  private readonly kernMesh: THREE.InstancedMesh;
  private readonly kernMat: THREE.ShaderMaterial;
  private readonly kernBase: THREE.InstancedBufferAttribute;
  private readonly kernPos = new THREE.Vector3();
  private readonly kernQuat = new THREE.Quaternion();
  private readonly kernScl = new THREE.Vector3();
  private readonly kernMat4 = new THREE.Matrix4();
  private readonly candFiguren: Array<{ mesh: THREE.InstancedMesh; idx: number; d2: number }> = [];
  private readonly candProps: Array<{ mesh: THREE.InstancedMesh; idx: number; d2: number }> = [];
  private readonly proMesh = new Map<THREE.InstancedMesh, number[]>();
  private readonly lanternPos = new THREE.Vector3();
  private readonly scratchMat = new THREE.Matrix4();
  private frame = 0;
  /** Beleg: aktive Schatten (Figuren, Requisiten, Held) im letzten Bild. */
  debugCounts = { figuren: 0, props: 0, held: 0 };

  constructor(opts: SchattenwurfOptions) {
    this.scene = opts.scene;
    this.sim = opts.sim;
    this.figureGroup = opts.figureGroup;
    this.propsGroup = opts.propsGroup;
    this.height = makeHeightTexture();
    this.group.name = "schattenwurf";
    this.shadowScene.name = "schattenwurf-scene";
    this.shadowScene.add(this.group);
    (this.scene.userData as Record<string, unknown>).schattenScene = this.shadowScene;
    (this.scene.userData as Record<string, unknown>).schattenAktiv = true;
    this.buildOrtProps(opts.ortDef ?? null);

    // Laternenschatten: Spot-Karte von oben ist durch die projizierten
    // Schatten unnoetig (spart den 512er-Tiefenpass, besonders am Tablet).
    if (opts.lights) {
      opts.lights.lanternShadow.castShadow = false;
      // Lichtkreis-Tiefe: innen warmes Gelb (Punktlicht nah), aussen rot
      // (Spot von oben reicht weiter und ist roeter).
      opts.lights.lantern.color.setRGB(1.0, 0.72, 0.32);
      opts.lights.lanternShadow.color.setRGB(1.0, 0.26, 0.045);
    }

    // Held: kurzer Schatten (traegt das Licht selbst).
    const koerper = new THREE.CylinderGeometry(0.28, 0.34, 1.35, 8, 1);
    koerper.translate(0, 0.675, 0);
    const kopf = new THREE.SphereGeometry(0.22, 8, 6);
    kopf.translate(0, 1.47, 0);
    const heroGeo = mergeGeometries([koerper, kopf], false) ?? koerper;
    kopf.dispose();
    this.heroBase = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
    heroGeo.setAttribute("aBase", this.heroBase);
    this.heroMat = makeShadowMaterial(PROP_VERT, this.height, { maxLen: SCHATTENWURF.heroMaxLenM, alpha: SCHATTENWURF.heroAlpha });
    this.heroMesh = new THREE.InstancedMesh(heroGeo, this.heroMat, 1);
    this.heroMesh.name = "schattenwurf-held";
    this.heroMesh.frustumCulled = false;
    this.heroMesh.count = 1;
    this.heroMesh.renderOrder = 2;
    this.group.add(this.heroMesh);

    // K496: fester Koerperkern je Figur, damit der Schatten ein zusammen-
    // haengender dunkler Streifen ist (VAT-Silhouette zeichnet Glieder/Arme).
    const kRumpf = new THREE.CylinderGeometry(0.28, 0.30, 1.0, 8, 1);
    kRumpf.translate(0, 0.5, 0);
    const kKopf = new THREE.SphereGeometry(0.22, 8, 6);
    kKopf.translate(0, 1.0, 0);
    const kernGeo = mergeGeometries([kRumpf, kKopf], false) ?? kRumpf;
    kKopf.dispose();
    this.kernBase = new THREE.InstancedBufferAttribute(new Float32Array(SCHATTENWURF.maxFiguren * 3), 3);
    this.kernBase.setUsage(THREE.DynamicDrawUsage);
    kernGeo.setAttribute("aBase", this.kernBase);
    this.kernMat = makeShadowMaterial(PROP_VERT, this.height, { maxLen: SCHATTENWURF.maxLenM, alpha: SCHATTENWURF.alphaFuss });
    this.kernMesh = new THREE.InstancedMesh(kernGeo, this.kernMat, SCHATTENWURF.maxFiguren);
    this.kernMesh.name = "schattenwurf-figuren-kern";
    this.kernMesh.frustumCulled = false;
    this.kernMesh.count = 0;
    this.kernMesh.visible = false;
    this.kernMesh.renderOrder = 2;
    this.group.add(this.kernMesh);

    // K513: kurze harte Blitzschatten (gleiches Projektionsverfahren wie die
    // Laternenschatten, eigener Satz nur waehrend des Blitzlichts sichtbar).
    this.blitzKernBase = new THREE.InstancedBufferAttribute(new Float32Array(SCHATTENWURF.blitzMaxFiguren * 3), 3);
    this.blitzKernBase.setUsage(THREE.DynamicDrawUsage);
    const bRumpf = new THREE.CylinderGeometry(0.28, 0.30, 1.0, 8, 1);
    bRumpf.translate(0, 0.5, 0);
    const bKopf = new THREE.SphereGeometry(0.22, 8, 6);
    bKopf.translate(0, 1.0, 0);
    const bkGeo = mergeGeometries([bRumpf, bKopf], false) ?? bRumpf;
    bKopf.dispose();
    bkGeo.setAttribute("aBase", this.blitzKernBase);
    this.blitzKernMat = makeShadowMaterial(PROP_VERT, this.height, {
      maxLen: SCHATTENWURF.blitzMaxLenM,
      alpha: SCHATTENWURF.blitzAlpha,
    });
    this.blitzKernMesh = new THREE.InstancedMesh(bkGeo, this.blitzKernMat, SCHATTENWURF.blitzMaxFiguren);
    this.blitzKernMesh.name = "schattenwurf-blitz-kern";
    this.blitzKernMesh.frustumCulled = false;
    this.blitzKernMesh.count = 0;
    this.blitzKernMesh.visible = false;
    this.blitzKernMesh.renderOrder = 2;
    this.group.add(this.blitzKernMesh);
  }

  private buildOrtProps(ort: OrtDef | null): void {
    if (!ort || !Array.isArray(ort.props)) return;
    const cx = ort.centerWorld.x, cz = ort.centerWorld.z;
    for (const p of ort.props) {
      const kind = p.kind;
      if (kind !== "gravestone" && kind !== "cross" && kind !== "tree") continue;
      const h = p.heightM ?? 1;
      if (h < 0.35) continue;
      const x = cx - p.x, z = cz - p.z;
      const w = p.widthM ?? (kind === "tree" ? 2.4 : kind === "cross" ? 0.7 : 0.55);
      const d = p.depthM ?? (kind === "tree" ? 2.4 : kind === "cross" ? 0.12 : 0.18);
      const sx = kind === "tree" ? Math.max(1.6, w * 0.6) : Math.max(0.34, w);
      const sy = h;
      const sz = kind === "tree" ? Math.max(1.6, d * 0.6) : Math.max(0.16, d);
      this.ortProps.push({
        kind, x, z, gy: heightNearest(x, z), rot: (p.rot ?? 0) + Math.PI, sx, sy, sz,
      });
    }
    const geoFor: Record<OrtSchattenProp["kind"], () => THREE.BufferGeometry> = {
      gravestone: makeUnitSlab,
      cross: makeUnitCross,
      tree: makeUnitTree,
    };
    for (const kind of ["gravestone", "cross", "tree"] as const) {
      const items = this.ortProps.filter((p) => p.kind === kind);
      if (items.length === 0) continue;
      const geo = geoFor[kind]();
      const cap = Math.min(64, items.length);
      const base = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      base.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute("aBase", base);
      const mat = makeShadowMaterial(PROP_VERT, this.height, { maxLen: SCHATTENWURF.maxLenM, alpha: SCHATTENWURF.alphaFuss });
      const mesh = new THREE.InstancedMesh(geo, mat, cap);
      mesh.name = `schattenwurf-ort-${kind}`;
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.ortKindMeshes.set(kind, { kind, items, mesh, base });
    }
  }

  private updateOrtProps(lantern: THREE.Vector3, r2: number): number {
    if (this.ortProps.length === 0) return 0;
    this.candOrt.length = 0;
    for (let i = 0; i < this.ortProps.length; i++) {
      const p = this.ortProps[i];
      const dx = p.x - lantern.x, dz = p.z - lantern.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= r2) this.candOrt.push({ p, d2 });
    }
    this.candOrt.sort((a, b) => a.d2 - b.d2);
    const n = Math.min(SCHATTENWURF.maxProps, this.candOrt.length);
    const perKind = new Map<OrtSchattenProp["kind"], OrtSchattenProp[]>();
    for (let i = 0; i < n; i++) {
      const p = this.candOrt[i].p;
      let arr = perKind.get(p.kind);
      if (!arr) { arr = []; perKind.set(p.kind, arr); }
      arr.push(p);
    }
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const mat4 = new THREE.Matrix4();
    for (const [kind, s] of this.ortKindMeshes) {
      const list = perKind.get(kind) ?? [];
      const cnt = Math.min(list.length, 64);
      for (let i = 0; i < cnt; i++) {
        const p = list[i];
        e.set(0, p.rot, 0);
        q.setFromEuler(e);
        pos.set(p.x, p.gy, p.z);
        scl.set(p.sx, p.sy, p.sz);
        mat4.compose(pos, q, scl);
        s.mesh.setMatrixAt(i, mat4);
        const ba = s.base.array as Float32Array;
        ba[i * 3] = p.x; ba[i * 3 + 1] = p.gy; ba[i * 3 + 2] = p.z;
      }
      s.mesh.count = cnt;
      s.mesh.visible = cnt > 0;
      s.mesh.instanceMatrix.needsUpdate = true;
      s.base.needsUpdate = true;
      const mat = s.mesh.material as THREE.ShaderMaterial;
      (mat.uniforms.uLanternPos.value as THREE.Vector3).copy(lantern);
    }
    return n;
  }

  private vatShadowFor(src: THREE.InstancedMesh): VatShadow | null {
    let s = this.vatShadows.get(src);
    if (s) return s;
    const meta = (src.userData as { vatMeta?: VatMeta }).vatMeta;
    const tex = (src.material as THREE.Material & { userData?: { vatTexture?: THREE.Texture } }).userData?.vatTexture;
    if (!meta || !tex) return null;
    const g = src.geometry;
    const pos = g.getAttribute("position");
    const vatIndex = g.getAttribute("aVatIndex");
    const index = g.getIndex();
    if (!pos || !vatIndex || !index) return null;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const hMeta = Math.max(0.25, (maxY - minY) || 1.6);
    (src.userData as { hoeheM?: number }).hoeheM = hMeta;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", pos);
    geo.setAttribute("aVatIndex", vatIndex);
    geo.setIndex(index);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1000);
    const cap = 64;
    const anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    const anim2 = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    const emerge = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    const dissolve = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    const base = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    for (const a of [anim, anim2, emerge, dissolve, base]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aAnim", anim);
    geo.setAttribute("aAnim2", anim2);
    geo.setAttribute("aEmerge", emerge);
    geo.setAttribute("aDissolve", dissolve);
    geo.setAttribute("aBase", base);
    const clips = meta.clips;
    const mat = makeShadowMaterial(vatVertexShader(meta.quantized), this.height, {
      maxLen: SCHATTENWURF.maxLenM,
      alpha: SCHATTENWURF.alphaFuss,
      quantized: meta.quantized,
    }, {
      uVat: { value: tex },
      uVatMin: { value: meta.vatMin.clone() },
      uVatMax: { value: meta.vatMax.clone() },
      uVatW: { value: meta.vatW },
      uVatStride: { value: meta.vatStride },
      uVatFrames: { value: meta.vatFrames },
      uClipStart: { value: new THREE.Vector4(clips.walk[0], clips.attack[0], clips.hit[0], clips.death[0]) },
      uClipLen: { value: new THREE.Vector4(clips.walk[1], clips.attack[1], clips.hit[1], clips.death[1]) },
      uDeath2Start: { value: clips.death2[0] },
      uDeath2Len: { value: clips.death2[1] },
      uIdleStart: { value: clips.idle ? clips.idle[0] : clips.walk[0] },
      uIdleLen: { value: clips.idle ? clips.idle[1] : clips.walk[1] },
      uHasIdle: { value: clips.idle ? 1 : 0 },
      uEmergeDepth: { value: meta.emergeDepth },
      uEmergeScale: { value: meta.emergeScale },
    });
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.name = `schattenwurf-${src.name}`;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    mesh.renderOrder = 2;
    this.group.add(mesh);
    s = { mesh, mat, anim, anim2, emerge, dissolve, base };
    this.vatShadows.set(src, s);
    return s;
  }

  private vatBlitzShadowFor(src: THREE.InstancedMesh): VatShadow | null {
    let s = this.blitzVatShadows.get(src);
    if (s) return s;
    const meta = (src.userData as { vatMeta?: VatMeta }).vatMeta;
    const tex = (src.material as THREE.Material & { userData?: { vatTexture?: THREE.Texture } }).userData?.vatTexture;
    if (!meta || !tex) return null;
    const g = src.geometry;
    const pos = g.getAttribute("position");
    const vatIndex = g.getAttribute("aVatIndex");
    const index = g.getIndex();
    if (!pos || !vatIndex || !index) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", pos);
    geo.setAttribute("aVatIndex", vatIndex);
    geo.setIndex(index);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1000);
    const cap = 32;
    const anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    const anim2 = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    const emerge = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    const dissolve = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    const base = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    for (const a of [anim, anim2, emerge, dissolve, base]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aAnim", anim);
    geo.setAttribute("aAnim2", anim2);
    geo.setAttribute("aEmerge", emerge);
    geo.setAttribute("aDissolve", dissolve);
    geo.setAttribute("aBase", base);
    const clips = meta.clips;
    const mat = makeShadowMaterial(vatVertexShader(meta.quantized), this.height, {
      maxLen: SCHATTENWURF.blitzMaxLenM,
      alpha: SCHATTENWURF.blitzAlpha,
      quantized: meta.quantized,
    }, {
      uVat: { value: tex },
      uVatMin: { value: meta.vatMin.clone() },
      uVatMax: { value: meta.vatMax.clone() },
      uVatW: { value: meta.vatW },
      uVatStride: { value: meta.vatStride },
      uVatFrames: { value: meta.vatFrames },
      uClipStart: { value: new THREE.Vector4(clips.walk[0], clips.attack[0], clips.hit[0], clips.death[0]) },
      uClipLen: { value: new THREE.Vector4(clips.walk[1], clips.attack[1], clips.hit[1], clips.death[1]) },
      uDeath2Start: { value: clips.death2[0] },
      uDeath2Len: { value: clips.death2[1] },
      uIdleStart: { value: clips.idle ? clips.idle[0] : clips.walk[0] },
      uIdleLen: { value: clips.idle ? clips.idle[1] : clips.walk[1] },
      uHasIdle: { value: clips.idle ? 1 : 0 },
      uEmergeDepth: { value: meta.emergeDepth },
      uEmergeScale: { value: meta.emergeScale },
    });
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.name = `schattenwurf-blitz-${src.name}`;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    mesh.renderOrder = 2;
    this.group.add(mesh);
    s = { mesh, mat, anim, anim2, emerge, dissolve, base };
    this.blitzVatShadows.set(src, s);
    return s;
  }

  /** K513: Blitzposition + Staerke (0 = aus); kurze harte Schatten der Figuren. */
  setBlitz(x: number, groundY: number, z: number, k: number): void {
    this.blitzPos.set(x, groundY + SCHATTENWURF.lanternHeight, z);
    this.blitzK = Number.isFinite(k) ? Math.max(0, Math.min(1, k)) : 0;
  }

  private updateBlitz(): void {
    if (this.blitzK <= 0.01) {
      if (this.blitzKernMesh.visible) {
        this.blitzKernMesh.visible = false;
        this.blitzKernMesh.count = 0;
      }
      for (const [, s] of this.blitzVatShadows) { s.mesh.count = 0; s.mesh.visible = false; }
      return;
    }
    const bx = this.blitzPos.x, bz = this.blitzPos.z;
    const r2 = SCHATTENWURF.blitzRadiusM * SCHATTENWURF.blitzRadiusM;
    this.candBlitz.length = 0;
    const figKids = this.figureGroup.children;
    for (let ci = 0; ci < figKids.length; ci++) {
      const im = figKids[ci] as THREE.InstancedMesh;
      if (!im.isInstancedMesh || !im.name.startsWith("fig3d-") || im.name.includes("sprites")) continue;
      if (im.count <= 0 || !im.visible) continue;
      if (!(im.userData as { vatMeta?: VatMeta }).vatMeta) continue;
      const arr = im.instanceMatrix.array as Float32Array;
      for (let i = 0; i < im.count; i++) {
        const o = i * 16;
        const dx = arr[o + 12] - bx, dz = arr[o + 14] - bz;
        const d2 = dx * dx + dz * dz;
        if (d2 <= r2) this.candBlitz.push({ mesh: im, idx: i, d2 });
      }
    }
    this.candBlitz.sort((a, b) => a.d2 - b.d2);
    const nFig = Math.min(SCHATTENWURF.blitzMaxFiguren, this.candBlitz.length);
    for (let k = 0; k < nFig; k++) {
      const c = this.candBlitz[k];
      const arr = c.mesh.instanceMatrix.array as Float32Array;
      const o = c.idx * 16;
      const x = arr[o + 12], z = arr[o + 14];
      const sx = Math.hypot(arr[o], arr[o + 1], arr[o + 2]) || 1;
      const sy = Math.hypot(arr[o + 4], arr[o + 5], arr[o + 6]) || 1;
      const sz = Math.hypot(arr[o + 8], arr[o + 9], arr[o + 10]) || 1;
      const gy = heightNearest(x, z);
      const hKoerper = Math.min(2.4, Math.max(0.22, ((c.mesh.userData as { hoeheM?: number }).hoeheM ?? 1.6))) * sy;
      this.kernPos.set(x, gy, z);
      this.kernQuat.identity();
      this.kernScl.set(0.85 * sx, hKoerper / 1.22, 0.85 * sz);
      this.kernMat4.compose(this.kernPos, this.kernQuat, this.kernScl);
      this.blitzKernMesh.setMatrixAt(k, this.kernMat4);
      const kb = this.blitzKernBase.array as Float32Array;
      kb[k * 3] = x; kb[k * 3 + 1] = gy; kb[k * 3 + 2] = z;
    }
    this.blitzKernMesh.count = nFig;
    this.blitzKernMesh.visible = nFig > 0;
    this.blitzKernMesh.instanceMatrix.needsUpdate = true;
    this.blitzKernBase.needsUpdate = true;
    (this.blitzKernMat.uniforms.uLanternPos.value as THREE.Vector3).copy(this.blitzPos);
    this.proBlitz.clear();
    for (let k = 0; k < nFig; k++) {
      const c = this.candBlitz[k];
      let arr = this.proBlitz.get(c.mesh);
      if (!arr) { arr = []; this.proBlitz.set(c.mesh, arr); }
      arr.push(c.idx);
    }
    for (const [, s] of this.blitzVatShadows) { s.mesh.count = 0; s.mesh.visible = false; }
    for (const [src, idxs] of this.proBlitz) {
      const s = this.vatBlitzShadowFor(src);
      if (!s) continue;
      const n = Math.min(idxs.length, 32);
      const srcMat = src.instanceMatrix.array as Float32Array;
      const sAnim = src.geometry.getAttribute("aAnim") as THREE.BufferAttribute | undefined;
      const sAnim2 = src.geometry.getAttribute("aAnim2") as THREE.BufferAttribute | undefined;
      const sEmerge = src.geometry.getAttribute("aEmerge") as THREE.BufferAttribute | undefined;
      const sDissolve = src.geometry.getAttribute("aDissolve") as THREE.BufferAttribute | undefined;
      const dstMat = s.mesh.instanceMatrix.array as Float32Array;
      const a1 = s.anim.array as Float32Array;
      const a2 = s.anim2.array as Float32Array;
      const em = s.emerge.array as Float32Array;
      const di = s.dissolve.array as Float32Array;
      const ba = s.base.array as Float32Array;
      const sa1 = sAnim?.array as Float32Array | undefined;
      const sa2 = sAnim2?.array as Float32Array | undefined;
      const se = sEmerge?.array as Float32Array | undefined;
      const sd = sDissolve?.array as Float32Array | undefined;
      for (let i = 0; i < n; i++) {
        const idx = idxs[i];
        const o = idx * 16, d = i * 16;
        for (let k = 0; k < 16; k++) dstMat[d + k] = srcMat[o + k];
        const x = srcMat[o + 12], z = srcMat[o + 14];
        ba[i * 3] = x; ba[i * 3 + 1] = heightNearest(x, z); ba[i * 3 + 2] = z;
        const k4 = idx * 4, j4 = i * 4;
        a1[j4] = sa1 ? sa1[k4] : 0; a1[j4 + 1] = sa1 ? sa1[k4 + 1] : 0;
        a1[j4 + 2] = sa1 ? sa1[k4 + 2] : 0; a1[j4 + 3] = sa1 ? sa1[k4 + 3] : 0;
        a2[j4] = sa2 ? sa2[k4] : 0; a2[j4 + 1] = sa2 ? sa2[k4 + 1] : 0;
        a2[j4 + 2] = sa2 ? sa2[k4 + 2] : 0; a2[j4 + 3] = sa2 ? sa2[k4 + 3] : 0;
        em[i] = se ? se[idx] : 0;
        di[i] = sd ? sd[idx] : 0;
      }
      s.mesh.count = n;
      s.mesh.visible = n > 0;
      s.mesh.instanceMatrix.needsUpdate = true;
      s.anim.needsUpdate = true;
      s.anim2.needsUpdate = true;
      s.emerge.needsUpdate = true;
      s.dissolve.needsUpdate = true;
      s.base.needsUpdate = true;
      (s.mat.uniforms.uLanternPos.value as THREE.Vector3).copy(this.blitzPos);
    }
  }

  private propShadowFor(src: THREE.InstancedMesh): PropShadow {
    let s = this.propShadows.get(src);
    if (s) return s;
    const cap = 64;
    const base = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    base.setUsage(THREE.DynamicDrawUsage);
    // Eigene Geometrie-Sicht mit aBase (die Quelle hat kein aBase-Attribut).
    const g = new THREE.BufferGeometry();
    const pos = src.geometry.getAttribute("position");
    const index = src.geometry.getIndex();
    g.setAttribute("position", pos);
    if (index) g.setIndex(index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1000);
    g.setAttribute("aBase", base);
    const mat = makeShadowMaterial(PROP_VERT, this.height, { maxLen: SCHATTENWURF.maxLenM, alpha: SCHATTENWURF.alphaFuss });
    const mesh = new THREE.InstancedMesh(g, mat, cap);
    mesh.name = `schattenwurf-${src.name}`;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    mesh.renderOrder = 2;
    this.group.add(mesh);
    s = { mesh, base };
    this.propShadows.set(src, s);
    return s;
  }

  private refreshPropQuellen(): void {
    this.propQuellen.length = 0;
    const root = this.propsGroup;
    if (!root) return;
    root.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      if (!im.isInstancedMesh || !im.name || !isSchattenProp(im.name)) return;
      if (im.count <= 0) return;
      if (!im.geometry?.getAttribute("position")) return;
      this.propQuellen.push({ mesh: im, count: im.count });
    });
  }

  update(lantern: THREE.Vector3): void {
    this.frame++;
    this.lanternPos.copy(lantern);
    const lx = lantern.x;
    const lz = lantern.z;
    const r2 = SCHATTENWURF.radiusM * SCHATTENWURF.radiusM;

    // --- Figuren (VAT): naechste max. 14 im 7-m-Kreis ----------------------
    this.candFiguren.length = 0;
    const figKids = this.figureGroup.children;
    for (let ci = 0; ci < figKids.length; ci++) {
      const im = figKids[ci] as THREE.InstancedMesh;
      if (!im.isInstancedMesh || !im.name.startsWith("fig3d-") || im.name.includes("sprites")) continue;
      if (im.count <= 0 || !im.visible) continue;
      const ud = im.userData as { vatMeta?: VatMeta };
      if (!ud.vatMeta) continue;
      const arr = im.instanceMatrix.array as Float32Array;
      for (let i = 0; i < im.count; i++) {
        const o = i * 16;
        const dx = arr[o + 12] - lx;
        const dz = arr[o + 14] - lz;
        const d2 = dx * dx + dz * dz;
        if (d2 <= r2) this.candFiguren.push({ mesh: im, idx: i, d2 });
      }
    }
    this.candFiguren.sort((a, b) => a.d2 - b.d2);
    const nFig = Math.min(SCHATTENWURF.maxFiguren, this.candFiguren.length);
    for (let k = 0; k < nFig; k++) {
      const c = this.candFiguren[k];
      const arr = c.mesh.instanceMatrix.array as Float32Array;
      const o = c.idx * 16;
      const x = arr[o + 12], z = arr[o + 14];
      const sx = Math.hypot(arr[o], arr[o + 1], arr[o + 2]) || 1;
      const sy = Math.hypot(arr[o + 4], arr[o + 5], arr[o + 6]) || 1;
      const sz = Math.hypot(arr[o + 8], arr[o + 9], arr[o + 10]) || 1;
      const meta = (c.mesh.userData as { vatMeta?: VatMeta }).vatMeta;
      // Grobe Koerperhoehe aus dem Meta-Bereich bzw. Standard 1,6 m.
      const vh = (c.mesh.geometry as THREE.BufferGeometry).boundingSphere?.radius ?? 1.0;
      const hM = Math.min(2.6, Math.max(0.25, (c.mesh.geometry.getAttribute("position") as THREE.BufferAttribute | undefined)
        ? ((c.mesh.geometry.getAttribute("position") as THREE.BufferAttribute).count ? (meta ? 1.6 : 1.6) : 1.6) : 1.6));
      void vh; void hM;
      const gy = heightNearest(x, z);
      const hKoerper = Math.min(2.4, Math.max(0.22, ((c.mesh.userData as { hoeheM?: number }).hoeheM ?? 1.6))) * sy;
      this.kernPos.set(x, gy, z);
      this.kernQuat.identity();
      this.kernScl.set(0.85 * sx, hKoerper / 1.22, 0.85 * sz);
      this.kernMat4.compose(this.kernPos, this.kernQuat, this.kernScl);
      this.kernMesh.setMatrixAt(k, this.kernMat4);
      const kb = this.kernBase.array as Float32Array;
      kb[k * 3] = x; kb[k * 3 + 1] = gy; kb[k * 3 + 2] = z;
    }
    this.kernMesh.count = nFig;
    this.kernMesh.visible = nFig > 0;
    this.kernMesh.instanceMatrix.needsUpdate = true;
    this.kernBase.needsUpdate = true;
    (this.kernMat.uniforms.uLanternPos.value as THREE.Vector3).copy(lantern);
    for (const [, s] of this.vatShadows) s.mesh.count = 0;
    this.proMesh.clear();
    for (let k = 0; k < nFig; k++) {
      const c = this.candFiguren[k];
      let arr = this.proMesh.get(c.mesh);
      if (!arr) { arr = []; this.proMesh.set(c.mesh, arr); }
      arr.push(c.idx);
    }
    let aktivFig = 0;
    for (const [src, idxs] of this.proMesh) {
      const s = this.vatShadowFor(src);
      if (!s) continue;
      const n = Math.min(idxs.length, 64);
      const srcMat = src.instanceMatrix.array as Float32Array;
      const sAnim = src.geometry.getAttribute("aAnim") as THREE.BufferAttribute | undefined;
      const sAnim2 = src.geometry.getAttribute("aAnim2") as THREE.BufferAttribute | undefined;
      const sEmerge = src.geometry.getAttribute("aEmerge") as THREE.BufferAttribute | undefined;
      const sDissolve = src.geometry.getAttribute("aDissolve") as THREE.BufferAttribute | undefined;
      const dstMat = s.mesh.instanceMatrix.array as Float32Array;
      const a1 = s.anim.array as Float32Array;
      const a2 = s.anim2.array as Float32Array;
      const em = s.emerge.array as Float32Array;
      const di = s.dissolve.array as Float32Array;
      const ba = s.base.array as Float32Array;
      const sa1 = sAnim?.array as Float32Array | undefined;
      const sa2 = sAnim2?.array as Float32Array | undefined;
      const se = sEmerge?.array as Float32Array | undefined;
      const sd = sDissolve?.array as Float32Array | undefined;
      for (let i = 0; i < n; i++) {
        const idx = idxs[i];
        const o = idx * 16;
        const d = i * 16;
        for (let k = 0; k < 16; k++) dstMat[d + k] = srcMat[o + k];
        const x = srcMat[o + 12], y = srcMat[o + 13], z = srcMat[o + 14];
        const gy = heightNearest(x, z);
        ba[i * 3] = x; ba[i * 3 + 1] = gy; ba[i * 3 + 2] = z;
        const k4 = idx * 4, j4 = i * 4;
        a1[j4] = sa1 ? sa1[k4] : 0; a1[j4 + 1] = sa1 ? sa1[k4 + 1] : 0;
        a1[j4 + 2] = sa1 ? sa1[k4 + 2] : 0; a1[j4 + 3] = sa1 ? sa1[k4 + 3] : 0;
        a2[j4] = sa2 ? sa2[k4] : 0; a2[j4 + 1] = sa2 ? sa2[k4 + 1] : 0;
        a2[j4 + 2] = sa2 ? sa2[k4 + 2] : 0; a2[j4 + 3] = sa2 ? sa2[k4 + 3] : 0;
        em[i] = se ? se[idx] : 0;
        di[i] = sd ? sd[idx] : 0;
        void y;
      }
      s.mesh.count = n;
      s.mesh.visible = n > 0;
      s.mesh.instanceMatrix.needsUpdate = true;
      s.anim.needsUpdate = true;
      s.anim2.needsUpdate = true;
      s.emerge.needsUpdate = true;
      s.dissolve.needsUpdate = true;
      s.base.needsUpdate = true;
      (s.mat.uniforms.uLanternPos.value as THREE.Vector3).copy(lantern);
      aktivFig += n;
    }
    for (const [, s] of this.vatShadows) {
      if (s.mesh.count === 0) s.mesh.visible = false;
      (s.mat.uniforms.uLanternPos.value as THREE.Vector3).copy(lantern);
    }

    // --- Requisiten (Grabsteine, Kreuze, Baeume) ---------------------------
    let aktivProp = 0;
    if (this.ortProps.length > 0) {
      aktivProp = this.updateOrtProps(lantern, r2);
      for (const [, s] of this.propShadows) s.mesh.count = 0;
    } else {
    if (this.propQuellenFrame < 0 || this.frame - this.propQuellenFrame >= 120) {
      this.refreshPropQuellen();
      this.propQuellenFrame = this.frame;
    }
    this.candProps.length = 0;
    for (let pi = 0; pi < this.propQuellen.length; pi++) {
      const q = this.propQuellen[pi];
      const arr = q.mesh.instanceMatrix.array as Float32Array;
      for (let i = 0; i < q.count; i++) {
        const o = i * 16;
        const dx = arr[o + 12] - lx;
        const dz = arr[o + 14] - lz;
        const d2 = dx * dx + dz * dz;
        if (d2 <= r2) this.candProps.push({ mesh: q.mesh, idx: i, d2 });
      }
    }
    this.candProps.sort((a, b) => a.d2 - b.d2);
    const nProp = Math.min(SCHATTENWURF.maxProps, this.candProps.length);
    for (const [, s] of this.propShadows) s.mesh.count = 0;
    this.proMesh.clear();
    for (let k = 0; k < nProp; k++) {
      const c = this.candProps[k];
      let arr = this.proMesh.get(c.mesh);
      if (!arr) { arr = []; this.proMesh.set(c.mesh, arr); }
      arr.push(c.idx);
    }
    for (const [src, idxs] of this.proMesh) {
      const s = this.propShadowFor(src);
      const n = Math.min(idxs.length, 64);
      const srcMat = src.instanceMatrix.array as Float32Array;
      const dstMat = s.mesh.instanceMatrix.array as Float32Array;
      const ba = s.base.array as Float32Array;
      for (let i = 0; i < n; i++) {
        const idx = idxs[i];
        const o = idx * 16, d = i * 16;
        for (let k = 0; k < 16; k++) dstMat[d + k] = srcMat[o + k];
        const x = srcMat[o + 12], z = srcMat[o + 14];
        ba[i * 3] = x; ba[i * 3 + 1] = heightNearest(x, z); ba[i * 3 + 2] = z;
      }
      s.mesh.count = n;
      s.mesh.visible = n > 0;
      s.mesh.instanceMatrix.needsUpdate = true;
      s.base.needsUpdate = true;
      const mat = s.mesh.material as THREE.ShaderMaterial;
      (mat.uniforms.uLanternPos.value as THREE.Vector3).copy(lantern);
      aktivProp += n;
    }
    for (const [, s] of this.propShadows) {
      if (s.mesh.count === 0) s.mesh.visible = false;
      const mat = s.mesh.material as THREE.ShaderMaterial;
      (mat.uniforms.uLanternPos.value as THREE.Vector3).copy(lantern);
    }
    }

    // --- Held: kurzer Schatten --------------------------------------------
    const hx = this.sim.playerX, hz = this.sim.playerZ;
    const hgy = heightNearest(hx, hz);
    this.scratchMat.makeTranslation(hx, hgy, hz);
    this.heroMesh.setMatrixAt(0, this.scratchMat);
    this.heroMesh.instanceMatrix.needsUpdate = true;
    const hb = this.heroBase.array as Float32Array;
    hb[0] = hx; hb[1] = hgy; hb[2] = hz;
    this.heroBase.needsUpdate = true;
    (this.heroMat.uniforms.uLanternPos.value as THREE.Vector3).copy(lantern);
    this.heroMesh.visible = true;
    this.updateBlitz();
    this.debugCounts = { figuren: aktivFig, props: aktivProp, held: 1 };
  }

  dispose(): void {
    (this.scene.userData as Record<string, unknown>).schattenAktiv = false;
    delete (this.scene.userData as Record<string, unknown>).schattenScene;
    this.shadowScene.remove(this.group);
    for (const [, s] of this.vatShadows) { s.mesh.geometry.dispose(); s.mat.dispose(); }
    for (const [, s] of this.propShadows) { s.mesh.geometry.dispose(); (s.mesh.material as THREE.Material).dispose(); }
    for (const [, s] of this.ortKindMeshes) { s.mesh.geometry.dispose(); (s.mesh.material as THREE.Material).dispose(); }
    for (const [, s] of this.blitzVatShadows) { s.mesh.geometry.dispose(); s.mat.dispose(); }
    this.blitzVatShadows.clear();
    this.blitzKernMesh.geometry.dispose();
    this.blitzKernMat.dispose();
    this.heroMesh.geometry.dispose();
    this.heroMat.dispose();
    this.kernMesh.geometry.dispose();
    this.kernMat.dispose();
    this.height.tex.dispose();
    this.vatShadows.clear();
    this.propShadows.clear();
  }
}
