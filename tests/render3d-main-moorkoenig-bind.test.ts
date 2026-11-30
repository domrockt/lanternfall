/**
 * Pin: Probe-Entry bootMoorQueenPropProbe im echten Entry (Lane
 * m11-render3d-main-moorkoenig-bind, K2; Folgebedarf Punkt 1 der Lane
 * m11-render3d-moorkoenig-procanim-bind).
 *
 * Gepinnt (Quell-Pins, wie tests/render3d-mocksim-exit.test.ts — main.ts bootet
 * nur im Browser, in node bleibt das Modul side-effect-frei):
 * 1. main.ts kennt ?propProbe=moor-queen und ruft bootMoorQueenPropProbe auf.
 * 2. Der propProbe-Zweig steht VOR dem Quellen-Gate ("Keine Quelle beim Boot") —
 *    die Probe braucht keine sim/mock-Quelle.
 * 3. Ohne Param bleibt der Bestandsvertrag unverändert: gleiche Fehlermeldung,
 *    ?sim=bind / ?mock=1 Pfade unangetastet.
 * 4. bosses.ts exportiert bootMoorQueenPropProbe weiterhin (Verkabelungs-Ziel).
 */
import { describe, expect, it } from "vitest";

// @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
const render3dFiles = import.meta.glob("../src/render3d/*.ts", {
  query: "?raw",
  eager: true,
  import: "default",
}) as Record<string, string>;

const mainSrc = render3dFiles["../src/render3d/main.ts"];

describe("Pin: ?propProbe=moor-queen im echten Entry (main.ts)", () => {
  it("main.ts verdrahtet ?propProbe=moor-queen -> bootMoorQueenPropProbe()", () => {
    expect(mainSrc).toContain('q.get("propProbe") === "moor-queen"');
    expect(mainSrc).toMatch(/if\s*\(\s*propProbe\s*\)\s*\{\s*bootMoorQueenPropProbe\(\);/);
  });

  it("propProbe-Zweig steht VOR dem Quellen-Gate (Probe braucht keine sim/mock-Quelle)", () => {
    const gateAt = mainSrc.indexOf("Keine Quelle beim Boot");
    const probeAt = mainSrc.indexOf('q.get("propProbe")');
    expect(gateAt).toBeGreaterThan(0);
    expect(probeAt).toBeGreaterThan(0);
    expect(probeAt).toBeLessThan(gateAt);
  });

  it("Bestandsvertrag unverändert: Quellen-Gate + ?sim=bind/?mock=1 Pfade bleiben", () => {
    expect(mainSrc).toContain(
      "[lf3d] Keine Quelle beim Boot: ?sim=bind (echte Sim-Kette) oder ?mock=1 (Debug-Mock) erforderlich.",
    );
    expect(mainSrc).toContain('q.get("sim") === "bind"');
    expect(mainSrc).toContain('q.get("mock") === "1"');
    expect(mainSrc).toContain("createRenderer(simBind ? { simSource: createSimBindSource() } : {})");
  });

  it("bootMoorQueenPropProbe ist weiterhin aus bosses.ts exportiert (Verkabelungs-Ziel)", async () => {
    const bosses = await import("../src/render3d/bosses");
    expect(typeof (bosses as Record<string, unknown>).bootMoorQueenPropProbe).toBe("function");
  });
});
