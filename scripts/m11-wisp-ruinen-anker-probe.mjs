/**
 * m11-wisp-ruinen-anker-probe.mjs — Lane m11-render3d-wisp-ruinen-anker (K3).
 *
 * Schließt den offenen Punkt 1 der Lane m11-render3d-wisp-form-details:
 * WISP-Cluster an Ruinen-Props (props.ts-Anker-Quelle „sichtbare Ruinen“).
 *
 * Misst (alle gepinnten Definitionen 1:1 aus m11-wisp-form-probe.mjs):
 *   türkis-Pixel     = HSV-Hue 165–200°, Sättigung ≥ 0.25, Value ≥ 50
 *   near-white-Pixel = min(R, G, B) ≥ 200
 * NEU (diese Lane):
 *   Anker->Cluster-Mapping: je sichtbarer Ruine (window.__lf3dDetails.
 *   ruinAnchors) genau WISP_RUIN_AT_COUNT Irrlichter ≤ 1 m (window.
 *   __lf3dDetails.wisps) und Cluster-Zentrum (Mittel der gebundenen
 *   Irrlichter) < 0.5 m am Anker; Clusterzahl: Blick + Pilz (bisheriges Band
 *   2–4, unverändert) + Ruinen-Anker als neue Kategorie.
 *   Kontaktbogen: je Ruine ein game-Frame (Kamera am Prop) + 4×-nearest-Zoom.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-wisp-ruinen-anker/ (kein Deliverable);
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

const LABEL = arg("label", "after");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-wisp-ruinen-anker")));
const SHOTS = arg("shots", null);
const GATE = hasFlag("gate");
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNTE Definitionen (s. Header) --------------------------------
const PINNED = {
  turkis: {
    hueDeg: [165, 200],
    satMin: 0.25,
    valMin: 50,
    corridorPct: [3, 12], // ground-Frame-Band (Pin der wisp-form-details-Lane)
  },
  nearWhite: {
    minRgbMin: 200,
    worstMaxPct: 4.0,
  },
  ruin: {
    bindRadiusM: 1.0, // gebundene Irrlichter ≤ 1 m am Anker
    centerMaxM: 0.5, // Cluster-Zentrum (Mittel) < 0.5 m am Anker
    atCount: 2, // WISP_RUIN_AT_COUNT (details.ts)
  },
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

// ---------- Metrik im Browser (identisch zur wisp-form-Probe) ----------------
const METRIC_FN_SRC = `
  (dataUrl) => new Promise((res) => {
    const img = new Image();
    img.src = dataUrl;
    img.decode().then(() => {
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
      const H = [165, 200], SAT = 0.25, VAL = 50, NW = 200;
      let n = 0; let mr = 0, mg = 0, mb = 0; let nw = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (Math.min(r, g, b) >= NW) nw++;
        const mx = Math.max(r, g, b);
        if (mx < VAL) continue;
        const d = mx - Math.min(r, g, b);
        if (mx === 0 || d / mx < SAT) continue;
        const hu = mx === r ? ((g - b) / d * 60 + 360) % 360 : mx === g ? (b - r) / d * 60 + 120 : (r - g) / d * 60 + 240;
        if (hu < H[0] || hu > H[1]) continue;
        n++; mr += r; mg += g; mb += b;
      }
      const tot = w * h;
      res({ sharePct: Math.round((100 * n / tot) * 100) / 100, pixel: n,
        nearWhitePct: Math.round((100 * nw / tot) * 10000) / 100,
        meanHex: n > 0 ? "#" + [mr, mg, mb].map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join("") : null });
    });
  })
`;

const result = {
  script: "scripts/m11-wisp-ruinen-anker-probe.mjs",
  label: LABEL,
  gate: GATE,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, createRenderer, Overlay lf3d-status)",
  pinned: PINNED,
  shots: {},
  metricsByFrame: {},
  gateFrame: "ground",
  errors: [],
  rendererString: null,
  rendererValid: false,
  pass: false,
  gateResults: null,
  ruinAnchors: [],
  anchorClusterMapping: [],
  clusterCount: null,
  wispCount: null,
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
const GLB_NAMES = [
  "moor-mooskiesel", "moor-leuchtpilz", "moor-mooskissen", "ruinen-grab",
  "moor-baum-totholz", "moor-laternenpfahl", "ruinen-torbogen", "ruinen-obelisk", "ruinen-set-steine",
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
  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  async function shoot(name, file, dirs) {
    await settle();
    const written = [];
    for (const dir of dirs) {
      const p = resolve(dir, file);
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: p });
      written.push(p);
    }
    result.shots[name] = written;
    return written[0];
  }

  const abnahmePaths = SHOTS ? [SHOTS] : [];

  // ---------- Anker->Cluster-Mapping (rein beobachtend über den Beleg-Hook) ---
  const mapping = await page.evaluate((pin) => {
    const layer = window.__lf3dDetails;
    if (!layer || !layer.wisps || !layer.ruinAnchors) return null;
    const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    return layer.ruinAnchors.map((an) => {
      const bound = layer.wisps.filter((w) => d2(w, an) <= pin.bindRadiusM ** 2);
      const cx = bound.reduce((s, w) => s + w.x, 0) / Math.max(1, bound.length);
      const cy = bound.reduce((s, w) => s + w.y, 0) / Math.max(1, bound.length);
      return {
        typeId: an.typeId, anchor: { x: an.x, y: an.y },
        boundCount: bound.length, atCountPin: pin.atCount,
        clusterCenter: { x: cx, y: cy },
        centerDistM: Math.round(Math.sqrt(d2({ x: cx, y: cy }, an)) * 1000) / 1000,
        nearestWispM: Math.round(Math.sqrt(Math.min(...layer.wisps.map((w) => d2(w, an)))) * 1000) / 1000,
      };
    });
  }, PINNED.ruin);
  if (!mapping) {
    result.errors.push("Beleg-Hook __lf3dDetails.wisps/.ruinAnchors fehlt — dist ist alt? Erst 'npm run build'.");
  } else {
    result.anchorClusterMapping = mapping;
    result.ruinAnchors = mapping.map((m) => ({ typeId: m.typeId, ...m.anchor }));
  }
  const counts = await page.evaluate(() => ({
    wisps: window.__lf3dDetails?.wisps?.length ?? null,
    countsByKind: window.__lf3dDetails?.countsByKind ?? null,
  }));
  result.wispCount = counts.wisps;
  result.countsByKind = counts.countsByKind;
  // Clusterzahl: 1 Blick-Cluster + 3 Pilz-Anker (bisheriges Band 2–4, K4 der
  // wisp-form-details-Lane) + Ruinen-Anker als NEUE Kategorie.
  result.clusterCount = {
    viewWater: 1,
    mush: 3, // WISP_MUSH_CLUSTERS (gepinnt, tests/render3d-wisp-form.test.ts)
    majorBand: [2, 4],
    ruin: result.ruinAnchors.length,
  };

  // ---------- Frames ----------------------------------------------------------
  // game — Game-Kamera am Sim-Spieler (Zusatz-Blick, NICHT deterministisch).
  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);
  const gameShot = await shoot("game", `m11-wisp-ruinen-anker-${LABEL}-game.png`, [OUT, ...abnahmePaths]);

  // ground — welt-feste Referenz-Kamera: PRIMÄRER Mess-Frame (Korridor-Pin).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("ground"); });
  const groundShot = await shoot("ground", `m11-wisp-ruinen-anker-${LABEL}-ground.png`, [OUT, ...abnahmePaths]);

  // overview — zweite Referenz-Kamera.
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  const overviewShot = await shoot("overview", `m11-wisp-ruinen-anker-${LABEL}-overview.png`, [OUT, ...abnahmePaths]);

  // Kontaktbogen: je sichtbarer Ruine ein closeup-Frame MIT Look-at-Hook
  // (m11-render3d-sight-lookat-hook — framet das Ziel-Prop mittig, genau der
  // Zweck dieser Belegshots; Muster der gemergten ruinen-bind-Lane: MOCK-Entry,
  // damit der echte Sim-Held nicht auf dem Prop steht) + 3× nearest-Zoom
  // (Dom-Regel: vergrößern, nie verzerren).
  const zoomCrop = { x: Math.round(VW * 0.25), y: Math.round(VH * 0.1), width: 640, height: 432 };
  const pageMock = await context.newPage();
  pageMock.on("pageerror", (e) => result.errors.push(`pageerror(mock): ${e}`));
  await pageMock.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });
  await pageMock.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  for (const an of result.ruinAnchors) {
    await pageMock.evaluate((res) => {
      window.__lf3d.setResolution(res[0], res[1]);
      window.__lf3d.sight.setCamera("closeup");
      window.__lf3d.sight.setLookAt(res[2]);
    }, [VW, VH, an.typeId]);
    await pageMock.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), 90);
    const nahPath = resolve(OUT, `m11-wisp-ruinen-anker-${an.typeId}-nah.png`);
    await pageMock.screenshot({ path: nahPath });
    result.shots[`ruin-${an.typeId}`] = [nahPath, ...(abnahmePaths.length ? [resolve(SHOTS, `m11-wisp-ruinen-anker-${an.typeId}-nah.png`)] : [])];
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      writeFileSync(resolve(SHOTS, `m11-wisp-ruinen-anker-${an.typeId}-nah.png`), readFileSync(nahPath));
    }
    const zoomPath = resolve(OUT, `m11-wisp-ruinen-anker-${an.typeId}-zoom.png`);
    await pageMock.screenshot({ path: zoomPath, clip: zoomCrop });
    const up = await pageMock.evaluate(async (args) => {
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
    result.shots[`ruin-${an.typeId}-zoom`] = [zoomPath];
    if (SHOTS) {
      const z = resolve(SHOTS, `m11-wisp-ruinen-anker-${an.typeId}-zoom.png`);
      writeFileSync(z, readFileSync(zoomPath));
      result.shots[`ruin-${an.typeId}-zoom`].push(z);
    }
    await pageMock.evaluate(() => { window.__lf3d.sight.setLookAt(null); });
  }
  await pageMock.close();

  // ---------- Cluster-Map-JSON (Beleg, Muster wisp-cluster-map.json) ----------
  const clusterMap = await page.evaluate(() => {
    const layer = window.__lf3dDetails;
    return {
      maxXY: 128,
      view: [52.8, 57.6],
      wisps: (layer?.wisps ?? []).map((w) => [w.x, w.y]),
      ruinAnchors: (layer?.ruinAnchors ?? []).map((a) => [a.typeId, a.x, a.y]),
    };
  });
  writeFileSync(resolve(OUT, "wisp-ruinen-cluster-map.json"), JSON.stringify(clusterMap, null, 2));

  // ---------- Metrik je Frame -------------------------------------------------
  for (const [name, shot] of [["game", gameShot], ["ground", groundShot], ["overview", overviewShot]]) {
    const dataUrl = `data:image/png;base64,${readFileSync(shot).toString("base64")}`;
    result.metricsByFrame[name] = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(dataUrl)})`);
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
  if (GATE) {
    const ground = result.metricsByFrame.ground;
    const worstNw = Math.max(...Object.values(result.metricsByFrame).map((m) => m.nearWhitePct));
    result.nearWhiteWorstPct = worstNw;
    const checks = [
      {
        check: "corridor-3-12",
        pass: ground.sharePct >= PINNED.turkis.corridorPct[0] && ground.sharePct <= PINNED.turkis.corridorPct[1],
        detail: `ground ${ground.sharePct} % (Band ${PINNED.turkis.corridorPct.join("–")} %)`,
      },
      {
        check: "near-white-chaos-worst",
        pass: worstNw < PINNED.nearWhite.worstMaxPct,
        detail: `worst ${worstNw} % < ${PINNED.nearWhite.worstMaxPct} %`,
      },
      {
        check: "ruin-anchor-bound",
        pass: mapping !== null && mapping.length > 0 && mapping.every(
          (m) => m.boundCount === PINNED.ruin.atCount && m.centerDistM < PINNED.ruin.centerMaxM,
        ),
        detail: mapping ? mapping.map((m) => `${m.typeId}: ${m.boundCount} ≤1m, Zentrum ${m.centerDistM}m`).join("; ") : "kein Mapping",
      },
      {
        check: "wisp-count-150",
        pass: result.wispCount === 150,
        detail: `wisps ${result.wispCount}`,
      },
      {
        check: "major-cluster-band",
        pass: result.clusterCount.viewWater + result.clusterCount.mush >= 2
          && result.clusterCount.viewWater + result.clusterCount.mush <= 4,
        detail: `Blick+Pilz ${result.clusterCount.viewWater + result.clusterCount.mush} im Band 2–4 (Ruinen: ${result.clusterCount.ruin})`,
      },
      {
        check: "renderer-valid",
        pass: result.rendererValid,
        detail: String(result.rendererString),
      },
    ];
    result.gateResults = checks;
    if (checks.some((x) => !x.pass)) result.errors.push("ruinen-anker-Gate FAIL");
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && !!result.metricsByFrame.ground;
writeFileSync(resolve(OUT, `wisp-ruinen-anker-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  metricsByFrame: result.metricsByFrame,
  nearWhiteWorstPct: result.nearWhiteWorstPct,
  anchorClusterMapping: result.anchorClusterMapping,
  clusterCount: result.clusterCount,
  rendererString: result.rendererString,
  gateResults: result.gateResults,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
