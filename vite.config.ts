import { defineConfig, build as viteBuild, type Plugin } from "vite";
import { execSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

// Lane m10-device-telemetry (K1): Build-ID (Commit-Hash + Zeit) als globales
// Define, damit Telemetry-Samples jeden Lauf einem Build zuordnen koennen.
// Additiv und ohne Auswirkung auf Chunks/Assets; "dev", wenn git nicht greift.
let lfBuild = "dev";
try {
  const commit = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
    .toString().trim();
  lfBuild = `${commit} ${new Date().toISOString()}`;
} catch { /* kein git (z. B. Export) */ }


// Lane m10-bundle-split (Befund E-3, docs/lanes/m10-acceptance-refresh-e.md):
// Diese Konfiguration trennt NUR die Phaser-Engine in einen eigenen Vendor-Chunk
// ab und den prozeduralen Sprite-Generator-Code (src/gfx/gen-*.ts) in einen
// zweiten Chunk; der Rest des Spielcodes bleibt als kleiner Applikations-Chunk
// zusammen.
//
// chunkSizeWarningLimit: Phaser ist als einziges Paket ein einzelnes, vorgebundenes
// Modul (~1,19 MB) und ohne Abhängigkeits-Änderungen nicht unter 500 kB teilbar.
// Der Limit-Aufschlag deckt AUSSCHLIESSLICH diesen Vendor-Chunk ab; alle
// Spielcode-Chunks bleiben < 500 kB (Guard-Test: tests/bundle-chunks.test.ts).
// Bewusst minimal gehalten: kein dynamisches import(), keine Änderung an
// index.html oder Asset-Pfaden (--base ./ bleibt im build-Skript), damit der
// Android-APK-Preview-Pfad unverändert funktioniert.
//
// K2 (#11659): advancedChunks → codeSplitting migriert (gleiche Gruppen,
// gleiche Semantik) — Rolldown warnt seit v8 "advancedChunks option is
// deprecated, please use codeSplitting instead"; damit ist der Build jetzt
// komplett warnfrei (Belege: ~/games/.evidence/m10-bundle-split/*.json).

// Lane m11-render3d-build-entry (K1, Bedarf m11-proto-spike 21:5xZ +
// m11-proto-device 22:1xZ): zweiter Build-Entry für den HD-2D-Renderer unter
// dist/render3d/index.html.
//
// Bewusst als SEPARATER zweiter Build-Pass statt als zweiter Vite-Input im
// selben Lauf: jedes zusätzliche Entry im selben Rollup-Lauf verändert den
// Phaser-Output (modulepreload-polyfill wird als gemeinsamer Chunk extrahiert,
// Minifier-Alias-Namen und Import-Reihenfolge verschieben sich) — der
// Phaser-Bundle-Output wäre nicht mehr bitgleich (Voruntersuchung, Beleg:
// ~/games/.evidence/m11-render3d-build-entry/phaser-bitgleich.json). Der
// zweite Pass läuft NACH dem Phaser-Build (closeBundle) in ein eigenes
// outDir (dist/render3d) mit eigener Asset-Subtree — dist/ der Phaser-Entry
// bleibt byte-identisch. render3d teilt keine Module mit dem Phaser-Graph.
//
// Bedingt: src/render3d/** gehört zur Merge-Area m11-proto-spike und kann auf
// main noch fehlen — solange die Datei fehlt, baut `npm run build`
// ausschließlich die Phaser-Entry (rc=0, Output bitgleich). Nach dem Merge von
// m11-proto-spike aktiviert sich der zweite Entry von selbst; Merge-Reihenfolge
// egal.
const RENDER3D_HTML = "src/render3d/index.html";
const render3dActive = existsSync(RENDER3D_HTML);

// Lane m11-render3d-res-query (K2): der ehemalige LF_3D_PX-Build-Transform
// (px-Faktor 1|2 per Quelltext-Replace in src/render3d/main.ts) ist ENTFERNT.
// Begründung: er wurde durch den Query-Param `?res=native|75|50` in
// src/render3d/main.ts ersetzt (FIX 2 der Geräte-Messung m11-proto-device-r2 —
// Stufen-Schaltung zur Laufzeit, ohne CDP-Hook reproduzierbar; dieselben
// Puffergrößen wie __lf3d.setResolution: 2560×1600 / 1920×1200 / 1280×800).
// Details + Belege: docs/lanes/m11-render3d-res-query.md.

// K1 (zweiter Pass): baut src/render3d/index.html isoliert nach dist/render3d/.
// Vite spiegelt den HTML-Input 1:1 in den outDir (dist/render3d/src/render3d/
// index.html) — der Abnahme-Pfad ist dist/render3d/index.html, daher wird das
// HTML nach dem Pass eine Ebene hoch verschoben und die relativen Asset-URLs
// korrigiert (../../assets → ./assets). public/ (icon, sfx, manifest) gehört
// zur Phaser-Entry und wird im zweiten Pass bewusst nicht kopiert.
async function buildRender3dEntry(): Promise<void> {
  await viteBuild({
    configFile: false,
    logLevel: "warn",
    root: process.cwd(),
    base: "./",
    publicDir: false,
    define: {
      __LF_BUILD__: JSON.stringify(lfBuild),
    },
    plugins: [],
    build: {
      outDir: "dist/render3d",
      emptyOutDir: true,
      chunkSizeWarningLimit: 700, // three als einzelnes Modul
      rolldownOptions: {
        input: {
          render3d: RENDER3D_HTML,
        },
      },
    },
  });
  const mirrored = "dist/render3d/src/render3d/index.html";
  const target = "dist/render3d/index.html";
  if (!existsSync(mirrored)) {
    throw new Error("lf-3d-entry-build: dist/render3d/src/render3d/index.html fehlt nach dem zweiten Pass");
  }
  const html = readFileSync(mirrored, "utf8").replaceAll('="../../assets/', '="./assets/');
  writeFileSync(target, html);
  rmSync("dist/render3d/src", { recursive: true, force: true });
}

// K1: hängt den zweiten Pass an den Phaser-Build an. Nur dist/render3d/** wird
// erzeugt/verändert; dist/ (Phaser) bleibt unberührt.
function lf3dEntryBuildPlugin(): Plugin | null {
  if (!render3dActive) return null;
  return {
    name: "lf-3d-entry-build",
    apply: "build",
    async closeBundle() {
      await buildRender3dEntry();
    },
  };
}

export default defineConfig({
  define: {
    __LF_BUILD__: JSON.stringify(lfBuild),
  },
  plugins: [lf3dEntryBuildPlugin()].filter(Boolean),
  build: {
    chunkSizeWarningLimit: 1250,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "phaser",
              test: /[\\/]node_modules[\\/]phaser[\\/]/,
              priority: 2,
            },
            {
              name: "gfx",
              test: /[\\/]src[\\/]gfx[\\/]/,
              priority: 1,
            },
            {
              name: "sprites",
              test: /[\\/]src[\\/]gfx[\\/]gen-(title|bosses|enemies|fx|chars|props)\.ts/,
              priority: 3,
            },
          ],
        },
      },
    },
  },
});
