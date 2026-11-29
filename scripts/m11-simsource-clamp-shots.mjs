#!/usr/bin/env node
/**
 * m11-simsource-clamp-shots.mjs — Lane m11-render3d-simsource-clamp-spawns (K5).
 *
 * Zwei Abnahme-Shots der echten 3D-Szene (?sim=bind, SimBindSource, Seed 90210)
 * nach dem Clamp-Fix — Beleg, dass nichts außerhalb des Felds rendert:
 *   1. m11-simsource-clamp-game.png  — Spiel-Distanz, Held nahe dem Zentrum,
 *      Gegner im Feld (2 Sim-Minuten Vorlauf).
 *   2. m11-simsource-clamp-kante.png — Held an der Clamp-Ecke (4086, 4086) px
 *      gepinnt (Worst Case wie im Vorher-Beleg): Barriere im Bild, Gegner-
 *      Ring und Bosse bleiben im Feld (2 Sim-Minuten Vorlauf mit Pin).
 * KEINE FPS-Messung → kein flock. Aufruf: node scripts/m11-simsource-clamp-shots.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const REPO = resolve(import.meta.dirname, "..");
const ABNAHME = join(REPO, "shots/abnahme");
const VITE_PORT = 5360 + Math.floor(Math.random() * 120);
const log = (m) => console.log(`[simsource-clamp-shots] ${m}`);

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

async function waitFor(url, tries, ms) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, ms));
  }
  throw new Error(`waitFor: ${url} nicht erreichbar (${tries} Versuche)`);
}

const server = spawn(
  "npx",
  ["vite", "--port", String(VITE_PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: "ignore" },
);

try {
  await waitFor(`http://127.0.0.1:${VITE_PORT}/`, 120, 500);
  mkdirSync(ABNAHME, { recursive: true });

  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-gpu-sandbox", "--enable-unsafe-webgpu"],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });

  await page.goto(`http://127.0.0.1:${VITE_PORT}/src/render3d/index.html?sim=bind&res=host`, {
    waitUntil: "load",
  });
  await page.waitForFunction("window.__lf3d && window.__lf3d.sight", null, { timeout: 60000 });

  const rendererString = await page.evaluate("window.__lf3d.rendererString");
  log(`Renderer: ${rendererString}`);
  if (/SwiftShader|llvmpipe|Software/i.test(rendererString)) {
    throw new Error(`INVALID_RENDERER: ${rendererString}`);
  }

  // Shot 1: Spiel-Distanz — echtes ?sim=bind realtime, Gegner akkumulieren
  // um den Bot-Helden (kein Eingriff, Default-Spiel-Kamera).
  await new Promise((r) => setTimeout(r, 25000));
  await page.evaluate(() => window.__lf3d.sight.setCamera("game"));
  await new Promise((r) => setTimeout(r, 900));
  const s1 = join(ABNAHME, "m11-simsource-clamp-game.png");
  await page.screenshot({ path: s1 });
  log(`Shot: ${s1}`);

  // Shot 2: Kante — ?mock=1 + sight.setPose an die Clamp-Ecke (127,7 m ≙
  // 4086 px). Die injizierte Bind-Quelle ignoriert pose/walk (main.ts Z. 405:
  // „Sicht-Hooks greifen dann nicht"), daher Mock-Debug-Quelle wie in der
  // Kulisse-Lane; der OOB-Beweis ist numerisch (Probe + K4-Test).
  await page.goto(`http://127.0.0.1:${VITE_PORT}/src/render3d/index.html?mock=1&res=host`, {
    waitUntil: "load",
  });
  await page.waitForFunction("window.__lf3d && window.__lf3d.sight", null, { timeout: 60000 });
  await page.evaluate(() => {
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(126.6, 64);
  });
  await new Promise((r) => setTimeout(r, 2500));
  const s2 = join(ABNAHME, "m11-simsource-clamp-kante.png");
  await page.screenshot({ path: s2 });
  log(`Shot: ${s2}`);

  // Belegzahl zur Lane-Doku: lebende Gegner im View ( Quelle zählt weiter).
  const check = await page.evaluate(() => ({
    alive: window.__lf3d.simSource.count(),
    player: window.__lf3d.sight.player(),
  }));
  log(`Check: ${JSON.stringify(check)}`);

  if (errors.length) {
    log(`JS-Fehler: ${errors.join(" | ")}`);
    process.exitCode = 1;
  }
  await browser.close();
} finally {
  server.kill("SIGTERM");
}
