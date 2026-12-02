/**
 * m11-fx-atlas-pixel-rebake.mjs — Lane m11-render3d-fx-atlas-pixel (K1/K2/K3).
 *
 * Bedarf (AD-Befund m11-render3d-weapon-vfx-live R1/R2): `public/v2/fx/*.png`
 * sind 512-px-Malkunst (bis 31k Farben, weiche Alpha-Säume). fx.ts blittet sie
 * beim Atlas-Bau auf 128-px-Tiles (FX_SPRITE_TILE_PX=128, FX_SPRITE_TEXEL_PER_M
 * =32) und zeichnet sie mit ~2,7–3,6 Bild-px/Texel → Mixel/weiche Kanten neben
 * 1-px-Props; Treffer (ttl 0,14 s) kollabieren zu weißen Kapseln.
 *
 * Dieses Werkzeug rastert ALLE Sprites des Quellverzeichnisses am 128er-Raster
 * NEU — OHNE neues Artwork: Form/Silhouette der Quelle bleibt, nur
 * Rasterung/Farbtiefe werden spielgerecht:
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
 *                      JSON + Kontaktbogen (alle auf einem Bogen) + 4×-Nearest-
 *                      Crops der 6 Waffen (f0).
 *   --check            TROCKENLAUF: voller Bake im Speicher (decode + Raster-
 *                      Pipeline + Vertragsprüfung), KEIN Schreibzugriff und
 *                      kein mkdir — Beleg für "Snapshot ist rebake-fähig".
 *   --bake             schreibt die Dateien 128×128 aus --src nach --dst.
 *
 * Die Erwartung an den Quell-Snapshot ist ABGELEITET (Lane
 * m11-fx-atlas-rebake-84-guard): Vergleichsliste ist die Dateiliste von
 * `--expect` (Default `public/v2/fx` im Repo), nicht eine Zahl im Code. Eine
 * neue FX-Datei im Repo ist damit automatisch erwartet; fehlt sie im Snapshot
 * (oder ist dort eine überzählige), nennt der Fehler die NAMEN.
 *
 * Aufruf:
 *   node scripts/m11-fx-atlas-pixel-rebake.mjs --snapshot=$HOME/games/.evidence/m11-render3d-fx-atlas-pixel/source-512
 *   node scripts/m11-fx-atlas-pixel-rebake.mjs --measure --tag=vorher --out=$HOME/games/.evidence/m11-render3d-fx-atlas-pixel
 *   node scripts/m11-fx-atlas-pixel-rebake.mjs --check --src=<snapshot>
 *   node scripts/m11-fx-atlas-pixel-rebake.mjs --bake --src=$HOME/games/.evidence/m11-render3d-fx-atlas-pixel/source-512 --dst=public/v2/fx
 *   node scripts/m11-fx-atlas-pixel-rebake.mjs --measure --tag=nachher --out=$HOME/games/.evidence/m11-render3d-fx-atlas-pixel
 *
 * Belege sind KEIN Deliverable (~/games/.evidence/…), der Worktree bekommt nur
 * die PNGs + dieses Skript.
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

/* ------------------------------------------- Feinschliff (Lane 01.12.) ---- */

/**
 * K2a Despeckle: sichtbare Inseln (8-Konnektivität) mit <= 2 px entfernen.
 * Die größte Komponente (= der Effekt selbst) bleibt immer stehen; die
 * Silhouette/Form ändert sich nur um einzelne abgelöste Streupixel. Die
 * BBox wird vor/nach gemessen und im Bericht ausgewiesen (Korridor +-15 %).
 */
const DESPECKLE_MAX_PX = 2;
/** AD R2 K3: helle Glanz-Inseln ≤ 2 px bleiben stehen, max. 8 je Sprite. */
const MAX_GLINTS = 8;
/** Glanz-Schwelle: Inseln ≤ 2 px ab dieser mittleren Luma bleiben stehen. */
const GLINT_MIN_LUMA = 140;

function visibleComponents(rgba, w, h) {
  const seen = new Uint8Array(w * h);
  const comps = [];
  const stack = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || rgba[i * 4 + 3] < ALPHA_CUT) continue;
    seen[i] = 1;
    stack.length = 0;
    stack.push(i);
    const cells = [];
    while (stack.length) {
      const p = stack.pop();
      cells.push(p);
      const x = p % w;
      const y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (seen[q] || rgba[q * 4 + 3] < ALPHA_CUT) continue;
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    comps.push(cells);
  }
  return comps;
}

function despeckle(rgba, w, h, maxPx = DESPECKLE_MAX_PX, maxGlints = MAX_GLINTS) {
  const comps = visibleComponents(rgba, w, h);
  if (comps.length <= 1) return { removed: 0, removedPx: 0, glints: 0, islandsBefore: comps.length };
  comps.sort((a, b) => b.length - a.length);
  const small = comps.slice(1).filter((c) => c.length <= maxPx);
  const own = (c) => {
    let s = 0;
    for (const p of c) s += luma(rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]);
    return s / c.length;
  };
  // Umgebung ohne die Insel selbst (alpha-sichtbar, 8-Konnektivität)
  const around = (c) => {
    const self = new Set(c);
    let s = 0;
    let n = 0;
    for (const p of c) {
      const x = p % w;
      const y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (self.has(q) || rgba[q * 4 + 3] < ALPHA_CUT) continue;
          s += luma(rgba[q * 4], rgba[q * 4 + 1], rgba[q * 4 + 2]);
          n++;
        }
      }
    }
    return n ? s / n : null;
  };
  /**
   * AD-Abnahme Runde 2 (K3, löst die Glints-Frage): keine dunklen Inseln
   * ≤ 2 px; helle Glanz-Inseln bleiben stehen (ART.md Regel 4: Einzelpixel als
   * Glanzpunkte), max. MAX_GLINTS je Sprite.
   *
   * Schwelle gemessen, nicht geraten: die Inseln in den drei benannten Sprites
   * liegen bei mittlerer Luma 46–127 (Sprenkel, tonal gleich ihrer Umgebung)
   * bzw. 143–206 (echte Glanz-Chips). Schwelle 140 trennt beides.
   */
  const glintCandidates = [];
  const trash = [];
  for (const c of small) {
    const o = own(c);
    if (o >= GLINT_MIN_LUMA) glintCandidates.push({ c, o });
    else trash.push(c);
  }
  glintCandidates.sort((x, y) => y.o - x.o);
  const keep = glintCandidates.slice(0, maxGlints).map((g) => g.c);
  for (const g of glintCandidates.slice(maxGlints)) trash.push(g.c);
  let removed = 0;
  let removedPx = 0;
  for (const c of trash) {
    removed++;
    removedPx += c.length;
    for (const p of c) {
      rgba[p * 4] = 0;
      rgba[p * 4 + 1] = 0;
      rgba[p * 4 + 2] = 0;
      rgba[p * 4 + 3] = 0;
    }
  }
  return { removed, removedPx, glints: keep.length, islandsBefore: comps.length };
}

/**
 * K3-Vertrag nach AD-Runde 2: Inseln ≤ 2 px dürfen nur als helle Glanz-Inseln
 * (mittlere Luma ≥ GLINT_MIN_LUMA) stehen bleiben, max. MAX_GLINTS je Sprite.
 * Dunkle Sprenkel sind immer ein Verstoß.
 */
function tinyIslandStats(rgba, w, h) {
  const comps = visibleComponents(rgba, w, h);
  comps.sort((a, b) => b.length - a.length);
  const small = comps.slice(1).filter((c) => c.length <= 2);
  let dark = 0;
  let glints = 0;
  for (const c of small) {
    let s = 0;
    for (const p of c) s += luma(rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]);
    if (s / c.length >= GLINT_MIN_LUMA) glints++;
    else dark++;
  }
  return { dark, glints };
}

/** BBox + Insel-Zensus (8-Konnektivität) eines Rasters — K1/K3-Vertrag. */
function censusRgba(rgba, w, h) {
  const comps = visibleComponents(rgba, w, h);
  const sizes = comps.map((c) => c.length).sort((a, b) => b - a);
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let visible = 0;
  let midTone = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (rgba[i + 3] < ALPHA_CUT) continue;
      visible++;
      const L = luma(rgba[i], rgba[i + 1], rgba[i + 2]);
      if (L >= 128 && L <= 220) midTone++;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  const bbox = maxX < 0 ? { x: 0, y: 0, w: 0, h: 0 } : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  return {
    islands: sizes.length,
    islands1: sizes.filter((s) => s === 1).length,
    islands2: sizes.filter((s) => s === 2).length,
    islandsLe2: sizes.filter((s) => s <= 2).length,
    islandsLe4: sizes.filter((s) => s <= 4).length,
    islandLargest: sizes[0] ?? 0,
    islandSizesTop: sizes.slice(0, 8),
    visiblePixels: visible,
    midTonePixels: midTone,
    midToneShare: visible ? +(midTone / visible).toFixed(6) : 0,
    alphaBBox: bbox,
  };
}

/**
 * K1/K3 2-Ton-Flecken im Ringband (Kante des Siegels). Definition (AD-Runde 1
 * geschärft): "2-Ton-Patch" = zusammenhängender Cluster des dunklen
 * Ringband-Tons (Luma < 90, ≥ 100 px im Band — der Ton, der als dunkler
 * Fleck/Flicken im sonst hellblauen Band steht); Fleck > 4 px =
 * Cluster-BBox-Kante > 4 px. Ringband = Annulus ab 0,62·R um die BBox-Mitte.
 *
 * Die erste Definition ("Ton ≠ 3×3-Mehrheitston") zählte auch normale
 * Schattierungsübergänge (54/47/62/55 Cluster) und war nur mit einer globalen
 * Glättung auf 0 zu bringen — die AD-Abnahme hat genau diese Glättung als
 * Streifen/Filter-Look abgelehnt (`toneSmooth` 1254 px/Frame).
 */
function ringPatchNoise(rgba, w, h) {
  const bbox = censusRgba(rgba, w, h).alphaBBox;
  const cx = bbox.x + (bbox.w - 1) / 2;
  const cy = bbox.y + (bbox.h - 1) / 2;
  const R = Math.max(bbox.w, bbox.h) / 2;
  const inRing = (x, y) => Math.hypot(x - cx, y - cy) >= 0.62 * R;
  const toneAt = (i) => `${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}`;
  const hist = new Map();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (rgba[i * 4 + 3] < ALPHA_CUT || !inRing(x, y)) continue;
      const k = toneAt(i);
      hist.set(k, (hist.get(k) ?? 0) + 1);
    }
  }
  let patchTone = null;
  for (const [k, n] of hist) {
    const [r, g, b] = k.split(",").map(Number);
    if (luma(r, g, b) >= 90 || n < 100) continue;
    if (!patchTone || n > patchTone.n) patchTone = { key: k, n };
  }
  const noise = new Uint8Array(w * h);
  if (patchTone) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (rgba[i * 4 + 3] < ALPHA_CUT || !inRing(x, y)) continue;
        if (toneAt(i) === patchTone.key) noise[i] = 1;
      }
    }
  }
  const seen = new Uint8Array(w * h);
  const clusters = [];
  for (let i = 0; i < w * h; i++) {
    if (!noise[i] || seen[i]) continue;
    seen[i] = 1;
    const stack = [i];
    const px = [];
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    while (stack.length) {
      const p = stack.pop();
      px.push(p);
      const x = p % w;
      const y = (p / w) | 0;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (noise[q] && !seen[q]) {
            seen[q] = 1;
            stack.push(q);
          }
        }
      }
    }
    clusters.push({ px, edge: Math.max(maxX - minX + 1, maxY - minY + 1) });
  }
  return { patchTone: patchTone ? patchTone.key : null, patchPx: patchTone ? patchTone.n : 0, clusters };
}

function ringFlecks(rgba, w, h) {
  const { patchPx, clusters } = ringPatchNoise(rgba, w, h);
  return {
    patchPixels: patchPx,
    clusters: clusters.length,
    clustersGt4: clusters.filter((c) => c.edge > 4).length,
    maxEdge: clusters.reduce((m, c) => Math.max(m, c.edge), 0),
    patchPxGt4: clusters.filter((c) => c.edge > 4).reduce((s, c) => s + c.px.length, 0),
  };
}

/**
 * K2 Ringband-Fix, gezielt statt flächig: nur die Cluster des dunklen
 * 2-Ton-Patch-Tons mit BBox-Kante > 4 px werden auf den lokalen Mehrheitston
 * ihrer Umgebung umgetont (AD R1: ≤ 200 px/Frame, die globale Glättung
 * veränderte 1254 px = Streifen). Wiederholt, bis kein Cluster > 4 px bleibt.
 */
function repairRingFlecks(rgba, w, h, maxPasses = 4) {
  let recoloredPx = 0;
  let passes = 0;
  let maxEdgeFinal = 0;
  for (let pass = 0; pass < maxPasses; pass++) {
    const { clusters } = ringPatchNoise(rgba, w, h);
    const targets = clusters.filter((c) => c.edge > 4);
    maxEdgeFinal = clusters.reduce((m, c) => Math.max(m, c.edge), 0);
    if (!targets.length) break;
    passes++;
    for (const c of targets) {
      for (const p of c.px) {
        const x = p % w;
        const y = (p / w) | 0;
        const counts = new Map();
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const q = ny * w + nx;
            if (rgba[q * 4 + 3] < ALPHA_CUT) continue;
            const k = `${rgba[q * 4]},${rgba[q * 4 + 1]},${rgba[q * 4 + 2]}`;
            if (luma(rgba[q * 4], rgba[q * 4 + 1], rgba[q * 4 + 2]) < 90) continue; // dunkle Nachbarn ignorieren
            counts.set(k, (counts.get(k) ?? 0) + 1);
          }
        }
        let best = "";
        let bestN = 0;
        for (const [k, n] of counts) {
          if (n > bestN) {
            bestN = n;
            best = k;
          }
        }
        if (!best) continue;
        const [r, g, b] = best.split(",").map(Number);
        rgba[p * 4] = r;
        rgba[p * 4 + 1] = g;
        rgba[p * 4 + 2] = b;
        recoloredPx++;
      }
    }
  }
  return { recoloredPx, passes, maxEdgeFinal };
}

/**
 * K2b storm-blitz: im M25-Bild nur eine dünne helle Linie vor grauen Skeletten.
 * Aufbau nach AD-Abnahme R1 (FAIL 2/5, Belege `cmp-storm-additiv-grau.png`):
 * KEIN Innenring (ART.md Regel 1: Kontur nur außen), Form über Tonflächen:
 *  1. Fastweiß-Band (Luma > 190, nicht der hellste Kern) → Mittelton der
 *     eigenen Palette (Kern bekommt einen Körper statt zweitem Weiß),
 *  2. Weißkern auf ≤ 900 px verschmälern (1-px-Erosion in den Mittelton,
 *     max. 4 Runden) → 3 Tonstufen im Körper (Kern / Schulter / Body),
 *  3. Außenkontur 2 px in Palettenindex 0 (#06070c, ART.md-Konturfarbe) —
 *     ART.md sagt 1 px, die AD-Abnahme fordert 2 px mit Messgrund: über
 *     Knochen (additive Basis ≈157) bleibt von 1 px nur ein 20-%-Saum.
 * Keine neuen Töne außer Index 0, Alpha bleibt binär.
 * Messgröße: Rand-Kontrast (Kern−Ring)/Ring auf dem M25-Shot 1280×720.
 */
const STORM_NEAR_WHITE = 190;
const STORM_CORE_MAX_PX = 900;
const PALETTE_INK = [0x06, 0x07, 0x0c];

function stormReadability(rgba, w, h) {
  const tones = new Map();
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] < ALPHA_CUT) continue;
    const k = `${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}`;
    if (!tones.has(k)) tones.set(k, luma(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]));
  }
  const list = [...tones.entries()].map(([k, L]) => ({ rgb: k.split(",").map(Number), L })).sort((a, b) => b.L - a.L);
  if (list.length < 3) return { applied: false };
  const core = list[0];
  // Mittelton = Ton mit Luma am nächsten an 150, aber nicht Kern.
  const mid = [...list.slice(1)].sort((a, b) => Math.abs(a.L - 150) - Math.abs(b.L - 150))[0];
  const setPx = (i, c) => {
    rgba[i * 4] = c[0];
    rgba[i * 4 + 1] = c[1];
    rgba[i * 4 + 2] = c[2];
    rgba[i * 4 + 3] = 255;
  };
  // 1) Fastweiß-Band → Mittelton (nur vorhandene Töne, keine neuen Farben)
  const nearWhiteKeys = new Set(
    list.filter((t) => t !== core && t.L > STORM_NEAR_WHITE).map((t) => `${t.rgb[0]},${t.rgb[1]},${t.rgb[2]}`),
  );
  let nearWhitePx = 0;
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] < ALPHA_CUT) continue;
    const k = `${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}`;
    if (!nearWhiteKeys.has(k)) continue;
    nearWhitePx++;
    setPx(i, mid.rgb);
  }
  // 2) Weißkern verschmälern: 1-px-Erosion in den Mittelton, bis Kern ≤ 900 px
  const coreKey = `${core.rgb[0]},${core.rgb[1]},${core.rgb[2]}`;
  const coreMask = () => {
    let n = 0;
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (rgba[i * 4 + 3] < ALPHA_CUT) continue;
      if (`${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}` === coreKey) {
        mask[i] = 1;
        n++;
      }
    }
    return { mask, n };
  };
  let { mask, n: corePx } = coreMask();
  const coreBefore = corePx;
  let erodePasses = 0;
  while (corePx > STORM_CORE_MAX_PX && erodePasses < 4) {
    const erode = [];
    for (let p = 0; p < w * h; p++) {
      if (!mask[p]) continue;
      const x = p % w;
      const y = (p / w) | 0;
      if ((x > 0 && !mask[p - 1]) || (x < w - 1 && !mask[p + 1]) || (y > 0 && !mask[p - w]) || (y < h - 1 && !mask[p + w])) {
        erode.push(p);
      }
    }
    for (const p of erode) setPx(p, mid.rgb);
    corePx -= erode.length;
    erodePasses++;
    ({ mask } = coreMask());
  }
  // 2b) Kern entgrauen (AD R2 K1a): hellster Ton neutral #fafafa (b-r = 0) ist
  //     im Bild genau der Knochenton; kühles Weiß mit b-r >= 12 hebt ihn ab.
  //     Luma bleibt <= 250 (Near-White-Korridor).
  const COOL_CORE = [238, 246, 255];
  for (let p = 0; p < w * h; p++) {
    if (rgba[p * 4 + 3] < ALPHA_CUT) continue;
    if (`${rgba[p * 4]},${rgba[p * 4 + 1]},${rgba[p * 4 + 2]}` !== coreKey) continue;
    rgba[p * 4] = COOL_CORE[0];
    rgba[p * 4 + 1] = COOL_CORE[1];
    rgba[p * 4 + 2] = COOL_CORE[2];
  }
  // 2c) Spitze verbreitern (AD R2 K2): 1-px-Zeilenläufe der Silhouette bekommen
  //     einen zweiten Pixel zur BBox-Mitte hin, damit die Spitze additiv nicht
  //     zu einer Punktreihe zerfällt.
  let widened = 0;
  {
    const bbox = censusRgba(rgba, w, h).alphaBBox;
    const cx = bbox.x + (bbox.w - 1) / 2;
    for (let y = 0; y < h; y++) {
      let x = 0;
      while (x < w) {
        if (rgba[(y * w + x) * 4 + 3] < ALPHA_CUT) {
          x++;
          continue;
        }
        let run = 1;
        while (x + run < w && rgba[(y * w + x + run) * 4 + 3] >= ALPHA_CUT) run++;
        if (run === 1) {
          const side = x < cx ? x + 1 : x - 1;
          if (side >= 0 && side < w && rgba[(y * w + side) * 4 + 3] < ALPHA_CUT) {
            const src = (y * w + x) * 4;
            const dst = (y * w + side) * 4;
            rgba[dst] = rgba[src];
            rgba[dst + 1] = rgba[src + 1];
            rgba[dst + 2] = rgba[src + 2];
            rgba[dst + 3] = 255;
            widened++;
          }
        }
        x += run;
      }
    }
  }
  // 3) Außenkontur 2 px in Palettenindex 0 (nur außen, nie innen)
  let grown = 0;
  for (let ring = 0; ring < 2; ring++) {
    const outside = [];
    for (let p = 0; p < w * h; p++) {
      if (rgba[p * 4 + 3] >= ALPHA_CUT) continue;
      const x = p % w;
      const y = (p / w) | 0;
      if (
        (x > 0 && rgba[(p - 1) * 4 + 3] >= ALPHA_CUT) ||
        (x < w - 1 && rgba[(p + 1) * 4 + 3] >= ALPHA_CUT) ||
        (y > 0 && rgba[(p - w) * 4 + 3] >= ALPHA_CUT) ||
        (y < h - 1 && rgba[(p + w) * 4 + 3] >= ALPHA_CUT)
      ) {
        outside.push(p);
      }
    }
    for (const p of outside) {
      setPx(p, PALETTE_INK);
      grown++;
    }
  }
  return {
    applied: true,
    grown,
    coreBefore,
    coreAfter: corePx,
    coreRgb: COOL_CORE,
    widenedPx: widened,
    erodePasses,
    nearWhitePx,
    midLuma: +mid.L.toFixed(1),
    coreLuma: +core.L.toFixed(1),
    contour: "PAL[0] #06070c, 2 px aussen",
  };
}

function bakeRgba(img, path) {
  const small = areaDownsample(img, path);
  hardAlpha(small);
  const palette = buildPalette(small);
  quantize(small, palette);
  const before = censusRgba(small, TILE, TILE);
  const speckle = despeckle(small, TILE, TILE);
  const upperTrim = path.includes("/") ? path.slice(path.lastIndexOf("/") + 1) : path;
  let storm = null;
  let toneSmooth = null;
  if (/^storm-blitz-f\d\.png$/.test(upperTrim)) storm = stormReadability(small, TILE, TILE);
  if (/^thunder-seal-bodensiegel-f\d\.png$/.test(upperTrim)) {
    toneSmooth = repairRingFlecks(small, TILE, TILE, 4);
  }
  // Storm-Erosion/Dilation kann 1–2-px-Reste erzeugen → Vertrag "0 Inseln ≤ 2 px"
  // gilt nach ALLEN Schritten, deshalb am Ende noch einmal Despeckle.
  const speckleAfter = despeckle(small, TILE, TILE);
  const after = censusRgba(small, TILE, TILE);
  return { rgba: small, palette, speckle, speckleAfter, storm, toneSmooth, censusBefore: before, censusAfter: after };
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

/* ------------------------------------ Quell-Erwartung (abgeleitet) ---- */

/**
 * Kanonisches Quellverzeichnis der FX (Repo, `public/v2/fx`) — DIE Referenz
 * für die Erwartung. Kein Zähl-Literal: die Liste kommt aus dem Verzeichnis,
 * damit eine neue FX-Datei den Rebake nicht mehr an einer Zahl scheitern lässt
 * (Lane m11-fx-atlas-rebake-84-guard, Anlass: 83 vs. `lantern-einschlag-f0`).
 */
export const FX_SOURCE_DIR = join(REPO, "public/v2/fx");

/**
 * FX-Quellen OHNE Runtime-Atlas-Slot — mit Grund. Alles, was weder hier noch
 * in `WEAPON_VFX_SPRITES` / `FX_HIT_IMPACT(_EVO)_BASES` (`src/render3d/fx.ts`)
 * steht, ist eine unklassifizierte neue Datei: der Guard-Test
 * (`tests/m11-fx-atlas-rebake-count.test.ts`) macht sie rot, bevor der Bake
 * sie stillschweigend mitnimmt.
 *
 * Quelle der Einordnung: docs/lanes/m11-render3d-fx-atlas-pixel.md:161
 * (Zweit-/Satelliten-Art; `SIM_EVENT.HIT` und Satelliten rendern prozedural).
 */
export const FX_NON_ATLAS_SOURCES = Object.freeze({
  // Lane m11-render3d-vfx-bind-frost-flegel K1/K2: die alten Sticker von
  // frost/flail bleiben als Dateien liegen (Auftrag), sind aber fuer diese
  // Waffen durch die gebackenen Rezept-Frames ersetzt (frost-nova/flail-swing,
  // im Atlas gebunden). Grund der Ablage: Deckungsgleich mit dem Auftrag
  // "Die Dateien bleiben liegen".
  "frost-nova-ring-f0": "abgeloester Frost-Sticker (ersetzt durch frost-nova-f0 im Atlas)",
  "frost-nova-ring-f1": "abgeloester Frost-Sticker (ersetzt durch frost-nova-f1 im Atlas)",
  "frost-nova-ring-f2": "abgeloester Frost-Sticker (ersetzt durch frost-nova-f2 im Atlas)",
  "frost-nova-ring-f3": "abgeloester Frost-Sticker (ersetzt durch frost-nova-f3 im Atlas)",
  "frost-nova-ring-f4": "abgeloester Frost-Sticker (ersetzt durch frost-nova-f4 im Atlas)",
  "frost-nova-ring-f5": "abgeloester Frost-Sticker (ersetzt durch frost-nova-f5 im Atlas)",
  "frost-nova-ring-f6": "abgeloester Frost-Sticker (ersetzt durch frost-nova-f6 im Atlas)",
  "frost-nova-ring-f7": "abgeloester Frost-Sticker (kein Nachfolger: neues Set hat 7 Frames)",
  "flail-kugel-f0": "abgeloester Flegel-Kugel-Glow (ersetzt durch flail-swing-f0..3 im Atlas)",
  "flail-schwung-f0": "Schwung-Flipbook der Waffe (Satelliten-/Zweit-Art, kein Atlas-Tile)",
  "flail-schwung-f1": "Schwung-Flipbook der Waffe (Satelliten-/Zweit-Art, kein Atlas-Tile)",
  "flail-schwung-f2": "Schwung-Flipbook der Waffe (Satelliten-/Zweit-Art, kein Atlas-Tile)",
  "flail-schwung-f3": "Schwung-Flipbook der Waffe (Satelliten-/Zweit-Art, kein Atlas-Tile)",
  "flail-schwung-f4": "Schwung-Flipbook der Waffe (Satelliten-/Zweit-Art, kein Atlas-Tile)",
  "flail-schwung-f5": "Schwung-Flipbook der Waffe (Satelliten-/Zweit-Art, kein Atlas-Tile)",
  "lantern-orbit-aura-f0": "Orbit-Aura-Flipbook (Satelliten-Art, kein Atlas-Tile)",
  "lantern-orbit-aura-f1": "Orbit-Aura-Flipbook (Satelliten-Art, kein Atlas-Tile)",
  "lantern-orbit-aura-f2": "Orbit-Aura-Flipbook (Satelliten-Art, kein Atlas-Tile)",
  "lantern-orbit-aura-f3": "Orbit-Aura-Flipbook (Satelliten-Art, kein Atlas-Tile)",
  "lantern-orbit-aura-f4": "Orbit-Aura-Flipbook (Satelliten-Art, kein Atlas-Tile)",
  "lantern-orbit-aura-f5": "Orbit-Aura-Flipbook (Satelliten-Art, kein Atlas-Tile)",
  "eternal-winter-eisspitzen-f0": "Eisspitzen-Ring (Zweit-Art der Evo, prozedural gerendert)",
  "soul-beacon-aura-f0": "Verbindungskreis der Seele (Zweit-Art, prozedural gerendert)",
  "thunder-seal-kettenblitz-f0": "Kettenblitz-Segment (Zweit-Art, prozedural gerendert)",
});

/** Erwartete Quell-Dateinamen = Dateiliste des Repo-Verzeichnisses (sortiert). */
export function expectedFxSources(dir = FX_SOURCE_DIR) {
  return listSprites(dir);
}

/**
 * Snapshot-Abgleich als Mengendifferenz. `missing` = erwartet, im Snapshot
 * nicht vorhanden (z. B. `lantern-einschlag-f0.png` in einem alten Snapshot);
 * `extra` = im Snapshot, im Repo unbekannt. Beide Listen sortiert.
 */
export function sourceDiff(expected, actual) {
  const exp = new Set(expected);
  const act = new Set(actual);
  const missing = [...expected].filter((f) => !act.has(f)).sort((a, b) => a.localeCompare(b));
  const extra = [...actual].filter((f) => !exp.has(f)).sort((a, b) => a.localeCompare(b));
  return { missing, extra };
}

/**
 * Vertrag Dateibestand ↔ Atlas-Slots (reine Funktion, Test/Probe/Skript):
 *  - `unclassified`: Datei ohne Atlas-Slot UND ohne Eintrag in
 *    FX_NON_ATLAS_SOURCES → der Guard-Fall "neue FX-Datei ohne Slot/Tabelle".
 *  - `stale`: Nicht-Atlas-Eintrag ohne Datei (Liste veraltet).
 *  - `unboundAtlas`: Atlas-Slot ohne Datei (Atlas würde ins Leere laden).
 */
export function checkSourceCoverage(files, atlasNames) {
  const atlas = new Set(atlasNames);
  const have = new Set(files);
  const unclassified = files.filter(
    (f) => !atlas.has(f.replace(/\.png$/, "")) && !(f.replace(/\.png$/, "") in FX_NON_ATLAS_SOURCES),
  );
  const stale = Object.keys(FX_NON_ATLAS_SOURCES).filter((n) => !have.has(`${n}.png`));
  const unboundAtlas = atlasNames.filter((n) => !have.has(`${n}.png`));
  return { unclassified, stale, unboundAtlas, atlasTiles: atlasNames.length };
}

/** Snapshot gegen die abgeleitete Erwartung prüfen; wirft mit NAMEN, nicht Zahlen. */
function assertSnapshotMatchesRepo(files, expectDir) {
  const expected = expectedFxSources(expectDir);
  if (expected.length === 0) {
    throw new Error(`Erwartung leer: ${expectDir} enthält keine PNGs (--expect prüfen)`);
  }
  const { missing, extra } = sourceDiff(expected, files);
  if (missing.length || extra.length) {
    throw new Error(
      `Quell-Snapshot weicht von ${expectDir} ab: ` +
        `${missing.length} fehlen${missing.length ? ` (${missing.slice(0, 8).join(", ")}${missing.length > 8 ? ", …" : ""})` : ""}, ` +
        `${extra.length} überzählig${extra.length ? ` (${extra.slice(0, 8).join(", ")}${extra.length > 8 ? ", …" : ""})` : ""}`,
    );
  }
  return expected;
}

/** Vertrags-Verstöße einer gebackenen Datei (Bake und --check teilen die Liste). */
function contractBreaches(rec) {
  const reasons = [];
  if (rec.colorsVisible > MAX_TONES) reasons.push(`colorsVisible ${rec.colorsVisible} > ${MAX_TONES}`);
  if (rec.semiAlphaPixels !== 0) reasons.push(`semiAlphaPixels ${rec.semiAlphaPixels} != 0`);
  if (rec.maxLuma > LUMA_MAX) reasons.push(`maxLuma ${rec.maxLuma} > ${LUMA_MAX}`);
  if (rec.w !== TILE || rec.h !== TILE) reasons.push(`Groesse ${rec.w}x${rec.h} != ${TILE}`);
  if (rec.post.tinyIslands.dark !== 0) reasons.push(`dunkle Inseln <=2px: ${rec.post.tinyIslands.dark}`);
  if (rec.post.tinyIslands.glints > MAX_GLINTS) reasons.push(`Glints ${rec.post.tinyIslands.glints} > ${MAX_GLINTS}`);
  return reasons;
}

/* ----------------------------------------------------- Kontaktbögen ---- */

/** Alle Tiles 128 px, 10 Spalten → Bogen; Hintergrund dunkel (Alpha sichtbar). */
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

/**
 * K1 Storm-Kante auf dem M25-Shot (1280×720): Skeleton-Mittelton aus der
 * Effekt-Region (Median), Kern = hellste 2 % der Region, Ring = 1–2 px um den
 * Kern (ohne Kern, über Grundrauschen). Rand-Kontrast = (Kern−Ring)/Ring.
 * Linienbreite = Median der Läufe ≥ Skeleton+30 je Zeile.
 */
function edgeMetrics(shotPath, probePath, id) {
  const shot = decodePng(readFileSync(shotPath), shotPath);
  const probe = JSON.parse(readFileSync(probePath, "utf8"));
  const eff = probe.effects?.[id];
  if (!eff) throw new Error(`Probe-JSON ohne effects.${id}`);
  const { x0, y0, x1, y1 } = eff.region;
  const w = shot.w;
  const L = [];
  const at = (x, y) => {
    const i = (y * w + x) * 4;
    return 0.2126 * shot.rgba[i] + 0.7152 * shot.rgba[i + 1] + 0.0722 * shot.rgba[i + 2];
  };
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) L.push(at(x, y));
  L.sort((a, b) => a - b);
  const median = L[(L.length / 2) | 0];
  const p98 = L[Math.min(L.length - 1, Math.floor(L.length * 0.98))];
  const coreThr = Math.max(p98, median + 40);
  const core = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (at(x, y) >= coreThr) core.push([x, y]);
  const coreSet = new Set(core.map(([x, y]) => y * w + x));
  const ringL = [];
  for (const [x, y] of core) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < x0 || ny < y0 || nx >= x1 || ny >= y1) continue;
        const q = ny * w + nx;
        if (coreSet.has(q)) continue;
        const v = at(nx, ny);
        if (v < median * 0.8) continue;
        ringL.push(v);
      }
    }
  }
  const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
  const coreLuma = mean(core.map(([x, y]) => at(x, y)));
  const ringLuma = mean(ringL);
  const runs = [];
  const lineThr = median + 30;
  for (let y = y0; y < y1; y++) {
    let run = 0;
    for (let x = x0; x < x1; x++) {
      if (at(x, y) >= lineThr) run++;
      else if (run) {
        runs.push(run);
        run = 0;
      }
    }
    if (run) runs.push(run);
  }
  runs.sort((a, b) => a - b);
  return {
    id,
    shot: basename(shotPath),
    region: { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 },
    skeletonMedianLuma: +median.toFixed(3),
    coreLuma: +coreLuma.toFixed(3),
    corePixels: core.length,
    ringLuma: +ringLuma.toFixed(3),
    ringPixels: ringL.length,
    rimContrastPct: +(((coreLuma - ringLuma) / Math.max(1, ringLuma)) * 100).toFixed(2),
    lineWidthMedianPx: runs.length ? +runs[(runs.length / 2) | 0].toFixed(2) : 0,
    linePixels: runs.reduce((s, v) => s + v, 0),
    rendererString: probe.rendererString ?? null,
    jsErrors: probe.errors?.length ?? null,
    probeAt: probe.at ?? null,
  };
}

/* ------------------------------------------------------------- Main ---- */

const MODE = {
  snapshot: Boolean(arg("snapshot", false)),
  measure: Boolean(arg("measure", false)),
  census: Boolean(arg("census", false)),
  check: Boolean(arg("check", false)),
  bake: Boolean(arg("bake", false)),
};
const SRC = resolve(String(arg("src", join(REPO, "public/v2/fx"))));
const DST = resolve(String(arg("dst", join(REPO, "public/v2/fx"))));
const OUT = resolve(String(arg("out", OUT_DEFAULT)));
/** Vergleichsliste für die Erwartung (Default: Repo-Quellen). */
const EXPECT = resolve(String(arg("expect", FX_SOURCE_DIR)));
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
  const sheet = writeContactSheet(previews, join(OUT, `sheet-${previews.length}-${TAG}.png`));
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

if (MODE.census) {
  mkdirSync(OUT, { recursive: true });
  const files = listSprites(SRC);
  const entries = [];
  for (const f of files) {
    const p = join(SRC, f);
    const img = decodePng(readFileSync(p), p);
    const eff = img.w === TILE && img.h === TILE ? Uint8Array.from(img.rgba) : areaDownsample(img, p);
    entries.push({
      name: f.replace(/\.png$/, ""),
      file: f,
      ...censusRgba(eff, TILE, TILE),
      ring: ringFlecks(eff, TILE, TILE),
    });
  }
  const flagged = entries.filter((e) => e.islandsLe2 > 0);
  const result = {
    script: "scripts/m11-fx-atlas-pixel-rebake.mjs",
    mode: "census",
    tag: TAG,
    at: new Date().toISOString(),
    src: SRC,
    constants: { tile: TILE, alphaCut: ALPHA_CUT, islandsConnectivity: 8, ringFromRadius: 0.62 },
    summary: {
      count: entries.length,
      maxIslands: Math.max(...entries.map((e) => e.islands)),
      maxIslandsLe2: Math.max(...entries.map((e) => e.islandsLe2)),
      spritesWithIslandsLe2: flagged.length,
      islandsLe2Total: entries.reduce((s, e) => s + e.islandsLe2, 0),
      maxRingClustersGt4: Math.max(...entries.map((e) => e.ring.clustersGt4)),
      maxMidToneShare: Math.max(...entries.map((e) => e.midToneShare)),
    },
    flagged: flagged.map((e) => ({ name: e.name, islands: e.islands, islandsLe2: e.islandsLe2, bbox: e.alphaBBox })),
    entries,
  };
  const edgeShot = arg("shot", null);
  if (edgeShot) {
    const probePath = resolve(String(arg("probe", "")));
    result.edge = edgeMetrics(resolve(String(edgeShot)), probePath, String(arg("id", "storm")));
  }
  writeFileSync(join(OUT, `fx-atlas-census-${TAG}.json`), JSON.stringify(result, null, 2));
  console.log(`census ${TAG}: ${entries.length} Sprites`);
  console.log(JSON.stringify(result.summary, null, 2));
  if (result.edge) console.log(JSON.stringify(result.edge, null, 2));
  console.log(`JSON: ${join(OUT, `fx-atlas-census-${TAG}.json`)}`);
}

/**
 * `--check` — Trockenlauf (Lane m11-fx-atlas-rebake-84-guard K2).
 * Derselbe Rechenweg wie `--bake` (decode → bakeRgba → measureRgba →
 * contractBreaches), aber OHNE jeden Schreibzugriff: kein mkdir, kein
 * writeFileSync, keine Ausgabe in OUT/DST. Beleg-JSON gibt der Aufrufer aus
 * stdout/stderr weiter (Log), damit der Arbeitsbaum sauber bleibt.
 */
if (MODE.check) {
  const files = listSprites(SRC);
  const expected = assertSnapshotMatchesRepo(files, EXPECT);
  const checks = [];
  const bad = [];
  for (const f of files) {
    const p = join(SRC, f);
    const buf = readFileSync(p);
    const img = decodePng(buf, p);
    const baked = bakeRgba(img, p);
    const m = measureRgba(baked.rgba, TILE, TILE);
    const rec = {
      file: f,
      bytesIn: buf.length,
      srcW: img.w,
      srcH: img.h,
      ...m,
      palette: baked.palette.length,
      islandsLe2After: baked.censusAfter.islandsLe2,
      post: { tinyIslands: tinyIslandStats(baked.rgba, TILE, TILE) },
    };
    const reasons = contractBreaches(rec);
    if (reasons.length) bad.push({ file: f, reasons });
    else checks.push(f);
  }
  const summary = {
    script: "scripts/m11-fx-atlas-pixel-rebake.mjs",
    mode: "check",
    at: new Date().toISOString(),
    src: SRC,
    expect: EXPECT,
    writes: 0,
    files: files.length,
    expected: expected.length,
    passed: checks.length,
    breaches: bad.length,
    bad,
  };
  console.log(JSON.stringify(summary, null, 2));
  console.log(`check (Trockenlauf, 0 Schreibzugriffe): ${files.length}/${expected.length} Dateien geprüft, ${bad.length} Verstoesse`);
  if (bad.length) process.exitCode = 1;
}

if (MODE.bake) {
  // Nicht in-place backen: SRC muss die 512er-Quelle sein, sonst entsteht ein
  // gemischter Ordner (Re-Bake ist nicht idempotent) und die Quelle ist weg.
  if (SRC === DST) throw new Error(`--bake braucht --src=<512er-Quelle> != --dst (${SRC})`);
  const files = listSprites(SRC);
  // Erwartung = Dateiliste von --expect (Default public/v2/fx), NICHT eine Zahl.
  assertSnapshotMatchesRepo(files, EXPECT);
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
    report.push({
      file: f,
      bytesIn: buf.length,
      bytesOut: png.length,
      palette: baked.palette,
      ...m,
      post: {
        despeckle: baked.speckle,
        storm: baked.storm ? { applied: baked.storm.applied, contour: baked.storm.contour, midRing: baked.storm.midRing } : null,
        toneSmooth: baked.toneSmooth,
        islandsBefore: baked.censusBefore.islands,
        islandsAfter: baked.censusAfter.islands,
        islandsLe2Before: baked.censusBefore.islandsLe2,
        islandsLe2After: baked.censusAfter.islandsLe2,
        tinyIslands: tinyIslandStats(baked.rgba, TILE, TILE),
        glintsKept: baked.speckle.glints,
        bboxDelta: {
          x: baked.censusAfter.alphaBBox.x - baked.censusBefore.alphaBBox.x,
          y: baked.censusAfter.alphaBBox.y - baked.censusBefore.alphaBBox.y,
          w: baked.censusAfter.alphaBBox.w - baked.censusBefore.alphaBBox.w,
          h: baked.censusAfter.alphaBBox.h - baked.censusBefore.alphaBBox.h,
        },
      },
      ring: ringFlecks(baked.rgba, TILE, TILE),
    });
  }
  const bad = report.filter((r) => contractBreaches(r).length > 0);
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
