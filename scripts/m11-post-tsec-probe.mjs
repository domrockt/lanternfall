/**
 * m11-post-tsec-probe.mjs — Lane m11-render3d-post-tsec (K4).
 *
 * Belegt, dass die Composite-Zeit-Signatur (uTime, animierte Körnung) an der
 * SIM-Zeit hängt und NICHT an der Wanduhr:
 *
 *   1. Fallback-Weg (Vorher-Verhalten): ohne main-Lane-Messwert liest der Hook
 *      lastHostTSec = null, uTime = Wanduhr (performance.now()/1000 ± Messgrenze).
 *   2. Deterministische Sequenz tSec = 0 / 10 / 600: die Probe schreibt den
 *      main-Lane-Messwert EXAKT so, wie die Lane m11-render3d-main-bossmirror-live
 *      ihn exponiert (K3 #18843: `__lf3d.post.tSec` — dort als Funktion
 *      `() => postTSec`, hier als Zahl; beides akzeptiert src/render3d/post.ts).
 *      JE Step gilt, exakt geprüft: lastHostTSec === tSec UND lastUTime === tSec
 *      (tSec = 0 bleibt 0 — kein Fallback). Screenshot je Step.
 *
 * Aufruf (kein flock — keine FPS/Echtzeit-Messung, nur Feed-Verifikation):
 *   node scripts/m11-post-tsec-probe.mjs [--dist dist] \
 *     [--out ~/games/.evidence/m11-render3d-post-tsec]
 *
 * Ergebnis: <out>/post-tsec-probe.json + shots/m11-post-tsec-{fallback,0,10,600}.png
 * rc=0, wenn 0 JS-Fehler, Renderer gültig und uTime JE Step exakt tSec folgt.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-post-tsec")));
const SHOTS = resolve("shots");
const VW = 640;
const VH = 360;
const STEPS = [0, 10, 600]; // deterministische Sequenz (Lane-Briefing K4)

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-post-tsec-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  stage: "A (Buffer 640x360, Viewport 1:1)",
  feedContract: "__lf3d.post.tSec (K3 #18843, main-lane Messwert) → post.ts liest NUR → uTime",
  steps: STEPS,
  errors: [],
  rendererString: null,
  rendererValid: false,
  fallback: null, // Vorher-Verhalten ohne Messwert
  feed: {}, // tSec -> { hostTSec, uTime, lastTSecArg, exact, shot }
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

let browser = null;
try {
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  const page = await (await browser.newContext({ viewport: { width: VW, height: VH } })).newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    // Bekannter Zustand: Schmiede-GLBs fehlen in diesem Worktree (Assets aus
    // m11-assets-*) → messneutral, nicht als Fehler zählen (Muster post-probe).
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?res=host`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);

  // Stufe A + Spieler einfrieren (deterministische Kameraposition).
  await page.evaluate(() => {
    window.__lf3d.setResolution(640, 360);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });

  async function settle(frames = 20) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  await settle(60); // Szenenzustand settle lassen (echtes Rendern)

  // --- Schritt 1: Fallback-Weg (kein __lf3d.post — Stand OHNE main-Lane) ---
  await page.evaluate(() => { delete window.__lf3d.post; });
  await settle();
  {
    const h = await page.evaluate(() => ({
      arg: window.__lf3dPost.lastTSecArg,
      host: window.__lf3dPost.lastHostTSec,
      uTime: window.__lf3dPost.lastUTime,
      wall: performance.now() / 1000,
    }));
    const within = Math.abs(h.uTime - h.wall) < 5; // Wanduhr ± 5 s Messgrenze
    const shot = resolve(SHOTS, "m11-post-tsec-fallback.png");
    await page.screenshot({ path: shot });
    copyFileSync(shot, resolve(OUT, "m11-post-tsec-fallback.png"));
    result.fallback = { ...h, hostIsNull: h.host === null, withinWallClock: within, shot };
    console.log(`fallback: hostTSec=${JSON.stringify(h.host)} uTime=${h.uTime.toFixed(3)} wall=${h.wall.toFixed(3)} withinWallClock=${within}`);
    if (h.host !== null) result.errors.push(`Fallback erwartet lastHostTSec=null, ist ${h.host}`);
    if (!within) result.errors.push(`Fallback: uTime ${h.uTime} nicht an der Wanduhr (${h.wall})`);
  }

  // --- Schritt 2: deterministische Sequenz tSec 0/10/600 (Feed) ---
  for (const t of STEPS) {
    // Messwert EXAKT wie die main-Lane exponieren (K3 #18843): als Funktion,
    // damit beide von post.ts akzeptierten Formen im prod-nahen Zustand liegen.
    await page.evaluate((v) => { window.__lf3d.post = { tSec: () => v }; }, t);
    await settle();
    const h = await page.evaluate(() => ({
      arg: window.__lf3dPost.lastTSecArg,
      host: window.__lf3dPost.lastHostTSec,
      uTime: window.__lf3dPost.lastUTime,
    }));
    const exact = h.host === t && h.uTime === t && h.arg === null;
    const shot = resolve(SHOTS, `m11-post-tsec-${t}.png`);
    await page.screenshot({ path: shot });
    copyFileSync(shot, resolve(OUT, `m11-post-tsec-${t}.png`));
    result.feed[t] = { ...h, exact, shot };
    console.log(`tSec=${t}: hostTSec=${h.host} uTime=${h.uTime} arg=${JSON.stringify(h.arg)} exact=${exact}`);
    if (!exact) result.errors.push(`Feed-Verletzung bei tSec=${t}: hostTSec=${h.host} uTime=${h.uTime} arg=${h.arg}`);
  }

  await page.context().close();
} catch (err) {
  result.errors.push(String(err));
  console.error(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
if (!result.rendererValid) {
  result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
}

result.pass = result.errors.length === 0 && result.fallback !== null
  && STEPS.every((t) => result.feed[t]?.exact === true);

writeFileSync(resolve(OUT, "post-tsec-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, renderer: result.rendererString, errors: result.errors }, null, 2));
process.exit(result.pass ? 0 : 1);
