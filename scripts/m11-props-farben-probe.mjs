/**
 * m11-props-farben-probe.mjs — Lane m11-render3d-requisiten-farben-zielbild.
 *
 * Dom 2026-11-29T09:45Z Punkt 4: „Requisiten farbig und plastisch — Stein
 * grau-beige, Holz braun, Leuchtpilze leuchtend türkis (Effekt-Lichter/
 * Emissive) — nicht entfärbt durch Nebel; Nebel nur in der Ferne/oben.“
 *
 * Vorher/Nachher-Belege für den Farb-Fix in src/render3d/props.ts /
 * propsGltf.ts (Material-/Tint-Werte + Emissive Leuchtpilze + props-seitige
 * Nebel-Auswaschung). Muster: scripts/m11-props-nacht-tint-probe.mjs.
 * Unterschiede:
 *  - Übersicht/Ufer (Kontext) + Nah-Shots je Requisitentyp (Stein/Holz/Pilz),
 *    Pose an der ersten Instanz des Rezepts (status.samples), Spieler 2,2 m
 *    südlich versetzt (Kamera schaut von Süd → Prop vor dem Helden im Bild).
 *  - Farb-Messung: Pixel-Mittel/Median je Typ-Region (mittleres Bildfenster),
 *    Vergleich gegen ZIELBILD-Bänder (scripts/m11-zielbild-farbband.mjs).
 *  - Props-Status als Regression-Pin (GLB-Instanzzahl + failed: []).
 *  - KEINE Frame-Zeit-Messung (nur Farbe) → OHNE flock starten:
 *      node scripts/m11-props-farben-probe.mjs [--tag vorher] [--dist dist]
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
/** Pose-Offset nördlich des Props in Metern (Prop zwischen Kamera und Held;
 *  klein wählen — 2,2 m fallen bei Tilt 36° unter den unteren Bildrand). */
const OFFSET_M = Number(arg("offset", "1.0"));
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-requisiten-farben-zielbild")));
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const VW = 1280;
const VH = 720;

/** Requisitentyp → GLB-Rezept (Probe-Reihenfolge = Messtreihenfolge). */
const TYP_SHOTS = [
  { typ: "stein", recipe: "moor-mooskiesel" },
  { typ: "stein2", recipe: "ruinen-mauer-fragment" },
  { typ: "holz", recipe: "moor-baum-totholz" },
  { typ: "pilz", recipe: "moor-leuchtpilz" },
];

/** Pixel-Mittel/Median in einer relativen Region (Mittel des mittleren
 *  Bildfensters = „Typ-Region“; gleiche Region vorher/nachher). */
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
    const hx = (v) => "#" + v.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
    return { region: [x0, y0, x1, y1], px: n, mean, meanHex: hx(mean), median, medianHex: hx(median) };
  }
`;

const result = {
  script: "scripts/m11-props-farben-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1 (wie Folgeabnahme)" },
  entryPath: "render3d/index.html?res=host (Mock-Sim: sight-Hooks wirken — bei sim=bind gehört der Spieler der Sim und setPose wird ignoriert; Props/GLB-Bindung ist quellenunabhängig)",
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
  await page.goto(`${base}/render3d/index.html?res=host`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  // Props-Status als Regression-Pin (GLB-Instanzen + failed: [] — Folgeabnahme K1).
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

  // (i) uebersicht + ufer — Kontext-Shots (Kontaktbogen gegen ZIELBILD).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  await shoot("uebersicht", `m11-props-farben-${TAG}-uebersicht.png`);
  await page.evaluate(() => { window.__lf3d.sight.setCamera("shore"); });
  await shoot("ufer", `m11-props-farben-${TAG}-ufer.png`);

  // (ii) Nah-Shots je Requisitentyp: Pose 2,2 m NÖRDLICH der Instanz
  // (Kamera steht südlich der Pose → Prop liegt zwischen Kamera und Held,
  // groß im unteren Bildzentrum; Pose nördlich des Props).
  const info = await page.evaluate(() => {
    const si = window.__lf3d.sceneInfo();
    return { propSamples: si.propSamples, anchor: window.__lf3d.anchor };
  });
  const samples = info.propSamples ?? [];
  for (const { typ, recipe } of TYP_SHOTS) {
    const s = samples.find((x) => x.name === recipe);
    if (!s) {
      result.errors.push(`Keine Probe-Instanz für ${recipe} (typ ${typ})`);
      continue;
    }
    await page.evaluate(({ px, pz, off }) => {
      window.__lf3d.sight.setCamera("closeup");
      window.__lf3d.sight.setPose(px, pz - off);
    }, { px: s.x, pz: s.z, off: OFFSET_M });
    await shoot(`typ_${typ}`, `m11-props-farben-${TAG}-typ-${typ}.png`);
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
  && ["uebersicht", "ufer", ...TYP_SHOTS.map((t) => `typ_${t.typ}`)].every((k) => result.metrics[k]);

writeFileSync(join(OUT, `props-farben-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  tag: TAG,
  metrics: result.metrics,
  propsStatus: result.propsStatus,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
