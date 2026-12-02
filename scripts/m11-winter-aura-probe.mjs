#!/usr/bin/env node
/**
 * m11-winter-aura-probe.mjs — Lane m11-render3d-winter-aura-paritaet (K0/K4).
 *
 * Belegt am ECHTEN Bind-Spielermodus (`createSimBindSource`, combat:"player",
 * Seed SIM_BIND_SEED) die drei Paritaets-Luecken der Vorlane
 * (docs/lanes/m11-render3d-waffen-dauer-mods.md, "Offene Punkte" 1/3/4):
 *
 *   (1) Frost-Slow-Dauer je Treffer (v1 fireFrost: Literal 1,4 s, NICHT skaliert)
 *       + Freeze-Dauer (v1: effectiveDuration der Stufe).
 *   (2) `eternal_winter` als Dauer-Aura (v1 updateWinter: Radius, 0,4-s-Tick,
 *       Schaden = round(damage*0,28), slow = Stufe, slowTimer 1,0 s, freeze 0,18 s)
 *       statt frost-Puls: Schadens-Kadenz + Schaden je Tick + Aura-Aktiv-Anteil.
 *   (3) `playerOrbState`-Groesse nach 3 Charakterwechseln.
 *
 * Zusaetzlich (Browser, 640x360, `?sim=bind&combat=player`): fpsMin, JS-Fehler,
 * Renderer-String (SwiftShader/llvmpipe = ungueltig) — genau die Abnahme-Zahlen.
 *
 * Kein Produktions-Patch: der Spieler-Build kommt aus dem dokumentierten
 * Annahme-Seam `chestRewardTarget` (im Entry `powerupsLayer.build`). Der
 * Browser-Start-Build ist mit `?simBuild=id:level,...` (Debug-Seam,
 * `playerStartBuild`, Default inert) festlegbar — Befund in der Lane-Doku.
 *
 * Aufruf (FPS-Lauf -> flock):
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-winter-aura-probe.mjs \
 *     --tag vorher [--skip-browser] [--shots] [--out <json>]
 * Beleg: ~/games/.evidence/m11-render3d-winter-aura-paritaet/<tag>.json
 *
 * Grenzen VOR der Messung fixiert (kein Nachjustieren):
 *   SLOW = 1,4 s ± 0,05 s in >= 95 % der Treffer; Freeze-Delta gegen K0 0.
 *   Aura-Tick-Kadenz 0,4 s ± 1 Tick (0,0167 s), Tick-Schaden ±10 % der v1-Tabelle,
 *   Aura-Aktiv-Anteil >= 90 % der Kampf-Ticks.
 *   playerOrbState.size <= aktive Orb-Waffen nach 3 Wechseln.
 *   fpsMin >= K0 - 1; JS-Fehler = 0; Renderer != SwiftShader/llvmpipe/software.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const REPO = resolve(import.meta.dirname, "..");
const require = createRequire(join(REPO, "package.json"));

const argOf = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? true) : fallback;
};
const TAG = argOf("tag", "vorher");
const OUT = argOf("out", join(homedir(), "games/.evidence/m11-render3d-winter-aura-paritaet", `${TAG}.json`));
const SKIP_BROWSER = process.argv.includes("--skip-browser");
const SHOTS = process.argv.includes("--shots");

const RUN_S = 180;
const SEED = 90210; // SIM_BIND_SEED
const VIEW = { w: 640, h: 360 };

// ── Vorab fixierte Grenzen ──────────────────────────────────────────────────
const SLOW_TARGET_S = 1.4;
const SLOW_TOL_S = 0.05;
const SLOW_SHARE_MIN = 0.95;
const AURA_TICK_S = 0.4;
const AURA_TICK_TOL_S = 1 / 60 + 1e-9; // ±1 Sim-Tick
const AURA_DMG_TOL = 0.1;
const AURA_SHARE_MIN = 0.9;
const FPS_MIN_DELTA = 1;

const result = {
  script: "scripts/m11-winter-aura-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  seed: SEED,
  runSeconds: RUN_S,
  view: VIEW,
  thresholds: {
    slowTargetS: SLOW_TARGET_S,
    slowTolS: SLOW_TOL_S,
    slowShareMin: SLOW_SHARE_MIN,
    auraTickS: AURA_TICK_S,
    auraTickTolS: AURA_TICK_TOL_S,
    auraDamagePct: AURA_DMG_TOL,
    auraShareMin: AURA_SHARE_MIN,
    fpsMinDelta: FPS_MIN_DELTA,
  },
  ssot: { frostL8: null, winterL8: null },
  frost: { runs: {}, pass: false },
  aura: { runs: {}, pass: false },
  orbState: { rows: [], pass: false },
  parity: null,
  browser: { ran: false, errors: [], rendererString: null, rendererValid: false, fpsMin: null, fpsMedian: null, windows: null, shots: [] },
  errors: [],
  pass: false,
};

const log = (m) => console.log(`[m11-winter-aura:${TAG}] ${m}`);
const median = (xs) => {
  const a = xs.filter((x) => Number.isFinite(x)).slice().sort((x, y) => x - y);
  if (a.length === 0) return null;
  const i = Math.floor(a.length / 2);
  return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2;
};
const modeOf = (xs) => {
  const counts = new Map();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  let best = null;
  let n = -1;
  for (const [k, c] of counts) if (c > n) { best = k; n = c; }
  return best;
};

// ── Teil 1: Sim-Nummern (node, vite-SSR, kein WebGL) ────────────────────────
const vite = await import(require.resolve("vite"));
const viteServer = await vite.createServer({
  root: REPO,
  configFile: join(REPO, "vite.config.ts"),
  logLevel: "silent",
  server: { middlewareMode: true },
});

/** Bind-Quelle im Spielermodus mit genau diesem Build (Seam wie der Entry). */
function makeSource(weapons, passives = []) {
  const src = createSimBindSource(SEED, { combat: "player" });
  let current = {
    weapons: weapons.map(([id, level]) => ({ id, level, timer: 0 })),
    passives: passives.map(([id, level]) => ({ id, level })),
  };
  src.chestRewardTarget = { getBuild: () => current, setBuild: (b) => { current = b; } };
  src.stepTick(); // Build-Referenz neu -> rebuildPlayerWeapons
  src.entities.length = 0; // Wellen-Gegner raus, der Lauf spawnt seine eigenen
  return src;
}

const orbStateSize = (src) => {
  const m = src.playerOrbState;
  return m instanceof Map ? m.size : -1;
};

let createSimBindSource;
try {
  const sim = await viteServer.ssrLoadModule("/src/render3d/simSource.ts");
  createSimBindSource = sim.createSimBindSource;
  const { setGameView } = await viteServer.ssrLoadModule("/src/config.ts");
  const { WEAPONS } = await viteServer.ssrLoadModule("/src/data/weapons.ts");
  const { EVOLUTION_WEAPONS } = await viteServer.ssrLoadModule("/src/data/evolution-weapons.ts");

  setGameView(VIEW.w, VIEW.h, 1);
  result.ssot.frostL8 = { ...WEAPONS.frost.levels[7] };
  result.ssot.winterL8 = { ...(EVOLUTION_WEAPONS.eternal_winter?.levels[7] ?? {}) };

  // ── (1) Frost: Slow/Freiheit je Treffer ueber den ganzen 180-s-Lauf ──────
  const frostRun = (label, weapons, passives) => {
    const src = makeSource(weapons, passives);
    // 4 gepinnte Mess-Zellen (hp 1e9, Tempo 0) im Puls-Radius: ein Puls trifft
    // ALLE, damit jeder Treffer sichtbar wird. Ohne Pinning driften die Zellen
    // aus dem Radius und Norm-Gegner sterben beim ersten Puls (Treffer wuerden
    // nur als Kill zaehlen, nie als slowTimer-Sprung).
    const cells = [];
    for (const off of [24, 40, 56, 72]) {
      src.spawnAt("bogzombie", src.px + off, src.py);
      const e = src.entities[src.entities.length - 1];
      e.hp = 1e9;
      e.speed = 0;
      cells.push({ e, off });
    }
    const prev = new Map();
    const hits = [];
    const ticks = RUN_S * 60;
    for (let t = 0; t < ticks; t++) {
      src.stepTick();
      for (const { e, off } of cells) {
        e.x = src.px + off;
        e.y = src.py;
        const before = prev.get(e.uid) ?? 0;
        if (e.slowTimer > before + 1e-9) {
          hits.push({ tick: t + 1, slow: e.slowTimer, freeze: e.freezeTimer });
        }
        prev.set(e.uid, e.slowTimer);
      }
    }
    const slows = hits.map((h) => h.slow);
    const freezes = hits.map((h) => h.freeze);
    const inBand = hits.filter((h) => Math.abs(h.slow - SLOW_TARGET_S) <= SLOW_TOL_S).length;
    const run = {
      label,
      hits: hits.length,
      slowMedian: median(slows),
      slowMode: modeOf(slows.map((s) => Math.round(s * 1000) / 1000)),
      slowMin: slows.length ? Math.min(...slows) : null,
      slowMax: slows.length ? Math.max(...slows) : null,
      slowInBandShare: hits.length ? Number((inBand / hits.length).toFixed(4)) : 0,
      freezeMedian: median(freezes),
      freezeMode: modeOf(freezes.map((f) => Math.round(f * 1000) / 1000)),
      kills: src.kills,
    };
    log(`frost ${label}: ${hits.length} Treffer, slow Median ${run.slowMedian} s (Band ${(run.slowInBandShare * 100).toFixed(1)} %), freeze Median ${run.freezeMedian} s`);
    return run;
  };
  result.frost.runs.ohneSanduhr = frostRun("ohne Sanduhr", [["frost", 8]], []);
  result.frost.runs.hourglassL5 = frostRun("Sanduhr L5 (%+50)", [["frost", 8]], [["hourglass", 5]]);
  const frostRuns = Object.values(result.frost.runs);
  result.frost.pass = frostRuns.every(
    (r) => r.hits > 0 && r.slowInBandShare >= SLOW_SHARE_MIN && Math.abs(r.slowMedian - SLOW_TARGET_S) <= SLOW_TOL_S,
  );

  // ── (2) eternal_winter: Aura-Kadenz/Schaden/Aktiv-Anteil ─────────────────
  const auraRun = () => {
    const src = makeSource([["eternal_winter", 8]]);
    src.spawnAt("bogzombie", src.px + 40, src.py);
    const dummy = src.entities[src.entities.length - 1];
    dummy.hp = 1e9; // kein Tod der Mess-Zelle
    dummy.speed = 0;
    const ticks = RUN_S * 60;
    const events = [];
    let lastHp = dummy.hp;
    let lastEventTick = 0;
    let slowTicks = 0;
    for (let t = 0; t < ticks; t++) {
      src.stepTick();
      // Mess-Zelle im Radius festhalten (Separation/Wellen-Druck wuerde sie
      // sonst aus der Aura schieben — dann misst man den Radius, nicht den Tick).
      dummy.x = src.px + 40;
      dummy.y = src.py;
      if (dummy.hp < lastHp) {
        const tick = t + 1;
        events.push({
          tick,
          gapTicks: tick - lastEventTick,
          damage: Math.round((lastHp - dummy.hp) * 1000) / 1000,
          freeze: dummy.freezeTimer,
          slowTimer: dummy.slowTimer,
        });
        lastHp = dummy.hp;
        lastEventTick = tick;
      }
      if (dummy.slowTimer > 0) slowTicks++;
    }
    const damages = events.map((e) => e.damage);
    const gaps = events.slice(1).map((e) => e.gapTicks);
    const expectedTickDamage = Math.max(1, Math.round(result.ssot.winterL8.damage * 0.28));
    const dmgOk = damages.filter((d) => Math.abs(d - expectedTickDamage) <= expectedTickDamage * AURA_DMG_TOL).length;
    // Aura-Aktiv-Anteil: Ticks, in denen der Aura-Pfad nachweislich laeuft
    // (K2-Zaehler `winterAuraActiveTicks`, Ziel im Radius). Vor dem Fix gibt es
    // den Pfad nicht -> strukturell 0 (Beleg: Kadenz = Cooldown-Puls).
    const activeTicks = typeof src.winterAuraActiveTicks === "number" ? src.winterAuraActiveTicks : 0;
    const auraTicks = typeof src.winterAuraTicks === "number" ? src.winterAuraTicks : 0;
    const run = {
      weaponId: src.weapons[0]?.id ?? null,
      levelDamage: result.ssot.winterL8.damage,
      expectedTickDamage,
      damageEvents: events.length,
      damageMedian: median(damages),
      damageMode: modeOf(damages.map((d) => Math.round(d * 1000) / 1000)),
      damageShareInTable: events.length ? Number((dmgOk / events.length).toFixed(4)) : 0,
      tickGapMedianTicks: median(gaps),
      tickGapMedianS: median(gaps) === null ? null : Number((median(gaps) / 60).toFixed(4)),
      auraTicks,
      auraActiveTicks: activeTicks,
      combatTicks: ticks,
      auraActiveShare: Number((activeTicks / ticks).toFixed(4)),
      slowCoverageShare: Number((slowTicks / ticks).toFixed(4)),
      slowFactorMedian: null,
      kills: src.kills,
    };
    run.pass =
      run.damageEvents > 0
      && Math.abs(run.damageMedian - expectedTickDamage) <= expectedTickDamage * AURA_DMG_TOL
      && run.tickGapMedianS !== null
      && Math.abs(run.tickGapMedianS - AURA_TICK_S) <= AURA_TICK_TOL_S
      && run.auraActiveShare >= AURA_SHARE_MIN;
    log(`aura: ${run.damageEvents} Schadens-Events, Median ${run.damageMedian} (Soll ${expectedTickDamage}), Kadenz ${run.tickGapMedianS} s, aktiv ${(run.auraActiveShare * 100).toFixed(1)} %`);
    return run;
  };
  result.aura.runs.l8 = auraRun();
  result.aura.pass = result.aura.runs.l8.pass;

  // ── (3) playerOrbState nach 3 Charakterwechseln ──────────────────────────
  const orbSrc = createSimBindSource(SEED, { combat: "player" });
  const rows = [{ step: "start", char: orbSrc.activeCharacter, size: orbStateSize(orbSrc), orbWeapons: 0 }];
  for (const char of ["mira", "kael", "mira"]) {
    orbSrc.setPlayerCharacter(char);
    orbSrc.stepTick();
    const orbWeapons = orbSrc.weapons.filter((w) => {
      const base = WEAPONS[w.weaponId];
      return base?.behavior === "lantern";
    }).length;
    rows.push({ step: `switch:${char}`, char, size: orbStateSize(orbSrc), orbWeapons });
  }
  // Orb-Build (lantern L8) als Positiv-Kontrolle: Eintrag ERLAUBT.
  const orbBuild = makeSource([["lantern", 8]]);
  orbBuild.setPlayerCharacter("mira");
  orbBuild.stepTick();
  const orbWeapons = orbBuild.weapons.filter((w) => WEAPONS[w.weaponId]?.behavior === "lantern").length;
  rows.push({ step: "orbBuild+switch:mira", char: "mira", size: orbStateSize(orbBuild), orbWeapons });
  result.orbState.rows = rows;
  result.orbState.pass = rows.every((r) => r.size >= 0 && r.size <= Math.max(1, r.orbWeapons));
  log(`playerOrbState: ${rows.map((r) => `${r.step}=${r.size}`).join(" ")}`);
} catch (e) {
  result.errors.push(`node: ${e?.stack ?? e}`);
} finally {
  await viteServer.close();
}

// ── Teil 2: Browser — fpsMin, JS-Fehler, Renderer (+ optional Shots) ───────
async function browserPart() {
  const { ensureBuild, startServer, loadPlaywright } = await import("./harness.mjs");
  const { rendererValid } = await import("./lf-renderer.mjs");
  ensureBuild();
  const { chromium } = await loadPlaywright();
  const srv = await startServer();
  const browser = await chromium.launch({
    args: [
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  try {
    const page = await browser.newPage({ viewport: { width: VIEW.w, height: VIEW.h }, deviceScaleFactor: 1 });
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(`http://127.0.0.1:${srv.port}/?sim=bind&combat=player&res=640`);
    const rendererString = await page.evaluate(() => {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2") ?? c.getContext("webgl");
      if (!gl) return "";
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    });
    await page.evaluate(() => {
      const probe = { frames: 0, last: performance.now(), windows: [] };
      window.__winterFps = probe;
      const loop = () => {
        probe.frames++;
        const now = performance.now();
        if (now - probe.last >= 1000) {
          probe.windows.push(Number(((probe.frames * 1000) / (now - probe.last)).toFixed(2)));
          probe.frames = 0;
          probe.last = now;
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    const started = Date.now();
    while (Date.now() - started < RUN_S * 1000) await page.waitForTimeout(1000);
    const windows = await page.evaluate(() => window.__winterFps.windows.slice(5)); // 5 s Einlauf
    result.browser = {
      ran: true,
      errors,
      rendererString,
      rendererValid: rendererValid(rendererString),
      fpsMin: windows.length ? Math.min(...windows) : null,
      fpsMedian: windows.length ? median(windows) : null,
      windows,
      shots: [],
    };
    log(`browser: fpsMin ${result.browser.fpsMin}, Median ${result.browser.fpsMedian}, ${errors.length} JS-Fehler, Renderer ${rendererString}`);
  } finally {
    await browser.close();
    srv.stop();
  }
}

if (!SKIP_BROWSER) {
  try {
    await browserPart();
  } catch (e) {
    result.errors.push(`browser: ${e?.stack ?? e}`);
  }
}

// ── Teil 3: Abnahme-Shots (nur K4, --shots; braucht ?simBuild-Debug-Seam) ──
async function shotPart() {
  const { ensureBuild, startServer, loadPlaywright } = await import("./harness.mjs");
  ensureBuild();
  const { chromium } = await loadPlaywright();
  const srv = await startServer();
  const browser = await chromium.launch({
    args: ["--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows"],
  });
  const plan = [
    { name: "frost-640x360", build: "frost:8", res: "640", w: 640, h: 360 },
    { name: "frost-1280x720", build: "frost:8", res: "host", w: 1280, h: 720 },
    { name: "winter-aura-640x360", build: "eternal_winter:8", res: "640", w: 640, h: 360 },
    { name: "winter-aura-1280x720", build: "eternal_winter:8", res: "host", w: 1280, h: 720 },
  ];
  const shots = [];
  mkdirSync(join(REPO, "shots/abnahme"), { recursive: true });
  try {
    for (const p of plan) {
      const page = await browser.newPage({ viewport: { width: p.w, height: p.h }, deviceScaleFactor: 1 });
      await page.goto(`http://127.0.0.1:${srv.port}/?sim=bind&combat=player&res=${p.res}&simBuild=${p.build}`);
      await page.waitForTimeout(6000); // Wellen + Waffe im Bild
      const rel = `shots/abnahme/m11-winter-aura-${p.name}.png`;
      await page.screenshot({ path: join(REPO, rel) });
      shots.push(rel);
      log(`shot ${rel}`);
      await page.close();
    }
  } finally {
    await browser.close();
    srv.stop();
  }
  result.browser.shots = shots;
}

if (SHOTS && !SKIP_BROWSER) {
  try {
    await shotPart();
  } catch (e) {
    result.errors.push(`shots: ${e?.stack ?? e}`);
  }
}

result.pass =
  result.frost.pass
  && result.aura.pass
  && result.orbState.pass
  && result.errors.length === 0
  && (!result.browser.ran || (result.browser.errors.length === 0 && result.browser.rendererValid));

mkdirSync(resolve(OUT, ".."), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
console.log(`m11-winter-aura-probe [${TAG}] → ${OUT}`);
console.log(`PASS ${result.pass} (frost ${result.frost.pass} / aura ${result.aura.pass} / orb ${result.orbState.pass} / errors ${result.errors.length})`);
process.exitCode = result.pass ? 0 : 1;
