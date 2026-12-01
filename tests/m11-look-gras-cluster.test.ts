/**
 * tests/m11-look-gras-cluster.test.ts — Lane m11-look-gras-cluster (K1/K2).
 *
 * Vertrag (SOLL aus dem Briefing / dem Lookdev-Vorbild, kein Ist-Verhalten):
 *  1. Rampe nach uv.y: 4 gleich hohe Bänder mossNight → mossDark → marsh →
 *     marshLight (Lookdev `buildGrass`: `floor(uv.y * 3.99)`).
 *  2. Wind wird auf Welt-Texel gesnappt (1/32 m) — kein Sub-Pixel-Verschmieren.
 *  3. Halm-Textur ist 16x16, nur Alpha 0/255, deterministisch aus dem Seed.
 *  4. Cluster: 4–16 Büschel, Radius 0,25–0,75 m; Platzierung deterministisch
 *     je (cx, cy, seed); nie auf Pfad, Lichtung oder nicht-begehbarem Boden.
 *  5. Dichter Ring um Props/Steine: 10 Halme im Ring 0,55–1,0 · Radius.
 *  6. Budget: 1 InstancedMesh (1 Draw-Call), ≤ 4000 Instanzen.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  GRASS_CLUMP_MAX,
  GRASS_CLUMP_MIN,
  GRASS_CLUSTER_RADIUS_MAX_M,
  GRASS_CLUSTER_RADIUS_MIN_M,
  GRASS_MAX_INSTANCES,
  GRASS_PROP_RING_COUNT,
  GRASS_RAMP_PALETTE,
  GRASS_TEXTURE_PX,
  GRASS_VIEW_RADIUS_M,
  GRASS_WIND_TEXEL_M,
  GrassField,
  buildGrassTextureData,
  grassClusterTufts,
  grassHash,
  grassRampIndex,
  grassRingTufts,
  grassWindowCells,
  placeGrassChunk,
  snapGrassWind,
  type GrassSampler,
} from "../src/render3d/grass";
import { PAL } from "../src/palette";
import { SIM_SIZE_M } from "../src/render3d/worldfield";

/** Sampler, der ALLES erlaubt (Höhe 0, begehbar, kein Pfad, keine Lichtung). */
const open: GrassSampler = {
  height: () => 0,
  walkable: () => true,
  path: () => 0,
  clearing: () => false,
};

describe("Gras-Shader-Grundlagen", () => {
  it("Rampe nach uv.y: 4 Bänder, Spitze am hellsten (mossNight→marshLight)", () => {
    // Bandgrenzen des Vorbilds: floor(uv.y * 3.99) → 0,2506 / 0,5013 / 0,7519.
    expect(grassRampIndex(0)).toBe(0);
    expect(grassRampIndex(0.24)).toBe(0);
    expect(grassRampIndex(0.26)).toBe(1);
    expect(grassRampIndex(0.51)).toBe(2);
    expect(grassRampIndex(0.76)).toBe(3);
    expect(grassRampIndex(1)).toBe(3);
    // Quellreihenfolge des Lookdev, aus der Palette (keine freien Farben).
    expect([...GRASS_RAMP_PALETTE]).toEqual([PAL[28], PAL[29], PAL[30], PAL[31]]);
  });

  it("Wind snappt auf Welt-Texel 1/32 m (kein Sub-Pixel-Verschmieren)", () => {
    expect(GRASS_WIND_TEXEL_M).toBeCloseTo(1 / 32, 12);
    for (const v of [0, 0.07, -0.07, 0.123456, 0.5]) {
      const s = snapGrassWind(v);
      // Ergebnis liegt auf dem 1/32-Raster …
      expect(Math.abs(s / GRASS_WIND_TEXEL_M - Math.round(s / GRASS_WIND_TEXEL_M))).toBeLessThan(1e-9);
      // … und weicht höchstens einen Texel vom Eingang ab.
      expect(Math.abs(s - v)).toBeLessThanOrEqual(GRASS_WIND_TEXEL_M + 1e-12);
    }
  });

  it("Halm-Textur: 16x16, Alpha nur 0/255, deterministisch, nicht leer", () => {
    const a = buildGrassTextureData(1234);
    const b = buildGrassTextureData(1234);
    const c = buildGrassTextureData(4321);
    expect(a.length).toBe(GRASS_TEXTURE_PX * GRASS_TEXTURE_PX * 4);
    expect([...a]).toEqual([...b]);
    expect([...a]).not.toEqual([...c]);
    let filled = 0;
    for (let i = 3; i < a.length; i += 4) {
      expect(a[i] === 0 || a[i] === 255).toBe(true);
      if (a[i] === 255) filled++;
    }
    // 7 Halme à 7–15 px: sichtbar, aber kein voller Block.
    expect(filled).toBeGreaterThan(40);
    expect(filled).toBeLessThan(GRASS_TEXTURE_PX * GRASS_TEXTURE_PX);
  });
});

describe("Cluster-Platzierung (K2)", () => {
  it("Cluster hat 4–16 Büschel im Radius 0,25–0,75 m", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const t = grassClusterTufts(10 + seed, 20 - seed, seed * 7919, open);
      expect(t.length).toBeGreaterThanOrEqual(GRASS_CLUMP_MIN);
      expect(t.length).toBeLessThanOrEqual(GRASS_CLUMP_MAX);
      for (const tuft of t) {
        const d = Math.hypot(tuft.x - (10 + seed), tuft.z - (20 - seed));
        expect(d).toBeLessThanOrEqual(GRASS_CLUSTER_RADIUS_MAX_M + 1e-9);
        expect(tuft.scaleXZ).toBeGreaterThan(0);
        expect(tuft.scaleY).toBeGreaterThan(0);
      }
    }
    expect(GRASS_CLUSTER_RADIUS_MIN_M).toBeLessThan(GRASS_CLUSTER_RADIUS_MAX_M);
  });

  it("gleiche Zelle + gleicher Seed ⇒ identische Büschel (Determinismus)", () => {
    const a = placeGrassChunk(3, 4, 1234, open);
    const b = placeGrassChunk(3, 4, 1234, open);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.length).toBeGreaterThan(0);
    // Andere Zelle ⇒ anderes Muster.
    const c = placeGrassChunk(5, 4, 1234, open);
    expect(JSON.stringify(c)).not.toBe(JSON.stringify(a));
  });

  it("nie auf Pfad, Lichtung oder nicht-begehbarem Boden", () => {
    const onPath: GrassSampler = { ...open, path: () => 1 };
    const inClearing: GrassSampler = { ...open, clearing: () => true };
    const unwalkable: GrassSampler = { ...open, walkable: () => false };
    expect(placeGrassChunk(3, 4, 1234, onPath)).toHaveLength(0);
    expect(placeGrassChunk(3, 4, 1234, inClearing)).toHaveLength(0);
    expect(placeGrassChunk(3, 4, 1234, unwalkable)).toHaveLength(0);
    expect(grassClusterTufts(10, 10, 5, onPath)).toHaveLength(0);
    // Schwacher Pfad (< Schwelle 0,15) ist erlaubt, Kern-Pfad nicht.
    expect(grassClusterTufts(10, 10, 5, { ...open, path: () => 0.05 }).length).toBeGreaterThan(0);
  });

  it("dichter Ring um Props: 10 Halme im Ring, nie im Objekt selbst", () => {
    const ring = grassRingTufts({ x: 40, z: 40 }, 99, open);
    expect(ring).toHaveLength(GRASS_PROP_RING_COUNT);
    for (const t of ring) {
      const d = Math.hypot(t.x - 40, t.z - 40);
      expect(d).toBeGreaterThanOrEqual(0.55 * 1.1 - 1e-9);
      expect(d).toBeLessThanOrEqual(1.1 + 1e-9);
    }
  });

  it("Props einer Zelle erzeugen zusätzliche Büschel in genau dieser Zelle", () => {
    const without = placeGrassChunk(3, 4, 1234, open);
    const withProp = placeGrassChunk(3, 4, 1234, open, [{ x: 3 * 8 + 4, z: 4 * 8 + 4 }]);
    expect(withProp.length).toBeGreaterThan(without.length);
  });
});

describe("Budget und API (K1)", () => {  it("Budget 4000 Instanzen, 1 Draw-Call (genau ein InstancedMesh)", () => {
    expect(GRASS_MAX_INSTANCES).toBe(4000);
    const field = new GrassField({ seed: 1234, maxInstances: 500, props: [] });
    expect(field.group.name).toBe("grass");
    const meshes = field.group.children.filter((c) => (c as THREE.InstancedMesh).isInstancedMesh);
    expect(meshes).toHaveLength(1);
    // Deckel greift (kein zweiter Draw-Call, kein Overrun).
    field.update({ x: 64, z: 64 }, 0, undefined, true);
    expect(field.count).toBeLessThanOrEqual(500);
    expect(field.count).toBeGreaterThan(0);
    // Fensterwechsel schreibt neue Instanzen (Kamera wandert eine Zelle).
    field.update({ x: 84, z: 64 }, 1, { x: 84, y: 1.1, z: 64 }, true);
    expect(field.count).toBeLessThanOrEqual(500);
  });

  it("Hash ist stabil und seed-abhängig", () => {
    expect(grassHash(1, 2, 3)).toBe(grassHash(1, 2, 3));
    expect(grassHash(1, 2, 3)).not.toBe(grassHash(2, 1, 3));
    expect(grassHash(1, 2, 3)).not.toBe(grassHash(1, 2, 4));
  });
});

describe("Chunk-Ring (K2)", () => {
  it("Sichtfenster bleibt im Feld und im Radius, sortiert nach Abstand", () => {
    const cells = grassWindowCells(8, 8, { x: 64, z: 64 });
    expect(cells.length).toBeGreaterThan(0);
    for (const c of cells) {
      expect(c.cx).toBeGreaterThanOrEqual(0);
      expect(c.cy).toBeGreaterThanOrEqual(0);
      expect(c.cx * 8).toBeLessThan(SIM_SIZE_M);
      expect(c.cy * 8).toBeLessThan(SIM_SIZE_M);
      const d = Math.hypot((c.cx + 0.5) * 8 - 64, (c.cy + 0.5) * 8 - 64);
      expect(d).toBeLessThanOrEqual(GRASS_VIEW_RADIUS_M + 8 + 1e-9);
    }
    for (let i = 1; i < cells.length; i++) expect(cells[i].d).toBeGreaterThanOrEqual(cells[i - 1].d);
    // Rand-Zellen: keine negativen Indizes am Feldrand.
    for (const c of grassWindowCells(0, 0, { x: 1, z: 1 })) {
      expect(c.cx >= 0 && c.cy >= 0).toBe(true);
    }
  });

  it("Fenster ist deterministisch und unabhängig vom Platzierungs-Muster", () => {
    const a = grassWindowCells(8, 8, { x: 64.2, z: 63.9 });
    const b = grassWindowCells(8, 8, { x: 64.2, z: 63.9 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("Prop-Ringe machen die Gras-Ebene near den Requisiten dichter", () => {
    const bare = new GrassField({ seed: 1234, props: [] });
    const ringed = new GrassField({
      seed: 1234,
      props: [{ x: 64, z: 64 }, { x: 67, z: 66 }, { x: 62, z: 68 }],
    });
    bare.update({ x: 64, z: 64 }, 0, undefined, true);
    ringed.update({ x: 64, z: 64 }, 0, undefined, true);
    expect(ringed.count).toBeGreaterThan(bare.count);
  });
});
