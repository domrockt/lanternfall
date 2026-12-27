/**
 * KARTE K364: Gelaendehoehe des Friedhofs aus der eingefrorenen Hoehenkarte
 * (0,5 m Raster 145x121, 16 Bit, public/v2/orte/friedhof.hoehe.bin).
 * heightAt liest bilinear; draussen (hinter den Mauern) gilt ein fester
 * Uebergang aus der Tabelle AUSSEN_PROFIL. Keine Gelaendeformel zur Laufzeit.
 */
import type { OrtDef } from "./types";
// @ts-ignore Node --experimental-strip-types braucht die .ts-Endung
import { HOEHE_B64, HOEHE_MAX, HOEHE_MIN, HOEHE_NX, HOEHE_NZ, HOEHE_STEP, HOEHE_X0, HOEHE_Z0 } from "./hoeheDaten.ts";

export const HOEHE_RASTER = HOEHE_STEP;
export const HOEHE_BREITE = HOEHE_NX;
export const HOEHE_TIEFE = HOEHE_NZ;
export const HOEHE_MIN_H = HOEHE_MIN;
export const HOEHE_MAX_H = HOEHE_MAX;
export const HOEHE_MIN_X = HOEHE_X0;
export const HOEHE_MIN_Z = HOEHE_Z0;
export const HOEHE_MAX_X = HOEHE_X0 + (HOEHE_NX - 1) * HOEHE_STEP;
export const HOEHE_MAX_Z = HOEHE_Z0 + (HOEHE_NZ - 1) * HOEHE_STEP;

function decodeBase64(s: string): Uint8Array {
  const g = globalThis as unknown as { atob?: (x: string) => string; Buffer?: { from(x: string, e: string): Uint8Array } };
  if (typeof g.atob === "function") {
    const bin = g.atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  if (g.Buffer) return g.Buffer.from(s, "base64");
  return new Uint8Array(0);
}

const BYTES = decodeBase64(HOEHE_B64);
const N = HOEHE_NX * HOEHE_NZ;
const RASTER = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const v = (BYTES[i * 2] ?? 0) | ((BYTES[i * 2 + 1] ?? 0) << 8);
  RASTER[i] = HOEHE_MIN + (v / 65535) * (HOEHE_MAX - HOEHE_MIN);
}

/** Draussen-Uebergang: eingefrorene 33-Punkt-Tabelle ueber 18 m (smoothstep). */
const AUSSEN_PROFIL = [
  0.0, 0.00287, 0.01123, 0.02472, 0.04297, 0.06561, 0.09229, 0.12262,
  0.15625, 0.19281, 0.23193, 0.27325, 0.31641, 0.36102, 0.40674, 0.45319,
  0.5, 0.54681, 0.59326, 0.63898, 0.68359, 0.72675, 0.76807, 0.80719,
  0.84375, 0.87738, 0.90771, 0.93439, 0.95703, 0.97528, 0.98877, 0.99713,
  1.0,
];
const AUSSEN_MAX_NORD = 3.0;
const AUSSEN_MAX_SUED = 1.0;
const AUSSEN_MAX_OST = 2.2;
const AUSSEN_MAX_WEST = 2.0;
const AUSSEN_LAENGE = 18;

function profilFuer(d: number): number {
  if (d <= 0) return 0;
  const t = Math.min(1, d / AUSSEN_LAENGE) * (AUSSEN_PROFIL.length - 1);
  const i = Math.min(AUSSEN_PROFIL.length - 2, Math.floor(t));
  const f = t - i;
  return AUSSEN_PROFIL[i] + (AUSSEN_PROFIL[i + 1] - AUSSEN_PROFIL[i]) * f;
}

/** Bilineare Hoehe in lokalen Metern (x Ost, z Sued). */
export function heightAtLocal(lx: number, lz: number): number {
  if (!Number.isFinite(lx) || !Number.isFinite(lz)) return 0;
  const cx = Math.min(HOEHE_MAX_X, Math.max(HOEHE_MIN_X, lx));
  const cz = Math.min(HOEHE_MAX_Z, Math.max(HOEHE_MIN_Z, lz));
  const gx = (cx - HOEHE_X0) / HOEHE_STEP;
  const gz = (cz - HOEHE_Z0) / HOEHE_STEP;
  const i0 = Math.min(HOEHE_NX - 2, Math.max(0, Math.floor(gx)));
  const j0 = Math.min(HOEHE_NZ - 2, Math.max(0, Math.floor(gz)));
  const fx = Math.min(1, Math.max(0, gx - i0));
  const fz = Math.min(1, Math.max(0, gz - j0));
  const a = RASTER[j0 * HOEHE_NX + i0];
  const b = RASTER[j0 * HOEHE_NX + i0 + 1];
  const c = RASTER[(j0 + 1) * HOEHE_NX + i0];
  const d = RASTER[(j0 + 1) * HOEHE_NX + i0 + 1];
  const top = a + (b - a) * fx;
  const bot = c + (d - c) * fx;
  let h = top + (bot - top) * fz;
  const dx = lx - HOEHE_MAX_X;
  const dxw = HOEHE_MIN_X - lx;
  const dzs = lz - HOEHE_MAX_Z;
  const dzn = HOEHE_MIN_Z - lz;
  let rise = 0;
  if (dx > 0) rise = Math.max(rise, profilFuer(dx) * AUSSEN_MAX_OST);
  if (dxw > 0) rise = Math.max(rise, profilFuer(dxw) * AUSSEN_MAX_WEST);
  if (dzs > 0) rise = Math.max(rise, profilFuer(dzs) * AUSSEN_MAX_SUED);
  if (dzn > 0) rise = Math.max(rise, profilFuer(dzn) * AUSSEN_MAX_NORD);
  return h + rise;
}

/** Hoehe an Weltposition fuer einen Ort (world = center - local). */
export function heightAt(ort: OrtDef, wx: number, wz: number): number {
  // world = center - local (180-Grad-Drehung wie ortGeometry.worldToLocal).
  return heightAtLocal(ort.centerWorld.x - wx, ort.centerWorld.z - wz);
}

export interface TerrainNormal {
  x: number;
  y: number;
  z: number;
}

/** Einheitsnormale aus der Hoehenkarte (zentrale Differenz, 0,5 m). */
export function terrainNormalLocal(lx: number, lz: number, out: TerrainNormal = { x: 0, y: 1, z: 0 }): TerrainNormal {
  const d = HOEHE_STEP;
  const hx = (heightAtLocal(lx + d, lz) - heightAtLocal(lx - d, lz)) / (2 * d);
  const hz = (heightAtLocal(lx, lz + d) - heightAtLocal(lx, lz - d)) / (2 * d);
  const nx = -hx, ny = 1, nz = -hz;
  const len = Math.hypot(nx, ny, nz) || 1;
  out.x = nx / len; out.y = ny / len; out.z = nz / len;
  return out;
}

export function terrainNormalAt(ort: OrtDef, wx: number, wz: number, out: TerrainNormal = { x: 0, y: 1, z: 0 }): TerrainNormal {
  return terrainNormalLocal(ort.centerWorld.x - wx, ort.centerWorld.z - wz, out);
}

/** Neigung in Grad (0 = eben). */
export function terrainSlopeDegLocal(lx: number, lz: number): number {
  const n = terrainNormalLocal(lx, lz);
  return (Math.acos(Math.min(1, Math.max(-1, n.y))) * 180) / Math.PI;
}

/** Weicher Hoehen-Folger (0,1 s): kein Sprung, auch ueber Kuppenkanten. */
export function sanftFolgen(aktuell: number, ziel: number, dt: number, tauS = 0.1): number {
  if (!Number.isFinite(aktuell)) return ziel;
  if (dt <= 0) return aktuell;
  const k = 1 - Math.exp(-dt / Math.max(0.001, tauS));
  return aktuell + (ziel - aktuell) * k;
}

/** Kippwinkel (tiltX, tiltZ) fuer eine Figur, die bis `anteil` (0..1) der
 *  Gelaendeneigung mitkippt. Vorzeichen passt zu Euler XYZ (rot um Y). */
export function neigungAusNormal(n: TerrainNormal, anteil = 1): { tiltX: number; tiltZ: number } {
  const nx = n.x * anteil;
  const nz = n.z * anteil;
  return { tiltX: Math.asin(Math.max(-1, Math.min(1, nz))), tiltZ: -Math.asin(Math.max(-1, Math.min(1, nx))) };
}

/** K368: Kamera-Bodenhoehe gedaempft ueber 0,5 s, hoechstens 2 cm je Bild. */
export function kameraHoeheFolgen(aktuell: number, ziel: number, dt: number): number {
  if (!Number.isFinite(aktuell)) return ziel;
  let next = sanftFolgen(aktuell, ziel, dt, 0.5);
  const d = next - aktuell;
  if (d > 0.02) next = aktuell + 0.02;
  else if (d < -0.02) next = aktuell - 0.02;
  return next;
}
