/**
 * tests/render3d-dist-assets.test.ts — Lane m11-render3d-props-dist-404 (K3).
 *
 * Guard für den Dist-Bau/Pfad-Vertrag des zweiten Build-Passes (vite.config.ts):
 * - planPropsGlbCopy (rein, exportiert): je Rezept die NEUESTE Schmiede-Ausgabe
 *   (~/.assetforge/done/<job>/<rezept>.glb), Ziel <dist>/v2/props/<rezept>.glb
 *   — passt zu PROP_BASE_URL = "/v2/props" (absolut → Server-Root der
 *   dist-Bedienung, Muster scripts/m11-render3d-dist-probe.mjs).
 * - Rezept-Vertrag: die Kopierliste deckt PROP_GLB_BINDINGS + die beiden
 *   Proto-Extras vollständig ab (sonst läuft ein gebundener Typ im Dist-Lauf
 *   auf Fallback — der Befund dieser Lane).
 * - Forge-Verzeichnis fehlt (Export-/CI-Maschine): copies leer, Build bleibt
 *   handhabbar (stiller Skip, kein rc≠0).
 * - Konfig-Vertrag: der zweite Pass ruft die Kopie wirklich auf (Quell-Pin,
 *   Muster "Vendor-Ausnahme aus vite.config.ts" in tests/bundle-chunks.test.ts).
 *
 * Kein echter Build im Test (der baut sich selbst in tests/bundle-chunks.test.ts);
 * kein WebGL, kein Canvas nötig — nur fs/tmp.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { tmpdir } from "node:os";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { join } from "node:path";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";

/**
 * vite.config.ts liegt (wie im Repo üblich) AUSSERHALB des tsconfig-Graphen
 * ("include": ["src", "tests"], keine Node-Types) — ein statischer Import würde
 * die Datei in `npx tsc --noEmit` ziehen und dort TS2591-Fehlalarme erzeugen.
 * Der Specifier wird deshalb berechnet; der Vertrag wird zur Laufzeit (Vitest)
 * gegen die echten Exporte geprüft.
 */
interface GlbCopy {
  recipe: string;
  src: string;
  dest: string;
}
interface ViteConfigExports {
  PROP_GLB_RECIPES: string[];
  planPropsGlbCopy: (
    forgeDir?: string,
    distDir?: string,
    overrides?: Record<string, string>,
  ) => { copies: GlbCopy[]; missing: string[] };
}
let cfg: ViteConfigExports | null = null;
async function viteConfig(): Promise<ViteConfigExports> {
  cfg ??= (await import("../vite" + ".config")) as ViteConfigExports;
  return cfg;
}

const TMP = mkdtempSync(join(tmpdir(), "lf-dist-assets-"));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

/** Fake-Schmiede: <forge>/<job>/<recipe>.glb anlegen. */
function forgeWith(jobs: Record<string, string[]>): string {
  const forge = join(TMP, `forge-${Object.keys(jobs).length}-${Math.random().toString(36).slice(2, 8)}`);
  for (const [job, recipes] of Object.entries(jobs)) {
    mkdirSync(join(forge, job), { recursive: true });
    for (const recipe of recipes) writeFileSync(join(forge, job, `${recipe}.glb`), "glb");
  }
  return forge;
}

describe("planPropsGlbCopy (K2-Kopierplan, rein)", () => {
  it("plant alle Rezepte: neuester Schmiede-Job gewinnt, Ziel dist/v2/props", async () => {
    const { planPropsGlbCopy, PROP_GLB_RECIPES } = await viteConfig();
    // Vollständige Fake-Schmiede aus der Kopierliste abgeleitet (Lane
    // m11-render3d-ruinen-bind K2: Liste wächst mit neuen Bindungen mit).
    const forge = forgeWith({
      "20261128-120000-alt": PROP_GLB_RECIPES.filter((r) => r !== "moor-mooskiesel"),
      "20261129-120000-neu": ["moor-mooskiesel"],
    });
    const dist = join(TMP, "dist-a");
    const { copies, missing } = planPropsGlbCopy(forge, dist);
    expect(missing).toEqual([]);
    expect(copies).toHaveLength(PROP_GLB_RECIPES.length);
    const byRecipe = Object.fromEntries(copies.map((c) => [c.recipe, c]));
    // Neuester Job (Zeitstempel-Präfix, absteigend sortiert) gewinnt:
    expect(byRecipe["moor-mooskiesel"].src).toBe(join(forge, "20261129-120000-neu", "moor-mooskiesel.glb"));
    // Älteres Rezept nur im alten Job → trotzdem gefunden:
    expect(byRecipe["ruinen-grab"].src).toBe(join(forge, "20261128-120000-alt", "ruinen-grab.glb"));
    // Ziel = Server-Root-Baum der dist-Bedienung (PROP_BASE_URL "/v2/props" absolut):
    for (const c of copies) {
      expect(c.dest).toBe(join(dist, "v2", "props", `${c.recipe}.glb`));
    }
  });

  it("unvollständige Schmiede → fehlende Rezepte in missing, keine stillen Ausfälle im Plan", async () => {
    const { planPropsGlbCopy, PROP_GLB_RECIPES } = await viteConfig();
    const forge = forgeWith({ "20261129-120000-x": ["moor-mooskiesel"] });
    // `{}` = Forge-only-Pin (Lane m11-build-glb-copy-override: Default-Override
    // für moor-leuchtpilz wird in tests/build-glb-copy.test.ts gedeckt):
    const { copies, missing } = planPropsGlbCopy(forge, join(TMP, "dist-b"), {});
    expect(copies).toHaveLength(1);
    expect(missing).toEqual(PROP_GLB_RECIPES.filter((r) => r !== "moor-mooskiesel"));
  });

  it("Forge-Verzeichnis fehlt (Export-/CI-Maschine) → copies leer, stiller Skip bleibt möglich", async () => {
    const { planPropsGlbCopy, PROP_GLB_RECIPES } = await viteConfig();
    // `{}` = Forge-only-Pin (siehe oben); das Repo-Override für moor-leuchtpilz
    // ist eigenständig in tests/build-glb-copy.test.ts gepinnt.
    const { copies, missing } = planPropsGlbCopy(join(TMP, "fehlt-gar-nicht"), join(TMP, "dist-c"), {});
    expect(copies).toEqual([]);
    expect(missing).toEqual(PROP_GLB_RECIPES);
  });
});

describe("Rezept-Vertrag gegen den Loader (propsGltf)", () => {
  it("Kopierliste deckt PROP_GLB_BINDINGS + Proto-Extras vollständig ab", async () => {
    const { PROP_GLB_RECIPES } = await viteConfig();
    const { PROP_GLB_BINDINGS } = await import("../src/render3d/propsGltf");
    const bound = Object.values(PROP_GLB_BINDINGS).map((b) => b.recipe);
    for (const recipe of bound) {
      expect(PROP_GLB_RECIPES).toContain(recipe);
    }
    // Genau die Worldgen-Bindungen (13 nach Lane m11-render3d-geroell-bindung
    // K3, davon 2 geroell bis fels-wiring instanzlos) + die 6 Extras (4 Proto-
    // Singles + 2 geroell-Übergangs-Extras; Dedup: die 2 geroell-Rezepte sind
    // Binding UND Extra): ein neuer Binding-/Extra-Eintrag ohne Kopierlisten-
    // Eintrag würde im Dist-Lauf auf Fallback laufen (Befund dieser Lane).
    // Re-Pin 2026-11-30 (Lane m11-render3d-geroell-bindung K2): + 2 Geröll-
    // Rezepte (Schmiede-Lane m11-assets-geroell-fuss, 966/994 Tris) — Import
    // zuerst freigeschaltet, Bindung/EXTRAS in derselben Lane (K3).
    expect([...PROP_GLB_RECIPES].sort()).toEqual(
      [
        "geroell-steine",
        "geroell-platte",
        "moor-mooskiesel",
        "moor-leuchtpilz",
        "moor-mooskissen",
        "ruinen-grab",
        "ruinen-mauer-fragment",
        "ruinen-saeule-geborsten",
        "ruinen-kapellenwand",
        "ruinen-statue",
        "ruinen-brunnen",
        "ruinen-treppe",
        "ruinen-bogen-gestuerzt",
        "moor-baum-totholz",
        "moor-laternenpfahl",
        "ruinen-obelisk",
        "ruinen-torbogen",
      ].sort(),
    );
  });
});

describe("Konfig-Vertrag (zweiter Build-Pass)", () => {
  it("buildRender3dEntry ruft die GLB-Kopie im zweiten Pass auf; publicDir bleibt false", () => {
    const src = readFileSync("vite.config.ts", "utf8");
    expect(src).toMatch(/copyPropsGlbsToDist\(\);/);
    // Die Kopie gehört in den zweiten Pass (nach dem HTML-Move), nicht in den Phaser-Build:
    const secondPass = src.slice(src.indexOf("async function buildRender3dEntry"));
    expect(secondPass).toMatch(/copyPropsGlbsToDist\(\);/);
    // publicDir:false im zweiten Pass bleibt (public/ gehört zur Phaser-Entry):
    expect(secondPass).toMatch(/publicDir: false/);
  });
});
