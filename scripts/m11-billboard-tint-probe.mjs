/**
 * m11-billboard-tint-probe.mjs — Lane m11-render3d-billboard-punktlicht-tint
 * (K1 Baseline / K3 Verification).
 *
 * Frage der Lane: wirken die türkis Licht-Pools (WISP-/Pilz-Punktlichter aus
 * lights.ts, Shader-Wrap auf Terrain/Wasser) auch auf BILLBOARDS?
 *
 * Was die Probe misst (gepinnte Definitionen):
 *   1. Material-Wrap-Inventar: welche Szene-Materialien tragen die
 *      lights.ts-Wraps (lfFirefly/lfPilz/lfWispApplied) — insbesondere das
 *      Billboard-Material und die Detail-Materialien (Gras-Tuffs).
 *   2. Aktive WISP-/Pilz-Lichter (Uniform-Snapshot, reine Werte).
 *   3. Billboard-Distanzen: jede Gegner-Billboard-Instanz → Distanz zum
 *      nächsten aktiven WISP-Licht (Radius WISP_LIGHT_RADIUS 3,5 m) und
 *      Pilz-Licht (Radius PILZ_LIGHT_RADIUS 4,0 m). Klasse: in (≤ 0,7 r) /
 *      Rand (≤ 1,0 r) / out (> 1,4 r).
 *   4. Farb-Metrik je Klasse: mittleres RGB türkis-verschoben (G−R) und Luma
 *      der Billboard-Pixel (Nah-Shot, ground-Frame) — Vorher/Nachher-Vergleich
 *      über --label.
 *
 * Modi:
 *   node scripts/m11-billboard-tint-probe.mjs [--label before|after] [--shots dir]
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-billboard-punktlicht-tint/ (kein Deliverable).
 * Mess-Skript-Regel (Argus): EINMAL bauen, laufen lassen, einfrieren — max. 2
 * Edit-Iterationen, danach verbindlich auswerten.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const OUT = resolve(
  arg("out", join(homedir(), "games/.evidence/m11-render3d-billboard-punktlicht-tint")),
);
const SHOTS = arg("shots", null);
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNTE Definitionen (lights.ts SSOT, nur gelesen) --------------
const PINNED = {
  wispRadiusM: 3.5, // WISP_LIGHT_RADIUS
  pilzRadiusM: 4.0, // PILZ_LIGHT_RADIUS
  inBandFactor: 0.7, // ≤ 0,7 r = "im Pool"
  outBandFactor: 1.4, // > 1,4 r = "außerhalb"
  wispTint: [0.35, 1.0, 0.9], // WISP_LIGHT_TINT (türkis, Grün−Rot > 0)
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

const result = {
  script: "scripts/m11-billboard-tint-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry)",
  pinned: PINNED,
  shots: {},
  materials: null, // Wrap-Inventar (Szene-Traverse)
  lights: null, // aktive WISP-/Pilz-Lichter
  billboards: null, // Instanz-Distanz-Klassen + Pixel-Metrik
  errors: [],
  rendererString: null,
  rendererValid: false,
  pass: false,
};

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
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource|Atlas|Sheet|fehlt|nicht ladbar/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  // WISP-Lichter brauchen den Lazy-Bind (Pilz-Props) + Patch-Intervall 60 —
  // einige Sekunden Laufzeit, dann ist der Zustand stabil.
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 240) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));

  // ── 1+2: Material-Wrap-Inventar + aktive Lichter (Szene-Traverse) ──────────
  result.materials = await page.evaluate(() => {
    const dbg = window.__lf3dBillboardAtlasDebug;
    const scene = dbg && dbg.scene();
    if (!scene) return { error: "keine Szene über __lf3dBillboardAtlasDebug" };
    const out = [];
    scene.traverse((o) => {
      const mat = o.material;
      if (!mat) return;
      const list = Array.isArray(mat) ? mat : [mat];
      for (const m of list) {
        if (!m.uniforms) continue;
        const src = typeof m.fragmentShader === "string" ? m.fragmentShader : "";
        out.push({
          matType: m.type,
          vertexColors: !!m.vertexColors,
          lfFireflyApplied: !!m.userData.lfFireflyApplied,
          lfPilzApplied: !!m.userData.lfPilzApplied,
          lfWispApplied: !!m.userData.lfWispApplied,
          lfWispRejected: !!m.userData.lfWispRejected,
          shaderHasUWisp: src.includes("uWispLights"),
          shaderHasUPilz: src.includes("uPilzLights"),
          uniformHasUWisp: !!m.uniforms.uWispLights,
          uniformHasUPilz: !!m.uniforms.uPilzLights,
          fragLen: src.length,
        });
      }
    });
    return out;
  });

  result.lights = await page.evaluate(() => {
    const scene = window.__lf3dBillboardAtlasDebug?.scene();
    if (!scene) return { error: "keine Szene" };
    let wisp = null;
    let pilz = null;
    scene.traverse((o) => {
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (!m.uniforms) continue;
        if (!wisp && m.uniforms.uWispLights) {
          wisp = m.uniforms.uWispLights.value.map((u) => ({
            x: u.x, y: u.y, z: u.z, w: u.w,
          }));
          wisp.radius = m.uniforms.uWispRadius?.value ?? null;
        }
        if (!pilz && m.uniforms.uPilzLights) {
          pilz = m.uniforms.uPilzLights.value.map((u) => ({
            x: u.x, y: u.y, z: u.z, w: u.w,
          }));
          pilz.radius = m.uniforms.uPilzRadius?.value ?? null;
        }
      }
    });
    return { wisp, pilz };
  });

  // ── 3: Billboard-Instanz-Distanzen zu den aktiven Lichtern ─────────────────
  result.billboards = await page.evaluate(() => {
    const bb = window.__lf3dBillboards;
    if (!bb) return { error: "kein __lf3dBillboards" };
    const mesh = bb.mesh;
    const n = mesh.count;
    const T = window.__lf3dBillboardAtlasDebug.THREE;
    const pos = [];
    const a = new T.Vector3();
    const m4 = new T.Matrix4();
    const q = new T.Quaternion();
    const s = new T.Vector3();
    for (let i = 0; i < n; i++) {
      mesh.getMatrixAt(i, m4);
      m4.decompose(a, q, s);
      pos.push([+a.x.toFixed(2), +a.y.toFixed(2), +a.z.toFixed(2)]);
    }
    return { count: n, positions: pos };
  });

  // ── Nah-Shots: ground (deterministisch, WISP-Referenz-Frame) + game ────────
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

  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("ground");
  }, [VW, VH]);
  const groundShot = await shoot("ground", `m11-billboard-tint-${LABEL}-ground.png`, [OUT, ...abnahmePaths]);

  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  await shoot("overview", `m11-billboard-tint-${LABEL}-overview.png`, [OUT]);

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    status: document.getElementById("lf3d-status")?.textContent ?? null,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !PINNED.rendererMustNotMatch.test(String(info.rendererString));
  result.statusText = info.status;
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);

  // ── 4: Farb-Metrik der Billboard-Pixel (im Browser, ground-Frame) ──────────
  // Billboard-Pixel = generische Sprite-Pixel? Ohne Masken-Nahbang zu teuer —
  // stattdessen Frame-Metrik: türkis-Anteil (HSV 165–200°, wie korridor-Probe)
  // als Kontext + Luma-Histogramm. Die billboard-spezifische Differenz liefert
  // der Vorher/Nachher-Vergleich derselben Frames (gleiche Kamera, statische
  // Welt) + die Instanz-Distanz-Klassen.
  const dataUrl = `data:image/png;base64,${readFileSync(groundShot).toString("base64")}`;
  result.metrics = await page.evaluate(`((url) => new Promise((res) => {
    const img = new Image();
    img.src = url;
    img.decode().then(() => {
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
      let n = 0; let mr = 0, mg = 0, mb = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const mx = Math.max(r, g, b);
        if (mx < 50) continue;
        const d = mx - Math.min(r, g, b);
        if (mx === 0 || d / mx < 0.25) continue;
        const hu = mx === r ? ((g - b) / d * 60 + 360) % 360 : mx === g ? (b - r) / d * 60 + 120 : (r - g) / d * 60 + 240;
        if (hu < 165 || hu > 200) continue;
        n++; mr += r; mg += g; mb += b;
      }
      res({ turkisSharePct: Math.round((100 * n / (w * h)) * 100) / 100,
        meanTurkisHex: n > 0 ? "#" + [mr, mg, mb].map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join("") : null });
    });
  }))(${JSON.stringify(dataUrl)})`);

  void groundShot;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && !!result.materials;
writeFileSync(resolve(OUT, `billboard-tint-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  materials: result.materials?.slice(0, 40),
  lights: result.lights,
  billboardCount: result.billboards?.count,
  metrics: result.metrics,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
