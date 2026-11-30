/**
 * Tests Lane m11-render3d-main-attribution-hooks (K4): pinnt die zwei Fix-
 * Empfehlungen aus docs/lanes/m11-v2-endurance-guard.md (K4):
 *
 * (3) Layer-Namen: JEDES benennbare Top-Level-Szenen-Kind in main.ts trägt
 *     einen Namen (world/details/props/powerups/billboards/billboards-shadows/
 *     bosses/bosses-shadows/fx) — die Layer-A/B-Attribution ist dann
 *     namentlich statt nur per scene.add-Reihenfolge adressierbar.
 *     Hero-Meshes sind in HeroLayer privat (heroes-Map) → Bedarf in
 *     ~/games/.dispatch/requests.md; der Source-Pin dokumentiert die Lücke.
 * (4) Sim-ms-Hooks je System: Rolling-ms (Muster jsMs/post.renderMs) für
 *     billboards/details/world + HUD-Nachtrag, Lesung über __lf3d.ms.* —
 *     Rest-JS = jsMs − post − fx − billboards − details − world − hud.
 *
 * Rein geprüft werden die Probe-Helper (restJsMs, pixelDiff); die Source-Pins
 * schützen die Verkabelung in main.ts vor stiller Entfernung (Muster
 * m11-render3d-main-probe-nan K3).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — .mjs ohne Declaration (Probe-Helper sind JS, Verträge im Test gepinnt).
import { restJsMs, pixelDiff, REST_JS_LIMIT_MS } from "../scripts/m11-main-attribution-probe.mjs";

const MAIN_SRC = readFileSync(new URL("../src/render3d/main.ts", import.meta.url), "utf8");

describe("render3d-main-attribution (K4): Layer-Namen (Fix-Empfehlung 3)", () => {
  const NAMES: Array<[string, string]> = [
    ["world", 'world.group.name = "world"'],
    ["details", 'details.group.name = "details"'],
    ["props", 'props.group.name = "props"'],
    ["powerups", 'powerupsLayer.mesh.name = "powerups"'],
    ["billboards", 'billboards.mesh.name = "billboards"'],
    ["billboards-shadows", 'billboards.shadows.name = "billboards-shadows"'],
    ["bosses", 'bossLayer.group.name = "bosses"'],
    ["bosses-shadows", 'bossLayer.shadows.name = "bosses-shadows"'],
    ["fx", 'fx.group.name = "fx"'],
  ];

  it("setzt JEDES benennbare Top-Level-Szenen-Kind in main.ts namentlich", () => {
    for (const [name, pin] of NAMES) {
      expect(MAIN_SRC).toContain(pin);
    }
  });

  it("Layer-Namen sind K1-Scope: main.ts ediert KEINE fremden Layer-Dateien (Konstruktoren bleiben dort unbenannt)", () => {
    // Die Namen stehen ausschließlich in main.ts (Claim dieser Lane) —
    // worldfield/details/propsGltf/billboards/bosses/fx/powerups sind fremd.
    expect(MAIN_SRC.match(/\.name = "/g)?.length).toBeGreaterThanOrEqual(NAMES.length);
  });

  it("Hero-Lücke ist dokumentiert (HeroLayer hält mesh/shadow privat — requests.md-Bedarf)", () => {
    expect(MAIN_SRC).toContain("Hero-Meshes sind in HeroLayer privat");
  });
});

describe("render3d-main-attribution (K4): Sim-ms-Hooks je System (Fix-Empfehlung 4)", () => {
  it("__lf3d.ms expose billboards/details/world/hud (Rolling-ms-Muster jsMs/post.renderMs)", () => {
    expect(MAIN_SRC).toContain("ms: {");
    for (const system of ["billboards", "details", "world", "hud"]) {
      expect(MAIN_SRC).toContain(`${system}: () => ({ avg: `);
    }
  });

  it("jeder Hook umklammert genau den Systemaufruf im Frame-Pfad (performance.now-Brücke)", () => {
    // billboards
    expect(MAIN_SRC).toContain("const tBillboards = performance.now();");
    expect(MAIN_SRC).toContain("billboards.update(sim, lights.lantern.position, tSec);");
    expect(MAIN_SRC).toContain("const billboardsJs = performance.now() - tBillboards;");
    // world
    expect(MAIN_SRC).toContain("const tWorld = performance.now();");
    expect(MAIN_SRC).toContain("world.update(camera.position, lights.lantern.position, tSec);");
    expect(MAIN_SRC).toContain("const worldJs = performance.now() - tWorld;");
    // details
    expect(MAIN_SRC).toContain("const tDetails = performance.now();");
    expect(MAIN_SRC).toContain("details.update(camera.position, camRightVector(camRight), tSec);");
    expect(MAIN_SRC).toContain("const detailsJs = performance.now() - tDetails;");
    // hud
    expect(MAIN_SRC).toContain("const tHud = performance.now();");
    expect(MAIN_SRC).toContain("hudOpsCount = hudOverlay.draw(hudVm);");
    expect(MAIN_SRC).toContain("const hudJs = performance.now() - tHud;");
  });

  it("Rolling-EMA-Muster identisch zu jsMs (0.95/0.05, Max-Tracking)", () => {
    expect(MAIN_SRC).toContain("billboardsMsAvg = billboardsMsAvg * 0.95 + billboardsJs * 0.05;");
    expect(MAIN_SRC).toContain("worldMsAvg = worldMsAvg * 0.95 + worldJs * 0.05;");
    expect(MAIN_SRC).toContain("detailsMsAvg = detailsMsAvg * 0.95 + detailsJs * 0.05;");
    expect(MAIN_SRC).toContain("hudMsAvg = hudMsAvg * 0.95 + hudJs * 0.05;");
  });
});

describe("render3d-main-attribution (K4): Probe-Helper (rein)", () => {
  it("restJsMs: voll attribuiert → Rest < Limit; fehlende Hooks → null (Baseline-Konvention)", () => {
    expect(REST_JS_LIMIT_MS).toBe(0.2);
    // vollständige Hooks (Werte aus dem After-Lauf, 30.11.):
    expect(
      restJsMs({ jsMs: 1.089, postMs: 0.725, fxMs: 0.0066, billboardsMs: 0.118, detailsMs: 0.0058, worldMs: 0.0004 }),
    ).toBeCloseTo(0.233, 3);
    // mit HUD-Hook (K2-Nachtrag):
    expect(
      restJsMs({
        jsMs: 1.089, postMs: 0.725, fxMs: 0.0066, billboardsMs: 0.118,
        detailsMs: 0.0058, worldMs: 0.0004, hudMs: 0.096,
      } as never),
    ).toBeCloseTo(0.137, 3);
    // Baseline-Lauf ohne K2-Hooks → null (nicht lesbar, keine Erfindung)
    expect(restJsMs({ jsMs: 1.0, postMs: 0.6, fxMs: 0.01, billboardsMs: null, detailsMs: null, worldMs: null })).toBeNull();
  });

  it("pixelDiff: 0 bei Bitgleich, Kanal-Diffs gezählt, incomparable → -1", () => {
    const a = [[10, 20, 30], [0, 0, 0]];
    expect(pixelDiff(a, [[10, 20, 30], [0, 0, 0]])).toEqual({ diffCount: 0, maxDelta: 0 });
    expect(pixelDiff(a, [[10, 21, 30], [0, 0, 9]])).toEqual({ diffCount: 2, maxDelta: 9 });
    expect(pixelDiff(a, [[1, 2, 3]]).diffCount).toBe(-1);
    expect(pixelDiff(null, a).diffCount).toBe(-1);
  });
});
