// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync, readdirSync } from "node:fs";
// @ts-ignore
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fxHitImpactEvoTiles, fxHitImpactTiles, fxSpriteTiles } from "../src/render3d/fx";
// @ts-expect-error — reine JS-Helfer aus dem .mjs-Werkzeug, keine d.ts vorhanden (Repo-Muster)
import { checkSourceCoverage, expectedFxSources, FX_NON_ATLAS_SOURCES, FX_SOURCE_DIR, sourceDiff } from "../scripts/m11-fx-atlas-pixel-rebake.mjs";

/**
 * Guard zu Lane m11-fx-atlas-rebake-84-guard (K1):
 *
 * Das Rebake-Werkzeug (`scripts/m11-fx-atlas-pixel-rebake.mjs`) prüfte seinen
 * Quell-Snapshot gegen die harte Zahl 83. Mit `lantern-einschlag-f0.png`
 * (Lane m11-render3d-hit-evo-atlas) waren es 84 → der volle Rebake brach an
 * einer Zahl ab, nicht am Artwork (docs/lanes/m11-render3d-hit-evo-atlas.md,
 * Offene Punkte 3). Der Vertrag ist deshalb:
 *
 *  1. Die Erwartung ist ABGELEITET (Dateiliste des Repo-Verzeichnisses
 *     `public/v2/fx/`), nicht eine Zahl im Code.
 *  2. Jede FX-Quelle ist entweder im Runtime-Atlas gebunden
 *     (`WEAPON_VFX_SPRITES` + `FX_HIT_IMPACT_BASES` + `FX_HIT_IMPACT_EVO_BASES`,
 *     `src/render3d/fx.ts`) oder in `FX_NON_ATLAS_SOURCES` mit Grund gelistet.
 *     Eine neue Datei ohne beides fällt hier rot auf — nicht erst im Bake.
 *  3. Kein Atlas-Slot ohne Datei (sonst lädt `loadFxSpriteAtlas` ins Leere) und
 *     kein veralteter Nicht-Atlas-Eintrag.
 */

const pngs: string[] = readdirSync(FX_SOURCE_DIR)
  .filter((f: string) => f.endsWith(".png"))
  .sort((a: string, b: string) => a.localeCompare(b));
const expected = expectedFxSources() as string[];
const atlasNames = [...fxSpriteTiles(), ...fxHitImpactTiles(), ...fxHitImpactEvoTiles()].map((t) => t.name);

describe("m11-fx-atlas-rebake: Erwartung ist abgeleitet", () => {
  it("Erwartung == Dateiliste des Repo-Verzeichnisses (keine harte Zahl)", () => {
    expect(expected).toEqual(pngs);
    expect(expected.length).toBeGreaterThan(0);
    // Regression 83: kein hartes Zaehl-Literal im Werkzeug mehr.
    const script = readFileSync(new URL("../scripts/m11-fx-atlas-pixel-rebake.mjs", import.meta.url), "utf8");
    expect(script).not.toMatch(/!==\s*83\b/);
    expect(script).not.toMatch(/erwartet\s+83\b/);
    expect(script).not.toMatch(/sheet-83-/);
  });

  it("Quell-Verzeichnis ist public/v2/fx", () => {
    expect(FX_SOURCE_DIR.endsWith(join("public", "v2", "fx"))).toBe(true);
  });
});

describe("m11-fx-atlas-rebake: Guard gegen neue FX-Datei ohne Slot", () => {
  it("jede FX-Quelle ist im Atlas gebunden oder begruendet nicht gebunden", () => {
    const coverage = checkSourceCoverage(pngs, atlasNames);
    expect(coverage.unclassified, `ohne Atlas-Slot und ohne Eintrag in FX_NON_ATLAS_SOURCES`).toEqual([]);
  });

  it("neue FX-Datei ohne Slot/Tabelle wird rot (nicht erst im Rebake)", () => {
    const coverage = checkSourceCoverage([...pngs, "neue-waffe-xyz-f0.png"], atlasNames);
    expect(coverage.unclassified).toEqual(["neue-waffe-xyz-f0.png"]);
  });

  it("kein Atlas-Slot ohne Datei (sonst laedt der Atlas ins Leere)", () => {
    const coverage = checkSourceCoverage(pngs, atlasNames);
    expect(coverage.unboundAtlas).toEqual([]);
    expect(coverage.atlasTiles).toBeGreaterThan(0);
  });

  it("Nicht-Atlas-Liste ist begruendet und nicht veraltet", () => {
    const coverage = checkSourceCoverage(pngs, atlasNames);
    expect(coverage.stale).toEqual([]);
    const entries = Object.entries(FX_NON_ATLAS_SOURCES) as Array<[string, string]>;
    expect(entries.length).toBeGreaterThan(0);
    for (const [name, reason] of entries) expect(reason.trim().length, name).toBeGreaterThan(8);
  });
});

describe("m11-fx-atlas-rebake: Snapshot-Abgleich nennt Namen statt Zahlen", () => {
  it("Snapshot ohne lantern-einschlag meldet genau diese Datei", () => {
    const snapshot = pngs.filter((f) => f !== "lantern-einschlag-f0.png");
    const diff = sourceDiff(expected, snapshot);
    expect(diff.missing).toEqual(["lantern-einschlag-f0.png"]);
    expect(diff.extra).toEqual([]);
  });

  it("vollstaendiger Snapshot hat keinen Diff", () => {
    const diff = sourceDiff(expected, [...pngs].reverse());
    expect(diff).toEqual({ missing: [], extra: [] });
  });

  it("ueberzaehlige Datei im Snapshot wird gemeldet", () => {
    const diff = sourceDiff(expected, [...pngs, "zz-alt-f0.png"]);
    expect(diff.extra).toEqual(["zz-alt-f0.png"]);
    expect(diff.missing).toEqual([]);
  });
});
