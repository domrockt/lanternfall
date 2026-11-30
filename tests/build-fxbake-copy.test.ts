/**
 * tests/build-fxbake-copy.test.ts — Lane m11-build-fxbake-copy (K3).
 *
 * Test-Pins für den fx-bake-Kopier-Vertrag des render3d-Build-Passes
 * (vite.config.ts, FOLGEBEDARF m11-assets-boot-404-kette):
 * - Die Kopierliste FX_BAKE_COPY enthält genau den Eintrag
 *   public/gen/fx-bake.json → dist/render3d/gen/fx-bake.json. Der render3d-
 *   Entry fetcht relativ "gen/fx-bake.json" (src/gfx/gen-fx.ts:43) →
 *   /render3d/gen/fx-bake.json; Pass 2 läuft mit publicDir:false und muss das
 *   Repo-Asset daher explizit kopieren (sonst 404 im dist-/APK-Boot und
 *   pixelidentischer, aber kostenpflichtiger prozeduraler Fallback).
 * - Nachher-Probe: existiert dist/render3d/gen/fx-bake.json (nach
 *   `npm run build`), ist sie bytegleich mit public/gen/fx-bake.json
 *   (Beleg ~/games/.evidence/m11-build-fxbake-copy/k2-nachher-dist.json).
 *   Auf einer Export-/CI-Maschine ohne dist/ wird der Probe-Teil übersprungen
 *   (dist/ ist gitignored, der Build-Vertrag selbst wird trotzdem gepinnt).
 *
 * Muster: tests/build-glb-copy.test.ts (dynamischer Import von
 * vite.config.ts, weil die Datei außerhalb des tsconfig-Graphen liegt).
 * Kein echter Build, kein WebGL — nur fs.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface FxBakeCopyEntry {
  src: string;
  dest: string;
}
interface ViteConfigExports {
  FX_BAKE_COPY: FxBakeCopyEntry[];
}
let cfg: ViteConfigExports | null = null;
async function viteConfig(): Promise<ViteConfigExports> {
  cfg ??= (await import("../vite" + ".config")) as ViteConfigExports;
  return cfg;
}

describe("FX_BAKE_COPY Kopiervertrag (K3-Pins)", () => {
  it("Kopierliste enthält genau fx-bake.json mit Quelle und dist/render3d-Ziel", async () => {
    const { FX_BAKE_COPY } = await viteConfig();
    expect(FX_BAKE_COPY).toEqual([
      { src: "public/gen/fx-bake.json", dest: "dist/render3d/gen/fx-bake.json" },
    ]);
  });

  it("Quelle ist Repo-Bestandteil und existiert (Build-Vertrag)", async () => {
    const { FX_BAKE_COPY } = await viteConfig();
    for (const { src } of FX_BAKE_COPY) expect(existsSync(src)).toBe(true);
  });

  it("Ziel-Pfad passt zum relativen fetch des render3d-Entry (/render3d/gen/fx-bake.json)", async () => {
    const { FX_BAKE_COPY } = await viteConfig();
    // src/gfx/gen-fx.ts:43 fetcht "gen/fx-bake.json" relativ zur
    // render3d-Page-URL /render3d/index.html → /render3d/gen/fx-bake.json.
    for (const { dest } of FX_BAKE_COPY) {
      expect(dest.startsWith("dist/render3d/")).toBe(true);
      expect(dest.endsWith("gen/fx-bake.json")).toBe(true);
    }
  });
});

describe("Nachher-Probe (nur nach vorhandenem npm run build)", () => {
  it("dist/render3d/gen/fx-bake.json existiert und ist bytegleich mit der Quelle", async () => {
    const { FX_BAKE_COPY } = await viteConfig();
    for (const { src, dest } of FX_BAKE_COPY) {
      if (!existsSync(dest)) {
        // dist/ ist gitignored — Probe nur auswerten, wenn ein Build gelaufen ist.
        console.warn(`[build-fxbake-copy] ${dest} fehlt (kein npm run build?) — Probe übersprungen`);
        continue;
      }
      expect(readFileSync(dest).equals(readFileSync(src))).toBe(true);
    }
  });
});
