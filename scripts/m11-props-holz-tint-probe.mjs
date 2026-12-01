/**
 * m11-props-holz-tint-probe.mjs — Lane m11-render3d-props-holz-tint (K1/K3).
 *
 * AD-Folgebedarf der kleindeko-Lane (AD-PASS knapp, Grafik-Todo 1.16): Holz-Tint
 * für die 2 Kleindeko-Extras (moor-totholzast/moor-wurzel) einen Tick dunkler/
 * satter braun. Hebel: PROP_ZIEL_TYP-Eintrag ("holz") in src/render3d/props.ts.
 *
 * Vorher/Nachher-Belege (Muster scripts/m11-props-farben-probe.mjs — statischer
 * dist-Server, KEINE FPS-Messung → ohne flock):
 *  - Nah-Shots je Extra-Rezept (totholzast/wurzel) im Spielgeschehen
 *    (status.samples, Kamera closeup) + Übersicht-Kontext.
 *  - Farb-Messung: Pixel-Mittel/Median je Extra-Region (mittleres Bildfenster)
 *    + Chroma (max−min je Pixel, gemittelt) → dunkler/satter messtbar.
 *  - Props-Status als Regression-Pin (GLB-Instanzzahl, failed: []).
 *  - Renderer-String (Pflicht, SwiftShader = FAIL), JS-Fehlerzähler.
 *
 * Aufruf:
 *   node scripts/m11-props-holz-tint-probe.mjs [--tag vorher|nachher]
 *       [--out ~/games/.evidence/m11-render3d-props-holz-tint] [--dist dist]
 * Gate (vor dem Lauf fixiert): nachher median-Chroma der Extra-Region > vorher
 *   (satter) UND median nicht heller (dunkler oder gleich) — Extras-Pixel
 *   wechseln von NIGHT-TINT (0x7e8899, kühl) zum warmen Holz-Multiplikator
 *   (PROP_ZIEL_HOLZ 0xb08868); Bestands-Typen bleiben bitgleich (Unit-Test).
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
const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-props-holz-tint")));
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const VW = 1280;
const VH = 720;

/** Kleindeko-Extras (Grafik-Todo 1.16) → Probe-Shots (Reihenfolge = Messung). */
const EXTRA_SHOTS = [
  { typ: "totholzast", recipe: "moor-totholzast" },
  { typ: "wurzel", recipe: "moor-wurzel" },
];

/** Pixel-Mittel/Median + Chroma in einer relativen Region (mittleres
 *  Bildfenster = „Extra-Region“; gleiche Region vorher/nachher). */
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
    const x0 = Math.floor(w * 0.25), x1 = Math.floor(w * 0.75);
    const y0 = Math.floor(h * 0.25), y1 = Math.floor(h * 0.85);
    const px = [];
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        const i = (y * w + x) * 4;
        px.push([data[i], data[i + 1], data[i + 2]]);
      }
    }
    const n = px.length;
    const mean = [0, 1, 2].map((c) => Math.round(px.reduce((s, p) => s + p[c], 0) / n * 10) / 10);
    const median = [0, 1, 2].map((c) => {
      const vals = px.map((p) => p[c]).sort((a, b) => a - b);
      return vals[Math.floor(n / 2)];
    });
    const chroma = px.reduce((s, p) => s + (Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2])), 0) / n;
    const hx = (v) => "#" + v.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
    // Zweig-Pixel (Holz-Maske): r>g>b UND g >= 0.5*r (schließt orange Lantern-
    // Glow aus) UND r-b >= 20 (nicht grau/grün wie Boden/Moos). Farbschwerpunkt
    // NUR der Extra-Pixel — robuster als die gemischte Region.
    const wood = px.filter((p) => p[0] > p[1] && p[1] > p[2] && p[1] >= 0.5 * p[0] && p[0] - p[2] >= 20);
    const wm = wood.length
      ? [0, 1, 2].map((c) => Math.round(wood.reduce((s, p) => s + p[c], 0) / wood.length * 10) / 10)
      : null;
    return { region: [x0, y0, x1, y1], px: n, mean, meanHex: hx(mean), median, medianHex: hx(median), chroma: Math.round(chroma * 10) / 10,
      woodPx: wood.length, woodMean: wm, woodMeanHex: wm ? hx(wm) : null };
  }
`;

const result = {
  script: "scripts/m11-props-holz-tint-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry; Extras-Bindung quellenunabhängig)",
  shots: {},
  metrics: {},
  errors: [],
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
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

const port = 5750 + Math.floor(Math.random() * 300);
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
  // Props-Status als Regression-Pin (GLB-Instanzen + failed: []).
  result.propsStatus = await page.evaluate(async () => {
    try {
      const s = await window.__lf3d.propsReady;
      return typeof s === "object" ? JSON.stringify(s) : String(s);
    } catch (e) {
      return `propsReady-Fehler: ${e}`;
    }
  });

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

  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);

  // (i) Kontext: Übersicht am echten Game-Entry (sim=bind, Held im Spiel).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  await shoot("uebersicht", `m11-props-holz-tint-${TAG}-uebersicht.png`);

  // (ii) Tint-Closeups je Extra am ECHTEN Game-Entry (sim=bind): sight.setLookAt
  // zielt die Kamera auf eine Instanz des Rezepts, sight.setHideHero versteckt
  // den Held (KEINE Player-Laterne im Bild — AD-Hinweis 2/3 kleindeko-bind).
  // 3× nearest-Zoom als Beleg für den AD-Kontaktbogen.
  for (const { typ, recipe } of EXTRA_SHOTS) {
    await page.evaluate((name) => {
      window.__lf3d.sight.setCamera("closeup");
      window.__lf3d.sight.setLookAt(name);
      window.__lf3d.sight.setHideHero(true);
    }, recipe);
    await shoot(`typ_${typ}`, `m11-props-holz-tint-${TAG}-typ-${typ}.png`);
    // Nah-Shot (K3): Spieler 2 m vor die Instanz setzen, Blick bleibt exakt auf
    // dem Extra → das Messfenster (25–75 %) liegt voll auf dem Extra statt auf
    // Boden/Decals (Lektion K1: Welt-Framing maß überwiegend Boden-Twigs).
    const spot = await page.evaluate((name) => {
      const t = window.__lf3d.sight.setLookAt(name);
      if (!t) return null;
      window.__lf3d.sight.setPose(t.x, t.z - 2);
      return t;
    }, recipe);
    if (spot) await shoot(`nah_${typ}`, `m11-props-holz-tint-${TAG}-nah-${typ}.png`);
    // 3× nearest-Zoom (Ausschnitt ums Zentrum) — AD-Beleg, nicht Deliverable.
    const crop = { x: Math.round(VW * 0.25), y: Math.round(VH * 0.1), width: 640, height: 432 };
    const dataUrl = `data:image/png;base64,${readFileSync(resolve(SHOTS, `m11-props-holz-tint-${TAG}-typ-${typ}.png`)).toString("base64")}`;
    const zoom = await page.evaluate(({ crop, src }) => new Promise((res) => {
      const img = new Image();
      img.src = src;
      img.decode().then(() => {
        const cv = document.createElement("canvas");
        cv.width = crop.width * 3; cv.height = crop.height * 3;
        const ctx = cv.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, cv.width, cv.height);
        res(cv.toDataURL("image/png"));
      });
    }), { crop, src: dataUrl });
    writeFileSync(resolve(OUT, `m11-props-holz-tint-${TAG}-typ-${typ}-zoom3x.png`),
      Buffer.from(zoom.replace(/^data:image\/png;base64,/, ""), "base64"));
  }

  result.statusText = await page.evaluate(() =>
    document.getElementById("lf3d-status")?.textContent ?? null);
  const rinfo = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
  }));
  result.rendererString = rinfo.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(rinfo.rendererString));
  if (!result.rendererValid) {
    result.errors.push(`Ungültiger WebGL-Renderer: ${rinfo.rendererString}`);
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid
  && result.propsStatus !== null
  && ["uebersicht", ...EXTRA_SHOTS.map((t) => `typ_${t.typ}`)].every((k) => result.metrics[k]);

writeFileSync(join(OUT, `props-holz-tint-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  tag: TAG,
  metrics: result.metrics,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
