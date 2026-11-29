// m11-render3d-billboard-probe.mjs — Lane m11-render3d-billboard-atlas (K3/K5).
//
// Headless-iGPU-Render der dist/render3d-Page: belegt, dass BillboardLayer
// ECHTE Gegnerklassen (wolf/slime/crow, Runtime-Bake aus
// assets/recipes/enemies/*-prop.json) statt Mock-Streifen zeigt.
// Muster: scripts/m11-render3d-build-probe.mjs (nur gelesen) — statischer
// Server auf dist, Playwright-Chromium mit --use-angle=gles-egl (Intel-iGPU,
// SwiftShader/llvmpipe = FAIL, Stolperfallen 27.11.), Renderer-String im
// Evidence-JSON, Screenshots für die Sichtprüfung.
//
// KEINE rAF/FPS-Zählung → kein flock (Regel: Mess-Sperre nur für FPS/Echtzeit).
//
// Aufruf:
//   node scripts/m11-render3d-billboard-probe.mjs [--dist dist] [--seconds 4]
//       [--viewport 1280x720] [--shots-prefix shots/m11-render3d-billboard-atlas]
//       [--out ~/games/.evidence/m11-render3d-billboard-atlas/probe.json]
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const SECONDS = Number(arg("seconds", "4"));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const PREFIX = arg("shots-prefix", "shots/m11-render3d-billboard-atlas");
const OUT = arg("out", resolve(homedir(), "games/.evidence/m11-render3d-billboard-atlas/probe.json"));

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-render3d-billboard-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  viewport: `${VW}x${VH}`,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  shots: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 5900 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

try {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    args: [
      "--use-angle=gles-egl", // Intel-iGPU statt SwiftShader (Stolperfallen 27.11.)
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
  try {
    mkdirSync(resolve(PREFIX, ".."), { recursive: true });
    mkdirSync(resolve(OUT, ".."), { recursive: true });
    const page = await browser.newPage({ viewport: { width: VW, height: VH } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`);
      if (m.type() === "warning") result.jsErrors.push(`warn: ${m.text()}`);
    });

    await page.goto(`${base}/render3d/index.html`, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.atlas = await page.evaluate(() => {
      const { meshes: _m, ...rest } = (window).__lf3dBillboardAtlas; // meshes: zirkulär, nicht serialisierbar
      return { ...rest, data: (window).__lf3dBillboardAtlas.getData(), counts: (window).__lf3dBillboardAtlas.counts() };
    });
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");

    // Bake + Render laufen im ersten rAF; kurz laufen lassen, dann Belege schießen.
    await page.waitForTimeout(Math.round(SECONDS * 1000 / 2));
    const shot1 = `${PREFIX}-1.png`;
    await page.screenshot({ path: shot1 });
    result.shots.push(shot1);
    await page.waitForTimeout(Math.round(SECONDS * 1000 / 2));
    const shot2 = `${PREFIX}-2.png`;
    await page.screenshot({ path: shot2 });
    result.shots.push(shot2);

    result.pass =
      result.rendererValid &&
      result.jsErrors.filter((e) => !e.includes("Failed to load resource")).length === 0; // 404s: bekannte propsGltf-/v2-Asset-Fetches (vorbestehend)
    writeFileSync(OUT, JSON.stringify(result, null, 2));
    console.log(`[billboard-probe] renderer: ${result.rendererString}`);
    console.log(`[billboard-probe] jsErrors: ${result.jsErrors.length}`);
    console.log(`[billboard-probe] shots: ${result.shots.join(", ")}`);
    console.log(`[billboard-probe] PASS=${result.pass} → ${OUT}`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
if (!result.pass) process.exit(1);
