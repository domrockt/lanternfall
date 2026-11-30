/**
 * m11-billboard-tint-abnahme-probe.mjs — Lane m11-render3d-billboard-tint-abnahme
 *
 * Nachholt die offene Abnahme (K4 der Vorgänger-Lane
 * m11-render3d-billboard-punktlicht-tint) am lebenden Objekt:
 *
 * K1: deterministischer Nah-Shot mit Billboards IM türkis Licht-Pool.
 *     Ziel: ≥ 6 Billboard-Instanzen im Pool-Radius (≤ 0,7 r) im Frame,
 *     A/B-Metrik ohne NaN (Kamera-Guard — der alte NaN-Projektions-Defekt
 *     ist seit m11-render3d-main-probe-nan in main.ts root-caused/gefixt,
 *     hier gegengeprüft: Projektionsmatrix wird auf Fintheit geprüft und
 *     bei NaN mit Retry-Fenstern neu gesampelt statt still NaN zu melden).
 * K2: Pilz-Laufzeit-Inventar — Root-Cause-Sammlung für „0 aktive Pilz-Lichter
 *     trotz GLB-Routing": Szene-Traverse sammelt ALLE InstancedMesh-Materials
 *     mit Emissive ≠ 0 (Typ + emissiveHex), dazu die aktiven Pilz-Lichter.
 *
 * Methode A/B (wie Vorgänger-Probe, eingefroren — hier nur neu aufgebaut):
 *   Shot "on":  normaler Frame — geteilte WISP-/Pilz-Uniforms aktiv (NACHHER).
 *   Shot "off": Uniform-OBJEKTE des Billboard-Materials (Fingerprint uBlocks)
 *               durch Nullwert-Klone ERSETZT (VORHER — Rig schreibt nur seine
 *               eigenen Objekte, Rest unverändert).
 *   Je Billboard-Instanz: Distanz zum nächsten aktiven Licht (je ART mit
 *   eigenem Radius), Klassen in (≤ 0,7 r) / Rand (≤ 1,4 r) / out; Screen-
 *   Projektion → 9×9-Sample → mittleres |ΔRGB| + türkis-Anteil (G−R).
 *
 * KEINE FPS-/Zeit-Messung → ohne flock.
 * Belege nach ~/games/.evidence/m11-render3d-billboard-tint-abnahme/;
 * Abnahme-Bilder (Nah-Shot vor/nach) zusätzlich nach shots/abnahme/ (--abnahme).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "after");
const OUT = resolve(
  arg("out", join(homedir(), "games/.evidence/m11-render3d-billboard-tint-abnahme")),
);
const ABNAHME = process.argv.includes("--abnahme");
const SHOTS_ABNAHME = resolve("shots/abnahme");
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;
// Nah-Shot-Inszenierung: Mock-Sim (?mock=1) + Spieler-Pose AM WISP-Cluster
// (WISP_VIEW_CENTER = CAM_SETUP.ground.target, main.ts SSOT) — nur im Mock-
// Pfad gehört dem Entry der Spieler (setPose).
const WISP_VIEW_CENTER = { x: 52.8, z: 57.6 };

// ---------- GEPINNTE Definitionen (lights.ts SSOT, nur gelesen) --------------
const PINNED = {
  wispRadiusM: 3.5, // WISP_LIGHT_RADIUS
  pilzRadiusM: 4.0, // PILZ_LIGHT_RADIUS
  inBandFactor: 0.7, // ≤ 0,7 r = "im Pool" (K1-Ziel: ≥ 6 Instanzen hier)
  randBandFactor: 1.4,
  samplePx: 9,
  inPoolMin: 6, // K1-Abnahmekriterium
  camNanRetries: 4, // NaN-Guard:Retry-Fenster à 120 Frames
  camNanRetryFrames: 120,
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

const result = {
  script: "scripts/m11-billboard-tint-abnahme-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?sim=mock&mock=1 (echter Game-Entry, Mock-Sim)",
  pinned: PINNED,
  shots: {},
  lights: null,
  pilzInventory: null,
  camGuard: null,
  ab: null,
  bbMaterialsDetached: null,
  errors: [],
  rendererString: null,
  rendererValid: false,
  pass: false,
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

const port = 6000 + Math.floor(Math.random() * 300);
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
    if (/Failed to load resource|Atlas|Sheet|fehlt|nicht ladbar|THREE\.WebGLRenderer/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?sim=mock&mock=1`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  // WISP-/Pilz-Bind (Lazy-Retry-Fenster) + Chunk-Streaming um der neuen Pose.
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 240) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));

  // Nah-Shot-Inszenierung: Kamera "game" + Pose ~1,4 m neben dem Cluster,
  // danach 60 Frames für Licht-Auswahl + Gegner-Drift + Kamera-Stabilisierung.
  await page.evaluate((pose) => {
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(pose.x + 1.2, pose.z + 0.8);
  }, WISP_VIEW_CENTER);
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 60) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));

  // ── Licht-Snapshot (Uniform-Snapshot eines Materials mit uWispLights) ───────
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
          wisp = m.uniforms.uWispLights.value.map((u) => ({ x: u.x, y: u.y, z: u.z, w: u.w }));
          wisp.radius = m.uniforms.uWispRadius?.value ?? null;
        }
        if (!pilz && m.uniforms.uPilzLights) {
          pilz = m.uniforms.uPilzLights.value.map((u) => ({ x: u.x, y: u.y, z: u.z, w: u.w }));
          pilz.radius = m.uniforms.uPilzRadius?.value ?? null;
        }
      }
    });
    return { wisp, pilz };
  });

  // ── K2-Beweis: Pilz-Laufzeit-Inventar (alle leuchtenden InstancedMeshes) ────
  result.pilzInventory = await page.evaluate(() => {
    const scene = window.__lf3dBillboardAtlasDebug?.scene();
    if (!scene) return { error: "keine Szene" };
    const byEmissive = new Map();
    let instanced = 0;
    let toon = 0;
    scene.traverse((o) => {
      if (!(o.isInstancedMesh === true)) return;
      instanced++;
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (m.isMeshToonMaterial === true) toon++;
        const hex = m.emissive ? m.emissive.getHex() : null;
        if (hex == null || hex === 0) continue;
        const key = `0x${hex.toString(16).padStart(6, "0")}`;
        const rec = byEmissive.get(key) ?? { emissiveHex: key, type: m.type, meshes: 0, instances: 0, names: [] };
        rec.meshes++;
        rec.instances += o.count ?? 0;
        if (rec.names.length < 5) rec.names.push(o.name || "(unbenannt)");
        byEmissive.set(key, rec);
      }
    });
    return {
      instancedMeshes: instanced,
      toonMaterials: toon,
      byEmissive: [...byEmissive.values()],
      isPilzColorExpected: "0x3fd0c9 (lights.ts PILZ_LIGHT_COLOR)",
      runtimeEmissiveSSOT: "0x59ffe6 (props.ts PROP_PILZ_EMISSIVE via zielEmissive)",
    };
  });

  // ── Kamera-Guard (NaN-Projektions-Defekt, main-probe-nan-Gegenprobe) ────────
  async function camFinite() {
    return page.evaluate(() => {
      const cam = window.__lf3dBillboardAtlasDebug.camera();
      if (!cam) return { cam: false, finite: false, proj0: null };
      const e = cam.projectionMatrix.elements;
      const m = cam.matrixWorldInverse.elements;
      const finite = [...e, ...m].every((v) => Number.isFinite(v));
      return { cam: true, finite, proj0: [e[0], e[5]], mwi0: [m[0], m[5]] };
    });
  }
  result.camGuard = await camFinite();
  for (let r = 0; r < PINNED.camNanRetries && !result.camGuard.finite; r++) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), PINNED.camNanRetryFrames);
    result.camGuard = { ...result.camGuard, retry: r + 1, ...(await camFinite()) };
  }

  function settle(frames = 60) {
    return page.evaluate((f) => new Promise((res) => {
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

  // NACHHER-Shot (Tint aktiv) — Nah-Shot + optional Abnahme-Kopie.
  const abnahmePaths = ABNAHME ? [SHOTS_ABNAHME] : [];
  const nearOn = await shoot("near-on", `m11-billboard-tint-abnahme-${LABEL}-near.png`, [OUT, ...abnahmePaths]);

  // ── A/B: Billboard-Pools AUS (Uniform-Objekte durch Nullwert-Klone) ─────────
  result.bbMaterialsDetached = await page.evaluate(() => {
    const T = window.__lf3dBillboardAtlasDebug.THREE;
    const scene = window.__lf3dBillboardAtlasDebug.scene();
    let n = 0;
    scene.traverse((o) => {
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        // Nur das Gegner-Billboard-Material (Uniform-Fingerprint uBlocks).
        if (m.uniforms && m.uniforms.uBlocks) {
          m.uniforms.uWispLights = { value: Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 0)) };
          m.uniforms.uPilzLights = { value: Array.from({ length: 3 }, () => new T.Vector4(0, 0, 0, 0)) };
          n++;
        }
      }
    });
    return n;
  });
  const nearOff = await shoot("near-off", `m11-billboard-tint-abnahme-${LABEL}-near-vorher.png`, [OUT, ...abnahmePaths]);

  // ── A/B-Metrik: je Billboard |ΔRGB| (on vs off) je Distanzklasse ────────────
  const abPayload = {
    on: `data:image/png;base64,${readFileSync(nearOn).toString("base64")}`,
    off: `data:image/png;base64,${readFileSync(nearOff).toString("base64")}`,
    lights: result.lights,
    pinned: PINNED,
  };
  result.ab = await page.evaluate(`((p) => new Promise((res) => {
    const T = window.__lf3dBillboardAtlasDebug.THREE;
    const img = (src) => new Promise((r2) => { const i = new Image(); i.src = src; i.decode().then(() => r2(i)); });
    Promise.all([img(p.on), img(p.off)]).then(([ia, ib]) => {
      const cv = document.createElement("canvas");
      cv.width = ia.width; cv.height = ia.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(ia, 0, 0);
      const da = ctx.getImageData(0, 0, cv.width, cv.height).data;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(ib, 0, 0);
      const db = ctx.getImageData(0, 0, cv.width, cv.height).data;
      const W = cv.width, H = cv.height;

      const cam = window.__lf3dBillboardAtlasDebug.camera();
      // NaN-Guard auf Frame-Ebene: ohne finite Matrizen KEINE Metrik (kein NaN).
      const finiteMat = cam && [...cam.projectionMatrix.elements, ...cam.matrixWorldInverse.elements]
        .every((v) => Number.isFinite(v));
      if (!finiteMat) { res({ metricFinite: false, reason: "Kameramatrix NaN/∞" }); return; }

      const bb = window.__lf3dBillboards;
      const mesh = bb.mesh;
      const m4 = new T.Matrix4(); const a = new T.Vector3();
      const q = new T.Quaternion(); const s = new T.Vector3();
      const v = new T.Vector3();
      const cls = { in: [], rand: [], out: [] };
      const diagRaw = [];
      const R = { wisp: p.pinned.wispRadiusM, pilz: p.pinned.pilzRadiusM };
      const activeLights = [];
      for (const kind of ["wisp", "pilz"]) {
        const arr = p.lights[kind];
        if (!arr) continue;
        for (const l of arr) if (l.w > 0.01) activeLights.push({ x: l.x, y: l.y, z: l.z, r: R[kind] });
      }
      const S = p.pinned.samplePx;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m4);
        m4.decompose(a, q, s);
        let dMin = Infinity; let dKind = null;
        for (const l of activeLights) {
          const d = Math.hypot(a.x - l.x, a.y - l.y, a.z - l.z);
          if (d < dMin) { dMin = d; dKind = l.r; }
        }
        v.set(a.x, a.y + s.y * 0.5, a.z).project(cam);
        if (v.z > 1 || v.x < -1 || v.x > 1 || v.y < -1 || v.y > 1) continue;
        const px = Math.round((v.x * 0.5 + 0.5) * (W - 1));
        const py = Math.round((1 - (v.y * 0.5 + 0.5)) * (H - 1));
        if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(dMin)) continue;
        let diff = 0; let n = 0; let dG = 0; let dR = 0;
        for (let dy = -S; dy <= S; dy += 2) for (let dx = -S; dx <= S; dx += 2) {
          const x = px + dx, y = py + dy;
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const k = (y * W + x) * 4;
          diff += Math.abs(da[k] - db[k]) + Math.abs(da[k + 1] - db[k + 1]) + Math.abs(da[k + 2] - db[k + 2]);
          dG += da[k + 1] - db[k + 1]; dR += da[k] - db[k];
          n++;
        }
        if (!n || dMin === Infinity) continue;
        const rec = { d: +dMin.toFixed(2), kind: dKind, meanAbs: +(diff / n / 3).toFixed(2), dGmR: +((dG - dR) / n).toFixed(2), px, py };
        diagRaw.push(rec);
        const rel = dMin / dKind; // je ART eigener Radius (Fix ggü. Vorgänger-Probe)
        if (rel <= p.pinned.inBandFactor) cls.in.push(rec);
        else if (rel <= p.pinned.randBandFactor) cls.rand.push(rec);
        else cls.out.push(rec);
      }
      const agg = (arr) => arr.length === 0 ? null : {
        n: arr.length,
        meanAbs: +(arr.reduce((t, r) => t + r.meanAbs, 0) / arr.length).toFixed(2),
        maxAbs: +Math.max(...arr.map((r) => r.meanAbs)).toFixed(2),
        meanDGmR: +(arr.reduce((t, r) => t + r.dGmR, 0) / arr.length).toFixed(2),
      };
      res({
        metricFinite: true,
        activeLights: activeLights.length,
        in: agg(cls.in), rand: agg(cls.rand), out: agg(cls.out),
        diag: {
          camType: cam ? cam.type : String(cam),
          camPos: cam && cam.position ? [cam.position.x, cam.position.y, cam.position.z].map((x) => +x.toFixed(2)) : null,
          proj0: cam ? Array.from(cam.projectionMatrix.elements.slice(0, 4)) : null,
          count: mesh.count,
          firstRecs: diagRaw.slice(0, 6),
        },
      });
    });
  }))(${JSON.stringify(abPayload)})`);

  // ── Overview + Renderer ─────────────────────────────────────────────────────
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  await shoot("overview", `m11-billboard-tint-abnahme-${LABEL}-overview.png`, [OUT]);
  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    status: document.getElementById("lf3d-status")?.textContent ?? null,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !PINNED.rendererMustNotMatch.test(String(info.rendererString));
  result.statusText = info.status;
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

// ── Abnahmekriterien (K1) ─────────────────────────────────────────────────────
const ab = result.ab ?? {};
const camFiniteOk = result.camGuard?.finite === true;
const metricFiniteOk = ab.metricFinite === true;
const inPool = ab.in?.n ?? 0;
result.k1 = { camFiniteOk, metricFiniteOk, inPool, inPoolMin: PINNED.inPoolMin };
result.pass = result.errors.length === 0 && result.rendererValid
  && camFiniteOk && metricFiniteOk && inPool >= PINNED.inPoolMin;

writeFileSync(resolve(OUT, `billboard-tint-abnahme-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  k1: result.k1,
  ab: { in: ab.in, rand: ab.rand, out: ab.out, activeLights: ab.activeLights, metricFinite: ab.metricFinite },
  lights: result.lights && {
    wispActive: result.lights.wisp?.filter((l) => l.w > 0.01).length,
    pilzActive: result.lights.pilz?.filter((l) => l.w > 0.01).length,
    pilzRadius: result.lights.pilz?.radius ?? null,
  },
  pilzInventory: result.pilzInventory,
  camGuard: result.camGuard,
  bbMaterialsDetached: result.bbMaterialsDetached,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
