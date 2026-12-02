#!/usr/bin/env node
/**
 * m11-hitstop-probe.mjs — Lane m11-render3d-hitstop-lokal (K0/K4).
 *
 * EIN Messwerkzeug am ECHTEN Entry (`dist/render3d/index.html?sim=bind`).
 * Modi:
 *   --mode baseline  3 Sim-Minuten Default-Pfad, je Frame simTicks/wallMs/
 *                    Waffentreffer (Hit-Sink), fpsMin/Draw-Calls → before.json
 *   --mode freeze    10-s-Fenster mit Evolutionswaffe + Elite-Gegnern; misst
 *                    Freeze-Segmente (Dauer, Renderframes je Segment) ueber
 *                    __lf3d.hitStop; optional Screenshots (A/B am selben Tick)
 *   --mode parity    ZWEI Seiten parallel (Default vs. ?hitstop=0) bis je
 *                    36 000 Ticks (10 Sim-Minuten Autoplay, Auto-Pick 0);
 *                    JSON-Diff der Endzustaende (nur wallMs darf abweichen)
 *
 * Aufruf (baseline/parity sind Echtzeit → unter der Mess-Sperre):
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-hitstop-probe.mjs \
 *     --mode baseline --tag before --seconds 180
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-hitstop-probe.mjs \
 *     --mode freeze --tag nachher --seconds 10 --shots 1
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-hitstop-probe.mjs \
 *     --mode parity --tag nachher
 *
 * Grenzen VOR der Messung (Karte #35260/#35264):
 *   Freeze je Segment 50–70 ms, 3–5 Renderframes, Cooldown >= 250 ms,
 *   Freeze-Anteil <= 2 % der Laufzeit; fpsMin-Delta >= -1, Draw-Calls ±0,
 *   0 JS-Fehler, Renderer nicht SwiftShader/llvmpipe.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const TAG = String(arg("tag", "before"));
const MODE = String(arg("mode", "baseline"));
const SECONDS = Number(arg("seconds", MODE === "baseline" ? "180" : "10"));
const SHOTS = arg("shots", null) === "1";
const HITSTOP_ARG = String(arg("hitstop", "auto"));
const DIST = resolve(arg("dist", "dist"));
const EVIDENCE = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-hitstop-lokal")));
const SHOT_DIR = resolve(arg("shotdir", "shots/abnahme"));
const TICKS_TARGET = Number(arg("ticks", "36000"));

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build ausfuehren.`);
  process.exit(1);
}
mkdirSync(EVIDENCE, { recursive: true });
mkdirSync(SHOT_DIR, { recursive: true });

const port = 6600 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-hitstop-probe.mjs",
  mode: MODE,
  tag: TAG,
  at: new Date().toISOString(),
  entry: "dist/render3d/index.html?sim=bind",
  seconds: SECONDS,
  limits: {
    freezeMsMin: 50,
    freezeMsMax: 70,
    freezeFramesMin: 3,
    freezeFramesMax: 5,
    cooldownMsMin: 250,
    freezeShareMaxPct: 2,
    fpsMinDeltaMin: -1,
    drawCallsDelta: 0,
  },
  rendererString: null,
  rendererValid: false,
  errors: [],
  pass: false,
};

async function openPage(browser, query, viewport = { width: 640, height: 360 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });
  await page.goto(`${base}/render3d/index.html?sim=bind&probe=1&res=host&combat=player${query}`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__lf3d && !!window.__lf3dSimBind, { timeout: 30000 });
  if (!result.rendererString) {
    result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
    result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  }
  await page.evaluate(() => window.__lf3d.setResolution(640, 360));
  await page.waitForTimeout(300);
  // Treffer-Beleg: echte Hit-Sink-Anmeldung der Bind-Quelle (kein Render-Proxy).
  await page.evaluate(() => {
    window.__hitProbe = { hits: 0, picks: 0 };
    window.__lf3dSimBind.source.addHitSink({ onSimHit: () => { window.__hitProbe.hits++; } });
  });
  return { context, page };
}

/** Auto-Pick + Zustand (Autoplay ohne Tastatur; deterministisch Index 0). */
async function tickState(page) {
  return page.evaluate(() => {
    const s = window.__lf3d;
    const src = window.__lf3dSimBind.source;
    if (s.levelup.open()) {
      s.levelup.pick(0);
      window.__hitProbe.picks++;
    }
    let sumHp = 0, sumUid = 0, sumX = 0, sumZ = 0;
    const ents = src.entities ?? [];
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      if (!e || e.alive === false) continue;
      sumHp += e.hp; sumUid += e.uid; sumX += e.x; sumZ += e.y;
    }
    return {
      wallMs: +performance.now().toFixed(1),
      tick: src.tickNow(),
      level: src.level,
      xp: src.xp,
      kills: src.kills ?? null,
      bossesDefeated: src.bossesDefeatedCount ?? null,
      chestsDropped: src.chestsDroppedCount ?? null,
      alive: src.enemyCount?.() ?? -1,
      hits: window.__hitProbe.hits,
      picks: window.__hitProbe.picks,
      enemySum: {
        hp: +sumHp.toFixed(4),
        uid: sumUid,
        x: +sumX.toFixed(4),
        z: +sumZ.toFixed(4),
      },
      hitStop: window.__lf3d.hitStop
        ? {
            enabled: s.hitStop.enabled(),
            stats: s.hitStop.stats(),
            activeMs: +s.hitStop.activeMs(performance.now()).toFixed(2),
          }
        : null,
    };
  });
}

function summarizeFrames(frames) {
  const n = frames.length;
  let ticks = 0, hits = 0, zeroTicks = 0;
  let callsSum = 0, callsMax = 0;
  const buckets = [];
  const t0 = frames.length ? frames[0].t : 0;
  let prevTick = null;
  for (const f of frames) {
    ticks += f.ticks;
    hits += f.hits;
    if (prevTick !== null && f.ticks === 0) zeroTicks++;
    prevTick = f.ticks;
    callsSum += f.calls;
    if (f.calls > callsMax) callsMax = f.calls;
    const b = Math.max(0, Math.floor((f.t - t0) / 1000));
    buckets[b] = (buckets[b] ?? 0) + 1;
  }
  const secCount = Math.max(1, Math.ceil((frames.length ? frames[frames.length - 1].t - t0 : 0) / 1000));
  for (let i = 0; i < secCount; i++) if (buckets[i] === undefined) buckets[i] = 0;
  const tickHist = {};
  for (const f of frames) tickHist[f.ticks] = (tickHist[f.ticks] ?? 0) + 1;
  const wallMs = frames.length ? frames[frames.length - 1].t - t0 : 0;
  return {
    frames: n,
    wallMs: +wallMs.toFixed(1),
    simTicks: ticks,
    ticksPerFrame: n ? +(ticks / n).toFixed(3) : 0,
    ticksPerSecond: wallMs > 0 ? +(ticks / (wallMs / 1000)).toFixed(2) : 0,
    hits,
    framesPerHit: hits > 0 ? +(n / hits).toFixed(2) : null,
    ticksPerHit: hits > 0 ? +(ticks / hits).toFixed(2) : null,
    zeroTickFrames: zeroTicks,
    tickHistogram: tickHist,
    drawCallsAvg: n ? +(callsSum / n).toFixed(2) : 0,
    drawCallsMax: callsMax,
    fpsBuckets: buckets,
    fpsMin: buckets.length ? Math.min(...buckets) : 0,
  };
}

/** In-Page-Sampler: je rAF ein Datensatz, Auto-Pick 0 gegen Panel-Pausen. */
async function sampleWindow(page, seconds) {
  return page.evaluate(async (sec) => {
    const s = window.__lf3d;
    const src = window.__lf3dSimBind.source;
    const frames = [];
    let lastTick = src.tickNow();
    let lastHits = window.__hitProbe.hits;
    let last = performance.now();
    const t0 = last;
    await new Promise((done) => {
      const tick = (now) => {
        if (s.levelup.open()) { s.levelup.pick(0); window.__hitProbe.picks++; }
        const tickNow = src.tickNow();
        const hits = window.__hitProbe.hits;
        const active = window.__lf3d.hitStop ? window.__lf3d.hitStop.activeMs(now) : 0;
        frames.push({
          t: +(now - t0).toFixed(2),
          dt: +(now - last).toFixed(2),
          ticks: tickNow - lastTick,
          hits: hits - lastHits,
          calls: s.info.render.calls,
          stopMs: active,
          tick: tickNow,
        });
        lastTick = tickNow; lastHits = hits; last = now;
        if (now - t0 >= sec * 1000) done();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    return frames;
  }, seconds);
}

/** Freeze-Segmente: aufeinanderfolgende Frames mit aktivem Stop. */
function freezeSegments(frames) {
  const segs = [];
  let cur = null;
  for (const f of frames) {
    if (f.stopMs > 0) {
      if (!cur) cur = { startT: f.t, frames: 0, durationMs: 0, tick: f.tick };
      cur.frames++;
      cur.durationMs += f.dt;
    } else if (cur) {
      cur.durationMs = +cur.durationMs.toFixed(2);
      segs.push(cur);
      cur = null;
    }
  }
  if (cur) { cur.durationMs = +cur.durationMs.toFixed(2); segs.push(cur); }
  return segs;
}

let browser = null;
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });

  if (MODE === "baseline" || MODE === "freeze") {
    // baseline: Vorher-Referenz ausdruecklich ?hitstop=0; freeze: Default AN.
    // --hitstop 0|1 uebersteuert (Nachher-Baseline mit Hook AN).
    const useOff = HITSTOP_ARG === "auto" ? MODE === "baseline" : HITSTOP_ARG === "0";
    const { context, page } = await openPage(browser, useOff ? "&hitstop=0" : "");
    result.hitstopParam = useOff ? "0" : "default";

    if (MODE === "freeze") {
      // Boss-Treffer (flail L8, Basiswaffe: nur Boss/Elite/Evo triggern —
      // Kleintreffer nicht) + normale Gegner als Szene-Kontext.
      result.setup = await page.evaluate(() => {
        const src = window.__lf3dSimBind.source;
        const build = { weapons: [{ id: "flail", level: 8 }], passives: [] };
        src.playerBuild = build;
        src.rebuildPlayerWeapons(build);
        window.__lf3d.bosses.spawn(0);
        let bossNear = false;
        const b = src.bossState?.[0];
        if (b && b.alive) {
          b.x = src.px + 70; b.y = src.py; b.hp = 1e9;
          src.mirrorBosses();
          bossNear = true;
        }
        const spawned = src.debugSpawnEnemyNearPlayer("skeleton", 6, 4242);
        for (let i = 0; i < src.entities.length; i++) {
          const e = src.entities[i];
          if (!e || e.alive === false) continue;
          e.elite = false;
          e.hp = 1e9;
          const a = (i / Math.max(1, src.entities.length)) * Math.PI * 2;
          e.x = src.px + Math.cos(a) * 85;
          e.y = src.py + Math.sin(a) * 85;
        }
        return { build, spawned, bossNear, hitStop: window.__lf3d.hitStop?.stats() ?? null };
      });
    }

    const frames = await sampleWindow(page, SECONDS);
    result.summary = summarizeFrames(frames);
    const segs = freezeSegments(frames);
    const activeMs = segs.reduce((a, s) => a + s.durationMs, 0);
    result.frames = frames;
    result.freeze = {
      segments: segs.length,
      durationsMs: segs.map((s) => s.durationMs),
      framesPerSegment: segs.map((s) => s.frames),
      medianMs: segs.length ? segs.map((s) => s.durationMs).sort((a, b) => a - b)[Math.floor(segs.length / 2)] : 0,
      framesMin: segs.length ? Math.min(...segs.map((s) => s.frames)) : 0,
      framesMax: segs.length ? Math.max(...segs.map((s) => s.frames)) : 0,
      freezeMsTotal: +activeMs.toFixed(2),
      freezeSharePct: +(100 * activeMs / Math.max(1, result.summary.wallMs)).toFixed(3),
    };
    const end = await tickState(page);
    result.endState = { ...end, hitStop: end.hitStop };

    if (SHOTS && MODE === "freeze") {
      // Zwei Renderframes am GLEICHEN Sim-Tick (Freeze) + 3 Frames danach.
      const shots = [];
      let frozen = null;
      for (let i = 0; i < 600 && !frozen; i++) {
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
        const st = await page.evaluate(() => {
          const now = performance.now();
          return {
            active: window.__lf3d.hitStop ? window.__lf3d.hitStop.activeMs(now) : 0,
            tick: window.__lf3dSimBind.source.tickNow(),
            anim: window.__lf3d.simSource.animTime(),
          };
        });
        if (st.active > 0) frozen = st;
      }
      if (frozen) {
        for (let k = 0; k < 2; k++) {
          const f = resolve(SHOT_DIR, `m11-hitstop-freeze-${TAG}-frame${k + 1}.png`);
          await page.screenshot({ path: f });
          const st = await page.evaluate(() => ({ tick: window.__lf3dSimBind.source.tickNow() }));
          shots.push({ phase: "freeze", file: f, exists: existsSync(f), tick: st.tick });
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
        }
        await page.evaluate(() => new Promise((r) => setTimeout(r, 120)));
        for (let k = 0; k < 2; k++) {
          const f = resolve(SHOT_DIR, `m11-hitstop-freeze-${TAG}-after${k + 1}.png`);
          await page.screenshot({ path: f });
          const st = await page.evaluate(() => ({ tick: window.__lf3dSimBind.source.tickNow() }));
          shots.push({ phase: "after", file: f, exists: existsSync(f), tick: st.tick });
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
        }
      }
      result.shots = shots;
    }
    await context.close();
  } else if (MODE === "parity") {
    const off = await openPage(browser, "&hitstop=0");
    const on = await openPage(browser, "");
    const states = { off: [], on: [] };
    let lastLog = Date.now();
    while (true) {
      const a = await tickState(off.page);
      const b = await tickState(on.page);
      states.off = a;
      states.on = b;
      if (a.tick >= TICKS_TARGET && b.tick >= TICKS_TARGET) break;
      if (Date.now() - lastLog > 60000) {
        lastLog = Date.now();
        console.log(`# parity ... off ${a.tick} / on ${b.tick} ticks, hits ${a.hits}/${b.hits}`);
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    await new Promise((r) => setTimeout(r, 500));
    states.off = await tickState(off.page);
    states.on = await tickState(on.page);
    const comparable = (s) => ({
      tick: s.tick, level: s.level, xp: s.xp, kills: s.kills,
      bossesDefeated: s.bossesDefeated, chestsDropped: s.chestsDropped,
      alive: s.alive, hits: s.hits, picks: s.picks, enemySum: s.enemySum,
    });
    const a = comparable(states.off);
    const b = comparable(states.on);
    const diff = [];
    for (const k of Object.keys(a)) {
      if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) diff.push({ field: k, off: a[k], on: b[k] });
    }
    result.parity = {
      targetTicks: TICKS_TARGET,
      off: states.off,
      on: states.on,
      comparableOff: a,
      comparableOn: b,
      diff,
      identical: diff.length === 0,
      wallMsDelta: +(states.on.wallMs - states.off.wallMs).toFixed(1),
    };
    await off.context.close();
    await on.context.close();
  } else {
    throw new Error(`unbekannter Modus: ${MODE}`);
  }
} catch (e) {
  result.errors.push(`probe: ${e?.stack ?? e}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill("SIGTERM");
}

// Gates (nur fuer Modi, die sie belegen koennen; K0 dokumentiert Ist-Werte).
if (MODE === "baseline") {
  result.pass = result.errors.length === 0 && result.rendererValid;
} else if (MODE === "freeze") {
  const f = result.freeze;
  result.pass = result.errors.length === 0 && result.rendererValid
    && f.segments > 0
    && f.durationsMs.every((d) => d >= 50 && d <= 70)
    && f.framesPerSegment.every((n) => n >= 3 && n <= 5)
    && f.freezeSharePct <= 2;
} else if (MODE === "parity") {
  result.pass = result.errors.length === 0 && result.rendererValid
    && !!result.parity?.identical;
}

const outFile = resolve(EVIDENCE, `${TAG}.json`);
writeFileSync(outFile, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  mode: MODE,
  tag: TAG,
  pass: result.pass,
  out: outFile,
  renderer: result.rendererString,
  summary: result.summary ?? null,
  freeze: result.freeze ?? null,
  parity: result.parity
    ? {
        identical: result.parity.identical,
        diff: result.parity.diff,
        targetTicks: result.parity.targetTicks,
        tickOff: result.parity.comparableOff.tick,
        tickOn: result.parity.comparableOn.tick,
        wallMsDelta: result.parity.wallMsDelta,
      }
    : null,
  shots: result.shots ?? null,
  errors: result.errors.slice(0, 5),
}, null, 2));
process.exit(result.pass ? 0 : 1);
