// Lane m11-render3d-ladezeit-v2 (K3): gepinnter Test für den Lade-Pfad-Hebel
// in src/render3d/main.ts — GLB-Parallel-Vorwärmen.
//
// Vertrag (K3-Briefing): Reihenfolge/Parallelität deterministisch, Fortschritts-
// Werte monoton 0..1, keine doppelten Loads. Rein testbar (kein three/WebGL —
// main.ts bleibt im Node-Environment side-effect-frei, siehe Header dort).
import { beforeAll, describe, expect, it, vi } from "vitest";

// Canvas-Stub statt DOM (Muster tests/render3d-props-bind.test.ts): die
// Import-Kette von src/render3d/main.ts (three/worldfield/propsGltf) braucht
// im Node-Environment ein canvas.createElement-Stub.
beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
  });
});

type LadezeitModule = typeof import("../src/render3d/main");
let m: LadezeitModule;
let PG: typeof import("../src/render3d/propsGltf");
beforeAll(async () => {
  m = await import("../src/render3d/main");
  PG = await import("../src/render3d/propsGltf");
});

describe("ladezeit-v2: GLB-Parallel-Vorwärmen (Lade-Pfad-Hebel)", () => {
  it("propGlbPreloadUrls: dedupliziert, sortiert, genau Bindings+Extras, stabile Reihenfolge", () => {
    const { propGlbPreloadUrls } = m;
    const { PROP_GLB_BINDINGS, PROP_GLB_EXTRAS } = PG;
    const urls = propGlbPreloadUrls(PROP_GLB_BINDINGS, PROP_GLB_EXTRAS);
    // Keine Doppel-Loads: URL-Liste ist duplikatfrei.
    expect(new Set(urls).size).toBe(urls.length);
    // Deterministisch: sortiert.
    expect([...urls].sort()).toEqual(urls);
    // Vollständig: jedes Bindings-Rezept und jedes Extra ist vertreten —
    // genau die Menge, die PropFieldGltf lädt (Vorher-Messung: 15 GLBs).
    const expected = new Set<string>();
    for (const key of Object.keys(PROP_GLB_BINDINGS)) expected.add(PROP_GLB_BINDINGS[key].recipe);
    for (const extra of PROP_GLB_EXTRAS) expected.add(extra.name);
    expect(new Set(urls.map((u) => u.split("/").pop() ?? u).map((f) => f.replace(/\.glb$/, ""))))
      .toEqual(expected);
    expect(urls.every((u) => u.endsWith(".glb"))).toBe(true);
    // Regression-Warnung: Vorher-Messung (K1) hatte genau 15 GLBs — eine
    // neue/entfallene Binding soll auffallen, bevor die Ladezeit driftet.
    // Re-Pin 2026-11-30 (Lane m11-render3d-geroell-bindung K3): 17 = 13
    // Bindings-Rezepte (+2 geroell) + 6 Extras (+2 geroell-Übergangs-Extras),
    // Dedup überlappt um die 2 geroell-Rezepte (Binding + Extra teilen sich
    // dieselbe GLB-URL).
    // Re-Pin 2026-11-30 (Lane m11-render3d-kleindeko-bind K2, Grafik-Todo
    // 1.16): 19 = 17 + 2 Kleindeko-Extras (moor-totholzast/moor-wurzel,
    // Bindings-Menge unverändert).
    expect(urls.length).toBe(19);
    // Dedup-Vertrag auch bei doppelten Rezeptnamen (synthetischer Fall).
    expect(propGlbPreloadUrls({ a: { recipe: "x" }, b: { recipe: "x" } }, [], "/v2")).toEqual(["/v2/x.glb"]);
    // Stabile Reihenfolge über Aufrufe (kein Würfeln, kein Map-Order-Drift).
    expect(propGlbPreloadUrls(PROP_GLB_BINDINGS, PROP_GLB_EXTRAS)).toEqual(urls);
  });

  it("planPreloadBatches: fixe Batch-Größe, reihenfolgeerhaltend, alles kommt genau einmal vor", () => {
    const { planPreloadBatches } = m;
    const urls = ["a", "b", "c", "d", "e", "f", "g"];
    expect(planPreloadBatches(urls, 3)).toEqual([["a", "b", "c"], ["d", "e", "f"], ["g"]]);
    expect(planPreloadBatches(urls, 1)).toEqual(urls.map((u) => [u]));
    // Degenerierte Parallelität (0/negativ) bleibt definiert: Batchgröße min 1.
    expect(planPreloadBatches(["x", "y"], 0)).toEqual([["x"], ["y"]]);
    // Konkatenation ist bitgleich zur Eingabe — keine Doppel/Verluste.
    const flat = planPreloadBatches(urls, 4).flat();
    expect(flat).toEqual(urls);
  });

  it("preloadProgress: monotone Werte 0..1 über den ganzen Verlauf (inkl. Degenerate)", () => {
    const { preloadProgress } = m;
    expect(preloadProgress(0, 15)).toBe(0);
    expect(preloadProgress(15, 15)).toBe(1);
    expect(preloadProgress(20, 15)).toBe(1); // clamp oben
    expect(preloadProgress(3, 0)).toBe(1); // nichts zu tun → fertig
    let last = -1;
    for (let done = 0; done <= 15; done++) {
      const p = preloadProgress(done, 15);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
      expect(p).toBeGreaterThanOrEqual(last); // monotone Konstruktion
      last = p;
    }
  });

  it("runPreload: kein doppelter Load, deterministische Batch-Parallelität, monotoner Fortschritt", async () => {
    const { runPreload, propGlbPreloadUrls, PROP_GLB_PRELOAD_CONCURRENCY } = m;
    const { PROP_GLB_BINDINGS, PROP_GLB_EXTRAS } = PG;
    const urls = propGlbPreloadUrls(PROP_GLB_BINDINGS, PROP_GLB_EXTRAS);
    const calls: string[] = [];
    const inflight: number[] = [];
    let maxInflight = 0;
    const fetchImpl = vi.fn(async (url: string) => {
      calls.push(url);
      inflight.push(1);
      maxInflight = Math.max(maxInflight, inflight.length);
      // asyncer Schritt, damit echte Parallelität im Batch entsteht
      await Promise.resolve();
      inflight.pop();
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) } as unknown as Response;
    });
    const progress: number[] = [];
    const result = await runPreload(urls, fetchImpl, (p) => progress.push(p), 4);
    // Keine doppelten Loads: jede URL genau 1× gefetcht.
    expect(calls.length).toBe(urls.length);
    expect(new Set(calls).size).toBe(urls.length);
    // Parallelität: Batchgröße wird deterministisch ausgereizt (alle 4 pushes
    // erfolgen vor dem ersten pop) UND nicht überschritten.
    expect(maxInflight).toBe(4);
    expect(PROP_GLB_PRELOAD_CONCURRENCY).toBeGreaterThan(1); // Fix nutzt echte Parallelität
    // Fortschritt: Start 0, Ende 1, dazwischen streng monotone Folge.
    expect(progress[0]).toBe(0);
    expect(progress[progress.length - 1]).toBe(1);
    for (let i = 1; i < progress.length; i++) expect(progress[i]).toBeGreaterThanOrEqual(progress[i - 1]);
    // Batch-Reihenfolge: Batch 1 (erste 4) ist KOMPLETT vor Batch 2 (nächste 4)
    // gefetcht — deterministische Abarbeitung, kein Überlappen der Batches.
    const idx = (u: string) => calls.indexOf(u);
    expect(Math.max(...urls.slice(0, 4).map(idx))).toBeLessThan(Math.min(...urls.slice(4, 8).map(idx)));
    // Diagnostik: alles geladen, nichts gescheitert.
    expect(result).toEqual({ loaded: urls.length, failed: 0 });
  });

  it("runPreload: Fehler werden geschluckt (Vorwärmen crasht den Entry nie) und zählen als failed", async () => {
    const { runPreload } = m;
    const urls = ["u1", "u2", "u3"];
    let n = 0;
    const fetchImpl = vi.fn(async () => {
      n++;
      if (n === 2) throw new Error("netz weg");
      return { ok: false, status: 404 } as unknown as Response;
    });
    const result = await runPreload(urls, fetchImpl, undefined, 2);
    expect(fetchImpl).toHaveBeenCalledTimes(3); // auch nach Fehler läuft der Batch weiter
    expect(result).toEqual({ loaded: 0, failed: 3 });
  });
});
