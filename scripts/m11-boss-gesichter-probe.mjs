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
 *   - Gesichtsanker: groesster dunkler Cluster (Nase/Mund) im Kopfdrittel,
 *     ohne die 1-px-Kontur (Randberuehrung) — Bezugspunkt fuer das Augenband
 *   - Gesichtsflaeche: opake Pixel im Gesichtsband (Anker ±14 x, 2..16 px darueber),
 *     Mittel/Peak-Luma, Anzahl unterscheidbarer Paletten-Toene (Wertstufen),
 *     Warmton-Anteil (r-b >= 18), Augenzahl + Augen-Peak-Luma (Glut-Detektor:
 *     hell (>=200) + warm + Cluster <= 12 px + dunkle Fassung im 1-px-Ring)
 * Belege: ~/games/.evidence/m11-assets-boss-gesichter/<tag>-atlas.json + Crops.
 *
 * RENDER: bootet einen Probe-Page mit dem ECHTEN Boss-Pfad (loadBossTextures +
 * BossBillboardLayer + BOSS_VERT/BOSS_FRAG, Nearest/Alpha-Test, uLanternPos)
 * auf 1280x720, stellt je Richtung dir 0..7 (Frame 0) und eine Ganzkoerper-
 * Ansicht, misst dieselben Augen-Kennzahlen im gerenderten Frame (Grund =
 * flache Nachtfarbe, Segmentierung exakt) und schreibt Renderer-String +
 * JS-Fehler. Kein main.ts-/bosses.ts-Edit. Keine FPS-Messung -> kein flock.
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
const PORT = 5392 + Math.floor(Math.random() * 40);
const log = (m) => console.log(`[m11-boss-gesichter:${MODE}] ${m}`);

/** Boss-Quellen: Verzeichnis im Manifest-Baum + Anzeigename. */
const BOSSES = [
  { id: "pale_shepherd", dir: "pale_shepherd" },
  { id: "coven_priesterin", dir: "coven/coven_priesterin" },
];
const DIRS = [0, 1, 2, 3, 4, 5, 6, 7];

// --- Palette (src/palette.ts, Kopie: Probe soll ohne vite laufen) ------------
const PAL = [
  0x06070c, 0x0a0e16, 0x101724, 0x17202e, 0x1e2a3a, 0x2a3547, 0x3a4a5c, 0x4e5f6e,
  0x6b7c86, 0x8fa0a6, 0xb8c4c2, 0xd9ddcd, 0xf2edd8, 0xfff8e6, 0x2b1410, 0x4d2214,
  0x7a331a, 0xa84a21, 0xcf6b26, 0xef9130, 0xffb84d, 0xffd77a, 0xffeeb0, 0x3d1220,
  0x7a1f2e, 0xb8303f, 0xe4574d, 0xff8a6b, 0x16261e, 0x22382a, 0x3d5a38, 0x6f9b58,
];

const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const warm = (r, g, b) => r - b >= 18 && r >= g;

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
    raw[y * (img.w * 4 + 1)] = 0;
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

function crop(img, x0, y0, w, h) {
  const out = { w, h, data: Buffer.alloc(w * h * 4) };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((y0 + y) * img.w + x0 + x) * 4;
      const di = (y * w + x) * 4;
      for (let k = 0; k < 4; k++) out.data[di + k] = img.data[si + k];
    }
  }
  return out;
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

function scaleN(img, f, transparent = false) {
  const out = { w: img.w * f, h: img.h * f, data: Buffer.alloc(img.w * img.h * f * f * 4) };
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) {
      const si = (Math.floor(y / f) * img.w + Math.floor(x / f)) * 4;
      const di = (y * out.w + x) * 4;
      for (let k = 0; k < 4; k++) out.data[di + k] = img.data[si + k];
      // dunkler Beleg-Grund statt Weiss fuer 4x-Crops (Kontur bleibt lesbar)
      if (transparent && out.data[di + 3] < 128) {
        out.data[di] = 0x17;
        out.data[di + 1] = 0x20;
        out.data[di + 2] = 0x2e;
        out.data[di + 3] = 255;
      }
    }
  }
  return out;
}

// --- Cluster-Helfer ---------------------------------------------------------
/** 4-Nachbarschafts-Cluster ueber `pred(x,y)` im Rechteck; liefert BBox/Groesse/Schwerpunkt. */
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

/**
 * Kennzahlen eines Bildes (Atlas-Zelle ODER Render-Frame).
 * `opaque(x,y)` trennt Figur von Grund; `img` liefert Farbe je Pixel.
 */
function metrics(img, opaque) {
  const W = img.w;
  const H = img.h;
  const at = (x, y) => {
    const i = (y * W + x) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
  };
  let bx0 = 1e9;
  let bx1 = -1;
  let by0 = 1e9;
  let by1 = -1;
  let px = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!opaque(x, y)) continue;
      px++;
      bx0 = Math.min(bx0, x);
      bx1 = Math.max(bx1, x);
      by0 = Math.min(by0, y);
      by1 = Math.max(by1, y);
    }
  }
  const res = { bbox: [bx0, by0, bx1, by1], px, dir: null };
  if (px === 0) return res;
  const headH = Math.round((by1 - by0 + 1) * 0.5);
  const headB = Math.min(by1, by0 + headH);
  // Gesichtsanker: dunkelster interner Cluster im Kopfdrittel (Nase/Mund).
  const dark = (x, y) => opaque(x, y) && lum(...at(x, y).slice(0, 3)) < 95;
  const darkClusters = clusters(bx0, by0, bx1, headB, dark)
    .filter((c) => c.n >= 3 && c.n <= 90)
    .filter((c) => c.bb[0] > bx0 + 1 && c.bb[2] < bx1 - 1 && c.bb[1] > by0 + 1) // Kontur ausschliessen
    .sort((a, b) => b.c[1] - a.c[1]); // tiefster zuerst
  const nose = darkClusters[0] ?? null;
  const face = { anchor: nose ? { c: nose.c.map((v) => +v.toFixed(1)), n: nose.n } : null };
  if (nose) {
    const fx0 = Math.max(bx0, Math.round(nose.c[0]) - 14);
    const fx1 = Math.min(bx1, Math.round(nose.c[0]) + 14);
    const fy0 = Math.max(by0, Math.round(nose.c[1]) - 16);
    const fy1 = Math.max(by0, Math.round(nose.c[1]) - 2);
    let fpx = 0;
    let sum = 0;
    let peak = 0;
    let warmN = 0;
    const tones = new Set();
    for (let y = fy0; y <= fy1; y++) {
      for (let x = fx0; x <= fx1; x++) {
        if (!opaque(x, y)) continue;
        const [r, g, b] = at(x, y);
        const l = lum(r, g, b);
        fpx++;
        sum += l;
        peak = Math.max(peak, l);
        if (warm(r, g, b)) warmN++;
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
    face.zone = [fx0, fy0, fx1, fy1];
    face.px = fpx;
    face.meanLuma = fpx ? +(sum / fpx).toFixed(1) : 0;
    face.peakLuma = peak;
    face.tones = tones.size;
    face.warmPct = fpx ? +((100 * warmN) / fpx).toFixed(1) : 0;
  }
  // Glut-Augen: hell + warm + kleiner Cluster + dunkle Fassung im 1-px-Ring.
  const bright = (x, y) => {
    if (!opaque(x, y)) return false;
    const [r, g, b] = at(x, y);
    return lum(r, g, b) >= 200 && warm(r, g, b);
  };
  const eyes = clusters(bx0, by0, bx1, by1, bright)
    .filter((c) => c.n <= 12)
    .map((c) => {
      let ring = 0;
      let ringDark = 0;
      for (let y = c.bb[1] - 1; y <= c.bb[3] + 1; y++) {
        for (let x = c.bb[0] - 1; x <= c.bb[2] + 1; x++) {
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          if (x >= c.bb[0] && x <= c.bb[2] && y >= c.bb[1] && y <= c.bb[3]) continue;
          ring++;
          const p = at(x, y);
          if (p[3] > 127 && lum(p[0], p[1], p[2]) < 95) ringDark++;
        }
      }
      let peak = 0;
      for (const [x, y] of c.px) peak = Math.max(peak, lum(...at(x, y).slice(0, 3)));
      return { n: c.n, c: c.c.map((v) => +v.toFixed(1)), peak: Math.round(peak), darkRingPct: +(ring ? (100 * ringDark) / ring : 0).toFixed(0) };
    })
    .filter((e) => e.darkRingPct >= 20);
  res.face = face;
  res.eyes = eyes;
  res.eyeCount = eyes.length;
  res.eyePeakLuma = eyes.length ? Math.max(...eyes.map((e) => e.peak)) : 0;
  return res;
}

// --- ATLAS -----------------------------------------------------------------
function runAtlas() {
  mkdirSync(EVIDENCE, { recursive: true });
  const out = {
    script: "scripts/m11-boss-gesichter-probe.mjs",
    mode: "atlas",
    tag: TAG,
    at: new Date().toISOString(),
    metric: {
      eye: "hell(warm, L>=200) + Cluster <=12 px + dunkle Fassung >=20 % im 1-px-Ring",
      faceZone: "Anker(Nase/Mund) +-14 x, 2..16 px darueber",
      silhouette: "opake Pixel + BBox je Zelle",
    },
    bosses: {},
    pass: {},
  };
  for (const b of BOSSES) {
    const dirBase = join(REPO, "public/v2/bosses", b.dir);
    const manifest = JSON.parse(readFileSync(join(dirBase, "boss.json"), "utf8"));
    const cell = manifest.cellPx;
    const atlas = decodePNG(readFileSync(join(dirBase, "atlas.png")));
    const alpha = (x, y) => atlas.data[(y * atlas.w + x) * 4 + 3] > 127;
    const faces = {};
    const allCells = [];
    for (let d = 0; d < manifest.rows; d++) {
      for (let f = 0; f < manifest.cols; f++) {
        const x0 = f * cell;
        const y0 = d * cell;
        const sub = { w: cell, h: cell, data: Buffer.alloc(cell * cell * 4) };
        for (let y = 0; y < cell; y++) {
          for (let x = 0; x < cell; x++) {
            const si = ((y0 + y) * atlas.w + x0 + x) * 4;
            const di = (y * cell + x) * 4;
            for (let k = 0; k < 4; k++) sub.data[di + k] = atlas.data[si + k];
          }
        }
        const m = metrics(sub, (x, y) => sub.data[(y * cell + x) * 4 + 3] > 127);
        allCells.push({ dir: d, frame: f, px: m.px, bbox: m.bbox });
        if (f === 0) faces[d] = m;
      }
    }
    // Crops: 4x je Facing-Zelle + Kontaktbogen (4x2, 4x nearest, dunkler Grund)
    const sheet = { w: cell * 4 * 4, h: cell * 4 * 2, data: Buffer.alloc(cell * 4 * 4 * cell * 4 * 2 * 4) };
    for (const d of DIRS) {
      const sub = { w: cell, h: cell, data: Buffer.alloc(cell * cell * 4) };
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const si = ((d * cell + y) * atlas.w + x) * 4;
          const di = (y * cell + x) * 4;
          for (let k = 0; k < 4; k++) sub.data[di + k] = atlas.data[si + k];
        }
      }
      const big = scaleN(sub, 4, true);
      writeFileSync(join(EVIDENCE, `${TAG}-atlas-${b.id}-d${d}-4x.png`), encodePNG(big));
      paste(sheet, big, (d % 4) * cell * 4, Math.floor(d / 4) * cell * 4);
    }
    writeFileSync(join(EVIDENCE, `${TAG}-atlas-${b.id}-kontakt-4x.png`), encodePNG(sheet));
    const sha = createHash("sha256").update(readFileSync(join(dirBase, "atlas.png"))).digest("hex");
    const facingOk = DIRS.filter((d) => faces[d].eyeCount >= 1).length;
    out.bosses[b.id] = { atlas: `public/v2/bosses/${b.dir}/atlas.png`, sha256: sha, cell, faces, cells: allCells };
    out.pass[b.id] = {
      eyeFacings: facingOk,
      eyeFacingsOk: facingOk >= 6,
      eyePeakMin: Math.min(...DIRS.map((d) => faces[d].eyePeakLuma)),
      peak240: DIRS.filter((d) => faces[d].eyePeakLuma >= 240).length,
    };
    log(`${b.id}: Zellen ${manifest.cols}x${manifest.rows} @ ${cell}px, sha ${sha.slice(0, 12)}`);
    for (const d of DIRS) {
      const m = faces[d];
      log(
        `  d${d}: sil ${m.bbox.join(",")} px ${m.px} | Gesicht px ${m.face.px ?? 0} luma ${m.face.meanLuma ?? 0}/peak ${m.face.peakLuma ?? 0} toene ${m.face.tones ?? 0} warm ${m.face.warmPct ?? 0}% | Augen ${m.eyeCount} peak ${m.eyePeakLuma}`,
      );
    }
  }
  const file = join(EVIDENCE, `${TAG}-atlas.json`);
  writeFileSync(file, JSON.stringify(out, null, 2));
  log(`JSON: ${file}`);
  return out;
}

// --- RENDER ----------------------------------------------------------------
const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import * as THREE from "three";
import { loadBossTextures, BossBillboardLayer } from "/src/render3d/bosses.ts";

const BG = 0x0a0e16; // nightDeep: Grund fuer exakte Segmentierung im Probe
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(1);
renderer.setSize(1280, 720, false);
const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
const camera = new THREE.PerspectiveCamera(25, 1280 / 720, 0.5, 300);

const { sets, failed } = await loadBossTextures("/v2/bosses/");
const layer = new BossBillboardLayer(sets, scene);
const lantern = new THREE.Vector3();

function shot(id, dir, frame) {
  for (const e of layer.entries) {
    e.mesh.visible = false;
    e.mat.uniforms.uAlpha.value = 1;
  }
  layer.shadows.visible = false;
  const entry = layer.entries.find((e) => e.boss === id);
  if (!entry) return null;
  const h = entry.heightM;
  // Ganzkoerper-/Kopf-Framing: Kopf nahe Bildmitte, Fuesse unten.
  const headY = h * 0.82;
  camera.position.set(0, headY, h * 1.35);
  camera.lookAt(0, headY, 0);
  camera.updateProjectionMatrix();
  lantern.set(0.9, headY, h * 0.55); // Laterne des Spielers ~ halbe Boss-Hoehe entfernt
  layer.place(id, 0, 0, dir, frame, lantern, 1);
  entry.mesh.visible = true;
  entry.mat.uniforms.uAlpha.value = 1;
  renderer.render(scene, camera);
  return { h, headY, canvas: renderer.domElement };
}

window.__probe = {
  ready: true,
  failed,
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  shot: (id, dir, frame) => {
    const r = shot(id, dir, frame);
    return r ? { h: r.h, headY: r.headY } : null;
  },
  // Ganzkoerper-Framing fuer das In-Game-Closeup (Boss komplett im Bild)
  wide: (id, dir, frame) => {
    for (const e of layer.entries) e.mesh.visible = false;
    layer.shadows.visible = false;
    const entry = layer.entries.find((e) => e.boss === id);
    if (!entry) return null;
    const h = entry.heightM;
    camera.position.set(0, h * 0.55, h * 2.75);
    camera.lookAt(0, h * 0.5, 0);
    camera.updateProjectionMatrix();
    lantern.set(0.9, h * 0.6, h * 0.9);
    layer.place(id, 0, 0, dir, frame, lantern, 1);
    entry.mesh.visible = true;
    entry.mat.uniforms.uAlpha.value = 1;
    renderer.render(scene, camera);
    return { h };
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
  const out = {
    script: "scripts/m11-boss-gesichter-probe.mjs",
    mode: "render",
    tag: TAG,
    at: new Date().toISOString(),
    entry: "Probe-Page (loadBossTextures + BossBillboardLayer + BOSS_FRAG), 1280x720",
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

    for (const b of BOSSES) {
      const per = { dirs: {}, shots: {} };
      const info = await page.evaluate(([id]) => window.__probe.shot(id, 0, 0), [b.id]);
      if (!info) {
        out.errors.push(`kein Boss-Eintrag: ${b.id}`);
        continue;
      }
      for (const d of DIRS) {
        await page.evaluate(([id, dir]) => window.__probe.shot(id, dir, 0), [b.id, d]);
        const p = join(EVIDENCE, `${TAG}-render-${b.id}-d${d}.png`);
        await page.screenshot({ path: p });
        const img = decodePNG(readFileSync(p));
        const bg = [0x0a, 0x0e, 0x16];
        const opaque = (x, y) => {
          const i = (y * img.w + x) * 4;
          const dr = Math.abs(img.data[i] - bg[0]);
          const dg = Math.abs(img.data[i + 1] - bg[1]);
          const db = Math.abs(img.data[i + 2] - bg[2]);
          return dr + dg + db > 24;
        };
        const m = metrics(img, opaque);
        per.dirs[d] = {
          bbox: m.bbox,
          px: m.px,
          facePx: m.face?.px ?? 0,
          faceMeanLuma: m.face?.meanLuma ?? 0,
          facePeakLuma: m.face?.peakLuma ?? 0,
          eyeCount: m.eyeCount,
          eyePeakLuma: m.eyePeakLuma,
          eyes: m.eyes,
          shot: p,
        };
        log(
          `  ${b.id} d${d}: fig ${m.px} px | Gesicht ${m.face?.px ?? 0} px peak ${m.face?.peakLuma ?? 0} | Augen ${m.eyeCount} peak ${m.eyePeakLuma}`,
        );
      }
      await page.evaluate(([id]) => window.__probe.wide(id, 0, 0), [b.id]);
      const widePath = join(EVIDENCE, `${TAG}-render-${b.id}-wide-1280x720.png`);
      await page.screenshot({ path: widePath });
      per.wideShot = widePath;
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
  log(`JSON: ${file} | Fehler: ${out.errors.length}`);
  return out;
}

if (!existsSync(join(REPO, "public/v2/bosses"))) throw new Error("falsches Repo");
if (MODE === "atlas") runAtlas();
else await runRender();
