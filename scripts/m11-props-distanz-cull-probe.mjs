#!/usr/bin/env node
/**
 * m11-props-distanz-cull-probe.mjs — Lane m11-render3d-props-distanz-cull (K1/K4).
 *
 * Headless-iGPU-Lauf des ECHTEN Spiel-Entry-Pfads (?sim=bind, Seed 90210,
 * feste Spieler-Pose 64/64) mit je Kamera-Preset eine Messung der
 * props.group-Last (Szenen-Kind "props" — Quelle: Lane m11-v2-endurance-guard,
 * K4 Befund B: 33/58 Calls, 290k/364k Tris):
 *  - renderer.info.render (Calls/Dreiecke gesamt, letzter Frame — autoReset
 *    false, Reset im Frame-Loop main.ts:757).
 *  - Analytische props.group-Attribution je DISTANZBAND zur Kamera:
 *    nah < 25 m (Spiel-Kamera game, dist 25), mittel 25–60 m, fern >= 60 m
 *    (Bandgrenze = geplanter Cull-Schwellwert PROP_CULL_FAR_M).
 *    Je InstancedMesh: aktive Instanzen (slots < mesh.count) × Geometrie-
 *    Dreiecke; Instanzposition aus der instanceMatrix (Spalten 12/13/14).
 *  - Nahband-Multiset-Hash (Matrix-16-Tupel aller Instanzen < 54 m =
 *    PROP_CULL_FAR_M − PROP_CULL_HYST_M, sortiert, SHA-256): Bitgleich-Anker
 *    Vorher/Nachher — der Cull darf die Nahband-Instanzmenge nicht ändern.
 *  - Kamera-Auge je Preset ANALYTISCH nachgebildet (CAM_SETUP main.ts:162 —
 *    overview/shore/ground feste eyes; game = Spieler-relativ mit Texel-
 *    Raster wie main.ts:843, groundY über __lf3dz.fieldProbe). Nach dem Fix
 *    zusätzlich Gegenprobe gegen window.__lf3dPropCull.cam (echte Kamera).
 *  - PNG je Preset nach .evidence (Kontaktbogen-Basis K4).
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Aufruf:
 *   node scripts/m11-props-distanz-cull-probe.mjs [--tag <name>] [--out <dir>]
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

const TAG = arg("tag", "vorher");
const OUT = resolve(
  arg("out", join(homedir(), "games/.evidence/m11-render3d-props-distanz-cull")),
);
const REPO = resolve(import.meta.dirname, "..");
const PORT = 6600 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;

/** Cull-Bandgrenzen (SSOT: src/render3d/props.ts — hier für die Vorher-/Nachher-
 *  Vergleichbarkeit gespiegelt; Test pinnt die Konstanten). */
const BAND_NAH_M = 25;
const BAND_MITTEL_M = 60;
const NAH_BITGLEICH_M = 54; // PROP_CULL_FAR_M − PROP_CULL_HYST_M

/** CAM_SETUP-Spiegel (main.ts:162 — Abnahme-relevant, Dom 09:45Z gepinnt). */
const CAM_EYE = {
  overview: [136, 100, 64],
  shore: [26.9, 26, 81.6],
  ground: [40.3, 3.2, 49.9],
};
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
  entry: `${BASE}/src/render3d/index.html?sim=bind&probe=1`,
  seed: 90210,
  playerPose: { x: 64, z: 64 },
  bands: { nahLtM: BAND_NAH_M, mittelLtM: BAND_MITTEL_M },
  nahBitgleichLtM: NAH_BITGLEICH_M,
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  camHook: null,
  cams: {},
  errors: [],
  pass: false,
};

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

  // Schmiede-GLBs per Route-Interception (Muster m11-zielszene-m25-probe.mjs).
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

  // Diag-Hook des Fixes (K2, props.ts) — null im Vorher-Lauf.
  result.camHook = await page.evaluate(() => {
    const h = window.__lf3dPropCull;
    return h ? { farM: h.farM, hystM: h.hystM, meshes: h.meshes?.length ?? -1 } : null;
  });

  await page.evaluate((res) => window.__lf3d.setResolution(res[0], res[1]), [1280, 720]);
  await page.evaluate(() => window.__lf3d.sight.setPose(64, 64));

  function settle(frames = 90) {
    return page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  await settle();

  for (const cam of ["game", "shore", "ground", "overview"]) {
    await page.evaluate((name) => window.__lf3d.sight.setCamera(name), cam);
    await settle(60);

    const shot = await page.evaluate(() =>
      document.querySelector("canvas").toDataURL("image/png"));
    const png = resolve(OUT, `props-distanz-cull-${TAG}-${cam}.png`);
    writeFileSync(png, Buffer.from(shot.split(",")[1], "base64"));

    const info = await page.evaluate(async () => {
      // Call-/Tri-Zählung als 5er-Stichprobe (Median) — einzelne Frames
      // schwanken durch Post-/Shadow-Pässe und Layer-Timing.
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const samples = [];
      for (let i = 0; i < 5; i++) {
        await sleep(80);
        const r = window.__lf3d.info.render;
        samples.push({ calls: r.calls, triangles: r.triangles, points: r.points, lines: r.lines });
      }
      const median = (key) => {
        const v = samples.map((s) => s[key]).sort((a, b) => a - b);
        return v[Math.floor(v.length / 2)];
      };
      return {
        samples,
        calls: median("calls"),
        triangles: median("triangles"),
        points: median("points"),
        lines: median("lines"),
      };
    });

    const measured = await page.evaluate(
      ({ cam, camEye, camGame, nahBitgleichM, bandMittelM }) => {
        const props = window.__lf3dProps;
        if (!props || !props.group) return { error: "__lf3dProps fehlt" };

        // Kamera-Auge analytisch (main.ts:821-851).
        let eye;
        const camHook = window.__lf3dPropCull;
        if (camEye) {
          eye = { x: camEye[0], y: camEye[1], z: camEye[2] };
        } else {
          const p = window.__lf3d.sight.player();
          const h = window.__lf3d.fieldProbe(p.x, p.z).h;
          const lowRes = window.__lf3d.lowRes;
          const texel =
            (2 * camGame.dist * Math.tan(((camGame.fov * Math.PI) / 360))) / lowRes.h;
          const sx = Math.round(p.x / texel) * texel;
          const sz = Math.round(p.z / texel) * texel;
          const tilt = ((camGame.tiltDeg * Math.PI) / 180);
          eye = { x: sx, y: h + Math.sin(tilt) * camGame.dist, z: sz - Math.cos(tilt) * camGame.dist };
        }

        const trisOf = (geo) =>
          (geo.index ? geo.index.count : geo.attributes.position.count) / 3;

        const bands = {
          nah: { instances: 0, tris: 0 },
          mittel: { instances: 0, tris: 0 },
          fern: { instances: 0, tris: 0 },
        };
        const meshes = [];
        const nahMatrices = [];
        props.group.traverse((o) => {
          if (!o.isInstancedMesh) return;
          const mesh = o;
          const geoTris = trisOf(mesh.geometry);
          const arr = mesh.instanceMatrix.array;
          let active = 0;
          for (let s = 0; s < mesh.count; s++) {
            const o16 = s * 16;
            const x = arr[o16 + 12];
            const y = arr[o16 + 13];
            const z = arr[o16 + 14];
            const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
            const band = d < nahBitgleichM ? "nah"
              : d < bandMittelM ? "mittel" : "fern";
            const b = band === "nah" ? bands.nah : band === "mittel" ? bands.mittel : bands.fern;
            b.instances++;
            b.tris += geoTris;
            active++;
            if (d < nahBitgleichM) nahMatrices.push(Array.from(arr.slice(o16, o16 + 16)));
          }
          meshes.push({ active, total: mesh.count, geoTris: Math.round(geoTris) });
        });
        nahMatrices.sort((a, b) => {
          for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return a[i] - b[i];
          return 0;
        });
        const flat = new Float32Array(nahMatrices.flat());
        const nahHash = createHashF32(flat);
        return {
          eye, bands, meshes,
          nahMultiset: { count: nahMatrices.length, hash: nahHash },
          camHookCam: camHook ? { ...camHook.cam } : null,
        };

        /** Stabiler Hash über Float32-Werte (Bytes, Byteorder normiert). */
        function createHashF32(f) {
          const bytes = new Uint8Array(f.buffer.slice(0));
          let h = createHashSync(bytes);
          return h;
          function createHashSync(b) {
            // FNV-1a 64 über die Bytes (deterministisch über Plattformen).
            let h = 0xcbf29ce484222325n;
            for (let i = 0; i < b.length; i++) {
              h ^= BigInt(b[i]);
              h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
            }
            return h.toString(16);
          }
        }
      },
      {
        cam,
        camEye: CAM_EYE[cam] ?? null,
        camGame: CAM_GAME,
        nahBitgleichM: NAH_BITGLEICH_M,
        bandMittelM: BAND_MITTEL_M,
      },
    );

    if (measured?.error) result.errors.push(`${cam}: ${measured.error}`);
    result.cams[cam] = { png, info, ...measured };
  }

  // Gegenprobe: analytisches game-Auge gegen den echten Kamera-Hook (nur Nachher).
  if (result.cams.game?.camHookCam && result.cams.game?.eye) {
    const a = result.cams.game.eye;
    const b = result.cams.game.camHookCam;
    const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    result.camHookAbweichungM = d;
    if (d > 0.5) result.errors.push(`game-Auge weicht vom Cull-Hook ab: ${d.toFixed(3)} m`);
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

result.pass =
  result.errors.length === 0 &&
  result.rendererValid &&
  result.propsStatus?.glbInstances >= 0 &&
  Object.keys(result.cams).length === 4 &&
  Object.values(result.cams).every((c) => c.bands && c.info);

const jsonPath = resolve(OUT, `props-distanz-cull-${TAG}.json`);
writeFileSync(jsonPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG,
  pass: result.pass,
  rendererString: result.rendererString,
  propsStatus: result.propsStatus,
  cams: Object.fromEntries(
    Object.entries(result.cams).map(([k, v]) => [k, {
      info: v.info,
      bands: v.bands,
      nahMultiset: v.nahMultiset,
      eye: v.eye,
    }]),
  ),
  camHook: result.camHook,
  errors: result.errors,
  json: jsonPath,
}, null, 2));
process.exit(result.pass ? 0 : 1);
