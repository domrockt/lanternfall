#!/usr/bin/env node
/**
 * m11-render3d-hero-figures-bind — Probe (K3): Der Hero-Lade-Pfad bezieht die
 * Figure-Sheets über die SSOT FIGURE_SHEET_SOURCES (src/render3d/billboards.ts).
 *
 * Beleg aus dem Spiel: bootHeroProbe (?hero=mira) lädt die Mira-Albedo DIREKT
 * aus /v2/figures/mira/mira_albedo.png (public/, vite-serviert) — ohne
 * Route-Interception. Genau das unterscheidet diesen Probe vom Vorgänger
 * scripts/m11-mira-bind-probe.mjs, der die gebundene Textur an die alte
 * Hardcode-Route /hero-sheets/mira.png servieren musste.
 *
 * Muster: scripts/m11-mira-bind-probe.mjs (vite dev + PROBE_HTML + Renderer-
 * Pflicht: SwiftShader = ungültig). Keine FPS-Messung → KEIN flock.
 *
 * Asserts (rc=0 nur bei allen grün):
 *   - heroReady.loaded enthält "mira", failed leer
 *   - die Anfrage /v2/figures/mira/mira_albedo.png wurde gestellt (Quelle im
 *     probe.json verzeichnet) und KEINE Anfrage auf /hero-sheets/ ging raus
 *   - gebundenes Sheet: cellPx 278, 2224² (8 dirs × 8 frames)
 *   - Renderer gültig (kein SwiftShader/llvmpipe/software)
 *   - 0 JS-Fehler (pageerror/console.error)
 *
 * Ausgabe: ~/games/.evidence/m11-render3d-hero-figures-bind/ (probe.json,
 * sim-front.png). Aufruf: node scripts/m11-hero-figures-bind-probe.mjs
 */
import { createServer } from "vite";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ALBEDO_URL = "/v2/figures/mira/mira_albedo.png";
const EVIDENCE = resolveEvidence();
const log = (m) => console.log(`[m11-hero-figures-bind] ${m}`);

function resolveEvidence() {
  return join(homedir(), "games/.evidence/m11-render3d-hero-figures-bind");
}

const result = {
  script: "scripts/m11-hero-figures-bind-probe.mjs",
  at: new Date().toISOString(),
  ssot: { file: "src/render3d/billboards.ts", exportName: "FIGURE_SHEET_SOURCES", miraAlbedoUrl: ALBEDO_URL },
  rendererString: null,
  rendererValid: null,
  hero: { loaded: null, failed: null, sheetInfo: null, albedoRequests: [], hardcodeRequests: [] },
  shots: [],
  errors: [],
  pass: false,
};

const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import { bootHeroProbe } from "/src/render3d/hero.ts";
bootHeroProbe();
</script></body></html>`;

const server = await createServer({
  root: process.cwd(),
  server: { port: 0, strictPort: false, host: "127.0.0.1" },
  logLevel: "silent",
});
await server.listen();
const port = server.config.server.port ?? server.httpServer?.address()?.port;
log(`vite dev auf 127.0.0.1:${port}`);

const browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  // KEINE Sheet-Route-Interception: das Sheet muss aus public/ über die
  // SSOT-URL kommen. Nur der Probe-Entry-HTML wird eingespielt.
  await ctx.route("**/src/render3d/index.html*", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }));
  page.on("request", (r) => {
    if (r.url().includes(ALBEDO_URL)) result.hero.albedoRequests.push(r.url());
    if (r.url().includes("/hero-sheets/")) result.hero.hardcodeRequests.push(r.url());
  });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });

  await page.goto(`http://127.0.0.1:${port}/src/render3d/index.html?hero=mira`, { waitUntil: "load" });
  const ready = await page.evaluate(() => window.__lf3dHero.heroReady);
  result.hero.loaded = ready.loaded;
  result.hero.failed = ready.failed;
  if (!ready.loaded.includes("mira") || ready.failed.length > 0) {
    console.error(`FEHLER: Hero nicht über SSOT geladen: ${JSON.stringify(ready)}`);
    process.exit(1);
  }

  // Quellen-Nachweis: Albedo kam über die SSOT-URL, kein Hardcode-Request.
  if (result.hero.albedoRequests.length === 0) {
    console.error(`FEHLER: keine Anfrage auf SSOT-URL ${ALBEDO_URL}`);
    process.exit(1);
  }
  if (result.hero.hardcodeRequests.length > 0) {
    console.error(`FEHLER: Hardcode-Route wurde angefragt: ${JSON.stringify(result.hero.hardcodeRequests)}`);
    process.exit(1);
  }
  log(`Quelle verzeichnet: ${result.hero.albedoRequests[0]}`);

  const info = await page.evaluate(() => {
    const h = window.__lf3dHero.activeHero();
    return h ? { id: h.id, cellPx: h.sheet.cellPx, cols: h.sheet.cols, rows: h.sheet.rows, w: h.sheet.img.w, h: h.sheet.img.h } : null;
  });
  result.hero.sheetInfo = info;
  if (!info || info.cellPx !== 278 || info.w !== 2224) {
    console.error(`FEHLER: gebundenes Sheet ≠ 278-px-Vertrag: ${JSON.stringify(info)}`);
    process.exit(1);
  }

  result.rendererString = await page.evaluate(() => window.__lf3dHero.rendererString);
  result.rendererValid = result.rendererString !== "unknown" &&
    !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) {
    console.error(`FEHLER: ungültiger Renderer: ${result.rendererString}`);
    process.exit(1);
  }

  // Ein Sim-Moment als Sichtbeleg (Held bewegt, Front-Row).
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(300);
    const st = await page.evaluate(() => window.__lf3dHero.heroState());
    if (st.row === 0 && st.moving) break;
  }
  mkdirSync(EVIDENCE, { recursive: true });
  const shot = join(EVIDENCE, "sim-front.png");
  await page.screenshot({ path: shot });
  result.shots.push("sim-front.png");
  log(`shot ${shot}`);

  result.pass = result.errors.length === 0;
  if (!result.pass) {
    console.error(`FEHLER: JS-Fehler im Probe-Lauf: ${JSON.stringify(result.errors)}`);
    process.exit(1);
  }
} finally {
  await browser.close();
  await server.close();
}

writeFileSync(join(EVIDENCE, "probe.json"), JSON.stringify(result, null, 2));
log(`OK: rc=0 — Quelle ${ALBEDO_URL} über SSOT, 0 JS-Fehler, Belege in ${EVIDENCE}`);
process.exit(result.pass ? 0 : 1);
