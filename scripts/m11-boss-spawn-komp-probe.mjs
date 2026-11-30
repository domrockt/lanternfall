#!/usr/bin/env node
/**
 * m11-boss-spawn-komp-probe.mjs — Lane m11-render3d-boss-spawn-komposition.
 *
 * Spawn-Komposition im Spawn-Moment (A10-Restpunkt, art-director): „Boss spawnt
 * am oberen Rand HINTER seiner HP-Leiste, Banner überdeckt die Mitte" — Spawn-
 * Komposition tiefer/ins Feld, Kopf nicht verdeckt.
 *
 * Harness wie scripts/m11-render3d-bossstage-probe.mjs, aber mit der ECHTEN
 * game-Kamera (main.ts CAM_SETUP.game nur gelesen: dist 25 seit kamera-zielbild,
 * bootBossSpawnKompProbe in bosses.ts), HUD in Phase "active" (beim echten
 * Spawn-Moment läuft der Announce schon — Platte + HP-Leiste sind sichtbar) und
 * Kopf-Zonen-Messung:
 * - Boss-Screen-Rect + headRect (oberes Drittel der BBox) je Shot
 * - Banner-Union (Platte ∪ HP-Leiste) + HP-Leisten-Rect + Top-Zone (inkl.
 *   Announce-Countdown-Rect) — Anker aus hud.ts NUR gelesen
 * - Überlappung px² (BBox-Projektion; 0 geometrisch ⇒ 0 verdeckte Pixel)
 * - Serien-Modus: je Boss (bone_lord/pale_shepherd Forge ~3 m, moor_queen
 *   Bridge 1,75 m) 3 Läufe × t0/t05/t15; frischer Page-Load je Lauf
 *   (debugSpawnBoss ignoriert Respawn des geparkten Slots — bossFlags).
 * - --sweep: max. 10 Anker-Varianten (festes Limit), Rang nach worst head-
 *   overlap (t0+t05) → body-overlap → clearance → inFrame (bone_lord, worst).
 *
 * Kein FPS-Budget → kein flock. Belege: ~/games/.evidence/m11-render3d-boss-spawn-komposition/
 * Abnahme-Shots (r1): shots/abnahme/m11-boss-spawn-komp-*.png (git-tracked).
 * Aufruf: node scripts/m11-boss-spawn-komp-probe.mjs [--sweep] [--phase vor|nach]
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-boss-spawn-komposition");
const SHOTS = resolve(REPO, "shots/abnahme");
const PORT = 6600 + Math.floor(Math.random() * 300);

const phaseArg = process.argv.includes("--phase") ? process.argv[process.argv.indexOf("--phase") + 1] : "vor";
const sweepArg = process.argv.includes("--sweep");

const log = (m) => console.log(`[m11-boss-spawn-komp] ${m}`);

const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden;position:relative}canvas{display:block}</style>
</head><body><script type="module">
import { bootBossSpawnKompProbe } from "/src/render3d/bosses.ts";
bootBossSpawnKompProbe();
window.__hudReady = (async () => {
  const hud = await import("/src/render3d/hud.ts");
  const cache = hud.createHudTextCache();
  // Spawn-Moment = Phase "active" (Announce ist abgelaufen): Platte + HP-Leiste.
  const vmA = hud.hudViewModelWithBoss(640, 360, hud.demoHudCoreState(120.5, "active"));
  const vmN = hud.hudViewModelWithBoss(640, 360, hud.demoHudCoreState(120.5, "announce"));
  const ops = hud.planHudOverlay(vmA, cache);
  const overlay = document.createElement("canvas");
  overlay.width = 640; overlay.height = 360;
  overlay.style.position = "absolute"; overlay.style.left = "0"; overlay.style.top = "0";
  overlay.style.width = "1280px"; overlay.style.height = "720px";
  overlay.style.imageRendering = "pixelated"; overlay.style.pointerEvents = "none";
  document.body.appendChild(overlay);
  const ctx = overlay.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  hud.applyHudOps(ctx, ops, cache);
  const union = (rects) => {
    const r = rects.filter(Boolean);
    const b = { x: Math.min(...r.map((q) => q.x)), y: Math.min(...r.map((q) => q.y)) };
    b.w = Math.max(...r.map((q) => q.x + q.w)) - b.x;
    b.h = Math.max(...r.map((q) => q.y + q.h)) - b.y;
    return b;
  };
  const rectsA = [vmA.boss?.plate, vmA.boss?.bar?.box];
  window.__bannerRect = union(rectsA);              // Spawn-Moment: Platte ∪ Leiste
  window.__hpBarRect = vmA.boss?.bar?.box ?? null;  // HP-Leiste (bossBarGeometry, nur gelesen)
  window.__topZoneRect = union([...rectsA, vmN.boss?.countdown?.box]); // inkl. Countdown-Rect
  return window.__bannerRect;
})();
</script></body></html>`;

async function waitForVite() {
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/bosses.ts`);
      if (r.ok) {
        // Fremde Dev-Server (parallele Lanes, anderes Repo) servieren denselben
        // Pfad OHNE meinen Probe-Export — Export verifizieren, sonst lief der
        // Lauf gegen den falschen Server (Beleg: Port-Kollision 5457).
        const text = await r.text();
        if (text.includes("bootBossSpawnKompProbe")) return;
      }
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("vite devserver nicht bereit (eigener Export fehlt oder Port belegt)");
}

const result = {
  script: "scripts/m11-boss-spawn-komp-probe.mjs",
  at: new Date().toISOString(),
  phase: phaseArg,
  rendererString: null,
  rendererValid: false,
  errors: [],
  banner: null,
  hpBar: null,
  topZone: null,
  gameCam: null,
  series: {},
  sweep: null,
  pass: false,
};

/** Überlappung zweier Rects in px² (0 geometrisch ⇒ 0 verdeckte Pixel). */
function overlapPx(r, b) {
  if (!r || !b) return 0;
  const ox = Math.max(0, Math.min(r.x1, b.x + b.w) - Math.max(r.x0, b.x));
  const oy = Math.max(0, Math.min(r.y1, b.y + b.h) - Math.max(r.y0, b.y));
  return Math.round(ox * oy);
}

/** Abstand (px) eines Boss-Rects zur Banner-Union: positiv = frei. */
function clearance(r, b) {
  if (!r || !b) return -1;
  const dLeft = r.x0 - (b.x + b.w); // Boss links vom Banner
  const dRight = b.x - r.x1; // Boss rechts vom Banner
  const dBelow = r.y0 - (b.y + b.h); // Boss UNTER dem Banner (Ziel-Komposition)
  const horiz = Math.max(dLeft, dRight);
  if (horiz >= 0) return Math.round(horiz);
  return Math.round(dBelow);
}

const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
  cwd: REPO,
  stdio: ["ignore", "ignore", "inherit"],
});

let browser = null;
let page = null;
try {
  await waitForVite();
  log(`vite auf :${PORT}`);
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const pw = await (async () => {
    try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
  })();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route("**/src/render3d/index.html*", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }));
  page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });

  async function loadPage() {
    await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html`, { waitUntil: "load" });
    await page.waitForFunction(() => window.__lf3d && window.__lf3d.bossReady && window.__hudReady, null, { timeout: 60000 });
    const ready = await page.evaluate(() => window.__lf3d.bossReady);
    result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
    result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString) && result.rendererString !== "unknown";
    if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);
    result.banner = await page.evaluate(() => window.__bannerRect);
    result.hpBar = await page.evaluate(() => window.__hpBarRect);
    result.topZone = await page.evaluate(() => window.__topZoneRect);
    result.gameCam = await page.evaluate(() => window.__lf3d.gameCam);
    return ready;
  }

  const ready = await loadPage();
  log(`Boss-Atlanten geladen: ${ready.loaded.join(", ")}, fehlend: ${ready.failed.join(", ") || "-"}`);
  log(`Renderer: ${result.rendererString}`);
  log(`Banner-Union: ${JSON.stringify(result.banner)} | HP-Leiste: ${JSON.stringify(result.hpBar)} | Top-Zone: ${JSON.stringify(result.topZone)} | Cam: ${JSON.stringify(result.gameCam)}`);

  const raf = () => page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));

  // Boss-Reihe: bone_lord (Forge ~3 m, fordernder Fall) + pale_shepherd (Forge)
  // + moor_queen (Bridge 1,75 m). Despawn zwischen den Reihen (Draw-Reihenfolge,
  // Lehre aus m11-render3d-boss-stage K5).
  const BOSSES = [
    { idx: 1, tag: "bone-lord", id: "bone_lord" },
    { idx: 2, tag: "pale-shepherd", id: "pale_shepherd" },
    { idx: 0, tag: "moor-queen", id: "moor_queen" },
  ];

  async function killAll() {
    await page.evaluate(() => {
      const s = window.__lf3d.src();
      for (let i = 0; i < s.bossView.alive.length; i++) s.hurtBoss(i, 1e9);
    });
    await raf();
  }

  /** Ein Spawn-Moment: rect + headRect + Kennzahlen; Shot nach Evidence (und
   *  bei shotName auch nach shots/abnahme). */
  async function measureMoment(boss, evName, shotName) {
    const rect = await page.evaluate((b) => window.__lf3d.screenRect(b), boss.id);
    const b = result.banner;
    const head = rect ? { x0: rect.headX0, y0: rect.headY0, x1: rect.headX1, y1: rect.headY1 } : null;
    const rec = {
      shot: shotName ?? evName,
      rect: rect ? {
        x0: Math.round(rect.x0), y0: Math.round(rect.y0),
        x1: Math.round(rect.x1), y1: Math.round(rect.y1),
      } : null,
      head: head ? {
        x0: Math.round(head.x0), y0: Math.round(head.y0),
        x1: Math.round(head.x1), y1: Math.round(head.y1),
      } : null,
      posX: rect ? rect.posX : -1,
      posZ: rect ? rect.posZ : -1,
      banner: b,
      hpBar: result.hpBar,
      headOverlapBannerPx: overlapPx(head, b),
      headOverlapBarPx: overlapPx(head, result.hpBar),
      headOverlapTopZonePx: overlapPx(head, result.topZone),
      bodyOverlapBannerPx: overlapPx(rect, b),
      inFrame: rect ? !!(rect.inFrameX && rect.inFrameY) : false,
      clearancePx: clearance(head, b),
    };
    const evAbs = join(EVIDENCE, evName);
    await page.screenshot({ path: evAbs });
    if (shotName) copyFileSync(evAbs, join(SHOTS, shotName));
    return rec;
  }

  if (sweepArg) {
    // ── Sweep (max. 10 Varianten, festes Limit): bone_lord (3 m, worst case),
    // je Variante frisch spawnen, t0 (Spawn-Moment) + t05 (Overshoot, größter
    // Zustand am Anker) messen; Rang: headOverlap=0 → bodyOverlap=0 → clearance.
    const SWEEP = [
      [0.5, 2.6], [0.5, 3.8], [0.7, 3.2],
      [0.9, 2.6], [0.9, 3.2], [0.9, 3.8],
      [1.2, 2.6], [1.2, 3.2], [1.45, 3.2], [1.45, 3.8],
    ];
    await loadPage();
    const boss = BOSSES[0];
    const rows = [];
    for (const [front, side] of SWEEP) {
      // Frische Seite je Variante: debugSpawnBoss ignoriert den Respawndes
      // geparkten Slots (bossFlags bleiben gesetzt) — Reload resettet das
      // Sim-Quelle-Flag deterministisch (gleiche Lehre wie Serien-Modus).
      await loadPage();
      await page.evaluate(({ f, s }) => window.__lf3d.setAnchor(f, s), { f: front, s: side });
      await page.evaluate((i) => window.__lf3d.spawn(i), boss.idx);
      await raf();
      const t0 = await measureMoment(boss, `sweep-${front}-${side}-t0.png`, null);
      await page.evaluate((n) => window.__lf3d.stepTicks(n), 30);
      await raf();
      const t05 = await measureMoment(boss, `sweep-${front}-${side}-t05.png`, null);
      const row = {
        front, side,
        t0: { head: t0.head, headOverlap: t0.headOverlapBannerPx, bodyOverlap: t0.bodyOverlapBannerPx, topZone: t0.headOverlapTopZonePx, inFrame: t0.inFrame, clearance: t0.clearancePx, rect: t0.rect },
        t05: { head: t05.head, headOverlap: t05.headOverlapBannerPx, bodyOverlap: t05.bodyOverlapBannerPx, topZone: t05.headOverlapTopZonePx, inFrame: t05.inFrame, clearance: t05.clearancePx, rect: t05.rect },
      };
      row.worstHead = Math.max(row.t0.headOverlap, row.t05.headOverlap);
      row.worstBody = Math.max(row.t0.bodyOverlap, row.t05.bodyOverlap);
      row.worstTopZone = Math.max(row.t0.topZone, row.t05.topZone);
      row.worstClearance = Math.min(row.t0.clearance, row.t05.clearance);
      row.inFrameBoth = row.t0.inFrame && row.t05.inFrame;
      rows.push(row);
      log(`sweep front=${front} side=${side}: head=${row.worstHead}px body=${row.worstBody}px topZone=${row.worstTopZone}px clearance=${row.worstClearance} inFrame=${row.inFrameBoth} rect(t05)=${row.t05.rect ? `${row.t05.rect.x0},${row.t05.rect.y0}-${row.t05.rect.x1},${row.t05.rect.y1}` : "-"}`);
    }
    const ranked = [...rows].sort((a, z) =>
      (a.worstHead - z.worstHead) || (a.worstBody - z.worstBody) ||
      (z.worstClearance - a.worstClearance) || (z.inFrameBoth - a.inFrameBoth));
    result.sweep = { rows, best: ranked[0] ?? null };
    log(`Sweep-Bester: front=${ranked[0]?.front} side=${ranked[0]?.side} (worstHead ${ranked[0]?.worstHead}px, worstBody ${ranked[0]?.worstBody}px, clearance ${ranked[0]?.worstClearance}px)`);
  } else {
    // ── Serien-Modus: je Boss 3 Läufe × t0/t05/t15 am CURRENT-Anker. Frischer
    // Page-Load je Lauf (Respawn desselben Slots ist durch bossFlags gesperrt).
    for (let run = 0; run < 3; run++) {
      if (run > 0) {
        await loadPage();
        log(`— Lauf ${run + 1}: frische Seite geladen —`);
      }
      for (const boss of BOSSES) {
        result.series[boss.tag] ??= { runs: [] };
        await page.evaluate((i) => window.__lf3d.spawn(i), boss.idx);
        await raf();
        const recs = {};
        for (const [label, ticks] of [["t0", 0], ["t05", 30], ["t15", 60]]) {
          if (ticks > 0) await page.evaluate((n) => window.__lf3d.stepTicks(n), ticks);
          await raf();
          const evName = `boss-spawn-komp-${phaseArg}-${boss.tag}-${label}-r${run + 1}.png`;
          const shotName = run === 0 ? `m11-boss-spawn-komp-${phaseArg}-${boss.tag}-${label}.png` : null;
          recs[label] = await measureMoment(boss, evName, shotName);
          const r = recs[label];
          log(`${boss.tag} r${run + 1} ${label}: headOv=${r.headOverlapBannerPx}px barOv=${r.headOverlapBarPx}px topZoneOv=${r.headOverlapTopZonePx}px bodyOv=${r.bodyOverlapBannerPx}px clearance=${r.clearancePx}px inFrame=${r.inFrame} rect=${r.rect ? `${r.rect.x0},${r.rect.y0}-${r.rect.x1},${r.rect.y1}` : "-"} head=${r.head ? `${r.head.x0},${r.head.y0}-${r.head.x1},${r.head.y1}` : "-"}`);
        }
        result.series[boss.tag].runs.push(recs);
        await killAll();
      }
    }
  }
  result.pass = result.errors.length === 0 && result.rendererValid;
} catch (e) {
  result.errors.push(String(e));
} finally {
  const json = sweepArg
    ? { ...result, sweep: result.sweep }
    : result;
  writeFileSync(join(EVIDENCE, sweepArg ? "boss-spawn-komp-sweep.json" : `boss-spawn-komp-${phaseArg}.json`), JSON.stringify(json, null, 2) + "\n");
  log(`Belege: ${EVIDENCE}/`);
  if (browser) await browser.close();
  vite.kill();
}
if (!result.pass) {
  log(`FAIL: ${result.errors.join(" | ")}`);
  process.exitCode = 1;
} else {
  log("PASS");
}
