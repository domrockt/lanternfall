/**
 * m11-render3d-build-probe.mjs — Lane m11-render3d-build-entry (K2).
 *
 * Probe auf der dist-AUSGABE (nicht dev): lädt dist/render3d/index.html per
 * HTTP (statischer Server auf --dist), rendert ≥ 5 s, zählt JS-/Console-Fehler,
 * liest den WebGL-Renderer-String (Pflicht; SwiftShader/llvmpipe = ungültig,
 * Beleg mit Renderer-String) und setzt einen Screenshot. Kontrolle: auch die
 * Phaser-Entry (dist/index.html) muss ohne JS-Fehler booten.
 *
 * Bewusst ausgespart: scripts/verify-3d.mjs + scripts/m11-proto-device.mjs
 * (Claim der Lane m11-proto-device). Dieses Skript misst KEINE Budgets, es
 * belegt nur: Build-Entry lädt, rendert, 0 JS-Fehler, Renderer-String.
 *
 * Aufruf:
 *   node scripts/m11-render3d-build-probe.mjs [--dist dist] [--seconds 5]
 *       [--viewport 1280x720] [--shot shots/abnahme/m11-buildentry-1280x720.png]
 *       [--out ~/games/.evidence/m11-render3d-build-entry/probe.json]
 *
 * Mess-Sperre: enthält eine 5-s-rAF-Zählung → mit
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-render3d-build-probe.mjs
 * laufen lassen (Regel: nur FPS/Echtzeit unter flock — diese Probe zählt dazu).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const SECONDS = Number(arg("seconds", "5"));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const SHOT = arg("shot", "shots/abnahme/m11-buildentry-1280x720.png");
const OUT = arg("out", resolve(homedir(), "games/.evidence/m11-render3d-build-entry/probe.json"));

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-render3d-build-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  viewport: `${VW}x${VH}`,
  renderSeconds: SECONDS,
  errors: [],
  rendererString: null,
  rendererValid: false,
  phaser: { booted: false, errors: [] },
  render3d: { booted: false, frames: 0, lowRes: null, jsMs: null },
  shot: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst mit src/render3d (Merge-Area proto-spike) bauen.`);
  process.exit(1);
}

// Statischer Server (wie harness.mjs: python3 http.server auf dist)
const port = 5500 + Math.floor(Math.random() * 300);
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
  mkdirSync(resolve(OUT, ".."), { recursive: true }); // Beleg-Ordner vor aller Nutzung (Reviewer-Fund 1)
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });

  // --- 1) render3d-Entry auf der dist-Ausgabe ---
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html`, { waitUntil: "load" });

  // Boot belegt: Status-Zeile wechselt von "boot…" auf Sim-Zeile (Szene rendert).
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 15000 },
  );
  result.render3d.booted = true;

  // ≥ SECONDS Sekunden echtes Rendern zählen (rAF-Ticks).
  result.render3d.frames = await page.evaluate((seconds) => {
    return new Promise((res) => {
      let frames = 0;
      const start = performance.now();
      function tick() {
        frames++;
        if (performance.now() - start < seconds * 1000) requestAnimationFrame(tick);
        else res(frames);
      }
      requestAnimationFrame(tick);
    });
  }, SECONDS);

  const info = await page.evaluate(() => {
    const h = window.__lf3d;
    return h
      ? { rendererString: h.rendererString, lowRes: { ...h.lowRes }, jsMs: h.jsMs?.() ?? null }
      : { rendererString: "hook fehlt", lowRes: null, jsMs: null };
  });
  result.rendererString = info.rendererString;
  result.render3d.lowRes = info.lowRes;
  result.render3d.jsMs = info.jsMs;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  if (!result.rendererValid) {
    result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString} (SwiftShader/Software-Belege sind ungültig)`);
  }

  result.shot = SHOT;
  mkdirSync(resolve(SHOT, ".."), { recursive: true });
  await page.screenshot({ path: resolve(SHOT) });
  copyFileSync(resolve(SHOT), resolve(OUT, "..", SHOT.split("/").pop()));
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
}

let browser2 = null;
try {
  // --- 2) Kontrolle: Phaser-Entry bootet auf derselben dist ohne JS-Fehler ---
  const pw2 = await loadPlaywright();
  browser2 = await pw2.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context2 = await browser2.newContext({ viewport: { width: VW, height: VH } });
  const page2 = await context2.newPage();
  page2.on("pageerror", (e) => result.phaser.errors.push(`pageerror: ${e}`));
  page2.on("console", (m) => {
    if (m.type() === "error") result.phaser.errors.push(`console: ${m.text()}`);
  });
  await page2.goto(`${base}/index.html`, { waitUntil: "load" });
  await page2.waitForFunction(() => Boolean(window.__lf), { timeout: 15000 });
  result.phaser.booted = true;
} catch (err) {
  result.phaser.errors.push(String(err));
} finally {
  if (browser2) await browser2.close().catch(() => {});
}

server.kill();

result.pass =
  result.errors.length === 0 &&
  result.phaser.errors.length === 0 &&
  result.render3d.booted &&
  result.phaser.booted &&
  result.render3d.frames >= SECONDS * 30 && // >30 FPS über den Zeitraum = rendert live
  result.rendererValid;

mkdirSync(resolve(OUT, ".."), { recursive: true });

// JSON-Duplikat auch nach shots/…? Nein: Belege nach .evidence (Regel 27.11.).
const { writeFileSync } = await import("node:fs");
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
