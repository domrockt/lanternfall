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
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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

export interface TerrainTileGeometry {
  name: string;
  geometry: THREE.BufferGeometry;
}

type HeightFn = (wx: number, wz: number) => number;
type NormalFn = (wx: number, wz: number) => { x: number; y: number; z: number };

const TERRAIN_X0 = -60;
const TERRAIN_Z0 = -54;
const TERRAIN_W = 120;
const TERRAIN_D = 108;
const INNER_HALF_X = 36;
const INNER_HALF_Z = 30;
const TERRAIN_STEP = 0.5;
const FINE_STEP = 0.25;
/** K376: ab dieser Steigung (Grad) wird eine 0,5-m-Zelle in 0,25 m aufgeloest. */
export const FINE_SLOPE_DEG = 18.1;
const OUTER_STEP = 4.0;
/** Kacheln des 0,5-m-Bodennetzes im Innenbereich (24 x 30 m, 6 Stueck). */
const TILE_COLS = 3;
const TILE_ROWS = 2;

interface TerrainAcc {
  pos: number[];
  uv: number[];
  nor: number[];
  gel: number[];
  hang: number[];
  idx: number[];
}

function normalFromHeight(heightAt: HeightFn, wx: number, wz: number, d: number): { x: number; y: number; z: number } {
  const hx = (heightAt(wx + d, wz) - heightAt(wx - d, wz)) / (2 * d);
  const hz = (heightAt(wx, wz + d) - heightAt(wx, wz - d)) / (2 * d);
  const nx = -hx, ny = 1, nz = -hz;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

function smooth01(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** K402: Gelaende- und Hanglicht-Attribute an einem lokalen Ortspunkt,
 *  dieselbe Regel wie im Bodennetz (aGelaende, aHang). Auch Huegel nutzen sie,
 *  damit sie am Suedhang dieselbe Hang-/Mondhelligkeit wie der Boden daneben
 *  annehmen (vorher Attribute 0 -> 6x dunkler als der Mondhang). */
export function gelaendeAttributeAt(
  ort: OrtDef, heightAt: HeightFn, lx: number, lz: number, normalAt: NormalFn | null = null,
): { gel: [number, number, number, number]; hang: [number, number, number, number] } {
  const w = localToWorld(ort, lx, lz);
  const y = heightAt(w.x, w.z);
  const n = normalAt ? normalAt(w.x, w.z) : normalFromHeight(heightAt, w.x, w.z, TERRAIN_STEP);
  const slopeDeg = (Math.acos(Math.min(1, Math.max(-1, n.y))) * 180) / Math.PI;
  const slopeK = smooth01(13, 22, slopeDeg);
  const dSenke = Math.hypot(lx + 18, lz - 15);
  const mudK = (1 - smooth01(4.6, 6.3, dSenke)) * (1 - smooth01(-0.25, 0.0, y));
  let rimK = 0;
  if (slopeDeg > 8) {
    const d = 0.35;
    const wl = localToWorld(ort, lx - d, lz), wr = localToWorld(ort, lx + d, lz);
    const wu = localToWorld(ort, lx, lz - d), wd = localToWorld(ort, lx, lz + d);
    const gx = heightAt(wr.x, wr.z) - heightAt(wl.x, wl.z);
    const gz = heightAt(wd.x, wd.z) - heightAt(wu.x, wu.z);
    const gl = Math.hypot(gx, gz);
    if (gl > 1e-4) {
      const ux = gx / gl, uz = gz / gl;
      const wp = localToWorld(ort, lx + ux * 0.5, lz + uz * 0.5);
      const up = heightAt(wp.x, wp.z) - y;
      rimK = smooth01(10, 18, slopeDeg) * (1 - smooth01(0.025, 0.11, up));
    }
  }
  const dw = 0.35;
  const hxw = (heightAt(w.x + dw, w.z) - heightAt(w.x - dw, w.z)) / (2 * dw);
  const hzw = (heightAt(w.x, w.z + dw) - heightAt(w.x, w.z - dw)) / (2 * dw);
  const nlen = Math.hypot(hxw, 1, hzw) || 1;
  const nxw = -hxw / nlen, nyw = 1 / nlen, nzw = -hzw / nlen;
  const moonDot = nxw * 0.370405 + nyw * 0.5 + nzw * 0.782815;
  const sideK = Math.min(1, Math.max(-1, (moonDot - 0.5) / 0.20));
  let footK = 0;
  if (slopeDeg > 8) {
    const gl = Math.hypot(hxw, hzw);
    if (gl > 1e-4) {
      const ux = hxw / gl, uz = hzw / gl;
      const down = y - heightAt(w.x - ux * 0.5, w.z - uz * 0.5);
      footK = smooth01(10, 18, slopeDeg) * (1 - smooth01(0.025, 0.11, down));
    }
  }
  return { gel: [slopeK, y, mudK, rimK], hang: [sideK, slopeK, footK, rimK] };
}

interface CachedVert {
  wx: number; y: number; wz: number; u: number; v: number;
  nwx: number; ny: number; nwz: number;
  g0: number; g1: number; g2: number; g3: number;
  h0: number; h1: number; h2: number; h3: number;
}
type VertCache = Map<string, CachedVert>;

function accPushVert(
  acc: TerrainAcc, ort: OrtDef, lx: number, lz: number, heightAt: HeightFn, normalAt: NormalFn | null,
  cache?: VertCache,
): number {
  // K540: Gitterpunkte werden von bis zu vier Nachbarzellen und den
  // Feinzellen mehrfach angefordert. Hoehe/Normale/Gelaendeattribute nur
  // einmal je Koordinate rechnen (gleiche Werte, gleiche Eckpunkte).
  const key = cache ? `${lx},${lz}` : "";
  let c = cache?.get(key);
  if (!c) {
    const w = localToWorld(ort, lx, lz);
    const y = heightAt(w.x, w.z);
    const n = normalAt ? normalAt(w.x, w.z) : normalFromHeight(heightAt, w.x, w.z, TERRAIN_STEP);
    // K389: Gelaendenormale in Weltkoordinaten (Hochachse Y). normalAt liefert
    // die lokale Normale; localToWorld spiegelt x/z (180 Grad), darum x/z drehen.
    // Sonst zeigt die Hangneigung (vNormal) nach K350-Fix zur falschen Seite.
    const nwx = normalAt ? -n.x : n.x;
    const nwz = normalAt ? -n.z : n.z;
    const a = gelaendeAttributeAt(ort, heightAt, lx, lz, normalAt);
    c = {
      wx: w.x, y, wz: w.z,
      u: (lx - TERRAIN_X0) / TERRAIN_W, v: 1 - (lz - TERRAIN_Z0) / TERRAIN_D,
      nwx, ny: n.y, nwz,
      g0: a.gel[0], g1: a.gel[1], g2: a.gel[2], g3: a.gel[3],
      h0: a.hang[0], h1: a.hang[1], h2: a.hang[2], h3: a.hang[3],
    };
    cache?.set(key, c);
  }
  acc.pos.push(c.wx, c.y, c.wz);
  acc.uv.push(c.u, c.v);
  acc.nor.push(c.nwx, c.ny, c.nwz);
  acc.gel.push(c.g0, c.g1, c.g2, c.g3);
  acc.hang.push(c.h0, c.h1, c.h2, c.h3);
  return acc.pos.length / 3 - 1;
}

/** Dreieck mit nach oben zeigender Weltnormale (Welt x/z sind gespiegelt). */
function accTri(acc: TerrainAcc, a: number, b: number, c: number): void {
  const p = acc.pos;
  const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
  const bx = p[b * 3] - ax, by = p[b * 3 + 1] - ay, bz = p[b * 3 + 2] - az;
  const cx = p[c * 3] - ax, cy = p[c * 3 + 1] - ay, cz = p[c * 3 + 2] - az;
  const ny = bz * cx - bx * cz;
  if (ny >= 0) acc.idx.push(a, b, c);
  else acc.idx.push(a, c, b);
}

function accToGeometry(acc: TerrainAcc): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(acc.pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(acc.uv, 2));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(acc.nor, 3));
  geo.setAttribute("aGelaende", new THREE.Float32BufferAttribute(acc.gel, 4));
  geo.setAttribute("aHang", new THREE.Float32BufferAttribute(acc.hang, 4));
  geo.setIndex(acc.idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** K357: eingesunkene Huegel (Mulde) schneiden ein Loch in den Boden, damit
 * die Mulde nicht unter der Bodenflaeche verschwindet. Kleiner als der
 * Muldenrand (0,68 x 1,56 m statt 0,8 x 1,9 m), damit der Rand ueberlappt. */
export function moundHoles(ort: OrtDef): GraveHole[] {
  const out: GraveHole[] = [];
  for (const p of ort.props) {
    if (!p.name.startsWith("grabhuegel-mulde")) continue;
    out.push({ x: p.x, z: p.z, rot: p.rot, hw: 0.34, hd: 0.78 });
  }
  return out;
}

function holePolys(ort: OrtDef): HolePoly[] {
  return [...openGraveHoles(ort), ...moundHoles(ort)].map((h) => {
    const corners = holeCorners(h);
    const xs = corners.map((c) => c[0]);
    const zs = corners.map((c) => c[1]);
    return {
      corners,
      minX: Math.min(...xs), maxX: Math.max(...xs),
      minZ: Math.min(...zs), maxZ: Math.max(...zs),
    };
  });
}

/** K376: Zelle an einer Boeschungskante? (Steigung aus Hoehen an den Ecken). */
function cellNeedsFine(ort: OrtDef, heightAt: HeightFn, lx0: number, lz0: number, step: number): boolean {
  const a = localToWorld(ort, lx0, lz0);
  const b = localToWorld(ort, lx0 + step, lz0);
  const c = localToWorld(ort, lx0, lz0 + step);
  const d = localToWorld(ort, lx0 + step, lz0 + step);
  const h00 = heightAt(a.x, a.z), h10 = heightAt(b.x, b.z);
  const h01 = heightAt(c.x, c.z), h11 = heightAt(d.x, d.z);
  const gx = Math.max(Math.abs(h10 - h00), Math.abs(h11 - h01)) / step;
  const gz = Math.max(Math.abs(h01 - h00), Math.abs(h11 - h10)) / step;
  return Math.max(gx, gz) >= Math.tan((FINE_SLOPE_DEG * Math.PI) / 180);
}

/** Trianguliert ein konvexes Polygon (Ecken gegen den Uhrzeigersinn) als Faecher. */
function emitPoly(acc: TerrainAcc, pts: P2[], ort: OrtDef, heightAt: HeightFn, normalAt: NormalFn | null, cache?: VertCache): void {
  if (pts.length < 3 || polyArea(pts) < 1e-7) return;
  const base = acc.pos.length / 3;
  for (const [lx, lz] of pts) accPushVert(acc, ort, lx, lz, heightAt, normalAt, cache);
  for (let k = 1; k + 1 < pts.length; k++) accTri(acc, base, base + k, base + k + 1);
}

/** Ein 0,5-m-Quadrat mit optionalen Mittelkanten (0,25-m-Nachbarn) -> 2..6 Dreiecke. */
function cellPoly(lx0: number, lz0: number, step: number, splitN: boolean, splitE: boolean, splitS: boolean, splitW: boolean): P2[] {
  const h = step * 0.5;
  const pts: P2[] = [];
  // Reihenfolge: SW -> (S-Mitte) -> SE -> (E-Mitte) -> NE -> (N-Mitte) -> NW -> (W-Mitte)
  pts.push([lx0, lz0 + step]);
  if (splitS) pts.push([lx0 + h, lz0 + step]);
  pts.push([lx0 + step, lz0 + step]);
  if (splitE) pts.push([lx0 + step, lz0 + h]);
  pts.push([lx0 + step, lz0]);
  if (splitN) pts.push([lx0 + h, lz0]);
  pts.push([lx0, lz0]);
  if (splitW) pts.push([lx0, lz0 + h]);
  return pts;
}

function buildInnerTile(
  ort: OrtDef, heightAt: HeightFn, normalAt: NormalFn | null,
  xa: number, xb: number, za: number, zb: number, holes: HolePoly[], cache?: VertCache,
): THREE.BufferGeometry {
  const step = TERRAIN_STEP;
  const fine = FINE_STEP;
  const nx = Math.round((xb - xa) / step);
  const nz = Math.round((zb - za) / step);
  const acc: TerrainAcc = { pos: [], uv: [], nor: [], gel: [], hang: [], idx: [] };
  const fineMemo = new Int8Array(nx * nz).fill(-1);
  const fineCell = (i: number, j: number): boolean => {
    if (i < 0 || j < 0 || i >= nx || j >= nz) return false;
    const k = j * nx + i;
    let v = fineMemo[k];
    if (v < 0) {
      v = cellNeedsFine(ort, heightAt, xa + i * step, za + j * step, step) ? 1 : 0;
      fineMemo[k] = v;
    }
    return v === 1;
  };
  const emitTriWithHoles = (tri: P2[], hit: HolePoly[]): void => {
    if (hit.length === 0) {
      emitPoly(acc, tri, ort, heightAt, normalAt, cache);
      return;
    }
    for (const poly of subtractHoles(tri, hit)) emitPoly(acc, poly, ort, heightAt, normalAt, cache);
  };
  for (let j = 0; j < nz; j++) {
    const lz0 = za + j * step;
    for (let i = 0; i < nx; i++) {
      const lx0 = xa + i * step;
      const hit = holes.filter((h) =>
        h.maxX > lx0 && h.minX < lx0 + step && h.maxZ > lz0 && h.minZ < lz0 + step);
      if (fineCell(i, j)) {
        // 0,25-m-Feinnetz an der Boeschungskante (4 Unterzellen).
        for (let sj = 0; sj < 2; sj++) {
          for (let si = 0; si < 2; si++) {
            const fx = lx0 + si * fine, fz = lz0 + sj * fine;
            const subHit = hit.filter((h) =>
              h.maxX > fx && h.minX < fx + fine && h.maxZ > fz && h.minZ < fz + fine);
            const tris: P2[][] = [
              [[fx, fz], [fx, fz + fine], [fx + fine, fz]],
              [[fx + fine, fz], [fx, fz + fine], [fx + fine, fz + fine]],
            ];
            for (const tri of tris) emitTriWithHoles(tri, subHit);
          }
        }
        continue;
      }
      // Grobe Zelle: Kanten teilen, wo der Nachbar fein ist (T-Stoss vermeiden).
      const splitW = fineCell(i - 1, j);
      const splitE = fineCell(i + 1, j);
      const splitN = fineCell(i, j - 1);
      const splitS = fineCell(i, j + 1);
      const anySplit = splitW || splitE || splitN || splitS;
      if (!anySplit) {
        if (hit.length === 0) {
          const a = accPushVert(acc, ort, lx0, lz0, heightAt, normalAt, cache);
          const b = accPushVert(acc, ort, lx0 + step, lz0, heightAt, normalAt, cache);
          const c = accPushVert(acc, ort, lx0, lz0 + step, heightAt, normalAt, cache);
          const d = accPushVert(acc, ort, lx0 + step, lz0 + step, heightAt, normalAt, cache);
          accTri(acc, a, c, b);
          accTri(acc, b, c, d);
        } else {
          const tris: P2[][] = [
            [[lx0, lz0], [lx0, lz0 + step], [lx0 + step, lz0]],
            [[lx0 + step, lz0], [lx0, lz0 + step], [lx0 + step, lz0 + step]],
          ];
          for (const tri of tris) emitTriWithHoles(tri, hit);
        }
        continue;
      }
      // Polygon mit geteilten Kanten in Dreiecke zerlegen (konvexer Faecher).
      const poly = cellPoly(lx0, lz0, step, splitN, splitE, splitS, splitW);
      if (hit.length === 0) {
        emitPoly(acc, poly, ort, heightAt, normalAt, cache);
      } else {
        const tris: P2[][] = [];
        for (let k = 1; k + 1 < poly.length; k++) tris.push([poly[0], poly[k], poly[k + 1]]);
        for (const tri of tris) emitTriWithHoles(tri, hit);
      }
    }
  }
  return accToGeometry(acc);
}

/** Aussenkranz (4-m-Raster) mit 0,5-m-Naht an der Innenkante. */
function buildOuterStrip(
  ort: OrtDef, heightAt: HeightFn, normalAt: NormalFn | null,
  side: "north" | "south" | "west" | "east", cache?: VertCache,
): THREE.BufferGeometry {
  const acc: TerrainAcc = { pos: [], uv: [], nor: [], gel: [], hang: [], idx: [] };
  const map = (u: number, d: number): P2 => {
    if (side === "north") return [u, -INNER_HALF_Z - d];
    if (side === "south") return [u, INNER_HALF_Z + d];
    if (side === "west") return [-INNER_HALF_X - d, u];
    return [INNER_HALF_X + d, u];
  };
  const uMin = side === "north" || side === "south" ? -60 : -30;
  const uMax = side === "north" || side === "south" ? 60 : 30;
  const rows: number[][] = [];
  // K376 R1: Aussenkranz bis in den Nebel (60 m hinter der Mauer), erste
  // Reihe 4 m, dann 18 m (Aussenprofil) und 60 m; 4-m-Spalten, damit das
  // Tris-Budget (<=45 000) mit dem 0,25-m-Feinnetz an den Kanten bleibt.
  for (const d of [4, 18, 60]) {
    const row: number[] = [];
    for (let u = uMin; u <= uMax + 1e-9; u += OUTER_STEP) {
      const [lx, lz] = map(u, d);
      row.push(accPushVert(acc, ort, lx, lz, heightAt, normalAt, cache));
    }
    rows.push(row);
  }
  const cols2 = Math.round((uMax - uMin) / OUTER_STEP) + 1;
  for (let r = 0; r + 1 < rows.length; r++) {
    for (let c = 0; c + 1 < cols2; c++) {
      const a = rows[r][c], b = rows[r][c + 1];
      const cc = rows[r + 1][c], d = rows[r + 1][c + 1];
      accTri(acc, a, b, cc);
      accTri(acc, b, d, cc);
    }
  }
  // Naht: erste Aussenreihe (d=4) an die 0,5-m-Grenzreihe (d=0).
  const last = rows[0];
  const boundary: number[] = [];
  for (let u = uMin; u <= uMax + 1e-9; u += TERRAIN_STEP) {
    const [lx, lz] = map(u, 0);
    boundary.push(accPushVert(acc, ort, lx, lz, heightAt, normalAt, cache));
  }
  const per2 = Math.round(OUTER_STEP / TERRAIN_STEP);
  for (let c = 0; c + 1 < cols2; c++) {
    const o0 = last[c], o1 = last[c + 1];
    for (let k = 0; k < per2; k++) {
      accTri(acc, o0, boundary[c * per2 + k], boundary[c * per2 + k + 1]);
    }
    accTri(acc, o0, boundary[(c + 1) * per2], o1);
  }
  return accToGeometry(acc);
}

/** Kacheln (6 Innenkacheln 24x30 m + Aussenkranz) des 0,5-m-Bodennetzes. */
export function buildOrtTerrainTiles(
  ort: OrtDef,
  heightAt: HeightFn,
  normalAt: NormalFn | null = null,
): TerrainTileGeometry[] {
  const k540Mark = (name: string): void => {
    if (typeof performance !== "undefined" && typeof performance.mark === "function") performance.mark(`lf-k540-${name}`);
  };
  k540Mark("tiles-start");
  const holes = holePolys(ort);
  k540Mark("tiles-holes-ende");
  const out: TerrainTileGeometry[] = [];
  const cache: VertCache = new Map();
  const tileW = (INNER_HALF_X * 2) / TILE_COLS;
  const tileD = (INNER_HALF_Z * 2) / TILE_ROWS;
  for (let r = 0; r < TILE_ROWS; r++) {
    for (let c = 0; c < TILE_COLS; c++) {
      const xa = -INNER_HALF_X + c * tileW;
      const xb = xa + tileW;
      const za = -INNER_HALF_Z + r * tileD;
      const zb = za + tileD;
      out.push({
        name: `kachel-${r}-${c}`,
        geometry: buildInnerTile(ort, heightAt, normalAt, xa, xb, za, zb, holes, cache),
      });
    }
  }
  k540Mark("tiles-inner-ende");
  for (const side of ["north", "south", "west", "east"] as const) {
    out.push({ name: `aussen-${side}`, geometry: buildOuterStrip(ort, heightAt, normalAt, side, cache) });
  }
  k540Mark("tiles-outer-ende");
  return out;
}

/** Gesamtes Bodennetz als eine Geometrie (Tests/Bake; im Ort als Kacheln). */
export function buildOrtTerrainGeometry(
  ort: OrtDef,
  heightAt: HeightFn,
  opts: TerrainGeometryOptions = {},
  normalAt: NormalFn | null = null,
): THREE.BufferGeometry {
  if (opts.x0 === undefined && opts.z0 === undefined && opts.wM === undefined &&
      opts.dM === undefined && opts.step === undefined) {
    const tiles = buildOrtTerrainTiles(ort, heightAt, normalAt);
    const merged = mergeGeometries(tiles.map((t) => t.geometry), false);
    if (merged) return merged;
  }
  // Fallback mit eigenen Grenzen (bisherige Aufrufer/Tests).
  const x0 = opts.x0 ?? TERRAIN_X0;
  const z0 = opts.z0 ?? TERRAIN_Z0;
  const wM = opts.wM ?? TERRAIN_W;
  const dM = opts.dM ?? TERRAIN_D;
  const step = opts.step ?? 2.0;
  const nx = Math.round(wM / step);
  const nz = Math.round(dM / step);
  const holes = holePolys(ort);
  const acc: TerrainAcc = { pos: [], uv: [], nor: [], gel: [], hang: [], idx: [] };
  const grid: number[] = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      grid.push(accPushVert(acc, ort, x0 + i * step, z0 + j * step, heightAt, normalAt));
    }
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
        accTri(acc, a, c, b);
        accTri(acc, b, c, d);
        continue;
      }
      const tris: P2[][] = [
        [[lx0, lz0], [lx0, lz0 + step], [lx0 + step, lz0]],
        [[lx0 + step, lz0], [lx0, lz0 + step], [lx0 + step, lz0 + step]],
      ];
      for (const tri of tris) {
        for (const poly of subtractHoles(tri, hit)) {
          if (polyArea(poly) < 1e-6) continue;
          const base = acc.pos.length / 3;
          for (const [lx, lz] of poly) accPushVert(acc, ort, lx, lz, heightAt, normalAt);
          for (let k = 1; k + 1 < poly.length; k++) accTri(acc, base, base + k, base + k + 1);
        }
      }
    }
  }
  return accToGeometry(acc);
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
    // K340 (2. Stand): gedeckte dunkle Erde statt orangebraunem Lehm.
    let r = 0.26 * k, g = 0.21 * k, b = 0.16 * k;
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
    // K235 (2. Stand): v = 0 Grubensohle, v = 1 Rand oben. Erdwand/Grubensohle
    // als heller brauner Lehm mit Schichten, Koernung und hellen Steinchen,
    // damit die Grube auch bei Mondlicht nicht als schwarzes Rechteck liest.
    const n = fbm2(u * 8, v * 10, 51);
    const band = 0.5 + 0.5 * Math.sin(v * 22 + n * 5 + u * 3);
    let k = 0.66 + 0.26 * n + 0.12 * band;
    k *= 0.86 + 0.14 * v;
    const speck = hash01i(Math.floor(u * 48), Math.floor(v * 48), 61);
    if (speck > 0.95) k *= 0.58;
    else if (speck < 0.07) k *= 1.45;
    // heller Kiesel/Stein in der Sohle (unregelmaessig verteilt)
    const peb = fbm2(u * 18, v * 18, 67);
    if (peb > 0.60) {
      const p = Math.min(1, (peb - 0.60) / 0.2);
      const pr = 0.44, pg = 0.40, pb = 0.34;
      const r0 = 0.30 * k, g0 = 0.23 * k, b0 = 0.16 * k;
      return [r0 * (1 - p) + pr * p, g0 * (1 - p) + pg * p, b0 * (1 - p) + pb * p];
    }
    return [0.30 * k, 0.23 * k, 0.16 * k];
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
    // K340 (2. Stand, Bildurteil): dunkles nasses Holz, Albedo im Mittel
    // 0,08-0,14 (vorher orange leuchtende helle Bretter, Mittel ~0,49).
    const r = 0.186 * k, g = (0.166 - 0.014 * grey) * k, b = 0.129 * k;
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
    // K235: breiterer, unregelmaessiger Erdrand (weiche Kante statt harter
    // Rechteckkante); Ring 1 liegt auf halber Hoehe, Ring 2 am Boden.
    const w = 0.16 + hash01i(seed * 13 + i, 7, 113) * 0.14;
    if (ring === 0) return 0;
    if (ring === 1) return w * 0.50;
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
    const tf: Tf = (lx, ly, lz) => {
      const wx = w0.x + lx * cy + lz * sy;
      const wz = w0.z - lx * sy + lz * cy;
      // K368: Grab folgt der Neigung, Fuss 5 cm eingesunken.
      return [wx, heightAt(wx, wz) - 0.05 + ly, wz];
    };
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
    // K235: Sargboden/Sargkante unten in der Grube (helle Bretter auf der
    // Sohle), damit das Innere als Grab mit Sargresten und nicht als
    // schwarzer Fleck lesbar ist.
    addPlank(wood, tf, [-0.20, -depth + 0.08, 0.02], [0.02, 0, 1], 1.74, 0.30, 0.055, seed + 5);
    addPlank(wood, tf, [0.14, -depth + 0.07, -0.06], [-0.03, 0, 1], 1.66, 0.28, 0.055, seed + 6);
    addPlank(wood, tf, [0.0, -depth + 0.10, 0.42], [1, 0, 0.04], 0.84, 0.22, 0.055, seed + 7);
  }

  // K120: Tablet ohne PBR-GGX (Lambert) fuer Erdwaende/Grube/Bretter.
  const earthMat: THREE.Material = tablet
    ? new THREE.MeshLambertMaterial({ map: makeEarthTexture() })
    : new THREE.MeshStandardMaterial({ map: makeEarthTexture(), roughness: 0.96, metalness: 0, envMapIntensity: 0.35 });
  earthMat.name = "ort-open-grave-earth";
  const pitMat: THREE.Material = tablet
    ? new THREE.MeshLambertMaterial({ map: makePitTexture(), color: 0xffffff })
    : new THREE.MeshStandardMaterial({ map: makePitTexture(), color: 0xffffff, roughness: 1.0, metalness: 0, envMapIntensity: 0.3 });
  pitMat.name = "ort-open-grave-pit";
  const woodMat: THREE.Material = tablet
    ? new THREE.MeshLambertMaterial({ map: makeWoodTexture() })
    : new THREE.MeshStandardMaterial({ map: makeWoodTexture(), roughness: 0.58, metalness: 0, envMapIntensity: 0.35 });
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
