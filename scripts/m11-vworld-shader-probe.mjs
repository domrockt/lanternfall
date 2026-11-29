/**
 * scripts/m11-vworld-shader-probe.mjs — Lane m11-render3d-vworld-shader-fehler (K1/K3).
 *
 * Zähl-Tor (Abnahmekriterium = ZÄHLUNG, kein Wert-Tuning): bootet die
 * Zielszene deterministisch (Playwright, dist, ?sim=bind, feste Anchor-Pose)
 * und zählt GLSL-Kompilierfehler aus dem Browser-Log.
 *
 * Bekannter Vorher-Befund (glow-tonung K4 + leuchtpilz-Glow, Lane-Dokus):
 * 4 konsistente Shader-Errors je Boot `vWorld : undeclared identifier` im
 * FIREFLY/LANTERN-Wrap (lights.ts patchFireflyReaction) — Wurzel: der
 * Deklarations-Check `includes("varying vec3 vWorld")` matcht auch das
 * Präfix von `varying vec3 vWorldW` (MOON_SIL_FRAG, eliteRim.ts) → alle 4
 * Wraps (Lantern/Firefly/Pilz/Wisp) landen auf dem Elite-Mondrand-Material,
 * dessen Fragment vWorld NICHT deklariert.
 *
 * Erwartung (K1, vor dem Fix): gemessen 2 Shader-Error-Konsolenmeldungen je Boot
 * (8+ Compiler-ERROR-Zeilen; glow-tonung fasste die jsErrors als 4, leuchtpilz
 * zählte 2 je Boot — gleiche Fehlerfamilie, Präzisierung in der Lane-Doku).
 * Das Nachher-Tor ist die ZÄHLUNG 0.
 * Je Error werden klassifiziert: Shader-Stufe, Fehlerzeilen (ERROR: 0:NN),
 * beteiligte Wrap-Marker (lfLantern/lfFirefly/lfPilz/lfWisp-OrigMain).
 *
 * Zusätzlich 2 Abnahme-Shots (960x540, 1280x720, game-Kamera, Anchor-Pose)
 * für den Vorher/Nachher-Vergleich (K3, optisch unverändert).
 *
 * KEIN FPS-/Echtzeit-Messskript → OHNE flock laufen lassen:
 *   node scripts/m11-vworld-shader-probe.mjs --tag=vorher
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-vworld-shader-fehler/
 *           shader-probe-<tag>.json, vworld-<tag>-960.png, vworld-<tag>-1280.png
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === `--${name}`) return argv[i + 1] ?? fallback;
    if (argv[i].startsWith(`--${name}=`)) return argv[i].slice(name.length + 3);
  }
  return fallback;
}

const DIST = resolve(arg("dist", "dist"));
const TAG = arg("tag", "ist");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-vworld-shader-fehler")));

const result = {
  script: "scripts/m11-vworld-shader-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  scenario:
    "Zielszene deterministisch (?sim=bind, Anchor-Pose, 120 Frames je Auflösung) — GLSL-Kompilierfehler je Boot gezählt",
  gates: { shaderCompileErrorsAfterFix: 0 },
  rendererString: null,
  rendererValid: false,
  /** Klassifizierte Shader-Kompilierfehler (das K1-Belegobjekt). */
  shaderErrors: [],
  shaderErrorCount: null,
  otherErrors: [],
  shots: {},
  pass: false,
  errors: [],
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build' ausführen.");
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

const WRAP_MARKERS = ["lfLanternOrigMain", "lfFireflyOrigMain", "lfPilzOrigMain", "lfWispOrigMain"];

function classifyShaderError(text) {
  if (!/Shader Error/i.test(text)) return null;
  // Fehlerzeilen im GLSL-Compiler-Stil: "ERROR: 0:12: 'vWorld' : undeclared identifier"
  const errorLines = [...text.matchAll(/ERROR:\s*\d+:\d+:.*/g)].map((m) => m[0].trim());
  const wraps = WRAP_MARKERS.filter((m) => text.includes(m));
  return {
    stage: /Vertex/i.test(text) ? "vertex" : "fragment",
    wraps,
    errorLines: errorLines.slice(0, 8),
    head: text.slice(0, 600),
  };
}

let browser = null;
try {
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  page.on("pageerror", (e) => result.otherErrors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    const cls = classifyShaderError(m.text());
    if (cls) result.shaderErrors.push(cls);
    else result.otherErrors.push(`console: ${m.text().slice(0, 500)}`);
  });
  await page.goto(`${base}/render3d/index.html?sim=bind&res=host`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  await page.evaluate(async () => { await window.__lf3d.propsReady; });
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader/i.test(String(result.rendererString));
  const anchor = await page.evaluate(() => ({ ...window.__lf3d.anchor }));

  // Zwei Abnahme-Auflösungen, feste Anchor-Pose, je 120 Frames Wartezeit.
  for (const [w, h] of [[960, 540], [1280, 720]]) {
    await page.evaluate(({ w2, h2 }) => {
      window.__lf3d.setResolution(w2, h2);
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
    }, { w2: w, h2: h });
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 120) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));
    const file = resolve(OUT, `vworld-${TAG}-${w}.png`);
    await page.screenshot({ path: file });
    result.shots[`${w}x${h}`] = file;
  }

  result.shaderErrorCount = result.shaderErrors.length;
  result.anchor = anchor;
  result.pass = result.rendererValid && result.otherErrors.length === 0 && result.shaderErrors.length === 0;
  writeFileSync(resolve(OUT, `shader-probe-${TAG}.json`), `${JSON.stringify(result, null, 2)}\n`);
  console.log(`OK shader-probe-${TAG}.json → ${OUT}`);
  console.log(JSON.stringify({
    shaderErrorCount: result.shaderErrorCount,
    wraps: result.shaderErrors.map((e) => e.wraps),
    errorLines: result.shaderErrors.flatMap((e) => e.errorLines).slice(0, 8),
    otherErrors: result.otherErrors.length,
    rendererValid: result.rendererValid,
  }, null, 2));
} catch (e) {
  result.errors.push(`fatal: ${e}`);
  result.shaderErrorCount = result.shaderErrors.length;
  writeFileSync(resolve(OUT, `shader-probe-${TAG}.json`), `${JSON.stringify(result, null, 2)}\n`);
  console.error(result.errors);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill();
}
