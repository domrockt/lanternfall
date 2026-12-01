#!/usr/bin/env node
/**
 * m11-render3d-aussenflaeche-tint — Probe für AD-Must-fix 5
 * (Außenfläche der Overview-Pose liest als Fläche statt Gelände).
 *
 * Rendert die Overview-Pose (CAM_SETUP.overview aus src/render3d/main.ts,
 * unverändert) bei 1280x720 und misst je Bildhälfte (links x<640, rechts x>=640):
 *   - flatShare      Anteil in der größten gleichfarbigen ±3-Luma-Band
 *   - distinctColors distinkte 8-Bit-RGB-Farben mit Anteil >= 0.02 % (+ Rohzahl)
 *   - lumaStd        Luma-Standardabweichung
 *   - edgeDensity    Sobel-Proxy: Anteil Innenpixel mit |Gx|+|Gy| > 24
 *
 * Aufruf:
 *   node scripts/m11-aussenflaeche-tint-probe.mjs --tag vorher
 *   node scripts/m11-aussenflaeche-tint-probe.mjs --tag nachher
 *
 * Schreibt PNG + JSON nach ~/games/.evidence/m11-render3d-aussenflaeche-tint/.
 * Keine FPS-/Echtzeit-Messung → kein flock (Lane-Regeln).
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const REPO = process.cwd();
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-render3d-aussenflaeche-tint");
const PORT = Number(process.env.LF_PROBE_PORT ?? 5391);
const WIDTH = 1280;
const HEIGHT = 720;

const [, , ...argv] = process.argv;
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const tag = arg("tag", "vorher");
if (!["vorher", "nachher"].includes(tag)) throw new Error(`--tag vorher|nachher (nicht ${tag})`);

async function main() {
  mkdirSync(EVIDENCE, { recursive: true });
  const vite = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
    { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
  );
  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) {
    try {
      ready = (await fetch(`http://127.0.0.1:${PORT}/src/render3d/index.html`)).ok;
    } catch {
      /* wartet */
    }
    if (!ready) await new Promise((res) => setTimeout(res, 250));
  }
  if (!ready) {
    vite.kill();
    throw new Error("dev server nicht bereit");
  }

  const browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-gpu-sandbox", "--enable-unsafe-webgpu"],
  });
  const errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
    });
    await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?res=host&sim=bind`, {
      waitUntil: "load",
    });
    await page.waitForFunction(() => window.__lf3d && window.__lf3d.propsReady, null, { timeout: 60000 });
    await new Promise((res) => setTimeout(res, 2500)); // Schatten/GLB-Texturen einschwingen
    const renderer = await page.evaluate(() => window.__lf3d.rendererString);
    if (/SwiftShader|llvmpipe|Software/i.test(renderer)) throw new Error(`INVALID_RENDERER: ${renderer}`);
    await page.evaluate(() => window.__lf3d.sight.setCamera("overview"));
    await new Promise((res) => setTimeout(res, 900));

    const pngPath = join(EVIDENCE, `${tag}-overview.png`);
    await page.screenshot({ path: pngPath });

    const b64 = readFileSync(pngPath).toString("base64");
    const metrics = await page.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await new Promise((res, rej) => {
        img.onload = res;
        img.onerror = rej;
      });
      const cv = document.createElement("canvas");
      cv.width = img.width;
      cv.height = img.height;
      const g = cv.getContext("2d");
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, cv.width, cv.height).data;
      const W = cv.width;
      const H = cv.height;
      const luma = new Float32Array(W * H);
      for (let i = 0, p = 0; i < d.length; i += 4, p++) {
        luma[p] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      }
      const measure = (x0, x1) => {
        const n = (x1 - x0) * H;
        // flatShare: größte ±3-Luma-Band
        const hist = new Uint32Array(256);
        let sum = 0;
        let sumSq = 0;
        for (let y = 0; y < H; y++) {
          for (let x = x0; x < x1; x++) {
            const L = Math.round(luma[y * W + x]);
            hist[Math.max(0, Math.min(255, L))]++;
            sum += L;
            sumSq += L * L;
          }
        }
        let maxBand = 0;
        for (let L = 0; L < 256; L++) {
          let c = 0;
          for (let k = Math.max(0, L - 3); k <= Math.min(255, L + 3); k++) c += hist[k];
          if (c > maxBand) maxBand = c;
        }
        const mean = sum / n;
        const lumaStd = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
        // distinctColors: exakte 8-Bit-RGB, nur Farben mit Anteil >= 0.02 %
        const need = Math.ceil(n * 0.0002);
        const colorCount = new Map();
        for (let y = 0; y < H; y++) {
          for (let x = x0; x < x1; x++) {
            const i = (y * W + x) * 4;
            const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
            colorCount.set(key, (colorCount.get(key) ?? 0) + 1);
          }
        }
        let distinct = 0;
        for (const c of colorCount.values()) if (c >= need) distinct++;
        // edgeDensity (Sobel-Proxy) auf Innenpixeln
        let edges = 0;
        let inner = 0;
        for (let y = 1; y < H - 1; y++) {
          for (let x = Math.max(1, x0); x < Math.min(W - 1, x1); x++) {
            const gx = luma[y * W + x + 1] - luma[y * W + x - 1];
            const gy = luma[(y + 1) * W + x] - luma[(y - 1) * W + x];
            if (Math.abs(gx) + Math.abs(gy) > 24) edges++;
            inner++;
          }
        }
        return {
          flatShare: +(maxBand / n).toFixed(4),
          distinctColors: distinct,
          rawDistinct: colorCount.size,
          lumaMean: +mean.toFixed(2),
          lumaStd: +lumaStd.toFixed(2),
          edgeDensity: +(edges / inner).toFixed(4),
        };
      };
      return { width: W, height: H, left: measure(0, W / 2), right: measure(W / 2, W) };
    }, b64);

    const json = {
      tag,
      renderer,
      cam: "CAM_SETUP.overview (src/render3d/main.ts)",
      width: WIDTH,
      height: HEIGHT,
      ...metrics,
      jsErrors: errors.splice(0),
      png: pngPath,
      created: new Date().toISOString(),
    };
    const jsonPath = join(EVIDENCE, `${tag}-overview.json`);
    writeFileSync(jsonPath, JSON.stringify(json, null, 2));
    console.log(`[probe] ${tag}: ${pngPath}`);
    console.log(`[probe] rechts flat ${json.right.flatShare} colors ${json.right.distinctColors} ` +
      `(${json.right.rawDistinct}) std ${json.right.lumaStd} edge ${json.right.edgeDensity}`);
    console.log(`[probe] links  flat ${json.left.flatShare} colors ${json.left.distinctColors} ` +
      `(${json.left.rawDistinct}) std ${json.left.lumaStd} edge ${json.left.edgeDensity}`);
    console.log(`[probe] renderer ${renderer}; jsErrors ${json.jsErrors.length} → ${jsonPath}`);
    await ctx.close();
  } finally {
    await browser.close();
    vite.kill();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
