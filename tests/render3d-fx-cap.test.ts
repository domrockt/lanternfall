/**
 * K2 m11-render3d-fx-cap-500: Entfernungs-LOD + Nutzungs-Cap der Effekt-Ebene.
 *
 * Belegt (Pins):
 * 1. Cap deterministisch: derselbe Ereignisstrom + dieselbe Kamera in ZWEI
 *    frische FxLayer → Instanz-Arrays bit-identisch (kein RNG, kein Drift).
 * 2. Reihenfolge stabil: zwei aufeinanderfolgende update-Frames mit
 *    unverändertem Zustand schreiben bit-identische Instanz-Arrays; über dem
 *    Cap sind genau die FERNSTEN Instanzen entfernt (nahe bleiben), in
 *    Slot-Index-Reihenfolge innerhalb des Grenz-Bands.
 * 3. LOD-Abstand greift: jenseits von lodFarM wird nicht gerendert
 *    (renderedQuads ohne den fernen Effekt), im Fenster nearM..farM wird
 *    linear ausgeblendet (Intensität < Basis), nahe Effekte unverändert.
 * 4. Cap ist hart + konfigurierbar: Defaults (FX_CAP_DEFAULT) begrenzen;
 *    Options-Override (capQuads/capRings/lodNearM/lodFarM) wird respektiert.
 * 5. Ohne Kamera: kein LOD, Cap greift nach Slot-Index (deterministisch,
 *    kein Crash) — Probe-/Test-Registrierung bleibt funktionsfähig.
 * 6. Metrik-Vertrag: liveQuads/liveRings zählen weiter ALLE aktiven Slots
 *    (Vertrag K1-Lane), renderedQuads/renderedRings die Instanzen.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SimEventRing, SIM_EVENT } from "../src/sim/events";
import {
  FX_CAP_DEFAULT,
  FX_LOD,
  FX_QUAD_CAPACITY,
  FX_RING_CAPACITY,
  FxLayer,
} from "../src/render3d/fx";

function makeFx(options?: ConstructorParameters<typeof FxLayer>[2]): {
  fx: FxLayer;
  ring: SimEventRing;
  scene: THREE.Scene;
} {
  const scene = new THREE.Scene();
  const ring = new SimEventRing(512);
  const fx = new FxLayer(scene, ring, options);
  return { fx, ring, scene };
}

/** Kamera-Laufrad: Spieler-Kamera über (cx, cz), Blick schräg nach unten. */
function makeCamera(cx: number, cz: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 300);
  cam.position.set(cx, 10, cz - 8);
  cam.lookAt(cx, 0, cz);
  cam.updateMatrixWorld();
  return cam;
}

/** Chaos-Strom: n Quads um den Anker (goldener Winkel, ohne RNG). */
function pushChaos(ring: SimEventRing, n: number, anchorX: number, anchorZ: number): void {
  for (let i = 0; i < n; i++) {
    const a = i * 2.399963;
    // 2..45 m: ein Teil liegt jenseits von FX_LOD.farM (32 m, Lane
    // m11-render3d-fx-lod-fenster) — sonst gibt es keinen LOD-Skip mehr.
    const r = 2 + (i % 44);
    const x = Math.round((anchorX + Math.cos(a) * r) * 32);
    const y = Math.round((anchorZ + Math.sin(a) * r) * 32);
    if (i % 3 === 0) ring.pushDeath(i, i, x, y);
    else ring.pushHit(i, i, x, y, 10 + (i % 20));
  }
}

describe("K2 Cap deterministisch", () => {
  it("dieselbe Last + Kamera in zwei frische Layer → Instanz-Arrays bit-identisch", () => {
    const run = (): { pos: Float32Array; col: Float32Array; meta: Float32Array; rendered: number } => {
      const { fx, ring } = makeFx();
      pushChaos(ring, 300, 50, 50);
      const cam = makeCamera(50, 50);
      fx.update(1 / 60, cam);
      fx.update(1 / 60, cam);
      return {
        pos: fx.quadPosArray.slice(),
        col: fx.quadColArray.slice(),
        meta: fx.quadMetaArray.slice(),
        rendered: fx.metrics.renderedQuads,
      };
    };
    const a = run();
    const b = run();
    expect(a.rendered).toBe(b.rendered);
    expect(a.rendered).toBeGreaterThan(0);
    expect(Array.from(a.pos)).toEqual(Array.from(b.pos));
    expect(Array.from(a.col)).toEqual(Array.from(b.col));
    expect(Array.from(a.meta)).toEqual(Array.from(b.meta));
  });
});

describe("K2 Reihenfolge stabil + fernste zuerst", () => {
  it("zwei Frames mit unverändertem Zustand → bit-identische Arrays", () => {
    const { fx, ring } = makeFx();
    pushChaos(ring, 300, 50, 50);
    const cam = makeCamera(50, 50);
    fx.update(1 / 60, cam);
    const p1 = fx.quadPosArray.slice();
    const c1 = fx.quadColArray.slice();
    fx.update(0, cam); // dt=0: Zustand unverändert, nur Schreibpfad läuft erneut
    expect(Array.from(fx.quadPosArray)).toEqual(Array.from(p1));
    expect(Array.from(fx.quadColArray)).toEqual(Array.from(c1));
  });

  it("über dem Cap bleiben genau die NÄCHSTEN gerendert (fernste entfallen)", () => {
    // 300 Ereignisse (Cursor-Wrap → 128 Slots lebendig), Radien 2..45 m;
    // Kamera im Anker → Distanz = Radius. Fernste (r > lodFarM) fallen unter
    // LOD, der Rest wird auf das Cap gestutzt: gerendert = capQuads.
    const { fx, ring } = makeFx();
    pushChaos(ring, 300, 50, 50);
    const cam = makeCamera(50, 50);
    cam.position.set(50, 10, 50); // exakt im Anker (Distanz = Radius)
    cam.updateMatrixWorld();
    fx.update(1 / 60, cam);
    fx.update(1 / 60, cam);
    expect(fx.metrics.renderedQuads).toBe(FX_CAP_DEFAULT.quads);
    expect(fx.metrics.capSkippedQuads).toBeGreaterThan(0);
    expect(fx.metrics.lodSkippedQuads).toBeGreaterThan(0);
    // Skips + gerendert = aktive Slots (Slot-Overwrite des Cursors ist
    // Ring-Überlauf, nicht Render-Skip):
    expect(fx.metrics.capSkippedQuads + fx.metrics.lodSkippedQuads).toBe(
      fx.metrics.liveQuads - FX_CAP_DEFAULT.quads,
    );
    // Gerenderte Instanzen liegen nahe: fernste gerenderte Distanz deutlich
    // unter dem Last-Maximum (31 m):
    const pos = fx.quadPosArray;
    const cap = FX_CAP_DEFAULT.quads;
    let maxRenderedD = 0;
    for (let i = 0; i < cap; i++) {
      const dx = pos[i * 4] - 50;
      const dz = pos[i * 4 + 2] - 50;
      maxRenderedD = Math.max(maxRenderedD, Math.sqrt(dx * dx + dz * dz));
    }
    expect(maxRenderedD).toBeLessThan(FX_LOD.farM);
  });
});

describe("K2 Entfernungs-LOD", () => {
  it("jenseits von lodFarM wird nicht gerendert, nahe Effekte schon", () => {
    const { fx, ring } = makeFx();
    ring.pushHit(0, 1, Math.round(50 * 32), Math.round(50 * 32), 20); // am Anker
    // K411: DEATH ist kein Quad mehr -> fuer das LOD-Paar ein zweiter HIT fern.
    ring.pushHit(1, 2, Math.round((50 + 40) * 32), Math.round(50 * 32), 20); // 40 m fern
    const cam = makeCamera(50, 50);
    fx.update(1 / 60, cam);
    fx.update(1 / 60, cam);
    expect(fx.metrics.lodSkippedQuads).toBe(1);
    expect(fx.metrics.renderedQuads).toBe(1);
    // Der gerenderte ist der NAHE (Position = Anker):
    expect(fx.quadPosArray[0]).toBeCloseTo(50, 3);
    // Slot bleibt aktiv (altert weiter), wird nur nicht gerendert:
    const far = fx.quads.find((s) => s.active && s.kind === SIM_EVENT.HIT && s.x > 80);
    expect(far).toBeTruthy();
  });

  it("im LOD-Fenster (nearM..farM) blenden Glows linear ab", () => {
    const { fx, ring } = makeFx();
    ring.pushHit(0, 1, Math.round(50 * 32), Math.round(50 * 32), 20); // 0 m → voll
    ring.pushHit(0, 2, Math.round((50 + 13.5) * 32), Math.round(50 * 32), 20); // Fenstermitte
    const cam = makeCamera(50, 50);
    fx.update(1 / 60, cam);
    fx.update(1 / 60, cam);
    expect(fx.metrics.renderedQuads).toBe(2);
    const nearI = fx.quadColArray[3];
    const midI = fx.quadColArray[7];
    expect(nearI).toBeGreaterThan(0);
    // Fenstermitte (13,5 m von 9..18 m) ≈ halbe Intensität, sicher unter voll:
    expect(midI).toBeGreaterThan(0);
    expect(midI).toBeLessThan(nearI);
    expect(fx.metrics.lodSkippedQuads).toBe(0);
  });
});

describe("K2 Cap konfigurierbar + Ringe", () => {
  it("Options-Override: capQuads 10 → genau 10 gerendert", () => {
    const { fx, ring } = makeFx({ capQuads: 10 });
    pushChaos(ring, 200, 50, 50);
    const cam = makeCamera(50, 50);
    fx.update(1 / 60, cam);
    expect(fx.metrics.renderedQuads).toBe(10);
    expect(fx.metrics.liveQuads).toBeGreaterThan(10); // aktive Slots bleiben mehr
  });

  it("Ring-Cap: über capRings entfällt das älteste Ende (Slot-Index), liveRings zählt weiter alles", () => {
    const { fx, ring } = makeFx({ capRings: 4 });
    for (let i = 0; i < FX_RING_CAPACITY; i++) ring.pushBoss(i, i, 5 * 32, 5 * 32);
    fx.update(1 / 60);
    expect(fx.metrics.liveRings).toBe(FX_RING_CAPACITY);
    expect(fx.metrics.renderedRings).toBe(4);
    expect(fx.metrics.capSkippedRings).toBe(FX_RING_CAPACITY - 4);
  });

  it("lodFarM-Override erweitert den Sichtbereich (fern bleibt gerendert)", () => {
    const { fx, ring } = makeFx({ lodFarM: 60, lodNearM: 45 });
    ring.pushHit(0, 1, Math.round((50 + 40) * 32), Math.round(50 * 32), 20);
    const cam = makeCamera(50, 50);
    fx.update(1 / 60, cam);
    fx.update(1 / 60, cam);
    expect(fx.metrics.renderedQuads).toBe(1);
    expect(fx.metrics.lodSkippedQuads).toBe(0);
  });
});

describe("K2 ohne Kamera + Grenzen", () => {
  it("ohne Kamera: kein LOD, Cap greift nach Slot-Index, kein Crash", () => {
    const { fx, ring } = makeFx();
    pushChaos(ring, 300, 50, 50);
    fx.update(1 / 60); // bewusst OHNE Kamera
    expect(fx.metrics.renderedQuads).toBe(FX_CAP_DEFAULT.quads);
    expect(fx.metrics.lodSkippedQuads).toBe(0);
    // Slot-Index-Reihenfolge: die ersten capQuads Slots des Cursor-Rings…
    // deterministisch: zweiter Layer identisch.
    const { fx: fx2, ring: ring2 } = makeFx();
    pushChaos(ring2, 300, 50, 50);
    fx2.update(1 / 60);
    expect(Array.from(fx.quadPosArray)).toEqual(Array.from(fx2.quadPosArray));
  });

  it("degenerate Optionen werden geklemmt (capQuads 0 → 1, lodFarM < lodNearM → far=near)", () => {
    const { fx, ring } = makeFx({ capQuads: 0, lodNearM: 20, lodFarM: 5 });
    ring.pushHit(0, 1, Math.round(50 * 32), Math.round(50 * 32), 20);
    const cam = makeCamera(50, 50);
    expect(() => fx.update(1 / 60, cam)).not.toThrow();
    expect(fx.metrics.renderedQuads).toBe(1);
  });

  it("Kapazitäten bleiben unverändert (Identität des Pools, Vertrag K1-Lane)", () => {
    const { fx } = makeFx();
    expect(fx.quads).toHaveLength(FX_QUAD_CAPACITY);
    expect(fx.rings).toHaveLength(FX_RING_CAPACITY);
  });
});
