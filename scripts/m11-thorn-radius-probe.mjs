#!/usr/bin/env node
/**
 * m11-thorn-radius-probe.mjs — Lane m11-render3d-thorn-storm-radius-ssot (K0/K2).
 *
 * Misst den Trefferradius-Pfad von thorn_storm am ECHTEN Bind-Spielermodus
 * (createSimBindSource, combat:"player", Default-Charakter + Default-Build:
 * kael, keine Passives). 10 Sim-Sekunden (= 600 Ticks à 1/60 s), thorn_storm
 * auf L8, 12 stehende Gegner im Ring — gezaehlt werden die ueberlebten Treffer
 * ueber den HIT-Sink der Quelle (dieselbe Zahl, die der Fx-Pfad bekommt).
 *
 * Messgroessen:
 *   - hits          Trefferzahl in 10 s
 *   - hitsPerSecond hits / 10
 *   - projectileRadius  p.radius des ersten echten Projektils
 *   - weaponRadius      w.radius (effectiveRadius aus der Stufe bzw. Default)
 *
 * Varianten: Default (kael, keine Passives) und hourglass L5 (areaPct-Bonus)
 * — die zweite zeigt, ob Item-Flaechenboni den TREFFERRADIUS erreichen.
 *
 * Kein WebGL, kein Browser, keine flock-Sperre (reine Node-Sim-Ticks).
 * Keine Produktionsdatei wird gepatcht: der Build laeuft ueber den
 * dokumentierten Annahme-Seam `chestRewardTarget` (Entry: powerupsLayer.build).
 *
 * Aufruf:
 *   node scripts/m11-thorn-radius-probe.mjs --tag vorher|nachher
 * Beleg: ~/games/.evidence/m11-render3d-thorn-storm-radius-ssot/<tag>.json
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

// Node 22.14 loest extensionlose TS-Imports (src/**) nicht auf. Deshalb
// buendelt sich dieses Skript beim ersten Aufruf mit rolldown (vite 8) in
// ~/tmp und startet den Bundel-Kindprozess; der Bundel-Lauf ist markiert.
if (!process.env.LF_THORN_PROBE_BUNDLE) {
  const dir = join(homedir(), "tmp/m11-render3d-thorn-storm-radius-ssot");
  mkdirSync(dir, { recursive: true });
  const bundle = join(dir, "thorn-radius-probe.bundle.mjs");
  const build = spawnSync(
    "npx",
    ["rolldown", new URL(import.meta.url).pathname, "-o", bundle, "--format", "esm", "--platform", "node", "--inlineDynamicImports"],
    { stdio: "inherit", cwd: new URL("..", import.meta.url).pathname },
  );
  if (build.status !== 0) process.exit(build.status ?? 1);
  const run = spawnSync(process.execPath, [bundle, ...process.argv.slice(2)], {
    stdio: "inherit",
    env: { ...process.env, LF_THORN_PROBE_BUNDLE: "1" },
  });
  process.exit(run.status ?? 1);
}

const { setGameView } = await import("../src/config.ts");
const { createSimBindSource, THORN_STORM_SPEC, THORN_SPEC } = await import("../src/render3d/simSource.ts");
const { PASSIVES } = await import("../src/data/passives.ts");
const { EVOLUTION_WEAPONS } = await import("../src/data/evolution-weapons.ts");

const argOf = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? true) : fallback;
};
const tag = argOf("tag", "vorher");
const outPath = argOf(
  "out",
  join(homedir(), "games/.evidence/m11-render3d-thorn-storm-radius-ssot", `${tag}.json`),
);

const TICKS = 600; // 10 s à 1/60 s
const ENEMIES = 12;
const RING_PX = 56;

/** Default-Spielerpfad: thorn_storm L8, optional hourglass L5. */
function makeSource(hourglassLevel) {
  setGameView(640, 360, 1);
  const src = createSimBindSource(101, { combat: "player" });
  const build = {
    weapons: [{ id: "thorn_storm", level: 8, timer: 0 }],
    passives: hourglassLevel > 0 ? [{ id: "hourglass", level: hourglassLevel }] : [],
  };
  let current = build;
  src.chestRewardTarget = { getBuild: () => current, setBuild: (b) => { current = b; } };
  src.stepTick(); // Build-Referenz neu → rebuildPlayerWeapons im Kampf-Schritt
  src.entities.length = 0; // Wellen-Bestand raus
  return src;
}

/** 12 stehende Gegner im Ring um den Spieler (uid-Set bleibt gepinnt). */
function placeRing(src, outUids) {
  for (let i = 0; i < ENEMIES; i++) {
    const a = (Math.PI * 2 * i) / ENEMIES;
    src.spawnAt("bogzombie", src.px + Math.cos(a) * RING_PX, src.py + Math.sin(a) * RING_PX);
    const e = src.entities[src.entities.length - 1];
    e.hp = 1e9; // kein Tod: jeder Kontakt zaehlt als HIT (Sink feuert nur bei hp > 0)
    outUids.add(e.uid);
  }
}

function run(hourglassLevel) {
  const src = makeSource(hourglassLevel);
  const uids = new Set();
  placeRing(src, uids);
  let hits = 0;
  src.addHitSink({ onSimHit() { hits++; } });
  const shot = src.weapons.find((x) => x.id === "thorn_storm");
  let projectileRadius = null;
  const base = new Map();
  for (const e of src.entities) base.set(e.uid, { x: e.x, y: e.y });
  for (let t = 0; t < TICKS; t++) {
    // Fremd-Spawns (Wellen) raus, Mess-Gegner an ihre Ringposition pinnen.
    for (let i = src.entities.length - 1; i >= 0; i--) {
      const e = src.entities[i];
      if (!uids.has(e.uid)) {
        src.entities.splice(i, 1);
        continue;
      }
      const b = base.get(e.uid);
      e.x = b.x;
      e.y = b.y;
      e.vx = 0;
      e.vy = 0;
      e.hp = 1e9;
      e.alive = true;
    }
    src.stepTick();
    if (projectileRadius === null) {
      const p = src.projectiles.find((q) => q.active && !q.visual);
      if (p) projectileRadius = p.radius;
    }
  }
  return {
    hourglass: hourglassLevel || 0,
    hits,
    hitsPerSecond: hits / (TICKS / 60),
    projectileRadius,
    weaponRadius: shot ? shot.radius : null,
    level: shot ? shot.count : null,
    surviving: src.entities.filter((e) => uids.has(e.uid)).length,
  };
}

const level8 = EVOLUTION_WEAPONS.thorn_storm?.levels[7] ?? null;
const runs = { default: run(0), hourglassL5: run(5) };
// Determinismus: derselbe Aufruf muss dieselbe Trefferzahl liefern.
const repeat = run(0);
const result = {
  script: "scripts/m11-thorn-radius-probe.mjs",
  tag,
  at: new Date().toISOString(),
  renderer: "keine GPU (Node-Sim-Ticks, kein WebGL)",
  entry: "createSimBindSource(101,{combat:'player'}), Default-Charakter (kael), thorn_storm L8",
  ticks: TICKS,
  enemies: ENEMIES,
  ringPx: RING_PX,
  ssot: {
    thornStormL8: level8,
    thornStormSpecRadius: THORN_STORM_SPEC.radius,
    thornSpecRadius: THORN_SPEC.radius,
    hourglassAreaPctL5: PASSIVES.hourglass.levels[4].mods.areaPct,
  },
  runs,
  determinism: { firstHits: runs.default.hits, secondHits: repeat.hits, equal: runs.default.hits === repeat.hits },
};
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
console.log(`[thorn-radius] JSON: ${outPath}`);
