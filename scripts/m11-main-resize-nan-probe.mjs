/**
 * m11-main-resize-nan-probe.mjs — Lane m11-render3d-main-probe-nan (K1 Repro
 * / K4 Abnahme). EINGEFROREN als Werkzeug (2 Edit-Iterationen verbraucht, Argus).
 *
 * Frage der Lane: liefert der Zielszene-Entry (src/render3d/main.ts) sporadisch
 * NaN in Kamera `projectionMatrix[0]` — belegt in
 * ~/games/.evidence/m11-render3d-billboard-punktlicht-tint/billboard-tint-*.json
 * (`proj0: [null, 0, 0, 0]`, Screenshots schwarz).
 *
 * Methode (v2, nach Baseline-Lauf): Boot `render3d/index.html?sim=bind`
 * (native 2560×1600, wie tint-Probe) + 240-Frame-Settle, DANN die EXAKTE
 * Tint-Probe-Abfolge als Repro: Material-Traverse → Licht-Snapshot →
 * `setResolution(1280,720)` + `setCamera("ground")` → 60 Frames + Shot →
 * Uniform-Detach → 60 Frames + Shot → A/B-Eval-Replikat. Während ALLEM ist die
 * Kamera instrumentiert: Setter für aspect/fov/near/far/zoom loggen JEDEN
 * Schreibvorgang mit Stack; gepatchtes `updateProjectionMatrix` prüft
 * elements[0] NACH jedem Aufruf (Stack = Aufrufstelle); gepatchtes
 * `Matrix4.makePerspective` am Instanz-Objekt fängt NaN-Argumente mit Stack.
 * rAF-Sampler liest proj0 je Frame (NaN-Zähler je Phase).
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
const rendererMustNotMatch = /swiftshader|llvmpipe|software/i;

const result = {
  script: "scripts/m11-main-resize-nan-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  entry: "render3d/index.html?sim=bind (main.ts, Game-Entry, tint-Probe-Abfolge)",
  phases: {},
  camWrites: [], // JEDE aspect/fov/near/far/zoom-Schreibung (mit Stack)
  nanProjCalls: [], // updateProjectionMatrix/makePerspective mit NaN (mit Stack)
  nanFrames: null,
  firstNaN: null,
  abReplica: null,
  shotMeans: {},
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
  // Instrumentation VOR dem Settle: erste Frames rendern lassen (Kamera im
  // onBeforeRender erfasst), dann Interception — der 240-Frame-Settle der
  // tint-Probe läuft damit VOLL instrumentiert.
  const settleFrames = (n) => page.evaluate((f) => new Promise((res) => {
    let k = 0;
    function tick() { if (++k < f) requestAnimationFrame(tick); else res(k); }
    requestAnimationFrame(tick);
  }), n);
  await settleFrames(5);

  // ── Instrumentation an der ECHTEN Kamera (Instanz-Interception) ────────────
  const instrumented = await page.evaluate(() => {
    const cam = window.__lf3dBillboardAtlasDebug.camera();
    if (!cam) return { ok: false, why: "keine Kamera über __lf3dBillboardAtlasDebug" };
    const writes = (window.__camWrites = []);
    const nanCalls = (window.__nanCalls = []);
    const clean = (stack) => (stack ?? "")
      .split("\n")
      .filter((l) => l.includes("at "))
      .map((l) => l.trim().replace(/^at /, ""))
      .filter((l) => !/node_modules/.test(l))
      .slice(0, 8);
    for (const prop of ["aspect", "fov", "near", "far", "zoom"]) {
      let v = cam[prop];
      Object.defineProperty(cam, prop, {
        configurable: true,
        get() { return v; },
        set(nv) {
          writes.push({ prop, value: String(nv), stack: clean(new Error().stack) });
          v = nv;
        },
      });
    }
    let pm = cam.projectionMatrix;
    Object.defineProperty(cam, "projectionMatrix", {
      configurable: true,
      get() { return pm; },
      set(nv) {
        writes.push({ prop: "projectionMatrix", value: nv ? "assigned" : String(nv), stack: clean(new Error().stack) });
        pm = nv;
        if (pm) patchMake(pm);
      },
    });
    function patchMake(m) {
      if (m.__patched) return;
      m.__patched = true;
      const origMake = m.makePerspective.bind(m);
      m.makePerspective = function (left, right, top, bottom, near, far) {
        const args = [left, right, top, bottom, near, far];
        if (args.some((a) => !Number.isFinite(a))) {
          nanCalls.push({
            kind: "makePerspective-NaN",
            args: args.map((a) => String(a)),
            stack: clean(new Error().stack),
          });
        }
        return origMake(left, right, top, bottom, near, far);
      };
    }
    patchMake(pm);
    const origUpm = cam.updateProjectionMatrix.bind(cam);
    cam.updateProjectionMatrix = function () {
      origUpm();
      const p0 = this.projectionMatrix.elements[0];
      if (!Number.isFinite(p0)) {
        nanCalls.push({
          kind: "updateProjectionMatrix-NaN",
          value: String(p0),
          aspect: String(this.aspect),
          fov: String(this.fov),
          near: String(this.near),
          stack: clean(new Error().stack),
        });
      }
    };
    // rAF-Sampler: proj0 je Frame an der Kamera-INSTANZ (friert nicht —
    // dasselbe Objekt, auch wenn das Billboard-Mesh nicht mehr zeichnet).
    window.__nanPhase = "settle";
    window.__nanFrames = {};
    window.__nanFirst = null;
    (function tick() {
      const p0 = cam.projectionMatrix.elements[0];
      if (!Number.isFinite(p0)) {
        const ph = window.__nanPhase;
        window.__nanFrames[ph] = (window.__nanFrames[ph] ?? 0) + 1;
        if (!window.__nanFirst) {
          window.__nanFirst = {
            phase: ph,
            proj0: String(p0),
            aspect: String(cam.aspect),
            fov: String(cam.fov),
            near: String(cam.near),
            zoom: String(cam.zoom),
            pos: cam.position.toArray().map(String),
            lastWrites: writes.slice(-3),
            lastNanCalls: nanCalls.slice(-3),
          };
        }
      }
      requestAnimationFrame(tick);
    })();
    return { ok: true, aspect: String(cam.aspect), fov: String(cam.fov) };
  });
  if (!instrumented.ok) throw new Error(instrumented.why);
  result.instrumentedAt = instrumented;

  // Einlaufen lassen (wie tint-Probe: 240 Frames — Lazy-Bind/Patch-Intervall).

  // ── Tint-Probe-Abfolge EXAKT (Repro) ────────────────────────────────────────
  await page.evaluate(() => { window.__nanPhase = "settle"; });
  await settleFrames(235);
  await page.evaluate(() => { window.__nanPhase = "tint-traverse"; });
  await page.evaluate(() => {
    const scene = window.__lf3dBillboardAtlasDebug.scene();
    const out = [];
    scene.traverse((o) => {
      const mat = o.material;
      if (!mat) return;
      const list = Array.isArray(mat) ? mat : [mat];
      for (const m of list) {
        if (!m.uniforms) continue;
        const src = typeof m.fragmentShader === "string" ? m.fragmentShader : "";
        out.push({
          matType: m.type,
          fp: `${Object.keys(m.uniforms).slice(0, 6).join(",")} | ${src.slice(0, 48).replace(/\s+/g, " ")}`,
          lfWispApplied: !!m.userData.lfWispApplied,
          shaderHasUWisp: src.includes("uWispLights"),
          uniformHasUWisp: !!m.uniforms.uWispLights,
        });
      }
    });
    return out.length;
  });
  await page.evaluate(() => {
    const scene = window.__lf3dBillboardAtlasDebug.scene();
    let wisp = null;
    scene.traverse((o) => {
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (!m.uniforms) continue;
        if (!wisp && m.uniforms.uWispLights) {
          wisp = m.uniforms.uWispLights.value.map((u) => ({ x: u.x, y: u.y, z: u.z, w: u.w }));
        }
      }
    });
    return wisp ? wisp.length : 0;
  });

  await page.evaluate(() => { window.__nanPhase = "tint-setres+ground"; });
  await page.evaluate(([res]) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("ground");
  }, [VW, VH]);
  await settleFrames(60);
  await page.screenshot({ path: resolve(OUT, `m11-main-probe-nan-${LABEL}-tint-ground-on.png`) });

  await page.evaluate(() => { window.__nanPhase = "tint-detach"; });
  await page.evaluate(() => {
    const T = window.__lf3dBillboardAtlasDebug.THREE;
    const scene = window.__lf3dBillboardAtlasDebug.scene();
    let n = 0;
    scene.traverse((o) => {
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (m.uniforms && m.uniforms.uBlocks) {
          const z4 = () => Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 0));
          m.uniforms.uWispLights = { value: z4() };
          m.uniforms.uPilzLights = { value: Array.from({ length: 3 }, () => new T.Vector4(0, 0, 0, 0)) };
          n++;
        }
      }
    });
    return n;
  });
  await settleFrames(60);
  await page.screenshot({ path: resolve(OUT, `m11-main-probe-nan-${LABEL}-tint-ground-off.png`) });

  // A/B-Eval-Replikat: liest cam.projectionMatrix wie die tint-Probe.
  await page.evaluate(() => { window.__nanPhase = "tint-abeval"; });
  result.abReplica = await page.evaluate(() => {
    const cam = window.__lf3dBillboardAtlasDebug.camera();
    return {
      camType: cam ? cam.type : String(cam),
      camPos: cam && cam.position ? cam.position.toArray() : null,
      mwi0: cam ? Array.from(cam.matrixWorldInverse.elements.slice(0, 4)) : null,
      proj0: cam ? Array.from(cam.projectionMatrix.elements.slice(0, 4)) : null,
      aspectLive: String(cam.aspect),
      status: document.getElementById("lf3d-status")?.textContent ?? null,
    };
  });

  // Sturm (Phasen A/B/C aus v1) NACH der Tint-Abfolge — K4-Tor deckt beides.
  await page.evaluate(() => { window.__nanPhase = "A-viewport"; });
  const VIEWPORTS = [[1280, 720], [800, 600], [1440, 900], [1024, 768]];
  result.phases.A = { viewportChanges: 0, resizes: 0 };
  for (let i = 0; i < 16; i++) {
    const [w, h] = VIEWPORTS[i % VIEWPORTS.length];
    await page.setViewportSize({ width: w, height: h });
    result.phases.A.viewportChanges++;
    result.phases.A.resizes += await page.evaluate(() => {
      for (let k = 0; k < 3; k++) window.dispatchEvent(new Event("resize"));
      return 3;
    });
    await settleFrames(30);
  }
  await page.setViewportSize({ width: VW, height: VH });
  await page.evaluate(([w, h]) => window.__lf3d.setResolution(w, h), [VW, VH]);
  await settleFrames(30);

  await page.evaluate(() => { window.__nanPhase = "B-setres"; });
  result.phases.B = await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() {
      const [w, h] = n % 2 ? [960, 540] : [1280, 720];
      window.__lf3d.setResolution(w, h);
      if (++n < 240) requestAnimationFrame(tick); else res({ setResCalls: n });
    }
    requestAnimationFrame(tick);
  }));
  await page.evaluate(([w, h]) => window.__lf3d.setResolution(w, h), [VW, VH]);
  await settleFrames(30);

  // ── Ernte ───────────────────────────────────────────────────────────────────
  const harvest = await page.evaluate(() => ({
    phases: window.__nanFrames,
    first: window.__nanFirst,
    writes: window.__camWrites,
    nanCalls: window.__nanCalls.slice(0, 10),
    nanCallsTotal: window.__nanCalls.length,
    finalProj0: window.__lf3dBillboardAtlasDebug.camera().projectionMatrix.elements[0],
    finalAspect: String(window.__lf3dBillboardAtlasDebug.camera().aspect),
  }));
  result.camWrites = harvest.writes;
  result.nanProjCalls = harvest.nanCalls;
  result.nanProjCallsTotal = harvest.nanCallsTotal;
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
// K1: pass = Lauf sauber gefahren (NaN-Zahl ist das EHRliche Ergebnis, 0 NaN
// ist erst das K4-Tor mit --gate).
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
  camWrites: result.camWrites,
  nanProjCalls: result.nanProjCalls,
  nanProjCallsTotal: result.nanProjCallsTotal,
  abReplica: result.abReplica,
  finalProj0: result.finalProj0,
  finalAspect: result.finalAspect,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
