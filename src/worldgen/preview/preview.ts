/**
 * v2-Worldgen-Preview (K1 Boden): rendert den Generator-Prototyp headless per rohem WebGL2.
 * 3×3 Chunks (96×96 m) als Höhen-Mesh mit Splat-Texturierung (6 Untergrund-Kacheln,
 * 128 Texel/m, Übergangs-Gewichte im Vertex, Leitfaden §7.1) + Wasser + Requisiten
 * beider Sets als instanzierte Platzhalter + Detail-Streuung (Grasbüschel, Kiesel, Laub).
 * Toon-Licht 3 Stufen (Leitfaden §6.2), Distanznebel, 640×360 ganzzahlig ×2 (nearest);
 * ?res=native rendert in der Fenster-Auflösung (Dom 21:45Z: native, Fallback-Skalen).
 * Kontinuierlicher Renderloop mit uTime (Grundlage für K2/K3-Animation).
 * Kein three, kein phaser — nur Browser-WebGL2.
 */

import { PAL } from "../../palette";
import { fbm } from "../noise";
import {
  CELL_CLIFF,
  CELL_ROCK,
  CELL_WATER,
  CELL_WALKABLE,
  CHUNK_SIZE,
  GRID,
  generateChunks,
} from "../terrain";
import { placeProps } from "../props";
import { MOOR_SET } from "../../../assets/world/moor-set";
import { RUINS_SET } from "../../../assets/world/ruins-set";
import { MOOR_DETAILS, placeDetails, type DetailInstance } from "../../../assets/world/detail-set";
import {
  GROUND_LAYERS,
  GROUND_TILE_PX,
  makeGroundTiles,
  makeSpriteAtlas,
  makePropTiles,
  PROP_LAYERS,
  PROP_TILE_PX,
  SPRITE_COUNT,
  SPRITE_GLOW,
} from "./textures";

// --- Mini-Mathe (Spalten-major, wie WebGL es will) ---------------------------

function perspective(fovY: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovY / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

function lookAt(eye: number[], target: number[], up: number[]): Float32Array {
  const z = norm3(sub3(eye, target));
  const x = norm3(cross3(up, z));
  const y = cross3(z, x);
  const out = new Float32Array(16);
  out[0] = x[0]; out[4] = x[1]; out[8] = x[2];
  out[1] = y[0]; out[5] = y[1]; out[9] = y[2];
  out[2] = z[0]; out[6] = z[1]; out[10] = z[2];
  out[12] = -dot3(x, eye);
  out[13] = -dot3(y, eye);
  out[14] = -dot3(z, eye);
  out[15] = 1;
  return out;
}

function mul4(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

const sub3 = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function norm3(v: number[]): number[] {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function palF(i: number): [number, number, number] {
  return [((PAL[i] >> 16) & 255) / 255, ((PAL[i] >> 8) & 255) / 255, (PAL[i] & 255) / 255];
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

// --- Welt aufbauen ------------------------------------------------------------

const SEED = 1234;
const CHUNKS = 3;
const field = generateChunks(0, 0, CHUNKS, CHUNKS, SEED);
const worldM = CHUNKS * CHUNK_SIZE;

// Höhen-Mesh: 2 Dreiecke je Zelle; je Vertex Splat-Gewichte + Groß-Tönung.
interface MeshData {
  pos: Float32Array;
  count: number;
  tris: number;
  stride: number; // floats je Vertex
}

// Splat-Gewichte je Vertex: [Silt, Schlamm, Moos, Gras, Stein, Wurzeln].
function splatWeights(h: number, cls: number, wx: number, wy: number): number[] {
  if (cls === CELL_WATER) return [1, 0, 0, 0, 0, 0];
  if (cls === CELL_CLIFF || cls === CELL_ROCK) return [0, 0, 0, 0, 1, 0];
  // Großräumige Flecken (Feld-Verhältnisse, deterministisch über Weltkoords).
  const mistPatch = fbm(wx * 0.055, wy * 0.055, SEED ^ 0x5eed1, 3);
  const fine = fbm(wx * 0.13, wy * 0.13, SEED ^ 0x77aa, 2);
  // Schlamm: Uferstreifen + eingestreute Pfützen-Senken landeinwärts.
  let mud = 1 - smoothstep(0.04, 0.16, h);
  const puddle = smoothstep(0.66, 0.78, mistPatch) * (1 - smoothstep(0.22, 0.4, h)) * 0.9;
  mud = Math.max(mud, puddle);
  // Gras: trockenere, höher gelegene, feingerasterte Flecken.
  const grass = smoothstep(0.5, 0.72, fine + (h - 0.18) * 0.6) * (1 - mud);
  // Wurzeln/Torf: feuchte Senken, nicht direkt am Ufer.
  const roots = smoothstep(0.62, 0.8, mistPatch) * clamp01((0.28 - h) / 0.22) * (1 - mud);
  let moss = Math.max(0, 1 - mud - grass - roots);
  const w = [0, mud, moss, grass, 0, roots];
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  return w.map((x) => x / sum);
}

function buildTerrainMesh(): MeshData {
  const cells = CHUNKS * CHUNKS * CHUNK_SIZE * CHUNK_SIZE;
  const stride = 10; // pos(3) + w0(4) + w1(2) + tint(1)
  const pos = new Float32Array(cells * 6 * stride);
  let p = 0;
  const put = (x: number, y: number, z: number, cls: number) => {
    const w = splatWeights(y, cls, x, z);
    pos[p++] = x; pos[p++] = y; pos[p++] = z;
    pos[p++] = w[0]; pos[p++] = w[1]; pos[p++] = w[2]; pos[p++] = w[3];
    pos[p++] = w[4]; pos[p++] = w[5];
    pos[p++] = 0.88 + 0.22 * fbm(x * 0.02, z * 0.02, SEED ^ 0x1234, 2);
  };
  const heightAt = (cx: number, cy: number, gx: number, gy: number) =>
    field[cy * CHUNKS + cx].heights[gy * GRID + gx];
  const classAt = (cx: number, cy: number, x: number, y: number) =>
    field[cy * CHUNKS + cx].mask[y * CHUNK_SIZE + x];

  for (let cy = 0; cy < CHUNKS; cy++) {
    for (let cx = 0; cx < CHUNKS; cx++) {
      for (let y = 0; y < CHUNK_SIZE; y++) {
        for (let x = 0; x < CHUNK_SIZE; x++) {
          const cls = classAt(cx, cy, x, y);
          const h00 = heightAt(cx, cy, x, y);
          const h10 = heightAt(cx, cy, x + 1, y);
          const h01 = heightAt(cx, cy, x, y + 1);
          const h11 = heightAt(cx, cy, x + 1, y + 1);
          const wx = cx * CHUNK_SIZE + x;
          const wy = cy * CHUNK_SIZE + y;
          // Dreieck 1: (x,y) (x+1,y) (x,y+1) — Dreieck 2: (x+1,y) (x+1,y+1) (x,y+1)
          put(wx, h00, wy, cls);
          put(wx + 1, h10, wy, cls);
          put(wx, h01, wy + 1, cls);
          put(wx + 1, h10, wy, cls);
          put(wx + 1, h11, wy + 1, cls);
          put(wx, h01, wy + 1, cls);
        }
      }
    }
  }
  return { pos, count: cells * 6, tris: cells * 2, stride };
}

// Wasser: Höhen-Textur (für Tiefe/Schaum) + flache Ebene auf Höhe 0.
const FIELD_PX = CHUNKS * CHUNK_SIZE; // 96 × 96 Höhenpixel (1 m Raster)
function buildHeightTexData(): Uint8Array {
  const out = new Uint8Array(FIELD_PX * FIELD_PX);
  for (let gy = 0; gy < FIELD_PX; gy++) {
    for (let gx = 0; gx < FIELD_PX; gx++) {
      const cx = (gx / CHUNK_SIZE) | 0;
      const cy = (gy / CHUNK_SIZE) | 0;
      const c = field[cy * CHUNKS + cx];
      out[gy * FIELD_PX + gx] = Math.round(((c.heights[(gy % CHUNK_SIZE) * GRID + (gx % CHUNK_SIZE)] + 2) / 4.6) * 255);
    }
  }
  return out;
}
const HEIGHT_ENC = 4.6; // Höhe = r*4.6 - 2

function buildWaterQuad(): MeshData {
  const stride = 3;
  const pos = new Float32Array(6 * stride);
  let p = 0;
  const put = (x: number, z: number) => {
    pos[p++] = x; pos[p++] = 0.02; pos[p++] = z;
  };
  put(0, 0); put(worldM, 0); put(0, worldM);
  put(worldM, 0); put(worldM, worldM); put(0, worldM);
  return { pos, count: 6, tris: 2, stride };
}

// Requisiten beider Sets auf dem Feld (deterministisch, nur begehbare Maske).
const ALL_SETS = [MOOR_SET, RUINS_SET];
const instances = ALL_SETS.flatMap((set) => placeProps(field, SEED, set));

// Detail-Streuung (K1): Büschel aufrecht, Kiesel/Laub flach. Plus Schilf (K2).
const SPRITE_REED = 3; // Atlas-Index (textures.ts)
const details: DetailInstance[] = [...placeDetails(field, SEED, MOOR_DETAILS), ...makeReeds()];

/** Lokaler 32-Bit-Hash → [0, 1). */
function hashR(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Schilf an Ufer-Wasserzellen: WATER-Zelle mit begehbarem 8er-Nachbarn. */
function makeReeds(): DetailInstance[] {
  const out: DetailInstance[] = [];
  for (const c of field) {
    for (let y = 0; y < CHUNK_SIZE; y++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        if (c.mask[y * CHUNK_SIZE + x] !== CELL_WATER) continue;
        let shore = false;
        for (let dy = -1; dy <= 1 && !shore; dy++) {
          for (let dx = -1; dx <= 1 && !shore; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= CHUNK_SIZE || ny >= CHUNK_SIZE) continue;
            if (c.mask[ny * CHUNK_SIZE + nx] === CELL_WALKABLE) shore = true;
          }
        }
        if (!shore) continue;
        if (hashR(x, y, 777) < 0.5) continue; // ~50 % der Uferzellen
        const wx = c.cx * CHUNK_SIZE + x + 0.15 + 0.7 * hashR(x, y, 888);
        const wy = c.cy * CHUNK_SIZE + y + 0.15 + 0.7 * hashR(x, y, 999);
        const scale = 0.9 + 0.9 * hashR(x, y, 111);
        out.push({
          recipeId: "detail_reed",
          sprite: SPRITE_REED,
          upright: true,
          x: wx,
          y: wy,
          scale,
          rotDeg: 360 * hashR(x, y, 222),
        });
      }
    }
  }
  return out;
}

// Requisiten: Texturen je Typ + Ecken-Jitter (Ende der Klötze).
const EMISSIVE_TYPES = new Set(["moor_mushroom"]); // K3: Giftpilze glühen
function heightNearest(wx: number, wy: number): number {
  const cx = Math.min(CHUNKS - 1, Math.max(0, Math.floor(wx / CHUNK_SIZE)));
  const cy = Math.min(CHUNKS - 1, Math.max(0, Math.floor(wy / CHUNK_SIZE)));
  const c = field[cy * CHUNKS + cx];
  const gx = Math.min(GRID - 1, Math.max(0, Math.round(wx) - c.cx * CHUNK_SIZE));
  const gy = Math.min(GRID - 1, Math.max(0, Math.round(wy) - c.cy * CHUNK_SIZE));
  return c.heights[gy * GRID + gx];
}
const TYPE_TEX: Record<string, number> = {
  moor_stone: 0,
  moor_mushroom: 1,
  moor_bush: 2,
  ruin_wall: 3,
  ruin_fence: 4,
  ruin_grave: 5,
};
const TYPE_JITTER: Record<string, number> = {
  moor_stone: 1,
  moor_mushroom: 0.5,
  moor_bush: 1,
  ruin_wall: 0,
  ruin_fence: 0,
  ruin_grave: 0,
};
const TYPE_H: Record<string, number> = {};
for (const set of ALL_SETS) for (const r of set.props) TYPE_H[r.id] = r.heightM;

// Instanzdaten: x, Boden-h, z, Scale, Höhe, rotRad, TexLayer, Emissive, Jitter, 0.
function buildInstanceData(): Float32Array {
  const data = new Float32Array(instances.length * 10);
  let p = 0;
  for (const inst of instances) {
    const h = heightNearest(inst.x, inst.y);
    data[p++] = inst.x;
    data[p++] = h;
    data[p++] = inst.y;
    data[p++] = inst.scale;
    data[p++] = TYPE_H[inst.typeId] ?? 1;
    data[p++] = (inst.rotDeg * Math.PI) / 180;
    data[p++] = TYPE_TEX[inst.typeId] ?? 0;
    data[p++] = EMISSIVE_TYPES.has(inst.typeId) ? 1 : 0;
    data[p++] = TYPE_JITTER[inst.typeId] ?? 0;
    data[p++] = 0;
  }
  return data;
}

// Detail-Instanzdaten: x, Bodenhöhe, z, Breite, Höhe, Sprite, rotRad, Jitter-Phase.
function buildDetailData(list: DetailInstance[], upright: boolean): Float32Array {
  const rows: DetailInstance[] = list.filter((d) => d.upright === upright);
  const data = new Float32Array(rows.length * 8);
  const recipeBySprite = new Map(MOOR_DETAILS.details.map((r) => [r.sprite, r]));
  const sizeFallback: Record<number, [number, number]> = { [SPRITE_REED]: [0.7, 1.7] };
  let p = 0;
  for (const d of rows) {
    const r = recipeBySprite.get(d.sprite);
    const size = r ? r.sizeM : (sizeFallback[d.sprite] ?? [0.5, 0.5]);
    // Schilf steht auf der Wasserlinie (Seegrund läge zu tief).
    const h = d.sprite === SPRITE_REED ? -0.06 : heightNearest(d.x, d.y);
    data[p++] = d.x;
    data[p++] = h;
    data[p++] = d.y;
    data[p++] = size[0] * d.scale;
    data[p++] = size[1] * d.scale;
    data[p++] = d.sprite;
    data[p++] = (d.rotDeg * Math.PI) / 180;
    data[p++] = (d.x * 12.9898 + d.y * 78.233) % 6.283; // Phase für Wind (K3)
  }
  return data;
}

// Einheitswürfel (36 Verts, Normalen + Face-UVs) — Basis-Mesh für alle Typen.
function cubeGeometry(): { pos: Float32Array; nrm: Float32Array; uv: Float32Array } {
  const faces: [number[], number[], number[]][] = [
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], // +z
    [[0, 0, -1], [0, 1, 0], [1, 0, 0]], // -z
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], // +x
    [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], // -x
    [[0, 1, 0], [1, 0, 0], [0, 0, 1]], // +y
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]], // -y
  ];
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  for (const [n, u, v] of faces) {
    const quad = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    const idx = [0, 1, 2, 0, 2, 3];
    for (const i of idx) {
      const [a, b] = quad[i];
      pos.push(n[0] * 0.5 + u[0] * a + v[0] * b, n[1] * 0.5 + u[1] * a + v[1] * b, n[2] * 0.5 + u[2] * a + v[2] * b);
      nrm.push(n[0], n[1], n[2]);
      uv.push(a + 0.5, b + 0.5);
    }
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv) };
}

// --- GL Setup ------------------------------------------------------------------

const NATIVE = new URLSearchParams(location.search).get("res") === "native";
const canvas = document.getElementById("gl") as HTMLCanvasElement;
if (NATIVE) {
  canvas.width = 1280;
  canvas.height = 720;
}
const gl = canvas.getContext("webgl2", { antialias: false })!;
let rendererString = "unbekannt";
{
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  const vendor = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
  rendererString = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  document.getElementById("renderer")!.textContent = `${vendor} — ${rendererString}`;
  console.log("LF_RENDERER: " + rendererString);
}

function compile(vs: string, fs: string): WebGLProgram {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
  return p;
}

// Gemeinsamer Toon-Kopf (3 Stufen + Distanznebel + Nebelschwaden in Senken, §6.2).
const TOON_FS_BODY = `
uniform vec3 uLightDir;
uniform vec3 uCamPos;
uniform vec3 uFog;
uniform vec3 uMist;
uniform float uTime;
vec3 applyMist(vec3 col, vec3 world) {
  float dist = length(world - uCamPos);
  float fog = clamp(dist / 260.0, 0.0, 1.0);
  // Schwaden: langsam driftende Flecken, sammeln sich in Senken und über Wasser.
  float mistPatch = 0.5 + 0.5 * sin(world.x * 0.21 + uTime * 0.23) * sin(world.z * 0.17 - uTime * 0.19 + 2.0);
  float mist = clamp((0.5 - world.y) / 0.7, 0.0, 1.0) * mistPatch * 0.5;
  return mix(mix(col, uMist, mist), uFog, fog);
}
vec3 applyToon(vec3 albedo, vec3 n, vec3 world) {
  float d = dot(n, normalize(uLightDir));
  float ramp = d > 0.35 ? 1.0 : (d > 0.05 ? 0.72 : 0.45); // 3 Stufen
  return applyMist(albedo * ramp, world);
}`;

// Terrain: Splat aus 6 Kacheln des Texture-Arrays (Gewichte im Vertex, §7.1).
const VS_TERRAIN = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aW0;   // Silt, Schlamm, Moos, Gras
layout(location=2) in vec2 aW1;   // Stein, Wurzeln
layout(location=3) in float aTint;
uniform mat4 uViewProj;
out vec3 vWorld;
out vec4 vW0;
out vec2 vW1;
out float vTint;
void main() {
  vWorld = aPos;
  vW0 = aW0;
  vW1 = aW1;
  vTint = aTint;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const FS_TERRAIN = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 vWorld;
in vec4 vW0;
in vec2 vW1;
in float vTint;
uniform sampler2DArray uGround;
${TOON_FS_BODY}
out vec4 frag;
void main() {
  vec2 uv = vWorld.xz; // 1 Kachel = 1 m → 128 Texel/m
  vec3 albedo =
    texture(uGround, vec3(uv, 0.0)).rgb * vW0.x +
    texture(uGround, vec3(uv, 1.0)).rgb * vW0.y +
    texture(uGround, vec3(uv, 2.0)).rgb * vW0.z +
    texture(uGround, vec3(uv, 3.0)).rgb * vW0.w +
    texture(uGround, vec3(uv, 4.0)).rgb * vW1.x +
    texture(uGround, vec3(uv, 5.0)).rgb * vW1.y;
  // Ufer-Nässe: direkt über der Wasserlinie dunkler.
  float wet = clamp(1.0 - vWorld.y / 0.3, 0.0, 1.0) * 0.2;
  albedo *= 1.0 - wet;
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(n, vec3(0.0, 1.0, 0.0)) < 0.0) n = -n;
  frag = vec4(applyToon(albedo * vTint, n, vWorld), 1.0);
}`;

// Wasser (K2): animierte Pixel-Wellen, Schaumkante am Ufer, dunkle Tiefe, Glanz.
const VS_WATER = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
out vec3 vWorld;
void main() {
  vWorld = aPos;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const FS_WATER = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform vec3 uCamPos;
uniform vec3 uFog;
uniform vec3 uWaterCol;
uniform vec3 uDeepCol;
uniform vec3 uFoamCol;
uniform vec3 uMist;
uniform sampler2D uHeightTex;
uniform float uFieldSize;
uniform float uTime;
out vec4 frag;

float cellHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  // Geländehöhe unter dem Wasser → Tiefe + Uferkante (Leitfaden §7.1).
  float h = texture(uHeightTex, vWorld.xz / uFieldSize).r * ${HEIGHT_ENC.toFixed(2)} - 2.0;
  float depth = clamp(-h / 1.2, 0.0, 1.0);

  // Ein dominanter Wellenzug (diagonale Streifen, läuft auf das Ufer zu)
  // plus feiner Gekoppelte-Ripple-Anteil — harte 3-Ton-Stufen (Pixel-Look).
  float s1 = vWorld.x * 0.6 + vWorld.z * 0.8;
  float w1 = sin(s1 * 1.4 + uTime * 1.6);
  float w2 = sin(s1 * 3.1 - uTime * 2.3 + 1.3);
  float wave = w1 * 0.75 + w2 * 0.25;
  float band = wave > 0.45 ? 1.18 : (wave > -0.2 ? 1.0 : 0.84);
  vec3 col = uWaterCol * band;

  // Dunkle Tiefe (Senkgrund) + seicht durchscheinender Grund.
  col = mix(col, uDeepCol, smoothstep(0.15, 0.7, depth) * 0.65);
  col = mix(col, uDeepCol * 1.6, (1.0 - smoothstep(0.0, 0.25, depth)) * 0.1);

  // Schaumkante: schmaler, gekörnter Saum direkt an der Wasserlinie.
  float shoreEdge = smoothstep(-0.09, -0.015, h);
  float foamN = cellHash(floor(vWorld.xz * 8.0) + floor(uTime * 3.0) * 7.31);
  float foam = shoreEdge * (foamN > 0.55 ? 1.0 : 0.3);
  col = mix(col, uFoamCol, foam * 0.8);

  // Glanz: einzelne helle Funkelpixel (leichte Spiegelung, Stufe mittel/hoch).
  float sparkle = step(0.9965, cellHash(floor(vWorld.xz * 4.0) + floor(uTime * 2.0) * 13.7));
  col += uFoamCol * sparkle * smoothstep(0.2, 0.6, depth) * 0.9;

  float dist = length(vWorld - uCamPos);
  float fog = clamp(dist / 260.0, 0.0, 1.0);
  // Nebelschwaden sammeln sich über dem Wasser (K3, §6.2).
  float mistPatch = 0.5 + 0.5 * sin(vWorld.x * 0.21 + uTime * 0.23) * sin(vWorld.z * 0.17 - uTime * 0.19 + 2.0);
  float mist = mistPatch * 0.38;
  frag = vec4(mix(mix(col, uMist, mist), uFog, fog), 1.0);
}`;

// Requisiten: instanziert, Textur je Typ, Ecken-Jitter, Facetten-Toon, Emissive.
const VS_PROPS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=7) in vec2 aUv;
layout(location=2) in vec3 iBase;   // Weltposition (x, Bodenhöhe, z)
layout(location=3) in vec3 iSHR;    // Scale, Höhe (m), Rotation (rad)
layout(location=4) in float iLayer; // Textur-Schicht
layout(location=5) in float iEmis;  // 0 = matt, 1 = glühend
layout(location=6) in float iJit;   // 0 = gerade Kanten, > 0 = Fels-Jitter
uniform mat4 uViewProj;
out vec3 vWorld;
out vec2 vUv;
out float vLayer;
out float vEmis;
void main() {
  float s = iSHR.x * 0.8;      // Grundfläche ~ 0.8·Höhe
  float h = iSHR.y * iSHR.x;
  vec3 p = vec3(aPos.x * s, aPos.y * h + h * 0.5, aPos.z * s);
  if (iJit > 0.0) {
    // Deterministischer Ecken-Versatz pro Instanz → unregelmäßige Lumpen statt Würfel.
    float j1 = fract(sin(dot(floor(aPos * 2.0 + 0.5) + vec3(iBase.xz * 13.7, iJit * 7.7), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float j2 = fract(sin(dot(floor(aPos * 2.0 + 0.5) + vec3(iBase.xz * 91.3, iJit * 3.1), vec3(39.3468, 11.135, 57.123))) * 24634.6345);
    p.xz += (vec2(j1, j2) - 0.5) * 0.22 * s;
    p.y += (j2 - 0.5) * 0.18 * h;
  }
  float c = cos(iSHR.z);
  float sn = sin(iSHR.z);
  p = vec3(p.x * c - p.z * sn, p.y, p.x * sn + p.z * c) + iBase;
  vWorld = p;
  vUv = aUv;
  vLayer = iLayer;
  vEmis = iEmis;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const FS_PROPS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 vWorld;
in vec2 vUv;
in float vLayer;
in float vEmis;
uniform sampler2DArray uPropTex;
${TOON_FS_BODY}
out vec4 frag;
void main() {
  vec3 albedo = texture(uPropTex, vec3(vUv, vLayer)).rgb;
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(n, vec3(0.0, 1.0, 0.0)) < 0.0) n = -n; // Facettenlicht
  vec3 col = applyToon(albedo, n, vWorld);
  if (vEmis > 0.5) {
    // Glüh-Puls (Giftpilze): unabhängig vom Toon-Rampenlicht.
    float pulse = 0.45 + 0.55 * sin(uTime * 2.2 + vWorld.x * 0.7 + vWorld.z * 0.5);
    col = mix(col, vec3(1.0, 0.72, 0.3) * (0.6 + 0.6 * pulse), pulse * 0.85);
  }
  frag = vec4(col, 1.0);
}`;

// Detail-Sprites: aufrecht (Kamera-Billboard) oder flach auf dem Boden.
const VS_DETAIL = `#version 300 es
layout(location=0) in vec2 aCorner;  // x: -0.5..0.5, y: 0..1
layout(location=1) in vec4 iPos;     // x, Bodenhöhe, z, Breite
layout(location=2) in vec4 iMeta;    // Höhe, Sprite, rotRad, Wind-Phase
uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform float uTime;
uniform float uFlat;
out vec2 vUv;
out vec3 vWorld;
void main() {
  float w = iPos.w;
  float h = iMeta.x;
  vec3 base = vec3(iPos.x, iPos.y, iPos.z);
  vec3 p;
  if (uFlat > 0.5) {
    float c = cos(iMeta.z), sn = sin(iMeta.z);
    vec3 t = vec3(c, 0.0, sn);
    vec3 b = vec3(-sn, 0.0, c);
    p = base + (t * aCorner.x + b * (aCorner.y - 0.5)) * w;
  } else {
    // leichtes Wind-Schwanken oben (sparsam, K3-Vorbereitung)
    float sway = sin(uTime * 1.7 + iMeta.w) * 0.05 * aCorner.y;
    p = base + uCamRight * (aCorner.x * w + sway) + vec3(0.0, aCorner.y * h, 0.0);
  }
  vWorld = p;
  float su = (iMeta.y + aCorner.x + 0.5) / float(${SPRITE_COUNT});
  vUv = vec2(su, 1.0 - aCorner.y); // Atlas-Flip: oben im Quad = oben im Sprite
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const FS_DETAIL = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vWorld;
uniform sampler2D uAtlas;
uniform vec3 uCamPos;
uniform vec3 uFog;
uniform vec3 uMist;
uniform float uTime;
out vec4 frag;
void main() {
  vec4 c = texture(uAtlas, vUv);
  if (c.a < 0.5) discard;
  float dist = length(vWorld - uCamPos);
  float fog = clamp(dist / 260.0, 0.0, 1.0);
  float mistPatch = 0.5 + 0.5 * sin(vWorld.x * 0.21 + uTime * 0.23) * sin(vWorld.z * 0.17 - uTime * 0.19 + 2.0);
  float mist = clamp((0.5 - vWorld.y) / 0.7, 0.0, 1.0) * mistPatch * 0.5;
  frag = vec4(mix(mix(c.rgb, uMist, mist), uFog, fog), 1.0);
}`;

// Emissive-Sprites (K3): Glühwürmchen + Irrlichter, additive Blend, driftende Bahnen.
const VS_GLOW = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iPos;   // x, Basis-y, z, Größe
layout(location=2) in vec4 iMeta;  // Blink-Phase, Drift-Radius, Drift-Phase, Grundhöhe
uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform float uTime;
out vec2 vUv;
out float vAlpha;
out vec3 vWorld;
void main() {
  float blink = 0.5 + 0.5 * sin(uTime * 1.3 + iMeta.x * 6.283);
  float size = iPos.w * mix(0.45, 1.0, blink);
  vec3 p = vec3(iPos.x, iPos.y, iPos.z);
  p.x += sin(uTime * 0.37 + iMeta.z) * iMeta.y;
  p.z += cos(uTime * 0.29 + iMeta.z * 1.7) * iMeta.y;
  p.y += iMeta.w * 0.5 + sin(uTime * 0.8 + iMeta.z * 2.3) * 0.22;
  p += uCamRight * (aCorner.x * size) + vec3(0.0, aCorner.y * size, 0.0);
  vWorld = p;
  vUv = vec2((float(${SPRITE_GLOW}) + aCorner.x + 0.5) / float(${SPRITE_COUNT}), 1.0 - aCorner.y);
  vAlpha = mix(0.35, 1.0, blink);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const FS_GLOW = `#version 300 es
precision highp float;
in vec2 vUv;
in float vAlpha;
in vec3 vWorld;
uniform sampler2D uAtlas;
uniform vec3 uCamPos;
out vec4 frag;
void main() {
  vec4 c = texture(uAtlas, vUv);
  float dist = length(vWorld - uCamPos);
  float fog = clamp(dist / 260.0, 0.0, 1.0);
  float a = c.a * vAlpha * (1.0 - fog);
  if (a < 0.02) discard;
  frag = vec4(c.rgb * a, a); // premultipliziert, Additive-Blend
}`;

const progTerrain = compile(VS_TERRAIN, FS_TERRAIN);
const progWater = compile(VS_WATER, FS_WATER);
const progProps = compile(VS_PROPS, FS_PROPS);
const progDetailU = compile(VS_DETAIL, FS_DETAIL);
const progDetailF = compile(VS_DETAIL, FS_DETAIL);
const progGlow = compile(VS_GLOW, FS_GLOW);

const terrain = buildTerrainMesh();
const water = buildWaterQuad();
const instData = buildInstanceData();
const detailU = buildDetailData(details, true);
const detailF = buildDetailData(details, false);
const cube = cubeGeometry();

// Texturen hochladen.
const groundTex = gl.createTexture();
{
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, groundTex);
  gl.texImage3D(
    gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, GROUND_TILE_PX, GROUND_TILE_PX, GROUND_LAYERS,
    0, gl.RGBA, gl.UNSIGNED_BYTE, makeGroundTiles(),
  );
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
}
const atlas = makeSpriteAtlas();
const atlasTex = gl.createTexture();
{
  gl.bindTexture(gl.TEXTURE_2D, atlasTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, atlas.width, atlas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, atlas.data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}
const heightTex = gl.createTexture();
{
  gl.bindTexture(gl.TEXTURE_2D, heightTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, FIELD_PX, FIELD_PX, 0, gl.RED, gl.UNSIGNED_BYTE, buildHeightTexData());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); // Datentextur: gegen Höhen-Quantisierungs-Konturen
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}
const propTex = gl.createTexture();
{
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, propTex);
  gl.texImage3D(
    gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, PROP_TILE_PX, PROP_TILE_PX, PROP_LAYERS,
    0, gl.RGBA, gl.UNSIGNED_BYTE, makePropTiles(),
  );
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
}

function vbo(data: Float32Array): WebGLBuffer {
  const b = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return b;
}
const terrainVbo = vbo(terrain.pos);
const waterVbo = vbo(water.pos);
const cubePosVbo = vbo(cube.pos);
const cubeNrmVbo = vbo(cube.nrm);
const instVbo = vbo(instData);
const cubeUVbo = vbo(cube.uv);
const detailUVbo = vbo(detailU);
const detailFVbo = vbo(detailF);
const terrainVao = gl.createVertexArray()!;
const waterVao = gl.createVertexArray()!;
const propsVao = gl.createVertexArray()!;
const detailUVao = gl.createVertexArray()!;
const detailFVao = gl.createVertexArray()!;

// Terrain: pos(3) + w0(4) + w1(2) + tint(1), Stride 10 floats.
gl.bindVertexArray(terrainVao);
gl.bindBuffer(gl.ARRAY_BUFFER, terrainVbo);
const TSTRIDE = terrain.stride * 4;
const bindF = (loc: number, size: number, offsetFloats: number) => {
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, TSTRIDE, offsetFloats * 4);
};
bindF(0, 3, 0);
bindF(1, 4, 3);
bindF(2, 2, 7);
bindF(3, 1, 9);
gl.bindVertexArray(null);

// Wasser: nur Position.
gl.bindVertexArray(waterVao);
gl.bindBuffer(gl.ARRAY_BUFFER, waterVbo);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
gl.bindVertexArray(null);

// Requisiten.
gl.bindVertexArray(propsVao);
gl.bindBuffer(gl.ARRAY_BUFFER, cubePosVbo);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, cubeNrmVbo);
gl.enableVertexAttribArray(1);
gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
gl.enableVertexAttribArray(2);
gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 40, 0);
gl.vertexAttribDivisor(2, 1);
gl.enableVertexAttribArray(3);
gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 40, 12);
gl.vertexAttribDivisor(3, 1);
gl.enableVertexAttribArray(4);
gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 40, 24);
gl.vertexAttribDivisor(4, 1);
gl.enableVertexAttribArray(5);
gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 40, 36);
gl.vertexAttribDivisor(5, 1);
gl.bindBuffer(gl.ARRAY_BUFFER, cubeUVbo);
gl.enableVertexAttribArray(7);
gl.vertexAttribPointer(7, 2, gl.FLOAT, false, 0, 0);
gl.bindVertexArray(null);

// Detail-VAOs (Ecken-Quad + Instanzen).
function bindDetail(vao: WebGLVertexArrayObject, instBuf: WebGLBuffer): void {
  const corners = new Float32Array([-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 0, 0.5, 1, -0.5, 1]);
  const cornerVbo = vbo(corners);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, cornerVbo);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
  gl.vertexAttribDivisor(2, 1);
  gl.bindVertexArray(null);
}
bindDetail(detailUVao, detailUVbo);
bindDetail(detailFVao, detailFVbo);

// Glow-Instanzen (K3): Glühwürmchen über begehbarem Boden, Irrlichter über Uferwasser.
function buildGlowData(): Float32Array {
  const rows: number[] = [];
  for (const c of field) {
    for (let y = 0; y < CHUNK_SIZE; y += 2) {
      for (let x = 0; x < CHUNK_SIZE; x += 2) {
        const cls = c.mask[y * CHUNK_SIZE + x];
        const wx = c.cx * CHUNK_SIZE + x + hashR(x, y, 31) * 2;
        const wy = c.cy * CHUNK_SIZE + y + hashR(x, y, 32) * 2;
        if (cls === CELL_WALKABLE && hashR(x, y, 33) < 0.06) {
          rows.push(wx, heightNearest(wx, wy), wy, 0.14, hashR(x, y, 34), 1.6, hashR(x, y, 35) * 6.28, 1.2);
        } else if (cls === CELL_WATER && hashR(x, y, 36) < 0.05) {
          rows.push(wx, 0.02, wy, 0.55, hashR(x, y, 37), 2.2, hashR(x, y, 38) * 6.28, 0.7);
        }
      }
    }
  }
  return new Float32Array(rows);
}
const glowData = buildGlowData();
const glowVbo = vbo(glowData);
const glowVao = gl.createVertexArray()!;
bindDetail(glowVao, glowVbo);

gl.enable(gl.DEPTH_TEST);
gl.clearColor(0.024, 0.031, 0.047, 1); // PAL nightDeep

// Kameravorschläge (FOV 26°, Neigung ~50° — Leitfaden §5.3).
const CAMERAS: Record<string, { eye: number[]; target: number[] }> = {
  overview: {
    eye: [worldM / 2 + 78, 92, worldM / 2 + 86],
    target: [worldM / 2, 0, worldM / 2],
  },
  close: {
    eye: [worldM / 2 + 30, 42, worldM / 2 + 34],
    target: [worldM / 2, 1, worldM / 2],
  },
  shore: {
    eye: [worldM * 0.28, 26, worldM * 0.85],
    target: [worldM * 0.34, 0, worldM * 0.6],
  },
  ground: {
    eye: [worldM * 0.42, 3.2, worldM * 0.52],
    target: [worldM * 0.55, 0.6, worldM * 0.6],
  },
};

let camName = "overview";
let timeS = 0;
let drawCalls = 0;
function render(): void {
  const cam = CAMERAS[camName] ?? CAMERAS.overview;
  const viewProj = mul4(perspective((26 * Math.PI) / 180, canvas.width / canvas.height, 1, 600), lookAt(cam.eye, cam.target, [0, 1, 0]));
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  drawCalls = 0;
  const camRight = norm3(cross3([0, 1, 0], norm3(sub3(cam.eye, cam.target))));
  const camPos = new Float32Array(cam.eye);
  const fogCol = new Float32Array(palF(6));
  const mistCol = new Float32Array(palF(8));
  const lightDir = new Float32Array(norm3([-0.45, 0.8, 0.35]));

  // Terrain (Splat-Texturen).
  gl.useProgram(progTerrain);
  gl.uniformMatrix4fv(gl.getUniformLocation(progTerrain, "uViewProj"), false, viewProj);
  gl.uniform1f(gl.getUniformLocation(progTerrain, "uTime"), timeS);
  gl.uniform3fv(gl.getUniformLocation(progTerrain, "uLightDir"), lightDir);
  gl.uniform3fv(gl.getUniformLocation(progTerrain, "uCamPos"), camPos);
  gl.uniform3fv(gl.getUniformLocation(progTerrain, "uFog"), fogCol);
  gl.uniform3fv(gl.getUniformLocation(progTerrain, "uMist"), mistCol);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, groundTex);
  gl.uniform1i(gl.getUniformLocation(progTerrain, "uGround"), 0);
  gl.bindVertexArray(terrainVao);
  gl.drawArrays(gl.TRIANGLES, 0, terrain.count);
  drawCalls++;

  // Wasser (K2: Wellen, Schaum, Tiefe, Glanz).
  gl.useProgram(progWater);
  gl.uniformMatrix4fv(gl.getUniformLocation(progWater, "uViewProj"), false, viewProj);
  gl.uniform1f(gl.getUniformLocation(progWater, "uTime"), timeS);
  gl.uniform3fv(gl.getUniformLocation(progWater, "uCamPos"), camPos);
  gl.uniform3fv(gl.getUniformLocation(progWater, "uFog"), fogCol);
  gl.uniform3fv(gl.getUniformLocation(progWater, "uMist"), mistCol);
  gl.uniform3fv(gl.getUniformLocation(progWater, "uWaterCol"), new Float32Array(palF(6)));
  gl.uniform3fv(gl.getUniformLocation(progWater, "uDeepCol"), new Float32Array(palF(2)));
  gl.uniform3fv(gl.getUniformLocation(progWater, "uFoamCol"), new Float32Array(palF(9)));
  gl.uniform1f(gl.getUniformLocation(progWater, "uFieldSize"), worldM);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, heightTex);
  gl.uniform1i(gl.getUniformLocation(progWater, "uHeightTex"), 0);
  gl.bindVertexArray(waterVao);
  gl.drawArrays(gl.TRIANGLES, 0, water.count);
  drawCalls++;

  // Requisiten (Platzhalter).
  if (instances.length > 0) {
    gl.useProgram(progProps);
    gl.uniformMatrix4fv(gl.getUniformLocation(progProps, "uViewProj"), false, viewProj);
    gl.uniform1f(gl.getUniformLocation(progProps, "uTime"), timeS);
    gl.uniform3fv(gl.getUniformLocation(progProps, "uLightDir"), lightDir);
    gl.uniform3fv(gl.getUniformLocation(progProps, "uCamPos"), camPos);
    gl.uniform3fv(gl.getUniformLocation(progProps, "uFog"), fogCol);
    gl.uniform3fv(gl.getUniformLocation(progProps, "uMist"), mistCol);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, propTex);
    gl.uniform1i(gl.getUniformLocation(progProps, "uPropTex"), 0);
    gl.bindVertexArray(propsVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, instances.length);
    drawCalls++;
  }

  // Detail-Streuung (flach + aufrecht, Alpha-Test).
  for (const [prog, vao, flat] of [
    [progDetailF, detailFVao, 1],
    [progDetailU, detailUVao, 0],
  ] as const) {
    if ((flat === 1 ? detailF : detailU).length === 0) continue;
    gl.useProgram(prog);
    gl.uniformMatrix4fv(gl.getUniformLocation(prog, "uViewProj"), false, viewProj);
    gl.uniform1f(gl.getUniformLocation(prog, "uTime"), timeS);
    gl.uniform1f(gl.getUniformLocation(prog, "uFlat"), flat);    gl.uniform3fv(gl.getUniformLocation(prog, "uCamRight"), new Float32Array(camRight));
    gl.uniform3fv(gl.getUniformLocation(prog, "uCamPos"), camPos);
    gl.uniform3fv(gl.getUniformLocation(prog, "uFog"), fogCol);
    gl.uniform3fv(gl.getUniformLocation(prog, "uMist"), mistCol);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.uniform1i(gl.getUniformLocation(prog, "uAtlas"), 0);
    gl.bindVertexArray(vao);
    const n = (flat === 1 ? detailF : detailU).length / 8;
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
    drawCalls++;
  }

  // Glow (K3): Glühwürmchen + Irrlichter, additive, ohne Depth-Write.
  if (glowData.length > 0) {
    gl.useProgram(progGlow);
    gl.uniformMatrix4fv(gl.getUniformLocation(progGlow, "uViewProj"), false, viewProj);
    gl.uniform1f(gl.getUniformLocation(progGlow, "uTime"), timeS);
    gl.uniform3fv(gl.getUniformLocation(progGlow, "uCamRight"), new Float32Array(camRight));
    gl.uniform3fv(gl.getUniformLocation(progGlow, "uCamPos"), camPos);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.uniform1i(gl.getUniformLocation(progGlow, "uAtlas"), 0);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    gl.depthMask(false);
    gl.bindVertexArray(glowVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, glowData.length / 8);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    drawCalls++;
  }
  gl.bindVertexArray(null);
}

// Kontinuierlicher Loop (Grundlage K2/K3-Animation + FPS-Messung).
let frames = 0;
let fpsWindowStart = 0;
let fps = 0;
let lastFrameMs = 0;
function loop(t: number): void {
  timeS = t / 1000;
  const t0 = performance.now();
  render();
  lastFrameMs = performance.now() - t0;
  frames++;
  if (t - fpsWindowStart >= 1000) {
    fps = frames * 1000 / (t - fpsWindowStart);
    frames = 0;
    fpsWindowStart = t;
  }
  requestAnimationFrame(loop);
}
fpsWindowStart = performance.now();
requestAnimationFrame(loop);

// Bedienung für das Schuss-/Mess-Skript (Playwright).
(window as unknown as Record<string, unknown>).__preview = {
  ready: true,
  rendererString,
  seed: SEED,
  chunks: CHUNKS,
  instanceCount: instances.length,
  detailCount: details.length,
  terrainTris: terrain.tris,
  propTris: instances.length * 12,
  drawCalls: () => drawCalls,
  fps: () => fps,
  frameMs: () => lastFrameMs,
  setCamera: (name: string) => {
    camName = name;
    return name;
  },
  cameras: Object.keys(CAMERAS),
};
