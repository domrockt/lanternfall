/**
 * m11-render3d-simbind-probe.mjs — Lane m11-render3d-sim-bind (K5).
 *
 * Probe auf der dist-AUSGABE mit der ECHTEN Sim-Kette (`?sim=bind`,
 * SimBindSource, fester Seed 90210 — src/render3d/simSource.ts):
 * - rendert ≥ SECONDS Sekunden (Default 60) headless auf der iGPU,
 * - zählt JS-/Console-Fehler (0 Pflicht),
 * - liest den WebGL-Renderer-String (SwiftShader/llvmpipe = ungültig),
 * - misst FPS + Frame-Zeit (rAF-Ticks + __lf3d.jsMs),
 * - belegt Quellen-Bindung (simSource.injected/kind/label) und Konsistenz
 *   mit der Sim-Ausgabe: Gegnerzahl wächst nach Wellenrate, Tick läuft,
 *   Spieler/Gegner bewegen sich.
 *
 * Determinismus-Gegenstück (bitgleicher Vergleich) liegt im Vitest-Test
 * tests/render3d-sim-bind.test.ts; diese Probe ist der Lauf-Beleg.
 *
 * Aufruf (FPS/Frame-Zeit = Echtzeit-Messung → Mess-Sperre):
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-render3d-simbind-probe.mjs \
 *     [--dist dist] [--seconds 60] [--viewport 1280x720] \
 *     [--shot shots/abnahme/m11-render3d-sim-bind-1280x720.png] \
 *     [--out ~/games/.evidence/m11-render3d-sim-bind/probe.json]
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, copyFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const SECONDS = Number(arg("seconds", "60"));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const SHOT = arg("shot", "shots/abnahme/m11-render3d-sim-bind-1280x720.png");
const OUT = arg("out", resolve(homedir(), "games/.evidence/m11-render3d-sim-bind/probe.json"));

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-render3d-simbind-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  viewport: `${VW}x${VH}`,
  renderSeconds: SECONDS,
  simBind: { url: "?sim=bind", injected: false, kind: null, label: null, seed: 90210 },
  errors: [],
  rendererString: null,
  rendererValid: false,
  render3d: { booted: false, frames: 0, fps: null, lowRes: null, jsMs: null },
  simCheck: { tickStart: null, tickEnd: null, countStart: null, countEnd: null, playerStart: null, playerEnd: null, countInWaveCorridor: false, moved: false },
  renderCheck: { trisStart: null, trisEnd: null, distToPlayer: null, pixelMaxDiff: null, rendered: false },
  props: { missingGlb: [] },
  shot: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build ausführen.`);
  process.exit(1);
}

// Statischer Server (wie build-probe: python3 http.server auf dist)
const port = 5800 + Math.floor(Math.random() * 300);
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
let lastFailedUrl = "";
try {
  await waitReady();
  mkdirSync(resolve(OUT, ".."), { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    // Bekannte 404s der .glb-Requisiten (Asset-Pipeline liefert v2/props
    // separat; propsGltf fällt auf Prozedural-Fallbacks zurück) sind kein
    // Renderer-Fehler → eigenes Feld, nicht pass-relevant.
    const t = m.text();
    if (m.type() !== "error") return;
    if (/Failed to load resource.*404/.test(t) && /\/v2\/props\//.test(lastFailedUrl)) {
      result.props.missingGlb.push(lastFailedUrl.split("/").pop());
      return;
    }
    result.errors.push(`console: ${t}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) lastFailedUrl = r.url();
  });
  await page.goto(`${base}/render3d/index.html?sim=bind&probe=1`, { waitUntil: "load" });
  const t0 = Date.now();

  // Boot belegt: Status-Zeile zeigt die GEBUNDENE Quelle („REAL (bound“).
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("REAL (bound"),
    { timeout: 15000 },
  );
  result.render3d.booted = true;

  // Ist-Snapshot: Quelle, Tick, Gegnerzahl, Spielerposition
  const start = await page.evaluate(() => {
    const h = window.__lf3d;
    return {
      rendererString: h.rendererString,
      lowRes: { ...h.lowRes },
      sim: {
        injected: h.simSource.injected,
        kind: h.simSource.kind,
        label: h.simSource.label,
      },
      tick: h.simSource.tick?.() ?? null,
      count: h.simSource.count(),
      player: h.sight.player(),
      tris: h.info.render.triangles,
    };
  });
  result.render3d.lowRes = start.lowRes;
  result.renderCheck.trisStart = start.tris;
  result.simBind.injected = start.sim.injected;
  result.simBind.kind = start.sim.kind;
  result.simBind.label = start.sim.label;
  result.simCheck.tickStart = start.tick;
  result.simCheck.countStart = start.count;
  result.simCheck.playerStart = start.player;

  // ≥ SECONDS Sekunden echtes Rendern zählen (rAF-Ticks) + Frame-Zeiten;
  // Zwischen-Shots (20/40 s) belegen die Gegner BEWEGUNG auf dem Weg zum
  // Spieler (End-Shot allein zeigt nur die gedrängte Horde am Spieler).
  const midShots = [];
  for (const at of [20, 40]) {
    if (at < SECONDS) {
      await page.waitForTimeout(at * 1000 - (Date.now() - t0));
      midShots.push(at);
      await page.screenshot({ path: resolve(OUT, "..", `mid-${at}s.png`) });
    }
  }
  result.render3d.frames = await page.evaluate((seconds) => {
    return new Promise((res) => {
      let frames = 0;
      let last = performance.now();
      let sum = 0;
      let max = 0;
      const start = performance.now();
      function tick() {
        const now = performance.now();
        const dt = now - last;
        last = now;
        if (frames > 0) { sum += dt; if (dt > max) max = dt; }
        frames++;
        if (now - start < seconds * 1000) requestAnimationFrame(tick);
        else {
          window.__lf3d.__frameMs = { avg: sum / Math.max(1, frames - 1), max };
          res(frames);
        }
      }
      requestAnimationFrame(tick);
    });
  }, SECONDS);

  const end = await page.evaluate(() => {
    const h = window.__lf3d;
    return {
      tick: h.simSource.tick?.() ?? null,
      count: h.simSource.count(),
      player: h.sight.player(),
      jsMs: h.jsMs?.() ?? null,
      frameMs: h.__frameMs ?? null,
      tris: h.info.render.triangles,
    };
  });
  result.render3d.midShots = midShots;
  result.render3d.fps = Number((result.render3d.frames / SECONDS).toFixed(2));
  result.renderCheck.trisEnd = end.tris;
  result.render3d.jsMs = end.jsMs;
  result.render3d.frameMs = end.frameMs ?? null;
  result.simCheck.tickEnd = end.tick;
  result.simCheck.countEnd = end.count;
  result.simCheck.playerEnd = end.player;

  result.rendererString = start.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(start.rendererString));
  if (!result.rendererValid) {
    result.errors.push(`Ungültiger WebGL-Renderer: ${start.rendererString} (SwiftShader/Software-Belege sind ungültig)`);
  }

  // Konsistenz mit der Sim-Ausgabe (K5-AE): Tick läuft (60 Hz ± Toleranz),
  // Gegnerzahl wächst nach Wellenrate (Minute 0: 0,38/s → 60 s ≈ 23; 90 s ≈ 34),
  // Spieler + Gegner bewegen sich.
  const simSeconds = (end.tick - start.tick) / 60;
  const expectedMin = Math.floor(0.38 * simSeconds * 0.6); // grober Korridor
  const expectedMax = Math.ceil(0.38 * simSeconds * 1.6) + 6;
  result.simCheck.simSeconds = Number(simSeconds.toFixed(1));
  result.simCheck.countInWaveCorridor = end.count > start.count
    && end.count >= expectedMin && end.count <= expectedMax;
  result.simCheck.moved = Math.hypot(
    end.player.x - start.player.x, end.player.z - start.player.z,
  ) > 0.5;
  if (!result.simBind.injected || result.simBind.kind !== "sim") {
    result.errors.push("Quelle nicht gebunden: simSource.injected/kind ≠ sim");
  }
  if (!result.simCheck.countInWaveCorridor) {
    result.errors.push(`Gegnerzahl außerhalb des Wellen-Korridors: ${start.count} → ${end.count} in ${simSeconds.toFixed(1)} s`);
  }
  if (!result.simCheck.moved) {
    result.errors.push("Spieler hat sich nicht bewegt (Sim läuft nicht?)");
  }
  if (!(end.tick > (start.tick ?? 0))) {
    result.errors.push("Sim-Tick ist nicht fortgelaufen");
  }

  // Render-Nachweis (Review-FAIL K2): Gegner müssen WIRKLICH gerendert sein.
  // Pixel-Diff am projizierten Gegner: gleiche Pixel einmal MIT, einmal OHNE
  // Billboard-Layer lesen (probe=1 → preserveDrawingBuffer) — Differenz > 0
  // beweist gerenderte Gegner-Pixel direkt im Buffer. (Δtris taugt nicht:
  // die Kapazitäts-Sicht zeichnet alle Slots, geparkte werden geclippt.)
  const nearest = await page.evaluate(() => {
    const h = window.__lf3d;
    const p = h.sight.player();
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < 256; i++) {
      const e = h.enemyWorld(i);
      if (!e || e.x === -1000) continue; // geparkter Slot
      const c = h.project(e.x, e.z);
      if (!c) continue; // hinter der Kamera
      const [W, H] = h.lowRes ? [h.lowRes.w, h.lowRes.h] : [1280, 720];
      if (c[0] < 30 || c[0] > W - 30 || c[1] < 30 || c[1] > H - 30) continue; // off-screen
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < bestD) { bestD = d; best = { e, c }; }
    }
    if (!best) return { pts: null, dist: null };
    const [cx, cy] = best.c;
    const pts = [];
    for (let dx = -8; dx <= 8; dx += 4) {
      for (let dy = -8; dy <= 8; dy += 4) pts.push([cx + dx, cy + dy]);
    }
    return { pts, dist: Number(bestD.toFixed(2)) };
  });
  result.renderCheck.distToPlayer = nearest.dist;
  if (!nearest.pts) {
    result.errors.push("Kein Gegner im Kamera-Frustum projizierbar — Render-Nachweis nicht möglich");
  } else {
    const sample = await page.evaluate(async (pts) => {
      const h = window.__lf3d;
      async function grab(visible) {
        h.billboards.mesh.visible = visible;
        h.billboards.shadows.visible = visible;
        h.pending = pts;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const out = h.last;
        h.pending = null;
        return out;
      }
      const withBb = await grab(true);
      const withoutBb = await grab(false);
      h.billboards.mesh.visible = true;
      h.billboards.shadows.visible = true;
      let maxDiff = 0;
      for (let i = 0; i < withBb.length; i++) {
        for (let c = 0; c < 3; c++) {
          maxDiff = Math.max(maxDiff, Math.abs(withBb[i][c] - withoutBb[i][c]));
        }
      }
      return { maxDiff };
    }, nearest.pts);
    result.renderCheck.pixelMaxDiff = sample.maxDiff;
    result.renderCheck.rendered = sample.maxDiff > 12;
    if (!result.renderCheck.rendered) {
      result.errors.push(`Gegner-Pixel nicht nachweisbar: maxDiff=${sample.maxDiff} am projizierten Gegner (dist=${nearest.dist} m)`);
    }
  }

  result.shot = SHOT;
  mkdirSync(resolve(SHOT, ".."), { recursive: true });
  await page.screenshot({ path: resolve(SHOT) });
  copyFileSync(resolve(SHOT), resolve(OUT, "..", SHOT.split("/").pop()));
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass =
  result.errors.length === 0 &&
  result.render3d.booted &&
  result.render3d.frames >= SECONDS * 30 && // >30 FPS über den Zeitraum = rendert live
  result.rendererValid &&
  result.renderCheck.rendered === true;

writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
