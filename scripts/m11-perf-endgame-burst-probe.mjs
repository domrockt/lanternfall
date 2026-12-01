#!/usr/bin/env node
/**
 * m11-perf-endgame-burst-probe.mjs — Lane m11-perf-endgame-burst-budget (K1).
 *
 * Misst den ECHTEN v2-Game-Entry (src/render3d/index.html?sim=bind&combat=0)
 * auf der BOT-/COMBAT-OFF-BASIS (combatMode === null beim Load, wie bei der
 * Einfuehrung der Probe). Der Kampf wird erst NACH dem 30x-Vorspulen ueber den
 * Harness-Hook (buildWeapons, Muster scripts/m11-v2-fullrun-guard.mjs) aktiviert:
 *   - kein Spieler-Build (Entry-Default seit 29295821 waere ?sim=bind allein)
 *   - der Bot raeumt waehrend des Vorspulens nicht das Feld leer.
 * Vertrag: die Probe bricht ab, wenn beim Start combatMode !== null ist.
 *   1) ruhige Szene (Minute 0),
 *   2) Minute 25 (Sim mit timeScale 30 vorgespielt, danach Scale 1 — der
 *      Frame-Pfad läuft durchgehend, Welt-Chunks streamen mit),
 *   3) 500-Gegner-Burst (echte Sim-Entitaeten am Spawn-Ring, Top-up wie perf.mjs).
 *
 * Zielauflösung per --w/--h (Default 2560x1600 = Tablet-native des v2-Entries;
 * 780x360 bildet die Abnahme-Klasse „780x360@3" bei DPR3 ab).
 *
 * Je Phase: fpsAvg/fpsMin (1-s-Fenster, Minimum zählt), Frame p50/p95/p99/max,
 * renderer.info calls/triangles, Fx-Instanzen (live/rendered/lod/cap) und
 * Attribution ms (js/fx/billboards/details/world/hud/post) + JS-Fehler + Renderer.
 *
 * Aufruf (FPS = immer unter der Mess-Sperre):
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-perf-endgame-burst-probe.mjs --tag vorher
 *   Optionen: --tag <name> --out <dir> --seconds <s> --phase all|quiet|m25|burst
 *             --w <px> --h <px> --dpr <n> --burst <n> --shots
 * Ergebnis: <out>/m11-perf-endgame-burst-<tag>.json (+ PNGs mit --shots)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "vite";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const prefix = `--${name}=`;
  const inline = argv.find((a) => a.startsWith(prefix));
  if (inline !== undefined) return inline.slice(prefix.length);
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};

const TAG = String(argOf("tag", "vorher"));
const OUT = resolve(argOf("out", join(homedir(), "games/.evidence/m11-perf-endgame-burst-budget")));
const SECONDS = Number(argOf("seconds", "8")) || 8;
const PHASE = String(argOf("phase", "all"));
const W = Number(argOf("w", "2560")) || 2560;
const H = Number(argOf("h", "1600")) || 1600;
const DPR = Number(argOf("dpr", "1")) || 1;
const BURST_TARGET = Number(argOf("burst", "500")) || 500;
const M25_TICK = Math.round(1490 * 60);
const FAST_SCALE = Number(argOf("fastscale", "30")) || 30;
const FF_TIMEOUT = Number(argOf("fftimeout", "150000")) || 150000;
const SHOTS = argv.includes("--shots");
const OUT_JSON = join(OUT, `m11-perf-endgame-burst-${TAG}.json`);

mkdirSync(OUT, { recursive: true });

// Harness-Patch (Muster m11-v2-fullrun-guard): Kampf-Bot einschalten und die
// Sim-Zeit skalierbar machen — KEIN src-Edit, nur im Probe-Browser.
const GUARD_PATCH = `
if (typeof window !== "undefined") {
  window.__lfScale = ${FAST_SCALE};
  // Tick-Kappe wie im v2-Fullrun-Guard (sonst deckelt der Spiral-of-Death-
  // Schutz auf 5 Ticks/Frame = 5x statt 30x Sim-Speed).
  const __clockAdv = SimClock.prototype.advance;
  SimClock.prototype.advance = function (dt) {
    if (this.maxTicksPerFrame < 40) this.maxTicksPerFrame = 40;
    return __clockAdv.call(this, dt);
  };
  const __adv = SimBindSource.prototype.advance;
  SimBindSource.prototype.advance = function (dt) {
    const r = __adv.call(this, dt * (window.__lfScale ?? 1));
    // Probe-Pin (dokumentiert): Spieler-Pose festhalten, damit der VORBESTEHENDE
    // worldfield-Chunk-Crash (TypeError 'cx' beim Bot-Drift in den Feldrand)
    // die Messung nicht abbricht. Messaufbau-Isolation, KEIN Spielverhalten.
    const pin = window.__lfPinPose;
    if (pin) {
      this.px = pin.x;
      this.py = pin.y;
      this.syncPlayer(0, 0, 0, 1);
    }
    return r;
  };
  // Kampf erst NACH dem Vorspulen anschalten (sonst räumt der 30x-Bot das
  // Feld leer und Minute 25 misst 0 Gegner). buildWeapons ist der ctor-Pfad.
  // Mit ?combat=0 ist combatMode beim Load null (Bot-Basis, kein Spieler-Build);
  // dieser Hook aktiviert den Kampf danach ueber die Quelle selbst.
  window.__lfEnableCombat = () => {
    const s = window.__lf3dSimBind?.source;
    if (!s) return false;
    s.combatActive = true;
    s.buildWeapons();
    return true;
  };
}
`;

const server = await createServer({
  root: process.cwd(),
  server: { port: 0, strictPort: false, host: "127.0.0.1" },
  logLevel: "silent",
});
await server.listen();
const port = server.config.server.port ?? server.httpServer?.address()?.port;
const BASE = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({
  args: [
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--use-angle=gles-egl",
    "--disable-gpu-sandbox",
  ],
});
const result = {
  script: "scripts/m11-perf-endgame-burst-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  target: { w: W, h: H, dpr: DPR, burst: BURST_TARGET, m25Tick: M25_TICK, fastScale: FAST_SCALE },
  renderer: null,
  rendererValid: null,
  jsErrors: [],
};
try {
  const context = await browser.newContext({ viewport: { width: Math.min(W, 1280), height: Math.min(H, 720) }, deviceScaleFactor: DPR });
  const transformed = await (await fetch(`${BASE}/src/render3d/simSource.ts`)).text();
  await context.route("**/src/render3d/simSource.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: transformed + GUARD_PATCH }),
  );
  // Mess-Shim (NUR Probe-Browser, dokumentiert): heightNearest/cellAt crashen
  // bei NaN-Weltpositionen (chunkAt -> field[NaN] -> undefined 'cx'). Der
  // NaN-Ursprung liegt ausserhalb dieser Lane; der Shim zaehlt die Faelle
  // (__lfNaNHeights) statt den Frame-Loop zu killen — sonst ist keine
  // reproduzierbare Messung moeglich.
  const wf = await (await fetch(`${BASE}/src/render3d/worldfield.ts`)).text();
  // Achtung: Vite liefert hier bereits transformiertes JS — auf die
  // JS-Signaturen patchen, nicht auf TS-Text.
  let wfPatched = wf.replace(
    /(function\s+heightNearest\s*\(\s*wx\s*,\s*wz\s*\)\s*\{)/,
    "$1 if (!Number.isFinite(wx) || !Number.isFinite(wz)) { globalThis.__lfNaNHeights = (globalThis.__lfNaNHeights || 0) + 1; return WATER_PLANE_Y; }",
  );
  wfPatched = wfPatched.replace(
    /(function\s+cellAt\s*\(\s*wx\s*,\s*wz\s*\)\s*\{)/,
    "$1 if (!Number.isFinite(wx) || !Number.isFinite(wz)) { globalThis.__lfNaNCell = (globalThis.__lfNaNCell || 0) + 1; return 0; }",
  );
  if (wfPatched === wf) throw new Error(`worldfield-Shim griff nicht; Kopf: ${wf.slice(0, 200)}`);
  await context.route("**/src/render3d/worldfield.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: wfPatched }),
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.stack ?? e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });

  const measure = (seconds) =>
    page.evaluate(async (s) => {
      const deltas = [];
      const buckets = [];
      const info = window.__lf3d.info;
      const calls = [];
      const tris = [];
      const enemies = [];
      const fxLive = [];
      const fxRendered = [];
      const heap = [];
      const longFrames = []; // {i, ms, heap} > 50 ms
      let bStart = performance.now();
      let bFrames = 0;
      let last = bStart;
      let t0 = 0;
      await new Promise((res) => {
        const tick = (now) => {
          if (t0 === 0) {
            t0 = now;
            bStart = now;
            last = now;
          } else {
            const dt = now - last;
            deltas.push(dt);
            last = now;
            if (dt > 50) longFrames.push({ i: deltas.length, ms: Math.round(dt), heap: (performance.memory?.usedJSHeapSize ?? 0) });
          }
          heap.push(performance.memory?.usedJSHeapSize ?? 0);
          bFrames++;
          if (now - bStart >= 1000) {
            buckets.push(bFrames / ((now - bStart) / 1000));
            bStart = now;
            bFrames = 0;
          }
          calls.push(info.render.calls);
          tris.push(info.render.triangles);
          // Panel-Freiheit im Messfenster: ein im Spiel offenes Level-up-Panel
          // verdeckt die Szene (HUD-Last / Sichtbeleg). Muster perf.mjs.
          if ((now - (globalThis.__lfLvT || 0)) > 500) {
            globalThis.__lfLvT = now;
            if (window.__lf3d.levelup.open()) window.__lf3d.levelup.pick(0);
          }
          enemies.push(window.__lf3d.kamera.sim().aliveCount ?? 0);
          fxLive.push(window.__lf3d.fx.metrics.liveQuads ?? 0);
          fxRendered.push(window.__lf3d.fx.metrics.renderedQuads ?? 0);
          if (now - t0 >= s * 1000) res();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      const elapsed = performance.now() - t0;
      if (bFrames > 0 && elapsed > 1000) buckets.push(bFrames / ((performance.now() - bStart) / 1000));
      const sorted = [...deltas].sort((a, b) => a - b);
      const q = (p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.round(p * (sorted.length - 1)))] : 0);
      const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
      const r1 = (v) => Math.round(v * 10) / 10;
      return {
        seconds: Math.round(elapsed) / 1000,
        frames: deltas.length,
        fpsAvg: r1(deltas.length / (elapsed / 1000)),
        fpsMin1s: buckets.length ? r1(Math.min(...buckets)) : null,
        frameMs: { p50: r1(q(0.5)), p95: r1(q(0.95)), p99: r1(q(0.99)), max: r1(sorted.length ? sorted[sorted.length - 1] : 0) },
        calls: { avg: r1(avg(calls)), max: Math.max(...calls) },
        triangles: { avg: Math.round(avg(tris)), max: Math.max(...tris) },
        enemies: { min: Math.min(...enemies), avg: Math.round(avg(enemies)), max: Math.max(...enemies) },
        fxQuads: { liveAvg: r1(avg(fxLive)), renderedAvg: r1(avg(fxRendered)) },
        longFrames: longFrames.slice(0, 12),
        longFrameCount: longFrames.length,
        heapMB: heap.length ? { min: r1(Math.min(...heap) / 1048576), max: r1(Math.max(...heap) / 1048576) } : null,
      };
    }, seconds);

  const snapshot = () =>
    page.evaluate(() => {
      const f = window.__lf3d.fx.metrics;
      const sim = window.__lf3d.kamera.sim();
      const src = window.__lf3dSimBind?.source;
      let eliteAlive = 0;
      if (src?.simView?.enemies) {
        const e = src.simView.enemies;
        for (let i = 0; i < e.count; i++) {
          const fl = e.flags[i];
          if ((fl & 1) !== 0 && (fl & 2) !== 0) eliteAlive++;
        }
      }
      const canvas = document.querySelector("canvas");
      return {
        tick: sim.tick,
        aliveCount: sim.aliveCount,
        eliteAlive,
        nanHeights: globalThis.__lfNaNHeights ?? 0,
        fx: {
          liveQuads: f.liveQuads, liveRings: f.liveRings,
          renderedQuads: f.renderedQuads, renderedRings: f.renderedRings,
          lodSkippedQuads: f.lodSkippedQuads, capSkippedQuads: f.capSkippedQuads,
          capSkippedRings: f.capSkippedRings, consumed: f.consumed,
        },
        lowRes: window.__lf3d.lowRes,
        canvasCss: canvas ? [Math.round(canvas.getBoundingClientRect().width), Math.round(canvas.getBoundingClientRect().height)] : null,
        canvasBuffer: canvas ? [canvas.width, canvas.height] : null,
        dpr: window.devicePixelRatio,
        ms: {
          js: window.__lf3d.jsMs(),
          fx: window.__lf3d.fx.jsMs(),
          billboards: window.__lf3d.ms.billboards(),
          details: window.__lf3d.ms.details(),
          world: window.__lf3d.ms.world(),
          hud: window.__lf3d.ms.hud(),
          post: window.__lf3d.post.renderMs(),
        },
        post: { tSec: window.__lf3d.post.tSec() },
      };
    });

  const clearLevelUps = () =>
    page.evaluate(() => {
      let cleared = 0;
      for (let i = 0; i < 40; i++) {
        if (!window.__lf3d.levelup.open()) break;
        window.__lf3d.levelup.pick(0);
        cleared++;
      }
      return cleared;
    });

  await page.goto(`${BASE}/src/render3d/index.html?sim=bind&combat=0&res=host${argv.includes("--probe") ? "&probe=1" : ""}`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 30000 },
  );
  // Vertrag (Test tests/m11-perf-probe-combat-flag.test.ts): die Probe misst die
  // Bot-/Combat-off-Basis. Seit dem Entry-Default (?sim=bind = Spieler-Build,
  // Commit 29295821) waere combatMode "player" ein stiller Fehlmess-Aufbau —
  // dann sofort abbrechen statt eine falsche Zahl als Endgame-Kosten zu liefern.
  const combatModeAtLoad = await page.evaluate(() => {
    const s = window.__lf3dSimBind?.source;
    return s ? (s.combatMode ?? null) : "missing";
  });
  result.combatModeAtLoad = combatModeAtLoad;
  if (combatModeAtLoad !== null) {
    throw new Error(
      `Probe-Abbruch: combatMode=${JSON.stringify(combatModeAtLoad)} beim Start — erwartet null (URL ?combat=0); ` +
        "sonst wird der Spieler-Build statt der Bot-Basis gemessen.",
    );
  }
  await page.evaluate(() => { window.__lfScale = 0; }); // Sim sofort einfrieren (Idle-Basis)
  result.renderer = await page.evaluate(() => window.__lf3d?.rendererString ?? "unknown");
  result.rendererValid = !/SwiftShader/i.test(result.renderer);
  // Spieler-Pose pinnen (s. GUARD_PATCH) — Startpose der Sim-Bindung.
  result.pinPose = await page.evaluate(() => {
    const src = window.__lf3dSimBind.source;
    window.__lfPinPose = { x: src.px, y: src.py };
    return { px: src.px, py: src.py, playerM: window.__lf3d.sight.player() };
  });
  await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), { w: W, h: H });
  await page.waitForTimeout(800);

  if (PHASE === "all" || PHASE === "quiet") {
    await page.evaluate(() => { window.__lfScale = 0; }); // Sim einfrieren (Idle-Basis)
    await page.waitForTimeout(300);
    result.quiet = { measure: await measure(Math.min(3, SECONDS)), state: await snapshot() };
    if (SHOTS) await page.screenshot({ path: join(OUT, `m11-perf-burst-${TAG}-ruhig.png`) });
  }

  if (PHASE === "all" || PHASE === "m25") {
    await page.evaluate((s) => { window.__lfScale = s; }, FAST_SCALE);
    // Sim bei timeScale 30 bis Minute 25 vorspulen (Frame-Pfad bleibt aktiv);
    // danach Scale 1 für die Messung. Timeout ehrlich im JSON.
    const ffT0 = Date.now();
    let reached = false;
    while (Date.now() - ffT0 < FF_TIMEOUT) {
      const tick = await page.evaluate(() => window.__lf3dSimBind.source.tickNow());
      if (tick >= M25_TICK) { reached = true; break; }
      await page.waitForTimeout(1000);
    }
    result.fastForward = { reached, ms: Date.now() - ffT0, tick: await page.evaluate(() => window.__lf3dSimBind.source.tickNow()) };
    await page.evaluate(() => { window.__lfScale = 1; });
    result.combatEnabled = await page.evaluate(() => window.__lfEnableCombat());
    result.combatAfterEnable = await page.evaluate(() => {
      const s = window.__lf3dSimBind?.source;
      return s ? { combatMode: s.combatMode ?? null, combatActive: s.combatActive === true } : "missing";
    });
    result.levelUpsCleared = await clearLevelUps();
    if (argv.includes("--nofx")) {
      result.fxDisabled = await page.evaluate(() => { window.__lf3d.fx.dispose(); return true; });
    }
    await page.waitForTimeout(2500); // Kampf anlaufen lassen (Projektile/Treffer)
    result.levelUpsCleared += await clearLevelUps();
    if (SHOTS) await page.screenshot({ path: join(OUT, `m11-perf-burst-${TAG}-m25-vorlast.png`) });
    result.m25 = { measure: await measure(SECONDS), state: await snapshot() };
    if (SHOTS) await page.screenshot({ path: join(OUT, `m11-perf-burst-${TAG}-m25.png`) });
  }

  if (PHASE === "all" || PHASE === "burst") {
    const inject = await page.evaluate((target) => {
      const src = window.__lf3dSimBind.source;
      try {
        const spawn = (n) => {
          for (let i = 0; i < n; i++) {
            const a = (i / Math.max(1, n)) * Math.PI * 2;
            const r = 420 + ((i * 37) % 160);
            src.spawnAt("bog_rat", src.px + Math.cos(a) * r, src.py + Math.sin(a) * r);
          }
        };
        const need = Math.max(0, target - src.aliveCount);
        if (need > 0) spawn(need);
        return { need, alive: src.aliveCount };
      } catch (e) {
        return { error: String(e) };
      }
    }, BURST_TARGET);
    result.burstInject = inject;
    await page.waitForTimeout(800);
    result.levelUpsCleared += await clearLevelUps();
    await page.evaluate((target) => {
      let last = performance.now();
      globalThis.__lfBurstTopup = requestAnimationFrame(function loop(now) {
        if (now - last > 100) {
          last = now;
          try {
            // Level-up-Panel waehrend der Last offen halten? Nein: das Panel
            // verdeckt die Szene und ist im echten Spiel ein Pausen-Moment.
            if (window.__lf3d.levelup.open()) window.__lf3d.levelup.pick(0);
            const src = window.__lf3dSimBind.source;
            const need = target - src.aliveCount;
            if (need > 0) {
              for (let i = 0; i < need; i++) {
                const a = (i / Math.max(1, need)) * Math.PI * 2;
                const r = 420 + ((i * 37) % 160);
                src.spawnAt("bog_rat", src.px + Math.cos(a) * r, src.py + Math.sin(a) * r);
              }
            }
          } catch { /* Top-up darf die Messung nicht stoppen */ }
        }
        globalThis.__lfBurstTopup = requestAnimationFrame(loop);
      });
    }, BURST_TARGET);
    result.burst = { measure: await measure(SECONDS), state: await snapshot() };
    await page.evaluate(() => cancelAnimationFrame(globalThis.__lfBurstTopup));
    result.levelUpsClearedBurst = await clearLevelUps();
    if (SHOTS) await page.screenshot({ path: join(OUT, `m11-perf-burst-${TAG}-burst.png`) });
  }
  result.jsErrors = errors;
} catch (e) {
  result.probeError = String(e);
} finally {
  writeFileSync(OUT_JSON, `${JSON.stringify(result, null, 2)}\n`);
  await browser.close().catch(() => {});
  await server.close().catch(() => {});
}

console.log(JSON.stringify({
  out: OUT_JSON,
  renderer: result.renderer,
  rendererValid: result.rendererValid,
  jsErrors: result.jsErrors?.length,
  probeError: result.probeError,
  fastForward: result.fastForward,
  quiet: result.quiet?.measure,
  m25: result.m25?.measure,
  m25state: result.m25?.state ? { fx: result.m25.state.fx, ms: result.m25.state.ms } : null,
  burst: result.burst?.measure,
  burststate: result.burst?.state ? { alive: result.burst.state.aliveCount, fx: result.burst.state.fx, calls: result.burst.measure.calls } : null,
}, null, 2));
if (!result.rendererValid || (result.jsErrors?.length ?? 0) > 0 || result.probeError) process.exitCode = 1;
