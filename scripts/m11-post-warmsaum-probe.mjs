#!/usr/bin/env node
/**
 * m11-post-warmsaum-probe.mjs — Lane m11-render3d-post-warmsaum-carveout
 * (K0 Vorher / K2 Nachher). Werkzeug, kein Deliverable.
 *
 * Frage (Doku m11-render3d-h5-warm-saum-r2, Offener Punkt 1):
 *   Der Rim-Gain-Schritt 1,75 -> 1,85 bringt im BILD fast nichts (Δ ≈ 0),
 *   weil der Post-Pfad die warme Rim-Chroma im Laternenpool desaturiert
 *   (src/render3d/post.ts: POOL_CHROMA_DESAT + mix(color, vec3(pcLuma), ...)).
 *
 * Methode (echter Pfad: dist/, ?sim=bind, Kamera "game", Frame eingefroren):
 *   3 feste Szenen je Aufloesung:
 *     S1 MIT Rim   : treant am Anker (Laterne + 1,9 m), Gain 1,75 und 1,85
 *     S2 OHNE Rim  : dieselbe Figur, uRimClassGain[block] = 0 (Kontur/Basis)
 *     S3 Boden     : Mesh + Schatten aus (Boden ohne Gegner)
 *   Rim-Maske = |S1(1,75) - S2| >= 2/255 (nur der Koerper-Saum; rimF = 0 im
 *   Laternenkreis). Gemessen werden auf der geposteten 8-bit-Ausgabe:
 *     Luma (Rec.709 0..255), r-b und Chroma je Rim-Maske, plus Bodenflaechen
 *     im warmen Pool (r <= 0,30 h) und kalt (r >= 0,42 h).
 *   Zusatz-A/B (Ursachenbeleg, sekundaer): gleiche Messung mit
 *   ?bloommask=0 (Pool-Desat + Pool-Bloom aus). Die Rim-Luma-Zahl dieser
 *   Seite ist NICHT torrelevant (Bloom mit aus), die r-b-Differenz zeigt,
 *   wie viel Warm-Chroma der Post-Term entfernt.
 *
 * Keine FPS-/Zeitmessung -> kein flock.
 *
 * Aufruf:
 *   node scripts/m11-post-warmsaum-probe.mjs --tag vorher
 *   node scripts/m11-post-warmsaum-probe.mjs --tag nachher
 * Ausgabe: ~/games/.evidence/<lane>/<tag>/probe.json + PNGs
 *          plus shots/abnahme/m11-post-warmsaum-<tag>-*.png (nur Belege)
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LANE = "m11-render3d-post-warmsaum-carveout";
const EVID = join(homedir(), "games/.evidence", LANE);
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
};
const TAG = arg("tag", "vorher");
const KLASSE = arg("klasse", "treant");
const FACINGS = arg("facings", "2,4").split(",").map(Number).filter((n) => !Number.isNaN(n));
const RESOS_FILTER = arg("resos", null);
const GAINS = [0, 1.75, 1.85];
const OUTDIR = join(EVID, TAG);
const SHOTDIR = join(ROOT, "shots/abnahme");
mkdirSync(OUTDIR, { recursive: true });
mkdirSync(SHOTDIR, { recursive: true });

const RESOS = [
  { name: "640x360", w: 640, h: 360, method: "setResolution", viewport: [640, 360] },
  { name: "1280x720", w: 1280, h: 720, method: "query-host", resParam: "host", viewport: [1280, 720] },
];

// ------------------------------------------------------------------ page fns
const SETTLE_FN = (frames) => new Promise((res) => {
  let n = 0;
  function tick() { if (++n < frames) requestAnimationFrame(tick); else res(n); }
  requestAnimationFrame(tick);
});

const FREEZE_FN = () => {
  if (window.__lf3dRafOrig) return false;
  window.__lf3dRafOrig = window.requestAnimationFrame.bind(window);
  window.__lf3dFreezeT = performance.now();
  window.requestAnimationFrame = (cb) => window.__lf3dRafOrig(() => cb(window.__lf3dFreezeT));
  return true;
};

const SCAN_FN = (klasse) => {
  const A = window.__lf3dBillboardAtlas;
  for (let t = 0; t < A.blocksPerType.length; t++) {
    const block = A.blocksPerType[t];
    const classId = A.real[block] ?? null;
    if (classId === klasse) {
      return { type: t, block, quadM: window.__lf3dBillboards.billboardHeightForType(t) };
    }
  }
  return null;
};

const PLAN_FN = ({ type, facing }) => {
  const B = window.__lf3dBillboards;
  const L = B.mesh.material.uniforms.uLantern.value;
  const x = L.x + 1.9;
  const z = L.z;
  B.setInstanceOverride([{ x, z, type, facing, frame: 0 }]);
  return { x, z, facing, distH: 1.9, lantern: { x: +L.x.toFixed(3), y: +L.y.toFixed(3), z: +L.z.toFixed(3) } };
};

const HIDE_FN = (visible) => {
  const B = window.__lf3dBillboards;
  B.mesh.visible = visible;
  B.shadows.visible = visible;
};

const SET_GAIN_FN = ({ block, gain }) => {
  const u = window.__lf3dBillboards.mesh.material.uniforms;
  if (!window.__lf3dRimGainLive) window.__lf3dRimGainLive = u.uRimClassGain.value[block];
  u.uRimClassGain.value[block] = gain;
  return { block, gain, live: window.__lf3dRimGainLive };
};

const READ_FN = () => {
  const D = window.__lf3dBillboardAtlasDebug;
  const T = D.THREE;
  const B = window.__lf3dBillboards;
  const cam = D.camera();
  const size = new T.Vector2();
  D.renderer().getSize(size);
  const m4 = new T.Matrix4();
  const a = new T.Vector3();
  const q = new T.Quaternion();
  const s = new T.Vector3();
  B.mesh.getMatrixAt(0, m4);
  m4.decompose(a, q, s);
  const toPx = (v) => ({ x: (v.x * 0.5 + 0.5) * size.x, y: (1 - (v.y * 0.5 + 0.5)) * size.y });
  const foot = new T.Vector3(a.x, a.y, a.z).project(cam);
  const head = new T.Vector3(a.x, a.y + Math.abs(s.y), a.z).project(cam);
  return {
    buffer: { w: size.x, h: size.y },
    footPx: toPx(foot), headPx: toPx(head),
    heightPx: Math.abs(foot.y - head.y) * size.y * 0.5,
  };
};

/**
 * Messung auf der geposteten Ausgabe (clip-lokal = volles Bild).
 * urls: { g0, g175, g185, ground } als data-URLs.
 */
const MEASURE_FN = async ({ urls, size }) => {
  const load = async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    cv.getContext("2d").drawImage(img, 0, 0);
    return { data: cv.getContext("2d").getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
  };
  const G = {};
  for (const k of Object.keys(urls)) G[k] = await load(urls[k]);
  const w = G.g0.w, h = G.g0.h;
  const luma = (img, i) => 0.2126 * img.data[i] + 0.7152 * img.data[i + 1] + 0.0722 * img.data[i + 2];
  const rb = (img, i) => img.data[i] - img.data[i + 2];
  const chroma = (img, i) => Math.max(img.data[i], img.data[i + 1], img.data[i + 2]) - Math.min(img.data[i], img.data[i + 1], img.data[i + 2]);
  const maxDiff = (a, b, i) => Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
  const N = w * h;
  const rim = new Uint8Array(N);
  const body = new Uint8Array(N);
  let rimN = 0, bodyN = 0;
  for (let i = 0; i < N; i++) {
    if (maxDiff(G.g175, G.g0, i * 4) >= 2) { rim[i] = 1; rimN++; }
    if (maxDiff(G.g0, G.ground, i * 4) > 6) { body[i] = 1; bodyN++; }
  }
  // 1-px Dilatation der Rim-Maske fuer die Bodenregion (Anti-Alias-Saum).
  const rimD = new Uint8Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (rim[i]) { rimD[i] = 1; continue; }
    for (let dy = -1; dy <= 1 && !rimD[i]; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && rim[yy * w + xx]) { rimD[i] = 1; break; }
    }
  }
  // Boden ohne Gegner, Regionen relativ zur Bildmitte (= Pool-Zentrum uPoolCenter).
  const cx = w / 2, cy = h / 2;
  const din = (i) => Math.hypot((i % w) - cx, (i / w | 0) - cy) / h;
  const warmGround = [], coldGround = [];
  for (let i = 0; i < N; i++) {
    if (rimD[i] || body[i]) continue;
    const d = din(i);
    if (d <= 0.30) warmGround.push(i);
    else if (d >= 0.42) coldGround.push(i);
  }
  const mean = (arr, fn) => (arr.length ? arr.reduce((s, i) => s + fn(i), 0) / arr.length : null);
  const stat = (idx, img) => ({
    n: idx.length,
    luma: mean(idx, (i) => luma(img, i * 4)),
    rb: mean(idx, (i) => rb(img, i * 4)),
    chroma: mean(idx, (i) => chroma(img, i * 4)),
  });
  const r2 = (v) => (typeof v === "number" ? +v.toFixed(3) : null);
  const rimIdx = [];
  for (let i = 0; i < N; i++) if (rim[i]) rimIdx.push(i);
  const rimStat = (img) => ({
    luma: mean(rimIdx, (i) => luma(img, i * 4)),
    rb: mean(rimIdx, (i) => rb(img, i * 4)),
    chroma: mean(rimIdx, (i) => chroma(img, i * 4)),
  });
  // Körper-Referenz: erodiertes Inneres (2 px im 720p, 1 px bei 640) fuer bodyMed.
  const erode = h >= 500 ? 2 : 1;
  const dist = new Float32Array(N);
  for (let i = 0; i < N; i++) dist[i] = body[i] ? 0 : 1e6;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let v = dist[i];
    if (x > 0) v = Math.min(v, dist[i - 1] + 1);
    if (y > 0) v = Math.min(v, dist[i - w] + 1);
    if (x > 0 && y > 0) v = Math.min(v, dist[i - w - 1] + Math.SQRT2);
    if (x < w - 1 && y > 0) v = Math.min(v, dist[i - w + 1] + Math.SQRT2);
    dist[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    let v = dist[i];
    if (x < w - 1) v = Math.min(v, dist[i + 1] + 1);
    if (y < h - 1) v = Math.min(v, dist[i + w] + 1);
    if (x < w - 1 && y < h - 1) v = Math.min(v, dist[i + w + 1] + Math.SQRT2);
    if (x > 0 && y < h - 1) v = Math.min(v, dist[i + w - 1] + Math.SQRT2);
    dist[i] = v;
  }
  const bodyIdx = [];
  for (let i = 0; i < N; i++) if (body[i] && dist[i] >= erode) bodyIdx.push(i);
  const bodyStats = stat(bodyIdx, G.g0);
  const rimPool = rimIdx.filter((i) => din(i) <= 0.36).length;
  const s0 = rimStat(G.g0), s175 = rimStat(G.g175), s185 = rimStat(G.g185);
  const gw = { g0: stat(warmGround, G.g0), g175: stat(warmGround, G.g175), g185: stat(warmGround, G.g185) };
  const gc = { g0: stat(coldGround, G.g0), g175: stat(coldGround, G.g175), g185: stat(coldGround, G.g185) };
  const d = (a, b, key) => (a?.[key] !== null && b?.[key] !== null ? b[key] - a[key] : null);
  const stepLuma = d(s175, s185, "luma");
  const stepRB = d(s175, s185, "rb");
  return {
    size: { w, h },
    rimPixels: rimN,
    rimInsidePoolShare: rimN ? +(rimPool / rimN).toFixed(3) : null,
    bodyPixels: bodyN,
    bodyMed: { luma: r2(bodyStats.luma), rb: r2(bodyStats.rb), chroma: r2(bodyStats.chroma) },
    rim: {
      g0: { luma: r2(s0.luma), rb: r2(s0.rb), chroma: r2(s0.chroma) },
      g175: { luma: r2(s175.luma), rb: r2(s175.rb), chroma: r2(s175.chroma) },
      g185: { luma: r2(s185.luma), rb: r2(s185.rb), chroma: r2(s185.chroma) },
    },
    deltas: {
      dLumaVsBody_175: r2(s175.luma - bodyStats.luma),
      dLumaVsBody_185: r2(s185.luma - bodyStats.luma),
      dRBVsBody_175: r2(s175.rb - bodyStats.rb),
      dRBVsBody_185: r2(s185.rb - bodyStats.rb),
      gainLuma_0_175: r2(s175.luma - s0.luma),
      gainRB_0_175: r2(s175.rb - s0.rb),
      gainLuma_0_185: r2(s185.luma - s0.luma),
      gainRB_0_185: r2(s185.rb - s0.rb),
      stepLuma_175_185: r2(stepLuma),
      stepLumaPct: s175.luma ? +((stepLuma / s175.luma) * 100).toFixed(2) : null,
      stepRB_175_185: r2(stepRB),
      stepRBPct: s175.rb ? +((stepRB / s175.rb) * 100).toFixed(2) : null,
      // Rim-Chroma-Erhalt gegen die Rim-Chroma ohne Post-Desat (Seite ?bloommask=0)
      chromaVsOff: null,
    },
    groundWarm: {
      n: gw.g0.n,
      g0: { luma: r2(gw.g0.luma), rb: r2(gw.g0.rb), chroma: r2(gw.g0.chroma) },
      g175: { luma: r2(gw.g175.luma), rb: r2(gw.g175.rb), chroma: r2(gw.g175.chroma) },
      g185: { luma: r2(gw.g185.luma), rb: r2(gw.g185.rb), chroma: r2(gw.g185.chroma) },
      dLuma_gain175: r2(gw.g175.luma - gw.g0.luma),
      dRB_gain175: r2(gw.g175.rb - gw.g0.rb),
    },
    groundCold: {
      n: gc.g0.n,
      g0: { luma: r2(gc.g0.luma), rb: r2(gc.g0.rb), chroma: r2(gc.g0.chroma) },
      g175: { luma: r2(gc.g175.luma), rb: r2(gc.g175.rb), chroma: r2(gc.g175.chroma) },
      g185: { luma: r2(gc.g185.luma), rb: r2(gc.g185.rb), chroma: r2(gc.g185.chroma) },
      dLuma_gain175: r2(gc.g175.luma - gc.g0.luma),
      dRB_gain175: r2(gc.g175.rb - gc.g0.rb),
    },
  };
};

async function ladePlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

// ------------------------------------------------------------------ main
const result = {
  lane: LANE,
  tag: TAG,
  erzeugtAm: new Date().toISOString(),
  methode:
    "dist/, ?sim=bind, Kamera game, Frame eingefroren, treant 1,9 m neben der Laterne; " +
    "S1 Rim-Gain 1,75/1,85, S2 Rim-Gain 0, S3 Boden ohne Figur; Rim-Maske=|S1(1,75)-S2|>=2/255; " +
    "Luma=Rec.709 8-bit; warm=Pool r<=0,30h, kalt=r>=0,42h; zweite Seite ?bloommask=0 = Post-Desat/Bloom aus (A/B).",
  gains: GAINS,
  facings: FACINGS,
  klasse: KLASSE,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  resos: {},
};

const port = 8700 + Math.floor(Math.random() * 250);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", join(ROOT, "dist")], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser = null;

async function runPage({ R, desatOff, info }) {
  const context = await browser.newContext({ viewport: { width: R.viewport[0], height: R.viewport[1] }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${String(e).slice(0, 300)}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) result.jsErrors.push(`console: ${m.text().slice(0, 300)}`);
  });
  const params = [];
  if (R.method === "query-host") params.push("res=host");
  params.push("sim=bind");
  if (desatOff) params.push("bloommask=0");
  const entry = `${base}/render3d/index.html?${params.join("&")}`;
  await page.goto(entry, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true, null, { timeout: 45000 });
  if (R.method === "setResolution") await page.evaluate((r) => window.__lf3d.setResolution(r[0], r[1]), [R.w, R.h]);
  await page.evaluate(() => {
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });
  await page.evaluate(SETTLE_FN, 45);
  await page.evaluate(FREEZE_FN);
  await page.evaluate(SETTLE_FN, 3);
  if (result.rendererString === null) {
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
  }
  const drawCalls = await page.evaluate(() => {
    const D = window.__lf3dBillboardAtlasDebug;
    return D.renderer() ? D.renderer().info.render.calls : null;
  });
  const suffix = desatOff ? "desatoff" : "default";
  const shots = {};
  const perFacing = {};
  for (const facing of FACINGS) {
    const plan = await page.evaluate(PLAN_FN, { type: info.type, facing });
    await page.evaluate(SETTLE_FN, 4);
    const read = await page.evaluate(READ_FN);
    const pad = Math.max(10, Math.round(0.5 * read.heightPx));
    const clip = {
      x: Math.max(0, Math.floor(Math.min(read.footPx.x, read.headPx.x) - pad)),
      y: Math.max(0, Math.floor(Math.min(read.footPx.y, read.headPx.y) - pad)),
      width: 0, height: 0,
    };
    clip.width = Math.min(R.w - clip.x, Math.ceil(2 * pad + Math.abs(read.footPx.x - read.headPx.x) + read.heightPx * 0.9));
    clip.height = Math.min(R.h - clip.y, Math.ceil(read.heightPx + 2 * pad));
    const urls = {};
    for (const g of GAINS) {
      await page.evaluate(SET_GAIN_FN, { block: info.block, gain: g });
      await page.evaluate(SETTLE_FN, 2);
      const name = g === 0 ? "g0" : g === 1.75 ? "g175" : "g185";
      const full = join(OUTDIR, `${KLASSE}-${R.name}-f${facing}-${suffix}-${name}.png`);
      const crop = join(OUTDIR, `${KLASSE}-${R.name}-f${facing}-${suffix}-${name}-crop.png`);
      const buf = await page.screenshot();
      writeFileSync(full, buf);
      const cb = await page.screenshot({ clip });
      writeFileSync(crop, cb);
      urls[name] = `data:image/png;base64,${buf.toString("base64")}`;
      if (R.name === "1280x720" && facing === FACINGS[0] && !desatOff) {
        writeFileSync(join(SHOTDIR, `m11-post-warmsaum-${TAG}-1280-${name}-crop.png`), cb);
        if (g === 1.85) writeFileSync(join(SHOTDIR, `m11-post-warmsaum-${TAG}-1280-weite.png`), buf);
      }
    }
    await page.evaluate(HIDE_FN, false);
    await page.evaluate(SETTLE_FN, 2);
    const gbuf = await page.screenshot();
    writeFileSync(join(OUTDIR, `${KLASSE}-${R.name}-f${facing}-${suffix}-ground.png`), gbuf);
    urls.ground = `data:image/png;base64,${gbuf.toString("base64")}`;
    await page.evaluate(HIDE_FN, true);
    const meas = await page.evaluate(MEASURE_FN, { urls, size: { w: R.w, h: R.h } });
    perFacing[facing] = { ...meas, heightPx: +read.heightPx.toFixed(2) };
    shots[facing] = { clip, footPx: read.footPx, headPx: read.headPx };
    console.log(`[${R.name} ${suffix} f${facing}] rim=${meas.rimPixels} inPool=${meas.rimInsidePoolShare} ` +
      `dL175=${meas.deltas.dLumaVsBody_175} dRB175=${meas.deltas.dRBVsBody_175} ` +
      `stepL=${meas.deltas.stepLuma_175_185} (${meas.deltas.stepLumaPct}%) stepRB=${meas.deltas.stepRB_175_185} (${meas.deltas.stepRBPct}%) ` +
      `groundWarm dL=${meas.groundWarm.dLuma_gain175} dRB=${meas.groundWarm.dRB_gain175}`);
  }
  await page.evaluate(() => { window.__lf3dBillboards.setInstanceOverride(null); });
  const last = perFacing[FACINGS[FACINGS.length - 1]];
  await context.close();
  return { entry, drawCalls, perFacing, heightPx: last?.heightPx, shots };
}

/** Gewichtetes Mittel ueber die Facings (Gewicht = Rim-Pixel). */
function poolFacings(per) {
  const entries = Object.entries(per).filter(([, m]) => m.rimPixels > 0);
  if (!entries.length) return null;
  const wsum = entries.reduce((s, [, m]) => s + m.rimPixels, 0);
  const w = (get) => entries.reduce((s, [, m]) => s + get(m) * m.rimPixels, 0) / wsum;
  const bodyW = entries.reduce((s, [, m]) => s + (m.bodyMed.luma ?? 0) * m.bodyPixels, 0)
    / entries.reduce((s, [, m]) => s + m.bodyPixels, 0);
  const out = {
    rimPixels: wsum,
    rimInsidePoolShare: +(w((m) => m.rimInsidePoolShare)).toFixed(3),
    bodyMedLuma: +bodyW.toFixed(3),
    rim: { g0: {}, g175: {}, g185: {} },
    deltas: {},
    groundWarm: { g0: {}, g175: {}, g185: {} },
    groundCold: { g0: {}, g175: {}, g185: {} },
  };
  for (const k of ["g0", "g175", "g185"]) {
    for (const key of ["luma", "rb", "chroma"]) out.rim[k][key] = +w((m) => m.rim[k][key]).toFixed(3);
  }
  const r = out.rim;
  const relPct = (now, before) => (before ? +(((now - before) / before) * 100).toFixed(2) : null);
  out.deltas = {
    dLumaVsBody_175: +(r.g175.luma - bodyW).toFixed(3),
    dLumaVsBody_185: +(r.g185.luma - bodyW).toFixed(3),
    dRBVsBody_175: +(r.g175.rb - w((m) => m.bodyMed.rb)).toFixed(3),
    dRBVsBody_185: +(r.g185.rb - w((m) => m.bodyMed.rb)).toFixed(3),
    gainLuma_0_175: +(r.g175.luma - r.g0.luma).toFixed(3),
    gainRB_0_175: +(r.g175.rb - r.g0.rb).toFixed(3),
    gainLuma_0_185: +(r.g185.luma - r.g0.luma).toFixed(3),
    gainRB_0_185: +(r.g185.rb - r.g0.rb).toFixed(3),
    stepLuma_175_185: +(r.g185.luma - r.g175.luma).toFixed(3),
    stepLumaPct: relPct(r.g185.luma, r.g175.luma),
    stepRB_175_185: +(r.g185.rb - r.g175.rb).toFixed(3),
    stepRBPct: relPct(r.g185.rb, r.g175.rb),
  };
  for (const region of ["groundWarm", "groundCold"]) {
    for (const k of ["g0", "g175", "g185"]) {
      for (const key of ["luma", "rb", "chroma"]) out[region][k][key] = +w((m) => m[region][k][key]).toFixed(3);
    }
    out[region].n = Math.round(w((m) => m[region].g0.n));
    out[region].dLuma_gain175 = +(out[region].g175.luma - out[region].g0.luma).toFixed(3);
    out[region].dRB_gain175 = +(out[region].g175.rb - out[region].g0.rb).toFixed(3);
  }
  return out;
}

try {
  const { chromium } = await ladePlaywright();
  browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });
  for (const R of RESOS.filter((r) => !RESOS_FILTER || RESOS_FILTER.split(",").includes(r.name))) {
    // Erst Seitentyp default: Klasse/Block ermitteln (gleicher Live-Atlas auf beiden Seiten).
    const probeContext = await browser.newContext({ viewport: { width: R.viewport[0], height: R.viewport[1] }, deviceScaleFactor: 1 });
    const probePage = await probeContext.newPage();
    const pParams = (R.method === "query-host" ? "res=host&" : "") + "sim=bind";
    await probePage.goto(`${base}/render3d/index.html?${pParams}`, { waitUntil: "load", timeout: 60000 });
    await probePage.waitForFunction(() => window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true, null, { timeout: 45000 });
    const info = await probePage.evaluate(SCAN_FN, KLASSE);
    await probeContext.close();
    if (!info) { result.resos[R.name] = { fehlt: `Klasse ${KLASSE} nicht im Live-Atlas` }; continue; }
    const def = await runPage({ R, desatOff: false, info });
    const off = await runPage({ R, desatOff: true, info });
    const entry = {
      klasse: KLASSE, type: info.type, block: info.block, quadM: +info.quadM.toFixed(3),
      resolution: `${R.w}x${R.h}`,
      default: { entry: def.entry, drawCalls: def.drawCalls, perFacing: def.perFacing, pooled: poolFacings(def.perFacing) },
      desatOff: { entry: off.entry, drawCalls: off.drawCalls, perFacing: off.perFacing, pooled: poolFacings(off.perFacing) },
    };
    // Rim-Chroma-Erhalt default vs. Post-Desat aus (nur informativ, Ursachenbeleg).
    if (entry.default.pooled && entry.desatOff.pooled) {
      const a = entry.default.pooled.rim.g175;
      const b = entry.desatOff.pooled.rim.g175;
      entry.default.pooled.deltas.chromaVsOff = {
        rbDefault: a.rb, rbOff: b.rb,
        rbKeep: b.rb ? +(a.rb / b.rb).toFixed(3) : null,
        chromaDefault: a.chroma, chromaOff: b.chroma,
        chromaKeep: b.chroma ? +(a.chroma / b.chroma).toFixed(3) : null,
        lumaDefault: a.luma, lumaOff: b.luma,
      };
    }
    result.resos[R.name] = entry;
    writeFileSync(join(OUTDIR, "probe.json"), JSON.stringify(result, null, 2));
    writeFileSync(join(SHOTDIR, `m11-post-warmsaum-${TAG}-probe.json`), JSON.stringify(result, null, 2));
  }

  // ---------------------------------------------------------------- Gates (K0)
  const gates = [];
  const p1280 = result.resos["1280x720"]?.default?.pooled;
  const p640 = result.resos["640x360"]?.default?.pooled;
  const repro = (p) => p && Math.abs(p.deltas.stepLuma_175_185) <= 2.0 && Math.abs(p.deltas.stepRBPct ?? 99) <= 5.0;
  gates.push({
    gate: "K0 Repro: Rim-Gain 1,75->1,85 ΔLuma <= 2/255 UND Δ(r-b) <= 5 %",
    ist1280: p1280 ? { stepLuma: p1280.deltas.stepLuma_175_185, stepRBPct: p1280.deltas.stepRBPct } : null,
    ist640: p640 ? { stepLuma: p640.deltas.stepLuma_175_185, stepRBPct: p640.deltas.stepRBPct } : null,
    pass: repro(p1280) && repro(p640),
  });
  // Ursachenbeleg: ohne Post-Desat reagiert der Gain-Schritt in r-b staerker.
  const off1280 = result.resos["1280x720"]?.desatOff?.pooled;
  gates.push({
    gate: "Ursache: stepRBPct ohne Pool-Desat > mit (Rim-Chroma wird vom Post-Term gedrueckt)",
    mit: p1280?.deltas.stepRBPct ?? null,
    ohne: off1280?.deltas.stepRBPct ?? null,
    rbKeepGain175: p1280?.deltas.chromaVsOff?.rbKeep ?? null,
    pass: p1280?.deltas.stepRBPct !== null && off1280?.deltas.stepRBPct !== null
      ? Math.abs(off1280.deltas.stepRBPct) > Math.abs(p1280.deltas.stepRBPct) : false,
  });
  gates.push({
    gate: "Boden im Pool: Rim-Gain aendert Boden nicht (ΔLuma = 0)",
    ist: p1280?.groundWarm?.dLuma_gain175 ?? null,
    pass: p1280?.groundWarm?.dLuma_gain175 === 0,
  });
  gates.push({ gate: "Renderer Intel-Mesa (kein SwiftShader)", ist: result.rendererString, pass: result.rendererValid });
  gates.push({ gate: "0 JS-Fehler", ist: result.jsErrors.length, pass: result.jsErrors.length === 0 });
  result.gates = gates;
  console.log("--- Gates ---");
  for (const g of gates) console.log(`${g.pass ? "PASS" : "FAIL"} ${g.gate}: ${JSON.stringify(g)}`);
} catch (e) {
  result.fehler = String(e).slice(0, 1200);
  console.error("[probe] Fehler:", e);
} finally {
  writeFileSync(join(OUTDIR, "probe.json"), JSON.stringify(result, null, 2));
  writeFileSync(join(SHOTDIR, `m11-post-warmsaum-${TAG}-probe.json`), JSON.stringify(result, null, 2));
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
