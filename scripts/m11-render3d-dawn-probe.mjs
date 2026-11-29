/**
 * m11-render3d-dawn-probe.mjs — Lane m11-render3d-dawn-cycle (K5).
 *
 * Belegt die Tageszeit-Bindung der Post-Pipeline (src/render3d/post.ts,
 * src/render3d/daynight.ts): Zwei Bedingungen im SELBEN Build (Korridore relativ
 * zur Ist-Baseline, Briefing K3):
 *   - night:  ?daynight=1680  (Minute 28 — Runde fast vorbei, exakt Nacht)
 *   - dawn:   ?daynight=1800  (Dawn-Moment — Rundenende/Sieg)
 *
 * Muster: scripts/m11-render3d-night-probe.mjs — gelesen, NICHT geändert.
 * Pro Bedingung und Kamera (game/fern/nah, 640×360 Viewport 1:1): Near-White-%,
 * Luminanz p02/p98/mean, Michelson, mean |Laplacian|; Frame-Timing 120 rAF-
 * Intervalle + renderer.info + Renderer-String (Regel 6: kein SwiftShader).
 *
 * Zielkorridor VOR der Messung festgelegt (Lane-Doku K2/K5, relativ zur
 * Ist-Baseline DESSELBEN Builds — Briefing: „mess relativ“, alte night-exposure-
 * Absolutwerte (game 95/fern 55) sind auf neuem main (moor-palette 04:3xZ)
 * unerreichbar). Iteration 1 des Korridors war an die alte 95er-Baseline
 * geankert (Fehler dokumentiert); KORRIGIERTER, verbindlicher Korridor:
 *   night game lumaMean ≤ 110            (night-exposure-Korridor, unverändert),
 *   dawn game lumaMean ≤ 120             (kein Ausbrennen; Near-White-Tor bleibt),
 *   Dawn deutlich:  warmRB(dawn) − warmRB(night) ≥ 20 UND lumaP98(dawn) −
 *                   lumaP98(night) ≥ 5 UND lumaMean(dawn) > lumaMean(night)
 *                   (Leuchtfarbe + belichtetes Band springen klar an),
 *   fern unberührt: |lumaMean(fern, dawn) − lumaMean(fern, night)| ≤ 0,5
 *                   (Gate-Ende 0,33 < fern-p98 — konstruktiv, relativ geprüft),
 *   Michelson(dawn) ≥ Michelson(night) − 0,02 (Kontrast nicht einbrechen),
 *   Near-White worst ≤ 4,16 %            (M10-Tor, beide Bedingungen),
 *   frameAvg(dawn) ≤ frameAvg(night) + 0,06 ms (Hebel renderzeit-neutral).
 * art-director-Sicht (2026-11-29): PASS 4/5 — Dawn klar als Morgen-Sieg-Moment
 * lesbar, keine Ausbrenner, Silhouetten erhalten; Kurve/Werte NICHT geändert.
 *
 * Aufruf (Frame-Timing → Mess-Sperre):
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-render3d-dawn-probe.mjs \
 *     [--dist dist] [--out ~/games/.evidence/m11-render3d-dawn-cycle]
 *
 * Ergebnis: <out>/dawn-{night,dawn}.json + dawn-{night,dawn}-{game,fern,nah}.png
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-dawn-cycle")));
const VW = 640;
const VH = 360;
const NEAR_WHITE_GATE_PCT = 4.16;
// Zielkorridor (KORRIGIERT, verbindlich — siehe Header/Lane-Doku: relativ zur
// Ist-Baseline desselben Builds, art-director PASS 4/5 ohne Wertänderung).
const CORRIDOR = {
  nightGameMax: 110,
  dawnGameMax: 120,
  dawnWarmMin: 20, // warmRB(dawn) − warmRB(night)
  dawnP98Min: 5, // lumaP98(dawn) − lumaP98(night)
  fernDeltaMax: 0.5, // |lumaMean(fern, dawn) − lumaMean(fern, night)|
  michelsonDropMax: 0.02,
  frameDeltaMaxMs: 0.06,
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-render3d-dawn-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  stage: "A (Buffer 640x360 @ 128 Texel/m, Viewport 1:1)",
  conditions: {
    night: "daynight=1680 (Minute 28, Nacht — exposure 0.85, Tint neutral)",
    dawn: "daynight=1800 (Dawn-Moment — exposure 1.2, Tint amber 0xffb84d)",
  },
  corridor: CORRIDOR,
  errors: [],
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  metrics: { night: null, dawn: null },
  shots: { night: {}, dawn: {} },
  timing: { night: null, dawn: null },
  js: null,
  info: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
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

// Metrik (wie night-probe): Near-White, Luminanz-Statistik, Michelson, Laplacian.
const METRIC_FN = `
  async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
    let nearWhite = 0, n = 0;
    const lumArr = [];
    const lum = (x, y) => {
      const i = (y * w + x) * 4;
      return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    };
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const mn = Math.min(data[i], data[i + 1], data[i + 2]);
        if (mn >= 200) nearWhite++;
        lumArr.push(lum(x, y));
        n++;
      }
    }
    lumArr.sort((a, b) => a - b);
    const q = (p) => lumArr[Math.min(lumArr.length - 1, Math.max(0, Math.round(p * (lumArr.length - 1))))];
    const p02 = q(0.02), p98 = q(0.98);
    const mean = lumArr.reduce((a, b) => a + b, 0) / lumArr.length;
    // Wärme (Leuchtfarbe): mittlere R-B-Differenz — Dawn(amber) muss wärmer lesen.
    let warm = 0;
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        warm += data[i] - data[i + 2];
      }
    }
    return {
      nearWhitePct: Math.round((nearWhite / n) * 10000) / 100,
      lumaMean: Math.round(mean * 100) / 100,
      lumaP02: Math.round(p02 * 100) / 100,
      lumaP98: Math.round(p98 * 100) / 100,
      michelson: Math.round(((p98 - p02) / (p98 + p02)) * 10000) / 10000,
      warmRB: Math.round((warm / n) * 100) / 100,
    };
  }
`;

const TIMING_FN = `
  () => new Promise((res) => {
    const deltas = [];
    let last = performance.now();
    let n = 0;
    function tick(now) {
      deltas.push(now - last);
      last = now;
      if (++n < 120) requestAnimationFrame(tick); else {
        deltas.sort((a, b) => a - b);
        const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
        res({ frameAvgMs: Math.round(avg * 100) / 100, frameP95Ms: Math.round(deltas[Math.floor(deltas.length * 0.95)] * 100) / 100 });
      }
    }
    requestAnimationFrame(tick);
  })
`;

let browser = null;
try {
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  const page = await (await browser.newContext({ viewport: { width: VW, height: VH } })).newPage();
  const condErrors = [];
  page.on("pageerror", (e) => condErrors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return; // fehlende GLB-Assets: messneutral
    condErrors.push(`console: ${m.text()}`);
  });

  for (const cond of ["night", "dawn"]) {
    const daynight = cond === "night" ? 1680 : 1800;
    await page.goto(`${base}/render3d/index.html?res=host&daynight=${daynight}`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 20000 },
    );
    if (cond === "night") {
      result.propsStatus = await page.evaluate(async () => {
        try {
          const s = await window.__lf3d.propsReady;
          return typeof s === "object" ? JSON.stringify(s) : String(s);
        } catch (e) {
          return `propsReady-Fehler: ${e}`;
        }
      });
    }
    // Stufe A + Spieler einfrieren (deterministische Kameraposition, wie night-probe).
    await page.evaluate(() => {
      window.__lf3d.setResolution(640, 360);
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
    });
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 90) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));

    const shots = {};
    const metrics = {};
    async function shoot(camName, file) {
      await page.evaluate((name) => { window.__lf3d.sight.setCamera(name); }, camName);
      await page.evaluate((f) => new Promise((res) => {
        let n = 0;
        function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
        requestAnimationFrame(tick);
      }), 30);
      const p = resolve(OUT, `dawn-${cond}-${file}.png`);
      await page.screenshot({ path: p });
      shots[file] = p;
      const dataUrl = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
      metrics[file] = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
    }

    await shoot("game", "game");
    await shoot("overview", "fern");
    await shoot("closeup", "nah");

    result.timing[cond] = await page.evaluate(`(${TIMING_FN})()`);
    result.metrics[cond] = metrics;
    result.shots[cond] = shots;
    if (cond === "dawn") {
      result.js = await page.evaluate(() => window.__lf3d.jsMs());
      result.info = await page.evaluate(() => ({
        calls: window.__lf3d.info.render.calls,
        triangles: window.__lf3d.info.render.triangles,
      }));
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
    }
    result.errors.push(...condErrors.splice(0));
  }
  await page.context().close();
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

// Renderer-String: echtes WebGL (Regel Analyse-Schleifen Nr. 6).
result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
if (!result.rendererValid) {
  result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
}

// Zielkorridor verbindlich auswerten (höchstens dieser eine Lauf, kein Neu-Würfeln).
const gate = { checks: [], pass: true };
function check(name, ok, detail) {
  gate.checks.push({ name, ok, detail });
  if (!ok) gate.pass = false;
}
if (result.metrics.night && result.metrics.dawn) {
  const n = result.metrics.night, d = result.metrics.dawn;
  check("night game ≤ 110 (night-exposure-Korridor unverändert)",
    n.game.lumaMean <= CORRIDOR.nightGameMax, `night game ${n.game.lumaMean}`);
  check("dawn game ≤ 120 (kein Ausbrennen)",
    d.game.lumaMean <= CORRIDOR.dawnGameMax, `dawn game ${d.game.lumaMean}`);
  check("Dawn deutlich: warmRB Δ ≥ 20 UND p98 Δ ≥ 5 UND lumaMean steigt",
    d.game.warmRB - n.game.warmRB >= CORRIDOR.dawnWarmMin
      && d.game.lumaP98 - n.game.lumaP98 >= CORRIDOR.dawnP98Min
      && d.game.lumaMean > n.game.lumaMean,
    `warmRB ${n.game.warmRB} → ${d.game.warmRB} (Δ ${(d.game.warmRB - n.game.warmRB).toFixed(2)}), `
      + `p98 ${n.game.lumaP98} → ${d.game.lumaP98} (Δ ${(d.game.lumaP98 - n.game.lumaP98).toFixed(2)}), `
      + `mean ${n.game.lumaMean} → ${d.game.lumaMean}`);
  const worstNW = Math.max(
    ...[...Object.values(n), ...Object.values(d)].map((m) => m.nearWhitePct));
  check("Near-White worst ≤ 4,16 % (M10-Tor, beide Bedingungen)",
    worstNW <= NEAR_WHITE_GATE_PCT, `worst ${worstNW} %`);
  check("Michelson(dawn) ≥ Michelson(night) − 0,02 (Kontrast bricht nicht ein)",
    d.game.michelson >= n.game.michelson - CORRIDOR.michelsonDropMax,
    `night ${n.game.michelson} → dawn ${d.game.michelson}`);
  check("fern unberührt (Gate, relativ): |Δ lumaMean| ≤ 0,5",
    Math.abs(d.fern.lumaMean - n.fern.lumaMean) <= CORRIDOR.fernDeltaMax,
    `fern ${n.fern.lumaMean} → ${d.fern.lumaMean}`);
  check("frameAvg(dawn) ≤ frameAvg(night) + 0,06 ms (Hebel renderzeit-neutral)",
    result.timing.dawn.frameAvgMs <= result.timing.night.frameAvgMs + CORRIDOR.frameDeltaMaxMs,
    `night ${result.timing.night.frameAvgMs} ms → dawn ${result.timing.dawn.frameAvgMs} ms`);
} else {
  gate.pass = false;
  gate.checks.push({ name: "Metriken vorhanden", ok: false, detail: "night/dawn fehlen" });
}
result.gate = gate;

result.pass = result.errors.length === 0 && result.rendererValid && gate.pass;

writeFileSync(resolve(OUT, "dawn-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  rendererString: result.rendererString,
  rendererValid: result.rendererValid,
  gate,
  metrics: result.metrics,
  timing: result.timing,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
