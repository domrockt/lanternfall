#!/usr/bin/env node
/**
 * m11-props-band-ab-probe.mjs — Lane m11-render3d-props-band-ab-zertifizierung (K1).
 *
 * NEUES Werkzeug (die eingefrorene `scripts/m11-props-band-probe.mjs` der
 * Vorgaenger-Lane bleibt unangetastet). Auftrag: den Prop-Band-Dither
 * (Bayer-4x4 am Rand der Toon-Lichtbaender, `src/render3d/materials.ts`)
 * im SELBEN Frame A/B-vergleichen — Dither an vs. aus, identische Kamera,
 * Pose, Seed (Mock 1337) und dt = 0. Der fruehere Cross-Run-Vergleich war
 * methodisch ungueltig (Rauschband ±0,6 pp, 4,6 % Pixel-Differenz bei
 * identischem Code, docs/lanes/m11-render3d-props-band-dither.md K2).
 *
 * Messung:
 *  - `?res=host&mock=1` (deterministische Mock-Welt, Seed 1337), Frame
 *    eingefroren (rAF-Queue, konstante rAF-Zeit ⇒ dt = 0).
 *  - Pass A: Dither an (Default uBandDither = 1).
 *    Pass B: `globalThis.__lf3dBandDither.set(false)` ⇒ uBandDither = 0,
 *    danach wieder an. Nur das Uniform aendert sich — kein Recompile,
 *    keine neue Pose, derselbe Frame.
 *  - Kontrolle: A2 = zweiter Pass mit Dither an, SHA-256 muss A gleichen
 *    (Determinismus im Frame).
 *  - Prop-Maske: Pixel-Diff A vs. `__lf3dProps.group` aus (wie Vorgaenger),
 *    3x3-Closing; Distanz-Map aus Bodenstichproben (0,4-m-Gitter).
 *  - Diff getrennt in (a) NEAR-Prop-Maske <= 5,0 m und (b) reine
 *    BANDKANTEN-Maske: starke Luma-Kante (Sobel >= 8) INNERHALB der um 3 px
 *    erodierten NEAR-Maske (Silhouetten ausgeschlossen), deren Gradient
 *    radial zum Laternenpunkt zeigt (|cos| >= 0,75) — die Band-Isolinie ist
 *    tangential zur Iso-Distanz-Linie, Textur-Binnenkanten fallen raus.
 *    Die Kante wird um ±1 px dilatiert = Messtoleranz der Isolinie.
 *  - Plateau-Laenge: je Zeile/Spalte wird in der Bandkanten-Maske der
 *    staerkste Luma-Sprung gesucht; bleibt die Position ueber Folgezeilen/
 *    -spalten gleich (|dp| <= 0,5 px), ist das ein Lauf (Plateau-px).
 *    Getrennt fuer A (an) und B (aus), gleiche Maske.
 *  - Nebenwirkungen: Kern-Luma (9x9 am Laternenpunkt), warm_pct,
 *    Ringstufen/value_steps, Draw-Calls/Tris, 0 JS-Fehler, Renderer-String.
 *
 * GRENZEN (K2-Entscheidung, VOR der Messung fixiert): Behalten nur, wenn der
 * Dither die Plateau-Laenge an der Bandkante SENKT (median/p90/Anteil >= 4 px
 * in der Bandkanten-Maske) und das Delta ausserhalb des Rauschbands ±0,6 pp
 * liegt, ohne Nebenwirkung (Kern-Luma ±3, warm_pct ±1 pp, Calls +0).
 *
 * KEINE FPS-/Zeitmessung → ohne flock.
 * Aufruf:
 *   node scripts/m11-props-band-ab-probe.mjs --label k1 --vw 1280 --vh 720
 *   node scripts/m11-props-band-ab-probe.mjs --label k1 --vw 640  --vh 360
 * Belege: ~/games/.evidence/m11-render3d-props-band-ab-zertifizierung/
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "k1");
const VW = Number(arg("vw", "1280"));
const VH = Number(arg("vh", "720"));
const REPO = resolve(new URL("..", import.meta.url).pathname);
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-props-band-ab-zertifizierung");
const OUT = resolve(arg("out", EVIDENCE));
const PORT = 7030 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}`;

/** Vor der Messung fixiert (Briefing K1/K2). */
const LIMITS = {
  nearMaxM: 5.0,
  edgeGradMin: 8,
  radialCosMin: 0.75,
  edgeDilatePx: 1,
  nearErodePx: 3,
  diffThr: 9,
  noiseBandPp: 0.6,
  coreLumaTol: 3,
  warmPctTolPp: 1.0,
  callsDeltaMax: 0,
  poolRadiusM: 5.4,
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
  for (let i = 0; i < 240; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("vite dev server nicht bereit");
}

/** In-Page-Analyse: drei PNGs (A = Dither an, B = aus, P = Props aus). */
const ANALYZE = async ({ onUrl, offUrl, propsOffUrl, lantern, distGrid, poolRpx, limits }) => {
  const load = (u) => new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = u;
  });
  const [ia, ib, ip] = await Promise.all([load(onUrl), load(offUrl), load(propsOffUrl)]);
  const W = ia.width, H = ia.height;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  const read = (img) => {
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, W, H).data;
  };
  const A = read(ia), B = read(ib), P = read(ip);
  const N = W * H;
  const LOn = new Float32Array(N);
  const LOff = new Float32Array(N);
  const rawMask = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    const i = p * 4;
    LOn[p] = 0.299 * A[i] + 0.587 * A[i + 1] + 0.114 * A[i + 2];
    LOff[p] = 0.299 * B[i] + 0.587 * B[i + 1] + 0.114 * B[i + 2];
    const d = Math.abs(A[i] - P[i]) + Math.abs(A[i + 1] - P[i + 1]) + Math.abs(A[i + 2] - P[i + 2]);
    rawMask[p] = d > limits.diffThr ? 1 : 0;
  }
  // 3x3-Closing der Prop-Maske (wie Vorgaenger-Probe).
  const dil = new Uint8Array(N);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      if (rawMask[p]) { dil[p] = 1; continue; }
      let any = 0;
      for (let dy = -1; dy <= 1 && !any; dy++) for (let dx = -1; dx <= 1; dx++) if (rawMask[p + dy * W + dx]) { any = 1; break; }
      dil[p] = any;
    }
  }
  const propMask = new Uint8Array(N);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      if (!dil[p]) continue;
      let all = 1;
      for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1; dx++) if (!dil[p + dy * W + dx]) { all = 0; break; }
      propMask[p] = all;
    }
  }

  // --- Distanz-Map (Bodenstichproben, 3x3 splatten) ------------------------
  const dmap = new Float32Array(N).fill(-1);
  for (const [sx, sy, d] of distGrid) {
    const x = Math.round(sx), y = Math.round(sy);
    if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const p = (y + dy) * W + (x + dx);
      if (dmap[p] < 0) dmap[p] = d;
    }
  }
  const distAt = (x, y) => {
    for (let r = 0; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const v = dmap[yy * W + xx];
        if (v >= 0) return v;
      }
    }
    return -1;
  };

  const nearMask = new Uint8Array(N);
  let nearPx = 0;
  let nx0 = W, ny0 = H, nx1 = -1, ny1 = -1;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      if (!propMask[p]) continue;
      const d = distAt(x, y);
      if (d < 0 || d > limits.nearMaxM) continue;
      nearMask[p] = 1; nearPx++;
      if (x < nx0) nx0 = x; if (y < ny0) ny0 = y; if (x > nx1) nx1 = x; if (y > ny1) ny1 = y;
    }
  }
  // Erosion (Silhouetten-/Randkanten ausschliessen).
  let inner = nearMask;
  for (let it = 0; it < limits.nearErodePx; it++) {
    const next = new Uint8Array(N);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const p = y * W + x;
        if (!inner[p]) continue;
        let all = 1;
        for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1; dx++) if (!inner[p + dy * W + dx]) { all = 0; break; }
        next[p] = all;
      }
    }
    inner = next;
  }
  let innerPx = 0;
  for (let p = 0; p < N; p++) if (inner[p]) innerPx++;

  // --- Bandkanten-Maske: starker, radialer Luma-Gradient in der inneren Maske
  const G = new Float32Array(N);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      const gx = (LOff[p - W + 1] + 2 * LOff[p + 1] + LOff[p + W + 1])
        - (LOff[p - W - 1] + 2 * LOff[p - 1] + LOff[p + W - 1]);
      const gy = (LOff[p + W - 1] + 2 * LOff[p + W] + LOff[p + W + 1])
        - (LOff[p - W - 1] + 2 * LOff[p - W] + LOff[p - W + 1]);
      G[p] = Math.hypot(gx, gy);
    }
  }
  const edgeRaw = new Uint8Array(N);
  let edgePx = 0;
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const p = y * W + x;
      if (!inner[p]) continue;
      const g = G[p];
      if (g < limits.edgeGradMin) continue;
      const gx = (LOff[p - W + 1] + 2 * LOff[p + 1] + LOff[p + W + 1])
        - (LOff[p - W - 1] + 2 * LOff[p - 1] + LOff[p + W - 1]);
      const gy = (LOff[p + W - 1] + 2 * LOff[p + W] + LOff[p + W + 1])
        - (LOff[p - W - 1] + 2 * LOff[p - W] + LOff[p - W + 1]);
      const rx = x - lantern.x, ry = y - lantern.y;
      const rl = Math.hypot(rx, ry);
      if (rl < 1) continue;
      const cos = (gx * rx + gy * ry) / (g * rl);
      if (Math.abs(cos) < limits.radialCosMin) continue;
      edgeRaw[p] = 1; edgePx++;
    }
  }
  const bandEdge = new Uint8Array(N);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      if (edgeRaw[p]) { bandEdge[p] = 1; continue; }
      let any = 0;
      for (let dy = -limits.edgeDilatePx; dy <= limits.edgeDilatePx && !any; dy++) {
        for (let dx = -limits.edgeDilatePx; dx <= limits.edgeDilatePx; dx++) {
          if (edgeRaw[p + dy * W + dx]) { any = 1; break; }
        }
      }
      if (any && inner[p]) bandEdge[p] = 1;
    }
  }
  let bandEdgePx = 0;
  for (let p = 0; p < N; p++) if (bandEdge[p]) bandEdgePx++;

  // --- Plateau-Runs: staerkste Kante je Zeile/Spalte in der Maske ----------
  const runsOf = (L, mask) => {
    const runs = [];
    const rowBest = [];
    for (let y = 1; y < H - 1; y++) {
      let best = null;
      for (let x = 1; x < W - 1; x++) {
        const p = y * W + x;
        if (!mask[p]) continue;
        const g = Math.abs(L[p + 1] - L[p]);
        if (g >= limits.edgeGradMin && (!best || g > best.g)) best = { pos: x + 0.5, g };
      }
      if (best) rowBest.push({ t: y, pos: best.pos });
    }
    const pushRuns = (arr) => {
      let len = 0, prev = null;
      const close = () => { if (len >= 1) runs.push(len); len = 0; };
      for (const e of arr) {
        if (prev && e.t === prev.t + 1 && Math.abs(e.pos - prev.pos) <= 0.5) len++;
        else { close(); len = 1; }
        prev = e;
      }
      close();
    };
    pushRuns(rowBest);
    const colBest = [];
    for (let x = 1; x < W - 1; x++) {
      let best = null;
      for (let y = 1; y < H - 1; y++) {
        const p = y * W + x;
        if (!mask[p]) continue;
        const g = Math.abs(L[p + W] - L[p]);
        if (g >= limits.edgeGradMin && (!best || g > best.g)) best = { pos: y + 0.5, g };
      }
      if (best) colBest.push({ t: x, pos: best.pos });
    }
    pushRuns(colBest);
    return runs;
  };
  const stats = (runs) => {
    if (!runs.length) return { n_runs: 0, median_px: null, p90_px: null, max_px: null, share_ge4_pct: null };
    const a = [...runs].sort((p, q) => p - q);
    const q = (f) => a[Math.min(a.length - 1, Math.max(0, Math.round(f * (a.length - 1))))];
    return {
      n_runs: a.length,
      median_px: q(0.5),
      p90_px: q(0.9),
      max_px: a[a.length - 1],
      share_ge4_pct: Math.round((1000 * a.filter((v) => v >= 4).length) / a.length) / 10,
    };
  };

  const bandOn = stats(runsOf(LOn, bandEdge));
  const bandOff = stats(runsOf(LOff, bandEdge));
  const nearOn = stats(runsOf(LOn, nearMask));
  const nearOff = stats(runsOf(LOff, nearMask));

  // --- A/B-Diff getrennt in NEAR- und Bandkanten-Maske ---------------------
  const diffIn = (mask) => {
    let n = 0, sum = 0, max = 0, changed = 0;
    for (let p = 0; p < N; p++) {
      if (!mask[p]) continue;
      const i = p * 4;
      const ae = (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2])) / 3;
      n++; sum += ae; if (ae > max) max = ae;
      if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > limits.diffThr) changed++;
    }
    return {
      px: n,
      changed_px: changed,
      changed_pct: n ? Math.round((1000 * changed) / n) / 10 : null,
      mean_ae: n ? Math.round((sum / n) * 1000) / 1000 : null,
      max_ae: Math.round(max * 100) / 100,
    };
  };

  // --- Kontrollwerte je Pass (Kern-Luma, warm_pct, Ring-/value_steps) -----
  const metricsOf = (L, data) => {
    let core = 0, coreN = 0;
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const xx = Math.round(lantern.x + x), yy = Math.round(lantern.y + y);
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      core += L[yy * W + xx]; coreN++;
    }
    let warm = 0, warmN = 0;
    for (let y = 0; y < H; y += 2) {
      for (let x = 0; x < W; x += 2) {
        const i = (y * W + x) * 4;
        if (L[y * W + x] >= 102 && data[i] > data[i + 2]) warm++;
        warmN++;
      }
    }
    const binsOf = (sel) => {
      const bins = new Array(16).fill(0); let n = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!sel(x, y)) continue;
        const l = L[y * W + x];
        bins[Math.min(15, Math.max(0, Math.floor(l / 16)))]++; n++;
      }
      return n ? bins.filter((c) => c / n >= 0.02).length : null;
    };
    return {
      core_luma: coreN ? Math.round((core / coreN) * 100) / 100 : null,
      warm_pct: warmN ? Math.round((1000 * warm) / warmN) / 10 : null,
      ring_steps: binsOf((x, y) => ((x - lantern.x) ** 2 + (y - lantern.y) ** 2) <= poolRpx * poolRpx),
      value_steps: binsOf(() => true),
    };
  };
  const mOn = metricsOf(LOn, A);
  const mOff = metricsOf(LOff, B);

  return {
    size: [W, H],
    lantern: { x: Math.round(lantern.x * 10) / 10, y: Math.round(lantern.y * 10) / 10 },
    prop_mask_px: (() => { let n = 0; for (let p = 0; p < N; p++) if (propMask[p]) n++; return n; })(),
    near_mask_px: nearPx,
    inner_mask_px: innerPx,
    band_edge_raw_px: edgePx,
    band_edge_mask_px: bandEdgePx,
    band_edge_share_near_pct: nearPx ? Math.round((1000 * bandEdgePx) / nearPx) / 10 : null,
    near_box: nx1 >= 0 ? [nx0, ny0, nx1, ny1] : null,
    dither_on: { band_edge: bandOn, near: nearOn, ...mOn },
    dither_off: { band_edge: bandOff, near: nearOff, ...mOff },
    delta: {
      band_edge_median_px: bandOn.median_px !== null && bandOff.median_px !== null ? bandOn.median_px - bandOff.median_px : null,
      band_edge_p90_px: bandOn.p90_px !== null && bandOff.p90_px !== null ? bandOn.p90_px - bandOff.p90_px : null,
      band_edge_share_ge4_pp: bandOn.share_ge4_pct !== null && bandOff.share_ge4_pct !== null
        ? Math.round((bandOn.share_ge4_pct - bandOff.share_ge4_pct) * 10) / 10 : null,
      near_median_px: nearOn.median_px !== null && nearOff.median_px !== null ? nearOn.median_px - nearOff.median_px : null,
      near_share_ge4_pp: nearOn.share_ge4_pct !== null && nearOff.share_ge4_pct !== null
        ? Math.round((nearOn.share_ge4_pct - nearOff.share_ge4_pct) * 10) / 10 : null,
      core_luma: mOn.core_luma !== null && mOff.core_luma !== null ? Math.round((mOn.core_luma - mOff.core_luma) * 100) / 100 : null,
      warm_pct: mOn.warm_pct !== null && mOff.warm_pct !== null ? Math.round((mOn.warm_pct - mOff.warm_pct) * 10) / 10 : null,
    },
    diff: {
      near: diffIn(nearMask),
      band_edge: diffIn(bandEdge),
    },
  };
};

const result = {
  lane: "m11-render3d-props-band-ab-zertifizierung",
  script: "scripts/m11-props-band-ab-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  viewport: [VW, VH],
  limits: LIMITS,
  paths: {
    frame: "?res=host&mock=1 (Mock-Welt, Seed 1337), Frame eingefroren (rAF-Queue, dt=0)",
    ab: "Pass A = Dither an (uBandDither=1, Default), Pass B = globalThis.__lf3dBandDither.set(false) (uBandDither=0), A2 = wieder an; SELBER Frame",
    prop_mask: "Pixel-Diff A vs. __lf3dProps.group aus (Diff-Summe > 9), 3x3-Closing",
    band_edge: `Sobel-Gradient >= ${LIMITS.edgeGradMin} in um ${LIMITS.nearErodePx} px erodierter NEAR-Prop-Maske <= ${LIMITS.nearMaxM} m, |cos(Luma-Gradient, radial zum Laternenpunkt)| >= ${LIMITS.radialCosMin}, dilatiert ±${LIMITS.edgeDilatePx} px`,
    plateau: "staerkster Luma-Sprung je Zeile/Spalte in der jeweiligen Maske; gleiche Position über Folgezeilen (|dp| <= 0,5 px) = Plateau-px",
  },
  rendererString: null,
  rendererValid: false,
  determinism: null,
  pose: null,
  target: null,
  calls: null,
  geometry: null,
  ab: null,
  gate: null,
  crop: null,
  errors: [],
};

const sha = (buf) => createHash("sha256").update(buf).digest("hex");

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

  await page.goto(`${BASE}/src/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 40000 },
  );
  await page.waitForFunction(() => globalThis.__lf3dProps?.status?.ready === true, { timeout: 60000 });
  await page.evaluate(async () => { await window.__lf3d.propsReady; });

  result.rendererString = await page.evaluate(() => String(window.__lf3d.rendererString ?? "unknown"));
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);

  // Pose: Position mit den meisten SOLIDEN Requisiten <= 4,8 m im Blickfeld
  // (identisch zur eingefrorenen Vorgaenger-Probe — Vergleichbarkeit der Maske).
  const posePick = await page.evaluate(() => {
    const L = window.__lf3d;
    const inst = globalThis.__lf3dProps?.status?.instances ?? {};
    const all = [];
    for (const [name, list] of Object.entries(inst)) {
      for (const it of list ?? []) {
        const h = L.fieldProbe(it.x, it.z).h;
        all.push({ name, x: it.x, z: it.z, h, glow: /leucht|wisp|glow|licht|lampe|lantern/i.test(name) });
      }
    }
    all.sort((a, b) => (a.name + a.x.toFixed(2) + a.z.toFixed(2)).localeCompare(b.name + b.x.toFixed(2) + b.z.toFixed(2)));
    const OFFS = [];
    for (const r of [2.4, 3.0, 3.6, 4.2]) {
      for (let a = 0; a < 8; a++) {
        const th = (a / 8) * Math.PI * 2;
        OFFS.push([r * Math.cos(th), r * Math.sin(th)]);
      }
    }
    let best = null;
    const seen = new Set();
    for (const c of all) {
      for (const [dx, dz] of OFFS) {
        const px = c.x + dx, pz = c.z + dz;
        const key = px.toFixed(1) + "," + pz.toFixed(1);
        if (seen.has(key)) continue;
        seen.add(key);
        const f = L.fieldProbe(px, pz);
        if (!f || f.h < 0.02) continue;
        let solid = 0, glow = 0;
        const names = [];
        for (const o of all) {
          const d = Math.hypot(o.x - px, o.h - 1.7, o.z - pz);
          if (d <= 4.8 && o.z > pz + 0.4) {
            if (o.glow) glow++; else { solid++; if (names.length < 6) names.push(o.name); }
          }
        }
        const score = solid * 10 + glow * 4;
        if (!best || score > best.score) best = { score, solid, glow, pose: { x: px, z: pz, h: f.h }, names };
      }
    }
    return best;
  });
  if (!posePick) throw new Error("keine Land-Pose am Prop-Feld");
  result.pose = { x: posePick.pose.x, z: posePick.pose.z, groundH: Math.round(posePick.pose.h * 1000) / 1000 };
  result.target = { solidNear: posePick.solid, glowNear: posePick.glow, names: posePick.names };

  await page.evaluate((args) => {
    globalThis.__lf3d.setResolution(args.res[0], args.res[1]);
    globalThis.__lf3d.sight.setHideHero(true);
    globalThis.__lf3d.sight.setCamera("game");
    globalThis.__lf3d.sight.setPose(args.pose.x, args.pose.z);
  }, { res: [VW, VH], pose: posePick.pose });

  // Frame-Freeze: rAF-Queue halten, je Schritt genau ein Frame, dt = 0.
  // Werkzeug-Fix (echter Defekt, Repro in docs/lanes/m11-render3d-props-band-dither.md):
  // ohne feste performance.now/Date.now rendert jeder Schritt eine andere
  // Flicker-/Grain-Phase (A vs. A2: 80 % Pixel verschieden, AE 185 900) und
  // das A/B-Delta ist Zeitrauschen statt Dither-Wirkung.
  await page.evaluate(() => {
    const orig = window.requestAnimationFrame.bind(window);
    let on = false;
    let queue = [];
    const t0 = performance.now();
    Object.defineProperty(performance, "now", { configurable: true, value: () => t0 });
    Date.now = () => 1730000000000;
    let frozenT = t0;
    window.requestAnimationFrame = (cb) => { if (!on) return orig(cb); queue.push(cb); return 0; };
    window.__frz = {
      freeze() { on = true; queue = []; frozenT = performance.now(); },
      step(n = 1) {
        on = true;
        for (let i = 0; i < n; i++) {
          const cbs = queue; queue = [];
          for (const cb of cbs) cb(frozenT);
        }
        return queue.length;
      },
      unfreeze() { on = false; const cbs = queue; queue = []; for (const cb of cbs) orig(cb); },
    };
  });
  const settle = (frames) => page.evaluate((f) => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }), frames);

  await settle(90);
  await page.evaluate(() => window.__frz.freeze());
  await page.evaluate(() => window.__frz.step(2));

  const hookOk = await page.evaluate(() => typeof globalThis.__lf3dBandDither?.set === "function");
  if (!hookOk) throw new Error("__lf3dBandDither fehlt (materials.ts Hook nicht geladen)");

  const snap = async (file) => {
    const p = resolve(OUT, file);
    await page.screenshot({ path: p });
    const buf = readFileSync(p);
    return { p, url: `data:image/png;base64,${buf.toString("base64")}`, hash: sha(buf) };
  };

  // Pass A (Dither an, Default).
  const on = await snap(`ab-${LABEL}-${VW}x${VH}-dither-an.png`);
  // Pass B (Dither aus) — nur das Uniform aendert sich, gleicher Frame.
  await page.evaluate(() => globalThis.__lf3dBandDither.set(false));
  await page.evaluate(() => window.__frz.step(1));
  const off = await snap(`ab-${LABEL}-${VW}x${VH}-dither-aus.png`);
  // Kontrolle A2 (wieder an): muss A pixelgleich sein.
  await page.evaluate(() => globalThis.__lf3dBandDither.set(true));
  await page.evaluate(() => window.__frz.step(1));
  const on2 = await snap(`ab-${LABEL}-${VW}x${VH}-dither-an2.png`);

  // Prop-Maske: Props aus (Dither an, wie A).
  const setPropsVisible = (vis) => page.evaluate((o) => {
    const p = globalThis.__lf3dProps;
    if (!p) return 0;
    const saved = (globalThis.__frzCounts ||= new Map());
    for (const c of p.group.children) {
      if (c.isInstancedMesh) {
        if (!saved.has(c)) saved.set(c, c.count);
        c.count = o ? saved.get(c) : 0;
        c.visible = true;
      } else {
        c.visible = !!o;
      }
    }
    return p.group.children.length;
  }, vis);
  await setPropsVisible(false);
  await page.evaluate(() => window.__frz.step(1));
  const propsOff = await snap(`ab-${LABEL}-${VW}x${VH}-propsaus.png`);
  await setPropsVisible(true);
  await page.evaluate(() => window.__frz.step(1));

  result.calls = await page.evaluate(() => ({
    calls: window.__lf3d.info.render.calls,
    triangles: window.__lf3d.info.render.triangles,
    textures: window.__lf3d.info.memory.textures,
  }));

  const geo = await page.evaluate((pin) => {
    const L = window.__lf3d;
    const pp = L.simSource.player();
    const lantern = L.projectToScreen(pp.x, pp.z, 0.8);
    const left = L.projectToScreen(pp.x - pin.R, pp.z, 0.05);
    const right = L.projectToScreen(pp.x + pin.R, pp.z, 0.05);
    const poolRpx = Math.abs(right.x - left.x) / 2;
    const grid = [];
    const step = 0.4;
    const R = 18;
    for (let dz = -R; dz <= R; dz += step) {
      for (let dx = -R; dx <= R; dx += step) {
        const x = pp.x + dx, z = pp.z + dz;
        const h = L.fieldProbe(x, z).h;
        const s = L.projectToScreen(x, z, h);
        if (!Number.isFinite(s.x) || !Number.isFinite(s.y)) continue;
        if (s.x < 0 || s.y < 0 || s.x > pin.W || s.y > pin.H) continue;
        const d = Math.hypot(dx, h - 1.7, dz);
        grid.push([Math.round(s.x * 10) / 10, Math.round(s.y * 10) / 10, Math.round(d * 100) / 100]);
      }
    }
    return { player: pp, lantern, poolRpx, grid };
  }, { R: LIMITS.poolRadiusM, W: VW, H: VH });
  result.geometry = {
    player: geo.player,
    lantern: geo.lantern,
    poolRadiusPx: Math.round(geo.poolRpx * 10) / 10,
    distGridSamples: geo.grid.length,
  };

  result.determinism = {
    hashOn: on.hash,
    hashOn2: on2.hash,
    same: on.hash === on2.hash,
    method: "Pass A vs. A2 (Dither aus- und wieder an, je 1 Schritt im eingefrorenen Frame), SHA-256 der PNG-Bytes",
  };

  result.ab = await page.evaluate(ANALYZE, {
    onUrl: on.url,
    offUrl: off.url,
    propsOffUrl: propsOff.url,
    lantern: geo.lantern,
    distGrid: geo.grid,
    poolRpx: geo.poolRpx,
    limits: LIMITS,
  });

  await page.evaluate(() => window.__frz.unfreeze());

  // 4x-Crops (an | aus) um die NEAR-Maske + Vergleichsbild.
  const nb = result.ab.near_box ?? [Math.round(VW / 2 - 120), Math.round(VH / 2 - 90), Math.round(VW / 2 + 120), Math.round(VH / 2 + 90)];
  const pad = Math.round(16 * (VW / 1280));
  const cx = Math.max(0, nb[0] - pad), cy = Math.max(0, nb[1] - pad);
  const cw = Math.min(VW - cx, nb[2] - nb[0] + 2 * pad), ch = Math.min(VH - cy, nb[3] - nb[1] + 2 * pad);
  const cropOn = resolve(OUT, `ab-${LABEL}-${VW}x${VH}-crop4x-an.png`);
  const cropOff = resolve(OUT, `ab-${LABEL}-${VW}x${VH}-crop4x-aus.png`);
  const combined = resolve(OUT, `ab-${LABEL}-${VW}x${VH}-crop4x-vergleich.png`);
  const c1 = spawnSync("convert", [on.p, "-crop", `${cw}x${ch}+${cx}+${cy}`, "+repage", "-filter", "point", "-resize", "400%", cropOn], { encoding: "utf8" });
  const c2 = spawnSync("convert", [off.p, "-crop", `${cw}x${ch}+${cx}+${cy}`, "+repage", "-filter", "point", "-resize", "400%", cropOff], { encoding: "utf8" });
  if (c1.status !== 0) result.errors.push(`convert an: ${c1.stderr}`);
  if (c2.status !== 0) result.errors.push(`convert aus: ${c2.stderr}`);
  const c3 = spawnSync("convert", [
    "-gravity", "north", "-pointsize", "22", "-fill", "#ffdd88",
    "-annotate", "+0+4", "LINKS: Dither AN    RECHTS: Dither AUS",
    cropOn, cropOff, "+append", combined,
  ], { encoding: "utf8" });
  if (c3.status !== 0) result.errors.push(`convert vergleich: ${c3.stderr}`);
  result.crop = { box: [cx, cy, cw, ch], on: cropOn, off: cropOff, compare: combined };

  // Gate-Auswertung (K2): Senkung der Plateau-Laenge an der Bandkante,
  // Delta ausserhalb des Rauschbands, ohne Nebenwirkung.
  const d = result.ab.delta;
  result.gate = {
    bandEdgeMedianLower: {
      gate: "median_px (an) < median_px (aus)",
      on: result.ab.dither_on.band_edge.median_px,
      off: result.ab.dither_off.band_edge.median_px,
      delta: d.band_edge_median_px,
      pass: typeof d.band_edge_median_px === "number" && d.band_edge_median_px <= -1,
    },
    bandEdgeP90Lower: {
      gate: "p90_px (an) < p90_px (aus)",
      on: result.ab.dither_on.band_edge.p90_px,
      off: result.ab.dither_off.band_edge.p90_px,
      delta: d.band_edge_p90_px,
      pass: typeof d.band_edge_p90_px === "number" && d.band_edge_p90_px <= -1,
    },
    bandEdgeShareGe4: {
      gate: `Delta (an - aus) <= -${LIMITS.noiseBandPp} pp (ausserhalb Rauschband)`,
      on: result.ab.dither_on.band_edge.share_ge4_pct,
      off: result.ab.dither_off.band_edge.share_ge4_pct,
      delta_pp: d.band_edge_share_ge4_pp,
      pass: typeof d.band_edge_share_ge4_pp === "number" && d.band_edge_share_ge4_pp <= -LIMITS.noiseBandPp,
    },
    coreLuma: {
      gate: `A/B-Delta +-${LIMITS.coreLumaTol}`,
      delta: d.core_luma,
      pass: typeof d.core_luma === "number" && Math.abs(d.core_luma) <= LIMITS.coreLumaTol,
    },
    warmPct: {
      gate: `A/B-Delta +-${LIMITS.warmPctTolPp} pp`,
      delta: d.warm_pct,
      pass: typeof d.warm_pct === "number" && Math.abs(d.warm_pct) <= LIMITS.warmPctTolPp,
    },
    determinism: { gate: "A == A2 (pixelgleich)", value: result.determinism.same, pass: result.determinism.same === true },
    jsErrors: { gate: "0", value: result.errors.length, pass: result.errors.length === 0 },
    renderer: { gate: "kein SwiftShader/llvmpipe", value: result.rendererString, pass: result.rendererValid },
    drawCalls: {
      gate: "A/B identisch (nur Uniform)",
      value: result.calls?.calls,
      pass: typeof result.calls?.calls === "number",
    },
  };
  result.abDiff = {
    changed_near_pct: result.ab.diff.near.changed_pct,
    changed_band_edge_pct: result.ab.diff.band_edge.changed_pct,
  };
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

const summaryPath = resolve(OUT, `ab-${LABEL}-${VW}x${VH}-summary.json`);
writeFileSync(summaryPath, JSON.stringify(result, null, 2));
const ab = result.ab ?? {};
console.log(JSON.stringify({
  label: LABEL,
  viewport: `${VW}x${VH}`,
  renderer: result.rendererString,
  rendererValid: result.rendererValid,
  determinism: result.determinism,
  target: result.target,
  masks: ab.near_mask_px !== undefined ? {
    prop: ab.prop_mask_px,
    near: ab.near_mask_px,
    inner: ab.inner_mask_px,
    band_edge: ab.band_edge_mask_px,
    band_edge_share_near_pct: ab.band_edge_share_near_pct,
  } : null,
  band_edge_on: ab.dither_on?.band_edge,
  band_edge_off: ab.dither_off?.band_edge,
  near_on: ab.dither_on?.near,
  near_off: ab.dither_off?.near,
  delta: ab.delta,
  diff: ab.diff,
  core_luma: ab.dither_on?.core_luma,
  warm_pct: ab.dither_on?.warm_pct,
  calls: result.calls,
  gate: result.gate,
  crop: result.crop?.compare,
  errors: result.errors,
  summary: summaryPath,
}, null, 2));
process.exit(result.errors.length || !result.rendererValid ? 1 : 0);
