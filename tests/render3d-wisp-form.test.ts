/**
 * tests/render3d-wisp-form.test.ts — Lane m11-render3d-wisp-form-details.
 *
 * Pins auf die WISP-Formqualität in src/render3d/details.ts (nur WISP-Pfad):
 *
 *  - K2 (#23350): dediziertes rundes WISP-Sprite (makeWispSprite) statt des
 *    geteilten GLOW-Sprites — runder flächiger Kern, Alpha fällt VOR der
 *    Zellkante auf 0 (rim-clean, kein Quad-Rim), radiales (nicht quadratisches)
 *    Profil; WISP_VERT mappt das Ein-Sprite-Textur direkt (kein Atlas-Index).
 *  - K3 (#23351): Dither-Band (a ∈ [0.50; 0.75)) als schmales Übergangsband
 *    (1–2 Bildpixel an Mess-Distanz) — Stufen-Dither-Semantik erhalten
 *    (Shader-Zeilen/Konstanten bleiben wie im tuerkis-dichte-Test gepinnt).
 *  - K4 (#23352): 2–4 welt-feste, deterministische Cluster an Props/Pilzen.
 *
 * DetailLayer braucht kein 2D-Canvas, aber der Modul-Graph zieht worldfield/
 * preview-Imports → document-Stub wie im akzente-Test.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync } from "node:fs";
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

describe("wisp-form K2 (#23350): rundes Kern-Sprite, rim-clean, nur WISP-Pfad", () => {
  it("makeWispSprite: flächiger runder Kern (a 255), schmales Band (a 165 ∈ [0.5;0.75)), Halo < 0.5", async () => {
    const { makeWispSprite, WISP_CORE_R, WISP_BAND_R } = await import("../src/render3d/details");
    const s = makeWispSprite();
    expect(s.width).toBe(s.height);
    const a = (x: number, y: number) => s.data[(y * s.width + x) * 4 + 3];
    const c = Math.round(s.width / 2); // ganzzahliger Pixel-Index (Zentrum-Nähe)
    expect(a(c, c)).toBe(255); // Kern-Mitte flächig (r ≈ 0.7 Texel)
    expect(a(c + Math.round(WISP_CORE_R * 0.6), c + Math.round(WISP_CORE_R * 0.6))).toBe(255); // diagonal im Kern → rund
    expect(a(c + WISP_CORE_R + 1, c)).toBe(165); // Band-Stufe (schmal)
    expect(a(c + WISP_BAND_R + 4, c)).toBeLessThan(128); // Halo unter 0.5 (kein Dither)
  });

  it("radiales Profil (kein quadratisches Band): Diagonale außerhalb liest Halo, nicht Band", async () => {
    const { makeWispSprite, WISP_BAND_R } = await import("../src/render3d/details");
    const s = makeWispSprite();
    const a = (x: number, y: number) => s.data[(y * s.width + x) * 4 + 3];
    const c = Math.round(s.width / 2);
    const d = Math.round(WISP_BAND_R * 0.8);
    const rDiag = Math.hypot(d, d);
    expect(rDiag).toBeGreaterThan(WISP_BAND_R); // Diagonale liegt außerhalb des Bands
    expect(a(c + d, c + d)).toBeLessThan(128); // → Halo, nicht Band-Stufe
  });

  it("rim-clean: Alpha am Quad-Rand (Zellkante) ist 0 — kein Quad-Rim mehr", async () => {
    const { makeWispSprite, WISP_HALO_R } = await import("../src/render3d/details");
    const s = makeWispSprite();
    const a = (x: number, y: number) => s.data[(y * s.width + x) * 4 + 3];
    const c = Math.round(s.width / 2);
    expect(a(0, c)).toBe(0); // linker Rand
    expect(a(s.width - 1, c)).toBe(0); // rechter Rand
    expect(a(c, 0)).toBe(0); // oberer Rand
    expect(a(s.width - 1, 0)).toBe(0); // Ecke
    expect(WISP_HALO_R).toBeLessThan(s.width / 2); // Sprite endet VOR der Kante
  });

  it("WISP_VERT nutzt die Ein-Sprite-Textur direkt (kein Atlas-Index mehr)", async () => {
    const { WISP_VERT } = await import("../src/render3d/details");
    expect(WISP_VERT).toContain("vUv = vec2(position.x + 0.5, 1.0 - uv.y);");
    expect(WISP_VERT).not.toContain("SPRITE_COUNT");
  });

  it("Nur der WISP-Pfad: GLOW-/DETAIL-Shader und der geteilte Atlas bleiben unangetastet", async () => {
    const src = readFileSync("src/render3d/details.ts", "utf8");
    // Glühwürmchen weiter über den geteilten Atlas (SPRITE_GLOW-Index-Formel):
    expect(src).toContain("vUv = vec2((iMeta.y + position.x + 0.5) /");
    // WISP-Mesh baut sein eigenes Texture aus makeWispSprite:
    expect(src).toContain("makeWispSprite()");
    expect(src).toContain("buildGlowMesh(buildWispData(wisps), wispTex");
  });
});

describe("wisp-form K3 (#23351): Dither-Band als 1–2-px-Übergangsband", () => {
  it("Band schmal: WISP_BAND_R ≤ WISP_CORE_R + 4 (≈ 1–2 Bildpixel an Mess-Distanz), Stufen erhalten", async () => {
    const { WISP_CORE_R, WISP_BAND_R, wispSpriteAlpha } = await import("../src/render3d/details");
    expect(WISP_BAND_R).toBeLessThanOrEqual(WISP_CORE_R + 4);
    expect(wispSpriteAlpha(WISP_CORE_R + 1)).toBe(165); // Band-Stufe im Dither-Fenster [0.5; 0.75)
    expect(wispSpriteAlpha(WISP_BAND_R + 1)).toBeLessThan(128); // danach Halo (kein Dither)
  });

  it("Semantik erhalten: Shader-Zeilen + Konstanten der tuerkis-dichte-Pins unverändert", async () => {
    const { WISP_FRAG, WISP_CORE_ALPHA, WISP_BAND_ALPHA } = await import("../src/render3d/details");
    expect(WISP_CORE_ALPHA).toBe(0.75);
    expect(WISP_BAND_ALPHA).toBe(0.5);
    expect(WISP_FRAG).toContain("float core = step(0.75, c.a);");
    expect(WISP_FRAG).toContain("float band = step(0.50, c.a) - core;");
    expect(WISP_FRAG).toContain("float edge = max(core, max(1.0 - band, step(dith, c.a)));");
  });
});

describe("wisp-form K4 (#23352): 2–4 welt-feste Cluster an Props/Pilzen", () => {
  const dist2 = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

  it("Cluster-Anker: 1 Blick-Cluster + 3 Pilz-Anker (gesamt 4 ≤ 4, Mindest-Abstand, deterministisch)", async () => {
    const { makeWisps, WISP_MUSH_CLUSTERS, WISP_MUSH_MIN_DIST } = await import("../src/render3d/details");
    expect(WISP_MUSH_CLUSTERS).toBeGreaterThanOrEqual(1); // mit Blick-Cluster → 2–4
    expect(WISP_MUSH_CLUSTERS + 1).toBeLessThanOrEqual(4);
    const a = makeWisps();
    const b = makeWisps();
    expect(a.length).toBe(b.length); // Determinismus (bitgleich geprüft im dichte-Test)
    for (let i = 0; i < a.length; i++) {
      expect(a[i].x).toBe(b[i].x);
      expect(a[i].y).toBe(b[i].y);
    }
    expect(WISP_MUSH_MIN_DIST).toBeGreaterThanOrEqual(10); // Cluster trennen
  });

  it("Jeder Pilz-Anker trägt einen Cluster: ≥ 8 Irrlichter im 9-m-Umfeld jedes Ankers", async () => {
    const { makeWisps, wispMushAnchors, WISP_MUSH_CLUSTERS, WISP_CLUSTER_WATER_R } =
      await import("../src/render3d/details");
    const { MOOR_DETAILS, placeDetails } = await import("../assets/world/detail-set");
    const { FIELD, hashR } = await import("../src/render3d/worldfield");
    const { CELL_WATER, CHUNK_SIZE } = await import("../src/worldgen/terrain");
    // Wasser-Pool wie im makeWisps-Scan (~35 % der Wasserzellen, deterministisch):
    const water: Array<{ x: number; y: number }> = [];
    for (const c of FIELD) {
      for (let y = 0; y < CHUNK_SIZE; y++) {
        for (let x = 0; x < CHUNK_SIZE; x++) {
          if (c.mask[y * CHUNK_SIZE + x] !== CELL_WATER) continue;
          if (hashR(x, y, 4444) >= 0.35) continue;
          water.push({ x: c.cx * CHUNK_SIZE + x + 0.2 + 0.6 * hashR(x, y, 4242), y: c.cy * CHUNK_SIZE + y + 0.2 + 0.6 * hashR(x, y, 4343) });
        }
      }
    }
    const mush = placeDetails(FIELD, 1234, MOOR_DETAILS).filter(
      (d: { recipeId: string }) => d.recipeId === "detail_mushlight",
    );
    const anchors = wispMushAnchors(water as never, mush as never);
    expect(anchors.length).toBe(WISP_MUSH_CLUSTERS);
    const wisps = makeWisps();
    const r = WISP_CLUSTER_WATER_R + 1;
    for (const an of anchors) {
      const inCluster = wisps.filter((w) => dist2(w, an) <= r * r).length;
      expect(inCluster).toBeGreaterThanOrEqual(8);
    }
  });

  it("Kein Teppich mehr: ≥ 60 % der Irrlichter liegen im Umfeld der Cluster (Blick-Wasser-Cluster + Pilz-Anker)", async () => {
    const { makeWisps, wispMushAnchors, WISP_VIEW_CENTER_X, WISP_VIEW_CENTER_Z } =
      await import("../src/render3d/details");
    const { MOOR_DETAILS, placeDetails } = await import("../assets/world/detail-set");
    const { FIELD, hashR } = await import("../src/render3d/worldfield");
    const { CELL_WATER, CHUNK_SIZE } = await import("../src/worldgen/terrain");
    // Wasser-Pool wie im makeWisps-Scan; Blick-Cluster = Centroid der 52
    // blick-nächsten Wasserzellen (nWater·ANCHOR_NEAR_SHARE).
    const water: Array<{ x: number; y: number }> = [];
    for (const c of FIELD) {
      for (let y = 0; y < CHUNK_SIZE; y++) {
        for (let x = 0; x < CHUNK_SIZE; x++) {
          if (c.mask[y * CHUNK_SIZE + x] !== CELL_WATER) continue;
          if (hashR(x, y, 4444) >= 0.35) continue;
          water.push({ x: c.cx * CHUNK_SIZE + x + 0.2 + 0.6 * hashR(x, y, 4242), y: c.cy * CHUNK_SIZE + y + 0.2 + 0.6 * hashR(x, y, 4343) });
        }
      }
    }
    const view = { x: WISP_VIEW_CENTER_X, y: WISP_VIEW_CENTER_Z };
    const nearest = [...water]
      .sort((a, b) => dist2(a, view) - dist2(b, view))
      .slice(0, 52);
    const centroid = {
      x: nearest.reduce((s, w) => s + w.x, 0) / nearest.length,
      y: nearest.reduce((s, w) => s + w.y, 0) / nearest.length,
    };
    const mush = placeDetails(FIELD, 1234, MOOR_DETAILS).filter(
      (d: { recipeId: string }) => d.recipeId === "detail_mushlight",
    );
    const anchors = wispMushAnchors(water as never, mush as never);
    const wisps = makeWisps();
    const centers = [centroid, ...anchors];
    const inCluster = wisps.filter((w) => centers.some((c) => dist2(w, c) <= 256)); // 16 m Cluster-Sphäre
    expect(inCluster.length / wisps.length).toBeGreaterThanOrEqual(0.65);
  });
});
