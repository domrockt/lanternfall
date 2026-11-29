#!/usr/bin/env node
/**
 * m11-assets-mira-bind — Probe (K1/K2/K3): Mira-Albedo (R2-PASS) an den
 * v2-Renderpfad gebunden — Beleg aus dem Spiel, nicht vom Sheet.
 *
 * Muster: scripts/m11-render3d-hero-probe.mjs (vite dev + Route + PROBE_HTML
 * + Renderer-Pflicht: SwiftShader = ungültig) und scripts/m11-mira-figures-probe.mjs
 * (PNG-Decoder/Encoder, 56-px-Spielfenster-Downsample). Keine FPS-Messung → KEIN flock.
 *
 * Gebundener Pfad (SSOT dieser Lane, gepinnt in tests/mira-figures-bind.test.ts):
 *   public/v2/figures/mira/mira_albedo.png  +  mira.json  (px 278, 8 dirs × 8 frames)
 * Der Hero-Renderpfad (hero.ts bootHeroProbe) lädt `/hero-sheets/mira.png` — dieses
 * Probe serviert dort die GEBUNDENE Textur (Restpunkt-1-Patch enthalten). So sieht
 * der art-director genau das, was später im Spiel ankommt.
 *
 * Restpunkte der Retouch-Lane (docs/lanes/m11-assets-mira-albedo.md):
 *   1. row 6 f4–6, x87–106, y229–263: 187 Salmon-px (255,138,107) → Cream/Hellton
 *      wie row 7 f0 (lokale Nachbar-Majorität, deterministisch) — Patch im
 *      Bind-Kontext (--no-patch schaltet ihn aus für die Baseline).
 *   2. mira_normal.png spiegelt die Retouch nicht — im Pfad wirkungslos (Fake-
 *      Normale), dokumentiert; kein Patch hier.
 *   3. row 7 y200–208: 17 Salmon-px — legitime Ausnahme, wird NICHT angefasst.
 *
 * Ausgabe: ~/games/.evidence/m11-assets-mira-bind/ (probe.json, bound-sheet.png,
 * patch-row6-f4@4x.png, view-front/side@3x.png, 56px-sim@3x.png, sim-front.png,
 * sim-side.png). rc=0 nur bei grünen Asserts.
 *
 * Aufruf: node scripts/m11-mira-bind-probe.mjs [--no-patch] [--seconds 25] [--viewport 1280x720]
 */
import { createServer } from "vite";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import zlib from "node:zlib";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const PATCH = !process.argv.includes("--no-patch");
const SECONDS = Number(arg("seconds", "25"));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);

const BOUND_DIR = resolve("public/v2/figures/mira");
const ALBEDO = join(BOUND_DIR, "mira_albedo.png");
const LAYOUT = join(BOUND_DIR, "mira.json");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-assets-mira-bind");
const log = (m) => console.log(`[m11-mira-bind] ${m}`);

// --- Minimaler PNG-Decoder/Encoder (8-bit RGB/RGBA, Filter 0-4) — wie mira-figures-probe. ---
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("kein PNG");
  let pos = 8, w = 0, h = 0, colorType = 0, idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      if (data[8] !== 8) throw new Error(`bit depth ${data[8]} nicht unterstützt`);
      colorType = data[9];
      if (colorType !== 2 && colorType !== 6) throw new Error(`color type ${colorType} nicht unterstützt`);
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  const ch = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? line[x - ch] : 0;
      const b = prev[x];
      const c = x >= ch ? prev[x - ch] : 0;
      let v = line[x];
      if (f === 1) v = (v + a) & 255;
      else if (f === 2) v = (v + b) & 255;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      line[x] = v;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, s = x * ch;
      out[o] = line[s]; out[o + 1] = line[s + 1]; out[o + 2] = line[s + 2];
      out[o + 3] = ch === 4 ? line[s + 3] : 255;
    }
    prev = line;
  }
  return { w, h, rgba: out };
}
function crc32(buf) {
  const t = (crc32.table ??= new Int32Array(
    Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; }),
  ));
  let c = -1;
  for (const b of buf) c = t[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const chunk = (type, data) => {
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0); out.write(type, 4, "ascii");
    data.copy(out, 8); out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// --- Bind-Pfad-Vertrag (SSOT, gespiegelt von src/render3d/billboards.ts — synchron halten) ---
export const MIRA_BOOT_PATCH = {
  row: 6, frames: [4, 5, 6], x0: 87, x1: 106, y0: 229, y1: 263,
  salmon: [255, 138, 107], fallback: [122, 51, 26],
};
const SALMON = (r, g, b) => r === 255 && g === 138 && b === 107;

/** Restpunkt 1: Salmon im Patch-Fenster → häufigste nicht-Salmon-Nachbarfarbe
 * (8-Nachbarn, deterministisch, ≤ 16 Pässe; Alpha unverändert). Rückgabe: geänderte px. */
function patchMiraBootSalmon(img, cell = 278) {
  const { w, rgba } = img;
  const R = MIRA_BOOT_PATCH;
  const idx = (x, y) => (y * w + x) * 4;
  const isSalmon = (x, y) => {
    const i = idx(x, y);
    return rgba[i + 3] > 127 && SALMON(rgba[i], rgba[i + 1], rgba[i + 2]);
  };
  let open = [];
  for (const f of R.frames) {
    for (let y = R.y0; y <= R.y1; y++) {
      for (let x = R.x0; x <= R.x1; x++) {
        const cx = f * cell + x, cy = R.row * cell + y;
        if (isSalmon(cx, cy)) open.push([cx, cy]);
      }
    }
  }
  let changed = 0;
  for (let pass = 0; pass < 16 && open.length > 0; pass++) {
    const still = [];
    for (const [x, y] of open) {
      const from = {};
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= img.h) continue;
          const i = idx(nx, ny);
          if (rgba[i + 3] <= 127 || SALMON(rgba[i], rgba[i + 1], rgba[i + 2])) continue;
          const key = `${rgba[i]},${rgba[i + 1]},${rgba[i + 2]}`;
          from[key] = (from[key] ?? 0) + 1;
        }
      }
      const best = Object.entries(from).sort((a, b) => b[1] - a[1])[0];
      if (!best) { still.push([x, y]); continue; }
      const [r, g, b] = best[0].split(",").map(Number);
      const i = idx(x, y);
      rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b;
      changed++;
    }
    open = still;
  }
  if (open.length > 0) throw new Error(`patch unvollständig: ${open.length} Salmon-px ohne Nachbarn`);
  return changed;
}

function countSalmonInRegion(img, cell, row, frames, x0, x1, y0, y1) {
  const { w, rgba } = img;
  let n = 0;
  for (const f of frames) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = ((row * cell + y) * w + f * cell + x) * 4;
        if (rgba[i + 3] > 127 && SALMON(rgba[i], rgba[i + 1], rgba[i + 2])) n++;
      }
    }
  }
  return n;
}

// --- Sheet-Belegbilder (Kontakt, 56-px-Spielfenster — wie mira-figures-probe) ---
function frameOf(img, cell, row, col) {
  const out = Buffer.alloc(cell * cell * 4);
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      const s = ((row * cell + y) * img.w + col * cell + x) * 4, d = (y * cell + x) * 4;
      out[d] = img.rgba[s]; out[d + 1] = img.rgba[s + 1]; out[d + 2] = img.rgba[s + 2]; out[d + 3] = img.rgba[s + 3];
    }
  }
  return { w: cell, h: cell, rgba: out };
}
function upscale(img, f) {
  const out = Buffer.alloc(img.w * f * img.h * f * 4);
  for (let y = 0; y < img.h * f; y++) {
    for (let x = 0; x < img.w * f; x++) {
      const s = ((y / f | 0) * img.w + (x / f | 0)) * 4, d = (y * img.w * f + x) * 4;
      out[d] = img.rgba[s]; out[d + 1] = img.rgba[s + 1]; out[d + 2] = img.rgba[s + 2]; out[d + 3] = img.rgba[s + 3];
    }
  }
  return { w: img.w * f, h: img.h * f, rgba: out };
}
function downscaleNearestToHeight(img, targetH) {
  const f = img.h / targetH;
  const w = Math.round(img.w / f), out = Buffer.alloc(w * targetH * 4);
  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < w; x++) {
      const s = ((y * f | 0) * img.w + (x * f | 0)) * 4, d = (y * w + x) * 4;
      out[d] = img.rgba[s]; out[d + 1] = img.rgba[s + 1]; out[d + 2] = img.rgba[s + 2]; out[d + 3] = img.rgba[s + 3];
    }
  }
  return { w, h: targetH, rgba: out };
}
function strip(cells, gap = 12, bg = 190) {
  const H = cells[0].h;
  const W = cells.reduce((a, c) => a + c.w + gap, gap);
  const canvas = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) { canvas[i * 4] = bg; canvas[i * 4 + 1] = bg; canvas[i * 4 + 2] = bg; canvas[i * 4 + 3] = 255; }
  let x = gap;
  for (const c of cells) {
    for (let yy = 0; yy < c.h; yy++) {
      for (let xx = 0; xx < c.w; xx++) {
        const d = (yy * W + x + xx) * 4, s = (yy * c.w + xx) * 4;
        canvas[d] = c.rgba[s]; canvas[d + 1] = c.rgba[s + 1]; canvas[d + 2] = c.rgba[s + 2];
      }
    }
    x += c.w + gap;
  }
  return { w: W, h: H, rgba: canvas };
}

// ---------------------------------------------------------------------------
const result = {
  script: "scripts/m11-mira-bind-probe.mjs",
  at: new Date().toISOString(),
  patch: PATCH,
  boundPath: { albedo: "/v2/figures/mira/mira_albedo.png", layout: "/v2/figures/mira/mira.json" },
  md5Raw: null,
  layout: null,
  sheet: null,
  salmon: { before: null, after: null, patched: 0, row7Exception: null },
  rendererString: null,
  rendererValid: null,
  hero: { loaded: null, failed: null, sheetInfo: null, rowsSeen: null },
  shots: [],
  errors: [],
  pass: false,
};

for (const p of [ALBEDO, LAYOUT]) {
  if (!existsSync(p)) { console.error(`FEHLER: gebundene Datei fehlt: ${p}`); process.exit(1); }
}
const md5 = createHash("md5").update(readFileSync(ALBEDO)).digest("hex");
result.md5Raw = md5;
const layout = JSON.parse(readFileSync(LAYOUT, "utf8"));
result.layout = layout;
const cell = layout.px;
const img = decodePng(readFileSync(ALBEDO));
result.sheet = { w: img.w, h: img.h, cell };
if ((layout.directions ?? layout.dirs) !== 8 || layout.frames !== 8) { console.error("FEHLER: layout ≠ 8×8"); process.exit(1); }
if (img.w !== cell * 8 || img.h !== cell * 8) { console.error(`FEHLER: Sheet ${img.w}x${img.h} ≠ 8×${cell}`); process.exit(1); }

// Restpunkte-Zensus (Baseline bzw. Patch-Wirkung)
const R = MIRA_BOOT_PATCH;
result.salmon.before = countSalmonInRegion(img, cell, R.row, R.frames, R.x0, R.x1, R.y0, R.y1);
result.salmon.row7Exception = countSalmonInRegion(img, cell, 7, [0, 1, 2, 3, 4, 5, 6, 7], 0, cell - 1, 200, 208);
if (PATCH) {
  result.salmon.patched = patchMiraBootSalmon(img, cell);
  result.salmon.after = countSalmonInRegion(img, cell, R.row, R.frames, R.x0, R.x1, R.y0, R.y1);
  if (result.salmon.after !== 0) { console.error("FEHLER: Salmon-Rest nach Patch ≠ 0"); process.exit(1); }
} else {
  result.salmon.after = result.salmon.before;
}

mkdirSync(EVIDENCE, { recursive: true });
const save = (name, im) => {
  const p = join(EVIDENCE, name);
  writeFileSync(p, encodePng(im.w, im.h, im.rgba));
  result.shots.push(name);
  log(`shot ${p}`);
};
// gebundene Textur 1:1 + Patch-Crop row6 f4 (Fenster + 8 px Rand) @4x
save("bound-sheet.png", img);
{
  const pad = 8;
  const crop = { w: (R.x1 - R.x0 + 1 + 2 * pad), h: (R.y1 - R.y0 + 1 + 2 * pad), rgba: Buffer.alloc(((R.x1 - R.x0 + 1 + 2 * pad) ** 2) * 4) };
  for (let y = 0; y < crop.h; y++) {
    for (let x = 0; x < crop.w; x++) {
      const sx = R.frames[0] * cell + R.x0 - pad + x, sy = R.row * cell + R.y0 - pad + y;
      const s = (sy * img.w + sx) * 4, d = (y * crop.w + x) * 4;
      crop.rgba[d] = img.rgba[s]; crop.rgba[d + 1] = img.rgba[s + 1]; crop.rgba[d + 2] = img.rgba[s + 2]; crop.rgba[d + 3] = img.rgba[s + 3];
    }
  }
  save("patch-row6-f4@4x.png", upscale(crop, 4));
}
// View front/side @3x + 56-px-Spielfenster (front/diag/side/back) @3x — aus der GEBUNDENEN Textur
save("view-front@3x.png", upscale(frameOf(img, cell, 0, 0), 3));
save("view-side@3x.png", upscale(frameOf(img, cell, 2, 0), 3));
save("56px-sim@3x.png", strip([[0, "front"], [1, "diag"], [2, "side"], [4, "back"]].map(([row]) =>
  upscale(downscaleNearestToHeight(frameOf(img, cell, row, 0), 56), 3))));

// --- In-Game-Beleg: echte Renderkette (bootHeroProbe, ?hero=mira) ---
const sheetBytes = encodePng(img.w, img.h, img.rgba); // gebundene (gepatchte) Textur
const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import { bootHeroProbe } from "/src/render3d/hero.ts";
bootHeroProbe();
</script></body></html>`;

const server = await createServer({
  root: process.cwd(),
  server: { port: 0, strictPort: false, host: "127.0.0.1" },
  logLevel: "silent",
});
await server.listen();
const port = server.config.server.port ?? server.httpServer?.address()?.port;
log(`vite dev auf 127.0.0.1:${port}`);

const browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
try {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await ctx.newPage();
  // BINDUNG: der Hero-Pfad fragt /hero-sheets/mira.png — serviert wird die gebundene
  // (gepatchte) Textur aus public/v2/figures/mira/. Kael wird nicht geladen (?hero=mira).
  await ctx.route("**/hero-sheets/mira.png", (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: sheetBytes }));
  await ctx.route("**/src/render3d/index.html*", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }));
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });

  await page.goto(`http://127.0.0.1:${port}/src/render3d/index.html?hero=mira`, { waitUntil: "load" });
  const ready = await page.evaluate(() => window.__lf3dHero.heroReady);
  result.hero.loaded = ready.loaded;
  result.hero.failed = ready.failed;
  if (!ready.loaded.includes("mira") || ready.failed.length > 0) {
    console.error(`FEHLER: Hero nicht gebunden: ${JSON.stringify(ready)}`);
    process.exit(1);
  }
  const info = await page.evaluate(() => {
    const h = window.__lf3dHero.activeHero();
    return h ? { id: h.id, cellPx: h.sheet.cellPx, cols: h.sheet.cols, rows: h.sheet.rows, w: h.sheet.img.w, h: h.sheet.img.h } : null;
  });
  result.hero.sheetInfo = info;
  if (!info || info.cellPx !== 278 || info.w !== 2224) {
    console.error(`FEHLER: gebundenes Sheet ≠ 278-px-Vertrag: ${JSON.stringify(info)}`);
    process.exit(1);
  }
  result.rendererString = await page.evaluate(() => window.__lf3dHero.rendererString);
  result.rendererValid = result.rendererString !== "unknown" &&
    !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) {
    console.error(`FEHLER: ungültiger Renderer: ${result.rendererString}`);
    process.exit(1);
  }

  // Front/Side-Momente des Bind-Bots abwarten und je einen Sim-Shot aufnehmen.
  const deadline = Date.now() + SECONDS * 1000;
  const rowsSeen = new Set();
  let gotFront = false, gotSide = false;
  while (Date.now() < deadline && !(gotFront && gotSide)) {
    await page.waitForTimeout(300);
    const st = await page.evaluate(() => window.__lf3dHero.heroState());
    rowsSeen.add(st.row);
    if (!gotFront && st.row === 0 && st.moving) {
      gotFront = true;
      await page.screenshot({ path: join(EVIDENCE, "sim-front.png") });
      result.shots.push("sim-front.png");
      log("Sim-Shot front (row 0)");
    }
    if (!gotSide && (st.row === 2 || st.row === 6) && st.moving) {
      gotSide = true;
      await page.screenshot({ path: join(EVIDENCE, "sim-side.png") });
      result.shots.push("sim-side.png");
      log(`Sim-Shot side (row ${st.row})`);
    }
  }
  result.hero.rowsSeen = [...rowsSeen].sort();
  if (!(gotFront && gotSide)) {
    console.error(`FEHLER: kein Front/Side-Moment in ${SECONDS}s (rows: ${result.hero.rowsSeen})`);
    process.exit(1);
  }
  result.pass = result.errors.length === 0;
} finally {
  await browser.close();
  await server.close();
}

writeFileSync(join(EVIDENCE, "probe.json"), JSON.stringify(result, null, 2));
log(`OK: rc=0 — gebundene Textur (${PATCH ? "gepatcht" : "roh"}) + ${result.shots.length} Belege in ${EVIDENCE}`);
process.exit(result.pass ? 0 : 1);
