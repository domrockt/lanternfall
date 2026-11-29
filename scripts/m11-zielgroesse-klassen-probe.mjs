#!/usr/bin/env node
/**
 * m11-zielgroesse-klassen-probe.mjs — Lane m11-render3d-zielgroesse-klassen.
 *
 * Direktmessung der Zielgrößen-Bänder (Dom/Wünsche 12:15Z) am echten Game-Entry
 * (src/render3d/index.html?sim=bind&res=host&probe=1 — main.ts, kein
 * Probe-Doppelbau):
 *
 * - ALLE 30 Gegner-Klassen (defIndex = ENEMY_LIST-Order) werden über die ECHTE
 *   BillboardLayer-Klasse (In-Page-Import desselben Moduls, das auch main.ts
 *   nutzt → gleicher Atlas-Bake, gleiche heightM-SSOT) in die lebende Szene
 *   gehängt: 2 Reihen im Bogen bei 24/26 m Boden-Abstand vor der Spiel-Kamera.
 *   Gemessen wird die GERENDERTE Instanz-Matrix (Füße/Kopf per Kamera projiziert,
 *   Formel wie __lf3d.kamera.figures()), normiert auf die Referenz-Distanz
 *   25 m (pinhole-exakt: pct ∝ 1/dist).
 * - alle 6 Bosse über den echten Debug-Spawn (__lf3d.bosses.spawn) + figures().
 * - Band-Regel (Wünsche 12:15Z): 6-8 % Bildhöhe für 1,1-m-Normalklasse,
 *   proportional ×heightM/1,1 (±0,3 pp); Bosse 2,4-3,0 m, ≥ 15 %;
 *   Sichtfeld 18-22 m breit.
 * - Zusatz-Prüfung Klassen-Mapping: gerenderte heightM muss der Klassen-Quelle
 *   entsprechen (SHEET_CLASSES bzw. Rezept-heightM) — Abweichung = Mapping-Bug.
 * - WebGL-Renderer-String (Pflicht; SwiftShader/llvmpipe = ungültig).
 *
 * KEIN FPS-Budget → kein flock. Aufruf:
 *   node scripts/m11-zielgroesse-klassen-probe.mjs [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-zielgroesse-klassen/<label>.json]
 */
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE_DIR = join(homedir(), "games/.evidence/m11-render3d-zielgroesse-klassen");
const OUT = resolve(arg("out", join(EVIDENCE_DIR, `${LABEL}.json`)));
const PORT = 5450 + Math.floor(Math.random() * 60);

const log = (m) => console.log(`[m11-zielgroesse-klassen] ${m}`);

/** Rezept-heightM (14 Tier-/Sonder-Klassen) — Quelle: assets/recipes/enemies/*-prop.json. */
const RECIPE_HEIGHTS = {};
for (const [id, f] of [
  ["wolf", "wolf"], ["slime", "slime"], ["crow", "crow"], ["bog_rat", "bog-rat"],
  ["toad", "toad"], ["spider", "spider"], ["centipede", "centipede"],
  ["mudling", "mudling"], ["wisp", "wisp"], ["horror", "horror"],
  ["bomber", "bomber"], ["treant", "treant"], ["bat", "bat"], ["reaper_bat", "reaper-bat"],
]) {
  const raw = JSON.parse(readFileSync(join(REPO, `assets/recipes/enemies/${f}-prop.json`), "utf8"));
  RECIPE_HEIGHTS[id] = raw.heightM;
}

const REF_DIST_M = 25; // Nearest-Referenz: main-Kamera dist (CAM_SETUP.game)
const TOL_PP = 0.3; // Band-Toleranz in Prozentpunkten
const BAND_NORMAL_AT_1_1 = [6, 8]; // % Bildhöhe für 1,1 m
const BOSS_HEIGHT_M = [2.4, 3.0]; // Band-Fenster Boss-Welthöhe
const BOSS_PCT_MIN = 15; // % Bildhöhe @ dist 25

const result = {
  script: "scripts/m11-zielgroesse-klassen-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  entry: "src/render3d/index.html?sim=bind&res=host&probe=1",
  rendererString: null,
  rendererValid: false,
  errors: [],
  bands: {
    normalAt11Pct: BAND_NORMAL_AT_1_1,
    proportionalTimesHeightOver11: true,
    tolerancePp: TOL_PP,
    bossHeightM: BOSS_HEIGHT_M,
    bossPctMin: BOSS_PCT_MIN,
    widthM: [18, 22],
    refDistM: REF_DIST_M,
  },
  spec: null,
  atlasStatus: null,
  classes: {}, // classId → Messung
  bosses: {}, // bossId → Messung
  pass: false,
  fails: [],
};

/** Proportionales Band für Welthöhe h: [6,8]·h/1,1 ± TOL. */
function bandFor(hM) {
  return [
    Number((BAND_NORMAL_AT_1_1[0] * hM / 1.1 - TOL_PP).toFixed(2)),
    Number((BAND_NORMAL_AT_1_1[1] * hM / 1.1 + TOL_PP).toFixed(2)),
  ];
}

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitForVite() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht da */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("vite nicht erreichbar");
}

let browser = null;
try {
  await waitForVite();
  log(`vite auf :${PORT}`);
  mkdirSync(EVIDENCE_DIR, { recursive: true });

  const { chromium } = await (
    await import("node:module")
  ).createRequire(import.meta.url)("playwright");
  browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });

  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?sim=bind&res=host&probe=1`, {
    waitUntil: "load",
  });
  await page.waitForFunction(() => window.__lf3d && window.__lf3d.simSource?.injected, null, {
    timeout: 60000,
  });
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString);
  log(`Renderer: ${result.rendererString}`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

  result.spec = await page.evaluate(() => window.__lf3d.kamera.spec());
  result.atlasStatusApp = await page.evaluate(() => {
    const a = window.__lf3dBillboardAtlas;
    return { baked: a.baked, blocks: a.blocks, real: a.real.length, fallback: a.fallback.filter(Boolean) };
  });

  // ── Probe-Layer: ALLE 30 Klassen über die ECHTE BillboardLayer-Klasse ──
  // In-Page-Import desselben Moduls (vite module cache → gleiche Instanz wie
  // main.ts): gleicher Atlas-Bake (bakeCache), gleiche heightM-SSOT. Kamera/
  // Szene/Renderer kommen aus dem Debug-Hook (echter Render-Pfad).
  const placed = await page.evaluate(async () => {
    const bb = await import("/src/render3d/billboards.ts");
    const wf = await import("/src/render3d/worldfield.ts");
    const dbg = window.__lf3dBillboardAtlasDebug;
    const THREE = dbg.THREE;
    const scene = dbg.scene();
    const cam = dbg.camera();
    const player = window.__lf3d.sight.player();
    // Referenz-Geometrie = Spiel-Kamera-Setup: Instanzen stehen auf dem Boden
    // entlang des Kamera-Blicksektors, je Instanz auf EXAKT REF_DIST 3D-
    // Distanz zur Kamera gelöst (wie die Gegner im Spawn-Ring, kamera-zielbild
    // Kalibration). Rechts/links im leichten Bogen, damit alle im Bild sind.
    const REF = 25;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    dir.y = 0;
    dir.normalize();
    const yaw = (i, n) => (i - (n - 1) / 2) * (11 / (n - 1)) * (Math.PI / 180); // ±5.5°
    const rot = (v, a) =>
      new THREE.Vector3(
        v.x * Math.cos(a) - v.z * Math.sin(a), 0,
        v.x * Math.sin(a) + v.z * Math.cos(a),
      );
    const N = bb.TYPE_CLASS_IDS.length; // 30
    const sim = {
      playerX: player.x,
      playerZ: player.z,
      playerDirX: dir.x,
      playerDirZ: dir.z,
      count: N,
      x: new Float32Array(N),
      z: new Float32Array(N),
      vx: new Float32Array(N),
      vz: new Float32Array(N),
      type: new Uint8Array(N),
      frame: new Uint8Array(N),
      facing: new Uint8Array(N),
      time: 0,
    };
    for (let i = 0; i < N; i++) {
      const d = rot(dir, yaw(i, N));
      // Bodenpunkt entlang der Richtung, auf 3D-Distanz REF zur Kamera gelöst
      // (2 Korrekturen; Bodenhöhe über heightNearest = echter Vertrag).
      const cz = cam.position;
      let r = REF;
      let px = 0;
      let pz = 0;
      for (let k = 0; k < 4; k++) {
        px = cz.x + d.x * r;
        pz = cz.z + d.z * r;
        const gy = wf.heightNearest(px, pz);
        const dist = Math.sqrt(
          (px - cz.x) ** 2 + (pz - cz.z) ** 2 + (gy - cz.y) ** 2,
        );
        r += (REF - dist) * 0.9;
      }
      sim.x[i] = px;
      sim.z[i] = pz;
      sim.type[i] = i; // defIndex → Klassen-Mapping-Kette EXAKT wie im Spiel
    }
    const layer = new bb.BillboardLayer(sim, scene);
    // PRE-BIND-Snapshot (K1-Nachweis Klassen-Mapping-Bug): SYNCHRON nach der
    // Konstruktion — bindSheets fetcht erst asynchron, humanoide Typen sind
    // noch im Mock-Fallback. effectiveHeightM = die Höhe, die der Render-Pfad
    // (update()) für den Typ verwendet (K1-Fix: Klasse → heightM statt hart-
    // kodierte Mock-Tabelle); atlasHeightM = roher Atlas-Lookup.
    const preBind = bb.TYPE_CLASS_IDS.map((c, t) => {
      const atlasH = layer.atlas.worldHeightForType(t);
      const isReal = layer.atlas.isRealType(t);
      return {
        type: t,
        classId: c,
        isReal,
        atlasHeightM: Number(atlasH.toFixed(3)),
        effectiveHeightM: Number(
          (isReal ? atlasH : bb.billboardClassHeightM(t, atlasH)).toFixed(3),
        ),
      };
    });
    // Warten bis die Humanoid-Sheets dieses Layers gebunden sind (sheetsReady
    // im Atlas-Hook — nach der Konstruktion zeigt er auf den PROBE-Layer).
    for (let i = 0; i < 120; i++) {
      const a = window.__lf3dBillboardAtlas;
      if (a && a.sheetsReady) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    const atlas = window.__lf3dBillboardAtlas;
    // Lantern-Position egal (Licht, nicht Größe): Spielerposition.
    layer.update(sim, new THREE.Vector3(player.x, 0, player.z), 0);
    // Ein Frame rendern (echter Pfad), damit Instanz-Matrizen + onBeforeRender
    // (Kamera-Erfassung) durchlaufen sind.
    dbg.renderer().render(scene, cam);
    // Messung: Instanz-Matrizen → Füße/Kopf projiziert (Formel wie figures()).
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const project = (x, y, z) => new THREE.Vector3(x, y, z).project(cam);
    const out = [];
    for (let i = 0; i < N; i++) {
      layer.mesh.getMatrixAt(i, m);
      m.decompose(pos, quat, scl);
      const h = Math.abs(scl.y);
      const feet = project(pos.x, pos.y, pos.z);
      const head = project(pos.x, pos.y + h, pos.z);
      out.push({
        type: i,
        classId: bb.TYPE_CLASS_IDS[i] ?? `type${i}`,
        heightM: Number(h.toFixed(3)),
        pct: Number(((Math.abs(head.y - feet.y) / 2) * 100).toFixed(2)),
        camDistM: Number(cam.position.distanceTo(pos).toFixed(2)),
      });
    }
    return {
      measurements: out,
      preBind,
      sheetHeights: bb.SHEET_CLASSES,
      atlasStatus: {
        baked: atlas.baked,
        blocks: atlas.blocks,
        real: atlas.real,
        fallback: atlas.fallback.filter(Boolean),
      },
    };
  });

  result.atlasStatus = placed.atlasStatus;
  result.preBind = placed.preBind;
  result.preBindMappingFails = placed.preBind
    .filter((p) => p.classId && !p.isReal)
    .filter((p) => {
      const src = placed.sheetHeights.find((s) => s.classId === p.classId)?.heightM
        ?? RECIPE_HEIGHTS[p.classId] ?? null;
      // Render-Wahrheit = effectiveHeightM (K1-Fix-Pfad).
      return src === null || Math.abs(p.effectiveHeightM - src) > 0.005;
    })
    .map((p) => `${p.classId}: pre-bind effektive Höhe ${p.effectiveHeightM} statt Klassen-heightM`);
  for (const m of placed.measurements) {
    // Quelle der Klassen-Höhe: Humanoid-Sheet (SHEET_CLASSES) oder Rezept.
    const sheet = placed.sheetHeights.find((s) => s.classId === m.classId);
    const sourceH = sheet ? sheet.heightM : (RECIPE_HEIGHTS[m.classId] ?? null);
    const pctAtRef = Number(((m.pct * m.camDistM) / REF_DIST_M).toFixed(2)); // pinhole: pct ∝ 1/dist
    const band = bandFor(m.heightM);
    const inBand = pctAtRef >= band[0] && pctAtRef <= band[1];
    const mappingOk = sourceH !== null && Math.abs(m.heightM - sourceH) <= 0.005;
    result.classes[m.classId] = {
      ...m,
      pctAtRef25: pctAtRef,
      sourceHeightM: sourceH,
      mappingOk,
      bandPct: band,
      inBand,
    };
    if (!inBand) result.fails.push(`${m.classId}: pct@25 ${pctAtRef} außerhalb Band ${band}`);
    if (!mappingOk) result.fails.push(`${m.classId}: gerenderte Höhe ${m.heightM} ≠ Klassen-Quelle ${sourceH}`);
  }
  log(`Klassen gemessen: ${Object.keys(result.classes).length}`);

  // Sichtbeleg (evidence): alle 30 Klassen im Bogen.
  const shot1 = join(EVIDENCE_DIR, `${LABEL}-klassenbogen-1280x720.png`);
  await page.screenshot({ path: shot1 });

  // ── Bosse: echter Debug-Spawn + figures() (BossMirror-Render-Pfad) ──
  // Bosse wandern auf den Spieler zu → camDist variiert je Spawn-Winkel. Das
  // Band-Urteil fällt deshalb bei Referenz-Geometrie: die gerenderte
  // (gemessene) Welthöhe wird mit der ECHTEN Kameraprojektion an der Spieler-
  // Referenzebene (≈ 25 m) projiziert (Winkelmodell — für große Höhen exakter
  // als linear ∝ 1/dist).
  await page.evaluate(() => {
    for (let i = 0; i < 6; i++) window.__lf3d.bosses?.spawn(i);
  });
  await new Promise((r) => setTimeout(r, 2500));
  const bossFigs = await page.evaluate(() => window.__lf3d.kamera.figures());
  const bossHeights = [...new Set(bossFigs.filter((f) => f.kind === "boss").map((f) => f.heightM))];
  const bossRef = await page.evaluate(async (heights) => {
    const wf = await import("/src/render3d/worldfield.ts");
    const dbg = window.__lf3dBillboardAtlasDebug;
    const cam = dbg.camera();
    const THREE = dbg.THREE;
    const p = window.__lf3d.sight.player();
    const gy = wf.heightNearest(p.x, p.z);
    const project = (x, y, z) => new THREE.Vector3(x, y, z).project(cam);
    // pct je Welthöhe an der Referenzebene (Füße auf Boden bei Spieler).
    const pctFor = (h) => {
      const feet = project(p.x, gy, p.z);
      const head = project(p.x, gy + h, p.z);
      return (Math.abs(head.y - feet.y) / 2) * 100;
    };
    const table = {};
    for (const h of heights) table[String(h)] = Number(pctFor(h).toFixed(2));
    return {
      refCamDistM: Number(cam.position.distanceTo(new THREE.Vector3(p.x, gy, p.z)).toFixed(2)),
      table,
    };
  }, bossHeights);
  result.bossRef = bossRef.table;
  result.bossRefCamDistM = bossRef.refCamDistM;
  for (const f of bossFigs.filter((f) => f.kind === "boss")) {
    const pctAtRef = bossRef.table[String(f.heightM)];
    const heightOk = f.heightM >= BOSS_HEIGHT_M[0] && f.heightM <= BOSS_HEIGHT_M[1];
    const pctOk = pctAtRef >= BOSS_PCT_MIN;
    result.bosses[f.classId] = {
      heightM: f.heightM,
      pct: Number((f.heightFrac * 100).toFixed(2)),
      camDistM: Number(f.camDistM.toFixed(2)),
      pctAtRef25: pctAtRef,
      heightOk,
      pctOk,
    };
    if (!heightOk) result.fails.push(`boss ${f.classId}: Höhe ${f.heightM} m außerhalb ${BOSS_HEIGHT_M}`);
    if (!pctOk) result.fails.push(`boss ${f.classId}: pct@Ref ${pctAtRef} < ${BOSS_PCT_MIN}`);
  }
  log(`Bosse gemessen: ${Object.keys(result.bosses).length}`);

  const shot2 = join(EVIDENCE_DIR, `${LABEL}-bosse-1280x720.png`);
  await page.screenshot({ path: shot2 });

  // Sichtfeld-Band (18-22 m) — NICHT von dieser Lane änderbar, nur prüfen.
  if (result.spec.widthM < 18 || result.spec.widthM > 22) {
    result.fails.push(`Sichtfeld ${result.spec.widthM.toFixed(2)} m außerhalb 18-22 (Kamera-Hebel fremd)`);
  }

  result.shots = [shot1, shot2];
  result.pass = result.fails.length === 0 && result.errors.length === 0;
  writeFileSync(OUT, JSON.stringify(result, null, 2));
  log(`geschrieben: ${OUT}`);
  log(`PASS=${result.pass} fails=${result.fails.length}`);
} catch (e) {
  result.errors.push(String(e?.stack ?? e));
  writeFileSync(OUT, JSON.stringify(result, null, 2));
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  vite.kill("SIGTERM");
}
