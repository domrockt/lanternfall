#!/usr/bin/env node
/**
 * m11-coven-gruppe-probe.mjs — Lane m11-render3d-coven-gruppe (Grafik-Todo 2.6).
 *
 * Misst die Coven-GRUPPE (Priesterin + 2 Akolythen) im ECHTEN Szenen-Kontext:
 * WorldField + LightsRig + CovenGroupLayer (src/render3d/bosses.ts, drei
 * Forge-Billboards aus composition.json forgeParts), zwei Kameras:
 *   - game    : main.ts CAM_SETUP.game (dist 25, tilt 50°, fov 25, lift 0,6)
 *   - closeup : Sicht-Closeup auf die Gruppe
 *
 * Je Figur: Bildposition, Silhouetten-Breite/-Höhe (Bildhöhen-%), Weltmaß,
 * Facing, Bodenkontakt (Fußlinie vs. Kontaktschatten). Je Paar:
 * Interpenetration (gemeinsame Pixel) + minimale sichtbare Silhouetten-Lücke.
 * Masken = Pixel-Diff gegen die leere Szene (Schatten aus) → echte
 * Alpha-Silhouette, keine BBox-Schätzung.
 *
 * Aufruf:  node scripts/m11-coven-gruppe-probe.mjs --tag vorher|nachher
 *   --tag vorher   : Beleg nach ~/games/.evidence/m11-render3d-coven-gruppe/
 *   --tag nachher  : zusätzlich Abnahme-Shots nach shots/abnahme/ + Kontaktbogen
 *
 * Keine FPS-Messung → kein flock. Renderer-Pflicht: iGPU (SwiftShader = FAIL).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-coven-gruppe");
const SHOTS = resolve(REPO, "shots/abnahme");
const PORT = 5620 + Math.floor(Math.random() * 60);

const TAG = (() => {
  const i = process.argv.indexOf("--tag");
  const v = i >= 0 ? process.argv[i + 1] : "vorher";
  return v === "nachher" ? "nachher" : "vorher";
})();

/** Dom-Band 12:15Z: Bosse 2,4–3,0 m Weltmaß und >= 15 % Bildhöhe @ dist ~25. */
const BAND = { minHeightFrac: 0.15, minWorldM: 2.4, maxWorldM: 3.0, minGapPx: 8 };

const log = (m) => console.log(`[m11-coven-gruppe] ${m}`);

const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import { bootCovenGruppeProbe } from "/src/render3d/bosses.ts";
bootCovenGruppeProbe();
</script></body></html>`;

async function waitForVite() {
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/bosses.ts`);
      if (r.ok) return;
    } catch {
      /* noch nicht bereit */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("vite devserver nicht bereit");
}

const nextFrame = (page) =>
  page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));

const result = {
  script: "scripts/m11-coven-gruppe-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  band: BAND,
  groupReady: null,
  game: null,
  closeup: null,
  figures: [],
  checks: [],
  pass: false,
};

const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
  cwd: REPO,
  stdio: ["ignore", "ignore", "inherit"],
});

let browser = null;
try {
  await waitForVite();
  log(`vite auf :${PORT}`);
  mkdirSync(EVIDENCE, { recursive: true });
  if (TAG === "nachher") mkdirSync(SHOTS, { recursive: true });
  const pw = await (async () => {
    try {
      return require("playwright");
    } catch {
      return require("/usr/lib/node_modules/playwright");
    }
  })();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route("**/src/render3d/index.html*", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }),
  );
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__lf3d, null, { timeout: 60000 });
  await page.waitForFunction(() => window.__lf3d.groupReady, null, { timeout: 60000 });
  const groupReady = await page.evaluate(() => window.__lf3d.groupReady);
  result.groupReady = groupReady;
  log(`Gruppe geladen: ${JSON.stringify(groupReady.loaded)} failed=${JSON.stringify(groupReady.failed)}`);
  if (!Array.isArray(groupReady.loaded) || groupReady.loaded.length !== 3 || groupReady.failed.length) {
    throw new Error(`GRUPPE UNVOLLSTAENDIG: ${JSON.stringify(groupReady)}`);
  }

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString) && result.rendererString !== "unknown";
  log(`Renderer: ${result.rendererString}`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

  // --- Beide Kameras messen + Shots ---
  for (const cam of ["game", "closeup"]) {
    await page.evaluate((c) => window.__lf3d.setCam(c), cam);
    await nextFrame(page);
    const shot = join(EVIDENCE, `gruppe-${TAG}-${cam}-1280x720.png`);
    await page.screenshot({ path: shot });
    const m = await page.evaluate(() => window.__lf3d.measureGroup());
    result[cam] = { shot, ...m };
    log(`${cam}: ${m.figures.map((f) => `${f.role} h=${f.rect.heightPx}px/${(f.rect.heightFrac * 100).toFixed(1)}% world=${f.heightM}m x=${f.rect.centerX}`).join(" | ")}`);
    log(`${cam} Paare: ${m.pairs.map((p) => `${p.pair.join("/")} gap=${p.minSilhouetteGapPx}px overlap=${p.overlapPx}px`).join(" | ")}`);
  }

  // --- Abnahme-Checks auf der Game-Kamera (Dom-Band + Trennung) ---
  result.figures = result.game.figures;
  for (const f of result.game.figures) {
    const okFrac = f.rect.heightFrac >= BAND.minHeightFrac;
    const okWorld = f.heightM >= BAND.minWorldM && f.heightM <= BAND.maxWorldM;
    const okGround = Math.abs(f.groundDelta) <= 0.001;
    const okShadow = f.shadowScale > 0 && Math.abs(f.screenFeetVsShadowPx) <= 8;
    result.checks.push({ role: f.role, kind: "heightFrac", value: f.rect.heightFrac, ok: okFrac });
    result.checks.push({ role: f.role, kind: "worldM", value: f.heightM, ok: okWorld });
    result.checks.push({ role: f.role, kind: "groundDelta", value: f.groundDelta, ok: okGround });
    result.checks.push({ role: f.role, kind: "feetVsShadowPx", value: f.screenFeetVsShadowPx, ok: okShadow });
  }
  for (const p of result.game.pairs) {
    result.checks.push({
      role: p.pair.join("/"),
      kind: "silhouetteSeparation",
      value: { gapPx: p.minSilhouetteGapPx, overlapPx: p.overlapPx },
      ok: p.overlapPx === 0 && p.minSilhouetteGapPx !== null && p.minSilhouetteGapPx >= BAND.minGapPx,
    });
  }
  result.pass =
    result.errors.length === 0 &&
    result.rendererValid &&
    result.checks.length > 0 &&
    result.checks.every((c) => c.ok);
  log(`Checks: ${result.checks.filter((c) => c.ok).length}/${result.checks.length} ok → ${result.pass ? "PASS" : "FAIL"}`);
  for (const c of result.checks.filter((x) => !x.ok)) log(`  FAIL ${c.role} ${c.kind}=${JSON.stringify(c.value)}`);

  // --- Kontaktbogen (nur Nachher): game + closeup + 3 Einzelfiguren ---
  if (TAG === "nachher") {
    const parts = [];
    for (const role of groupReady.loaded) {
      await page.evaluate((r) => {
        const l = window.__lf3d.layer();
        l.setVisible("all", false);
        l.setVisible(r, true);
        window.__lf3d.setCam("closeup");
      }, role);
      await nextFrame(page);
      const p = join(EVIDENCE, `gruppe-nachher-einzel-${role}-1280x720.png`);
      await page.screenshot({ path: p });
      parts.push(p);
      log(`Einzel-Shot ${role} → ${p}`);
    }
    await page.evaluate(() => {
      const l = window.__lf3d.layer();
      l.setVisible("all", true);
      window.__lf3d.setCam("game");
    });
    await nextFrame(page);
    const gameShot = join(SHOTS, "m11-coven-gruppe-nachher-game-1280x720.png");
    await page.screenshot({ path: gameShot });
    const closeShot = join(SHOTS, "m11-coven-gruppe-nachher-closeup-1280x720.png");
    copyFileSync(result.closeup.shot, closeShot);
    try {
      const sheet = join(SHOTS, "m11-coven-gruppe-kontaktbogen.png");
      execFileSync("montage", [
        gameShot, closeShot,
        ...parts,
        "-tile", "3x2", "-geometry", "+4+4", "-background", "#101418", sheet,
      ]);
      result.kontaktbogen = sheet;
      log(`Kontaktbogen → ${sheet}`);
    } catch (e) {
      result.errors.push(`kontaktbogen: ${e?.message ?? e}`);
    }
  }

  const out = join(EVIDENCE, `${TAG}.json`);
  writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
  log(`Beleg → ${out}`);
  if (!result.rendererValid || result.errors.length) process.exitCode = 1;
} catch (e) {
  result.errors.push(String(e?.message ?? e));
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(join(EVIDENCE, `${TAG}.json`), JSON.stringify(result, null, 2) + "\n");
  log(`FAIL: ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  vite.kill("SIGTERM");
}
