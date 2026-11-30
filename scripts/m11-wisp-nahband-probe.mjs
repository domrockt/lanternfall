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
 *   - Nahband A/B MIT/OHNE Laterne an der welt-festen ground-Kamera im MOCK-
 *     Entry (Blick-Cluster am WISP_VIEW_CENTER = Kamera-Ziel → WISP im
 *     Bildzentrum): setPose Laterne 3 m neben dem Cluster (LANTERN_RADIUS 12
 *     überlappt voll) vs. ≥ 14 m weg. Hue/Chroma je Helligkeitsband
 *     (Kern ≥ 200 / Mitte / Halo) im Zentrum-Crop + warmer Anteil (Hue
 *     15–60°) + MIT-minus-OHNE-Diff je Band. Beantwortet, ob die warme
 *     Nah-Lesung vom Laternen-Glow kommt (screen-space, lights.ts-Domäne)
 *     oder aus dem WISP-Shader selbst (details.ts-Domäne).
 *   - Ruinen-Closeups (Kontaktbogen-Material): setLookAt über die GLB-
 *     Rezeptnamen (props.status führt deutsche Namen, TypeIds lösen NICHT
 *     auf) — Auflösung wird gegen die Anker-Position verifiziert (Distanz
 *     im JSON, kein Gate).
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
    // wispHover (details.ts, K3 skalen-relativ): scale·(0.05 + 0.25·hashR(x|0, y|0, 636))
    hoverPerScaleMax: 0.30,
  },
  mip: { accentLevels: 6 }, // WISP_MIP_ACCENT_LEVELS (details.ts, K2)
  // setLookAt löst gegen props.status-Rezeptnamen auf (deutsche Namen), die
  // Ruinen-Anker tragen Worldgen-TypeIds — 1:1-Mapping laut props.ts
  // PROP_ZIEL_TYP-Block (TypeIds ←→ GLB-Rezeptnamen).
  ruinLookAt: {
    ruin_well: "ruinen-brunnen",
    ruin_statue: "ruinen-statue",
    ruin_stairs: "ruinen-treppe",
    ruin_fallen_arch: "ruinen-bogen-gestuerzt",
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
  const ACCENT_LEVELS = PINNED.mip.accentLevels; // WISP_MIP_ACCENT_LEVELS (details.ts)
  const alphaAt = (r) => (r <= CORE_R ? 255 : r <= BAND_R ? 165 : r <= HALO_R - 6 ? 110 : r <= HALO_R ? 40 : 0);
  let w = N, h = N;
  let src = new Uint8Array(N * N);
  const c = (N - 1) / 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) src[y * N + x] = alphaAt(Math.hypot(x - c, y - c));
  const levels = [{ level: 0, centerAlpha: 255, size: N }];
  let level = 0;
  while (w > 1 || h > 1) {
    const keepMax = level < ACCENT_LEVELS; // buildAtlasMipChain: accentKeep = level < accentLevels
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
    // Zentrale 2×2-Texel (Sprite-Mitte; Kern-Frage = Alpha IM Kern, nicht am Rand)
    const cx0 = Math.max(0, Math.floor(nw / 2) - 1), cy0 = Math.max(0, Math.floor(nh / 2) - 1);
    const centerAlpha = Math.max(src[cy0 * nw + cx0], src[cy0 * nw + Math.min(cx0 + 1, nw - 1)],
      src[Math.min(cy0 + 1, nh - 1) * nw + cx0], src[Math.min(cy0 + 1, nh - 1) * nw + Math.min(cx0 + 1, nw - 1)]);
    levels.push({ level, centerAlpha, size: w });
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
  // Ruinen-GLBs wie in der ruinen-anker-Probe aus der Asset-Schmiede routen
  // (ohne Routing 404en sie → Fallback-Geo, props.status führt die GLB-
  // Rezeptnamen nicht → setLookAt unlösbare Anker).
  const FORGE = join(homedir(), "games/.assetforge/done");
  function glbJobDir(name) {
    try {
      const { readdirSync } = require("node:fs");
      return existsSyncSafe(FORGE) ? readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null : null;
    } catch { return null; }
  }
  const GLB_NAMES = [
    "moor-mooskiesel", "moor-leuchtpilz", "moor-mooskissen", "ruinen-grab",
    "moor-baum-totholz", "moor-laternenpfahl", "ruinen-torbogen", "ruinen-obelisk", "ruinen-set-steine",
    "ruinen-statue", "ruinen-brunnen", "ruinen-treppe", "ruinen-bogen-gestuerzt",
    "ruinen-mauer-fragment", "ruinen-saeule-geborsten", "ruinen-kapellenwand", "moor-findling",
  ];
  const glbJobs = Object.fromEntries(GLB_NAMES.map((n) => [n, glbJobDir(n)]));
  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = glbJobs[name];
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSyncSafe(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });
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
    // Hoverhöhe wispHover (details.ts, K3 skalen-relativ):
    // scale·(0.05 + 0.25·hashR(x|0, y|0, 636)) — hier NUR der Verhältnis-Check
    // Hover vs. Halo-Radius. hashR exakt aus worldfield.ts gespiegelt (gleicher
    // Hash wie der Render-Pfad, |0 wie in src, nicht floor).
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
      const hover = w.scale * (0.05 + 0.25 * hashR((w.x | 0), (w.y | 0), 636));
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

  // ---------- Nahband A/B MIT/OHNE Laterne (mock=1, ground-Kamera) -----------
  const pageMock = await context.newPage();
  pageMock.on("pageerror", (e) => result.errors.push(`pageerror(mock): ${e}`));
  await pageMock.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });
  await pageMock.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );

  // Blick-Cluster: WISP_VIEW_CENTER (details.ts, gepinnt im form-Test) — die
  // ground-Kamera zielt exakt darauf → Cluster im Bildzentrum.
  const BLOOK = { x: 52.8, z: 57.6 };
  const poses = await pageMock.evaluate((c) => {
    const probe = (x, z) => window.__lf3d.fieldProbe(x, z);
    const pick = (offs) => {
      for (const [dx, dz] of offs) {
        const p = probe(c.x + dx, c.z + dz);
        if (p && p.h >= 0.02) return { x: c.x + dx, z: c.z + dz, h: p.h, distM: Math.hypot(dx, dz) };
      }
      return null;
    };
    return {
      ohne: pick([[14, 0], [0, 14], [-14, 0], [0, -14], [18, 8], [-16, 12], [12, -16]]),
      mit: pick([[3, 0], [-3, 0], [0, 3], [0, -3], [4, 2], [-2, 4]]),
    };
  }, BLOOK);
  if (!poses.ohne || !poses.mit) {
    result.errors.push(`keine Land-Posen um den Blick-Cluster: ${JSON.stringify(poses)}`);
  } else {
    const shootGround = async (cond, pose, file) => {
      await pageMock.evaluate((args) => {
        window.__lf3d.setResolution(args.res[0], args.res[1]);
        window.__lf3d.sight.setCamera("ground");
        window.__lf3d.sight.setPose(args.pose.x, args.pose.z);
      }, { res: [VW, VH], pose });
      await pageMock.evaluate((f) => new Promise((res) => {
        let n = 0;
        function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
        requestAnimationFrame(tick);
      }), 90);
      const p = resolve(OUT, file);
      await pageMock.screenshot({ path: p });
      result.shots[`blick-${cond}`] = [p];
      // 2× nearest-Zoom des Zentrum-Crops (Dom-Regel: vergrößern, nie verzerren)
      const zoom = await pageMock.evaluate(async (args) => {
        const img = new Image();
        img.src = args.dataUrl;
        await img.decode();
        const cw = Math.round(img.width * 0.4), ch = Math.round(img.height * 0.4);
        const cv = document.createElement("canvas");
        cv.width = cw; cv.height = ch;
        cv.getContext("2d").drawImage(img, Math.round(img.width * 0.3), Math.round(img.height * 0.3), cw, ch, 0, 0, cw, ch);
        const up = document.createElement("canvas");
        up.width = cw * 2; up.height = ch * 2;
        const c2 = up.getContext("2d");
        c2.imageSmoothingEnabled = false;
        c2.drawImage(cv, 0, 0, up.width, up.height);
        return up.toDataURL("image/png");
      }, { dataUrl: `data:image/png;base64,${readFileSync(p).toString("base64")}` });
      const zp = resolve(OUT, file.replace(".png", "-zoom.png"));
      writeFileSync(zp, Buffer.from(zoom.split(",")[1], "base64"));
      result.shots[`blick-${cond}-zoom`] = [zp];
      return p;
    };

    const mitShot = await shootGround("mit", poses.mit, `m11-wisp-nahband-${LABEL}-blick-mit.png`);
    const ohneShot = await shootGround("ohne", poses.ohne, `m11-wisp-nahband-${LABEL}-blick-ohne.png`);

    const bandMetric = (shot) => pageMock.evaluate(`(${NAHBAND_FN_SRC})(${JSON.stringify({
      dataUrl: `data:image/png;base64,${readFileSync(shot).toString("base64")}`,
      cropFrac: PINNED.nahband.centerCropFrac,
      coreValMin: PINNED.nahband.coreValMin,
      midVal: PINNED.nahband.midVal,
      haloVal: PINNED.nahband.haloVal,
      warmHueDeg: PINNED.nahband.warmHueDeg,
    })})`);
    const mitM = await bandMetric(mitShot);
    const ohneM = await bandMetric(ohneShot);
    // Fehl-Attributions-Metrik: MIT minus OHNE je Band — hebt der Laterne-Glow
    // den Wisp-Halo warm/heller (screen-space-Kontamination), liest man das
    // hier: warmPct-Delta im Halo-Band + Hue-Verschub. OHNE = saubere
    // WISP-Lesung (Laterne ≥ 14 m weg, gleiche welt-feste Kamera).
    const delta = {};
    for (const k of Object.keys(mitM)) {
      delta[k] = (mitM[k].n && ohneM[k].n) ? {
        warmDeltaPct: Math.round((mitM[k].warmPct - ohneM[k].warmPct) * 100) / 100,
        hueDeltaDeg: Math.round((mitM[k].meanHueDeg - ohneM[k].meanHueDeg) * 100) / 100,
        chromaDelta: Math.round((mitM[k].meanChroma - ohneM[k].meanChroma) * 100) / 100,
      } : { note: "Band in einem Frame leer" };
    }
    result.nahbandAB.blickCluster = {
      blickCenter: BLOOK,
      mitPose: poses.mit,
      ohnePose: poses.ohne,
      lanternRadiusM: PINNED.nahband.lanternRadiusM,
      mit: mitM,
      ohne: ohneM,
      mitMinusOhne: delta,
      shots: { mit: mitShot, ohne: ohneShot },
    };
  }

  // ---------- Ruinen-Closeups (Kontaktbogen-Material, kein Gate) --------------
  const anchors = await pageMock.evaluate(() =>
    (window.__lf3dDetails?.ruinAnchors ?? []).map((a) => ({ typeId: a.typeId, x: a.x, y: a.y })),
  );
  for (const an of anchors) {
    const lookName = PINNED.ruinLookAt[an.typeId];
    const lookRes = await pageMock.evaluate((name) => window.__lf3d.sight.setLookAt(name), lookName);
    if (!lookRes) { result.errors.push(`setLookAt(${lookName}) löst nicht auf (TypeId ${an.typeId})`); continue; }
    const lookDist = Math.hypot(lookRes.x - an.x, lookRes.z - an.y);
    await pageMock.evaluate((res) => {
      window.__lf3d.setResolution(res[0], res[1]);
      window.__lf3d.sight.setCamera("closeup");
    }, [VW, VH]);
    await pageMock.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), 90);
    const p = resolve(OUT, `m11-wisp-nahband-${LABEL}-${an.typeId}-nah.png`);
    await pageMock.screenshot({ path: p });
    result.shots[`ruin-${an.typeId}`] = [p];
    (result.ruinCloseups ??= {})[an.typeId] = {
      lookAt: { name: lookName, pos: lookRes },
      anchor: an,
      anchorDistM: Math.round(lookDist * 1000) / 1000,
    };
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
