/**
 * m11-post-encode-probe.mjs — Lane m11-render3d-post-encode-poolstruktur.
 *
 * Misst die Encode-/Bloom-Maske-Hebel dieser Lane am Lantern-Lichtkreis.
 * Wiederverwendung der frozen boden-post-lichtkreis-Probe (Szene, Kamera,
 * Anchor-Regionen, Highpass-Definition — identisch, damit die Messreihen
 * vergleichbar bleiben) + Encode-Kennzahlen + Masken-Pixel-Diff:
 *
 *  - Highpass inside/outside, Post-Kanäle, clampRShare, crushBShare,
 *    nearWhiteShare, lit/unlit-Korridore: Definition = frozen Probe
 *    scripts/m11-boden-post-lichtkreis-probe.mjs (Anchor 639,378, Disk 85,
 *    Ring 207–338, Luma-Band-Maske 55–200).
 *  - Encode-Kompressor-Tabelle: Derivat je Kurve (pow 1/2.2 vs sRGB-Piecewise)
 *    je Luma-Stufe — Spiegel zu encodeKompressor() in src/render3d/post.ts.
 *  - --maskdiff: drei Läufe (A = Default, A2 = Default-Wiederholung =
 *    Rauschuntergrund Körnung/Sim-Drift, B = ?bloommask=0 bzw. --query);
 *    Pixel-Diff je Region (inside-Disk / outside-Ring) gegen beide Referenzen.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-post-encode-poolstruktur/ (Abnahme-Kopien
 * NUR mit --shots nach shots/abnahme/).
 *
 * Verwendung:
 *   node scripts/m11-post-encode-probe.mjs --label nach [--query "encode=pow"]
 *     [--maskdiff bloommask=0] [--shots DIR] [--out DIR] [--dist dist]
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "nach");
const QUERY = arg("query", null); // zusätzliche URL-Parameter, z. B. "encode=pow"
const MASKDIFF = arg("maskdiff", null); // Override-Param für Lauf B, z. B. "bloommask=0"
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-post-encode-poolstruktur")));
const SHOTS = arg("shots", null);
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- Frozen Regionen (Anker, bodenlicht-pool-before.json — unverändert
// zur frozen boden-post-Probe, Vergleichbarkeit der Messreihen) ---------------
const ANCHOR = { cx: 639, cy: 378, insideR: 85, ring: [207, 338] };

// ---------- Encode-Kompressor-Tabelle (Spiegel zu encodeKompressor) ----------
function encodeKompressor(x, h = 0.01) {
  const powF = (Math.pow(x + h, 1 / 2.2) - Math.pow(Math.max(x - h, 0), 1 / 2.2)) / (2 * h);
  const srgb = (y) => (y < 0.0031308 ? y * 12.92 : 1.055 * Math.pow(y, 1 / 2.4) - 0.055);
  const sl = Math.max(x - h, 1e-6);
  return { pow: powF, srgb: (srgb(x + h) - srgb(sl)) / (x + h - sl) };
}
const ENCODE_TABLE = [0.1, 0.2, 0.3, 0.42, 0.5, 0.6, 0.7, 0.85, 0.95, 1.05].map((x) => {
  const k = encodeKompressor(x);
  return { luma: x, pow: Math.round(k.pow * 1000) / 1000, srgb: Math.round(k.srgb * 1000) / 1000 };
});

// ---------- Metrik-Funktion (identisch zur frozen boden-post-Probe) ----------
const METRIC_FN_SRC = `
  (dataUrl, anchor) => new Promise((res) => {
    const img = new Image();
    img.src = dataUrl;
    img.decode().then(() => {
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
      const y0 = Math.round(0.58 * h), y1 = Math.round(0.85 * h);
      const lum = new Float32Array(w * h);
      for (let i = 0, p = 0; i < data.length; i += 4, p++) lum[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const B = 24;
      const hp = (cx, cy, rIn, rOut) => {
        const vals = [];
        for (let y = y0; y < y1; y++) {
          for (let x = Math.max(0, cx - rOut); x <= Math.min(w - 1, cx + rOut); x++) {
            const dx = x - cx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy);
            if (d < rIn || d > rOut) continue;
            const L = lum[y * w + x];
            if (L > 200 || L < 55) continue;
            let s = 0, n = 0;
            for (let by = -B / 2; by < B / 2; by += 3) for (let bx = -B / 2; bx < B / 2; bx += 3) {
              const yy = Math.min(h - 1, Math.max(0, y + by)), xx = Math.min(w - 1, Math.max(0, x + bx));
              s += lum[yy * w + xx]; n++;
            }
            vals.push(L - s / n);
          }
        }
        if (vals.length < 200) return { n: vals.length, std: null, note: "zu wenige Pixel" };
        const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
        const std = Math.sqrt(vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / vals.length);
        return { n: vals.length, std: Math.round(std * 100) / 100 };
      };
      const highpass = { inside: hp(anchor.cx, anchor.cy, 0, anchor.insideR), outside: hp(anchor.cx, anchor.cy, anchor.ring[0], anchor.ring[1]) };
      const ch = { R: [], G: [], B: [] };
      let nearWhite = 0, total = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = Math.max(0, anchor.cx - anchor.insideR); x <= Math.min(w - 1, anchor.cx + anchor.insideR); x++) {
          const dx = x - anchor.cx, dy = y - anchor.cy;
          if (dx * dx + dy * dy > anchor.insideR * anchor.insideR) continue;
          const i = (y * w + x) * 4;
          ch.R.push(data[i]); ch.G.push(data[i + 1]); ch.B.push(data[i + 2]);
          if (Math.min(data[i], data[i + 1], data[i + 2]) >= 245) nearWhite++;
          total++;
        }
      }
      const q = (arr, p) => arr[Math.min(arr.length - 1, Math.max(0, Math.round(p * (arr.length - 1))))];
      const chan = {};
      for (const k of ["R", "G", "B"]) {
        const a = ch[k].slice().sort((x, y) => x - y);
        const mean = a.reduce((s, v) => s + v, 0) / a.length;
        chan[k] = { p2: q(a, 0.02), p50: q(a, 0.5), p95: q(a, 0.95),
          std: Math.round(Math.sqrt(a.reduce((s, v) => s + (v - mean) * (v - mean), 0) / a.length) * 100) / 100 };
      }
      const post = {
        channels: chan,
        clampRSharePct: Math.round((ch.R.filter((v) => v >= 216).length / total) * 1000) / 10,
        crushBSharePct: Math.round((ch.B.filter((v) => v <= 2).length / total) * 1000) / 10,
        insidePx: total,
      };
      let nw = 0, all = 0;
      for (let i = 0; i < data.length; i += 4) { if (Math.min(data[i], data[i + 1], data[i + 2]) >= 245) nw++; all++; }
      post.nearWhiteSharePct = Math.round((nw / all) * 10000) / 100;
      const mean = (rect) => {
        const [fx0, fy0, fx1, fy1] = rect;
        const x0 = Math.round(fx0 * w), x1 = Math.round(fx1 * w);
        const ya = Math.round(fy0 * h), yb = Math.round(fy1 * h);
        let rs = 0, gs = 0, bs = 0, n = 0;
        for (let y = ya; y < yb; y++) for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4; rs += data[i]; gs += data[i + 1]; bs += data[i + 2]; n++;
        }
        const r = Math.round(rs / n), g = Math.round(gs / n), b = Math.round(bs / n);
        return { rectNorm: rect, rgb: [r, g, b],
          hex: "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join(""),
          lumaPct: Math.round(((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255) * 1000) / 10 };
      };
      const UNLIT = [[0.06, 0.30, 0.14, 0.38], [0.84, 0.30, 0.92, 0.38]];
      const LIT = [[0.44, 0.52, 0.49, 0.57], [0.52, 0.55, 0.57, 0.6], [0.46, 0.6, 0.51, 0.64]];
      res({ highpass, post, unlit: UNLIT.map(mean), lit: LIT.map(mean) });
    });
  })
`;

// ---------- Pixel-Diff je Region (Maske-Nachweis K3) --------------------------
const DIFF_FN_SRC = `
  (dataUrlA, dataUrlB, anchor) => new Promise((res) => {
    const load = (u) => new Promise((r2) => { const im = new Image(); im.src = u; im.decode().then(() => r2(im)); });
    Promise.all([load(dataUrlA), load(dataUrlB)]).then(([ia, ib]) => {
      const cv = document.createElement("canvas"); cv.width = ia.width; cv.height = ia.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(ia, 0, 0);
      const A = ctx.getImageData(0, 0, ia.width, ia.height).data;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(ib, 0, 0);
      const Bd = ctx.getImageData(0, 0, ia.width, ia.height).data;
      const region = (rIn, rOut) => {
        let maxD = 0, sum = 0, n = 0, gt2 = 0, gt8 = 0;
        const y0 = Math.round(0.58 * ia.height), y1 = Math.round(0.85 * ia.height);
        for (let y = y0; y < y1; y++) {
          for (let x = Math.max(0, anchor.cx - rOut); x <= Math.min(ia.width - 1, anchor.cx + rOut); x++) {
            const dx = x - anchor.cx, dy = y - anchor.cy, d = Math.sqrt(dx * dx + dy * dy);
            if (d < rIn || d > rOut) continue;
            const i = (y * ia.width + x) * 4;
            for (let c = 0; c < 3; c++) {
              const d2 = Math.abs(A[i + c] - Bd[i + c]);
              maxD = Math.max(maxD, d2); sum += d2; n++;
              if (d2 > 2) gt2++; if (d2 > 8) gt8++;
            }
          }
        }
        return { maxDiff: maxD, meanDiff: Math.round((sum / n) * 100) / 100, pctGt2: Math.round((gt2 / n) * 10000) / 100, pctGt8: Math.round((gt8 / n) * 10000) / 100, n };
      };
      res({
        insideDisk: region(0, anchor.insideR),
        outsideRing: region(anchor.ring[0], anchor.ring[1]),
      });
    });
  })
`;

const result = {
  script: "scripts/m11-post-encode-probe.mjs",
  label: LABEL,
  query: QUERY,
  maskdiff: MASKDIFF,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: `render3d/index.html?mock=1${QUERY ? `&${QUERY}` : ""}`,
  anchor: ANCHOR,
  encodeKompressor: ENCODE_TABLE,
  shots: {},
  metrics: null,
  diff: null,
  errors: [],
  rendererString: null,
  rendererValid: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen (oder --dist setzen).`);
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

/** Ein Lauf: Seite laden, setzen, settle, Screenshot → dataUrl. */
async function runLoad(pw, url, shotName) {
  const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  try {
    const context = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`pageerror[${shotName}]: ${e}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource/.test(m.text())) return;
      result.errors.push(`console[${shotName}]: ${m.text()}`);
    });
    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 20000 },
    );
    await page.evaluate((res) => {
      window.__lf3d.setResolution(res[0], res[1]);
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
    }, [VW, VH]);
    // identisch zur frozen Probe: EIN settle NACH setCamera/setPose
    await page.evaluate((f) => new Promise((res2) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res2(n); }
      requestAnimationFrame(tick);
    }), 90);
    let path = null;
    if (SHOTS) {
      path = resolve(SHOTS, shotName);
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path });
    } else {
      const tmp = resolve(OUT, shotName);
      mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: tmp });
      path = tmp;
    }
    const info = await page.evaluate(() => ({
      rendererString: window.__lf3d.rendererString,
    }));
    result.rendererString = info.rendererString;
    result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
    return `data:image/png;base64,${readFileSync(path).toString("base64")}`;
  } finally {
    await browser.close().catch(() => {});
  }
}

let pw = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  pw = await loadPlaywright();

  const urlA = `${base}/render3d/index.html?mock=1${QUERY ? `&${QUERY}` : ""}`;
  const dataA = await runLoad(pw, urlA, `m11-post-encode-${LABEL}-game.png`);
  result.shots.A = dataA ? `${SHOTS ?? OUT}/m11-post-encode-${LABEL}-game.png` : null;
  // Metriken im Browser-Kontext rechnen (Canvas + Image-Decodierung):
  {
    const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
    const context = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page = await context.newPage();
    await page.goto("about:blank");
    result.metrics = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(dataA)}, ${JSON.stringify(ANCHOR)})`);
    await browser.close().catch(() => {});
  }

  if (MASKDIFF) {
    const dataA2 = await runLoad(pw, urlA, `m11-post-encode-${LABEL}-noise.png`);
    const urlB = `${base}/render3d/index.html?mock=1&${MASKDIFF}${QUERY ? `&${QUERY}` : ""}`;
    const dataB = await runLoad(pw, urlB, `m11-post-encode-${LABEL}-b.png`);
    const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
    const context = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page = await context.newPage();
    await page.goto("about:blank");
    result.diff = {
      noiseFloor_A_vs_A2: await page.evaluate(`(${DIFF_FN_SRC})(${JSON.stringify(dataA)}, ${JSON.stringify(dataA2)}, ${JSON.stringify(ANCHOR)})`),
      maskOff_A_vs_B: await page.evaluate(`(${DIFF_FN_SRC})(${JSON.stringify(dataA)}, ${JSON.stringify(dataB)}, ${JSON.stringify(ANCHOR)})`),
    };
    await browser.close().catch(() => {});
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (pw) server.kill();
  else server.kill();
}

const outPath = resolve(OUT, `post-encode-${LABEL}.json`);
writeFileSync(outPath, JSON.stringify(result, null, 2));
const m = result.metrics;
console.log(JSON.stringify({
  label: LABEL,
  query: QUERY,
  highpass: m?.highpass,
  post: m?.post,
  lit: m?.lit?.map((r) => `${r.hex} ${r.lumaPct}%`),
  unlit: m?.unlit?.map((r) => `${r.hex} ${r.lumaPct}%`),
  diff: result.diff,
  rendererString: result.rendererString,
  errors: result.errors,
  json: outPath,
}, null, 2));
