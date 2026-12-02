#!/usr/bin/env node
/**
 * m11-boss-gesichter-bake.mjs — Lane m11-assets-boss-gesichter (K1/K2/K3).
 *
 *   node scripts/m11-boss-gesichter-bake.mjs anchors                 # Zonen + anchors.json
 *   node scripts/m11-boss-gesichter-bake.mjs measure --tag vorher    # Ist-Kennzahlen (kein Schreiben)
 *   node scripts/m11-boss-gesichter-bake.mjs paint [--write]         # Gesicht + Augen backen
 *
 * Was gebacken wird (nur die zwei Boss-Atlanten aus dem Claim, Zelle 128):
 * - GESICHT: die vorhandene Gesichtsflaeche wird in DREI Paletten-Wertstufen
 *   quantisiert (Luma-Baender, damit die Lichtrichtung des Renders bleibt) —
 *   "Gesicht als eigene Flaeche mit 3 Wertstufen". Die Flaeche ist als
 *   Ellipse in der Gesichtsbox eingeschrieben, Mund/Nase (Luma < 110) und
 *   alles ausserhalb bleiben unberuehrt.
 * - AUGEN: 3-4 px breit in Glutfarbe — 1-px dunkle Fassung (emberShadow),
 *   Iris lantern/amber, 1-px Glutkern lanternWhite (Palette 13, Luma 248).
 *   Lage aus den vorhandenen dunklen Augenflecken des Renders innerhalb der
 *   Gesichtsbox (Fallback: 0,3/0,7 der Breite, 0,4 der Hoehe).
 * - Silhouette bleibt UNBERUEHRT (gemalt wird nur auf bereits opaken Pixeln)
 *   — Identitaets-Tor Silhouette +/-2 %.
 * Kein main.ts-/bosses.ts-Edit, keine FPS-Messung -> kein flock.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { crc32, deflateSync, inflateSync } from "node:zlib";

const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = join(homedir(), "games/.evidence/m11-assets-boss-gesichter");
const MODE = process.argv[2] ?? "measure";
const WRITE = process.argv.includes("--write");
const TAG = (() => {
  const i = process.argv.indexOf("--tag");
  return i >= 0 ? process.argv[i + 1] : MODE === "measure" ? "vorher" : "nachher";
})();
const log = (m) => console.log(`[m11-boss-gesichter-bake:${MODE}] ${m}`);

// Palette (src/palette.ts) ---------------------------------------------------
const PAL = [
  0x06070c, 0x0a0e16, 0x101724, 0x17202e, 0x1e2a3a, 0x2a3547, 0x3a4a5c, 0x4e5f6e,
  0x6b7c86, 0x8fa0a6, 0xb8c4c2, 0xd9ddcd, 0xf2edd8, 0xfff8e6, 0x2b1410, 0x4d2214,
  0x7a331a, 0xa84a21, 0xcf6b26, 0xef9130, 0xffb84d, 0xffd77a, 0xffeeb0, 0x3d1220,
  0x7a1f2e, 0xb8303f, 0xe4574d, 0xff8a6b, 0x16261e, 0x22382a, 0x3d5a38, 0x6f9b58,
];
const C = {
  mist: 8, paleMist: 9, bone: 10, boneLight: 11, candleWhite: 12, lanternWhite: 13,
  emberShadow: 14, emberOrange: 17, flameBright: 19, amber: 20, lantern: 21,
};
const rgb = (i) => [(PAL[i] >> 16) & 255, (PAL[i] >> 8) & 255, PAL[i] & 255];
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const warm = (r, g, b) => r - b >= 18 && r >= g;

/**
 * Boss-Konfiguration: Gesichtsboxen je Richtung (aus dem Atlas geprueft:
 * Gesichtsflaeche des Forge-Renders), Blickrichtung, Farbrampe, Augenfarben.
 * "back" = Rueckenansicht ohne Gesicht (kein Malen).
 */
const BOSSES = [
  {
    id: "pale_shepherd",
    dir: "pale_shepherd",
    ramp: [C.boneLight, C.bone, C.paleMist], // hell / mittel / Schatten
    iris: [C.lantern, C.amber],
    core: C.lanternWhite,
    ring: C.emberShadow,
    skin: (r, g, b) => lum(r, g, b) >= 150, // blasse Wolle/Haut: hell halten, dunkle Zeichnung schonen
    zones: {
      0: { view: "front", face: [48, 33, 75, 53], eyes: [[52, 40], [68, 40]] },
      1: { view: "threequarter", face: [56, 32, 80, 50], eyes: [[60, 39], [67, 40]] },
      2: { view: "profile", face: [64, 30, 84, 50], eyes: [[73, 35]] },
      3: { view: "back", face: null },
      4: { view: "back", face: null },
      5: { view: "back", face: null },
      6: { view: "profile", face: [40, 28, 60, 48], eyes: [[48, 37]] },
      7: { view: "threequarter", face: [38, 32, 62, 52], eyes: [[48, 41], [57, 41]] },
    },
  },
  {
    id: "coven_priesterin",
    dir: "coven/coven_priesterin",
    ramp: [C.candleWhite, C.flameBright, C.emberOrange],
    iris: [C.lantern, C.amber],
    core: C.lanternWhite,
    ring: C.emberShadow,
    skin: (r, g, b) => r - b >= 20 && lum(r, g, b) >= 110, // warme Haut; Karmesin (r-b klein, dunkel) faellt raus
    zones: {
      0: { view: "front", face: [46, 25, 82, 49], eyes: [[57, 38], [73, 38]] },
      1: { view: "threequarter", face: [42, 26, 74, 50], eyes: [[50, 40], [65, 39]] },
      2: { view: "profile", face: [60, 28, 84, 48], eyes: [[72, 38]] },
      3: { view: "back", face: null },
      4: { view: "back", face: null },
      5: { view: "back", face: null },
      6: { view: "profile", face: [44, 30, 68, 50], eyes: [[52, 40]] },
      7: { view: "threequarter", face: [44, 28, 72, 50], eyes: [[52, 37], [64, 40]] },
    },
  },
];
const DIRS = [0, 1, 2, 3, 4, 5, 6, 7];

// PNG-Codec -----------------------------------------------------------------
function chunks(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}
function encodePNG(img) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.w, 0);
  ihdr.writeUInt32BE(img.h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((img.w * 4 + 1) * img.h);
  for (let y = 0; y < img.h; y++) img.data.copy(raw, y * (img.w * 4 + 1) + 1, y * img.w * 4, (y + 1) * img.w * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunks("IHDR", ihdr),
    chunks("IDAT", deflateSync(raw, { level: 9 })),
    chunks("IEND", Buffer.alloc(0)),
  ]);
}
function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("kein PNG");
  let off = 8;
  let w = 0;
  let h = 0;
  let colorType = 6;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      if (data[8] !== 8) throw new Error("bitdepth != 8");
      colorType = data[9];
      if (colorType !== 6 && colorType !== 2) throw new Error(`colortype ${colorType}`);
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    off += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const img = { w, h, data: Buffer.alloc(w * h * 4) };
  const stride = w * bpp;
  let prev = Buffer.alloc(stride);
  let cur = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    raw.copy(cur, 0, y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      if (f === 1) cur[x] = (cur[x] + a) & 255;
      else if (f === 2) cur[x] = (cur[x] + b) & 255;
      else if (f === 3) cur[x] = (cur[x] + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        cur[x] = (cur[x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    }
    for (let x = 0; x < w; x++) {
      const di = (y * w + x) * 4;
      if (colorType === 6) for (let k = 0; k < 4; k++) img.data[di + k] = cur[x * 4 + k];
      else {
        img.data[di] = cur[x * 3];
        img.data[di + 1] = cur[x * 3 + 1];
        img.data[di + 2] = cur[x * 3 + 2];
        img.data[di + 3] = 255;
      }
    }
    const t = prev;
    prev = cur;
    cur = t;
  }
  return img;
}
function cellOf(img, x0, y0, cell) {
  const out = { w: cell, h: cell, data: Buffer.alloc(cell * cell * 4) };
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      const si = ((y0 + y) * img.w + x0 + x) * 4;
      const di = (y * cell + x) * 4;
      for (let k = 0; k < 4; k++) out.data[di + k] = img.data[si + k];
    }
  }
  return out;
}
function scaleN(img, f) {
  const out = { w: img.w * f, h: img.h * f, data: Buffer.alloc(img.w * img.h * f * f * 4) };
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) {
      const si = (Math.floor(y / f) * img.w + Math.floor(x / f)) * 4;
      const di = (y * out.w + x) * 4;
      for (let k = 0; k < 4; k++) out.data[di + k] = img.data[si + k];
      if (out.data[di + 3] < 128) {
        out.data[di] = 0x17;
        out.data[di + 1] = 0x20;
        out.data[di + 2] = 0x2e;
        out.data[di + 3] = 255;
      }
    }
  }
  return out;
}

// Helfer --------------------------------------------------------------------
const opOf = (cell) => (x, y) =>
  x >= 0 && y >= 0 && x < cell.w && y < cell.h && cell.data[(y * cell.w + x) * 4 + 3] > 127;
const pxOf = (cell) => (x, y) => {
  const i = (y * cell.w + x) * 4;
  return [cell.data[i], cell.data[i + 1], cell.data[i + 2]];
};

function silhouette(cell) {
  const op = opOf(cell);
  let bx0 = 1e9;
  let bx1 = -1;
  let by0 = 1e9;
  let by1 = -1;
  let px = 0;
  for (let y = 0; y < cell.h; y++) {
    for (let x = 0; x < cell.w; x++) {
      if (!op(x, y)) continue;
      px++;
      bx0 = Math.min(bx0, x);
      bx1 = Math.max(bx1, x);
      by0 = Math.min(by0, y);
      by1 = Math.max(by1, y);
    }
  }
  return { bbox: [bx0, by0, bx1, by1], px };
}

function components(cell, pred, box) {
  const [x0, y0, x1, y1] = box;
  const W = x1 - x0 + 1;
  const H = y1 - y0 + 1;
  const seen = new Uint8Array(W * H);
  const out = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!pred(x, y) || seen[(y - y0) * W + (x - x0)]) continue;
      const st = [[x, y]];
      seen[(y - y0) * W + (x - x0)] = 1;
      const px = [];
      while (st.length) {
        const [ax, ay] = st.pop();
        px.push([ax, ay]);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = ax + dx;
          const ny = ay + dy;
          if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;
          const k = (ny - y0) * W + (nx - x0);
          if (seen[k] || !pred(nx, ny)) continue;
          seen[k] = 1;
          st.push([nx, ny]);
        }
      }
      let bx0 = 1e9;
      let bx1 = -1;
      let by0 = 1e9;
      let by1 = -1;
      let cx = 0;
      let cy = 0;
      for (const [ax, ay] of px) {
        bx0 = Math.min(bx0, ax);
        bx1 = Math.max(bx1, ax);
        by0 = Math.min(by0, ay);
        by1 = Math.max(by1, ay);
        cx += ax;
        cy += ay;
      }
      out.push({ px, n: px.length, bb: [bx0, by0, bx1, by1], c: [cx / px.length, cy / px.length] });
    }
  }
  return out.sort((a, b) => b.n - a.n);
}

/**
 * Augenlage aus den vorhandenen Augenflecken (dunkle Stellen der Gesichtsbox,
 * oberhalb des Mundes). Fallback: 0,3/0,7 der Breite auf 0,42 der Hoehe.
 */
function eyeAnchors(cell, zone) {
  const [x0, y0, x1, y1] = zone.face;
  const op = opOf(cell);
  const px = pxOf(cell);
  const lums = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (op(x, y)) lums.push(lum(...px(x, y)));
  lums.sort((a, b) => a - b);
  const med = lums[Math.floor(lums.length / 2)] ?? 180;
  const thr = Math.min(med - 35, 150);
  const mouthY = y0 + Math.round((y1 - y0 + 1) * 0.72);
  const spots = components(cell, (x, y) => op(x, y) && lum(...px(x, y)) <= thr, zone.face)
    .filter((c) => c.n >= 3 && c.n <= 120)
    .filter((c) => c.c[1] < mouthY)
    .filter((c) => c.bb[0] > x0 && c.bb[2] < x1)
    .sort((a, b) => b.n - a.n);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const geomY = Math.round(y0 + h * 0.42);
  if (zone.view === "profile") {
    if (spots.length) {
      const s = spots[0];
      return { eyes: [[Math.round(s.c[0]), Math.round(s.c[1])]], source: "spot" };
    }
    const ex = zone.noseSide ?? 1;
    return { eyes: [[Math.round(x0 + w * (ex > 0 ? 0.62 : 0.38)), geomY]], source: "geometry" };
  }
  if (spots.length >= 2) {
    const two = spots.slice(0, 2).sort((a, b) => a.c[0] - b.c[0]);
    if (two[1].c[0] - two[0].c[0] >= 4)
      return { eyes: two.map((s) => [Math.round(s.c[0]), Math.round(s.c[1])]), source: "spot-pair" };
  }
  if (spots.length === 1 && zone.view === "threequarter") {
    const s = spots[0];
    const side = s.c[0] < (x0 + x1) / 2 ? 1 : -1;
    return {
      eyes: [
        [Math.round(s.c[0]), Math.round(s.c[1])],
        [Math.round(s.c[0] + side * Math.max(5, w * 0.3)), Math.round(s.c[1] - 1)],
      ],
      source: "spot-pair",
    };
  }
  return {
    eyes:
      zone.view === "front"
        ? [
            [Math.round(x0 + w * 0.3), geomY],
            [Math.round(x0 + w * 0.7), geomY],
          ]
        : [
            [Math.round(x0 + w * 0.36), geomY],
            [Math.round(x0 + w * 0.7), geomY],
          ],
    source: "geometry",
  };
}

function measureZone(cell, zone, eyeBox) {
  const op = opOf(cell);
  const px = pxOf(cell);
  const res = { facePx: 0, meanLuma: 0, peakLuma: 0, tones: 0, warmPct: 0, eyes: [], eyeCount: 0, eyePeakLuma: 0 };
  if (!zone?.face) return res;
  const [fx0, fy0, fx1, fy1] = zone.face;
  let sum = 0;
  let wn = 0;
  let peak = 0;
  const tones = new Set();
  for (let y = fy0; y <= fy1; y++) {
    for (let x = fx0; x <= fx1; x++) {
      if (!op(x, y)) continue;
      const [r, g, b] = px(x, y);
      const l = lum(r, g, b);
      res.facePx++;
      sum += l;
      peak = Math.max(peak, l);
      if (warm(r, g, b)) wn++;
      let best = 0;
      let bd = 1e9;
      for (let k = 0; k < 32; k++) {
        const c = PAL[k];
        const d = (r - ((c >> 16) & 255)) ** 2 + (g - ((c >> 8) & 255)) ** 2 + (b - (c & 255)) ** 2;
        if (d < bd) {
          bd = d;
          best = k;
        }
      }
      tones.add(best);
    }
  }
  res.meanLuma = res.facePx ? +(sum / res.facePx).toFixed(1) : 0;
  res.peakLuma = +peak.toFixed(1);
  res.tones = tones.size;
  res.warmPct = res.facePx ? +((100 * wn) / res.facePx).toFixed(1) : 0;
  if (!eyeBox) return res;
  const bright = (x, y) => {
    if (!op(x, y)) return false;
    const [r, g, b] = px(x, y);
    return lum(r, g, b) >= 200 && warm(r, g, b);
  };
  res.eyes = components(cell, bright, eyeBox)
    .filter((c) => c.n <= 12)
    .map((c) => {
      let ring = 0;
      let dark = 0;
      for (let y = c.bb[1] - 1; y <= c.bb[3] + 1; y++) {
        for (let x = c.bb[0] - 1; x <= c.bb[2] + 1; x++) {
          if (!op(x, y)) continue;
          if (x >= c.bb[0] && x <= c.bb[2] && y >= c.bb[1] && y <= c.bb[3]) continue;
          ring++;
          const [r, g, b] = px(x, y);
          if (lum(r, g, b) < 95) dark++;
        }
      }
      let pk = 0;
      for (const [x, y] of c.px) pk = Math.max(pk, lum(...px(x, y)));
      return { n: c.n, c: c.c.map((v) => +v.toFixed(1)), peak: Math.round(pk), darkPct: +(ring ? (100 * dark) / ring : 0).toFixed(0) };
    })
    .filter((e) => e.darkPct >= 25);
  res.eyeCount = res.eyes.length;
  res.eyePeakLuma = res.eyes.length ? Math.max(...res.eyes.map((e) => e.peak)) : 0;
  return res;
}

/** Peak-Luma + Glutanteil im exakten Augen-Stempel (vorher: alter Augenfleck, nachher: gemaltes Auge). */
function stampMetrics(cell, cx, cy, profile) {
  const W = profile ? 3 : 4;
  const x0 = cx - (profile ? 1 : 2);
  const y0 = cy - 1;
  const op = opOf(cell);
  const px = pxOf(cell);
  let peak = 0;
  let glow = 0;
  let px2 = 0;
  for (let y = y0; y < y0 + 3; y++) {
    for (let x = x0; x < x0 + W; x++) {
      if (!op(x, y)) continue;
      px2++;
      const [r, g, b] = px(x, y);
      const l = lum(r, g, b);
      peak = Math.max(peak, l);
      if (l >= 200 && warm(r, g, b)) glow++;
    }
  }
  return { box: [x0, y0, x0 + W - 1, y0 + 2], px: px2, peakLuma: Math.round(peak), glowPx: glow };
}

function eyeBoxOf(eyes) {
  if (!eyes.length) return null;
  const xs = eyes.map((e) => e[0]);
  const ys = eyes.map((e) => e[1]);
  return [Math.min(...xs) - 3, Math.min(...ys) - 3, Math.max(...xs) + 3, Math.max(...ys) + 3];
}

// Malen ---------------------------------------------------------------------
function setPx(cell, x, y, idx) {
  if (x < 0 || y < 0 || x >= cell.w || y >= cell.h) return 0;
  const i = (y * cell.w + x) * 4;
  if (cell.data[i + 3] < 128) return 0;
  const [r, g, b] = rgb(idx);
  const changed = cell.data[i] !== r || cell.data[i + 1] !== g || cell.data[i + 2] !== b;
  cell.data[i] = r;
  cell.data[i + 1] = g;
  cell.data[i + 2] = b;
  return changed ? 1 : 0;
}

/** Gesichtsellipse (in der Gesichtsbox eingeschrieben) in 3 Wertstufen. */
function paintFace(conf, cell, zone) {
  const [x0, y0, x1, y1] = zone.face;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const rx = (x1 - x0) / 2 - 0.5;
  const ry = (y1 - y0) / 2 - 0.5;
  const op = opOf(cell);
  const px = pxOf(cell);
  const pts = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (d > 1) continue;
      if (!op(x, y)) continue;
      const [r, g, b] = px(x, y);
      if (!conf.skin(r, g, b)) continue;
      // Mund/Nase/Zeichnung schonen: deutlich dunkler als die Flaechenmitte
      if (lum(r, g, b) < 110) continue;
      pts.push([x, y, lum(r, g, b)]);
    }
  }
  if (!pts.length) return 0;
  const ls = pts.map((p) => p[2]).sort((a, b) => a - b);
  const lo = ls[Math.floor(ls.length * 0.4)];
  const hi = ls[Math.floor(ls.length * 0.8)];
  let n = 0;
  for (const [x, y, l] of pts) {
    const idx = l >= hi ? conf.ramp[0] : l >= lo ? conf.ramp[1] : conf.ramp[2];
    n += setPx(cell, x, y, idx);
  }
  return n;
}

/** Auge malen: dunkle Fassung (Ring) + Iris + 1-px Glutkern. */
function paintEye(conf, cell, cx, cy, profile) {
  const W = profile ? 3 : 4;
  const x0 = cx - (profile ? 1 : 2);
  const y0 = cy - 1;
  let n = 0;
  for (let y = 0; y < 3; y++) for (let x = 0; x < W; x++) n += setPx(cell, x0 + x, y0 + y, conf.ring);
  for (let x = 1; x < W - 1; x++) n += setPx(cell, x0 + x, y0 + 1, conf.iris[0]);
  const coreX = profile ? x0 + 1 : x0 + 2;
  n += setPx(cell, coreX, y0 + 1, conf.core);
  if (!profile) n += setPx(cell, coreX === x0 + 2 ? x0 + 1 : x0 + 2, y0 + 1, conf.iris[1]);
  return { x0, y0, W, n };
}

// Lauf ----------------------------------------------------------------------
mkdirSync(EVIDENCE, { recursive: true });
const report = { script: "scripts/m11-boss-gesichter-bake.mjs", mode: MODE, tag: TAG, at: new Date().toISOString(), write: WRITE, bosses: {} };
const anchorsOut = {};

for (const conf of BOSSES) {
  const dirBase = join(REPO, "public/v2/bosses", conf.dir);
  const man = JSON.parse(readFileSync(join(dirBase, "boss.json"), "utf8"));
  const atlasPath = join(dirBase, "atlas.png");
  const atlas = decodePNG(readFileSync(atlasPath));
  const cellN = man.cellPx;
  const per = { cellPx: cellN, dirs: {} };
  const anchors = {};
  const sheet = { w: cellN * 4 * 4, h: cellN * 4 * 2, data: Buffer.alloc(cellN * 4 * 4 * cellN * 4 * 2 * 4) };

  for (const d of DIRS) {
    const zone = conf.zones[d];
    const cell = cellOf(atlas, 0, d * cellN, cellN);
    let eyes = [];
    let eyeSource = "none";
    if (zone.face) {
      if (zone.eyes) {
        eyes = zone.eyes;
        eyeSource = "table";
      } else {
        const ea = eyeAnchors(cell, zone);
        eyes = ea.eyes;
        eyeSource = ea.source;
      }
    }
    const eb = eyeBoxOf(eyes);
    const before = measureZone(cell, zone, eb);
    let painted = 0;
    const paintedEyes = [];
    if (MODE === "paint" && zone.face) {
      painted += paintFace(conf, cell, zone);
      for (const [ex, ey] of eyes) paintedEyes.push(paintEye(conf, cell, ex, ey, zone.view === "profile"));
    }
    const after = measureZone(cell, zone, eb);
    const sil = silhouette(cell);
    const stamps = eyes.map(([ex, ey]) => stampMetrics(cell, ex, ey, zone.view === "profile"));
    anchors[d] = { view: zone.view, face: zone.face, eyes, eyeBox: eb };
    per.dirs[d] = {
      view: zone.view,
      eyeSource,
      silhouette: sil,
      face: zone.face,
      eyes,
      paintedPx: painted,
      stamps,
      before,
      after: MODE === "paint" ? after : before,
    };
    if (MODE === "paint" && WRITE) {
      for (let y = 0; y < cellN; y++) {
        for (let x = 0; x < cellN; x++) {
          const di = ((d * cellN + y) * atlas.w + x) * 4;
          const si = (y * cellN + x) * 4;
          for (let k = 0; k < 4; k++) atlas.data[di + k] = cell.data[si + k];
        }
      }
    }
    const big = scaleN(cell, 4);
    writeFileSync(join(EVIDENCE, `${TAG}-bake-${conf.id}-d${d}-4x.png`), encodePNG(big));
    for (let y = 0; y < big.h; y++) {
      for (let x = 0; x < big.w; x++) {
        const si = (y * big.w + x) * 4;
        const di = ((Math.floor(d / 4) * cellN * 4 + y) * sheet.w + (d % 4) * cellN * 4 + x) * 4;
        for (let k = 0; k < 4; k++) sheet.data[di + k] = big.data[si + k];
      }
    }
    const z = MODE === "paint" ? after : before;
    log(
      `${conf.id} d${d} ${zone.view.padEnd(12)} Augen ${eyes.map((e) => e.join("/")).join(" ") || "-"} (${eyeSource}) | Stempel ${stamps.map((t) => `${t.peakLuma}L/${t.glowPx}g`).join(",") || "-"} | Zonen-Ist ${before.eyeCount}/${before.eyePeakLuma} -> ${MODE === "paint" ? `${after.eyeCount}/${after.eyePeakLuma}` : "-"} toene ${z.tones} sil ${sil.px}`,
    );
  }
  writeFileSync(join(EVIDENCE, `${TAG}-bake-${conf.id}-kontakt-4x.png`), encodePNG(sheet));
  anchorsOut[conf.id] = anchors;
  report.bosses[conf.id] = per;
  if (MODE === "paint" && WRITE) {
    writeFileSync(atlasPath, encodePNG(atlas));
    log(`${conf.id}: atlas.png geschrieben`);
  }
}

if (MODE === "paint" || MODE === "anchors") {
  writeFileSync(join(EVIDENCE, "anchors.json"), JSON.stringify(anchorsOut, null, 2));
  log(`anchors.json: ${join(EVIDENCE, "anchors.json")}`);
}
const outFile = join(EVIDENCE, MODE === "anchors" ? "anchors-report.json" : `${TAG}-${MODE}.json`);
writeFileSync(outFile, JSON.stringify(report, null, 2));
log(`JSON: ${outFile}`);
