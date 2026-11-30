#!/usr/bin/env node
/**
 * m11-propsgltf-instancing-probe.mjs — Lane m11-render3d-propsgltf-instancing
 * (K1 Vorher / K3 Nachher).
 *
 * Misst auf der Gerätestufe A (Buffer 2560×1600, wie scripts/m11-proto-device.mjs
 * Stufe A) die Draw-Call-/Dreiecks-Last der Props-Gruppe (propsGltf.ts):
 *   - renderer.info.render.calls/triangles (letzter gerenderter Frame, Total)
 *   - props.group-Beitrag (gemessen: Gruppe verstecken → Call-Delta)
 *   - Sil-Layer-Beitrag (moonRimSil-Gruppe verstecken → Call-Delta)
 *   - JE Mesh (prop:<typeId> / propfb:<typeId> / propextra:<name>, Sil-Zwillinge
 *     über Geometrie-UUID zugeordnet): Call-Delta + Tris je Instanz + Instanzzahl
 *   - propsReady-Status (loaded/failed/failedLoads/Instances/budgetSkipped)
 *   - WebGL-Renderer-String (Pflicht; SwiftShader/llvmpipe = FAIL, Regel 6)
 *   - Nahband-Screenshot (Kontaktbogen vor/nach, Abnahme)
 *
 * KEINE FPS-/Zeit-Messung → ohne flock (Regel: Mess-Sperre nur für FPS/Echtzeit).
 * GLB-Versorgung wie der Dist-Build (vite.config.ts Kopier-Plan): Override
 * gewinnt, sonst neuester Forge-Job je Rezept — Route-Interception im Dev-Server.
 *
 * Aufruf:
 *   node scripts/m11-propsgltf-instancing-probe.mjs --label vorher \
 *     --out ~/games/.evidence/m11-render3d-propsgltf-instancing/probe-vorher.json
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

const LABEL = arg("label", "run");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-propsgltf-instancing/probe.json")));
const PORT = 6500 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}`;
const REPO = process.cwd();

// Gerätestufe A (m11-proto-device-r2): Buffer 2560×1600, CSS fullscreen.
const STAGE = { w: 2560, h: 1600, scale: "1.0 (native, Stufe A)" };

/** GLB-Job-Verzeichnisse (Schmiede) — neuester Job je Rezept gewinnt. */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  const hits = readdirSync(FORGE).filter((d) => d.includes(`-${name}-`)).sort();
  return hits.length ? hits[hits.length - 1] : null;
}

/** Overrides wie vite.config.ts PROP_GLB_OVERRIDES (600-Tris-Leuchtpilz gepinnt). */
const GLB_OVERRIDES = {
  "moor-leuchtpilz": "public/v2/props/override/moor-leuchtpilz.glb",
};

function glbBytes(name) {
  const ov = GLB_OVERRIDES[name];
  if (ov && existsSync(join(REPO, ov))) return readFileSync(join(REPO, ov));
  const dir = glbJobDir(name);
  if (dir && existsSync(join(FORGE, dir, `${name}.glb`))) return readFileSync(join(FORGE, dir, `${name}.glb`));
  const pub = join(REPO, "public/v2/props", `${name}.glb`);
  if (existsSync(pub)) return readFileSync(pub);
  return null;
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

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

const result = {
  lane: "m11-render3d-propsgltf-instancing",
  label: LABEL,
  t: new Date().toISOString(),
  stage: STAGE,
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  total: null,
  measured: {},
  inventory: [],
  jsErrors: [],
  shot: null,
  pass: false,
};

let browser = null;
try {
  mkdirSync(join(OUT, ".."), { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: STAGE.w, height: STAGE.h } });

  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const b = glbBytes(name);
    if (!b) return route.fulfill({ status: 404, body: "unbekannt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: b });
  });

  const page = await context.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return; // Ressourcen-404s separat
    result.jsErrors.push(`console: ${m.text()}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html?sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__lf3d), null, { timeout: 60000 });
  await page.waitForFunction(() => Boolean(globalThis.__lf3dProps?.status?.ready), null, { timeout: 60000 });

  // Gerätestufe A schalten (Buffer + CSS fullscreen) und F frames setzen lassen.
  await page.evaluate(([w, h]) => {
    window.__lf3d.setResolution(w, h);
    const c = document.querySelector("canvas");
    c.style.width = `${window.innerWidth}px`;
    c.style.height = `${window.innerHeight}px`;
  }, [STAGE.w, STAGE.h]);
  await page.evaluate(() => new Promise((res) => { let n = 0; const t = () => { if (++n >= 90) res(); else requestAnimationFrame(t); }; requestAnimationFrame(t); }));

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !!result.rendererString && !/swiftshader|llvmpipe|software|unknown/i.test(result.rendererString);

  result.propsStatus = await page.evaluate(() => {
    const s = globalThis.__lf3dProps.status;
    return {
      loaded: s.loaded, failed: s.failed, failedLoads: s.failedLoads,
      glbInstances: s.glbInstances, fallbackInstances: s.fallbackInstances,
      budgetSkipped: s.budgetSkipped,
      instanceCountByRecipe: Object.fromEntries(Object.entries(s.instances).map(([k, v]) => [k, v.length])),
      moonRimBind: globalThis.__lf3dProps.moonRimBind,
      moonRimSilMetrics: globalThis.__lf3dProps.moonRimSil?.metrics ?? null,
    };
  });

  // Inventar: alle gerenderten Meshes der Props-Gruppe (+ Sil-Zwillinge).
  result.inventory = await page.evaluate(() => {
    const group = globalThis.__lf3dProps.group;
    const trisPer = (geo) => (geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3);
    const out = [];
    const silGroup = globalThis.__lf3dProps.moonRimSil?.group ?? null;
    for (const child of group.children) {
      if (!child.isInstancedMesh && !child.isMesh) continue;
      const isSil = silGroup != null && (child.parent === silGroup || child.material.isShaderMaterial === true);
      out.push({
        name: child.name || "(unnamed)",
        kind: isSil ? "sil" : !child.isInstancedMesh ? "baked" : child.name.startsWith("propfb:") ? "fallback" : child.name.startsWith("propextra:") ? "extra" : "glb",
        visible: child.visible,
        instances: child.isInstancedMesh ? child.count : 1,
        trisPerInstance: Math.round(trisPer(child.geometry)),
        castShadow: child.castShadow,
        geometryUuid: child.geometry.uuid,
        material: child.material.type,
      });
    }
    // Sil-Zwillinge ihrem Requisit-Mesh zuordnen (Geometrie-UUID).
    const byUuid = new Map(out.filter((m) => m.kind !== "sil").map((m) => [m.geometryUuid, m.name]));
    for (const m of out) if (m.kind === "sil") m.propMesh = byUuid.get(m.geometryUuid) ?? "?";
    return out;
  });

  // Gemessene Call-Deltas: Total, props.group versteckt, Sil-Gruppe versteckt,
  // dann je Mesh (Name) — jeweils 2 rAF nach dem Umschalten messen.
  result.measured = await page.evaluate(async (names) => {
    const raf2 = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const read = () => ({ calls: window.__lf3d.info.render.calls, tris: window.__lf3d.info.render.triangles });
    // Mond-Schattenpass taktaufgelöst (MOON_SHADOW_TAKT=2, lights.ts K2
    // schatten-budget): je Sample-Frame läuft der Pass zufällig mit/ohne →
    // Ein-Frame-Deltas wären nicht deterministisch (Beleg w2-K3: propsTrisDelta
    // 304326 vs 371012 je nach Takt-Phase). MESS-VERTRAG: 3 Samples, MINIMUM
    // je Messung = der stabile Haupt-Pass ohne Schattenpass — identisch zur
    // Baseline-Konvention (probe-vorher.json).
    const readMin = async () => {
      let best = read();
      for (let i = 0; i < 2; i++) {
        await raf2();
        const s = read();
        if (s.calls < best.calls || (s.calls === best.calls && s.tris < best.tris)) best = s;
      }
      return best;
    };
    const group = globalThis.__lf3dProps.group;
    const silGroup = globalThis.__lf3dProps.moonRimSil?.group ?? null;
    const out = {};
    await raf2();
    out.total = await readMin();
    const hide = async (obj, key) => {
      if (!obj) { out[key] = { error: "not found" }; return; }
      const v = obj.visible; obj.visible = false;
      await raf2();
      out[key] = await readMin();
      obj.visible = v;
      await raf2();
    };
    await hide(group, "propsHidden");
    await hide(silGroup, "silHidden");
    const find = (n) => { const r = []; group.traverse((o) => { if (o.name === n) r.push(o); }); return r[0]; };
    for (const n of names) await hide(find(n), `mesh:${n}`);
    return out;
  }, result.inventory.map((m) => m.name));

  // Nahband-Screenshot (Kontaktbogen vor/nach).
  const shotPath = OUT.replace(/\.json$/, `-${LABEL}-nahband.png`);
  const shot = await page.screenshot({ type: "png" });
  writeFileSync(shotPath, shot);
  result.shot = shotPath;

  result.total = result.measured.total;
  result.pass =
    result.rendererValid &&
    result.jsErrors.length === 0 &&
    result.propsStatus != null &&
    result.measured.total?.calls > 0;

  writeFileSync(OUT, JSON.stringify(result, null, 2));

  // Konsolen-Zusammenfassung: Deltas je Mesh.
  const delta = (key) => (result.measured.total && result.measured[key] && result.measured[key].calls != null
    ? result.measured.total.calls - result.measured[key].calls : null);
  console.log(JSON.stringify({
    label: LABEL, renderer: result.rendererString, rendererValid: result.rendererValid,
    totalCalls: result.total?.calls, totalTris: result.total?.tris,
    propsDelta: delta("propsHidden"), silDelta: delta("silHidden"),
    jsErrors: result.jsErrors.length, pass: result.pass, out: OUT,
  }, null, 2));
  const perMesh = result.inventory.map((m) => ({
    name: m.name, kind: m.kind, delta: delta(`mesh:${m.name}`), instances: m.instances,
    tris: m.instances * m.trisPerInstance, castShadow: m.castShadow,
  }));
  console.log("Per-Mesh-Deltas:", JSON.stringify(perMesh, null, 1));
  process.exitCode = result.pass ? 0 : 1;
} catch (e) {
  result.jsErrors.push(`probe: ${e.message}`);
  writeFileSync(OUT, JSON.stringify(result, null, 2));
  console.error("PROBE-FAIL:", e);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  vite.kill("SIGTERM");
}
