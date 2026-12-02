/**
 * tests/m11-propsgltf-distanz-lod.test.ts — Lane
 * m11-render3d-propsgltf-distanz-lod (K1/K3).
 *
 * Pins für das Instanz-Quoten-LOD (src/render3d/props.ts):
 *  1. Quoten-Tabelle (EINMALIG aus der Vorher-Verteilung gerechnet):
 *     ≤ 30 m 1,00 · 30–45 m 0,55 · 45–90 m 0,45 · > 90 m 0.
 *  2. Rein `propLodSichtbar`: Nahband-Garantie (≤ 30 m NIE cullen — daraus
 *     folgt strukturell der Abnahme-Anker „Nahband ≤ 8 m Diff 0"), Hysterese
 *     an den Bandgrenzen, FAR-Deckel.
 *  3. Hash `propLodHashUnit`: deterministisch aus Weltposition + Salz (kein
 *     Math.random, keine Kamera), Wertebereich [0,1), Verteilung, Typ-Salz.
 *  4. Verdrahtung `runPropDistanceCull` mit `{ lod: true }`: Nahband komplett,
 *     Mittel-/Fernband exakt nach Hash-Quote, Bestand (orig) unverändert.
 *  5. Abnahme-Schalter `propLodSetEnabled(false)`: exakter Build-Stand zurück.
 *
 * Kein WebGL — Geometrie/Matrizen in Node (three ohne Renderer).
 */
import { afterEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  PROP_CULL_FAR_M,
  PROP_LOD_HYST_M,
  PROP_LOD_MITTE_M,
  PROP_LOD_NAH_M,
  PROP_LOD_QUOTE_FERN,
  PROP_LOD_QUOTE_MITTE,
  PROP_LOD_QUOTE_NAH,
  propCullResetForTests,
  propLodAktiv,
  propLodHashUnit,
  propLodQuote,
  propLodSetEnabled,
  propLodSichtbar,
  registerPropCullMesh,
  runPropDistanceCull,
} from "../src/render3d/props";

afterEach(() => {
  propCullResetForTests();
  propLodSetEnabled(true);
});

/** Test-Mesh: Instanz i bei x = positions[i], Prop-Material-Gate gesetzt. */
function meshAt(positions: number[], name = "prop:test"): THREE.InstancedMesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const mat = new THREE.MeshToonMaterial();
  (mat.userData as Record<string, unknown>).lfPropsNightAmbient = true;
  const mesh = new THREE.InstancedMesh(geo, mat, positions.length);
  const m = new THREE.Matrix4();
  positions.forEach((x, i) => {
    m.makeTranslation(x, 0, 0);
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.name = name;
  return mesh;
}

describe("Quoten-LOD: Tabelle (K1 Pin 1)", () => {
  it("Bandgrenzen 30/45/90 m, Quoten 1,00/0,55/0,45/0 — Begründung im Quellkommentar", () => {
    expect(PROP_LOD_NAH_M).toBe(30);
    expect(PROP_LOD_MITTE_M).toBe(45);
    expect(PROP_CULL_FAR_M).toBe(90);
    expect(PROP_LOD_QUOTE_NAH).toBe(1);
    expect(PROP_LOD_QUOTE_MITTE).toBe(0.55);
    expect(PROP_LOD_QUOTE_FERN).toBe(0.45);
  });

  it("Quote ist monoton fallend und an den Grenzen stetig (links-geschlossen)", () => {
    expect(propLodQuote(0)).toBe(1);
    expect(propLodQuote(30)).toBe(1); // Nahband-Grenze INKLUSIV (≤ 30 m)
    expect(propLodQuote(30.001)).toBe(0.55);
    expect(propLodQuote(45)).toBe(0.55);
    expect(propLodQuote(45.001)).toBe(0.45);
    expect(propLodQuote(90)).toBe(0.45);
    expect(propLodQuote(90.001)).toBe(0);
    let prev = 2;
    for (let d = 0; d <= 120; d += 0.5) {
      const q = propLodQuote(d);
      expect(q).toBeLessThanOrEqual(prev);
      prev = q;
    }
  });
});

describe("Quoten-LOD: Sichtbarkeit (K1 Pin 2 — Nahband-Garantie)", () => {
  it("≤ 30 m ist NIE gecullt — für jede Hash-Lage (⇒ ≤ 8 m Diff 0 strukturell)", () => {
    for (let d = 0; d <= PROP_LOD_NAH_M; d += 0.5) {
      for (const unit of [0, 0.001, 0.25, 0.5, 0.999, 0.9999999]) { // Hash liefert [0,1)
        expect(propLodSichtbar(d, unit, false)).toBe(true);
        // Gecullt (Hysterese): Rückkehr bis NAH − HYST = 25 m garantiert,
        // darüber entscheidet das Mittelband (Quote 0,55) — ≤ 8 m bleibt sicher.
        if (d <= PROP_LOD_NAH_M - PROP_LOD_HYST_M) {
          expect(propLodSichtbar(d, unit, true)).toBe(true);
        }
      }
    }
    for (let d = 0; d <= 8; d += 0.25) expect(propLodSichtbar(d, 0.999999, false)).toBe(true);
  });

  it("30–45 m: Quote 0,55 entscheidet über den stabilen Hash", () => {
    expect(propLodSichtbar(40, 0.2, false)).toBe(true);
    expect(propLodSichtbar(40, 0.549, false)).toBe(true);
    expect(propLodSichtbar(40, 0.55, false)).toBe(false);
    expect(propLodSichtbar(40, 0.9, false)).toBe(false);
  });

  it("45–90 m: Quote 0,45; Hysterese hält gecullte länger draußen", () => {
    expect(propLodSichtbar(60, 0.44, false)).toBe(true);
    expect(propLodSichtbar(60, 0.46, false)).toBe(false);
    // Gecullt bei 60 m: erst unter 45 − 5 = 40 m greift die Mittelband-Quote
    // wieder (d + HYST ≤ 45), vorher bleibt der Fernband-Satz (0,45).
    expect(propLodSichtbar(60, 0.44, true)).toBe(true); // 65 m → Fernband 0,45 > 0,44
    expect(propLodSichtbar(60, 0.46, true)).toBe(false); // 65 m → Fernband 0,45 < 0,46
    expect(propLodSichtbar(41, 0.50, true)).toBe(false); // 46 m → Fernband 0,45
    expect(propLodSichtbar(39, 0.50, true)).toBe(true); // 44 m → Mittelband 0,55
    expect(PROP_LOD_HYST_M).toBe(5);
  });

  it("> 90 m cullt hart, NaN-Schutz zeichnet (kein Doppel-Cull durch kaputte Matrix)", () => {
    expect(propLodSichtbar(90, 0.0, false)).toBe(true);
    expect(propLodSichtbar(90.0001, 0.0, false)).toBe(false);
    expect(propLodSichtbar(Number.NaN, 0.9, false)).toBe(true);
    expect(propLodSichtbar(Number.POSITIVE_INFINITY, 0.0, false)).toBe(false);
  });
});

describe("Quoten-LOD: Hash (K1 Pin 3)", () => {
  it("deterministisch, seitenstabil, Wertebereich [0,1)", () => {
    const a = propLodHashUnit(12.5, -7.25, 1234);
    expect(propLodHashUnit(12.5, -7.25, 1234)).toBe(a);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(1);
    // Position/Achsen und Salz wirken
    expect(propLodHashUnit(12.6, -7.25, 1234)).not.toBe(a);
    expect(propLodHashUnit(12.5, -7.24, 1234)).not.toBe(a);
    expect(propLodHashUnit(12.5, -7.25, 1235)).not.toBe(a);
  });

  it("verteilt annähernd gleichmäßig (Quote 0,45 trifft ~45 % von 2000 Positionen)", () => {
    let unter45 = 0;
    let unter55 = 0;
    const n = 2000;
    for (let i = 0; i < n; i++) {
      const u = propLodHashUnit(i * 7.31 - 500, i * 3.7 + 100, 42);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
      if (u < 0.45) unter45++;
      if (u < 0.55) unter55++;
    }
    expect(unter45 / n).toBeGreaterThan(0.39);
    expect(unter45 / n).toBeLessThan(0.51);
    expect(unter55 / n).toBeGreaterThan(0.49);
    expect(unter55 / n).toBeLessThan(0.61);
  });
});

describe("Quoten-LOD: Verdrahtung (K1 Pin 4)", () => {
  it("Nahband vollständig, Mittel-/Fernband exakt nach Hash, Bestand unverändert", () => {
    // 90 Instanzen bei x = 1..90 m, Kamera im Ursprung.
    const positions = Array.from({ length: 90 }, (_, i) => i + 1);
    const mesh = meshAt(positions);
    const total = mesh.count;
    const build = (mesh.instanceMatrix.array as Float32Array).slice(0, total * 16);
    const e = registerPropCullMesh(mesh, { lod: true });
    expect(e.lod).toBe(true);
    expect(e.orig.length).toBe(total * 16); // Trefferquote/Bestand unangetastet

    runPropDistanceCull({ x: 0, y: 0, z: 0 });

    const arr = mesh.instanceMatrix.array as Float32Array;
    const aktiveX: number[] = [];
    for (let s = 0; s < mesh.count; s++) aktiveX.push(Math.round(arr[s * 16 + 12]));
    // Nahband (≤ 30 m) vollständig
    for (let x = 1; x <= PROP_LOD_NAH_M; x++) expect(aktiveX).toContain(x);
    // 30–45 m und 45–90 m: genau die Instanzen mit unit < Quote
    const erwartet: number[] = [];
    let salt = 0;
    for (let i = 0; i < mesh.name.length; i++) salt = Math.imul(salt ^ mesh.name.charCodeAt(i), 16777619) >>> 0;
    const { PROP_LOD_SEED } = { PROP_LOD_SEED: 0x9e3779b9 };
    for (const x of positions) {
      if (x <= PROP_LOD_NAH_M) { erwartet.push(x); continue; }
      const unit = propLodHashUnit(x, 0, (salt ^ PROP_LOD_SEED) >>> 0);
      if (unit < propLodQuote(x)) erwartet.push(x);
    }
    expect(aktiveX).toEqual(erwartet);
    expect(mesh.count).toBeLessThan(total);
    expect(mesh.count).toBeGreaterThan(PROP_LOD_NAH_M); // Nahband + Rest
    // Slot-Reihenfolge aufsteigend (Draw-Order-Invariante)
    for (let i = 1; i < aktiveX.length; i++) expect(aktiveX[i]).toBeGreaterThan(aktiveX[i - 1]);
    // Bestand (orig) bitgleich zum Build
    expect(e.orig).toEqual(build);
  });

  it("Dedupe: gleiche Kamera rechnet nicht neu; LOD AUS stellt Build-Stand her", () => {
    const mesh = meshAt([1, 10, 35, 50, 70, 85, 100]);
    const total = mesh.count;
    const build = (mesh.instanceMatrix.array as Float32Array).slice(0, total * 16);
    registerPropCullMesh(mesh, { lod: true });
    const s1 = runPropDistanceCull({ x: 0, y: 0, z: 0 });
    expect(s1.changes).toBeGreaterThan(0);
    const s2 = runPropDistanceCull({ x: 0, y: 0, z: 0 });
    expect(s2.changes).toBe(0);

    propLodSetEnabled(false);
    expect(propLodAktiv()).toBe(false);
    runPropDistanceCull({ x: 0, y: 0, z: 0 });
    expect(mesh.count).toBe(total); // Build-Stand (A/B-Referenz K3)
    expect((mesh.instanceMatrix.array as Float32Array).slice(0, total * 16)).toEqual(build);

    propLodSetEnabled(true);
    runPropDistanceCull({ x: 0, y: 0, z: 0 });
    expect(mesh.count).toBeLessThan(total); // LOD wieder scharf
  });

  it("Bestand/Trefferquote: Registrierung ändert die Instanz-Matrizen nicht", () => {
    const mesh = meshAt([5, 5, 5]); // drei Instanzen am selben Punkt
    const build = (mesh.instanceMatrix.array as Float32Array).slice(0, 3 * 16);
    registerPropCullMesh(mesh, { lod: true });
    expect((mesh.instanceMatrix.array as Float32Array).slice(0, 3 * 16)).toEqual(build);
  });
});
