// m11-atlas-ktx2-bake.mjs — Lane m11-render3d-atlas-compress (K2).
//
// Bake des kombinierten Billboard-Atlas als ASTC/KTX2:
//   1. App headless (--use-angle=gles-egl, iGPU-Pflicht) mit ?sim=bind fahren,
//      bis der kombinierte Atlas gebunden ist (2304², 30 Klassen).
//   2. RGBA-Bytes der DataTexture extrahieren (window.__lf3dBillboardAtlas).
//   3. Mip-Kette box-filtern (12 Level bis 1×1), je Level ASTC encoden
//      (astcenc, Werkzeug-Binär: env ASTCENC oder ~/tmp/m11-render3d-atlas-compress/package/bin/astcenc-avx2).
//   4. QUALITÄTSGATE (vorab festgelegt): Blockgröße 6×6, wenn die Rückdeko-
//      dierung gegen RGBA maxDiff ≤ 16, pctDiffOver8 ≤ 0,1 % und PSNR ≥ 50 dB
//      (level 0); sonst 4×4. Kein manueller Loop — EINE Wahl, dokumentiert.
//   5. KTX2-Container schreiben (vkFormat 158/162, scheme 0, 16-B-Alignment)
//      + Manifest mit FNV-1a-32-Checksumme des Runtime-Bakes (Stale-Schutz).
//
// Ergebnis: public/v2/enemies/atlas-combined.ktx2 + -json (Deliverables im
// Repo), Qualitäts-/Mess-JSON + Zell-Truth-PNGs in ~/games/.evidence/.
//
// KEIN flock: keine FPS/Echtzeit-Messung (Extraktion + Encode).
// Aufruf: node scripts/m11-atlas-ktx2-bake.mjs [--dist dist] [--edge 2304]
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const EDGE = Number(arg("edge", "2304"));
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-atlas-compress");
const TMP = resolve(homedir(), "tmp/m11-render3d-atlas-compress");
const OUT_KTX2 = resolve("public/v2/enemies/atlas-combined.ktx2");
const OUT_JSON = resolve("public/v2/enemies/atlas-combined.json");

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

// --- astcenc-Binär (Werkzeug, nicht im Repo) --------------------------------
function findAstcenc() {
  if (process.env.ASTCENC) return process.env.ASTCENC;
  const candidates = [
    resolve(homedir(), "tmp/m11-render3d-atlas-compress/package/bin/astcenc-avx2"),
    "/usr/local/bin/astcenc-avx2",
    "/usr/bin/astcenc-avx2",
    "/usr/bin/astcenc",
  ];
  for (const c of candidates) if (existsSync(c)) return c;
  return null;
}

// --- PNG schreiben (RGBA8, Filter 0) und lesen (Filter 0-4) -----------------
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function writePngRgba(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // Filter 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function readPngRgba(path) {
  const b = readFileSync(path);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error("kein PNG");
  let off = 8;
  let w = 0, h = 0;
  const idat = [];
  while (off < b.length) {
    const len = b.readUInt32BE(off);
    const type = b.toString("ascii", off + 4, off + 8);
    if (type === "IHDR") {
      w = b.readUInt32BE(off + 8);
      h = b.readUInt32BE(off + 12);
      if (b[off + 16] !== 8 || b[off + 17] !== 6) throw new Error("PNG nicht RGBA8");
    } else if (type === "IDAT") {
      idat.push(b.subarray(off + 8, off + 8 + len));
    }
    off += 12 + len;
  }
  const raw = require("node:zlib").inflateSync(Buffer.concat(idat));
  const stride = w * 4;
  const out = new Uint8Array(w * h * 4);
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[pos++];
    const row = raw.subarray(pos, pos + stride);
    pos += stride;
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? cur[x - 4] : 0;
      const bb = prev ? prev[x] : 0;
      const c = x >= 4 && prev ? prev[x - 4] : 0;
      let v = row[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += bb;
      else if (filter === 3) v += (a + bb) >> 1;
      else if (filter === 4) {
        const p = a + bb - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - bb), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? bb : c;
      }
      cur[x] = v & 0xff;
    }
  }
  return { w, h, rgba: out };
}

// --- Mip-Kette (box filter 2×2) ----------------------------------------------
function downsample(w, h, rgba) {
  const nw = Math.max(1, w >> 1);
  const nh = Math.max(1, h >> 1);
  const out = new Uint8Array(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const sx0 = 2 * x, sy0 = 2 * y;
      const sx1 = Math.min(sx0 + 1, w - 1), sy1 = Math.min(sy0 + 1, h - 1);
      for (let c = 0; c < 4; c++) {
        const s =
          rgba[(sy0 * w + sx0) * 4 + c] +
          rgba[(sy0 * w + sx1) * 4 + c] +
          rgba[(sy1 * w + sx0) * 4 + c] +
          rgba[(sy1 * w + sx1) * 4 + c];
        out[(y * nw + x) * 4 + c] = (s / 4) & 0xff;
      }
    }
  }
  return { w: nw, h: nh, rgba: out };
}

function mipChain(w, h, rgba) {
  const chain = [{ w, h, rgba }];
  while (chain[chain.length - 1].w > 1 || chain[chain.length - 1].h > 1) {
    const last = chain[chain.length - 1];
    chain.push(downsample(last.w, last.h, last.rgba));
  }
  return chain;
}

// --- FNV-1a-32 (identisch zur Runtime in src/render3d/sprites.ts) ------------
function fnv1a32(data) {
  let h = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// --- ASTC encode/decode + Vergleich -------------------------------------------
function encodeAstc(level, bw, bh, astcenc, tag, quality = "-medium") {
  const png = resolve(TMP, `mip-${tag}.png`);
  const astc = resolve(TMP, `mip-${tag}.astc`);
  writeFileSync(png, writePngRgba(level.w, level.h, level.rgba));
  const r = spawnSync(astcenc, ["-cl", png, astc, `${bw}x${bh}`, quality], { timeout: 600000 });
  if (r.status !== 0) throw new Error(`astcenc -cl fehlgeschlagen: ${r.stderr?.toString().slice(0, 300)}`);
  const b = readFileSync(astc);
  return b.subarray(16); // .astc-Header (16 B) ab, Blöcke folgen
}

function decodeAstc(blockBytes, w, h, bw, bh, astcenc, tag) {
  const astc = resolve(TMP, `dec-${tag}.astc`);
  const png = resolve(TMP, `dec-${tag}.png`);
  const header = Buffer.alloc(16);
  header.writeUInt32LE(0x5ca1ab13, 0); // ASTC-Magic
  header[4] = bw; header[5] = bh; header[6] = 1; // block_x, block_y, block_z
  header[7] = w & 0xff; header[8] = (w >> 8) & 0xff; header[9] = (w >> 16) & 0xff; // xsize u24
  header[10] = h & 0xff; header[11] = (h >> 8) & 0xff; header[12] = (h >> 16) & 0xff; // ysize u24
  header[13] = 1; header[14] = 0; header[15] = 0; // zsize u24 = 1
  writeFileSync(astc, Buffer.concat([header, blockBytes]));
  const r = spawnSync(astcenc, ["-dl", astc, png], { timeout: 600000 });
  if (r.status !== 0) throw new Error(`astcenc -dl fehlgeschlagen: ${r.stderr?.toString().slice(0, 300)}`);
  return readPngRgba(png);
}

function compare(src, dec) {
  let maxDiff = 0;
  let over8 = 0;
  let se = 0;
  const n = src.rgba.length;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(src.rgba[i] - dec.rgba[i]);
    if (d > maxDiff) maxDiff = d;
    if (d > 8) over8++;
    se += d * d;
  }
  const psnr = se === 0 ? 99 : 10 * Math.log10(255 * 255 * n / se);
  return { maxDiff, pctDiffOver8: +((100 * over8) / n).toFixed(4), psnrDb: +psnr.toFixed(2) };
}

// --- KTX2-Container ------------------------------------------------------------
function writeKtx2(vkFormat, blockW, blockH, w, h, levelsRaw) {
  // levelsRaw: { data: Uint8Array } je Level. 16-Byte-Alignment je Level.
  // KTX2: Header 68 B, levelIndex je Level 32 B (4×u64), dann DFD/KVD/SGD, Daten.
  const levelCount = levelsRaw.length;
  const header = Buffer.alloc(68);
  Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb]).copy(header, 0);
  header.writeUInt32LE(vkFormat, 8);
  header.writeUInt32LE(16, 12); // typeSize = ASTC-Blockgröße
  header.writeUInt32LE(w, 16);
  header.writeUInt32LE(h, 20);
  header.writeUInt32LE(0, 24); // pixelDepth
  header.writeUInt32LE(0, 28); // layerCount
  header.writeUInt32LE(1, 32); // faceCount
  header.writeUInt32LE(levelCount, 36);
  header.writeUInt32LE(0, 40); // supercompressionScheme 0
  // dfd: Offsets im Header (44..51 dfd, 52..59 kvd, 60..67 sgd) — dfd Länge 28:
  const dfd = Buffer.alloc(28);
  dfd.writeUInt32LE(28, 0); // descriptorBlockSize gesamt
  dfd.writeUInt16LE(0, 4); // vendorId
  dfd.writeUInt16LE(0, 6); // descriptorType (BDFD)
  dfd.writeUInt16LE(2, 8); // versionNumber
  dfd.writeUInt16LE(24, 10); // descriptorBlockSize (BDFD)
  dfd[12] = 1; // colorModel RGB
  dfd[13] = 1; // colorPrimaries
  dfd[14] = 1; // transferFunction
  dfd[15] = 0x02; // flags (alpha)
  dfd[16] = blockW - 1; dfd[17] = blockH - 1; dfd[18] = 0; dfd[19] = 0;
  dfd[20] = 16; // bytesPlane0
  header.writeUInt32LE(68 + levelCount * 32, 44); // dfdByteOffset
  header.writeUInt32LE(28, 48); // dfdByteLength
  const kvdOffset = 68 + levelCount * 32 + 28;
  header.writeUInt32LE(kvdOffset, 52);
  header.writeUInt32LE(0, 56);
  header.writeUInt32LE(kvdOffset, 60);
  header.writeUInt32LE(0, 64);
  const levelIndex = [];
  let cursor = kvdOffset;
  const aligned = [];
  for (const lv of levelsRaw) {
    const pad = (16 - (cursor % 16)) % 16;
    if (pad > 0) {
      aligned.push(Buffer.alloc(pad));
      cursor += pad;
    }
    aligned.push(Buffer.from(lv.data));
    const entry = Buffer.alloc(32);
    entry.writeBigUInt64LE(BigInt(cursor), 0);   // byteOffset (absolut)
    entry.writeBigUInt64LE(BigInt(lv.data.length), 8); // byteLength
    entry.writeBigUInt64LE(0n, 16);              // uncompressedByteOffset
    entry.writeBigUInt64LE(BigInt(lv.data.length), 24); // uncompressedByteLength
    levelIndex.push(entry);
    cursor += lv.data.length;
  }
  return Buffer.concat([header, Buffer.concat(levelIndex), dfd, Buffer.concat(aligned)]);
}

// --- Bind-Verifikation (K3 der Lane atlas-ktx2-rebake) -----------------------
// Der vorhandene VRAM-Probe (scripts/m11-atlas-vram-probe.mjs) liest den Atlas
// unmittelbar nach dem Sheet-Bind und sieht den asynchronen ASTC-Tausch daher
// nicht (Race, belegt 01.12.: RGBA8 gemeldet, 0,6 s spaeter ASTC im Hook).
// Diese Pruefung wartet auf window.__lf3dBillboardAtlas.compressed und belegt
// damit, was der Default-Pfad wirklich bindet: Format, Kante, Level-Bytes,
// 0 404, 0 JS-Fehler, Renderer. Aufruf NACH 'npm run build' (dist mit frischem
// ktx2/manifest): node scripts/m11-atlas-ktx2-bake.mjs --verify-bind [--out f]
async function verifyBind() {
  const outPath = arg("out", resolve(EVIDENCE, "verify-bind.json"));
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build'.`);
    process.exit(1);
  }
  const rep = {
    script: "scripts/m11-atlas-ktx2-bake.mjs --verify-bind",
    at: new Date().toISOString(),
    url: null,
    rendererString: null,
    rendererValid: false,
    astcSupported: null,
    sheetsReady: false,
    realCount: null,
    edge: null,
    bound: null, // { format, block, bytes, levels } — gesetzt NUR bei komprimierter Textur
    isCompressedTexture: false,
    consoleInfo: [],
    notFound: [],
    jsErrors: [],
    waitMs: null,
    pass: false,
  };
  const port = 6600 + Math.floor(Math.random() * 300);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  rep.url = `${base}/render3d/index.html?sim=bind`;
  try {
    const { chromium } = await loadPlaywright();
    const browser = await chromium.launch({ args: ["--use-angle=gles-egl"] });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      page.on("pageerror", (e) => rep.jsErrors.push(`pageerror: ${e}`));
      page.on("console", (m) => {
        if (m.type() === "error") rep.jsErrors.push(`console: ${m.text()}`);
        if (m.type() === "info" && /\[sprites\] ASTC/.test(m.text())) rep.consoleInfo.push(m.text());
      });
      page.on("response", (r) => { if (r.status() >= 400) rep.notFound.push(`${r.status()} ${r.url()}`); });
      await page.goto(rep.url, { waitUntil: "load", timeout: 30000 });
      await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 30000 });
      rep.rendererString = await page.evaluate("window.__lf3d.rendererString");
      rep.rendererValid = !/swiftshader|llvmpipe|software/i.test(rep.rendererString ?? "");
      rep.astcSupported = await page.evaluate(() => {
        const c = document.createElement("canvas").getContext("webgl2");
        return !!(c && c.getExtension("WEBGL_compressed_texture_astc"));
      });
      const t0 = Date.now();
      try {
        await page.waitForFunction(
          () => {
            const A = window.__lf3dBillboardAtlas;
            return !!(A && A.compressed && A.texture && A.texture.isCompressedTexture);
          },
          null,
          { timeout: 30000, polling: 100 },
        );
      } catch { /* Endstand unten ehrlich lesen */ }
      rep.waitMs = Date.now() - t0;
      const st = await page.evaluate(() => {
        const A = window.__lf3dBillboardAtlas || {};
        const tex = A.texture;
        const img = tex && tex.image;
        return {
          sheetsReady: A.sheetsReady === true,
          realCount: Array.isArray(A.real) ? A.real.length : null,
          blocks: A.blocks ?? null,
          edge: img ? img.width : null,
          height: img ? img.height : null,
          isCompressedTexture: !!tex?.isCompressedTexture,
          compressed: A.compressed ?? null,
        };
      });
      rep.sheetsReady = st.sheetsReady;
      rep.realCount = st.realCount;
      rep.blocks = st.blocks;
      rep.edge = st.edge;
      rep.textureHeight = st.height;
      rep.isCompressedTexture = st.isCompressedTexture;
      rep.bound = st.compressed;
      rep.pass =
        rep.rendererValid && rep.astcSupported && rep.sheetsReady && st.isCompressedTexture &&
        !!st.compressed && st.compressed.format === "ASTC" && rep.jsErrors.length === 0 &&
        rep.notFound.length === 0 && st.edge === EDGE;
    } finally {
      await browser.close();
    }
  } catch (e) {
    rep.jsErrors.push(`probe: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    server.kill();
  }
  mkdirSync(resolve(outPath, ".."), { recursive: true });
  writeFileSync(outPath, JSON.stringify(rep, null, 2) + "\n");
  console.log(JSON.stringify({ pass: rep.pass, out: outPath, renderer: rep.rendererString, bound: rep.bound, edge: rep.edge, notFound: rep.notFound.length, jsErrors: rep.jsErrors.length, consoleInfo: rep.consoleInfo, waitMs: rep.waitMs }, null, 2));
  process.exit(rep.pass ? 0 : 1);
}

if (process.argv.includes("--verify-bind")) {
  await verifyBind();
}

// --- Haupt ---------------------------------------------------------------
const report = {
  script: "scripts/m11-atlas-ktx2-bake.mjs",
  at: new Date().toISOString(),
  edge: EDGE,
  rendererString: null,
  atlasStatus: null,
  checksum: null,
  quality: null,
  chosen: null,
  compressedBytes: null,
  levelCount: null,
  bakeSeconds: null,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build'.`);
  process.exit(1);
}
const astcenc = findAstcenc();
if (!astcenc) {
  console.error("FEHLER: astcenc nicht gefunden (env ASTCENC oder ~/tmp/m11-render3d-atlas-compress/package/bin/astcenc-avx2).");
  process.exit(1);
}
mkdirSync(TMP, { recursive: true });
mkdirSync(EVIDENCE, { recursive: true });

const t0 = Date.now();
const port = 6240 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

try {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const jsErrors = [];
  page.on("pageerror", (e) => jsErrors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("Failed to load resource")) jsErrors.push(`console: ${m.text()}`);
  });
  // ?noastc=1: RGBA8-Pfad erzwingen (in sprites.ts genau fuer die Bake-Extraktion
  // vorgesehen). Seit der Re-Bake ist der Guard GUELTIG — ohne den Flag tauscht
  // upgradeAtlasToAstc die DataTexture nach dem Sheet-Bind (~250 ms) gegen die
  // CompressedTexture, und `image.data` waere weg (Race beim naechsten Bake).
  await page.goto(`${base}/render3d/index.html?sim=bind&noastc=1`, { waitUntil: "load", timeout: 30000 });
  await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
  report.rendererString = await page.evaluate("window.__lf3d.rendererString");
  await page.waitForFunction(
    (edge) => {
      const A = window.__lf3dBillboardAtlas;
      return A && A.sheetsReady === true && A.texture?.image?.width === edge;
    },
    EDGE,
    { timeout: 30000 },
  );
  // ASTC-Upgrade im App-Lauf abwarten (der Upgrade-Tausch ändert texture.image →
  // Level-0-Daten sind identisch; wir lesen VOR dem Tausch: sheet-bind → direkt
  // extrahieren, der Tausch dispt nur die DataTexture. Sicherer Weg: sofort lesen.)
  const dump = await page.evaluate(async (edge) => {
    const A = window.__lf3dBillboardAtlas;
    const img = A.texture.image;
    const src = img.data;
    let bin = "";
    for (let i = 0; i < src.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, src.subarray(i, Math.min(i + 0x8000, src.length)));
    }
    return {
      w: img.width,
      h: img.height,
      b64: btoa(bin),
      blocks: A.blocks,
      real: A.real,
      statusBaked: A.baked,
      sheetsReady: A.sheetsReady,
    };
  }, EDGE);
  report.atlasStatus = {
    blocks: dump.blocks,
    classCount: dump.real?.length ?? null,
    baked: dump.statusBaked,
    sheetsReady: dump.sheetsReady,
    jsErrors: jsErrors.length,
  };
  await browser.close();

  const rgba = new Uint8Array(
    Array.from(Buffer.from(dump.b64, "base64")),
  );
  if (dump.w !== EDGE || dump.h !== EDGE) throw new Error(`Atlas ${dump.w}×${dump.h} ≠ ${EDGE}²`);
  report.checksum = fnv1a32(rgba);

  // Mip-Kette + ASTC
  const chain = mipChain(EDGE, EDGE, rgba);
  report.levelCount = chain.length;
  const src0 = { w: EDGE, h: EDGE, rgba };

  // QUALITÄTSGATE (vorab festgelegt): 6×6, wenn maxDiff ≤ 16 && pctDiffOver8
  // ≤ 0,1 % && PSNR ≥ 50 dB (Level 0); sonst 4×4.
  const candidates = {};
  for (const [bw, bh] of [[6, 6], [4, 4]]) {
    const blocks = encodeAstc(src0, bw, bh, astcenc, `l0-${bw}x${bh}`);
    const dec = decodeAstc(blocks, EDGE, EDGE, bw, bh, astcenc, `l0-${bw}x${bh}`);
    candidates[`${bw}x${bh}`] = compare(src0, dec);
  }
  const q6 = candidates["6x6"];
  const use = q6.maxDiff <= 16 && q6.pctDiffOver8 <= 0.1 && q6.psnrDb >= 50 ? { bw: 6, bh: 6 } : { bw: 4, bh: 4 };
  report.quality = { gate: "maxDiff<=16 && pctDiffOver8<=0.1 && psnr>=50 (Level 0) → 6x6, sonst 4x4", candidates };
  report.chosen = `${use.bw}x${use.bh}`;

  // Alle Level im gewählten Format encoden + VOLL-Ketten-Qualität (Level 0 + 1).
  // Qualität: -medium bis Level 2 (sichtbar im Nahband), -fast tiefer (Mips sind
  // beim Trilinear-Sampling ohnehin minifiziert; Flat-Content, kein Sichtverlust).
  const levels = [];
  for (let l = 0; l < chain.length; l++) {
    const quality = l <= 2 ? "-thorough" : "-fast";
    const blocks = encodeAstc(chain[l], use.bw, use.bh, astcenc, `final-${l}`, quality);
    if (l === 0 || l === 1) {
      const dec = decodeAstc(blocks, chain[l].w, chain[l].h, use.bw, use.bh, astcenc, `final-${l}`);
      const cmp = compare(chain[l], dec);
      report.quality[`chainL${l}`] = cmp;
      if (l === 0) {
        // Attribution: max-Diff je 384²-Block (Rezept-Bake vs. Humanoid-Sheet).
        const perBlock = [];
        for (let b = 0; b < 30; b++) {
          const bx = (b % 6) * 384, by = Math.floor(b / 6) * 384;
          let bmax = 0, bover8 = 0;
          for (let y = 0; y < 384; y++) {
            for (let x = 0; x < 384; x++) {
              const si = ((by + y) * EDGE + bx + x) * 4;
              for (let c = 0; c < 4; c++) {
                const d = Math.abs(chain[0].rgba[si + c] - dec.rgba[si + c]);
                if (d > bmax) bmax = d;
                if (d > 8) bover8++;
              }
            }
          }
          perBlock.push({ block: b, maxDiff: bmax, pctOver8: +((100 * bover8) / (384 * 384 * 4)).toFixed(3) });
        }
        report.quality.perBlock = perBlock;
        // Zell-Truth-PNGs je Block (2× nearest) für die art-director-Sichtprüfung
        const blockPx = 384;
        const blocksPerEdge = EDGE / blockPx;
        for (let b = 0; b < 30; b++) {
          const bx = (b % blocksPerEdge) * blockPx;
          const by = Math.floor(b / blocksPerEdge) * blockPx;
          const out = new Uint8Array(blockPx * 2 * blockPx * 2 * 4);
          for (let y = 0; y < blockPx * 2; y++) {
            for (let x = 0; x < blockPx * 2; x++) {
              const sx = bx + (x >> 1), sy = by + (y >> 1);
              const si = (sy * EDGE + sx) * 4;
              const di = (y * blockPx * 2 + x) * 4;
              out[di] = dec.rgba[si]; out[di + 1] = dec.rgba[si + 1];
              out[di + 2] = dec.rgba[si + 2]; out[di + 3] = dec.rgba[si + 3];
            }
          }
          writeFileSync(
            resolve(EVIDENCE, `zelltruth-astc-block${b}.png`),
            writePngRgba(blockPx * 2, blockPx * 2, out),
          );
        }
      }
    }
    levels.push({ data: blocks });
    report.compressedBytes = (report.compressedBytes ?? 0) + blocks.length;
  }

  const vkFormat = use.bw === 6 ? 162 : 158;
  const ktx2 = writeKtx2(vkFormat, use.bw, use.bh, EDGE, EDGE, levels);
  writeFileSync(OUT_KTX2, ktx2);
  // Sheet-Satz + Determinismus-Pins (K4-Vertrag): welcher Stand wurde gebacken?
  // sheets = sha256 je per-Typ-atlas.png (nur lesen, nie schreiben); der Test
  // rechnet dieselben Werte aus public/v2/enemies/*/atlas.png nach.
  const { createHash } = await import("node:crypto");
  const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
  const sheetDirRoot = resolve("public/v2/enemies");
  const sheets = {};
  for (const entry of readdirSync(sheetDirRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const p = resolve(sheetDirRoot, entry.name, "atlas.png");
    if (existsSync(p)) sheets[entry.name] = sha256(readFileSync(p));
  }
  const sheetSetSha256 = sha256(Object.keys(sheets).sort().map((t) => `${t}:${sheets[t]}`).join("\n"));
  const manifest = {
    vkFormat,
    blockW: use.bw,
    blockH: use.bh,
    edge: EDGE,
    blocks: report.atlasStatus.blocks,
    levelCount: levels.length,
    compressedBytes: report.compressedBytes,
    checksum: report.checksum,
    bakedAt: new Date().toISOString(),
    quality: report.quality,
    sheets,
    sheetSetSha256,
    ktx2Sha256: sha256(ktx2),
  };
  // payloadSha256 = Inhalt ohne Zeitstempel: zwei Laeufe muessen denselben
  // Wert liefern (Determinismus-Beleg, unabhaengig von bakedAt/ktx2Sha256).
  const { bakedAt: _bakedAt, ...payload } = manifest;
  manifest.payloadSha256 = sha256(JSON.stringify(payload));
  writeFileSync(OUT_JSON, JSON.stringify(manifest, null, 2) + "\n");
  report.bakeSeconds = +((Date.now() - t0) / 1000).toFixed(1);
  writeFileSync(resolve(EVIDENCE, "ktx2-bake-report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
} finally {
  server.kill();
}
