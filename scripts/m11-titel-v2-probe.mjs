/**
 * m11-titel-v2-probe.mjs — Lane m11-scenes-titel-charselect-v2 (K1/K4).
 *
 * Echter Game-Entry (dist/index.html, Phaser-Boot → Title): Screenshots der
 * Szene Title und CharSelect in 960x540 und 1280x720 + Bildmetrik
 * (Luma-Mittel, Luma-Quantile, warm/kuehl-Verteilung) je Shot und gegen die
 * ZIELBILD-Referenz (reine JS-PNG-Dekodierung, kein PIL). Renderer-String
 * wird mitgeschrieben (iGPU-Beleg, SwiftShader = ungültig).
 *
 *   node scripts/m11-titel-v2-probe.mjs [--label before|after] [--shots <dir>]
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Kein Deliverable: JSON/PNG nach
 * ~/games/.evidence/m11-scenes-titel-charselect-v2/ (--shots kopiert die
 * Abnahme-Shots zusätzlich nach shots/abnahme/).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-scenes-titel-charselect-v2")));
const SHOTS = arg("shots", null);
const DIST = resolve(arg("dist", "dist"));
const SIZES = [
  [960, 540],
  [1280, 720],
];

// ---------- reine JS-PNG-Dekodierung (RGB/RGBA 8-bit) ------------------------
function readPng(path) {
  const d = readFileSync(path);
  if (d.readUInt32BE(0) !== 0x89504e47) throw new Error("kein PNG");
  let pos = 8, w = 0, h = 0, ct = 0;
  let idat = Buffer.alloc(0);
  while (pos < d.length) {
    const len = d.readUInt32BE(pos);
    const typ = d.toString("ascii", pos + 4, pos + 8);
    const body = d.subarray(pos + 8, pos + 8 + len);
    if (typ === "IHDR") { w = body.readUInt32BE(0); h = body.readUInt32BE(4); ct = body[9]; }
    else if (typ === "IDAT") idat = Buffer.concat([idat, body]);
    else if (typ === "IEND") break;
    pos += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  const raw = zlib.inflateSync(idat);
  const stride = w * ch;
  const px = Buffer.alloc(w * h * ch);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[p++];
    const line = Buffer.from(raw.subarray(p, p + stride));
    p += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? line[i - ch] : 0;
      const b = prev[i];
      const c = i >= ch ? prev[i - ch] : 0;
      if (f === 1) line[i] = (line[i] + a) & 255;
      else if (f === 2) line[i] = (line[i] + b) & 255;
      else if (f === 3) line[i] = (line[i] + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        line[i] = (line[i] + pr) & 255;
      }
    }
    line.copy(px, y * stride);
    prev = line;
  }
  return { w, h, ch, px };
}

const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Bildmetrik: Luma-Mittel/Quantile + warm/kuehl-Verteilung (R>B = warm). */
function imageMetrics(img) {
  let n = 0, warm = 0, cool = 0;
  let warmR = 0, warmG = 0, warmB = 0, coolR = 0, coolG = 0, coolB = 0;
  const lum = [];
  for (let y = 0; y < img.h; y += 2) {
    for (let x = 0; x < img.w; x += 2) {
      const i = (y * img.w + x) * img.ch;
      const r = img.px[i], g = img.px[i + 1], b = img.px[i + 2];
      if (img.ch >= 4 && img.px[i + 3] < 16) continue;
      const L = luma(r, g, b);
      lum.push(L); n++;
      if (r > b) { warm++; warmR += r; warmG += g; warmB += b; }
      else { cool++; coolR += r; coolG += g; coolB += b; }
    }
  }
  lum.sort((a, b) => a - b);
  const q = (p) => lum[Math.round(p * (lum.length - 1))];
  const pct = (v) => Math.round((v / Math.max(1, warm + cool)) * 1000) / 10;
  const mean = (s, c) => Math.round(s / Math.max(1, c));
  return {
    lumaMeanPct: Math.round((lum.reduce((a, b) => a + b, 0) / lum.length / 255) * 1000) / 10,
    lumaP02Pct: Math.round((q(0.02) / 255) * 1000) / 10,
    lumaP98Pct: Math.round((q(0.98) / 255) * 1000) / 10,
    warmSharePct: pct(warm),
    coolSharePct: pct(cool),
    warmMeanRGB: [mean(warmR, warm), mean(warmG, warm), mean(warmB, warm)],
    coolMeanRGB: [mean(coolR, cool), mean(coolG, cool), mean(coolB, cool)],
  };
}

// ---------- Modus: zielbild (Referenzbänder an der Datei selbst) -------------
if (process.argv[2] === "zielbild") {
  const zb = join(homedir(), "games/coding-brain/Wissen/zielbild/ZIELBILD.png");
  const img = readPng(zb);
  const result = { script: "scripts/m11-titel-v2-probe.mjs", mode: "zielbild", at: new Date().toISOString(), zielbild: zb, size: [img.w, img.h], metrics: imageMetrics(img) };
  mkdirSync(OUT, { recursive: true });
  writeFileSync(resolve(OUT, "zielbild-metrics.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

// ---------- Modus: game (Title + CharSelect je Auflösung) --------------------
if (!existsSync(`${DIST}/index.html`)) {
  console.error(`FEHLER: ${DIST}/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const port = 5700 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${base}/index.html`); if (r.ok) return; } catch { /* bereit? */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

const result = {
  script: "scripts/m11-titel-v2-probe.mjs",
  mode: "game", label: LABEL, at: new Date().toISOString(),
  dist: DIST, resolutions: SIZES.map(([w, h]) => `${w}x${h}`),
  entryPath: "dist/index.html (Phaser-Boot → Title → Enter → CharSelect)",
  shots: {}, metrics: {}, zielbild: null,
  rendererString: null, rendererValid: false, errors: [], pass: false,
};

// ZIELBILD-Referenzmetrik mitschreiben (Vergleichsbasis Vorher/Nachher).
try {
  const zb = join(homedir(), "games/coding-brain/Wissen/zielbild/ZIELBILD.png");
  const zbImg = readPng(zb);
  result.zielbild = { path: zb, size: [zbImg.w, zbImg.h], metrics: imageMetrics(zbImg) };
} catch (e) { result.errors.push(`zielbild: ${e.message}`); }

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const [VW, VH] of SIZES) {
    const context = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
    await page.goto(`${base}/index.html`, { waitUntil: "load" });

    // Title-Szene: Boot + Lazy-Import + Loading abwarten (Canvas da, dann
    // frame-basiertes Settle — die Phaser-Canvas ist logisch skaliert, nicht
    // viewportgross, daher kein Groessen-Kriterium).
    await page.waitForSelector("canvas", { timeout: 20000 });
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 360) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));

    async function shoot(name, file) {
      const p = resolve(OUT, file);
      await page.screenshot({ path: p });
      result.shots[name] = p;
      const written = [p];
      if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); const s = resolve(SHOTS, file); copyFileSync(p, s); written.push(s); }
      return written[0];
    }

    const shotTitle = await shoot(`title-${VW}x${VH}`, `m11-titel-v2-${LABEL}-title-${VW}x${VH}.png`);
    result.metrics[`title-${VW}x${VH}`] = imageMetrics(readPng(shotTitle));

    // Enter → CharSelect (Title-Keyboard-Pfad: Enter = confirm = START).
    await page.keyboard.press("Enter");
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 120) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));
    const shotCs = await shoot(`charselect-${VW}x${VH}`, `m11-titel-v2-${LABEL}-charselect-${VW}x${VH}.png`);
    result.metrics[`charselect-${VW}x${VH}`] = imageMetrics(readPng(shotCs));
    await context.close();
  }

  // WebGL-Renderer-String der Umgebung (iGPU-Beleg, regelkonform).
  const context = await browser.newContext();
  const page = await context.newPage();
  result.rendererString = await page.evaluate(() => {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl) return null;
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    return dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  await context.close();

  result.pass = result.errors.length === 0;
  writeFileSync(resolve(OUT, `ist-metrics-${LABEL}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  result.errors.push(String(e));
  writeFileSync(resolve(OUT, `ist-metrics-${LABEL}.json`), JSON.stringify(result, null, 2));
  console.error(JSON.stringify(result, null, 2));
  process.exitCode = 1;
} finally {
  try { browser?.close(); } catch { /* egal */ }
  server.kill();
}
