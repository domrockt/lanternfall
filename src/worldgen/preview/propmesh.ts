/**
 * Prozedurale Prop-Silhouetten (K3-Nachbesserung nach art-director FAIL Note 3.0:
 * „weiterhin Klötze"). Je Typ ein zusammengesetztes Minimodel aus Boxen und
 * Frustums (Kegelstümpfen) mit Facetten — deterministisch, kein three.
 *
 * Interleaved Vertex-Format: pos(3) + uv(2) + layer(1) + emis(1) = 7 floats.
 */

export const PROP_TILE_LAYERS = 6; // Textur-Schichten (textures.ts makePropTiles)

interface Buf {
  pos: number[];
  uv: number[];
  layer: number[];
  emis: number[];
}

const buf = (): Buf => ({ pos: [], uv: [], layer: [], emis: [] });

function push(
  b: Buf,
  p: [number, number, number],
  n: [number, number, number],
  layer: number,
  emis: number,
): void {
  // Planare Face-UVs aus der Tangentialebene (Box/Frustum-Facetten).
  const [ux, vx] = Math.abs(n[1]) > 0.9 ? [p[0] + 0.5, p[2] + 0.5] : [p[0] + p[2] + p[1] * 0.37 + 0.5, p[1] + 0.5];
  b.pos.push(p[0], p[1], p[2]);
  b.uv.push(ux - Math.floor(ux), vx - Math.floor(vx));
  b.layer.push(layer);
  b.emis.push(emis);
}

/** Box: 12 Dreiecke, Facetten-Normalen (Licht via dFdx im Shader). */
function box(b: Buf, c: [number, number, number], s: [number, number, number], layer: number, emis = 0): void {
  const [hx, hy, hz] = [s[0] / 2, s[1] / 2, s[2] / 2];
  const [x0, x1] = [c[0] - hx, c[0] + hx];
  const [y0, y1] = [c[1] - hy, c[1] + hy];
  const [z0, z1] = [c[2] - hz, c[2] + hz];
  const quad = (
    a: [number, number, number],
    d: [number, number, number],
    e: [number, number, number],
    f: [number, number, number],
  ) => {
    // 2 Dreiecke mit gleicher Flächennormale
    push(b, a, norm(cross(sub(d, a), sub(e, a))), layer, emis);
    push(b, d, norm(cross(sub(e, a), sub(e, a))), layer, emis);
    push(b, e, norm(cross(sub(e, a), sub(f, a))), layer, emis);
    push(b, d, norm(cross(sub(f, a), sub(f, a))), layer, emis);
    push(b, e, norm(cross(sub(f, a), sub(d, a))), layer, emis);
    push(b, f, norm(cross(sub(d, a), sub(f, a))), layer, emis);
  };
  quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); // +z
  quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]); // -z
  quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); // +x
  quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); // -x
  quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); // +y
  quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); // -y
}

const sub = (a: [number, number, number], c: [number, number, number]): [number, number, number] => [
  a[0] - c[0], a[1] - c[1], a[2] - c[2],
];
function norm(v: [number, number, number]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
const cross = (a: [number, number, number], c: [number, number, number]): [number, number, number] => [
  a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0],
];

function hashPos(x: number, y: number, z: number, s: number): number {
  let h = Math.imul(Math.round(x * 97) | 0, 0x27d4eb2d) ^ Math.imul(Math.round(y * 57) | 0, 0x165667b1) ^ Math.imul(Math.round(z * 31) | 0, 0x9e3779b1) ^ Math.imul(s | 0, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return ((h >>> 0) % 1000) / 1000 - 0.5;
}

/** Kegelstumpf mit n Facetten + Deckel; jitter = Eckenversatz für Felsen. */
function frustum(
  b: Buf,
  c: [number, number, number],
  rBot: number,
  rTop: number,
  h: number,
  n: number,
  layer: number,
  emis = 0,
  jitter = 0,
  seed = 1,
): void {
  const ring = (r: number, y: number, base: boolean): [number, number, number][] => {
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i % n) * ((2 * Math.PI) / n);
      let px = c[0] + Math.cos(a) * r;
      let pz = c[2] + Math.sin(a) * r;
      const py = y;
      if (jitter > 0 && (i < n || base)) {
        px += hashPos(px, py, pz, seed + i) * jitter;
        pz += hashPos(px, py, pz, seed + i + 40) * jitter;
      }
      pts.push([px, py, pz]);
    }
    return pts;
  };
  const bot = ring(rBot, c[1], true);
  const top = ring(rTop, c[1] + h, false);
  for (let i = 0; i < n; i++) {
    const [a0, a1] = [bot[i], bot[i + 1]];
    const [b0, b1] = [top[i], top[i + 1]];
    // Seitenfläche (2 Dreiecke), Facette nach außen
    push(b, a0, norm(cross(sub(a1, a0), sub(b0, a0))), layer, emis);
    push(b, a1, norm(cross(sub(b0, a0), sub(b0, a0))), layer, emis);
    push(b, b0, norm(cross(sub(b1, a1), sub(b0, a1))), layer, emis);
    push(b, a1, norm(cross(sub(b1, a1), sub(b1, a1))), layer, emis);
    push(b, b1, norm(cross(sub(b0, b1), sub(b1, b1))), layer, emis);
    push(b, b0, norm(cross(sub(b1, a1), sub(b0, a1))), layer, emis);
  }
  // Deckel (Fan)
  const mid: [number, number, number] = [c[0], c[1] + h, c[2]];
  for (let i = 0; i < n; i++) {
    const nrm = norm([0, 1, 0]);
    push(b, mid, nrm, layer, emis);
    push(b, top[i], nrm, layer, emis);
    push(b, top[i + 1], nrm, layer, emis);
  }
}

export interface PropGeo {
  data: Float32Array; // interleaved pos3 uv2 layer1 emis1
  vertexCount: number;
}

function finish(b: Buf): PropGeo {
  const stride = 7;
  const data = new Float32Array(b.pos.length * stride);
  for (let i = 0; i < b.pos.length / 3; i++) {
    let p = i * stride;
    data[p++] = b.pos[i * 3];
    data[p++] = b.pos[i * 3 + 1];
    data[p++] = b.pos[i * 3 + 2];
    data[p++] = b.uv[i * 2];
    data[p++] = b.uv[i * 2 + 1];
    data[p++] = b.layer[i];
    data[p++] = b.emis[i];
  }
  return { data, vertexCount: b.pos.length / 3 };
}

// Textur-Schicht-Indizes (müssen zu textures.ts PROP_LAYERS passen).
const TEX_STONE = 0;
const TEX_MUSHROOM = 1;
const TEX_BUSH = 2;
const TEX_WALL = 3;
const TEX_FENCE = 4;
const TEX_GRAVE = 5;

/** Silhouetten je Typ: kein Würfel mehr (art-director Muss-Punkt 1). */
export function buildPropGeometries(): Record<string, PropGeo> {
  const out: Record<string, PropGeo> = {};

  const stone = buf();
  frustum(stone, [0, 0, 0], 0.42, 0.26, 0.75, 6, TEX_STONE, 0, 0.09, 7);
  out["moor_stone"] = finish(stone);

  const mushroom = buf();
  box(mushroom, [0, 0.12, 0], [0.09, 0.24, 0.09], TEX_GRAVE); // Stiel (hell)
  frustum(mushroom, [0, 0.22, 0], 0.24, 0.03, 0.13, 8, TEX_MUSHROOM, 1, 0.02, 3); // Hut (glüht)
  out["moor_mushroom"] = finish(mushroom);

  const bush = buf();
  frustum(bush, [0, 0, 0], 0.34, 0.22, 0.5, 6, TEX_BUSH, 0, 0.05, 11);
  frustum(bush, [0.14, 0, 0.08], 0.24, 0.16, 0.34, 5, TEX_BUSH, 0, 0.05, 23);
  out["moor_bush"] = finish(bush);

  const wall = buf();
  box(wall, [0, 0.28, 0], [1.5, 0.56, 0.28], TEX_WALL);
  box(wall, [-0.42, 0.9, 0], [0.62, 0.68, 0.28], TEX_WALL);
  box(wall, [0.42, 0.78, 0], [0.5, 0.44, 0.28], TEX_WALL); // zerbrochener Aufsatz
  out["ruin_wall"] = finish(wall);

  const fence = buf();
  box(fence, [0, 0.5, 0], [0.09, 1.0, 0.09], TEX_FENCE);
  box(fence, [0, 0.72, 0], [0.95, 0.09, 0.06], TEX_FENCE);
  box(fence, [0, 0.36, 0], [0.9, 0.07, 0.05], TEX_FENCE);
  out["ruin_fence"] = finish(fence);

  const grave = buf();
  box(grave, [0, 0.3, 0], [0.5, 0.6, 0.13], TEX_GRAVE);
  box(grave, [0, 0.68, 0], [0.34, 0.24, 0.13], TEX_GRAVE);
  out["ruin_grave"] = finish(grave);

  return out;
}
