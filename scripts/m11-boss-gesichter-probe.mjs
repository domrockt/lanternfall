#!/usr/bin/env node
/**
 * m11-boss-gesichter-probe.mjs — Lane m11-assets-boss-gesichter (K0/K3).
 *
 *   node scripts/m11-boss-gesichter-probe.mjs atlas  --tag vorher|nachher
 *   node scripts/m11-boss-gesichter-probe.mjs render --tag vorher|nachher
 *
 * ATLAS: liest public/v2/bosses/<boss>/boss.json (Zellraster aus dem Manifest,
 * NICHT geraten) + atlas.png und misst je Richtung (dir 0..7, Frame 0) und je
 * Zelle (8x8) die Kennzahlen der Karten-Abnahme:
 *   - Silhouette: BBox + opake Pixelzahl (Identitaets-Tor +/-2 % gegen K0)
 *   - Augenzone/Gesichtszone: aus dem Forge-Sheet (280-px-Zellquelle, dort ist
 *     das Augenpaar eindeutig) detektiert und in Atlas-Zellkoordinaten gemappt
 *     -> anchors.json. Damit messen Vorher und Nachher DIESELBE Zone.
 *   - Gesichtsflaeche: opake Pixel in der Gesichtszone, Mittel/Peak-Luma,
 *     Paletten-Toene (Wertstufen), Warmton-Anteil (r-b >= 18)
 *   - Augen: Glut-Detektor (hell+warm, Cluster <= 12 px, dunkle Fassung im
 *     1-px-Ring >= 25 %) in der Augenzone -> Augenzahl + Augen-Peak-Luma
 * Belege: ~/games/.evidence/m11-assets-boss-gesichter/<tag>-atlas.json + Crops.
 *
 * RENDER: Probe-Page mit dem ECHTEN Boss-Pfad (loadBossTextures +
 * BossBillboardLayer + BOSS_VERT/BOSS_FRAG, Nearest/Alpha-Test, uLanternPos)
 * auf 1280x720; je Richtung dir 0..7 (Frame 0) + Ganzkoerper-Ansicht. Die
 * Augenzone wird aus der Atlas-Zelle exakt auf die Bildebene projiziert und
 * im Frame gemessen (Grund = flache Nachtfarbe, Segmentierung exakt).
 * Schreibt Renderer-String + JS-Fehler mit. Kein main.ts-/bosses.ts-Edit,
 * keine FPS-Messung -> kein flock.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { crc32, deflateSync, inflateSync } from "node:zlib";

const REPO = resolve(import.meta.dirname, "..");
const MODE = process.argv[2] === "render" ? "render" : "atlas";
const TAG = (() => {
  const i = process.argv.indexOf("--tag");
  return i >= 0 ? process.argv[i + 1] : "vorher";
})();
const EVIDENCE = join(homedir(), "games/.evidence/m11-assets-boss-gesichter");
const FORGE_DONE = join(homedir(), "games/.assetforge/done");
const PORT = 5392 + Math.floor(Math.random() * 40);
const log = (m) => console.log(`[m11-boss-gesichter:${MODE}] ${m}`);

/** Boss-Quellen: Verzeichnis im Manifest-Baum, Anzeigename, Forge-Sheet. */
const BOSSES = [
  { id: "pale_shepherd", dir: "pale_shepherd", job: "20261129-162557-boss-pale-shepherd-417e", file: "boss-pale-shepherd" },
  {
    id: "coven_priesterin",
    dir: "coven/coven_priesterin",
    job: "20261129-153819-boss-coven-priesterin-26b0",
    file: "boss-coven-priesterin",
  },
];
const DIRS = [0, 1, 2, 3, 4, 5, 6, 7];
const BG = [0x0a, 0x0e, 0x16]; // nightDeep — Probe-Grund (exakte Segmentierung)

// --- Palette (src/palette.ts, Kopie: Atlas-Modus laeuft ohne vite) -----------
const PAL = [
  0x06070c, 0x0a0e16, 0x101724, 0x17202e, 0x1e2a3a, 0x2a3547, 0x3a4a5c, 0x4e5f6e,
  0x6b7c86, 0x8fa0a6, 0xb8c4c2, 0xd9ddcd, 0xf2edd8, 0xfff8e6, 0x2b1410, 0x4d2214,
  0x7a331a, 0xa84a21, 0xcf6b26, 0xef9130, 0xffb84d, 0xffd77a, 0xffeeb0, 0x3d1220,
  0x7a1f2e, 0xb8303f, 0xe4574d, 0xff8a6b, 0x16261e, 0x22382a, 0x3d5a38, 0x6f9b58,
];
const PAL_IDX = (r, g, b) => {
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
  return best;
};
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const warm = (r, g, b) => r - b >= 18 && r >= g;
const median = (arr) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

// --- PNG-Codec (deterministisch, gleiche Klasse wie die Vorlanen) ------------
function pngChunks(type, data) {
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
  for (let y = 0; y < img.h; y++) {
    img.data.copy(raw, y * (img.w * 4 + 1) + 1, y * img.w * 4, (y + 1) * img.w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunks("IHDR", ihdr),
    pngChunks("IDAT", deflateSync(raw, { level: 9 })),
    pngChunks("IEND", Buffer.alloc(0)),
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
      if (colorType === 6) {
        for (let k = 0; k < 4; k++) img.data[di + k] = cur[x * 4 + k];
      } else {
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

function paste(dst, src, ox, oy) {
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const si = (y * src.w + x) * 4;
      const di = ((oy + y) * dst.w + ox + x) * 4;
      for (let k = 0; k < 4; k++) dst.data[di + k] = src.data[si + k];
    }
  }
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

// --- Cluster ---------------------------------------------------------------
function clusters(x0, y0, x1, y1, pred) {
  const W = x1 - x0 + 1;
  const H = y1 - y0 + 1;
  const seen = new Uint8Array(W * H);
  const out = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!pred(x, y) || seen[(y - y0) * W + (x - x0)]) continue;
      const stack = [[x, y]];
      seen[(y - y0) * W + (x - x0)] = 1;
      const px = [];
      while (stack.length) {
        const [ax, ay] = stack.pop();
        px.push([ax, ay]);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = ax + dx;
          const ny = ay + dy;
          if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;
          const k = (ny - y0) * W + (nx - x0);
          if (seen[k] || !pred(nx, ny)) continue;
          seen[k] = 1;
          stack.push([nx, ny]);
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
      out.push({ n: px.length, bb: [bx0, by0, bx1, by1], c: [cx / px.length, cy / px.length], px });
    }
  }
  return out;
}

// --- Anker aus dem Forge-Sheet (280 px) ------------------------------------
/**
 * Detektiert Gesicht + Augenpaar in der Forge-Zellquelle (dort ist das Auge
 * eindeutig: dunkel+2-warm, von heller Haut umschlossen) und mappt sie in
 * Atlas-Zellkoordinaten. Ergebnis je Richtung:
 *   { face:[x0,y0,x1,y1], eyes:[[cx,cy],...], eyeBox:[x0,y0,x1,y1] }
 */
function deriveAnchors(b) {
  const src = join(FORGE_DONE, b.job, `${b.file}_albedo.png`);
  if (!existsSync(src)) throw new Error(`Forge-Sheet fehlt: ${src}`);
  const img = decodePNG(readFileSync(src));
  const srcCell = img.w / 8;
  const man = JSON.parse(readFileSync(join(REPO, "public/v2/bosses", b.dir, "boss.json"), "utf8"));
  const scale = man.cellPx / srcCell;
  const at = (x, y) => {
    const i = (y * img.w + x) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
  };
  const keep = (x, y) => at(x, y)[3] > 90;
  const out = {};
  for (const d of DIRS) {
    const ox = 0;
    const oy = d * srcCell;
    let bx0 = 1e9;
    let bx1 = -1;
    let by0 = 1e9;
    let by1 = -1;
    for (let y = 0; y < srcCell; y++) {
      for (let x = 0; x < srcCell; x++) {
        if (!keep(ox + x, oy + y)) continue;
        bx0 = Math.min(bx0, x);
        bx1 = Math.max(bx1, x);
        by0 = Math.min(by0, y);
        by1 = Math.max(by1, y);
      }
    }
    const headB = Math.min(srcCell - 1, by0 + Math.round((by1 - by0 + 1) * 0.55));
    const darkWarm = (x, y) => {
      if (!keep(ox + x, oy + y)) return false;
      const [r, g, bl] = at(ox + x, oy + y);
      return lum(r, g, bl) < 135 && r - bl >= 18 && r >= g;
    };
    const cand = clusters(bx0, by0, bx1, headB, darkWarm)
      .filter((c) => c.n >= 30)
      .filter((c) => c.bb[0] > bx0 + 1 && c.bb[2] < bx1 - 1 && c.bb[1] > by0 + 1)
      .map((c) => {
        // Ring (2 px Dilatation) muss Gesicht sein (hell), nicht Robe/Hut
        const ring = [];
        for (let y = c.bb[1] - 2; y <= c.bb[3] + 2; y++) {
          for (let x = c.bb[0] - 2; x <= c.bb[2] + 2; x++) {
            if (x >= c.bb[0] && x <= c.bb[2] && y >= c.bb[1] && y <= c.bb[3]) continue;
            if (x < 0 || y < 0 || x >= srcCell || y >= srcCell) continue;
            const p = at(ox + x, oy + y);
            if (p[3] > 90) ring.push(lum(p[0], p[1], p[2]));
          }
        }
        return { ...c, ringMedian: median(ring) };
      })
      .filter((c) => c.ringMedian >= 150);
    // Nase = tiefster Anker, Augen = Anker darueber (max 2), Rest (Braue) ignorieren
    const sorted = [...cand].sort((a, b2) => a.c[1] - b2.c[1]);
    const nose = sorted.length ? sorted[sorted.length - 1] : null;
    const eyes = sorted
      .filter((c) => !nose || c.c[1] < nose.c[1] - 4)
      .sort((a, b2) => b2.n - a.n)
      .slice(0, 2);
    const boxes = [...eyes, ...(nose ? [nose] : [])];
    if (!boxes.length) {
      out[d] = null;
      continue;
    }
    const ux0 = Math.min(...boxes.map((c) => c.bb[0])) - 8;
    const ux1 = Math.max(...boxes.map((c) => c.bb[2])) + 8;
    const uy0 = Math.min(...boxes.map((c) => c.bb[1])) - 8;
    const uy1 = Math.max(...boxes.map((c) => c.bb[3])) + 6;
    const map = (v, lim) => Math.max(1, Math.min(lim - 2, Math.round(v * scale)));
    out[d] = {
      face: [map(ux0, man.cellPx), map(uy0, man.cellPx), map(ux1, man.cellPx), map(uy1, man.cellPx)],
      eyes: eyes.map((c) => [map(c.c[0], man.cellPx), map(c.c[1], man.cellPx)]),
      eyeBox: [
        map(Math.min(...eyes.map((c) => c.bb[0])), man.cellPx),
        map(Math.min(...eyes.map((c) => c.bb[1])), man.cellPx),
        map(Math.max(...eyes.map((c) => c.bb[2])), man.cellPx),
        map(Math.max(...eyes.map((c) => c.bb[3])), man.cellPx),
      ],
      srcEyes: eyes.map((c) => ({ n: c.n, c: c.c.map((v) => Math.round(v)), bb: c.bb })),
      srcNose: nose ? { n: nose.n, bb: nose.bb } : null,
    };
  }
  return out;
}

// --- Kennzahlen in einer Zone ---------------------------------------------
/** Zonen-Kennzahlen: px, Luma, Paletten-Toene, Warmanteil, Glut-Augen. */
function zoneMetrics(img, opaque, face, eyeBox) {
  const at = (x, y) => {
    const i = (y * img.w + x) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
  };
  const res = { facePx: 0, meanLuma: 0, peakLuma: 0, tones: 0, warmPct: 0, eyes: [], eyeCount: 0, eyePeakLuma: 0 };
  if (!face) return res;
  const [fx0, fy0, fx1, fy1] = face;
  let sum = 0;
  let warmN = 0;
  let peak = 0;
  const tones = new Set();
  for (let y = fy0; y <= fy1; y++) {
    for (let x = fx0; x <= fx1; x++) {
      if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue;
      if (!opaque(x, y)) continue;
      const [r, g, bb] = at(x, y);
      const l = lum(r, g, bb);
      res.facePx++;
      sum += l;
      peak = Math.max(peak, l);
      if (warm(r, g, bb)) warmN++;
      tones.add(PAL_IDX(r, g, bb));
    }
  }
  res.meanLuma = res.facePx ? +(sum / res.facePx).toFixed(1) : 0;
  res.peakLuma = +peak.toFixed(1);
  res.tones = tones.size;
  res.warmPct = res.facePx ? +((100 * warmN) / res.facePx).toFixed(1) : 0;
  if (!eyeBox) return res;
  const [ex0, ey0, ex1, ey1] = eyeBox;
  const bright = (x, y) => {
    if (!opaque(x, y)) return false;
    const [r, g, b] = at(x, y);
    return lum(r, g, b) >= 200 && warm(r, g, b);
  };
  res.eyes = clusters(Math.max(0, ex0), Math.max(0, ey0), Math.min(img.w - 1, ex1), Math.min(img.h - 1, ey1), bright)
    .filter((c) => c.n <= 12)
    .map((c) => {
      let ring = 0;
      let dark = 0;
      for (let y = c.bb[1] - 1; y <= c.bb[3] + 1; y++) {
        for (let x = c.bb[0] - 1; x <= c.bb[2] + 1; x++) {
          if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue;
          if (x >= c.bb[0] && x <= c.bb[2] && y >= c.bb[1] && y <= c.bb[3]) continue;
          ring++;
          const p = at(x, y);
          if (p[3] > 127 && lum(p[0], p[1], p[2]) < 95) dark++;
        }
      }
      let pk = 0;
      for (const [x, y] of c.px) pk = Math.max(pk, lum(...at(x, y).slice(0, 3)));
      return { n: c.n, c: c.c.map((v) => +v.toFixed(1)), peak: Math.round(pk), darkPct: +(ring ? (100 * dark) / ring : 0).toFixed(0) };
    })
    .filter((e) => e.darkPct >= 25);
  res.eyeCount = res.eyes.length;
  res.eyePeakLuma = res.eyes.length ? Math.max(...res.eyes.map((e) => e.peak)) : 0;
  return res;
}

function silhouette(img, opacityOf) {
  let bx0 = 1e9;
  let bx1 = -1;
  let by0 = 1e9;
  let by1 = -1;
  let px = 0;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      if (!opacityOf(x, y)) continue;
      px++;
      bx0 = Math.min(bx0, x);
      bx1 = Math.max(bx1, x);
      by0 = Math.min(by0, y);
      by1 = Math.max(by1, y);
    }
  }
  return { bbox: [bx0, by0, bx1, by1], px, cx: (bx0 + bx1) / 2, cy: (by0 + by1) / 2 };
}

// --- ATLAS -----------------------------------------------------------------
function runAtlas() {
  mkdirSync(EVIDENCE, { recursive: true });
  const anchors = {};
  const out = {
    script: "scripts/m11-boss-gesichter-probe.mjs",
    mode: "atlas",
    tag: TAG,
    at: new Date().toISOString(),
    metric: {
      anchors: "aus Forge-Sheet (280-px-Zellquelle): dunkel+warme Cluster, von heller Haut umschlossen; Nase = tiefster, Augen = Anker darueber; in Atlas-Zellkoordinaten gemappt",
      eye: "in der Augenzone: hell+warm (L>=200), Cluster <= 12 px, dunkle Fassung >= 25 % im 1-px-Ring",
      face: "Gesichtszone: opake px, Luma-Mittel/Peak, Anzahl Paletten-Toene, warm(r-b>=18)-Anteil",
    },
    bosses: {},
  };
  for (const b of BOSSES) {
    const dirBase = join(REPO, "public/v2/bosses", b.dir);
    const manifest = JSON.parse(readFileSync(join(dirBase, "boss.json"), "utf8"));
    const cell = manifest.cellPx;
    const atlas = decodePNG(readFileSync(join(dirBase, "atlas.png")));
    const an = (anchors[b.id] = deriveAnchors(b));
    const faces = {};
    const cells = [];
    for (let d = 0; d < manifest.rows; d++) {
      for (let f = 0; f < manifest.cols; f++) {
        const sub = cellOf(atlas, f * cell, d * cell, cell);
        const op = (x, y) => sub.data[(y * cell + x) * 4 + 3] > 127;
        const sil = silhouette(sub, op);
        cells.push({ dir: d, frame: f, px: sil.px, bbox: sil.bbox });
        if (f === 0) {
          const z = an[d] ? zoneMetrics(sub, op, an[d].face, an[d].eyeBox) : null;
          faces[d] = { sil, zone: z, anchor: an[d] ? { face: an[d].face, eyes: an[d].eyes } : null };
        }
      }
    }
    // Crops: 4x je Facing-Zelle + Kontaktbogen (4 Spalten x 2 Reihen, 4x nearest)
    const sheet = { w: cell * 4 * 4, h: cell * 4 * 2, data: Buffer.alloc(cell * 4 * 4 * cell * 4 * 2 * 4) };
    for (const d of DIRS) {
      const sub = cellOf(atlas, 0, d * cell, cell);
      const big = scaleN(sub, 4);
      writeFileSync(join(EVIDENCE, `${TAG}-atlas-${b.id}-d${d}-4x.png`), encodePNG(big));
      paste(sheet, big, (d % 4) * cell * 4, Math.floor(d / 4) * cell * 4);
    }
    writeFileSync(join(EVIDENCE, `${TAG}-atlas-${b.id}-kontakt-4x.png`), encodePNG(sheet));
    out.bosses[b.id] = {
      atlas: `public/v2/bosses/${b.dir}/atlas.png`,
      sha256: createHash("sha256").update(readFileSync(join(dirBase, "atlas.png"))).digest("hex"),
      cellPx: cell,
      faces,
      cells,
    };
    log(`${b.id}: ${manifest.cols}x${manifest.rows} @ ${cell}px`);
    for (const d of DIRS) {
      const f = faces[d];
      const z = f.zone;
      log(
        `  d${d}: sil ${f.sil.bbox.join(",")} px ${f.sil.px} | zone ${f.anchor?.face ? f.anchor.face.join(",") : "-"} | Gesicht px ${z?.facePx ?? 0} luma ${z?.meanLuma ?? 0}/peak ${z?.peakLuma ?? 0} toene ${z?.tones ?? 0} warm ${z?.warmPct ?? 0}% | Augen ${z?.eyeCount ?? 0} peak ${z?.eyePeakLuma ?? 0}`,
      );
    }
  }
  writeFileSync(join(EVIDENCE, "anchors.json"), JSON.stringify(anchors, null, 2));
  const file = join(EVIDENCE, `${TAG}-atlas.json`);
  writeFileSync(file, JSON.stringify(out, null, 2));
  log(`JSON: ${file} + anchors.json`);
}

// --- RENDER ----------------------------------------------------------------
const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import * as THREE from "three";
import { loadBossTextures, BossBillboardLayer } from "/src/render3d/bosses.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(1);
renderer.setSize(1280, 720, false);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const camera = new THREE.PerspectiveCamera(25, 1280 / 720, 0.5, 300);

const { sets, failed } = await loadBossTextures("/v2/bosses/");
const layer = new BossBillboardLayer(sets, scene);
const lantern = new THREE.Vector3();
let anchors = {};
const cellPx = (id) => layer.entries.find((e) => e.boss === id)?.set.manifest.cellPx ?? 128;

function place(id, dir, frame, dist) {
  for (const e of layer.entries) e.mesh.visible = false;
  layer.shadows.visible = false;
  const entry = layer.entries.find((e) => e.boss === id);
  if (!entry) return null;
  const h = entry.heightM;
  const headY = h * 0.82;
  camera.position.set(0, dist === "wide" ? h * 0.55 : headY, h * (dist === "wide" ? 2.75 : 1.35));
  camera.lookAt(0, dist === "wide" ? h * 0.5 : headY, 0);
  camera.fov = 25;
  camera.updateProjectionMatrix();
  lantern.set(0.9, h * 0.7, h * 0.55);
  layer.place(id, 0, 0, dir, frame, lantern, 1);
  entry.mesh.visible = true;
  entry.mat.uniforms.uAlpha.value = 1;
  renderer.render(scene, camera);
  return { h, entry };
}

/** Atlas-Zellpixel -> Bildschirmkoordinaten (Billboard-Ebene, Ursprung Fuesse). */
function project(p, entry, cell) {
  const h = entry.heightM;
  // Plane-UV: uv.y = 1 - vUv.y -> Zellzeile 0 = oben; Welt-y = (1 - py/cell) * h
  const wx = entry.mesh.position.x + (p[0] / cell - 0.5) * h;
  const wy = entry.mesh.position.y + (1 - p[1] / cell) * h;
  const v = new THREE.Vector3(wx, wy, entry.mesh.position.z);
  v.project(camera);
  return [Math.round((v.x * 0.5 + 0.5) * 1280), Math.round((-v.y * 0.5 + 0.5) * 720)];
}

window.__probe = {
  ready: true,
  failed,
  setAnchors: (a) => { anchors = a; },
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  shot: (id, dir, frame, wide) => {
    const r = place(id, dir, frame, wide ? "wide" : "near");
    if (!r) return null;
    const cell = cellPx(id);
    const a = anchors[id]?.[dir];
    let face = null;
    let eyeBox = null;
    if (a && !wide) {
      const p0 = project(a.face.slice(0, 2), r.entry, cell);
      const p1 = project(a.face.slice(2, 4), r.entry, cell);
      face = [Math.min(p0[0], p1[0]) - 2, Math.min(p0[1], p1[1]) - 2, Math.max(p0[0], p1[0]) + 2, Math.max(p0[1], p1[1]) + 2];
      const q0 = project(a.eyeBox.slice(0, 2), r.entry, cell);
      const q1 = project(a.eyeBox.slice(2, 4), r.entry, cell);
      eyeBox = [Math.min(q0[0], q1[0]) - 3, Math.min(q0[1], q1[1]) - 3, Math.max(q0[0], q1[0]) + 3, Math.max(q0[1], q1[1]) + 3];
    }
    return { h: r.h, face, eyeBox };
  },
};
</script></body></html>`;

async function waitForVite() {
  for (let i = 0; i < 160; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/bosses.ts`);
      if (r.ok) return;
    } catch {
      /* noch nicht bereit */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("vite devserver nicht bereit");
}

async function runRender() {
  const { chromium } = await import("/usr/lib/node_modules/playwright/index.mjs");
  mkdirSync(EVIDENCE, { recursive: true });
  const anchorsFile = join(EVIDENCE, "anchors.json");
  if (!existsSync(anchorsFile)) throw new Error(`fehlt: ${anchorsFile} (erst 'atlas' laufen lassen)`);
  const anchors = JSON.parse(readFileSync(anchorsFile, "utf8"));
  const out = {
    script: "scripts/m11-boss-gesichter-probe.mjs",
    mode: "render",
    tag: TAG,
    at: new Date().toISOString(),
    entry: "Probe-Page: loadBossTextures + BossBillboardLayer + BOSS_FRAG, 1280x720, Laterne 0,55x Boss-Hoehe",
    rendererString: null,
    rendererValid: false,
    errors: [],
    bosses: {},
  };
  const vite = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
    { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
  );
  let browser = null;
  try {
    await waitForVite();
    browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.route("**/probe-boss-gesichter*", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }),
    );
    const page = await ctx.newPage();
    page.on("pageerror", (e) => out.errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") out.errors.push(`console: ${m.text()}`);
    });
    await page.goto(`http://127.0.0.1:${PORT}/probe-boss-gesichter`, { waitUntil: "load" });
    await page.waitForFunction(() => window.__probe?.ready === true, null, { timeout: 60000 });
    out.rendererString = await page.evaluate(() => window.__probe.rendererString);
    out.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(out.rendererString);
    log(`Renderer: ${out.rendererString}${out.rendererValid ? "" : "  <-- UNGUELTIG"}`);
    const failed = await page.evaluate(() => window.__probe.failed);
    if (failed.length) out.errors.push(`Boss-Atlanten fehlend: ${failed.join(",")}`);
    await page.evaluate((a) => window.__probe.setAnchors(a), anchors);

    for (const b of BOSSES) {
      const per = { dirs: {} };
      const info = await page.evaluate(([id]) => window.__probe.shot(id, 0, 0, false), [b.id]);
      if (!info) {
        out.errors.push(`kein Boss-Eintrag: ${b.id}`);
        continue;
      }
      for (const d of DIRS) {
        const info2 = await page.evaluate(([id, dir]) => window.__probe.shot(id, dir, 0, false), [b.id, d]);
        const p = join(EVIDENCE, `${TAG}-render-${b.id}-d${d}.png`);
        await page.screenshot({ path: p });
        const img = decodePNG(readFileSync(p));
        const opaque = (x, y) => {
          const i = (y * img.w + x) * 4;
          return (
            Math.abs(img.data[i] - BG[0]) + Math.abs(img.data[i + 1] - BG[1]) + Math.abs(img.data[i + 2] - BG[2]) > 24
          );
        };
        const sil = silhouette(img, opaque);
        const z = zoneMetrics(img, opaque, info2?.face ?? null, info2?.eyeBox ?? null);
        per.dirs[d] = { bbox: sil.bbox, px: sil.px, ...z, shot: p, faceBox: info2?.face ?? null };
        log(
          `  ${b.id} d${d}: Figur ${sil.px} px | Gesicht ${z.facePx} px luma ${z.meanLuma}/peak ${z.peakLuma} | Augen ${z.eyeCount} peak ${z.eyePeakLuma}`,
        );
      }
      await page.evaluate(([id]) => window.__probe.shot(id, 0, 0, true), [b.id]);
      per.wideShot = join(EVIDENCE, `${TAG}-render-${b.id}-wide-1280x720.png`);
      await page.screenshot({ path: per.wideShot });
      per.eyeFacings = DIRS.filter((d) => per.dirs[d].eyeCount >= 1).length;
      per.peak240 = DIRS.filter((d) => per.dirs[d].eyePeakLuma >= 240).length;
      out.bosses[b.id] = per;
      log(`${b.id}: Facings mit Glutauge ${per.eyeFacings}/8, Peak >= 240 in ${per.peak240}/8`);
    }
  } finally {
    if (browser) await browser.close();
    vite.kill("SIGTERM");
  }
  const file = join(EVIDENCE, `${TAG}-render.json`);
  writeFileSync(file, JSON.stringify(out, null, 2));
  log(`JSON: ${file} | JS-Fehler: ${out.errors.length}`);
}

if (!existsSync(join(REPO, "public/v2/bosses"))) throw new Error("falsches Repo");
if (MODE === "atlas") runAtlas();
else await runRender();
