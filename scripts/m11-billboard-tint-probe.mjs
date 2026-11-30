/**
 * m11-billboard-tint-probe.mjs — Lane m11-render3d-billboard-punktlicht-tint
 * (K1 Baseline / K3 Verification). EINGEFROREN nach 2 Edit-Iterationen (Argus).
 *
 * Frage der Lane: wirken die türkis Licht-Pools (WISP-/Pilz-Punktlichter aus
 * lights.ts, Shader-Wrap) auch auf BILLBOARDS — und wenn der Tint im Shader
 * steht, ist er MESSBAR im Radius und neutral außerhalb?
 *
 * Methode (A/B im selben Lauf):
 *   Shot A ("on"):  normaler Frame — geteilte WISP-/Pilz-Uniforms aktiv.
 *   Shot B ("off"): die Uniform-OBJEKTE des Billboard-Materials werden durch
 *                   Nullwert-Klone ERSETZT (Rig schreibt nur seine eigenen
 *                   Objekte → Billboard-Pools dauerhaft aus, Rest unverändert).
 *   Je Gegner-Billboard-Instanz: Position → Distanz zum nächsten aktiven
 *   WISP-Licht (r 3,5 m) / Pilz-Licht (r 4,0 m); Klassen: in (≤ 0,7 r),
 *   Rand (≤ 1,4 r), out (> 1,4 r). Position via Kamera projiziert →
 *   9×9-Screen-Sample → mittleres |ΔRGB| A vs. B je Klasse + türkis-Anteil
 *   des Deltas (Grün−Rot-Verschiebung Richtung WISP_LIGHT_TINT).
 *
 * Modi:
 *   node scripts/m11-billboard-tint-probe.mjs [--label before|after] [--shots dir]
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-billboard-punktlicht-tint/ (kein Deliverable).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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
// Nah-Shot-Inszenierung: Mock-Sim (?sim=mock-Pfad, kein sim=bind) + Spieler-
// Pose AM WISP-Cluster (WISP_VIEW_CENTER, lights.ts SSOT) — nur im Mock-Pfad
// gehört dem Entry der Spieler (setPose), im Bind-Pfad die echte Sim. So sind
// Gegner-Billboards garantiert im Lichtkreis (Abnahme-Nah-Shot).
const POSE_NEAR_WISP = process.argv.includes("--pose-near-wisp");
const WISP_VIEW_CENTER = { x: 52.8, z: 57.6 }; // CAM_SETUP.ground.target (main.ts SSOT)

// ---------- GEPINNTE Definitionen (lights.ts SSOT, nur gelesen) --------------
const PINNED = {
  wispRadiusM: 3.5, // WISP_LIGHT_RADIUS
  pilzRadiusM: 4.0, // PILZ_LIGHT_RADIUS
  inBandFactor: 0.7, // ≤ 0,7 r = "im Pool"
  randBandFactor: 1.4, // ≤ 1,4 r = "Rand"
  samplePx: 9, // Screen-Sample-Kante je Billboard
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
  materials: null, // Wrap-Inventar (Szene-Traverse, Fingerprints)
  lights: null, // aktive WISP-/Pilz-Lichter (Uniform-Snapshot)
  ab: null, // A/B-Metrik je Billboard-Distanzklasse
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
    if (/Failed to load resource|Atlas|Sheet|fehlt|nicht ladbar|THREE\.WebGLRenderer/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(
    `${base}/render3d/index.html${POSE_NEAR_WISP ? "?sim=mock&mock=1" : "?sim=bind"}`,
    { waitUntil: "load" },
  );

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  // WISP-Lichter brauchen den Lazy-Bind (Props/Pilz-Cluster) + Patch-Intervall.
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 240) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));

  // Nah-Shot-Inszenierung: Spieler-Pose AM WISP-Cluster (Mock-Pfad), danach
  // 60 Frames für Licht-Auswahl (Spieler-nah-Picks) + Gegner-Drift.
  if (POSE_NEAR_WISP) {
    await page.evaluate((pose) => {
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(pose.x + 1.2, pose.z + 0.8); // ~1,4 m neben dem Cluster
    }, WISP_VIEW_CENTER);
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 60) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));
  }

  // ── Material-Wrap-Inventar ──────────────────────────────────────────────────
  result.materials = await page.evaluate(() => {
    const scene = window.__lf3dBillboardAtlasDebug?.scene();
    if (!scene) return { error: "keine Szene über __lf3dBillboardAtlasDebug" };
    const out = [];
    scene.traverse((o) => {
      const mat = o.material;
      if (!mat) return;
      const list = Array.isArray(mat) ? mat : [mat];
      for (const m of list) {
        if (!m.uniforms) continue;
        const src = typeof m.fragmentShader === "string" ? m.fragmentShader : "";
        const uniformKeys = Object.keys(m.uniforms).slice(0, 6).join(",");
        out.push({
          matType: m.type,
          fp: `${uniformKeys} | ${src.slice(0, 48).replace(/\s+/g, " ")}`,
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

  // ── Nah-Shots (ground = deterministischer WISP-Referenz-Frame) ─────────────
  async function settle(frames = 60) {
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

  // Playwright uebergibt EIN Argument: als Objekt packen (früher [res,nearWisp]
  // aus [VW,VH,POSE] destrukturiert → res=Zahl, setCamera übersprungen, 4f1f39).
  await page.evaluate(({ res, nearWisp }) => {
    window.__lf3d.setResolution(res[0], res[1]);
    if (!nearWisp) window.__lf3d.sight.setCamera("ground");
  }, { res: [VW, VH], nearWisp: POSE_NEAR_WISP });
  const groundOn = await shoot(POSE_NEAR_WISP ? "game-on" : "ground-on",
    `m11-billboard-tint-${LABEL}-${POSE_NEAR_WISP ? "game" : "ground"}.png`, [OUT, ...abnahmePaths]);

  // ── A/B: Billboard-Pools AUS (Uniform-Objekte durch Nullwert-Klone ersetzt) ─
  const detached = await page.evaluate(() => {
    const T = window.__lf3dBillboardAtlasDebug.THREE;
    const scene = window.__lf3dBillboardAtlasDebug.scene();
    let n = 0;
    scene.traverse((o) => {
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        // Nur das Gegner-Billboard-Material (Uniform-Fingerprint uBlocks).
        if (m.uniforms && m.uniforms.uBlocks) {
          const z4 = () => Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 0));
          m.uniforms.uWispLights = { value: z4() };
          m.uniforms.uPilzLights = { value: Array.from({ length: 3 }, () => new T.Vector4(0, 0, 0, 0)) };
          n++;
        }
      }
    });
    return n;
  });
  const groundOff = await shoot("ground-off", `m11-billboard-tint-${LABEL}-ground-bb-off.png`, [OUT]);
  result.bbMaterialsDetached = detached;

  // ── A/B-Metrik: je Billboard |ΔRGB| (on vs off) je Distanzklasse ────────────
  const lightsSnap = result.lights;
  const abPayload = {
    on: `data:image/png;base64,${readFileSync(groundOn).toString("base64")}`,
    off: `data:image/png;base64,${readFileSync(groundOff).toString("base64")}`,
    lights: lightsSnap,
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

      // Billboard-Instanzen + Kamera (ground-Frame ist statisch).
      const bb = window.__lf3dBillboards;
      const mesh = bb.mesh;
      const cam = window.__lf3dBillboardAtlasDebug.camera();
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
        // Distanz zum nächsten AKTIVEN Licht (3D — Lichter sitzen ~1,2 m hoch,
        // Billboard-Füße am Boden; metrisch wie der Pool-Falloff).
        let dMin = Infinity;
        for (const l of activeLights) {
          const d = Math.hypot(a.x - l.x, a.y - l.y, a.z - l.z);
          if (d < dMin) dMin = d;
        }
        // Screen-Projektion (Fußpunkt + halbe Höhe → Sample am Körper).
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
        const rec = { d: +dMin.toFixed(2), meanAbs: +(diff / n / 3).toFixed(2), dGmR: +((dG - dR) / n).toFixed(2), px, py };
        diagRaw.push(rec);
        const rel = dMin / (R.wisp);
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
        activeLights: activeLights.length,
        in: agg(cls.in), rand: agg(cls.rand), out: agg(cls.out),
        diag: {
          camType: cam ? cam.type : String(cam),
          camPos: cam && cam.position ? [cam.position.x, cam.position.y, cam.position.z] : null,
          mwi0: cam ? Array.from(cam.matrixWorldInverse.elements.slice(0, 4)) : null,
          proj0: cam ? Array.from(cam.projectionMatrix.elements.slice(0, 4)) : null,
          firstRecs: diagRaw.slice(0, 4),
          count: mesh.count,
        },
      });
    });
  }))(${JSON.stringify(abPayload)})`);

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
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && !!result.ab;
writeFileSync(resolve(OUT, `billboard-tint-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  ab: result.ab,
  lights: result.lights && {
    wispActive: result.lights.wisp?.filter((l) => l.w > 0.01).length,
    pilzActive: result.lights.pilz?.filter((l) => l.w > 0.01).length,
  },
  bbMaterialsDetached: result.bbMaterialsDetached,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
