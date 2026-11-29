#!/usr/bin/env node
/**
 * Lane m11-ladezeit-geraet: Kaltstart-Probe auf Doms Redmi Pad (device-bridge).
 *
 *   node scripts/m11-ladezeit-probe.mjs --tag baseline
 *   node scripts/m11-ladezeit-probe.mjs --tag nachher
 *
 * Protocol (K1, 2026-11-29): Kaltstart App-Icon-Tap -> Titel interaktiv,
 * 3 Laeufe, Median + p95, Zeit je Stufe belegt. FROZEN nach Lehre 12:55
 * (wiederholtes Editieren am Messwerkzeug macht das Kriterium nicht
 * aussagekraeftig) — Stufen-Schnitt ist fix:
 *
 *   extern  launch (am start) ... WebView-JS-Start     -> app_overhead_ms
 *   intern  0 .. preloadStart                          -> schwarz_bis_vortext_ms
 *           preloadStart .. titleStart                 -> vortext_wav_ms  (Boot-Vor-Phase)
 *           titleStart/loadingStart .. loadingDone     -> ladescreen_ms   (Warmup-Tasks)
 *           loadingDone .. titleRendered               -> titel_start_ms
 *
 * titleInteractive = extern beobachteter Zeitpunkt, an dem die Probe
 * window.__bootTimings.titleRendered sieht (>= echt, Poll-Aufloesung).
 * Belege: ~/games/.evidence/m11-ladezeit-geraet/<tag>.json
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};

const BRIDGE = argOf("bridge", "http://172.17.0.1:5181");
const CDP = "http://172.17.0.1:9333";
const RUNS = Number(argOf("runs", "3"));
const TAG = argOf("tag", "baseline");
const OUT = argOf("out", join(process.env.HOME ?? "/home/ai", "games/.evidence/m11-ladezeit-geraet"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

// --- 0) Geraet frei? (Spieler-Sperre) --------------------------------------
const status = await (await fetch(`${BRIDGE}/status`)).json();
if (status.dom_playing) {
  console.error(`[probe] Geraet BESETZT (dom_playing=true, idle_s=${status.user_idle_s}) — keine Messung.`);
  process.exit(2);
}
console.log(`[probe] Geraet frei: ${status.model}, idle_s=${status.user_idle_s}, thermal=${JSON.stringify(status.thermal)}`);

// --- 1) Messstoss ----------------------------------------------------------
const runs = [];
for (let n = 1; n <= RUNS; n++) {
  const t0 = Date.now();
  const res = await fetch(`${BRIDGE}/launch?q=debug=1`, { method: "POST" });
  const launchBody = await res.text();
  if (!res.ok) {
    console.error(`[probe] /launch rc=${res.status}: ${launchBody}`);
    process.exit(2);
  }
  console.log(`[probe] Lauf ${n}/${RUNS}: launch ok (rc=${res.status})`);

  // attach: frische CDP-Verbindung je Lauf (Relaunch killt alte Verbindungen).
  let browser = null;
  let page = null;
  let attachMs = -1;
  for (let i = 0; i < 90; i++) {
    try {
      browser = await chromium.connectOverCDP(CDP, { timeout: 2000 });
      page = browser.contexts()[0]?.pages()?.[0] ?? null;
      // Nur frische Targets (nach unserem /launch) — das alte Target stirbt beim
      // Force-Stop und wirft sonst "page has been closed".
      let fresh = false;
      if (page) {
        try {
          fresh = await page.evaluate((t0) => performance.timeOrigin >= t0 - 1000, t0);
        } catch { fresh = false; }
      }
      if (page && fresh) { attachMs = Date.now() - t0; break; }
      await browser.close();
      browser = null;
    } catch { /* noch kein Target */ }
    await sleep(500);
  }
  if (!page) {
    console.error("[probe] CDP-Target nie erschienen (90 x 500 ms) — Lauf abgebrochen.");
    process.exit(3);
  }
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });

  // Titel interaktiv: erster gerendertes Titel-Frame (titleRendered gesetzt).
  let titleInteractiveMs = -1;
  try {
    await page.waitForFunction(
      () => Boolean(window.__bootTimings && window.__bootTimings.titleRendered),
      null,
      { timeout: 90000, polling: 250 },
    );
    titleInteractiveMs = Date.now() - t0;
  } catch (e) {
    console.error(`[probe] Lauf ${n}: Titel nie erreicht: ${e}`);
    process.exit(4);
  }

  const snap = await page.evaluate(() => {
    const t = window.__bootTimings ?? {};
    const tasks = (t.tasks ?? []).slice().sort((a, b) => b.ms - a.ms);
    const gl = document.createElement("canvas").getContext("webgl");
    let renderer = "unknown";
    if (gl) {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    }
    return {
      timings: t,
      scene: window.__lf ? window.__lf.state().scene : "kein __lf",
      textureCount: window.__game ? window.__game.textures.getTextureKeys().length : -1,
      renderer,
      dpr: window.devicePixelRatio,
      tasksTop: tasks.slice(0, 6),
      taskCount: (t.tasks ?? []).length,
      taskSumMs: (t.tasks ?? []).reduce((s, x) => s + x.ms, 0),
    };
  });

  // Adb-Screenshot (echter Screencap) nur zur Ablage des Pfads; CDP-Bild ist unzuverlaessig.
  let shot = null;
  try {
    const s = await (await fetch(`${BRIDGE}/screenshot`, { method: "POST" })).json();
    shot = s.path ?? JSON.stringify(s);
  } catch { shot = "screenshot fehlgeschlagen"; }

  const rt = snap.timings;
  const num = (x) => (typeof x === "number" ? x : -1);
  const stages = {
    app_overhead_ms: num(rt.preloadStart) >= 0 ? attachMs - num(rt.preloadStart) : -1, // rough, siehe Note
    js_bis_vortext_ms: num(rt.preloadStart),
    vortext_wav_ms: num(rt.titleStart) - num(rt.preloadStart),
    ladescreen_ms: num(rt.loadingDone) - num(rt.loadingStart),
    titel_start_ms: num(rt.titleRendered) - num(rt.loadingDone),
    intern_bis_titel_ms: num(rt.titleRendered),
  };
  runs.push({
    n,
    launchTs: new Date(t0).toISOString(),
    attachMs,
    titleInteractiveMs,
    launchRc: res.status,
    stages,
    timings: rt,
    scene: snap.scene,
    textureCount: snap.textureCount,
    renderer: snap.renderer,
    dpr: snap.dpr,
    taskCount: snap.taskCount,
    taskSumMs: Math.round(snap.taskSumMs),
    tasksTop: snap.tasksTop,
    errors,
    adbShot: shot,
  });
  console.log(`[probe] Lauf ${n}: attach ${attachMs} ms | titel interaktiv ${titleInteractiveMs} ms | ladescreen ${stages.ladescreen_ms} ms | vortext ${stages.vortext_wav_ms} ms | renderer=${snap.renderer}`);
  await browser.close();
  await sleep(2000);
}

// --- 2) Zusammenfassung (Median, p95 = max bei n=3) ------------------------
const total = runs.map((r) => r.titleInteractiveMs).sort((a, b) => a - b);
const median = total.length % 2 ? total[(total.length - 1) / 2] : Math.round((total[total.length / 2 - 1] + total[total.length / 2]) / 2);
const stageKeys = Object.keys(runs[0].stages);
const stageSummary = {};
for (const k of stageKeys) {
  const v = runs.map((r) => r.stages[k]).sort((a, b) => a - b);
  stageSummary[k] = { median: v[Math.floor((v.length - 1) / 2)], max: v[v.length - 1] };
}

const report = {
  tag: TAG,
  ts: new Date().toISOString(),
  bridge: BRIDGE,
  cdp: CDP,
  device: { model: status.model, android: status.android, soc: status.soc, thermal: status.thermal },
  protocol: "K1 frozen 2026-11-29: launch -> CDP-attach -> titleRendered; Stufen wie im Header.",
  runs,
  summary: {
    total_median_ms: median,
    total_p95_ms: total[total.length - 1],
    total_runs_ms: total,
    stages: stageSummary,
    js_errors_total: runs.reduce((s, r) => s + r.errors.length, 0),
  },
};

const outPath = join(OUT, `${TAG}.json`);
writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(`[probe] Bericht: ${outPath}`);
console.log(`[probe] TOTAL median ${median} ms, p95 ${total[total.length - 1]} ms | Ziel < 15000 ms`);
for (const [k, v] of Object.entries(stageSummary)) console.log(`[probe]   ${k}: median ${v.median} ms, max ${v.max} ms`);
