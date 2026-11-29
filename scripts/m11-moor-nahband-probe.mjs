/**
 * m11-moor-nahband-probe.mjs — Lane m11-render3d-moor-nahband (K1/K4).
 *
 * Vorher/Nachher-Belege für die Luminanz-Kompression im Moor-Ton-NAHBAND
 * (worldfield.ts, MOOR_NEAR/MOOR_FAR-Kreis). Muster:
 * scripts/m11-render3d-scene-probe.mjs (gelesen, nicht geändert).
 *
 *  - ECHTER Game-Entry-Pfad: render3d/index.html?res=host&sim=bind
 *    (createRenderer, Overlay lf3d-status), native Auflösung 1280x720 1:1.
 *  - 3 Shots: game (Game-Kamera am Anker, Pflicht) / nah (closeup) /
 *    fern (overview-Kamera > 100 m, Fern-Pfad-Referenz).
 *  - Metrik je Shot: lumaMean / lumaP02 / lumaP98 / Michelson / Near-White-%.
 *  - GLBs der Schmiede per Route-Interception (wie scene-probe), sonst 404-Fallback.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Aufruf:
 *   node scripts/m11-moor-nahband-probe.mjs [--dist dist] [--label before|after]
 *     [--out ~/games/.evidence/m11-render3d-moor-nahband] [--shots shots/abnahme]
 *
 * Ergebnis: <out>/nahband-<label>.json + nahband-<label>-{game,nah,fern}.png
 *           (bei --shots zusätzlich: <shots>/m11-moor-nahband-<label>-*.png)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-moor-nahband")));
const SHOTS = arg("shots", null); // nur Abnahme-Shots (label after)
const VW = 1280;
const VH = 720;

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  const hit = readdirSync(FORGE).find((d) => d.includes(`-${name}-`));
  return hit ?? null;
}

const GLB_NAMES = [
  "moor-mooskiesel", "moor-leuchtpilz", "moor-mooskissen", "ruinen-grab",
  "moor-baum-totholz", "moor-laternenpfahl", "ruinen-torbogen", "ruinen-obelisk", "ruinen-set-steine",
];

// Metrik wie scene-probe (p02/p98-Luminanz, Michelson, Near-White).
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
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const mn = Math.min(data[i], data[i + 1], data[i + 2]);
        if (mn >= 200) nearWhite++;
        lumArr.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
        n++;
      }
    }
    lumArr.sort((a, b) => a - b);
    const q = (p) => lumArr[Math.min(lumArr.length - 1, Math.max(0, Math.round(p * (lumArr.length - 1))))];
    const p02 = q(0.02), p98 = q(0.98);
    const mean = lumArr.reduce((a, b) => a + b, 0) / lumArr.length;
    return {
      nearWhitePct: Math.round((nearWhite / n) * 10000) / 100,
      lumaMean: Math.round(mean * 100) / 100,
      lumaP02: Math.round(p02 * 100) / 100,
      lumaP98: Math.round(p98 * 100) / 100,
      michelson: Math.round(((p98 - p02) / (p98 + p02)) * 10000) / 10000,
    };
  }
`;

const result = {
  script: "scripts/m11-moor-nahband-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, createRenderer, Overlay lf3d-status)",
  shots: {},
  metrics: {},
  glbJobs: Object.fromEntries(GLB_NAMES.map((n) => [n, glbJobDir(n)])),
  errors: [],
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  atlasStatus: null,
  billboardCount: null,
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
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  // Schmiede-GLBs per Route-Interception servieren (Muster scene-probe).
  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = result.glbJobs[name];
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });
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

  async function shoot(name, file, paths) {
    await settle();
    const written = [];
    for (const dir of paths) {
      const p = resolve(dir, file);
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: p });
      written.push(p);
    }
    result.shots[name] = written;
    const dataUrl = `data:image/png;base64,${readFileSync(written[0]).toString("base64")}`;
    result.metrics[name] = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
  }

  const abnahmePaths = LABEL === "after" && SHOTS ? [SHOTS] : [];

  // (0) game — Game-Kamera am Sim-Spieler (Pflicht Game-Entry-Beleg).
  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);
  await shoot("game", `m11-moor-nahband-${LABEL}-game.png`, [OUT, ...abnahmePaths]);

  // (i) fern — Overview-Kamera (> 100 m, Fern-Pfad-Referenz, moorW = 0).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  await shoot("fern", `m11-moor-nahband-${LABEL}-fern.png`, [OUT, ...abnahmePaths]);

  // (ii) nah — closeup-Kamera (dist 7.5) am Sim-Spieler.
  await page.evaluate(() => { window.__lf3d.sight.setCamera("closeup"); });
  await shoot("nah", `m11-moor-nahband-${LABEL}-nah.png`, [OUT, ...abnahmePaths]);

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
  && ["game", "fern", "nah"].every((k) => result.metrics[k]);

writeFileSync(resolve(OUT, `nahband-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  metrics: result.metrics,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
