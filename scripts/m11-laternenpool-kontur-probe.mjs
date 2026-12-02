#!/usr/bin/env node
/**
 * m11-laternenpool-kontur-probe.mjs — Lane m11-render3d-laternenpool-kontur (K0/K2).
 *
 * Messauftrag: harte, treppige Kante des Laternen-Lichtpools (AD R2, wortgleich
 * "Der Laternenpool hat eine harte, treppige Kontur (4-8-px-Stufen).").
 *
 * Aufnahme je Aufloesung (1280x720 und 640x360):
 *  - A: Debug-Quelle ?mock=1 (Seed 1337, deterministische MOCK-Welt) — Pose am
 *       __lf3d.anchor; frame A und frame B (2 rAF spaeter) fuer den 2-Frame-Diff.
 *  - B: Default-Pfad ?sim=bind (ausgelieferter Stand, Pose = Spielerposition).
 *
 * Messgroessen am Pool (nicht an der Bodentextur):
 *  - stufen.median_px: Stufenhoehe der Pool-AUSSENkante in px. Definition:
 *    Pool-Maske = warme Pixel (r>g>b, r-b>40, wie lookmetrics.warm) in der
 *    groessten 4er-Komponente am Anker, Loecher (Gras/Props) gefuellt. Dann
 *    Aussenkontur als Extremwert je Zeile/Spalte (top/bottom je Spalte,
 *    left/right je Zeile — Innen-Kerben zaehlen nicht). Plateau-Laengen dieser
 *    vier Treppenfunktionen = Kantenstuecke in px; Median = Stufenhoehe.
 *    Glatte/pixelgenaue Kante: 1-2 px, getreppte Palette-Kante: 4-8 px.
 *  - value_steps (lookmetrics, 16 Luma-Bins >=2 % Bildanteil) und
 *    value_steps_pool (dieselben Bins auf der Pool-Scheibe) — Ringe bleiben.
 *  - warm_pct (lookmetrics) — Korridor 4-12 (Briefing).
 *  - calls/tris (renderer.info, 60 rAF) — Draw-Call-Gate +0.
 *  - frame_diff2_pool_px: Pixel mit |Δluma| > 8 im Pool-Crop zwischen A und B
 *    (Welt-Dither darf nicht flackern; Baseline = Vegetations-Sway).
 *  - crops: 4x-Nearest-Crop um den Pool (Kanten-Sichtpruefung).
 *
 * KEINE FPS-Messung -> ohne flock. Aufruf:
 *   node scripts/m11-laternenpool-kontur-probe.mjs --label vorher --vw 1280 --vh 720
 * Belege: ~/games/.evidence/m11-render3d-laternenpool-kontur/ (nicht in git).
 */
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "vorher");
const VW = Number(arg("vw", "1280"));
const VH = Number(arg("vh", "720"));
const REPO = resolve(new URL("..", import.meta.url).pathname);
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-laternenpool-kontur");
const OUT = resolve(arg("out", EVIDENCE));
const S = VW / 640; // Viewport-Faktor gegen die 640x360-Basis
const PORT = 6730 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;

/** Vor der Messung fixierte Gate-Grenzen (Briefing, K0/K2). */
const LIMITS = {
  stufenMedianMaxPx: 2,
  valueStepsMin: 3,
  warmPct: [4, 12],
  callsDeltaMax: 0,
};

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
  for (let i = 0; i < 200; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("vite dev server nicht bereit");
}

async function settle(page, frames = 90) {
  await page.evaluate((f) => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }), frames);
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

/** Bildanalyse (python3, lookmetrics + Aussenkontur-Plateaus). Reine stdlib. */
const PY = String.raw`
import sys, json
sys.path.insert(0, "/home/ai/games/.tools")
import lookmetrics as lm
from collections import deque

def plateaus(seq):
    runs = []
    n = len(seq)
    i = 0
    while i < n:
        j = i
        while j + 1 < n and seq[j + 1] == seq[i]:
            j += 1
        runs.append(j - i + 1)
        i = j + 1
    return runs

def analyze(path, cx, cy, crop, diff_path=None):
    w, h, bpp, rows = lm.read_png(path)
    px = [[tuple(rows[y][x*bpp:x*bpp+3]) for x in range(w)] for y in range(h)]
    luma = [[0.299*r + 0.587*g + 0.114*b for (r, g, b) in row] for row in px]
    # --- Pool-Maske: warme Pixel (lookmetrics-Kriterium), Komponente am Anker
    warm = [[1 if (p[0] > p[1] > p[2] and p[0] - p[2] > 40) else 0 for p in row] for row in px]
    sx, sy = int(cx), int(cy)
    if not warm[sy][sx]:
        best = None
        for dy in range(-140, 141, 2):
            for dx in range(-140, 141, 2):
                yy, xx = sy + dy, sx + dx
                if 0 <= yy < h and 0 <= xx < w and warm[yy][xx]:
                    d = dx*dx + dy*dy
                    if best is None or d < best[0]:
                        best = (d, xx, yy)
        if best:
            sx, sy = best[1], best[2]
    mask = [[0]*w for _ in range(h)]
    q = deque([(sx, sy)]); mask[sy][sx] = 1; n = 1
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            xx, yy = x + dx, y + dy
            if 0 <= xx < w and 0 <= yy < h and warm[yy][xx] and not mask[yy][xx]:
                mask[yy][xx] = 1; q.append((xx, yy)); n += 1
    # --- Loecher fuellen: Hintergrund von aussen fluten, Rest = Pool
    bg = [[0]*w for _ in range(h)]
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if not mask[y][x] and not bg[y][x]:
                bg[y][x] = 1; q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not mask[y][x] and not bg[y][x]:
                bg[y][x] = 1; q.append((x, y))
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            xx, yy = x + dx, y + dy
            if 0 <= xx < w and 0 <= yy < h and not mask[yy][xx] and not bg[yy][xx]:
                bg[yy][xx] = 1; q.append((xx, yy))
    filled = [[1 if mask[y][x] or not bg[y][x] else 0 for x in range(w)] for y in range(h)]
    # --- Aussenkontur: Extremwerte je Zeile/Spalte (Innen-Kerben zaehlen nicht)
    top = []
    bot = []
    for x in range(w):
        ys = [y for y in range(h) if filled[y][x]]
        if ys:
            top.append(ys[0]); bot.append(ys[-1])
    left = []
    right = []
    for y in range(h):
        xs = [x for x in range(w) if filled[y][x]]
        if xs:
            left.append(xs[0]); right.append(xs[-1])
    runs = plateaus(top) + plateaus(bot) + plateaus(left) + plateaus(right)
    runs.sort()
    def qq(a, p):
        return a[min(len(a) - 1, max(0, int(round(p * (len(a) - 1)))))] if a else None
    xs = [x for y in range(h) for x in range(w) if filled[y][x]]
    ys = [y for y in range(h) for x in range(w) if filled[y][x]]
    bbox = [min(xs), min(ys), max(xs), max(ys)] if xs else None
    # --- Luma-Bins (lookmetrics-Definition) auf der Pool-Scheibe
    bins = [0] * 16
    pool_steps = None
    if bbox:
        pcx = (bbox[0] + bbox[2]) / 2.0
        pcy = (bbox[1] + bbox[3]) / 2.0
        rx = (bbox[2] - bbox[0]) / 2.0
        ry = (bbox[3] - bbox[1]) / 2.0
        tot = 0
        for y in range(max(0, int(pcy - ry)), min(h, int(pcy + ry) + 1)):
            for x in range(max(0, int(pcx - rx)), min(w, int(pcx + rx) + 1)):
                if ((x - pcx) / max(rx, 1)) ** 2 + ((y - pcy) / max(ry, 1)) ** 2 > 1.0:
                    continue
                bins[min(15, int(luma[y][x] / 16))] += 1; tot += 1
        pool_steps = sum(1 for c in bins if tot and c / tot >= 0.02)
    # --- 2-Frame-Diff im Pool-Crop (|Δluma| > 8 px)
    diff = None
    if diff_path:
        w2, h2, bpp2, rows2 = lm.read_png(diff_path)
        if (w2, h2) == (w, h):
            cx0, cy0, cw, ch = crop
            d = 0
            for y in range(max(0, cy0), min(h, cy0 + ch)):
                for x in range(max(0, cx0), min(w, cx0 + cw)):
                    l2 = 0.299*rows2[y][x*bpp2] + 0.587*rows2[y][x*bpp2+1] + 0.114*rows2[y][x*bpp2+2]
                    if abs(l2 - luma[y][x]) > 8:
                        d += 1
            diff = {"px": d, "pct": round(100.0 * d / (cw * ch), 2)}
    return {
        "size": [w, h],
        "mask_px": n,
        "pool_bbox": bbox,
        "stufen": {
            "n_runs": len(runs),
            "median_px": qq(runs, 0.5),
            "p75_px": qq(runs, 0.75),
            "p90_px": qq(runs, 0.9),
            "share_ge4_pct": round(100.0 * sum(1 for r in runs if r >= 4) / len(runs), 1) if runs else None,
        },
        "value_steps_pool": pool_steps,
        "frame_diff2_pool": diff,
    }

out = {}
for spec in json.loads(sys.argv[1]):
    out[spec["key"]] = analyze(spec["path"], spec["cx"], spec["cy"], spec["crop"], spec.get("diff"))
print(json.dumps(out))
`;

const result = {
  lane: "m11-render3d-laternenpool-kontur",
  label: LABEL,
  at: new Date().toISOString(),
  viewport: [VW, VH],
  limits: LIMITS,
  paths: { a_mock: "?mock=1 (Seed 1337, Anker-Pose)", b_default: "?sim=bind", lut: "default (?lut unset = LUT an)" },
  rendererString: null,
  rendererValid: false,
  calls: null,
  runs: {},
  errors: [],
};

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  const shots = [];
  for (const mode of ["mock", "default"]) {
    const context = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`pageerror ${mode}: ${e}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource/.test(m.text())) return;
      result.errors.push(`console ${mode}: ${m.text()}`);
    });
    const query = mode === "mock" ? "?mock=1" : "?sim=bind";
    await page.goto(`${BASE}/src/render3d/index.html${query}`, { waitUntil: "load" });
    await page.evaluate((r) => window.__lf3d.setResolution(r[0], r[1]), [VW, VH]);
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 30000 },
    );
    const pose = await page.evaluate((m) => {
      const p = m === "mock" && window.__lf3d.anchor
        ? { x: window.__lf3d.anchor.x, z: window.__lf3d.anchor.z }
        : window.__lf3d.simSource.player();
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(p.x, p.z);
      return p;
    }, mode);
    await settle(page);
    if (!result.rendererString) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
      if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);
    }
    if (mode === "mock") result.calls = await drawCalls(page);
    const center = await page.evaluate((p) => window.__lf3d.projectToScreen(p.x, p.z), pose);
    const shotA = resolve(OUT, `laternenpool-${LABEL}-${mode}-${VW}x${VH}.png`);
    const shotB = resolve(OUT, `laternenpool-${LABEL}-${mode}-${VW}x${VH}-frameB.png`);
    await page.screenshot({ path: shotA });
    if (mode === "mock") {
      await settle(page, 2);
      await page.screenshot({ path: shotB });
    }
    shots.push({ mode, shotA, shotB: mode === "mock" ? shotB : null, center });
    await context.close();
  }

  // Analyse: Pool-Kante + Crop + lookmetrics.
  const specs = [];
  for (const s of shots) {
    const half = Math.round(160 * S);
    const cx = Math.round(Math.min(VW - 2, Math.max(2, s.center.x)));
    const cy = Math.round(Math.min(VH - 2, Math.max(2, s.center.y)));
    const crop = [Math.max(0, cx - half), Math.max(0, cy - half), 2 * half, 2 * half];
    specs.push({ key: s.mode, path: s.shotA, cx, cy, crop, diff: s.shotB ?? undefined });
    const cropFile = resolve(OUT, `laternenpool-${LABEL}-${s.mode}-${VW}x${VH}-crop4x.png`);
    const r = spawnSync("convert", [
      s.shotA, "-crop", `${crop[2]}x${crop[3]}+${crop[0]}+${crop[1]}`, "+repage",
      "-filter", "point", "-resize", "400%", cropFile,
    ], { encoding: "utf8" });
    if (r.status !== 0) result.errors.push(`convert: ${r.stderr}`);
    s.crop = { box: crop, file: cropFile };
  }
  const py = spawnSync("python3", ["-c", PY, JSON.stringify(specs)], { encoding: "utf8" });
  if (py.status !== 0) throw new Error(`Bildanalyse: ${py.stderr || py.stdout}`);
  const analysis = JSON.parse(py.stdout);
  for (const s of shots) {
    const lmMetrics = (() => {
      const r = spawnSync("python3", ["-c",
        'import sys,json; sys.path.insert(0,"/home/ai/games/.tools"); import lookmetrics as lm; print(json.dumps(lm.metrics(sys.argv[1])))',
        s.shotA], { encoding: "utf8" });
      return r.status === 0 ? JSON.parse(r.stdout) : null;
    })();
    result.runs[s.mode] = { shot: s.shotA, crop: s.crop, ...analysis[s.mode], lookmetrics: lmMetrics };
    const jsonPath = resolve(OUT, `laternenpool-${LABEL}-${s.mode}-${VW}x${VH}.json`);
    writeFileSync(jsonPath, JSON.stringify({ label: LABEL, mode: s.mode, viewport: [VW, VH], ...result.runs[s.mode] }, null, 2));
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

const summaryPath = resolve(OUT, `laternenpool-${LABEL}-${VW}x${VH}-summary.json`);
writeFileSync(summaryPath, JSON.stringify(result, null, 2));
const m = result.runs.mock ?? {};
console.log(JSON.stringify({
  label: LABEL,
  viewport: `${VW}x${VH}`,
  rendererString: result.rendererString,
  rendererValid: result.rendererValid,
  stufen_mock: m.stufen,
  stufen_default: result.runs.default?.stufen,
  bbox: { mock: m.pool_bbox, default: result.runs.default?.pool_bbox },
  warm_pct: { mock: m.lookmetrics?.warm_pct, default: result.runs.default?.lookmetrics?.warm_pct },
  value_steps: { mock: m.lookmetrics?.value_steps, pool: m.value_steps_pool },
  calls: result.calls,
  frame_diff2_pool: m.frame_diff2_pool,
  errors: result.errors,
  summary: summaryPath,
}, null, 2));
process.exit(result.errors.length || !result.rendererValid ? 1 : 0);
