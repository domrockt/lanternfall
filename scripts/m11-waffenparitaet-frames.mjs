#!/usr/bin/env node
/**
 * m11-waffenparitaet-frames.mjs — Lane m11-render3d-waffenparitaet-v1 (K7).
 *
 * Beleg-Werkzeug fuer die AD-Abnahme (Hebel 4: "GIF/Frameserie 1-3 s um die
 * Ausloesung je Waffe"): je Waffe EIN Lauf am ECHTEN Entry
 * (`dist/render3d/index.html?sim=bind&combat=player`), Build = genau diese
 * Waffe auf L4, Gegner im Nahbereich (god mode, damit das Bild lebende Gegner
 * zeigt statt nur XP-Kristalle), dann 8 Frames um den Schuss-Spawn.
 *
 * Kein Spielverhalten geaendert: Build/Ziel werden ueber den dokumentierten
 * Debug-/Probe-Pfad gesetzt (`__lf3dSimBind.source`, `__lf3dPowerups.layer`),
 * Gegner ueber `debugSpawnEnemyNearPlayer`.
 *
 * Aufruf: npm run build && node scripts/m11-waffenparitaet-frames.mjs
 * Ausgabe: ~/games/.evidence/m11-render3d-waffenparitaet-v1/k7-frames/<vp>-<waffe>-NN.png
 *          + frames.json (Zaehler, Quad-Daten, Renderer-String, JS-Fehler)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-waffenparitaet-v1/k7-frames")));
const VIEWS = String(arg("views", "1280x720,640x360"))
  .split(",")
  .map((s) => s.split("x").map(Number));
const WEAPONS = String(arg("weapons", "flail,frost,thorn,storm,lantern,ember")).split(",");
const LEVEL = Number(arg("level", "4"));
const FRAMES = Number(arg("frames", "8"));
const FRAME_MS = Number(arg("frame-ms", "45"));
/**
 * Einschwing-Ticks je Waffe (60 Hz): Nahkampf muss den Ring hereinkommen
 * lassen, Reichweiten-Waffen brauchen Abstand zum Spieler — sonst deckt der
 * Schwaarm den Schuss-Effekt zu (AD-Befund an der ersten Frameserie).
 */
const SETTLE_TICKS = { flail: 70, frost: 70, thorn: 20, storm: 20, lantern: 20, ember: 8 };
const SPAWN_COUNT = Number(arg("spawn", "8"));

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build ausfuehren.`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });

const result = {
  script: "scripts/m11-waffenparitaet-frames.mjs",
  at: new Date().toISOString(),
  entry: "dist/render3d/index.html?sim=bind&combat=player",
  rendererString: null,
  rendererValid: false,
  weapons: [],
  errors: [],
};

const port = 6300 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch {
      /* noch nicht bereit */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

let browser = null;
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });

  for (const [vw, vh] of VIEWS) {
    const vp = `${vw}x${vh}`;
    for (const weapon of WEAPONS) {
      // FRISCHER Lauf je Waffe: Build/Zustand des Vorgaengers (Kamera, Run-
      // Uhr, Schwarm) wuerden das Bild verfaelschen (Befund der ersten Serie:
      // der Schwarm aus 6 Waffen deckte den Spieler zu und ember feuerte nie).
      const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
      page.on("console", (m) => {
        if (m.type() !== "error") return;
        result.errors.push(`console: ${m.text()}`);
      });
      await page.goto(`${base}/render3d/index.html?sim=bind&probe=1&res=host&combat=player`, { waitUntil: "load" });
      await page.waitForFunction(() => !!window.__lf3d && !!window.__lf3dSimBind, { timeout: 25000 });
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));

      // 1) Build = genau diese Waffe auf L4 (Debug-Inszenierung, dokumentierter Pfad).
      const setup = await page.evaluate(
        ({ weapon, level, spawnCount }) => {
          const src = window.__lf3dSimBind.source;
          const build = { weapons: [{ id: weapon, level }], passives: [] };
          src.playerBuild = build;
          src.rebuildPlayerWeapons(build);
          const layer = window.__lf3dPowerups?.layer;
          if (layer) layer.build = build;
          // 2) Lebende Gegner im Nahbereich (god mode: der Beleg soll das
          //    Waffenbild zeigen, nicht die Zeit nach dem Kampf).
          const spawned = window.__lf3dSimBind.debugSpawnEnemyNearPlayer("skeleton", spawnCount, 1337);
          for (let i = 0; i < src.entities.length; i++) {
            const e = src.entities[i];
            if (e && e.alive !== false) e.hp = 1e9;
          }
          return { spawned, enemies: src.enemyCount?.() ?? -1 };
        },
        { weapon, level: LEVEL, spawnCount: SPAWN_COUNT },
      );
      // 3) Kurz laufen lassen, damit die Gegner in Waffenreichweite kommen,
      //    dann auf den naechsten Schuss-Spawn warten. Nahkampf (flail/frost)
      //    braucht Gegner bei 2-3 m, die Reichweiten-Waffen brauchen Abstand,
      //    sonst stapelt der Schwarm auf dem Helden und deckt den Effekt zu.
      const settle = SETTLE_TICKS[weapon] ?? 20;
      await page.evaluate((ticks) => {
        const src = window.__lf3dSimBind.source;
        for (let i = 0; i < ticks; i++) src.stepTick();
      }, settle);
      await page.evaluate(() => window.__lf3d.weaponVfx.resetCounters());
      let gotShot = false;
      try {
        await page.waitForFunction(() => window.__lf3d.weaponVfx.spawns() > 0, { timeout: 6000, polling: 16 });
        gotShot = true;
      } catch {
        /* kein Spawn im Fenster: als Befund notieren, weiter mit der naechsten Waffe */
      }
      const frames = [];
      for (let i = 0; i < FRAMES; i++) {
        const file = resolve(OUT, `${vp}-${weapon}-${String(i).padStart(2, "0")}.png`);
        await page.screenshot({ path: file });
        frames.push(file);
        await page.waitForTimeout(FRAME_MS);
      }
      const measure = await page.evaluate(() => ({
        spawns: window.__lf3d.weaponVfx.spawns(),
        skipped: window.__lf3d.weaponVfx.skipped(),
        projectiles: window.__lf3d.weaponVfx.projectiles(),
        quads: window.__lf3d.weaponVfx.quads().filter((q) => q.kind === 100 || q.spriteTile >= 0).slice(0, 24),
        player: window.__lf3d.simSource.player(),
        enemies: window.__lf3dSimBind.source.enemyCount?.() ?? -1,
      }));
      result.weapons.push({ vp, weapon, setup, gotShot, frames, measure });
      console.log(`[frames] ${vp} ${weapon}: spawns=${measure.spawns} quads=${measure.quads.length} enemies=${measure.enemies} shot=${gotShot}`);
      await context.close();
    }
  }
} catch (err) {
  result.errors.push(`fatal: ${err instanceof Error ? err.message : String(err)}`);
  console.error(err);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill("SIGTERM");
}

writeFileSync(resolve(OUT, "frames.json"), JSON.stringify(result, null, 2));
console.log(`[frames] JSON: ${resolve(OUT, "frames.json")}; Fehler: ${result.errors.length}`);
process.exit(result.errors.length === 0 ? 0 : 1);
