/**
 * tests/build-glb-copy.test.ts — Lane m11-build-glb-copy-override (K3).
 *
 * Test-Pins für den Override-Mechanismus im Kopier-Plan (vite.config.ts):
 * - Plan MIT Override: die explizite Override-GLB gewinnt über die neueste
 *   Schmiede-Ausgabe (override:true, src = Override-Pfad).
 * - Plan OHNE Override (leere Map): unverändertes Forge-Verhalten
 *   (neuester Job gewinnt, override:false).
 * - Deklariertes Override, Datei fehlt → Forge-Kopie (kein stiller Ausfall,
 *   kein Fallback-Wildwuchs: nur der Plan entscheidet, kein Wildwuchs-Pfad).
 * - Override wirkt auch, wenn das Forge-Verzeichnis ganz fehlt
 *   (Export-/CI-Maschine): dann only-override-Kopien, Rest missing.
 *
 * Muster: tests/render3d-dist-assets.test.ts (dynamischer Import von
 * vite.config.ts, weil die Datei außerhalb des tsconfig-Graphen liegt).
 * Kein echter Build, kein WebGL — nur fs/tmp.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { tmpdir } from "node:os";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { join } from "node:path";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { copyFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";

interface GlbCopy {
  recipe: string;
  src: string;
  dest: string;
  override: boolean;
}
interface ViteConfigExports {
  PROP_GLB_RECIPES: string[];
  PROP_GLB_OVERRIDES: Record<string, string>;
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

const TMP = mkdtempSync(join(tmpdir(), "lf-glb-copy-override-"));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

/** Fake-Schmiede: <forge>/<job>/<recipe>.glb anlegen. */
function forgeWith(jobs: Record<string, string[]>): string {
  const forge = join(TMP, `forge-${Math.random().toString(36).slice(2, 8)}`);
  for (const [job, recipes] of Object.entries(jobs)) {
    mkdirSync(join(forge, job), { recursive: true });
    for (const recipe of recipes) writeFileSync(join(forge, job, `${recipe}.glb`), "glb");
  }
  return forge;
}

/** Fake-Override-Datei anlegen und den absoluten Pfad zurückgeben. */
function overrideFile(name: string): string {
  const dir = join(TMP, `override-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}.glb`);
  writeFileSync(file, "override-glb");
  return file;
}

describe("planPropsGlbCopy mit Override (K3-Pins)", () => {
  it("Override gewinnt über die neueste Schmiede-Ausgabe (override:true, src=Override)", async () => {
    const { planPropsGlbCopy, PROP_GLB_RECIPES } = await viteConfig();
    const forge = forgeWith({
      "20261129-120000-alt": ["moor-leuchtpilz"],
      "20261130-120000-neu": ["moor-leuchtpilz"],
    });
    const ov = overrideFile("moor-leuchtpilz");
    const dist = join(TMP, "dist-a");
    const { copies, missing } = planPropsGlbCopy(forge, dist, { "moor-leuchtpilz": ov });
    // Die Fake-Schmiede kennt nur moor-leuchtpilz — der Rest bleibt missing:
    expect(missing).toEqual(PROP_GLB_RECIPES.filter((r) => r !== "moor-leuchtpilz"));
    const pilz = copies.find((c) => c.recipe === "moor-leuchtpilz");
    expect(pilz).toBeDefined();
    expect(pilz!.override).toBe(true);
    expect(pilz!.src).toBe(ov);
    expect(pilz!.dest).toBe(join(dist, "v2", "props", "moor-leuchtpilz.glb"));
  });

  it("Nur das Override-Rezept kommt aus dem Override; andere Rezepte aus der Schmiede", async () => {
    const { planPropsGlbCopy, PROP_GLB_RECIPES } = await viteConfig();
    const forge = forgeWith({ "20261130-120000-neu": ["moor-mooskiesel"] });
    const ov = overrideFile("moor-leuchtpilz");
    const { copies } = planPropsGlbCopy(forge, join(TMP, "dist-b"), { "moor-leuchtpilz": ov });
    const pilz = copies.find((c) => c.recipe === "moor-leuchtpilz");
    const kiesel = copies.find((c) => c.recipe === "moor-mooskiesel");
    expect(pilz!.override).toBe(true);
    expect(pilz!.src).toBe(ov);
    expect(kiesel!.override).toBe(false);
    expect(kiesel!.src).toBe(join(forge, "20261130-120000-neu", "moor-mooskiesel.glb"));
  });

  it("Leere Override-Map → unverändertes Forge-Verhalten (neuester Job, override:false)", async () => {
    const { planPropsGlbCopy, PROP_GLB_RECIPES } = await viteConfig();
    const forge = forgeWith({ "20261130-120000-neu": ["moor-leuchtpilz"] });
    const { copies, missing } = planPropsGlbCopy(forge, join(TMP, "dist-c"), {});
    // Fake-Schmiede kennt nur moor-leuchtpilz — der Rest bleibt missing:
    expect(missing).toEqual(PROP_GLB_RECIPES.filter((r) => r !== "moor-leuchtpilz"));
    const pilz = copies.find((c) => c.recipe === "moor-leuchtpilz");
    expect(pilz!.override).toBe(false);
    expect(pilz!.src).toBe(join(forge, "20261130-120000-neu", "moor-leuchtpilz.glb"));
  });

  it("Deklariertes Override, Datei fehlt → Forge-Kopie (kein stiller Ausfall)", async () => {
    const { planPropsGlbCopy, PROP_GLB_RECIPES } = await viteConfig();
    const forge = forgeWith({ "20261130-120000-neu": ["moor-leuchtpilz"] });
    const fehlt = join(TMP, "fehlt", "moor-leuchtpilz.glb");
    expect(existsSync(fehlt)).toBe(false);
    const { copies } = planPropsGlbCopy(forge, join(TMP, "dist-d"), { "moor-leuchtpilz": fehlt });
    const pilz = copies.find((c) => c.recipe === "moor-leuchtpilz");
    expect(pilz!.override).toBe(false);
    expect(pilz!.src).toBe(join(forge, "20261130-120000-neu", "moor-leuchtpilz.glb"));
  });

  it("Forge-Verzeichnis fehlt (Export-/CI-Maschine): Override-Kopie bleibt, Rest missing", async () => {
    const { planPropsGlbCopy, PROP_GLB_RECIPES } = await viteConfig();
    const ov = overrideFile("moor-leuchtpilz");
    const { copies, missing } = planPropsGlbCopy(join(TMP, "forge-existiert-nicht"), join(TMP, "dist-e"), {
      "moor-leuchtpilz": ov,
    });
    const pilz = copies.find((c) => c.recipe === "moor-leuchtpilz");
    expect(pilz!.override).toBe(true);
    expect(pilz!.src).toBe(ov);
    expect(missing).toEqual(PROP_GLB_RECIPES.filter((r) => r !== "moor-leuchtpilz"));
  });

  it("KoPIER-Vertrag: Override-Plan liefert eine kopierbare Datei (Byte-Dest-Weg)", async () => {
    const { planPropsGlbCopy, PROP_GLB_RECIPES } = await viteConfig();
    const forge = forgeWith({ "20261130-120000-neu": ["moor-leuchtpilz"] });
    const ov = overrideFile("moor-leuchtpilz");
    const dist = join(TMP, "dist-f");
    const { copies } = planPropsGlbCopy(forge, dist, { "moor-leuchtpilz": ov });
    // Nur die Override-Kopie physikalisch kopieren (die übrigen Rezepte haben
    // in der Fake-Schmiede keine Quelle):
    const pilz = copies.find((c) => c.recipe === "moor-leuchtpilz");
    // Dest-Baum wie im Build-Pass anlegen (copyFileSync erzeugt keine Ordner):
    mkdirSync(join(pilz!.dest, ".."), { recursive: true });
    copyFileSync(pilz!.src, pilz!.dest);
    const dest = join(dist, "v2", "props", "moor-leuchtpilz.glb");
    expect(existsSync(dest)).toBe(true);
  });
});

describe("Repo-Vertrag (echte Override-Map)", () => {
  it("PROP_GLB_OVERRIDES pinnt genau moor-leuchtpilz auf den committed Override-Pfad", async () => {
    const { PROP_GLB_OVERRIDES } = await viteConfig();
    expect(Object.keys(PROP_GLB_OVERRIDES)).toEqual(["moor-leuchtpilz"]);
    expect(PROP_GLB_OVERRIDES["moor-leuchtpilz"]).toBe("public/v2/props/override/moor-leuchtpilz.glb");
    // Die Datei ist committed und muss im Repo existieren (Build-Vertrag):
    expect(existsSync(PROP_GLB_OVERRIDES["moor-leuchtpilz"])).toBe(true);
  });
});
