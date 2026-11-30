#!/usr/bin/env node
// M11-main-attribution-probe (Lane m11-render3d-main-attribution-hooks, K3):
// Attribution des v2-Renderers JE BENANNTEN Layer + Vollständigkeits-Nachweis
// der Sim-ms-Hooks (Fix-Empfehlungen 3+4 aus docs/lanes/m11-v2-endurance-guard.md).
//
// Was gemessen wird (Entry ?mock=1&probe=1&res=host, Mock 300 Gegner =
// M25-Last-Äquivalent, konstante Dichte — gleiche Begründung wie der
// endurance-guard: Minute-25/29-Fenster ist die Cap-Dichte):
//   1. Layer-A/B-Attribution (Muster m11-v2-fullrun-guard.mjs K2): JEDES
//      Top-Level-Szenen-Kind wird einzeln ausgeblendet → calls/tris-Delta und
//      frame-ms-Delta. Ab Fix 3 (Layer-Namen) sind die Zeilen NAMENTLICH
//      adressierbar statt nur per scene.add-Reihenfolge.
//   2. Rest-JS (Fix 4): jsMs − post.renderMs − fx.jsMs − billboardsMs −
//      detailsMs − worldMs. Vor Fix 4 sind billboards/details/world nicht
//      lesbar (Hooks fehlen) → Rest-JS ≈ 0,7 ms (endurance-guard-K2-Befund);
//      nach Fix 4 ≤ 0,2 ms (Abnahme).
//   3. Bitgleich-Stichprobe: Mock-Welt wird eingefroren (Route-Patch auf
//      mockSim.ts — KEIN Edit am Claim) und auf 1/60-Schritte quantisiert;
//      Pixel-Raster (readPixels, ?probe=1) wird gehasht. Mit --compare
//      <before.json> wird der Hash gegen den Vorher-Lauf verglichen →
//      pixelDiffCount (Abnahme: 0).
//
// Aufruf (frame-ms-Messung → flock):
//   flock /home/ai/games/.lf-perf.lock node scripts/m11-main-attribution-probe.mjs \
//     --out ~/games/.evidence/m11-render3d-main-attribution-hooks/attribution-before.json
//   flock /home/ai/games/.lf-perf.lock node scripts/m11-main-attribution-probe.mjs \
//     --out ~/games/.evidence/m11-render3d-main-attribution-hooks/attribution-after.json \
//     --compare ~/games/.evidence/m11-render3d-main-attribution-hooks/attribution-before.json
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { homedir } from "node:os";
import { resolve as resolvePath } from "node:path";

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

function argOf(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

/** Tor: Rest-JS (ms, EMA-avg) muss unter der Lücke bleiben (Abnahme ≤ 0,2). */
export const REST_JS_LIMIT_MS = 0.2;

/** Rein: Rest-JS aus den Rolling-ms-Anteilen (null = Hook fehlt). hudMs wird
 * abgezogen, wenn der Hook vorhanden ist (K2-Nachtrag); im Baseline-Lauf
 * (ohne HUD-Hook) bleibt die Formel dadurch formelgleich. */
export function restJsMs({ jsMs, postMs, fxMs, billboardsMs, detailsMs, worldMs, hudMs }) {
  if (!jsMs || postMs == null) return null;
  const parts = [postMs, fxMs, billboardsMs, detailsMs, worldMs, hudMs != null ? hudMs : 0];
  if (parts.some((p) => p == null)) return null;
  return Math.round((jsMs - parts.reduce((a, b) => a + b, 0)) * 1000) / 1000;
}

/** Rein: Pixel-Stichproben vergleichen (vor/nach). Liefert {diffCount, maxDelta}. */
export function pixelDiff(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
    return { diffCount: -1, maxDelta: null, note: "incomparable" };
  }
  let diffCount = 0;
  let maxDelta = 0;
  for (let i = 0; i < a.length; i++) {
    for (let c = 0; c < 3; c++) {
      const d = Math.abs((a[i]?.[c] ?? 0) - (b[i]?.[c] ?? 0));
      if (d > 0) diffCount++;
      if (d > maxDelta) maxDelta = d;
    }
  }
  return { diffCount, maxDelta };
}

/** Route-Patch (nur bei window): Mock-Sim einfrieren + 1/60-Schritte. Kein
 * Edit an src/render3d/mockSim.ts (fremder Claim) — Route-Interception wie im
 * m11-v2-fullrun-guard.mjs. */
const ATTR_PATCH = `
if (typeof window !== "undefined") {
  // frozen=true SCHON BEM MODUL-LOAD: zwischen Seitenaufruf und dem ersten
  // Probe-evaluate laufen bereits Frames mit Wanduhr-dt — die Mock-Integration
  // wäre damit nicht reproduzierbar. Ab hier bestimmt AUSSCHLIESSLICH die
  // Schrittanzahl (1/60) den Weltzustand.
  window.__lfAttr = { frozen: true, stepping: false, stepMs: 1000 / 60 };
  const __origAdvMock = advanceMockSim;
  advanceMockSim = function (view, dt) {
    const g = window.__lfAttr;
    if (!g || g.frozen) return;
    if (g.stepping) { __origAdvMock(view, g.stepMs); return; }
    __origAdvMock(view, dt);
  };
}
`;

// In-Page-Messungen (nur Lesen über Beleg-Hooks, kein src-Eingriff):
const ATTRIBUTION_SNIPPET = `
  const raf = () => new Promise((r) => requestAnimationFrame(r));
  const dbg = window.__lf3dBillboardAtlasDebug;
  const scene = dbg.scene();
  const renderer = dbg.renderer();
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
  // Beruhigen (Post-GC, Shader-Warmup ist nach dem Warmup-Pfad erledigt).
  for (let i = 0; i < 30; i++) await raf();
  const hooks = () => ({
    jsMs: window.__lf3d.jsMs ? window.__lf3d.jsMs() : null,
    fxMs: window.__lf3d.fx?.jsMs ? window.__lf3d.fx.jsMs().avg : null,
    postMs: window.__lf3d.post?.renderMs ? window.__lf3d.post.renderMs().avg : null,
    billboardsMs: window.__lf3d.ms?.billboards ? window.__lf3d.ms.billboards().avg : null,
    detailsMs: window.__lf3d.ms?.details ? window.__lf3d.ms.details().avg : null,
    worldMs: window.__lf3d.ms?.world ? window.__lf3d.ms.world().avg : null,
    hudMs: window.__lf3d.ms?.hud ? window.__lf3d.ms.hud().avg : null,
  });
  // Rest-JS im STEADY STATE: alle Rolling-EMAs am SELBEN Zeitpunkt lesen
  // (nach 90 beruhigten Frames, Sim läuft), Median über 5 Abstände — die
  // EMA-Werte sind nur vergleichbar, wenn sie denselben Frame-Zeitraum
  // zusammenfassen (erste Version las sie zu unterschiedlichen Zeitpunkten).
  for (let i = 0; i < 90; i++) await raf();
  const restReads = [];
  for (let k = 0; k < 5; k++) {
    const h = hooks();
    if (h.jsMs && h.postMs != null && h.billboardsMs != null && h.detailsMs != null && h.worldMs != null) {
      // hudMs nur abziehen, wenn der Hook existiert (Baseline-Lauf ohne K2-
      // Nachtrag bleibt so formelgleich — Differenz in der Lane-Doku).
      const extra = (h.hudMs != null ? h.hudMs : 0);
      restReads.push(
        Math.round((h.jsMs.avg - h.postMs - h.fxMs - h.billboardsMs - h.detailsMs - h.worldMs - extra) * 1000) / 1000,
      );
    }
    for (let i = 0; i < 30; i++) await raf();
  }
  restReads.sort((a, b) => a - b);
  const restJsSteady = restReads.length ? restReads[Math.floor(restReads.length / 2)] : null;
  const hooksSteady = hooks();
  const baseline = { info: info(), frameMs: await avgFrames(24), hooks: hooksSteady, restJsSteady, restReads };
  const layers = scene.children.map((child, index) => ({
    index,
    name: child.name || child.type || child.constructor?.name,
  }));
  const rows = [];
  for (const { index, name } of layers) {
    const child = scene.children[index];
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
  // Hooks NACH der Attribution lesen (Rolling-EMA über den Messzeitraum).
  return { baseline, layers: rows, hooks: hooksSteady, restJsSteady, restReads };
`;

// Bitgleich: SIM AB BOOT EINFRIEREN → 1/60-Schritte bis Zielzeit → Pixel-
// Raster lesen. Das Einfrieren muss VOR jedem Wanduhr-Dt passieren, sonst
// ist der Weltzustand (Integration über echte dt, Rest-Brüche) zwischen
// Läufen nicht reproduzierbar — erste Version fror erst nach dem Warmup
// und lieferte deshalb Pixel-Diffs.
const PIXEL_SNIPPET = `
  const g = window.__lfAttr;
  const raf = () => new Promise((r) => requestAnimationFrame(r));
  const TARGET_S = 10;
  const STEPS = Math.round(TARGET_S * 60);
  // ab jetzt nur noch exakte 1/60-Schritte (Weltzustand = f(Schrittanzahl));
  // Freeze dafür kurz aufheben (stepping überschreibt den Frozen-Zustand
  // nicht, siehe ATTR_PATCH).
  g.frozen = false;
  g.stepping = true;
  for (let i = 0; i < STEPS; i++) await raf();
  g.stepping = false;
  g.frozen = true;
  for (let i = 0; i < 4; i++) await raf(); // Einfrieren beruhigen
  const W = window.__lf3d.lowRes.w;
  const H = window.__lf3d.lowRes.h;
  const STEP = 40;
  const coords = [];
  for (let y = STEP >> 1; y < H; y += STEP) {
    for (let x = STEP >> 1; x < W; x += STEP) coords.push([x, y]);
  }
  window.__lf3d.pending = coords;
  await raf();
  for (let i = 0; i < 10 && !window.__lf3d.last; i++) await raf();
  const samples = window.__lf3d.last;
  window.__lf3d.last = null;
  g.frozen = false;
  if (!samples) return { ok: false, note: "keine Pixel-Samples gelesen" };
  // FNV-1a-Hash über alle Kanäle (Stichprobe vor/nach)
  let h = 0x811c9dc5;
  for (const px of samples) for (const c of px) { h ^= c; h = Math.imul(h, 0x01000193) >>> 0; }
  return { ok: true, targetS: TARGET_S, stepMs: g.stepMs, samples: samples, count: samples.length, pixelHash: h.toString(16) };
`;

async function run() {
  const EVID = resolvePath(argOf("out", `${homedir()}/games/.evidence/m11-render3d-main-attribution-hooks/attribution.json`));
  const COMPARE = argOf("compare", null);
  mkdirSync(resolvePath(EVID, ".."), { recursive: true });

  const { createServer } = await import("vite");
  const server = await createServer({
    root: process.cwd(),
    server: { port: 0, strictPort: false, host: "127.0.0.1" },
    logLevel: "silent",
  });
  await server.listen();
  const port = server.config.server.port ?? server.httpServer?.address()?.port;
  const BASE = `http://127.0.0.1:${port}`;

  const browser = await import("/usr/lib/node_modules/playwright/index.mjs").then((m) => m.chromium.launch({
    args: [
      "--use-angle=gles-egl",
      "--disable-gpu-sandbox",
      "--enable-precise-memory-info",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--autoplay-policy=no-user-gesture-required",
    ],
  }));
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });

  // Route-Patch: mockSim.ts transformiert holen + Freeze-Patch anhängen.
  const transformedMock = await (await fetch(`${BASE}/src/render3d/mockSim.ts`)).text();
  await context.route("**/src/render3d/mockSim.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: transformedMock + ATTR_PATCH }),
  );

  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });

  let attribution = null;
  let pixels = null;
  let fatal = null;
  try {
    await page.goto(`${BASE}/src/render3d/index.html?mock=1&probe=1&res=host`, { waitUntil: "load" });
    await page.waitForFunction(() => Boolean(window.__lf3d && window.__lf3dBillboardAtlasDebug), null, { timeout: 60000 });
    // Sim AB BOOT einfrieren (Fix der ersten Version): der Weltzustand wird
    // dann ausschließlich durch 1/60-Schritte bestimmt → zwischen Läufen
    // reproduzierbar (Voraussetzung für Pixel-Diff 0).
    await page.evaluate(() => { if (window.__lfAttr) window.__lfAttr.frozen = true; });
    // Props (GLBs) warm laden lassen — Attribution soll den warmen
    // Beherrschten-Zustand messen, nicht den Ladezustand.
    await page
      .waitForFunction(() => window.__lf3d.propsPreload.progress >= 1, null, { timeout: 90000 })
      .catch(() => { errors.push("propsPreload timeout (progress < 1) — Messung im Teilladezustand"); });
    await page.waitForTimeout(2000); // GLB-Verarbeitung/erster voller Frame-Zyklus

    attribution = await page.evaluate(`(async () => { ${ATTRIBUTION_SNIPPET} })()`);
    pixels = await page.evaluate(`(async () => { ${PIXEL_SNIPPET} })()`);
  } catch (e) {
    fatal = `${e?.message ?? e}`;
  }

  const rendererString = await page.evaluate(() => window.__lf3d?.rendererString ?? "unknown").catch(() => "unknown");
  await browser.close();
  await server.close();

  // Rest-JS: Steady-State-Median (alle EMAs am selben Zeitpunkt, 5 Abstände);
  // Fallback: EMA-Schnappschuss (nur wenn Steady-Fenster nicht lesbar war).
  const restJs = attribution?.restJsSteady ?? (attribution ? restJsMs({
    jsMs: attribution.baseline.hooks.jsMs?.avg ?? null,
    postMs: attribution.baseline.hooks.postMs,
    fxMs: attribution.baseline.hooks.fxMs,
    billboardsMs: attribution.baseline.hooks.billboardsMs,
    detailsMs: attribution.baseline.hooks.detailsMs,
    worldMs: attribution.baseline.hooks.worldMs,
  }) : null);

  const summary = {
    lane: "m11-render3d-main-attribution-hooks",
    kind: "main-attribution-probe",
    entry: "src/render3d/index.html?mock=1&probe=1&res=host",
    scenario: "Mock 300 Gegner (Seed 1337), ab Boot eingefroren + 1/60-Schritte für die Pixel-Stichprobe",
    fatal,
    rendererString,
    attribution: attribution?.baseline ?? null,
    layers: attribution?.layers ?? [],
    hooks: attribution?.hooks ?? null,
    restJsMs: restJs,
    restJsReads: attribution?.restReads ?? [],
    restJsLimitMs: REST_JS_LIMIT_MS,
    pixelProbe: pixels
      ? { ok: pixels.ok, count: pixels.count, pixelHash: pixels.pixelHash, targetS: pixels.targetS, samples: pixels.samples ?? null }
      : { ok: false },
    jsErrors: errors,
  };

  if (COMPARE) {
    const before = JSON.parse(readFileSync(COMPARE, "utf8"));
    const beforeSamples = before.pixelProbe?.samples ?? null;
    const afterSamples = summary.pixelProbe?.samples ?? null;
    const diff = pixelDiff(beforeSamples, afterSamples);
    summary.bitgleich = {
      compare: COMPARE,
      beforeHash: before.pixelProbe?.pixelHash ?? null,
      afterHash: summary.pixelProbe?.pixelHash ?? null,
      samples: beforeSamples?.length ?? 0,
      ...diff,
      ok: diff.diffCount === 0,
    };
  }

  // Gates (anwendbar je Lauf-Typ):
  const gates = [];
  gates.push({ gate: "0-js-errors", ok: errors.length === 0, actual: errors.length });
  gates.push({
    gate: "probe-complete",
    ok: !fatal && Boolean(attribution) && summary.pixelProbe?.ok === true,
    actual: fatal ?? "ok",
  });
  gates.push({
    gate: "named-layers",
    ok: (summary.layers?.length ?? 0) > 0 && summary.layers.every((l) => typeof l.name === "string" && l.name.length > 0),
    actual: summary.layers?.map((l) => l.name).join(",") ?? "",
  });
  gates.push({
    gate: "rest-js",
    ok: restJs != null && restJs <= REST_JS_LIMIT_MS,
    actual: restJs,
    target: `<= ${REST_JS_LIMIT_MS} ms (benötigt Fix-4-Hooks; im Baseline-Lauf erwartbar nicht erfüllt)`,
    applicable: Boolean(attribution?.hooks?.billboardsMs != null),
  });
  if (COMPARE) gates.push({ gate: "pixel-bitgleich", ok: summary.bitgleich.ok === true, actual: summary.bitgleich.diffCount, target: "0 abweichende Kanäle" });
  summary.gates = gates;
  summary.passed = gates.filter((g) => g.applicable !== false).every((g) => g.ok);

  writeFileSync(EVID, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ out: EVID, restJsMs: restJs, layers: summary.layers.length, pixelHash: summary.pixelProbe?.pixelHash, passed: summary.passed, jsErrors: errors.length }, null, 2));
  if (!summary.passed) process.exitCode = 1;
}

if (isMain) await run();
