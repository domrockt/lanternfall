/**
 * K349 R2: Echter Hoehen-/Bodennebel als Teil der Szene (wissen/NEBEL.md,
 * Bildurteil K349 R1: Grundschleier statt Inseln, Faden-Schwaden, kein Ring
 * um Mira, Fuesse versinken, Schicht nach Bodenhoehe).
 *
 * Kein Sprite, kein Overlay: der Nebel wird in einem eigenen kleinen
 * Durchgang in halber Szenengroesse aus Tiefe + Szenenfarbe gerechnet
 * (Weltpunkt P, Schicht heightNearest..+1,1 m, Dichte nach unten, bewegte
 * Faden-Schwaden aus einer gebackenen Rauschtextur mit Domain Warping und
 * feiner Ausfransung, Ortskarte aus dem festen Friedhof, Laternenstreuung,
 * Verwirbeln hinter Mira, 1/255-Blaurauschen gegen Banding). Der Endpass
 * mischt das Ergebnis (Farbe + Menge) mit Tiefe weich ein.
 */
import * as THREE from "three";
import { FRIEDHOF } from "../orte/friedhof";
// @ts-ignore JSON-Import (Vite/Node) der K361-Ortskarte aus dem K338-Bake
import ORTSKARTE_JSON from "./ortskarteK338.json" with { type: "json" };
import { worldToLocal, pointInRect, pointInCircle, waterAt, distToPath } from "../orte/ortGeometry";
import { heightNearest } from "../worldfield";

export interface BodenNebelRegler {
  /** Schicht: Oberkante ueber Boden, Dichteabfall. */
  schichtHoeheM: number;
  dichteK: number;
  /** Schwaden: Rauschtextur, Groesse, Wind, Kontrast. */
  rauschGroesse: number;
  schwadenM: number;
  schwadenLaengeFaktor: number;
  wind1Grad: number;
  /** Stroemung: eigener Weg des Nebels (gebackenes Feld, zwei Phasen). */
  flussPeriodeS: number;
  flussMaxMS: number;
  flussWindMS: number;
  flussWirbelMS: number;
  flussHangMS: number;
  flussTeichMS: number;
  flussWegMS: number;
  flussMauerM: number;
  schwadLo: number;
  schwadHi: number;
  frayStaerke: number;
  warpM: number;
  /** Langsames Wabern der Dichte (Periode in s, relative Staerke). */
  /** Ortskarte (64x64, aus K338-Bake gebacken; Dichte auf ortDichteMax normiert). */
  ortGroesse: number;
  ortDichteMax: number;
  ortHoeheMin: number;
  ortHoeheMax: number;
  dichteWasser: number;
  dichteGrabfeld: number;
  dichteMauerfuss: number;
  dichteWeg: number;
  dichtePlatz: number;
  dichteGras: number;
  dichteAussen: number;
  mauerfussM: number;
  /** Grundschleier ueberall, Schwaden-Deckel. */
  grundSchleier: number;
  nebelMax: number;
  /** Kein Loch um Mira: weich auf das 0,45-fache ueber 4,5 m. */
  heldRadiusM: number;
  heldFaktor: number;
  /** Hoehenkarte (K368): Senke dichter, Kuppe duenner. */
  hoeheSenkeM: number;
  hoeheKuppeM: number;
  dichteSenke: number;
  dichteKuppe: number;
  /** Farbe: Mond (luma-normierter Farbton) und Laternenstreuung relativ zum Boden. */
  farbeMond: [number, number, number];
  mondHell: number;
  laterneFarbe: [number, number, number];
  laterneStaerke: number;
  laterneRadiusM: number;
  laterneMax: number;
  /** K486: Streuung im Nebel sichtbar machen (Laterne, Fackeln, Feuer). */
  streuBoost: number;
  /** K486: Deckel nahe der Figur (<3 m hoechstens 0,35), weich bis 6 m. */
  nahDeckel: number;
  nahRadiusM: number;
  nahAuslaufM: number;
  maxLichter: number;
  /** Verwirbeln: letzte 12 Orte Miras alle 0,12 s, Radius 0,9 m, 1,8 s. */
  spurAnzahl: number;
  spurAbstandS: number;
  spurRadiusM: number;
  spurFuellS: number;
  spurStaerke: number;
  /** Dither und helle Effekte ohne Tiefe (Feuer/Blitz). */
  ditherStaerke: number;
  hellSchwelle: number;
  hellFaktor: number;
  /** Globaler Regler (1 = Soll). */
  nebelStaerke: number;
}

/** EIN Reglerblock mit Namen — alle Zahlen des Bauplans an einer Stelle. */
export const NEBEL_REGLER: BodenNebelRegler = {
  // Schicht: heightNearest .. heightNearest + 1,1 m.
  schichtHoeheM: 1.15,
  dichteK: 2.8,

  rauschGroesse: 256,
  schwadenM: 8.0,
  schwadenLaengeFaktor: 2.1,
  wind1Grad: 20,
  // Der Nebel hat einen WEG (Vorgabe 26.12.): quillt aus dem Teich, zieht die Haenge
  // hinab, folgt den Wegen, laeuft an Mauern entlang. Meter je Sekunde.
  flussPeriodeS: 10.0,
  flussMaxMS: 0.8,
  flussWindMS: 0.34,
  flussWirbelMS: 0.26,
  flussHangMS: 0.80, // je Meter Gefaelle auf einen Meter, gedeckelt bei 0,42
  flussTeichMS: 0.62,
  flussWegMS: 0.46,
  flussMauerM: 2.4,
  schwadLo: 0.50,
  schwadHi: 0.85,
  frayStaerke: 0.26,
  warpM: 1.6,

  ortGroesse: 64,
  ortDichteMax: 2.0,
  // K368-Hoehenkarte -0,9..+2,4 m; flache Altkarte liegt bei 0 m.
  ortHoeheMin: -1.0,
  ortHoeheMax: 2.5,
  dichteWasser: 1.3,
  dichteGrabfeld: 1.0,
  dichteMauerfuss: 1.0,
  dichteWeg: 0.65,
  dichtePlatz: 0.55,
  dichteGras: 0.85,
  dichteAussen: 0.8,
  mauerfussM: 1.2,

  grundSchleier: 0.09,
  nebelMax: 0.74,

  heldRadiusM: 5.0,
  heldFaktor: 0.34,

  hoeheSenkeM: -0.2,
  hoeheKuppeM: 1.0,
  dichteSenke: 1.5,
  dichteKuppe: 0.55,

  // EIGENES Licht des Nebels (Mond, linear vor ACES). Er liegt als heller Dunst
  // VOR dem dunklen Boden. Nie wieder mit der Bodenfarbe malnehmen und nie
  // auf "hoechstens x-mal Boden" deckeln: genau das machte ihn in R1-R3 unsichtbar.
  farbeMond: [0.076, 0.102, 0.134],
  mondHell: 1.0,
  laterneFarbe: [1.0, 0.43, 0.14],
  laterneStaerke: 1.0,
  laterneRadiusM: 1.9,
  laterneMax: 0.16,
  streuBoost: 3.0,
  nahDeckel: 0.28,
  nahRadiusM: 3.0,
  nahAuslaufM: 6.0,
  maxLichter: 4,

  spurAnzahl: 12,
  spurAbstandS: 0.12,
  spurRadiusM: 0.9,
  spurFuellS: 1.8,
  spurStaerke: 0.25,

  ditherStaerke: 1 / 255,
  hellSchwelle: 0.8,
  hellFaktor: 0.3,
  nebelStaerke: 1.0,
};

// --- Kachelbares Rauschen (Stufen eingebacken) ------------------------------
function hash2(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(y + 1, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function periodicNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2(x0, y0, period, seed);
  const n10 = hash2(x0 + 1, y0, period, seed);
  const n01 = hash2(x0, y0 + 1, period, seed);
  const n11 = hash2(x0 + 1, y0 + 1, period, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmTile(u: number, v: number, basePeriod: number, seed: number, octaven = 2, ampStart = 0.5): number {
  let sum = 0, amp = 1, norm = 0, period = basePeriod;
  for (let o = 0; o < octaven; o++) {
    sum += periodicNoise(u, v, period, seed + o * 17) * amp;
    norm += amp;
    amp *= ampStart;
    period *= 2;
  }
  return sum / norm;
}

function remap01(n: number): number {
  return Math.max(0, Math.min(1, (n - 0.22) / 0.56));
}

/** 16x16 Blaurauschen (Void-and-Cluster, deterministisch, periodisch). */
function makeBlueNoise16(): Float32Array {
  const N = 16, size = N * N;
  const R = 4, sigma = 1.6;
  const k: number[] = [];
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    k.push(Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma)));
  }
  const binary = new Uint8Array(size);
  const energy = new Float32Array(size);
  const addEnergy = (idx: number, sign: number): void => {
    const cx = idx % N, cy = (idx / N) | 0;
    let ki = 0;
    for (let dy = -R; dy <= R; dy++) {
      const yy = ((cy + dy) % N + N) % N;
      for (let dx = -R; dx <= R; dx++) {
        const xx = ((cx + dx) % N + N) % N;
        energy[yy * N + xx] += sign * k[ki++];
      }
    }
  };
  const ones = size >> 1;
  binary[0] = 1;
  addEnergy(0, 1);
  for (let c = 1; c < ones; c++) {
    let best = -1, bestE = Infinity;
    for (let i = 0; i < size; i++) {
      if (!binary[i] && energy[i] < bestE) { bestE = energy[i]; best = i; }
    }
    if (best < 0) break;
    binary[best] = 1;
    addEnergy(best, 1);
  }
  const original = binary.slice();
  const values = new Float32Array(size);
  // Einsen: engsten Cluster zuerst entfernen (hoechster Rang zuerst).
  for (let rank = ones - 1; rank >= 0; rank--) {
    let best = -1, bestE = -Infinity;
    for (let i = 0; i < size; i++) {
      if (binary[i] && energy[i] > bestE) { bestE = energy[i]; best = i; }
    }
    if (best < 0) break;
    values[best] = (rank + 0.5) / size;
    binary[best] = 0;
    addEnergy(best, -1);
  }
  // Nullen: groesste Luecke zuerst fuellen.
  energy.fill(0);
  binary.set(original);
  for (let i = 0; i < size; i++) if (binary[i]) addEnergy(i, 1);
  for (let rank = ones; rank < size; rank++) {
    let best = -1, bestE = Infinity;
    for (let i = 0; i < size; i++) {
      if (!binary[i] && energy[i] < bestE) { bestE = energy[i]; best = i; }
    }
    if (best < 0) break;
    values[best] = (rank + 0.5) / size;
    binary[best] = 1;
    addEnergy(best, 1);
  }
  return values;
}

/**
 * Rauschtextur 256x256:
 * R = grobe Schwadenstufe (2 Stufen, kachelbar, periodisch),
 * G = Blaurauschen (Dither),
 * B = feine zweite Stufe fuer ausgefranste Raender (0,4-0,8 m),
 * A = Warp-Rauschen (Domain Warping 0,8 m).
 */
function makeNoiseTexture(): THREE.DataTexture {
  const S = NEBEL_REGLER.rauschGroesse;
  const d = new Uint8Array(S * S * 4);
  const blue = makeBlueNoise16();
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const coarse = remap01(fbmTile(u, v, 2, 101, 2, 0.5));
      const fine = remap01(fbmTile(u, v, 8, 211, 2, 0.5));
      const warp = remap01(fbmTile(u, v, 2, 307, 2, 0.5));
      const b = blue[(y & 15) * 16 + (x & 15)];
      const o = (y * S + x) * 4;
      d[o] = Math.round(coarse * 255);
      d[o + 1] = Math.round(b * 255);
      d[o + 2] = Math.round(fine * 255);
      d[o + 3] = Math.round(warp * 255);
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

// --- Ortskarte 64x64 aus dem K338-Bake (ortskarteK338.json) ------------------
function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 1e-12 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function wallFootDistance(lx: number, lz: number): number {
  let best = Infinity;
  for (const w of FRIEDHOF.walls) {
    const d = distToSegment(lx, lz, w.from.x, w.from.z, w.to.x, w.to.z);
    if (d < best) best = d;
  }
  return best;
}

/** Abstand (m) ausserhalb einer Wasserflaeche; <= 0 heisst auf dem Wasser. */
function waterEdgeDist(lx: number, lz: number): number {
  let best = Infinity;
  for (const w of FRIEDHOF.water) {
    if (w.shape === "ellipse") {
      const rx = Math.max(0.001, w.w * 0.5), rz = Math.max(0.001, w.d * 0.5);
      const e = Math.hypot((lx - w.x) / rx, (lz - w.z) / rz);
      best = Math.min(best, (e - 1) * Math.min(rx, rz));
    } else {
      const dx = Math.max(Math.abs(lx - w.x) - w.w * 0.5, 0);
      const dz = Math.max(Math.abs(lz - w.z) - w.d * 0.5, 0);
      best = Math.min(best, Math.hypot(dx, dz));
    }
  }
  return best;
}

/** K431: analytische Nebeldichte an lokaler Friedhofskoordinate (Bake-Referenz/Test). */
export function nebelDichteAtLocal(lx: number, lz: number): number {
  const R = NEBEL_REGLER;
  if (Math.abs(lx) > FRIEDHOF.widthM * 0.5 || Math.abs(lz) > FRIEDHOF.heightM * 0.5) return R.dichteAussen;
  let d = R.dichteGras;
  if (distToPath(FRIEDHOF, lx, lz).dist <= 0) d = R.dichteWeg;
  if (pointInCircle(lx, lz, FRIEDHOF.plaza)) d = R.dichtePlatz;
  for (const f of FRIEDHOF.graveFields) {
    if (pointInRect(lx, lz, f)) { d = R.dichteGrabfeld; break; }
  }
  if (waterAt(FRIEDHOF, lx, lz)) d = R.dichteWasser;
  const wd = waterEdgeDist(lx, lz);
  if (wd > 0 && wd < 2.5) {
    const spill = 1 - wd / 2.5;
    d = Math.max(d, d + (R.dichteWasser - d) * spill);
  }
  if (wallFootDistance(lx, lz) <= R.mauerfussM) d = Math.max(d, R.dichteMauerfuss);
  for (const p of FRIEDHOF.props) if (p.nebelFreiM && Math.hypot(lx - p.x, lz - p.z) <= p.nebelFreiM) d = Math.min(d, p.nebelDichte ?? 0.4);
  return d;
}

function ortCellWorld(i: number, j: number, N: number): { wx: number; wz: number } {
  const halfW = FRIEDHOF.widthM * 0.5, halfH = FRIEDHOF.heightM * 0.5;
  return {
    wx: FRIEDHOF.centerWorld.x - halfW + ((i + 0.5) / N) * FRIEDHOF.widthM,
    wz: FRIEDHOF.centerWorld.z - halfH + ((j + 0.5) / N) * FRIEDHOF.heightM,
  };
}

interface GebackeneOrtskarte {
  format: string;
  quelle: string;
  k338BinJsonSha256: string;
  size: number;
  widthM: number;
  heightM: number;
  centerWorld: { x: number; z: number };
  ortDichteMax: number;
  datenBase64: string;
}

function decodeBase64(s: string): Uint8Array {
  const g = globalThis as unknown as { atob?: (x: string) => string; Buffer?: { from(x: string, e: string): Uint8Array } };
  if (g.atob) {
    const bin = g.atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  if (g.Buffer) return g.Buffer.from(s, "base64");
  return new Uint8Array(0);
}

/** K361: Dichtekanal R kommt aus der gebackenen K338-Karte (nicht aus friedhof.ts). */
function makeOrtTexture(): THREE.DataTexture {
  const karte = ORTSKARTE_JSON as unknown as GebackeneOrtskarte;
  const N = karte.size;
  const baked = decodeBase64(karte.datenBase64);
  const d = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    const o = k * 4;
    d[o] = baked[k] ?? 0;
    d[o + 1] = 128;
    d[o + 2] = 128; // Stroemung X/Z (128 = 0), kommt mit den Hoehen
    d[o + 3] = 128;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

// --- Stroemungsfeld (B/A der Ortskarte) --------------------------------------
function wegTangente(lx: number, lz: number): { dist: number; tx: number; tz: number } {
  let best = Infinity, tx = 0, tz = 0;
  for (const p of FRIEDHOF.paths) {
    for (let i = 0; i + 1 < p.points.length; i++) {
      const a = p.points[i], b = p.points[i + 1];
      const d = distToSegment(lx, lz, a.x, a.z, b.x, b.z) - p.widthM * 0.5;
      if (d < best) {
        const l = Math.max(1e-6, Math.hypot(b.x - a.x, b.z - a.z));
        best = d; tx = (b.x - a.x) / l; tz = (b.z - a.z) / l;
      }
    }
  }
  return { dist: best, tx, tz };
}

function weich(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Geschwindigkeit des Nebels (m/s) je Zelle: Wind + divergenzfreie Wirbel
 *  (Bridson, curl noise) + Hangabfluss + Teichquelle + Wege, an Mauern
 *  gleitet er entlang statt hindurch. hoehe = Bodenhoehe je Zelle. */
export function backeNebelStroemung(hoehe: Float32Array, N = NEBEL_REGLER.ortGroesse): Float32Array {
  const R = NEBEL_REGLER;
  const dx = FRIEDHOF.widthM / N, dz = FRIEDHOF.heightM / N;
  const at = (a: Float32Array, i: number, j: number): number =>
    a[Math.max(0, Math.min(N - 1, j)) * N + Math.max(0, Math.min(N - 1, i))];
  const glatt = (src: Float32Array): Float32Array => {
    const o = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let sum = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) sum += at(src, i + a, j + b) * (a === 0 ? 2 : 1) * (b === 0 ? 2 : 1);
      o[j * N + i] = sum / 16;
    }
    return o;
  };
  const h = glatt(glatt(hoehe));
  const ang = (R.wind1Grad * Math.PI) / 180;
  const psi = (x: number, z: number): number => periodicNoise(x / 72, z / 72, 8, 501);
  const vx = new Float32Array(N * N), vz = new Float32Array(N * N);
  const E = 0.5;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const { wx, wz } = ortCellWorld(i, j, N);
    const L = (x: number, z: number): { x: number; z: number } => worldToLocal(FRIEDHOF, x, z);
    const l = L(wx, wz), lpx = L(wx + E, wz), lmx = L(wx - E, wz), lpz = L(wx, wz + E), lmz = L(wx, wz - E);
    let x = Math.cos(ang) * R.flussWindMS, z = Math.sin(ang) * R.flussWindMS;
    const wk = R.flussWirbelMS * 6;
    x += ((psi(wx, wz + E) - psi(wx, wz - E)) / (2 * E)) * wk;
    z -= ((psi(wx + E, wz) - psi(wx - E, wz)) / (2 * E)) * wk;
    // Teich: Quelle, stroemt ringsum ueber das Ufer; dort zaehlt der Hang nicht.
    const wd = waterEdgeDist(l.x, l.z);
    const teichNah = Math.exp(-Math.max(0, wd) / 3.5);
    x *= 1 - 0.85 * teichNah; z *= 1 - 0.85 * teichNah; // am Ufer gibt der Teich die Richtung vor
    let gx = (at(h, i + 1, j) - at(h, i - 1, j)) / (2 * dx), gz = (at(h, i, j + 1) - at(h, i, j - 1)) / (2 * dz);
    const g = Math.hypot(gx, gz), hang = Math.min(0.42, g * R.flussHangMS) * (1 - teichNah);
    if (g > 1e-5) { x -= (gx / g) * hang; z -= (gz / g) * hang; }
    gx = waterEdgeDist(lpx.x, lpx.z) - waterEdgeDist(lmx.x, lmx.z);
    gz = waterEdgeDist(lpz.x, lpz.z) - waterEdgeDist(lmz.x, lmz.z);
    const gw = Math.hypot(gx, gz);
    if (gw > 1e-5) {
      const k = R.flussTeichMS * teichNah * (wd > 0 ? 1 : 0.5);
      x += (gx / gw) * k; z += (gz / gw) * k;
    }
    // Wege: Nebel zieht in Bahnen entlang, in die Richtung, in die er ohnehin will.
    const w = wegTangente(l.x, l.z);
    const wa = (1 - weich(0, 1.6, w.dist)) * 0.75;
    if (wa > 0) {
      const c = x * w.tx + z * w.tz, sg = c < 0 ? -1 : 1, v = Math.max(Math.abs(c), R.flussWegMS);
      x += (w.tx * sg * v - x) * wa; z += (w.tz * sg * v - z) * wa;
    }
    vx[j * N + i] = x; vz[j * N + i] = z;
  }
  const sx = glatt(vx), sz = glatt(vz);
  const out = new Float32Array(N * N * 2);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const { wx, wz } = ortCellWorld(i, j, N);
    const d = (ax: number, az: number): number => { const q = worldToLocal(FRIEDHOF, ax, az); return wallFootDistance(q.x, q.z); };
    const dist = d(wx, wz);
    let x = sx[j * N + i], z = sz[j * N + i];
    if (dist < R.flussMauerM) {
      let nx = d(wx + E, wz) - d(wx - E, wz), nz = d(wx, wz + E) - d(wx, wz - E);
      const nl = Math.hypot(nx, nz);
      if (nl > 1e-5) {
        nx /= nl; nz /= nl;
        const vn = x * nx + z * nz;
        if (vn < 0) { const k = 1 - weich(0.4, R.flussMauerM, dist); x -= nx * vn * k; z -= nz * vn * k; }
      }
    }
    const v = Math.hypot(x, z), m = R.flussMaxMS * 0.95;
    if (v > m) { x *= m / v; z *= m / v; }
    out[(j * N + i) * 2] = x; out[(j * N + i) * 2 + 1] = z;
  }
  return out;
}

export interface BodenNebelTexturen {
  readonly rausch: THREE.DataTexture;
  readonly ort: THREE.DataTexture;
  /** Weltgrenzen der Ortskarte: minX, minZ, sizeX, sizeZ. */
  readonly ortMin: [number, number];
  readonly ortSize: [number, number];
}

let texturesCache: BodenNebelTexturen | null = null;
let hoeheGebaut = false;

/** G-Hoehenkanal der Ortskarte aus heightNearest backen (flach oder K368-Karte). */
export function refreshBodenNebelHoehe(): void {
  const tex = texturesCache;
  if (!tex) return;
  const R = NEBEL_REGLER;
  const N = R.ortGroesse;
  const d = tex.ort.image.data as Uint8Array;
  const span = Math.max(1e-4, R.ortHoeheMax - R.ortHoeheMin);
  const hoehen = new Float32Array(N * N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const { wx, wz } = ortCellWorld(i, j, N);
      const h = heightNearest(wx, wz);
      hoehen[j * N + i] = h;
      const hn = Math.max(0, Math.min(1, (h - R.ortHoeheMin) / span));
      d[(j * N + i) * 4 + 1] = Math.round(hn * 255);
    }
  }
  const v = backeNebelStroemung(hoehen, N);
  for (let k = 0; k < N * N; k++) {
    d[k * 4 + 2] = Math.round(Math.max(0, Math.min(1, v[k * 2] / R.flussMaxMS * 0.5 + 0.5)) * 255);
    d[k * 4 + 3] = Math.round(Math.max(0, Math.min(1, v[k * 2 + 1] / R.flussMaxMS * 0.5 + 0.5)) * 255);
  }
  tex.ort.needsUpdate = true;
  hoeheGebaut = true;
}

export function getBodenNebelTexturen(): BodenNebelTexturen {
  if (texturesCache) return texturesCache;
  texturesCache = {
    rausch: makeNoiseTexture(),
    ort: makeOrtTexture(),
    ortMin: [FRIEDHOF.centerWorld.x - FRIEDHOF.widthM * 0.5, FRIEDHOF.centerWorld.z - FRIEDHOF.heightM * 0.5],
    ortSize: [FRIEDHOF.widthM, FRIEDHOF.heightM],
  };
  hoeheGebaut = false;
  return texturesCache;
}

/** Nur fuer Tests: Hoehenbackstand zuruecksetzen. */
export function resetBodenNebelHoeheCache(): void {
  hoeheGebaut = false;
}

// --- Laufzeit-Zustand (Laterne, Spur Miras) ---------------------------------
interface LichtEintrag { x: number; y: number; z: number; w: number; r: number; g: number; b: number; }
const lichter: LichtEintrag[] = Array.from({ length: NEBEL_REGLER.maxLichter }, () => ({ x: 0, y: 0, z: 0, w: 0, r: 1, g: 0.43, b: 0.14 }));
let heldX = 0, heldZ = 0;
const spurX = new Float32Array(NEBEL_REGLER.spurAnzahl);
const spurZ = new Float32Array(NEBEL_REGLER.spurAnzahl);
const spurGeburt = new Float32Array(NEBEL_REGLER.spurAnzahl).fill(-1e9);
let spurKopf = 0;
let letzteProbeT = -1e9;
let nebelAn = true;
let nebelZeit = 0;

export function setBodenNebelEnabled(on: boolean): boolean {
  nebelAn = !!on;
  return nebelAn;
}

export function getBodenNebelEnabled(): boolean {
  return nebelAn;
}

export function setBodenNebelRegler(name: keyof BodenNebelRegler, value: number | number[]): void {
  const r = NEBEL_REGLER as unknown as Record<string, number | number[]>;
  if (!(name in r)) return;
  r[name] = value;
}

/**
 * Je Frame aus lights.update: Zeit, Heldin (Spur alle 0,12 s) und Miras
 * Laterne als Licht 0. Weitere Lichter (K335) koennen spaeter in die Slots
 * 1..3 geschrieben werden.
 */
export function updateBodenNebelState(
  px: number,
  pz: number,
  t: number,
  lantern?: { x: number; y: number; z: number; intensity: number },
): void {
  const R = NEBEL_REGLER;
  heldX = px;
  heldZ = pz;
  nebelZeit = t;
  if (letzteProbeT < 0 || t < letzteProbeT - 0.5) {
    spurGeburt.fill(-1e9);
    letzteProbeT = t - R.spurAbstandS;
  }
  const dtProbe = t - letzteProbeT;
  if (dtProbe >= R.spurAbstandS) {
    const schritte = Math.min(R.spurAnzahl, Math.floor(dtProbe / R.spurAbstandS));
    for (let k = 0; k < schritte; k++) {
      spurKopf = (spurKopf + 1) % R.spurAnzahl;
      spurX[spurKopf] = px;
      spurZ[spurKopf] = pz;
      spurGeburt[spurKopf] = t - (schritte - 1 - k) * R.spurAbstandS;
    }
    letzteProbeT += schritte * R.spurAbstandS;
  }
  for (let i = 1; i < lichter.length; i++) lichter[i].w = 0;
  if (lantern) {
    lichter[0].x = lantern.x;
    lichter[0].y = lantern.y;
    lichter[0].z = lantern.z;
    lichter[0].w = Math.max(0, Math.min(2, lantern.intensity / 11)) * R.laterneStaerke;
  } else {
    lichter[0].w = 0;
  }
}

export function setBodenNebelLicht(
  slot: number,
  x: number, y: number, z: number, w: number,
  farbe?: readonly [number, number, number],
): void {
  if (slot <= 0 || slot >= lichter.length) return;
  lichter[slot].x = x; lichter[slot].y = y; lichter[slot].z = z;
  lichter[slot].w = w * NEBEL_REGLER.laterneStaerke;
  if (farbe) {
    lichter[slot].r = farbe[0]; lichter[slot].g = farbe[1]; lichter[slot].b = farbe[2];
  } else {
    lichter[slot].r = NEBEL_REGLER.laterneFarbe[0];
    lichter[slot].g = NEBEL_REGLER.laterneFarbe[1];
    lichter[slot].b = NEBEL_REGLER.laterneFarbe[2];
  }
}

// K448: Boss-Lichtfarbe fuer einen Nebel-Slot (0..1 sRGB), sparsam.
const lichtFarben: [number, number, number][] = Array.from(
  { length: NEBEL_REGLER.maxLichter },
  () => [...NEBEL_REGLER.laterneFarbe] as [number, number, number],
);
export function setBodenNebelLichtFarbe(slot: number, r: number, g: number, b: number): void {
  if (slot <= 0 || slot >= lichtFarben.length) return;
  lichtFarben[slot][0] = r;
  lichtFarben[slot][1] = g;
  lichtFarben[slot][2] = b;
  if (slot < lichter.length) { lichter[slot].r = r; lichter[slot].g = g; lichter[slot].b = b; }
}

// K448: oertlich dichterer Bodennebel beim Boss-Auftritt (bis 4 Slots:
// x, z, Radius in m, Staerke 0..1). Vorhandener Nebel wird nur lokal verstaerkt.
export const BOSS_NEBEL_SLOTS = 4;
const bossNebel = Array.from({ length: BOSS_NEBEL_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0));

export function setBossNebelSlot(slot: number, x: number, z: number, radius: number, strength: number): void {
  if (slot < 0 || slot >= BOSS_NEBEL_SLOTS) return;
  bossNebel[slot].set(x, z, Math.max(0.1, radius), Math.max(0, Math.min(1, strength)));
}

export function clearBossNebelSlots(): void {
  for (let i = 0; i < BOSS_NEBEL_SLOTS; i++) bossNebel[i].set(0, 0, 0, 0);
  for (let i = 0; i < BOSS_NEBEL_RINGE; i++) bossNebelRinge[i].set(0, 0, 0, 0);
}

// K448: Schrei bläst den Nebel ringfoermig weg (x, z, Radius m, Staerke 0..1).
export const BOSS_NEBEL_RINGE = 2;
const bossNebelRinge = Array.from({ length: BOSS_NEBEL_RINGE }, () => new THREE.Vector4(0, 0, 0, 0));

export function setBossNebelRing(slot: number, x: number, z: number, radius: number, strength: number): void {
  if (slot < 0 || slot >= BOSS_NEBEL_RINGE) return;
  bossNebelRinge[slot].set(x, z, Math.max(0.2, radius), Math.max(0, Math.min(1, strength)));
}

// --- Uniforms ---------------------------------------------------------------
export type BodenNebelUniforms = Record<string, THREE.IUniform>;

export function makeBodenNebelUniforms(): BodenNebelUniforms {
  const tex = getBodenNebelTexturen();
  const R = NEBEL_REGLER;
  return {
    tDepth: { value: null },
    tNebelFarbe: { value: null },
    tNebelRausch: { value: tex.rausch },
    tNebelOrt: { value: tex.ort },
    uNebelAn: { value: 1 },
    uNebelZeit: { value: 0 },
    uNebelStaerke: { value: R.nebelStaerke },
    uNebelInvProj: { value: new THREE.Matrix4() },
    uNebelInvView: { value: new THREE.Matrix4() },
    uNebelCamPos: { value: new THREE.Vector3() },
    uNebelOrtMin: { value: new THREE.Vector2(tex.ortMin[0], tex.ortMin[1]) },
    uNebelOrtSize: { value: new THREE.Vector2(tex.ortSize[0], tex.ortSize[1]) },
    uNebelOrtDichteMax: { value: R.ortDichteMax },
    uNebelHoeheMin: { value: R.ortHoeheMin },
    uNebelHoeheMax: { value: R.ortHoeheMax },
    uNebelH: { value: R.schichtHoeheM },
    uNebelK: { value: R.dichteK },
    uNebelSchwadenM: { value: R.schwadenM },
    uNebelSchwadenLaenge: { value: R.schwadenLaengeFaktor },
    uNebelWindGrad: { value: (R.wind1Grad * Math.PI) / 180 },
    uNebelFluss: { value: new THREE.Vector3(R.flussPeriodeS, R.flussMaxMS, R.flussWindMS) },
    uNebelSchwadLo: { value: R.schwadLo },
    uNebelSchwadHi: { value: R.schwadHi },
    uNebelFrayStaerke: { value: R.frayStaerke },
    uNebelWarpM: { value: R.warpM },
    uNebelDichteAussen: { value: R.dichteAussen },
    uNebelGrundSchleier: { value: R.grundSchleier },
    uNebelMax: { value: R.nebelMax },
    uNebelHeldRadius: { value: R.heldRadiusM },
    uNebelHeldFaktor: { value: R.heldFaktor },
    uNebelHeld: { value: new THREE.Vector3(0, 0, 0) },
    uNebelHoeheSenke: { value: R.hoeheSenkeM },
    uNebelHoeheKuppe: { value: R.hoeheKuppeM },
    uNebelDichteSenke: { value: R.dichteSenke },
    uNebelDichteKuppe: { value: R.dichteKuppe },
    uNebelFarbe: { value: new THREE.Vector3(...R.farbeMond) },
    uNebelMondHell: { value: R.mondHell },
    uNebelLichtFarben: { value: Array.from({ length: R.maxLichter }, () => new THREE.Vector3(...R.laterneFarbe)) },
    uNebelLichter: { value: Array.from({ length: R.maxLichter }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uNebelLaterneRadius: { value: R.laterneRadiusM },
    uNebelLaterneMax: { value: R.laterneMax },
    uNebelStreuBoost: { value: R.streuBoost },
    uNebelNahDeckel: { value: R.nahDeckel },
    uNebelNahRadius: { value: R.nahRadiusM },
    uNebelNahAuslauf: { value: R.nahAuslaufM },
    uNebelSpurRadius: { value: R.spurRadiusM },
    uNebelSpurStaerke: { value: R.spurStaerke },
    uNebelSpuren: { value: Array.from({ length: R.spurAnzahl }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uNebelBosse: { value: Array.from({ length: BOSS_NEBEL_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uNebelBossRinge: { value: Array.from({ length: BOSS_NEBEL_RINGE }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uNebelDither: { value: R.ditherStaerke },
    uNebelHellSchwelle: { value: R.hellSchwelle },
    uNebelHellFaktor: { value: R.hellFaktor },
    uNebelFarbeTexel: { value: new THREE.Vector2(1 / 640, 1 / 360) },
  };
}

/** Uniforms vor dem Zeichnen mit Kamera, Zeit und Laufzeit-Zustand fuellen. */
export function syncBodenNebelUniforms(
  u: BodenNebelUniforms,
  camera: THREE.Camera,
  time: number,
  szeneAktiv = true,
): void {
  const R = NEBEL_REGLER;
  if (szeneAktiv && !hoeheGebaut) refreshBodenNebelHoehe();
  u.uNebelAn.value = nebelAn && szeneAktiv ? 1 : 0;
  // post.render laeuft im Spiel 2-arg (this.time = 0, Test-Pin); die Nebelzeit
  // kommt aus updateBodenNebelState (Sim-Zeit t).
  u.uNebelZeit.value = time > 0 ? time : nebelZeit;
  u.uNebelStaerke.value = R.nebelStaerke;
  (u.uNebelInvProj.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
  // Kamera- -> Weltraum (nicht matrixWorldInverse: das ist Welt -> Kamera).
  (u.uNebelInvView.value as THREE.Matrix4).copy(camera.matrixWorld);
  (u.uNebelCamPos.value as THREE.Vector3).copy(camera.position);
  u.uNebelH.value = R.schichtHoeheM;
  u.uNebelK.value = R.dichteK;
  u.uNebelSchwadenM.value = R.schwadenM;
  u.uNebelSchwadenLaenge.value = R.schwadenLaengeFaktor;
  u.uNebelWindGrad.value = (R.wind1Grad * Math.PI) / 180;
  (u.uNebelFluss.value as THREE.Vector3).set(R.flussPeriodeS, R.flussMaxMS, R.flussWindMS);
  u.uNebelSchwadLo.value = R.schwadLo;
  u.uNebelSchwadHi.value = R.schwadHi;
  u.uNebelFrayStaerke.value = R.frayStaerke;
  u.uNebelWarpM.value = R.warpM;
  u.uNebelDichteAussen.value = R.dichteAussen;
  u.uNebelGrundSchleier.value = R.grundSchleier;
  u.uNebelMax.value = R.nebelMax;
  u.uNebelHeldRadius.value = R.heldRadiusM;
  u.uNebelHeldFaktor.value = R.heldFaktor;
  u.uNebelHoeheSenke.value = R.hoeheSenkeM;
  u.uNebelHoeheKuppe.value = R.hoeheKuppeM;
  u.uNebelDichteSenke.value = R.dichteSenke;
  u.uNebelDichteKuppe.value = R.dichteKuppe;
  u.uNebelLaterneRadius.value = R.laterneRadiusM;
  u.uNebelLaterneMax.value = R.laterneMax;
  u.uNebelStreuBoost.value = R.streuBoost;
  u.uNebelNahDeckel.value = R.nahDeckel;
  u.uNebelNahRadius.value = R.nahRadiusM;
  u.uNebelNahAuslauf.value = R.nahAuslaufM;
  u.uNebelSpurRadius.value = R.spurRadiusM;
  u.uNebelSpurStaerke.value = R.spurStaerke;
  u.uNebelDither.value = R.ditherStaerke;
  u.uNebelHellSchwelle.value = R.hellSchwelle;
  u.uNebelHellFaktor.value = R.hellFaktor;
  (u.uNebelHeld.value as THREE.Vector3).set(heldX, heldZ, 0);
  (u.uNebelFarbe.value as THREE.Vector3).set(R.farbeMond[0], R.farbeMond[1], R.farbeMond[2]);
  u.uNebelMondHell.value = R.mondHell;
  const lf = u.uNebelLichtFarben.value as THREE.Vector3[];
  const lp = u.uNebelLichter.value as THREE.Vector4[];
  for (let i = 0; i < lp.length; i++) {
    const l = lichter[i];
    lf[i].set(l.r, l.g, l.b);
    lp[i].set(l.x, l.y, l.z, l.w);
  }
  const sp = u.uNebelSpuren.value as THREE.Vector4[];
  for (let i = 0; i < sp.length; i++) {
    const alter = (u.uNebelZeit.value as number) - spurGeburt[i]; // time ist im Spiel 0
    const aktiv = alter >= 0 && alter <= R.spurFuellS;
    sp[i].set(spurX[i], spurZ[i], Math.max(0, Math.min(1, alter / R.spurFuellS)), aktiv ? 1 : 0);
  }
  const bn = u.uNebelBosse?.value as THREE.Vector4[] | undefined;
  if (bn) {
    for (let i = 0; i < BOSS_NEBEL_SLOTS; i++) bn[i].copy(bossNebel[i]);
  }
  const br = u.uNebelBossRinge?.value as THREE.Vector4[] | undefined;
  if (br) {
    for (let i = 0; i < BOSS_NEBEL_RINGE; i++) br[i].copy(bossNebelRinge[i]);
  }
}

/** GLSL-Baustein fuer den kleinen Nebel-Durchgang (halbe Szenengroesse). */
export const BODEN_NEBEL_GLSL = /* glsl */ `
uniform sampler2D tDepth;
uniform sampler2D tNebelRausch;
uniform sampler2D tNebelOrt;
uniform float uNebelAn;
uniform float uNebelZeit;
uniform float uNebelStaerke;
uniform mat4 uNebelInvProj;
uniform mat4 uNebelInvView;
uniform vec3 uNebelCamPos;
uniform vec2 uNebelOrtMin;
uniform vec2 uNebelOrtSize;
uniform float uNebelOrtDichteMax;
uniform float uNebelHoeheMin;
uniform float uNebelHoeheMax;
uniform float uNebelH;
uniform float uNebelK;
uniform float uNebelSchwadenM;
uniform float uNebelSchwadenLaenge;
uniform float uNebelWindGrad;
uniform vec3 uNebelFluss; // Periode s, Hoechsttempo m/s, Wind m/s
uniform float uNebelSchwadLo;
uniform float uNebelSchwadHi;
uniform float uNebelFrayStaerke;
uniform float uNebelWarpM;
uniform float uNebelDichteAussen;
uniform float uNebelGrundSchleier;
uniform float uNebelMax;
uniform float uNebelHeldRadius;
uniform float uNebelHeldFaktor;
uniform vec3 uNebelHeld;
uniform float uNebelHoeheSenke;
uniform float uNebelHoeheKuppe;
uniform float uNebelDichteSenke;
uniform float uNebelDichteKuppe;
uniform vec3 uNebelFarbe;
uniform float uNebelMondHell;
uniform vec3 uNebelLichtFarben[4];
uniform vec4 uNebelLichter[4];
uniform float uNebelLaterneRadius;
uniform float uNebelLaterneMax;
uniform float uNebelStreuBoost;
uniform float uNebelNahDeckel;
uniform float uNebelNahRadius;
uniform float uNebelNahAuslauf;
uniform float uNebelSpurRadius;
uniform float uNebelSpurStaerke;
uniform vec4 uNebelSpuren[12];
uniform vec4 uNebelBosse[4];
uniform vec4 uNebelBossRinge[2];
uniform float uNebelDither;
uniform float uNebelHellSchwelle;
uniform float uNebelHellFaktor;

vec3 bodenNebelLuma(vec3 c) { return vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))); }

// K488: ALU-Hash statt drittem Rausch-Texturzugriff (Dither + Schritt-Jitter).
float nebHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float nebWert(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(nebHash(i), nebHash(i + vec2(1.0, 0.0)), f.x),
             mix(nebHash(i + vec2(0.0, 1.0)), nebHash(i + vec2(1.0, 1.0)), f.x), f.y);
}

vec4 bodenNebelBerechnen(vec3 color, vec2 uv) {
  if (uNebelAn < 0.5) return vec4(0.0);
  float depth = texture2D(tDepth, uv).x;
  if (depth >= 0.9999) return vec4(0.0);
  vec4 viewP = uNebelInvProj * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  viewP /= max(viewP.w, 1e-6);
  vec3 P = (uNebelInvView * vec4(viewP.xyz, 1.0)).xyz;

  vec2 ouv = (P.xz - uNebelOrtMin) / uNebelOrtSize;
  vec4 ort = texture2D(tNebelOrt, clamp(ouv, 0.0, 1.0));
  vec2 rand = min(ouv, 1.0 - ouv) * uNebelOrtSize; // Meter bis zum Kartenrand
  float rho = mix(uNebelDichteAussen, ort.r * uNebelOrtDichteMax, smoothstep(0.0, 3.0, min(rand.x, rand.y)));
  float gy = mix(uNebelHoeheMin, uNebelHoeheMax, ort.g);
  float top = gy + uNebelH;
  if (P.y >= top) return vec4(0.0);

  // Weg des Blicks durch die Schicht: A = Eintritt an der Oberkante, P = Flaeche dahinter.
  vec3 dir = normalize(P - uNebelCamPos);
  float dy = min(dir.y, -0.05);
  float L = (top - P.y) / (-dy);
  vec3 A = P - dir * L;

  // Senke dichter, Kuppe duenner; um Mira ganz weich duenner (kein Loch).
  float hf = mix(uNebelDichteSenke, 1.0, smoothstep(uNebelHoeheSenke - 0.3, uNebelHoeheSenke + 0.3, gy));
  hf = mix(hf, uNebelDichteKuppe, smoothstep(uNebelHoeheKuppe - 0.6, uNebelHoeheKuppe + 0.6, gy));
  float heldF = mix(uNebelHeldFaktor, 1.0, smoothstep(0.5, max(uNebelHeldRadius, 1.0), distance(P.xz, uNebelHeld.xy)));

  float swirl = 0.0;
  if (distance(P.xz, uNebelHeld.xy) < 5.0) {
    for (int i = 0; i < 12; i++) {
      vec4 sp = uNebelSpuren[i];
      if (sp.w > 0.5) swirl = max(swirl, (1.0 - clamp(sp.z, 0.0, 1.0)) * (1.0 - smoothstep(0.0, uNebelSpurRadius, distance(P.xz, sp.xy))));
    }
  }
  float bossN = 0.0;
  for (int b = 0; b < 4; b++) {
    vec4 bo = uNebelBosse[b];
    if (bo.w > 0.001) {
      float bd = distance(P.xz, bo.xy);
      bossN = max(bossN, bo.w * (1.0 - smoothstep(bo.z * 0.25, bo.z, bd)));
    }
  }
  float bossRing = 0.0;
  for (int b = 0; b < 2; b++) {
    vec4 bo = uNebelBossRinge[b];
    if (bo.w > 0.001) {
      float bd = distance(P.xz, bo.xy);
      float band = 1.0 - smoothstep(0.0, max(0.35, bo.z * 0.42), abs(bd - bo.z));
      bossRing = max(bossRing, bo.w * band);
    }
  }
  float ortF = rho * hf * heldF * (1.0 - uNebelSpurStaerke * swirl) * uNebelStaerke * max(0.10, 1.0 + 2.4 * bossN - 1.6 * bossRing);

  vec2 wd = vec2(cos(uNebelWindGrad), sin(uNebelWindGrad));
  vec2 wp = vec2(-wd.y, wd.x);
  float bn = nebHash(gl_FragCoord.xy);

  // K488: EINE Schicht, die als Ganzes mit dem Wind zieht (reine Verschiebung
  // wie der alte Gross-Anteil), nur 2 Rauschabfragen je Pixel (2 Schritte x 1 Tap)
  // statt bis zu 12. Kein Phasen-Puls, keine Scherung durchs Orts-Stroemungsfeld.
  vec2 skal = vec2(1.0 / (uNebelSchwadenM * uNebelSchwadenLaenge), 1.0 / uNebelSchwadenM);
  vec2 adv = -vec2(uNebelZeit * uNebelFluss.z, 0.0) * skal;
  // Langsames Domain-Warping aus ALU-Rauschen (kein Texturzugriff).
  float warp = (nebWert(P.xz / 15.5 + vec2(uNebelZeit * 0.004, 0.0)) - 0.5) * 2.0;

  // K486: Nebelfarbe analytisch = kaltes Mondgrau + Laternenfarbe * Abfall
  // nach Entfernung (auch Fackeln/Feuergeschosse). EINE Auswertung in der
  // Mitte des Blickwegs, keine zusaetzlichen Schritte.
  vec3 Xm = mix(A, P, 0.5);
  vec3 streuung = uNebelFarbe * uNebelMondHell;
  for (int j = 0; j < 4; j++) {
    vec4 li = uNebelLichter[j];
    if (li.w > 0.0001) {
      vec3 dl = (Xm - li.xyz) / max(uNebelLaterneRadius, 0.01);
      streuung += uNebelLichtFarben[j] * (li.w * uNebelLaterneMax * uNebelStreuBoost / (1.0 + dot(dl, dl)));
    }
  }
  // Zwei Schritte von oben nach unten: Dicke, Eigenschatten und Laternenlicht
  // entstehen im Raum. Der Nebel hat EIGENES Licht (Mond + Streuung), er nimmt NICHT die
  // Farbe des Bodens darunter an - sonst ist er unsichtbar (K349 R1-R3).
  float T = 1.0;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec3 X = mix(A, P, (0.25 + 0.5 * fi) + (bn - 0.5) * 0.16);
    float h = clamp((X.y - gy) / uNebelH, 0.0, 1.0);
    vec2 xq = vec2(dot(X.xz, wd), dot(X.xz, wp));
    vec2 qm = xq + warp * vec2(uNebelWarpM, uNebelWarpM * 0.7);
    vec4 sN = texture2D(tNebelRausch, qm * skal + adv + vec2(0.0, h * 0.05));
    float n = sN.r * 0.74 + sN.b * 0.26;
    n += (sN.a - 0.5546) * 0.465 + 0.040 - h * uNebelFrayStaerke;
    float d = uNebelGrundSchleier * (1.0 - h) + smoothstep(uNebelSchwadLo, uNebelSchwadHi, n) * (1.0 - h * h);
    float t = 1.0 - exp(-uNebelK * d * ortF * L * 0.5);
    vec3 licht = streuung * (0.62 + 0.76 * h);
    acc += licht * (T * t);
    T *= 1.0 - t;
  }
  float amount = 1.0 - T;
  if (amount <= 0.0005) return vec4(0.0);
  vec3 fogCol = acc / amount;
  float deckel = min(amount, uNebelMax);
  // K486: nahe der Figur (<3 m) hoechstens 35 % Deckung, weich bis 6 m.
  // Der Nebel zieht weiter in seine Richtung (Fluss bleibt unveraendert).
  float heldNah = mix(uNebelNahDeckel, 1.0, smoothstep(uNebelNahRadius, uNebelNahAuslauf, distance(P.xz, uNebelHeld.xy)));
  deckel *= heldNah;
  float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
  deckel *= mix(1.0, uNebelHellFaktor, smoothstep(uNebelHellSchwelle * 0.6, uNebelHellSchwelle, lum));
  fogCol += (bn - 0.5) * uNebelDither;
  return vec4(max(fogCol, vec3(0.0)), deckel);
}
`;

/** GLSL-Baustein fuer den Endpass: Nebel (Farbe + Menge) mit Tiefe einmischen. */
export const BODEN_NEBEL_MIX_GLSL = /* glsl */ `
uniform highp sampler2D tDepth;
uniform sampler2D tNebelFarbe;
uniform float uNebelAn;
uniform vec2 uNebelFarbeTexel;

vec3 bodenNebelEinmischen(vec3 color, vec2 uv) {
  if (uNebelAn < 0.5) return color;
  vec4 nf = texture2D(tNebelFarbe, uv);
  if (nf.a <= 0.0001) return color;
  highp float z0 = texture2D(tDepth, uv).x;
  if (z0 >= 0.9999) return color;
  // Tiefe am Halb-Aufloesungs-Texelzentrum: weiche Hochziehung ohne
  // Vordergrund-Hof an Kanten (Mira/Skelette).
  highp vec2 fsz = 1.0 / max(uNebelFarbeTexel, vec2(1e-5));
  highp vec2 fuv = (floor(uv * fsz) + 0.5) * uNebelFarbeTexel;
  highp float zf = texture2D(tDepth, fuv).x;
  // Engere Tiefenkante: Kopfspitzen (1,1-1,7 m ueber Grund) bekommen
  // keinen Nebel vom Boden dahinter durch die Halbaufloesung.
  highp float dw = 1.0 - smoothstep(0.0010, 0.0025, abs(z0 - zf));
  float a = clamp(nf.a * dw, 0.0, 1.0);
  return mix(color, nf.rgb, a);
}
`;

/** Browser-Hook fuer Regler/Beleg (nur Mess-/Debug, kein Spielverhalten). */
if (typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).__lf3dNebel = {
    regler: NEBEL_REGLER,
    setRegler: (name: keyof BodenNebelRegler, value: number | number[]) => setBodenNebelRegler(name, value),
    setEnabled: (on: boolean) => setBodenNebelEnabled(on),
    enabled: () => getBodenNebelEnabled(),
    refreshHoehe: () => refreshBodenNebelHoehe(),
    ortKanaele: () => {
      const d = getBodenNebelTexturen().ort.image.data as Uint8Array;
      let sx = 0, sy = 0, n = 0, min = 255, max = 0, hmin = 255, hmax = 0;
      for (let k = 0; k < NEBEL_REGLER.ortGroesse * NEBEL_REGLER.ortGroesse; k++) {
        const x = d[k * 4 + 2], z = d[k * 4 + 3], h = d[k * 4 + 1];
        sx += x; sy += z; n++; min = Math.min(min, x, z); max = Math.max(max, x, z);
        hmin = Math.min(hmin, h); hmax = Math.max(hmax, h);
      }
      return { meanX: sx / n, meanZ: sy / n, min, max, hmin, hmax, hoeheGebaut };
    },
    state: () => ({ heldX, heldZ, lichter: lichter.map((l) => ({ ...l })), nebelAn, zeit: nebelZeit }),
  };
}
