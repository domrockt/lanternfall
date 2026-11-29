#!/usr/bin/env node
/**
 * m11-proto-sight K2 — Sicht-Belege für den HD-2D-Proto.
 *
 * - 3 Screenshots in NATIVER Fenster-Auflösung (1280×720, ?res=host — Gerät-
 *   native bleibt die Gerät-Lane): Übersicht, Nahaufnahme Spieler+Requisiten, Ufer
 * - 10-s-Video: Spieler/Kamera läuft in alle Richtungen (Flimmern-Check §6.4 Nr. 4)
 * - 0 JS-Fehler, WebGL-Renderer-String (Pflicht; SwiftShader = FAIL)
 *
 * GLBs werden per Route-Interception aus .assetforge/done serviert (keine Kopie
 * ins Repo). Abnahme-Belege → shots/abnahme/m11-proto-sight-* (git), Rohdaten →
 * ~/games/.evidence/m11-proto-sight/. Keine FPS-Messung → kein flock.
 * Aufruf: node scripts/m11-proto-sight-shots.mjs
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PORT = 5321;
const REPO = "/home/ai/games/lf-lanes/m11-proto-sight";
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-proto-sight");
const ABNAHME = join(REPO, "shots/abnahme");
const FORGE = join(process.env.HOME, "games/.assetforge/done");

const GLB_JOBS = {
  "moor-baum-totholz": "20261128-225442-moor-baum-totholz-1779",
  "moor-laternenpfahl": "20261128-223354-moor-laternenpfahl-55c9",
  "ruinen-grab": "20261128-223354-ruinen-grab-2982",
  "ruinen-torbogen": "20261128-231731-ruinen-torbogen-dd1a",
};

function log(m) {
  console.log(`[m11-proto-sight] ${m}`);
}

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("dev server nicht bereit");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  await waitReady();
  log(`Vite auf :${PORT}`);
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(ABNAHME, { recursive: true });

  const browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-gpu-sandbox", "--enable-unsafe-webgpu"],
  });

  const errors = [];

  // --- Seite 1: Screenshots (ohne Video) ------------------------------------
  const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx1.route("**/v2/props/*.glb", async (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = GLB_JOBS[name];
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });
  const page = await ctx1.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
  });
  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?res=host`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__lf3d && window.__lf3d.propsReady, null, { timeout: 60000 });
  const props = await page.evaluate(() => window.__lf3d.propsReady);
  log(`Props geladen: ${props.loaded.join(", ")}`);
  if (props.failed.length) log(`Props FEHLER/übersprungen: ${props.failed.join("; ")}`);
  await sleep(2500); // Schatten/GLB-Texturen einschwingen

  const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  log(`Renderer: ${rendererString}`);
  if (/SwiftShader|llvmpipe|Software/i.test(rendererString)) {
    throw new Error(`INVALID_RENDERER: ${rendererString}`);
  }

  const shots = [];
  const takeShot = async (cam, name, pose) => {
    await page.evaluate(([c, p]) => {
      window.__lf3d.sight.setCamera(c);
      if (p) window.__lf3d.sight.setPose(p[0], p[1]);
    }, [cam, pose]);
    await sleep(900);
    const file = join(ABNAHME, `m11-proto-sight-${name}.png`);
    await page.screenshot({ path: file });
    shots.push(file);
    log(`Shot: ${file}`);
  };

  // Übersicht = Referenz-Kamera aus m11-world-ground-mood (Vergleichsfähig)
  await takeShot("overview", "overview", null);
  // Nahaufnahme Spieler + Requisiten (Spieler neben einer Baum-Instanz)
  const tree = props.samples.find((s) => s.name === "moor-baum-totholz");
  const lantern = props.samples.find((s) => s.name === "moor-laternenpfahl");
  const near = tree ?? lantern ?? { x: 0, z: 0 };
  await takeShot("closeup", "closeup", [near.x + 2.4, near.z + 1.8]);
  // Ufer = Referenz-Kamera (Wasser, Schaumkante, Schilf)
  await takeShot("shore", "shore", null);
  // Spiel-Kamera (Nahaufnahme Bodennähe, Referenz ground-cam der Welt-Lane)
  await takeShot("ground", "ground", null);
  await takeShot("game", "game", null);

  const jsMs = await page.evaluate(() => window.__lf3d.jsMs());
  const info = await page.evaluate(() => ({
    calls: window.__lf3d.info.render.calls,
    tris: window.__lf3d.info.render.triangles,
  }));
  await ctx1.close();

  // --- Seite 2: 10-s-Video (Spieler/Kamera läuft in alle Richtungen) --------
  const ctx2 = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: EVIDENCE, size: { width: 1280, height: 720 } },
  });
  await ctx2.route("**/v2/props/*.glb", async (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = GLB_JOBS[name];
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });
  const page2 = await ctx2.newPage();
  page2.on("pageerror", (e) => errors.push(`pageerror(video): ${e.message}`));
  page2.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console(video): ${msg.text()}`);
  });
  await page2.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?res=host`, { waitUntil: "load" });
  await page2.waitForFunction(() => window.__lf3d && window.__lf3d.propsReady, null, { timeout: 60000 });
  await sleep(1500);
  await page2.evaluate(() => window.__lf3d.sight.startWalk(10));
  await sleep(11000);
  await ctx2.close();
  // Video aus dem Context-Ordner an die Abnahme-Stelle verschieben.
  // Playwright finalisiert die Aufzeichnung erst nach dem Context-Close — kurz
  // darauf warten (max 15 s), statt blind umzubenennen.
  const videoSrc = join(EVIDENCE, "m11-proto-sight-10s.webm");
  const videoFile = join(ABNAHME, "m11-proto-sight-10s.webm");
  for (let i = 0; i < 30 && !existsSync(videoSrc); i++) await sleep(500);
  if (!existsSync(videoSrc)) {
    // Fallback: finalisierte Zufalls-Webm im EVIDENCE-Ordner nehmen (neueste).
    const { readdirSync, statSync } = await import("node:fs");
    const cands = readdirSync(EVIDENCE).filter((f) => f.endsWith(".webm") && /^\w{32}\.webm$/.test(f))
      .map((f) => join(EVIDENCE, f))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
    if (cands[0]) { renameSync(cands[0], videoSrc); log(`Fallback-Video: ${cands[0]}`); }
  }
  if (existsSync(videoSrc)) renameSync(videoSrc, videoFile);
  else throw new Error("Video wurde nicht finalisiert");
  log(`Video: ${videoFile}`);

  await browser.close();

  const evidence = {
    lane: "m11-proto-sight",
    card: "K2",
    date: new Date().toISOString(),
    rendererString,
    resStage: "host (1280×720 — Host-Aufnahme; Gerät-native liegt bei m11-proto-device)",
    viewport: { width: 1280, height: 720 },
    props,
    jsErrors: errors,
    jsMs,
    frame: info,
    shots,
    video: videoFile,
  };
  writeFileSync(join(EVIDENCE, "sight-evidence.json"), JSON.stringify(evidence, null, 2));
  log(`Evidence: ${join(EVIDENCE, "sight-evidence.json")}`);
  log(`JS-Fehler: ${errors.length}`);
  vite.kill("SIGKILL");
  if (errors.length > 0) {
    log("FEHLER — JS-Fehler im Harness:");
    for (const e of errors) log(`  ${e}`);
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    vite.kill("SIGKILL");
    process.exit(1);
  });
