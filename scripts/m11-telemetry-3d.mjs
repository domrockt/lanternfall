#!/usr/bin/env node
// M11-telemetry-3d (K3): Probe fuer die additiven Telemetrie-Felder (Karte #14815).
//
// Belegt im Headless-Chromium (echter iGPU-Kontext, kein SwiftShader):
//   1. collectStandaloneRendererInfo() liest Renderer/Vendor OHNE Phaser-Registry
//      (WEBGL_debug_renderer_info, K1-Luecke 4).
//   2. installTelemetry() mit leerem readRendererInfo() faellt auf den
//      Standalone-Fallback zurueck → Sample.renderer traegt den echten String.
//   3. TelemetryCollector mit recordFramesFromStep:false traegt Frame-Zeiten
//      (p50/p95/max), DPR und Canvas-Groesse kontextunabhaengig (K1-Luecken 2/3/5).
//
//   node scripts/m11-telemetry-3d.mjs            (kein flock: kein FPS-/Echtzeit-Messlauf)
//
// JSON: shots/m11-telemetry-3d-probe.json (Kopie: ~/games/.evidence/m11-telemetry-3d/).
// Abbruch (rc=1) bei leerem oder SwiftShader-Renderer-String — Beleg ungueltig.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs"; // global install, ESM löst keine globalen Pakete auf
import { rolldown } from "rolldown";
import { getRendererString, isSwiftShader } from "./lf-renderer.mjs";

// ── TS-Logik bündeln (Muster: scripts/m10-telemetry-budget.mjs) ──
const bundlePath = join(tmpdir(), "m11-telemetry-3d", "telemetry-bundle.mjs");
mkdirSync(bundlePath.slice(0, bundlePath.lastIndexOf("/")), { recursive: true });
const bundle = await rolldown({ input: resolve("src/telemetry.ts") });
await bundle.write({ file: bundlePath, format: "esm" });
await bundle.close();
const code = readFileSync(bundlePath, "utf8");

// ── Probe im Page-Kontext (inline ES module: gebuendelte Exports sind lokal sichtbar) ──
const PROBE = `
const out = {};
out.standalone = collectStandaloneRendererInfo();          // K2: Renderer ohne Phaser
out.enabled = telemetryEnabled("?telemetry=1", "probe.local", "probe-ua");
const canvas = document.getElementById("probe-canvas");
const game = {                                             // Spiel-Stub (kein Phaser nötig)
  events: { on() {} },
  scene: { isActive: () => false, isPaused: () => false, getScene: () => null },
  loop: { actualFps: 60 },
  renderer: null,                                          // kein Phaser-Renderer → drawCalls null
  canvas,
};
out.env = collectEnv();                                    // K2: canvasW/H + dpr im Env
const collector = installTelemetry(game, () => undefined, { // leerer Registry-Reader → Fallback
  recordFramesFromStep: false,                              // K2: kein Phaser-Step
  intervalMs: 3600000,                                      // kein Autoflush im Fenster
  send: async () => ({}),                                   // Sendepfad stubben
});
if (!collector) throw new Error("installTelemetry: collector null (?telemetry=1 nicht gewirkt?)");
const frames = await new Promise((res) => {                // echte rAF-Frame-Dauern einspeisen
  let n = 0; let last = performance.now();
  function frame(now) { collector.recordFrame(now - last); last = now; n++; if (n >= 45) res(n); else requestAnimationFrame(frame); }
  requestAnimationFrame(frame);
});
out.framesRecorded = frames;
out.pendingAfterInstall = collector.pendingCount;
out.sample = collector.sample();                           // K2: Sample mit renderer/dpr/canvas/frameStats
out.checks = {
  rendererMatchesStandalone: out.sample.renderer === out.standalone.renderer && out.sample.renderer.length > 0,
  frameStatsCarried: out.sample.frameMsP50 !== null && out.sample.frameMsP95 !== null && out.sample.frameMsMax !== null,
  canvasCarried: out.sample.canvasW === 1280 && out.sample.canvasH === 720,
  dprCarried: typeof out.sample.dpr === "number",
  budgetFullIst: collector.currentBudget.intervalMs === 5000, // Qualitaets-Budget unverändert (full = Ist); Override liegt auf opts.intervalMs
};
out.done = true;
window.__probe = out;
window.__probeDone = true;
`;

const html = `<!doctype html><html><body>
<canvas id="probe-canvas" width="1280" height="720"></canvas>
<script type="module">
${code}
${PROBE}
</script></body></html>`;

// ── Headless-Chromium: iGPU-Kontext (Container rendert seit 27.11. auf Mesa Intel RPL-S) ──
const browser = await chromium.launch();
const page = await browser.newPage();
await page.route("**/*", (route) => route.fulfill({ contentType: "text/html", body: html }));
await page.goto("http://probe.local/?telemetry=1", { waitUntil: "load" });
await page.waitForFunction("window.__probeDone === true", null, { timeout: 20000 });
const probe = await page.evaluate("window.__probe");
const renderer = await getRendererString(page);
const vendor = await page.evaluate(() => {
  const c = document.createElement("canvas");
  const gl = c.getContext("webgl2") || c.getContext("webgl");
  if (!gl) return "";
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  return String((dbg && gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) || gl.getParameter(gl.VENDOR) || "");
});
await browser.close();

// ── Gueltigkeit: echter Renderer-String, kein SwiftShader (Dom-Regel) ──
const checks = {
  rendererStringPresent: renderer.length > 0,
  notSwiftShader: !isSwiftShader(renderer),
  ...probe.checks,
  standaloneMatchesPage: probe.standalone.renderer === renderer,
};
const allPass = Object.values(checks).every(Boolean);

const json = {
  generatedAt: new Date().toISOString(),
  lane: "m11-telemetry-3d",
  card: "#14815",
  webgl: { renderer, vendor, context: probe.standalone.context },
  env: probe.env,
  framesRecorded: probe.framesRecorded,
  sample: probe.sample,
  checks,
  allPass,
};
const shotPath = resolve("shots/m11-telemetry-3d-probe.json");
writeFileSync(shotPath, JSON.stringify(json, null, 2) + "\n");
const evidenceDir = join(homedir(), "games", ".evidence", "m11-telemetry-3d");
mkdirSync(evidenceDir, { recursive: true });
copyFileSync(shotPath, join(evidenceDir, "m11-telemetry-3d-probe.json"));

console.log(JSON.stringify({
  renderer, vendor, context: probe.standalone.context,
  dpr: probe.env.dpr, canvasW: probe.env.canvasW, canvasH: probe.env.canvasH,
  framesRecorded: probe.framesRecorded,
  frameMsP50: probe.sample.frameMsP50, frameMsP95: probe.sample.frameMsP95, frameMsMax: probe.sample.frameMsMax,
  checks, allPass,
  shot: shotPath, evidence: join(evidenceDir, "m11-telemetry-3d-probe.json"),
}, null, 2));
if (!allPass) {
  console.error("PROBE FAIL: mindestens ein Check fehlgeschlagen (Beleg ungueltig)");
  process.exit(1);
}
