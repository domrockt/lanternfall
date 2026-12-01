#!/usr/bin/env node
/**
 * m11-perf-endgame-burst-probe.mjs — Lane m11-perf-endgame-burst-budget (K1).
 *
 * Misst den ECHTEN v2-Game-Entry (dist/render3d/index.html?sim=bind&probe=1)
 * bei intern 780x360 (DPR3-Viewport, Abnahme-Klasse „780x360@3"):
 *   1) ruhige Szene (Minute 0),
 *   2) Minute 25 (Sim per fester Tick-Schritt vorgezogen, kein Zeitsprung-Zufall),
 *   3) 500-Gegner-Burst (echte Sim-Entitaeten am Spawn-Ring, Top-up wie perf.mjs).
 *
 * Je Phase: fpsAvg/fpsMin (1-s-Fenster, Minimum zaehlt), Frame-Zeit p50/p95/p99/max,
 * renderer.info calls/triangles, Fx-Layer-Instanzen (live/rendered/cap/lod) und
 * Attribution ms (js/fx/billboards/details/world/hud/post) + JS-Fehler + Renderer.
 *
 * Aufruf (FPS = immer unter der Mess-Sperre):
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-perf-endgame-burst-probe.mjs --tag vorher
 *   Optionen: --tag <name> --out <dir> --seconds <s> --phase m25|burst|quiet|all --shots
 * Ergebnis: <out>/m11-perf-endgame-burst-<tag>.json (+ PNGs mit --shots)
 */
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { ensureBuild, startServer, loadPlaywright } from "./harness.mjs";

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const prefix = `--${name}=`;
  const inline = argv.find((a) => a.startsWith(prefix));
  if (inline !== undefined) return inline.slice(prefix.length);
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};

const TAG = String(argOf("tag", "vorher"));
const OUT = resolve(argOf("out", join(homedir(), "games/.evidence/m11-perf-endgame-burst-budget")));
const SECONDS = Number(argOf("seconds", "8")) || 8;
const PHASE = String(argOf("phase", "all"));
const W = Number(argOf("w", "780")) || 780;
const H = Number(argOf("h", "360")) || 360;
const DPR = Number(argOf("dpr", "3")) || 3;
const M25_TICK = Math.round(1490 / (1 / 60)); // 1490 Sim-Sekunden bei 60 Hz
const BURST_TARGET = Number(argOf("burst", "500")) || 500;
const SHOTS = argv.includes("--shots");
const OUT_JSON = join(OUT, `m11-perf-endgame-burst-${TAG}.json`);

ensureBuild();
if (!existsSync("dist/render3d/index.html")) {
  throw new Error("dist/render3d/index.html fehlt — npm run build baut den v2-Entry mit");
}
mkdirSync(OUT, { recursive: true });

const { chromium } = await loadPlaywright();
const server = await startServer();
const browser = await chromium.launch({
  args: [
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--enable-precise-memory-info",
    "--js-flags=--expose-gc",
    "--use-angle=gles-egl",
    "--disable-gpu-sandbox",
  ],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => {
  if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text());
});

/** rAF-Fenster messen; liefert FPS (avg + 1-s-Minimum) und Frame-Zeit-Quantile. */
const measure = (seconds) =>
  page.evaluate(async (s) => {
    const deltas = [];
    const buckets = []; // [startMs, frames]
    const info = window.__lf3d.info;
    const calls = [];
    const tris = [];
    const enemies = [];
    const fxLive = [];
    const fxRendered = [];
    let bStart = performance.now();
    let bFrames = 0;
    let last = bStart;
    let t0 = 0;
    await new Promise((res) => {
      const tick = (now) => {
        if (t0 === 0) {
          t0 = now;
          bStart = now;
          last = now;
        } else {
          deltas.push(now - last);
          last = now;
        }
        bFrames++;
        if (now - bStart >= 1000) {
          buckets.push(bFrames / ((now - bStart) / 1000));
          bStart = now;
          bFrames = 0;
        }
        calls.push(info.render.calls);
        tris.push(info.render.triangles);
        const sim = window.__lf3d.kamera.sim();
        enemies.push(sim.aliveCount ?? 0);
        const fx = window.__lf3d.fx.metrics;
        fxLive.push(fx.liveQuads ?? 0);
        fxRendered.push(fx.renderedQuads ?? 0);
        if (now - t0 >= s * 1000) res();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const elapsed = performance.now() - t0;
    if (bFrames > 0 && elapsed > 1000) buckets.push(bFrames / ((performance.now() - bStart) / 1000));
    const sorted = [...deltas].sort((a, b) => a - b);
    const q = (p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.round(p * (sorted.length - 1)))] : 0);
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
    const r1 = (v) => Math.round(v * 10) / 10;
    const r2 = (v) => Math.round(v * 100) / 100;
    return {
      seconds: Math.round(elapsed) / 1000,
      frames: deltas.length,
      fpsAvg: r1(deltas.length / (elapsed / 1000)),
      fpsMin1s: buckets.length ? r1(Math.min(...buckets)) : null,
      frameMs: {
        p50: r1(q(0.5)),
        p95: r1(q(0.95)),
        p99: r1(q(0.99)),
        max: r1(sorted.length ? sorted[sorted.length - 1] : 0),
      },
      calls: { avg: r1(avg(calls)), max: Math.max(...calls) },
      triangles: { avg: Math.round(avg(tris)), max: Math.max(...tris) },
      enemies: { min: Math.min(...enemies), avg: Math.round(avg(enemies)), max: Math.max(...enemies) },
      fxQuads: { liveAvg: r1(avg(fxLive)), renderedAvg: r1(avg(fxRendered)) },
    };
  }, seconds);

const snapshot = () =>
  page.evaluate(() => {
    const f = window.__lf3d.fx.metrics;
    const sim = window.__lf3d.kamera.sim();
    const src = window.__lf3dSimBind?.source;
    let eliteAlive = 0;
    if (src?.simView?.enemies) {
      const e = src.simView.enemies;
      for (let i = 0; i < e.count; i++) {
        if ((e.flags[i] & 1) !== 0 && (e.flags[i] & 2) !== 0) eliteAlive++;
      }
    }
    const canvas = document.querySelector("canvas");
    return {
      tick: sim.tick,
      aliveCount: sim.aliveCount,
      eliteAlive,
      fx: {
        liveQuads: f.liveQuads,
        liveRings: f.liveRings,
        renderedQuads: f.renderedQuads,
        renderedRings: f.renderedRings,
        lodSkippedQuads: f.lodSkippedQuads,
        capSkippedQuads: f.capSkippedQuads,
        capSkippedRings: f.capSkippedRings,
        consumed: f.consumed,
        dropped: f.droppedQuads ?? f.dropped ?? null,
      },
      lowRes: window.__lf3d.lowRes,
      canvasCss: canvas ? [Math.round(canvas.getBoundingClientRect().width), Math.round(canvas.getBoundingClientRect().height)] : null,
      canvasBuffer: canvas ? [canvas.width, canvas.height] : null,
      dpr: window.devicePixelRatio,
      resStage: window.__lf3d.resStage,
      ms: {
        js: window.__lf3d.jsMs(),
        fx: window.__lf3d.fx.jsMs(),
        billboards: window.__lf3d.ms.billboards(),
        details: window.__lf3d.ms.details(),
        world: window.__lf3d.ms.world(),
        hud: window.__lf3d.ms.hud(),
        post: window.__lf3d.post.renderMs(),
      },
      post: { tSec: window.__lf3d.post.tSec() },
    };
  });

const result = {
  script: "scripts/m11-perf-endgame-burst-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  target: { w: W, h: H, dpr: DPR, burst: BURST_TARGET, m25Tick: M25_TICK },
  renderer: null,
  rendererValid: null,
  jsErrors: [],
};
let shotsDir = OUT;
try {
  await page.goto(`http://127.0.0.1:${server.port}/render3d/index.html?sim=bind&res=host&probe=1`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 30000 },
  );
  result.renderer = await page.evaluate(() => window.__lf3d?.rendererString ?? "unknown");
  result.rendererValid = !/SwiftShader/i.test(result.renderer);
  // Intern 780x360 bei DPR3-Viewport = Abnahme-Klasse 780x360@3 (Buffer 780x360,
  // CSS ganzzahlig; DPR wirkt auf die Compositing-Flaeche).
  await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), { w: W, h: H });
  await page.waitForTimeout(800);

  if (PHASE === "all" || PHASE === "quiet") {
    await page.waitForTimeout(300);
    result.quiet = { measure: await measure(Math.min(3, SECONDS)), state: await snapshot() };
    if (SHOTS) await page.screenshot({ path: join(shotsDir, `m11-perf-burst-${TAG}-ruhig.png`) });
  }

  if (PHASE === "all" || PHASE === "m25") {
    const ff = await page.evaluate(async (targetTick) => {
      const src = window.__lf3dSimBind.source;
      const t0 = performance.now();
      while (src.tickNow() < targetTick) {
        src.stepTick();
        if ((src.tickNow() & 1023) === 0 && performance.now() - t0 > 90000) break; // Notbremse
      }
      return { tick: src.tickNow(), ms: Math.round(performance.now() - t0) };
    }, M25_TICK);
    result.fastForward = ff;
    await page.waitForTimeout(1500);
    if (SHOTS) await page.screenshot({ path: join(shotsDir, `m11-perf-burst-${TAG}-m25-vorlast.png`) });
    result.m25 = { measure: await measure(SECONDS), state: await snapshot() };
    if (SHOTS) await page.screenshot({ path: join(shotsDir, `m11-perf-burst-${TAG}-m25.png`) });
  }

  if (PHASE === "all" || PHASE === "burst") {
    // 500 Gegner als echte Sim-Entitaeten am Spawn-Ring (Top-up je 100 ms wie
    // perf.mjs, damit der Bot die Last nicht wegraeumt).
    await page.evaluate((target) => {
      const src = window.__lf3dSimBind.source;
      const spawn = (n) => {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + (src.tickNow() % 360) * 0.01745;
          const r = 420 + ((i * 37) % 160);
          src.spawnAt("bog_rat", src.playerX + Math.cos(a) * r, src.playerY + Math.sin(a) * r);
        }
      };
      const need = Math.max(0, target - src.aliveCount);
      if (need > 0) spawn(need);
      src.stepTick();
    }, BURST_TARGET);
    await page.waitForTimeout(600);
    // Top-up waehrend der Messung (eigener rAF-Takt, deterministisch gezählt).
    await page.evaluate((target) => {
      let last = performance.now();
      const loop = (now) => {
        if (now - last > 100) {
          last = now;
          const src = window.__lf3dSimBind.source;
          const need = target - src.aliveCount;
          if (need > 0) {
            for (let i = 0; i < need; i++) {
              const a = (i / Math.max(1, need)) * Math.PI * 2;
              const r = 420 + ((i * 37) % 160);
              src.spawnAt("bog_rat", src.playerX + Math.cos(a) * r, src.playerY + Math.sin(a) * r);
            }
          }
        }
        globalThis.__lfBurstTopup = requestAnimationFrame(loop);
      };
      globalThis.__lfBurstTopup = requestAnimationFrame(loop);
    }, BURST_TARGET);
    result.burst = { measure: await measure(SECONDS), state: await snapshot() };
    await page.evaluate(() => cancelAnimationFrame(globalThis.__lfBurstTopup));
    if (SHOTS) await page.screenshot({ path: join(shotsDir, `m11-perf-burst-${TAG}-burst.png`) });
  }
} finally {
  result.jsErrors = errors;
  writeFileSync(OUT_JSON, `${JSON.stringify(result, null, 2)}\n`);
  await browser.close().catch(() => {});
  server.stop();
}

const summary = {
  out: OUT_JSON,
  renderer: result.renderer,
  rendererValid: result.rendererValid,
  jsErrors: result.jsErrors.length,
  quiet: result.quiet?.measure,
  m25: result.m25?.measure,
  burst: result.burst?.measure,
};
console.log(JSON.stringify(summary, null, 2));
if (!result.rendererValid || result.jsErrors.length) process.exitCode = 1;
