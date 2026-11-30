#!/usr/bin/env node
// m11-fels-tex-probe.mjs — Lane m11-worldgen-fels-tex-generator (K3/K5 Probe).
//
// EIGENES Probe-Harness (KEIN Spiel-Edit): erzeugt die 3 Fels-Kacheln aus
// src/worldgen/rocktex.ts und misst gegen die VOR der Messung fixierten
// Grenzen G1–G5 (docs/lanes/m11-worldgen-fels-tex-generator.md, Commit 5bdda7a5):
//   G1 Seam-Delta (Luminanz 0–255): Basis col+row, Krone/Fuß col —
//      Naht <= 2 × Kontroll-Mittelwert + 4
//   G2 Palette-Schwerpunkte: Median-Luminanz 0,16–0,34, kühlschattig (b >= r),
//      nur Rampen-Farben
//   G3 Schicht-Horizontalität: H = (mean|dy|−mean|dx|)/(mean|dy|+mean|dx|) >= 0,20
//      (Basis, ohne Riss-Kerne) + zeilenweise Korrelation (info)
//   G4 Skalierung: 512 px / 4 m = 128 Texel/m
//   G5 Determinismus: zweite Erzeugung byteidentisch
//
// Bilder (Belege, keine FPS-Messung → ohne flock):
//   - 3 Kachel-PNGs + Wand-Preview (2 Spalten: Krone oben, 3× Basis, Fuß unten,
//     4-Stufen-Toon-Licht von links) nach ~/games/.evidence/m11-worldgen-fels-tex-generator/
//   - --shots <dir>: Kontakt-Bogen (3 Panels) nach shots/abnahme/ (K5)
//
// Aufruf: node --experimental-strip-types scripts/m11-fels-tex-probe.mjs [--seed 118990] [--out <json>] [--shots <dir>]
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const seedArg = process.argv.find((a) => a.startsWith("--seed"));
const seedPos = process.argv.indexOf("--seed");
const SEED = Number(seedArg?.split("=")[1] ?? (seedPos >= 0 ? process.argv[seedPos + 1] : undefined) ?? 118990);
const outArg = process.argv.find((a) => a.startsWith("--out"));
const shotsArg = process.argv.find((a) => a.startsWith("--shots"));

// node --experimental-strip-types löst KEINE extensionlosen relativen Imports auf
// (src/worldgen/rocktex.ts importiert "../palette"). Mini-Resolve-Loader nach
// ~/tmp (kein Repo-Rest) und Selbst-Spawn mit Loader.
if (process.env.FELS_PROBE_INNER !== "1") {
  const loaderPath = join(homedir(), "tmp", "fels-tex-loader.mjs");
  mkdirSync(dirname(loaderPath), { recursive: true });
  writeFileSync(loaderPath, `export async function resolve(spec, ctx, next) {
  try { return await next(spec, ctx); }
  catch (e) {
    if (e && e.code === "ERR_MODULE_NOT_FOUND" && (spec.startsWith("./") || spec.startsWith("../"))) {
      return await next(spec + ".ts", ctx);
    }
    throw e;
  }
}
`);
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync(process.execPath, [
    "--experimental-strip-types", `--experimental-loader=${loaderPath}`, process.argv[1],
    ...process.argv.slice(2),
  ], { env: { ...process.env, FELS_PROBE_INNER: "1" }, stdio: "inherit" });
  process.exit(r.status ?? 1);
}

const rocktex = await import(new URL("../src/worldgen/rocktex.ts", import.meta.url));
const { PAL } = await import(new URL("../src/palette.ts", import.meta.url));

const S = rocktex.ROCK_TEX_PX;
const KINDS = [...rocktex.ROCK_TILE_KINDS];
const SE = homedir();
const EV_DIR = join(SE, "games/.evidence/m11-worldgen-fels-tex-generator");

// ---------- PNG-Writer (minimal, RGBA, Filter 0) ----------
function writePng(path, w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy ? rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4)
      : raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(path, png);
}
let crcTable;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return c ^ 0xffffffff;
}
function upscaleNearest(src, w, h, f) {
  const W = w * f;
  const H = h * f;
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = (y / f) | 0;
    for (let x = 0; x < W; x++) {
      const sx = (x / f) | 0;
      const si = (sy * w + sx) * 4;
      const di = (y * W + x) * 4;
      out[di] = src[si]; out[di + 1] = src[si + 1]; out[di + 2] = src[si + 2]; out[di + 3] = src[si + 3];
    }
  }
  return { data: out, w: W, h: H };
}

// ---------- Mess-Helfer (Definitionen = Test-Pins, Luminanz 0–255) ----------
const lumArr = (d) => {
  const l = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) l[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return l;
};
const diffCol = (l, x0, x1) => {
  let d = 0;
  for (let y = 0; y < S; y++) d += Math.abs(l[y * S + x0] - l[y * S + x1]);
  return d / S;
};
const diffRow = (l, y0, y1) => {
  let d = 0;
  for (let x = 0; x < S; x++) d += Math.abs(l[y0 * S + x] - l[y1 * S + x]);
  return d / S;
};
const pearson = (a, b) => {
  const n = a.length;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let sab = 0, sa = 0, sb = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - ma, db = b[i] - mb;
    sab += da * db; sa += da * da; sb += db * db;
  }
  return sab / Math.sqrt(sa * sb || 1);
};

// ---------- Kacheln erzeugen ----------
const tiles = {};
for (const k of KINDS) tiles[k] = rocktex.makeRockTextureData(k, SEED);

// ---------- G1 Seam ----------
const seam = {};
for (const k of KINDS) {
  const l = lumArr(tiles[k].data);
  const ctrlC = Math.max(diffCol(l, 99, 100), diffCol(l, 201, 202));
  const entry = {
    seamCol: +diffCol(l, 0, S - 1).toFixed(4),
    ctrlCol: +ctrlC.toFixed(4),
    limitCol: +(ctrlC * 2 + 4).toFixed(4),
  };
  if (k === "fels_basis") {
    const ctrlR = Math.max(diffRow(l, 99, 100), diffRow(l, 201, 202));
    entry.seamRow = +diffRow(l, 0, S - 1).toFixed(4);
    entry.ctrlRow = +ctrlR.toFixed(4);
    entry.limitRow = +(ctrlR * 2 + 4).toFixed(4);
  }
  seam[k] = entry;
}

// ---------- G2 Palette-Schwerpunkte ----------
const rampHex = new Set([
  ...rocktex.ROCK_RAMP_BASIS, ...rocktex.ROCK_RAMP_MOSS, ...rocktex.ROCK_RAMP_FUSS,
]);
const palette = {};
for (const k of KINDS) {
  const d = tiles[k].data;
  const lums = [];
  let bMinusR = 0;
  let foreign = 0;
  const hist = new Map();
  for (let i = 0; i < S * S; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    lums.push((0.299 * r + 0.587 * g + 0.114 * b) / 255);
    bMinusR += b - r;
    const hex = (r << 16) | (g << 8) | b;
    if (!rampHex.has(hex)) foreign++;
    hist.set(hex, (hist.get(hex) ?? 0) + 1);
  }
  lums.sort((a, b) => a - b);
  const median = lums[lums.length >> 1];
  const top = [...hist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([hex, n]) => ({ hex: "#" + hex.toString(16).padStart(6, "0"), share: +(n / (S * S)).toFixed(3) }));
  palette[k] = {
    medianLum: +median.toFixed(4),
    band: [0.16, 0.34],
    bMinusR, // Definition wie Test/K1: bMinusR >= 0 (kühl/neutral)
    foreignColors: foreign,
    topColors: top,
  };
}

// ---------- G3 Schicht-Horizontalität ----------
const horiz = {};
for (const k of KINDS) {
  const l = lumArr(tiles[k].data);
  let crack = null;
  if (k === "fels_basis") {
    crack = new Uint8Array(S * S);
    rocktex.makeRockTextureData(k, SEED, { crack });
  }
  let sd = 0, sr = 0, n = 0;
  for (let y = 1; y < S - 1; y++) {
    for (let x = 1; x < S - 1; x++) {
      const i = y * S + x;
      if (crack && (crack[i] > 0 || crack[i + 1] > 0 || crack[i + S] > 0)) continue;
      sd += Math.abs(l[i + 1] - l[i]);
      sr += Math.abs(l[i + S] - l[i]);
      n++;
    }
  }
  const mdx = sd / n, mdy = sr / n;
  // zeilenweise Korrelation (info): Profil der Zeilen-Mittel vs. Spalten-Mittel
  const rowMeans = [], colMeans = [];
  for (let y = 0; y < S; y++) {
    let v = 0;
    for (let x = 0; x < S; x++) v += l[y * S + x];
    rowMeans.push(v / S);
  }
  for (let x = 0; x < S; x++) {
    let v = 0;
    for (let y = 0; y < S; y++) v += l[y * S + x];
    colMeans.push(v / S);
  }
  horiz[k] = {
    meanDx: +mdx.toFixed(5),
    meanDy: +mdy.toFixed(5),
    H: +((mdy - mdx) / (mdy + mdx)).toFixed(4),
    limit: k === "fels_basis" ? 0.2 : null,
    rowColProfileCorr: +pearson(rowMeans, colMeans).toFixed(4),
  };
}

// ---------- G4 Skalierung / G5 Determinismus ----------
const scaling = { px: S, tileM: rocktex.ROCK_TILE_M, texelPerM: S / rocktex.ROCK_TILE_M, minLeitfaden: 32 };
const determinism = {};
for (const k of KINDS) {
  const b = rocktex.makeRockTextureData(k, SEED);
  determinism[k] = Buffer.from(b.data).equals(Buffer.from(tiles[k].data)) ? "byteidentisch" : "ABWEICHUNG";
}

// ---------- Grenzen auswerten (KEINE Neujustierung: Limits stehen in K1) ----------
const gates = [
  { id: "G1_naht_basis", pass: seam.fels_basis.seamCol <= seam.fels_basis.limitCol && seam.fels_basis.seamRow <= seam.fels_basis.limitRow, messung: seam.fels_basis },
  { id: "G1_naht_krone_col", pass: seam.fels_krone.seamCol <= seam.fels_krone.limitCol, messung: seam.fels_krone },
  { id: "G1_naht_fuss_col", pass: seam.fels_fuss.seamCol <= seam.fels_fuss.limitCol, messung: seam.fels_fuss },
  ...KINDS.map((k) => ({ id: `G2_palette_${k}`, pass: palette[k].medianLum >= 0.16 && palette[k].medianLum <= 0.34 && palette[k].bMinusR >= 0 && palette[k].foreignColors === 0, messung: { medianLum: palette[k].medianLum, bMinusR: palette[k].bMinusR, foreignColors: palette[k].foreignColors } })),
  { id: "G3_horizontality_basis", pass: horiz.fels_basis.H >= 0.2, messung: horiz.fels_basis },
  { id: "G4_skalierung", pass: scaling.texelPerM === 128 && scaling.texelPerM >= scaling.minLeitfaden, messung: scaling },
  ...KINDS.map((k) => ({ id: `G5_determinismus_${k}`, pass: determinism[k] === "byteidentisch", messung: determinism[k] })),
];
const allPass = gates.every((g) => g.pass);

// ---------- Bilder: Kacheln + Wand-Preview ----------
mkdirSync(EV_DIR, { recursive: true });
for (const k of KINDS) {
  writePng(join(EV_DIR, `fels-${k}.png`), S, S, Buffer.from(tiles[k].data));
}
// Wand-Preview: 2 Spalten, Krone oben, 3× Basis, Fuß unten, 4-Stufen-Toon-Licht
const wallW = S * 2;
const wallH = S * 5;
const wall = new Uint8Array(wallW * wallH * 4);
const ink = PAL[0];
const rowTile = ["fels_krone", "fels_basis", "fels_basis", "fels_basis", "fels_fuss"];
for (let y = 0; y < wallH; y++) {
  const ty = y % S;
  const row = rowTile[Math.floor(y / S)];
  for (let x = 0; x < wallW; x++) {
    const tx = x % S;
    const si = (ty * S + tx) * 4;
    const di = (y * wallW + x) * 4;
    // 4-Stufen-Toon-Licht von links (Licht kommt aus der Feldmitte der Lane-Szene)
    const step = Math.min(3, Math.floor((x / wallW) * 4));
    const a = [0, 0.12, 0.26, 0.42][step];
    wall[di] = Math.round(tiles[row].data[si] * (1 - a) + ((ink >> 16) & 255) * a);
    wall[di + 1] = Math.round(tiles[row].data[si + 1] * (1 - a) + ((ink >> 8) & 255) * a);
    wall[di + 2] = Math.round(tiles[row].data[si + 2] * (1 - a) + (ink & 255) * a);
    wall[di + 3] = 255;
  }
}
writePng(join(EV_DIR, "fels-wand-preview.png"), wallW, wallH, Buffer.from(wall));

// ---------- Optional: Kontakt-Bogen (K5) ----------
if (shotsArg) {
  const dir = shotsArg.split("=")[1];
  mkdirSync(dir, { recursive: true });
  const f = 2; // ganzzahlig, nearest (Pixel-Grid)
  const panelW = S * f;
  const sheetW = panelW * 3 + 4;
  const sheetH = panelW + 4;
  const sheet = new Uint8Array(sheetW * sheetH * 4);
  for (let i = 0; i < sheetW * sheetH; i++) {
    sheet[i * 4] = (PAL[1] >> 16) & 255;
    sheet[i * 4 + 1] = (PAL[1] >> 8) & 255;
    sheet[i * 4 + 2] = PAL[1] & 255;
    sheet[i * 4 + 3] = 255;
  }
  const order = ["fels_basis", "fels_krone", "fels_fuss"];
  order.forEach((k, p) => {
    const up = upscaleNearest(tiles[k].data, S, S, f);
    for (let y = 0; y < panelW; y++) {
      for (let x = 0; x < panelW; x++) {
        const si = (y * panelW + x) * 4;
        const di = ((y + 2) * sheetW + (p * panelW + 2 + x)) * 4;
        sheet[di] = up.data[si]; sheet[di + 1] = up.data[si + 1];
        sheet[di + 2] = up.data[si + 2]; sheet[di + 3] = 255;
      }
    }
  });
  writePng(join(dir, "m11-fels-tex-kontaktbogen.png"), sheetW, sheetH, Buffer.from(sheet));
}

// ---------- JSON-Beleg ----------
const json = {
  script: "scripts/m11-fels-tex-probe.mjs",
  at: new Date().toISOString(),
  seed: SEED,
  grenzen: "docs/lanes/m11-worldgen-fels-tex-generator.md K1 (Commit 5bdda7a5, VOR der Messung fixiert)",
  seam, palette, horiz, scaling, determinism,
  gates,
  allPass,
  evidence: EV_DIR,
  bilder: KINDS.map((k) => `fels-${k}.png`).concat(["fels-wand-preview.png"]),
};
const outPath = outArg ? outArg.split("=")[1] : join(EV_DIR, "fels-tex-probe.json");
writeFileSync(outPath, JSON.stringify(json, null, 2));
console.log(JSON.stringify({ allPass, gates: gates.map((g) => `${g.pass ? "PASS" : "FAIL"} ${g.id}`), out: outPath }, null, 2));
process.exit(allPass ? 0 : 1);
