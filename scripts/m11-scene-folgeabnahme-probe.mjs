/**
 * m11-scene-folgeabnahme-probe.mjs — Lane m11-scene-folgeabnahme (K1).
 *
 * Folgeabnahme der 3D-Szene auf aktuellem main (Nachabnahme-Regel Lead
 * 2026-11-27): die Vorabnahme (m11-render3d-scene-abnahme, art-director
 * Runde 2 PASS qualifiziert) hat diese Wiederholung nach dem Merge von
 * hero-billboard + player-light + bone-minsize + atlas-humanoid-classes
 * gefordert. Muster: scripts/m11-render3d-scene-probe.mjs (kopiert,
 * nicht geändert) — Unterschiede NUR:
 *  - 5 Shots statt 4: gameentry / nah / uebersicht / ufer + Gegner-Kontakt
 *    (kontakt: Game-Kamera am Sim-Spieler nach längerem Settle — die
 *    gebundene Sim läuft Echtzeit, Gegner konvergieren von selbst auf den
 *    Spieler; Wellen 0-1 liefern mehrere Typen: bog_rat/wisp/bogzombie/
 *    crow/mudling/toad/skeleton/bat/ghoul/witchling/slime/scarecrow).
 *  - Metrik + nearBlackPct (Luminanz < 8 = schwarze-Flächen-Proxy, K2).
 *  - Output: JSON nach ~/games/.evidence/m11-scene-folgeabnahme/,
 *    Shots nach shots/abnahme/m11-scene-folgeabnahme-*.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Aufruf:
 *   node scripts/m11-scene-folgeabnahme-probe.mjs [--dist dist]
 *     [--out ~/games/.evidence/m11-scene-folgeabnahme]
 *     [--shots shots/abnahme]
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-scene-folgeabnahme")));
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const VW = 1280; // native Fensterauflösung (wie Vorabnahme R2)
const VH = 720;

/** Metrik wie scene-probe + nearBlackPct (K2: keine schwarzen Flächen). */
const METRIC_FN = `
  async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
    let nearWhite = 0, nearBlack = 0, n = 0;
    const lumArr = [];
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const mn = Math.min(data[i], data[i + 1], data[i + 2]);
        if (mn >= 200) nearWhite++;
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (lum < 8) nearBlack++;
        lumArr.push(lum);
        n++;
      }
    }
    lumArr.sort((a, b) => a - b);
    const q = (p) => lumArr[Math.min(lumArr.length - 1, Math.max(0, Math.round(p * (lumArr.length - 1))))];
    const p02 = q(0.02), p98 = q(0.98);
    const mean = lumArr.reduce((a, b) => a + b) / lumArr.length;
    return {
      nearWhitePct: Math.round((nearWhite / n) * 10000) / 100,
      nearBlackPct: Math.round((nearBlack / n) * 10000) / 100,
      lumaMean: Math.round(mean * 100) / 100,
      lumaP02: Math.round(p02 * 100) / 100,
      lumaP98: Math.round(p98 * 100) / 100,
      michelson: Math.round(((p98 - p02) / (p98 + p02)) * 10000) / 10000,
    };
  }
`;

const result = {
  script: "scripts/m11-scene-folgeabnahme-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1 (wie Vorabnahme R2)" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, Overlay lf3d-status)",
  shots: {},
  metrics: {},
  errors: [],
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  atlasStatus: null,
  billboardCount: null,
  bossHook: null,
  sceneInfo: null,
  statusText: null,
  pass: false,
};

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

const port = 5700 + Math.floor(Math.random() * 300);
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
try {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  result.propsStatus = await page.evaluate(async () => {
    try {
      const s = await window.__lf3d.propsReady;
      return typeof s === "object" ? JSON.stringify(s) : String(s);
    } catch (e) {
      return `propsReady-Fehler: ${e}`;
    }
  });
  result.atlasStatus = await page.evaluate(() => {
    const a = window.__lf3dBillboardAtlas;
    return a ? { baked: a.baked, real: a.real, fallback: a.fallback, blocks: a.blocks } : null;
  });
  result.billboardCount = await page.evaluate(() => window.__lf3dBillboards?.mesh?.count ?? -1);

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  async function shoot(name, file) {
    await settle();
    const p = resolve(SHOTS, file);
    await page.screenshot({ path: p });
    result.shots[name] = p;
    const dataUrl = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
    result.metrics[name] = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
  }

  // (0) gameentry — Game-Kamera am Sim-Spieler (Pflicht-Beleg Game-Entry).
  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);
  await shoot("gameentry", "m11-scene-folgeabnahme-gameentry.png");

  // (i) uebersicht — Welt-Kamera, Szene + Requisiten + Bosse. Boss-Inszenierung
  //     (3 Debug-Spawns, wie Vorabnahme R2) HIER — nach nah, damit der Nah-Shot
  //     Spieler + Requisiten frei liest (art-director Runde 1, Muss 5).
  await page.evaluate(async () => {
    const b = window.__lf3d?.bosses;
    if (b && typeof b.spawn === "function") [0, 1, 3].map((i) => b.spawn(i));
  });
  result.bossHook = await page.evaluate(async () => {
    const b = window.__lf3d?.bosses;
    if (!b) return "nicht verkabelt";
    const ready = typeof b.ready === "function" ? await b.ready() : String(b);
    let ok = false;
    for (let t = 0; t < 50 && !ok; t++) {
      await new Promise((res) => requestAnimationFrame(() => res(null)));
      ok = typeof b.alive === "function" && b.alive() >= 3;
    }
    return { ready, alive: b.alive?.() ?? -1, visible: b.visible?.() ?? -1, spawnConfirmed: ok };
  });
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  await shoot("uebersicht", "m11-scene-folgeabnahme-uebersicht.png");

  // (ii) nah — closeup am Sim-Spieler (Requisiten + Gegner lesbar).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("closeup"); });
  await shoot("nah", "m11-scene-folgeabnahme-nah.png");

  // (iii) ufer — Welt-Kamera shore.
  await page.evaluate(() => {
    window.__lf3d.sight.setCamera("shore");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });
  await shoot("ufer", "m11-scene-folgeabnahme-ufer.png");

  // (iv) kontakt — Game-Kamera am Sim-Spieler nach langem Settle (45 s
  //      Echtzeit-Sim): Gegner konvergieren von selbst, mehrere Typen im Bild.
  await page.evaluate(() => { window.__lf3d.sight.setCamera("game"); });
  await settle(2700);
  await shoot("kontakt", "m11-scene-folgeabnahme-kontakt.png");
  result.kontakt = await page.evaluate(() => ({
    player: window.__lf3d.sight.player(),
    enemies: window.__lf3d.simSource?.count?.() ?? -1,
    billboards: window.__lf3dBillboards?.mesh?.count ?? -1,
  }));

  result.sceneInfo = await page.evaluate(() =>
    window.__lf3d?.sceneInfo ? window.__lf3d.sceneInfo() : "kein sceneInfo-Hook");
  result.statusText = await page.evaluate(() =>
    document.getElementById("lf3d-status")?.textContent ?? null);
  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    player: window.__lf3d.sight.player(),
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  result.player = info.player;
  if (!result.rendererValid) {
    result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid
  && result.propsStatus !== null
  && ["gameentry", "uebersicht", "nah", "ufer", "kontakt"].every((k) => result.metrics[k]);

writeFileSync(resolve(OUT, "folgeabnahme.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  metrics: result.metrics,
  atlasStatus: result.atlasStatus,
  billboardCount: result.billboardCount,
  kontakt: result.kontakt,
  propsStatus: result.propsStatus,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
