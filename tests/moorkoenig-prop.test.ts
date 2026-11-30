// Lane m11-assets-moorkoenig-prop-anim K3: Unit-Pins für die Moorkönigin als
// Forge-PROP ohne Rig (bell_golem-Muster, Dom 16:35Z 2026-11-29).
// Rezept: assets/recipes/enemies/moor-queen.json — Deliverables:
// public/v2/enemies/moor-queen/{model.glb,atlas.png,sheet.json}.
// Bindung an den Boss-Render-Pfad (bosses.ts) bewusst NICHT hier
// (separater Job m11-render3d-moorkoenig-procanim-bind).
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync, statSync } from "node:fs";
// @ts-ignore — Node-Typen sind im Repo nicht installiert.
import { join } from "node:path";

const RECIPE_PATH = "assets/recipes/enemies/moor-queen.json";
const DEST = "public/v2/enemies/moor-queen";
const MAX_GLB_BYTES = 8 * 1024 * 1024; // Hygiene-Regel (Wünsche 14:10Z)

const recipe = JSON.parse(readFileSync(RECIPE_PATH, "utf8"));
const sheet = JSON.parse(readFileSync(join(DEST, "sheet.json"), "utf8"));

function pngDims(p: string): { width: number; height: number } {
  const b = readFileSync(p);
  // PNG-Signatur 8 B + IHDR-Länge 4 + "IHDR" 4 → Width/Height bei Offset 16/20 (Big-Endian)
  expect(b.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

describe("moor-queen Prop-Rezept (kind:prop ohne Rig, bell_golem-Muster)", () => {
  it("ist kind:prop — KEIN Character-Rig mehr (Krumm-Klotz-Fehlerklasse ausgeschlossen)", () => {
    expect(recipe.kind).toBe("prop");
    expect(recipe.move).toBe("hover");
  });

  it("baut aus dem gewählten Konzept v1 (Job bc29), nicht aus der FAIL-Kröte", () => {
    expect(recipe.image).toContain("20261130-115233-moor-queen-prop-konzept-bc29/moor-queen-prop-konzept_v1.png");
  });

  it("trägt die Sheet-Felder px 512, dirs 8, frames 8 (Bindungs-Job liest sie)", () => {
    expect(recipe.px).toBe(512);
    expect(recipe.dirs).toBe(8);
    expect(recipe.frames).toBe(8);
  });

  it("Boss-Höhe im Dom-Band 2,4–3,0 m (12:15Z) und >= 15 % Bildhöhe-Hebel", () => {
    expect(recipe.advanced.height_m).toBe(2.5);
    expect(recipe.advanced.height_m).toBeGreaterThanOrEqual(2.4);
    expect(recipe.advanced.height_m).toBeLessThanOrEqual(3.0);
  });

  it("Boss-Detailgrad finish 20000 + matte Oberfläche (kein Textil-/Metall-Lesungs-Risiko)", () => {
    expect(recipe.finish).toBe(20000);
    expect(recipe.advanced.surface_maps).toBe(false);
  });

  it("cleanup rebuild gegen Umhang-Riss (duenne Schalen-Teile, Glocken-Lektion)", () => {
    expect(recipe.advanced.cleanup).toBe("rebuild");
  });

  it("pin_colors halten die Identitätsfarben inkl. SSOT-Türkis #59ffe6", () => {
    expect(recipe.pin_colors).toContain("#ffd77a"); // Krone
    expect(recipe.pin_colors).toContain("#ffb84d"); // Bernstein-Augen
    expect(recipe.pin_colors).toContain("#59ffe6"); // Türkis-Spots (props.ts SSOT)
  });

  it("FAIL-Historie bleibt im Rezept dokumentiert (nicht löschen)", () => {
    expect(recipe._historie).toContain("20261130-084034-moor-queen-70bf");
    expect(recipe._historie).toContain("Krumm-Klotz");
    expect(recipe._historie).toContain("m11-render3d-moorkoenig-procanim-bind");
  });
});

describe("moor-queen Deliverables (public/v2/enemies/moor-queen/)", () => {
  const glbPath = join(DEST, "model.glb");
  const glbBytes = statSync(glbPath).size;

  it("model.glb ist gültiges glTF und <= 8 MB", () => {
    expect(readFileSync(glbPath).subarray(0, 4).toString("ascii")).toBe("glTF");
    expect(glbBytes).toBeLessThanOrEqual(MAX_GLB_BYTES);
  });

  it("sheet.json: 8 dirs × 8 frames, 128-px-Zellen, Welt-Höhe = Rezept-Band", () => {
    expect(sheet.id).toBe("moor-queen");
    expect(sheet.cols).toBe(8);
    expect(sheet.rows).toBe(8);
    expect(sheet.framesPerDir).toBe(8);
    expect(sheet.cellPx).toBe(128);
    expect(sheet.worldHeightM).toBe(recipe.advanced.height_m);
    expect(sheet.move).toBe("hover");
    expect(sheet.bobAmplitudeM).toBeGreaterThan(0);
  });

  it("sheet.json verweist auf den Bake-Job und den Prop-GLB-Pfad", () => {
    expect(sheet.quelle.doneDir).toBe("20261130-115630-moor-queen-85e3");
    expect(sheet.quelle.glb).toBe("model.glb");
    expect(sheet.herkunft).toContain("kind:prop"); // dokumentiert: Forge liefert für Props keinen sheet_post
  });

  it("atlas.png ist cols×cell × rows×cell (1024×1024), ganzzahlig nearest-tauglich", () => {
    const d = pngDims(join(DEST, "atlas.png"));
    expect(d.width).toBe(sheet.cols * sheet.cellPx);
    expect(d.height).toBe(sheet.rows * sheet.cellPx);
  });
});
