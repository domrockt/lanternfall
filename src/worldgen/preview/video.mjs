#!/usr/bin/env node
// K4-Beleg: 10-s-Video der Worldgen-Preview (Kamera läuft, Flimmern-Check).
// Ohne flock (keine FPS-Aussage). Output: shots/abnahme/m11-world-preview-10s.webm
// + Beleg-JSON in ~/games/.evidence/m11-world-ground-mood/.
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const PORT = 5322;
const ROOT = process.cwd();
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-world-ground-mood");
const ABNAHME = join(ROOT, "shots/abnahme");
const VIDEO_TMP = join(process.env.HOME, "tmp/m11-world-ground-mood/video");

const { createRequire } = await import("node:module");
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require("playwright");
} catch {
  pw = require("/usr/lib/node_modules/playwright");
}

const vite = spawn("node", [join(ROOT, "node_modules/.bin/vite"), "--port", String(PORT), "--strictPort"], {
  cwd: ROOT,
  stdio: "ignore",
});
let up = false;
const deadline = Date.now() + 30000;
while (Date.now() < deadline) {
  try {
    await fetch(`http://[::1]:${PORT}/`);
    up = true;
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 250));
  }
}
if (!up) {
  console.error("vite nicht gestartet");
  vite.kill("SIGKILL");
  process.exit(1);
}

try {
  mkdirSync(VIDEO_TMP, { recursive: true });
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(ABNAHME, { recursive: true });
  const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: VIDEO_TMP, size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  const jsErrors = [];
  page.on("pageerror", (e) => jsErrors.push(String(e)));
  await page.goto(`http://[::1]:${PORT}/src/worldgen/preview/preview.html?res=native`, { waitUntil: "networkidle" });
  await page.waitForFunction("window.__preview && window.__preview.ready === true", null, { timeout: 30000 });

  // 10 s Kamerafahrt: overview → close → shore → ground (je ~2.5 s)
  for (const cam of ["overview", "close", "shore", "ground"]) {
    await page.evaluate((c) => window.__preview.setCamera(c), cam);
    await page.waitForTimeout(2500);
  }

  const renderer = await page.evaluate(() => {
    const c = document.getElementById("gl").getContext("webgl2");
    const ext = c.getExtension("WEBGL_debug_renderer_info");
    return String(c.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  });
  const videoObj = page.video;
  const videoPath =
    typeof videoObj === "function" ? await videoObj.call(page).path() : await videoObj.path();
  await context.close();
  await browser.close();

  const out = join(ABNAHME, "m11-world-preview-10s.webm");
  copyFileSync(videoPath, out); // EXDEV: Video liegt auf anderem Filesystem

  const json = {
    when: new Date().toISOString(),
    what: "10-s-Video: Kamerafahrt overview→close→shore→ground, native 1280×720, Wellen/Schwaden/Glüh-Pulse animiert (Flimmern-Check)",
    renderer,
    rendererValid: !/swiftshader|llvmpipe|software|basic render/i.test(renderer),
    video: out,
    jsErrorCount: jsErrors.length,
    jsErrors,
  };
  writeFileSync(join(EVIDENCE, "video-evidence.json"), JSON.stringify(json, null, 2));
  console.log(`OK → ${out} (JS-Fehler: ${jsErrors.length})`);
  if (jsErrors.length > 0) process.exit(1);
} finally {
  vite.kill("SIGKILL");
}
