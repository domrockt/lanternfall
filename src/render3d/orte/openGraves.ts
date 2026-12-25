/**
 * K71: Offene Graeber als Loecher im Boden (Spur KARTE).
 *
 * Die DEKO-Modelle `grab-aufgebrochen-*` sind mit der Unterkante = Grubensohle
 * gebaut: public/v2/deko/deko.json nennt groundY = 0.9 und loch 0.94 x 2.04 m
 * ("Modell um -0.9 m setzen, Bodenausschnitt"). Im Ort werden sie deshalb um
 * groundY * Scale abgesenkt und der Boden unter jedem offenen Grab wird
 * ausgeschnitten, damit die Grube als Loch sichtbar ist statt als Klotz auf
 * dem Boden zu stehen.
 *
 * Reine Geometrie-Helfer ohne DOM, damit Tests sie ohne Renderer pruefen.
 */
import * as THREE from "three";
import type { OrtDef } from "./types";
import { localToWorld } from "./ortGeometry";

/** Absenkung des Modells in Modellmetern (deko.json groundY). */
export const OPEN_GRAVE_GROUND_Y = 0.9;
/**
 * Zusaetzliche Absenkung: der Modell-Erdwall ist 0.35 m hoch und verdeckt
 * aus der flachen Spielkamera die Grube. 0.18 m tiefer -> Rand ~0.17 m
 * (Vorgabe hoechstens 20 cm), Grube ~1.08 m tief (Vorgabe 1.2-1.8 m).
 */
export const OPEN_GRAVE_EXTRA_SINK = 0.18;
/** Bodenausschnitt (deko.json loch): 0.94 x 2.04 m, etwas breiter als die Grube. */
export const OPEN_GRAVE_HOLE_W = 0.94;
export const OPEN_GRAVE_HOLE_D = 2.04;

export interface GraveHole {
  x: number;
  z: number;
  rot: number;
  hw: number;
  hd: number;
}

type P2 = [number, number];

/** Alle offenen Graeber im Ort als Loch-Rechtecke (lokale Koordinaten). */
export function openGraveHoles(ort: OrtDef): GraveHole[] {
  const out: GraveHole[] = [];
  for (const p of ort.props) {
    if (p.kind !== "open-grave") continue;
    out.push({ x: p.x, z: p.z, rot: p.rot, hw: OPEN_GRAVE_HOLE_W * 0.5, hd: OPEN_GRAVE_HOLE_D * 0.5 });
  }
  return out;
}

/** Absenktiefe eines Props in Metern (nur offene Graeber). */
export function openGraveSinkM(kind: string | undefined): number {
  return kind === "open-grave" ? OPEN_GRAVE_GROUND_Y + OPEN_GRAVE_EXTRA_SINK : 0;
}

/** Ecken des Loch-Rechtecks in lokalen Ortskoordinaten (CCW). */
function holeCorners(h: GraveHole): P2[] {
  const a = h.rot + Math.PI;
  const ca = Math.cos(a), sa = Math.sin(a);
  const local: P2[] = [[-h.hw, -h.hd], [h.hw, -h.hd], [h.hw, h.hd], [-h.hw, h.hd]];
  return local.map(([gx, gz]) => [h.x + gx * ca + gz * sa, h.z - gx * sa + gz * ca] as P2);
}

function polyArea(poly: P2[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) * 0.5;
}

/** Konvexes Polygon an einer Geraden teilen (pos = Innenseite der Normalen). */
function splitConvex(poly: P2[], ax: number, az: number, nx: number, nz: number): { pos: P2[]; neg: P2[] } {
  const pos: P2[] = [], neg: P2[] = [];
  const eps = 1e-7;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const dp = (p[0] - ax) * nx + (p[1] - az) * nz;
    const dq = (q[0] - ax) * nx + (q[1] - az) * nz;
    if (dp > eps) pos.push(p);
    else if (dp < -eps) neg.push(p);
    else { pos.push(p); neg.push(p); }
    if ((dp > eps && dq < -eps) || (dp < -eps && dq > eps)) {
      const t = dp / (dp - dq);
      const ip: P2 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      pos.push(ip);
      neg.push(ip);
    }
  }
  return { pos, neg };
}

interface HolePoly {
  corners: P2[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Konvexes Dreieck minus Loch-Rechtecke -> konvexe Teilstuecke. */
function subtractHoles(tri: P2[], holes: HolePoly[]): P2[][] {
  let pieces: P2[][] = [tri];
  for (const h of holes) {
    const out: P2[][] = [];
    let inside = pieces;
    for (let e = 0; e < 4 && inside.length > 0; e++) {
      const a = h.corners[e], b = h.corners[(e + 1) % 4];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      // Innennormale einer CCW-Ecke: (-dz, dx).
      const nx = -dz / len, nz = dx / len;
      const nextInside: P2[][] = [];
      for (const p of inside) {
        const s = splitConvex(p, a[0], a[1], nx, nz);
        if (s.pos.length >= 3) nextInside.push(s.pos);
        if (s.neg.length >= 3) out.push(s.neg);
      }
      inside = nextInside;
    }
    pieces = out;
    if (pieces.length === 0) break;
  }
  return pieces;
}

export interface TerrainGeometryOptions {
  x0?: number;
  z0?: number;
  wM?: number;
  dM?: number;
  step?: number;
}

/**
 * Boden-Geometrie des Ortes wie bisher (2-m-Raster, lokale x/z -> Welt,
 * Aussenkranz 3 cm tiefer) mit ausgeschnittenen Loechern an jedem offenen
 * Grab. Ausserhalb der Loecher bleibt das Raster unveraendert.
 */
export function buildOrtTerrainGeometry(
  ort: OrtDef,
  heightAt: (wx: number, wz: number) => number,
  opts: TerrainGeometryOptions = {},
): THREE.BufferGeometry {
  const x0 = opts.x0 ?? -60;
  const z0 = opts.z0 ?? -54;
  const wM = opts.wM ?? 120;
  const dM = opts.dM ?? 108;
  const step = opts.step ?? 2.0;
  const nx = Math.round(wM / step);
  const nz = Math.round(dM / step);
  const holes: HolePoly[] = openGraveHoles(ort).map((h) => {
    const corners = holeCorners(h);
    const xs = corners.map((c) => c[0]);
    const zs = corners.map((c) => c[1]);
    return {
      corners,
      minX: Math.min(...xs), maxX: Math.max(...xs),
      minZ: Math.min(...zs), maxZ: Math.max(...zs),
    };
  });
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const pushVert = (lx: number, lz: number): number => {
    const w = localToWorld(ort, lx, lz);
    const y = heightAt(w.x, w.z) - (Math.abs(lx) > 36 || Math.abs(lz) > 30 ? 0.03 : 0);
    pos.push(w.x, y, w.z);
    uv.push((lx - x0) / wM, 1 - (lz - z0) / dM);
    nor.push(0, 1, 0);
    return pos.length / 3 - 1;
  };
  const grid: number[] = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) grid.push(pushVert(x0 + i * step, z0 + j * step));
  }
  for (let j = 0; j < nz; j++) {
    const lz0 = z0 + j * step;
    for (let i = 0; i < nx; i++) {
      const lx0 = x0 + i * step;
      const hit = holes.filter((h) =>
        h.maxX > lx0 && h.minX < lx0 + step && h.maxZ > lz0 && h.minZ < lz0 + step);
      if (hit.length === 0) {
        const a = grid[j * (nx + 1) + i];
        const b = a + 1;
        const c = a + nx + 1;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
        continue;
      }
      const tris: P2[][] = [
        [[lx0, lz0], [lx0, lz0 + step], [lx0 + step, lz0]],
        [[lx0 + step, lz0], [lx0, lz0 + step], [lx0 + step, lz0 + step]],
      ];
      for (const tri of tris) {
        for (const poly of subtractHoles(tri, hit)) {
          if (polyArea(poly) < 1e-6) continue;
          const base = pos.length / 3;
          for (const [lx, lz] of poly) pushVert(lx, lz);
          for (let k = 1; k + 1 < poly.length; k++) idx.push(base, base + k, base + k + 1);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}

// ---------------------------------------------------------------------------
// Darstellung: Grube mit Erdwaenden, flacher Rand, Erdhaufen daneben, Bretter
// (alles in wenigen gemeinsamen Meshes, Tablet-freundlich).
// ---------------------------------------------------------------------------

function hash01i(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise2(x: number, y: number, s: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash01i(xi, yi, s), b = hash01i(xi + 1, yi, s);
  const c = hash01i(xi, yi + 1, s), d = hash01i(xi + 1, yi + 1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2(x: number, y: number, s: number): number {
  let v = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < 3; o++) {
    v += vnoise2(x, y, s + o * 19) * amp;
    norm += amp;
    x = x * 2.03 + 7.1;
    y = y * 2.01 - 3.7;
    amp *= 0.5;
  }
  return v / norm;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function makeDataTexture(
  size: number,
  fill: (u: number, v: number) => [number, number, number],
  repeatT = true,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b] = fill(x / size, y / size);
      const o = (y * size + x) * 4;
      data[o] = Math.round(clamp01(r) * 255);
      data[o + 1] = Math.round(clamp01(g) * 255);
      data[o + 2] = Math.round(clamp01(b) * 255);
      data[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = repeatT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function makeEarthTexture(): THREE.DataTexture {
  return makeDataTexture(128, (u, v) => {
    const n = fbm2(u * 6, v * 6, 11);
    const fine = fbm2(u * 24, v * 24, 23);
    let k = 0.62 + 0.55 * n + 0.25 * (fine - 0.5);
    const sx = Math.floor(u * 64), sy = Math.floor(v * 64);
    const speck = hash01i(sx, sy, 31);
    if (speck > 0.94) k *= 0.55;
    else if (speck < 0.04) k *= 1.35;
    // K106: Erdhaufen etwas waermer/heller, damit sie sich vom Boden und
    // von der dunklen Grube abheben.
    let r = 0.60 * k, g = 0.49 * k, b = 0.36 * k;
    const moss = fbm2(u * 3, v * 3, 41);
    if (moss > 0.62) {
      const m = (moss - 0.62) / 0.38 * 0.36;
      r = r * (1 - m) + 0.24 * m;
      g = g * (1 - m) + 0.30 * m;
      b = b * (1 - m) + 0.17 * m;
    }
    return [r, g, b];
  });
}

function makePitTexture(): THREE.DataTexture {
  return makeDataTexture(128, (u, v) => {
    // v = 0 Grubensohle (fast schwarz), v = 1 Rand oben (dunkle Erde).
    const n = fbm2(u * 8, v * 10, 51);
    const band = 0.5 + 0.5 * Math.sin(v * 22 + n * 5 + u * 3);
    let k = 0.34 + 0.34 * n + 0.12 * band;
    k *= 0.42 + 0.62 * v;
    const speck = hash01i(Math.floor(u * 48), Math.floor(v * 48), 61);
    if (speck > 0.95) k *= 0.5;
    else if (speck < 0.03) k *= 1.5;
    return [0.17 * k, 0.14 * k, 0.11 * k];
  }, false);
}

function makeWoodTexture(): THREE.DataTexture {
  return makeDataTexture(128, (u, v) => {
    const streak = fbm2(u * 14, v * 2.2, 71);
    const fine = fbm2(u * 40, v * 6, 73);
    let k = 0.58 + 0.42 * streak + 0.18 * (fine - 0.5);
    const line = 0.5 + 0.5 * Math.sin(u * 38 + streak * 8);
    k *= 0.84 + 0.22 * line;
    const grey = fbm2(u * 5, v * 3, 79);
    // K106: helleres, verwittertes Grau-Holz, damit Bretter neben der Grube
    // im Laternenlicht lesbar sind.
    const r = 0.76 * k, g = (0.68 - 0.06 * grey) * k, b = 0.53 * k;
    return [r, g, b];
  });
}

interface GeoAcc {
  pos: number[];
  uv: number[];
  idx: number[];
}

type Tf = (lx: number, ly: number, lz: number) => [number, number, number];

function pushVert(acc: GeoAcc, tf: Tf, lx: number, ly: number, lz: number, u: number, v: number): number {
  const w = tf(lx, ly, lz);
  acc.pos.push(w[0], w[1], w[2]);
  acc.uv.push(u, v);
  return acc.pos.length / 3 - 1;
}

function addPit(acc: GeoAcc, tf: Tf, hw: number, hd: number, yTop: number, yBot: number, seed: number): void {
  const wall = (kind: "n" | "s" | "w" | "e"): void => {
    const nu = kind === "n" || kind === "s" ? 4 : 2;
    const nv = 3;
    const base = acc.pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const n = hash01i(seed * 31 + kind.charCodeAt(0), i * 13 + j * 17, 97) - 0.5;
        let lx: number, lz: number;
        if (kind === "n") { lx = -hw + u * 2 * hw; lz = -hd - n * 0.02; }
        else if (kind === "s") { lx = hw - u * 2 * hw; lz = hd + n * 0.02; }
        else if (kind === "w") { lx = -hw - n * 0.02; lz = hd - u * 2 * hd; }
        else { lx = hw + n * 0.02; lz = -hd + u * 2 * hd; }
        const topN = j === nv ? (hash01i(seed, i, 101) - 0.5) * 0.035 : 0;
        const y = yBot + (yTop - yBot) * v + topN;
        pushVert(acc, tf, lx, y, lz, u * (kind === "n" || kind === "s" ? 2.0 : 0.95), v);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i;
        const b = a + 1;
        const c = a + nu + 1;
        const d = c + 1;
        acc.idx.push(a, b, c, b, d, c);
      }
    }
  };
  wall("n"); wall("s"); wall("w"); wall("e");
  // Sohle (dunkel, leichte Mulde).
  const nu = 2, nv = 4;
  const base = acc.pos.length / 3;
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const lx = -hw + u * 2 * hw;
      const lz = hd - v * 2 * hd;
      const n = hash01i(seed + 7, i * 5 + j * 11, 103) - 0.5;
      pushVert(acc, tf, lx, yBot + 0.015 + n * 0.025, lz, lx * 0.8, 0.12 + lz * 0.08);
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i;
      const b = a + 1;
      const c = a + nu + 1;
      const d = c + 1;
      acc.idx.push(a, b, c, b, d, c);
    }
  }
}

function addRim(acc: GeoAcc, tf: Tf, hw: number, hd: number, yTopBase: number, seed: number): void {
  const segsPerSide = 6;
  const N = segsPerSide * 4;
  const inner: { lx: number; lz: number; nx: number; nz: number }[] = [];
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < segsPerSide; i++) {
      const f = i / segsPerSide;
      let lx: number, lz: number, nx: number, nz: number;
      if (side === 0) { lx = -hw + f * 2 * hw; lz = -hd; nx = 0; nz = -1; }
      else if (side === 1) { lx = hw; lz = -hd + f * 2 * hd; nx = 1; nz = 0; }
      else if (side === 2) { lx = hw - f * 2 * hw; lz = hd; nx = 0; nz = 1; }
      else { lx = -hw; lz = hd - f * 2 * hd; nx = -1; nz = 0; }
      inner.push({ lx, lz, nx, nz });
    }
  }
  const ringY = (i: number, ring: number): number => {
    const h = hash01i(seed * 17 + i, ring, 111);
    const yIn = yTopBase + (h - 0.5) * 0.05;
    if (ring === 0) return yIn;
    if (ring === 1) return yIn * 0.52;
    return -0.035;
  };
  const ringW = (i: number, ring: number): number => {
    const w = 0.10 + hash01i(seed * 13 + i, 7, 113) * 0.08;
    if (ring === 0) return 0;
    if (ring === 1) return w * 0.45;
    return w;
  };
  const base = acc.pos.length / 3;
  for (let ring = 0; ring < 3; ring++) {
    for (let i = 0; i < N; i++) {
      const p = inner[i];
      const off = ringW(i, ring);
      const lx = p.lx + p.nx * off;
      const lz = p.lz + p.nz * off;
      pushVert(acc, tf, lx, ringY(i, ring), lz, lx * 1.15, lz * 1.15);
    }
  }
  for (let ring = 0; ring < 2; ring++) {
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const a = base + ring * N + i;
      const b = base + ring * N + j;
      const c = a + N;
      const d = b + N;
      acc.idx.push(a, b, c, b, d, c);
    }
  }
}

function addMound(
  acc: GeoAcc, tf: Tf,
  cx: number, cz: number, rx: number, rz: number, hmax: number, seed: number,
): void {
  const nx = 16, nz = 20;
  const base = acc.pos.length / 3;
  for (let j = 0; j <= nz; j++) {
    const fz = j / nz;
    const dz = -rz + fz * 2 * rz;
    for (let i = 0; i <= nx; i++) {
      const fx = i / nx;
      const dx = -rx + fx * 2 * rx;
      const r = Math.hypot(dx / rx, dz / rz);
      let h = 0;
      if (r < 1) {
        const n = fbm2(dx * 2.2 + seed * 1.7, dz * 1.6 + seed * 0.9, 121);
        const n2 = fbm2(dx * 7.5 + seed * 0.7, dz * 6.5, 125);
        // Rundes, flaches Profil (Schuettwinkel ~35 Grad am Rand).
        h = hmax * (1 - Math.pow(r, 1.5)) * (0.84 + 0.30 * n + 0.14 * (n2 - 0.5));
        if (h < 0) h = 0;
      }
      pushVert(acc, tf, cx + dx, -0.025 + h, cz + dz, (cx + dx) * 0.85, (cz + dz) * 0.85);
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = base + j * (nx + 1) + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      acc.idx.push(a, c, b, b, c, d);
    }
  }
}

type V3 = [number, number, number];

function norm3(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function cross3(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Brett als Quader entlang U (Laenge), V (Breite), W (Dicke). */
function addPlank(
  acc: GeoAcc, tf: Tf,
  center: V3, dir: V3, length: number, width: number, thick: number, seed: number,
): void {
  const U = norm3(dir);
  const V = norm3(cross3([0, 1, 0], U));
  const W = cross3(U, V);
  const hL = length * 0.5, hW = width * 0.5, hT = thick * 0.5;
  const corner = (a: number, b: number, c: number): V3 => [
    center[0] + a * hL * U[0] + b * hW * V[0] + c * hT * W[0],
    center[1] + a * hL * U[1] + b * hW * V[1] + c * hT * W[1],
    center[2] + a * hL * U[2] + b * hW * V[2] + c * hT * W[2],
  ];
  const faces: { a: V3; b: V3; c: V3; d: V3; uv: [number, number][] }[] = [
    { a: corner(-1, -1, 1), b: corner(1, -1, 1), c: corner(1, 1, 1), d: corner(-1, 1, 1), uv: [[0, 0], [length * 1.3, 0], [length * 1.3, width * 1.3], [0, width * 1.3]] },
    { a: corner(1, -1, -1), b: corner(-1, -1, -1), c: corner(-1, 1, -1), d: corner(1, 1, -1), uv: [[0, 0], [length * 1.3, 0], [length * 1.3, width * 1.3], [0, width * 1.3]] },
    { a: corner(1, -1, -1), b: corner(1, 1, -1), c: corner(1, 1, 1), d: corner(1, -1, 1), uv: [[0, 0], [width * 1.3, 0], [width * 1.3, thick * 1.3], [0, thick * 1.3]] },
    { a: corner(-1, 1, -1), b: corner(-1, -1, -1), c: corner(-1, -1, 1), d: corner(-1, 1, 1), uv: [[0, 0], [width * 1.3, 0], [width * 1.3, thick * 1.3], [0, thick * 1.3]] },
    { a: corner(1, 1, -1), b: corner(-1, 1, -1), c: corner(-1, 1, 1), d: corner(1, 1, 1), uv: [[0, 0], [length * 1.3, 0], [length * 1.3, thick * 1.3], [0, thick * 1.3]] },
    { a: corner(-1, -1, -1), b: corner(1, -1, -1), c: corner(1, -1, 1), d: corner(-1, -1, 1), uv: [[0, 0], [length * 1.3, 0], [length * 1.3, thick * 1.3], [0, thick * 1.3]] },
  ];
  for (let fi = 0; fi < faces.length; fi++) {
    const f = faces[fi];
    // leichte Kruemmung/Verwitterung: Brettmitte minimal versetzt
    const j = (hash01i(seed, fi, 131) - 0.5) * 0.012;
    const shift = (p: V3): V3 => [p[0] + j * W[0], p[1] + j * W[1], p[2] + j * W[2]];
    const i0 = pushVert(acc, tf, ...shift(f.a), f.uv[0][0], f.uv[0][1]);
    const i1 = pushVert(acc, tf, ...shift(f.b), f.uv[1][0], f.uv[1][1]);
    const i2 = pushVert(acc, tf, ...shift(f.c), f.uv[2][0], f.uv[2][1]);
    const i3 = pushVert(acc, tf, ...shift(f.d), f.uv[3][0], f.uv[3][1]);
    acc.idx.push(i0, i1, i2, i0, i2, i3);
  }
}

function toGeometry(acc: GeoAcc): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(acc.pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(acc.uv, 2));
  geo.setIndex(acc.idx);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Baut alle offenen Graeber als eigene Meshes: Grube (dunkle Erdwaende),
 * Erdmantel (flacher Rand + Haufen daneben) und Bretter. Liefert eine Gruppe
 * mit drei Meshes (3 Draw Calls) in Weltkoordinaten.
 */
export function buildOpenGraveGroup(
  ort: OrtDef,
  heightAt: (wx: number, wz: number) => number,
  tablet = false,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "ort-open-graves";
  const pits: GeoAcc = { pos: [], uv: [], idx: [] };
  const earth: GeoAcc = { pos: [], uv: [], idx: [] };
  const wood: GeoAcc = { pos: [], uv: [], idx: [] };
  const graves = ort.props.filter((p) => p.kind === "open-grave");
  const plaza = ort.plaza;
  for (let gi = 0; gi < graves.length; gi++) {
    const p = graves[gi];
    const seed = (gi + 1) * 97 + Math.round((p.x + 64) * 13 + (p.z + 64) * 7);
    const w0 = localToWorld(ort, p.x, p.z);
    const yaw = p.rot + Math.PI;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const yG = heightAt(w0.x, w0.z);
    const tf: Tf = (lx, ly, lz) => [
      w0.x + lx * cy + lz * sy,
      yG + ly,
      w0.z - lx * sy + lz * cy,
    ];
    const hw = 0.45, hd = 1.0;
    const rimTop = 0.08 + (hash01i(seed, 1, 141) - 0.5) * 0.02;
    const depth = 1.42 + hash01i(seed, 3, 143) * 0.10;
    addPit(pits, tf, hw, hd, rimTop, -depth, seed);
    addRim(earth, tf, hw, hd, rimTop, seed);

    // Erdhaufen daneben: Seite waehlen, auf der weniger andere Props stehen
    // (sonst die vom Platz abgewandte Seite).
    const cr = Math.cos(p.rot), sr = Math.sin(p.rot);
    let side = 1;
    let bestScore = -Infinity;
    for (const s of [1, -1]) {
      const mx = p.x + s * 0.98 * cr;
      const mz = p.z - s * 0.98 * sr;
      let overlap = 0;
      for (const q of ort.props) {
        if (q.kind === "open-grave" || q.id === p.id) continue;
        const d = Math.hypot(q.x - mx, q.z - mz);
        if (d < 0.85) overlap += 1 - d / 0.85;
      }
      const outward = ((mx - plaza.x) * (p.x - plaza.x) + (mz - plaza.z) * (p.z - plaza.z));
      // Die Kamera steht bei groesserem lokalem z und schaut nach -z: den
      // Haufen nicht zwischen Kamera und Grube legen (sonst verdeckt er sie).
      const score = -(mz - p.z) * 0.5 - overlap * 2 + Math.sign(outward) * 0.05;
      if (score > bestScore) { bestScore = score; side = s; }
    }
    // K106: groessere, hoehere Erdhaufen (max. ~0,35 m, Suedstreifen bleibt
    // flach) und vier deutlichere Bretter, damit offene Graeber bei 0:10
    // schon aus der Spielkamera als Grab mit Aushub und Resten lesbar sind.
    const mcz = (hash01i(seed, 5, 149) - 0.5) * 0.34;
    const mrx = 0.62 + hash01i(seed, 7, 151) * 0.12;
    const mrz = 1.00 + hash01i(seed, 9, 153) * 0.18;
    const mh = 0.26 + hash01i(seed, 11, 157) * 0.07;
    const mcx = side * (0.46 + mrx * 0.90);
    addMound(earth, tf, mcx, mcz, mrx, mrz, mh, seed);

    // Bretter: eins quer auf dem Rand, eins am Boden daneben, eins in die
    // Grube gelehnt, ein kurzes zerbrochenes auf dem Erdhaufen.
    const var1 = (hash01i(seed, 13, 163) - 0.5) * 0.25;
    addPlank(wood, tf, [0.02 * side, 0.20, -0.58], [0.97, 0.10 + var1 * 0.15, 0.16 + var1 * 0.3], 1.46 + var1 * 0.18, 0.28, 0.06, seed + 1);
    addPlank(wood, tf, [-side * 0.92, 0.065, 0.40], [-side * 0.86, 0.02, 0.50 + var1 * 0.4], 1.58 - var1 * 0.2, 0.27, 0.055, seed + 2);
    addPlank(wood, tf, [side * 0.10, -0.29, 0.78], [-side * 0.08, -0.90, -0.88], 1.58, 0.26, 0.055, seed + 3);
    addPlank(wood, tf, [side * (0.96 + mrx * 0.34), 0.22, mcz + 0.22], [side * 0.90, 0.22, -0.35], 0.92, 0.24, 0.055, seed + 4);
  }

  // K120: Tablet ohne PBR-GGX (Lambert) fuer Erdwaende/Grube/Bretter.
  const earthMat: THREE.Material = tablet
    ? new THREE.MeshLambertMaterial({ map: makeEarthTexture() })
    : new THREE.MeshStandardMaterial({ map: makeEarthTexture(), roughness: 0.96, metalness: 0, envMapIntensity: 0.35 });
  earthMat.name = "ort-open-grave-earth";
  const pitMat: THREE.Material = tablet
    ? new THREE.MeshLambertMaterial({ map: makePitTexture(), color: 0x6e6e6e })
    : new THREE.MeshStandardMaterial({ map: makePitTexture(), color: 0x6e6e6e, roughness: 1.0, metalness: 0, envMapIntensity: 0.04 });
  pitMat.name = "ort-open-grave-pit";
  const woodMat: THREE.Material = tablet
    ? new THREE.MeshLambertMaterial({ map: makeWoodTexture() })
    : new THREE.MeshStandardMaterial({ map: makeWoodTexture(), roughness: 0.9, metalness: 0, envMapIntensity: 0.3 });
  woodMat.name = "ort-open-grave-wood";

  const pitMesh = new THREE.Mesh(toGeometry(pits), pitMat);
  pitMesh.name = "ort-open-grave-pits";
  pitMesh.receiveShadow = true;
  const earthMesh = new THREE.Mesh(toGeometry(earth), earthMat);
  earthMesh.name = "ort-open-grave-earth";
  earthMesh.receiveShadow = true;
  earthMesh.castShadow = !tablet;
  const woodMesh = new THREE.Mesh(toGeometry(wood), woodMat);
  woodMesh.name = "ort-open-grave-boards";
  woodMesh.receiveShadow = true;
  woodMesh.castShadow = !tablet;
  group.add(pitMesh, earthMesh, woodMesh);
  return group;
}
