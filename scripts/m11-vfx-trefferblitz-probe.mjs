#!/usr/bin/env node
/**
 * m11-vfx-trefferblitz-probe.mjs — Lane m11-render3d-vfx-trefferblitz-rest (K1/K3/K4).
 *
 * DUENNES Messwerkzeug (kein Umbau von m11-vfx-bind-probe.mjs): misst den
 * HIT-Einschlag frame-genau am ECHTEN Entry `?sim=bind&probe=1&combat=player`.
 * Aufruf (Echtzeit -> Mess-Sperre):
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-vfx-trefferblitz-probe.mjs \
 *     --tag vorher|nachher [--out <evidence-dir>] [--dist dist]
 *
 * Warum ein eigener Wrapper: das Vorwerkzeug liefert nur 10-s-Mittel (kein
 * Frame-Takt der Luma-Kurve). Hier wird JEDER rAF-Frame nach dem Render
 * gelesen (preserveDrawingBuffer via ?probe=1):
 *  - Frame 0 = erster Frame, in dem ein HIT-Quad (kind 2) erscheint
 *    (vorher 0 HIT-Quads) -> Frame 0/1/2/3 = die ersten vier Frames danach.
 *  - Luma = Mittel/Peak im Ausschnitt um den Einschlag (Projektion des
 *    HIT-Quads via __lf3d.projectToScreen, 28 px Halbbreite @640 skalierbar).
 *  - Steady-State: nach dem Blitz wird der Build geleert (kein Nachschuss) und
 *    die Frames +8..+13 gelesen (HIT-TTL 0,12 s = ~7 Frames -> Decal weg).
 *  - Crop-PNGs (frame 0 + steady) je Waffe/Viewport für den Kontaktbogen.
 *  - Sim-Paritaet: 600 feste `stepTick()` in 20er-Chunks, Ring je Chunk
 *    gedraint -> Trefferzahl + Tick-Hash je Waffe (Overlay darf Sim nicht
 *    berühren). Kein Frame-/Zeit-Einfluss.
 *
 * Gates werden NICHT hier gewertet (K1 ist Ist-Aufnahme): das JSON trägt die
 * Rohzahlen; die Abnahme steht in der Lane-Doku.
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

const TAG = String(arg("tag", "vorher"));
const DIST = resolve(arg("dist", "dist"));
const EVIDENCE = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-vfx-trefferblitz")));
const WEAPONS = ["thorn", "ember", "flail", "frost", "storm", "lantern"];
const LEVEL = Number(arg("level", "8"));
const SPAWN = Number(arg("enemies", "40"));
const VIEWS = [
  { name: "640x360", w: 640, h: 360 },
  { name: "1280x720", w: 1280, h: 720 },
];
const MAX_FRAMES = Number(arg("max-frames", "480"));

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build ausfuehren.`);
  process.exit(1);
}
mkdirSync(EVIDENCE, { recursive: true });

const port = 6800 + Math.floor(Math.random() * 150);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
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

const result = {
  script: "scripts/m11-vfx-trefferblitz-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  entry: "dist/render3d/index.html?sim=bind&probe=1&combat=player",
  weapons: WEAPONS,
  level: LEVEL,
  rendererString: null,
  rendererValid: false,
  views: [],
  parity: null,
  errors: [],
};

/**
 * Frame-genaue Luma-Aufnahme einer Waffe in einem Viewport.
 *
 * BEWUSST deterministisch: Szene wird eingefroren (`source.advance` no-op),
 * dann wird EIN HIT ueber die oeffentliche Ring-API gepusht (derselbe Pfad,
 * den die Sim-Bruecke nutzt: `ring.pushHit` -> fx.onSimEvent). Vorteil: der
 * Hintergrund steht fuer alle Frames still -> Frame 0..N zeigen NUR den
 * Decal-/Flash-Zerfall, Steady-State ist derselbe Frame ohne Decal.
 * Kein Nachfeuern, keine Gegnerbewegung, keine Frame-Drift im Crop.
 */
async function sampleWeapon(page, weapon) {
  return page.evaluate(async ({ weapon, spawnCount, cropHalf, framesToRead, viewW }) => {
    const src = window.__lf3dSimBind.source;
    const SIM_WEAPON_ID = { thorn: 4, ember: 1, flail: 2, frost: 3, storm: 5, lantern: 6 };
    // Keine Auto-Waffe: echte Sim-Treffer wuerden den Frame-Takt verrauschen.
    const empty = { weapons: [], passives: [] };
    src.playerBuild = empty;
    src.rebuildPlayerWeapons(empty);
    const layer = window.__lf3dPowerups?.layer;
    if (layer) layer.build = empty;
    src.setPlayerInput(0, 0);
    window.__lf3dSimBind.debugSpawnEnemyNearPlayer("skeleton", spawnCount, 1337);
    for (let i = 0; i < src.entities.length; i++) {
      const e = src.entities[i];
      if (e && e.alive !== false) e.hp = 1e9;
    }
    // 40 Ticks: Schwarm steht im Nahbereich (god mode, niemand stirbt).
    for (let t = 0; t < 40; t++) src.stepTick();

    const canvas = document.querySelector("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    const raf = () => new Promise((r) => requestAnimationFrame(() => r(null)));

    function readCrop(cx, cy) {
      const w = canvas.width;
      const h = canvas.height;
      const x0 = Math.max(0, Math.min(w - 1, Math.round(cx - cropHalf)));
      const y0 = Math.max(0, Math.min(h - 1, Math.round(cy - cropHalf)));
      const x1 = Math.max(x0 + 1, Math.min(w, Math.round(cx + cropHalf)));
      const y1 = Math.max(y0 + 1, Math.min(h, Math.round(cy + cropHalf)));
      const cw = x1 - x0;
      const ch = y1 - y0;
      const buf = new Uint8Array(cw * ch * 4);
      gl.readPixels(x0, h - y1, cw, ch, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let sum = 0;
      let max = 0;
      const n = cw * ch;
      for (let i = 0; i < n; i++) {
        const l = 0.299 * buf[i * 4] + 0.587 * buf[i * 4 + 1] + 0.114 * buf[i * 4 + 2];
        sum += l;
        if (l > max) max = l;
      }
      // Crop als PNG (4x-Nearest passiert im Kontaktbogen-Skript, hier 1x roh).
      let png = null;
      try {
        const c2 = document.createElement("canvas");
        c2.width = cw;
        c2.height = ch;
        const ctx = c2.getContext("2d");
        const img = ctx.createImageData(cw, ch);
        // readPixels ist bottom-up -> Zeilen spiegeln.
        for (let row = 0; row < ch; row++) {
          const srcRow = ch - 1 - row;
          for (let col = 0; col < cw; col++) {
            const s = (srcRow * cw + col) * 4;
            const d = (row * cw + col) * 4;
            img.data[d] = buf[s];
            img.data[d + 1] = buf[s + 1];
            img.data[d + 2] = buf[s + 2];
            img.data[d + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
        png = c2.toDataURL("image/png");
      } catch { /* Beleg fehlt, Zahl bleibt */ }
      return { mean: +(sum / n).toFixed(2), max: +max.toFixed(1), px: n, png };
    }

    // Ziel: lebender Gegner, auf dem Schirm, 2..9 m vom Spieler.
    const p = window.__lf3d.simSource.player();
    let target = null;
    for (let i = 0; i < src.entities.length; i++) {
      const e = src.entities[i];
      if (!e || e.alive === false) continue;
      const wx = e.x / 32;
      const wz = e.y / 32;
      const d = Math.hypot(wx - p.x, wz - p.z);
      if (d < 2 || d > 9) continue;
      const s = window.__lf3d.projectToScreen(wx, wz, 0.9);
      if (s.x < 36 || s.y < 36 || s.x > canvas.width - 36 || s.y > canvas.height - 36) continue;
      target = { index: i, x: e.x, y: e.y, wx, wz, screen: s, distM: +d.toFixed(2) };
      break;
    }
    if (!target) return { weapon, error: "kein Ziel im Bild" };

    // Szene einfrieren: ab jetzt bewegt sich nur die FX-Ebene.
    const origAdvance = src.advance;
    const hadOwn = Object.prototype.hasOwnProperty.call(src, "advance");
    src.advance = () => {};
    await raf();

    // HIT ueber dieselbe Ring-API wie die Sim-Bruecke (Event x/y in v1-Pixel).
    window.__lf3d.fx.ring.pushHit(4242, target.index, target.x, target.y, 20, SIM_WEAPON_ID[weapon]);

    const frames = [];
    let lastT = 0;
    let tile = null;
    for (let f = 0; f < framesToRead; f++) {
      await raf();
      const now = performance.now();
      const r = readCrop(target.screen.x, target.screen.y);
      const quads = window.__lf3d.weaponVfx?.quads?.() ?? [];
      const hitQuads = quads.filter((q) => q.kind === 2);
      if (f === 0 && hitQuads.length) tile = hitQuads[0].spriteTile;
      frames.push({
        frame: f,
        dtMs: lastT ? +(now - lastT).toFixed(1) : null,
        mean: r.mean,
        max: r.max,
        // Draw-Calls des GERADE gerenderten Frames (renderer.info nach dem
        // Render) — Gate "Blitz kostet +0 Draw-Calls" am SELBEN Frame
        // (f0 mit Blitz vs f3 ohne, identische Szene).
        calls: window.__lf3d.info.render.calls,
        hitQuadAge: hitQuads.length ? +hitQuads[0].age.toFixed(3) : null,
        png: r.png,
      });
      lastT = now;
    }

    // advance wieder anschliessen.
    if (hadOwn) src.advance = origAdvance;
    else delete src.advance;

    const steady = frames.filter((f) => f.frame >= 10);
    const steadyMean = steady.length
      ? +(steady.reduce((a, b) => a + b.mean, 0) / steady.length).toFixed(2)
      : null;
    const callsF0 = frames[0]?.calls ?? null;
    return {
      weapon,
      target: { screen: { x: +target.screen.x.toFixed(1), y: +target.screen.y.toFixed(1) }, distM: target.distM, tile },
      frames: frames.map((f) => ({
        frame: f.frame, dtMs: f.dtMs, mean: f.mean, max: f.max, calls: f.calls, hitQuadAge: f.hitQuadAge,
      })),
      callsAtFlash: { f0: callsF0, f3: frames[3]?.calls ?? null, steady: frames[12]?.calls ?? null },
      steady: { frames: steady.length, mean: steadyMean, max: steady.length ? Math.max(...steady.map((s) => s.max)) : null },
      pngs: { f0: frames[0]?.png ?? null, f3: frames[3]?.png ?? null, steady: frames[12]?.png ?? null },
      enemies: src.enemyCount?.() ?? -1,
    };
  }, { weapon, spawnCount: SPAWN, cropHalf: Math.round(28 * (page.viewportSize().width / 640)), framesToRead: 16, viewW: page.viewportSize().width });
}

/** Sim-Paritaet: 600 feste Ticks je Waffe, HIT-Events gezaehlt + Tick-Hash. */
async function parityRun(page) {
  return page.evaluate((list) => {
    const src = window.__lf3dSimBind.source;
    const ring = window.__lf3d.fx.ring;
    const out = {};
    for (const weapon of list) {
      const build = { weapons: [{ id: weapon, level: 8 }], passives: [] };
      src.playerBuild = build;
      src.rebuildPlayerWeapons(build);
      const layer = window.__lf3dPowerups?.layer;
      if (layer) layer.build = build;
      src.setPlayerInput(0, 0);
      if (src.enemyCount() < 40) window.__lf3dSimBind.debugSpawnEnemyNearPlayer("skeleton", 40, 1337);
      for (let i = 0; i < src.entities.length; i++) {
        const e = src.entities[i];
        if (e && e.alive !== false) e.hp = 1e9;
      }
      const ticks = [];
      const handler = {
        onSimEvent(e) {
          if (e.kind === 2) ticks.push(e.tick);
        },
      };
      const droppedBefore = ring.dropped;
      for (let chunk = 0; chunk < 30; chunk++) {
        for (let t = 0; t < 20; t++) src.stepTick();
        ring.drain(handler);
      }
      let h = 0x811c9dc5;
      for (const t of ticks) {
        h ^= t & 0xff;
        h = Math.imul(h, 0x01000193) >>> 0;
        h ^= (t >> 8) & 0xff;
        h = Math.imul(h, 0x01000193) >>> 0;
      }
      out[weapon] = {
        hits: ticks.length,
        firstTicks: ticks.slice(0, 8),
        lastTick: ticks.length ? ticks[ticks.length - 1] : null,
        tickHash: h.toString(16),
        dropped: ring.dropped - droppedBefore,
      };
    }
    return out;
  }, WEAPONS);
}

let browser = null;
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });

  for (const view of VIEWS) {
    const context = await browser.newContext({ viewport: { width: view.w, height: view.h }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`pageerror(${view.name}): ${e}`));
    page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console(${view.name}): ${m.text()}`); });
    // Werkzeug-Hebel (Lane premult, K0): "load" wartet auf alle Assets; unter Last
    // lief das in einen 30-s-Timeout und riss den 1280-View mit ab. "domcontentloaded"
    // + laengeres Warten auf die bereitgestellte API ist derselbe Messaufbau.
    await page.goto(`${base}/render3d/index.html?sim=bind&probe=1&res=host&combat=player`, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForFunction(() => !!window.__lf3d && !!window.__lf3dSimBind, { timeout: 90000 });
    if (!result.rendererString) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
    }
    await page.evaluate(([w, h]) => window.__lf3d.setResolution(w, h), [view.w, view.h]);
    await page.waitForTimeout(400);

    if (!result.parity) result.parity = await parityRun(page);

    const rows = [];
    for (const weapon of WEAPONS) {
      const row = await sampleWeapon(page, weapon);
      if (row.pngs) {
        for (const [key, data] of Object.entries(row.pngs)) {
          if (!data) continue;
          const path = resolve(EVIDENCE, `crop-${TAG}-${view.name}-${weapon}-${key}.png`);
          writeFileSync(path, Buffer.from(data.split(",")[1], "base64"));
        }
        delete row.pngs;
      }
      rows.push(row);
    }
    result.views.push({ view: view.name, rows });
    await context.close();
  }
} catch (e) {
  result.errors.push(`probe: ${e?.stack ?? e}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill("SIGTERM");
}

const table = [];
for (const v of result.views) {
  for (const r of v.rows) {
    const f = (i) => r.frames.find((x) => x.frame === i)?.mean ?? null;
    table.push({
      view: v.view,
      weapon: r.weapon,
      f0: f(0), f1: f(1), f2: f(2), f3: f(3), steady: r.steady.mean,
      peak: Math.max(...r.frames.filter((x) => x.frame <= 2).map((x) => x.mean)),
      tile: r.target?.tile ?? null,
    });
  }
}
result.table = table;
writeFileSync(resolve(EVIDENCE, `m11-vfx-trefferblitz-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG,
  renderer: result.rendererString,
  rendererValid: result.rendererValid,
  errors: result.errors.slice(0, 5),
  parity: result.parity,
  table,
}, null, 2));
process.exit(result.errors.length ? 1 : 0);
