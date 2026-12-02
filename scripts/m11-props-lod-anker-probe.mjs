#!/usr/bin/env node
/**
 * m11-props-lod-anker-probe.mjs — Lane m11-render3d-props-lod-anker (K0/K2).
 *
 * Messung des MITWANDERNDEN LOD-Ankers im ECHTEN Browser-Pfad
 * (`/src/render3d/index.html?mock=1&probe=1`, native 1280x720). Der Mock-Pfad
 * ist nötig, weil der Spieler dort per `__lf3d.sight.setPose(x,z)` teleportiert
 * werden kann (bei `?sim=bind` gilt die Sim-Pose, setPose bewegt nur die
 * Kamera — Werkzeug-Grenze der Vorgänger-Lane). Props-Pfad/Bake/Renderer sind
 * derselbe; nur Gegner/HUD-Inhalte fehlen. Alle Tore sind RELATIV (vorher vs.
 * nachher, gleicher Modus) — kein absoluter M25-Vergleich.
 *
 * Gemessen wird je Station:
 *  - Ring-Quote 45–60 m um den SPIELER = behaltene Instanzen / Kandidaten.
 *    Kandidaten werden im Page-Kontext aus DENSELBEN puren Weltgen-Funktionen
 *    rekonstruiert, die der Build nutzt (placeProps + Budget-Auswahl +
 *    bindingOffsetPosition + Extras) — Build-Anker = Startpose des Spielers.
 *  - Nahband ≤ 8 m: behaltene vs. Kandidaten (Diff MUSS 0 sein).
 *  - renderer.info (Calls/Dreiecke, Median aus 5 Samples) + fps (rAF).
 *  - Szenen-Kind-A/B (Kind ausblenden → Delta Calls/Tris) an Station 1.
 *  - PNG 1280x720 an Station 1 und nach 240 m.
 *
 * Die Prop-Fläche ist 128 m (FIELD_M): ein gerader +X-Lauf über 240 m liegt
 * außerhalb. Der Lauf ist deshalb ein +X/+Z-Zickzack INNERHALB des Feldes; die
 * Stationen liegen bei 0 / 120 / 240 m Wegstrecke, zusätzlich die Feldecke
 * (maximale Anker-Distanz im Feld). Beleg: Ring-Quote muss über den GESAMTEN
 * Lauf konstant bleiben (Follow-Anker) statt mit der Anker-Distanz zu fallen.
 *
 * KEIN Echtzeit-/FPS-Lastlauf im Sinne von perf/fullrun → ohne flock.
 * Aufruf: node scripts/m11-props-lod-anker-probe.mjs [--tag before] [--out DIR]
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const TAG = arg("tag", "before");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-props-lod-anker")));
const REPO = resolve(import.meta.dirname, "..");
const PORT = 6800 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const VIEWPORT = { width: 1280, height: 720 };

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  const hit = readdirSync(FORGE).find((d) => d.includes(`-${name}-`));
  return hit ?? null;
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

/**
 * Lauf-Pfad (Wegstrecke in m, Startpunkt = Build-Anker). Zickzack im Feld:
 * +X 56 m, +Z 56 m, −X 112 m, −Z 16 m = 240 m. Stationen 0/120/240 m; die
 * Feldecke (Wegstrecke 224 m) ist die maximale Anker-Distanz im Feld.
 */
function legsFor(ax, az) {
  return [
    { from: [ax, az], to: [ax + 56, az] },
    { from: [ax + 56, az], to: [ax + 56, az + 56] },
    { from: [ax + 56, az + 56], to: [ax - 56, az + 56] },
    { from: [ax - 56, az + 56], to: [ax - 56, az + 40] },
  ];
}
function poseAt(distM, ax, az) {
  let rest = distM;
  const legs = legsFor(ax, az);
  for (const leg of legs) {
    const [x0, z0] = leg.from;
    const [x1, z1] = leg.to;
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (rest <= len) {
      const t = len === 0 ? 0 : rest / len;
      return { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t };
    }
    rest -= len;
  }
  const [x1, z1] = legs[legs.length - 1].to;
  return { x: x1, z: z1 };
}

const STATIONS = [
  { name: "start", distM: 0 },
  { name: "m120", distM: 120 },
  { name: "ecke224", distM: 224 },
  { name: "m240", distM: 240 },
];
/** Zwischenproben (16-m-Raster) für die Konstanz-Kurve. */
const SAMPLES = Array.from({ length: 16 }, (_, i) => i * 16);

const result = {
  tag: TAG,
  entry: `${BASE}/src/render3d/index.html?mock=1&probe=1`,
  viewport: VIEWPORT,
  mode: "mock (Spieler per sight.setPose teleportierbar; Props-Pfad identisch)",
  buildAnchor: null,
  rendererString: null,
  rendererValid: false,
  candidates: null,
  propsStatus: null,
  stations: [],
  samples: [],
  sceneKinds: [],
  errors: [],
  pass: false,
};

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("dev server nicht bereit");
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: VIEWPORT });

  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = glbJobDir(name);
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });

  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html?mock=1&probe=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__lf3d), null, { timeout: 60000 });
  const propsStatus = await page.evaluate(async () => {
    try { return await window.__lf3d.propsReady; } catch (e) { return { error: String(e) }; }
  });
  result.propsStatus = {
    loaded: propsStatus?.loaded?.length ?? -1,
    failed: (propsStatus?.failed ?? []).length,
    glbInstances: propsStatus?.glbInstances ?? -1,
    fallbackInstances: propsStatus?.fallbackInstances ?? -1,
    lodSkipped: propsStatus?.lodSkipped ?? -1,
  };
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  await page.evaluate((res) => window.__lf3d.setResolution(res[0], res[1]), [VIEWPORT.width, VIEWPORT.height]);
  await page.evaluate(() => window.__lf3d.sight.setCamera("game"));

  function settle(frames = 20) {
    return page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  // Build-Anker = Spieler-STARTPOSITION (Mock setzt sim.playerX/Z auf den Anker).
  const buildAnchor = await page.evaluate(() => window.__lf3d.sight.player());
  result.buildAnchor = { x: buildAnchor.x, z: buildAnchor.z };

  // Kandidaten (vor LOD) aus denselben puren Weltgen-Funktionen rekonstruieren.
  result.candidates = await page.evaluate(async ({ ax, az }) => {
    const g = await import("/src/render3d/propsGltf.ts");
    const w = await import("/src/worldgen/props.ts");
    const wf = await import("/src/render3d/worldfield.ts");
    const moor = await import("/assets/world/moor-set.ts");
    const ruins = await import("/assets/world/ruins-set.ts");
    const all = [
      ...w.placeProps(wf.FIELD, g.PROP_WORLDGEN_SEED, moor.MOOR_SET),
      ...w.placeProps(wf.FIELD, g.PROP_WORLDGEN_SEED, ruins.RUINS_SET),
    ];
    const byType = new Map();
    for (const inst of all) {
      const list = byType.get(inst.typeId);
      if (list) list.push(inst);
      else byType.set(inst.typeId, [inst]);
    }
    const out = [];
    // GLB-Typen: GETEILTE Budget-Auswahl wie im Build (alle Typen zusammen).
    const cand = [];
    for (const [typeId, list] of [...byType.entries()].sort()) {
      if (typeId === g.PROP_BAKE_EXCLUDED_TYPE) continue;
      const b = g.resolvePropBinding(typeId);
      if (b.kind !== "glb") continue;
      for (const inst of list) cand.push({ typeId, inst, tris: b.tris });
    }
    const budget = g.selectInstancesWithinBudget(cand, g.PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, { anchorX: ax, anchorZ: az });
    for (const c of budget.chosen) {
      const p = g.bindingOffsetPosition(c.typeId, c.inst.x, c.inst.y);
      out.push({ key: c.typeId, x: p.x, z: p.z });
    }
    // Fallback-Typen: alle Worldgen-Positionen (Build filtert dann per LOD).
    for (const [typeId, list] of [...byType.entries()].sort()) {
      if (typeId === g.PROP_BAKE_EXCLUDED_TYPE) continue;
      if (g.resolvePropBinding(typeId).kind === "glb") continue;
      for (const inst of list) {
        const p = g.bindingOffsetPosition(typeId, inst.x, inst.y);
        out.push({ key: typeId, x: p.x, z: p.z });
      }
    }
    // Extras (Baum/Laterne/Wandfuß) — Platzierung am BUILD-Anker (unverändert).
    for (const e of g.PROP_GLB_EXTRAS) {
      const spots = e.wandfuss
        ? g.placeWallFootInstances(e.clusters ?? 2, e.perCluster ?? 2, e.seed, e.rMin, e.rMax)
        : g.placeInstances(e.count, e.rMin, e.rMax, e.seed, ax, az);
      for (const sp of spots) out.push({ key: e.name, x: sp.x, z: sp.z });
    }
    const propsMod = await import("/src/render3d/props.ts");
    return {
      count: out.length,
      budgetSkipped: budget.skipped,
      structureKeys: [...new Set(out.map((c) => c.key))].filter((k) => propsMod.propLodStruktur(k)),
      list: out,
    };
  }, { ax: buildAnchor.x, az: buildAnchor.z });

  /** Behaltene Instanzen (Registry-Meshes des Builds) + Nahband-Diff. */
  async function measureAt(pose, { withFps = false, withKinds = false, shot = null } = {}) {
    await page.evaluate(({ x, z }) => window.__lf3d.sight.setPose(x, z), pose);
    await settle(24);
    const kept = await page.evaluate(() => {
      const props = window.__lf3dProps;
      const kept = [];
      props.group.traverse((o) => {
        if (!o.isInstancedMesh) return;
        if (!/^prop(fb|extra)?:/.test(o.name)) return;
        if (o.name === "prop:moor_mushroom") return; // Bake-Ausnahme, kein LOD
        const key = o.name.replace(/^prop(fb|extra)?:/, "");
        const a = o.instanceMatrix.array;
        for (let s = 0; s < o.count; s++) kept.push([a[s * 16 + 12], a[s * 16 + 14], key]);
      });
      return kept;
    });
    const info = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const samples = [];
      for (let i = 0; i < 5; i++) {
        await sleep(60);
        const r = window.__lf3d.info.render;
        samples.push({ calls: r.calls, triangles: r.triangles });
      }
      const med = (k) => samples.map((s) => s[k]).sort((a, b) => a - b)[2];
      return { calls: med("calls"), triangles: med("triangles") };
    });
    let fps = null;
    if (withFps) {
      fps = await page.evaluate(() => new Promise((res) => {
        const dts = [];
        let last = performance.now();
        let n = 0;
        function tick(now) {
          if (n > 10) dts.push(now - last);
          last = now;
          if (++n < 130) requestAnimationFrame(tick);
          else {
            const s = dts.sort((a, b) => a - b);
            const p = (q) => s[Math.min(s.length - 1, Math.floor(s.length * q))];
            res({ p50: p(0.5), p95: p(0.95), fpsMin: 1000 / p(0.95) });
          }
        }
        requestAnimationFrame(tick);
      }));
    }
    let kinds = null;
    if (withKinds) {
      const base = info;
      kinds = await page.evaluate(async (baseInfo) => {
        const scene = window.__lf3dProps.group.parent;
        const out = [];
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const settleFrames = (f) => new Promise((res) => {
          let n = 0;
          function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
          requestAnimationFrame(tick);
        });
        for (let ci = 0; ci < scene.children.length; ci++) {
          const child = scene.children[ci];
          const was = child.visible;
          child.visible = false;
          await settleFrames(6);
          await sleep(30);
          const r = window.__lf3d.info.render;
          child.visible = was;
          out.push({
            index: ci, type: child.type, name: child.name || null, isLight: Boolean(child.isLight),
            deltaCalls: baseInfo.calls - r.calls, deltaTris: baseInfo.triangles - r.triangles,
          });
        }
        await settleFrames(10);
        return out;
      }, base);
    }
    let png = null;
    if (shot) {
      const data = await page.evaluate(() => new Promise((res) => {
        let n = 0;
        function tick() { if (++n < 8) return requestAnimationFrame(tick); res(document.querySelector("canvas").toDataURL("image/png")); }
        requestAnimationFrame(tick);
      }));
      png = resolve(OUT, shot);
      writeFileSync(png, Buffer.from(data.split(",")[1], "base64"));
    }
    // Nur LOD-gedünnte Typen zählen (Struktur-Typen sind per Vertrag exempt —
    // Zäune/Mauern bleiben vollständig; sie würden die Quote künstlich heben).
    const struktur = new Set(result.candidates.structureKeys);
    const cand = result.candidates.list.filter((c) => !struktur.has(c.key));
    const keptLod = kept.filter((k) => !struktur.has(k[2]));
    const band = (x, z, r0, r1) => cand.reduce((n, c) => {
      const d = Math.hypot(c.x - x, c.z - z);
      return n + (d >= r0 && d < r1 ? 1 : 0);
    }, 0);
    const keptBand = (x, z, r0, r1) => keptLod.reduce((n, k) => {
      const d = Math.hypot(k[0] - x, k[1] - z);
      return n + (d >= r0 && d < r1 ? 1 : 0);
    }, 0);
    const ringCand = band(pose.x, pose.z, 45, 60);
    const ringKept = keptBand(pose.x, pose.z, 45, 60);
    return {
      pose,
      ring: { cand: ringCand, kept: ringKept, quote: ringCand ? Math.round((ringKept / ringCand) * 1000) / 1000 : null },
      nah8: { cand: band(pose.x, pose.z, 0, 8), kept: keptBand(pose.x, pose.z, 0, 8) },
      keptTotal: kept.length,
      info,
      fps,
      kinds,
      png,
      lodAnchor: await page.evaluate(() => {
        const s = window.__lf3dProps?.lodAnchorStatus;
        return s ? { ...s } : null;
      }),
    };
  }

  // Zwischenproben: Ring-Quote und Anchor-Status über den ganzen Lauf.
  for (const distM of SAMPLES) {
    const pose = poseAt(distM, buildAnchor.x, buildAnchor.z);
    const r = await measureAt(pose);
    result.samples.push({ distM, pose, ring: r.ring, nah8: r.nah8, lodAnchor: r.lodAnchor });
  }
  for (const st of STATIONS) {
    const pose = poseAt(st.distM, buildAnchor.x, buildAnchor.z);
    const r = await measureAt(pose, {
      withFps: st.name === "start" || st.name === "m240",
      withKinds: st.name === "start",
      shot: st.name === "start" ? `props-lod-anker-${TAG}-start-1280.png`
        : st.name === "m240" ? `props-lod-anker-${TAG}-m240-1280.png` : null,
    });
    result.stations.push({ name: st.name, distM: st.distM, ...r });
  }

  // Gates relativ zur Startstation.
  const start = result.stations.find((s) => s.name === "start");
  const qStart = start?.ring.quote ?? null;
  result.gates = {
    ringQuoteStart: qStart,
    ringQuoteMin: Math.min(...result.stations.map((s) => s.ring.quote ?? 0)),
    ringQuoteDeltaMax: Math.max(...result.stations.map((s) => Math.abs((s.ring.quote ?? 0) - (qStart ?? 0)))),
    ringQuoteDurchLaufMin: Math.min(...result.samples.map((s) => s.ring.quote ?? 0)),
    ringGate: qStart !== null && result.stations.every((s) => (s.ring.quote ?? 0) >= qStart - 0.05),
    nah8DiffMax: Math.max(...result.stations.map((s) => Math.abs(s.nah8.kept - s.nah8.cand))),
    callsStart: start?.info.calls ?? null,
    callsMax: Math.max(...result.stations.map((s) => s.info.calls)),
    trisStart: start?.info.triangles ?? null,
    trisMax: Math.max(...result.stations.map((s) => s.info.triangles)),
    fpsMinStart: start?.fps?.fpsMin ?? null,
    fpsMinM240: result.stations.find((s) => s.name === "m240")?.fps?.fpsMin ?? null,
  };
  result.pass =
    result.errors.length === 0 && result.rendererValid &&
    Boolean(start) && result.gates.nah8DiffMax === 0 && (start?.info.triangles ?? 0) > 0;

  const jsonPath = resolve(OUT, `props-lod-anker-${TAG}.json`);
  writeFileSync(jsonPath, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({
    tag: TAG,
    pass: result.pass,
    rendererString: result.rendererString,
    buildAnchor: result.buildAnchor,
    candidates: result.candidates?.count,
    stations: result.stations.map((s) => ({
      name: s.name, distM: s.distM, pose: s.pose,
      ring: s.ring, nah8: s.nah8, calls: s.info.calls, tris: s.info.triangles,
      fpsMin: s.fps?.fpsMin ?? null, lodAnchor: s.lodAnchor,
    })),
    gates: result.gates,
    samples: result.samples.map((s) => ({ distM: s.distM, ring: s.ring.quote, rebuilds: s.lodAnchor?.rebuilds ?? null })),
    errors: result.errors,
    json: jsonPath,
  }, null, 2));
  process.exit(result.pass ? 0 : 1);
} catch (err) {
  result.errors.push(String(err));
  console.error(JSON.stringify({ tag: TAG, pass: false, errors: result.errors, result }, null, 2));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
  await new Promise((res) => {
    if (vite.exitCode !== null) return res(undefined);
    const t = setTimeout(() => res(undefined), 2000);
    vite.once("close", () => { clearTimeout(t); res(undefined); });
  });
}
