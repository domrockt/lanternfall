#!/usr/bin/env node
/**
 * m11-entry-spielerkampf-probe.mjs — Lane m11-render3d-entry-spielerkampf (K1/K4).
 *
 * Messwerkzeug für den FRÜHKAMPF des 3D-Entries: wie viele Treffer braucht der
 * Test-Charakter je Gegner, wie lange lebt ein Gegner ab Spawn, wie viele
 * Gegner stehen überhaupt im Bild? Headless OHNE WebGL (kein Renderer, kein
 * flock): die echte Bind-Quelle (src/render3d/simSource.ts) wird direkt
 * importiert und tick-weise gespielt (Muster scripts/m11-simsource-runsource-probe.mjs).
 *
 * Modi:
 *   bot    = { combat: "bot" }     (Bot-Build L8/6 Evo-Waffen; vor K2 = {combat:true})
 *   off    = { combat: false }     (Referenz ohne Kills)
 *   player = { combat: "player" }  (Spieler-Startbuild Kael/flail L1; erst ab --tag nachher)
 *
 * Messmethode (verbindlich, siehe Lane-Doku):
 *  - entities/px/py sind TS-privat → Cast-Zugriff wie tests/render3d-simsource-elite.test.ts.
 *  - Recycling: removeAt im Probe per Monkeypatch gewrappt; entfernte uids gelten als
 *    "recycelt" und zählen NICHT als Kill (nur Cap-Recycling, simSource.ts stepTick 2a).
 *  - Kill = uid verschwindet ohne removeAt. trefferBisTod = Anzahl beobachteter Ticks
 *    mit hp-Abnahme + 1 (der tödliche Tick ist wegen der Kompaktierung in stepCombat 3a
 *    nicht beobachtbar). Nie beobachtete uids zählen nicht.
 *  - Tier-0 = ENEMY_LIST[defIndex].tier === 0.
 *  - lebendeImBild = lebende Gegner mit |x-px| <= GAME_WIDTH/2 und |y-py| <= GAME_HEIGHT/2,
 *    1-s-Samples; Mittel 0:30-2:00, Einzelwerte bei 1:00/2:00.
 *
 * Aufruf:
 *   node scripts/m11-entry-spielerkampf-probe.mjs --tag vorher|nachher [--out <json>]
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const TAG = arg("tag", "vorher");
const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = join(homedir(), "games/.evidence/m11-render3d-entry-spielerkampf");
const OUT = resolve(arg("out", join(EVIDENCE, `${TAG}.json`)));
// Vorher gibt es keinen Spielermodus (K2 baut ihn) — dann nur bot + off messen.
const MODES = TAG === "nachher" ? ["bot", "off", "player"] : ["bot", "off"];
const SEEDS = [101, 202, 404];
const VITE_PORT = 5480 + Math.floor(Math.random() * 120);
const log = (m) => console.log(`[entry-spielerkampf-probe] ${m}`);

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

// Probe-Seite: reine Quelle, kein Renderer/WebGL.
const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style>
</head><body><script type="module">
import { createSimBindSource } from "/src/render3d/simSource.ts";
import { ENEMY_LIST } from "/src/data/enemies.ts";
import { SIM_TICK_STEP } from "/src/sim/clock.ts";

const RUN_TICKS = 120 * 60;          // 0:00-2:00
const HALF_W = 640 / 2;              // GAME_WIDTH/2 (src/config.ts)
const HALF_H = 360 / 2;              // GAME_HEIGHT/2
const WINDOW_END_1 = 60 * 60;        // 0:00-1:00
const WINDOW_END_2 = 120 * 60;       // 1:00-2:00
const SAMPLE_FIRST = 30 * 60;        // 0:30

function runOne(seed, mode) {
  const combatOpt = mode === "off" ? false : mode; // "bot" / "player" (vor K2: truthy = Bot)
  const src = createSimBindSource(seed, { combat: combatOpt });
  // Start-Waffenliste SOFORT nach dem Bau (nicht am Laufende: Level-ups wachsen).
  const weaponsAtStart = (src.weapons ?? []).length;

  // Cap-Recycling markieren: removeAt-Wrapper (nur stepTick 2a ruft removeAt).
  const recycled = new Set();
  const origRemove = src.removeAt;
  src.removeAt = function (idx) {
    const e = this.entities[idx];
    if (e) recycled.add(e.uid);
    return origRemove.call(this, idx);
  };

  const active = new Map();   // uid -> Record lebender/beobachteter Gegner
  const kills = [];
  const samples = [];         // 1-s-Samples lebendeImBild
  let observed = 0;
  let recycledObserved = 0;

  for (let tick = 1; tick <= RUN_TICKS; tick++) {
    src.stepTick();
    const ents = src.entities;
    const seen = new Set();
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      seen.add(e.uid);
      let r = active.get(e.uid);
      if (!r) {
        r = {
          uid: e.uid, defIndex: e.defIndex, elite: e.elite === true,
          spawnTick: tick, drops: 0, hp: e.hp, x: e.x, y: e.y,
          hpAtSpawn: e.hp,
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
      if (recycled.has(r.uid)) { recycledObserved++; continue; } // kein Kill
      const px = src.px;
      const py = src.py;
      kills.push({
        uid: r.uid,
        defIndex: r.defIndex,
        tier: ENEMY_LIST[r.defIndex].tier,
        elite: r.elite,
        deathTick: tick,
        ttk: (tick - r.spawnTick) * SIM_TICK_STEP,
        hits: r.drops + 1,
        outside: Math.abs(r.x - px) > HALF_W || Math.abs(r.y - py) > HALF_H,
      });
    }
    if (tick % 60 === 0) {
      const px = src.px;
      const py = src.py;
      let inView = 0;
      for (let i = 0; i < ents.length; i++) {
        const e = ents[i];
        if (Math.abs(e.x - px) <= HALF_W && Math.abs(e.y - py) <= HALF_H) inView++;
      }
      samples.push({ tick, inView });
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
  const t0w1 = t0.filter((k) => k.deathTick <= WINDOW_END_1);
  const t0w2 = t0.filter((k) => k.deathTick > WINDOW_END_1 && k.deathTick <= WINDOW_END_2);
  const viewSamples = samples.filter((s) => s.tick >= SAMPLE_FIRST).map((s) => s.inView);
  const at60 = samples.find((s) => s.tick === 60 * 60)?.inView ?? null;
  const at120 = samples.find((s) => s.tick === 120 * 60)?.inView ?? null;

  return {
    seed,
    mode,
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
    killsPerMin: kills.length / 2,
    trefferBisTod: {
      m0_60: mean(t0w1.map((k) => k.hits)),
      m60_120: mean(t0w2.map((k) => k.hits)),
      pooled: mean(t0.map((k) => k.hits)),
      n0_60: t0w1.length,
      n60_120: t0w2.length,
    },
    ttkMedianTier0: median(t0.map((k) => k.ttk)),
    lebendeImBild: {
      mean: mean(viewSamples),
      at60,
      at120,
      samples: viewSamples.length,
    },
    killsOutsideShare: kills.length ? kills.filter((k) => k.outside).length / kills.length : null,
  };
}

window.__lf3dEntryProbe = { runOne };
</script></body></html>`;

const result = {
  script: "scripts/m11-entry-spielerkampf-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  seeds: SEEDS,
  modes: MODES,
  window: "0:00-2:00 (Tick fuer Tick)",
  method: {
    recycling: "removeAt-Monkeypatch: entfernte uids = recycelt, kein Kill",
    kill: "uid verschwindet ohne removeAt",
    trefferBisTod: "beobachtete Ticks mit hp-Abnahme + 1 (toedlicher Tick kompaktiert)",
    tier0: "ENEMY_LIST[defIndex].tier === 0",
    lebendeImBild: "|x-px| <= 320 && |y-py| <= 180, 1-s-Samples, Mittel 0:30-2:00",
  },
  jsErrors: [],
  runs: [],
  pooled: {},
  pass: false,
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
  await page.waitForFunction("window.__lf3dEntryProbe", null, { timeout: 60000 });

  // Vite kann beim ersten Import neuer Module re-optimieren (Probe-Port-Retry-Muster).
  for (let attempt = 0; ; attempt++) {
    try {
      await page.evaluate(() => typeof window.__lf3dEntryProbe.runOne);
      break;
    } catch (e) {
      if (attempt >= 4) throw e;
      log(`warmup retry ${attempt + 1}: ${String(e).slice(0, 80)}`);
      await page.reload({ waitUntil: "load" });
      await page.waitForFunction("window.__lf3dEntryProbe", null, { timeout: 60000 });
    }
  }

  for (const mode of MODES) {
    for (const seed of SEEDS) {
      const run = await page.evaluate(
        ([m, s]) => window.__lf3dEntryProbe.runOne(s, m),
        [mode, seed],
      );
      result.runs.push(run);
      log(
        `${mode} seed=${seed}: kills=${run.killsTotal} t0=${run.killsTier0} ` +
          `hits=${JSON.stringify(run.trefferBisTod)} ttk=${run.ttkMedianTier0} ` +
          `imBild=${run.lebendeImBild.mean} weapons=${run.weaponsAtStart}`,
      );
    }
  }

  // Poolen über die Seeds (je Modus).
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  for (const mode of MODES) {
    const rs = result.runs.filter((r) => r.mode === mode);
    const hitsPooled = mean(rs.map((r) => r.trefferBisTod.pooled).filter((v) => v !== null));
    const ttk = rs.map((r) => r.ttkMedianTier0).filter((v) => v !== null);
    ttk.sort((a, b) => a - b);
    result.pooled[mode] = {
      weaponsAtStart: rs.map((r) => r.weaponsAtStart),
      killsTotal: rs.reduce((a, r) => a + r.killsTotal, 0),
      killsPerMin: mean(rs.map((r) => r.killsPerMin)),
      trefferBisTodPooled: hitsPooled,
      trefferBisTodJeSeed: rs.map((r) => r.trefferBisTod),
      ttkMedianTier0JeSeed: rs.map((r) => r.ttkMedianTier0),
      ttkMedianTier0Mittel: mean(ttk),
      lebendeImBildMean: mean(rs.map((r) => r.lebendeImBild.mean).filter((v) => v !== null)),
      lebendeImBildJeSeed: rs.map((r) => r.lebendeImBild),
      killsOutsideShare: mean(rs.map((r) => r.killsOutsideShare).filter((v) => v !== null)),
      recycledObserved: rs.reduce((a, r) => a + r.recycledObserved, 0),
      aliveAtEnd: rs.map((r) => r.aliveAtEnd),
    };
  }

  result.pass = result.jsErrors.length === 0;
  await browser.close();
} finally {
  server.kill("SIGTERM");
}

mkdirSync(EVIDENCE, { recursive: true });
writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
log(`JSON -> ${OUT}`);
log(`pooled: ${JSON.stringify(result.pooled)}`);
log(`pass: ${result.pass}`);
process.exit(result.pass ? 0 : 1);
