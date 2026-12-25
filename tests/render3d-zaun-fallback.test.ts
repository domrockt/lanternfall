/**
 * Guard-Test Lane m11-render3d-zaun-fallback (K3):
 * Der ruin_fence-Fallback (fallbackPropFor, src/render3d/props.ts) bleibt
 * eingebunden und lesbar — Silhouette (3 Pfosten + 2 Querlatten), Dreiecks-
 * budget ≤ 1500 je Objekt, Farbton aus der 32er-Palette (Lesbarkeits-Kontrast
 * zum Moor-Untergrund, K1/K4-Befund Lane-Doku).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { PAL } from "../src/palette";

describe("Zaun-Fallback (ruin_fence)", () => {
  it("Fallback-Key + Einbindung unverändert: ruin_fence löst auf 'fallback' auf, GLB-Binding existiert nicht", async () => {
    const { PROP_GLB_BINDINGS, resolvePropBinding } = await import("../src/render3d/propsGltf");
    expect(PROP_GLB_BINDINGS.ruin_fence).toBeUndefined();
    expect(resolvePropBinding("ruin_fence")).toEqual({ kind: "fallback" });
  });

  it("Fallback-Prop vorhanden: Farbe = PAL[17] (emberOrange), Höhe = heightM 1.0 des Worldgen-Rezepts", async () => {
    const { fallbackPropFor } = await import("../src/render3d/props");
    const fb = fallbackPropFor("ruin_fence");
    expect(fb).not.toBeNull();
    expect(fb!.color).toBe(PAL[17]); // K2: heller Rust-Ton statt emberBrown (K1: zu dunkel)
    expect(fb!.height).toBe(1.0);
  });

  it("Silhouette lesbar: 3 Pfosten + 2 Querlatten (5 merged Teile, Pfosten über obere Latte)", async () => {
    const { fallbackPropFor } = await import("../src/render3d/props");
    const geo = fallbackPropFor("ruin_fence")!.geo;
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    // Breite des Worldgen-Rezepts (1,8 m: Pfosten ±0.85, Latte 1.8).
    let minX = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      minX = Math.min(minX, pos.getX(i));
      maxX = Math.max(maxX, pos.getX(i));
      maxY = Math.max(maxY, pos.getY(i));
    }
    expect(maxX - minX).toBeCloseTo(1.9, 1); // 1.8 m Latte + Pfostenradius
    // Pfostenköpfe ragen über die obere Latte (0.82 m) hinaus — Zaun, nicht Torrahmen.
    expect(maxY).toBeGreaterThan(0.9);
  });

  it("Dreiecks-Budget: Geometrie ≤ 1500 Tris je Objekt (Ist: 84)", () =>
    import("../src/render3d/props").then(({ fallbackPropFor }) => {
      const geo = fallbackPropFor("ruin_fence")!.geo;
      const tris = geo.getIndex() ? geo.getIndex()!.count / 3 : (geo.getAttribute("position") as THREE.BufferAttribute).count / 3;
      expect(tris).toBeLessThanOrEqual(1500);
      expect(tris).toBe(84);
    }));

  it("Palette-Compliance: Fallback-Farbe ist exakt eine der 32 Palettenfarben", async () => {
    const { fallbackPropFor } = await import("../src/render3d/props");
    const color = fallbackPropFor("ruin_fence")!.color;
    expect(PAL).toContain(color);
  });
});
