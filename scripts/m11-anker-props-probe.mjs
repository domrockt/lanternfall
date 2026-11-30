/**
 * m11-anker-props-probe.mjs — Lane m11-render3d-propsgltf-anker-jitter (K1/K5).
 *
 * Misst am ECHTEN Game-Entry (render3d/index.html?res=host&sim=bind, gebackene
 * GLBs aus dist/v2/props) über die Beleg-Hooks:
 *   window.__lf3dDetails.ruinAnchors — Anker der sichtbaren Ruinen
 *     (RUIN_LANDMARK_TYPE_IDS: statue/well/stairs/fallen_arch, props.ts-Quelle).
 *   window.__lf3dProps.status      — PropsStatus (budgetSkipped, loaded,
 *     instances je Rezept = gerenderte bindingOffsetPosition-Positionen).
 *
 * Gemessen (--tag vorher|nachher):
 *   1) budgetSkipped / glbInstances / fallbackInstances (Gesamt + geladene
 *      Rezepte) — Anker-Props teils nicht gerendert (Verdacht Budget/Culling).
 *   2) je Anker-TypeId: gerenderte Instanz nahe dem Anker (Distanz,
 *      fehlt-Grenze = Jitter-Maximum 4 m + 0,5 m Toleranz).
 *   3) Marge-Verstöße: gerenderte Positionen außerhalb
 *      [PROP_FELDRAND_MARGE_M, FIELD_M − PROP_FELDRAND_MARGE_M]
 *      (Jitter-Overshoot über die Feldflucht, Beleg Vorgänger-Lane:
 *      ruin_column 126.444/6.353 → 128.003/2.672).
 *   4) Closeup-Nah-Shots je Anker (setLookAt Rezeptname, mock=1 — Held weg)
 *      + 3× nearest-Zoom (Dom-Regel: vergrößern, nie verzerren).
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-propsgltf-anker-jitter/ (kein Deliverable);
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

const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-propsgltf-anker-jitter")));
const SHOTS = arg("shots", null);
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// Gepinnte Konstanten (SSOT: src/worldgen/props.ts + src/render3d/worldfield.ts).
const PINNED = {
  feldrandMargeM: 1.5, // PROP_FELDRAND_MARGE_M (worldgen/props.ts)
  fieldM: 128, // FIELD_M (render3d/worldfield.ts)
  jitterMaxM: 4, // PROP_BINDING_JITTER_MAX_M (propsGltf.ts)
  fehltGrenzeM: 4.5, // Jitter-Max + 0,5 m Toleranz
  ankerTypeIds: ["ruin_statue", "ruin_well", "ruin_stairs", "ruin_fallen_arch"],
  ankerRecipe: {
    ruin_statue: "ruinen-statue",
    ruin_well: "ruinen-brunnen",
    ruin_stairs: "ruinen-treppe",
    ruin_fallen_arch: "ruinen-bogen-gestuerzt",
  },
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

const result = {
  script: "scripts/m11-anker-props-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, createRenderer, Overlay lf3d-status)",
  pinned: PINNED,
  shots: {},
  propsStatus: null,
  anchors: [],
  ankerBericht: [],
  margeVerstoesse: { count: 0, beispiel: [] },
  rendererString: null,
  rendererValid: false,
  errors: [],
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
  await page.waitForFunction(() => window.__lf3dProps?.status?.ready === true, { timeout: 30000 });

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  // ---------- Renderer-Beleg (Argus-Regel: Renderer-String in jeden Beleg) ---
  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !PINNED.rendererMustNotMatch.test(String(info.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);

  // ---------- PropsStatus + Anker (rein beobachtend über die Beleg-Hooks) ----
  const daten = await page.evaluate((pin) => {
    const props = window.__lf3dProps;
    const details = window.__lf3dDetails;
    if (!props || !props.status) return { fehler: "__lf3dProps.status fehlt — dist alt?" };
    if (!details || !details.ruinAnchors) return { fehler: "__lf3dDetails.ruinAnchors fehlt — dist alt?" };
    const s = props.status;
    const m = pin.feldrandMargeM;
    const F = pin.fieldM;
    // 3) Marge-Verstöße über ALLE gerenderten GLB-Instanz-Positionen.
    const verstoessen = [];
    let count = 0;
    for (const [recipe, list] of Object.entries(s.instances ?? {})) {
      for (const p of list) {
        if (p.x < m || p.z < m || p.x > F - m || p.z > F - m) {
          count++;
          if (verstoessen.length < 12) verstoessen.push({ recipe, x: p.x, z: p.z });
        }
      }
    }
    // 2) Anker-Bericht: gerenderte Position des Anker-Props.
    const bericht = details.ruinAnchors.map((an) => {
      const recipe = pin.ankerRecipe[an.typeId];
      const list = (s.instances ?? {})[recipe] ?? [];
      let nearest = null;
      let nearestDistM = null;
      for (const p of list) {
        const d = Math.sqrt((p.x - an.x) ** 2 + (p.z - an.y) ** 2);
        if (nearestDistM === null || d < nearestDistM) { nearest = p; nearestDistM = d; }
      }
      return {
        typeId: an.typeId, recipe, anchor: { x: an.x, y: an.y },
        instanzCount: list.length,
        gerendertNaheAnker: list.length > 0 && nearestDistM !== null && nearestDistM <= pin.fehltGrenzeM,
        nearestDistM: nearestDistM === null ? null : Math.round(nearestDistM * 1000) / 1000,
        nearest,
      };
    });
    return {
      fehler: null,
      status: {
        ready: s.ready, loaded: s.loaded, failed: s.failed, failedLoads: s.failedLoads,
        glbInstances: s.glbInstances, fallbackInstances: s.fallbackInstances,
        budgetSkipped: s.budgetSkipped,
      },
      anchors: details.ruinAnchors,
      ankerBericht: bericht,
      margeVerstoesse: { count, beispiel: verstoessen },
    };
  }, PINNED);
  if (daten.fehler) {
    result.errors.push(daten.fehler);
  } else {
    result.propsStatus = daten.status;
    result.anchors = daten.anchors;
    result.ankerBericht = daten.ankerBericht;
    result.margeVerstoesse = daten.margeVerstoesse;
  }

  // ---------- 4) Closeup-Nah-Shots je Anker (mock=1: kein Sim-Held am Prop) --
  const abnahmePaths = SHOTS ? [SHOTS] : [];
  const pageMock = await context.newPage();
  pageMock.on("pageerror", (e) => result.errors.push(`pageerror(mock): ${e}`));
  await pageMock.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });
  await pageMock.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  await pageMock.waitForFunction(() => window.__lf3dProps?.status?.ready === true, { timeout: 30000 });
  const zoomCrop = { x: Math.round(VW * 0.25), y: Math.round(VH * 0.1), width: 640, height: 432 };
  for (const an of result.ankerBericht) {
    await pageMock.evaluate((res) => {
      window.__lf3d.setResolution(res[0], res[1]);
      window.__lf3d.sight.setCamera("closeup");
      window.__lf3d.sight.setLookAt(res[2]);
    }, [VW, VH, an.recipe]);
    await pageMock.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), 90);
    const nahPath = resolve(OUT, `m11-propsgltf-anker-jitter-${TAG}-${an.typeId}-nah.png`);
    mkdirSync(OUT, { recursive: true });
    await pageMock.screenshot({ path: nahPath });
    result.shots[`anker-${an.typeId}`] = [nahPath, ...(abnahmePaths.length ? [resolve(SHOTS, `m11-propsgltf-anker-jitter-${TAG}-${an.typeId}-nah.png`)] : [])];
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      writeFileSync(resolve(SHOTS, `m11-propsgltf-anker-jitter-${TAG}-${an.typeId}-nah.png`), readFileSync(nahPath));
    }
    // 3× nearest-Zoom (Ausschnitt ums Zentrum) — Beleg, nicht Deliverable.
    const zoom = await pageMock.evaluate(({ crop, src }) => new Promise((res) => {
      const img = new Image();
      img.src = src;
      img.decode().then(() => {
        const cv = document.createElement("canvas");
        cv.width = crop.width * 3; cv.height = crop.height * 3;
        const ctx = cv.getContext("2d");
        ctx.imageSmoothingEnabled = false; // nearest
        ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, cv.width, cv.height);
        res(cv.toDataURL("image/png"));
      });
    }), { crop: zoomCrop, src: `data:image/png;base64,${readFileSync(nahPath).toString("base64")}` });
    const zoomBuf = Buffer.from(zoom.replace(/^data:image\/png;base64,/, ""), "base64");
    const zoomPath = resolve(OUT, `m11-propsgltf-anker-jitter-${TAG}-${an.typeId}-zoom3x.png`);
    writeFileSync(zoomPath, zoomBuf);
    result.shots[`anker-${an.typeId}-zoom`] = [zoomPath];
  }

  // ---------- Tor (K5-nachher) / Ist-Stand (K1-vorher) -----------------------
  result.ankerFehlend = result.ankerBericht.filter((b) => !b.gerendertNaheAnker).map((b) => b.typeId);
  result.pass = result.errors.length === 0 && result.rendererValid
    && (TAG === "vorher" ? true : result.ankerFehlend.length === 0 && result.margeVerstoesse.count === 0);

  writeFileSync(resolve(OUT, `probe-${TAG}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({
    tag: TAG, renderer: result.rendererString, rendererValid: result.rendererValid,
    propsStatus: result.propsStatus,
    ankerFehlend: result.ankerFehlend,
    ankerBericht: result.ankerBericht.map((b) => ({ typeId: b.typeId, instanzCount: b.instanzCount, nearestDistM: b.nearestDistM, gerendertNaheAnker: b.gerendertNaheAnker })),
    margeVerstoesse: result.margeVerstoesse,
    errors: result.errors,
    pass: result.pass,
    out: resolve(OUT, `probe-${TAG}.json`),
  }, null, 2));
} finally {
  if (browser) await browser.close();
  server.kill();
}
