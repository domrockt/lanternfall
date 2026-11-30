#!/usr/bin/env node
// m11-fels-fuss-probe.mjs — Lane m11-worldgen-fels-fuss-geroell (K1/K2 Probe).
//
// Misst den fels_fuss-Geröll-Ausstoß von src/worldgen/rocktex.ts:
//   - Connected Components (4-Nachbarn, horizontaler Wrap) der rubble-Maske
//     (debug-Kanal, deterministisch je Seed)
//   - Kennzahlen je Seed-Batch: Cluster-Zahl, Steine (= Stamps), Größe je
//     Cluster, Anteil Einzel-/Mini-Komponenten ("Einzel-Pixelstreuung")
//   - Zielmetrik für K2: Cluster-Zentren 40–50, Steine je Cluster 3–6
//
// Bilder (Belege → ~/games/.evidence/m11-worldgen-fels-fuss-geroell/):
//   - fels-fuss-band.png        Fuß-Band der Kachel (1× Daten-Crop)
//   - fels-fuss-band-2x.png     2× nearest
//   - Kontaktbogen-Crop (Fuß-Panel aus shots/abnahme/m11-fels-tex-kontaktbogen.png)
//
// Aufruf: node scripts/m11-fels-fuss-probe.mjs [--seeds 118990,42,7] [--out <json>]
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : def;
}
const SEEDS = (arg("--seeds", "118990,42,7,1337,9001")).split(",").map(Number);

// node --experimental-strip-types löst KEINE extensionlosen relativen Imports auf
// (src/worldgen/rocktex.ts importiert "../palette"). Mini-Resolve-Loader nach
// ~/tmp (kein Repo-Rest) und Selbst-Spawn mit Loader.
if (process.env.FELS_FUSS_PROBE_INNER !== "1") {
  const loaderPath = join(homedir(), "tmp", "fels-fuss-loader.mjs");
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
  ], { env: { ...process.env, FELS_FUSS_PROBE_INNER: "1" }, stdio: "inherit" });
  process.exit(r.status ?? 1);
}

const rocktex = await import(new URL("../src/worldgen/rocktex.ts", import.meta.url));
const { PAL } = await import(new URL("../src/palette.ts", import.meta.url));

const S = rocktex.ROCK_TEX_PX;
const EV_DIR = join(homedir(), "games/.evidence/m11-worldgen-fels-fuss-geroell");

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
  writeFileSync(path, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0)),
  ]));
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
  for (let i = 0; i < buf.length; i++) c = (c ^ buf[i]) & 0xff ? ((c >>> 8) ^ crcTable[(c ^ buf[i]) & 0xff]) : (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------- Cluster-Analyse: Connected Components auf der rubble-Maske ----------
// 4-Nachbarn, horizontaler Wrap (die Stamps wrappen horizontal, G1).
function components(rubble) {
  const label = new Int32Array(S * S).fill(-1);
  const comps = [];
  const idxOf = (x, y) => y * S + ((x % S) + S) % S;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      if (!rubble[i] || label[i] >= 0) continue;
      const id = comps.length;
      let size = 0;
      const stack = [i];
      label[i] = id;
      while (stack.length) {
        const j = stack.pop();
        size++;
        const jx = j % S, jy = (j / S) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = jx + dx, ny = jy + dy;
          if (ny < 0 || ny >= S) continue;
          const k = idxOf(nx, ny);
          if (rubble[k] && label[k] < 0) { label[k] = id; stack.push(k); }
        }
      }
      comps.push(size);
    }
  }
  return comps;
}

// ---------- Messung je Seed ----------
function measure(seed) {
  const rubble = new Uint8Array(S * S);
  rocktex.makeRockTextureData("fels_fuss", seed, { rubble });
  const comps = components(rubble);
  comps.sort((a, b) => b - a);
  const singles = comps.filter((c) => c <= 2).length;
  return {
    seed,
    stoneStamps: 190, // konstant in buildStones (Stamps, vor Masken-Überlappung)
    components: comps.length,
    largest: comps[0] ?? 0,
    smallest: comps[comps.length - 1] ?? 0,
    singlesLE2px: singles,
    singleShare: +(singles / comps.length).toFixed(3),
    rubblePixels: comps.reduce((a, b) => a + b, 0),
    sizesTop10: comps.slice(0, 10),
  };
}

const results = SEEDS.map(measure);

// Zielmetrik K2 (VOR dem Tuning fixiert): Cluster 40–50, Steine je Cluster 3–6.
// Band-Check über alle Seeds (Ausstoß deterministisch je Seed).
const inBand = results.map((r) => r.components >= 40 && r.components <= 50);
const perCluster = results.map((r) => 190 / r.components);

// ---------- Bilder (erster Seed = Vorher-Beleg) ----------
mkdirSync(EV_DIR, { recursive: true });
{
  const seed = SEEDS[0];
  const d = rocktex.makeRockTextureData("fels_fuss", seed).data;
  // Fuß-Band: unterer Bereich der Kachel (ROCK_FUSS_M + etwas Kontext)
  const bandH = Math.min(S, rocktex.ROCK_FUSS_M + 48);
  const band = new Uint8Array(S * bandH * 4);
  for (let y = 0; y < bandH; y++) {
    const sy = S - bandH + y;
    for (let x = 0; x < S; x++) {
      const si = (sy * S + x) * 4, di = (y * S + x) * 4;
      band[di] = d[si]; band[di + 1] = d[si + 1]; band[di + 2] = d[si + 2]; band[di + 3] = 255;
    }
  }
  writePng(join(EV_DIR, "fels-fuss-band.png"), S, bandH, Buffer.from(band));
  // 2× nearest
  const f = 2, W = S * f, H = bandH * f;
  const up = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = (y / f) | 0;
    for (let x = 0; x < W; x++) {
      const sx = (x / f) | 0, si = (sy * S + sx) * 4, di = (y * W + x) * 4;
      up[di] = band[si]; up[di + 1] = band[si + 1]; up[di + 2] = band[si + 2]; up[di + 3] = 255;
    }
  }
  writePng(join(EV_DIR, "fels-fuss-band-2x.png"), W, H, Buffer.from(up));
}

// Kontaktbogen-Crop (Fuß-Panel, rechts) — nur wenn der Bogen existiert
const bowPath = join(HERE, "../shots/abnahme/m11-fels-tex-kontaktbogen.png");
let bowCrop = null;
if (existsSync(bowPath)) {
  const { execFileSync } = await import("node:child_process");
  const out = join(EV_DIR, "m11-fels-tex-kontaktbogen-fuss-crop.png");
  // Bogen: 3 Panels à 1024 px + 4 px Rand; Fuß = Panel 3 → x ab ~2052
  execFileSync("convert", [bowPath, "-crop", "1024x1024+2052+2", "-filter", "point", "-resize", "200%", out]);
  bowCrop = out;
}

const json = {
  script: "scripts/m11-fels-fuss-probe.mjs",
  at: new Date().toISOString(),
  what: "Ist-Zustand buildStones (fels_fuss, 190 Einzel-Stamps) VOR Cluster-Umbau (K1)",
  zielmetrik: { clusters: [40, 50], stonesPerCluster: [3, 6] },
  seeds: results,
  zielmetrikCheck: { inBand, avgStonesPerCluster: perCluster.map((v) => +v.toFixed(1)) },
  evidence: EV_DIR,
  bilder: ["fels-fuss-band.png", "fels-fuss-band-2x.png", bowCrop].filter(Boolean),
};
const outPath = arg("--out", join(EV_DIR, "fels-fuss-vorher.json"));
writeFileSync(outPath, JSON.stringify(json, null, 2));
console.log(JSON.stringify(json, null, 2));
