/**
 * m11-main-resize-nan-probe.mjs — Lane m11-render3d-main-probe-nan (K1 Repro
 * / K4 Abnahme). EINGEFROREN als Werkzeug (max. 2 Edit-Iterationen, Argus).
 *
 * Frage der Lane: liefert der Zielszene-Entry (src/render3d/main.ts) unter
 * einem Resize-Sturm sporadisch NaN in Kamera `projectionMatrix[0]` — wie in
 * ~/games/.evidence/m11-render3d-billboard-punktlicht-tint/billboard-tint-*.json
 * belegt (`proj0: [null, 0, 0, 0]`)?
 *
 * Methode:
 *   Entry `render3d/index.html?sim=bind` (wie die tint-Probe, Auflösung
 *   native 2560×1600), danach `setResolution(1280, 720)` = deren Probe-Moment.
 *   Instanz-Interception an der ECHTEN Kamera (über
 *   __lf3dBillboardAtlasDebug.camera()): Setter für `aspect`/`fov` schreiben
 *   jeden NICHT-FINITEN Wert MIT Stack ins Log; gepatchtes
 *   `updateProjectionMatrix` prüft elements[0] NACH jedem Aufruf (Stack =
 *   Aufrufstelle). Ein rAF-Sampler liest proj0 je Frame (NaN-Zähler je Phase).
 *   Sturm: (A) echte Viewport-Wechsel (page.setViewportSize, 1280×720 ↔
 *   800×600 ↔ 1440×900 ↔ 1024×768) + dispatchte resize-Events, (B)
 *   `__lf3d.setResolution`-Wechsel JE Frame (1280×720 ↔ 960×540, 240 Frames),
 *   (C) kombiniert + Screenshots.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-main-probe-nan/ (kein Deliverable).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "k1");
const OUT = resolve(
  arg("out", join(homedir(), "games/.evidence/m11-render3d-main-probe-nan")),
);
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;
const VIEWPORTS = [
  [1280, 720], [800, 600], [1440, 900], [1024, 768],
];
const SETRES_PAIR = [[1280, 720], [960, 540]];
const PHASE_B_FRAMES = 240;
const PHASE_C_ROUNDS = 8;
const rendererMustNotMatch = /swiftshader|llvmpipe|software/i;

const result = {
  script: "scripts/m11-main-resize-nan-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  entry: "render3d/index.html?sim=bind (main.ts, Game-Entry)",
  phases: {},
  nonFiniteWrites: [], // aspect/fov-Setter + updateProjectionMatrix (mit Stack)
  nanFrames: null, // je Phase: Anzahl Frames mit !Number.isFinite(proj0)
  firstNaN: null, // erster NaN-Moment: Kontext + Stack des letzten Schreibens
  finalProj0: null,
  rendererString: null,
  rendererValid: false,
  errors: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const port = 5700 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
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

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource|Atlas|Sheet|fehlt|nicht ladbar|THREE\.WebGLRenderer/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  // Einlaufen lassen (wie tint-Probe: 240 Frames — Lazy-Bind/Patch-Intervall).
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 240) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));

  // ── Instrumentation: Setter + updateProjectionMatrix an der ECHTEN Kamera ──
  const instrumented = await page.evaluate(() => {
    const cam = window.__lf3dBillboardAtlasDebug.camera();
    if (!cam) return { ok: false, why: "keine Kamera über __lf3dBillboardAtlasDebug" };
    const rec = window.__nanProbeRec = [];
    const clean = (stack) => (stack ?? "")
      .split("\n")
      .filter((l) => l.includes("at "))
      .map((l) => l.trim().replace(/^at /, ""))
      .filter((l) => !/node_modules/.test(l))
      .slice(0, 6);
    for (const prop of ["aspect", "fov", "near", "far", "zoom"]) {
      let v = cam[prop];
      Object.defineProperty(cam, prop, {
        configurable: true,
        get() { return v; },
        set(nv) {
          if (!Number.isFinite(nv)) {
            rec.push({ kind: `set-${prop}`, value: String(nv), stack: clean(new Error().stack) });
          }
          v = nv;
        },
      });
    }
    const orig = cam.updateProjectionMatrix.bind(cam);
    cam.updateProjectionMatrix = function () {
      orig();
      const p0 = this.projectionMatrix.elements[0];
      if (!Number.isFinite(p0)) {
        rec.push({
          kind: "updateProjectionMatrix-NaN",
          value: String(p0),
          aspect: String(this.aspect),
          fov: String(this.fov),
          stack: clean(new Error().stack),
        });
      }
    };
    // rAF-Sampler: proj0 je Frame (NaN-Zähler über window.__nanPhase).
    window.__nanPhase = "settle";
    window.__nanFrames = {};
    window.__nanFirst = null;
    (function tick() {
      const c = window.__lf3dBillboardAtlasDebug.camera();
      if (c) {
        const p0 = c.projectionMatrix.elements[0];
        if (!Number.isFinite(p0)) {
          const ph = window.__nanPhase;
          window.__nanFrames[ph] = (window.__nanFrames[ph] ?? 0) + 1;
          if (!window.__nanFirst) {
            window.__nanFirst = {
              phase: ph,
              proj0: String(p0),
              aspect: String(c.aspect),
              fov: String(c.fov),
              iw: window.innerWidth,
              ih: window.innerHeight,
              lowRes: { ...window.__lf3d.lowRes },
              lastWrites: rec.slice(-3),
            };
          }
        }
      }
      requestAnimationFrame(tick);
    })();
    return { ok: true, aspect: String(cam.aspect), fov: String(cam.fov) };
  });
  if (!instrumented.ok) throw new Error(instrumented.why);
  result.instrumentedAt = instrumented;

  // Probe-Moment der tint-Probe: setResolution(1280, 720).
  await page.evaluate(([w, h]) => window.__lf3d.setResolution(w, h), [VW, VH]);
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 60) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));

  const settleFrames = () => page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 30) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));

  // ── Phase A: echte Viewport-Wechsel + resize-Events (Sturm) ────────────────
  result.phases.A = { viewportChanges: 0, resizes: 0 };
  await page.evaluate(() => { window.__nanPhase = "A-viewport"; });
  for (let i = 0; i < 16; i++) {
    const [w, h] = VIEWPORTS[i % VIEWPORTS.length];
    await page.setViewportSize({ width: w, height: h });
    result.phases.A.viewportChanges++;
    // 3 dispatchte resize-Events pro Wechsel (Sturm — doppelt/ungeordnet).
    result.phases.A.resizes += await page.evaluate(() => {
      for (let k = 0; k < 3; k++) window.dispatchEvent(new Event("resize"));
      return 3;
    });
    await settleFrames();
  }
  await page.setViewportSize({ width: VW, height: VH });
  await settleFrames();

  // ── Phase B: setResolution-Wechsel JE Frame ────────────────────────────────
  await page.evaluate(() => { window.__nanPhase = "B-setres"; });
  result.phases.B = await page.evaluate(([frames, pair]) => new Promise((res) => {
    let n = 0;
    function tick() {
      const [w, h] = pair[n % pair.length];
      window.__lf3d.setResolution(w, h);
      if (++n < frames) requestAnimationFrame(tick); else res({ setResCalls: n });
    }
    requestAnimationFrame(tick);
  }), [PHASE_B_FRAMES, SETRES_PAIR]);
  await page.evaluate(([w, h]) => window.__lf3d.setResolution(w, h), [VW, VH]);
  await settleFrames();

  // ── Phase C: kombiniert (Viewport-Wechsel + setResolution + Screenshots) ───
  await page.evaluate(() => { window.__nanPhase = "C-combined"; });
  result.phases.C = { rounds: 0 };
  for (let i = 0; i < PHASE_C_ROUNDS; i++) {
    const [w, h] = VIEWPORTS[i % VIEWPORTS.length];
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(([rw, rh]) => window.__lf3d.setResolution(rw, rh), SETRES_PAIR[i % 2]);
    await page.screenshot({ path: resolve(OUT, `m11-main-probe-nan-${LABEL}-storm-${i}.png`) });
    result.phases.C.rounds++;
    await settleFrames();
  }
  await page.setViewportSize({ width: VW, height: VH });
  await page.evaluate(([w, h]) => window.__lf3d.setResolution(w, h), [VW, VH]);
  await settleFrames();

  // ── Ernte ───────────────────────────────────────────────────────────────────
  const harvest = await page.evaluate(() => ({
    phases: window.__nanFrames,
    first: window.__nanFirst,
    writes: window.__nanProbeRec.slice(0, 20),
    writesTotal: window.__nanProbeRec.length,
    finalProj0: window.__lf3dBillboardAtlasDebug.camera().projectionMatrix.elements[0],
    finalAspect: String(window.__lf3dBillboardAtlasDebug.camera().aspect),
  }));
  result.nonFiniteWrites = harvest.writes;
  result.nonFiniteWritesTotal = harvest.writesTotal;
  result.nanFrames = harvest.phases;
  result.firstNaN = harvest.first;
  result.finalProj0 = String(harvest.finalProj0);
  result.finalAspect = harvest.finalAspect;

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    status: document.getElementById("lf3d-status")?.textContent ?? null,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !rendererMustNotMatch.test(String(info.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);
  result.statusText = info.status;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

const nanTotal = Object.values(result.nanFrames ?? {}).reduce((t, v) => t + v, 0);
result.nanTotal = nanTotal;
// K1: pass = Sturm gefahren + ehrliche NaN-Zahl (0 NaN ist erst das K4-Tor).
// K4: --gate erwartet 0 NaN.
result.pass = result.errors.length === 0
  && result.rendererValid
  && result.nanFrames !== null
  && (process.argv.includes("--gate") ? nanTotal === 0 : true);

writeFileSync(resolve(OUT, `main-resize-nan-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  nanTotal,
  nanFrames: result.nanFrames,
  firstNaN: result.firstNaN,
  writesTotal: result.nonFiniteWritesTotal,
  writes: result.nonFiniteWrites?.slice(0, 5),
  finalProj0: result.finalProj0,
  finalAspect: result.finalAspect,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
