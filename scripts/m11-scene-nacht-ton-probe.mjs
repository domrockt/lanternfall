/**
 * m11-scene-nacht-ton-probe.mjs — Lane m11-render3d-scene-nacht-ton (K1).
 *
 * Baseline-/Nachher-Probe für die Muss-Fixes 1+2 der Folgeabnahme
 * (docs/lanes/m11-scene-folgeabnahme.md auf main): Moor-Nacht-Boden (Muss 1)
 * und Held vs. Lichtpool (Muss 2). Muster: scripts/m11-scene-folgeabnahme-
 * probe.mjs (echter Game-Entry render3d/index.html?res=host&sim=bind, Seed
 * 90210, nativ 1280x720). Unterschiede NUR:
 *  - 3 Shots: gameentry / nah / kontakt (kontakt = Game-Kamera nach 45 s
 *    Echtzeit-Settle, Gegner konvergieren von selbst auf den Spieler).
 *  - p95 JS-Frame-Zeit (update+render) je Shot: requestAnimationFrame wird
 *    per addInitScript gewrappt (Missoverhead ~1 Funktionaufruf je Frame,
 *    dokumentiert); Messfenster 240 Frames vor jedem Shot.
 *  - lumaBottomMean (untere 45 % des Bildes ≈ Boden-Region) als Boden-Luma.
 *  - Output: JSON nach ~/games/.evidence/m11-render3d-scene-nacht-ton/
 *    (nacht-ton-<tag>.json), Shots nach shots/abnahme/m11-scene-nacht-ton-<tag>-*.
 *
 * KEINE FPS-/Echtzeit-Messung im flock-Sinne (JS-Frame-Zeit, lastunabhängig,
 * feste Sim-Substeps) → ohne flock. Aufruf:
 *   node scripts/m11-scene-nacht-ton-probe.mjs [--tag vorher]
 *     [--dist dist] [--out ~/games/.evidence/m11-render3d-scene-nacht-ton]
 *     [--shots shots/abnahme]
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

const TAG = arg("tag", "vorher");
const DIST = resolve(arg("dist", "dist"));
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-scene-nacht-ton")));
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const VW = 1280; // native Fensterauflösung (wie Folgeabnahme R2)
const VH = 720;
const FRAME_WINDOW = 240; // Frames je p95-Messfenster (4 s @ 60 Hz)

/** Metrik wie Folgeabnahme + lumaBottomMean (Boden-Region, untere 45 %). */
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
    const bottom = [];
    const ySplit = Math.floor(h * 0.55);
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const mn = Math.min(data[i], data[i + 1], data[i + 2]);
        if (mn >= 200) nearWhite++;
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (lum < 8) nearBlack++;
        lumArr.push(lum);
        if (y >= ySplit) bottom.push(lum);
        n++;
      }
    }
    lumArr.sort((a, b) => a - b);
    const q = (p) => lumArr[Math.min(lumArr.length - 1, Math.max(0, Math.round(p * (lumArr.length - 1))))];
    const p02 = q(0.02), p98 = q(0.98);
    const mean = lumArr.reduce((a, b) => a + b) / lumArr.length;
    const bMean = bottom.reduce((a, b) => a + b, 0) / Math.max(1, bottom.length);
    return {
      nearWhitePct: Math.round((nearWhite / n) * 10000) / 100,
      nearBlackPct: Math.round((nearBlack / n) * 10000) / 100,
      lumaMean: Math.round(mean * 100) / 100,
      lumaBottomMean: Math.round(bMean * 100) / 100,
      lumaP02: Math.round(p02 * 100) / 100,
      lumaP98: Math.round(p98 * 100) / 100,
      michelson: Math.round(((p98 - p02) / (p98 + p02)) * 10000) / 10000,
    };
  }
`;

/** rAF-Wrap (addInitScript): JS-Zeit je Frame-Callback (update+render). */
const RAF_WRAP = `
  window.__frameTimes = [];
  const origRaf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => origRaf((t) => {
    const t0 = performance.now();
    cb(t);
    if (window.__frameTimes.length < 4096) window.__frameTimes.push(performance.now() - t0);
  });
`;

const result = {
  script: "scripts/m11-scene-nacht-ton-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1 (wie Folgeabnahme R2)" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, Overlay lf3d-status)",
  frameWindow: FRAME_WINDOW,
  frameTimeMethod: "rAF-Wrap (addInitScript), p95 über 240 Frames je Shot, JS update+render",
  shots: {},
  metrics: {},
  frameTimes: {},
  errors: [],
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  atlasStatus: null,
  billboardCount: null,
  sceneInfo: null,
  statusText: null,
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
  await context.addInitScript(RAF_WRAP);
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
  result.propsStatus = await page.evaluate(async () => {
    try {
      const s = await window.__lf3d.propsReady;
      return typeof s === "object" ? JSON.stringify(s) : String(s);
    } catch (e) {
      return `propsReady-Fehler: ${e}`;
    }
  });
  result.atlasStatus = await page.evaluate(() => {
    const a = window.__lf3dBillboardAtlas;
    return a ? { baked: a.baked, real: a.real, fallback: a.fallback, blocks: a.blocks } : null;
  });
  result.billboardCount = await page.evaluate(() => window.__lf3dBillboards?.mesh?.count ?? -1);

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  /** p95 JS-Frame-Zeit über FRAME_WINDOW Frames (Messfenster LEEREN, sammeln). */
  async function measureFrame(name) {
    await page.evaluate(() => { window.__frameTimes.length = 0; });
    await settle(FRAME_WINDOW + 30);
    const t = await page.evaluate(`(() => {
      const a = Array.from(window.__frameTimes).sort((x, y) => x - y);
      const q = (p) => a.length ? +a[Math.min(a.length - 1, Math.ceil(p * a.length) - 1)].toFixed(3) : null;
      const mean = a.length ? +(a.reduce((s, v) => s + v, 0) / a.length).toFixed(3) : null;
      return { n: a.length, p50: q(0.5), p95: q(0.95), mean, max: a.length ? +a[a.length - 1].toFixed(3) : null };
    })()`);
    result.frameTimes[name] = t;
  }

  async function shoot(name, file) {
    await measureFrame(name);
    const p = resolve(SHOTS, file);
    await page.screenshot({ path: p });
    result.shots[name] = p;
    const dataUrl = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
    result.metrics[name] = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
  }

  // (0) gameentry — Game-Kamera am Sim-Spieler (Pflicht-Beleg Game-Entry).
  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);
  await shoot("gameentry", `m11-scene-nacht-ton-${TAG}-gameentry.png`);

  // (i) nah — closeup am Sim-Spieler (Held + Pool + Requisiten lesbar).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("closeup"); });
  await shoot("nah", `m11-scene-nacht-ton-${TAG}-nah.png`);

  // (ii) kontakt — Game-Kamera am Sim-Spieler nach langem Settle (45 s
  //      Echtzeit-Sim): Gegner konvergieren von selbst, mehrere Typen im Bild.
  await page.evaluate(() => { window.__lf3d.sight.setCamera("game"); });
  await settle(2700);
  await shoot("kontakt", `m11-scene-nacht-ton-${TAG}-kontakt.png`);
  result.kontakt = await page.evaluate(() => ({
    player: window.__lf3d.sight.player(),
    enemies: window.__lf3d.simSource?.count?.() ?? -1,
  }));

  result.sceneInfo = await page.evaluate(() =>
    window.__lf3d?.sceneInfo ? window.__lf3d.sceneInfo() : "kein sceneInfo-Hook");
  result.statusText = await page.evaluate(() =>
    document.getElementById("lf3d-status")?.textContent ?? null);
  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    player: window.__lf3d.sight.player(),
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  result.player = info.player;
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
  && ["gameentry", "nah", "kontakt"].every((k) => result.metrics[k] && result.frameTimes[k]);

writeFileSync(resolve(OUT, `nacht-ton-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  tag: TAG,
  metrics: result.metrics,
  frameTimes: result.frameTimes,
  rendererString: result.rendererString,
  moodBound: result.sceneInfo?.moodBound ?? null,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
