#!/usr/bin/env node
// M11-v2-Endurance-Guard (Lane m11-v2-endurance-guard, K1/K2): beschleunigter
// 30-min-Sim-Lauf (timeScale 30) auf dem RENDER3D-Entry
// (/src/render3d/index.html?sim=bind&res=host&combat=bot) — das erste v2-Gate-Äquivalent
// zu scripts/m10-fullrun-guard.mjs, das auf dem 2D-Entry läuft.
//
// Technik (Muster scripts/m11-zielszene-m25-probe.mjs): Route-Interception von
// src/render3d/simSource.ts — KEIN Edit am fremden Claim. Der angehängte
// Harness-Patch hebt die SimClock-Tick-Kappe (Spiral-of-death-Schutz 5 → 40),
// skaliert advance(dt) um TIME_SCALE und protokolliert Boss-Spawns/Sim-MS.
//
// Tore (wiederverwendet aus scripts/m10-fullrun-guard.mjs: BOSS_SECONDS,
// evaluateGuardGates; ergänzt um den Renderer-Pflicht-Gate vgl. lf-renderer.mjs):
//   - 6/6 Bosse bei 300/600/900/1200/1500/1800 s (±2 s)
//   - 0 JS-Fehler (pageerror + console.error)
//   - Heap Minute 1 -> Ende <= +15 % (JS-Heap nach erzwungenem GC)
//   - Renderer-Pflicht: echte iGPU, kein SwiftShader/llvmpipe/software
//   - Strukturell (noch) NICHT erfüllbar auf dem v2-Sim-Bind-Pfad, ehrlich als
//     nicht-anwendbar markiert statt gefälscht: bosses-defeated, chests-6,
//     victory-dawn — die Bind-Quelle führt keinen Kampf (systems-combat wird
//     nicht importiert), kein ChestSystem, dawn=false (simSource.ts).
//
// Attributions-Belege (K2): Frame-Deltas je Poll-Fenster (p50/p95/max),
// JS-CPU (total / fx / post.renderMs / sim-advance), draws/textures aus
// renderer.info, Layer-A/B-Attribution (Szenen-Kinder einzeln ausblenden) im
// Minute-25-Fenster, Heap retained (Minute 1 / 29 / Ende).
//
// REALTIME-Messlauf → mit flock starten:
//   flock /home/ai/games/.lf-perf.lock node scripts/m11-v2-fullrun-guard.mjs \
//     --out ~/games/.evidence/m11-v2-endurance-guard/v2-fullrun-guard-run1.json
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { homedir } from "node:os";
import { resolve as resolvePath } from "node:path";

import { BOSS_SECONDS, evaluateGuardGates } from "./m10-fullrun-guard.mjs";
import { rendererValid } from "./lf-renderer.mjs";

/**
 * V2-Renderer-Pflicht (schärfer als lf-renderer.rendererValid, das nur
 * SwiftShader kennt): zusätzlich llvmpipe/software verboten. lf-renderer.mjs
 * bleibt unangetastet (fremder Claim) — hier nur die engere Wrapping-Regel.
 */
const V2_SOFTWARE_RE = /llvmpipe|software/i;
export function v2RendererValid(s) {
  return rendererValid(s) && !V2_SOFTWARE_RE.test(String(s));
}

// ---------- Tore (rein, kein Node-/Browser-I/O) ----------

/** Zeitskalierung des Guard-Laufs (30-min-Sim in ~1-4 min Echtzeit). */
export const V2_TIME_SCALE = 30;

/** Sim-Ziel: 30 Minuten (= v1-Sieg-Endpunkt, Boss 6 bei 1800 s). */
export const V2_SIM_TARGET_S = 1800;

/** Framebudget bei 60 Hz (ms) — Bezugsgröße der ms/Frame-Anteile (K4). */
export const FRAME_BUDGET_MS = 1000 / 60;

/**
 * Strukturelle Gates des v2-Sim-Bind-Pfads — seit Lane
 * m11-render3d-simsource-runsource (K2/K3, Commits b18ccddc/5a1a6c63) GELÖST:
 * die Bind-Quelle importiert systems-combat + systems-chest (opt-in
 * Waffen-Auto-Bot via enableBindCombat(), Boss-Tode → spawnBossChest) und
 * spiegelt den Sieg (`result()` → resultReason "dawn"). Die Liste ist leer —
 * die drei Gates werden jetzt als echte Tore gewertet (Messlogik unverändert,
 * consume via Instanz-Capture `window.__lfSimSource` im GUARD_PATCH).
 */
export const V2_STRUCTURAL_GATES = [];

/** Historische Begründung je Gate (Vorher-Stand, Lane-Doku K1). */
export const V2_STRUCTURAL_NOTES = {};

/**
 * Vollständiges Gate-Urteil für den v2-Lauf: wiederverwendet
 * evaluateGuardGates (m10) unverändert, ergänzt um den Renderer-Gate und die
 * Anwendbarkeits-Markierung der strukturellen Gates.
 * Liefert { passed, passedApplicable, gates, failuresApplicable,
 * structuralGaps, bossReport, heapDeltaPct }.
 */
export function evaluateV2GuardGates(data = {}) {
  const base = evaluateGuardGates(data);
  const rendererGate = {
    gate: "renderer-igpu",
    ok: v2RendererValid(data.rendererString),
    actual: data.rendererString ?? "",
    target: "nicht-leerer WebGL-Renderer, kein SwiftShader/llvmpipe/software (Ziel: Mesa Intel RPL-S iGPU)",
  };
  const gates = [...base.gates, rendererGate].map((g) => ({
    ...g,
    applicable: !V2_STRUCTURAL_GATES.includes(g.gate),
    structuralNote: V2_STRUCTURAL_NOTES[g.gate] ?? null,
  }));
  const applicable = gates.filter((g) => g.applicable);
  return {
    passed: base.passed && rendererGate.ok,
    passedApplicable: applicable.every((g) => g.ok),
    failuresApplicable: applicable.filter((g) => !g.ok).map((g) => g.gate),
    structuralGaps: [...V2_STRUCTURAL_GATES],
    gates,
    bossReport: base.bossReport,
    heapDeltaPct: base.heapDeltaPct,
  };
}

/** Frame-Fenster-Statistik (rein): n, avg, p50, p95, max in ms. */
export function frameWindowStats(deltas) {
  const list = (Array.isArray(deltas) ? deltas : [])
    .filter((d) => Number.isFinite(d) && d >= 0)
    .sort((a, b) => a - b);
  const n = list.length;
  if (n === 0) return { n: 0, avg: null, p50: null, p95: null, max: null };
  const at = (q) => list[Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1))];
  const round = (v) => Math.round(v * 100) / 100;
  const avg = list.reduce((s, v) => s + v, 0) / n;
  return { n, avg: round(avg), p50: round(at(0.5)), p95: round(at(0.95)), max: round(list[n - 1]) };
}

/** Anteil eines ms-Werts am 60-Hz-Framebudget in Prozent (rein). */
export function frameBudgetSharePct(ms, budgetMs = FRAME_BUDGET_MS) {
  if (!(typeof ms === "number") || !Number.isFinite(ms) || ms < 0) return null;
  return Math.round((ms / budgetMs) * 1000) / 10;
}

// ---------- Messlauf (nur bei direktem Start) ----------
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { chromium } = await import("/usr/lib/node_modules/playwright/index.mjs");

  const argv = process.argv.slice(2);
  const argOf = (name, fallback) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
  };
  const OUT = resolvePath(
    argOf("out", `${homedir()}/games/.evidence/m11-v2-endurance-guard/v2-fullrun-guard-run1.json`),
  );
  const SHOT_DIR = resolvePath(argOf("shots", `${homedir()}/games/.evidence/m11-v2-endurance-guard`));
  const TIME_SCALE = Number(argOf("time-scale", String(V2_TIME_SCALE)));
  const POLL_MS = 250;
  const WALL_BUDGET_MS = Number(argOf("wall-budget-s", "900")) * 1000;

  // Harness-Patch für src/render3d/simSource.ts (nur im Guard-Browser, kein
  // src-Edit): Tick-Kappe 40 (statt 5, sonst deckt der Spiral-of-death-Schutz
  // die 30x ab), advance(dt*30) mit Sim-MS-Messung, Boss-Spawn-Protokoll.
  // K3 m11-render3d-simsource-runsource: enableBindCombat() schaltet den
  // Waffen-Auto-Bot der Bind-Quelle frei (opt-in — Bestands-Pins bleiben
  // combat-frei bitgleich); advance-Wrap capturiert die Instanz nach
  // window.__lfSimSource, damit der Lauf bossesDefeated/chestsDropped/
  // result() OHNE main.ts-Edit lesen kann (main.ts ist fremd geclaimt).
  const GUARD_PATCH = `
if (typeof window !== "undefined") {
  enableBindCombat();
  window.__lfGuard = { bossesSpawned: [], advanceMsAvg: 0, advanceMsMax: 0, ticksLast: 0, frameDeltas: [] };
  const __clockAdv = SimClock.prototype.advance;
  SimClock.prototype.advance = function (dt) {
    if (this.maxTicksPerFrame < 40) this.maxTicksPerFrame = 40;
    return __clockAdv.call(this, dt);
  };
  const __srcAdv = SimBindSource.prototype.advance;
  SimBindSource.prototype.advance = function (dt) {
    window.__lfSimSource = this;
    const t0 = performance.now();
    const ticks = __srcAdv.call(this, dt * ${TIME_SCALE});
    const ms = performance.now() - t0;
    const g = window.__lfGuard;
    g.advanceMsAvg = g.advanceMsAvg * 0.95 + ms * 0.05;
    if (ms > g.advanceMsMax) g.advanceMsMax = ms;
    g.ticksLast = ticks;
    return ticks;
  };
  const __sba = SimBindSource.prototype.spawnBossAt;
  SimBindSource.prototype.spawnBossAt = function (index) {
    const r = __sba.call(this, index);
    window.__lfGuard.bossesSpawned.push({ index, at: this.tick.value * SIM_TICK_STEP });
    return r;
  };
}
`;

  const { createServer } = await import("vite");
  const server = await createServer({
    root: process.cwd(),
    server: { port: 0, strictPort: false, host: "127.0.0.1" },
    logLevel: "silent",
  });
  await server.listen();
  const port = server.config.server.port ?? server.httpServer?.address()?.port;
  const BASE = `http://127.0.0.1:${port}`;

  mkdirSync(SHOT_DIR, { recursive: true });
  const browser = await chromium.launch({
    args: [
      "--use-angle=gles-egl",
      "--disable-gpu-sandbox",
      "--js-flags=--expose-gc",
      "--enable-precise-memory-info",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });

  // Route-Interception: transformiertes simSource.ts holen und Patch anhängen.
  const transformed = await (await fetch(`${BASE}/src/render3d/simSource.ts`)).text();
  await context.route("**/src/render3d/simSource.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: transformed + GUARD_PATCH }),
  );

  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });

  let exitCode = 1;
  let fatal = null;
  let attribution = null;
  const pollSamples = [];
  const screenshots = {};
  try {
    await page.goto(`${BASE}/src/render3d/index.html?sim=bind&res=host&combat=bot`, { waitUntil: "load" });
    await page.waitForFunction(
      () => Boolean(window.__lf3d && window.__lfGuard),
      null,
      { timeout: 60000 },
    );
    // Frame-Delta-Sammler (guard-seitig je Poll geleert).
    await page.evaluate(() => {
      let last = performance.now();
      function tick(now) {
        window.__lfGuard.frameDeltas.push(now - last);
        last = now;
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });

    // CDP-Heap (Muster m10-fullrun-guard.mjs): dreifach nach erzwungenem GC.
    const cdp = await context.newCDPSession(page);
    await cdp.send("HeapProfiler.enable");
    const heapOnce = async () => {
      await cdp.send("HeapProfiler.collectGarbage");
      const jsUsed = await page.evaluate(() => {
        if (typeof globalThis.gc === "function") globalThis.gc();
        return Math.round(((performance.memory?.usedJSHeapSize ?? 0) / 1048576) * 10) / 10;
      });
      const usage = await cdp.send("Runtime.getHeapUsage");
      return { jsMB: jsUsed, cdpMB: Math.round((usage.usedSize / 1048576) * 10) / 10 };
    };
    const heapAt = async () => {
      let best = await heapOnce();
      for (let i = 0; i < 2; i++) {
        const s = await heapOnce();
        if (s.jsMB < best.jsMB) best = s;
      }
      return best;
    };

    const readStats = () =>
      page.evaluate(() => {
        const g = window.__lfGuard;
        const d = window.__lf3d;
        const deltas = g.frameDeltas.slice();
        g.frameDeltas.length = 0;
        return {
          tick: d.simSource.tick(),
          enemies: d.simSource.count(),
          deltas,
          jsMs: d.jsMs(),
          fxJsMs: d.fx.jsMs(),
          postMs: d.post.renderMs(),
          advanceMs: { avg: g.advanceMsAvg, max: g.advanceMsMax, ticksLast: g.ticksLast },
          info: {
            calls: d.info.render.calls,
            triangles: d.info.render.triangles,
            textures: d.info.memory.textures,
            geometries: d.info.memory.geometries,
            programs: d.info.programs ? d.info.programs.length : null,
          },
        };
      });

    const heapStart = await heapAt();
    const started = Date.now();
    let heapMinute1 = null;
    let heapMinute29 = null;
    let simS = 0;
    const shotAt = [[60, "min01"], [900, "min15"], [1740, "min29"]];

    while (simS < V2_SIM_TARGET_S + 10 && Date.now() - started < WALL_BUDGET_MS) {
      await page.waitForTimeout(POLL_MS);
      const s = await readStats();
      simS = s.tick / 60;
      pollSamples.push({
        wallS: Math.round((Date.now() - started) / 100) / 10,
        simS: Math.round(simS * 10) / 10,
        enemies: s.enemies,
        ticksLast: s.advanceMs.ticksLast,
        frame: frameWindowStats(s.deltas),
        jsMs: { avg: Math.round(s.jsMs.avg * 100) / 100, max: Math.round(s.jsMs.max * 100) / 100 },
        fxJsMs: { avg: Math.round(s.fxJsMs.avg * 100) / 100, max: Math.round(s.fxJsMs.max * 100) / 100 },
        postMs: { avg: Math.round(s.postMs.avg * 100) / 100, max: Math.round(s.postMs.max * 100) / 100 },
        simMs: {
          avg: Math.round(s.advanceMs.avg * 100) / 100,
          max: Math.round(s.advanceMs.max * 100) / 100,
        },
        rendererInfo: s.info,
      });

      for (const [threshold, name] of shotAt) {
        if (simS >= threshold && !screenshots[name]) {
          const p = resolvePath(SHOT_DIR, `m11-v2-endurance-${name}.png`);
          await page.screenshot({ path: p });
          screenshots[name] = p;
        }
      }
      if (simS >= 60 && !heapMinute1) heapMinute1 = await heapAt();
      if (simS >= 29 * 60 && !heapMinute29) heapMinute29 = await heapAt();
    }
    if (simS < V2_SIM_TARGET_S) fatal = `Sim-Ziel nicht erreicht: ${simS.toFixed(1)} s < ${V2_SIM_TARGET_S} s`;

    // K2/K4: Layer-A/B-Attribution NACH dem Sim-Ziel (EINMAL, Sim läuft
    // weiter). Das Minute-25/29-Fenster ist bei 30x für Poll-Fenster zu kurz;
    // die Gegnerdichte ist ab Minute 29 konstant (waveForMinute-Cap 29 in
    // simSource.ts) — die Messung ist also Minute-25-äquivalent. Reine
    // Messung über die Beleg-Hooks, kein src-Eingriff.
    attribution = await page.evaluate(async () => {
          const raf = () => new Promise((r) => requestAnimationFrame(r));
          const scene = window.__lf3dBillboardAtlasDebug.scene();
          const renderer = window.__lf3dBillboardAtlasDebug.renderer();
          const info = () => ({
            calls: renderer.info.render.calls,
            triangles: renderer.info.render.triangles,
          });
          const avgFrames = async (n) => {
            const out = [];
            for (let i = 0; i < n; i++) {
              const t0 = performance.now();
              await raf();
              out.push(performance.now() - t0);
            }
            const sorted = [...out].sort((a, b) => a - b);
            return {
              n,
              avg: Math.round((out.reduce((s, v) => s + v, 0) / n) * 100) / 100,
              p95: Math.round(sorted[Math.ceil(0.95 * n) - 1] * 100) / 100,
            };
          };
          for (let i = 0; i < 12; i++) await raf(); // beruhigen
          const baseline = { info: info(), frameMs: await avgFrames(16) };
          const layers = [];
          scene.children.forEach((child, index) => {
            layers.push({ index, name: child.name || child.type || child.constructor?.name, child });
          });
          const rows = [];
          for (const { index, name, child } of layers) {
            const prev = child.visible;
            child.visible = false;
            for (let i = 0; i < 4; i++) await raf();
            const without = { info: info(), frameMs: await avgFrames(16) };
            child.visible = prev;
            for (let i = 0; i < 2; i++) await raf();
            rows.push({
              index,
              name,
              callsDelta: baseline.info.calls - without.info.calls,
              trisDelta: baseline.info.triangles - without.info.triangles,
              frameMsAvgWith: baseline.frameMs.avg,
              frameMsAvgWithout: without.frameMs.avg,
              frameMsDelta: Math.round((baseline.frameMs.avg - without.frameMs.avg) * 100) / 100,
            });
          }
          return { baseline, layers: rows };
        });
    // Sim-Zeit nach der Attribution (Sim lief weiter) frisch lesen.
    const sAfterAttr = await readStats();
    simS = sAfterAttr.tick / 60;
    const heapEnd = await heapAt();
    const rendererString = await page.evaluate(() => window.__lf3d.rendererString);

    const minuteWindow = (from, to) => {
      const sel = pollSamples.filter((s) => s.simS >= from && s.simS < to && s.frame.n > 0);
      const pick = (key) => {
        const avgs = sel.map((s) => s[key].avg).filter((v) => Number.isFinite(v));
        const maxs = sel.map((s) => s[key].max).filter((v) => Number.isFinite(v));
        return {
          avg: avgs.length ? Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 100) / 100 : null,
          max: maxs.length ? Math.round(Math.max(...maxs) * 100) / 100 : null,
        };
      };
      return {
        samples: sel.length,
        frameP95Max: sel.length ? Math.max(...sel.map((s) => s.frame.p95)) : null,
        frameMax: sel.length ? Math.max(...sel.map((s) => s.frame.max)) : null,
        jsMs: pick("jsMs"),
        fxJsMs: pick("fxJsMs"),
        postMs: pick("postMs"),
        simMs: pick("simMs"),
        rendererInfo: sel.length ? sel[sel.length - 1].rendererInfo : null,
      };
    };

    const bossesSpawned = await page.evaluate(() => window.__lfGuard.bossesSpawned.slice());
    // K3 m11-render3d-simsource-runsource: Run-Sinn der Bind-Quelle lesen
    // (Instanz-Capture im GUARD_PATCH, kein main.ts-Edit).
    const bindRun = await page.evaluate(() => {
      const s = window.__lfSimSource;
      if (!s) return null;
      return {
        bossesDefeated: s.bossesDefeatedCount,
        chestsDropped: s.chestsDroppedCount,
        chestEvents: s.chestSpawnEvents.slice(),
        result: s.result(),
      };
    });
    const last = pollSamples[pollSamples.length - 1] ?? null;

    const summary = {
      lane: "m11-v2-endurance-guard",
      kind: "v2-guard-run",
      seed: 90210,
      entry: "src/render3d/index.html?sim=bind&res=host&combat=bot",
      timeScale: TIME_SCALE,
      resolution: { width: 1280, height: 720, dpr: 1, stage: "host (native Stufe 1280x720)" },
      simSeconds: Math.round(simS * 10) / 10,
      simMinutes: Math.round((simS / 60) * 10) / 10,
      elapsedRealSeconds: Math.round((Date.now() - started) / 1000),
      achievedSpeedup: Math.round((simS / ((Date.now() - started) / 1000)) * 10) / 10,
      completed: simS >= V2_SIM_TARGET_S,
      fatal,
      rendererString,
      rendererValid: v2RendererValid(rendererString),
      bossesSpawned,
      bossesDefeated: bindRun?.bossesDefeated ?? 0,
      chestsDropped: bindRun?.chestsDropped ?? 0,
      chestEvents: bindRun?.chestEvents ?? [],
      resultReason: bindRun?.result.resultReason ?? null,
      runFinished: bindRun?.result.finished ?? false,
      enemiesAtEnd: last?.enemies ?? null,
      frameOverall: last?.frame ?? null,
      windows: {
        minute1: minuteWindow(60, 120),
        minute15: minuteWindow(900, 960),
        minute25: minuteWindow(1500, 1560),
        minute29: minuteWindow(1740, 1800),
      },
      layerAttributionMinute25: attribution,
      heap: {
        startMB: heapStart.jsMB,
        minute1MB: heapMinute1?.jsMB ?? null,
        minute29MB: heapMinute29?.jsMB ?? null,
        endMB: heapEnd.jsMB,
        cdpUsedMB: {
          start: heapStart.cdpMB,
          minute1: heapMinute1?.cdpMB ?? null,
          minute29: heapMinute29?.cdpMB ?? null,
          end: heapEnd.cdpMB,
        },
      },
      jsErrors: errors,
      pollSamplesCount: pollSamples.length,
    };
    // Poll-Rohdaten nur gekürzt ins JSON (Volldaten: Poll-Aggregate genügen).
    summary.polls = pollSamples.filter((_, i) => i % 4 === 0);

    summary.gates = evaluateV2GuardGates(summary);
    // Strenges Gesamturteil UND anwendbares Urteil getrennt ausweisen —
    // Reviewer-Sollte 1: Top-Level `passed` bleibt ehrlich (3 strukturelle
    // Gates rot), `passedApplicable` ist das Lane-Urteil (Exit-Code-Basis).
    summary.passedApplicable = summary.gates.passedApplicable;
    summary.structuralGaps = summary.gates.structuralGaps;

    writeFileSync(OUT, JSON.stringify(summary, null, 2));
    console.log(
      JSON.stringify(
        {
          out: OUT,
          passedApplicable: summary.passed,
          failuresApplicable: summary.gates.failuresApplicable,
          structuralGaps: summary.structuralGaps,
          simMinutes: summary.simMinutes,
          elapsedRealSeconds: summary.elapsedRealSeconds,
          achievedSpeedup: summary.achievedSpeedup,
          bossesSpawned: bossesSpawned.map((b) => ({ index: b.index, at: Math.round(b.at * 10) / 10 })),
          rendererString,
          heapDeltaPct: summary.gates.heapDeltaPct,
          jsErrors: errors.length,
        },
        null,
        2,
      ),
    );
    exitCode = summary.passedApplicable ? 0 : 1;
  } catch (e) {
    fatal = String(e);
    console.error(fatal);
    process.exitCode = 1;
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
  }
  if (fatal === null) process.exit(exitCode);
}
