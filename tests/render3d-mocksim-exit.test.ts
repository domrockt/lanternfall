/**
 * K3 m11-render3d-mocksim-exit: Test-Pins gegen stille Mock-Nutzung.
 *
 * Die echte Sim-Kette (SimBindSource, ?sim=bind) ist die Quelle des
 * 3D-Renderers. Der Mock (src/render3d/mockSim.ts) darf nicht mehr still als
 * Rückfallquelle dienen. Diese Pins verhindern, dass neue stille Mock-Pfade
 * einschleichen:
 *
 * 1. KEIN Default-Export: Mock-Erzeugung nur über benannte, explizite Exports
 *    (Debug-API `debugCreateMockSource`).
 * 2. Deprecation-Marker + Debug-Parität: `createMockSource` ist als
 *    @deprecated markiert und warnt; `debugCreateMockSource()` erzeugt mit
 *    gleichem Seed eine bitgleiche Mock-Welt (Messwerte vergleichbar).
 * 3. Import-Scan (K1 m11-render3d-mocksim-entry-fallback): Der deprecated
 *    Mock-Pfad createMockSource wird in src/ NIRGENDWO mehr erzeugt
 *    (Whitelist GELEERT — der belegte main.ts-Restpfad ist Geschichte).
 *    debugCreateMockSource nur in main.ts, genau EINE Stelle, hinter
 *    ausdrücklichem ?mock=1; Start ohne Quelle wird verweigert. Jeder neue
 *    Konsument fällt durch. src/render3d/simSource.ts (echte Sim-Kette)
 *    hängt nur per `import type` an mockSim — keine Runtime-Abhängigkeit
 *    vom Mock.
 * 4. Toter Code bleibt tot: die in K2 entfernten Exports (MOCK_PROP_COUNT,
 *    MOCK_ENEMY_TYPES) kommen nicht zurück.
 * 5. SimBindSource-Pfad unberührt: kind=sim, REAL-Label, Tick läuft — der
 *    echte Pfad ist vom K2-Schnitt verletzt frei.
 */
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  createMockSource,
  debugCreateMockSource,
  MOCK_ENEMY_COUNT,
  MOCK_SEED,
  type SimSource,
} from "../src/render3d/mockSim";
import { createSimBindSource } from "../src/render3d/simSource";

// @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
const render3dFiles = import.meta.glob("../src/render3d/*.ts", {
  query: "?raw",
  eager: true,
  import: "default",
}) as Record<string, string>;

const mockSimSrc = render3dFiles["../src/render3d/mockSim.ts"];
const mainSrc = render3dFiles["../src/render3d/main.ts"];
const simSourceSrc = render3dFiles["../src/render3d/simSource.ts"];

describe("Pin 1+2: Mock ist Debug-only (kein stiller Default-Pfad)", () => {
  it("mockSim.ts hat KEINEN Default-Export (Mock nie still erreichbar)", () => {
    expect(mockSimSrc).toBeDefined();
    expect(mockSimSrc).not.toMatch(/export\s+default\s/);
  });

  it("createMockSource ist @deprecated und nennt den Debug-Export", () => {
    expect(mockSimSrc).toContain("@deprecated");
    expect(mockSimSrc).toContain("debugCreateMockSource");
    expect(mockSimSrc).toMatch(/still/i);
    // Sanfte Sperre: Einmal-Warnung statt Crash (main.ts-Fallback ist belegt)
    expect(mockSimSrc).toContain("console.warn");
  });

  it("Deprecation-Warnung feuert beim deprecated Pfad", async () => {
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const m = await import("../src/render3d/mockSim");
    m.createMockSource();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("deprecated");
    warn.mockRestore();
  });

  it("Debug-Parität: debugCreateMockSource === createMockSource bei gleichem Seed (bitgleich)", () => {
    const dbg = debugCreateMockSource();
    const old = createMockSource();
    expect(dbg.kind).toBe("mock");
    expect(old.kind).toBe("mock");
    expect(dbg.label).toBe(old.label);
    expect(dbg.view.count).toBe(old.view.count);
    expect(dbg.view.count).toBe(MOCK_ENEMY_COUNT);
    const equalArr = (a: Float32Array | Uint8Array, b: Float32Array | Uint8Array) => {
      expect(a.length).toBe(b.length);
      for (let i = 0; i < a.length; i++) expect(a[i]).toBe(b[i]);
    };
    equalArr(dbg.view.x, old.view.x);
    equalArr(dbg.view.z, old.view.z);
    equalArr(dbg.view.vx, old.view.vx);
    equalArr(dbg.view.vz, old.view.vz);
    equalArr(dbg.view.type, old.view.type);
    // Beide erfüllen denselben SimSource-Vertrag
    expectTypeOf(dbg).toExtend<SimSource>();
    dbg.advance(1 / 60);
    expect(dbg.animTime()).toBeGreaterThan(0);
    expect(MOCK_SEED).toBe(1337);
  });
});

describe("Pin 3: Import-Scan — kein stiller Mock-Konsument (K1 mocksim-entry-fallback)", () => {
  const DEPRECATED_CALL = /(?<!debug)createMockSource\s*\(/;

  it("deprecated createMockSource wird in src/render3d NIRGENDWO mehr erzeugt (Whitelist geleert)", () => {
    const deprecatedUsers = Object.entries(render3dFiles)
      .filter(([path, src]) => path !== "../src/render3d/mockSim.ts" && DEPRECATED_CALL.test(src))
      .map(([path]) => path);
    expect(deprecatedUsers).toEqual([]);
  });

  it("main.ts nutzt nur die Debug-Quelle: genau EINE Stelle, hinter ?mock=1, Start ohne Quelle verweigert", () => {
    const uses = mainSrc.match(/debugCreateMockSource\s*\(/g) ?? [];
    expect(uses.length).toBe(1);
    expect(mainSrc).toContain("injected ?? debugCreateMockSource()");
    expect(mainSrc).toContain('q.get("mock") === "1"');
    expect(mainSrc).toContain("Entry verweigert den Start");
    expect(mainSrc).not.toContain("injected ?? createMockSource()");
  });

  it("simSource.ts (echte Sim-Kette) hängt nur per import type an mockSim", () => {
    expect(simSourceSrc).toContain('import type { SimSource } from "./mockSim"');
    // keine Runtime-Importzeile aus mockSim (nur `import type` erlaubt)
    const runtimeImport = simSourceSrc.match(/^import\s+(?!type\b)[^;'"]*from\s+["']\.\/mockSim["']/m);
    expect(runtimeImport).toBeNull();
  });
});

describe("Pin 4+5: toter Code bleibt tot, SimBindSource-Pfad unberührt", () => {
  it("K2-Entsorgungen kommen nicht zurück", async () => {
    const m = await import("../src/render3d/mockSim");
    expect((m as Record<string, unknown>).MOCK_PROP_COUNT).toBeUndefined();
    expect((m as Record<string, unknown>).MOCK_ENEMY_TYPES).toBeUndefined();
    expect(mockSimSrc).not.toContain("MOCK_PROP_COUNT");
    expect(mockSimSrc).not.toContain("MOCK_ENEMY_TYPES");
  });

  it("SimBindSource: kind=sim, REAL-Label, Tick läuft — K2-Schnitt hat den echten Pfad nicht berührt", () => {
    const src = createSimBindSource();
    expect(src.kind).toBe("sim");
    expect(src.label).toContain("REAL");
    src.stepTick();
    src.stepTick();
    expect(src.simView.tick).toBe(2);
    expect(src.enemyCount?.() ?? 0).toBeGreaterThanOrEqual(0);
  });

  it("mockSim.ts importiert nie three/phaser (Renderer-Freiheit bleibt)", () => {
    expect(mockSimSrc).not.toMatch(/from\s+["'](three|phaser)["']/);
  });
});
