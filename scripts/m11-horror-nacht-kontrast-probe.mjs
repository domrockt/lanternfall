#!/usr/bin/env node
/**
 * m11-render3d-horror-nacht-kontrast — Probe (K0 vorher / K2 nachher).
 *
 * Frage (art-director-Befund m11-assets-enforced-sheets-bind 20:1xZ):
 * kollabiert der horror-Koerper nachts auf EINE Wertstufe, die von der
 * Pond-Farbe (#17202e-#1e2a3a = dieselben Paletten-Indizes 3/4) praktisch
 * nicht zu trennen ist?
 *
 * Aufbau (deterministisch, ein eingefrorener Frame):
 *  - dist/, /render3d/index.html?res=host&sim=bind, Sight-Kamera "game".
 *  - Teich suchen: fieldProbe-Raster um den Anker, kleinste Hoehe (h < 0 =
 *    unter WATER_PLANE_Y 0,02 -> Wasser liegt dort).
 *  - horror per setInstanceOverride GENAU an dieser Teich-Stelle, Facing 0..7.
 *  - A = mit Figur, B = ohne Figur (mesh.visible=false), Schatten aus.
 *    Maske = |A-B| > 0 im Quad, 1 px erodiert (Alpha-Test ist hart).
 *    bodyLuma = Luma(A) ueber der Maske, pondLuma = Luma(B) ueber DERSELBEN
 *    Maske (= der Teich HINTER der Figur, aus demselben Frame).
 *  - "Wertstufen" = distinkte Luma-Bins, die >= 2 % der Maske abdecken
 *    (1 = eine Flaeche, wie der AD-Befund).
 *  - Augen = Maskenpixel mit r - b > 25 (die Sheet-Akzente #b8303f/#ff8a6b).
 *  - Nachher (K2) zusaetzlich: Faktor-Sweep ueber das Uniform-Array
 *    uNightClassLift (Laufzeit-Args, kein Code-Umbau) und ein
 *    Bytegleich-Test: horror + Klasse X in EINEM Frame, einmal Default,
 *    einmal alle Bloecke 1,0 -> X-Quad muss Diff 0 sein, horror-Quad > 0.
 *
 * Aufruf:
 *   node scripts/m11-horror-nacht-kontrast-probe.mjs --tag vorher
 *        [--resos 640x360,1280x720] [--faktoren 1,1.5,2,2.6] [--skip-klassen]
 *   node scripts/m11-horror-nacht-kontrast-probe.mjs --tag nachher --faktoren 1,1.5,2,2.6
 *
 * Belege: ~/games/.evidence/m11-render3d-horror-nacht-kontrast/<tag>/
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LANE = "m11-render3d-horror-nacht-kontrast";
const EVID = join(homedir(), "games/.evidence", LANE);
const argv = process.argv;
const arg = (name, def) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : def);
const argTag = arg("--tag", "vorher");
const argResos = String(arg("--resos", "640x360,1280x720")).split(",").filter(Boolean);
const argFaktoren = String(arg("--faktoren", "1,1.5,2,2.6")).split(",").map(Number).filter((x) => x > 0);
const argSkipKlassen = argv.includes("--skip-klassen");
const HORROR = "horror";

const OUTDIR = join(EVID, argTag);
mkdirSync(OUTDIR, { recursive: true });

const RESOS = [
  { name: "640x360", w: 640, h: 360, resParam: "host", method: "setResolution", viewport: [640, 360] },
  { name: "1280x720", w: 1280, h: 720, resParam: "host", method: "query-host", viewport: [1280, 720] },
].filter((r) => argResos.includes(r.name));

// ------------------------------------------------------------------ page fns
const SETTLE_FN = (frames) => new Promise((res) => {
  let n = 0;
  function tick() { if (++n < frames) requestAnimationFrame(tick); else res(n); }
  requestAnimationFrame(tick);
});

const FREEZE_FN = () => {
  if (window.__knRafOrig) return false;
  window.__knRafOrig = window.requestAnimationFrame.bind(window);
  window.__knFreezeT = performance.now();
  window.requestAnimationFrame = (cb) => window.__knRafOrig(() => cb(window.__knFreezeT));
  return true;
};

const SCAN_FN = () => {
  const A = window.__lf3dBillboardAtlas;
  const out = [];
  for (let t = 0; t < A.blocksPerType.length; t++) {
    const block = A.blocksPerType[t];
    out.push({
      type: t,
      block,
      classId: A.real[block] ?? null,
      fallback: A.real[block] === undefined,
      quadM: window.__lf3dBillboards.billboardHeightForType(t),
      hover: window.__lf3dBillboards.isHoverType(t),
    });
  }
  return out;
};

/** Teich in der Naehe des Ankers: kleinste Bodenhoehe im Raster. */
const POND_FN = ({ rMin, rMax, step }) => {
  const a = window.__lf3d.anchor;
  let best = null;
  for (let r = rMin; r <= rMax + 1e-9; r += step) {
    const n = Math.max(8, Math.round((2 * Math.PI * r) / step));
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const x = a.x + Math.cos(ang) * r;
      const z = a.z + Math.sin(ang) * r;
      const h = window.__lf3d.fieldProbe(x, z).h;
      if (!best || h < best.h) best = { x: +x.toFixed(3), z: +z.toFixed(3), h: +h.toFixed(4), r: +r.toFixed(2) };
    }
  }
  // Nachbarschaft: ist die Stelle wirklich Wasserflaeche (nicht nur ein Loch)?
  const ring = [0, 0.35, 0.7].map((d) => ({
    d,
    h: [0, 1, 2, 3].map((k) => {
      const ang = (k / 4) * Math.PI * 2;
      return +window.__lf3d.fieldProbe(best.x + Math.cos(ang) * d, best.z + Math.sin(ang) * d).h.toFixed(4);
    }),
  }));
  return { ...best, waterLevel: 0.02, depthM: +(0.02 - best.h).toFixed(3), ring, anchor: { x: +a.x.toFixed(2), z: +a.z.toFixed(2) } };
};

/** Instanzen setzen (Override) + Projektion der Quads in Seiten-px. */
const PLAN_FN = ({ list }) => {
  const D = window.__lf3dBillboardAtlasDebug;
  const T = D.THREE;
  const B = window.__lf3dBillboards;
  const cam = D.camera();
  const size = new T.Vector2();
  D.renderer().getSize(size);
  B.setInstanceOverride(list.map((s) => ({ x: s.x, z: s.z, type: s.type, facing: s.facing, frame: 0 })));
  const m4 = new T.Matrix4();
  const a = new T.Vector3();
  const q = new T.Quaternion();
  const sc = new T.Vector3();
  const out = [];
  for (let i = 0; i < B.mesh.count; i++) {
    B.mesh.getMatrixAt(i, m4);
    m4.decompose(a, q, sc);
    const foot = new T.Vector3(a.x, a.y, a.z).project(cam);
    const head = new T.Vector3(a.x, a.y + sc.y, a.z).project(cam);
    const toPx = (v) => ({ x: (v.x * 0.5 + 0.5) * size.x, y: (1 - (v.y * 0.5 + 0.5)) * size.y });
    out.push({
      x: +a.x.toFixed(3), z: +a.z.toFixed(3), hM: +sc.y.toFixed(3),
      footPx: toPx(foot), headPx: toPx(head),
      ndc: { x: +foot.x.toFixed(4), y: +foot.y.toFixed(4) },
    });
  }
  return { buffer: { w: size.x, h: size.y }, instanzen: out };
};

const SHADOWS_FN = (v) => { window.__lf3dBillboards.shadows.visible = v; return true; };
const MESH_FN = (v) => { window.__lf3dBillboards.mesh.visible = v; return true; };

const INFO_FN = () => {
  const r = window.__lf3dBillboardAtlasDebug.renderer();
  return {
    calls: r.info.render.calls,
    tris: r.info.render.triangles,
    programs: r.info.programs ? r.info.programs.length : null,
  };
};

/** Frame-Zeiten (rAF-Delta) als CPU-Proxy, p50/p95/max. */
const FRAME_FN = (n) => new Promise((res) => {
  const dt = [];
  let last = performance.now();
  let i = 0;
  function tick() {
    const now = performance.now();
    dt.push(now - last);
    last = now;
    if (++i < n) requestAnimationFrame(tick);
    else {
      dt.sort((a2, b2) => a2 - b2);
      const at = (p) => +dt[Math.min(dt.length - 1, Math.floor(p * dt.length))].toFixed(3);
      res({ n: dt.length, p50: at(0.5), p95: at(0.95), max: +dt[dt.length - 1].toFixed(3) });
    }
  }
  requestAnimationFrame(tick);
});

const JSMS_FN = () => window.__lf3d.jsMs();

/** Uniform-Zugriff: existiert uNightClassLift? Default lesen/setzen. */
const LIFT_FN = ({ mode, block, value }) => {
  const mat = window.__lf3dBillboards.mesh.material;
  const u = mat.uniforms.uNightClassLift;
  if (!u) return { present: false };
  const arr = u.value;
  if (mode === "read") {
    const perBlock = Array.from(arr).map((v) => +v.toFixed(4));
    return { present: true, length: arr.length, horrorBlock: arr[block], perBlock };
  }
  if (mode === "set") { arr[block] = value; return { present: true, value: arr[block] }; }
  if (mode === "fill") { arr.fill(value); return { present: true, filled: value }; }
  if (mode === "restore") { arr.set(new Float32Array(arguments0), 0); return { present: true }; }
  return { present: true };
};

const RESTORE_FN = ({ values }) => {
  const u = window.__lf3dBillboards.mesh.material.uniforms.uNightClassLift;
  if (!u) return false;
  u.value.set(values, 0);
  return true;
};

/** Luma-Metriken aus A (Figur) und B (ohne Figur) in einer Clip-Box. */
const MEASURE_FN = async ({ a, b, quad }) => {
  const load = async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width;
    cv.height = img.height;
    cv.getContext("2d").drawImage(img, 0, 0);
    return { data: cv.getContext("2d").getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
  };
  const A = await load(a);
  const B = await load(b);
  const w = A.w, h = A.h;
  const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  const dmax = (i) => Math.max(
    Math.abs(A.data[i] - B.data[i]),
    Math.abs(A.data[i + 1] - B.data[i + 1]),
    Math.abs(A.data[i + 2] - B.data[i + 2]),
  );
  // Roh-Maske (Diff > 0) im Quad, dann 1 px erodiert (4 Nachbarn) -> Koerper.
  const raw = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      if (dmax(i) > 0) raw[y * w + x] = 1;
    }
  }
  const body = [];
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const k = y * w + x;
      if (!raw[k]) continue;
      if (!raw[k - 1] || !raw[k + 1] || !raw[k - w] || !raw[k + w]) continue;
      body.push(k);
    }
  }
  if (body.length === 0) return { maskPx: 0, bodyMean: null, pondMean: null, delta: null, stufen: 0, hist: [] };
  let sumA = 0, sumB = 0, minA = 255, maxA = 0, sumSq = 0, eyePx = 0, edgePx = 0;
  const hist = new Float64Array(256);
  for (const k of body) {
    const i = k * 4;
    const la = lum(A.data, i);
    const lb = lum(B.data, i);
    sumA += la; sumB += lb; sumSq += la * la;
    if (la < minA) minA = la;
    if (la > maxA) maxA = la;
    hist[Math.min(255, Math.max(0, Math.round(la)))]++;
    if (A.data[i] - A.data[i + 2] > 25) eyePx++;
  }
  const n = body.length;
  const mean = sumA / n;
  const sd = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
  for (let bin = 0; bin < 256; bin++) if (hist[bin] >= 0.02 * n) edgePx++; // belegte Stufen
  const sorted = Array.from(hist);
  return {
    maskPx: n,
    bodyMean: +mean.toFixed(2),
    bodyMed: +histMedian(hist, n).toFixed(2),
    bodySd: +sd.toFixed(2),
    bodyMin: +minA.toFixed(1),
    bodyMax: +maxA.toFixed(1),
    pondMean: +(sumB / n).toFixed(2),
    delta: +(mean - sumB / n).toFixed(2),
    stufen: edgePx,
    eyePx,
    eyePct: +(100 * eyePx / n).toFixed(2),
    hist: sorted,
    quad,
  };
  function histMedian(hst, total) {
    let acc = 0;
    for (let bin = 0; bin < 256; bin++) { acc += hst[bin]; if (acc >= total / 2) return bin; }
    return 255;
  }
};

/** Zwei Frames pixelweise vergleichen (nur innerhalb einer Box). */
const DIFF_FN = async ({ a, b, box }) => {
  const load = async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    cv.getContext("2d").drawImage(img, 0, 0);
    return { data: cv.getContext("2d").getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
  };
  const A = await load(a);
  const B = await load(b);
  let n = 0, maxD = 0;
  const x0 = Math.max(0, Math.round(box.x)), y0 = Math.max(0, Math.round(box.y));
  const x1 = Math.min(A.w, Math.round(box.x + box.w)), y1 = Math.min(A.h, Math.round(box.y + box.h));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * A.w + x) * 4;
      const d = Math.max(
        Math.abs(A.data[i] - B.data[i]),
        Math.abs(A.data[i + 1] - B.data[i + 1]),
        Math.abs(A.data[i + 2] - B.data[i + 2]),
      );
      if (d > 0) { n++; if (d > maxD) maxD = d; }
    }
  }
  return { diffPx: n, maxDiff: maxD, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
};

async function ladePlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

// ------------------------------------------------------------------ state
const result = {
  lane: LANE,
  tag: argTag,
  erzeugtAm: new Date().toISOString(),
  methode:
    "dist/, ?res=host&sim=bind, Kamera game, Frame eingefroren (dt=0); horror per " +
    "setInstanceOverride an die tiefste Stelle (Teich); A/B-Diff-Maske (1 px erodiert); " +
    "bodyLuma=Luma(A) ueber Maske, pondLuma=Luma(B) ueber derselben Maske; Luma 8-bit sRGB.",
  faktoren: argFaktoren,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  klassenListe: [],
  aufloesungen: {},
};

function persist() {
  writeFileSync(join(OUTDIR, "probe.json"), JSON.stringify(result, null, 2));
}

const clipOf = (inst, pad) => ({
  x: Math.max(0, Math.floor(Math.min(inst.footPx.x, inst.headPx.x) - inst.hM * 0)),
  y: 0, w: 0, h: 0, // wird unten gesetzt
});

/** Clip-Box um einen Quad (Seiten-px), mit Rand. */
function quadClip(inst, W, H, pad) {
  const hPx = Math.abs(inst.footPx.y - inst.headPx.y);
  const halfW = (hPx * 0.62) + pad;
  const x = Math.max(0, Math.floor(Math.min(inst.footPx.x, inst.headPx.x) - halfW));
  const y = Math.max(0, Math.floor(Math.min(inst.footPx.y, inst.headPx.y) - pad));
  const x1 = Math.min(W, Math.ceil(Math.max(inst.footPx.x, inst.headPx.x) + halfW));
  const y1 = Math.min(H, Math.ceil(Math.max(inst.footPx.y, inst.headPx.y) + pad));
  return { x, y, w: Math.max(2, x1 - x), h: Math.max(2, y1 - y) };
}

/** Playwright-Clip erwartet width/height statt w/h. */
const sclip = (c) => ({ x: c.x, y: c.y, width: c.w, height: c.h });

// ------------------------------------------------------------------ main
const port = 8300 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", join(ROOT, "dist")], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser = null;

try {
  const { chromium } = await ladePlaywright();
  browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });

  for (const R of RESOS) {
    const context = await browser.newContext({ viewport: { width: R.viewport[0], height: R.viewport[1] }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${String(e).slice(0, 300)}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
        result.jsErrors.push(`console: ${m.text().slice(0, 300)}`);
      }
    });
    await page.goto(`${base}/render3d/index.html?res=${R.resParam}&sim=bind`, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(
      () => window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true,
      null, { timeout: 45000 },
    );
    if (R.method === "setResolution") {
      await page.evaluate((r) => window.__lf3d.setResolution(r[0], r[1]), [R.w, R.h]);
    }
    await page.evaluate(() => {
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
    });
    await page.evaluate(SETTLE_FN, 45);
    if (result.rendererString === null) {
      result.rendererString = await page.evaluate("window.__lf3d.rendererString");
      result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    }
    const scan = await page.evaluate(SCAN_FN);
    if (result.klassenListe.length === 0) {
      result.klassenListe = scan.filter((s) => s.classId && !s.fallback)
        .map((s) => ({ classId: s.classId, type: s.type, block: s.block, quadM: +s.quadM.toFixed(3), hover: s.hover }));
      result.fallbackKlassen = scan.filter((s) => s.fallback || !s.classId).map((s) => `type${s.type}`);
    }
    const horror = result.klassenListe.find((k) => k.classId === HORROR);
    if (!horror) throw new Error("horror nicht im Atlas (Bindung fehlt)");
    const lift = await page.evaluate(LIFT_FN, { mode: "read", block: horror.block, value: 0 });
    const defaults = lift.present ? lift.perBlock : null;
    const resEntry = {
      viewport: `${R.viewport[0]}x${R.viewport[1]}`,
      buffer: `${R.w}x${R.h}`,
      methode: R.method,
      liftUniform: { present: lift.present, length: lift.length ?? null, horrorDefault: lift.present ? +lift.horrorBlock.toFixed(4) : null },
      pond: null, facings: {}, szene: null, info: null, frame: null,
    };

    await page.evaluate(SETTLE_FN, 10);
    const pond = await page.evaluate(POND_FN, { rMin: 3, rMax: 14, step: 0.5 });
    // Kamera auf den Teich setzen (Sight-Pose), damit Figur + Wasser im Bild
    // liegen; Laterne/Spieler bleiben am Anker -> Teich liegt im Nachtbereich.
    await page.evaluate((p2) => window.__lf3d.sight.setPose(p2.x, p2.z), { x: pond.x, z: pond.z });
    await page.evaluate(SETTLE_FN, 30);
    resEntry.pond = pond;
    // Szene-1x-Shot (ohne Override) fuer Stimmung/Referenz.
    const scenePath = join(OUTDIR, `szene-${R.name}-${argTag}.png`);
    await page.screenshot({ path: scenePath });
    resEntry.szene = scenePath;

    await page.evaluate(FREEZE_FN);
    await page.evaluate(SETTLE_FN, 3);
    await page.evaluate(SHADOWS_FN, false);

    // --- 8 Facings -----------------------------------------------------
    for (let f = 0; f < 8; f++) {
      const plan = await page.evaluate(PLAN_FN, { list: [{ x: pond.x, z: pond.z, type: horror.type, facing: f }] });
      await page.evaluate(SETTLE_FN, 3);
      const read = await page.evaluate(PLAN_FN, { list: [{ x: pond.x, z: pond.z, type: horror.type, facing: f }] });
      const inst = read.instanzen[0];
      const clip = quadClip(inst, read.buffer.w, read.buffer.h, Math.max(10, Math.round(14 * R.h / 360)));
      const fileA = join(OUTDIR, `horror-f${f}-${R.name}-A.png`);
      const fileB = join(OUTDIR, `horror-f${f}-${R.name}-B.png`);
      await page.screenshot({ path: fileA, clip: sclip(clip) });
      await page.evaluate(MESH_FN, false);
      await page.evaluate(SETTLE_FN, 2);
      await page.screenshot({ path: fileB, clip: sclip(clip) });
      await page.evaluate(MESH_FN, true);
      const toUrl = (p) => `data:image/png;base64,${readFileSync(p).toString("base64")}`;
      const meas = await page.evaluate(MEASURE_FN, { a: toUrl(fileA), b: toUrl(fileB), quad: clip });
      const entry = {
        facing: f, plan, clip, pngs: { a: fileA, b: fileB },
        mask: { maskPx: meas.maskPx, bodyMean: meas.bodyMean, bodyMed: meas.bodyMed, bodySd: meas.bodySd, bodyMin: meas.bodyMin, bodyMax: meas.bodyMax, pondMean: meas.pondMean, delta: meas.delta, stufen: meas.stufen, eyePx: meas.eyePx, eyePct: meas.eyePct },
        sweep: [],
      };
      // Faktor-Sweep (nur wenn das Uniform existiert = nachher-Build).
      if (lift.present) {
        for (const fac of argFaktoren) {
          await page.evaluate(LIFT_FN, { mode: "set", block: horror.block, value: fac });
          await page.evaluate(SETTLE_FN, 2);
          const fileC = join(OUTDIR, `horror-f${f}-${R.name}-fac${fac}.png`);
          await page.screenshot({ path: fileC, clip: sclip(clip) });
          const m2 = await page.evaluate(MEASURE_FN, { a: toUrl(fileC), b: toUrl(fileB), quad: clip });
          entry.sweep.push({
            faktor: fac, bodyMean: m2.bodyMean, bodyMed: m2.bodyMed, pondMean: m2.pondMean,
            delta: m2.delta, bodyMax: m2.bodyMax, stufen: m2.stufen, eyePx: m2.eyePx, png: fileC,
          });
        }
        await page.evaluate(RESTORE_FN, { values: defaults });
        await page.evaluate(SETTLE_FN, 2);
      }
      resEntry.facings[`f${f}`] = entry;
      const s = entry.mask;
      console.log(`[${R.name} f${f}] body ${s.bodyMean} pond ${s.pondMean} delta ${s.delta} stufen ${s.stufen} augen ${s.eyePct}% mask ${s.maskPx}px`
        + (entry.sweep.length ? " | " + entry.sweep.map((w) => `x${w.faktor}:${w.bodyMean}/d${w.delta}`).join(" ") : ""));
    }

    // --- Draw-Calls + Frame-Zeiten im selben Lauf ----------------------
    await page.evaluate(PLAN_FN, { list: [{ x: pond.x, z: pond.z, type: horror.type, facing: 0 }] });
    await page.evaluate(SETTLE_FN, 4);
    resEntry.info = { default: await page.evaluate(INFO_FN) };
    resEntry.frame = { default: await page.evaluate(FRAME_FN, 90), jsMs: await page.evaluate(JSMS_FN) };
    if (lift.present) {
      await page.evaluate(LIFT_FN, { mode: "fill", value: 1 });
      await page.evaluate(SETTLE_FN, 4);
      resEntry.info.nolift = await page.evaluate(INFO_FN);
      resEntry.frame.nolift = await page.evaluate(FRAME_FN, 90);
      await page.evaluate(RESTORE_FN, { values: defaults });
      await page.evaluate(SETTLE_FN, 3);
    }

    // --- Bytegleich-Test: horror + Klasse X in EINEM Frame, Default vs 1,0
    if (!argSkipKlassen && R.name === "640x360" && lift.present) {
      const others = result.klassenListe.filter((k) => k.classId !== HORROR);
      const klassen = {};
      const hClip = quadClip((await page.evaluate(PLAN_FN, { list: [{ x: pond.x, z: pond.z, type: horror.type, facing: 0 }, { x: pond.x + 3.0, z: pond.z, type: others[0].type, facing: 0 }] })).instanzen[0], R.w, R.h, 12);
      for (const k of others) {
        const read = await page.evaluate(PLAN_FN, {
          list: [{ x: pond.x, z: pond.z, type: horror.type, facing: 0 }, { x: pond.x + 3.0, z: pond.z, type: k.type, facing: 0 }],
        });
        await page.evaluate(SETTLE_FN, 3);
        const instH = read.instanzen[0];
        const instX = read.instanzen[1];
        if (!instX) { klassen[k.classId] = { error: "keine Instanz" }; continue; }
        const boxH = quadClip(instH, read.buffer.w, read.buffer.h, 12);
        const boxX = quadClip(instX, read.buffer.w, read.buffer.h, 12);
        const full = { x: Math.min(boxH.x, boxX.x), y: Math.min(boxH.y, boxX.y) };
        full.w = Math.max(boxH.x + boxH.w, boxX.x + boxX.w) - full.x;
        full.h = Math.max(boxH.y + boxH.h, boxX.y + boxX.h) - full.y;
        const fileD = join(OUTDIR, `gleich-${k.classId}-D.png`);
        const fileE = join(OUTDIR, `gleich-${k.classId}-E.png`);
        await page.screenshot({ path: fileD, clip: sclip(full) });
        await page.evaluate(LIFT_FN, { mode: "fill", value: 1 });
        await page.evaluate(SETTLE_FN, 2);
        await page.screenshot({ path: fileE, clip: sclip(full) });
        await page.evaluate(RESTORE_FN, { values: defaults });
        await page.evaluate(SETTLE_FN, 2);
        const toUrl = (p) => `data:image/png;base64,${readFileSync(p).toString("base64")}`;
        const dx = await page.evaluate(DIFF_FN, { a: toUrl(fileD), b: toUrl(fileE), box: { x: boxX.x - full.x, y: boxX.y - full.y, w: boxX.w, h: boxX.h } });
        const dh = await page.evaluate(DIFF_FN, { a: toUrl(fileD), b: toUrl(fileE), box: { x: boxH.x - full.x, y: boxH.y - full.y, w: boxH.w, h: boxH.h } });
        klassen[k.classId] = { type: k.type, diffPx: dx.diffPx, maxDiff: dx.maxDiff, horrorDiffPx: dh.diffPx };
      }
      resEntry.klassenGleich = klassen;
      resEntry.klassenGleichSumme = {
        klassen: Object.keys(klassen).length,
        diffSumme: Object.values(klassen).reduce((s, v) => s + (v.diffPx ?? 0), 0),
        klassenMitDiff: Object.entries(klassen).filter(([, v]) => (v.diffPx ?? 0) > 0).map(([c]) => c),
        horrorDiffSumme: Object.values(klassen).reduce((s, v) => s + (v.horrorDiffPx ?? 0), 0),
      };
      console.log(`[${R.name} gleich] Klassen ${resEntry.klassenGleichSumme.klassen}, Diff-Summe ${resEntry.klassenGleichSumme.diffSumme}, horror-Diff ${resEntry.klassenGleichSumme.horrorDiffSumme}`);
    }

    resEntry.jsErrors = [...result.jsErrors];
    result.aufloesungen[R.name] = resEntry;
    persist();
    await context.close();
  }
} catch (e) {
  result.fehler = String(e && e.stack ? e.stack : e).slice(0, 2000);
  console.error("[probe] FEHLER:", result.fehler);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill("SIGTERM");
  persist();
}

// ------------------------------------------------------------- Auswertung
const rows = [];
for (const [name, e] of Object.entries(result.aufloesungen)) {
  for (const [fk, f] of Object.entries(e.facings)) {
    rows.push({ reso: name, facing: fk, body: f.mask.bodyMean, pond: f.mask.pondMean, delta: f.mask.delta, stufen: f.mask.stufen, augen: f.mask.eyePct, mask: f.mask.maskPx });
  }
}
if (rows.length) {
  console.table(rows);
  const deltas = rows.map((r) => r.delta).filter((x) => Number.isFinite(x));
  result.zusammenfassung = {
    facings: rows.length,
    deltaMin: +Math.min(...deltas).toFixed(2),
    deltaMax: +Math.max(...deltas).toFixed(2),
    deltaMean: +(deltas.reduce((a, b) => a + b, 0) / deltas.length).toFixed(2),
    stufenMean: +(rows.reduce((a, r) => a + r.stufen, 0) / rows.length).toFixed(2),
    facingsMitAugen: rows.filter((r) => r.augen > 1).length,
  };
  console.log("[probe] Zusammenfassung:", JSON.stringify(result.zusammenfassung));
}
persist();
console.log(`[probe] fertig: ${join(OUTDIR, "probe.json")}`);
