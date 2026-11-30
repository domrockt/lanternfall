/**
 * m11-boot-404-kette-shots.mjs — Lane m11-assets-boot-404-kette (K4).
 *
 * Abnahme-Sichtbelege gegen den dist-Baum (APK-faithful, 0 intercepts):
 *  - Game-Kamera-Shot (Spieler-relativ, echte Sim, Kael-Billboard als Spieler
 *    im Frame) -> shots/abnahme/m11-boot-404-kette-kael-game.png
 *  - Closeup-Sight-Kamera auf den Spieler-Anker (Kael groß im Bild)
 *    -> shots/abnahme/m11-boot-404-kette-kael-closeup.png
 *  - JSON-Beleg: HTTP-404-Liste, heroLoad, kamera.hero()-Hook (rendered/
 *    visible/heightFrac), Gegnerzahl, ASTC-Hook, Renderer.
 * Keine FPS-Messung -> kein flock. Aufruf:
 *   node scripts/m11-boot-404-kette-shots.mjs [--label k4-abnahme]
 *       [--shots shots/abnahme] [--out ~/games/.evidence/m11-assets-boot-404-kette]
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "k4-abnahme");
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-assets-boot-404-kette")));
const VW = 1280;
const VH = 720;

const result = {
  script: "scripts/m11-boot-404-kette-shots.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, fester Seed 90210)",
  interception: "none — dist wird roh bedient (APK-faithful), 404s sind echt",
  http404: {},
  heroLoad: null,
  heroHook: null,
  enemyCount: null,
  atlasHook: null,
  rendererString: null,
  rendererValid: false,
  errors: [],
  shots: {},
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
  mkdirSync(SHOTS, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("response", (res) => {
    const st = res.status();
    if (st < 400) return;
    const url = res.url();
    const key = url.startsWith(base) ? url.slice(base.length) : url;
    result.http404[key] = (result.http404[key] ?? 0) + 1;
  });

  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 30000 },
  );
  // Echtes Spielgeschehen: Sim läuft ~6 s (Spawner füllt das Feld), ASTC-Upgrade
  // (bis 40 × 250 ms) läuft in dieser Zeit mit.
  await new Promise((r) => setTimeout(r, 6000));

  result.heroLoad = await page.evaluate(() => window.__lf3d?.kamera?.heroReady ?? null);
  result.enemyCount = await page.evaluate(() => window.__lf3d.simSource.count());

  const settle = (frames) => page.evaluate((f) => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }), frames);

  // 1) Game-Kamera: Kael als Spieler mitten im echten Frame.
  await page.evaluate(() => window.__lf3d.sight.setCamera("game"));
  await settle(120);
  const heroGame = await page.evaluate(() => window.__lf3d.kamera.hero());
  const pGame = resolve(SHOTS, `m11-boot-404-kette-kael-game.png`);
  await page.screenshot({ path: pGame });
  result.shots.game = { path: pGame, hero: heroGame };

  // 2) Closeup-Sight-Kamera auf den Spieler-Anker (Kael groß im Bild).
  await page.evaluate(() => window.__lf3d.sight.setCamera("closeup"));
  await settle(120);
  const heroClose = await page.evaluate(() => window.__lf3d.kamera.hero());
  const pClose = resolve(SHOTS, `m11-boot-404-kette-kael-closeup.png`);
  await page.screenshot({ path: pClose });
  result.shots.closeup = { path: pClose, hero: heroClose };

  result.heroHook = { game: heroGame, closeup: heroClose };
  result.atlasHook = await page.evaluate(() => {
    const h = window.__lf3dBillboardAtlas;
    return h ? { compressed: h.compressed ?? null } : null;
  });
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

const n404 = Object.keys(result.http404).length;
const kaelVisible = result.heroHook?.game?.rendered === true && result.heroHook?.game?.visible !== false
  && result.heroHook?.closeup?.rendered === true;
result.summary = {
  count404Urls: n404,
  http404: result.http404,
  heroLoaded: result.heroLoad?.loaded ?? null,
  kaelVisible,
  enemyCount: result.enemyCount,
  astcBound: result.atlasHook?.compressed?.format === "ASTC",
};
result.pass = kaelVisible && result.rendererValid && result.errors.length === 0;

const jsonPath = join(OUT, `boot404-${LABEL}.json`);
writeFileSync(jsonPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, summary: result.summary, json: jsonPath, shots: result.shots }, null, 2));
