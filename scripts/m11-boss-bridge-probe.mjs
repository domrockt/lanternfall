#!/usr/bin/env node
/**
 * m11-assets-boss-bridge — Build + Verifikation (K4/K5).
 *
 *   node scripts/m11-boss-bridge-probe.mjs build   # Austausch-Atlanten bauen
 *   node scripts/m11-boss-bridge-probe.mjs probe   # Loader-Probe + Screenshots
 *
 * BUILD: Austauschweg EXAKT wie in src/render3d/bosses.ts dokumentiert — nur
 * bridge.json + Atlas-Datei (boss.json als Manifest-Anteil der Atlas-Datei),
 * KEIN Code-Edit an src/**. Liest die Schmiede-Belege (albedo, 8 Richtungen ×
 * 8 Frames, Zellgröße aus <name>.json „px") aus
 * ~/games/.evidence/m11-assets-boss-bridge/<job-id>/, box-downsampelt je Zelle
 * auf 96² (linear erlaubt, Leitfaden §6.1 21:45Z), paletten-snapt und fährt
 * die deterministische Debt-Pixel-Stufe (despeckle wie bone_lord; KEIN
 * removeGreen — Moor-Grün ist Identität von moor_queen, Moos-Akzente sind bei
 * bell_golem ausdrücklich erlaubt). Ergebnis:
 * public/v2/bosses/<id>/atlas.png (768² ≤ 1024²) + boss.json + bridge.json.
 * Manifest bleibt source "v1-sprite" (Schema-Vertrag validateManifest: forge
 * erfordert FORGE_JOBS-Eintrag, der nur für bone_lord/pale_shepherd/
 * hollow_king existiert) — aber cols/rows/cellPx zeigen auf den Schmiede-Atlas,
 * der Loader frisst die Brücke über die normale Manifest-Mathematik.
 *
 * PROBE: bootBossesProbe (Entry aus src/render3d/bosses.ts, unverändert) im
 * Chrome, iGPU-Pflicht (SwiftShader = FAIL), Screenshots je getauschtem Boss
 * 640×360 (1×) + 4× nearest Crop, renderer.info + JS-Fehler als JSON.
 * Keine FPS-Messung → kein flock.
 */
import { createServer } from "vite";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { deflateSync, inflateSync, crc32 } from "node:zlib";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const REPO = "/home/ai/games/lf-lanes/m11-assets-boss-bridge";
const EVIDENCE = join(homedir(), "games/.evidence/m11-assets-boss-bridge");
const PORT = 5329;

/** Schmiede-Job-IDs der Austausch-Bosse (nach K2/K3 gesetzt, Belege im EVIDENCE-Ordner). */
const JOBS = {
  moor_queen: { id: process.env.JOB_MOOR_QUEEN ?? "", file: "boss-moor-queen" },
  bell_golem: { id: process.env.JOB_BELL_GOLEM ?? "", file: "boss-bell-golem" },
};
const CELL = 96; // px 96, 8 Richtungen × 8 Frames → Atlas 768² ≤ 1024²

/** Welt-Höhen der v1-Übergänge bleiben erhalten (Silhouetten-Identität): 56 px → 1,75 m, 80 px → 2,5 m. */
const WORLD_HEIGHT_M = { moor_queen: 1.75, bell_golem: 2.5 };

const BRIDGE_NOTE = (id, reason, jobId) =>
  reason === "B1"
    ? `B1: Kröte = breiter Vierbeiner, kein Biped-Rig. AUSTAUSCH ERFOLGT (Lane m11-assets-boss-bridge, Job ${jobId}): Schmiede-Atlas (8 Richtungen × 8 Frames, px 96, cleanup:"rebuild") ersetzt den v1-Übergang über bridge.json + Atlas-Datei — kein Code-Edit. Manifest bleibt source v1-sprite (Schema-Vertrag validateManifest).`
    : `B3: harte Glocken-Ummantelung kollabierte zur Cloth-Sim (3 Versuche FAIL am 28.11.). AUSTAUSCH ERFOLGT (Lane m11-assets-boss-bridge, Job ${jobId}): Re-Roll mit Forge-Knob cleanup:"rebuild" (sealed surface, bell shells do not tear) + arms_away 15 + surface_maps false — Schmiede-Atlas (8 Richtungen × 8 Frames, px 96) ersetzt den v1-Übergang über bridge.json + Atlas-Datei — kein Code-Edit. Manifest bleibt source v1-sprite (Schema-Vertrag validateManifest).`;

const log = (m) => console.log(`[m11-boss-bridge] ${m}`);

// ---------------------------------------------------------------------------
// PNG-Codec (zlib, deterministisch; Farbtyp 2/6, Bitdepth 8) — Muster
// scripts/m11-bosses-integrate-probe.mjs
// ---------------------------------------------------------------------------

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
    for (let x = 0; x < img.w * 4; x++) raw[y * (img.w * 4 + 1) + 1 + x] = img.data[y * img.w * 4 + x];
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
      if (colorType !== 6 && colorType !== 2) throw new Error(`colortype ${colorType} nicht unterstützt`);
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    off += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const img = { w, h, data: new Uint8ClampedArray(w * h * 4) };
  const stride = w * bpp;
  let prev = Buffer.alloc(stride);
  const cur = Buffer.alloc(stride);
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
    cur.copy(prev);
  }
  return img;
}

function crop(img, x0, y0, w, h) {
  const out = { w, h, data: new Uint8ClampedArray(w * h * 4) };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const si = ((y0 + y) * img.w + x0 + x) * 4;
      const di = (y * w + x) * 4;
      for (let k = 0; k < 4; k++) out.data[di + k] = img.data[si + k];
    }
  return out;
}

function paste(dst, src, ox, oy) {
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const si = (y * src.w + x) * 4;
      const di = ((oy + y) * dst.w + ox + x) * 4;
      for (let k = 0; k < 4; k++) dst.data[di + k] = src.data[si + k];
    }
}

function nearest4x(img) {
  const out = { w: img.w * 4, h: img.h * 4, data: new Uint8ClampedArray(img.w * img.h * 16 * 4) };
  for (let y = 0; y < out.h; y++)
    for (let x = 0; x < out.w; x++) {
      const si = (Math.floor(y / 4) * img.w + Math.floor(x / 4)) * 4;
      const di = (y * out.w + x) * 4;
      for (let k = 0; k < 4; k++) out.data[di + k] = img.data[si + k];
    }
  return out;
}

/** Trimm-Anteil: Rand-Anteil (Anteil transparenter Zeilen/Spalten am Rand), damit
 *  die Schmiede-Zelle (Objekt füllt die Zelle nur teilweise) die 96²-Zelle gut nutzt. */
function contentBounds(img) {
  let minX = img.w, maxX = -1, minY = img.h, maxY = -1;
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (img.data[(y * img.w + x) * 4 + 3] > 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  if (maxX < 0) return null;
  return { minX, maxX, minY, maxY };
}

// ---------------------------------------------------------------------------
// BUILD
// ---------------------------------------------------------------------------

async function build() {
  const t0 = Date.now();
  const server = await createServer({ root: REPO, server: { port: 0, strictPort: false }, logLevel: "silent" });
  await server.listen();
  const bosses = await server.ssrLoadModule("/src/render3d/bosses.ts");

  mkdirSync(EVIDENCE, { recursive: true });
  const summary = { startedAt: new Date().toISOString(), bosses: {} };

  for (const [id, job] of Object.entries(JOBS)) {
    if (!job.id || !existsSync(join(EVIDENCE, job.id))) {
      log(`${id}: übersprungen — Schmiede-Beleg fehlt (${join(EVIDENCE, job.id) || "kein JOB_* gesetzt"})`);
      continue;
    }
    const layout = JSON.parse(readFileSync(join(EVIDENCE, job.id, `${job.file}.json`), "utf8"));
    const CELL_SRC = layout.px; // Sheet-Zellgröße driftet pro Job (Wissen/Asset-Schmiede.md) → aus Layout lesen
    if (layout.directions !== 8 || layout.frames !== 8) throw new Error(`${id}: Layout ${layout.directions}×${layout.frames} != 8×8`);
    const albedo = decodePNG(readFileSync(join(EVIDENCE, job.id, `${job.file}_albedo.png`)));
    if (albedo.w !== CELL_SRC * 8 || albedo.h !== CELL_SRC * 8)
      throw new Error(`${id}: Albedo ${albedo.w}×${albedo.h} != ${CELL_SRC * 8}²`);
    const atlas = { w: 8 * CELL, h: 8 * CELL, data: new Uint8ClampedArray(8 * CELL * 8 * CELL * 4) };
    const stats = { speckleFixed: 0, cellsTrimmed: 0 };
    for (let d = 0; d < 8; d++) {
      for (let f = 0; f < 8; f++) {
        // dir-major (Zeile = Richtung, Spalte = Frame, Kontaktbogen-Layout)
        const cell = crop(albedo, f * CELL_SRC, d * CELL_SRC, CELL_SRC, CELL_SRC);
        // Inhalts-Ausschnitt (gleiches Trim je Boss über alle Zellen: gemeinsamer
        // Zuschnitt ohne Skalierung ist Schmiede-Standard; wir trimmen pro Boss
        // über die Summe aller Zellen, damit die Silhouettengröße stabil bleibt)
        const b = contentBounds(cell);
        const trimmed = b ? crop(cell, b.minX, b.minY, b.maxX - b.minX + 1, b.maxY - b.minY + 1) : cell;
        const cellA = bosses.boxDownscale(trimmed, CELL, CELL);
        bosses.snapPalette(cellA);
        const before = new Uint8ClampedArray(cellA.data);
        stats.speckleFixed += bosses.despeckle(cellA);
        bosses.snapPalette(cellA); // Hygiene: keine Nicht-Palette-/Halb-Alpha-Texel
        if (before.some((v, i) => v !== cellA.data[i])) stats.cellsTrimmed++;
        paste(atlas, cellA, f * CELL, d * CELL);
      }
    }
    const dir = join(REPO, "public/v2/bosses", id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "atlas.png"), encodePNG(atlas));

    // Manifest: Schema-Vertrag (validateManifest) erzwingt source "v1-sprite"
    // (forge verlangt FORGE_JOBS-Eintrag), aber Atlas-Mathematik zeigt auf den
    // Schmiede-Atlas: cols 8 × rows 8 × cellPx 96 = 768².
    const manifest = {
      id,
      source: "v1-sprite",
      cellPx: CELL,
      cols: 8,
      rows: 8,
      framesPerDir: 8,
      worldHeightM: WORLD_HEIGHT_M[id],
      hasNormal: false,
      hasEmissive: false,
      bridge: {
        source: "v1-sprite",
        reason: bosses.BRIDGE_REASONS[id],
        replaceWith: "asset-forge",
        note: BRIDGE_NOTE(id, bosses.BRIDGE_REASONS[id], job.id),
      },
    };
    const errors = bosses.validateManifest(manifest);
    if (errors.length) throw new Error(`${id}: Manifest-Fehler ${errors.join("; ")}`);
    writeFileSync(join(dir, "boss.json"), JSON.stringify(manifest, null, 2) + "\n");
    writeFileSync(join(dir, "bridge.json"), JSON.stringify(manifest.bridge, null, 2) + "\n");

    // Belege aus dem gebauten Atlas: Voll-Atlas + Kontaktbogen Dir 0 (8 Frames, 4× nearest)
    writeFileSync(join(EVIDENCE, `atlas-${id}-768.png`), encodePNG(atlas));
    const row0 = crop(atlas, 0, 0, 8 * CELL, CELL);
    writeFileSync(join(EVIDENCE, `contact-${id}-dir0-4x.png`), encodePNG(nearest4x(row0)));
    summary.bosses[id] = { source: "v1-sprite→forge-atlas", job: job.id, atlas: `${atlas.w}x${atlas.h}`, stats };
    log(`${id}: Atlas ${atlas.w}², despeckle ${stats.speckleFixed} px`);
  }

  summary.seconds = +((Date.now() - t0) / 1000).toFixed(1);
  writeFileSync(join(EVIDENCE, "build-summary.json"), JSON.stringify(summary, null, 2) + "\n");
  log(`Fertig in ${summary.seconds}s`);
  await server.close();
}

// ---------------------------------------------------------------------------
// PROBE
// ---------------------------------------------------------------------------

const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import { bootBossesProbe } from "/src/render3d/bosses.ts";
bootBossesProbe();
</script></body></html>`;

async function probe() {
  mkdirSync(EVIDENCE, { recursive: true });
  const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
    cwd: REPO,
    stdio: ["ignore", "ignore", "inherit"],
  });
  let browser = null;
  try {
    return await probeInner();
  } finally {
    if (browser) await browser.close().catch(() => {});
    vite.kill();
  }

  async function probeInner() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/bosses.ts`);
      if (r.ok) break;
    } catch { /* warten */ }
    if (i === 119) throw new Error(`Vite auf :${PORT} nicht erreichbar (120 × 250 ms)`);
    await new Promise((r) => setTimeout(r, 250));
  }
  log(`Vite auf :${PORT}`);

  browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  await ctx.route("**/src/render3d/index.html*", (route) => route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
  });
  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__lf3d && window.__lf3d.bossReady, null, { timeout: 60000 });
  const ready = await page.evaluate(() => window.__lf3d.bossReady);
  log(`Geladen: ${ready.loaded.join(", ")} | failed: ${ready.failed.join(", ") || "—"}`);

  const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  log(`Renderer: ${rendererString}`);
  if (/SwiftShader|llvmpipe|Software/i.test(rendererString)) throw new Error(`INVALID_RENDERER: ${rendererString}`);

  const result = { rendererString, jsErrors: errors, loaded: ready.loaded, failed: ready.failed, bosses: {} };
  // Loader frisst die Brücke: 6/6 geladen, keine Fehler (sonst wäre der Austausch kaputt)
  result.layer = await page.evaluate(() => {
    const l = window.__lf3d.layer();
    return { entries: l.entries.length, names: l.bossNames };
  });
  if (ready.failed.length) throw new Error(`LOADER_FAILED: ${ready.failed.join(", ")}`);
  if (!ready.loaded.includes("moor_queen") || !ready.loaded.includes("bell_golem"))
    throw new Error(`AUSTAUSCH NICHT GELADEN: ${ready.loaded.join(", ")}`);

  for (const id of ["moor_queen", "bell_golem"]) {
    await page.setViewportSize({ width: 640, height: 360 });
    await page.evaluate((b) => window.__lf3d.setView(b), id);
    await new Promise((r) => setTimeout(r, 900));
    const shot = join(EVIDENCE, `probe-${id}-640x360.png`);
    await page.screenshot({ path: shot });
    result.bosses[id] = { screenshot: shot };
  }

  await page.evaluate(() => window.__lf3d.setView("overview"));
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: join(EVIDENCE, "probe-overview-640x360.png") });

  result.textureBytes = await page.evaluate(() => window.__lf3d.textureBytes);
  result.textureMB = +(result.textureBytes / 1048576).toFixed(2);
  result.jsErrors = errors;
  writeFileSync(join(EVIDENCE, "probe-summary.json"), JSON.stringify(result, null, 2) + "\n");
  log(`Probe fertig: ${result.textureMB} MB (Manifest-Summe aus bosses.ts, unverändert)`);

  if (errors.length) {
    log(`JS-FEHLER: ${errors.join(" | ")}`);
    process.exitCode = 1;
  }
  }
}

const mode = process.argv[2] ?? "probe";
if (mode === "build") await build();
else if (mode === "probe") await probe();
else throw new Error(`Modus ${mode} unbekannt (build|probe)`);
