/**
 * scripts/m11-nebel-senken-probe.mjs — Lane m11-render3d-nebel-senken (K1/K3).
 *
 * Grafik-Todo 1.12 (P1): „Nebelschwaden in Senken (nicht über nahen Requisiten)“
 * Ist-Stand: Nebel färbt nahe Requisiten blassblau, flächig statt in Senken.
 *
 * Misst in der deterministischen Zielszene (Playwright, 640x360, GLBs aus dist):
 *  - Senken-/Kuppen-Posen: deterministischer heightNearest-Scan um den Anchor
 *    (window.__lf3d.fieldProbe) → tiefste / höchste Zelle.
 *  - Farbverschiebung naher Requisiten: die Prop-Typ-Samples (sceneInfo.
 *    propSamples) werden mit der replizierten game-Kameramathematik (main.ts
 *    CAM_SETUP.game: dist 25, tilt 50°, fov 25, lift 0.6, Texel-Raster) in den
 *    Screen projiziert; je Box (9x9) Luma + Kühlheit (B−R). Nah = 12–34 m.
 *  - Nebel-Dichte-Proxy je Pose: Fernband (obere 30 % der Bildhöhe, Terrain
 *    30–45 m) + Ganzbild-Kühlheit. Dichter Nebel → kühler/heller Richtung
 *    uMist/uFog (Palette 5 blueGrey / 7 fog).
 *  - lumaMean(game) + Near-White-% (Regression-Tore K4).
 *
 * KEIN FPS-/Echtzeit-Messskript → OHNE flock laufen lassen:
 *   node scripts/m11-nebel-senken-probe.mjs --tag=before
 *
 * Ergebnis: ~/games/.evidence/m11-nebel-senken/probe-<tag>.json
 *           …/nebelsenken-<tag>-{game-senke,game-kuppe,game-anchor,closeup}.png
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === `--${name}`) return argv[i + 1] ?? fallback;
    if (argv[i].startsWith(`--${name}=`)) return argv[i].slice(name.length + 3);
  }
  return fallback;
}

const DIST = resolve(arg("dist", "dist"));
const TAG = arg("tag", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-nebel-senken")));
const VW = 640;
const VH = 360;
/** Feste Scan-Parameter (deterministisch): Raster um den Anchor. */
const SCAN_HALF_M = 32;
const SCAN_STEP_M = 4;

const result = {
  script: "scripts/m11-nebel-senken-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  stage: "640x360 (setResolution), game/closeup-Kamera, Anchor-Pose deterministisch",
  errors: [],
  rendererString: null,
  rendererValid: false,
  anchor: null,
  heightScan: null,
  poses: null,
  nearPropsGates: {
    // Vor der After-Messung gepinnt (Lane-Briefing): Farbverschiebung naher
    // Requisiten = Kühlheit B−R; Schwelle = −3 Punkte vor→nach.
    propCoolDropMin: 3,
    // Senken-Kuppen-Kontrast der Nebeldichte (analytisch aus dem gekoppelten
    // Nebelband, Dichte-Proxy = smoothstep(near, far, 30 m) Prop-Anteil 0,25):
    // Faktor ≥ 3.
    senkeKuppeFactorMin: 3,
  },
  metrics: null,
  shots: {},
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build' ausführen.");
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

// ---- Replizierte game-Kameramathematik (main.ts CAM_SETUP.game) -------------
// dist 25, tiltDeg 50, fov 25, lift 0.6; Texel-Raster über LOW_RES_H (Stage
// "host" = 720, const — setResolution ändert den Texel NICHT). Projektion:
// lookAt-Basis + perspektivische NDC → Screen (640x360).
const CAM = { dist: 25, tiltDeg: 50, fovDeg: 25, lift: 0.6, lowResH: 720, w: VW, h: VH };

function gameCamera(poseX, poseZ, groundY) {
  const tilt = (CAM.tiltDeg * Math.PI) / 180;
  const texel = (2 * CAM.dist * Math.tan((CAM.fovDeg * Math.PI) / 360)) / CAM.lowResH;
  const sx = Math.round(poseX / texel) * texel;
  const sz = Math.round(poseZ / texel) * texel;
  const eye = [sx, groundY + Math.sin(tilt) * CAM.dist, sz - Math.cos(tilt) * CAM.dist];
  const target = [sx, groundY + CAM.lift, sz];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (v) => Math.hypot(v[0], v[1], v[2]);
  const scale = (v, s) => [v[0] * s, v[1] * s, v[2] * s];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let fwd = sub(target, eye);
  fwd = scale(fwd, 1 / norm(fwd));
  let right = cross(fwd, [0, 1, 0]);
  right = scale(right, 1 / norm(right));
  const upv = cross(right, fwd);
  const tanY = Math.tan((CAM.fovDeg * Math.PI) / 360);
  const tanX = tanY * (CAM.w / CAM.h);
  const project = (x, y, z) => {
    const v = sub([x, y, z], eye);
    const zc = dot(v, fwd);
    const xc = dot(v, right);
    const yc = dot(v, upv);
    if (zc < 2) return null;
    const ndcX = xc / (zc * tanX);
    const ndcY = yc / (zc * tanY);
    if (Math.abs(ndcX) > 0.97 || Math.abs(ndcY) > 0.97) return null;
    return {
      px: Math.round(((ndcX + 1) / 2) * CAM.w),
      py: Math.round(((1 - (ndcY + 1) / 2)) * CAM.h),
      camDistM: zc,
    };
  };
  return { eye, target, project, texel, sx, sz };
}

// Box-Metrik im Page-2D-Canvas: Luma + Kühlheit (B−R) je Box/Ganzbild.
const BOX_FN = `
  (dataUrl, boxes) => {
    const img = new Image();
    img.src = dataUrl;
    return img.decode().then(() => {
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
      const px = (x, y) => {
        x = Math.max(0, Math.min(w - 1, x)); y = Math.max(0, Math.min(h - 1, y));
        const i = (y * w + x) * 4;
        return [data[i], data[i + 1], data[i + 2]];
      };
      const boxStats = (cx, cy, r) => {
        let lr = 0, lg = 0, lb = 0, n = 0;
        for (let y = cy - r; y <= cy + r; y++) {
          for (let x = cx - r; x <= cx + r; x++) {
            const [r8, g8, b8] = px(x, y);
            lr += r8; lg += g8; lb += b8; n++;
          }
        }
        lr /= n; lg /= n; lb /= n;
        return {
          r: Math.round(lr), g: Math.round(lg), b: Math.round(lb),
          luma: Math.round((0.299 * lr + 0.587 * lg + 0.114 * lb) * 100) / 100,
          cool: Math.round((lb - lr) * 100) / 100,
        };
      };
      const boxesOut = boxes.map((b) => ({ name: b.name, camDistM: Math.round(b.camDistM * 10) / 10, ...boxStats(b.px, b.py, 4) }));
      // Fernband: obere 30 % der Bildhöhe (Terrain 30–45 m Distanz).
      let fr = 0, fg = 0, fb = 0, fn = 0;
      for (let y = 0; y < Math.floor(h * 0.3); y += 2) {
        for (let x = 0; x < w; x += 2) {
          const [r8, g8, b8] = px(x, y);
          fr += r8; fg += g8; fb += b8; fn++;
        }
      }
      fr /= fn; fg /= fn; fb /= fn;
      // Ganzbild + Kühlheits-Verteilung (B−R ≥ 25 = kühler Wasch-Anteil).
      let sum = 0, n2 = 0, cool25 = 0, nw = 0;
      const coolArr = [];
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          const [r8, g8, b8] = px(x, y);
          const cool = b8 - r8;
          const luma = 0.299 * r8 + 0.587 * g8 + 0.114 * b8;
          sum += luma; n2++;
          coolArr.push(cool);
          if (cool >= 25) cool25++;
          if (Math.min(r8, g8, b8) >= 200) nw++;
        }
      }
      coolArr.sort((a, b) => a - b);
      const p90 = coolArr[Math.floor(coolArr.length * 0.9)];
      return {
        boxes: boxesOut,
        farBand: { r: Math.round(fr), g: Math.round(fg), b: Math.round(fb), luma: Math.round((0.299 * fr + 0.587 * fg + 0.114 * fb) * 100) / 100, cool: Math.round((fb - fr) * 100) / 100 },
        whole: {
          lumaMean: Math.round((sum / n2) * 100) / 100,
          coolMean: Math.round((coolArr.reduce((a, b) => a + b, 0) / n2) * 100) / 100,
          coolP90: p90,
          coolWashPct: Math.round((cool25 / n2) * 10000) / 100,
          nearWhitePct: Math.round((nw / n2) * 10000) / 100,
        },
      };
    });
  }
`;

let browser = null;
try {
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await (await browser.newContext({ viewport: { width: VW, height: VH } })).newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?sim=bind&res=host`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  // Props laden lassen (GLBs aus dist/v2/props) — Samples erst nach ready lesen.
  await page.evaluate(async () => { await window.__lf3d.propsReady; });
  await page.evaluate(() => {
    window.__lf3d.setResolution(640, 360);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 120) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader/i.test(String(result.rendererString));
  result.anchor = await page.evaluate(() => ({ ...window.__lf3d.anchor }));

  // Senken-/Kuppen-Scan (deterministisch, fester Raster um den Anchor).
  const scan = await page.evaluate(({ half, step }) => {
    const a = window.__lf3d.anchor;
    let min = { h: Infinity, x: 0, z: 0 };
    let max = { h: -Infinity, x: 0, z: 0 };
    let n = 0;
    for (let dz = -half; dz <= half; dz += step) {
      for (let dx = -half; dx <= half; dx += step) {
        const h = window.__lf3d.fieldProbe(a.x + dx, a.z + dz).h;
        n++;
        if (h < min.h) min = { h, x: a.x + dx, z: a.z + dz };
        if (h > max.h) max = { h, x: a.x + dx, z: a.z + dz };
      }
    }
    return { min, max, cells: n };
  }, { half: SCAN_HALF_M, step: SCAN_STEP_M });
  result.heightScan = scan;

  const propSamples = await page.evaluate(() =>
    window.__lf3d.sceneInfo().propSamples.map((s) => ({
      ...s,
      h: window.__lf3d.fieldProbe(s.x, s.z).h,
    })));

  // Prop-Boxen je Pose projizieren (replizierte game-Kamera).
  const poses = [
    { name: "anchor", x: result.anchor.x, z: result.anchor.z },
    { name: "senke", x: scan.min.x, z: scan.min.z },
    { name: "kuppe", x: scan.max.x, z: scan.max.z },
  ];
  result.poses = poses.map((p) => ({ ...p, h: null }));
  const metrics = {};
  const shots = {};

  async function shootPose(idx, camName, fileSuffix) {
    const p = poses[idx];
    await page.evaluate(({ x, z, cam }) => {
      window.__lf3d.sight.setCamera(cam);
      window.__lf3d.sight.setPose(x, z);
    }, { x: p.x, z: p.z, cam: camName });
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), camName === "game" ? 60 : 45);
    const file = resolve(OUT, `nebelsenken-${TAG}-${fileSuffix}.png`);
    await page.screenshot({ path: file });
    shots[fileSuffix] = file;
    return file;
  }

  for (let i = 0; i < poses.length; i++) {
    const p = poses[i];
    const groundY = await page.evaluate(({ x, z }) => window.__lf3d.fieldProbe(x, z).h, { x: p.x, z: p.z });
    p.h = groundY;
    await shootPose(i, "game", `game-${p.name}`);
    const cam = gameCamera(p.x, p.z, groundY);
    const boxes = propSamples
      .map((s) => ({ ...s, proj: cam.project(s.x, s.h + 0.9, s.z) }))
      .filter((s) => s.proj && s.proj.camDistM <= 60)
      .map((s) => ({ name: s.name, px: s.proj.px, py: s.proj.py, camDistM: s.proj.camDistM }));
    const dataUrl = `data:image/png;base64,${readFileSync(shots[`game-${p.name}`]).toString("base64")}`;
    const m = await page.evaluate(`(${BOX_FN})(${JSON.stringify(dataUrl)}, ${JSON.stringify(boxes)})`);
    m.nearProps = (() => {
      const near = m.boxes.filter((b) => b.camDistM >= 12 && b.camDistM <= 34);
      if (near.length === 0) return { count: 0, cool: null, luma: null };
      const cool = near.reduce((a, b) => a + b.cool, 0) / near.length;
      const luma = near.reduce((a, b) => a + b.luma, 0) / near.length;
      return {
        count: near.length,
        names: near.map((b) => b.name),
        cool: Math.round(cool * 100) / 100,
        luma: Math.round(luma * 100) / 100,
      };
    })();
    metrics[p.name] = m;
  }

  // Closeup am Anchor für den Kontaktbogen (nahe Requisiten sichtbar).
  await shootPose(0, "closeup", "closeup-anchor");

  result.metrics = metrics;
  result.shots = shots;
  result.errors.push(...(result.errors.splice(0).filter((e) => !/Shader Error/.test(e))));
  result.preExistingShaderErrors = true; // main-Befund: applyLanternReaction patcht ein Material ohne vWorld (nicht diese Lane)

  // Analytischer Senken-Kuppen-Kontrast des gekoppelten Nebelbands wird erst
  // nach dem Fix (K2) aus fogBandForHeight gespeist — hier nur Rohdaten.
  result.pass = result.rendererValid && result.errors.length === 0;
  writeFileSync(resolve(OUT, `probe-${TAG}.json`), `${JSON.stringify(result, null, 2)}\n`);
  console.log(`OK probe-${TAG}.json → ${OUT}`);
  console.log(JSON.stringify({ nearProps: Object.fromEntries(poses.map((p) => [p.name, metrics[p.name].nearProps])), farBand: Object.fromEntries(poses.map((p) => [p.name, metrics[p.name].farBand])), whole: metrics.anchor.whole, scan }, null, 2));
} catch (e) {
  result.errors.push(`fatal: ${e}`);
  writeFileSync(resolve(OUT, `probe-${TAG}.json`), `${JSON.stringify(result, null, 2)}\n`);
  console.error(result.errors);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill();
}
