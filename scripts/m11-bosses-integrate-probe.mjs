#!/usr/bin/env node
/**
 * m11-bosses-v2-integrate — Build + Verifikation (K1–K4).
 *
 *   node scripts/m11-bosses-integrate-probe.mjs build   # Atlanten bauen
 *   node scripts/m11-bosses-integrate-probe.mjs probe   # Screenshots + Budget-Beleg
 *
 * BUILD: liest die Schmiede-Belege (albedo/normal, 8 Richtungen × 8 Frames,
 * 2248² px, Zellen 281²) aus ~/games/.evidence/m11-assets-bosses/<job-id>/,
 * downsampelt je Zelle auf 96² (Box-Filter, linear erlaubt §6.1 21:45Z),
 * paletten-snapt und fährt die deterministische K2-Postprozess-Stufe aus
 * src/render3d/bosses.ts. Ergebnis: public/v2/bosses/<id>/atlas.png +
 * atlas_normal.png + atlas_emissive.png + boss.json (≤ 1024² je Boss).
 * Übergangs-Bosse (moor_queen/bell_golem/coven) werden aus den v1-Silhouetten
 * (src/gfx/gen-bosses.ts, ganzzahlig ×2 nearest) gebaut und bekommen
 * bridge.json. Vorher/Nachher-Crops der Debt-Stellen → Evidenz-Ordner.
 *
 * PROBE: rendert alle 6 Bosse auf dem Test-Gelände (WorldField) im Chrome mit
 * iGPU-Pflicht (SwiftShader = FAIL), Screenshots je Boss 640×360 + 1280×720,
 * renderer.info (Draw Calls/Dreiecke) + Textur-MB als JSON. Keine FPS-Messung
 * → kein flock.
 */
import { createServer } from "vite";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { deflateSync, inflateSync } from "node:zlib";
import { crc32 } from "node:zlib";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const REPO = "/home/ai/games/lf-lanes/m11-bosses-v2-integrate";
const EVIDENCE_IN = join(homedir(), "games/.evidence/m11-assets-bosses");
const EVIDENCE_OUT = join(homedir(), "games/.evidence/m11-bosses-v2-integrate");
const PORT = 5323;

const FORGE = {
  bone_lord: "20261128-231032-boss-bone-lord-06f9",
  pale_shepherd: "20261128-231033-boss-pale-shepherd-6711",
  hollow_king: "20261128-231033-boss-hollow-king-554b",
};
const FORGE_FILE = {
  bone_lord: "boss-bone-lord",
  pale_shepherd: "boss-pale-shepherd",
  hollow_king: "boss-hollow-king",
};
const BRIDGES = { moor_queen: 56, bell_golem: 80, coven: 96 };
const CELL_SRC = 281; // 2248 / 8
const CELL = 96;
const UPSCALE = 2; // v1-Brücken: nearest ×2

const log = (m) => console.log(`[m11-bosses-integrate] ${m}`);

// ---------------------------------------------------------------------------
// PNG-Codec (zlib, deterministisch; Farbtyp 2/6, Bitdepth 8)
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((img.w * 4 + 1) * img.h);
  for (let y = 0; y < img.h; y++) {
    raw[y * (img.w * 4 + 1)] = 0; // Filter None
    for (let x = 0; x < img.w * 4; x++) {
      raw[y * (img.w * 4 + 1) + 1 + x] = img.data[y * img.w * 4 + x];
    }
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
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") break;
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
      if (colorType === 6) {
        for (let k = 0; k < 4; k++) img.data[di + k] = cur[x * 4 + k];
      } else {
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

function nearest4x(img) {
  const out = { w: img.w * 4, h: img.h * 4, data: new Uint8ClampedArray(img.w * img.h * 16 * 4) };
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) {
      const si = (Math.floor(y / 4) * img.w + Math.floor(x / 4)) * 4;
      const di = (y * out.w + x) * 4;
      for (let k = 0; k < 4; k++) out.data[di + k] = img.data[si + k];
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// BUILD
// ---------------------------------------------------------------------------

async function build() {
  const t0 = Date.now();
  const server = await createServer({
    root: REPO,
    server: { port: 0, strictPort: false },
    logLevel: "silent",
  });
  await server.listen();
  const bosses = await server.ssrLoadModule("/src/render3d/bosses.ts");
  const gen = await server.ssrLoadModule("/src/gfx/gen-bosses.ts");
  const GEN_BOSSES = gen.GEN_BOSSES;

  mkdirSync(join(REPO, "public/v2/bosses"), { recursive: true });
  mkdirSync(EVIDENCE_OUT, { recursive: true });
  const summary = { startedAt: new Date().toISOString(), bosses: {}, textureBytes: 0 };

  for (const [id, job] of Object.entries(FORGE)) {
    const file = FORGE_FILE[id];
    const albedo = decodePNG(readFileSync(join(EVIDENCE_IN, job, `${file}_albedo.png`)));
    const normal = decodePNG(readFileSync(join(EVIDENCE_IN, job, `${file}_normal.png`)));
    const atlas = { w: 8 * CELL, h: 8 * CELL, data: new Uint8ClampedArray(8 * CELL * 8 * CELL * 4) };
    // Normal-Atlas halbe Auflösung (Budget K1: 6 Bosse ≤ 10 MB Textur)
    const NC = CELL / 2; // 48
    const atlasN = { w: 8 * NC, h: 8 * NC, data: new Uint8ClampedArray(8 * NC * 8 * NC * 4) };
    const stats = { greenRemoved: 0, speckleFixed: 0, thinSpikesRemoved: 0, redFragmentsRemoved: 0 };
    for (let d = 0; d < 8; d++) {
      for (let f = 0; f < 8; f++) {
        // Quelle ist dir-major (Zeile = Richtung, Spalte = Frame, Kontaktbogen-Layout)
        const cellA = bosses.boxDownscale(crop(albedo, f * CELL_SRC, d * CELL_SRC, CELL_SRC, CELL_SRC), CELL, CELL);
        const cellN = bosses.boxDownscale(crop(normal, f * CELL_SRC, d * CELL_SRC, CELL_SRC, CELL_SRC), NC, NC);
        bosses.snapPalette(cellA);
        // K2: Vorher-Crop der Debt-Stellen (nur repräsentative Zellen)
        const debtCell =
          (id === "bone_lord" && d === 0 && f === 0) ||
          (id === "pale_shepherd" && d === 4 && f === 3) ||
          (id === "hollow_king" && d === 6 && f === 2);
        const before = debtCell ? new Uint8ClampedArray(cellA.data) : null;
        const s = bosses.postprocessBoss(id, cellA);
        bosses.snapPalette(cellA); // Hygiene: Postprozess darf keine Nicht-Palette-/Halb-Alpha-Texel hinterlassen
        stats.greenRemoved += s.greenRemoved;
        stats.speckleFixed += s.speckleFixed;
        stats.thinSpikesRemoved += s.thinSpikesRemoved;
        stats.redFragmentsRemoved += s.redFragmentsRemoved;
        // Normal/Alpha an den Postprozess koppeln (Alpha-Downscale 96→48)
        const alphaLo = bosses.boxDownscale(cellA, NC, NC);
        for (let i = 0; i < cellN.data.length; i += 4) {
          cellN.data[i + 3] = alphaLo.data[i + 3] >= 128 ? 255 : 0;
          if (cellN.data[i + 3] === 0) {
            cellN.data[i] = 128;
            cellN.data[i + 1] = 128;
            cellN.data[i + 2] = 255;
          }
        }
        paste(atlas, cellA, f * CELL, d * CELL);
        paste(atlasN, cellN, f * NC, d * NC);
        if (debtCell) {
          writeFileSync(join(EVIDENCE_OUT, `debt-${id}-d${d}f${f}-before.png`), encodePNG(nearest4x({ w: CELL, h: CELL, data: before })));
          writeFileSync(join(EVIDENCE_OUT, `debt-${id}-d${d}f${f}-after.png`), encodePNG(nearest4x(cellA)));
        }
      }
    }
    const dir = join(REPO, "public/v2/bosses", id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "atlas.png"), encodePNG(atlas));
    writeFileSync(join(dir, "atlas_normal.png"), encodePNG(atlasN));
    const manifest = bosses.forgeManifest(id);
    writeFileSync(join(dir, "boss.json"), JSON.stringify(manifest, null, 2) + "\n");
    const bytes = atlas.w * atlas.h * 4 + atlasN.w * atlasN.h * 4;
    summary.textureBytes += bytes;
    summary.bosses[id] = { source: "forge", job, atlas: `${atlas.w}x${atlas.h}`, textureBytes: bytes, stats };
    log(`${id}: atlas ${atlas.w}², ${JSON.stringify(stats)}`);
  }

  for (const [id, size] of Object.entries(BRIDGES)) {
    const frames = GEN_BOSSES[`boss_${id}`].frames;
    const atlas = bosses.buildBridgeAtlas(frames, UPSCALE);
    const dir = join(REPO, "public/v2/bosses", id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "atlas.png"), encodePNG(atlas));
    const manifest = bosses.bridgeManifest(id);
    writeFileSync(join(dir, "boss.json"), JSON.stringify(manifest, null, 2) + "\n");
    writeFileSync(join(dir, "bridge.json"), JSON.stringify(manifest.bridge, null, 2) + "\n");
    const errors = bosses.validateManifest(manifest);
    if (errors.length) throw new Error(`${id}: Manifest-Fehler ${errors.join("; ")}`);
    const bytes = atlas.w * atlas.h * 4;
    summary.textureBytes += bytes;
    summary.bosses[id] = { source: "v1-sprite", atlas: `${atlas.w}x${atlas.h}`, textureBytes: bytes, reason: manifest.bridge.reason };
    log(`${id}: bridge atlas ${atlas.w}x${atlas.h} (${manifest.bridge.reason})`);
  }

  summary.textureMB = +(summary.textureBytes / 1048576).toFixed(2);
  summary.seconds = +((Date.now() - t0) / 1000).toFixed(1);
  writeFileSync(join(EVIDENCE_OUT, "build-summary.json"), JSON.stringify(summary, null, 2) + "\n");
  log(`Fertig in ${summary.seconds}s, ${summary.textureMB} MB Atlas-Texturen gesamt`);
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
  mkdirSync(EVIDENCE_OUT, { recursive: true });
  const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
    cwd: REPO,
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/bosses.ts`);
      if (r.ok) break;
    } catch { /* warten */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  log(`Vite auf :${PORT}`);

  const browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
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
  log(`Geladen: ${ready.loaded.join(", ")}`);

  const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  log(`Renderer: ${rendererString}`);
  if (/SwiftShader|llvmpipe|Software/i.test(rendererString)) {
    throw new Error(`INVALID_RENDERER: ${rendererString}`);
  }

  const result = { rendererString, jsErrors: errors, bosses: {}, covenCompositionPath: null, textureBytes: 0 };

  // Übersicht (alle 6)
  await page.setViewportSize({ width: 640, height: 360 });
  await page.evaluate(() => window.__lf3d.setView("overview"));
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: join(EVIDENCE_OUT, "probe-overview-640x360.png") });

  // Einzel-Shots + renderer.info je Boss
  for (const id of ready.loaded) {
    await page.setViewportSize({ width: 640, height: 360 });
    await page.evaluate((b) => window.__lf3d.setView(b), id);
    await new Promise((r) => setTimeout(r, 900));
    await page.screenshot({ path: join(EVIDENCE_OUT, `probe-${id}-640x360.png`) });
    await page.setViewportSize({ width: 1280, height: 720 });
    await new Promise((r) => setTimeout(r, 700));
    await page.screenshot({ path: join(EVIDENCE_OUT, `probe-${id}-1280x720.png`) });
    const info = await page.evaluate(() => {
      const i = window.__lf3d.info;
      return { renderCalls: i.render.calls, triangles: i.render.triangles, textures: i.memory.textures };
    });
    result.bosses[id] = info;
  }

  // Coven-Kompositionspfad (B2): Test-Komposition per Route einspielen
  await ctx.route("**/v2/bosses/coven/composition.json", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        parts: [
          { rect: [0, 0, 128, 192], offset: [-0.9, 0], heightM: 2.4 },
          { rect: [128, 0, 128, 192], offset: [0, 0.2], heightM: 3.0 },
          { rect: [320, 0, 128, 192], offset: [0.9, 0], heightM: 2.4 },
        ],
      }),
    }),
  );
  const compPage = await ctx.newPage();
  compPage.on("pageerror", (e) => errors.push(`comp pageerror: ${e.message}`));
  await compPage.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?coven=comp`, { waitUntil: "load" });
  await compPage.waitForFunction(() => window.__lf3d && window.__lf3d.bossReady, null, { timeout: 60000 });
  await compPage.setViewportSize({ width: 640, height: 360 });
  await compPage.evaluate(() => window.__lf3d.setView("coven"));
  await new Promise((r) => setTimeout(r, 1200));
  result.covenCompositionPath = await compPage.evaluate(() => window.__lf3d.covenComposition);
  await compPage.screenshot({ path: join(EVIDENCE_OUT, "probe-coven-composition-640x360.png") });

  result.textureBytes = await page.evaluate(() => window.__lf3d.textureBytes);
  result.textureMB = +(result.textureBytes / 1048576).toFixed(2);
  result.jsErrors = errors;
  writeFileSync(join(EVIDENCE_OUT, "probe-budget.json"), JSON.stringify(result, null, 2) + "\n");
  log(`Budget: ${result.textureMB} MB, DC je Boss: ${JSON.stringify(Object.fromEntries(Object.entries(result.bosses).map(([k, v]) => [k, v.renderCalls])))}`);

  await browser.close();
  vite.kill();
  if (errors.length) {
    log(`JS-FEHLER: ${errors.join(" | ")}`);
    process.exitCode = 1;
  }
}

const mode = process.argv[2] ?? "probe";
if (mode === "build") await build();
else if (mode === "probe") await probe();
else throw new Error(`Modus ${mode} unbekannt (build|probe)`);
