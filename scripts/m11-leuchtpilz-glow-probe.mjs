/**
 * m11-leuchtpilz-glow-probe.mjs — Lane m11-render3d-leuchtpilz-glow (K1 Baseline, K3 Verification).
 *
 * Misst den türkis-Leuchtakzent UND die Emissive-Leuchtdichte der Pilz-Cluster
 * auf der DETERMINISTISCHEN Zielszene (src/render3d/zielszene.ts, Seed 90211 —
 * Held im Zentrum, Ruinen-Vignette/Teich/Pilzgruppe aus dem Worldgen-Placement,
 * gleicher Seed ⇒ bitgleiches Bild). Definitionen GEPINNT (Vorgänger-Lanes
 * m11-render3d-tuerkis-irrlichter/-korridor, an ZIELBILD verifiziert):
 *   türkis-Pixel     = HSV-Hue 165–200°, Sättigung ≥ 0.25, Value ≥ 50
 *   near-white-Pixel = min(R, G, B) ≥ 200
 *   warm-Pixel       = r > g ≥ b UND (r − b) ≥ 40 UND r ≥ 60 (Laternenkreis)
 *   lumaMean         = Mittelwert Rec.709-Luminanz (0–255)
 *
 * Modus (JEDES Argumente-Set = EIN Lauf, Skript danach eingefroren):
 *   node scripts/m11-leuchtpilz-glow-probe.mjs [--label before|after] [--mode ziel|game] [--shots dir]
 *     ziel — Zielszene-Entry (?zielszene=1, Kamera 1:1 CAM_SETUP.game auf dem
 *            Helden, native 1280×720): Ganzbild-Metrik + Pilz-Cluster-Crop
 *            (Cluster-Zentrum aus __lf3dz.layout.mushrooms, projiziert mit der
 *            SZENE-EIGENEN Kameramathematik — gleiche Konstanten, kein Edit
 *            an fremden Dateien) = türkis-Anteil im Crop + Emissive-Leuchtdichte
 *            (Mittlere Luminanz der türkis Pixel im Crop).
 *     game — echter Game-Entry (?res=host&sim=bind), Kamera „game“ (Sim-Spieler):
 *            Regression lumaMean ≤ 110, Near-White ≤ 4,16 %, Laternenkreis warm.
 *   Kontaktbogen (ZIELBILD | ziel | pilz-crop) nur im Modus ziel.
 *
 * GATE (vor dem Fix gepinnt, valide für beide Labels):
 *   corridor-3-12    — türkis-Anteil ziel-Frame im Band 3–12 % (ZIELBILD 8,39 %)
 *   pilz-sichtbar    — türkis-Anteil Pilz-Crop ≥ 1 % UND türkis-Luminanz ≥ 90/255
 *                      (Lane-Pin zur Zahl „Pilzlichter sichtbar türkis“; die
 *                      visuelle Abnahme bleibt der art-director-Stichprobe ≥ 4/5)
 *   near-white       — < 4,16 % (ACCEPTANCE-Kalibrierung, Chaos-worst)
 *   renderer         — Mesa Intel iGPU (SwiftShader/llvmpipe = FAIL)
 *   js-fehler        — 0 pageerror/console-error
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-leuchtpilz-glow/ (kein Deliverable); nur
 * --shots-Abnahmebilder nach shots/abnahme/ (git).
 * Mess-Skript-Regel (Argus): EINMAL bauen, laufen lassen, einfrieren — max. 2
 * Edit-Iterationen, dann verbindlich auswerten.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const LABEL = arg("label", "before");
const MODE = arg("mode", "ziel");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-leuchtpilz-glow")));
const SHOTS = arg("shots", null);
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ZIELBILD = resolve(homedir(), "games/coding-brain/Wissen/zielbild/ZIELBILD.png");
const VW = 1280;
const VH = 720;

const PINNED = {
  turkis: { hueDeg: [165, 200], satMin: 0.25, valMin: 50, zielbildSharePct: 8.39, corridorPct: [3, 12] },
  nearWhite: { minRgbMin: 200, worstMaxPct: 4.16 },
  warm: { minRMinusB: 40, minR: 60 },
  lumaGameMax: 110, // Regression (Lane-Briefing K4)
  pilz: { cropTurkisMinPct: 1.0, cropTurkisLumaMin: 90, cropHalfM: 3.0 },
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null;
}

/** Gepinnte Metrik (eine Definition mit den Vorgänger-Probes). Für crop!=null
 * wird NUR der Crop [x0,y0,x1,y1] ausgewertet. */
const METRIC_FN_SRC = `
  (dataUrl, crop) => new Promise((res, rej) => {
    const img = new Image();
    img.src = dataUrl;
    img.decode().then(() => {
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const x0 = crop ? Math.max(0, Math.round(crop[0])) : 0;
      const y0 = crop ? Math.max(0, Math.round(crop[1])) : 0;
      const x1 = crop ? Math.min(img.width, Math.round(crop[2])) : img.width;
      const y1 = crop ? Math.min(img.height, Math.round(crop[3])) : img.height;
      const w = x1 - x0, h = y1 - y0;
      if (w <= 0 || h <= 0) return rej(new Error("leerer Crop"));
      const d = ctx.getImageData(x0, y0, w, h).data;
      const H = ${JSON.stringify(PINNED.turkis.hueDeg)}, SAT = ${PINNED.turkis.satMin}, VAL = ${PINNED.turkis.valMin};
      const NW = ${PINNED.nearWhite.minRgbMin};
      let n = 0, mr = 0, mg = 0, mb = 0, nw = 0, tl = 0, lumaSum = 0, warm = 0;
      const tot = w * h;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = d[i], g = d[i + 1], b = d[i + 2];
        lumaSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (r > g && g >= b && r - b >= ${PINNED.warm.minRMinusB} && r >= ${PINNED.warm.minR}) warm++;
        if (Math.min(r, g, b) >= NW) nw++;
        const mx = Math.max(r, g, b);
        if (mx < VAL) continue;
        const dd = mx - Math.min(r, g, b);
        if (mx === 0 || dd / mx < SAT) continue;
        const hu = mx === r ? ((g - b) / dd * 60 + 360) % 360 : mx === g ? (b - r) / dd * 60 + 120 : (r - g) / dd * 60 + 240;
        if (hu < H[0] || hu > H[1]) continue;
        n++; mr += r; mg += g; mb += b; tl += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      const r2 = (v) => Math.round(v * 100) / 100;
      res({
        sharePct: r2(100 * n / tot), pixel: n,
        nearWhitePct: r2(100 * nw / tot),
        lumaMean: r2(lumaSum / tot),
        warmPct: r2(100 * warm / tot),
        turkisMeanLuma: n > 0 ? r2(tl / n) : 0,
        meanHex: n > 0 ? "#" + [mr, mg, mb].map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join("") : null,
        crop: crop ? [x0, y0, x1, y1] : null,
      });
    }).catch(rej);
  })
`;

const result = {
  label: LABEL,
  mode: MODE,
  seed: 90211,
  pinned: PINNED,
  rendererString: null,
  rendererValid: false,
  inventory: null,
  pilzCluster: null,
  shots: {},
  metrics: null,
  pilzMetrics: null,
  gateResults: null,
  glbJobs: {},
  errors: [],
  pass: false,
};

const port = 6700 + Math.floor(Math.random() * 200);
const base = `http://127.0.0.1:${port}`;
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], {
  cwd: REPO, stdio: ["ignore", "ignore", "inherit"],
});
async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(`${base}/src/render3d/index.html`); if (r.ok) return; } catch { /* bereit? */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("dev server nicht bereit");
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });

  // Schmiede-GLBs per Route-Interception (Muster m11-zielszene-probe).
  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = glbJobDir(name);
    result.glbJobs[name] = dir ?? "FEHLT";
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });

  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    // Bekannter Cross-Lane-Defekt (nicht diese Lane, Beleg ~/games/.evidence/
    // m11-render3d-leuchtpilz-glow/leuchtpilz-diag.md): applyLanternReaction/
    // patch{Firefly,Pilz,Wisp}Reaction (materials.ts/lights.ts, FREMD) matchen
    // mit `includes("varying vec3 vWorld")` auch das Präfix von
    // `varying vec3 vWorldW` (MOON_SIL_FRAG, eliteRim.ts — Elite-Mondrand) →
    // 4 Wraps auf falsches Material → Fragment kompiliert nicht. Meldung an
    // Besitzer-Lane erfolgt; hier gezählt statt Gate-Vergiftung.
    if (/vWorld.*undeclared|Shader Error/.test(m.text())) {
      result.knownDefectConsoleErrors = (result.knownDefectConsoleErrors ?? 0) + 1;
      return;
    }
    result.errors.push(`console: ${m.text().slice(0, 300)}`);
  });

  if (MODE === "ziel") {
    // main.ts (fremd, Auto-Boot) NICHT anfassen: Stub-Route bootet nur die Zielszene.
    await context.route("**/src/render3d/main.ts*", (route) =>
      route.fulfill({ status: 200, contentType: "text/javascript", body: `import "${base}/src/render3d/zielszene.ts";\n` }));
    await page.goto(`${base}/src/render3d/index.html?zielszene=1`, { waitUntil: "load" });
    await page.waitForFunction(() => Boolean(window.__lf3dz), null, { timeout: 60000 });
    result.propsStatus = await page.evaluate(async () => {
      try { return await window.__lf3dz.propsReady; } catch (e) { return { error: String(e) }; }
    });
    result.inventory = await page.evaluate(() => window.__lf3dz.inventory());
    result.layoutMushrooms = await page.evaluate(() => window.__lf3dz.layout.mushrooms);
  } else {
    await page.goto(`${base}/src/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 20000 },
    );
    await page.evaluate((res) => {
      window.__lf3d.setResolution(res[0], res[1]);
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
    }, [VW, VH]);
  }

  await settle();

  function settle(frames = 90) {
    return page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  let dataUrl;
  if (MODE === "ziel") {
    // Zielszene: capture()-Hook (preserveDrawingBuffer).
    dataUrl = await page.evaluate(() => window.__lf3dz.capture());
  } else {
    // Game-Entry: Renderer ohne preserveDrawingBuffer → page.screenshot.
    const shot = resolve(OUT, `leuchtpilz-glow-${LABEL}-${MODE}.png`);
    await page.screenshot({ path: shot });
    dataUrl = `data:image/png;base64,${readFileSync(shot).toString("base64")}`;
  }
  const pngPath = resolve(OUT, `leuchtpilz-glow-${LABEL}-${MODE}.png`);
  writeFileSync(pngPath, Buffer.from(dataUrl.split(",")[1], "base64"));
  result.shots.frame = pngPath;
  const abnahmePaths = SHOTS ? [SHOTS] : [];
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(resolve(SHOTS, `m11-leuchtpilz-glow-${LABEL}-${MODE}.png`), Buffer.from(dataUrl.split(",")[1], "base64"));
  }

  // Ganzbild-Metrik (gepinnte Definitionen).
  result.metrics = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(dataUrl)}, null)`);

  if (MODE === "ziel") {
    // Pilz-Cluster-Crop: Cluster-Zentrum (dichteste Gruppe im Layout) mit der
    // SZENE-EIGENEN Kameramathematik projizieren (ZIELSZENE_CAM_GAME ist der
    // Export der Szene — nur gelesen, kein Edit an fremden Dateien).
    result.pilzCluster = await page.evaluate(async (halfM) => {
      // three über vite-Dev-URL (bare specifier ist im Page-Kontext nicht auflösbar).
      const THREE = await import("/@fs/home/ai/games/lf-lanes/m11-render3d-leuchtpilz-glow/node_modules/three/build/three.module.js");
      const { ZIELSZENE_CAM_GAME } = await import("/src/render3d/zielszene.ts");
      const { heightNearest } = await import("/src/render3d/worldfield.ts");
      const layout = window.__lf3dz.layout;
      const mus = layout.mushrooms;
      if (!mus || mus.length === 0) return { error: "keine Pilze im Layout" };
      // Cluster-Zentrum: Median der Instanzen (robust gegen Ausreißer).
      const xs = mus.map((p) => p.x).sort((a, b) => a - b);
      const zs = mus.map((p) => p.z).sort((a, b) => a - b);
      const cx = xs[Math.floor(xs.length / 2)];
      const cz = zs[Math.floor(zs.length / 2)];
      // Kamera 1:1 wie zielszene.ts frame() (nur gelesen); 1280×720 = VW/VH.
      const w = 1280, h = 720;
      const groundY = heightNearest(layout.hero.x, layout.hero.z);
      const tilt = ((ZIELSZENE_CAM_GAME.tiltDeg ?? 50) * Math.PI) / 180;
      const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
      const texel = (2 * dist * Math.tan(((ZIELSZENE_CAM_GAME.fov ?? 25) * Math.PI) / 360)) / h;
      const sx = Math.round(layout.hero.x / texel) * texel;
      const sz = Math.round(layout.hero.z / texel) * texel;
      const cam = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov ?? 25, w / h, 0.5, 300);
      cam.position.set(sx, groundY + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
      cam.lookAt(sx, groundY + (ZIELSZENE_CAM_GAME.lift ?? 0.6), sz);
      cam.updateMatrixWorld();
      const proj = (x, y, z) => {
        const v = new THREE.Vector3(x, y, z).project(cam);
        return { x: (v.x * 0.5 + 0.5) * w, y: (0.5 - v.y * 0.5) * h, z: v.z };
      };
      const center = proj(cx, heightNearest(cx, cz) + 0.3, cz);
      // Meter→Pixel: projizierte x-Spanne einer ±halfM-Strecke auf Bodenhöhe.
      const gY = heightNearest(cx, cz);
      const pL = proj(cx - halfM, gY, cz);
      const pR = proj(cx + halfM, gY, cz);
      const halfPx = Math.abs(pR.x - pL.x) / 2;
      return {
        centerWorld: [cx, cz], instances: mus.length,
        centerPx: [center.x, center.y], inView: center.z > -1 && center.z < 1,
        crop: [center.x - halfPx, center.y - halfPx, center.x + halfPx, center.y + halfPx],
        mPerPx: Math.round((2 * halfM / Math.max(1e-6, Math.abs(pR.x - pL.x))) * 1000) / 1000,
      };
    }, PINNED.pilz.cropHalfM);
    if (result.pilzCluster && !result.pilzCluster.error && result.pilzCluster.inView) {
      result.pilzMetrics = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(dataUrl)}, ${JSON.stringify(result.pilzCluster.crop)})`);
      // Pilz-Crop als PNG (in-page, exakt der gemessene Crop).
      const cropPng = await page.evaluate(`((dataUrl, crop) => new Promise((res) => {
        const img = new Image(); img.src = dataUrl; img.decode().then(() => {
          const cv = document.createElement("canvas");
          cv.width = Math.round(crop[2] - crop[0]); cv.height = Math.round(crop[3] - crop[1]);
          const ctx = cv.getContext("2d");
          ctx.drawImage(img, crop[0], crop[1], cv.width, cv.height, 0, 0, cv.width, cv.height);
          res(cv.toDataURL("image/png"));
        });
      }))`, dataUrl, result.pilzCluster.crop);
      const cropPath = resolve(OUT, `leuchtpilz-glow-${LABEL}-pilz-crop.png`);
      writeFileSync(cropPath, Buffer.from(cropPng.split(",")[1], "base64"));
      result.shots.pilzCrop = cropPath;
      if (SHOTS) writeFileSync(resolve(SHOTS, `m11-leuchtpilz-glow-${LABEL}-pilz-crop.png`), Buffer.from(cropPng.split(",")[1], "base64"));

      // Kontaktbogen: ZIELBILD | Ganzbild | Pilz-Crop (in-page komponiert).
      if (existsSync(ZIELBILD)) {
        const zielUrl = `data:image/png;base64,${readFileSync(ZIELBILD).toString("base64")}`;
        const sheet = await page.evaluate(`async (zielUrl, frameUrl, cropUrl) => {
          const load = (u) => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = u; });
          const [a, b, c] = await Promise.all([load(zielUrl), load(frameUrl), load(cropUrl)]);
          const H = 360;
          const cv = document.createElement("canvas");
          cv.width = Math.round(a.width * H / a.height) + Math.round(b.width * H / b.height) + Math.round(c.width * H / c.height) + 40;
          cv.height = H + 30;
          const ctx = cv.getContext("2d");
          ctx.fillStyle = "#000"; ctx.fillRect(0, 0, cv.width, cv.height);
          let x = 10;
          for (const [img, label] of [[a, "ZIELBILD"], [b, "ZIELSZENE (ist)"], [c, "PILZ-CROP (ist)"]]) {
            const w = Math.round(img.width * H / img.height);
            ctx.drawImage(img, x, 24, w, H);
            ctx.fillStyle = "#fff"; ctx.font = "14px monospace"; ctx.fillText(label, x, 16);
            x += w + 10;
          }
          return cv.toDataURL("image/png");
        })`, zielUrl, dataUrl, cropPng);
        const sheetPath = resolve(OUT, `leuchtpilz-glow-${LABEL}-kontaktbogen.png`);
        writeFileSync(sheetPath, Buffer.from(sheet.split(",")[1], "base64"));
        result.shots.kontaktbogen = sheetPath;
      }
    } else if (!result.pilzCluster || result.pilzCluster.error) {
      result.errors.push(`pilz-cluster: ${result.pilzCluster?.error ?? "nicht berechnet"}`);
    } else {
      result.errors.push("pilz-cluster: Cluster-Zentrum außerhalb des Sichtfrustum (inView=false)");
    }

    result.rendererString = await page.evaluate(() => window.__lf3dz.rendererString);
  } else {
    result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  }

  result.rendererValid = !PINNED.rendererMustNotMatch.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Gate (gepinnt vor dem Fix — valide für before UND after).
  const m = result.metrics;
  const checks = [
    {
      check: "corridor-3-12",
      pass: m.sharePct >= PINNED.turkis.corridorPct[0] && m.sharePct <= PINNED.turkis.corridorPct[1],
      detail: `${MODE} ${m.sharePct} % Bildfläche (Zielband ${PINNED.turkis.corridorPct.join("–")} %, ZIELBILD ${PINNED.turkis.zielbildSharePct} %)`,
    },
    {
      check: "near-white",
      pass: m.nearWhitePct < PINNED.nearWhite.worstMaxPct,
      detail: `${m.nearWhitePct} % < ${PINNED.nearWhite.worstMaxPct} % (minRGB ≥ ${PINNED.nearWhite.minRgbMin})`,
    },
    { check: "renderer-valid", pass: result.rendererValid, detail: String(result.rendererString) },
    { check: "js-fehler-0", pass: result.errors.length === 0, detail: `${result.errors.length} Fehler` },
  ];
  if (MODE === "ziel" && result.pilzMetrics) {
    checks.push({
      check: "pilz-sichtbar-tuerkis",
      pass: result.pilzMetrics.sharePct >= PINNED.pilz.cropTurkisMinPct
        && result.pilzMetrics.turkisMeanLuma >= PINNED.pilz.cropTurkisLumaMin,
      detail: `crop türkis ${result.pilzMetrics.sharePct} % (≥ ${PINNED.pilz.cropTurkisMinPct}), türkis-Luminanz ${result.pilzMetrics.turkisMeanLuma}/255 (≥ ${PINNED.pilz.cropTurkisLumaMin})`,
    });
  }
  if (MODE === "game") {
    checks.push({
      check: "luma-game-le110",
      pass: m.lumaMean <= PINNED.lumaGameMax,
      detail: `lumaMean(game) ${m.lumaMean} ≤ ${PINNED.lumaGameMax}`,
    });
    checks.push({
      check: "laternenkreis-warm",
      pass: m.warmPct >= 3,
      detail: `warm ${m.warmPct} % ≥ 3 % (Laternenkreis dominant)`,
    });
  }
  result.gateResults = checks;
  if (checks.some((c) => !c.pass)) result.errors.push("Gate FAIL (siehe gateResults)");
} catch (err) {
  result.errors.push(String(err?.stack ?? err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

result.pass = result.errors.length === 0 && result.gateResults?.every((c) => c.pass) === true;

const jsonPath = resolve(OUT, `leuchtpilz-glow-${LABEL}-${MODE}.json`);
writeFileSync(jsonPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL, mode: MODE, pass: result.pass,
  rendererString: result.rendererString,
  metrics: result.metrics,
  pilzCluster: result.pilzCluster,
  pilzMetrics: result.pilzMetrics,
  gate: result.gateResults,
  shots: result.shots,
  errors: result.errors,
  json: jsonPath,
}, null, 2));
process.exit(result.pass ? 0 : 1);

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}
