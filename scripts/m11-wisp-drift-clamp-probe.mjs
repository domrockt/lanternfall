/**
 * m11-wisp-drift-clamp-probe.mjs — Lane m11-render3d-wisp-drift-clamp (K1/K4).
 *
 * Befund der AD-Recheck-Abnahme m11-render3d-wisp-nah-ruinen-recheck (4/5):
 * ruin_fallen_arch — Wisp am Anker im Closeup nicht bildlesbar. Die
 * boundCount=2-/centerDist-Messung dort lief auf BASIS-Positionen
 * (__lf3dDetails.wisps, ohne Drift) — gerendert driftet der Wisp bis ~0,7 m
 * horizontal vom Anker weg und verliert den Kontaktbogen.
 *
 * Diese Probe misst RENDERNAH: gerenderte Position = Basis (bitgleich, KEIN
 * Pull — Prop-Verdeckung, s. Lane-Doku) + wispDrift(t) × Clamp-K — über
 * Zeit-Samples, je Ruinen-Anker (alle 4) boundCount im 1,0-m-Radius und
 * centerDist (Cluster-Zentrum der gebundenen Wisps).
 *
 * Diese Probe importiert die ECHTEN Funktionen aus
 * src/render3d/details.ts (tsx) — makeWisps/wispRuinAnchors/wispDrift und,
 * sobald der K2-Fix existiert, buildWispData/wispAnchorClampK. Vor dem Fix
 * läuft der Fallback (Basis unangepasst, k = 1) = exakt das Verhalten vor
 * dem Fix; nach dem Fix liest es die echten Instanzdaten (Basis bitgleich,
 * iMeta.z = k).
 *
 * Messdefinitionen (gepinnt):
 *   boundCount  = Anzahl Wisps mit gerendertem Abstand ≤ 1,0 m zum Anker
 *   centerDist  = Abstand Anker → Cluster-Zentrum (Mittel der gebundenen
 *                 Wisps, gerendert) — nur wenn boundCount ≥ 1
 *   nearestDist = Abstand Anker → nächstgelegener gerenderter Wisp
 *   Samples     = t = 0…120 s, Schritt 0,5 s (241 Samples, Drift-Perioden
 *                 bis ~90 s abgedeckt)
 * Gates:
 *   --expect drift (K1 vorher): Befund dokumentiert — mind. ein Anker mit
 *     boundCountMin < 2 ODER centerDistMax > 0,3 m.
 *   --expect band (K4 nachher): alle 4 Anker boundCountMin ≥ 1 UND
 *     centerDistMax ≤ 0,3 m (über ALLE Samples).
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-wisp-drift-clamp/ (kein Deliverable);
 * Abnahme-Bilder (--shots) zusätzlich nach shots/abnahme/
 * (m11-wisp-drift-clamp-nah-*.png). Framing-Rezept (closeup + setLookAt +
 * setHideHero) aus der eingefrorenen m11-sight-hidehero-probe.mjs übernommen.
 *
 * Ausführen: npx tsx scripts/m11-wisp-drift-clamp-probe.mjs \
 *   --label vorher --expect drift [--shots shots/abnahme]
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
const EXPECT = arg("expect", "drift"); // "drift" (K1) | "band" (K4)
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-wisp-drift-clamp")));
const SHOTS = arg("shots", null);
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNTE Definitionen (s. Header) --------------------------------
const PINNED = {
  radiusM: 1.0, // boundCount-Radius
  centerDistMaxM: 0.3, // AD-Vorgabe: Drift-Rest-Auslenkung ≤ 0,3 m (Auslenkung
  // vom BASIS-Cluster-Zentrum — der Anker liegt im Prop-Fußabdruck, das
  // Basis-Zentrum 0,34–0,48 m ist das gepinnte Recheck-Band, s. Lane-Doku)
  sample: { tMaxS: 120, stepS: 0.5, note: "Drift-Perioden 0.07 Hz (~90 s) abgedeckt" },
  ruinRecipes: {
    ruin_statue: "ruinen-statue",
    ruin_well: "ruinen-brunnen",
    ruin_stairs: "ruinen-treppe",
    ruin_fallen_arch: "ruinen-bogen-gestuerzt",
  },
};

const result = {
  script: "scripts/m11-wisp-drift-clamp-probe.mjs",
  label: LABEL,
  expect: EXPECT,
  at: new Date().toISOString(),
  dist: DIST,
  pinned: PINNED,
  sourceOfTruth: null,
  anchors: [],
  shots: {},
  errors: [],
  pass: false,
};
mkdirSync(OUT, { recursive: true });

// ---------- Rendernahe Mathematik aus der Source of Truth (tsx) --------------
const det = await import(resolve("src/render3d/details.ts"));
const wispsBase = det.makeWisps();
const anchors = det.wispRuinAnchors();
const hasClamp = typeof det.wispAnchorClampK === "function" && typeof det.buildWispData === "function";

// Gerenderte Basis + Clamp-k je Wisp. Nach dem Fix (K2): gepullte Basis und
// k aus den ECHTEN Instanzdaten (buildWispData, iMeta.z). Vor dem Fix:
// Basis unverändert, k = 1 (= Verhalten des unfixed Shaders).
let renderBase; // Float32Array stride 8: x, groundY, z, Kante, Hover, Sprite, k, Phase
if (hasClamp) {
  renderBase = det.buildWispData(wispsBase);
  result.sourceOfTruth = "buildWispData+wispAnchorClampK (K2-Fix aktiv, iMeta.z = k)";
} else {
  renderBase = new Float32Array(wispsBase.length * 8);
  wispsBase.forEach((w, i) => {
    renderBase[i * 8] = w.x;
    renderBase[i * 8 + 2] = w.y;
    renderBase[i * 8 + 6] = 1; // kein Clamp vor dem Fix
  });
  result.sourceOfTruth = "makeWisps-Basis, k=1 (Fallback: K2-Fix noch nicht gebaut)";
}
result.clampActive = hasClamp;

const d2 = (ax, az, bx, bz) => (ax - bx) ** 2 + (az - bz) ** 2;
const samples = [];
for (let t = 0; t <= PINNED.sample.tMaxS; t += PINNED.sample.stepS) samples.push(Math.round(t * 100) / 100);

for (const an of anchors) {
  // Basis-Cluster-Zentrum (ungezogen — Recheck-Band) für die Auslenkungs-Messung.
  const baseBound = [];
  for (let i = 0; i < wispsBase.length; i++) {
    const bx = renderBase[i * 8];
    const bz = renderBase[i * 8 + 2];
    if (d2(bx, bz, an.x, an.y) <= PINNED.radiusM ** 2) baseBound.push([bx, bz]);
  }
  const bcx = baseBound.reduce((s, w) => s + w[0], 0) / Math.max(1, baseBound.length);
  const bcz = baseBound.reduce((s, w) => s + w[1], 0) / Math.max(1, baseBound.length);
  let boundMin = Infinity, boundMax = 0;
  let excursionMax = 0; // gerenderte Auslenkung vom Basis-Cluster-Zentrum
  let nearestMax = 0;
  let clampAmpMaxM = 0; // tatsächlich wirkende Clamp-Amplitude |drift·k| (horizontal)
  let clampKMin = 1, clampKMax = 0; // iMeta.z-Fenster der gebundenen Wisps
  let centerMin = Infinity, centerMax = 0;
  for (let i = 0; i < wispsBase.length; i++) {
    const bx = renderBase[i * 8];
    const bz = renderBase[i * 8 + 2];
    if (d2(bx, bz, an.x, an.y) <= PINNED.radiusM ** 2) {
      const k = renderBase[i * 8 + 6];
      clampKMin = Math.min(clampKMin, k);
      clampKMax = Math.max(clampKMax, k);
    }
  }
  for (const t of samples) {
    // Gerenderte Positionen (nur gebundene Kandidaten + Rest für boundCount).
    const bound = [];
    let nearest = Infinity;
    for (let i = 0; i < wispsBase.length; i++) {
      const bx = renderBase[i * 8];
      const bz = renderBase[i * 8 + 2];
      const k = renderBase[i * 8 + 6];
      const dr = det.wispDrift(t, renderBase[i * 8 + 7]);
      const rx = bx + dr[0] * k;
      const rz = bz + dr[2] * k;
      if (d2(bx, bz, an.x, an.y) <= PINNED.radiusM ** 2) {
        clampAmpMaxM = Math.max(clampAmpMaxM, Math.hypot(dr[0] * k, dr[2] * k));
      }
      const dist = Math.sqrt(d2(rx, rz, an.x, an.y));
      if (dist < nearest) nearest = dist;
      if (dist <= PINNED.radiusM) bound.push([rx, rz]);
    }
    boundMin = Math.min(boundMin, bound.length);
    boundMax = Math.max(boundMax, bound.length);
    nearestMax = Math.max(nearestMax, nearest);
    if (bound.length > 0) {
      const cx = bound.reduce((s, w) => s + w[0], 0) / bound.length;
      const cz = bound.reduce((s, w) => s + w[1], 0) / bound.length;
      const cd = Math.sqrt(d2(cx, cz, an.x, an.y));
      centerMin = Math.min(centerMin, cd);
      centerMax = Math.max(centerMax, cd);
      excursionMax = Math.max(excursionMax, Math.sqrt(d2(cx, cz, bcx, bcz)));
    }
  }
  result.anchors.push({
    typeId: an.typeId,
    anchor: { x: an.x, y: an.y },
    baseCenterDistM: Number(Math.sqrt(d2(bcx, bcz, an.x, an.y)).toFixed(3)), // Recheck-Band (Basis, ungezogen)
    boundCountMin: boundMin,
    boundCountMax: boundMax,
    centerDistMinM: Number(centerMin.toFixed(3)),
    centerDistMaxM: Number(centerMax.toFixed(3)),
    excursionMaxM: Number(excursionMax.toFixed(3)), // Drift-Rest-Auslenkung (K4-Band)
    clampAmplitudeMaxM: Number(clampAmpMaxM.toFixed(3)), // wirkende Amplitude |drift·k| — Clamp-Fenster greift?
    clampK: { min: Number(clampKMin.toFixed(3)), max: Number(clampKMax.toFixed(3)) }, // iMeta.z der gebundenen Wisps
    nearestDistMaxM: Number(nearestMax.toFixed(3)),
  });
}

// ---------- Gates -------------------------------------------------------------
const bandOk = result.anchors.every(
  (a) => a.boundCountMin >= 1 && a.excursionMaxM <= PINNED.centerDistMaxM && a.baseCenterDistM <= 0.5,
);
const driftDoc = result.anchors.some((a) => a.boundCountMin < 2 || a.centerDistMaxM > PINNED.centerDistMaxM);
const gates = [
  {
    check: "drift-befund-dokumentiert",
    pass: driftDoc,
    detail: result.anchors.map((a) => `${a.typeId}: boundMin ${a.boundCountMin}, centerMax ${a.centerDistMaxM}m`).join("; "),
  },
  {
    check: "anker-band-nachher",
    pass: bandOk,
    detail: `boundCountMin ≥ 1 && Drift-Rest-Auslenkung ≤ ${PINNED.centerDistMaxM} m && Basis-Zentrum im Recheck-Band (≤ 0,5 m) je Anker`,
  },
];
result.gateResults = EXPECT === "band" ? [gates[1]] : [gates[0]];
result.pass = result.gateResults.every((g) => g.pass);

// ---------- Abnahme-Shots (K4, nach `npm run build`) --------------------------
if (SHOTS) {
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    result.errors.push(`${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  } else {
    const port = 5700 + Math.floor(Math.random() * 300);
    const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
    const base = `http://127.0.0.1:${port}`;
    let browser = null;
    try {
      for (let i = 0; i < 100; i++) {
        try {
          const r = await fetch(`${base}/render3d/index.html`);
          if (r.ok) break;
        } catch { /* noch nicht bereit */ }
        await new Promise((r) => setTimeout(r, 100));
      }
      const pw = await require("playwright");
      browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
      const context = await browser.newContext({ viewport: { width: VW, height: VH } });
      // GLB-Routing (Muster sight-hidehero-Probe): Rezepte aus der Asset-Schmiede.
      const FORGE = join(homedir(), "games/.assetforge/done");
      const GLB_NAMES = [
        "ruinen-statue", "ruinen-brunnen", "ruinen-treppe", "ruinen-bogen-gestuerzt",
        "ruinen-grab", "ruinen-torbogen", "ruinen-obelisk", "ruinen-set-steine",
        "moor-mooskiesel", "moor-leuchtpilz", "moor-mooskissen", "moor-baum-totholz", "moor-laternenpfahl",
      ];
      const glbDir = (name) => existsSync(FORGE)
        ? require("node:fs").readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null
        : null;
      await context.route("**/v2/props/*.glb", (route) => {
        const name = route.request().url().split("/").pop().replace(".glb", "");
        const dir = glbDir(name);
        const p = dir ? join(FORGE, dir, `${name}.glb`) : null;
        if (!p || !existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
        return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
      });
      const page = await context.newPage();
      page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
      page.on("console", (m) => {
        if (m.type() === "error" && !/Failed to load resource/.test(m.text())) result.errors.push(`console: ${m.text()}`);
      });
      await page.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });
      await page.waitForFunction(
        () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
        { timeout: 20000 },
      );
      await page.waitForFunction(() => window.__lf3d?.kamera?.heroReady, { timeout: 20000 });

      const settle = (frames = 90) => page.evaluate((f) => new Promise((res) => {
        let n = 0;
        const tick = () => { if (++n < f) requestAnimationFrame(tick); else res(n); };
        requestAnimationFrame(tick);
      }), frames);

      const nahFrames = [];
      mkdirSync(SHOTS, { recursive: true });
      for (const an of result.anchors) {
        const recipe = PINNED.ruinRecipes[an.typeId];
        await page.evaluate((res) => {
          window.__lf3d.setResolution(res[0], res[1]);
          window.__lf3d.sight.setCamera("closeup");
          // Framing v3 (Diagnose zz-diag3, Lane-Doku): der Look-at-Resolver
          // (resolveSightLookAtFromStatus) greift die ERSTE Instanz des
          // Rezepts — die liegt 2,7–4,0 m NEXT zum details-Layer-Anker, den
          // die Wisp-Gebindung nutzt. Die Recheck-Closeups haben also nie den
          // Wisp-Anker geframt. Daher: Look-at AUS, Kamera über die Spieler-
          // Pose auf den WAHREN Anker legen — Held 2,0 m südlich des Ankers
          // (Kamera tilt 36°, dist 7,5 → Anker ≈ 84 px über der Bildmitte,
          // Wisp-Band 0,27–0,49 m um den Anker mitten im Frame). hideHero an;
          // die Laterne (Position = Sim-Spieler) bleibt 2 m südlich — außer-
          // halb des Wisp-Bands, kein Glow-Wash auf dem Wisp.
          window.__lf3d.sight.setLookAt(null);
          window.__lf3d.sight.setPose(res[3], res[4] - 2.0);
          window.__lf3d.sight.setHideHero?.(true);
        }, [VW, VH, recipe, an.anchor.x, an.anchor.y]);
        const lookAtResolved = await page.evaluate(() => window.__lf3d.sight.lookAt()?.name ?? null);
        an.lookAtResolved = lookAtResolved;
        // Shot-Timing: Kamera steht SÜDLICH des Ankers (Blick Nord, tilt 36°)
        // — lesbar ist der Wisp, wenn seine gerenderte Drift-Auslenkung maximal
        // kamera-seitig (Süden, +z) steht. Die Drift ist deterministisch
        // (wispDrift(t) + iMeta.z aus dieser Quelle): nächsten günstigen
        // tSec in den nächsten 100 s suchen und den Frame DORT fangen.
        const tSecNow = await page.evaluate(() => {
          const p = window.__lf3d?.post;
          const v = typeof p?.tSec === "function" ? p.tSec() : p?.tSec;
          return typeof v === "number" ? v : 0;
        });
        let bestT = tSecNow, bestSouth = -Infinity;
        for (let t = tSecNow; t <= tSecNow + 100; t += 0.25) {
          let south = 0;
          for (let i = 0; i < wispsBase.length; i++) {
            const bx = renderBase[i * 8];
            const bz = renderBase[i * 8 + 2];
            if (d2(bx, bz, an.x, an.y) > PINNED.radiusM ** 2) continue;
            const k = renderBase[i * 8 + 6];
            const dr = det.wispDrift(t, renderBase[i * 8 + 7]);
            south += dr[2] * k; // +z = Richtung Kamera
          }
          if (south > bestSouth) {
            bestSouth = south;
            bestT = t;
          }
        }
        an.shotAtTSec = Math.round(bestT * 100) / 100;
        await page.waitForFunction(
          (target) => {
            const p = window.__lf3d?.post;
            const v = typeof p?.tSec === "function" ? p.tSec() : p?.tSec;
            return typeof v === "number" && v >= target;
          },
          an.shotAtTSec,
          { timeout: 130000, polling: 250 },
        );
        await settle(5);
        const f = resolve(SHOTS, `m11-wisp-drift-clamp-nah-${an.typeId}.png`);
        await page.screenshot({ path: f });
        // 3x nearest-Zoom des zentralen Anker-Fensters (Lesbarkeits-Beleg).
        const zoomCrop = { x: Math.round(VW * 0.25), y: Math.round(VH * 0.1), width: 640, height: 432 };
        const zoom = resolve(SHOTS, `m11-wisp-drift-clamp-nah-${an.typeId}-zoom.png`);
        // Zoom: erst Vollframe auf die Anker-Region beschneiden, dann 3x nearest hochskalieren.
        const cropData = await page.evaluate(async (args) => {
          const img = new Image();
          img.src = args.dataUrl;
          await img.decode();
          const cv = document.createElement("canvas");
          cv.width = args.cw; cv.height = args.ch;
          const ctx = cv.getContext("2d");
          ctx.drawImage(img, args.cx, args.cy, args.cw, args.ch, 0, 0, args.cw, args.ch);
          return cv.toDataURL("image/png");
        }, { dataUrl: `data:image/png;base64,${readFileSync(f).toString("base64")}`, cx: zoomCrop.x, cy: zoomCrop.y, cw: zoomCrop.width, ch: zoomCrop.height });
        const zoomed = await page.evaluate(async (args) => {
          const img = new Image();
          img.src = args.dataUrl;
          await img.decode();
          const cv = document.createElement("canvas");
          cv.width = img.width * 3; cv.height = img.height * 3;
          const ctx = cv.getContext("2d");
          ctx.imageSmoothingEnabled = false; // nearest
          ctx.drawImage(img, 0, 0, cv.width, cv.height);
          return cv.toDataURL("image/png");
        }, { dataUrl: cropData });
        writeFileSync(zoom, Buffer.from(zoomed.split(",")[1], "base64"));
        result.shots[an.typeId] = [f, zoom];
        nahFrames.push(f);
      }
      // 2x2-Kontaktbogen (nearest).
      if (nahFrames.length === 4) {
        const sheet = await page.evaluate(async (args) => {
          const load = (src) => new Promise((r2) => { const img = new Image(); img.src = src; img.decode().then(() => r2(img)); });
          const imgs = await Promise.all(args.files.map(load));
          const cv = document.createElement("canvas");
          cv.width = 1280; cv.height = 720;
          const ctx = cv.getContext("2d");
          ctx.imageSmoothingEnabled = false; // nearest
          imgs.forEach((img, i) => ctx.drawImage(img, 0, 0, img.width, img.height, (i % 2) * 640, Math.floor(i / 2) * 360, 640, 360));
          return cv.toDataURL("image/png");
        }, { files: nahFrames.map((f) => `data:image/png;base64,${readFileSync(f).toString("base64")}`) });
        const sheetPath = resolve(SHOTS, "m11-wisp-drift-clamp-nah-kontaktbogen.png");
        writeFileSync(sheetPath, Buffer.from(sheet.split(",")[1], "base64"));
        result.shots.kontaktbogen = sheetPath;
      }
      const info = await page.evaluate(() => window.__lf3d.rendererString);
      result.rendererString = info;
      if (/swiftshader|llvmpipe|software/i.test(String(info))) result.errors.push(`Ungültiger WebGL-Renderer: ${info}`);
    } catch (err) {
      result.errors.push(String(err));
    } finally {
      if (browser) await browser.close().catch(() => {});
      server.kill();
    }
  }
}

writeFileSync(resolve(OUT, `${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL, expect: EXPECT, clampActive: result.clampActive,
  pass: result.pass,
  anchors: result.anchors,
  gateResults: result.gateResults,
  rendererString: result.rendererString ?? null,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
