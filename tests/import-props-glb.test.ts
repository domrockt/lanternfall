/**
 * Lane m11-devpage-glb-404 (#25018): der Dev-Pfad der Mock-Dev-Page bedient
 * /v2/props/*.glb aus public/v2/props/ (vite-Dev-Server; der dist-Kopierpfad
 * planPropsGlbCopy läuft im Dev NICHT). Der Import-Lauf (scripts/import-props.mjs)
 * muss daher für ALLE PASS_IMPORTS-Rezepte eine existierende Datei hinterlassen —
 * sonst laden gebundene Rezepte (PROP_GLB_BINDINGS, src/render3d/propsGltf.ts)
 * auf der Dev-Page als 404→index.html (Befund: 7 Namen, failedLoads in
 * ~/games/.evidence/m11-render3d-props-feldrand-abstand/nachher-probe.json).
 *
 * Die GLBs sind Repo-Bestandteil (wie der K0-Importlauf #20656) — der Test
 * braucht kein Schmiede-Verzeichnis und läuft auf jeder Maschine.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { createHash } from "node:crypto";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { existsSync, readFileSync } from "node:fs";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { join } from "node:path";
// @ts-expect-error — reines JS-Import-Skript, keine d.ts vorhanden (Muster fullrun-guard.test.ts).
import { resolveSources } from "../scripts/import-props.mjs";

/** Die 7 Rezepte der 404-Befunds (feldrand-Lane, offener Punkt 2). */
const FORMERLY_404 = [
  "moor-leuchtpilz",
  "moor-mooskiesel",
  "ruinen-bogen-gestuerzt",
  "ruinen-brunnen",
  "ruinen-obelisk",
  "geroell-steine",
  "geroell-platte",
];

/** md5-Vertrag Lane m11-build-glb-copy-override: dezimierte 600-Tris-Variante. */
const LEUCHTPILZ_MD5 = "8a41f3da96300501c9421cbb6c1b9202";

describe("import-props-glb: Dev-GLBs für alle PASS_IMPORTS-Rezepte", () => {
  it("jedes PASS_IMPORTS-Rezept hat eine existierende Datei unter public/v2/props", () => {
    const sources = resolveSources();
    expect(Object.keys(sources).length).toBeGreaterThanOrEqual(21);
    const fehlend = Object.keys(sources).filter(
      (name) => !existsSync(join("public/v2/props", `${name}.glb`)),
    );
    expect(fehlend).toEqual([]);
  });

  it("die 7 formerly-404-Rezepte sind importiert", () => {
    for (const name of FORMERLY_404) {
      expect(existsSync(join("public/v2/props", `${name}.glb`)), name).toBe(true);
    }
  });

  it("moor-leuchtpilz bleibt die dezimierte 600-Tris-Variante (md5-Vertrag)", () => {
    const md5 = createHash("md5")
      .update(readFileSync(join("public/v2/props/moor-leuchtpilz.glb")))
      .digest("hex");
    expect(md5).toBe(LEUCHTPILZ_MD5);
  });

  it("moor-mooskissen ist der Ersatz-Bake 4b4f (#21505), nicht der alte da44-Import", () => {
    // Regressions-Pin zum Nebenfund aus #25017: der alte da44-Eintrag hätte das
    // ersetzte GLB beim Import-Lauf still zurückgedreht (md5 c4d2…, 3 587 560 Byte).
    const bytes = readFileSync(join("public/v2/props/moor-mooskissen.glb"));
    expect(bytes.length).toBe(3587560);
    const md5 = createHash("md5").update(bytes).digest("hex");
    expect(md5).toBe("c4d21b939fae3f3f63b3caddf58628d3");
  });
});
