#!/usr/bin/env node
// K3-Beleg: Headless-iGPU-Render des v2-Gelände-Generators (3×3 Chunks).
// Startet einen Vite-Dev-Server, öffnet die Preview in Headless-Chrome auf der
// Intel-iGPU (--use-angle=gles-egl, Pflicht: kein SwiftShader) und schreibt
// Screenshots + Renderer-String als Belege.
//   Abnahme-Shots:  shots/abnahme/worldgen-<cam>.png  (explizit adden!)
//   Belege:          ~/games/.evidence/m11-world-prep/  (Screenshots + JSON)
// Keine FPS-Messung → kein flock.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execSync } from "node:child_process";
import process from "node:process";

const PORT = 5299;
const WORKDIR = resolve(new URL("..", import.meta.url).pathname, "..", ".."); // Repo-Root
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-world-ground-mood");
const ABNAHME = join(WORKDIR, "shots/abnahme");
const CAMS = ["overview", "close", "shore", "ground"];

function log(m) {
  console.log(`[worldgen-preview] ${m}`);
}

// Playwright wie scripts/harness.mjs laden (nur Lesen, keine Änderung an scripts/).
const { createRequire } = await import("node:module");
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require("playwright");
} catch {
  pw = require("/usr/lib/node_modules/playwright");
}

// Vite-Dev-Server starten (kein Build nötig — TS wird on-the-fly transformiert).
const vite = spawn("npx", ["vite", "--port", String(PORT), "--strictPort"], {
  cwd: WORKDIR,
  stdio: ["ignore", "pipe", "pipe"],
});
let viteLog = "";
vite.stdout.on("data", (d) => (viteLog += d));
vite.stderr.on("data", (d) => (viteLog += d));

const deadline = Date.now() + 30000;
let up = false;
while (Date.now() < deadline) {
  if (viteLog.includes("Local:")) { up = true; break; }
  if (vite.exitCode !== null) break;
  await new Promise((r) => setTimeout(r, 200)); // kurz auf Serverstart warten
}
if (!up) {
  log("Vite nicht gestartet:\n" + viteLog.slice(-2000));
  vite.kill("SIGKILL");
  process.exit(1);
}
log(`Vite auf :${PORT}`);

try {
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(ABNAHME, { recursive: true });

  const { chromium } = pw;
  const browser = await chromium.launch({
    args: [
      "--use-angle=gles-egl", // Intel-iGPU statt SwiftShader (Stolperfallen 27.11.)
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
  const NATIVE = process.env.NATIVE === "1";
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const jsErrors = [];
  page.on("pageerror", (e) => jsErrors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") jsErrors.push(m.text());
  });

  await page.goto(
    `http://localhost:${PORT}/src/worldgen/preview/preview.html${NATIVE ? "?res=native" : ""}`,
    { waitUntil: "networkidle" },
  );
  await page.waitForFunction("window.__preview && window.__preview.ready === true", null, { timeout: 20000 });

  const info = await page.evaluate(() => {
    const gl = document.getElementById("gl").getContext("webgl2");
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      renderer: String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)),
      vendor: String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)),
      preview: {
        seed: window.__preview.seed,
        chunks: window.__preview.chunks,
        instanceCount: window.__preview.instanceCount,
        terrainTris: window.__preview.terrainTris,
        propTris: window.__preview.propTris,
      },
    };
  });

  if (/swiftshader|llvmpipe|software|basic render/i.test(info.renderer)) {
    log(`FAIL: Software-Renderer erkannt (${info.renderer}) — Beleg ungültig.`);
    await browser.close();
    vite.kill("SIGKILL");
    process.exit(1);
  }
  log(`Renderer: ${info.vendor} — ${info.renderer}`);

  const shots = [];
  const prefix = NATIVE ? "worldgen-native-" : "worldgen-";
  for (const cam of CAMS) {
    await page.evaluate((c) => window.__preview.setCamera(c), cam);
    await page.waitForTimeout(120);
    const evidencePath = join(EVIDENCE, `${prefix}${cam}.png`);
    await page.screenshot({ path: evidencePath });
    const abnahmePath = join(ABNAHME, `${prefix}${cam}.png`);
    await page.screenshot({ path: abnahmePath });
    shots.push({ cam, evidencePath, abnahmePath, native: NATIVE });
    log(`Shot ${cam} → ${evidencePath}`);
  }

  const evidence = {
    when: new Date().toISOString(),
    what: "v2-Worldgen-Preview: 3×3 Chunks (96×96 m), Seed 1234 — Höhen-Mesh + Wasserlinie + Requisiten beider Sets (Platzhalter-Quader)",
    renderer: { vendor: info.vendor, renderer: info.renderer },
    stats: info.preview,
    drawCallsPerPage: 3,
    shots,
    jsErrors,
    jsErrorCount: jsErrors.length,
  };
  const jsonPath = join(EVIDENCE, "worldgen-preview-evidence.json");
  writeFileSync(jsonPath, JSON.stringify(evidence, null, 2));
  log(`Evidence → ${jsonPath}`);

  if (jsErrors.length > 0) {
    log("JS-Fehler in der Preview: " + jsErrors.join(" | "));
    await browser.close();
    vite.kill("SIGKILL");
    process.exit(1);
  }

  await browser.close();
  log("OK");
} finally {
  vite.kill("SIGKILL");
}
