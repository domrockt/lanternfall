/**
 * m11-render3d-dist-probe.mjs — Lane m11-render3d-props-dist-404 (K1/K4).
 *
 * Probe auf der dist-AUSGABE (Muster scripts/m11-render3d-build-probe.mjs):
 * bedient dist/ per HTTP (statischer Server), lädt dist/render3d/index.html und
 * belegt den Asset-Vertrag des zweiten Build-Passes:
 * - HTTP-404s aller Asset-Requests (vorher erwartet: /v2/props/*.glb → 404,
 *   nachher: 0), Request-URLs + Status im JSON.
 * - propsReady-Status (window.__lf3d.propsReady): loaded/failed/glbInstances/
 *   fallbackInstances — vorher Fallback > 0, nachher Fallback 0.
 * - WebGL-Renderer-String (Pflicht; SwiftShader/llvmpipe = ungültig).
 * - Phaser-Output-Manifest (bitgleich-Beleg K4): sha256 über alle dist-Dateien
 *   AUSSER dist/render3d/** und dist/v2/props/** (die Render3D-Asset-Subtree),
 *   Build-Stempel (__LF_BUILD__: "<commit> <ISO>") regex-normiert. Vorher/Nachher
 *   müssen in den JSONs identisch sein (Dateiliste + Hashes).
 * - Kontrolle: Phaser-Entry (dist/index.html) bootet ohne JS-Fehler.
 *
 * KEIN FPS-Budget: die kurze rAF-Zählung dient nur dem Live-Nachweis → mit
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-render3d-dist-probe.mjs
 * laufen lassen (Regel: nur FPS/Echtzeit unter flock).
 *
 * Belege nach ~/games/.evidence/m11-render3d-props-dist-404/<label>.json
 * (+ Kopie unter shots/m11-render3d-props-dist-404-<label>.json, Lane-Briefing);
 * der Abnahme-Shot geht zusätzlich nach shots/abnahme/ (--shot).
 *
 * Aufruf:
 *   node scripts/m11-render3d-dist-probe.mjs [--label before|after] [--dist dist]
 *       [--seconds 5] [--viewport 960x540]
 *       [--out ~/games/.evidence/m11-render3d-props-dist-404/before.json]
 *       [--shot <pfad.png>]
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, copyFileSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const DIST = resolve(arg("dist", "dist"));
const SECONDS = Number(arg("seconds", "5"));
const [VW, VH] = String(arg("viewport", "960x540")).split("x").map(Number);
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-props-dist-404");
const OUT = resolve(arg("out", join(EVIDENCE, `${LABEL}.json`)));
const SHOT = arg("shot", join(EVIDENCE, `${LABEL}-960x540.png`));

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

// Build-Stempel (__LF_BUILD__ = "<short-commit> <ISO-Zeit>") normieren — die
// Zeit ändert sich je Build, alles andere muss bitgleich bleiben (Muster
// m11-render3d-build-entry "48/48 nach Stamp-Normierung").
const STAMP_RE = /[0-9a-f]{7,12} \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g;

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

/** Alle Dateien unter dir (relative Pfade sortiert), Stempel-normierte sha256. */
function phaserManifest(dir) {
  const files = {};
  const skipTop = new Set(["render3d", "v2"]); // Render3D-Asset-Subtree + Prop-GLB-Kopie sind NICHT Phaser-Output
  // Asset-Dateinamen tragen den Content-Hash — und der Stempel wandert in den
  // Content (debug-Chunk) → Dateinamen je Build. Muster "48/48 nach
  // Stamp-Normierung" (m11-render3d-build-entry): Hash-Segment der Namen UND
  // Stempel im Inhalt normieren; alles andere muss identisch bleiben.
  const ASSET_HASH = /-[A-Za-z0-9_-]{8}\.(js|css|png|woff2?|json|html|svg)$/;
  // Chunk-Referenzen im Inhalt (import "./debug-<hash>.js", preload-Liste im
  // index.html) kaskadieren aus dem Stempel → ebenfalls normieren.
  const ASSET_REF = /([A-Za-z0-9_-]+)-[A-Za-z0-9_-]{8}\.(js|css|png|woff2?|json|svg|html)/g;
  const walk = (rel) => {
    const abs = join(dir, rel);
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const r = rel ? `${rel}/${entry.name}` : entry.name;
      if (!rel && skipTop.has(entry.name)) continue;
      if (entry.isDirectory()) walk(r);
      else {
        const buf = readFileSync(abs === dir ? join(dir, entry.name) : join(dir, r));
        // Stempel IMMER ersetzen (kein /g+test() — lastIndex-Drift lief sonst
        // unnormierte Hashes): Text-Transform ist deterministisch, also bleiben
        // Vorher/Nachher vergleichbar (auch für Binärdateien).
        const text = buf.toString("utf8");
        const key = r.replace(ASSET_HASH, ".$1");
        files[key] = sha256(Buffer.from(text.replace(ASSET_REF, "$1.$2").replace(STAMP_RE, "STAMP")));
      }
    }
  };
  walk("");
  return { dir, fileCount: Object.keys(files).length, files };
}

const result = {
  script: "scripts/m11-render3d-dist-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  viewport: `${VW}x${VH}`,
  renderSeconds: SECONDS,
  http404: [], // { url, status } aller Asset-Responses >= 400
  propsStatus: null,
  rendererString: null,
  rendererValid: false,
  phaser: { booted: false, errors: [] },
  phaserManifest: null,
  render3d: { booted: false, frames: 0 },
  shot: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build ausführen (zweiter Pass baut dist/render3d).`);
  process.exit(1);
}

// Statischer Server (wie m11-render3d-build-probe.mjs: python3 http.server auf dist)
const port = 5560 + Math.floor(Math.random() * 300);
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
  await waitReady();
  mkdirSync(EVIDENCE, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });

  // --- render3d-Entry auf der dist-Ausgabe ---
  const page = await context.newPage();
  page.on("pageerror", (e) => (result.errors ??= []).push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    // Bekannt (vorher): fehlende /v2/props/*.glb loggen "Failed to load resource" —
    // die 404-Liste unten ist der Beleg, hier nicht doppelt.
    if (/Failed to load resource/.test(m.text())) return;
    (result.errors ??= []).push(`console: ${m.text()}`);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) result.http404.push({ url: res.url(), status: res.status() });
  });
  result.errors ??= [];  await page.goto(`${base}/render3d/index.html`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  result.render3d.booted = true;

  result.propsStatus = await page.evaluate(async () => {
    const s = await window.__lf3d.propsReady;
    return JSON.parse(JSON.stringify(s));
  });

  result.render3d.frames = await page.evaluate((seconds) => {
    return new Promise((res) => {
      let frames = 0;
      const start = performance.now();
      function tick() {
        frames++;
        if (performance.now() - start < seconds * 1000) requestAnimationFrame(tick);
        else res(frames);
      }
      requestAnimationFrame(tick);
    });
  }, SECONDS);

  const info = await page.evaluate(() => {
    const h = window.__lf3d;
    return { rendererString: h ? h.rendererString : "hook fehlt" };
  });
  result.rendererString = info.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  if (!result.rendererValid) {
    result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString} (SwiftShader/Software-Belege sind ungültig)`);
  }

  result.shot = SHOT;
  mkdirSync(resolve(SHOT, ".."), { recursive: true });
  await page.screenshot({ path: resolve(SHOT) });

  // Phaser-Output-Manifest für den Vorher/Nachher-Bitgleich-Vergleich (K4).
  result.phaserManifest = phaserManifest(DIST);
} catch (err) {
  result.errors ??= [];
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
}

let browser2 = null;
try {
  // --- Kontrolle: Phaser-Entry bootet auf derselben dist ohne JS-Fehler ---
  const pw2 = await loadPlaywright();
  browser2 = await pw2.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context2 = await browser2.newContext({ viewport: { width: VW, height: VH } });
  const page2 = await context2.newPage();
  page2.on("pageerror", (e) => result.phaser.errors.push(`pageerror: ${e}`));
  page2.on("console", (m) => {
    if (m.type() === "error") result.phaser.errors.push(`console: ${m.text()}`);
  });
  await page2.goto(`${base}/index.html`, { waitUntil: "load" });
  await page2.waitForFunction(() => Boolean(window.__lf), { timeout: 15000 });
  result.phaser.booted = true;
} catch (err) {
  result.phaser.errors.push(String(err));
} finally {
  if (browser2) await browser2.close().catch(() => {});
}

server.kill();

result.pass =
  result.errors.length === 0 &&
  result.phaser.errors.length === 0 &&
  result.render3d.booted &&
  result.phaser.booted &&
  result.render3d.frames >= SECONDS * 30 && // >30 FPS über den Zeitraum = rendert live
  result.rendererValid;

mkdirSync(resolve(OUT, ".."), { recursive: true });
writeFileSync(OUT, JSON.stringify(result, null, 2));
// Kopie unter shots/ (Lane-Briefing; shots/* ist gitignored — Beleg-SSOT bleibt .evidence).
try {
  const shotsCopy = resolve("shots", `m11-render3d-props-dist-404-${LABEL}.json`);
  mkdirSync(resolve(shotsCopy, ".."), { recursive: true });
  copyFileSync(OUT, shotsCopy);
  result.shotsCopy = shotsCopy;
} catch { /* shots/ optional */ }

console.log(JSON.stringify(
  {
    label: result.label,
    pass: result.pass,
    http404Count: result.http404.length,
    http404: result.http404.slice(0, 20),
    propsStatus: result.propsStatus,
    rendererString: result.rendererString,
    phaserManifestFileCount: result.phaserManifest?.fileCount ?? null,
    errors: result.errors,
    phaserErrors: result.phaser.errors,
    out: OUT,
    shot: result.shot,
  },
  null,
  2,
));
process.exit(result.pass ? 0 : 1);
