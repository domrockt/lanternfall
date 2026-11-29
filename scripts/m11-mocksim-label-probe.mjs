/**
 * Probe m11-render3d-mocksim-label (K1/K3): erzeugt die Mock-SimSource über
 * beide Pfade (createMockSource via debugCreateMockSource) und gibt die
 * Label-Strings als JSON aus. Werkzeug, kein Deliverable — Beleg-JSON nach
 * ~/games/.evidence/m11-render3d-mocksim-label/.
 *
 *   node --experimental-strip-types scripts/m11-mocksim-label-probe.mjs
 *
 * Erwartung nach K2 (Fix): label.startsWith("MOCK (debug)").
 */
import { spawnSync } from "node:child_process";

if (!process.execArgv.some((a) => a.includes("experimental-strip-types"))) {
  const r = spawnSync(process.execPath, ["--experimental-strip-types", ...process.argv.slice(1)], {
    stdio: "inherit",
  });
  process.exit(r.status ?? 1);
}

const mockSim = await import(new URL("../src/render3d/mockSim.ts", import.meta.url).href);
const { createMockSource, debugCreateMockSource, MOCK_SEED } = mockSim;

// createMockSource warnt einmalig (deprecated) — Warnung schlucken, nicht stumm schalten.
const warnings = [];
const origWarn = console.warn;
console.warn = (...a) => warnings.push(a.join(" "));

const deprecated = createMockSource();
const debug = debugCreateMockSource();

console.warn = origWarn;

const out = {
  probe: "m11-mocksim-label-probe",
  seed: MOCK_SEED,
  kindDeprecated: deprecated.kind,
  kindDebug: debug.kind,
  label: deprecated.label,
  labelDebug: debug.label,
  labelStartsWithDebug: deprecated.label.startsWith("MOCK (debug)"),
  deprecationWarning: warnings[0] ?? null,
  paritySameLabel: deprecated.label === debug.label,
};

console.log(JSON.stringify(out, null, 2));
