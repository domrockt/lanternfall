/**
 * m11-fx-atlas-pixel-rebake.mjs — Lane m11-render3d-fx-atlas-pixel (K1/K2/K3).
 *
 * Bedarf (AD-Befund m11-render3d-weapon-vfx-live R1/R2): `public/v2/fx/*.png`
 * sind 512-px-Malkunst (bis 31k Farben, weiche Alpha-Säume). fx.ts blittet sie
 * beim Atlas-Bau auf 128-px-Tiles (FX_SPRITE_TILE_PX=128, FX_SPRITE_TEXEL_PER_M
 * =32) und zeichnet sie mit ~2,7–3,6 Bild-px/Texel → Mixel/weiche Kanten neben
 * 1-px-Props; Treffer (ttl 0,14 s) kollabieren zu weißen Kapseln.
 *
 * Dieses Werkzeug rastert die 83 Sprites am 128er-Raster NEU — OHNE neues
 * Artwork: Form/Silhouette der Quelle bleibt, nur Rasterung/Farbtiefe werden
 * spielgerecht:
 *   1. Area-Downsample 512 → 128 (exakt 4×4-Box) und Vormultiplizieren
 *      (tex.rgb = mean(c·α) — der additive Shader ignoriert Textur-Alpha),
 *   2. Palette aus dem Sprite selbst (≤ 8 Töne: Kern-/Akzent-/Dominant-Ton
 *      als Seeds + Median-Cut-Boxen), KEINE Interpolation zwischen Tönen,
 *   3. Luma-Deckel 250 (Near-White-Korridor; Palettenton wird abgedunkelt),
 *   4. harte Alpha-Kante (Deckung ≥ 64/255 → 255, sonst 0), RGBA8-PNG.
 *
 * Modi (deterministisch, kein Zufall):
 *   --snapshot=<dir>   Originale 512er nach <dir> kopieren + sha256-Manifest
 *   --measure --tag=t  Messung JE SPRITE auf dem effektiven 128er-Raster
 *                      (vorher: Quelle per Area-Downsample; nachher: Datei),
 *                      JSON + Kontaktbogen (83 auf einem Bogen) + 4×-Nearest-
 *                      Crops der 6 Waffen (f0).
 *   --bake             schreibt die 83 Dateien 128×128 aus --src nach --dst.
 *
 * Aufruf:
 *   node scripts/m11-fx-atlas-pixel-rebake.mjs --snapshot=$HOME/games/.evidence/m11-render3d-fx-atlas-pixel/source-512
 *   node scripts/m11-fx-atlas-pixel-rebake.mjs --measure --tag=vorher --out=$HOME/games/.evidence/m11-render3d-fx-atlas-pixel
 *   node scripts/m11-fx-atlas-pixel-rebake.mjs --bake --src=$HOME/games/.evidence/m11-render3d-fx-atlas-pixel/source-512 --dst=public/v2/fx
 *   node scripts/m11-fx-atlas-pixel-rebake.mjs --measure --tag=nachher --out=$HOME/games/.evidence/m11-render3d-fx-atlas-pixel
 *
 * Belege sind KEIN Deliverable (~/games/.evidence/…), der Worktree bekommt nur
 * die 83 PNGs + dieses Skript.
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { inflateSync, deflateSync } from "node:zlib";

const REPO = resolve(new URL("..", import.meta.url).pathname);
const OUT_DEFAULT = join(homedir(), "games/.evidence/m11-render3d-fx-atlas-pixel");
const TILE = 128;
/**
 * Harte Alpha-Kante: mittlere Deckung >= ALPHA_CUT → 255, sonst 0.
 * 64/255 ≈ 25 % Deckung: der 50-%-Schnitt (128) hat bei weich gemalten
 * Sprites den Körper verschluckt (AD-Befund: flail-kugel 20,6 % der Quelle
 * liegt bei α 64..127 → Kugel wurde zur weißen Sichel). Es bleibt binär
 * (0 halbtransparente Pixel), nur die Schwelle ist 25 % statt 50 %.
 */
const ALPHA_CUT = 64;
const MAX_TONES = 8;
/** Rec.709-Luma, identisch in Skript und Test (tests/render3d-fx-atlas-pixel.test.ts). */
const LUMA_MAX = 250;
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function arg(name, fallback) {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  const eq = hit.indexOf("=");
  return eq >= 0 ? hit.slice(eq + 1) : true;
}

/* ---------------------------------------------------------------- PNG ---- */

function decodePng(buf, path) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error(`${path}: keine PNG-Signatur`);
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  const interlace = buf[28];
  if (bitDepth !== 8 || colorType !== 6 || interlace !== 0) {
    throw new Error(`${path}: erwartet RGBA8 non-interlaced (ist depth=${bitDepth} type=${colorType} interlace=${interlace})`);
  }
  const idat = [];
  let idatLen = 0;
  for (let off = 8; off < buf.length; ) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    if (type === "IDAT") {
      idat.push(buf.subarray(off + 8, off + 8 + len));
      idatLen += len;
    }
    off += 12 + len;
  }
  const packed = Buffer.concat(idat.map((c) => Buffer.from(c)), idatLen);
  const raw = inflateSync(packed);
  const stride = w * 4;
  const out = new Uint8Array(w * h * 4);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[pos++];
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const a = x >= 4 ? out[i - 4] : 0;
      const b = y > 0 ? out[i - stride] : 0;
      const c = y > 0 && x >= 4 ? out[i - stride - 4] : 0;
      let v = raw[pos++];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) v += paeth(a, b, c);
      else if (filter !== 0) throw new Error(`${path}: Filter ${filter} unbekannt`);
      out[i] = v & 0xff;
    }
  }
  return { w, h, rgba: out };
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePng(w, h, rgba) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ------------------------------------------------------- Raster-Helfer ---- */

/** Alpha-gewichteter Area-Downsample auf TILE² (Quelle muss Vielfaches sein). */
function areaDownsample(img, path) {
  if (img.w === TILE && img.h === TILE) return Uint8Array.from(img.rgba);
  if (img.w % TILE !== 0 || img.h % TILE !== 0 || img.w !== img.h) {
    throw new Error(`${path}: ${img.w}×${img.h} ist kein ganzzahliges Vielfaches von ${TILE}`);
  }
  const f = img.w / TILE;
  const out = new Uint8Array(TILE * TILE * 4);
  for (let ty = 0; ty < TILE; ty++) {
    for (let tx = 0; tx < TILE; tx++) {
      let sa = 0;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let sy = 0; sy < f; sy++) {
        for (let sx = 0; sx < f; sx++) {
          const i = ((ty * f + sy) * img.w + (tx * f + sx)) * 4;
          const a = img.rgba[i + 3];
          sa += a;
          sr += img.rgba[i] * a;
          sg += img.rgba[i + 1] * a;
          sb += img.rgba[i + 2] * a;
        }
      }
      const o = (ty * TILE + tx) * 4;
      const n = f * f;
      const avgA = sa / n;
      out[o + 3] = Math.round(avgA);
      if (sa > 0) {
        // Additiver Beitrag des Texels = mean(c·α): der Shader zeichnet
        // tex.rgb × Instanz mit AdditiveBlending (fx.ts:734) und ignoriert
        // Textur-Alpha. Vormultiplizieren erhält die Leuchtenergie exakt,
        // wenn die harte Kante die weiche Alpha-Rampe ersetzt.
        const k = avgA / 255;
        out[o] = Math.round((sr / sa) * k);
        out[o + 1] = Math.round((sg / sa) * k);
        out[o + 2] = Math.round((sb / sa) * k);
      }
    }
  }
  return out;
}

function hardAlpha(rgba) {
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = rgba[i] >= ALPHA_CUT ? 255 : 0;
  return rgba;
}

function clampLuma(r, g, b) {
  let rr = r;
  let gg = g;
  let bb = b;
  while (luma(rr, gg, bb) > LUMA_MAX) {
    // dunkelsten Kanal nicht anfassen? größten Kanal senken hält den Farbton am besten.
    if (rr >= gg && rr >= bb) rr--;
    else if (gg >= bb) gg--;
    else bb--;
  }
  return [rr, gg, bb];
}

/** Median-Cut-Palette (≤ 8) mit Kern-/Akzent-/Dominant-Seeds aus dem Sprite. */
function buildPalette(rgba) {
  const samples = [];
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < ALPHA_CUT) continue;
    samples.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
  }
  if (samples.length === 0) return [];
  const avg = (list) => {
    let r = 0;
    let g = 0;
    let b = 0;
    for (const c of list) {
      r += c[0];
      g += c[1];
      b += c[2];
    }
    return [Math.round(r / list.length), Math.round(g / list.length), Math.round(b / list.length)];
  };
  const sat = (c) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
  const byLuma = [...samples].sort((p, q) => luma(q[0], q[1], q[2]) - luma(p[0], p[1], p[2]));
  const bySat = [...samples].sort((p, q) => sat(q) - sat(p));
  const counts = new Map();
  for (const c of samples) {
    const k = (c[0] << 16) | (c[1] << 8) | c[2];
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const dominantKey = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  const seeds = [
    avg(byLuma.slice(0, Math.max(1, Math.ceil(samples.length * 0.03)))), // Kern (hellster Ton)
    avg(bySat.slice(0, Math.max(1, Math.ceil(samples.length * 0.05)))), // Akzent (Sättigung)
    [(dominantKey >> 16) & 0xff, (dominantKey >> 8) & 0xff, dominantKey & 0xff],
  ];

  // Palette-Aufnahme mit Mindestabstand: verhindert, dass mehrere Boxen auf
  // denselben (Near-White-)Ton fallen und Plätze verschwenden (Befund am
  // ersten Bake: flail-einschlag 5× (250,250,250) → effektiv nur 3 Töne).
  const MIN_DIST2 = 14 * 14;
  const palette = [];
  const dist2 = (a, b) => {
    const dr = a[0] - b[0];
    const dg = a[1] - b[1];
    const db = a[2] - b[2];
    return dr * dr + dg * dg + db * db;
  };
  const tryAdd = (c) => {
    const cl = clampLuma(c[0], c[1], c[2]);
    for (const p of palette) if (dist2(p, cl) < MIN_DIST2) return false;
    palette.push(cl);
    return true;
  };
  for (const c of seeds) tryAdd(c);

  // Median-Cut: größte Farb-Range je Box, gewichteter Median; bis MAX_TONES.
  let boxes = [samples];
  while (palette.length + boxes.length < MAX_TONES) {
    let best = -1;
    let bestRange = -1;
    let bestCh = 0;
    for (let bi = 0; bi < boxes.length; bi++) {
      const box = boxes[bi];
      if (box.length < 2) continue;
      for (let ch = 0; ch < 3; ch++) {
        let lo = 255;
        let hi = 0;
        for (const c of box) {
          if (c[ch] < lo) lo = c[ch];
          if (c[ch] > hi) hi = c[ch];
        }
        if (hi - lo > bestRange) {
          bestRange = hi - lo;
          best = bi;
          bestCh = ch;
        }
      }
    }
    if (best < 0 || bestRange <= 0) break;
    const box = boxes[best];
    box.sort((p, q) => p[bestCh] - q[bestCh] || p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
    const half = box.length / 2;
    const split = Math.max(1, Math.min(box.length - 1, Math.floor(half)));
    boxes.splice(best, 1, box.slice(0, split), box.slice(split));
  }
  const boxAvgs = boxes.map((box) => ({ c: avg(box), n: box.length })).sort((a, b) => b.n - a.n);
  for (const { c } of boxAvgs) if (palette.length < MAX_TONES) tryAdd(c);

  // Restplätze mit häufigen, aber deutlich verschiedenen Tönen füllen
  // (Score count × Abstand²) — kein Zufall, stabiler Tiebreaker.
  const candidates = [...counts.entries()]
    .map(([k, n]) => ({ c: [(k >> 16) & 0xff, (k >> 8) & 0xff, k & 0xff], n }))
    .filter(({ c }) => !palette.some((p) => dist2(p, c) < 1))
    .sort((a, b) => a.c[0] - b.c[0] || a.c[1] - b.c[1] || a.c[2] - b.c[2] || a.n - b.n);
  while (palette.length < MAX_TONES) {
    let best = null;
    let bestScore = -1;
    for (const { c, n } of candidates) {
      let d = Infinity;
      for (const p of palette) d = Math.min(d, dist2(p, c));
      const score = n * d;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (!best || bestScore < 1) break;
    if (!tryAdd(best)) {
      const i = candidates.findIndex(({ c }) => c[0] === best[0] && c[1] === best[1] && c[2] === best[2]);
      if (i >= 0) candidates.splice(i, 1);
    }
  }
  return palette;
}

function quantize(rgba, palette) {
  if (palette.length === 0) return rgba;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) {
      rgba[i] = 0;
      rgba[i + 1] = 0;
      rgba[i + 2] = 0;
      continue;
    }
    let best = 0;
    let bestD = Infinity;
    for (let p = 0; p < palette.length; p++) {
      const dr = rgba[i] - palette[p][0];
      const dg = rgba[i + 1] - palette[p][1];
      const db = rgba[i + 2] - palette[p][2];
      const d = dr * dr + dg * dg + db * db;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    rgba[i] = palette[best][0];
    rgba[i + 1] = palette[best][1];
    rgba[i + 2] = palette[best][2];
  }
  return rgba;
}

function bakeRgba(img, path) {
  const small = areaDownsample(img, path);
  hardAlpha(small);
  const palette = buildPalette(small);
  quantize(small, palette);
  return { rgba: small, palette };
}

/* ------------------------------------------------------------ Messung ---- */

function measureRgba(rgba, w, h) {
  const colors = new Set();
  const colorsVisible = new Set();
  let semi = 0;
  let visible = 0;
  let midLuma = 0;
  let nearWhite = 0;
  let maxLuma = 0;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = rgba[i + 3];
      const key = `${rgba[i]},${rgba[i + 1]},${rgba[i + 2]},${a}`;
      colors.add(key);
      if (a > 0 && a < 255) semi++;
      if (a < ALPHA_CUT) continue;
      visible++;
      colorsVisible.add(`${rgba[i]},${rgba[i + 1]},${rgba[i + 2]}`);
      const L = luma(rgba[i], rgba[i + 1], rgba[i + 2]);
      if (L > maxLuma) maxLuma = L;
      if (L > 128 && L < 255) midLuma++;
      if (L > LUMA_MAX) nearWhite++;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  const pixels = w * h;
  const bbox =
    maxX < 0
      ? { x: 0, y: 0, w: 0, h: 0 }
      : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  return {
    w,
    h,
    pixels,
    colors: colors.size,
    colorsVisible: colorsVisible.size,
    semiAlphaPixels: semi,
    semiAlphaShare: +(semi / pixels).toFixed(6),
    visiblePixels: visible,
    midLumaPixels: midLuma,
    midLumaShare: +(midLuma / pixels).toFixed(6),
    nearWhitePixels: nearWhite,
    nearWhiteShare: +(nearWhite / pixels).toFixed(6),
    maxLuma: +maxLuma.toFixed(3),
    alphaBBox: bbox,
    alphaCoverage: +(visible / pixels).toFixed(6),
  };
}

function listSprites(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".png"))
    .sort((a, b) => a.localeCompare(b));
}

/* ----------------------------------------------------- Kontaktbögen ---- */

/** 83 Tiles 128 px, 10 Spalten → Bogen; Hintergrund dunkel (Alpha sichtbar). */
function writeContactSheet(items, path) {
  const COLS = 10;
  const rows = Math.ceil(items.length / COLS);
  const pad = 4;
  const cell = TILE + pad;
  const W = COLS * cell;
  const H = rows * cell;
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = 14;
    out[i + 1] = 12;
    out[i + 2] = 20;
    out[i + 3] = 255;
  }
  items.forEach((it, idx) => {
    const ox = (idx % COLS) * cell;
    const oy = Math.floor(idx / COLS) * cell;
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const si = (y * TILE + x) * 4;
        const a = it.rgba[si + 3];
        if (a === 0) continue;
        const di = ((oy + y) * W + ox + x) * 4;
        out[di] = it.rgba[si];
        out[di + 1] = it.rgba[si + 1];
        out[di + 2] = it.rgba[si + 2];
        out[di + 3] = 255;
      }
    }
  });
  writeFileSync(path, encodePng(W, H, out));
  return { file: basename(path), w: W, h: H, tiles: items.length, cols: COLS };
}

function writeNearest4x(rgba, path) {
  const W = TILE * 4;
  const out = new Uint8Array(W * W * 4);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const si = (Math.floor(y / 4) * TILE + Math.floor(x / 4)) * 4;
      const di = (y * W + x) * 4;
      out[di] = rgba[si];
      out[di + 1] = rgba[si + 1];
      out[di + 2] = rgba[si + 2];
      out[di + 3] = rgba[si + 3];
    }
  }
  writeFileSync(path, encodePng(W, W, out));
}

/* ------------------------------------------------------------- Main ---- */

const MODE = {
  snapshot: Boolean(arg("snapshot", false)),
  measure: Boolean(arg("measure", false)),
  bake: Boolean(arg("bake", false)),
};
const SRC = resolve(String(arg("src", join(REPO, "public/v2/fx"))));
const DST = resolve(String(arg("dst", join(REPO, "public/v2/fx"))));
const OUT = resolve(String(arg("out", OUT_DEFAULT)));
const TAG = String(arg("tag", "lauf"));

if (MODE.snapshot) {
  const dir = resolve(String(arg("snapshot", OUT_DEFAULT)));
  mkdirSync(dir, { recursive: true });
  const files = listSprites(SRC);
  const manifest = {};
  for (const f of files) {
    copyFileSync(join(SRC, f), join(dir, f));
    manifest[f] = createHash("sha256").update(readFileSync(join(dir, f))).digest("hex");
  }
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ src: SRC, count: files.length, files: manifest }, null, 2));
  console.log(`snapshot: ${files.length} Dateien → ${dir}`);
}

if (MODE.measure) {
  mkdirSync(OUT, { recursive: true });
  const files = listSprites(SRC);
  const entries = [];
  const previews = [];
  for (const f of files) {
    const p = join(SRC, f);
    const buf = readFileSync(p);
    const img = decodePng(buf, p);
    const eff = img.w === TILE && img.h === TILE ? Uint8Array.from(img.rgba) : areaDownsample(img, p);
    const effMetrics = measureRgba(eff, TILE, TILE);
    entries.push({
      name: f.replace(/\.png$/, ""),
      file: f,
      bytes: buf.length,
      srcW: img.w,
      srcH: img.h,
      src: img.w === TILE && img.h === TILE ? null : measureRgba(img.rgba, img.w, img.h),
      eff: effMetrics,
    });
    previews.push({ name: f.replace(/\.png$/, ""), rgba: eff });
  }
  // Für Vorher-Bilder: effektives 128er-Raster zeigen, wie der Renderer es sieht.
  const sheet = writeContactSheet(previews, join(OUT, `sheet-83-${TAG}.png`));
  const crops = [];
  for (const base of ["ember-projektil", "flail-kugel", "frost-nova-ring", "thorn-projektil", "storm-blitz", "lantern-orb"]) {
    const hit = previews.find((p) => p.name === `${base}-f0`);
    if (!hit) continue;
    const file = `crop4x-${TAG}-${base}.png`;
    writeNearest4x(hit.rgba, join(OUT, file));
    crops.push(file);
  }
  const summary = {
    count: entries.length,
    allTile128: entries.every((e) => e.eff.w === TILE && e.eff.h === TILE),
    maxColors: Math.max(...entries.map((e) => e.eff.colorsVisible)),
    maxSemiAlphaShare: Math.max(...entries.map((e) => e.eff.semiAlphaShare)),
    maxNearWhitePixels: Math.max(...entries.map((e) => e.eff.nearWhitePixels)),
    maxLuma: +Math.max(...entries.map((e) => e.eff.maxLuma)).toFixed(3),
    srcColorsVisibleMax: Math.max(...entries.map((e) => (e.src ? e.src.colorsVisible : e.eff.colorsVisible))),
    srcColorsTotalMax: Math.max(...entries.map((e) => (e.src ? e.src.colors : e.eff.colors))),
  };
  const result = {
    script: "scripts/m11-fx-atlas-pixel-rebake.mjs",
    mode: "measure",
    tag: TAG,
    at: new Date().toISOString(),
    src: SRC,
    constants: { tile: TILE, alphaCut: ALPHA_CUT, premultiplied: true, maxTones: MAX_TONES, lumaMax: LUMA_MAX, luma: "rec709: 0.2126r+0.7152g+0.0722b" },
    summary,
    sheet,
    crops,
    entries,
  };
  writeFileSync(join(OUT, `fx-atlas-${TAG}.json`), JSON.stringify(result, null, 2));
  console.log(`measure ${TAG}: ${entries.length} Sprites`);
  console.log(JSON.stringify(summary, null, 2));
  console.log(`JSON: ${join(OUT, `fx-atlas-${TAG}.json`)}`);
}

if (MODE.bake) {
  // Nicht in-place backen: SRC muss die 512er-Quelle sein, sonst entsteht ein
  // gemischter Ordner (Re-Bake ist nicht idempotent) und die Quelle ist weg.
  if (SRC === DST) throw new Error(`--bake braucht --src=<512er-Quelle> != --dst (${SRC})`);
  const files = listSprites(SRC);
  if (files.length !== 83) throw new Error(`erwartet 83 Sprites in ${SRC}, gefunden ${files.length}`);
  mkdirSync(DST, { recursive: true });
  const report = [];
  for (const f of files) {
    const p = join(SRC, f);
    const buf = readFileSync(p);
    const img = decodePng(buf, p);
    const baked = bakeRgba(img, p);
    const png = encodePng(TILE, TILE, baked.rgba);
    writeFileSync(join(DST, f), png);
    const m = measureRgba(baked.rgba, TILE, TILE);
    report.push({ file: f, bytesIn: buf.length, bytesOut: png.length, palette: baked.palette, ...m });
  }
  const bad = report.filter(
    (r) => r.colorsVisible > MAX_TONES || r.semiAlphaPixels !== 0 || r.maxLuma > LUMA_MAX || r.w !== TILE || r.h !== TILE,
  );
  const result = {
    script: "scripts/m11-fx-atlas-pixel-rebake.mjs",
    mode: "bake",
    at: new Date().toISOString(),
    src: SRC,
    dst: DST,
    count: report.length,
    bad: bad.map((b) => b.file),
    files: report,
  };
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "fx-atlas-bake-report.json"), JSON.stringify(result, null, 2));
  console.log(`bake: ${report.length} Dateien → ${DST}`);
  console.log(`Verstoesse: ${bad.length}${bad.length ? ` (${bad.map((b) => b.file).join(", ")})` : ""}`);
  if (bad.length) process.exitCode = 1;
  if (!existsSync(join(DST, files[0]))) throw new Error("kein Output geschrieben");
}
