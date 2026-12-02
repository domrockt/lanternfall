#!/usr/bin/env node
/**
 * m11-gras-fernband-probe.mjs — Lane m11-render3d-gras-fernband-varianten-8 (K0+K3).
 *
 * Messauftrag (KEIN Produktionscode): Wiederholung der Gras-Silhouetten im
 * mittleren+fernen Band, VOR und NACH 4 -> 8 Textur-Varianten.
 *
 * Herkunft: Messdefinitionen aus `scripts/m11-gras-optik-r3-probe.mjs`
 * (green/edge/value_steps, single_px_spikes, foot_rect_share, Draw-Calls/Tris,
 * Renderer-Guard) sind unveraendert uebernommen; NEU sind nur die
 * Wiederholungs-Kennzahlen:
 *
 *  1. `acf_rep`  — Hochpass-Autokorrelation der Grasebene im mittleren+fernen
 *     Bildband (Bildzeilen 75..210 bei 640x360, Player-Pose). Signal:
 *     Luma minus 7x7-Boxmittel, nur auf Gras-Pixeln (`g > r+8 && g > b+4`).
 *     r(d) = Pearson ueber alle Paare (x,y)/(x+d,y) (und vertikal). Kennzahl
 *     = Mittel der positiven r(d) fuer d = 2..32 (horiz. UND vertikal).
 *     Hoeher = mehr Wiederholung. Die ACF gibt zusaetzlich Peak + Peak-Lag
 *     ("Periode") aus.
 *  2. `near_repeat` — Anteil der Instanzen im Fernring (6..30 m um den
 *     Spieler), deren NAECHSTER Nachbar (< 0,9 m) dieselbe Silhouette traegt
 *     (aVariant + Shader-Spiegelbit). Misst direkt "gleiche Form steht
 *     nebeneinander".
 *  3. `variant_hist` — Verteilung der aVariant-Indizes im Fernring
 *     (Gleichverteilungs-Beleg 0..7).
 *
 * Belege: ~/games/.evidence/m11-render3d-gras-fernband-varianten-8/,
 * Abnahme-Bilder shots/abnahme/m11-gras-fernband-8-<label>-r<n>.png.
 * KEINE FPS-Messung hier (dafuer `m11-grasebene-einbau-perf.mjs` unter flock).
 *
 * Aufruf:
 *   node scripts/m11-gras-fernband-probe.mjs --label before --runs 3
 *   node scripts/m11-gras-fernband-probe.mjs --label after --runs 3 --vw 1280 --vh 720
 */
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const RUNS = Number(arg("runs", "3"));
const VW = Number(arg("vw", "640"));
const VH = Number(arg("vh", "360"));
const REPO = resolve(new URL("..", import.meta.url).pathname);
const OUT = resolve(REPO, "shots/abnahme");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-gras-fernband-varianten-8");
const PORT = 6600 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const QUERY = "?sim=bind";
const PREFIX = `m11-gras-fernband-8-${LABEL}`;

/** Crop fuer die Sicht-Belege: mittleres+fernes Grasband um den Helden. */
const S = VW / 640;
const CROP = {
  x: Math.round(120 * S),
  y: Math.round(80 * S),
  w: Math.round(400 * S),
  h: Math.round(170 * S),
};
const CROP_SCALE = VW >= 1280 ? 2 : 3;

/** Posen relativ zum Spawn-Anker (Spieler-Position in m). */
const POSES_ONE = [{ name: "p0", dx: 0, dz: 0 }];
const POSES_THREE = [
  { name: "p0", dx: 0, dz: 0 },
  { name: "p1", dx: 2.6, dz: 0 },
  { name: "p2", dx: 0, dz: 2.6 },
];
const POSES = arg("poses", "1") === "3" ? POSES_THREE : POSES_ONE;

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

/** Textur-Metriken aus der LIVE-Gras-Textur + paarweise Silhouetten-Differenz. */
async function textureMetrics(page) {
  return page.evaluate(() => {
    const scene = window.__lf3d?.chest?.stage?.mesh?.parent;
    let mesh = null;
    scene?.traverse?.((o) => { if (!mesh && o?.name === "grass-mesh") mesh = o; });
    const img = mesh?.material?.uniforms?.uMap?.value?.image;
    const d = img?.data;
    const W = img?.width ?? 0;
    const H = img?.height ?? 0;
    if (!d || !W || !H) return { error: "keine Gras-Textur gefunden" };
    const occ = (x, y) => (x >= 0 && x < W && y >= 0 && y < H ? d[(y * W + x) * 4 + 3] >= 128 : false);
    const variants = Math.round(W / H) || 1;
    const tiles = [];
    let spikes = 0;
    let rect = 0;
    const masks = [];
    for (let v = 0; v < variants; v++) {
      const x0 = v * H;
      const span = (y) => {
        let lo = -1, hi = -1, n = 0;
        for (let x = 0; x < H; x++) {
          if (!occ(x0 + x, y)) continue;
          if (lo < 0) lo = x;
          hi = x;
          n++;
        }
        return { lo, hi, n, w: hi >= 0 ? hi - lo + 1 : 0 };
      };
      const bottom = span(0);
      const above = span(1);
      const straight = bottom.w > 0 && bottom.w >= above.w;
      if (straight) rect++;
      let tileSpikes = 0;
      const mask = new Uint8Array(H * H);
      let width = 0, height = 0, topY = -1;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < H; x++) {
          if (!occ(x0 + x, y)) continue;
          mask[y * H + x] = 1;
          topY = Math.max(topY, y);
          width = Math.max(width, span(y).w);
          if (occ(x0 + x, y + 1)) continue;
          const nb = (occ(x0 + x - 1, y) ? 1 : 0) + (occ(x0 + x + 1, y) ? 1 : 0)
            + (occ(x0 + x, y - 1) ? 1 : 0) + (occ(x0 + x, y + 1) ? 1 : 0);
          if (nb <= 1) tileSpikes++;
        }
      }
      height = topY + 1;
      masks.push(mask);
      spikes += tileSpikes;
      tiles.push({
        variant: v,
        bottom_w: bottom.w,
        above_w: above.w,
        straight_bottom: straight,
        spikes: tileSpikes,
        width,
        height,
      });
    }
    // paarweise Silhouetten-Differenz (Alpha-Maske UND Luma), min ueber alle Paare
    let minPairDiff = null;
    let minPair = null;
    for (let a = 0; a < variants; a++) {
      for (let b = a + 1; b < variants; b++) {
        const ma = masks[a];
        const mb = masks[b];
        let diff = 0;
        for (let k = 0; k < ma.length; k++) if (ma[k] !== mb[k]) diff++;
        if (minPairDiff === null || diff < minPairDiff) { minPairDiff = diff; minPair = [a, b]; }
      }
    }
    return {
      variants,
      tiles,
      single_px_spikes: spikes,
      foot_rect_share: variants ? Math.round((1000 * rect) / variants) / 1000 : null,
      min_pair_diff_px: minPairDiff,
      min_pair: minPair,
      texture_bytes: W * H * 4,
      atlas: [W, H],
    };
  });
}

/**
 * Instanz-Metriken im Fernring: Silhouetten-Wiederholung nebenan + Verteilung.
 * Fernring = 6..30 m um den Spieler (Sichtradius des Grasfelds). Naechster
 * Nachbar < 0,9 m; gleiche Silhouette = aVariant gleich UND Shader-Spiegelbit
 * gleich (Bit aus demselben Hash wie VERT in grass.ts).
 */
async function farBandMetrics(page, player) {
  return page.evaluate((p) => {
    const scene = window.__lf3d?.chest?.stage?.mesh?.parent;
    let mesh = null;
    scene?.traverse?.((o) => { if (!mesh && o?.name === "grass-mesh") mesh = o; });
    if (!mesh) return { error: "kein grass-mesh in der Szene" };
    const count = mesh.count;
    const mat = mesh.instanceMatrix?.array;
    const varAttr = mesh.geometry?.getAttribute?.("aVariant");
    const varr = varAttr?.array;
    if (!mat || !varr) return { error: "Instanz-/Varianten-Attribut fehlt" };
    const flip = (x, z) => {
      const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
      return s - Math.floor(s) >= 0.5 ? 1 : 0;
    };
    const pts = [];
    for (let i = 0; i < count; i++) {
      const x = mat[i * 16 + 12];
      const y = mat[i * 16 + 13];
      const z = mat[i * 16 + 14];
      const dist = Math.hypot(x - p.x, z - p.z);
      if (dist < 6 || dist > 30) continue;
      pts.push({ x, z, dist, v: Math.round(varr[i]), f: flip(x, z) });
    }
    // Verteilung
    const hist = {};
    for (const q of pts) hist[q.v] = (hist[q.v] ?? 0) + 1;
    // naechster Nachbar je Instanz (O(n^2), n <= 4000)
    let same = 0;
    let pairs = 0;
    const nnDist = [];
    for (let i = 0; i < pts.length; i++) {
      let best = Infinity;
      let bestJ = -1;
      for (let j = 0; j < pts.length; j++) {
        if (i === j) continue;
        const dd = (pts[i].x - pts[j].x) ** 2 + (pts[i].z - pts[j].z) ** 2;
        if (dd < best) { best = dd; bestJ = j; }
      }
      if (bestJ < 0) continue;
      const d = Math.sqrt(best);
      if (d > 0.9) continue;
      pairs++;
      nnDist.push(d);
      if (pts[i].v === pts[bestJ].v && pts[i].f === pts[bestJ].f) same++;
    }
    nnDist.sort((a, b) => a - b);
    return {
      instances_far: pts.length,
      variant_hist: hist,
      near_repeat: pairs ? Math.round((10000 * same) / pairs) / 10000 : null,
      near_pairs: pairs,
      nn_median_m: nnDist.length ? Math.round(nnDist[Math.floor(nnDist.length / 2)] * 1000) / 1000 : null,
    };
  }, player);
}

/** lookmetrics + Hochpass-ACF des Grasbands (python3, reine stdlib). */
const PY = String.raw`
import sys, json
sys.path.insert(0, "/home/ai/games/.tools")
import lookmetrics as lm

def is_grass(px):
    r, g, b = px
    return g > r + 8 and g > b + 4

def band_acf(path, vw, vh):
    w, h, bpp, rows = lm.read_png(path)
    s = 2 if w >= 1280 else 1
    W, H = w // s, h // s
    k = W / 640.0
    x0, x1 = int(30 * k), int(610 * k)
    y0, y1 = int(75 * k), int(210 * k)   # mittleres + fernes Band
    lum = [[0.0] * W for _ in range(H)]
    mask = [[False] * W for _ in range(H)]
    for y in range(y0, y1):
        row = rows[y * s]
        for x in range(x0, x1):
            r, g, b = row[(x * s) * bpp:(x * s) * bpp + 3]
            lum[y][x] = 0.299 * r + 0.587 * g + 0.114 * b
            mask[y][x] = is_grass((r, g, b))
    # 7x7-Boxmittel (Integralbild) -> Hochpass
    I = [[0.0] * (W + 1) for _ in range(H + 1)]
    for y in range(H):
        acc = 0.0
        Iy, Ip = I[y + 1], I[y]
        ly = lum[y]
        for x in range(W):
            acc += ly[x]
            Iy[x + 1] = Ip[x + 1] + acc
    R = 3
    hp = [[0.0] * W for _ in range(H)]
    for y in range(y0, y1):
        ya, yb = max(0, y - R), min(H, y + R + 1)
        for x in range(x0, x1):
            if not mask[y][x]:
                continue
            xa, xb = max(0, x - R), min(W, x + R + 1)
            n = (yb - ya) * (xb - xa)
            m = (I[yb][xb] - I[ya][xb] - I[yb][xa] + I[ya][xa]) / n
            hp[y][x] = lum[y][x] - m
    def pearson(pairs):
        n = len(pairs)
        if n < 500:
            return None
        sx = sum(a for a, _ in pairs); sy = sum(b for _, b in pairs)
        sxx = sum(a * a for a, _ in pairs); syy = sum(b * b for _, b in pairs)
        sxy = sum(a * b for a, b in pairs)
        vx = sxx - sx * sx / n; vy = syy - sy * sy / n
        if vx <= 0 or vy <= 0:
            return None
        return (sxy - sx * sy / n) / (vx * vy) ** 0.5
    out = {"h": {}, "v": {}}
    pos = []
    peak, peak_lag = -1.0, 0
    for d in range(2, 49):
        pairs = [(hp[y][x], hp[y][x + d]) for y in range(y0, y1) for x in range(x0, x1 - d)
                 if mask[y][x] and mask[y][x + d]]
        r = pearson(pairs)
        if r is not None:
            out["h"][d] = round(r, 4)
            if d <= 32:
                pos.append(max(0.0, r))
                if d >= 4 and r > peak:
                    peak, peak_lag = r, d
        pairsv = [(hp[y][x], hp[y + d][x]) for y in range(y0, y1 - d) for x in range(x0, x1)
                  if mask[y][x] and mask[y + d][x]]
        rv = pearson(pairsv)
        if rv is not None:
            out["v"][d] = round(rv, 4)
            if d <= 32:
                pos.append(max(0.0, rv))
                if d >= 4 and rv > peak:
                    peak, peak_lag = rv, d
    out["acf_rep"] = round(sum(pos) / len(pos), 4) if pos else None
    out["acf_peak"] = round(peak, 4) if peak >= 0 else None
    out["acf_peak_lag_px"] = peak_lag
    out["grass_px"] = sum(1 for y in range(y0, y1) for x in range(x0, x1) if mask[y][x])
    out["band"] = [x0, y0, x1 - x0, y1 - y0]
    return out

out = {}
for p in sys.argv[1:]:
    m = lm.metrics(p)
    m["band_acf"] = band_acf(p, 0, 0)
    out[p] = m
print(json.dumps(out))
`;

function metrics(files) {
  const r = spawnSync("python3", ["-c", PY, ...files], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`metrics: ${r.stderr || r.stdout}`);
  return JSON.parse(r.stdout);
}

/** Ganzzahliger Nearest-Crop (kein Verzerren). */
function crop(src, dst) {
  const r = spawnSync("convert", [
    src, "-crop", `${CROP.w}x${CROP.h}+${CROP.x}+${CROP.y}`, "+repage",
    "-filter", "point", "-resize", `${CROP_SCALE * 100}%`, dst,
  ], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`convert: ${r.stderr}`);
}

const result = {
  lane: "m11-render3d-gras-fernband-varianten-8",
  label: LABEL,
  query: QUERY,
  viewport: [VW, VH],
  crop: { ...CROP, scale: CROP_SCALE },
  texture: null,
  runs: [],
  errors: [],
};

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(EVIDENCE, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (let run = 1; run <= RUNS; run++) {
    const context = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`pageerror r${run}: ${e}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource/.test(m.text())) return;
      result.errors.push(`console r${run}: ${m.text()}`);
    });
    // Goto-Timeout 60 s: unter Parallel-Last braucht der erste Seitenaufbau
    // gelegentlich > 30 s (belegt: Lauf 2/3 brach mit page.goto-Timeout ab).
    await page.goto(`${BASE}/src/render3d/index.html${QUERY}`, { waitUntil: "load", timeout: 60000 });
    await page.evaluate((res) => window.__lf3d.setResolution(res[0], res[1]), [VW, VH]);
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 45000 },
    );
    // Szenen-Settle (Werkzeug-Fix, Repro: zwei Laeufe derselben Basis ergaben
    // green 13,1 / 15,3 — die GLB-Requisiten waren beim Screenshot noch nicht
    // fertig geladen, die Gras-Freiflaechen also unvollstaendig). Warten, bis
    // glbInstances/fallbackInstances 2 Abfragen lang gleich bleiben.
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
    const anchor = await page.evaluate(() => ({ x: window.__lf3d.simSource.player().x, z: window.__lf3d.simSource.player().z }));
    if (!result.rendererString) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
      if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);
      result.grassMeshInScene = await page.evaluate(() => {
        const scene = window.__lf3d?.chest?.stage?.mesh?.parent;
        let found = null;
        scene?.traverse?.((o) => {
          if (found || o.name !== "grass-mesh") return;
          let vis = true;
          for (let n = o; n; n = n.parent) vis = vis && n.visible;
          found = { visible: vis, count: o.count };
        });
        return found;
      });
      result.texture = await textureMetrics(page);
      if (result.texture?.error) result.errors.push(`texture: ${result.texture.error}`);
    }

    for (const p of POSES) {
      await page.evaluate((pos) => {
        window.__lf3d.sight.setCamera("game");
        window.__lf3d.sight.setPose(pos.x, pos.z);
      }, { x: anchor.x + p.dx, z: anchor.z + p.dz });
      await settle(page);
      const far = await farBandMetrics(page, { x: anchor.x + p.dx, z: anchor.z + p.dz });
      if (far.error) result.errors.push(`farband: ${far.error}`);
      const base = `${PREFIX}-r${run}${POSES.length > 1 ? `-${p.name}` : ""}${VW !== 640 ? `-${VW}x${VH}` : ""}`;
      const file = resolve(OUT, `${base}.png`);
      const cropFile = resolve(OUT, `${base}-crop${CROP_SCALE}x.png`);
      await page.screenshot({ path: file });
      crop(file, cropFile);
      const perf = await drawCalls(page);
      const m = metrics([file, cropFile]);
      const rec = {
        run,
        pose: p.name,
        offset: { dx: p.dx, dz: p.dz },
        file,
        cropFile,
        perf,
        texture: result.texture,
        farBand: far,
        full: m[file],
        cropMetrics: m[cropFile],
        acf: m[file].band_acf,
      };
      result.runs.push(rec);
      const outJson = resolve(OUT, `${base}.json`);
      writeFileSync(outJson, JSON.stringify(rec, null, 2));
      copyFileSync(file, resolve(EVIDENCE, `${base}.png`));
      copyFileSync(cropFile, resolve(EVIDENCE, `${base}-crop${CROP_SCALE}x.png`));
      copyFileSync(outJson, resolve(EVIDENCE, `${base}.json`));
      const hist = far.variant_hist ? Object.entries(far.variant_hist).map(([k, v]) => `${k}:${v}`).join(" ") : "-";
      console.log(`${base}: green=${rec.full.green_pct} edge=${rec.full.edge_pct} steps=${rec.full.value_steps} ` +
        `| acf_rep=${rec.acf?.acf_rep} peak=${rec.acf?.acf_peak}@${rec.acf?.acf_peak_lag_px}px ` +
        `| near_repeat=${far.near_repeat} (${far.near_pairs} Paare, n=${far.instances_far}) hist ${hist} ` +
        `| spikes=${rec.texture?.single_px_spikes} foot_rect=${rec.texture?.foot_rect_share} ` +
        `variants=${rec.texture?.variants} minPairDiff=${rec.texture?.min_pair_diff_px} ` +
        `| calls=${perf.calls} tris=${perf.triangles}`);
    }
    await context.close();
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

const summaryPath = resolve(OUT, `${PREFIX}-summary.json`);
writeFileSync(summaryPath, JSON.stringify(result, null, 2));
copyFileSync(summaryPath, resolve(EVIDENCE, `${PREFIX}-summary.json`));
console.log(JSON.stringify({
  label: LABEL,
  rendererString: result.rendererString,
  texture: result.texture && {
    variants: result.texture.variants,
    spikes: result.texture.single_px_spikes,
    foot_rect_share: result.texture.foot_rect_share,
    min_pair_diff_px: result.texture.min_pair_diff_px,
    atlas: result.texture.atlas,
  },
  runs: result.runs.length,
  errors: result.errors,
  summary: summaryPath,
}, null, 2));
process.exit(result.errors.length ? 1 : 0);
