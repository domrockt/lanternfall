/**
 * tests/render3d-props-lod-anker.test.ts — Lane m11-render3d-props-lod-anker (K1).
 *
 * Vertrag des MITWANDERNDEN LOD-Ankers (Quelle: offener Punkt 1 der Lane-Doku
 * docs/lanes/m11-render3d-propsgltf-distanz-lod.md — der Anker war die
 * Build-Pose, die Streuung um den Spieler wurde mit der Anker-Distanz dünner):
 *  1. Zellraster 16 m: `floor(pos / 16 m)`; jede Zelle löst GENAU EINEN Rebuild
 *     aus, 1000 Ticks in derselben Zelle = 0 Rebuilds (kein Frame-Rebuild).
 *  2. Der Zufallsstrom (Hash + Quote) bleibt BITGLEICH zum Vorher-Stand —
 *     Salz/Hash/Quoten sind unverändert gepinnt; der Follow-Anker verschiebt
 *     NUR die Distanz-Referenz, nie die Streuung (placeProps + Seed).
 *  3. Ring-Quote 45–60 m (behalten / Kandidaten, Struktur-Typen exempt) ist die
 *     Mess-SSOT der Abnahme und rein berechenbar.
 *  4. Integration: `updateMoonRim` treibt den Follow-Anker; ein Zellwechsel
 *     baut genau einmal neu, gleiche Zelle nie (Spielerquelle = Beleg-Hook
 *     `__lf3d.sight.player()`).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import {
  PROP_LOD_ANKER_ZELLE_M,
  PROP_LOD_MITTE_M,
  propLodAnkerQuote,
  propLodAnkerSichtbar,
  propLodAnkerStart,
  propLodAnkerTick,
  propLodAnkerZelle,
  propLodHashUnit,
  propLodRingQuote,
  propLodSalt,
  type PropLodCandidate,
} from "../src/render3d/props";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Follow-Anker: Zellraster 16 m (K1 Pin 1)", () => {
  it("Kante 16 m ist die Zellgröße; floor-Raster inkl. negativer Koordinaten", () => {
    expect(PROP_LOD_ANKER_ZELLE_M).toBe(16);
    expect(propLodAnkerZelle(0)).toBe(0);
    expect(propLodAnkerZelle(15.999)).toBe(0);
    expect(propLodAnkerZelle(16)).toBe(1);
    expect(propLodAnkerZelle(31.999)).toBe(1);
    expect(propLodAnkerZelle(32)).toBe(2);
    expect(propLodAnkerZelle(-0.001)).toBe(-1);
    expect(propLodAnkerZelle(-16)).toBe(-1);
    expect(propLodAnkerZelle(-16.001)).toBe(-2);
    // NaN-Schutz: keine Endlos-Rebuild-Schleife bei kaputter Spielerposition.
    expect(propLodAnkerZelle(Number.NaN)).toBe(0);
  });

  it("Zellwechsel ⇒ GENAU ein Rebuild; 1000 Ticks gleiche Zelle ⇒ 0", () => {
    const stand = propLodAnkerStart(64, 64);
    expect(stand).toEqual({ zelleX: 4, zelleZ: 4, rebuilds: 0 });
    for (let i = 0; i < 1000; i++) {
      expect(propLodAnkerTick(stand, 64 + (i % 7) * 0.5, 64.1 + (i % 5) * 0.4)).toBe(false);
    }
    expect(stand.rebuilds).toBe(0);
    // 80.0 liegt in Zelle 5 → EIN Rebuild, danach wieder Ruhe.
    expect(propLodAnkerTick(stand, 80, 64)).toBe(true);
    expect(stand.rebuilds).toBe(1);
    for (let i = 0; i < 1000; i++) expect(propLodAnkerTick(stand, 80.1 + (i % 3) * 0.3, 64)).toBe(false);
    expect(stand.rebuilds).toBe(1);
    // Rückweg über die Kante = neue Zelle (4) → wieder genau ein Rebuild.
    expect(propLodAnkerTick(stand, 79.9, 64)).toBe(true);
    expect(stand.rebuilds).toBe(2);
  });
});

describe("Zufallsstrom bitgleich zum Vorher-Stand (K1 Pin 2)", () => {
  it("Salz + Hash pinnen die Auswahl (unverändert durch den Follow-Anker)", () => {
    const salz = propLodSalt("geroell-steine");
    expect(salz).toBe(0x59080c10);
    // Werte aus dem unveränderten Vorher-Algorithmus (Math.imul, mm-Quantisierung).
    expect(propLodHashUnit(48, 48, salz)).toBeCloseTo(0.838690983364, 12);
    expect(propLodHashUnit(77.25, 102.5, salz)).toBeCloseTo(0.917312768288, 12);
    const salzWurzel = propLodSalt("moor-wurzel");
    expect(propLodHashUnit(12.5, 99.75, salzWurzel)).toBeCloseTo(0.214303924236, 12);
    expect(propLodHashUnit(64, 64, salzWurzel)).toBeCloseTo(0.229135319823, 12);
  });

  it("Anker-Quoten unverändert (1,0 / 0,6 / 0,4 / 0,25 / 0, Struktur exempt)", () => {
    expect(propLodAnkerQuote(0, false)).toBe(1);
    expect(propLodAnkerQuote(30, false)).toBe(1);
    expect(propLodAnkerQuote(30.001, false)).toBe(0.6);
    expect(propLodAnkerQuote(45, false)).toBe(0.6);
    expect(propLodAnkerQuote(45.001, false)).toBe(0.4);
    expect(propLodAnkerQuote(60, false)).toBe(0.4);
    expect(propLodAnkerQuote(60.001, false)).toBe(0.25);
    expect(propLodAnkerQuote(90, false)).toBe(0.25);
    expect(propLodAnkerQuote(90.001, false)).toBe(0);
    expect(propLodAnkerQuote(120, true)).toBe(1);
    // Hash-Grenzen je Band.
    expect(propLodAnkerSichtbar(20, 0.999, false)).toBe(true);
    expect(propLodAnkerSichtbar(40, 0.59, false)).toBe(true);
    expect(propLodAnkerSichtbar(40, 0.61, false)).toBe(false);
    expect(propLodAnkerSichtbar(50, 0.39, false)).toBe(true);
    expect(propLodAnkerSichtbar(50, 0.41, false)).toBe(false);
    expect(propLodAnkerSichtbar(70, 0.24, false)).toBe(true);
    expect(propLodAnkerSichtbar(70, 0.26, false)).toBe(false);
    expect(propLodAnkerSichtbar(95, 0.0, false)).toBe(false);
    expect(propLodAnkerSichtbar(95, 0.99, true)).toBe(true);
  });
});

describe("Ring-Quote 45–60 m (K1 Pin 3, Mess-SSOT)", () => {
  const c = (x: number, z: number, kept: boolean, key = "moor-wurzel"): PropLodCandidate => ({ key, x, z, kept });

  it("behalten/Kandidaten im Ring; Struktur-Typen zählen nicht mit", () => {
    const cands = [
      c(64 + 45, 64, true), // Ring-Unterkante: zählt
      c(64 + 60, 64, true), // 60 m: außerhalb [45, 60)
      c(64 + 50, 64, false),
      c(64 + 55, 64, false),
      c(64 + 52, 64, true),
      c(64 + 10, 64, true), // Nahband: nicht im Ring
      c(64 + 50, 64, false, "ruin_fence"), // Struktur: exempt
    ];
    const q = propLodRingQuote(cands, 64, 64, PROP_LOD_MITTE_M, 60);
    expect(q.cand).toBe(4);
    expect(q.kept).toBe(2);
    expect(q.quote).toBeCloseTo(2 / 4, 12);
  });

  it("leerer Ring ⇒ quote null (keine Division durch 0)", () => {
    expect(propLodRingQuote([c(10, 10, true)], 64, 64)).toEqual({ cand: 0, kept: 0, quote: null });
  });

  it("Follow-Anker hält die Ring-Quote konstant: je Pose 0,4 um den SPIELER", () => {
    // Synthetischer Kandidatenring um jede Pose: 10 Kandidaten bei 45–60 m,
    // davon 4 behalten (= Quote 0,4 wie am Anker). Beweis der Mess-SSOT, dass
    // die Quote ortsunabhängig 0,4 bleibt, wenn der Anker mitwandert.
    for (const [px, pz] of [[64, 64], [112, 120], [8, 120], [8, 104]] as const) {
      const ring = Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        return c(px + Math.cos(a) * 52, pz + Math.sin(a) * 52, i < 4);
      });
      expect(propLodRingQuote(ring, px, pz).quote).toBeCloseTo(0.4, 12);
    }
  });
});

describe("Integration: updateMoonRim treibt den Follow-Anker (K1 Pin 4)", () => {
  it("Zellwechsel = genau 1 Rebuild, gleiche Zelle = 0 (auch über 1000 Frames)", async () => {
    vi.stubGlobal("fetch", (() => Promise.resolve(new Response("fehlt", { status: 404 }))) as typeof fetch);
    const { PropFieldGltf } = await import("../src/render3d/propsGltf");
    const field = new PropFieldGltf(64, 64);
    const status = await field.ready;
    expect(status.lodAnchor).toEqual({ x: 64, z: 64 });
    expect(field.lodAnchorStatus.rebuilds).toBe(0);
    // Kandidaten-Dump ist die Mess-SSOT: nicht leer, jede Instanz mit Position.
    expect(status.lodCandidates.length).toBeGreaterThan(100);
    for (const c of status.lodCandidates) {
      expect(Number.isFinite(c.x)).toBe(true);
      expect(Number.isFinite(c.z)).toBe(true);
      expect(typeof c.kept).toBe("boolean");
    }

    const camera = new THREE.PerspectiveCamera();
    const player = { x: 64, z: 64 };
    vi.stubGlobal("__lf3d", { sight: { player: () => ({ x: player.x, z: player.z }) } });
    // Gleiche Zelle: 1000 update-Aufrufe (jeder 8. prüft) ⇒ kein Rebuild.
    for (let i = 0; i < 1000; i++) {
      player.x = 64 + (i % 9) * 1.5;
      field.updateMoonRim(camera);
    }
    expect(field.lodAnchorStatus.rebuilds).toBe(0);
    expect(field.lodAnchorStatus.follow).toBe(true);

    // Zellwechsel (80 → Zelle 5): genau ein Rebuild, asynchron abgeschlossen.
    player.x = 80;
    player.z = 64;
    field.updateMoonRim(camera);
    for (let i = 0; i < 200 && field.lodAnchorStatus.rebuilds === 0; i++) {
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(field.lodAnchorStatus.rebuilds).toBe(1);
    expect(field.status.lodAnchor).toEqual({ x: 80, z: 64 });
    // In der neuen Zelle bleibt es ruhig.
    for (let i = 0; i < 1000; i++) field.updateMoonRim(camera);
    expect(field.lodAnchorStatus.rebuilds).toBe(1);

    // A/B-Schalter: Follow aus ⇒ keine weiteren Rebuilds.
    expect(field.setLodFollowEnabled(false)).toBe(false);
    player.x = 112;
    for (let i = 0; i < 100; i++) field.updateMoonRim(camera);
    expect(field.lodAnchorStatus.rebuilds).toBe(1);
  });
});
