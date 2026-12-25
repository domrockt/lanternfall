/**
 * tests/render3d-glb-parallel-load.test.ts — Lane m11-render3d-glb-parallel-load (K3).
 *
 * Gepinnte Verträge des GLB-Lade-Pfads in src/render3d/propsGltf.ts (K2):
 *  - Dedup: je Rezept-URL genau EIN fetch (Inflight-Cache, auch über parallele
 *    Verbraucher hinweg),
 *  - Overlap: ALLE Ladungen starten sofort (startGlbLoads), der Build-Loop
 *    awaited nur geteilte Promises — Fetch+Parse überlappt statt zu serialisieren,
 *  - Fehlerverhalten: geschluckt (kein Wurf), aber GEZÄHLT (status.failedLoads),
 *    Positionen → Fallback (v1-Lektion: Requisiten verschwinden nie),
 *  - Determinismus: gleicher Stub ⇒ bitgleicher Status (keine Wanduhr, kein RNG).
 *
 * Methodik (Muster tests/render3d-props-bind.test.ts): Canvas-Stub statt DOM,
 * fetch-Stub statt Netz; Erfolgspfad über einen minimalen echten GLB-Buffer
 * (ein Dreieck-Mesh), den GLTFLoader.parseAsync wirklich parst. vi.resetModules
 * je Test = frischer glbCache (Modul-State) ohne Export-Hook im Produktionscode.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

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

/** Minimales GLB (ein Dreieck-Mesh, POSITION-Accessor) als ArrayBuffer. */
function buildGlbTriangle(): ArrayBuffer {
  const positions = [0, 0, 0, 1, 0, 0, 0, 1, 0]; // sizeY = 1
  const bin = new Uint8Array(new Float32Array(positions).buffer);
  const json = new TextEncoder().encode(
    JSON.stringify({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }],
      accessors: [{ componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.byteLength }],
      buffers: [{ byteLength: bin.byteLength }],
    }),
  );
  const pad4 = (n: number) => (n + 3) & ~3;
  const jsonPad = new Uint8Array(pad4(json.length) - json.length).fill(0x20);
  const binPad = new Uint8Array(pad4(bin.byteLength) - bin.byteLength).fill(0x00);
  const total = 12 + 8 + json.length + jsonPad.length + 8 + bin.byteLength + binPad.length;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // "glTF"
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, json.length + jsonPad.length, true);
  dv.setUint32(16, 0x4e4f534a, true); // "JSON"
  out.set(json, 20);
  out.set(jsonPad, 20 + json.length);
  const binHeader = 20 + json.length + jsonPad.length;
  dv.setUint32(binHeader, bin.byteLength + binPad.length, true);
  dv.setUint32(binHeader + 4, 0x004e4942, true); // "BIN"
  out.set(bin, binHeader + 8);
  out.set(binPad, binHeader + 8 + bin.byteLength);
  return out.buffer.slice(out.byteOffset, out.byteOffset + total);
}

/** Fetch-Stub, der je URL zählt; body = ArrayBuffer oder 404. */
type FetchLog = { calls: string[]; started: string[] };
function stubFetch(body: ArrayBuffer | null, log: FetchLog, gate?: Promise<void>): void {
  vi.stubGlobal(
    "fetch",
    ((url: string) => {
      log.started.push(url);
      if (gate) return gate.then(() => {
        log.calls.push(url);
        return body === null
          ? new Response("fehlt", { status: 404 })
          : new Response(body);
      });
      log.calls.push(url);
      return Promise.resolve(body === null ? new Response("fehlt", { status: 404 }) : new Response(body));
    }) as typeof fetch,
  );
}

const flush = async (n = 6) => { for (let i = 0; i < n; i++) await Promise.resolve(); };

describe("m11-render3d-glb-parallel-load: GLB-Lade-Pfad (K2/K3)", () => {
  it("Dedup + Inflight-Wiederverwendung: je Rezept-URL genau 1 fetch, auch bei parallelen Verbrauchern", async () => {
    vi.resetModules();
    const log: FetchLog = { calls: [], started: [] };
    stubFetch(buildGlbTriangle(), log);
    const { PropFieldGltf } = await import("../src/render3d/propsGltf");
    const a = new PropFieldGltf(48, 48);
    const b = new PropFieldGltf(48, 48); // zweiter Verbraucher LÄUFT PARALLEL
    const [sa, sb] = await Promise.all([a.ready, b.ready]);
    // Genau die 19 Rezept-URLs (13 Bindings + 8 Extras, Dedup: die 2 geroell-
    // Rezepte sind Binding UND Übergangs-Extra — Lane m11-render3d-geroell-
    // bindung K3; +2 Kleindeko-Extras — Lane m11-render3d-kleindeko-bind K2),
    // je URL genau 1 fetch — der Inflight-Cache teilt Fetch+Parse
    // über beide Verbraucher.
    const { propModelCandidates } = await import("../src/render3d/propTable");
    const recipes = [...new Set([
      ...Object.values((await import("../src/render3d/propsGltf")).PROP_GLB_BINDINGS).map((x) => x.recipe),
      ...(await import("../src/render3d/propsGltf")).PROP_GLB_EXTRAS.map((e) => e.name),
    ])];
    const expected = new Set(recipes.map((r) => propModelCandidates(r)[0].split("/").pop()!.replace(/\.glb$/, "")));
    const urls = log.calls.map((u) => u.split("/").pop()!.replace(/\.glb$/, ""));
    expect(new Set(urls)).toEqual(expected);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.length).toBe(expected.size);
    // Beide Verbraucher haben dieselben Assets gesehen (status identisch aufzählbar).
    expect(sa.loaded.length).toBe(sb.loaded.length);
    expect(sa.failedLoads).toBe(0);
    expect(sa.glbInstances).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it("Overlap: ALLE 19 loadGlb-Fetches starten sofort (vor dem ersten Parse-Abschluss)", async () => {
    vi.resetModules();
    const log: FetchLog = { calls: [], started: [] };
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    stubFetch(buildGlbTriangle(), log, gate);
    const { PropFieldGltf } = await import("../src/render3d/propsGltf");
    const field = new PropFieldGltf(48, 48);
    await flush();
    // Vorher: sequenzieller Verbrauch startete Fetch #2 erst NACH Parse #1
    // (K1-Befund ladezeit-v2 ~1,2 s summiert). Jetzt: alle 19 Fetches sind
    // bereits ANGESTARTET, bevor irgendein Parse abgeschlossen ist
    // (Re-Pin 2026-11-30: 15 → 17, geroell-Bindung K3; 17 → 19,
    // kleindeko-bind K2).
    const { propModelCandidates } = await import("../src/render3d/propTable");
    const { PROP_GLB_BINDINGS, PROP_GLB_EXTRAS } = await import("../src/render3d/propsGltf");
    const recipes = [...new Set([...Object.values(PROP_GLB_BINDINGS).map((x) => x.recipe), ...PROP_GLB_EXTRAS.map((e) => e.name)])];
    const maxCalls = recipes.reduce((n, r) => n + propModelCandidates(r).length, 0);
    expect(log.started.length).toBe(recipes.length);
    expect(log.calls.length).toBe(0); // keiner abgeschlossen (Gate zu)
    release();
    const status = await field.ready;
    expect(status.ready).toBe(true);
    expect(status.glbInstances).toBeGreaterThan(0);
    expect(status.failedLoads).toBe(0);
    vi.unstubAllGlobals();
  });

  it("Fehlerverhalten: 404 geschluckt aber GEZÄHLT (failedLoads == failed.length), Fallback übernimmt, kein Wurf", async () => {
    vi.resetModules();
    const log: FetchLog = { calls: [], started: [] };
    stubFetch(null, log);
    const { PropFieldGltf } = await import("../src/render3d/propsGltf");
    const field = new PropFieldGltf(48, 48);
    const status = await field.ready; // kein Throw trotz 19×404
    expect(status.failed.length).toBe(19);
    expect(status.failedLoads).toBe(19);
    expect(status.failedLoads).toBe(status.failed.length);
    expect(status.glbInstances).toBe(0);
    expect(status.fallbackInstances).toBeGreaterThan(0);
    expect(field.group.children.length).toBeGreaterThan(2); // Feld bleibt belegt (v1-Lektion)
    const { propModelCandidates: cands } = await import("../src/render3d/propTable");
    const recipes404 = [...new Set([...Object.values((await import("../src/render3d/propsGltf")).PROP_GLB_BINDINGS).map((x) => x.recipe), ...(await import("../src/render3d/propsGltf")).PROP_GLB_EXTRAS.map((e) => e.name)])];
    expect(log.calls.length).toBe(recipes404.reduce((n, r) => n + cands(r).length, 0));
    vi.unstubAllGlobals();
  });

  it("Determinismus: gleicher Fetch-Stub ⇒ bitgleicher Status (keine Wanduhr, kein RNG im Lade-Pfad)", async () => {
    const snap = async (): Promise<string> => {
      vi.resetModules();
      const log: FetchLog = { calls: [], started: [] };
      stubFetch(buildGlbTriangle(), log);
      const { PropFieldGltf } = await import("../src/render3d/propsGltf");
      const field = new PropFieldGltf(48, 48);
      const s = await field.ready;
      vi.unstubAllGlobals();
      return JSON.stringify({ loaded: s.loaded, failed: s.failed, failedLoads: s.failedLoads, fallback: s.fallback, glbInstances: s.glbInstances, fallbackInstances: s.fallbackInstances, budgetSkipped: s.budgetSkipped, instances: s.instances, samples: s.samples });
    };
    const a = await snap();
    const b = await snap();
    expect(a).toBe(b);
    expect(a).not.toContain("NaN");
    expect(a).not.toContain("undefined");
  });
});
