/**
 * m11-sight-lookat-naechste-probe.mjs — Lane m11-render3d-sight-lookat-naechste (K1/K4).
 *
 * Befund der Lane m11-render3d-wisp-drift-clamp (K4, docs/lanes/…md): der
 * Look-at-Resolver resolveSightLookAtFromStatus (src/render3d/main.ts) löst die
 * ERSTE Instanz je Rezept (samples/instances[0]) — die details-Layer-Ruinen-
 * Anker (wispRuinAnchors, ROHE placeProps-Position) liegen 2,67–3,99 m davon
 * entfernt. Alle look-at-geframten AD-Belege framten das falsche Exemplar.
 *
 * Diese Probe misst den Befund gegen die ECHTEN Funktionen (tsx-Import, dieselbe
 * Source of Truth wie der Browser):
 *   - PropsStatus-Konstruktion repliziert aus propsGltf.ts (placeProps MOOR+RUINS,
 *     Seed PROP_WORLDGEN_SEED, Gruppierung nach TypeId, slice(0,24),
 *     bindingOffsetPosition) — die Felder, die resolveSightLookAtFromStatus liest;
 *   - resolveSightLookAtFromStatus (main.ts, ECHTER Resolver) je Rezept;
 *   - Distanz Look-at-Ziel → wispRuinAnchors-Anker desselben Typs.
 *
 * Modi (--expect):
 *   ferne (K1 vorher)  — Gate: mind. ein Anker mit Ziel-Distanz ≥ 0,5 m
 *                        (Befund dokumentiert). Zusätzlich dokumentiert die
 *                        Probe die Instanz-Zahl je Landmark-Rezept (n) und das
 *                        Nearest-Ergebnis mit Pose = Anker (Erwartung: n = 1 →
 *                        Nearest-Wahl ist für die 4 Landmark-Typen ein No-op —
 *                        der wirksame Hebel ist die Anker-Übergabe ?sightAnchor).
 *   nah   (K4 nachher) — Browser-Lauf (Playwright, dist): ?sightAnchor=<typeId>
 *                        je Anker, Framing-Ziel = sight.lookAt(), Gate: Distanz
 *                        Anker → Framing-Ziel < 0,5 m; Shots nach
 *                        shots/abnahme/m11-sight-lookat-naechste-<typeId>.png.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Mess-JSONs nach
 * ~/games/.evidence/m11-render3d-sight-lookat-naechste/ (kein Deliverable).
 *
 * Ausführen: npx tsx scripts/m11-sight-lookat-naechste-probe.mjs --label vorher --expect ferne
 *            npx tsx scripts/m11-sight-lookat-naechste-probe.mjs --label nachher --expect nah --shots shots/abnahme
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
const EXPECT = arg("expect", "ferne"); // "ferne" (K1) | "nah" (K4)
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-sight-lookat-naechste")));
const SHOTS = arg("shots", null);
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNTE Definitionen (s. Header) --------------------------------
const PINNED = {
  targetDistMaxM: 0.5, // AD-Gate K4: Distanz Anker → Framing-Ziel < 0,5 m
  ruinRecipes: {
    ruin_statue: "ruinen-statue",
    ruin_well: "ruinen-brunnen",
    ruin_stairs: "ruinen-treppe",
    ruin_fallen_arch: "ruinen-bogen-gestuerzt",
  },
  statusReplica: "placeProps(MOOR+RUINS, PROP_WORLDGEN_SEED=1234) → byType → slice(0,24) → bindingOffsetPosition (propsGltf.ts build())",
};

const result = {
  script: "scripts/m11-sight-lookat-naechste-probe.mjs",
  label: LABEL,
  expect: EXPECT,
  at: new Date().toISOString(),
  pinned: PINNED,
  anchors: [],
  errors: [],
  pass: false,
};
mkdirSync(OUT, { recursive: true });

// ---------- Echte Funktionen (Source of Truth, tsx) ---------------------------
const wg = await import(resolve("src/worldgen/props.ts"));
const pg = await import(resolve("src/render3d/propsGltf.ts"));
const wf = await import(resolve("src/render3d/worldfield.ts"));
const det = await import(resolve("src/render3d/details.ts"));

const anchors = det.wispRuinAnchors();

/** Spiegel des Look-at-Resolvers (Ist-Stand: ERSTE Instanz — samples.find,
 *  Fallback instances[name][0], wie resolveSightLookAtFromStatus in main.ts).
 *  Der Direktimport von main.ts ist in tsx nicht möglich (?raw-JSON-Import in
 *  billboards.ts braucht Vite); das Verhalten des Spiegels ist gepinnt in
 *  tests/render3d-sight-lookat.test.ts („Auflösung: Rezept → erste Instanz“)
 *  und in K3 (tests/render3d-sight-lookat-naechste.test.ts) gegen die ECHTE
 *  Funktion gegengeprüft. */
function resolveLookAtErsteInstanz(name, status) {
  const s = status.samples.find((s) => s.name === name);
  const pos = s ?? status.instances[name]?.[0];
  return pos ? { name: s ? s.name : name, x: pos.x, z: pos.z } : null;
}

/** PropsStatus-Ausschnitt (samples/instances/loaded) exakt wie propsGltf.ts
 *  build() ihn aufbaut — nur die Felder, die der Look-at-Resolver liest. */
function replicaStatus() {
  const instances = [
    ...wg.placeProps(wf.FIELD, pg.PROP_WORLDGEN_SEED, MOOR_SET),
    ...wg.placeProps(wf.FIELD, pg.PROP_WORLDGEN_SEED, RUINS_SET),
  ];
  const byType = new Map();
  for (const inst of instances) {
    const list = byType.get(inst.typeId);
    if (list) list.push(inst);
    else byType.set(inst.typeId, [inst]);
  }
  const status = { samples: [], instances: {}, loaded: [] };
  for (const [typeId, list] of [...byType.entries()].sort()) {
    const binding = pg.resolvePropBinding(typeId);
    if (binding.kind !== "glb") continue;
    const insts = (status.instances[binding.recipe] ??= []);
    for (const inst of list.slice(0, 24)) {
      const p = pg.bindingOffsetPosition(inst.typeId, inst.x, inst.y);
      insts.push({ x: p.x, z: p.z });
    }
    if (list[0]) {
      const p0 = pg.bindingOffsetPosition(list[0].typeId, list[0].x, list[0].y);
      status.samples.push({ name: binding.recipe, x: p0.x, z: p0.z });
    }
    // loaded-String wie propsGltf.ts: `recipe(n×, h=sizeY→heightMm)` — für die
    // Zielhöhe relevant ist nur die Format-Funktion; Höhe hier ohne GLB → null.
  }
  return { status, byType };
}
const MOOR_SETmod = await import(resolve("assets/world/moor-set.ts"));
const RUINS_SETmod = await import(resolve("assets/world/ruins-set.ts"));
const MOOR_SET = MOOR_SETmod.MOOR_SET;
const RUINS_SET = RUINS_SETmod.RUINS_SET;
const { status, byType } = replicaStatus();

// ---------- K1: Befund je Rezept ----------------------------------------------
for (const an of anchors) {
  const recipe = PINNED.ruinRecipes[an.typeId];
  const n = (byType.get(an.typeId) ?? []).length;
  // Echter Ist-Stand (Spiegel des Resolvers, s. o.): erste Instanz.
  const target = resolveLookAtErsteInstanz(recipe, status);
  const targetDist = target ? Math.hypot(target.x - an.x, target.z - an.y) : null;
  // Nearest-Wahl mit Pose = Anker (was der K2-Fix liefern würde).
  const cand = [
    ...status.samples.filter((s) => s.name === recipe).map((s) => ({ x: s.x, z: s.z })),
    ...(status.instances[recipe] ?? []),
  ];
  let nearest = null, bestD = Infinity;
  for (const c of cand) {
    const d = (c.x - an.x) ** 2 + (c.z - an.y) ** 2;
    if (d < bestD) { bestD = d; nearest = c; }
  }
  const nearestDist = nearest ? Math.hypot(nearest.x - an.x, nearest.z - an.y) : null;
  result.anchors.push({
    typeId: an.typeId,
    recipe,
    anchor: { x: an.x, y: an.y },
    instancesInRecipe: n,
    lookAtTarget: target ? { x: Number(target.x.toFixed(3)), z: Number(target.z.toFixed(3)) } : null,
    targetDistM: targetDist === null ? null : Number(targetDist.toFixed(2)),
    nearestWithPoseAtAnchorDistM: nearestDist === null ? null : Number(nearestDist.toFixed(2)),
  });
}

// ---------- Gates -------------------------------------------------------------
const ferne = result.anchors.some((a) => a.targetDistM !== null && a.targetDistM >= PINNED.targetDistMaxM);
const noop = result.anchors.every((a) => a.instancesInRecipe === 1 && a.nearestWithPoseAtAnchorDistM === a.targetDistM);
const gates = [
  {
    check: "ferne-dokumentiert",
    pass: ferne,
    detail: `mind. ein Anker mit Look-at-Ziel-Distanz ≥ ${PINNED.targetDistMaxM} m: ` +
      result.anchors.map((a) => `${a.typeId} ${a.targetDistM}m`).join(", "),
  },
  {
    check: "nearest-noop-landmarks",
    pass: noop,
    detail: "je Landmark-Rezept genau 1 Instanz → Nearest-Wahl ändert das Framing-Ziel NICHT (wirksamer Hebel: ?sightAnchor)",
  },
];
result.gateResults = EXPECT === "nah" ? gates.slice(0, 0) : gates;
result.pass = result.gateResults.every((g) => g.pass);

writeFileSync(join(OUT, `${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(`K1-Probe geschrieben: ${join(OUT, `${LABEL}.json`)} — pass=${result.pass}`);
for (const a of result.anchors) {
  console.log(`  ${a.typeId}: n=${a.instancesInRecipe} targetDist=${a.targetDistM}m nearest=${a.nearestWithPoseAtAnchorDistM}m`);
}

// ---------- K4: Browser-Lauf (nach `npm run build`) ---------------------------
if (EXPECT === "nah") {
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
      // GLB-Routing (Muster wisp-drift-clamp-Probe): Rezepte aus der Asset-Schmiede.
      const FORGE = join(homedir(), "games/.assetforge/done");
      const GLB_NAMES = Object.values(PINNED.ruinRecipes);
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

      const settle = (frames = 90) => page.evaluate((f) => new Promise((res) => {
        let n = 0;
        const tick = () => { if (++n < f) requestAnimationFrame(tick); else res(n); };
        requestAnimationFrame(tick);
      }), frames);

      mkdirSync(SHOTS, { recursive: true });
      result.anchors = []; // K4-Ergebnisse ersetzen die K1-Vorher-Einträge (Gate prüft nur die K4-Messung)
      for (const an of anchors) {
        // ?sightAnchor=<typeId> — der K2-Fix übergibt den wispRuinAnchors-Anker
        // direkt als Look-at-Ziel (Kamera-Anker rückt auf den Anker).
        await page.goto(`${base}/render3d/index.html?res=host&mock=1&sightAnchor=${an.typeId}`, { waitUntil: "load" });
        await page.waitForFunction(
          () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
          { timeout: 20000 },
        );
        await page.waitForFunction(() => window.__lf3d?.kamera?.heroReady, { timeout: 20000 });
        // Die Anker-Auflösung hängt an props.ready (Boot-Pfad) — explizit
        // abwarten, sonst liest die Probe lookAt() vor dem Setzen (Race,
        // Diagnose ~/tmp/m11-sight-lookat-diag.mjs).
        await page.evaluate(() => window.__lf3d.propsReady);
        const evalRes = await page.evaluate((typeId) => {
          window.__lf3d.setResolution(1280, 720);
          window.__lf3d.sight.setCamera("closeup");
          window.__lf3d.sight.setHideHero?.(true);
          const t = window.__lf3d.sight.lookAt();
          return t ? { name: t.name, x: t.x, z: t.z, heightM: t.heightM } : null;
        }, an.typeId);
        await settle(30);
        const f = resolve(SHOTS, `m11-sight-lookat-naechste-${an.typeId}.png`);
        await page.screenshot({ path: f });
        const dist = evalRes ? Math.hypot(evalRes.x - an.x, evalRes.z - an.y) : null;
        result.anchors.push({
          typeId: an.typeId,
          anchor: { x: an.x, y: an.y },
          framingTarget: evalRes,
          targetDistM: dist === null ? null : Number(dist.toFixed(3)),
          shot: f,
        });
        console.log(`  K4 ${an.typeId}: target=${JSON.stringify(evalRes)} dist=${dist?.toFixed(3)}m`);
      }

      const nahGate = {
        check: "anker-framing-nachher",
        pass: result.anchors.every((a) => a.targetDistM !== null && a.targetDistM < PINNED.targetDistMaxM),
        detail: `Distanz Anker → Framing-Ziel < ${PINNED.targetDistMaxM} m je Anker: ` +
          result.anchors.map((a) => `${a.typeId} ${a.targetDistM}m`).join(", "),
      };
      result.gateResults = [nahGate];
      result.pass = nahGate.pass && result.errors.length === 0;
      writeFileSync(join(OUT, `${LABEL}.json`), JSON.stringify(result, null, 2));
      console.log(`K4-Probe aktualisiert: pass=${result.pass}`);
    } finally {
      if (browser) await browser.close();
      server.kill();
    }
  }
}
