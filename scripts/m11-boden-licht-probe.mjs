/**
 * m11-boden-licht-probe.mjs — Lane m11-render3d-boden-licht-zielbild (K1/K3).
 *
 * Modi:
 *   node scripts/m11-boden-licht-probe.mjs zielbild
 *     Misst die Referenzbänder AN der ZIELBILD-Datei selbst (reine JS-PNG-
 *     Dekodierung, kein PIL): unbelichteter Boden / Boden im Lichtkreis
 *     (Mittel-RGB fixer Rechtecke) + Lichtkreis-Durchmesser in % Bildbreite.
 *   node scripts/m11-boden-licht-probe.mjs [--label before|after] [--gate]
 *     Echter Game-Entry (render3d/index.html?res=host&sim=bind), 1280x720 nativ:
 *     Game- + Nah-Shot, Mittel-RGB fixer Boden-Rechtecke (unbelichtet + im
 *     Lichtkreis), Laternenkreis-Durchmesser in % Bildbreite, Gesamt-Luminanz/
 *     Kontrast. Mit --gate: harte Zielband-Prüfung (rc=1 bei Miss).
 *
 * ZIELBILD-Referenzband (mit `zielbild`-Modus an der Datei verifiziert, Argus-
 * Band aus dem Briefing damit bestätigt/präzisiert, siehe docs/lanes/…):
 *   unbelichteter torfiger Boden: Luma 15–25 %, warm (R > B), ~#2d3326–#4e392b
 *   Boden im Lichtkreis:          Luma 33–55 %, kräftig warm, ~#824c22–#bd7c41
 *   Lichtkreis-Durchmesser:       ~21–23 % Bildbreite (luma ≥ 40 %) — Dom-Ziel
 *                                 fürs Spiel: 15–20 % Bildbreite
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Kein Deliverable: JSON/PNG nach
 * ~/games/.evidence/m11-render3d-boden-licht-zielbild/ (--shots für Abnahme).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const MODE = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "game";
const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-boden-licht-zielbild")));
const SHOTS = arg("shots", null);
const GATE = hasFlag("gate");
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- Zielbänder (verbindlich, K1 an ZIELBILD verifiziert) -------------
const BAND = {
  unlitLumaPct: [15, 25],
  unlitWarm: "R > B",
  litLumaPct: [33, 55],
  litWarmMinRB: 30, // R−B im Lichtkreis deutlich warm
  circlePctImageWidth: [15, 20], // Dom-Vorgabe fürs Spiel (ZIELBILD selbst: 21–23 %)
};

// ---------- reine JS-PNG-Dekodierung (RGB/RGBA 8-bit, keine Abhängigkeit) ----
function readPng(path) {
  const d = readFileSync(path);
  if (d.readUInt32BE(0) !== 0x89504e47) throw new Error("kein PNG");
  let pos = 8;
  let w = 0;
  let h = 0;
  let ct = 0;
  let idat = Buffer.alloc(0);
  while (pos < d.length) {
    const len = d.readUInt32BE(pos);
    const typ = d.toString("ascii", pos + 4, pos + 8);
    const body = d.subarray(pos + 8, pos + 8 + len);
    if (typ === "IHDR") {
      w = body.readUInt32BE(0);
      h = body.readUInt32BE(4);
      ct = body[9];
    } else if (typ === "IDAT") {
      idat = Buffer.concat([idat, body]);
    } else if (typ === "IEND") break;
    pos += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  const raw = zlib.inflateSync(idat);
  const stride = w * ch;
  const px = Buffer.alloc(w * h * ch);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[p++];
    const line = Buffer.from(raw.subarray(p, p + stride));
    p += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? line[i - ch] : 0;
      const b = prev[i];
      const c = i >= ch ? prev[i - ch] : 0;
      if (f === 1) line[i] = (line[i] + a) & 255;
      else if (f === 2) line[i] = (line[i] + b) & 255;
      else if (f === 3) line[i] = (line[i] + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        line[i] = (line[i] + pr) & 255;
      }
    }
    line.copy(px, y * stride);
    prev = line;
  }
  return { w, h, ch, px };
}
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Mittel-RGB eines Rechtecks [x0,y0,x1,y1] in normierten Koordinaten. */
function rectMean(img, rect) {
  const [fx0, fy0, fx1, fy1] = rect;
  const x0 = Math.round(fx0 * img.w);
  const x1 = Math.round(fx1 * img.w);
  const y0 = Math.round(fy0 * img.h);
  const y1 = Math.round(fy1 * img.h);
  let rs = 0;
  let gs = 0;
  let bs = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * img.w + x) * img.ch;
      rs += img.px[i];
      gs += img.px[i + 1];
      bs += img.px[i + 2];
      n++;
    }
  }
  const r = Math.round(rs / n);
  const g = Math.round(gs / n);
  const b = Math.round(bs / n);
  return {
    rectNorm: rect,
    rgb: [r, g, b],
    hex: `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`,
    lumaPct: Math.round((luma(r, g, b) / 255) * 1000) / 10,
  };
}

/**
 * Laternenkreis-Durchmesser in % Bildbreite: Spaltenprofil der warm-hellen
 * Pixel (luma ≥ 40 % UND R > B) im Bodenband (35–90 % Bildhöhe, HUD aus),
 * längster zusammenhängender Lauf (Lücken ≤ 8 px für Figuren im Kreis) um die
 * Spalte mit dem Maximum — identisches Kriterium wie beim ZIELBILD-Profilscan.
 */
function circleDiameter(img) {
  const y0 = Math.round(0.35 * img.h);
  const y1 = Math.round(0.9 * img.h);
  const cols = new Float64Array(img.w);
  for (let y = y0; y < y1; y += 2) {
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * img.ch;
      const r = img.px[i];
      const g = img.px[i + 1];
      const b = img.px[i + 2];
      if (luma(r, g, b) >= 102 && r > b) cols[x] += 1; // 102 = 40 % von 255
    }
  }
  let peak = 0;
  for (let x = 0; x < img.w; x++) if (cols[x] > cols[peak]) peak = x;
  if (cols[peak] === 0) return { diameterPct: 0, note: "keine warm-hellen Pixel im Bodenband" };
  const thresh = cols[peak] * 0.25;
  const mid = Math.round(img.w / 2);
  let lo = peak;
  let gap = 0;
  for (let x = peak; x >= 0; x--) {
    if (cols[x] >= thresh) { lo = x; gap = 0; }
    else if (++gap > 8) break;
  }
  let hi = peak;
  gap = 0;
  for (let x = peak; x < img.w; x++) {
    if (cols[x] >= thresh) { hi = x; gap = 0; }
    else if (++gap > 8) break;
  }
  return {
    peakCol: peak,
    extentPx: [lo, hi],
    diameterPx: hi - lo,
    diameterPct: Math.round(((hi - lo) / img.w) * 1000) / 10,
    midRef: mid,
  };
}

// ---------- Modus: ZIELBILD-Bänder -------------------------------------------
if (MODE === "zielbild") {
  const zbPath = join(homedir(), "games/coding-brain/Wissen/zielbild/ZIELBILD.png");
  const img = readPng(zbPath);
  // Fixe Boden-Rechtecke (von Hand gegen das Bild gewählt: freier Boden, keine
  // Figuren/Requisiten; 2 torfig + 1 olivgrün-Moor als Moos-Referenz).
  const unlitRects = [
    [0.32, 0.64, 0.41, 0.70], // Boden zwischen Fledermaus und Skelett (torfig)
    [0.74, 0.60, 0.82, 0.65], // rechts unten, freier Boden (oliv/torfig)
    [0.59, 0.31, 0.68, 0.37], // oben rechts, freier Boden (grau-torfig)
  ];
  const litRects = [
    [0.42, 0.565, 0.47, 0.605], // links unten im Kreis
    [0.53, 0.56, 0.585, 0.60], // rechts unten im Kreis
    [0.44, 0.53, 0.475, 0.56], // links neben dem Helden
  ];
  const result = {
    script: "scripts/m11-boden-licht-probe.mjs",
    mode: "zielbild",
    at: new Date().toISOString(),
    zielbild: zbPath,
    size: [img.w, img.h],
    band: BAND,
    unlitGround: unlitRects.map((r) => rectMean(img, r)),
    litGround: litRects.map((r) => rectMean(img, r)),
    circle: circleDiameter(img),
  };
  mkdirSync(OUT, { recursive: true });
  writeFileSync(resolve(OUT, "zielbild-bands.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

// ---------- Modus: Game-Shot --------------------------------------------------

/** Fixe Boden-Rechtecke im Game-Shot (normiert auf 1280x720, Kamera „game“).
 *  Gewählt gegen den K1-Vorher-Shot: Held/Glow ~Bildmitte (y ≈ 0.41), Licht-
 *  pool um/unter dem Hero; unbelichtete Flecken am Rand ohne Props. */
const GAME_UNLIT_RECTS = [
  [0.06, 0.30, 0.14, 0.38], // links mittig
  [0.84, 0.30, 0.92, 0.38], // rechts mittig
  [0.30, 0.78, 0.40, 0.86], // unten links
  [0.62, 0.80, 0.72, 0.88], // unten rechts
];
const GAME_LIT_RECTS = [
  [0.44, 0.52, 0.49, 0.57], // links im Pool (Pool-Zentrum ~0.49w/0.58h, K2-Messung)
  [0.52, 0.55, 0.57, 0.6], // rechts im Pool
  [0.46, 0.6, 0.51, 0.64], // unter dem Pool-Zentrum
];

const METRIC_FN_SRC = `
  (dataUrl, unlitRects, litRects) => new Promise((res) => {
    const img = new Image();
    img.src = dataUrl;
    img.decode().then(() => {
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
      const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const mean = (rect) => {
        const [fx0, fy0, fx1, fy1] = rect;
        const x0 = Math.round(fx0 * w), x1 = Math.round(fx1 * w);
        const y0 = Math.round(fy0 * h), y1 = Math.round(fy1 * h);
        let rs = 0, gs = 0, bs = 0, n = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4;
          rs += data[i]; gs += data[i + 1]; bs += data[i + 2]; n++;
        }
        const r = Math.round(rs / n), g = Math.round(gs / n), b = Math.round(bs / n);
        return { rectNorm: rect, rgb: [r, g, b],
          hex: "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join(""),
          lumaPct: Math.round((luma(r, g, b) / 255) * 1000) / 10 };
      };
      // Kreis: Spaltenprofil warm-hell (luma ≥ 40 %, R > B) im Bodenband 35–90 %
      const y0 = Math.round(0.35 * h), y1 = Math.round(0.9 * h);
      const cols = new Float64Array(w);
      for (let y = y0; y < y1; y += 2) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (luma(data[i], data[i + 1], data[i + 2]) >= 102 && data[i] > data[i + 2]) cols[x] += 1;
      }
      let peak = 0;
      for (let x = 0; x < w; x++) if (cols[x] > cols[peak]) peak = x;
      let circle;
      if (cols[peak] === 0) {
        circle = { diameterPct: 0, note: "keine warm-hellen Pixel im Bodenband" };
      } else {
        const thresh = cols[peak] * 0.25;
        let lo = peak, hi = peak, gap = 0;
        for (let x = peak; x >= 0; x--) { if (cols[x] >= thresh) { lo = x; gap = 0; } else if (++gap > 8) break; }
        gap = 0;
        for (let x = peak; x < w; x++) { if (cols[x] >= thresh) { hi = x; gap = 0; } else if (++gap > 8) break; }
        circle = { peakCol: peak, extentPx: [lo, hi], diameterPx: hi - lo,
          diameterPct: Math.round(((hi - lo) / w) * 1000) / 10 };
      }
      // Gesamt-Luminanz/Kontrast (Dom: mittlere Helligkeit niedrig, Kontrast hoch)
      const lumArr = [];
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        lumArr.push(luma(data[i], data[i + 1], data[i + 2]));
      }
      lumArr.sort((a, b) => a - b);
      const q = (p) => lumArr[Math.round(p * (lumArr.length - 1))];
      res({
        unlit: unlitRects.map(mean),
        lit: litRects.map(mean),
        circle,
        overall: { lumaMeanPct: Math.round((lumArr.reduce((a, b) => a + b, 0) / lumArr.length / 255) * 1000) / 10,
          lumaP02Pct: Math.round((q(0.02) / 255) * 1000) / 10,
          lumaP98Pct: Math.round((q(0.98) / 255) * 1000) / 10,
          michelson: Math.round(((q(0.98) - q(0.02)) / (q(0.98) + q(0.02))) * 10000) / 10000 },
      });
    });
  })
`;

const result = {
  script: "scripts/m11-boden-licht-probe.mjs",
  mode: "game",
  label: LABEL,
  gate: GATE,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, createRenderer, Overlay lf3d-status)",
  band: BAND,
  shots: {},
  metrics: null,
  glbJobs: null,
  errors: [],
  rendererString: null,
  rendererValid: false,
  pass: false,
  gateResults: null,
};

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  try {
    return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null;
  } catch {
    return null;
  }
}
const GLB_NAMES = [
  "moor-mooskiesel", "moor-leuchtpilz", "moor-mooskissen", "ruinen-grab",
  "moor-baum-totholz", "moor-laternenpfahl", "ruinen-torbogen", "ruinen-obelisk", "ruinen-set-steine",
];

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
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
  result.glbJobs = Object.fromEntries(GLB_NAMES.map((n) => [n, glbJobDir(n)]));
  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = result.glbJobs[name];
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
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

  const abnahmePaths = LABEL === "after" && SHOTS ? [SHOTS] : [];

  // game — Game-Kamera am Sim-Spieler (Pflicht-Beleg, Boden + Lichtkreis).
  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);
  const gameShot = await shoot("game", `m11-boden-licht-${LABEL}-game.png`, [OUT, ...abnahmePaths]);

  // nah — closeup (Laternenkreis im Detail, Abnahme-Kontaktbogen nutzt game).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("closeup"); });
  await shoot("nah", `m11-boden-licht-${LABEL}-nah.png`, [OUT, ...abnahmePaths]);

  // Metrik aus dem Game-Shot (im Browser, gleiche Kriterien wie ZIELBILD-Scan).
  const dataUrl = `data:image/png;base64,${readFileSync(gameShot).toString("base64")}`;
  result.metrics = await page.evaluate(
    `(${METRIC_FN_SRC})(${JSON.stringify(dataUrl)}, ${JSON.stringify(GAME_UNLIT_RECTS)}, ${JSON.stringify(GAME_LIT_RECTS)})`,
  );

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    status: document.getElementById("lf3d-status")?.textContent ?? null,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  result.statusText = info.status;
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);

  // Zielband-Gate (K3, --gate): unbelichtet torfig dunkel, Lichtkreis warm hell,
  // Durchmesser 15–20 % Bildbreite.
  if (GATE) {
    const g = [];
    const unlit = result.metrics.unlit;
    const lit = result.metrics.lit;
    const circ = result.metrics.circle;
    const inBand = (v, [lo, hi]) => v >= lo && v <= hi;
    g.push({
      check: "unlit-luma",
      pass: unlit.slice(0, 2).every((r) => inBand(r.lumaPct, BAND.unlitLumaPct)),
      detail: unlit.map((r) => `${r.hex} ${r.lumaPct}%`),
    });
    g.push({
      check: "unlit-warm",
      pass: unlit.slice(0, 2).every((r) => r.rgb[0] > r.rgb[2]),
      detail: unlit.map((r) => `R${r.rgb[0]} vs B${r.rgb[2]}`),
    });
    g.push({
      check: "lit-luma",
      pass: lit.every((r) => inBand(r.lumaPct, BAND.litLumaPct)),
      detail: lit.map((r) => `${r.hex} ${r.lumaPct}%`),
    });
    g.push({
      check: "lit-warm",
      pass: lit.every((r) => r.rgb[0] - r.rgb[2] >= BAND.litWarmMinRB),
      detail: lit.map((r) => `R−B=${r.rgb[0] - r.rgb[2]}`),
    });
    g.push({
      check: "circle-diameter",
      pass: inBand(circ.diameterPct, BAND.circlePctImageWidth),
      detail: `${circ.diameterPct} % Bildbreite (Ziel ${BAND.circlePctImageWidth.join("–")} %)`,
    });
    result.gateResults = g;
    if (g.some((x) => !x.pass)) result.errors.push("Zielband-Gate FAIL");
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && !!result.metrics;
writeFileSync(resolve(OUT, `boden-licht-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  metrics: result.metrics,
  rendererString: result.rendererString,
  gateResults: result.gateResults,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
