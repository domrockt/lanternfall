/**
 * scripts/m11-vignetten-probe.mjs — Lane m11-render3d-vignetten-platzierung (K1/K4).
 *
 * Headless-Feld-Render (Planview, top-down) der Worldgen-Requisiten-Platzierung
 * für Seed 1234 (= worldfield.ts / PROP_WORLDGEN_SEED). KEIN WebGL → kein flock,
 * kein Renderer-String (2D-Diagnostik, JSON nennt "renderer": "planview-2d").
 *
 * - before: Legacy-Streuung OHNE Vignetten (placeProps mit vignettes:false —
 *   vor K2 wird der 4. Parameter ignoriert und der Legacy-Pfad gelaufen).
 * - after:  placeProps-Default (Vignetten + freie Mitte + Dichte-Gradient).
 * - Overlay: before|after nebeneinander je Seed.
 *
 * Konsum-Nachweis (K4): src/render3d/propsGltf.ts importiert placeProps aus
 * src/worldgen/props.ts und ruft es OHNE Optionen → Vignetten fließen über den
 * bestehenden Datenfluss in den Renderer. KEIN Edit an propsGltf.ts/props.ts
 * (render3d) — Claim m11-render3d-props-nacht-tint wird respektiert.
 *
 * Aufruf: node scripts/m11-vignetten-probe.mjs [--mode before|after|both] [--seed 1234]
 *         [--out ~/games/.evidence/m11-render3d-vignetten-platzierung]
 * Exit 0 = PASS (after: Mitte frei, Dichte außen > innen, Caps hart eingehalten).
 */
import { createRequire } from "node:module";
import { deflateSync } from "node:zlib";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const MODE = arg("mode", "both");
const SEED = Number(arg("seed", 1234));
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-vignetten-platzierung")));
const TMP = join(homedir(), "tmp/m11-render3d-vignetten-platzierung");

const result = {
  script: "scripts/m11-vignetten-probe.mjs",
  at: new ISODate(),
  mode: MODE,
  seed: SEED,
  renderer: "planview-2d (kein WebGL, kein flock nötig)",
  errors: [],
  before: null,
  after: null,
  consumption: null,
  pass: false,
};
function ISODate() { return new Date().toISOString(); }

// ---------- TS → ESM-Bundle (rolldown, wie vite es nutzt) --------------------
async function bundleProps() {
  mkdirSync(TMP, { recursive: true });
  const root = process.cwd();
  const entry = join(TMP, `props-entry-${process.pid}.mjs`);
  writeFileSync(entry, [
    `export * from "${root}/src/worldgen/props.ts";`,
    `export { generateChunks, CELL_WALKABLE, CELL_WATER, CHUNK_SIZE } from "${root}/src/worldgen/terrain.ts";`,
    `export { MOOR_SET } from "${root}/assets/world/moor-set.ts";`,
    `export { RUINS_SET } from "${root}/assets/world/ruins-set.ts";`,
  ].join("\n"));
  const file = join(TMP, `props-bundle-${process.pid}.mjs`);
  const { rolldown } = await import("rolldown");
  const bundle = await rolldown({ input: entry, platform: "neutral" });
  const { output } = await bundle.generate({ format: "esm" });
  writeFileSync(file, output[0].code);
  return import(pathToFileURL(file).href);
}

// ---------- PNG-Writer (RGB, unkomprimierte Scanlines → zlib) ----------------
function crc32(buf) {
  let c, table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function writePNG(path, w, h, rgb) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bit, RGB
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  }
  const png = Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
  writeFileSync(path, png);
}

// ---------- Planview-Render --------------------------------------------------
const PX_PER_M = 4; // 96 m → 384 px
const COL = {
  walkable: [26, 24, 20],   // Torf dunkel
  water: [18, 30, 44],      // Teich
  blocked: [40, 38, 34],    // Klippe/Fels
  prop: [255, 168, 64],     // Streu-Prop (warm)
  vignette: [96, 224, 208], // Vignetten-Member (türkisAkzent)
  chapel: [240, 220, 120],  // Kapelle (seltener Orientierungspunkt)
  freeR: [120, 40, 40],     // Freie-Mitte-Kreis
  spawn: [255, 255, 255],
};
function renderPlanview(mod, field, setInstances, spawn, freeR) {
  const size = 96 * PX_PER_M;
  const img = new Uint8Array(size * size * 3);
  const set = (x, y, c) => {
    const i = (y * size + x) * 3;
    img[i] = c[0]; img[i + 1] = c[1]; img[i + 2] = c[2];
  };
  // Terrain
  for (const ch of field) {
    for (let ly = 0; ly < 32; ly++) {
      for (let lx = 0; lx < 32; lx++) {
        const cell = ch.mask[ly * 32 + lx];
        const c = cell === mod.CELL_WALKABLE ? COL.walkable : cell === mod.CELL_WATER ? COL.water : COL.blocked;
        for (let py = 0; py < PX_PER_M; py++) {
          for (let px = 0; px < PX_PER_M; px++) {
            set(ch.cx * 128 + lx * PX_PER_M + px, ch.cy * 128 + ly * PX_PER_M + py, c);
          }
        }
      }
    }
  }
  // Freie-Mitte-Kreis
  if (freeR > 0) {
    for (let a = 0; a < 360; a++) {
      const x = Math.round((spawn.x + Math.cos((a / 360) * 2 * Math.PI) * freeR) * PX_PER_M);
      const y = Math.round((spawn.y + Math.sin((a / 360) * 2 * Math.PI) * freeR) * PX_PER_M);
      if (x >= 0 && y >= 0 && x < size && y < size) set(x, y, COL.freeR);
    }
  }
  // Props (2×2 px)
  for (const inst of setInstances) {
    const c = inst.typeId.startsWith("ruin_chapel") || inst.typeId === "ruin_statue" || inst.typeId === "ruin_well"
      ? COL.chapel
      : inst.vignette ? COL.vignette : COL.prop;
    const x = Math.round(inst.x * PX_PER_M), y = Math.round(inst.y * PX_PER_M);
    for (let dy = -1; dy <= 0; dy++) for (let dx = -1; dx <= 0; dx++) {
      const px = x + dx, py = y + dy;
      if (px >= 0 && py >= 0 && px < size && py < size) set(px, py, c);
    }
  }
  // Spawn-Kreuz
  const sx = Math.round(spawn.x * PX_PER_M), sy = Math.round(spawn.y * PX_PER_M);
  for (let d = -4; d <= 4; d++) {
    if (sx + d >= 0 && sx + d < size) set(sx + d, sy, COL.spawn);
    if (sy + d >= 0 && sy + d < size) set(sx, sy + d, COL.spawn);
  }
  return img;
}

// ---------- Metrik -----------------------------------------------------------
function metrics(mod, field, set, instances, spawn) {
  const cellWalk = (wx, wy) => {
    const cx = Math.floor(wx / 32), cy = Math.floor(wy / 32);
    const ch = field.find((c) => c.cx === cx && c.cy === cy);
    if (!ch) return false;
    const lx = Math.floor(wx) - cx * 32, ly = Math.floor(wy) - cy * 32;
    return ch.mask[ly * 32 + lx] === mod.CELL_WALKABLE;
  };
  const perType = {};
  for (const i of instances) perType[i.typeId] = (perType[i.typeId] || 0) + 1;
  const perChunk = {};
  for (const i of instances) {
    const key = `${Math.floor(i.x / 32)},${Math.floor(i.y / 32)}`;
    perChunk[key] = (perChunk[key] || 0) + 1;
  }
  const ring = (r0, r1) => {
    const A = Math.PI * (r1 * r1 - r0 * r0);
    let n = 0;
    for (const i of instances) {
      const d = Math.hypot(i.x - spawn.x, i.y - spawn.y);
      if (d >= r0 && d < r1) n++;
    }
    // begehbare Fläche im Ring (Zellen, 1-m-Raster) — Wasser/Klippe tragen keine Props.
    let walk = 0;
    const lo = Math.max(0, Math.floor(spawn.x - r1)), hiX = Math.min(96, Math.ceil(spawn.x + r1));
    const loY = Math.max(0, Math.floor(spawn.y - r1)), hiY = Math.min(96, Math.ceil(spawn.y + r1));
    for (let my = loY; my < hiY; my++) {
      for (let mx = lo; mx < hiX; mx++) {
        const dd = Math.hypot(mx + 0.5 - spawn.x, my + 0.5 - spawn.y);
        if (dd >= r0 && dd < r1 && cellWalk(mx + 0.5, my + 0.5)) walk++;
      }
    }
    return {
      count: n,
      areaM2: Math.round(A),
      walkableM2: walk,
      perM2: +(n / A).toFixed(4),
      perWalkableM2: walk > 0 ? +(n / walk).toFixed(4) : 0,
    };
  };
  return {
    total: instances.length,
    perType,
    perChunk,
    maxPerChunk: Math.max(0, ...Object.values(perChunk)),
    freeMiddle_count0to10: ring(0, 10).count,
    ring10to20: ring(10, 20),
    ring30to40: ring(30, 40),
    vignetteMembers: instances.filter((i) => i.vignette).length,
  };
}

// ---------- Haupt ------------------------------------------------------------
const mod = await bundleProps();
const { generateChunks: genChunks, placeProps } = mod;
if (typeof placeProps !== "function" || typeof genChunks !== "function") {
  console.error("FEHLER: Bundle unvollständig", Object.keys(mod));
  process.exit(1);
}

mkdirSync(OUT, { recursive: true });

// Konsum-Nachweis (bestehender Datenfluss, kein Edit nötig)
const gltfSrc = readFileSync("src/render3d/propsGltf.ts", "utf8");
result.consumption = {
  propsGltfImportsPlaceProps: /import\s*\{[^}]*placeProps[^}]*\}\s*from\s*"\.\.\/worldgen\/props"/.test(gltfSrc),
  propsGltfCallsWithoutOpts: /placeProps\(FIELD,\s*PROP_WORLDGEN_SEED,\s*[A-Z_]+\)/.test(gltfSrc),
  note: "propsGltf.ts (Claim m11-render3d-props-nacht-tint) NICHT editiert — Vignetten fließen über den bestehenden 3-Argument-Aufruf.",
};

// Spawn = Feldmitte (worldfield.findWalkableAnchor ~ Mitte, Seed 1234)
const field = genChunks(0, 0, 3, 3, SEED);
const spawn = { x: 48, y: 48 };

const sets = [
  { name: "moor", set: mod.MOOR_SET },
  { name: "ruins", set: mod.RUINS_SET },
];

const run = (label, opts) => {
  const out = { label, sets: {} };
  let allMoor = [], allRuins = [];
  for (const { name, set } of sets) {
    const inst = placeProps(field, SEED, set, opts);
    out.sets[name] = metrics(mod, field, set, inst, spawn);
    if (name === "moor") allMoor = inst; else allRuins = inst;
  }
  out.png = join(OUT, `k1-planview-${label}.png`);
  const img = renderPlanview(mod, field, [...allMoor, ...allRuins], spawn, opts?.freeRadiusM ?? 0);
  writePNG(out.png, 96 * PX_PER_M, 96 * PX_PER_M, img);
  return out;
};

if (MODE === "before" || MODE === "both") {
  // 4. Parameter: vor K2 ignoriert (Legacy-Pfad), nach K2 explizit Legacy.
  result.before = run("before", { vignettes: false, freeRadiusM: 0, scatterGradient: false });
}
if (MODE === "after" || MODE === "both") {
  result.after = run("after", undefined);
}

// Overlay (before|after nebeneinander, 2 px Trenner)
if (result.before && result.after) {
  const size = 96 * PX_PER_M;
  const load = (p) => readFileSync(p);
  // einfaches Neulesen der PNGs vermeiden: Bilder noch im Speicher? → neu rendern wäre teuer;
  // stattdessen Overlay aus den zwei Einzeln-Dateien per Pixelkopie:
  const decode = (path) => {
    // kleiner PNG-Reader (nur eigene Ausgaben: 8-bit RGB, Filter 0, ein IDAT)
    const buf = load(path);
    let off = 8;
    let w = 0, h = 0, idat = [];
    while (off < buf.length) {
      const len = buf.readUInt32BE(off);
      const type = buf.toString("ascii", off + 4, off + 8);
      const data = buf.subarray(off + 8, off + 8 + len);
      if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); }
      if (type === "IDAT") idat.push(data);
      off += 12 + len;
    }
    const raw = require("node:zlib").inflateSync(Buffer.concat(idat));
    const rgb = new Uint8Array(w * h * 3);
    const stride = w * 3 + 1;
    for (let y = 0; y < h; y++) {
      if (raw[y * stride] !== 0) throw new Error("un erwarteter PNG-Filter");
      Buffer.from(raw.buffer, raw.byteOffset + y * stride + 1, w * 3).copy(rgb, y * w * 3);
    }
    return { w, h, rgb };
  };
  const a = decode(result.before.png);
  const b = decode(result.after.png);
  const W = a.w * 2 + 2, H = a.h;
  const ov = new Uint8Array(W * H * 3).fill(8);
  for (let y = 0; y < H; y++) {
    ov.set(a.rgb.subarray(y * a.w * 3, (y + 1) * a.w * 3), (y * W) * 3);
    ov.set(b.rgb.subarray(y * b.w * 3, (y + 1) * b.w * 3), (y * W + (a.w + 2)) * 3);
  }
  result.overlayPng = join(OUT, `k4-vorher-nachher-${SEED}.png`);
  writePNG(result.overlayPng, W, H, ov);
}

// ---------- PASS/FAIL (nur im after-Modus bewertet) ---------------------------
if (result.after) {
  const a = result.after;
  const moorFree = a.sets.moor.freeMiddle_count0to10;
  const ruinsFree = a.sets.ruins.freeMiddle_count0to10;
  const moorGrad = a.sets.moor.ring30to40.perWalkableM2 > a.sets.moor.ring10to20.perWalkableM2;
  const ruinsGrad = a.sets.ruins.ring30to40.perWalkableM2 > a.sets.ruins.ring10to20.perWalkableM2;
  const caps = a.sets.moor.maxPerChunk <= 128 && a.sets.ruins.maxPerChunk <= 128;
  result.checks = {
    freeMiddle: moorFree === 0 && ruinsFree === 0,
    densityOutsideGTInside: moorGrad && ruinsGrad,
    capHard: caps,
    moor: { freeMiddle: moorFree, gradOK: moorGrad },
    ruins: { freeMiddle: ruinsFree, gradOK: ruinsGrad },
  };
  result.pass = result.checks.freeMiddle && result.checks.densityOutsideGTInside && result.checks.capHard;
}

const jsonPath = join(OUT, MODE === "before" ? "k1-vorher.json" : MODE === "after" ? "k4-after.json" : "k4-both.json");
writeFileSync(jsonPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, checks: result.checks ?? null, before: result.before && { moor: result.before.sets.moor.total, ruins: result.before.sets.ruins.total }, after: result.after && { moor: result.after.sets.moor.total, ruins: result.after.sets.ruins.total }, overlay: result.overlayPng ?? null, json: jsonPath }, null, 2));
process.exit(result.after && !result.pass ? 1 : 0);
