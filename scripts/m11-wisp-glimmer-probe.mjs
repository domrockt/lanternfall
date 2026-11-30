/**
 * m11-wisp-glimmer-probe.mjs — Lane m11-render3d-wisp-glimmer-dither (K1/K2/K4).
 *
 * Belegt die beiden offenen AD-Punkte der Wisp-Kette an details.ts:
 *  (1) „Glimmernd" (Recheck-Muss 2a, AD-bereits bestätigt) als BEWEGTBILD:
 *      Puls-Frame-Sequenz (2.75-s-Fenster, 12 Frames @ 0.25 s → GIF delay
 *      250 ms ≈ 3 s) an 2 Nah-Ankern + 1 Mitteldistanz-Anker. ALLE drei auf
 *      der welt-festen ground-Kamera (CAM_SETUP.ground) — der closeup folgt
 *      in ?sim=bind dem Sim-Spieler (sightCloseupAnchor = sim.playerX/Z) und
 *      der Look-at-Hook greift die ERSTE Prop-Instanz (2.7–4.0 m neben dem
 *      details-Anker, drift-clamp-Befund) — beides framtd die Anker nicht.
 *      Wisp-Anker = deterministic Wahl: nah1/nah2 = nächstgelegene gematchte
 *      Blobs zur Kamera (≥ 1 m Abstand zueinander), mid = nächst an 14 m im
 *      Band [10, 25] m. Puls-Metrik: Leuchtpunkt-Luma (Mittel über die türkis-
 *      Maske des Frames) Min/Max je Fenster + Kern-Luma (90. Perzentil —
 *      gepinnt KONSTANT, tuerkis-dichte K3: „KEINE Puls-Dimnung im Kern";
 *      der Glimmer-Träger ist Halo/Band).
 *  (2) wisp-form-details OP 2 + 3:
 *      OP 2 Dither-Ring-Konsistenz mittlere Distanz — Rendermessung: türkis-
 *      Blobs im ground-Frame werden per Projektion den Wisp-Instanzen zuge-
 *      ordnet; kernRatio = Centro-Luma / Max-Luma je Blob. WICHTIG: der Hash-
 *      Stipple-Ring trennt die türkis-Maske in Kern-Blob + Ring-Annulus-Blob
 *      — ein hohler Annulus MIT Kern-Blob in der Mitte ist KEINE kernlose
 *      Blase, sondern der gepinnte Dither-Ring (Ring+Kern-Paar). Kernlos =
 *      hohler Blob OHNE hellen Partner (kernRatio < 0.5, kein Partner-Blob
 *      maxLuma ≥ 150 innerhalb 1.2× Außenradius), plus statisches Mip-Profil
 *      des WISP-Sprites (Kern-Alpha ≥ 191, Pin wisp-nahband K2).
 *      WISP_BAND_ALPHA 0.5 + Hash-Stipple ERHALT (Pins).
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
 *   G2 ring-kern   keine kernlose Blase (Paar-Definition oben) UND Mip-Kern-
 *                  Alpha ≥ 191 bis zur tiefsten Stufe
 *   G3 halo-bound  0 freie Halo-Unterkanten (Toleranz 0.01 m)
 *   G4 renderer    kein SwiftShader/llvmpipe, 0 JS-Fehler
 * Puls schwach (< 0.15): Stärkung AM PULS (Amplitude/Perioden-Pins in
 * WISP_VERT + wispGlow-Spiegel), Basis-Band bitgleich.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-wisp-glimmer-dither/ (kein Deliverable);
 * GIFs/Abnahme-Shots (--gifdir) zusätzlich nach shots/abnahme/ (nur nachher).
 *
 * Ausführen: npx tsx scripts/m11-wisp-glimmer-probe.mjs --tag=vorher
 *            (npm run build vorher, für Teil B; Entry ?sim=bind wie die
 *            Vorgänger-Proben wisp-form/nahband — mock=1 rendert die Nacht
 *            dunkler und öffnet das Level-up-Panel über dem Wasser-Cluster)
 */
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const argv = process.argv;
  const i = argv.indexOf(`--${name}`);
  if (i >= 0 && i + 1 < argv.length && !argv[i + 1].startsWith("--")) return argv[i + 1];
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.split("=").slice(1).join("=") : fallback;
}

const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-wisp-glimmer-dither")));
const GIFDIR = arg("gifdir", null); // z. B. shots/abnahme (nur Abnahme-Tag)
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNTE Definitionen ---------------------------------------------
const PINNED = {
  anchorRadiusM: 1.0, // Gebindungs-Radius Ruinen-Anker (drift-clamp-Pin, Referenz)
  window: { frames: 12, stepS: 0.25, note: "2.75 s Fenster → GIF delay 250 ms ≈ 3 s" },
  nah: { count: 2, minDistM: 10, minSepPx: 40, note: "nächstgelegene gematchte Blobs zur ground-Kamera" },
  midDistBandM: [10, 25], // Mid-Anker: nächst an 14 m im Band
  pulseGateRelSwing: 0.15,
  kernRatioMin: 0.5, // darunter kernlos (OP 2) — wisp-zentriert, s. wispKern
  wispKern: { centerPx: 9, cropPx: 31, minSpritePx: 8, isolatePx: 30, haloReadableMin: 100, note: "kernlos = sichtbarer Halo (haloMax ≥ 100) mit Zentrum < 0.5·Halo-Max; haloMax < 100 = verdeckt/zu dunkel (Vordergrund-Prop, nicht kernlos); nur isolierte Wisps (kein Nachbar-Zentrum ≤ 30 px)" },
  blobMinPx: 4,
  mipKernAlphaMin: 191, // 0.75·255 (Pin wisp-nahband K2, WISP_MIP_ACCENT_LEVELS 6)
  haloFreeTolM: 0.01, // OP 3: frei = Halo-Unterkante > 0.01 m über Grund
  haloScan: { tMaxS: 120, stepS: 0.5, note: "241 Samples (Muster drift-clamp)" },
  haloRadiusFactor: 0.4375, // Alpha-0-Kante 56/64
  groundCam: { eye: [40.3, 3.2, 49.9], target: [52.8, 0.6, 57.6], fov: 26 }, // CAM_SETUP.ground
  crop: { w: 480, h: 360, zoom: 2 }, // Frames je Anker (2x nearest → GIF)
  teal: { hueDeg: [165, 200], satMin: 0.25, valMin: 50 }, // gepinnt (wisp-form K1)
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

  // Referenz: gebundene Wisps je Ruinen-Anker (Recheck-Anker, drift-clamp-Pin).
  const anchorSets = {};
  for (const an of anchors) {
    const bound = [];
    for (let i = 0; i < wisps.length; i++) {
      if (d2(data[i * 8], data[i * 8 + 2], an.x, an.y) <= PINNED.anchorRadiusM ** 2) bound.push(i);
    }
    anchorSets[an.typeId] = { anchor: { x: an.x, y: an.y }, bound: bound.length };
  }

  // Puls-Fenster JE Wisp (deterministisch): bestes 2.75-s-Fenster nach Swing
  // von wispGlow — Teil B wählt daraus die Anker-Fenster.
  const bestPerWisp = [];
  for (let i = 0; i < wisps.length; i++) {
    const ph = data[i * 8 + 7];
    let best = null;
    for (let s = 0; s + 2.75 <= 60; s += 0.05) {
      let mn = Infinity, mx = -Infinity;
      for (let f = 0; f < PINNED.window.frames; f++) {
        const v = det.wispGlow(s + f * PINNED.window.stepS, ph);
        mn = Math.min(mn, v); mx = Math.max(mx, v);
      }
      if (!best || mx - mn > best.swing) best = { start: Math.round(s * 100) / 100, glowMin: mn, glowMax: mx, swing: mx - mn };
    }
    bestPerWisp.push(best);
  }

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
    ruinAnchors: anchorSets,
    bestPerWisp,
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
  anchors: {}, // nah1/nah2/mid → Sequenz + Metriken
  ring: null, // OP 2 Blob-Messung
  frames: [],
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
    await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
    await page.waitForFunction(() => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"), { timeout: 20000 });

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
    const settle = (frames = 30) => page.evaluate((f) => new Promise((res) => {
      let n = 0;
      const tick = () => { if (++n < f) requestAnimationFrame(tick); else res(n); };
      requestAnimationFrame(tick);
    }), frames);

    B.tSecAtStart = await tSecNow();

    // Ground-Kamera (welt-fest) — ALLE Anker + OP-2-Blobs in einem Frame.
    await page.evaluate((res) => {
      window.__lf3d.setResolution(res[0], res[1]);
      window.__lf3d.sight.setCamera("ground");
    }, [VW, VH]);
    await settle();
    const tMid = await tSecNow();
    const groundShot = resolve(OUT, `wisp-glimmer-${TAG}-ground.png`);
    await page.screenshot({ path: groundShot });
    const groundUrl = `data:image/png;base64,${readFileSync(groundShot).toString("base64")}`;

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

    // Blob-Erkennung im ground-Frame (Browser): türkis-Maske + CCL.
    const blobs = await page.evaluate(async (a) => {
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
      const out = [];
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
      // CCL (4-connectivity, iterativer Stapel).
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
        // Centro-Luma: Mittel über 3×3 am Schwerpunkt (hohler Annulus → deutlich < max).
        let cl = 0, cn = 0;
        for (let dy2 = -1; dy2 <= 1; dy2++) for (let dx2 = -1; dx2 <= 1; dx2++) {
          const nx = Math.round(cx) + dx2, ny = Math.round(cy) + dy2;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          cl += luma[ny * w + nx]; cn++;
        }
        out.push({ id, px: pixels.length, cx: Number(cx.toFixed(1)), cy: Number(cy.toFixed(1)), maxLuma: Number(maxL.toFixed(1)), centerLuma: Number((cl / cn).toFixed(1)), kernRatio: Number((cl / cn / maxL).toFixed(3)), radiusPx: Number(Math.sqrt(pixels.length / Math.PI).toFixed(1)) });
      }
      return out;
    }, { dataUrl: groundUrl, blobMinPx: PINNED.blobMinPx });

    // Wisp-Screen-Positionen aus der Quelle (tsx, Node): Basis + Drift·k bei tMid.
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
    const project = (i, t) => {
      const dr = det.wispDrift(t, data2[i * 8 + 7]);
      const px = data2[i * 8] + dr[0] * data2[i * 8 + 6];
      const py = data2[i * 8 + 1] + data2[i * 8 + 4] + dr[1] * data2[i * 8 + 6] + data2[i * 8 + 3] / 2;
      const pz = data2[i * 8 + 2] + dr[2] * data2[i * 8 + 6];
      const d = [px - ex, py - ey, pz - ez];
      const vz = d[0] * zAxis[0] + d[1] * zAxis[1] + d[2] * zAxis[2];
      if (vz >= -0.5) return null;
      const vx = d[0] * xAxis[0] + d[1] * xAxis[1] + d[2] * xAxis[2];
      const vy = d[0] * yAxis[0] + d[1] * yAxis[1] + d[2] * yAxis[2];
      return {
        i, sx: ((vx / -vz) / (tanF * aspect) + 1) / 2 * VW,
        sy: (1 - (vy / -vz) / tanF) / 2 * VH,
        distM: Math.hypot(px - ex, py - ey, pz - ez),
        scale: data2[i * 8 + 3],
      };
    };
    const projected = [];
    for (let i = 0; i < wisps2.length; i++) {
      const p = project(i, tMid);
      if (p) projected.push(p);
    }
    // Blob ↔ Wisp-Match (nächster projizierter Wisp, ≤ 20 px) — Referenz für
    // die Anker-Wahl (solide Kern-Blobs).
    const matches = [];
    for (const b of blobs) {
      let best = null, bd = 20;
      for (const p of projected) {
        const d = Math.hypot(p.sx - b.cx, p.sy - b.cy);
        if (d < bd) { bd = d; best = p; }
      }
      if (best) matches.push({ ...b, wispIdx: best.i, distM: Number(best.distM.toFixed(2)), spritePx: Number((best.scale * VH / (2 * best.distM * tanF)).toFixed(1)), matchPx: Number(bd.toFixed(1)) });
    }
    matches.sort((a, b) => a.distM - b.distM);

    // OP 2 — WISP-ZENTRIERTE Kern-Messung (robust gegen Stipple-Ring-Split und
    // überlappende Halo-Paare, die Blob-CCL nicht trennen kann): je projiziertem
    // Wisp maxLuma im 9×9-Zentrum gegen Halo-Max im 31×31-Umfeld; kernlos nur
    // isolierte Wisps (kein Nachbar-Zentrum ≤ 30 px).
    const WK = PINNED.wispKern;
    const wispKern = await page.evaluate(async (a) => {
      const img = new Image(); img.src = a.dataUrl; await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, img.width, img.height);
      const w = img.width, h = img.height;
      const luma = (x, y) => {
        const i = (y * w + x) * 4;
        return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      };
      return a.points.map((p) => {
        const cx = Math.round(p.sx), cy = Math.round(p.sy);
        if (cx < a.half || cy < a.half || cx >= w - a.half || cy >= h - a.half) return { i: p.i, distM: p.distM, spritePx: p.spritePx, onScreen: false };
        let coreMax = 0, haloMax = 0;
        for (let dy = -a.half; dy <= a.half; dy++) for (let dx = -a.half; dx <= a.half; dx++) {
          const l = luma(cx + dx, cy + dy);
          const inCenter = Math.abs(dx) <= a.cHalf && Math.abs(dy) <= a.cHalf;
          if (inCenter) coreMax = Math.max(coreMax, l);
          else haloMax = Math.max(haloMax, l);
        }
        const isolated = a.points.every((q) => q.i === p.i || Math.hypot(q.sx - p.sx, q.sy - p.sy) > a.isolatePx);
        return {
          i: p.i, distM: p.distM, spritePx: p.spritePx, isolated,
          coreMax: Number(coreMax.toFixed(1)), haloMax: Number(haloMax.toFixed(1)),
          kernRatio: haloMax > 0 ? Number((coreMax / haloMax).toFixed(3)) : 1,
        };
      });
    }, {
      dataUrl: groundUrl, points: projected.map((p) => ({ i: p.i, sx: p.sx, sy: p.sy, distM: Number(p.distM.toFixed(2)), spritePx: Number((p.scale * VH / (2 * p.distM * tanF)).toFixed(1)) })),
      half: (WK.cropPx - 1) / 2, cHalf: (WK.centerPx - 1) / 2, isolatePx: WK.isolatePx,
    });
    const kernCandidates = wispKern.filter((k) => k.onScreen !== false && k.spritePx >= WK.minSpritePx && k.distM <= PINNED.midDistBandM[1]);
    const kernlos = kernCandidates.filter((k) => k.isolated && k.haloMax >= WK.haloReadableMin && k.kernRatio < PINNED.kernRatioMin);
    const occluded = kernCandidates.filter((k) => k.isolated && k.haloMax < WK.haloReadableMin);
    const byWisp = {};
    for (const m of matches) byWisp[m.wispIdx] = m;

    // Anker-Wahl (deterministisch): nah1/nah2 nächste solide Blobs (≥ minSepPx
    // auseinander), mid = nächst an 14 m im Band. Kern muss solide sein
    // (kernRatio ≥ 0.5) — ein Ring-Annulus-Blob ist kein Anker.
    const solid = matches.filter((m) => m.kernRatio >= PINNED.kernRatioMin);
    const nah = [];
    for (const m of solid) {
      if (m.distM < PINNED.nah.minDistM && nah.every((n) => Math.hypot(n.cx - m.cx, n.cy - m.cy) > PINNED.nah.minSepPx)) nah.push(m);
      if (nah.length >= PINNED.nah.count) break;
    }
    const mid = solid.filter((m) => m.distM >= PINNED.midDistBandM[0] && m.distM <= PINNED.midDistBandM[1])
      .sort((a, b) => Math.abs(a.distM - 14) - Math.abs(b.distM - 14))[0] ?? null;
    if (nah.length < PINNED.nah.count || !mid) {
      result.errors.push(`Anker-Wahl unvollständig: nah ${nah.length}/${PINNED.nah.count}, mid ${mid ? "ok" : "fehlt"}`);
    }

    B.ring = {
      tSec: Number(tMid.toFixed(3)), groundShot: `~/games/.evidence/m11-render3d-wisp-glimmer-dither/${groundShot.split("/").pop()}`,
      blobCount: blobs.length, matched: matches.length,
      matches: matches.slice(0, 24),
      wispKernCount: wispKern.length, kernCandidates: kernCandidates.length,
      kernlosCount: kernlos.length, kernlos, occludedCount: occluded.length, occluded,
      kernDistribution: kernCandidates.map((k) => k.kernRatio),
      projectionNote: "three.js lookAt-Konvention (z = eye−target) in der Probe nachgebaut; kernlos = wisp-zentriert (isolierter Wisp, Zentrum < 0.5·Halo-Max)",
    };

    // Puls-Sequenz je Anker: Fenster aus partA1.bestPerWisp, Crop um die
    // projizierte Position am Fenster-Mittelpunkt (Drift-Marge im Crop).
    const captureSequence = async (key, m) => {
      const win = partA1.bestPerWisp[m.wispIdx];
      const tStart = Math.max(win.start, (await tSecNow()) + 0.5);
      const c = PINNED.crop;
      const center = project(m.wispIdx, tStart + (PINNED.window.frames - 1) * PINNED.window.stepS / 2);
      const crop = {
        cx: Math.max(0, Math.min(VW - c.w, Math.round(center.sx - c.w / 2))),
        cy: Math.max(0, Math.min(VH - c.h, Math.round(center.sy - c.h / 2))),
        cw: c.w, ch: c.h, zoom: c.zoom,
      };
      const seqDir = resolve(OUT, `frames-${TAG}-${key}`);
      mkdirSync(seqDir, { recursive: true });
      const cropEval = async (file) => page.evaluate(async (a) => {
        const img = new Image(); img.src = a.dataUrl; await img.decode();
        const cv = document.createElement("canvas");
        cv.width = a.cw; cv.height = a.ch;
        cv.getContext("2d").drawImage(img, a.cx, a.cy, a.cw, a.ch, 0, 0, a.cw, a.ch);
        const cv2 = document.createElement("canvas");
        cv2.width = a.cw * a.zoom; cv2.height = a.ch * a.zoom;
        const ctx2 = cv2.getContext("2d");
        ctx2.imageSmoothingEnabled = false; // nearest
        ctx2.drawImage(cv, 0, 0, cv2.width, cv2.height);
        return cv2.toDataURL("image/png");
      }, { dataUrl: `data:image/png;base64,${readFileSync(file).toString("base64")}`, ...crop });
      const frames = [];
      for (let f = 0; f < PINNED.window.frames; f++) {
        await waitTSec(tStart + f * PINNED.window.stepS);
        const full = resolve(seqDir, `full.png`);
        await page.screenshot({ path: full });
        const cropped = await cropEval(full);
        const file = resolve(seqDir, `frame${String(f).padStart(2, "0")}.png`);
        writeFileSync(file, Buffer.from(cropped.split(",")[1], "base64"));
        frames.push(file);
      }
      const frameMetrics = [];
      for (const f of frames) frameMetrics.push(await metric(f));
      const lumas = frameMetrics.map((x) => x.punktLuma).filter((v) => v > 0);
      const kerns = frameMetrics.map((x) => x.kernLuma);
      return {
        wispIdx: m.wispIdx, distM: m.distM, spritePx: m.spritePx,
        window: win, tStart: Number(tStart.toFixed(3)),
        frames: frames.map((f) => f.replace(OUT + "/", "")),
        frameMetrics,
        punktLumaMin: lumas.length ? Number(Math.min(...lumas).toFixed(2)) : null,
        punktLumaMax: lumas.length ? Number(Math.max(...lumas).toFixed(2)) : null,
        punktLumaRelSwing: lumas.length ? Number(((Math.max(...lumas) - Math.min(...lumas)) / Math.max(...lumas)).toFixed(3)) : 0,
        kernLumaMin: kerns.length ? Number(Math.min(...kerns).toFixed(2)) : null,
        kernLumaMax: kerns.length ? Number(Math.max(...kerns).toFixed(2)) : null,
        glowWindow: { glowMin: Number(win.glowMin.toFixed(3)), glowMax: Number(win.glowMax.toFixed(3)) },
      };
    };

    for (const [i, m] of nah.entries()) B.anchors[`nah${i + 1}`] = await captureSequence(`nah${i + 1}`, m);
    if (mid) B.anchors.mid = await captureSequence("mid", mid);

    // Mid-Zoom (3x nearest) um den Mid-Blob als Abnahme-Shot-Grundlage.
    if (mid) {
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
      }, { dataUrl: groundUrl, cx: Math.max(0, Math.min(VW - 320, Math.round(mid.cx - 160))), cy: Math.max(0, Math.min(VH - 240, Math.round(mid.cy - 120))), cw: 320, ch: 240 });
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
if (GIFDIR && B.anchors) {
  mkdirSync(GIFDIR, { recursive: true });
  try {
    for (const [key, seq] of Object.entries(B.anchors)) {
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
  gates.push({
    check: "G1-puls-swing",
    pass: sw.length === 3 && sw.every((v) => v >= PINNED.pulseGateRelSwing),
    detail: `${sw.join("/")} (rel. Leuchtpunkt-Luma-Swing je Anker, Gate ≥ ${PINNED.pulseGateRelSwing})`,
  });
  const kernlos = B.ring?.kernlosCount ?? -1;
  const mipOk = partA1.mipProfile.every((m) => m.centerAlpha >= PINNED.mipKernAlphaMin);
  gates.push({
    check: "G2-ring-kern",
    pass: kernlos === 0 && mipOk,
    detail: `kernlose Blasen ${kernlos} (Gate 0 = sichtbarer Halo ohne Kern; verdeckt ${B.ring?.occludedCount ?? "?"}), Mip-Kern ≥ ${PINNED.mipKernAlphaMin} alle Stufen: ${mipOk} (center je Stufe: ${partA1.mipProfile.map((m) => m.centerAlpha).join("/")})`,
  });
  gates.push({
    check: "G3-halo-bound",
    pass: partA1.haloScan.freeSamples === 0,
    detail: `frei ${partA1.haloScan.freeSamples} Samples / ${partA1.haloScan.freeWisps} Wisps (Gate 0, Toleranz ${PINNED.haloFreeTolM} m), worst ${partA1.haloScan.worstMarginM >= 0 ? "+" : ""}${partA1.haloScan.worstMarginM} m`,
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
  pulse: Object.fromEntries(Object.entries(B.anchors ?? {}).map(([k, v]) => [k, {
    wisp: v.wispIdx, distM: v.distM, swing: v.punktLumaRelSwing,
    min: v.punktLumaMin, max: v.punktLumaMax, kernMin: v.kernLumaMin, kernMax: v.kernLumaMax, glow: v.glowWindow,
  }])),
  ring: B.ring ? { blobCount: B.ring.blobCount, matched: B.ring.matched, kernlos: B.ring.kernlosCount } : null,
  halo: partA1.haloScan,
  rendererString: B.rendererString,
  gifs: B.gifs,
}, null, 2));
