/**
 * tests/m11-tests-guard-branch-lokal.test.ts — Meta-Test (Lane m11-tests-guard-branch-lokal K4).
 *
 * Vertrag: Ein dauerhafter Repo-Test darf keine BRANCH-LOKALE Tatsache behaupten.
 * Verboten ist deshalb die Form `git diff --name-only <base> HEAD` (und `git merge-base`
 * ohne die Baseline-Form `--is-ancestor <fester Commit> HEAD`) im Testcode.
 *
 * Warum: genau so eine Assertion stand bis 02.12.2026 in tests/m11-decal-lichtterm.test.ts
 * und machte jede Lane rot, die worldfield.ts/terrain.ts legitim besass — derselbe Commit
 * war auf Branch `wg-guard-probe` gruen und auf `m11-decal-lichtterm-probe` rot (K1 der
 * Lane, docs/lanes/m11-tests-guard-branch-lokal.md).
 *
 * Erlaubt ist nur, was hier mit Grund in ALLOWLIST steht. Jeder Eintrag muss benutzt
 * werden (kein veralteter Freibrief) und eine Begruendung tragen.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync, readdirSync, statSync } from "node:fs";
// @ts-ignore
import { join, relative, resolve } from "node:path";

declare const __dirname: string;

const ROOT = resolve(__dirname, "..");
// Muster aus Teilen gebaut, damit dieser Meta-Test sich nicht selbst als Fund liest.
const DIFF_NEEDLE = ["git", "diff", "--name-only"].join(" ");
const MERGE_BASE_NEEDLE = ["git", "merge-base"].join(" ");
const SKIP_DIRS = new Set(["node_modules", "dist", "build", ".git", "shots", "public"]);

/**
 * Bewusste Ausnahmen. `match` muss im getrimmten Fund-Snippet vorkommen.
 * Ohne Grund (< 20 Zeichen) oder ohne Nutzung ist der Meta-Test rot.
 */
const ALLOWLIST: ReadonlyArray<{ file: string; match: string; reason: string }> = [
  {
    file: "tests/v1-baseline.test.ts",
    match: ["merge-base", "--is-ancestor"].join(" "),
    reason:
      "Fester Baseline-Commit aus docs/baselines; prueft nur die Aktualitaet " +
      "(Baseline ist Ancestor von HEAD). Kein Branch-Diff, auf main wie in jeder Lane gleich.",
  },
];

function walk(dir: string, out: string[]): void {
  let entries: string[];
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

function isCommentLine(line: string): boolean {
  const t = line.trim();
  return t === "" || t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || t.startsWith("*/");
}

interface Finding {
  file: string;
  line: number;
  snippet: string;
  needle: string;
}

function scanTestCode(): { files: number; findings: Finding[] } {
  const files: string[] = [];
  walk(join(ROOT, "tests"), files);
  walk(join(ROOT, "src"), files);
  files.sort();

  const findings: Finding[] = [];
  for (const abs of files) {
    const rel = relative(ROOT, abs).split("\\").join("/");
    const lines = readFileSync(abs, "utf8").split("\n");
    lines.forEach((line: string, i: number) => {
      if (isCommentLine(line)) return;
      for (const needle of [DIFF_NEEDLE, MERGE_BASE_NEEDLE]) {
        if (line.includes(needle)) {
          findings.push({ file: rel, line: i + 1, snippet: line.trim(), needle });
        }
      }
    });
  }
  return { files: files.length, findings };
}

const allowed = (f: Finding) =>
  ALLOWLIST.some((a) => a.file === f.file && f.snippet.includes(a.match));

describe("Meta: keine branch-lokalen git-Guards in dauerhaften Tests", () => {
  it("findet keine unbewertete git-History-Abfrage im Testcode (tests/ + src/)", () => {
    const { files, findings } = scanTestCode();
    expect(files).toBeGreaterThan(400); // Scan wirklich gelaufen, nicht leer.
    const unallowed = findings.filter((f) => !allowed(f));
    expect(
      unallowed.map((f) => `${f.file}:${f.line}  ${f.snippet}`),
      "Branch-lokaler git-Guard ohne Allowlist-Eintrag. Ein Test darf keine " +
        "Aussage ueber den aktuellen Branch-Diff machen (" +
        DIFF_NEEDLE +
        " gegen HEAD). Inhalt pruefen statt Branch; falls wirklich legitim, " +
        "ALLOWLIST mit Begruendung in diesem Test ergaenzen.",
    ).toEqual([]);
  });

  it("Allowlist-Eintraege sind begruendet und werden tatsaechlich gebraucht", () => {
    for (const a of ALLOWLIST) {
      expect(a.file, "Allowlist: file fehlt").toMatch(/\.test\.ts$/);
      expect(a.match.length, `Allowlist ${a.file}: match fehlt`).toBeGreaterThan(0);
      expect(a.reason.length, `Allowlist ${a.file}: Begruendung fehlt`).toBeGreaterThan(20);
    }
    const { findings } = scanTestCode();
    const unused = ALLOWLIST.filter(
      (a) => !findings.some((f) => f.file === a.file && f.snippet.includes(a.match)),
    );
    expect(
      unused.map((a) => `${a.file} (${a.match})`),
      "Allowlist-Eintrag wird von keinem Fund mehr gebraucht -> entfernen (kein Freibrief auf Vorrat).",
    ).toEqual([]);
  });
});
