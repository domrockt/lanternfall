/**
 * KARTE K507 (2. Stand): Feste Naesse-Karte des Friedhofs (Gelaende ist fest).
 *
 * Die Karte liegt im A-Kanal der vorhandenen Bodenmaske (ortGroundMask.ts):
 *   0.00..0.10  trocken
 *   0.10..0.25  feucht / dunkler Matsch
 *   0.25..0.58  nasser Matsch, glaenzend (ohne Wasserflaeche)
 *   >= 0.62     stehendes Wasser / Pfuetze (weicher Verlauf 20-50 cm)
 * Kein neuer Texturzugriff im Shader, keine zusaetzliche Abfrage.
 *
 * Pfuetzen sind wenige, grosse/ mittlere/ kleine, lang gezogene Blobs in
 * Mulden, Wegrinnen und am Teichufer (aus der Bodenhoehe geschnitten), mit
 * 20-50 cm Uebergang trocken -> feucht dunkel -> glaenzend -> Wasser.
 * Der nasse Matsch (25-35 % der Flaeche ohne Wasser) traegt den Laternen-
 * streifen ueberall, auch bei 0:30 und 1:00.
 */
import type { OrtDef } from "./types";
import { heightAtLocal, terrainSlopeDegLocal } from "./hoehe";
import { distToSegment, innerBounds, localToWorld, worldToLocal } from "./ortGeometry";

export const NASS_FELD_SIZE = 1024;
export const NASS_FELD_WORLD_M = 128;
/** Schwellen im A-Kanal (identisch in den Shadern). */
export const NASS_WET_SCHWELLE = 0.25;
export const NASS_PUD_SCHWELLE = 0.62;
/** Anteil des nassen Matschens (ohne Wasser) an der Innenflaeche. */
const ZIEL_MATSCH = 0.25;

function hash2(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, z: number, salt: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const fx = x - xi, fz = z - zi;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(xi, zi, salt), b = hash2(xi + 1, zi, salt);
  const c = hash2(xi, zi + 1, salt), d = hash2(xi + 1, zi + 1, salt);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, salt: number): number {
  let v = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < 3; o++) {
    v += vnoise(x, z, salt + o * 17) * amp;
    norm += amp;
    x = x * 2.03 + 11.7;
    z = z * 2.01 - 7.3;
    amp *= 0.5;
  }
  return v / norm;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export interface NassFeld {
  size: number;
  worldM: number;
  /** A-Kanal-Werte (0..255) auf 1024x1024 ueber 128 m Welt. */
  data: Uint8Array;
}

export interface NassKennzahlen {
  nassPct: number;
  pfuetzenPct: number;
  pfuetzenAnzahl: number;
  pfuetzenMaxM: number;
  matschPct: number;
}

function pfadKante(ort: OrtDef, lx: number, lz: number): number {
  let dPath = Infinity;
  for (const p of ort.paths) {
    const half = 0.80;
    for (let i = 0; i + 1 < p.points.length; i++) {
      const a = p.points[i], b = p.points[i + 1];
      const d = distToSegment(lx, lz, a.x, a.z, b.x, b.z) - half;
      if (d < dPath) dPath = d;
    }
  }
  return dPath;
}

function wasserAbstand(ort: OrtDef, lx: number, lz: number): number {
  let dWater = Infinity;
  for (const w of ort.water) {
    let d: number;
    if (w.shape === "ellipse") {
      const rx = Math.max(1e-4, w.w * 0.5), rz = Math.max(1e-4, w.d * 0.5);
      const q = Math.hypot((lx - w.x) / rx, (lz - w.z) / rz);
      d = (q - 1) * Math.min(rx, rz);
    } else {
      d = Math.max(Math.abs(lx - w.x) - w.w * 0.5, Math.abs(lz - w.z) - w.d * 0.5);
    }
    if (d < dWater) dWater = d;
  }
  return dWater;
}

/** Feuchte-Kerne (Mulden/Plaza/Plateau), damit der nasse Matsch ueberall
 *  zusammenhaengend liegt und auch bei 0:30/1:00/4:00/7:30 sichtbar ist. */
const FEUCHTE_KERNE: [number, number, number, number][] = [
  [-23.0, -20.0, 8.0, 0.38],
  [-15.0, -19.0, 5.5, 0.22],
  [-17.0, -27.0, 6.0, 0.30],
  [-5.0, 9.5, 8.5, 0.40],
  [18.0, 20.0, 7.0, 0.28],
  [22.0, 0.0, 7.0, 0.22],
  [-28.0, 20.0, 7.0, 0.22],
];

/** Feuchte-Rohwert an einem lokalen Punkt (ohne Pfuetzen). */
function feuchteRoh(
  lx: number, lz: number, h: number, slopeDeg: number,
  dPath: number, dWater: number, avgH: number,
): number {
  const hollow = Math.min(1, Math.max(-1, (avgH - h) * 2.6));
  const low = 1 - smoothstep(-0.3, 1.7, h);
  const pathK = 1 - smoothstep(-0.25, 1.25, dPath);
  const shoulder = smoothstep(-0.05, 0.45, dPath) * (1 - smoothstep(0.65, 2.1, dPath));
  const shore = 1 - smoothstep(-0.05, 2.4, dWater);
  const n1 = fbm(lx * 0.16 + 3.1, lz * 0.16 + 7.7, 0x71);
  const n2 = fbm(lx * 0.50 + 11.3, lz * 0.50 + 4.2, 0x72);
  const n3 = fbm(lx * 1.35 + 5.0, lz * 1.35 + 9.0, 0x74);
  let kern = 0;
  for (const [kx, kz, kr, kw] of FEUCHTE_KERNE) {
    const d2 = (lx - kx) * (lx - kx) + (lz - kz) * (lz - kz);
    if (d2 < kr * kr * 4) kern += kw * Math.exp(-d2 / (kr * kr));
  }
  let v = low * 0.04 + pathK * 0.38 + shoulder * 0.12 + shore * 0.12
    + hollow * 0.10 + kern + (n1 - 0.5) * 1.15 + (n2 - 0.5) * 0.32 + (n3 - 0.5) * 0.08;
  // Auf steilen Haengen (Wasser laeuft ab) leicht weniger nass.
  v *= 1 - 0.12 * smoothstep(10, 24, slopeDeg);
  return v;
}

interface Pfuetze {
  x: number; z: number; a: number; b: number; ang: number;
  depth: number; seed: number; h: number;
}
type PfuetzeDef = Omit<Pfuetze, "h">;

/**
 * Pfuetzen (lokal x Ost, z Sued): 8 Gruppen mit je 6 Pfuetzen
 * (1 grosse, 3 mittlere, 2 kleine). Die Gruppen liegen so, dass die
 * Referenzbilder 0:30/1:00/4:00/7:30 je genau eine Gruppe (hoechstens 6)
 * sehen; die uebrigen Gruppen fuellen die Flaeche auf 5-9 % Wasser.
 */
const PUDDELN: PfuetzeDef[] = [
  // --- NW-Plateau / Nordweg (0:30, 1:00, 7:30) ---
  { x: -11.5, z: -26.0, a: 2.40, b: 1.00, ang: 90, depth: 0.050, seed: 101 }, // gross
  { x: -18.5, z: -26.3, a: 1.70, b: 0.90, ang: 5, depth: 0.040, seed: 102 },  // mittel
  { x: -24.5, z: -24.3, a: 1.65, b: 0.88, ang: 5, depth: 0.040, seed: 103 },  // mittel
  { x: -8.8, z: -27.2, a: 1.60, b: 0.88, ang: 80, depth: 0.040, seed: 104 },  // mittel
  { x: -27.0, z: -16.5, a: 0.95, b: 0.56, ang: 20, depth: 0.035, seed: 105 }, // klein
  { x: -14.2, z: -28.6, a: 0.85, b: 0.50, ang: 10, depth: 0.035, seed: 106 }, // klein
  // --- Sued-Platz / Mulde (4:00) ---
  { x: -15.6, z: 13.8, a: 3.00, b: 1.45, ang: 75, depth: 0.060, seed: 201 }, // gross (Mulde)
  { x: 2.2, z: 12.5, a: 2.00, b: 1.08, ang: 20, depth: 0.040, seed: 202 },    // mittel
  { x: -13.5, z: 8.5, a: 1.95, b: 1.02, ang: 5, depth: 0.040, seed: 203 },    // mittel
  { x: -4.0, z: 13.5, a: 1.90, b: 1.00, ang: 15, depth: 0.040, seed: 204 },   // mittel
  { x: -1.0, z: 5.5, a: 1.08, b: 0.64, ang: 0, depth: 0.035, seed: 205 },     // klein
  { x: -11.0, z: 5.0, a: 1.00, b: 0.60, ang: 30, depth: 0.035, seed: 206 },   // klein
  // --- Nordost ---
  { x: 30.0, z: -22.0, a: 3.00, b: 1.45, ang: 85, depth: 0.050, seed: 301 },
  { x: 31.4, z: -27.7, a: 2.00, b: 1.08, ang: 50, depth: 0.040, seed: 302 },
  { x: 33.4, z: -17.7, a: 2.00, b: 1.08, ang: 95, depth: 0.040, seed: 303 },
  { x: 26.0, z: -22.2, a: 2.00, b: 1.08, ang: 80, depth: 0.040, seed: 304 },
  { x: 25.6, z: -27.5, a: 1.08, b: 0.64, ang: 105, depth: 0.035, seed: 305 },
  { x: 28.7, z: -15.2, a: 1.08, b: 0.64, ang: 60, depth: 0.035, seed: 306 },
  // --- Ost ---
  { x: 24.0, z: 8.0, a: 3.00, b: 1.45, ang: 40, depth: 0.050, seed: 401 },
  { x: 20.9, z: 3.0, a: 1.95, b: 1.04, ang: 5, depth: 0.040, seed: 402 },
  { x: 29.4, z: 8.6, a: 1.95, b: 1.04, ang: 50, depth: 0.040, seed: 403 },
  { x: 21.1, z: 10.7, a: 1.90, b: 1.00, ang: 35, depth: 0.040, seed: 404 },
  { x: 17.1, z: 7.2, a: 1.08, b: 0.64, ang: 60, depth: 0.035, seed: 405 },
  { x: 27.9, z: 13.7, a: 1.08, b: 0.64, ang: 15, depth: 0.035, seed: 406 },
  // --- Suedost / Teichufer ---
  { x: 16.0, z: 24.0, a: 3.00, b: 1.45, ang: 60, depth: 0.050, seed: 501 },
  { x: 16.0, z: 17.0, a: 2.00, b: 1.08, ang: 111, depth: 0.040, seed: 502 },
  { x: 22.0, z: 26.0, a: 2.00, b: 1.08, ang: 18, depth: 0.040, seed: 503 },
  { x: 30.0, z: 25.0, a: 2.00, b: 1.08, ang: 130, depth: 0.040, seed: 504 },
  { x: 32.0, z: 21.0, a: 1.08, b: 0.64, ang: 97, depth: 0.035, seed: 505 },
  { x: 31.0, z: 14.0, a: 1.00, b: 0.60, ang: 49, depth: 0.035, seed: 506 },
  // --- Sued ---
  { x: -11.0, z: 21.5, a: 3.00, b: 1.45, ang: 10, depth: 0.050, seed: 601 },
  { x: -16.2, z: 18.7, a: 2.00, b: 1.08, ang: -15, depth: 0.040, seed: 602 },
  { x: -6.0, z: 19.3, a: 2.00, b: 1.08, ang: 30, depth: 0.040, seed: 603 },
  { x: -12.2, z: 25.3, a: 1.95, b: 1.02, ang: 15, depth: 0.040, seed: 604 },
  { x: -17.4, z: 24.3, a: 1.08, b: 0.64, ang: 40, depth: 0.035, seed: 605 },
  { x: -4.8, z: 24.5, a: 1.08, b: 0.64, ang: -5, depth: 0.035, seed: 606 },
  // --- Suedwest ---
  { x: -29.0, z: 4.0, a: 3.00, b: 1.45, ang: 70, depth: 0.050, seed: 701 },
  { x: -29.2, z: -1.9, a: 2.00, b: 1.08, ang: 35, depth: 0.040, seed: 702 },
  { x: -24.6, z: 7.2, a: 2.00, b: 1.08, ang: 80, depth: 0.040, seed: 703 },
  { x: -32.9, z: 4.9, a: 2.00, b: 1.08, ang: 65, depth: 0.040, seed: 704 },
  { x: -34.6, z: -0.1, a: 1.08, b: 0.64, ang: 90, depth: 0.035, seed: 705 },
  { x: -28.5, z: 10.9, a: 1.08, b: 0.64, ang: 45, depth: 0.035, seed: 706 },
  // --- Suedwest-Sued ---
  { x: -27.0, z: 23.0, a: 3.00, b: 1.45, ang: 90, depth: 0.050, seed: 801 },
  { x: -24.0, z: 18.0, a: 2.00, b: 1.08, ang: 10, depth: 0.040, seed: 802 },
  { x: -32.0, z: 22.0, a: 2.00, b: 1.08, ang: 80, depth: 0.040, seed: 803 },
  { x: -28.0, z: 14.0, a: 1.95, b: 1.02, ang: 15, depth: 0.040, seed: 804 },
  { x: -33.0, z: 16.0, a: 1.08, b: 0.64, ang: 60, depth: 0.035, seed: 805 },
  { x: -24.0, z: 22.0, a: 1.00, b: 0.60, ang: 0, depth: 0.035, seed: 806 },
];

const CACHE = new WeakMap<OrtDef, NassFeld>();

function inObstacle(ort: OrtDef, lx: number, lz: number): boolean {
  for (const o of ort.obstacles) {
    if (!o.blocksMovement) continue;
    if (o.shape === "circle") {
      const r = o.r ?? 0;
      if ((lx - o.x) ** 2 + (lz - o.z) ** 2 <= r * r) return true;
    } else {
      if (Math.abs(lx - o.x) <= (o.w ?? 0) * 0.5 && Math.abs(lz - o.z) <= (o.d ?? 0) * 0.5) return true;
    }
  }
  return false;
}

/** Signierter Abstand (m) zu einem lang gezogenen Pfuetzen-Blob (negativ innen). */
function pfuetzeAbstand(p: Pfuetze, lx: number, lz: number, h: number): number {
  const ang = (p.ang * Math.PI) / 180;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  // Hauptlobe + 1-2 versetzte Nebenloben entlang der langen Achse ->
  // zusammenhaengende, in Wegrinnen/Mulden lang gezogene Form.
  const grosse = p.a > 2.3;
  const mittel = p.a > 1.25;
  const lobes: [number, number, number, number][] = [[0, 0, 1, 1]];
  if (grosse) {
    lobes.push([-0.58, 0.05, 0.58, 0.78], [0.62, -0.06, 0.54, 0.72]);
  } else if (mittel) {
    lobes.push([0.45, -0.04, 0.56, 0.80]);
  }
  let best = Infinity;
  const th = Math.atan2(lz - p.z, lx - p.x);
  const wob = 1
    + 0.10 * Math.sin(3 * th + p.seed * 1.7)
    + 0.06 * Math.sin(5 * th + p.seed * 2.3)
    + 0.04 * Math.sin(7 * th + p.seed * 0.9);
  for (const [ox, oz, ka, kb] of lobes) {
    const dx = lx - p.x - (ca * ox * p.a - sa * oz * p.b);
    const dz = lz - p.z - (sa * ox * p.a + ca * oz * p.b);
    const u = ca * dx + sa * dz;
    const v = -sa * dx + ca * dz;
    const a = p.a * ka * wob, b = p.b * kb * wob;
    const f = (u * u) / (a * a) + (v * v) / (b * b);
    const g = 2 * Math.sqrt((u * u) / (a * a * a * a) + (v * v) / (b * b * b * b)) + 1e-6;
    const d = (f - 1) / g;
    if (d < best) best = d;
  }
  // Unregelmaessige Kante aus Weltkoordinaten (kein Kreis, keine Ellipse).
  best += (fbm(lx * 0.85 + 2.3, lz * 0.85 + 5.1, 0x51) - 0.5) * 0.42;
  best += (fbm(lx * 2.10 + 7.7, lz * 2.10 + 1.9, 0x52) - 0.5) * 0.16;
  // Form aus der echten Bodenhoehe: hoeherer Boden schneidet den Rand,
  // tiefere Mulden erweitern ihn leicht (Steine/hohe Stellen ragen heraus).
  const dH = h - p.h;
  if (dH > p.depth) best += (dH - p.depth) * 3.2;
  else if (dH < 0) best -= Math.min(0.30, -dH * 1.1);
  return best;
}

/** Baut die feste Naesse-Karte (einmal je Ort, deterministisch). */
export function buildNassFeld(ort: OrtDef): NassFeld {
  const cached = CACHE.get(ort);
  if (cached) return cached;
  const N = NASS_FELD_SIZE;
  const S = NASS_FELD_WORLD_M;
  const cell = S / N;
  const data = new Uint8Array(N * N);

  const ib = innerBounds(ort);
  const pad = 6;
  const x0 = Math.max(0, Math.floor(((ort.centerWorld.x - (ib.maxX + pad)) / S) * N));
  const x1 = Math.min(N - 1, Math.ceil(((ort.centerWorld.x - (ib.minX - pad)) / S) * N));
  const z0 = Math.max(0, Math.floor(((ort.centerWorld.z - (ib.maxZ + pad)) / S) * N));
  const z1 = Math.min(N - 1, Math.ceil(((ort.centerWorld.z - (ib.minZ - pad)) / S) * N));
  const W = x1 - x0 + 1, H = z1 - z0 + 1;
  const hGrid = new Float32Array(W * H);
  const lxGrid = new Float32Array(W * H);
  const lzGrid = new Float32Array(W * H);
  const slopeGrid = new Float32Array(W * H);
  for (let py = 0; py < H; py++) {
    const wz = (z0 + py + 0.5) * cell;
    for (let px = 0; px < W; px++) {
      const wx = (x0 + px + 0.5) * cell;
      const l = worldToLocal(ort, wx, wz);
      const i = py * W + px;
      lxGrid[i] = l.x; lzGrid[i] = l.z;
      hGrid[i] = heightAtLocal(l.x, l.z);
    }
  }
  const wetRoh = new Float32Array(W * H);
  const innerMask = new Uint8Array(W * H);
  const innerVals: number[] = [];
  const nb = 6; // 0.75 m Nachbarschaft fuer Mulden
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const i = py * W + px;
      const lx = lxGrid[i], lz = lzGrid[i], h = hGrid[i];
      const hL = hGrid[py * W + Math.max(0, px - 2)];
      const hR = hGrid[py * W + Math.min(W - 1, px + 2)];
      const hU = hGrid[Math.max(0, py - 2) * W + px];
      const hD = hGrid[Math.min(H - 1, py + 2) * W + px];
      const gx = (hR - hL) / (4 * cell), gz = (hD - hU) / (4 * cell);
      const slope = (Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI;
      slopeGrid[i] = slope;
      const hLL = hGrid[py * W + Math.max(0, px - nb)];
      const hRR = hGrid[py * W + Math.min(W - 1, px + nb)];
      const hUU = hGrid[Math.max(0, py - nb) * W + px];
      const hDD = hGrid[Math.min(H - 1, py + nb) * W + px];
      const avg = (hLL + hRR + hUU + hDD) * 0.25;
      const dPath = pfadKante(ort, lx, lz);
      const dWater = wasserAbstand(ort, lx, lz);
      const f = feuchteRoh(lx, lz, h, slope, dPath, dWater, avg);
      wetRoh[i] = f;
      const wx = (x0 + px + 0.5) * cell, wz = (z0 + py + 0.5) * cell;
      const inInner = wx >= ort.centerWorld.x - ib.maxX && wx <= ort.centerWorld.x - ib.minX
        && wz >= ort.centerWorld.z - ib.maxZ && wz <= ort.centerWorld.z - ib.minZ;
      if (inInner) { innerMask[i] = 1; innerVals.push(f); }
    }
  }
  innerVals.sort((a, b) => a - b);
  const q = (p: number): number => innerVals.length
    ? innerVals[Math.min(innerVals.length - 1, Math.max(0, Math.floor(p * (innerVals.length - 1))))]
    : p;
  // Quantil-Abbildung: 25 % der Innenflaeche nass (A >= 0.25) ohne Pfuetzen;
  // Pfuetzenraender erweitern den nassen Matsch auf 25-35 % gesamt.
  const pGrenzen = [0.25, 0.55, 0.74, 0.83, 0.91, 0.97, 1.0];
  const aWerte = [0.0, 0.06, 0.25, 0.40, 0.50, 0.56, 0.56];
  const vGrenzen = pGrenzen.map(q);
  const basisA = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const v = wetRoh[i];
    let a = 0;
    if (v >= vGrenzen[vGrenzen.length - 1]) a = aWerte[aWerte.length - 1];
    else if (v <= vGrenzen[0]) a = 0;
    else {
      for (let k = 0; k + 1 < vGrenzen.length; k++) {
        if (v <= vGrenzen[k + 1]) {
          const t = (v - vGrenzen[k]) / Math.max(1e-9, vGrenzen[k + 1] - vGrenzen[k]);
          a = aWerte[k] + (aWerte[k + 1] - aWerte[k]) * t;
          break;
        }
      }
    }
    basisA[i] = a;
  }

  // Pfuetzen mit weichem Uebergang (trocken -> feucht dunkel -> glaenzend -> Wasser).
  const wetS = new Float32Array(basisA);
  for (const p of PUDDELN) {
    const p2: Pfuetze = { ...p, h: heightAtLocal(p.x, p.z) };
    const rMax = Math.max(p.a, p.b) * 1.55 + 0.55;
    const px0 = Math.max(0, Math.floor((ort.centerWorld.x - (p.x + rMax)) / cell - 0.5 - x0));
    const px1 = Math.min(W - 1, Math.ceil((ort.centerWorld.x - (p.x - rMax)) / cell - 0.5 - x0));
    const py0 = Math.max(0, Math.floor((ort.centerWorld.z - (p.z + rMax)) / cell - 0.5 - z0));
    const py1 = Math.min(H - 1, Math.ceil((ort.centerWorld.z - (p.z - rMax)) / cell - 0.5 - z0));
    for (let py = py0; py <= py1; py++) {
      for (let px = px0; px <= px1; px++) {
        const i = py * W + px;
        const lx = lxGrid[i], lz = lzGrid[i];
        const dx = lx - p.x, dz = lz - p.z;
        if (dx * dx + dz * dz > rMax * rMax) continue;
        if (inObstacle(ort, lx, lz)) continue;
        const slope = slopeGrid[i];
        if (slope > 5.0) continue;
        let d = pfuetzeAbstand(p2, lx, lz, hGrid[i]);
        // Steile Kanten schieben die Wasserlinie weich zurueck.
        if (slope > 3.5) d += (slope - 3.5) * 0.18;
        if (d > 0.50) continue;
        let prof: number;
        if (d <= -0.10) prof = 0.94;
        else if (d <= 0.10) prof = 0.94 + (0.58 - 0.94) * smoothstep(-0.10, 0.10, d);
        else prof = 0.58 * (1 - smoothstep(0.10, 0.50, d));
        if (prof > wetS[i]) wetS[i] = prof;
      }
    }
  }
  // Keine Pfuetze an Haengen ueber 6 Grad (0,5-m-Normalen des Gelaendes):
  // solche Zellen bleiben hoechstens nasser Matsch.
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const i = py * W + px;
      let a = Math.min(1, Math.max(0, wetS[i]));
      if (a >= NASS_PUD_SCHWELLE && terrainSlopeDegLocal(lxGrid[i], lzGrid[i]) > 6.0) a = 0.55;
      wetS[i] = a;
    }
  }
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const i = py * W + px;
      data[(z0 + py) * N + (x0 + px)] = Math.round(Math.min(1, Math.max(0, wetS[i])) * 255);
    }
  }
  const feld: NassFeld = { size: N, worldM: S, data };
  CACHE.set(ort, feld);
  return feld;
}

/** A-Kanal-Wert (0..255) an einer Weltposition. */
export function nassWertAt(ort: OrtDef, wx: number, wz: number): number {
  const f = buildNassFeld(ort);
  const px = Math.min(f.size - 1, Math.max(0, Math.floor((wx / f.worldM) * f.size)));
  const py = Math.min(f.size - 1, Math.max(0, Math.floor((wz / f.worldM) * f.size)));
  return f.data[py * f.size + px];
}

/** Steht die Figur in einer Pfuetze (fuer Ringe)? */
export function inPfuetzeAt(ort: OrtDef, wx: number, wz: number): boolean {
  return nassWertAt(ort, wx, wz) >= Math.round(0.80 * 255);
}

/** Kennzahlen ueber die Innenflaeche (Tests/Waechter). */
export function nassKennzahlen(ort: OrtDef): NassKennzahlen {
  const f = buildNassFeld(ort);
  const ib = innerBounds(ort);
  const cell = f.worldM / f.size;
  let n = 0, nass = 0, pud = 0, matsch = 0;
  const seen = new Uint8Array(f.size * f.size);
  let anzahl = 0, maxM = 0;
  const stack: number[] = [];
  for (let py = 0; py < f.size; py++) {
    const wz = (py + 0.5) * cell;
    for (let px = 0; px < f.size; px++) {
      const wx = (px + 0.5) * cell;
      const l = worldToLocal(ort, wx, wz);
      if (l.x < ib.minX || l.x > ib.maxX || l.z < ib.minZ || l.z > ib.maxZ) continue;
      n++;
      const v = f.data[py * f.size + px] / 255;
      if (v >= NASS_WET_SCHWELLE) nass++;
      if (v >= NASS_PUD_SCHWELLE) pud++;
      else if (v >= NASS_WET_SCHWELLE) matsch++;
    }
  }
  // Pfuetzen-Komponenten (nur Innenflaeche) fuer Groesse/Anzahl.
  for (let py = 0; py < f.size; py++) {
    const wz = (py + 0.5) * cell;
    for (let px = 0; px < f.size; px++) {
      const idx = py * f.size + px;
      if (seen[idx] || f.data[idx] / 255 < NASS_PUD_SCHWELLE) continue;
      const wx = (px + 0.5) * cell;
      const l = worldToLocal(ort, wx, wz);
      if (l.x < ib.minX || l.x > ib.maxX || l.z < ib.minZ || l.z > ib.maxZ) continue;
      stack.length = 0;
      stack.push(idx);
      seen[idx] = 1;
      let minX = px, maxX = px, minZ = py, maxZ = py, cnt = 0;
      while (stack.length) {
        const cur = stack.pop()!;
        const cx = cur % f.size, cy = (cur / f.size) | 0;
        cnt++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minZ) minZ = cy;
        if (cy > maxZ) maxZ = cy;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = cx + dx, nz = cy + dz;
          if (nx < 0 || nz < 0 || nx >= f.size || nz >= f.size) continue;
          const ni = nz * f.size + nx;
          if (seen[ni] || f.data[ni] / 255 < NASS_PUD_SCHWELLE) continue;
          const nw = (nx + 0.5) * cell, nzz = (nz + 0.5) * cell;
          const nl = worldToLocal(ort, nw, nzz);
          if (nl.x < ib.minX || nl.x > ib.maxX || nl.z < ib.minZ || nl.z > ib.maxZ) continue;
          seen[ni] = 1;
          stack.push(ni);
        }
      }
      if (cnt >= 2) {
        anzahl++;
        maxM = Math.max(maxM, Math.max(maxX - minX + 1, maxZ - minZ + 1) * cell);
      }
    }
  }
  return {
    nassPct: n ? (nass / n) * 100 : 0,
    pfuetzenPct: n ? (pud / n) * 100 : 0,
    pfuetzenAnzahl: anzahl,
    pfuetzenMaxM: maxM,
    matschPct: n ? (matsch / n) * 100 : 0,
  };
}

/** K507 (3. Stand): laengliche Mikro-Glanzstellen + Rauheit 0.25..0.50.
 *  Aus Weltkoordinaten (kein Texturzugriff, kein Zeit-Term -> stabil beim Gehen). */
export const NASS_ROUGH_MIN = 0.25;
export const NASS_ROUGH_MAX = 0.50;
export const NASS_LANTERN_MAX_M = 2.5;

export const NASS_GLINT_GLSL = /* glsl */ `
// K507: laengliche Glanzstellen (lang 0.35-0.5 m, schmal 0.08-0.12 m) und
// wechselnde Rauheit 0.25..0.50 aus Weltkoordinaten; kein Zeit-Term, keine
// Textur -> einzelne Punkte, die beim Gehen nicht flimmern.
vec3 nassMicroN(vec2 p, out float nRoughOut, out float nPatchOut) {
  float c1 = 0.82, s1 = 0.57;
  vec2 a = vec2(c1 * p.x - s1 * p.y, s1 * p.x + c1 * p.y);
  float c2 = 0.42, s2 = 0.91;
  vec2 b = vec2(c2 * p.x - s2 * p.y, s2 * p.x + c2 * p.y);
  vec2 qa = vec2(a.x * 2.6, a.y * 8.5);
  vec2 qb = vec2(b.x * 5.0, b.y * 13.5);
  float e = 0.18;
  float a0 = gNoise2(qa + vec2(1.7, 4.3));
  float ax = gNoise2(qa + vec2(e, 0.0) + vec2(1.7, 4.3));
  float az = gNoise2(qa + vec2(0.0, e) + vec2(1.7, 4.3));
  float b0 = gNoise2(qb + vec2(7.1, 2.9));
  float bx = gNoise2(qb + vec2(e, 0.0) + vec2(7.1, 2.9));
  float bz = gNoise2(qb + vec2(0.0, e) + vec2(7.1, 2.9));
  vec2 ga = vec2((ax - a0) * 2.6, (az - a0) * 8.5) / e;
  vec2 gb = vec2((bx - b0) * 5.0, (bz - b0) * 13.5) / e;
  vec2 gaw = vec2(c1 * ga.x + s1 * ga.y, -s1 * ga.x + c1 * ga.y);
  vec2 gbw = vec2(c2 * gb.x + s2 * gb.y, -s2 * gb.x + c2 * gb.y);
  vec2 grad = gaw * 0.070 + gbw * 0.042;
  vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));
  float v = a0 * 0.62 + b0 * 0.38;
  nRoughOut = mix(0.50, 0.25, smoothstep(0.30, 0.72, v));
  nPatchOut = smoothstep(0.52, 0.74, v);
  return n;
}
`;

/** Ersatz fuer den alten Naeße/Pfuetzen-Block im PC-Boden (GROUND_MAP_CHUNK). */
export const NASS_PC_MAP = /* glsl */ `
    // K507 (3. Stand): A = weicher Verlauf trocken -> feucht dunkel -> glaenzend -> Wasser.
    float nWetA = clamp(gWetMask, 0.0, 1.0);
    float wet = smoothstep(0.08, 0.26, nWetA) * uGroundWet;
    // Streifen/Glanz nur wo die Naesse-Karte nass sagt (A >= 0.25), trocken 0.
    float nWetGate = smoothstep(0.25, 0.32, nWetA) * uGroundWet;
    float nGloss = nWetGate;
    float puddle = smoothstep(0.55, 0.82, nWetA);
    float rim = 0.0;
    float pathWet = max(nWetGate, wet * 0.25);
    gNassK = nGloss;
    gPudK = puddle;
    gRimK = 0.0;
    gNassWetA = nWetA;
    // Normalkarte (NRH) und Rauheit 0.25..0.50 fuer die Spiegelung.
    vec2 nNrhN = nrh.rg * 2.0 - 1.0;
    gNassN = normalize(vec3(nNrhN.x * 0.85, 1.0, nNrhN.y * 0.85));
    gNassRough = clamp(0.25 + nrh.b * 0.33, 0.25, 0.50);
    // Nasser Matsch: 30-40 % dunkler, kuehler, Textur/Steine bleiben sichtbar.
    col *= mix(vec3(1.0), vec3(0.58, 0.60, 0.64), wet);
    // Pfuetze: Wasser bei Nacht dunkel (dunkler Himmel), nie einheitlich grau;
    // Steine/Gras/Fussspuren bleiben schwach in der Textur sichtbar.
    col = mix(col, col * vec3(0.13, 0.15, 0.19), puddle);
`;

/** Ersatz fuer den alten Naeße/Pfuetzen-Block im Tablet-Boden. */
export const NASS_TABLET_MAP = /* glsl */ `
    // K507 (3. Stand): A = weicher Verlauf trocken -> feucht dunkel -> glaenzend -> Wasser.
    float nWetA = clamp(gWetMask, 0.0, 1.0);
    float wet = smoothstep(0.08, 0.26, nWetA) * uGroundWet;
    float nWetGate = smoothstep(0.25, 0.32, nWetA) * uGroundWet;
    float nGloss = nWetGate;
    puddle = smoothstep(0.55, 0.82, nWetA);
    pathWet = max(nWetGate, wet * 0.25);
    nNassWetA = nWetA;
    col *= mix(vec3(1.0), vec3(0.58, 0.60, 0.64), wet);
    col = mix(col, col * vec3(0.13, 0.15, 0.19), puddle);
`;

/** Laengliche Glanzstellen, weicher Pfuetzen-Himmelsrand und Mondpunkte (PC). */
export const NASS_PC_SHEEN = /* glsl */ `
  {
    // K507 (3. Stand): Glanz nur auf nassem Boden (A >= 0.25), trocken exakt 0.
    float nSheenA = clamp(gNassWetA, 0.0, 1.0);
    float nWetGate = smoothstep(0.25, 0.32, nSheenA);
    vec3 nV = normalize(cameraPosition - vGroundWorld);
    vec2 nP = vGroundWorld.xz;
    float nRoughP; float nPatch; vec3 nMicro = nassMicroN(nP, nRoughP, nPatch);
    float nRough = clamp(gNassRough + (nRoughP - 0.375) * 0.16, 0.25, 0.50);
    // Normalkarte in die Spiegelung + laengliche Mikro-Glanzstellen.
    vec3 nN = normalize(vec3(gNassN.x * 0.65 + nMicro.x * 1.00, nMicro.y, gNassN.z * 0.65 + nMicro.z * 1.00));
    float nPud = gPudK;
    float nMud = nWetGate * (1.0 - nPud);
    float nRoughMix = clamp((nRough - 0.25) / 0.25, 0.0, 1.0);
    float nExpo = mix(76.0, 12.0, nRoughMix);
    // Warmes Laternen-Glanzlicht: halb so hell, am hellsten nah der Laterne,
    // ab 2.5 m horizontal exakt 0, gedeckelt (nie heller als die Laterne).
    vec3 nLw = uGroundLanternPos - vGroundWorld;
    float nLd2 = max(dot(nLw, nLw), 2.25);
    float nLh = length(nLw.xz);
    vec3 nLwD = nLw * inversesqrt(max(dot(nLw, nLw), 1e-4));
    vec3 nHl = normalize(nLwD + nV);
    float nSpecL = pow(max(dot(nN, nHl), 0.0), nExpo);
    float nNear = clamp(1.0 - nLh / 2.5, 0.0, 1.0);
    nNear *= nNear;
    float nWarmI = nSpecL * nPatch * nNear / nLd2;
    vec3 nWarm = vec3(1.0, 0.40, 0.12) * nWarmI * 6.0;
    nWarm = min(nWarm, vec3(0.34, 0.136, 0.041));
    gl_FragColor.rgb += nWarm * nMud;
    // Pfuetze: weiter dunkel, weicher Himmelsschein nur am hinteren Rand
    // (Fresnel + Randband + Normale der Naesse-Karte vom Betrachter weg).
    vec2 nDxw = dFdx(vGroundWorld.xz);
    vec2 nDyw = dFdy(vGroundWorld.xz);
    float nDet = nDxw.x * nDyw.y - nDxw.y * nDyw.x;
    float nDxa = dFdx(nSheenA);
    float nDya = dFdy(nSheenA);
    vec2 nGrad = vec2(nDxa * nDyw.y - nDya * nDxw.y, nDxw.x * nDya - nDyw.x * nDxa) / (abs(nDet) > 1e-8 ? nDet : 1e-8);
    float nGradL = length(nGrad);
    vec2 nOut = nGradL > 1e-5 ? -nGrad / nGradL : vec2(0.0);
    vec2 nAway = normalize(vGroundWorld.xz - cameraPosition.xz + vec2(1e-4, 0.0));
    float nBack = smoothstep(0.05, 0.75, dot(nOut, nAway));
    float nRim = smoothstep(0.54, 0.72, nSheenA) * (1.0 - smoothstep(0.88, 0.95, nSheenA));
    float nFres = pow(1.0 - clamp(nV.y, 0.0, 1.0), 2.0);
    float nSky = nPud * nRim * nBack * (0.35 + 0.65 * nFres);
    gl_FragColor.rgb += vec3(0.22, 0.25, 0.29) * nSky * 0.38;
    // Mond: kalt und schwach, einzelne Glanzpunkte im nassen Matsch in
    // Mondrichtung, ohne Zeit-Term (kein Flimmern beim Gehen).
    vec3 nLm = normalize(vec3(0.370405, 0.5, 0.782815));
    vec3 nHm = normalize(nLm + nV);
    vec3 nRf = vec3(-nV.x, nV.y, -nV.z);
    float nMoonGate = pow(max(dot(nRf, nLm), 0.0), 14.0);
    float nSpecM = pow(max(dot(nN, nHm), 0.0), mix(42.0, 8.0, nRoughMix));
    float nPatchM = smoothstep(0.74, 0.90, nPatch);
    vec3 nCool = vec3(0.30, 0.38, 0.50) * nSpecM * nPatchM * nMoonGate * 0.11;
    gl_FragColor.rgb += nCool * nMud;
  }
`;

/** Ersatz fuer den alten Tablet-Glanzblock (Vd/LwD/Lm/outCol sind vorhanden). */
export const NASS_TABLET_SHEEN = /* glsl */ `
  {
    float nSheenA = clamp(nNassWetA, 0.0, 1.0);
    // K566: trockener Boden (A<=0.25) hat exakt 0 Glanz; teuren Mikro-Normalen-
    // Block (6 Rauschabfragen) nur auf nassem Boden rechnen (Tablet-GPU).
    if (nSheenA > 0.25) {
    float nWetGate = smoothstep(0.25, 0.32, nSheenA);
    vec3 nV = normalize(uCamPos - vGroundWorld);
    vec2 nP = vGroundWorld.xz;
    float nRoughP; float nPatch; vec3 nMicro = nassMicroN(nP, nRoughP, nPatch);
    float nRough = clamp(nRoughP, 0.25, 0.50);
    vec3 nN = normalize(nMicro);
    float nPud = puddle;
    float nMud = nWetGate * (1.0 - nPud);
    float nRoughMix = clamp((nRough - 0.25) / 0.25, 0.0, 1.0);
    float nExpo = mix(76.0, 12.0, nRoughMix);
    vec3 nLw = uLanternPos - vGroundWorld;
    float nLd2 = max(dot(nLw, nLw), 2.25);
    float nLh = length(nLw.xz);
    vec3 nLwD = nLw * inversesqrt(max(dot(nLw, nLw), 1e-4));
    vec3 nHl = normalize(nLwD + nV);
    float nSpecL = pow(max(dot(nN, nHl), 0.0), nExpo);
    float nNear = clamp(1.0 - nLh / 2.5, 0.0, 1.0);
    nNear *= nNear;
    float nWarmI = nSpecL * nPatch * nNear / nLd2;
    vec3 nWarm = vec3(1.0, 0.40, 0.12) * nWarmI * 6.0;
    nWarm = min(nWarm, vec3(0.34, 0.136, 0.041));
    outCol += nWarm * nMud;
    vec2 nDxw = dFdx(vGroundWorld.xz);
    vec2 nDyw = dFdy(vGroundWorld.xz);
    float nDet = nDxw.x * nDyw.y - nDxw.y * nDyw.x;
    float nDxa = dFdx(nSheenA);
    float nDya = dFdy(nSheenA);
    vec2 nGrad = vec2(nDxa * nDyw.y - nDya * nDxw.y, nDxw.x * nDya - nDyw.x * nDxa) / (abs(nDet) > 1e-8 ? nDet : 1e-8);
    float nGradL = length(nGrad);
    vec2 nOut = nGradL > 1e-5 ? -nGrad / nGradL : vec2(0.0);
    vec2 nAway = normalize(vGroundWorld.xz - uCamPos.xz + vec2(1e-4, 0.0));
    float nBack = smoothstep(0.05, 0.75, dot(nOut, nAway));
    float nRim = smoothstep(0.54, 0.72, nSheenA) * (1.0 - smoothstep(0.88, 0.95, nSheenA));
    float nFres = pow(1.0 - clamp(nV.y, 0.0, 1.0), 2.0);
    float nSky = nPud * nRim * nBack * (0.35 + 0.65 * nFres);
    outCol += vec3(0.22, 0.25, 0.29) * nSky * 0.38;
    vec3 nLm = normalize(Lm);
    vec3 nHm = normalize(nLm + nV);
    vec3 nRf = vec3(-nV.x, nV.y, -nV.z);
    float nMoonGate = pow(max(dot(nRf, nLm), 0.0), 14.0);
    float nSpecM = pow(max(dot(nN, nHm), 0.0), mix(42.0, 8.0, nRoughMix));
    float nPatchM = smoothstep(0.74, 0.90, nPatch);
    vec3 nCool = vec3(0.30, 0.38, 0.50) * nSpecM * nPatchM * nMoonGate * 0.11;
    outCol += nCool * nMud;
    }
  }
`;
