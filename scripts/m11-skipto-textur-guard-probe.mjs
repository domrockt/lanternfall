// M11 Lane m11-gfx-skipto-textur-guard, K0/K3: Probe fuer den skipTo/Fast-Forward-Pfad.
// Startet einen Host-Lauf (Chrome + lokaler Server), springt per __lf.skipTo(1490) in
// das Minute-25-Fenster und misst 6 x 10 s FPS. Gleichzeitig werden ALLE
// "Texture key already in use: <key>"-Meldungen mit Key, Zeitpunkt und JS-Stack
// mitgeschrieben (console.error wird im Page-Kontext gewrappt), damit die
// Doppel-Add-Stelle ohne Blind-Fix lokalisierbar ist.
//
//   node scripts/m11-skipto-textur-guard-probe.mjs --out <pfad.json> \
//     [--skip 1490] [--windows 6] [--seconds 10]
//
// Grenzen (VOR dem Fix fixiert, siehe Lane-Doku):
//   - dupErrors.total == 0 nach Fix (VORHER: 22 im m25-Fenster)
//   - FPS avg >= VORHER - 2
//   - 0 neue JS-Fehler (nur Texture-key-Meldungen zaehlen als dupErrors)
//   - Boss-/Truhen-Zahlen im Guard-Lauf unveraendert (6/6, 6 Truhen)
// Messung: 6x10-s-Fenster. Start unter flock /home/ai/games/.lf-perf.lock (FPS).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { getRendererString, rendererValid } from "./lf-renderer.mjs";

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : def;
};
const outPath = arg("out", null);
const skipSeconds = Number(arg("skip", "1490"));
const windows = Number(arg("windows", "6"));
const maxWindows = Number(arg("max-windows", "40"));
const WINDOW_SECS = Number(arg("seconds", "10"));
const EVOLUTIONS = ["phoenix", "wrath_pendulum", "eternal_winter", "thorn_storm", "thunder_seal", "soul_beacon"];
const PASSIVES = ["heart", "boots", "tome", "charm", "whetstone", "hourglass"];
const DUP_MARK = "Texture key already in use";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { ensureBuild, startServer, loadPlaywright } = await import("./harness.mjs");
const { chromium } = await loadPlaywright();

ensureBuild();
const server = await startServer();
const browser = await chromium.launch({
  args: [
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--enable-precise-memory-info",
    "--js-flags=--expose-gc",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });

// Stack-Aufnahme: console.error wrappen, BEVOR das Spiel laedt (Phaser checkKey ruft es).
await page.addInitScript((mark) => {
  const orig = console.error.bind(console);
  window.__dupTex = [];
  window.__jsErrors = [];
  console.error = function (...args) {
    try {
      const text = args.map((a) => (typeof a === "string" ? a : String(a))).join(" ");
      if (text.includes(mark)) {
        window.__dupTex.push({ text, stack: new Error(mark).stack || "", at: performance.now() });
      } else {
        window.__jsErrors.push({ text, at: performance.now() });
      }
    } catch { /* Aufnahme darf das Spiel nie stoeren */ }
    return orig(...args);
  };
}, DUP_MARK);
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push({ text: String(e), stack: e?.stack ? String(e.stack) : null }));

await page.goto(`http://127.0.0.1:${server.port}/?debug=1`);
await page.waitForFunction(() => window.__lf && window.__lf.state().scene === "title", null, { timeout: 30000 });
const renderer = await getRendererString(page);

// Titel -> CharSelect -> Run, dann m25-Setup wie m10-v10-final.mjs --m25.
await page.keyboard.press("Enter");
await page.waitForFunction(() => window.__lf && window.__lf.state().scene === "charselect", null, { timeout: 15000 });
await page.keyboard.press("Enter");
await page.waitForFunction(() => window.__lf && window.__lf.state().scene === "run", null, { timeout: 15000 });
await page.evaluate(({ evolutions, passives, skip }) => {
  window.__lf.god(true);
  window.__lf.setSuppressLevelUps(true);
  window.__lf.autoPlay(true);
  for (const id of evolutions) window.__lf.addWeapon(id, 8);
  for (const id of passives) window.__lf.addPassive(id, 5);
  if (skip) window.__lf.skipTo(skip);
  window.__lf.setTimeScale(1);
}, { evolutions: EVOLUTIONS, passives: PASSIVES, skip: skipSeconds });
await sleep(6000); // Director/Top-up nach skipTo stabilisieren (wie m25-Pfad)

const windowMeasure = async (label) => {
  const dupBefore = await page.evaluate(() => window.__dupTex.length);
  const statsBefore = await page.evaluate(() => window.__lf.stats());
  const raf = await page.evaluate(async ({ seconds }) => {
    const start = performance.now();
    let frames = 0;
    let last = start;
    let worst = 0;
    const dts = [];
    const enemies = [];
    await new Promise((resolve) => {
      const tick = (now) => {
        const dt = now - last;
        if (frames > 0) { worst = Math.max(worst, dt); dts.push(dt); }
        last = now;
        frames++;
        try { enemies.push(window.__lf.stats().enemies); } catch { /* ignore */ }
        if (now - start >= seconds * 1000) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const elapsed = performance.now() - start;
    const sorted = [...dts].sort((a, b) => a - b);
    const pct = (q) => sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] * 100) / 100 : null;
    return {
      fps: Math.round((frames / (elapsed / 1000)) * 10) / 10,
      frames,
      worstFrameMs: Math.round(worst * 10) / 10,
      avgEnemies: enemies.length ? Math.round(enemies.reduce((a, b) => a + b, 0) / enemies.length) : null,
      p50: pct(0.5), p95: pct(0.95), p99: pct(0.99),
    };
  }, { seconds: WINDOW_SECS });
  const dupAfter = await page.evaluate(() => window.__dupTex.length);
  const statsAfter = await page.evaluate(() => window.__lf.stats());
  return { label, window: raf, dupErrors: dupAfter - dupBefore, stats: {
    time: statsAfter?.time ?? null,
    enemies: statsAfter?.enemies ?? null,
    bossesSpawned: statsAfter?.bossesSpawned ?? [],
    bossesDefeated: statsAfter?.bossesDefeated ?? 0,
    chestsDropped: statsAfter?.chestsDropped ?? 0,
    dawn: statsAfter?.dawn ?? false,
    kills: statsAfter?.kills ?? null,
    level: statsAfter?.level ?? null,
  }, statsBeforeTime: statsBefore?.time ?? null };
};

const samples = [];
const startedAt = Date.now();
let ended = false;
let endScene = "run";
for (let w = 0; w < Math.max(windows, maxWindows); w++) {
  const s = await windowMeasure(`w${w}`);
  samples.push({ window: w, ...s });
  console.log(`w${w} t=${s.stats.time}s fps=${s.window.fps} p95=${s.window.p95}ms enemies=${s.window.avgEnemies} dup=${s.dupErrors} cumDup=${(await page.evaluate(() => window.__dupTex.length))} bosses=${s.stats.bossesSpawned.length} chests=${s.stats.chestsDropped}`);
  endScene = await page.evaluate(() => { try { return window.__lf.state().scene; } catch { return "unknown"; } });
  if (w >= windows - 1 && endScene !== "run") { ended = true; break; }
}
if (ended) { await sleep(2500); endScene = await page.evaluate(() => { try { return window.__lf.state().scene; } catch { return "unknown"; } }); }

const dup = await page.evaluate(() => window.__dupTex);
const jsErrors = await page.evaluate(() => window.__jsErrors);
const final = await page.evaluate(() => { try { return window.__lf.finalState(); } catch { return null; } });
const state = await page.evaluate(() => { try { return window.__lf.state(); } catch { return null; } });

const byKey = {};
const byStack = {};
for (const d of dup) {
  const key = (d.text.split(": ")[1] || "?").trim();
  byKey[key] = (byKey[key] ?? 0) + 1;
  const frames = (d.stack || "").split("\n").slice(1, 7).map((l) => l.trim().replace(/^at\s+/, "")).join(" | ");
  byStack[frames || "(kein Stack)"] = (byStack[frames || "(kein Stack)"] ?? 0) + 1;
}
const fpsVals = samples.map((s) => s.window.fps).filter((v) => Number.isFinite(v));
const fpsAvg = fpsVals.length ? Math.round((fpsVals.reduce((a, b) => a + b, 0) / fpsVals.length) * 10) / 10 : null;

const report = {
  probe: "m11-skipto-textur-guard-probe",
  mode: { host: true, skipSeconds, windows, maxWindows, windowSecs: WINDOW_SECS },
  renderer,
  rendererValid: rendererValid(renderer),
  wallSeconds: Math.round((Date.now() - startedAt) / 100) / 10,
  ended,
  endScene,
  dupErrors: { total: dup.length, byKey, byStack, entries: dup.slice(0, 40) },
  jsErrors: { total: jsErrors.length + pageErrors.length, console: jsErrors.slice(0, 20), pageErrors: pageErrors.slice(0, 20) },
  fpsAvg,
  fpsWindows: samples.map((s) => ({ window: s.window, label: s.label, fps: s.window.fps, p95: s.window.p95, dupErrors: s.dupErrors })),
  final: final ? { bossesSpawned: final.bossesSpawned, bossesDefeated: final.bossesDefeated, chestsDropped: final.chestsDropped, dawn: final.dawn, time: final.time, kills: final.kills, level: final.level } : null,
  state,
  samples,
};
if (outPath) {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 1));
  console.log("JSON ->", outPath);
}
console.log(JSON.stringify({ dup: dup.length, byKey, fpsAvg, renderer, rendererValid: report.rendererValid, jsErrors: report.jsErrors.total, byStack }, null, 1));
await browser.close().catch(() => {});
await server.stop();
process.exit(report.rendererValid && dup.length === 0 ? 0 : 1);
