// src/worldgen/noise.ts
function hash2(ix, iy, seed) {
  let h = Math.imul(ix | 0, 668265261) ^ Math.imul(iy | 0, 374761393) ^ Math.imul(seed | 0, 2654435761);
  h ^= h >>> 15;
  h = Math.imul(h, 739982445);
  h ^= h >>> 12;
  h = Math.imul(h, 695872825);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
function smooth(t) {
  return t * t * (3 - 2 * t);
}
function valueNoise(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = smooth(fx);
  const v = smooth(fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
function fbm(x, y, seed, octaves) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let fx = x;
  let fy = y;
  let s = seed | 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(fx, fy, s) * amp;
    norm += amp;
    amp *= 0.5;
    fx *= 2;
    fy *= 2;
    s = Math.imul(s, 2246822507) | 1;
  }
  return sum / norm;
}

// src/worldgen/terrain.ts
var CHUNK_SIZE = 32;
var GRID = CHUNK_SIZE + 1;
var WATER_LEVEL_M = 0;
var WAVE_AMPLITUDE_M = 0.5;
var CLIFF_TOP_M = 2.6;
var ROCK_LIFT_M = 1.2;
var CLIFF_CELL_DROP_M = 0.75;
var WATER_LAKE_LEVEL = 0.3;
var WATER_SHORE_WIDTH = 0.12;
var ROCK_NOISE_START = 0.64;
var ROCK_NOISE_WIDTH = 0.04;
var CELL_WALKABLE = 0;
var CELL_ROCK = 1;
var CELL_WATER = 2;
var CELL_CLIFF = 3;
function groundWave(x, y, seed) {
  return fbm(x / 24, y / 24, seed ^ 6240892, 3) * WAVE_AMPLITUDE_M;
}
function waterCarve(x, y, seed) {
  const l = fbm(x / 96, y / 96, seed ^ 1168052, 2);
  const t = Math.min(1, Math.max(0, (WATER_LAKE_LEVEL - l) / WATER_SHORE_WIDTH));
  return smooth01(t);
}
function rockCarve(x, y, seed) {
  const c = fbm(x / 48, y / 48, seed ^ 8146457, 2);
  const t = Math.min(1, Math.max(0, (c - ROCK_NOISE_START) / ROCK_NOISE_WIDTH));
  const s = smooth01(t);
  return s * s;
}
function smooth01(t) {
  return t * t * (3 - 2 * t);
}
function terrainHeight(x, y, seed) {
  const wave = groundWave(x, y, seed);
  const w = waterCarve(x, y, seed);
  const h0 = wave * (1 - w) + -1.6 * w;
  const r = rockCarve(x, y, seed);
  return h0 * (1 - r) + CLIFF_TOP_M * r;
}
function chunkOriginX(cx) {
  return cx * CHUNK_SIZE;
}
function chunkOriginY(cy) {
  return cy * CHUNK_SIZE;
}
function generateChunk(cx, cy, seed) {
  const ox = chunkOriginX(cx);
  const oy = chunkOriginY(cy);
  const heights = new Float32Array(GRID * GRID);
  for (let gy = 0; gy < GRID; gy++) {
    const wy = oy + gy;
    for (let gx = 0; gx < GRID; gx++) {
      heights[gy * GRID + gx] = terrainHeight(ox + gx, wy, seed);
    }
  }
  const mask = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
  for (let cy2 = 0; cy2 < CHUNK_SIZE; cy2++) {
    for (let cx2 = 0; cx2 < CHUNK_SIZE; cx2++) {
      mask[cy2 * CHUNK_SIZE + cx2] = classifyCell(heights, cx2, cy2, ox, oy, seed);
    }
  }
  return { cx, cy, heights, mask };
}
function classifyCell(heights, gx, gy, ox, oy, seed) {
  const h00 = heights[gy * GRID + gx];
  const h10 = heights[gy * GRID + gx + 1];
  const h01 = heights[(gy + 1) * GRID + gx];
  const h11 = heights[(gy + 1) * GRID + gx + 1];
  const avg = (h00 + h10 + h01 + h11) * 0.25;
  const max = Math.max(h00, h10, h01, h11);
  const min = Math.min(h00, h10, h01, h11);
  if (avg < WATER_LEVEL_M) return CELL_WATER;
  const spread = max - min;
  if (spread > CLIFF_CELL_DROP_M) return CELL_CLIFF;
  const wx = ox + gx;
  const wy = oy + gy;
  if (h00 - groundWave(wx, wy, seed) > ROCK_LIFT_M || h10 - groundWave(wx + 1, wy, seed) > ROCK_LIFT_M || h01 - groundWave(wx, wy + 1, seed) > ROCK_LIFT_M || h11 - groundWave(wx + 1, wy + 1, seed) > ROCK_LIFT_M) {
    return CELL_ROCK;
  }
  return CELL_WALKABLE;
}
function generateChunks(minCx, minCy, chunksX, chunksY, seed) {
  const out = [];
  for (let cy = minCy; cy < minCy + chunksY; cy++) {
    for (let cx = minCx; cx < minCx + chunksX; cx++) {
      out.push(generateChunk(cx, cy, seed));
    }
  }
  return out;
}

// ../../../tmp/m11-proto-sight/field-probe.ts
var field = generateChunks(0, 0, 3, 3, 1234);
var water = 0;
var walk = 0;
var other = 0;
var depths = [];
for (const c of field) {
  for (let y = 0; y < CHUNK_SIZE; y++) for (let x = 0; x < CHUNK_SIZE; x++) {
    const cls = c.mask[y * CHUNK_SIZE + x];
    if (cls === CELL_WATER) {
      water++;
      const gx = x, gy = y, G = 33;
      const h = Math.min(
        c.heights[gy * G + gx],
        c.heights[gy * G + gx + 1],
        c.heights[(gy + 1) * G + gx],
        c.heights[(gy + 1) * G + gx + 1]
      );
      depths.push(-h);
    } else if (cls === 0) walk++;
    else other++;
  }
}
depths.sort((a, b) => a - b);
var q = (p) => depths[Math.floor(p * depths.length)].toFixed(2);
console.log(JSON.stringify({ water, walk, other, depthMin: q(0), depth25: q(0.25), depthMed: q(0.5), depth75: q(0.75), depthMax: q(1) }));
