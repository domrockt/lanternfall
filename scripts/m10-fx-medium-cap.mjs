#!/usr/bin/env node
// m10-fx-medium-cap (K1/K3): Host-Harness-Probe zu janky-remeasure K4 Hebel 2 —
// ADD-/Partikel-Flächen-Cap für den medium-Tier. Misst im Minute-25-Fenster
// (M25-Fenster, Muster m10-janky-remeasure: natural/topup interleaved, Leerlauf-
// Telemetrie 22–36 Gegner als natural-Regime):
//   - fxActive-Median/Max (Telemetrie-Feld `fxActive` = combat.fx.active.length)
//     je Qualitäts-Tier,
//   - Anteil der Frames > 16,7 ms (janky-remeasure-Befund: ~1/3 der Frames
//     > 16,7 ms -> 2-Vsync-Raster),
//   - rAF-Framezeit p50/p95/p99/worst.
//
// Geräteknoten-Emulation (bewusst, im Skript dokumentiert): der Host rendert auf
// Mesa-iGPU, probeDeviceNode() würde dort nie den Adreno-710-Knoten erkennen und
// das medium-Tier (Geräte-Deckel + QUALITY-Cap) wäre nie aktiv. Die Emulation
// fälscht NUR den WebGL-Renderer-String (init script, vor dem Spiel-Boot) und
// setzt DPR 2 — exakt die Erkennungspfade aus src/config.ts (isDeviceNode) und
// src/logic/quality.ts (classifyDeviceClass). Alle Caps laufen danach über den
// echten Produktionscode. Viewport 640x400 @ DPR 2 = 1280x800 Device-px wie das
// Redmi Pad Pro. Der Renderer-String im Beleg ist dadurch EMULIERT (Feld
// `emulated: true`); ein echter Gerätebeleg bleibt Aufgabe der Geräte-Lanes.
//
// Aufruf (FPS/Echtzeit => Mess-Sperre):
//   flock /home/ai/games/.lf-perf.lock node scripts/m10-fx-medium-cap.mjs \
//     --tag before --out ~/games/.evidence/m10-fx-medium-cap/before.json
// Exit-Codes: 0 = Probe gelaufen, 2 = Renderer ungültig, 1 = Fehler.
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ensureBuild, startServer, loadPlaywright, startRun } from "./harness.mjs";
import { getRendererString, isSwiftShader } from "./lf-renderer.mjs";

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};
const TAG = String(arg("tag", "run"));
const OUT = String(arg("out", join(homedir(), "games", ".evidence", "m10-fx-medium-cap", `${TAG}.json`)));
const WINDOW_MS = Number(arg("winms", "10000"));
const NATURAL_WINDOWS = Number(arg("natural", "3"));
const TOPUP_WINDOWS = Number(arg("topup", "2"));
const TARGET = Number(arg("target", "300"));

// Geräteknoten-Emulation: Renderer-String fälschen (UNMASKED_RENDERER_WEBGL und
// RENDERER, WebGL1+WebGL2), DPR kommt über deviceScaleFactor: 2. Muss VOR dem
// Spiel-Boot laufen (probeDeviceNode cacht einmalig).
const EMULATE = String(arg("emulate", "1")) === "1";
const FAKE_RENDERER = "Adreno (TM) 710";
const FAKE_SCRIPT = `(() => {
  const fake = (proto) => {
    if (!proto) return;
    const orig = proto.getParameter;
    proto.getParameter = function (p) {
      // 0x9245 = UNMASKED_VENDOR_WEBGL, 0x9246 = UNMASKED_RENDERER_WEBGL
      // (gelesen von config.isDeviceNode/classifyDeviceClass und
      // lf-renderer.getRendererString), 0x1f01 = RENDERER.
      if (p === 0x9245 || p === 0x9246 || p === 0x1f01) return ${JSON.stringify(FAKE_RENDERER)};
      return orig.call(this, p);
    };
  };
  fake(WebGLRenderingContext.prototype);
  fake(WebGL2RenderingContext && WebGL2RenderingContext.prototype);
})();`;

// Muster m10-v10-device-m25.mjs / m10-janky-remeasure.mjs: 6 Evolutions-Waffen
// Lv8 (inkl. eternal_winter — Dauer-Aura ist ein realer FX-Verbraucher) +
// 6 Passives Lv5.
const EVOLUTIONS = ["phoenix", "wrath_pendulum", "eternal_winter", "thorn_storm", "thunder_seal", "soul_beacon"];
const PASSIVES = ["heart", "boots", "tome", "charm", "whetstone", "hourglass"];

const pct = (xs, p) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1));
  return Math.round(s[i] * 100) / 100;
};
const median = (xs) => pct(xs, 0.5);

ensureBuild();
const { chromium } = await loadPlaywright();
const server = await startServer();
const browser = await chromium.launch({
  args: [
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--autoplay-policy=no-user-gesture-required",
    // Frame-Arbeit statt VSync-Raster messen (Muster m10-m25-density.mjs):
    "--disable-gpu-vsync",
    "--disable-frame-rate-limit",
  ],
});
// 640x400 @ DPR 2 = 1280x800 Device-px (Redmi Pad Pro).
const page = await browser.newPage({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 2 });
if (EMULATE) await page.addInitScript(FAKE_SCRIPT);

const jsErrors = [];
page.on("pageerror", (e) => jsErrors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") jsErrors.push(m.text()); });

const result = {
  lane: "m10-fx-medium-cap",
  tag: TAG,
  startedAt: new Date().toISOString(),
  emulated: EMULATE,
  fakeRenderer: EMULATE ? FAKE_RENDERER : null,
  viewport: "640x400@2",
  targetEnemies: TARGET,
  windowMs: WINDOW_MS,
  windows: [],
  totals: null,
  jsErrors,
};

try {
  await page.goto(`http://127.0.0.1:${server.port}/?debug=1&seed=7&telemetry=0`);
  result.renderer = await getRendererString(page);
  if (isSwiftShader(result.renderer)) {
    console.error(`[fx-medium-cap] INVALID_RENDERER: ${result.renderer}`);
    process.exitCode = 2;
  } else {
    await startRun(page);
    await page.evaluate(({ evolutions, passives, skipSec }) => {
      window.__lf.god(true);
      window.__lf.autoPlay(true);
      window.__lf.setSuppressLevelUps(true);
      for (const id of evolutions) window.__lf.addWeapon(id, 8);
      for (const id of passives) window.__lf.addPassive(id, 5);
      window.__lf.skipTo(skipSec); // Minute ~24:50 (M25-Fenster, Muster remeasure)
      window.__lf.setTimeScale(1); // Echtzeit wie am Gerät
    }, { evolutions: EVOLUTIONS, passives: PASSIVES, skipSec: 1490 });
    await page.waitForTimeout(2000);

    // Ein Fenster: rAF-Loop, je Frame dt + fxActive + Partikel; Tier je 100 ms.
    const runWindow = (topup) => page.evaluate(({ topup, windowMs, target }) => new Promise((resolve) => {
      const sc = window.__game.scene.getScene("run");
      const start = performance.now();
      let last = start;
      let lastSpawn = start;
      let lastTier = start;
      let frames = 0;
      const dts = [];
      const fxActive = [];
      const particles = [];
      const tiers = {};
      const tick = (now) => {
        const dt = now - last;
        last = now;
        if (frames > 0) dts.push(dt);
        frames++;
        const fx = sc.combat?.fx?.active?.length ?? 0;
        const pa = sc.combat?.particles?.active?.length ?? 0;
        fxActive.push(fx);
        particles.push(pa);
        if (now - lastTier >= 100) {
          lastTier = now;
          const q = window.__lf.state().quality;
          tiers[q] = (tiers[q] ?? 0) + 1;
        }
        if (topup && now - lastSpawn >= 50) {
          lastSpawn = now;
          const deficit = target - (sc.enemies?.count ?? 0);
          if (deficit > 0) window.__lf.spawnEnemy("bog_rat", deficit);
        }
        if (now - start >= windowMs) {
          resolve({ frames, dts, fxActive, particles, tiers });
        } else {
          requestAnimationFrame(tick);
        }
      };
      requestAnimationFrame(tick);
    }), { topup, windowMs: WINDOW_MS, target: TARGET });

    const summarize = ({ frames, dts, fxActive, particles, tiers }, topup) => ({
      topup: topup ? TARGET : 0,
      frames,
      jankyOver16_7: dts.length ? Math.round((dts.filter((d) => d > 16.7).length / dts.length) * 1000) / 10 : null,
      rafP50: pct(dts, 0.5),
      rafP95: pct(dts, 0.95),
      rafP99: pct(dts, 0.99),
      rafWorst: dts.length ? Math.round(Math.max(...dts) * 100) / 100 : null,
      fxActiveMedian: median(fxActive),
      fxActiveMax: fxActive.length ? Math.max(...fxActive) : null,
      fxActiveMean: fxActive.length ? Math.round((fxActive.reduce((a, b) => a + b, 0) / fxActive.length) * 10) / 10 : null,
      particlesMedian: median(particles),
      particlesMax: particles.length ? Math.max(...particles) : null,
      tiers,
    });

    // Interleaved wie m10-janky-remeasure: natural (primär), topup (Referenz).
    const schedule = [];
    for (let i = 0; i < Math.max(NATURAL_WINDOWS, TOPUP_WINDOWS); i++) {
      if (i < NATURAL_WINDOWS) schedule.push(false);
      if (i < TOPUP_WINDOWS) schedule.push(true);
    }
    for (let i = 0; i < schedule.length; i++) {
      const topup = schedule[i];
      const w = summarize(await runWindow(topup), topup);
      w.index = i;
      result.windows.push(w);
      console.log(`[fx-medium-cap] Fenster ${i} (${topup ? "topup" : "natural"}): fxMedian=${w.fxActiveMedian} fxMax=${w.fxActiveMax} janky>16.7=${w.jankyOver16_7}% p95=${w.rafP95} tiers=${JSON.stringify(w.tiers)}`);
    }

    const nat = result.windows.filter((w) => !w.topup);
    result.totals = {
      naturalFxActiveMedian: median(nat.map((w) => w.fxActiveMedian)),
      naturalJankyOver16_7Mean: nat.length
        ? Math.round((nat.reduce((a, w) => a + (w.jankyOver16_7 ?? 0), 0) / nat.length) * 10) / 10
        : null,
      naturalRafP95Max: nat.length ? Math.max(...nat.map((w) => w.rafP95)) : null,
      windowsFxMedianOverall: median(result.windows.map((w) => w.fxActiveMedian)),
    };
    result.finishedAt = new Date().toISOString();
    result.ok = jsErrors.length === 0;
  }
} catch (e) {
  result.error = String(e);
  process.exitCode = 1;
} finally {
  mkdirSync(join(OUT, ".."), { recursive: true });
  writeFileSync(OUT, JSON.stringify(result, null, 2));
  console.log(`[fx-medium-cap] Beleg: ${OUT}`);
  await browser.close().catch(() => {});
  server.stop();
}
