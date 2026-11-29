// m11-atlas-reabnahme-probe.mjs — Lane m11-atlas-rezeptbakes-reabnahme.
//
// Kontakt-Shots je Atlas-Block (Probe-Modus --force-block N, Muster des
// Vorgänger-Probes scripts/m11-render3d-atlas-humanoid-probe.mjs): komplette
// Szene zeigt nur Instanzen des Typs mit Block N. Belege nach
// shots/abnahme/m11-atlas-reabnahme-* + Evidence-JSON je Shot (Renderer-String,
// JS-Fehler, Zuordnung). KEINE rAF/FPS-Zählung → kein flock.
//
// Aufruf:
//   node scripts/m11-atlas-reabnahme-probe.mjs --blocks 0,1,2
//       [--dist dist] [--seconds 3] [--viewport 1280x720]
//       [--out ~/games/.evidence/m11-atlas-rezeptbakes-reabnahme/]
//   Ohne --blocks: alle 14 Rezept-Blöcke (0-13).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const SECONDS = Number(arg("seconds", "3"));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const PREFIX = arg("prefix", "shots/abnahme/m11-atlas-reabnahme");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-atlas-rezeptbakes-reabnahme")));
const BLOCKS = (arg("blocks", "0-13") || "")
  .split(",")
  .flatMap((s) => {
    const [a, b] = s.split("-").map(Number);
    return b === undefined || Number.isNaN(b) ? [a] : Array.from({ length: b - a + 1 }, (_, i) => a + i);
  });

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-atlas-reabnahme-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  viewport: `${VW}x${VH}`,
  blocks: BLOCKS,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  shots: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 6140 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

try {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });
  try {
    mkdirSync(resolve(PREFIX, ".."), { recursive: true });
    mkdirSync(OUT, { recursive: true });
    const page = await browser.newPage({ viewport: { width: VW, height: VH } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`);
    });

    await page.goto(`${base}/render3d/index.html`, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    if (!result.rendererValid) throw new Error(`Renderer ungueltig: ${result.rendererString}`);

    for (const block of BLOCKS) {
      // Frische Seite je Block: die sight-Szene fliegt eine Kamerapath — der
      // Vorgänger-Probe schoss bei ~2,1 s (Breitansicht, k5/k5r2-Framing).
      await page.goto(`${base}/render3d/index.html`, { waitUntil: "load", timeout: 30000 });
      if (block >= 14) {
        // Sheet-Blöcke: Rebuild nach Sheet-Load abwarten (lokal, <1 s).
        await page
          .waitForFunction("window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true", null, { timeout: 8000 })
          .catch(() => result.jsErrors.push(`console: sheetsReady timeout (block ${block})`));
      }
      await page.waitForTimeout(1500);
      await page.evaluate((b) => {
        const D = (window).__lf3dBillboardAtlasDebug;
        if (D?.setBlockOverride) D.setBlockOverride(b);
        if (D?.setFacingOverride) D.setFacingOverride(0);
      }, block);
      await page.waitForTimeout(600);
      const shot = `${PREFIX}-block${block}-force-block${block}.png`;
      await page.screenshot({ path: shot });
      const entry = { block, shot };
      const status = await page.evaluate(() => {
        const A = (window).__lf3dBillboardAtlas;
        return { blocks: A?.status?.blocks, baked: A?.status?.baked, sheetsReady: A?.sheetsReady ?? false };
      });
      entry.atlas = status;
      result.shots.push(entry);
      console.log(`[reabnahme-probe] block=${block} shot=${shot}`);
    }
    result.pass = result.shots.length === BLOCKS.length && result.rendererValid;

    // --- Zell-Truth je Block: CPU-Atlas-Canvas (DataTexture-Image) croppen.
    // Die Blöcke (4×4 Zellen à CELL px; cell96-FIX: Block 384²) in voller
    // Auflösung, nearest 2× — Urteils-Beleg für Framing/Silhouette unabhängig
    // von der Spielkamera. Blockgröße aus der GEMESSENEN Textur ableiten
    // (img.width / blocks) statt 512 zu pinnen.
    await page.goto(`${base}/render3d/index.html`, { waitUntil: "load", timeout: 30000 });
    await page
      .waitForFunction("window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true", null, { timeout: 8000 })
      .catch(() => result.jsErrors.push("console: sheetsReady timeout (zell-truth)"));
    await page.waitForTimeout(800);
    const crops = await page.evaluate((blocks) => {
      const img = (window).__lf3dBillboardAtlas?.texture?.image;
      if (!img?.data) return [];
      const full = document.createElement("canvas");
      full.width = img.width;
      full.height = img.height;
      full.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
      const status = (window).__lf3dBillboardAtlas;
      const n = status.blocks;
      const bpx = img.width / n; // Block-Kante px (cell96: 384)
      const out = [];
      for (const b of blocks) {
        const bx = (b % n) * bpx;
        const by = Math.floor(b / n) * bpx;
        const cell = document.createElement("canvas");
        cell.width = bpx;
        cell.height = bpx;
        cell.getContext("2d").drawImage(full, bx, by, bpx, bpx, 0, 0, bpx, bpx);
        const zoom = document.createElement("canvas");
        zoom.width = bpx * 2;
        zoom.height = bpx * 2;
        const zctx = zoom.getContext("2d");
        zctx.imageSmoothingEnabled = false; // nearest, nie verzerren
        zctx.drawImage(cell, 0, 0, bpx * 2, bpx * 2);
        out.push({ block: b, png: zoom.toDataURL("image/png") });
      }
      return out;
    }, BLOCKS);
    const fs = await import("node:fs");
    for (const c of crops) {
      const p = resolve(OUT, `zelltruth-block${c.block}.png`);
      fs.writeFileSync(p, Buffer.from(c.png.split(",")[1], "base64"));
      result.zelltruth = result.zelltruth || [];
      result.zelltruth.push(p);
    }
  } finally {
    await browser.close();
  }
} catch (e) {
  result.error = String(e);
} finally {
  server.kill();
}

const jsonPath = resolve(OUT, `probe-blocks-${BLOCKS[0]}-${BLOCKS[BLOCKS.length - 1]}.json`);
writeFileSync(jsonPath, JSON.stringify(result, null, 2));
console.log(`[reabnahme-probe] pass=${result.pass} json=${jsonPath}`);
process.exit(result.pass ? 0 : 1);
