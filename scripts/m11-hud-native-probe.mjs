/**
 * m11-hud-native-probe.mjs — Lane m11-render3d-hud-native-skalierung (K1 Ist-Messung).
 *
 * Misst die HUD-Zonen im NATIVEN v2-Frame (2560x1600, ?res=native = Gerät-Standard
 * Redmi Pad) gegen die 1280-Referenz der hud-gesamt-abnahme (1280x720, e375f59a).
 * Je Zustand (run-frueh / boss-aktiv / levelup, echte Quellen wie in
 * m11-hud-gesamt-probe) werden px UND % der Framebreite/-höhe gemessen:
 * Boss-Leiste, Boss-Platte, Kern-HUD-Zonen (hud-core-Anker), Evo-Hint,
 * Level-up-Panel (Overlay-VM via __lf3d.hud.levelup()).
 *
 * Akzeptanzband (VOR der Messung festgelegt, abgeleitet aus der Dom-Band-Regel
 * „Bosse >= 15 % Bildhöhe" für Figuren — proportionales Gegenstück für das HUD:
 * dieselbe 15 %-Schwelle, auf die Framebreite gemappt, weil HUD-Zonen horizontal
 * verankert sind):
 * - BAND-1 Boss-Leisten-Breite >= 15 % der Framebreite (1280-Referenz-Ist 18,4 %).
 * - BAND-2 Proportions-Konsistenz: native-% ≈ Referenz-% je Zone (± 2 pp) —
 *   Elemente, die auf 640er-Basis fix sind, sind im 2560-Frame sonst halb so groß.
 * - 0 fraktionale Kanten (auditHudOps), 0 JS-Fehler, gültiger Renderer-String.
 *
 * Belege: ~/games/.evidence/m11-render3d-hud-native-skalierung/ (JSON + Shots).
 * Aufruf: node scripts/m11-hud-native-probe.mjs  (erst npm run build; kein flock —
 * Screenshots sind lastunabhängig).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-hud-native-skalierung");

const FORMATS = [
  { name: "2560x1600-native", vw: 2560, vh: 1600, resW: 2560, resH: 1600, native: true },
  { name: "1280x720-ref", vw: 1280, vh: 720, resW: 1280, resH: 720, native: false },
];

/** Akzeptanzband (oben dokumentiert). */
const BOSS_BAR_MIN_PCT = 15.0;
const PROP_TOL_PP = 2.0;

const result = {
  script: "scripts/m11-hud-native-probe.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  band: { bossBarMinPct: BOSS_BAR_MIN_PCT, propTolPp: PROP_TOL_PP },
  errors: [],
  formats: {},
  vergleich: null,
  pass: false,
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const distPort = 6140 + Math.floor(Math.random() * 20);
const distSrv = spawn("python3", ["-m", "http.server", String(distPort),
  "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const distBase = `http://127.0.0.1:${distPort}`;

async function waitDistReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${distBase}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Build-Server nicht bereit");
}

const vitePort = 6100 + Math.floor(Math.random() * 40);
const viteLog = resolve(homedir(), "tmp", `m11-hud-native-vite-${vitePort}.log`);
const vite = spawn("npx", ["vite", "--port", String(vitePort), "--strictPort",
  "--logLevel", "warn", "--host", "127.0.0.1"], {
  stdio: ["ignore", openSync(viteLog, "a"), openSync(viteLog, "a")],
});
const viteBase = `http://127.0.0.1:${vitePort}`;

async function waitViteReady() {
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`${viteBase}/src/render3d/hud.ts`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Vite-Dev-Server nicht bereit (Log: ${viteLog})`);
}

// --- In-Page: Zonen-Messung (px + % Frame) -----------------------------------

const PAGE_MAIN = async (viteOrigin, w, h) => {
  const hud = await import(`${viteOrigin}/src/render3d/hud.ts`);
  const core = await import(`${viteOrigin}/src/ui/hud-core.ts`);
  window.__probe = { hud, core };

  const GLYPH_H = 7;
  const GLYPH_ADVANCE = 6;

  const boxOf = (o) => {
    if (o.kind === "rect") return { x: o.x, y: o.y, w: o.w, h: o.h };
    if (o.kind === "icon") return { x: o.x, y: o.y, w: o.w, h: o.h };
    if (o.kind === "textScaled") {
      return { x: o.x, y: o.y, w: o.text.length * GLYPH_ADVANCE * o.scale, h: GLYPH_H * o.scale };
    }
    return { x: o.x, y: o.y, w: o.text.length * GLYPH_ADVANCE, h: GLYPH_H };
  };
  const pct = (b) => ({
    wPct: Math.round((b.w / w) * 1000) / 10,
    hPct: Math.round((b.h / h) * 1000) / 10,
  });

  /** Zonen (px + %) aus den GERENDERTEN Ops + hud-core-Ankern.
   * K2 (m11-render3d-hud-native-skalierung): ab dem Fix werden die Ops auf der
   * Inhaltsauflösung (floor(Backing/k), k = hudContentScaleStep) geplant und
   * ganzzahlig k-fach hochskaliert gerastert — die Messung rechnet die
   * Design-Boxen daher k-fach in Backing-px hoch (k = 1: bitgleich). */
  const measure = () => {
    const lf = window.__lf3d;
    if (!lf || !lf.hud) return { ok: false, reason: "kein __lf3d.hud" };
    const ops = lf.hud.ops();
    const k = hud.hudContentScaleStep(w, h);
    const dw = Math.floor(w / k);
    const dh = Math.floor(h / k);
    const audit = hud.auditHudOps(ops, dw, dh);
    const zones = core.hudAnchorBoxes(dw, dh, { iconCount: 12 });
    const g = core.bossBarGeometry(dw);

    // Boss-Leiste: gerenderte Bar-Op (Stroke, y = 44, w > 100 — Warte-Bedingung
    // der gesamt-Probe); Platte: rect y = 30 (BOSS_PLATE_Y).
    const barOp = ops.find((o) => o.kind === "rect" && o.y === 44 && o.w > 100);
    const plateOp = ops.find((o) => o.kind === "rect" && o.y === 30 && o.h === 12);
    // Level-up-Frame: erste solide Op NACH dem Dim (alpha 0.86) = Rahmen.
    const dimIdx = ops.findIndex((o) => o.kind === "rect" && Math.abs(o.alpha - 0.86) < 1e-9);
    const frameOp = dimIdx >= 0
      ? ops.slice(dimIdx + 1).find((o) => o.kind === "rect" && o.alpha === 1)
      : undefined;
    // Evo-Hint: Text-Ops in der Evo-Zone.
    const evoTexts = ops
      .filter((o) => (o.kind === "text" || o.kind === "textScaled"))
      .filter((o) => {
        const b = boxOf(o);
        const z = zones["evo-hint"];
        return z && b.x < z.x + z.w && z.x < b.x + b.w && b.y < z.y + z.h && z.y < b.y + b.h;
      })
      .map((o) => o.text);
    // Glyph-Höhe aus den Text-Ops (eine Pixelgröße, kein Mixel).
    const glyphScales = [...new Set(ops
      .filter((o) => o.kind === "text" || o.kind === "textScaled")
      .map((o) => (o.kind === "textScaled" ? o.scale : 1)))];

    /** Design-Box → Backing-px (k-fach hochskaliert, k = 1 bitgleich). */
    const scaleBox = (b) => k === 1 ? b : {
      x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k,
    };
    const zone = (name, b) => b ? { name, px: scaleBox(b), contentScale: k, ...pct(scaleBox(b)) } : { name, px: null };
    const levelupVm = typeof lf.hud.levelup === "function" ? lf.hud.levelup() : null;

    return {
      ok: true,
      contentScale: k,
      contentRes: `${dw}x${dh}`,
      opsCount: ops.length,
      auditLen: audit.length,
      audit: audit.slice(0, 5),
      glyphScales,
      zonen: [
        zone("boss-bar", barOp ? boxOf(barOp) : null),
        zone("boss-plate", plateOp ? boxOf(plateOp) : null),
        zone("level", zones.level),
        zone("timer", zones.timer),
        zone("kills", zones.kills),
        zone("xp", zones.xp),
        zone("hp", zones.hp),
        zone("icons", zones.icons),
        zone("evo-hint", zones["evo-hint"]),
        zone("levelup-frame", frameOp ? boxOf(frameOp) : (levelupVm ? levelupVm.frame : null)),
      ],
      evoTexts,
      levelupOpen: levelupVm !== null,
    };
  };
  window.__measure = measure;
  return { ok: true };
};

const PAGE_FN_SRC = `(${PAGE_MAIN})`;

// --- Ablauf -------------------------------------------------------------------

let browser = null;
try {
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build'.");
    process.exit(1);
  }
  await Promise.all([waitDistReady(), waitViteReady()]);
  mkdirSync(EVIDENCE, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const fmt of FORMATS) {
    const context = await browser.newContext({
      viewport: { width: fmt.vw, height: fmt.vh },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`[${fmt.name}] pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
        result.errors.push(`[${fmt.name}] console: ${m.text()}`);
      }
    });
    await page.goto(`${distBase}/render3d/index.html?sim=bind`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 30000 },
    );
    await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), {
      w: fmt.resW, h: fmt.resH,
    });
    await page.evaluate(() => document.getElementById("lf3d-status")?.remove());
    if (!result.rendererString) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      const r = (result.rendererString || "").toLowerCase();
      result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe")
        && r !== "unknown" && r.length > 0;
    }

    await page.evaluate(`(${PAGE_FN_SRC})(${JSON.stringify(viteBase)}, ${fmt.resW}, ${fmt.resH})`);

    const shot = async (name) => {
      const p = resolve(EVIDENCE, `m11-hud-native-${name}-${fmt.name}.png`);
      await page.screenshot({ path: p });
      return p;
    };

    const states = {};

    // 1) run-frueh: Kern-HUD (+ Boss-Countdown).
    await shot("run-frueh");
    states["run-frueh"] = await page.evaluate(() => window.__measure());

    // 2) boss-aktiv: echte BossMirror-Quelle (Debug-Spawn, Muster gesamt-Probe).
    await page.waitForFunction(
      () => window.__lf3d?.bosses && window.__lf3d.bosses.ready() !== false,
      { timeout: 30000 },
    );
    await page.evaluate(() => window.__lf3d.bosses.spawn(0));
    await page.waitForFunction(() => {
      const ops = window.__lf3d?.hud?.ops() ?? [];
      return ops.some((o) => o.kind === "rect" && o.y === 44 && o.w > 100);
    }, { timeout: 15000, polling: 100 });
    await shot("boss-aktiv");
    states["boss-aktiv"] = await page.evaluate(() => window.__measure());

    // 3) levelup: echter Ereignisring (grantXp, Muster levelup-probe).
    await page.evaluate(() => window.__lf3d.grantXp(9));
    await page.waitForFunction(
      () => (window.__lf3d?.hud?.ops() ?? []).some((o) => o.kind === "textScaled"),
      { timeout: 10000, polling: 100 },
    );
    await shot("levelup");
    states["levelup"] = await page.evaluate(() => window.__measure());

    // Skalierungskette (analytisch, aus hud.ts): CSS-Stufe bei DPR 1 und
    // Geräte-px je Backing-px bei DPR 2 (Gerät-Realität Redmi Pad).
    const kette = await page.evaluate(({ vw, vh, resW, resH }) => {
      const h = window.__probe.hud;
      return {
        cssScaleDpr1: h.hudDisplaySize(vw, vh, resW, resH, 1).scale,
        devicePxPerBackingDpr2: h.hudDprStep(vw, vh, resW, resH, 2),
      };
    }, { vw: fmt.vw, vh: fmt.vh, resW: fmt.resW, resH: fmt.resH });

    result.formats[fmt.name] = {
      viewport: `${fmt.vw}x${fmt.vh}`,
      renderRes: `${fmt.resW}x${fmt.resH}`,
      native: fmt.native,
      kette,
      states,
    };
    await context.close();
  }

  await browser.close();
  browser = null;

  // --- Vergleich native vs. Referenz + Band-Bewertung -------------------------
  const nat = result.formats["2560x1600-native"];
  const ref = result.formats["1280x720-ref"];
  const zonePct = (fmt, state, name, key) => {
    const z = fmt?.states?.[state]?.zonen?.find((z) => z.name === name);
    return z?.px ? z[key] : null;
  };
  const vergleich = [];
  for (const state of ["run-frueh", "boss-aktiv", "levelup"]) {
    const names = nat.states[state]?.zonen?.filter((z) => z.px).map((z) => z.name) ?? [];
    for (const name of names) {
      for (const key of ["wPct", "hPct"]) {
        const nv = zonePct(nat, state, name, key);
        const rv = zonePct(ref, state, name, key);
        if (nv === null || rv === null) continue;
        vergleich.push({
          state, zone: name, metric: key,
          nativePct: nv, refPct: rv, diffPp: Math.round((nv - rv) * 10) / 10,
        });
      }
    }
  }
  const barNative = zonePct(nat, "boss-aktiv", "boss-bar", "wPct");
  const barRef = zonePct(ref, "boss-aktiv", "boss-bar", "wPct");
  result.vergleich = vergleich;
  result.befund = {
    bossBarNativePct: barNative,
    bossBarRefPct: barRef,
    band1BossBar: barNative !== null ? barNative >= BOSS_BAR_MIN_PCT : false,
    band2Proportion: vergleich.every((v) => Math.abs(v.diffPp) <= PROP_TOL_PP),
  };
  result.pass = result.rendererValid
    && result.errors.length === 0
    && Object.values(result.formats).every((f) =>
      Object.values(f.states).every((s) => s.ok && s.auditLen === 0))
    && result.befund.band1BossBar
    && result.befund.band2Proportion;

  writeFileSync(resolve(EVIDENCE, "hud-native-probe.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  result.errors.push(String(e));
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(resolve(EVIDENCE, "hud-native-probe.json"), JSON.stringify(result, null, 2));
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  distSrv.kill();
  vite.kill();
}
