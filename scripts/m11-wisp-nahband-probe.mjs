/**
 * m11-wisp-nahband-probe.mjs — Lane m11-render3d-wisp-nahband (K1/K2/K4).
 *
 * Quelle (AD-Befunde, gemessen UND gefixt in dieser Lane):
 *   1. wisp-ruinen-anker offener Punkt 1 (2. Teil): Klärung WISP-Farbe/Halo in
 *      Nahaufnahme — Verdacht Fehl-Attribution des Laternen-Glows.
 *   2. wisp-form-details offene Punkte 2+3: Dither-Ring blendt größenabhängig
 *      ein/aus (kernlose Blasen); bodennahe Halos schweben frei über dem Boden.
 *
 * Misst (gepinnte Definitionen 1:1 aus m11-wisp-form-probe.mjs):
 *   türkis-Pixel     = HSV-Hue 165–200°, Sättigung ≥ 0.25, Value ≥ 50
 *   near-white-Pixel = min(R, G, B) ≥ 200
 * NEU (diese Lane):
 *   - Nahband A/B MIT/OHNE Laterne (mock=1, closeup + setLookAt auf die Ruine,
 *     setPose: Laterne am Anker vs. ≥ 14 m weg — außerhalb LANTERN_RADIUS 12,
 *     lights.ts): Hue/Chroma je Helligkeitsband (Kern ≥ 200 / Mitte / Halo)
 *     im Zentrum-Crop + warmer Anteil (Hue 15–60°). Beantwortet, ob die warme
 *     Nah-Lesung vom Laternen-Glow kommt (screen-space, lights.ts-Domäne)
 *     oder aus dem WISP-Shader selbst (details.ts-Domäne).
 *   - Bodenbindung: je WISP Hoverhöhe vs. sichtbarem Halo-Radius (0.4375·Kante,
 *     Alpha-0 ab 56/64 Texel) — Anteil der freischwebenden Halos.
 *   - Kern-/Band-Profil über die Mip-Kette (statisch, rein berechenbar):
 *     zentrale Mip-Alpha je Level gegen die Kern-Schwelle 0.75·255.
 *
 * STATISCHE Ursachen-Trennung (Beleg, kein Messwert): WISP_FRAG/WISP_VERT
 * deklarieren weder `vWorld` noch `uLantern` — applyLanternReaction
 * (materials.ts, LF_VWORLD_DECL_RE-Grenztest + uLantern-Test) kann das
 * WISP-Material NICHT patchen. Warme Nah-Beimischung kann daher nur aus dem
 * additiven Lantern-Glow-Sprite (lights.ts) im selben Screen-Space stammen.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-wisp-nahband/ (kein Deliverable);
 * Abnahme-Bilder zusätzlich nach shots/abnahme/ (--shots).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-wisp-nahband")));
const SHOTS = arg("shots", null);
const GATE = hasFlag("gate");
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNTE Definitionen (s. Header) --------------------------------
const PINNED = {
  turkis: {
    hueDeg: [165, 200],
    satMin: 0.25,
    valMin: 50,
    corridorPct: [3, 12], // ground-Frame-Band (Pin der wisp-form-details-Lane)
  },
  nearWhite: { minRgbMin: 200, worstMaxPct: 4.0 },
  nahband: {
    coreValMin: 200, // Kern-Band (flächig hell)
    midVal: [120, 200], // Übergang
    haloVal: [50, 120], // Halo-Band
    warmHueDeg: [15, 60], // Laterne/Glut-Familie
    centerCropFrac: 0.4, // Zentrum-Crop (WISP im Bildzentrum)
    lanternRadiusM: 12, // LANTERN_RADIUS (lights.ts, gepinnt)
    farMinM: 14, // A/B "ohne Laterne" ≥ Radius + Marge
  },
  groundBind: {
    // Sichtbarer Halo-Radius = Alpha-0-Kante 56/64 der halben Kantenlänge:
    // (WISP_HALO_R / (WISP_TEX_SIZE / 2)) · (1.0·scale / 2) = 0.4375·scale
    haloRadiusPerScale: 0.4375,
    maxFreeHoverShare: 0.1, // > 10 % freischwebende Halos = FAIL
  },
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

// ---------- Metrik im Browser (identisch zur wisp-form-Probe) ----------------
const METRIC_FN_SRC = `
  (dataUrl) => new Promise((res) => {
    const img = new Image();
    img.src = dataUrl;
    img.decode().then(() => {
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
      const H = [165, 200], SAT = 0.25, VAL = 50, NW = 200;
      let n = 0; let mr = 0, mg = 0, mb = 0; let nw = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (Math.min(r, g, b) >= NW) nw++;
        const mx = Math.max(r, g, b);
        if (mx < VAL) continue;
        const d = mx - Math.min(r, g, b);
        if (mx === 0 || d / mx < SAT) continue;
        const hu = mx === r ? ((g - b) / d * 60 + 360) % 360 : mx === g ? (b - r) / d * 60 + 120 : (r - g) / d * 60 + 240;
        if (hu < H[0] || hu > H[1]) continue;
        n++; mr += r; mg += g; mb += b;
      }
      const tot = w * h;
      res({ sharePct: Math.round((100 * n / tot) * 100) / 100, pixel: n,
        nearWhitePct: Math.round((100 * nw / tot) * 10000) / 100,
        meanHex: n > 0 ? "#" + [mr, mg, mb].map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join("") : null });
    });
  })
`;

// ---------- Nahband-Farbanalyse (Zentrum-Crop, Helligkeitsbänder) ------------
// Je Band (Kern/Mitte/Halo): n, Mittel-Hue, Mittel-Chroma (max−min), warmer
// Anteil (Hue 15–60°, S ≥ 0.25, V im Band). Antwort auf „cremeweiß/gestreckt“.
const NAHBAND_FN_SRC = `
  (args) => new Promise((res) => {
    const img = new Image();
    img.src = args.dataUrl;
    img.decode().then(() => {
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
      const f = args.cropFrac;
      const x0 = Math.round(w * (1 - f) / 2), x1 = Math.round(w * (1 + f) / 2);
      const y0 = Math.round(h * (1 - f) / 2), y1 = Math.round(h * (1 + f) / 2);
      const bands = {
        kern:  { valMin: args.coreValMin,  valMax: 255 },
        mitte: { valMin: args.midVal[0],   valMax: args.midVal[1] },
        halo:  { valMin: args.haloVal[0],  valMax: args.haloVal[1] },
      };
      const warmLo = args.warmHueDeg[0], warmHi = args.warmHueDeg[1];
      const out = {};
      for (const k of Object.keys(bands)) out[k] = { n: 0, sr: 0, sg: 0, sb: 0, warm: 0, teal: 0, hueSum: 0, chromaSum: 0 };
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        const v = mx, c = mx - mn;
        if (v < 50) continue;
        const s = mx === 0 ? 0 : c / mx;
        if (s < 0.25) continue;
        let hu = mx === r ? ((g - b) / c * 60 + 360) % 360 : mx === g ? (b - r) / c * 60 + 120 : (r - g) / c * 60 + 240;
        for (const k of Object.keys(bands)) {
          const bd = bands[k];
          if (v >= bd.valMin && v <= bd.valMax) {
            const o = out[k];
            o.n++; o.sr += r; o.sg += g; o.sb += b; o.hueSum += hu; o.chromaSum += c;
            if (hu >= warmLo && hu <= warmHi) o.warm++;
            if (hu >= 165 && hu <= 200) o.teal++;
            break;
          }
        }
      }
      for (const k of Object.keys(out)) {
        const o = out[k];
        const r2 = (x) => Math.round(x * 100) / 100;
        out[k] = o.n === 0 ? { n: 0 } : {
          n: o.n,
          meanHueDeg: r2(o.hueSum / o.n),
          meanChroma: r2(o.chromaSum / o.n),
          meanHex: "#" + [o.sr, o.sg, o.sb].map((v2) => Math.round(v2 / o.n).toString(16).padStart(2, "0")).join(""),
          warmPct: r2(100 * o.warm / o.n),
          tealPct: r2(100 * o.teal / o.n),
        };
      }
      res(out);
    });
  })
`;

const result = {
  script: "scripts/m11-wisp-nahband-probe.mjs",
  label: LABEL,
  gate: GATE,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&sim=bind (Referenz-Frames) + ?res=host&mock=1 (Nahband-A/B)",
  pinned: PINNED,
  staticAnalysis: {
    claim: "applyLanternReaction kann das WISP-Material nicht patchen (keine Fehl-Attribution über den Reaction-Wrap)",
    evidence: [
      "src/render3d/materials.ts applyLanternReaction: skip wenn !LF_VWORLD_DECL_RE.test(src) und skip wenn src.includes('uLantern')",
      "src/render3d/details.ts WISP_FRAG/WISP_VERT: varyings nur vUv/vGlow/vNight — kein vWorld, kein uLantern",
      "Konsequenz: warme Nah-Beimischung nur aus dem additiven Lantern-Glow-Sprite (lights.ts, LANTERN_RADIUS 12) im selben Screen-Space möglich",
    ],
  },
  shots: {},
  metricsByFrame: {},
  nahbandAB: {},
  groundBind: null,
  mipProfile: null,
  gateFrame: "ground",
  errors: [],
  rendererString: null,
  rendererValid: false,
  pass: false,
  gateResults: null,
};

// ---------- Statisch: Mip-Profil des WISP-Sprites (rein berechenbar) --------
// buildAtlasMipChain (details.ts): Alpha Stufen 1–2 = MAX, tiefer = Mittelung.
// Reproduziert die Kette für das WISP-Profil und liest die zentrale Mip-Alpha
// je Level gegen die Kern-Schwelle WISP_CORE_ALPHA·255 = 191 — Level, ab denen
// der Kern unter der Schwelle fällt, sind die „kernlosen Blasen“-Kandidaten.
function mipProfile() {
  const CORE_R = 18, BAND_R = 21, HALO_R = 56, N = 128;
  const alphaAt = (r) => (r <= CORE_R ? 255 : r <= BAND_R ? 165 : r <= HALO_R - 6 ? 110 : r <= HALO_R ? 40 : 0);
  let w = N, h = N;
  let src = new Uint8Array(N * N);
  const c = (N - 1) / 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) src[y * N + x] = alphaAt(Math.hypot(x - c, y - c));
  const levels = [{ level: 0, centerAlpha: 255, size: N }];
  let level = 0;
  while (w > 1 || h > 1) {
    const keepMax = level < 2; // buildAtlasMipChain: accentKeep = level < 2
    level++;
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1);
    const out = new Uint8Array(nw * nh);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let a = 0, aMax = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const sx = Math.min(x * 2 + dx, w - 1), sy = Math.min(y * 2 + dy, h - 1);
        const av = src[sy * w + sx];
        a += av; if (av > aMax) aMax = av;
      }
      out[y * nw + x] = keepMax ? aMax : Math.round(a / 4);
    }
    src = out; w = nw; h = nh;
    levels.push({ level, centerAlpha: src[0], size: w });
  }
  return levels;
}

if (!existsSyncSafe(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}
function existsSyncSafe(p) {
  try { return require("node:fs").existsSync(p); } catch { return false; }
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
  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });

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

  async function shoot(name, file, dirs) {
    await settle();
    const written = [];
    for (const dir of dirs) {
      const p = resolve(dir, file);
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: p });
      written.push(p);
    }
    result.shots[name] = written;
    return written[0];
  }

  const abnahmePaths = SHOTS ? [SHOTS] : [];

  // ---------- Bodenbindung (rein beobachtend über den Beleg-Hook) ------------
  const groundBind = await page.evaluate((pin) => {
    const layer = window.__lf3dDetails;
    if (!layer || !layer.wisps) return null;
    return layer.wisps.map((w) => {
      const scale = w.scale ?? w.s ?? null;
      return { x: w.x, y: w.y, scale };
    });
  }, PINNED.groundBind);
  if (groundBind) {
    // Hoverhöhe wispHover (details.ts): 0.4 + 0.7·hashR(x|0, y|0, 636) —
    // hier NUR der Verhältnis-Check Hover vs. Halo-Radius. hashR exakt aus
    // worldfield.ts gespiegelt (gleicher Hash wie der Render-Pfad).
    const hashR = (x, y, s) => {
      let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
      h ^= h >>> 15;
      h = Math.imul(h, 0x2c1b3c6d);
      h ^= h >>> 12;
      h = Math.imul(h, 0x297a2d39);
      h ^= h >>> 15;
      return (h >>> 0) / 4294967296;
    };
    let free = 0;
    const rows = groundBind.map((w) => {
      const hover = 0.4 + 0.7 * hashR(Math.floor(w.x), Math.floor(w.y), 636);
      const haloR = PINNED.groundBind.haloRadiusPerScale * w.scale;
      const isFree = hover > haloR;
      if (isFree) free++;
      return { hover: Math.round(hover * 1000) / 1000, haloR: Math.round(haloR * 1000) / 1000, free: isFree };
    });
    result.groundBind = {
      count: rows.length,
      freeCount: free,
      freeSharePct: Math.round((100 * free / rows.length) * 100) / 100,
      maxFreeSharePct: PINNED.groundBind.maxFreeHoverShare * 100,
      hoverMin: Math.min(...rows.map((r) => r.hover)),
      hoverMax: Math.max(...rows.map((r) => r.hover)),
    };
  } else {
    result.errors.push("Beleg-Hook __lf3dDetails.wisps fehlt — dist ist alt? Erst 'npm run build'.");
  }

  // ---------- Mip-Profil (statisch, rein berechenbar) --------------------------
  result.mipProfile = {
    coreThreshold: 0.75 * 255,
    levels: mipProfile(),
    note: "Zentral-Alpha je Mip-Level (buildAtlasMipChain-Spiegel: Alpha-Max nur Level 1–2); Levels unter 191 = Kern weg (kernlose Blase)",
  };

  // ---------- Referenz-Frames (sim=bind) --------------------------------------
  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);
  const gameShot = await shoot("game", `m11-wisp-nahband-${LABEL}-game.png`, [OUT, ...abnahmePaths]);

  await page.evaluate(() => { window.__lf3d.sight.setCamera("ground"); });
  const groundShot = await shoot("ground", `m11-wisp-nahband-${LABEL}-ground.png`, [OUT, ...abnahmePaths]);

  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  const overviewShot = await shoot("overview", `m11-wisp-nahband-${LABEL}-overview.png`, [OUT, ...abnahmePaths]);

  // ---------- Nahband A/B MIT/OHNE Laterne (mock=1, closeup + setLookAt) ------
  const pageMock = await context.newPage();
  pageMock.on("pageerror", (e) => result.errors.push(`pageerror(mock): ${e}`));
  await pageMock.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });
  await pageMock.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );

  const anchors = await pageMock.evaluate(() =>
    (window.__lf3dDetails?.ruinAnchors ?? []).map((a) => ({ typeId: a.typeId, x: a.x, y: a.y })),
  );
  if (anchors.length === 0) result.errors.push("keine Ruinen-Anker im Mock gefunden");

  for (const an of anchors) {
    // „Ohne Laterne“-Pose: erster Lande-Kandidat in ≥ 14 m Distanz (außerhalb
    // LANTERN_RADIUS 12 + Marge) — per fieldProbe geprüft (Höhe über Wasserlinie).
    const far = await pageMock.evaluate((a) => {
      const offs = [[14, 0], [0, 14], [-14, 0], [0, -14], [18, 8], [-16, 12], [12, -16]];
      for (const [dx, dz] of offs) {
        const x = a.x + dx, z = a.y + dz;
        const p = window.__lf3d.fieldProbe(x, z);
        if (p && p.h >= 0.02) return { x, z, h: p.h, distM: Math.hypot(dx, dz) };
      }
      return null;
    }, an);
    if (!far) { result.errors.push(`kein Land-Platz ≥ 14 m für ${an.typeId}`); continue; }

    const shootCond = async (cond, pose, file) => {
      await pageMock.evaluate((args) => {
        window.__lf3d.setResolution(args.res[0], args.res[1]);
        window.__lf3d.sight.setCamera("closeup");
        window.__lf3d.sight.setLookAt(args.typeId);
        window.__lf3d.sight.setPose(args.pose.x, args.pose.z);
      }, { res: [VW, VH], typeId: an.typeId, pose });
      await pageMock.evaluate((f) => new Promise((res) => {
        let n = 0;
        function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
        requestAnimationFrame(tick);
      }), 90);
      const p = resolve(OUT, file);
      await pageMock.screenshot({ path: p });
      result.shots[`${an.typeId}-${cond}`] = [p];
      if (SHOTS) {
        mkdirSync(SHOTS, { recursive: true });
        writeFileSync(resolve(SHOTS, file), readFileSync(p));
      }
      return p;
    };

    const mitShot = await shootCond("mit", { x: an.x, z: an.y }, `m11-wisp-nahband-${LABEL}-${an.typeId}-nah-mit.png`);
    const ohneShot = await shootCond("ohne", { x: far.x, z: far.z }, `m11-wisp-nahband-${LABEL}-${an.typeId}-nah-ohne.png`);

    const bandMetric = (shot) => pageMock.evaluate(`(${NAHBAND_FN_SRC})(${JSON.stringify({
      dataUrl: `data:image/png;base64,${readFileSync(shot).toString("base64")}`,
      cropFrac: PINNED.nahband.centerCropFrac,
      coreValMin: PINNED.nahband.coreValMin,
      midVal: PINNED.nahband.midVal,
      haloVal: PINNED.nahband.haloVal,
      warmHueDeg: PINNED.nahband.warmHueDeg,
    })})`);
    result.nahbandAB[an.typeId] = {
      farPose: far,
      mit: await bandMetric(mitShot),
      ohne: await bandMetric(ohneShot),
      shots: { mit: mitShot, ohne: ohneShot },
    };
    await pageMock.evaluate(() => { window.__lf3d.sight.setLookAt(null); });
  }
  await pageMock.close();

  // ---------- Metrik je Referenz-Frame -----------------------------------------
  for (const [name, shot] of [["game", gameShot], ["ground", groundShot], ["overview", overviewShot]]) {
    const dataUrl = `data:image/png;base64,${readFileSync(shot).toString("base64")}`;
    result.metricsByFrame[name] = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(dataUrl)})`);
  }

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    status: document.getElementById("lf3d-status")?.textContent ?? null,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !PINNED.rendererMustNotMatch.test(String(info.rendererString));
  result.statusText = info.status;
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);

  // ---------- Gate ------------------------------------------------------------
  if (GATE) {
    const ground = result.metricsByFrame.ground;
    const worstNw = Math.max(...Object.values(result.metricsByFrame).map((m) => m.nearWhitePct));
    result.nearWhiteWorstPct = worstNw;
    const coreLevels = result.mipProfile.levels.filter((l) => l.centerAlpha >= result.mipProfile.coreThreshold).length;
    const checks = [
      {
        check: "corridor-3-12",
        pass: ground.sharePct >= PINNED.turkis.corridorPct[0] && ground.sharePct <= PINNED.turkis.corridorPct[1],
        detail: `ground ${ground.sharePct} % (Band ${PINNED.turkis.corridorPct.join("–")} %)`,
      },
      {
        check: "near-white-chaos-worst",
        pass: worstNw < PINNED.nearWhite.worstMaxPct,
        detail: `worst ${worstNw} % < ${PINNED.nearWhite.worstMaxPct} %`,
      },
      {
        check: "ground-bind",
        pass: result.groundBind !== null && result.groundBind.freeSharePct <= PINNED.groundBind.maxFreeHoverShare * 100,
        detail: result.groundBind ? `freischwebend ${result.groundBind.freeSharePct} % (Tor ≤ ${PINNED.groundBind.maxFreeHoverShare * 100} %)` : "keine Daten",
      },
      {
        check: "mip-core-stable",
        pass: coreLevels >= 5,
        detail: `Kern-Alpha ≥ 191 bis Level ${coreLevels - 1} (Mip-Kette)`,
      },
      {
        check: "renderer-valid",
        pass: result.rendererValid,
        detail: String(result.rendererString),
      },
    ];
    result.gateResults = checks;
    if (checks.some((x) => !x.pass)) result.errors.push("nahband-Gate FAIL");
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && !!result.metricsByFrame.ground;
writeFileSync(resolve(OUT, `wisp-nahband-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  metricsByFrame: result.metricsByFrame,
  nahbandAB: result.nahbandAB,
  groundBind: result.groundBind,
  mipCoreLevels: result.mipProfile ? result.mipProfile.levels.filter((l) => l.centerAlpha >= result.mipProfile.coreThreshold).length : null,
  rendererString: result.rendererString,
  gateResults: result.gateResults,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
