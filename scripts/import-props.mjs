#!/usr/bin/env node
// m11-props-import-pipeline K1 (#20656): Import-Skript für Schmiede-Prop-GLBs.
//
// Kopiert die art-director-PASS-Fassungen (Bestand: docs/lanes/m11-props-import-pipeline-bestand.json,
// Urteile aus den Lane-Dokus m11-props-recipes / m11-props-moor-recover / m11-props-redo /
// m11-assets-ruinen-props-r2) nach public/v2/props/<name>.glb.
//
// - Idempotent: Ziel vorhanden und gleich → kein Schreiben (Hash-Vergleich).
// - --dry-run: zeigt den Plan, schreibt nichts.
// - Größencheck je Datei + Summe; Warnung je Datei > 8 MB.
//
// Quelle des PASS-Plans ist die K0-Tabelle; fehlende GLBs werden als Liste gemeldet
// (Bittzeile in ~/games/.assetforge/requests.md ist Handarbeit, kein Skript-Job).
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";

const FORGE = join(homedir(), "games/.assetforge");
const DEST = "public/v2/props";
const WARN_MB = 8;

/** PASS-Importplan (K0, Urteile siehe Bestands-JSON). name -> GLB-Quellpfad. */
const PASS_IMPORTS = {
  "moor-laternenpfahl": "done/20261128-223354-moor-laternenpfahl-55c9/moor-laternenpfahl.glb",
  "moor-baum-totholz": "done/20261128-225442-moor-baum-totholz-1779/moor-baum-totholz.glb",
  "moor-torfhuegel": "done/20261128-235430-moor-torfhuegel-e481/moor-torfhuegel.glb",
  "moor-wurzel": "done/20261128-235430-moor-wurzel-982d/moor-wurzel.glb",
  "moor-mooskissen":
    // ersetzt (Lane m11-assets-mooskissen-ersetzen #21505, Bake 4b4f, 1308 tris,
    // art-director PASS 3.5) — der alte da44-Eintrag würde das neue GLB beim
    // Import-Lauf überschreiben; Quelle = selbe Schmiede-Syntax.
    "done/20261129-161510-moor-mooskissen-4b4f/moor-mooskissen.glb",
  "moor-totholzast": "done/20261129-010115-moor-totholzast-4fb5/moor-totholzast.glb",
  // findling: finale PASS-Fassung = nomoss-Textur-Edit (m11-props-redo, 4/5 PASS)
  "moor-findling": join(homedir(), "games/.evidence/m11-props-redo/moor-findling-a228-nomoss-v2.glb"),
  "ruinen-grab": "done/20261128-223354-ruinen-grab-2982/ruinen-grab.glb",
  "ruinen-torbogen": "done/20261128-231731-ruinen-torbogen-dd1a/ruinen-torbogen.glb",
  "ruinen-mauer-fragment": "done/20261129-022225-ruinen-mauer-fragment-c7e7/ruinen-mauer-fragment.glb",
  "ruinen-saeule-geborsten": "done/20261129-073449-ruinen-saeule-geborsten-5ba0/ruinen-saeule-geborsten.glb",
  "ruinen-kapellenwand": "done/20261129-073449-ruinen-kapellenwand-dfe7/ruinen-kapellenwand.glb",
  "ruinen-statue": "done/20261129-073449-ruinen-statue-2311/ruinen-statue.glb",
  "ruinen-treppe": "done/20261129-073449-ruinen-treppe-b898/ruinen-treppe.glb",
  //
  // Lane m11-devpage-glb-404 (#25017): die 7 gebundenen Rezepte ohne Dev-GLB.
  // Die Mock-Dev-Page bedient /v2/props/*.glb aus public/v2/props/ (vite-Dev-
  // Server; der dist-Kopierpfad planPropsGlbCopy läuft im Dev NICHT) — diese
  // Rezepte waren im K0-Importlauf art-director-FAIL (Asset-Sauberkeit) und
  // fehlen daher hier, wurden aber später von den Render-Lanes BEWUSST
  // gebunden (PROP_GLB_BINDINGS, tris gemessen; docs/lanes/
  // m11-render3d-ruinen-bind.md K1: FAILs betreffen Asset-Sauberkeit, nicht
  // die Bindung; geroell: m11-render3d-geroell-bindung K3). Import = dieselben
  // neuesten done-Jobs, die auch planPropsGlbCopy (dist) wählt — Dev und Dist
  // zeigen dasselbe Asset.
  "moor-mooskiesel": "done/20261129-012946-moor-mooskiesel-ff44/moor-mooskiesel.glb",
  "ruinen-bogen-gestuerzt": "done/20261129-080617-ruinen-bogen-gestuerzt-2427/ruinen-bogen-gestuerzt.glb",
  "ruinen-brunnen": "done/20261129-080617-ruinen-brunnen-bbe5/ruinen-brunnen.glb",
  "ruinen-obelisk": "done/20261129-033630-ruinen-obelisk-2bc4/ruinen-obelisk.glb",
  "geroell-steine": "done/20261130-020224-geroell-steine-6fcb/geroell-steine.glb",
  "geroell-platte": "done/20261130-022233-geroell-platte-6325/geroell-platte.glb",
  //
  // leuchtpilz NICHT aus der Schmiede: der Override-Vertrag der Lane
  // m11-build-glb-copy-override pinnt die dezimierte 600-Tris-Variante
  // (md5 8a41f3da96300501c9421cbb6c1b9202, Beleg
  // ~/games/.evidence/m11-props-pilz-dezimierung/) — Repo-relativer Pfad
  // (führendes "./" → cwd/repo root), nicht forge-relativ.
  "moor-leuchtpilz": "./public/v2/props/override/moor-leuchtpilz.glb",
};

/** Trennt die PASS-Tabelle in forge-relativ, repo-relativ ("./…") und absolute Pfade (Testbarkeit: LF_TEST_ROOT). */
export function resolveSources(root = FORGE) {
  return Object.fromEntries(
    Object.entries(PASS_IMPORTS).map(([name, src]) => [
      name,
      src.startsWith("/") ? src : src.startsWith("./") ? join(process.cwd(), src) : join(root, src),
    ]),
  );
}

export function plan(root = FORGE) {
  const copies = [];
  const missing = [];
  for (const [name, src] of Object.entries(resolveSources(root))) {
    if (!existsSync(src)) { missing.push({ name, src }); continue; }
    copies.push({ name, src, dest: join(DEST, `${name}.glb`), size: statSync(src).size });
  }
  return { copies, missing };
}

function sha256(p) { return createHash("sha256").update(readFileSync(p)).digest("hex"); }

export function mb(bytes) { return Math.round(bytes / 1024 / 1024 * 10) / 10; }

// Main nur beim Direktaufruf (`node scripts/import-props.mjs`) — beim Import aus
// Tests (tests/import-props-glb.test.ts) darf das CLI nicht laufen (#25018).
const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

const dryRun = process.argv.includes("--dry-run");
const { copies, missing } = plan();

let failed = false;
if (missing.length > 0) {
  console.error("FEHLENDE GLBs (Bittzeile in ~/games/.assetforge/requests.md nötig):");
  for (const m of missing) console.error(`  - ${m.name}: ${m.src}`);
  failed = true;
}

if (invokedDirectly) {
console.log(`Import-Plan: ${copies.length} PASS-GLBs -> ${DEST}/`);
let total = 0;
let written = 0; let kept = 0;
for (const c of copies) {
  total += c.size;
  const warn = c.size > WARN_MB * 1024 * 1024 ? `  WARNUNG > ${WARN_MB} MB` : "";
  const dest = c.dest;
  const identical = existsSync(dest) && sha256(dest) === sha256(c.src);
  const action = dryRun ? (identical ? "idempotent" : "würde kopieren") : (identical ? "unverändert" : "kopiert");
  if (!dryRun && !identical) { mkdirSync(DEST, { recursive: true }); copyFileSync(c.src, dest); }
  if (identical) kept++; else written++;
  console.log(`  ${action.padEnd(16)} ${c.name}.glb  ${mb(c.size)} MB${warn}`);
}
console.log(`Summe: ${mb(total)} MB in ${copies.length} Dateien (Grenze ${WARN_MB} MB/Datei); ${written} neu/aktualisiert, ${kept} idempotent unverändert${dryRun ? " (dry-run, nichts geschrieben)" : ""}`);
process.exit(failed ? 1 : 0);
}
