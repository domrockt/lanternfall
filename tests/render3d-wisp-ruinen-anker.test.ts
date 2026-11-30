/**
 * tests/render3d-wisp-ruinen-anker.test.ts — Lane m11-render3d-wisp-ruinen-anker.
 *
 * Pins auf die Ruinen-Anker-Bindung der WISP-Cluster (offener Punkt 1 der
 * Lane m11-render3d-wisp-form-details, dort AD-PASS 5/5 mit K4-Auflage):
 *
 *  - K1 (#23723): props.ts exportiert die sichtbaren Ruinen-Landmarks als
 *    reine Filterfunktion (rein lesend, total-geordnet, Streu-Requisiten
 *    wandern NICHT in die Anker-Quelle).
 *  - K2 (#23724): makeWisps bindet je sichtbarer Ruine genau einen Cluster
 *    (WISP_RUIN_AT_COUNT Irrlichter ≤ 1 m am Anker, Cluster-Zentrum ~ Anker);
 *    Blick- + Pilz-Cluster unveraendert (WISP_COUNT bleibt 150 exakt,
 *    wisp-form-Pins bleiben in tests/render3d-wisp-form.test.ts).
 *
 * DetailLayer braucht kein 2D-Canvas, aber der Modul-Graph zieht worldfield/
 * preview-Imports → document-Stub wie im wisp-form-Test.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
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

const dist2 = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

describe("wisp-ruinen-anker K1 (#23723): Anker-Quelle in props.ts (rein lesend)", () => {
  it("ruinLandmarks: nur Landmark-Typen, total-geordnet, Streu-Requisiten ausgeschlossen", async () => {
    const { placeProps, ruinLandmarks, RUIN_LANDMARK_TYPE_IDS } = await import("../src/worldgen/props");
    const { FIELD } = await import("../src/render3d/worldfield");
    const { RUINS_SET } = await import("../assets/world/ruins-set");
    const all = placeProps(FIELD, 1234, RUINS_SET);
    const anchors = ruinLandmarks(all);
    expect(anchors.length).toBeGreaterThan(0);
    for (const a of anchors) {
      expect(RUIN_LANDMARK_TYPE_IDS).toContain(a.typeId);
    }
    // Streu-Requisiten (Mauer/Zaun/Grab/Säule) sind keine Anker:
    expect(anchors.some((a) => ["ruin_wall", "ruin_fence", "ruin_grave", "ruin_column"].includes(a.typeId))).toBe(false);
    // Total-ordnung (x, y, typeId) → deterministische Reihenfolge:
    for (let i = 1; i < anchors.length; i++) {
      const p = anchors[i - 1];
      const q = anchors[i];
      expect(p.x < q.x || (p.x === q.x && (p.y < q.y || (p.y === q.y && p.typeId <= q.typeId)))).toBe(true);
    }
    // Rein lesend: die Eingabeliste bleibt unverändert (Snapshot-Vergleich).
    const snapshot = JSON.stringify(all);
    ruinLandmarks(all);
    expect(JSON.stringify(all)).toBe(snapshot);
  });

  it("Seed 1234: 4 sichtbare Ruinen-Landmarks (statue/well/stairs/fallen_arch, je 1 Instanz)", async () => {
    const { placeProps, ruinLandmarks } = await import("../src/worldgen/props");
    const { FIELD } = await import("../src/render3d/worldfield");
    const { RUINS_SET } = await import("../assets/world/ruins-set");
    const anchors = ruinLandmarks(placeProps(FIELD, 1234, RUINS_SET));
    expect(anchors.map((a) => a.typeId).sort()).toEqual([
      "ruin_fallen_arch",
      "ruin_stairs",
      "ruin_statue",
      "ruin_well",
    ]);
  });
});

describe("wisp-ruinen-anker K2 (#23724): je sichtbarer Ruine genau ein Cluster", () => {
  it("wispRuinAnchors: 4 Anker, deterministisch, deckungsgleich mit der props.ts-Quelle", async () => {
    const { wispRuinAnchors } = await import("../src/render3d/details");
    const { placeProps, ruinLandmarks } = await import("../src/worldgen/props");
    const { FIELD } = await import("../src/render3d/worldfield");
    const { RUINS_SET } = await import("../assets/world/ruins-set");
    const a = wispRuinAnchors();
    const b = wispRuinAnchors();
    expect(a).toEqual(b);
    expect(a).toEqual(ruinLandmarks(placeProps(FIELD, 1234, RUINS_SET)));
  });

  it("Jede sichtbare Ruine trägt genau WISP_RUIN_AT_COUNT Irrlichter ≤ 1 m; Cluster-Zentrum ~ Anker", async () => {
    const { makeWisps, wispRuinAnchors, WISP_RUIN_AT_COUNT } = await import("../src/render3d/details");
    const wisps = makeWisps();
    expect(wisps.length).toBe(150); // WISP_COUNT-Pin unangetastet
    const anchors = wispRuinAnchors();
    expect(anchors.length).toBe(4);
    for (const an of anchors) {
      const bound = wisps.filter((w) => dist2(w, an) <= 1); // ≤ 1 m
      expect(bound.length).toBe(WISP_RUIN_AT_COUNT);
      // Cluster-Zentrum (Mittel der gebundenen Irrlichter) liegt ~ am Anker:
      const cx = bound.reduce((s, w) => s + w.x, 0) / bound.length;
      const cy = bound.reduce((s, w) => s + w.y, 0) / bound.length;
      expect(Math.sqrt(dist2({ x: cx, y: cy }, an))).toBeLessThan(0.5);
    }
  });

  it("Determinismus bitgleich: zwei makeWisps()-Läufe identisch (inkl. Ruinen-Anteil)", async () => {
    const { makeWisps } = await import("../src/render3d/details");
    const a = makeWisps();
    const b = makeWisps();
    expect(a.length).toBe(b.length);
    for (let i = 0; i < a.length; i++) {
      expect(a[i].x).toBe(b[i].x);
      expect(a[i].y).toBe(b[i].y);
      expect(a[i].scale).toBe(b[i].scale);
    }
  });
});
