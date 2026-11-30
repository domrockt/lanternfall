// Lane m11-render3d-bellgolem-kloeppel — Klöppel-Sichtbarkeits-Probe.
// Muster: ~/tmp/m11-render3d-boot-bellgolem-probe/k3-abnahme.mjs (Boot-Probe-Lane):
// Entry ?propProbe=bell-golem, 1280×720 (Canvas 1:1), deterministische Phasen über
// setPoseTick (keine Wanduhr), preserveDrawingBuffer-Shots.
// Messung: Klöppel-Ball-Disk (aus __lf3d.ballScreen projiziert) vs. umgebender Ring
// (tatsächlicher Hintergrund: Glockeninnenraum/Fels) — Luminanz-Delta je Tick.
// Aufruf: node scripts/m11-bellgolem-kloeppel-probe.mjs --tag=vorher|nachher
//   vorher  → JSON + Shots NUR nach ~/games/.evidence/m11-render3d-bellgolem-kloeppel/
//   nachher → JSON nach evidence, Shots zusätzlich nach shots/abnahme/ (git)
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const TAG = args.tag ?? "vorher";
const REPO = fileURLToPath(new URL("..", import.meta.url));
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-bellgolem-kloeppel");
const SHOTS_GIT = resolve(REPO, "shots/abnahme");
const PORT = 5560 + Math.floor(Math.random() * 40);
const PHASES = [0, 30, 60, 90];
const log = (m) => console.log(`[kloeppel-probe ${TAG}] ${m}`);

// Tor (festgelegt vor der Vorher-Messung, Begründung in docs/lanes/m11-render3d-bellgolem-kloeppel.md):
// Gate A Lesbarkeit (BINDEND): Luminanz-Delta Ball-Disk vs. Ring >= 40/255 in ruhe UND phase-30
//   (~16 % Weber-Kontrast, deutlich über der ~10 %-Lesbarkeits-Schwelle dunkler Szenen).
// Gate B warmer Hintergrund (MESSGRÖSSE): phase-30 Ring-Luminanz >= 60. Ursprünglich als
//   Operationalisierung der AD-Silhouette fixiert; der Sweep (K2, committed) hat die Silhouette-
//   Hypothese falsifiziert: Ball steht in phase-30/60 hinter Schürze/Beinen (Oklusion), warm-lit
//   Eisen mischt sich mit jedem Hintergrund. Gate B bleibt als Messgröße im JSON, ist aber NICHT
//   mehr bindend (gateBSuperseded) — die visuelle Entscheidung trifft der art-director (K4).
const GATE_A = 40;
const GATE_B_RING_LUM = 60;

const result = {
  script: "scripts/m11-bellgolem-kloeppel-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  url: `http://127.0.0.1:${PORT}/src/render3d/index.html?propProbe=bell-golem`,
  gateA: GATE_A,
  gateBRingLum: GATE_B_RING_LUM,
  pageErrors: [],
  consoleErrors: [],
  propReady: null,
  rendererString: null,
  rendererValid: false,
  phases: [],
  pass: false,
};

// Misst im Seite: Disk-Mittel (r <= 0.6·rpx) vs. Ring-Mittel (1.3–1.9·rpx) aus dem
// gerenderten Canvas (preserveDrawingBuffer). Luminanz ITU-R BT.709.
const measureFn = (m) => {
  const src = document.querySelector("canvas");
  const c2 = document.createElement("canvas");
  c2.width = 1280;
  c2.height = 720;
  const g = c2.getContext("2d");
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, 1280, 720).data;
  const lum = (r, gg, b) => 0.2126 * r + 0.7152 * gg + 0.0722 * b;
  const disk = [];
  const ring = [];
  const { cx, cy, rpx } = m;
  const x0 = Math.max(0, Math.floor(cx - 2 * rpx));
  const x1 = Math.min(1279, Math.ceil(cx + 2 * rpx));
  const y0 = Math.max(0, Math.floor(cy - 2 * rpx));
  const y1 = Math.min(719, Math.ceil(cy + 2 * rpx));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const rr = Math.sqrt(dx * dx + dy * dy) / rpx;
      if (rr > 1.9) continue;
      const i = (y * 1280 + x) * 4;
      const px = [img[i], img[i + 1], img[i + 2]];
      if (rr <= 0.6) disk.push(px);
      else if (rr >= 1.3) ring.push(px);
    }
  }
  const mean = (arr) => [0, 1, 2].map((k) => arr.reduce((s, p) => s + p[k], 0) / arr.length);
  const md = mean(disk);
  const mr = mean(ring);
  const lumD = lum(md[0], md[1], md[2]);
  const lumR = lum(mr[0], mr[1], mr[2]);
  const chanDelta = [0, 1, 2].reduce((s, k) => s + Math.abs(md[k] - mr[k]), 0) / 3;
  return { disk: md, ring: mr, diskCount: disk.length, ringCount: ring.length, lumDisk: lumD, lumRing: lumR, lumDelta: Math.abs(lumD - lumR), chanDelta };
};

const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] });
let browser = null;
try {
  for (let i = 0; i < 150; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/main.ts`); if (r.ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 250));
    if (i === 149) throw new Error("vite devserver nicht bereit");
  }
  log(`vite auf :${PORT}`);
  mkdirSync(EVIDENCE, { recursive: true });
  const pw = await (async () => { try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); } })();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.pageErrors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") result.consoleErrors.push(m.text()); });
  await page.goto(result.url, { waitUntil: "load" });
  await page.waitForFunction(() => window.__lf3d?.propReady, null, { timeout: 60000 });
  result.propReady = await page.evaluate(() => window.__lf3d.propReady);
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString) && result.rendererString !== "unknown";
  log(`Renderer: ${result.rendererString}`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);
  if (result.propReady.source !== "prop" || result.propReady.fallback) throw new Error(`FALLBACK: ${JSON.stringify(result.propReady)}`);

  for (const t of PHASES) {
    await page.evaluate((tick) => window.__lf3d.setPoseTick(tick), t);
    await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
    const tag = t === 0 ? "ruhe" : `phase-${t}`;
    const shotName = `m11-bellgolem-kloeppel-${TAG}-${tag}.png`;
    const shotPaths = [join(EVIDENCE, shotName)];
    if (TAG === "nachher") {
      mkdirSync(SHOTS_GIT, { recursive: true });
      shotPaths.push(join(SHOTS_GIT, `m11-bellgolem-kloeppel-${tag}.png`));
    }
    for (const p of shotPaths) await page.screenshot({ path: p });
    const screen = await page.evaluate(() => window.__lf3d.ballScreen());
    const pose = await page.evaluate(() => window.__lf3d.pose());
    const metric = await page.evaluate(measureFn, screen);
    result.phases.push({ tag, tick: t, pose, screen, metric, shots: shotPaths });
    log(`${tag} ball@(${screen.cx.toFixed(0)},${screen.cy.toFixed(0)}) r=${screen.rpx.toFixed(1)}px lumDelta=${metric.lumDelta.toFixed(1)} lumRing=${metric.lumRing.toFixed(1)}`);
  }

  const by = Object.fromEntries(result.phases.map((p) => [p.tag, p.metric.lumDelta]));
  const ringLum30 = result.phases.find((p) => p.tag === "phase-30")?.metric.lumRing ?? 0;
  result.gateBSuperseded = true;
  result.pass =
    result.pageErrors.length === 0 &&
    result.consoleErrors.length === 0 &&
    result.phases.length === 4 &&
    by.ruhe >= GATE_A &&
    by["phase-30"] >= GATE_A;
  log(`Gate A (>=${GATE_A}): ruhe=${by.ruhe?.toFixed(1)} phase-30=${by["phase-30"]?.toFixed(1)} — Gate B Messgröße Ring-Lum phase-30 (${GATE_B_RING_LUM}): ${ringLum30.toFixed(1)} → ${result.pass ? "PASS" : "FAIL"}`);
  writeFileSync(join(EVIDENCE, `kloeppel-${TAG}.json`), JSON.stringify(result, null, 2) + "\n");
  if (!result.pass) process.exitCode = 1;
} catch (e) {
  result.pageErrors.push(String(e?.message ?? e));
  writeFileSync(join(EVIDENCE, `kloeppel-${TAG}.json`), JSON.stringify(result, null, 2) + "\n");
  log(`FAIL: ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  vite.kill("SIGTERM");
}
