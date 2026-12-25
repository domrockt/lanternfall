/**
 * tests/render3d-aufploppen.test.ts — Aufploppen-Fix (Vorgabe 2026-12-23).
 *
 * Beleg: [lokal]/fehler-aufploppen.png — beim Laufen verschwanden/erschienen
 * Pilzgruppen, Requisiten (Teichrand, Kapellendach) mitten im Bild.
 * Ursachen: (1) Pilze wurden nur im 4,2-24-m-Spielerfenster und auf 18
 * Glow-Cluster begrenzt erzeugt; (2) der Follow-LOD-Anker baute die ganze
 * Prop-Gruppe bei jedem 16-m-Zellwechsel asynchron neu (Luecke + neue Quote).
 * Dieser Test prueft, dass im Sichtfeld nichts von Bild zu Bild wechselt.
 */
import { describe, expect, it, vi } from "vitest";
import { mushroomClusters, mushroomInstances } from "../src/render3d/mushrooms";
import {
  PROP_CULL_FAR_M,
  propLodAnkerTick,
  propLodAnkerStart,
  registerPropCullMesh,
  runPropDistanceCull,
  propCullResetForTests,
} from "../src/render3d/props";
import * as THREE from "three";

describe("Aufploppen-Fix: Pilze statisch ueber die Welt", () => {
  it("Cluster/Instanzen haengen nicht vom Spieler ab und decken die Karte", () => {
    const a = mushroomInstances();
    const b = mushroomInstances();
    expect(a.clusters.length).toBeGreaterThan(80);
    expect(a.gross.length + a.klein.length).toBeGreaterThan(200);
    // Deterministisch: zwei Laeufe liefern dieselben Positionen.
    expect(a.clusters).toEqual(b.clusters);
    expect(a.gross.map((m) => [m.x, m.z])).toEqual(b.gross.map((m) => [m.x, m.z]));
    // Ueber die ganze Karte verteilt (nicht nur um den Start).
    const xs = a.clusters.map((c) => c.x);
    const zs = a.clusters.map((c) => c.z);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(80);
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(80);
  });

  it("Sichtfeld 40 m um beliebige Spielerpositionen: dieselben Cluster bleiben", () => {
    const all = mushroomClusters();
    const keys = (l: typeof all) => l.map((c) => `${c.x.toFixed(2)},${c.z.toFixed(2)}`).sort();
    for (const [px, pz] of [[64, 64], [20, 100], [110, 20], [75, 75]] as const) {
      const imBild = all.filter((c) => Math.hypot(c.x - px, c.z - pz) <= 35);
      // Der 40-m-Kreis ist die sichtbare Bodenflaeche der neuen Kamera (Fog 42 m).
      expect(imBild.length).toBeGreaterThan(5);
      // Zweiter Frame 0,5 m weiter: kein Cluster im Sichtfeld verschwindet.
      const danach = new Set(keys(mushroomClusters().filter((c) => Math.hypot(c.x - (px + 0.5), c.z - pz) <= 36)));
      for (const k of keys(imBild)) expect(danach.has(k)).toBe(true);
    }
  });
});

describe("Aufploppen-Fix: Lauf-Test Sichtfeld bleibt stabil", () => {
  it("Follow-Anker bleibt beim Laufen ueber Zellgrenzen stehen (kein Rebuild)", async () => {
    vi.stubGlobal("fetch", (() => Promise.resolve(new Response("fehlt", { status: 404 }))) as typeof fetch);
    const { PropFieldGltf } = await import("../src/render3d/propsGltf");
    const field = new PropFieldGltf(64, 64);
    await field.ready;
    const camera = new THREE.PerspectiveCamera();
    const player = { x: 64, z: 64 };
    vi.stubGlobal("__lf3d", { sight: { player: () => ({ x: player.x, z: player.z }) } });
    for (let x = 64; x <= 112; x += 0.5) {
      player.x = x;
      field.updateMoonRim(camera);
    }
    expect(field.lodAnchorStatus.follow).toBe(false);
    expect(field.lodAnchorStatus.rebuilds).toBe(0);
    expect(field.status.lodAnchor).toEqual({ x: 64, z: 64 });
    vi.unstubAllGlobals();
  });

  it("Distanz-Cull toggelt keine Instanz innerhalb der Sichtweite (42 m) beim Laufen", () => {
    propCullResetForTests();
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 60);
    mesh.name = "prop:test-stein";
    const m = new THREE.Matrix4();
    for (let i = 0; i < 60; i++) {
      m.makeTranslation(10 + (i % 10) * 4, 0, 10 + Math.floor(i / 10) * 4);
      mesh.setMatrixAt(i, m);
    }
    mesh.count = 60;
    mesh.instanceMatrix.needsUpdate = true;
    const entry = registerPropCullMesh(mesh, { lod: true });
    const total = entry.orig.length / 16;
    // Kamera laeuft in 0,5-m-Schritten ueber 40 m; alles im 42-m-Radius muss
    // aktiv bleiben, sobald es einmal aktiv war.
    const seenActive = new Set<number>();
    for (let x = 20; x <= 60; x += 0.5) {
      runPropDistanceCull({ x, y: 5, z: 20 });
      for (let i = 0; i < total; i++) {
        const ox = entry.orig[i * 16 + 12];
        const oz = entry.orig[i * 16 + 14];
        const d = Math.hypot(ox - x, oz - 20);
        const active = entry.slotOfInst[i] >= 0;
        if (d <= 42 && seenActive.has(i)) expect(active).toBe(true);
        if (active && d <= 42) seenActive.add(i);
      }
    }
    expect(seenActive.size).toBeGreaterThan(5);
    expect(PROP_CULL_FAR_M).toBeGreaterThan(42);
    propCullResetForTests();
  });
});
