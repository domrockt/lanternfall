/**
 * m11-render3d-hudboss-probe.mjs — Lane m11-render3d-hud-boss-banner (K4).
 *
 * Headless-Render des 3D-HUD-Boss-Banners (Boss-HP-Leiste + Ankündigungs-
 * Banner + Countdown) für alle 3 Phasen — ÜBER der echten 3D-Welt
 * (art-director R1: Belege müssen das Geprüfte zeigen, Schwarz-Belege sind
 * ungültig). Die ECHTE Boss-Quelle (BossMirror, Verkabelung in main.ts) ist
 * NICHT Teil dieser Lane — daher zeichnet der Probe das HUD-Banner isoliert
 * über dem laufenden Spiel: dist/render3d (Build) liefert Welt + Kern-HUD,
 * der Probe legt ein Overlay-Canvas an und rendert den Plan-Pfad
 * (demoHudCoreState(t, phase) -> hudViewModelWithBoss -> planHudOverlay ->
 * applyHudOps) mit dem echten Glyph-Raster aus src/render3d/hud.ts, geladen
 * über den Vite-Dev-Server (TS-Transform, kein Repo-Build-Eingriff).
 *
 * Phasen: none / announce / active / activeFull (bossHpRatio = 1, art-director
 * R1: volle Leiste als zweiter Active-Beleg).
 *
 * Prüft je Phase × Format:
 * - WebGL-Renderer-String des SPIELS (SwiftShader/llvmpipe = ungültig)
 * - Plan ganzzahlig (rect x/y/w/h, text x/y)
 * - auditHudOps leer (0 fraktionale Kanten)
 * - 0 Überlappungen der Boss-Ops mit den Kern-HUD-Zonen (hudAnchorBoxes)
 * Screenshots (Abnahme, git-tracked):
 *   shots/abnahme/m11-render3d-hud-boss-banner-<phase>-<format>.png
 *   + Kopie nach ~/games/.evidence/m11-render3d-hud-boss-banner/
 * Rohdaten: ~/games/.evidence/m11-render3d-hud-boss-banner/hudboss-probe.json
 *
 * Aufruf: node scripts/m11-render3d-hudboss-probe.mjs   (erst npm run build!)
 *   (kein flock: kein FPS-Budget, Screenshots + Ganzzahl-Prüfung sind
 *   lastunabhängig)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-hud-boss-banner");
const SHOTS = resolve("shots/abnahme");

/** HUD-Phasen; Referenz-Logik ist die 640×360-Bind-Lane (Res je Format unten). */

const PHASES = [
  { name: "none", phase: "none", hpRatio: undefined },
  { name: "announce", phase: "announce", hpRatio: undefined },
  { name: "active", phase: "active", hpRatio: undefined },
  { name: "activeFull", phase: "active", hpRatio: 1 },
];

const FORMATS = [
  { name: "640x360", vw: 640, vh: 360, dsf: 1, resW: 640, resH: 360 },
  { name: "780x360x3", vw: 780, vh: 360, dsf: 3, resW: 640, resH: 360 },
  { name: "1080p", vw: 1920, vh: 1080, dsf: 1, resW: 960, resH: 540 },
];

const result = {
  script: "scripts/m11-render3d-hudboss-probe.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  combos: {},
  pass: false,
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

// --- Vite-Dev-Server als TS-Modulquelle (kein Build-Eingriff im Repo) -------

const vitePort = 5900 + Math.floor(Math.random() * 90);
const viteLog = resolve(homedir(), "tmp", `m11-render3d-hud-boss-banner-vite-${vitePort}.log`);
const vite = spawn("npx", ["vite", "--port", String(vitePort), "--strictPort",
  "--logLevel", "warn", "--host", "127.0.0.1"], {
  stdio: ["ignore", openSync(viteLog, "a"), openSync(viteLog, "a")],
});
const viteBase = `http://127.0.0.1:${vitePort}`;

async function waitViteReady() {
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`${viteBase}/src/render3d/hud.ts`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Vite-Dev-Server nicht bereit (Log: ${viteLog})`);
}

// --- Statischer Server für den Build (Welt + Kern-HUD) -----------------------

const distPort = 5990 + Math.floor(Math.random() * 9);
const distSrv = spawn("python3", ["-m", "http.server", String(distPort),
  "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const distBase = `http://127.0.0.1:${distPort}`;

async function waitDistReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${distBase}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Build-Server nicht bereit");
}

// --- In-Page-Setup: Overlay-Canvas über dem Spiel + Plan-Render --------------
// Läuft im Browser: importiert hud/core vom Vite-Origin (CORS: vite erlaubt
// 127.0.0.1-Origin), richtet das Overlay exakt über dem Spiel-HUD-Canvas.

const PAGE_MAIN = async (viteOrigin, w, h) => {
  const hud = await import(`${viteOrigin}/src/render3d/hud.ts`);
  const core = await import(`${viteOrigin}/src/ui/hud-core.ts`);
  window.__probe = { hud, core };

  // Overlay-Canvas: Backing = HUD-Logik-Auflösung (w×h, wie das Spiel mit
  // setResolution rendert), CSS exakt wie das Spiel-HUD-Canvas → gleiche
  // Skalierung/Position, pixelated.
  const gameCanvases = [...document.querySelectorAll("canvas")];
  const gameHud = gameCanvases.find((c) => c.style.pointerEvents === "none")
    ?? gameCanvases[gameCanvases.length - 1];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.style.position = "absolute";
  canvas.style.left = gameHud.style.left;
  canvas.style.top = gameHud.style.top;
  canvas.style.width = gameHud.style.width;
  canvas.style.height = gameHud.style.height;
  canvas.style.imageRendering = "pixelated";
  canvas.style.pointerEvents = "none";
  gameHud.parentElement.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  window.__renderPhase = (phase, hpRatio, time) => {
    const cache = hud.createHudTextCache();
    const state = hud.demoHudCoreState(time, phase);
    if (hpRatio !== undefined && state.bossHpRatio !== undefined) {
      state.bossHpRatio = hpRatio;
    }
    const vm = hud.hudViewModelWithBoss(w, h, state);
    const ops = hud.planHudOverlay(vm, cache);
    ctx.clearRect(0, 0, w, h);
    hud.applyHudOps(ctx, ops, cache);

    const nonInt = ops.filter((o) =>
      (o.kind === "rect" && !(Number.isInteger(o.x) && Number.isInteger(o.y)
        && Number.isInteger(o.w) && Number.isInteger(o.h)))
      || (o.kind === "text" && !(Number.isInteger(o.x) && Number.isInteger(o.y)))
    ).length;
    const audit = hud.auditHudOps(ops, w, h);

    // Boss-Ops (y >= Platte) gegen Kern-HUD-Zonen — AC K3.
    const plateY = 30;
    const zones = Object.values(core.hudAnchorBoxes(w, h, { iconCount: 4 }));
    const bossOps = ops.filter((o) => o.y >= plateY);
    const rectOf = (o) => o.kind === "rect"
      ? { x: o.x, y: o.y, w: o.w, h: o.h }
      : { x: o.x, y: o.y, w: o.text.length * 6, h: 7 };
    let overlaps = 0;
    for (const o of bossOps) {
      const r = rectOf(o);
      for (const z of zones) {
        if (r.x < z.x + z.w && z.x < r.x + r.w && r.y < z.y + z.h && z.y < r.y + r.h) overlaps++;
      }
    }
    const bossTexts = ops.filter((o) => o.kind === "text" && o.y >= plateY).map((o) => o.text);
    return { opsCount: ops.length, nonInt, auditLen: audit.length, overlaps, bossTexts };
  };
  return { ok: true };
};

// Funktions-Source für page.evaluate: Funktion als Text, im Browser mit
// (viteBase, w, h) selbst aufgerufen — Konstanten werden zu Parametern.
const PAGE_FN_SRC = `(${PAGE_MAIN})`;

let browser = null;
try {
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build'.");
    process.exit(1);
  }
  await Promise.all([waitViteReady(), waitDistReady()]);
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const fmt of FORMATS) {
    const context = await browser.newContext({
      viewport: { width: fmt.vw, height: fmt.vh },
      deviceScaleFactor: fmt.dsf,
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`[${fmt.name}] pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
        result.errors.push(`[${fmt.name}] console: ${m.text()}`);
      }
    });
    await page.goto(`${distBase}/render3d/index.html`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 20000 },
    );
    await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), {
      w: fmt.resW, h: fmt.resH,
    });
    // Debug-Statuszeile entfernen (liegt fix über dem HUD-Streifen) — Abnahme-Sicht.
    await page.evaluate(() => document.getElementById("lf3d-status")?.remove());
    if (!result.rendererString) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      const r = (result.rendererString || "").toLowerCase();
      result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe")
        && r !== "unknown" && r.length > 0;
    }
    await page.evaluate(
      `(${PAGE_FN_SRC})(${JSON.stringify(viteBase)}, ${fmt.resW}, ${fmt.resH})`,
    );

    for (const phase of PHASES) {
      const check = await page.evaluate(
        (p) => window.__renderPhase(p.phase, p.hpRatio, 120.5), phase,
      );
      check.ok = check.nonInt === 0 && check.auditLen === 0 && check.overlaps === 0;
      const shot = `m11-render3d-hud-boss-banner-${phase.name}-${fmt.name}.png`;
      const shotAbs = resolve(SHOTS, shot);
      await page.screenshot({ path: shotAbs });
      copyFileSync(shotAbs, resolve(EVIDENCE, shot));
      result.combos[`${phase.name}/${fmt.name}`] = { shot: `shots/abnahme/${shot}`, check };
    }
    await context.close();
  }

  await browser.close();
  browser = null;

  result.pass = result.rendererValid
    && Object.values(result.combos).every((c) => c.check.ok)
    && result.errors.length === 0;
  writeFileSync(resolve(EVIDENCE, "hudboss-probe.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  result.errors.push(String(e));
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(resolve(EVIDENCE, "hudboss-probe.json"), JSON.stringify(result, null, 2));
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
  distSrv.kill();
}
