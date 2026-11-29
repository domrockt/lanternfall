/**
 * m11-props-nacht-tint-probe.mjs — Lane m11-render3d-props-nacht-tint (K1).
 *
 * Muss 3 der Folgeabnahme (art-director R2, docs/lanes/m11-scene-folgeabnahme.md
 * K2): GLB-Props wirken in Übersicht/Ufer entfärbt blassgrau statt als
 * Nacht-Objekte. Diese Probe liefert Vorher/Nachher-Belege für den Fix in
 * src/render3d/props.ts / propsGltf.ts (Material-Ambient-/Nebel-Anteil tonen,
 * warme Laterne-Akzente auf der Lichtseite).
 *
 * Muster: scripts/m11-scene-folgeabnahme-probe.mjs (kopiert) — Unterschiede NUR:
 *  - 2 Shots: uebersicht / ufer (die beiden FAIL-Shots von Muss 3), 1280×720 nativ.
 *  - `--tag vorher|nachher` benennt die Shots (Sichtvergleich in shots/abnahme/).
 *  - p95 JS-Frame-Zeit (rAF-Deltas über 300 Frames, Game-Kamera) — K4-Beleg.
 *  - Props-Status vollständige Kopie (Regression-Pin: 56 GLB-Instanzen, failed: [],
 *    Stand Folgeabnahme-K1, Beleg ~/games/.evidence/m11-scene-folgeabnahme/).
 *  - Output: JSON nach ~/games/.evidence/m11-render3d-props-nacht-tint/,
 *    Shots nach shots/abnahme/m11-props-nacht-tint-<tag>-*.png.
 *
 * Frame-Zeit-Sample ist Echtzeit-Messung → mit flock starten:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-props-nacht-tint-probe.mjs [--tag vorher] [--dist dist]
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-props-nacht-tint")));
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const VW = 1280; // nativ 1:1 (wie Folgeabnahme)
const VH = 720;

/** Metrik wie Folgeabnahme (lumaMean / nearWhitePct / nearBlackPct / Michelson). */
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
    let nearWhite = 0, nearBlack = 0, n = 0;
    const lumArr = [];
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const mn = Math.min(data[i], data[i + 1], data[i + 2]);
        if (mn >= 200) nearWhite++;
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (lum < 8) nearBlack++;
        lumArr.push(lum);
        n++;
      }
    }
    lumArr.sort((a, b) => a - b);
    const q = (p) => lumArr[Math.min(lumArr.length - 1, Math.max(0, Math.round(p * (lumArr.length - 1))))];
    const p02 = q(0.02), p98 = q(0.98);
    const mean = lumArr.reduce((a, b) => a + b) / lumArr.length;
    return {
      nearWhitePct: Math.round((nearWhite / n) * 10000) / 100,
      nearBlackPct: Math.round((nearBlack / n) * 10000) / 100,
      lumaMean: Math.round(mean * 100) / 100,
      lumaP02: Math.round(p02 * 100) / 100,
      lumaP98: Math.round(p98 * 100) / 100,
      michelson: Math.round(((p98 - p02) / (p98 + p02)) * 10000) / 10000,
    };
  }
`;

const result = {
  script: "scripts/m11-props-nacht-tint-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1 (wie Folgeabnahme)" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, Overlay lf3d-status)",
  shots: {},
  metrics: {},
  errors: [],
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  statusText: null,
  frameP95ms: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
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

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  // Props-Status als Regression-Pin (56 GLB-Instanzen, failed: [] — Folgeabnahme K1).
  result.propsStatus = await page.evaluate(async () => {
    try {
      const s = await window.__lf3d.propsReady;
      return typeof s === "object" ? JSON.stringify(s) : String(s);
    } catch (e) {
      return `propsReady-Fehler: ${e}`;
    }
  });

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  async function shoot(name, file) {
    await settle();
    const p = resolve(SHOTS, file);
    await page.screenshot({ path: p });
    result.shots[name] = p;
    const dataUrl = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
    result.metrics[name] = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
  }

  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);

  // (i) uebersicht — Welt-Kamera (Muss-3-Shot 1).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  await shoot("uebersicht", `m11-props-nacht-tint-${TAG}-uebersicht.png`);

  // (ii) ufer — Welt-Kamera shore (Muss-3-Shot 2).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("shore"); });
  await shoot("ufer", `m11-props-nacht-tint-${TAG}-ufer.png`);

  // p95 JS-Frame-Zeit (K4): rAF-Deltas über 300 Frames an der Game-Kamera.
  await page.evaluate(() => { window.__lf3d.sight.setCamera("game"); });
  await settle(60);
  result.frameP95ms = await page.evaluate(() => new Promise((res) => {
    const deltas = [];
    let last = performance.now();
    let n = 0;
    function tick(now) {
      deltas.push(now - last);
      last = now;
      if (++n < 300) requestAnimationFrame(tick);
      else {
        deltas.sort((a, b) => a - b);
        const p95 = deltas[Math.min(deltas.length - 1, Math.floor(deltas.length * 0.95))];
        res({ p95: Math.round(p95 * 100) / 100, mean: Math.round(deltas.reduce((a, b) => a + b, 0) / deltas.length * 100) / 100, samples: deltas.length });
      }
    }
    requestAnimationFrame(tick);
  }));

  result.statusText = await page.evaluate(() =>
    document.getElementById("lf3d-status")?.textContent ?? null);
  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  if (!result.rendererValid) {
    result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid
  && result.propsStatus !== null
  && ["uebersicht", "ufer"].every((k) => result.metrics[k]);

writeFileSync(resolve(OUT, `props-nacht-tint-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  tag: TAG,
  metrics: result.metrics,
  frameP95ms: result.frameP95ms,
  propsStatus: result.propsStatus,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
