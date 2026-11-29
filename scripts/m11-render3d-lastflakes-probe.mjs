#!/usr/bin/env node
/**
 * scripts/m11-render3d-lastflakes-probe.mjs — Lane m11-tests-render3d-lastflakes (#22731).
 *
 * Repro der dokumentierten Test-Flakiness unter Last (Beleg:
 * docs/lanes/m11-render3d-post-dim-glow.md, "Offene Punkte": render3d-boss-sim-bind /
 * terrain Timeouts bei parallelen GPU-/CPU-lastigen Jobs, 5000-ms-Limit; in
 * Isolation grün).
 *
 * Ablauf je Run:
 *  - STARTet L Busy-Worker (CPU-lastige Jobs wie im Lane-Betrieb, wo Builds,
 *    Probes und Vitest-Läufe paralleler Lanes um die 20 Kerne konkurrieren).
 *  - Läuft `vitest run` über die 3 betroffenen Testdateien (JSON-Reporter).
 *  - Protokolliert je Test: Datei, Titel, Dauer ms, Status, Timeout-Markierung.
 *
 * Nutzung:
 *   node scripts/m11-render3d-lastflakes-probe.mjs [runs=3] [load=10] [out.json]
 *
 * Default-Out: ~/games/.evidence/m11-tests-render3d-lastflakes/<before|after>.json
 * (Belege nach ~/games/.evidence/, nicht in git — Lane-Regeln 27.11./28.11.)
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";

const RUNS = Number(process.argv[2] ?? 3);
const LOAD = Number(process.argv[3] ?? 10);
/** Parallele echte Build-Jobs (tsc+vite), wie beim Merge-/Lane-Betrieb. */
const LANE_BUILD = 3;
const OUT = process.argv[4] ??
  path.join(homedir(), "games/.evidence/m11-tests-render3d-lastflakes", "before.json");
/** FULL=1: volles npm test wie am Merge-Gate (Flake-Kontext: parallele Suite + Lane-Last). */
const FULL = process.env.FULL === "1";

/** Die 3 im Briefing genannten Testdateien. */
const FILES = [
  "tests/render3d-boss-sim-bind.test.ts",
  "tests/terrain-coverage.test.ts",
  "tests/terrain-filter.test.ts",
];

const TIMEOUT_RE = /timed out|exceeded|timeout/i;

function busyWorker(ms) {
  // Reiner CPU-Busy-Loop (kein I/O), simuliert CPU-lastige Lane-Jobs.
  return spawn(
    process.execPath,
    ["-e", `const t0=Date.now();let x=0;while(Date.now()-t0<${ms}){x=(x*1103515245+12345)&0x7fffffff;}`],
    { stdio: "ignore" },
  );
}

async function runVitest(runIdx) {
  const jsonOut = path.join(tmpdir(), `lastflakes-probe-run${runIdx}-${Date.now()}.json`);
  const args = [
    "vitest", "run",
    ...(FULL ? [] : FILES), // FULL = volles npm test wie am Merge-Gate; sonst nur die 3 Dateien
    "--reporter=json",
    `--outputFile=${jsonOut}`,
  ];
  const t0 = Date.now();
  const child = spawn("npx", args, { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (d) => { stderr += d; });
  const code = await new Promise((res) => child.on("close", res));
  const wallMs = Date.now() - t0;
  let report = null;
  try {
    report = JSON.parse(readFileSync0(jsonOut));
  } catch {
    /* Fallthrough: Fehler unten melden */
  }
  return { runIdx, code, wallMs, stderr: stderr.slice(-2000), report, jsonOut };
}

// Kleiner Wrapper, damit import { readFileSync } genügt.
import { readFileSync, unlinkSync } from "node:fs";
function readFileSync0(p) {
  const data = readFileSync(p, "utf8");
  try { unlinkSync(p); } catch { /* egal */ }
  return data;
}

function perTest(report) {
  const rows = [];
  if (!report?.testResults) return rows;
  for (const suite of report.testResults) {
    const file = suite.name?.replace(/^.*tests\//, "tests/") ?? "?";
    for (const a of suite.assertionResults ?? []) {
      const msgs = (a.failureMessages ?? []).join("\n");
      rows.push({
        file,
        title: (a.ancestorTitles ?? []).concat(a.title ?? []).join(" > "),
        status: a.status,
        durationMs: a.duration ?? null,
        timedOut: a.status !== "passed" && TIMEOUT_RE.test(msgs),
      });
    }
  }
  return rows;
}

/** Echte Lane-Jobs: parallele `npm run build` (tsc + vite build) wie im Lane-Betrieb. */
function laneBuildJob(idx) {
  const child = spawn("npm", ["run", "build"], { stdio: "ignore", detached: true });
  return child;
}

async function main() {
  const results = [];
  for (let i = 0; i < RUNS; i++) {
    // Lastfenster über den ganzen Vitest-Lauf:
    //  - LANE_BUILD gleichzeitige echte `npm run build` (tsc + vite build) wie im Lane-Betrieb,
    //  - LOAD Busy-Worker (CPU 100 %) für Jobs, die nicht build-basiert sind.
    // Alles läuft im Hintergrund weiter, bis das Load-Fenster in finally beendet wird.
    const workers = [];
    for (let w = 0; w < LOAD; w++) workers.push(busyWorker(600_000));
    const laneJobs = [];
    for (let w = 0; w < LANE_BUILD; w++) laneJobs.push(laneBuildJob(w));
    try {
      const run = await runVitest(i);
      const tests = perTest(run.report);
      const nTimeout = tests.filter((t) => t.timedOut).length;
      const nFail = tests.filter((t) => t.status === "failed").length;
      const timeoutsByFile = {};
      for (const t of tests) {
        if (!t.timedOut) continue;
        timeoutsByFile[t.file] = (timeoutsByFile[t.file] ?? 0) + 1;
      }
      results.push({
        run: i,
        vitestExitCode: run.code,
        wallMs: run.wallMs,
        tests: tests.length,
        failed: nFail,
        timeouts: nTimeout,
        timeoutsByFile,
        slowest: [...tests]
          .sort((a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0))
          .slice(0, 8)
          .map((t) => ({ file: t.file, title: t.title, durationMs: t.durationMs, status: t.status })),
        detail: tests,
        stderrTail: run.code === 0 ? undefined : run.stderr,
      });
      console.log(`Run ${i + 1}/${RUNS}: exit=${run.code} tests=${tests.length} failed=${nFail} timeouts=${nTimeout} wall=${(run.wallMs / 1000).toFixed(1)}s${Object.keys(timeoutsByFile).length ? " files=" + JSON.stringify(timeoutsByFile) : ""}`);
    } finally {
      for (const w of workers) try { w.kill("SIGKILL"); } catch { /* egal */ }
      for (const j of laneJobs) try { process.kill(-j.pid, "SIGKILL"); } catch { try { j.kill("SIGKILL"); } catch { /* egal */ } }
    }
  }

  const summary = {
    files: FILES,
    runs: RUNS,
    loadWorkers: LOAD,
    timeoutRate: results.reduce((s, r) => s + r.timeouts, 0),
    failCount: results.reduce((s, r) => s + r.failed, 0),
    perRun: results.map((r) => ({
      run: r.run, exit: r.vitestExitCode, tests: r.tests, failed: r.failed,
      timeouts: r.timeouts, wallMs: r.wallMs,
      slowest: r.slowest,
    })),
    detail: results.flatMap((r) => r.detail.map((d) => ({ run: r.run, ...d }))),
  };
  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(summary, null, 2));
  console.log(`\nTimeouts gesamt: ${summary.timeoutRate} / ${RUNS * summary.perRun.reduce((s, r) => Math.max(s, r.tests), 0)} | Beleg: ${OUT}`);
}

main();
