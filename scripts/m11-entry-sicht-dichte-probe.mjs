#!/usr/bin/env node
/**
 * m11-entry-sicht-dichte-probe.mjs — Lane m11-render3d-entry-sicht-dichte (K1/K4).
 *
 * EIN Messwerkzeug für Vorher/Nachher (Briefing K1/K4): 3 Seeds (101/202/404),
 * 0:00–3:00, Sichtfeld 640×360 UND 1280×720, Modi bot | off | player.
 *
 * Phase 1 (immer): headless OHNE WebGL — die echte Bind-Quelle
 * (src/render3d/simSource.ts) wird direkt importiert Tick für Tick gespielt
 * (kein Renderer, keine flock-Sperre). Kennzahlen je Lauf:
 *   Ø Gegner im Bild (1-s-Samples), Offscreen-Kill-Anteil, TTK Tier-0,
 *   Kills/min, Kills je Minute, JS-Fehler, Bot-Fingerprint (Bitgleich-Basis).
 * Depth-Bindung: `setGameView(vw, vh, 1)` VOR dem Bau der Quelle — dieselbe
 * live-Bindung, die main.ts benutzt (config.ts-Exporte sind `let`).
 *
 * Phase 2 (nur mit --shots): echter Entry aus dist/render3d (?sim=bind,
 * Spielermodus-Default), Sim per stepTick auf 1:00/3:00 vorspulen
 * (Level-up-Panel via __lf3d.levelup.pick(0) schließen), 2 Frames rendern,
 * Screenshot. Vorher-Shots nur nach ~/games/.evidence, Nachher-Shots
 * zusätzlich nach shots/abnahme (Abnahme-Bild).
 *
 * Messmethode (verbindlich, siehe Lane-Doku):
 *  - entities/px/py sind TS-privat → Cast-Zugriff wie tests/render3d-simsource-elite.test.ts.
 *  - Recycling: removeAt im Probe per Monkeypatch gewrappt; entfernte uids gelten als
 *    "recycelt" und zählen NICHT als Kill (nur Cap-Recycling, simSource.ts stepTick 2a).
 *  - Kill = uid verschwindet ohne removeAt. trefferBisTod = Anzahl beobachteter Ticks
 *    mit hp-Abnahme + 1 (der tödliche Tick ist wegen der Kompaktierung nicht beobachtbar).
 *  - Tier-0 = ENEMY_LIST[defIndex].tier === 0.
 *  - lebendeImBild = lebende Gegner mit |x-px| <= vw/2 und |y-py| <= vh/2, 1-s-Samples.
 *  - Fingerprint = FNV-1a über (Tick, px, py, je Gegner uid/defIndex/x/y/hp) —
 *    Bitgleichheit Bot/Off zwischen --tag vorher und nachher.
 *
 * Aufruf:
 *   node scripts/m11-entry-sicht-dichte-probe.mjs --tag vorher|nachher [--shots] [--out <json>]
 *   (--shots braucht `npm run build`; ohne WebGL-Args läuft Phase 1 weiter.)
 */
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0) return process.argv[i + 1] ?? true;
  return fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const TAG = arg("tag", "vorher");
const WITH_SHOTS = hasFlag("shots");
const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = join(homedir(), "games/.evidence/m11-render3d-entry-sicht-dichte");
const OUT = resolve(arg("out", join(EVIDENCE, `${TAG}.json`)));
const SEEDS = [101, 202, 404];
const VIEWS = [
  { name: "640x360", w: 640, h: 360 },
  { name: "1280x720", w: 1280, h: 720 },
];
const MODES = ["bot", "off", "player"];
const RUN_SECONDS = 180;
const RUN_TICKS = RUN_SECONDS * 60;
const VITE_PORT = 5400 + Math.floor(Math.random() * 90);
const log = (m) => console.log(`[entry-sicht-dichte-probe] ${m}`);

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

async function waitFor(url, tries, ms) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, ms));
  }
  throw new Error(`waitFor: ${url} nicht erreichbar (${tries} Versuche)`);
}

// ── Phase 1: Sim-Probe (kein WebGL) ─────────────────────────────────────────
const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style>
</head><body><script type="module">
import { createSimBindSource } from "/src/render3d/simSource.ts";
import { ENEMY_LIST } from "/src/data/enemies.ts";
import { SIM_TICK_STEP } from "/src/sim/clock.ts";
import { setGameView } from "/src/config.ts";

const RUN_TICKS = ${RUN_TICKS};
const SAMPLE_EVERY = 60;
const W1 = 60 * 60;   // 1:00
const W2 = 120 * 60;  // 2:00
const W3 = 180 * 60;  // 3:00

function hashInt(h, v) {
  h ^= v | 0;
  return Math.imul(h, 0x01000193) >>> 0;
}

function runOne(seed, mode, vw, vh) {
  setGameView(vw, vh, 1);
  const combatOpt = mode === "off" ? false : mode; // bot | player | false
  const src = createSimBindSource(seed, { combat: combatOpt });
  const weaponsAtStart = (src.weapons ?? []).length;

  const recycled = new Set();
  const origRemove = src.removeAt;
  src.removeAt = function (idx) {
    const e = this.entities[idx];
    if (e) recycled.add(e.uid);
    return origRemove.call(this, idx);
  };

  const active = new Map();   // uid -> beobachteter Gegner
  const kills = [];
  const samples = [];         // 1-s-Samples
  let observed = 0;
  let recycledObserved = 0;
  let h = 0x811c9dc5;

  for (let tick = 1; tick <= RUN_TICKS; tick++) {
    src.stepTick();
    const ents = src.entities;
    h = hashInt(h, ents.length);
    h = hashInt(h, Math.round(src.px * 100));
    h = hashInt(h, Math.round(src.py * 100));
    const seen = new Set();
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      seen.add(e.uid);
      h = hashInt(h, e.uid);
      h = hashInt(h, e.defIndex);
      h = hashInt(h, Math.round(e.x * 100));
      h = hashInt(h, Math.round(e.y * 100));
      h = hashInt(h, Math.round(e.hp * 100));
      let r = active.get(e.uid);
      if (!r) {
        r = {
          uid: e.uid, defIndex: e.defIndex, elite: e.elite === true,
          spawnTick: tick, drops: 0, hp: e.hp, x: e.x, y: e.y,
        };
        active.set(e.uid, r);
        observed++;
      } else {
        if (e.hp < r.hp) r.drops++;
        r.hp = e.hp;
        r.x = e.x;
        r.y = e.y;
      }
    }
    for (const r of active.values()) {
      if (seen.has(r.uid)) continue;
      active.delete(r.uid);
      if (recycled.has(r.uid)) { recycledObserved++; continue; }
      kills.push({
        uid: r.uid,
        defIndex: r.defIndex,
        tier: ENEMY_LIST[r.defIndex].tier,
        elite: r.elite,
        deathTick: tick,
        ttk: (tick - r.spawnTick) * SIM_TICK_STEP,
        hits: r.drops + 1,
        // Todes- UND Spielerposition im Todes-Tick: "offscreen" ist relativ zur
        // Sicht zum TODESZEITPUNKT (der Bot wandert >1000 px je Lauf).
        x: r.x, y: r.y, px: src.px, py: src.py,
      });
    }
    if (tick % SAMPLE_EVERY === 0) {
      const px = src.px;
      const py = src.py;
      let inView = 0;
      let alive = 0;
      for (let i = 0; i < ents.length; i++) {
        const e = ents[i];
        alive++;
        if (Math.abs(e.x - px) <= vw / 2 && Math.abs(e.y - py) <= vh / 2) inView++;
      }
      samples.push({ tick, inView, alive });
    }
  }

  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const median = (xs) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const t0 = kills.filter((k) => k.tier === 0);
  const t0win = (a, b) => t0.filter((k) => k.deathTick > a && k.deathTick <= b);
  const t0w1 = t0win(0, W1);
  const t0w2 = t0win(W1, W2);
  const t0w3 = t0win(W2, W3);
  const isOutside = (k) => Math.abs(k.x - k.px) > vw / 2 || Math.abs(k.y - k.py) > vh / 2;
  const killWin = (a, b) => {
    const ks = kills.filter((k) => k.deathTick > a && k.deathTick <= b);
    return {
      kills: ks.length,
      outside: ks.filter(isOutside).length,
      tier0: ks.filter((k) => k.tier === 0).length,
    };
  };
  const viewSamples = (a, b) =>
    samples.filter((s) => s.tick > a && s.tick <= b).map((s) => s.inView);
  const allView = viewSamples(0, RUN_TICKS);
  const midView = viewSamples(30 * 60, RUN_TICKS);
  const lastView = viewSamples(W2, W3);
  const at = (t) => samples.find((s) => s.tick === t)?.inView ?? null;
  const ttk0 = t0.map((k) => Math.round(k.ttk * 1000) / 1000);
  const outsideAll = kills.filter(isOutside).length;

  return {
    seed,
    mode,
    view: vw + "x" + vh,
    combatMode: src.combatMode ?? null,
    weaponsAtStart,
    weaponsAtEnd: (src.weapons ?? []).length,
    levelAtEnd: src.level,
    tick: src.tick.value,
    aliveAtEnd: src.enemyCount(),
    observedUids: observed,
    recycledObserved,
    killsTotal: kills.length,
    killsTier0: t0.length,
    killsPerMin: kills.length / 3,
    killsPerMinTier0: t0.length / 3,
    trefferBisTod: {
      m0_60: mean(t0w1.map((k) => k.hits)),
      m60_120: mean(t0w2.map((k) => k.hits)),
      m120_180: mean(t0w3.map((k) => k.hits)),
      pooled: mean(t0.map((k) => k.hits)),
      n0_60: t0w1.length,
      n60_120: t0w2.length,
      n120_180: t0w3.length,
    },
    ttkTier0: { median: median(ttk0), mean: mean(ttk0), n: ttk0.length, values: ttk0 },
    lebendeImBild: {
      mean: mean(midView),
      meanAll: mean(allView),
      meanLastMinute: mean(lastView),
      at60: at(W1),
      at120: at(W2),
      at180: at(W3),
      max: allView.length ? Math.max(...allView) : null,
      samples: allView.length,
      meanAlive: mean(samples.map((s) => s.alive)),
    },
    killsOutsideShare: kills.length ? outsideAll / kills.length : null,
    killsByWindow: {
      first: killWin(0, W1),
      second: killWin(W1, W2),
      third: killWin(W2, W3),
    },
    fingerprint: h.toString(16).padStart(8, "0"),
  };
}

window.__lf3dSichtProbe = { runOne };
</script></body></html>`;

const result = {
  script: "scripts/m11-entry-sicht-dichte-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  seeds: SEEDS,
  views: VIEWS.map((v) => v.name),
  modes: MODES,
  window: "0:00-3:00 (Tick fuer Tick)",
  method: {
    recycling: "removeAt-Monkeypatch: entfernte uids = recycelt, kein Kill",
    kill: "uid verschwindet ohne removeAt",
    trefferBisTod: "beobachtete Ticks mit hp-Abnahme + 1 (toedlicher Tick kompaktiert)",
    lebendeImBild: "|x-px| <= vw/2 && |y-py| <= vh/2, 1-s-Samples, Mittel 0:30-3:00",
    viewBinding: "setGameView(vw, vh, 1) vor createSimBindSource",
    fingerprint: "FNV-1a ueber Tick/px/py + je Gegner uid/defIndex/x/y/hp (2 NKS)",
  },
  jsErrors: [],
  runs: [],
  pooled: {},
  gates: {},
  gatesPass: null,
  shots: null,
  pass: false,
};

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const server = spawn(
  "npx",
  ["vite", "--port", String(VITE_PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: "ignore" },
);

try {
  await waitFor(`http://127.0.0.1:${VITE_PORT}/`, 120, 500);

  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch(); // headless, kein WebGL/kein SwiftShader
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`);
  });

  await page.route("**/probe.html", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }),
  );
  await page.goto(`http://127.0.0.1:${VITE_PORT}/probe.html`, { waitUntil: "load" });
  await page.waitForFunction("window.__lf3dSichtProbe", null, { timeout: 60000 });

  for (const view of VIEWS) {
    for (const mode of MODES) {
      for (const seed of SEEDS) {
        const run = await page.evaluate(
          ([m, s, vw, vh]) => window.__lf3dSichtProbe.runOne(s, m, vw, vh),
          [mode, seed, view.w, view.h],
        );
        result.runs.push(run);
        log(
          `${view.name} ${mode} seed=${seed}: kills=${run.killsTotal} t0=${run.killsTier0} ` +
            `ttk=${run.ttkTier0.median} imBild=${run.lebendeImBild.mean} ` +
            `at180=${run.lebendeImBild.at180} outside=${run.killsOutsideShare} ` +
            `fp=${run.fingerprint} level=${run.levelAtEnd} w=${run.weaponsAtEnd}`,
        );
      }
    }
  }
  await browser.close();

  // Poolen: je Sichtfeld × Modus über die 3 Seeds.
  for (const view of VIEWS) {
    for (const mode of MODES) {
      const rs = result.runs.filter((r) => r.view === view.name && r.mode === mode);
      const killsSum = rs.reduce((a, r) => a + r.killsTotal, 0);
      const outsideSum = rs.reduce(
        (a, r) => a + Math.round((r.killsOutsideShare ?? 0) * r.killsTotal), 0);
      const ttkAll = rs.flatMap((r) => r.ttkTier0.values);
      const finals = rs.reduce((a, r) => a + (r.lebendeImBild.at180 ?? 0), 0);
      result.pooled[`${view.name}|${mode}`] = {
        weaponsAtStart: rs.map((r) => r.weaponsAtStart),
        killsTotal: killsSum,
        killsPerMin: killsSum / (3 * RUN_SECONDS / 60),
        killsTier0: rs.reduce((a, r) => a + r.killsTier0, 0),
        trefferBisTodPooled: mean(rs.map((r) => r.trefferBisTod.pooled)),
        trefferBisTodJeSeed: rs.map((r) => r.trefferBisTod),
        ttkMedianTier0: median(ttkAll),
        ttkMedianTier0JeSeed: rs.map((r) => r.ttkTier0.median),
        lebendeImBildMean: mean(rs.map((r) => r.lebendeImBild.mean)),
        lebendeImBildJeSeed: rs.map((r) => r.lebendeImBild),
        at180Sum: finals,
        at180Min: Math.min(...rs.map((r) => r.lebendeImBild.at180 ?? 0)),
        killsOutsideShare: killsSum ? outsideSum / killsSum : null,
        killsByWindow: rs.reduce(
          (a, r) => {
            for (const k of ["first", "second", "third"]) {
              a[k].kills += r.killsByWindow[k].kills;
              a[k].outside += r.killsByWindow[k].outside;
              a[k].tier0 += r.killsByWindow[k].tier0;
            }
            return a;
          },
          { first: { kills: 0, outside: 0, tier0: 0 }, second: { kills: 0, outside: 0, tier0: 0 }, third: { kills: 0, outside: 0, tier0: 0 } },
        ),
        recycledObserved: rs.reduce((a, r) => a + r.recycledObserved, 0),
        aliveAtEnd: rs.map((r) => r.aliveAtEnd),
        levelAtEnd: rs.map((r) => r.levelAtEnd),
        fingerprints: Object.fromEntries(rs.map((r) => [r.seed, r.fingerprint])),
      };
    }
  }

  result.pass = result.jsErrors.length === 0;

  // Gates (VOR der Messung festgeschrieben, Briefing K4): nur Nachher.
  if (TAG === "nachher") {
    const p = result.pooled["640x360|player"];
    const g = {
      offscreenKillShareLt40: { soll: "< 0.40", ist: p.killsOutsideShare },
      lebendeImBildMeanGe2: { soll: ">= 2.0", ist: p.lebendeImBildMean },
      lebendeImBildAt180Ge3: { soll: ">= 3 (Summe 3 Seeds)", ist: p.at180Sum },
      ttkIn1_2Bis2_2: { soll: "1.2 .. 2.2 s", ist: p.ttkMedianTier0 },
      killsPerMinGe15: { soll: ">= 15", ist: p.killsPerMin },
      jsErrors0: { soll: "0", ist: result.jsErrors.length },
    };
    g.offscreenKillShareLt40.pass = p.killsOutsideShare !== null && p.killsOutsideShare < 0.4;
    g.lebendeImBildMeanGe2.pass = p.lebendeImBildMean !== null && p.lebendeImBildMean >= 2;
    g.lebendeImBildAt180Ge3.pass = p.at180Sum >= 3;
    g.ttkIn1_2Bis2_2.pass = p.ttkMedianTier0 !== null
      && p.ttkMedianTier0 >= 1.2 && p.ttkMedianTier0 <= 2.2;
    g.killsPerMinGe15.pass = p.killsPerMin >= 15;
    g.jsErrors0.pass = result.jsErrors.length === 0;
    result.gates = g;
    result.gatesPass = Object.values(g).every((x) => x.pass === true);
    result.pass = result.pass && result.gatesPass;
  }
} finally {
  server.kill("SIGTERM");
}

// ── Phase 2: Sicht-Shots aus dem echten Entry (dist, WebGL) ──────────────────
if (WITH_SHOTS) {
  const DIST = resolve(REPO, "dist");
  const SHOTS = resolve(REPO, "shots/abnahme");
  const distPort = 6190 + Math.floor(Math.random() * 20);
  const distSrv = spawn("python3", ["-m", "http.server", String(distPort),
    "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
  let browser = null;
  const shots = { viewport: "1280x720", rendererString: null, rendererValid: false, shots: {}, errors: [] };
  try {
    if (!existsSync(join(DIST, "render3d/index.html"))) {
      throw new Error("dist/render3d/index.html fehlt — erst 'npm run build'");
    }
    await waitFor(`http://127.0.0.1:${distPort}/render3d/index.html`, 100, 100);
    mkdirSync(EVIDENCE, { recursive: true });
    if (TAG === "nachher") mkdirSync(SHOTS, { recursive: true });
    const pw = await loadPlaywright();
    browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    page.on("pageerror", (e) => shots.errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") shots.errors.push(`console: ${m.text()}`);
    });
    await page.goto(`http://127.0.0.1:${distPort}/render3d/index.html?sim=bind`, {
      waitUntil: "load",
    });
    await page.waitForFunction(
      () => window.__lf3dSimBind?.source && window.__lf3d?.kamera,
      { timeout: 60000 },
    );
    await page.evaluate(() => document.getElementById("lf3d-status")?.remove());
    shots.rendererString = await page.evaluate(() => window.__lf3d.rendererString ?? null);
    const rstr = (shots.rendererString || "").toLowerCase();
    shots.rendererValid = !rstr.includes("swiftshader") && !rstr.includes("llvmpipe")
      && rstr !== "unknown" && rstr.length > 0;

    const stepTo = async (targetTick) => {
      return await page.evaluate(async (target) => {
        const src = window.__lf3dSimBind.source;
        let guard = 0;
        while (src.tick.value < target && guard++ < 200000) {
          src.stepTick();
          if (guard % 30 === 0 && window.__lf3d.levelup.open()) window.__lf3d.levelup.pick(0);
        }
        if (window.__lf3d.levelup.open()) window.__lf3d.levelup.pick(0);
        // Der rAF-Loop spielt zwischen den Renderframes ECHTZEIT weiter und
        // wuerde bei gesammelten Gems sofort ein neues Level-up-Panel ins Bild
        // legen. Fuer den Beleg-Shot den XP-Grant kurz stumm schalten (Probe-
        // Seitig, kein Spielcode) — der Zustand selbst ist bereits gestept.
        const origGrant = src.grantXp;
        src.grantXp = () => {};
        for (let i = 0; i < 4; i++) {
          if (window.__lf3d.levelup.open()) window.__lf3d.levelup.pick(0);
          await new Promise((r) => requestAnimationFrame(r));
        }
        const v = src.simView.view;
        let inView = 0;
        for (const e of src.entities) {
          if (e.x >= v.x && e.x <= v.x + v.width && e.y >= v.y && e.y <= v.y + v.height) inView++;
        }
        const out = {
          tick: src.tick.value,
          level: src.level,
          weapons: (src.weapons ?? []).map((w) => `${w.id}:L`),
          weaponsCount: (src.weapons ?? []).length,
          enemiesTotal: src.enemyCount(),
          enemiesInView: inView,
          viewRect: { x: v.x, y: v.y, w: v.width, h: v.height },
          heroId: window.__lf3d.kamera.heroId?.() ?? null,
          panelOpen: window.__lf3d.levelup.open(),
        };
        src.grantXp = origGrant;
        return out;
      }, targetTick);
    };

    const shot = async (name) => {
      const f = `m11-entry-sicht-dichte-${name}.png`;
      const abs = resolve(EVIDENCE, f);
      await page.screenshot({ path: abs });
      let gitPath = null;
      if (TAG === "nachher") {
        gitPath = `shots/abnahme/${f}`;
        copyFileSync(abs, resolve(REPO, gitPath));
      }
      return { file: abs, gitPath };
    };

    shots.shots["1m"] = { state: await stepTo(60 * 60), ...(await shot("spieler-1m")) };
    shots.shots["3m"] = { state: await stepTo(180 * 60), ...(await shot("spieler-3m")) };
    if (shots.errors.length) result.jsErrors.push(...shots.errors.map((e) => `shots: ${e}`));
    result.shots = shots;
    await browser.close();
    browser = null;
  } catch (e) {
    shots.errors.push(String(e));
    result.shots = shots;
    result.jsErrors.push(`shots: ${String(e)}`);
    if (browser) await browser.close().catch(() => {});
  } finally {
    distSrv.kill();
  }
}

mkdirSync(EVIDENCE, { recursive: true });
writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
log(`JSON -> ${OUT}`);
for (const view of VIEWS) {
  const p = result.pooled[`${view.name}|player`];
  if (p) {
    log(`${view.name} player: kills/min=${p.killsPerMin?.toFixed(1)} outside=${p.killsOutsideShare?.toFixed(3)} `
      + `ttk=${p.ttkMedianTier0} imBild=${p.lebendeImBildMean?.toFixed(2)} at180sum=${p.at180Sum}`);
  }
}
if (result.gatesPass !== null) log(`gatesPass=${result.gatesPass} ${JSON.stringify(result.gates)}`);
log(`jsErrors=${result.jsErrors.length} pass=${result.pass}`);
process.exit(result.pass ? 0 : 1);
