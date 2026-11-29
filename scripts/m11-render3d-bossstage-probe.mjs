#!/usr/bin/env node
/**
 * m11-render3d-bossstage-probe.mjs — Lane m11-render3d-boss-stage (K4/K5).
 *
 * Shot-Reihe des Boss-SPAWN-MOMENTS im GAME-Viewport (Kamera exakt wie
 * main.ts CAM_SETUP.game, nur gelesen) mit ECHTER Sim-Bindung
 * (SimBindSource.bossView → BossBillboardLayer.syncMirror, spawnIntro=true)
 * und ECHTEM HUD-Banner (hud.ts plan-Pfad, Phase announce) als Overlay.
 *
 * Ablauf je Boss (bone_lord = Forge 3 m, moor_queen = Bridge 1,75 m):
 * - debugSpawnBoss(i) → Screenshots bei t = 0 / 0,5 / 1,5 s (stepTicks 0/30/90)
 * - Messung je Shot: Boss-Screen-Rect (BBox-Projektion, Canvas 640x360) gegen
 *   Banner-Union (Platte ∪ HP-Leiste ∪ Countdown, x 202–438) → Überlappung,
 *   voll im Bild (inFrame), Bodenkontakt (feetWorldY vs heightNearest),
 *   Schatten-Skala > 0 ab Intro-Ende.
 *
 * Kein FPS-Budget → kein flock. Belege: ~/games/.evidence/m11-render3d-boss-stage/
 * Abnahme-Shots: shots/abnahme/m11-render3d-boss-stage-spawn-*.png (git-tracked).
 * Aufruf: node scripts/m11-render3d-bossstage-probe.mjs
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-boss-stage");
const SHOTS = resolve(REPO, "shots/abnahme");
const PORT = 5430 + Math.floor(Math.random() * 60);
/** bosses.ts BOSS_SPAWN_INTRO_TICKS (60 Ticks = 1,0 s) — Sweep wartet darauf ab. */
const BOSS_SPAWN_INTRO_TICKS_PAGE = 60;

const log = (m) => console.log(`[m11-render3d-bossstage] ${m}`);

const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden;position:relative}canvas{display:block}</style>
</head><body><script type="module">
import { bootBossStageProbe } from "/src/render3d/bosses.ts";
bootBossStageProbe();
window.__hudReady = (async () => {
  const hud = await import("/src/render3d/hud.ts");
  const cache = hud.createHudTextCache();
  const state = hud.demoHudCoreState(120.5, "announce"); // Banner im Spawn-Moment (v1: 2,4 s Hold)
  const vm = hud.hudViewModelWithBoss(640, 360, state);
  const ops = hud.planHudOverlay(vm, cache);
  const overlay = document.createElement("canvas");
  overlay.width = 640; overlay.height = 360;
  overlay.style.position = "absolute"; overlay.style.left = "0"; overlay.style.top = "0";
  overlay.style.width = "1280px"; overlay.style.height = "720px";
  overlay.style.imageRendering = "pixelated"; overlay.style.pointerEvents = "none";
  document.body.appendChild(overlay);
  const ctx = overlay.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  hud.applyHudOps(ctx, ops, cache);
  // Banner-Union: Platte ∪ HP-Leiste ∪ Countdown (+ Blöcke) — strenge Messbasis
  const b = vm.boss ?? {};
  const rects = [b.plate, b.bar?.box, b.countdown?.box].filter(Boolean);
  const banner = {
    x: Math.min(...rects.map((r) => r.x)),
    y: Math.min(...rects.map((r) => r.y)),
  };
  banner.w = Math.max(...rects.map((r) => r.x + r.w)) - banner.x;
  banner.h = Math.max(...rects.map((r) => r.y + r.h)) - banner.y;
  window.__bannerRect = banner;
  return banner;
})();
</script></body></html>`;

async function waitForVite() {
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/bosses.ts`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("vite devserver nicht bereit");
}

const result = {
  script: "scripts/m11-render3d-bossstage-probe.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  banner: null,
  series: {},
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
  mkdirSync(SHOTS, { recursive: true });
  const pw = await (async () => {
    try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
  })();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route("**/src/render3d/index.html*", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });
  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__lf3d && window.__lf3d.bossReady && window.__hudReady, null, { timeout: 60000 });
  const ready = await page.evaluate(() => window.__lf3d.bossReady);
  log(`Boss-Atlanten geladen: ${ready.loaded.join(", ")}, fehlend: ${ready.failed.join(", ") || "-"}`);

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString) && result.rendererString !== "unknown";
  log(`Renderer: ${result.rendererString}`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);
  result.banner = await page.evaluate(() => window.__bannerRect);

  // ── K4-Sweep (Supervisor-Steuerung): Anker-Offsets als Parameter, max. 10
  // Varianten mit festem Limit; wählt „voll im Bild + 0 Banner-Überlappung"
  // mit maximalem Randabstand. Worst Case bone_lord (3×3 m Quadratzelle).
  const SWEEP = [
    [1.2, 2.6], [1.2, 3.2],
    [1.45, 2.6], [1.45, 3.2], [1.45, 3.8],
    [1.7, 2.6], [1.7, 3.2], [1.7, 3.8], [1.7, 4.4], [1.7, 5.0],
  ];
  async function sweep() {
    await page.evaluate(() => window.__lf3d.spawn(1));
    // Spawn-Erkennung erfolgt beim ersten Sync (Tick 0) — abwarten, DANN Intro
    // mit 60 Ticks abschließen (Grow = 1), sonst misst der Sweep rise(0).
    await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
    await page.evaluate((n) => window.__lf3d.stepTicks(n), BOSS_SPAWN_INTRO_TICKS_PAGE); // Rise fertig, Grow = 1
    await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
    const rows = [];
    for (const [front, side] of SWEEP) {
      await page.evaluate(({ f, s }) => window.__lf3d.setAnchor(f, s), { f: front, s: side });
      await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
      const rect = await page.evaluate(() => window.__lf3d.screenRect("bone_lord"));
      const b = result.banner;
      const ovX = Math.max(0, Math.min(rect.x1, b.x + b.w) - Math.max(rect.x0, b.x));
      const ovY = Math.max(0, Math.min(rect.y1, b.y + b.h) - Math.max(rect.y0, b.y));
      const overlapPx = Math.round(ovX * ovY);
      const inFrame = !!(rect.inFrameX && rect.inFrameY);
      const margin = Math.round(Math.min(
        rect.x0, rect.y0, 640 - rect.x1, 360 - rect.y1,
        rect.x1 <= b.x ? b.x - rect.x1 : rect.x0 >= b.x + b.w ? rect.x0 - (b.x + b.w) : -1,
      ));
      rows.push({ front, side, x0: Math.round(rect.x0), y0: Math.round(rect.y0), x1: Math.round(rect.x1), y1: Math.round(rect.y1), overlapPx, inFrame, margin });
      log(`sweep front=${front} side=${side}: rect=${rows.at(-1).x0},${rows.at(-1).y0}-${rows.at(-1).x1},${rows.at(-1).y1} overlap=${overlapPx}px inFrame=${inFrame} margin=${margin}`);
    }
    const ok = rows.filter((r) => r.overlapPx === 0 && r.inFrame);
    ok.sort((a, b2) => b2.margin - a.margin);
    result.sweep = { rows, best: ok[0] ?? null };
    writeFileSync(join(EVIDENCE, "bossstage-sweep.json"), JSON.stringify(result.sweep, null, 2) + "\n");
    log(`Sweep-Bester: ${ok[0] ? `front=${ok[0].front} side=${ok[0].side} (margin ${ok[0].margin})` : "KEINE Variante trifft das Kriterium"}`);
    return result.sweep;
  }

  const sweepArg = process.argv.includes("--sweep");
  if (sweepArg) {
    await sweep();
    result.pass = result.errors.length === 0 && result.rendererValid && !!result.sweep.best;
    writeFileSync(join(EVIDENCE, "bossstage-probe.json"), JSON.stringify(result, null, 2) + "\n");
    if (!result.pass) { log("FAIL"); process.exitCode = 1; } else log("PASS (sweep)");
  } else {
    await runSeries();
  }

  async function runSeries() {
    // Reihe 1: bone_lord (Forge, 3 m — fordernder Fall)
    await page.evaluate(() => window.__lf3d.spawn(1));
    await shotSeries(1, "bone-lord");

    // Reihe 2: moor_queen (Bridge, 1,75 m) — zweiter Boss-Typ. Vorher bone_lord
    // despawnen: beide Bosse teilen denselben Spieler-Anker, der später ge-
    // zeichnete (entries-Reihenfolge) würde die moor_queen-Shots überdecken.
    await page.evaluate(() => {
      const s = window.__lf3d.src();
      s.hurtBoss(1, 1e9); // bone_lord töten → Despawn, Slot geparkt
    });
    await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
    await page.evaluate(() => window.__lf3d.spawn(0));
    await shotSeries(0, "moor-queen");

    result.pass = result.errors.length === 0 && result.rendererValid
      && Object.values(result.series).every((s) => Object.values(s).every((r) => r.ok));
  }

  async function shotSeries(idx, tag) {
    result.series[tag] = {};
    for (const [label, ticks] of [["t0", 0], ["t05", 30], ["t15", 60]]) {
      if (ticks > 0) await page.evaluate((n) => window.__lf3d.stepTicks(n), ticks);
      // rAF abwarten: Sync + Render mit dem neuen Tick-Zustand
      await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
      const rect = await page.evaluate((b) => window.__lf3d.screenRect(b), tag === "bone-lord" ? "bone_lord" : "moor_queen");
      const mirror = await page.evaluate((b) => {
        const s = window.__lf3d.src();
        const i = s.bossView.bossIds.indexOf(b);
        return { x: s.bossView.x[i], z: s.bossView.z[i], alive: s.bossView.alive[i], tick: s.tick.value };
      }, tag === "bone-lord" ? "bone_lord" : "moor_queen");
      // Bodenkontakt: Fußpunkt = Geländehöhe (heightNearest über vite importieren)
      const ground = await page.evaluate(async ({ b }) => {
        const wf = await import("/src/render3d/worldfield.ts");
        const r = window.__lf3d.screenRect(b);
        return r ? wf.heightNearest(r.posX, r.posZ) : -1;
      }, { b: tag === "bone-lord" ? "bone_lord" : "moor_queen" });
      const b = result.banner;
      const overlapX = rect ? Math.max(0, Math.min(rect.x1, b.x + b.w) - Math.max(rect.x0, b.x)) : 0;
      const overlapY = rect ? Math.max(0, Math.min(rect.y1, b.y + b.h) - Math.max(rect.y0, b.y)) : 0;
      const rec = {
        shot: `shots/abnahme/m11-render3d-boss-stage-spawn-${tag}-${label}.png`,
        rect, mirror, ground, tick: mirror.tick,
        banner: b,
        overlapPx: Math.round(overlapX * overlapY),
        inFrame: rect ? !!(rect.inFrameX && rect.inFrameY) : false,
        groundContact: rect ? Math.abs(rect.feetWorldY - ground) < 1e-6 : false,
        shadowScaleX: rect ? rect.shadowScaleX : -1,
      };
      rec.ok = rec.inFrame && rec.overlapPx === 0 && rec.groundContact && (label === "t15" ? rec.shadowScaleX > 0 : true);
      result.series[tag][label] = rec;
      const shotAbs = join(SHOTS, `m11-render3d-boss-stage-spawn-${tag}-${label}.png`);
      await page.screenshot({ path: shotAbs });
      copyFileSync(shotAbs, join(EVIDENCE, `m11-render3d-boss-stage-spawn-${tag}-${label}.png`));
      log(`${tag} ${label}: inFrame=${rec.inFrame} overlap=${rec.overlapPx}px ground=${rec.groundContact} shadow=${rec.shadowScaleX.toFixed(3)} rect=${rect ? `${Math.round(rect.x0)},${Math.round(rect.y0)}-${Math.round(rect.x1)},${Math.round(rect.y1)}` : "-"}`);
    }
  }

  // Reihe 1/2 jetzt über runSeries() (sweepArg-Zweig oben)
} catch (e) {
  result.errors.push(String(e));
} finally {
  writeFileSync(join(EVIDENCE, "bossstage-probe.json"), JSON.stringify(result, null, 2) + "\n");
  log(`Beleg: ${EVIDENCE}/bossstage-probe.json`);
  if (browser) await browser.close();
  vite.kill();
}
if (!result.pass) {
  log(`FAIL: ${result.errors.join(" | ")}`);
  process.exitCode = 1;
} else {
  log("PASS");
}
