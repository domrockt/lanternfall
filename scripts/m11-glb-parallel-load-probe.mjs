// Lane m11-render3d-glb-parallel-load (K1/K4): Kaltstart-Ladezeit messen (NUR-MESS).
//
//   node scripts/m11-glb-parallel-load-probe.mjs --out <pfad.json> [--starts 3] [--host]
//
// --host: dist/ statisch serve + Chromium iGPU (Muster K1/K4 m11-render3d-ladezeit-v2)
// ohne --host: Gerät über device-bridge (Spieler-Sperre wird respektiert).
//
// 3 Kaltstarts der aktuellen APK über die device-bridge (172.17.0.1:5181):
// POST /launch?path=render3d/index.html&sim=bind = force-stop + Start, dann
// CDP (172.17.0.1:9333) verbinden und messen.
//
// Definition „Spiel bereit“ (BEIDE Marken werden gemessen):
//  - readyRendererMs: window.__lf3d existiert (Entry-Boot abgeschlossen),
//  - readyAssetsMs:   zusätzlich props.ready UND bosses.ready() settled
//                     (alle sichtbaren Assets: Props-GLBs, Boss-Atlanten).
// Lade-Posten: Resource-Timing der Seite (performance.getEntriesByType("resource")),
// Top-3 je Start nach Dauer + Summen je Kategorie (glb/png/ktx2/json/js/other).
//
// Muster: scripts/m10-apk-splash.mjs (Warm-up-Shot gegen kalte Bridge-Pipeline),
// scripts/m11-proto-device.mjs (CDP-Warteschleife, Renderer-Pflicht).
// Kein flock (keine FPS/Echtzeit-Messung). Spieler-Sperre: bei 409 EIN Retry
// je Start (Regel m10-apk-splash-window-beleg), kein sleep-Polling.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const BRIDGE = "http://172.17.0.1:5181";
const CDP = "http://172.17.0.1:9333";

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const HOST_MODE = argv.includes("--host");
const outPath = opt("out");
const STARTS = Number(opt("starts", "3"));
if (!outPath) { console.error("usage: node scripts/m11-glb-parallel-load-probe.mjs --out <pfad.json> [--starts 3] [--host]"); process.exit(2); }
mkdirSync(dirname(outPath), { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const status = async () => (await (await fetch(`${BRIDGE}/status`)).json());

// ── Host-Modus (K4 Host-iGPU-Smoke + K1-Ergänzung): dist/ statisch serve,
//    Chromium mit Intel-iGPU (--use-angle=gles-egl, Stolperfallen 27.11.),
//    Kaltladezeit / goto -> __lf3d -> Assets settled. KEINE device-bridge.
async function runHost(outPath) {
  const DIST = resolve("dist");
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build'.`);
    process.exit(1);
  }
  const port = 6520 + Math.floor(Math.random() * 200);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  const { loadPlaywright } = await import("./harness.mjs");
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });
  const manifest = {
    lane: "m11-render3d-glb-parallel-load",
    mode: "host-iGPU",
    base,
    entry: "render3d/index.html?sim=bind&res=host",
    readyDefinition: "readyRendererMs = window.__lf3d; readyAssetsMs = + props.ready + bosses.ready settled",
    starts: [],
  };
  for (let n = 1; n <= STARTS; n++) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const run = { n, jsErrors: [] };
    page.on("pageerror", (e) => run.jsErrors.push(`pageerror: ${String(e).slice(0, 200)}`));
    page.on("console", (m) => { if (m.type() === "error") run.jsErrors.push(`console: ${m.text().slice(0, 200)}`); });
    const t0 = Date.now();
    await page.goto(`${base}/render3d/index.html?sim=bind&res=host`, { waitUntil: "load", timeout: 60_000 });
    await page.waitForFunction(() => !!window.__lf3d, null, { timeout: 60_000 });
    run.readyRendererMs = Date.now() - t0;
    await page.waitForFunction(async () => {
      const w = window.__lf3d;
      if (!w) return false;
      const settled = async (p) => { if (!p) return true; try { await p; } catch { /* failed = settled */ } return true; };
      return (await settled(w.propsReady)) && (await settled(w.bosses?.ready?.()));
    }, null, { timeout: 120_000 });
    run.readyAssetsMs = Date.now() - t0;
    await sleep(1000);
    run.resources = await page.evaluate(() => {
      const classify = (name) => {
        const u = name.split("?")[0];
        if (u.endsWith(".glb")) return "props-glb";
        if (u.endsWith(".ktx2")) return "ktx2-textur";
        if (u.includes("/v2/bosses/") && u.endsWith(".png")) return "boss-atlas";
        if (u.endsWith(".png")) return "atlas-png";
        if (u.endsWith(".json")) return "json";
        if (u.endsWith(".js") || u.endsWith(".mjs")) return "js";
        if (u.endsWith(".wasm")) return "wasm";
        if (u.endsWith(".css")) return "css";
        return "other";
      };
      const entries = performance.getEntriesByType("resource").map((r) => ({
        name: r.name.split("/").pop().slice(0, 80),
        durationMs: Math.round(r.duration * 10) / 10,
        bytes: r.decodedBodySize ?? r.transferSize ?? null,
      }));
      const byCategory = {};
      for (const e of entries) {
        const cat = classify(e.name);
        byCategory[cat] ??= { count: 0, totalDurationMs: 0, totalBytes: 0 };
        byCategory[cat].count++;
        byCategory[cat].totalDurationMs += e.durationMs;
        byCategory[cat].totalBytes += e.bytes ?? 0;
      }
      for (const k of Object.keys(byCategory)) {
        byCategory[k].totalDurationMs = Math.round(byCategory[k].totalDurationMs * 10) / 10;
        byCategory[k].totalBytes = Math.round(byCategory[k].totalBytes);
      }
      return { count: entries.length, byCategory, top3ByDuration: [...entries].sort((a, b) => b.durationMs - a.durationMs).slice(0, 3) };
    });
    run.renderer = await page.evaluate(() => window.__lf3d.rendererString);
    run.jsErrors = run.jsErrors.slice(0, 10);
    manifest.starts.push(run);
    console.log(`[host ${n}] renderer=${run.readyRendererMs}ms assets=${run.readyAssetsMs}ms res=${run.resources.count} errs=${run.jsErrors.length} gpu=${run.renderer.slice(0, 40)}`);
    await ctx.close();
  }
  await browser.close();
  server.kill();
  manifest.generatedAt = new Date().toISOString();
  writeFileSync(outPath, JSON.stringify(manifest, null, 2));
  console.log(`done ${outPath} (host)`);
}

function classifyResource(name) {
  const u = name.split("?")[0];
  if (u.endsWith(".glb")) return "props-glb";
  if (u.endsWith(".ktx2")) return "ktx2-textur";
  if (u.includes("/v2/bosses/") && u.endsWith(".png")) return "boss-atlas";
  if (u.endsWith(".png")) return "atlas-png";
  if (u.endsWith(".json")) return "json";
  if (u.endsWith(".js") || u.endsWith(".mjs")) return "js";
  if (u.endsWith(".wasm")) return "wasm";
  if (u.endsWith(".css")) return "css";
  return "other";
}

const manifest = {
  lane: "m11-render3d-glb-parallel-load",
  bridge: BRIDGE,
  cdp: CDP,
  entry: "render3d/index.html?sim=bind (echte Sim-Kette, Seed 90210)",
  readyDefinition:
    "readyRendererMs = window.__lf3d vorhanden; readyAssetsMs = zusaetzlich props.ready + bosses.ready settled (alle sichtbaren Assets)",
  starts: [],
};
let blockedAll = true;

if (HOST_MODE) { await runHost(outPath); process.exit(0); }


for (let n = 1; n <= STARTS; n++) {
  const run = { n, blocked: null, launch: null, pageUrl: null, jsErrors: [], renderer: null };
  const st = await status().catch((e) => { throw new Error(`/status fail: ${e}`); });
  run.domPlayingBefore = st.dom_playing;
  run.userIdleS = st.user_idle_s;
  if (st.dom_playing) {
    run.blocked = "DOM_SPIELT (dom_playing true vor Start) — kein Launch versucht";
    manifest.starts.push(run);
    console.error(`[start ${n}] ${run.blocked}`);
    continue;
  }
  blockedAll = false;

  // Gerät wecken (Skill device-probe-messung: /launch weckt selbst, /wake explizit)
  try { await fetch(`${BRIDGE}/wake`, { method: "POST" }).catch(() => {}); } catch { /* egal */ }

  // Warm-up: erste /screenshot-Abfrage nach Launch dauert ~4,5 s kalte Pipeline
  // (m10-apk-splash-Befund) — Wegwerf-Shot vorher.
  try { await (await fetch(`${BRIDGE}/screenshot`, { method: "POST" })).json(); } catch { /* egal */ }

  const t0 = Date.now();
  // q= wird von der Bridge als lfquery an die Seite weitergereicht (empirisch
  // belegt 29.11.: /launch?path=render3d/index.html&q=sim=bind -> Page-URL
  // .../render3d/index.html?sim=bind). Direkte sim= ohne q= kommt NICHT an.
  const lr = await fetch(`${BRIDGE}/launch?path=render3d/index.html&q=sim=bind`, { method: "POST" });
  run.launch = { status: lr.status, body: (await lr.text()).slice(0, 200) };
  if (lr.status === 423) {
    // PIN-/Spieler-Sperre (Skill device-probe-messung): NICHT umgehen, kein Retry
    run.blocked = "423 PIN-/Spieler-Sperre — Start abgebrochen (Sperre respektiert)";
    manifest.starts.push(run);
    continue;
  }
  if (lr.status === 409) {
    // EIN Retry je Start (Regel 14:05Z), sonst abbrechen
    const lr2 = await fetch(`${BRIDGE}/launch?path=render3d/index.html&q=sim=bind`, { method: "POST" });
    run.launch.retry = { status: lr2.status, body: (await lr2.text()).slice(0, 200) };
    if (lr2.status === 409) {
      run.blocked = "409 DOM_SPIELT auch beim 2. Versuch — Start abgebrochen";
      manifest.starts.push(run);
      continue;
    }
  } else if (lr.status >= 400) {
    run.blocked = `launch rc=${lr.status} — abgebrochen`;
    manifest.starts.push(run);
    continue;
  }
  blockedAll = false;

  // Auf die render3d-Page via CDP warten (Muster m11-proto-device.mjs)
  let pageUrl = null;
  for (let i = 0; i < 120 && !pageUrl; i++) {
    try {
      const list = await (await fetch(`${CDP}/json/list`)).json();
      const hit = Array.isArray(list) ? list.find((p) => (p.url || "").includes("render3d/index.html")) : null;
      if (hit) pageUrl = hit.url;
    } catch { /* noch nicht bereit */ }
    if (!pageUrl) await sleep(250);
  }
  run.pageUrl = pageUrl;
  if (!pageUrl) {
    run.blocked = "CDP: keine render3d-Page nach 120 s";
    manifest.starts.push(run);
    continue;
  }
  const cdConnected = Date.now();

  const { loadPlaywright } = await import("./harness.mjs");
  const { chromium } = await loadPlaywright();
  const browser = await chromium.connectOverCDP(CDP);
  const page = browser.contexts()[0].pages()[0];
  page.on("pageerror", (e) => run.jsErrors.push(`pageerror: ${String(e).slice(0, 300)}`));
  page.on("console", (m) => { if (m.type() === "error") run.jsErrors.push(`console: ${m.text().slice(0, 300)}`); });

  // Marke 1: Entry-Boot abgeschlossen
  try {
    await page.waitForFunction(() => !!window.__lf3d, null, { timeout: 120_000, polling: 200 });
    run.readyRendererMs = Date.now() - t0;
  } catch (e) {
    run.blocked = `__lf3d fehlt nach 120 s (${String(e).slice(0, 120)}) — Entry-Boot gescheitert?`;
    manifest.starts.push(run);
    await browser.close().catch(() => {});
    continue;
  }

  // Marke 2: alle sichtbaren Assets (Props-GLBs + Boss-Atlanten) settled
  try {
    await page.waitForFunction(async () => {
      const w = window.__lf3d;
      if (!w) return false;
      const settled = async (p) => { if (!p) return true; try { await p; } catch { /* failed zählt als settled */ } return true; };
      const props = await settled(w.propsReady);
      const bosses = await settled(w.bosses?.ready?.());
      return props && bosses;
    }, null, { timeout: 180_000, polling: 200 });
    run.readyAssetsMs = Date.now() - t0;
  } catch (e) {
    run.blocked = `Assets nicht settled nach 180 s (${String(e).slice(0, 120)})`;
  }

  // Ressourcen-Timing + Kategorien (nach ready + 1 s Basis-Settle)
  await sleep(1000);
  run.resources = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const entries = performance.getEntriesByType("resource").map((r) => ({
      name: r.name.split("/").pop().slice(0, 80),
      kind: r.initiatorType,
      durationMs: Math.round(r.duration * 10) / 10,
      bytes: r.decodedBodySize ?? r.transferSize ?? null,
    }));
    const byCategory = {};
    for (const e of entries) {
      const cat = classifyResource(e.name);
      byCategory[cat] ??= { count: 0, totalDurationMs: 0, totalBytes: 0 };
      byCategory[cat].count++;
      byCategory[cat].totalDurationMs += e.durationMs;
      byCategory[cat].totalBytes += e.bytes ?? 0;
    }
    for (const k of Object.keys(byCategory)) {
      byCategory[k].totalDurationMs = Math.round(byCategory[k].totalDurationMs * 10) / 10;
      byCategory[k].totalBytes = Math.round(byCategory[k].totalBytes);
    }
    return {
      navigation: nav
        ? { domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd), loadEventMs: Math.round(nav.loadEventEnd), transferSizeBytes: nav.transferSize }
        : null,
      count: entries.length,
      byCategory,
      top3ByDuration: [...entries].sort((a, b) => b.durationMs - a.durationMs).slice(0, 3),
    };
  }).catch((e) => ({ error: String(e) }));

  run.renderer = await page.evaluate(() => window.__lf3d?.rendererString ?? null).catch(() => null);
  run.gapCdpConnectMs = cdConnected - t0;
  run.wallClockMs = Date.now() - t0;
  run.jsErrors = run.jsErrors.slice(0, 10);
  manifest.starts.push(run);
  console.log(`[start ${n}] renderer=${run.readyRendererMs}ms assets=${run.readyAssetsMs ?? "OFFEN"}ms res=${run.resources?.count} errs=${run.jsErrors.length}`);
  await browser.close().catch(() => {});
}

manifest.generatedAt = new Date().toISOString();
writeFileSync(outPath, JSON.stringify(manifest, null, 2));
const ready = manifest.starts.filter((s) => !s.blocked);
console.log(
  `done ${outPath} — ${ready.length}/${STARTS} Starts gemessen, readyAssets(s): ` +
  ready.map((s) => ((s.readyAssetsMs ?? 0) / 1000).toFixed(1)).join(", "),
);
if (blockedAll) process.exit(4);
