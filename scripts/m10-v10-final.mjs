// M10-v10-Endabnahme-Lauf (Lane m10-v10-final-run, K1): 30-min-Echtzeitlauf
// am Gerät (Redmi Pad Pro) mit den Toren aus dem Lane-Briefing:
//   - 6/6 Bosse bei 300/600/900/1200/1500/1800 s (±2 s), besiegt
//   - 6/6 Truhen
//   - Sieg mit resultReason=dawn
//   - 0 JS-Fehler
//   - FPS >= 60 (10-s-Fenster, natürliche Director-Dichte, kein Top-up)
//   - gfxinfo janky < 10 % (Differenz je Fenster, Muster m10-janky-remeasure.mjs)
//   - Heap-Tor = retained Heap über Szenen-Teardown: endMB nach Results + GC
//     vs. startMB nach Boot + GC, strikt <= +15 %, 2 Läufe
//     (Verfahrensanmerkung K4 aus docs/lanes/m10-inrun-tor-sweep.md: das In-run-
//     Feld Minute 1 -> 29 ist instabil (GC-Sägezahn) und wird NUR als
//     gekennzeichnete Beobachtung geführt, nie als Tor.)
//   - WebGL-Renderer-String (kein SwiftShader/llvmpipe -> INVALID)
//
//   node scripts/m10-v10-final.mjs --out <pfad.json> [--shots <dir>] \
//     [--runs 2] [--minutes 30] [--host] [--m25] [--windows 6]
//
// --host: Gegenprobe auf dem Host-Harness (lokaler Server, iGPU) statt Gerät.
// --m25:  verkürztes Fenster (skipTo 1490, Minute-25-Dichte) statt Volllauf —
//         nur für die Host-Gegenprobe (K3), nie als Ersatz für den Gerätelauf.
// Nur Messung: keine Änderungen an src/** oder tests/**.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { getRendererString, rendererValid } from "./lf-renderer.mjs";

const BRIDGE = "http://172.17.0.1:5181";
const CDP = "http://172.17.0.1:9333";
const TELEMETRY = "http://10.10.50.185:5180/latest";

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : def;
};
const outPath = arg("out", null);
const shotsDir = arg("shots", null);
const runs = Number(arg("runs", "2"));
const minutes = Number(arg("minutes", "30"));
const host = argv.includes("--host");
const m25 = argv.includes("--m25");
const windows = Number(arg("windows", "6"));
const WINDOW_SECS = 10;
const EVOLUTIONS = ["phoenix", "wrath_pendulum", "eternal_winter", "thorn_storm", "thunder_seal", "soul_beacon"];
const PASSIVES = ["heart", "boots", "tome", "charm", "whetstone", "hourglass"];
const BOSS_SECONDS = [300, 600, 900, 1200, 1500, 1800];
const BOSS_NAMES = ["Moorkönigin", "Knochenfürst", "Der Fahle Hirte", "Glockenturm-Golem", "Hexenzirkel", "Der Hohle König"];
const HEAP_TARGET_PCT = 15;
const FPS_TARGET = 60;
const JANKY_TARGET_PCT = 10;
const CHEST_TARGET = 6;
const BOSS_TOLERANCE_S = 2;
const SCREENSHOT_MINUTES = [5, 15, 25];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let aborted = null;

const bridgeFetch = async (path, init) => {
  const res = await fetch(`${BRIDGE}${path}`, init);
  if (res.status === 409) throw new Error("DOM_SPIELT: Gerät belegt (HTTP 409) — Messung abgebrochen, NICHT wiederholt");
  return res;
};
const deviceStatus = async () => {
  try {
    const j = await (await bridgeFetch("/status")).json();
    return { ...j, t: Date.now() };
  } catch (e) {
    if (String(e).startsWith("DOM_SPIELT")) throw e;
    return { error: String(e), t: Date.now() };
  }
};
const gfxinfo = async () => {
  const t = await (await bridgeFetch("/gfxinfo")).text();
  const num = (re) => {
    const m = t.match(re);
    return m ? Number(m[1]) : null;
  };
  return { totalFrames: num(/Total frames rendered: (\d+)/), jankyFrames: num(/Janky frames: (\d+)/) };
};

// --- CDP / Browser -------------------------------------------------------------
const { loadPlaywright } = await import("./harness.mjs");
const { chromium } = await loadPlaywright();
let browser = null;
let page = null;
let cdp = null;
const errors = [];

const connectDevice = async () => {
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    try {
      const list = await (await fetch(`${CDP}/json/list`)).json();
      ready = Array.isArray(list) && list.some((p) => (p.url || "").includes("index.html"));
    } catch { /* CDP noch nicht bereit */ }
    if (!ready) {
      await bridgeFetch("/launch?q=debug=1", { method: "POST" }).catch(() => {});
      await sleep(2000);
    }
  }
  if (!ready) throw new Error("CDP: keine Game-Page nach ~120 s");
  browser = await chromium.connectOverCDP(CDP);
  page = browser.contexts()[0].pages()[0];
};

const attachPage = (p) => {
  page = p;
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
};

// retained Heap nach erzwungenem GC (kleinster von 3 Messwerten), nur CDP-Wert —
// performance.memory ist im WebView nicht zuverlässig.
const heapAt = async () => {
  if (!cdp) {
    cdp = await page.context().newCDPSession(page);
    await cdp.send("HeapProfiler.enable");
  }
  let best = null;
  for (let i = 0; i < 3; i++) {
    await cdp.send("HeapProfiler.collectGarbage");
    const usage = await cdp.send("Runtime.getHeapUsage");
    const mb = Math.round((usage.usedSize / 1048576) * 10) / 10;
    if (best === null || mb < best) best = mb;
  }
  return best;
};

const reloadToTitle = async () => {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (!page) { await connectDevice(); attachPage(page); }
      await page.reload({ waitUntil: "load" });
      await page.waitForFunction(() => window.__lf && window.__lf.state().scene === "title", null, { timeout: 30000 });
      return;
    } catch (e) {
      const msg = String(e);
      if (msg.includes("Target page, context or browser has been closed") || msg.includes("Target closed")) {
        try { await browser?.close(); } catch { /* schon tot */ }
        browser = null; page = null; cdp = null;
        await sleep(2000);
        await connectDevice();
        attachPage(page);
        continue;
      }
      throw e;
    }
  }
  throw new Error("reloadToTitle: 3 Versuche fehlgeschlagen");
};

const setupRun = async () => {
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__lf && window.__lf.state().scene === "charselect", null, { timeout: 10000 });
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__lf && window.__lf.state().scene === "run", null, { timeout: 10000 });
  await page.evaluate(({ evolutions, passives, skip }) => {
    window.__lf.god(true);
    window.__lf.setSuppressLevelUps(true);
    window.__lf.autoPlay(true);
    for (const id of evolutions) window.__lf.addWeapon(id, 8);
    for (const id of passives) window.__lf.addPassive(id, 5);
    if (skip) window.__lf.skipTo(1490);
    window.__lf.setTimeScale(1);
  }, { evolutions: EVOLUTIONS, passives: PASSIVES, skip: m25 });
  if (m25) await sleep(6000); // Director/Top-up nach skipTo stabilisieren
};

const shot = async (name) => {
  if (!shotsDir) return null;
  mkdirSync(shotsDir, { recursive: true });
  const path = `${shotsDir}/${name}.png`;
  await page.screenshot({ path });
  return path;
};

// 10-s-Fenster: rAF-Framezeiten + gfxinfo-Diff drumherum (Gerät), natürliche Dichte.
const windowMeasure = async (label) => {
  const before = host ? null : await gfxinfo();
  const statsBefore = await page.evaluate(() => window.__lf.stats());
  const raf = await page.evaluate(async ({ seconds }) => {
    const start = performance.now();
    let frames = 0;
    let last = start;
    let worst = 0;
    const dts = [];
    const enemies = [];
    let abortedWin = false;
    await new Promise((resolve) => {
      const stats = () => { try { return window.__lf.stats(); } catch { return null; } };
      const tick = (now) => {
        const dt = now - last;
        if (frames > 0) { worst = Math.max(worst, dt); dts.push(dt); }
        last = now;
        frames++;
        if (stats() === null || window.__lf?.state?.()?.scene !== "run") { abortedWin = true; resolve(); return; }
        enemies.push(stats().enemies);
        if (now - start >= seconds * 1000) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const elapsed = performance.now() - start;
    const sorted = [...dts].sort((a, b) => a - b);
    const pct = (q) => sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] * 100) / 100 : null;
    return {
      fps: Math.round((frames / (elapsed / 1000)) * 10) / 10,
      frames,
      worstFrameMs: Math.round(worst * 10) / 10,
      avgEnemies: enemies.length ? Math.round(enemies.reduce((a, b) => a + b, 0) / enemies.length) : null,
      p50: pct(0.5), p90: pct(0.9), p95: pct(0.95), p99: pct(0.99),
      aborted: abortedWin,
    };
  }, { seconds: WINDOW_SECS });
  const after = host ? null : await gfxinfo();
  const statsAfter = await page.evaluate(() => window.__lf.stats());
  const dFrames = after && before ? after.totalFrames - before.totalFrames : null;
  const dJanky = after && before ? after.jankyFrames - before.jankyFrames : null;
  return {
    label,
    window: raf,
    statsBefore,
    statsAfter,
    gfxinfo: dFrames === null ? null : {
      diffFrames: dFrames,
      diffJanky: dJanky,
      jankyPct: dFrames > 0 ? Math.round((dJanky / dFrames) * 10000) / 100 : null,
    },
  };
};

// --- Tore (rein) ----------------------------------------------------------------
const evaluateRunGates = (run) => {
  const bossReport = BOSS_SECONDS.map((expected, i) => {
    const spawn = (run.final?.bossesSpawned ?? []).find((b) => b && b.index === i) ?? null;
    const actual = spawn && Number.isFinite(spawn.at) ? spawn.at : null;
    return { index: i, name: BOSS_NAMES[i] ?? `boss${i}`, expectedSecond: expected, actualSecond: actual, ok: actual !== null && Math.abs(actual - expected) <= BOSS_TOLERANCE_S };
  });
  const defeated = Number(run.final?.bossesDefeated ?? 0);
  const chests = Number(run.final?.chestsDropped ?? 0);
  const reason = run.resultReason;
  const delta = run.heap.startMB > 0 && run.heap.endMB > 0
    ? Math.round(((run.heap.endMB - run.heap.startMB) / run.heap.startMB) * 1000) / 10
    : null;
  const gates = [
    { gate: "bosses-6-timing", ok: bossReport.every((b) => b.ok), actual: bossReport.map((b) => b.actualSecond), target: `${BOSS_SECONDS.join("/")} s ±${BOSS_TOLERANCE_S} s` },
    { gate: "bosses-defeated", ok: defeated >= 6, actual: defeated, target: ">= 6" },
    { gate: "chests-6", ok: chests >= CHEST_TARGET, actual: chests, target: `>= ${CHEST_TARGET}` },
    { gate: "victory-dawn", ok: reason === "dawn", actual: reason, target: "dawn" },
    { gate: "js-errors-0", ok: run.jsErrors.total === 0, actual: run.jsErrors.total, target: 0, detail: run.jsErrors.unique.length ? `Hauptmeldungen: ${run.jsErrors.unique.slice(0, 2).map((u) => `${u.count}x "${u.message}"`).join(", ")}` : undefined },
    { gate: "fps-avg", ok: run.fpsAvg !== null && run.fpsAvg >= FPS_TARGET, actual: run.fpsAvg, target: `>= ${FPS_TARGET}` },
    { gate: "gfxinfo-janky", ok: run.jankyPct !== null && run.jankyPct < JANKY_TARGET_PCT, actual: run.jankyPct, target: `< ${JANKY_TARGET_PCT} %`, note: host ? "Host: gfxinfo nicht verfügbar (Android dumpsys) — Tor nur im Gerätelauf bewertet" : undefined },
    { gate: "heap-retained-teardown", ok: run.resultsReached && delta !== null && delta <= HEAP_TARGET_PCT, actual: delta, target: `strikt <= +${HEAP_TARGET_PCT} % (endMB nach Results+GC vs. startMB nach Boot+GC)`, observation: run.heapInrun, note: run.resultsReached ? undefined : "Results-Szene nicht erreicht — Szenen-Teardown nicht passiert, Tor nicht bewertbar" },
  ];
  return { gates, failures: gates.filter((g) => !g.ok).map((g) => g.gate), passed: gates.every((g) => g.ok) };
};

// --- Hauptlauf -------------------------------------------------------------------
const statusStart = host ? null : await deviceStatus();
if (statusStart?.dom_playing) {
  aborted = { reason: "DOM_SPIELT (status.dom_playing) vor Messbeginn — Start verschoben, nicht gemessen", at: Date.now() };
  console.error(aborted.reason);
  if (outPath) {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify({ gate: "v10-Endabnahme", aborted, statusStart }, null, 1));
  }
  process.exit(3);
}

let server = null;
if (host) {
  const { ensureBuild, startServer } = await import("./harness.mjs");
  ensureBuild();
  server = await startServer();
  const b = await chromium.launch({ args: ["--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--enable-precise-memory-info", "--js-flags=--expose-gc", "--autoplay-policy=no-user-gesture-required"] });
  browser = b;
  const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  attachPage(p);
  await p.goto(`http://127.0.0.1:${server.port}/?debug=1`);
  await page.waitForFunction(() => window.__lf && window.__lf.state().scene === "title", null, { timeout: 30000 });
} else {
  await connectDevice();
  attachPage(page);
}

const renderer = await getRendererString(page);
const rendererOk = rendererValid(renderer);
if (!rendererOk) throw new Error(`INVALID_RENDERER: "${renderer}" — Beleg ohne echten GPU-Renderer ungültig (Mess-Sperren-Regel 6)`);
const telemetry = host ? null : await fetch(TELEMETRY).then((r) => r.json()).catch(() => null);
const latestDevice = Array.isArray(telemetry) ? telemetry.find((s) => String(s.renderer || "").includes("Adreno")) : null;
const deviceInfo = host ? null : await page.evaluate(() => ({
  dpr: window.devicePixelRatio,
  screen: `${screen.width}x${screen.height}`,
  ua: navigator.userAgent,
}));

const runResults = [];
for (let r = 1; r <= (m25 ? 1 : runs); r++) {
  const label = m25 ? "host-m25" : `run${r}`;
  console.log(`=== ${label} ===`);
  if (!host || r === 1 || true) {
    // Boot: frischer Laden (device: reload; host: nur Lauf 1 frisch, danach Neustart des Runs).
    if (!host) await reloadToTitle();
  }
  const heapStart = await heapAt();
  await setupRun();
  // Sim-Zeit hinkt der Wandzeit hinterher (dt-Klemmung bei ~59-60 FPS, Recoveries):
  // bis zu 8 Extra-Minuten laufen lassen, bis das Run-Ende (Results) erreicht ist.
  const N = m25 ? windows : minutes * 6 + 48;
  const samples = [];
  const statusPolls = [];
  let chestShot = null;
  let prevChests = 0;
  let heapMinute1 = null;
  let heapMinute29 = null;
  let final = null;
  let resultReason = null;
  let recoveries = 0;
  const startedAt = Date.now();
  for (let w = 0; w < N; w++) {
    let win = null;
    for (let attempt = 0; attempt < 3 && !win; attempt++) {
      try {
        win = await windowMeasure(`w${w}`);
      } catch (e) {
        if (String(e).startsWith("DOM_SPIELT")) throw e;
        recoveries++;
        console.log(`  w${w} evaluate fehlgeschlagen (${String(e).slice(0, 80)}) -> Recovery #${recoveries}`);
        try { await browser?.close(); } catch { /* schon tot */ }
        browser = null; page = null; cdp = null;
        await sleep(2000);
        await connectDevice();
        attachPage(page);
        await reloadToTitle();
        await setupRun();
      }
    }
    if (!win) { console.log(`  w${w} endgültig fehlgeschlagen`); break; }
    samples.push({ window: w, elapsedMin: Math.round((w * WINDOW_SECS) / 60 * 10) / 10, ...win, stats: { time: win.statsAfter?.time ?? null, bossesSpawned: win.statsAfter?.bossesSpawned ?? [], bossesDefeated: win.statsAfter?.bossesDefeated ?? 0, chestsDropped: win.statsAfter?.chestsDropped ?? 0, dawn: win.statsAfter?.dawn ?? false, kills: win.statsAfter?.kills ?? null, level: win.statsAfter?.level ?? null } });
    const s = win.statsAfter;
    console.log(`w${w} (${samples[samples.length - 1].elapsedMin} min): fps=${win.window.fps} janky=${win.gfxinfo?.jankyPct ?? "n/a"}% p95=${win.window.p95}ms enemies=${win.window.avgEnemies} bosses=${(s?.bossesSpawned ?? []).length} chests=${s?.chestsDropped}${win.window.aborted ? " ABORTED(run-end)" : ""}`);

    // Beobachtungsfeld (KEIN Tor, Befund B2 Nachabnahme G): Heap Minute 1 -> 29.
    if (s?.time >= 60 && heapMinute1 === null) heapMinute1 = await heapAt();
    if (s?.time >= 29 * 60 && heapMinute29 === null) heapMinute29 = await heapAt();

    // Abnahme-Screenshots: Minute 5/15/25 + erste Truhe.
    const elMin = (Date.now() - startedAt) / 60000;
    if (SCREENSHOT_MINUTES.some((m) => Math.abs(elMin - m) < WINDOW_SECS / 120) && !m25) {
      const p = await shot(`${host ? "host" : "m10-v10-final"}-${label}-min${String(Math.round(elMin)).padStart(2, "0")}`);
      if (p) console.log(`  screenshot -> ${p}`);
    }
    if (s?.chestsDropped > prevChests && chestShot === null && !m25) {
      chestShot = await shot(`${host ? "host" : "m10-v10-final"}-${label}-chest`);
      if (chestShot) console.log(`  screenshot (Truhe) -> ${chestShot}`);
    }
    prevChests = s?.chestsDropped ?? prevChests;

    if (win.window.aborted) {
      // Run-Ende (Morgendämmerung Minute 30): Results abwarten, Endzustand lesen.
      await sleep(3000);
      resultReason = await page.evaluate(() => {
        try { return window.__game.scene.getScene("results").result?.reason ?? null; } catch { return null; }
      });
      final = await page.evaluate(() => window.__lf.finalState());
      const p = await shot(`${host ? "host" : "m10-v10-final"}-${label}-result`);
      if (p) console.log(`  screenshot (Ergebnis) -> ${p}`);
      break;
    }
    if (!host && w % 6 === 5) {
      const st = await deviceStatus();
      if (st.dom_playing) {
        aborted = { reason: "DOM_SPIELT mitten im Lauf — Lauf abgebrochen, Teilergebnis gespeichert", at: Date.now() };
        console.error(aborted.reason);
        break;
      }
      statusPolls.push({ afterWindow: w, t: st.t, thermal: st.thermal, battery: st.battery, domPlaying: st.dom_playing });
      console.log(`  status: ${(st.thermal || []).join(" ")} | ${(st.battery || []).join(" ")}`);
    }
  }
  // Results-Szene abwarten (bis zu 8 min), wenn der Sim-Endpunkt beim Fensterende noch nicht da war.
  let resultsReached = false;
  const sceneOf = () => page.evaluate(() => window.__lf?.state?.()?.scene ?? "unknown");
  for (let i = 0; i < 48 && !resultsReached; i++) {
    if ((await sceneOf()) === "results") { resultsReached = true; break; }
    await sleep(10000);
  }
  if (resultsReached) {
    resultReason = await page.evaluate(() => {
      try { return window.__game.scene.getScene("results").result?.reason ?? null; } catch { return null; }
    });
    final = await page.evaluate(() => window.__lf.finalState());
    const p = await shot(`${host ? "host" : "m10-v10-final"}-${label}-result`);
    if (p) console.log(`  screenshot (Ergebnis) -> ${p}`);
  }
  const endScene = await sceneOf().catch(() => "unknown");
  // retained Heap NACH Szenen-Teardown (Results + GC) — Tor-Definition.
  const heapEnd = await heapAt();
  // Letzter bekannter Run-Zustand als Fallback (finalState existiert erst nach endRun).
  const lastStats = samples.length ? samples[samples.length - 1].stats : null;
  if (!final && lastStats) {
    final = {
      bossesSpawned: lastStats.bossesSpawned ?? [],
      bossesDefeated: lastStats.bossesDefeated ?? 0,
      chestsDropped: lastStats.chestsDropped ?? 0,
      dawn: lastStats.dawn ?? false,
      time: lastStats.time ?? null,
      kills: lastStats.kills ?? null,
      level: lastStats.level ?? null,
    };
  }
  const fpsVals = samples.map((x) => x.window.fps).filter((v) => Number.isFinite(v));
  const jankyFramesAgg = samples.reduce((a, x) => a + (x.gfxinfo?.diffJanky ?? 0), 0);
  const jankyTotalAgg = samples.reduce((a, x) => a + (x.gfxinfo?.diffFrames ?? 0), 0);
  if (!final) final = await page.evaluate(() => { try { return window.__lf.finalState(); } catch { return null; } }).catch(() => null);
  // JS-Fehler dedupliziert (849x derselbe Text would bloat the JSON) — Summe + eindeutige Meldungen.
  const errCounts = {};
  for (const e of errors) errCounts[e] = (errCounts[e] ?? 0) + 1;
  const jsErrorSummary = {
    total: errors.length,
    unique: Object.entries(errCounts).map(([message, count]) => ({ message, count })).sort((a, b) => b.count - a.count),
  };
  const run = {
    label,
    startMB: heapStart,
    endMB: heapEnd,
    heap: { startMB: heapStart, endMB: heapEnd },
    resultsReached,
    endScene,
    heapInrun: { minute1MB: heapMinute1, minute29MB: heapMinute29, note: "Beobachtung (instabil, GC-Sägezahn) — NICHT als Tor (Befund B2 Nachabnahme G / m10-inrun-tor-sweep)" },
    final: final ? { bossesSpawned: final.bossesSpawned, bossesDefeated: final.bossesDefeated, chestsDropped: final.chestsDropped, dawn: final.dawn, time: final.time, kills: final.kills, level: final.level } : null,
    resultReason,
    fpsAvg: fpsVals.length ? Math.round((fpsVals.reduce((a, b) => a + b, 0) / fpsVals.length) * 10) / 10 : null,
    fpsMin: fpsVals.length ? Math.min(...fpsVals) : null,
    p95RafMax: samples.length ? Math.max(...samples.map((x) => x.window.p95)) : null,
    jankyPct: jankyTotalAgg > 0 ? Math.round((jankyFramesAgg / jankyTotalAgg) * 10000) / 100 : null,
    jankyFrames: jankyFramesAgg,
    jankyTotalFrames: jankyTotalAgg,
    jsErrors: jsErrorSummary,
    recoveries,
    chestShot,
    statusPolls,
    samples,
  };
  run.gates = evaluateRunGates(run);
  run.passed = run.gates.passed;
  runResults.push(run);
  console.log(`${label}: fpsAvg=${run.fpsAvg} janky=${run.jankyPct}% heap ${heapStart} -> ${heapEnd} MB result=${resultReason} passed=${run.passed} failures=${run.gates.failures.join(",") || "—"}`);
  if (aborted) break;
  if (host) {
    // Host: nächster Lauf = Reload (frischer Boot für den Heap-Tor-Vergleich).
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => window.__lf && window.__lf.state().scene === "title", null, { timeout: 30000 });
  }
}

const aggregate = {
  gate: "v10-Endabnahme-Lauf (K1-K4 Lane m10-v10-final-run): 6/6 Bosse ±2 s, 6/6 Truhen, Sieg dawn, 0 JS-Fehler, FPS >= 60, gfxinfo janky < 10 %, Heap-Tor retained über Szenen-Teardown strikt <= +15 % (2 Läufe); In-run-Heap nur Beobachtung",
  mode: { host, m25, runsRequested: m25 ? 1 : runs, minutes, windowSecs: WINDOW_SECS },
  renderer,
  rendererValid: rendererOk,
  device: host ? { note: "Host-Harness (iGPU)" } : { ...deviceInfo, bridgeStatusStart: statusStart, buildFromTelemetry: latestDevice ? { build: latestDevice.build, renderer: latestDevice.renderer } : null, versionNameNote: "versionName via Bridge nicht abfragbar (kein shell-Endpoint); Build-Zuordnung über Telemetrie-Build-ID" },
  heapTargetNote: "Heap-Tor = retained Heap über Szenen-Teardown (endMB nach Results + GC vs. startMB nach Boot + GC, strikt <= +15 %, 2 Läufe) — Verfahrensanmerkung K4 aus docs/lanes/m10-inrun-tor-sweep.md",
  runs: runResults.map(({ samples, statusPolls, ...rest }) => rest),
  samples: runResults.flatMap((r) => r.samples.map(({ statsBefore, statsAfter, ...s }) => ({ run: r.label, ...s }))),
  statusPolls: runResults.flatMap((r) => (r.statusPolls ?? []).map((p) => ({ run: r.label, ...p }))),
  jsErrors: (() => { const c = {}; for (const e of errors) c[e] = (c[e] ?? 0) + 1; return { total: errors.length, unique: Object.entries(c).map(([message, count]) => ({ message, count })).sort((a, b) => b.count - a.count) }; })(),
  aborted,
  passed: !aborted && rendererOk && runResults.length > 0 && runResults.every((r) => r.passed),
  failures: [...new Set(runResults.flatMap((r) => r.gates.failures))],
};
console.log(JSON.stringify({ passed: aggregate.passed, failures: aggregate.failures, runs: runResults.map((r) => ({ label: r.label, fpsAvg: r.fpsAvg, jankyPct: r.jankyPct, heap: r.heap, resultReason: r.resultReason, failures: r.gates.failures })) }, null, 1));
if (outPath) {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(aggregate, null, 1));
  console.log("JSON ->", outPath);
}
await browser?.close().catch(() => {});
await server?.stop();
process.exit(aborted ? 3 : aggregate.passed ? 0 : 1);
