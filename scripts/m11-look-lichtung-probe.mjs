/**
 * scripts/m11-look-lichtung-probe.mjs — Lane m11-look-lichtung-komposition
 * (Hebel 1 der Landschafts-Leiter: KOMPOSITION, Vorbild
 * ~/games/.lookdev/shots/lookdev-leiter.png Stufe 6).
 *
 * Messauftrag K0/K4 — EINE Probe, VOR der Messung fixierte Grenzen:
 *   - 1280×720 Viewport, ECHTER Game-Entry (dist/render3d/index.html?res=host&mock=1),
 *     Spiel-Kamera CAM_SETUP.game (dist 25 / tilt 50 / fov 25).
 *   - 3 Posen (Seed A/B/C): A = begehbarer Punkt nahe Feldmitte (Anker),
 *     B = A + 34 m in +x, C = A + 34 m in +z (je deterministisch auf den
 *     nächsten begehbaren Punkt geschnappt). Der WELT-Seed ist konstant 1234
 *     (worldfield-SSOT) — die drei „Seeds" sind drei Kamera-Stichproben
 *     desselben deterministischen Feldes.
 *   - lookmetrics.py (Claude-Werkzeug, unverändert) je PNG.
 *   - Gates (Briefing): flat_run_pct <= 5, focal_ratio >= 1.2 in 3/3 Posen.
 *   - Renderer-String Pflicht (SwiftShader/llvmpipe = ungültig), 0 JS-Fehler.
 *
 * KEINE FPS-/Zeit-Messung → OHNE flock starten:
 *   npm run build   (einmal, dist/ muss aktuell sein)
 *   node scripts/m11-look-lichtung-probe.mjs --tag=vorher
 *   node scripts/m11-look-lichtung-probe.mjs --tag=nachher
 *
 * Ausgabe: ~/games/.evidence/m11-look-lichtung-komposition/<tag>-probe.json
 *          …/<tag>-seed{A,B,C}.png
 */
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0) return process.argv[i + 1] ?? fallback;
  const p = process.argv.find((a) => a.startsWith(`--${name}=`));
  return p ? p.slice(name.length + 3) : fallback;
}

const TAG = arg("tag", "vorher");
const DIST = resolve(arg("dist", "dist"));
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-look-lichtung-komposition")));
const VW = 1280;
const VH = 720;
const SPACING_M = 34; // Posenschritt = Lichtungs-Rasterweite (Design 34 m ± 6)
const LOOKMETRICS = resolve(homedir(), "games/.tools/lookmetrics.py");

/** Vorab fixierte Tore (Briefing „Gate des Hebels"). */
const GATES = { flatRunMax: 5, focalRatioMin: 1.2 };

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const port = 6300 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch {
      /* noch nicht bereit */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("statischer Server nicht bereit");
}

const result = {
  script: "scripts/m11-look-lichtung-probe.mjs",
  at: new Date().toISOString(),
  lane: "m11-look-lichtung-komposition",
  tag: TAG,
  resolution: { viewport: `${VW}x${VH}`, buffer: "640x360 (lowRes, ganzzahlig 2x)" },
  entryPath: "render3d/index.html?res=host&mock=1",
  worldSeed: 1234,
  rendererString: null,
  rendererValid: false,
  poses: null,
  metrics: {},
  gates: { ...GATES },
  gateVerdict: null,
  errors: [],
  pass: false,
};

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });

  await page.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 30000 },
  );
  await page.waitForFunction(() => !!window.__lf3d?.sight?.setPose, { timeout: 20000 });

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));

  // Props (GLB) fertig laden, damit Vorher/Nachher dieselbe Grundlage haben.
  await page.evaluate(async () => {
    try {
      await window.__lf3d.propsReady;
    } catch {
      /* Fallback: ohne Props weiter */
    }
  });

  const poses = await page.evaluate((spacing) => {
    const walkable = (x, z) => window.__lf3d.fieldProbe(x, z).cell === 0;
    const near = (cx, cz) => {
      for (let r = 0; r <= 40; r += 1) {
        for (let a = 0; a < 16; a++) {
          const x = cx + Math.cos((a / 16) * Math.PI * 2) * r;
          const z = cz + Math.sin((a / 16) * Math.PI * 2) * r;
          if (walkable(x, z)) return { x: Math.round(x), z: Math.round(z) };
        }
      }
      return { x: cx, z: cz };
    };
    const a = near(64, 64);
    return {
      A: a,
      B: near(a.x + spacing, a.z),
      C: near(a.x, a.z + spacing),
    };
  }, SPACING_M);
  result.poses = poses;

  await page.evaluate(() => window.__lf3d.sight.setCamera("game"));

  for (const key of ["A", "B", "C"]) {
    const p = poses[key];
    await page.evaluate(
      ({ x, z }) => {
        window.__lf3d.sight.setPose(x, z);
        return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(null))));
      },
      p,
    );
    await page.waitForTimeout(450); // 2+ Frames Licht/Nebel/Details nachziehen
    const file = join(OUT, `${TAG}-seed${key}.png`);
    await page.screenshot({ path: file });
    const state = await page.evaluate(({ x, z }) => ({
      player: window.__lf3d.sight.player(),
      ground: window.__lf3d.fieldProbe(x, z),
      calls: window.__lf3d.info?.render?.calls ?? null,
    }), p);
    result.metrics[key] = { shot: file, ...state };
  }

  // lookmetrics (unverändertes Werkzeug) je PNG.
  for (const key of ["A", "B", "C"]) {
    const shot = result.metrics[key].shot;
    const lm = spawnSync("python3", [LOOKMETRICS, shot], { encoding: "utf8" });
    if (lm.status !== 0) {
      result.errors.push(`lookmetrics ${key}: ${lm.stderr || lm.status}`);
      continue;
    }
    const parsed = JSON.parse(lm.stdout.trim().split("\n").pop());
    result.metrics[key] = { ...result.metrics[key], ...parsed };
  }

  const keys = ["A", "B", "C"].filter((k) => typeof result.metrics[k]?.focal_ratio === "number");
  result.gateVerdict = {
    seedsMeasured: keys.length,
    flatRunOk: keys.length === 3 && keys.every((k) => result.metrics[k].flat_run_pct <= GATES.flatRunMax),
    focalOk: keys.length === 3 && keys.every((k) => result.metrics[k].focal_ratio >= GATES.focalRatioMin),
  };
  result.pass =
    result.rendererValid &&
    result.errors.length === 0 &&
    keys.length === 3 &&
    result.gateVerdict.flatRunOk &&
    result.gateVerdict.focalOk;

  writeFileSync(join(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({
    tag: TAG,
    renderer: result.rendererString,
    metrics: Object.fromEntries(keys.map((k) => [k, {
      focal_ratio: result.metrics[k].focal_ratio,
      flat_run_pct: result.metrics[k].flat_run_pct,
      warm_pct: result.metrics[k].warm_pct,
      green_pct: result.metrics[k].green_pct,
      edge_pct: result.metrics[k].edge_pct,
      palette_pct: result.metrics[k].palette_pct,
      luma_mean: result.metrics[k].luma_mean,
      value_steps: result.metrics[k].value_steps,
    }])),
    gateVerdict: result.gateVerdict,
    errors: result.errors,
    pass: result.pass,
    out: OUT,
  }, null, 2));
  process.exitCode = result.pass ? 0 : 1;
} catch (err) {
  result.errors.push(String(err && err.stack ? err.stack : err));
  try {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
  } catch {
    /* ignore */
  }
  console.error(result.errors.join("\n"));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
