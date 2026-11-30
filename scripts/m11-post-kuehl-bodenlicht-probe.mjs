/**
 * m11-post-kuehl-bodenlicht-probe.mjs — Lane m11-render3d-post-kuehl-bodenlicht.
 *
 * DECKGLAS-Probe: Metrik-Code 1:1 aus der frozen Probe
 * scripts/m11-boden-post-lichtkreis-probe.mjs (NICHT modifiziert — deren
 * Highpass-/Regionen-Definition ist der Vergleichsmaßstab) — einziger
 * Unterschied: `--extra` hängt zusätzliche Query-Parameter an den Entry
 * (Beleg-Overrides der Post-Pipeline, Muster `?dof=0`: `&bloom=0`,
 * `&encode=srgb`), damit Teilbeiträge der Hebel einzeln gemessen werden
 * können, und `--out`/`--tag` für eigene Belegpfade.
 *
 * Verwendung:
 *   node scripts/m11-post-kuehl-bodenlicht-probe.mjs --label nachher [--extra "&bloom=0"] [--dbg albedo] [--dist dist]
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-post-kuehl-bodenlicht/.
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

const LABEL = arg("label", "nachher");
const DBG = arg("dbg", null); // null | "albedo"
const EXTRA = arg("extra", ""); // zusätzliche Query-Parameter, z. B. "&bloom=0"
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-post-kuehl-bodenlicht")));
const SHOTS = arg("shots", null);
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- Frozen Akzeptanzgrenzen (Lane-Doku K1, VOR der Messung fixiert) --
const LIMITS = {
  insideStdMin: 10, // K2-Ziel (K1: auf diesem Weltstand via albedo-Decke 3.56 ehrlich nicht erreichbar — dokumentiert)
  insideStdKeep: 6.08, // K1-Ist: monoton nicht verschlechtern
  outsideStdDeltaMaxPct: 5, // K2 Erhalt
  nearWhiteMaxPct: 4.16, // night-exposure Erhalt
  crushBShareMaxPct: 16.4, // ERHALT (K1-Ist 15.8)
  litWarmMinRB: 178, // ERHALT (Kern-Rechtecke 2+3, K1-Ist 206/207)
};

// ---------- Frozen Regionen (Anker, identisch zur frozen Probe) --------------
const ANCHOR = { cx: 639, cy: 378, insideR: 85, ring: [207, 338] };

// METRIC_FN_SRC 1:1 aus scripts/m11-boden-post-lichtkreis-probe.mjs (frozen).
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
      const luma = (i) => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      const y0 = Math.round(0.58 * h), y1 = Math.round(0.85 * h);
      window.__LF_ALBEDO_DBG = window.__LF_ALBEDO_DBG === true;
      const lum = new Float32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) lum[y * w + x] = luma((y * w + x) * 4);
      const B = 24;
      const hp = (cx0, cy0, rIn, rOut) => {
        const vals = [];
        for (let y = y0; y < y1; y++) {
          for (let x = Math.max(0, Math.round(cx0 - rOut)); x <= Math.min(w - 1, Math.round(cx0 + rOut)); x++) {
            const dx = x - cx0, dy = y - cy0;
            const r = Math.hypot(dx, dy);
            if (r < rIn || r > rOut) continue;
            const i = (y * w + x) * 4;
            const L = luma(i);
            if (L > 200 || L < (window.__LF_ALBEDO_DBG ? 8 : 55)) continue;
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
      const highpass = {
        inside: hp(anchor.cx, anchor.cy, 0, anchor.insideR),
        outside: hp(anchor.cx, anchor.cy, anchor.ring[0], anchor.ring[1]),
      };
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
        chan[k] = {
          p2: q(a, 0.02), p50: q(a, 0.5), p95: q(a, 0.95),
          std: Math.round(Math.sqrt(a.reduce((s, v) => s + (v - mean) * (v - mean), 0) / a.length) * 100) / 100,
        };
      }
      const post = {
        channels: chan,
        clampRSharePct: Math.round((ch.R.filter((v) => v >= 216).length / total) * 1000) / 10,
        crushBSharePct: Math.round((ch.B.filter((v) => v <= 2).length / total) * 1000) / 10,
        insidePx: total,
      };
      let nw = 0, all = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (Math.min(data[i], data[i + 1], data[i + 2]) >= 245) nw++;
        all++;
      }
      post.nearWhiteSharePct = Math.round((nw / all) * 10000) / 100;
      const mean = (rect) => {
        const [fx0, fy0, fx1, fy1] = rect;
        const x0 = Math.round(fx0 * w), x1 = Math.round(fx1 * w);
        const ya = Math.round(fy0 * h), yb = Math.round(fy1 * h);
        let rs = 0, gs = 0, bs = 0, n = 0;
        for (let y = ya; y < yb; y++) for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4;
          rs += data[i]; gs += data[i + 1]; bs += data[i + 2]; n++;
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

const dbgTag = DBG ? `-${DBG}` : "";
const extraTag = EXTRA ? EXTRA.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "") : "";
const result = {
  script: "scripts/m11-post-kuehl-bodenlicht-probe.mjs",
  label: LABEL,
  dbg: DBG ?? "final",
  extraQuery: EXTRA,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: `render3d/index.html?mock=1${DBG ? `&dbg=${DBG}` : ""}${EXTRA}`,
  anchor: ANCHOR,
  limits: LIMITS,
  shots: {},
  metrics: null,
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
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  const query = `?mock=1${DBG ? `&dbg=${DBG}` : ""}${EXTRA}`;
  await page.goto(`${base}/render3d/index.html${query}`, { waitUntil: "load" });
  await page.evaluate((dbg) => { window.__LF_ALBEDO_DBG = dbg; }, DBG === "albedo");
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);
  await settle();
  const file = `m11-post-kuehl-${LABEL}${dbgTag}${extraTag ? `-${extraTag}` : ""}-game.png`;
  const written = [];
  for (const dir of [OUT, ...(SHOTS ? [SHOTS] : [])]) {
    const p = resolve(dir, file);
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: p });
    written.push(p);
  }
  result.shots.game = written;

  const dataUrl = `data:image/png;base64,${readFileSync(written[0]).toString("base64")}`;
  result.metrics = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(dataUrl)}, ${JSON.stringify(ANCHOR)})`);

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    status: document.getElementById("lf3d-status")?.textContent ?? null,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

const outPath = resolve(OUT, `post-kuehl-${LABEL}${dbgTag}${extraTag ? `-${extraTag}` : ""}.json`);
writeFileSync(outPath, JSON.stringify(result, null, 2));
const m = result.metrics;
console.log(JSON.stringify({
  label: LABEL,
  extra: EXTRA,
  highpass: m?.highpass,
  channels: m?.post?.channels,
  clampRSharePct: m?.post?.clampRSharePct,
  crushBSharePct: m?.post?.crushBSharePct,
  nearWhiteSharePct: m?.post?.nearWhiteSharePct,
  lit: m?.lit?.map((r) => `${r.hex} ${r.lumaPct}%`),
  unlit: m?.unlit?.map((r) => `${r.hex} ${r.lumaPct}%`),
  rendererString: result.rendererString,
  errors: result.errors,
  json: outPath,
}, null, 2));
