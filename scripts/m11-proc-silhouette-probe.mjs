#!/usr/bin/env node
// m11-proc-silhouette-probe.mjs — Lane m11-assets-proc-silhouettes (K5).
//
// Headless-iGPU-Beleg: der Runtime-Bake (BillboardLayer, K3-Stand) backt die 3
// KORRIGIERTEN Prop-Rezepte (wolf/slime/crow, art-director Runde 1) in den
// kombinierten Atlas. Der Probe schneidet je Typ den 512²-Klassen-Block aus
// dem Atlas-Canvas — 4 Richtungs-Reihen × 4 Frame-Spalten à 128² — als
// Kontakt-Bogen. Der Zuschnitt nutzt dieselbe Zell-Mathematik wie
// atlasCellOrigin in src/render3d/sprites.ts (bitgleich, Test:
// tests/proc-silhouette.test.ts).
//
// Muster: scripts/m11-render3d-billboard-probe.mjs (nur gelesen) — statischer
// Server auf dist, Playwright-Chromium mit --use-angle=gles-egl (Intel-iGPU,
// SwiftShader/llvmpipe = FAIL, Stolperfallen 27.11.), Renderer-String im
// Evidence-JSON. Keine FPS-Messung → kein flock.
//
// Aufruf (nach `npm run build`):
//   node scripts/m11-proc-silhouette-probe.mjs
//   [--dist dist] [--out <evidence-probe.json>] [--prefix shots/m11-proc-silhouettes]
//
// Belege:
//   shots/m11-proc-silhouettes-{wolf,slime,crow}.png  (Kontaktbögen, 512²)
//   shots/m11-proc-silhouettes-atlas.png              (kombinierter Atlas 1024²)
//   ~/games/.evidence/m11-assets-proc-silhouettes/probe.json
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { execSync } from "node:child_process";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const WORKDIR = resolve(new URL("..", import.meta.url).pathname);
const DIST = resolve(WORKDIR, arg("dist", "dist"));
const PREFIX = arg("prefix", "shots/m11-proc-silhouettes");
const EVIDENCE_DIR = resolve(homedir(), "games/.evidence/m11-assets-proc-silhouettes");
const OUT = resolve(EVIDENCE_DIR, arg("out", "probe.json"));

// Rezept-IDs in Atlas-Block-Reihenfolge (billboards.ts REAL_CLASSES) und der
// Zell-Zuschnitt bitgleich zu atlasCellOrigin (sprites.ts).
const TYPES = ["wolf", "slime", "crow"];
const CELL = 128;
const COLS = 4;
const ROWS = 4;
const blockOrigin = (block, blocks) => {
  const blockX = block % blocks;
  const blockY = Math.floor(block / blocks);
  return { px: blockX * COLS * CELL, py: blockY * ROWS * CELL };
};

const result = {
  script: "scripts/m11-proc-silhouette-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  rendererString: null,
  rendererValid: false,
  atlas: null,
  sheets: [],
  jsErrors: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 5940 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

try {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    args: [
      "--use-angle=gles-egl", // Intel-iGPU statt SwiftShader (Stolperfallen 27.11.)
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
  try {
    mkdirSync(resolve(WORKDIR, PREFIX, ".."), { recursive: true });
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`);
    });

    await page.goto(`${base}/render3d/index.html`, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 30000 });
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");

    // Bake läuft im ersten rAF — Status + kombinierten Atlas-Canvas lesen.
    await page.waitForFunction("window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlasCanvas", null, { timeout: 30000 });
    await page.waitForTimeout(500);
    result.atlas = await page.evaluate(() => {
      const A = window.__lf3dBillboardAtlas;
      return {
        real: A.real,
        fallback: A.fallback,
        blocks: A.blocks,
        baked: A.baked,
        blocksPerType: A.blocksPerType,
      };
    });

    const atlasPng = `${PREFIX}-atlas.png`;
    const atlasInfo = await page.evaluate(() => {
      const src = window.__lf3dBillboardAtlasCanvas;
      if (src && typeof src.toDataURL === "function") {
        return { kind: "canvas", url: src.toDataURL("image/png") };
      }
      // DataTexture (Real-Bake): image = {data: Uint8Array, width, height} —
      // Reihe 0 = oben (flipY=false-Vertrag, identisch zur Canvas-Lesung).
      const img = src.image ?? src;
      if (!(img.data instanceof Uint8Array)) {
        return { kind: `unknown:${src?.constructor?.name}/${img?.constructor?.name}` };
      }
      const cv = document.createElement("canvas");
      cv.width = img.width;
      cv.height = img.height;
      const id = new ImageData(new Uint8ClampedArray(img.data.buffer, img.data.byteOffset, img.data.length), img.width, img.height);
      cv.getContext("2d").putImageData(id, 0, 0);
      return { kind: "canvas", url: cv.toDataURL("image/png") };
    });
    if (atlasInfo.kind !== "canvas") {
      throw new Error(`Atlas-Canvas nicht lesbar: ${atlasInfo.kind}`);
    }
    writeFileSync(
      resolve(WORKDIR, atlasPng),
      Buffer.from(String(atlasInfo.url).replace(/^data:image\/png;base64,/, ""), "base64"),
    );
    result.sheets.push(atlasPng);

    // Kontakt-Bogen je Typ: Block-Zuschnitt (bitgleich zu atlasCellOrigin).
    const blocks = Number(result.atlas.blocks) || 2;
    for (let t = 0; t < TYPES.length; t++) {
      const block = Number(result.atlas.blocksPerType[t]);
      const { px, py } = blockOrigin(block, blocks);
      const sheet = `${PREFIX}-${TYPES[t]}.png`;
      execSync(
        `convert "${resolve(WORKDIR, atlasPng)}" -crop ${COLS * CELL}x${ROWS * CELL}+${px}+${py} "${resolve(WORKDIR, sheet)}"`,
        { maxBuffer: 1 << 26 },
      );
      result.sheets.push(sheet);
    }

    result.pass =
      result.rendererValid &&
      result.atlas.baked === true &&
      Array.isArray(result.atlas.real) &&
      result.atlas.real.length === 3 &&
      result.jsErrors.filter((e) => !e.includes("Failed to load resource")).length === 0; // 404s: vorbestehende Asset-Fetches
    writeFileSync(OUT, JSON.stringify(result, null, 2));
    console.log(`[proc-silhouette-probe] renderer: ${result.rendererString}`);
    console.log(`[proc-silhouette-probe] atlas: ${JSON.stringify(result.atlas)}`);
    console.log(`[proc-silhouette-probe] sheets: ${result.sheets.join(", ")}`);
    console.log(`[proc-silhouette-probe] PASS=${result.pass} → ${OUT}`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
if (!result.pass) process.exit(1);
