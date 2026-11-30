/**
 * m11-wisp-glimmer-probe.mjs — Lane m11-render3d-wisp-glimmer-dither (K1/K2/K4).
 *
 * Belegt die beiden offenen AD-Punkte der Wisp-Kette an details.ts:
 *  (1) „Glimmernd" (Recheck-Muss 2a, AD-bereits bestätigt) als BEWEGTBILD:
 *      Puls-Frame-Sequenz (2–3 s Fenster, 12 Frames @ 0.25 s → GIF) an 2
 *      Nah-Ankern (Ruinen, Framing-Rezept wisp-drift-clamp K4) + 1 Mittel-
 *      distanz-Anker (welt-feste ground-Kamera). Puls-Metrik: Leuchtpunkt-
 *      Luma (Mittel über die türkis-Maske des Fensters) Min/Max je Fenster
 *      + Kern-Luma (90. Perzentil — gepinnt KONSTANT, tuerkis-dichte K3:
 *      „KEINE Puls-Dimnung im Kern"; der Glimmer-Träger ist Halo/Band).
 *  (2) wisp-form-details OP 2 + 3:
 *      OP 2 Dither-Ring-Konsistenz mittlere Distanz — Rendermessung: türkis-
 *      Blobs im ground-Frame werden per Projektion den Wisp-Instanzen zuge-
 *      ordnet; kernRatio = Centro-Luma / Max-Luma je Blob (kernlos < 0.5),
 *      plus statisches Mip-Profil des WISP-Sprites (Kern-Alpha ≥ 191, Pin
 *      wisp-nahband K2). WISP_BAND_ALPHA 0.5 + Hash-Stipple ERHALT (Pins).
 *      OP 3 Halo-Bodennähe — Scan über alle 150 Wisps × 241 Zeit-Samples:
 *      Halo-Unterkante (Hover + Drift-y·k − 0.4375·Kante) gegen Grundhöhe;
 *      frei = > 0.01 m über Grund (ERHALT-Pin wisp-nahband K3: 0/150).
 *
 * Determinismus: Teil A (Mathematik aus src/render3d/details.ts via tsx) wird
 * DOPPELT berechnet und per SHA-256 verglichen → bitgleich. Teil B (geren-
 * derte Frames) hängt an echtem tSec (~1 Frame Granularität) — Metriken dort
 * als Render-Nahwerte dokumentiert, nicht bitgleich-gefordert.
 *
 * Gates (VOR der Messung festgelegt):
 *   G1 puls-swing  ≥ 0.15 relative Luma-Swing (Leuchtpunkt) je Anker-Fenster
 *   G2 ring-kern   alle gematchten Blobs (≥ 4 px) kernRatio ≥ 0.5 UND Mip-
 *                  Kern-Alpha ≥ 191 bis zur tiefsten Stufe
 *   G3 halo-bound  0 freie Halo-Unterkanten (Toleranz 0.01 m)
 *   G4 renderer    kein SwiftShader/llvmpipe, 0 JS-Fehler
 * Puls schwach (< 0.15): Stärkung AM PULS (Amplitude/Perioden-Pins in
 * WISP_VERT + wispGlow-Spiegel), Basis-Band bitgleich.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-wisp-glimmer-dither/ (kein Deliverable);
 * GIFs/Abnahme-Shots (--gifdir) zusätzlich nach shots/abnahme/ (nur nachher).
 *
 * Ausführen: node scripts/m11-wisp-glimmer-probe.mjs --tag=vorher
 *            (npm run build vorher, für Teil B)
 */
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-wisp-glimmer-dither")));
const GIFDIR = arg("gifdir", null); // z. B. shots/abnahme (nur Abnahme-Tag)
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNTE Definitionen ---------------------------------------------
const PINNED = {
  anchors: ["ruin_statue", "ruin_fallen_arch"], // Nah-Anker (drift-clamp AD: 4/4 bildlesbar)
  anchorRadiusM: 1.0, // Gebindungs-Radius (drift-clamp-Pin)
  window: { frames: 12, stepS: 0.25, note: "2.75 s Fenster → GIF delay 250 ms ≈ 3 s" },
  pulseGateRelSwing: 0.15,
  kernRatioMin: 0.5, // darunter = „kernlose Blase" (OP 2)
  blobMinPx: 4,
  mipKernAlphaMin: 191, // 0.75·255 (Pin wisp-nahband K2, WISP_MIP_ACCENT_LEVELS 6)
  haloFreeTolM: 0.01, // OP 3: frei = Halo-Unterkante > 0.01 m über Grund
  haloScan: { tMaxS: 120, stepS: 0.5, note: "241 Samples (Muster drift-clamp)" },
  haloRadiusFactor: 0.4375, // Alpha-0-Kante 56/64
  groundCam: { eye: [40.3, 3.2, 49.9], target: [52.8, 0.6, 57.6], fov: 26 }, // CAM_SETUP.ground
  midDistBandM: [10, 25],
  teal: { hueDeg: [165, 200], satMin: 0.25, valMin: 50 }, // gepinnt (wisp-form K1)
  closeupCrop: { cx: 0.5, cyOffPx: -84, w: 480, h: 360, zoom: 2 }, // Anker ≈ 84 px über Bildmitte
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

const result = {
  script: "scripts/m11-wisp-glimmer-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  dist: DIST,
  pinned: PINNED,
  partA: null,
  partAHash: null,
  partAHash2: null,
  partABitgleich: false,
  partB: null,
  gates: [],
  errors: [],
  pass: false,
};
mkdirSync(OUT, { recursive: true });

// ============================ TEIL A (deterministisch, tsx) ===================
async function computePartA() {
  const det = await import(resolve("src/render3d/details.ts"));
  const wisps = det.makeWisps();
  const data = det.buildWispData(wisps); // stride 8: x, groundY, z, Kante, Hover, Sprite, k, Phase
  const anchors = det.wispRuinAnchors();
  const d2 = (ax, az, bx, bz) => (ax - bx) ** 2 + (az - bz) ** 2;
  const haloR = PINNED.haloRadiusFactor;

  // Gebundene Wisps je Nah-Anker + Mid-Distanz-Anker (deterministische Wahl).
  const anchorSets = {};
  for (const typeId of PINNED.anchors) {
    const an = anchors.find((a) => a.typeId === typeId);
    const bound = [];
    for (let i = 0; i < wisps.length; i++) {
      if (d2(data[i * 8], data[i * 8 + 2], an.x, an.y) <= PINNED.anchorRadiusM ** 2) bound.push(i);
    }
    anchorSets[typeId] = { anchor: { x: an.x, y: an.y }, bound };
  }
  // Mid: Wisp im Distanzband [10, 25] m zur ground-Kamera, am nächsten an
  // 14 m, Tie-Break Index (deterministisch).
  const eye = PINNED.groundCam.eye;
  let midIdx = -1, midBest = Infinity;
  const wispEyeDist = [];
  for (let i = 0; i < wisps.length; i++) {
    const dx = data[i * 8] - eye[0], dy = data[i * 8 + 1] - eye[1], dz = data[i * 8 + 2] - eye[2];
    const d = Math.hypot(dx, dy, dz);
    wispEyeDist.push(d);
    if (d < PINNED.midDistBandM[0] || d > PINNED.midDistBandM[1]) continue;
    const k = Math.abs(d - 14);
    if (k < midBest) { midBest = k; midIdx = i; }
  }
  if (midIdx < 0) throw new Error("kein Wisp im Mid-Distanzband gefunden");

  // Puls-Fenster: mean wispGlow über Grid, bestes 2.75-s-Fenster (max Swing).
  const meanGlow = (idxs, t) => idxs.reduce((s, i) => s + det.wispGlow(t, data[i * 8 + 7]), 0) / idxs.length;
  const bestWindows = (idxs) => {
    const wins = [];
    for (let s = 0; s + 2.75 <= 60; s += 0.05) {
      let mn = Infinity, mx = -Infinity;
      for (let f = 0; f < PINNED.window.frames; f++) {
        const t = s + f * PINNED.window.stepS;
        const v = meanGlow(idxs, t);
        mn = Math.min(mn, v); mx = Math.max(mx, v);
      }
      wins.push({ start: Math.round(s * 100) / 100, glowMin: mn, glowMax: mx, swing: mx - mn });
    }
    wins.sort((a, b) => b.swing - a.swing || a.start - b.start);
    return wins.slice(0, 3);
  };
  const pulseWindows = {};
  for (const [typeId, set] of Object.entries(anchorSets)) pulseWindows[typeId] = bestWindows(set.bound);
  const midWins = bestWindows([midIdx]);

  // OP 2: statisches Mip-Profil des WISP-Sprites (Kern-Alpha je Stufe).
  const sprite = det.makeWispSprite();
  const chain = det.buildAtlasMipChain(sprite, det.WISP_MIP_ACCENT_LEVELS);
  const mipProfile = chain.map((m, li) => {
    const c = m.width >> 1;
    const centerA = m.data[(c * m.width + c) * 4 + 3];
    let maxA = 0;
    for (let p = 3; p < m.data.length; p += 4) maxA = Math.max(maxA, m.data[p]);
    return { level: li, size: m.width, centerAlpha: centerA, maxAlpha: maxA };
  });

  // OP 3: Halo-Bodenabstand-Scan (alle Wisps × 241 Samples).
  let freeSamples = 0, worstMargin = -Infinity, worstWisp = -1;
  const freeByWisp = new Array(wisps.length).fill(0);
  for (let t = 0; t <= PINNED.haloScan.tMaxS; t += PINNED.haloScan.stepS) {
    for (let i = 0; i < wisps.length; i++) {
      const k = data[i * 8 + 6];
      const dy = det.wispDrift(t, data[i * 8 + 7])[1] * k;
      const margin = data[i * 8 + 4] + dy - haloR * data[i * 8 + 3];
      if (margin > worstMargin) { worstMargin = margin; worstWisp = i; }
      if (margin > PINNED.haloFreeTolM) { freeSamples++; freeByWisp[i]++; }
    }
  }
  const freeWisps = freeByWisp.filter((n) => n > 0).length;
  const worstWisps = freeByWisp
    .map((n, i) => ({ i, n, scale: Number(wisps[i].scale.toFixed(3)), hover: Number(data[i * 8 + 4].toFixed(3)) }))
    .filter((w) => w.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 8);

  return {
    wispCount: wisps.length,
    anchors: anchorSets,
    mid: { idx: midIdx, eyeDistM: Number(wispEyeDist[midIdx].toFixed(2)), pos: { x: data[midIdx * 8], y: data[midIdx * 8 + 1], z: data[midIdx * 8 + 2] }, scale: wisps[midIdx].scale, phase: data[midIdx * 8 + 7], clampK: data[midIdx * 8 + 6] },
    pulseWindows,
    midPulseWindows: midWins,
    mipProfile,
    haloScan: {
      samplesPerWisp: Math.round(PINNED.haloScan.tMaxS / PINNED.haloScan.stepS) + 1,
      freeSamples,
      freeWisps,
      worstMarginM: Number(worstMargin.toFixed(4)),
      worstWisp,
      worstWisps,
    },
  };
}
// Doppelberechnung → Bitgleichkeit.
const partA1 = await computePartA();
const partA2 = await computePartA();
const hashA = (o) => createHash("sha256").update(JSON.stringify(o)).digest("hex").slice(0, 16);
result.partA = partA1;
result.partAHash = hashA(partA1);
result.partAHash2 = hashA(partA2);
result.partABitgleich = result.partAHash === result.partAHash2;
if (!result.partABitgleich) result.errors.push("Teil A nicht bitgleich (Lauf 1 vs 2)");

// ============================ TEIL B (gerendert, Playwright) ==================
const B = {
  rendererString: null,
  rendererValid: false,
  tSecAtStart: null,
  jsErrors: 0,
  anchors: {}, // typeId → { frames: [...], pulse: {glowMin..}, metrics }
  mid: null,
  frames: [], // geschriebene Dateien
  gifs: [],
};
result.partB = B;

if (!existsSync(`${DIST}/render3d/index.html`)) {
  result.errors.push(`${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
} else {
  const port = 5700 + Math.floor(Math.random() * 300);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  let browser = null;
  try {
    for (let i = 0; i < 100; i++) {
      try { const r = await fetch(`${base}/render3d/index.html`); if (r.ok) break; } catch { /* bereit */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    let pw;
    try { pw = require("playwright"); } catch { pw = require("/usr/lib/node_modules/playwright"); }
    browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
    const context = await browser.newContext({ viewport: { width: VW, height: VH } });
    const FORGE = join(homedir(), "games/.assetforge/done");
    const GLB_NAMES = [
      "ruinen-statue", "ruinen-brunnen", "ruinen-treppe", "ruinen-bogen-gestuerzt",
      "ruinen-grab", "ruinen-torbogen", "ruinen-obelisk", "ruinen-set-steine",
      "moor-mooskiesel", "moor-leuchtpilz", "moor-mooskissen", "moor-baum-totholz", "moor-laternenpfahl",
    ];
    const glbDir = (name) => existsSync(FORGE)
      ? readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null : null;
    await context.route("**/v2/props/*.glb", (route) => {
      const name = route.request().url().split("/").pop().replace(".glb", "");
      const dir = glbDir(name);
      const p = dir ? join(FORGE, dir, `${name}.glb`) : null;
      if (!p || !existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
      return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => { B.jsErrors++; result.errors.push(`pageerror: ${e}`); });
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) { B.jsErrors++; result.errors.push(`console: ${m.text()}`); }
    });
    await page.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });
    await page.waitForFunction(() => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"), { timeout: 20000 });
    await page.waitForFunction(() => window.__lf3d?.kamera?.heroReady, { timeout: 20000 });

    const tSecNow = () => page.evaluate(() => {
      const p = window.__lf3d?.post;
      const v = typeof p?.tSec === "function" ? p.tSec() : p?.tSec;
      return typeof v === "number" ? v : 0;
    });
    const waitTSec = (target) => page.waitForFunction((tgt) => {
      const p = window.__lf3d?.post;
      const v = typeof p?.tSec === "function" ? p.tSec() : p?.tSec;
      return typeof v === "number" && v >= tgt;
    }, target, { timeout: 130000, polling: 40 });

    B.tSecAtStart = await tSecNow();

    // Metrik im Browser: türkis-Maske + Luma-Kennzahlen (gepinnte Definition).
    const TEAL_METRIC = `
      (dataUrl) => new Promise((res) => {
        const img = new Image(); img.src = dataUrl;
        img.decode().then(() => {
          const cv = document.createElement("canvas");
          cv.width = img.width; cv.height = img.height;
          const ctx = cv.getContext("2d");
          ctx.drawImage(img, 0, 0);
          const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
          const H = [165, 200], SAT = 0.25, VAL = 50;
          const px = [];
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            const r = data[i], g = data[i + 1], b = data[i + 2];
            const mx = Math.max(r, g, b);
            if (mx < VAL) continue;
            const d = mx - Math.min(r, g, b);
            if (mx === 0 || d / mx < SAT) continue;
            const hu = mx === r ? ((g - b) / d * 60 + 360) % 360 : mx === g ? (b - r) / d * 60 + 120 : (r - g) / d * 60 + 240;
            if (hu < H[0] || hu > H[1]) continue;
            px.push({ x, y, luma: 0.2126 * r + 0.7152 * g + 0.0722 * b });
          }
          px.sort((a, b) => a.luma - b.luma);
          const q = (p) => px.length ? px[Math.min(px.length - 1, Math.floor(p * px.length))].luma : 0;
          const mean = px.length ? px.reduce((s, p) => s + p.luma, 0) / px.length : 0;
          res({ tealPx: px.length, punktLuma: Number(mean.toFixed(2)), kernLuma: Number(q(0.9).toFixed(2)), maxLuma: px.length ? Number(px[px.length - 1].luma.toFixed(2)) : 0 });
        });
      })
    `;
    const metric = (file) => page.evaluate(`(${TEAL_METRIC})(${JSON.stringify(`data:image/png;base64,${readFileSync(file).toString("base64")}`)})`);

    // Frame-Sequenz je Anker: Fenster wählen (erstes best window in der Zukunft),
    // Closeup-Framing (Rezept drift-clamp K4), 12 Frames croppen + 2x nearest.
    const captureSequence = async (key, win, crop) => {
      const tStart = Math.max(win.start, (await tSecNow()) + 0.5);
      const frames = [];
      const seqDir = resolve(OUT, `frames-${TAG}-${key}`);
      mkdirSync(seqDir, { recursive: true });
      const cropEval = async (file) => page.evaluate(async (a) => {
        const img = new Image(); img.src = a.dataUrl; await img.decode();
        const cv = document.createElement("canvas");
        cv.width = a.cw; cv.height = a.ch;
        const ctx = cv.getContext("2d");
        ctx.drawImage(img, a.cx, a.cy, a.cw, a.ch, 0, 0, a.cw, a.ch);
        const cv2 = document.createElement("canvas");
        cv2.width = a.cw * a.zoom; cv2.height = a.ch * a.zoom;
        const ctx2 = cv2.getContext("2d");
        ctx2.imageSmoothingEnabled = false; // nearest
        ctx2.drawImage(cv, 0, 0, cv2.width, cv2.height);
        return cv2.toDataURL("image/png");
      }, { dataUrl: `data:image/png;base64,${readFileSync(file).toString("base64")}`, ...crop });
      for (let f = 0; f < PINNED.window.frames; f++) {
        const target = tStart + f * PINNED.window.stepS;
        await waitTSec(target);
        const full = resolve(seqDir, `full.png`);
        await page.screenshot({ path: full });
        const cropped = await cropEval(full);
        const file = resolve(seqDir, `frame${String(f).padStart(2, "0")}.png`);
        writeFileSync(file, Buffer.from(cropped.split(",")[1], "base64"));
        frames.push(file);
      }
      const frameMetrics = [];
      for (const f of frames) frameMetrics.push(await metric(f));
      return { frames, frameMetrics, tStart: Number(tStart.toFixed(3)) };
    };

    // Nah-Anker: Closeup (Pose 2.0 m südlich, hideHero — Rezept drift-clamp K4).
    for (const typeId of PINNED.anchors) {
      const set = partA1.anchors[typeId];
      await page.evaluate((res) => {
        window.__lf3d.setResolution(res[0], res[1]);
        window.__lf3d.sight.setCamera("closeup");
        window.__lf3d.sight.setLookAt(null);
        window.__lf3d.sight.setPose(res[3], res[4] - 2.0);
        window.__lf3d.sight.setHideHero?.(true);
      }, [VW, VH, typeId, set.anchor.x, set.anchor.y]);
      const win = partA1.pulseWindows[typeId][0];
      const crop = {
        cx: Math.round(VW * PINNED.closeupCrop.cx - PINNED.closeupCrop.w / 2),
        cy: Math.round(VH / 2 + PINNED.closeupCrop.cyOffPx - PINNED.closeupCrop.h / 2),
        cw: PINNED.closeupCrop.w, ch: PINNED.closeupCrop.h, zoom: PINNED.closeupCrop.zoom,
      };
      const seq = await captureSequence(typeId, win, crop);
      const lumas = seq.frameMetrics.map((m) => m.punktLuma).filter((v) => v > 0);
      const kerns = seq.frameMetrics.map((m) => m.kernLuma);
      const swingRel = lumas.length ? Number(((Math.max(...lumas) - Math.min(...lumas)) / Math.max(...lumas)).toFixed(3)) : 0;
      B.anchors[typeId] = {
        anchor: set.anchor, bound: set.bound.length,
        window: win, tStart: seq.tStart,
        frames: seq.frames.map((f) => f.replace(OUT + "/", "")),
        frameMetrics: seq.frameMetrics,
        punktLumaMin: Math.min(...lumas), punktLumaMax: Math.max(...lumas),
        punktLumaRelSwing: swingRel,
        kernLumaMin: Math.min(...kerns), kernLumaMax: Math.max(...kerns),
        glowWindow: { glowMin: win.glowMin, glowMax: win.glowMax },
      };
    }

    // Mid-Distanz: ground-Kamera (welt-fest), Blobs + Projektions-Match.
    await page.evaluate((res) => {
      window.__lf3d.setResolution(res[0], res[1]);
      window.__lf3d.sight.setCamera("ground");
    }, [VW, VH]);
    await page.evaluate(() => new Promise((r2) => { let n = 0; const tick = () => { if (++n < 30) requestAnimationFrame(tick); else r2(); }; requestAnimationFrame(tick); }));
    const tMid = await tSecNow();
    const groundShot = resolve(OUT, `wisp-glimmer-${TAG}-ground.png`);
    await page.screenshot({ path: groundShot });

    // Projektion der Wisp-Instanzen (ground-Kamera, three.js-Konvention).
    const { wispScreen } = await page.evaluate(async (a) => {
      const img = new Image(); img.src = a.dataUrl; await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, img.width, img.height);
      const H = [165, 200], SAT = 0.25, VAL = 50;
      const w = img.width, h = img.height;
      const mask = new Int32Array(w * h).fill(-1);
      const luma = new Float32Array(w * h);
      let blobCount = 0;
      const blobs = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        luma[y * w + x] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const mx = Math.max(r, g, b);
        if (mx < VAL) continue;
        const d = mx - Math.min(r, g, b);
        if (mx === 0 || d / mx < SAT) continue;
        const hu = mx === r ? ((g - b) / d * 60 + 360) % 360 : mx === g ? (b - r) / d * 60 + 120 : (r - g) / d * 60 + 240;
        if (hu < H[0] || hu > H[1]) continue;
        mask[y * w + x] = -2; // Kandidat
      }
      // CCL (4-connectivity, iterative Stapel).
      for (let p = 0; p < w * h; p++) {
        if (mask[p] !== -2) continue;
        const id = blobCount++;
        const stack = [p];
        mask[p] = id;
        const pixels = [];
        while (stack.length) {
          const q = stack.pop();
          const qx = q % w, qy = (q / w) | 0;
          pixels.push(q);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = qx + dx, ny = qy + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const np = ny * w + nx;
            if (mask[np] === -2) { mask[np] = id; stack.push(np); }
          }
        }
        if (pixels.length < a.blobMinPx) continue;
        let sx = 0, sy = 0, maxL = 0;
        for (const q of pixels) {
          sx += q % w; sy += (q / w) | 0;
          maxL = Math.max(maxL, luma[q]);
        }
        const cx = sx / pixels.length, cy = sy / pixels.length;
        // Centro-Luma: Mittel über 3×3 am Schwerpunkt (kernlos → deutlich < max).
        let cl = 0, cn = 0;
        for (let dy2 = -1; dy2 <= 1; dy2++) for (let dx2 = -1; dx2 <= 1; dx2++) {
          const nx = Math.round(cx) + dx2, ny = Math.round(cy) + dy2;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          cl += luma[ny * w + nx]; cn++;
        }
        blobs.push({ id, px: pixels.length, cx: Number(cx.toFixed(1)), cy: Number(cy.toFixed(1)), maxLuma: Number(maxL.toFixed(1)), centerLuma: Number((cl / cn).toFixed(1)), kernRatio: Number((cl / cn / maxL).toFixed(3)) });
      }
      return { wispScreen: blobs };
    }, { dataUrl: `data:image/png;base64,${readFileSync(groundShot).toString("base64")}`, blobMinPx: PINNED.blobMinPx });

    // Wisp-Screen-Positionen aus der Quelle (tsx): Basis + Drift·k bei tMid.
    const det = await import(resolve("src/render3d/details.ts"));
    const wisps2 = det.makeWisps();
    const data2 = det.buildWispData(wisps2);
    const [ex, ey, ez] = PINNED.groundCam.eye;
    const [tx, ty, tz] = PINNED.groundCam.target;
    const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
    const zAxis = norm([ex - tx, ey - ty, ez - tz]); // Kamera schaut entlang −z
    const up0 = [0, 1, 0];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const xAxis = norm(cross(up0, zAxis));
    const yAxis = cross(zAxis, xAxis);
    const tanF = Math.tan((PINNED.groundCam.fov * Math.PI) / 360);
    const aspect = VW / VH;
    const projected = [];
    for (let i = 0; i < wisps2.length; i++) {
      const dr = det.wispDrift(tMid, data2[i * 8 + 7]);
      const px = data2[i * 8] + dr[0] * data2[i * 8 + 6];
      const py = data2[i * 8 + 1] + data2[i * 8 + 4] + dr[1] * data2[i * 8 + 6] + data2[i * 8 + 3] / 2;
      const pz = data2[i * 8 + 2] + dr[2] * data2[i * 8 + 6];
      const d = [px - ex, py - ey, pz - ez];
      const vz = d[0] * zAxis[0] + d[1] * zAxis[1] + d[2] * zAxis[2];
      if (vz >= -0.5) continue;
      const vx = d[0] * xAxis[0] + d[1] * xAxis[1] + d[2] * xAxis[2];
      const vy = d[0] * yAxis[0] + d[1] * yAxis[1] + d[2] * yAxis[2];
      const sx = ((vx / -vz) / (tanF * aspect) + 1) / 2 * VW;
      const sy = (1 - (vy / -vz) / tanF) / 2 * VH;
      projected.push({ i, sx, sy, distM: Math.hypot(px - ex, py - ey, pz - ez), scale: data2[i * 8 + 3] });
    }
    // Blob ↔ Wisp-Match (nächster projizierter Wisp, ≤ 20 px).
    const matches = [];
    for (const b of wispScreen) {
      let best = null, bd = 20;
      for (const p of projected) {
        const d = Math.hypot(p.sx - b.cx, p.sy - b.cy);
        if (d < bd) { bd = d; best = p; }
      }
      if (best) matches.push({ ...b, wispIdx: best.i, distM: Number(best.distM.toFixed(2)), spritePx: Number((best.scale * VH / (2 * best.distM * tanF)).toFixed(1)), matchPx: Number(bd.toFixed(1)) });
    }
    matches.sort((a, b) => a.distM - b.distM);
    const kernlos = matches.filter((m) => m.kernRatio < PINNED.kernRatioMin);
    const midMatch = matches.filter((m) => m.distM >= PINNED.midDistBandM[0] && m.distM <= PINNED.midDistBandM[1])
      .sort((a, b) => Math.abs(a.distM - 15) - Math.abs(b.distM - 15))[0] ?? null;
    B.mid = {
      tSec: Number(tMid.toFixed(3)), groundShot: groundShot.replace(OUT + "/", ""),
      blobCount: wispScreen.length, matched: matches.length,
      matches, kernlosCount: kernlos.length, kernlos: kernlos.slice(0, 6),
      midBlob: midMatch,
      projectionNote: "three.js lookAt-Konvention (z = eye−target) in der Probe nachgebaut",
    };

    // Mid-Puls-Sequenz: Crop um den Mid-Blob (Drift-Marge ±0.8 m bereits im Crop).
    if (midMatch) {
      const win = partA1.midPulseWindows[0];
      const crop = {
        cx: Math.max(0, Math.min(VW - 400, Math.round(midMatch.cx - 200))),
        cy: Math.max(0, Math.min(VH - 300, Math.round(midMatch.cy - 150))),
        cw: 400, ch: 300, zoom: 2,
      };
      const seq = await captureSequence("mid", win, crop);
      const lumas = seq.frameMetrics.map((m) => m.punktLuma).filter((v) => v > 0);
      B.mid.sequence = {
        window: win, tStart: seq.tStart,
        frames: seq.frames.map((f) => f.replace(OUT + "/", "")),
        frameMetrics: seq.frameMetrics,
        punktLumaMin: Math.min(...lumas), punktLumaMax: Math.max(...lumas),
        punktLumaRelSwing: lumas.length ? Number(((Math.max(...lumas) - Math.min(...lumas)) / Math.max(...lumas)).toFixed(3)) : 0,
      };
      B.mid.midShot = resolve(OUT, `wisp-glimmer-${TAG}-mid-zoom.png`).replace(OUT + "/", "");
      // Mid-Zoom (3x nearest) um den Mid-Blob.
      const zoomSrc = await page.evaluate(async (a) => {
        const img = new Image(); img.src = a.dataUrl; await img.decode();
        const cv = document.createElement("canvas");
        cv.width = a.cw; cv.height = a.ch;
        cv.getContext("2d").drawImage(img, a.cx, a.cy, a.cw, a.ch, 0, 0, a.cw, a.ch);
        const cv2 = document.createElement("canvas");
        cv2.width = a.cw * 3; cv2.height = a.ch * 3;
        const ctx2 = cv2.getContext("2d");
        ctx2.imageSmoothingEnabled = false;
        ctx2.drawImage(cv, 0, 0, cv2.width, cv2.height);
        return cv2.toDataURL("image/png");
      }, { dataUrl: `data:image/png;base64,${readFileSync(groundShot).toString("base64")}`, cx: Math.round(midMatch.cx - 160), cy: Math.round(midMatch.cy - 120), cw: 320, ch: 240 });
      writeFileSync(resolve(OUT, `wisp-glimmer-${TAG}-mid-zoom.png`), Buffer.from(zoomSrc.split(",")[1], "base64"));
    }

    const info = await page.evaluate(() => window.__lf3d.rendererString);
    B.rendererString = info;
    B.rendererValid = !PINNED.rendererMustNotMatch.test(String(info));
    if (!B.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info}`);
  } catch (err) {
    result.errors.push(String(err));
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill();
  }
}

// ---------- GIFs (ffmpeg, palette two-pass) -----------------------------------
function makeGif(frames, outGif) {
  const pal = outGif + ".pal.png";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "4", "-i", frames, "-vf", "palettegen=max_colors=64", pal]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "4", "-i", frames, "-i", pal, "-lavfi", "paletteuse=dither=bayer:bayer_scale=3", "-loop", "0", outGif]);
  return outGif;
}
if (GIFDIR && B.partB) {
  mkdirSync(GIFDIR, { recursive: true });
  try {
    for (const [key, seq] of [["ruin_statue", B.anchors.ruin_statue], ["ruin_fallen_arch", B.anchors.ruin_fallen_arch], ["mid", B.mid?.sequence]]) {
      if (!seq?.frames?.length) continue;
      const gif = resolve(GIFDIR, `m11-wisp-glimmer-${TAG}-${key}.gif`);
      makeGif(resolve(OUT, `frames-${TAG}-${key}`, "frame%02d.png"), gif);
      B.gifs.push(gif);
    }
  } catch (err) {
    result.errors.push(`GIF: ${err}`);
  }
}

// ---------- Gates (VOR der Messung festgelegt, s. Header) ---------------------
const gates = [];
{
  const sw = Object.values(B.anchors ?? {}).map((a) => a.punktLumaRelSwing ?? 0);
  const midSw = B.mid?.sequence?.punktLumaRelSwing ?? 0;
  gates.push({
    check: "G1-puls-swing",
    pass: sw.length === 2 && sw.every((v) => v >= PINNED.pulseGateRelSwing) && midSw >= PINNED.pulseGateRelSwing,
    detail: `nah ${sw.join("/")} + mid ${midSw} (rel. Leuchtpunkt-Luma-Swing, Gate ≥ ${PINNED.pulseGateRelSwing})`,
  });
  const kernlos = B.mid?.kernlosCount ?? -1;
  const mipOk = partA1.mipProfile.every((m) => m.centerAlpha >= PINNED.mipKernAlphaMin);
  gates.push({
    check: "G2-ring-kern",
    pass: kernlos === 0 && mipOk,
    detail: `kernlos-Blobs ${kernlos} (Gate 0), Mip-Kern ≥ ${PINNED.mipKernAlphaMin} alle Stufen: ${mipOk} (center je Stufe: ${partA1.mipProfile.map((m) => m.centerAlpha).join("/")})`,
  });
  gates.push({
    check: "G3-halo-bound",
    pass: partA1.haloScan.freeSamples === 0,
    detail: `frei ${partA1.haloScan.freeSamples} Samples / ${partA1.haloScan.freeWisps} Wisps (Gate 0, Toleranz ${PINNED.haloFreeTolM} m), worst +${partA1.haloScan.worstMarginM} m`,
  });
  gates.push({
    check: "G4-renderer-errors",
    pass: !!B.rendererValid && B.jsErrors === 0,
    detail: `${B.rendererString} (valid ${B.rendererValid}), JS-Fehler ${B.jsErrors}`,
  });
  gates.push({
    check: "G5-teilA-bitgleich",
    pass: result.partABitgleich,
    detail: `hash ${result.partAHash} === ${result.partAHash2}`,
  });
}
result.gates = gates;
result.pass = gates.every((g) => g.pass) && result.errors.length === 0;

writeFileSync(resolve(OUT, `wisp-glimmer-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG, pass: result.pass, partABitgleich: result.partABitgleich,
  gates: result.gates, errors: result.errors,
  pulse: { ...Object.fromEntries(Object.entries(B.anchors ?? {}).map(([k, v]) => [k, { swing: v.punktLumaRelSwing, min: v.punktLumaMin, max: v.punktLumaMax, kernMin: v.kernLumaMin, kernMax: v.kernLumaMax }])), mid: B.mid?.sequence ? { swing: B.mid.sequence.punktLumaRelSwing, min: B.mid.sequence.punktLumaMin, max: B.mid.sequence.punktLumaMax } : null },
  ring: B.mid ? { blobCount: B.mid.blobCount, matched: B.mid.matched, kernlos: B.mid.kernlosCount, midBlob: B.mid.midBlob } : null,
  halo: partA1.haloScan,
  rendererString: B.rendererString,
  gifs: B.gifs,
}, null, 2));
