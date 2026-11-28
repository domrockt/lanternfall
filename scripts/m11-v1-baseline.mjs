#!/usr/bin/env node
/**
 * Lane m11-v1-baseline K2: v1-Referenz-Messwerte pinnen (Dom 20:40Z Punkt 1).
 *
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-v1-baseline.mjs
 *
 * Konsumiert NUR bestehende M10-Instrumente (keine Aenderung an ihnen):
 *   1. scripts/m10-run-determinism.mjs  (3 Seeds bitgleich)
 *   2. scripts/m10-balance-corridor.mjs full (Dom-Korridor)
 *   3. scripts/m10-fullrun-guard.mjs    (6/6 Bosse, Truhen, Sieg, Heap)
 *   4. shots/m10-golden-frame-baseline.json (NUR kopiert; Original ist
 *      bei m10-golden-frame-rebaseline-r4 geclaimed)
 *
 * Schreibt vier Baseline-JSONs nach docs/baselines/ — Wrapper-Format:
 *   { lane, kind, generatedAt, mainCommit, renderer, instrument, data }
 * mainCommit = HEAD-Kurz-SHA bei Erzeugung, renderer = WebGL
 * UNMASKED_RENDERER_WEBGL (Doms Regel: SwiftShader-Belege sind ungueltig).
 *
 * Wenn ein Instrument nicht durchlaeuft, wird der Fehler protokolliert und
 * der Lauf beendet — keine teilweise gueltige Baseline (Ausnahme: das
 * Golden-Frame-Kopieren braucht keinen Lauf).
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { ensureBuild, startServer, loadPlaywright, waitForScene } from "./harness.mjs";

const TMP = `${homedir()}/tmp/m11-v1-baseline`;
const OUT_DIR = "docs/baselines";

function gitShortSha() {
  return String(spawnSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout.trim());
}

/** Renderer-String via kurzer Playwright-Probe (kein flock-nötiges FPS-Ziel). */
async function probeRenderer() {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { chromium } = await loadPlaywright();
    const server = await startServer();
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
      await page.goto(`http://127.0.0.1:${server.port}/?debug=1`, { timeout: 20000 });
      await page.waitForFunction(() => Boolean(window.__lf), { timeout: 20000 });
      await waitForScene(page, "title");
      const r = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
        if (!gl) return null;
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        return dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
      });
      if (r) return r;
      console.warn(`[v1-baseline] Probe ${attempt}: kein WebGL-Renderer.`);
    } catch (e) {
      console.warn(`[v1-baseline] Renderer-Probe Versuch ${attempt} fehlgeschlagen: ${e}`);
    } finally {
      await browser.close().catch(() => {});
      server.stop();
    }
  }
  return null;
}

function writeBaseline(file, kind, instrument, data) {
  writeFileSync(`${OUT_DIR}/${file}`, JSON.stringify({
    lane: "m11-v1-baseline",
    kind,
    generatedAt: new Date().toISOString(),
    mainCommit: gitShortSha(),
    renderer: RENDERER,
    instrument,
    data,
  }, null, 2));
  console.log(`[v1-baseline] geschrieben: ${OUT_DIR}/${file}`);
}

function runInstrument(script, args, label) {
  console.log(`[v1-baseline] Starte ${label}: node ${script} ${args.join(" ")}`);
  const res = spawnSync("node", [script, ...args], { stdio: "inherit", timeout: 1500000 });
  if (res.error) throw new Error(`${label}: Prozessfehler ${res.error.message}`);
  console.log(`[v1-baseline] ${label}: exit=${res.status}`);
  return res.status;
}

ensureBuild();
mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(TMP, { recursive: true });

const RENDERER = await probeRenderer();
console.log(`[v1-baseline] Renderer: ${RENDERER}`);
if (!RENDERER || /swiftshader/i.test(RENDERER)) {
  throw new Error(`Ungueltiger Renderer (${RENDERER}) — Baseline wuerde Doms Regel verletzen. Abbruch.`);
}

// Reihenfolge: erst alle Rohdaten sammeln, dann Metadaten einmalig schreiben.

// 1) Determinismus: 3 Seeds x 2 Reps, 120 Sim-Sekunden, sim-exakt.
runInstrument("scripts/m10-run-determinism.mjs",
  [`--json=${TMP}/m11-v1-determinism-raw.json`], "determinism");

// 2) Balance-Korridor (Dom-Korridor), full = 30-min-Referenz.
// Frische-Pruefung: shots/m10-balance-corridor-full.json kann STALE sein
// (aelterer Lauf) — nie stillschweigend eine alte Datei als Baseline pinnen.
const corridorOut = "shots/m10-balance-corridor-full.json";
const corridorStartedAt = Date.now();
runInstrument("scripts/m10-balance-corridor.mjs", ["full"], "balance-corridor");
const corridorStat = statSync(corridorOut);
if (corridorStat.mtimeMs < corridorStartedAt) {
  throw new Error("balance-corridor hat keine frische Ausgabe geschrieben (vermutlich Crash) — keine stale Baseline.");
}

// 3) Fullrun-Guard: 6/6 Bosse, Truhen, Sieg dawn, Heap (argOf-Parser: --out <pfad>).
const guardOut = `${TMP}/m11-v1-fullrun-guard-raw.json`;
const guardStatus = runInstrument("scripts/m10-fullrun-guard.mjs", ["--out", guardOut], "fullrun-guard");
if (guardStatus !== 0) console.warn("[v1-baseline] WARNUNG: Fullrun-Guard-FAIL — Baseline bleibt als Ist-Stand gepinnt, Befund in Lane-Doku.");

// Schreiben (eine Meta-Berechnung fuer alle vier Dateien).
writeBaseline("m11-v1-determinism.json", "v1-baseline-determinism", "scripts/m10-run-determinism.mjs",
  JSON.parse(readFileSync(`${TMP}/m11-v1-determinism-raw.json`, "utf8")));
writeBaseline("m11-v1-balance-corridor.json", "v1-balance-corridor-baseline", "scripts/m10-balance-corridor.mjs",
  JSON.parse(readFileSync(corridorOut, "utf8")));
writeBaseline("m11-v1-fullrun-guard.json", "v1-fullrun-guard-baseline", "scripts/m10-fullrun-guard.mjs",
  JSON.parse(readFileSync(guardOut, "utf8")));

// 4) Golden-Frame: nur Kopie + Metadaten.
const gfPath = "shots/m10-golden-frame-baseline.json";
if (!existsSync(gfPath)) throw new Error(`${gfPath} fehlt — kein Golden-Frame-Baseline-Kopieren moeglich.`);
writeBaseline("m11-v1-golden-frame.json", "v1-golden-frame-baseline-copy", "shots/m10-golden-frame-baseline.json (nur Kopie)",
  JSON.parse(readFileSync(gfPath, "utf8")));

console.log("[v1-baseline] FERTIG: 4 Baseline-JSONs in docs/baselines/");
