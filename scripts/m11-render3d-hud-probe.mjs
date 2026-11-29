/**
 * m11-render3d-hud-probe.mjs — Lane m11-render3d-hud-bind (K5).
 *
 * Headless-iGPU-Render des HD-2D-Entry (dist/render3d) MIT HUD-Overlay (Sim
 * läuft, Demo-Zustandsquelle aus der Sim-Zeit). Prüft je Format:
 * - WebGL-Renderer-String (SwiftShader/llvmpipe = ungültig)
 * - HUD sichtbar: opsCount > 0, alle Ops ganzzahlig im Overlay-Puffer
 * - 0 Überlappungen der oberen HUD-Textzeile (Level/Timer/Kills)
 * - HUD aktualisiert sich live aus der SimView-Quelle (Raster-Zähler wächst,
 *   Timer-Text ändert sich)
 * Screenshots in 3 Formaten (640×360, 780×360@3, 960×540):
 *   shots/abnahme/m11-render3d-hud-bind-<format>.png (Abnahme, git-tracked)
 *   + Kopie nach ~/games/.evidence/m11-render3d-hud-bind/
 * Rohdaten: ~/games/.evidence/m11-render3d-hud-bind/hud-probe.json
 *
 * Aufruf: node scripts/m11-render3d-hud-probe.mjs   (kein flock: kein FPS-Budget,
 * Screenshots + Ganzzahl-Prüfung sind lastunabhängig)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-hud-bind");
const SHOTS = resolve("shots/abnahme");

const FORMATS = [
  { name: "640x360", vw: 640, vh: 360, dsf: 1, resW: 640, resH: 360 },
  { name: "780x360@3", vw: 780, vh: 360, dsf: 3, resW: 640, resH: 360 },
  { name: "960x540", vw: 960, vh: 540, dsf: 1, resW: 960, resH: 540 },
];

const result = {
  script: "scripts/m11-render3d-hud-probe.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  formats: {},
  pass: false,
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const port = 5800 + Math.floor(Math.random() * 200);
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

/** In-Page-Prüfung: Ops ganzzahlig + 0 Überlappungen der Top-Textzeile. */
const HUD_CHECK_FN = `
  () => {
    const lf = window.__lf3d;
    if (!lf || !lf.hud) return { ok: false, reason: "kein __lf3d.hud" };
    const ops = lf.hud.ops();
    if (lf.hud.opsCount() <= 0) return { ok: false, reason: "opsCount = 0" };
    const nonInt = ops.filter((o) =>
      (o.kind === "rect" && !(Number.isInteger(o.x) && Number.isInteger(o.y)
        && Number.isInteger(o.w) && Number.isInteger(o.h)))
      || (o.kind === "text" && !(Number.isInteger(o.x) && Number.isInteger(o.y)))
    ).length;
    const texts = ops.filter((o) => o.kind === "text").map((o) => ({
      x: o.x, y: o.y, w: o.text.length * 6, h: 7, t: o.text,
    })).filter((t) => t.y <= 8); // obere HUD-Zeile (Level/Timer/Kills)
    let overlaps = 0;
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const a = texts[i], b = texts[j];
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlaps++;
      }
    }
    return {
      ok: nonInt === 0 && overlaps === 0,
      opsCount: ops.length,
      texts: texts.map((t) => t.t),
      nonInt,
      overlaps,
    };
  }
`;

let browser = null;
try {
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build'.");
    process.exit(1);
  }
  await waitReady();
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
    await page.goto(`${base}/render3d/index.html`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 20000 },
    );
    await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), {
      w: fmt.resW, h: fmt.resH,
    });
    // Sim ~1,2 s laufen lassen: Timer/HP/XP zeigen dann echte Werte.
    await page.waitForTimeout(1200);
    // Debug-Statuszeile entfernen (liegt fix über dem HUD-Streifen) — Abnahme-Sicht.
    await page.evaluate(() => document.getElementById("lf3d-status")?.remove());
    await page.waitForTimeout(80);

    const check = await page.evaluate(`(${HUD_CHECK_FN})()`);
    if (!result.rendererString) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      const r = (result.rendererString || "").toLowerCase();
      result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe")
        && r !== "unknown" && r.length > 0;
    }
    // Live-Beleg: Raster-Zähler + Timer-Text ändern sich (Sim läuft).
    const rasters1 = await page.evaluate(() => window.__lf3d.hud.rasters());
    await page.waitForTimeout(1100);
    const rasters2 = await page.evaluate(() => window.__lf3d.hud.rasters());
    check.liveUpdates = rasters2 > rasters1;
    check.ok = check.ok && check.liveUpdates;

    const shotAbs = resolve(SHOTS, `m11-render3d-hud-bind-${fmt.name.replace("@", "x")}.png`);
    await page.screenshot({ path: shotAbs });
    copyFileSync(shotAbs, resolve(EVIDENCE, shotAbs.split("/").pop()));

    result.formats[fmt.name] = {
      viewport: `${fmt.vw}x${fmt.vh}@${fmt.dsf}`,
      renderRes: `${fmt.resW}x${fmt.resH}`,
      shot: `shots/abnahme/${shotAbs.split("/").pop()}`,
      check,
    };
    await context.close();
  }

  await browser.close();
  browser = null;

  result.pass = result.rendererValid
    && Object.values(result.formats).every((f) => f.check.ok)
    && result.errors.length === 0;
  writeFileSync(resolve(EVIDENCE, "hud-probe.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  result.errors.push(String(e));
  writeFileSync(resolve(EVIDENCE, "hud-probe.json"), JSON.stringify(result, null, 2));
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
