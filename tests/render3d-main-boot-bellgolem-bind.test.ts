import { render3dMainSource } from "./_render3d-source";
/**
 * Pin: Probe-Entry bootBellGolemPropProbe im echten Entry (Lane
 * m11-render3d-boot-bellgolem-probe, K2; Mini-Karte aus dem K4-Folgebedarf
 * der Lane m11-render3d-main-moorkoenig-bind).
 *
 * Muster: tests/render3d-main-moorkoenig-bind.test.ts — Quell-Pins, weil main.ts
 * nur im Browser bootet (in node bleibt das Modul side-effect-frei):
 * 1. main.ts kennt ?propProbe=bell-golem und ruft bootBellGolemPropProbe auf.
 * 2. Der bell-golem-Zweig steht VOR dem Quellen-Gate ("Keine Quelle beim Boot") —
 *    die Probe braucht keine sim/mock-Quelle.
 * 3. Bestandsvertrag unverändert: moor-queen-Zweig bitgleich, Quellen-Gate und
 *    ?sim=bind / ?mock=1 Pfade bleiben.
 * 4. bosses.ts exportiert bootBellGolemPropProbe weiterhin (Verkabelungs-Ziel).
 */
import { describe, expect, it } from "vitest";

// @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
const render3dFiles = import.meta.glob("../src/render3d/*.ts", {
  query: "?raw",
  eager: true,
  import: "default",
}) as Record<string, string>;

const mainSrc = render3dMainSource();

describe("Pin: ?propProbe=bell-golem im echten Entry (main.ts)", () => {
  it("main.ts verdrahtet ?propProbe=bell-golem -> bootBellGolemPropProbe()", () => {
    expect(mainSrc).toContain('q.get("propProbe") === "bell-golem"');
    expect(mainSrc).toMatch(/else\s+if\s*\(\s*propProbeBellGolem\s*\)\s*\{\s*bootBellGolemPropProbe\(\);/);
  });

  it("bell-golem-Zweig steht VOR dem Normalstart-Fallback (Probe braucht keine sim/mock-Quelle)", () => {
    // M2: Der fruehere Quellen-Gate ("Keine Quelle beim Boot") ist durch den
    // Normalstart (Titel -> Charakterwahl -> Run) ersetzt; die Probe-Zweige
    // stehen weiterhin davor und brauchen keine Quelle.
    const normalBootAt = mainSrc.indexOf("} else if (!simBind && !mockDebug) {");
    const probeAt = mainSrc.indexOf('q.get("propProbe") === "bell-golem"');
    expect(normalBootAt).toBeGreaterThan(0);
    expect(probeAt).toBeGreaterThan(0);
    expect(probeAt).toBeLessThan(normalBootAt);
    expect(mainSrc).toContain("enableBindCombat(\"player\");");
  });

  it("Bestandsvertrag: moor-queen-Zweig + sim/mock-Pfade + Normalstart bleiben", () => {
    expect(mainSrc).toContain('q.get("propProbe") === "moor-queen"');
    expect(mainSrc).toMatch(/if\s*\(\s*propProbe\s*\)\s*\{\s*bootMoorQueenPropProbe\(\);/);
    expect(mainSrc).toContain('q.get("sim") === "bind"');
    expect(mainSrc).toContain('q.get("mock") === "1"');
    expect(mainSrc).toContain("startAppWithBrowserModules(simBind ? { simSource: createSimBindSource() } : {})");
    expect(mainSrc).toContain("// M2-Normalstart: Titel -> Charakterwahl -> Run");
  });

  it("bootBellGolemPropProbe ist weiterhin aus bosses.ts exportiert (Verkabelungs-Ziel)", async () => {
    const bosses = await import("../src/render3d/bosses");
    expect(typeof (bosses as Record<string, unknown>).bootBellGolemPropProbe).toBe("function");
  });
});
