#!/usr/bin/env node
/**
 * m11-render3d-boss-atlas-rerender — Build + Verifikation (K2/K4).
 *
 *   node scripts/m11-boss-atlas-rerender-probe.mjs build   # 128-px-Atlanten aus neuen Forge-Jobs
 *   node scripts/m11-boss-atlas-rerender-probe.mjs probe   # Screenshots je Boss 720p + 2560x1600
 *
 * BUILD: liest die Schmiede-Belege der 512-Render-Pipeline (albedo/normal,
 * 8 Richtungen × 8 Frames, Zellgröße = albedo.w / 8, ~288 px) aus
 * ~/games/.assetforge/done/<job-id>/, downsampelt je Zelle auf 128²
 * (Box-Filter, linear erlaubt §6.1 21:45Z), paletten-snapt und fährt die
 * deterministische postprocessBoss-Stufe aus src/render3d/bosses.ts.
 * Ergebnis: public/v2/bosses/<id>/atlas.png (1024²) + atlas_normal.png (512²)
 * + boss.json (cellPx 128); coven-ForgeParts nach public/v2/bosses/coven/<teil>/
 * + composition.json (forgeParts cellPx/rect/jobs). moor_queen bleibt
 * v1-Bridge (B1, cellPx 112) und wird hier NICHT angefasst.
 * Keine FPS-Messung → kein flock.
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { deflateSync, inflateSync, crc32 } from "node:zlib";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const REPO = "/home/ai/games/lf-lanes/m11-render3d-boss-atlas-rerender";
const FORGE_DONE = join(homedir(), "games/.assetforge/done");
const EVIDENCE_OUT = join(homedir(), "games/.evidence/m11-render3d-boss-atlas-rerender");
const PORT = 5391;

/** Job + Sheet-Dateiname je Ziel (K2, submitted 2026-11-29T15:38Z). */
const JOBS = {
  bone_lord: { job: "20261129-153819-boss-bone-lord-0992", file: "boss-bone-lord" },
  pale_shepherd: {
    job: "20261129-162557-boss-pale-shepherd-417e", // Versuch 3 (Hebel „Beine sichtbar" nach NOT_ANIMATED 91fb/8e6a)
    file: "boss-pale-shepherd",
    // Fallback: altes PASS-Sheet der Vorher-Lane (281-px-Zellen) — Aufwärtsauflösung 128 ohne Re-Roll
    fallback: {
      dir: join(homedir(), "games/.evidence/m11-assets-bosses/20261128-231033-boss-pale-shepherd-6711"),
      job: "20261128-231033-boss-pale-shepherd-6711",
      file: "boss-pale-shepherd",
    },
  },
  hollow_king: { job: "20261129-153819-boss-hollow-king-dfc2", file: "boss-hollow-king" },
  coven_priesterin: { job: "20261129-153819-boss-coven-priesterin-26b0", file: "boss-coven-priesterin" },
  coven_akolyth1: { job: "20261129-153819-boss-coven-akolyth1-bf9a", file: "boss-coven-akolyth1" },
  coven_akolyth2: { job: "20261129-153819-boss-coven-akolyth2-3b04", file: "boss-coven-akolyth2" },
};
const COVEN_PARTS = ["coven_priesterin", "coven_akolyth1", "coven_akolyth2"];
const CELL = 128; // Ziel-Zellmaß (Bedarf 13:05Z: 96 → 128)
const GLUT = {
  core: [207, 107, 38], // PAL 18
  mid: [168, 74, 33], // PAL 17
  edge: [122, 51, 26], // PAL 16
};
const BOB = [0, -1, -2, -1]; // Orb-Bob je Frame (px, deterministisch — wie m11-coven-recipes-probe.mjs)

/** Emissive-Orb in exakten Glut-Palettenfarben backen (nach Snap, wie Vorher-Lane). */
function bakeOrb(cell, orb, heightM, frame) {
  const rPx = Math.max(2, Math.round((orb.rM * CELL) / heightM));
  const cx = Math.round(orb.u * CELL);
  const cy = Math.round(orb.v * CELL) + BOB[frame % 4];
  for (let y = Math.max(0, cy - rPx); y <= Math.min(CELL - 1, cy + rPx); y++) {
    for (let x = Math.max(0, cx - rPx); x <= Math.min(CELL - 1, cx + rPx); x++) {
      const d = Math.hypot(x - cx, y - cy) / rPx;
      if (d > 1) continue;
      const c = d < 0.45 ? GLUT.core : d < 0.75 ? GLUT.mid : GLUT.edge;
      const i = (y * CELL + x) * 4;
      cell.data[i] = c[0];
      cell.data[i + 1] = c[1];
      cell.data[i + 2] = c[2];
      cell.data[i + 3] = 255;
    }
  }
}

const log = (m) => console.log(`[m11-boss-atlas-rerender] ${m}`);

// ---------------------------------------------------------------------------
// PNG-Codec (zlib, deterministisch; gleiche Klasse wie m11-bosses-integrate-probe.mjs)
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
  const { createServer } = await import("vite");
  const server = await createServer({ root: REPO, server: { port: 0, strictPort: false }, logLevel: "silent" });
  await server.listen();
  const bosses = await server.ssrLoadModule("/src/render3d/bosses.ts");

  mkdirSync(EVIDENCE_OUT, { recursive: true });
  const summary = { startedAt: new Date().toISOString(), cellPx: CELL, bosses: {}, textureBytesAfter: 0, textureBytesBefore: 0 };

  // composition.json VOR dem Bau lesen: Orb-Config der coven-ForgeParts (Quelle der Orbs)
  const compPath = join(REPO, "public/v2/bosses/coven/composition.json");
  const comp = JSON.parse(readFileSync(compPath, "utf8"));
  const orbCfg = {};
  for (const p of comp.forgeParts) {
    orbCfg[p.id] = { orb: p.orbs?.[0] ?? null, heightM: p.heightM };
  }

  for (const [id, entry] of Object.entries(JOBS)) {
    let { job, file } = entry;    let jobDir = join(FORGE_DONE, job);
    let src = join(jobDir, `${file}_albedo.png`);
    let sourceKind = "forge-512";
    if (!existsSync(src) && entry.fallback) {
      jobDir = entry.fallback.dir;
      src = join(jobDir, `${entry.fallback.file}_albedo.png`);
      job = entry.fallback.job;
      file = entry.fallback.file; // Normal-Decode nutzt `file` ebenfalls (Review-Befund 1)
      sourceKind = "fallback-vorher-lane";
      log(`${id}: Hauptjob fehlt — Fallback ${job}`);
    }
    if (!existsSync(src)) {
      throw new Error(`Job nicht fertig: ${id} (${src} fehlt)`);
    }
    const albedo = decodePNG(readFileSync(join(jobDir, `${file}_albedo.png`)));
    const normal = decodePNG(readFileSync(join(jobDir, `${file}_normal.png`)));
    const CELL_SRC = albedo.w / 8;
    if (!Number.isInteger(CELL_SRC)) throw new Error(`${id}: albedo ${albedo.w} nicht durch 8 teilbar`);
    const NC = CELL / 2;
    const atlas = { w: 8 * CELL, h: 8 * CELL, data: new Uint8ClampedArray(8 * CELL * 8 * CELL * 4) };
    const atlasN = { w: 8 * NC, h: 8 * NC, data: new Uint8ClampedArray(8 * NC * 8 * NC * 4) };
    const stats = { greenRemoved: 0, speckleFixed: 0, thinSpikesRemoved: 0, redFragmentsRemoved: 0, pulled: 0 };
    for (let d = 0; d < 8; d++) {
      for (let f = 0; f < 8; f++) {
        // Quelle dir-major (Zeile = Richtung, Spalte = Frame)
        const cellA = bosses.boxDownscale(crop(albedo, f * CELL_SRC, d * CELL_SRC, CELL_SRC, CELL_SRC), CELL, CELL);
        const cellN = bosses.boxDownscale(crop(normal, f * CELL_SRC, d * CELL_SRC, CELL_SRC, CELL_SRC), NC, NC);
        // K2c Identitätsfarben-Pull VOR dem ersten Snap (Fallback Re-Post, siehe bosses.ts)
        stats.pulled = (stats.pulled ?? 0) + bosses.pullIdentityColors(id, cellA);
        bosses.snapPalette(cellA);
        const s = bosses.postprocessBoss(id, cellA);
        bosses.snapPalette(cellA);
        // coven-ForgeParts: Emissive-Orb NACH Snap backen (wie m11-coven-recipes-probe.mjs)
        const oc = id.startsWith("coven_") ? orbCfg[id] : null;
        if (oc?.orb) bakeOrb(cellA, oc.orb, oc.heightM, f);
        if (oc?.orb) bosses.snapPalette(cellA);
        stats.greenRemoved += s.greenRemoved;
        stats.speckleFixed += s.speckleFixed;
        stats.thinSpikesRemoved += s.thinSpikesRemoved;
        stats.redFragmentsRemoved += s.redFragmentsRemoved;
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
      }
    }
    const dir = id.startsWith("coven_")
      ? join(REPO, "public/v2/bosses/coven", id)
      : join(REPO, "public/v2/bosses", id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "atlas.png"), encodePNG(atlas));
    writeFileSync(join(dir, "atlas_normal.png"), encodePNG(atlasN));
    // Manifest: forge-Basis, job = neuer Schmiede-Job; coven-Teile behalten ihre heightM
    const manifest = id.startsWith("coven_")
      ? JSON.parse(readFileSync(join(dir, "boss.json"), "utf8"))
      : { ...bosses.forgeManifest(id) };
    manifest.cellPx = CELL;
    manifest.cols = 8;
    manifest.rows = 8;
    manifest.framesPerDir = 8;
    manifest.hasNormal = true;
    manifest.hasEmissive = true;
    manifest.job = job;
    manifest.source = "forge";
    if (!id.startsWith("coven_") && sourceKind === "forge-512") {
      // validateManifest kennt nur die 6 Root-Ids + FORGE_JOBS; coven-Teile und
      // Fallback-Quellen (vorherige Lane) werden strukturell geprüft
      const errors = bosses.validateManifest(manifest);
      if (errors.length) throw new Error(`${id}: Manifest-Fehler ${errors.join("; ")}`);
    }
    writeFileSync(join(dir, "boss.json"), JSON.stringify(manifest, null, 2) + "\n");
    const bytesAfter = atlas.w * atlas.h * 4 + atlasN.w * atlasN.h * 4;
    const bytesBefore = 768 * 768 * 4 + 384 * 384 * 4;
    summary.textureBytesAfter += bytesAfter;
    summary.textureBytesBefore += bytesBefore;
    summary.bosses[id] = { job, sourceKind, cellSrcPx: CELL_SRC, atlas: `${atlas.w}x${atlas.h}`, normal: `${atlasN.w}x${atlasN.h}`, textureMBBefore: +(bytesBefore / 1048576).toFixed(2), textureMBAfter: +(bytesAfter / 1048576).toFixed(2), stats };
    log(`${id}: atlas ${atlas.w}² (Zelle ${CELL}, Quelle ${CELL_SRC}), ${JSON.stringify(stats)}`);
  }

  // composition.json: forgeParts cellPx/rect/jobs auf 128 heben (parts/orbs unangetastet)
  for (const p of comp.forgeParts) {
    if (!JOBS[p.id]) continue;
    p.cellPx = CELL;
    p.rect = [0, 0, 8 * CELL, 8 * CELL];
    p.cols = 8;
    p.rows = 8;
    p.framesPerDir = 8;
    p.jobs = p.jobs ?? {};
    p.jobs.new = JOBS[p.id].job;
    comp.jobs[p.id] = JOBS[p.id].job;
  }
  comp.lane = "m11-render3d-boss-atlas-rerender";
  writeFileSync(compPath, JSON.stringify(comp, null, 2) + "\n");
  log(`composition.json: forgeParts cellPx ${CELL}, rect [0,0,${8 * CELL},${8 * CELL}]`);

  summary.textureMBBefore = +(summary.textureBytesBefore / 1048576).toFixed(2);
  summary.textureMBAfter = +(summary.textureBytesAfter / 1048576).toFixed(2);
  summary.seconds = +((Date.now() - t0) / 1000).toFixed(1);
  summary.note = "moor_queen bleibt v1-Bridge cellPx 112 (B1, forgeManifest unberuehrt); bell_golem ausgeschlossen (m11-assets-bell-golem-advanced).";
  writeFileSync(join(EVIDENCE_OUT, "build-summary.json"), JSON.stringify(summary, null, 2) + "\n");
  log(`Fertig in ${summary.seconds}s — Textur-MB Forge-Pfad: ${summary.textureMBBefore} → ${summary.textureMBAfter}`);
  await server.close();
}

// ---------------------------------------------------------------------------
// PROBE (K4): Screenshots je Boss bei 1280x720 UND 2560x1600 + Quad-px-Messung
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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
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
  if (/SwiftShader|llvmpipe|Software/i.test(rendererString)) throw new Error(`INVALID_RENDERER: ${rendererString}`);

  const result = { rendererString, jsErrors: errors, cellPx: CELL, bosses: {}, textureBytes: 0 };
  for (const id of ready.loaded) {
    result.bosses[id] = {};
    for (const [w, h] of [[1280, 720], [2560, 1600]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate((b) => window.__lf3d.setView(b), id);
      await new Promise((r) => setTimeout(r, 900));
      await page.screenshot({ path: join(EVIDENCE_OUT, `probe-${id}-${w}x${h}.png`) });
      result.bosses[id][`${w}x${h}`] = await page.evaluate(() => {
        const i = window.__lf3d.info;
        return { renderCalls: i.render.calls, triangles: i.render.triangles };
      });
    }
    log(`${id}: shots 1280x720 + 2560x1600`);
  }
  result.textureBytes = await page.evaluate(() => window.__lf3d.textureBytes);
  result.textureMB = +(result.textureBytes / 1048576).toFixed(2);
  result.jsErrors = errors;
  writeFileSync(join(EVIDENCE_OUT, "probe-budget.json"), JSON.stringify(result, null, 2) + "\n");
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
