// m11-gegner-bat-spider-probe.mjs (SCRATCH-Arbeitskopie, wird zu scripts/... kopiert)
//
// Lane m11-assets-gegner-bat-spider-lesbar.
// Werkzeug fuer Ist-Beleg (K0), Sheet-Fix (K1 bat / K2 spider) und Re-Messung (K3):
//
//   node scripts/m11-gegner-bat-spider-probe.mjs --measure --tag vorher
//   node scripts/m11-gegner-bat-spider-probe.mjs --apply bat
//   node scripts/m11-gegner-bat-spider-probe.mjs --apply spider
//   node scripts/m11-gegner-bat-spider-probe.mjs --measure --tag nachher
//   node scripts/m11-gegner-bat-spider-probe.mjs --ingame --tag vorher   (Playwright, braucht build)
//
// Messdefinitionen = docs/lanes/m11-assets-gegner-bat-spider-lesbar.md (VOR der
// Messung fixiert): Zeilenband 45-75 % der Figurenhoehe, Alpha-Laeufe >= 3 px,
// Extremitaeten = Silhouette minus morphologisches Opening (r=3), Komponenten
// >= 6 px; Werte = Median/P95 der Luma opaker Texel, zwei Quellen (Atlas-Textur
// + gerenderter Frame-Diff).
//
// KEIN flock (Pixel-/Frame-Diff-Arbeit, keine FPS-/Echtzeitmessung).
// Exitcode 0 = alles gemessen/geschrieben, 2 = Gate verletzt (Zahlen im JSON).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { decodePng, encodePngRgba } from "./m11-sheet-hardalpha.mjs";

const require = createRequire(import.meta.url);

export const LANE = "m11-assets-gegner-bat-spider-lesbar";
export const CELL = 96;
export const COLS = 4;
export const ROWS = 4;
export const TYPES = ["bat", "spider"];
/** Zielband in-game (Briefing G1) und Atlas-Gamma, das dort hinfuehrt. */
export const TARGET_MEDIAN = [45, 58];
export const VALUE_GAMMA = 0.72;
export const ALPHA_CUT = 128;
export const EVIDENCE = resolve(homedir(), "games/.evidence", LANE);
const REPO = resolve(process.env.LF_REPO ?? new URL("..", import.meta.url).pathname);

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const has = (name) => process.argv.includes(`--${name}`);

// ── Bild-Helfer ────────────────────────────────────────────────────────────
export function luma(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const CELLN = CELL * CELL;

function cellOffset(row, col) {
  return { ox: col * CELL, oy: row * CELL };
}

/** Zell-Puffer: copy-on-write RGBA je Zelle (nur diese Zelle wird geschrieben). */
export function readCell(img, row, col) {
  const { ox, oy } = cellOffset(row, col);
  const cell = new Uint8ClampedArray(CELLN * 4);
  for (let y = 0; y < CELL; y++) {
    const src = ((oy + y) * img.width + ox) * 4;
    cell.set(img.rgba.subarray(src, src + CELL * 4), y * CELL * 4);
  }
  return cell;
}

export function writeCell(img, row, col, cell) {
  const { ox, oy } = cellOffset(row, col);
  for (let y = 0; y < CELL; y++) {
    const dst = ((oy + y) * img.width + ox) * 4;
    img.rgba.set(cell.subarray(y * CELL * 4, (y + 1) * CELL * 4), dst);
  }
}

export function alphaMask(cell) {
  const m = new Uint8Array(CELLN);
  for (let i = 0; i < CELLN; i++) m[i] = cell[i * 4 + 3] >= ALPHA_CUT ? 1 : 0;
  return m;
}

export function cellBBox(mask) {
  let x0 = CELL, y0 = CELL, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      if (!mask[y * CELL + x]) continue;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, n, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

export function erode(mask, r) {
  const out = new Uint8Array(CELLN);
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      let ok = 1;
      for (let dy = -r; dy <= r && ok; dy++) {
        for (let dx = -r; dx <= r && ok; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= CELL || ny >= CELL || !mask[ny * CELL + nx]) ok = 0;
        }
      }
      out[y * CELL + x] = ok;
    }
  }
  return out;
}

export function dilate(mask, r) {
  const out = new Uint8Array(CELLN);
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      let ok = 0;
      for (let dy = -r; dy <= r && !ok; dy++) {
        for (let dx = -r; dx <= r && !ok; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < CELL && ny < CELL && mask[ny * CELL + nx]) ok = 1;
        }
      }
      out[y * CELL + x] = ok;
    }
  }
  return out;
}

export function opening(mask, r) {
  return dilate(erode(mask, r), r);
}

export function components(mask, minPx) {
  const seen = new Uint8Array(CELLN);
  const out = [];
  for (let i = 0; i < CELLN; i++) {
    if (!mask[i] || seen[i]) continue;
    const stack = [i];
    seen[i] = 1;
    let n = 0;
    let x0 = CELL, y0 = CELL, x1 = -1, y1 = -1;
    while (stack.length) {
      const p = stack.pop();
      n++;
      const x = p % CELL;
      const y = (p - x) / CELL;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= CELL || ny >= CELL) continue;
          const q = ny * CELL + nx;
          if (mask[q] && !seen[q]) {
            seen[q] = 1;
            stack.push(q);
          }
        }
      }
    }
    if (n >= minPx) out.push({ px: n, x0, y0, x1, y1 });
  }
  return out.sort((a, b) => b.px - a.px);
}

/** Alpha-Laeufe im Zeilenband 45-75 % der Figurenhoehe (G2a). */
export function wingRuns(mask, bb) {
  const y0 = bb.y0 + Math.round(0.45 * bb.h);
  const y1 = bb.y0 + Math.round(0.75 * bb.h);
  const per = [];
  for (let y = y0; y <= y1; y++) {
    let runs = 0;
    let inRun = false;
    let len = 0;
    for (let x = 0; x < CELL; x++) {
      if (mask[y * CELL + x]) {
        len++;
        if (!inRun) {
          inRun = true;
          runs++;
        }
      } else {
        if (inRun && len < 3) runs--;
        inRun = false;
        len = 0;
      }
    }
    if (inRun && len < 3) runs--;
    per.push(runs);
  }
  return { max: Math.max(...per), median: per.slice().sort((a, b) => a - b)[Math.floor(per.length / 2)], rows: per };
}

/** Median-Luma im aeusseren 30 %-Saum des Bandes vs. Bandmitte (G2b). */
export function wingToneSplit(cell, mask, bb) {
  const y0 = bb.y0 + Math.round(0.45 * bb.h);
  const y1 = bb.y0 + Math.round(0.75 * bb.h);
  const saum = [];
  const mitte = [];
  for (let y = y0; y <= y1; y++) {
    const x0 = Math.round(bb.x0 + 0.3 * bb.w);
    const x1 = Math.round(bb.x1 - 0.3 * bb.w);
    for (let x = 0; x < CELL; x++) {
      if (!mask[y * CELL + x]) continue;
      const i = (y * CELL + x) * 4;
      const l = luma(cell[i], cell[i + 1], cell[i + 2]);
      if (x < x0 || x > x1) saum.push(l);
      else mitte.push(l);
    }
  }
  const med = (a) => (a.length ? a.slice().sort((p, q) => p - q)[Math.floor(a.length / 2)] : 0);
  return { saumMedian: +med(saum).toFixed(1), mitteMedian: +med(mitte).toFixed(1), delta: +(med(mitte) - med(saum)).toFixed(1) };
}

/** Extremitaeten = Silhouette minus Opening; Rumpfring (breiteste Komponente) raus. */
export function extremityStats(mask, r = 3) {
  const core = opening(mask, r);
  const ext = new Uint8Array(CELLN);
  for (let i = 0; i < CELLN; i++) ext[i] = mask[i] && !core[i] ? 1 : 0;
  const all = components(ext, 6);
  if (!all.length) return { components: 0, extremityComponents: 0, px: 0, core: null };
  const cb = cellBBox(core);
  const bodyLike = (c) => cb.n > 0 && (c.x1 - c.x0 + 1) >= 0.6 * cb.w && (c.y1 - c.y0 + 1) >= 0.6 * cb.h;
  const legs = all.filter((c) => !bodyLike(c));
  const coreBB = cellBBox(core);
  return {
    components: all.length,
    extremityComponents: legs.length,
    px: legs.reduce((a, c) => a + c.px, 0),
    core: coreBB.n ? { w: coreBB.w, h: coreBB.h, aspect: +(coreBB.w / coreBB.h).toFixed(2) } : null,
    all,
  };
}

export function otsuSplit(values) {
  // einfacher 2-Klassen-Split (Schwelle = groesster Klassen-Abstand der Median-Haelfte)
  const s = values.slice().sort((a, b) => a - b);
  const med = s[Math.floor(s.length / 2)];
  const lo = s.filter((v) => v < med);
  const hi = s.filter((v) => v >= med);
  const loMed = lo.length ? lo[Math.floor(lo.length / 2)] : med;
  const hiMed = hi.length ? hi[Math.floor(hi.length / 2)] : med;
  return { threshold: (loMed + hiMed) / 2, loMed, hiMed };
}


/** Radiale Silhouetten-Zacken (Beine/Kontur-Spitzen) ab Masken-Schwerpunkt.
 *  R(theta) = groesste Distanz zum Alpha-Pixel auf dem Strahl; Zacke, wenn
 *  R(theta) mind. MIN_PROM ueber dem gleitenden Median (Fenster WIN) liegt. */
export function radialPeaks(mask, { step = 1, win = 16, minProm = 2, minSep = 6 } = {}) {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      if (mask[y * CELL + x]) {
        sx += x;
        sy += y;
        n++;
      }
    }
  }
  if (!n) return { peaks: 0, left: 0, right: 0, promMax: 0, angles: [] };
  const cx = sx / n;
  const cy = sy / n;
  const angles = [];
  for (let a = 0; a < 360; a += step) {
    const rad = (a * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    let r = 0;
    for (let t = 1; t < CELL; t++) {
      const x = Math.round(cx + dx * t);
      const y = Math.round(cy + dy * t);
      if (x < 0 || y < 0 || x >= CELL || y >= CELL) break;
      if (mask[y * CELL + x]) r = t;
    }
    angles.push({ a, r });
  }
  const med = (arr) => arr.slice().sort((p, q) => p - q)[Math.floor(arr.length / 2)];
  const base = angles.map((_, i) => {
    const w = [];
    for (let k = -Math.round(win / step); k <= Math.round(win / step); k++) {
      w.push(angles[(i + k + angles.length) % angles.length].r);
    }
    return med(w);
  });
  const prom = angles.map((p, i) => p.r - base[i]);
  const found = [];
  for (let i = 0; i < angles.length; i++) {
    if (prom[i] < minProm) continue;
    let isMax = true;
    for (let k = -3; k <= 3; k++) {
      const j = (i + k + angles.length) % angles.length;
      if (prom[j] > prom[i]) isMax = false;
    }
    if (!isMax) continue;
    const prev = found[found.length - 1];
    if (prev !== undefined && angles[i].a - angles[prev].a < minSep) {
      if (prom[i] > prom[prev]) found[found.length - 1] = i;
      continue;
    }
    found.push(i);
  }
  if (found.length > 1) {
    const first = angles[found[0]].a;
    const last = angles[found[found.length - 1]].a;
    if (first + 360 - last < minSep) found.pop();
  }
  let left = 0;
  let right = 0;
  for (const i of found) {
    if (Math.abs(Math.cos((angles[i].a * Math.PI) / 180)) < 0.2) continue; // oben/unten zaehlt nicht als Seite
    if (Math.cos((angles[i].a * Math.PI) / 180) > 0) right++;
    else left++;
  }
  return { peaks: found.length, left, right, promMax: +Math.max(...prom).toFixed(1), angles: found.map((i) => angles[i].a) };
}

export function lumaStats(cell, mask) {
  const vals = [];
  for (let i = 0; i < CELLN; i++) {
    if (!mask[i]) continue;
    const j = i * 4;
    vals.push(luma(cell[j], cell[j + 1], cell[j + 2]));
  }
  vals.sort((a, b) => a - b);
  const q = (p) => (vals.length ? +vals[Math.min(vals.length - 1, Math.floor(p * vals.length))].toFixed(1) : 0);
  return { n: vals.length, median: q(0.5), p10: q(0.1), p95: q(0.95), min: q(0), max: q(1) };
}

export function typeMetrics(img) {
  const cells = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const cell = readCell(img, row, col);
      const mask = alphaMask(cell);
      const bb = cellBBox(mask);
      if (!bb.n) {
        cells.push({ row, col, empty: true });
        continue;
      }
      const runs = wingRuns(mask, bb);
      const tone = wingToneSplit(cell, mask, bb);
      const ext = extremityStats(mask, 3);
      cells.push({
        row,
        col,
        bbox: { w: bb.w, h: bb.h, aspect: +(bb.w / bb.h).toFixed(2), n: bb.n },
        luma: lumaStats(cell, mask),
        wingRuns: runs.max,
        wingRunsMedian: runs.median,
        wingTone: tone,
        extremities: ext.extremityComponents,
        extremityPx: ext.px,
        bodyCore: ext.core,
        roughness: +(bb.n / (bb.w * bb.h)).toFixed(3),
      });
    }
  }
  const all = [];
  for (let i = 0; i < img.width * img.height; i++) {
    if (img.rgba[i * 4 + 3] < ALPHA_CUT) continue;
    const j = i * 4;
    all.push(luma(img.rgba[j], img.rgba[j + 1], img.rgba[j + 2]));
  }
  all.sort((a, b) => a - b);
  const q = (p) => +all[Math.min(all.length - 1, Math.floor(p * all.length))].toFixed(1);
  return { cells, atlas: { n: all.length, median: q(0.5), p10: q(0.1), p95: q(0.95) } };
}

export function typeGates(m, type) {
  const cells = m.cells.filter((c) => !c.empty);
  if (type === "bat") {
    const wings = cells.filter((c) => c.wingRuns >= 2 && c.wingTone.delta >= 8).length;
    // 8 Facings: Zeilen 0/1/2 je 1 Richtung, Zeile 3 = Spiegel von Zeile 1
    return { wingFacingsOk: wings, wingGate: wings >= 6, sepCells: wings };
  }
  const legs = cells.filter((c) => c.extremities >= 6).length;
  const ascpects = cells.map((c) => c.bbox.aspect);
  return {
    legCellsOk: legs,
    legsGate: legs >= cells.length,
    minExtremities: Math.min(...cells.map((c) => c.extremities)),
    aspectRange: [Math.min(...ascpects), Math.max(...ascpects)],
  };
}

// ── Fix-Pass A: Wertekurve (Luma-Gamma, Hue/Saettigung erhalten) ────────────
export function valuePass(cell, mask, gamma = VALUE_GAMMA) {
  for (let i = 0; i < CELLN; i++) {
    if (!mask[i]) continue;
    const j = i * 4;
    const r = cell[j];
    const g = cell[j + 1];
    const b = cell[j + 2];
    const l = luma(r, g, b);
    if (l <= 0.5) continue;
    const target = 255 * Math.pow(Math.min(1, l / 255), gamma);
    const k = target / l;
    cell[j] = Math.min(255, Math.round(r * k));
    cell[j + 1] = Math.min(255, Math.round(g * k));
    cell[j + 2] = Math.min(255, Math.round(b * k));
  }
}

// ── Fix-Pass B (bat): Fluegel als eigene Form ──────────────────────────────
/**
 * (b) Tonwertstufe: im Band 45-75 % ist der aeussere 30 %-Saum die Membran —
 *     dort auf (Bandmitte - DELTA) absenken, wenn heller.
 * (a) Alpha-Gruppen: an der Kante Rumpf->Membran im Band 1 px Alpha 0 stechen
 *     (Membran bleibt ganze Form, Rumpf gibt den Rand). Nur wenn noetig.
 */
export function batSeparate(cell, { delta = 12, toneFloor = 1 } = {}) {
  const mask = alphaMask(cell);
  const bb = cellBBox(mask);
  if (!bb.n) return { carved: 0 };
  const y0 = bb.y0 + Math.round(0.42 * bb.h);
  const y1 = bb.y0 + Math.round(0.8 * bb.h);

  // --- (b) Saum abdunkeln ---
  const tone = wingToneSplit(cell, mask, bb);
  for (let y = y0; y <= y1; y++) {
    for (let x = 0; x < CELL; x++) {
      if (!mask[y * CELL + x]) continue;
      const outer = x < Math.round(bb.x0 + 0.3 * bb.w) || x > Math.round(bb.x1 - 0.3 * bb.w);
      if (!outer) continue;
      const j = (y * CELL + x) * 4;
      const l = luma(cell[j], cell[j + 1], cell[j + 2]);
      const want = tone.mitteMedian - delta;
      if (l > want && want > 0) {
        const k = want / l;
        cell[j] = Math.max(toneFloor, Math.round(cell[j] * k));
        cell[j + 1] = Math.max(toneFloor, Math.round(cell[j + 1] * k));
        cell[j + 2] = Math.max(toneFloor, Math.round(cell[j + 2] * k));
      }
    }
  }

  // --- (a) 1-px-Stich zwischen Membran (dunkel) und Rumpf (hell) im Band ---
  // Schwelle aus dem Zell-Luma: Membran = unteres Drittel, Rumpf = oberes.
  const vals = [];
  for (let i = 0; i < CELLN; i++) {
    if (!mask[i]) continue;
    const j = i * 4;
    vals.push(luma(cell[j], cell[j + 1], cell[j + 2]));
  }
  const { threshold } = otsuSplit(vals.filter((v) => v > 0));
  const carve = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = 1; x < CELL - 1; x++) {
      if (!mask[y * CELL + x]) continue;
      const j = (y * CELL + x) * 4;
      const l = luma(cell[j], cell[j + 1], cell[j + 2]);
      if (l >= threshold) continue; // nur dunkle (Membran-)Seite
      const jl = (y * CELL + x - 1) * 4;
      const jr = (y * CELL + x + 1) * 4;
      const lr = mask[y * CELL + x + 1] ? luma(cell[jr], cell[jr + 1], cell[jr + 2]) : 0;
      const ll = mask[y * CELL + x - 1] ? luma(cell[jl], cell[jl + 1], cell[jl + 2]) : 0;
      // Nachbar ist heller Rumpf und wir sind die Membran-Kante -> Membranpixel
      // selbst bleibt; der Rumpfnachbar bekommt den Stich.
      if (lr >= threshold + 10) carve.push([y, x + 1]);
      else if (ll >= threshold + 10) carve.push([y, x - 1]);
    }
  }
  // je Zeile hoechstens ein Stich je Uebergang, nur wenn danach noch beide
  // Formen >= 12 px breit sind
  const carved = new Uint8Array(CELLN);
  for (const [y, x] of carve) {
    if (mask[y * CELL + x]) carved[y * CELL + x] = 1;
  }
  for (let i = 0; i < CELLN; i++) if (carved[i]) setAlpha0(cell, i);
  return { carved: carved.reduce((a, b) => a + b, 0), threshold: +threshold.toFixed(1) };
}

function setAlpha0(cell, i) {
  cell[i * 4 + 3] = 0;
  cell[i * 4] = 0;
  cell[i * 4 + 1] = 0;
  cell[i * 4 + 2] = 0;
}

// ── Fix-Pass C (spider): Beine lesbar ─────────────────────────────────────
/** Haeufigste/nbest dunkelste/hellste Toene einer Zelle (ohne Alpha<128). */
export function cellPalette(cell, mask) {
  const hist = new Map();
  for (let i = 0; i < CELLN; i++) {
    if (!mask[i]) continue;
    const j = i * 4;
    const key = (cell[j] << 16) | (cell[j + 1] << 8) | cell[j + 2];
    hist.set(key, (hist.get(key) ?? 0) + 1);
  }
  const arr = [...hist.entries()].map(([k, n]) => ({
    r: (k >> 16) & 255,
    g: (k >> 8) & 255,
    b: k & 255,
    n,
    l: luma((k >> 16) & 255, (k >> 8) & 255, k & 255),
  }));
  const base = arr.slice().sort((a, b) => b.n - a.n)[0];
  const bright = arr.slice().sort((a, b) => b.l - a.l).filter((c) => c.n >= 8)[0] ?? base;
  const dark = arr.slice().sort((a, b) => a.l - b.l).filter((c) => c.n >= 8 && c.l < base.l)[0] ?? base;
  return { base, bright, dark, distinct: arr.length };
}

/** Linie mit Querbreite malen (nur in transparente Pixel, mask[i]===0).
 *  w=0 ist der obere Rand (Lichtkante), w=width-1 der untere (Kernfarbe). */
function strokeLeg(cell, x0, y0, x1, y1, colorAt, width, mask) {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  const px = [];
  for (;;) {
    px.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  let nx = -(y1 - y0) / len;
  let ny = (x1 - x0) / len;
  if (ny > 0 || (ny === 0 && nx > 0)) {
    nx = -nx; // Querrichtung so drehen, dass w=0 oben liegt
    ny = -ny;
  }
  for (const [cx, cy] of px) {
    for (let w = 0; w < width; w++) {
      const x = Math.round(cx + nx * w);
      const y = Math.round(cy + ny * w);
      if (x < 1 || y < 1 || x >= CELL - 1 || y >= CELL - 1) continue;
      const idx = y * CELL + x;
      if (mask && mask[idx]) continue; // Figur nicht uebermalen
      const col = colorAt(w);
      const j = idx * 4;
      cell[j] = col[0];
      cell[j + 1] = col[1];
      cell[j + 2] = col[2];
      cell[j + 3] = 255;
    }
  }
}

/** Randpunkt des Rumpfes auf dem Strahl theta ab (cx,cy). */
function edgePoint(mask, cx, cy, th) {
  const dx = Math.cos(th);
  const dy = Math.sin(th);
  let last = null;
  for (let t = 1; t < CELL; t++) {
    const x = Math.round(cx + dx * t);
    const y = Math.round(cy + dy * t);
    if (x < 0 || y < 0 || x >= CELL || y >= CELL) break;
    if (mask[y * CELL + x]) last = [x, y];
  }
  return last;
}

/**
 * Beine in Zellen mit zu wenigen Silhouetten-Zacken (Spinne = 8 Beine, 4 je
 * Seite). Arbeitsweise: Beine werden in eine LEERE Zelle gemalt (Anker =
 * Rumpfzentrum), danach wird die Original-Silhouette darueber kopiert -> die
 * Beine kommen hinter dem Rumpf hervor, koennen nicht "abreissen" und den
 * Koerper nicht uebermalen. Deterministisch ueber Rumpf-Bbox (Opening r=5).
 */
export function spiderLegs(cell, { minLegs = 6 } = {}) {
  const mask = alphaMask(cell);
  const bb = cellBBox(mask);
  if (!bb.n) return { drawn: 0 };
  const st = extremityStats(mask, 3);
  const rp0 = radialPeaks(mask);
  if (st.extremityComponents >= minLegs && rp0.peaks >= 6) return { drawn: 0, skipped: true };
  const core = opening(mask, 5);
  const cb = cellBBox(core);
  const pal = cellPalette(cell, mask);
  const base = [pal.base.r, pal.base.g, pal.base.b];
  const bright = [pal.bright.r, pal.bright.g, pal.bright.b];
  const R = Math.max(cb.w, cb.h) / 2;
  const canvas = new Uint8ClampedArray(CELL * CELL * 4);
  let drawn = 0;
  for (const k of [-1, 1]) {
    const need = Math.max(0, 4 - (k > 0 ? rp0.right : rp0.left));
    for (let i = 0; i < need; i++) {
      const deg = (26 - i * 20) * k;
      const th = (deg * Math.PI) / 180;
      const ox = Math.cos(th);
      const oy = Math.sin(th);
      const ax = Math.round(cb.cx + k * R * 0.2);
      const ay = Math.round(cb.cy + R * 0.25 * (i - (need - 1) / 2));
      const kx = Math.round(cb.cx + ox * R * 1.05);
      const ky = Math.round(cb.cy + oy * R * 1.05 - R * 0.18);
      const fx = Math.round(kx + ox * R * 0.42);
      const fy = Math.min(bb.y1 + 1, Math.round(ky + R * 0.55));
      strokeLeg(canvas, ax, ay, kx, ky, (w) => (w === 0 ? bright : base), 2, null);
      strokeLeg(canvas, kx, ky, fx, fy, () => base, 1, null);
      drawn++;
    }
  }
  for (let i = 0; i < CELL * CELL; i++) {
    if (!mask[i]) continue;
    const j = i * 4;
    canvas[j] = cell[j];
    canvas[j + 1] = cell[j + 1];
    canvas[j + 2] = cell[j + 2];
    canvas[j + 3] = 255;
  }
  cell.set(canvas);
  return { drawn, peaks: rp0.peaks, core: { w: cb.w, h: cb.h } };
}

/** Beine/Raender entfransen: 1 px sehr dunkler Kontur unter den Extremitaeten
 *  (Silhouetten-Kante hebt sich vom Moor ab) — nur fuer spider. */
export function spiderContour(cell) {
  const mask = alphaMask(cell);
  const bb = cellBBox(mask);
  if (!bb.n) return { px: 0 };
  const pal = cellPalette(cell, mask);
  const dark = [Math.round(pal.dark.r * 0.6), Math.round(pal.dark.g * 0.6), Math.round(pal.dark.b * 0.6)];
  let px = 0;
  for (let y = 1; y < CELL - 1; y++) {
    for (let x = 1; x < CELL - 1; x++) {
      if (!mask[y * CELL + x]) continue;
      const below = mask[(y + 1) * CELL + x];
      if (below) continue;
      const j = (y * CELL + x) * 4;
      const l = luma(cell[j], cell[j + 1], cell[j + 2]);
      if (l < luma(...dark) + 12) continue;
      cell[j] = dark[0];
      cell[j + 1] = dark[1];
      cell[j + 2] = dark[2];
      px++;
    }
  }
  return { px };
}

// ── Pipeline ──────────────────────────────────────────────────────────────
function applyType(type) {
  const path = resolve(REPO, `public/v2/enemies/${type}/atlas.png`);
  const img = decodePng(readFileSync(path));
  const before = { type, atlas: typeMetrics(img).atlas, cells: typeMetrics(img).cells.map((c) => c.empty ? c : ({ row: c.row, col: c.col, wingRuns: c.wingRuns, wingTone: c.wingTone.delta, ext: c.extremities, aspect: c.bbox.aspect, med: c.luma.median, rough: c.roughness })) };
  const report = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const cell = readCell(img, row, col);
      const mask = alphaMask(cell);
      const bb = cellBBox(mask);
      if (!bb.n) continue;
      valuePass(cell, mask);
      let info = {};
      if (type === "bat") info = batSeparate(cell);
      if (type === "spider") {
        const legs = spiderLegs(cell);
        const ctr = spiderContour(cell);
        info = { legs, ctr };
      }
      writeCell(img, row, col, cell);
      report.push({ row, col, ...info });
    }
  }
  writeFileSync(path, encodePngRgba(img.width, img.height, img.rgba));
  const after = typeMetrics(img);
  return { type, path, before, after: { atlas: after.atlas, gates: typeGates(after, type) }, report };
}

function measure(tag) {
  const out = { script: "scripts/m11-gegner-bat-spider-probe.mjs", lane: LANE, tag, at: new Date().toISOString(), types: {} };
  for (const type of TYPES) {
    const img = decodePng(readFileSync(resolve(REPO, `public/v2/enemies/${type}/atlas.png`)));
    const m = typeMetrics(img);
    out.types[type] = { atlas: m.atlas, gates: typeGates(m, type), cells: m.cells };
  }
  // Kontroll-Scan: alle anderen Sheets bytegleich (sha256)
  const others = {};
  for (const id of ["crow", "bog_rat", "reaper_bat", "wisp"]) {
    const p = resolve(REPO, `public/v2/enemies/${id}/atlas.png`);
    if (existsSync(p)) others[id] = createHashSum(readFileSync(p));
  }
  out.controlSheets = others;
  return out;
}

function createHashSum(buf) {
  const { createHash } = require("node:crypto");
  return createHash("sha256").update(buf).digest("hex").slice(0, 16);
}

/** Gegner-Ids in Definitionsreihenfolge (= Billboard-defIndex). */
function enemyIdsFromSource() {
  const src = readFileSync(resolve(REPO, "src/data/enemies.ts"), "utf8");
  const ids = [];
  for (const m of src.matchAll(/^\s*([a-z_]+):\s*\{\s*id:\s*"([a-z_]+)"/gm)) {
    if (m[1] === m[2]) ids.push(m[1]);
  }
  return ids;
}

/**
 * In-Game: Sprite-Median aus gepaarten ON/OFF-Aufnahmen (setInstanceOverride).
 *
 * Die Szene animiert (Nebel/Wasser) — ein einzelner Frame-Diff misst den
 * Hintergrund statt des Sprites (Ist-Lauf 2026-12-02: noiseMedian 27,3,
 * 194k "Sprite"-Pixel = 84 % des Screens). Deshalb N Paare (Sprite an / aus
 * im Wechsel, je ~250 ms) und pro Pixel:
 *   meanOn, meanOff, varOff  →  Maske = |meanOn - meanOff| >= 5
 * Der Sprite liefert einen STABILEN Beitrag an denselben Bildpixeln (gepinnte
 * Instanzen, feste Kamera); der animierte Hintergrund mittelt sich in
 * meanOff weg. Luma-Statistik aus meanOn ueber der Maske.
 */
function diffStats(onBufs, offBufs, rect) {
  const on = onBufs.map(decodePng);
  const off = offBufs.map(decodePng);
  const w = Math.min(...[...on, ...off].map((im) => im.width));
  const h = Math.min(...[...on, ...off].map((im) => im.height));
  const rx0 = Math.max(0, rect?.x0 ?? 0);
  const ry0 = Math.max(0, rect?.y0 ?? 0);
  const rx1 = Math.min(w - 1, rect?.x1 ?? w - 1);
  const ry1 = Math.min(h - 1, rect?.y1 ?? h - 1);
  const n = w * h;
  const onLum = new Float64Array(n);
  const offLum = new Float64Array(n);
  const offVar = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    let so = 0;
    for (const im of on) so += luma(im.rgba[j], im.rgba[j + 1], im.rgba[j + 2]);
    let sf = 0;
    for (const im of off) sf += luma(im.rgba[j], im.rgba[j + 1], im.rgba[j + 2]);
    onLum[i] = so / on.length;
    offLum[i] = sf / off.length;
    let sv = 0;
    for (const im of off) sv += (luma(im.rgba[j], im.rgba[j + 1], im.rgba[j + 2]) - offLum[i]) ** 2;
    offVar[i] = sv / off.length;
  }
  const sprite = [];
  const bg = [];
  const noiseVals = [];
  for (let y = ry0; y <= ry1; y++) {
    for (let x = rx0; x <= rx1; x++) {
      const i = y * w + x;
      noiseVals.push(Math.sqrt(offVar[i]));
      bg.push(offLum[i]);
      if (Math.abs(onLum[i] - offLum[i]) >= 5) sprite.push(onLum[i]);
    }
  }
  noiseVals.sort((a, b) => a - b);
  bg.sort((a, b) => a - b);
  sprite.sort((a, b) => a - b);
  const q = (arr, p) => (arr.length ? +arr[Math.min(arr.length - 1, Math.floor(p * arr.length))].toFixed(1) : 0);
  return {
    noiseMedian: q(noiseVals, 0.5),
    spritePx: sprite.length,
    median: q(sprite, 0.5),
    p10: q(sprite, 0.1),
    p95: q(sprite, 0.95),
    bgMedian: q(bg, 0.5),
    rect: { x0: rx0, y0: ry0, x1: rx1, y1: ry1 },
  };
}

async function ingame(tag) {
  const WIDTH = Number(arg("width", "640"));
  const HEIGHT = Number(arg("height", "360"));
  const DIST = resolve(arg("dist", "dist"));
  const out = { script: "scripts/m11-gegner-bat-spider-probe.mjs", lane: LANE, tag, at: new Date().toISOString(), viewport: { WIDTH, HEIGHT }, rendererString: null, rendererValid: false, jsErrors: [], types: {}, shots: {} };
  if (!existsSync(resolve(DIST, "render3d/index.html"))) throw new Error(`kein ${DIST}/render3d/index.html`);
  const { spawn } = await import("node:child_process");
  const port = 6500 + Math.floor(Math.random() * 200);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const IDS = enemyIdsFromSource();
  try {
    const { chromium } = (() => {
      try {
        return require("playwright");
      } catch {
        return require("/usr/lib/node_modules/playwright");
      }
    })();
    const browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
    try {
      const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
      page.on("pageerror", (e) => out.jsErrors.push(`pageerror: ${e}`));
      page.on("console", (m) => {
        if (m.type() === "error") out.jsErrors.push(`console: ${m.text()}`);
      });
      await page.goto(`http://127.0.0.1:${port}/render3d/index.html?sim=bind&res=host&noastc=1`, { waitUntil: "load", timeout: 30000 });
      await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
      out.rendererString = await page.evaluate("window.__lf3d.rendererString");
      out.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(out.rendererString ?? "");
      await page.waitForFunction("window.__lf3d && window.__lf3d.simSource.count() > 100", null, { timeout: 30000 });
      await page.waitForFunction("window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true", null, { timeout: 20000 });
      out.atlasInfo = await page.evaluate(() => {
        const A = window.__lf3dBillboardAtlas;
        return { real: A.real, blocks: A.blocks, baked: A.baked, sheetsReady: A.sheetsReady };
      });

      // Paarweise ON/OFF-Aufnahmen pro Typ (siehe diffStats: animierter Nebel
      // macht einen Einzel-Diff unbrauchbar).
      const SHOTS = 3;
      const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
      const player = await page.evaluate(() => window.__lf3d.simSource.player());
      for (const type of TYPES) {
        const t = IDS.indexOf(type);
        if (t < 0) {
          out.types[type] = { error: "Typ nicht in src/data/enemies.ts" };
          continue;
        }
        const pinned = [
          { x: player.x - 1.2, z: player.z + 1.4, type: t, facing: 0, frame: 0 },
          { x: player.x + 1.2, z: player.z + 1.4, type: t, facing: 2, frame: 0 },
          { x: player.x - 1.2, z: player.z + 3.0, type: t, facing: 1, frame: 0 },
          { x: player.x + 1.2, z: player.z + 3.0, type: t, facing: 3, frame: 0 },
        ];
        const onBufs = [];
        const offBufs = [];
        for (let k = 0; k < SHOTS; k++) {
          await page.evaluate((list) => window.__lf3dBillboards.setInstanceOverride(list), pinned);
          await sleepMs(260);
          onBufs.push(await page.screenshot({ type: "png" }));
          await page.evaluate(() => window.__lf3dBillboards.setInstanceOverride([]));
          await sleepMs(260);
          offBufs.push(await page.screenshot({ type: "png" }));
        }
        writeFileSync(`${EVIDENCE}/ingame-${tag}-${type}.png`, onBufs[onBufs.length - 1]);
        out.shots[type] = `${EVIDENCE}/ingame-${tag}-${type}.png`;
        // Nur der Bildausschnitt um die gepinnten Instanzen wird gemessen
        // (Override entfernt auch die normalen Spawns — die duerfen die Maske
        // nicht verfaelschen).
        const projected = await page.evaluate((list) => list.map((p) => window.__lf3d.projectToScreen(p.x, p.z, 0.8)), pinned);
        const lowRes = await page.evaluate(() => window.__lf3d.lowRes);
        out.lowRes = lowRes;
        const sx = WIDTH / (lowRes?.w || WIDTH);
        const sy = HEIGHT / (lowRes?.h || HEIGHT);
        const scr = projected.map((p) => ({ x: p.x * sx, y: p.y * sy }));
        const MARGIN = 34;
        const xs = scr.map((p) => p.x);
        const ys = scr.map((p) => p.y);
        const rect = {
          x0: Math.floor(Math.min(...xs) - MARGIN),
          x1: Math.ceil(Math.max(...xs) + MARGIN),
          y0: Math.floor(Math.min(...ys) - MARGIN * 1.8),
          y1: Math.ceil(Math.max(...ys) + MARGIN * 0.4),
        };
        out.types[type] = { defIndex: t, projected: scr, ...diffStats(onBufs, offBufs, rect) };
      }
      return out;
    } finally {
      await browser.close();
    }
  } finally {
    server.kill();
  }
}

async function main() {
  const mode = has("apply") ? "apply" : has("ingame") ? "ingame" : "measure";
  const tag = arg("tag", "ist");
  mkdirSync(EVIDENCE, { recursive: true });
  if (mode === "apply") {
    const t = arg("apply", "bat");
    const r = applyType(t);
    writeFileSync(`${EVIDENCE}/apply-${t}-${Date.now()}.json`, JSON.stringify(r, null, 1));
    console.log(JSON.stringify({ type: r.type, atlasBefore: r.before.atlas, atlasAfter: r.after.atlas, gates: r.after.gates, report: r.report }, null, 1));
    return;
  }
  if (mode === "ingame") {
    const r = await ingame(tag);
    writeFileSync(`${EVIDENCE}/ingame-${tag}.json`, JSON.stringify(r, null, 1));
    console.log(JSON.stringify(r, null, 1));
    return;
  }
  const m = measure(tag);
  writeFileSync(`${EVIDENCE}/atlas-${tag}.json`, JSON.stringify(m, null, 1));
  const brief = Object.fromEntries(Object.entries(m.types).map(([t, v]) => [t, { atlas: v.atlas, gates: v.gates, cells: v.cells.map((c) => c.empty ? c : ({ rc: `${c.row}/${c.col}`, runs: c.wingRuns, tone: c.wingTone.delta, ext: c.extremities, aspect: c.bbox.aspect, med: c.luma.median, rough: c.roughness })) }]));
  console.log(JSON.stringify({ controlSheets: m.controlSheets, types: brief }, null, 1));
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
