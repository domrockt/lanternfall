/**
 * m11-boden-post-lichtkreis-probe.mjs — Lane m11-render3d-boden-post-lichtkreis.
 *
 * Misst die Post-Kette (src/render3d/post.ts) am Lantern-Lichtkreis: die
 * Struktur-Kompression der Bodentextur passiert laut Falsifikation der Lane
 * m11-render3d-bodenlicht-pool (2026-11-29) NICHT im Bodenlicht-Term, sondern
 * in Grade-/Chroma-Stufen des Composites. Wiederverwendung der frozen
 * bodenlicht-pool-Probe (Szene, Kamera, Anker-Regionen) + Post-Metriken:
 *
 *  - Highpass-Struktur (Luma-Std nach 24-px-Box-Tiefpass, Definition wie
 *    scripts/m11-boden-detail-probe.mjs), Regionen AM ANKER VERANKERT
 *    (bodenlicht-pool-before.json der Messbasis-Lane, deterministisch):
 *      inside  = Disk r <= 85 px um (639, 378) ∩ Bodenband y 58–85 %
 *      outside = Ring 207–338 px, dieselbe Maske; Luma-Band-Maske 55–200
 *  - Post-Kanäle (inside, final): R/G/B p2/p50/p95 + Std,
 *    clampRShare (R >= 216 — Grade-Klemme 1.0 * 0.85 * 255 = 216.75),
 *    crushBShare (B <= 2 — Chroma-Crush),
 *  - nearWhiteShare (min(R,G,B) >= 255-10) über das ganze Bild (Erhalt-
 *    Pflicht night-exposure: <= 4,16 %),
 *  - Korridore (lit/unlit Rechtecke) + jsErrors + rendererString.
 *
 * Modi:  Default = final-Render.  --dbg albedo rendert ?dbg=albedo
 * (Welt-Terrain ohne Licht-Term — Referenz "Textur voll vorhanden"; die
 * Post-Lane darf die Welt nicht ändern, der albedo-Lauf ist der Negativ-Check).
 *
 * Verwendung:
 *   node scripts/m11-boden-post-lichtkreis-probe.mjs --label vorher [--dbg albedo] [--dist dist]
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Kein Deliverable: JSON/PNG nach
 * ~/games/.evidence/m11-render3d-boden-post-lichtkreis/ (Abnahme-Kopien NUR
 * mit --shots, Label nachher, nach shots/abnahme/).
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
const hasFlag = (name) => process.argv.includes(`--${name}`);

const LABEL = arg("label", "vorher");
const DBG = arg("dbg", null); // null | "albedo"
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-boden-post-lichtkreis")));
const SHOTS = arg("shots", null);
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- Frozen Akzeptanzgrenzen (Lane-Doku K1, VOR der Messung fixiert) --
const LIMITS = {
  insideStdMin: 10, // K2: final inside-Std (von 4,74 Richtung albedo ~18)
  outsideStdDeltaMaxPct: 5, // K2 Erhalt
  albedoStdDeltaMaxPct: 2, // K2 Negativ-Check (Post ändert die Welt nicht)
  nearWhiteMaxPct: 4.16, // night-exposure Erhalt
  crushBShareMaxPct: 30, // K3 (von 90,4 %)
  clampRShareMaxPct: 30, // K3
  litLumaPct: [33, 55], // Torf-Gate-Band (Erhalt)
  litWarmMinRB: 30,
};

// ---------- Frozen Regionen (Anker, bodenlicht-pool-before.json) -------------
// mock=1, Seed 1337, game-Kamera, Lichtkreis R = 2,45 m — deterministisch.
const ANCHOR = { cx: 639, cy: 378, insideR: 85, ring: [207, 338] };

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
      // Highpass (Definition boden-detail-Probe): 24-px-Box-Tiefpass,
      // Luma-Band-Maske 55–200 (Gegner-Sprites dunkel / Glow hell raus).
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
            // dbg=albedo: Referenz-Render ist dunkel (p50 < 55) — Maske-Unter-
            // grenze dann 8 statt 55 (Glow-Filter > 200 bleibt; Iteration 1/2).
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
      // Post-Kanäle inside (Disk ∩ Bodenband, OHNE Luma-Maske — volle Verteilung):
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
      // near-white über das GANZE Bild (Erhalt night-exposure <= 4,16 %).
      let nw = 0, all = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (Math.min(data[i], data[i + 1], data[i + 2]) >= 245) nw++;
        all++;
      }
      post.nearWhiteSharePct = Math.round((nw / all) * 10000) / 100;
      // Korridore (lit/unlit Rechtecke, identisch bodenlicht-pool-Probe).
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
const result = {
  script: "scripts/m11-boden-post-lichtkreis-probe.mjs",
  label: LABEL,
  dbg: DBG ?? "final",
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: DBG
    ? `render3d/index.html?mock=1&dbg=${DBG} (albedo-Referenz: Terrain ohne Licht-Term)`
    : "render3d/index.html?mock=1 (deterministische Debug-Quelle MOCK (debug), Seed 1337)",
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
  const query = DBG ? `?mock=1&dbg=${DBG}` : "?mock=1";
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
  const file = `m11-boden-post-${LABEL}${dbgTag}-game.png`;
  const written = [];
  for (const dir of [OUT, ...(SHOTS ? [SHOTS] : [])]) {
    const p = resolve(dir, file);
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: p });
    written.push(p);
  }
  result.shots.game = written;
  const gameShot = written[0];

  const dataUrl = `data:image/png;base64,${readFileSync(gameShot).toString("base64")}`;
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

const outPath = resolve(OUT, `boden-post-${LABEL}${dbgTag}.json`);
writeFileSync(outPath, JSON.stringify(result, null, 2));
const m = result.metrics;
console.log(JSON.stringify({
  label: LABEL,
  dbg: result.dbg,
  highpass: m?.highpass,
  post: m?.post,
  lit: m?.lit?.map((r) => `${r.hex} ${r.lumaPct}%`),
  unlit: m?.unlit?.map((r) => `${r.hex} ${r.lumaPct}%`),
  rendererString: result.rendererString,
  errors: result.errors,
  json: outPath,
}, null, 2));
