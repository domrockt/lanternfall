#!/usr/bin/env node
/**
 * m11-render3d-hero-salmon-bind — Probe (K1 Vorher / K4 Nachher): Der
 * Spiel-Lade-Pfad (loadHeroSheetFromUrl über FIGURE_SHEET_SOURCES, hero.ts)
 * liefert die Mira-Albedo — WIRD der Restpunkt-1-Patch (187 Salmon-px
 * Stiefelspitze, patchMiraBootSalmon) dabei angewendet?
 *
 * Muster: scripts/m11-hero-figures-bind-probe.mjs (vite dev + bootHeroProbe +
 * Renderer-Pflicht: SwiftShader = ungültig, KEINE Route-Interception — das
 * Sheet muss aus public/ über die SSOT-URL kommen). Keine FPS-Messung →
 * KEIN flock.
 *
 * Zensus: Salmon (255,138,107) im Patch-Fenster row 6 f4–6 (x87–106, y229–263)
 * und die legitime row-7-Ausnahme (17 px) — gelesen aus DEM TATSÄCHLICH
 * GELADENEN Sheet (activeHero().sheet.img, d. h. nach loadHeroSheetFromUrl),
 * nicht aus der Datei. Zusätzlich Crop row6 f4 @4x als Sichtbeleg.
 *
 * Aufruf: node scripts/m11-hero-salmon-bind-probe.mjs [--expect-rest N]
 *   --expect-rest N  Akzeptanzgrenze: Salmon-Rest im Fenster muss exakt N sein
 *                    (K1 Vorher: 187 ungepatcht, K4 Nachher: 0 gepatcht).
 * Ausgabe: ~/games/.evidence/m11-render3d-hero-salmon-bind/probe-<phase>.json
 *   (phase = "before" ohne --expect-rest, sonst "after"), Crop-PNG daneben.
 * rc=0 nur bei allen grünen Asserts.
 */
import { createServer } from "vite";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import zlib from "node:zlib";

const ALBEDO_URL = "/v2/figures/mira/mira_albedo.png";
const EVIDENCE = join(homedir(), "games/.evidence/m11-render3d-hero-salmon-bind");
const log = (m) => console.log(`[m11-hero-salmon-bind] ${m}`);

const expectIdx = process.argv.indexOf("--expect-rest");
const EXPECT_REST = expectIdx >= 0 ? Number(process.argv[expectIdx + 1]) : null;
const PHASE = EXPECT_REST === 0 ? "after" : "before";

// Patch-Fenster — SPIEGEL von MIRA_BOOT_PATCH (src/render3d/billboards.ts und
// scripts/m11-mira-bind-probe.mjs — synchron halten).
const R = { row: 6, frames: [4, 5, 6], x0: 87, x1: 106, y0: 229, y1: 263, salmon: [255, 138, 107] };

const result = {
  script: "scripts/m11-hero-salmon-bind-probe.mjs",
  phase: PHASE,
  expectRest: EXPECT_REST,
  at: new Date().toISOString(),
  loadPath: { file: "src/render3d/hero.ts", fn: "loadHeroSheetFromUrl", via: "FIGURE_SHEET_SOURCES (billboards.ts)" },
  rendererString: null,
  rendererValid: null,
  hero: { loaded: null, failed: null, sheetInfo: null, albedoRequests: [], hardcodeRequests: [] },
  salmon: { windowExact: null, windowNear2: null, row7Exception: null, expectMet: null },
  shots: [],
  errors: [],
  pass: false,
};

// --- Minimaler PNG-Encoder (8-bit RGBA, Filter 0) — wie m11-mira-bind-probe. ---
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
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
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
function upscale(img, f) {
  const out = new Uint8ClampedArray(img.w * f * img.h * f * 4);
  for (let y = 0; y < img.h * f; y++) {
    for (let x = 0; x < img.w * f; x++) {
      const s = ((y / f | 0) * img.w + (x / f | 0)) * 4, d = (y * img.w * f + x) * 4;
      for (let c = 0; c < 4; c++) out[d + c] = img.rgba[s + c];
    }
  }
  return { w: img.w * f, h: img.h * f, rgba: out };
}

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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  // KEINE Sheet-Route-Interception: das Sheet kommt aus public/ über die
  // SSOT-URL — genau der Pfad, dessen Patch-Verhalten belegt werden soll.
  await ctx.route("**/src/render3d/index.html*", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }));
  page.on("request", (r) => {
    if (r.url().includes(ALBEDO_URL)) result.hero.albedoRequests.push(r.url());
    if (r.url().includes("/hero-sheets/")) result.hero.hardcodeRequests.push(r.url());
  });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });

  await page.goto(`http://127.0.0.1:${port}/src/render3d/index.html?hero=mira`, { waitUntil: "load" });
  const ready = await page.evaluate(() => window.__lf3dHero.heroReady);
  result.hero.loaded = ready.loaded;
  result.hero.failed = ready.failed;
  if (!ready.loaded.includes("mira") || ready.failed.length > 0) {
    console.error(`FEHLER: Hero nicht geladen: ${JSON.stringify(ready)}`);
    process.exit(1);
  }
  if (result.hero.albedoRequests.length === 0) {
    console.error(`FEHLER: keine Anfrage auf SSOT-URL ${ALBEDO_URL}`);
    process.exit(1);
  }
  if (result.hero.hardcodeRequests.length > 0) {
    console.error(`FEHLER: Hardcode-Route wurde angefragt: ${JSON.stringify(result.hero.hardcodeRequests)}`);
    process.exit(1);
  }
  log(`Quelle verzeichnet: ${result.hero.albedoRequests[0]}`);

  const info = await page.evaluate(() => {
    const h = window.__lf3dHero.activeHero();
    return h ? { id: h.id, cellPx: h.sheet.cellPx, w: h.sheet.img.w, h: h.sheet.img.h } : null;
  });
  result.hero.sheetInfo = info;
  if (!info || info.cellPx !== 278 || info.w !== 2224) {
    console.error(`FEHLER: gebundenes Sheet ≠ 278-px-Vertrag: ${JSON.stringify(info)}`);
    process.exit(1);
  }

  // Salmon-Zensus AUS DEM GELADENEN Sheet (nach loadHeroSheetFromUrl):
  // exakt (255,138,107) + Toleranz-Variante ±2/kanal als Diagnose, und die
  // legitime row-7-Ausnahme (Erwartung 17, muss vom Patch unberührt bleiben).
  result.salmon = await page.evaluate((R) => {
    const h = window.__lf3dHero.activeHero();
    const img = h.sheet.img, cell = h.sheet.cellPx;
    const isSal = (x, y, tol) => {
      const i = (y * img.w + x) * 4;
      if (img.data[i + 3] <= 127) return false;
      const d = Math.max(Math.abs(img.data[i] - R.salmon[0]), Math.abs(img.data[i + 1] - R.salmon[1]),
        Math.abs(img.data[i + 2] - R.salmon[2]));
      return tol === 0 ? d === 0 : d <= tol;
    };
    const count = (row, frames, x0, x1, y0, y1, tol) => {
      let n = 0;
      for (const f of frames) {
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (isSal(f * cell + x, row * cell + y, tol)) n++;
      }
      return n;
    };
    // Crop row6 f4 (Fenster + 8 px Rand) für den Sichtbeleg.
    const pad = 8;
    const cw = R.x1 - R.x0 + 1 + 2 * pad, ch = R.y1 - R.y0 + 1 + 2 * pad;
    const crop = new Uint8ClampedArray(cw * ch * 4);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const s = (((R.row * cell) + R.y0 - pad + y) * img.w + R.frames[0] * cell + R.x0 - pad + x) * 4;
        const d = (y * cw + x) * 4;
        for (let c = 0; c < 4; c++) crop[d + c] = img.data[s + c];
      }
    }
    return {
      windowExact: count(R.row, R.frames, R.x0, R.x1, R.y0, R.y1, 0),
      windowNear2: count(R.row, R.frames, R.x0, R.x1, R.y0, R.y1, 2),
      row7Exception: count(7, [0, 1, 2, 3, 4, 5, 6, 7], 0, cell - 1, 200, 208, 0),
      crop: { w: cw, h: ch, rgba: Array.from(crop) },
    };
  }, R);
  result.salmon.expectMet = EXPECT_REST === null || result.salmon.windowExact === EXPECT_REST;
  log(`Salmon-Fenster (exakt): ${result.salmon.windowExact} (near±2: ${result.salmon.windowNear2}), row7-Ausnahme: ${result.salmon.row7Exception}`);
  if (!result.salmon.expectMet) {
    console.error(`FEHLER: Salmon-Rest ${result.salmon.windowExact} ≠ Erwartung ${EXPECT_REST}`);
    process.exit(1);
  }

  result.rendererString = await page.evaluate(() => window.__lf3dHero.rendererString);
  result.rendererValid = result.rendererString !== "unknown" &&
    !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) {
    console.error(`FEHLER: ungültiger Renderer: ${result.rendererString}`);
    process.exit(1);
  }

  // Sim-Moment als Sichtbeleg (Held bewegt, Front-Row).
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(300);
    const st = await page.evaluate(() => window.__lf3dHero.heroState());
    if (st.row === 0 && st.moving) break;
  }
  mkdirSync(EVIDENCE, { recursive: true });
  const shot = join(EVIDENCE, `sim-front-${PHASE}.png`);
  await page.screenshot({ path: shot });
  result.shots.push(`sim-front-${PHASE}.png`);
  log(`shot ${shot}`);

  const cropPng = encodePng(result.salmon.crop.w * 4, result.salmon.crop.h * 4,
    upscale({ w: result.salmon.crop.w, h: result.salmon.crop.h, rgba: new Uint8ClampedArray(result.salmon.crop.rgba) }, 4).rgba);
  const cropPath = join(EVIDENCE, `stiefel-crop-row6-f4-${PHASE}@4x.png`);
  writeFileSync(cropPath, cropPng);
  result.shots.push(`stiefel-crop-row6-f4-${PHASE}@4x.png`);
  log(`shot ${cropPath}`);
  delete result.salmon.crop; // Pixel-Array nicht ins JSON (nur das PNG)

  result.pass = result.errors.length === 0;
  if (!result.pass) {
    console.error(`FEHLER: JS-Fehler im Probe-Lauf: ${JSON.stringify(result.errors)}`);
    process.exit(1);
  }
} finally {
  await browser.close();
  await server.close();
}

writeFileSync(join(EVIDENCE, `probe-${PHASE}.json`), JSON.stringify(result, null, 2));
log(`OK: rc=0 — Phase ${PHASE}, Salmon-Fenster ${result.salmon.windowExact}, Belege in ${EVIDENCE}`);
process.exit(result.pass ? 0 : 1);
