/**
 * m11-render3d-post-probe.mjs — Lane m11-render3d-post-grade (K1/K3).
 *
 * Misst die Post-Pipeline des HD-2D-Ports (src/render3d/post.ts, Muster:
 * scripts/m11-render3d-details-probe.mjs — gelesen, nicht geändert) mit/ohne
 * Post-Pass (Debug-Schalter ?post=0 in src/render3d/main.ts, Z. 139).
 *
 * Pro Bedingung (post=1 / post=0):
 *  - Shots game/fern/nah bei 640x360 (Viewport 1:1 → Screenshot = Bufferpixel)
 *  - Metrik je Shot: Near-White-% (min(R,G,B) >= 200, M10-Tor 4,16 %, übertragen
 *    auf den 3D-Output), Luminanz-Statistik + Michelson-Kontrast (p98/p2),
 *    mean |Laplacian| (Kompatibilität zur details-filter-Lane)
 *  - Post-Renderzeit: rAF-Frame-Intervall (avg/p95, 120 Frames) + JS-ms
 *    (window.__lf3d.jsMs, Budget §10) + renderer.info (Draw Calls/Dreiecke)
 *
 * KEIN Hebel wird gedreht — reine Ist-Messung (Argus 27.11.).
 *
 * Aufruf:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-render3d-post-probe.mjs \
 *     [--dist dist] [--label before|after] \
 *     [--out ~/games/.evidence/m11-render3d-post-grade]
 *
 * Ergebnis: <out>/post-<label>.json + post-<label>-{with,without}-post-{game,fern,nah}.png
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-post-grade")));
const VW = 640; // Stufe A: 640x360 @ 128 Texel/m (Dom 21:45Z)
const VH = 360;
const NEAR_WHITE_GATE_PCT = 4.16; // M10-Tor, auf 3D-Output übertragen

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-render3d-post-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  stage: "A (Buffer 640x360 @ 128 Texel/m, Viewport 1:1)",
  nearWhiteGate: { thresholdPct: NEAR_WHITE_GATE_PCT, definition: "min(R,G,B) >= 200" },
  cameras: { game: "Spiel-Kamera (nah, dist 14)", fern: "overview (fern, Welt-Kamera)", nah: "closeup (dist 7.5)" },
  errors: [],
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  withPost: null,
  withoutPost: null,
  postDelta: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 5700 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

// Metrik auf einem PNG-Data-URL im Page-2D-Canvas (wie m11-render3d-details-probe).
// Near-White wie M10: min(R,G,B) >= 200. Kontrast: Michelson (p98 - p2)/(p98 + p2)
// auf Luminanz. mean |Laplacian| wie details-probe (Sampling-Schritt 2).
const METRIC_FN = `
  async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
    let nearWhite = 0, n = 0;
    const lumArr = [];
    const lum = (x, y) => {
      const i = (y * w + x) * 4;
      return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    };
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const mn = Math.min(data[i], data[i + 1], data[i + 2]);
        if (mn >= 200) nearWhite++;
        lumArr.push(lum(x, y));
        n++;
      }
    }
    lumArr.sort((a, b) => a - b);
    const q = (p) => lumArr[Math.min(lumArr.length - 1, Math.max(0, Math.round(p * (lumArr.length - 1))))];
    const p02 = q(0.02), p98 = q(0.98);
    const mean = lumArr.reduce((a, b) => a + b, 0) / lumArr.length;
    function meanLap(y0, y1) {
      let sum = 0, cnt = 0;
      for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y += 2) {
        for (let x = 1; x < w - 1; x += 2) {
          const c = lum(x, y);
          const lap = Math.abs(4 * c - lum(x - 1, y) - lum(x + 1, y) - lum(x, y - 1) - lum(x, y + 1));
          sum += lap; cnt++;
        }
      }
      return cnt > 0 ? sum / cnt : 0;
    }
    return {
      nearWhitePct: Math.round((nearWhite / n) * 10000) / 100,
      lumaMean: Math.round(mean * 100) / 100,
      lumaP02: Math.round(p02 * 100) / 100,
      lumaP98: Math.round(p98 * 100) / 100,
      michelson: Math.round(((p98 - p02) / (p98 + p02)) * 10000) / 10000,
      meanLapFull: Math.round(meanLap(0, h) * 10000) / 10000,
      meanLapFern: Math.round(meanLap(0, h / 2) * 10000) / 10000,
      meanLapNah: Math.round(meanLap(h / 2, h) * 10000) / 10000,
    };
  }
`;

// Frame-Timing: 120 rAF-Intervalle im Page (GPU-Wait via rAF-Sync enthalten).
const TIMING_FN = `
  () => new Promise((res) => {
    const deltas = [];
    let last = performance.now();
    let n = 0;
    function tick(now) {
      deltas.push(now - last);
      last = now;
      if (++n < 120) requestAnimationFrame(tick); else {
        deltas.sort((a, b) => a - b);
        const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
        res({ frameAvgMs: Math.round(avg * 100) / 100, frameP95Ms: Math.round(deltas[Math.floor(deltas.length * 0.95)] * 100) / 100 });
      }
    }
    requestAnimationFrame(tick);
  })
`;

let browser = null;
try {
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();

  async function runCondition(usePost) {
    const cond = usePost ? "with-post" : "without-post";
    const url = `${base}/render3d/index.html?res=host${usePost ? "" : "&post=0"}`;
    const page = await (await browser.newContext({ viewport: { width: VW, height: VH } })).newPage();
    const condErrors = [];
    page.on("pageerror", (e) => condErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      // Bekannter Zustand: Schmiede-GLBs (/v2/props/*.glb) fehlen in diesem
      // Worktree (Assets kommen aus m11-assets-*) → Props auf Platzhalter.
      // Identisch mit/ohne Post → messneutral, nicht als Fehler zählen.
      if (/Failed to load resource/.test(m.text())) return;
      condErrors.push(`console: ${m.text()}`);
    });
    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 20000 },
    );
    const propsStatus = await page.evaluate(async () => {
      try {
        const s = await window.__lf3d.propsReady;
        return typeof s === "object" ? JSON.stringify(s) : String(s);
      } catch (e) {
        return `propsReady-Fehler: ${e}`;
      }
    });

    // Stufe A + Spieler einfrieren (deterministische Kameraposition).
    await page.evaluate(() => {
      window.__lf3d.setResolution(640, 360);
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
    });
    // Szenenzustand settle lassen (echtes Rendern, ~90 Frames wie Muster).
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 90) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));

    async function settle(frames = 30) {
      await page.evaluate((f) => new Promise((res) => {
        let n = 0;
        function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
        requestAnimationFrame(tick);
      }), frames);
    }

    const shots = {};
    const metrics = {};
    async function shoot(camName, file) {
      await page.evaluate((name) => { window.__lf3d.sight.setCamera(name); }, camName);
      await settle();
      const p = resolve(OUT, `post-${LABEL}-${cond}-${file}.png`);
      await page.screenshot({ path: p });
      shots[file] = p;
      const dataUrl = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
      metrics[file] = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
    }

    await shoot("game", "game");
    await shoot("overview", "fern");
    await shoot("closeup", "nah");

    // Post-Renderzeit: 120 rAF-Intervalle + JS-ms + renderer.info.
    const timing = await page.evaluate(`(${TIMING_FN})()`);
    const js = await page.evaluate(() => window.__lf3d.jsMs());
    const info = await page.evaluate(() => ({
      calls: window.__lf3d.info.render.calls,
      triangles: window.__lf3d.info.render.triangles,
    }));
    const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
    await page.context().close();
    return { cond, shots, metrics, timing, js, info, propsStatus, rendererString, errors: condErrors };
  }

  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  result.withPost = await runCondition(true);
  result.withoutPost = await runCondition(false);

  const worstWith = Math.max(...Object.values(result.withPost.metrics).map((m) => m.nearWhitePct));
  result.nearWhiteGate.worstPct = worstWith;
  result.nearWhiteGate.pass = worstWith <= NEAR_WHITE_GATE_PCT;
  result.postDelta = {
    frameAvgMs: Math.round((result.withPost.timing.frameAvgMs - result.withoutPost.timing.frameAvgMs) * 100) / 100,
    frameP95Ms: Math.round((result.withPost.timing.frameP95Ms - result.withoutPost.timing.frameP95Ms) * 100) / 100,
    jsAvgMs: Math.round((result.withPost.js.avg - result.withoutPost.js.avg) * 100) / 100,
    jsMaxMs: Math.round((result.withPost.js.max - result.withoutPost.js.max) * 100) / 100,
    calls: result.withPost.info.calls - result.withoutPost.info.calls,
    triangles: result.withPost.info.triangles - result.withoutPost.info.triangles,
  };
  result.errors.push(...result.withPost.errors, ...result.withoutPost.errors);
  result.propsStatus = result.withPost.propsStatus;

  const info = await (async () => null)();
  void info;
  // Renderer-String aus dem with-post-Page (vor Kontext-Close gesichert).
  result.rendererString = result.withPost.rendererString ?? "NOT_CAPTURED";
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

// Renderer-String: im with-post-Page gelesen (vor context.close()).
result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
if (!result.rendererValid) {
  result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
}

result.pass = result.errors.length === 0 && result.rendererValid
  && result.withPost && result.withoutPost
  && ["game", "fern", "nah"].every((k) => result.withPost.metrics[k] && result.withoutPost.metrics[k])
  && result.propsStatus !== null;

writeFileSync(resolve(OUT, `post-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ label: LABEL, pass: result.pass, postDelta: result.postDelta, nearWhiteGate: result.nearWhiteGate, errors: result.errors }, null, 2));
process.exit(result.pass ? 0 : 1);
