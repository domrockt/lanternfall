/**
 * m11-tuerkis-akzente-probe.mjs — Lane m11-render3d-tuerkis-irrlichter (K1/K4).
 *
 * Misst den türkis-Leuchtakzent-Anteil der Bildfläche (F2-Korridor: ZIELBILD
 * ~9,3 %, Spiel 3–12 %). Definition GEPINNT (K1, an ZIELBILD verifiziert —
 * Hue-Histogramm der Akzentpixel: Peak 190–210° ist die kalte Mondluft, der
 * türkis-Akzent liegt bei 165–200°):
 *   türkis-Pixel = HSV-Hue 165–200°, Sättigung ≥ 0.25, Value ≥ 50
 *   türkis-Anteil = Anteil der Bildfläche in %
 *   (am ZIELBILD: 8,39 % — deckt die dokumentierten ~9,3 % ab)
 *
 * Modi:
 *   node scripts/m11-tuerkis-akzente-probe.mjs zielbild
 *     Misst die gepinnte Definition AN der ZIELBILD-Datei (Referenzwert).
 *   node scripts/m11-tuerkis-akzente-probe.mjs [--label before|after] [--gate]
 *     Echter Game-Entry (render3d/index.html?res=host&sim=bind), 1280x720
 *     nativ, Kamera "game" am Sim-Spieler: türkis-Anteil des Game-Shots.
 *     Mit --gate: Ziel 3–12 % (bei "after" zusätzlich > 0.5 %).
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-tuerkis-irrlichter/ (kein Deliverable).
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
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-tuerkis-irrlichter")));
const SHOTS = arg("shots", null);
const GATE = hasFlag("gate");
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNTE türkis-Definition (K1, s. Header) ------------------------
const TURKIS = {
  hueDeg: [165, 200],
  satMin: 0.25,
  valMin: 50,
  zielbildSharePct: 8.39, // mit dieser Definition am ZIELBILD gemessen (K1)
  corridorPct: [3, 12], // F10-Zielband fürs Spiel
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

/** türkis-Anteil der Bildfläche (gepinnte Definition) in %. */
function turkisShare(img) {
  const [h0, h1] = TURKIS.hueDeg;
  let n = 0;
  let mean = [0, 0, 0];
  const total = img.w * img.h;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * img.ch;
      const r = img.px[i], g = img.px[i + 1], b = img.px[i + 2];
      const mx = Math.max(r, g, b);
      if (mx < TURKIS.valMin) continue;
      const mn = Math.min(r, g, b);
      const d = mx - mn;
      if (mx === 0 || d / mx < TURKIS.satMin || d === 0) continue;
      const hu = mx === r ? ((g - b) / d * 60 + 360) % 360 : mx === g ? (b - r) / d * 60 + 120 : (r - g) / d * 60 + 240;
      if (hu < h0 || hu > h1) continue;
      n++;
      mean[0] += r; mean[1] += g; mean[2] += b;
    }
  }
  return {
    sharePct: Math.round((100 * n / total) * 100) / 100,
    pixel: n,
    meanHex: n > 0
      ? "#" + mean.map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join("")
      : null,
  };
}

// ---------- Modus: ZIELBILD-Referenz -----------------------------------------
if (MODE === "zielbild") {
  const zbPath = join(homedir(), "games/coding-brain/Wissen/zielbild/ZIELBILD.png");
  const img = readPng(zbPath);
  const result = {
    script: "scripts/m11-tuerkis-akzente-probe.mjs",
    mode: "zielbild",
    at: new Date().toISOString(),
    zielbild: zbPath,
    size: [img.w, img.h],
    pinned: TURKIS,
    result: turkisShare(img),
  };
  mkdirSync(OUT, { recursive: true });
  writeFileSync(resolve(OUT, "zielbild-tuerkis.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

// ---------- Modus: Game-Shot --------------------------------------------------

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
      const H = [165, 200], SAT = 0.25, VAL = 50;
      let n = 0; let mr = 0, mg = 0, mb = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const mx = Math.max(r, g, b);
        if (mx < VAL) continue;
        const d = mx - Math.min(r, g, b);
        if (mx === 0 || d / mx < SAT) continue;
        const hu = mx === r ? ((g - b) / d * 60 + 360) % 360 : mx === g ? (b - r) / d * 60 + 120 : (r - g) / d * 60 + 240;
        if (hu < H[0] || hu > H[1]) continue;
        n++; mr += r; mg += g; mb += b;
      }
      res({ sharePct: Math.round((100 * n / (w * h)) * 100) / 100, pixel: n,
        meanHex: n > 0 ? "#" + [mr, mg, mb].map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join("") : null });
    });
  })
`;

const result = {
  script: "scripts/m11-tuerkis-akzente-probe.mjs",
  mode: "game",
  label: LABEL,
  gate: GATE,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, createRenderer, Overlay lf3d-status)",
  pinned: TURKIS,
  shots: {},
  metrics: null,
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

  // game — Game-Kamera am Sim-Spieler (Zusatz-Blick, NICHT deterministisch:
  // die gebundene Sim wandert — K2-Befund, Spieler startet (64,64), Anker ist
  // (48,48)). Primär-Messframe ist der welt-feste „ground“-Shot (deterministi-
  // scher Probe-Frame, Briefing K1-Fallback: „eigener deterministischer
  // Probe-Frame, kein Blockier-Wait“) — gleiche Kamera-Familie wie ZIELBILD.
  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);
  await shoot("game", `m11-tuerkis-${LABEL}-game.png`, [OUT, ...abnahmePaths]);

  // ground — welt-feste Referenz-Kamera (CAM_SETUP.ground, m11-world-ground-mood):
  // deterministischer Mess-Frame für den türkis-Anteil (Gate).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("ground"); });
  const gameShot = await shoot("ground", `m11-tuerkis-${LABEL}-ground.png`, [OUT, ...abnahmePaths]);

  // overview — zweite Referenz-Kamera (Briefing K4: „2 Shots nah + overview“).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  await shoot("overview", `m11-tuerkis-${LABEL}-overview.png`, [OUT, ...abnahmePaths]);

  // Metrik aus dem Game-Shot (im Browser, gepinnte Definition).
  const dataUrl = `data:image/png;base64,${readFileSync(gameShot).toString("base64")}`;
  result.metrics = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(dataUrl)})`);

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    status: document.getElementById("lf3d-status")?.textContent ?? null,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  result.statusText = info.status;
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);

  // Debug (K2): Irrlichter-Instanzdaten + Kamera — Sichtbarkeit im Frustum prüfen.
  result.debug = await page.evaluate(() => {
    const layer = window.__lf3dDetails;
    if (!layer) return null;
    let wisp = null;
    for (const m of layer.group.children) {
      const mat = m.material;
      if (mat.blending === 2 && typeof mat.vertexShader === "string" && mat.vertexShader.includes("vNight")) wisp = m;
    }
    const cam = layer.mood.uCamPos.value;
    const base = { counts: layer.countsByKind, camPos: [cam.x, cam.y, cam.z] };
    if (!wisp) return { ...base, found: false };
    const g = wisp.geometry;
    const pos = g.getAttribute("iPos");
    const meta = g.getAttribute("iMeta");
    const n = g.instanceCount;
    const samples = [];
    for (let i = 0; i < Math.min(6, n); i++) {
      samples.push({ x: pos.getComponent(i, 0), y: pos.getComponent(i, 1), z: pos.getComponent(i, 2), hover: meta.getComponent(i, 0), edge: pos.getComponent(i, 3) });
    }
    return { ...base, found: true, instanceCount: n, samples };
  });

  // Zielband-Gate (K1/K4): türkis-Anteil 3–12 % Bildfläche; nach dem Fix
  // zusätzlich deutlich > 0 (Vorher ~0 %).
  if (GATE) {
    const share = result.metrics.sharePct;
    const checks = [
      {
        check: "corridor-3-12",
        pass: share >= TURKIS.corridorPct[0] && share <= TURKIS.corridorPct[1],
        detail: `${share} % Bildfläche (Zielband ${TURKIS.corridorPct.join("–")} %)`,
      },
    ];
    if (LABEL === "after") {
      checks.push({
        check: "clearly-above-zero",
        pass: share > 0.5,
        detail: `${share} % > 0.5 % (Vorher ~0 %)`,
      });
    }
    result.gateResults = checks;
    if (checks.some((x) => !x.pass)) result.errors.push("türkis-Zielband-Gate FAIL");
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && !!result.metrics;
writeFileSync(resolve(OUT, `tuerkis-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  metrics: result.metrics,
  rendererString: result.rendererString,
  gateResults: result.gateResults,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
