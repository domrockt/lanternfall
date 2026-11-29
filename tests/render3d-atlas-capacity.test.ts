/**
 * K2 m11-render3d-atlas-capacity-512: Instanz-Kapazität der Billboards.
 *
 * Belegt (Reviewer-FAIL K1 aus m11-render3d-sim-bind, requests.md 2026-11-29):
 * 1. Die Instanz-Puffer sind in ENEMY_SOA_CAPACITY (1024) gebaut, NICHT mehr
 *    auf sim.count zum Konstruktionszeitpunkt eingefroren.
 * 2. mesh.count wird pro Frame aus der Quelle gesetzt (billboardInstanceCount):
 *    wachsende Gegnerzahl (7→40) erzeugt wachsende mesh.count, keine toten
 *    Instanzen; Clamp auf Kapazität; Fallback sim.count (Mock-Vertrag).
 * 3. Struktur-Guards gegen Regression (Quelltext-Prüfung wie in
 *    render3d-sim-bind.test.ts — BillboardLayer selbst braucht WebGL).
 */
import { describe, expect, it } from "vitest";
import { ENEMY_SOA_CAPACITY } from "../src/sim/state";
import {
  BILLBOARD_INSTANCE_CAPACITY,
  billboardInstanceCount,
} from "../src/render3d/billboards";

// @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
const src = (import.meta.glob("../src/render3d/billboards.ts", {
  query: "?raw",
  eager: true,
  import: "default",
}) as Record<string, string>)["../src/render3d/billboards.ts"];

describe("K2 Kapazität: Puffer in ENEMY_SOA_CAPACITY, nicht auf sim.count eingefroren", () => {
  it("BILLBOARD_INSTANCE_CAPACITY = ENEMY_SOA_CAPACITY = 1024", () => {
    expect(ENEMY_SOA_CAPACITY).toBe(1024);
    expect(BILLBOARD_INSTANCE_CAPACITY).toBe(ENEMY_SOA_CAPACITY);
  });

  it("Konstruktionszeit-Freeze weg: Puffer/InstancedMesh in Kapazität gebaut (Quell-Guard)", () => {
    expect(src).toContain("new Float32Array(BILLBOARD_INSTANCE_CAPACITY * 3)");
    expect(src).toContain("new THREE.InstancedMesh(geo, material, BILLBOARD_INSTANCE_CAPACITY)");
    expect(src).toContain(
      "new THREE.InstancedMesh(shadowGeo, shadowMat, BILLBOARD_INSTANCE_CAPACITY)",
    );
    // Regression des alten Bugs: sim.count als Buffer-/Mesh-Größe darf nicht
    // zurückkommen.
    expect(src).not.toContain("new Float32Array(sim.count * 3)");
    expect(src).not.toContain("InstancedMesh(geo, material, sim.count)");
    expect(src).not.toContain("InstancedMesh(shadowGeo, shadowMat, sim.count)");
  });

  it("mesh.count = 0 bis zum ersten update() (kein Geister-Render vor Quelle)", () => {
    expect(src).toContain("this.mesh.count = 0");
    expect(src).toContain("this.shadows.count = 0");
  });

  it("update() setzt mesh.count = shadows.count = billboardInstanceCount(sim) (Quell-Guard)", () => {
    expect(src).toContain("const n = billboardInstanceCount(sim)");
    expect(src).toContain("this.mesh.count = n");
    expect(src).toContain("this.shadows.count = n");
    expect(src).toMatch(/for \(let i = 0; i < n; i\+\+\)/);
  });
});

describe("K2 billboardInstanceCount: mesh.count wächst mit der Gegnerzahl", () => {
  it("Original-Bug-Zustand behoben: Quelle startet mit count=0, enemyCount wächst → Instanz-Zahl folgt", () => {
    // ?sim=bind: Konstruktion mit leerer Quelle (view.count = 0 im Original-
    // Fehlerbild), danach wachsende Gegnerzahl 7→40.
    let live = 0;
    const sim = { count: 0, enemyCount: () => live };
    expect(billboardInstanceCount(sim)).toBe(0);
    live = 7;
    expect(billboardInstanceCount(sim)).toBe(7);
    live = 40;
    expect(billboardInstanceCount(sim)).toBe(40); // wächst MIT der Quelle
  });

  it("sim-bind-Workaround-Regime (view.count = Kapazität): enemyCount gewinnt", () => {
    let live = 7;
    const sim = { count: ENEMY_SOA_CAPACITY, enemyCount: () => live };
    expect(billboardInstanceCount(sim)).toBe(7);
    live = 40;
    expect(billboardInstanceCount(sim)).toBe(40);
  });

  it("Mock-Vertrag: enemyCount() = view.count, konstant 300 → 300", () => {
    const sim = { count: 300, enemyCount: () => 300 };
    expect(billboardInstanceCount(sim)).toBe(300);
  });

  it("ohne enemyCount(): Fallback auf sim.count (Mock-Quelle ohne Hook)", () => {
    expect(billboardInstanceCount({ count: 55 })).toBe(55);
  });

  it("Clamp auf Puffer-Kapazität — keine toten Instanzen über 1024 hinaus", () => {
    expect(billboardInstanceCount({ count: 5000, enemyCount: () => 5000 })).toBe(1024);
    expect(billboardInstanceCount({ count: ENEMY_SOA_CAPACITY + 500 })).toBe(1024);
    expect(billboardInstanceCount({ count: 10, enemyCount: () => 5 })).toBe(5); // enemyCount < count
  });

  it("Probe-Vertrag: Instanz-Hooks liegen an (__lf3dBillboards für K4)", () => {
    expect(src).toContain("__lf3dBillboards");
    // K2 (atlas-humanoid-classes): Textur-Exposition lebt zentral im
    // publishAtlasHook (Sheet-Rebuild tauscht Atlas/Textur live).
    expect(src).toContain("texture: this.atlas.texture");
  });
});
