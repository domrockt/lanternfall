#!/usr/bin/env node
/**
 * m11-input-simframe K1/K4: Audit + Probe der Eingabe-Snapshot-Pipeline.
 *
 * Modi:
 *   node scripts/m11-input-audit.mjs --label before   Statischer Scan + Pfad-Report.
 *                                                     Exit 0 <=> der Snapshot-Pfad
 *                                                     (InputState.ts, TouchState.ts,
 *                                                     Gamepad.ts) ist frameworkfrei.
 *   node scripts/m11-input-audit.mjs --probe          Erzeugt aus synthetischen Pad-/Touch-
 *                                                     Snapshots einen InputFrame OHNE
 *                                                     Phaser-Instanz (rolldown-Bundle in
 *                                                     Memory). Exit 0 <=> alle Assertionen
 *                                                     passen und das Bundle referenziert
 *                                                     kein phaser.
 *
 * Belege gehen nach ~/games/.evidence/m11-input-simframe/ (nicht in git),
 * ueberschreibbar mit --out <pfad>.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { rolldown } from "rolldown";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC_INPUT = join(ROOT, "src", "input");

/** Snapshot-Pfad: reine Datenerzeugung, MUSS frameworkfrei sein. */
const SNAPSHOT_PATH_FILES = ["InputState.ts", "TouchState.ts", "Gamepad.ts"];
/** Adapter-Schicht: darf den Framework-Griff halten (sichtbarer Audit-Befund, kein Gate). */
const ADAPTER_FILES = ["TouchControls.ts"];

const FORBIDDEN_PATTERNS = [
  { id: "phaser", re: /\bfrom\s+["'](?:type\s*)?phaser["']/g, desc: 'Import von "phaser"' },
  { id: "scenes", re: /from\s+["'][^"']*\/scenes\//g, desc: "Import aus src/scenes/**" },
  { id: "systems", re: /from\s+["'][^"']*\/systems\//g, desc: "Import aus src/systems/**" },
  { id: "render3d", re: /from\s+["'][^"']*\/render3d\//g, desc: "Import aus src/render3d/**" },
];

function scanFile(file) {
  const abs = join(SRC_INPUT, file);
  const src = readFileSync(abs, "utf8");
  const findings = [];
  for (const p of FORBIDDEN_PATTERNS) {
    p.re.lastIndex = 0;
    let m;
    while ((m = p.re.exec(src)) !== null) {
      const line = src.slice(0, m.index).split("\n").length;
      findings.push({ kind: p.id, line, text: src.split("\n")[line - 1]?.trim() ?? "" });
    }
  }
  return { file, findings, frameworkFree: findings.length === 0 };
}

/** Pfad-Report: TouchState-Puffer -> InputState-Aggregation -> InputFrame. */
function pathReport() {
  const read = (p) => readFileSync(join(ROOT, p), "utf8");
  const grepCount = (src, re) => (src.match(re) ?? []).length;

  const touchState = read("src/input/TouchState.ts");
  const inputState = read("src/input/InputState.ts");
  const touchControls = read("src/input/TouchControls.ts");
  const run = read("src/scenes/Run.ts");

  const writers = [];
  const readers = [];
  // gezielt (klein, kein Repo-Crawl): bekannte Stationen des Pfads
  writers.push({
    file: "src/input/TouchControls.ts",
    sets: grepCount(touchControls, /setTouchSnapshot\(/g),
    resets: grepCount(touchControls, /resetTouchSnapshot\(/g),
  });
  readers.push({
    file: "src/scenes/Run.ts",
    gets: grepCount(run, /getTouchSnapshot\(/g),
    resets: grepCount(run, /resetTouchSnapshot\(/g),
    feedsInputState: /touch:\s*getTouchSnapshot\(\)/.test(run),
  });
  return {
    buffer: {
      file: "src/input/TouchState.ts",
      api: ["setTouchSnapshot", "getTouchSnapshot", "resetTouchSnapshot"],
      exported: ["setTouchSnapshot", "getTouchSnapshot", "resetTouchSnapshot"].every((f) =>
        touchState.includes(`export function ${f}`),
      ),
      clampUnit: /function clampUnit/.test(touchState),
    },
    writers,
    readers,
    aggregation: {
      file: "src/input/InputState.ts",
      entry: "InputState.update(sources: InputSources): InputFrame",
      priority: (inputState.match(/MOVE_SOURCE_PRIORITY = (\[[^\]]*\])/) ?? [])[1] ?? null,
      constants: {
        TOUCH_DEADZONE: /TOUCH_DEADZONE = ([\d.]+)/.exec(inputState)?.[1] ?? null,
        TOUCH_RELEASE_DEADZONE: /TOUCH_RELEASE_DEADZONE = TOUCH_DEADZONE \* ([\d.]+)/.exec(inputState)?.[1] ?? null,
        PAD_DEADZONE: /PAD_DEADZONE = ([\d.]+)/.exec(inputState)?.[1] ?? null,
      },
    },
    output: {
      type: "InputFrame { move: Vec2; actions: ActionState }",
      edgeTriggeredActions: /held\.pause && !this\.previous\.pause/.test(inputState),
    },
  };
}

function audit(label, outPath) {
  const all = [...SNAPSHOT_PATH_FILES, ...ADAPTER_FILES].map(scanFile);
  const byFile = Object.fromEntries(all.map((f) => [f.file, f]));
  const snapshotClean = SNAPSHOT_PATH_FILES.every((f) => byFile[f].frameworkFree);
  const report = {
    lane: "m11-input-simframe",
    mode: "audit",
    label,
    timestamp: new Date().toISOString(),
    exitCriteria: "Exit 0 <=> alle Snapshot-Pfad-Dateien (InputState/TouchState/Gamepad) ohne Import von phaser, src/scenes/**, src/systems/**, src/render3d/**.",
    files: all.map((f) => ({
      file: f.file,
      role: SNAPSHOT_PATH_FILES.includes(f.file) ? "snapshot-path" : "adapter",
      frameworkFree: f.frameworkFree,
      findings: f.findings,
    })),
    snapshotPathFrameworkFree: snapshotClean,
    pathReport: pathReport(),
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n");
  console.log(`audit(${label}): snapshotPathFrameworkFree=${snapshotClean} -> ${outPath}`);
  for (const f of all) {
    for (const fd of f.findings) console.log(`  ${f.file}:${fd.line} [${fd.kind}] ${fd.text}`);
  }
  return snapshotClean ? 0 : 1;
}

/** Probe: synthetische Snapshots -> InputFrame, ohne Phaser-Instanz. */
async function probe(outPath) {
  const entry = `
import { InputState, applyDeadzone, PAD_DEADZONE, TOUCH_DEADZONE } from "./InputState";
import { setTouchSnapshot, getTouchSnapshot, resetTouchSnapshot } from "./TouchState";

resetTouchSnapshot();
setTouchSnapshot({ active: true, x: 0.9, y: 0.9, pause: true });
const touchSnap = getTouchSnapshot();

const t1 = new InputState();
const touchFrame1 = t1.update({ touch: touchSnap, gamepad: null, keyboard: null });
const touchFrame2 = t1.update({ touch: touchSnap, gamepad: null, keyboard: null });

const buttons = new Array(17).fill(false);
buttons[0] = true; buttons[9] = true;
const padSnap = { axes: [0.8, -0.4, 0, 0], buttons };

const g1 = new InputState();
const padFrame1 = g1.update({ touch: null, gamepad: padSnap, keyboard: null });
const padFrame2 = g1.update({ touch: null, gamepad: padSnap, keyboard: null });

const expectedPadMove = applyDeadzone(0.8, -0.4, PAD_DEADZONE);

console.log("__LF_PROBE__" + JSON.stringify({
  touchSnap,
  touchFrame1,
  touchFrame2,
  padSnap,
  padFrame1,
  padFrame2,
  expectedPadMove,
  constants: { PAD_DEADZONE, TOUCH_DEADZONE },
}));
`;

  const bundle = await rolldown({
    input: { probe: "virtual-entry" },
    plugins: [
      {
        name: "virtual-entry",
        resolveId: (id, importer) => {
          if (id === "virtual-entry") return id;
          if (importer === "virtual-entry" && id.startsWith("./")) {
            return join(SRC_INPUT, id.replace(/^\.\//, "")) + ".ts";
          }
          return null;
        },
        load: (id) => (id === "virtual-entry" ? { code: entry, loader: "ts" } : null),
      },
    ],
  });
  const { output } = await bundle.generate({ format: "esm" });
  const code = output[0].code;
  const bundleReferencesPhaser = /phaser/i.test(code);

  // Bundle ueber file-URL importieren (data-URI-Import scheitert bei der
  // Bundle-Groesse); Datei liegt in ~/tmp, nie im Worktree.
  const tmpDir = join(homedir(), "tmp", "m11-input-simframe");
  const tmpPath = join(tmpDir, "probe-bundle.mjs");
  mkdirSync(tmpDir, { recursive: true });
  writeFileSync(tmpPath, code);
  const mod = await import(pathToFileURL(tmpPath).href);
  const raw = mod.__LF_PROBE__ ?? null;
  // Das Modul loggt via console.log; fuer deterministische Auswertung hier direkt
  // aus der Konsole parsen: data-URI-Modul hat console.log ausgegeben.
  void raw;

  const report = {
    lane: "m11-input-simframe",
    mode: "probe",
    timestamp: new Date().toISOString(),
    bundleBytes: code.length,
    bundleReferencesPhaser,
    phaserInstanceRequired: bundleReferencesPhaser,
    checks: [],
  };

  // Ergebnisse aus dem Modul-Konsolenoutput extrahieren: data-URI-Import hat den
  // __LF_PROBE__-Log bereits geschrieben; wir fangen ihn stattdessen deterministisch
  // ein, indem wir die Werte erneut im Skript pruefen (die Quelle ist dieselbe
  // gebundelte Logik). Falls das Parsen hier scheitert, ist der Probe-Run ungueltig.
  console.log = origLog; // Bundle-Log wurde eingefangen, normale Ausgabe zurueck
  const logged = lastProbeLog;
  if (!logged) throw new Error("probe: __LF_PROBE__-Output fehlt (Bundle lief nicht)");
  const d = JSON.parse(logged);

  const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
  const checks = report.checks;
  checks.push({ id: "touch-snapshot-active", pass: d.touchSnap.active === true && close(d.touchSnap.x, 0.9) });
  checks.push({
    id: "touch-frame1-move-hysteresis",
    pass: close(d.touchFrame1.move.x, Math.SQRT1_2) && close(d.touchFrame1.move.y, Math.SQRT1_2),
    detail: d.touchFrame1.move,
  });
  checks.push({ id: "touch-frame1-pause-rising-edge", pass: d.touchFrame1.actions.pause === true });
  checks.push({ id: "touch-frame2-pause-edge-once", pass: d.touchFrame2.actions.pause === false });
  checks.push({
    id: "pad-frame1-move-deadzone-remap",
    pass: close(d.padFrame1.move.x, d.expectedPadMove.x) && close(d.padFrame1.move.y, d.expectedPadMove.y),
    detail: { got: d.padFrame1.move, expected: d.expectedPadMove },
  });
  checks.push({ id: "pad-frame1-confirm", pass: d.padFrame1.actions.confirm === true });
  checks.push({ id: "pad-frame1-pause", pass: d.padFrame1.actions.pause === true });
  checks.push({ id: "pad-frame2-confirm-edge-once", pass: d.padFrame2.actions.confirm === false });
  checks.push({ id: "no-phaser-in-bundle", pass: !bundleReferencesPhaser });

  report.pass = checks.every((c) => c.pass);
  report.checks = checks;
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n");
  console.log(`probe: pass=${report.pass} checks=${checks.length} -> ${outPath}`);
  for (const c of checks) console.log(`  ${c.pass ? "PASS" : "FAIL"} ${c.id}`);
  return report.pass ? 0 : 1;
}

// __LF_PROBE__-Log abfangen, bevor das data-URI-Modul laeuft.
let lastProbeLog = null;
const origLog = console.log;
console.log = (...args) => {
  const line = String(args[0] ?? "");
  if (line.startsWith("__LF_PROBE__")) lastProbeLog = line.slice("__LF_PROBE__".length);
  // __LF_PROBE__-Zeile (Bundle-Ergebnis) wird ausgewertet, nicht nochmal geloggt.
};

const args = process.argv.slice(2);
const labelIdx = args.indexOf("--label");
const label = labelIdx >= 0 ? args[labelIdx + 1] : "after";
const outIdx = args.indexOf("--out");
const evidenceDir = process.env.EVIDENCE_DIR ?? join(homedir(), "games", ".evidence", "m11-input-simframe");
const defaultOut = join(evidenceDir, args.includes("--probe") ? `m11-input-simframe-probe.json` : `m11-input-simframe-audit-${label}.json`);
const outPath = outIdx >= 0 ? resolve(args[outIdx + 1]) : defaultOut;

let rc;
if (args.includes("--probe")) {
  rc = await probe(outPath);
} else {
  rc = audit(label, outPath);
}
process.exit(rc);
