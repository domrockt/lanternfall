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
 * Messung (Definition VOR der Messung in der Lane-Doku fixiert):
 *  - Frame: `src/render3d/index.html?sim=bind`, Spiel-Kamera, Pose p0 (Spawn),
 *    Viewports 1280x720 und 640x360, Uhr eingefroren (performance.now konstant
 *    -> Wind/Sim/Post stehen, gleicher Frame beliebig oft reproduzierbar).
 *  - Je Instanz aus der INSTANZ-MATRIX: Ursprung (x,z), ph = Flip-Hash wie im
 *    Shader, Tint-Hash aus `grass.ts` (Fallback ph, wenn noch nicht exportiert).
 *  - Zwei Render-Gruppen im Nahband (<= 10 m um den Spieler): flip=0 / flip=1.
 *    Alle uebrigen Instanzen werden per Matrix auf y=-1000 geschoben (Attribut-
 *    Reihenfolge bleibt, kein Draw-Call-/Geometrie-Eingriff).
 *  - Screenshot "leer" (alle Instanzen weg) + je Gruppe; Gras-Pixel = Kanal-
 *    Differenz zum Leerbild >= 8. `dluma` = (mean_luma(flip=1) -
 *    mean_luma(flip=0)) / mean_luma(flip=0) * 100 %.
 *  - Zusaetzlich deterministischer Doppelschuss (sha256) und Feld-Varianz.
 *  - `near_repeat` aus derselben Instanzliste (6..30 m, naechster Nachbar
 *    < 0,9 m, gleiche Silhouette = aVariant + Flip-Bit) — Pin-Lane-Wert 6,39 %.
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
const PORT = 6900 + Math.floor(Math.random() * 80);
const BASE = `http://127.0.0.1:${PORT}`;
const QUERY = "?sim=bind";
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

/** Gras-Mesh + Szene + Instanzdaten aus der Seite lesen. */
async function sceneProbe(page) {
  return page.evaluate(() => {
    const scene = window.__lf3d?.chest?.stage?.mesh?.parent;
    let mesh = null;
    scene?.traverse?.((o) => { if (!mesh && o?.name === "grass-mesh") mesh = o; });
    if (!mesh) return { error: "kein grass-mesh in der Szene" };
    const arr = mesh.instanceMatrix?.array;
    const variants = mesh.geometry?.getAttribute?.("aVariant")?.array;
    const tone = mesh.geometry?.getAttribute?.("aTone")?.array;
    if (!arr || !variants) return { error: "Instanzmatrix/aVariant fehlt" };
    const count = mesh.count;
    const player = window.__lf3d.simSource.player();
    const ph = (x, z) => {
      const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
      return s - Math.floor(s);
    };
    return {
      count,
      player,
      // Grosse Kopie fuer die spaetere Gruppen-Belichtung (gleiche Laenge).
      matrix: Array.from(arr),
      variants: Array.from(variants),
      tone: tone ? Array.from(tone) : [],
      ph: Array.from({ length: count }, (_, i) => ph(arr[i * 16 + 12], arr[i * 16 + 14])),
    };
  });
}

/** Tint-Hash aus dem Produktmodul (Fallback: ph = Vorher-Zustand). */
async function tintProbe(page) {
  return page.evaluate(async () => {
    try {
      const mod = await import("/src/render3d/grass.ts");
      return {
        hasTintFn: typeof mod.grassTintHash === "function",
        a: mod.GRASS_TINT_HASH_X ?? null,
        b: mod.GRASS_TINT_HASH_Z ?? null,
        scale: mod.GRASS_TINT_HASH_SCALE ?? null,
      };
    } catch (err) {
      return { error: String(err) };
    }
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
 * performance.now bleibt unangetastet (wird nur fuer Messwerte benutzt).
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

/** Nur Instanzen mit mask[i] === 1 sichtbar; Rest auf y = -1000. */
async function showSubset(page, matrix, mask) {
  return page.evaluate(({ m, keep }) => {
    const scene = window.__lf3d?.chest?.stage?.mesh?.parent;
    let mesh = null;
    scene?.traverse?.((o) => { if (!mesh && o?.name === "grass-mesh") mesh = o; });
    if (!mesh) return { error: "kein grass-mesh" };
    const arr = mesh.instanceMatrix.array;
    for (let i = 0; i < keep.length; i++) {
      const src = i * 16, dst = i * 16;
      for (let k = 0; k < 16; k++) arr[dst + k] = m[src + k];
      if (!keep[i]) arr[dst + 13] = -1000;
    }
    mesh.instanceMatrix.needsUpdate = true;
    return { visible: keep.reduce((a, b) => a + b, 0) };
  }, { m: matrix, keep: mask });
}

/** Instanz-Statistik: Tint-/Tone-Mittel je Flip-Gruppe + near_repeat. */
function instanceStats(inst, tint) {
  const { count, player, matrix, variants, tone, ph } = inst;
  const tintAt = (x, z) => {
    if (!tint?.hasTintFn) return null;
    const s = Math.sin(x * tint.a + z * tint.b) * tint.scale;
    return s - Math.floor(s);
  };
  const groups = { f0: [], f1: [] };
  const pts = [];
  for (let i = 0; i < count; i++) {
    const x = matrix[i * 16 + 12];
    const z = matrix[i * 16 + 14];
    const f = ph[i] >= 0.5 ? 1 : 0;
    const tv = tintAt(x, z);
    const t = tv === null ? ph[i] : tv;
    const dNear = Math.hypot(x - player.x, z - player.z);
    if (dNear <= NEAR_BAND_M) groups[f === 1 ? "f1" : "f0"].push({ t, tone: tone[i] ?? 0, d: dNear });
    const d = Math.hypot(x - player.x, z - player.z);
    if (d >= 6 && d <= 30) pts.push({ x, z, v: Math.round(variants[i]), f });
  }
  const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
  const meanT0 = mean(groups.f0.map((q) => q.t));
  const meanT1 = mean(groups.f1.map((q) => q.t));
  const tone0 = mean(groups.f0.map((q) => q.tone));
  const tone1 = mean(groups.f1.map((q) => q.tone));
  // P(flip=1 | tint>=0.5) — Vorher 1,0, nachher ~0,5.
  const hi = [...groups.f0, ...groups.f1].filter((q) => q.t >= 0.5);
  const hiFlip = hi.length ? hi.filter((q) => groups.f1.includes(q)).length / hi.length : null;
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
    if (pts[i].v === pts[bestJ].v && pts[i].f === pts[bestJ].f) same++;
  }
  return {
    instances_total: count,
    near_instances: groups.f0.length + groups.f1.length,
    flip0_near: groups.f0.length,
    flip1_near: groups.f1.length,
    tint_source: tint?.hasTintFn ? "grassTintHash" : "ph (vor Fix)",
    mean_tint_flip0: meanT0 === null ? null : Math.round(meanT0 * 10000) / 10000,
    mean_tint_flip1: meanT1 === null ? null : Math.round(meanT1 * 10000) / 10000,
    mean_tone_flip0: tone0 === null ? null : Math.round(tone0 * 10000) / 10000,
    mean_tone_flip1: tone1 === null ? null : Math.round(tone1 * 10000) / 10000,
    tint_hi_flip_share: hiFlip === null ? null : Math.round(hiFlip * 10000) / 10000,
    near_repeat: pairs ? Math.round((10000 * same) / pairs) / 10000 : null,
    near_pairs: pairs,
  };
}

/** Luma/Masken: Gras-Pixel = Kanal-Differenz zum Leerbild >= 8. */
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

def luma(px):
    return [[0.299 * r + 0.587 * g + 0.114 * b for (r, g, b) in row] for row in px]

def mask_diff(img, bg, thr=8):
    out = []
    for y in range(len(img)):
        row = []
        for x in range(len(img[0])):
            a, b = img[y][x], bg[y][x]
            row.append(1 if max(abs(a[0]-b[0]), abs(a[1]-b[1]), abs(a[2]-b[2])) >= thr else 0)
        out.append(row)
    return out

def mean_on(lum, mk):
    s, n = 0.0, 0
    for y in range(len(lum)):
        ly, my = lum[y], mk[y]
        for x in range(len(lum[0])):
            if my[x]:
                s += ly[x]; n += 1
    return (s / n, n) if n else (None, 0)

def var_on(lum, mk):
    m, n = mean_on(lum, mk)
    if not n: return (None, 0)
    s = 0.0
    for y in range(len(lum)):
        ly, my = lum[y], mk[y]
        for x in range(len(lum[0])):
            if my[x]:
                d = ly[x] - m; s += d * d
    return (s / n, n)

files = sys.argv[1:5]   # full, bg, g0, g1
full, bg, g0, g1 = [load(p) for p in files]
lf, lb, l0, l1 = luma(full[2]), luma(bg[2]), luma(g0[2]), luma(g1[2])
mk_full = mask_diff(full[2], bg[2])
mk0 = mask_diff(g0[2], bg[2])
mk1 = mask_diff(g1[2], bg[2])
mean_full, n_full = mean_on(lf, mk_full)
var_full, _ = var_on(lf, mk_full)
mean0, n0 = mean_on(l0, mk0)
mean1, n1 = mean_on(l1, mk1)
dl = None if (mean0 is None or mean1 is None or not mean0) else (mean1 - mean0) / mean0 * 100.0
print(json.dumps({
  "dluma_pct": None if dl is None else round(dl, 3),
  "mean_luma_flip0": None if mean0 is None else round(mean0, 3),
  "mean_luma_flip1": None if mean1 is None else round(mean1, 3),
  "grass_px_flip0": n0,
  "grass_px_flip1": n1,
  "field_luma_mean": None if mean_full is None else round(mean_full, 3),
  "field_luma_var": None if var_full is None else round(var_full, 3),
  "grass_px_full": n_full,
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
        await page.goto(`${BASE}/src/render3d/index.html${QUERY}`, { waitUntil: "load", timeout: 60000 });
        await page.evaluate((res) => window.__lf3d.setResolution(res[0], res[1]), [vw, vh]);
        await page.waitForFunction(
          () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
          { timeout: 45000 },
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
        const tint = await tintProbe(page);
        if (tint.error) result.errors.push(`tintModul: ${tint.error}`);
        const stats = instanceStats(inst, tint);
        rec.perf = perf;
        rec.instances = stats;

        await freezeClock(page);
        await frames(page, 3);

        const base = `${PREFIX}-${vw}x${vh}-r${run}`;
        const fFull = resolve(EVIDENCE, LABEL, `${base}-full.png`);
        const fFull2 = resolve(EVIDENCE, LABEL, `${base}-full2.png`);
        const fBg = resolve(EVIDENCE, LABEL, `${base}-empty.png`);
        const fG0 = resolve(EVIDENCE, LABEL, `${base}-flip0.png`);
        const fG1 = resolve(EVIDENCE, LABEL, `${base}-flip1.png`);
        await page.screenshot({ path: fFull });
        await page.screenshot({ path: fFull2 });
        rec.determinism = {
          sha_full: sha(fFull),
          sha_full2: sha(fFull2),
          identical: sha(fFull) === sha(fFull2),
        };
        if (!rec.determinism.identical) result.errors.push(`Determinismus ${vw}r${run}: Frames nicht pixelgleich`);

        // Gruppen-Masken aus dem Instanz-Hash, Nahband <= 10 m.
        const mt = Array.from({ length: inst.count }, (_, i) => {
          const x = inst.matrix[i * 16 + 12];
          const z = inst.matrix[i * 16 + 14];
          const near = Math.hypot(x - anchor.x, z - anchor.z) <= NEAR_BAND_M;
          return { near, f: inst.ph[i] >= 0.5 ? 1 : 0 };
        });
        const none = mt.map(() => 0);
        const g0 = mt.map((q) => (q.near && q.f === 0 ? 1 : 0));
        const g1 = mt.map((q) => (q.near && q.f === 1 ? 1 : 0));
        const vis = await showSubset(page, inst.matrix, none);
        if (vis.error) throw new Error(`subset bg: ${vis.error}`);
        await frames(page, 2);
        await page.screenshot({ path: fBg });
        await showSubset(page, inst.matrix, g0);
        await frames(page, 2);
        await page.screenshot({ path: fG0 });
        await showSubset(page, inst.matrix, g1);
        await frames(page, 2);
        await page.screenshot({ path: fG1 });

        rec.pixels = pixelMetrics([fFull, fBg, fG0, fG1]);
        const cropFile = resolve(EVIDENCE, LABEL, `${base}-crop${scale}x.png`);
        crop(fFull, cropFile, vw, scale);
        rec.crop = cropFile;
        rec.files = { full: fFull, empty: fBg, flip0: fG0, flip1: fG1, crop: cropFile };

        writeFileSync(resolve(EVIDENCE, LABEL, `${base}.json`), JSON.stringify(rec, null, 2));
        copyFileSync(fFull, resolve(EVIDENCE, `${base}-full.png`));
        copyFileSync(cropFile, resolve(EVIDENCE, `${base}-crop${scale}x.png`));
        result.views.push(rec);
        console.log(`${base}: dluma=${rec.pixels.dluma_pct}% (f0 ${rec.pixels.mean_luma_flip0} / f1 ${rec.pixels.mean_luma_flip1}, ` +
          `n ${rec.pixels.grass_px_flip0}/${rec.pixels.grass_px_flip1}) ` +
          `tint ${stats.mean_tint_flip0}/${stats.mean_tint_flip1} hiFlip=${stats.tint_hi_flip_share} ` +
          `near_repeat=${stats.near_repeat} calls=${perf.calls} det=${rec.determinism.identical}`);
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
    tint_flip0: v.instances?.mean_tint_flip0,
    tint_flip1: v.instances?.mean_tint_flip1,
    near_repeat: v.instances?.near_repeat,
    calls: v.perf?.calls,
    determinism: v.determinism?.identical,
  })),
  errors: result.errors,
  summary: summaryPath,
}, null, 2));
process.exit(result.errors.length ? 1 : 0);
