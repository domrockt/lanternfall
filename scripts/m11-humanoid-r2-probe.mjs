#!/usr/bin/env node
/**
 * Probe für Lane m11-enemies-humanoid-16-r2 (Karte #17566): sammelt die art-director-Urteile
 * der 2.-Pass-Re-Renders als ein JSON.
 *
 * Quelle: ~/games/.evidence/m11-enemies-humanoid-16-r2/<typ>/
 *   - art-director-urteil.md  (Urteilstext, Note X/5, PASS/FAIL)
 *   - result.json             (Schmiede-Job: id, status, seconds)
 * Ziel:   ~/games/.evidence/m11-enemies-humanoid-16-r2/urteile.json
 *
 * Aufruf: node scripts/m11-humanoid-r2-probe.mjs [--evidence <dir>] [--out <file>]
 * Kein Blockier-Wait, kein Netz: reines Lesen lokaler Belege. Exit 0 immer — fehlende
 * Typen werden als { status: "missing" } gemeldet (Lane läuft gestaffelt).
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import os from "node:os";

const TYPES = [
  "bogzombie", "cultist", "knight", "imp",
  "skeleton", "ghoul", "wraith", "banshee",
  "witchling", "lich", "voidcaller",
  "scarecrow", "golem", "gargoyle",
  "harpy", "abom",
];

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const evidenceDir = arg("--evidence", join(os.homedir(), "games", ".evidence", "m11-enemies-humanoid-16-r2"));
const outFile = arg("--out", join(evidenceDir, "urteile.json"));

/** Parse "Note X/5" bzw. "X/5" plus PASS/FAIL aus dem Urteilstext. */
function parseVerdict(text) {
  if (!text) return null;
  const note = text.match(/Note\s*(\d)\s*\/\s*5/);
  const fail = /\bFAIL\b/.test(text);
  const pass = /\bPASS\b/.test(text);
  return {
    note: note ? Number(note[1]) : null,
    verdict: fail ? "FAIL" : pass ? "PASS" : null,
  };
}

const entries = {};
for (const type of TYPES) {
  const dir = join(evidenceDir, type);
  if (!existsSync(dir)) {
    entries[type] = { status: "missing" };
    continue;
  }
  const files = existsSync(dir) ? readdirSync(dir) : [];
  const resultPath = join(dir, "result.json");
  const urteilPath = files.find((f) => f.startsWith("art-director-urteil"));
  let job = null;
  try {
    const r = JSON.parse(readFileSync(resultPath, "utf8"));
    job = { id: r.id, status: r.status, seconds: r.seconds ?? null };
  } catch {
    job = null;
  }
  let verdict = null;
  if (urteilPath) {
    try {
      verdict = parseVerdict(readFileSync(join(dir, urteilPath), "utf8"));
      verdict.source = urteilPath;
    } catch {
      verdict = null;
    }
  }
  entries[type] = {
    status: job && verdict ? "judged" : job ? "rendered-unjudged" : "partial",
    job,
    verdict,
    evidenceFiles: files,
  };
}

const judged = Object.values(entries).filter((e) => e.verdict);
const passCount = judged.filter((e) => e.verdict.verdict === "PASS" || (e.verdict.note ?? 0) >= 4).length;
const summary = {
  generatedAt: new Date().toISOString(),
  evidenceDir,
  typesTotal: TYPES.length,
  judged: judged.length,
  pass: passCount,
  fail: judged.length - passCount,
  missing: Object.values(entries).filter((e) => e.status === "missing").length,
  entries,
};

writeFileSync(outFile, JSON.stringify(summary, null, 1) + "\n");
console.log(JSON.stringify({ generatedAt: summary.generatedAt, typesTotal: summary.typesTotal, judged: summary.judged, pass: summary.pass, fail: summary.fail, missing: summary.missing, out: outFile }, null, 1));
