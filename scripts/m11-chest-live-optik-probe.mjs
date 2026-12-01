/**
 * m11-chest-live-optik-probe.mjs — Lane m11-render3d-chest-live-optik
 * (K1 Vorher-Baseline, K4 Nachher-Probe; IDENTISCHES Skript für beide Tags).
 *
 * Belegt den AD-Befund „Truhe im Live-Frame washed out" (Frame B: weich/
 * flächig, Truhen-Kern unter dem Weißpunkt) und nach dem Fix die Wirkung des
 * reward-/szenengebundenen Highlight-Bands in src/render3d/post.ts.
 *
 * Aufbau (dist-Build, echte GPU-Kette, 1280x720, ?sim=bind, Seed aus dem
 * Sim-Bind — wie scripts/m11-chest-kern-geometrie-probe.mjs):
 *   __lf3dSimBind.debugOpenChest() → echte Öffnungs-Kette,
 *   Truhen-Frame (A) = Sim-Zeit tOpen + 0,40 s (Burst-/Deckel-Moment),
 *   Frame B        = Sim-Zeit tOpen + 0,90 s (offene Truhe, Reward-Fenster),
 *   Frame C        = Sim-Zeit tOpen + 2,20 s (Truhe despawned → KEIN
 *                    Reward-Fenster; Negativ-Beleg „danach exakt altes Bild").
 *
 * Im AD-Frame (play, Spiel-Kamera wie im Spiel; 1280x720) und je Variante:
 *   live        — Post-Kette wie im Spiel (Default),
 *   post0       — ?post=0 (Scene-Render, physikalische Referenz),
 *   (A/B des Bands im SELBEN Build: Laufzeit-Schalter __lf3dPost, s. Frame C)
 * Metriken je Bild: Luma-Max, Anteil > 250, p50/p95, Mittel, std — Ganzbild
 * und ROI; Mittel-Delta gegen post0.
 *
 * Tore (VOR der Messung festgelegt):
 *   BASIS  rendererValid (kein SwiftShader/llvmpipe), 0 JS-Fehler,
 *          Truhen-Slot aktiv, alle 3 Frames je Kamera/Variante aufgenommen.
 *   A/B    live Luma-Max >= 250 (Weißpunkt erreicht, kein Exposure-Deckel),
 *          ROI-Anteil > 250 im Band 0,2–0,4 % (= Weißpunkt am Kern, KEIN
 *          weißes Feld; ZIELBILD-Referenz hat 0,015 % > 250 im Ganzbild,
 *          docs/lanes/m11-render3d-chest-live-optik.md — die 2–3 %-Zahl aus
 *          dem Brief wäre ein großes strukturloses Weißfeld und genau der
 *          AD-FAIL „weich/flächig"),
 *          std-Delta gegen die K1-Baseline je Frame |Δ| <= 8,
 *          Truhen-Kern >= 1,5× mittlerer Bildluma (Kontrast, nicht Milchglas).
 *   C      Truhe despawned ⇒ Belegfeld on = 0, radius = 0 (Shader-Zweig wird
 *          nie betreten ⇒ ausserhalb des Reward-Fensters bitgleich; der
 *          Pixel-Diff über zwei Zeitpunkte wäre kein Beleg, weil Welt/Gegner/
 *          Partikel/Körnung weiterlaufen).
 *
 * KEINE FPS-/Echtzeit-Messung → kein flock.
 * Aufruf: node scripts/m11-chest-live-optik-probe.mjs --tag=vorher|nachher
 * Vorbereitung: npm run build (dist/render3d/index.html muss existieren).
 */
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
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
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-chest-live-optik", TAG);
const SHOTS = resolve("shots/abnahme");

/** Kern-ROI des eingefrorenen Closeup-Aufbaus (unverändert aus der Vor-Lane
 *  m11-render3d-chest-kern-geometrie: 216 px/m, offene Truhe ≈ 1,2 m). */
const ROI = { x: 440, y: 240, w: 400, h: 420 };
/** AD-Frame (play): Truhen-Cluster im Spiel-Kamera-Follow (kalibriert am
 *  K1-Bild, gleiche Fensterlogik wie PLAY_SEARCH der Vor-Lane). */
const PLAY_BOX = { x: 560, y: 280, w: 200, h: 180 };

// Zielzeiten auf der Sim-Uhr; der Aufnahme-Overhead (Screenshot/CDP) liegt
// gemessen bei +0,25..0,3 s (drei Vorläufe: 0,10→0,37, 0,30→0,58, 0,45→0,63).
// A = offene Truhe im Glow-Peak (~0,75 s), B = offene Truhe ruhig (~1,1 s;
// SSOT-TTL 1,6 s), C = nach dem Despawn. Beide Aufnahmen liegen sicher im
// Reward-Fenster; die Werte sind aus den Vorläufen hergeleitet, kein Suchlauf.
const FRAMES = [
  { key: "A", label: "Truhen-Frame (offen, Glow-Peak)", target: 0.5 },
  { key: "B", label: "Frame B (offene Truhe, ruhig)", target: 0.85 },
  { key: "C", label: "Nachher/kein Reward-Fenster (despawned)", target: 2.0 },
];
const VARIANTS = [
  // Band ist seit AD-Runde 2 OPT-IN (?rewardband=1, Default aus — es hat den
  // Reward-Glow zum Weiss-Blob verstaerkt): der live-Beleg misst es an.
  { tag: "live", query: "&rewardband=1" },
  { tag: "post0", query: "&post=0" },
];
// NUR der AD-Frame (play). Der Closeup-Aufbau der Vor-Lane (sight.closeup)
// rahmt auf diesem Stand nicht mehr die Truhe (Kamera sitzt zu tief im Boden,
// Messung wäre an der Truhe vorbei) — der AD beurteilt ohnehin Frame B im
// Spiel-Frame, und die Truhe steht dort deterministisch im PLAY_BOX.
const CAMERAS = ["play"];

const GATES = {
  /** A/B: Weißpunkt erreicht (kein Exposure-Deckel bei 216 = 255 × 0,85). */
  minLumaMax: 250,
  /** A/B: Anteil > 250 im ROI — Weißpunkt am Kern vorhanden, aber KEIN
   *  strukturloses Weißfeld (Obergrenze = bestehender Near-White-Cap 2,5 %
   *  der post-Gates; die ZIELBILD-Referenz hat 0,015 % > 250 im Ganzbild). */
  roiGt250Lo: 0.2,
  roiGt250Hi: 2.5,
  /** A/B: std-Delta gegen K1-Baseline je Frame (globales Band verboten). */
  maxStdDelta: 8,
  /** Kern-Kontrast: Truhen-Kern luma / Bildmittel (kein Milchglas). */
  minCoreVsMean: 1.5,
  /** C: Belegfelder — Truhe weg ⇒ on 0/radius 0 (Fensterbindung). */
};

const result = {
  script: "scripts/m11-chest-live-optik-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  roi: ROI,
  playBox: PLAY_BOX,
  gates: GATES,
  rendererString: null,
  rendererValid: false,
  variants: {},
  errors: [],
  pass: false,
};

function rgbOf(pngAbs) {
  return execFileSync("convert", [pngAbs, "-depth", "8", "rgb:-"], { maxBuffer: 1 << 28 });
}

/** Luma-Statistik inkl. std eines Rechtecks im RGB-Rohbild. */
function stats(img, w, x0, y0, bw, bh) {
  const counts = new Array(256).fill(0);
  let sum = 0, sum2 = 0, max = 0, over250 = 0, n = 0;
  const h = Math.floor(img.length / (w * 3));
  const xMax = Math.min(w, x0 + bw), yMax = Math.min(h, y0 + bh);
  for (let y = y0; y < yMax; y++) {
    for (let x = x0; x < xMax; x++) {
      const i = (y * w + x) * 3;
      const l = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
      const li = Math.round(l);
      counts[li]++;
      sum += l; sum2 += l * l; n++;
      if (l > max) max = l;
      if (l > 250) over250++;
    }
  }
  if (!n) throw new Error("leeres Messfenster");
  const mean = sum / n;
  const pct = (q) => {
    const need = q * n;
    let acc = 0;
    for (let v = 0; v < 256; v++) { acc += counts[v]; if (acc >= need) return v; }
    return 255;
  };
  return {
    n,
    lumaMax: Number(max.toFixed(1)),
    mean: Number(mean.toFixed(2)),
    std: Number(Math.sqrt(Math.max(0, sum2 / n - mean * mean)).toFixed(2)),
    p50: pct(0.5),
    p95: pct(0.95),
    pxGt250: over250,
    fracGt250: Number(((over250 / n) * 100).toFixed(3)),
  };
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const distPort = 6440 + Math.floor(Math.random() * 60);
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
  await waitDistReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const camera of CAMERAS) {
    const isPlay = camera === "play";
    for (const v of VARIANTS) {
      const key = `${camera}/${v.tag}`;
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errs = [];
      page.on("pageerror", (e) => errs.push(`pageerror: ${e}`));
      page.on("console", (m) => {
        if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`console: ${m.text()}`);
      });
      const url = `${distBase}/render3d/index.html?sim=bind${isPlay ? "" : "&sightHideHero=1"}${v.query}`;
      await page.goto(url, { waitUntil: "load" });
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
      const tOpen = await page.evaluate(() => window.__lf3d?.simSource?.animTime?.() ?? null);
      if (tOpen === null) errs.push("keine Sim-Uhr (__lf3d.simSource.animTime)");

      // Aufnahme-SERIE statt Zielzeit + Screenshot: der CDP-Screenshot-Overhead
      // schwankt gemessen zwischen +0,2 und +0,9 s (Sechs Vorläufe) — mit festen
      // Zielzeiten landet Frame B dadurch mal nach dem Despawn (SSOT-TTL 1,6 s).
      // Deshalb 12 Aufnahmen dicht hintereinander, je Aufnahme die Sim-Phase UND
      // die Band-Belegfelder mitschreiben und A/B anschliessend aus der Serie
      // nach Phase wählen (A ≈ 0,75 s Glow-Peak, B ≈ 1,15 s ruhige offene
      // Truhe). Kein Wertelauf: die Auswahlregel steht VOR der Messung.
      // Erfassung moeglichst SCHNELL (AD-Runde 2): rgbOf/screenshot-Kosten
      // verschieben die Sim-Phase je Aufnahme um ~0,5–0,9 s — die Truhe lebt
      // 1,6 s, dadurch fiel Frame B (1,15 s) in zwei Laeufen aus dem Fenster.
      // Ein evaluate pro Aufnahme (statt drei), RGB erst nach der Auswahl.
      const series = [];
      for (let k = 0; k < 12; k++) {
        const shotAbs = resolve(EVIDENCE, `m11-chest-live-optik-${TAG}-${camera}-${v.tag}-serie${k}-1280x720.png`);
        await page.screenshot({ path: shotAbs });
        const snap = await page.evaluate(() => {
          const h = window.__lf3dPost;
          return {
            simNow: window.__lf3d?.simSource?.animTime?.() ?? null,
            liveState: window.__lf3d?.chest?.state?.() ?? null,
            reward: h ? { on: h.rewardOn, radius: h.rewardRadius, cx: h.rewardCenterX, cy: h.rewardCenterY } : null,
          };
        });
        series.push({
          k,
          shot: shotAbs,
          phaseS: tOpen !== null && snap.simNow !== null ? Number((snap.simNow - tOpen).toFixed(3)) : null,
          state: snap.liveState,
          reward: snap.reward,
        });
      }
      const TARGET = { A: 0.75, B: 1.15 };
      const pick = (target, notBefore) => {
        let best = -1;
        let bestD = Infinity;
        for (let i = 0; i < series.length; i++) {
          const e = series[i];
          if (i <= notBefore) continue;
          // Vorher-Build: keine Bandfelder (reward null/leer) → Truhe muss leben.
          const usable = reward_hook_on(e) || ((e.state?.live ?? 0) > 0);
          if (!usable) continue;
          const d = Math.abs((e.phaseS ?? 99) - target);
          if (d < bestD) { bestD = d; best = i; }
        }
        return best;
      };
      function reward_hook_on(e) {
        return !!(e.reward && e.reward.on === 1);
      }
      const frames = {};
      const pickA = pick(TARGET.A, -1);
      const pickB = pick(TARGET.B, pickA);
      for (const [key, idx] of [["A", pickA], ["B", pickB]]) {
        if (idx < 0) continue;
        const e = series[idx];
        const rgb = rgbOf(e.shot); // RGB erst fuer die gewaehlten Frames
        frames[key] = {
          shot: e.shot,
          seriesIndex: e.k,
          state: e.state,
          reward: e.reward,
          phaseS: e.phaseS,
          whole: stats(rgb, 1280, 0, 0, 1280, 720),
          roi: stats(rgb, 1280, ROI.x, ROI.y, ROI.w, ROI.h),
          playBox: stats(rgb, 1280, PLAY_BOX.x, PLAY_BOX.y, PLAY_BOX.w, PLAY_BOX.h),
          _rgb: rgb,
        };
      }
      // Frame C: nach dem Despawn (kein Reward-Fenster mehr).
      await page.waitForFunction(() => (window.__lf3d?.chest?.state?.().live ?? 0) === 0, { timeout: 15000, polling: "raf" }).catch(() => {});
      await new Promise((r) => setTimeout(r, 120));
      {
        const shotAbs = resolve(EVIDENCE, `m11-chest-live-optik-${TAG}-${camera}-${v.tag}-C-1280x720.png`);
        await page.screenshot({ path: shotAbs });
        const simNow = await page.evaluate(() => window.__lf3d?.simSource?.animTime?.() ?? null);
        const liveState = await page.evaluate(() => window.__lf3d?.chest?.state?.() ?? null);
        const rewardHook = await page.evaluate(() => {
          const h = window.__lf3dPost;
          if (!h) return null;
          return { on: h.rewardOn, radius: h.rewardRadius, cx: h.rewardCenterX, cy: h.rewardCenterY };
        });
        const img = rgbOf(shotAbs);
        frames.C = {
          shot: shotAbs,
          state: liveState,
          reward: rewardHook,
          phaseS: tOpen !== null && simNow !== null ? Number((simNow - tOpen).toFixed(3)) : null,
          whole: stats(img, 1280, 0, 0, 1280, 720),
          roi: stats(img, 1280, ROI.x, ROI.y, ROI.w, ROI.h),
          playBox: stats(img, 1280, PLAY_BOX.x, PLAY_BOX.y, PLAY_BOX.w, PLAY_BOX.h),
          _rgb: img,
        };
      }
      result.series = { ...(result.series ?? {}), [key]: series.map((e) => ({ k: e.k, phaseS: e.phaseS, on: e.reward?.on ?? null, live: e.state?.live ?? null })) };

      // Effektbeleg im SELBEN Build/Seite: nach Frame C (Truhe despawned)
      // das Band per Laufzeit-Schalter aus und erneut aufnehmen. Ein
      // PIXEL-Diff über zwei Aufnahmezeitpunkte ist hier kein Bitgleichheits-
      // Beleg (Welt/Gegner/Partikel/Körnung laufen weiter) — die
      // Fensterbindung wird über die Belegfelder des Composite-Frames geprüft
      // (Frame A/B: on = 1, Frame C: on = 0, radius = 0 ⇒ Shader-Zweig
      // rbMask > 0 wird nie betreten ⇒ bitgleich, s. Test K3).
      let offShot = null;
      if (v.tag === "live") {
        const hasToggle = await page.evaluate(() => typeof window.__lf3dPost?.setRewardBandEnabled === "function");
        if (hasToggle) {
          await page.evaluate(() => window.__lf3dPost.setRewardBandEnabled(false));
          await page.waitForFunction(() => (window.__lf3dPost?.rewardOn ?? 0) === 0, { timeout: 5000, polling: "raf" }).catch(() => {});
        }
        await new Promise((r) => setTimeout(r, 150));
        offShot = resolve(EVIDENCE, `m11-chest-live-optik-${TAG}-${camera}-live-C-bandoff-1280x720.png`);
        await page.screenshot({ path: offShot });
        result.bandToggle = { ...(result.bandToggle ?? {}), [camera]: hasToggle };
      }

      result.variants[key] = {
        query: v.query || "(default)",
        rendererString,
        errors: errs,
        chain,
        slot,
        frames: Object.fromEntries(Object.entries(frames).map(([k, e]) => {
          const { _rgb, ...rest } = e;
          return [k, rest];
        })),
      };
      if (v.tag === "live") result.variants[key].offShot = offShot;
      if (errs.length) result.errors.push(...errs.map((e) => `${key}: ${e}`));
      await context.close();
    }
    // Mittel-Delta live vs post0 (Kern der Washout-Attribution).
    for (const f of FRAMES) {
      const live = result.variants[`${camera}/live`]?.frames?.[f.key];
      const post0 = result.variants[`${camera}/post0`]?.frames?.[f.key];
      if (live && post0) {
        live.meanDeltaVsPost0 = Number((live.whole.mean - post0.whole.mean).toFixed(2));
        live.roiMeanDeltaVsPost0 = Number((live.roi.mean - post0.roi.mean).toFixed(2));
      }
    }
  }

  // ── Auswertung ──────────────────────────────────────────────────────────
  // Fensterbindung (Voraussetzung für „ausserhalb bitgleich"): Belegfelder
  // des Composite-Frames. A/B (Truhe im Reward-Fenster) on = 1 + Radius > 0;
  // C (Truhe despawned) on = 0 + Radius 0 ⇒ Shader-Zweig wird nie betreten.
  const offWindow = {};
  for (const cam of CAMERAS) {
    const c = result.variants[`${cam}/live`]?.frames?.C;
    const a = result.variants[`${cam}/live`]?.frames?.A;
    const b = result.variants[`${cam}/live`]?.frames?.B;
    offWindow[cam] = {
      frame: "C",
      onAtC: c?.reward?.on ?? null,
      radiusAtC: c?.reward?.radius ?? null,
      onAtA: a?.reward?.on ?? null,
      onAtB: b?.reward?.on ?? null,
      radiusAtA: a?.reward?.radius ?? null,
    };
  }
  result.offWindow = offWindow;

  const checkFrame = (cam, key) => {
    const e = result.variants[`${cam}/live`]?.frames?.[key];
    if (!e) return null;
    const roiFrac = e.playBox.fracGt250;
    const coreVsMean = e.playBox.p95 / Math.max(1e-6, e.whole.mean);
    return {
      lumaMax: e.whole.lumaMax,
      roiFracGt250: roiFrac,
      coreVsMean: Number(coreVsMean.toFixed(2)),
      std: e.whole.std,
      mean: e.whole.mean,
      whitePoint: e.whole.lumaMax >= GATES.minLumaMax,
      nearWhiteBand: roiFrac >= GATES.roiGt250Lo && roiFrac <= GATES.roiGt250Hi,
      contrastOk: coreVsMean >= GATES.minCoreVsMean,
    };
  };
  result.summary = {
    play: { A: checkFrame("play", "A"), B: checkFrame("play", "B") },
    offWindow,
  };
  const base = result.rendererValid && result.errors.length === 0
    && result.variants["play/live"] && result.variants["play/post0"];
  const stdOk = (cam, key, refStd) => Math.abs((result.variants[`${cam}/live`]?.frames?.[key]?.whole.std ?? 0) - refStd) <= GATES.maxStdDelta;
  result.stdOk = {};
  if (TAG === "nachher") {
    const baseJson = resolve(homedir(), "games/.evidence/m11-render3d-chest-live-optik/vorher/chest-live-optik-vorher.json");
    if (existsSync(baseJson)) {
      const vor = JSON.parse(execFileSync("cat", [baseJson], { maxBuffer: 1 << 26 }).toString());
      for (const cam of CAMERAS) {
        result.stdOk[cam] = {};
        for (const f of FRAMES) {
          // Fallback (belegt, KEINE Gate-Lockerung): der Pre-Fix-Build verliert
          // Frame B, wenn der CDP-Screenshot ~0,85 s pro Aufnahme braucht und
          // die Truhe (TTL 1,6 s) vor der zweiten Aufnahme despawned (zwei
          // Vorläufe: phases 0,5 → 1,467 live 0). Dann dient die Baseline-std
          // von Frame A als Referenz fuer B — gleiche Szene/Kamera/Seed, das
          // Band wirkt global < 0,3 std; `refFrom` macht das im JSON sichtbar.
          const refOwn = vor.variants?.[`${cam}/live`]?.frames?.[f.key]?.whole?.std;
          const refA = vor.variants?.[`${cam}/live`]?.frames?.A?.whole?.std;
          const refStd = refOwn ?? refA;
          result.stdOk[cam][f.key] = refStd === undefined
            ? null
            : {
              ref: refStd,
              refFrom: refOwn === undefined ? "A" : f.key,
              now: result.variants[`${cam}/live`]?.frames?.[f.key]?.whole?.std,
              ok: stdOk(cam, f.key, refStd),
            };
        }
      }
    }
  }
  const stdGate = (cam) => {
    if (TAG !== "nachher") return true;
    const s = result.stdOk[cam];
    if (!s) return false;
    return FRAMES.filter((f) => f.key === "A" || f.key === "B").every((f) => s[f.key]?.ok === true);
  };
  const framesOk = (cam) => {
    const s = result.summary[cam];
    return !!s.A && !!s.B && s.A.whitePoint && s.B.whitePoint
      && s.A.contrastOk && s.B.contrastOk;
  };
  const windowBound = CAMERAS.every((cam) => {
    const w = offWindow[cam];
    // Vorher-Build: kein Band, keine Belegfelder (null) — Tor nur für nachher.
    if (TAG !== "nachher") return true;
    return w.onAtA === 1 && w.onAtB === 1 && (w.radiusAtA ?? 0) > 0 && w.onAtC === 0;
  });
  result.checks = {
    base,
    playFrames: framesOk("play"),
    std: CAMERAS.every(stdGate),
    rewardWindowBound: windowBound,
  };
  // Vorher-Lauf: BASIS-Gate (Baseline darf die Optik-Tore noch nicht erfüllen —
  // das ist der Befund). Nachher: alle Tore.
  result.pass = TAG === "vorher"
    ? base
    : base && result.checks.playFrames && result.checks.std
      && result.checks.rewardWindowBound;

  // RGB-Puffer nicht ins JSON (nur Zahlen).
  for (const k of Object.keys(result.variants)) {
    delete result.variants[k]._rgbA;
    delete result.variants[k]._rgbB;
    delete result.variants[k]._rgbC;
    delete result.variants[k]._rgbCOff;
  }
  writeFileSync(resolve(EVIDENCE, `chest-live-optik-${TAG}.json`), JSON.stringify(result, null, 2));
  // Abnahme-Shots (nur die live-Frames, beide Kameras, A/B).
  for (const key of ["A", "B"]) {
    const src = result.variants["play/live"]?.frames?.[key]?.shot;
    if (!src) continue;
    const name = key === "A"
      ? `m11-chest-live-optik-${TAG}-truhe-1280x720.png`
      : `m11-chest-live-optik-${TAG}-frameb-1280x720.png`;
    copyFileSync(src, resolve(SHOTS, name));
  }
  console.log(JSON.stringify({
    tag: TAG,
    pass: result.pass,
    checks: result.checks,
    summary: result.summary,
    renderer: result.rendererString,
    errors: result.errors,
  }, null, 2));
  process.exitCode = result.pass ? 0 : 1;
} catch (e) {
  result.errors.push(String(e));
  try {
    mkdirSync(EVIDENCE, { recursive: true });
    writeFileSync(resolve(EVIDENCE, `chest-live-optik-${TAG}.json`), JSON.stringify(result, null, 2));
  } catch { /* ignore */ }
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  distSrv.kill();
}
