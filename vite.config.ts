import { defineConfig, build as viteBuild, type Plugin } from "vite";
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, loadavg } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";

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
// komplett warnfrei (Belege: (interner Beleg)*.json).

// Lane m11-render3d-build-entry (K1, Bedarf m11-proto-spike 21:5xZ +
// m11-proto-device 22:1xZ): zweiter Build-Entry für den HD-2D-Renderer unter
// dist/render3d/index.html.
//
// Bewusst als SEPARATER zweiter Build-Pass statt als zweiter Vite-Input im
// selben Lauf: jedes zusätzliche Entry im selben Rollup-Lauf verändert den
// Phaser-Output (modulepreload-polyfill wird als gemeinsamer Chunk extrahiert,
// Minifier-Alias-Namen und Import-Reihenfolge verschieben sich) — der
// Phaser-Bundle-Output wäre nicht mehr bitgleich (Voruntersuchung, Beleg:
// (interner Beleg)). Der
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

// Lane m11-render3d-props-dist-404 (K2, Befund im Merge-Abschnitt
// docs/lanes/m11-render3d-ground-detail.md): der zweite Pass lieferte die
// Prop-GLBs nicht — im Dist-Lauf 404en alle `/v2/props/*.glb` und ALLE
// gebundenen Requisiten laufen auf Fallback-Instanzen (Fallback 105).
// Ursache: `publicDir: false` (bewusst, siehe oben) UND die GLBs liegen ohnehin
// nicht in public/ (nur public/v2/bosses ist Repo-Bestandteil; die
// Schmiede-GLBs liegen in ~/.assetforge/done/<job>/<rezept>.glb und werden im
// Dev-Beleg per Route-Interception serviert, Muster
// scripts/m11-render3d-props-probe.mjs). Fix: der zweite Pass kopiert die
// geladenen Rezepte nach dist/v2/props/ — Server-Root der dist-Bedienung, da
// PROP_BASE_URL="/v2/props" absolut ist (src/render3d/propsGltf.ts bleibt
// unberührt; der Loader ist korrekt). Forge-Verzeichnis fehlt (z. B.
// Export-/CI-Maschine) → stiller Skip, Build bleibt rc=0.
/** Rezepte, die der render3d-Entry via /v2/props/*.glb lädt (K3-Guard-Vertrag). */
export const PROP_GLB_RECIPES = [  // PROP_GLB_BINDINGS (src/render3d/propsGltf.ts, Worldgen-Bindungen):
  "moor-mooskiesel",
  "moor-leuchtpilz",
  "moor-mooskissen",
  "ruinen-grab",
  // Lane m11-render3d-propsgltf-ruinen (K2): ruin_wall-Bindung + Ruinen-Extras:
  "ruinen-mauer-fragment",
  // Lane m11-render3d-ruinen-bind (K2): 6 neue Ruinen-Bindungen:
  "ruinen-saeule-geborsten",
  "ruinen-kapellenwand",
  "ruinen-statue",
  "ruinen-brunnen",
  "ruinen-treppe",
  "ruinen-bogen-gestuerzt",
  // Lane m11-render3d-geroell-bindung (K2): 2 Geröll-Rezepte der Schmiede-Lane
  // m11-assets-geroell-fuss (Jobs 20261130-020224-…-6fcb / 20261130-022233-…-6325,
  // 966/994 Tris) über den glbJobDir-Mechanismus in den dist-Import — Bindung
  // an Worldgen-/Wandfuß-Platzierung siehe PROP_GLB_BINDINGS (propsGltf.ts).
  // Erhalt: moor-leuchtpilz bleibt über PROP_GLB_OVERRIDES (600-Tris-Variante,
  // md5 8a41f3da) gepinnt — hier bewusst NICHT angefasst.
  "geroell-steine",
  "geroell-platte",
  // Proto-Extras außerhalb der Worldgen-Sets (EXTRAS in propsGltf.ts):
  "moor-baum-totholz",
  "moor-laternenpfahl",
  "ruinen-obelisk",
  "ruinen-torbogen",
];
/** Ziel im dist-Baum (Server-Root) — passt zu PROP_BASE_URL = "/v2/props". */
const PROP_GLB_DIST_DIR = "v2/props";
const PROP_FORGE_DONE_DIR = process.env.LF_ASSETFORGE_DONE ?? join(process.cwd(), ".forge", "done");

/**
 * Lane m11-build-glb-copy-override (K2): explizite Overrides Rezept → GLB-Pfad
 * (relativ zum Repo-Root). Existiert die Override-Datei, GEWINNT sie im
 * Kopier-Plan über die neueste Schmiede-Ausgabe — sonst unverändertes
 * Forge-Verhalten. Gradle-Regel: kein Fallback-Wildwuchs, nur explizite
 * Einträge (jeder Eintrag hier ist bewusst, mit Beleg-MD5 in der Lane-Doku).
 *
 * moor-leuchtpilz: die dezimierte 600-Tris-Variante (md5 8a41f3da96300501c
 * 9421cbb6c1b9202, Beleg (interner Beleg)) wird
 * sonst bei jedem Build vom Forge-1500-Original aus dem neuesten done-Job
 * überschrieben (Befund in requests.md 2026-11-30).
 */
export const PROP_GLB_OVERRIDES: Record<string, string> = {
  "moor-leuchtpilz": "public/v2/props/override/moor-leuchtpilz.glb",
};

/**
 * Reiner Kopier-Plan (K3-Guard-Test): findet je Rezept die neueste
 * Schmiede-Ausgabe (<forgeDir>/<job>/<rezept>.glb) und ordnet das Ziel
 * <distDir>/v2/props/<rezept>.glb zu. Kein FS-Zugriff auf die Zieldateien,
 * fehlende Rezepte landen in `missing` (Caller entscheidet über Log/Skip).
 * Overrides (`overrides[rezept]`, relativ zum Repo-Root/cwd) schlagen die
 * Schmiede-Ausgabe, wenn die Datei existiert; fehlt sie, gilt unverändert
 * die Forge-Kopie (kein stiller Ausfall — der Plan bleibt handhabbar).
 */
export function planPropsGlbCopy(
  forgeDir: string = PROP_FORGE_DONE_DIR,
  distDir: string = "dist",
  overrides: Record<string, string> = PROP_GLB_OVERRIDES,
): { copies: { recipe: string; src: string; dest: string; override: boolean }[]; missing: string[] } {
  const copies: { recipe: string; src: string; dest: string; override: boolean }[] = [];
  const missing: string[] = [];
  // v3: liegen fertige GLBs im Repo (public/v2/props), sind sie die dauerhafte
  // Quelle, wenn die lokale Schmiede (.forge/done) sie nicht (mehr) hat.
  const repoPropsDir = forgeDir === PROP_FORGE_DONE_DIR ? "public/v2/props" : null;
  if (!existsSync(forgeDir)) {
    // Overrides gelten unabhängig von der Schmiede (Export-/CI-Maschine):
    for (const recipe of PROP_GLB_RECIPES) {
      const ov = overrides[recipe];
      if (ov !== undefined && existsSync(ov)) {
        copies.push({ recipe, src: ov, dest: join(distDir, PROP_GLB_DIST_DIR, `${recipe}.glb`), override: true });
      } else if (repoPropsDir && existsSync(join(repoPropsDir, `${recipe}.glb`))) {
        copies.push({ recipe, src: join(repoPropsDir, `${recipe}.glb`), dest: join(distDir, PROP_GLB_DIST_DIR, `${recipe}.glb`), override: false });
      } else {
        missing.push(recipe);
      }
    }
    return { copies, missing };
  }
  // Job-Verzeichnisse absteigend (Zeitstempel-Präfix) → erster Treffer = neueste Ausgabe.
  const jobs = readdirSync(forgeDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .reverse();
  for (const recipe of PROP_GLB_RECIPES) {
    // Override gewinnt (Lane m11-build-glb-copy-override K2): explizit gepinnte
    // Rezepte kommen NICHT aus der Schmiede, auch wenn ein neuerer Job existiert.
    const overrideSrc = overrides[recipe];
    if (overrideSrc !== undefined && existsSync(overrideSrc)) {
      copies.push({
        recipe,
        src: overrideSrc,
        dest: join(distDir, PROP_GLB_DIST_DIR, `${recipe}.glb`),
        override: true,
      });
      continue;
    }
    const job = jobs.find((j) => existsSync(join(forgeDir, j, `${recipe}.glb`)));
    if (!job) {
      if (repoPropsDir && existsSync(join(repoPropsDir, `${recipe}.glb`))) {
        copies.push({ recipe, src: join(repoPropsDir, `${recipe}.glb`), dest: join(distDir, PROP_GLB_DIST_DIR, `${recipe}.glb`), override: false });
      } else {
        missing.push(recipe);
      }
      continue;
    }
    copies.push({
      recipe,
      src: join(forgeDir, job, `${recipe}.glb`),
      dest: join(distDir, PROP_GLB_DIST_DIR, `${recipe}.glb`),
      override: false,
    });
  }
  return { copies, missing };
}

/** Kopiert den Plan (nur im zweiten Build-Pass aufgerufen). */
function copyPropsGlbsToDist(): void {
  const { copies, missing } = planPropsGlbCopy();
  if (copies.length === 0 && missing.length === 0) return;
  for (const { dest } of copies) mkdirSync(join(dest, ".."), { recursive: true });
  for (const { src, dest } of copies) copyFileSync(src, dest);
  const overridden = copies.filter((c) => c.override).map((c) => c.recipe);
  console.log(
    `lf-3d-entry-build: ${copies.length} Prop-GLBs nach dist/${PROP_GLB_DIST_DIR} kopiert` +
      (overridden.length > 0 ? ` (override: ${overridden.join(", ")})` : "") +
      (missing.length > 0 ? ` (fehlend in der Schmiede: ${missing.join(", ")})` : ""),
  );
}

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
  // Lane m11-render3d-props-dist-404 (K2): Prop-GLBs bedienen (siehe Block oben).
  copyPropsGlbsToDist();
  // Lane m11-build-fxbake-copy (K2, FOLGEBEDARF m11-assets-boot-404-kette
  // requests.md 30.11 17:4xZ): der render3d-Entry fetcht relativ
  // "gen/fx-bake.json" (src/gfx/gen-fx.ts:43) → /render3d/gen/fx-bake.json.
  // public/gen/fx-bake.json ist Repo-Bestandteil, aber Pass 2 läuft mit
  // publicDir:false — die Datei fehlte in dist/render3d/gen/ → 404 bei jedem
  // dist-/APK-Boot, gen-fx lief auf dem pixelidentischen prozeduralen
  // Fallback (nur Kaltstart-Kosten). Quelle fehlt im Repo (Export/CI) →
  // stiller Skip, Build bleibt rc=0. Test-Pin: tests/build-fxbake-copy.test.ts.
  copyFxBakeToDist();
}

/** Kopierliste des render3d-Passes für Repo-Assets (K3-Guard-Vertrag). */
export const FX_BAKE_COPY: { src: string; dest: string }[] = [
  { src: "public/gen/fx-bake.json", dest: "dist/render3d/gen/fx-bake.json" },
];

/** Kopiert die Repo-Assets der Kopierliste (nur im zweiten Build-Pass). */
function copyFxBakeToDist(): void {
  for (const { src, dest } of FX_BAKE_COPY) {
    if (!existsSync(src)) continue;
    mkdirSync(join(dest, ".."), { recursive: true });
    copyFileSync(src, dest);
  }
}

// Spur KARTE: Modell-Manifest fuer den festen Ort. Listet die tatsaechlich
// vorhandenen GLBs in public/v2/{props-v3,props,deko} — der Ort laedt nur
// existierende Dateien (keine 404en) und tauscht Platzhalter automatisch aus,
// sobald eine andere Spur ein Modell unter dem Namen ablegt.
export function ortModelManifestJson(): string {
  const dirs: Record<string, string[]> = {};
  for (const d of ["props-v3", "props", "deko"]) {
    const base = join("public", "v2", d);
    const files = existsSync(base)
      ? readdirSync(base).filter((f) => f.endsWith(".glb")).sort()
      : [];
    dirs[`/v2/${d}`] = files;
  }
  return JSON.stringify({ version: 1, dirs });
}

function writeOrtModelManifest(): void {
  const file = join("public", "v2", "orte", "modelle.json");
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, ortModelManifestJson());
}

function ortModelManifestPlugin(): Plugin {
  return {
    name: "lf-ort-modelle",
    buildStart() {
      writeOrtModelManifest();
    },
    configureServer(server) {
      writeOrtModelManifest();
      server.middlewares.use("/v2/orte/modelle.json", (_req, res) => {
        res.setHeader("content-type", "application/json");
        res.end(ortModelManifestJson());
      });
    },
    async closeBundle() {
      writeOrtModelManifest();
      // Manifest auch in den dist-Baum legen (zweiter Pass hat publicDir:false).
      const distFile = join("dist", "v2", "orte", "modelle.json");
      mkdirSync(join(distFile, ".."), { recursive: true });
      writeFileSync(distFile, ortModelManifestJson());
    },
  };
}

// K1: hängt den zweiten Pass an den Phaser-Build an. Nur dist/render3d/** wird
// erzeugt/verändert; dist/ (Phaser) bleibt unberührt.
/** Build-Guard: Tablet-KTX2/qbin/Boden passen zu ihren Quelldateien (Hash). */
export function checkTabletAssets(): void {
  const manifestPath = "public/v2/figures3d/tablet-manifest.json";
  if (!existsSync(manifestPath)) {
    return; // Tablet-Formate (KTX2/qbin) liegen nicht im Repo, sie stecken in der APK unter Releases
  }
  const sha = (p: string): string => {
    const h = createHash("sha256");
    h.update(readFileSync(p));
    return h.digest("hex");
  };
  const combined = (paths: string[]): string => {
    const h = createHash("sha256");
    for (const p of paths) { h.update(p.split("/").pop() ?? p); h.update(sha(p)); }
    return h.digest("hex");
  };
  const data = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    files: Record<string, { src: string[]; srcHash: string; hash: string }>;
    scripts?: Record<string, string>;
  };
  const bad: string[] = [];
  for (const [rel, rec] of Object.entries(data.files)) {
    if (!existsSync(rel) || rec.src.some((p) => !existsSync(p))) { bad.push(`fehlt: ${rel}`); continue; }
    if (combined(rec.src) !== rec.srcHash) bad.push(`Quelle geaendert: ${rel}`);
    else if (sha(rel) !== rec.hash) bad.push(`Ziel veraltet: ${rel}`);
  }
  for (const [name, h] of Object.entries(data.scripts ?? {})) {
    const p = `scripts/figures3d/${name}`;
    if (existsSync(p) && sha(p) !== h) bad.push(`Backskript geaendert: ${name}`);
  }
  if (bad.length) {
    const msg = `Tablet-Dateien veraltet (${bad.length}): ${bad.slice(0, 5).join("; ")} — python3 scripts/figures3d/rebake_tablet.py`;
    // K21: Nur TABLET ([lokal]) und INTEGRATION ([lokal])
    // brechen ab; andere Spuren bekommen eine Warnung und koennen weiter bauen.
    const cwd = process.cwd().replace(/\\/g, "/");
    const strict = process.env.LF_TABLET_CHECK === "1" || /\/lanternfall-(apk|v3)$/.test(cwd);
    if (strict) throw new Error(msg);
    console.warn(`[tablet-check] WARNUNG (kein Abbruch ausserhalb TABLET/INTEGRATION): ${msg}`);
  }
}

function lf3dEntryBuildPlugin(): Plugin | null {
  if (!render3dActive) return null;
  return {
    name: "lf-3d-entry-build",
    apply: "build",
    buildStart() {
      checkTabletAssets();
    },
    async closeBundle() {
      await buildRender3dEntry();
    },
  };
}

export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/dist/**", "**/.work/**", "**/.git/**", "**/shots/**"],
    // K524: vitest-Standardfenster an die Systemlast koppeln (Last-Flake unter Suite-Last).
    testTimeout: Math.round(5000 * Math.max(1, Math.min(8, loadavg()[0] / 8))),
    hookTimeout: Math.round(10000 * Math.max(1, Math.min(8, loadavg()[0] / 8))),
  },
  define: {
    __LF_BUILD__: JSON.stringify(lfBuild),
  },
  plugins: [ortModelManifestPlugin(), lf3dEntryBuildPlugin()].filter(Boolean),
  build: {
    chunkSizeWarningLimit: 1250,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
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
