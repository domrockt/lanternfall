#!/usr/bin/env node
/**
 * scripts/m11-gras-ink-probe.mjs — Lane m11-render3d-gras-ink-maske (K0/K2, #34688).
 *
 * WAS: AD-Befund „die 1-px-ink-Kontur der Post-Kette umfaehrt jeden Gras-Halm
 * (1 231 / 777 / 889 Palette-0-Pixel im 2-px-Umfeld, Lookdev 132)". Diese Probe
 * misst den Ist-Stand EINMAL deterministisch am echten Spiel-Renderpfad und
 * danach denselben Lauf nach dem Hebel.
 *
 * ECHTER PFAD: /src/render3d/index.html?r=three&sim=bind (Sim-Bind-Seed fest
 * 90210, Spiel-Kamera "game"), 1280x720 UND 640x360, 3 Posen derselben
 * Lichtung wie der Gras-Lookdev-Beleg (m11-look-gras-probe.mjs: Anker, +2,6 m x,
 * +2,6 m z). KEINE FPS-Messung -> ohne flock.
 *
 * GRAS-MASKE (keine Farbheuristik): die echte `grass-mesh`-InstancedMesh wird
 * in ein eigenes Render-Target mit demselben Shader (Alpha-Test) und derselben
 * Spiel-Kamera gezeichnet (`alpha > 0.5` = Gras). Dazu haengt die Probe per
 * Route-Interception ZWEI Zeilen an `main.ts` (Browser-Kopie, KEIN Repo-Edit):
 * `window.__probe3d = { scene, camera, renderer, grass }`.
 *
 * METRIK-DEFINITIONEN (VOR der Messung fixiert, 2026-12-02):
 *   palette0(p)     = RGB exakt PAL[0] = (6,7,12) (ink).
 *   grass_px        = Pixel mit Gras-Maske (Alpha-Test des echten Shaders).
 *   ink_px_grass2px = Palette-0-Pixel AUSSERHALB der Maske mit Chebyshev-
 *                     Abstand 1..2 zu einem Maskenpixel (der ink-Saum ums Gras).
 *   ink_px_total    = Palette-0-Pixel im ganzen Frame.
 *   grass_edge_dark_share = Anteil der Masken-Randpixel (4er-Nachbarschaft
 *                     trifft Nicht-Maske), deren Frame-Luma <= 24 ist.
 *   GATE (K2): ink_px_grass2px <= 200 bei gleicher Probe/Seed/Viewport.
 *
 * Aufruf: node scripts/m11-gras-ink-probe.mjs --label vor|nach
 * Belege: ~/games/.evidence/m11-render3d-gras-ink-maske/
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "vor");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-gras-ink-maske")));
const REPO = resolve(new URL("..", import.meta.url).pathname);
const PORT = 6900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const VIEWPORTS = [
  [1280, 720],
  [640, 360],
];
const POSES = [
  { name: "p0", dx: 0, dz: 0 },
  { name: "p1", dx: 2.6, dz: 0 },
  { name: "p2", dx: 0, dz: 2.6 },
];
export const INK_GATE = 200;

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
  { cwd: REPO, stdio: ["ignore", "ignore", "ignore"] },
);

async function waitReady() {
  for (let i = 0; i < 160; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch {
      /* noch nicht bereit */
    }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("vite dev server nicht bereit");
}

const result = {
  script: "scripts/m11-gras-ink-probe.mjs",
  lane: "m11-render3d-gras-ink-maske",
  label: LABEL,
  at: new Date().toISOString(),
  path: "?r=three&sim=bind",
  inkGatePx: INK_GATE,
  metricDefs: {
    palette0: "RGB exakt PAL[0] = (6,7,12)",
    ink_px_grass2px: "Palette-0-Pixel ausserhalb der Gras-Maske, Chebyshev-Abstand 1..2",
    grass_px: "Pixel mit echter Gras-Maske (Alpha-Test des Shaders)",
    ink_px_total: "Palette-0-Pixel im ganzen Frame",
    grass_edge_dark_share: "Masken-Randpixel (4er-Nachbarschaft Nicht-Maske) mit Frame-Luma <= 24",
  },
  runs: [],
  errors: [],
};

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const [W, H] of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: W, height: H } });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`pageerror ${W}x${H}: ${e}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource/.test(m.text())) return;
      result.errors.push(`console ${W}x${H}: ${m.text()}`);
    });

    // Browser-Kopie von main.ts: Szene/Kamera/Renderer fuer die Maske exponieren
    // (die Deklaration liegt in einer Funktion, nicht im Modul-Scope — deshalb
    // wird die Camera-Zeile gepatcht, kein Append am Modulende).
    const CAM_RE = /const camera = new THREE\.PerspectiveCamera\([^;]*\);/;
    await page.route("**/src/render3d/main.ts*", async (route) => {
      const resp = await route.fetch();
      const body = await resp.text();
      if (!CAM_RE.test(body)) throw new Error("main.ts-Camera-Zeile nicht gefunden (Probe-Anker)");
      const patched = body.replace(CAM_RE, (m) => `${m}\n\twindow.__probe3d = { scene, camera, renderer };`);
      await route.fulfill({
        response: resp,
        body: patched,
        headers: { ...resp.headers(), "content-type": "application/javascript" },
      });
    });

    await page.goto(`${BASE}/src/render3d/index.html?r=three&sim=bind`, { waitUntil: "load" });
    await page.evaluate((res) => window.__lf3d.setResolution(res[0], res[1]), [W, H]);
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 30000 },
    );
    await page.waitForFunction(() => Boolean(window.__probe3d), { timeout: 30000 });

    const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
    const anchor = await page.evaluate(() => ({ x: window.__lf3d.simSource.player().x, z: window.__lf3d.simSource.player().z }));
    result.rendererString = rendererString;

    for (const p of POSES) {
      await page.evaluate(
        (pos) => {
          window.__lf3d.sight.setCamera("game");
          window.__lf3d.sight.setPose(pos.x, pos.z);
        },
        { x: anchor.x + p.dx, z: anchor.z + p.dz },
      );
      // 90 Frames setzen (Kamera-Nachlauf, Wind-Phase, Chunk-Bau).
      await page.evaluate(
        (f) =>
          new Promise((res) => {
            let n = 0;
            function tick() {
              if (++n < f) requestAnimationFrame(tick);
              else res(n);
            }
            requestAnimationFrame(tick);
          }),
        90,
      );

      const m = await page.evaluate(async (res) => {
        const THREE = await import("/node_modules/three/build/three.module.js");
        const { camera, renderer, scene } = window.__probe3d;
        const W = res[0];
        const H = res[1];
        const canvas = renderer.domElement;
        const grassMesh = scene.getObjectByName("grass-mesh");
        if (!grassMesh) throw new Error("grass-mesh fehlt in der Szene");

        // 1) Gras-Maske: echte Mesh, gleicher Shader, eigenes RT (Alpha > 0.5).
        const rt = new THREE.WebGLRenderTarget(W, H, {
          depthBuffer: true,
          minFilter: THREE.NearestFilter,
          magFilter: THREE.NearestFilter,
        });
        const maskScene = new THREE.Scene();
        const parent = grassMesh.parent;
        maskScene.add(grassMesh);
        const oldRT = renderer.getRenderTarget();
        const oldColor = renderer.getClearColor(new THREE.Color());
        const oldAlpha = renderer.getClearAlpha();
        renderer.setRenderTarget(rt);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, true, true);
        renderer.render(maskScene, camera);
        const buf = new Uint8Array(W * H * 4);
        renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf);
        renderer.setRenderTarget(oldRT);
        renderer.setClearColor(oldColor, oldAlpha);
        if (parent) parent.add(grassMesh);
        rt.dispose();
        // readRenderTargetPixels: Zeile 0 = UNTEN -> auf Bildzeilen (oben=0) drehen.
        const mask = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) {
          const src = (H - 1 - y) * W;
          for (let x = 0; x < W; x++) mask[y * W + x] = buf[(src + x) * 4 + 3] > 128 ? 1 : 0;
        }

        // 2) Frame-Pixel: im naechsten rAF NACH dem Spiel-Render aus dem Canvas.
        const frame = await new Promise((done) => {
          requestAnimationFrame(() => {
            const c = document.createElement("canvas");
            c.width = W;
            c.height = H;
            const g = c.getContext("2d", { willReadFrequently: true });
            g.drawImage(canvas, 0, 0);
            done(g.getImageData(0, 0, W, H).data);
          });
        });

        // 3) Metriken (Definitionen im Skriptkopf, VOR der Messung fixiert).
        const luma = (i) => 0.299 * frame[i] + 0.587 * frame[i + 1] + 0.114 * frame[i + 2];
        const isInk = (i) => frame[i] === 6 && frame[i + 1] === 7 && frame[i + 2] === 12;
        let grassPx = 0;
        let inkTotal = 0;
        let edgePx = 0;
        let edgeDark = 0;
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const k = y * W + x;
            const i = k * 4;
            if (isInk(i)) inkTotal++;
            if (!mask[k]) continue;
            grassPx++;
            const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1
              || !mask[k - 1] || !mask[k + 1] || !mask[k - W] || !mask[k + W];
            if (edge) {
              edgePx++;
              if (luma(i) <= 24) edgeDark++;
            }
          }
        }
        let inkGrass2 = 0;
        for (let y = 2; y < H - 2; y++) {
          for (let x = 2; x < W - 2; x++) {
            const k = y * W + x;
            if (mask[k] || !isInk(k * 4)) continue;
            let near = false;
            for (let dy = -2; dy <= 2 && !near; dy++) {
              for (let dx = -2; dx <= 2; dx++) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) < 1) continue;
                if (mask[k + dy * W + dx]) {
                  near = true;
                  break;
                }
              }
            }
            if (near) inkGrass2++;
          }
        }
        const info = window.__lf3d.info.render;
        return {
          viewport: [W, H],
          grass_px: grassPx,
          grass_share_pct: Math.round((grassPx / (W * H)) * 10000) / 100,
          ink_px_grass2px: inkGrass2,
          ink_px_total: inkTotal,
          grass_edge_dark_share: edgePx ? Math.round((edgeDark / edgePx) * 1000) / 10 : null,
          drawCalls: info.calls,
          triangles: info.triangles,
          lutOn: window.__lf3dPost ? window.__lf3dPost.lutOn : null,
        };
      }, [W, H]);

      const file = resolve(OUT, `grasink-${LABEL}-${W}x${H}-${p.name}.png`);
      await page.screenshot({ path: file });
      result.runs.push({ pose: p.name, file, ...m });
      console.log(
        `${LABEL} ${W}x${H} ${p.name}: ink_grass2px=${m.ink_px_grass2px} ink_total=${m.ink_px_total} ` +
          `grass_px=${m.grass_px} edge_dark=${m.grass_edge_dark_share}% calls=${m.drawCalls} lut=${m.lutOn}`,
      );
    }
    await context.close();
  }
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);
  const maxInk = Math.max(...result.runs.map((r) => r.ink_px_grass2px));
  result.maxInkPxGrass2px = maxInk;
  result.inkGatePass = maxInk <= INK_GATE;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

const outPath = resolve(OUT, `grasink-${LABEL}.json`);
writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(
  JSON.stringify(
    {
      label: LABEL,
      rendererString: result.rendererString,
      maxInkPxGrass2px: result.maxInkPxGrass2px,
      inkGatePass: result.inkGatePass,
      errors: result.errors,
      json: outPath,
    },
    null,
    2,
  ),
);
process.exit(result.errors.length ? 1 : 0);
