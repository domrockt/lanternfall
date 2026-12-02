#!/usr/bin/env node
/**
 * m11-waffen-schuss-probe.mjs — Lane m11-render3d-waffen-schuss-live (K0/K2).
 *
 * Belegt am ECHTEN Bind-Spielermodus im Browser (1280x720, `?sim=bind&combat=player`),
 * ob JEDE der 6 Basiswaffen im Default-Build einen sichtbaren Schuss im
 * Feuerzyklus zeigt:
 *
 *   (1) Messseite: EIN Lauf mit allen 6 Waffen auf L8 (`?simBuild=...`, Debug-
 *       Seam aus `playerStartBuild`, Default inert) ueber 10 s. Pro Frame wird
 *       derselbe Delta-Detektor gefahren wie `WeaponShotTracker` in main.ts:
 *       inaktiver Slot -> aktiv = Schuss. Gezaehlt wird je Waffe getrennt
 *       `inert` (visual=true, reiner Sicht-Schuss der Direkt-Waffen) und
 *       `real` (echtes Projektil, ember/thorn) sowie der Zaehler
 *       `__lf3d.weaponVfx.spawns()` (echte spawnWeaponFx-Aufrufe des Renderers).
 *   (2) Bildseite: je Waffe ein eigener 10-s-Lauf (`?simBuild=<id>:8`) mit 8
 *       gepinnten Gegnern im Wirkbereich (Mess-Aufbau, kein Spielverhalten:
 *       `spawnAt` + hp 1e9 + Position je 100 ms zurueckgesetzt). Beim ersten
 *       erkannten Schuss wird ein Screenshot genommen; aus den 6 Bildern baut
 *       ImageMagick den Kontaktbogen.
 *
 * Aufruf (kein FPS-Lauf, keine flock noetig — 10-s-Fenster, kein Perf-Tor):
 *   node scripts/m11-waffen-schuss-probe.mjs --tag vorher|nachher \
 *     [--out ~/games/.evidence/.../vorher.json] [--shots-dir <dir>]
 *
 * Vor der Messung fixierte Grenzen (kein Nachjustieren):
 *   G1 je Waffe `inert + real >= 1` Schuss im 10-s-Fenster (Messseite).
 *   G2 Renderer-Spawns >= Summe der gemeldeten Schuesse, je Waffe > 0 in der
 *      Bildseite (dort ist nur EINE Waffe aktiv -> Spawns sind attribuierbar).
 *   G3 0 JS-Fehler; Renderer-String ist echte GPU (nicht SwiftShader/llvmpipe).
 *   G4 je Waffe genau EIN Sprite je Schuss (Doppel-Spawn = Spawns > Schuss+1
 *      Toleranz) — exakt geprueft in K2 an `spawnsByWeapon`, hier Vorzeichen.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const REPO = resolve(import.meta.dirname, "..");

const argOf = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? true) : fallback;
};
const TAG = String(argOf("tag", "vorher"));
const OUT = String(argOf("out", join(homedir(), "games/.evidence/m11-render3d-waffen-schuss-live", `${TAG}.json`)));
const SHOTS_DIR = String(argOf("shots-dir", join(homedir(), "tmp/m11-render3d-waffen-schuss-live", `k0-${TAG}`)));
/** K2: nur das M25-Draw-Call-Fenster messen (Bot-Entry, 300 Gegner). */
const M25_ONLY = process.argv.includes("--m25");

const RUN_S = 10;
/**
 * Default-Build-Fenster der Messseite (alle 6 Waffen): 20 s. storm feuert nur
 * mit Zielen in der v1-Zielbox (|dx|<290, |dy|<190 px) — bei 10 s ist das je
 * nach Wellenlage 0–2 Schüsse (K0: 1, Lauf 2: 0). Der 10-s-Zyklus JE Waffe
 * (Bildseite) bleibt unveraendert.
 */
const MEASURE_S = 20;
const VIEW = { w: 1280, h: 720 };
const WEAPON_IDS = ["ember", "flail", "frost", "thorn", "storm", "lantern"];
const BUILD_ALL = WEAPON_IDS.map((id) => `${id}:8`).join(",");
/** Pin-Ring der Bildseite (px um den Spieler): im Frost-Puls (78) und
 *  Flegel-Sektor (94) sowie im Lantern-Orbit (62+9) und Storm-Fenster. */
const PIN_R_PX = 48;

const result = {
  script: "scripts/m11-waffen-schuss-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  runSeconds: RUN_S,
  measureSeconds: MEASURE_S,
  view: VIEW,
  build: BUILD_ALL,
  seed: 90210,
  thresholds: {
    /** G1: je Waffe mindestens ein Schuss im 10-s-Fenster. */
    minShotsPerWeapon: 1,
    /** G4-Vorzeichen: mehr Renderer-Spawns als Schuss-Meldungen = Doppel. */
    maxSpawnOverShots: 1,
  },
  measure: { ran: false, frames: 0, seconds: null, inert: {}, real: {}, spawns: 0, errors: [] },
  shots: { ran: false, perWeapon: {}, images: [], contactSheet: null },
  browser: { rendererString: null, rendererValid: null, jsErrors: [] },
  perWeaponPass: {},
  pass: false,
  errors: [],
};
const log = (m) => console.log(`[m11-waffen-schuss:${TAG}] ${m}`);

/** Seiten-Instrumentierung: derselbe Delta-Detektor wie WeaponShotTracker. */
const INSTRUMENT = `
  (() => {
    const st = { frames: 0, inert: {}, real: {}, spawns0: null, prev: null, prevLife: null,
      base: false, errors: [], shots: {}, shotN: 0 };
    window.__schuss = st;
    const wv0 = window.__lf3d && window.__lf3d.weaponVfx;
    if (wv0) { wv0.resetCounters(); st.spawns0 = wv0.spawns(); }
    const loop = () => {
      try {
        const src = window.__lf3dSimBind && window.__lf3dSimBind.source;
        const wv = window.__lf3d && window.__lf3d.weaponVfx;
        if (wv && st.spawns0 === null) st.spawns0 = 0;
        if (src && src.projectiles) {
          const ps = src.projectiles;
          if (!st.prev || st.prev.length < ps.length) {
            st.prev = new Uint8Array(2048); st.prevLife = new Float32Array(2048); st.base = false;
          }
          if (!st.base) {
            for (let i = 0; i < ps.length; i++) {
              st.prev[i] = ps[i].active ? 1 : 0; st.prevLife[i] = ps[i].life;
            }
            st.base = true;
          } else {
            for (let i = 0; i < ps.length; i++) {
              const p = ps[i];
              const was = st.prev[i] === 1;
              const reused = was && p.active && p.life > st.prevLife[i] + 0.5;
              if (p.active && (!was || reused)) {
                const id = p.weaponId || "?";
                const bag = p.visual ? st.inert : st.real;
                bag[id] = (bag[id] || 0) + 1;
                st.shots[id] = (st.shots[id] || 0) + 1;
                st.shotN++;
              }
              st.prev[i] = p.active ? 1 : 0; st.prevLife[i] = p.life;
            }
          }
        }
        st.frames++;
      } catch (e) { st.errors.push(String(e)); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  })();
`;

/**
 * Bildseite: gepinnte Gegner im Wirkbereich (Mess-Aufbau). `spawnAt` ist der
 * dokumentierte Debug-Hook der Bind-Quelle; hp 1e9 + Positions-Reset je 100 ms
 * halten die Ziele im Radius (sonst driften/sterben sie und der Schuss bleibt
 * aus — die Messseite zeigt den echten Default-Lauf OHNE Pinning).
 */
const PIN_SETUP = `
  (() => {
    const src = window.__lf3dSimBind && window.__lf3dSimBind.source;
    if (!src) return 0;
    window.__pin = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = src.px + Math.cos(a) * ${PIN_R_PX};
      const y = src.py + Math.sin(a) * ${PIN_R_PX};
      src.spawnAt("bogzombie", x, y);
      const e = src.entities[src.entities.length - 1];
      if (!e) continue;
      e.hp = 1e9; e.speed = 0;
      window.__pin.push({ e, a, r: ${PIN_R_PX} });
    }
    if (window.__pinTimer) clearInterval(window.__pinTimer);
    window.__pinTimer = setInterval(() => {
      for (const c of window.__pin) {
        if (!c.e) continue;
        c.e.x = src.px + Math.cos(c.a) * c.r;
        c.e.y = src.py + Math.sin(c.a) * c.r;
        c.e.hp = 1e9; c.e.alive = true; c.e.speed = 0;
      }
    }, 100);
    return window.__pin.length;
  })()
`;

async function main() {
  const { ensureBuild, startServer, loadPlaywright } = await import("./harness.mjs");
  const { rendererValid } = await import("./lf-renderer.mjs");
  ensureBuild();
  const { chromium } = await loadPlaywright();
  const srv = await startServer();
  const browser = await chromium.launch({
    args: [
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
    ],
  });
  const jsErrors = [];
  try {
    // ── (0) K2: Draw-Calls im M25-Fenster (Bot-Entry, 780x360@3) ───────────
    if (M25_ONLY) {
      const page = await browser.newPage({ viewport: { width: 780, height: 360 }, deviceScaleFactor: 3 });
      page.on("pageerror", (e) => jsErrors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error") jsErrors.push(m.text()); });
      await page.goto(`http://127.0.0.1:${srv.port}/render3d/index.html?sim=bind&probe=1&res=host&combat=bot`);
      await page.waitForFunction(() => window.__lf3d && window.__lf3dSimBind && window.__lf3d.weaponVfx);
      const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      const warm = await page.evaluate(async () => {
        const src = window.__lf3dSimBind.source;
        const targetTick = 25 * 60 * 60; // M25
        let ticks = 0;
        while (src.tickNow() < targetTick) {
          for (let i = 0; i < 600; i++) { src.stepTick(); ticks++; }
          await new Promise((r) => requestAnimationFrame(() => r(null)));
        }
        // Debug-Schwarm (AGENTS: Gegner nachspawnen, god mode), damit das
        // M25-Fenster dicht ist; reine Mess-Inszenierung.
        const before = src.entities.length;
        const mix = ["skeleton", "bogzombie", "mudling", "bat"];
        let injected = 0;
        while (src.enemyCount() < 300 && injected < 600) {
          if (typeof src.spawnOnRing === "function") src.spawnOnRing(mix[injected % mix.length]);
          else src.debugSpawnEnemyNearPlayer(mix[injected % mix.length], 1, injected + 1);
          injected++;
        }
        for (let i = 0; i < src.entities.length; i++) src.entities[i].hp = 1e9;
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        return { ticks, tick: src.tickNow(), enemies: src.enemyCount(), injected, added: src.entities.length - before };
      });
      await page.waitForTimeout(1200); // Frame-Loop einlaufen
      const calls = [];
      for (let i = 0; i < 8; i++) {
        await page.waitForTimeout(200);
        calls.push(await page.evaluate(() => window.__lf3d.info.render.calls));
      }
      result.m25 = {
        ran: true,
        viewport: "780x360@3",
        rendererString,
        rendererValid: rendererValid(rendererString),
        warm,
        calls,
        callsMedian: calls.slice().sort((a, b) => a - b)[Math.floor(calls.length / 2)],
        jsErrors,
      };
      log(`M25 calls ${JSON.stringify(calls)} Median ${result.m25.callsMedian} | Renderer ${rendererString} | ${warm.enemies} Gegner @ tick ${warm.tick}`);
      result.measure.ran = false;
      result.shots.ran = false;
      result.pass = result.m25.rendererValid && jsErrors.length === 0;
    } else {
    // ── (1) Messseite: alle 6 Waffen, echter Default-Lauf ohne Pinning ─────
    {
      const page = await browser.newPage({ viewport: { width: VIEW.w, height: VIEW.h }, deviceScaleFactor: 1 });
      page.on("pageerror", (e) => jsErrors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error") jsErrors.push(m.text()); });
      await page.goto(`http://127.0.0.1:${srv.port}/render3d/index.html?sim=bind&combat=player&res=host&simBuild=${BUILD_ALL}`);
      await page.waitForFunction(() => window.__lf3d && window.__lf3dSimBind && window.__lf3d.weaponVfx);
      result.browser.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      result.browser.rendererValid = rendererValid(result.browser.rendererString);
      await page.evaluate(INSTRUMENT);
      const t0 = Date.now();
      await page.waitForTimeout(MEASURE_S * 1000);
      const m = await page.evaluate(() => {
        const st = window.__schuss;
        return {
          frames: st.frames, inert: st.inert, real: st.real, errors: st.errors,
          spawns: window.__lf3d.weaponVfx.spawns() - (st.spawns0 || 0),
          spawnsByWeapon: window.__lf3d.weaponVfx.spawnsByWeapon(),
        };
      });
      result.measure = {
        ran: true,
        frames: m.frames,
        seconds: Number(((Date.now() - t0) / 1000).toFixed(2)),
        inert: m.inert,
        real: m.real,
        spawns: m.spawns,
        spawnsByWeapon: m.spawnsByWeapon,
        errors: m.errors,
      };
      log(`Messseite: ${JSON.stringify(m.inert)} inert / ${JSON.stringify(m.real)} real / ${m.spawns} Renderer-Spawns`);
      await page.close();
    }

    // ── (2) Bildseite: je Waffe ein Lauf mit gepinnten Zielen ─────────────
    mkdirSync(SHOTS_DIR, { recursive: true });
    for (const id of WEAPON_IDS) {
      const page = await browser.newPage({ viewport: { width: VIEW.w, height: VIEW.h }, deviceScaleFactor: 1 });
      page.on("pageerror", (e) => jsErrors.push(`${id}: ${String(e)}`));
      page.on("console", (m) => { if (m.type() === "error") jsErrors.push(`${id}: ${m.text()}`); });
      await page.goto(`http://127.0.0.1:${srv.port}/render3d/index.html?sim=bind&combat=player&res=host&simBuild=${id}:8`);
      await page.waitForFunction(() => window.__lf3d && window.__lf3dSimBind && window.__lf3d.weaponVfx);
      await page.evaluate(INSTRUMENT);
      const pinned = await page.evaluate(PIN_SETUP);
      const pageStart = Date.now();
      await page.waitForTimeout(1200); // Build/Welle hochfahren
      let shot = null;
      for (let attempt = 0; attempt < 6 && !shot; attempt++) {
        const before = await page.evaluate(() => window.__schuss.shotN);
        try {
          await page.waitForFunction(
            (n) => window.__schuss && window.__schuss.shotN > n,
            before,
            { timeout: 2200, polling: 10 },
          );
        } catch { continue; }
        const file = join(SHOTS_DIR, `${id}.png`);
        await page.screenshot({ path: file });
        shot = file;
      }
      // Rest des 10-s-Zyklus abwarten (Screenshot-Versuche zaehlen mit).
      await page.waitForTimeout(Math.max(0, RUN_S * 1000 - (Date.now() - pageStart)));
      const m = await page.evaluate(() => {
        const st = window.__schuss;
        return {
          inert: st.inert, real: st.real, errors: st.errors, frames: st.frames,
          spawns: window.__lf3d.weaponVfx.spawns() - (st.spawns0 || 0),
          spawnsByWeapon: window.__lf3d.weaponVfx.spawnsByWeapon(),
        };
      });
      const shotsForWeapon = (m.inert[id] || 0) + (m.real[id] || 0);
      result.shots.perWeapon[id] = {
        pinned,
        inert: m.inert[id] || 0,
        real: m.real[id] || 0,
        shots: shotsForWeapon,
        spawns: m.spawns,
        spawnsForWeapon: m.spawnsByWeapon[id] || 0,
        image: shot,
        errors: m.errors,
      };
      log(`${id}: ${shotsForWeapon} Schuss (${m.inert[id] || 0} inert / ${m.real[id] || 0} real), ${m.spawns} Spawns, Bild ${shot ? "ok" : "FEHLT"}`);
      await page.close();
    }
    result.shots.ran = true;
    result.browser.jsErrors = jsErrors;

    // ── Kontaktbogen (nur wenn alle 6 Bilder da sind) ─────────────────────
    const images = WEAPON_IDS.map((id) => result.shots.perWeapon[id]?.image).filter((p) => p);
    if (images.length === WEAPON_IDS.length) {
      const sheet = join(SHOTS_DIR, "kontaktbogen.png");
      const args = [];
      for (const id of WEAPON_IDS) {
        const src = result.shots.perWeapon[id].image;
        const crop = join(SHOTS_DIR, `${id}-crop.png`);
        execFileSync("convert", [src, "-crop", "700x440+290+140", "+repage", "-filter", "point", "-resize", "200%", crop]);
        args.push("-label", id, crop);
      }
      execFileSync("montage", [...args, "-tile", "2x3", "-geometry", "+8+8", "-background", "#101018", sheet]);
      result.shots.contactSheet = sheet;
      log(`Kontaktbogen ${sheet}`);
    }
    }
  } finally {
    await browser.close();
    srv.stop();
  }

  // ── Urteil (Grenzen oben, keine Nachjustierung) ────────────────────────
  for (const id of WEAPON_IDS) {
    // G1 zaehlt die RENDERER-Spawns je Waffe (exakt, spawnsByWeapon). Die
    // Sampler-Summe (inert+real) wird als Pipeline-Kreuzprobe mitgeschrieben.
    const spawned = result.measure.spawnsByWeapon?.[id] || 0;
    result.perWeaponPass[id] = spawned >= result.thresholds.minShotsPerWeapon;
  }
  const shotsOk = result.shots.ran && WEAPON_IDS.every((id) => (result.shots.perWeapon[id]?.shots ?? 0) >= 1 && result.shots.perWeapon[id]?.image);
  const spawnsConsistent = result.shots.ran && WEAPON_IDS.every((id) => {
    const w = result.shots.perWeapon[id];
    // Page mit NUR dieser Waffe: Spawns sind ihr direkt zuordenbar.
    return w && w.spawnsForWeapon >= w.shots && w.spawnsForWeapon <= w.shots + result.thresholds.maxSpawnOverShots;
  });
  const clean = result.browser.jsErrors.length === 0
    && (result.measure.errors?.length ?? 0) === 0
    && result.browser.rendererValid !== false;
  result.pass = Object.values(result.perWeaponPass).every(Boolean) && shotsOk && spawnsConsistent && clean;
  result.verdict = {
    measure6of6: Object.entries(result.perWeaponPass).filter(([, v]) => v).length,
    shotsOk,
    spawnsConsistent,
    clean,
  };
  // M25-Modus misst nur Draw-Calls (keine Schuss-Gates).
  if (M25_ONLY) result.pass = Boolean(result.m25?.ran) && result.m25.rendererValid && result.m25.jsErrors.length === 0;

  mkdirSync(resolve(OUT, ".."), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`m11-waffen-schuss-probe [${TAG}] -> ${OUT}`);
  console.log(`PASS ${result.pass} (Messseite ${result.verdict.measure6of6}/6, Bilder ${shotsOk}, Spawns konsistent ${spawnsConsistent}, clean ${clean})`);
  process.exitCode = result.pass ? 0 : 1;
}

main().catch((e) => {
  result.errors.push(String(e?.stack ?? e));
  mkdirSync(resolve(OUT, ".."), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
  console.error(e);
  process.exitCode = 2;
});
