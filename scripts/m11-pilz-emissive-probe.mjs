/**
 * m11-pilz-emissive-probe.mjs — Lane m11-render3d-pilz-emissive.
 *
 * (a) Snapshot der Emissive-Werte der Pilz-Props aus src/render3d/props.ts als
 *     JSON-Beleg (vorher/nachher), gegen die gepinnten Pin-Ziele der Lane
 *     m11-render3d-leuchtpilz-glow (K2): türkis-Familie Hue 165–200°,
 *     Intensität 0.9.
 * (b) Nah-Shot-Modus (--shots <dir>): stellt die Kamera an echte
 *     moor-leuchtpilz-Instanzen (Status-Hook, Muster der Lane
 *     m11-render3d-pilz-tris-budget: setCamera("game") + setPose) und misst
 *     je Nah-Shot den türkis-Anteil (gepinnte Definition der tuerkis-Lanes:
 *     HSV-Hue 165–200°, sat ≥ 0.25, val ≥ 50) + near-white + lumaMean —
 *     Sichtbeleg, dass der Emissive-Term der Pilz-Props im Frame ankommt.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-pilz-emissive/ (kein Deliverable);
 * NUR Abnahme-Shots nach shots/abnahme/ (git, explizit adden).
 * Mess-Skript-Regel (Argus): EINMAL bauen, laufen lassen, einfrieren —
 * max. 2 Edit-Iterationen (gitHead-Fix, Nah-Shot-Modus), dann verbindlich
 * auswerten.
 *
 * (c) Licht-Inventar-Modus (--lights, Lane m11-render3d-pilz-emissive-const K1/K4):
 *     Zielszene-Harness (feste URL-Parameter ?res=host&sim=bind), Inventar aller
 *     leuchtenden Pilz-InstancedMeshes (Emissive je Mesh, Instanzen), Snapshot
 *     der uPilzLights-Gewichte (w) je Slot und Anzahl aktiver Cluster. Pose wird
 *     deterministisch zwischen Pilz-Clustern gesetzt (Band 4–14 m, Pin
 *     PILZ_LIGHT_MIN_PLAYER_DIST/RADIUS). Erwartung VOR Fix: 0 aktive Cluster,
 *     alle 3 Slots w=0 (isPilzMesh vergleicht 0x3fd0c9, Runtime hat 0x59ffe6).
 *     Belege nach ~/games/.evidence/m11-render3d-pilz-emissive-const/.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { execSync } from "node:child_process";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);
const LABEL = arg("label", "before");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-pilz-emissive-const")));
const SHOTS = arg("shots", null);
const LOOKAT = hasFlag("lookat");
const LIGHTS = hasFlag("lights");
const DIST = resolve(arg("dist", "dist"));
// sim=bind: Spielerposition gehört der ECHTEN Sim (main.ts: „nichts überschreiben")
// → uPilzLights folgt dem wandernden Sim-Spieler, Pose-Scan wirkt nicht (Varianz-
// quelle, Lauf 1 vs 2). Default für --lights daher Mock-Sim: dort setzt
// sight.setPose sim.playerX/Z (main.ts else-if pose) → deterministisch je Pose.
const SIM = arg("sim", LIGHTS && !arg("sim", null) ? "mock" : "bind");
const VW = 1280;
const VH = 720;
const PILZ_RECIPE = "moor-leuchtpilz";

const propsSrc = readFileSync("src/render3d/props.ts", "utf8");

function grab(name) {
  const m = propsSrc.match(new RegExp(`export const ${name} = (0x[0-9a-fA-F]+|[0-9.]+);`));
  if (!m) throw new Error(`Konstante ${name} nicht gefunden`);
  return m[1].startsWith("0x") ? Number(m[1]) : Number(m[1]);
}
function hsvOf(hex) {
  const r = ((hex >> 16) & 0xff) / 255, g = ((hex >> 8) & 0xff) / 255, b = (hex & 0xff) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const hue = mx === mn ? 0 : mx === r ? (((g - b) / d) * 60 + 360) % 360
    : mx === g ? ((b - r) / d) * 60 + 120 : ((r - g) / d) * 60 + 240;
  return { hueDeg: Math.round(hue * 100) / 100, sat: mx === 0 ? 0 : Math.round((d / mx) * 1000) / 1000, val: Math.round(mx * 255) };
}
function hexStr(hex) {
  return "#" + [hex >> 16, (hex >> 8) & 0xff, hex & 0xff].map((v) => v.toString(16).padStart(2, "0")).join("");
}

const PROP_PILZ_EMISSIVE = grab("PROP_PILZ_EMISSIVE");
const PROP_PILZ_EMISSIVE_INTENSITY = grab("PROP_PILZ_EMISSIVE_INTENSITY");
const PROP_ZIEL_PILZ_HUT = grab("PROP_ZIEL_PILZ_HUT");

// Wiring-Beleg: wo werden die Werte an Materialien gebunden (propsGltf.ts)?
const gltfSrc = readFileSync("src/render3d/propsGltf.ts", "utf8");
const wiring = {
  zielEmissiveCallSites: (gltfSrc.match(/emissive: zielEmissive\(typ\)/g) ?? []).length,
  fallbackEmissiveCallSites: (gltfSrc.match(/emissive: fb\.emissive/g) ?? []).length,
  PROP_PILZ_EMISSIVE_INTENSITY_refs: (gltfSrc.match(/PROP_PILZ_EMISSIVE_INTENSITY/g) ?? []).length,
};

// Pin-Ziele der Lane m11-render3d-leuchtpilz-glow (K2, gepinnt).
const PINS = { hueDeg: [165, 200], intensity: 0.9 };
const em = hsvOf(PROP_PILZ_EMISSIVE);
const result = {
  script: "scripts/m11-pilz-emissive-probe.mjs",
  label: LABEL,
  shotsMode: !!SHOTS,
  at: new Date().toISOString(),
  cwd: process.cwd(),
  gitHead: execSync("git rev-parse HEAD", { encoding: "utf8" }).trim(),
  pins: PINS,
  values: {
    PROP_PILZ_EMISSIVE: { hex: hexStr(PROP_PILZ_EMISSIVE), int: PROP_PILZ_EMISSIVE, hsv: em },
    PROP_PILZ_EMISSIVE_INTENSITY,
    PROP_ZIEL_PILZ_HUT: { hex: hexStr(PROP_ZIEL_PILZ_HUT), hsv: hsvOf(PROP_ZIEL_PILZ_HUT) },
  },
  wiring,
  checks: [
    { check: "hue-in-tuerkis-familie-165-200", pass: em.hueDeg >= PINS.hueDeg[0] && em.hueDeg <= PINS.hueDeg[1], actual: em.hueDeg },
    { check: "intensity-0.9", pass: PROP_PILZ_EMISSIVE_INTENSITY === PINS.intensity, actual: PROP_PILZ_EMISSIVE_INTENSITY },
    { check: "emissive-wired-in-propsgltf", pass: wiring.zielEmissiveCallSites >= 2, actual: wiring.zielEmissiveCallSites },
  ],
  pilzInstances: null,
  pilzLightRig: null,
  shots: {},
  metricsByShot: {},
  rendererString: null,
  rendererValid: false,
  errors: [],
};

// Gepinnte Nah-Shot-Metrik (identisch zur tuerkis-korridor-Probe).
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
      let n = 0; let nw = 0; let lum = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (Math.min(r, g, b) >= NW) nw++;
        lum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const mx = Math.max(r, g, b);
        if (mx < VAL) continue;
        const d = mx - Math.min(r, g, b);
        if (mx === 0 || d / mx < SAT) continue;
        const hu = mx === r ? ((g - b) / d * 60 + 360) % 360 : mx === g ? (b - r) / d * 60 + 120 : (r - g) / d * 60 + 240;
        if (hu < H[0] || hu > H[1]) continue;
        n++;
      }
      const tot = w * h;
      res({ turkisSharePct: Math.round((100 * n / tot) * 100) / 100, turkisPixel: n,
        nearWhitePct: Math.round((100 * nw / tot) * 10000) / 100,
        lumaMean: Math.round(lum / tot * 10) / 10 });
    });
  })
`;

async function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

if (SHOTS || LIGHTS) {
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
    process.exit(1);
  }
  const port = 5700 + Math.floor(Math.random() * 300);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  let browser = null;
  try {
    mkdirSync(OUT, { recursive: true });
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });
    for (let i = 0; i < 100; i++) {
      try { const r = await fetch(`${base}/render3d/index.html`); if (r.ok) break; } catch { /* bereit */ }
      await new Promise((r) => setTimeout(r, 100));
      if (i === 99) throw new Error("statischer Server nicht bereit");
    }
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
    const simQuery = SIM === "mock" ? "mock=1" : "sim=bind";
    await page.goto(`${base}/render3d/index.html?res=host&${simQuery}`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").length > 0,
      { timeout: 20000 },
    );
    // 90 Frames setzen (Laternen-Hook-Shader kompilieren lazy, Puls-Einschwingen).
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      const tick = () => { if (++n < 90) requestAnimationFrame(tick); else res(n); };
      requestAnimationFrame(tick);
    }));
    result.rendererString = await page.evaluate(() => window.__lf3d?.rendererString ?? "hook fehlt");
    result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
    if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

    const statusText = await page.evaluate(async () => {
      const s = await window.__lf3d.propsReady;
      return JSON.parse(JSON.stringify(s));
    });
    const instances = statusText?.instances?.[PILZ_RECIPE] ?? [];
    result.pilzInstances = instances.length;

    // ── (c) Licht-Inventar-Modus (--lights): Pilz-Meshes/Emissive/Cluster/ ─────
    //     uPilzLights-Gewichte im Zielszene-Harness. Pose deterministisch im
    //     Auswahl-Band (4–14 m) zwischen echten Pilz-Clustern.
    const frames = (n) => page.evaluate((cnt) => new Promise((res) => {
      let k = 0;
      const tick = () => { if (++k < cnt) requestAnimationFrame(tick); else res(k); };
      requestAnimationFrame(tick);
    }), n);

    const readPilzUniforms = () => page.evaluate(() => {
      const scene = window.__lf3dBillboardAtlasDebug?.scene();
      if (!scene) return { error: "keine Szene" };
      const meshes = [];
      let uniforms = null;
      scene.traverse((o) => {
        if (o.isInstancedMesh !== true) return;
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) {
          const hex = m.emissive ? m.emissive.getHex() : null;
          if (hex == null || hex === 0) continue;
          meshes.push({
            emissive: `0x${hex.toString(16).padStart(6, "0")}`,
            instances: o.count ?? 0,
            toon: m.isMeshToonMaterial === true,
          });
          break;
        }
        for (const m of mats) {
          if (m.uniforms?.uPilzLights && !uniforms) {
            uniforms = m.uniforms.uPilzLights.value.map((u) => ({
              x: +u.x.toFixed(3), y: +u.y.toFixed(3), z: +u.z.toFixed(3), w: +Number(u.w).toFixed(4),
            }));
            uniforms.radius = m.uniforms.uPilzRadius?.value ?? null;
          }
        }
      });
      return { meshes, uniforms };
    });

    if (LIGHTS) {
      await page.evaluate(() => { window.__lf3d.sight.setCamera("game"); });
      await frames(90);

      // Cluster-Spiegel (lights.ts clusterPilzPositions: Zelle = round(pos/2.5),
      // Zentrum = Mittel) — NUR für die deterministische Pose-Wahl der Probe.
      const cell = 2.5;
      const cellMap = new Map();
      for (const p of instances) {
        const key = `${Math.round(p.x / cell)},${Math.round(p.z / cell)}`;
        const acc = cellMap.get(key) ?? { sx: 0, sz: 0, n: 0 };
        acc.sx += p.x; acc.sz += p.z; acc.n += 1;
        cellMap.set(key, acc);
      }
      const clusters = [...cellMap.values()]
        .map((a) => ({ x: a.sx / a.n, z: a.sz / a.n, count: a.n }))
        .sort((a, b) => a.x - b.x || a.z - b.z);
      result.pilzLightRig = {
        clusterCount: clusters.length,
        clusters: clusters.slice(0, 12),
        meshes: null,
        slots: null,
        bestPose: null,
        activeSlotsBest: 0,
        posesTried: 0,
        byEmissive: null,
      };

      // Inventar einmalig (unabhängig von der Pose)
      const inv = await readPilzUniforms();
      result.pilzLightRig.meshes = inv.meshes;
      result.pilzLightRig.byEmissive = [...new Set((inv.meshes ?? []).map((m) => m.emissive))];

      // Kandidaten: Mittelpunkte von Cluster-Paaren im Band (beide 4–14 m),
      // deterministische Reihenfolge, hart begrenzt auf 12.
      const cands = [];
      for (let i = 0; i < clusters.length; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          const a = clusters[i], b = clusters[j];
          const d = Math.hypot(a.x - b.x, a.z - b.z);
          if (d < 8 || d > 28) continue; // sonst ist einer < 4 m bzw. > 14 m weg
          cands.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, a, b });
        }
      }
      const poseList = cands
        .map((c) => ({
          ...c,
          inBand: clusters.filter((k) => {
            const d = Math.hypot(k.x - c.x, k.z - c.z);
            return d >= 4 && d <= 14;
          }).length,
        }))
        .sort((p, q) => q.inBand - p.inBand || p.a.x - q.a.x || p.a.z - q.a.z)
        .slice(0, 12);
      let best = { active: 0, pose: null, slots: null };
      for (const c of poseList) {
        await page.evaluate(([x, z]) => { window.__lf3d.sight.setPose(x, z); }, [c.x, c.z]);
        await frames(60);
        const snap = await readPilzUniforms();
        const slots = snap.uniforms ?? [];
        const active = slots.filter((s) => s.w > 0).length;
        result.pilzLightRig.posesTried++;
        if (active > best.active) best = { active, pose: { x: c.x, z: c.z }, slots };
        if (best.active === slots.length && best.active > 0) break; // alle aktiv — genug
      }
      result.pilzLightRig.activeSlotsBest = best.active;
      result.pilzLightRig.bestPose = best.pose;
      result.pilzLightRig.slots = best.slots;
      const isBefore = /^(vorher|before)/i.test(LABEL);
      result.checks.push({
        check: isBefore
          ? "vorher: 0 aktive Pilz-Licht-Slots (Defekt belegt)"
          : "nachher: alle 3 uPilzLights-Slots aktiv (w > 0)",
        pass: isBefore ? best.active === 0 : best.active === 3,
        actual: best.active,
      });
    }

    if (SHOTS) {
    if (instances.length === 0) {
      result.errors.push(`keine ${PILZ_RECIPE}-Instanz im Status — kein Nah-Shot möglich`);
    } else if (LOOKAT) {
      // Kontaktbogen (K4, Lane m11-render3d-pilz-emissive-const): Closeup auf
      // das ZIEL-Rezept (sight-lookat-Hook, Muster m11-props-ruinen-gltf-404),
      // Pose daneben im Laternen-Pool; zusätzlich Pool-Weitshot auf der besten
      // Band-Pose (dort sind alle 3 uPilzLights aktiv).
      await page.evaluate((recipe) => {
        window.__lf3d.sight.setLookAt(recipe);
        window.__lf3d.sight.setCamera("closeup");
      }, PILZ_RECIPE);
      const p0 = instances[0];
      await page.evaluate(([x, z]) => { window.__lf3d.sight.setPose(x, z); }, [p0.x + 1.2, p0.z + 0.8]);
      await page.waitForTimeout(400);
      const closeName = "m11-pilz-emissive-const-nah-closeup.png";
      const closePath = resolve(SHOTS, closeName);
      await page.screenshot({ path: closePath });
      result.shots[closeName] = closePath;
      const closeUrl = `data:image/png;base64,${readFileSync(closePath).toString("base64")}`;
      result.metricsByShot[closeName] = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(closeUrl)})`);

      await page.evaluate(() => {
        window.__lf3d.sight.setLookAt(null);
        window.__lf3d.sight.setCamera("game");
      });
      const bp = result.pilzLightRig?.bestPose;
      if (bp) {
        await page.evaluate(([x, z]) => { window.__lf3d.sight.setPose(x, z); }, [bp.x, bp.z]);
        await page.waitForTimeout(400);
        const poolName = "m11-pilz-emissive-const-pool.png";
        const poolPath = resolve(SHOTS, poolName);
        await page.screenshot({ path: poolPath });
        result.shots[poolName] = poolPath;
        const poolUrl = `data:image/png;base64,${readFileSync(poolPath).toString("base64")}`;
        result.metricsByShot[poolName] = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(poolUrl)})`);
      }
    } else {
      for (let i = 0; i < Math.min(instances.length, 3); i++) {
        const p = instances[i];
        await page.evaluate(() => { window.__lf3d.sight.setCamera("game"); });
        await page.evaluate(([x, z]) => { window.__lf3d.sight.setPose(x, z); }, [p.x + 0.9, p.z + 0.6]);
        await page.waitForTimeout(400);
        const name = `m11-pilz-emissive-nah-${i + 1}.png`;
        const gitPath = resolve(SHOTS, name);
        await page.screenshot({ path: gitPath });
        result.shots[name] = gitPath;
        const dataUrl = `data:image/png;base64,${readFileSync(gitPath).toString("base64")}`;
        result.metricsByShot[name] = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(dataUrl)})`);
      }
    }
    }
  } catch (err) {
    result.errors.push(String(err));
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill();
  }
}

result.allPass = result.checks.every((c) => c.pass);
mkdirSync(OUT, { recursive: true });
const file = join(OUT, `pilz-emissive-${LABEL}.json`);
writeFileSync(file, JSON.stringify(result, null, 2) + "\n");
console.log(`${file}`);
for (const c of result.checks) console.log(`${c.pass ? "PASS" : "FAIL"} ${c.check}: ${c.actual}`);
if (LIGHTS) {
  console.log(`pilzInstances=${result.pilzInstances} clusterCount=${result.pilzLightRig.clusterCount} posesTried=${result.pilzLightRig.posesTried} activeSlotsBest=${result.pilzLightRig.activeSlotsBest} byEmissive=${JSON.stringify(result.pilzLightRig.byEmissive)}`);
  if (result.pilzLightRig.slots) console.log(`slots=${JSON.stringify(result.pilzLightRig.slots.filter((s) => typeof s === "object"))}`);
}
if (SHOTS) {
  console.log(`pilzInstances=${result.pilzInstances} rendererValid=${result.rendererValid} errors=${result.errors.length}`);
  for (const [name, m] of Object.entries(result.metricsByShot)) {
    console.log(`${name}: türkis ${m.turkisSharePct} % (${m.turkisPixel} px), nearWhite ${m.nearWhitePct} %, lumaMean ${m.lumaMean}`);
  }
}
