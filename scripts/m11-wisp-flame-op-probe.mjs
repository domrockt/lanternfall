// m11-wisp-flame-op-probe.mjs — Lane m11-assets-wisp-flame-op (K3, #26584).
//
// Bewegtbild-Beleg für die Flammen-OP am wisp-Billboard (AD-FAIL K3 #26165,
// 2x gleicher Defekt: Beine/Füße am schwebenden Geist). Kein Forge-Re-Render —
// der committete 384²-Atlas (md5 d403b5f3..., Flammen-OP auf der f83d-Albedo)
// wird im ECHTEN Billboard-Pfad gezeigt:
//
//  1. Flammen-OP-Bewegtbild (Sprite-Ebene — die AD-Ebene der Defekt-Kette
//     luecken/w2, Kontaktbögen m11-gegner-luecken-wisp.png /
//     m11-gegner-nachbesser-w2-wisp.png): die 4 Hover-Frames der
//     Richtung S (Reihe 0) des COMMITTETEN 384²-Atlas (md5 d403b5f3...) aus
//     dem gebundenen Laufzeitpfad /v2/enemies/wisp/atlas.png, nearest 4x —
//     Tick-Sequenz shots/abnahme/m11-wisp-flame-op-flame-XX.png (+ GIF im
//     Evidence-Dir). Hover-/Schwebe-Pose sichtbar, kein Bein-Rest.
//  2. Spiel-Frame (sim=bind, force-block = wisp-Block, Sight-Camera closeup):
//     Tick-Sequenz m11-wisp-flame-op-game-XX.png — BEFUND (ehrlich): der
//     render3d-Billboard der Rezept-Klasse wisp wird PROZEDURAL aus
//     assets/recipes/enemies/wisp-prop.json gebacken (billboards.ts bindet
//     nur SHEET_CLASSES via loadSheetCanvas); der importierte Flame-Atlas
//     ist Deliverable/AD-Ebene, im Spiel-Billboard bisher NICHT gebunden
//     (Binding-Gap in docs/lanes/m11-assets-wisp-flame-op.md + requests.md).
//
// KEINE FPS-/Zeit-Messung → ohne flock. Evidence-JSON nach
// ~/games/.evidence/m11-assets-wisp-flame-op/; Abnahme-Shots nach shots/abnahme/.
//
// Aufruf: node scripts/m11-wisp-flame-op-probe.mjs [--dist dist] [--frames 10]
//         [--step 250] [--prefix shots/abnahme/m11-wisp-flame-op]
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && i + 1 < process.argv.length && !process.argv[i + 1].startsWith("--")) {
    return process.argv[i + 1];
  }
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.split("=").slice(1).join("=") : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const FRAMES = Number(arg("frames", "10"));
const STEP_MS = Number(arg("step", "250"));
const PREFIX = arg("prefix", "shots/abnahme/m11-wisp-flame-op");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-assets-wisp-flame-op")));
const VW = Number(String(arg("viewport", "1280x720")).split("x")[0]);
const VH = Number(String(arg("viewport", "1280x720")).split("x")[1]);

// Gate VOR der Messung festgelegt (Tempo-Regel): Bewegtbild muss leben
// (Mittlerer Pixel-diff auf 64×36-Sample > 0) und der Renderer darf kein
// Software-Rasterizer sein (Argus 28.11.: SwiftShader-Belege ungültig).
const GATE = {
  rendererMustNotMatch: /swiftshader|llvmpipe|software|basic render/i,
  frameDiffMin: 0.5, // 0-255-Skala, 64x36-Downsample — 0 = statisches Bild
  frames: FRAMES,
  stepMs: STEP_MS,
};

const result = {
  script: "scripts/m11-wisp-flame-op-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  viewport: `${VW}x${VH}`,
  pinned: GATE,
  rendererString: null,
  rendererValid: false,
  wispBlock: null,
  sheetReady: false,
  jsErrors: [],
  tickShots: [],
  frameDiffs: [],
  bewegtbildLebt: false,
  zellTruthShot: null,
  pass: false,
};

mkdirSync(OUT, { recursive: true });
mkdirSync(resolve(PREFIX, ".."), { recursive: true });

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build'.`);
  process.exit(1);
}

const port = 6540 + Math.floor(Math.random() * 200);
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

let browser = null;
try {
  const { chromium } = await loadPlaywright();
  browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
      result.jsErrors.push(`console: ${m.text()}`);
    }
  });

  await page.goto(`${base}/render3d/index.html?res=host&sim=bind&probe=1&noastc=1`, {
    waitUntil: "load",
    timeout: 30000,
  });
  await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
  result.rendererString = await page.evaluate("window.__lf3d.rendererString");
  result.rendererValid = !GATE.rendererMustNotMatch.test(result.rendererString ?? "");
  if (!result.rendererValid) throw new Error(`Renderer ungueltig: ${result.rendererString}`);

  // Atlas gebunden? (Humanoid-Sheets rebuild den kombinierten Atlas asynchron)
  await page.waitForFunction("window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true", null, {
    timeout: 15000,
  });
  result.sheetReady = true;

  // wisp-Block aus der SSOT ableiten: defIndex aus src/data (ENEMY_LIST) →
  // blocksPerType (billboards.ts, publishAtlasHook).
  const { ENEMY_LIST } = await import(resolve("src/data/enemies.ts"));
  const wispIdx = ENEMY_LIST.findIndex((e) => e.id === "wisp");
  if (wispIdx < 0) throw new Error("wisp fehlt in ENEMY_LIST");
  result.wispBlock = await page.evaluate((idx) => {
    const A = (window).__lf3dBillboardAtlas;
    return { type: idx, block: A.blocksPerType?.[idx] ?? null, blocks: A.blocks };
  }, wispIdx);
  if (result.wispBlock.block == null) throw new Error("blocksPerType ohne wisp-Block");

  // Force-Block: ALLE Billboards rendern wisp-Zellen (Spiel-Frame, echte Sim).
  await page.evaluate((b) => {
    const D = (window).__lf3dBillboardAtlasDebug;
    D.setBlockOverride(b);
    D.setFacingOverride(0);
    (window).__lf3d.sight.setCamera("closeup");
  }, result.wispBlock.block);

  // Gegner sammeln sich um den Spieler (sim=bind) — kurz laufen lassen.
  await page.waitForTimeout(3000);

  // ---- Flammen-OP-Bewegtbild (Sprite-Ebene): 4 Hover-Frames, Richtung S,
  //      aus dem gebundenen Laufzeitpfad /v2/enemies/wisp/atlas.png ----
  const flameFrames = await page.evaluate(async () => {
    const img = new Image();
    img.src = `/v2/enemies/wisp/atlas.png?t=${Date.now()}`; // kein Browser-Cache
    await img.decode();
    const cell = img.width / 4; // 384² → 96px-Zellen
    const cv = document.createElement("canvas");
    cv.width = cell;
    cv.height = cell;
    const ctx = cv.getContext("2d");
    const out = [];
    for (let f = 0; f < 4; f++) {
      ctx.clearRect(0, 0, cell, cell);
      ctx.drawImage(img, f * cell, 0, cell, cell, 0, 0, cell, cell);
      const zoom = document.createElement("canvas");
      zoom.width = cell * 4; // nearest 4x (vergrößern, nie verzerren)
      zoom.height = cell * 4;
      const zctx = zoom.getContext("2d");
      zctx.imageSmoothingEnabled = false;
      zctx.drawImage(cv, 0, 0, cell, cell, 0, 0, cell * 4, cell * 4);
      out.push(zoom.toDataURL("image/png"));
    }
    return out;
  });
  result.flameFrames = [];
  for (let f = 0; f < flameFrames.length; f++) {
    const shot = `${PREFIX}-flame-${f}.png`;
    writeFileSync(
      resolve(shot),
      Buffer.from(flameFrames[f].replace(/^data:image\/png;base64,/, ""), "base64"),
    );
    result.flameFrames.push(shot);
  }

  // ---- Spiel-Frame Tick-Sequenz (Bewegtbild, sekundär: prozeduraler
  //      Rezept-Billboard, Binding-Gap-Doku) — schwere Vollframes nach
  //      Evidence (kein Deliverable), nicht nach shots/abnahme. ----
  const sample = () =>
    page.evaluate(() => {
      const cv = document.querySelector("canvas");
      const s = document.createElement("canvas");
      s.width = 64;
      s.height = 36;
      const ctx = s.getContext("2d");
      ctx.drawImage(cv, 0, 0, 64, 36);
      return Array.from(ctx.getImageData(0, 0, 64, 36).data);
    });
  let prev = await sample();
  for (let i = 0; i < FRAMES; i++) {
    const shot = resolve(OUT, "game-frame", `m11-wisp-flame-op-game-${String(i).padStart(2, "0")}.png`);
    await page.screenshot({ path: shot });
    result.tickShots.push(shot);
    await page.waitForTimeout(STEP_MS);
    const cur = await sample();
    let acc = 0;
    for (let p = 0; p < prev.length; p++) acc += Math.abs(cur[p] - prev[p]);
    result.frameDiffs.push(Number((acc / (prev.length / 4)).toFixed(3))); // Mittel je Pixel (0-255)
    prev = cur;
  }
  const meanDiff = result.frameDiffs.reduce((a, b) => a + b, 0) / result.frameDiffs.length;
  result.meanFrameDiff = Number(meanDiff.toFixed(3));
  result.bewegtbildLebt = meanDiff > GATE.frameDiffMin;

  // Flammen-Frames: Hover-Animation muss sichtbar sein (Frames unterscheiden
  // sich) — Samples (24×24 RGBA) je Frame, Diff in Node.
  const flameSamples = await page.evaluate(async () => {
    const img = new Image();
    img.src = `/v2/enemies/wisp/atlas.png?nocache=${Date.now()}`;
    await img.decode();
    const cell = img.width / 4;
    const s = document.createElement("canvas");
    s.width = 24;
    s.height = 24;
    const sctx = s.getContext("2d");
    const out = [];
    for (let f = 0; f < 4; f++) {
      sctx.clearRect(0, 0, 24, 24);
      sctx.drawImage(img, f * cell, 0, cell, cell, 0, 0, 24, 24);
      out.push(Array.from(sctx.getImageData(0, 0, 24, 24).data));
    }
    return out;
  });
  result.flameDiffs = [];
  for (let f = 1; f < flameSamples.length; f++) {
    let acc = 0;
    const a = flameSamples[f - 1];
    const b = flameSamples[f];
    for (let p = 0; p < a.length; p++) acc += Math.abs(a[p] - b[p]);
    result.flameDiffs.push(Number((acc / (a.length / 4)).toFixed(3)));
  }
  const flameMean = result.flameDiffs.reduce((x, y) => x + y, 0) / Math.max(1, result.flameDiffs.length);
  result.flameAnimLebt = flameMean > GATE.frameDiffMin;

  // ---- Zell-Truth: wisp-Block aus der CPU-Textur, 2x nearest ----
  // noastc=1 (s. URL): RGBA8-DataTexture erzwingen — der ASTC-Upgrade tauscht
  // die Textur gegen komprimierte Daten (image ohne .data, nicht drawbar).
  const crop = await page.evaluate((blk) => {
    const A = (window).__lf3dBillboardAtlas;
    const img = A.texture?.image;
    if (!img) return null;
    const full = document.createElement("canvas");
    full.width = img.width;
    full.height = img.height;
    const fctx = full.getContext("2d");
    if (img.data) {
      // ImageData-Variante (Atlas aus rohen Pixeln gebaut)
      fctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
    } else {
      // Canvas-Variante (kombinierter Atlas: buildAtlasOrMock zeichnet Canvas-Zellen)
      fctx.drawImage(img, 0, 0);
    }
    const n = A.blocks;
    const bpx = img.width / n;
    const bx = (blk % n) * bpx;
    const by = Math.floor(blk / n) * bpx;
    const zoom = document.createElement("canvas");
    zoom.width = bpx * 2;
    zoom.height = bpx * 2;
    const zctx = zoom.getContext("2d");
    zctx.imageSmoothingEnabled = false; // nearest, nie verzerren
    zctx.drawImage(full, bx, by, bpx, bpx, 0, 0, bpx * 2, bpx * 2);
    return zoom.toDataURL("image/png");
  }, result.wispBlock.block);
  if (crop) {
    result.zellTruthShot = `${PREFIX}-zelltruth-block${result.wispBlock.block}.png`;
    writeFileSync(
      resolve(result.zellTruthShot),
      Buffer.from(crop.replace(/^data:image\/png;base64,/, ""), "base64"),
    );
  }

  result.pass =
    result.rendererValid &&
    result.sheetReady &&
    result.flameFrames.length === 4 &&
    result.flameAnimLebt &&
    result.tickShots.length === FRAMES &&
    result.bewegtbildLebt &&
    result.jsErrors.length === 0;
} catch (e) {
  result.jsErrors.push(`fatal: ${e?.message ?? e}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

writeFileSync(resolve(OUT, "probe.json"), JSON.stringify(result, null, 1) + "\n");
console.log(JSON.stringify({ pass: result.pass, renderer: result.rendererString, wispBlock: result.wispBlock, meanFrameDiff: result.meanFrameDiff, jsErrors: result.jsErrors.length }, null, 1));
process.exit(result.pass ? 0 : 2);
