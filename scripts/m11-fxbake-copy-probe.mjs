#!/usr/bin/env node
/**
 * scripts/m11-fxbake-copy-probe.mjs — Lane m11-build-fxbake-copy (K3).
 *
 * Nachher-Probe: prüft nach `npm run build`, dass dist/render3d/gen/fx-bake.json
 * existiert und bytegleich mit public/gen/fx-bake.json ist. Schreibt Beleg-JSON
 * nach ~/games/.evidence/m11-build-fxbake-copy/<name>.json (Belege gehören nicht
 * ins Repo, Dom 27.11.). rc=0 nur bei Bestehen; fehlendes dist/ = FAIL
 * (das Skript ist der Nachher-Nachweis, kein Bestands-Check).
 *
 * Usage: node scripts/m11-fxbake-copy-probe.mjs [belegname.json]
 */
import { readFileSync, statSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const SRC = "public/gen/fx-bake.json";
const DEST = "dist/render3d/gen/fx-bake.json";
const checks = [];

function check(name, ok, detail) {
  checks.push({ name, ok, ...detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " " + JSON.stringify(detail) : ""}`);
  return ok;
}

const srcExists = existsSync(SRC);
const destExists = existsSync(DEST);
check("quelle-existiert", srcExists, srcExists ? { bytes: statSync(SRC).size } : {});
const destOk = check("ziel-existiert", destExists, destExists ? { bytes: statSync(DEST).size } : {});
let bytegleich = false;
if (srcExists && destExists) {
  bytegleich = readFileSync(SRC).equals(readFileSync(DEST));
  check("bytegleich", bytegleich, { src: statSync(SRC).size, dest: statSync(DEST).size });
}

const belegName = process.argv[2] ?? "k3-probe.json";
const beleg = {
  when: new Date().toISOString(),
  lane: "m11-build-fxbake-copy",
  phase: "nachher",
  src: SRC,
  dest: DEST,
  checks,
  rc: checks.every((c) => c.ok) ? 0 : 1,
};
const evidDir = join(homedir(), "games", ".evidence", "m11-build-fxbake-copy");
mkdirSync(evidDir, { recursive: true });
const belegPath = join(evidDir, belegName);
writeFileSync(belegPath, JSON.stringify(beleg, null, 2));
console.log(`Beleg: ${belegPath}`);
process.exit(beleg.rc);
