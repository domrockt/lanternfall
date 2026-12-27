/**
 * K77 (v3-KAMERA): Probeecke mit gebackenem statischem Licht (Mond +
 * Verdeckung) und dynamischer Laterne.
 *
 * Nur das Tablet-Profil und nur eine Ecke des Friedhofs (Nordwest-Ecke mit
 * Boden, Grabsteinen und Mauerstuecken). PC/K115 bleibt unveraendert.
 *
 * Aufbau (K140):
 *  - Nur Licht/Verdeckung/AO werden grob gebacken: Mondlicht mit Verdeckung
 *    + Ambient-AO in einer Karte, AO/Mond-Sichtbarkeit fuer Steine in einer
 *    zweiten. Albedo, Normalen, Relief, Rauheit und Kleinteile bleiben
 *    gekachelte Scan-Karten und werden im Laufzeit-Shader gelesen.
 *  - Steine/Mauer: Albedo-Karte + Occlusion-Karte + dynamische Laterne.
 *  - Laterne bleibt beweglich (Position/Flackern als Uniform, kein Schatten).
 *
 * Der Rand der Ecke blendet ueber einen schmalen Streifen in den alten
 * Tablet-Boden-Shader, damit keine Kante sichtbar ist. Die reinen Bake-
 * Funktionen sind ohne DOM testbar.
 */
import * as THREE from "three";

export interface ProbeRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Nordwest-Ecke des Friedhofs (Weltkoordinaten): deckt Boden + Steine im
 *  0:10-Blick und die Mauer-/Bodenflaeche im 1:00-Blick ab. */
export const K77_PROBE_RECT: ProbeRect = { minX: 60, maxX: 100, minZ: 50, maxZ: 98 };
/** K140: ganze sichtbare Friedhofsflaeche (Terrain Welt x4..124/z10..118
 *  plus Rand). Eine einzige Karte, damit keine Kachelkante/Naht entsteht. */
export const K140_RECT: ProbeRect = { minX: 0, maxX: 128, minZ: 0, maxZ: 128 };
export const K77_LIGHT_SIZE = 512;
export const K77_OCC_SIZE = 256;
export const K140_LIGHT_SIZE = 1024;
export const K140_OCC_SIZE = 512;
export const K77_BLEND_M = 3.0;
export const K77_TILE_COLOR_SIZE = 256;

/** Statisches Licht der Probe (linear). Kalibriert gegen K115 (dunkle nasse
 *  Erde, kuehles Mondlicht, EIN warmer Laternenkreis). */
export const K77_LIGHT_RIG = {
  ambient: [0.140, 0.132, 0.118] as readonly [number, number, number],
  groundAmbient: [0.535, 0.665, 0.690] as readonly [number, number, number],
  moon: [0.420, 0.540, 0.730] as readonly [number, number, number],
  moonScale: 1.00,
  moonDir: [0.370405, 0.5, 0.782815] as readonly [number, number, number],
  lanternColor: [1.0, 0.30, 0.05] as readonly [number, number, number],
  lanternGain: 0.85,
  aoStrength: 0.55,
  aoRadiusLow: 0.9,
  aoRadiusTall: 2.2,
} as const;

export interface OccluderBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  castsShadow: boolean;
}

function linearToSrgb(v: number): number {
  const c = Math.max(0, Math.min(1, v));
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function sampleRGBA(
  data: Uint8Array | Uint8ClampedArray, size: number, u: number, v: number,
  wrap: boolean, out: Float32Array,
): void {
  let x: number, y: number, x0: number, y0: number, x1: number, y1: number, fx: number, fy: number;
  if (wrap) {
    const uu = u - Math.floor(u);
    const vv = v - Math.floor(v);
    x = uu * size - 0.5;
    y = vv * size - 0.5;
    x0 = Math.floor(x); y0 = Math.floor(y);
    fx = x - x0; fy = y - y0;
    x1 = (x0 + 1) % size; y1 = (y0 + 1) % size;
    x0 = ((x0 % size) + size) % size; y0 = ((y0 % size) + size) % size;
  } else {
    x = Math.min(size - 1, Math.max(0, u * size - 0.5));
    y = Math.min(size - 1, Math.max(0, v * size - 0.5));
    x0 = Math.floor(x); y0 = Math.floor(y);
    fx = x - x0; fy = y - y0;
    x1 = Math.min(size - 1, x0 + 1); y1 = Math.min(size - 1, y0 + 1);
  }
  const i00 = (y0 * size + x0) * 4, i10 = (y0 * size + x1) * 4;
  const i01 = (y1 * size + x0) * 4, i11 = (y1 * size + x1) * 4;
  const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
  out[0] = data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11;
  out[1] = data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11;
  out[2] = data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11;
  out[3] = data[i00 + 3] * w00 + data[i10 + 3] * w10 + data[i01 + 3] * w01 + data[i11 + 3] * w11;
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** K140: langsame Wolken-/Pfuetzenmuster auf einem groben Gitter vorrechnen
 *  und bilinear abtasten. 2048er-Bake spart so ~50 Mio. sin-Aufrufe. */
function sampleGrid(data: Float32Array, n: number, u: number, v: number): number {
  const x = Math.max(0, Math.min(n - 1.0001, u * (n - 1)));
  const y = Math.max(0, Math.min(n - 1.0001, v * (n - 1)));
  const x0 = x | 0, y0 = y | 0;
  const fx = x - x0, fy = y - y0;
  const i = y0 * n + x0;
  return data[i] * (1 - fx) * (1 - fy) + data[i + 1] * fx * (1 - fy)
    + data[i + n] * (1 - fx) * fy + data[i + n + 1] * fx * fy;
}
function makeNoiseGrid(
  rect: ProbeRect, n: number, fn: (wx: number, wz: number) => number,
): Float32Array {
  const out = new Float32Array(n * n);
  const dx = (rect.maxX - rect.minX) / (n - 1);
  const dz = (rect.maxZ - rect.minZ) / (n - 1);
  for (let j = 0; j < n; j++) {
    const wz = rect.minZ + j * dz;
    for (let i = 0; i < n; i++) out[j * n + i] = fn(rect.minX + i * dx, wz);
  }
  return out;
}

function rayHitsBox(px: number, py: number, pz: number, lx: number, ly: number, lz: number, b: OccluderBox): boolean {
  let tmin = 0, tmax = Infinity;
  const slab = (p: number, d: number, mn: number, mx: number): boolean => {
    if (Math.abs(d) < 1e-8) return p >= mn && p <= mx;
    let t1 = (mn - p) / d, t2 = (mx - p) / d;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    return tmax >= tmin && tmax > 0;
  };
  return slab(px, lx, b.minX, b.maxX) && slab(py, ly, b.minY, b.maxY) && slab(pz, lz, b.minZ, b.maxZ);
}

export interface CornerOcc {
  ao: Float32Array;
  moonVis: Float32Array;
  size: number;
}

/** Backt Ambient-Occlusion und Mond-Sichtbarkeit (Verdeckung durch Mauern,
 *  Bauten, Baeume, Statuen) fuer die Ecke. Reine Funktion, testbar. */
export function bakeCornerOcc(
  occluders: readonly OccluderBox[],
  opts: { size?: number; rect?: ProbeRect; moonDir?: readonly [number, number, number]; groundY?: number } = {},
): CornerOcc {
  const size = opts.size ?? K77_OCC_SIZE;
  const rect = opts.rect ?? K77_PROBE_RECT;
  const md = opts.moonDir ?? K77_LIGHT_RIG.moonDir;
  const len = Math.hypot(md[0], md[1], md[2]) || 1;
  const lx = md[0] / len, ly = Math.max(1e-3, md[1] / len), lz = md[2] / len;
  const groundY = opts.groundY ?? 0.04;
  const ao = new Float32Array(size * size).fill(1);
  const moonVis = new Float32Array(size * size).fill(1);
  const dx = (rect.maxX - rect.minX) / size;
  const dz = (rect.maxZ - rect.minZ) / size;
  for (const b of occluders) {
    const h = b.maxY - b.minY;
    const aoR = h >= 2.0 ? K77_LIGHT_RIG.aoRadiusTall : K77_LIGHT_RIG.aoRadiusLow;
    const x0 = Math.max(0, Math.floor((b.minX - aoR - rect.minX) / dx));
    const x1 = Math.min(size - 1, Math.ceil((b.maxX + aoR - rect.minX) / dx));
    const z0 = Math.max(0, Math.floor((b.minZ - aoR - rect.minZ) / dz));
    const z1 = Math.min(size - 1, Math.ceil((b.maxZ + aoR - rect.minZ) / dz));
    const strength = K77_LIGHT_RIG.aoStrength * Math.max(0.25, Math.min(1, h / 1.2));
    for (let iy = z0; iy <= z1; iy++) {
      const z = rect.minZ + (iy + 0.5) * dz;
      const qz = z < b.minZ ? b.minZ - z : z > b.maxZ ? z - b.maxZ : 0;
      for (let ix = x0; ix <= x1; ix++) {
        const x = rect.minX + (ix + 0.5) * dx;
        const qx = x < b.minX ? b.minX - x : x > b.maxX ? x - b.maxX : 0;
        const d = Math.hypot(qx, qz);
        if (d < aoR) {
          const f = 1 - strength * Math.pow(1 - d / aoR, 2);
          const i = iy * size + ix;
          if (f < ao[i]) ao[i] = f;
        }
      }
    }
    if (!b.castsShadow) continue;
    // Schattenfussabdruck des Kastens auf dem Boden (Mond steht flach).
    let sx0 = Infinity, sx1 = -Infinity, sz0 = Infinity, sz1 = -Infinity;
    for (let c = 0; c < 8; c++) {
      const cx = c & 1 ? b.maxX : b.minX;
      const cy = c & 2 ? b.maxY : b.minY;
      const cz = c & 4 ? b.maxZ : b.minZ;
      const t = (cy - groundY) / ly;
      const px = cx - lx * t, pz = cz - lz * t;
      if (px < sx0) sx0 = px; if (px > sx1) sx1 = px;
      if (pz < sz0) sz0 = pz; if (pz > sz1) sz1 = pz;
    }
    const ix0 = Math.max(0, Math.floor((sx0 - rect.minX) / dx));
    const ix1 = Math.min(size - 1, Math.ceil((sx1 - rect.minX) / dx));
    const iz0 = Math.max(0, Math.floor((sz0 - rect.minZ) / dz));
    const iz1 = Math.min(size - 1, Math.ceil((sz1 - rect.minZ) / dz));
    for (let iy = iz0; iy <= iz1; iy++) {
      const z = rect.minZ + (iy + 0.5) * dz;
      for (let ix = ix0; ix <= ix1; ix++) {
        const i = iy * size + ix;
        if (moonVis[i] === 0) continue;
        const x = rect.minX + (ix + 0.5) * dx;
        if (rayHitsBox(x, groundY, z, lx, ly, lz, b)) moonVis[i] = 0;
      }
    }
  }
  return { ao, moonVis, size };
}

function sampleScalar(data: Float32Array, size: number, u: number, v: number): number {
  const x = Math.min(size - 1, Math.max(0, u * size - 0.5));
  const y = Math.min(size - 1, Math.max(0, v * size - 0.5));
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = Math.min(size - 1, x0 + 1), y1 = Math.min(size - 1, y0 + 1);
  const fx = x - x0, fy = y - y0;
  return data[y0 * size + x0] * (1 - fx) * (1 - fy) + data[y0 * size + x1] * fx * (1 - fy)
    + data[y1 * size + x0] * (1 - fx) * fy + data[y1 * size + x1] * fx * fy;
}

export interface CornerLightInput {
  occ: CornerOcc;
  nrh: Uint8Array | Uint8ClampedArray;
  nrhSize: number;
  mask: Uint8Array | Uint8ClampedArray;
  maskSize: number;
  size?: number;
  rect?: ProbeRect;
  tileM?: number;
  moonDir?: readonly [number, number, number];
}

/** Backt die statische Lichtkarte (RGB sRGB-kodiert) der Ecke: Ambient*AO +
 *  Mond * N·L * Sichtbarkeit. */
export function bakeCornerLight(inp: CornerLightInput): Uint8Array {
  const size = inp.size ?? K77_LIGHT_SIZE;
  const rect = inp.rect ?? K77_PROBE_RECT;
  const tileM = inp.tileM ?? 5.2;
  const md = inp.moonDir ?? K77_LIGHT_RIG.moonDir;
  const len = Math.hypot(md[0], md[1], md[2]) || 1;
  const lx = md[0] / len, ly = md[1] / len, lz = md[2] / len;
  const out = new Uint8Array(size * size * 4);
  const nrh = new Float32Array(4), mask = new Float32Array(4);
  const dx = (rect.maxX - rect.minX) / size;
  const dz = (rect.maxZ - rect.minZ) / size;
  const nres = Math.min(256, Math.max(16, size));
  const puddleG = makeNoiseGrid(rect, nres, (wx, wz) => 0.5 + 0.5 * Math.sin(wx * 0.57 + Math.sin(wz * 0.41) * 1.8) * Math.sin(wz * 0.49 + Math.sin(wx * 0.33) * 1.6));
  const [ar, ag, ab] = K77_LIGHT_RIG.groundAmbient;
  const [mr, mg, mb] = K77_LIGHT_RIG.moon;
  const moonScale = K77_LIGHT_RIG.moonScale;
  for (let py = 0; py < size; py++) {
    const wz = rect.minZ + (py + 0.5) * dz;
    const vG = (py + 0.5) / size;
    for (let px = 0; px < size; px++) {
      const wx = rect.minX + (px + 0.5) * dx;
      const uG = (px + 0.5) / size;
      sampleRGBA(inp.nrh, inp.nrhSize, wx / tileM, wz / tileM, true, nrh);
      sampleRGBA(inp.mask, inp.maskSize, wx / 128.0, wz / 128.0, false, mask);
      const gRock = mask[2] / 255;
      const nx = nrh[0] / 255 * 2 - 1, ny = nrh[1] / 255 * 2 - 1;
      const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
      let wxN = nx * 3.8, wyN = Math.max(0.15, nz), wzN = ny * 3.8;
      const nl = Math.hypot(wxN, wyN, wzN) || 1;
      wxN /= nl; wyN /= nl; wzN /= nl;
      const h = nrh[3] / 255;
      const low = 1 - smoothstep(0.10, 0.40, h);
      const puddleN = sampleGrid(puddleG, nres, uG, vG);
      const puddle = smoothstep(0.76, 0.97, (mask[3] / 255) * 0.70 + low * 0.50 + puddleN * 0.14) * (1 - 0.75 * gRock);
      const flat = puddle * 0.92;
      wxN = wxN * (1 - flat); wyN = wyN * (1 - flat) + flat; wzN = wzN * (1 - flat);
      const ndl = Math.max(0, wxN * lx + wyN * ly + wzN * lz);
      const u = (wx - rect.minX) / (rect.maxX - rect.minX);
      const v = (wz - rect.minZ) / (rect.maxZ - rect.minZ);
      const ao = sampleScalar(inp.occ.ao, inp.occ.size, u, v);
      const vis = sampleScalar(inp.occ.moonVis, inp.occ.size, u, v);
      const aoMoon = 1 - (1 - ao) * 0.5;
      const r = ar * ao + mr * moonScale * ndl * vis * aoMoon;
      const g = ag * ao + mg * moonScale * ndl * vis * aoMoon;
      const b = ab * ao + mb * moonScale * ndl * vis * aoMoon;
      const o = (py * size + px) * 4;
      out[o] = Math.round(linearToSrgb(r) * 255);
      out[o + 1] = Math.round(linearToSrgb(g) * 255);
      out[o + 2] = Math.round(linearToSrgb(b) * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}

export function bakeCornerOccTexture(occ: CornerOcc): Uint8Array {
  const size = occ.size;
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    out[i * 4] = Math.round(Math.max(0, Math.min(1, occ.ao[i])) * 255);
    out[i * 4 + 1] = Math.round(Math.max(0, Math.min(1, occ.moonVis[i])) * 255);
    out[i * 4 + 2] = 0;
    out[i * 4 + 3] = 255;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Laufzeit (nur Browser/Tablet): Ecke installieren.
// ---------------------------------------------------------------------------

const GROUND_VERT = /* glsl */ `
varying highp vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const PROBE_GROUND_FRAG = /* glsl */ `
precision mediump float;
varying highp vec3 vWorld;
uniform sampler2D uBakeLight;
uniform sampler2D uGroundMask;
uniform sampler2D uGroundColor;
uniform sampler2D uGroundNRH;
uniform highp vec4 uBakeRect; // minX, minZ, maxX, maxZ
uniform highp vec3 uLanternPos;
uniform vec3 uLanternColor;
uniform float uLanternIntensity;
uniform float uLanternDistance;
uniform float uLanternDecay;
uniform float uGroundDetail;
uniform float uGroundWet;
uniform float uGroundGain;
uniform vec3 uLightDir;
uniform highp vec3 uCamPos;
uniform vec3 uFog;
uniform float uFogNear;
uniform float uFogFar;
void main() {
  highp vec2 wp = vWorld.xz;
  highp vec2 span = max(uBakeRect.zw - uBakeRect.xy, vec2(1e-4));
  highp vec2 uv = (wp - uBakeRect.xy) / span;
  // K140: die grobe Karte traegt nur Mondlicht/Verdeckung/AO.
  vec3 light = texture2D(uBakeLight, clamp(uv, 0.0, 1.0)).rgb;
  vec3 albedo;
  vec3 N = vec3(0.0, 1.0, 0.0);
  float rough = 0.88;
  if (uGroundDetail > 0.5) {
    // Albedo, Normalen, Relief, Rauheit und Kleinteile (Kiesel/Laub/Gras/
    // Moos) kommen gekachelt aus den 2048er-Scan-Karten wie bei ALT/PC.
    highp vec2 wpt = wp / 3.9;
    vec4 mask = texture2D(uGroundMask, wp / 128.0);
    vec3 tile = texture2D(uGroundColor, wpt).rgb;
    vec4 nrh = texture2D(uGroundNRH, wpt);
    float gMoss = mask.r;
    float gPath = mask.g;
    float gRock = mask.b;
    float gWetMask = mask.a;
    float h = nrh.a;
    float matte = clamp(gRock * 0.92 + gMoss * 0.92, 0.0, 1.0);
    vec3 col = tile;
    float cloud = fract(wp.x * 0.081) * fract(wp.y * 0.067 + 0.37);
    col *= mix(0.82, 1.10, cloud);
    // K102-Rest: Grabfeld kuehl-neutral wie der PC-Boden, Gras gedaempft.
    col *= mix(vec3(1.0), vec3(0.30, 0.48, 0.18), gMoss * 0.94);
    col *= mix(vec3(1.0), vec3(0.73, 0.645, 0.58), gRock * 0.94);
    // K115/K111: Weg kuehl, aber gedaempft; nasse Wegflaeche dunkel.
    col = mix(col, col * vec3(1.00, 1.08, 1.16), gPath * 0.92);
    float colL = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(col, vec3(colL) * vec3(0.92, 0.99, 1.08), gPath * 0.14);
    float relief = mix(0.78, 1.18, smoothstep(0.04, 0.86, h));
    relief = mix(relief, mix(0.86, 1.08, smoothstep(0.04, 0.86, h)), matte * 0.75);
    col *= relief;
    float low = 1.0 - smoothstep(0.10, 0.40, h);
    float puddleN = fract(wp.x * 0.23 + wp.y * 0.19);
    float puddleTh = mix(0.76, 0.58, gPath);
    float puddle = smoothstep(puddleTh, puddleTh + 0.21, gWetMask * 0.70 + low * 0.50 + puddleN * 0.14);
    puddle *= 1.0 - 0.85 * matte;
    float wet = clamp(gWetMask * 0.55 * uGroundWet, 0.0, 1.0) * (1.0 - 0.65 * matte);
    col *= mix(1.0, 0.80, wet * 0.6);
    float pathWet = gPath * clamp(gWetMask * 0.90 + 0.35 * cloud, 0.0, 1.0);
    col *= mix(1.0, 0.80, pathWet * 0.72);
    col = mix(col, col * vec3(0.17, 0.19, 0.21), puddle * 0.92);
    col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, mix(0.70, 0.50, matte));
    float lantD = distance(wp, uLanternPos.xz);
    col *= 0.88 * (1.0 + 0.16 * (1.0 - smoothstep(0.0, 6.5, lantD)));
    albedo = col * uGroundGain;
    vec2 nx = nrh.rg * 2.0 - 1.0;
    vec3 nT = vec3(nx.x, sqrt(max(0.05, 1.0 - dot(nx, nx))), nx.y);
    float ns = 0.9;
    vec3 nW = normalize(vec3(nT.x * ns, max(0.15, nT.y), nT.z * ns));
    N = normalize(mix(nW, vec3(0.0, 1.0, 0.0), puddle * 0.92));
    float rghBase = clamp(nrh.b, 0.08, 0.95);
    rough = mix(rghBase, 0.16, wet * 0.35);
    rough = mix(rough, 0.88, clamp(gRock * 0.92 + gMoss * 0.85, 0.0, 1.0));
    rough = mix(rough, 0.80, gPath * 0.70);
    rough = mix(rough, 0.45, puddle * 0.94);
  } else {
    float cloud0 = 0.5 + 0.5 * sin(wp.x * 0.17 + sin(wp.y * 0.13) * 2.1)
                 * sin(wp.y * 0.19 + sin(wp.x * 0.11) * 1.7);
    albedo = mix(vec3(0.09, 0.075, 0.06), vec3(0.19, 0.15, 0.11), cloud0) * uGroundGain;
  }
  // Dynamische Laterne (K102: decay 1, distance 16, Frostbite-Fenster).
  highp vec3 Ld = uLanternPos - vWorld;
  highp float d2 = dot(Ld, Ld);
  float invD = inversesqrt(max(d2, 1e-6));
  float d = d2 * invD;
  float ndlL = max(dot(N, vec3(Ld) * invD), 0.0);
  float att = (uLanternDecay == 1.0) ? invD : 1.0 / max(pow(d, uLanternDecay), 0.01);
  if (uLanternDistance > 0.0) {
    float rr = d / uLanternDistance;
    float rr2 = rr * rr;
    float w = clamp(1.0 - rr2 * rr2, 0.0, 1.0);
    att *= w * w;
  }
  vec3 lantern = uLanternColor * uLanternIntensity * att * ndlL / 3.14159265 * 0.80;
  vec3 outCol = albedo * (light + lantern);
  // K115/K140: Rauheit/Glanz aus der NRH-Karte; nur feuchte Mulden/Pfuetzen
  // spiegeln kuehl, Gras/Grabfeld bleiben matt (kein silberner Schleier).
  highp vec3 toCam = uCamPos - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 1e-3);
  float ndv = max(dot(N, V), 0.0);
  float graze = 1.0 - ndv;
  float graze2 = graze * graze;
  float fres = 0.04 + 0.96 * graze2 * graze2 * graze;
  float gloss = 1.0 - rough;
  outCol += vec3(0.16, 0.21, 0.30) * (fres * gloss * gloss * 1.4);
  // K102-Bodenkreis wie PC-Boden (K111-Merge: 10 m/0,135, lokale Insel).
  float lfD = distance(wp, uLanternPos.xz);
  float lfF = 1.0 - smoothstep(0.0, 10.0, lfD);
  outCol += vec3(0.101, 0.034, 0.00945) * lfF;
  outCol = min(outCol, vec3(1.55));
  // Distanznebel wie der PC-Boden (scene.fog, lineare Farbe, near/far).
  outCol = mix(outCol, uFog, smoothstep(uFogNear, uFogFar, dist));
  float l77 = dot(outCol, vec3(0.2126, 0.7152, 0.0722));
  outCol = mix(vec3(l77), outCol, 1.22);
  gl_FragColor = vec4(max(outCol, vec3(0.0)), 1.0);
}
`;

const STONE_VERT = /* glsl */ `
#include <common>
#ifdef USE_INSTANCING
attribute float instanceFade;
#endif
varying vec3 vK77World;
varying vec3 vK77Normal;
varying vec2 vK77Uv;
varying float vK77Fade;
void main() {
  #include <begin_vertex>
  #ifdef USE_INSTANCING
    vK77Fade = instanceFade;
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    mat3 nm = mat3(modelMatrix) * mat3(instanceMatrix);
  #else
    vK77Fade = 1.0;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    mat3 nm = mat3(modelMatrix);
  #endif
  vK77World = wp.xyz;
  vK77Normal = normalize(nm * normal);
  vK77Uv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const STONE_FRAG = /* glsl */ `
precision mediump float;
#include <common>
#include <alphahash_pars_fragment>
varying vec3 vK77World;
varying vec3 vK77Normal;
varying vec2 vK77Uv;
varying float vK77Fade;
uniform sampler2D uMap;
uniform float uHasMap;
uniform vec3 uBaseColor;
uniform sampler2D uBakeOcc;
uniform vec4 uBakeRect;
uniform vec3 uLightDir;
uniform vec3 uCamPos;
uniform vec3 uLanternPos;
uniform vec3 uLanternColor;
uniform float uLanternIntensity;
uniform float uLanternDistance;
uniform float uLanternDecay;
uniform vec3 uAmbientColor;
uniform vec3 uMoonColor;
uniform float uMoonScale;
uniform vec3 uFog;
uniform float uFogNear;
uniform float uFogFar;
void main() {
  vec2 span = max(uBakeRect.zw - uBakeRect.xy, vec2(1e-4));
  vec2 uvB = clamp((vK77World.xz - uBakeRect.xy) / span, 0.0, 1.0);
  vec2 occ = texture2D(uBakeOcc, uvB).rg;
  float ao = occ.r, vis = occ.g;
  vec3 tex = texture2D(uMap, vK77Uv).rgb;
  vec3 albedo = uBaseColor * mix(vec3(1.0), tex, uHasMap);
  vec3 N = normalize(vK77Normal);
  float ndl = max(dot(N, normalize(uLightDir)), 0.0);
  vec3 staticL = uAmbientColor * 1.15 * mix(0.80, 1.0, ao) + uMoonColor * uMoonScale * ndl * vis;
  vec3 Ld = uLanternPos - vK77World;
  float d2 = dot(Ld, Ld);
  float d = sqrt(d2);
  float ndlL = max(dot(N, Ld / max(d, 1e-3)), 0.0);
  float att = 1.0 / max(pow(d, uLanternDecay), 0.01);
  if (uLanternDistance > 0.0) {
    float rr = d / uLanternDistance;
    float w = clamp(1.0 - rr * rr * rr * rr, 0.0, 1.0);
    att *= w * w;
  }
  vec3 lantern = uLanternColor * uLanternIntensity * att * ndlL / 3.14159265 * 0.80;
  vec3 outCol = albedo * (staticL + lantern);
  float dist = length(vK77World - uCamPos);
  outCol = mix(outCol, uFog, smoothstep(uFogNear, uFogFar, dist));
  float l77 = dot(outCol, vec3(0.2126, 0.7152, 0.0722));
  outCol = mix(vec3(l77), outCol, 1.22);
  vec4 diffuseColor = vec4(max(outCol, vec3(0.0)), vK77Fade);
  // K55: Dither nur waehrend des Ausblendens rechnen (spart den Hash fuer
  // den sichtbaren Normalfall und erhaelt den K77-Bildzeitgewinn).
  if (vK77Fade < 0.999) {
    #include <alphahash_fragment>
  }
  gl_FragColor = diffuseColor;
}
`;

function makeBakeTexture(data: Uint8Array, size: number, srgb: boolean, mips = true): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips;
  t.needsUpdate = true;
  return t;
}

async function loadDownsampled(url: string, size: number): Promise<Uint8ClampedArray | null> {
  if (typeof document === "undefined" || typeof fetch === "undefined") return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    // Direkt beim Dekodieren herunterskalieren: die 2048er Quellkarten
    // muessen nicht erst als volles 16-MB-Bitmap entstehen (K140).
    let bmp: ImageBitmap;
    try {
      bmp = await createImageBitmap(blob, {
        resizeWidth: size, resizeHeight: size, resizeQuality: "high",
      });
    } catch {
      bmp = await createImageBitmap(blob);
    }
    const cv = document.createElement("canvas");
    cv.width = size; cv.height = size;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, size, size);
    (bmp as ImageBitmap).close?.();
    return ctx.getImageData(0, 0, size, size).data;
  } catch {
    return null;
  }
}

const SHADOW_CASTER_RE = /mauer|bruchstein|baum|statue|kapelle|gruft|mausoleum|denkmal|eiche|tor/i;

function collectOccluders(scene: THREE.Scene, rect: ProbeRect): OccluderBox[] {
  const out: OccluderBox[] = [];
  const props = scene.getObjectByName("props");
  if (!props) return out;
  const scatter = props.getObjectByName("ort-scatter");
  const mat = new THREE.Matrix4();
  const inst = new THREE.Matrix4();
  const world = new THREE.Matrix4();
  const box = new THREE.Box3();
  const tmp = new THREE.Vector3();
  const pushBox = (mesh: THREE.Object3D, geoBox: THREE.Box3, worldM: THREE.Matrix4, name: string): void => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let c = 0; c < 8; c++) {
      tmp.set(c & 1 ? geoBox.max.x : geoBox.min.x, c & 2 ? geoBox.max.y : geoBox.min.y, c & 4 ? geoBox.max.z : geoBox.min.z);
      tmp.applyMatrix4(worldM);
      if (tmp.x < minX) minX = tmp.x; if (tmp.x > maxX) maxX = tmp.x;
      if (tmp.y < minY) minY = tmp.y; if (tmp.y > maxY) maxY = tmp.y;
      if (tmp.z < minZ) minZ = tmp.z; if (tmp.z > maxZ) maxZ = tmp.z;
    }
    const h = maxY - minY;
    if (maxX < rect.minX - 4 || minX > rect.maxX + 4) return;
    if (maxZ < rect.minZ - 4 || minZ > rect.maxZ + 4) return;
    out.push({
      minX, maxX, minY, maxY, minZ, maxZ,
      castsShadow: h >= 2.0 || SHADOW_CASTER_RE.test(name),
    });
  };
  props.updateWorldMatrix(true, true);
  props.traverse((o) => {
    if (scatter && scatter === o) return;
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.isMesh) return;
    if (scatter && isDescendant(mesh, scatter)) return;
    const geo = mesh.geometry as THREE.BufferGeometry;
    if (!geo) return;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const gb = geo.boundingBox;
    if (!gb) return;
    const name = mesh.name || "";
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
      const im = mesh as THREE.InstancedMesh;
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, inst);
        world.multiplyMatrices(im.matrixWorld, inst);
        pushBox(mesh, gb, world, name);
      }
    } else {
      world.copy(mesh.matrixWorld);
      pushBox(mesh, gb, world, name);
    }
  });
  return out;
}

function isDescendant(o: THREE.Object3D, parent: THREE.Object3D): boolean {
  let p = o.parent;
  while (p) { if (p === parent) return true; p = p.parent; }
  return false;
}

/** Sorgt dafuer, dass ein InstancedMesh fuer den K77-Stein-Shader ein
 *  eigenes `instanceFade`-Attribut hat (Standard 1 = sichtbar). Mit
 *  `forceNew` wird eine eigene Geometrie-Huelle erzeugt, auch wenn die
 *  Quellgeometrie schon ein Attribut traegt (geteilte OrtField-Geometrie). */
export function ensureStoneInstanceFade(
  geo: THREE.BufferGeometry,
  count: number,
  forceNew = false,
): THREE.BufferGeometry {
  if (!forceNew && geo.getAttribute("instanceFade")) return geo;
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) {
    if (name === "instanceFade") continue;
    g.setAttribute(name, a as THREE.BufferAttribute);
  }
  if (geo.index) g.setIndex(geo.index);
  g.drawRange.start = geo.drawRange.start;
  g.drawRange.count = geo.drawRange.count;
  if (!geo.boundingBox) geo.computeBoundingBox();
  g.boundingBox = geo.boundingBox ? geo.boundingBox.clone() : null;
  g.boundingSphere = geo.boundingSphere ? geo.boundingSphere.clone() : null;
  const attr = new THREE.InstancedBufferAttribute(new Float32Array(count).fill(1), 1);
  attr.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("instanceFade", attr);
  return g;
}

interface StoneBinding {
  mesh: THREE.Mesh;
  baseMat: THREE.ShaderMaterial;
}

export interface BakedCorner {
  update(lanternIntensity: number, lanternDistance?: number, lanternDecay?: number): void;
  readonly occluderCount: number;
  readonly probeMeshes: number;
  readonly groundProbeTriangles: number;
  readonly bakedBytes: number;
}

function splitGeometryByRect(
  geo: THREE.BufferGeometry,
  rect: ProbeRect,
): { inside: THREE.BufferGeometry; outside: THREE.BufferGeometry; insideTris: number; outsideTris: number } {
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const uv = geo.getAttribute("uv");
  const idx = geo.getIndex();
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const inPos: number[] = [], outPos: number[] = [], outNor: number[] = [], outUv: number[] = [];
  const inIdx: number[] = [], outIdx: number[] = [];
  let insideTris = 0, outsideTris = 0;
  const vi = (k: number) => (idx ? idx.getX(k) : k);
  for (let t = 0; t < triCount; t++) {
    const a = vi(t * 3), b = vi(t * 3 + 1), c = vi(t * 3 + 2);
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const inside = cx >= rect.minX && cx <= rect.maxX && cz >= rect.minZ && cz <= rect.maxZ;
    const dstPos = inside ? inPos : outPos;
    const dstIdx = inside ? inIdx : outIdx;
    const base = dstPos.length / 3;
    for (const v of [a, b, c]) {
      dstPos.push(pos.getX(v), pos.getY(v), pos.getZ(v));
      if (!inside) {
        if (nor) outNor.push(nor.getX(v), nor.getY(v), nor.getZ(v));
        if (uv) outUv.push(uv.getX(v), uv.getY(v));
      }
    }
    dstIdx.push(base, base + 1, base + 2);
    if (inside) insideTris++; else outsideTris++;
  }
  const mk = (p: number[], i: number[], n: number[], u: number[]): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    if (n.length) g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
    if (u.length) g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
    g.setIndex(i);
    return g;
  };
  return {
    inside: mk(inPos, inIdx, [], []),
    outside: mk(outPos, outIdx, outNor, outUv),
    insideTris, outsideTris,
  };
}

/** Installiert die gebackene Probeecke im Tablet-Profil (idempotent, warten
 *  auf geladene Bodenkarten/Requisiten). */
export function installBakedCorner(scene: THREE.Scene, moonDir: readonly [number, number, number]): BakedCorner | null {
  if (typeof document === "undefined") return null;
  if (typeof location !== "undefined" && new URLSearchParams(location.search).get("k77") !== "1") return null;
  const terrain = scene.getObjectByName("ort-terrain") as THREE.Mesh | undefined;
  if (!terrain) return null;
  const mat = terrain.material as THREE.ShaderMaterial;
  const tu = mat?.userData?.groundUniforms as Record<string, { value: any }> | undefined;
  if (!tu || !tu.uGroundDetail || tu.uGroundDetail.value < 0.5) return null;
  const maskTex = tu.uGroundMask?.value as THREE.DataTexture | undefined;
  const maskData = maskTex?.image?.data as Uint8Array | undefined;
  const maskSize = maskTex?.image?.width as number | undefined;
  if (!maskData || !maskSize) return null;
  const props = scene.getObjectByName("props");
  if (!props) return null;
  let hasReal = false, hasFallback = false;
  props.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    if (o.name.startsWith("ort-prop-")) hasReal = true;
    if (o.name.startsWith("ort-ph-")) hasFallback = true;
  });
  if (!hasReal && !hasFallback) return null;
  // Ohne echte Modelle etwas laenger warten (Manifest kann noch laden).
  if (!hasReal && fallbackWaitFrames < 90) { fallbackWaitFrames++; return null; }

  const rect = K140_RECT;
  const lightDir: readonly [number, number, number] = moonDir;
  const uniforms = {
    ...tu,
    uBakeLight: { value: null as THREE.Texture | null },
    uBakeOcc: { value: null as THREE.Texture | null },
    uBakeRect: { value: new THREE.Vector4(rect.minX, rect.minZ, rect.maxX, rect.maxZ) },
    uLanternColor: { value: new THREE.Vector3(...K77_LIGHT_RIG.lanternColor) },
    uLanternIntensity: { value: 11 },
    uLanternDistance: { value: 16 },
    uLanternDecay: { value: 1 },
    uAmbientColor: { value: new THREE.Vector3(...K77_LIGHT_RIG.ambient) },
    uMoonColor: { value: new THREE.Vector3(...K77_LIGHT_RIG.moon) },
    uMoonScale: { value: K77_LIGHT_RIG.moonScale },
    uFog: { value: new THREE.Vector3() },
    uFogNear: { value: 12 },
    uFogFar: { value: 44 },
  };

  // Boden-Geometrie teilen: Ecke bekommt gebackenes Material, Rest bleibt alt.
  const originalGeo = terrain.geometry as THREE.BufferGeometry;
  const split = splitGeometryByRect(originalGeo, rect);
  terrain.geometry = split.outside;
  if (split.outsideTris === 0) terrain.visible = false;
  const probeMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: GROUND_VERT,
    fragmentShader: PROBE_GROUND_FRAG,
    fog: false,
  });
  probeMat.name = "k77-probe-ground";
  probeMat.userData.k77Probe = true;
  const probeMesh = new THREE.Mesh(split.inside, probeMat);
  probeMesh.name = "ort-terrain-k77";
  probeMesh.frustumCulled = false;
  probeMesh.visible = false;
  terrain.parent?.add(probeMesh);

  const state: {
    installed: boolean;
    occluderCount: number;
    probeMeshes: number;
    groundProbeTriangles: number;
    bakedBytes: number;
    stones: StoneBinding[];
    pending: boolean;
  } = {
    installed: false,
    occluderCount: 0,
    probeMeshes: 0,
    groundProbeTriangles: split.insideTris,
    bakedBytes: 0,
    stones: [],
    pending: true,
  };

  // Steine/Mauern der Ecke auf guenstiges Material umstellen.
  const stoneMeshes: THREE.Mesh[] = [];
  const processed = new WeakSet<THREE.Object3D>();
  const patchStones = (): void => {
    const scatter = props.getObjectByName("ort-scatter");
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    white.needsUpdate = true;
    const matCache = new Map<THREE.Material, THREE.ShaderMaterial>();
    const makeStoneMat = (src: THREE.Material): THREE.ShaderMaterial => {
      let m = matCache.get(src);
      if (m) return m;
      const std = src as THREE.MeshStandardMaterial;
      const map = std.map ?? null;
      const su = {
        ...tu,
        uMap: { value: map ?? white },
        uHasMap: { value: map ? 1 : 0 },
        uBaseColor: { value: std.color ? std.color.clone() : new THREE.Color(1, 1, 1) },
        uBakeOcc: uniforms.uBakeOcc,
        uBakeRect: uniforms.uBakeRect,
        uLanternColor: uniforms.uLanternColor,
        uLanternIntensity: uniforms.uLanternIntensity,
        uLanternDistance: uniforms.uLanternDistance,
        uLanternDecay: uniforms.uLanternDecay,
        uAmbientColor: uniforms.uAmbientColor,
        uMoonColor: uniforms.uMoonColor,
        uMoonScale: uniforms.uMoonScale,
        uFog: uniforms.uFog,
        uFogNear: uniforms.uFogNear,
        uFogFar: uniforms.uFogFar,
      };
      m = new THREE.ShaderMaterial({
        uniforms: su,
        vertexShader: STONE_VERT,
        fragmentShader: STONE_FRAG,
        fog: false,
        side: std.side ?? THREE.FrontSide,
      });
      m.name = `k77-stone-${src.name || "mat"}`;
      m.userData.k77Probe = true;
      // K55: der Stein-Shader liest instanceFade selbst und blendet per
      // Alpha-Hash; foregroundFade darf ihn deshalb nicht noch einmal patchen.
      m.userData.lfFadeNative = true;
      m.alphaHash = true;
      m.transparent = false;
      m.depthWrite = true;
      // K8 (verdeckung.ts) klont/flickt Instanced-Materialien nur, wenn der
      // Cache-Key nicht schon Fade nativ kann; sonst kollidiert sein
      // `attribute float instanceFade` mit STONE_VERT (Shader-Fehler).
      m.customProgramCacheKey = () => "lf-foreground-fade-instanced-k77";
      matCache.set(src, m);
      return m;
    };
    const instM = new THREE.Matrix4();
    const worldM = new THREE.Matrix4();
    const zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
    const tmpP = new THREE.Vector3();
    const meshList: THREE.InstancedMesh[] = [];
    props.traverse((o) => {
      if (scatter && (o === scatter || isDescendant(o, scatter))) return;
      const im = o as THREE.InstancedMesh;
      if (!im.isInstancedMesh) return;
      if (processed.has(im)) return;
      meshList.push(im);
    });
    for (const im of meshList) {
      processed.add(im);
      if (Array.isArray(im.material)) continue;
      const probeIdx: number[] = [];
      const restIdx: number[] = [];
      im.updateWorldMatrix(true, false);
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, instM);
        worldM.multiplyMatrices(im.matrixWorld, instM);
        tmpP.setFromMatrixPosition(worldM);
        if (tmpP.x >= rect.minX && tmpP.x <= rect.maxX && tmpP.z >= rect.minZ && tmpP.z <= rect.maxZ) probeIdx.push(i);
        else restIdx.push(i);
      }
      if (probeIdx.length === 0) continue;
      // K55/K140: Auf dem Tablet sind die statischen Requisiten je Modell
      // gemergt; OrtField setzt dort userData.foregroundFade nicht. Hier
      // markieren, damit foregroundFade sie vor Mira weiter ausblendet.
      im.userData.foregroundFade = true;
      const baseMat = makeStoneMat(im.material as THREE.Material);
      if (restIdx.length === 0) {
        // Eigenes instanceFade-Attribut sicherstellen (K55-Attribut bleibt
        // erhalten, sonst Geometrie-Huelle mit Standard 1 anlegen).
        const geo = ensureStoneInstanceFade(im.geometry, im.count, false);
        if (geo !== im.geometry) im.geometry = geo;
        im.material = baseMat;
        state.stones.push({ mesh: im, baseMat });
        continue;
      }
      // Neue -k77-Meshes brauchen eine eigene Geometrie-Huelle mit eigenem
      // instanceFade-Attribut (die Quellgeometrie teilt sonst die Werte).
      const probeGeo = ensureStoneInstanceFade(im.geometry, probeIdx.length, true);
      const probeMeshIm = new THREE.InstancedMesh(probeGeo, baseMat, probeIdx.length);
      probeMeshIm.name = `${im.name}-k77`;
      probeMeshIm.castShadow = false;
      probeMeshIm.receiveShadow = false;
      probeMeshIm.frustumCulled = false;
      probeMeshIm.userData.foregroundFade = true;
      for (let k = 0; k < probeIdx.length; k++) {
        im.getMatrixAt(probeIdx[k], instM);
        probeMeshIm.setMatrixAt(k, instM);
      }
      probeMeshIm.instanceMatrix.needsUpdate = true;
      im.parent?.add(probeMeshIm);
      // Original-Instanzen in der Ecke auf Skalierung 0 setzen statt die
      // Indizes umzusortieren: die K55-Fade-Liste bleibt indexgleich.
      for (const idx of probeIdx) im.setMatrixAt(idx, zeroM);
      im.instanceMatrix.needsUpdate = true;
      state.stones.push({ mesh: probeMeshIm, baseMat });
      state.probeMeshes++;
    }
  };

  // Texturen/Bake asynchron fertigstellen (fetch der Scan-Karten).
  const finish = async (): Promise<void> => {
    const tBake = performance.now();
    const nrh = await loadDownsampled("/v2/kamera/moor_nrh-256.png", K77_TILE_COLOR_SIZE);
    if (!nrh) {
      console.warn("[k77] Probeecke: Scan-Karten nicht lesbar, Bake uebersprungen");
      // Boden-Original wiederherstellen.
      terrain.geometry = originalGeo;
      terrain.visible = true;
      probeMesh.parent?.remove(probeMesh);
      state.pending = false;
      return;
    }
    const tLoad = performance.now();
    const tOcc0 = performance.now();
    const occluders = collectOccluders(scene, rect);
    state.occluderCount = occluders.length;
    const occ = bakeCornerOcc(occluders, { moonDir: lightDir, size: K140_OCC_SIZE, rect });
    const tOcc = performance.now();
    const light = bakeCornerLight({
      occ, nrh, nrhSize: K77_TILE_COLOR_SIZE, mask: maskData, maskSize, size: K140_LIGHT_SIZE, rect, moonDir: lightDir,
    });
    const tLight = performance.now();
    const occData = bakeCornerOccTexture(occ);
    uniforms.uBakeLight.value = makeBakeTexture(light, K140_LIGHT_SIZE, true, false);
    uniforms.uBakeOcc.value = makeBakeTexture(occData, K140_OCC_SIZE, false);
    state.bakedBytes = light.length + occData.length;
    patchStones();
    probeMesh.visible = true;
    state.installed = true;
    state.pending = false;
  };
  void finish();

  const syncClone = (binding: StoneBinding): void => {
    const cur = binding.mesh.material as THREE.ShaderMaterial;
    if (cur === binding.baseMat) return;
    if (cur?.uniforms) {
      for (const [k, u] of Object.entries(binding.baseMat.uniforms)) {
        if (k in cur.uniforms) cur.uniforms[k] = u;
      }
    }
  };

  const syncFog = (): void => {
    const fog = scene.fog as THREE.Fog | null;
    if (!fog) return;
    const c = fog.color;
    uniforms.uFog.value.set(c.r, c.g, c.b);
    uniforms.uFogNear.value = fog.near;
    uniforms.uFogFar.value = fog.far;
  };
  syncFog();

  return {
    get occluderCount() { return state.occluderCount; },
    get probeMeshes() { return state.probeMeshes; },
    get groundProbeTriangles() { return state.groundProbeTriangles; },
    get bakedBytes() { return state.bakedBytes; },
    update(lanternIntensity: number, lanternDistance = 16, lanternDecay = 1): void {
      syncFog();
      uniforms.uLanternIntensity.value = lanternIntensity;
      uniforms.uLanternDistance.value = lanternDistance;
      uniforms.uLanternDecay.value = lanternDecay;
      for (const s of state.stones) {
        syncClone(s);
        if (s.mesh.material === s.baseMat) {
          s.baseMat.uniforms.uLanternIntensity.value = lanternIntensity;
          s.baseMat.uniforms.uLanternDistance.value = lanternDistance;
          s.baseMat.uniforms.uLanternDecay.value = lanternDecay;
        }
      }
    },
  };
}

let fallbackWaitFrames = 0;

/** Test-/Diagnose-Reset (nur fuer Node-Tests). */
export function resetK77InstallState(): void { fallbackWaitFrames = 0; }
