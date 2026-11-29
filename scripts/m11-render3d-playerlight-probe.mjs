/**
 * m11-render3d-playerlight-probe.mjs — Lane m11-render3d-player-light (K1/K4).
 *
 * Misst, ob am Spieler eine SICHTBARE Lichtquelle ankommt (Moor-Nacht-Mood,
 * art-director-Bedarf 2026-11-29T04:00Z R1 "muss neu"). Muster:
 * scripts/m11-render3d-night-probe.mjs — gelesen, NICHT geändert.
 *
 * Pro Shot (nah = closeup, fern = overview, game-Kamera-Stand ?sim=bind,
 * Spieler am Anker eingefroren, 640x360 Viewport 1:1 → Screenshot = Bufferpixel):
 *  - lumaMean im Disk um den Spieler (Screen-Mitte, Spiel-/Referenz-Kamera
 *    zielt auf den Spieler) und im äußeren Ring (weiteres Umfeld),
 *  - Kontrast Spieler-Umgebung vs. weiter Umfeld (Differenz + Michelson je Region),
 *  - Wärme-Fleck: mean(R-B) nahe vs. fern (Laterne ist warm — ohne Quelle
 *    ist (R-B) nahe ≈ fern),
 *  - Near-White-% (M10-Tor 4,16 %, min(R,G,B) >= 200).
 *
 * KEIN Hebel wird gedreht — reine Ist-Messung (Argus 27.11.).
 *
 * Aufruf (ohne Mess-Sperre — Screenshot-/Statistiklauf, kein FPS-Beleg):
 *   node scripts/m11-render3d-playerlight-probe.mjs [--label before|after] \
 *     [--out ~/games/.evidence/m11-render3d-player-light] [--dist dist]
 *
 * Ergebnis: <out>/playerlight-<label>.json + playerlight-<label>-{nah,fern}.png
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
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-player-light")));
const VW = 640;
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
  script: "scripts/m11-render3d-playerlight-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  stage: "A (Buffer 640x360 @ 128 Texel/m, Viewport 1:1, ?sim=bind)",
  nearWhiteGate: { thresholdPct: NEAR_WHITE_GATE_PCT, definition: "min(R,G,B) >= 200" },
  regions: {
    nah: "Disk um Screen-Mitte, Radius 0.22*h (Spiel-/Referenz-Kamera zielt auf den Spieler)",
    fern: "Ring außerhalb 0.55*h (weiteres Umfeld)",
  },
  errors: [],
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  player: null,
  metrics: null,
  shots: null,
  info: null,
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

// Region-Metrik: Disk nahe (Spieler-Umgebung) vs. Ring fern (weiteres Umfeld).
// Near-White wie M10: min(R,G,B) >= 200. Wärme: mean(R-B) je Region (Laterne
// ist warm — ohne sichtbare Quelle ist (R-B) nah ≈ fern).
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
    const cx = w / 2, cy = h / 2;
    const rNah = 0.22 * h, rFern = 0.55 * h;
    let nearWhite = 0, n = 0;
    const lumNah = [], lumFern = [], warmNah = [], warmFern = [];
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const mn = Math.min(data[i], data[i + 1], data[i + 2]);
        if (mn >= 200) nearWhite++;
        n++;
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const warm = data[i] - data[i + 2];
        const dx = x - cx, dy = y - cy;
        const r2 = dx * dx + dy * dy;
        if (r2 <= rNah * rNah) { lumNah.push(lum); warmNah.push(warm); }
        else if (r2 >= rFern * rFern) { lumFern.push(lum); warmFern.push(warm); }
      }
    }
    const mean = (a) => a.length ? Math.round((a.reduce((s, v) => s + v, 0) / a.length) * 100) / 100 : 0;
    const michelson = (a) => {
      if (!a.length) return 0;
      const s = [...a].sort((p, q) => p - q);
      const p98 = s[Math.round(0.98 * (s.length - 1))];
      const p02 = s[Math.round(0.02 * (s.length - 1))];
      return Math.round(((p98 - p02) / (p98 + p02)) * 10000) / 10000;
    };
    return {
      lumaMeanNah: mean(lumNah),
      lumaMeanFern: mean(lumFern),
      lumaKontrastNahFern: Math.round((mean(lumNah) - mean(lumFern)) * 100) / 100,
      warmRBNah: mean(warmNah),
      warmRBFern: mean(warmFern),
      warmFleckNah: Math.round((mean(warmNah) - mean(warmFern)) * 100) / 100,
      michelsonNah: michelson(lumNah),
      michelsonFern: michelson(lumFern),
      nearWhitePct: Math.round((nearWhite / n) * 10000) / 100,
    };
  }
`;

let browser = null;
try {
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  const page = await (await browser.newContext({ viewport: { width: VW, height: VH } })).newPage();
  const condErrors = [];
  page.on("pageerror", (e) => condErrors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return; // fehlende GLBs = messneutral
    condErrors.push(`console: ${m.text()}`);
  });
  // ?sim=bind: echte Sim-Kette, Nacht-Exposure-Stand (Default, kein ?post=0).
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

  // Stufe A + Spieler am Anker einfrieren (deterministische Kameraposition).
  await page.evaluate(() => {
    window.__lf3d.setResolution(640, 360);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });
  // Szenenzustand settle lassen (~90 Frames wie Muster).
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 90) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));
  result.player = await page.evaluate(() => window.__lf3d.sight.player());

  const shots = {};
  const metrics = {};
  async function shoot(camName, file) {
    await page.evaluate((name) => { window.__lf3d.sight.setCamera(name); }, camName);
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), 30);
    const p = resolve(OUT, `playerlight-${LABEL}-${file}.png`);
    await page.screenshot({ path: p });
    shots[file] = p;
    const dataUrl = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
    metrics[file] = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
  }

  await shoot("game", "game");
  await shoot("overview", "fern");
  await shoot("closeup", "nah");

  result.info = await page.evaluate(() => ({
    calls: window.__lf3d.info.render.calls,
    triangles: window.__lf3d.info.render.triangles,
  }));
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.metrics = metrics;
  result.shots = shots;
  result.errors.push(...condErrors);
  await page.context().close();
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

// Renderer-String: echtes WebGL (Regel Analyse-Schleifen Nr. 6).
result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
if (!result.rendererValid) {
  result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
}

const worst = result.metrics ? Math.max(...Object.values(result.metrics).map((m) => m.nearWhitePct)) : 100;
result.nearWhiteGate.worstPct = worst;
result.nearWhiteGate.pass = worst <= NEAR_WHITE_GATE_PCT;

result.pass = result.errors.length === 0 && result.rendererValid
  && result.metrics !== null
  && ["game", "fern", "nah"].every((k) => result.metrics[k]);

writeFileSync(resolve(OUT, `playerlight-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ label: LABEL, pass: result.pass, renderer: result.rendererString, nearWhiteGate: result.nearWhiteGate, metrics: result.metrics, errors: result.errors }, null, 2));
process.exit(result.pass ? 0 : 1);
