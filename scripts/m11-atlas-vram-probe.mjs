// m11-atlas-vram-probe.mjs — Lane m11-atlas-vram-perfcheck (K2), nachträglich
// parameterisiert für den cell96-FIX (Lane m11-atlas-cell96: EDGE 2304).
//
// iGPU-Beleglauf des kombinierten Billboard-Atlanten gegen
// `dist/render3d/index.html?sim=bind` (Muster scripts/m11-render3d-atlascap-probe.mjs).
//
// Misst/belegt:
// - WebGL-Renderer-String (Pflicht: Mesa Intel RPL-S — SwiftShader/llvmpipe
//   macht den Beleg ungültig, Dom-Wunsch 19:20Z).
// - Atlas-Status aus window.__lf3dBillboardAtlas: blocks, real, fallback, baked,
//   Texturgröße (Texture.image), generateMipmaps/minFilter (Mipmap-Vertrag).
// - VRAM-Ableitung in Bytes aus der GEMESSENEN Textur (keine Bauchzahl):
//   base = w*h*4 (RGBA8), +1/3 Mipmap-Kette → *4/3.
// - 0 JS-Fehler (pageerror + console.error, bekannte 404-propsGltf-Rauschfilter).
// - Kontext-FPS-Fenster 5 s (Hinweiszahl, KEIN Urteil — Urteil = VRAM-Budget).
//
// KEIN flock im Skript: Lauf MIT `flock -w 600 /home/ai/games/.lf-perf.lock`
// aufrufen (Regel: Sperre für alles mit FPS-Messung):
//   flock -w 600 /home/ai/games/.lf-perf.lock node scripts/m11-atlas-vram-probe.mjs --tag messung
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
const TAG = String(arg("tag", "messung"));
const EDGE = Number(arg("edge", "2304")); // erwartete Atlas-Kante px (cell96-FIX; Vorher-Lauf: --edge 3072)
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-atlas-vram-perfcheck");
const OUT = arg("out", resolve(EVIDENCE, `probe-${TAG}.json`));

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-atlas-vram-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  dist: DIST,
  url: null,
  rendererString: null,
  rendererValid: false,
  rendererIsMesaIntelRPLS: false,
  jsErrors: [],
  atlas: null, // __lf3dBillboardAtlas (blocks/real/fallback/baked + Texturdaten)
  vram: null, // aus gemessener Texturgröße abgeleitet
  info: null, // renderer.info.memory (Texturen/Geometrien)
  samples: [],
  fps: null,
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

const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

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
    mkdirSync(EVIDENCE, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`);
    });

    result.url = `${base}/render3d/index.html?sim=bind${process.argv.includes("--noastc") ? "&noastc=1" : ""}${process.argv.includes("--slow") ? "&slow=1" : ""}`;
    await page.goto(result.url, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });

    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    result.rendererIsMesaIntelRPLS = /mesa/i.test(result.rendererString ?? "") && /intel/i.test(result.rendererString ?? "");

    // Atlas-Status + gemessene Texturgröße + Mipmap-Vertrag.
    // Humanoid-Sheets binden ASYNCHRON nach Konstruktion (bindSheets) — Atlas-
    // Kante muss auf EDGE (Zellgröße × 6×6-Grid) anwachsen. Timeline-Poll: Status je 1 s
    // bis 30 s; danach ehrlich der Endstand (auch wenn Bind nicht greift).
    let sheetsReadyWait = `timeout-30s (Textur nie ${EDGE}² — Humanoid-Bind NICHT sichtbar)`;
    result.timeline = [];
    for (let s = 0; s < 30; s++) {
      const snap = await page.evaluate(() => {
        const A = window.__lf3dBillboardAtlas;
        if (!A) return null;
        const img = A.texture && A.texture.image;
        return {
          t: Math.round(performance.now()),
          blocks: A.blocks ?? null,
          realCount: Array.isArray(A.real) ? A.real.length : null,
          sheetsReady: A.sheetsReady ?? null,
          texW: img ? img.width : null,
        };
      });
      result.timeline.push(snap);
      if (snap && snap.texW === EDGE && snap.sheetsReady) {
        sheetsReadyWait = `ok (t=${snap.t} ms)`;
        break;
      }
      await page.waitForTimeout(1000);
    }
    result.sheetsReadyWait = sheetsReadyWait;
    result.atlas = await page.evaluate(() => {
      const A = window.__lf3dBillboardAtlas;
      if (!A) return null;
      const tex = A.texture;
      const img = tex && tex.image;
      return {
        blocks: A.blocks ?? null,
        real: A.real ?? null,
        fallback: A.fallback ?? null,
        baked: A.baked ?? null,
        sheetsReady: A.sheetsReady ?? null,
        // BillboardAtlasStatus: real = Klassen-Ids mit echtem Block,
        // fallback = Typ-Indizes ohne Block (Mock-Blöcke, im Plan auf 3 gekappt).
        classCount: Array.isArray(A.real) ? A.real.length : null,
        mockTypes: Array.isArray(A.fallback) ? A.fallback.length : null,
        textureImageW: img ? img.width : null,
        textureImageH: img ? img.height : null,
        isCompressedTexture: tex ? !!tex.isCompressedTexture : null,
        compressed: A.compressed ?? null, // { format, block, bytes, levels, rgba8Bytes }
        generateMipmaps: tex ? !!tex.generateMipmaps : null,
        minFilter: tex ? tex.minFilter : null,
        magFilter: tex ? tex.magFilter : null,
      };
    });

    result.info = await page.evaluate(() => {
      const m = window.__lf3d?.info?.memory;
      return m ? { textures: m.textures, geometries: m.geometries } : null;
    });

    // VRAM-Ableitung: komprimierter Pfad (ASTC-KTX2, gemessene Level-Bytes)
    // ODER RGBA8 (base = w*h*4; mipmap-Kette = +1/3).
    if (result.atlas && result.atlas.textureImageW) {
      const w = result.atlas.textureImageW;
      const h = result.atlas.textureImageH ?? w;
      const comp = result.atlas.compressed;
      if (comp && result.atlas.isCompressedTexture) {
        result.vram = {
          mode: "ASTC-ktx2",
          textureW: w,
          textureH: h,
          totalBytes: comp.bytes,
          totalMiB: +(comp.bytes / 1048576).toFixed(2),
          totalMB: +(comp.bytes / 1e6).toFixed(2),
          rgba8EquivalentBytes: comp.rgba8Bytes ?? null,
          block: comp.block ?? null,
          levels: comp.levels ?? null,
          blocksGrid: result.atlas.blocks,
          edgePx: w,
          formula: "komprimierte Level-Bytes aus Manifest (astcenc-Bake, gemessen)",
        };
      } else {
        const baseBytes = w * h * 4;
        const mipBytes = Math.floor(baseBytes / 3);
        result.vram = {
          mode: "RGBA8",
          textureW: w,
          textureH: h,
          rgbaBaseBytes: baseBytes,
          mipmapBytes: mipBytes,
          totalBytes: baseBytes + mipBytes,
          totalMiB: +((baseBytes + mipBytes) / 1048576).toFixed(2),
          totalMB: +((baseBytes + mipBytes) / 1e6).toFixed(2),
          blocksGrid: result.atlas.blocks,
          edgePx: result.atlas.textureImageW ?? null, // gemessen (kein Hardpin — Reviewer Sollte #1)
          blocksOccupied: (result.atlas.classCount ?? 0) + Math.min(3, Math.max(1, result.atlas.mockTypes ?? 0)),
          formula: "base = w*h*4 (RGBA8); mipmap-Kette = +1/3; total = base*4/3",
        };
      }
    }

    // Samples über ~8 s (Kontext: Atlas im realen Bind-Lauf in Nutzung).
    for (let s = 0; s < 16; s++) {
      const sample = await page.evaluate(() => {
        const B = window.__lf3dBillboards;
        const info = window.__lf3d?.info?.render;
        return {
          t: Math.round(performance.now()),
          meshCount: B && B.mesh ? B.mesh.count : null,
          calls: info ? info.calls : null,
          tris: info ? info.triangles : null,
          jsMs: window.__lf3d?.jsMs ? window.__lf3d.jsMs() : null,
        };
      });
      result.samples.push(sample);
      await page.waitForTimeout(500);
    }

    // Kontext-FPS-Fenster 5 s (KEIN Urteil, nur Hinweiszahl).
    const frames = await page.evaluate(
      (ms) =>
        new Promise((res) => {
          const times = [];
          let last = performance.now();
          const start = last;
          function tick(t) {
            times.push(t - last);
            last = t;
            if (t - start < ms) requestAnimationFrame(tick);
            else res(times);
          }
          requestAnimationFrame(tick);
        }),
      5000,
    );
    result.fps = {
      frames: frames.length,
      medianFrameMs: median(frames),
      medianFps: Math.min(1000 / median(frames), 120),
      windowMs: 5000,
      hinweis: "Kontextwert — Urteil dieser Lane ist VRAM-Budget, nicht FPS",
    };

    // Abnahme-Screenshot (Atlas in Nutzung, GAME-Kamera).
    const shot = await page.screenshot();
    writeFileSync(resolve(EVIDENCE, `atlas-${EDGE}-simbind-${TAG}.png`), shot);

    const realErrors = result.jsErrors.filter((e) => !e.includes("Failed to load resource")); // 404s: bekannte propsGltf-/v2-Fetches (vorbestehend, auch im atlascap-Probe gefiltert)
    const expectCompressed = process.argv.includes("--expect-compressed");
    result.expectCompressed = expectCompressed;
    result.pass =
      result.rendererValid &&
      result.rendererIsMesaIntelRPLS &&
      realErrors.length === 0 &&
      !!result.atlas &&
      result.atlas.baked === true &&
      result.atlas.sheetsReady === true &&
      result.atlas.textureImageW === EDGE &&
      (!expectCompressed || (result.atlas.isCompressedTexture === true && !!result.atlas.compressed));
  } finally {
    await browser.close();
  }
} catch (e) {
  result.jsErrors.push(`probe: ${e?.message ?? String(e)}`);
  result.pass = false;
} finally {
  server.kill();
  writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify({ pass: result.pass, out: OUT, renderer: result.rendererString, atlas: result.atlas, vram: result.vram, jsErrors: result.jsErrors.length, fps: result.fps }, null, 2));
  process.exit(result.pass ? 0 : 1);
}
