import { describe, expect, it } from "vitest";
import { fxAlphaFor } from "../src/logic/lod";
import { readFileSync } from "node:fs";

/**
 * Lane m10-fxrestore-cleanup-r2 (Befund m10-lod-min-restore):
 * Run.setFxRestore/FX_RESTORE_ALPHA sind seit dem lod.ts-Wert 0,65 wertidentische
 * No-ops. Dieser Test fixiert die Wertidentität, die die Entfernung des toten
 * Codes in Run.ts erlaubt (Verhalten bleibt wertidentisch).
 */
describe("m10-fxrestore-cleanup-r2: Wertidentität vor Entfernung des toten Codes", () => {
  const runSrc = readFileSync(new URL("../src/scenes/Run.ts", import.meta.url), "utf8");

  it("fxAlphaFor('minimal') ist 0.65 — identisch zu FX_RESTORE_ALPHA", () => {
    expect(fxAlphaFor("minimal")).toBe(0.65);
  });

  it("FX_RESTORE_ALPHA in Run.ts ist 0.65 (Vorher-Beleg)", () => {
    expect(runSrc).toContain("static readonly FX_RESTORE_ALPHA = 0.65;");
  });

  it("fxAlphaFor-Kette bleibt monoton: minimal < reduced < full", () => {
    expect(fxAlphaFor("minimal")).toBeLessThan(fxAlphaFor("reduced"));
    expect(fxAlphaFor("reduced")).toBeLessThan(fxAlphaFor("full"));
  });

  it("K2-Nachher: setFxRestore/FX_RESTORE_ALPHA sind aus src/ entfernt", () => {
    expect(runSrc).not.toContain("setFxRestore");
    expect(runSrc).not.toContain("FX_RESTORE_ALPHA");
    expect(runSrc).not.toContain("fxRestore");
  });

  it("K2-Nachher: FX-Pfade nutzen ausschliesslich fxAlphaFor", () => {
    // 2 Treffer in Run.ts nach der Bereinigung (Licht + fxAlpha-Statistik).
    const hits = runSrc.match(/fxAlphaFor\(/g)?.length ?? 0;
    expect(hits).toBe(2);
  });
});
