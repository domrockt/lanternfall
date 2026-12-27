/**
 * K308: Steinplattendach-Aufsatz fuer die Gruft (Ost).
 *
 * Die Gruft-GLB bringt ein flaches, dunkles Schieferdach mit; aus der
 * 50-Grad-Spielkamera liest sich das als glatter Quader mit Flachdach.
 * Dieser KARTE-Aufsatz legt ein echtes Satteldach aus dicken Steinplatten
 * (5 Reihen je Seite, versetzte Fugen), Firststeinen, Gesims (Traufkante),
 * Rissen und Moos darauf. Masse in Modellkoordinaten der gruft.glb
 * (X Breite, Y Hoehe, Z Tiefe; First laeuft entlang Z).
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { remapBoxUV, WALL_TEXEL_PER_M } from "./mauerUV";

export interface CryptRoofBox {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  rz: number;
  kind: "slabA" | "slabB" | "slabC" | "ridge" | "cornice" | "moss" | "crack";
}

export const CRYPT_ROOF = {
  xHalf: 2.62,
  zHalf: 3.05,
  eaveY: 2.98,
  ridgeY: 4.02,
};

function hash01(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Deterministische Steinplatten-/First-/Gesims-/Moos-/Rissliste. */
export function cryptRoofParts(): CryptRoofBox[] {
  const { xHalf, zHalf, eaveY, ridgeY } = CRYPT_ROOF;
  const rise = ridgeY - eaveY;
  const slopeLen = Math.hypot(xHalf, rise);
  const slopeAng = Math.atan2(rise, xHalf);
  const out: CryptRoofBox[] = [];
  const rows = 5;
  const cols = 4;
  for (const side of [-1, 1] as const) {
    const ang = -side * slopeAng;
    const nx = side * rise / slopeLen;
    const ny = xHalf / slopeLen;
    for (let r = 0; r < rows; r++) {
      const t = (r + 0.5) / rows;
      const len = slopeLen / rows + 0.07;
      const thick = 0.10 + hash01(r, side + 2, 701) * 0.03;
      const baseX = side * xHalf * t;
      const baseY = ridgeY - rise * t;
      // versetzte Fugen je Reihe
      const shift = (r % 2 === 1 ? 0.5 : 0) * (2 * zHalf / cols);
      for (let c = 0; c < cols; c++) {
        const zc = -zHalf + ((c + 0.5) / cols) * 2 * zHalf + shift;
        const z0 = Math.max(-zHalf, zc - zHalf / cols);
        const z1 = Math.min(zHalf, zc + zHalf / cols);
        if (z1 - z0 < 0.25) continue;
        const d = z1 - z0 - 0.022;
        const jz = (hash01(r * 7 + c, side + 5, 709) - 0.5) * 0.05;
        const jy = (hash01(r * 11 + c, side + 9, 719) - 0.5) * 0.018;
        const hsel = hash01(r * 13 + c, side + 11, 727);
        const kind = hsel < 0.34 ? "slabA" : hsel < 0.68 ? "slabB" : "slabC";
        const off = thick * 0.5 + 0.10;
        out.push({
          x: baseX + nx * off,
          y: baseY + ny * off + jy,
          z: (z0 + z1) * 0.5 + jz,
          w: len,
          h: thick,
          d,
          rz: ang + (hash01(r * 17 + c, side + 13, 733) - 0.5) * 0.02,
          kind,
        });
      }
    }
    // Trauf-Gesims: dicke Steinplatten unter der Dachkante, leicht vorspringend
    const nCor = 6;
    for (let k = 0; k < nCor; k++) {
      const zc = -zHalf + ((k + 0.5) / nCor) * 2 * zHalf;
      const d = (2 * zHalf) / nCor - 0.04 + hash01(k, side + 17, 739) * 0.08;
      out.push({
        x: side * (xHalf + 0.07),
        y: eaveY - 0.07 + (hash01(k, side + 19, 743) - 0.5) * 0.03,
        z: zc,
        w: 0.30,
        h: 0.22,
        d,
        rz: 0,
        kind: "cornice",
      });
    }
  }
  // Firststeine entlang des Kamms
  const nRidge = 9;
  for (let k = 0; k < nRidge; k++) {
    const zc = -zHalf + ((k + 0.5) / nRidge) * 2 * zHalf;
    out.push({
      x: (hash01(k, 23, 751) - 0.5) * 0.05,
      y: ridgeY + 0.10 + (hash01(k, 29, 757) - 0.5) * 0.025,
      z: zc,
      w: 0.46 + hash01(k, 31, 761) * 0.10,
      h: 0.17 + hash01(k, 37, 769) * 0.05,
      d: (2 * zHalf) / nRidge - 0.03,
      rz: (hash01(k, 41, 773) - 0.5) * 0.10,
      kind: "ridge",
    });
  }
  // Moos-Flecken auf beiden Dachflaechen (flach auf den Platten)
  const mossSpots: [number, number, number][] = [
    [-0.55, 0.78, 0.42], [0.62, 0.62, 0.36], [-0.85, 0.25, 0.34], [0.78, 0.18, 0.30],
    [-0.35, 0.90, 0.28], [0.40, 0.86, 0.32], [-0.92, 0.52, 0.30], [0.90, 0.55, 0.26],
  ];
  mossSpots.forEach(([fx, fz, sz], i) => {
    const t = 0.28 + (i % 4) * 0.19;
    const side = fx < 0 ? -1 : 1;
    const nx = side * rise / slopeLen;
    const ny = xHalf / slopeLen;
    const off = 0.23;
    out.push({
      x: side * xHalf * t + nx * off,
      y: ridgeY - rise * t + ny * off,
      z: fz * zHalf,
      w: sz * 1.15,
      h: 0.028,
      d: sz,
      rz: -side * slopeAng,
      kind: "moss",
    });
  });
  // Risse auf den Dachplatten (dunkle schmale Streifen schraeg ueber Platten)
  const cracks: [number, number, number][] = [
    [-1, 0.35, 1.55], [1, -0.42, 1.35], [-1, -0.62, 1.05], [1, 0.55, 0.95],
  ];
  cracks.forEach(([side, fz, len], i) => {
    const t = 0.46 + (i % 2) * 0.12;
    const nx = side * rise / slopeLen;
    const ny = xHalf / slopeLen;
    const off = 0.235;
    out.push({
      x: side * xHalf * t + nx * off,
      y: ridgeY - rise * t + ny * off,
      z: fz * zHalf,
      w: len,
      h: 0.02,
      d: 0.024 + (i % 2) * 0.006,
      rz: -side * slopeAng + (side < 0 ? 0.12 : -0.10),
      kind: "crack",
    });
  });
  return out;
}

/** Baut die Aufsatz-Meshes (Modellkoordinaten, Ursprung wie gruft.glb). */
export function buildCryptRoofGroup(stoneMap: THREE.Texture | null, tablet: boolean): THREE.Group {
  // Tablet-Maueratlas hat oben 25 % schwarzen Rand: fuer das Dach auf den
  // Steinbereich zuschneiden und auf 1024x1024 ziehen (512 Texel/m isotrop).
  if (tablet && stoneMap && stoneMap.image && typeof document !== "undefined") {
    try {
      const img = stoneMap.image as { width: number; height: number };
      const c = document.createElement("canvas");
      c.width = 1024; c.height = 1024;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.drawImage(img as CanvasImageSource, 0, Math.round(img.height * 0.25), img.width, Math.round(img.height * 0.75), 0, 0, 1024, 1024);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        stoneMap = t;
      }
    } catch { /* Fallback: Originalkarte */ }
  }
  const parts = cryptRoofParts();
  const matFor = (kind: CryptRoofBox["kind"]): THREE.Material => {
    if (kind === "moss") {
      return new THREE.MeshStandardMaterial({ color: 0x2f3c1d, roughness: 0.98, metalness: 0 });
    }
    if (kind === "crack") {
      return new THREE.MeshStandardMaterial({ color: 0x20241e, roughness: 1, metalness: 0 });
    }
    const col = kind === "ridge" ? 0x8f948a : kind === "cornice" ? 0xa4a89d : kind === "slabB" ? 0x9fa79a : kind === "slabC" ? 0xbcbeb4 : 0xb0b2a8;
    if (tablet) {
      return new THREE.MeshLambertMaterial({ color: col, map: stoneMap, side: THREE.DoubleSide });
    }
    return new THREE.MeshStandardMaterial({
      color: col,
      map: stoneMap,
      roughness: 0.95,
      metalness: 0,
      envMapIntensity: 0.4,
      side: THREE.DoubleSide,
    });
  };
  const kinds: CryptRoofBox["kind"][] = ["slabA", "slabB", "slabC", "ridge", "cornice", "moss", "crack"];
  const group = new THREE.Group();
  group.name = "ort-gruft-dach";
  for (const kind of kinds) {
    const list = parts.filter((p) => p.kind === kind);
    if (!list.length) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const p of list) {
      let g: THREE.BufferGeometry;
      if (kind === "moss") {
        // unregelmaessiges 7-Eck statt Rechteck-Fleck
        g = new THREE.CylinderGeometry(0.5, 0.5, 1, 7);
        g.scale(p.w, p.h, p.d);
        g.rotateY((p.z * 1.7) % 1.0);
        g.rotateZ(p.rz);
        g.translate(p.x, p.y, p.z);
      } else {
        g = new THREE.BoxGeometry(p.w, p.h, p.d);
        g.rotateZ(p.rz);
        g.translate(p.x, p.y, p.z);
        if (kind !== "crack") remapBoxUV(g, 1024, WALL_TEXEL_PER_M);
      }
      geos.push(g);
    }
    const merged = geos.length === 1 ? geos[0] : (mergeGeometries(geos, false) ?? geos[0]);
    const mesh = new THREE.Mesh(merged, matFor(kind));
    mesh.name = `ort-gruft-dach-${kind}`;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.foregroundFade = true;
    group.add(mesh);
  }
  return group;
}
