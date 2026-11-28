#!/usr/bin/env node
// Lane m10-v10-gate-confirm (K3): duenner Wrapper um DIESELBE Gate-Suite
// scripts/m10-v10-gate.mjs — keine neue Methodik, keine eigenen Tore.
//
// Zweck: release-prep kann den Gate-Beleg per Einzeiler nachfahren. Macht dasselbe
// wie scripts/m10-v10-gate-rerun.mjs (2 feste Laeufe, unveränderte Suite), schreibt
// die Ergebnis-JSONs aber in die Lane-eigenen Belege und druckt eine Urteil-Tabelle
// je Tor (alle Laeufe nebeneinander) nach <evidence>/verdict-table.md.
//
// Aufruf (FPS/Echtzeit => Mess-Sperre, genau eine Sperre):
//   flock /home/ai/games/.lf-perf.lock node scripts/m10-v10-gate-confirm.mjs
// Exit-Codes: 0 = beide Laeufe PASS, 1 = mindestens ein Tor FAIL/kein Urteil,
//             2 = Renderer ungültig (Pflichttor, Regel 6).
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const EVIDENCE = join(homedir(), "games", ".evidence", "m10-v10-gate-confirm");
const RUNS = 2; // fest: 2 Gate-Laeufe, wie im Lane-Briefing

// Urteil-Tabelle je Tor ueber alle Laeufe (exportiert: ohne Suite-Lauf testbar)
export function buildTable(results) {
  const names = [...new Set(results.flatMap((r) => r.gates.map((g) => g.gate)))];
  const cell = (g) => (g === undefined ? "n/a" : g.ok ? "PASS" : `FAIL ${JSON.stringify(g.actual)}`);
  return [
    `# v10-Gate Urteil-Tabelle (m10-v10-gate-confirm, ${new Date().toISOString()})`,
    "",
    `Laeufe: ${results.length} | Renderer: ${results[0]?.renderer ?? "?"}`,
    "",
    "| Tor | " + results.map((_, i) => `Lauf ${i + 1}`).join(" | ") + " |",
    "|---|" + results.map(() => "---|").join(""),
    ...names.map((n) => `| ${n} | ${results.map((r) => cell(r.gates.find((g) => g.gate === n))).join(" | ")} |`),
    "",
    `Urteil: ${results.map((r) => r.verdict).join(", ")}`,
  ].join("\n") + "\n";
}

async function main() {
  mkdirSync(EVIDENCE, { recursive: true });
  const runs = [];
  for (let i = 1; i <= RUNS; i++) runs.push(join(EVIDENCE, `gate-run${i}.json`));
  console.log(`[gate-confirm] Suite: scripts/m10-v10-gate.mjs (unveraendert) | Laeufe: ${runs.length} | out: ${EVIDENCE}`);

  const results = [];
  let rendererInvalid = false;
  for (let i = 0; i < runs.length; i++) {
    console.log(`[gate-confirm] === Lauf ${i + 1}/${runs.length} -> ${runs[i]} ===`);
    const r = spawnSync("node", ["scripts/m10-v10-gate.mjs", "--out", runs[i]], { encoding: "utf8", timeout: 1500000 });
    // Die Suite schreibt ihr Urteil in die --out-Datei (stdout ist nur Log, kein JSON — belegt 21:05Z/21:10Z):
    let parsed = null;
    try { parsed = JSON.parse(readFileSync(runs[i], "utf8")); } catch { /* Out-JSON fehlt bei Abbruch */ }
    results.push(parsed ?? { verdict: null, gates: [], renderer: null, failures: [] });
    console.log(`[gate-confirm] Lauf ${i + 1}: exit=${r.status} verdict=${parsed?.verdict ?? "kein-JSON"} failures=${JSON.stringify(parsed?.failures ?? [])}`);
    if (r.status === 2) { rendererInvalid = true; break; } // Renderer-Pflichttor: kein gueltiges Urteil
  }

  const table = buildTable(results);
  writeFileSync(join(EVIDENCE, "verdict-table.md"), table);
  console.log(table);
  console.log(`[gate-confirm] Tabelle: ${join(EVIDENCE, "verdict-table.md")}`);

  if (rendererInvalid) process.exit(2);
  const allPass = results.length === RUNS && results.every((r) => r.verdict === "PASS");
  process.exit(allPass ? 0 : 1);
}

// Nur bei direktem Aufruf ausfuehren (Import ohne Seiteneffekte, siehe Zwischenfall 21:05Z)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
