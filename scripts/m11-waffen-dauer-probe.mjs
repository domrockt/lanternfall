#!/usr/bin/env node
/**
 * m11-waffen-dauer-probe.mjs — Lane m11-render3d-waffen-dauer-mods (K0/K4).
 *
 * Misst am ECHTEN Bind-Spielermodus (createSimBindSource, combat:"player"),
 * ob die Dauer-Mods (Hourglass → `durationPct`) auf die drei v1-Dauerstellen
 * wirken, die im Bind-Rebuild bisher feste Zahlen waren:
 *
 *   frost    → `e.slowTimer` (v1 fireFrost 1,4 s) + `e.freezeTimer` (Stufe)
 *   lantern  → `w.orbTimeLeft` (v1 fireLantern: effectiveDuration(stats.duration))
 *   thorn    → `p.life` des Dornen-Projektils (v1 effectiveDuration(1,2))
 *   thorn_storm → dasselbe mit der Evo-Spec (1,5 s)
 *
 * Je Waffe drei Builds: ohne Sanduhr, Sanduhr L1, Sanduhr L5. Die Mods kommen
 * ausschliesslich aus `PASSIVES.hourglass` (perLevel durationPct 10/Stufe) —
 * keine Zahl in diesem Skript.
 *
 * Kein WebGL, kein Browser, keine flock-Sperre (reine Sim-Ticks in Node).
 * Keine Produktionsdatei wird gepatcht: der Build wird ueber den dokumentierten
 * Annahme-Ziel-Seam `chestRewardTarget` (Entry: powerupsLayer.build) gesetzt.
 *
 * Aufruf:
 *   node scripts/m11-waffen-dauer-probe.mjs --tag vorher|nachher
 * Beleg: ~/games/.evidence/m11-render3d-waffen-dauer-mods/<tag>.json
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

// Node 22 kann .ts nur mit Flag laden — Skript re-exec't sich selbst (Muster
// scripts/m10-ai-budget.mjs).
if (!process.execArgv.some((a) => a.includes("experimental-strip-types"))) {
  const r = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "--no-warnings", new URL(import.meta.url).pathname, ...process.argv.slice(2)],
    { stdio: "inherit" },
  );
  process.exit(r.status ?? 1);
}

const { setGameView } = await import("../src/config.ts");
const { createSimBindSource } = await import("../src/render3d/simSource.ts");
const { PASSIVES } = await import("../src/data/passives.ts");
const { WEAPONS } = await import("../src/data/weapons.ts");
const { EVOLUTION_WEAPONS } = await import("../src/data/evolution-weapons.ts");

const argOf = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? true) : fallback;
};
const tag = argOf("tag", "vorher");
const outPath = argOf(
  "out",
  join(homedir(), "games/.evidence/m11-render3d-waffen-dauer-mods", `${tag}.json`),
);

/** Build mit genau einer Waffe (Stufe 8) und optionaler Sanduhr. */
function makeSource(weaponId, hourglassLevel) {
  setGameView(640, 360, 1);
  const src = createSimBindSource(101, { combat: "player" });
  const build = {
    weapons: [{ id: weaponId, level: 8, timer: 0 }],
    passives: hourglassLevel > 0 ? [{ id: "hourglass", level: hourglassLevel }] : [],
  };
  let current = build;
  src.chestRewardTarget = { getBuild: () => current, setBuild: (b) => { current = b; } };
  src.stepTick(); // Build-Referenz geaendert → rebuildPlayerWeapons im Kampf-Schritt
  src.entities.length = 0; // Wellen-Gegner raus; nur die Mess-Gegner bleiben
  return src;
}

function weaponOf(src, id) {
  const w = src.weapons.find((x) => x.id === id);
  if (!w) throw new Error(`Waffe ${id} fehlt im Bind-Build (${src.weapons.map((x) => x.id).join(",")})`);
  return w;
}

function placeEnemy(src) {
  src.spawnAt("bogzombie", src.px + 20, src.py);
  const e = src.entities[src.entities.length - 1];
  e.hp = 100000; // kein Tod während der Messung
  return e;
}

/** frost: Slow-/Freeze-Timer nach einem Puls. */
function measureFrost(hourglassLevel) {
  const src = makeSource("frost", hourglassLevel);
  const w = weaponOf(src, "frost");
  const e = placeEnemy(src);
  src.fireDirectWeapon(w, "frost");
  return { slowTimer: e.slowTimer, freezeTimer: e.freezeTimer, levelFreeze: w.freeze };
}

/** lantern: Rest-Standzeit der Lichter nach dem Zuenden. */
function measureLantern(hourglassLevel) {
  const src = makeSource("lantern", hourglassLevel);
  const w = weaponOf(src, "lantern");
  src.fireLanternOrbs(w);
  return { orbTimeLeft: w.orbTimeLeft, levelDuration: w.duration };
}

/** thorn / thorn_storm: Leben des ersten echten Projektils. */
function measureThorn(id, hourglassLevel) {
  const src = makeSource(id, hourglassLevel);
  const w = weaponOf(src, id);
  src.fireThornFan(w);
  const p = src.projectiles.find((q) => q.active && !q.visual);
  if (!p) throw new Error(`${id}: kein Projektil gespawnt`);
  return { projectileLife: p.life, levelDuration: w.duration };
}

const levels = [0, 1, 5];
const measurements = {
  frost: {},
  lantern: {},
  thorn: {},
  thorn_storm: {},
};
for (const lv of levels) {
  measurements.frost[lv] = measureFrost(lv);
  measurements.lantern[lv] = measureLantern(lv);
  measurements.thorn[lv] = measureThorn("thorn", lv);
  measurements.thorn_storm[lv] = measureThorn("thorn_storm", lv);
}

const result = {
  script: "scripts/m11-waffen-dauer-probe.mjs",
  tag,
  at: new Date().toISOString(),
  renderer: "keine GPU (Node-Sim-Ticks, kein WebGL)",
  hourglassDurationPct: {
    L1: PASSIVES.hourglass.levels[0].mods.durationPct,
    L5: PASSIVES.hourglass.levels[4].mods.durationPct,
  },
  ssot: {
    frostL8: WEAPONS.frost.levels[7],
    lanternL8: WEAPONS.lantern.levels[7],
    thornL8: WEAPONS.thorn.levels[7],
    thornStormL8: EVOLUTION_WEAPONS.thorn_storm?.levels[7] ?? null,
  },
  measurements,
  expectedFactor: {
    0: 1,
    L1: 1 + (PASSIVES.hourglass.levels[0].mods.durationPct ?? 0) / 100,
    L5: 1 + (PASSIVES.hourglass.levels[4].mods.durationPct ?? 0) / 100,
  },
};

mkdirSync(resolve(outPath, ".."), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`);

console.log(`m11-waffen-dauer-probe [${tag}] → ${outPath}`);
for (const key of ["frost", "lantern", "thorn", "thorn_storm"]) {
  const m = measurements[key];
  console.log(
    `${key.padEnd(12)} ${Object.entries(m)
      .map(([lv, v]) => `L${lv}: ${Object.entries(v).map(([k, x]) => `${k}=${x}`).join(" ")}`)
      .join(" | ")}`,
  );
}
console.log(`erwarteter Faktor ohne Sanduhr/L1/L5: 1 / ${result.expectedFactor.L1} / ${result.expectedFactor.L5}`);
