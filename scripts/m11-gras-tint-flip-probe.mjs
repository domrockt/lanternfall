#!/usr/bin/env node
/**
 * m11-gras-tint-flip-probe.mjs — Lane m11-render3d-gras-tint-flip-entkopplung (K0+K2).
 *
 * Messauftrag (KEIN Produktionscode): Ist `vTint` im Gras-Shader an das
 * Spiegel-Bit gekoppelt?  Befund der Vorgaenger-Lane
 * `m11-render3d-gras-fernband-varianten-8` (AD-Befund 4): gespiegelte Halme
 * wirken systematisch 0-6 % heller, weil `flipU = step(0.5, ph)` und
 * `vTint = ph` dieselbe Instanz-Hash-Zahl sind.
 *
 * Messung (Definition in der Lane-Doku fixiert):
 *  - Frame: `src/render3d/index.html?sim=bind&post=0` (roher Shader-Ausgang,
 *    kein Bloom/Tonemap — dort sitzt der Tint-Term), Spiel-Kamera, Pose p0
 *    (Spawn), Viewports 1280x720 und 640x360. rAF-Timestamp eingefroren
 *    (Sim/Wind stehen -> derselbe Frame reproduzierbar); HUD-Statustext vor
 *    dem Schuss versteckt.
 *  - KLASSIFIKATION AUS DEM SHADER, NICHT AUS JS: derselbe Frame wird ein
 *    zweites Mal gerendert, dabei gibt der Probe-Patch (nur im Page-Speicher)
 *    `vec4(flipU, vTint, 0.5, 1)` aus, Alpha-Test bleibt, alle anderen
 *    Szenenobjekte sind ausgeblendet (Hintergrund schwarz). Damit ist jedes
 *    Gras-Pixel exakt dem Shader-Flip-Bit und seinem Tint zugeordnet.
 *    (Grund: der GLSL-`fract(sin(x*1e4)*4e4)`-Hash ist in JS-Doubles NICHT
 *    reproduzierbar — ein JS-Nachbau klassifiziert zufaellig, K0-Befund.)
 *  - `dluma` = (mean_luma(flip=1) - mean_luma(flip=0)) / mean_luma(flip=0)
 *    * 100 % ueber alle Gras-Pixel desselben Frames.
 *  - Determinismus: zwei volle Frames, sha256. Feld-Varianz aus denselben
 *    Gras-Pixeln. `near_repeat` aus der Instanzliste (6..30 m, naechster
 *    Nachbar < 0,9 m, gleiche Silhouette = aVariant) — aVariant/flipU bleiben
 *    laut Auftrag bitgleich, die Zahl muss vor/nach identisch sein.
 *
 * Gate (fixiert): Repro wenn |dluma| >= 1,0 % (K0); Fix-Gate |dluma| <= 1,0 %
 * in BEIDEN Viewports (K2). Renderer muss Mesa/ANGLE-Intel sein (SwiftShader
 * = ungueltig). KEINE FPS-Messung hier (kein flock noetig).
 *
 * Aufruf:
 *   node scripts/m11-gras-tint-flip-probe.mjs --label before --runs 2
 *   node scripts/m11-gras-tint-flip-probe.mjs --label after  --runs 2
 */
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, copyFileSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const RUNS = Number(arg("runs", "2"));
const REPO = resolve(new URL("..", import.meta.url).pathname);
const OUT = resolve(REPO, "shots/abnahme");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-gras-tint-flip-entkopplung");
const PORT = 7100 + Math.floor(Math.random() * 80);
const BASE = `http://127.0.0.1:${PORT}`;
const QUERY = "?sim=bind&post=0";
const PREFIX = `m11-gras-tint-flip-${LABEL}`;
const NEAR_BAND_M = 10;

/** Viewports: 640 nativ (4x-Crop fuer Sicht) und 1280x720 Spielerblick. */
const VIEWS = [
  { vw: 640, vh: 360, scale: 4 },
  { vw: 1280, vh: 720, scale: 2 },
];

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "ignore"] },
);

async function waitReady() {
  for (let i = 0; i < 160; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("vite dev server nicht bereit");
}

async function frames(page, n = 3) {
  await page.evaluate((count) => new Promise((res) => {
    let i = 0;
    function tick() { if (++i < count) requestAnimationFrame(tick); else res(i); }
    requestAnimationFrame(tick);
  }), n);
}

/** Instanzdaten: Ursprünge, aVariant, Distanzen (nur fuer near_repeat/Bericht). */
async function sceneProbe(page) {
  return page.evaluate(() => {
    const scene = window.__lf3d?.chest?.stage?.mesh?.parent;
    let mesh = null;
    scene?.traverse?.((o) => { if (!mesh && o?.name === "grass-mesh") mesh = o; });
    if (!mesh) return { error: "kein grass-mesh in der Szene" };
    const arr = mesh.instanceMatrix?.array;
    const variants = mesh.geometry?.getAttribute?.("aVariant")?.array;
    if (!arr || !variants) return { error: "Instanzmatrix/aVariant fehlt" };
    const count = mesh.count;
    const player = window.__lf3d.simSource.player();
    const pts = [];
    let near = 0;
    for (let i = 0; i < count; i++) {
      const x = arr[i * 16 + 12];
      const z = arr[i * 16 + 14];
      const d = Math.hypot(x - player.x, z - player.z);
      if (d <= 10) near++;
      if (d >= 6 && d <= 30) pts.push({ x, z, v: Math.round(variants[i]) });
    }
    let same = 0, pairs = 0;
    for (let i = 0; i < pts.length; i++) {
      let best = Infinity, bestJ = -1;
      for (let j = 0; j < pts.length; j++) {
        if (i === j) continue;
        const dd = (pts[i].x - pts[j].x) ** 2 + (pts[i].z - pts[j].z) ** 2;
        if (dd < best) { best = dd; bestJ = j; }
      }
      if (bestJ < 0 || Math.sqrt(best) > 0.9) continue;
      pairs++;
      if (pts[i].v === pts[bestJ].v) same++;
    }
    return {
      instances_total: count,
      instances_near_10m: near,
      instances_far_ring: pts.length,
      near_repeat_variant: pairs ? Math.round((10000 * same) / pairs) / 10000 : null,
      near_pairs: pairs,
    };
  });
}

async function drawCalls(page) {
  return page.evaluate(() => new Promise((res) => {
    const samples = [];
    let n = 0;
    function tick() {
      const info = window.__lf3d.info;
      samples.push({ calls: info.render.calls, tris: info.render.triangles });
      if (++n < 60) requestAnimationFrame(tick);
      else {
        const avg = (k) => Math.round((samples.reduce((a, s) => a + s[k], 0) / samples.length) * 10) / 10;
        res({ calls: avg("calls"), triangles: avg("tris") });
      }
    }
    requestAnimationFrame(tick);
  }));
}

/**
 * Uhr einfrieren: rAF-Timestamp konstant. Der Frame-Loop rechnet
 * `dt = now - last` aus dem rAF-Timestamp -> Sim/AnimTime/Wind stehen, der
 * Frame ist reproduzierbar. Der ERSTE Frame nach dem Patch bekommt noch den
 * echten Zeitstempel (sonst negatives dt), danach immer denselben.
 */
async function freezeClock(page) {
  return page.evaluate(() => {
    const orig = window.requestAnimationFrame.bind(window);
    let fixed = null;
    window.requestAnimationFrame = (cb) => orig((now) => {
      if (fixed === null) fixed = now;
      cb(fixed);
    });
    window.__probeRaf = orig;
    return true;
  });
}

/** HUD-Statustext (calls/tris) ausblenden — sonst aendert er den Frame-Hash. */
async function hideStatus(page) {
  return page.evaluate(() => {
    const s = document.getElementById("lf3d-status");
    if (s) s.style.visibility = "hidden";
    return !!s;
  });
}

/**
 * Probe-Patch NUR im Page-Speicher: `vTint` im Fragment auf 0,5 pinnen
 * (gleicher Shader, sonst bitgleich). Kontrollframe fuer die gepaarte
 * Tint-Messung; danach zuruecksetzen.
 */
async function setConstTint(page, on) {
  return page.evaluate((enable) => {
    const scene = window.__lf3d?.chest?.stage?.mesh?.parent;
    let mesh = null;
    scene?.traverse?.((o) => { if (!mesh && o?.name === "grass-mesh") mesh = o; });
    if (!mesh) return { error: "kein grass-mesh" };
    const mat = mesh.material;
    if (!window.__probeOrigFrag) window.__probeOrigFrag = mat.fragmentShader;
    if (enable) {
      const patched = window.__probeOrigFrag.replace("0.12 * vTint", "0.12 * 0.5");
      if (patched === window.__probeOrigFrag) return { error: "vTint-Term nicht gefunden" };
      mat.fragmentShader = patched;
    } else {
      mat.fragmentShader = window.__probeOrigFrag;
    }
    mat.needsUpdate = true;
    return { ok: true };
  }, on);
}

/**
 * Probe-Patch NUR im Page-Speicher: derselbe Frame rendert `flipU` als Rot,
 * `vTint` als Gruen und 0,5 als Blau; Alpha-Test bleibt, alles ausser Gras
 * wird ausgeblendet. So kommt die Klassifikation aus dem Shader selbst.
 */
async function renderFlipTintMask(page) {
  return page.evaluate(() => {
    const scene = window.__lf3d?.chest?.stage?.mesh?.parent;
    let mesh = null;
    scene?.traverse?.((o) => { if (!mesh && o?.name === "grass-mesh") mesh = o; });
    if (!mesh) return { error: "kein grass-mesh" };
    const mat = mesh.material;
    const v = mat.vertexShader;
    if (!v.includes("varying float vTint;") || !v.includes("gl_Position = projectionMatrix * viewMatrix * w;")) {
      return { error: "Vertex-Anker fehlt" };
    }
    mat.vertexShader = v
      .replace("varying float vTint;", "varying float vTint;\n  varying float vFlip;")
      .replace("gl_Position = projectionMatrix * viewMatrix * w;",
        "vFlip = flipU;\n    gl_Position = projectionMatrix * viewMatrix * w;");
    mat.fragmentShader = [
      "varying vec2 vUv;",
      "varying float vTint;",
      "varying float vFlip;",
      "uniform sampler2D uMap;",
      "void main() {",
      "  vec4 t = texture2D(uMap, vUv);",
      "  if (t.a < 0.5) discard;",
      "  gl_FragColor = vec4(vFlip, vTint, 0.5, 1.0);",
      "}",
    ].join("\n");
    mat.needsUpdate = true;
    // Nur die Gras-Gruppe sichtbar lassen (Hintergrund = Default-Clear schwarz).
    let root = mesh;
    while (root.parent && root.parent !== scene) root = root.parent;
    const hidden = [];
    for (const c of scene.children) {
      if (c !== root && c.visible) { c.visible = false; hidden.push(c); }
    }
    window.__probeMask = { mat, origVert: v, hidden };
    return { ok: true, hidden: hidden.length };
  });
}

async function restoreMask(page) {
  return page.evaluate(() => {
    const s = window.__probeMask;
    if (!s) return { ok: false };
    s.mat.vertexShader = s.origVert;
    s.mat.needsUpdate = true;
    for (const c of s.hidden) c.visible = true;
    return { ok: true };
  });
}

/**
 * Luma/Maske. Gras-Pixel = Shader-Maskenpixel (Blau ~128), Flip = Rot-Kanal
 * (0/255), Tint = Gruen-Kanal/255.
 * `dluma_pct` (primaer) = gepaartes Verhaeltnis luma_real/luma_const(0,5) je
 * Flip-Gruppe (raeumliche Beleuchtung/Ton kuerzen sich im Paar), `raw_pct`
 * = roher Gruppen-Luma-Vergleich. Determinismus: max. Kanaldifferenz zweier
 * Frames (ANGLE rundet 1/255).
 */
const PY = String.raw`
import sys, json
sys.path.insert(0, "/home/ai/games/.tools")
import lookmetrics as lm

def load(path):
    w, h, bpp, rows = lm.read_png(path)
    px = []
    for y in range(h):
        row = rows[y]
        px.append([(row[x * bpp], row[x * bpp + 1], row[x * bpp + 2]) for x in range(w)])
    return w, h, px

files = sys.argv[1:5]   # full, full2, const, mask
full, full2, const, mask = [load(p) for p in files]
w, h = full[0], full[1]

det_px, det_max = 0, 0
for y in range(h):
    a, b = full[2][y], full2[2][y]
    for x in range(w):
        m = max(abs(a[x][i] - b[x][i]) for i in range(3))
        if m: det_px += 1
        if m > det_max: det_max = m

groups = {0: [], 1: []}
tints = {0: [], 1: []}
ratios = {0: [], 1: []}
for y in range(h):
    fr, cr, mr = full[2][y], const[2][y], mask[2][y]
    for x in range(w):
        r, g, b = mr[x]
        if not (126 <= b <= 130) or not (r < 64 or r > 191):
            continue
        v = fr[x]
        l = 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]
        cv = cr[x]
        cl = 0.299 * cv[0] + 0.587 * cv[1] + 0.114 * cv[2]
        f = 1 if r > 127 else 0
        groups[f].append(l)
        tints[f].append(g / 255.0)
        if cl >= 4.0:
            ratios[f].append(l / cl)

def mean(a): return sum(a) / len(a) if a else None
def var(a):
    m = mean(a)
    return None if m is None else sum((v - m) ** 2 for v in a) / len(a)

m0, m1 = mean(groups[0]), mean(groups[1])
r0, r1 = mean(ratios[0]), mean(ratios[1])
raw = None if not m0 or m1 is None else (m1 - m0) / m0 * 100.0
corr = None if not r0 or r1 is None else (r1 / r0 - 1.0) * 100.0
print(json.dumps({
  "dluma_pct": None if corr is None else round(corr, 3),
  "dluma_raw_pct": None if raw is None else round(raw, 3),
  "tint_ratio_flip0": None if r0 is None else round(r0, 5),
  "tint_ratio_flip1": None if r1 is None else round(r1, 5),
  "ratio_px_flip0": len(ratios[0]),
  "ratio_px_flip1": len(ratios[1]),
  "mean_luma_flip0": None if m0 is None else round(m0, 3),
  "mean_luma_flip1": None if m1 is None else round(m1, 3),
  "grass_px_flip0": len(groups[0]),
  "grass_px_flip1": len(groups[1]),
  "mean_tint_flip0": None if not tints[0] else round(mean(tints[0]), 4),
  "mean_tint_flip1": None if not tints[1] else round(mean(tints[1]), 4),
  "field_luma_mean": None if not groups[0] + groups[1] else round(mean(groups[0] + groups[1]), 3),
  "field_luma_var": None if not groups[0] + groups[1] else round(var(groups[0] + groups[1]), 3),
  "mask_px_total": len(groups[0]) + len(groups[1]),
  "det_diff_px": det_px,
  "det_max_diff": det_max,
}))
`;

function pixelMetrics(files) {
  const r = spawnSync("python3", ["-c", PY, ...files], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`metrics: ${r.stderr || r.stdout}`);
  return JSON.parse(r.stdout);
}

/** Ganzzahliger Nearest-Crop (kein Verzerren). */
function crop(src, dst, vw, scale) {
  const s = vw / 640;
  const w = Math.round(400 * s), h = Math.round(170 * s);
  const x = Math.round(120 * s), y = Math.round(80 * s);
  const r = spawnSync("convert", [
    src, "-crop", `${w}x${h}+${x}+${y}`, "+repage",
    "-filter", "point", "-resize", `${scale * 100}%`, dst,
  ], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`convert: ${r.stderr}`);
}

const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

const result = {
  lane: "m11-render3d-gras-tint-flip-entkopplung",
  label: LABEL,
  query: QUERY,
  nearBandM: NEAR_BAND_M,
  gate: { repro_abs_pct: 1.0, fix_abs_pct: 1.0, near_repeat_max: 0.0639 },
  views: [],
  errors: [],
};

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(resolve(EVIDENCE, LABEL), { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const view of VIEWS) {
    const { vw, vh, scale } = view;
    for (let run = 1; run <= RUNS; run++) {
      const context = await browser.newContext({ viewport: { width: vw, height: vh } });
      const page = await context.newPage();
      page.on("pageerror", (e) => result.errors.push(`pageerror ${vw}r${run}: ${e}`));
      page.on("console", (m) => {
        if (m.type() !== "error") return;
        if (/Failed to load resource/.test(m.text())) return;
        result.errors.push(`console ${vw}r${run}: ${m.text()}`);
      });
      const rec = { viewport: [vw, vh], run, scale };
      try {
        await page.goto(`${BASE}/src/render3d/index.html${QUERY}`, { waitUntil: "load", timeout: 90000 });
        await page.evaluate((res) => window.__lf3d.setResolution(res[0], res[1]), [vw, vh]);
        await page.waitForFunction(
          () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
          { timeout: 60000 },
        );
        await page.waitForFunction(() => {
          const info = window.__lf3d.sceneInfo();
          const key = `${info.glbInstances}:${info.fallbackInstances}`;
          const w = window.__lf3dProbeSettle;
          if (!w || w.key !== key) {
            window.__lf3dProbeSettle = { key, n: 0 };
            return false;
          }
          w.n++;
          return w.n >= 4;
        }, { timeout: 30000, polling: 250 }).catch(() => {});

        if (!result.rendererString) {
          result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
          result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
          if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);
        }
        const anchor = await page.evaluate(() => ({ x: window.__lf3d.simSource.player().x, z: window.__lf3d.simSource.player().z }));
        await page.evaluate((pos) => {
          window.__lf3d.sight.setCamera("game");
          window.__lf3d.sight.setPose(pos.x, pos.z);
        }, { x: anchor.x, z: anchor.z });
        await frames(page, 90);

        const perf = await drawCalls(page);
        const inst = await sceneProbe(page);
        if (inst.error) throw new Error(`scene: ${inst.error}`);
        rec.perf = perf;
        rec.instances = inst;

        await freezeClock(page);
        await hideStatus(page);
        await frames(page, 3);

        const base = `${PREFIX}-${vw}x${vh}-r${run}`;
        const fFull = resolve(EVIDENCE, LABEL, `${base}-full.png`);
        const fFull2 = resolve(EVIDENCE, LABEL, `${base}-full2.png`);
        const fConst = resolve(EVIDENCE, LABEL, `${base}-const.png`);
        const fMask = resolve(EVIDENCE, LABEL, `${base}-mask.png`);
        await page.screenshot({ path: fFull });
        await page.screenshot({ path: fFull2 });
        rec.determinism = {
          sha_full: sha(fFull),
          sha_full2: sha(fFull2),
          identical: sha(fFull) === sha(fFull2),
        };
        // Gepaarte Kontrolle: derselbe Frame mit vTint = 0,5.
        const patch = await setConstTint(page, true);
        if (patch.error) throw new Error(`const-tint: ${patch.error}`);
        await frames(page, 3);
        await page.screenshot({ path: fConst });
        await setConstTint(page, false);

        const mask = await renderFlipTintMask(page);
        if (mask.error) throw new Error(`maske: ${mask.error}`);
        await frames(page, 3);
        await page.screenshot({ path: fMask });
        // Kein Restore: Seite wird gleich geschlossen; ein Teil-Restore (Vertex
        // original, Fragment noch Maske) wuerde nur einen Link-Fehler loggen.

        rec.pixels = pixelMetrics([fFull, fFull2, fConst, fMask]);
        rec.determinism.max_diff = rec.pixels.det_max_diff;
        rec.determinism.diff_px = rec.pixels.det_diff_px;
        if (!rec.determinism.identical && rec.pixels.det_max_diff > 1) {
          result.errors.push(`Determinismus ${vw}r${run}: max. Kanaldifferenz ${rec.pixels.det_max_diff}`);
        }
        const cropFile = resolve(EVIDENCE, LABEL, `${base}-crop${scale}x.png`);
        crop(fFull, cropFile, vw, scale);
        rec.crop = cropFile;
        rec.files = { full: fFull, full2: fFull2, const: fConst, mask: fMask, crop: cropFile };

        writeFileSync(resolve(EVIDENCE, LABEL, `${base}.json`), JSON.stringify(rec, null, 2));
        copyFileSync(fFull, resolve(EVIDENCE, `${base}-full.png`));
        copyFileSync(fMask, resolve(EVIDENCE, `${base}-mask.png`));
        copyFileSync(cropFile, resolve(EVIDENCE, `${base}-crop${scale}x.png`));
        result.views.push(rec);
        console.log(`${base}: dluma=${rec.pixels.dluma_pct}% (raw ${rec.pixels.dluma_raw_pct}%, ` +
          `ratio ${rec.pixels.tint_ratio_flip0}/${rec.pixels.tint_ratio_flip1}) ` +
          `tint ${rec.pixels.mean_tint_flip0}/${rec.pixels.mean_tint_flip1} ` +
          `near_repeat=${inst.near_repeat_variant} calls=${perf.calls} ` +
          `det=${rec.determinism.identical}(${rec.pixels.det_diff_px}px max ${rec.pixels.det_max_diff})`);
      } catch (err) {
        result.errors.push(`${vw}r${run}: ${err}`);
        console.log(`${vw}r${run} FEHLER: ${err}`);
      }
      await context.close();
    }
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

const summaryPath = resolve(EVIDENCE, `${PREFIX}-summary.json`);
writeFileSync(summaryPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  rendererString: result.rendererString,
  rendererValid: result.rendererValid,
  views: result.views.map((v) => ({
    viewport: v.viewport,
    run: v.run,
    dluma_pct: v.pixels?.dluma_pct,
    field_luma_var: v.pixels?.field_luma_var,
    tint_flip0: v.pixels?.mean_tint_flip0,
    tint_flip1: v.pixels?.mean_tint_flip1,
    near_repeat: v.instances?.near_repeat_variant,
    calls: v.perf?.calls,
    determinism: v.determinism?.identical,
  })),
  errors: result.errors,
  summary: summaryPath,
}, null, 2));
process.exit(result.errors.length ? 1 : 0);
