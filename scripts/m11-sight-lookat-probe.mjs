/**
 * m11-sight-lookat-probe.mjs — Lane m11-render3d-sight-lookat-hook.
 *
 * Bedarf aus requests.md [m11-props-ruinen-gltf-404]: Nahband-Belegshots der
 * Sight-Kamera sollen das ZIEL-Prop gezielt framed zeigen — aktuell folgt der
 * Closeup nur der Spieler-Pose (sight.setPose), das Ziel-Prop landet oft am
 * Bildrand oder außerhalb (art-director-Stichprobe FAIL 3/5 zur Zielgenauigkeit).
 *
 * Vorher/Nachher-Beleg: 5 Nahband-Shots auf je ein Ziel-Prop (erste GLB-Instanz
 * aus props.status.samples, Pose 1,0 m SÜDLICH des Props wie
 * scripts/m11-props-farben-probe.mjs) + Zielgenauigkeit je Shot.
 *
 * Zielgenauigkeit (Geometrie, im Node-Teil der Probe gerechnet — die
 * Kamera-Mathematik repliziert src/render3d/main.ts Z. ~563/574 mit den Werten
 * aus window.__lf3d.kamera.spec(), Spieler-Bodenhöhe über fieldProbe):
 *   - imKader:   Prop-Zentrum (Basis..Top-Mitte) im Kader (|ndc| ≤ 1)?
 *   - heightFrac: projizierte Prop-Höhe / Bildhöhe (Band Kalibration frac ≈ h·1.52/dist)
 *   - offscreen: Prop-Zentrum außerhalb ODER Basis+Top vollständig außerhalb
 * Prop-Höhe: aus propsStatus.loaded („recipe(n×, h=0.83→0.60m)“ → Zielhöhe).
 *
 * KEINE Frame-Zeit-Messung (nur Screenshots/Geometrie) → OHNE flock starten:
 *   node scripts/m11-sight-lookat-probe.mjs [--tag vorher] [--hook 0|1]
 * --hook 1 setzt pro Shot window.__lf3d.sight.setLookAt(recipe) (K2-Hook,
 * Existenz wird geprüft) statt nur setPose; ohne --hook bitgleich zum alten
 * Verhalten.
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
const HOOK = arg("hook", "0") === "1";
const OFFSET_M = Number(arg("offset", "1.0"));
const N_SHOTS = Number(arg("shots", "5"));
const OUT = resolve(
  arg("out", resolve(homedir(), "games/.evidence/m11-render3d-sight-lookat-hook")),
);
const VW = 1280;
const VH = 720;

const result = {
  script: "scripts/m11-sight-lookat-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  hook: HOOK,
  offsetM: OFFSET_M,
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}` },
  entryPath: "render3d/index.html?res=host&mock=1 (Mock-Sim: sight-Hooks wirken)",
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

/** CAM_SETUP.closeup aus src/render3d/main.ts (Z. 157) — kamera.spec() liefert
 *  fest die game-Kamera-Werte (dist 25/tilt 50), daher hier die Nahband-Werte
 *  als Konstante; CAM_SETUP.closeup ist im gepinnten Kamera-Test gesichert. */
const CLOSEUP = { dist: 7.5, tiltDeg: 36, fov: 25, lift: 0.8 };

/** Repliziert die Spieler-relative Kamera aus src/render3d/main.ts (else-Zweig
 *  der Kamera-Sektion): Texel-Snapping, dist/tilt, lookAt(Anker, groundY+lift).
 *  return: NDC-Metriken eines Welt-Punkts + Kader-Booleans. Rein. */
function projMetrics(pose, spec, groundY, px, pz, pyBase, pyTop) {
  const tilt = (CLOSEUP.tiltDeg * Math.PI) / 180;
  const dist = CLOSEUP.dist;
  const texel = (2 * dist * Math.tan((CLOSEUP.fov * Math.PI) / 360)) / spec.lowResH;
  const snap = (x, z) => ({ x: Math.round(x / texel) * texel, z: Math.round(z / texel) * texel });
  const s = snap(pose.x, pose.z);
  // Look-at-Hook (K2): Closeup-Anker = Ziel-Prop (ebenso texel-eingerastet)
  // statt Spieler-Pose; Default (hook inaktiv) = Spieler-Pose, bitgleich.
  const anchored = spec.hookActive ? snap(px, pz) : s;
  const g = groundY; // am Anker gemessen (fieldProbe)
  const eye = [anchored.x, g + Math.sin(tilt) * dist, anchored.z - Math.cos(tilt) * dist];
  // K2-Hook-Mathematik: mit Ziel auf die vertikale PROP-MITTE (Höhe aus
  // props.status.loaded, hier pyTop-pyBase); Default → setup.lift (Spieler-Pfad).
  const lookY = spec.hookActive ? g + (pyTop - pyBase) / 2 : g + CLOSEUP.lift;
  const target = [anchored.x, lookY, anchored.z];
  const f = norm3(sub3(target, eye));
  const r = norm3(cross3(f, [0, 1, 0]));
  const u = cross3(r, f);
  const tanHalf = Math.tan((CLOSEUP.fov * Math.PI) / 360);
  const aspect = spec.lowResW / spec.lowResH;
  const proj = (p) => {
    const d = sub3(p, eye);
    const z = dot3(d, f);
    if (z <= 0) return { x: NaN, y: NaN, z };
    return {
      x: dot3(d, r) / (z * tanHalf * aspect),
      y: dot3(d, u) / (z * tanHalf),
      z,
    };
  };
  const b = proj([px, pyBase, pz]);
  const t = proj([px, pyTop, pz]);
  if (!isFinite(b.x) || !isFinite(t.x)) {
    return { imKader: false, offscreen: true, heightFrac: 0, ndcX: NaN, ndcY: NaN, note: "hinter der Kamera" };
  }
  const ndcX = (b.x + t.x) / 2;
  const ndcY = (b.y + t.y) / 2;
  const heightFrac = Math.abs(b.y - t.y) / 2;
  const fullyOutside = (Math.abs(b.x) > 1 && Math.abs(t.x) > 1) || (Math.abs(b.y) > 1 && Math.abs(t.y) > 1);
  const imKader = Math.abs(ndcX) <= 1 && Math.abs(ndcY) <= 1;
  return {
    imKader,
    // Framing-Kriterium (VOR der Nachher-Messung fixiert, K1): Prop-Zentrum im
    // mittleren Kader-Band (|ndcX| ≤ 0.5, |ndcY| ≤ 0.75) — „am Bildrand“
    // (art-director-Befund FAIL 3/5) ist NICHT geframt.
    framed: imKader && Math.abs(ndcX) <= 0.5 && Math.abs(ndcY) <= 0.75,
    offscreen: Math.abs(ndcX) > 1 || Math.abs(ndcY) > 1 || fullyOutside,
    heightFrac: Math.round(heightFrac * 10000) / 10000,
    ndcX: Math.round(ndcX * 10000) / 10000,
    ndcY: Math.round(ndcY * 10000) / 10000,
    camDistM: Math.round(b.z * 100) / 100,
  };
}
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Zielhöhe aus propsStatus.loaded: „recipe(12×, h=0.83→0.60m)“ → 0.60. */
function targetHeightOf(name, loaded) {
  for (const s of loaded ?? []) {
    if (s.startsWith(`${name}(`)) {
      const m = s.match(/→([0-9.]+)m\)$/);
      if (m) return Number(m[1]);
    }
  }
  return null;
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
  await page.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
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

  const info = await page.evaluate(() => {
    window.__lf3d.setResolution(1280, 720);
    const si = window.__lf3d.sceneInfo();
    return {
      propSamples: si.propSamples,
      anchor: window.__lf3d.anchor,
      hasSetLookAt: typeof window.__lf3d.sight.setLookAt === "function",
      spec: window.__lf3d.kamera.spec(),
    };
  });
  result.hasSetLookAt = info.hasSetLookAt;
  if (HOOK && !info.hasSetLookAt) {
    result.errors.push("Hook aktiviert (--hook 1), aber window.__lf3d.sight.setLookAt fehlt (K2 nicht gebaut?)");
  }

  // 5 Ziel-Props: erste GLB-geladene Rezepte aus props.status.samples
  // (deterministisch in Sample-Reihenfolge).
  const propsParsed = result.propsStatus ? JSON.parse(result.propsStatus) : { loaded: [], samples: [] };
  const loadedNames = new Set(
    (propsParsed.loaded ?? []).map((s) => s.replace(/\(.*$/, "")),
  );
  const targets = (info.propSamples ?? [])
    .filter((s) => loadedNames.has(s.name))
    .slice(0, N_SHOTS);
  if (targets.length < N_SHOTS) {
    result.errors.push(`Nur ${targets.length} GLB-Ziele gefunden (${N_SHOTS} verlangt)`);
  }

  for (const s of targets) {
    const h = targetHeightOf(s.name, propsParsed.loaded) ?? 1.0;
    // Pose 1,0 m SÜDLICH des Props (Muster props-farben-Probe: Kamera schaut
    // von Süd → Prop liegt hinter dem Helden im Bild).
    const pose = { x: s.x, z: s.z - OFFSET_M };
    await page.evaluate(({ px, pz }) => {
      window.__lf3d.sight.setCamera("closeup");
      window.__lf3d.sight.setPose(px, pz);
      if (window.__lf3d.sight.setLookAt) window.__lf3d.sight.setLookAt(null);
    }, { px: pose.x, pz: pose.z });
    if (HOOK) {
      await page.evaluate((name) => {
        window.__lf3d.sight.setLookAt(name);
      }, s.name);
    }
    await settle();
    const file = join(OUT, `sight-lookat-${TAG}-${s.name.replaceAll(/[^a-z0-9-]/gi, "_")}.png`);
    await page.screenshot({ path: file });
    result.shots[s.name] = file;

    // Geometrie: Anker-/Boden-Höhen je Shot frisch aus der Seite holen.
    const geo = await page.evaluate(({ px, pz, lookActive }) => {
      const spec = window.__lf3d.kamera.spec();
      spec.hookActive = lookActive && spec.camName === "closeup";
      const anchor = spec.hookActive ? { x: px, z: pz } : { x: window.__lf3d.sight.player().x, z: window.__lf3d.sight.player().z };
      const groundY = window.__lf3d.fieldProbe(anchor.x, anchor.z).h;
      return { spec, groundY, player: window.__lf3d.sight.player() };
    }, { px: s.x, pz: s.z, lookActive: HOOK });

    const baseY = geo.groundY;
    result.metrics[s.name] = {
      prop: { x: s.x, z: s.z, heightM: h },
      pose,
      ...projMetrics(pose, geo.spec, geo.groundY, s.x, s.z, baseY, baseY + h),
    };
  }

  result.statusText = await page.evaluate(() =>
    document.getElementById("lf3d-status")?.textContent ?? null);
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) {
    result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  }

  // Auswertung (Verbindlichkeit: Grenze VOR der Messung festgelegt):
  // Vorher (hook=0): Befund dokumentieren — wie viele Shots FRAMEN das Prop
  //   (Kriterium s. projMetrics.framed; Erwartung ≈ art-director 3/5)?
  // Nachher (hook=1): AC 5/5 framed (Zentrum im Kader-Band).
  const inFrame = Object.values(result.metrics).filter((m) => m.imKader).length;
  const framed = Object.values(result.metrics).filter((m) => m.framed).length;
  result.summary = { shots: Object.keys(result.metrics).length, imKader: inFrame, framed, target: HOOK ? N_SHOTS : null };
  if (HOOK && framed < N_SHOTS) {
    result.errors.push(`Hook: nur ${framed}/${N_SHOTS} Shots mit Prop geframt (AC 5/5)`);
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid
  && result.propsStatus !== null
  && Object.keys(result.metrics).length > 0;

writeFileSync(join(OUT, `sight-lookat-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  tag: TAG,
  hook: HOOK,
  summary: result.summary,
  metrics: result.metrics,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);
