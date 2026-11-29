/**
 * m11-lantern-replace-probe.mjs — Lane m11-render3d-lantern-replace-verify (K4).
 *
 * Belegt den Replace-Fix des Laternen-Shader-Wraps (applyLanternReaction in
 * src/render3d/materials.ts): der Wrap trifft den ersten ECHTEN "void main()".
 * Muster: scripts/m11-render3d-playerlight-probe.mjs — gelesen, NICHT geändert.
 *
 * Pro Lauf (--label before|after, --dist <dist>):
 *  - rendert die Laternen-Szenen wie der Vorgänger-Probe (?sim=bind, Anker,
 *    640x360, Kameras game/overview/closeup) → Screenshots + Kamera-Metriken,
 *  - zählt JS-/Shader-Kompilierfehler der Seite (muss 0 sein),
 *  - GLSL-Kompilcheck in echtem WebGL: Wrap-Output eines Kommentar-main-Shaders
 *    (NEU, Fix) kompiliert; der VORHER-Output (2-main, Befund K1) NICHT,
 *  - optional --compare <dir> --compare-label <label>: Pixel-Diff der Shots
 *    gegen den Vorher-Lauf (identisches Render-Ergebnis auf gepatchten Materialien).
 *
 * KEIN Hebel wird gedreht — reiner Ist-Beleg (Argus 27.11.). Kein FPS-Beleg →
 * OHNE Mess-Sperre.
 *
 * Aufruf:
 *   node scripts/m11-lantern-replace-probe.mjs --label before \
 *     --dist ~/tmp/m11-lantern-replace/dist-before \
 *     --out ~/games/.evidence/m11-render3d-lantern-replace-verify
 *   node scripts/m11-lantern-replace-probe.mjs --label after --dist dist \
 *     --out ~/games/.evidence/m11-render3d-lantern-replace-verify \
 *     --compare ~/games/.evidence/m11-render3d-lantern-replace-verify \
 *     --compare-label before --abnahme shots/abnahme
 *
 * Ergebnis: <out>/lantern-replace-<label>.json + lantern-replace-<label>-{game,nah,fern}.png
 * (--abnahme: Shots zusätzlich als shots/abnahme/m11-lantern-replace-<shot>.png)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-lantern-replace-verify")));
const COMPARE_DIR = arg("compare") ? resolve(arg("compare")) : null;
const COMPARE_LABEL = arg("compare-label", "before");
const ABNAHME_DIR = arg("abnahme") ? resolve(arg("abnahme")) : null;
const NOISE_DIR = arg("noise-baseline") ? resolve(arg("noise-baseline")) : null;
const NOISE_LABEL = arg("noise-label", "after2");
const VW = 640;
const VH = 360;

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

// --- GLSL-Fixtures für den Kompilcheck ---------------------------------------
// Befund-Fall K1: Kommentar-main VOR dem echten Entry.
const COMMENT_CASE_SRC = `// void main() — Legacy-Entry (Kommentar)
precision mediump float;
varying vec3 vWorld;
void main() { gl_FragColor = vec4(vWorld, 1.0); }
`;
// Wrap-Block (identisch zu LANTERN_GLSL in src/render3d/materials.ts, ohne
// führendes "\n" — der Kompilcheck erhält ein "precision"-Präfix).
const LANTERN_GLSL = `uniform vec3 uLanternPos;
uniform vec2 uLanternParams; // x gain, y radius
void main() {
  lfLanternOrigMain();
  float lfD = length(vWorld - uLanternPos);
  float lfL = uLanternParams.x * max(0.0, 1.0 - lfD / uLanternParams.y);
  // Warm-Tint identisch zu Terrain (worldfield.ts) / Billboards (art-director-
  // abgenommen): kühle Nacht-Basis → warme Laterne im Radius.
  vec3 lfWarm = mix(vec3(0.85, 0.95, 1.1), vec3(1.2, 1.05, 0.8), clamp(lfL * 1.4, 0.0, 1.0));
  gl_FragColor.rgb *= (1.0 + lfL) * lfWarm;
}`;
// NACH dem Fix: der ECHTE Entry wird umbenannt (Kommentar bleibt).
const NEW_WRAP_FRAG = COMMENT_CASE_SRC.replace(
  "void main() { gl_FragColor = vec4(vWorld, 1.0); }",
  "void lfLanternOrigMain() { gl_FragColor = vec4(vWorld, 1.0); }",
) + LANTERN_GLSL;
// VOR dem Fix (Befund K1): das Kommentar-Vorkommen wurde umbenannt → 2-main-Shader.
// Wird aus dem Befund-JSON gelesen (replace-befund-before.json, Fall 0).
const BEFUND_JSON = resolve(
  homedir(),
  "games/.evidence/m11-render3d-lantern-replace-verify/replace-befund-before.json",
);

const result = {
  script: "scripts/m11-lantern-replace-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  compare: COMPARE_DIR ? { dir: COMPARE_DIR, label: COMPARE_LABEL, noiseBaseline: NOISE_DIR ? { dir: NOISE_DIR, label: NOISE_LABEL } : null } : null,
  errors: [],
  rendererString: null,
  rendererValid: false,
  consoleErrors: [],
  glslCompileCheck: null,
  metrics: null,
  shots: null,
  info: null,
  pixelDiff: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 5900 + Math.floor(Math.random() * 200);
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

// Kompilcheck in echtem WebGL (Kontext des Probe-Browsers, kein SwiftShader-Beleg —
// Renderer-String kommt separat aus der Szene). Gleiche Source für neu/alt,
// erwartet: NEU kompiliert, ALT (2-main, Befund) nicht.
const GLSL_CHECK_FN = `
  async (newFrag, oldFrag) => {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return { error: "kein WebGL-Kontext" };
    const VS = "void main() { gl_Position = vec4(0.0, 0.0, 0.0, 1.0); }";
    const PRE = "precision mediump float;\\n";
    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      const ok = gl.getShaderParameter(sh, gl.COMPILE_STATUS);
      const log = gl.getShaderInfoLog(sh) || "";
      gl.deleteShader(sh);
      return { ok, log: log.split("\\n").filter((l) => l.trim()).slice(0, 3) };
    }
    const vs = compile(gl.VERTEX_SHADER, VS);
    const neu = compile(gl.FRAGMENT_SHADER, PRE + newFrag);
    const alt = compile(gl.FRAGMENT_SHADER, PRE + oldFrag);
    return { vertex: vs.ok, newWrap: neu, oldWrapBefore: alt };
  }
`;

// Region-Metrik (wie Vorgänger-Probe m11-render3d-playerlight-probe.mjs): Disk
// nahe (Spieler-Umgebung) vs. Ring fern; Wärme (R-B), Near-White, Michelson.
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
    const cx = w / 2, cy = h / 2;
    const rNah = 0.22 * h, rFern = 0.55 * h;
    let nearWhite = 0, n = 0;
    const lumNah = [], lumFern = [], warmNah = [], warmFern = [];
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const mn = Math.min(data[i], data[i + 1], data[i + 2]);
        if (mn >= 200) nearWhite++;
        n++;
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const warm = data[i] - data[i + 2];
        const dx = x - cx, dy = y - cy;
        const r2 = dx * dx + dy * dy;
        if (r2 <= rNah * rNah) { lumNah.push(lum); warmNah.push(warm); }
        else if (r2 >= rFern * rFern) { lumFern.push(lum); warmFern.push(warm); }
      }
    }
    const mean = (a) => a.length ? Math.round((a.reduce((s, v) => s + v, 0) / a.length) * 100) / 100 : 0;
    const michelson = (a) => {
      if (!a.length) return 0;
      const s = [...a].sort((p, q) => p - q);
      const p98 = s[Math.round(0.98 * (s.length - 1))];
      const p02 = s[Math.round(0.02 * (s.length - 1))];
      return Math.round(((p98 - p02) / (p98 + p02)) * 10000) / 10000;
    };
    return {
      lumaMeanNah: mean(lumNah),
      lumaMeanFern: mean(lumFern),
      warmRBNah: mean(warmNah),
      warmRBFern: mean(warmFern),
      warmFleckNah: Math.round((mean(warmNah) - mean(warmFern)) * 100) / 100,
      nearWhitePct: Math.round((nearWhite / n) * 10000) / 100,
    };
  }
`;
const DIFF_FN = `
  async (beforeDataUrl, afterDataUrl) => {
    const load = async (u) => {
      const img = new Image();
      img.src = u;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      cv.getContext("2d").drawImage(img, 0, 0);
      return cv;
    };
    const a = await load(beforeDataUrl), b = await load(afterDataUrl);
    if (a.width !== b.width || a.height !== b.height) {
      return { error: "Groesse ungleich", sizeA: [a.width, a.height], sizeB: [b.width, b.height] };
    }
    const da = a.getContext("2d").getImageData(0, 0, a.width, a.height).data;
    const db = b.getContext("2d").getImageData(0, 0, b.width, b.height).data;
    let diff = 0, diffGt8 = 0, maxCh = 0;
    const n = da.length;
    for (let i = 0; i < n; i += 4) {
      const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
      if (d > 0) diff++;
      if (d > 8) diffGt8++;
      if (d > maxCh) maxCh = d;
    }
    return { pixels: n / 4, diffPixels: diff, diffPct: Math.round((diff / (n / 4)) * 10000) / 100, diffGt8Pixels: diffGt8, diffGt8Pct: Math.round((diffGt8 / (n / 4)) * 10000) / 100, maxChannelDelta: maxCh, pixelgleich: diff === 0 };
  }
`;

let browser = null;
try {
  if (!existsSync(BEFUND_JSON)) throw new Error(`Befund-JSON fehlt: ${BEFUND_JSON}`);
  const befund = JSON.parse(readFileSync(BEFUND_JSON, "utf8"));
  const OLD_WRAP_FRAG = befund.cases.find((c) => c.fall.startsWith("kommentar-main-davor")).ergebnis;

  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  const page = await (await browser.newContext({ viewport: { width: VW, height: VH } })).newPage();
  // Virtuelle Uhr: performance.now UND rAF-Zeitstempel aus EINEM virtuellen Takt
  // (exakt 1/60 s je Frame). Damit ist der Render deterministisch (Sim-Ticks,
  // Flackern, Post-Körnung) → Before/After sind pixelvergleichbar. Ohne das wäre
  // die Szene wanduhr-animiert und ein Cross-Run-Pixel-Diff bedeutungslos.
  await page.addInitScript(() => {
    const vc = { t: 0 };
    const realNow = performance.now.bind(performance);
    performance.now = () => vc.t;
    void realNow;
    const origRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => origRaf(() => {
      vc.t += 1000 / 60;
      cb(vc.t);
    });
  });
  const condErrors = [];
  page.on("pageerror", (e) => condErrors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return; // fehlende GLBs = messneutral
    condErrors.push(`console: ${m.text()}`);
  });
  // ?sim=bind: echte Sim-Kette, Nacht-Exposure-Stand (Default).
  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  // Props laden abwarten (Muster des Vorgänger-Probes) — sonst rennt der
  // GLB-Lade-Race in die Screenshots und überlagert den Build-Vergleich.
  result.propsStatus = await page.evaluate(async () => {
    try {
      const s = await window.__lf3d.propsReady;
      return typeof s === "object" ? JSON.stringify(s) : String(s);
    } catch (e) {
      return `propsReady-Fehler: ${e}`;
    }
  });

  // Szenenzustand settle lassen (~90 Frames wie Muster), Spieler am Anker.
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
  const pixelDiff = {};
  async function shoot(camName, file) {
    await page.evaluate((name) => { window.__lf3d.sight.setCamera(name); }, camName);
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), 30);
    const p = resolve(OUT, `lantern-replace-${LABEL}-${file}.png`);
    await page.screenshot({ path: p });
    shots[file] = p;
    if (ABNAHME_DIR) {
      mkdirSync(ABNAHME_DIR, { recursive: true });
      const ap = resolve(ABNAHME_DIR, `m11-lantern-replace-${file}.png`);
      copyFileSync(p, ap);
      shots[`abnahme:${file}`] = ap;
    }
    if (COMPARE_DIR) {
      const beforeP = resolve(COMPARE_DIR, `lantern-replace-${COMPARE_LABEL}-${file}.png`);
      const afterDataUrl = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
      const beforeDataUrl = `data:image/png;base64,${readFileSync(beforeP).toString("base64")}`;
      pixelDiff[file] = await page.evaluate(`(${DIFF_FN})(${JSON.stringify(beforeDataUrl)}, ${JSON.stringify(afterDataUrl)})`);
      if (NOISE_DIR) {
        // Run-Rauschen-Baseline: ZWEI Läufe desselben Builds gegeneinander —
        // Build-Differenz ist nur belegbar, wenn sie im Run-Rauschen bleibt.
        const noiseP = resolve(NOISE_DIR, `lantern-replace-${NOISE_LABEL}-${file}.png`);
        const noiseDataUrl = `data:image/png;base64,${readFileSync(noiseP).toString("base64")}`;
        pixelDiff[file].noiseSameBuild = await page.evaluate(`(${DIFF_FN})(${JSON.stringify(noiseDataUrl)}, ${JSON.stringify(afterDataUrl)})`);
      }
    }
    const dataUrl = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
    metrics[file] = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
  }

  await shoot("game", "game");
  await shoot("overview", "fern");
  await shoot("closeup", "nah");

  result.info = await page.evaluate(() => ({
    calls: window.__lf3d.info.render.calls,
    triangles: window.__lf3d.info.render.triangles,
  }));
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.metrics = metrics;
  result.shots = shots;
  result.pixelDiff = COMPARE_DIR ? pixelDiff : null;
  result.errors.push(...condErrors);

  // GLSL-Kompilcheck NACH dem Szenenlauf (gleiches Page-Context, eigener Canvas).
  result.glslCompileCheck = await page.evaluate(
    `(${GLSL_CHECK_FN})(${JSON.stringify(NEW_WRAP_FRAG)}, ${JSON.stringify(OLD_WRAP_FRAG)})`,
  );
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

// Kompilcheck-Tor: NEU kompiliert, ALT (2-main) nicht.
if (result.glslCompileCheck) {
  const c = result.glslCompileCheck;
  if (!c.vertex || !c.newWrap?.ok) result.errors.push("NEUer Wrap-Output kompiliert NICHT (sollte kompilieren)");
  if (c.oldWrapBefore?.ok) result.errors.push("VORHER-2-main-Output kompiliert unerwartet (Belegkette bricht)");
} else {
  result.errors.push("GLSL-Kompilcheck fehlgeschlagen");
}

// Pixel-Diff-Tor (nur mit --compare): Mit --noise-baseline gilt das verbindliche
// Kriterium "Build-Differenz bleibt im Run-Rauschen desselben Builds" —
// diffGt8(after,before) ≤ diffGt8(sameBuild2,sameBuild) je Shot UND diffPct ebenso
// (+1 %-Punkt Toleranz). Ohne Baseline: strikte Pixelgleichheit (streng).
if (COMPARE_DIR && result.pixelDiff) {
  for (const [k, v] of Object.entries(result.pixelDiff)) {
    if (v.error) { result.errors.push(`pixelDiff[${k}]: ${v.error}`); continue; }
    if (NOISE_DIR && v.noiseSameBuild && !v.noiseSameBuild.error) {
      const n = v.noiseSameBuild;
      if (v.diffGt8Pct > n.diffGt8Pct + 0.5 || v.diffPct > n.diffPct + 1.0) {
        result.errors.push(`pixelDiff[${k}]: Build-Diff außerhalb Run-Rauschen (gt8 ${v.diffGt8Pct}% vs ${n.diffGt8Pct}%, pct ${v.diffPct}% vs ${n.diffPct}%)`);
      } else {
        v.imRunRauschen = true;
      }
    } else if (!v.pixelgleich) {
      result.errors.push(`pixelDiff[${k}]: ${v.diffPixels} px differs (max ${v.maxChannelDelta})`);
    }
  }
}

result.pass = result.errors.length === 0;

writeFileSync(resolve(OUT, `lantern-replace-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ label: LABEL, pass: result.pass, renderer: result.rendererString, consoleErrors: result.consoleErrors, glslCompileCheck: result.glslCompileCheck, pixelDiff: result.pixelDiff, errors: result.errors }, null, 2));
process.exit(result.pass ? 0 : 1);
