/**
 * m11-render3d-scene-probe.mjs — Lane m11-render3d-scene-abnahme (K4).
 *
 * Szenen-Abnahme-Shots für die Moor-Nacht-Szene. Muster:
 * scripts/m11-render3d-light-probe.mjs (gelesen, nicht geändert) +
 * scripts/m11-render3d-night-probe.mjs (Metrik-Fn). Unterschiede:
 *  - Route-Interception für /v2/props/*.glb aus der Schmiede (wie light-probe) —
 *    ohne sie laufen ALLE Props auf 404/Fallback (Befund K1, Alt-Shots).
 *  - ECHTER Game-Entry-Pfad: alle Shots kommen über render3d/index.html
 *    (createRenderer, Overlay „render3d sight | sim … | calls …"), mindestens
 *    der nah-Shot nutzt die unverbogene Game-Kamera (wie die Alt-Shots
 *    „after-game*").
 *  - Native Fensterauflösung: Viewport + Buffer 1280x720 (1:1).
 *  - 3 Abnahme-Shots: uebersicht / nah (Game-Kamera an Requisiten) / ufer.
 *    Zusätzlich gameAnchor (Game-Kamera am Anker, Vergleichsbasis Alt-Shots)
 *    als Nur-Beleg im JSON.
 *  - Metrik je Shot: lumaMean / Michelson (p98/p2) / Near-White-%.
 *  - Szene-Zustand als Beleg: atlasStatus (baked/real), propsStatus, Billboard-
 *    Instanzen, Boss-Hook (falls K6 verkabelt), Renderer-String (Pflicht iGPU).
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Aufruf:
 *   node scripts/m11-render3d-scene-probe.mjs [--dist dist] [--label before|after]
 *     [--out ~/games/.evidence/m11-render3d-scene-abnahme]
 *     [--shots shots/abnahme]   (nur bei --label after beschrieben)
 *
 * Ergebnis: <out>/scene-<label>.json + scene-<label>-{uebersicht,nah,ufer,gameAnchor}.png
 *           (bei --shots zusätzlich: <shots>/m11-render3d-scene-abnahme-<label>-*.png)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-scene-abnahme")));
const SHOTS = arg("shots", null); // nur für Abnahme-Shots (label after)
const VW = 1280; // native Fensterauflösung (>= 1280x720, Pflicht K4)
const VH = 720;

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  const hit = readdirSync(FORGE).find((d) => d.includes(`-${name}-`));
  return hit ?? null;
}

/** Alle gebundenen Rezepte + Proto-Extras (propsGltf.ts PROP_GLB_BINDINGS/EXTRAS). */
const GLB_NAMES = [
  "moor-mooskiesel", "moor-leuchtpilz", "moor-mooskissen", "ruinen-grab",
  "moor-baum-totholz", "moor-laternenpfahl", "ruinen-torbogen", "ruinen-obelisk", "ruinen-set-steine",
];

// Metrik wie night-probe (p02/p98-Luminanz, Michelson, Near-White).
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
    let nearWhite = 0, n = 0;
    const lumArr = [];
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const mn = Math.min(data[i], data[i + 1], data[i + 2]);
        if (mn >= 200) nearWhite++;
        lumArr.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
        n++;
      }
    }
    lumArr.sort((a, b) => a - b);
    const q = (p) => lumArr[Math.min(lumArr.length - 1, Math.max(0, Math.round(p * (lumArr.length - 1))))];
    const p02 = q(0.02), p98 = q(0.98);
    const mean = lumArr.reduce((a, b) => a + b, 0) / lumArr.length;
    return {
      nearWhitePct: Math.round((nearWhite / n) * 10000) / 100,
      lumaMean: Math.round(mean * 100) / 100,
      lumaP02: Math.round(p02 * 100) / 100,
      lumaP98: Math.round(p98 * 100) / 100,
      michelson: Math.round(((p98 - p02) / (p98 + p02)) * 10000) / 10000,
    };
  }
`;

const result = {
  script: "scripts/m11-render3d-scene-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1 (Pflicht K4)" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, createRenderer, Overlay lf3d-status)",
  shots: {},
  metrics: {},
  glbJobs: Object.fromEntries(GLB_NAMES.map((n) => [n, glbJobDir(n)])),
  glb404: [], // alle /v2/*.glb-Antworten >= 400 (Vor/Nach-Vergleich Route-Fix)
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
  mkdirSync(OUT, { recursive: true }); // FRÜH: JSON-Write im finally-Pfad darf nicht scheitern (Reviewer-Befund 5)
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  // Schmiede-GLBs per Route-Interception servieren (keine Kopie ins Repo; dist
  // bekommt /v2/props erst mit dem Merge m11-render3d-props-dist-404).
  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    // Schmiede-GLB hat Vorrang (Suffix-Hash variiert je Schmiede-Lauf). Fehlt
    // es dort, lässt die Route die Anfrage DURCH: der statische Server serviert
    // dann dist/v2/props (Build-Bestand, Merge m11-render3d-props-dist-404).
    // Kein fulfill-404 mehr — das antwortete früher auf jeden nicht gelisteten
    // Namen mit 404 und FÄLSCHTE damit 404 für im Build vorhandene GLBs
    // (Befund claude 15:27Z, Lane m11-tests-scene-probe-404-fix).
    const dir = result.glbJobs[name] ?? glbJobDir(name);
    const p = dir ? join(FORGE, dir, `${name}.glb`) : null;
    if (p && existsSync(p)) {
      return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
    }
    return route.continue();
  });
  const page = await context.newPage();
  // 404-/Asset-Erfassung: jede *.glb-Antwort >= 400 wird gelistet (Beleg
  // gefälschte vs. echte 404; Lane-Doku m11-tests-scene-probe-404-fix).
  page.on("response", (res) => {
    const u = res.url();
    if (u.endsWith(".glb") && res.status() >= 400) {
      result.glb404.push({ status: res.status(), url: u.split("/").slice(-2).join("/") });
    }
  });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  // ECHTER Game-Entry-Pfad: Standard-Entry mit gebundener Sim (fester Seed 90210).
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
  result.bossHook = await page.evaluate(async () => {
    const b = window.__lf3d?.bosses;
    if (!b) return "nicht verkabelt (K6)";
    const ready = typeof b.ready === "function" ? await b.ready() : String(b);
    // Shot-Inszenierung (wie playtester „Gegner nachspawnen"): 3 Bosse für den
    // Übersicht-Shot, damit die Verkabelung BELEGT ist (Spawnpunkte aus der
    // Sim-Wave-Logik).
    if (typeof b.spawn === "function") {
      const spawned = [0, 1, 3].map((i) => b.spawn(i));
      let ok = false;
      for (let t = 0; t < 50 && !ok; t++) {
        await new Promise((res) => requestAnimationFrame(() => res(null)));
        ok = typeof b.alive === "function" && b.alive() >= 3;
      }
      return {
        ready,
        spawned,
        alive: typeof b.alive === "function" ? b.alive() : -1,
        visible: typeof b.visible === "function" ? b.visible() : -1,
        spawnConfirmed: ok,
      };
    }
    return ready;
  });

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  /** Shot + Metrik; name = Schlüssel im JSON, file = PNG-Basisname. */
  async function shoot(name, file, paths) {
    await settle();
    const written = [];
    for (const dir of paths) {
      const p = resolve(dir, file);
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: p });
      written.push(p);
    }
    result.shots[name] = written;
    const dataUrl = `data:image/png;base64,${readFileSync(written[0]).toString("base64")}`;
    result.metrics[name] = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
  }

  const abnahmePaths = LABEL === "after" && SHOTS ? [SHOTS] : []; // Abnahme-Shots nur bei --label after UND --shots

  // (0) gameAnchor — Game-Kamera am Sim-Spieler (identischer Rendepfad/Framing
  //     zu den Alt-Shots „after-game*"), Vergleichsbasis; geht als
  //     „-gameentry.png" in den Abnahme-Satz (PFLICHT Game-Entry-Beleg).
  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);
  await shoot("gameAnchor", `m11-render3d-scene-abnahme-${LABEL}-gameentry.png`,
    [OUT, ...abnahmePaths]);

  // (i) Übersicht — Welt-Kamera, Szene + Requisiten + Bosse im Blick.
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  await shoot("uebersicht", `m11-render3d-scene-abnahme-${LABEL}-uebersicht.png`,
    [OUT, ...abnahmePaths]);

  // (ii) Nah Spieler + Requisiten — closeup-Kamera (dist 7.5) am Sim-Spieler:
  //      Requisiten (Extras ringen um den Spieler-Start) und Gegner lesbar.
  //      setPose ist bei gebundener Sim wirkungslos (Spieler gehört der Sim).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("closeup"); });
  await shoot("nah", `m11-render3d-scene-abnahme-${LABEL}-nah.png`, [OUT, ...abnahmePaths]);

  // (iii) Ufer — Welt-Kamera shore (falls im Blick).
  await page.evaluate(() => {
    window.__lf3d.sight.setCamera("shore");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });
  await shoot("ufer", `m11-render3d-scene-abnahme-${LABEL}-ufer.png`, [OUT, ...abnahmePaths]);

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
  && ["gameAnchor", "uebersicht", "nah", "ufer"].every((k) => result.metrics[k]);

writeFileSync(resolve(OUT, `scene-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  metrics: result.metrics,
  atlasStatus: result.atlasStatus,
  billboardCount: result.billboardCount,
  bossHook: result.bossHook,
  propsStatus: result.propsStatus,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
