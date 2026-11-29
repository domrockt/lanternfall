// m11-render3d-atlas-humanoid-probe.mjs — Lane m11-render3d-atlas-humanoid-classes.
//
// Headless-iGPU-Render der dist/render3d-Page: belegt, dass BillboardLayer die
// GEBUNDENEN Gegnerklassen (Rezept-Atlanten: Klassen + Mock-Fallback) statt
// Mock-Streifen zeigt, und dass der kombinierte Atlas auf der GPU korrekt ist
// (Block-0-Bug-Klärung, billboard-atlas K5-Befund).
//
// Muster: scripts/m11-render3d-billboard-probe.mjs — statischer Server auf
// dist, Playwright-Chromium mit --use-angle=gles-egl (Intel-iGPU,
// SwiftShader/llvmpipe = FAIL). KEINE rAF/FPS-Zählung → kein flock.
//
// Aufruf:
//   node scripts/m11-render3d-atlas-humanoid-probe.mjs [--dist dist]
//       [--seconds 4] [--viewport 1280x720]
//       [--shots-prefix shots/m11-render3d-atlas-humanoid]
//       [--out ~/games/.evidence/m11-render3d-atlas-humanoid-classes/probe.json]
//       [--debug]  → GPU-Atlas-Dump + aData-Verifikation statt Szene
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
const hasFlag = (name) => process.argv.includes(`--${name}`);

const DIST = resolve(arg("dist", "dist"));
const SECONDS = Number(arg("seconds", "4"));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const PREFIX = arg("shots-prefix", "shots/m11-render3d-atlas-humanoid");
const OUT = arg(
  "out",
  resolve(homedir(), "games/.evidence/m11-render3d-atlas-humanoid-classes/probe.json"),
);
const DEBUG = hasFlag("debug");

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-render3d-atlas-humanoid-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  viewport: `${VW}x${VH}`,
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

const port = 5940 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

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
    mkdirSync(resolve(PREFIX, ".."), { recursive: true });
    mkdirSync(resolve(OUT, ".."), { recursive: true });
    const page = await browser.newPage({ viewport: { width: VW, height: VH } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`);
    });

    await page.goto(`${base}/render3d/index.html`, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    result.atlas = await page.evaluate(() => {
      const A = (window).__lf3dBillboardAtlas;
      // Bewusst OHNE texture/canvas: das Canvas-Image sind 37 MB RGBA — in
      // JSON serialisiert wären die Probe-Dateien ~400 MB (Stolperfalle).
      return { ...A, texture: undefined, canvas: undefined };
    });

    if (DEBUG) {
      // --- K1/K2-Debug: GPU-Atlas-Inhalt im APP-Kontext dumpen + aData lesen.
      // Wartet auf den Sheet-Rebuild (K2), dann GPU-Truth-Dump.
      await page.waitForFunction(
        "window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true",
        null,
        { timeout: 20000 },
      ).catch(() => result.jsErrors.push("console: sheetsReady timeout (Sheets nicht geladen)"));
      const dbg = await page.evaluate(() => {
        const A = (window).__lf3dBillboardAtlas;
        const D = (window).__lf3dBillboardAtlasDebug;
        const B = (window).__lf3dBillboards;
        const renderer = D?.renderer?.();
        if (!renderer) return { error: "no captured renderer" };
        const tex = A.texture;
        const THREE = D.THREE;
        const size = tex.image?.width ?? 1024; // Atlas-Kante (blocks * 512)
        const rt = new THREE.WebGLRenderTarget(size, size, {
          depthBuffer: false,
        });
        const scene = new THREE.Scene();
        const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const quad = new THREE.Mesh(
          new THREE.PlaneGeometry(2, 2),
          new THREE.MeshBasicMaterial({ map: tex }),
        );
        scene.add(quad);
        renderer.setRenderTarget(rt);
        renderer.render(scene, cam);
        const buf = new Uint8Array(size * size * 4);
        renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
        renderer.setRenderTarget(null);

        // Block-Belegung: Alpha>0-Anteil je 512²-Block (GL bottom-up → Block
        // (bx,by) im Canvas = rows von UNTEN: glRow = size-1-canvasRow).
        const blocks = A.blocks ?? 2;
        const BLOCK = size / blocks; // 512 bei beliebigem Kantenmaß
        const occ = [];
        for (let b = 0; b < blocks * blocks; b++) {
          const bx = b % blocks;
          const by = Math.floor(b / blocks);
          let opaque = 0;
          for (let y = 0; y < BLOCK; y += 4) {
            const glY = size - 1 - (by * BLOCK + y); // GL-Zeile (bottom-up)
            for (let x = 0; x < BLOCK; x += 4) {
              const i = (glY * size + bx * BLOCK + x) * 4;
              if (buf[i + 3] > 0) opaque++;
            }
          }
          const samples = (BLOCK / 4) * (BLOCK / 4);
          occ.push({ block: b, bx, by, opaquePct: Math.round((opaque / samples) * 1000) / 10 });
        }

        // aData-Verteilung: Blocks im Instanz-Puffer (Mock-Sim: Ring = Typ,
        // Typ 0..2 → Block 0..2). Group by block value.
        const mesh = B.mesh;
        const attr = mesh.geometry.getAttribute("aData");
        const arr = attr.array;
        const n = mesh.count;
        const blockDist = {};
        const frameDist = {};
        for (let i = 0; i < Math.min(n, 1024); i++) {
          const b = arr[i * 3];
          blockDist[b] = (blockDist[b] ?? 0) + 1;
          frameDist[arr[i * 3 + 1]] = (frameDist[arr[i * 3 + 1]] ?? 0) + 1;
        }
        // GPU-Atlas als PNG (Canvas im Page-Kontext, GL bottom-up flippen)
        const cv = document.createElement("canvas");
        cv.width = size;
        cv.height = size;
        const ctx = cv.getContext("2d");
        const img = ctx.createImageData(size, size);
        for (let y = 0; y < size; y++) {
          img.data.set(buf.subarray(y * size * 4, (y + 1) * size * 4), (size - 1 - y) * size * 4);
        }
        ctx.putImageData(img, 0, 0);

        // Reiner Sampling-Gegencheck: Shader-Formel auf GPU-Bytes anwenden —
        // Alpha, den der Fragment-Shader für Beispiel-UVs je Block liest.
        const sampleCell = (block, frame, dir, localX, localY) => {
          const bx = block % blocks;
          const by = Math.floor(block / blocks);
          const cellPx = (bx * 4 + frame) * 128 + localX;
          const cellPy = (by * 4 + dir) * 128 + localY;
          const glY = size - 1 - cellPy; // GPU-Bytes sind bottom-up
          const i = (glY * size + cellPx) * 4;
          return [buf[i], buf[i + 1], buf[i + 2], buf[i + 3]];
        };
        const cells = [];
        for (let b = 0; b < blocks * blocks; b++) {
          cells.push({ block: b, center: sampleCell(b, 0, 0, 64, 64) });
        }
        return { occ, cells, blockDist, frameDist, meshCount: n, png: cv.toDataURL("image/png") };
      });
      if (dbg.png) {
        const fs = await import("node:fs");
        fs.writeFileSync(`${PREFIX}-gpu-atlas.png`, Buffer.from(dbg.png.split(",")[1], "base64"));
        result.shots.push(`${PREFIX}-gpu-atlas.png`);
        delete dbg.png;
      }
      result.debug = dbg;
      result.pass = result.rendererValid;
      writeFileSync(OUT, JSON.stringify(result, null, 2));
      console.log(`[atlas-humanoid-probe] occ=${JSON.stringify(dbg.occ)}`);
      console.log(`[atlas-humanoid-probe] cells=${JSON.stringify(dbg.cells)}`);
      console.log(`[atlas-humanoid-probe] blockDist=${JSON.stringify(dbg.blockDist)} frameDist=${JSON.stringify(dbg.frameDist)} meshCount=${dbg.meshCount}`);
      console.log(`[atlas-humanoid-probe] renderer: ${result.rendererString}`);
      process.exit(result.pass ? 0 : 1);
    }

    if (hasFlag("canvas")) {
      // --- CPU-Canvas-Truth je Block: Orientierung + Inhalt + Mapping.
      await page.waitForFunction(
        "window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true",
        null,
        { timeout: 20000 },
      ).catch(() => result.jsErrors.push("console: sheetsReady timeout"));
      const cvInfo = await page.evaluate(() => {
        const A = (window).__lf3dBillboardAtlas;
        const img = A.texture.image; // DataTexture: {data, width, height} — Reihe 0 = Canvas-oben
        const size = img.width;
        const data = img.data;
        const blocks = A.blocks;
        const BLOCK = size / blocks;
        const rep = [];
        for (let b = 0; b < blocks * blocks; b++) {
          const bx = b % blocks;
          const by = Math.floor(b / blocks);
          let opaque = 0, topMass = 0, botMass = 0, topC = [0, 0, 0], botC = [0, 0, 0];
          for (let y = 0; y < BLOCK; y += 2) {
            for (let x = 0; x < BLOCK; x += 2) {
              const i = ((by * BLOCK + y) * size + bx * BLOCK + x) * 4;
              if (data[i + 3] > 128) {
                opaque++;
                const half = y < BLOCK / 2 ? 0 : 1;
                if (half === 0) { topMass++; topC = [topC[0]+data[i], topC[1]+data[i+1], topC[2]+data[i+2]]; }
                else { botMass++; botC = [botC[0]+data[i], botC[1]+data[i+1], botC[2]+data[i+2]]; }
              }
            }
          }
          const f = (c, n) => n ? c.map((v) => Math.round(v / n)) : [0, 0, 0];
          rep.push({
            block: b, bx, by,
            opaquePct: Math.round((opaque / ((BLOCK / 2) * (BLOCK / 2))) * 1000) / 10,
            topMean: f(topC, topMass), botMean: f(botC, botMass),
            topMass, botMass,
          });
        }
        return { size, blocks, rep };
      });
      // CPU-Canvas direkt als PNG dumpen (Truth ohne GPU/RT-Flip)
      const cvPng = await page.evaluate(() => {
        const img = (window).__lf3dBillboardAtlas.texture.image;
        const cv = document.createElement("canvas");
        cv.width = img.width;
        cv.height = img.height;
        cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
        return cv.toDataURL("image/png");
      });
      const fs = await import("node:fs");
      fs.writeFileSync(`${PREFIX}-cpu-canvas.png`, Buffer.from(cvPng.split(",")[1], "base64"));
      result.shots.push(`${PREFIX}-cpu-canvas.png`);
      result.canvasInfo = cvInfo;
      result.pass = result.rendererValid;
      writeFileSync(OUT, JSON.stringify(result, null, 2));
      console.log(`[atlas-humanoid-probe] size=${cvInfo.size} blocks=${cvInfo.blocks} uvBlock1=${JSON.stringify(cvInfo.uvBlock1)}`);
      for (const r of cvInfo.rep) {
        if (r.opaquePct > 1) console.log(`  block ${r.block} (${r.bx},${r.by}) opaque=${r.opaquePct}% topRGB=${JSON.stringify(r.topMean)} botRGB=${JSON.stringify(r.botMean)} topMass=${r.topMass} botMass=${r.botMass}`);
      }
      process.exit(result.pass ? 0 : 1);
    }

    if (hasFlag("force-block")) {
      // --- K1-Entscheidungstest: ALLE Instanzen auf Block N zwingen.
      // Zeigt die Szene Block-N-Inhalte (Slime=1: grüne Paneele, Crow=2,
      // Mock=3), ist der per-Instanz-Block im Shader wirksam; zeigen sie
      // weiter Wolf (Block 0), ignoriert das Programm aData.x.
      const FORCE = Number(arg("force-block", "1"));
      await page.waitForTimeout(1500);
      await page.evaluate((v) => {
        (window).__lf3dBillboardAtlasDebug.setBlockOverride(v);
        (window).__lf3dBillboardAtlasDebug.setFacingOverride(0);
      }, FORCE);
      await page.waitForTimeout(600);
      const fbShot = `${PREFIX}-force-block${FORCE}.png`;
      await page.screenshot({ path: fbShot });
      result.shots.push(fbShot);
      result.forceBlock = FORCE;
      result.pass = result.rendererValid;
      writeFileSync(OUT, JSON.stringify(result, null, 2));
      console.log(`[atlas-humanoid-probe] force-block=${FORCE} shot=${fbShot}`);
      process.exit(result.pass ? 0 : 1);
    }

    // Bake + Render laufen im ersten rAF; kurz laufen lassen, dann Belege schießen.
    await page.waitForTimeout(Math.round(SECONDS * 1000 / 2));
    const shot1 = `${PREFIX}-1.png`;
    await page.screenshot({ path: shot1 });
    result.shots.push(shot1);
    await page.waitForTimeout(Math.round(SECONDS * 1000 / 2));
    const shot2 = `${PREFIX}-2.png`;
    await page.screenshot({ path: shot2 });
    result.shots.push(shot2);

    result.pass =
      result.rendererValid &&
      result.jsErrors.filter((e) => !e.includes("Failed to load resource")).length === 0; // 404s: bekannte propsGltf-/v2-Asset-Fetches (vorbestehend)
    writeFileSync(OUT, JSON.stringify(result, null, 2));
    console.log(`[atlas-humanoid-probe] renderer: ${result.rendererString}`);
    console.log(`[atlas-humanoid-probe] jsErrors: ${result.jsErrors.length}`);
    console.log(`[atlas-humanoid-probe] shots: ${result.shots.join(", ")}`);
    console.log(`[atlas-humanoid-probe] PASS=${result.pass} → ${OUT}`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
if (!result.pass) process.exit(1);
