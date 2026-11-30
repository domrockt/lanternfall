#!/usr/bin/env node
/**
 * m11-hero-gameentry-perf.mjs — Lane m11-render3d-hero-gameentry-bind (K4).
 *
 * Frame-Zeit-Regression am ECHTEN Game-Entry (?sim=bind&res=host): 15 s
 * requestAnimationFrame-Deltas → fps, p50/p95/max Frame-ms + JS-Zeiten aus
 * __lf3d.jsMs(). Vergleich Basis (Worktree am Merge-Basis-Commit, ohne Held)
 * gegen HEAD (mit HeroLayer). Messung mit flock games/.lf-perf.lock starten!
 *
 * Aufruf: node scripts/m11-hero-gameentry-perf.mjs [--seconds 15] [--label after]
 *   [--out ~/games/.evidence/m11-render3d-hero-gameentry-bind]
 * Ergebnis: <out>/hero-gameentry-perf-<label>.json
 */
import { createServer } from "vite";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const SECONDS = Number(arg("seconds", "15"));
const LABEL = arg("label", "after");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-hero-gameentry-bind")));

const result = {
  script: "scripts/m11-hero-gameentry-perf.mjs",
  label: LABEL,
  cwd: process.cwd(),
  at: new Date().toISOString(),
  seconds: SECONDS,
  rendererString: null,
  errors: 0,
};

const server = await createServer({
  root: process.cwd(),
  server: { port: 0, strictPort: false, host: "127.0.0.1" },
  logLevel: "silent",
});
await server.listen();
const port = server.config.server.port ?? server.httpServer?.address()?.port;

const browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on("pageerror", () => result.errors++);
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) result.errors++; });
  await page.goto(`http://127.0.0.1:${port}/src/render3d/index.html?sim=bind&res=host`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  // 2 s Anlauf (Chunk-Streaming/Laden beruhigen), dann 15 s rAF-Deltas.
  await page.waitForTimeout(2000);
  result.frames = await page.evaluate((s) => new Promise((res) => {
    const deltas = [];
    let last = performance.now();
    const tick = (now) => {
      deltas.push(now - last);
      last = now;
      if (deltas.length >= 1 && now - deltas[0] >= 0 && deltas[deltas.length - 1] !== undefined) {
        // Ende nach s Sekunden Wandzeit seit dem ersten Delta
      }
      if (deltas.length === 1) globalThis.__perfT0 = now;
      if (now - globalThis.__perfT0 >= s * 1000) {
        deltas.shift(); // erstes Delta (Anlauf) verwerfen
        const sorted = [...deltas].sort((a, b) => a - b);
        const q = (p) => sorted[Math.min(sorted.length - 1, Math.round(p * (sorted.length - 1)))];
        const mean = deltas.reduce((a, b) => a + b, 0) / deltas.length;
        res({
          frames: deltas.length,
          fps: Math.round((deltas.length / ((globalThis.__perfT1 = now) - globalThis.__perfT0) / 1000) * 10) / 10,
          frameMsP50: Math.round(q(0.5) * 10) / 10,
          frameMsP95: Math.round(q(0.95) * 10) / 10,
          frameMsMax: Math.round(sorted[sorted.length - 1] * 10) / 10,
          frameMsMean: Math.round(mean * 100) / 100,
        });
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), SECONDS);
  result.jsMs = await page.evaluate(() => window.__lf3d.jsMs());
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `hero-gameentry-perf-${LABEL}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ label: LABEL, ...result.frames, jsMs: result.jsMs, errors: result.errors, renderer: result.rendererString }));
} finally {
  await browser.close();
  await server.close().catch(() => { /* Server-Shutdown darf nie hängen */ });
}
