// Lane m11-proto-device-r2 (K2/K3): Gerätemessung HD-2D-Proto am Redmi Pad Pro
// (Adreno 710), Dom-Stufen-Update 21:45Z ("512px Look" — ERSETZT 640x360@32 /
// 1280x720@64 des Vorgängers):
//   Stufe A: NATIVE Render-Auflösung 2560x1600 (Buffer), Billboards aus dem
//            Spike-Atlas (128x128, Nearest, keine Mipmaps — Abweichung vom
//            "512-px-Atlas"-Ziel wird im JSON dokumentiert, kein Ersatz gebaut)
//   Stufe B: Render-Skala 0,75 -> Buffer 1920x1200
//   Stufe C: Render-Skala 0,5  -> Buffer 1280x800 (Not-Stufe)
// CSS ist je Stufe fullscreen (Gerät ist 16:10, alle Buffer 16:10 -> uniform).
//
//   node scripts/m11-proto-device.mjs --stage a --out shots/m11-proto-device-r2-stage-a.json [--minutes 10]
//
// Messfenster je Stufe 10 min, dazwischen App-Neustart (/launch force-stoppt).
// Metriken: FPS avg/p50/p95/p99 (In-Page-rAF), dumpsys gfxinfo janky % als
// Diff über das Fenster, JS-/Console-Fehler, Renderer-String (SwiftShader =
// invalid), __LF_BUILD__-Stamp-Verifikation über die Phaser-Assets im selben
// APK, Ladezeit (/launch -> __lf3d), Textur-MB (renderer.info.memory + meminfo
// Graphics-PSS), Akkutemperatur vor/nach, Thermal-Status-Timeline, Screenshots.
//
// Nur Messung: keine Änderungen an src/**. Belege: Abnahme-JSON im Repo,
// Rohdaten/Screenshots nach ~/games/.evidence/m11-proto-device-r2/.
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { execSync } from "node:child_process";

const BRIDGE = "http://172.17.0.1:5181";
const CDP = "http://172.17.0.1:9333";
const EVIDENCE = "/home/ai/games/.evidence/m11-proto-device-r2";

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : def;
};
const stage = (arg("stage", "a") || "a").toLowerCase();
const outPath = arg("out", null);
const minutes = Number(arg("minutes", "10"));
if (!outPath) { console.error("--out fehlt"); process.exit(2); }

const STAGES = {
  a: { w: 2560, h: 1600, scale: "1.0 (native)" },
  b: { w: 1920, h: 1200, scale: "0.75" },
  c: { w: 1280, h: 800, scale: "0.5 (Not-Stufe)" },
};
const S = STAGES[stage];
if (!S) { console.error("stage muss a|b|c sein"); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const notes = [];

// ---------- Geräte-Guard (Spieler-Sperre — kein Retry, kein Polling) --------
const status = async () => {
  const r = await fetch(`${BRIDGE}/status`);
  if (!r.ok) throw new Error(`/status rc=${r.status}`);
  return r.json();
};
let st;
try { st = await status(); } catch (e) {
  console.error(`BRIDGE-FAIL: ${e}`);
  process.exit(3);
}
if (st.dom_playing === true) {
  console.error(`DOM_SPIELT vor Messbeginn (idle_s=${st.user_idle_s}) — geordnet abbrechen, kein Retry.`);
  process.exit(4);
}
const batteryStart = st.battery;
const thermalStart = st.thermal;
const pidStart = st.pid || "";

// ---------- Stamp-Erwartung (Lane-HEAD, build erfolgt aus COMMITTED HEAD) ---
let expectStamp = "";
try { expectStamp = execSync("git rev-parse --short HEAD").toString().trim(); } catch { /* egal */ }

// ---------- App-Neustart auf dem render3d-Entry -----------------------------
const launchT0 = Date.now();
const launchRes = await fetch(`${BRIDGE}/launch?path=render3d/index.html&hz=max`, { method: "POST" });
const launchText = await launchRes.text();
console.log(`/launch rc=${launchRes.status}: ${launchText.slice(0, 200)}`);
if (launchRes.status >= 400) {
  console.error("launch verweigert (Guard?) — geordnet abbrechen.");
  process.exit(5);
}

// ---------- Auf render3d-Page warten + CDP verbinden ------------------------
const { loadPlaywright } = await import("./harness.mjs");
const { chromium } = await loadPlaywright();

let ready = false;
for (let i = 0; i < 90 && !ready; i++) {
  try {
    const list = await (await fetch(`${CDP}/json/list`)).json();
    ready = Array.isArray(list) && list.some((p) => (p.url || "").includes("render3d/index.html"));
  } catch { /* noch nicht bereit */ }
  if (!ready) await sleep(1000);
}
if (!ready) {
  console.error("CDP: keine render3d-Page nach 90 s — Entry im APK nicht erreichbar?");
  process.exit(6);
}
const loadMs = Date.now() - launchT0;

const browser = await chromium.connectOverCDP(CDP);
let page = browser.contexts()[0].pages()[0];
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
// Ressourcen-404s getrennt zählen (favicon/manifest-Noise, keine Skript-Fehler)
const res404 = [];
page.on("response", (r) => { if (r.status() >= 400) res404.push([r.status(), r.url()]); });

// ---------- Positive Kontrolle: Entry + Stamp -------------------------------
const probe0 = await page.evaluate(async () => {
  const ok = !!window.__lf3d;
  let stamp = null;
  try {
    const html = await (await fetch("/index.html")).text();
    const srcs = [...html.matchAll(/assets\/[^"']+\.js/g)].map((m) => `/assets/${m[0].split("/").pop()}`);
    for (const s of srcs) {
      const txt = await (await fetch(s)).text();
      const m = txt.match(/[0-9a-f]{8} 2026-[0-9-]+T[0-9:.]+Z/);
      if (m) { stamp = m[0]; break; }
    }
  } catch (e) { stamp = `stamp-fetch-fail: ${e}`; }
  return { has3d: ok, renderer: ok ? window.__lf3d.rendererString : null, stamp };
});
if (!probe0.has3d) {
  console.error("POSITIVE-KONTROLLE FAIL: window.__lf3d fehlt — nicht der render3d-Entry (stiller Main-APK-Fallback?).");
  process.exit(7);
}
const rendererValid = !!probe0.renderer && !/swiftshader|llvmpipe|unknown/i.test(probe0.renderer);
const stampOk = typeof probe0.stamp === "string" && probe0.stamp.startsWith(expectStamp);
if (!stampOk) notes.push(`Stamp-Check: erwartet ${expectStamp}*, gefunden ${JSON.stringify(probe0.stamp)}`);

// ---------- Stufe schalten (Buffer + CSS fullscreen) ------------------------
await page.evaluate(([w, h]) => {
  window.__lf3d.setResolution(w, h);
  const c = document.querySelector("canvas");
  c.style.width = `${window.innerWidth}px`;
  c.style.height = `${window.innerHeight}px`;
}, [S.w, S.h]);

// ---------- In-Page-rAF-Kollektor -------------------------------------------
await page.evaluate(() => {
  const col = { deltas: [], last: performance.now() };
  window.__stageCollect = col;
  function tick(now) {
    const dt = now - col.last;
    col.last = now;
    if (dt > 0 && dt < 5000) col.deltas.push(dt);
    window.requestAnimationFrame(tick);
  }
  window.requestAnimationFrame(tick);
});

// ---------- gfxinfo-Vorher --------------------------------------------------
const gfxinfo = async () => {
  try {
    const r = await fetch(`${BRIDGE}/gfxinfo`);
    const t = await r.text();
    const num = (re) => { const m = t.match(re); return m ? Number(m[1]) : null; };
    return {
      totalFrames: num(/Total frames rendered: (\d+)/),
      jankyFrames: num(/Janky frames: (\d+)/),
      p50: num(/50th percentile: (\d+)ms/),
      p90: num(/90th percentile: (\d+)ms/),
      p95: num(/95th percentile: (\d+)ms/),
      p99: num(/99th percentile: (\d+)ms/),
    };
  } catch (e) { return { error: String(e) }; }
};
const gfxBefore = await gfxinfo();
const memBefore = await meminfoSnapshot();

async function meminfoSnapshot() {
  try {
    const st2 = await status();
    const pid = st2.pid || pidStart;
    if (!pid) return { error: "kein pid" };
    const r = await fetch(`${BRIDGE}/shell?cmd=${encodeURIComponent(`dumpsys meminfo ${pid}`)}`);
    const j = await r.json().catch(() => null);
    const t = typeof j?.content === "string" ? j.content : "";
    const total = t.match(/TOTAL\s+(\d+)/);
    const gfx = t.match(/Graphics\s+(\d+)/);
    if (!total) {
      // /shell erlaubt meminfo nicht — JS-Heap als Fallback (kein GPU-Speicher)
      const heap = await page.evaluate(() => {
        const m = performance.memory;
        return m ? { usedJsHeapMb: Math.round(m.usedJSHeapSize / 1048576), jsHeapLimitMb: Math.round(m.jsHeapSizeLimit / 1048576) } : null;
      }).catch(() => null);
      return { pid, note: "dumpsys meminfo via /shell verweigert — JS-Heap-Fallback; GPU-Textur-MB aus renderer.info + Target-Rechnung (K4)", jsHeap: heap };
    }
    return { pid, totalPssKb: total ? Number(total[1]) : null, graphicsKb: gfx ? Number(gfx[1]) : null };
  } catch (e) { return { error: String(e) }; }
}

// ---------- Messfenster ------------------------------------------------------
mkdirSync(EVIDENCE, { recursive: true });
const durationMs = minutes * 60_000;
const tEnd = Date.now() + durationMs;
const timeline = [];
const shots = [];
const shotAt = new Set([60_000, 300_000, 540_000]);
const t0 = Date.now();
let lastStatus = Date.now();

while (Date.now() < tEnd) {
  await sleep(10_000);
  const elapsed = Date.now() - t0;
  // Screenshot (adb screencap via Bridge — CDP-Shots sind auf dem WebView leer)
  for (const at of shotAt) {
    if (elapsed >= at && !shots.some((s) => s.at === at)) {
      try {
        const r = await fetch(`${BRIDGE}/screenshot`, { method: "POST" });
        if (r.ok) {
          // Bridge antwortet JSON {path, bytes} — PNG liegt im Host-.evidence (shared mount)
          const j = await r.json().catch(() => null);
          if (j?.path) {
            const dst = `${EVIDENCE}/stage-${stage}-shot-${Math.round(at / 1000)}s.png`;
            try { copyFileSync(j.path, dst); } catch { /* Host-Pfad nicht mountiert */ }
            shots.push({ at, bridgePath: j.path, bytes: j.bytes, localPath: dst });
          } else {
            const p = `${EVIDENCE}/stage-${stage}-shot-${Math.round(at / 1000)}s.png`;
            writeFileSync(p, Buffer.from(await r.arrayBuffer()));
            shots.push({ at, path: p });
          }
        } else notes.push(`screenshot rc=${r.status} bei ${at}ms`);
      } catch (e) { notes.push(`screenshot fail bei ${at}ms: ${e}`); }
    }
  }
  if (Date.now() - lastStatus >= 60_000) {
    lastStatus = Date.now();
    try {
      const s = await status();
      timeline.push({ t: Math.round((Date.now() - t0) / 1000), thermal: s.thermal, battery: s.battery, pid: s.pid });
    } catch (e) { timeline.push({ t: Math.round((Date.now() - t0) / 1000), error: String(e) }); }
  }
  // WebView-Tod erkennen (Recovery: einmal /launch + frische CDP-Verbindung)
  try { await page.evaluate("1"); } catch {
    notes.push(`WebView weg bei t=${Math.round(elapsed / 1000)}s — Recovery-Versuch`);
    try {
      await browser.close();
    } catch { /* egal */ }
    await fetch(`${BRIDGE}/launch?path=render3d/index.html&hz=max`, { method: "POST" }).catch(() => {});
    let re = false;
    for (let i = 0; i < 60 && !re; i++) {
      try {
        const list = await (await fetch(`${CDP}/json/list`)).json();
        re = Array.isArray(list) && list.some((p) => (p.url || "").includes("render3d/index.html"));
      } catch { /* weiter warten */ }
      if (!re) await sleep(1000);
    }
    if (!re) { notes.push("Recovery fehlgeschlagen — Lauf abgebrochen"); break; }
    const nb = await chromium.connectOverCDP(CDP);
    page = nb.contexts()[0].pages()[0];
    page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
    page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
    await page.evaluate(([w, h]) => {
      window.__lf3d.setResolution(w, h);
      const c = document.querySelector("canvas");
      c.style.width = `${window.innerWidth}px`;
      c.style.height = `${window.innerHeight}px`;
      if (!window.__stageCollect) {
        const col = { deltas: [], last: performance.now() };
        window.__stageCollect = col;
        function tick(now) { const dt = now - col.last; col.last = now; if (dt > 0 && dt < 5000) col.deltas.push(dt); window.requestAnimationFrame(tick); }
        window.requestAnimationFrame(tick);
      }
    }, [S.w, S.h]).catch((e) => notes.push(`re-eval fail: ${e}`));
  }
}

// ---------- Auswerten --------------------------------------------------------
const gfxAfter = await gfxinfo();
const memAfter = await meminfoSnapshot();
const stEnd = await status().catch(() => ({}));

const sum = await page.evaluate(() => {
  const d = (window.__stageCollect?.deltas || []).slice().sort((a, b) => a - b);
  const pct = (p) => (d.length ? d[Math.min(d.length - 1, Math.floor(p * d.length))] : null);
  const mean = d.length ? d.reduce((s, x) => s + x, 0) / d.length : null;
  const info = window.__lf3d.info;
  return {
    frames: d.length,
    deltaMeanMs: mean,
    deltaP50Ms: pct(0.5),
    deltaP95Ms: pct(0.95),
    deltaP99Ms: pct(0.99),
    fpsAvg: mean ? 1000 / mean : null,
    fpsP50: pct(0.5) ? 1000 / pct(0.5) : null,
    calls: info.render.calls,
    tris: info.render.triangles,
    textures: info.memory.textures,
    geometries: info.memory.geometries,
    jsMs: window.__lf3d.jsMs(),
    lowRes: [window.__lf3d.lowRes.w, window.__lf3d.lowRes.h],
    canvasBuf: (() => { const c = document.querySelector("canvas"); return [c.width, c.height]; })(),
    css: (() => { const c = document.querySelector("canvas"); return [c.style.width, c.style.height]; })(),
  };
}).catch((e) => ({ error: String(e) }));

const jankyPct = gfxBefore.jankyFrames != null && gfxAfter.jankyFrames != null && gfxAfter.totalFrames > gfxBefore.totalFrames
  ? (100 * (gfxAfter.jankyFrames - gfxBefore.jankyFrames)) / (gfxAfter.totalFrames - gfxBefore.totalFrames)
  : null;

const out = {
  lane: "m11-proto-device-r2",
  stage,
  stageSpec: S,
  t: new Date().toISOString(),
  minutes,
  renderer: probe0.renderer,
  rendererValid,
  stamp: probe0.stamp,
  stampOk,
  expectStamp,
  loadMs,
  raf: { frames: sum.frames, avgMs: sum.deltaMeanMs, p50Ms: sum.deltaP50Ms, p95Ms: sum.deltaP95Ms, p99Ms: sum.deltaP99Ms, fpsAvg: sum.fpsAvg, fpsP50: sum.fpsP50 },
  gfxinfo: { before: gfxBefore, after: gfxAfter, jankyPct },
  jsErrors: errors,
  jsErrorCount: errors.length,
  resource404: res404,
  resource404Count: res404.length,
  jsMs: sum.jsMs,
  drawCalls: sum.calls,
  triangles: sum.tris,
  textures: sum.textures,
  geometries: sum.geometries,
  meminfo: { before: memBefore, after: memAfter },
  battery: { start: batteryStart, end: stEnd.battery },
  thermal: { start: thermalStart, timeline },
  canvas: { buffer: sum.canvasBuf, css: sum.css, lowRes: sum.lowRes },
  atlasReality: {
    note: "Spike-Stand: Billboard-Atlas 128x128 (32x32 Sprites), NearestFilter, generateMipmaps=false — Dom-Ziel '512-px-Atlanten, 128 Texel/m, Mipmaps+linear' ist im gemessenen Build NICHT enthalten (kein Ersatz gebaut, Briefing: Fehlendes belegt dokumentieren).",
  },
  screenshots: shots,
  notes,
};
writeFileSync(outPath, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ stage, fpsAvg: out.raf.fpsAvg, p95: out.raf.p95Ms, p99: out.raf.p99Ms, jankyPct, jsErrors: out.jsErrorCount, rendererValid, stampOk, loadMs }, null, 2));
await browser.close().catch(() => {});
process.exit(0);
