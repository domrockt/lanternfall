/**
 * m11-sight-hidehero-probe.mjs — Lane m11-render3d-sight-hidehero (K1/K3).
 *
 * Bedarf (requests.md, aus Lane m11-render3d-wisp-ruinen-anker K4/Offener
 * Punkt 1): Der sight-lookat-Hook framet das Ziel-Prop korrekt, aber der Held
 * (Billboard am Sicht-Anker) verdeckt den Ankerpunkt im Closeup — AD-FAIL 2/5
 * auf dem Kontaktbogen "Prop + Effekt".
 *
 * EINGEFRORENE Probe (Supervisor-Steuerung 2026-11-30): Seed fix (Mock-Entry),
 * EIN Frame je Anker, roher Messwert, kein Route-Mocking, keine Bildvergleiche.
 *
 * Setup (deterministisch):
 *   Mock-Entry ?res=host&mock=1, sight.setPose(AnkerX, AnkerZ − 1) — Held 1 m
 *   kameraseitig am Sicht-Anker (Muster Nahband-Pose der sight-lookat-Lane),
 *   closeup + sight.setLookAt(Rezept) → Kamera framet das Prop (Anker ≈ Mitte).
 *
 * MESSWERT (gepinnt): Held-Überdeckung des Anker-Fensters in % —
 *   Held-Quad     = Quadrat mit Seite s = heightFrac × 720 px (HeroBillboard
 *                   ist ein 1×1-Quad, uniform mit heightM skaliert → quadratisch;
 *                   heightFrac aus dem kamera.hero()-Hook = |head−feet|/2 NDC),
 *                   zentriert im Frame (Held x = Anker x = Kamera x; Look-at
 *                   zielt auf die Prop-Mitte ≈ Held-Mitte).
 *   Anker-Fenster = zentral 512×288 px (40 % × 40 % von 1280×720).
 *   heroCoverPct  = Fläche(Quad ∩ Fenster) / Fläche(Fenster) × 100.
 *   Vorher (K1): Messwert dokumentiert den verdeckenden Held (Erwartung > 20 %).
 *   Nachher (--hide 1, K3): sight.setHideHero(true) → Held im closeup-Frame
 *   unsichtbar → heroCoverPct = 0; zusätzlich removedPct = Pixel-Differenz
 *   |hide OFF − hide ON| im Fenster (zwei aufeinanderfolgende Frames desselben
 *   Pages — Laterne/Glow/Terrain identisch, nur Sprite+Schatten verschwinden;
 *   Beleg "Option wirkt").
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-sight-hidehero/ (kein Deliverable);
 * Abnahme-Bilder zusätzlich nach shots/abnahme/ (--shots).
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

const LABEL = arg("label", "vorher");
const HIDE = arg("hide", "0") === "1";
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-sight-hidehero")));
const SHOTS = arg("shots", null);
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNTE Definitionen (s. Header) --------------------------------
const PINNED = {
  window: { w: Math.round(VW * 0.4), h: Math.round(VH * 0.4), note: "zentral 40%x40% (512x288)" },
  // Rezept-Mapping je Ruinen-TypeId (Quelle: PROP_GLB_BINDINGS in
  // src/render3d/propsGltf.ts — ruin_statue → ruinen-statue usw.), gepinnt,
  // damit sight.setLookAt das Ziel-Prop auflöst (TypeIds selbst sind KEINE
  // Rezept-Namen — genau der Framing-Fehler der Vorher-Lane).
  ruinRecipes: {
    ruin_statue: "ruinen-statue",
    ruin_well: "ruinen-brunnen",
    ruin_stairs: "ruinen-treppe",
    ruin_fallen_arch: "ruinen-bogen-gestuerzt",
  },
  anchor: {
    // Cluster-Zentrum-Distanzen SEED-FIX und BITGLEICH zur Vorher-Lane
    // (m11-wisp-ruinen-anker K3-Probe, wisp-ruinen-anker-after.json:
    // ruin_well 0.355 / ruin_statue 0.481 / ruin_fallen_arch 0.418 /
    // ruin_stairs 0.338 — die Lane-Doku rundet auf "0,34–0,48 m"). Gate =
    // Bitgleichheit ±0.001 m → das Band bleibt unverändert.
    centerDistRefM: {
      ruin_well: 0.355,
      ruin_statue: 0.481,
      ruin_fallen_arch: 0.418,
      ruin_stairs: 0.338,
    },
    centerDistTolM: 0.001,
  },
  limits: {
    vorherHeroCoverMinPct: 20, // Vorher: Held verdeckt das Fenster messbar
    removedMinPct: 1.0, // K3: Option entfernt sichtbar Held-Pixel
  },
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

/** Rein (gepinnt): Überlappung des Held-Quads (Seite s, zentriert) mit dem
 *  Anker-Fenster (w×h, zentriert) in % der Fensterfläche. Quad und Fenster
 *  sind MITTELPUNKTSGLEICH → Überlappung = min(s,w) × min(s,h). */
function heroCoverPct(heightFrac, winW, winH, vh) {
  const s = heightFrac * vh;
  const ow = Math.min(s, winW);
  const oh = Math.min(s, winH);
  return Math.round((100 * (ow * oh)) / (winW * winH) * 100) / 100;
}

const result = {
  script: "scripts/m11-sight-hidehero-probe.mjs",
  label: LABEL,
  hideHero: HIDE,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&mock=1 (Seed fix, deterministisch, EIN Frame je Anker)",
  pinned: PINNED,
  shots: {},
  anchors: [],
  errors: [],
  rendererString: null,
  rendererValid: false,
  pass: false,
  gateResults: null,
};

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  try {
    const { readdirSync } = require("node:fs");
    return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null;
  } catch {
    return null;
  }
}
// Ruinen-Rezepte ergänzt (Prop im Closeup als echtes GLB erkennbar — AD-Muss),
// Rest wie m11-wisp-ruinen-anker-probe.mjs.
const GLB_NAMES = [
  "moor-mooskiesel", "moor-leuchtpilz", "moor-mooskissen", "ruinen-grab",
  "moor-baum-totholz", "moor-laternenpfahl", "ruinen-torbogen", "ruinen-obelisk", "ruinen-set-steine",
  "ruinen-statue", "ruinen-brunnen", "ruinen-treppe", "ruinen-bogen-gestuerzt",
];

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
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  result.glbJobs = Object.fromEntries(GLB_NAMES.map((n) => [n, glbJobDir(n)]));
  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = result.glbJobs[name];
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  // Hero-Hook lebt im kamera-Namespace (main.ts): kamera.hero()/heroReady.
  await page.waitForFunction(() => window.__lf3d?.kamera?.heroReady, { timeout: 20000 });

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  async function shot(file) {
    const p = resolve(OUT, file);
    await page.screenshot({ path: p });
    return p;
  }

  // ---------- Anker + Cluster-Band (rein beobachtend über den Beleg-Hook) -----
  const mapping = await page.evaluate(() => {
    const layer = window.__lf3dDetails;
    if (!layer || !layer.wisps || !layer.ruinAnchors) return null;
    const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    return layer.ruinAnchors.map((an) => {
      const bound = layer.wisps.filter((w) => d2(w, an) <= 1.0 ** 2);
      const cx = bound.reduce((s, w) => s + w.x, 0) / Math.max(1, bound.length);
      const cy = bound.reduce((s, w) => s + w.y, 0) / Math.max(1, bound.length);
      return {
        typeId: an.typeId, anchor: { x: an.x, y: an.y },
        boundCount: bound.length,
        centerDistM: Math.round(Math.sqrt(d2({ x: cx, y: cy }, an)) * 1000) / 1000,
      };
    });
  });
  if (!mapping) {
    result.errors.push("Beleg-Hook __lf3dDetails.wisps/.ruinAnchors fehlt — dist ist alt? Erst 'npm run build'.");
  }
  result.anchorClusterMapping = mapping ?? [];

  // ---------- EIN Closeup-Frame je Ruinen-Anker, Held am Sicht-Anker ----------
  const anchors = mapping ?? [];
  const nahFrames = [];
  for (const an of anchors) {
    const recipe = PINNED.ruinRecipes[an.typeId];
    await page.evaluate((res) => {
      window.__lf3d.setResolution(res[0], res[1]);
      window.__lf3d.sight.setCamera("closeup");
      const t = window.__lf3d.sight.setLookAt(res[2]);
      // Held AM LOOK-AT-ZIEL (dieselbe Quelle wie die Kamera — samples; die
      // ruinAnchors-Koordinaten der details-Layer weichen davon ab), 1 m
      // kameraseitig: der Spieler steht beim Prop, sein Billboard hängt am
      // Sicht-Anker und verdeckt den Ankerpunkt (dokumentiertes Fehlszenario).
      window.__lf3d.sight.setPose(t ? t.x : res[3], (t ? t.z : res[4]) - 1);
      window.__lf3d.sight.setHideHero?.(res[5]);
      return t ? t.name : null;
    }, [VW, VH, recipe, an.anchor.x, an.anchor.y, HIDE]);
    const lookAtResolved = await page.evaluate(() => window.__lf3d.sight.lookAt()?.name ?? null);
    await settle(90);
    const heroInfo = await page.evaluate(() => {
      const h = window.__lf3d.kamera.hero();
      return { rendered: h.rendered, id: h.id, heightM: h.heightM, heightFrac: h.heightFrac, visible: h.visible };
    });

    // EIN Belegframe (der aktuelle hide-Zustand).
    const fA = await shot(`sight-hidehero-${LABEL}-${an.typeId}-beleg.png`);

    // removedPct (nur K3): hide umschalten, zweiter Frame — dieselbe Kamera,
    // dieselbe Laterne; Differenz = entfernte Held-Sprite/Schatten-Pixel.
    let removed = null;
    if (HIDE) {
      await page.evaluate(() => {
        window.__lf3d.sight.setHideHero(false);
      });
      await settle(5);
      const fD = await shot(`sight-hidehero-${LABEL}-${an.typeId}-default.png`);
      removed = await page.evaluate(async (args) => {
        const load = (src) => new Promise((r2) => { const i = new Image(); i.src = src; i.decode().then(() => r2(i)); });
        const [ia, ib] = await Promise.all([load(args.a), load(args.b)]);
        const cv = document.createElement("canvas"); cv.width = ia.width; cv.height = ia.height;
        const ctx = cv.getContext("2d");
        ctx.drawImage(ia, 0, 0); const da = ctx.getImageData(0, 0, cv.width, cv.height).data;
        ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(ib, 0, 0); const db = ctx.getImageData(0, 0, cv.width, cv.height).data;
        const wx0 = Math.round((cv.width - args.ww) / 2), wy0 = Math.round((cv.height - args.wh) / 2);
        let win = 0, winTot = 0;
        for (let y = wy0; y < wy0 + args.wh; y++) for (let x = wx0; x < wx0 + args.ww; x++) {
          const i = (y * cv.width + x) * 4; winTot++;
          const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
          if (d >= 16) win++;
        }
        return Math.round(100 * win / winTot * 100) / 100;
      }, {
        a: `data:image/png;base64,${readFileSync(fA).toString("base64")}`,
        b: `data:image/png;base64,${readFileSync(fD).toString("base64")}`,
        ww: PINNED.window.w, wh: PINNED.window.h,
      });
      await page.evaluate(() => { window.__lf3d.sight.setHideHero(true); });
      await settle(5);
    }

    result.anchors.push({
      typeId: an.typeId, recipe,
      lookAtResolved,
      hero: heroInfo,
      centerDistM: an.centerDistM,
      heroCoverPct: heroInfo.rendered && heroInfo.visible !== false
        ? heroCoverPct(heroInfo.heightFrac, PINNED.window.w, PINNED.window.h, VH)
        : 0,
      removedPct: removed,
      shot: fA,
    });
    nahFrames.push({ typeId: an.typeId, file: fA });

    // Abnahme-Bilder (git): Belegframe + 3x nearest-Zoom des Anker-Fensters.
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      const zoomCrop = { x: Math.round(VW * 0.25), y: Math.round(VH * 0.1), width: 640, height: 432 };
      const zoomPath = resolve(OUT, `sight-hidehero-${LABEL}-${an.typeId}-zoom.png`);
      await page.screenshot({ path: zoomPath, clip: zoomCrop });
      const up = await page.evaluate(async (args) => {
        const img = new Image();
        img.src = args.dataUrl;
        await img.decode();
        const cv = document.createElement("canvas");
        cv.width = img.width * 3; cv.height = img.height * 3;
        const ctx = cv.getContext("2d");
        ctx.imageSmoothingEnabled = false; // nearest
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        return cv.toDataURL("image/png");
      }, { dataUrl: `data:image/png;base64,${readFileSync(zoomPath).toString("base64")}` });
      writeFileSync(zoomPath, Buffer.from(up.split(",")[1], "base64"));
      const nahAbnahme = resolve(SHOTS, `m11-sight-hidehero-${LABEL}-${an.typeId}.png`);
      writeFileSync(nahAbnahme, readFileSync(fA));
      const zoomAbnahme = resolve(SHOTS, `m11-sight-hidehero-${LABEL}-${an.typeId}-zoom.png`);
      writeFileSync(zoomAbnahme, readFileSync(zoomPath));
      result.shots[an.typeId] = [nahAbnahme, zoomAbnahme];
    }
  }

  // ---------- 2x2-Kontaktbogen (Abnahme, nearest) ------------------------------
  if (SHOTS && nahFrames.length === 4) {
    const sheet = await page.evaluate(async (args) => {
      const load = (src) => new Promise((r2) => {
        const img = new Image(); img.src = src; img.decode().then(() => r2(img));
      });
      const imgs = await Promise.all(args.files.map(load));
      const cv = document.createElement("canvas");
      cv.width = 1280; cv.height = 720;
      const ctx = cv.getContext("2d");
      ctx.imageSmoothingEnabled = false; // nearest
      imgs.forEach((img, i) => {
        ctx.drawImage(img, 0, 0, img.width, img.height, (i % 2) * 640, Math.floor(i / 2) * 360, 640, 360);
      });
      return cv.toDataURL("image/png");
    }, { files: nahFrames.map((f) => `data:image/png;base64,${readFileSync(f.file).toString("base64")}`) });
    const sheetPath = resolve(SHOTS, `m11-sight-hidehero-${LABEL}-kontaktbogen.png`);
    writeFileSync(sheetPath, Buffer.from(sheet.split(",")[1], "base64"));
    result.shots.kontaktbogen = [sheetPath];
  }

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    status: document.getElementById("lf3d-status")?.textContent ?? null,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !PINNED.rendererMustNotMatch.test(String(info.rendererString));
  result.statusText = info.status;
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);

  // ---------- Gate ------------------------------------------------------------
  const L = PINNED.limits;
  const bandOk = (m) => {
    const ref = PINNED.anchor.centerDistRefM[m.typeId];
    return ref !== undefined && Math.abs(m.centerDistM - ref) <= PINNED.anchor.centerDistTolM;
  };
  const checks = [
    {
      check: "lookat-resolved",
      pass: result.anchors.length > 0 && result.anchors.every((a) => a.lookAtResolved === a.recipe),
      detail: result.anchors.map((a) => `${a.typeId}:${a.lookAtResolved ?? "null"}`).join("; "),
    },
    {
      check: "anchor-cluster-band",
      pass: result.anchors.length > 0 && result.anchors.every(bandOk),
      detail: result.anchors.map((a) => `${a.typeId}:${a.centerDistM}m`).join("; "),
    },
    HIDE
      ? {
        check: "hero-cover-nachher",
        pass: result.anchors.length > 0 && result.anchors.every((a) => a.heroCoverPct === 0),
        detail: result.anchors.map((a) => `${a.typeId}:${a.heroCoverPct}%`).join("; "),
      }
      : {
        check: "hero-cover-vorher",
        pass: result.anchors.length > 0 && result.anchors.every((a) => a.heroCoverPct >= L.vorherHeroCoverMinPct),
        detail: result.anchors.map((a) => `${a.typeId}:${a.heroCoverPct}%`).join("; "),
      },
    ...(HIDE ? [{
      check: "option-removed-pixels",
      pass: result.anchors.length > 0 && result.anchors.every((a) => (a.removedPct ?? 0) > L.removedMinPct),
      detail: result.anchors.map((a) => `${a.typeId}:-${a.removedPct}%`).join("; "),
    }] : []),
    { check: "renderer-valid", pass: result.rendererValid, detail: String(result.rendererString) },
  ];
  result.gateResults = checks;
  if (checks.some((x) => !x.pass)) result.errors.push(`sight-hidehero-${LABEL}-Gate FAIL`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && result.anchors.length > 0;
writeFileSync(resolve(OUT, `sight-hidehero-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  hideHero: HIDE,
  pass: result.pass,
  anchors: result.anchors.map((a) => ({
    typeId: a.typeId, lookAtResolved: a.lookAtResolved, hero: a.hero,
    centerDistM: a.centerDistM, heroCoverPct: a.heroCoverPct, removedPct: a.removedPct,
  })),
  gateResults: result.gateResults,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
