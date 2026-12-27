/**
 * Mischmaske des Ort-Bodens aus der Ortdatei (Spur UMGEBUNG, K61).
 *
 * Die Ortdatei steuert nur Wege/Platz, Gras, Grabfelder und Teich; daraus
 * entsteht dieselbe 4-Kanal-Maske wie im WorldField (R Moos/Gras, G Weg/Erde,
 * B Grab/Fels, A Naehe). Die Uebergaenge sind mit Wert-Rauschen verbreitert
 * und unregelmaessig (keine geraden Kanten). Die Maske deckt wie im
 * WorldField 128 x 128 m Weltkoordinaten ab (Shader: gwp / 128.0); der Ort
 * liegt mit centerWorld 64/64 darin.
 */
import * as THREE from "three";
import type { OrtDef } from "./types";
import { distToSegment, worldToLocal } from "./ortGeometry";
import { buildNassFeld } from "./nassheit";

export const ORT_GROUND_MASK_SIZE = 1024;
export const ORT_GROUND_MASK_WORLD_M = 128;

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

export interface OrtGroundMaskData {
  size: number;
  worldM: number;
  data: Uint8Array;
}

const MASK_CACHE = new WeakMap<OrtDef, Map<number, OrtGroundMaskData>>();

/** Reine Maskendaten (fuer Tests und Textur). */
export function buildOrtGroundMaskData(ort: OrtDef, size = ORT_GROUND_MASK_SIZE): OrtGroundMaskData {
  let perOrt = MASK_CACHE.get(ort);
  if (!perOrt) { perOrt = new Map(); MASK_CACHE.set(ort, perOrt); }
  const cached = perOrt.get(size);
  if (cached) return cached;
  const data = new Uint8Array(size * size * 4);
  const S = ORT_GROUND_MASK_WORLD_M;
  // K507: feste Naesse-Karte im A-Kanal (tiefe Stellen, Wegraender, Teichufer;
  // Huegelkuppen trocken; Pfuetzen 0.4-2.5 m mit dunklem Matschrand).
  const nass = buildNassFeld(ort);
  for (let py = 0; py < size; py++) {
    const wz = ((py + 0.5) / size) * S;
    for (let px = 0; px < size; px++) {
      const wx = ((px + 0.5) / size) * S;
      const l = worldToLocal(ort, wx, wz);
      const lx = l.x, lz = l.z;

      // Wege (Streifen) und runder Platz getrennt (negativ innerhalb):
      // K145 (2. Ansatz) Der sichtbare Friedhofsweg ist ein zusammenhaengender
      // Streifen aus festerem nassem Kies/Erde, ca. 1,6-2,2 m breit (Kollision
      // und Balance bleiben beim breiten begehbaren Korridor der Ortdatei).
      // Der Platz bleibt eine ruhigere, festere Erdflaeche dazwischen.
      let dPath = Infinity;
      for (const p of ort.paths) {
        const half = 0.80; // halbe sichtbare Wegbreite (ca. 1,8-2,0 m Streifen)
        for (let i = 0; i + 1 < p.points.length; i++) {
          const a = p.points[i], b = p.points[i + 1];
          const d = distToSegment(lx, lz, a.x, a.z, b.x, b.z) - half;
          if (d < dPath) dPath = d;
        }
      }
      const pl = ort.plaza;
      const dPlaza = Math.hypot(lx - pl.x, lz - pl.z) - pl.r;

      // Grabfelder (Rechtecke, negativ innerhalb).
      let dGrave = Infinity;
      for (const f of ort.graveFields) {
        const d = Math.max(Math.abs(lx - f.x) - f.w * 0.5, Math.abs(lz - f.z) - f.d * 0.5);
        if (d < dGrave) dGrave = d;
      }

      // Teich (Ellipse/Rechteck, negativ innerhalb).
      let dWater = Infinity;
      for (const w of ort.water) {
        let d: number;
        if (w.shape === "ellipse") {
          const rx = w.w * 0.5, rz = w.d * 0.5;
          const q = Math.hypot((lx - w.x) / Math.max(1e-4, rx), (lz - w.z) / Math.max(1e-4, rz));
          d = (q - 1) * Math.min(rx, rz);
        } else {
          d = Math.max(Math.abs(lx - w.x) - w.w * 0.5, Math.abs(lz - w.z) - w.d * 0.5);
        }
        if (d < dWater) dWater = d;
      }

      // Weiche, unregelmaessige Kanten (Rauschen verschiebt die Grenzen).
      // K145: Der Weg bleibt in der Mitte durchgehend voll (kein Fleckenteppich),
      // seine Raender wandern mit nieder- und mittelfrequenz-Rauschen um etwa
      // +/-0,4 m und laufen ueber 0,4-1 m weich in den Boden aus.
      const nPath = (fbm(lx * 0.28, lz * 0.28, 0x21) - 0.5) * 1.35
        + (fbm(lx * 0.75, lz * 0.75, 0x22) - 0.5) * 0.70
        + (fbm(lx * 1.90, lz * 1.90, 0x25) - 0.5) * 0.25
        + (fbm(lx * 0.17, lz * 0.17, 0x24) - 0.5) * 0.55;
      const nPlaza = (fbm(lx * 0.35, lz * 0.35, 0x23) - 0.5) * 0.80;
      const nGrave = (fbm(lx * 0.45, lz * 0.45, 0x31) - 0.5) * 1.5
        + (fbm(lx * 1.30, lz * 1.30, 0x32) - 0.5) * 0.4;
      const nWater = (fbm(lx * 0.55, lz * 0.55, 0x41) - 0.5) * 0.9;
      const pathK = 1 - smoothstep(-0.55, 0.65, dPath + nPath);
      const plazaK = 1 - smoothstep(-0.20, 0.95, dPlaza + nPlaza);
      const graveK = (1 - smoothstep(-0.20, 0.95, dGrave + nGrave)) * 0.95;
      const waterK = 1 - smoothstep(-0.25, 0.75, dWater + nWater);

      // K145: Der Platz nutzt fast keinen Weg-Ton (G), sondern festen,
      // matten Erdanteil (B): er bleibt eine ruhige, gedeckte Flaeche.
      // Der Pfadstreifen (G, nasse Spur A) hebt sich als festerer, nasser
      // Kies-/Erdstreifen davon und vom Gras/Grabfeld ab - im selben Boden-
      // material, ohne eigenes Band und ohne harte Kante.
      const plazaPath = plazaK * 0.14;
      const plazaEarth = plazaK * 0.72;
      const pathTone = 0.94 + 0.06 * fbm(lx * 0.55, lz * 0.55, 0x26);
      const pathVis = Math.max(pathK * pathTone, plazaPath);
      const rockVis = Math.max(graveK, plazaEarth * (1 - pathK));

      const baseGrass = Math.max(0, 1 - Math.max(pathK, plazaK, graveK, waterK));
      const patch = 0.78 + 0.22 * fbm(lx * 0.22, lz * 0.22, 0x51);
      const fine = 0.86 + 0.14 * fbm(lx * 0.70, lz * 0.70, 0x52);
      const grassK = Math.min(1, baseGrass * patch * fine);
      // K145: Gras und Grabfeld/Platz bekommen einen gedeckten, dunkleren
      // Erdanteil (B/R); zusaetzlich saeumt ein dunkler, nasser Erd-/Grassaum
      // (beide Tints) den Weg, damit sich der helle nasse Kiesstreifen (G)
      // im 400-px-Bild klar abhebt. Material und Koernung bleiben dieselben.
      const dEdge = dPath + nPath;
      const shoulderK = smoothstep(0.55, 0.95, dEdge) * (1 - smoothstep(1.20, 2.20, dEdge));
      const grassDark = Math.min(1, grassK);
      const mossVis = Math.max(grassDark, shoulderK * 0.25);
      const rockVisOut = Math.max(rockVis, shoulderK * 0.22);

      // K507: A = bilinear aus der festen Naesse-Karte (512er Feld, 128 m).
      const nfx = Math.min(nass.size - 1, Math.max(0, (wx / nass.worldM) * nass.size - 0.5));
      const nfz = Math.min(nass.size - 1, Math.max(0, (wz / nass.worldM) * nass.size - 0.5));
      const nx0 = Math.floor(nfx), nz0 = Math.floor(nfz);
      const nx1 = Math.min(nass.size - 1, nx0 + 1), nz1 = Math.min(nass.size - 1, nz0 + 1);
      const tx = nfx - nx0, tz = nfz - nz0;
      const na = nass.data[nz0 * nass.size + nx0];
      const nb = nass.data[nz0 * nass.size + nx1];
      const nc = nass.data[nz1 * nass.size + nx0];
      const nd = nass.data[nz1 * nass.size + nx1];
      const wetK = ((na + (nb - na) * tx) + ((nc + (nd - nc) * tx) - (na + (nb - na) * tx)) * tz) / 255;

      const o = (py * size + px) * 4;
      data[o] = Math.round(Math.min(1, Math.max(0, mossVis)) * 255);
      data[o + 1] = Math.round(Math.min(1, Math.max(0, pathVis)) * 255);
      data[o + 2] = Math.round(Math.min(1, Math.max(0, rockVisOut)) * 255);
      data[o + 3] = Math.round(Math.min(1, Math.max(0, wetK)) * 255);
    }
  }
  const ergebnis = { size, worldM: S, data };
  perOrt.set(size, ergebnis);
  return ergebnis;
}

export function makeOrtGroundMaskTexture(ort: OrtDef, size = ORT_GROUND_MASK_SIZE): THREE.DataTexture {
  const { data } = buildOrtGroundMaskData(ort, size);
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}
