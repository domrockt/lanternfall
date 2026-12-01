#!/usr/bin/env node
/**
 * m11-bind-parietaet-probe.mjs — Lane m11-render3d-bind-parietaet-skalierung (K0/K5).
 *
 * Belegt die drei Paritäts-Lücken des 3D-Entry-Spielmodus (`?sim=bind`,
 * combatMode "player") gegen die v1-/Run-SSOT und später den Fix:
 *
 *  (a) Gegner-Tempo: Geschwindigkeit eines regulären Ring-Spawns bei
 *      t = 0/300/900 s Sim-Zeit. SSOT = `def.speed * enemySpeedScale(elapsed)`
 *      (src/systems/Spawner.ts:459, src/logic/scaling.ts:34).
 *      Erwartung nach Fix: |Ist − SSOT| ≤ 0,1 %.
 *  (b) XP je Gem: `grantXp(4)` bei aktivem Charakter kael vs. mira.
 *      SSOT = `Math.max(0, amount * (1 + xpPct/100))` (src/scenes/Run.ts:1646,
 *      Kael xpPct −25 → 75 % von Mira) und xpPct 0 (Mira) = unverändert.
 *  (c) Charakterwechsel: Start-Build (Waffe + Mods) vor/nach
 *      `setPlayerCharacter("mira")`. Vor dem Fix fehlt die API (Konstante
 *      BIND_PLAYER_CHARACTER = "kael", simSource.ts:159) — die Probe meldet
 *      das ehrlich als `apiPresent: false` + Konstante-Startwaffe.
 *  (d) Browser: `?sim=bind` 1280x720, 0 JS-/Console-Fehler, Renderer-String
 *      (SwiftShader/llvmpipe = ungültig) + Abnahme-Screenshot.
 *
 * Läuft OHNE flock (reine Sim-/Logik-Nummern + ein kurzer Browser-Boot;
 * keine FPS-Aussage). TS-Importe über vite ssrLoadModule
 * (Muster m11-simsource-levelup-probe.mjs).
 *
 * Aufruf:
 *   node scripts/m11-bind-parietaet-probe.mjs [--tag baseline] [--dist dist]
 *     [--shot shots/abnahme/m11-bind-parietaet-1280x720.png]
 *     [--out ~/games/.evidence/m11-render3d-bind-parietaet-skalierung/probe-<tag>.json]
 *     [--skip-browser]
 *
 * Grenzen VOR der Messung fixiert (kein Nachjustieren):
 *   SPEED_TOL = 0.001 (0,1 %), XP_RATIO_KAEL_MIRA = 0.75 ± 0.001,
 *   JS-Fehler = 0, Renderer != SwiftShader/llvmpipe/software.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

const REPO = resolve(import.meta.dirname, "..");
const require = createRequire(join(REPO, "package.json"));

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const TAG = arg("tag", "probe");
const DIST = resolve(REPO, arg("dist", "dist"));
const SHOT = arg("shot", "shots/abnahme/m11-bind-parietaet-1280x720.png");
const EVIDENCE_DIR = join(homedir(), "games/.evidence/m11-render3d-bind-parietaet-skalierung");
const OUT = arg("out", join(EVIDENCE_DIR, `probe-${TAG}.json`));
const SKIP_BROWSER = process.argv.includes("--skip-browser");

// ── Vorab fixierte Grenzen ──────────────────────────────────────────────────
const SEED = 90210; // SIM_BIND_SEED
const SPEED_TIMES_S = [0, 300, 900];
const SPEED_TOL = 0.001; // 0,1 %
const XP_AMOUNT = 4; // < xpToNext(1) = 8 → kein Level-Up, reiner XP-Gewinn
const XP_RATIO_KAEL_MIRA = 0.75;
const XP_RATIO_TOL = 0.001;

const result = {
  script: "scripts/m11-bind-parietaet-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  seed: SEED,
  thresholds: { speedTol: SPEED_TOL, xpAmount: XP_AMOUNT, xpRatioKaelMira: XP_RATIO_KAEL_MIRA, xpRatioTol: XP_RATIO_TOL },
  gaps: {
    speed: { rows: [], pass: false, gapBeforeFix: null },
    xp: { rows: [], ratio: null, pass: false },
    character: { apiPresent: false, before: null, after: null, pass: false },
  },
  browser: { ran: false, errors: [], rendererString: null, rendererValid: false, shot: null, enemies: null, slots: null, tick: null },
  errors: [],
  pass: false,
};

const log = (m) => console.log(`[m11-bind-parietaet:${TAG}] ${m}`);

// ── Teil 1: Sim-/Logik-Nummern (node, ohne Browser) ─────────────────────────
const vite = await import(require.resolve("vite"));
const server = await vite.createServer({
  root: REPO,
  configFile: join(REPO, "vite.config.ts"),
  logLevel: "silent",
  server: { middlewareMode: true },
});

try {
  const { createSimBindSource, playerStartBuild, SIM_BIND_SEED } = await server.ssrLoadModule(
    "/src/render3d/simSource.ts",
  );
  const { ENEMIES } = await server.ssrLoadModule("/src/data/enemies.ts");
  const { CHARACTERS } = await server.ssrLoadModule("/src/data/characters.ts");
  const { enemySpeedScale } = await server.ssrLoadModule("/src/logic/scaling.ts");
  const { xpToNext } = await server.ssrLoadModule("/src/sim/systems-waves.ts");

  if (SIM_BIND_SEED !== SEED) result.errors.push(`SIM_BIND_SEED ${SIM_BIND_SEED} != ${SEED}`);
  const PROBE_ENEMY = "slime";
  const def = ENEMIES[PROBE_ENEMY];

  // (a) Gegner-Tempo bei 0/300/900 s — echte Sim-Ticks, dann ein Ring-Spawn.
  for (const t of SPEED_TIMES_S) {
    const src = createSimBindSource(SEED, { combat: "player" });
    const ticks = Math.round(t * 60);
    for (let i = 0; i < ticks; i++) src.stepTick();
    const actual = src.debugSpawnSpeed(PROBE_ENEMY);
    const expected = def.speed * enemySpeedScale(t);
    const deltaPct = expected === 0 ? 0 : ((actual - expected) / expected) * 100;
    const ok = Math.abs(actual - expected) <= Math.abs(expected) * SPEED_TOL;
    result.gaps.speed.rows.push({
      tSec: t,
      simTicks: ticks,
      enemy: PROBE_ENEMY,
      defSpeedPx: def.speed,
      speedScale: Number(enemySpeedScale(t).toFixed(6)),
      expectedPx: Number(expected.toFixed(6)),
      actualPx: Number(actual.toFixed(6)),
      deltaPct: Number(deltaPct.toFixed(4)),
      ok,
    });
    log(`(a) t=${t}s: Ist ${actual.toFixed(4)} px/s vs SSOT ${expected.toFixed(4)} px/s (${deltaPct.toFixed(3)} %)`);
  }
  result.gaps.speed.pass = result.gaps.speed.rows.every((r) => r.ok);
  // Die Lücke selbst: bei 300 s liefert der Bind-Spawn ohne Scale den Rohwert.
  const row300 = result.gaps.speed.rows.find((r) => r.tSec === 300);
  result.gaps.speed.gapBeforeFix = row300 ? Number(((row300.defSpeedPx - row300.expectedPx) / row300.expectedPx * 100).toFixed(3)) : null;

  // (b) XP je Gem für kael vs. mira (gleicher Betrag) + Level-2-Gem-Budget.
  for (const char of ["kael", "mira"]) {
    const src = createSimBindSource(SEED, { combat: "player" });
    if (typeof src.setPlayerCharacter === "function") src.setPlayerCharacter(char);
    const xp0 = src.xp;
    src.grantXp(XP_AMOUNT);
    const gain = src.xp - xp0;
    const pct = CHARACTERS[char].mods?.xpPct ?? 0;
    const expectedGain = Math.max(0, XP_AMOUNT * (1 + pct / 100));
    const gemsToLevel2 = gain > 0 ? Math.ceil(xpToNext(1) / gain) : null;
    result.gaps.xp.rows.push({
      char,
      xpPct: pct,
      amount: XP_AMOUNT,
      expectedGain: Number(expectedGain.toFixed(6)),
      actualGain: Number(gain.toFixed(6)),
      ok: Math.abs(gain - expectedGain) <= 1e-9,
      gemsToLevel2,
    });
    log(`(b) ${char}: grant(${XP_AMOUNT}) → +${gain} XP (Soll ${expectedGain}, xpPct ${pct})`);
  }
  const kaelGain = result.gaps.xp.rows.find((r) => r.char === "kael")?.actualGain ?? 0;
  const miraGain = result.gaps.xp.rows.find((r) => r.char === "mira")?.actualGain ?? 0;
  result.gaps.xp.ratio = miraGain > 0 ? Number((kaelGain / miraGain).toFixed(6)) : null;
  result.gaps.xp.pass =
    result.gaps.xp.rows.every((r) => r.ok)
    && result.gaps.xp.ratio !== null
    && Math.abs(result.gaps.xp.ratio - XP_RATIO_KAEL_MIRA) <= XP_RATIO_TOL;

  // (c) Charakterwechsel: Start-Build (Waffe + Mods) vor/nach setPlayerCharacter.
  const srcC = createSimBindSource(SEED, { combat: "player" });
  result.gaps.character.apiPresent = typeof srcC.setPlayerCharacter === "function";
  const buildSig = (build) => (build ? build.weapons.map((w) => `${w.id}:${w.level}`) : []);
  if (result.gaps.character.apiPresent) {
    result.gaps.character.before = {
      char: srcC.activeCharacter,
      build: buildSig(srcC.build),
      mods: { ...CHARACTERS[srcC.activeCharacter].mods },
    };
    srcC.setPlayerCharacter("mira");
    result.gaps.character.after = {
      char: srcC.activeCharacter,
      build: buildSig(srcC.build),
      mods: { ...CHARACTERS[srcC.activeCharacter].mods },
    };
    result.gaps.character.levelUpsDuringSwitch = srcC.levelUpsEmitted;
    result.gaps.character.pass =
      result.gaps.character.before.char === "kael"
      && result.gaps.character.after.char === "mira"
      && result.gaps.character.before.build[0] === "flail:1"
      && result.gaps.character.after.build[0] === "ember:1"
      && result.gaps.character.levelUpsDuringSwitch === 0;
  } else {
    // Vorher-Stand: Startwaffe ist bereits die Konstante (Kael/„flail").
    const start = playerStartBuild();
    result.gaps.character.before = { char: "kael (Konstante BIND_PLAYER_CHARACTER)", build: buildSig(start) };
    result.gaps.character.after = null;
    result.gaps.character.mods = { ...CHARACTERS.kael.mods };
    result.gaps.character.pass = false;
  }
  log(`(c) API vorhanden: ${result.gaps.character.apiPresent}, vorher ${JSON.stringify(result.gaps.character.before?.build)}, nachher ${JSON.stringify(result.gaps.character.after?.build ?? null)}`);

  // (d) Hinweis: Renderer-String/JS-Fehler kommen aus dem Browser-Teil.
} catch (e) {
  result.errors.push(`node: ${e?.stack ?? e}`);
} finally {
  await server.close();
}

// ── Teil 2: Browser-Beleg (?sim=bind, 1280x720) ─────────────────────────────
async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

if (!SKIP_BROWSER && result.errors.length === 0) {
  if (!existsSync(join(DIST, "render3d/index.html"))) {
    result.errors.push(`Browser: ${DIST}/render3d/index.html fehlt — erst npm run build`);
  } else {
    const port = 5900 + Math.floor(Math.random() * 300);
    const httpServer = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
      stdio: "ignore",
    });
    const base = `http://127.0.0.1:${port}`;
    let browser = null;
    let lastFailedUrl = "";
    try {
      for (let i = 0; i < 100; i++) {
        try {
          const r = await fetch(`${base}/render3d/index.html`);
          if (r.ok) break;
        } catch { /* noch nicht bereit */ }
        await new Promise((r) => setTimeout(r, 100));
      }
      const pw = await loadPlaywright();
      browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await context.newPage();
      page.on("pageerror", (e) => result.browser.errors.push(`pageerror: ${e}`));
      page.on("console", (m) => {
        if (m.type() !== "error") return;
        const t = m.text();
        // Bekannte .glb-404 der Requisiten ist kein Renderer-Fehler (Pipeline
        // liefert v2/props separat; propsGltf fällt auf Prozedural zurück).
        if (/Failed to load resource.*404/.test(t) && /\/v2\/props\//.test(lastFailedUrl)) return;
        result.browser.errors.push(`console: ${t}`);
      });
      page.on("response", (r) => { if (r.status() >= 400) lastFailedUrl = r.url(); });

      await page.goto(`${base}/render3d/index.html?sim=bind&probe=1`, { waitUntil: "load" });
      await page.waitForFunction(
        () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("REAL (bound"),
        { timeout: 20000 },
      );
      // ~25 s Spielzeit: Wellen laufen, Spielermodus feuert (Waffe aktiv).
      await page.waitForTimeout(25000);
      // Abnahme-Frame: 8 Gegner deterministisch NAHE beim Spieler stagen
      // (Debug-Hook der Bind-Quelle, Mess-Inszenierung, kein Spielverhalten),
      // damit der Shot Held UND Gegner im Laternenlicht zeigt.
      await page.evaluate(() => {
        const hook = window.__lf3dSimBind;
        if (hook?.debugSpawnEnemyNearPlayer) hook.debugSpawnEnemyNearPlayer("slime", 8, 7);
      });
      await page.waitForTimeout(1200); // ein bis zwei Frames Billboards/Mirror
      const snap = await page.evaluate(() => {
        const h = window.__lf3d;
        return {
          rendererString: h.rendererString,
          tick: h.simSource.tick?.() ?? null,
          slots: h.simSource.count(), // Mirror-KAPAZITÄT (1024), keine Dichte
          alive: window.__lf3dSimBind?.source?.enemyCount?.() ?? null, // echte Gegner
          status: document.getElementById("lf3d-status")?.textContent ?? "",
        };
      });
      mkdirSync(dirname(resolve(REPO, SHOT)), { recursive: true });
      await page.screenshot({ path: resolve(REPO, SHOT) });
      result.browser.ran = true;
      result.browser.rendererString = snap.rendererString;
      result.browser.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(snap.rendererString));
      result.browser.enemies = snap.alive;
      result.browser.slots = snap.slots;
      result.browser.tick = snap.tick;
      result.browser.status = snap.status;
      result.browser.shot = SHOT;
      if (!result.browser.rendererValid) {
        result.browser.errors.push(`Ungültiger WebGL-Renderer: ${snap.rendererString}`);
      }
      // Gate auf die ECHTE Gegnerzahl (nicht die Mirror-Kapazität): nach dem
      // Staging müssen mindestens die 8 gestagten Slimes leben.
      if (snap.alive === null) {
        result.browser.errors.push("Live-Gegnerzahl nicht lesbar (__lf3dSimBind.source.enemyCount fehlt)");
      } else if (snap.alive < 8) {
        result.browser.errors.push(`Zu wenige lebende Gegner nach 25 s + Staging: ${snap.alive} < 8`);
      }
      log(`(d) Renderer: ${snap.rendererString} | lebende Gegner ${snap.alive} (Slots ${snap.slots}) | tick ${snap.tick} | JS-Fehler ${result.browser.errors.length}`);
    } catch (e) {
      result.browser.errors.push(`browser: ${e?.stack ?? e}`);
    } finally {
      if (browser) await browser.close();
      httpServer.kill("SIGTERM");
    }
  }
}

result.pass =
  result.errors.length === 0
  && result.gaps.speed.pass
  && result.gaps.xp.pass
  && result.gaps.character.pass
  && (!result.browser.ran || (result.browser.errors.length === 0 && result.browser.rendererValid));

mkdirSync(resolve(OUT, ".."), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
log(`PASS ${result.pass} | speed ${result.gaps.speed.pass} | xp ${result.gaps.xp.pass} | char ${result.gaps.character.pass} | browser ${result.browser.ran ? result.browser.errors.length === 0 : "skip"}`);
log(`JSON: ${OUT}`);
if (!result.pass) process.exitCode = 2;
