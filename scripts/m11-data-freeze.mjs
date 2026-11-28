#!/usr/bin/env node
// m11-data-freeze (Lane m11-data-freeze, Karten #14858/#14860): friert die
// v1-Datenbasis (src/data + XP-/Skalierungs-Konstanten) als maschinenlesbaren,
// kanonischen Snapshot ein — Referenz für alle M11-Umbauten (Split, HD-2D,
// M11-gate). Die Lane liest src/data NUR; das Skript schreibt nichts zurück.
//
// Modus (Default): Snapshot neu erzeugen und nach docs/reference/v1-content-snapshot.json
//   schreiben (deterministisch: sortierte Keys, kein Zeitstempel, 2 Laeufe
//   sind byte-identisch).
// Modus --check: Ist-Stand gegen den committeten Snapshot vergleichen; bei
//   Drift pro Tabelle eine Diff-Ausgabe (geaenderte Pfade alt -> neu) und
//   exit 1. Für M11-Gate-Jobs: `node scripts/m11-data-freeze.mjs --check`.
//
// Aufbau des Snapshots:
//   counts        Inhaltszaehlung (Soll 30/6/6/6/6/2, wie scripts/acceptance-count.mjs)
//   hashes        stabiler sha256 je Tabelle (ueber kanonisches JSON, sortierte Keys)
//   tables        der Inhalt: enemies, weapons, evolutionWeapons, evolutions,
//                 passives, bosses, characters, waves (Mixes + 30 Wellen +
//                 Konstanten), xpScaling (Gems, XP-Kurve, Skalierungs-Konstanten
//                 + Kennlinien je Minute)
import { createServer } from "vite";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const SNAP_PATH = "docs/reference/v1-content-snapshot.json";
const SCHEMA = "m11-data-freeze/v1";
const EXPECTED_COUNTS = {
  enemies: 30, weapons: 6, powerups: 6, evolutions: 6, bosses: 6, characters: 2,
};
const XP_CURVE_LEVELS = 40; // xpToNext fuer Level 1..40
const SCALE_MINUTES = 30; // Kennlinien fuer Minute 0..30

/** Kanonische Form: Keys rekursiv sortiert (Arrays bleiben in Reihenfolge). */
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
    return out;
  }
  return value;
}

const stableStringify = (value) => JSON.stringify(canonical(value), null, 2) + "\n";
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

/** Ist-Stand aus den TS-Daten laden (Vite-SSR, Muster scripts/acceptance-count.mjs). */
async function loadCurrent() {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  try {
    const data = await server.ssrLoadModule("/src/data/index.ts");
    const xp = await server.ssrLoadModule("/src/logic/xp.ts");
    const scaling = await server.ssrLoadModule("/src/logic/scaling.ts");

    const waves = data.WAVES.map((w) => ({
      minute: w.minute,
      spawnRate: w.spawnRate,
      mix: w.mix,
      special: w.special,
      elitePack: w.elitePack,
      bossIndex: w.bossIndex,
    }));

    const xpToNextByLevel = {};
    for (let level = 1; level <= XP_CURVE_LEVELS; level++) {
      xpToNextByLevel[String(level)] = xp.xpToNext(level);
    }

    const scaleCurves = { hp: {}, damage: {}, speed: {} };
    for (let minute = 0; minute <= SCALE_MINUTES; minute++) {
      const s = minute * 60;
      scaleCurves.hp[String(minute)] = {
        tier0: scaling.enemyHpScale(s, 0),
        tier4: scaling.enemyHpScale(s, 4),
      };
      scaleCurves.damage[String(minute)] = scaling.enemyDamageScale(s);
      scaleCurves.speed[String(minute)] = scaling.enemySpeedScale(s);
    }

    const tables = {
      enemies: data.ENEMIES,
      weapons: data.WEAPONS,
      evolutionWeapons: data.EVOLUTION_WEAPONS,
      evolutions: data.EVOLUTIONS,
      passives: data.PASSIVES,
      bosses: data.BOSSES,
      characters: data.CHARACTERS,
      waves: {
        tierMixes: data.TIER_MIXES,
        midGameMix: data.MID_GAME_MIX,
        lateGameMix: data.LATE_GAME_MIX,
        waves,
        constants: {
          finalBossIndex: data.FINAL_BOSS_INDEX,
          lateGameMinute: data.LATE_GAME_MINUTE,
          midGameMixFirstMinute: data.MID_GAME_MIX_MINUTE,
          midGameMixLastMinute: data.MID_GAME_MIX_LAST_MINUTE,
          spawnDamp1824: data.SPAWN_DAMP_18_24,
          spawnDamp1824StartMinute: data.SPAWN_DAMP_18_24_START_MINUTE,
          spawnDamp1824RampS: data.SPAWN_DAMP_18_24_RAMP_S,
          spawnDampBaseRate: data.SPAWN_DAMP_BASE_RATE,
        },
      },
      xpScaling: {
        gems: xp.GEMS,
        gemValueRamp: xp.GEM_VALUE_RAMP,
        constants: {
          xpEndgameStartN: xp.XP_ENDGAME_START_N,
          xpEndgameMult: xp.XP_ENDGAME_MULT,
          baseViewArea: scaling.BASE_VIEW_AREA,
          dawnDuration: scaling.DAWN_DURATION,
          finalBossAtSecond: scaling.FINAL_BOSS_AT,
          hpReliefMax: scaling.HP_RELIEF_MAX,
          hpReliefStartS: scaling.HP_RELIEF_START_S,
          hpReliefRampS: scaling.HP_RELIEF_RAMP_S,
          lateGameActiveCap: scaling.LATE_GAME_ACTIVE_CAP,
          lateGameStartMinute: scaling.LATE_GAME_START_MINUTE,
        },
        xpToNextByLevel,
        scaleCurves,
      },
    };

    const counts = {
      enemies: Object.keys(data.ENEMIES).length,
      weapons: Object.keys(data.WEAPONS).length,
      powerups: Object.keys(data.PASSIVES).length,
      evolutions: data.EVOLUTIONS.length,
      bosses: data.BOSSES.length,
      characters: Object.keys(data.CHARACTERS).length,
    };

    const hashes = {};
    for (const [name, table] of Object.entries(tables)) {
      hashes[name] = sha256(stableStringify(table));
    }
    return { schema: SCHEMA, counts, hashes, tables };
  } finally {
    await server.close();
  }
}

/** Blatt-Pfade (a.b.c / arr.i) eines kanonischen Werts sammeln. */
function leafPaths(value, prefix = "", out = []) {
  if (Array.isArray(value)) {
    value.forEach((v, i) => leafPaths(v, `${prefix}.${i}`, out));
  } else if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value)) leafPaths(value[key], `${prefix}.${key}`, out);
  } else {
    out.push([prefix, value]);
  }
  return out;
}

/** Diff zweier Tabellen als Zeilen "pfad: alt -> neu". */
function diffTable(oldTable, newTable, maxLines = 40) {
  const oldLeaves = new Map(leafPaths(canonical(oldTable)));
  const newLeaves = new Map(leafPaths(canonical(newTable)));
  const lines = [];
  for (const [path, value] of oldLeaves) {
    if (!newLeaves.has(path)) lines.push(`- ${path} = ${JSON.stringify(value)} (entfernt)`);
    else if (JSON.stringify(newLeaves.get(path)) !== JSON.stringify(value)) {
      lines.push(`~ ${path}: ${JSON.stringify(value)} -> ${JSON.stringify(newLeaves.get(path))}`);
    }
  }
  for (const [path, value] of newLeaves) {
    if (!oldLeaves.has(path)) lines.push(`+ ${path} = ${JSON.stringify(value)} (neu)`);
  }
  lines.sort();
  if (lines.length > maxLines) {
    return [...lines.slice(0, maxLines), `... und ${lines.length - maxLines} weitere Aenderungen`];
  }
  return lines;
}

async function main() {
  const check = process.argv.includes("--check");

  if (check) {
    let committed;
    try {
      committed = JSON.parse(readFileSync(SNAP_PATH, "utf8"));
    } catch (err) {
      console.error(`--check FAIL: Snapshot nicht lesbar: ${SNAP_PATH} (${err.message})`);
      process.exitCode = 1;
      return;
    }
    const current = await loadCurrent();
    const problems = [];

    // Snapshot-Integritaet: committete Hashes muessen zu committeten tables passen
    // (schuetzt den Snapshot selbst vor Tampering/Teil-Edits).
    for (const [name, hash] of Object.entries(committed.hashes ?? {})) {
      const recomputed = sha256(stableStringify(committed.tables?.[name] ?? {}));
      if (recomputed !== hash) {
        problems.push(`Snapshot inkonsistent: hashes.${name} passt nicht zu tables.${name}`);
      }
    }
    for (const [key, expected] of Object.entries(EXPECTED_COUNTS)) {
      if (committed.counts?.[key] !== expected) {
        problems.push(`Snapshot counts.${key}: soll ${expected}, ist ${committed.counts?.[key]}`);
      }
      if (current.counts[key] !== expected) {
        problems.push(`Ist counts.${key}: soll ${expected}, ist ${current.counts[key]}`);
      }
    }
    const drift = [];
    for (const name of Object.keys(current.hashes)) {
      if (committed.hashes?.[name] !== current.hashes[name]) {
        drift.push(name);
        console.error(`DRIFT in Tabelle "${name}":`);
        for (const line of diffTable(committed.tables?.[name] ?? {}, current.tables[name])) {
          console.error(`  ${line}`);
        }
      }
    }
    for (const name of Object.keys(committed.hashes ?? {})) {
      if (!(name in current.hashes)) problems.push(`Tabelle "${name}" fehlt im Ist-Stand`);
    }

    if (problems.length > 0 || drift.length > 0) {
      if (problems.length > 0) console.error(`--check FAIL: ${problems.join("; ")}`);
      console.error(
        `--check FAIL: ${drift.length} Tabelle(n) mit Drift (${drift.join(", ")}) — ` +
          `src/data entspricht nicht dem committeten v1-Snapshot. ` +
          `Bei beabsichtigter Aenderung: Snapshot regenerieren ` +
          `(node scripts/m11-data-freeze.mjs) und begründet mitcommitten.`,
      );
      process.exitCode = 1;
    } else {
      console.log(
        `--check ok: Zählung ${Object.values(current.counts).join("/")} — ` +
          `${Object.keys(current.hashes).length} Tabellen byteidentisch zum Snapshot (${SNAP_PATH}).`,
      );
    }
    return;
  }

  const snapshot = await loadCurrent();
  const countsOk = Object.entries(EXPECTED_COUNTS).every(
    ([k, v]) => snapshot.counts[k] === v,
  );
  const out = stableStringify(snapshot);
  mkdirSync(dirname(SNAP_PATH), { recursive: true });
  writeFileSync(SNAP_PATH, out);
  console.log(
    JSON.stringify(
      {
        ok: countsOk,
        counts: snapshot.counts,
        expected: EXPECTED_COUNTS,
        hashes: snapshot.hashes,
        written: SNAP_PATH,
        bytes: out.length,
      },
      null,
      2,
    ),
  );
  process.exitCode = countsOk ? 0 : 1;
}

main();
