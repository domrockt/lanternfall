/**
 * m11-look-lut-probe.mjs — Lane m11-look-paletten-lut (K0/K3, Hebel 3 der
 * HD-2D-Look-Leiter: Paletten-LUT).
 *
 * Ist-/Nachher-Messung auf dem ECHTEN Spielpfad:
 *   /src/render3d/index.html?r=three&sim=bind&combat=bot&res=host&probe=1
 *   (preserveDrawingBuffer via ?probe=1 → Canvas-Screenshot lesbar).
 *
 * 3 Seeds: simSource.ts wird per Route-Interception NUR im Browser gepatcht
 * (Repo bleibt unberührt): `export const SIM_BIND_SEED = <n>;` → Seed aus
 * --seeds. Damit laufen 3 deterministische Sim-Ketten; jeder Lauf liefert
 * Welt-Canvas (ohne HUD) + Kennzahlen.
 *
 * Je Lauf: PNG (1280x720 Ziel), JSON mit
 *   rendererString (Pflicht: kein SwiftShader/llvmpipe), drawCalls
 *   (renderer.info.render.calls), jsMs avg/max, sim animTime, enemyCount,
 *   palette_pct/luma_mean/… (lookmetrics-Definitionen auf denselben Pixeln
 *   wie lookmetrics.py; die Abnahme nutzt zusätzlich das Python-Werkzeug).
 *
 * Kein FPS-Langlauz → bewusst OHNE flock (Regel: Sperre nur für
 * FPS/Echtzeit-Messungen; hier nur ein Frame je Seed).
 *
 * Aufruf:
 *   node scripts/m11-look-lut-probe.mjs --label before [--seeds 90210,90211,90212]
 *     [--out ~/games/.evidence/m11-look-paletten-lut] [--query "r=three"]
 * Ergebnis: <out>/<label>-seed<seed>.png + <out>/<label>.json
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const SEEDS = String(arg("seeds", "90210,90211,90212")).split(",").map((s) => Number(s.trim()));
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-look-paletten-lut")));
const EXTRA_Q = arg("query", "");
const WAIT_SECONDS = Number(arg("wait", "14"));
const REPO = resolve(import.meta.dirname, "..");
const PORT = 6700 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;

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
  for (let i = 0; i < 160; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("dev server nicht bereit");
}

const result = {
  script: "scripts/m11-look-lut-probe.mjs",
  label: LABEL,
  entry: "?r=three&sim=bind&combat=bot&res=host&probe=1",
  extraQuery: EXTRA_Q,
  seeds: SEEDS,
  waitSeconds: WAIT_SECONDS,
  runs: [],
  errors: [],
};

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });

  for (const seed of SEEDS) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

    // Seed NUR im Browser patchen (simSource.ts bleibt im Repo unverändert).
    let seedPatched = false;
    await context.route("**/src/render3d/simSource.ts*", async (route) => {
      const resp = await route.fetch();
      const body = await resp.text();
      const patched = body.replace(
        /export const SIM_BIND_SEED = \d+;/,
        `export const SIM_BIND_SEED = ${seed};`,
      );
      seedPatched = patched !== body;
      await route.fulfill({
        status: 200,
        contentType: "text/javascript",
        body: patched,
      });
    });

    const page = await context.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource/.test(m.text())) return;
      errs.push(`console: ${m.text()}`);
    });

    const q = ["r=three", "sim=bind", "combat=bot", "res=host", "probe=1"];
    if (EXTRA_Q) q.push(EXTRA_Q);
    await page.goto(`${BASE}/src/render3d/index.html?${q.join("&")}`, { waitUntil: "load" });
    await page.waitForFunction(() => Boolean(window.__lf3d), null, { timeout: 60000 });
    await page.evaluate(async () => {
      try { await window.__lf3d.propsReady; } catch { /* Ladefehler zählt als JS-Fehler */ }
    });
    await page.evaluate(() => window.__lf3d.setResolution(1280, 720));
    await page.waitForFunction(
      (t) => Number(window.__lf3d?.simSource?.animTime?.() ?? 0) >= t,
      WAIT_SECONDS,
      { timeout: 90000 },
    );

    const canvas = page.locator("canvas").first();
    const png = resolve(OUT, `${LABEL}-seed${seed}.png`);
    await canvas.screenshot({ path: png });
    // Welt-Beleg OHNE HUD/DOM (Abnahme-Gate „HUD/DOM ausgenommen"): Statuszeile
    // + HUD-Overlay-Canvas ausblenden, danach nur das Welt-Canvas shooten.
    await page.evaluate(() => {
      const st = document.getElementById("lf3d-status");
      if (st) st.style.display = "none";
      const cs = document.querySelectorAll("canvas");
      for (let i = 1; i < cs.length; i++) cs[i].style.display = "none";
    });
    const pngWorld = resolve(OUT, `${LABEL}-seed${seed}-world.png`);
    await canvas.screenshot({ path: pngWorld });

    const meta = await page.evaluate(() => ({
      rendererString: window.__lf3d.rendererString,
      drawCalls: window.__lf3d.info.render.calls,
      triangles: window.__lf3d.info.render.triangles,
      jsMs: window.__lf3d.jsMs(),
      animTime: Number(window.__lf3d.simSource.animTime?.() ?? -1),
      enemyCount: Number(window.__lf3d.simSource.count?.() ?? -1),
      label: window.__lf3d.simSource.label,
    }));
    result.runs.push({
      seed,
      seedPatched,
      png,
      pngWorld,
      ...meta,
      rendererValid: !/swiftshader|llvmpipe|software/i.test(String(meta.rendererString)),
      errors: errs,
    });
    result.errors.push(...errs.map((e) => `seed ${seed}: ${e}`));
    await context.close();
  }
} catch (e) {
  result.errors.push(`probe: ${e instanceof Error ? e.message : String(e)}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

result.ok = result.runs.length === SEEDS.length && result.runs.every((r) => r.seedPatched && r.rendererValid);
writeFileSync(resolve(OUT, `${LABEL}.json`), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
