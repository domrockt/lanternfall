// m11-render3d-atlascap-probe.mjs — Lane m11-render3d-atlas-capacity-512 (K4).
//
// Host-Verify im 59.9-FPS-Format (Muster scripts/verify-3d.mjs): median FPS,
// Draw Calls, Tris, 0 JS-Fehler, WebGL-Renderer-String — hier gegen
// `dist/render3d/index.html?sim=bind` (echte Sim-Kette, wachsende Gegnerzahl).
//
// Belegt (Karte K2/K3):
// - (A) mesh.count wächst mit der Gegnerzahl (Samples über die Laufzeit; im
//   Vorher-Stand fehlt der Hook bzw. bleibt die Instanz-Zahl konstant —
//   sim-bind-Workaround rendert alle ENEMY_SOA_CAPACITY Slots).
// - (B) Minification: A/B am selben Szene-Bild — Atlas-Textur minFilter
//   trilinear (ausgeliefert) vs. erzwungen Nearest (Minification-Rauschen),
//   Metrik mean|Laplacian| im FERN-Region (Muster m11-render3d-details-probe,
//   wie m11-proto-atlas-512). Akzeptanz (VOR der Messung festgelegt):
//   laplacianTrilinear < laplacianNearest (Richtung), Zahlen werden dokumentiert,
//   nicht neu gewürfelt.
//
// KEIN flock im Skript: FPS-Läufe MIT `flock /home/ai/games/.lf-perf.lock`
// aufrufen (Regel: Mess-Sperre nur für FPS/Echtzeit):
//   flock -w 600 /home/ai/games/.lf-perf.lock node scripts/m11-render3d-atlascap-probe.mjs --tag vor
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
const SECONDS = Number(arg("seconds", "15"));
const TAG = String(arg("tag", "vor"));
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-atlas-capacity-512");
const OUT = arg("out", resolve(EVIDENCE, `probe-${TAG}.json`));
const BUDGET = { drawCalls: 120, triangles: 250000, jsMs: 5, fpsHard: 55, fpsTarget: 60 };

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-render3d-atlascap-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  dist: DIST,
  url: null,
  budget: BUDGET,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  atlas: null, // __lf3dBillboardAtlas-Status (Vertrag K3: blocks/real/fallback/baked)
  samples: [], // {t, meshCount, shadowCount, simCount, calls, tris}
  instancesHook: false,
  fps: null,
  abLaplacian: null, // { trilinear, nearest, region, einheit }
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

// mean |Laplacian| auf einem PNG-Base64, im Page-2D-Canvas (Muster
// m11-render3d-details-probe.mjs / m11-proto-atlas-512). FERN = obere
// Bildhälfte (overview-Kamera: Feld läuft zum Horizont, Gegner fern oben).
// Echte Funktion (KEIN String): page.evaluate(String) liefert die Funktion
// selbst statt des Aufruf-Ergebnisses (Probe-Iteration 2/2).
const laplacianFern = async (b64) => {
  const img = new Image();
  img.src = "data:image/png;base64," + b64;
  await img.decode();
  const cv = document.createElement("canvas");
  cv.width = img.width;
  cv.height = img.height;
  const ctx = cv.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
  const lum = (x, y) => {
    const i = (y * w + x) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };
  let sum = 0;
  let n = 0;
  const yMax = Math.floor(h * 0.5);
  for (let y = 1; y < yMax - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      sum += Math.abs(4 * lum(x, y) - lum(x - 1, y) - lum(x + 1, y) - lum(x, y - 1) - lum(x, y + 1));
      n++;
    }
  }
  return { mean: sum / n, px: n, region: "fern = obere Bildhälfte, Sampling-Schritt 2" };
};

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

    result.url = `${base}/render3d/index.html?sim=bind`;
    await page.goto(result.url, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    result.atlas = await page.evaluate(() => {
      const A = window.__lf3dBillboardAtlas;
      return A ? { ...A, texture: undefined } : null;
    });
    result.instancesHook = await page.evaluate("!!(window.__lf3dBillboards && window.__lf3dBillboards.mesh)");

    // Samples über die Laufzeit: Instanz-Zahl + renderer.info je 500 ms.
    const samples = Math.max(4, Math.floor((SECONDS * 1000) / 500));
    for (let s = 0; s < samples; s++) {
      const sample = await page.evaluate(() => {
        const B = window.__lf3dBillboards;
        const info = window.__lf3d?.info?.render;
        return {
          t: Math.round(performance.now()),
          meshCount: B && B.mesh ? B.mesh.count : null,
          shadowCount: B && B.shadows ? B.shadows.count : null,
          simCount: window.__lf3d?.simSource ? window.__lf3d.simSource.count() : null,
          calls: info ? info.calls : null,
          tris: info ? info.triangles : null,
          jsMs: window.__lf3d?.jsMs ? window.__lf3d.jsMs() : null,
        };
      });
      result.samples.push(sample);
      await page.waitForTimeout(500);
    }

    // FPS-Fenster (5 s, Muster verify-3d.mjs) — in der GAME-Kamera.
    const frames = await page.evaluate((ms) => new Promise((res) => {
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
    }), 5000);
    result.fps = {
      frames: frames.length,
      medianFrameMs: median(frames),
      medianFps: Math.min(1000 / median(frames), 120),
      minFps: Math.min(...frames.map((f) => 1000 / Math.max(f, 1))),
      windowMs: 5000,
    };

    // (B) A/B: Fern-Shot trilinear (ausgeliefert) → minFilter=Nearest erzwungen → nochmal.
    await page.evaluate("window.__lf3d.sight.setCamera('overview')");
    await page.waitForTimeout(1200); // Kamera-Wechsel einrasten
    const shotTriBuf = await page.screenshot();
    const tri = await page.evaluate(laplacianFern, shotTriBuf.toString("base64"));
    let nearest = null;
    const toggled = await page.evaluate(() => {
      const t = window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.texture;
      if (!t) return false;
      t.minFilter = 9728; // GL NEAREST (THREE.NearestFilter)
      t.needsUpdate = true;
      return true;
    });
    if (toggled) {
      await page.waitForTimeout(400); // Re-Upload + Frame
      const shotNearestBuf = await page.screenshot();
      nearest = await page.evaluate(laplacianFern, shotNearestBuf.toString("base64"));
      writeFileSync(resolve(EVIDENCE, `fern-trilinear-${TAG}.png`), shotTriBuf);
      writeFileSync(resolve(EVIDENCE, `fern-nearest-${TAG}.png`), shotNearestBuf);
    }
    result.abLaplacian = { trilinear: tri, nearest, toggled, hinweis: "Unterschied NUR Billboard-Atlas-Sampler (Terrain/Props unverändert)" };

    const lastSample = result.samples[result.samples.length - 1];
    const firstSample = result.samples[0];
    result.growth = {
      meshCount: { first: firstSample.meshCount, last: lastSample.meshCount },
      tris: { first: firstSample.tris, last: lastSample.tris },
      simCount: { first: firstSample.simCount, last: lastSample.simCount },
    };

    const realErrors = result.jsErrors.filter((e) => !e.includes("Failed to load resource")); // 404s: bekannte propsGltf-/v2-Fetches (vorbestehend)
    result.pass =
      result.rendererValid &&
      realErrors.length === 0 &&
      result.fps.medianFps >= BUDGET.fpsHard &&
      lastSample.calls !== null && lastSample.calls <= BUDGET.drawCalls &&
      lastSample.tris !== null && lastSample.tris <= BUDGET.triangles;

    writeFileSync(OUT, JSON.stringify(result, null, 2));
    console.log(`[atlascap-probe tag=${TAG}] renderer: ${result.rendererString}`);
    console.log(`[atlascap-probe tag=${TAG}] medianFps: ${result.fps.medianFps} · calls: ${lastSample.calls} · tris: ${lastSample.tris}`);
    console.log(`[atlascap-probe tag=${TAG}] growth: ${JSON.stringify(result.growth)}`);
    console.log(`[atlascap-probe tag=${TAG}] laplacian: ${JSON.stringify(result.abLaplacian)}`);
    console.log(`[atlascap-probe tag=${TAG}] jsErrors(real): ${realErrors.length} · PASS=${result.pass} → ${OUT}`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
if (!result.pass) process.exit(1);
