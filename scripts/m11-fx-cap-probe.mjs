/**
 * m11-fx-cap-probe.mjs — Lane m11-render3d-fx-cap-500 (K1 Vorher / K3 Nachher).
 *
 * Chaos-Messlauf fuer die Effekt-Ebene auf dem ECHTEN Game-Entry
 * (dist/render3d/index.html?sim=bind&probe=1&res=host — main.ts, echte
 * FxLayer am echten Fx-Ring). Die Bind-Sim hat keinen Kampf (Brücke emittiert
 * nur SPAWN/DEATH aus SoA-Deltas, kein HIT), deshalb wird die Minute-25-
 * Ereignislast deterministisch am VERTRAGSRAND in den echten Ring gepusht —
 * Lastmodell "500-Gegner-Chaos": je Frame 30 HIT + 10 DEATH (Halfte nah
 * 2..9 m, Haelfte fern 12..40 m um den Spieler) plus LevelUp-Ring alle 2 s.
 * Bei TTL hit 0.12 s / death 0.45 s ist die Billboard-Gruppe damit gesaettigt
 * (Ring-Cursor wrappt staendig) — genau die Dichte, die gestaffelt werden soll.
 *
 * Gemessen je Lauf (JSON): liveQuads/liveRings (Mittel/Max), consumed/s,
 * droppedQuads/droppedRings, Draw-Calls- und Triangles-Delta (Chaos vs. FX
 * idle), fx.update-JS-ms. KEINE FPS-Messung → ohne flock.
 *
 * Aufruf:
 *   node scripts/m11-fx-cap-probe.mjs --tag before|after [--seconds 6]
 * Ergebnis: ~/games/.evidence/m11-render3d-fx-cap-500/fx-cap-<tag>.json
 *           chaos-<tag>.png
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const require = createRequire(import.meta.url);
const DIST = resolve(arg("dist", "dist"));
const TAG = String(arg("tag", "before"));
const SECONDS = Number(arg("seconds", "6"));
const OUT = resolve(homedir(), "games/.evidence/m11-render3d-fx-cap-500");

const result = {
  script: "scripts/m11-fx-cap-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  entry: "dist/render3d/index.html?sim=bind&probe=1&res=host (ECHTER Game-Entry, main.ts)",
  load: {
    perFrame: { hit: 30, death: 10 },
    nearRadiusM: [2, 9],
    farRadiusM: [12, 40],
    levelUpEveryFrames: 120,
    note: "Minute-25-Chaos am Vertragsrand (Bind-Sim hat keinen Kampf) — deterministisch ohne RNG",
  },
  simSource: { injected: false, kind: null, label: null },
  errors: [],
  rendererString: null,
  rendererValid: false,
  idle: null,
  chaos: null,
  idleAfter: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build ausführen.`);
  process.exit(1);
}

const port = 5900 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "pipe" });
server.on("error", (e) => console.error("[probe] server spawn error:", String(e)));
server.stderr?.on("data", (d) => { if (String(d).includes("Traceback")) console.error("[probe] server stderr:", String(d)); });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

let browser = null;
let lastFailedUrl = "";
try {
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    const t = m.text();
    if (m.type() !== "error") return;
    if (/Failed to load resource.*404/.test(t) && /\/v2\/props\//.test(lastFailedUrl)) return;
    result.errors.push(`console: ${t}`);
  });
  page.on("response", (r) => { if (r.status() >= 400) lastFailedUrl = r.url(); });
  await page.goto(`${base}/render3d/index.html?sim=bind&probe=1&res=host`, { waitUntil: "load" });

  await page.waitForFunction(() => !!window.__lf3d, { timeout: 20000 });
  await page.waitForFunction(() => window.__lf3d.simSource.injected === true, { timeout: 10000 });
  result.simSource = await page.evaluate(() => ({
    injected: window.__lf3d.simSource.injected,
    kind: window.__lf3d.simSource.kind,
    label: window.__lf3d.simSource.label,
  }));

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Warmup, dann FX-idle-Baseline (Ring leer, keine Glows lebendig):
  await page.waitForTimeout(2500);
  result.idle = await page.evaluate(() => ({
    calls: window.__lf3d.info.render.calls,
    tris: window.__lf3d.info.render.triangles,
    fx: window.__lf3d.fx.state(),
  }));
  if (result.idle.fx.liveQuads !== 0 || result.idle.fx.liveRings !== 0) {
    // kurz warten bis alles verklungen ist, erneut lesen
    await page.waitForTimeout(1600);
    result.idle = await page.evaluate(() => ({
      calls: window.__lf3d.info.render.calls,
      tris: window.__lf3d.info.render.triangles,
      fx: window.__lf3d.fx.state(),
    }));
  }

  // Chaos-Treiber: rAF-Loop in-page, je Frame deterministische Event-Batch.
  await page.evaluate((seconds) => {
    const PX = 32; // v1-Pixel pro Meter (src/sim/units.ts)
    const ring = window.__lf3d.fx.ring;
    let frame = 0;
    const start = performance.now();
    window.__fxCapChaos = { done: false, frames: 0 };
    function batch() {
      const p = window.__lf3d.probePos();
      const push = (kind, dx, dz, dmg) => {
        const x = Math.round((p.x + dx) * PX);
        const y = Math.round((p.z + dz) * PX);
        if (kind === 0) ring.pushHit(start + frame, frame, x, y, dmg);
        else ring.pushDeath(start + frame, frame, x, y);
      };
      // 30 HIT: 15 nah (2..9 m), 15 fern (12..40 m) — goldener Winkel verteilt
      for (let i = 0; i < 30; i++) {
        const far = i >= 15;
        const a = i * 2.399963 + frame * 0.013;
        const r = far ? 12 + ((i * 7 + frame) % 28) : 2 + ((i * 5 + frame) % 7);
        push(0, Math.cos(a) * r, Math.sin(a) * r, 10 + (i % 20));
      }
      // 10 DEATH: 4 nah, 6 fern
      for (let i = 0; i < 10; i++) {
        const far = i >= 4;
        const a = i * 2.399963 + 1.1 + frame * 0.007;
        const r = far ? 12 + ((i * 11 + frame) % 28) : 2 + ((i * 3 + frame) % 7);
        push(1, Math.cos(a) * r, Math.sin(a) * r, 0);
      }
      // LevelUp-Ring alle 120 Frames am Spieler-Anker
      if (frame % 120 === 0) ring.pushLevelUp(start + frame, 30);
      frame++;
      window.__fxCapChaos.frames = frame;
      if ((performance.now() - start) / 1000 < seconds) {
        requestAnimationFrame(batch);
      } else {
        window.__fxCapChaos.done = true;
      }
    }
    requestAnimationFrame(batch);
  }, SECONDS);

  // Statistik-Sampler 10 Hz waehrend des Chaos
  const samples = [];
  const sampler = setInterval(() => {
    page.evaluate(() => ({
      fx: window.__lf3d.fx.state(),
      rendered: window.__lf3d.fx.metrics.renderedQuads,
      renderedRings: window.__lf3d.fx.metrics.renderedRings,
      capSkipped: window.__lf3d.fx.metrics.capSkippedQuads,
      lodSkipped: window.__lf3d.fx.metrics.lodSkippedQuads,
      calls: window.__lf3d.info.render.calls,
      tris: window.__lf3d.info.render.triangles,
      fxJsMs: window.__lf3d.fx.jsMs(),
    })).then((s) => samples.push(s)).catch(() => {});
  }, 100);

  // Peak-Shot mitten im Chaos
  await page.waitForTimeout(Math.round(SECONDS * 1000 / 2));
  await page.screenshot({ path: resolve(OUT, `chaos-${TAG}.png`) });

  await page.waitForFunction(() => window.__fxCapChaos && window.__fxCapChaos.done, { timeout: (SECONDS + 15) * 1000 });
  clearInterval(sampler);
  await page.waitForTimeout(150);

  result.chaos = await page.evaluate(() => ({
    frames: window.__fxCapChaos.frames,
    metrics: {
      consumed: window.__lf3d.fx.metrics.consumed,
      droppedQuads: window.__lf3d.fx.metrics.droppedQuads,
      droppedRings: window.__lf3d.fx.metrics.droppedRings,
    },
    fxJsMs: window.__lf3d.fx.jsMs(),
  }));
  result.chaos.samples = samples.length;
  const liveQ = samples.map((s) => s.fx.liveQuads);
  const liveR = samples.map((s) => s.fx.liveRings);
  const callsMax = Math.max(...samples.map((s) => s.calls));
  const trisMax = Math.max(...samples.map((s) => s.tris));
  result.chaos.stats = {
    liveQuads: { mean: +(liveQ.reduce((a, b) => a + b, 0) / liveQ.length).toFixed(1), max: Math.max(...liveQ) },
    liveRings: { mean: +(liveR.reduce((a, b) => a + b, 0) / liveR.length).toFixed(2), max: Math.max(...liveR) },
    renderedQuads: {
      mean: +(samples.reduce((a, s) => a + s.rendered, 0) / samples.length).toFixed(1),
      max: Math.max(...samples.map((s) => s.rendered)),
    },
    renderedRingsMax: Math.max(...samples.map((s) => s.renderedRings)),
    capSkippedMean: +(samples.reduce((a, s) => a + s.capSkipped, 0) / samples.length).toFixed(1),
    lodSkippedMean: +(samples.reduce((a, s) => a + s.lodSkipped, 0) / samples.length).toFixed(1),
    callsMax,
    trisMax,
    callsDeltaFx: callsMax - result.idle.calls,
    trisDeltaFx: trisMax - result.idle.tris,
    consumedPerS: +(result.chaos.metrics.consumed / SECONDS).toFixed(1),
    fxJsMsMax: +result.chaos.fxJsMs.max.toFixed(3),
  };

  // Idle nach dem Chaos (alles verklungen) — zweites Referenz-Signal
  await page.waitForTimeout(1600);
  result.idleAfter = await page.evaluate(() => ({
    calls: window.__lf3d.info.render.calls,
    tris: window.__lf3d.info.render.triangles,
    fx: window.__lf3d.fx.state(),
  }));

  // FREEZE-BURST (K3-Lesbarkeitsbeleg): EIN statischer Satz von 128
  // CHEST-Glows an FIXEN Positionen im sichtbaren Grundband (5,5..13,5 m ab
  // Kamera, 8 Reihen × 16 Spalten). Beide Laeufe pushen EXAKT denselben Satz:
  // Vorher (Cap/LOD aus) werden alle 128 gerendert, Nachher haelt das Cap 64
  // → die fernere Haelfte entfaellt (Cap greift fernste-Band-zuerst). Der
  // Bildunterschied zeigt genau die Cap-Wirkung, nicht Szenen-Zufall.
  await page.evaluate(() => {
    const PX = 32;
    const p = window.__lf3d.probePos();
    const ring = window.__lf3d.fx.ring;
    for (let i = 0; i < 128; i++) {
      const col = i % 16;
      const row = Math.floor(i / 16);
      const x = Math.round((p.x - 7.5 + col * 1.0) * PX);
      const z = Math.round((p.z - 4.5 + row * 1.15) * PX);
      ring.pushChest(7000 + i, x, z);
    }
  });
  await page.waitForTimeout(500);
  result.freeze = await page.evaluate(() => ({
    metrics: {
      consumed: window.__lf3d.fx.metrics.consumed,
      liveQuads: window.__lf3d.fx.metrics.liveQuads,
      renderedQuads: window.__lf3d.fx.metrics.renderedQuads,
      lodSkippedQuads: window.__lf3d.fx.metrics.lodSkippedQuads,
      capSkippedQuads: window.__lf3d.fx.metrics.capSkippedQuads,
    },
  }));
  await page.screenshot({ path: resolve(OUT, `chaos-${TAG}-freeze.png`) });

  const st = result.chaos.stats;
  result.gates = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    jsErrors: { value: result.errors.length, limit: 0, pass: result.errors.length === 0 },
    chaosLive: { value: { q: st.liveQuads.max, r: st.liveRings.max }, pass: st.liveQuads.max > 0 && st.liveRings.max > 0 },
    consumed: { value: st.consumedPerS, pass: st.consumedPerS > 1000 },
    samples: { value: samples.length, pass: samples.length >= 20 },
  };
  result.pass = Object.values(result.gates).every((g) => g.pass);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

writeFileSync(resolve(OUT, `fx-cap-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ tag: TAG, pass: result.pass, stats: result.chaos ? result.chaos.stats : null, gates: result.gates, errors: result.errors }, null, 2));
process.exit(result.pass ? 0 : 1);
