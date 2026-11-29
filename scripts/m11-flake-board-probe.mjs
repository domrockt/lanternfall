/**
 * m11-flake-board-probe (Lane m11-tests-flake-board, K1/K4)
 *
 * Misst die Flak-Rate der beiden auf main beobachteten Test-Flakes:
 *   (a) tests/separation-crowd.test.ts — "500 Query-Zyklen unter 5 ms"
 *       (Median aus 3 Laeufen, beobachtet 5.08 vs 5 ms)
 *   (b) tests/sim-parity-guard.test.ts — Dump-Verzeichnis-Race
 * Jeder Test wird (1) 12x isoliert und (2) 12x gemischt mit seiner
 * Nachbarschafts-Suite (SpatialHash/Separation/Sim) ausgefuehrt.
 *
 * Werkzeug, kein Deliverable-Code: Ausgabe ist ein JSON-Beleg
 * (Standardpfad unter ~/games/.evidence/m11-tests-flake-board/).
 * Kein flock: keine FPS/Echtzeit-Messung, Timing-Flake soll gerade UNTER
 * Last sichtbar werden.
 *
 * Nutzung:
 *   node scripts/m11-flake-board-probe.mjs --phase=baseline --runs=12 \
 *     --out=/home/ai/games/.evidence/m11-tests-flake-board/probe-baseline.json
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

function arg(name, def) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split("=").slice(1).join("=") : def;
}

const phase = arg("phase", "baseline");
const runs = Number(arg("runs", "12"));
const out = arg(
  "out",
  `${homedir()}/games/.evidence/m11-tests-flake-board/probe-${phase}.json`,
);

const SEP = "tests/separation-crowd.test.ts";
const PARITY = "tests/sim-parity-guard.test.ts";
const NEIGHBORS = [
  "tests/spatial-hash.test.ts",
  "tests/separation-budget.test.ts",
  "tests/boss-stack-separation.test.ts",
  "tests/sim-state.test.ts",
];

function runVitest(files) {
  const started = Date.now();
  let ok = true;
  let tail = "";
  try {
    tail = execFileSync(
      "npx",
      ["vitest", "run", ...files, "--reporter=dot"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 900_000 },
    );
  } catch (e) {
    ok = false;
    tail = `${e.stdout ?? ""}\n${e.stderr ?? ""}`;
  }
  const durMs = Date.now() - started;
  const medians = [...tail.matchAll(/Median: ([\d.]+) ms/g)].map((m) =>
    Number(m[1]),
  );
  return { ok, durMs, timingMediansMs: medians, tail: tail.slice(-1500) };
}

const result = {
  phase,
  runsPerPhase: runs,
  startedAt: new Date().toISOString(),
  phases: {},
};

for (const [name, files] of [
  ["isolated-sep", [SEP]],
  ["isolated-parity", [PARITY]],
  ["mixed", [SEP, PARITY, ...NEIGHBORS]],
]) {
  const runsArr = [];
  for (let i = 0; i < runs; i++) {
    const r = runVitest(files);
    runsArr.push(r);
    console.log(
      `[probe ${phase}] ${name} ${i + 1}/${runs}: ` +
        `${r.ok ? "PASS" : "FAIL"} in ${(r.durMs / 1000).toFixed(1)}s` +
        (r.timingMediansMs.length ? ` median=${r.timingMediansMs.join(",")} ms` : ""),
    );
  }
  const fails = runsArr.filter((r) => !r.ok);
  result.phases[name] = {
    files,
    pass: runsArr.length - fails.length,
    fail: fails.length,
    runs: runsArr.map((r, i) => ({
      i: i + 1,
      ok: r.ok,
      durMs: r.durMs,
      timingMediansMs: r.timingMediansMs,
      ...(r.ok ? {} : { tail: r.tail }),
    })),
  };
}

result.finishedAt = new Date().toISOString();
result.verdict =
  result.phases["isolated-sep"].fail +
    result.phases["isolated-parity"].fail +
    result.phases["mixed"].fail ===
  0
    ? "STABLE"
    : "FLAKY";

mkdirSync(out.substring(0, out.lastIndexOf("/")), { recursive: true });
writeFileSync(out, JSON.stringify(result, null, 2));
console.log(`[probe ${phase}] verdict=${result.verdict} -> ${out}`);
