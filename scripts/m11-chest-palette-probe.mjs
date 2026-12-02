/**
 * m11-chest-palette-probe.mjs — Lane m11-render3d-chest-paletten-quantisierung
 * K0 (Baseline) und K2/K4 (Nachher) mit UNVERAENDERTEM Skript.
 *
 * Belegt, ob die Truhe im Spiel ausschliesslich Palettenfarben zeigt
 * (AD-Befund 5: "Kantenrampen durch harte Pixelkanten ersetzen, Palette
 * quantisieren"). Gemessen wird die Truhe in 4 Ansichten × 2 Viewports:
 *   closed / open  ×  closeup / play  ×  640x360 / 1280x720,
 * jeweils als Scene-Render (?post=0, physikalische Truhen-Pixel) UND live
 * (Post-Kette wie im Spiel — nur ausgewiesen, nicht gegatet: die globale
 * Farbtreue des Endbilds ist Sache der Post-/LUT-Lane).
 *
 * Truhen-Crop (der Kern der Messung): das Instanz-Quadrat der Buehne wird
 * ueber die echte Kamera (`__lf3d.projectToScreen`) projiziert; je
 * Bildpixel wird ueber die Atlas-Alpha-Maske entschieden, ob der Pixel zur
 * Truhe gehoert (Nearest-Sampling, gleiche Konvention wie der Chest-Shader).
 * Nur diese Pixel zaehlen — Hintergrund (Terrain/Gras) verfaelscht nichts.
 *
 * Metriken je Bild:
 *   a) paletteExactPct  = Anteil Crop-Pixel, deren RGB EXAKT in PAL liegt,
 *   b) distinctColors   = Anzahl verschiedener RGB-Tripel im Crop,
 *   c) maxNearestDelta  = groesster Abstand (max. 8-bit-Kanalabstand) eines
 *                         Crop-Pixels zum naechsten PAL-Ton,
 *   d) Luma je Flaeche  = Rim (oberste 2 Zeilen der Silhouette), Deckel oben,
 *                         Deckel front, Korpus (BBox-relative Holzbaender),
 *   e) clippedWhitePx   = Pixel mit r=g=b=255 (geclipptes Weiss),
 *   f) bbox             = Truhen-BBox im Bild (Hoehe fuer den play-Gate).
 *
 * Aufnahme deterministisch auf der Sim-Uhr: closed = tSpawn + 0,400 s
 * (debugSpawnChestNearPlayer, echter fairChestSpawn-Pfad), open =
 * tOpen + 0,400 s (debugOpenChest, echter Oeffnungs-Event, Ende des
 * Burst-Fensters; gleicher Moment wie die Vorlane chest-kern-geometrie).
 * 640x360 mit `?res=640`, 1280x720 mit `?res=host` (1:1 lowRes, keine
 * Skalierung zwischen Render und Screenshot).
 *
 * KEINE FPS-/Echtzeit-Messung → kein flock.
 * Aufruf: node scripts/m11-chest-palette-probe.mjs --tag=before|after
 * Vorbereitung: npm run build (dist/render3d/index.html muss existieren).
 */
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const tagArg = process.argv.find((a) => a.startsWith("--tag="));
const TAG = tagArg ? tagArg.slice(6) : "before";

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-chest-paletten-quantisierung");

/** PAL aus der Quelle lesen (keine Kopie, keine Drift). */
function readPalette() {
  const src = readFileSync(resolve("src/palette.ts"), "utf8");
  const block = src.slice(src.indexOf("export const PAL = ["), src.indexOf("] as const;"));
  const out = [];
  for (const m of block.matchAll(/0x([0-9a-fA-F]{6})/g)) {
    const hex = parseInt(m[1], 16);
    out.push({ hex, r: (hex >> 16) & 255, g: (hex >> 8) & 255, b: hex & 255 });
  }
  return out;
}
const PAL = readPalette();
if (PAL.length !== 32) throw new Error(`PAL nicht gelesen (${PAL.length})`);

/** Rezept-Werte fuer die Quad-Groesse (chestBakeWorldHeight: *1.08+0.1). */
function bakeWorldHeight() {
  const r = JSON.parse(readFileSync(resolve("assets/recipes/pickups/chest.json"), "utf8"));
  const h = Math.max(Object.values(r.states).map((s) => s.heightM));
  return h * 1.08 + 0.1;
}

const CROP_SIZE_M = bakeWorldHeight();
const T_EVENT_S = 0.4;

const VIEWPORTS = [
  { key: "640x360", width: 640, height: 360, res: "640" },
  { key: "1280x720", width: 1280, height: 720, res: "host" },
];
const CAMERAS = ["closeup", "play"];
const STATES = ["closed", "open"];
const VARIANTS = [
  { tag: "post0", query: "&post=0", gate: true },
  { tag: "live", query: "", gate: false },
];

/** Abnahme-Grenzen, VOR der ersten Messung festgelegt (K0), in K4 unveraendert. */
const GATES = {
  paletteExactPctMin: 90,
  distinctColorsMax: 24,
  maxNearestDeltaMax: 6,
  /** Luma-Erhalt gegen die K0-Baseline (K2). */
  lumaDriftMax: 6,
  /** Rim bleibt die hellste Flaeche: >= Korpus + 20 Luma. */
  rimVsBodyMin: 20,
  /** play-Kamera 640x360: Truhen-BBox-Hoehe gegen K0. */
  playBboxHeightTolerancePct: 10,
  clippedWhiteMax: 0,
};

const result = {
  script: "scripts/m11-chest-palette-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  cropQuadM: CROP_SIZE_M,
  palette: PAL.map((p) => `#${p.hex.toString(16).padStart(6, "0")}`),
  gates: GATES,
  rendererString: null,
  rendererValid: false,
  views: {},
  errors: [],
  pass: false,
};

function rgbOf(pngAbs) {
  return execFileSync("convert", [pngAbs, "-depth", "8", "rgb:-"], { maxBuffer: 1 << 28 });
}

const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Naechster PAL-Abstand als max. Kanalabstand (0 = exakt). */
function nearestDelta(r, g, b) {
  let best = 255;
  for (const p of PAL) {
    const d = Math.max(Math.abs(r - p.r), Math.abs(g - p.g), Math.abs(b - p.b));
    if (d < best) best = d;
  }
  return best;
}

/**
 * Truhen-Crop + Metriken. `mask` = Atlas-Alpha der Zelle (128*128, 1 = Truhe),
 * `bbox` = projiziertes Quad in Bildpixeln, `cell` = 0/1 (Atlas-Zelle).
 */
function chestStats(img, imgW, imgH, bbox, mask, cell) {
  const x0 = Math.max(0, Math.floor(bbox.x));
  const y0 = Math.max(0, Math.floor(bbox.y));
  const x1 = Math.min(imgW - 1, Math.ceil(bbox.x + bbox.w));
  const y1 = Math.min(imgH - 1, Math.ceil(bbox.y + bbox.h));
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const colors = new Map();
  let n = 0, exact = 0, maxDelta = 0, clippedWhite = 0;
  let minX = imgW, maxX = -1, minY = imgH, maxY = -1;
  // Zeilenweise Luma-Ansammlung fuer die Flaechen (Holz-Pixel, ohne Weisskern/Beschlag).
  const woodRows = [];
  for (let y = y0; y <= y1; y++) {
    const row = { n: 0, sum: 0 };
    for (let x = x0; x <= x1; x++) {
      // Bildpixel → Atlas-Texel (Nearest, Konvention Chest-Shader).
      const u = (x - bbox.x) / bbox.w;
      const v = (y - bbox.y) / bbox.h;
      const tx = Math.min(127, Math.max(0, Math.floor((cell + Math.min(0.999999, Math.max(0, u))) * 128)));
      const ty = Math.min(127, Math.max(0, Math.floor((1 - Math.min(0.999999, Math.max(0, v))) * 128)));
      if (!mask[ty * 128 + tx]) continue;
      const i = (y * imgW + x) * 3;
      const r = img[i], g = img[i + 1], b = img[i + 2];
      n++;
      const key = (r << 16) | (g << 8) | b;
      colors.set(key, (colors.get(key) ?? 0) + 1);
      const d = nearestDelta(r, g, b);
      if (d === 0) exact++;
      if (d > maxDelta) maxDelta = d;
      if (r === 255 && g === 255 && b === 255) clippedWhite++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      // Holz = warm (r > g > b), nicht Weisskern, nicht Metall (b > r).
      const hot = r > 200 && g > 200 && b > 190;
      if (r > g && g >= b && !hot && b <= r) {
        row.n++;
        row.sum += luma(r, g, b);
      }
    }
    woodRows.push(row);
  }
  if (n === 0) throw new Error("Truhen-Crop leer (Maske/Projektion pruefen)");

  const chestH = maxY - minY + 1;
  const meanRows = (a, b) => {
    let s = 0, c = 0;
    for (let y = a; y <= b; y++) {
      const row = woodRows[y - y0];
      if (!row) continue;
      s += row.sum; c += row.n;
    }
    return c ? Number((s / c).toFixed(2)) : null;
  };
  const rimRows = Math.max(1, Math.round((chestH * 2) / 128));
  const areas = {
    rim: meanRows(minY, minY + rimRows - 1),
    lidTop: meanRows(Math.round(minY + 0.04 * chestH), Math.round(minY + 0.16 * chestH)),
    lidFront: meanRows(Math.round(minY + 0.24 * chestH), Math.round(minY + 0.38 * chestH)),
    body: meanRows(Math.round(minY + 0.62 * chestH), maxY),
  };
  const topColors = [...colors.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([k, c]) => ({ rgb: [(k >> 16) & 255, (k >> 8) & 255, k & 255], px: c }));

  return {
    bbox: { x: minX, y: minY, w: maxX - minX + 1, h: chestH },
    quad: { x: x0, y: y0, w: bw, h: bh },
    px: n,
    paletteExactPct: Number(((exact / n) * 100).toFixed(2)),
    distinctColors: colors.size,
    maxNearestDelta: maxDelta,
    clippedWhitePx: clippedWhite,
    areas,
    rimVsBody: areas.rim !== null && areas.body !== null ? Number((areas.rim - areas.body).toFixed(2)) : null,
    lidTopVsFront: areas.lidTop !== null && areas.lidFront !== null
      ? Number((areas.lidTop - areas.lidFront).toFixed(2)) : null,
    topColors,
  };
}

/** Atlas-Alpha + Exaktheit je Zelle (deterministisch, kamera-unabhaengig). */
function atlasStats(atlas) {
  const { width, height, data } = atlas; // RGBA, 2 Zellen nebeneinander
  const out = {};
  for (const [name, cell] of [["closed", 0], ["open", 1]]) {
    const mask = new Array(128 * 128).fill(0);
    const colors = new Map();
    let n = 0, exact = 0, maxDelta = 0, clippedWhite = 0;
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const i = (y * width + cell * 128 + x) * 4;
        if (data[i + 3] < 128) continue;
        mask[y * 128 + x] = 1;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        n++;
        const key = (r << 16) | (g << 8) | b;
        colors.set(key, (colors.get(key) ?? 0) + 1);
        const d = nearestDelta(r, g, b);
        if (d === 0) exact++;
        if (d > maxDelta) maxDelta = d;
        if (r === 255 && g === 255 && b === 255) clippedWhite++;
      }
    }
    out[name] = {
      px: n,
      mask,
      paletteExactPct: n ? Number(((exact / n) * 100).toFixed(2)) : 0,
      distinctColors: colors.size,
      maxNearestDelta: maxDelta,
      clippedWhitePx: clippedWhite,
      topColors: [...colors.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
        .map(([k, c]) => ({ rgb: [(k >> 16) & 255, (k >> 8) & 255, k & 255], px: c })),
    };
  }
  return out;
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const port = 6340 + Math.floor(Math.random() * 40);
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${base}/render3d/index.html`)).ok) return; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Build-Server nicht bereit");
}

let browser = null;
try {
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build'.");
    process.exit(1);
  }
  mkdirSync(EVIDENCE, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const vp of VIEWPORTS) {
    for (const camera of CAMERAS) {
      for (const state of STATES) {
        for (const v of VARIANTS) {
          const key = `${vp.key}/${camera}/${state}/${v.tag}`;
          const context = await browser.newContext({
            viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1,
          });
          const page = await context.newPage();
          const errs = [];
          page.on("pageerror", (e) => errs.push(`pageerror: ${e}`));
          page.on("console", (m) => {
            if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`console: ${m.text()}`);
          });
          const hide = camera === "closeup" ? "&sightHideHero=1" : "";
          const url = `${base}/render3d/index.html?sim=bind&res=${vp.res}${hide}${v.query}`;
          await page.goto(url, { waitUntil: "load" });
          await page.waitForFunction(
            () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
            { timeout: 30000 },
          );
          const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
          if (!result.rendererString) {
            result.rendererString = rendererString;
            const r = (rendererString || "").toLowerCase();
            result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe") && r.length > 0 && r !== "unknown";
          }
          if (!result.atlas) {
            const atlas = await page.evaluate(() => {
              const tex = window.__lf3d?.chest?.stage?.atlas;
              const img = tex?.image;
              if (!img || !img.data) return null;
              return { width: img.width, height: img.height, data: Array.from(img.data) };
            });
            if (atlas) {
              const a = atlasStats(atlas);
              for (const k of ["closed", "open"]) {
                a[k].mask = a[k].mask; // Maske bleibt im Speicher (nicht ins JSON geschrieben)
              }
              result.atlas = a;
            }
          }
          // Zustand herstellen: closed = fairer Spawn ohne Oeffnung, open = echter Oeffnungs-Event.
          const spawned = await page.evaluate((s) => {
            const hook = window.__lf3dSimBind;
            if (!hook) return { ok: false, reason: "kein __lf3dSimBind" };
            if (s === "closed") {
              const slot = hook.source?.debugSpawnChestNearPlayer?.() ?? -1;
              return { ok: slot >= 0, slot };
            }
            return { ok: hook.debugOpenChest(), opens: hook.chestOpenEvents().length };
          }, state);
          if (!spawned.ok) errs.push(`Spawn/${state} fehlgeschlagen: ${JSON.stringify(spawned)}`);
          await page.waitForFunction(() => (window.__lf3d?.chest?.state?.().live ?? 0) > 0, { timeout: 10000, polling: 50 }).catch(() => {});
          const slot = await page.evaluate(() => (window.__lf3d?.chest?.slots?.() ?? []).find((s) => s && s.active) ?? null);
          if (!slot) errs.push("kein aktiver Truhen-Slot");
          if (slot && camera === "closeup") {
            await page.evaluate(({ x, z }) => {
              window.__lf3d.sight.setCamera("closeup");
              window.__lf3d.sight.setPose(x, z);
            }, slot);
          } else if (camera === "play") {
            // Spielgeschehen = Default-Kamera `game` (CAM_SETUP), keine Pose-Eingriffe.
            await page.evaluate(() => window.__lf3d.sight.setCamera("game"));
          }
          // Ein Frame, damit die Kamera-Pose wirkt (projectToScreen nutzt die Live-Kamera).
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
          const tEvent = await page.evaluate(() => window.__lf3d?.simSource?.animTime?.() ?? null);
          let captureSim = null;
          if (tEvent !== null) {
            await page.waitForFunction(
              (target) => (window.__lf3d?.simSource?.animTime?.() ?? -1) >= target,
              tEvent + T_EVENT_S,
              { timeout: 8000, polling: "raf" },
            ).catch(() => {});
            captureSim = await page.evaluate(() => window.__lf3d?.simSource?.animTime?.() ?? null);
          }
          // Quad der Instanz + Projektion in Bildpixel.
          const quad = await page.evaluate(({ slotIndex, size }) => {
            const st = window.__lf3d?.chest?.stage;
            if (!st) return null;
            const arr = st.mesh.instanceMatrix.array;
            const o = slotIndex * 16;
            const px = arr[o + 12], py = arr[o + 13], pz = arr[o + 14];
            const sx = Math.hypot(arr[o + 0], arr[o + 1], arr[o + 2]);
            const sy = Math.hypot(arr[o + 4], arr[o + 5], arr[o + 6]);
            const hx = sx / 2, m = window.__lf3d;
            const corners = [
              m.projectToScreen(px - hx, pz, py),
              m.projectToScreen(px + hx, pz, py),
              m.projectToScreen(px - hx, pz, py + sy),
              m.projectToScreen(px + hx, pz, py + sy),
            ];
            const xs = corners.map((c) => c.x), ys = corners.map((c) => c.y);
            return {
              x: Math.min(...xs), y: Math.min(...ys),
              w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys),
              scale: { sx, sy: sy || size },
              pos: { x: px, y: py, z: pz },
            };
          }, { slotIndex: slot?.slot ?? 0, size: CROP_SIZE_M });
          const shotAbs = resolve(EVIDENCE, `chest-palette-${TAG}-${vp.key}-${camera}-${state}-${v.tag}.png`);
          await page.screenshot({ path: shotAbs });
          const img = rgbOf(shotAbs);
          const entry = {
            rendererString,
            errors: errs,
            capture: { tEvent, captureSim, phaseS: tEvent !== null && captureSim !== null ? Number((captureSim - tEvent).toFixed(3)) : null },
            slot,
            quad,
            shot: shotAbs,
          };
          if (quad && result.atlas) {
            try {
              entry.stats = chestStats(img, vp.width, vp.height, quad, result.atlas[state].mask, state === "open" ? 1 : 0);
            } catch (e) {
              entry.statsError = String(e);
              errs.push(`stats: ${e}`);
            }
          }
          result.views[key] = entry;
          if (errs.length) result.errors.push(...errs.map((e) => `${key}: ${e}`));
          await context.close();
        }
      }
    }
  }

  // ── Auswertung ────────────────────────────────────────────────────────────
  const view = (vp, cam, state, variant) => result.views[`${vp}/${cam}/${state}/${variant}`]?.stats ?? null;
  const paletteChecks = [];
  for (const vp of VIEWPORTS.map((x) => x.key)) {
    const s = view(vp, "closeup", "open", "post0");
    paletteChecks.push({
      key: `${vp}/closeup/open/post0`,
      paletteExactPct: s?.paletteExactPct ?? null,
      distinctColors: s?.distinctColors ?? null,
      maxNearestDelta: s?.maxNearestDelta ?? null,
      ok: !!s && s.paletteExactPct >= GATES.paletteExactPctMin
        && s.distinctColors <= GATES.distinctColorsMax
        && s.maxNearestDelta <= GATES.maxNearestDeltaMax,
    });
  }
  const atlasChecks = result.atlas
    ? ["closed", "open"].map((k) => ({
      key: `atlas/${k}`,
      paletteExactPct: result.atlas[k].paletteExactPct,
      distinctColors: result.atlas[k].distinctColors,
      maxNearestDelta: result.atlas[k].maxNearestDelta,
      ok: result.atlas[k].paletteExactPct >= GATES.paletteExactPctMin
        && result.atlas[k].distinctColors <= GATES.distinctColorsMax
        && result.atlas[k].maxNearestDelta <= GATES.maxNearestDeltaMax,
    }))
    : [];
  const clippedOk = Object.entries(result.views).every(([, e]) => !e.stats || e.stats.clippedWhitePx <= GATES.clippedWhiteMax);
  result.summary = {
    paletteChecks,
    atlasChecks,
    clippedWhite: Object.fromEntries(
      Object.entries(result.views).map(([k, e]) => [k, e.stats?.clippedWhitePx ?? null]),
    ),
    closedWhiteShot: view("1280x720", "closeup", "closed", "post0") ?? null,
    openWhiteShot: view("1280x720", "closeup", "open", "post0") ?? null,
    playOpen640: view("640x360", "play", "open", "post0") ?? null,
    playOpen640Live: view("640x360", "play", "open", "live") ?? null,
  };
  result.checks = {
    palette: paletteChecks.every((c) => c.ok),
    atlas: atlasChecks.length > 0 && atlasChecks.every((c) => c.ok),
    clippedWhite: clippedOk,
    renderer: result.rendererValid,
    zeroJsErrors: result.errors.length === 0,
  };
  // K0 committet die Baseline auch bei FAIL der Tore (das ist der Befund).
  result.pass = result.rendererValid && result.errors.length === 0;
  if (TAG !== "before") result.pass = result.pass && result.checks.palette && result.checks.atlas;
  // Masken nicht ins JSON (nur Laufzeit).
  const json = JSON.parse(JSON.stringify(result));
  for (const k of ["closed", "open"]) if (json.atlas?.[k]) delete json.atlas[k].mask;
  writeFileSync(resolve(EVIDENCE, `chest-palette-${TAG}.json`), JSON.stringify(json, null, 2));
  console.log(JSON.stringify({
    tag: TAG, pass: result.pass, checks: result.checks, renderer: result.rendererString,
    paletteChecks, atlasChecks,
    open1280: view("1280x720", "closeup", "open", "post0"),
    closed1280: view("1280x720", "closeup", "closed", "post0"),
    playOpen640: view("640x360", "play", "open", "post0"),
    playOpen640Live: view("640x360", "play", "open", "live"),
    errors: result.errors,
  }, null, 2));
  process.exitCode = result.pass ? 0 : 1;
} catch (e) {
  result.errors.push(String(e));
  try {
    mkdirSync(EVIDENCE, { recursive: true });
    writeFileSync(resolve(EVIDENCE, `chest-palette-${TAG}.json`), JSON.stringify(result, null, 2));
  } catch { /* ignore */ }
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  srv.kill();
}
