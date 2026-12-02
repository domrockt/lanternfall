#!/usr/bin/env node
/**
 * m11-gras-optik-r3-probe.mjs — Lane m11-render3d-gras-optik-r3 (K1..K4).
 *
 * KOPIE der R2-Probe `scripts/m11-gras-optik-r2-probe.mjs` (R2 ist gemergt,
 * de20119a3; die R2-Datei wird NICHT angefasst). Erhalten bleiben alle
 * R2-Messgroessen (green/edge/value_steps/luma, Laternen-Gradient, R/B innen
 * vs. aussen, Draw-Calls/Tris) — die R3-Lane darf die R2-Regressions-Gates
 * nicht reissen.
 *
 * NEU in dieser Probe (AD-Must-fix 1/2/4/5 aus docs/lanes/...-r2.md Z.264-269):
 *  - `single_px_spikes`: Zahl der 1-px-Halmspitzen ohne 4-Nachbar-Bindung.
 *    Gelesen wird die ECHTE DataTexture der laufenden Szene
 *    (grass-mesh.material.uniforms.uMap.value.image) — also genau die Pixel,
 *    die der Shader als Alpha-Test sieht, keine Kopie der Texturlogik.
 *  - `foot_rect_share`: Anteil der 4 Textur-Varianten mit GERADER Unterkante
 *    (unterste Zeile nicht schmaler als die Zeile darueber = Rechteck-Platte).
 *    Ziel der R3-Lane: sinkt (Trapez statt Platte).
 *  - `tile`: Detail je Variante (Breite unten/oben, Spitzenzahl) fuer die Doku.
 *
 * Belege unter ~/games/.evidence/m11-render3d-gras-optik-r3/ und
 * shots/abnahme/m11-gras-optik-r3-<label>-r<n>.png (Abnahme-Bilder in git).
 *
 * Misst den ECHTEN Default-Pfad (src/render3d/index.html?sim=bind, Gras aus
 * main.ts) bei 640x360, Spiel-Kamera, Anker-Pose. KEINE FPS-Messung -> ohne flock.
 *
 * Aufruf:
 *   node scripts/m11-gras-optik-r3-probe.mjs --label base --runs 3
 *   node scripts/m11-gras-optik-r3-probe.mjs --label azimut --poses 3 --runs 1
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

const LABEL = arg("label", "base");
const RUNS = Number(arg("runs", "3"));
const VW = Number(arg("vw", "640"));
const VH = Number(arg("vh", "360"));
const REPO = resolve(new URL("..", import.meta.url).pathname);
const OUT = resolve(REPO, "shots/abnahme");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-gras-optik-r3");
const PORT = 6600 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const QUERY = "?sim=bind";
const PREFIX = `m11-gras-optik-r3-${LABEL}`;

/** Graszone im Bild: mittleres Feld um den Helden (Boden + Halme); skaliert
 *  mit dem Viewport (640x360-Basis). */
const S = VW / 640;
const CROP = { x: Math.round(160 * S), y: Math.round(95 * S), w: Math.round(320 * S), h: Math.round(180 * S) };
const CROP_SCALE = 3;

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

/**
 * Textur-Metriken aus der LIVE-Gras-Textur (DataTexture im Mesh-Material).
 *
 * Koordinaten: DataTexture mit flipY=false -> Datenzeile 0 = Quad-UNTERKANTE
 * (vgl. grass.ts buildGrassTextureData). 4 Varianten nebeneinander, je 16 px.
 *
 * - foot_rect_share: Anteil der Varianten mit gerader Unterkante. "Gerade" =
 *   die belegte Spanne der Zeile 0 (Fuss) ist NICHT schmaler als die Spanne
 *   der Zeile 1 — also keine weggenommenen Eckpixel (Rechteck-Platte).
 * - single_px_spikes: belegte Pixel, die eine Halmspitze sind (kein belegtes
 *   Pixel direkt darueber) UND hoechstens 1 belegten 4-Nachbarn haben — also
 *   1-px-Einzelpixel ohne Koerperbindung (AD: "Rauschen").
 */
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
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < H; x++) {
          if (!occ(x0 + x, y)) continue;
          if (occ(x0 + x, y + 1)) continue; // keine Spitze
          const nb = (occ(x0 + x - 1, y) ? 1 : 0) + (occ(x0 + x + 1, y) ? 1 : 0)
            + (occ(x0 + x, y - 1) ? 1 : 0) + (occ(x0 + x, y + 1) ? 1 : 0);
          if (nb <= 1) tileSpikes++;
        }
      }
      spikes += tileSpikes;
      tiles.push({
        variant: v,
        bottom_w: bottom.w,
        above_w: above.w,
        straight_bottom: straight,
        spikes: tileSpikes,
      });
    }
    return {
      variants,
      tiles,
      single_px_spikes: spikes,
      foot_rect_share: variants ? Math.round((1000 * rect) / variants) / 1000 : null,
    };
  });
}

/** lookmetrics.py + Laternen-Gradient + R/B-Quotient (python3, reine stdlib). */
const PY = String.raw`
import sys, json
sys.path.insert(0, "/home/ai/games/.tools")
import lookmetrics as lm

def is_grass(px):
    r, g, b = px
    return g > r + 8 and g > b + 4

def lantern(path):
    w, h, bpp, rows = lm.read_png(path)
    s = 2 if w >= 1280 else 1
    W, H = w // s, h // s
    px = [[tuple(rows[y * s][(x * s) * bpp:(x * s) * bpp + 3]) for x in range(W)] for y in range(H)]
    lum = [[0.299 * r + 0.587 * g + 0.114 * b for (r, g, b) in row] for row in px]
    warm = [(x, y) for y in range(H) for x in range(W)
            if px[y][x][0] > px[y][x][1] > px[y][x][2] and px[y][x][0] - px[y][x][2] > 40]
    if warm:
        cx = sum(x for x, _ in warm) / len(warm)
        cy = sum(y for _, y in warm) / len(warm)
    else:
        cx, cy = W / 2, H * 0.55
    k = W / 640.0
    rin0, rin1, rout = 60 * k, 150 * k, 240 * k
    gi, go = [], []
    for y in range(H):
        for x in range(W):
            p = px[y][x]
            if not is_grass(p):
                continue
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if rin0 <= d <= rin1:
                gi.append(p)
            elif d >= rout:
                go.append(p)
    def rb(ps):
        if not ps:
            return None
        r = sum(p[0] for p in ps) / len(ps)
        b = sum(p[2] for p in ps) / len(ps)
        return {"r": round(r, 1), "b": round(b, 1), "rb": round(r / b, 3) if b else None}
    li = [p[0] * 0.299 + p[1] * 0.587 + p[2] * 0.114 for p in gi]
    lo = [p[0] * 0.299 + p[1] * 0.587 + p[2] * 0.114 for p in go]
    ri, ro = rb(gi), rb(go)
    return {"pool_x": round(cx, 1), "pool_y": round(cy, 1),
            "grass_in_n": len(gi), "grass_out_n": len(go),
            "luma_in": round(sum(li) / len(li), 1) if li else None,
            "luma_out": round(sum(lo) / len(lo), 1) if lo else None,
            "luma_diff": round(sum(li) / len(li) - sum(lo) / len(lo), 1) if li and lo else None,
            "rb_in": ri["rb"] if ri else None, "rb_out": ro["rb"] if ro else None,
            "r_in": ri["r"] if ri else None, "b_in": ri["b"] if ri else None,
            "r_out": ro["r"] if ro else None, "b_out": ro["b"] if ro else None,
            "rb_diff": round(ri["rb"] - ro["rb"], 3) if ri and ro else None}

def spread(path):
    w, h, bpp, rows = lm.read_png(path)
    s = 2 if w >= 1280 else 1
    W, H = w // s, h // s
    vals = []
    for y in range(H):
        for x in range(W):
            r, g, b = rows[y * s][(x * s) * bpp:(x * s) * bpp + 3]
            if g > r + 8 and g > b + 4:
                vals.append(0.299 * r + 0.587 * g + 0.114 * b)
    if not vals:
        return None
    vals.sort()
    n = len(vals)
    mean = sum(vals) / n
    std = (sum((v - mean) ** 2 for v in vals) / n) ** 0.5
    return {"n": n, "p10": round(vals[int(n * 0.10)], 1), "p50": round(vals[int(n * 0.50)], 1),
            "p90": round(vals[int(n * 0.90)], 1), "mean": round(mean, 1), "std": round(std, 1),
            "dark_pct": round(100 * sum(1 for v in vals if v < 40) / n, 1)}

out = {}
for p in sys.argv[1:]:
    m = lm.metrics(p)
    m["lantern"] = lantern(p)
    m["grass_spread"] = spread(p)
    out[p] = m
print(json.dumps(out))
`;

function metrics(files) {
  const r = spawnSync("python3", ["-c", PY, ...files], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`metrics: ${r.stderr || r.stdout}`);
  return JSON.parse(r.stdout);
}

/** 3x-Nearest-Crop (kein Verzerren: ganzzahliger Faktor). */
function crop3x(src, dst) {
  const r = spawnSync("convert", [
    src, "-crop", `${CROP.w}x${CROP.h}+${CROP.x}+${CROP.y}`, "+repage",
    "-filter", "point", "-resize", `${CROP_SCALE * 100}%`, dst,
  ], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`convert: ${r.stderr}`);
}

const result = {
  lane: "m11-render3d-gras-optik-r3",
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
    await page.goto(`${BASE}/src/render3d/index.html${QUERY}`, { waitUntil: "load" });
    await page.evaluate((res) => window.__lf3d.setResolution(res[0], res[1]), [VW, VH]);
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 30000 },
    );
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
      // Textur-Metriken (static per Seed): einmal reicht.
      result.texture = await textureMetrics(page);
      if (result.texture?.error) result.errors.push(`texture: ${result.texture.error}`);
    }

    for (const p of POSES) {
      await page.evaluate((pos) => {
        window.__lf3d.sight.setCamera("game");
        window.__lf3d.sight.setPose(pos.x, pos.z);
      }, { x: anchor.x + p.dx, z: anchor.z + p.dz });
      await settle(page);
      const base = `${PREFIX}-r${run}${POSES.length > 1 ? `-${p.name}` : ""}`;
      const file = resolve(OUT, `${base}.png`);
      const cropFile = resolve(OUT, `${base}-crop3x.png`);
      await page.screenshot({ path: file });
      crop3x(file, cropFile);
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
        full: m[file],
        cropMetrics: m[cropFile],
        cropSpread: m[cropFile].grass_spread,
      };
      result.runs.push(rec);
      const outJson = resolve(OUT, `${base}.json`);
      writeFileSync(outJson, JSON.stringify(rec, null, 2));
      copyFileSync(file, resolve(EVIDENCE, `${base}.png`));
      copyFileSync(cropFile, resolve(EVIDENCE, `${base}-crop3x.png`));
      copyFileSync(outJson, resolve(EVIDENCE, `${base}.json`));
      console.log(`${base}: full green=${rec.full.green_pct} edge=${rec.full.edge_pct} ` +
        `luma=${rec.full.luma_mean} steps=${rec.full.value_steps} | crop green=${rec.cropMetrics.green_pct} ` +
        `edge=${rec.cropMetrics.edge_pct} steps=${rec.cropMetrics.value_steps} ` +
        `spread p10/p50/p90=${rec.cropSpread?.p10}/${rec.cropSpread?.p50}/${rec.cropSpread?.p90} ` +
        `std=${rec.cropSpread?.std} dark=${rec.cropSpread?.dark_pct}% | ` +
        `lantern d=${rec.full.lantern.luma_diff} (in ${rec.full.lantern.luma_in} / out ${rec.full.lantern.luma_out}) ` +
        `R/B in ${rec.full.lantern.rb_in} / out ${rec.full.lantern.rb_out} | ` +
        `spikes=${rec.texture?.single_px_spikes} foot_rect=${rec.texture?.foot_rect_share} | ` +
        `calls=${perf.calls} tris=${perf.triangles}`);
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
  grassMeshInScene: result.grassMeshInScene,
  texture: result.texture,
  runs: result.runs.length,
  errors: result.errors,
  summary: summaryPath,
}, null, 2));
process.exit(result.errors.length ? 1 : 0);
