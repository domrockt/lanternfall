/**
 * m11-post-truhen-kern-probe.mjs — Lane m11-render3d-post-truhen-kern-rest
 * (K0 Verify-first, K1/K3 Nachher-Beleg; IDENTISCHES Skript für beide Tags).
 *
 * Kette/Kamera wie die Attribution m11-render3d-cheststage-live-wiring K4
 * (scripts/m11-chest-live-optik-probe.mjs): dist-Build, ?sim=bind, 1280x720,
 * __lf3dSimBind.debugOpenChest() → echte Öffnungs-Kette, Truhen-Frame im
 * Spiel-Kamera-Follow.
 *
 * Stufen-Attribution OHNE Produktions-Edit: derselbe Frame wird je Variante
 * mit genau EINEM Post-Stufen-Schalter aufgenommen (alle Schalter existieren
 * im Produktcode):
 *   live        — Post-Kette Default (wie im Spiel)
 *   post0       — ?post=0        (Scene-Render = physikalische Referenz)
 *   nacht       — ?daynight=0    (Exposure-Stufe auf 0,85 = Nacht gepinnt)
 *   dawn        — ?daynight=1799 (Exposure-Stufe auf 1,20 = Dawn gepinnt)
 *   powenc      — ?encode=pow    (Encode-Stufe: Einfach-Encode statt hybrid)
 *   nobloom     — ?bloom=0       (Bloom-Vorstufe aus)
 *   lut1        — ?lut=1         (Paletten-LUT als letzter Schritt an)
 *
 * Metriken je Bild (Ganzbild 1280x720 + PLAY_BOX): Luma-Max, Anteil > 250,
 * Mittel, p50/p95, std. Zusätzlich Stufen-Tabelle (analytische Kette mit den
 * KONSTANTEN AUS src/render3d/post.ts, per Regex gelesen — Datei:Zeile steht
 * im JSON), damit die kappende Stufe eine Zahl + Zeile hat.
 *
 * Tore (VOR der Messung festgelegt, unverändert seit K0):
 *   BASIS  rendererValid (kein SwiftShader/llvmpipe), 0 JS-Fehler, Truhen-Slot
 *          aktiv, Referenz (post0) Luma-Max = 255.
 *   KERN   live Luma-Max >= 250, Anteil > 250 im Ganzbild >= 1,0 %,
 *          Mittel-Delta |live - vorher| <= 3.
 *
 * KEINE FPS-/Echtzeit-Messung → kein flock.
 * Aufruf: node scripts/m11-post-truhen-kern-probe.mjs --tag=vorher|nachher
 * Vorbereitung: npm run build (dist/render3d/index.html muss existieren).
 */
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const tagArg = process.argv.find((a) => a.startsWith("--tag="));
const TAG = tagArg ? tagArg.slice(6) : "vorher";
if (TAG !== "vorher" && TAG !== "nachher") {
  console.error("FEHLER: --tag muss vorher|nachher sein");
  process.exit(1);
}

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-post-truhen-kern-rest");
const SHOTS = resolve("shots/abnahme");
const POST_SRC = resolve("src/render3d/post.ts");

/** Kern-ROI des Closeup-Aufbaus (216 px/m, offene Truhe ≈ 1,2 m; unverändert
 *  aus m11-render3d-chest-kern-geometrie/chest-live-optik) — der AD-Frame. */
const PLAY_BOX = { x: 440, y: 240, w: 400, h: 420 };
/** Closeup-Framing wie die Attribution (a_ref/b_live_post: Truhe ≈ 350 px im
 *  1280er-Frame): CAM_SETUP.closeup dist 7,5 − Dolly 4,9 = 2,6 m Aug-Distanz. */
const SIGHT_DOLLY = 4.9;

const VARIANTS = [
  { tag: "live", query: "" },
  { tag: "post0", query: "&post=0" },
  { tag: "nacht", query: "&daynight=0" },
  { tag: "dawn", query: "&daynight=1799" },
  { tag: "powenc", query: "&encode=pow" },
  { tag: "nobloom", query: "&bloom=0" },
  { tag: "lut1", query: "&lut=1" },
];

const GATES = {
  refLumaMax: 255, // post0 muss die volle Referenz zeigen
  minLumaMax: 250, // K1: emissiver Kern erreicht den Weißpunkt
  minFracGt250: 1.0, // % Ganzbild (Vorher 0,00)
  maxMeanDelta: 3, // K1: kein globales Aufhellen
};

// ── Stufen-Tabelle: Konstanten aus post.ts (Regex, Datei:Zeile im JSON) ────
function numConst(name, src) {
  const m = src.match(new RegExp(`(?:export )?const ${name} = ([0-9.]+)`));
  if (!m) throw new Error(`Konstante ${name} nicht gefunden`);
  return Number(m[1]);
}
/** Kleinste Zeilennummer der Definition (für Datei:Zeile im Beleg). */
function lineOf(needle, src) {
  const idx = src.split("\n").findIndex((l) => l.includes(needle));
  return idx < 0 ? null : idx + 1;
}

/**
 * Analytische Composite-Kette (TS-Spiegel der Shader-Stufen, nur die
 * Luma-führenden Schritte; Bloom/DoF/Körnung = 0 angenommen, also die
 * UNTERGRENZE des Kerns). Gibt je Stufe den max. Kanal + Luma zurück.
 */
function stageChain(src) {
  const G = {
    contrast: numConst("GRADE_CONTRAST", src),
    kneeHi: numConst("GRADE_KNEE_HI", src),
    exposure: numConst("NIGHT_EXPOSURE", readFileSync(resolve("src/render3d/daynight.ts"), "utf8")),
    warmMix: numConst("SPLIT_WARM_STRENGTH", src),
    gateLo: numConst("EXPOSURE_GATE_LO", src),
    gateHi: numConst("EXPOSURE_GATE_HI", src),
  };
  const xMax = 0.5 * G.contrast + 0.5;
  const warmBase = [1.14, 1.02, 0.86];
  const warmL = 0.299 * warmBase[0] + 0.587 * warmBase[1] + 0.114 * warmBase[2];
  const warm = warmBase.map((c) => c / warmL); // lumaNeutral (post.ts:301)
  const luma = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const enc = (v) => (v < 0.5 ? Math.pow(v, 1 / 2.2) : (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  const knee = (x) => {
    if (x > G.kneeHi) { const t = Math.min(1, Math.max(0, (x - G.kneeHi) / (xMax - G.kneeHi))); return G.kneeHi + (1 - G.kneeHi) * (1 - (1 - t) * (1 - t)); }
    return x;
  };
  const rows = [];
  const run = (label, v, line) => {
    const c = v.map((x) => Math.min(1, Math.max(0, x)));
    rows.push({ stage: label, line, channelMax8: Math.round(Math.max(...c) * 255), luma8: Number((luma(c) * 255).toFixed(1)) });
    return c;
  };
  // Eingang: linear weiss (1,1,1) — hellster möglicher emissiver Kern.
  let c = [1, 1, 1];
  rows.push({ stage: "scene linear", line: null, channelMax8: 255, luma8: 255 });
  c = run("encode (hybrid sRGB)", c.map(enc), lineOf("ENCODE_GLSL =", src));
  c = run("grade 1.25 um 0.5", c.map((x) => (x - 0.5) * G.contrast + 0.5), lineOf("GRADE_CONTRAST =", src));
  c = run("grade knee (<=1.0)", c.map(knee), lineOf("GRADE_KNEE_HI =", src));
  const gate = sstep(G.gateLo, G.gateHi, luma(c));
  c = run(`exposure x${G.exposure} (gate ${gate.toFixed(2)})`, c.map((x) => x * (1 + (G.exposure - 1) * gate)), lineOf("color *= mix(vec3(1.0), vec3(uExposure)", src));
  c = run("split warm (luma-neutral)", c.map((x, i) => x * (1 + (warm[i] - 1) * G.warmMix * sstep(0.5, 0.78, luma(c)))), lineOf("stWarmK = smoothstep", src));
  return { source: "src/render3d/post.ts", constants: G, rows };
}

const result = {
  script: "scripts/m11-post-truhen-kern-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  playBox: PLAY_BOX,
  gates: GATES,
  rendererString: null,
  rendererValid: false,
  stageChain: null,
  variants: {},
  errors: [],
  pass: false,
};

function rgbOf(pngAbs) {
  return execFileSync("convert", [pngAbs, "-depth", "8", "rgb:-"], { maxBuffer: 1 << 28 });
}

function stats(img, w, x0, y0, bw, bh) {
  const counts = new Array(256).fill(0);
  let sum = 0, sum2 = 0, max = 0, over250 = 0, n = 0;
  const h = Math.floor(img.length / (w * 3));
  const xMax = Math.min(w, x0 + bw), yMax = Math.min(h, y0 + bh);
  for (let y = y0; y < yMax; y++) {
    for (let x = x0; x < xMax; x++) {
      const i = (y * w + x) * 3;
      const l = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
      counts[Math.round(l)]++;
      sum += l; sum2 += l * l; n++;
      if (l > max) max = l;
      if (l > 250) over250++;
    }
  }
  if (!n) throw new Error("leeres Messfenster");
  const mean = sum / n;
  const pct = (q) => { const need = q * n; let acc = 0; for (let v = 0; v < 256; v++) { acc += counts[v]; if (acc >= need) return v; } return 255; };
  return {
    n,
    lumaMax: Number(max.toFixed(1)),
    mean: Number(mean.toFixed(2)),
    std: Number(Math.sqrt(Math.max(0, sum2 / n - mean * mean)).toFixed(2)),
    p50: pct(0.5),
    p95: pct(0.95),
    fracGt250: Number(((over250 / n) * 100).toFixed(3)),
  };
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const distPort = 6520 + Math.floor(Math.random() * 60);
const distSrv = spawn("python3", ["-m", "http.server", String(distPort), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const distBase = `http://127.0.0.1:${distPort}`;

async function waitDistReady() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${distBase}/render3d/index.html`)).ok) return; } catch { /* noch nicht bereit */ }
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
  mkdirSync(SHOTS, { recursive: true });
  result.stageChain = stageChain(readFileSync(POST_SRC, "utf8"));
  await waitDistReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const v of VARIANTS) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`console: ${m.text()}`);
    });
    await page.goto(`${distBase}/render3d/index.html?sim=bind${v.query}`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 30000 },
    );
    const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
    if (!result.rendererString) {
      result.rendererString = rendererString;
      const r = (rendererString || "").toLowerCase();
      result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe") && r !== "unknown" && r.length > 0;
    }
    const chain = await page.evaluate(() => {
      const hook = window.__lf3dSimBind;
      if (!hook) return { ok: false, reason: "kein __lf3dSimBind" };
      return { ok: hook.debugOpenChest(), opens: hook.chestOpenEvents().length };
    });
    await page.waitForFunction(() => (window.__lf3d?.chest?.state?.().live ?? 0) > 0, { timeout: 10000, polling: 50 }).catch(() => {});
    const slot = await page.evaluate(() => (window.__lf3d?.chest?.slots?.() ?? []).find((s) => s && s.active) ?? null);
    if (!slot) errs.push("kein aktiver Truhen-Slot nach debugOpenChest");
    // Closeup-Framing (Attribution-Kamera): Sight-Kamera auf die Truhen-Pose,
    // Held aus dem Belegframe. Rein Render-/Probe-Hook (main.ts-API).
    const framing = await page.evaluate((dolly) => {
      const sight = window.__lf3d?.sight;
      const s = (window.__lf3d?.chest?.slots?.() ?? []).find((v) => v && v.active);
      if (!sight || !s) return null;
      sight.setHideHero?.(true);
      sight.setCamera("closeup");
      sight.setPose(s.x, s.z);
      sight.setDolly?.(dolly);
      return { cam: sight.cameras, pose: { x: s.x, z: s.z } };
    }, SIGHT_DOLLY);
    // Kamera-Wechsel einlaufen lassen (2 rAF), damit die Serie den Closeup zeigt.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const tOpen = await page.evaluate(() => window.__lf3d?.simSource?.animTime?.() ?? null);
    if (tOpen === null) errs.push("keine Sim-Uhr (__lf3d.simSource.animTime)");

    // Serie: je Aufnahme Sim-Phase mitschreiben, danach den Truhen-Frame
    // (Phase 0,45–0,85 s = Glow-Peak/offener Deckel) auswaehlen. Auswahlregel
    // steht VOR der Messung; kein Wertelauf.
    const series = [];
    for (let k = 0; k < 8; k++) {
      const shotAbs = resolve(EVIDENCE, `post-truhen-${TAG}-${v.tag}-serie${k}-1280x720.png`);
      await page.screenshot({ path: shotAbs });
      const snap = await page.evaluate(() => ({
        simNow: window.__lf3d?.simSource?.animTime?.() ?? null,
        live: window.__lf3d?.chest?.state?.().live ?? null,
      }));
      series.push({
        k, shot: shotAbs,
        phaseS: tOpen !== null && snap.simNow !== null ? Number((snap.simNow - tOpen).toFixed(3)) : null,
        live: snap.live,
      });
    }
    let pick = -1, bestD = Infinity;
    for (let i = 0; i < series.length; i++) {
      if ((series[i].live ?? 0) <= 0) continue;
      const d = Math.abs((series[i].phaseS ?? 99) - 0.65);
      if (d < bestD) { bestD = d; pick = i; }
    }
    const entry = { query: v.query || "(default)", rendererString, chain, slot, framing, errors: errs, series: series.map((e) => ({ k: e.k, phaseS: e.phaseS, live: e.live })) };
    if (pick >= 0) {
      const e = series[pick];
      const rgb = rgbOf(e.shot);
      entry.frame = {
        shot: e.shot, seriesIndex: e.k, phaseS: e.phaseS,
        whole: stats(rgb, 1280, 0, 0, 1280, 720),
        playBox: stats(rgb, 1280, PLAY_BOX.x, PLAY_BOX.y, PLAY_BOX.w, PLAY_BOX.h),
      };
    }
    result.variants[v.tag] = entry;
    if (errs.length) result.errors.push(...errs.map((e) => `${v.tag}: ${e}`));
    await context.close();
  }

  // ── Auswertung ──────────────────────────────────────────────────────────
  const frame = (tag) => result.variants[tag]?.frame ?? null;
  result.summary = {};
  for (const v of VARIANTS) {
    const f = frame(v.tag);
    if (!f) continue;
    result.summary[v.tag] = {
      lumaMax: f.whole.lumaMax,
      fracGt250: f.whole.fracGt250,
      mean: f.whole.mean,
      std: f.whole.std,
      p95: f.whole.p95,
      playBoxMax: f.playBox.lumaMax,
    };
  }
  const live = frame("live"), ref = frame("post0");
  const base = result.rendererValid && result.errors.length === 0 && !!live && !!ref;
  result.checks = {
    base,
    refFullRange: (ref?.whole.lumaMax ?? 0) >= GATES.refLumaMax,
    coreVisible: (live?.whole.lumaMax ?? 0) >= GATES.minLumaMax,
    fracGt250: (live?.whole.fracGt250 ?? 0) >= GATES.minFracGt250,
  };
  if (TAG === "nachher") {
    // Mittel-Delta-Messlatte: Vorher-Wert aus dem K0-JSON (feste Referenz,
    // keine Gate-Lockerung — fehlt die Datei, bleibt das Tor offen = FAIL).
    const baseJson = resolve(EVIDENCE, "post-truhen-kern-vorher.json");
    if (existsSync(baseJson)) {
      const vor = JSON.parse(readFileSync(baseJson, "utf8"));
      const vorMean = vor.summary?.live?.mean;
      if (typeof vorMean === "number" && live) {
        result.meanDeltaVsVorher = Number((live.whole.mean - vorMean).toFixed(2));
        result.checks.meanStable = Math.abs(result.meanDeltaVsVorher) <= GATES.maxMeanDelta;
      }
    }
  }
  result.pass = TAG === "vorher"
    ? base && result.checks.refFullRange
    : base && result.checks.refFullRange && result.checks.coreVisible
      && result.checks.fracGt250 && result.checks.meanStable === true;

  writeFileSync(resolve(EVIDENCE, `post-truhen-kern-${TAG}.json`), JSON.stringify(result, null, 2));
  const liveShot = live?.shot;
  if (liveShot) copyFileSync(liveShot, resolve(SHOTS, `m11-post-truhen-kern-${TAG}-truhe-1280x720.png`));
  console.log(JSON.stringify({
    tag: TAG, pass: result.pass, checks: result.checks,
    summary: result.summary, stageChain: result.stageChain?.rows,
    meanDeltaVsVorher: result.meanDeltaVsVorher ?? null,
    renderer: result.rendererString, errors: result.errors,
  }, null, 2));
  process.exitCode = result.pass ? 0 : 1;
} catch (e) {
  result.errors.push(String(e));
  try {
    mkdirSync(EVIDENCE, { recursive: true });
    writeFileSync(resolve(EVIDENCE, `post-truhen-kern-${TAG}.json`), JSON.stringify(result, null, 2));
  } catch { /* ignore */ }
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  distSrv.kill();
}
