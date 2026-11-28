/**
 * v2-Worldgen-Preview (K3): rendert den Generator-Prototyp headless per rohem WebGL2.
 * 3×3 Chunks (96×96 m) als Höhen-Mesh + Wasserlinie + Requisiten beider Sets
 * als instanzierte Platzhalter-Quader (Verteilung sichtbar, keine Schmiede-Modelle).
 * Toon-Licht 3 Stufen (Leitfaden §6.2), Distanznebel, 640×360 ganzzahlig ×2 (nearest).
 * Kein three, kein phaser — nur Browser-WebGL2.
 */

import { PAL } from "../../palette";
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

// --- Welt aufbauen ------------------------------------------------------------

const SEED = 1234;
const CHUNKS = 3;
const field = generateChunks(0, 0, CHUNKS, CHUNKS, SEED);
const worldM = CHUNKS * CHUNK_SIZE;

// Farbrollen aus der Palette (Leitfaden §6.1: Farbe aus der Palette).
const COL_WALK_LO = palF(30); // marsh
const COL_WALK_HI = palF(31); // marshLight
const COL_UNDER = palF(3); // nightMid (Seegrund)
const COL_CLIFF = palF(7); // fog (Steingrau)
const COL_ROCK = palF(5); // blueGrey (Fels)
const COL_WATER = palF(6); // fogBlue

// Höhen-Mesh: 2 Dreiecke je Zelle, Eckhöhen aus dem Buffer, Farbe je Zellklasse.
interface MeshData {
  pos: Float32Array;
  count: number;
  tris: number;
}
function buildTerrainMesh(): MeshData {
  const cells = CHUNKS * CHUNKS * CHUNK_SIZE * CHUNK_SIZE;
  const pos = new Float32Array(cells * 6 * 6);
  let p = 0;
  const put = (x: number, y: number, z: number, col: number[]) => {
    pos[p++] = x; pos[p++] = y; pos[p++] = z;
    pos[p++] = col[0]; pos[p++] = col[1]; pos[p++] = col[2];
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
          let col: number[];
          if (cls === CELL_WATER) col = COL_UNDER;
          else if (cls === CELL_CLIFF) col = COL_CLIFF;
          else if (cls === CELL_ROCK) col = COL_ROCK;
          else col = lerpCol(COL_WALK_LO, COL_WALK_HI, Math.min(1, h00 / 0.5));
          const wx = cx * CHUNK_SIZE + x;
          const wy = cy * CHUNK_SIZE + y;
          // Dreieck 1: (x,y) (x+1,y) (x,y+1) — Dreieck 2: (x+1,y) (x+1,y+1) (x,y+1)
          put(wx, h00, wy, col);
          put(wx + 1, h10, wy, col);
          put(wx, h01, wy + 1, col);
          put(wx + 1, h10, wy, col);
          put(wx + 1, h11, wy + 1, col);
          put(wx, h01, wy + 1, col);
        }
      }
    }
  }
  return { pos, count: cells * 6, tris: cells * 2 };
}

function lerpCol(a: number[], b: number[], t: number): number[] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// Wasser: eine flache Ebene auf Höhe 0 über der ganzen Feldfläche.
function buildWaterQuad(): MeshData {
  const pos = new Float32Array(6 * 6);
  let p = 0;
  const put = (x: number, z: number) => {
    pos[p++] = x; pos[p++] = 0.02; pos[p++] = z;
    pos[p++] = COL_WATER[0]; pos[p++] = COL_WATER[1]; pos[p++] = COL_WATER[2];
  };
  put(0, 0); put(worldM, 0); put(0, worldM);
  put(worldM, 0); put(worldM, worldM); put(0, worldM);
  return { pos, count: 6, tris: 2 };
}

// Requisiten beider Sets auf dem Feld (deterministisch, nur begehbare Maske).
const ALL_SETS = [MOOR_SET, RUINS_SET];
const instances = ALL_SETS.flatMap((set) => placeProps(field, SEED, set));

// Rezeptfarben je Typ (Palette).
const TYPE_COL: Record<string, number[]> = {
  moor_stone: palF(8), // mist
  moor_mushroom: palF(25), // crimson (Emissive-Punkte später)
  moor_bush: palF(29), // mossDark
  ruin_wall: palF(7), // fog
  ruin_fence: palF(16), // emberBrown
  ruin_grave: palF(9), // paleMist
};
const TYPE_H: Record<string, number> = {};
for (const set of ALL_SETS) for (const r of set.props) TYPE_H[r.id] = r.heightM;

// Instanzdaten: Basisposition (x, Boden-h, z), Scale, Rotation, Farbe, Höhe.
function buildInstanceData(): Float32Array {
  const data = new Float32Array(instances.length * 9);
  const heightNearest = (wx: number, wy: number): number => {
    const cx = Math.min(CHUNKS - 1, Math.max(0, Math.floor(wx / CHUNK_SIZE)));
    const cy = Math.min(CHUNKS - 1, Math.max(0, Math.floor(wy / CHUNK_SIZE)));
    const c = field[cy * CHUNKS + cx];
    const gx = Math.min(GRID - 1, Math.max(0, Math.round(wx) - c.cx * CHUNK_SIZE));
    const gy = Math.min(GRID - 1, Math.max(0, Math.round(wy) - c.cy * CHUNK_SIZE));
    return c.heights[gy * GRID + gx];
  };
  let p = 0;
  for (const inst of instances) {
    const h = heightNearest(inst.x, inst.y);
    data[p++] = inst.x;
    data[p++] = h;
    data[p++] = inst.y;
    data[p++] = inst.scale;
    data[p++] = TYPE_H[inst.typeId] ?? 1;
    data[p++] = (inst.rotDeg * Math.PI) / 180;
    const col = TYPE_COL[inst.typeId] ?? palF(11);
    data[p++] = col[0];
    data[p++] = col[1];
    data[p++] = col[2];
  }
  return data;
}

// Einheitswürfel (36 Verts mit Normalen) — Platzhalter-Mesh für alle Typen.
function cubeGeometry(): { pos: Float32Array; nrm: Float32Array } {
  const faces: [number[], number[], number[]][] = [
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], // +z
    [[0, 0, -1], [0, 1, 0], [1, 0, 0]], // -z
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], // +x
    [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], // -x
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]], // +y
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]], // -y
  ];
  const pos: number[] = [];
  const nrm: number[] = [];
  for (const [n, u, v] of faces) {
    const quad = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    const idx = [0, 1, 2, 0, 2, 3];
    for (const i of idx) {
      const [a, b] = quad[i];
      pos.push(n[0] * 0.5 + u[0] * a + v[0] * b, n[1] * 0.5 + u[1] * a + v[1] * b, n[2] * 0.5 + u[2] * a + v[2] * b);
      nrm.push(n[0], n[1], n[2]);
    }
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm) };
}

// --- GL Setup ------------------------------------------------------------------

const canvas = document.getElementById("gl") as HTMLCanvasElement;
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

// Toon-Fragment (3 Stufen + Distanznebel). flat=true: Facetten-Normale per Derivate
// (Terrain/Wasser); sonst Normale aus der Varying (instanzierte Requisiten).
const fsToon = (flat: boolean) => `#version 300 es
precision highp float;
in vec3 vCol;
in vec3 vWorld;
${flat ? "" : "in vec3 vNormal;"}
uniform vec3 uLightDir;
uniform vec3 uCamPos;
uniform vec3 uFog;
out vec4 frag;
void main() {
  vec3 n = ${flat ? "normalize(cross(dFdx(vWorld), dFdy(vWorld)))" : "normalize(vNormal)"};
  ${flat ? "if (dot(n, vec3(0.0, 1.0, 0.0)) < 0.0) n = -n;" : ""}
  float d = dot(n, normalize(uLightDir));
  float ramp = d > 0.35 ? 1.0 : (d > 0.05 ? 0.72 : 0.45); // 3 Stufen
  vec3 col = vCol * ramp;
  float dist = length(vWorld - uCamPos);
  float fog = clamp(dist / 260.0, 0.0, 1.0);
  frag = vec4(mix(col, uFog, fog), 1.0);
}`;

// Terrain/Wasser: Farbe + Weltposition als Vertexdaten.
const VS_TERRAIN = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aCol;
uniform mat4 uViewProj;
out vec3 vCol;
out vec3 vWorld;
void main() {
  vWorld = aPos;
  vCol = aCol;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

// Requisiten: instanzierter Würfel, Basis auf der Geländehöhe.
const VS_PROPS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 iBase;   // Weltposition (x, Bodenhöhe, z)
layout(location=3) in vec3 iSHR;    // Scale, Höhe (m), Rotation (rad)
layout(location=4) in vec3 iCol;
uniform mat4 uViewProj;
out vec3 vCol;
out vec3 vWorld;
out vec3 vNormal;
void main() {
  float s = iSHR.x * 0.8;      // Grundfläche ~ 0.8·Höhe
  float h = iSHR.y * iSHR.x;
  float c = cos(iSHR.z);
  float sn = sin(iSHR.z);
  vec3 p = vec3(aPos.x * s, aPos.y * h + h * 0.5, aPos.z * s);
  p = vec3(p.x * c - p.z * sn, p.y, p.x * sn + p.z * c) + iBase;
  vec3 n = vec3(aNrm.x * c - aNrm.z * sn, aNrm.y, aNrm.x * sn + aNrm.z * c);
  vWorld = p;
  vNormal = n;
  vCol = iCol;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const progTerrain = compile(VS_TERRAIN, fsToon(true));
const progProps = compile(VS_PROPS, fsToon(false));

const terrain = buildTerrainMesh();
const water = buildWaterQuad();
const instData = buildInstanceData();
const cube = cubeGeometry();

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
const terrainVao = gl.createVertexArray()!;
const waterVao = gl.createVertexArray()!;
const propsVao = gl.createVertexArray()!;

function bindTerrain(vao: WebGLVertexArrayObject, vboBuf: WebGLBuffer) {
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vboBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindVertexArray(null);
}
bindTerrain(terrainVao, terrainVbo);
bindTerrain(waterVao, waterVbo);

gl.bindVertexArray(propsVao);
gl.bindBuffer(gl.ARRAY_BUFFER, cubePosVbo);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, cubeNrmVbo);
gl.enableVertexAttribArray(1);
gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
gl.enableVertexAttribArray(2);
gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 0);
gl.vertexAttribDivisor(2, 1);
gl.enableVertexAttribArray(3);
gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 36, 12);
gl.vertexAttribDivisor(3, 1);
gl.enableVertexAttribArray(4);
gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 36, 24);
gl.vertexAttribDivisor(4, 1);
gl.bindVertexArray(null);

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
};

let drawCalls = 0;
function render(camName: string) {
  const cam = CAMERAS[camName] ?? CAMERAS.overview;
  const viewProj = mul4(perspective((26 * Math.PI) / 180, canvas.width / canvas.height, 1, 600), lookAt(cam.eye, cam.target, [0, 1, 0]));
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  drawCalls = 0;

  gl.useProgram(progTerrain);
  gl.uniformMatrix4fv(gl.getUniformLocation(progTerrain, "uViewProj"), false, viewProj);
  gl.uniform3fv(gl.getUniformLocation(progTerrain, "uLightDir"), norm3([-0.45, 0.8, 0.35]));
  gl.uniform3fv(gl.getUniformLocation(progTerrain, "uCamPos"), new Float32Array(cam.eye));
  gl.uniform3fv(gl.getUniformLocation(progTerrain, "uFog"), new Float32Array(palF(6)));
  gl.bindVertexArray(terrainVao);
  gl.drawArrays(gl.TRIANGLES, 0, terrain.count);
  drawCalls++;
  gl.bindVertexArray(waterVao);
  gl.drawArrays(gl.TRIANGLES, 0, water.count);
  drawCalls++;

  if (instances.length > 0) {
    gl.useProgram(progProps);
    gl.uniformMatrix4fv(gl.getUniformLocation(progProps, "uViewProj"), false, viewProj);
    gl.uniform3fv(gl.getUniformLocation(progProps, "uLightDir"), norm3([-0.45, 0.8, 0.35]));
    gl.uniform3fv(gl.getUniformLocation(progProps, "uCamPos"), new Float32Array(cam.eye));
    gl.uniform3fv(gl.getUniformLocation(progProps, "uFog"), new Float32Array(palF(6)));
    gl.bindVertexArray(propsVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, instances.length);
    drawCalls++;
  }
  gl.bindVertexArray(null);
}

render("overview");

// Bedienung für das Schuss-Skript (Playwright).
(window as unknown as Record<string, unknown>).__preview = {
  ready: true,
  rendererString,
  seed: SEED,
  chunks: CHUNKS,
  instanceCount: instances.length,
  terrainTris: terrain.tris,
  propTris: instances.length * 12,
  drawCalls: () => drawCalls,
  setCamera: (name: string) => {
    render(name);
    return name;
  },
  cameras: Object.keys(CAMERAS),
};
