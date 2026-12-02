#!/usr/bin/env node
/**
 * m11-propsgltf-lod-probe.mjs — Lane m11-render3d-propsgltf-distanz-lod (K0/K4).
 *
 * Headless-iGPU-Messung des ECHTEN Spiel-Entry-Pfads
 * (`/src/render3d/index.html?sim=bind&probe=1`, Seed 90210, feste Pose 64/64)
 * auf nativer Stufe 1280×720 — Zielszene Minute 25 (Prop-Last ist sim-unabhängig,
 * Quelle Lane m11-v2-endurance-guard K4 Befund B).
 *
 * Gemessen wird (1 Lauf = 1 Beleg):
 *  - renderer.info.render (Calls/Dreiecke, Median aus 5 Samples) +
 *    Szenen-Kind-Attribution per A/B (Kind ausblenden → Delta Calls/Tris),
 *    inkl. DirectionalLight = Mond-Schatten-Pass.
 *  - props.group-Attribution über `__lf3dProps.group`: aktive Instanzen
 *    (Slots < mesh.count) × Geometrie-Dreiecke je DISTANZBAND zur Kamera:
 *    ≤ 8 m (Abnahme-Nahband), 8–25, 25–45 (sichtbarer Grund endet ~45 m),
 *    45–60, 60–90 (Fernband), > 90 m.
 *  - Nahband-Multiset-Hash (≤ 8 m, Matrix-16-Tupel sortiert, FNV-1a) —
 *    Erhalt-Anker K0 vs. K4.
 *  - fps (120 rAF-Deltas: p50/p95/max) + Heap (CDP, nach erzwungenem GC).
 *  - PNG 1280×720 + 640×360 (game) und PNG je Kamerapreset.
 *  - `--walk`: 30 Posen diagonal durchs Feld (≈ 2 s Fahrt), je Pose LOD AN vs.
 *    LOD AUS (Hook `__lf3dPropLod.setEnabled`) → Nahband-Instanzzahl + Hash je
 *    Frame, Diff MUSS 0 sein (K3 Naht-/Pop-In-Prüfung).
 *
 * KEINE Echtzeit-/FPS-Bewertung im Sinne eines Lastlaufs → ohne flock.
 * Aufruf: node scripts/m11-propsgltf-lod-probe.mjs [--tag vorher] [--walk]
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const flag = (name) => process.argv.includes(`--${name}`);

const TAG = arg("tag", "vorher");
const WALK = flag("walk");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-propsgltf-distanz-lod")));
const REPO = resolve(import.meta.dirname, "..");
const PORT = 6600 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const VIEWPORT = { width: 1280, height: 720 };

/** CAM_SETUP-Spiegel (main.ts:162) für die analytische Kamera-Auge-Probe. */
const CAM_EYE = { overview: [136, 100, 64], shore: [26.9, 26, 81.6], ground: [40.3, 3.2, 49.9] };
const CAM_GAME = { dist: 25, tiltDeg: 50, fov: 25 };

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  const hit = readdirSync(FORGE).find((d) => d.includes(`-${name}-`));
  return hit ?? null;
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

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

const result = {
  tag: TAG,
  mode: WALK ? "walk" : "still",
  entry: `${BASE}/src/render3d/index.html?sim=bind&probe=1`,
  seed: 90210,
  playerPose: { x: 64, z: 64 },
  viewport: VIEWPORT,
  bandBounds: { nah8: 8, nah25: 25, sichtgrund45: 45, mittel60: 60, fern90: 90 },
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  camHook: null,
  frames: {},
  sceneKinds: [],
  walkFrames: [],
  errors: [],
  pass: false,
};

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: VIEWPORT });

  // Schmiede-GLBs per Route-Interception (Muster m11-props-distanz-cull-probe).
  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = glbJobDir(name);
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
    result.errors.push(`console: ${m.text()}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html?sim=bind&probe=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__lf3d), null, { timeout: 60000 });
  const propsStatus = await page.evaluate(async () => {
    try {
      return await window.__lf3d.propsReady;
    } catch (e) {
      return { error: String(e) };
    }
  });
  result.propsStatus = {
    loaded: propsStatus?.loaded?.length ?? -1,
    failed: propsStatus?.failed ?? [],
    glbInstances: propsStatus?.glbInstances ?? -1,
    fallbackInstances: propsStatus?.fallbackInstances ?? -1,
  };
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  await page.evaluate((res) => window.__lf3d.setResolution(res[0], res[1]), [VIEWPORT.width, VIEWPORT.height]);
  await page.evaluate(() => window.__lf3d.sight.setPose(64, 64));
  await page.evaluate(() => window.__lf3d.sight.setCamera("game"));

  function settle(frames = 30) {
    return page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }
  async function infoMedian(n = 5) {
    return page.evaluate(async (count) => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const samples = [];
      for (let i = 0; i < count; i++) {
        await sleep(60);
        const r = window.__lf3d.info.render;
        samples.push({ calls: r.calls, triangles: r.triangles });
      }
      const med = (key) => samples.map((s) => s[key]).sort((a, b) => a - b)[Math.floor(samples.length / 2)];
      return { samples, calls: med("calls"), triangles: med("triangles") };
    }, n);
  }

  await settle(60);
  result.camHook = await page.evaluate(() => {
    const h = window.__lf3dPropCull;
    return h ? { farM: h.farM, hystM: h.hystM, fernTris: h.fernTris, cam: h.cam, meshes: h.meshes?.length ?? -1 } : null;
  });

  if (WALK) {
    // —— K3: 30 Posen diagonal durchs Feld, LOD AN vs. AUS am SELBEN Frame ——
    const steps = 30;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const x = 56 + t * 16;
      const z = 56 + t * 16;
      await page.evaluate(({ x, z }) => window.__lf3d.sight.setPose(x, z), { x, z });
      await settle(4);
      const on = await page.evaluate(() => window.__lf3dPropsLodProbe?.sample?.() ?? null);
      await page.evaluate(() => window.__lf3dPropLod?.setEnabled?.(false));
      await settle(3);
      const off = await page.evaluate(() => window.__lf3dPropsLodProbe?.sample?.() ?? null);
      await page.evaluate(() => window.__lf3dPropLod?.setEnabled?.(true));
      await settle(3);
      result.walkFrames.push({ i, pose: { x, z }, on, off });
    }
  } else {
    // 1) Gesamtlast + fps + Heap
    result.frames.game = { info: await infoMedian(5) };

    result.fps = await page.evaluate(() => new Promise((res) => {
      const dts = [];
      let last = performance.now();
      let n = 0;
      function tick(now) {
        if (n > 10) dts.push(now - last);
        last = now;
        if (++n < 130) requestAnimationFrame(tick);
        else {
          const s = dts.sort((a, b) => a - b);
          const p = (q) => s[Math.min(s.length - 1, Math.floor(s.length * q))];
          res({ n: s.length, p50: p(0.5), p95: p(0.95), max: s[s.length - 1], fpsMin: 1000 / p(0.95) });
        }
      }
      requestAnimationFrame(tick);
    }));

    const cdp = await context.newCDPSession(page);
    await cdp.send("HeapProfiler.collectGarbage");
    const heap = await cdp.send("Runtime.getHeapUsage");
    result.heap = { usedHeapMB: Math.round((heap.usedSize / 1048576) * 10) / 10, totalHeapMB: Math.round((heap.totalSize / 1048576) * 10) / 10 };

    // 2) Geometrie-/Band-Attribution + Nahband-Hash (game-Kamera)
    result.props = await page.evaluate(() => {
      const scene = window.__lf3dProps?.group?.parent;
      if (!scene) return { error: "props.group ohne Scene" };
      const eye = window.__lf3dPropCull?.cam ?? null;
      const props = window.__lf3dProps;
      const trisOf = (geo) => (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
      const bands = {
        nah8: { instances: 0, tris: 0, calls: 0 },
        b8_25: { instances: 0, tris: 0, calls: 0 },
        b25_45: { instances: 0, tris: 0, calls: 0 },
        b45_60: { instances: 0, tris: 0, calls: 0 },
        b60_90: { instances: 0, tris: 0, calls: 0 },
        fern90: { instances: 0, tris: 0, calls: 0 },
      };
      const nahMatrices = [];
      const meshes = [];
      if (eye) {
        props.group.traverse((o) => {
          if (!o.isInstancedMesh) return;
          const geoTris = trisOf(o.geometry);
          const arr = o.instanceMatrix.array;
          // Calls je Band = 1 je InstancedMesh mit >= 1 aktiver Instanz im Band.
          const hit = new Set();
          for (let s = 0; s < o.count; s++) {
            const o16 = s * 16;
            const d = Math.hypot(arr[o16 + 12] - eye.x, arr[o16 + 13] - eye.y, arr[o16 + 14] - eye.z);
            const key = d <= 8 ? "nah8" : d <= 25 ? "b8_25" : d <= 45 ? "b25_45"
              : d <= 60 ? "b45_60" : d <= 90 ? "b60_90" : "fern90";
            bands[key].instances++;
            bands[key].tris += geoTris;
            hit.add(key);
            if (d <= 8) nahMatrices.push(Array.from(arr.slice(o16, o16 + 16)));
          }
          for (const k of hit) bands[k].calls += 1;
          meshes.push({ name: o.name, total: o.count, geoTris: Math.round(geoTris) });
        });
      }
      nahMatrices.sort((a, b) => {
        for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return a[i] - b[i];
        return 0;
      });
      const flat = new Float32Array(nahMatrices.flat());
      let h = 0xcbf29ce484222325n;
      const bytes = new Uint8Array(flat.buffer.slice(0));
      for (let i = 0; i < bytes.length; i++) {
        h ^= BigInt(bytes[i]);
        h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
      }
      let instances = 0, tris = 0;
      for (const b of Object.values(bands)) { instances += b.instances; tris += b.tris; }
      return { eye, bands, instances, tris, nah8: { count: nahMatrices.length, hash: h.toString(16) }, meshes };
    });

    // 3) Szenen-Kind-A/B (inkl. Mond-Schatten-Pass = DirectionalLight)
    const base = await infoMedian(3);
    const kinds = await page.evaluate((baseInfo) => {
      const scene = window.__lf3dProps?.group?.parent;
      if (!scene) return [{ error: "scene fehlt" }];
      const out = [];
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const settleFrames = (f) => new Promise((res) => {
        let n = 0;
        function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
        requestAnimationFrame(tick);
      });
      const infoOnce = () => ({ calls: window.__lf3d.info.render.calls, triangles: window.__lf3d.info.render.triangles });
      return (async () => {
        for (let ci = 0; ci < scene.children.length; ci++) {
          const child = scene.children[ci];
          const was = child.visible;
          child.visible = false;
          await settleFrames(6);
          await sleep(30);
          const i1 = infoOnce();
          await sleep(30);
          const i2 = infoOnce();
          child.visible = was;
          out.push({
            index: ci,
            type: child.type,
            name: child.name || null,
            isLight: Boolean(child.isLight),
            calls: Math.round((i1.calls + i2.calls) / 2),
            triangles: Math.round((i1.triangles + i2.triangles) / 2),
            deltaCalls: baseInfo.calls - Math.round((i1.calls + i2.calls) / 2),
            deltaTris: baseInfo.triangles - Math.round((i1.triangles + i2.triangles) / 2),
          });
        }
        await settleFrames(10);
        return out;
      })();
    }, base);
    result.sceneKinds = kinds;

    // 4) Belege: 1280×720 + 640×360 (game) + je Kamerapreset
    const shot = (res) => page.evaluate((r) => {
      window.__lf3d.setResolution(r[0], r[1]);
      return new Promise((res2) => {
        let n = 0;
        function tick() {
          if (++n < 8) return requestAnimationFrame(tick);
          res2(document.querySelector("canvas").toDataURL("image/png"));
        }
        requestAnimationFrame(tick);
      });
    }, res);
    for (const [w, h] of [[1280, 720], [640, 360]]) {
      const data = await shot([w, h]);
      const png = resolve(OUT, `propsgltf-lod-${TAG}-game-${w}x${h}.png`);
      writeFileSync(png, Buffer.from(data.split(",")[1], "base64"));
      result.frames[`shot_${w}x${h}`] = png;
    }
    await page.evaluate((res) => window.__lf3d.setResolution(res[0], res[1]), [VIEWPORT.width, VIEWPORT.height]);
    for (const cam of ["shore", "ground", "overview"]) {
      await page.evaluate((name) => window.__lf3d.sight.setCamera(name), cam);
      await settle(20);
      const data = await page.evaluate(() => document.querySelector("canvas").toDataURL("image/png"));
      const png = resolve(OUT, `propsgltf-lod-${TAG}-${cam}.png`);
      writeFileSync(png, Buffer.from(data.split(",")[1], "base64"));
      result.frames[cam] = { png, info: await infoMedian(3) };
    }
    await page.evaluate(() => window.__lf3d.sight.setCamera("game"));
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
  await new Promise((res) => {
    if (vite.exitCode !== null) return res(undefined);
    const t = setTimeout(() => res(undefined), 2000);
    vite.once("close", () => { clearTimeout(t); res(undefined); });
  });
}

if (WALK) {
  const frames = result.walkFrames;
  const missing = frames.filter((f) => !f.on || !f.off).length;
  if (missing) result.errors.push(`walk: ${missing} Frames ohne LOD-AN/AUS-Beleg`);
  result.walkDiff = frames.map((f) => (f.on && f.off ? f.on.nah8.count - f.off.nah8.count : null));
  result.nah8DiffMax = result.walkDiff.filter((v) => v !== null).reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  result.pass = result.errors.length === 0 && result.rendererValid && frames.length === 30 && result.nah8DiffMax === 0;
} else {
  result.pass =
    result.errors.length === 0 &&
    result.rendererValid &&
    Boolean(result.props && !result.props.error) &&
    result.frames.game?.info?.triangles > 0;
}

const jsonPath = resolve(OUT, `propsgltf-lod-${TAG}.json`);
writeFileSync(jsonPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG,
  mode: result.mode,
  pass: result.pass,
  rendererString: result.rendererString,
  fps: result.fps,
  heap: result.heap,
  wholeFrame: result.frames.game?.info,
  props: result.props ? {
    instances: result.props.instances,
    tris: result.props.tris,
    bands: result.props.bands,
    nah8: result.props.nah8,
    eye: result.props.eye,
  } : null,
  sceneKinds: result.sceneKinds.map((k) => ({ index: k.index, type: k.type, isLight: k.isLight, deltaCalls: k.deltaCalls, deltaTris: k.deltaTris })),
  walk: WALK ? { frames: result.walkFrames.length, nah8DiffMax: result.nah8DiffMax } : undefined,
  errors: result.errors,
  json: jsonPath,
}, null, 2));
process.exit(result.pass ? 0 : 1);
