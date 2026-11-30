#!/usr/bin/env node
// m11-fels-steinvariaet-probe.mjs — Lane m11-worldgen-fels-steinvariaet (K1/K4 Probe).
//
// Misst Steinform-Varietät im fels_fuss-Geröll (src/worldgen/rocktex.ts):
//   - Cluster-Basis = buildRockFussStones(seed) (deterministisch je Seed, identisch
//     zur fels-fuss-cluster-Lane)
//   - Leitstein-Kriterium (VOR der Messung fixiert, datengetrieben):
//       eckig   : Form-Exponent sq >= 3 (2 = reine Ellipse/Mooskissen)
//       größer  : ry >= 2 × Mooskissen-Median (Median der ry aller Nicht-Leitsteine
//                 desselben Clusters)
//     Leitstein = eckig UND größer. Zielmetrik K4: Anteil Cluster mit >= 1
//     Leitstein >= 60 %.
//   - Höhen-/Formvarianz je Cluster (Std der ry, Spannweite der sq) im JSON.
//   - Fuß-Nahshots: 2 Cluster-Crops, nearest 4× (Belege).
//
// Aufruf: node scripts/m11-fels-steinvariaet-probe.mjs [--seeds 118990,42,...]
//         [--out <json>] [--out=<json>] (beide Syntaxen, Lehre fuss-cluster-Lane)
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
function arg(name, def) {
  const i = process.argv.indexOf(name);
  if (i >= 0 && i + 1 < process.argv.length) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith(name + "="));
  return eq ? eq.slice(name.length + 1) : def;
}
const SEEDS = (arg("--seeds", "118990,42,7,1337,9001")).split(",").map(Number);
const EV_DIR = join(homedir(), "games/.evidence/m11-worldgen-fels-steinvariaet");

// node --experimental-strip-types löst KEINE extensionlosen relativen Imports auf
// (src/worldgen/rocktex.ts importiert "../palette"). Mini-Resolve-Loader nach
// ~/tmp (kein Repo-Rest) und Selbst-Spawn mit Loader.
if (process.env.FELS_SV_PROBE_INNER !== "1") {
  const loaderPath = join(homedir(), "tmp", "fels-steinvariaet-loader.mjs");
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
  ], { env: { ...process.env, FELS_SV_PROBE_INNER: "1" }, stdio: "inherit" });
  process.exit(r.status ?? 1);
}

const rocktex = await import(new URL("../src/worldgen/rocktex.ts", import.meta.url));
const S = rocktex.ROCK_TEX_PX;

const median = (arr) => {
  const a = Float64Array.from(arr).sort();
  return a.length ? a[a.length >> 1] : 0;
};
const std = (arr) => {
  if (arr.length < 2) return 0;
  const m = arr.reduce((x, y) => x + y, 0) / arr.length;
  return Math.sqrt(arr.reduce((acc, v) => acc + (v - m) * (v - m), 0) / arr.length);
};
/** Form-Exponent eines Steins (2 = Ellipse/Mooskissen, >= 3 = eckig). */
const sqOf = (st) => (st.sq ?? 2);

function measure(seed) {
  const clusters = rocktex.buildRockFussStones(seed);
  // Mooskissen-Median global je Seed (Basis für das "größer"-Kriterium).
  const allRy = clusters.flatMap((c) => c.stones.map((st) => st.ry));
  const moosMedianRy = median(allRy);
  const perCluster = clusters.map((c) => {
    const normal = c.stones.filter((st) => !(sqOf(st) >= 3));
    const nMedianRy = median(normal.map((st) => st.ry)) || moosMedianRy;
    const leits = c.stones.filter((st) => sqOf(st) >= 3 && st.ry >= 2 * nMedianRy);
    const rys = c.stones.map((st) => st.ry);
    const sqs = c.stones.map(sqOf);
    return {
      cx: +c.cx.toFixed(1), cy: +c.cy.toFixed(1),
      stones: c.stones.length,
      leitsteine: leits.length,
      maxRy: +Math.max(...rys).toFixed(2),
      medianRy: +nMedianRy.toFixed(2),
      ryStd: +std(rys).toFixed(3),
      sqSpan: [+Math.min(...sqs).toFixed(2), +Math.max(...sqs).toFixed(2)],
      leitDetail: leits.map((st) => ({ ry: +st.ry.toFixed(2), rx: +st.rx.toFixed(2), sq: st.sq ?? 2 })),
    };
  });
  const withLeit = perCluster.filter((c) => c.leitsteine >= 1).length;
  const ryStds = perCluster.map((c) => c.ryStd);
  return {
    seed,
    clusters: clusters.length,
    mooskissenMedianRy: +moosMedianRy.toFixed(3),
    clustersMitLeitstein: withLeit,
    anteilClusterMitLeitstein: +(withLeit / clusters.length).toFixed(3),
    hoehenVarianz: {
      meanRyStdProCluster: +(ryStds.reduce((a, b) => a + b, 0) / ryStds.length).toFixed(3),
      maxRy: +Math.max(...allRy).toFixed(2),
      minRy: +Math.min(...allRy).toFixed(2),
    },
    formVarianz: {
      anteilEckigeSteine: +((clusters.flatMap((c) => c.stones).filter((st) => sqOf(st) >= 3).length) / allRy.length).toFixed(3),
      sqMax: +Math.max(...clusters.flatMap((c) => c.stones).map(sqOf)).toFixed(2),
    },
    perCluster,
  };
}

const results = SEEDS.map(measure);
const anteile = results.map((r) => r.anteilClusterMitLeitstein);
const summary = {
  anteilClusterMitLeitsteinMean: +(anteile.reduce((a, b) => a + b, 0) / anteile.length).toFixed(3),
  anteileJeSeed: anteile,
  ziel: { anteilClusterMitLeitstein: ">= 0.60" },
  zielErfuellt: anteile.every((a) => a >= 0.6),
};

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
  ihdr[8] = 8; ihdr[9] = 6;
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

// ---------- Fuß-Nahshots: 2 Cluster, nearest 4× ----------
function nahshots(seed, tag) {
  const clusters = rocktex.buildRockFussStones(seed);
  // Kandidaten: die 2 Cluster mit den größten maxRy (nach dem Fix = Leitstein-
  // Träger; vor dem Fix = größte Mooskissen-Haufen).
  const ranked = clusters
    .map((c, i) => ({ i, c, maxRy: Math.max(...c.stones.map((st) => st.ry)) }))
    .sort((a, b) => b.maxRy - a.maxRy)
    .slice(0, 2);
  const d = rocktex.makeRockTextureData("fels_fuss", seed).data;
  const Z = 4; // nearest-Zoom
  const out = [];
  for (const { i, c } of ranked) {
    const m = 26; // Rand-Kontext px
    let x0 = (Math.floor(c.cx) - m + S) % S, x1 = (Math.floor(c.cx) + m) % S;
    const w = 2 * m;
    const y0 = Math.max(0, Math.floor(c.cy) - m), y1 = Math.min(S, Math.floor(c.cy) + m);
    const h = y1 - y0;
    const crop = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sx = (x0 + x) % S, si = ((y0 + y) * S + sx) * 4, di = (y * w + x) * 4;
        crop[di] = d[si]; crop[di + 1] = d[si + 1]; crop[di + 2] = d[si + 2]; crop[di + 3] = 255;
      }
    }
    const W = w * Z, H = h * Z;
    const up = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) {
      const sy = (y / Z) | 0;
      for (let x = 0; x < W; x++) {
        const sx = (x / Z) | 0, si = (sy * w + sx) * 4, di = (y * W + x) * 4;
        up[di] = crop[si]; up[di + 1] = crop[si + 1]; up[di + 2] = crop[si + 2]; up[di + 3] = 255;
      }
    }
    const path = join(EV_DIR, `fels-steinvariaet-${tag}-nahshot-cluster${i}-4x.png`);
    writePng(path, W, H, Buffer.from(up));
    out.push({ cluster: i, cx: +c.cx.toFixed(1), cy: +c.cy.toFixed(1), png: path });
  }
  return out;
}

mkdirSync(EV_DIR, { recursive: true });
const shots = nahshots(SEEDS[0], arg("--tag", "vorher"));

const json = {
  script: "scripts/m11-fels-steinvariaet-probe.mjs",
  at: new Date().toISOString(),
  what: arg("--what", "Steinform-Varietät im Fuß-Band (K1 Ist-Stand)"),
  leitsteinKriterium: { eckig: "sq >= 3 (2 = Ellipse)", groesser: "ry >= 2 × Mooskissen-Median des Clusters", leitstein: "eckig UND größer" },
  zielmetrik: { anteilClusterMitLeitstein: ">= 0.60" },
  summary,
  seeds: results,
  nahshots: shots,
  evidence: EV_DIR,
};
const outPath = arg("--out", join(EV_DIR, "fels-steinvariaet-vorher.json"));
writeFileSync(outPath, JSON.stringify(json, null, 2));
console.log(JSON.stringify({ summary, seeds: results.map((r) => ({ seed: r.seed, anteil: r.anteilClusterMitLeitstein, clusters: r.clusters, moosMedianRy: r.mooskissenMedianRy, maxRy: r.hoehenVarianz.maxRy })), out: outPath }, null, 2));
