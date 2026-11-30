#!/usr/bin/env node
/**
 * m11-hero-gameentry-probe.mjs — Lane m11-render3d-hero-gameentry-bind (K3).
 *
 * Belegt den Hero im ECHTEN Game-Entry (src/render3d/index.html?sim=bind —
 * createRenderer mit SimBindSource, Seed 90210; KEIN Probe-Entry):
 *  - kamera.hero().rendered === true je Held (vorher: Stub false),
 *  - Bildhöhe-Frac im Band 8-10 % für Kael UND Mira (Kalibration K1:
 *    frac ≈ h·1.52/dist → 1.4 m @ dist 25 ≈ 8.5 %, 1.35 m ≈ 8.2 %),
 *  - Nacht-Shots (Kontaktbogen) für die art-director-Abnahme (≥ 4/5,
 *    "Held klar lesbar, nicht überstrahlt"),
 *  - 0 JS-Fehler, entmaskierter Renderer-String (Pflicht, Argus 28.11.).
 *
 * KEINE FPS-/Zeit-Messung → ohne flock (Regel Parallel-Lane). Muster:
 * scripts/m11-render3d-hero-probe.mjs (vite dev + Route-Interception Kael-
 * Sheet) + scripts/m11-render3d-scene-probe.mjs (Game-Entry-Beleg, JSON).
 *
 * Aufruf: node scripts/m11-hero-gameentry-probe.mjs [--label after]
 *   [--out ~/games/.evidence/m11-render3d-hero-gameentry-bind] [--shots shots/abnahme]
 * Ergebnis: <out>/hero-gameentry-<label>.json + hero-gameentry-<label>-{kael,mira}.png
 *           (+ Kontaktbogen PNG; bei --label after zusätzlich shots/abnahme/m11-hero-gameentry-*.png)
 */
import { createServer } from "vite";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "after");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-hero-gameentry-bind")));
const SHOTS = arg("shots", null);
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const HOME = homedir();

/** Kael-SSOT liegt außerhalb des Repos (Beleg, K2-Doku hero.ts-Header) — per
 *  Route serviert; Mira kommt aus public/v2/figures (Build-Bestand). */
const KAEL_SHEET = join(HOME, "games/.evidence/m11-kael-figures/m11-kael-figures-retouch-albedo.png");
if (!existsSync(KAEL_SHEET)) {
  console.error(`FEHLER: Kael-Sheet fehlt: ${KAEL_SHEET}`);
  process.exit(1);
}

const log = (m) => console.log(`[m11-hero-gameentry-probe] ${m}`);

/** Band aus dem Briefing (Grafik-Todo 0.2): 8-10 % Bildhöhe @ Game-Kamera. */
const BAND = { min: 0.08, max: 0.10 };

const result = {
  script: "scripts/m11-hero-gameentry-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  viewport: `${VW}x${VH}`,
  entryPath: "src/render3d/index.html?sim=bind (ECHTER Game-Entry, createRenderer, SimBindSource Seed 90210)",
  band: BAND,
  rendererString: null,
  rendererValid: false,
  errors: [],
  heroes: {},
  pass: false,
};

const server = await createServer({
  root: process.cwd(),
  server: { port: 0, strictPort: false, host: "127.0.0.1" },
  logLevel: "silent",
});
await server.listen();
const port = server.config.server.port ?? server.httpServer?.address()?.port;
log(`vite dev auf 127.0.0.1:${port}`);

const browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });

try {
  mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
  await ctx.route("**/hero-sheets/kael.png", (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: readFileSync(KAEL_SHEET) }),
  );
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  // Bekannter FREMD-Fehler (Lane m11-render3d-props-matband, materials.ts/
  // lights.ts Laternen-Patch: `vWorld` in Prop-Shader nicht deklariert) —
  // existiert bereits auf b7fb3e0c (Merge-Basis) UND in diesem Lauf auf dem
  // Stub-Äquivalent; meine Änderungen (hero.ts/main.ts) fassen keine Shader an.
  // Er wird getrennt gezählt (Beleg + teamchat-Meldung), PASS zählt nur NEUE Fehler.
  const isForeignShaderError = (t) =>
    /THREE\.WebGLProgram/.test(t) && /vWorld.*undeclared|undeclared identifier/.test(t);

  await page.goto(`http://127.0.0.1:${port}/src/render3d/index.html?sim=bind&res=host`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid =
    result.rendererString !== "unknown" &&
    !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));

  const heroReady = await page.evaluate(() => window.__lf3d.kamera.heroReady);
  result.heroLoad = heroReady;

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  const paths = [OUT];
  if (LABEL === "after" && SHOTS) paths.push(resolve(SHOTS));

  for (const id of ["kael", "mira"]) {
    const set = await page.evaluate((hid) => window.__lf3d.kamera.setHero(hid), id);
    await settle();
    const hero = await page.evaluate(() => {
      const k = window.__lf3d.kamera;
      return { hero: k.hero(), spec: k.spec(), heroId: k.heroId(), load: window.__lf3d.kamera.heroReady };
    });
    const files = [];
    for (const dir of paths) {
      mkdirSync(dir, { recursive: true });
      const p = join(dir, `m11-hero-gameentry-${LABEL}-${id}.png`);
      await page.screenshot({ path: p });
      files.push(p);
    }
    result.heroes[id] = {
      setHeroOk: set === id,
      rendered: hero.hero.rendered,
      hookId: hero.hero.id,
      heroId: hero.heroId,
      heightM: hero.hero.heightM,
      heightFrac: hero.hero.heightFrac,
      heightFracPct: hero.hero.heightFrac == null ? null : Math.round(hero.hero.heightFrac * 10000) / 100,
      distM: hero.spec.distM,
      camName: hero.spec.camName,
      shots: files,
      inBand: hero.hero.heightFrac != null &&
        hero.hero.heightFrac >= BAND.min && hero.hero.heightFrac <= BAND.max,
    };
  }

  // Kontaktbogen (KAEL- UND MIRA-Shot übereinander, 2× nearest) — Sicht-Beleg
  // für die art-director-Abnahme ("Held klar lesbar, nicht überstrahlt").
  const sheetPngs = [result.heroes.kael.shots[0], result.heroes.mira.shots[0]]
    .map((p) => readFileSync(p).toString("base64"));
  const CONTACT_FN = `
    async (items) => {
      const imgs = [];
      for (const b64 of items) {
        const img = new Image();
        img.src = "data:image/png;base64," + b64;
        await img.decode();
        imgs.push(img);
      }
      const w = imgs[0].width, h = imgs.reduce((a, i) => a + i.height, 0);
      const cv = document.createElement("canvas");
      cv.width = w * 2; cv.height = h * 2;
      const c2 = cv.getContext("2d");
      c2.imageSmoothingEnabled = false;
      let y = 0;
      for (const img of imgs) { c2.drawImage(img, 0, y * 2, img.width * 2, img.height * 2); y += img.height; }
      return cv.toDataURL("image/png").split(",")[1];
    }
  `;
  const contactB64 = await page.evaluate(`(${CONTACT_FN})(${JSON.stringify(sheetPngs)})`);
  const contactFiles = [];
  for (const dir of paths) {
    const p = join(dir, `m11-hero-gameentry-${LABEL}-kontaktbogen.png`);
    writeFileSync(p, Buffer.from(contactB64, "base64"));
    contactFiles.push(p);
  }
  result.contactSheet = contactFiles;

  // Verbindliche Auswertung (einmal, Akzeptanzgrenze vor der Messung fixiert).
  result.foreignShaderErrors = result.errors.filter(isForeignShaderError);
  result.newErrors = result.errors.filter((e) => !isForeignShaderError(e));
  result.pass =
    result.rendererValid &&
    result.newErrors.length === 0 &&
    ["kael", "mira"].every((id) => {
      const h = result.heroes[id];
      return h && h.setHeroOk && h.rendered === true && h.inBand;
    });

  writeFileSync(join(OUT, `hero-gameentry-${LABEL}.json`), JSON.stringify(result, null, 2));
  log(`JSON: ${join(OUT, `hero-gameentry-${LABEL}.json`)}`);
  for (const id of ["kael", "mira"]) {
    const h = result.heroes[id];
    log(`${id}: rendered=${h.rendered} heightFrac=${h.heightFracPct}% inBand=${h.inBand} shots=${h.shots.length}`);
  }
  log(`renderer="${result.rendererString}" errors=${result.errors.length} (fremd ${result.foreignShaderErrors.length}, neu ${result.newErrors.length}) PASS=${result.pass}`);
} finally {
  await browser.close();
  await server.close().catch(() => { /* Server-Shutdown darf nie hängen */ });
}

if (!result.pass) {
  console.error("[m11-hero-gameentry-probe] FAIL — siehe JSON");
  process.exit(1);
}
