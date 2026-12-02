#!/usr/bin/env node
/**
 * scripts/m11-guard-sweep.mjs — Lane m11-tests-guard-branch-lokal (K3).
 *
 * Sucht in dauerhaften Testdateien (tests/**.test.ts + src/**.test.ts) nach
 * git-History-Abfragen, die als geteilter Repo-Test eine BRANCH-LOKALE Tatsache
 * behaupten koennen:
 *   - `git diff --name-only ...`
 *   - `git merge-base ... HEAD`  (auch die legitime Form `--is-ancestor <commit> HEAD`)
 *
 * Jeder Fund muss bewertet sein. Bewertung:
 *   - ALLOWLIST unten: legitim, mit Begruendung (z. B. fester Baseline-Commit).
 *   - alles andere: UNBEWERTET -> Exit 1 ("branch-lokal = fixen oder begruenden").
 *
 * Kommentarzeilen (//, *, blockkommentar) werden ignoriert: sie fuehren nichts aus.
 *
 * Aufruf:
 *   node scripts/m11-guard-sweep.mjs           # Tabelle + Urteil, rc 0/1
 *   node scripts/m11-guard-sweep.mjs --json <pfad>  # zusaetzlich JSON-Beleg
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

// Muster absichtlich aus Teilen gebaut, damit dieses Skript sich nicht selbst findet.
const NEEDLES = [
  { id: "git-diff-name-only", text: ["git", "diff", "--name-only"].join(" ") },
  { id: "git-merge-base", text: ["git", "merge-base"].join(" ") },
];

/**
 * Legitime Funde. `match` muss im Fund-Snippet (getrimmte Zeile) vorkommen.
 * Jeder Eintrag MUSS eine Begruendung haben (wird unten geprueft).
 */
const ALLOWLIST = [
  {
    file: "tests/v1-baseline.test.ts",
    match: ["merge-base", "--is-ancestor"].join(" "),
    reason:
      "Fester Baseline-Commit aus docs/baselines: prueft nur, dass die Baseline ein " +
      "Ancestor von HEAD ist (Aktualitaet). Kein Branch-Diff, auf main wie in jeder Lane " +
      "gleiche Aussage. Bleibt (Briefing K3).",
  },
];

const ROOTS = ["tests", "src"];
const SKIP_DIRS = new Set(["node_modules", "dist", "build", ".git", "shots", "public"]);

function walk(dir, out) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(p, out);
    else if (name.endsWith(".test.ts")) out.push(p);
  }
}

function isCommentLine(line) {
  const t = line.trim();
  return (
    t === "" ||
    t.startsWith("//") ||
    t.startsWith("*") ||
    t.startsWith("/*") ||
    t.startsWith("*/")
  );
}

function scan() {
  const root = resolve(process.cwd());
  const files = [];
  for (const r of ROOTS) walk(join(root, r), files);
  files.sort();

  const findings = [];
  for (const abs of files) {
    const rel = relative(root, abs).split("\\").join("/");
    const lines = readFileSync(abs, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (isCommentLine(line)) return;
      for (const needle of NEEDLES) {
        if (!line.includes(needle.text)) continue;
        const snippet = line.trim();
        const allow = ALLOWLIST.find(
          (a) => a.file === rel && snippet.includes(a.match),
        );
        findings.push({
          file: rel,
          line: i + 1,
          guard: needle.id,
          snippet,
          status: allow ? "legitim" : "UNBEWERTET",
          reason: allow ? allow.reason : "",
        });
      }
    });
  }
  return { root, files, findings };
}

function main() {
  // Allowlist-Hygiene: jeder Eintrag braucht Datei + match + Begruendung.
  const bad = ALLOWLIST.filter((a) => !a.file || !a.match || !a.reason || a.reason.length < 20);
  if (bad.length > 0) {
    console.error("ALLOWLIST-Eintraege ohne Datei/match/Begruendung:", bad);
    process.exit(2);
  }

  const { files, findings } = scan();
  const unbewertet = findings.filter((f) => f.status === "UNBEWERTET");
  const legitim = findings.filter((f) => f.status === "legitim");
  const usedAllow = new Set(legitim.map((f) => `${f.file}::${f.snippet}`));

  console.log(`m11-guard-sweep: ${files.length} Testdatei(en) in tests/ + src/ gescannt`);
  if (findings.length === 0) {
    console.log("keine git-History-Abfragen in Testcode gefunden");
  } else {
    for (const f of findings) {
      console.log(
        `${f.status.padEnd(10)} ${f.file}:${f.line} [${f.guard}] ${f.snippet}` +
          (f.reason ? `\n           Grund: ${f.reason}` : ""),
      );
    }
  }
  console.log(
    `Bewertet: ${legitim.length} legitim, ${unbewertet.length} unbewertet, ` +
      `Allowlist: ${ALLOWLIST.length} Eintrag/Eintraege (${usedAllow.size} genutzt)`,
  );

  const jsonIdx = process.argv.indexOf("--json");
  if (jsonIdx >= 0) {
    const out = process.argv[jsonIdx + 1];
    if (!out) {
      console.error("--json braucht einen Pfad");
      process.exit(2);
    }
    writeFileSync(
      out,
      JSON.stringify(
        {
          lane: "m11-tests-guard-branch-lokal",
          scannedFiles: files.length,
          findings,
          allowlist: ALLOWLIST,
          ok: unbewertet.length === 0,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(`JSON-Beleg: ${out}`);
  }

  if (unbewertet.length > 0) {
    console.error(
      `ERGEBNIS: FAIL — ${unbewertet.length} unbewertete git-History-Abfrage(n) in Testcode ` +
        `(branch-lokal = fixen, legitim = Allowlist-Eintrag mit Begruendung).`,
    );
    process.exit(1);
  }
  console.log("ERGEBNIS: PASS — 0 unbewertete branch-lokale Guards");
}

main();
