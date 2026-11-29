/**
 * m11-mocksim-exit-probe.mjs — Lane m11-render3d-mocksim-exit (K3).
 *
 * Statische Probe (kein Browser, keine Mess-Sperre nötig): belegt, dass der
 * Mock (src/render3d/mockSim.ts) nur noch über die explizite Debug-API
 * erreichbar ist und kein stiller Mock-Pfad zurückkehrt:
 *  1. mockSim.ts: kein `export default`, @deprecated-Marker + Debug-Export,
 *     K2-Entsorgungen (MOCK_PROP_COUNT / MOCK_ENEMY_TYPES) fehlen.
 *  2. Import-Scan über src/: NUR main.ts erzeugt Mock-Quellen (belegter
 *     Restpfad `injected ?? createMockSource()`, Folge-Job); jede neue Stelle = FAIL.
 *  3. simSource.ts (echte Sim-Kette) hängt nur per `import type` an mockSim.
 *  4. Läuft anschließend den Vitest-Pin-Test (tests/render3d-mocksim-exit.test.ts).
 *
 * Exit-Code 0 = alle Pins grün (Abnahme „Probe rc=0“).
 *
 * Aufruf: node scripts/m11-mocksim-exit-probe.mjs [--skip-tests]
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const failures = [];
function check(name, ok, detail = "") {
  if (ok) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ""}`);
  else failures.push(name), console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
}

function walk(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (e.endsWith(".ts")) out.push(p);
  }
  return out;
}

// 1. mockSim.ts statisch prüfen
const mockSimPath = join(ROOT, "src/render3d/mockSim.ts");
const mockSim = readFileSync(mockSimPath, "utf8");
check("mockSim: kein export default", !/export\s+default\s/.test(mockSim));
check("mockSim: createMockSource ist @deprecated", mockSim.includes("@deprecated"));
check("mockSim: Debug-Export debugCreateMockSource vorhanden", /export\s+function\s+debugCreateMockSource/.test(mockSim));
check("mockSim: Einmal-Warnung bei stiller Nutzung", mockSim.includes("console.warn"));
check("mockSim: MOCK_PROP_COUNT entfernt", !mockSim.includes("MOCK_PROP_COUNT"));
check("mockSim: MOCK_ENEMY_TYPES entfernt", !mockSim.includes("MOCK_ENEMY_TYPES"));

// 2. Import-Scan: wer erzeugt Mock-Quellen?
const srcDir = join(ROOT, "src");
const CREATION = /(?:createMockSource|debugCreateMockSource)\s*\(/;
const producers = walk(srcDir).filter((p) => !p.endsWith("mockSim.ts") && CREATION.test(readFileSync(p, "utf8")));
const rel = (p) => p.slice(ROOT.length + 1);
check(
  "src: nur main.ts erzeugt Mock-Quellen (belegter Restpfad)",
  producers.length === 1 && producers[0].endsWith("main.ts"),
  producers.map(rel).join(", ") || "keine",
);
const mainSrc = readFileSync(join(ROOT, "src/render3d/main.ts"), "utf8");
const uses = mainSrc.match(CREATION) ?? [];
check("main.ts: genau eine (dokumentierte) Fallback-Stelle", uses.length === 1 && mainSrc.includes("injected ?? createMockSource()"));

// 3. simSource.ts: keine Runtime-Abhängigkeit vom Mock
const simSourceSrc = readFileSync(join(ROOT, "src/render3d/simSource.ts"), "utf8");
check(
  "simSource.ts: nur import type aus mockSim",
  simSourceSrc.includes('import type { SimSource } from "./mockSim"') &&
    !/^import\s+(?!type\b)[^;'"]*from\s+["']\.\/mockSim["']/m.test(simSourceSrc),
);

// 4. Vitest-Pin-Test
if (!process.argv.includes("--skip-tests")) {
  console.log("\n— vitest run tests/render3d-mocksim-exit.test.ts —");
  const r = spawnSync("npx", ["vitest", "run", "tests/render3d-mocksim-exit.test.ts"], {
    cwd: ROOT,
    stdio: "inherit",
  });
  if (r.status !== 0) failures.push("vitest render3d-mocksim-exit");
} else {
  console.log("\n(--skip-tests: Vitest-Pin-Test übersprungen)");
}

console.log(`\n${failures.length === 0 ? "PROBE PASS" : "PROBE FAIL"} (${failures.length} Fehler)`);
if (failures.length > 0) console.log(failures.map((f) => `  - ${f}`).join("\n"));
process.exit(failures.length === 0 ? 0 : 1);
