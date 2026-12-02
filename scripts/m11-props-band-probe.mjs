#!/usr/bin/env node
/**
 * m11-props-band-probe.mjs — Lane m11-render3d-props-band-dither (K0 vorher / K2 nachher).
 *
 * Messauftrag (offener Punkt 2 der Lane m11-render3d-laternenpool-kontur):
 * `materials.ts` (`applyToonBands`, Props) hat DIESELBE harte Bandschwelle wie
 * der Pool vor dem Dither-Fix — an nahen Requisiten liest sie als 4-8-px-Plateau
 * mit 1-px-Sprung.
 *
 * Methode (deterministisch, echter Spiel-Entry, EINGEFRORENER Frame):
 *  - `?res=host&mock=1` (deterministische Mock-Welt, Seed 1337). Pose wird aus
 *    `__lf3dProps.status.instances` gewaehlt (Suche: Pose mit den meisten
 *    SOLIDEN Requisiten <= 4,8 m im Blickfeld; Leuchtpilz-/Glow-Rezepte zaehlen
 *    nur halb — sonst misst man Emissive statt Toon-Baender). Kamera "game",
 *    Held versteckt.
 *  - Frame-Freeze (rAF-Queue, konstante rAF-Zeit → dt = 0): je Zustandswechsel
 *    GENAU ein Frame. "Derselbe Frame zweimal gerendert" ist damit pixelgleich
 *    pruefbar (SHA-256 der PNG-Bytes).
 *  - Prop-Maske = Pixel, die sich aendern, wenn die Prop-Instanzen aus gehen
 *    (`__lf3dProps.group`, Instanz-count 0) — KEINE Warm-/Farbmaske.
 *  - Distanz-Map: Boden-Stichproben (0,4-m-Gitter bis 18 m) werden mit
 *    `projectToScreen` in den Screen gesplattet; jedes Prop-Pixel erbt die
 *    Distanz seiner Bodenzeile. Klassen: NEAR <= 5,0 m (Band aktiv, Laterne
 *    5,4 m), FAR 8-16 m (Band 0, Kontrolle "kein Dither fern").
 *  - Messgroesse `stairs` (Briefing): Stufentiefe der Band-ISOLINIE. Je
 *    Zeile/Spalte wird innerhalb der NEAR-Prop-Maske der staerkste Luma-Sprung
 *    (>= 8) gesucht (der Band-Rand); bleibt seine Position ueber Folgezeilen
 *    gleich (|dp| <= 0,5 px), ist das ein 1-px-Sprung mit Plateau-Laenge = Lauf
 *    in px. Harte Bandschwelle → 4-8-px-Plateaus; Dither → 1-2 px.
 *    Diagnose (nicht Gate): Luma-Plateaus (TOL 2) entlang 180 Radialstrahlen.
 *  - Kontrollwerte Bodenpool (Briefing): Kern-Luma (9x9 am Laternenpunkt),
 *    warm_pct (Luma >= 102 UND R > B, Raster 2 px), Ringstufen (16 Luma-Bins
 *    mit >= 2 % Anteil in der Pool-Scheibe), value_steps im Frame.
 *  - Kosten: Draw-Calls/Tris/Texturen aus `__lf3d.info`.
 *
 * GRENZEN (VOR der ersten Messung fixiert, Briefing):
 *   stairs.share_ge4_pct <= 1,5 %   (Ist ~2,8-8 %)
 *   stairs.median_px     <= 2
 *   Kern-Luma +-3, warm_pct +-1 pp, Draw-Calls +0, 0 JS-Fehler,
 *   Renderer Mesa/ANGLE (SwiftShader/llvmpipe = ungueltig).
 *
 * KEINE FPS-/Zeitmessung → ohne flock.
 * Aufruf:
 *   node scripts/m11-props-band-probe.mjs --label vorher  --vw 1280 --vh 720
 *   node scripts/m11-props-band-probe.mjs --label nachher --vw 1280 --vh 720 \
 *        --compare ~/games/.evidence/m11-render3d-props-band-dither/propsband-vorher-1280x720-summary.json
 * Belege: ~/games/.evidence/m11-render3d-props-band-dither/ (kein Deliverable).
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

const LABEL = arg("label", "vorher");
const VW = Number(arg("vw", "1280"));
const VH = Number(arg("vh", "720"));
const COMPARE = arg("compare", null);
const REPO = resolve(new URL("..", import.meta.url).pathname);
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-props-band-dither");
const OUT = resolve(arg("out", EVIDENCE));
const PORT = 6730 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}`;

/** Vor der Messung fixierte Grenzen (Briefing K0/K2). */
const LIMITS = {
  stairsShareGe4MaxPct: 1.5,
  stairsMedianMaxPx: 2,
  coreLumaTol: 3,
  warmPctTolPp: 1.0,
  callsDeltaMax: 0,
  plateauTol: 2,
  poolRadiusM: 5.4,
  nearMaxM: 5.0,
  farMinM: 8.0,
  farMaxM: 16.0,
  diffThr: 9,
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

/** In-Page-Analyse: Prop-Maske aus ref vs. props-aus, Distanz-Map, Radialprofil. */
const ANALYZE = async ({ refUrl, offUrl, lantern, distGrid, nearMax, farMin, farMax, poolRpx }) => {
  const load = (u) => new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = u;
  });
  const [ia, ib] = await Promise.all([load(refUrl), load(offUrl)]);
  const W = ia.width, H = ia.height;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(ia, 0, 0);
  const A = ctx.getImageData(0, 0, W, H).data;
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(ib, 0, 0);
  const B = ctx.getImageData(0, 0, W, H).data;

  const N = W * H;
  const L = new Float32Array(N);
  const rawMask = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    const i = p * 4;
    L[p] = 0.299 * A[i] + 0.587 * A[i + 1] + 0.114 * A[i + 2];
    const d = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]);
    rawMask[p] = d > 9 ? 1 : 0;
  }
  // 3x3-Closing (dilate + erode): Texture-/Glow-Loecher in der Maske schliessen.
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
  const mask = new Uint8Array(N);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      if (!dil[p]) continue;
      let all = 1;
      for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1; dx++) if (!dil[p + dy * W + dx]) { all = 0; break; }
      mask[p] = all;
    }
  }

  // --- Distanz-Map: Bodenstichproben splatten (3x3-Nachbarschaft auffuellen)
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

  /** Plateau-Laengen (greedy, |L - L_start| <= tol) je Segment. */
  const plateauRuns = (seg, tol, out) => {
    let i = 0;
    while (i < seg.length) {
      let j = i;
      while (j + 1 < seg.length && Math.abs(seg[j + 1] - seg[i]) <= tol) j++;
      const len = j - i + 1;
      if (len >= 2) out.push(len);
      i = j + 1;
    }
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

  // --- Klassen-Map (1 = NEAR <= 5,0 m, 2 = FAR 8-16 m) ---------------------
  const cls = new Uint8Array(N);
  let nearPx = 0, farPx = 0, unclassifiedPx = 0;
  let nx0 = W, ny0 = H, nx1 = -1, ny1 = -1;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      if (!mask[p]) continue;
      const d = distAt(x, y);
      if (d < 0) { unclassifiedPx++; continue; }
      if (d <= nearMax) {
        cls[p] = 1; nearPx++;
        if (x < nx0) nx0 = x; if (y < ny0) ny0 = y; if (x > nx1) nx1 = x; if (y > ny1) ny1 = y;
      } else if (d >= farMin && d <= farMax) { cls[p] = 2; farPx++; }
    }
  }

  // --- Messgroesse `stairs`: Stufentiefe der Band-ISOLINIE ------------------
  // Definition (Pool-Metrik der Vorgaenger-Lane, hier auf Luma-Gradienten in
  // der Prop-Maske statt auf der Warm-Maske): je Zeile/Spalte wird INNERHALB
  // der Klasse der staerkste Luma-Sprung (>= MINSTEP) gesucht — das ist der
  // Band-Rand. Bleibt seine Position ueber Folgezeilen/-spalten gleich
  // (|dp| <= 0,5 px), ist das ein 1-px-Sprung mit Plateau-LAENGE = Lauf in px.
  // Harte Bandschwelle: 4-8-px-Plateaus; Dither wechselt die Position staendig
  // → Lauf bricht auf 1-2 px.
  const MINSTEP = 8;
  const contourRuns = (clazz) => {
    const edges = [];
    for (let y = 1; y < H - 1; y++) {
      let best = null;
      for (let x = 1; x < W - 2; x++) {
        const p = y * W + x;
        if (cls[p] !== clazz || cls[p + 1] !== clazz) continue;
        const g = Math.abs(L[p + 1] - L[p]);
        if (g >= MINSTEP && (!best || g > best.g)) best = { t: y, p: x + 0.5, g };
      }
      if (best) edges.push(best);
    }
    const runs = [];
    let len = 0, prev = null;
    const close = () => { if (len >= 1) runs.push(len); len = 0; };
    for (const e of edges) {
      if (prev && e.t === prev.t + 1 && Math.abs(e.p - prev.p) <= 0.5) len++;
      else { close(); len = 1; }
      prev = e;
    }
    close();
    const colEdges = [];
    for (let x = 1; x < W - 1; x++) {
      let best = null;
      for (let y = 1; y < H - 2; y++) {
        const p = y * W + x;
        if (cls[p] !== clazz || cls[p + W] !== clazz) continue;
        const g = Math.abs(L[p + W] - L[p]);
        if (g >= MINSTEP && (!best || g > best.g)) best = { t: x, p: y + 0.5, g };
      }
      if (best) colEdges.push(best);
    }
    let clen = 0;
    prev = null;
    for (const e of colEdges) {
      if (prev && e.t === prev.t + 1 && Math.abs(e.p - prev.p) <= 0.5) clen++;
      else { if (clen >= 1) runs.push(clen); clen = 1; }
      prev = e;
    }
    if (clen >= 1) runs.push(clen);
    return runs;
  };
  const nearRuns = contourRuns(1);
  const farRuns = contourRuns(2);

  // --- Diagnose: Luma-Plateaus entlang RADIALPROFIL (alte Definition) ------
  const nearRunsTol1 = [];
  const rays = 180;
  const Rmax = Math.round(poolRpx * 0.96);
  for (let k = 0; k < rays; k++) {
    const th = (k / rays) * Math.PI * 2;
    const dx = Math.cos(th), dy = Math.sin(th);
    let seg = [];
    const flush = () => { if (seg.length >= 6) plateauRuns(seg, 2, nearRunsTol1); seg = []; };
    let gap = 0;
    for (let t = 3; t <= Rmax; t++) {
      const x = Math.round(lantern.x + dx * t), y = Math.round(lantern.y + dy * t);
      if (x < 0 || y < 0 || x >= W || y >= H) { flush(); continue; }
      const p = y * W + x;
      if (!mask[p]) { if (++gap > 2) flush(); continue; }
      gap = 0;
      if (cls[p] === 1) seg.push(L[p]);
      else flush();
    }
    flush();
  }

  // --- Kontrollwerte Bodenpool ---------------------------------------------
  let coreL = 0, coreN = 0;
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
    const xx = Math.round(lantern.x + x), yy = Math.round(lantern.y + y);
    if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
    coreL += L[yy * W + xx]; coreN++;
  }
  const coreLuma = coreN ? coreL / coreN : null;

  let warm = 0, warmN = 0;
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      const l = 0.299 * A[i] + 0.587 * A[i + 1] + 0.114 * A[i + 2];
      if (l >= 102 && A[i] > A[i + 2]) warm++;
      warmN++;
    }
  }

  /** 16 Luma-Bins >= 2 % Anteil — im Frame und in der Pool-Scheibe. */
  const binsOf = (sel) => {
    const bins = new Array(16).fill(0); let n = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!sel(x, y)) continue;
      const l = L[y * W + x];
      bins[Math.min(15, Math.max(0, Math.floor(l / 16)))]++; n++;
    }
    return n ? bins.filter((c) => c / n >= 0.02).length : null;
  };
  const valueSteps = binsOf(() => true);
  const ringSteps = binsOf((x, y) => ((x - lantern.x) ** 2 + (y - lantern.y) ** 2) <= poolRpx * poolRpx);

  let maskPx = 0;
  for (let p = 0; p < N; p++) if (mask[p]) maskPx++;

  return {
    size: [W, H],
    mask_px: maskPx,
    near_mask_px: nearPx,
    far_mask_px: farPx,
    unclassified_mask_px: unclassifiedPx,
    near_box: nx1 >= 0 ? [nx0, ny0, nx1, ny1] : null,
    stairs: stats(nearRuns),
    stairs_far: stats(farRuns),
    stairs_plateau_ray: stats(nearRunsTol1),
    core_luma: coreLuma === null ? null : Math.round(coreLuma * 100) / 100,
    warm_pct: Math.round((1000 * warm) / warmN) / 10,
    ring_steps: ringSteps,
    value_steps: valueSteps,
    pool_radius_px: poolRpx,
  };
};

const result = {
  lane: "m11-render3d-props-band-dither",
  script: "scripts/m11-props-band-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  viewport: [VW, VH],
  limits: LIMITS,
  paths: {
    frame: "?res=host&mock=1 (deterministische Mock-Welt, Seed 1337), Frame eingefroren (rAF-Queue, dt=0)",
    camera: "sight.setCamera('game'), Held versteckt, Lichtbaender aktiv (Default-Pfad inkl. Post/LUT)",
    mask: "Prop-Maske = Pixel-Diff ref vs. __lf3dProps.group aus (Diff-Summe > 9), 3x3-Closing",
    stairs: "Stufentiefe der Band-Isolinie: staerkster Luma-Sprung (>= 8) je Zeile/Spalte in der NEAR-Prop-Maske; Lauf gleicher Position = Plateau-px",
  },
  rendererString: null,
  rendererValid: false,
  determinism: null,
  pose: null,
  target: null,
  calls: null,
  runs: {},
  errors: [],
  gate: null,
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

  // Pose-Suche: Position, die die meisten SOLIDEN Requisiten <= 4,8 m ins
  // Blickfeld stellt (Leucht-/Glow-Rezepte zaehlen halb). Deterministisch.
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

  // Frame-Freeze (Muster m11-rim-kosmetik-/props-rim-fix-probe): rAF-Queue
  // halten, je Zustandswechsel GENAU ein Frame, rAF-Zeit konstant → dt = 0.
  await page.evaluate(() => {
    const orig = window.requestAnimationFrame.bind(window);
    let on = false;
    let queue = [];
    let frozenT = 0;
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

  const snap = async (file) => {
    const p = resolve(OUT, file);
    await page.screenshot({ path: p });
    const buf = readFileSync(p);
    return { p, url: `data:image/png;base64,${buf.toString("base64")}`, hash: sha(buf) };
  };

  const ref = await snap(`propsband-${LABEL}-${VW}x${VH}-ref.png`);
  const ref2 = await snap(`propsband-${LABEL}-${VW}x${VH}-ref2.png`);

  const setPropsVisible = (on) => page.evaluate((o) => {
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
  }, on);

  await setPropsVisible(false);
  await page.evaluate(() => window.__frz.step(1));
  const off = await snap(`propsband-${LABEL}-${VW}x${VH}-propsaus.png`);
  await setPropsVisible(true);
  await page.evaluate(() => window.__frz.step(1));

  result.calls = await page.evaluate(() => ({
    calls: window.__lf3d.info.render.calls,
    triangles: window.__lf3d.info.render.triangles,
    textures: window.__lf3d.info.memory.textures,
  }));

  // Geometrie: Laternenpunkt, Pool-Radius in px, Boden-Distanz-Gitter.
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
    hashRef: ref.hash,
    hashRef2: ref2.hash,
    same: ref.hash === ref2.hash,
    method: "2x Schritt(1) im eingefrorenen Frame (dt=0), SHA-256 der PNG-Bytes",
  };

  const analysis = await page.evaluate(ANALYZE, {
    refUrl: ref.url,
    offUrl: off.url,
    lantern: geo.lantern,
    distGrid: geo.grid,
    nearMax: LIMITS.nearMaxM,
    farMin: LIMITS.farMinM,
    farMax: LIMITS.farMaxM,
    poolRpx: geo.poolRpx,
  });
  result.runs.frame = analysis;

  await page.evaluate(() => window.__frz.unfreeze());

  // 4x-Nearest-Crop um die NEAR-Maske (Sichtbeleg K3).
  const nb = analysis.near_box ?? [Math.round(VW / 2 - 120), Math.round(VH / 2 - 90), Math.round(VW / 2 + 120), Math.round(VH / 2 + 90)];
  const pad = Math.round(16 * (VW / 1280));
  const cx = Math.max(0, nb[0] - pad), cy = Math.max(0, nb[1] - pad);
  const cw = Math.min(VW - cx, nb[2] - nb[0] + 2 * pad), ch = Math.min(VH - cy, nb[3] - nb[1] + 2 * pad);
  const cropFile = resolve(OUT, `propsband-${LABEL}-${VW}x${VH}-crop4x.png`);
  const conv = spawnSync("convert", [
    ref.p, "-crop", `${cw}x${ch}+${cx}+${cy}`, "+repage",
    "-filter", "point", "-resize", "400%", cropFile,
  ], { encoding: "utf8" });
  if (conv.status !== 0) result.errors.push(`convert: ${conv.stderr}`);
  result.crop = { box: [cx, cy, cw, ch], file: cropFile };
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

// Gate-Auswertung: gegen VORHER-JSON (gleicher Lauf) wenn angegeben.
if (COMPARE) {
  try {
    const before = JSON.parse(readFileSync(resolve(COMPARE), "utf8"));
    const now = result.runs.frame ?? {};
    const was = before.runs?.frame ?? {};
    const d = (k) => (typeof now[k] === "number" && typeof was[k] === "number" ? Math.round((now[k] - was[k]) * 100) / 100 : null);
    result.compare = {
      from: resolve(COMPARE),
      before: {
        stairs: was.stairs, core_luma: was.core_luma, warm_pct: was.warm_pct,
        ring_steps: was.ring_steps, calls: before.calls?.calls,
      },
      after: {
        stairs: now.stairs, core_luma: now.core_luma, warm_pct: now.warm_pct,
        ring_steps: now.ring_steps, calls: result.calls?.calls,
      },
      delta: {
        stairs_median_px: typeof now.stairs?.median_px === "number" && typeof was.stairs?.median_px === "number" ? now.stairs.median_px - was.stairs.median_px : null,
        stairs_share_ge4_pct: Math.round(((now.stairs?.share_ge4_pct ?? 0) - (was.stairs?.share_ge4_pct ?? 0)) * 10) / 10,
        core_luma: d("core_luma"),
        warm_pct: d("warm_pct"),
        ring_steps: d("ring_steps"),
        calls: typeof result.calls?.calls === "number" && typeof before.calls?.calls === "number" ? result.calls.calls - before.calls.calls : null,
      },
    };
    const LL = LIMITS;
    const c = result.compare.delta;
    result.gate = {
      stairsShareGe4: { gate: `<= ${LL.stairsShareGe4MaxPct} %`, value: now.stairs?.share_ge4_pct,
        pass: typeof now.stairs?.share_ge4_pct === "number" && now.stairs.share_ge4_pct <= LL.stairsShareGe4MaxPct },
      stairsMedian: { gate: `<= ${LL.stairsMedianMaxPx} px`, value: now.stairs?.median_px,
        pass: typeof now.stairs?.median_px === "number" && now.stairs.median_px <= LL.stairsMedianMaxPx },
      coreLuma: { gate: `+-${LL.coreLumaTol}`, delta: c.core_luma, pass: Math.abs(c.core_luma ?? 99) <= LL.coreLumaTol },
      warmPct: { gate: `+-${LL.warmPctTolPp} pp`, delta: c.warm_pct, pass: Math.abs(c.warm_pct ?? 99) <= LL.warmPctTolPp },
      drawCalls: { gate: `+${LL.callsDeltaMax}`, delta: c.calls, pass: (c.calls ?? 99) <= LL.callsDeltaMax },
      jsErrors: { gate: "0", value: result.errors.length, pass: result.errors.length === 0 },
      renderer: { value: result.rendererString, pass: result.rendererValid },
      determinism: { value: result.determinism?.same, pass: result.determinism?.same === true },
    };
    result.compare.pass = Object.values(result.gate).every((g) => g.pass === true);
  } catch (err) {
    result.errors.push(`compare: ${err}`);
  }
}

const summaryPath = resolve(OUT, `propsband-${LABEL}-${VW}x${VH}-summary.json`);
writeFileSync(summaryPath, JSON.stringify(result, null, 2));
const f = result.runs.frame ?? {};
console.log(JSON.stringify({
  label: LABEL,
  viewport: `${VW}x${VH}`,
  renderer: result.rendererString,
  rendererValid: result.rendererValid,
  determinism: result.determinism,
  target: result.target,
  geometry: result.geometry,
  stairs: f.stairs,
  stairs_far: f.stairs_far,
  stairs_plateau_ray: f.stairs_plateau_ray,
  near_mask_px: f.near_mask_px,
  far_mask_px: f.far_mask_px,
  near_box: f.near_box,
  core_luma: f.core_luma,
  warm_pct: f.warm_pct,
  ring_steps: f.ring_steps,
  value_steps: f.value_steps,
  mask_px: f.mask_px,
  calls: result.calls,
  crop: result.crop?.file,
  gate: result.gate,
  errors: result.errors,
  summary: summaryPath,
}, null, 2));
process.exit(result.errors.length || !result.rendererValid ? 1 : 0);
