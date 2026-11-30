/**
 * m11-palette-kuehl-probe.mjs — Lane m11-palette-kuehl-chroma (K2-Sweep, K4-Nachher).
 *
 * Trimmte Kopie des FROZEN Harness scripts/m11-fx-shapes-probe.mjs (Zielszene-Harness
 * 1:1 createZielszeneRenderer + fx.update, Vite-Dev-Server + Route-Interception von
 * main.ts, Schmiede-GLBs) — aber NUR die 3 kuehlen Signaturen und NUR die
 * Kern-Farb-Metrik (Kern-Chroma, Hue, Near-White, Quads). Der frozen fx-shapes-Probe
 * bleibt unangetastet; Tore der fx-shapes-Lane werden DORT gemessen (K4).
 *
 * Messgrößen je Signatur (Muster m11-weapon-fx-zielbild-probe / m11-fx-shapes-probe):
 *  - KERN-Chroma = max−min der gewichteten Diff-Kern-Farbe (hellste 25 % Diff-Pixel)
 *  - HUE der Kern-Farbe (Grad, Hue-Band 165–210 kuehl)
 *  - NEAR-WHITE: Anteil r>=235 & g>=150 & b>=150 in der Region (Korridor <= 4.16 %)
 *  - ERWARTETE Instanz-Farbe (coreTintTriple → kuehlChromaTriple, TS-Spiegel) zum
 *    Abgleich mit dem gerenderten Kern — No-Clamp-Kontrolle.
 *
 * Aufruf:
 *   node scripts/m11-palette-kuehl-probe.mjs [--tag <name>]
 *       Ist-Messung der 3 Signaturen + Crops nach shots/abnahme/m11-palette-kuehl-<id>.png
 *   node scripts/m11-palette-kuehl-probe.mjs --sweep
 *       Automatisierter Suchlauf mit festem Gitter (KEIN Hand-Tuning, Argus-Regel):
 *       chroma ∈ {0.12, 0.16, 0.20, 0.24, 0.28} je frost/eternal_winter (soul_beacon
 *       unveraendert — kein Tabellen-Eintrag), Mutation von WEAPON_VFX_KUEHL_CHROMA
 *       zur Laufzeit (Muster m11-fx-kern-sat-probe setTint).
 * Belege: ~/games/.evidence/m11-palette-kuehl-chroma/palette-kuehl-probe-<tag>.json
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(homedir(), "games/.evidence/m11-palette-kuehl-chroma");
const PORT = 9400 + Math.floor(Math.random() * 400);
const BASE = `http://127.0.0.1:${PORT}`;

const argTag = process.argv.includes("--tag")
  ? process.argv[process.argv.indexOf("--tag") + 1]
  : "ist";
const sweep = process.argv.includes("--sweep");
const wantShots = !sweep;

const IDS = ["frost", "eternal_winter", "soul_beacon"];
/** Feste Sweep-Grenze (Argus-Regel: festes Iterationslimit, vorher festgelegt). */
const SWEEP_GRID = [0.12, 0.16, 0.2, 0.24, 0.28];
/** Abnahme-Korridor (vor der Messung festgelegt): kleinster Gitterwert mit
 *  gerendertem Kern-Chroma >= 0.07 (Rand ueber Gate 0.05) und Near-White < 4 %. */
const CHROMA_TARGET_MIN = 0.07;
const NEAR_WHITE_GATE = 4.16;
/** Hue-Band kuehl (Lane-Briefing K2). */
const HUE_MIN = 165, HUE_MAX = 210;

const result = {
  script: "scripts/m11-palette-kuehl-probe.mjs",
  at: new Date().toISOString(),
  tag: argTag,
  mode: sweep ? "sweep" : "ist",
  grid: sweep ? SWEEP_GRID : null,
  acceptance: { chromaMin: CHROMA_TARGET_MIN, nearWhiteMax: NEAR_WHITE_GATE, hue: [HUE_MIN, HUE_MAX] },
  rendererString: null,
  rendererValid: false,
  errors: [],
  effects: {},
  sweep: null,
  choice: null,
};

for (const f of ["src/render3d/fx.ts", "src/render3d/weaponsVfx.ts", "src/render3d/zielszene.ts"]) {
  if (!existsSync(join(REPO, f))) {
    console.error(`FEHLER: ${f} fehlt — im falschen Verzeichnis?`);
    process.exit(1);
  }
}

/* 1) Probe-Entry (wird per Route-Interception statt main.ts serviert) ------ */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { FxLayer } from "${BASE}/src/render3d/fx.ts";
import { weaponVfxPlan, WEAPON_VFX_KUEHL_CHROMA, coreTintTriple, kuehlChromaTriple, weaponVfxCoreTint } from "${BASE}/src/render3d/weaponsVfx.ts";
import { SimEventRing } from "${BASE}/src/sim/events.ts";
import {
  buildZielszeneLayout, createZielszeneSource, ZIELSZENE_CAM_GAME, ZIELSZENE_RES_W, ZIELSZENE_RES_H,
} from "${BASE}/src/render3d/zielszene.ts";
import { WorldField, heightNearest } from "${BASE}/src/render3d/worldfield";
import { LightsRig } from "${BASE}/src/render3d/lights";
import { PostPipeline } from "${BASE}/src/render3d/post";
import { BillboardLayer } from "${BASE}/src/render3d/billboards";
import { DetailLayer } from "${BASE}/src/render3d/details";
import { PropFieldGltf } from "${BASE}/src/render3d/propsGltf";
import { biomeWeights } from "${BASE}/src/worldgen/biome";
import { WORLD_SEED } from "${BASE}/src/render3d/terrain";

const W = ZIELSZENE_RES_W, H = ZIELSZENE_RES_H;
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
{
  const gl = renderer.getContext();
  gl.disable(gl.DITHER); // Probe-seitig (Muster weapon-fx-zielbild-probe)
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov, W / H, 0.5, 300);

const layout = buildZielszeneLayout();
const source = createZielszeneSource(layout);
const sim = source.view;
const lights = new LightsRig(scene);
const post = new PostPipeline(renderer, W, H);
const world = new WorldField(null);
scene.add(world.group);
const details = new DetailLayer();
scene.add(details.group);
const props = new PropFieldGltf(sim.playerX, sim.playerZ);
scene.add(props.group);
const billboards = new BillboardLayer(sim, scene);
const ring = new SimEventRing(64);
const fx = new FxLayer(scene, ring);

const biomeScratch = new Float32Array(3);
const heroX = sim.playerX, heroZ = sim.playerZ;

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  renderer.info.reset();
  source.advance(dt);
  lights.update(sim.playerX, sim.playerZ, 0);
  lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  billboards.update(sim, lights.lantern.position, 0);
  fx.update(dt, camera);

  const groundY = heightNearest(sim.playerX, sim.playerZ);
  const tilt = ((ZIELSZENE_CAM_GAME.tiltDeg ?? 50) * Math.PI) / 180;
  const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
  const texel = (2 * dist * Math.tan(((ZIELSZENE_CAM_GAME.fov ?? 25) * Math.PI) / 360)) / H;
  const sx = Math.round(sim.playerX / texel) * texel;
  const sz = Math.round(sim.playerZ / texel) * texel;
  camera.position.set(sx, groundY + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = ZIELSZENE_CAM_GAME.fov ?? 25;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, groundY + (ZIELSZENE_CAM_GAME.lift ?? 0.6), sz);
  world.update(camera.position, lights.lantern.position, 0);
  details.update(camera.position, new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), 0);
  post.render(scene, camera);
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);

function project(xM, yM, zM) {
  const v = new THREE.Vector3(xM, yM, zM).project(camera);
  const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
  const fov = ZIELSZENE_CAM_GAME.fov ?? 25;
  const ppm = (H / 2) / (dist * Math.tan((fov * Math.PI) / 360));
  return { sx: (v.x * 0.5 + 0.5) * W, sy: (-v.y * 0.5 + 0.5) * H, ppm };
}
function toCanvas(dataUrl) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = dataUrl; });
}

async function coreStats(baselineUrl, withUrl, xM, zM, sizeM, heightM) {
  const base = await toCanvas(baselineUrl);
  const withI = await toCanvas(withUrl);
  const c1 = document.createElement("canvas"); c1.width = W; c1.height = H;
  const c2 = document.createElement("canvas"); c2.width = W; c2.height = H;
  const x1 = c1.getContext("2d"), x2 = c2.getContext("2d");
  x1.drawImage(base, 0, 0); x2.drawImage(withI, 0, 0);
  const d1 = x1.getImageData(0, 0, W, H).data;
  const d2 = x2.getImageData(0, 0, W, H).data;
  const p = project(xM, heightNearest(xM, zM) + heightM, zM);
  const half = Math.max(24, Math.round((sizeM / 2) * p.ppm * 1.15));
  const x0 = Math.max(0, Math.round(p.sx) - half), xE = Math.min(W, Math.round(p.sx) + half);
  const y0 = Math.max(0, Math.round(p.sy) - half), yE = Math.min(H, Math.round(p.sy) + half);
  let wsum = 0, nw = 0, n = 0, effPx = 0;
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const w = (d2[i] - d1[i]) + (d2[i + 1] - d1[i + 1]) + (d2[i + 2] - d1[i + 2]);
      if (w > wsum) wsum = w;
      if (w > 12) effPx++;
      n++;
      if (d2[i] >= 235 && d2[i + 1] >= 150 && d2[i + 2] >= 150) nw++;
    }
  }
  const coreCut = wsum * 0.75;
  let crs = 0, cgs = 0, cbs = 0, cn = 0;
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const dr = d2[i] - d1[i], dg = d2[i + 1] - d1[i + 1], db = d2[i + 2] - d1[i + 2];
      if (dr + dg + db >= coreCut) { crs += dr; cgs += dg; cbs += db; cn++; }
    }
  }
  const csum = crs + cgs + cbs || 1;
  const kr = crs / csum, kg = cgs / csum, kb = cbs / csum;
  const kmax = Math.max(kr, kg, kb), kmin = Math.min(kr, kg, kb);
  // Hue der Kern-Farbe (Grad 0..360, 0 bei Grau).
  let hue = 0;
  if (kmax - kmin > 0.02) {
    const d = kmax - kmin;
    let h = 0;
    if (kmax === kr) h = ((kg - kb) / d) % 6;
    else if (kmax === kg) h = (kb - kr) / d + 2;
    else h = (kr - kg) / d + 4;
    hue = ((h * 60) + 360) % 360;
  }
  return {
    center: { sx: Math.round(p.sx), sy: Math.round(p.sy) },
    region: { x0, y0, x1: xE, y1: yE },
    core: { r: +kr.toFixed(3), g: +kg.toFixed(3), b: +kb.toFixed(3), px: cn },
    coreChroma: +(kmax - kmin).toFixed(4),
    coreHueDeg: +hue.toFixed(1),
    effectPx: effPx,
    nearWhitePct: +((nw / n) * 100).toFixed(3),
  };
}

window.__kuehl = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  propsReady: props.ready,
  hero: () => ({ x: heroX, z: heroZ }),
  capture: () => canvas.toDataURL("image/png"),
  async stillFor(id, frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 400) await new Promise((r) => setTimeout(r, 16));
    const plan = weaponVfxPlan(id);
    const baseline = canvas.toDataURL("image/png");
    fx.spawnWeaponFx(plan, heroX + 3.0, heroZ + 1.8, 7);
    for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    return { url: canvas.toDataURL("image/png"), quads: fx.metrics.liveQuads, baseline };
  },
  coreStats,
  planOf: (id) => {
    const p = weaponVfxPlan(id);
    return { core: p.core, r: +p.r.toFixed(3), g: +p.g.toFixed(3), b: +p.b.toFixed(3),
      planChroma: +(Math.max(p.r, p.g, p.b) - Math.min(p.r, p.g, p.b)).toFixed(4),
      size: +p.size.toFixed(2), intensity: p.intensity, height: p.height, evolution: p.evolution };
  },
  /** Erwartete Instanz-Farbe (TS-Spiegel-Kette, K3-Pin-Basis): Plan → Kern-Tint → Kuehl-Push. */
  instanceOf: (id) => {
    const p = weaponVfxPlan(id);
    const tint = weaponVfxCoreTint(id);
    const t0 = coreTintTriple(p.r, p.g, p.b, tint.sat, tint.hueDeg);
    const target = WEAPON_VFX_KUEHL_CHROMA[id]?.chroma ?? 0;
    const t = target > 0 ? kuehlChromaTriple(t0[0], t0[1], t0[2], target) : t0;
    const luma = (x) => 0.299 * x[0] + 0.587 * x[1] + 0.114 * x[2];
    const chromaOf = (x) => Math.max(...x) - Math.min(...x);
    return { target, rgb: t.map((v) => +v.toFixed(4)),
      chroma: +chromaOf(t).toFixed(4),
      luma: +luma(t).toFixed(4),
      clamped: t.some((v) => v < 0 || v > 1) };
  },
  /** Sweep-Hook: mutiert WEAPON_VFX_KUEHL_CHROMA zur Laufzeit (fx.ts liest den
   *  Push je Spawn über weaponVfxKuehlChroma) — automatisierter Suchlauf mit
   *  festem Gitter, kein Hand-Tuning (Argus-Regel; Muster kern-sat setTint). */
  setKuehlChroma: (id, chroma) => {
    if (!WEAPON_VFX_KUEHL_CHROMA[id]) return false;
    WEAPON_VFX_KUEHL_CHROMA[id].chroma = chroma;
    return true;
  },
};
`;

/* 2) Vite-Dev-Server + Playwright ------------------------------------------ */

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("dev server nicht bereit");
}
async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}
function saveDataUrl(dataUrl, path) {
  writeFileSync(path, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
}
/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null;
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    if (!glbJobDir(name)) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, glbJobDir(name), `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });

  // main.ts (fremder Claim, Auto-Boot) wird NICHT editiert: der Probe ersetzt
  // die Modellanfrage durch den Probe-Entry oben (Muster frozen fx-shapes-Probe).
  await context.route("**/src/render3d/main.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body }),
  );

  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html?zielszene=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__kuehl), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__kuehl.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  const hero = await page.evaluate(() => window.__kuehl.hero());
  await page.evaluate(() => window.__kuehl.propsReady);

  const measureCycle = async (id) => {
    const plan = await page.evaluate((i) => window.__kuehl.planOf(i), id);
    const inst = await page.evaluate((i) => window.__kuehl.instanceOf(i), id);
    const { url, quads, baseline } = await page.evaluate(
      ([i, frames]) => window.__kuehl.stillFor(i, frames),
      [id, plan.evolution ? 6 : 1],
    );
    const core = await page.evaluate(
      async ([b, w, x, z, s, h]) => window.__kuehl.coreStats(b, w, x, z, s, h),
      [baseline, url, hero.x + 3.0, hero.z + 1.8, plan.size, plan.height],
    );
    return { ...core, quadCount: quads, plan, instance: inst, url };
  };

  if (sweep) {
    result.sweep = {};
    for (const id of ["frost", "eternal_winter"]) {
      result.sweep[id] = [];
      for (const v of SWEEP_GRID) {
        await page.evaluate(([i, c]) => window.__kuehl.setKuehlChroma(i, c), [id, v]);
        const st = await measureCycle(id);
        result.sweep[id].push({
          chroma: v,
          coreChroma: st.coreChroma,
          coreHueDeg: st.coreHueDeg,
          nearWhitePct: st.nearWhitePct,
          instanceChroma: st.instance.chroma,
          instanceLuma: st.instance.luma,
          clamped: st.instance.clamped,
          effectPx: st.effectPx,
        });
      }
    }
  } else {
    for (const id of IDS) {
      const st = await measureCycle(id);
      const stillUrl = st.url;
      delete st.url;
      result.effects[id] = st;
      if (wantShots) {
        const shotsDir = join(REPO, "shots/abnahme");
        mkdirSync(shotsDir, { recursive: true });
        const crop = await page.evaluate(async ([url, st2, cs]) => {
          const img = await (new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; }));
          const c = document.createElement("canvas");
          c.width = cs; c.height = cs;
          const ctx = c.getContext("2d");
          const sx = Math.max(0, Math.min(1280 - cs, st2.center.sx - cs / 2));
          const sy = Math.max(0, Math.min(720 - cs, st2.center.sy - cs / 2));
          ctx.drawImage(img, sx, sy, cs, cs, 0, 0, cs, cs);
          return c.toDataURL("image/png");
        }, [stillUrl, st, 300]);
        saveDataUrl(crop, join(shotsDir, `m11-palette-kuehl-${id}.png`));
      }
    }
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

/* 3) Bewertung (Abnahme-Korridor vorher festgelegt) ------------------------- */

if (sweep && result.sweep) {
  // Kleinster Gitterwert mit Kern-Chroma >= 0.07, Near-White < 4 %, Hue im
  // Band und No-Clamp; sonst groesster Gitterwert (ehrlich dokumentiert).
  result.choice = {};
  for (const id of ["frost", "eternal_winter"]) {
    const ok = result.sweep[id].filter((s) =>
      s.coreChroma >= CHROMA_TARGET_MIN &&
      s.nearWhitePct < NEAR_WHITE_GATE &&
      s.coreHueDeg >= HUE_MIN && s.coreHueDeg <= HUE_MAX &&
      !s.clamped,
    );
    const pick = ok.length > 0 ? ok[0] : result.sweep[id][result.sweep[id].length - 1];
    result.choice[id] = { picked: pick.chroma, rationale: ok.length > 0
      ? `kleinster Gitterwert mit Kern-Chroma >= ${CHROMA_TARGET_MIN}, Near-White < ${NEAR_WHITE_GATE} %, Hue im Band, No-Clamp`
      : "KEIN Gitterwert erfuellt den Korridor — groesster Wert als Ist dokumentiert, Bedarf melden" };
  }
}

writeFileSync(join(OUT, `palette-kuehl-probe-${argTag}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  renderer: result.rendererString, errors: result.errors.length,
  effects: result.effects ? Object.fromEntries(Object.entries(result.effects).map(([k, v]) => [k, { coreChroma: v.coreChroma, hue: v.coreHueDeg, nearWhitePct: v.nearWhitePct, instance: v.instance }])) : null,
  sweep: result.sweep, choice: result.choice,
}, null, 2));
process.exit(0);
