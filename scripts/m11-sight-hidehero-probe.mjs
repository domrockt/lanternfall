/**
 * m11-sight-hidehero-probe.mjs — Lane m11-render3d-sight-hidehero (K1/K3).
 *
 * Bedarf (requests.md, aus Lane m11-render3d-wisp-ruinen-anker K4/Offener
 * Punkt 1): Der sight-lookat-Hook framet das Ziel-Prop korrekt, aber der Held
 * (Billboard am Sicht-Anker) verdeckt den Ankerpunkt in jedem Closeup —
 * AD-FAIL 2/5 auf dem Kontaktbogen "Prop + Effekt".
 *
 * Misst (GEPINNTE Definitionen, vor der Messung fixiert):
 *   Setup        = Mock-Entry (?res=host&mock=1, Seed fix 1234 — deterministisch),
 *                  sight.setPose(Anker) → Held am Sicht-Anker, closeup +
 *                  sight.setLookAt(Rezept) → Kamera framet Prop (Anker ≈ Bildmitte).
 *   Anker-Fenster= zentrales Fenster 512×288 px (40 % × 40 % von 1280×720).
 *   Held-Pixel   = Pixel mit max-Kanal-Delta ≥ 16 zwischen zwei Frames.
 *   heroCoverPct = |Frame(kael) − Frame(mira)| im Fenster — beide Frames haben
 *                  denselben Laterne-Glow/dieselbe Laterne (Position = Sim-
 *                  Spieler), Terrain + Wisp-Flicker heben sich bis auf
 *                  Flicker-Rauschen auf → Anteil der Fensterfläche, den das
 *                  Held-Billboard belegt (kael/mira-Sprites unterscheiden sich).
 *   footprintPct = |Frame(Held am Anker) − Frame(Held +40 m weg)| im Fenster —
 *                  Held-Fußabdruck inkl. Laternen-Glow-Delta (sekundär; die
 *                  Laterne folgt dem Sim-Spieler, daher größer als heroCover).
 *   Nachher (--hide 1, K3): sight.setHideHero(true) —
 *     heroCoverPct = |kael − mira| BEIDE mit hide → nur Wisp-Flicker-Rauschen
 *                    (Held unsichtbar) → verbindliche Grenze ≤ 1 % UND
 *                    < Vorher/3.
 *     removedPct   = |hide OFF − hide ON| im Fenster — Sprite+Schatten-Anteil,
 *                    den die Option entfernt (Laterne bleibt am Sim-Spieler).
 *                    > 1 % = "Option wirkt".
 *     bitgleich    = hide-OFF-Frame (K3) vs. Vorher-Frame (K1, gleicher Anker):
 *                    Differenz-Pixel im FENSTER (erwartet nur Flicker) +
 *                    __lf3d.hero().heightFrac bitgleich zu K1.
 *   Anker→Cluster: __lf3dDetails.ruinAnchors/.wisps — Cluster-Zentrum im
 *                  gemessenen Band [0.34, 0.48] m (Pin der wisp-ruinen-Lane).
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
const hasFlag = (name) => process.argv.includes(`--${name}`);

const LABEL = arg("label", "vorher");
const HIDE = arg("hide", "0") === "1";
const VORHER_JSON = arg("vorher", null);
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-sight-hidehero")));
const SHOTS = arg("shots", null);
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNTE Definitionen (s. Header) --------------------------------
const PINNED = {
  window: { w: Math.round(VW * 0.4), h: Math.round(VH * 0.4), note: "zentral 40%x40% (512x288)" },
  diff: { minChannelDelta: 16 },
  // Verbindliche Grenzen (VOR der Messung fixiert):
  limits: {
    vorherHeroCoverMinPct: 3.0, // Vorher: Held verdeckt messbar (K1-Gate)
    nachherHeroCoverMaxPct: 1.0, // Nachher: ~0 % (K3-Gate)
    nachherUnderVorherFactor: 3, // Nachher < Vorher/3
    removedMinPct: 1.0, // Option entfernt sichtbar Sprite-Anteil (K3-Gate)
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
  // Rezept-Mapping je Ruinen-TypeId (Quelle: PROP_GLB_BINDINGS in
  // src/render3d/propsGltf.ts — ruin_statue → ruinen-statue usw.), gepinnt,
  // damit sight.setLookAt das Ziel-Prop auflöst (TypeIds selbst sind KEINE
  // Rezept-Namen).
  ruinRecipes: {
    ruin_statue: "ruinen-statue",
    ruin_well: "ruinen-brunnen",
    ruin_stairs: "ruinen-treppe",
    ruin_fallen_arch: "ruinen-bogen-gestuerzt",
  },
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

// ---------- Differenz-Metrik im Browser --------------------------------------
const DIFF_FN_SRC = `
  (args) => new Promise((res) => {
    const load = (src) => new Promise((r2) => {
      const img = new Image(); img.src = src; img.decode().then(() => r2(img));
    });
    Promise.all([load(args.a), load(args.b)]).then(([ia, ib]) => {
      const cv = document.createElement("canvas");
      cv.width = ia.width; cv.height = ia.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(ia, 0, 0);
      const da = ctx.getImageData(0, 0, cv.width, cv.height).data;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(ib, 0, 0);
      const db = ctx.getImageData(0, 0, cv.width, cv.height).data;
      const w = cv.width, h = cv.height;
      const ww = args.ww ?? args.w, wh = args.wh ?? args.h;
      const wx0 = Math.round((w - ww) / 2), wy0 = Math.round((h - wh) / 2);
      const wx1 = wx0 + ww, wy1 = wy0 + wh;
      let win = 0, winTot = 0, tot = 0;
      const T = args.t;
      for (let y = 0; y < h; y++) {
        const inWin = y >= wy0 && y < wy1;
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i+1] - db[i+1]), Math.abs(da[i+2] - db[i+2]));
          if (d >= T) {
            tot++;
            if (inWin && x >= wx0 && x < wx1) win++;
          }
          if (inWin && x >= wx0 && x < wx1) winTot++;
        }
      }
      const pct = (n) => Math.round((100 * n / winTot) * 100) / 100;
      res({ winDiffPct: pct(win), fullDiffPct: Math.round((100 * tot / (w * h)) * 100) / 100,
        windowPx: winTot, diffWinPx: win });
    });
  })
`;

const result = {
  script: "scripts/m11-sight-hidehero-probe.mjs",
  label: LABEL,
  hideHero: HIDE,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&mock=1 (Seed fix 1234, deterministisch)",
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
// Ruinen-Rezepte Ergänzt (Prop im Closeup als echtes GLB erkennbar — AD-Muss),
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
  // Hero-Hook lebt im kamera-Namespace (main.ts): kamera.hero()/setHero()/heroReady.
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
  const mapping = await page.evaluate((pin) => {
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
  }, PINNED);
  if (!mapping) {
    result.errors.push("Beleg-Hook __lf3dDetails.wisps/.ruinAnchors fehlt — dist ist alt? Erst 'npm run build'.");
  }
  result.anchorClusterMapping = mapping ?? [];

  // ---------- Closeup je Ruinen-Anker, Held am Sicht-Anker --------------------
  const anchors = mapping ?? [];
  const abnahmePaths = SHOTS ? [SHOTS] : [];
  const nahFrames = [];
  for (const an of anchors) {
    const recipe = PINNED.ruinRecipes[an.typeId];
    await page.evaluate((res) => {
      window.__lf3d.setResolution(res[0], res[1]);
      window.__lf3d.sight.setCamera("closeup");
      // Held (Billboard) am Sicht-Anker: Mock-Spieler 1 m KAMERA-seitig des
      // Ankers (Muster Nahband-Pose der sight-lookat-Lane) — genau das
      // dokumentierte Fehlszenario: der Spieler steht beim Prop (Sim-seitig
      // nie AUF dem Prop), sein Billboard hängt zwischen Kamera und Anker
      // und verdeckt den Ankerpunkt. setPose AUF dem Anker würde den Held
      // INS Prop-Mesh setzen (verdeckt durch das Prop — falsches Szenario).
      window.__lf3d.sight.setPose(res[3], res[4] - 1);
      const t = window.__lf3d.sight.setLookAt(res[2]);
      window.__lf3d.sight.setHideHero?.(res[5]);
      window.__lf3d.kamera.setHero("kael");
      return t ? t.name : null;
    }, [VW, VH, recipe, an.anchor.x, an.anchor.y, HIDE]);
    const lookAtResolved = await page.evaluate(() => window.__lf3d.sight.lookAt()?.name ?? null);
    await settle(90);
    const heroInfo = await page.evaluate(() => {
      const h = window.__lf3d.kamera.hero();
      return { rendered: h.rendered, id: h.id, heightM: h.heightM, heightFrac: h.heightFrac };
    });

    // Frame A (kael, aktueller hide-Zustand) — der Belegframe.
    const fA = await shot(`sight-hidehero-${LABEL}-${an.typeId}-kael.png`);
    await page.evaluate(() => { window.__lf3d.kamera.setHero("mira"); });
    await settle(30);
    const fB = await shot(`sight-hidehero-${LABEL}-${an.typeId}-mira.png`);

    // Frame D: hide umschalten (K3: OFF-Referenz für removedPct + Bitgleichheit;
    // K1: Hide existiert dort noch nicht — D = Frame A).
    let fD = fA;
    if (HIDE) {
      await page.evaluate(() => {
        window.__lf3d.sight.setHideHero(false);
        window.__lf3d.kamera.setHero("kael");
      });
      await settle(30);
      fD = await shot(`sight-hidehero-${LABEL}-${an.typeId}-default.png`);
      // Hide wieder scharf schalten für die weiteren Anker.
      await page.evaluate(() => { window.__lf3d.sight.setHideHero(true); });
    }

    // Frame C (K1 sekundär): Held +40 m weg → Held-frei-Referenz (inkl.
    // Laternen-Glow-Delta, Laterne folgt dem Sim-Spieler).
    let footprint = null;
    if (!HIDE) {
      await page.evaluate((res) => {
        window.__lf3d.sight.setPose(res[0] + 40, res[1] + 40);
      }, [an.anchor.x, an.anchor.y]);
      await settle(30);
      const fC = await shot(`sight-hidehero-${LABEL}-${an.typeId}-heroweg.png`);
      footprint = await page.evaluate(`(${DIFF_FN_SRC})(${JSON.stringify({
        a: `data:image/png;base64,${readFileSync(fA).toString("base64")}`,
        b: `data:image/png;base64,${readFileSync(fC).toString("base64")}`,
        ...PINNED.window, t: PINNED.diff.minChannelDelta,
      })})`);
      await page.evaluate((res) => {
        window.__lf3d.sight.setPose(res[0], res[1]);
      }, [an.anchor.x, an.anchor.y]);
      await settle(30);
    }

    const cover = await page.evaluate(`(${DIFF_FN_SRC})(${JSON.stringify({
      a: `data:image/png;base64,${readFileSync(fA).toString("base64")}`,
      b: `data:image/png;base64,${readFileSync(fB).toString("base64")}`,
      ...PINNED.window, t: PINNED.diff.minChannelDelta,
    })})`);
    const removed = HIDE
      ? await page.evaluate(`(${DIFF_FN_SRC})(${JSON.stringify({
        a: `data:image/png;base64,${readFileSync(fD).toString("base64")}`,
        b: `data:image/png;base64,${readFileSync(fA).toString("base64")}`,
        ...PINNED.window, t: PINNED.diff.minChannelDelta,
      })})`)
      : null;

    const rec = {
      typeId: an.typeId, recipe,
      lookAtResolved,
      hero: heroInfo,
      centerDistM: an.centerDistM,
      heroCoverPct: cover.winDiffPct,
      coverFullPct: cover.fullDiffPct,
      footprintPct: footprint ? footprint.winDiffPct : null,
      removedPct: removed ? removed.winDiffPct : null,
      shots: { kael: fA, mira: fB, default: HIDE ? fD : null },
    };
    result.anchors.push(rec);
    nahFrames.push({ typeId: an.typeId, file: fA });

    // Abnahme-Bilder (git): nah-Frame + 3x nearest-Zoom des Anker-Fensters.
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
  if (HIDE) {
    // Vorher-Messwerte (K1-JSON) für den Faktor-Vergleich laden.
    const vorherByType = {};
    if (VORHER_JSON && existsSync(VORHER_JSON)) {
      try {
        const v = JSON.parse(readFileSync(VORHER_JSON, "utf8"));
        for (const a of v.anchors ?? []) vorherByType[a.typeId] = a.heroCoverPct;
        result.vorherRef = vorherByType;
      } catch (e) {
        result.errors.push(`vorher-JSON unlesbar: ${e}`);
      }
    } else if (VORHER_JSON) {
      result.errors.push(`vorher-JSON fehlt: ${VORHER_JSON}`);
    }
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
      {
        check: "hero-cover-nachher",
        pass: result.anchors.length > 0 && result.anchors.every(
          (a) => a.heroCoverPct <= L.nachherHeroCoverMaxPct
            && a.heroCoverPct < (vorherByType[a.typeId] ?? Infinity) / L.nachherUnderVorherFactor,
        ),
        detail: result.anchors.map((a) => `${a.typeId}:${a.heroCoverPct}% (vorher ${vorherByType[a.typeId] ?? "n/a"}%)`).join("; "),
      },
      {
        check: "option-removed-sprite",
        pass: result.anchors.length > 0 && result.anchors.every((a) => (a.removedPct ?? 0) > L.removedMinPct),
        detail: result.anchors.map((a) => `${a.typeId}:-${a.removedPct}%`).join("; "),
      },
      { check: "renderer-valid", pass: result.rendererValid, detail: String(result.rendererString) },
    ];
    result.gateResults = checks;
    if (checks.some((x) => !x.pass)) result.errors.push("sight-hidehero-Nachher-Gate FAIL");
  } else {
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
      {
        check: "hero-cover-vorher",
        pass: result.anchors.length > 0 && result.anchors.every((a) => a.heroCoverPct >= L.vorherHeroCoverMinPct),
        detail: result.anchors.map((a) => `${a.typeId}:${a.heroCoverPct}%`).join("; "),
      },
      { check: "renderer-valid", pass: result.rendererValid, detail: String(result.rendererString) },
    ];
    result.gateResults = checks;
    if (checks.some((x) => !x.pass)) result.errors.push("sight-hidehero-Vorher-Gate FAIL");
  }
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
  anchors: result.anchors,
  gateResults: result.gateResults,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
