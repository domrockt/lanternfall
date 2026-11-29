#!/usr/bin/env node
/**
 * m11-render3d-hero-billboard — Probe (K5): Held(tin) als Billboard auf der
 * echten Sim-Kette (SimBindSource, fester Seed 90210).
 *
 * Muster: scripts/m11-bosses-integrate-probe.mjs (vite dev + PROBE_HTML-Route)
 * + scripts/m11-render3d-simbind-probe.mjs (Renderer-Pflicht: SwiftShader =
 * ungültig). Keine FPS-Messung → KEIN flock.
 *
 * Was geprüft wird:
 * - bootHeroProbe (?hero=kael bzw. mira) bootet Welt + ECHTE Sim + Gegner-Horde
 *   + Hero-Billboard; Screenshots je Held (Front-Sicht der Kamera "game").
 * - Bind-Abgleich im Browser: heroState() (Bind-Zustand) gegen simPlayer()
 *   (Sim-Referenz) — Position bitgleich, Octant aus playerDir, Frame aus
 *   animTime; tick läuft, Spieler bewegt sich.
 * - Beleg-JSON nach ~/games/.evidence/m11-render3d-hero-billboard/probe.json.
 *
 * Aufruf: node scripts/m11-render3d-hero-probe.mjs [--seconds 8] [--viewport 1280x720]
 */
import { createServer } from "vite";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const SECONDS = Number(arg("seconds", "8"));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-hero-billboard");
const SHOTS = resolve("shots");

// Sheets (Belege außerhalb des Repos, K1-Doku): Kael retouchiert (280²-Zellen),
// Mira r3-Render (278²-Zellen). Reihen = 8 Richtungen, Spalten = 8 Frames.
const HOME = homedir();
const SHEETS = {
  kael: join(HOME, "games/.evidence/m11-kael-figures/m11-kael-figures-retouch-albedo.png"),
  mira: join(HOME, "games/.assetforge/done/20261129-050212-mira-cd18/mira_albedo.png"),
};

const log = (m) => console.log(`[m11-render3d-hero-probe] ${m}`);

const result = {
  script: "scripts/m11-render3d-hero-probe.mjs",
  at: new Date().toISOString(),
  viewport: `${VW}x${VH}`,
  renderSeconds: SECONDS,
  rendererString: null, // Summary: rendererString des letzten Helden
  rendererValid: null,
  errors: [],
  heroes: {},
  sheets: SHEETS,
  pass: false,
};

for (const [id, p] of Object.entries(SHEETS)) {
  if (!existsSync(p)) {
    console.error(`FEHLER: Sheet fehlt: ${p}`);
    process.exit(1);
  }
}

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
  for (const hero of ["kael", "mira"]) {
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page = await ctx.newPage();
    // Hero-Sheet per Route servieren (Beleg liegt außerhalb des Repos) +
    // Probe-Entry statt render3d/index.html laden.
    await ctx.route(`**/hero-sheets/${hero}.png`, (route) =>
      route.fulfill({ status: 200, contentType: "image/png", body: readFileSync(SHEETS[hero]) }),
    );
    await ctx.route("**/src/render3d/index.html*", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }),
    );
    page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
    });

    await page.goto(`http://127.0.0.1:${port}/src/render3d/index.html?hero=${hero}`, {
      waitUntil: "load",
    });
    const ready = await page.evaluate(() => window.__lf3dHero.heroReady);
    const rendererString = await page.evaluate(() => window.__lf3dHero.rendererString);
    // Renderer-Pflicht (Argus 28.11.): entmaskiert UND bekannt — "unknown"
    // (fehlende debug_renderer_info-Extension) ist ebenfalls ungültig.
    const rendererValid =
      rendererString !== "unknown" && !/swiftshader|llvmpipe|software/i.test(String(rendererString));

    // Rendern + Bind-Abgleich: Start- und Endzustand gegen die Sim-Referenz.
    const sample = () =>
      page.evaluate(() => {
        const h = window.__lf3dHero;
        return { hero: h.heroState(), sim: h.simPlayer(), tick: h.simTick() };
      });
    await page.waitForTimeout(500);
    const start = await sample();
    await page.waitForTimeout(SECONDS * 1000);
    const end = await sample();

    const shotPath = join(SHOTS, `m11-render3d-hero-${hero}.png`);
    await page.screenshot({ path: shotPath });

    const check = (s) => ({
      tick: s.tick,
      posBitEqual: s.hero.x === s.sim.x && s.hero.z === s.sim.z,
      dist: Math.hypot(s.hero.x - s.sim.x, s.hero.z - s.sim.z),
      octantOk: s.hero.row === ((((Math.round(Math.atan2(s.sim.dirX, s.sim.dirZ) / (Math.PI / 4)) % 8) + 8) % 8) + 4) % 8,
      frameOk: s.hero.frame === Math.floor(s.sim.time * 8) % 8,
      moving: s.hero.moving,
    });
    const entry = {
      rendererString, // je Held (Beleg vollständig, Reviewer-Punkt 3)
      rendererValid,
      heroReady: ready,
      shot: shotPath,
      start: check(start),
      end: check(end),
      moved: Math.hypot(end.hero.x - start.hero.x, end.hero.z - start.hero.z) > 0.1,
      tickAdvanced: end.tick > start.tick,
    };
    entry.ok =
      rendererValid &&
      ready.loaded.length === 1 &&
      ready.failed.length === 0 &&
      entry.start.posBitEqual &&
      entry.end.posBitEqual &&
      entry.start.octantOk &&
      entry.end.octantOk &&
      entry.start.frameOk &&
      entry.end.frameOk &&
      entry.moved &&
      entry.tickAdvanced;
    result.heroes[hero] = entry;
    log(`${hero}: ready=${JSON.stringify(ready.loaded)} ok=${entry.ok} tick=${start.tick}→${end.tick}`);
    await ctx.close();
  }

  result.pass =
    result.errors.length === 0 &&
    Object.values(result.heroes).every((h) => h.ok);
  const last = Object.values(result.heroes).at(-1);
  result.rendererString = last?.rendererString ?? null;
  result.rendererValid = last?.rendererValid ?? null;
} finally {
  await browser.close();
  await server.close();
}

mkdirSync(EVIDENCE, { recursive: true });
const out = join(EVIDENCE, "probe.json");
writeFileSync(out, JSON.stringify(result, null, 2));
log(`Beleg: ${out}`);
log(`PASS=${result.pass} (renderer=${result.rendererString}, errors=${result.errors.length})`);
process.exit(result.pass ? 0 : 1);
